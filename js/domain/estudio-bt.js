// Estudio de varios puntos de un caso de BT (Fase 3): campaña CR con FT o reclamo RE. Reúne las mediciones del caso
// (usuario, transformador y puntos de muestra) y calcula lo que lleva el memo: FebNoPer, cargabilidad, corriente
// nominal, desbalance, diagnóstico de dónde está la caída, TAP para todos los puntos, traslado de carga y repotenciación.
// Funciones puras (sin Firebase ni estado).
import { analizarTension, corrienteMaxTrafo, estadisticas, fasesDe, LIMITE_INVALIDO, percentil, UMBRAL_FT } from './reclamo.js';
import { tapRecomendado } from './tap.js';
import { minutosDeFecha } from './analisis.js';
import { pasoDe } from './cortes.js';

export const NOMINAL_BT = 120;
// Tolerancia de BT según la urbanidad (confirmado): 7 % urbano, 8 % rural
export const tolBT = urbanidad => (/^R/i.test(String(urbanidad || '')) ? 0.08 : 0.07);
export const ROLES_PUNTO = { usuario: 'Usuario', transformador: 'Transformador', muestra: 'Punto de muestra' };
// Repotenciación (confirmado): se recomienda si la cargabilidad pasa del 100 % o si la corriente máxima de alguna fase
// supera la corriente nominal del trafo; el nuevo tamaño debe dejar la carga bajo el objetivo (80 %, confirmado).
// Tamaños estándar de transformador que usa el equipo (confirmado): 15, 25, 37.5, 50, 75, 100 y 167 kVA; se pueden
// cambiar en cada estudio.
export const PARAMETROS_ESTUDIO = { objetivo: 0.8, tamanos: [15, 25, 37.5, 50, 75, 100, 167] };
// Lista de tamaños del estudio: la escrita en el estudio o, si no hay, la estándar
export const tamanosEstudio = (est = {}) => {
  const propia = String(est.tamanos ?? '').split(/[,;\s]+/).filter(Boolean);
  return propia.length ? propia : PARAMETROS_ESTUDIO.tamanos.map(String);
};

const num = x => { const n = Number(String(x ?? '').replace(',', '.')); return x !== '' && x !== null && x !== undefined && Number.isFinite(n) ? n : null; };

// Un punto medido. d: lectura del TXT de tensión (leerTension); punto: { fases, urbanidad, kva, vll }
export function analizarPunto(d, punto = {}) {
  if (!d) return null;
  const nFases = Number(punto.fases) || 3;
  const tol = tolBT(punto.urbanidad);
  const t = analizarTension(d, { fases: nFases, nominal: NOMINAL_BT, tol });
  const fases = t.fases;
  const inv = NOMINAL_BT * LIMITE_INVALIDO; const sup = NOMINAL_BT * (1 + tol); const inf = NOMINAL_BT * (1 - tol);
  // U sin los registros inválidos (bajo el 70 % del nominal)
  const sinInv = arr => (arr || []).map(x => (x === null || x < inv ? null : x));
  const U = Object.fromEntries(fases.map(p => {
    const v = estadisticas(sinInv(d.U[p].v)); const mx = estadisticas(sinInv(d.U[p].max || d.U[p].v)); const mn = estadisticas(sinInv(d.U[p].min || d.U[p].v));
    return [p, { max: mx.max, prom: v.prom, min: mn.min }];
  }));
  const I = Object.fromEntries(fases.filter(p => d.I[p]).map(p => [p, { max: estadisticas(d.I[p].max || d.I[p].v).max, prom: estadisticas(d.I[p].v).prom }]));
  // Registros fuera por arriba y por abajo: sobretensión o subtensión
  let altos = 0; let bajos = 0;
  const n = d.U[fases[0]]?.v.length || 0;
  for (let i = 0; i < n; i++) {
    const vs = fases.map(p => d.U[p]?.v[i] ?? 0);
    if (vs.some(v => v === null || v < inv)) continue;
    if (vs.some(v => v > sup)) altos++;
    if (vs.some(v => v < inf)) bajos++;
  }
  const r = t.resumen;
  const kva = num(punto.kva); const vll = num(punto.vll) || 240;
  const demanda = t.carga ? { prom: t.carga.prom, max: t.carga.max } : null;
  const iNominal = kva ? corrienteMaxTrafo(kva, vll, nFases) : null;
  const fasesSobreNominal = iNominal ? Object.entries(I).filter(([, x]) => x.max !== null && x.max > iNominal).map(([p]) => p) : [];
  // Flicker: percentil 95 del PST de cada fase (acuerdo 38-E-2015 anexo D: no debe superar la unidad)
  const pst = Object.fromEntries(fases.filter(p => d.PST?.[p]?.some(x => x !== null && x !== undefined)).map(p => [p, percentil(d.PST[p], 0.95)]));
  return {
    S: t.S || null, pst: Object.keys(pst).length ? pst : null,
    fases, tol, resumen: r, dtft: !r ? null : r.validos === 0 ? 'Revisar' : r.febNoPer > UMBRAL_FT ? 'FT' : 'DT',
    condicion: altos > bajos ? 'sobretension' : bajos > 0 ? 'subtension' : 'normal', altos, bajos,
    U, I, demanda, kva, iNominal, fasesSobreNominal,
    cargabilidad: kva && demanda?.max != null ? demanda.max / kva : null,
    lectura: d,
  };
}

