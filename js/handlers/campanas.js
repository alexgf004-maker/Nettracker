// Handlers de la precampaña (importar listados, completar datos, editar casos)
import {
  abrirCaso, abrirImportListados, cerrarCaso, completarCoordenadasBase, cerrarImportListados, exportarListado, exportarMapa, guardarCaso, guardarImportListados,
  leerListadosEnte, limpiarImportListados, procesarListados, subirArchivoCampana,
} from '../actions/campanas.js';
import {
  abrirConfigCartas, abrirDocumentos, cargarLogo, cargarPortada, cerrarConfigCartas, cerrarDocumentos, desmarcarPaso, excluirTodos, generarDocumentos,
  guardarConfigCartas, marcarPaso, toggleExcluirCaso,
} from '../actions/documentos.js';
import { ajustarCodigosSistema, abrirMultiplicador, cambiarMultiplicador, crearValidacionTap, cerrarImportMultiplicadores, cerrarMultiplicador, exportarMultiplicadores, exportarListadoAMedir, exportarPorValidar, guardarImportMultiplicadores, guardarMultiplicador, importarMultiplicadores, procesarMultiplicadores, usarHistorico } from '../actions/multiplicadores.js';
import { abrirEquipoFecha, asignarEquipo, asignarFecha, buscarEquipoFecha, cerrarEquipoFecha, cerrarProgramacion, copiarFecha, elegirEquipoFecha, enviarFechaADespachos, exportarFecha, exportarProgramacion, guardarProgramacion, importarProgramacion, procesarProgramacion, setDatoFecha, setFechaTab } from '../actions/fechas.js';
import { subirTXTCasoFT, abrirResultado, analizarArchivos, analizarTXT, cerrarAnalisis, cerrarGraficas, cerrarResultado, exportarAnalisis, exportarCuadroResumen, exportarSeries, guardarAnalisis, guardarResultado, recalcularTXT, verGraficas, corregirInstalacionBT, corregirDatoMedicion, descargarTXTCorregido, descargarCorregidosAnalisis, corregirArchivosTXT, abrirRecorte, cerrarRecorte, verMasRecorte, setRecorte, aplicarRecorte, bajarRecortado } from '../actions/resultados.js';
import { separarExtremos, separarCorriente, agregarComboReclamo, limpiarComboReclamo, limpiarGraficar, quitarComboReclamo, restablecerZoomReclamo, setZoomReclamo, redibujarGraficas, verConCortes, verEventoReclamo, verTodosEventos, verVariableReclamo, masValoresReclamo, toggleSerieComboReclamo } from '../actions/analisis-reclamo.js';
import { abrirRecorteTablaReclamo, aplicarRecorteTablaReclamo, bajarRecortadoReclamo, bajarTXTRecortadoReclamo, abrirAnalisisReclamo, subirTXTRemedicionRE, cargarTXTReclamo, confirmarCargaReclamo, quitarCargaReclamo, cerrarAnalisisReclamo, guardarAnalisisReclamo, quitarRecorteReclamo, recorteDelZoomReclamo, setParamReclamo, setRecorteReclamo, setTapReclamo, setVistaReclamo, subirTXTReclamo, setFechaContratista } from '../actions/analisis-reclamo.js';
import { exportarArmonicosReclamo, exportarTensionReclamo } from '../actions/excel-reclamo.js';
import { exportarBorradorInforme, exportarInformeExpediente } from '../actions/informe.js';
import { abrirFirma, agregarItemInspeccion, borrarFirma, cerrarFirma, firmaFin, firmaInicio, firmaMover, generarFormularioInspeccion, guardarFirma, guardarInspeccion, limpiarFirma, marcarInspeccion, quitarItemInspeccion } from '../actions/inspeccion.js';
import { grafAbajo, grafArriba, grafMover, grafSalir, navAbajo, navArriba, navMover } from '../views/grafica-tiempo.js';
import { abrirPlanillasContratista, bajarTXTPlanillas, cerrarPlanillasContratista, copiarTablaPlanillas, copiarValorPlanilla, quitarCorreccionPlanilla, recortarParaPlanillas, setCorreccionPlanilla, subirExcelContratista } from '../actions/planillas-contratista.js';
import { abrirCorreoPaso, abrirEnCorreoPaso, cerrarCorreoPaso, copiarAsuntoPaso, copiarCorreoPaso, marcarCorreoPaso, setCorreoPaso } from '../actions/correos-caso.js';
import { abrirCorreoFT, abrirEnCorreoFT, bajarGraficaFT, cerrarCorreoFT, copiarAsuntoFT, copiarCorreoFT, copiarGraficaFT, setCorreoFT } from '../actions/correo-ft.js';
import { abrirTrabajoDT, cerrarTrabajoDT, guardarTrabajoDT, marcarCorreoCierre, marcarTrabajoDT, quitarCorreoCierre, quitarTrabajoDT, setTrabajoDT, sinTrabajosDT } from '../actions/trabajos-dt.js';
import { abrirCasoExterno, despacharRemedicionReclamo, abrirDespachoRemediciones, cerrarCasoExterno, cerrarDespachoRemediciones, enviarRemedicionesADespachos, guardarCasoExterno, marcarDespachoRemedicion, setCasoExterno, setDespachoRemedicion } from '../actions/remediciones.js';
import { abrirDespachoReclamos, cerrarDespachoReclamos, enviarReclamosADespachos, marcarDespachoReclamo, setDespachoReclamo } from '../actions/expedientes.js';
import { abrirMedicionFuera, abrirPuntoReclamo, archivosMedicionFuera, cerrarMedicionFuera, cerrarPuntoReclamo, desvincularPuntoReclamo, guardarMedicionFuera, registrarPuntoReclamo, setMedicionFuera, setNombrePunto, vincularPuntoReclamo } from '../actions/expedientes.js';
import { guardarMismoCaso, abrirCorregirCodigo, abrirExpediente, cerrarCorregirCodigo, guardarCodigoCorregido, marcarInstCodigo, setCodigoCorrecto, abrirNuevoReclamo, cerrarExpediente, cerrarNuevoReclamo, completarCoordenadasReclamo, eliminarExpediente, guardarDatoExpediente, guardarNuevoReclamo, leerCorreoNuevoReclamo, registrarInstalacionReclamo, setCampoNuevoReclamo, setExpedienteVista, estudioReclamo, verPuntoReclamo, verSeccionInspeccion } from '../actions/expedientes.js';
import { generarMCIDesdeArchivo, llenarCuadroDesdeArchivo } from '../actions/reportes.js';
import { abrirFilaFNE, cerrarFNE, copiarFilaFNE, copiarFNE, devolverAConstruccion, fechaFNE, guardarFNE, guardarRI, irAFNE, marcarFNE, pasarAFNE, quitarFNE, responderFNE, setFilaFNE, subirFNE } from '../actions/fne.js';
import { abrirFTDeCuadre, quitarDeCuadre, setInicioFT, quitarRemedicionFT, datoRemedicionFT, irASubirMedicionFT, ordenarControlPor, verEtapaControl, verGrupoControl, verPronostico, cerrarPronostico, setControlBuscar, abrirFT, agregarNotaFT, bajarKMLFT, setFTMes, setFTVista, cerrarFT, marcarAvisoFT, marcarPasoFT, quitarAvisoFT, quitarPasoFT, setCompensacionFT, setRemedicionFT, subirTXTRemedicionFT, verGraficaRemedicionFT, quitarFotosCerrado, marcarHitoFT, fechaHitoFT, quitarHitoFT, setSolucionFT, setControlFiltro, abrirControlReclamo, cerrarControlReclamo, verCasoFT, verPasoFT, verBitacoraFT, abrirSinRegistrarFT, editarSolucionFT, avisoFT, setFechaSinRegistrarFT, guardarSinRegistrarFT, estudioCasoFT, expedienteCasoFT, copiarAvanceFT, setMemoFT, fechaPasoFT } from '../actions/ft.js';
import { codigoConSistema } from '../domain/listados.js';
import { abrirEstudio, irPasoEstudio, verEstudio, agregarPuntoEstudio, agregarTrabajoCierre, cerrarEstudio, descargarMemo, quitarTrabajoCierre, setCierre, setTrabajoCierre, traerRecomendacionesCierre, marcarRecMemo, quitarPuntoEstudio, setEstudio, setFirmanteMemo, setMemo, setPuntoEstudio, setTapEstudio, subirTXTPunto, textoRecMemo, usarMedicionPunto, usarTapVecino, setIncluirPunto, setSimulacionMemo, setInformeNP, descargarInformeNoProcedente } from '../actions/estudio.js';
import * as fotosMemo from '../actions/fotos-memo.js';
import { dibujarCaso, elegirDibujoCaso, setDibujoCaso, volverAlMemo } from '../actions/plano-caso.js';
['agregarSeccionFoto', 'agregarAnexoFoto', 'setSeccionFoto', 'setLeyendaFoto', 'quitarSeccionFoto', 'moverSeccionFoto', 'moverFoto', 'subirFotos', 'setFoto', 'quitarFoto', 'marcarFoto', 'elegirNumeroMarca', 'tocarFoto', 'quitarMarca'].forEach(n => { window[n] = fotosMemo[n]; });
Object.assign(window, { abrirEstudio, irPasoEstudio, verEstudio, agregarPuntoEstudio, agregarTrabajoCierre, cerrarEstudio, descargarMemo, quitarTrabajoCierre, setCierre, setTrabajoCierre, traerRecomendacionesCierre, marcarRecMemo, quitarPuntoEstudio, setEstudio, setFirmanteMemo, setMemo, setPuntoEstudio, setTapEstudio, subirTXTPunto, textoRecMemo, usarMedicionPunto, usarTapVecino, setIncluirPunto, setSimulacionMemo, setInformeNP, descargarInformeNoProcedente });
import { state } from '../state.js';
Object.assign(window, { dibujarCaso, elegirDibujoCaso, setDibujoCaso, volverAlMemo });
import { htmlCalculo } from '../views/multiplicadores.js';
import { alRedibujar, render } from '../views/render.js';

