// render(): arma la pantalla completa según el estado
import { conMemoria } from '../domain/memoria.js';
import { renderCorregirCodigo } from './corregir-codigo.js';
import { state } from '../state.js';
import { renderCarga } from './carga.js';
import { renderDashboard } from './dashboard.js';
import { renderInstalaciones } from './instalaciones.js';
import { renderInventario } from './inventario.js';
import { renderDescargaBloque } from './descargas.js';
import { renderAyudaInstalar, renderBottomNav, renderHeader, renderHeaderSolo } from './layout.js';
import { renderRespaldo } from './respaldo.js';
import { renderCuentasAutorizadas, renderEsperaAutorizacion, renderLogin, renderMantenimiento } from './login.js';
import { renderMapa } from './mapa.js';
import { modalFirma, renderFirmasMemo } from './firma.js';
import { ftParaAviso, retirosParaAviso, renderAlertaRetiros, renderCondicionModal, renderGlobalSearch, renderImportModal, renderMantModal, renderDanioModal, renderRevisionModal, renderSelectorModal } from './modals.js';
import { renderHistorial } from './historial.js';
import { renderPorEnviar } from '../actions/conexion.js';
import { renderDescargaModal, renderRetiroBloque, renderRetiroModal } from './retiro.js';
import { renderCasoModal, renderConfigCartas, renderDocsModal, renderImportListados } from './casos.js';
import { renderEquipoFechaModal, renderProgramacionModal } from './fechas.js';
import { renderImportMultModal, renderMultModal } from './multiplicadores.js';
import { renderGraficasModal } from './graficas.js';
import { renderAnalisisReclamo, renderGraficar } from './analisis-reclamo.js';
import { nuevoGraficar } from '../actions/analisis-reclamo.js';
import { renderAnalisisModal, renderProcesando, renderRecorteModal, renderResultadoModal } from './resultados.js';
import { renderFT } from './ft.js';
import { renderCasoFT } from './caso-ft.js';
import { renderEstudio } from './estudio.js';
import { renderCampanas, renderRequerimientos } from './trabajo.js';
import { renderCasoExterno, renderDespachoRemediciones } from './remediciones.js';
import { renderCorreoFT, renderCorreoPaso } from './correo-ft.js';
import { renderPlanillasContratista } from './planillas-contratista.js';
import { renderDespachoReclamos, renderMedicionFuera, renderNuevoReclamo, renderPuntoReclamo, renderReclamos } from './expedientes.js';
import { renderValidaciones } from './validaciones.js';
import { renderDibujar } from './dibujo.js';
import { renderLevantamientos } from './levantamiento.js';
import { renderControl, renderControlReclamo } from './control.js';
import { renderPronostico } from './pronostico.js';
import { renderArreglo, renderHistorialRed, renderNotaRed } from './historial-red.js';
import { renderSolicitudAlim } from './solicitud-alim.js';
import { renderResumenMes } from './resumen-mes.js';
import { renderEscaner } from './escaner.js';
import { renderPorFirmar } from './por-firmar.js';
import { renderAgendaDia } from './agenda-dia.js';
import { renderTelefono, renderVisitas } from './visitas.js';
import { renderRecibidos } from './archivos-recibidos.js';
import { renderAsignarFecha } from './asignar-fecha.js';
import { renderClaseA } from './clase-a.js';
import { renderTraerCasos } from './traer-casos.js';
import { renderCodigos, renderHojaCodigo } from './codigos-cpt.js';
import { renderTrabajoDT } from './trabajo-dt.js';
import { renderPermisoCerrado, renderPractica } from './practica.js';
import { puede, vePractica } from '../actions/practica.js';

export const TAB_VIEWS = {
  dashboard: renderDashboard,
  campanas: renderCampanas,
  reclamos: renderReclamos,
  requerimientos: renderRequerimientos,
  ft: renderFT,
  control: renderControl,
  red: renderHistorialRed,
  firmar: renderPorFirmar,
  codigos: renderCodigos,
  traer: renderTraerCasos, // desde los menús de Control de casos y Seguimiento FT
  agenda: renderAgendaDia,
  visitas: renderVisitas,
  telefono: renderTelefono,
  instalaciones: renderInstalaciones,
  inventario: renderInventario,
  validaciones: renderValidaciones,
  mapa: renderMapa,
  graficar: () => { const k = ['graficas', 'calculo'].find(x => !puede(x)); if (k) { state.tab = vePractica() ? 'practica' : 'dashboard'; state.permisoCerrado = k; return null; } state.graficar ??= nuevoGraficar(); return renderGraficar(); },
  practica: renderPractica,
  carga: renderCarga,
  dibujar: renderDibujar,
  levantamiento: renderLevantamientos,
};

