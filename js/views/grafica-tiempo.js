// Gráfica de tiempo de toda la app ("todo en un tiempo", elegida por el equipo): una o varias variables apiladas con el
// mismo eje de tiempo y un solo cursor. Nunca dos escalas en una misma gráfica: cada unidad tiene su panel.
// Con cortes, la tensión baja hasta 0 en una franja aparte de abajo (escala partida), sin aplastar la curva.
// SVG propio, sin librerías; los textos, puntos y marcas van en HTML para que no se deformen al estirarse.
import { duracion, momento, pasoDe } from '../domain/cortes.js';
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const W = 1000; const H = 240;
const PARTIDA = 0.16; // parte del alto que ocupa la franja de 0 a la escala normal
const CON_ACERCAR = new Set(); // gráficas en las que arrastrar acerca el tramo
export const fmt = (v, dec = 0) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toLocaleString('es-SV', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
const falta = v => v === null || v === undefined;

// Datos de cada gráfica dibujada, para el cursor
const GRAFICAS = new Map();

// Escala "linda" para el eje Y
export function ticks(min, max, cuantos = 4) {
  const paso0 = (max - min) / cuantos || 1; const mag = 10 ** Math.floor(Math.log10(paso0));
  const paso = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= paso0) || paso0;
  const out = [];
  for (let v = Math.floor(min / paso) * paso; v <= max + paso * 0.001; v += paso) out.push(Math.round(v * 1000) / 1000);
  return out;
}
export const decimales = (yMax, yMin) => { const r = yMax - yMin; return r < 2 ? 2 : r < 20 ? 1 : 0; };

// Primer y último registro de la ventana, con uno más a cada lado para que la línea llegue al borde
function limites(t, t0, t1) {
  let a = 0; while (a < t.length && t[a] < t0) a++;
  let b = t.length - 1; while (b >= 0 && t[b] > t1) b--;
  return { a, b, ga: Math.max(0, a - 1), gb: Math.min(t.length - 1, b + 1) };
}

// Marcas del eje de tiempo según lo que se ve: { m, texto (html), linea, otra (se esconde en el celular) }
function marcasTiempo(inicio, t0, t1, soloHora) {
  const largo = t1 - t0; const m0 = momento(inicio, t0); const base = m0.inicioDia; const out = [];
  if (largo > 2.2 * 1440) {
    const dias = Math.ceil((t1 - base) / 1440); const cada = Math.max(1, Math.ceil(dias / 10)); const visibles = Math.ceil(dias / cada);
    for (let k = 0; k < dias; k++) {
      const ini = base + k * 1440; const visto = Math.min(t1, ini + 1440) - Math.max(t0, ini);
      const [dia, num] = momento(inicio, ini).etiqueta.split(' ');
      out.push({ linea: ini > t0 ? ini : null, m: ini + 720, texto: k % cada || visto < 860 ? '' : `<em>${dia} </em>${num}`, otra: visibles > 8 && (k / cada) % 2 === 1 });
    }
    return out;
  }
  const paso = [15, 30, 60, 120, 240, 360].find(p => largo / p <= 7.5) || 360;
  for (let m = base; m <= t1; m += paso) {
    if (m < t0) continue;
    const x = momento(inicio, m);
    out.push({ linea: m > t0 && x.delDia === 0 ? m : null, suave: m > t0 ? m : null, m, texto: x.delDia === 0 && !soloHora ? `<b>${x.etiqueta}</b>` : x.hora });
  }
  return out;
}

