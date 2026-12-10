// Estudio de varios puntos de BT (Fase 3): se guarda en el caso FT de la campaña (campanas/{clave}/casos/{id}/ft/estudio)
// o en el expediente del reclamo (reclamos/{id}/estudio). Los TXT de los puntos se guardan comprimidos aparte
// (archivosEstudio/…) y se leen al abrir el estudio. Un punto también puede usar una medición del reclamo ya analizada.
import { db, get, push, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { leerTension, tipoDeTXT } from '../domain/reclamo.js';
import { PLACAS_TAP } from '../domain/tap.js';
import { comprimir, descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';

// Dónde vive el estudio y sus archivos
export const rutaEstudio = e => (e.tipo === 'reclamo' ? `reclamos/${e.id}/estudio` : `campanas/${e.clave}/casos/${e.id}/ft/estudio`);
const rutaArchivos = (e, pid) => `archivosEstudio/${e.tipo === 'reclamo' ? 'reclamo/' + e.id : e.clave + '/' + e.id}/${pid}`;
// El estudio guardado (de la base, siempre al día)
export function datosEstudio(e = state.estudio) {
  if (!e) return null;
  return (e.tipo === 'reclamo' ? state.reclamos?.[e.id]?.estudio : state.campanas?.[e.clave]?.casos?.[e.id]?.ft?.estudio) || {};
}

const leerArchivo = file => new Promise((resolve, reject) => {
  const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsText(file);
});

// tipo: 'campana' | 'reclamo'; clave: la de la campaña (o 'reclamo'); id: caso o expediente
export async function abrirEstudio(tipo, clave, id, datos = {}) {
  state.estudio = { tipo, clave, id, codigo: datos.codigo || '', trafoCaso: datos.trafoCaso || '', lecturas: {}, cargando: true };
  state.ftEdit = null;
  render();
  const est = datosEstudio();
  // El transformador del caso se toma del caso la primera vez (se puede corregir)
  if (!est.trafoCaso && datos.trafoCaso) update(ref(db, rutaEstudio(state.estudio)), { trafoCaso: datos.trafoCaso });
  await Promise.all(Object.entries(est.puntos || {}).map(([pid, p]) => cargarLectura(pid, p)));
  if (state.estudio) state.estudio.cargando = false;
  render();
}
export function cerrarEstudio() { state.estudio = null; render(); }

// Lee el TXT de tensión de un punto (el suyo o el de la medición del reclamo que usa)
async function cargarLectura(pid, p) {
  const e = state.estudio; if (!e) return;
  try {
    let gz = null;
    if (p.archivo) gz = (await get(ref(db, rutaArchivos(e, pid)))).val()?.gz;
    else if (p.instId) gz = (await get(ref(db, `archivosReclamo/${p.instId}/tension`))).val()?.gz;
    if (!gz) return;
    const d = leerTension(await descomprimir(gz));
    if (state.estudio === e && d) e.lecturas[pid] = d;
  } catch (err) {
    showToast(`No se pudo leer el TXT de ${p.nombre || 'un punto'}: ${err.message}`);
  }
}

export function agregarPuntoEstudio(rol) {
  const e = state.estudio; if (!e) return;
  const nombres = { usuario: 'Usuario', transformador: e.trafoCaso || 'Transformador', muestra: 'P1' };
  push(ref(db, rutaEstudio(e) + '/puntos'), { rol, nombre: nombres[rol] || '', fases: 2, urbanidad: 'U', vll: 240, orden: Date.now() });
}
export function quitarPuntoEstudio(pid) {
  const e = state.estudio; if (!e) return;
  if (!confirm('¿Quitar este punto del estudio?')) return;
  remove(ref(db, `${rutaEstudio(e)}/puntos/${pid}`));
  remove(ref(db, rutaArchivos(e, pid)));
  delete e.lecturas[pid];
}
// Campos de un punto: rol, nombre, fases, urbanidad, kva, kvaSistema, vll, distancia, faseConexion, notas, tap…
export function setPuntoEstudio(pid, campo, valor) {
  const e = state.estudio; if (!e) return;
  const v = typeof valor === 'boolean' ? valor : String(valor ?? '').trim();
  update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { [campo]: v === '' ? null : v });
}

// TXT de tensión de un punto: se guarda comprimido y se lee al momento
export async function subirTXTPunto(pid, files) {
  const e = state.estudio; const f = files?.[0]; if (!e || !f) return;
  const texto = await leerArchivo(f);
  const d = leerTension(texto);
  if (!d || tipoDeTXT(texto) === null) return showToast(`${f.name} no es un TXT de tensión del ECAMEC`);
  await set(ref(db, rutaArchivos(e, pid)), { nombre: f.name, gz: await comprimir(texto) });
  await update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { archivo: f.name, instId: null });
  e.lecturas[pid] = d;
  showToast(`${f.name}: ${d.n} registros`);
  render();
}
// Usar una medición del reclamo ya analizada (su TXT ya está guardado)
export async function usarMedicionPunto(pid, instId) {
  const e = state.estudio; if (!e) return;
  if (!instId) { update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { instId: null }); delete e.lecturas[pid]; return render(); }
  await update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { instId, archivo: null });
  remove(ref(db, rutaArchivos(e, pid)));
  await cargarLectura(pid, { instId });
  if (!state.estudio?.lecturas[pid]) showToast('Esa medición no tiene guardado su TXT de tensión: analízala primero en el reclamo');
  render();
}

// Datos generales del estudio: trafoCaso, trafoVerificado, diagnostico, repotenciar, objetivo, tamanos, escenario/…, tap/…
export function setEstudio(campo, valor) {
  const e = state.estudio; if (!e) return;
  const v = typeof valor === 'boolean' ? valor : String(valor ?? '').trim();
  update(ref(db, rutaEstudio(e)), { [campo]: v === '' ? null : v });
}
// TAP del estudio: al elegir la red se llenan las placas
export function setTapEstudio(campo, valor, i = null) {
  const e = state.estudio; if (!e) return;
  const tap = { red: '', placas: ['', '', '', '', ''], actual: '', ...(datosEstudio().tap || {}) };
  if (campo === 'red') { tap.red = valor; tap.placas = (PLACAS_TAP[valor]?.v || [null, null, null, null, null]).map(x => (x ? String(x) : '')); }
  else if (campo === 'placa') { tap.placas = [...(tap.placas || [])]; tap.placas[i] = String(valor || '').trim(); }
  else tap[campo] = valor;
  update(ref(db, rutaEstudio(e)), { tap });
}
