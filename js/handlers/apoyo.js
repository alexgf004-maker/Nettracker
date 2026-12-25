// Apoyo para decidir: resumen del mes y costo de esperar (Control de casos) y escanear la viñeta de un equipo
import { abrirEscaner, buscarEscaner, cerrarEscaner, elegirEscaner, encenderCamara, linternaEscaner } from '../actions/escaner.js';
import { abrirResumenMes, cerrarResumenMes, copiarResumenMes, corregirResumenMes, moverResumenMes, setResumenMes } from '../actions/resumen-mes.js';
import { state } from '../state.js';
import { render } from '../views/render.js';

function anotarCosto() { state.costoAnotar = !state.costoAnotar; render(); }
// Lo que se hace con el equipo escaneado: las mismas ventanas y pantallas de siempre
function accionEscaner(k, id) {
  cerrarEscaner();
  if (k === 'elegir') return window.pickEquipo(id);
  if (k === 'retirar') return window.openRetiroModal(id);
  if (k === 'descargar') return window.openDescargaModal(id);
  if (k === 'ver') return window.goToInstall(id);
  if (k === 'ficha') return window.goToEquipo(id);
  window.newInstallFromDash(); if (state.view === 'form') window.pickEquipo(id);
}
const setTextoEscaner = v => { state.escaner.texto = v; };
Object.assign(window, { abrirEscaner, accionEscaner, buscarEscaner, cerrarEscaner, elegirEscaner, encenderCamara, linternaEscaner, setTextoEscaner });
Object.assign(window, { abrirResumenMes, anotarCosto, cerrarResumenMes, copiarResumenMes, corregirResumenMes, moverResumenMes, setResumenMes });
