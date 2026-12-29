// Piezas comunes de las pestañas de una campaña (propuesta A, "la lista primero", elegida por el equipo): la barra con
// el buscador y Archivos, los contadores que filtran la lista y la hoja con todo lo que entra a la app o sale de ella
import { hayTXTEnMemoria, recalculablesBT } from '../actions/resultados.js';
import { casosPorValidar, listadoAMedir, usuariosParaValidacion } from '../domain/multiplicadores.js';
import { diasEntre, flujoBT } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const dia = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : ''); // 24/9
export const diaSem = f => (f ? `${DIAS[new Date(`${f}T12:00`).getDay()]} ${dia(f)}` : ''); // jue 24/9

// ── Buscador ── El mismo para todas las pestañas: lo que se escribió sigue al pasar de una a otra
const plano = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const buscado = () => (state.casosBusqueda || '').trim();
export function coincide(...valores) { const q = plano(buscado()); return !q || valores.some(v => plano(v).includes(q)); }
export const coincideCaso = (x, ...mas) => coincide(x.codigo, x.codigoEnte, x.nc, x.nombre, x.direccion || x.direccionEnte, x.programa?.equipo, ...mas);

// Contadores que filtran la lista. lista: [[clave, cuántos, texto, tono]]; tocar el que está puesto vuelve a todos
export function contadores(lista, sel, fn) {
  return `<div class="camp-cont n${lista.length}" role="group" aria-label="Filtrar la lista">${lista.map(([k, n, t, tono = '']) => `<button class="${tono} ${k === sel ? 'sel' : ''} ${n ? '' : 'cero'}" aria-pressed="${k === sel}" onclick="${fn}(${jsArg(k === sel ? 'todos' : k)})"><b>${n}</b> ${t}</button>`).join('')}</div>`;
}
// Tipo de caso (CR, DA o DF; en Casos, también Todos) cuando la campaña trae más de uno, con los FT de cada uno
export const tiposDeCaso = (tipos, n, ft, sel, fn) => (tipos.length > 1 ? `<div class="segmento camp-tipos">${tipos.map(t => `<button class="${t === sel ? 'active' : ''}" aria-pressed="${t === sel}" onclick="${fn}(${jsArg(t)})">${t === 'todos' ? 'Todos' : t} <b>${n[t]}</b>${ft[t] ? ` <small class="ro">${ft[t]} FT</small>` : ''}</button>`).join('')}</div>` : '');

// Resumen de arriba (Casos, Fechas, Resultados y Mediciones): una sola barra que reparte los casos y sus números, que
// filtran la lista. grupos: [[clave, cuántos, texto, color, cuántos en la barra]]; el último dato solo si es otro (un caso
// puede contar en dos números, pero va una vez en la barra). El total solo sale en la compu: así la lista queda más arriba
export const tira = (partes, sel = 'todos') => `<div class="res-tira" aria-hidden="true">${partes.filter(([, n]) => n).map(([k, n, color]) => `<i class="${color} ${sel === 'todos' || sel === k ? '' : 'baja'}" style="flex-grow:${n}"></i>`).join('')}</div>`;
export function resumenCampana({ grupos, sel, fn, total, que, nota = '', fina = false }) {
  const hay = grupos.filter(([, n]) => n); const puesto = hay.find(([k]) => k === sel);
  return `<section class="res-resumen ${fina ? 'fina' : ''}"><p class="res-total en-pc"><b>${total}</b> ${que}</p>${tira(hay.map(([k, n, , color, barra = n]) => [k, barra, color]), (puesto?.[4] ?? puesto?.[1]) ? sel : 'todos')}
    <div class="res-cont" role="group" aria-label="Filtrar la lista">${hay.map(([k, n, t, color]) => `<button class="${k === sel ? 'sel' : ''}" aria-pressed="${k === sel}" onclick="${fn}(${jsArg(k === sel ? 'todos' : k)})"><i class="${color}"></i><b>${n}</b> <span>${t}</span></button>`).join('')}</div>${puesto ? `<p class="camp-nota res-viendo"><span>Viendo ${puesto[1]} de ${total} ${que.split(' ')[0]}</span><button class="eqf-link" onclick="${fn}('todos')">Ver todos</button></p>` : nota ? `<p class="camp-nota">${nota}</p>` : ''}</section>`;
}

