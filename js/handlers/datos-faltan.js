import { irADatosFaltan, llenarDatoFaltan, llenarFechaFaltan, responderFaltan, setDatoFaltan, verMasFaltan } from '../actions/datos-faltan.js';
import { abrirPrevisto, compararPrevistos, verMarcadorTap } from '../actions/previsto.js';

Object.assign(window, { abrirPrevisto, compararPrevistos, irADatosFaltan, llenarDatoFaltan, llenarFechaFaltan, responderFaltan, setDatoFaltan, verMarcadorTap, verMasFaltan });