Object.assign(window, {
  abrirImportListados, cerrarImportListados, leerListadosEnte, limpiarImportListados, procesarListados, guardarImportListados,
  subirArchivoCampana, completarCoordenadasBase, exportarListado, exportarMapa, abrirCaso, cerrarCaso, guardarCaso,
  abrirDocumentos, cerrarDocumentos, generarDocumentos, toggleExcluirCaso, excluirTodos, marcarPaso, desmarcarPaso,
  abrirConfigCartas, cerrarConfigCartas, guardarConfigCartas, cargarLogo, cargarPortada,
});
window.setDocsField = (k, v) => { state.docsForm[k] = v; };
window.setConfigCartasField = (k, v) => { state.configCartasForm[k] = v; };
window.quitarLogo = () => { state.configCartasForm.logo = ''; render(); };
window.quitarPortada = () => { state.configCartasForm.portada = ''; render(); };

window.setCasosFiltro = f => { state.casosFiltro = f; render(); };
window.setCasosTipo = t => { state.casosTipo = t; state.casosFiltro = 'todos'; render(); };
window.setCasosBusqueda = v => { state.casosBusqueda = v; render(); };
// Los campos de texto no redibujan para no perder el foco
window.setCasoField = (k, v) => { state.casoForm[k] = v; };
window.setCasoSistema = s => { state.casoForm.codigo = codigoConSistema(state.casoForm.codigo, s); render(); };