// Funciones que se ejecutan después de cada redibujo (p. ej. volver a colocar el mapa del levantamiento, que no se
// reconstruye con el HTML)
const trasRender = [];
export const alRedibujar = fn => { trasRender.push(fn); };

// Redibuja toda la app a partir del estado. Cualquier handler que cambie
// el estado debe llamar render() al final.
let ultimaPantalla = null;
export const render = () => conMemoria(dibujar);
function dibujar() {
  const el = document.getElementById('app');
  if (!el) return;

  // Graficar sin entrar (sin señal en la compu): no depende de la sesión ni de los datos
  if (state.soloGraficar && !['graficas', 'calculo'].every(puede)) state.soloGraficar = false;
  const solo = state.soloGraficar; if (solo) state.tab = 'graficar';
  if (!solo) {
    if (!state.authListo) return; // todavía no se sabe si hay sesión: queda el "Cargando…" inicial

    if (state.modoMantenimiento && state.sesionUsuario && state.sesionUsuario.nombre !== 'David García') {
      renderMantenimiento(el);
      return;
    }

    // Cuenta sin autorizar (reglas nuevas): no se leen datos; espera a que el administrador la autorice
    if (state.sesionUsuario && state.sinAutorizacion) { renderEsperaAutorizacion(el); return; }

    // Con sesión, hasta que lleguen los datos se queda el "Cargando…" (así el inicio y el aviso se dibujan una sola vez)
    if (state.sesionUsuario && !state.datosListos) {
      if (!el.querySelector('.loading')) el.innerHTML = '<div class="loading"><div class="spinner"></div><div class="loading-text">Cargando...</div></div>';
      dispatchEvent(new Event('cpt-franja')); // pone en qué va
      return;
    }

    // Aviso al abrir la app (una vez por sesión): casos FT abiertos primero y retiros próximos
    if (state.sesionUsuario && !state.alertaDismissed && !state.showAlertaRetiros) {
      if (ftParaAviso().length || retirosParaAviso().length) { state.showAlertaRetiros = true; state.alertaDismissed = true; }
    }

    if (!state.sesionUsuario) {
      renderLogin(el);
      return;
    }
  }

  // La pantalla de un caso FT reemplaza a la que la abrió; si se va a otra pestaña, se cierra
  if (state.ftEdit && state.ftEdit.tab !== state.tab) state.ftEdit = null;
  // La del análisis de una medición también (y va encima de la del caso)
  if (state.analisisReclamo && state.analisisReclamo.tab !== state.tab) state.analisisReclamo = null;
  // Y la del estudio, encima de la del reclamo o del caso que la abrió
  if (state.estudio && state.estudio.tab !== state.tab) state.estudio = null;

  // Si el encargado cierra algo que está abierto, se sale de ahí
  if (state.tab === 'practica' && !vePractica()) state.tab = 'dashboard';
  if (state.estudio && !puede('estudio')) state.estudio = null;
  if (state.analisisReclamo && !puede('graficas') && !puede('calculo')) state.analisisReclamo = null;

  let html = solo ? renderHeaderSolo() : renderHeader();
  if (state.cuentasAut) html += renderCuentasAutorizadas();
  if (state.respaldo) html += renderRespaldo();
  if (state.historial) html += renderHistorial();
  if (state.showRetiroModal) html += renderRetiroModal();
  if (state.porEnviarAntes) html += renderPorEnviar();
  if (state.retiroBloque) html += renderRetiroBloque();
  if (state.showDescargaModal) html += renderDescargaModal();
  if (state.descargaBloque) html += renderDescargaBloque();
  if (state.showImportModal) html += renderImportModal();
  if (state.showMantModal) html += renderMantModal();
  if (state.showCondicionModal) html += renderCondicionModal();
  if (state.showRevisionModal) html += renderRevisionModal();
  if (state.showDanioModal) html += renderDanioModal();
  if (state.showSelector) html += renderSelectorModal();
  if (state.escaner) html += renderEscaner(); // encima del selector de equipos
  if (state.showGlobalSearch) html += renderGlobalSearch();
  if (state.showImportListados) html += renderImportListados();
  if (state.casoEdit) html += renderCasoModal();
  if (state.docsModal) html += renderDocsModal();
  if (state.multEdit) html += renderMultModal();
  if (state.importProgramacion) html += renderProgramacionModal();
  if (state.ayudaInstalar) html += renderAyudaInstalar();
  if (state.equipoFecha) html += renderEquipoFechaModal();
  if (state.asignarFecha) html += renderAsignarFecha();
  if (state.claseA) html += renderClaseA(); // encima de la del equipo de un caso, que también lo pide
  if (state.importMult) html += renderImportMultModal();
  if (state.resultadoEdit) html += renderResultadoModal();
  if (state.firmasMemo) html += renderFirmasMemo();
  if (state.firmaInsp?.memo) html += modalFirma(state.firmaInsp.memo.sub, { nombre: state.firmaInsp.memo.nombre });
  if (state.analisisTXT) html += renderAnalisisModal();
  if (state.recorteTXT) html += renderRecorteModal(); // encima de la vista previa del análisis
  if (state.controlReclamo) html += renderControlReclamo();
  if (state.pronostico) html += renderPronostico();
  if (state.arregloRed) html += renderArreglo();
  if (state.notaRed) html += renderNotaRed();
  if (state.solicitudAlim) html += renderSolicitudAlim();
  if (state.resumenMes) html += renderResumenMes();
  if (state.tab === 'codigos' && state.codigos?.hoja && !state.estudio) html += renderHojaCodigo();
  if (state.correoFT) html += renderCorreoFT();
  if (state.correoPaso) html += renderCorreoPaso();
  if (state.planillasContr) html += renderPlanillasContratista();
  if (state.showConfigCartas) html += renderConfigCartas();
  if (state.nuevoReclamo) html += renderNuevoReclamo();
  if (state.corregirCodigo) html += renderCorregirCodigo();
  if (state.puntoReclamo) html += renderPuntoReclamo();
  if (state.medicionFuera) html += renderMedicionFuera();
  if (state.trabajoDT) html += renderTrabajoDT();
  if (state.recibidos) html += renderRecibidos();
  if (state.permisoCerrado) html += renderPermisoCerrado();
  if (state.despachoReclamos) html += renderDespachoReclamos();
  if (state.despachoRemediciones) html += renderDespachoRemediciones();
  if (state.casoExterno) html += renderCasoExterno();
  if (state.graficas) html += renderGraficasModal(); // encima de los demás (se abre desde Resultados o Seguimiento FT)
  if (state.procesando) html += renderProcesando(); // análisis de TXT en curso

  const tabView = state.estudio ? renderEstudio : state.analisisReclamo ? renderAnalisisReclamo : state.ftEdit ? renderCasoFT : TAB_VIEWS[state.tab];
  if (tabView) {
    let out;
    try { out = tabView(); } catch (err) {
      // Si una pantalla falla con datos inesperados, se avisa en vez de dejar la app sin responder
      console.error(err);
      out = `<div class="content"><div class="alert-banner alert-red">No se pudo mostrar esta pantalla (${String(err?.message || err).replace(/[<>&]/g, '')}). Vuelve atrás o recarga; si sigue pasando, avísale al administrador.</div></div>`;
    }
    if (out === null) return dibujar(); // la vista cambió el estado (p. ej. registro borrado)
    html += out;
  }

  if (state.showAlertaRetiros) html += renderAlertaRetiros();
  if (!solo) html += renderBottomNav();

  // La animación de entrada solo al cambiar de pantalla: si se redibuja la misma (llegan datos, cada letra de un
  // buscador, marcar algo) no se repite, para que no parpadee
  // En la compu, abrir la ficha de un equipo o de una instalación al lado de la lista no es otra pantalla (no se repite la animación)
  const alLado = ((state.tab === 'inventario' && ['lista', 'equipo_detalle'].includes(state.view)) || (state.tab === 'instalaciones' && ['lista', 'detalle'].includes(state.view))) && matchMedia('(min-width: 1024px)').matches;
  const pantalla = [state.tab, state.tab === 'practica' ? `${state.practica?.vista}/${state.practica?.leccion}/${state.practica?.codigo}` : '', state.estudio ? `estudio/${state.estudio.id}/${state.estudio.paso}/${state.estudio.doc}` : '', state.analisisReclamo?.id, alLado ? 'lista' : state.view, state.valView, state.campanaClave, state.campanaVista, alLado ? '' : state.editEqId, state.invVista, state.ftEdit ? `${state.ftEdit.id}/${matchMedia('(min-width: 1024px)').matches ? '' : state.ftEdit.vista}` : '', state.tab === 'reclamos' && state.expedienteId ? `${state.expedienteId}/${state.expedienteVista}` : ''].join('|');
  const mismaPantalla = pantalla === ultimaPantalla;
  el.classList.toggle('quieto', mismaPantalla);
  ultimaPantalla = pantalla;
  // Campo en el que se está escribiendo: se conserva lo escrito (aún sin guardar), el foco y el cursor
  const activo = document.activeElement;
  const lugar = activo && el.contains(activo) && (activo.id ? { id: activo.id } : mismaPantalla ? lugarCampo(el, activo) : null);
  const enEdicion = lugar && /^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName) && !activo.classList.contains('search-input')
    ? { valor: activo.value, antes: activo.defaultValue, sucio: 'defaultValue' in activo && activo.value !== activo.defaultValue, ini: activo.selectionStart, fin: activo.selectionEnd } : null;
  // Las ventanas y tablas con su propio desplazamiento (p. ej. el análisis del reclamo) volvían al inicio con cada
  // cambio (pedido del equipo): se guarda dónde estaban y, si es la misma pantalla, se devuelven ahí
  const desplazados = mismaPantalla ? posicionesDesplazamiento(el) : [];
  // Un menú ⋯ abierto sigue abierto si la pantalla se redibuja sola (llegan datos de otra persona): antes se cerraba al ir a tocarlo.
  // Al elegir algo o tocar fuera se cierra igual (general.js)
  const menus = mismaPantalla ? clavesMenus(el).filter(([, d]) => d.open).map(([k]) => k) : [];
  el.innerHTML = html;
  if (menus.length) clavesMenus(el).forEach(([k, d]) => { if (menus.includes(k)) d.open = true; });
  restaurarDesplazamiento(el, desplazados);
  if (enEdicion) {
    const nuevo = lugar.id ? document.getElementById(lugar.id) : camposComo(el, lugar.clave)[lugar.n];
    if (nuevo && el.contains(nuevo)) {
      if (enEdicion.sucio && nuevo.tagName !== 'SELECT' && (lugar.id || nuevo.defaultValue === enEdicion.antes)) nuevo.value = enEdicion.valor;
      nuevo.focus({ preventScroll: true });
      try { if (enEdicion.ini !== null && enEdicion.ini !== undefined) nuevo.setSelectionRange(enEdicion.ini, enEdicion.fin); } catch { /* fecha, número… no tienen cursor */ }
    }
  }
  el.dataset.view = state.tab === 'validaciones' ? 'val-' + state.valView : state.view; // el CSS de PC ajusta el ancho según la vista

  trasRender.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });

  // Restore focus to search input if one was active
  const activeSearch = el.querySelector('input.search-input[data-active="true"]');
  if (activeSearch) {
    activeSearch.focus();
    const len = activeSearch.value.length;
    activeSearch.setSelectionRange(len, len);
  }
}

