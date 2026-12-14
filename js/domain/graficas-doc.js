// Gráficas para los documentos Word (pedido del equipo: que los informes lleven las gráficas puestas, no recuadros para
// pegarlas). Funciones puras que devuelven un SVG autónomo (estilos en línea, fuente Arial) que el navegador convierte
// en PNG (js/imagen-doc.js) y js/docx.js mete en el Word. Mismos colores por fase que la app.
export const COLOR_FASE_DOC = { 1: '#2a78d6', 2: '#eb6834', 3: '#1baf7a', P: '#7c3aed' };
const ROJO = '#dc2626'; const GRIS = '#64748b'; const TEXTO = '#1f2937'; const REJILLA = '#e5e7eb';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = x => Math.round(x * 10) / 10;

// Marcas "bonitas" del eje Y entre lo y hi (unas 6)
export function marcasEje(lo, hi, n = 6) {
  if (!(hi > lo)) { hi = lo + 1; }
  const paso0 = (hi - lo) / n; const pot = 10 ** Math.floor(Math.log10(paso0)); const m = paso0 / pot;
  const paso = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * pot;
  // Del múltiplo del paso bajo lo al múltiplo sobre hi: el eje siempre cubre todos los valores
  const ini = Math.floor(lo / paso + 1e-9) * paso; const fin = Math.ceil(hi / paso - 1e-9) * paso; const out = [];
  for (let v = ini; v <= fin + paso * 1e-9; v += paso) out.push(Math.round(v / paso) * paso);
  return { marcas: out, paso };
}
const fmtEje = (v, paso) => { const dec = paso >= 1 ? 0 : paso >= 0.1 ? 1 : paso >= 0.01 ? 2 : 3; return v.toFixed(dec); };

// Tablita de la esquina (como en los memos: PARÁMETRO / FASE A / FASE B): { encabezado: [...], filas: [[...]] }
function tablaSVG(tabla, xDer, y) {
  if (!tabla?.filas?.length) return '';
  const ancho = [110, ...tabla.encabezado.slice(1).map(() => 72)]; const alto = 22; const total = ancho.reduce((a, b) => a + b, 0);
  let x0 = xDer - total; let s = '';
  const filas = [tabla.encabezado, ...tabla.filas];
  filas.forEach((f, i) => {
    let x = x0; const yy = y + i * alto;
    f.forEach((c, j) => {
      s += `<rect x="${x}" y="${yy}" width="${ancho[j]}" height="${alto}" fill="${i === 0 ? '#1f4e79' : '#ffffff'}" stroke="#94a3b8" stroke-width="1"/>`;
      s += `<text x="${x + ancho[j] / 2}" y="${yy + 15}" font-size="12" text-anchor="middle" fill="${i === 0 ? '#ffffff' : TEXTO}" font-weight="${i === 0 || j === 0 ? 700 : 400}">${esc(c)}</text>`;
      x += ancho[j];
    });
  });
  return s;
}
function leyendaSVG(items, xc, y) {
  const w = items.map(it => 34 + String(it.nombre).length * 7.2);
  const total = w.reduce((a, b) => a + b, 0) + (items.length - 1) * 18;
  let x = xc - total / 2; let s = '';
  items.forEach((it, i) => {
    s += it.punteada
      ? `<line x1="${x}" x2="${x + 24}" y1="${y}" y2="${y}" stroke="${it.color}" stroke-width="2.5" stroke-dasharray="6 4"/>`
      : it.relleno ? `<rect x="${x}" y="${y - 7}" width="24" height="14" fill="${it.color}" fill-opacity="${it.opacidad ?? 1}" stroke="${it.borde || it.color}"/>`
        : `<line x1="${x}" x2="${x + 24}" y1="${y}" y2="${y}" stroke="${it.color}" stroke-width="3"/>`;
    s += `<text x="${x + 30}" y="${y + 4}" font-size="13" fill="${TEXTO}">${esc(it.nombre)}</text>`;
    x += w[i] + 18;
  });
  return s;
}

// Fecha del registro "dd/mm/aaaa hh:mm[:ss]" → { dia: 'dd/mm', hora: minutos del día }
const partesFecha = f => { const m = String(f || '').match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}\s+(\d{1,2}):(\d{2})/); return m ? { dia: `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}`, hora: Number(m[3]) * 60 + Number(m[4]) } : null; };

