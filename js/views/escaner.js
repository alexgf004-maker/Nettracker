// Ventana para escanear la viñeta de un equipo (actions/escaner.js) y lo que toca con él (domain/escaner.js)
import { buscarDatosCaso } from '../actions/planilla.js';
import { queToca } from '../domain/escaner.js';
import { esClaseA } from '../domain/inventario.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { eqSt, escapeHtml, jsArg } from '../utils.js';
import { COLOR_ESTADO } from './ficha-equipo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const AVISOS = { abriendo: 'Abriendo la cámara…', pausa: 'Abriendo la cámara…', sinPermiso: 'La cámara está bloqueada para esta página. Permítela en los ajustes del navegador o escribe el número.', noHay: 'No se pudo abrir la cámara. Escribe el número de la viñeta.', sinLector: 'No se pudo cargar el lector de códigos. Revisa la señal o escribe el número.' };

function visor(e) {
  if (e.camara === 'lista') return `<div class="esc-camara" id="esc-camara"><span class="esc-marco"></span><p>Apunta al código de la viñeta</p>${e.linterna === null ? '' : `<button type="button" class="esc-luz ${e.linterna ? 'on' : ''}" aria-pressed="${!!e.linterna}" onclick="linternaEscaner()" title="Linterna" aria-label="Linterna">${ic('linterna')}</button>`}</div>`;
  if (e.foto) return `<div class="esc-leido"><img src="${e.foto}" alt="Lo que se leyó"><button type="button" class="inst-prim sec" onclick="encenderCamara()">${ic('escanear')} Escanear otro</button></div>`;
  if (e.camara === 'apagada') return `<button type="button" class="inst-prim sec" onclick="encenderCamara()">${ic('escanear')} ${e.codigo ? 'Escanear otro' : 'Usar la cámara'}</button>`;
  const reintentar = ['sinPermiso', 'noHay', 'sinLector'].includes(e.camara);
  return `<div class="esc-camara esc-nada"><p>${AVISOS[e.camara]}</p>${reintentar ? '<button type="button" class="b b-g" onclick="encenderCamara()">Intentar otra vez</button>' : ''}</div>`;
}

const fila = (titulo, sub, onclick) => `<button type="button" class="esc-fila" onclick="${onclick}"><span><b>${titulo}</b><small>${sub}</small></span><em>Abrir</em></button>`;
const boton = (texto, onclick, sec = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" onclick="${onclick}">${texto}</button>`;

function equipo(e, eq) {
  const t = queToca(eq, state.records, hoyLocal(), codigo => buscarDatosCaso(codigo)?.nombre || ''); const id = jsArg(eq.id); const inst = jsArg(t.id);
  const elegir = e.para === 'elegir'; const libre = eqSt(eq) !== 'instalado' && !['fuera', 'mantenimiento'].includes(eq.condicion || 'bueno');
  const acciones = elegir ? (libre ? boton('Elegir para esta instalación', `accionEscaner('elegir', ${id})`) : `<div class="cft-av rojo">${ic('alerta')}<span>No se puede elegir para esta instalación.</span></div>`)
    : t.accion === 'retirar' ? boton('Retirar', `accionEscaner('retirar', ${inst})`) : t.accion === 'descargar' ? boton('Registrar descarga', `accionEscaner('descargar', ${inst})`) + (libre ? boton('Instalar', `accionEscaner('instalar', ${id})`, true) : '')
      : t.accion === 'instalar' ? boton('Instalar', `accionEscaner('instalar', ${id})`) : '';
  return `<section class="eqf-caja esc-eq"><div class="esc-t"><span><b>${esc(eq.serie)}</b><small>${esc([eq.vineta ? `Viñeta ${eq.vineta}` : 'Sin viñeta anotada', eq.modelo, esClaseA(eq) ? 'clase A' : ''].filter(Boolean).join(', '))}</small></span><span class="pil ${COLOR_ESTADO[t.est.clave]}">${esc(t.est.label)}</span></div>
      <p class="${t.toca ? 'toca' : ''}">${esc(t.texto)}</p>
      ${elegir ? '' : `${t.est.inst ? fila('Ver la instalación', 'Fotos, ubicación y notas', `accionEscaner('ver', ${inst})`) : ''}${fila('Ficha del equipo', 'Historial y condición', `accionEscaner('ficha', ${id})`)}`}</section>${acciones}`;
}

function resultado(e) {
  const eq = state.equipos.find(x => x.id === e.equipoId); if (eq) return equipo(e, eq);
  if (!e.codigo) return '';
  const lista = e.parecidos.map(id => state.equipos.find(x => x.id === id)).filter(Boolean);
  if (!lista.length) return `<div class="cft-av amarillo">${ic('alerta')}<span>Ningún equipo tiene la viñeta o la serie <b>${esc(e.codigo)}</b>.</span></div>`;
  return `<section class="eqf-caja"><div class="esc-pre">No hay uno solo con <b>${esc(e.codigo)}</b>. ¿Cuál es?</div>${lista.map(x => `<button type="button" class="esc-fila" onclick="elegirEscaner(${jsArg(x.id)})"><span><b>${esc(x.serie)}</b><small>${esc([x.vineta ? `Viñeta ${x.vineta}` : '', x.modelo].filter(Boolean).join(', '))}</small></span><em>Es este</em></button>`).join('')}</section>`;
}

export function renderEscaner() {
  const e = state.escaner;
  return `<div class="modal-overlay"><div class="modal hoja cft esc" role="dialog" aria-label="Escanear equipo"><div class="modal-head"><div class="modal-titulo">Escanear equipo</div><button class="modal-cerrar" onclick="cerrarEscaner()" title="Cerrar">✕</button></div>
    <div class="cft-form">${visor(e)}${resultado(e)}
      <form class="esc-mano" onsubmit="buscarEscaner(document.getElementById('esc-texto').value); return false"><input id="esc-texto" autocomplete="off" autocapitalize="characters" enterkeyhint="search" placeholder="O escribe la viñeta o la serie" aria-label="Viñeta o serie" value="${esc(e.texto)}" oninput="setTextoEscaner(this.value)"><button class="b b-g" type="submit">Buscar</button></form></div></div></div>`;
}
