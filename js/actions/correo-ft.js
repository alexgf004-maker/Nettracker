// Correo de aviso a DELSUR de un caso FT: texto listo para copiar y la gráfica de voltaje como imagen
import { db, get, ref } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { correoAvisoFT, fechaDelTXT } from '../domain/correo-ft.js';
import { completar, extraerSeries, fasesActivas, fechaDePunto } from '../domain/series.js';
import { TIPOS_RED } from '../domain/reclamo.js';
import { instalacionDeCaso } from '../domain/resultados.js';
import { hoyLocal, nombreCampana } from '../domain/trabajo.js';
import { todosFT } from '../domain/expedientes.js';
import { descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';

const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

// Datos del correo a partir del caso FT (campaña o reclamo)
function datosCorreo(x) {
  const base = { tipo: x.tipo === 'reclamo' ? 'reclamo' : 'campana', codigo: x.codigo, area: x.area, febNoPer: x.caso?.resultado?.febNoPer,
    inicio: x.inicio, limite: x.limite, dias: x.cerrado ? null : x.dias, firma: state.sesionUsuario?.nombre || '' };
  if (x.tipo === 'reclamo') {
    const e = state.reclamos?.[x.id] || {};
    const inst = state.records.find(r => r.id === x.instId) || null;
    const p = inst?.analisisReclamo?.params || {};
    return { ...base, alimentador: e.alimentador || inst?.alimentador, nombre: e.nombre, nc: e.nc, direccion: e.direccion, ct: e.corte || e.ct, medidor: e.medidor, lat: e.lat ?? inst?.lat, lng: e.lng ?? inst?.lng,
      desde: dmy(inst?.fechaInstalacion || e.ftExterno?.inicio), hasta: dmy(inst?.fechaRetiroReal), nominal: Number(p.nominal) || null, tol: TIPOS_RED[p.red]?.tol || null };
  }
  const c = x.caso || {}; const a = c.resultado?.analisis || {};
  const inst = instalacionDeCaso(c, state.records);
  return { ...base, campana: nombreCampana(x), nombre: c.nombre, nc: c.nc, direccion: c.direccion || c.direccionEnte, ct: c.ct, medidor: c.medidor, alimentador: c.alimentador,
    lat: c.lat ?? inst?.lat, lng: c.lng ?? inst?.lng,
    desde: fechaDelTXT(a.inicio) || dmy(inst?.fechaInstalacion || c.externo?.inicio), hasta: fechaDelTXT(a.fin) || dmy(inst?.fechaRetiroReal),
    nominal: a.nominal || null, tol: a.tolerancia || null };
}

// Series de voltaje: las guardadas al analizar (campañas) o las del TXT guardado de la medición (reclamos)
async function seriesDelCaso(x) {
  if (x.tipo === 'reclamo') {
    if (!x.instId) return null;
    const gz = (await get(ref(db, `archivosReclamo/${x.instId}/tension`))).val()?.gz;
    return gz ? extraerSeries(await descomprimir(gz)) : null;
  }
  const s = (await get(ref(db, `series/${x.clave}/${x.id}`))).val();
  return s || null;
}

export async function abrirCorreoFT(clave, id) {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id);
  if (!x) return;
  const d = datosCorreo(x);
  state.correoFT = { clave, id, codigo: x.codigo, ...correoAvisoFT(d), cargando: true, png: null };
  render();
  try {
    const s = await seriesDelCaso(x);
    if (state.correoFT?.id !== id) return;
    // Sin nominal en el análisis se toma la que quedó con las series
    if (s && !d.nominal && s.nominal) { d.nominal = s.nominal; d.tol = s.tolerancia; Object.assign(state.correoFT, correoAvisoFT(d)); }
    state.correoFT.png = s ? pngVoltaje(s, d.nominal && d.tol ? { nominal: d.nominal, tol: d.tol } : null, `Voltaje · ${x.codigo}`) : null;
  } catch (err) {
    showToast('No se pudo cargar la gráfica: ' + err.message);
  }
  if (state.correoFT?.id === id) { state.correoFT.cargando = false; render(); }
}
export function cerrarCorreoFT() { state.correoFT = null; render(); }
export function setCorreoFT(campo, valor) { if (state.correoFT && ['asunto', 'texto'].includes(campo)) state.correoFT[campo] = valor; }

async function copiarTexto(texto, que) {
  try { await navigator.clipboard.writeText(texto); showToast(`${que} copiado`); } catch { showToast('No se pudo copiar: selecciónalo y cópialo a mano'); }
}
export const copiarAsuntoFT = () => state.correoFT && copiarTexto(state.correoFT.asunto, 'Asunto');
export const copiarTextoFT = () => state.correoFT && copiarTexto(state.correoFT.texto, 'Texto');
const blobDePng = url => fetch(url).then(r => r.blob());
export async function copiarGraficaFT() {
  const c = state.correoFT; if (!c?.png) return;
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return showToast('Este navegador no permite copiar imágenes; usa Descargar gráfica');
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobDePng(c.png) })]); showToast('Gráfica copiada: pégala en el correo'); } catch { showToast('No se pudo copiar; usa Descargar gráfica'); }
}
export function bajarGraficaFT() {
  const c = state.correoFT; if (!c?.png) return;
  const a = document.createElement('a'); a.href = c.png; a.download = `Grafica_voltaje_${c.codigo}.png`; a.click();
}
// Abre el correo del equipo con el asunto y el texto (los destinatarios y la gráfica se agregan ahí)
export function abrirEnCorreoFT() {
  const c = state.correoFT; if (!c) return;
  location.href = `mailto:?subject=${encodeURIComponent(c.asunto)}&body=${encodeURIComponent(c.texto)}`;
}

