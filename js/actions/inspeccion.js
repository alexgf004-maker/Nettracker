// Formulario de inspección del reclamo (reclamos/{id}/inspeccion): se guarda campo por campo al salir de cada uno.
// Tableros, transformadores secos y equipos dañados son listas con claves de push. Las firmas se dibujan en
// pantalla y se guardan como PNG pequeño; sin firma, el PDF deja la línea para firmar a mano.
import { db, push, ref, remove, update } from '../firebase.js';
import { state } from '../state.js';
import { abrirDoc, showToast } from '../ui.js';
import { buildFormularioInspeccion } from '../pdf/inspeccion.js';
import { medicionesExpediente } from '../domain/expedientes.js';
import { equiposMedicion, migracionInspeccion } from '../domain/inspeccion.js';
import { hoyLocal } from '../domain/trabajo.js';
import { configCartas } from './documentos.js';
import { render } from '../views/render.js';

const NUMERICOS = /(^|\/)(kvas\/\d|kva|tierra|vmin|vmax|monto|lect\/\w+)$/;
const rutaBase = id => `reclamos/${id}/inspeccion`;
// Antes de escribir, deja en el formato nuevo lo que se llenó con la primera versión del formulario
function migrar(id) {
  const c = migracionInspeccion(state.reclamos?.[id]?.inspeccion);
  if (c) update(ref(db, rutaBase(id)), c);
}

// ruta: 'fecha', 'subestacion/tap', 'tableros/{clave}/tierra'…
export function guardarInspeccion(id, ruta, valor) {
  let v = String(valor ?? '').trim();
  if (v && NUMERICOS.test(ruta)) {
    v = v.replace(',', '.').replace(/^\$/, '');
    if (Number.isNaN(Number(v))) return showToast('Escribe solo el número');
  }
  migrar(id);
  const cambios = { [ruta]: v === '' ? null : v };
  // Al cambiar el tipo de subestación, las conexiones y la construcción del tipo anterior ya no aplican
  if (ruta === 'subestacion/tipo') ['construccion', 'conexionPri', 'conexionPriOtra', 'conexionSec', 'conexionSecOtra'].forEach(k => { cambios['subestacion/' + k] = null; });
  update(ref(db, rutaBase(id)), cambios);
}

export function marcarInspeccion(id, ruta, marcado) {
  migrar(id);
  update(ref(db, rutaBase(id)), { [ruta]: marcado ? true : null });
}

export function agregarItemInspeccion(id, lista) {
  migrar(id);
  push(ref(db, `${rutaBase(id)}/${lista}`), { orden: Date.now() });
}

const NOMBRE_LISTA = { tableros: 'tablero', equipos: 'equipo', trafosSecos: 'transformador seco' };
export function quitarItemInspeccion(id, lista, clave) {
  if (!confirm(`¿Quitar este ${NOMBRE_LISTA[lista] || 'elemento'} de la inspección?`)) return;
  remove(ref(db, `${rutaBase(id)}/${lista}/${clave}`));
}

// ── Firma en pantalla ──
export function abrirFirma(id, rol) { state.firmaInsp = { id, rol, trazos: [] }; render(); }
export function cerrarFirma() { state.firmaInsp = null; render(); }

