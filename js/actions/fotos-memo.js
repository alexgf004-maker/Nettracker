// Fotografías del memo (opción B, ficha por punto): secciones, fotos con pie, números marcados sobre la foto y su
// leyenda. La foto se guarda comprimida (JPEG de 1600 px como máximo) en fotosEstudio/…/{fid} y sus datos en el estudio.
import { db, get, push, ref, remove, set, update } from '../firebase.js';
import { ANEXOS_FOTO, seccionesFotos, siguienteMarca } from '../domain/fotos-memo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { fechaLocal, today } from '../utils.js';
import { render } from '../views/render.js';
import { rutaEstudio } from './estudio.js';

const MAX_LADO = 1600;
const rutaFotos = e => `fotosEstudio/${e.tipo === 'reclamo' ? 'reclamo/' + e.id : e.clave + '/' + e.id}`;
const rutaDatos = e => `${rutaEstudio(e)}/fotos`;
const datos = (e = state.estudio) => (e.tipo === 'reclamo' ? state.reclamos?.[e.id]?.estudio : state.campanas?.[e.clave]?.casos?.[e.id]?.ft?.estudio)?.fotos || {};
const hoyISO = today;

// Al abrir el estudio: las imágenes (una sola lectura de la carpeta)
export async function cargarFotosEstudio(e = state.estudio) {
  if (!e) return;
  try {
    const snap = await get(ref(db, rutaFotos(e)));
    e.fotosSrc = Object.fromEntries(Object.entries(snap.exists() ? snap.val() : {}).map(([fid, x]) => [fid, x?.src]).filter(([, src]) => src));
  } catch (err) { e.fotosSrc = {}; showToast('No se pudieron leer las fotos: ' + err.message); }
}

// ── Secciones ──
export function agregarSeccionFoto() {
  const e = state.estudio; if (!e) return;
  const n = Object.keys(datos().secciones || {}).length;
  return push(ref(db, `${rutaDatos(e)}/secciones`), { titulo: n ? `Punto ${n}` : 'Transformador', orden: Date.now() }).key;
}
// Anexo del memo (ubicación, referencia eléctrica, plano IGEA) como sección de fotos: va con el mismo diseño
export function agregarAnexoFoto(clave) {
  const e = state.estudio; if (!e) return;
  const ax = ANEXOS_FOTO.find(x => x.clave === clave); if (!ax) return;
  if (Object.values(datos().secciones || {}).some(x => x.anexo === clave)) return;
  push(ref(db, `${rutaDatos(e)}/secciones`), { titulo: ax.titulo, anexo: clave, forma: 'una', orden: Date.now() });
}
export function setSeccionFoto(sid, campo, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaDatos(e)}/secciones/${sid}`), { [campo]: String(valor ?? '').trim() || null });
}
export function setLeyendaFoto(sid, n, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaDatos(e)}/secciones/${sid}/leyenda`), { [n]: String(valor ?? '').trim() || null });
}
export function quitarSeccionFoto(sid) {
  const e = state.estudio; if (!e) return;
  const fotos = Object.entries(datos().items || {}).filter(([, f]) => f.seccion === sid);
  if (!confirm(`¿Quitar la sección${fotos.length ? ` y sus ${fotos.length} fotos` : ''}?`)) return;
  fotos.forEach(([fid]) => { remove(ref(db, `${rutaDatos(e)}/items/${fid}`)); remove(ref(db, `${rutaFotos(e)}/${fid}`)); });
  remove(ref(db, `${rutaDatos(e)}/secciones/${sid}`));
}
// Subir o bajar una sección o una foto (intercambia el orden con la vecina)
export function moverSeccionFoto(sid, paso) {
  const e = state.estudio; if (!e) return;
  const secs = seccionesFotos(datos()); const i = secs.findIndex(s => s.sid === sid); const j = i + paso;
  if (i < 0 || j < 0 || j >= secs.length) return;
  update(ref(db, `${rutaDatos(e)}/secciones`), { [`${secs[i].sid}/orden`]: secs[j].orden ?? j, [`${secs[j].sid}/orden`]: secs[i].orden ?? i });
}
export function moverFoto(fid, paso) {
  const e = state.estudio; if (!e) return;
  const f = datos().items?.[fid]; if (!f) return;
  const lista = seccionesFotos(datos()).find(s => s.sid === f.seccion)?.fotos || [];
  const i = lista.findIndex(x => x.fid === fid); const j = i + paso;
  if (j < 0 || j >= lista.length) return;
  update(ref(db, `${rutaDatos(e)}/items`), { [`${fid}/orden`]: lista[j].orden ?? j, [`${lista[j].fid}/orden`]: lista[i].orden ?? i });
}

