// Que ningún caso se pierda sin decirlo (pedido del equipo: el control tiene que cuadrar). Funciones puras.
// fueraDelControl: los casos de la app que no salen en Control de casos y por qué. diferencias: en qué no coinciden los
// archivos del equipo (MCI y Control general) con lo que ya hay en la app. revisarDatos: lo guardado que no cuadra.
import { situacionCaso } from './resultados.js';
import { analisisDeReclamo, esPerturbacion, fechaRemedicion, noSeSuben, sugerenciaNormalizado } from './ft.js';
import { partesCodigoRE, todosFT } from './expedientes.js';
import { deOtroCaso } from './remediciones-caso.js';
import { areaDeInstalacion, claveCampana, nombreCampana, normalizarCodigo, periodoCampana, sumarDias } from './trabajo.js';

const dma = f => String(f || '').slice(0, 10).split('-').reverse().join('/');
const codigoDe = (c, id) => c?.codigo || c?.codigoEnte || id;

// ── Lo que no sale en el control, con el motivo ──
// Por qué un caso de campaña no lleva seguimiento FT; '' si lo lleva
export function sinSeguimiento(caso, noSube) {
  const r = caso?.resultado || {};
  if (esPerturbacion(caso)) return 'Es DA o DF: no lleva seguimiento FT';
  if (r.medicion === 'fallida') return 'La medición salió fallida';
  if (r.medicion === 'no_medida') return 'No se midió';
  if (r.medicion === 'revisar') return 'Falta revisar su medición';
  if (r.medicion !== 'valida') return 'Todavía no tiene resultado';
  if (r.tolerancia !== 'fuera') return 'Salió dentro de tolerancia';
  return noSube ? 'Salió FT, pero no se sube al sistema: no lleva seguimiento' : '';
}
// enControl: Set de 'clave|id' que ya se ven. area: la elegida ('' = todas)
export function fueraDelControl({ campanas = {}, expedientes = [] }, enControl, area = '') {
  const L = []; const otra = a => (area && a && a !== area ? `Es de ${a}` : '');
  Object.entries(campanas || {}).forEach(([clave, g]) => {
    const no = noSeSuben(g || {});
    Object.entries(g?.casos || {}).forEach(([id, caso]) => {
      if (!enControl.has(`${clave}|${id}`)) L.push({ clave, id, codigo: codigoDe(caso, id), nombre: caso?.nombre || '', caso, motivo: [otra(g.area), sinSeguimiento(caso, no.has(id) && !caso.externo)].filter(Boolean).join('. ') });
    });
  });
  expedientes.forEach(e => {
    if (enControl.has(`reclamo|${e.id}`)) return; const f = e.resumen.actual?.informe?.fecha;
    L.push({ clave: 'reclamo', id: e.id, codigo: e.codigo, nombre: e.nombre || '', caso: e, motivo: otra(e.area) || (e.resumen.mismo ? `Es el mismo caso que ${e.resumen.mismo}: se sigue ahí` : f ? `Su informe se entregó el ${dma(f)}: ya terminó` : 'No lleva control') });
  });
  return L;
}

// ── La cuenta de cada mes ── Los FT se cuentan directo de lo guardado, sin pasar por las listas, para que un error en ellas se
// note: ft = control + noSube + faltan. sin: los que siguen sin resultado (de campañas de meses anteriores al de hoy, y reclamos
// ya retirados): puede haber un FT entre ellos. [{ k, anio, mes, clave, medidos (null si no está su listado), ft, control, noSube, sin, faltan }],
// el más reciente primero y al final los reclamos
export function cuentaMeses({ campanas = {}, expedientes = [], hoy = '' }, enControl, area = '') {
  const M = new Map(); const de = (k, mas) => M.get(k) || (M.set(k, { k, ...mas, medidos: 0, ft: 0, control: 0, noSube: 0, sin: 0, faltan: [] }), M.get(k)); const esta = (clave, id) => enControl.has(`${clave}|${id}`);
  const contar = (m, clave, id, c, noSube) => { m.ft++; if (esta(clave, id)) m.control++; else if (noSube) m.noSube++; else m.faltan.push({ clave, id, codigo: codigoDe(c, id), nombre: c.nombre || '' }); };
  Object.entries(campanas || {}).forEach(([clave, g]) => {
    if (area && g?.area && g.area !== area) return; const no = noSeSuben(g || {}); const conListado = !g?.externa || !!g.importado;
    Object.entries(g?.casos || {}).forEach(([id, c]) => {
      const r = c?.resultado || {}; const espera = !r.medicion || r.medicion === 'revisar'; if (esPerturbacion(c) || !(espera || r.medicion === 'valida')) return;
      const p = g.anio && g.mes ? g : periodoCampana(codigoDe(c, id)) || { anio: 0, mes: 1 }; const k = claveCampana(p); if (espera && (!(hoy && k < hoy.slice(0, 7)) || situacionCaso(c, null, hoy).clave === 'sin_medir')) return;
      const m = de(k, { anio: Number(p.anio), mes: Number(p.mes) }); if (conListado) { m.listado = true; m.clave = clave; } if (espera) { m.sin++; return; } m.medidos++;
      if (r.tolerancia === 'fuera') contar(m, clave, id, c, no.has(id) && !c.externo);
    });
  });
  const L = [...M.values()].sort((a, b) => b.k.localeCompare(a.k)).map(({ listado, ...m }) => ({ ...m, medidos: listado ? m.medidos : null }));
  M.clear(); expedientes.filter(e => !e.resumen.mismo).filter(e => !area || !e.area || e.area === area).forEach(e => {
    const l = e.resumen.mediciones; const ft = !!e.ftExterno || l.some(m => m.ft); const medido = l.some(m => m.externa || m.resultado?.tension); if (!ft && !medido && !l.some(m => m.inst?.retirado)) return;
    const m = de('reclamos'); if (!ft && !medido) { m.sin++; return; } m.medidos++; if (ft) contar(m, 'reclamo', e.id, e, false);
  });
  return [...L, ...M.values()];
}

