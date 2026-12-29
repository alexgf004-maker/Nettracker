// Práctica y permisos. Va después de los demás: envuelve las acciones que se pueden cerrar a cada compañero
import { abrirLeccion, cerrarAvisoPermiso, cerrarLeccion, clasificarRegistro, conPermiso, descargarMedicionPractica, elegirRespuesta, marcarRegistro, otroEjercicio, practicarPermiso, revisarEjercicio, setBloqueo, setBloqueos, setVePractica, setRespuesta, siguienteLeccion, usarCodigoPractica, verExplicacion, verPractica, verSolucion } from '../actions/practica.js';
import { state } from '../state.js';
import { render } from '../views/render.js';

Object.assign(window, { abrirLeccion, cerrarAvisoPermiso, cerrarLeccion, clasificarRegistro, descargarMedicionPractica, elegirRespuesta, marcarRegistro, otroEjercicio, practicarPermiso, revisarEjercicio, setBloqueo, setBloqueos, setVePractica, setRespuesta, siguienteLeccion, usarCodigoPractica, verExplicacion, verPractica, verSolucion });
window.verPersonaPractica = nombre => { state.practica = { ...(state.practica || {}), persona: nombre }; render(); };
window.pedirCodigoPractica = () => { state.practica.pideCodigo = !state.practica.pideCodigo; render(); document.getElementById('pra-codigo')?.focus(); };

// Qué permiso pide cada acción. Un análisis ya hecho es ver sus gráficas; uno nuevo es calcular
const deAnalisis = (id, op) => { const r = state.records.find(x => x.id === id); return (op?.parcial ? r?.analisisParcial : r?.analisisReclamo) ? 'graficas' : 'calculo'; };
const PIDEN = {
  calculo: ['analizarTXT', 'analizarArchivos', 'recalcularTXT', 'subirTXTRemedicionFT', 'quitarRemedicionFT', 'subirTXTRemedicionRE', 'subirTXTCasoFT'],
  graficas: ['verGraficas', 'verGraficaRemedicionFT'],
  estudio: ['abrirEstudio'],
  memos: ['abrirSolicitud', 'descargarMemo', 'descargarInformeNoProcedente', 'exportarInformeExpediente', 'exportarBorradorInforme',
    'abrirAnotar', 'abrirMemoSuelto', 'abrirTraer', 'abrirUltimo', 'agregarAlCodigo', 'anularPide', 'deshacerCodigos', 'firmarMemoSuelto', 'generarCodigos', 'noLlevanCodigo', 'recuperarCodigo', 'sacarDelCodigo', 'siLlevaCodigo', 'soltarCodigo', 'yaSeHizo'],
};
Object.entries(PIDEN).forEach(([k, lista]) => lista.forEach(n => { window[n] = conPermiso(() => k, window[n]); }));
window.abrirAnalisisReclamo = conPermiso(deAnalisis, window.abrirAnalisisReclamo);
// El paso Memo del estudio también, y abrirlo directo en un documento pide los dos
window.irPasoEstudio = conPermiso(paso => (paso === 'memo' ? 'memos' : ''), window.irPasoEstudio);
window.estudioReclamo = conPermiso((id, ir) => ['estudio', ir ? 'memos' : ''], window.estudioReclamo);
window.estudioCasoFT = conPermiso((clave, id, ir) => ['estudio', ir ? 'memos' : ''], window.estudioCasoFT);