// Desbalance en amperios: diferencia entre la corriente máxima (y la promedio) de las fases. Sugerencia de balanceo:
// trasladar la mitad de la diferencia de la fase más cargada a la menos cargada (confirmado).
// base 'max' (transformador, como en los memos) o 'prom' (usuario, confirmado por el equipo: las máximas del usuario son
// arranques de un instante y daban un desbalance que no existe). dif: la diferencia en la base elegida.
export function desbalance(I, { base = 'max' } = {}) {
  const k = base === 'prom' ? 'prom' : 'max';
  const fases = Object.entries(I || {}).filter(([, x]) => x[k] !== null && x[k] !== undefined);
  if (fases.length < 2) return null;
  const orden = [...fases].sort((a, b) => b[1][k] - a[1][k]);
  const [alta, xa] = orden[0]; const [baja, xb] = orden[orden.length - 1];
  const proms = fases.map(([, x]) => x.prom).filter(x => x !== null && x !== undefined);
  const maxs = fases.map(([, x]) => x.max).filter(x => x !== null && x !== undefined);
  const dif = xa[k] - xb[k];
  return { base: k, faseAlta: alta, faseBaja: baja, dif, difMax: maxs.length > 1 ? Math.max(...maxs) - Math.min(...maxs) : null, difProm: proms.length > 1 ? Math.max(...proms) - Math.min(...proms) : null, trasladar: dif / 2 };
}
// La base del desbalance según el rol del punto
export const baseDesbalance = rol => (rol === 'usuario' ? 'prom' : 'max');

// Dónde está la caída (texto sugerido, editable). trafo y usuario: resultados de analizarPunto
export const DIAGNOSTICOS = {
  distribucion: 'El transformador está en sobretensión y el usuario en subtensión: la caída está en la distribución de la carga. El TAP solo no resuelve.',
  tap: 'El transformador está fuera de tolerancia: se corrige con el TAP.',
  red_bt: 'El transformador está dentro de tolerancia y el usuario fuera: la caída está en la red de BT o en la carga del usuario.',
};
export function diagnosticoEstudio(trafo, usuario) {
  if (!trafo || !usuario) return null;
  if (trafo.condicion === 'sobretension' && usuario.condicion === 'subtension') return { clave: 'distribucion', texto: DIAGNOSTICOS.distribucion };
  if (trafo.dtft === 'FT') return { clave: 'tap', texto: DIAGNOSTICOS.tap };
  if (trafo.dtft === 'DT' && usuario.dtft === 'FT') return { clave: 'red_bt', texto: DIAGNOSTICOS.red_bt };
  return null;
}

// Todos los puntos en un mismo tiempo, para verlos juntos: cada uno con el promedio de sus fases válidas en cada registro.
// Devuelve { t, inicio, series: [{ v }], mismoTiempo } en el orden recibido; t, en minutos desde inicio
export function perfilesJuntos(puntos) {
  const lista = puntos.map(p => p.analisis).filter(a => a?.lectura?.n).map(a => {
    const l = a.lectura; const t0 = minutosDeFecha(l.fechas[0]); const paso = pasoDe(l.t);
    const v = l.t.map((_, i) => { const u = a.fases.map(f => l.U[f].v[i]).filter(x => x !== null && x !== undefined && x >= NOMINAL_BT * LIMITE_INVALIDO); return u.length ? u.reduce((s, x) => s + x, 0) / u.length : null; });
    return { t: l.t.map(x => x + t0), v, paso, fecha: l.fechas[0], desde: t0, hasta: t0 + l.t[l.t.length - 1] };
  });
  if (!lista.length) return null;
  const desde = Math.min(...lista.map(x => x.desde)); const hasta = Math.max(...lista.map(x => x.hasta));
  const paso = Math.max(Math.min(...lista.map(x => x.paso)) || 1, Math.ceil((hasta - desde) / 4000)); const n = Math.floor((hasta - desde) / paso) + 1;
  const t = Array.from({ length: n }, (_, i) => i * paso);
  // En cada momento, el registro más cercano de cada punto (a menos de medio intervalo; si no, no hay dato)
  const series = lista.map(x => {
    let k = 0; const cerca = Math.max(x.paso, paso) / 2 + 0.01;
    return { v: t.map(m => { const abs = desde + m; while (k < x.t.length - 1 && Math.abs(x.t[k + 1] - abs) <= Math.abs(x.t[k] - abs)) k++; return Math.abs(x.t[k] - abs) <= cerca ? x.v[k] : null; }) };
  });
  return { t, inicio: lista.find(x => x.desde === desde).fecha, series, mismoTiempo: lista.every(x => x.desde < Math.min(...lista.map(y => y.hasta))) };
}

