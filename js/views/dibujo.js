// Pestaña Dibujar (Herramientas): lámina de red sobre una imagen (captura del mapa, foto o plano), sin relación con
// ningún caso. Editor como un programa de diseño: barra de herramientas a la izquierda, el lienzo en todo el espacio
// libre, panel de propiedades a la derecha (lo seleccionado o la herramienta activa) y arriba el proyecto, deshacer,
// imagen y exportar. En el celular las herramientas van en una tira abajo y las propiedades en una hoja que se abre.
import { cargarBorrador, partesSVG, viewBoxDib, zoomPct } from '../actions/dibujo.js';
import { COLORES, GROSORES, pideReferencia, SIMBOLOS, TAM_TEXTO } from '../domain/dibujo.js';
import { ACCIONES_PUNTO, COLORES_RED, redDe, ESTILOS_ETIQUETA, fmtMetros, metrosTramo, metrosVano, nombreRed, nombresVanos, TIPOS_TRAMO } from '../domain/plano.js';
import { ALTURAS_POSTE, CALIBRES, ESTRUCTURAS, grupoEstructurasDe, nombreEstructura, TIPOS_CONDUCTOR } from '../domain/red.js';
import { CALIBRES_BAJADA, MATERIALES_INSP, NORMA_BAJADAS, revisarBajadas } from '../domain/inspeccion-red.js';
import { calBajadas, kvaQueda, OBRAS, obrasPara, POSTE_MATERIAL, UNIDADES_TRAFO } from '../domain/obras.js';
import { ACCIONES, ACCIONES_ELEGIBLES, accionDe, kvaTexto, metrosTraslado, trabajos, trabajosOcultos } from '../domain/propuesta.js';
import { avisosPlano, ventanasDib } from './bdi.js';
import { dibMovil, dibujarMovil } from './dibujo-movil.js';
import { esCorte, estructurasCorte, ladosDe, posteEn, trafosDe } from '../domain/seccionar.js';
import { fichaAbierta, fichaBT, filasBT } from './estructura-bt.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const ic = (d, t = 20) => `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const mini = (k, tam = 22) => { const s = SIMBOLOS[k]; const c = s.color || 'currentColor'; return `<svg viewBox="-2 -2 64 64" width="${tam}" height="${tam}" color="${c}" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round">${s.svg}</svg>`; };
const muestraTramo = (k, w = 34, color = null) => { const t = TIPOS_TRAMO[k]; return `<svg viewBox="0 0 ${w} 12" width="${w}" height="12"><line x1="2" y1="6" x2="${w - 2}" y2="6" stroke="${color || t.color}" stroke-width="${4 * t.ancho}" stroke-linecap="round" ${t.dash ? `stroke-dasharray="${t.dash.split(' ').map(v => v * 4).join(' ')}"` : ''}/></svg>`; };