// Multiplicadores
Object.assign(window, { ajustarCodigosSistema, crearValidacionTap, cambiarMultiplicador, abrirMultiplicador, cerrarMultiplicador, guardarMultiplicador, usarHistorico, exportarMultiplicadores, exportarListadoAMedir, exportarPorValidar, importarMultiplicadores, procesarMultiplicadores, guardarImportMultiplicadores, cerrarImportMultiplicadores });
// Desde "Sigue ahora": a la pestaña que toca, con su filtro, y a la vista
window.irACampana = (v, filtro) => {
  if (v === 'casos') Object.assign(state, { casosTipo: 'todos', casosFiltro: filtro || 'todos' }); if (v === 'resultados') Object.assign(state, { resultadosTipo: 'CR', resultadosFiltro: filtro || 'todos' });
  window.setCampanaVista(v); const t = document.querySelector('.pasos-tabs'); if (t) window.scrollTo({ top: Math.max(0, t.getBoundingClientRect().top + window.scrollY - (document.querySelector('header')?.offsetHeight || 60) - 4), behavior: 'smooth' });
};
window.setCampanaVista = v => { state.campanaVista = v; state.campArchivos = ''; render(); };
window.setMedFiltro = f => { state.medFiltro = f; render(); };
window.verAvisosFecha = (clave, n) => { const k = `${clave}/${n}`; state.fechaAvisos = state.fechaAvisos === k ? '' : k; render(); };
window.cambiarDiasFecha = (clave, n) => { const k = `${clave}/${n}`; state.fechaCampos = state.fechaCampos === k ? '' : k; render(); };

