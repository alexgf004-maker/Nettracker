// Análisis de un reclamo: gráficas y tablas de las macros Graficar y Armónicos a partir de los dos TXT.
// SVG propio, sin librerías. Cada gráfica tiene una sola escala; los límites van como líneas punteadas.
import {
  analizarArmonicos, analizarTension, ARMONICAS, catalogoSeries, LIMITE_INVALIDO, tituloCombo, CARGA_ALERTA, DATI_LIM, LIMITE_PST, NIVELES, PERC_MAX,
  campoDeMinutos, cargaPorConfirmar, corregirCarga, estadisticas, factorMultiplicador, nominalPrimarioSugerida, proyeccionPrimario, resumenPrimario, tolPrimario, leerTension, minutosDeCampo, P_UMBRAL, recortarTXT, revertirTension, resumenGuardado, textoP95Corriente, TIPOS_RED, UMBRAL_FT, VDAT_LIM,
} from '../domain/reclamo.js';
import { diagnosticarArmonicos } from '../domain/diagnostico.js';
import { minutosDeFecha } from '../domain/analisis.js';
import { claveExpediente, instaladaPorContratista } from '../domain/expedientes.js';
import { normalizarInspeccion } from '../domain/inspeccion.js';
import { compararPosiciones, factorTap, tapRecomendado, PLACAS_TAP, placaDe, POSICIONES, proyectarU, resumenProyectado, totalesFases } from '../domain/tap.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { COLOR_FASE } from './graficas.js';
import { heroSeccion, htmlPistas } from './componentes.js';
import { pistasMedicion } from '../domain/pistas.js';

const esc = s => escapeHtml(s ?? '');
const W = 1000; const H = 240;
export const fmt = (v, dec = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-SV', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
const COLOR_LIMITE = { limite: '#64748b', trafo: '#dc2626', alerta: '#d97706' };

// ── Cálculo (memorizado: render() se llama con cualquier cambio de la app) ──
// Los armónicos solo dependen del TXT y de las fases; la tensión, además, del nominal, la red y el trafo.
const memo = { lectura: {}, completa: {}, recorteT: {}, recorteA: {}, revertida: {}, tension: {}, armonicos: {} };
function memorizar(caja, entradas, calcular) {
  if (caja.entradas && caja.entradas.length === entradas.length && caja.entradas.every((x, i) => x === entradas[i])) return caja.valor;
  caja.entradas = entradas; caja.valor = calcular();
  return caja.valor;
}
// Análisis activo: el del reclamo abierto o, en la pestaña Graficar, el rápido (sin guardar)
export const analisisActivo = () => state.analisisReclamo || (state.tab === 'graficar' ? state.graficar : null);

export function calculoReclamo(a = analisisActivo()) {
  if (!a) return null;
  const p = a.params || {};
  const tol = TIPOS_RED[p.red]?.tol || 0;
  // Recorte: solo los registros del tramo elegido (tensión y armónicos)
  const r = p.recorte || {}; const desde = minutosDeCampo(r.desde); const hasta = minutosDeCampo(r.hasta);
  // Sin TXT de tensión (15 min, 74 columnas), la tensión, corriente y PST salen del de 10 minutos, que también los trae
  // (sin máximos, mínimos ni STOTAL; pedido del equipo)
  const fuenteT = a.tension || (a.armonicos && /(^|,)U1 \[V\](,|$)/.test(String(a.armonicos.texto).split(/\r?\n/, 1)[0]) ? a.armonicos : null);
  const txtT = memorizar(memo.recorteT, [fuenteT?.texto, desde, hasta], () => recortarTXT(fuenteT?.texto, desde, hasta));
  const txtA = memorizar(memo.recorteA, [a.armonicos?.texto, desde, hasta], () => recortarTXT(a.armonicos?.texto, desde, hasta));
  const leida = memorizar(memo.lectura, [txtT], () => (txtT ? leerTension(txtT) : null));
  // Multiplicador revertido: la tensión dividida para trabajar con la del secundario
  const rev = factorMultiplicador(p.revertirV);
  // STOTAL: con el multiplicador revertido o confirmado como proyección, se divide entre el mismo factor
  const fCarga = rev || factorMultiplicador(p.cargaFactor);
  const d = leida && (rev || fCarga) ? memorizar(memo.revertida, [leida, rev, fCarga], () => corregirCarga(rev ? revertirTension(leida, rev) : leida, fCarga)) : leida;
  // Pregunta: la tensión viene en MT y trae STOTAL, sin multiplicador revertido ni respuesta todavía
  const preguntaCarga = leida && !rev && !p.cargaRevisada ? cargaPorConfirmar(leida, p.relV) : null;
  const t = d ? memorizar(memo.tension, [d, p.fases, p.nominal, p.red, p.kva, p.vll],
    () => analizarTension(d, { fases: p.fases || 3, nominal: Number(p.nominal) || 0, tol, kva: Number(p.kva) || 0, vll: Number(p.vll) || 0 })) : null;
  const arm = memorizar(memo.armonicos, [txtA, p.fases], () => (txtA ? analizarArmonicos(txtA, p.fases || 3) : null));
  // La medición completa (para el aviso del recorte y los límites de las fechas)
  const recortada = desde !== null || hasta !== null;
  const completa = recortada ? memorizar(memo.completa, [a.tension?.texto || a.armonicos?.texto], () => { const tx = a.tension?.texto || a.armonicos?.texto; const l = tx ? leerTension(tx) : null; return l ? { n: l.n, inicio: l.inicio, fin: l.fin } : null; }) : null;
  // Proyección al primario y, si la medición se valida en el primario, su DT/FT es el que cuenta (confirmado)
  const primario = d && t ? calculoPrimario(p, d, t) : null;
  const cuentaPrimario = !!(p.primarioValida && primario?.r);
  return { d, t, arm, tol, recortada, completa, preguntaCarga, tensionDe10: !!d && !a.tension, primario, cuentaPrimario, resumenCuenta: cuentaPrimario ? primario.r : t?.resumen || null };
}
function calculoPrimario(p, d, t) {
  const factor = factorMultiplicador(p.primarioV);
  if (!factor) return null;
  const unHilo = !!p.primarioUnHilo;
  const P = proyeccionPrimario(d, t, t.fases, factor, { unHilo });
  if (!P || P.falta) return { factor, unHilo, P, falta: !!P?.falta };
  const sugerida = nominalPrimarioSugerida(P);
  const nomP = Number(p.primarioNominal) || sugerida || 0;
  const tolP = tolPrimario(p.red);
  return { factor, unHilo, P, sugerida, nomP, tolP, r: resumenPrimario(P, p.fases || 3, nomP, tolP) };
}

// Del primer al último registro de los TXT cargados: { desde, hasta } (texto como viene en el TXT)
export function periodoParcial(c) {
  const fuente = c?.d || (c?.arm?.n ? c.arm : null);
  return fuente?.inicio && fuente?.fin ? { desde: String(fuente.inicio), hasta: String(fuente.fin) } : null;
}

// ── Gráficas ──

// Datos de cada gráfica dibujada, para el cursor
const GRAFICAS = new Map();

function ticks(min, max, cuantos = 4) {
  const paso0 = (max - min) / cuantos || 1;
  const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= paso0) || paso0;
  const ini = Math.floor(min / paso) * paso; const out = [];
  for (let v = ini; v <= max + paso * 0.001; v += paso) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const decimales = (yMax, yMin) => { const r = yMax - yMin; return r < 2 ? 2 : r < 20 ? 1 : 0; };

// series: [{ nombre, color, v, unidad?, eje?: 'der' }]; lineas: [{ valor, nombre, tipo: limite|trafo|alerta }]
// banda: { inf, sup, nominal, tol }; ventana: { desde, hasta } en minutos (zoom, igual en todas las gráficas)
// piso: los valores por debajo no cuentan para la escala (p. ej. registros en cero) y se recortan
export function graficaLinea({ id, titulo, unidad, t, fechas, series, lineas = [], banda = null, desdeCero = false, ventana = null, piso = null }) {
  const n = t.length; if (!n) return '';
  const t0 = ventana ? ventana.desde : t[0]; const t1 = ventana ? ventana.hasta : (t[n - 1] || 1);
  const dentro = i => t[i] >= t0 && t[i] <= t1;
  const izq = series.filter(s => s.eje !== 'der'); const der = series.filter(s => s.eje === 'der');
  // Escala de un eje con los valores visibles (sin los que quedan bajo el piso)
  const escala = (lista, conLimites) => {
    const vals = [];
    lista.forEach(s => s.v.forEach((v, i) => { if (v !== null && v !== undefined && dentro(i) && (piso === null || s.eje === 'der' || v >= piso)) vals.push(v); }));
    if (!vals.length) return null;
    let lo = Math.min(...vals); let hi = Math.max(...vals);
    if (conLimites) {
      lineas.forEach(l => { lo = Math.min(lo, l.valor); hi = Math.max(hi, l.valor); });
      if (banda) { lo = Math.min(lo, banda.inf); hi = Math.max(hi, banda.sup); }
    }
    const cero = conLimites ? desdeCero : lista.every(s => s.desdeCero);
    if (cero) lo = Math.min(0, lo);
    const margen = (hi - lo) * 0.08 || 1;
    if (!cero) lo -= margen;
    hi += margen;
    const ys = ticks(lo, hi); lo = Math.min(lo, ys[0]); hi = Math.max(hi, ys[ys.length - 1]);
    return { lo, hi, ys, Y: v => H - ((v - lo) / (hi - lo)) * H, pct: v => (1 - (v - lo) / (hi - lo)) * 100, dec: decimales(hi, lo) };
  };
  const eI = escala(izq, true); const eD = der.length ? escala(der, false) : null;
  if (!eI) return '';
  const X = x => ((x - t0) / ((t1 - t0) || 1)) * W;
  const camino = (arr, Y) => { let s = ''; let abierto = false; arr.forEach((v, i) => { if (v === null || v === undefined || !dentro(i)) { abierto = false; return; } s += `${abierto ? 'L' : 'M'}${X(t[i]).toFixed(1)},${Y(v).toFixed(1)}`; abierto = true; }); return s; };
  let svg = `<svg class="graf-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(titulo)}"><defs><clipPath id="clip-${id}"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath></defs>`;
  eI.ys.forEach(v => { svg += `<line class="graf-grid" x1="0" x2="${W}" y1="${eI.Y(v)}" y2="${eI.Y(v)}"/>`; });
  // Marcas de tiempo: días; si el zoom es corto, cada 6 horas
  const [, hora] = String(fechas[0] || '').split(' ');
  const [hh, mm] = (hora || '0:0').split(':').map(Number);
  const offset = hh * 60 + mm; const paso = (t1 - t0) <= 2 * 1440 ? 360 : 1440;
  const marcas = [];
  for (let m = Math.ceil((t0 + offset) / paso) * paso - offset; m < t1; m += paso) if (m > t0) marcas.push(m);
  marcas.forEach(m => { svg += `<line class="graf-dia" x1="${X(m)}" x2="${X(m)}" y1="0" y2="${H}"/>`; });
  const Y = eI.Y;
  if (banda) {
    svg += `<rect class="graf-banda" x="0" width="${W}" y="${Y(banda.sup)}" height="${Y(banda.inf) - Y(banda.sup)}"/>`;
    svg += `<line class="graf-limite" x1="0" x2="${W}" y1="${Y(banda.sup)}" y2="${Y(banda.sup)}"/><line class="graf-limite" x1="0" x2="${W}" y1="${Y(banda.inf)}" y2="${Y(banda.inf)}"/>`;
    svg += `<line class="graf-nominal" x1="0" x2="${W}" y1="${Y(banda.nominal)}" y2="${Y(banda.nominal)}"/>`;
  }
  lineas.forEach(l => { svg += `<line class="graf-limite" style="stroke:${COLOR_LIMITE[l.tipo || 'limite']}" x1="0" x2="${W}" y1="${Y(l.valor)}" y2="${Y(l.valor)}"/>`; });
  svg += `<g clip-path="url(#clip-${id})">` + series.map(s => `<path class="graf-linea ${s.eje === 'der' ? 'der' : ''} ${s.proyectada ? 'proy' : ''}" d="${camino(s.v, s.eje === 'der' ? eD.Y : Y)}" stroke="${s.color}"/>`).join('') + '</g>';
  svg += `<line class="graf-cursor" x1="0" x2="0" y1="0" y2="${H}" visibility="hidden"/></svg>`;
  const pct = eI.pct; const dec = eI.dec;
  let ejes = eI.ys.map(v => `<span class="graf-y" style="top:${pct(v)}%">${fmt(v, dec)}</span>`).join('');
  if (eD) ejes += eD.ys.map(v => `<span class="graf-y der" style="top:${eD.pct(v)}%">${fmt(v, eD.dec)}</span>`).join('');
  if (banda) ejes += `<span class="graf-banda-l" style="top:${pct(banda.sup)}%">+${Math.round(banda.tol * 100)} %</span><span class="graf-banda-l" style="top:${pct(banda.inf)}%">−${Math.round(banda.tol * 100)} %</span>`;
  lineas.forEach(l => { ejes += `<span class="graf-banda-l" style="top:${pct(l.valor)}%;color:${COLOR_LIMITE[l.tipo || 'limite']}">${esc(l.nombre)}</span>`; });
  const etiqueta = m => { const f = String(fechas[t.indexOf(m)] || ''); return paso < 1440 ? (f ? f.slice(0, 5) + ' ' + f.slice(11, 16) : fechaDeMinuto(fechas[0], m) + ' ' + horaDeMinuto(offset + m)) : (f.slice(0, 5) || fechaDeMinuto(fechas[0], m)); };
  const etiquetasX = marcas.map(m => `<span class="graf-x" style="left:${(X(m) / W) * 100}%">${esc(etiqueta(m))}</span>`).join('');
  GRAFICAS.set(id, { t, fechas, series, unidad, t0, t1, dec: Math.max(dec, unidad === 'p.u.' ? 3 : dec), decDer: eD?.dec ?? 2 });
  const unidadDer = der[0]?.unidad || '';
  const leyenda = series.map(s => `<span><i class="${s.proyectada ? 'graf-leyenda-proy' : ''}" style="${s.proyectada ? `border-color:${s.color}` : `background:${s.color}`}"></i>${esc(s.nombre)}${s.eje === 'der' ? ' (eje der.)' : ''}</span>`).join('')
    + (banda ? '<span><i class="graf-leyenda-banda"></i>Tolerancia</span>' : '')
    + lineas.map(l => `<span><i class="graf-leyenda-lim" style="border-color:${COLOR_LIMITE[l.tipo || 'limite']}"></i>${esc(l.nombre)}</span>`).join('');
  return `<div class="graf-bloque"><div class="graf-titulo"><b>${esc(titulo)}</b><span>${esc(unidad)}${unidadDer ? ' · ' + esc(unidadDer) + ' (der.)' : ''}</span><span class="graf-leyenda">${leyenda}</span></div>
    <div class="graf-area ${eD ? 'con-der' : ''}" data-graf="${id}" onpointerdown="zoomInicio(event)" onpointermove="cursorReclamo(event)" onpointerup="zoomFin(event)" onpointerleave="salirCursorReclamo(event)">${svg}<div class="graf-ejes">${ejes}</div><div class="graf-xs">${etiquetasX}</div><div class="graf-seleccion" hidden></div></div></div>`;
}

const minutoDelDia = f => { const [, h] = String(f || '').split(' '); const [hh, mm] = (h || '0:0').split(':').map(Number); return hh * 60 + mm; };
const horaDeMinuto = m => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };

