// Análisis de reclamos a partir de los TXT del ECAMEC. Funciones puras (sin Firebase ni estado).
// En reclamo se mide con doble intervalo y el equipo genera dos TXT de 10 minutos:
//   - tensión (74 columnas: U, I y P con máximos y mínimos, PST… y STOTAL en la columna 75 cuando viene)
//   - armónicos (197 columnas: Uarm/Iarm de la 1 a la 25 y PST)
// Traslado de las macros del equipo, respetando su lógica:
//   - GraficarTension3 (Graficar.xlsm): perfiles de tensión, corriente, PST y cargabilidad con su resumen.
//   - Armonicos_SIGET10 (Armónicos.xlsm): armónicos según SIGET Acuerdo 38-E-2015, Título V.
// Cambios confirmados por el equipo:
//   - STOTAL se busca por nombre y, si no, en la columna 75 (la macro tomaba la última columna,
//     que en un TXT sin STOTAL es PST3). Si no está, no hay cargabilidad.
// Diferencia con la macro de armónicos: las filas incompletas (menos de 194 campos) no se cuentan
// en ningún cálculo; la macro las dejaba como ceros. Se avisa cuántas hubo.
import { leerTXT, minutosDeFecha } from './analisis.js';

export const FASES = ['1', '2', '3'];

// Urbanidad y tipo de red con su tolerancia (macro GraficarTension3, paso 4)
export const TIPOS_RED = {
  urbano_mt: { label: 'Urbano / MT', tol: 0.06 },
  rural_mt: { label: 'Rural / MT', tol: 0.07 },
  urbano_bt: { label: 'Urbano / BT', tol: 0.07 },
  rural_bt: { label: 'Rural / BT', tol: 0.08 },
};
// Niveles de tensión nominal que propone la macro
export const NIVELES = [120, 240, 277, 480, 2400, 4160, 7620, 13200, 23000];
export const LIMITE_INVALIDO = 0.7; // registro inválido: fase por debajo del 70 % del nominal
export const UMBRAL_FT = 0.05; // FebNoPer > 5 % → fuera de tolerancia
export const CARGA_ALERTA = 0.85; // línea del 85 % de la capacidad del trafo
export const LIMITE_PST = 1;

const numero = v => (v === undefined || v === null || String(v).trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));
const val = v => numero(v) ?? 0; // Val() de VBA: lo que no es número vale 0

// ¿Qué TXT es? Por los encabezados
export function tipoDeTXT(texto) {
  const enc = (leerTXT(String(texto || '').split(/\r?\n/, 1)[0])[0] || []);
  if (enc.includes('Uarm1-1') && enc.includes('Iarm1-1')) return 'armonicos';
  if (enc.includes('U1 [V]')) return 'tension';
  // Formato viejo de BT (otro equipo: primera columna "X-Data", tensión "AVrmsAvg[Volts]"): solo tensión y corriente
  if (enc.map(h => String(h).trim()).includes('AVrmsAvg[Volts]')) return 'tension';
  return null;
}

// Percentil inclusivo con interpolación, como PERCENTILE de Excel. Ignora vacíos.
export function percentil(arr, p) {
  const s = arr.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!s.length) return null;
  const k = (s.length - 1) * p; const i = Math.floor(k);
  return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * (k - i) : s[i];
}

// Máx, Prom y Mín de una serie (como MAX, AVERAGE y MIN de Excel: ignoran vacíos)
export function estadisticas(arr) {
  const v = arr.filter(x => x !== null && x !== undefined);
  if (!v.length) return { max: null, prom: null, min: null };
  return { max: Math.max(...v), prom: v.reduce((a, b) => a + b, 0) / v.length, min: Math.min(...v) };
}

// ── TXT DE TENSIÓN ──

