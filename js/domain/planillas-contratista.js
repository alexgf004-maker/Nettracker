// Planillas del contratista (Excel "Planillas instaladas") para la entrega de la campaña. Funciones puras.
// Confirmado por el equipo:
// - Para subir la medición al sistema de DELSUR, la hora de instalación anotada tiene que ser ANTES del primer registro
//   del TXT y la de retiro DESPUÉS del último (basta un minuto; si el TXT empieza 14:15 vale 14:13, no 14:15).
// - La planilla no se corrige: se corrige el TXT (se recortan los registros de antes de la instalación o de después del
//   retiro). Lo mal digitado (lecturas, X, lectura final, equipo) sí se corrige en la app.
// - Energía inicial y final = suma de las tres lecturas (punta + resto + valle) × X del medidor.
// - En el sistema de DELSUR se digita la fecha y hora (dd/mm/aaaa hh:mm) de instalación y retiro y la energía inicial y
//   final ya calculadas: la app las deja listas para copiar.
import { minutosDeFecha } from './analisis.js';
import { normalizarCodigo } from './trabajo.js';

const num = v => { if (v === null || v === undefined || v === '') return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
const dos = n => String(n).padStart(2, '0');
export const normalizarEquipo = s => String(s ?? '').toUpperCase().replace(/[\s\-_.]+/g, '');

// Fecha del Excel: número de serie (46359) o texto "03/12/2026" → 'aaaa-mm-dd'
export function fechaExcel(v) {
  if (typeof v === 'number' && v > 20000) { const d = new Date(Math.round((v - 25569) * 86400000)); return `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`; }
  const m = String(v ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${dos(m[2])}-${dos(m[1])}` : '';
}
// Hora del Excel: fracción del día (0.3583…) o texto "8:36" → 'hh:mm'
export function horaExcel(v) {
  // Se truncan los segundos (09:20:40 → 09:20, como lo muestra el Excel)
  if (typeof v === 'number' && v >= 0 && v < 1) { const min = Math.floor(v * 1440 + 1e-6); return `${dos(Math.floor(min / 60) % 24)}:${dos(min % 60)}`; }
  const m = String(v ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${dos(m[1])}:${m[2]}` : '';
}
// 'aaaa-mm-dd' + 'hh:mm' → "dd/mm/aaaa hh:mm" (como se digita en DELSUR) y en minutos (como minutosDeFecha)
export const textoFechaHora = (f, h) => (f && h ? `${f.split('-').reverse().join('/')} ${h}` : '');
export const minutosDe = (f, h) => (f && h ? minutosDeFecha(`${textoFechaHora(f, h)}:00`) : null);

// Observación del contratista: "LEC (1) 800.2 - 855.9 - 1143.3 X80", "Lectura 170.4 + 129.8 + 507.1", "Lec 1- 390.7 - 301.5 - 1962.1 X60"
// → { lecturas: [punta, resto, valle] | null, x: número | null }. Lo que va después de "sello" no se toma.
export function lecturasDeObservacion(obs) {
  let t = String(obs ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return { lecturas: null, x: null };
  t = t.split(/sello/i)[0];
  const mx = t.match(/\bX\s*-?\s*(\d+(?:[.,]\d+)?)/i);
  const x = mx ? num(mx[1]) : null;
  if (mx) t = t.replace(mx[0], ' ');
  t = t.replace(/\bLEC(?:TURA)?S?\b\.?\s*(?:\(\s*1\s*\)|1\s*-)?/gi, ' ');
  const nums = (t.match(/\d+(?:[.,]\d+)?/g) || []).map(num);
  return { lecturas: nums.length >= 3 ? nums.slice(0, 3) : null, x };
}

// Columnas del Excel por su encabezado (sin importar mayúsculas, tildes ni el orden)
const sinTilde = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const COLUMNAS = {
  codigo: h => /DGEHM|SIGET|CODIGO/.test(h), equipo: h => /EQUIPO|SERIE|ANALIZADOR/.test(h), nc: h => /^ID\b|ID DE USUARIO/.test(h),
  nombre: h => /NOMBRE/.test(h), fInst: h => /FECHA.*INSTAL/.test(h), hInst: h => /HORA.*INSTAL/.test(h), fRet: h => /FECHA.*RETIRO/.test(h),
  hRet: h => /HORA.*RETIRO/.test(h), inicial: h => /LECTURA INICIAL|ENERGIA INICIAL/.test(h), final: h => /LECTURA FINAL|ENERGIA FINAL/.test(h),
  obs: h => /OBSERVACION/.test(h), tipo: h => /^TIPO/.test(h),
};
// filas: las del Excel (primera = encabezado) con valores crudos. Devuelve { filas: [...], faltan: [columnas] }
export function leerPlanillasContratista(filas) {
  const enc = (filas[0] || []).map(sinTilde);
  const col = Object.fromEntries(Object.entries(COLUMNAS).map(([k, f]) => [k, enc.findIndex(f)]));
  const faltan = ['codigo', 'fInst', 'hInst', 'fRet', 'hRet'].filter(k => col[k] < 0);
  if (faltan.length) return { filas: [], faltan };
  const v = (f, k) => (col[k] >= 0 ? f[col[k]] : '');
  const lista = filas.slice(1).filter(f => String(v(f, 'codigo') ?? '').trim()).map(f => {
    const obs = String(v(f, 'obs') ?? '').trim();
    const { lecturas, x } = lecturasDeObservacion(obs);
    return {
      codigo: normalizarCodigo(v(f, 'codigo')), equipo: String(v(f, 'equipo') ?? '').trim(), nc: String(v(f, 'nc') ?? '').trim(), nombre: String(v(f, 'nombre') ?? '').trim(),
      tipo: String(v(f, 'tipo') ?? '').trim(),
      fInst: fechaExcel(v(f, 'fInst')), hInst: horaExcel(v(f, 'hInst')), fRet: fechaExcel(v(f, 'fRet')), hRet: horaExcel(v(f, 'hRet')),
      inicialExcel: num(v(f, 'inicial')), finalExcel: num(v(f, 'final')), obs, lecturas, x,
    };
  });
  return { filas: lista, faltan: [] };
}
// La primera hoja del libro que trae planillas; si ninguna, lo que le faltó a la primera
export function hojaPlanillas(libro) {
  const leidas = libro.orden.map(n => leerPlanillasContratista(libro.hojas[n] || []));
  return leidas.find(r => r.filas.length) || leidas[0] || { filas: [], faltan: [] };
}

// Energía con las correcciones: c = { lecturas: [a, b, c], x, final } escritas en la app (mandan sobre el Excel)
export function energiaFila(r, c = {}) {
  const lecturas = c.lecturas?.every(x => num(x) !== null) ? c.lecturas.map(num) : r.lecturas;
  const x = num(c.x) ?? r.x;
  const suma = lecturas ? lecturas.reduce((a, b) => a + b, 0) : null;
  const inicial = suma !== null ? Math.round(suma * (x ?? 1) * 1000) / 1000 : r.inicialExcel;
  const final = num(c.final) ?? r.finalExcel;
  return { lecturas, x, suma, inicial, final, calculada: suma !== null };
}

// Cuántos registros hay que quitar al inicio y al final del TXT para que cuadre con las horas de la planilla.
// fechas: la fecha y hora de cada registro del TXT ("dd/mm/aaaa hh:mm:ss"). null si no hay que quitar nada.
export function recorteParaPlanilla(fechas, r) {
  const ini = minutosDe(r.fInst, r.hInst); const fin = minutosDe(r.fRet, r.hRet);
  const t = fechas.map(minutosDeFecha);
  if (!t.length || ini === null || fin === null) return null;
  let a = 0; while (a < t.length && t[a] <= ini) a++;
  let b = 0; while (b < t.length - a && t[t.length - 1 - b] >= fin) b++;
  return a || b ? { ini: a, fin: b, total: t.length, quedan: t.length - a - b } : null;
}

// Revisión de una fila. ctx: { txt: { inicio, fin } (del TXT o del análisis guardado), fechas (registros del TXT en
// memoria, para el recorte), equipoApp (serie de la instalación en la app), enCampana, repetido (otro caso con el mismo
// equipo a la vez), correccion }. Devuelve { estado: 'ok'|'aviso'|'error', avisos: [{ nivel, texto }], energia, recorte }.
export function revisarFila(r, ctx = {}) {
  const avisos = []; const err = texto => avisos.push({ nivel: 'error', texto }); const av = texto => avisos.push({ nivel: 'aviso', texto });
  if (!ctx.enCampana) err('El código no es de un caso de esta campaña');
  if (!r.fInst || !r.hInst) err('Falta la fecha u hora de instalación');
  if (!r.fRet || !r.hRet) err('Falta la fecha u hora de retiro');
  const iMin = minutosDe(r.fInst, r.hInst); const rMin = minutosDe(r.fRet, r.hRet);
  if (iMin !== null && rMin !== null && rMin <= iMin) err('El retiro es antes de la instalación');
  // Horas contra el TXT
  let recorte = null;
  const tIni = ctx.txt?.inicio ? minutosDeFecha(ctx.txt.inicio) : 0; const tFin = ctx.txt?.fin ? minutosDeFecha(ctx.txt.fin) : 0;
  if (!tIni || !tFin) av('Sin TXT analizado: no se pueden revisar las horas');
  else {
    const corto = s => String(s).replace(/"/g, '').slice(0, 16);
    const malIni = iMin !== null && iMin >= tIni; const malFin = rMin !== null && rMin <= tFin;
    if (malIni) err(`Instalación ${r.hInst} del ${r.fInst.split('-').reverse().join('/')}, pero el TXT empieza ${corto(ctx.txt.inicio)}: la hora anotada tiene que ser antes`);
    if (malFin) err(`Retiro ${r.hRet} del ${r.fRet.split('-').reverse().join('/')}, pero el TXT termina ${corto(ctx.txt.fin)}: la hora anotada tiene que ser después`);
    if ((malIni || malFin) && ctx.fechas?.length) recorte = recorteParaPlanilla(ctx.fechas, r);
    if ((malIni || malFin) && !ctx.fechas?.length) av('Sube el TXT en Archivos, "TXT de las mediciones", para recortarlo');
  }
  // Energía
  const e = energiaFila(r, ctx.correccion);
  const corr = ctx.correccion || {};
  if (e.calculada) {
    if (e.x === null) err(`La observación trae las tres lecturas (${e.lecturas.join(' + ')}) pero no la X del medidor`);
    else if (r.inicialExcel !== null && Math.abs(e.inicial - r.inicialExcel) > 0.5 && !corr.lecturas && corr.x === undefined) err(`La lectura inicial del Excel (${r.inicialExcel}) no es la suma de las lecturas × X: ${e.suma.toFixed(1)} × ${e.x} = ${e.inicial}`);
  } else if (e.inicial === null) err('Falta la lectura inicial');
  else av('Sin las tres lecturas en la observación: se toma la lectura inicial del Excel');
  if (e.final === null) err('Falta la lectura final');
  else if (e.inicial !== null && e.final < e.inicial) err(`La lectura final (${e.final}) es menor que la inicial (${e.inicial})`);
  else if (e.inicial !== null && e.final === e.inicial) av('Lectura final igual a la inicial: sin consumo o no se tomó');
  // Equipo
  if (ctx.repetido) err(`El equipo ${r.equipo} también está en ${ctx.repetido} al mismo tiempo`);
  const eq = corr.equipo ?? r.equipo;
  if (ctx.equipoApp && eq && normalizarEquipo(ctx.equipoApp) !== normalizarEquipo(eq)) av(`El equipo del Excel (${eq}) no es el registrado en la app (${ctx.equipoApp})`);
  const estado = avisos.some(a => a.nivel === 'error') ? 'error' : avisos.length ? 'aviso' : 'ok';
  return { estado, avisos, energia: e, recorte };
}

// Mismo equipo en dos casos con las fechas encimadas: { [codigo]: 'otro código' }
export function equiposRepetidos(filas, correcciones = {}) {
  const out = {};
  const eq = r => normalizarEquipo(correcciones[r.codigo]?.equipo ?? r.equipo);
  filas.forEach((a, i) => filas.forEach((b, j) => {
    if (i === j || !eq(a) || eq(a) !== eq(b)) return;
    const [ai, af, bi, bf] = [minutosDe(a.fInst, a.hInst), minutosDe(a.fRet, a.hRet), minutosDe(b.fInst, b.hInst), minutosDe(b.fRet, b.hRet)];
    if ([ai, af, bi, bf].some(x => x === null) || (ai < bf && bi < af)) out[a.codigo] = b.codigo;
  }));
  return out;
}

// Tabla para copiar al sistema de DELSUR (tabulada): código, instalación, retiro, energía inicial y final
export const COLUMNAS_COPIAR = ['Código', 'Instalación', 'Retiro', 'Energía inicial (kWh)', 'Energía final (kWh)'];
export const filaParaCopiar = (r, e) => [r.codigo, textoFechaHora(r.fInst, r.hInst), textoFechaHora(r.fRet, r.hRet), e.inicial ?? '', e.final ?? ''];
export const tablaParaCopiar = filas => [COLUMNAS_COPIAR, ...filas].map(f => f.join('\t')).join('\n');