const SIMBOLOS_RED = Object.keys(SIMBOLOS).filter(k => SIMBOLOS[k].grupo === 'red');
const SIMBOLOS_DIAGRAMA = Object.keys(SIMBOLOS).filter(k => SIMBOLOS[k].grupo === 'diagrama');
export const I = {
  seleccionar: ic('<path d="M5 3l14 8-6 2-3 6z"/>'),
  tramo: ic('<path d="M3 19l6-8 5 4 7-10" stroke-width="3"/>'),
  etiqueta: ic('<rect x="11" y="3" width="10" height="7" rx="2"/><path d="M11 9L4 20"/><circle cx="4" cy="20" r="1.4" fill="currentColor"/>'),
  cota: ic('<path d="M3 17L17 3"/><path d="M2 14l4 4M14 2l4 4"/><path d="M10 21h11"/>'),
  texto: ic('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
  flecha: ic('<line x1="4" y1="20" x2="19" y2="5"/><path d="M10 5h9v9"/>'),
  linea: ic('<line x1="4" y1="20" x2="20" y2="4"/>'),
  rect: ic('<rect x="4" y="6" width="16" height="12" rx="1"/>'),
  elipse: ic('<ellipse cx="12" cy="12" rx="8" ry="7"/>'),
  trazo: ic('<path d="M3 17c3-6 5 2 8-4s5 2 8-6"/>'),
  unifilar: ic('<circle cx="12" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>'),
  calibrar: ic('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
  deshacer: ic('<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>'),
  rehacer: ic('<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 000 10h3"/>'),
  menos: ic('<path d="M5 12h14"/>'), mas: ic('<path d="M12 5v14M5 12h14"/>'),
  imagen: ic('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>'),
  panel: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>'),
  ajustes: ic('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
  chev: ic('<path d="M6 9l6 6 6-6"/>', 16),
  ordenar: ic('<path d="M4 6h10M4 12h16M4 18h7"/><path d="M18 15v6M15 18h6"/>', 18),
  volver: ic('<path d="M15 18l-6-6 6-6"/>', 18),
  ancla: ic('<circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 12a7 7 0 0014 0"/>', 18),
  exportar: ic('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>', 18),
  mas3: ic('<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>'),
  duplicar: ic('<rect x="8" y="8" width="12" height="12" rx="2"/><rect x="4" y="4" width="12" height="12" rx="2"/>', 18),
  borrar: ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', 18),
  corte: ic('<path d="M2 12h6M16 12h6"/><path d="M9 5v14M15 5v14" stroke-width="2.6"/>'),
  lamina: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18M9 15v5"/>', 18),
};
// Herramientas de red que se ven siempre; los demás símbolos van en "Más símbolos"
const RED_PRINCIPALES = ['poste', 'poste_nuevo', 'trafo', 'trafo_nuevo', 'usuario'];
// (el seccionamiento tiene su propio botón: "Seccionar red")
// Nombre corto en la columna de herramientas (el completo sale al pasar el mouse)
const CORTO = { 'Seleccionar y mover': 'Seleccionar', 'Transformador existente': 'Trafo existente', 'Transformador proyectado': 'Trafo proyectado', 'Seccionador / cuchilla': 'Seccionador', 'Banco de transformadores': 'Banco de trafos', 'Etiqueta de punto': 'Etiqueta' };
// Teclas rápidas de las herramientas (se manejan en actions/dibujo.js)
const TECLA = { seleccionar: 'V', tramo: 'T', poste: 'P', trafo: 'R', usuario: 'U', etiqueta: 'E', cota: 'C', texto: 'X' };
// Colores para distinguir redes del mismo tipo (además del color propio de cada tipo)
const NOMBRE_TIPO = { polilinea: 'Tramo de red', simbolo: 'Símbolo', etiqueta: 'Etiqueta de punto', cota: 'Cota', texto: 'Texto', flecha: 'Flecha', linea: 'Línea', rect: 'Rectángulo', elipse: 'Círculo', trazo: 'Trazo libre', leyenda: 'Leyenda', tabla: 'Tabla' };
const AYUDA = {
  seleccionar: 'Toca un elemento para seleccionarlo y arrastrarlo; los metros de los vanos también se arrastran. Supr borra y Ctrl+Z deshace.',
  tramo: 'Toca cada poste del recorrido; se ajusta al poste o a la línea más cercana. Doble toque, Enter o "Terminar tramo" para cerrar.',
  simbolo: 'Toca donde va; cae sobre el poste o la línea más cercana. Tocar uno que ya está lo selecciona (para moverlo o agrandarlo).',
  etiqueta: 'Toca el poste y arrastra hasta donde va la etiqueta.',
  cota: 'Arrastra entre dos puntos para medir; se ajusta a los postes.',
  texto: 'Toca donde va el texto y escríbelo en el panel.', flecha: 'Arrastra desde el inicio hasta donde apunta la flecha.',
  linea: 'Arrastra para trazar la línea.', rect: 'Arrastra para dibujar el rectángulo.', elipse: 'Arrastra para dibujar el círculo.', trazo: 'Dibuja a mano alzada.',
  calibrar: 'Traza una línea sobre algo cuya medida conozcas y escribe cuántos metros mide.',
  encajar: 'Arrastra el dibujo hasta que calce con las calles de la imagen; gíralo y agrándalo o achícalo con los botones. Los metros no cambian.',
};

export function renderDibujar() {
  state.dibujo ??= cargarBorrador();
  const d = state.dibujo;
  const sel = d.elementos.find(e => e.id === d.sel) || null;
  const h = d.herramienta;
  if (dibMovil()) return dibujarMovil(d, sel, h);
  const p = partesSVG(d);
  const panelAbierto = state.dibPanel !== false;
  let html = `<div class="dib-pagina dib-app ${state.dibAmpliado ? 'ampliada' : ''} ${panelAbierto ? '' : 'sin-panel'} ${state.dibPanelMovil ? 'panel-movil' : ''}">`;
  html += barraSuperior(d);
  html += '<div class="dib-cuerpo">';
  html += barraHerramientas(d, h);

  // ── Lienzo (la indicación de qué se puede hacer va en la barra de abajo, sin tapar el dibujo) ──
  const pista = h === 'simbolo' && d.simbolo === 'seccionamiento' ? 'Toca el poste donde se corta la red BT (o el punto de la línea)' : sel && h === 'seleccionar' ? PISTA_SEL[sel.tipo] || 'Arrástralo para moverlo · Supr para borrar' : AYUDA[h] || (!d.fondo && !d.elementos.length ? 'Empieza con "Imagen de fondo" (la captura del mapa) o elige una herramienta a la izquierda' : '');
  html += `<div class="dib-lienzo"><svg id="dib-svg" class="dib-svg herr-${h}" viewBox="${viewBoxDib(d)}" onwheel="dibRueda(event)" onpointerdown="dibPointerDown(event)" onpointermove="dibPointerMove(event)" onpointerup="dibPointerUp(event)" onpointercancel="dibPointerUp(event)"><rect width="${p.w}" height="${p.H}" fill="#ffffff"/>${p.fondo}<g id="dib-capa">${p.capa}</g><g id="dib-cajetin">${p.cajetin}</g></svg>
    <input type="file" accept="image/*" hidden class="dib-soltar" aria-hidden="true" onchange="subirFondoDib(this.files); this.value=''"></div>`;

  html += `<aside class="dib-panel" aria-label="Propiedades">${cabeceraPanel(d, sel, h, p)}
    <div class="dib-panel-cuerpo">${panel(d, sel, h, p)}</div></aside>`;
  html += '</div>';
  html += barraEstado(d, pista);
  if (state.dibProyectos === 'lista') html += `<div class="modal-overlay dib-modal" onclick="if (event.target === this) setVistaProyectosDib(null)"><div class="modal hoja">${listaProyectos(d)}</div></div>`;
  html += ventanasDib(d);
  if (state.dibProyectos === 'guardar') html += `<div class="modal-overlay dib-modal" onclick="if (event.target === this) setVistaProyectosDib(null)"><div class="modal hoja">${formGuardar()}</div></div>`;
  return html + '</div>';
}

// Qué se puede hacer con lo seleccionado (una línea arriba del dibujo)
const PISTA_SEL = {
  polilinea: 'Arrastra la línea para moverla o un vértice para acomodarlo · los metros también se arrastran · Supr borra',
  simbolo: 'Arrastra el símbolo (se lleva lo que tiene pegado) · Supr borra',
  etiqueta: 'Arrastra la etiqueta; el punto azul es a dónde apunta · Supr borra',
};

// Menú desplegable de la barra de arriba (se cierra al elegir o al tocar fuera)
export const menu = (etiqueta, items, { clase = 'b-g', titulo = '', chev = true } = {}) => `<details class="dib-menu"><summary class="b ${clase}" title="${esc(titulo)}" ${titulo ? `aria-label="${esc(titulo)}"` : ""}>${etiqueta}${chev ? I.chev : ''}</summary><div class="dib-menu-lista">${items.filter(Boolean).join('')}</div></details>`;
export const item = (texto, accion, { sub = '', deshabilitado = false } = {}) => `<button class="dib-menu-item" onclick="cerrarMenusDib(); ${accion}" ${deshabilitado ? 'disabled' : ''}><span>${texto}</span>${sub ? `<small>${sub}</small>` : ''}</button>`;

// Lo que hay en cada menú (el mismo en la compu y en el celular)
export function menusDib(d) {
  const n = Object.keys(state.dibujos || {}).length;
  return {
    archivo: [
    item(d.proyecto ? 'Guardar' : 'Guardar como proyecto', 'guardarProyectoDib()', { sub: d.proyecto ? esc(d.proyecto.nombre) : 'Para el equipo, en la base' }),
    item(`Abrir proyecto${n ? ` (${n})` : ''}`, "setVistaProyectosDib('lista')"),
    d.proyecto ? item('Cerrar proyecto', 'soltarProyectoDib()', { sub: 'El dibujo queda como borrador' }) : '',
    item('Nuevo dibujo', 'nuevoLienzoDib()'),
    ],
    fondo: [
    `<label class="dib-menu-item dib-subir" onclick="cerrarMenusDib()"><span>${d.fondo ? 'Cambiar la imagen' : 'Subir imagen'}</span><small>Captura del mapa, foto o plano${dibMovil() ? '' : ' (también se puede arrastrar o pegar)'}</small><input type="file" accept="image/*" hidden onchange="subirFondoDib(this.files); this.value=''"></label>`,
    d.elementos.length ? item('Mover o girar todo', "setHerramientaDib('encajar')", { sub: 'Encajar el dibujo sobre la imagen (los metros no cambian)' }) : '',
    d.fondo ? item('Quitar imagen', 'quitarFondoDib()') : '',
    ],
    exportar: [
    ...(d.elementos.some(e => e.tipo === 'polilinea') ? [
      item('Copiar el plano', "planoMemoDib('copiar')", { sub: 'Hoy y la propuesta en una hoja; para pegar en el memo' }),
      item('Plano en PNG', "planoMemoDib('png')"),
      item('Plano en PDF', "planoMemoDib('pdf')", { sub: 'Carta horizontal' }),
      item('Tabla BDI', 'abrirBdiDib(true)', { sub: 'Se arma sola con lo dibujado; para Word o Excel' })] : []),
    item('Solo el dibujo en PNG', 'descargarDib()', { sub: 'Lo que ves en el lienzo, con su cajetín' }),
    item('Copiar solo el dibujo', 'copiarDib()'),
    ],
  };
}
export function estadoProyecto(d) {
  const [color, texto] = d.proyecto ? (d.sinGuardar ? ['ambar e-ojo', 'Cambios sin guardar'] : ['verde', 'Guardado']) : ['gris', 'Borrador'];
  return { nombre: d.proyecto?.nombre || d.lamina?.subtitulo || d.lamina?.titulo || 'Dibujo nuevo', color, texto };
}
// ── Barra superior: el dibujo y su estado, Archivo, deshacer, imagen de fondo, medidas, lámina y exportar ──
function barraSuperior(d) {
  const e = estadoProyecto(d); const nombre = e.nombre; const estado = [e.color, e.texto];
  const btn = (t, i, acc, extra = '') => `<button class="dib-btn" title="${t}" aria-label="${t}" onclick="${acc}" ${extra}>${i}</button>`;
  const m = menusDib(d); const archivo = menu('Archivo', m.archivo);
  const fondo = menu(`${I.imagen}<span class="dib-menu-txt">Imagen de fondo</span>`, m.fondo, { titulo: 'Imagen de fondo' });
  const anclar = d.elementos.some(e => e.tipo === 'polilinea')
    ? `<button class="b ${d.lamina?.anclarMedidas ? 'b-on' : 'b-g'} dib-anclar-btn" aria-label="${d.lamina?.anclarMedidas ? 'Medidas ancladas' : 'Anclar medidas'}" aria-pressed="${d.lamina?.anclarMedidas ? 'true' : 'false'}" onclick="anclarMedidasDib(${!d.lamina?.anclarMedidas})" title="${d.lamina?.anclarMedidas ? 'Los metros están anclados: al mover un poste no cambian. Toca para soltarlos.' : 'Anclar los metros de los vanos para mover los postes sin que cambien'}">${I.ancla}<span class="dib-menu-txt">${d.lamina?.anclarMedidas ? 'Medidas ancladas' : 'Anclar medidas'}</span></button>` : '';
  const ordenar = d.elementos.some(e => e.tipo === 'etiqueta' || e.tipo === 'polilinea') ? `<button class="b b-g dib-ordenar" onclick="ordenarRotulosDib()" aria-label="Ordenar rótulos" title="Ordenar rótulos: cada uno junto a su punto, sin que se tapen">${I.ordenar}<span class="dib-menu-txt">Ordenar rótulos</span></button>` : '';
  const exportar = menu(`${I.exportar}<span class="dib-menu-txt">Exportar</span>`, m.exportar, { clase: 'b-p', titulo: 'Exportar' });
  const memo = d.paraCaso ? `<button class="b b-g dib-al-memo" onclick="volverAlMemo()" title="Guardar y volver al memo de ${esc(d.paraCaso.codigo)}" aria-label="Volver al memo">${I.volver}<span class="dib-memo-txt">Volver al memo</span></button>` : '';
  return `<div class="dib-superior">${memo}
    <div class="dib-proyecto"><span class="dib-proy-nombre" title="${esc(d.proyecto?.referencia || nombre)}"><b>${esc(nombre)}</b></span><span class="tg ${estado[0]}">${estado[1]}</span>${d.proyecto && d.sinGuardar ? '<button class="b b-p" onclick="guardarProyectoDib()">Guardar</button>' : ''}</div>
    ${archivo}
    <div class="dib-sup-grupo">${btn('Deshacer (Ctrl+Z)', I.deshacer, 'deshacerDib()', d.historial.length ? '' : 'disabled')}${btn('Rehacer (Ctrl+Y)', I.rehacer, 'rehacerDib()', d.rehacer.length ? '' : 'disabled')}</div>
    <span class="dib-sep"></span>
    ${fondo}${anclar}${ordenar}
    <div class="dib-sup-grupo dib-sup-fin">
      <button class="b ${state.dibVerLamina ? 'b-on' : 'b-g'}" aria-pressed="${state.dibVerLamina ? 'true' : 'false'}" aria-label="Lámina" onclick="verLaminaDib()" title="Datos de la lámina, cajetín y lámina de propuesta">${I.lamina}<span class="dib-menu-txt">Lámina</span></button>
      ${exportar}
      ${btn(state.dibPanel === false ? 'Mostrar propiedades' : 'Ocultar propiedades', I.panel, 'togglePanelDib()', 'class="dib-btn dib-toggle-panel"')}</div>
  </div>`;
}

// ── Barra de estado (abajo): escala, medidas, qué hay en el dibujo, cajetín y zoom ──
function barraEstado(d, pista = '') {
  const cuenta = (f, uno, varios) => { const n = d.elementos.filter(f).length; return n ? `${n} ${n === 1 ? uno : varios}` : ''; };
  const resumen = [cuenta(e => e.tipo === 'simbolo' && ['poste', 'poste_nuevo'].includes(e.simbolo), 'poste', 'postes'), cuenta(e => e.tipo === 'polilinea', 'tramo', 'tramos'), cuenta(e => e.tipo === 'simbolo' && e.simbolo === 'usuario', 'usuario', 'usuarios')].filter(Boolean).join(' · ');
  return `<div class="dib-estado">
    <button class="dib-est-item" onclick="setHerramientaDib('calibrar')" title="${d.escala ? 'Recalibrar la escala' : 'Calibrar la escala'}">${d.escala ? `Escala <b>1 m = ${(1 / d.escala).toFixed(1)} px</b>` : '<span class="tg ambar e-ojo">Sin escala</span> Calibrar'}</button>
    ${d.lamina?.anclarMedidas ? '<span class="dib-est-pill">Medidas ancladas</span>' : ''}
    ${resumen ? `<span class="dib-est-item dib-est-resumen">${resumen}</span>` : ''}
    ${pista ? `<span class="dib-est-pista" title="${esc(pista)}">${esc(pista)}</span>` : ''}
    <label class="dib-est-item dib-est-check"><input type="checkbox" id="dib-ver-cajetin" ${state.dibCajetin || state.dibVerLamina ? 'checked' : ''} ${state.dibVerLamina ? 'disabled' : ''} onchange="verCajetinDib(this.checked)"> Ver el cajetín</label>
    <div class="dib-zoom"><button class="dib-btn dib-btn-chico" title="Alejar (−)" aria-label="Alejar" onclick="zoomDib(0.8)">${I.menos}</button>
      <span id="dib-zoom-pct">${zoomPct()} %</span>
      <button class="dib-btn dib-btn-chico" title="Acercar (+)" aria-label="Acercar" onclick="zoomDib(1.25)">${I.mas}</button>
      <button class="b b-l" onclick="ajustarVistaDib()" title="Ver todo (0)">Ajustar</button>
      <button class="b ${state.dibAmpliado ? 'b-p' : 'b-g'}" onclick="ampliarDib()">${state.dibAmpliado ? 'Salir de pantalla completa' : 'Pantalla completa'}</button></div>
  </div>`;
}

// ── Herramientas (columna a la izquierda, con su nombre; tira de íconos abajo en el celular) ──
export function barraHerramientas(d, h, todas = false) {
  const btn = (titulo, icono, activo, accion, tecla = '') => `<button class="dib-btn dib-herr ${activo ? 'activo' : ''}" title="${titulo}${tecla ? ` (${tecla})` : ''}" aria-label="${titulo}${tecla ? ` (${tecla})` : ''}" onclick="${accion}">${icono}<span class="dib-herr-nombre">${CORTO[titulo] || titulo}</span>${tecla ? `<kbd>${tecla}</kbd>` : ''}</button>`;
  const esUnifilar = h === 'simbolo' && SIMBOLOS[d.simbolo]?.grupo === 'diagrama';
  const grupo = (t, cuerpo) => `<div class="dib-herr-grupo"><small>${t}</small><div>${cuerpo}</div></div>`;
  const simb = k => btn(SIMBOLOS[k].nombre, mini(k), h === 'simbolo' && d.simbolo === k, `setSimboloDib('${k}')`, TECLA[k] || '');
  const extras = SIMBOLOS_RED.filter(k => !RED_PRINCIPALES.includes(k) && k !== 'seccionamiento');
  const verExtras = todas || state.dibMasSimbolos || (h === 'simbolo' && extras.includes(d.simbolo));
  return `<nav class="dib-herramientas" aria-label="Herramientas">
    ${grupo('', btn('Seleccionar y mover', I.seleccionar, h === 'seleccionar', "setHerramientaDib('seleccionar')", 'V'))}
    ${grupo('Red', btn('Tramo de red', I.tramo, h === 'tramo', "setHerramientaDib('tramo')", 'T') + RED_PRINCIPALES.map(simb).join('') + btn('Seccionar red', I.corte, h === 'simbolo' && d.simbolo === 'seccionamiento', "setSimboloDib('seccionamiento')")
      + (verExtras ? extras.map(simb).join('') : '') + (todas ? '' : btn(verExtras ? 'Menos símbolos' : 'Más símbolos…', I.mas3, false, 'masSimbolosDib()')))}
    ${grupo('Anotar', btn('Etiqueta de punto', I.etiqueta, h === 'etiqueta', "setHerramientaDib('etiqueta')", 'E') + btn('Cota de medida', I.cota, h === 'cota', "setHerramientaDib('cota')", 'C')
      + btn('Texto', I.texto, h === 'texto', "setHerramientaDib('texto')", 'X') + btn('Flecha', I.flecha, h === 'flecha', "setHerramientaDib('flecha')"))}
    ${grupo('Dibujo libre', btn('Línea', I.linea, h === 'linea', "setHerramientaDib('linea')") + btn('Rectángulo', I.rect, h === 'rect', "setHerramientaDib('rect')") + btn('Círculo', I.elipse, h === 'elipse', "setHerramientaDib('elipse')")
      + btn('Lápiz (trazo libre)', I.trazo, h === 'trazo', "setHerramientaDib('trazo')") + btn('Unifilar', I.unifilar, esUnifilar, `setSimboloDib('${SIMBOLOS[d.simbolo]?.grupo === 'diagrama' ? d.simbolo : 'transformador'}')`))}
    ${grupo('Escala', btn(d.escala ? 'Recalibrar escala' : 'Calibrar escala', I.calibrar, h === 'calibrar', "setHerramientaDib('calibrar')"))}
  </nav>`;
}

// Cabecera del panel: qué es (con su muestra), un resumen y Duplicar / Borrar
export function cabeceraPanel(d, sel, h, p) {
  const icono = sel?.tipo === 'simbolo' ? mini(sel.simbolo, 30) : sel?.tipo === 'polilinea' ? muestraTramo(sel.tramo, 30, sel.colorRed) : h === 'simbolo' ? mini(d.simbolo, 30) : h === 'tramo' ? muestraTramo(d.tramoTipo, 30, d.colorRed) : '';
  let sub = '';
  if (sel?.tipo === 'polilinea' && sel.puntos.length > 1) {
    const n = nombresVanos(sel, d.elementos, 14 * Math.max(1, p.w / 1600)); const t = metrosTramo(sel, d.escala);
    const extremos = [n[0]?.split(' → ')[0], n.at(-1)?.split(' → ')[1]].filter(Boolean);
    sub = [`${n.length} ${n.length === 1 ? 'vano' : 'vanos'}`, extremos.length === 2 ? extremos.join(' → ') : '', t !== null ? fmtMetros(t) : ''].filter(Boolean).join(' · ');
  } else if (esCorte(sel)) { const l = ladosDe(d.elementos, sel, 14 * Math.max(1, p.w / 1600)).find(x => x.ids.includes(sel.lado)); sub = l ? `${l.hacia ? `Hacia ${l.hacia}` : 'Un lado'} pasa a ${sel.alimenta ? `trafo ${sel.alimenta}` : 'otro trafo'}` : 'Falta elegir el lado que cambia'; }
  else if (sel?.tipo === 'simbolo') sub = [sel.referencia, sel.altura ? `${sel.altura}'` : '', (sel.estructuras || []).join(' / '), kvaTexto(sel.trafos), sel.nota].filter(Boolean).join(' · ');
  else if (sel?.tipo === 'etiqueta') sub = ESTILOS_ETIQUETA[sel.estilo]?.nombre || '';
  else if (!sel && h === 'seleccionar') sub = 'Datos de la lámina, cajetín y propuesta';
  const quitar = sel && d.tramo !== sel.id;
  return `<div class="dib-panel-cab">${icono ? `<span class="dib-cab-icono">${icono}</span>` : ''}<div class="dib-cab-t"><b>${esc(tituloPanel(d, sel, h))}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>
    ${quitar ? `<button class="dib-btn dib-btn-chico" title="Duplicar" aria-label="Duplicar" onclick="duplicarDib()">${I.duplicar}</button><button class="dib-btn dib-btn-chico dib-borrar" title="Borrar (Supr)" aria-label="Borrar" onclick="borrarDib()">${I.borrar}</button>` : ''}
    <button class="dib-btn dib-btn-chico dib-cerrar-movil" title="Cerrar" aria-label="Cerrar propiedades" onclick="abrirPanelMovilDib(false)">✕</button></div>`;
}
export function tituloPanel(d, sel, h) {
  if (h === 'calibrar') return 'Calibrar la escala';
  if (h === 'encajar') return 'Encajar el dibujo sobre la imagen';
  if (sel) return sel.tipo === 'simbolo' ? SIMBOLOS[sel.simbolo]?.nombre || 'Símbolo' : sel.tipo === 'polilinea' ? (d.tramo === sel.id ? 'Trazando tramo' : nombreRed(sel)) : NOMBRE_TIPO[sel.tipo] || 'Elemento';
  if (h === 'simbolo') return SIMBOLOS[d.simbolo]?.nombre || 'Símbolo';
  if (h === 'tramo') return 'Tramo de red';
  if (h !== 'seleccionar') return NOMBRE_TIPO[h] || 'Herramienta';
  return 'Lámina';
}

// ── Panel de propiedades ──
const seccion = (titulo, cuerpo) => `<section class="dib-sec">${titulo ? `<h4>${titulo}</h4>` : ''}${cuerpo}</section>`;
const opcion = (v, t, sel) => `<option value="${esc(v)}" ${String(sel ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
// Fila compacta del panel: nombre a la izquierda y el control a la derecha
export const fila = (label, control, para = '') => `<div class="dib-fila-c"><label ${para ? `for="${para}"` : ''}>${label}</label><div>${control}</div></div>`;
// Lista desplegable con "Otro…" que se cambia por un campo para escribir (lo que no está en la lista también se ve)
// fn: nombre de la función que recibe el valor (con argumentos previos, ej. "setConductorDib('calibre', ")
export function lista(id, opciones, actual, fn, { vacio = '—', otro = 'Otro…', aria = '' } = {}) {
  const v = String(actual ?? ''); const fuera = v && !opciones.some(([k]) => String(k) === v);
  const llamar = val => `${fn}${val})`;
  return `<select id="${id}" ${aria ? `aria-label="${esc(aria)}"` : ''} onchange="if (this.value === '__otro') { this.hidden = true; const i = this.nextElementSibling; i.hidden = false; i.focus(); } else ${llamar('this.value')}">${opcion('', vacio, v)}${opciones.map(([k, t]) => opcion(k, t, v)).join('')}${fuera ? opcion(v, v, v) : ''}${otro ? `<option value="__otro">${otro}</option>` : ''}</select>${otro ? `<input id="${id}-otra" hidden placeholder="Escribe y Enter" aria-label="${esc(aria || 'Otro')}" onkeydown="if (event.key === 'Enter') this.blur()" onchange="${llamar('this.value')}">` : ''}`;
}
// Conductor (calibre y tipo) en listas, para el panel de Dibujar en la compu
// Neutro (calibre y tipo) y número de fases del tramo: la BDI los pide por separado
const neutroCompacto = (c, id, fn) => fila('Neutro', `<div class="dib-dos">${lista(`${id}-ncal`, CALIBRES.map(x => [x, x]), c?.calibre, `${fn}('calibre', `, { vacio: 'Calibre', aria: 'Calibre del neutro' })}${lista(`${id}-ntipo`, TIPOS_CONDUCTOR.filter(x => !/plex/.test(x)).map(x => [x, x]), c?.tipo, `${fn}('tipo', `, { vacio: 'Tipo', otro: '', aria: 'Tipo del neutro' })}</div>`, `${id}-ncal`);
const TAPS = ['1', '2', '3', '4', '5'].map(t => [t, `TAP ${t}`]);
const unidadYTap = (x, id, fn) => fila('Unidad', lista(`${id}-unidad`, UNIDADES_TRAFO.map(u => [u, u]), x?.unidad, `${fn}('unidad', `, { aria: 'Unidad (23T1C, 13T1C…)' }), `${id}-unidad`) + fila('TAP', lista(`${id}-tap`, [...TAPS, ['tapon', 'De tapón (no se ve)']], x?.tap, `${fn}('tap', `, { otro: '', aria: 'Posición del TAP' }), `${id}-tap`);
// Lo que piden los kVA para las bajadas, con lo que falta o no llega
export function normaTrafo(t, trafos) {
  const r = revisarBajadas(t, trafos); if (!r) return '';
  const dice = { delgado: `Tiene ${t.bajadasCal}: es más delgado.`, otro: `Es ${t.bajadasMat}: las bajadas van de cobre.`, cumple: r.asume ? 'Cumple si es de cobre.' : 'Cumple.' }[r.estado] || '';
  return `<div class="lev-norma ${{ delgado: 'mal', otro: 'mal', cumple: 'ok' }[r.estado] || ''}">Para ${r.kva} kVA: cobre ${r.cal}. ${dice} <small>${NORMA_BAJADAS}</small></div>`;
}
// Bajadas en listas (Dibujar y Levantamiento en la compu). fn: "funcion(", recibe el campo y el valor
export const listaBajadas = (t, trafos, id, fn) => fila('Bajadas', `<div class="dib-dos">${lista(`${id}-cal`, CALIBRES_BAJADA.map(x => [x, x]), t?.bajadasCal, `${fn}'bajadasCal', `, { vacio: 'Calibre', otro: '', aria: 'Calibre de las bajadas' })}${lista(`${id}-mat`, MATERIALES_INSP.map(x => [x, x]), t?.bajadasMat, `${fn}'bajadasMat', `, { vacio: 'Material', otro: '', aria: 'Material de las bajadas' })}</div>`, `${id}-cal`) + normaTrafo(t || {}, trafos);
const conductorCompacto = (c, id, fn) => fila('Calibre', lista(`${id}-calibre`, CALIBRES.map(x => [x, x]), c?.calibre, `${fn}('calibre', `, { aria: 'Calibre' }), `${id}-calibre`)
  + fila('Tipo', lista(`${id}-tipo`, TIPOS_CONDUCTOR.map(x => [x, x]), c?.tipo, `${fn}('tipo', `, { otro: '', aria: 'Tipo de conductor' }), `${id}-tipo`);
const alturaCompacta = (altura, id, fn) => fila('Altura', lista(`${id}-altura`, ALTURAS_POSTE.map(a => [a, `${a}'`]), altura, `${fn}(`, { otro: 'Otra…', aria: 'Altura del poste en pies' }), `${id}-altura`);
// Poste en el panel: altura en lista y estructuras con el buscador de siempre
// (las puestas se ven siempre; la lista para agregar se abre con "Agregar estructura" y se queda abierta en ese poste)
export const posteCompacto = (p, acc) => {
  const abierta = state.dibEstrAbierta === acc.clave;
  const puestas = (p.estructuras || []).map((c, i) => `<span class="dib-estr" title="${esc(nombreEstructura(c))}">${esc(c)}<button aria-label="Quitar ${esc(c)}" onclick="${acc.quitar}(${i})">✕</button></span>`).join('');
  return `${alturaCompacta(p.altura, acc.id, acc.altura)}<div class="dib-fila-c dib-fila-arriba"><label>Estructuras</label><div><div class="dib-estructuras">${puestas || '<span class="page-sub">Ninguna</span>'}</div></div></div>
    <details class="dib-agregar-estr" ${abierta ? 'open' : ''} ontoggle="estrAbiertaDib(${jsArg(acc.clave)}, this.open)"><summary>${I.mas} Agregar estructura</summary>${selectorEstructuras(p.estructuras, { ...acc, sinPuestas: true })}</details>`;
};
// Apariencia: plegable (se recuerda abierta o cerrada)
const apariencia = (cuerpo, resumen = '') => `<details class="dib-apariencia" ${state.dibApariencia ? 'open' : ''} ontoggle="aparienciaDib(this.open)"><summary>Apariencia${resumen ? ` <small>(${resumen})</small>` : ''}${I.chev}</summary><div class="dib-apariencia-cuerpo">${cuerpo}</div></details>`;
// Altura y estructuras de un poste en Levantamiento (todo con un toque): altura en botones (u otra escrita),
// estructuras por grupo (el de la red que llega al poste) o con el buscador.
// acc: { id, altura, agregar, quitar, escrita, clave (punto), grupo (por defecto) }
export function selectorAltura(altura, acc) {
  const otraAltura = altura && !ALTURAS_POSTE.includes(Number(altura));
  return `<div class="dib-opciones">${ALTURAS_POSTE.map(a => `<button class="dib-op ${Number(altura) === a ? 'activo' : ''}" onclick="${acc.altura}(${jsArg(Number(altura) === a ? '' : a)})">${a}'</button>`).join('')}
      <input id="${acc.id}-altura" class="dib-op-otra" inputmode="numeric" value="${otraAltura ? esc(altura) : ''}" placeholder="Otra" aria-label="Otra altura en pies" onchange="${acc.altura}(this.value)"></div>`;
}
export function selectorEstructuras(estructuras, acc) {
  const lista = estructuras || [];
  const g = state.estrGrupo?.clave === acc.clave ? state.estrGrupo.g : acc.grupo || 'sec';
  const ficha = fichaAbierta(acc);
  return `${acc.sinPuestas ? '' : `<div class="dib-estructuras">${lista.map((c, i) => `<span class="dib-estr" title="${esc(nombreEstructura(c))}">${esc(c)}<button aria-label="Quitar ${esc(c)}" onclick="${acc.quitar}(${i})">✕</button></span>`).join('') || '<span class="page-sub">Ninguna todavía</span>'}</div>`}${ficha ? fichaBT(ficha, lista, acc) : `
      <div class="dib-estr-grupos segmento">${ESTRUCTURAS.map(x => `<button class="${g === x.k ? 'active' : ''}" onclick="grupoEstructurasUI(${jsArg(acc.clave)}, ${jsArg(x.k)})">${x.corto}</button>`).join('')}</div>
      <input id="${acc.id}-buscar" class="dib-estr-buscar" type="search" placeholder="Buscar código o nombre (ej. remate, RS)" aria-label="Buscar estructura" oninput="buscarEstructuras(${jsArg(acc.id)}, this.value)">${g === 'sec' ? '<div class="page-sub estr-ayuda">Toca el dibujo para ver cómo reconocerla.</div>' : ''}
      <div class="dib-estr-lista" id="${acc.id}-lista" data-g="${g}">${ESTRUCTURAS.map(x => (x.k === 'sec' ? filasBT(lista, acc, g === 'sec') : x.items.map(it => `<button class="dib-estr-op ${lista.includes(it.codigo) ? 'puesta' : ''}" data-g="${x.k}" data-q="${esc((it.codigo + ' ' + it.nombre + ' ' + x.corto).toLowerCase())}" ${x.k === g ? '' : 'hidden'} onclick="${acc.agregar}(${jsArg(it.codigo)})"><b>${it.codigo}</b><span>${esc(it.nombre)}</span></button>`).join(''))).join('')}
        <div class="page-sub dib-estr-nada" hidden>Ninguna coincide; puedes escribir el código abajo.</div></div>
      <div class="dib-estr-otra"><input id="${acc.id}-estr-otra" placeholder="Otro código" onkeydown="if (event.key === 'Enter') ${acc.escrita}()"><button class="b b-g" onclick="${acc.escrita}()">Agregar</button></div>`}`;
}
// Calibre y tipo de conductor con un toque (otro calibre se escribe). fn(campo, valorJs) arma la llamada
export function controlesConductor(c, acc) {
  const otro = c?.calibre && !CALIBRES.includes(c.calibre);
  const q = v => `'${String(v).replace(/'/g, "\\'")}'`;
  return `<div class="field"><label>Calibre</label><div class="dib-opciones">${CALIBRES.map(x => `<button class="dib-op ${c?.calibre === x ? 'activo' : ''}" onclick="${acc.fn('calibre', q(c?.calibre === x ? '' : x))}">${x}</button>`).join('')}
      <input id="${acc.id}-calibre" class="dib-op-otra" value="${otro ? esc(c.calibre) : ''}" placeholder="Otro" aria-label="Otro calibre" onchange="${acc.fn('calibre', 'this.value')}"></div></div>
    <div class="field"><label>Conductor</label><div class="dib-opciones">${TIPOS_CONDUCTOR.map(t => `<button class="dib-op ${c?.tipo === t ? 'activo' : ''}" onclick="${acc.fn('tipo', q(c?.tipo === t ? '' : t))}">${t}</button>`).join('')}</div></div>`;
}
export function panel(d, sel, h, p) {
  const tiposTramo = actual => `<div class="dib-con-muestra">${muestraTramo(actual, 26)}<select id="dib-tipo-red" aria-label="Tipo de red" onchange="setTipoTramoDib(this.value)">${Object.entries(TIPOS_TRAMO).map(([k, t]) => opcion(k, t.nombre, actual)).join('')}</select></div>`;
  const coloresRed = (actual, tipo) => `<div class="dib-colores">
      <button class="dib-color-auto ${!actual ? 'activo' : ''}" title="El del tipo" aria-label="Color del tipo de red" onclick="setColorRedDib(null)">${muestraTramo(tipo, 26)}</button>
      ${COLORES_RED.map(c => `<button class="dib-color ${actual === c ? 'activo' : ''}" style="background:${c}" title="Red de este color" aria-label="Red color ${c}" onclick="setColorRedDib(${jsArg(c)})"></button>`).join('')}
      <label class="dib-color dib-color-libre" title="Otro color" style="background:${actual && !COLORES_RED.includes(actual) ? actual : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)'}"><input type="color" value="${actual || '#a21caf'}" onchange="setColorRedDib(this.value)" aria-label="Otro color de red"></label></div>`;
  const colores = () => `<div class="dib-colores">${COLORES.map(c => `<button class="dib-color ${d.color === c ? 'activo' : ''}" style="background:${c}" title="Color" aria-label="Color ${c}" onclick="setColorDib(${jsArg(c)})"></button>`).join('')}</div>`;
  const grosores = () => `<div class="dib-colores">${Object.keys(GROSORES).map(g => `<button class="dib-btn dib-btn-chico ${d.grosor === g ? 'activo' : ''}" title="Grosor ${g}" aria-label="Grosor ${g}" onclick="setGrosorDib(${jsArg(g)})"><span class="dib-grosor" style="height:${GROSORES[g]}px"></span></button>`).join('')}</div>`;
  const tamano = (texto = 'Tamaño') => `<div class="dib-tamano"><span>${texto}</span><button class="dib-btn dib-btn-chico" title="Más chico" aria-label="Más chico" onclick="setTamanoDib(0.85)">${I.menos}</button><button class="dib-btn dib-btn-chico" title="Más grande" aria-label="Más grande" onclick="setTamanoDib(1.18)">${I.mas}</button></div>`;
  // Duplicar y Borrar van en la cabecera del panel; aquí lo demás que se hace con el elemento
  const acciones = (extra = '') => extra ? seccion('', `<div class="dib-acciones-el">${extra}</div>`) : '';
  const alFrente = '<button class="b b-g" onclick="alFrenteDib()">Al frente</button>';
  const nota = t => `<div class="page-sub">${t}</div>`;

  const opacidad = () => `<label class="dib-opacidad">Imagen de fondo más tenue<input id="dib-opacidad" type="range" min="0.2" max="1" step="0.05" value="${d.fondoOpacidad || 1}" oninput="setOpacidadFondoDib(this.value)"></label>`;
  // Encajar todo el dibujo sobre la imagen de fondo
  if (h === 'encajar') {
    return seccion('', `${nota(AYUDA.encajar)}`)
      + seccion('Tamaño del dibujo', `<div class="dib-acciones-el"><button class="b b-g" onclick="escalarTodoDib(0.8)" aria-label="Achicar mucho el dibujo">−−</button><button class="b b-g" onclick="escalarTodoDib(0.96)" aria-label="Achicar el dibujo">−</button><button class="b b-g" onclick="escalarTodoDib(1.04)" aria-label="Agrandar el dibujo">+</button><button class="b b-g" onclick="escalarTodoDib(1.25)" aria-label="Agrandar mucho el dibujo">++</button></div>`)
      + seccion('Girar el dibujo', `<div class="dib-acciones-el dib-girar">${[[-90, '↺ 90°'], [-15, '↺ 15°'], [-1, '↺ 1°'], [1, '↻ 1°'], [15, '↻ 15°'], [90, '↻ 90°']].map(([g, t]) => `<button class="b b-g" onclick="girarTodoDib(${g})" aria-label="Girar el dibujo ${Math.abs(g)}° ${g < 0 ? 'a la izquierda' : 'a la derecha'}">${t}</button>`).join('')}</div>
        <label class="dib-prefijo">Girar <input id="dib-giro" inputmode="decimal" placeholder="Ej. 37" onkeydown="if (event.key === 'Enter') { girarTodoDib(this.value); this.value = ''; }"> grados <button class="b b-g" onclick="const i = document.getElementById('dib-giro'); girarTodoDib(i.value); i.value = ''">Girar</button></label>${nota('Positivo gira a la derecha. Los postes y textos se quedan derechos; los metros no cambian.')}`)
      + (d.fondo ? seccion('Imagen', opacidad()) : '')
      + seccion('', `<button class="b b-p" onclick="setHerramientaDib('seleccionar')"><i class="ic ic-check"></i> Listo</button>`);
  }
  // Calibrar
  if (h === 'calibrar') {
    const lista = d.calibracion && Math.hypot(d.calibracion.x2 - d.calibracion.x1, d.calibracion.y2 - d.calibracion.y1) > 10;
    return seccion('', lista
      ? `<label class="dib-prefijo">La línea mide <input id="dib-metros" inputmode="decimal" placeholder="Ej. 50" onkeydown="if (event.key === 'Enter') aplicarCalibracionDib()"> metros</label><div class="dib-acciones-el"><button class="b b-p" onclick="aplicarCalibracionDib()">Aplicar escala</button><button class="b b-l" onclick="cancelarCalibracionDib()">Cancelar</button></div>`
      : `${nota('Traza una línea sobre algo cuya medida conozcas (la barra de escala del mapa, un vano o una calle medida en Google Maps con clic derecho → Medir distancia); luego escribe cuántos metros mide.')}<div class="dib-acciones-el"><button class="b b-l" onclick="cancelarCalibracionDib()">Cancelar</button></div>`);
  }

  // Tramo seleccionado (o en trazo): red, conductor, vanos, propuesta y apariencia
  if (sel?.tipo === 'polilinea') {
    const total = metrosTramo(sel, d.escala);
    let html = '';
    if (d.tramo === sel.id) html += seccion('', `${nota(AYUDA.tramo)}<button class="b b-p" onclick="terminarTramoDib()"><i class="ic ic-check"></i> Terminar tramo</button>`);
    const nRed = redDe(d.elementos, sel.id, 14 * Math.max(1, p.w / 1600)).length;
    html += seccion(`Red${nRed > 1 ? ` <span class="dib-sec-extra">${nRed} tramos conectados</span>` : ''}`, fila('Tipo', tiposTramo(sel.tramo), 'dib-tipo-red')
      + fila('Nombre', `<input id="dib-nombre-red" value="${esc(sel.nombreRed || '')}" placeholder="${esc(TIPOS_TRAMO[sel.tramo]?.nombre || '')}" oninput="setNombreRedDib(this.value)" onchange="finEdicionDib()">`, 'dib-nombre-red')
      + fila('Color', coloresRed(sel.colorRed, sel.tramo))
      + nota(`Nombre y color distinguen redes del mismo tipo (por ejemplo, de dos transformadores) y salen aparte en la simbología.${nRed > 1 ? ' Se aplican a toda la red conectada.' : ''}`));
    html += seccion('Conductor', conductorCompacto(sel.conductor, 'dib-cond', 'setConductorDib') + (/plex/.test(sel.conductor?.tipo || '') || sel.tramo === 'acometida' ? '' : fila('Fases', lista('dib-fases', [['1', '1 fase'], ['2', '2 fases'], ['3', '3 fases']], sel.fases, `setDatoDib('fases', `, { otro: '', aria: 'Número de fases' }), 'dib-fases') + neutroCompacto(sel.neutro, 'dib-neu', 'setNeutroDib')) + nota('Los tramos que traces después salen con este conductor.'));
    if (d.tramo !== sel.id && sel.puntos.length > 1) {
      const nombres = nombresVanos(sel, d.elementos, 14 * Math.max(1, p.w / 1600));
      const anclados = sel.metrosAncla && Object.keys(sel.metrosAncla).length;
      html += seccion(`Vanos <span class="dib-sec-extra">${anclados ? 'Anclados · ' : ''}<span class="dib-total-tramo">${total !== null ? `Total ${fmtMetros(total)}` : ''}</span></span>`, `<div class="dib-tabla-vanos"><div class="dib-tv-cab"><span>Vano</span><span>Calibre</span><span>Metros</span></div>${nombres.map((n, k) => {
        const i = k + 1; const manual = sel.metros?.[i] !== undefined; const anclado = !manual && sel.metrosAncla?.[i] !== undefined;
        const auto = !manual && (anclado || d.escala) ? metrosVano({ ...sel, metros: {} }, i, d.escala) : null;
        return `<div class="dib-tv-fila"><label for="dib-vano-${i}" title="Vano ${i}">${esc(n)}</label>
          <select id="dib-vano-cal-${i}" aria-label="Calibre del vano ${i}" onchange="setCalibreVanoDib(${i}, this.value)">${opcion('', sel.conductor?.calibre ? `${sel.conductor.calibre}` : '—', sel.calibres?.[i] || '')}${CALIBRES.map(c => opcion(c, c, sel.calibres?.[i])).join('')}</select>
          <input id="dib-vano-${i}" inputmode="decimal" value="${manual ? esc(sel.metros[i]) : ''}" placeholder="${auto !== null ? auto.toFixed(1) : 'm'}" title="${auto !== null ? `${auto.toFixed(1)} m ${anclado ? '(anclado)' : '(con la escala)'}` : 'Escribe los metros'}" oninput="metrosVanoDib(${i}, this.value)" onchange="finVanoDib()"></div>`;
      }).join('')}</div>${nota(d.escala || anclados ? 'Los metros en gris salen solos; si escribes uno, manda sobre el de la escala.' : 'Sin escala, escribe los metros de cada vano; salen sobre el tramo y en la tabla de distancias.')}`);
    }
    html += seccionPropuesta(sel, d);
    html += acciones(Object.keys(sel.desfases || {}).length ? '<button class="b b-g" onclick="metrosASuLugarDib()">Metros a su lugar</button>' : '');
    html += apariencia(tamano('Grosor de la línea') + `<div class="dib-acciones-el">${alFrente}</div>`, 'grosor');
    return html;
  }
  if (h === 'tramo') {
    return seccion('Tramo nuevo', fila('Tipo', tiposTramo(d.tramoTipo), 'dib-tipo-red') + fila('Color', coloresRed(d.colorRed, d.tramoTipo))
      + (d.conductor ? nota(`Sale con ${esc([d.conductor.calibre, d.conductor.tipo].filter(Boolean).join(' '))}; se cambia al seleccionar el tramo.`) : '')) + apariencia(fila('Grosor', grosores()), 'grosor');
  }

  if (esCorte(sel)) return panelCorte(d, sel, p, { tamano, acciones, alFrente, nota });
  // Símbolo seleccionado: datos, poste, propuesta y apariencia
  if (sel?.tipo === 'simbolo') {
    const red = SIMBOLOS[sel.simbolo]?.grupo === 'red';
    const esTrafo = ['trafo', 'trafo_nuevo', 'banco'].includes(sel.simbolo);
    const conPoste = ['poste', 'poste_nuevo', 'trafo', 'trafo_nuevo', 'banco', 'puente'].includes(sel.simbolo);
    let html = '';
    // Transformador: referencia eléctrica (obligatoria en los existentes: si falta, se avisa en rojo), kVA y comentario
    const faltaRef = pideReferencia(sel) && !String(sel.referencia || '').trim();
    if (red) html += seccion(esTrafo ? `Transformador${faltaRef ? ' <span class="dib-falta">Falta referencia</span>' : ''}` : 'Datos', (esTrafo ? fila('Referencia', `<input id="dib-ref" class="${faltaRef ? 'dib-input-falta' : ''}" value="${esc(sel.referencia || '')}" placeholder="${pideReferencia(sel) ? 'Ej. DS102277 (obligatoria)' : 'Ej. DS102277'}" onchange="setReferenciaDib(this.value)" onkeydown="if (event.key === 'Enter') this.blur()">`, 'dib-ref')
        + fila('kVA', `<input id="dib-kva" value="${esc((sel.trafos || []).join(', '))}" placeholder="Ej. 37.5 o 25, 25, 25" title="Uno por transformador" onchange="setKvaDib(this.value)">`, 'dib-kva') + unidadYTap(sel, 'dib-tr', 'setDatoDib') + listaBajadas(sel, sel.trafos, 'dib-baj', 'setDatoDib(') : '')
      + (['poste', 'poste_nuevo'].includes(sel.simbolo) ? fila('Placa', `<input id="dib-ref" value="${esc(sel.referencia || '')}" placeholder="Ej. CT6820, si tiene" onchange="setReferenciaDib(this.value)" onkeydown="if (event.key === 'Enter') this.blur()">`, 'dib-ref') : '')
      + (sel.simbolo === 'usuario' ? fila('Medidor', `<input id="dib-medidor" value="${esc(sel.medidor || '')}" placeholder="Número del medidor" onchange="setDatoDib('medidor', this.value)">`, 'dib-medidor') + fila('Conectado en', lista('dib-fase', [['A', 'Fase A'], ['B', 'Fase B'], ['A y B', '240 V (A y B)']], sel.fase, `setDatoDib('fase', `, { otro: '', aria: 'Fase del usuario' }), 'dib-fase') : '')
      + fila(esTrafo ? 'Comentario' : 'Nota', `<input id="dib-nota" value="${esc(sel.nota || '')}" placeholder="${sel.simbolo === 'usuario' ? 'Ej. restaurante, 240 V' : esTrafo ? 'Ej. sobrecargado al 118 %' : 'Ej. Medidor, poste deteriorado…'}" oninput="setNotaDib(this.value)" onchange="finEdicionDib()">`, 'dib-nota')
      + nota(esTrafo ? 'Salen en la etiqueta del punto, debajo del nombre. kVA: uno por transformador, separados por coma (banco). Las bajadas de hoy no salen en el plano: las usan el estudio y el trabajo Cambiar bajadas.' : 'Sale junto al símbolo (o en su etiqueta) y en la lámina de propuesta.'));
    if (red && conPoste) html += seccion('Poste', fila('Material', lista('dib-material', POSTE_MATERIAL.map(m => [m, m]), sel.material, `setDatoDib('material', `, { otro: '', aria: 'Material del poste' }), 'dib-material') + posteCompacto(sel, { id: 'dib-poste', altura: 'setAlturaDib', agregar: 'agregarEstructuraDib', quitar: 'quitarEstructuraDib', escrita: 'agregarEstructuraEscritaDib', clave: sel.id, grupo: grupoEstructurasDe(tramosEnPoste(d, sel)) }));
    if (red) html += seccionPropuesta(sel, d);
    const tolP = 14 * Math.max(1, p.w / 1600); const cx = sel.x + 30 * sel.escala; const cy = sel.y + 30 * sel.escala;
    const corte = conPoste && d.elementos.find(e => esCorte(e) && Math.hypot(e.x + 30 * e.escala - cx, e.y + 30 * e.escala - cy) <= tolP);
    const enRedBT = conPoste && !corte && d.elementos.some(e => e.tipo === 'polilinea' && !/^mt|acometida|retirar/.test(e.tramo) && e.puntos?.some(([px, py]) => Math.hypot(px - cx, py - cy) <= tolP));
    html += acciones(`<button class="b b-g" onclick="girarDib()">Girar 90°</button>${sel.desfase ? '<button class="b b-g" onclick="metrosASuLugarDib()">Datos a su lugar</button>' : ''}${enRedBT ? `<button class="b b-g" onclick="seccionarAquiDib()">${I.corte} Seccionar la red aquí</button>` : ''}${corte ? `<button class="b b-g" onclick="seleccionarDib(${jsArg(corte.id)})">${I.corte} Ver el seccionamiento</button>` : ''}`);
    html += apariencia(tamano() + (red ? nota('Los que pongas después salen de este tamaño.') : fila('Color', colores())) + `<div class="dib-acciones-el">${alFrente}</div>`, red ? 'tamaño' : 'tamaño y color');
    return html;
  }
  if (h === 'simbolo') {
    const red = SIMBOLOS[d.simbolo]?.grupo === 'red';
    let html = '';
    if (red) html += seccion('Tamaño de los nuevos', `<div class="dib-tamano"><span>${Math.round((d.tamNuevos || 1) * 100)} %</span><button class="dib-btn dib-btn-chico" aria-label="Nuevos más chicos" title="Más chicos" onclick="setTamNuevosDib(0.85)">${I.menos}</button><button class="dib-btn dib-btn-chico" aria-label="Nuevos más grandes" title="Más grandes" onclick="setTamNuevosDib(1.18)">${I.mas}</button></div>`);
    else html += seccion('Símbolos de unifilar', `<div class="dib-simbolos">${SIMBOLOS_DIAGRAMA.map(k => `<button class="dib-simbolo ${d.simbolo === k ? 'activo' : ''}" onclick="setSimboloDib(${jsArg(k)})" title="${SIMBOLOS[k].nombre}">${mini(k, 30)}<span>${SIMBOLOS[k].nombre}</span></button>`).join('')}</div>`) + apariencia(fila('Color', colores()) + fila('Grosor', grosores()), 'color y grosor');
    return html;
  }

  // Etiqueta
  const estilos = actual => `<div class="dib-lista">${Object.entries(ESTILOS_ETIQUETA).map(([k, e]) => `<button class="dib-chip ${actual === k ? 'activo' : ''}" onclick="setEstiloEtiquetaDib(${jsArg(k)})"><span class="dib-chip-etq" style="background:${e.fondo};color:${e.texto}">${esc(e.prefijo || 'Aa')}</span>${e.nombre}</button>`).join('')}</div>`;
  if (sel?.tipo === 'etiqueta') {
    return seccion('Texto', `<textarea id="dib-texto" rows="2" oninput="textoDib(this.value)" onchange="finTextoDib()" placeholder="Ej. P1: DS111267">${esc(sel.texto)}</textarea>${nota('Enter parte el texto en dos líneas.')}`)
      + seccion('Texto rápido', `<div class="dib-acciones">${ACCIONES_PUNTO.map(a => `<button class="dib-chip" onclick="accionEtiquetaDib(${jsArg(a)})">${esc(a)}</button>`).join('')}</div>`)
      + seccion('Estilo', estilos(sel.estilo)) + apariencia(tamano() + `<div class="dib-acciones-el">${alFrente}</div>`, 'tamaño');
  }
  if (h === 'etiqueta') {
    return seccion('Estilo', estilos(d.estiloEtiqueta))
      + seccion('Numeración', `<label class="dib-prefijo">Prefijo <input id="dib-prefijo" value="${esc(d.prefijo)}" maxlength="6" oninput="setPrefijoDib(this.value)"></label>`);
  }
  if (sel?.tipo === 'cota') {
    return seccion('Medida', nota(d.escala ? `Mide ${fmtMetros(Math.hypot(sel.x2 - sel.x1, sel.y2 - sel.y1) * d.escala)}. Arrastra sus extremos para ajustarla; la medida también se arrastra.` : 'Calibra la escala para ver los metros.'))
      + acciones(sel.desfase ? '<button class="b b-g" onclick="metrosASuLugarDib()">Medida a su lugar</button>' : '') + apariencia(tamano() + `<div class="dib-acciones-el">${alFrente}</div>`, 'tamaño');
  }
  if (sel?.tipo === 'texto') {
    return seccion('Texto', `<textarea id="dib-texto" rows="2" oninput="textoDib(this.value)" onchange="finTextoDib()" placeholder="Escribe el texto">${esc(sel.texto)}</textarea>`)
      + seccion('Tamaño', `<div class="dib-acciones-el segmento dib-seg">${Object.keys(TAM_TEXTO).map(t => `<button class="${d.tamTexto === t ? 'active' : ''}" onclick="setTamTextoDib(${jsArg(t)})">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>`)
      + apariencia(tamano('Ajuste fino') + fila('Color', colores()) + `<div class="dib-acciones-el">${alFrente}</div>`, 'color');
  }
  if (sel?.tipo === 'leyenda') {
    return seccion('Leyenda', `${sel.entradas.map((e, i) => `<div class="dib-fila"><button class="dib-color" style="background:${e.color}" title="Usar el color elegido" aria-label="Color de la fila ${i + 1}" onclick="leyendaColorDib(${i})"></button>
        <input id="dib-leyenda-${i}" value="${esc(e.texto)}" oninput="leyendaTextoDib(${i}, this.value)" onchange="finEdicionDib()">
        ${sel.entradas.length > 1 ? `<button class="b b-l" onclick="quitarEntradaLeyendaDib(${i})">Quitar</button>` : ''}</div>`).join('')}
      <button class="b b-g" onclick="agregarEntradaLeyendaDib()"><i class="ic ic-plus"></i> Agregar fila</button>`) + apariencia(fila('Color', colores()) + tamano() + `<div class="dib-acciones-el">${alFrente}</div>`, 'color y tamaño');
  }
  if (sel?.tipo === 'tabla') {
    return seccion('Tabla', `${sel.encabezado.map((x, c) => `<div class="field"><label>Encabezado ${c + 1}</label><input id="dib-enc-${c}" value="${esc(x)}" oninput="tablaEncabezadoDib(${c}, this.value)" onchange="finEdicionDib()"></div>`).join('')}
      <div class="field"><label>Filas: una por línea</label><textarea id="dib-filas" rows="4" oninput="tablaFilasDib(this.value)" onchange="finEdicionDib()">${esc(sel.filas.map(f => f.join(', ')).join('\n'))}</textarea></div>`) + apariencia(tamano() + `<div class="dib-acciones-el">${alFrente}</div>`, 'tamaño');
  }
  if (sel) return seccion('', fila('Color', colores()) + fila('Grosor', grosores()) + `<div class="dib-acciones-el">${alFrente}</div>`);
  if (h !== 'seleccionar') return seccion('', fila('Color', colores()) + fila('Grosor', grosores()));

  // Sin selección: la lámina (cajetín), la escala y la imagen
  return panelLamina(d);
}

// Seccionamiento seleccionado: qué lado pasa a otro transformador, cuál lo alimenta y la estructura del poste
function panelCorte(d, c, p, { tamano, acciones, alFrente, nota }) {
  const tol = 14 * Math.max(1, p.w / 1600);
  const lados = ladosDe(d.elementos, c, tol); const lado = lados.find(l => l.ids.includes(c.lado));
  const poste = posteEn(d.elementos, c, tol); const cambio = estructurasCorte(poste?.estructuras);
  const trafos = trafosDe(d.elementos, tol);
  let html = seccion('Lado que pasa a otro trafo', lados.length < 2
    ? nota('Aquí llega una sola red: el corte tiene que quedar entre dos partes de la red.')
    : `<div class="dib-acciones-prop dib-lados">${lados.map(l => `<button class="dib-chip ${lado === l ? 'activo' : ''}" onclick="seccionarLadoDib(${jsArg(l.tramo)})">Hacia ${esc(l.hacia || `el lado ${lados.indexOf(l) + 1}`)}</button>`).join('')}</div>
      ${fila('Lo alimenta', lista('dib-corte-trafo', trafos.map(t => [t.nombre, t.texto]), c.alimenta, 'alimentaCorteDib(', { vacio: 'Elige el transformador', otro: 'Otro (escribir)…', aria: 'Transformador que lo alimenta' }), 'dib-corte-trafo')}
      ${nota(lado ? `Ese lado toma otro color${c.alimenta ? ` y queda como "Red BT trafo ${esc(c.alimenta)}"` : ''}. En la situación actual se ve como una sola red.` : 'Elige el lado que cambia: toma otro color y el nombre de su transformador.')}`);
  html += seccion('Poste', !poste ? nota('El corte está a media línea (sin poste).')
    : cambio.antes.length ? `<label class="insp-check"><input type="checkbox" id="dib-corte-estr" ${c.cambiaEstructura !== false ? 'checked' : ''} onchange="estructuraCorteDib(this.checked)"><span>Cambiar ${esc(cambio.antes.join(' / '))} por <b>${esc(cambio.despues.join(' / '))}</b> (corte secundario)</span></label>`
      : nota('El poste no tiene anotada una estructura que cambie a corte (TS, TD, CE o CR). Si cambia otra, ponla en el poste con "Reemplazar".'));
  const t = trabajos(d).find(x => x.id === c.id);
  html += seccion('En la propuesta', `${t ? `<div class="dib-trabajo-prev"><b>${t.n}</b> ${esc(t.texto)}</div>` : ''}<div class="field"><label>Nota (opcional)</label><input id="dib-detalle-accion" value="${esc(c.detalleAccion || '')}" placeholder="Ej. por sobrecarga del trafo P1" oninput="setDetalleAccionDib(this.value)" onchange="finEdicionDib()"></div>`);
  html += acciones('<button class="b b-g" onclick="girarDib()">Girar 90°</button>');
  return html + apariencia(tamano() + `<div class="dib-acciones-el">${alFrente}</div>`, 'tamaño');
}

// Qué se hace con el elemento en la propuesta (para el plano del memo y la BDI)
// Qué hace cada acción (se lee debajo de los botones al elegirla)
const AYUDA_ACCION = {
  existente: 'No se toca: queda como está hoy.',
  instalar: 'Es nuevo: sale solo en la propuesta, con los datos que le pongas aquí (altura, estructuras, conductor o kVA).',
  reemplazar: 'Se quita lo de hoy y se pone otro en el mismo lugar. Elige abajo lo nuevo: el trabajo dice qué había y qué se pone.',
  retirar: 'Se quita y no se repone: sale en rojo y punteado, y en la columna de retiro de la BDI.',
  trasladar: 'Es el mismo, pero cambia de lugar. Marca dónde queda: en la propuesta sale ahí y la red que llega se mueve con él.',
};
// Más trabajos en este punto, transformador, usuario o tramo (domain/obras.js): TAP, poda, fase, tierra, neutro…
function obrasAqui(sel) {
  const opciones = obrasPara(sel); if (!opciones.length) return '';
  const campo = (o, [c, nombre, tipo]) => { const id = `obra-${o.id}-${c}`; const v = OBRAS[o.k].valor?.(o, sel) ?? o[c] ?? ''; const fn = `setObraDib(${jsArg(o.id)}, ${jsArg(c)}, this.value)`;
    return Array.isArray(tipo) ? `<select id="${id}" aria-label="${nombre}" onchange="${fn}">${tipo.map(([k, t]) => opcion(k, t, v)).join('')}</select>` : `<input id="${id}" ${tipo === 'num' ? 'inputmode="decimal"' : ''} value="${esc(v)}" placeholder="${nombre}" aria-label="${nombre}" onchange="${fn}">`; };
  return `<div class="dib-obras"><h5>Otros trabajos aquí</h5>${(sel.obras || []).filter(o => OBRAS[o.k]).map(o => `<div class="dib-obra"><b>${OBRAS[o.k].nombre}</b><button class="b b-l" aria-label="Quitar ${OBRAS[o.k].nombre}" onclick="quitarObraDib(${jsArg(o.id)})">✕</button>${OBRAS[o.k].campos.length ? `<div>${OBRAS[o.k].campos.map(c => campo(o, c)).join('')}</div>` : ''}${o.k === 'bajadas' ? normaTrafo({ bajadasCal: calBajadas(o, sel), bajadasMat: 'Cobre' }, kvaQueda(sel)) : ''}</div>`).join('')}
    <div class="dib-acciones">${opciones.filter(([k]) => !(sel.obras || []).some(o => o.k === k)).map(([k, t]) => `<button class="dib-chip" onclick="agregarObraDib(${jsArg(k)})">+ ${t}</button>`).join('')}</div></div>`;
}
function seccionPropuesta(sel, d) {
  const actual = accionDe(sel) || 'existente';
  const tramo = sel.tipo === 'polilinea';
  const op = (k, t) => `<button class="dib-chip ${actual === k ? 'activo' : ''}" onclick="setAccionDib(${jsArg(k)})">${t}</button>`;
  // Trasladar es para postes y símbolos (la red los sigue); en un tramo solo si ya lo tenía
  const opciones = Object.entries(ACCIONES_ELEGIBLES).filter(([k]) => k !== 'trasladar' || !tramo || actual === 'trasladar');
  let html = `<div class="dib-lista dib-acciones-prop">${op('existente', 'Sin cambio')}${opciones.map(([k, a]) => op(k, a.nombre)).join('')}</div>
    <div class="page-sub dib-ayuda-accion">${AYUDA_ACCION[actual]}</div>`; if (sel.simbolo === 'usuario') html = '';
  // Reemplazar: qué se pone en su lugar (con los mismos botones de siempre)
  if (actual === 'reemplazar') {
    const r = sel.reemplazo || {};
    const hoy = t => `<div class="page-sub">Hoy: <b>${esc(t || 'sin datos')}</b></div>`;
    let cuerpo = '';
    if (tramo) cuerpo = hoy([sel.conductor?.calibre, sel.conductor?.tipo].filter(Boolean).join(' ')) + conductorCompacto(r.conductor, 'dib-remp', 'setReemplazoConductorDib') + (/plex/.test(r.conductor?.tipo || '') ? '' : neutroCompacto(r.neutro, 'dib-remp-neu', 'setReemplazoNeutroDib'));
    else if (['trafo', 'trafo_nuevo', 'banco'].includes(sel.simbolo)) cuerpo = hoy(kvaTexto(sel.trafos)) + `<div class="field"><label>kVA nuevos (uno por transformador)</label><input id="dib-remp-kva" value="${esc((r.trafos || []).join(', '))}" placeholder="Ej. 50 o 25, 25, 25" onchange="setReemplazoKvaDib(this.value)"></div>${unidadYTap(r, 'dib-remp-tr', 'setReemplazoDatoDib')}${normaTrafo(sel, r.trafos)}`;
    else if (['poste', 'poste_nuevo'].includes(sel.simbolo)) cuerpo = hoy([sel.altura ? `${sel.altura}'` : '', (sel.estructuras || []).join(' / ')].filter(Boolean).join(' · ')) + posteCompacto(r, { id: 'dib-remp', altura: 'setReemplazoAlturaDib', agregar: 'agregarReemplazoEstructuraDib', quitar: 'quitarReemplazoEstructuraDib', escrita: 'agregarReemplazoEstructuraEscritaDib', clave: `${sel.id}-remp`, grupo: grupoEstructurasDe(tramosEnPoste(d, sel)) });
    if (cuerpo) html += `<div class="dib-reemplazo"><h5>Se cambia por</h5>${cuerpo}</div>`;
  }
  // Trasladar: dónde queda (un toque en el plano)
  if (actual === 'trasladar' && !tramo) {
    const m = metrosTraslado(sel, d.escala);
    html += `<div class="dib-reemplazo"><h5>Dónde queda</h5>${d.trasladando === sel.id
      ? `<div class="page-sub"><b>Toca en el plano el lugar nuevo.</b></div><div class="dib-acciones-el"><button class="b b-l" onclick="cancelarTrasladoDib()">Cancelar</button></div>`
      : sel.traslado
        ? `<div class="page-sub">Marcado${m !== null ? `: se mueve <b>${fmtMetros(m)}</b>` : ''}. Se ve con la flecha punteada.</div><div class="dib-acciones-el"><button class="b b-g" onclick="marcarTrasladoDib()">Cambiar el lugar</button><button class="b b-l" onclick="quitarTrasladoDib()">Quitar</button></div>`
        : `<div class="dib-acciones-el"><button class="b b-p" onclick="marcarTrasladoDib()">Marcar dónde queda</button></div>`}</div>`;
  }
  if (actual !== 'existente') html += `<div class="field"><label>Nota (opcional)</label><input id="dib-detalle-accion" value="${esc(sel.detalleAccion || '')}" placeholder="${actual === 'reemplazar' ? 'Ej. madera por concreto' : actual === 'retirar' ? 'Ej. se entrega a bodega' : 'Ej. por servidumbre'}" oninput="setDetalleAccionDib(this.value)" onchange="finEdicionDib()"></div>`;
  html += obrasAqui(sel);
  html += '<div class="page-sub">Sale numerado en el plano para el memo y en la tabla BDI.</div>';
  return seccion('En la propuesta', html);
}
// Plano para el memo: trabajos (armados solos y corregibles) y descarga
function seccionPlanoMemo(d) {
  const l = d.lamina || {}; const lista = trabajos(d); const ocultos = trabajosOcultos(d);
  const pastilla = k => `<span class="dib-prop-acc" style="color:${ACCIONES[k].tinta}">${ACCIONES[k].nombre}</span>`;
  const filas = lista.map(t => t.extra !== undefined
    ? `<div class="dib-prop-trab"><b>${t.n}</b><div><select aria-label="Acción del trabajo ${t.n}" onchange="setTrabajoExtraDib(${t.extra}, 'accion', this.value)">${Object.entries(ACCIONES).map(([k, a]) => `<option value="${k}" ${t.accion === k ? 'selected' : ''}>${a.nombre}</option>`).join('')}</select>
        <input value="${esc(t.texto)}" aria-label="Trabajo ${t.n}" oninput="setTrabajoExtraDib(${t.extra}, 'texto', this.value)"><input class="dib-prop-cant" value="${esc(t.cantidad)}" placeholder="Cant." aria-label="Cantidad del trabajo ${t.n}" oninput="setTrabajoExtraDib(${t.extra}, 'cantidad', this.value)"></div>
        <button class="b b-l" onclick="quitarTrabajoExtraDib(${t.extra})" aria-label="Quitar el trabajo ${t.n}">✕</button></div>`
    : `<div class="dib-prop-trab"><b>${t.n}</b><div>${pastilla(t.accion)}<input value="${esc(t.texto === t.auto.texto ? '' : t.texto)}" placeholder="${esc(t.auto.texto)}" aria-label="Trabajo ${t.n}" oninput="setTrabajoDib(${jsArg(t.id)}, 'texto', this.value)">
        <input class="dib-prop-cant" value="${esc(t.cantidad === t.auto.cantidad ? '' : t.cantidad)}" placeholder="${esc(t.auto.cantidad)}" aria-label="Cantidad del trabajo ${t.n}" oninput="setTrabajoDib(${jsArg(t.id)}, 'cantidad', this.value)"></div>
        <button class="b b-l" onclick="ocultarTrabajoDib(${jsArg(t.id)}, true)" aria-label="Quitar el trabajo ${t.n} de la lista">✕</button></div>`).join('');
  // Los trabajos escritos a mano que todavía están vacíos también se muestran para llenarlas
  const vacias = (l.trabajosExtra || []).map((t, i) => ({ ...t, i })).filter(t => !String(t.texto || '').trim()).map(t => `<div class="dib-prop-trab"><b>+</b><div><select aria-label="Acción del trabajo nuevo" onchange="setTrabajoExtraDib(${t.i}, 'accion', this.value)">${Object.entries(ACCIONES).map(([k, a]) => `<option value="${k}" ${t.accion === k ? 'selected' : ''}>${a.nombre}</option>`).join('')}</select>
      <input value="" placeholder="Ej. Podar árbol entre P3 y P4" aria-label="Trabajo nuevo" onchange="setTrabajoExtraDib(${t.i}, 'texto', this.value, true)"><input class="dib-prop-cant" value="${esc(t.cantidad || '')}" placeholder="Cant." aria-label="Cantidad del trabajo nuevo" oninput="setTrabajoExtraDib(${t.i}, 'cantidad', this.value)"></div>
      <button class="b b-l" onclick="quitarTrabajoExtraDib(${t.i})" aria-label="Quitar el trabajo nuevo">✕</button></div>`).join('');
  return seccion('Plano para el memo', `<div class="page-sub">Una hoja con la red como está hoy y con la propuesta, los trabajos numerados y lo que cambia. Los rótulos se acomodan solos.</div>
    <div class="field"><label>Trabajos a ejecutar (${lista.length})</label>${filas || '<div class="page-sub">Selecciona un poste, transformador o tramo y elige en "En la propuesta" si se instala, reemplaza, retira o traslada. Lo proyectado sale solo.</div>'}${vacias}
      <div class="dib-acciones-el"><button class="b b-g" onclick="agregarTrabajoDib()"><i class="ic ic-plus"></i> Agregar trabajo</button>${ocultos.map(t => `<button class="b b-l" onclick="ocultarTrabajoDib(${jsArg(t.id)}, false)">Volver a poner: ${esc(t.texto.slice(0, 28))}</button>`).join('')}</div>
      <div class="page-sub">Los textos y cantidades se arman solos; escribe encima para cambiarlos.</div></div>
    <div class="dib-acciones-el"><button class="b b-p" onclick="planoMemoDib('copiar')">Copiar el plano</button><button class="b b-g" onclick="planoMemoDib('png')"><i class="ic ic-descargar"></i> PNG</button><button class="b b-g" onclick="planoMemoDib('pdf')"><i class="ic ic-archivo"></i> PDF</button></div>`);
}

function panelLamina(d) {
  const l = d.lamina || {};
  const campo = (k, label, ph = '') => `<div class="field"><label>${label}</label><input id="dib-lam-${k}" value="${esc(l[k] || '')}" placeholder="${esc(ph)}" oninput="setLaminaDib(${jsArg(k)}, this.value)"></div>`;
  const check = (k, label) => `<label class="insp-check"><input type="checkbox" id="dib-lam-${k}" ${l[k] !== false ? 'checked' : ''} onchange="setLaminaDib(${jsArg(k)}, this.checked)"><span>${label}</span></label>`;
  const extra = (k, label) => `<label class="insp-check"><input type="checkbox" id="dib-lam-${k}" ${l[k] === true ? 'checked' : ''} onchange="setLaminaDib(${jsArg(k)}, this.checked)"><span>${label}</span></label>`;
  let html = avisosPlano(d) + seccion('Escala', `<div class="dib-acciones-el"><span class="tg ${d.escala ? 'verde' : 'ambar e-ojo'}">${d.escala ? `1 m = ${(1 / d.escala).toFixed(1)} px` : 'Sin escala'}</span>
    <button class="b b-g" onclick="setHerramientaDib('calibrar')">${d.escala ? 'Recalibrar' : 'Calibrar'}</button>${d.escala ? '<button class="b b-l" onclick="quitarEscalaDib()">Quitar escala</button>' : ''}</div>
    <div class="page-sub">Sin escala también puedes escribir los metros de cada vano al seleccionar el tramo.</div>
    <label class="insp-check anclar-medidas"><input type="checkbox" id="dib-anclar" ${l.anclarMedidas ? 'checked' : ''} onchange="anclarMedidasDib(this.checked)"><span><b>Anclar medidas</b>: los metros de cada vano se quedan como están y puedes mover los postes para acomodar la red sin que cambien. Los tramos nuevos se anclan al terminarlos.</span></label>`);
  html += seccion('Cajetín de la lámina', `<div class="insp-checks">${check('activa', 'Incluir el cajetín (título, simbología, distancias, escala y norte)')}${check('norte', 'Flecha de norte (la captura tiene el norte arriba)')}${check('distanciasEnTramos', 'Metros sobre cada vano de los tramos')}${extra('verCalibre', 'Calibre y tipo de conductor en los vanos')}${extra('verAltura', 'Altura de los postes')}${extra('verEstructuras', 'Estructuras de los postes')}${extra('verAcometidas', 'Acometidas por vano')}</div>
    ${l.activa !== false ? `${campo('titulo', 'Título', 'Ej. Referencia eléctrica o Propuesta')}${campo('subtitulo', 'Descripción', 'Ej. Nuevo transformador para el usuario')}${campo('proyecto', 'Proyecto / WO', 'Ej. WO-01-2025/638')}${campo('fecha', 'Fecha')}${campo('elaboro', 'Elaboró')}
      <div class="field"><label>Tabla de distancias</label><select id="dib-lam-distancias" onchange="setLaminaDib('distancias', this.value)"><option value="auto" ${l.distancias !== 'manual' ? 'selected' : ''}>Automática (entre puntos etiquetados)</option><option value="manual" ${l.distancias === 'manual' ? 'selected' : ''}>Manual</option></select></div>
      ${l.distancias === 'manual' ? `<div class="field"><label>Filas: tramo y metros, una por línea (o pegadas de Excel)</label><textarea id="dib-lam-filas" rows="3" placeholder="P1 – W1, 50" onchange="setLaminaDib('filas', this.value)">${esc((l.filas || []).map(f => f.join(', ')).join('\n'))}</textarea></div>` : ''}
      <div class="page-sub">${l.distancias === 'manual' ? 'Escribe las distancias a mano.' : 'La tabla se arma sola entre los puntos etiquetados que están sobre cada tramo, con los metros de los vanos.'}</div>` : ''}`);
  if (d.fondo) html += seccion('Imagen de fondo', `<label class="dib-opacidad">Más tenue para que la red se lea encima<input id="dib-opacidad" type="range" min="0.2" max="1" step="0.05" value="${d.fondoOpacidad || 1}" oninput="setOpacidadFondoDib(this.value)"></label>
    <div class="dib-acciones-el">${d.elementos.length ? `<button class="b b-g" onclick="setHerramientaDib('encajar')">Encajar el dibujo sobre la imagen</button>` : ''}<button class="b b-l" onclick="quitarFondoDib()">Quitar imagen</button></div>`);
  html += seccionPlanoMemo(d);
  html += seccion('Atajos', '<div class="page-sub">V seleccionar · T tramo · P poste · R transformador · U usuario · E etiqueta · C cota · X texto · Supr borrar · Ctrl+Z deshacer · + / − zoom · 0 ajustar · barra espaciadora + arrastrar para moverte · Ctrl + rueda zoom · Esc soltar</div>');
  return html;
}

// ── Proyectos (en una ventana encima del editor) ──
export function formGuardar() {
  const c = state.dibujo?.paraCaso;
  return `<div class="modal-head"><div class="modal-titulo">Guardar como proyecto</div><button class="modal-cerrar" onclick="setVistaProyectosDib(null)" title="Cerrar">✕</button></div>
    <div class="form-analisis"><div class="field"><label>Nombre</label><input id="dib-proy-nombre" value="${esc(c ? `Plano ${c.codigo}` : '')}" placeholder="Ej. Propuesta nuevo transformador Col. Las Flores"></div>
    <div class="field"><label>Referencia (opcional)</label><input id="dib-proy-ref" value="${esc(c?.codigo)}" placeholder="WO, NC, reclamo…"></div></div>
    <div class="barra-acciones"><button class="b b-p" onclick="guardarComoProyectoDib()">Guardar</button><button class="b b-l" onclick="setVistaProyectosDib(null)">Cancelar</button></div>
    <div class="page-sub">${c ? `Va en el memo de ${esc(c.codigo)}. ` : ''}Queda guardado en la base para el equipo: cualquiera lo abre y lo modifica desde su celular o compu.</div>`;
}
export function listaProyectos(d) {
  const lista = Object.entries(state.dibujos || {}).map(([id, x]) => ({ id, ...x }))
    .sort((a, b) => String(b.editado?.fecha || b.creado?.fecha || '').localeCompare(String(a.editado?.fecha || a.creado?.fecha || '')));
  let html = '<div class="modal-head"><div class="modal-titulo">Proyectos guardados</div><button class="modal-cerrar" onclick="setVistaProyectosDib(null)" title="Cerrar">✕</button></div>';
  if (!lista.length) return html + '<div class="empty"><div class="empty-text">Todavía no hay proyectos guardados.</div></div>';
  return html + `<div class="list">${lista.map(x => `<div class="camp-card dib-proy-card ${d.proyecto?.id === x.id ? 'activo' : ''}"><div class="camp-card-cuerpo">
    <div class="exp-nombre">${esc(x.nombre)}</div>
    <div class="exp-sub">${esc([x.referencia, x.editado ? `Modificado ${fmtDate(x.editado.fecha)} · ${x.editado.por}` : ''].filter(Boolean).join(' · '))}</div>
    <div class="barra-acciones"><button class="b b-p" onclick="abrirProyectoDib(${jsArg(x.id)})">${d.proyecto?.id === x.id ? 'Abierto' : 'Abrir'}</button><button class="b b-l" onclick="eliminarProyectoDib(${jsArg(x.id)})">Eliminar</button></div></div></div>`).join('')}</div>`;
}

// Tipos de los tramos que tienen un vértice en el centro del símbolo
function tramosEnPoste(d, el) {
  const cx = el.x + 30 * el.escala; const cy = el.y + 30 * el.escala;
  return d.elementos.filter(e => e.tipo === 'polilinea' && e.puntos.some(([x, y]) => Math.hypot(x - cx, y - cy) < 2)).map(e => e.tramo);
}