// Un panel (una variable): { id, titulo, unidad, nota, series, banda, lineas, desdeCero, piso, conCortes, marcaFuera, minimo, alto, t, fechas }
//   series: [{ nombre, color, v, min?, max?, fila?, area?, aparte? }]  (con min y max se sombrea del mínimo al máximo)
//   lineas: [{ valor, nombre, tipo: limite|trafo|alerta }] · banda: { inf, sup, nominal, tol }
//   piso: lo que queda debajo es un corte: baja a la franja de 0 (conCortes) o se deja en blanco
function escalaDe(p, t, a, b) {
  const { series, banda, lineas = [], piso = null } = p;
  let lo = Infinity; let hi = -Infinity; let hayCorte = false;
  const ver = v => { if (falta(v)) return; if (piso !== null && v < piso) { hayCorte = true; return; } if (v < lo) lo = v; if (v > hi) hi = v; };
  series.forEach(s => { for (let i = a; i <= b; i++) { ver(s.v[i]); if (s.min) ver(s.min[i]); if (s.max) ver(s.max[i]); } });
  if (lo > hi) { if (!banda) return null; lo = banda.inf; hi = banda.sup; }
  lineas.forEach(l => { lo = Math.min(lo, l.valor); hi = Math.max(hi, l.valor); });
  if (banda) { lo = Math.min(lo, banda.inf); hi = Math.max(hi, banda.sup); }
  if (p.desdeCero) lo = Math.min(0, lo);
  const aire = (hi - lo) * 0.07 || 1; if (!p.desdeCero) lo -= aire; hi += aire * 0.6;
  let ys = ticks(lo, hi, p.divisiones || 4);
  if (p.desdeCero) { lo = Math.min(lo, ys[0]); hi = Math.max(hi, ys[ys.length - 1]); }
  ys = ys.filter(v => v >= lo && v <= hi);
  const partida = p.conCortes && hayCorte && lo > 0;
  const alto = partida ? H * (1 - PARTIDA) : H;
  const Y = v => (partida && v < lo ? alto + ((lo - v) / lo) * (H - alto) : ((hi - v) / (hi - lo)) * alto);
  return { lo, hi, ys, Y, partida, hayCorte, dec: p.dec ?? decimales(hi, lo), pct: v => (Y(v) / H) * 100 };
}

