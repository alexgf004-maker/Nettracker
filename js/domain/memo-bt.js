// Memo CPT I de BT (Fase 5): borrador del memorando de la Unidad de Calidad INNOVA a la Unidad de Calidad DELSUR, armado
// con el caso y su estudio (Fase 3). La redacción es la de los memos actuales del equipo. Lo que la app no sabe queda
// como [completar] (texto) o [insertar] (gráficas, fotos y planos que se pegan en Word). Funciones puras.
// Confirmado por el equipo:
// - Código CPT I-NNN-AAAA: correlativo por año (NNN) que da la app; vuelve a 001 cada año.
// - Fecha límite de los trabajos: se sugiere la fecha del memo + 20 días (editable); aviso si pasa de los 90 días.
// - Firmantes: casi nunca cambian; se configuran una vez (config/memoBT) y se pueden editar.
// - La tabla "Ejecutado por / voltajes antes y después / posición del TAP" va siempre (en blanco: se llena en campo).
import { ANEXOS_FOTO, bloqueFotos } from './fotos-memo.js';
import { bloquesDibujo, revisarDibujo } from './plano-caso.js';
import { hallazgosLevantamiento, parrafoHallazgos } from './inspeccion-red.js';
import { baseDesbalance, desbalance, repotenciacion, repotenciarPropuesto, tamanosEstudio, trasladoCarga } from './estudio-bt.js';
import { placaDe, resumenProyectado, tapPorVecino } from './tap.js';
import { arranques } from './pistas.js';
import { MESES } from './trabajo.js';

export const ASUNTOS_MEMO = {
  ft: 'USUARIO FUERA DE TOLERANCIA',
  estudio: 'ESTUDIO POR VARIACIONES DE VOLTAJE',
  tendencia: 'USUARIO CON TENDENCIA A BAJO VOLTAJE',
};
export const DIAS_FECHA_LIMITE = 20;
export const FIRMANTES_VACIOS = [
  { nombre: '', unidad: 'Unidad de Calidad INNOVA' }, { nombre: '', unidad: 'Unidad de Calidad DELSUR' },
  { nombre: '', unidad: 'Unidad de Calidad INNOVA' }, { nombre: '', unidad: 'Unidad de Calidad DELSUR' },
];
export const ADJUNTOS_MEMO = ['Perfil de voltaje del cliente.', 'Parámetros de centro de transformador', 'Plano de ubicación IGEA.', 'Plano de ubicación de los suministros.', 'Anexos'];
export const NOTIFICAR = 'Notificar al finalizar los trabajos';
const C = '[completar]';

const LETRA_FASE = { 1: 'A', 2: 'B', 3: 'C' };
const n1 = v => (v === null || v === undefined || !Number.isFinite(Number(v)) ? C : Number(v).toFixed(1));
const n2 = v => (v === null || v === undefined || !Number.isFinite(Number(v)) ? C : Number(v).toFixed(2));
const pctTxt = (f, dec = 2) => (f === null || f === undefined ? C : `${(f * 100).toFixed(dec)}%`);
const corto = v => String(Number(Number(v).toFixed(2))); // 2.50 → "2.5"
const num = x => { const n = Number(String(x ?? '').replace(',', '.')); return x !== '' && x !== null && x !== undefined && Number.isFinite(n) ? n : null; };
const nc = v => { const s = String(v ?? '').trim(); return !s ? C : /^NC/i.test(s) ? s.toUpperCase() : `NC${s}`; };
const o = v => String(v ?? '').trim() || C;

// "06 de enero del 2026"
export function fechaMemo(fecha) {
  const [y, m, d] = String(fecha || '').split('-').map(Number);
  return y && m && d ? `${String(d).padStart(2, '0')} de ${MESES[m - 1].toLowerCase()} del ${y}` : C;
}
// "26/enero/2026" (como en la frase de la fecha límite)
export function fechaLimiteTexto(fecha) {
  const [y, m, d] = String(fecha || '').split('-').map(Number);
  return y && m && d ? `${String(d).padStart(2, '0')}/${MESES[m - 1].toLowerCase()}/${y}` : C;
}
const sumar = (fecha, dias) => { const t = new Date(`${fecha}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + dias); return t.toISOString().slice(0, 10); };
export const fechaLimiteSugerida = fecha => (fecha ? sumar(fecha, DIAS_FECHA_LIMITE) : '');

// Correlativo: "CPT I-004-2026"; el siguiente es el último que dio la app en el año + 1, sin los que ya tiene algún caso
export const codigoCPTI = (n, anio) => `CPT I-${String(n).padStart(3, '0')}-${anio}`;
export const siguienteCorrelativo = (ultimos = {}, anio, usados = new Map()) => { let n = (Number(ultimos?.[anio]) || 0) + 1; while (usados.has(n)) n++; return n; };
export function leerCodigoCPTI(texto) {
  const m = String(texto || '').toUpperCase().match(/CPT[\s_]*I[\s_]*-[\s_]*(\d{1,4})[\s_]*-[\s_]*(\d{4})(?!\d)/);
  return m ? { n: Number(m[1]), anio: Number(m[2]) } : null;
}

// Puntos principales del estudio
const usuarioDe = puntos => puntos.find(p => p.rol === 'usuario' && p.analisis) || null;
const trafosDe = puntos => puntos.filter(p => p.rol === 'transformador');
// El transformador del caso: el que se llama como el verificado (o el del caso); si no, el primero
export function trafoPrincipal(puntos, est = {}) {
  const ts = trafosDe(puntos); const nombre = String(est.trafoVerificado || est.trafoCaso || '').trim().toUpperCase();
  return ts.find(p => String(p.nombre || '').trim().toUpperCase() === nombre) || ts[0] || null;
}
const nombreTrafo = (t, est) => String(est.trafoVerificado || t?.nombre || est.trafoCaso || '').trim() || C;
const tapTexto = p => (p?.tapon ? (String(p.tapDeducido || '').trim() ? `TAP de tapón (posición deducida: TAP ${String(p.tapDeducido).trim()})` : 'TAP de tapón (no es posible identificar la posición)') : p?.tapActual ? `TAP ${p.tapActual}` : `TAP ${C}`);
const kvaTxt = p => (num(p?.kva) !== null ? corto(num(p.kva)) : C);
const condicionTxt = a => (a?.condicion === 'sobretension' ? 'alto voltaje' : a?.condicion === 'subtension' ? 'bajo voltaje' : '');
const esFT = a => a?.dtft === 'FT';
// FebNoPer por fase: "un FEBNOPER de 54.52% en la fase A y un FEBNOPER de 80.36% en la fase B"
function febPorFase(a) {
  const partes = a.fases.map(f => `un FEBNOPER de ${pctTxt(a.resumen.porFase?.[f]?.febNoPer)} en la fase ${LETRA_FASE[f]}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0];
}