// Archivos de la campaña: la hoja con lo que entra a la app y lo que sale (views/campana-piezas.js)
window.abrirArchivosCampana = clave => { state.campArchivos = state.campArchivos === clave ? '' : clave; render(); if (state.campArchivos) document.querySelector('.camp-hoja')?.focus({ preventScroll: true }); };
window.cerrarArchivosCampana = () => { if (!state.campArchivos) return; state.campArchivos = ''; render(); document.querySelector('.camp-arch [data-abre]')?.focus({ preventScroll: true }); };
// Las opciones que piden un archivo son <label>: con Enter o espacio también se abren
window.teclaArchivosCampana = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('label')) { e.preventDefault(); e.target.querySelector('input').click(); } };
// Al arrastrar un archivo sobre Archivos se abre la hoja, para soltarlo encima de lo que es
let sobreArchivos = 0;
document.addEventListener('dragover', e => {
  const b = e.target instanceof Element && e.target.closest('.camp-arch:not(.abierto) [data-abre]');
  if (!b) { clearTimeout(sobreArchivos); sobreArchivos = 0; } else sobreArchivos ||= setTimeout(() => { sobreArchivos = 0; if (b.isConnected) b.click(); }, 400);
});

// Pestañas de la campaña: si no caben con lo que les falta, se quita ese texto (data-corta); si aun así no caben (celular), se
// deslizan con la abierta a la vista (sin mover la que se deslizó a mano) y el borde se difumina del lado donde hay más.
// Lo mismo con las Fechas cuando son más de cuatro. Van en atributos y no en clases: al redibujar, el desplazamiento de cada
// elemento se busca por sus clases
const alCentro = (tira, e) => { if (tira.scrollWidth > tira.clientWidth) tira.scrollLeft = Math.max(0, e.offsetLeft - (tira.clientWidth - e.offsetWidth) / 2); };
const masPestanas = t => { t.toggleAttribute('data-antes', t.scrollLeft > 4); t.toggleAttribute('data-mas', t.scrollLeft + t.clientWidth < t.scrollWidth - 4); };
const acomodar = t => { t.removeAttribute('data-corta'); t.toggleAttribute('data-corta', t.scrollWidth > t.clientWidth + 1); masPestanas(t); };
const aLaVista = { tab: '', fecha: '' };
alRedibujar(() => {
  const tira = document.querySelector('.pasos-tabs'); const act = tira?.querySelector('.paso-tab.active'); const k = act ? `${state.campanaClave}/${state.campanaVista}` : '';
  if (tira) { acomodar(tira); tira.onscroll = () => masPestanas(tira); } if (k !== aLaVista.tab) { aLaVista.tab = k; if (act) { alCentro(tira, act); masPestanas(tira); } }
  const fechas = document.querySelector('.fecha-tabs'); const fecha = fechas?.querySelector('.activo'); const f = fecha ? `${k}/${state.fechaTab?.[state.campanaClave]}` : '';
  if (f !== aLaVista.fecha) { aLaVista.fecha = f; if (fecha) alCentro(fechas, fecha); }
});
addEventListener('resize', () => { const t = document.querySelector('.pasos-tabs'); if (t) acomodar(t); });
window.setMultFiltro = f => { state.multFiltro = f; render(); };
window.setResultadosFiltro = f => { state.resultadosFiltro = f; render(); };
window.setResultadosTipo = t => { state.resultadosTipo = t; state.resultadosFiltro = 'todos'; render(); };
window.setMultSelect = (k, v) => { cambiarMultiplicador(k, v); render(); };
// Mientras se escribe solo se actualiza el cálculo (y el estado automático), para no perder el foco
window.setMultField = (k, v) => {
  cambiarMultiplicador(k, v);
  const el = document.getElementById('mult-calculo');
  if (el) el.innerHTML = htmlCalculo(state.multForm, state.multEdit?.red);
  const est = document.getElementById('mult-estado');
  if (est && est.value !== (state.multForm.estado || '')) est.value = state.multForm.estado || '';
  const marca = document.getElementById('mult-estado-auto');
  if (marca) marca.hidden = !(state.multForm.auto || []).includes('estado');
};

