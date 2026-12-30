// Lo que se guarda en el teléfono para trabajar sin señal. Los datos que la app trae al abrir los guarda js/data/sync.js; aquí
// se bajan además, solos y de uno en uno, las mediciones, TXT y dibujos de los casos abiertos (domain/visitas.js), y se
// lleva la cuenta para "Guardado en este teléfono" y "Para visitar".
import { bovedaAbierta, esTelefono, guardar, guardados, hayBoveda, leer, podar } from '../data/boveda.js';
import { guardarYa } from '../data/sync.js';
import { hoyLocal } from '../domain/trabajo.js';
import { paraElTelefono } from '../domain/visitas.js';
import { copiaDe, db, leerYGuardar, ref } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { alRedibujar, render } from '../views/render.js';
import { hayConexion } from './conexion.js';

const PREFIJOS = ['series/', 'archivosReclamo/', 'archivosRemedicion/', 'archivosEstudio/', 'dibujosDatos/', 'fotosMemo/']; const DIAS = 7; // lo que se abrió y no es de un caso abierto
const CADA = 3 * 60000;
export const guardaEnTelefono = () => hayBoveda() && esTelefono();

let indice = null; let deQuien = ''; // ruta → marca de lo que ya está guardado
async function leerIndice() {
  const p = bovedaAbierta()?.perfil || ''; if (indice && deQuien === p) return indice;
  const hay = new Set(await guardados()); const g = (await leer('_indice'))?.valor || {};
  indice = Object.fromEntries(Object.entries(g).filter(([k]) => hay.has(k))); deQuien = p; return indice;
}
export const yaGuardada = m => !m || indice?.[m.ruta] === m.marca;
// ¿También están los archivos de la app? (sw.js). En local y en las pruebas no hay service worker: no se pregunta
async function appGuardada() {
  if (!navigator.serviceWorker || /^(localhost|127\.)/.test(location.hostname)) return true;
  try { const c = await caches.open('cpt-meta-v1'); const r = await c.match(new URL('_meta', new URL('./', location.href)).href); return !!(r && (await r.json()).juego); } catch (e) { return false; }
}
const apuntar = x => { state.telefono = { ...(state.telefono || {}), ...x }; if (['telefono', 'visitas'].includes(state.tab)) render(); };

let corriendo = false; let ultima = 0; let reloj = null;
export async function guardarParaSalir(pedido = false) {
  if (corriendo || !bovedaAbierta() || !state.datosListos || !state.sesionUsuario) return;
  corriendo = true; ultima = Date.now();
  try {
    const app = await appGuardada(); const quiere = paraElTelefono(state, hoyLocal()); const ix = await leerIndice(); const conPin = !!bovedaAbierta()?.conPin;
    const faltan = [...quiere].filter(([ruta, marca]) => ix[ruta] !== marca); const total = quiere.size; let mal = 0;
    apuntar({ app, conPin, total, faltan: faltan.length, corriendo: faltan.length > 0 && !state.datosGuardados });
    if (state.datosGuardados || !hayConexion()) return; // sin señal solo se cuenta
    for (const [ruta, marca] of faltan) {
      if (!hayConexion() || !bovedaAbierta() || deQuien !== bovedaAbierta().perfil) break;
      try { await leerYGuardar(ref(db, ruta)); ix[ruta] = marca; } catch (e) { mal++; console.warn(e); if (e?.name === 'QuotaExceededError') { state.errorGuardar = 'El dispositivo no tiene espacio.'; break; } if (mal > 3) break; }
      apuntar({ faltan: [...quiere].filter(([r, m]) => ix[r] !== m).length });
    }
    for (const r of Object.keys(ix)) if (!quiere.has(r)) delete ix[r];
    if (faltan.length || pedido) await guardar('_indice', ix); await podar(PREFIJOS, new Set(quiere.keys()), DIAS);
  } catch (e) { console.warn(e); } finally {
    corriendo = false; apuntar({ corriendo: false });
    if (state.telefono.app === false && hayConexion()) { clearTimeout(reloj); reloj = setTimeout(() => { reloj = null; guardarParaSalir(); }, 20000); } // la app aún se está bajando
  }
}
export function iniciarTelefono() {
  if (!hayBoveda()) return;
  // En la compu no se baja nada por adelantado (la red de la oficina es lenta); solo se quita lo que se abrió hace días
  if (!esTelefono()) { let hecho = false; alRedibujar(() => { if (hecho || !state.datosListos || !bovedaAbierta()) return; hecho = true; podar(PREFIJOS, new Set(), DIAS).catch(e => console.warn(e)); }); return; }
  alRedibujar(() => { if (!state.datosListos || reloj || corriendo) return; const falta = Math.max(state.datosGuardados ? 300 : 3000, ultima ? ultima + CADA - Date.now() : 0); reloj = setTimeout(() => { reloj = null; guardarParaSalir(); }, falta); });
}
// "Actualizar ahora"
export async function actualizarTelefono() {
  if (!hayConexion() || state.datosGuardados) return showToast('No hay señal: se actualiza solo cuando vuelva.');
  apuntar({ corriendo: true }); navigator.serviceWorker?.controller?.postMessage({ tipo: 'actualizar' });
  await guardarYa(); await guardarParaSalir(true);
  showToast(state.errorGuardar || (state.telefono?.faltan ? 'Faltó algo por guardar. Prueba con mejor señal.' : 'Todo guardado en este teléfono'), { error: !!(state.errorGuardar || state.telefono?.faltan) });
}
export function abrirTelefono() { state.menuPerfil = false; window.switchTab('telefono'); window.scrollTo(0, 0); }

// Una medición para la hoja de visita: la del teléfono si es la misma que está en la base; si no, se trae
export async function traerMedicion(m) {
  if (bovedaAbierta()) { await leerIndice(); if (yaGuardada(m)) { const g = await leer(m.ruta); if (g) return copiaDe(g.valor); } }
  return null;
}
