// Handlers del levantamiento de red en campo
import * as a from '../actions/levantamiento.js';
import '../actions/visitas.js';
import { elegirLevantamientoCaso, estudioDelLevantamiento, levantarRedCaso, puntoRedCaso } from '../actions/levantamiento-caso.js';

['crearLevantamiento', 'abrirLevantamiento', 'cerrarLevantamiento', 'eliminarLevantamiento', 'guardarDatoLev', 'marcarAqui', 'avisoGPS', 'setLev', 'abrirVanoLev', 'verPuntoLev', 'deshacerUltimoLev', 'deshacerMovidaLev',
  'borrarPuntoLev', 'bajadaTrafoLev', 'alturaPuntoLev', 'agregarEstructuraLev', 'agregarEstructuraEscritaLev', 'quitarEstructuraLev', 'agregarTrafoLev', 'agregarTrafoEscritoLev', 'quitarTrafoLev', 'conductorVanoLev', 'setVanoAcomLev', 'setHojaLev', 'guardarScrollLev', 'abrirPickerLev', 'cerrarPickerLev', 'elegirLev', 'elegirPuntoLev', 'alturaYCerrarLev', 'sumarAcometidaLev', 'seguirDesdeLev', 'unirConLev', 'moverAGpsLev', 'datoPuntoLev', 'seccionarPuntoLev', 'datoVanoLev', 'borrarVanoLev', 'pasarADibujarLev', 'descargarKmlLev', 'inspVanoLev', 'marcaVanoLev', 'inspPuntoLev', 'marcaPuntoLev', 'copiarHallazgosLev', 'toggleInspLev']
  .forEach(n => { window[n] = a[n]; });

Object.assign(window, { levantarRedCaso, elegirLevantamientoCaso, puntoRedCaso, estudioDelLevantamiento });
a.instalarMapaLev();
