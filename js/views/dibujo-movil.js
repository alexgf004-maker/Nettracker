// Dibujar en el celular (elegido por el equipo, "pantalla completa"): sin el encabezado ni el menú de la app. Arriba, volver,
// el dibujo, deshacer, Exportar y ⋯; abajo, las herramientas más usadas con su nombre y Más con todas. Encima de ellas, una
// tira dice qué hacer o qué está tocado. Las propiedades se abren en una hoja. En la compu: js/views/dibujo.js
import { partesSVG, viewBoxDib } from '../actions/dibujo.js';
import { SIMBOLOS } from '../domain/dibujo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { ventanasDib } from './bdi.js';
import { barraHerramientas, cabeceraPanel, estadoProyecto, formGuardar, I, listaProyectos, menu, item, menusDib, mini, panel, tituloPanel } from './dibujo.js';

const esc = s => escapeHtml(s ?? '');
export const dibMovil = () => !window.matchMedia?.('(min-width: 901px)').matches;
const PISTA = { tramo: 'Toca cada poste del recorrido', etiqueta: 'Toca el poste y arrastra la etiqueta', cota: 'Arrastra entre dos puntos', texto: 'Toca donde va el texto', flecha: 'Arrastra hasta donde apunta', linea: 'Arrastra para trazarla', rect: 'Arrastra para dibujarlo', elipse: 'Arrastra para dibujarlo', trazo: 'Dibuja a mano alzada', calibrar: 'Traza una línea sobre algo cuya medida conozcas', encajar: 'Arrastra todo el dibujo hasta que calce' };

const cuantos = d => { const n = (f, uno, varios) => { const c = d.elementos.filter(f).length; return c ? `${c} ${c === 1 ? uno : varios}` : ''; }; return [n(e => e.tipo === 'simbolo' && ['poste', 'poste_nuevo'].includes(e.simbolo), 'poste', 'postes'), n(e => e.tipo === 'simbolo' && /^(trafo|banco)/.test(e.simbolo), 'transformador', 'transformadores'), n(e => e.tipo === 'polilinea', 'tramo', 'tramos')].filter(Boolean).join(', ') || 'Dibujo'; };
// Una sola tira según lo que se esté haciendo: el tramo en curso, lo tocado o la herramienta
function tira(d, sel, h) {
  const editar = t => `<button type="button" class="b b-g" onclick="abrirPanelMovilDib(true)">${t}</button>`;
  const caja = (cuerpo, botones = '') => `<div class="dib-tira">${cuerpo}${botones}</div>`; const texto = (t, s = '') => `<div class="dib-tira-t"><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`;
  if (d.tramo) return caja(texto('Trazando el tramo', PISTA.tramo), '<button type="button" class="b b-p" onclick="terminarTramoDib()">Terminar tramo</button>');
  if (sel) return caja(`${sel.tipo === 'simbolo' ? mini(sel.simbolo, 24) : ''}${texto(tituloPanel(d, sel, h), 'Arrástralo para moverlo')}`, `${editar('Editar')}<button type="button" class="dib-btn dib-borrar" aria-label="Borrar" onclick="borrarDib()">${I.borrar}</button>`);
  // Siempre hay tira, del mismo alto: si apareciera al tocar algo, el dibujo se movería debajo del dedo
  if (h === 'seleccionar') return d.elementos.length ? caja(texto(cuantos(d), 'Toca algo para moverlo o editarlo')) : caja(texto('Dibujo en blanco', d.fondo ? 'Elige una herramienta' : 'Elige una herramienta o sube una imagen desde ⋯'));
  const pista = h !== 'simbolo' ? PISTA[h] : d.simbolo === 'seccionamiento' ? 'Toca el poste donde se corta la red' : 'Toca donde va';
  return caja(texto(tituloPanel(d, sel, h), pista), editar(h === 'calibrar' || h === 'encajar' ? 'Ajustar' : 'Opciones'));
}

const USADAS = [['Mover', 'seleccionar'], ['Tramo', 'tramo'], ['Poste', 'poste', 1], ['Trafo', 'trafo', 1], ['Usuario', 'usuario', 1], ['Etiqueta', 'etiqueta']];
function abajo(d, h) {
  const activa = ([, k, simbolo]) => (simbolo ? h === 'simbolo' && d.simbolo === k : h === k); const otra = !USADAS.some(activa);
  const boton = u => `<button type="button" class="${activa(u) ? 'on' : ''}" aria-pressed="${activa(u)}" onclick="${u[2] ? 'setSimboloDib' : 'setHerramientaDib'}(${jsArg(u[1])})">${u[2] ? mini(u[1], 24) : I[u[1]]}<small>${u[0]}</small></button>`;
  // Con una de las de Más activa, ese botón muestra cuál es
  const icono = !otra ? I.mas3 : h === 'simbolo' ? (d.simbolo === 'seccionamiento' ? I.corte : mini(d.simbolo, 24)) : I[h] || I.mas3;
  return `<nav class="dib-usadas" aria-label="Herramientas">${USADAS.map(boton).join('')}<button type="button" class="${otra ? 'on' : ''}" aria-label="Más herramientas" onclick="hojaHerramientasDib(true)">${icono}<small>Más</small></button></nav>`;
}