// Asunto sugerido: CR → fuera de tolerancia; RE FT → estudio por variaciones; RE DT con registros bajos → tendencia
export function asuntoSugerido({ tipo, usuario }) {
  if (tipo !== 'reclamo') return 'ft';
  if (esFT(usuario)) return 'estudio';
  return usuario?.bajos > 0 || usuario?.condicion === 'subtension' ? 'tendencia' : 'estudio';
}

// ctx: { tipo: 'campana'|'reclamo', caso: { codigo, nc, nombre, direccion, medidor, alimentador }, est, puntos, rt }
// usuarioFT: del análisis del punto del usuario (si no hay, del resultado del caso)
// null: no hay medición del usuario ni es un caso FT, así que no se puede decir si salió dentro o fuera
const usuarioFT = ctx => { const u = usuarioDe(ctx.puntos); const x = u?.analisis?.dtft; return x === 'FT' ? true : x === 'DT' ? false : ctx.caso?.ft ? true : null; };

export function textoApertura(ctx) {
  const { caso = {}, est = {} } = ctx; const memo = est.memo || {};
  const ft = usuarioFT(ctx); const t = trafoPrincipal(ctx.puntos, est);
  const origen = ctx.tipo === 'reclamo' ? 'requerimiento por estudio de variaciones de voltaje' : 'campaña por regulación de tensión';
  const region = String(memo.region || '').trim();
  return `En atención a ${origen}, el usuario resultó ${ft === null ? C : ft ? 'fuera' : 'dentro'} de tolerancia respecto a los límites permisibles que se establecen por normativa SIGET. `
    + `El usuario${ft ? ' fuera de tolerancia' : ''} corresponde a ${o(caso.nombre).toUpperCase()} con número de contrato ${nc(caso.nc)} y medidor ${o(caso.medidor)}; ubicados en ${o(caso.direccion).toUpperCase()}. `
    + `Posteriormente, en levantamiento de campo se pudo corroborar que se encuentra conectado al centro de transformación, con código ${nombreTrafo(t, est)}, `
    + `alimentado por ${o(memo.alimentador || caso.alimentador)}, en la ${region ? (/^\d+$/.test(region) ? `REGION ${region}` : region.toUpperCase()) : `REGION ${C}`}.`;
}

// Lo que va en negrita en la apertura (como la maqueta A2): usuario, NC, medidor, dirección, DS, alimentador y región,
// tal como aparecen en el texto (si el equipo lo editó y ya no están, no se resalta nada)
export function resaltarApertura(ctx) {
  const { caso = {}, est = {} } = ctx; const memo = est.memo || {};
  const region = String(memo.region || '').trim();
  return [String(caso.nombre || '').trim().toUpperCase(), caso.nc ? nc(caso.nc) : '', String(caso.medidor || '').trim(), String(caso.direccion || '').trim().toUpperCase(),
    nombreTrafo(trafoPrincipal(ctx.puntos || [], est), est), String(memo.alimentador || caso.alimentador || '').trim(),
    region ? (/^\d+$/.test(region) ? `REGION ${region}` : region.toUpperCase()) : ''].filter(x => x && x !== C);
}

// Resumen: párrafos (el primero va después de "Resumen:")
export function textoResumen(ctx) {
  const { est = {}, puntos = [] } = ctx; const memo = est.memo || {};
  const t = trafoPrincipal(puntos, est); const ta = t?.analisis; const u = usuarioDe(puntos); const ua = u?.analisis;
  const P = [];
  let p1 = `En inspección se identificó que el usuario está siendo alimentado por el transformador${memo.privada ? ' privado' : ''} ${nombreTrafo(t, est)}, unidad de ${kvaTxt(t)} KVA con ${tapTexto(t)}.`;
  if (ta?.demanda) p1 += ` En el transformador se registra una demanda promedio de ${n2(ta.demanda.prom)} KVA y una demanda máxima de ${n2(ta.demanda.max)} KVA. Este se encuentra operando a ${pctTxt(ta.cargabilidad)} de su capacidad nominal.`;
  if (esFT(ta) && condicionTxt(ta)) p1 += ` El transformador presenta transgresiones por ${condicionTxt(ta)}.`;
  P.push(p1);
  if (memo.privada && !puntos.some(x => /privad/i.test(x.notas || ''))) P.push('La red que alimenta al usuario es de propiedad privada.');
  // Muestras en otros transformadores y puntos de la red
  for (const p of puntos) {
    if (p === t || p === u || !p.analisis) continue;
    const a = p.analisis;
    if (p.rol === 'transformador') {
      let s = `Se instaló muestra en ${o(p.nombre)}, unidad de ${kvaTxt(p)} KVA en ${tapTexto(p)}.`;
      if (a.demanda) s += ` Se registró una demanda promedio de ${n2(a.demanda.prom)} KVA y una demanda máxima de ${n2(a.demanda.max)} KVA. Se encuentra operando a ${pctTxt(a.cargabilidad)} de su capacidad instalada.`;
      if (esFT(a) && condicionTxt(a)) s += ` Presenta transgresión por ${condicionTxt(a)}.`;
      P.push(s);
    } else {
      P.push(`Se instaló muestra en ${o(p.nombre)}.${a.demanda ? ` En este punto se registró una demanda promedio de ${n2(a.demanda.prom)} KVA y una demanda máxima de ${n2(a.demanda.max)} KVA.` : ''}`);
    }
  }
  // Escenario de traslado de carga
  const tr = escenarioTraslado(est, puntos);
  if (tr) P.push(`Al trasladar la carga de ${o(tr.punto.nombre)} al ${o(tr.hacia.nombre)}, considerando los parámetros medidos en las muestras, este quedaría operando aproximadamente a ${pctTxt(tr.r.hacia.cargabilidad)} de su capacidad nominal. Por otro lado, el ${o(tr.desde.nombre)} quedaría operando a ${pctTxt(tr.r.desde.cargabilidad)} de su capacidad nominal.`);
  // Condición del usuario (siempre, con su FEBNOPER)
  if (ua?.resumen) {
    P.push(esFT(ua)
      ? `En el usuario se registró un FEBNOPER de ${pctTxt(ua.resumen.febNoPer)}${condicionTxt(ua) ? ` por ${condicionTxt(ua)}` : ''}: ${febPorFase(ua)}.`
      : `El usuario se encuentra dentro de tolerancia, con un FEBNOPER de ${pctTxt(ua.resumen.febNoPer)}.${ua.bajos > 0 ? ' Sin embargo, mantiene una tendencia con bajo voltaje.' : ''}`);
  }
  // Notas de inspección de los puntos (daños, red privada, trabajos en la zona…)
  puntos.filter(p => String(p.notas || '').trim()).forEach(p => P.push(String(p.notas).trim().replace(/([^.])$/, '$1.')));
  // Lo visto en el levantamiento de la red del caso
  if (ctx.red?.l) { const visto = parrafoHallazgos(hallazgosLevantamiento(ctx.red.l)); if (visto) P.push(visto); }
  const dist = num(u?.distancia) ?? num(ctx.dibujo?.distancia) ?? num(ctx.red?.distancia); const fase = String(u?.faseConexion || '').trim();
  P.push(`El usuario se encuentra conectado a una distancia aproximada de ${dist !== null ? corto(dist) : C} m de la fuente de alimentación${fase ? `, conectado en la fase ${fase.toUpperCase()}` : ''}.`);
  return P;
}

