// Respaldo de datos (solo el administrador): descarga toda la base en un archivo JSON que se puede volver a
// importar en la consola de Firebase (Realtime Database → ⋮ → Importar JSON), y muestra cuánto pesa cada parte.
import { db, get, ref, set } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { render } from '../views/render.js';
import { hoyLocal } from '../domain/trabajo.js';
import { isAdmin } from '../config.js';

// Nodos de primer nivel que usa la app ('pines' era el PIN viejo de 4 dígitos y ya no se usa)
export const NODOS_RESPALDO = ['analizadores', 'equipos', 'campanas', 'reclamos', 'archivosReclamo', 'archivosRemedicion', 'series',
  'validaciones', 'historialCargas', 'historialAccesorios', 'coordenadas', 'levantamientos', 'dibujos', 'dibujosDatos', 'memosEquipos', 'notasRed',
  'config', 'cuentas', 'autorizados', 'solicitudes', 'papelera'];

const bytes = v => (v === null || v === undefined ? 0 : new Blob([JSON.stringify(v)]).size);

async function leerTodo(alAvanzar) {
  const datos = {}; const tamanos = {}; const errores = [];
  for (const [i, n] of NODOS_RESPALDO.entries()) {
    alAvanzar?.(i, n);
    try { const s = await get(ref(db, n)); if (s.exists()) { datos[n] = s.val(); tamanos[n] = bytes(datos[n]); } else tamanos[n] = 0; }
    catch (e) { errores.push(`${n}: ${e.message || 'sin permiso'}`); }
  }
  return { datos, tamanos, errores };
}

export async function abrirRespaldo() {
  if (!isAdmin()) return;
  state.menuPerfil = false;
  state.respaldo = { cargando: true, avance: 0 };
  render();
  const r = await leerTodo(i => { if (state.respaldo) { state.respaldo.avance = i; render(); } });
  if (!state.respaldo) return; // se cerró mientras cargaba
  let ultimo = null;
  try { const s = await get(ref(db, 'config/respaldo')); ultimo = s.exists() ? s.val() : null; } catch (e) { /* sin dato */ }
  state.respaldo = { tamanos: r.tamanos, errores: r.errores, ultimo };
  respaldoDatos = r.datos;
  render();
}
let respaldoDatos = null;

export function cerrarRespaldo() { state.respaldo = null; respaldoDatos = null; render(); }

export async function descargarRespaldo() {
  if (!isAdmin() || !respaldoDatos) return;
  const fecha = hoyLocal();
  const blob = new Blob([JSON.stringify(respaldoDatos)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `respaldo-nettracker-${fecha}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  const marca = { fecha, por: state.sesionUsuario?.nombre || '' };
  try { await set(ref(db, 'config/respaldo'), marca); state.ultimoRespaldo = marca; if (state.respaldo) state.respaldo.ultimo = marca; } catch (e) { /* el archivo ya bajó */ }
  showToast('Respaldo descargado. Guárdalo en un lugar seguro: trae los datos de los clientes.');
  render();
}