export function dibujarMovil(d, sel, h) {
  const p = partesSVG(d); const estado = estadoProyecto(d); const m = menusDib(d);
  const tit = t => `<div class="dib-menu-tit">${t}</div>`; const hayTramos = d.elementos.some(e => e.tipo === 'polilinea');
  const mas = menu('⋯', [
    ...m.archivo, tit('Imagen de fondo'), ...m.fondo, tit('Lámina'),
    item('Datos de la lámina', 'verLaminaDib()', { sub: 'Título, cajetín, simbología y propuesta' }),
    hayTramos ? item(d.lamina?.anclarMedidas ? 'Soltar las medidas' : 'Anclar las medidas', `anclarMedidasDib(${!d.lamina?.anclarMedidas})`, { sub: d.lamina?.anclarMedidas ? 'Los metros no cambian al mover los postes' : 'Para mover los postes sin que cambien los metros' }) : '',
    d.elementos.length ? item('Ordenar rótulos', 'ordenarRotulosDib()', { sub: 'Cada uno junto a su punto, sin que se tapen' }) : '',
    item(d.escala ? 'Recalibrar la escala' : 'Calibrar la escala', "setHerramientaDib('calibrar')", { sub: d.escala ? `1 m = ${(1 / d.escala).toFixed(1)} px` : 'Para que los tramos digan sus metros' }),
    item('Rehacer', 'rehacerDib()', { deshabilitado: !d.rehacer.length }),
  ], { titulo: 'Más opciones', chev: false });
  let html = `<div class="dib-pagina dib-app dib-movil ${state.dibPanelMovil ? 'panel-movil' : ''}">
    <div class="dib-arriba"><button type="button" class="lev-top-btn" aria-label="${d.paraCaso ? 'Volver al memo' : 'Volver'}" onclick="volverDib()"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>
      <div class="lev-top-nombre"><b>${esc(estado.nombre)}</b><small class="${estado.color}">${estado.texto}</small></div>
      <button type="button" class="lev-top-btn" aria-label="Deshacer" onclick="deshacerDib()" ${d.historial.length ? '' : 'disabled'}>${I.deshacer}</button>${menu('Exportar', m.exportar, { clase: 'b-p', titulo: 'Exportar', chev: false })}${mas}</div>
    <div class="dib-lienzo"><svg id="dib-svg" class="dib-svg herr-${h}" viewBox="${viewBoxDib(d)}" onwheel="dibRueda(event)" onpointerdown="dibPointerDown(event)" onpointermove="dibPointerMove(event)" onpointerup="dibPointerUp(event)" onpointercancel="dibPointerUp(event)"><rect width="${p.w}" height="${p.H}" fill="#ffffff"/>${p.fondo}<g id="dib-capa">${p.capa}</g><g id="dib-cajetin">${p.cajetin}</g></svg>
      <button type="button" class="lev-cuadro dib-ver-todo" aria-label="Ver todo el dibujo" onclick="ajustarVistaDib()"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div>
    ${tira(d, sel, h)}${abajo(d, h)}
    <aside class="dib-panel" aria-label="Propiedades">${cabeceraPanel(d, sel, h, p)}<div class="dib-panel-cuerpo">${panel(d, sel, h, p)}</div></aside>`;
  if (state.dibHoja) html += `<div class="dib-hoja-fondo" onclick="if (event.target === this) hojaHerramientasDib(false)"><div class="dib-hoja" role="dialog" aria-label="Herramientas"><div class="lev-hoja-cab"><b>Herramientas</b><button type="button" class="lev-hoja-x" aria-label="Cerrar" onclick="hojaHerramientasDib(false)"><i class="ic ic-x"></i></button></div>${barraHerramientas(d, h, true)}</div></div>`;
  html += ventanasDib(d);
  if (state.dibProyectos) html += `<div class="modal-overlay dib-modal" onclick="if (event.target === this) setVistaProyectosDib(null)"><div class="modal hoja">${state.dibProyectos === 'lista' ? listaProyectos(d) : formGuardar()}</div></div>`;
  return html + '</div>';
}
