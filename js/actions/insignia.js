// Número en el ícono de la app instalada en la compu: lo atrasado y lo de hoy, igual que en Inicio (el navegador que no lo
// permite no hace nada). Solo se vuelve a contar cuando cambian los datos, el área o el día
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { pendientesInicio } from '../views/dashboard.js';
import { alRedibujar } from '../views/render.js';
import { areaVista } from '../views/trabajo.js';

let antes = [];
export function ponerInsignia() {
  if (!navigator.setAppBadge) return;
  const ahora = [state.sesionUsuario?.nombre, areaVista(), hoyLocal(), state.records, state.campanas, state.reclamos, state.seguimientoDesde];
  if (ahora.length === antes.length && ahora.every((v, i) => v === antes[i])) return;
  antes = ahora;
  const n = state.sesionUsuario ? pendientesInicio().filter(i => ['penal', 'riesgo', 'vencido', 'hoy'].includes(i.grupo)).length : 0;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
alRedibujar(ponerInsignia);