const lienzo = () => document.getElementById('firma-canvas');
// Los trazos se guardan en píxeles de pantalla; el lienzo toma el tamaño con que se ve (nítido en cualquier pantalla)
// En el teléfono vertical el recuadro se muestra acostado (girado 90°, para firmar con el teléfono de lado aunque la
// pantalla no gire; pedido del equipo): la misma condición que en styles.css
const acostado = () => window.matchMedia?.('(orientation: portrait) and (max-width: 700px)').matches;
function ajustar(c) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(c.offsetWidth * dpr)); const h = Math.max(1, Math.round(c.offsetHeight * dpr));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return dpr;
}
function punto(ev, c) {
  const r = c.getBoundingClientRect();
  // Acostado (girado 90° a la izquierda): el ancho del recuadro va de abajo hacia arriba en la pantalla y su alto,
  // de izquierda a derecha
  if (acostado()) return [r.bottom - ev.clientY, ev.clientX - r.left];
  return [ev.clientX - r.left, ev.clientY - r.top];
}
function trazar(ctx, trazos) {
  ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b2e3b';
  trazos.forEach(t => {
    ctx.beginPath(); t.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (t.length === 1) ctx.lineTo(t[0][0] + 0.1, t[0][1]);
    ctx.stroke();
  });
}
// Redibuja todo (si la pantalla se volvió a dibujar mientras firmaba, el lienzo nuevo llega en blanco)
function dibujar(c) {
  const dpr = ajustar(c);
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  trazar(ctx, state.firmaInsp?.trazos || []);
  c.dataset.listo = '1';
}
// Imagen de la firma recortada a lo dibujado (como máximo 600 × 240, igual que antes), para que en el PDF no
// quede pequeña aunque se haya firmado en toda la pantalla
export function imagenFirma(trazos) {
  const pts = trazos.flat(); const pad = 8;
  const x0 = Math.min(...pts.map(p => p[0])) - pad; const y0 = Math.min(...pts.map(p => p[1])) - pad;
  const w = Math.max(...pts.map(p => p[0])) + pad - x0; const h = Math.max(...pts.map(p => p[1])) + pad - y0;
  const k = Math.min(600 / w, 240 / h, 2);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(w * k)); out.height = Math.max(1, Math.round(h * k));
  const ctx = out.getContext('2d');
  ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
  trazar(ctx, trazos);
  return out.toDataURL('image/png');
}
export function firmaInicio(ev) {
  const f = state.firmaInsp; const c = lienzo(); if (!f || !c) return;
  ev.preventDefault(); c.setPointerCapture?.(ev.pointerId);
  f.dibujando = true; f.trazos.push([punto(ev, c)]); dibujar(c);
}
export function firmaMover(ev) {
  const f = state.firmaInsp; const c = lienzo(); if (!f?.dibujando || !c) return;
  ev.preventDefault();
  f.trazos[f.trazos.length - 1].push(punto(ev, c));
  dibujar(c);
}
export function firmaFin() { if (state.firmaInsp) state.firmaInsp.dibujando = false; }
export function limpiarFirma() { const f = state.firmaInsp; const c = lienzo(); if (!f) return; f.trazos = []; if (c) dibujar(c); }

export function guardarFirma() {
  const f = state.firmaInsp; const c = lienzo(); if (!f || !c) return;
  if (!f.trazos.some(t => t.length)) return showToast('Firma dentro del recuadro');
  const img = imagenFirma(f.trazos.filter(t => t.length));
  // El mismo recuadro firma los memos (firmas-memo.js): ahí se guarda también quién firmó
  if (f.memo) update(ref(db, f.memo.base), { img, nombre: document.getElementById('firma-nombre')?.value.trim() || null, fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
  else update(ref(db, rutaBase(f.id)), { [`firmas/${f.rol}/img`]: img });
  state.firmaInsp = null;
  showToast('Firma guardada');
  render();
}
export function borrarFirma(id, rol) {
  if (!confirm('¿Quitar esta firma? En el PDF quedará la línea para firmar a mano.')) return;
  update(ref(db, rutaBase(id)), { [`firmas/${rol}/img`]: null });
}

// Abre el formulario listo para imprimir o guardar como PDF
export function generarFormularioInspeccion(id) {
  const exp = state.reclamos?.[id]; if (!exp) return;
  const medicion = equiposMedicion(medicionesExpediente({ ...exp, id }, state.records, hoyLocal()), state.equipos);
  abrirDoc(buildFormularioInspeccion({ ...exp, id }, exp.inspeccion || {}, { inspector: state.sesionUsuario?.nombre || '', medicion, logo: configCartas().logo }), `Inspeccion-${String(exp.codigo || id).replace(/[^\w-]+/g, '_')}.html`);
}