// "dd/mm/aaaa hh:mm" + minutos → "dd/mm"
function fechaDeMinuto(inicio, minutos) {
  const [f] = String(inicio).split(' ');
  const [d, m, a] = f.split('/').map(Number);
  const x = new Date(Date.UTC(a, m - 1, d) + (minutos + 1) * 60000);
  return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Espectro: barras por fase y el límite de la tabla como escalones punteados
export function graficaBarras({ titulo, unidad, categorias, series, limite }) {
  const valores = [...series.flatMap(s => s.v), ...limite].filter(x => x !== null && x !== undefined);
  let yMax = Math.max(0, ...valores) * 1.1 || 1;
  const ys = ticks(0, yMax); yMax = Math.max(yMax, ys[ys.length - 1]);
  const Y = v => H - (v / yMax) * H;
  const anchoCat = W / categorias.length; const anchoBarra = (anchoCat * 0.7) / series.length;
  let svg = `<svg class="graf-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(titulo)}">`;
  ys.forEach(v => { svg += `<line class="graf-grid" x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/>`; });
  categorias.forEach((c, i) => {
    const x0 = i * anchoCat + anchoCat * 0.15;
    const detalle = series.map(s => `${s.nombre}: ${fmt(s.v[i], 3)} ${unidad}`).join('\n') + `\nLímite: ${fmt(limite[i], 3)} ${unidad}`;
    svg += `<g><title>${esc(c)}\n${esc(detalle)}</title>`;
    series.forEach((s, k) => {
      const v = s.v[i] ?? 0; const fuera = v > limite[i];
      svg += `<rect class="graf-barra ${fuera ? 'fuera' : ''}" x="${(x0 + k * anchoBarra).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(anchoBarra - 1).toFixed(1)}" height="${(H - Y(v)).toFixed(1)}" fill="${s.color}"/>`;
    });
    svg += '</g>';
  });
  // Límite en escalones
  let d = '';
  limite.forEach((v, i) => { d += `${i ? 'L' : 'M'}${(i * anchoCat).toFixed(1)},${Y(v).toFixed(1)}L${((i + 1) * anchoCat).toFixed(1)},${Y(v).toFixed(1)}`; });
  svg += `<path class="graf-limite-esc" d="${d}"/></svg>`;
  const pct = v => (1 - v / yMax) * 100;
  const ejes = ys.map(v => `<span class="graf-y" style="top:${pct(v)}%">${fmt(v, decimales(yMax, 0))}</span>`).join('');
  const xs = categorias.map((c, i) => `<span class="graf-x ${i % 2 ? 'impar' : ''}" style="left:${((i + 0.5) / categorias.length) * 100}%">${esc(c.replace('H', ''))}</span>`).join('');
  const leyenda = series.map(s => `<span><i class="${s.proyectada ? 'graf-leyenda-proy' : ''}" style="${s.proyectada ? `border-color:${s.color}` : `background:${s.color}`}"></i>${esc(s.nombre)}</span>`).join('') + '<span><i class="graf-leyenda-lim"></i>Límite SIGET</span>';
  return `<div class="graf-bloque"><div class="graf-titulo"><b>${esc(titulo)}</b><span>${esc(unidad)}</span><span class="graf-leyenda">${leyenda}</span></div>
    <div class="graf-area graf-area-barras">${svg}<div class="graf-ejes">${ejes}</div><div class="graf-xs">${xs}</div></div></div>`;
}

// Zoom: arrastrar sobre una gráfica acerca ese tramo en todas
let arrastre = null;
export function zoomInicio(ev) {
  const area = ev.currentTarget; if (!GRAFICAS.get(area.dataset.graf)) return;
  arrastre = { area, x0: ev.clientX };
  try { area.setPointerCapture(ev.pointerId); } catch { /* sin captura */ }
}
export function zoomFin(ev) {
  const a = arrastre; arrastre = null; if (!a) return;
  const sel = a.area.querySelector('.graf-seleccion'); if (sel) sel.hidden = true;
  const rect = a.area.getBoundingClientRect();
  if (Math.abs(ev.clientX - a.x0) < rect.width * 0.03) return; // fue un toque, no un arrastre
  const g = GRAFICAS.get(a.area.dataset.graf);
  const fr = x => Math.min(1, Math.max(0, (x - rect.left) / rect.width));
  const [f0, f1] = [fr(a.x0), fr(ev.clientX)].sort((p, q) => p - q);
  window.setZoomReclamo(g.t0 + f0 * (g.t1 - g.t0), g.t0 + f1 * (g.t1 - g.t0));
}

// Cursor de las gráficas de línea: valores de esa gráfica en el punto más cercano
export function cursorReclamo(ev) {
  const area = ev.currentTarget; const g = GRAFICAS.get(area.dataset.graf); if (!g) return;
  const rect = area.getBoundingClientRect();
  if (arrastre?.area === area) {
    const sel = area.querySelector('.graf-seleccion');
    const x0 = Math.min(arrastre.x0, ev.clientX) - rect.left; const x1 = Math.max(arrastre.x0, ev.clientX) - rect.left;
    sel.hidden = false; sel.style.left = `${Math.max(0, x0)}px`; sel.style.width = `${Math.min(rect.width, x1) - Math.max(0, x0)}px`;
  }
  const frac = Math.min(1, Math.max(0, (ev.clientX - rect.left) / rect.width));
  const objetivo = g.t0 + frac * (g.t1 - g.t0);
  let i = 0; let mejor = Infinity;
  g.t.forEach((t, k) => { const dist = Math.abs(t - objetivo); if (dist < mejor) { mejor = dist; i = k; } });
  const x = ((g.t[i] - g.t0) / ((g.t1 - g.t0) || 1)) * W;
  const linea = area.querySelector('.graf-cursor'); linea.setAttribute('x1', x); linea.setAttribute('x2', x); linea.setAttribute('visibility', 'visible');
  const tip = document.getElementById('graf-tooltip'); if (!tip) return;
  tip.replaceChildren();
  const cab = document.createElement('div'); cab.className = 'graf-tooltip-t'; cab.textContent = String(g.fechas[i] || '').slice(0, 16);
  tip.append(cab, ...g.series.map(s => {
    const div = document.createElement('div');
    const sw = document.createElement('i'); sw.style.background = s.color;
    const b = document.createElement('b'); b.textContent = `${fmt(s.v[i], s.eje === 'der' ? g.decDer : g.dec)} ${s.unidad || g.unidad}`;
    div.append(sw, b, document.createTextNode(` ${s.nombre}`));
    return div;
  }));
  tip.hidden = false;
  const modal = area.closest('.graf-modal'); const mr = modal.getBoundingClientRect();
  tip.style.left = `${Math.min(ev.clientX - mr.left + 14, mr.width - 190)}px`;
  tip.style.top = `${rect.top - mr.top + modal.scrollTop + 8}px`;
}
export function salirCursorReclamo(ev) {
  if (arrastre?.area === ev.currentTarget) return; // sigue arrastrando (con captura)
  const linea = ev.currentTarget.querySelector('.graf-cursor'); if (linea) linea.setAttribute('visibility', 'hidden');
  const tip = document.getElementById('graf-tooltip'); if (tip) tip.hidden = true;
}

// ── Tablas ──

function tablaEstadisticas(titulo, est, fases, dec = 2) {
  const filas = [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']];
  return `<table class="tabla-est"><thead><tr><th>${esc(titulo)}</th>${fases.map(p => `<th><i style="background:${COLOR_FASE[p]}"></i>Fase ${p}</th>`).join('')}</tr></thead><tbody>
    ${filas.map(([l, k]) => `<tr><td>${l}</td>${fases.map(p => `<td>${fmt(est[p]?.[k], dec)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function tablaArmonicos(lista, fases, nf) {
  return `<div class="tabla-scroll"><table class="tabla-est tabla-arm"><thead><tr><th>Parámetro</th><th>Límite</th>${['1', '2', '3'].map(p => `<th>Fase ${p}</th>`).join('')}</tr></thead><tbody>
    ${lista.map((f, i) => `<tr class="${i === 0 ? 'total' : ''}"><td>${esc(f.nombre)}</td><td>${esc(f.limTxt)}</td>${['1', '2', '3'].map(p => {
      const x = f.fases[p];
      if (!x || Number(p) > nf) return '<td class="na">N/A</td>';
      // Corriente: en % con carga, en amperios sin carga (P < 3.5 kW); el DATI sin carga no aplica
      const valor = x.cargados !== undefined ? esc(textoP95Corriente(f, x)) : `${fmt(x.p95, 3)} %`;
      return `<td class="${x.cumple ? 'ok' : 'mal'}" title="${x.exc} intervalos fuera (${fmt(x.pct, 2)} % del tiempo)">${valor}<small>${fmt(x.pct, 1)} % fuera</small></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ── Modal ──

const aviso = (texto, color = 'amarillo') => `<div class="aviso aviso-${color}"><i class="ic ic-alerta"></i> ${texto}</div>`;

function bloqueArchivos(a, c) {
  const slot = (tipo, titulo, sub, info) => {
    const f = a[tipo];
    return `<div class="arch-slot ${f ? 'lleno' : ''}"><i class="ic ic-${f ? 'check' : 'archivo'}"></i><div><b>${titulo}</b>
      <small>${f ? `${esc(f.nombre)}${info ? ' · ' + info : ''}` : sub}</small></div></div>`;
  };
  const infoT = c?.d && a.tension ? `${c.d.n} registros, ${c.d.columnas} columnas` : a.tension ? 'no se pudo leer' : '';
  const infoA = c?.arm ? `${c.arm.n} registros` : '';
  return `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Archivos de la medición</div>
      <label class="btn-accion"><i class="ic ic-subir"></i> ${a.tension || a.armonicos ? 'Cambiar TXT' : 'Subir los TXT'}<input type="file" accept=".txt,text/plain" multiple hidden onchange="subirTXTReclamo(this.files); this.value=''"></label></div>
    <div class="arch-slots">${slot('tension', 'Tensión', 'TXT de 74 columnas (máximos y mínimos)', infoT)}${slot('armonicos', 'Armónicos', 'TXT de 10 minutos de 197 columnas', infoA)}</div>
    <div class="page-sub" style="margin-top:8px">Puedes subir los dos a la vez (o arrastrarlos y soltarlos aquí); la app reconoce cuál es cuál por sus columnas.</div></div>`;
}

const opcionSel = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${label}</option>`;
function datosMedicion(p) {
  return `<div class="form-analisis">
      <div class="field"><label>Usuario o empresa</label><input id="ar-usuario" value="${esc(p.usuario)}" onchange="setParamReclamo('usuario', this.value)" placeholder="Aparece en los títulos del Excel"></div>
      <div class="field"><label>Tipo de instalación</label><select id="ar-fases" onchange="setParamReclamo('fases', this.value)">${opcionSel(1, 'Monofásico', p.fases)}${opcionSel(2, 'Bifásico', p.fases)}${opcionSel(3, 'Trifásico', p.fases)}</select></div>
      <div class="field"><label>Tensión nominal (V)</label><input id="ar-nominal" inputmode="numeric" list="ar-niveles" value="${esc(p.nominal)}" onchange="setParamReclamo('nominal', this.value)"><datalist id="ar-niveles">${NIVELES.map(n => `<option value="${n}">`).join('')}</datalist></div>
      <div class="field"><label>Urbanidad y red</label><select id="ar-red" onchange="setParamReclamo('red', this.value)">${Object.entries(TIPOS_RED).map(([k, x]) => opcionSel(k, `${x.label} (±${Math.round(x.tol * 100)} %)`, p.red)).join('')}</select></div>
    </div>`;
}
function datosTrafo(p) {
  return `<div class="form-analisis">
      <div class="field"><label>Capacidad del trafo (kVA)</label><input id="ar-kva" inputmode="decimal" value="${esc(p.kva)}" onchange="setParamReclamo('kva', this.value)" placeholder="Para corriente máxima y cargabilidad"></div>
      <div class="field"><label>Voltaje L-L de salida del trafo (V)</label><input id="ar-vll" inputmode="decimal" value="${esc(p.vll)}" onchange="setParamReclamo('vll', this.value)" placeholder="Para la corriente máxima del trafo"></div>
      <div class="field"><label>Relación de voltaje (TP)</label><input id="ar-relv" value="${esc(p.relV || '')}" onchange="setParamReclamo('relV', this.value)" placeholder="Ej. 22290/240 · para el informe"></div>
      <div class="field"><label>Relación de corriente (TC)</label><input id="ar-reli" value="${esc(p.relI || '')}" onchange="setParamReclamo('relI', this.value)" placeholder="Ej. 800/5 · para el informe"></div>
    </div>`;
}
function revertirMultiplicador(p) {
  return `<div class="field revertir-mult"><label>Revertir multiplicador de tensión</label><input id="ar-revertir" value="${esc(p.revertirV || '')}" onchange="setParamReclamo('revertirV', this.value)" placeholder="Ej. 22900/240 o 95.42">
      <div class="page-sub">Si la medición ya viene multiplicada (en MT), la tensión se divide entre este multiplicador para trabajar con la del secundario (BT): gráficas, FebNoPer, proyección de TAP, Excel e informe. La corriente no cambia; la STOTAL (cargabilidad) también se divide. Déjalo vacío para usar la medición tal cual.</div></div>`;
}
// Proyectar al primario: los datos (multiplicador, un hilo, nominal y si la medición se valida en el primario)
function configPrimario(p, c) {
  const pr = c.primario; const unHilo = !!p.primarioUnHilo;
  let html = `<div class="bloque-primario"><div class="insp-sub">Proyectar al primario</div>
    <div class="field"><label>Multiplicador o relación del trafo</label><input id="ar-primario" value="${esc(p.primarioV || '')}" onchange="setParamReclamo('primarioV', this.value)" placeholder="${unHilo ? 'Relación de placa, ej. 7620/240' : 'Ej. 13200/240 o 55'}">
      <div class="page-sub">La tensión medida (máximos, promedio y mínimos) se multiplica por este factor para verla en el primario. Déjalo vacío para no proyectar.</div></div>
    <label class="check-primario"><input type="checkbox" id="ar-primario-hilo" ${unHilo ? 'checked' : ''} onchange="setParamReclamo('primarioUnHilo', this.checked)"> Trafo monofásico 120/240 (un hilo en el primario)
      <small>Medido en estrella con U1 y U2 de 120 V: las dos son mitades del mismo devanado. Primario = (U1 + U2) × relación de placa contra los 240 V (ej. 7620/240).</small></label>`;
  if (p.primarioV && !factorMultiplicador(p.primarioV)) return html + aviso('Escribe el multiplicador como 13200/240 o como un número (55).') + '</div>';
  if (pr && !pr.falta) {
    html += `<div class="page-sub">Factor: × ${(Math.round(pr.factor * 10000) / 10000).toLocaleString('es-SV', { maximumFractionDigits: 4 })}${pr.unHilo ? ' · sobre U1 + U2' : ''}</div>
      <div class="field"><label>Tensión nominal del primario (V)</label><input id="ar-primario-nominal" inputmode="numeric" list="ar-niveles" value="${esc(p.primarioNominal || pr.sugerida || '')}" onchange="setParamReclamo('primarioNominal', this.value)">
      <div class="page-sub">${p.primarioNominal ? '' : 'Sugerida: el nivel estándar más cercano a lo proyectado. Cámbiala si es otra. '}Límites con la tolerancia de MT, ${String(p.red || '').startsWith('rural') ? 'rural' : 'urbano'} ±${Math.round(pr.tolP * 100)} %${pr.nomP ? ` (${fmt(pr.nomP * (1 - pr.tolP))} a ${fmt(pr.nomP * (1 + pr.tolP))} V)` : ''}.</div></div>
      <label class="check-primario"><input type="checkbox" id="ar-primario-valida" ${p.primarioValida ? 'checked' : ''} onchange="setParamReclamo('primarioValida', this.checked)"> La medición se valida en el primario
        <small>El DT/FT que se guarda en el reclamo, el seguimiento FT y el informe salen del primario; el secundario queda como referencia.</small></label>`;
  } else if (pr?.falta) html += aviso('Para un solo hilo se necesitan U1 y U2 en el TXT.');
  return html + '</div>';
}

// Recortar la medición: desde / hasta (fecha y hora), el tramo que se ve en la gráfica o quitar el recorte
function bloqueRecorte(a, c) {
  if (!a.tension && !a.armonicos) return '';
  const r = a.params.recorte || {}; const fuente = c.completa || c.d || c.arm;
  const lim = fuente ? { min: campoDeMinutos(minutosDeFecha(fuente.inicio)), max: campoDeMinutos(minutosDeFecha(fuente.fin)) } : { min: '', max: '' };
  let html = `<div class="bloque recorte-bloque"><div class="bloque-head"><div class="bloque-titulo">Recortar la medición</div><span class="page-sub">Trabajar solo con un tramo: todo se recalcula con esos registros</span></div>
    <div class="form-analisis"><div class="field"><label>Desde</label><input id="ar-recorte-desde" type="datetime-local" min="${lim.min}" max="${lim.max}" value="${esc(r.desde || '')}" onchange="setRecorteReclamo('desde', this.value)"></div>
    <div class="field"><label>Hasta</label><input id="ar-recorte-hasta" type="datetime-local" min="${lim.min}" max="${lim.max}" value="${esc(r.hasta || '')}" onchange="setRecorteReclamo('hasta', this.value)"></div></div>
    <div class="barra-acciones"><button class="b b-p" onclick="abrirRecorteTablaReclamo()"><i class="ic ic-archivo-editar"></i> Elegir en la tabla de registros</button>${a.zoom ? '<button class="b b-g" onclick="recorteDelZoomReclamo()">Usar el tramo que estoy viendo</button>' : '<span class="page-sub">Acerca la gráfica a un tramo y aparece "Usar el tramo que estoy viendo".</span>'}${c.recortada ? '<button class="b b-g" onclick="bajarTXTRecortadoReclamo()"><i class="ic ic-descargar"></i> Bajar TXT recortado</button><button class="b b-l" onclick="quitarRecorteReclamo()">Quitar recorte</button>' : ''}</div>`;
  if (c.recortada) {
    const f = c.d || c.arm;
    html += f?.n ? `<div class="aviso aviso-amarillo aviso-recorte"><i class="ic ic-alerta"></i><div><b>Medición recortada:</b> del ${esc(f.inicio)} al ${esc(f.fin)} · ${f.n} de ${c.completa?.n ?? '—'} registros. Los resultados son solo de ese tramo${diasEntreFechas(f.inicio, f.fin) < 7 ? ' (menos de 7 días: no es una evaluación completa)' : ''}.</div></div>`
      : aviso('No hay registros en ese tramo: revisa las fechas.');
  }
  return html + '</div>';
}
const diasEntreFechas = (a, b) => (minutosDeFecha(b) - minutosDeFecha(a)) / 1440;

const fasesSeries = (fases, obtener, prefijo) => fases.map(p => ({ nombre: `${prefijo}${p}`, color: COLOR_FASE[p], v: obtener(p) })).filter(s => s.v);

// Veredicto DT/FT, cuadros del resumen y FebNoPer por fase (de la medición o de su proyección al primario)
function htmlResumenTension(r, { etiquetaFase = p => `U${p}` } = {}) {
  let html = '';
  if (r) {
    const ft = r.estado === 'FUERA DE TOLERANCIA'; const err = r.validos === 0;
    html += `<div class="veredicto-dtft ${err ? 'error' : ft ? 'ft' : 'dt'}"><b>${err ? 'Revisar' : ft ? 'FT' : 'DT'}</b><span>${err ? 'Ningún registro válido: revisa la tensión nominal' : ft ? 'Fuera de tolerancia' : 'Dentro de tolerancia'} · FebNoPer ${fmt(r.febNoPer * 100, 2)} %</span></div>`;
    html += `<div class="tiles">
      <div class="tile t-azul"><span class="v">${fmt(r.total)}</span><span class="l">Registros totales</span></div>
      <div class="tile ${r.invalidos ? 't-ambar' : 't-gris'}"><span class="v">${fmt(r.invalidos)}</span><span class="l">Inválidos (&lt; 70 %)</span></div>
      <div class="tile t-azul"><span class="v">${fmt(r.validos)}</span><span class="l">Válidos</span></div>
      <div class="tile ${r.ft ? 't-rojo' : 't-verde'}"><span class="v">${fmt(r.ft)}</span><span class="l">Registros FT</span></div>
      <div class="tile ${ft || err ? 't-rojo' : 't-verde'}"><span class="v">${fmt(r.febNoPer * 100, 2)} %</span><span class="l">FebNoPer · ${esc(err ? 'Revisar nivel de tensión' : ft ? 'Fuera de tolerancia' : 'Dentro de tolerancia')}</span></div>
    </div>`;
  }
  if (r && r.validos > 0 && Object.keys(r.porFase || {}).length > 1) {
    html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">FebNoPer por fase</div><span class="page-sub">Dato de análisis: el DT o FT lo define el FebNoPer general</span></div>
      <table class="tabla-est"><thead><tr><th>Fase</th><th>Registros fuera de la banda</th><th>FebNoPer</th></tr></thead><tbody>
      ${Object.entries(r.porFase).map(([p, x]) => `<tr><td><span class="graf-fase"><i style="background:${COLOR_FASE[p]}"></i>${esc(etiquetaFase(p))}</span></td><td>${fmt(x.ft)} de ${fmt(r.validos)}</td><td class="${x.febNoPer > 0.05 ? 'mal' : ''}">${fmt(x.febNoPer * 100, 2)} %</td></tr>`).join('')}</tbody></table></div>`;
  }
  return html;
}

// Lo común a las gráficas de tensión, corriente y PST: zoom, escala sin ceros y la banda de la nominal
function graficasDe(a, c) {
  const { d, t, tol } = c; const p = a.params; const nominal = Number(p.nominal) || 0;
  const banda = nominal > 0 ? { nominal, tol, sup: nominal * (1 + tol), inf: nominal * (1 - tol) } : null;
  const ventana = a.zoom || null;
  const piso = !a.escalaCompleta && nominal > 0 ? nominal * LIMITE_INVALIDO : null;
  const g = (id, titulo, unidad, series, extra = {}) => graficaLinea({ id, titulo, unidad, t: d.t, fechas: d.fechas, series, ventana, ...(unidad === 'V' ? { piso } : {}), ...extra });
  const bloqueGraf = (contenido, tabla) => `<div class="bloque graf-con-tabla">${contenido}${tabla}</div>`;
  const herramientas = `<div class="graf-herramientas"><i class="ic ic-buscar"></i><span>${ventana ? `Viendo del ${esc(fechaDeMinuto(d.fechas[0], ventana.desde))} ${horaDeMinuto(minutoDelDia(d.fechas[0]) + ventana.desde)} al ${esc(fechaDeMinuto(d.fechas[0], ventana.hasta))} ${horaDeMinuto(minutoDelDia(d.fechas[0]) + ventana.hasta)}` : 'Arrastra sobre una gráfica para acercar ese tramo'}</span>
    ${ventana ? '<button class="b b-g" onclick="restablecerZoomReclamo()">Restablecer zoom</button>' : ''}
    ${nominal > 0 ? `<button class="b b-l" onclick="toggleEscalaReclamo()">${a.escalaCompleta ? 'Ocultar registros en cero' : 'Ver escala completa (con ceros)'}</button>` : ''}</div>`;
  return { d, t, p, fases: t.fases, nominal, tol, banda, ventana, piso, g, bloqueGraf, herramientas };
}
const sinTension = (a, c) => (c.d ? '' : a.tension ? aviso('No se pudo leer el TXT de tensión: no trae la columna U1 [V].') : aviso('Sube el TXT de tensión para ver los perfiles de tensión, corriente, PST y cargabilidad.', 'azul'));

// Periodo y avisos de la medición (tensión de 10 min, multiplicador revertido, falta la nominal)
function avisosTension(a, c) {
  const { d, t, tol } = c; const p = a.params; const nominal = Number(p.nominal) || 0;
  let html = `<div class="graf-periodo">${esc(d.inicio)} al ${esc(d.fin)} · ${d.n} registros${nominal > 0 ? ` · nominal ${fmt(nominal)} V, ${esc(TIPOS_RED[p.red]?.label)} ±${Math.round(tol * 100)} % (${fmt(nominal * (1 - tol))} a ${fmt(nominal * (1 + tol))} V)` : ''}</div>`;
  if (c.tensionDe10) html += '<div class="aviso aviso-azul aviso-de10"><i class="ic ic-info"></i><div>Tensión, corriente y PST tomados del TXT de 10 minutos (no subiste el de 15). Ese archivo no trae máximos y mínimos ni STOTAL: no salen esas gráficas ni la cargabilidad.</div></div>';
  if (d.revertida) html += `<div class="aviso aviso-azul aviso-revertida"><i class="ic ic-info"></i><div>Tensión revertida: la medida dividida entre ${fmt(d.revertida, 2)} (${esc(p.revertirV)}). Todo lo de abajo es con la tensión del secundario.</div></div>`;
  if (!nominal) html += aviso('Escribe la tensión nominal para calcular el FebNoPer y dibujar los límites.');
  return html + (t ? '' : '');
}

// Pestaña Resumen: el análisis de la medición (secundario) y, si se proyecta, el del primario; marca cuál cuenta
function tabResumen(a, c) {
  let html = '';
  if (c.d) {
    html += avisosTension(a, c);
    const pr = c.primario;
    const etiqueta = (txt, cuenta) => `<div class="an-resumen-t"><b>${txt}</b>${cuenta ? '<span class="tg azul">Es el que cuenta</span>' : pr?.r ? '<span class="tg gris">Referencia</span>' : ''}</div>`;
    if (pr?.r && c.cuentaPrimario) html += `<div class="primario-analisis">${etiqueta('Análisis en el primario', true)}${htmlResumenTension(pr.r)}</div>`;
    html += `<div class="an-resumen-sec">${pr?.r ? etiqueta(pr ? 'Medición (secundario)' : 'Medición', !c.cuentaPrimario) : ''}${htmlResumenTension(c.t.resumen)}</div>`;
    if (pr?.r && !c.cuentaPrimario) html += `<div class="primario-analisis">${etiqueta('Análisis en el primario', false)}${htmlResumenTension(pr.r)}<div class="page-sub">Para que cuente el primario, marca "La medición se valida en el primario" en Conversión de tensión.</div></div>`;
    else if (pr && !pr.r && !pr.falta) html += `<div class="primario-analisis"><div class="an-resumen-t"><b>Análisis en el primario</b></div>${aviso('Escribe la tensión nominal del primario para calcular el FebNoPer.')}</div>`;
    const nominal = Number(a.params.nominal) || 0;
    if (nominal > 0 && c.t) html += htmlPistas(pistasMedicion(c.d, { fases: c.t.fases, nominal, tol: c.tol, rol: 'usuario' }));
  } else html += sinTension(a, c);
  // Flicker y armónicos en una línea
  const g = resumenGuardado(c.t, c.arm);
  const lineas = [];
  if (g.flicker) lineas.push(['Flicker (PST)', g.flicker === 'CUMPLE' ? 'Cumple' : 'No cumple', g.flicker === 'CUMPLE']);
  if (g.armonicos) lineas.push(['Armónicos', `Tensión ${g.armonicos.tension === 'CUMPLE' ? 'cumple' : 'no cumple'} · corriente ${g.armonicos.corriente === 'CUMPLE' ? 'cumple' : 'no cumple'}`, g.armonicos.tension === 'CUMPLE' && g.armonicos.corriente === 'CUMPLE']);
  if (lineas.length) html += `<div class="bloque an-otros">${lineas.map(([l, v, ok]) => `<div class="an-otro"><span>${l}</span><span class="tg ${ok ? 'verde' : 'rojo'}">${v}</span></div>`).join('')}</div>`;
  return html;
}

// Pestaña Tensión: promedio, máximos y mínimos medidos y, si se proyecta, en el primario
function tabTension(a, c) {
  if (!c.d) return sinTension(a, c);
  const x = graficasDe(a, c); const { d, t, p, fases, nominal, banda, g, bloqueGraf } = x;
  let html = avisosTension(a, c) + x.herramientas;
  const proy = p.tapProy?.activo ? p.tapProy : null;
  const factor = proy && nominal > 0 ? factorTap(proy) : null;
  const Up = factor && factor !== 1 ? proyectarU(d.U, fases, factor) : null;
  // Con la proyección: la medida en gris de fondo y la proyectada encima con los colores de fase (elegido por el equipo)
  const GRIS_HOY = { 1: '#9aa5b4', 2: '#c3cbd6', 3: '#dde2e9' };
  const seriesU = Up
    ? [...fasesSeries(fases, k => d.U[k]?.v, 'U').map((s, i) => ({ ...s, nombre: `${s.nombre} hoy`, color: GRIS_HOY[fases[i]] || GRIS_HOY[1] })), ...fasesSeries(fases, k => Up[k]?.v, 'U').map(s => ({ ...s, nombre: `${s.nombre} TAP ${proy.propuesta}` }))]
    : fasesSeries(fases, k => d.U[k]?.v, 'U');
  html += bloqueGraf(g('u', Up ? `Tensión promedio · medida y proyectada en TAP ${proy.propuesta}` : 'Tensión promedio', 'V', seriesU, { banda }), tablaEstadisticas('Tensión (V)', t.U.v, fases, 1));
  if (fases.some(k => d.U[k]?.max)) html += bloqueGraf(g('umax', 'Tensión máxima', 'V', fasesSeries(fases, k => d.U[k]?.max, 'U'), { banda }), tablaEstadisticas('Máximos (V)', t.U.max, fases, 1));
  if (fases.some(k => d.U[k]?.min)) html += bloqueGraf(g('umin', 'Tensión mínima', 'V', fasesSeries(fases, k => d.U[k]?.min, 'U'), { banda }), tablaEstadisticas('Mínimos (V)', t.U.min, fases, 1));
  html += graficasPrimario(a, c, x);
  return html;
}

// En el primario: tabla de máximos, promedio y mínimos y sus gráficas (banda con la nominal y la tolerancia del primario)
function graficasPrimario(a, c, { g, bloqueGraf }) {
  const pr = c.primario; if (!pr || pr.falta || !pr.P) return '';
  const { P, nomP, tolP } = pr; const cols = pr.unHilo ? ['P'] : c.t.fases;
  const nombreCol = k => (k === 'P' ? 'Primario' : `Fase ${k}`);
  const colorCol = k => COLOR_FASE[k === 'P' ? '1' : k];
  const filas = [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']];
  let html = `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Tensión en el primario</div><span class="page-sub">× ${(Math.round(pr.factor * 10000) / 10000).toLocaleString('es-SV', { maximumFractionDigits: 4 })}${pr.unHilo ? ' sobre U1 + U2' : ''}</span></div>
    <table class="tabla-est tabla-primario"><thead><tr><th>Primario (V)</th>${cols.map(k => `<th><i style="background:${colorCol(k)}"></i>${nombreCol(k)}</th>`).join('')}</tr></thead><tbody>
    ${filas.map(([l, k]) => `<tr><td>${l}</td>${cols.map(x => `<td><b>${fmt(P.est[x]?.[k], 0)}</b></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const extra = nomP ? { piso: a.escalaCompleta ? null : nomP * LIMITE_INVALIDO, banda: { nominal: nomP, tol: tolP, sup: nomP * (1 + tolP), inf: nomP * (1 - tolP) } } : { piso: null };
  const series = campo => cols.filter(k => P.U[k]?.[campo]).map(k => ({ nombre: k === 'P' ? 'U primario' : `U${k}`, color: colorCol(k), v: P.U[k][campo] }));
  const est = campo => Object.fromEntries(cols.filter(k => P.U[k]?.[campo]).map(k => [k, estadisticas(P.U[k][campo])]));
  const tabla = (titulo, campo) => `<table class="tabla-est"><thead><tr><th>${esc(titulo)}</th>${cols.filter(k => P.U[k]?.[campo]).map(k => `<th><i style="background:${colorCol(k)}"></i>${nombreCol(k)}</th>`).join('')}</tr></thead><tbody>
    ${filas.map(([l, kk]) => `<tr><td>${l}</td>${cols.filter(k => P.U[k]?.[campo]).map(k => `<td>${fmt(est(campo)[k]?.[kk], 0)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  html += bloqueGraf(g('up', 'Tensión promedio en el primario', 'V', series('v'), extra), tabla('Primario (V)', 'v'));
  if (series('max').length) html += bloqueGraf(g('upmax', 'Tensión máxima en el primario', 'V', series('max'), extra), tabla('Máximos en el primario (V)', 'max'));
  if (series('min').length) html += bloqueGraf(g('upmin', 'Tensión mínima en el primario', 'V', series('min'), extra), tabla('Mínimos en el primario (V)', 'min'));
  return html;
}

// Pestaña Corriente y carga
function tabCorriente(a, c) {
  if (!c.d) return sinTension(a, c);
  const x = graficasDe(a, c); const { d, t, p, fases, g, bloqueGraf } = x;
  let html = x.herramientas;
  if (fases.some(k => d.I[k])) html += bloqueGraf(g('i', 'Corriente promedio', 'A', fasesSeries(fases, k => d.I[k]?.v, 'I'), { desdeCero: true }), tablaEstadisticas('Corriente (A)', t.I.v, fases));
  if (fases.some(k => d.I[k]?.max)) {
    const lin = t.iMaxTrafo ? [{ valor: t.iMaxTrafo, nombre: `I máx trafo ${fmt(t.iMaxTrafo, 1)} A`, tipo: 'trafo' }] : [];
    html += bloqueGraf(g('imax', 'Corriente máxima', 'A', fasesSeries(fases, k => d.I[k]?.max, 'I'), { desdeCero: true, lineas: lin }),
      tablaEstadisticas('Máximos (A)', t.I.max, fases) + (t.iMaxTrafo ? '' : '<div class="page-sub">Escribe los kVA y el voltaje L-L del trafo (en Trafo) para ver su corriente máxima.</div>'));
  }
  const kva = Number(p.kva) || 0;
  if (d.cargaCorregida && t.S && !kva) html += notaCarga(a, d);
  if (!t.S) html += aviso('El TXT de tensión no trae STOTAL (ni por nombre ni en la columna 75): no se puede graficar la cargabilidad.');
  else if (!kva) html += aviso('Escribe la capacidad del trafo (kVA) en Trafo para ver la cargabilidad.', 'azul');
  else {
    if (d.cargaCorregida) html += notaCarga(a, d);
    html += bloqueGraf(g('carga', 'Cargabilidad', 'kVA', [{ nombre: 'STOTAL', color: COLOR_FASE[1], v: t.S }], {
      desdeCero: true, lineas: [{ valor: kva, nombre: `Capacidad ${fmt(kva)} kVA`, tipo: 'trafo' }, { valor: kva * CARGA_ALERTA, nombre: `85 % · ${fmt(kva * CARGA_ALERTA, 1)} kVA`, tipo: 'alerta' }],
    }), `<table class="tabla-est"><thead><tr><th>STOTAL (kVA)</th><th>Valor</th><th>% de la capacidad</th></tr></thead><tbody>${[['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => { const pc = t.carga[k] === null ? null : (t.carga[k] / kva) * 100; return `<tr><td>${l}</td><td>${fmt(t.carga[k], 2)}</td><td class="${pc > 100 ? 'mal' : ''}">${fmt(pc, 1)} %</td></tr>`; }).join('')}</tbody></table>
      <div class="page-sub">STOTAL tomado de la ${esc(d.stotal.origen === 'nombre' ? 'columna ' + d.stotal.encabezado : d.stotal.origen + (d.stotal.encabezado ? ` (${d.stotal.encabezado})` : ''))}.</div>`);
  }
  return html;
}

// Pestaña PST
function tabPST(a, c) {
  if (!c.d) return sinTension(a, c);
  const x = graficasDe(a, c); const { d, t, fases, g, bloqueGraf } = x;
  if (!fases.some(k => d.PST[k])) return aviso('El TXT no trae PST.', 'azul');
  const p95 = `<table class="tabla-est"><thead><tr><th>Parámetro</th>${fases.map(k => `<th><i style="background:${COLOR_FASE[k]}"></i>Fase ${k}</th>`).join('')}</tr></thead>
      <tbody><tr><td>Percentil 95 %</td>${fases.map(k => `<td class="${t.pstP95[k] > LIMITE_PST ? 'mal' : 'ok'}">${fmt(t.pstP95[k], 4)}</td>`).join('')}</tr></tbody></table>`;
  return x.herramientas + bloqueGraf(g('pst', 'Flicker PST', 'p.u.', fasesSeries(fases, k => d.PST[k], 'PST'), { desdeCero: true, lineas: [{ valor: LIMITE_PST, nombre: 'Límite PST = 1' }] }), p95);
}

// Pestaña Más: proyección con cambio de TAP y gráficas combinadas
function tabMas(a, c) {
  if (!c.d) return sinTension(a, c);
  const x = graficasDe(a, c);
  return bloqueTap(a, c.d, x.fases, x.nominal, x.tol) + x.herramientas + bloqueCombinadas(a, c.d, x.fases, x.ventana, x.piso);
}

// Proyección con cambio de TAP: placas por posición (predeterminadas por red), posición actual → propuesta, resumen
// proyectado y tabla con todas las posiciones
function bloqueTap(a, d, fases, nominal, tol) {
  const t = a.params.tapProy || {};
  let html = `<div class="bloque tap-bloque"><div class="bloque-head"><div class="bloque-titulo">Proyección con cambio de TAP</div>
    <label class="insp-check"><input type="checkbox" id="ar-tap-activo" ${t.activo ? 'checked' : ''} onchange="setTapReclamo('activo', this.checked)"><span>Proyectar</span></label></div>`;
  if (!t.activo) return html + '<div class="page-sub">Opcional: cómo quedaría la tensión si se cambia el TAP del transformador.</div></div>';
  const opcion = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${label}</option>`;
  const posiciones = sel => '<option value="">—</option>' + POSICIONES.map(pos => opcion(pos, `${pos}${placaDe(t, pos) ? ` · ${fmt(placaDe(t, pos))} V` : ''}`, sel)).join('');
  html += `<div class="form-analisis">
      <div class="field"><label>Red y transformador</label><select id="ar-tap-red" onchange="setTapReclamo('red', this.value)"><option value="">Elige la red</option>${Object.entries(PLACAS_TAP).map(([k, x]) => opcion(k, x.nombre, t.red)).join('')}</select></div>
      <div class="field"><label>Posición actual</label><select id="ar-tap-actual" onchange="setTapReclamo('actual', this.value)">${posiciones(t.actual)}</select></div>
      <div class="field"><label>Posición propuesta</label><select id="ar-tap-propuesta" onchange="setTapReclamo('propuesta', this.value)">${posiciones(t.propuesta)}</select></div></div>
    <div class="tap-placas"><small>Tensión de placa por posición (V)</small><div>${POSICIONES.map((pos, i) => `<label>${pos}<input id="ar-tap-placa-${pos}" inputmode="numeric" value="${esc(t.placas?.[i] || '')}" onchange="setTapReclamo('placa', this.value, ${i})"></label>`).join('')}</div></div>`;
  if (!nominal) return html + aviso('Escribe la tensión nominal para proyectar.') + '</div>';
  if (!placaDe(t, t.actual)) return html + `<div class="page-sub">${t.actual ? 'Escribe la placa de la posición actual.' : 'Elige la posición en que está el TAP.'}</div></div>`;
  const filas = compararPosiciones(d.U, a.params.fases || 3, nominal, tol, t);
  // Recomendado: el menor cambio desde la actual que deja DT (confirmado); el de menor FebNoPer queda como dato
  const rec = tapRecomendado([{ nombre: 'Medición', U: d.U, nFases: a.params.fases || 3, nominal, tol }], t);
  const signo = x => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), 2)} %`;
  if (rec?.recomendado) {
    const r0 = rec.recomendado;
    html += `<div class="aviso aviso-verde tap-recomendado"><i class="ic ic-check"></i><div><b>Recomendado: menor cambio que deja DT: ${r0.pos === String(t.actual) ? `sin cambio (TAP ${esc(r0.pos)})` : `TAP ${esc(r0.pos)} (${signo(r0.cambio)})`}</b> · FebNoPer proyectado ${fmt(r0.puntos[0].febNoPer * 100, 2)} %. ${r0.pos === String(t.actual) ? 'La posición actual ya deja la medición dentro de tolerancia.' : `El paso sale de las placas: ${fmt(placaDe(t, t.actual))} ÷ ${fmt(r0.placa)}.`}</div></div>`;
  } else if (rec) {
    const ref = rec.referencia;
    html += `<div class="aviso aviso-amarillo tap-recomendado"><i class="ic ic-alerta"></i><div><b>${esc(rec.motivo)}.</b>${ref ? ` Ninguna posición deja DT; la de menor FebNoPer es TAP ${esc(ref.pos)} (${signo(ref.cambio)}) con ${fmt(ref.maxFebNoPer * 100, 2)} %.` : ''}</div></div>`;
  }
  // Resumen de la propuesta
  const factor = factorTap(t);
  if (t.propuesta && factor) {
    const pr = resumenProyectado(d.U, a.params.fases || 3, nominal, tol, factor); const r = pr.resumen;
    const err = r.validos === 0; const ft = r.estado === 'FUERA DE TOLERANCIA';
    const { max, min } = totalesFases(pr.est);
    html += `<div class="veredicto-dtft ${err ? 'error' : ft ? 'ft' : 'dt'}"><b>${err ? 'Revisar' : ft ? 'FT' : 'DT'}</b><span>En TAP ${esc(t.propuesta)} (${factor >= 1 ? '+' : '−'}${fmt(Math.abs(factor - 1) * 100, 2)} %): ${err ? 'ningún registro válido' : ft ? 'quedaría fuera de tolerancia' : 'quedaría dentro de tolerancia'} · FebNoPer ${fmt(r.febNoPer * 100, 2)} %</span></div>
      <table class="tabla-est"><thead><tr><th>Proyectada en TAP ${esc(t.propuesta)} (V)</th>${fases.filter(p => pr.est[p]).map(p => `<th><i style="background:${COLOR_FASE[p]}"></i>Fase ${p}</th>`).join('')}</tr></thead><tbody>
      ${[['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => `<tr><td>${l}</td>${fases.filter(p => pr.est[p]).map(p => { const v = pr.est[p][k]; return `<td class="${v !== null && v > 0 && (v > nominal * (1 + tol) || v < nominal * (1 - tol)) ? 'mal' : ''}">${fmt(v, 1)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
      <div class="page-sub">Máxima proyectada ${fmt(max, 1)} V y mínima ${fmt(min, 1)} V; límites ${fmt(nominal * (1 - tol), 1)} a ${fmt(nominal * (1 + tol), 1)} V. La curva punteada está en la gráfica de tensión promedio.</div>`;
  } else if (t.propuesta) html += '<div class="page-sub">Escribe la placa de la posición propuesta.</div>';
  // Todas las posiciones
  if (filas.length > 1) {
    html += `<table class="tabla-est tap-tabla"><thead><tr><th>Posición</th><th>Placa (V)</th><th>Cambio</th><th>U prom (V)</th><th>U máx (V)</th><th>U mín (V)</th><th>FebNoPer</th><th></th></tr></thead><tbody>
      ${filas.map(f => {
        const r = f.resumen; const { prom, max: mx, min: mn } = totalesFases(f.est);
        const esRec = rec?.recomendado?.pos === f.pos;
        const nota = [f.pos === String(t.actual) ? 'actual' : '', f.pos === String(t.propuesta) ? 'propuesta' : '', esRec ? 'recomendado' : '', f.mejor ? 'menor FebNoPer' : ''].filter(Boolean).join(' · ');
        return `<tr class="${f.pos === String(t.propuesta) ? 'tap-prop' : ''} ${f.mejor ? 'tap-mejor' : ''} ${esRec ? 'tap-recom' : ''}"><td><b>${f.pos}</b></td><td>${fmt(f.placa)}</td><td>${f.cambio >= 0 ? '+' : '−'}${fmt(Math.abs(f.cambio), 2)} %</td><td>${fmt(prom, 1)}</td><td>${fmt(mx, 1)}</td><td>${fmt(mn, 1)}</td>
          <td class="${r.validos === 0 || r.febNoPer > 0.05 ? 'mal' : 'ok'}">${r.validos === 0 ? '—' : `${fmt(r.febNoPer * 100, 2)} % ${r.febNoPer > 0.05 ? 'FT' : 'DT'}`}</td><td class="page-sub">${nota}</td></tr>`;
      }).join('')}</tbody></table>
      <div class="page-sub">Cada posición multiplica la tensión medida por placa actual ÷ placa de la posición. Es una proyección: no considera cambios de carga ni del alimentador.</div>`;
  }
  return html + '</div>';
}

// Gráficas combinadas: el usuario elige series de distintas variables (máximo dos unidades: la segunda va a la derecha)
export const COLORES_COMBO = ['#2a78d6', '#eb6834', '#1baf7a', '#8b5cf6', '#d6457a', '#c9a227', '#475569', '#0891b2'];
export function seriesCombo(claves, catalogo) {
  const elegidas = claves.map(k => catalogo.find(c => c.clave === k)).filter(Boolean);
  const unidadIzq = elegidas[0]?.unidad;
  return elegidas.map((c, i) => ({ ...c, color: COLORES_COMBO[i % COLORES_COMBO.length], eje: c.unidad === unidadIzq ? undefined : 'der', desdeCero: c.unidad !== 'V' }));
}
function bloqueCombinadas(a, d, fases, ventana, piso) {
  const catalogo = catalogoSeries(d, fases);
  const combos = a.params.combinadas || [];
  let html = `<div class="bloque combo-bloque"><div class="bloque-head"><div class="bloque-titulo">Gráficas combinadas</div><span class="page-sub">Elige series para comparar, por ejemplo tensión mínima vs corriente máxima</span></div>`;
  combos.forEach((claves, i) => {
    const series = seriesCombo(claves, catalogo); if (!series.length) return;
    const unidadIzq = series[0].unidad;
    html += `<div class="combo-graf"><button class="combo-quitar" onclick="quitarComboReclamo(${i})" title="Quitar gráfica">✕</button>${graficaLinea({ id: 'combo' + i, titulo: tituloCombo(series), unidad: unidadIzq, t: d.t, fechas: d.fechas, series, ventana, piso: unidadIzq === 'V' ? piso : null, desdeCero: unidadIzq !== 'V' })}</div>`;
  });
  const sel = a.comboSel || [];
  const grupos = [...new Set(catalogo.map(c => c.grupo))];
  html += '<div class="combo-elegir">' + grupos.map(gr => `<div class="combo-grupo"><small>${esc(gr)}</small><div>${catalogo.filter(c => c.grupo === gr).map(c => `<button class="pildora ${sel.includes(c.clave) ? 'active' : ''}" onclick="toggleSerieComboReclamo(${jsArg(c.clave)})">${esc(c.nombre)}</button>`).join('')}</div></div>`).join('') + '</div>';
  html += `<div class="barra-acciones"><button class="b b-p" onclick="agregarComboReclamo()" ${sel.length ? '' : 'disabled'}><i class="ic ic-plus"></i> Agregar gráfica combinada${sel.length ? ` (${sel.length} ${sel.length === 1 ? 'serie' : 'series'})` : ''}</button>
    ${sel.length ? '<button class="b b-l" onclick="limpiarComboReclamo()">Limpiar selección</button>' : ''}<span class="page-sub">Las combinadas también salen en el Excel de tensión.</span></div>`;
  return html + '</div>';
}

// Datos del reclamo que usa el diagnóstico: si es MT y la subestación y cargas de la inspección
export function contextoDiagnostico(a) {
  const rec = a?.id ? state.records.find(x => x.id === a.id) : null;
  const exp = rec ? state.reclamos?.[rec.reclamo?.id || claveExpediente(rec.caso)] : null;
  const insp = normalizarInspeccion(exp?.inspeccion);
  return { enMT: /_mt$/.test(a?.params?.red || 'urbano_mt'), subestacion: insp.subestacion || {}, cargas: insp.cargas || {} };
}

// Diagnóstico: contexto en amperios, tipo de carga, origen (como indicio), horario y severidad
function bloqueDiagnostico(arm, ctx) {
  const dg = diagnosticarArmonicos(arm, ctx);
  if (!dg) return '';
  const filas = [...dg.severidad.tension.map(x => ({ ...x, tipo: 'Tensión' })), ...dg.severidad.corriente.map(x => ({ ...x, tipo: 'Corriente' }))];
  const tabla = filas.length ? `<div class="tabla-wrap"><table class="tabla-est"><thead><tr><th>Orden</th><th>Tipo</th><th>Límite</th><th>P95 (fase)</th><th>Veces el límite</th><th>% del tiempo fuera</th></tr></thead><tbody>
    ${filas.map(x => `<tr><td>H${x.n}</td><td>${x.tipo}</td><td>${fmt(x.limite, 2)} ${x.unidad || '%'}</td><td>${fmt(x.p95, 2)} ${x.unidad || '%'} (F${x.fase})</td><td><b>${fmt(x.veces, 2)}×</b></td><td>${fmt(x.pctTiempo, 1)} %</td></tr>`).join('')}</tbody></table></div>` : '';
  const sinInsp = !ctx.subestacion?.tipo ? '<div class="page-sub">Con la conexión del transformador de la inspección del reclamo, el diagnóstico también revisa los armónicos triplen.</div>' : '';
  return `<div class="bloque diagnostico"><div class="bloque-head"><div class="bloque-titulo">Diagnóstico</div><span class="tg gris">Indicios para el informe</span></div>
    ${dg.parrafos.map(t => `<p class="diag-p">${esc(t)}</p>`).join('') || '<div class="page-sub">Sin hallazgos que comentar.</div>'}
    ${tabla ? `<div class="insp-sub" style="margin-top:8px">Severidad de lo que no cumple</div>${tabla}` : ''}${sinInsp}</div>`;
}

function seccionArmonicos(a, c) {
  const arm = c.arm;
  if (!a.armonicos) return aviso('Sube el TXT de armónicos (el de 10 minutos, 197 columnas) para evaluar los armónicos según SIGET 38-E-2015.', 'azul');
  if (!arm?.n) return aviso('No se pudo leer el TXT de armónicos: ninguna fila trae las 194 columnas que usa la macro.');
  const fases = arm.fases;
  let html = `<div class="graf-periodo">${esc(arm.inicio)} al ${esc(arm.fin)} · ${arm.n} intervalos de ${arm.intervalo || '?'} minutos · cumple si está fuera de límite ${PERC_MAX} % del tiempo o menos (Arts. 45 y 51)</div>`;
  if (arm.intervalo && arm.intervalo !== 10) html += aviso(`Los registros vienen cada ${arm.intervalo} minutos y la norma evalúa los armónicos en intervalos de 10 minutos. Revisa que sea el TXT de armónicos correcto o cómo quedó configurado el equipo.`);
  if (arm.regimenCorriente === 'A') html += aviso(`En todo el periodo la potencia fue menor a ${P_UMBRAL} kW: la corriente se evalúa en amperios (Tabla 5) y el DATI no aplica (Art. 49a).`, 'azul');
  if (arm.incompletas) html += aviso(`${arm.incompletas} ${arm.incompletas === 1 ? 'fila no trae' : 'filas no traen'} las 194 columnas y no se ${arm.incompletas === 1 ? 'toma' : 'toman'} en cuenta.`);
  html += '<div class="veredictos">' + fases.map(p => `<div class="veredicto"><span class="graf-fase"><i style="background:${COLOR_FASE[p]}"></i>Fase ${p}</span>
    <div><span class="tg ${arm.cumpleTension[p] ? 'verde' : 'rojo'}">Tensión: ${arm.cumpleTension[p] ? 'CUMPLE' : 'NO CUMPLE'}</span>
    <span class="tg ${arm.cumpleCorriente[p] ? 'verde' : 'rojo'}">Corriente: ${arm.cumpleCorriente[p] ? 'CUMPLE' : 'NO CUMPLE'}</span></div></div>`).join('') + '</div>';
  html += bloqueDiagnostico(arm, contextoDiagnostico(a));
  const cats = ARMONICAS.map(n => 'H' + n);
  html += `<div class="bloque">${graficaBarras({ titulo: 'Espectro de tensión · TDI percentil 95 vs. Tabla 4', unidad: '%', categorias: cats, limite: arm.espectro.map(e => e.limTDI), series: fases.map(p => ({ nombre: `F${p}`, color: COLOR_FASE[p], v: arm.espectro.map(e => e.tdi[p]) })) })}</div>`;
  html += arm.regimenCorriente === 'A'
    ? `<div class="bloque">${graficaBarras({ titulo: `Espectro de corriente · Ii percentil 95 (A) vs. Tabla 5 (P < ${P_UMBRAL} kW)`, unidad: 'A', categorias: cats, limite: arm.espectro.map(e => e.limIiA), series: fases.map(p => ({ nombre: `F${p}`, color: COLOR_FASE[p], v: arm.espectro.map(e => e.daiiA[p]) })) })}</div>`
    : `<div class="bloque">${graficaBarras({ titulo: 'Espectro de corriente · DAII percentil 95 vs. Tabla 5', unidad: '%', categorias: cats, limite: arm.espectro.map(e => e.limDAII), series: fases.map(p => ({ nombre: `F${p}`, color: COLOR_FASE[p], v: arm.espectro.map(e => e.daii[p]) })) })}</div>`;
  html += `<div class="bloque">${graficaLinea({ id: 'vdat', ventana: a.zoom || null, titulo: 'VDAT en el tiempo', unidad: '%', t: arm.t, fechas: arm.fechas, desdeCero: true, series: fases.map(p => ({ nombre: `VDAT F${p}`, color: COLOR_FASE[p], v: arm.VDAT[p] })), lineas: [{ valor: VDAT_LIM, nombre: 'Límite SIGET 8 %' }] })}</div>`;
  html += `<div class="bloque">${graficaLinea({ id: 'dati', ventana: a.zoom || null, titulo: 'DATI en el tiempo', unidad: '%', t: arm.t, fechas: arm.fechas, desdeCero: true, series: fases.map(p => ({ nombre: `DATI F${p}`, color: COLOR_FASE[p], v: arm.DATI[p] })), lineas: [{ valor: DATI_LIM, nombre: 'Límite SIGET 20 %' }] })}</div>`;
  html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Armónicos de tensión · Tabla 4 (Art. 45)</div></div>${tablaArmonicos(arm.tension, fases, arm.nf)}
    <div class="page-sub">Percentil 95 (IEC 61000-4-7) y % del tiempo fuera del límite. TDI = Un/U1 × 100.</div></div>`;
  html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Armónicos de corriente · Tabla 5 (Arts. 49-51)</div></div>${tablaArmonicos(arm.corriente, fases, arm.nf)}
    <div class="page-sub">DAII = In/I1 × 100. Cada intervalo se evalúa en % si P ≥ ${P_UMBRAL} kW y en amperios si es menor: el percentil 95 en % sale de los intervalos con carga y el de amperios de los que no la tienen.</div></div>`;
  return html;
}

export function renderAnalisisReclamo() {
  const a = state.analisisReclamo;
  const r = state.records.find(x => x.id === a.id) || {};
  let html = '<div class="modal-overlay" onclick="if (event.target === this) cerrarAnalisisReclamo()"><div class="modal hoja modal-ancha graf-modal">';
  const g = a.parcial ? r.analisisParcial : r.analisisReclamo;
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(r.caso)}${a.parcial ? ' <span class="tg ambar">Parcial</span>' : ''}</div><div class="page-sub">${esc(r.lugar)}${g ? ` · guardado el ${fmtDate(g.fecha)}${g.por ? ' por ' + esc(g.por) : ''}` : ''}</div></div><button class="modal-cerrar" onclick="cerrarAnalisisReclamo()" title="Cerrar">✕</button></div>`;
  if (a.parcial) {
    const per = periodoParcial(calculoReclamo(a));
    html += `<div class="aviso aviso-amarillo aviso-parcial"><i class="ic ic-alerta"></i><div><b>Análisis parcial${per ? `: datos del ${esc(per.desde)} al ${esc(per.hasta)}` : ''}.</b> ${r.retirado ? 'Se hizo antes del retiro.' : 'El equipo sigue en campo: sube el TXT de la descarga que hiciste.'} Es un resultado preliminar: no decide el FT ni cuenta para los plazos; al retirar, el análisis final lo reemplaza. El borrador sale como informe preliminar.</div></div>`;
  }
  if (a.cargando) return html + '<div class="graf-vacio">Cargando los archivos guardados…</div></div></div>';
  return html + bloqueFechasContratista(a, r) + cuerpoAnalisis(a, { guardar: true }) + '</div></div>';
}

// Fecha ISO (AAAA-MM-DD) de un registro del TXT
export const isoDeRegistro = texto => { const m = minutosDeFecha(texto); return m ? new Date(m * 60000).toISOString().slice(0, 10) : ''; };
// Fechas reales de una medición que instaló el contratista: las del primer y último registro (se pueden cambiar)
export function fechasContratista(a) {
  const per = periodoParcial(calculoReclamo(a));
  return { inst: a.fechasTXT?.inst || (per ? isoDeRegistro(per.desde) : ''), retiro: a.fechasTXT?.retiro || (per ? isoDeRegistro(per.hasta) : '') };
}
function bloqueFechasContratista(a, r) {
  if (a.parcial || !instaladaPorContratista(r)) return '';
  const f = fechasContratista(a);
  return `<div class="aviso aviso-azul"><i class="ic ic-info"></i><div><b>Instaló Campos y Servicios.</b> Las fechas reales salen del primer y último registro del TXT; revísalas. Al guardar, la medición queda retirada y el equipo vuelve a Plantel Central.
    <div class="form-analisis" style="margin-top:8px">
      <div class="field"><label>Instalación</label><input type="date" id="ar-fecha-inst" value="${esc(f.inst)}" onchange="setFechaContratista('inst', this.value)"></div>
      <div class="field"><label>Retiro</label><input type="date" id="ar-fecha-retiro" value="${esc(f.retiro)}" onchange="setFechaContratista('retiro', this.value)"></div></div></div></div>`;
}

// Pestaña Graficar: lo mismo, rápido y sin guardar (para revisar una medición en campo)
export function renderGraficar() {
  const a = state.graficar;
  let html = '<div class="content">';
  html += heroSeccion({
    eyebrow: 'Herramientas', titulo: 'Graficar',
    sub: 'Sube el TXT de la medición y revisa al instante los valores, las gráficas y si queda dentro (DT) o fuera de tolerancia (FT). No se guarda nada.',
    acciones: a.tension || a.armonicos ? '<button class="hero-btn blanco" onclick="limpiarGraficar()">Empezar de nuevo</button>' : '',
  });
  return html + `<div class="graf-modal graf-pagina">${cuerpoAnalisis(a, { guardar: false })}</div></div>`;
}

// Medición de BT con multiplicador de proyección: la app pregunta antes de corregir la cargabilidad
function preguntaCarga(a, c) {
  const q = c.preguntaCarga; if (!q) return '';
  const kva = Number(a.params.kva) || 0; const max = c.t?.carga?.max;
  const veces = kva && max ? max / kva : 0;
  return `<div class="aviso aviso-amarillo carga-pregunta"><i class="ic ic-alerta"></i><div>
    <b>¿Se midió en BT con multiplicador de tensión?</b> La tensión viene en nivel de MT (cerca de ${fmt(q.nominal)} V) y el TXT trae STOTAL. Si se midió en BT y el equipo se programó con un multiplicador para proyectar a MT, la STOTAL sale multiplicada por ese mismo factor y la cargabilidad queda muy alta. Escribe el multiplicador con que se programó.${veces > 1.5 ? ` Ahora la carga máxima es ${fmt(max, 1)} kVA, ${fmt(veces, 1)} veces el trafo de ${fmt(kva)} kVA.` : ''}
    <div class="carga-pregunta-fila"><label>Multiplicador <input id="ar-carga-factor" value="${esc(q.sugerido)}" placeholder="Ej. 13200/240 o 7240/240"></label>
      <button class="b b-p b-chico" onclick="confirmarCargaReclamo(document.getElementById('ar-carga-factor').value)">Sí, corregir la cargabilidad</button>
      <button class="b b-g b-chico" onclick="confirmarCargaReclamo(null)">No, es MT real</button></div></div></div>`;
}
function notaCarga(a, d) {
  const rev = factorMultiplicador(a.params.revertirV);
  return `<div class="aviso aviso-azul carga-nota"><i class="ic ic-info"></i><div>STOTAL dividida entre ${fmt(d.cargaCorregida, Number.isInteger(Math.round(d.cargaCorregida * 100) / 100) ? 0 : 2)} (${esc(rev ? a.params.revertirV : a.params.cargaFactor)}): ${rev ? 'el multiplicador de tensión está revertido' : 'medición en BT con multiplicador de proyección'}.${rev ? '' : ' <button class="b b-g b-chico" onclick="quitarCargaReclamo()">Quitar la corrección</button>'}</div></div>`;
}

// Secciones que se abren y cierran (se recuerda cuáles están abiertas mientras dura el análisis)
function seccion(a, clave, titulo, resumen, contenido, abiertaPorDefecto) {
  // La primera vez queda como viene por defecto y desde ahí se recuerda (así no se cierra sola mientras escribes)
  a.secciones ??= {};
  a.secciones[clave] ??= !!abiertaPorDefecto;
  const abierta = a.secciones[clave];
  return `<details class="an-seccion" data-sec="${clave}" ${abierta ? 'open' : ''} ontoggle="toggleSeccionReclamo(${jsArg(clave)}, this.open)"><summary><b>${titulo}</b><span>${resumen}</span></summary><div class="an-seccion-cuerpo">${contenido}</div></details>`;
}

// Arriba, siempre visible: el DT/FT que cuenta (el del primario si la medición se valida en el primario)
function resultadoFijo(c) {
  const r = c.resumenCuenta;
  if (!r) return '';
  const err = r.validos === 0; const ft = r.estado === 'FUERA DE TOLERANCIA';
  const pr = c.primario;
  const donde = c.cuentaPrimario ? `Evaluado en el primario · ${fmt(pr.nomP)} V ±${Math.round(pr.tolP * 100)} %` : 'Evaluado en la medición';
  const otro = c.cuentaPrimario && c.t?.resumen ? `Secundario: ${c.t.resumen.febNoPer > UMBRAL_FT ? 'FT' : 'DT'} ${fmt(c.t.resumen.febNoPer * 100, 2)} %` : pr?.r ? `Primario: ${pr.r.febNoPer > UMBRAL_FT ? 'FT' : 'DT'} ${fmt(pr.r.febNoPer * 100, 2)} %` : '';
  return `<div class="an-fijo ${err ? 'error' : ft ? 'ft' : 'dt'}"><div><b>${err ? 'Revisar' : ft ? 'FT' : 'DT'}</b> FebNoPer ${fmt(r.febNoPer * 100, 2)} %<small>${esc(donde)}</small></div>${otro ? `<span>${esc(otro)}</span>` : ''}</div>`;
}

const PESTANAS = [['resumen', 'Resumen'], ['tension', 'Tensión'], ['corriente', 'Corriente y carga'], ['pst', 'PST'], ['armonicos', 'Armónicos'], ['mas', 'Más']];

function cuerpoAnalisis(a, { guardar }) {
  let html = '';
  if (a.error) html += aviso(`No se pudieron cargar los archivos guardados: ${esc(a.error)}`);
  const c = calculoReclamo(a); const p = a.params;
  const hay = !!(a.tension || a.armonicos);
  html += resultadoFijo(c);
  // 1. Archivos y recorte
  const nombres = [a.tension?.nombre, a.armonicos?.nombre].filter(Boolean).join(' · ');
  html += seccion(a, 'archivos', 'Archivos', hay ? `${esc(nombres)} · ${c.recortada ? 'recortada' : 'completa'}` : 'Sube los TXT', bloqueArchivos(a, c) + bloqueRecorte(a, c), !hay);
  // 2. Datos de la medición y del trafo
  const red = TIPOS_RED[p.red]?.label || '';
  html += seccion(a, 'datos', 'Datos de la medición', [['', 'Monofásico', 'Bifásico', 'Trifásico'][p.fases], p.nominal ? `${fmt(Number(p.nominal))} V` : 'sin nominal', red].filter(Boolean).join(' · '), datosMedicion(p), hay && !p.nominal);
  html += seccion(a, 'trafo', 'Trafo', [p.kva ? `${p.kva} kVA` : '', p.vll ? `${p.vll} V` : '', p.relV ? `TP ${p.relV}` : '', p.relI ? `TC ${p.relI}` : ''].filter(Boolean).join(' · ') || 'Opcional: kVA, voltaje L-L, TP y TC', datosTrafo(p), false);
  // 3. Conversión de tensión (opcional)
  const conv = [p.revertirV ? `revertido ${p.revertirV}` : '', c.primario ? `primario ${p.primarioV}${c.cuentaPrimario ? ' (cuenta)' : ''}` : ''].filter(Boolean).join(' · ') || 'Opcional: revertir multiplicador o proyectar al primario';
  html += seccion(a, 'conversion', 'Conversión de tensión', esc(conv), revertirMultiplicador(p) + configPrimario(p, c), false);
  html += preguntaCarga(a, c);
  if (hay) {
    const vista = PESTANAS.some(([k]) => k === a.vista) ? a.vista : 'resumen';
    html += `<div class="an-pestanas" role="tablist">${PESTANAS.map(([k, l]) => `<button role="tab" class="${vista === k ? 'active' : ''}" onclick="setVistaReclamo(${jsArg(k)})">${l}</button>`).join('')}</div>`;
    html += '<div class="graf-tooltip" id="graf-tooltip" hidden></div>';
    html += { resumen: tabResumen, tension: tabTension, corriente: tabCorriente, pst: tabPST, armonicos: seccionArmonicos, mas: tabMas }[vista](a, c);
    html += `<div class="barra-acciones analisis-acciones">
      ${guardar ? `<button class="b b-p" onclick="guardarAnalisisReclamo()" ${a.guardando ? 'disabled' : ''}><i class="ic ic-check"></i> ${a.guardando ? 'Guardando…' : a.parcial ? 'Guardar parcial en el reclamo' : instaladaPorContratista(state.records.find(x => x.id === a.id)) ? 'Guardar y marcar retirada' : 'Guardar en el reclamo'}</button>` : ''}
      ${c.d ? '<button class="b b-g" onclick="exportarTensionReclamo()"><i class="ic ic-excel"></i> Excel de tensión</button>' : ''}
      ${c.arm?.n ? '<button class="b b-g" onclick="exportarArmonicosReclamo()"><i class="ic ic-excel"></i> Excel de armónicos</button>' : ''}
      ${guardar ? `<button class="b b-g" onclick="exportarBorradorInforme()"><i class="ic ic-archivo"></i> ${a.parcial ? 'Informe preliminar (Word)' : 'Borrador de informe (Word)'}</button>` : ''}</div>`;
  }
  return html;
}
