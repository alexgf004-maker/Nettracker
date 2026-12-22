// Correo "Reporte de caso Fuera de tolerancia DGEHM" de un caso FT: datos, tabla, gráfica y borrador del análisis
import { db, get, ref } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { borradorAnalisis, correoAvisoFT, htmlCorreoFT, textoCorreoFT } from '../domain/correo-ft.js';
import { completar, extraerSeries, fasesActivas } from '../domain/series.js';
import { resumenTension, TIPOS_RED } from '../domain/reclamo.js';
import { minutosDeFecha } from '../domain/analisis.js';
import { hoyLocal, periodoCampana } from '../domain/trabajo.js';
import { todosFT } from '../domain/expedientes.js';
import { llevaAviso } from '../domain/ft.js';
import { descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';

const TIPO_POR_FASES = { 1: 'Monofásico', 2: 'Bifásico', 3: 'Trifásico' };

// Datos del caso que no dependen de los registros
function datosBase(x) {
  const base = { tipo: x.tipo === 'reclamo' ? 'reclamo' : 'campana', codigo: x.codigo, area: x.area, hoy: hoyLocal(), firma: state.sesionUsuario?.nombre || '' };
  if (x.tipo === 'reclamo') {
    const e = state.reclamos?.[x.id] || {};
    const inst = state.records.find(r => r.id === x.instId) || null;
    const p = inst?.analisisReclamo?.params || {};
    const per = /^RE\d([1-9OND])(20\d{2})/.exec(x.codigo || '');
    return { ...base, nombre: e.nombre, alimentador: e.alimentador || inst?.alimentador, febNoPer: x.caso?.resultado?.febNoPer,
      urbanidad: /rural/.test(p.red || '') ? 'Rural' : p.red ? 'Urbano' : '', tol: TIPOS_RED[p.red]?.tol || null,
      nominales: [Number(p.nominal) || null], nivel: Number(p.nominal) || null, tipoInstalacion: TIPO_POR_FASES[p.fases] || '',
      ...(per ? { mes: { O: 10, N: 11, D: 12 }[per[1]] || Number(per[1]), anio: Number(per[2]) } : {}), instId: x.instId };
  }
  const c = x.caso || {}; const a = c.resultado?.analisis || {};
  const per = periodoCampana(x.codigo) || {};
  const resumen = a.registros ? { total: a.registros, validos: a.registrosValidos, invalidos: a.registros - (a.registrosValidos ?? a.registros), ft: a.registrosFT, febNoPer: c.resultado?.febNoPer, estado: 'FUERA DE TOLERANCIA' } : null;
  return { ...base, anio: x.anio || per.anio, mes: x.mes || per.mes, nombre: c.nombre, alimentador: c.alimentador, febNoPer: c.resultado?.febNoPer,
    urbanidad: c.urbanidad || a.urbanidad || '', tol: a.tolerancia || null, nominales: [a.nominal, a.nivelTension].filter(Boolean), nivel: a.nivelTension || a.nominal || null,
    tipoInstalacion: c.tipoInstalacion || a.tipoInstalacion || '', resumen, clave: x.clave, id: x.id };
}

// Registros de tensión: los guardados al analizar (campañas) o el TXT guardado de la medición (reclamos)
async function seriesDelCaso(d) {
  if (d.tipo === 'reclamo') {
    if (!d.instId) return null;
    const gz = (await get(ref(db, `archivosReclamo/${d.instId}/tension`))).val()?.gz;
    return gz ? extraerSeries(await descomprimir(gz)) : null;
  }
  return (await get(ref(db, `series/${d.clave}/${d.id}`))).val() || null;
}

// Con los registros: fases activas, la nominal que corresponde a lo medido, tabla por fase, borrador y gráfica
export function completarConSeries(d, s) {
  const n = s.t?.length || 0;
  const U = Object.fromEntries(Object.entries(s.U || {}).map(([p, x]) => [p, { v: completar(x.v, n) }]));
  const serie = { inicio: String(s.inicio || '').replace(/"/g, ''), fin: String(s.fin || '').replace(/"/g, ''), t: completar(s.t, n), U };
  const fases = fasesActivas(U);
  if (!d.tol && s.tolerancia) d.tol = s.tolerancia;
  const valores = (U['1']?.v || []).filter(v => v !== null && v > 0).sort((a, b) => a - b);
  const med = valores[Math.floor(valores.length / 2)] || 0;
  // La banda solo con una nominal del mismo nivel que lo medido (en MT la del análisis puede ser fase-neutro o fase-fase)
  const nominal = [...(d.nominales || []), s.nominal].filter(Boolean).find(v => med && Math.abs(med / v - 1) < 0.3) || null;
  const banda = nominal && d.tol ? { nominal, tol: d.tol } : null;
  if (banda && fases.length) {
    // La macro cuenta las fases en orden (1, 2, 3): las activas se numeran así y luego se devuelven a su fase
    const orden = [...fases].sort();
    const Ux = Object.fromEntries(orden.map((p, k) => [String(k + 1), U[p]]));
    const r = resumenTension(Ux, orden.length, banda.nominal, banda.tol);
    d.fases = orden.map((p, k) => ({ p, ft: r.porFase[String(k + 1)].ft, febNoPer: r.porFase[String(k + 1)].febNoPer * 100 }));
    if (!d.resumen) d.resumen = { total: r.total, invalidos: r.invalidos, validos: r.validos, ft: r.ft, febNoPer: d.febNoPer ?? r.febNoPer * 100, estado: r.estado };
    d.analisis = borradorAnalisis(serie, banda, fases, { alimentador: d.alimentador });
  }
  if (!d.tipoInstalacion && fases.length) d.tipoInstalacion = TIPO_POR_FASES[fases.length];
  return { serie, fases, banda };
}

export async function abrirCorreoFT(clave, id) {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id);
  if (!x || !llevaAviso(x)) return;
  const d = datosBase(x);
  state.correoFT = { clave, id, codigo: x.codigo, ...correoAvisoFT(d), cargando: true, png: null };
  render();
  try {
    const s = await seriesDelCaso(d);
    if (state.correoFT?.id !== id) return;
    if (s) {
      const { serie, fases, banda } = completarConSeries(d, s);
      Object.assign(state.correoFT, correoAvisoFT(d), { png: pngPerfil(serie, fases, banda, x.codigo) });
    }
  } catch (err) {
    showToast('No se pudieron cargar los registros: ' + err.message);
  }
  if (state.correoFT?.id === id) { state.correoFT.cargando = false; render(); }
}
export function cerrarCorreoFT() { state.correoFT = null; render(); }
const EDITABLES = ['asunto', 'intro', 'analisis', 'propuesta'];
export function setCorreoFT(campo, valor, redibujar = false) {
  if (!state.correoFT || !EDITABLES.includes(campo)) return;
  state.correoFT[campo] = valor;
  if (redibujar) render();
}

