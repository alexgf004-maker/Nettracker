// Graficar sin entrar: en la compu no queda nada guardado y sin señal la app no puede abrir los datos, pero un TXT recién
// descargado del equipo se grafica igual, porque todo se calcula en el dispositivo. No muestra ningún dato de los casos.
// Solo se ofrece sin señal y donde la última persona que entró puede graficar (Práctica, permisos)
import { state } from '../state.js';
import { alRedibujar, render } from '../views/render.js';
import { puede } from './practica.js';

const CLAVE = 'cpt_graficar';
export const puedeSoloGraficar = () => { try { return localStorage.getItem(CLAVE) === '1'; } catch (e) { return false; } };
export function soloGraficar() { if (!puedeSoloGraficar()) return; state.login = null; state.soloGraficar = true; render(); window.scrollTo(0, 0); }
// Con los datos ya abiertos sigue en Graficar con la misma medición; si no, vuelve a la entrada
export function salirSoloGraficar() { state.soloGraficar = false; if (!state.datosListos) state.tab = 'dashboard'; render(); window.scrollTo(0, 0); }

export function iniciarSoloGraficar() {
  alRedibujar(() => {
    if (state.soloGraficar || !state.sesionUsuario || !state.datosListos || state.bloqueos === null || state.bloqueos === undefined) return;
    const v = puede('graficas') && puede('calculo') ? '1' : '0'; try { if (localStorage.getItem(CLAVE) !== v) localStorage.setItem(CLAVE, v); } catch (e) { /* sin espacio */ }
  });
}
Object.assign(window, { soloGraficar, salirSoloGraficar, puedeSoloGraficar });
