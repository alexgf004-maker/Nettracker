// Cámara para escanear la viñeta de un equipo. Usa el lector de códigos del propio navegador (Android) o, si no trae, el
// de la app (js/lib/lector-codigos.min.js: iPhone y la compu). Al leer un código la cámara se apaga y queda la foto, para que
// el equipo en pantalla no cambie mientras se decide. Nada de lo que ve la cámara se guarda ni sale del teléfono.
import { equiposDelCodigo } from '../domain/escaner.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { alRedibujar, render } from '../views/render.js';

const video = Object.assign(document.createElement('video'), { muted: true, autoplay: true, playsInline: true }); video.setAttribute('playsinline', ''); video.setAttribute('muted', '');
const lienzo = document.createElement('canvas'); const dibujo = lienzo.getContext('2d', { willReadFrequently: true });
let camara = null; // lo que transmite la cámara
let turno = 0; // sube cada vez que se enciende o se apaga: lo que quedó a medias de antes se descarta

const enCelular = () => matchMedia('(pointer: coarse)').matches;
export function abrirEscaner(para = 'decidir') {
  state.escaner = { para, camara: 'apagada', linterna: null, foto: '', codigo: '', equipoId: null, parecidos: [], texto: '' }; state.showCrear = false;
  if (enCelular()) return encenderCamara();
  render(); document.getElementById('esc-texto')?.focus(); // en la compu: a mano o con lector de mano, que escribe y da Enter
}
export function cerrarEscaner() { apagar(); state.escaner = null; render(); }

function apagar() { turno++; camara?.getTracks().forEach(t => t.stop()); camara = null; video.srcObject = null; }

export async function encenderCamara() {
  apagar(); const mio = turno; const vigente = () => mio === turno && !!state.escaner; const queda = k => { state.escaner.camara = k; render(); };
  Object.assign(state.escaner, { camara: 'abriendo', linterna: null, foto: '', codigo: '', equipoId: null, parecidos: [] }); render();
  if (!navigator.mediaDevices?.getUserMedia) return queda('noHay');
  let s;
  try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }); } catch (err) { if (vigente()) queda(err?.name === 'NotAllowedError' ? 'sinPermiso' : 'noHay'); return; }
  if (!vigente()) return s.getTracks().forEach(t => t.stop());
  camara = s; video.srcObject = s; if (s.getVideoTracks()[0]?.getCapabilities?.().torch) state.escaner.linterna = false;
  queda('lista'); video.play().catch(() => {});
  try { const leer = await lector(); if (vigente()) buscar(vigente, leer); } catch { if (vigente()) { apagar(); queda('sinLector'); } }
}

export function linternaEscaner() {
  const e = state.escaner; const si = !e.linterna;
  camara?.getVideoTracks()[0]?.applyConstraints({ advanced: [{ torch: si }] }).then(() => { e.linterna = si; render(); }).catch(() => showToast('No se pudo encender la linterna'));
}

// Lo que se ve en el recuadro (no toda la imagen de la cámara: podría leer la viñeta de otro equipo que no se ve)
function recuadro() {
  const c = video.parentElement?.getBoundingClientRect(); const w = video.videoWidth; const h = video.videoHeight; if (!c?.width || !w) return null;
  const k = Math.max(c.width / w, c.height / h); const cw = Math.min(w, c.width / k); const ch = Math.min(h, c.height / k); const r = Math.min(1, 1280 / cw);
  lienzo.width = Math.round(cw * r); lienzo.height = Math.round(ch * r); dibujo.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, lienzo.width, lienzo.height); return lienzo;
}

const TIPOS = ['code_128', 'code_39', 'code_93', 'codabar', 'itf', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'qr_code', 'data_matrix'];
async function lector() {
  const hay = 'BarcodeDetector' in window ? await window.BarcodeDetector.getSupportedFormats().catch(() => []) : [];
  if (hay.includes('code_128') && hay.includes('code_39')) {
    const d = new window.BarcodeDetector({ formats: TIPOS.filter(t => hay.includes(t)) });
    const lejos = (x, c) => (x.boundingBox ? Math.hypot(x.boundingBox.x + x.boundingBox.width / 2 - c.width / 2, x.boundingBox.y + x.boundingBox.height / 2 - c.height / 2) : 0);
    return async () => { const c = recuadro(); return c ? (await d.detect(c)).sort((a, b) => lejos(a, c) - lejos(b, c)).map(x => x.rawValue).filter(Boolean) : []; };
  }
  const { leer } = await import('../lib/lector-codigos.min.js');
  const GIROS = [[0, 6, -6, 12, -12], [0, 18, -18, 24, -24], [0, 90, 82, 98]]; let vuelta = 0; // de lado o inclinada también se lee
  return async () => {
    const c = recuadro(); if (!c) return []; const { data } = dibujo.getImageData(0, 0, c.width, c.height); const gris = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < gris.length; i++) gris[i] = (data[i * 4] * 306 + data[i * 4 + 1] * 601 + data[i * 4 + 2] * 117) >> 10;
    return leer(gris, c.width, c.height, GIROS[vuelta++ % GIROS.length]);
  };
}

// Busca un código cuadro por cuadro. El de un equipo del inventario se acepta de una vez; otro, solo si sale igual cuatro
// veces (una lectura movida puede dar un número que no es)
async function buscar(vigente, leer) {
  let antes = ''; let veces = 0;
  while (vigente()) {
    const codigos = video.readyState >= 2 ? await leer().catch(() => []) : []; if (!vigente()) return;
    const suyo = codigos.find(c => equiposDelCodigo(state.equipos, c).iguales.length); const otro = codigos[0];
    if (otro && !suyo) { veces = otro === antes ? veces + 1 : 1; antes = otro; }
    if (suyo || veces >= 4) return leido(suyo || otro, lienzo.toDataURL('image/jpeg', 0.7));
    await new Promise(r => setTimeout(r, 130));
  }
}

function leido(codigo, foto = '') {
  apagar(); navigator.vibrate?.(60);
  const { iguales, parecidos } = equiposDelCodigo(state.equipos, codigo); const e = state.escaner;
  Object.assign(e, { camara: 'apagada', linterna: null, foto, codigo: String(codigo).trim(), equipoId: iguales.length === 1 ? iguales[0].id : null, parecidos: (iguales.length > 1 ? iguales : parecidos).map(x => x.id), texto: '' });
  render();
}
export function buscarEscaner(v) {
  if (!String(v).trim()) return showToast('Escribe la viñeta o la serie');
  const texto = () => document.getElementById('esc-texto'); texto()?.blur(); leido(v); if (!enCelular()) texto()?.focus(); // en la compu queda listo para el siguiente
}
export function elegirEscaner(id) { state.escaner.equipoId = id; render(); }

// La imagen de la cámara se vuelve a poner en su lugar cada vez que se redibuja la pantalla; si se salió, se apaga
alRedibujar(() => {
  if (!state.escaner) { if (camara) apagar(); return; }
  if (!camara) return;
  const caja = document.getElementById('esc-camara'); if (caja) { caja.prepend(video); if (video.paused) video.play().catch(() => {}); }
});
document.addEventListener('visibilitychange', () => {
  if (!state.escaner) return;
  if (document.hidden && camara) { apagar(); state.escaner.camara = 'pausa'; } else if (!document.hidden && state.escaner.camara === 'pausa') encenderCamara();
});