export function leerTension(texto) {
  const filas = leerTXT(texto);
  if (filas.length <= 1) return null;
  const enc = filas[0].map(h => String(h).trim());
  const datos = filas.slice(1).filter(f => minutosDeFecha(f[0]) > 0);
  if (!datos.length) return null;
  // La primera de las columnas que exista: ECAMEC ("U1 [V]") o el formato viejo de BT ("AVrmsAvg[Volts]")
  const col = (...nombres) => nombres.map(n => enc.indexOf(n)).find(i => i >= 0) ?? -1;
  const serie = c => (c < 0 ? null : datos.map(f => numero(f[c])));
  const t0 = minutosDeFecha(datos[0][0]);
  const out = {
    columnas: enc.length, n: datos.length, inicio: datos[0][0], fin: datos[datos.length - 1][0],
    fechas: datos.map(f => f[0]), t: datos.map(f => minutosDeFecha(f[0]) - t0), U: {}, I: {}, PST: {}, S: null, stotal: null,
  };
  FASES.forEach((p, k) => {
    const L = 'ABC'[k];
    const v = serie(col(`U${p} [V]`, `${L}VrmsAvg[Volts]`));
    if (v) out.U[p] = { v, max: serie(col(`U${p}Max [V]`, `${L}VrmsMax[Volts]`)), min: serie(col(`U${p}Min [V]`, `${L}VrmsMin[Volts]`)) };
    const i = serie(col(`I${p} [A]`, `${L}IrmsAvg[Amps]`));
    if (i) out.I[p] = { v: i, max: serie(col(`I${p}Max [A]`, `${L}IrmsMax[Amps]`)) };
    const pst = serie(col(`PST${p} [p.u]`));
    if (pst) out.PST[p] = pst;
  });
  if (!out.U['1']) return null;
  // STOTAL: por nombre; si no, la columna 75 (así lo deja el equipo cuando la agrega)
  let cS = enc.findIndex(h => h.toUpperCase().startsWith('STOTAL'));
  let origen = 'nombre';
  // (no en el TXT de 10 minutos de 197 columnas: ahí la 75 es un armónico)
  if (cS < 0 && enc.length >= 75 && !enc.includes('Uarm1-1')) { cS = 74; origen = 'columna 75'; }
  if (cS >= 0) {
    out.S = serie(cS);
    out.stotal = { origen, encabezado: enc[cS] || '' };
  }
  return out;
}