// Fechas 1, 2 y 3
Object.assign(window, { setFechaTab, copiarFecha, asignarFecha, asignarEquipo, abrirEquipoFecha, cerrarEquipoFecha, elegirEquipoFecha, buscarEquipoFecha, setDatoFecha, exportarFecha, exportarProgramacion, enviarFechaADespachos, importarProgramacion, procesarProgramacion, guardarProgramacion, cerrarProgramacion });

// Resultados
Object.assign(window, { abrirRecorte, cerrarRecorte, verMasRecorte, setRecorte, aplicarRecorte, bajarRecortado, descargarTXTCorregido, descargarCorregidosAnalisis, corregirArchivosTXT, abrirResultado, cerrarResultado, guardarResultado, exportarCuadroResumen, analizarTXT, analizarArchivos, recalcularTXT, corregirInstalacionBT, corregirDatoMedicion, cerrarAnalisis, guardarAnalisis, exportarAnalisis });
window.setResultadoOpcion = (k, v) => { state.resultadoForm[k] = v; render(); };
window.setResultadoField = (k, v) => { state.resultadoForm[k] = v; };

// Seguimiento FT
Object.assign(window, { abrirFTDeCuadre, quitarDeCuadre, setInicioFT, ordenarControlPor, verEtapaControl, verGrupoControl, verPronostico, cerrarPronostico, setControlBuscar, abrirFT, bajarKMLFT, setFTMes, setFTVista, cerrarFT, marcarAvisoFT, quitarAvisoFT, marcarPasoFT, quitarPasoFT, setCompensacionFT, agregarNotaFT, setRemedicionFT, subirTXTRemedicionFT, verGraficaRemedicionFT, quitarFotosCerrado, marcarHitoFT, fechaHitoFT, quitarHitoFT, setSolucionFT, setControlFiltro, abrirControlReclamo, cerrarControlReclamo, generarMCIDesdeArchivo, llenarCuadroDesdeArchivo });
Object.assign(window, { abrirPlanillasContratista, bajarTXTPlanillas, cerrarPlanillasContratista, copiarTablaPlanillas, copiarValorPlanilla, quitarCorreccionPlanilla, recortarParaPlanillas, setCorreccionPlanilla, subirExcelContratista });
Object.assign(window, { abrirCorreoPaso, abrirEnCorreoPaso, cerrarCorreoPaso, copiarAsuntoPaso, copiarCorreoPaso, marcarCorreoPaso, setCorreoPaso });
Object.assign(window, { abrirCorreoFT, abrirEnCorreoFT, bajarGraficaFT, cerrarCorreoFT, copiarAsuntoFT, copiarCorreoFT, copiarGraficaFT, setCorreoFT });
Object.assign(window, { abrirTrabajoDT, cerrarTrabajoDT, guardarTrabajoDT, marcarCorreoCierre, marcarTrabajoDT, quitarCorreoCierre, quitarTrabajoDT, setTrabajoDT, sinTrabajosDT, abrirCasoExterno, despacharRemedicionReclamo, abrirDespachoRemediciones, cerrarCasoExterno, cerrarDespachoRemediciones, enviarRemedicionesADespachos, guardarCasoExterno, marcarDespachoRemedicion, setCasoExterno, setDespachoRemedicion });
Object.assign(window, { quitarRemedicionFT, datoRemedicionFT, irASubirMedicionFT, verCasoFT, verPasoFT, verBitacoraFT, abrirSinRegistrarFT, editarSolucionFT, avisoFT, setFechaSinRegistrarFT, guardarSinRegistrarFT, estudioCasoFT, expedienteCasoFT, copiarAvanceFT, setMemoFT, fechaPasoFT });
window.setFTNota = v => { state.ftNota = v; };