// ── Los archivos contra la app ── c: el caso como quedó de los archivos (domain/traer-casos.js); ya: { clave, c } en la app;
// x: su fila de todosFT (null si en la app no lleva seguimiento); medido: la app tiene su medición. Devuelve los textos
export function diferencias(c, ya, x, { medido = false } = {}) {
  const out = []; if (c.fase === 'fuera' || ya.c?.mismoCaso) return out;
  if (c.ft && !x) {
    const r = ya.c.resultado || {};
    if (ya.clave === 'reclamo') { if (medido) out.push('En los archivos es FT y en la app no salió FT'); else if (ya.c.medidoAntes) out.push('En los archivos es FT y en la app no está marcado como FT'); }
    else if (r.medicion === 'fallida') out.push('En los archivos es FT y en la app la medición salió fallida');
    else if (r.medicion === 'no_medida') out.push('En los archivos es FT y en la app no se midió');
    else if (r.medicion === 'valida') out.push(r.tolerancia === 'fuera' ? 'En los archivos lleva seguimiento y en la app no se sube al sistema' : 'En los archivos es FT y en la app salió dentro de tolerancia');
    else if (r.medicion || medido) out.push('En los archivos es FT y en la app falta su resultado'); // sin nada de esto, se completa al traerlo
    return out;
  }
  if (!x) return out;
  if (c.tipo === 'reclamo' && !c.ft) out.push('En la app es FT y en los archivos no');
  if (c.fase === 'cerrado' && !x.cerrado) out.push('En los archivos ya cerró y en la app sigue abierto');
  if (c.fase === 'activo' && x.cerrado) out.push('En los archivos sigue abierto y en la app ya cerró');
  if (c.inicio && x.inicio && c.inicio !== x.inicio) out.push(`Los 90 días empiezan el ${dma(c.inicio)} en los archivos y el ${dma(x.inicio)} en la app`);
  const a = Number(c.compensacion) || 0; const b = Number(x.ft?.compensacionDiaria) || 0;
  if (a && b && Math.abs(a - b) > 0.01) out.push(`La compensación diaria es $${a.toFixed(2)} en los archivos y $${b.toFixed(2)} en la app`);
  return out;
}

