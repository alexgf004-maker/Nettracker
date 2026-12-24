// Handlers del levantamiento de red en campo
import * as a from '../actions/levantamiento.js';

['crearLevantamiento', 'abrirLevantamiento', 'cerrarLevantamiento', 'eliminarLevantamiento', 'guardarDatoLev', 'marcarAqui', 'setLev', 'abrirVanoLev', 'verPuntoLev', 'deshacerUltimoLev', 'deshacerMovidaLev',
  'borrarPuntoLev', 'alturaPuntoLev', 'agregarEstructuraLev', 'agregarEstructuraEscritaLev', 'quitarEstructuraLev', 'agregarTrafoLev', 'agregarTrafoEscritoLev', 'quitarTrafoLev', 'conductorVanoLev', 'setVanoAcomLev', 'setHojaLev', 'guardarScrollLev', 'abrirPickerLev', 'cerrarPickerLev', 'elegirLev', 'elegirPuntoLev', 'alturaYCerrarLev', 'sumarAcometidaLev', 'seguirDesdeLev', 'unirConLev', 'moverAGpsLev', 'datoPuntoLev', 'seccionarPuntoLev', 'datoVanoLev', 'borrarVanoLev', 'pasarADibujarLev', 'descargarKmlLev', 'inspVanoLev', 'marcaVanoLev', 'inspPuntoLev', 'marcaPuntoLev', 'copiarHallazgosLev', 'toggleInspLev']
  .forEach(n => { window[n] = a[n]; });

a.instalarMapaLev();