// Un campo sin id se reconoce por lo que hace (su oninput u onchange dice de qué dato es) y cuál es entre los iguales: sin
// esto, si llegaban datos de otra persona mientras se escribía en él, se perdían el cursor y lo escrito. Si su dato cambió (la
// app lo corrigió: sn-103 → SN-103), manda el dato
const claveCampo = c => [c.getAttribute('oninput'), c.getAttribute('onchange'), c.placeholder, c.type].join('|');
const camposComo = (el, clave) => [...el.querySelectorAll('input, textarea, select')].filter(c => !c.id && claveCampo(c) === clave);
function lugarCampo(el, c) { if (!c.getAttribute('oninput') && !c.getAttribute('onchange')) return null; const clave = claveCampo(c); return { clave, n: camposComo(el, clave).indexOf(c) }; }

const clavesMenus = el => [...el.querySelectorAll('details.ctl-reportes, details.menu-sale')].map((d, i) => [`${d.className}#${i}`, d]);
// Clave de un elemento con desplazamiento: sus clases y cuántos iguales hay antes (estable entre un dibujo y el siguiente)
function clavesDesplazables(el) {
  const vistos = {};
  return [...el.querySelectorAll('div, section, table, tbody, ul')].map(e => {
    const base = e.tagName + '.' + e.className;
    vistos[base] = (vistos[base] || 0) + 1;
    return [base + '#' + vistos[base], e];
  });
}
function posicionesDesplazamiento(el) {
  return clavesDesplazables(el).filter(([, e]) => e.scrollTop > 0 || e.scrollLeft > 0).map(([k, e]) => [k, e.scrollTop, e.scrollLeft]);
}
function restaurarDesplazamiento(el, lista) {
  if (!lista.length) return;
  const nuevos = new Map(clavesDesplazables(el));
  lista.forEach(([k, top, left]) => { const e = nuevos.get(k); if (e) { e.scrollTop = top; e.scrollLeft = left; } });
}
