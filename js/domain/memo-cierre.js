// Memo de cierre de BT (Fase 6): "INFORME DE CIERRE" cuando la remedición (CR2…/RE2…) sale dentro de tolerancia. Misma
// estructura que el memo de cierre del equipo (CPT I-024-2026): encabezado, apertura, resumen del problema original,
// trabajos ejecutados (fecha, orden de trabajo, unidad nueva y posición final del TAP), frase de cierre con el resultado
// de la remedición, "Trabajos de mejora", adjuntos, firmas y anexos separados en "Medición inicial" y "Remedición".
// Sin fecha límite ni tabla de ejecución del TAP. Usa el mismo correlativo CPT I. Funciones puras.
// Confirmado: si la remedición sale fuera de tolerancia solo se avisa (no se bloquea la descarga).
import { ADJUNTOS_MEMO, FIRMANTES_VACIOS, anexosMemo, fechaMemo, textoApertura, textoResumen } from './memo-bt.js';

export const ASUNTO_CIERRE = 'INFORME DE CIERRE';
const C = '[completar]';
const dma = f => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? String(f).split('-').reverse().join('/') : '');
const corto = v => String(Number(Number(v).toFixed(2)));
const num = x => { const n = Number(String(x ?? '').replace(',', '.')); return x !== '' && x !== null && x !== undefined && Number.isFinite(n) ? n : null; };
const minuscula = s => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// Remedición del caso, en un solo formato: { codigo, fecha, febNoPer (%), dt (true/false/null), valida }
// - campaña: el análisis del TXT del seguimiento FT (ft.remedicion.analisis)
// - reclamo: la medición siguiente a la FT del expediente (RE2…) con su resultado de tensión
export function remedicionDeCampana(rem = {}) {
  const a = rem.analisis;
  if (!a) return rem.codigo ? { codigo: rem.codigo, fecha: rem.fecha || '', febNoPer: null, dt: null, valida: false } : null;
  return { codigo: rem.codigo || a.archivo || '', fecha: rem.fecha || '', febNoPer: a.febNoPer ?? null, dt: a.tolerancia ? a.tolerancia === 'dentro' : null, valida: a.medicion === 'valida' };
}
export function remedicionDeReclamo(mediciones = []) {
  const inicial = mediciones.find(m => m.ft);
  const rem = inicial && mediciones.find(m => m.n > inicial.n && m.inst);
  if (!rem) return null;
  const t = rem.resultado?.tension;
  return {
    codigo: rem.codigo, fecha: rem.inst?.fechaInstalacion || '', febNoPer: typeof t?.febNoPer === 'number' ? Math.round(t.febNoPer * 10000) / 100 : null,
    dt: t?.estado ? t.estado !== 'FUERA DE TOLERANCIA' : null, valida: !!t, ...(rem.inst?.id ? { instId: rem.inst.id } : {}),
  };
}

// Trabajos ejecutados en orden: [{ id, texto, wo, fecha }]
export const trabajosCierre = (cierre = {}) => Object.entries(cierre.trabajos || {}).map(([id, t]) => ({ id, ...t })).sort((a, b) => (a.orden || 0) - (b.orden || 0));

// Párrafo de los trabajos ejecutados: "El día 17/04/2026, bajo la orden de trabajo WO-735955, se ejecutó: cambio de la
// unidad… Se instaló nueva unidad de 15 KVA, dejando el TAP en posición 3."
export function textoTrabajos(cierre = {}) {
  const P = trabajosCierre(cierre).filter(t => String(t.texto || '').trim()).map(t => {
    const fecha = dma(t.fecha); const wo = String(t.wo || '').trim();
    return `El día ${fecha || C}, bajo la orden de trabajo ${wo || C}, se ejecutó: ${minuscula(String(t.texto).trim()).replace(/\.$/, '')}.`;
  });
  const kva = num(cierre.unidadNueva); const tap = String(cierre.tapFinal || '').trim();
  if (kva !== null) P.push(`Se instaló nueva unidad de ${corto(kva)} KVA${tap ? `, dejando el TAP en posición ${tap}` : ''}.`);
  else if (tap) P.push(`Se dejó el TAP en posición ${tap}.`);
  return P;
}

