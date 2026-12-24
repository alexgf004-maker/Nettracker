import * as acciones from '../actions/historial-red.js';

const { casosRed, interfazRed, ...handlers } = acciones;
Object.assign(window, handlers);
