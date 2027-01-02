// Organización del trabajo (ideas de la revisión general): lo que espera firma, carga de cada quien, tiempos por etapa,
// agenda del día en campo y avisos de casos. Todo sale de lo que ya se registra. Funciones puras.
import { recordada } from './memoria.js';
import { esperaFirma, filasControl, HITOS_SOLUCION, pasoSuperado, reclamosControl, tareaControl } from './control.js';
import { inspeccionReclamo, listaExpedientes, todosFT } from './expedientes.js';
import { claveAlim } from './historial-red.js';
import { posicionTap } from './previsto.js';
import { diasEntre, normalizarCodigo } from './trabajo.js';

const f10 = f => String(f || '').slice(0, 10);

// ── Por firmar ──
// Memos CPT I con código y sin marcar "Memo firmado por la revisión", y memos de equipos y despachos con firmas en
// blanco. sueltos: memos sin caso del libro de códigos. firmas: { equipos, despacho, danio } → cuántas llevan (cuentaFirmas).
// desde: no arrastra los memos de equipos de antes
export function porFirmar({ ft = [], expedientes = [], memosEquipos = [], despachos = [], records = [], sueltos = [] }, cuenta, { desde = '' } = {}) {
  const lista = [];
  for (const x of ft) {
    const memo = x.tipo === 'reclamo' ? expedientes.find(e => e.id === x.id)?.estudio?.memo : x.ft?.estudio?.memo;
    if (!esperaFirma(memo) || x.cerrado || x.ft?.solucion?.hitos?.memoFirmado || pasoSuperado(x, 'memoFirmado')) continue;
    lista.push({ clase: 'memo', id: x.id, clave: x.tipo === 'reclamo' ? 'reclamo' : x.clave, titulo: memo.codigo, caso: x.codigo, nombre: x.caso?.nombre || '', area: x.area, fecha: f10(memo.fecha), limite: x.limite, responsable: x.ft?.solucion?.responsable || '' });
  }
  // Reclamos que salieron dentro: el memo se entrega como informe
  for (const e of expedientes) {
    const m = e.estudio?.memo; if (e.resumen.ft || !esperaFirma(m) || e.resumen.actual?.informe || e.resumen.estado === 'cerrado' || e.ft?.solucion?.hitos?.memoFirmado) continue;
    lista.push({ clase: 'memo', id: e.id, clave: 'reclamo', titulo: m.codigo, caso: e.codigo, nombre: e.nombre || '', area: e.area, fecha: f10(m.fecha), limite: e.resumen.actual?.plazo?.fecha || null, responsable: e.ft?.solucion?.responsable || '' });
  }
  sueltos.forEach(s => lista.push({ clase: 'memo', id: `${s.anio}-${s.n}`, clave: 'libro', anio: s.anio, n: s.n, titulo: s.codigo, caso: 'sin caso', nombre: s.asunto, area: 'CPT BT', fecha: s.fecha, limite: null, responsable: '' }));
  const falta = (tipo, id, memo, titulo, fecha, sub) => { if (desde && f10(fecha) < desde) return; const c = cuenta(tipo, memo); if (c.hechas < c.total) lista.push({ clase: tipo, id, titulo, nombre: sub, fecha: f10(fecha), hechas: c.hechas, total: c.total }); };
  memosEquipos.forEach(m => falta('equipos', m.id, m, `${m.tipo === 'prestamo' ? 'Préstamo' : 'Devolución'} de ${m.equipos?.length || 0} ${m.equipos?.length === 1 ? 'equipo' : 'equipos'}`, m.fecha, `${m.de} a ${m.a}`));
  despachos.forEach(c => falta('despacho', c.id, c, `Despacho de ${c.total || 0} ${Number(c.total) === 1 ? 'equipo' : 'equipos'}`, c.fecha, `${c.areaOrigen || 'CPT'} a Campos y Servicios`));
  records.filter(r => r.memoDanio).forEach(r => falta('danio', r.id, r.memoDanio, `Equipo dañado ${r.memoDanio.serie || ''}`.trim(), r.memoDanio.fecha, r.memoDanio.lugar || ''));
  // Primero los memos (por su plazo) y luego las firmas de equipos, de la más antigua a la más nueva
  return lista.sort((a, b) => (a.clase !== 'memo') - (b.clase !== 'memo') || (a.limite || '9999').localeCompare(b.limite || '9999') || a.fecha.localeCompare(b.fecha));
}