// Gráfica de líneas en el tiempo.
// { titulo, subtitulo, unidad, t: minutos, fechas, series: [{ nombre, color, v }], limites: [{ valor, nombre, color }],
//   banda: { inf, sup } (zona sombreada), tabla, ancho, alto, piso (valores bajo el piso no se dibujan), desdeCero }
export function svgLineas({ titulo = '', subtitulo = '', unidad = '', t = [], fechas = [], series = [], limites = [], banda = null, tabla = null, ancho = 1000, alto = 440, piso = null, desdeCero = false }) {
  const n = t.length;
  const altoTabla = tabla?.filas?.length ? (tabla.filas.length + 1) * 22 : 0;
  const M = { izq: 64, der: 22, arr: Math.max(subtitulo ? 62 : 44, altoTabla + 16), aba: 74 };
  const W = ancho - M.izq - M.der; const H = alto - M.arr - M.aba;
  const vals = [];
  series.forEach(s => s.v.forEach(v => { if (v !== null && v !== undefined && Number.isFinite(v) && (piso === null || v >= piso)) vals.push(v); }));
  limites.forEach(l => vals.push(l.valor));
  if (banda) vals.push(banda.inf, banda.sup);
  let lo = vals.length ? Math.min(...vals) : 0; let hi = vals.length ? Math.max(...vals) : 1;
  if (desdeCero) lo = Math.min(0, lo);
  const margen = (hi - lo) * 0.06 || 1; if (!desdeCero) lo -= margen; hi += margen;
  const { marcas, paso } = marcasEje(lo, hi); lo = Math.min(lo, marcas[0]); hi = Math.max(hi, marcas[marcas.length - 1]);
  const t0 = t[0] ?? 0; const t1 = t[n - 1] ?? 1;
  const X = x => M.izq + ((x - t0) / ((t1 - t0) || 1)) * W;
  const Y = v => M.arr + H - ((v - lo) / ((hi - lo) || 1)) * H;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="Arial, Helvetica, sans-serif"><rect width="${ancho}" height="${alto}" fill="#ffffff"/>`;
  const xt = altoTabla ? M.izq : ancho / 2; const anc = altoTabla ? 'start' : 'middle';
  s += `<text x="${xt}" y="24" font-size="17" font-weight="700" text-anchor="${anc}" fill="${TEXTO}">${esc(titulo)}</text>`;
  if (subtitulo) s += `<text x="${xt}" y="44" font-size="13" text-anchor="${anc}" fill="${GRIS}">${esc(subtitulo)}</text>`;
  // Rejilla y eje Y
  marcas.forEach(v => { s += `<line x1="${M.izq}" x2="${M.izq + W}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="${REJILLA}" stroke-width="1"/><text x="${M.izq - 8}" y="${r1(Y(v)) + 4}" font-size="12" text-anchor="end" fill="${GRIS}">${fmtEje(v, paso)}</text>`; });
  if (unidad) s += `<text x="16" y="${M.arr + H / 2}" font-size="13" fill="${GRIS}" text-anchor="middle" transform="rotate(-90 16 ${M.arr + H / 2})">${esc(unidad)}</text>`;
  // Días en el eje X (a las 00:00) y su etiqueta
  let ultimoDia = null;
  for (let i = 0; i < n; i++) {
    const p = partesFecha(fechas[i]); if (!p || p.dia === ultimoDia) continue;
    const nuevo = ultimoDia !== null; ultimoDia = p.dia;
    if (!nuevo && p.hora > 120) continue; // el primer día solo si empieza cerca de la medianoche
    const x = r1(X(t[i]));
    s += `<line x1="${x}" x2="${x}" y1="${M.arr}" y2="${M.arr + H}" stroke="${REJILLA}" stroke-width="1" stroke-dasharray="3 3"/><text x="${x}" y="${M.arr + H + 18}" font-size="12" text-anchor="middle" fill="${GRIS}">${p.dia}</text>`;
  }
  // Banda admisible y límites
  if (banda) s += `<rect x="${M.izq}" y="${r1(Y(banda.sup))}" width="${W}" height="${r1(Y(banda.inf) - Y(banda.sup))}" fill="#16a34a" fill-opacity="0.07"/>`;
  // Series
  series.forEach(se => {
    let d = ''; let abierto = false;
    se.v.forEach((v, i) => {
      if (v === null || v === undefined || !Number.isFinite(v) || (piso !== null && v < piso)) { abierto = false; return; }
      d += `${abierto ? 'L' : 'M'}${r1(X(t[i]))},${r1(Y(v))}`; abierto = true;
    });
    if (d) s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="1.6" stroke-linejoin="round"/>`;
  });
  limites.forEach(l => {
    const y = r1(Y(l.valor));
    s += `<line x1="${M.izq}" x2="${M.izq + W}" y1="${y}" y2="${y}" stroke="${l.color || ROJO}" stroke-width="2" stroke-dasharray="8 5"/>`;
    s += `<text x="${M.izq + W - 4}" y="${y - 5}" font-size="12" text-anchor="end" fill="${l.color || ROJO}" font-weight="700">${esc(l.etiqueta ?? l.nombre)}</text>`;
  });
  s += `<rect x="${M.izq}" y="${M.arr}" width="${W}" height="${H}" fill="none" stroke="#9ca3af" stroke-width="1"/>`;
  s += tablaSVG(tabla, M.izq + W, 6);
  const items = [...series.map(se => ({ nombre: se.nombre, color: se.color })), ...[...new Map(limites.map(l => [l.nombre, l])).values()].map(l => ({ nombre: l.nombre, color: l.color || ROJO, punteada: true }))];
  s += leyendaSVG(items, ancho / 2, alto - 22);
  return s + '</svg>';
}

// Barras agrupadas por categoría (espectro armónico): { titulo, subtitulo, unidad, categorias, series: [{ nombre,
//   color, v }], limite: [valor por categoría] (marca roja), ancho, alto }
export function svgBarras({ titulo = '', subtitulo = '', unidad = '', categorias = [], series = [], limite = [], ancho = 1000, alto = 440 }) {
  const M = { izq: 64, der: 22, arr: subtitulo ? 62 : 44, aba: 74 };
  const W = ancho - M.izq - M.der; const H = alto - M.arr - M.aba;
  const vals = [0];
  series.forEach(s => s.v.forEach(v => { if (Number.isFinite(v)) vals.push(v); }));
  limite.forEach(v => { if (Number.isFinite(v)) vals.push(v); });
  const { marcas, paso } = marcasEje(0, Math.max(...vals) * 1.08 || 1); const hi = marcas[marcas.length - 1];
  const Y = v => M.arr + H - (v / (hi || 1)) * H;
  const nc = categorias.length || 1; const anchoCat = W / nc; const ns = series.length || 1; const anchoBarra = Math.max(2, (anchoCat * 0.74) / ns);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="Arial, Helvetica, sans-serif"><rect width="${ancho}" height="${alto}" fill="#ffffff"/>`;
  s += `<text x="${ancho / 2}" y="24" font-size="17" font-weight="700" text-anchor="middle" fill="${TEXTO}">${esc(titulo)}</text>`;
  if (subtitulo) s += `<text x="${ancho / 2}" y="44" font-size="13" text-anchor="middle" fill="${GRIS}">${esc(subtitulo)}</text>`;
  marcas.forEach(v => { s += `<line x1="${M.izq}" x2="${M.izq + W}" y1="${r1(Y(v))}" y2="${r1(Y(v))}" stroke="${REJILLA}"/><text x="${M.izq - 8}" y="${r1(Y(v)) + 4}" font-size="12" text-anchor="end" fill="${GRIS}">${fmtEje(v, paso)}</text>`; });
  if (unidad) s += `<text x="16" y="${M.arr + H / 2}" font-size="13" fill="${GRIS}" text-anchor="middle" transform="rotate(-90 16 ${M.arr + H / 2})">${esc(unidad)}</text>`;
  const salto = nc > 30 ? 2 : 1;
  categorias.forEach((c, i) => {
    const x0 = M.izq + i * anchoCat + anchoCat * 0.13;
    series.forEach((se, j) => {
      const v = se.v[i]; if (!Number.isFinite(v)) return;
      s += `<rect x="${r1(x0 + j * anchoBarra)}" y="${r1(Y(v))}" width="${r1(anchoBarra - 1)}" height="${r1(Y(0) - Y(v))}" fill="${se.color}"/>`;
    });
    if (Number.isFinite(limite[i])) s += `<line x1="${r1(M.izq + i * anchoCat + 2)}" x2="${r1(M.izq + (i + 1) * anchoCat - 2)}" y1="${r1(Y(limite[i]))}" y2="${r1(Y(limite[i]))}" stroke="${ROJO}" stroke-width="2.5"/>`;
    if (i % salto === 0) s += `<text x="${r1(M.izq + (i + 0.5) * anchoCat)}" y="${M.arr + H + 18}" font-size="11" text-anchor="middle" fill="${GRIS}">${esc(c)}</text>`;
  });
  s += `<rect x="${M.izq}" y="${M.arr}" width="${W}" height="${H}" fill="none" stroke="#9ca3af"/>`;
  s += leyendaSVG([...series.map(se => ({ nombre: se.nombre, color: se.color, relleno: true })), ...(limite.length ? [{ nombre: 'Límite SIGET', color: ROJO }] : [])], ancho / 2, alto - 22);
  return s + '</svg>';
}