function dibujarPanel(p, g, pie) {
  const t = p.t || g.t; const { a, b, ga, gb } = limites(t, g.t0, g.t1); if (b < a) return '';
  const e = escalaDe(p, t, a, b); if (!e) return '';
  const { Y, pct, dec } = e; const X = x => ((x - g.t0) / (g.t1 - g.t0 || 1)) * W; const px = x => (X(x) / W) * 100;
  const piso = p.piso ?? null; const paso = g.paso || 1;
  // Un registro en corte se dibuja solo si se pidieron los cortes y la escala llega a 0
  const visible = v => !falta(v) && (piso === null || v >= piso || e.partida || e.lo <= 0);
  const salto = i => i > 0 && t[i] - t[i - 1] > paso * 1.5 && !g.sinSaltos;
  const camino = arr => {
    let s = ''; let abierto = false;
    for (let i = ga; i <= gb; i++) {
      if (!visible(arr[i])) { abierto = false; continue; }
      if (p.escalon) { const x0 = X(t[i] - paso / 2).toFixed(1); const x1 = X(t[i] + paso / 2).toFixed(1); const y = Y(arr[i]).toFixed(1); s += `${abierto && !salto(i) ? 'L' : 'M'}${x0},${y}L${x1},${y}`; } else s += `${abierto && !salto(i) ? 'L' : 'M'}${X(t[i]).toFixed(1)},${Y(arr[i]).toFixed(1)}`;
      abierto = true;
    }
    return s;
  };
  // Del mínimo al máximo de cada registro
  const sombra = s => {
    let out = ''; let arriba = []; let abajo = [];
    const cerrar = () => { if (arriba.length > 1) out += `M${arriba.join('L')}L${abajo.reverse().join('L')}Z`; arriba = []; abajo = []; };
    for (let i = ga; i <= gb; i++) {
      if (!visible(s.v[i]) || salto(i)) cerrar();
      if (!visible(s.v[i])) continue;
      const mn = falta(s.min[i]) ? s.v[i] : visible(s.min[i]) ? s.min[i] : Math.max(piso ?? 0, e.lo); const mx = falta(s.max[i]) ? s.v[i] : s.max[i]; 
      // En escalones, la sombra también (cada registro ocupa su intervalo)
      (p.escalon ? [t[i] - paso / 2, t[i] + paso / 2] : [t[i]]).forEach(m => { const x = X(m).toFixed(1); arriba.push(`${x},${Y(mx).toFixed(1)}`); abajo.push(`${x},${Y(mn).toFixed(1)}`); });
    }
    cerrar(); return out;
  };
  const clip = `clip-${g.id}-${p.id}`;
  let svg = `<svg class="graf-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(p.titulo)}"><defs><clipPath id="${clip}"><rect x="0" y="0" width="${W}" height="${H}"/></clipPath></defs>`;
  if (p.banda) svg += `<rect class="graf-banda" x="0" width="${W}" y="${Y(p.banda.sup)}" height="${Y(p.banda.inf) - Y(p.banda.sup)}"/>`;
  e.ys.forEach(v => { svg += `<line class="graf-grid" x1="0" x2="${W}" y1="${Y(v)}" y2="${Y(v)}"/>`; });
  g.marcas.forEach(m => { if (m.linea !== null && m.linea !== undefined) svg += `<line class="graf-dia" x1="${X(m.linea)}" x2="${X(m.linea)}" y1="0" y2="${H}"/>`; else if (m.suave) svg += `<line class="graf-grid" x1="${X(m.suave)}" x2="${X(m.suave)}" y1="0" y2="${H}"/>`; });
  if (e.partida) svg += `<rect class="graf-franja0" x="0" width="${W}" y="${H * (1 - PARTIDA)}" height="${H * PARTIDA}"/><line class="graf-cero" x1="0" x2="${W}" y1="${H}" y2="${H}"/>`;
  svg += `<g clip-path="url(#${clip})">`;
  p.series.filter(s => s.min && s.max).forEach(s => { svg += `<path class="graf-sombra" d="${sombra(s)}" fill="${s.color}"/>`; });
  p.series.filter(s => s.area).forEach(s => { const d = camino(s.v); const y0 = Y(Math.max(0, e.lo)); svg += d.split('M').filter(Boolean).map(q => { const ps = q.split('L'); return `<path class="graf-sombra" d="M${q}L${ps[ps.length - 1].split(',')[0]},${y0}L${ps[0].split(',')[0]},${y0}Z" fill="${s.color}"/>`; }).join(''); });
  if (p.banda) svg += `<line class="graf-limite" x1="0" x2="${W}" y1="${Y(p.banda.sup)}" y2="${Y(p.banda.sup)}"/><line class="graf-limite" x1="0" x2="${W}" y1="${Y(p.banda.inf)}" y2="${Y(p.banda.inf)}"/>`;
  (p.lineas || []).forEach(l => { svg += `<line class="graf-limite ${l.tipo || ''}" x1="0" x2="${W}" y1="${Y(l.valor)}" y2="${Y(l.valor)}"/>`; });
  svg += p.series.map(s => `<path class="graf-linea" d="${camino(s.v)}" stroke="${s.color}"/>`).join('') + '</g></svg>';
  // Textos y marcas encima
  let html = e.ys.filter(v => !e.partida || v > e.lo).map(v => `<span class="graf-y" style="top:${pct(v)}%">${fmt(v, dec)}</span>`).join('');
  if (e.partida) html += `<span class="graf-y" style="top:100%">0</span><i class="graf-quiebre" style="top:${(1 - PARTIDA) * 100}%"></i>`;
  (p.lineas || []).forEach(l => { html += `<span class="graf-banda-l ${l.tipo || ''}" style="top:${pct(l.valor)}%">${esc(l.nombre)}</span>`; });
  if (p.banda && !p.sinPct) html += [[p.banda.sup, '+'], [p.banda.inf, '−']].map(([v, s]) => `<span class="graf-banda-l" style="top:${pct(v)}%">${s}${Math.round(p.banda.tol * 100)} %</span>`).join('');
  // Cortes: la franja gris del tramo y cuánto duró; en los huecos, un punto donde llegó la mínima
  const cortes = g.eventos.filter(x => x.tipo !== 'hueco' && x.hasta + paso / 2 >= g.t0 && x.desde - paso / 2 <= g.t1);
  let ultimo = -100;
  cortes.forEach(x => {
    const x0 = Math.max(0, px(x.desde - paso / 2)); const x1 = Math.min(100, px(x.hasta + paso / 2));
    html += `<i class="graf-corte ${x.tipo}" style="left:${x0}%;width:${x1 - x0}%"></i>`;
    if (p.nombraCortes && x0 - ultimo > 17) { html += `<span class="graf-corte-l ${x0 > 72 ? 'izq' : ''}" style="${x0 > 72 ? `right:${100 - x0}%` : `left:${x1}%`}"><em>${x.tipo === 'registro' ? 'sin registros' : x.tipo === 'fase' ? `fase ${x.fases.join(' y ')}` : 'corte'}, </em>${duracion(x.minutos)}</span>`; ultimo = x0; }
  });
  if (p.nombraCortes && e.partida) g.eventos.filter(x => x.tipo === 'hueco' && x.desde >= g.t0 && x.desde <= g.t1).forEach(x => { html += `<i class="graf-punto hueco" style="left:${px(x.desde)}%;top:${pct(Math.max(0, x.minima))}%"></i>`; });
  // Momentos fuera de tolerancia, como tira roja al pie
  if (p.marcaFuera) {
    const est = p.marcaFuera; let i = a;
    while (i <= b) { if (est[i] !== 'f') { i++; continue; } let k = i; while (k < b && est[k + 1] === 'f') k++; const x0 = Math.max(0, px(t[i] - paso / 2)); html += `<i class="graf-fuera" style="left:${x0}%;width:${Math.min(100, px(t[k] + paso / 2)) - x0}%"></i>`; i = k + 1; }
  }
  // El registro válido más bajo (o más alto) de lo que se ve
  if (p.minimo) {
    let mejor = null;
    p.series.filter(s => !s.fondo).forEach(s => { for (let i = a; i <= b; i++) if (!falta(s.v[i]) && (piso === null || s.v[i] >= piso) && p.marcaFuera?.[i] !== 'x' && (!mejor || p.minimo.lejos(s.v[i]) > p.minimo.lejos(mejor.v))) mejor = { v: s.v[i], i, color: s.color }; });
    if (mejor) { const x = px(t[mejor.i]); html += `<i class="graf-punto" style="left:${x}%;top:${pct(mejor.v)}%;background:${mejor.color}"></i><span class="graf-punto-l ${x > 80 ? 'izq' : ''}" style="${x > 80 ? `right:${100 - x}%` : `left:${x}%`};top:${pct(mejor.v)}%">${fmt(mejor.v, p.decValor ?? 1)} ${esc(p.unidad)}</span>`; }
  }
  const rotulos = g.marcas.filter(m => m.texto && px(m.m) >= 0 && px(m.m) <= 100);
  if (rotulos.length > 2 && px(rotulos[1].m) - px(rotulos[0].m) < 15 && px(rotulos[0].m) < 3) rotulos.shift(); // se encimaría con el siguiente
  const junto = m => m === rotulos[1] && px(rotulos[0].m) < 3 && px(m.m) - px(rotulos[0].m) < 22; // en el celular el día del inicio ocupa ese lugar
  const xs = pie ? `<div class="graf-xs">${rotulos.map(m => `<span class="graf-x ${m.otra || junto(m) ? 'otra' : ''} ${px(m.m) < 3 ? 'ini' : px(m.m) > 97 ? 'fin' : ''}" style="left:${px(m.m)}%">${m.texto}</span>`).join('')}</div>` : '';
  p.escala = e;
  return `<div class="graf-bloque"><div class="graf-titulo"><b>${esc(p.titulo)}</b><span>${esc(p.unidad)}</span>${p.nota ? `<span class="graf-nota">${p.nota}</span>` : ''}</div>
    <div class="graf-area ${pie ? 'con-pie' : ''}" data-graf="${esc(p.id)}" style="--alto:${p.alto || 1}">${svg}<div class="graf-ejes">${html}</div>${xs}</div></div>`;
}