// ── Carga del equipo ──
export const filasTrabajo = recordada((campanas, reclamos, registros, hoy) => {
  const exp = listaExpedientes(reclamos, registros, hoy);
  return filasControl([...todosFT(campanas, reclamos, registros, hoy), ...reclamosControl(exp, hoy)], hoy);
});
export function cargaEquipo(filas, personas) {
  const cero = () => ({ total: 0, penal: 0, pasados: 0, riesgo: 0, tarde: 0, pronto: 0, ft: 0, reclamos: 0, sinAvance: 0, casos: [] });
  const m = new Map([...personas, ''].map(p => [p, cero()]));
  filas.filter(f => !f.cerrado).forEach(f => {
    const c = m.get(f.responsable) || m.get(''); c.total++; const t = tareaControl(f); if (t.urgencia) c[t.urgencia]++; if (t.k === 'pasados') c.pasados++; // pasados: cuántos de los de penal ya pasaron del día 90
     if (f.sinAvance) c.sinAvance++;
    if (f.x.tipo === 'reclamoDT') c.reclamos++; else c.ft++; c.casos.push(f);
  });
  return [...m].map(([nombre, c]) => ({ nombre, ...c }));
}

// Cuánto tarda cada etapa: mediana de días entre dos pasos con fecha. Se usan los casos con las dos fechas en orden
const mediana = l => { const s = [...l].sort((a, b) => a - b); const k = Math.floor(s.length / 2); return s.length % 2 ? s[k] : Math.round((s[k - 1] + s[k]) / 2); };
export const ETAPAS_TIEMPO = [
  ['retiro', 'inspeccion', 'Del retiro a la inspección'], ['inspeccion', 'memoFirmado', 'De la inspección al memo firmado'], ['memoFirmado', 'memoEnviado', 'Del memo firmado al envío a DELSUR'],
  ['memoEnviado', 'memoAprobado', 'Aprobación del memo en DELSUR'], ['pttoSolicitado', 'pttoRecibido', 'Presupuesto de INNOVA'], ['ejecSolicitada', 'ejecutado', 'De la solicitud al trabajo ejecutado'],
];
export function tiemposEtapas(filas) {
  return ETAPAS_TIEMPO.map(([de, a, titulo]) => {
    const dias = filas.map(({ x }) => { const h = x.ft?.solucion?.hitos || {}; const ini = de === 'retiro' ? f10(x.retiro) : f10(h[de]?.fecha); const fin = f10(h[a]?.fecha); return ini && fin && fin >= ini ? diasEntre(ini, fin) : null; }).filter(d => d !== null);
    return { de, a, titulo, n: dias.length, dias: dias.length ? mediana(dias) : null, max: dias.length ? Math.max(...dias) : null };
  });
}
export const nombreHito = k => HITOS_SOLUCION.find(h => h.k === k)?.label || k;

