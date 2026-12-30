// Aviso de versión nueva: con la app abierta por horas (o días, instalada) no se enteraba de los cambios publicados.
// Compara la fecha de publicación de index.html con la de la página abierta, cada 30 min y al volver a la app
import { state } from '../state.js';
import { showToast } from '../ui.js';

// El service worker (sw.js) baja la versión nueva completa; se espera a que termine, como mucho lo que se diga
const bajarNueva = ms => new Promise(ok => {
  const sw = navigator.serviceWorker?.controller; if (!sw) return ok();
  const c = new MessageChannel(); c.port1.onmessage = ok; setTimeout(ok, ms); sw.postMessage({ tipo: 'actualizar' }, [c.port2]);
});

// La app abre con la versión guardada (sw.js) y la nueva llega unos segundos después. Si nadie ha tocado nada todavía, entra
// sola; si ya se está usando, solo avisa. Cada versión entra sola una vez: nunca se queda recargando
const SOLA = 30000; const CLAVE = 'cpt_version_sola'; let tocada = false;
const avisar = () => { state.versionNueva = true; window.dispatchEvent(new Event('cpt-franja')); };
function llegoNueva(juego) {
  let ya = true; try { ya = sessionStorage.getItem(CLAVE) === juego; sessionStorage.setItem(CLAVE, juego); } catch (e) { /* sin almacenamiento: solo avisa */ }
  if (ya || tocada || performance.now() > SOLA) avisar(); else location.reload();
}

const CADA = 30 * 60000; let ultima = Date.now();
export async function revisarVersion() {
  ultima = Date.now();
  if (state.versionNueva) return;
  try {
    const r = await fetch('index.html', { method: 'HEAD', cache: 'no-store' }); const f = Date.parse(r.headers.get('last-modified') || '');
    if (r.ok && f && f - Date.parse(document.lastModified) > 1500) { await bajarNueva(60000); avisar(); }
  } catch (e) { /* sin señal */ }
}
export function vigilarVersion() {
  ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(t => addEventListener(t, () => { tocada = true; }, { once: true, passive: true, capture: true }));
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.tipo === 'version-nueva') llegoNueva(e.data.juego); });
  window.actualizarApp = async () => { if (navigator.serviceWorker?.controller) showToast('Trayendo la versión nueva…'); await bajarNueva(30000); location.reload(); };
  setTimeout(revisarVersion, 20000); // con señal débil pudo abrir con la guardada
  setInterval(revisarVersion, CADA);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - ultima > 5 * 60000) revisarVersion(); });
}