const itemLeyenda = (clase, color, texto) => `<span><i class="${clase}" ${color ? `style="background:${color}"` : ''}></i>${texto}</span>`;

// paneles apilados. ventana: { desde, hasta } en minutos; eventos: los de eventosTension; acercar: arrastrar acerca el
// tramo; navegador: tira de abajo con toda la medición para moverse
export function graficaTiempo({ id, t, fechas, inicio = fechas?.[0], paneles, ventana = null, eventos = [], acercar = false, navegador = null, leyenda = true, soloHora = false, sinSaltos = false, clase = '' }) {
  if (!t?.length) return '';
  const fin = t[t.length - 1] || 1;
  const g = { id, t, inicio, eventos, paso: pasoDe(t), t0: ventana ? ventana.desde : t[0], t1: ventana ? ventana.hasta : fin, tIni: t[0], tFin: fin, sinSaltos };
  g.marcas = marcasTiempo(inicio, g.t0, g.t1, soloHora);
  const lista = paneles.filter(Boolean);
  const html = lista.map((p, i) => dibujarPanel(p, g, i === lista.length - 1)).join('');
  if (!html) return '';
  g.paneles = lista; g.soloHora = soloHora; GRAFICAS.set(id, g);
  if (acercar) CON_ACERCAR.add(id); else CON_ACERCAR.delete(id);
  let ley = '';
  if (leyenda) {
    const vistas = new Set();
    lista.forEach(p => p.series.forEach(s => { const k = s.leyenda || s.nombre; if (vistas.has(s.color + k) || s.leyenda === false) return; vistas.add(s.color + k); ley += itemLeyenda('', s.color, esc(k)); }));
    const sombra = lista.some(p => p.series.some(s => s.min && s.max)); const banda = lista.find(p => p.banda)?.banda;
    if (sombra) ley += itemLeyenda('graf-l-caja', '', esc(lista.find(p => p.textoSombra)?.textoSombra || 'del mínimo al máximo'));
    if (lista.some(p => p.marcaFuera?.includes('f'))) ley += itemLeyenda('graf-l-fuera', '', 'fuera de tolerancia');
    if (banda) ley += itemLeyenda('graf-l-lim', '', `±${Math.round(banda.tol * 100)} %, ${fmt(banda.inf, banda.nominal < 1000 ? 1 : 0)} a ${fmt(banda.sup, banda.nominal < 1000 ? 1 : 0)} V`);
    if (eventos.some(x => x.tipo !== 'hueco' && x.hasta >= g.t0 && x.desde <= g.t1)) ley += itemLeyenda('graf-l-corte', '', 'corte');
    ley = `<div class="graf-leyenda">${ley}</div>`;
  }
  const nav = navegador ? navegadorDe(g, navegador) : '';
  return `<div class="graf-tiempo ${clase}" data-gt="${esc(id)}">${ley}<div class="graf-cuerpo" onpointerdown="grafAbajo(event)" onpointermove="grafMover(event)" onpointerup="grafArriba(event)" onpointercancel="grafSalir(event)" onpointerleave="grafSalir(event)">${html}<i class="graf-cursor" hidden></i><i class="graf-seleccion" hidden></i><div class="graf-tooltip" hidden></div></div>${nav}</div>`;
}

