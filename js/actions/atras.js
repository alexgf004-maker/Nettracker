// Botón Atrás del teléfono (o del navegador), tecla Esc y volver a la misma pantalla al recargar.
// La app es una sola página: sin esto, Atrás saca de ella. Mientras haya algo abierto o no se esté en Inicio se mantiene
// una entrada de más en el historial; al tocar Atrás se cierra lo de encima, se vuelve a la pantalla anterior o a Inicio.
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { alRedibujar, render } from '../views/render.js';

const encima = () => [...document.querySelectorAll('.modal-overlay, .mas-overlay, .camp-arch.abierto .camp-velo')].pop() || null;
const volver = () => document.querySelector('header .back-btn');
const dentro = () => !!state.sesionUsuario && (!!encima() || state.menuPerfil || !!volver() || state.tab !== 'dashboard');

// Cierra la ventana de encima con su propio botón (o como si se tocara afuera). true si había algo encima
function cerrarEncima() {
  if (state.menuPerfil) { window.toggleMenuPerfil(); return true; }
  const v = encima(); if (!v) return false;
  const x = v.querySelector('.modal-cerrar, button[aria-label="Cerrar"], button[title="Cerrar"]');
  if (x) x.click(); else if (v.onclick) v.click(); // sin ninguno de los dos (análisis en curso) hay que esperar
  return true;
}

let guardia = false;
const poner = () => { if (dentro() && !guardia) { history.pushState({ cpt: 1 }, ''); guardia = true; } };
function atras() {
  guardia = false;
  if (!state.sesionUsuario) return;
  const ficha = encima() ? null : document.querySelector('.estr-volver');
  if (ficha) ficha.click(); else if (!cerrarEncima()) {
    const b = volver();
    if (b) b.click(); else if (state.tab === 'levantamiento' && state.levId) (state.lev?.picker ? window.cerrarPickerLev() : state.lev?.sel || (state.lev?.hoja && state.lev.hoja !== 'marcar') ? window.setHojaLev('marcar') : window.cerrarLevantamiento()); else if (document.querySelector('.dib-movil')) window.volverDib(true); else if (state.tab === 'validaciones' && state.valView !== 'lista') window.setValView(state.valView === 'form' ? 'detalle' : 'lista'); else if (state.tab !== 'dashboard') window.switchTab('dashboard'); else showToast('Toca Atrás otra vez para salir');
  }
  poner();
}

// ── Recargar deja en la misma pantalla ──
const CLAVE = 'cpt_pantalla';
const CAMPOS = ['tab', 'areaFiltro', 'campanaClave', 'campanaVista', 'expedienteId', 'expedienteVista', 'view', 'editId', 'editEqId', 'instTab'];
function recordar() {
  if (!state.sesionUsuario || !state.datosListos) return;
  try { sessionStorage.setItem(CLAVE, JSON.stringify({ quien: state.sesionUsuario.nombre, ft: state.ftEdit ? [state.ftEdit.clave, state.ftEdit.id] : null, ...Object.fromEntries(CAMPOS.map(k => [k, state[k] ?? null])) })); } catch (e) { /* sin almacenamiento */ }
}
let restaurada = false;
function restaurar() {
  if (restaurada || !state.sesionUsuario || !state.datosListos) return;
  restaurada = true;
  const recarga = performance.getEntriesByType?.('navigation')[0]?.type === 'reload' || document.wasDiscarded;
  let p = null; try { p = recarga ? JSON.parse(sessionStorage.getItem(CLAVE)) : null; } catch (e) { /* nada */ }
  if (!p || p.quien !== state.sesionUsuario.nombre) return;
  // Un formulario a medio llenar no se puede recuperar: se vuelve a su lista. Lo que ya no existe tampoco
  const v = p.view === 'detalle' && state.records.some(r => r.id === p.editId) ? 'detalle' : p.view === 'equipo_detalle' && state.equipos.some(e => e.id === p.editEqId) ? 'equipo_detalle' : 'lista';
  Object.assign(state, Object.fromEntries(CAMPOS.filter(k => p[k] !== null && p[k] !== undefined).map(k => [k, p[k]])), { view: v, editId: v === 'detalle' ? p.editId : null, editEqId: v === 'equipo_detalle' ? p.editEqId : null });
  if (!state.reclamos?.[state.expedienteId]) state.expedienteId = null;
  if (p.ft && (p.ft[0] === 'reclamo' ? state.reclamos?.[p.ft[1]] : state.campanas?.[p.ft[0]]?.casos?.[p.ft[1]])) window.abrirFT(...p.ft);
  render();
}

export function iniciarAtras() {
  addEventListener('popstate', atras);
  alRedibujar(() => { restaurar(); recordar(); poner(); });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || ev.defaultPrevented || !state.sesionUsuario) return;
    if (state.menuPerfil || encima()) { ev.preventDefault(); ev.stopImmediatePropagation(); cerrarEncima(); }
  }, true);
}
