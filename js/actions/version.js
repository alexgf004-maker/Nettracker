// Aviso de versión nueva: con la app abierta por horas (o días, instalada) no se enteraba de los cambios publicados.
// Compara la fecha de publicación de index.html con la de la página abierta, cada 30 min y al volver a la app
import { state } from '../state.js';

const CADA = 30 * 60000; let ultima = Date.now();
export async function revisarVersion() {
  ultima = Date.now();
  if (state.versionNueva) return;
  try {
    const r = await fetch('index.html', { method: 'HEAD', cache: 'no-store' }); const f = Date.parse(r.headers.get('last-modified') || '');
    if (r.ok && f && f - Date.parse(document.lastModified) > 1500) { state.versionNueva = true; window.dispatchEvent(new Event('cpt-franja')); }
  } catch (e) { /* sin señal */ }
}
export function vigilarVersion() {
  window.actualizarApp = () => location.reload();
  setInterval(revisarVersion, CADA);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultima > 5 * 60000) revisarVersion(); });
}