// El círculo con el estado, a la izquierda de cada caso (color: el mismo de la barra)
const TRAZO = { check: 'M5 12.5l4.5 4.5L19 7.5', equis: 'M7 7l10 10M17 7L7 17', alerta: 'M12 5.5v8M12 18.2v.2', menos: 'M6.5 12h11', mas: 'M12 6.5v11M6.5 12h11' };
export const circulo = (color, icono, titulo) => `<span class="res-ic ${color}" role="img" aria-label="${titulo}" title="${titulo}">${TRAZO[icono] ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TRAZO[icono]}"/></svg>` : `<i class="ic ic-${icono}"></i>`}</span>`;

// Lo de la derecha de un equipo en campo: el día de retiro y cuántos días lleva
export function avanceCampo(desde, hasta, hoy) {
  if (!desde || !hasta) return '<span class="res-av"><span class="pil cam">En campo</span><small>sin día de retiro</small></span>';
  const total = Math.max(1, diasEntre(desde, hasta)); const van = diasEntre(desde, hoy); const faltan = diasEntre(hoy, hasta);
  return `<span class="res-av"><span class="pil cam">Retiro ${faltan === 0 ? 'hoy' : faltan === 1 ? 'mañana' : diaSem(hasta)}</span><span class="res-barra"><i style="width:${Math.max(0, Math.min(100, van / total * 100)).toFixed(1)}%"></i></span>${faltan < 0 ? `<small class="tarde">atrasado ${cuantos(-faltan, 'día', 'días')}</small>` : `<small>${van ? `día ${van} de ${total}` : 'instalado hoy'}</small>`}</span>`;
}

// Lo de arriba de cada pestaña: el buscador con Archivos (queda fijo al bajar por la lista) y los contadores. En la compu
// van en una sola línea si caben. izq: lo que va en lugar del buscador; accion: botones de la compu después de Archivos
export function barraCampana(c, { izq = '', filtros = '', accion = '', ayuda = '' } = {}) {
  const q = state.casosBusqueda || ''; const larga = accion && filtros.includes('camp-cont') ? 'media' : '';
  const buscar = `<label class="camp-busca"><i class="ic ic-buscar"></i><input id="camp-buscar" aria-label="Buscar un caso" placeholder="Código, NC o nombre" autocomplete="off" value="${esc(q)}" oninput="setCasosBusqueda(this.value)">${q ? '<button type="button" class="camp-borrar" aria-label="Borrar la búsqueda" onclick="setCasosBusqueda(\'\')">✕</button>' : ''}</label>`;
  return `<div class="camp-top ${larga}"><div class="camp-barra">${izq || buscar}${archivos(c, ayuda)}${accion}</div>${filtros ? `<div class="camp-filtros">${filtros}</div>` : ''}</div>`;
}

// ── Archivos ── La hoja siempre está en la página, aunque cerrada no se vea: así lo que se suelta en la pantalla llega
// directo a su lugar (arrastrar.js busca los campos de archivo que tiene la pantalla abierta)
const opcion = (icono, titulo, sub, clic, extra = '') => `<button class="camp-op" onclick="cerrarArchivosCampana(); ${clic}" ${extra}><i class="ic ic-${icono}"></i><b>${titulo}</b><small>${sub}</small></button>`;
const opcionArchivo = (icono, titulo, sub, tipos, cambia, extra) => `<label class="camp-op" tabindex="0" role="button"><i class="ic ic-${icono}"></i><b>${titulo}</b><small>${sub}</small><input type="file" accept="${tipos}" ${extra} hidden onchange="cerrarArchivosCampana(); ${cambia}"></label>`;

function archivos(c, ayuda) {
  const abierto = state.campArchivos === c.clave; const k = jsArg(c.clave); const suyo = `data-clave="${esc(c.clave)}"`; const mt = !flujoBT(c.area); const hay = c.casos.length > 0;
  const nMedir = mt ? listadoAMedir(c.casos).filas.length : 0; const nValidar = mt ? casosPorValidar(c.casos).length : 0; const nTap = mt ? usuariosParaValidacion(c.casos).length : 0;
  const grupos = [
    ['Traer a la app', [
      opcionArchivo('subir', 'TXT de las mediciones', 'Se analizan al subirlos', '.txt', `analizarTXT(${k}, this.files); this.value=''`, `data-recibe="medicion" ${suyo} multiple`),
      hayTXTEnMemoria(c.clave) || recalculablesBT(c.clave).length ? opcion('repetir', 'Recalcular', 'Con los datos actuales, sin volver a subir los TXT', `recalcularTXT(${k})`) : '',
      opcionArchivo('excel', 'Control de puntos', 'Llena CT, medidor, alimentador y urbanidad', '.xlsx,.xls,.csv', `subirArchivoCampana(${k}, 'control', this.files)`, `data-recibe="control" ${suyo}`),
      `<div class="camp-op-dos">${opcion('map-pin', 'Coordenadas', 'De la base de la app', `completarCoordenadasBase(${k})`)}<label class="eqf-link" tabindex="0" role="button" title="Desde un Excel o CSV con NC, latitud y longitud">De un archivo<input type="file" accept=".xlsx,.xls,.xlsm,.csv" data-recibe="coordenadas" ${suyo} hidden onchange="cerrarArchivosCampana(); subirArchivoCampana(${k}, 'coordenadas', this.files)"></label></div>`,
      mt ? opcionArchivo('sliders', 'Multiplicadores', 'Una hoja ya hecha, con sus Fechas y equipos', '.xlsx,.xlsm,.xls', 'importarMultiplicadores(this.files)', 'data-recibe="multiplicadores"') : '',
      opcionArchivo('calendario-dias', 'Programación', 'La fecha de cada caso', '.xlsx,.xls', 'importarProgramacion(this.files)', 'data-recibe="programacion"'),
      opcion('clipboard', 'Planillas del contratista', 'Horas, energía y datos', `abrirPlanillasContratista(${k})`),
    ]],
    ['Sacar de la app', [
      opcion('excel', 'Listado de casos', 'Excel con todos los datos', `exportarListado(${k})`),
      opcion('mapa', 'Mapa para My Maps', 'Los casos en Google', `exportarMapa(${k})`),
      mt ? opcion('ruta', `Listado a medir (${nMedir})`, 'Para la ruta del contratista', `exportarListadoAMedir(${k})`, 'title="Todos menos cliente de baja, acceso denegado y conexión no posible"') : '',
      mt ? opcion('sliders', 'Excel de multiplicadores', 'Con la configuración de cada caso', `exportarMultiplicadores(${k})`) : '',
      opcion('calendario-dias', 'Excel de la programación', 'Los casos con su Fecha y su equipo', `exportarProgramacion(${k})`),
      opcion('cuadro-check', 'Cuadro resumen', 'El que se entrega', `exportarCuadroResumen(${k})`),
      opcion('grafica', 'Análisis', 'El Resumen de la macro', `exportarAnalisis(${k})`),
      opcionArchivo('archivo-editar', 'Corregir TXT', 'Para DELSUR: con comas y sin columnas repetidas', '.txt', "corregirArchivosTXT(this.files); this.value=''", 'data-encima multiple'),
    ]],
    ['Por validar', [
      nValidar ? opcion('excel', `Listado por validar (${nValidar})`, 'Los pendientes y los de acceso denegado', `exportarPorValidar(${k}, 'listado')`) : '',
      nValidar ? opcion('mapa', 'Mapa por validar', 'Los mismos casos en Google', `exportarPorValidar(${k}, 'mapa')`) : '',
      nTap ? opcion('validacion', `Validación de TAP (${nTap})`, 'El TAP estimado vuelve al multiplicador', `crearValidacionTap(${k})`) : '',
    ]],
  ].map(([t, l]) => [t, l.filter(Boolean)]).filter(([, l]) => hay && l.length);
  if (!grupos.length) return '';
  return `<div class="camp-arch ${abierto ? 'abierto' : ''}"><button class="camp-b" data-abre aria-haspopup="dialog" aria-expanded="${abierto}" onclick="abrirArchivosCampana(${k})"><i class="ic ic-archivo"></i> Archivos<i class="ic ic-chevron-down en-pc"></i></button>
    <div class="camp-velo" onclick="if (event.target === this) cerrarArchivosCampana()"><div class="camp-hoja g${grupos.length}" role="dialog" aria-label="Archivos de la campaña" tabindex="-1" onkeydown="teclaArchivosCampana(event)">
      <div class="camp-hoja-t"><h2>Archivos</h2><button class="modal-cerrar" onclick="cerrarArchivosCampana()" title="Cerrar">✕</button></div>
      <div class="camp-grupos">${grupos.map(([t, l]) => `<div><h3>${t}</h3>${l.join('')}</div>`).join('')}</div>${ayuda ? `<details class="ayuda">${ayuda}</details>` : ''}</div></div></div>`;
}

// ── Lista ── Una sola tabla: en el celular cada fila queda en tres líneas (código, nombre y sus datos) con lo que
// importa de esa pestaña a la derecha (.der) y, si hace falta, una línea más (.abajo). fts: { titulo, filas } de los casos
// fuera de tolerancia, que van primero en su bloque rojo (en el celular, una tarjeta aparte)
export function tablaCampana(cab, filas, fts = { filas: [] }) {
  const hay = fts.filas.length > 0; const nada = () => `<tr class="vacia"><td colspan="${cab.length}">${buscado() ? `No hay casos con “${esc(buscado())}”` : 'No hay casos con ese filtro'}</td></tr>`;
  return `<div class="camp-lista ${hay ? 'con-ft' : ''}"><div class="tabla-scroll"><table class="camp-t ${cab.length > 8 ? 'ancha' : ''}"><thead><tr>${cab.map(t => `<th class="${t === 'Dirección' ? 'dir' : ''}">${t}</th>`).join('')}</tr></thead>
    ${hay ? `<tbody class="camp-fts"><tr class="quieta camp-fts-t"><th colspan="${cab.length}" scope="rowgroup"><div>${fts.titulo}</div></th></tr>${fts.filas.join('')}</tbody>` : ''}${filas.length || !hay ? `<tbody>${filas.join('') || nada()}</tbody>` : ''}</table></div></div>`;
}
// Primera celda: código, nombre y (en el celular) la línea de datos; notas: líneas que salen siempre; icono: el círculo
// con el estado, a la izquierda
export const celdaCaso = (x, datos, notas = [], icono = '') => `<td class="cod ${icono ? 'con-ic' : ''}">${icono}<b>${esc(x.codigo || x.codigoEnte)}</b><span class="nom">${esc(x.nombre)}</span>${datos ? `<small class="en-cel">${datos}</small>` : ''}${notas.filter(Boolean).map(t => `<small class="nota">${t}</small>`).join('')}</td>`;
export const enLinea = partes => partes.filter(Boolean).map(esc).join(' · ');