// ── Recortar la medición (pedido del equipo): trabajar solo con un tramo ──
// Fecha del campo de fecha y hora ("2026-09-01T08:30") en minutos, como minutosDeFecha
export function minutosDeCampo(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000) : null;
}
// Minutos a fecha y hora del campo ("2026-09-01T08:30")
export function campoDeMinutos(min) {
  const d = new Date(min * 60000); const z = n => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}T${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`;
}
// El TXT solo con los registros entre desde y hasta (minutos; null = sin límite). Sirve igual para tensión y armónicos.
export function recortarTXT(texto, desde, hasta) {
  if (!texto || (desde === null && hasta === null)) return texto;
  const lineas = String(texto).split(/\r?\n/);
  const i0 = lineas.findIndex(l => l.trim() !== ''); if (i0 < 0) return texto;
  const dentro = l => { const m = minutosDeFecha(l.split(',')[0].trim()); return m > 0 && (desde === null || m >= desde) && (hasta === null || m <= hasta); };
  return [lineas[i0], ...lineas.slice(i0 + 1).filter(l => l.trim() !== '' && dentro(l))].join('\r\n');
}

// ── Revertir un multiplicador (pedido del equipo) ──
// Si la medición ya viene multiplicada (p. ej. medida en BT y guardada como MT con 22900/240), se divide la tensión
// para volver al secundario. txt: "22900/240" o el factor (95.42). null si no es válido.
export function factorMultiplicador(txt) {
  const t = String(txt ?? '').replace(/\s/g, '').replace(',', '.');
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  const f = m ? Number(m[1]) / Number(m[2]) : Number(t);
  return Number.isFinite(f) && f > 0 && f !== 1 ? f : null;
}
// Proyección al primario (pedido del equipo): la tensión medida (promedio, máximos y mínimos) multiplicada por el
// multiplicador o la relación del trafo. est por fase: Máx = el mayor de los máximos, Prom = el promedio de la tensión
// promedio y Mín = el menor de los mínimos (sin columnas de máx/mín, los de la tensión promedio).
// unHilo (trafo monofásico 120/240 medido en estrella, confirmado): el primario es un solo devanado y las dos fases
// son las mitades del secundario: primario = (U1 + U2) × relación de placa (p. ej. 7620/240), una sola curva en la clave 'P'
export function proyeccionPrimario(d, t, fases, factor, { unHilo = false } = {}) {
  if (!d || !t || !factor) return null;
  const por = x => (x === null || x === undefined ? null : x * factor);
  const mult = arr => (arr ? arr.map(por) : null);
  if (unHilo) {
    if (!d.U['1'] || !d.U['2']) return { factor, unHilo, falta: true, U: {}, est: {} };
    const suma = campo => {
      const a = d.U['1'][campo]; const b = d.U['2'][campo];
      if (!a || !b) return null;
      return a.map((x, i) => (x === null || x === undefined || b[i] === null || b[i] === undefined ? null : (x + b[i]) * factor));
    };
    const U = { P: { v: suma('v'), max: suma('max'), min: suma('min') } };
    const e = k => estadisticas(U.P[k] || U.P.v);
    return { factor, unHilo, U, est: { P: { max: e('max').max, prom: e('v').prom, min: e('min').min } } };
  }
  const U = {}; const est = {};
  for (const p of fases) {
    if (!d.U[p]) continue;
    U[p] = { v: mult(d.U[p].v), max: mult(d.U[p].max), min: mult(d.U[p].min) };
    const v = t.U.v?.[p] || {};
    est[p] = { max: por(t.U.max?.[p]?.max ?? v.max), prom: por(v.prom), min: por(t.U.min?.[p]?.min ?? v.min) };
  }
  return { factor, U, est };
}

// Nominal y tolerancia de los límites en el primario (confirmado): la nominal la decide quien analiza; la app propone
// el nivel estándar más cercano al promedio proyectado. La tolerancia es la de MT según la urbanidad (±6 % urbano, ±7 % rural)
export function nominalPrimarioSugerida(P) {
  const proms = Object.values(P?.est || {}).map(e => e.prom).filter(x => x !== null && x !== undefined);
  if (!proms.length) return null;
  const m = proms.reduce((a, b) => a + b, 0) / proms.length;
  return NIVELES.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
}
// Análisis de la tensión en el primario como si fuera la medición (pedido del equipo: es lo que se sube): mismo
// resumen que la medición (registros, inválidos, FT, FebNoPer y DT/FT) con la nominal y la tolerancia del primario.
// Un hilo: una sola tensión (U1 + U2 proyectada).
export function resumenPrimario(P, nFases, nominal, tol) {
  if (!P || P.falta || !(nominal > 0)) return null;
  if (P.unHilo) return P.U.P?.v ? resumenTension({ 1: { v: P.U.P.v } }, 1, nominal, tol) : null;
  return P.U['1']?.v ? resumenTension(P.U, nFases, nominal, tol) : null;
}
export const tolPrimario = red => (String(red || '').startsWith('rural') ? TIPOS_RED.rural_mt.tol : TIPOS_RED.urbano_mt.tol);
// La lectura de tensión con U (promedio, máximo y mínimo) dividida entre el factor; corriente, PST y S no cambian
export function revertirTension(d, factor) {
  if (!d || !factor) return d;
  const div = arr => (arr ? arr.map(x => (x === null ? null : x / factor)) : arr);
  const U = Object.fromEntries(Object.entries(d.U).map(([p, u]) => [p, { v: div(u.v), max: div(u.max), min: div(u.min) }]));
  return { ...d, U, revertida: factor };
}

// ── Cargabilidad con multiplicador de proyección (pedido del equipo) ──
// Si se mide en BT y el equipo se programa con multiplicador de tensión para proyectar a MT (p. ej. 13200/240, con
// corriente 1/1), el equipo calcula la potencia con la tensión proyectada: STOTAL sale multiplicada por ese factor.
// Se divide STOTAL entre el factor; la tensión y la corriente no cambian.
export function corregirCarga(d, factor) {
  if (!d?.S || !factor) return d;
  return { ...d, S: d.S.map(x => (x === null ? null : x / factor)), cargaCorregida: factor };
}
// ¿Hay que preguntar? Trae STOTAL y la tensión está en nivel de MT (puede ser una medición de BT proyectada).
// Devuelve { nominal, sugerido } o null. sugerido: la relación del TP escrita; si no hay, vacío (el multiplicador no se
// puede deducir del TXT: con 7240/240 una medición de 228 V sale en 6870 V, que parece de 7620 V).
export function cargaPorConfirmar(d, relV) {
  if (!d?.S) return null;
  const nominal = sugerirNominal(d.U);
  if (!nominal || nominal <= 1000) return null;
  return { nominal, sugerido: factorMultiplicador(relV) ? String(relV).replace(/\s/g, '') : '' };
}

// Fases que trae el TXT con tensión (mediana sobre el 5 % de la mayor): sugerencia del tipo de instalación
export function fasesConTension(U) {
  const mediana = arr => { const s = arr.filter(x => x !== null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  const med = FASES.map(p => (U[p] ? mediana(U[p].v) : 0));
  const mayor = Math.max(...med);
  let n = 0;
  med.forEach((m, i) => { if (mayor > 0 && m > mayor * 0.05) n = i + 1; });
  return Math.max(1, n);
}

// Nivel nominal más cercano a la tensión medida (solo una sugerencia; lo confirma el usuario)
export function sugerirNominal(U) {
  const v = U?.['1']?.v?.filter(x => x !== null) || [];
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b); const med = s[Math.floor(s.length / 2)];
  return NIVELES.reduce((a, b) => (Math.abs(b - med) < Math.abs(a - med) ? b : a));
}

export const fasesDe = n => FASES.slice(0, n);

// Resumen de la medición sobre la tensión promedio (macro: PASO 9)
// Inválido: alguna fase por debajo del 70 % del nominal. FT: alguna fase fuera de la banda.
export function resumenTension(U, nFases, nominal, tol) {
  const limSup = nominal * (1 + tol); const limInf = nominal * (1 - tol); const inv = nominal * LIMITE_INVALIDO;
  const fases = fasesDe(nFases);
  let total = 0; let invalidos = 0; let ft = 0;
  const ftFase = Object.fromEntries(fases.map(p => [p, 0]));
  const n = U['1'].v.length;
  for (let i = 0; i < n; i++) {
    if (U['1'].v[i] === null) continue; // la macro salta la fila si U1 está vacía
    total++;
    const vs = fases.map(p => U[p]?.v[i] ?? 0);
    if (vs.some(v => v < inv)) { invalidos++; continue; }
    const fuera = vs.map(v => v < limInf || v > limSup);
    if (fuera.some(Boolean)) ft++;
    fases.forEach((p, k) => { if (fuera[k]) ftFase[p]++; });
  }
  const validos = total - invalidos;
  const febNoPer = validos > 0 ? ft / validos : 0;
  const estado = validos === 0 ? 'ERROR - NIVEL DE TENSIÓN INCORRECTO' : febNoPer > UMBRAL_FT ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA';
  // FebNoPer por fase: solo como dato de análisis (el veredicto DT/FT sale del FebNoPer general).
  // Mismos registros válidos; en cada fase cuenta los que quedan fuera de la banda.
  const porFase = Object.fromEntries(fases.map(p => [p, { ft: ftFase[p], febNoPer: validos > 0 ? ftFase[p] / validos : 0 }]));
  return { total, invalidos, validos, ft, febNoPer, estado, limSup, limInf, porFase };
}

// Corriente máxima del trafo para la línea de la gráfica. Trifásico: kVA × 1000 / (√3 × V L-L)
// (corregido; la macro no dividía entre √3). Monofásico y bifásico: kVA × 1000 / V L-L.
export const corrienteMaxTrafo = (kva, vll, fases = 3) => (kva > 0 && vll > 0 ? (kva * 1000) / ((fases === 3 ? Math.sqrt(3) : 1) * vll) : null);

// STOTAL viene en VA: la macro lo pasa a kVA
export const cargabilidadKVA = S => (S ? S.map(x => (x === null ? null : x / 1000)) : null);

// Todo lo de la macro de tensión listo para mostrar y exportar
// params: { fases, nominal, tol, kva, vll, kvaCarga }
export function analizarTension(d, params) {
  const fases = fasesDe(params.fases).filter(p => d.U[p]);
  const est = (grupo, campo) => Object.fromEntries(fases.filter(p => grupo[p]?.[campo]).map(p => [p, estadisticas(grupo[p][campo])]));
  const S = cargabilidadKVA(d.S);
  return {
    fases,
    resumen: params.nominal > 0 ? resumenTension(d.U, params.fases, params.nominal, params.tol) : null,
    U: { v: est(d.U, 'v'), max: est(d.U, 'max'), min: est(d.U, 'min') },
    I: { v: est(d.I, 'v'), max: est(d.I, 'max') },
    pstP95: Object.fromEntries(fases.filter(p => d.PST[p]).map(p => [p, percentil(d.PST[p], 0.95)])),
    iMaxTrafo: corrienteMaxTrafo(params.kva, params.vll, params.fases),
    S, carga: S ? estadisticas(S) : null,
  };
}

// ── TXT DE ARMÓNICOS (Armonicos_SIGET10) ──

export const VDAT_LIM = 8;
export const DATI_LIM = 20;
export const P_UMBRAL = 3.5; // kW: a partir de aquí la corriente se evalúa en %, por debajo en A
export const PERC_MAX = 5; // % del tiempo fuera de límite permitido (Arts. 45 y 51)
export const MAX_HARM = 25;
export const ARMONICAS = Array.from({ length: MAX_HARM - 1 }, (_, i) => i + 2);
const CAMPOS_MIN = 194;

// Tabla 4: TDI de voltaje (%)
const TDI_V = { 5: 6, 7: 5, 11: 3.5, 13: 3, 17: 2, 19: 1.5, 23: 1.5, 25: 1.5, 3: 5, 9: 1.5, 15: 0.3, 21: 0.2, 2: 2, 4: 1, 6: 0.5, 8: 0.5, 10: 0.5, 12: 0.2 };
export const limTDI = n => TDI_V[n] ?? ((n % 2 === 1 && n % 3 !== 0) ? 0.2 + (1.3 * 25) / n : 0.2);
// Tabla 5: DAII de corriente (%), P >= 3.5 kW
const DAII = { 5: 12, 7: 8.5, 11: 4.3, 13: 3, 17: 2.7, 19: 1.9, 23: 1.6, 25: 1.6, 3: 16.6, 9: 2.2, 15: 0.6, 21: 0.4, 2: 10, 4: 2.5, 6: 1, 8: 0.8, 10: 0.8, 12: 0.4 };
export const limDAII = n => DAII[n] ?? ((n % 2 === 1 && n % 3 !== 0) ? 0.2 + (0.8 * 25) / n : 0.3);
// Tabla 5: intensidad armónica (A), P < 3.5 kW
const II_A = { 5: 2.28, 7: 1.54, 11: 0.66, 13: 0.42, 17: 0.26, 19: 0.24, 23: 0.2, 25: 0.18, 3: 4.6, 9: 0.8, 15: 0.3, 21: 0.21, 2: 2.16, 4: 0.86, 6: 0.6, 8: 0.46, 10: 0.37, 12: 0.31 };
export const limIiA = n => II_A[n] ?? (n % 2 === 1 ? 4.5 / n : 3.68 / n);

// nf: fases activas (1 mono, 2 bi, 3 tri)
export function analizarArmonicos(texto, nf) {
  const filas = leerTXT(texto);
  if (filas.length <= 1) return null;
  const datos = filas.slice(1);
  const completas = datos.filter(c => c.length >= CAMPOS_MIN);
  const fases = fasesDe(nf);
  const vacio = () => Object.fromEntries(fases.map(p => [p, []]));
  const porArm = () => Object.fromEntries(ARMONICAS.map(n => [n, vacio()]));
  const r = {
    n: completas.length, incompletas: datos.length - completas.length, nf, fases,
    fechas: [], P: vacio(), VDAT: vacio(), DATI: vacio(), TDI: porArm(), DAII: porArm(),
    I1: vacio(), IhA: vacio(), IA: porArm(), // corrientes en amperios: fundamental, armónica total y por orden
    vdatOver: {}, datiOver: {}, tdiOver: {}, daiiOver: {}, cargados: {},
  };
  fases.forEach(p => { r.vdatOver[p] = 0; r.datiOver[p] = 0; r.cargados[p] = 0; });
  ARMONICAS.forEach(n => { r.tdiOver[n] = {}; r.daiiOver[n] = {}; fases.forEach(p => { r.tdiOver[n][p] = 0; r.daiiOver[n][p] = 0; }); });

  for (const c of completas) {
    r.fechas.push(c[0]);
    const pTot = val(c[11]);
    fases.forEach((p, k) => {
      // P por fase; si viene en 0 pero PTotal indica carga, se reparte entre las fases activas (como la macro)
      let P = val(c[8 + k]);
      if (P === 0 && pTot > P_UMBRAL * nf) P = pTot / nf;
      r.P[p].push(P);
      const U = n => val(c[19 + (n - 1) * 3 + k]);
      const I = n => val(c[94 + (n - 1) * 4 + k]);
      const u1 = U(1); const i1 = I(1);
      // Voltaje: VDAT y TDI
      const vdat = u1 > 0 ? (Math.sqrt(ARMONICAS.reduce((s, n) => s + U(n) ** 2, 0)) / u1) * 100 : 0;
      r.VDAT[p].push(vdat);
      if (vdat > VDAT_LIM) r.vdatOver[p]++;
      ARMONICAS.forEach(n => {
        const tdi = u1 > 0 ? (U(n) / u1) * 100 : 0;
        r.TDI[n][p].push(tdi);
        if (tdi > limTDI(n)) r.tdiOver[n][p]++;
      });
      // Corriente: DATI y DAII (DATI solo se penaliza con P >= 3.5 kW, Art. 49a)
      const ih = Math.sqrt(ARMONICAS.reduce((s, n) => s + I(n) ** 2, 0));
      const dati = i1 > 0 ? (ih / i1) * 100 : 0;
      r.DATI[p].push(dati);
      r.I1[p].push(i1); r.IhA[p].push(ih);
      ARMONICAS.forEach(n => r.IA[n][p].push(I(n)));
      const cargado = P >= P_UMBRAL;
      if (cargado) r.cargados[p]++;
      if (cargado && dati > DATI_LIM) r.datiOver[p]++;
      ARMONICAS.forEach(n => {
        const d = i1 > 0 ? (I(n) / i1) * 100 : 0;
        r.DAII[n][p].push(d);
        // Por intervalo según el régimen (Art. 49/50): con carga en %, sin carga en amperios
        if (cargado ? d > limDAII(n) : I(n) > limIiA(n)) r.daiiOver[n][p]++;
      });
    });
  }
  if (!r.n) return r;

  const t0 = minutosDeFecha(r.fechas[0]);
  r.t = r.fechas.map(f => minutosDeFecha(f) - t0);
  r.inicio = r.fechas[0]; r.fin = r.fechas[r.n - 1];
  // Intervalo real de los registros (el más frecuente): la norma evalúa armónicos cada 10 minutos
  const pasos = {};
  for (let i = 1; i < r.t.length; i++) { const d = r.t[i] - r.t[i - 1]; if (d > 0) pasos[d] = (pasos[d] || 0) + 1; }
  r.intervalo = Number(Object.entries(pasos).sort((a, b) => b[1] - a[1])[0]?.[0]) || null;
  // P95 solo de los intervalos con carga (régimen en %), como P95Cargado; y en amperios de los intervalos sin carga
  const p95Cargado = (arr, p) => percentil(arr.filter((_, i) => r.P[p][i] >= P_UMBRAL), 0.95) ?? 0;
  const p95SinCarga = (arr, p) => percentil(arr.filter((_, i) => r.P[p][i] < P_UMBRAL), 0.95) ?? 0;
  const pct = over => (over / r.n) * 100;
  // extra (corriente): limiteA y p95A (P95 en amperios sin carga) para los armónicos; dati para el DATI
  const fila = (nombre, limite, limTxt, p95, over, extra = {}) => {
    const out = { nombre, limite, limTxt, fases: {}, ...(extra.limiteA ? { limiteA: extra.limiteA } : {}), ...(extra.dati ? { dati: true } : {}) };
    fases.forEach(p => {
      const x = pct(over[p]);
      out.fases[p] = { p95: p95[p], exc: over[p], pct: x, cumple: x <= PERC_MAX };
      if (extra.corriente) Object.assign(out.fases[p], { cargados: r.cargados[p], sinCarga: r.n - r.cargados[p], ...(extra.p95A ? { p95A: extra.p95A[p] } : {}) });
    });
    return out;
  };
  const mapa = f => Object.fromEntries(fases.map(p => [p, f(p)]));
  // Formato "0.0##" de la macro: al menos un decimal y hasta tres
  const fmtLim = x => { const t = (Math.round(x * 1000) / 1000).toFixed(3).replace(/0{1,2}$/, ''); return t; };
  r.tension = [
    fila('VDAT (Total)', VDAT_LIM, '8.0%', mapa(p => percentil(r.VDAT[p], 0.95)), r.vdatOver),
    ...ARMONICAS.map(n => fila(`H${n} - TDI`, limTDI(n), fmtLim(limTDI(n)) + '%', mapa(p => percentil(r.TDI[n][p], 0.95)), r.tdiOver[n])),
  ];
  r.corriente = [
    fila('DATI (Total)', DATI_LIM, '20.0%', mapa(p => p95Cargado(r.DATI[p], p)), r.datiOver, { corriente: true, dati: true }),
    ...ARMONICAS.map(n => fila(`H${n} - DAII`, limDAII(n), `${fmtLim(limDAII(n))}% / ${limIiA(n).toFixed(2)}A`, mapa(p => p95Cargado(r.DAII[n][p], p)), r.daiiOver[n],
      { corriente: true, limiteA: limIiA(n), p95A: mapa(p => p95SinCarga(r.IA[n][p], p)) })),
  ];
  // Régimen de la corriente en el periodo: '%' si todos los intervalos tienen P >= 3.5 kW, 'A' si ninguno, 'mixto'
  r.regimenCorriente = fases.every(p => !r.cargados[p]) ? 'A' : fases.every(p => r.cargados[p] === r.n) ? '%' : 'mixto';
  // Espectros (hoja Graficos de la macro): P95 de todos los intervalos, también en corriente; si en todo el periodo
  // la carga no llega a 3.5 kW, la corriente se compara en amperios (daiiA contra limIiA)
  r.espectro = ARMONICAS.map(n => ({
    n, limTDI: limTDI(n), limDAII: limDAII(n), limIiA: limIiA(n),
    tdi: mapa(p => percentil(r.TDI[n][p], 0.95)), daii: mapa(p => percentil(r.DAII[n][p], 0.95)), daiiA: mapa(p => percentil(r.IA[n][p], 0.95)),
  }));
  // Veredicto por fase: no cumple si algún indicador pasa del 5 % del tiempo
  const veredicto = lista => mapa(p => lista.every(f => f.fases[p].cumple));
  r.cumpleTension = veredicto(r.tension);
  r.cumpleCorriente = veredicto(r.corriente);
  return r;
}

// P95 de corriente para mostrar según el régimen de la fase (f: fila de r.corriente, x: f.fases[p]):
// con carga en %, sin carga en amperios, mixto ambos; el DATI sin carga no aplica (Art. 49a)
export function textoP95Corriente(f, x, dec = 3) {
  const enPct = `${(x.p95 ?? 0).toFixed(dec)} %`;
  if (f.dati) return x.cargados ? enPct : `No aplica (P < ${P_UMBRAL} kW)`;
  const enA = `${(x.p95A ?? 0).toFixed(dec)} A`;
  if (!x.cargados) return enA;
  return x.sinCarga ? `${enPct} / ${enA}` : enPct;
}
// El P95 que se muestra pasa del límite (en % con carga o en A sin carga)
export const p95CorrienteFuera = (f, x) => (x.cargados && x.p95 > f.limite) || (!f.dati && x.sinCarga && x.p95A > f.limiteA);

// Máximos, promedio y mínimos contra la banda (pedido del equipo: el FebNoPer solo mira el promedio y puede dar 0 % con
// muchos mínimos bajos). Sin cortes ni huecos (bajo el 70 % del nominal), igual que en el antes y después del estudio. No decide el DT/FT.
// max cuenta los registros sobre el límite; min, los que bajaron; v, los del FebNoPer. Devuelve { sup, inf, validos,
// max, v, min } con { fuera, pct, peor: { v, fase, i }, estados ('x' sin tensión, 'f' fuera, 'd' dentro) }; max o min
// null si el TXT no los trae. null sin nominal o tolerancia.
export function extremosTension(U, fases, nominal, tol) {
  const fs = fases.filter(p => U?.[p]?.v); if (!fs.length || !(nominal > 0) || !(tol > 0)) return null;
  const inv = nominal * LIMITE_INVALIDO; const sup = nominal * (1 + tol); const inf = nominal * (1 - tol); const base = U[fs[0]].v;
  const sin = Array.from(base, (_, i) => fs.some(p => falta(U[p].v[i]) || U[p].v[i] < inv)); const validos = sin.filter(x => !x).length;
  // Con el promedio repetido en la columna (sin máximos ni mínimos de verdad) no hay nada que separar
  const hay = k => k === 'v' || fs.some(p => U[p][k]?.some((v, i) => !falta(v) && v !== U[p].v[i]));
  const de = k => {
    if (!hay(k)) return null;
    let fuera = 0; let peor = null; const lejos = v => (k === 'max' ? v : k === 'min' ? -v : Math.abs(v - nominal));
    const estados = sin.map((x, i) => {
      if (x) return 'x';
      let f = false;
      fs.forEach(p => { const v = U[p][k]?.[i]; if (falta(v) || v < inv) return; if ((k !== 'min' && v > sup) || (k !== 'max' && v < inf)) f = true; if (!peor || lejos(v) > lejos(peor.v)) peor = { v, fase: p, i }; });
      if (f) fuera++; return f ? 'f' : 'd';
    });
    return { fuera, pct: validos ? fuera / validos : 0, peor, estados };
  };
  return { sup, inf, validos, max: de('max'), v: de('v'), min: de('min') };
}
const falta = v => v === null || v === undefined;
// Lo que se guarda de los mínimos con el análisis: { min, fase, limite, bajos (registros bajo el límite), validos } o null
export function minimosTension(U, fases, nominal, tol) {
  const x = extremosTension(U, fases, nominal, tol); if (!x?.min?.peor) return null;
  const r1 = v => Math.round(v * 10) / 10;
  return { min: r1(x.min.peor.v), fase: x.min.peor.fase, limite: r1(x.inf), bajos: x.min.fuera, validos: x.validos };
}

// Resumen corto que se guarda en el reclamo (para la lista y el Inicio)
// cuenta: el resumen que decide el DT/FT (el del primario si la medición se valida en el primario)
export function resumenGuardado(tension, arm, { cuenta = null, enPrimario = false, minimos = null } = {}) {
  const out = {};
  if (minimos) out.minimos = minimos;
  const r = cuenta || tension?.resumen;
  if (r) out.tension = { febNoPer: r.febNoPer, estado: r.estado, ...(enPrimario ? { evaluadoEn: 'primario', secundario: tension?.resumen ? { febNoPer: tension.resumen.febNoPer, estado: tension.resumen.estado } : null } : {}) };
  // Flicker: no cumple si el percentil 95 del PST de alguna fase pasa de 1 (tabla de la macro)
  const pst = Object.values(tension?.pstP95 || {}).filter(v => v !== null);
  if (pst.length) out.flicker = pst.some(v => v > LIMITE_PST) ? 'NO CUMPLE' : 'CUMPLE';
  if (arm?.n) {
    const todas = obj => Object.values(obj).every(Boolean);
    out.armonicos = { tension: todas(arm.cumpleTension) ? 'CUMPLE' : 'NO CUMPLE', corriente: todas(arm.cumpleCorriente) ? 'CUMPLE' : 'NO CUMPLE' };
  }
  return out;
}

// ── Gráficas combinadas (vs) ──
// Series del TXT de tensión que se pueden combinar en una misma gráfica. clave: 'U.min.1', 'I.max.2', 'PST.1', 'S'…
const VARIABLES = [
  ['U', 'v', 'Tensión promedio', 'U', 'V'], ['U', 'max', 'Tensión máxima', 'U', 'V'], ['U', 'min', 'Tensión mínima', 'U', 'V'],
  ['I', 'v', 'Corriente promedio', 'I', 'A'], ['I', 'max', 'Corriente máxima', 'I', 'A'],
];
export function catalogoSeries(d, fases) {
  if (!d) return [];
  const out = [];
  for (const [g, campo, grupo, letra, unidad] of VARIABLES) {
    fases.forEach(p => { const v = d[g][p]?.[campo]; if (v) out.push({ clave: `${g}.${campo}.${p}`, grupo, nombre: `${letra}${p} ${campo === 'v' ? 'prom' : campo === 'max' ? 'máx' : 'mín'}`, unidad, v }); });
  }
  fases.forEach(p => { if (d.PST[p]) out.push({ clave: `PST.${p}`, grupo: 'Flicker PST', nombre: `PST${p}`, unidad: 'p.u.', v: d.PST[p] }); });
  if (d.S) out.push({ clave: 'S', grupo: 'Cargabilidad', nombre: 'STOTAL', unidad: 'kVA', v: cargabilidadKVA(d.S) });
  return out;
}
export const MAX_UNIDADES_COMBO = 2;
// Título de una gráfica combinada: "Tensión mínima vs Corriente máxima"
export const tituloCombo = series => [...new Set(series.map(s => s.grupo))].join(' vs ');
