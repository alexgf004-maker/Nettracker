// Header y menú de navegación (barra inferior en celular, menú lateral en PC)
import { franjaConexion } from '../actions/conexion.js';
import { franjaRecibidos } from './archivos-recibidos.js';
import { isAdmin, userArea, USUARIOS } from '../config.js';
import { state } from '../state.js';
import { iniciales } from './login.js';
import { LOGO_CHICO } from './logo.js';
import { mostrarInstalar } from '../actions/instalar.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { hayBoveda as guardaEnTelefono } from '../data/boveda.js';
import { vePractica } from '../actions/practica.js';
import { jsArg } from '../utils.js';

// Secciones del menú: [pestaña, nombre, ícono]
export const SECCIONES = [
  { titulo: null, items: [['dashboard', 'Inicio', 'home']] },
  { titulo: 'Casos', items: [['campanas', 'Campañas', 'campanas'], ['reclamos', 'Reclamos', 'reclamos'], ['requerimientos', 'Requerimientos', 'requerimientos'], ['ft', 'Seguimiento FT', 'ft'], ['control', 'Control de casos', 'escudo'], ['red', 'Historial de la red', 'capas'], ['firmar', 'Por firmar', 'archivo-editar'], ['codigos', 'Códigos CPT', 'etiqueta']] },
  { titulo: 'Campo', items: [['agenda', 'Agenda del día', 'ruta'], ['visitas', 'Para visitar', 'clipboard'], ['instalaciones', 'Instalaciones', 'instalaciones'], ['carga', 'Despachos', 'despachos'], ['inventario', 'Equipos', 'equipos'], ['levantamiento', 'Levantamiento', 'map-pin'], ['mapa', 'Mapa', 'mapa']] },
  { titulo: 'Análisis', items: [['graficar', 'Graficar', 'grafica'], ['dibujar', 'Dibujar', 'editar'], ['validaciones', 'Validación de TAP', 'validacion'], ['practica', 'Práctica', 'casco']] },
];
// En celular solo caben estas; el resto va en "Más"
export const PRINCIPALES = ['dashboard', 'campanas', 'reclamos'];

// Práctica solo la ve quien el encargado elija
const visibles = items => items.filter(([t]) => (t === 'practica' ? vePractica() : t !== 'visitas' || guardaEnTelefono())); // Para visitar: en la compu, desde Agenda del día
const todasLasPestanas = () => SECCIONES.flatMap(s => s.items);

