// Traer los casos del equipo desde el MCI y el Control general (pantalla views/traer-casos.js)
import { abrirTraerCasos, deshacerTraer, elegirTraer, guardarTraer, informeAntes, leerTraer, otrosArchivosTraer, salioFTAntes, setFebAntes, verGrupoTraer, verTodasTraer } from '../actions/traer-casos.js';

Object.assign(window, { abrirTraerCasos, deshacerTraer, elegirTraer, guardarTraer, informeAntes, leerTraer, otrosArchivosTraer, salioFTAntes, setFebAntes, verGrupoTraer, verTodasTraer });
