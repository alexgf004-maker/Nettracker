// Cierre de sesión por inactividad: si nadie usa la app en este dispositivo por 8 horas, la sesión se cierra
// y hay que volver a poner el PIN (así un teléfono o una compu olvidados no quedan abiertos con los datos).
import { state } from '../state.js';

export const HORAS_INACTIVIDAD = 8;
const LIMITE = HORAS_INACTIVIDAD * 3600 * 1000;
const CLAVE = 'cpt_actividad';

export function marcarActividad() {
  try { localStorage.setItem(CLAVE, String(Date.now())); } catch (e) { /* sin almacenamiento: no se vigila */ }
}

// true si hay registro de uso y pasaron más de 8 horas desde el último
export function sesionVencida() {
  try { const t = Number(localStorage.getItem(CLAVE)); return t > 0 && Date.now() - t > LIMITE; } catch (e) { return false; }
}

// Anota el uso (a lo más una vez por minuto) y revisa cada minuto y al volver a la app
export function vigilarInactividad(alVencer) {
  let ultima = 0;
  const marcar = () => { const n = Date.now(); if (n - ultima > 60000) { ultima = n; marcarActividad(); } };
  const revisar = () => { if (state.sesionUsuario && sesionVencida()) alVencer(); else if (state.sesionUsuario) marcar(); };
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, marcar, { passive: true, capture: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
  setInterval(revisar, 60000);
}