export function renderHeader() {
  const showBack = state.estudio || state.tab === 'telefono' || state.tab === 'traer' || (state.tab === 'visitas' && state.visita) || (state.tab === 'red' && state.hred?.pila.length > (ladoALado() && !state.hred?.desde ? 1 : 0)) || (state.tab === 'firmar' && state.revMemo) || (state.tab === 'practica' && state.practica?.leccion) || state.analisisReclamo || state.ftEdit || state.view !== 'lista' || (state.tab === 'campanas' && state.campanaClave) || (state.tab === 'reclamos' && state.expedienteId) || (state.tab === 'carga' && state.cargaSubView !== 'historial');
  const titulo = todasLasPestanas().find(([t]) => t === state.tab)?.[1] || ({ telefono: 'Guardado en este teléfono', traer: 'Traer casos' }[state.tab] || '');
  const nombre = state.sesionUsuario?.nombre || '';

  return `<header>
    <div class="header-left">
      ${showBack ? `<button class="back-btn" onclick="goBack()" title="Volver"><i class="ic ic-chevron-left"></i></button>` : ''}
      <div class="logo-mark">${LOGO_CHICO}</div>
      <div>
        <div class="logo-text">CPT INNOVA</div>
        <div class="logo-sub"><i id="conn-dot" class="conn-dot"></i>${titulo || 'Calidad del Producto Técnico'}</div>
      </div>
    </div>
    <div class="header-right">
      <button class="icon-btn solo-compu" onclick="elegirArchivos()" title="Subir archivos (o suéltalos en cualquier pantalla)" aria-label="Subir archivos"><i class="ic ic-subir"></i></button>
      <button class="icon-btn" onclick="toggleGlobalSearch()" title="Buscar"><i class="ic ic-buscar"></i></button>
      <div class="perfil-menu-wrap">
      <button class="user-chip" onclick="toggleMenuPerfil()" title="Perfil">
        <span class="user-avatar">${iniciales(nombre)}</span>
        <span class="user-name">${nombre.split(' ')[0]}<small>${userArea()}</small></span>
      </button>
      ${state.menuPerfil ? `<div class="perfil-menu-fondo" onclick="toggleMenuPerfil()"></div><div class="perfil-menu">
        ${mostrarInstalar() ? '<button onclick="instalarApp()"><i class="ic ic-descargar"></i> Instalar app</button>' : ''}
        ${guardaEnTelefono() ? '<button onclick="abrirTelefono()"><i class="ic ic-guardar"></i> Guardado en este teléfono</button>' : ''}
        <button onclick="cerrarSesion()"><i class="ic ic-chevron-left"></i> Cambiar de perfil</button>
        ${isAdmin() ? '<button onclick="abrirCuentasAutorizadas()"><i class="ic ic-check"></i> Cuentas autorizadas</button>' : ''}
        ${isAdmin() ? '<button onclick="abrirRespaldo()"><i class="ic ic-descargar"></i> Respaldo de datos</button>' : ''}
        ${isAdmin() ? '<button onclick="abrirHistorial()"><i class="ic ic-reloj"></i> Eliminados y cambios</button>' : ''}
        ${isAdmin() ? `<div class="perfil-menu-t">Borrar PIN (si alguien lo olvidó)</div>${USUARIOS.filter(u => u.nombre !== nombre).map(u => `<button onclick="borrarPin(${jsArg(u.nombre)})">${u.nombre}</button>`).join('')}` : ''}
      </div>` : ''}
      </div>
    </div>
  </header><div id="franja-conexion" role="status">${franjaConexion()}</div>${franjaRecibidos()}`;
}

// Graficar sin entrar: sin menú, buscador ni perfil
export function renderHeaderSolo() {
  return `<header class="sin-menu"><div class="header-left"><button class="back-btn" onclick="salirSoloGraficar()" title="Volver"><i class="ic ic-chevron-left"></i></button><div class="logo-mark">${LOGO_CHICO}</div>
      <div><div class="logo-text">CPT INNOVA</div><div class="logo-sub">Graficar</div></div></div></header>
    <div id="franja-solo" role="status">${state.sesionUsuario && state.datosListos ? '<div class="franja az"><i class="ic ic-check"></i><span><b>Ya están los datos.</b> La medición sigue abierta al entrar.</span><button type="button" onclick="salirSoloGraficar()">Abrir la app</button></div>' : '<div class="franja gu"><i class="ic ic-info"></i><span>Sin entrar solo se grafica. Los casos se ven cuando haya señal.</span></div>'}</div>`;
}

function navBtn([tab, label, icono], extra = '') {
  const activo = state.tab === tab;
  return `<button class="nav-btn ${extra} ${activo ? 'active' : ''}" data-tab="${tab}" title="${label}" onclick="switchTab(${jsArg(tab)})">
      <i class="nav-icon ic ic-${icono}"></i><span class="nav-label">${label}</span>
    </button>`;
}

export function renderBottomNav() {
  const enMas = !PRINCIPALES.includes(state.tab);
  let html = '<nav class="bottom-nav">';
  SECCIONES.forEach(s => {
    if (s.titulo) html += `<div class="nav-seccion">${s.titulo}</div>`;
    visibles(s.items).forEach(item => { html += navBtn(item, PRINCIPALES.includes(item[0]) ? '' : 'nav-extra'); });
  });
  // Celular: botón + al centro de la barra flotante (crear algo nuevo desde cualquier pantalla)
  html += '<button class="nav-crear" onclick="toggleCrear()" title="Crear" aria-label="Crear"><i class="ic ic-plus"></i></button>';
  html += `<button class="nav-btn nav-mas ${enMas ? 'active' : ''}" onclick="toggleMas()">
      <i class="nav-icon ic ic-menu"></i><span class="nav-label">Más</span>
    </button>`;
  html += '</nav>';
  if (state.showMas) html += renderMas();
  if (state.showCrear) html += renderCrear();
  return html;
}