// Gráficas de voltaje y corriente
Object.assign(window, { subirTXTCasoFT, verGraficas, cerrarGraficas, exportarSeries, grafAbajo, grafArriba, grafMover, grafSalir, navAbajo, navArriba, navMover });

// Análisis de reclamos (macros Graficar y Armónicos)
Object.assign(window, { subirTXTRemedicionRE, abrirRecorteTablaReclamo, aplicarRecorteTablaReclamo, bajarRecortadoReclamo, bajarTXTRecortadoReclamo, confirmarCargaReclamo, quitarCargaReclamo, setRecorteReclamo, recorteDelZoomReclamo, quitarRecorteReclamo, abrirAnalisisReclamo, cerrarAnalisisReclamo, subirTXTReclamo, cargarTXTReclamo, setParamReclamo, setTapReclamo, setVistaReclamo, guardarAnalisisReclamo, setFechaContratista, exportarTensionReclamo, exportarArmonicosReclamo, exportarBorradorInforme, exportarInformeExpediente });

// Expedientes de reclamo
Object.assign(window, { abrirDespachoReclamos, cerrarDespachoReclamos, enviarReclamosADespachos, marcarDespachoReclamo, setDespachoReclamo });
Object.assign(window, { guardarMismoCaso, abrirCorregirCodigo, cerrarCorregirCodigo, guardarCodigoCorregido, marcarInstCodigo, setCodigoCorrecto });
Object.assign(window, { estudioReclamo, verPuntoReclamo, verSeccionInspeccion, abrirNuevoReclamo, cerrarNuevoReclamo, leerCorreoNuevoReclamo, setCampoNuevoReclamo, guardarNuevoReclamo, abrirExpediente, cerrarExpediente, setExpedienteVista, guardarDatoExpediente, completarCoordenadasReclamo, registrarInstalacionReclamo, eliminarExpediente, guardarInspeccion, marcarInspeccion, agregarItemInspeccion, quitarItemInspeccion, generarFormularioInspeccion, abrirFirma, cerrarFirma, firmaInicio, firmaMover, firmaFin, limpiarFirma, guardarFirma, borrarFirma });
Object.assign(window, { abrirPuntoReclamo, cerrarPuntoReclamo, setNombrePunto, registrarPuntoReclamo, vincularPuntoReclamo, desvincularPuntoReclamo, abrirMedicionFuera, cerrarMedicionFuera, setMedicionFuera, archivosMedicionFuera, guardarMedicionFuera });
Object.assign(window, { separarExtremos, separarCorriente, limpiarGraficar, setZoomReclamo, restablecerZoomReclamo, redibujarGraficas, verConCortes, verEventoReclamo, verTodosEventos, verVariableReclamo, masValoresReclamo, toggleSerieComboReclamo, agregarComboReclamo, quitarComboReclamo, limpiarComboReclamo });

Object.assign(window, { abrirFilaFNE, cerrarFNE, copiarFilaFNE, copiarFNE, devolverAConstruccion, fechaFNE, guardarFNE, guardarRI, irAFNE, marcarFNE, pasarAFNE, quitarFNE, responderFNE, setFilaFNE, subirFNE });