export function escenarioTraslado(est = {}, puntos = []) {
  const e = est.escenario || {};
  const punto = puntos.find(p => p.pid === e.punto); const desde = puntos.find(p => p.pid === e.desde); const hacia = puntos.find(p => p.pid === e.hacia);
  if (!punto?.analisis?.demanda || !desde?.analisis || !hacia?.analisis) return null;
  const r = trasladoCarga({ desde: { demanda: desde.analisis.demanda?.max, kva: desde.analisis.kva }, hacia: { demanda: hacia.analisis.demanda?.max, kva: hacia.analisis.kva }, carga: punto.analisis.demanda.max });
  return { punto, desde, hacia, r };
}

// Qué va en los anexos de cada punto (el equipo elige; pedido: "hay ocasiones donde no es necesario agregar flicker, pero
// sí corrientes máximas o voltajes mínimos"). Por defecto, lo que salía antes. Se guarda en el punto: incluir = { clave: bool }.
export const CONTENIDO_PUNTO = [
  { grupo: 'Tensión', clave: 'tensionProm', nombre: 'Promedio', defecto: true },
  { grupo: 'Tensión', clave: 'tensionMax', nombre: 'Máximas', defecto: false },
  { grupo: 'Tensión', clave: 'tensionMin', nombre: 'Mínimas', defecto: false },
  { grupo: 'Corriente', clave: 'corrienteProm', nombre: 'Promedio', defecto: true },
  { grupo: 'Corriente', clave: 'corrienteMax', nombre: 'Máximas', defecto: false },
  { grupo: 'Otros', clave: 'flicker', nombre: 'Flicker', defecto: true },
  { grupo: 'Otros', clave: 'cargabilidad', nombre: 'Demanda / cargabilidad', defecto: true, soloConDemanda: true },
];
export const CONTENIDO_SIMULACION = [
  { clave: 'graficas', nombre: 'Gráficas', defecto: true },
  { clave: 'tabla', nombre: 'Tabla antes y después', defecto: true },
];
export function incluye(pt, clave) {
  const v = pt?.incluir?.[clave];
  return typeof v === 'boolean' ? v : !!CONTENIDO_PUNTO.find(c => c.clave === clave)?.defecto;
}
export function incluyeSimulacion(est, clave) {
  const v = est?.simulacionMemo?.[clave];
  return typeof v === 'boolean' ? v : !!CONTENIDO_SIMULACION.find(c => c.clave === clave)?.defecto;
}

// Cambio de TAP que propone el estudio: el recomendado o, si el TAP solo no resuelve, el de menor FebNoPer
export function cambioTap(ctx) {
  const rt = ctx.rt; const actual = ctx.est?.tap?.actual;
  const pos = rt?.recomendado || rt?.referencia;
  if (!pos || String(pos.pos) === String(actual)) return null;
  return { pos: pos.pos, pasos: Math.abs(Number(pos.pos) - Number(actual)), cambio: pos.cambio, factor: pos.factor, sube: pos.cambio > 0, resuelve: !!rt.recomendado, puntos: pos.puntos };
}
const pasoTxt = c => `${corto(Math.abs(c.cambio))}%`;

// Recomendaciones sugeridas: [{ clave, texto }] (el equipo las quita o las edita; "Notificar…" va siempre al final)
export function recomendacionesSugeridas(ctx) {
  const { est = {}, puntos = [], caso = {} } = ctx;
  const t = trafoPrincipal(puntos, est); const nt = nombreTrafo(t, est); const u = usuarioDe(puntos);
  const tol = Math.round((t?.analisis?.tol || u?.analisis?.tol || 0.07) * 100);
  const R = [];
  const c = cambioTap(ctx);
  // Sin la red o la posición actual del TAP no se puede simular: si hay registros fuera por alto o bajo voltaje se
  // propone validar y regular "1 o 2 TAP según la posición actual" (redacción del memo CPT I-010-2026). Primero manda
  // la condición del trafo; si el trafo está bien, la del usuario.
  const sinPosicion = !placaDe(est.tap, est.tap?.actual);
  const cond = [t?.analisis, u?.analisis].map(a => (a && (a.altos > 0 || a.bajos > 0) ? a.condicion : null)).find(x => x && x !== 'normal') || null;
  if (t?.tapon || (sinPosicion && cond)) R.push({ clave: 'validar_tap', texto: `Validar posición de TAP en el ${nt}` });
  if (sinPosicion && cond) R.push({ clave: 'regular_tap', texto: `Regular TAP en el ${nt}, ${cond === 'subtension' ? 'aumentar' : 'disminuir'} 1 o 2 TAP según la posición actual. Considerando una banda de regulación de ±${tol}% la tensión nominal` });
  if (c) R.push({ clave: 'regular_tap', texto: `Regular TAP en el ${nt}, ${c.sube ? 'aumentar' : 'disminuir'} ${c.pasos} TAP [${pasoTxt(c)}], dejar en TAP ${c.pos}. Considerando una banda de regulación de ±${tol}% la tensión nominal` });
  for (const p of trafosDe(puntos)) {
    const d = p.analisis && desbalance(p.analisis.I);
    if (d && d.trasladar >= 0.5) R.push({ clave: `balanceo_${p.pid}`, texto: `Realizar balanceo de carga en la red alimentada por el ${p === t ? nt : o(p.nombre)}, trasladar ${Math.round(d.trasladar)} A de la fase ${LETRA_FASE[d.faseAlta]} a la fase ${LETRA_FASE[d.faseBaja]}` });
  }
  const tr = escenarioTraslado(est, puntos);
  if (tr) R.push({ clave: 'traslado', texto: `Trasladar la carga de ${o(tr.punto.nombre)} al ${o(tr.hacia.nombre)}` });
  if (t && repotenciarPropuesto(est, puntos)) {
    const rep = repotenciacion(t.analisis, { objetivo: (num(est.objetivo) || 80) / 100, tamanos: tamanosEstudio(est) });
    R.push({ clave: 'repotenciar', texto: `Se recomienda repotenciar la unidad ${nt} a capacidad de ${rep?.sugerido ? corto(rep.sugerido) : C} KVA` });
  }
  const du = u?.analisis && desbalance(u.analisis.I, { base: 'prom' });
  if (du && du.trasladar >= 0.5) R.push({ clave: 'usuario_balanceo', marcada: false, texto: `Se recomienda al usuario ${nc(caso.nc)} realizar un balanceo de carga en su red interna con personal acreditado por SIGET` });
  const au = u?.analisis?.lectura && arranques(u.analisis.lectura, { fases: u.analisis.fases, nominal: 120, tol: u.analisis.tol });
  if (au) R.push({ clave: 'usuario_arranques', marcada: false, texto: `Se recomienda al usuario ${nc(caso.nc)} revisar su carga interna con arranques fuertes (motores, bombas o compresores) con personal acreditado por SIGET` });
  return R;
}

