// Lectura de una medición en el tiempo: cortes y huecos de tensión, horas en que falla y día típico. Funciones puras.
// s: { inicio, t (minutos desde el inicio), U: { p: { v, max, min } }, I: { p: { v, max } } } (leerTension o extraerSeries)
// "Sin tensión" es lo mismo que un registro inválido: el promedio bajo el 70 % del nominal.
import { minutosDeFecha } from './analisis.js';
import { LIMITE_INVALIDO } from './reclamo.js';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const dos = n => String(n).padStart(2, '0');
const falta = v => v === null || v === undefined;
const prom = arr => { const v = arr.filter(x => !falta(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// Minutos entre registros (la mediana: un salto de la medición no lo cambia)
export function pasoDe(t) {
  if (!t || t.length < 2) return 0;
  const d = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b);
  return d[Math.floor((d.length - 1) / 2)];
}
// Un minuto de la medición como fecha: { dia, fecha 'dd/mm', hora 'hh:mm', etiqueta 'mié 29', h, inicioDia (minuto en que empezó ese día) }
export function momento(inicio, minuto) {
  const m = minutosDeFecha(inicio) + minuto; const d = new Date(m * 60000);
  const delDia = d.getUTCHours() * 60 + d.getUTCMinutes();
  return { dia: d.getUTCDay(), fecha: `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}`, hora: `${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}`, etiqueta: `${DIAS[d.getUTCDay()]} ${d.getUTCDate()}`, h: d.getUTCHours(), delDia, inicioDia: minuto - delDia };
}
export const duracion = min => (min >= 60 ? `${Math.floor(min / 60).toLocaleString('es-SV')} h${Math.round(min % 60) ? ` ${Math.round(min % 60)} min` : ''}` : `${Math.round(min)} min`);

const usadas = (s, fases) => (fases || Object.keys(s?.U || {})).map(String).filter(p => s?.U?.[p]?.v);
const sinTension = (s, nominal) => { const inv = nominal * LIMITE_INVALIDO; return (p, i) => falta(s.U[p].v[i]) || s.U[p].v[i] < inv; };
// Tramos seguidos con la misma clave (null = no cuenta): [{ ini, fin, clave }]
function tramos(n, claveDe) {
  const out = []; let act = null;
  for (let i = 0; i < n; i++) {
    const k = claveDe(i);
    if (act && act.clave === k) { act.fin = i; continue; }
    act = k === null ? null : { ini: i, fin: i, clave: k }; if (act) out.push(act);
  }
  return out;
}

// Cortes y huecos, en orden: { tipo, ini, fin (registros), desde, hasta (minutos), minutos, fases, antes, volver, minima, pico }
//   total: todas las fases sin tensión · fase: alguna fase sin tensión y otra con tensión
//   hueco: el promedio está bien pero la mínima del registro bajó del 70 % (duró menos que el intervalo)
//   registro: el TXT se salta el tiempo (el equipo no guardó datos)
// La duración es la de los registros completos: el corte real pudo empezar o terminar dentro del registro vecino.
export function eventosTension(s, { fases, nominal } = {}) {
  const fs = usadas(s, fases); const n = s?.t?.length || 0;
  if (!n || !fs.length || !(nominal > 0)) return [];
  const paso = pasoDe(s.t); const sin = sinTension(s, nominal); const inv = nominal * LIMITE_INVALIDO;
  const min = (p, i) => { const v = s.U[p].min?.[i]; return falta(v) ? s.U[p].v[i] : v; };
  const pico = i => { const v = fs.map(p => s.I?.[p]?.max?.[i] ?? s.I?.[p]?.v?.[i]).filter(x => !falta(x)); return v.length ? Math.max(...v) : null; };
  const datos = (ini, fin, lista) => {
    const bajas = []; for (let i = ini; i <= fin; i++) lista.forEach(p => { const v = min(p, i); if (!falta(v)) bajas.push(v); });
    const u = i => (i >= 0 && i < n ? prom(lista.filter(p => !sin(p, i)).map(p => s.U[p].v[i])) : null);
    return { ini, fin, desde: s.t[ini], hasta: s.t[fin], minutos: s.t[fin] - s.t[ini] + paso, fases: lista, antes: u(ini - 1), volver: u(fin + 1), minima: bajas.length ? Math.min(...bajas) : null, pico: fin + 1 < n ? pico(fin + 1) : null };
  };
  const out = tramos(n, i => fs.filter(p => sin(p, i)).join('') || null).map(x => {
    const lista = [...x.clave]; return { tipo: lista.length === fs.length ? 'total' : 'fase', ...datos(x.ini, x.fin, lista) };
  });
  // La mínima de los registros pegados a un corte es del mismo corte: no se cuenta como hueco aparte
  const junto = (p, i) => (i > 0 && sin(p, i - 1)) || (i < n - 1 && sin(p, i + 1));
  const hueco = i => fs.filter(p => s.U[p].min && !falta(s.U[p].min[i]) && s.U[p].min[i] < inv && !sin(p, i) && !junto(p, i));
  tramos(n, i => hueco(i).join('') || null).forEach(x => out.push({ tipo: 'hueco', ...datos(x.ini, x.fin, [...x.clave]), registros: x.fin - x.ini + 1, pico: pico(x.fin) }));
  if (paso) for (let i = 1; i < n; i++) if (s.t[i] - s.t[i - 1] > paso * 1.5) out.push({ tipo: 'registro', ini: i - 1, fin: i, desde: s.t[i - 1] + paso, hasta: s.t[i], minutos: s.t[i] - s.t[i - 1] - paso, fases: fs, antes: prom(fs.map(p => s.U[p].v[i - 1])), volver: prom(fs.map(p => s.U[p].v[i])), minima: null, pico: pico(i) });
  return out.sort((a, b) => a.desde - b.desde || a.ini - b.ini);
}
// Totales: cortes, tiempo con alguna fase sin tensión, huecos y % del tiempo con tensión en todas las fases
export function resumenEventos(s, eventos, { fases, nominal } = {}) {
  const fs = usadas(s, fases); const n = s?.t?.length || 0; const sin = nominal > 0 ? sinTension(s, nominal) : () => false;
  let mal = 0; for (let i = 0; i < n; i++) if (fs.some(p => sin(p, i))) mal++;
  const cuenta = k => eventos.filter(e => e.tipo === k).length;
  return { totales: cuenta('total'), fase: cuenta('fase'), huecos: cuenta('hueco'), saltos: cuenta('registro'), minutosSin: mal * pasoDe(s?.t), conTension: n ? 1 - mal / n : null };
}

// Cada registro: 'x' alguna fase sin tensión, 'f' fuera de la banda, 'd' dentro (como los cuenta el FebNoPer)
export function estadoRegistros(s, { fases, nominal, tol } = {}) {
  const fs = usadas(s, fases); if (!(nominal > 0) || !fs.length) return (s?.t || []).map(() => 'd');
  const sin = sinTension(s, nominal); const sup = nominal * (1 + tol); const inf = nominal * (1 - tol);
  return s.t.map((_, i) => (fs.some(p => sin(p, i)) ? 'x' : fs.some(p => s.U[p].v[i] < inf || s.U[p].v[i] > sup) ? 'f' : 'd'));
}
// Los días de la medición, cada uno con sus 24 horas: [{ etiqueta, dia, desde, hasta, fuera, n, horas: [{ n, fuera, corte }] }]
export function diasMedicion(s, estados) {
  const dias = new Map();
  (s?.t || []).forEach((t, i) => {
    const m = momento(s.inicio, t);
    if (!dias.has(m.inicioDia)) dias.set(m.inicioDia, { etiqueta: m.etiqueta, dia: m.dia, desde: m.inicioDia, hasta: m.inicioDia + 1440, n: 0, fuera: 0, corte: 0, horas: Array.from({ length: 24 }, () => ({ n: 0, fuera: 0, corte: 0 })) });
    const d = dias.get(m.inicioDia); const h = d.horas[m.h]; const e = estados[i];
    d.n++; h.n++;
    if (e === 'f') { d.fuera++; h.fuera++; } else if (e === 'x') { d.corte++; h.corte++; }
  });
  return [...dias.values()];
}

// A qué horas y qué días falla, en una frase: { principal, detalle } (null si nada queda fuera)
export function fraseHoras(dias, paso = 15) {
  const total = Array(24).fill(0); dias.forEach(d => d.horas.forEach((h, k) => { total[k] += h.fuera; }));
  const F = total.reduce((a, b) => a + b, 0); if (!F) return null;
  const marcada = total.map(x => x >= F * 0.05);
  const rangos = [];
  for (let h = 0; h < 24; h++) if (marcada[h] && !marcada[(h + 23) % 24]) { let k = h; let suma = 0; while (marcada[k % 24] && k < h + 24) { suma += total[k % 24]; k++; } rangos.push({ de: h, a: k % 24, horas: k - h, suma }); }
  rangos.sort((a, b) => b.suma - a.suma);
  const elegidos = rangos.slice(0, 2).filter(r => r.suma >= F * 0.2); const cubre = elegidos.reduce((a, r) => a + r.suma, 0) / F;
  const conHoras = elegidos.length > 0 && cubre >= 0.6 && elegidos.reduce((a, r) => a + r.horas, 0) < 18;
  const enRango = h => !conHoras || elegidos.some(r => (r.a > r.de ? h >= r.de && h < r.a : h >= r.de || h < r.a));
  // Solo cuentan los días que tienen registros en esas horas (el primero y el último suelen venir a medias)
  const conDatos = dias.filter(d => d.horas.some((h, k) => enRango(k) && h.n > h.corte));
  const malos = conDatos.filter(d => d.horas.some((h, k) => enRango(k) && h.fuera));
  const cuando = conHoras ? elegidos.sort((a, b) => a.de - b.de).map((r, i) => `${i ? 'de' : 'De'} ${dos(r.de)}:00 a ${dos(r.a)}:00`).join(' y ') : 'A cualquier hora';
  const cuales = conDatos.length < 2 ? '' : malos.length === conDatos.length ? ', todos los días' : malos.length === 1 ? `, solo el ${malos[0].etiqueta}` : `, ${malos.length} de ${conDatos.length} días`;
  const tasa = lista => { const n = lista.reduce((a, d) => a + d.n - d.corte, 0); return n * paso >= 720 ? lista.reduce((a, d) => a + d.fuera, 0) / n : null; };
  const semana = tasa(dias.filter(d => d.dia >= 1 && d.dia <= 5)); const fin = tasa(dias.filter(d => d.dia === 0 || d.dia === 6));
  const detalle = semana === null || fin === null ? '' : semana >= fin * 1.5 ? 'Entre semana es peor.' : fin >= semana * 1.5 ? 'El fin de semana es peor.' : '';
  return { principal: `${cuando}${cuales}.`, detalle };
}

// Un día típico: a cada hora del día, el promedio de todos los días y del día más bajo al más alto, sin los registros
// con alguna fase sin tensión. grupos: { u1: [valores] … } → { t, series: { u1: { v, min, max } }, dias } o null
export function diaTipico(s, grupos, estados) {
  const paso = pasoDe(s?.t); if (!paso || paso > 60) return null;
  const n = Math.round(1440 / paso); const dias = new Set();
  const cajas = Object.fromEntries(Object.keys(grupos).map(k => [k, Array.from({ length: n }, () => [])]));
  s.t.forEach((t, i) => {
    if (estados[i] === 'x') return;
    const m = momento(s.inicio, t); const c = Math.floor(m.delDia / paso); if (c >= n) return;
    dias.add(m.inicioDia); Object.entries(grupos).forEach(([k, v]) => { if (!falta(v[i])) cajas[k][c].push(v[i]); });
  });
  if (dias.size < 3) return null; // con menos de tres días no hay nada típico que mostrar
  const una = f => c => (c.length ? f(c) : null);
  return { t: Array.from({ length: n }, (_, i) => i * paso), dias: dias.size, series: Object.fromEntries(Object.entries(cajas).map(([k, c]) => [k, { v: c.map(una(prom)), min: c.map(una(x => Math.min(...x))), max: c.map(una(x => Math.max(...x))) }])) };
}