// Hoja del botón +: lo que se crea seguido
function renderCrear() {
  const op = (onclick, icono, texto, sub) => `<button class="crear-item" onclick="toggleCrear(); ${onclick}"><i class="ic ic-${icono}"></i><span><b>${texto}</b><small>${sub}</small></span></button>`;
  return `<div class="mas-overlay" onclick="toggleCrear()"><div class="mas-hoja crear-hoja" onclick="event.stopPropagation()"><div class="mas-titulo">Crear</div>
    <button class="crear-item" onclick="elegirArchivos()"><i class="ic ic-subir"></i><span><b>Subir archivos</b><small>La app reconoce qué es cada uno y lo abre donde va</small></span></button>
    ${op('abrirEscaner()', 'escanear', 'Escanear equipo', 'Su viñeta dice si toca instalar, retirar o descargar')}
    ${op('newInstallFromDash()', 'instalaciones', 'Nueva instalación', 'Registrar un equipo en campo')}
    ${op("switchTab('reclamos'); abrirNuevoReclamo()", 'reclamos', 'Nuevo reclamo', 'Desde el correo de DELSUR')}
    ${op("switchTab('campanas'); abrirImportListados()", 'subir', 'Importar listados', 'Los que manda el ente')}
    ${op("switchTab('carga'); setCargaSubView('subir')", 'despachos', 'Despacho', 'Equipos a Campos y Servicios')}
  </div></div>`;
}

// Hoja "Más" del celular: el resto de secciones
function renderMas() {
  let html = '<div class="mas-overlay" onclick="toggleMas()"><div class="mas-hoja" onclick="event.stopPropagation()">';
  SECCIONES.forEach(s => {
    const items = visibles(s.items).filter(([t]) => !PRINCIPALES.includes(t));
    if (!items.length) return;
    html += `<div class="mas-titulo">${s.titulo}</div><div class="mas-grid">`;
    items.forEach(([tab, label, icono]) => {
      html += `<button class="mas-item ${state.tab === tab ? 'active' : ''}" onclick="switchTab(${jsArg(tab)})"><i class="ic ic-${icono}"></i><span>${label}</span></button>`;
    });
    html += '</div>';
  });
  if (mostrarInstalar()) html += '<button class="mas-instalar" onclick="instalarApp()"><i class="ic ic-descargar"></i> Instalar app en este celular</button>';
  html += '</div></div>';
  return html;
}

// Pasos para instalar cuando el navegador no da el aviso (en iPhone siempre es manual)
export function renderAyudaInstalar() {
  const iphone = state.ayudaInstalar === 'iphone';
  const pasos = iphone
    ? ['Abre esta página en <b>Safari</b>.', 'Toca el botón <b>Compartir</b> (el cuadrito con la flecha hacia arriba).', 'Elige <b>Agregar a inicio</b> y luego <b>Agregar</b>.']
    : ['Abre el menú del navegador (los <b>tres puntos</b>).', 'Toca <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.', 'Confirma con <b>Instalar</b>.'];
  return `<div class="modal-overlay" onclick="if (event.target === this) cerrarAyudaInstalar()"><div class="modal hoja" role="dialog" aria-label="Instalar app">
    <div class="modal-head"><div class="modal-titulo">Instalar CPT INNOVA</div><button class="modal-cerrar" onclick="cerrarAyudaInstalar()" title="Cerrar">✕</button></div>
    <div class="page-sub" style="margin-bottom:10px">Queda como una app más en el ${iphone ? 'iPhone' : 'celular'}, con su ícono y a pantalla completa.</div>
    <ol class="pasos-instalar">${pasos.map(p => `<li>${p}</li>`).join('')}</ol>
    <button class="btn btn-primary" onclick="cerrarAyudaInstalar()">Entendido</button></div></div>`;
}