// Una sola variable, para las pantallas que solo muestran la tensión (estudio, remedición, simulación de TAP)
export function graficaLinea({ id, titulo, unidad, t, fechas, series, lineas = [], banda = null, desdeCero = false, ventana = null, piso = null, acercar = false, conCortes = false }) {
  return graficaTiempo({ id, t, fechas, ventana, acercar, paneles: [{ id, titulo, unidad, series, lineas, banda, desdeCero, piso, conCortes, alto: 1.1 }] });
}

// ── Tira con toda la medición: se arrastra para moverse o por los bordes para abrir y cerrar el tramo ──
function navegadorDe(g, v) {
  const n = g.t.length; const ok = v.filter(x => !falta(x) && x > 0); if (n < 8 || !ok.length) return '';
  const ord = [...ok].sort((a, b) => a - b); const lo = ord[Math.floor(ord.length * 0.01)]; const hi = ord[Math.floor(ord.length * 0.99)]; const r = hi - lo || 1; const largo = g.tFin - g.tIni || 1;
  let d = ''; let abierto = false; const cada = Math.max(1, Math.floor(n / 500));
  for (let i = 0; i < n; i += cada) { if (falta(v[i]) || v[i] < lo * 0.7) { abierto = false; continue; } d += `${abierto ? 'L' : 'M'}${(((g.t[i] - g.tIni) / largo) * W).toFixed(1)},${(34 - (Math.min(hi, Math.max(lo, v[i])) - lo) / r * 26).toFixed(1)}`; abierto = true; }
  const x0 = Math.max(0, ((g.t0 - g.tIni) / largo) * 100); const x1 = Math.min(100, ((g.t1 - g.tIni) / largo) * 100);
  return `<div class="graf-nav" onpointerdown="navAbajo(event)" onpointermove="navMover(event)" onpointerup="navArriba(event)" onpointercancel="navArriba(event)" title="Arrastra los bordes para ver un tramo"><svg viewBox="0 0 ${W} 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg><i class="graf-nav-v" style="left:${x0}%;width:${x1 - x0}%"><b></b><b></b></i></div>`;
}
// El tramo empieza y termina en un registro
const acercarA = (g, a, b) => { const r = m => Math.round((m - g.tIni) / (g.paso || 1)) * (g.paso || 1) + g.tIni; window.setZoomReclamo(r(a), Math.max(r(b), r(a) + Math.max(20, g.paso * 2))); };
let nav = null;
const ponerNav = () => { const v = nav.el.querySelector('.graf-nav-v'); v.style.left = `${nav.f0 * 100}%`; v.style.width = `${(nav.f1 - nav.f0) * 100}%`; };
export function navAbajo(ev) {
  const el = ev.currentTarget; const g = GRAFICAS.get(el.closest('[data-gt]').dataset.gt); if (!g) return;
  const r = el.getBoundingClientRect(); const x = (ev.clientX - r.left) / r.width; const largo = g.tFin - g.tIni || 1; const borde = 22 / r.width;
  const f0 = Math.max(0, (g.t0 - g.tIni) / largo); const f1 = Math.min(1, (g.t1 - g.tIni) / largo);
  const modo = Math.abs(x - f0) <= borde && Math.abs(x - f0) <= Math.abs(x - f1) ? 'ini' : Math.abs(x - f1) <= borde ? 'fin' : x > f0 && x < f1 && f1 - f0 < 0.995 ? 'mover' : 'nuevo';
  nav = { el, g, modo, x, r, f0: modo === 'nuevo' ? x : f0, f1: modo === 'nuevo' ? x : f1, a0: f0, a1: f1, minimo: Math.min(1, 20 / largo) };
  try { el.setPointerCapture(ev.pointerId); } catch { /* sin captura */ }
}
export function navMover(ev) {
  if (!nav) return; const x = Math.min(1, Math.max(0, (ev.clientX - nav.r.left) / nav.r.width));
  if (nav.modo === 'ini') nav.f0 = Math.min(x, nav.f1 - nav.minimo);
  else if (nav.modo === 'fin') nav.f1 = Math.max(x, nav.f0 + nav.minimo);
  else if (nav.modo === 'nuevo') { nav.f0 = Math.min(nav.x, x); nav.f1 = Math.max(nav.x, x); } else { const w = nav.a1 - nav.a0; nav.f0 = Math.min(1 - w, Math.max(0, nav.a0 + x - nav.x)); nav.f1 = nav.f0 + w; }
  ponerNav();
}
export function navArriba() {
  const v = nav; nav = null; if (!v) return;
  const largo = v.g.tFin - v.g.tIni || 1; const w = v.f1 - v.f0;
  if ((v.f0 === v.a0 && v.f1 === v.a1) || (v.modo === 'nuevo' && w < 0.01)) return window.redibujarGraficas(); // fue un toque
  if (w > 0.985) return window.restablecerZoomReclamo();
  acercarA(v.g, v.g.tIni + v.f0 * largo, v.g.tIni + v.f1 * largo);
}