async function copiar(items, ok) {
  try { await navigator.clipboard.write(items); showToast(ok); return true; } catch { return false; }
}
// Todo el correo con formato (tabla y gráfica) para pegarlo en Outlook; si el navegador no deja, el texto
export async function copiarCorreoFT() {
  const c = state.correoFT; if (!c) return;
  const html = htmlCorreoFT(c, c.png); const texto = textoCorreoFT(c);
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write
    && await copiar([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })], 'Correo copiado: pégalo en Outlook')) return;
  try { await navigator.clipboard.writeText(texto); showToast('Se copió el texto sin formato (este navegador no copia la tabla)'); } catch { showToast('No se pudo copiar'); }
}
export async function copiarAsuntoFT() {
  const c = state.correoFT; if (!c) return;
  try { await navigator.clipboard.writeText(c.asunto); showToast('Asunto copiado'); } catch { showToast('No se pudo copiar: selecciónalo y cópialo a mano'); }
}
export async function copiarGraficaFT() {
  const c = state.correoFT; if (!c?.png) return;
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return showToast('Este navegador no permite copiar imágenes; usa Descargar gráfica');
  if (!await copiar([new ClipboardItem({ 'image/png': fetch(c.png).then(r => r.blob()) })], 'Gráfica copiada: pégala en el correo')) showToast('No se pudo copiar; usa Descargar gráfica');
}
export function bajarGraficaFT() {
  const c = state.correoFT; if (!c?.png) return;
  const a = document.createElement('a'); a.href = c.png; a.download = `Perfil_de_tension_${c.codigo}.png`; a.click();
}
export function abrirEnCorreoFT() {
  const c = state.correoFT; if (!c) return;
  location.href = `mailto:?subject=${encodeURIComponent(c.asunto)}&body=${encodeURIComponent(textoCorreoFT(c))}`;
}