// Frase de cierre con el resultado de la remedición
export function textoFraseCierre(rem) {
  if (!rem) return `Se instaló analizador de red en la acometida del usuario para validar la mejora de voltaje (remedición ${C}). El usuario se encuentra ${C}.`;
  const feb = rem.febNoPer !== null && rem.febNoPer !== undefined ? `, con un FEBNOPER de ${Number(rem.febNoPer).toFixed(2)}%` : '';
  const estado = rem.dt === true ? 'DENTRO DE TOLERANCIA' : rem.dt === false ? 'FUERA DE TOLERANCIA' : C;
  return `Se instaló analizador de red en la acometida del usuario para validar la mejora de voltaje (remedición ${rem.codigo || C}${feb}). El usuario se encuentra ${estado}.`;
}

// ── Antes y después (hoja elegida por el equipo: el cuadro y los dos perfiles con la misma escala) ──
// antes / despues: analizarPunto (js/domain/estudio-bt.js) del usuario en la medición inicial y en la remedición, sin los
// registros inválidos. Solo los datos: no dice por qué mejoró. null si falta alguno de los dos TXT.
const usuarioInicial = ctx => (ctx.puntos || []).find(x => x.rol === 'usuario' && x.analisis?.resumen) || null;
const dec1 = v => (v === null || v === undefined ? '—' : Number(v).toFixed(1));
export function antesDespues(ctx, rem) {
  const a = usuarioInicial(ctx)?.analisis; const b = rem?.analisis;
  if (!a?.resumen || !b?.resumen) return null;
  const fases = a.fases.filter(f => b.fases.includes(f)); if (!fases.length) return null;
  const f1 = l => { const m = String(l?.inicio || '').slice(0, 5); const n = String(l?.fin || '').slice(0, 10); return m && n ? `${m} al ${n}` : ''; };
  const cada = (x, g, k, u) => fases.map(f => `${dec1(x[g]?.[f]?.[k])} ${u}`).join(', ');
  const signo = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
  const cambio = (g, k, u) => (fases.every(f => typeof a[g]?.[f]?.[k] === 'number' && typeof b[g]?.[f]?.[k] === 'number') ? fases.map(f => `${signo(b[g][f][k] - a[g][f][k])} ${u}`).join(', ') : '');
  const feb = x => x.resumen.febNoPer * 100; const ft = x => x.resumen.febNoPer > 0.05; const estado = x => (x.resumen.validos === 0 ? 'SIN REGISTROS VÁLIDOS' : ft(x) ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA');
  const dif = feb(b) - feb(a); const conI = fases.some(f => a.I?.[f]?.prom || b.I?.[f]?.prom);
  const lista = fases.length > 1 ? ` (${fases.map(f => `fase ${f}`).join(', ')})` : '';
  return {
    codigoAntes: String(ctx.caso?.codigo || '').trim() || C, codigoDespues: rem.codigo || C, antes: a, despues: b, ftAntes: ft(a), ftDespues: ft(b),
    filas: [
      { l: 'Periodo', a: f1(a.lectura), b: f1(b.lectura), c: '' },
      { l: 'FEBNOPER', a: `${feb(a).toFixed(2)}%`, b: `${feb(b).toFixed(2)}%`, c: `${dif < 0 ? '−' : '+'}${Math.abs(dif).toFixed(2)} puntos`, clave: true },
      { l: 'Registros fuera de banda', a: `${a.resumen.ft} de ${a.resumen.validos}`, b: `${b.resumen.ft} de ${b.resumen.validos}`, c: '' },
      { l: `Tensión mínima${lista}`, a: cada(a, 'U', 'min', 'V'), b: cada(b, 'U', 'min', 'V'), c: cambio('U', 'min', 'V') },
      { l: 'Tensión promedio', a: cada(a, 'U', 'prom', 'V'), b: cada(b, 'U', 'prom', 'V'), c: cambio('U', 'prom', 'V') },
      { l: 'Tensión máxima', a: cada(a, 'U', 'max', 'V'), b: cada(b, 'U', 'max', 'V'), c: cambio('U', 'max', 'V') },
      ...(conI ? [{ l: 'Corriente promedio', a: cada(a, 'I', 'prom', 'A'), b: cada(b, 'I', 'prom', 'A'), c: cambio('I', 'prom', 'A') }] : []),
      { l: 'Estado', a: estado(a), b: estado(b), c: '', clave: true },
    ],
  };
}
function anexoAntesDespues(ctx, rem) {
  const x = antesDespues(ctx, rem); if (!x) return [];
  const marca = (v, ft) => ({ v, negrita: true, fondo: ft ? 'FDE2E1' : 'E3F2E1' });
  const feb = x.filas.find(f => f.l === 'FEBNOPER');
  return [
    { t: 'h', nivel: 1, texto: 'ANTES Y DESPUÉS' },
    { t: 'p', texto: `Se compara la medición inicial ${x.codigoAntes} con la remedición ${x.codigoDespues}, hecha después de los trabajos. El FEBNOPER del usuario pasó de ${feb.a} a ${feb.b}.` },
    { t: 'tabla', anchos: [30, 27, 27, 24], encabezado: ['Parámetro', `Antes, ${x.codigoAntes}`, `Después, ${x.codigoDespues}`, 'Cambio'], filas: x.filas.map(f => [f.l, ...(f.clave ? [marca(f.a, x.ftAntes), marca(f.b, x.ftDespues)] : [f.a, f.b]), f.clave ? { v: f.c, negrita: true } : f.c]) },
    { t: 'grafica', texto: `Perfil de tensión promedio antes, ${x.codigoAntes}`, g: { tipo: 'tension', pid: 'antes', etiqueta: `antes, ${x.codigoAntes}`, comparar: true } },
    { t: 'grafica', texto: `Perfil de tensión promedio después, ${x.codigoDespues}`, g: { tipo: 'tension', pid: 'despues', etiqueta: `después, ${x.codigoDespues}`, comparar: true } },
    { t: 'nota', texto: 'Sin los registros inválidos (alguna fase bajo el 70% del nominal). Las dos gráficas llevan la misma escala.' },
    { t: 'salto' },
  ];
}

// Anexos: el antes y después, la medición inicial (los puntos del estudio), remedición y, al final, ubicación y fotografías
const FINALES = ['Ubicación aproximada', 'Referencia eléctrica', 'Plano de ubicación IGEA', 'Fotografías'];
export function anexosCierre(ctx, rem) {
  const inicial = anexosMemo(ctx).slice(1); // sin el título "ANEXOS"
  const corte = inicial.findIndex(b => b.t === 'h' && FINALES.includes(b.texto));
  const medicion = corte >= 0 ? inicial.slice(0, corte) : inicial;
  const B = [...anexoAntesDespues(ctx, rem), { t: 'h', nivel: 1, texto: 'MEDICIÓN INICIAL' }, ...medicion, { t: 'salto' }, { t: 'h', nivel: 1, texto: 'REMEDICIÓN' }];
  const codigo = rem?.codigo || C;
  B.push({ t: 'h', nivel: 2, texto: `Resumen de punto medido de la remedición ${codigo}` }, { t: 'grafica', doc: true, texto: `Resumen de punto medido de la remedición ${codigo} descargado del sistema de DELSUR` });
  B.push({ t: 'h', nivel: 2, texto: 'Parámetros eléctricos en el usuario' });
  const feb = rem?.febNoPer !== null && rem?.febNoPer !== undefined ? ` Se registró un FEBNOPER de ${Number(rem.febNoPer).toFixed(2)}%` : '';
  const estado = rem?.dt === true ? '; el usuario se encuentra dentro de los límites permisibles por normativa SIGET.' : rem?.dt === false ? '; el usuario se mantiene fuera de los límites permisibles por normativa SIGET.' : '.';
  B.push({ t: 'p', texto: `Se presenta el perfil de tensión promedio en el usuario en la remedición ${codigo}.${feb}${feb ? estado : ''}` });
  B.push({ t: 'grafica', texto: `Perfil de tensión promedio en el usuario, remedición ${codigo}`, g: { tipo: 'tension', pid: 'despues', etiqueta: `remedición ${codigo}` } });
  B.push({ t: 'salto' }, { t: 'h', nivel: 1, texto: 'UBICACIÓN Y FOTOGRAFÍAS' });
  for (const titulo of FINALES) {
    B.push({ t: 'h', nivel: 2, texto: titulo === 'Fotografías' ? 'Fotografías de los trabajos realizados' : titulo });
    B.push({ t: 'grafica', foto: titulo === 'Fotografías', texto: titulo === 'Fotografías' ? 'Fotografías de los trabajos realizados' : titulo });
  }
  return B;
}

// Revisión antes de descargar: [{ nivel, texto }]
export function revisarCierre(ctx, rem, m) {
  const A = []; const rojo = texto => A.push({ nivel: 'rojo', texto }); const amarillo = texto => A.push({ nivel: 'amarillo', texto });
  if (!rem) rojo('Falta la remedición: analiza su TXT en el seguimiento FT (campaña) o la medición RE2 en el expediente (reclamo).');
  else {
    if (rem.dt === false) rojo(`La remedición ${rem.codigo} está FUERA DE TOLERANCIA${rem.febNoPer !== null ? ` (FEBNOPER ${Number(rem.febNoPer).toFixed(2)}%)` : ''}: el caso no se puede cerrar con este memo.`);
    else if (rem.dt === null) amarillo(`La remedición ${rem.codigo} no tiene FEBNOPER calculado.`);
    if (rem.dt !== null && !rem.valida) amarillo(`La remedición ${rem.codigo} no es una medición válida.`);
  }
  if (rem && !antesDespues(ctx, rem)) amarillo(`El memo sale sin la hoja "Antes y después": falta ${usuarioInicial(ctx) ? 'el TXT de la remedición' : 'el TXT del usuario en el estudio'}.`);
  const trabajos = trabajosCierre(ctx.est?.cierre).filter(t => String(t.texto || '').trim());
  if (!trabajos.length) rojo('Faltan los trabajos ejecutados.');
  trabajos.forEach(t => {
    if (!String(t.wo || '').trim()) rojo(`Falta la orden de trabajo de: ${t.texto}.`);
    if (!t.fecha) amarillo(`Falta la fecha de: ${t.texto}.`);
  });
  if (!String(ctx.est?.cierre?.tapFinal || '').trim()) amarillo('Falta la posición final del TAP.');
  const todo = [m.apertura, ...m.resumen, ...m.trabajosTexto, m.fraseCierre].join('\n');
  if (/\[completar\]/.test(todo)) amarillo('Quedan datos por completar ([completar]) en el texto.');
  return A;
}

// Todo el memo de cierre listo para el Word (mismo modelo que el memo CPT I, con tipo 'cierre')
export function modeloCierre(ctx, rem, { fecha, codigoCPTI: codigo, firmantes = FIRMANTES_VACIOS } = {}) {
  const cierre = ctx.est?.cierre || {}; const memo = ctx.est?.memo || {};
  const lineas = v => String(v).split(/\n+/).map(s => s.trim()).filter(Boolean);
  const resumen = cierre.textos?.resumen ? lineas(cierre.textos.resumen) : memo.textos?.resumen ? lineas(memo.textos.resumen) : textoResumen(ctx);
  const f = cierre.fecha || fecha;
  return {
    tipo: 'cierre', asunto: ASUNTO_CIERRE, codigoCaso: String(ctx.caso?.codigo || '').trim() || C, fecha: fechaMemo(f), fechaISO: f, codigo: codigo || C,
    apertura: cierre.textos?.apertura ? String(cierre.textos.apertura).trim() : memo.textos?.apertura ? String(memo.textos.apertura).trim() : textoApertura(ctx),
    resumen, trabajosTexto: cierre.textos?.trabajos ? lineas(cierre.textos.trabajos) : textoTrabajos(cierre),
    fraseCierre: cierre.textos?.frase ? String(cierre.textos.frase).trim() : textoFraseCierre(rem),
    recomendaciones: trabajosCierre(cierre).map(t => String(t.texto || '').trim()).filter(Boolean),
    adjuntos: ADJUNTOS_MEMO, firmantes: firmantes.map((x, i) => ({ ...FIRMANTES_VACIOS[i], ...x })), anexos: anexosCierre(ctx, rem),
  };
}