// ── Cursor (y con el ratón, arrastrar para acercar un tramo) ──
let arrastre = null;
const cercano = (t, m) => { let a = 0; let b = t.length - 1; while (b - a > 1) { const k = (a + b) >> 1; if (t[k] < m) a = k; else b = k; } return Math.abs(t[a] - m) <= Math.abs(t[b] - m) ? a : b; };
const areaDe = cuerpo => cuerpo.querySelector('.graf-area').getBoundingClientRect();
export function grafAbajo(ev) {
  const cuerpo = ev.currentTarget; const id = cuerpo.closest('[data-gt]').dataset.gt;
  // Con el dedo se recorre la curva; para acercar están los días y la tira de abajo
  if (ev.pointerType === 'touch' || !CON_ACERCAR.has(id)) return grafMover(ev);
  arrastre = { cuerpo, id, x0: ev.clientX };
  try { cuerpo.setPointerCapture(ev.pointerId); } catch { /* sin captura */ }
}
export function grafArriba(ev) {
  const a = arrastre; arrastre = null; if (!a) return;
  a.cuerpo.querySelector('.graf-seleccion').hidden = true;
  const r = areaDe(a.cuerpo); if (Math.abs(ev.clientX - a.x0) < r.width * 0.03) return; // fue un toque, no un arrastre
  const g = GRAFICAS.get(a.id); const fr = x => Math.min(1, Math.max(0, (x - r.left) / r.width));
  const [f0, f1] = [fr(a.x0), fr(ev.clientX)].sort((p, q) => p - q);
  acercarA(g, g.t0 + f0 * (g.t1 - g.t0), g.t0 + f1 * (g.t1 - g.t0));
}
export function grafMover(ev) {
  const cuerpo = ev.currentTarget; const g = GRAFICAS.get(cuerpo.closest('[data-gt]').dataset.gt); if (!g) return;
  const r = areaDe(cuerpo); const c = cuerpo.getBoundingClientRect(); const enX = x => r.left - c.left + x;
  if (arrastre?.cuerpo === cuerpo) {
    const s = cuerpo.querySelector('.graf-seleccion'); const x0 = Math.max(0, Math.min(arrastre.x0, ev.clientX) - r.left); const x1 = Math.min(r.width, Math.max(arrastre.x0, ev.clientX) - r.left);
    s.hidden = x1 - x0 < 3; s.style.left = `${enX(x0)}px`; s.style.width = `${Math.max(0, x1 - x0)}px`;
  }
  const f = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)); const m = g.t0 + f * (g.t1 - g.t0);
  const i = cercano(g.t, m); const x = ((g.t[i] - g.t0) / (g.t1 - g.t0 || 1)) * r.width; if (x < -1 || x > r.width + 1) return;
  const linea = cuerpo.querySelector('.graf-cursor'); linea.hidden = false; linea.style.left = `${enX(x)}px`;
  // Un punto en cada curva
  cuerpo.querySelectorAll('.graf-punto.vivo').forEach(p => p.remove());
  const filas = new Map(); let k = 0;
  g.paneles.forEach(p => {
    const area = cuerpo.querySelector(`[data-graf="${CSS.escape(p.id)}"] .graf-ejes`); const j = p.t ? cercano(p.t, g.t[i]) : i;
    p.series.forEach(s => {
      const v = s.v[j]; const clave = s.fila || `s${k++}`;
      if (!filas.has(clave)) filas.set(clave, { color: s.color, valores: [], nombre: s.filaNombre || s.nombre, extra: '' });
      const q = filas.get(clave); const val = `${fmt(v, p.decValor ?? p.escala?.dec ?? 1)}\u00a0${p.unidad}`;
      // Máximos y mínimos en su propio panel: van en la línea chica de su fase
      if (s.aparte) q.extra += `${q.extra ? ', ' : ''}${s.aparte} ${val}`; else q.valores.push(val);
      if (s.min && s.max && !falta(s.min[j]) && !falta(s.max[j])) q.extra += `${q.extra ? ', ' : ''}${p.unidad === 'A' ? `pico ${fmt(s.max[j], 1)}\u00a0A` : `de ${fmt(s.min[j], p.decValor ?? 1)} a ${fmt(s.max[j], p.decValor ?? 1)} ${p.unidad}`}`;
      if (area && p.escala && !falta(v)) { const y = p.escala.pct(v); if (y >= 0 && y <= 100.5) { const d = document.createElement('i'); d.className = 'graf-punto vivo'; d.style.cssText = `left:${(x / r.width) * 100}%;top:${y}%;background:${s.color}`; area.append(d); } }
    });
  });
  const tip = cuerpo.querySelector('.graf-tooltip'); tip.replaceChildren();
  const mo = momento(g.inicio, g.t[i]); const cab = document.createElement('div'); cab.className = 'graf-tooltip-t'; cab.textContent = g.soloHora ? mo.hora : `${mo.etiqueta.split(' ')[0]} ${mo.fecha} ${mo.hora}`;
  tip.append(cab, ...[...filas.values()].map(q => {
    const div = document.createElement('div'); const sw = document.createElement('i'); sw.style.background = q.color;
    const tx = document.createElement('span'); const b = document.createElement('b'); b.textContent = q.valores.join(', '); tx.append(b, document.createTextNode(` ${q.nombre}`));
    if (q.extra) { const s = document.createElement('small'); s.textContent = q.extra; tx.append(s); }
    div.append(sw, tx); return div;
  }));
  const ev1 = g.eventos.find(e => g.t[i] >= e.desde && g.t[i] <= e.hasta && e.tipo !== 'registro');
  if (ev1) { const d = document.createElement('div'); d.className = 'graf-tooltip-e'; d.textContent = ev1.tipo === 'hueco' ? `Hueco, bajó a ${fmt(ev1.minima, 1)} V` : `${ev1.tipo === 'total' ? 'Corte total' : 'Sin tensión en la fase ' + ev1.fases.join(' y ')}, ${duracion(ev1.minutos)}`; tip.append(d); }
  tip.hidden = false;
  const w = tip.offsetWidth; const der = enX(x) + 14 + w <= c.width; tip.style.left = `${Math.max(0, der ? enX(x) + 14 : enX(x) - 14 - w)}px`;
}
export function grafSalir(ev) {
  const cuerpo = ev.currentTarget; if (arrastre?.cuerpo === cuerpo && ev.type !== 'pointercancel') return; // sigue arrastrando
  if (ev.pointerType === 'touch' && ev.type === 'pointerleave') return; // en el celular el valor se queda a la vista
  arrastre = null; cuerpo.querySelectorAll('.graf-cursor, .graf-seleccion, .graf-tooltip').forEach(x => { x.hidden = true; }); cuerpo.querySelectorAll('.graf-punto.vivo').forEach(p => p.remove());
}

