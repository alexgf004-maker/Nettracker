// Apoyo para decidir: resumen del mes y costo de esperar (Control de casos), escanear la viñeta de un equipo, marcar los
// clase A, asignar de una vez los equipos de una Fecha y los archivos que se sueltan en cualquier pantalla
import { abrirOtraVezRecibido, cerrarRecibidos, dejarFueraRecibido, elegirArchivos, elegirRecibido, recibirArchivos, seguirRecibidos, verRecibidos, vigilarRecibidos } from '../actions/archivos-recibidos.js';
import { abrirAsignarFecha, cerrarAsignarFecha, guardarAsignarFecha, setAsignarFecha } from '../actions/asignar-fecha.js';
import { abrirClaseA, cerrarClaseA, guardarClaseA, marcarClaseA } from '../actions/clase-a.js';
import { abrirEscaner, buscarEscaner, cerrarEscaner, elegirEscaner, encenderCamara, linternaEscaner } from '../actions/escaner.js';
import { abrirResumenMes, cerrarResumenMes, copiarResumenMes, corregirResumenMes, moverResumenMes, setResumenMes } from '../actions/resumen-mes.js';
import { state } from '../state.js';
import { alRedibujar, render } from '../views/render.js';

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
alRedibujar(vigilarRecibidos);
Object.assign(window, { abrirOtraVezRecibido, cerrarRecibidos, dejarFueraRecibido, elegirArchivos, elegirRecibido, recibirArchivos, seguirRecibidos, verRecibidos });
Object.assign(window, { abrirAsignarFecha, cerrarAsignarFecha, guardarAsignarFecha, setAsignarFecha, abrirClaseA, cerrarClaseA, guardarClaseA, marcarClaseA });
Object.assign(window, { abrirResumenMes, anotarCosto, cerrarResumenMes, copiarResumenMes, corregirResumenMes, moverResumenMes, setResumenMes });