// TAP con todos los puntos del estudio a la vez: recomendado y tabla punto × posición con DT/FT
export function tapEstudio(puntos, proy) {
  const evaluables = puntos.filter(p => p.analisis?.lectura).map(p => ({ nombre: p.nombre, U: p.analisis.lectura.U, nFases: Number(p.fases) || 3, nominal: NOMINAL_BT, tol: p.analisis.tol }));
  if (!evaluables.length) return null;
  return tapRecomendado(evaluables, proy);
}

// Escenario de traslado de carga: la demanda de un punto de muestra se resta de un transformador y se suma a otro
export function trasladoCarga({ desde, hacia, carga }) {
  const c = num(carga) || 0;
  const res = (t, signo) => {
    const demanda = (num(t?.demanda) || 0) + signo * c; const kva = num(t?.kva);
    return { demanda, kva, cargabilidad: kva ? demanda / kva : null };
  };
  return { desde: res(desde, -1), hacia: res(hacia, 1) };
}

// Repotenciación: si hace falta (cargabilidad > 100 % o alguna fase sobre la corriente nominal) y el siguiente tamaño
// estándar que deja la carga bajo el objetivo
export function repotenciacion(a, { objetivo = PARAMETROS_ESTUDIO.objetivo, tamanos = PARAMETROS_ESTUDIO.tamanos } = {}) {
  if (!a) return null;
  const motivos = [];
  if (a.cargabilidad !== null && a.cargabilidad > 1) motivos.push('cargabilidad mayor al 100 %');
  if (a.fasesSobreNominal?.length) motivos.push(`corriente de la fase ${a.fasesSobreNominal.join(', ')} sobre la nominal`);
  if (!motivos.length) return { necesaria: false, motivos };
  const dem = a.demanda?.max;
  const lista = (tamanos || []).map(num).filter(x => x > 0).sort((x, y) => x - y);
  const sugerido = dem != null ? lista.find(k => k > (a.kva || 0) && dem / k <= objetivo) || null : null;
  return { necesaria: true, motivos, sugerido, cargaSugerido: sugerido ? dem / sugerido : null, sinTamanos: !lista.length };
}

// "Se propone repotenciar": lo que eligió el equipo o, si no ha elegido, sí cuando algún trafo lo necesita (cargabilidad
// mayor al 100 % o una fase sobre la corriente nominal). Pedido del equipo: el estudio propone solo lo que detecta.
export function repotenciarPropuesto(estudio = {}, puntos = []) {
  if (typeof estudio.repotenciar === 'boolean') return estudio.repotenciar;
  return puntos.some(p => p.rol === 'transformador' && repotenciacion(p.analisis, { tamanos: tamanosEstudio(estudio) })?.necesaria);
}

// Avisos de coherencia del estudio
export function avisosEstudio(estudio = {}, puntos = []) {
  const av = [];
  for (const p of puntos) {
    const kva = num(p.kva); const placa = num(p.kvaSistema);
    if (kva && placa && kva !== placa) av.push(`${p.nombre}: el kVA del punto (${kva}) no coincide con el de la placa registrada (${placa}).`);
    if (p.analisis?.cargabilidad > 1 && !estudio.escenario?.punto && !repotenciarPropuesto(estudio, puntos)) av.push(`${p.nombre}: cargabilidad mayor al 100 % sin una acción de carga propuesta (traslado o repotenciación).`);
  }
  const trafoCaso = String(estudio.trafoCaso || '').trim(); const verificado = String(estudio.trafoVerificado || '').trim();
  if (trafoCaso && verificado && trafoCaso.toUpperCase() !== verificado.toUpperCase()) av.push(`El transformador del caso (${trafoCaso}) no es el verificado en campo (${verificado}).`);
  return av;
}