// ── Fotos ──
const leerComoURL = f => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => mal(r.error); r.readAsDataURL(f); });
const cargarImagen = src => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('no es una imagen')); i.src = src; });
// JPEG con el lado mayor de 1600 px como máximo
async function comprimir(file) {
  const img = await cargarImagen(await leerComoURL(file));
  const k = Math.min(1, MAX_LADO / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { src: c.toDataURL('image/jpeg', 0.8), w: c.width, h: c.height };
}
export async function subirFotos(sid, files) {
  const e = state.estudio; if (!e || !files?.length) return;
  e.fotosSrc ??= {};
  let base = Date.now(); let n = 0;
  for (const f of [...files]) {
    try {
      const c = await comprimir(f);
      const fecha = f.lastModified ? fechaLocal(new Date(f.lastModified)) : hoyISO();
      const r = push(ref(db, `${rutaDatos(e)}/items`), { seccion: sid, orden: base++, pie: '', fecha, w: c.w, h: c.h });
      e.fotosSrc[r.key] = c.src;
      set(ref(db, `${rutaFotos(e)}/${r.key}`), { src: c.src }).catch(err => showToast(`${f.name}: ${err.message}`, { error: true })); // sin esperar: sin señal no contesta y las demás no entraban
      n++;
    } catch (err) { showToast(`${f.name}: ${err.message}`); }
  }
  if (n) showToast(`${n} ${n === 1 ? 'foto agregada' : 'fotos agregadas'}`);
  render();
}
export function setFoto(fid, campo, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaDatos(e)}/items/${fid}`), { [campo]: String(valor ?? '').trim() || null });
}
export function quitarFoto(fid) {
  const e = state.estudio; if (!e || !confirm('¿Quitar esta foto?')) return;
  remove(ref(db, `${rutaDatos(e)}/items/${fid}`)); remove(ref(db, `${rutaFotos(e)}/${fid}`));
  if (e.fotoMarcar === fid) e.fotoMarcar = null;
}

// ── Números sobre la foto ──
// Modo marcar: se elige la foto (y el número: uno ya usado en la sección o el siguiente) y se toca donde va
export function marcarFoto(fid) { const e = state.estudio; if (!e) return; e.fotoMarcar = e.fotoMarcar === fid ? null : fid; e.marcaN = null; render(); }
export function elegirNumeroMarca(n) { const e = state.estudio; if (e) { e.marcaN = Number(n) || null; render(); } }
export function tocarFoto(ev, fid) {
  const e = state.estudio; if (!e || e.fotoMarcar !== fid) return;
  const f = datos().items?.[fid]; if (!f) return;
  const r = ev.currentTarget.getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)); const y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
  const seccion = seccionesFotos(datos()).find(s => s.sid === f.seccion);
  const n = e.marcaN || siguienteMarca(seccion);
  push(ref(db, `${rutaDatos(e)}/items/${fid}/marcas`), { n, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  e.marcaN = n;
}
export function quitarMarca(ev, fid, mid) {
  ev?.stopPropagation?.();
  const e = state.estudio; if (!e) return;
  remove(ref(db, `${rutaDatos(e)}/items/${fid}/marcas/${mid}`));
}

// ── Para el Word: cada foto dibujada con sus números y la fecha, esquinas redondeadas (JPEG) ──
const NAVY = '#0b3a66';
export async function imagenFotoWord(src, foto, fecha) {
  const img = await cargarImagen(src);
  const k = Math.min(1, 1400 / img.naturalWidth);
  const W = Math.round(img.naturalWidth * k); const H = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const rad = Math.round(Math.min(W, H) * 0.025);
  g.save(); g.beginPath(); g.roundRect(0, 0, W, H, rad); g.clip(); g.drawImage(img, 0, 0, W, H); g.restore();
  const r = Math.max(14, Math.round(W * 0.028));
  for (const m of foto.marcas || []) {
    const x = m.x * W; const y = m.y * H;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = NAVY; g.fill(); g.lineWidth = Math.max(2, r * 0.18); g.strokeStyle = '#fff'; g.stroke();
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(r * 1.1)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(m.n), x, y + r * 0.05);
  }
  if (fecha) {
    const fs = Math.max(11, Math.round(W * 0.026)); g.font = `${fs}px sans-serif`;
    const tw = g.measureText(fecha).width; const pw = tw + fs; const ph = fs * 1.5; const px = W - pw - fs * 0.6; const py = H - ph - fs * 0.6;
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.roundRect(px, py, pw, ph, fs * 0.3); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(fecha, px + pw / 2, py + ph / 2);
  }
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
  return { png: new Uint8Array(await blob.arrayBuffer()), ext: 'jpeg', ancho: W, alto: H };
}

// ── Quitar las fotos al cerrar el caso (pedido del equipo: no llenar la base; las fotos ya van en el Word del memo) ──
// clave: la de la campaña o 'reclamo' (como en Seguimiento FT)
const estudioDeCaso = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id]?.estudio : state.campanas?.[clave]?.casos?.[id]?.ft?.estudio) || {};
const rutaEstudioCaso = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}/estudio` : `campanas/${clave}/casos/${id}/ft/estudio`);
export const fotosGuardadasCaso = (clave, id) => Object.keys(estudioDeCaso(clave, id).fotos?.items || {}).length;
export async function quitarFotosCaso(clave, id, { alCerrar = false } = {}) {
  const est = estudioDeCaso(clave, id);
  const n = Object.keys(est.fotos?.items || {}).length; if (!n) return false;
  const sinWord = !est.memo?.descargado;
  const msg = `${alCerrar ? 'El caso quedó cerrado. ' : ''}¿Quitar de la app las ${n} ${n === 1 ? 'foto' : 'fotos'} del memo para liberar espacio?\n\n`
    + (sinWord ? 'OJO: el memo de este caso no se ha descargado: las fotos solo están en la app y se perderían.' : `Ya van en el Word del memo (descargado el ${est.memo.descargado.fecha.split('-').reverse().join('/')}).`);
  if (!confirm(msg)) return false;
  const base = clave === 'reclamo' ? `fotosEstudio/reclamo/${id}` : `fotosEstudio/${clave}/${id}`;
  await remove(ref(db, base));
  await remove(ref(db, `${rutaEstudioCaso(clave, id)}/fotos`));
  await update(ref(db, rutaEstudioCaso(clave, id)), { fotosQuitadas: { fecha: hoyISO(), por: state.sesionUsuario?.nombre || '', n } });
  showToast(`${n} ${n === 1 ? 'foto quitada' : 'fotos quitadas'} de la app`);
  return true;
}