// ── Lo guardado que no cuadra ── [{ k, titulo, nota, casos: [{ clave, id, codigo, nombre, texto }] }], solo lo que tenga casos
const GRUPOS = [
  ['oculto', 'No salen en las listas', 'Les falta el código o el área, o su código no se entiende'],
  ['repetido', 'Están más de una vez', 'El mismo código en dos casos: cada uno puede decir algo distinto'],
  ['campana', 'Están en otra campaña', 'El mes de su código no es el de la campaña'],
  ['cierre', 'El cierre no coincide', 'Una parte del caso dice que terminó y otra que no'],
  ['remedicion', 'Con la remedición de otro caso', 'Mientras la tengan, la app los da por remedidos'],
  ['fecha', 'Fechas por corregir', 'De ellas salen los 90 días y la compensación'],
  ['seguia', 'Se quedaron sin seguimiento', 'Ya se trabajaban y quedaron después de los que se suben al sistema'],
  ['suelta', 'Mediciones sin caso', 'La instalación está, pero su código no es de ningún caso'],
];
// El código de su medición inicial: una remedición es del mismo caso
const inicial = codigo => normalizarCodigo(codigo).replace(/^(CR|DA|DF|RE)\d/, '$11');
export function revisarDatos({ campanas = {}, reclamos = {}, records = [], hoy }) {
  const g = Object.fromEntries(GRUPOS.map(([k]) => [k, []])); const vistos = new Map(); const listados = new Set();
  // quitable: traído o a medias, se puede quitar desde aquí. sinAbrir: no tiene pantalla propia
  const poner = (k, clave, id, c, texto) => { const r = clave === 'reclamo'; g[k].push({ clave, id, codigo: codigoDe(c, id), nombre: c?.nombre || '', texto, area: (r ? c?.area : campanas[clave]?.area) || '', quitable: r ? !c?.codigo : !!c?.externo || !codigoDe(c, ''), sinAbrir: r && !c?.codigo }); };
  const anotar = (clave, id, c) => new Set([c?.codigo, c?.codigoEnte].filter(Boolean).map(inicial)).forEach(k => vistos.set(k, [...(vistos.get(k) || []), { clave, id, c }]));
  Object.entries(campanas || {}).forEach(([clave, x]) => {
    if (x?.casos && !x.externa && x.anio) listados.add(claveCampana(x));
    const no = noSeSuben(x || {});
    Object.entries(x?.casos || {}).forEach(([id, c]) => {
      anotar(clave, id, c); const p = periodoCampana(codigoDe(c, id));
      if (!codigoDe(c, '')) poner('oculto', clave, id, c, 'No tiene código');
      else if (!p) poner('oculto', clave, id, c, 'Su código no se entiende');
      else if (!x.area) poner('oculto', clave, id, c, 'Su campaña no tiene área');
      if (p && x.anio && claveCampana(p) !== claveCampana(x)) poner('campana', clave, id, c, `Su código es de ${nombreCampana(p)} y está en ${nombreCampana(x)}`);
      const trabajado = Object.keys(c?.ft?.solucion?.hitos || {}).length || c?.ft?.sistema || c?.ft?.notas?.length;
      if (no.has(id) && !c.externo && c.resultado?.tolerancia === 'fuera' && trabajado) poner('seguia', clave, id, c, 'Tiene pasos o notas');
    });
  });
  Object.entries(reclamos || {}).forEach(([id, c]) => {
    anotar('reclamo', id, c);
    const falta = !c?.codigo ? 'No tiene código' : !partesCodigoRE(c.codigo) ? 'Su código no se entiende' : !c.area ? 'No tiene área' : ''; if (falta) poner('oculto', 'reclamo', id, c, falta);
  });
  vistos.forEach((l, k) => { if (l.length > 1) l.forEach(x => poner('repetido', x.clave, x.id, x.c, `${x.clave === 'reclamo' ? 'Este está en Reclamos' : `Este está en ${campanas[x.clave]?.mes ? nombreCampana(campanas[x.clave]) : 'una campaña sin mes'}`}${x.c?.externo || x.c?.ftExterno ? ', traído del Excel' : ''}`)); });
  todosFT(campanas, reclamos, records, hoy).forEach(x => {
    const p = (k, t) => poner(k, x.clave, x.id, { ...x.caso, codigo: x.codigo }, t);
    if (x.ft?.solucion?.estado === 'Finalizado' && !x.cerrado) p('cierre', 'Se marcó Finalizado y falta decir si la remedición se normalizó');
    const a = x.tipo === 'reclamo' ? analisisDeReclamo(x.remediciones?.at(-1)) : x.ft?.remedicion?.analisis;
    if (x.cerrado && a && sugerenciaNormalizado(a) === false) p('cierre', 'Está cerrado como normalizado y el TXT de su remedición salió fuera de tolerancia');
    const otro = deOtroCaso(x.ft?.remedicion?.codigo || x.ft?.remedicion?.analisis?.archivo, x.codigo, x.codigoCaso, x.caso?.codigoEnte); if (otro) p('remedicion', otro);
    if (x.inicio && x.inicio > hoy) p('fecha', `Los 90 días empiezan el ${dma(x.inicio)}, que todavía no llega`);
    if (!x.inicio && !x.cerrado) p('fecha', 'No tiene fecha de inicio: no se cuentan los 90 días');
    const antes = [[fechaRemedicion(x.ft), 'La remedición'], [x.ft?.solucion?.hitos?.correoDT?.fecha, 'El cierre']].find(([f]) => f && x.inicio && f < x.inicio);
    if (antes) p('fecha', `${antes[1]} (${dma(antes[0])}) es de antes del inicio (${dma(x.inicio)})`);
  });
  // Solo de reclamos y de las campañas que ya tienen su listado, y del último año
  const desde = sumarDias(hoy, -365);
  records.forEach(r => {
    const c = normalizarCodigo(r.caso); if ((r.fechaInstalacion || '') < desde || (r.reclamo?.id ? reclamos?.[r.reclamo.id] : vistos.has(inicial(c)))) return;
    const p = periodoCampana(c);
    if (p ? listados.has(claveCampana(p)) : r.reclamo?.id || /^RE\d/.test(c)) g.suelta.push({ clave: 'instalacion', id: r.id, codigo: r.caso, nombre: r.lugar || '', area: areaDeInstalacion(r), texto: `Equipo ${r.serie || 'sin serie'}, instalado el ${dma(r.fechaInstalacion)}` });
  });
  return GRUPOS.map(([k, titulo, nota]) => ({ k, titulo, nota, casos: g[k] })).filter(x => x.casos.length);
}
