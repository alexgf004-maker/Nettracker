// Revisar un memo hecho por otra persona: lee el Word o el PDF en el teléfono o la compu (no se sube ni se guarda), lo
// compara con el caso de la app y arma las observaciones (js/domain/revisar-memo.js)
import { claveExpediente, listaExpedientes, todosFT } from '../domain/expedientes.js';
import { leerMemo, limpiarTexto, revisarMemoAjeno } from '../domain/revisar-memo.js';
import { hoyLocal, normalizarCodigo } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { render } from '../views/render.js';

// ── Texto del archivo ──
const propio = t => Object.assign(new Error(t), { propio: true }); // mensajes nuestros; los de las librerías vienen en inglés
async function textoDocx(datos) {
  if (!window.XLSX?.CFB) throw propio('falta bajar una librería: revisa la conexión y recarga');
  const zip = window.XLSX.CFB.read(new Uint8Array(datos), { type: 'array' }); const e = window.XLSX.CFB.find(zip, '/word/document.xml');
  if (!e) throw propio('no parece un Word (.docx)');
  const xml = new TextDecoder().decode(new Uint8Array(e.content)).replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''); // los cuadros de texto vienen dos veces
  const t = xml.replace(/<\/w:p>/g, '\n').replace(/<w:(?:tab|br)\b[^>]*\/>/g, ' ').replace(/<[^>]+>/g, '');
  return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
}
// pdf.js va en js/lib y solo se carga al abrir un PDF
async function textoPdf(datos) {
  const pdf = await import('../lib/pdf.min.js'); pdf.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.js', import.meta.url).href;
  const doc = await pdf.getDocument({ data: new Uint8Array(datos), isEvalSupported: false, verbosity: 0 }).promise; let t = '';
  for (let i = 1; i <= Math.min(doc.numPages, 60); i++) { const c = await (await doc.getPage(i)).getTextContent(); t += c.items.map(x => (x.str ?? '') + (x.hasEOL ? '\n' : '')).join('') + '\n'; }
  doc.destroy(); return t;
}
export async function textoDeMemo(f) {
  if (/\.doc$/i.test(f.name)) throw propio('es un Word viejo (.doc): guárdalo como .docx o PDF');
  const datos = await f.arrayBuffer(); return /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? textoPdf(datos) : textoDocx(datos);
}
export const motivoMemo = e => (e?.name === 'PasswordException' ? 'el PDF tiene contraseña' : e?.propio ? e.message : 'el archivo está dañado o no es Word ni PDF');

// ── El caso en la app ──
export function casoDeMemo(codigo) {
  const c = normalizarCodigo(codigo); if (!c) return null; const hoy = hoyLocal();
  const armar = (clave, id, x, est, feb, ft) => { const f = todosFT(clave === 'reclamo' ? {} : { [clave]: state.campanas?.[clave] }, clave === 'reclamo' ? { [id]: state.reclamos[id] } : {}, state.records, hoy).find(y => y.id === id);
    return { clave, id, codigo: x.codigo || x.codigoEnte || '', nc: x.nc || '', medidor: x.medidor || '', nombre: x.nombre || '', alimentador: est?.memo?.alimentador || x.alimentador || '', trafo: est?.trafoCaso || x.ct || x.corte || '', febNoPer: feb, ft, limite: f?.limite || null, codigoMemo: est?.memo?.codigo || '' }; };
  if (/^RE/.test(c)) {
    const id = Object.keys(state.reclamos || {}).find(k => normalizarCodigo(state.reclamos[k]?.codigo) === c) || claveExpediente(c); const e = state.reclamos?.[id]; if (!e) return null;
    const r = listaExpedientes({ [id]: e }, state.records, hoy)[0]?.resumen; const t = (r?.ft?.medicion || r?.mediciones[0])?.resultado?.tension;
    return armar('reclamo', id, e, e.estudio, typeof t?.febNoPer === 'number' ? Math.round(t.febNoPer * 1e4) / 100 : null, t?.estado ? t.estado === 'FUERA DE TOLERANCIA' : null);
  }
  for (const [clave, g] of Object.entries(state.campanas || {})) for (const [id, x] of Object.entries(g?.casos || {})) if (normalizarCodigo(x.codigo) === c || normalizarCodigo(x.codigoEnte) === c) {
    const r = x.resultado || {}; const ok = r.medicion === 'valida'; const feb = ok && r.febNoPer !== '' && r.febNoPer !== undefined && r.febNoPer !== null ? Number(r.febNoPer) : null;
    return armar(clave, id, x, x.ft?.estudio, Number.isFinite(feb) ? feb : null, ok && r.tolerancia ? r.tolerancia === 'fuera' : null);
  }
  return null;
}
// Códigos de memo que ya tienen los casos de la app
export function codigosDeMemo() {
  const m = {}; Object.values(state.campanas || {}).forEach(g => Object.values(g?.casos || {}).forEach(x => { const c = x.ft?.estudio?.memo?.codigo; if (c) m[c] = normalizarCodigo(x.codigo || x.codigoEnte); }));
  Object.values(state.reclamos || {}).forEach(e => { const c = e?.estudio?.memo?.codigo; if (c) m[c] = normalizarCodigo(e.codigo); }); return m;
}

export function revisarTexto(texto, archivo = '') {
  const m = leerMemo(limpiarTexto(texto)); const caso = casoDeMemo(m.caso);
  return { m, caso, ...revisarMemoAjeno(m, { caso, otros: codigosDeMemo(), hoy: hoyLocal(), archivo }) };
}

// ── Pantalla ──
export async function subirMemoRevisar(archivos) {
  const f = archivos?.[0]; if (!f) return; const previo = { de: state.revMemo?.de || null };
  state.revMemo = { ...previo, cargando: true, archivo: f.name }; render();
  try {
    state.revMemo = { ...previo, archivo: f.name, r: revisarTexto(await textoDeMemo(f), f.name) };
  } catch (e) { console.warn(e); state.revMemo = { ...previo, archivo: f.name, error: motivoMemo(e) }; }
  if (state.tab === 'firmar') render();
}
// de: el memo de la lista que se está revisando (o null: cualquiera)
export function abrirRevisarMemo(de = null) { state.revMemo = { de }; render(); window.scrollTo(0, 0); }
export function cerrarRevisarMemo() { state.revMemo = null; render(); }
export async function copiarObservaciones() {
  const { r } = state.revMemo || {}; if (!r) return; const T = { rojo: 'Corregir', amarillo: 'Confirmar', texto: 'Redacción' };
  const t = [`Observaciones del memo ${r.m.codigo || r.m.caso || ''}`.trim(), ...['rojo', 'amarillo', 'texto'].flatMap(n => { const l = r.hallazgos.filter(h => h.nivel === n); return l.length ? ['', `${T[n]}:`, ...l.map(h => `- ${h.titulo}${h.detalle ? `. ${h.detalle}` : ''}${h.cita && n !== 'texto' ? ` (${h.cita})` : ''}`)] : []; })].join('\n');
  try { await navigator.clipboard.writeText(t); showToast('Observaciones copiadas'); } catch { showToast('No se pudo copiar'); }
}