// Espectro: barras por fase y el límite de la tabla en cada orden
export function graficaBarras({ titulo, unidad, categorias, series, limite }) {
  const valores = [...series.flatMap(s => s.v), ...limite].filter(x => !falta(x));
  let yMax = Math.max(0, ...valores) * 1.06 || 1; const ys = ticks(0, yMax); yMax = Math.max(yMax, ys[ys.length - 1]);
  const dec = decimales(yMax, 0); const pct = v => (v / yMax) * 100;
  const cols = categorias.map((c, i) => {
    const detalle = `${c}\n${series.map(s => `${s.nombre}: ${fmt(s.v[i], 3)} ${unidad}`).join('\n')}\nLímite: ${fmt(limite[i], 3)} ${unidad}`;
    return `<div class="graf-col" title="${esc(detalle)}">${series.map(s => { const v = s.v[i] ?? 0; return `<i class="graf-barra ${v > limite[i] ? 'fuera' : ''}" style="height:${pct(v)}%;background:${s.color}"></i>`; }).join('')}${falta(limite[i]) ? '' : `<u style="bottom:${pct(limite[i])}%"></u>`}<span class="graf-x">${esc(c.replace('H', ''))}</span></div>`;
  }).join('');
  return `<div class="graf-tiempo"><div class="graf-leyenda">${series.map(s => itemLeyenda('', s.color, esc(s.nombre))).join('')}${itemLeyenda('graf-l-lim', '', 'límite SIGET')}</div><div class="graf-bloque"><div class="graf-titulo"><b>${esc(titulo)}</b><span>${esc(unidad)}</span></div>
    <div class="graf-area graf-area-barras con-pie" role="img" aria-label="${esc(titulo)}"><div class="graf-ejes">${ys.map(v => `<span class="graf-y" style="top:${100 - pct(v)}%">${fmt(v, dec)}</span><i class="graf-raya" style="top:${100 - pct(v)}%"></i>`).join('')}</div><div class="graf-cols">${cols}</div></div></div></div>`;
}