// ── Gráfica "PERFIL DE TENSIÓN PROMEDIO" como la del Excel: U1 amarillo, U2 azul, U3 rojo y los límites punteados ──
const COLOR = { 1: '#FFC000', 2: '#0070C0', 3: '#FF0000' };
export function pngPerfil(s, fases, banda, codigo) {
  const n = s.t.length; if (!n || !fases.length) return null;
  const W = 1300; const H = 720; const L = 90; const R = 30; const T = 70; const B = 190;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const vals = fases.flatMap(p => s.U[p].v).filter(v => v !== null && v > 0).sort((a, b) => a - b);
  let yMin = vals[Math.floor(vals.length * 0.002)] ?? 0; let yMax = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.998))] ?? 1;
  const sup = banda ? banda.nominal * (1 + banda.tol) : null; const inf = banda ? banda.nominal * (1 - banda.tol) : null;
  if (banda) { yMin = Math.min(yMin, inf); yMax = Math.max(yMax, sup); }
  const paso0 = (yMax - yMin) / 6; const mag = 10 ** Math.floor(Math.log10(paso0 || 1)); const paso = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= paso0) || 1;
  yMin = Math.floor((yMin - paso * 0.3) / paso) * paso; yMax = Math.ceil((yMax + paso * 0.3) / paso) * paso;
  const tMax = s.t[n - 1] || 1;
  const X = m => L + (m / tMax) * (W - L - R); const Y = v => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  g.fillStyle = '#000'; g.font = 'bold 24px Arial'; g.textAlign = 'center'; g.fillText(`PERFIL DE TENSIÓN PROMEDIO- ${codigo}`, W / 2, 40);
  g.font = '15px Arial'; g.textAlign = 'right'; g.fillStyle = '#404040'; g.strokeStyle = '#d9d9d9'; g.lineWidth = 1;
  for (let v = yMin; v <= yMax + paso / 2; v += paso) { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.fillText(String(Math.round(v * 100) / 100), L - 10, Y(v) + 5); }
  // Eje X: cada 4 horas, fecha y hora en vertical (como en el Excel)
  const base = minutosDeFecha(s.inicio);
  const etiqueta = m => { const d = new Date((base + m) * 60000); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  const primera = (240 - ((base % 240) + 240) % 240) % 240;
  g.font = '14px Arial'; g.textAlign = 'right';
  for (let m = primera; m <= tMax; m += 240) {
    g.save(); g.translate(X(m) + 5, H - B + 10); g.rotate(-Math.PI / 2); g.fillText(etiqueta(m), 0, 0); g.restore();
    g.strokeStyle = '#bfbfbf'; g.beginPath(); g.moveTo(X(m), H - B); g.lineTo(X(m), H - B + 5); g.stroke();
  }
  g.save(); g.beginPath(); g.rect(L, T, W - L - R, H - T - B); g.clip(); g.lineWidth = 2.2;
  for (const p of fases) {
    g.strokeStyle = COLOR[p] || '#555'; g.beginPath(); let abierto = false;
    s.U[p].v.forEach((v, i) => { if (v === null || s.t[i] === null) { abierto = false; return; } if (abierto) g.lineTo(X(s.t[i]), Y(v)); else g.moveTo(X(s.t[i]), Y(v)); abierto = true; });
    g.stroke();
  }
  if (banda) { g.strokeStyle = '#404040'; g.lineWidth = 3; g.setLineDash([12, 8]); [sup, inf].forEach(v => { g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); }); g.setLineDash([]); }
  g.restore();
  g.strokeStyle = '#bfbfbf'; g.lineWidth = 1; g.beginPath(); g.moveTo(L, T); g.lineTo(L, H - B); g.lineTo(W - R, H - B); g.stroke();
  // Leyenda abajo
  const items = fases.map(p => ({ t: `U${p} [V]`, c: COLOR[p], punteada: false }));
  if (banda) { const tol = Math.round(banda.tol * 100); items.push({ t: `SOBRE+${tol}%`, c: '#404040', punteada: true }, { t: `SUB-${tol}%`, c: '#404040', punteada: true }); }
  g.font = '16px Arial'; g.textAlign = 'left';
  const anchos = items.map(it => 44 + g.measureText(it.t).width + 36);
  let lx = (W - anchos.reduce((a, b) => a + b, 0)) / 2;
  items.forEach((it, k) => {
    g.strokeStyle = it.c; g.lineWidth = it.punteada ? 3 : 3; g.setLineDash(it.punteada ? [8, 5] : []);
    g.beginPath(); g.moveTo(lx, H - 25); g.lineTo(lx + 36, H - 25); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#404040'; g.fillText(it.t, lx + 44, H - 19); lx += anchos[k];
  });
  return cv.toDataURL('image/png');
}
