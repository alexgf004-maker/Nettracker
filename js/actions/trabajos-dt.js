// Trabajos de un reclamo DT con mínimos bajos (ver js/domain/trabajos-dt.js): mandarlos, marcarlos hechos y quitarlos
import { db, push, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { render } from '../views/render.js';

const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
const guardados = id => state.reclamos?.[id]?.estudio?.cierre?.trabajos || {};
const ruta = tid => `estudio/cierre/trabajos/${tid}`;

// Nuevo (sin tid) o para corregirlo. n: la última medición analizada, que es la que lo motiva
export function abrirTrabajoDT(id, tid = '') {
  const e = listaExpedientes({ [id]: state.reclamos?.[id] }, state.records, hoyLocal())[0]; if (!e) return;
  const t = guardados(id)[tid] || {}; const n = [...e.resumen.mediciones].reverse().find(m => m.resultado)?.n || 1;
  state.trabajoDT = { id, tid, n: t.n || n, motivo: e.trabajosDT?.mandados?.motivo || 'Mínimos bajos', texto: t.texto || '', wo: t.wo || '', quien: t.quien || '', para: t.para || '', fecha: t.fecha || '' };
  render();
}
export function cerrarTrabajoDT() { state.trabajoDT = null; render(); }
export function setTrabajoDT(campo, valor) { if (state.trabajoDT) state.trabajoDT[campo] = valor; }

export async function guardarTrabajoDT() {
  const f = state.trabajoDT; if (!f) return;
  const v = k => String(f[k] || '').trim() || null;
  if (!v('texto')) return showToast('Escribe qué trabajo se manda a hacer');
  const tid = f.tid || push(ref(db, `reclamos/${f.id}/estudio/cierre/trabajos`)).key; const antes = guardados(f.id)[f.tid] || {};
  state.trabajoDT = null;
  await update(ref(db, 'reclamos/' + f.id), {
    [ruta(tid)]: { orden: Date.now(), ...antes, n: f.n, texto: v('texto'), wo: v('wo'), quien: v('quien'), para: v('para'), fecha: v('fecha') },
    'trabajosDT/mandados': { ...firma(), ...state.reclamos?.[f.id]?.trabajosDT?.mandados, motivo: v('motivo') },
  });
  showToast(f.tid ? 'Trabajo guardado' : 'Trabajo mandado: el reclamo sigue abierto hasta remedir');
  render();
}
export function marcarTrabajoDT(id, tid) {
  if (!confirm('¿Marcar este trabajo como hecho hoy? La fecha se puede cambiar después.')) return;
  update(ref(db, `reclamos/${id}/${ruta(tid)}`), { fecha: hoyLocal() }).then(() => showToast('Trabajo marcado como hecho'));
}
export function quitarTrabajoDT() {
  const f = state.trabajoDT; if (!f?.tid || !confirm('¿Quitar este trabajo? También se quita del memo de cierre.')) return;
  const quedan = Object.keys(guardados(f.id)).some(k => k !== f.tid);
  state.trabajoDT = null;
  update(ref(db, 'reclamos/' + f.id), { [ruta(f.tid)]: null, ...(quedan ? {} : { 'trabajosDT/mandados': null }) }).then(() => showToast('Trabajo quitado'));
  render();
}
// Se vieron los mínimos de la medición n y no hace falta mandar (más) trabajos
export function sinTrabajosDT(id, n) { update(ref(db, 'reclamos/' + id), { 'trabajosDT/sinTrabajos': { n, ...firma() } }).then(() => showToast('Anotado: no hacen falta trabajos')); }