// ── Gráfica de voltaje como imagen (PNG) para el correo ──
const COLORES = { 1: '#2a78d6', 2: '#eb6834', 3: '#1baf7a' };
export function pngVoltaje(s, banda, titulo) {
  const n = s.t?.length || 0; if (!n) return null;
  const t = completar(s.t, n);
  const U = Object.fromEntries(Object.entries(s.U || {}).map(([p, x]) => [p, { v: completar(x.v, n) }]));
  const fases = fasesActivas(U); if (!fases.length) return null;
  const valores = fases.flatMap(p => U[p].v).filter(v => v !== null && v > 0).sort((a, b) => a - b);
  const med = valores[Math.floor(valores.length / 2)] || 0;
  // La banda solo si la nominal es del mismo nivel que lo medido (en MT el TXT puede venir del secundario)
  const b = banda && med && Math.abs(med / banda.nominal - 1) < 0.3 ? { ...banda, sup: banda.nominal * (1 + banda.tol), inf: banda.nominal * (1 - banda.tol) } : null;
  let yMin = valores[Math.floor(valores.length * 0.005)] ?? 0; let yMax = valores[Math.min(valores.length - 1, Math.floor(valores.length * 0.995))] ?? 1;
  if (b) { yMin = Math.min(yMin, b.inf); yMax = Math.max(yMax, b.sup); }
  const m = (yMax - yMin) * 0.1 || 1; yMin -= m; yMax += m;
  const W = 1200; const H = 520; const L = 70; const R = 20; const T = 60; const B = 60;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const tMax = t[n - 1] || 1;
  const X = v => L + (v / tMax) * (W - L - R); const Y = v => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  g.fillStyle = '#1f2937'; g.font = 'bold 22px Arial'; g.fillText(titulo, L, 34);
  g.font = '14px Arial'; g.fillStyle = '#6b7280';
  g.fillText(`${s.inicio || ''} al ${s.fin || ''}`.replace(/"/g, ''), L, 54);
  // Rejilla y eje Y
  const paso0 = (yMax - yMin) / 5; const mag = 10 ** Math.floor(Math.log10(paso0)); const paso = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= paso0);
  g.strokeStyle = '#e5e7eb'; g.lineWidth = 1; g.fillStyle = '#6b7280'; g.textAlign = 'right';
  for (let v = Math.ceil(yMin / paso) * paso; v <= yMax; v += paso) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.fillText(Number(v.toFixed(2)).toLocaleString('es-SV'), L - 8, Y(v) + 5); }
  // Días
  const [, hora] = String(s.inicio || '').replace(/"/g, '').split(' '); const [hh, mm] = (hora || '0:0').split(':').map(Number);
  g.textAlign = 'center';
  for (let k = 1440 - (hh * 60 + mm); k < tMax; k += 1440) { g.strokeStyle = '#f0f0f0'; g.beginPath(); g.moveTo(X(k), T); g.lineTo(X(k), H - B); g.stroke(); g.fillText(fechaDePunto(s.inicio, k).slice(0, 5), X(k), H - B + 20); }
  if (b) {
    g.fillStyle = 'rgba(16,185,129,0.08)'; g.fillRect(L, Y(b.sup), W - L - R, Y(b.inf) - Y(b.sup));
    g.strokeStyle = '#dc2626'; g.setLineDash([8, 6]); g.lineWidth = 1.5;
    [b.sup, b.inf].forEach(v => { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); });
    g.strokeStyle = '#9ca3af'; g.beginPath(); g.moveTo(L, Y(b.nominal)); g.lineTo(W - R, Y(b.nominal)); g.stroke(); g.setLineDash([]);
  }
  g.save(); g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip(); g.lineWidth = 1.6;
  for (const p of fases) {
    g.strokeStyle = COLORES[p]; g.beginPath(); let abierto = false;
    U[p].v.forEach((v, i) => { if (v === null || t[i] === null) { abierto = false; return; } if (abierto) g.lineTo(X(t[i]), Y(v)); else g.moveTo(X(t[i]), Y(v)); abierto = true; });
    g.stroke();
  }
  g.restore();
  g.strokeStyle = '#9ca3af'; g.lineWidth = 1; g.strokeRect(L, T, W - L - R, H - T - B);
  // Leyenda
  g.textAlign = 'left'; g.font = '14px Arial'; let lx = L;
  for (const p of fases) { g.fillStyle = COLORES[p]; g.fillRect(lx, H - 24, 18, 4); g.fillStyle = '#374151'; g.fillText(`V${p}`, lx + 24, H - 18); lx += 70; }
  if (b) { g.strokeStyle = '#dc2626'; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(lx, H - 22); g.lineTo(lx + 24, H - 22); g.stroke(); g.setLineDash([]); g.fillStyle = '#374151'; g.fillText(`Límites ±${Math.round(b.tol * 100)} % de ${b.nominal} V`, lx + 30, H - 18); }
  return cv.toDataURL('image/png');
}