// Una sugerida va en el memo si está marcada (las que no van marcadas de entrada llevan marcada: false)
export const recomendacionMarcada = (r, memo = {}) => (memo.quitar?.[r.clave] === undefined ? r.marcada !== false : !memo.quitar[r.clave]);

// Recomendaciones finales: las sugeridas que siguen marcadas (con su texto editado), las que se escribieron aparte
// (una por línea) y "Notificar al finalizar los trabajos"
export function recomendacionesMemo(ctx) {
  const memo = ctx.est?.memo || {};
  const sug = recomendacionesSugeridas(ctx).filter(r => recomendacionMarcada(r, memo)).map(r => String(memo.rec?.[r.clave] ?? r.texto).trim()).filter(Boolean);
  const extra = String(memo.extras || '').split('\n').map(s => s.trim()).filter(Boolean);
  return [...sug, ...extra, NOTIFICAR];
}

// Anexos: bloques como los del informe (h, p, grafica, tabla) con la redacción de los memos actuales
export function anexosMemo(ctx) {
  const { est = {}, puntos = [], caso = {} } = ctx;
  const t = trafoPrincipal(puntos, est); const nt = nombreTrafo(t, est); const u = usuarioDe(puntos);
  const B = [];
  // Lo que va en la primera página (recomendaciones marcadas): su porqué va junto a los datos que lo respaldan
  const marcadas = new Set(recomendacionesSugeridas(ctx).filter(r => recomendacionMarcada(r, est.memo || {})).map(r => r.clave));
  const h = texto => B.push({ t: 'h', nivel: 2, texto });
  const p = texto => B.push({ t: 'p', texto });
  const g = texto => B.push({ t: 'grafica', texto });
  h('Resumen de punto medido');
  B.push({ t: 'grafica', doc: true, texto: 'Resumen de punto medido descargado del sistema de DELSUR' });
  // Por punto, como en los memos del equipo: tensión, corriente (con su tabla Máx / Prom), flicker (percentil 95) y, en
  // el transformador, cargabilidad. Las gráficas llevan g (lo que se grafica) y la app las pone como gráficas de Word.
  const dm = s => { const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})/); return m ? `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}` : ''; };
  const dec = (v, k) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? C : Number(v).toFixed(k));
  const tabla = (encabezado, filas) => B.push({ t: 'tabla', estilo: 'parametros', encabezado: ['Parámetros', ...encabezado], filas });
  for (const pt of puntos) {
    const a = pt.analisis; if (!a?.resumen) continue;
    const esU = pt === u; const esT = pt.rol === 'transformador';
    const nombre = esU ? `el usuario ${nc(caso.nc)}` : esT ? `el ${pt === t ? nt : o(pt.nombre)}` : o(pt.nombre);
    const unidad = esT ? `, unidad de ${kvaTxt(pt)} KVA en ${tapTexto(pt)}` : '';
    // Lo que va en el título de las gráficas: "NC102609701", "DS111530 (50 KVA)"
    const etiqueta = esU ? nc(caso.nc) : esT ? `${pt === t ? nt : o(pt.nombre)}${num(pt.kva) !== null ? ` (${kvaTxt(pt)} KVA)` : ''}` : o(pt.nombre);
    const G = (tipo, texto) => B.push({ t: 'grafica', texto, g: { tipo, pid: pt.pid, etiqueta } });
    const quien = esU ? 'El usuario' : esT ? 'El transformador' : 'El punto';
    const periodo = a.lectura?.inicio && a.lectura?.fin ? ` del ${dm(a.lectura.inicio)} al ${dm(a.lectura.fin)}` : '';
    h(`Parámetros eléctricos en ${nombre}`);
    // Resumen de la medición (pedido del equipo: los datos que respaldan el FebNoPer, como el cuadro del Excel)
    const r0 = a.resumen; const l = a.lectura || {};
    const paso = l.t?.length > 1 ? Math.round(l.t.slice(1).map((x, i) => x - l.t[i]).sort((x, y) => x - y)[Math.floor((l.t.length - 1) / 2)]) : null;
    const dias = l.t?.length > 1 ? Math.round((l.t[l.t.length - 1] - l.t[0] + (paso || 0)) / 1440 * 10) / 10 : null;
    B.push({ t: 'tabla', estilo: 'parametros', encabezado: ['Periodo', 'Registros', 'Inválidos', 'Válidos', 'Fuera de banda', 'FEBNOPER', 'Estado'],
      filas: [[`${dm(l.inicio)} al ${dm(l.fin)}${dias ? ` (${corto(dias)} días)` : ''}`, String(r0.total), String(r0.invalidos), String(r0.validos), String(r0.ft), pctTxt(r0.febNoPer), esFT(a) ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA']] });
    const tolP = Math.round(a.tol * 100);
    B.push({ t: 'nota', texto: `Banda de ±${tolP}% de 120 V (${n1(120 * (1 - a.tol))} a ${n1(120 * (1 + a.tol))} V); fuera de tolerancia si el FEBNOPER supera el 5%.${paso ? ` Registros cada ${paso} minutos.` : ''} Inválido: alguna fase bajo el 70% del nominal.` });
    const h3 = texto => B.push({ t: 'h', nivel: 3, texto });
    const minFase = k => { const xs = a.fases.map(f => [f, a.U[f]?.[k]]).filter(([, v]) => v !== null && v !== undefined); return xs.length ? xs.reduce((m, x) => ((k === 'max' ? x[1] > m[1] : x[1] < m[1]) ? x : m)) : null; };
    const verTension = ['tensionProm', 'tensionMax', 'tensionMin'].some(k => incluye(pt, k));
    if (verTension) h3('Perfil de tensión');
    let s = `Se presenta el perfil de tensión promedio en ${nombre}${unidad}.`;
    if (esFT(a)) s += ` ${esT ? 'El transformador presenta' : 'Presenta'} transgresión${condicionTxt(a) ? ` por ${condicionTxt(a)}` : ''}: ${febPorFase(a)}.`;
    else if (!a.resumen.febNoPer) s += ` En el periodo de medición${periodo} todos sus registros están dentro de los límites permisibles.`;
    else s += ` En el periodo de medición${periodo} se registró un FEBNOPER de ${pctTxt(a.resumen.febNoPer)}, dentro de tolerancia.`;
    if (!esFT(a) && a.bajos > 0 && esU) s += ' Sin embargo, mantiene una tendencia con bajo voltaje.';
    if (incluye(pt, 'tensionProm')) { p(s); G('tension', `Perfil de tensión promedio en ${nombre}`); }
    for (const [k, clave, tipo, palabra] of [['max', 'tensionMax', 'tensionMax', 'máximas'], ['min', 'tensionMin', 'tensionMin', 'mínimas']]) {
      if (!incluye(pt, clave)) continue;
      const x = minFase(k);
      p(`Se presenta el perfil de tensiones ${palabra} en ${nombre}.${x ? ` La tensión ${k === 'max' ? 'máxima' : 'mínima'} registrada fue de ${n1(x[1])} V en la fase ${LETRA_FASE[x[0]]}${k === 'min' && x[1] < 120 * (1 - a.tol) ? `, bajo el límite de ${n1(120 * (1 - a.tol))} V` : k === 'max' && x[1] > 120 * (1 + a.tol) ? `, sobre el límite de ${n1(120 * (1 + a.tol))} V` : ''}.` : ''}`);
      G(tipo, `Perfil de tensiones ${palabra} en ${nombre}`);
    }
    const fases = a.fases.filter(f => a.I[f]);
    if (fases.length && (incluye(pt, 'corrienteProm') || incluye(pt, 'corrienteMax'))) {
      h3('Perfil de corriente');
      const [f0, ...resto] = fases;
      let si = `Se presenta el perfil de corriente promedio en ${nombre}. Se registró una corriente promedio de ${n2(a.I[f0].prom)} A y una corriente máxima de ${n2(a.I[f0].max)} A en la fase ${LETRA_FASE[f0]}.`;
      resto.forEach(f => { si += ` En la fase ${LETRA_FASE[f]} se registró una corriente promedio de ${n2(a.I[f].prom)} A y una corriente máxima de ${n2(a.I[f].max)} A.`; });
      if (esT && a.iNominal) si += a.fasesSobreNominal.length ? ` Se supera la corriente nominal (${n2(a.iNominal)} A) en la fase ${a.fasesSobreNominal.map(f => LETRA_FASE[f]).join(' y ')}.` : ` No se supera la corriente nominal, ${n2(a.iNominal)} A.`;
      const d = desbalance(a.I, { base: baseDesbalance(esU ? 'usuario' : pt.rol) });
      if (d && d.dif >= 1) {
        si += ` Existe desbalance de carga${d.base === 'prom' ? ' entre las corrientes promedio' : ''}, aproximadamente ${Math.round(d.dif)} A.`;
        if (esT && marcadas.has(`balanceo_${pt.pid}`)) si += ` Por esto se propone trasladar ${Math.round(d.trasladar)} A de la fase ${LETRA_FASE[d.faseAlta]} a la fase ${LETRA_FASE[d.faseBaja]}, con lo que las fases quedarían equilibradas.`;
        if (esU && marcadas.has('usuario_balanceo')) si += ' Por esto se recomienda al usuario balancear las cargas de su red interna.';
      }
      // Arranques: la máxima muchas veces el promedio (pedido del equipo)
      const ar = a.lectura && arranques(a.lectura, { fases: a.fases, nominal: 120, tol: a.tol });
      if (ar) {
        const x = ar[0];
        si += ` La corriente máxima de la fase ${LETRA_FASE[x.fase]} es unas ${Math.round(x.veces)} veces su promedio, lo que indica picos cortos de corriente, como el arranque de un motor${x.caidas ? `; ${x.coinciden} de los ${x.caidas} intervalos con la tensión mínima bajo el límite coinciden con esos picos` : ''}.`;
        if (esU && marcadas.has('usuario_arranques')) si += ' Por esto se recomienda al usuario revisar su carga interna.';
      }
      p(si);
      if (incluye(pt, 'corrienteProm')) G('corriente', `Perfil de corriente promedio en ${nombre}`);
      if (incluye(pt, 'corrienteMax')) G('corrienteMax', `Perfil de corrientes máximas en ${nombre}`);
      tabla(fases.map(f => `I${f} [A]`), [['Máx', ...fases.map(f => dec(a.I[f].max, 3))], ['Prom', ...fases.map(f => dec(a.I[f].prom, 3))]]);
    }
    if (a.pst && incluye(pt, 'flicker')) {
      h3('Flicker');
      const fp = Object.keys(a.pst);
      const valores = fp.map((f, k) => `${k ? 'un valor de ' : ''}${dec(a.pst[f], 2)} p.u. en la fase ${LETRA_FASE[f]}`);
      const sobre = fp.filter(f => a.pst[f] > 1);
      p(`Se presenta el perfil de distorsión por flicker en ${nombre}. Al calcular el percentil 95 se obtiene un valor de ${valores.length > 1 ? `${valores.slice(0, -1).join(', ')} y ${valores[valores.length - 1]}` : valores[0]}. Según normativa de calidad del producto técnico, acuerdo 38-E-2015 anexo D, el valor PST no debe superar la unidad. ${sobre.length ? `${quien} supera la unidad en la fase ${sobre.map(f => LETRA_FASE[f]).join(' y ')}.` : `${quien} se encuentra dentro de tolerancia.`}`);
      G('pst', `Perfil de distorsión por efecto parpadeo en ${nombre}`);
      tabla(fp.map(f => `U${f} [PST]`), [['Percentil 95%', ...fp.map(f => dec(a.pst[f], 4))]]);
    }
    if (a.demanda && incluye(pt, 'cargabilidad')) {
      h3(esT && a.kva ? 'Cargabilidad' : 'Demanda');
      let sd = `Se presenta el perfil de demanda en ${nombre}${esT ? `, unidad de ${kvaTxt(pt)} KVA` : ''}. Se registró una demanda promedio de ${n2(a.demanda.prom)} KVA y una demanda máxima de ${n2(a.demanda.max)} KVA.${esT && a.cargabilidad !== null ? ` El transformador se encuentra operando a ${pctTxt(a.cargabilidad, 1)} de su capacidad nominal.` : ''}`;
      if (pt === t && marcadas.has('repotenciar')) {
        const rep = repotenciacion(a, { objetivo: (num(est.objetivo) || 80) / 100, tamanos: tamanosEstudio(est) });
        if (rep?.sugerido) sd += ` Por esto se propone repotenciar a ${corto(rep.sugerido)} KVA: con la demanda máxima registrada, la nueva unidad operaría al ${pctTxt(rep.cargaSugerido, 1)} de su capacidad.`;
      }
      p(sd);
      G(esT && a.kva ? 'cargabilidad' : 'demanda', `Perfil de demanda en ${nombre}`);
      const k = a.kva;
      tabla(k ? ['STOTAL [KVA]', '% Capacidad'] : ['STOTAL [KVA]'], [['Máx', dec(a.demanda.max, 3), ...(k ? [pctTxt(a.demanda.max / k, 1)] : [])], ['Prom', dec(a.demanda.prom, 3), ...(k ? [pctTxt(a.demanda.prom / k, 1)] : [])]]);
    }
  }
  // Escenario de traslado de carga
  const tr = escenarioTraslado(est, puntos);
  if (tr) {
    h('Escenario de traslado de carga');
    B.push({ t: 'tabla', encabezado: ['Transformador', 'Demanda máxima (KVA)', 'Cargabilidad'], filas: [
      [`${o(tr.desde.nombre)} (− ${n2(tr.punto.analisis.demanda.max)})`, n2(tr.r.desde.demanda), pctTxt(tr.r.desde.cargabilidad)],
      [`${o(tr.hacia.nombre)} (+ ${n2(tr.punto.analisis.demanda.max)})`, n2(tr.r.hacia.demanda), pctTxt(tr.r.hacia.cargabilidad)],
    ] });
  }
  // Placa y simulación de TAP en el transformador y en el usuario
  if (t) {
    h(`Placa técnica del ${nt}`); B.push({ t: 'grafica', foto: true, texto: `Placa técnica del ${nt}` });
    // TAP con tapón: cómo se dedujo la posición con el transformador vecino de la misma fase de MT (pedido del equipo)
    if (t.tapon) {
      const fz = (t.analisis?.fases || []).filter(f => t.analisis.U[f]?.prom != null);
      const vDS = num(t.tapDSV) ?? (fz.length ? fz.reduce((x, f) => x + t.analisis.U[f].prom, 0) / fz.length : null);
      const v = tapPorVecino(est.tap, { posVecino: t.tapVecinoPos, vVecino: num(t.tapVecinoV), vDS });
      const vecino = o(t.tapReferencia);
      const miles = x => Math.round(x).toLocaleString('es-SV').replace(/,/g, ' ');
      h(`Posición del TAP en el ${nt}`);
      if (v) {
        p(`El TAP del ${nt} tiene tapón y su posición no es visible. Se dedujo con el transformador vecino ${vecino}, conectado a la misma fase de MT, con el TAP visible en la posición ${t.tapVecinoPos} (placa ${miles(v.placaVecino)} V), comparando las tensiones del secundario registradas en el mismo momento:`);
        B.push({ t: 'formula', texto: `Tensión del primario = ${n1(num(t.tapVecinoV))} V × ${miles(v.placaVecino)} V / ${v.secundario} V = ${miles(v.primario)} V` });
        B.push({ t: 'formula', texto: `Placa del ${nt} = ${miles(v.primario)} V × ${v.secundario} V / ${n1(vDS)} V = ${miles(v.placa)} V` });
        p(`La placa más cercana es la de la posición ${v.pos} (${miles(v.placaPos)} V${v.otra ? `; la ${v.otra.pos} es ${miles(v.otra.placa)} V` : ''}), por lo que se considera el ${nt} en TAP ${v.pos}. Se recomienda validar la posición en campo al ejecutar los trabajos.`);
      } else if (String(t.tapDeducido || '').trim()) {
        p(`El TAP del ${nt} tiene tapón y su posición no es visible. Se considera en TAP ${String(t.tapDeducido).trim()}${String(t.tapReferencia || '').trim() ? `, tomado del transformador vecino ${vecino} conectado a la misma fase de MT` : ''}. Se recomienda validar la posición en campo al ejecutar los trabajos.`);
      } else p(`El TAP del ${nt} tiene tapón y no fue posible identificar su posición. Se recomienda validarla en campo.`);
    }
  }
  const c = cambioTap(ctx);
  if (c) {
    const verbo = `${c.sube ? 'aumentando' : 'disminuyendo'} ${c.pasos} TAP [${pasoTxt(c)}]`;
    // Tensión promedio por fase hoy y con el TAP propuesto (sin los registros inválidos, bajo el 70 %)
    const proyeccionPunto = pt => {
      const a0 = pt?.analisis; const L = a0?.lectura; if (!L) return null;
      const fs = a0.fases.filter(f => L.U[f]?.v);
      const U = Object.fromEntries(fs.map(f => [f, { ...L.U[f], v: L.U[f].v.map(x => (x === null || x === undefined || x < 84 ? null : x)) }]));
      const nF = Number(pt.fases) || 3;
      return { fs, hoy: resumenProyectado(U, nF, 120, a0.tol, 1), con: resumenProyectado(U, nF, 120, a0.tol, c.factor) };
    };
    // Antes y después (pedido del equipo: decir qué se logra con el cambio): FEBNOPER y tensión mínima hoy y con el TAP
    const resultado = (nombrePt, quien) => {
      const conLectura = puntos.filter(x => x.analisis?.lectura);
      const i = conLectura.findIndex(x => x.nombre === nombrePt);
      const r = c.puntos?.[i]; const a0 = conLectura[i]?.analisis;
      if (!r || !a0) return '';
      // La tensión mínima de la tensión promedio (la que se simula y la de la tabla), sin los registros inválidos; no la
      // de la columna Min del TXT, que tiene caídas de un instante (salía 87.7 V "dentro de los límites")
      const sim = proyeccionPunto(conLectura[i]);
      const mins = sim ? Object.values(sim.hoy.est).map(x => x?.min).filter(v => v !== null && v !== undefined) : [];
      const umin = mins.length ? Math.min(...mins) : null;
      const hoy = `Hoy ${quien} tiene un FEBNOPER de ${pctTxt(a0.resumen.febNoPer)}${umin !== null ? ` y una tensión promedio mínima de ${n1(umin)} V` : ''}`;
      const con = `con el cambio quedaría en ${pctTxt(r.febNoPer)}${umin !== null ? ` y ${n1(umin * c.factor)} V` : ''}`;
      return ` ${hoy}; ${con}, ${r.dt ? 'dentro de' : 'todavía fuera de'} los límites permisibles por normativa SIGET.`;
    };
    // Tabla antes y después (pedido del equipo: ver cómo quedaría con el cambio): tensión promedio por fase máx / prom / mín
    // y FEBNOPER, hoy y con el TAP propuesto (sin los registros inválidos, bajo el 70 %)
    const antesDespues = pt => {
      const sim = proyeccionPunto(pt); if (!sim || !incluyeSimulacion(est, 'tabla')) return;
      const { fs, hoy, con } = sim;
      const col = (r, f, k) => (k === 'feb' ? pctTxt(r.resumen.porFase?.[f]?.febNoPer) : n1(r.est[f]?.[k]));
      B.push({ t: 'tabla', estilo: 'parametros', encabezado: ['Tensión promedio', ...fs.flatMap(f => [`U${f} hoy`, `U${f} con TAP ${c.pos}`])],
        filas: [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min'], ['FEBNOPER', 'feb']].map(([l, k]) => [l, ...fs.flatMap(f => [col(hoy, f, k), col(con, f, k)])]) });
    };
    const graficaSim = b => { if (incluyeSimulacion(est, 'graficas')) B.push(b); };
    if (t?.analisis) {
      h(`Simulación en el ${nt}`);
      p(`Se presenta la simulación del perfil de tensión promedio en el ${nt}, ${verbo}.${resultado(t.nombre, 'el transformador')}`);
      graficaSim({ t: 'grafica', texto: `Simulación del perfil de tensión promedio en el ${nt}`, g: { tipo: 'simulacion', pid: t.pid, etiqueta: `${nt}${num(t.kva) !== null ? ` (${kvaTxt(t)} KVA)` : ''}`, factor: c.factor, pos: c.pos } });
      antesDespues(t);
    }
    if (u) {
      h('Simulación en el usuario');
      p(`Se presenta la simulación del perfil de tensión promedio en el usuario ${nc(caso.nc)}, ${verbo} en el ${nt}.${resultado(u.nombre, 'el usuario')}`);
      graficaSim({ t: 'grafica', texto: 'Simulación del perfil de tensión promedio en el usuario', g: { tipo: 'simulacion', pid: u.pid, etiqueta: nc(caso.nc), factor: c.factor, pos: c.pos } });
      antesDespues(u);
    }
  }
  // Anexos (ubicación, referencia eléctrica, plano IGEA) con el diseño de las fotos si se subieron en el estudio; si no,
  // el recuadro para pegarlos. Luego las fotografías (pedido del equipo: los anexos van con las fotos)
  B.push({ t: 'h', nivel: 1, texto: 'ANEXOS' }); // aquí y no al inicio de los parámetros (como lo movió el equipo en su memo)
  for (const ax of ANEXOS_FOTO) {
    const bf = bloqueFotos(est.fotos, { anexo: ax.clave });
    // Referencia eléctrica: el plano y la BDI del dibujo del caso; la imagen que se haya subido va después
    const dib = ax.clave === 'referencia' ? bloquesDibujo(est, ctx.dibujo) : [];
    B.push(...dib);
    if (bf) B.push(bf); else if (!dib.some(b => b.plano)) { h(ax.titulo); g(ax.titulo); }
  }
  const fotos = bloqueFotos(est.fotos);
  h('Fotografías'); B.push(fotos || { t: 'grafica', foto: true, texto: 'Fotografías de la inspección' });
  return B;
}

// Informe no procedente BT (formato MT, pedido del equipo): texto sugerido de la inspección de la red y frase de cierre.
// Editables en el estudio (est.informeNP = { inspeccion, cierre }).
export const CIERRE_NO_PROCEDENTE = 'Con base en los resultados, la tensión en el punto de entrega del usuario se mantuvo dentro de los límites permisibles establecidos por la normativa SIGET durante el periodo de medición, por lo que el reclamo no procede.';
export function inspeccionSugerida(ctx) {
  const { est = {}, puntos = [], caso = {} } = ctx;
  const t = trafoPrincipal(puntos, est); const u = usuarioDe(puntos);
  const nt = t || est.trafoVerificado || est.trafoCaso ? nombreTrafo(t, est) : o(caso.ct);
  let s = `En la inspección de campo se verificó que el usuario ${nc(caso.nc)} se encuentra conectado al centro de transformación ${nt}`;
  if (t) s += `, unidad de ${kvaTxt(t)} KVA en ${tapTexto(t)}`;
  if (num(u?.distancia) !== null) s += `, a una distancia aproximada de ${corto(num(u.distancia))} m de la fuente de alimentación`;
  s += '.';
  const notas = puntos.map(p => String(p.notas || '').trim()).filter(Boolean);
  return [s, ...notas.map(x => `- ${x}`)].join('\n');
}

// Revisión de coherencia antes de descargar: [{ nivel: 'rojo'|'amarillo', texto }]
export function revisarMemo(ctx, textos) {
  const { est = {}, puntos = [], caso = {} } = ctx; const memo = est.memo || {};
  const A = []; const rojo = texto => A.push({ nivel: 'rojo', texto }); const amarillo = texto => A.push({ nivel: 'amarillo', texto });
  const todo = [textos.apertura, ...(textos.resumen || []), ...(textos.recomendaciones || [])].join('\n');
  const codigo = String(caso.codigo || '').trim();
  if (codigo && String(textos.codigoCaso || '').trim().toUpperCase() !== codigo.toUpperCase()) rojo(`El código del asunto (${textos.codigoCaso || 'vacío'}) no es el del caso (${codigo}).`);
  const ncCaso = String(caso.nc || '').replace(/^NC/i, '').trim();
  if (ncCaso && !todo.includes(ncCaso)) rojo(`El NC del caso (${ncCaso}) no aparece en el memo.`);
  const med = String(caso.medidor || '').trim();
  if (med && !todo.includes(med)) rojo(`El medidor del caso (${med}) no aparece en el memo.`);
  const t = trafoPrincipal(puntos, est);
  if (t) {
    const kva = num(t.kva); const sist = num(t.kvaSistema);
    if (kva === null) rojo(`Falta el kVA de placa del ${t.nombre || 'transformador'}: sin él no se calcula la cargabilidad.`);
    else {
      if (sist !== null && sist !== kva) rojo(`El kVA de placa del ${t.nombre} (${corto(kva)}) no coincide con el del sistema (${corto(sist)}).`);
      if (textos.resumen?.[0] && !new RegExp(`de ${corto(kva).replace('.', '\\.')} KVA`, 'i').test(textos.resumen[0])) rojo(`El kVA del transformador en el resumen no es el de la placa (${corto(kva)} KVA).`);
    }
  }
  const c = cambioTap(ctx);
  const recTap = (textos.recomendaciones || []).find(r => /regular tap/i.test(r));
  if (c && recTap && !recTap.includes(pasoTxt(c))) rojo(`El paso de TAP de la recomendación no coincide con la simulación (${pasoTxt(c)}).`);
  if (c && !c.resuelve) amarillo('Con ninguna posición de TAP quedan todos los puntos dentro de tolerancia: el TAP propuesto es el de menor FebNoPer; acompáñalo con otra acción.');
  // Sin simulación de TAP: decir qué falta (pedido del equipo: "no veo cómo quedarían después del cambio")
  if (!c && puntos.some(x => x.analisis && esFT(x.analisis))) {
    const falta = !String(est.tap?.red || '').trim() && !placaDe(est.tap, '1') ? 'la red y las placas del TAP (Proyección de TAP)'
      : !placaDe(est.tap, est.tap?.actual) ? `el TAP actual${t?.tapon ? ' (con tapón: usa la posición deducida)' : ''}`
        : ctx.rt ? '' : 'puntos con TXT';
    amarillo(falta ? `El memo no lleva simulación del cambio de TAP: falta ${falta}.` : 'El memo no lleva simulación del cambio de TAP: con las placas, el TAP propuesto es el mismo que el actual.');
  }
  const u = usuarioDe(puntos);
  if (t?.analisis?.condicion === 'sobretension' && u?.analisis?.condicion === 'subtension' && !(ctx.rt && est.tap?.actual)) rojo('El transformador está en sobretensión y el usuario en subtensión: falta la simulación de TAP del usuario con todas las acciones.');
  if (!u) amarillo('El estudio no tiene la medición del usuario: el memo debe mencionar su condición y su FEBNOPER.');
  if (t?.analisis?.cargabilidad > 1 && !(textos.recomendaciones || []).some(r => /trasladar la carga|seccionar|repotenci/i.test(r))) rojo('La cargabilidad pasa del 100 %: falta una recomendación de carga (traslado o repotenciación), no solo TAP.');
  if (u?.analisis && esFT(u.analisis) && !/FEBNOPER/i.test((textos.resumen || []).join(' '))) rojo('El usuario está fuera de tolerancia y el resumen no menciona su FEBNOPER.');
  if (memo.privada) amarillo('La red o el transformador son privados: revisa a quién se dirigen las acciones.');
  if (textos.fechaLimite && ctx.limite && textos.fechaLimite > ctx.limite) rojo(`La fecha límite (${fechaLimiteTexto(textos.fechaLimite)}) pasa de los 90 días del caso (${fechaLimiteTexto(ctx.limite)}).`);
  revisarDibujo(ctx).forEach(amarillo);
  if (/\[completar\]/.test(todo)) amarillo('Quedan datos por completar ([completar]) en el texto.');
  return A;
}

// Todo el memo listo para el Word
// Estado de cada punto medido para el recuadro del resumen: "Usuario: fuera de tolerancia · FebNoPer 12.50 %",
// "DS111530: dentro de tolerancia · 87.7 % de carga"
export function estadosMemo(ctx) {
  const u = usuarioDe(ctx.puntos || []);
  return (ctx.puntos || []).filter(pt => pt.analisis?.resumen).map(pt => {
    const a = pt.analisis; const ft = esFT(a);
    const nombre = pt === u ? 'Usuario' : o(pt.nombre) || 'Punto';
    const extra = pt.rol === 'transformador' && a.cargabilidad !== null && a.cargabilidad !== undefined ? ` · ${pctTxt(a.cargabilidad, 1)} de carga` : ` · FebNoPer ${pctTxt(a.resumen.febNoPer)}`;
    return { ft, texto: `${nombre}: ${ft ? 'fuera' : 'dentro'} de tolerancia${extra}` };
  });
}
export function modeloMemo(ctx, { fecha, codigoCPTI: codigo, firmantes = FIRMANTES_VACIOS } = {}) {
  const memo = ctx.est?.memo || {};
  const asunto = ASUNTOS_MEMO[memo.asunto] ? memo.asunto : asuntoSugerido({ tipo: ctx.tipo, usuario: usuarioDe(ctx.puntos)?.analisis });
  const resumen = memo.textos?.resumen ? String(memo.textos.resumen).split(/\n+/).map(s => s.trim()).filter(Boolean) : textoResumen(ctx);
  const f = memo.fecha || fecha; const limite = memo.fechaLimite || fechaLimiteSugerida(f);
  return {
    asunto: ASUNTOS_MEMO[asunto], codigoCaso: String(ctx.caso?.codigo || '').trim() || C, fecha: fechaMemo(f), fechaISO: f,
    codigo: codigo || C, apertura: memo.textos?.apertura ? String(memo.textos.apertura).trim() : textoApertura(ctx), resumen,
    recomendaciones: recomendacionesMemo(ctx), adjuntos: ADJUNTOS_MEMO,
    fechaLimite: limite, fechaLimiteTexto: fechaLimiteTexto(limite), firmantes: firmantes.map((x, i) => ({ ...FIRMANTES_VACIOS[i], ...x })),
    anexos: anexosMemo(ctx), estados: estadosMemo(ctx), resaltar: resaltarApertura(ctx),
  };
}
