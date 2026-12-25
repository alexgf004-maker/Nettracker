import * as acciones from '../actions/historial-red.js';
import { abrirSolicitud, cerrarSolicitud, descargarSolicitud, setSolicitud } from '../actions/solicitud-alim.js';

const { casosRed, interfazRed, ...handlers } = acciones;
Object.assign(window, handlers, { abrirSolicitud, cerrarSolicitud, descargarSolicitud, setSolicitud });