// ── Agenda del día en campo ──
const punto = (...l) => { for (const o of l) { const lat = parseFloat(o?.lat); const lng = parseFloat(o?.lng); if (Number.isFinite(lat) && Number.isFinite(lng) && lat && lng) return { lat, lng }; } return null; };
// tareas: instalar, retirar, inspección y ejecución de trabajos con fecha ese día; hoy se suman las atrasadas
export function agendaDelDia({ registros = [], expedientes = [], ft = [], campanas = {} }, dia, hoy, area = null) {
  const T = []; const toca = f => !!f && (f === dia || (dia === hoy && f < hoy)); const deArea = a => !area || a === area;
  const areaInst = r => (r.areaInstalacion === 'Campos y Servicios' ? r.areaBeneficiaria || 'CPT MT' : r.areaInstalacion || 'CPT MT');
  const caso = r => { const e = r.reclamo?.id ? expedientes.find(x => x.id === r.reclamo.id) : null; if (e) return e; const c = normalizarCodigo(r.caso); for (const g of Object.values(campanas || {})) for (const x of Object.values(g?.casos || {})) if (c && (normalizarCodigo(x.codigo) === c || normalizarCodigo(x.codigoEnte) === c)) return x; return expedientes.find(x => normalizarCodigo(x.codigo) === c) || null; };
  for (const r of registros) {
    if (r.retirado || !deArea(areaInst(r))) continue; const contratista = r.areaInstalacion === 'Campos y Servicios'; const ini = f10(r.fechaInstalacion); const fin = f10(r.fechaRetiro);
    const base = { instId: r.id, caso: r.caso || '', lugar: r.lugar || '', equipo: r.serie || '', area: areaInst(r), contratista };
    if (ini === dia && ini >= hoy) T.push({ ...base, clase: 'instalar', fecha: ini, p: punto(r, caso(r)) });
    else if (ini <= hoy && toca(fin)) T.push({ ...base, clase: 'retirar', fecha: fin, p: punto(r, caso(r)) });
  }
  for (const e of expedientes) {
    const pl = e.resumen.informePendiente[0]?.plazo; if (e.resumen.estado === 'cerrado' || !deArea(e.area) || pl?.k !== 'inspeccion' || inspeccionReclamo(e) || !toca(pl.fecha)) continue;
    T.push({ clase: 'inspeccion', id: e.id, clave: 'reclamo', caso: e.codigo, lugar: e.nombre || '', direccion: e.direccion || '', area: e.area, fecha: pl.fecha, p: punto(e) });
  }
  for (const x of ft) {
    const h = x.ft?.solucion?.hitos || {}; const f = h.ejecConfirmada?.programada; if (x.cerrado || h.ejecutado || !deArea(x.area) || !toca(f)) continue;
    T.push({ clase: 'ejecucion', id: x.id, clave: x.clave, caso: x.codigo, lugar: x.caso?.nombre || '', direccion: x.caso?.direccion || '', area: x.area, fecha: f, p: punto(x.caso, expedientes.find(e => e.id === x.id)) });
  }
  return ordenarRuta(T).map(t => ({ ...t, atraso: t.fecha < hoy ? diasEntre(t.fecha, hoy) : 0 }));
}
// Distancia en línea recta (km) y orden: desde la primera, siempre a la más cercana; las que no tienen coordenadas, al final
export function km(a, b) {
  const r = v => (v * Math.PI) / 180; const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function ordenarRuta(tareas, desde = null) {
  const con = tareas.filter(t => t.p); const sin = tareas.filter(t => !t.p); if (!con.length) return tareas;
  let mejor = null;
  for (const ini of desde ? [null] : con) { // sin punto de salida se prueba empezar en cada una y queda el recorrido más corto
    const quedan = [...con]; const ruta = []; let aqui = desde; let total = 0;
    if (ini) { ruta.push(ini); quedan.splice(quedan.indexOf(ini), 1); aqui = ini.p; }
    while (quedan.length) { let k = 0; quedan.forEach((t, i) => { if (km(aqui, t.p) < km(aqui, quedan[k].p)) k = i; }); const [t] = quedan.splice(k, 1); total += km(aqui, t.p); ruta.push(t); aqui = t.p; }
    if (!mejor || total < mejor.total) mejor = { total, ruta };
  }
  return [...mejor.ruta, ...sin];
}
// Google Maps acepta hasta 10 paradas en el enlace; una misma ubicación no se repite
export function enlaceRuta(tareas) {
  const p = []; tareas.filter(t => t.p).forEach(t => { const s = `${t.p.lat},${t.p.lng}`; if (p.at(-1) !== s) p.push(s); });
  if (!p.length) return ''; if (p.length === 1) return `https://www.google.com/maps/dir/?api=1&destination=${p[0]}`;
  const l = p.slice(0, 10); return `https://www.google.com/maps/dir/?api=1&destination=${l.at(-1)}&waypoints=${encodeURIComponent(l.slice(0, -1).join('|'))}&travelmode=driving`;
}

// ── Avisos de casos ──
// Todos los casos medidos o por medir, con su NC, transformador, alimentador, resultado y qué se resolvió (arreglo)
export function casosConocidos(campanas = {}, expedientes = []) {
  const L = []; const ds = v => /DS\s?\d{4,7}/i.exec(String(v || ''))?.[0].replace(/\s/g, '').toUpperCase() || ''; const nc = v => String(v || '').replace(/\D/g, '');
  const kva = est => String(Object.values(est?.puntos || {}).find(p => p.rol === 'transformador' && p.kva)?.kva || '');
  // Posición en que estaba el TAP y en la que quedó según el cierre del estudio (con otra unidad ya no se comparan)
  const tap = est => { const de = posicionTap(est?.tap?.actual); const a = posicionTap(est?.cierre?.tapFinal); return de && a && de !== a && !String(est.cierre.unidadNueva || '').trim() ? { de, a } : null; };
  Object.entries(campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, c]) => {
    const r = c.resultado || {}; const feb = r.medicion === 'valida' && r.febNoPer !== '' && r.febNoPer !== undefined && r.febNoPer !== null ? Number(r.febNoPer) : null;
    L.push({ clave, id, codigo: c.codigo || c.codigoEnte || id, nombre: c.nombre || '', nc: nc(c.nc), ds: ds(c.ft?.estudio?.trafoCaso) || ds(c.ct), area: g.area, mes: `${g.anio}-${String(g.mes).padStart(2, '0')}`, feb, ft: r.tolerancia === 'fuera', tipo: c.tipo || '',
      alim: claveAlim(c.alimentador), kva: kva(c.ft?.estudio), tap: tap(c.ft?.estudio), arreglo: c.ft?.solucion?.arreglo || null, ejecutado: f10(c.ft?.solucion?.hitos?.ejecutado?.fecha), listo: !!c.ft?.solucion?.hitos?.ejecutado || c.ft?.remedicion?.normalizado === true, antes: c.ft?.antes?.estado === 'Finalizado' });
  }));
  expedientes.filter(e => !e.resumen.mismo).forEach(e => { const m = [...e.resumen.mediciones].reverse().find(x => typeof x.resultado?.tension?.febNoPer === 'number');
    L.push({ clave: 'reclamo', id: e.id, codigo: e.codigo, nombre: e.nombre || '', nc: nc(e.nc), ds: ds(e.estudio?.trafoCaso) || ds(e.corte) || ds(e.ct), area: e.area, mes: f10(e.recibido).slice(0, 7), feb: m ? m.resultado.tension.febNoPer * 100 : null, ft: !!e.resumen.ft, tipo: 'RE',
      alim: claveAlim(e.alimentador) || claveAlim(e.estudio?.memo?.alimentador) || claveAlim(e.resumen.mediciones.find(x => x.inst?.alimentador)?.inst.alimentador), kva: kva(e.estudio), tap: tap(e.estudio), arreglo: e.ft?.solucion?.arreglo || null, ejecutado: f10(e.ft?.solucion?.hitos?.ejecutado?.fecha), listo: !e.resumen.ft || !!e.ft?.solucion?.hitos?.ejecutado || e.ft?.remedicion?.normalizado === true, antes: e.ft?.antes?.estado === 'Finalizado' }); });
  return L;
}
// repetidos: el mismo NC en casos de meses distintos. transformadores: dos o más usuarios distintos FT en el mismo DS.
// cerca: salieron dentro, pero a menos de `margen` puntos del 5 %
export function avisosCasos(lista, { margen = 1, desde = '' } = {}) {
  const L = lista.filter(c => !desde || c.mes >= desde.slice(0, 7)); const grupo = (l, k) => { const m = new Map(); l.forEach(c => { if (c[k]) { if (!m.has(c[k])) m.set(c[k], []); m.get(c[k]).push(c); } }); return [...m]; };
  const orden = l => [...l].sort((a, b) => b.mes.localeCompare(a.mes) || a.codigo.localeCompare(b.codigo));
  return {
    repetidos: grupo(L, 'nc').filter(([, l]) => new Set(l.map(c => c.mes)).size > 1 && l.some(c => c.ft || c.clave === 'reclamo')).map(([nc, l]) => ({ nc, nombre: orden(l)[0].nombre, casos: orden(l), ft: l.filter(c => c.ft).length })).sort((a, b) => b.ft - a.ft || b.casos.length - a.casos.length),
    transformadores: grupo(L.filter(c => c.ft), 'ds').map(([d, l]) => ({ ds: d, casos: orden(l), usuarios: new Set(l.map(c => c.nc || c.codigo)).size })).filter(g => g.usuarios > 1).sort((a, b) => b.usuarios - a.usuarios),
    cerca: orden(L.filter(c => !c.ft && c.feb !== null && c.feb >= 5 - margen && c.feb <= 5)).sort((a, b) => b.feb - a.feb),
  };
}
