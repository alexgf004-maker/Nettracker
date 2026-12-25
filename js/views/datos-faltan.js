// Control de casos, "Faltan": se elige un dato y se llena en todos los casos seguidos (propuesta B elegida por el equipo)
import { interfazFaltan } from '../actions/datos-faltan.js';
import { claveDato, DATOS, datosQueFaltan, datoSugerido } from '../domain/datos-faltan.js';
import { casosConocidos } from '../domain/equipo-trabajo.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { hoyLocal, MESES } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const POR_LISTA = 30;
const AYUDA = { ds: 'Escribe el transformador de cada caso. Se guarda solo.', al: 'Escribe el alimentador de cada caso. Se guarda solo. En MT, con la tensión: AL013-23000.', fechas: 'Pasos que ya se hicieron, porque el caso va más adelante, pero no tienen fecha. Se guarda solo.', res: 'Casos con el trabajo ejecutado: ¿resolvió el problema o solo ayudó al usuario?' };
const mesTexto = m => (/^\d{4}-\d{2}/.test(m) ? `${MESES[Number(m.slice(5, 7)) - 1].toLowerCase()} de ${m.slice(0, 4)}` : '');

export function faltanVista(area = areaVista()) {
  const hoy = hoyLocal(); const todos = casosConocidos(state.campanas, listaExpedientes(state.reclamos, state.records, hoy)); const de = x => !area || x.area === area;
  return { todos, ...datosQueFaltan(todos.filter(de), todosFT(state.campanas, state.reclamos, state.records, hoy).filter(de), hoy, state.faltan?.tocados) };
}
const casoDe = c => (c.clave === 'reclamo' ? state.reclamos?.[c.id] : state.campanas?.[c.clave]?.casos?.[c.id]);
const anotado = c => { const x = casoDe(c); return [x?.ct, x?.corte].filter(Boolean).join(' / '); };

export function renderFaltan(f) {
  const u = interfazFaltan(); const dato = u.dato || Object.keys(DATOS).find(d => f.faltan[d]) || 'ds'; const lista = f[dato]; const n = u.todos ? lista.length : POR_LISTA;
  const pest = d => `<button type="button" class="${d === dato ? 'on' : ''}" aria-pressed="${d === dato}" onclick="setDatoFaltan('${d}')"><b>${f.faltan[d]}</b><span>${d === 'ds' ? 'Trafo (DS)' : DATOS[d]}</span></button>`;
  const filas = lista.slice(0, n).map(c => fila(dato, c, f.todos)).join('');
  return `<div class="dfa cft"><div class="dfa-tabs">${Object.keys(DATOS).map(pest).join('')}</div>${filas ? `<p class="cft-nota">${AYUDA[dato]}</p><div class="dfa-lista">${filas}</div>` : `<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">${f.casos ? 'Este dato está completo en todos los casos.' : 'No falta ningún dato en los casos FT ni en los reclamos.'}</div></div>`}
    ${lista.length > n ? `<button type="button" class="inst-prim sec" onclick="verMasFaltan()">Ver los otros ${lista.length - n}</button>` : ''}</div>`;
}

function fila(dato, c, todos) {
  const arg = `${jsArg(c.clave)}, ${jsArg(c.id)}`; const abrir = c.ft ? `abrirFT(${arg})` : `irAReclamo(${jsArg(c.id)})`; const id = `df-${dato}-${claveDato(c).replace(/[^\w-]/g, '-')}`; const nombre = c.nombre || (c.nc ? `NC ${c.nc}` : 'Usuario');
  const otro = dato === 'ds' && !c.ds ? anotado(c) : '';
  const quien = `<div class="dfa-q"><b>${esc(nombre)}</b><small><button type="button" class="eqf-link" aria-label="Abrir ${esc(c.codigo)}" onclick="${abrir}">${esc(c.codigo)}</button>${mesTexto(c.mes) ? `, ${mesTexto(c.mes)}` : ''}${otro ? `. Tiene anotado ${esc(otro)}` : ''}</small></div>`;
  const caja = (cuerpo, clase = '') => `<div class="eqf-caja dfa-f ${clase} ${c.listo ? 'listo' : ''}" data-caso="${esc(c.codigo)}">${quien}${cuerpo}</div>`;
  if (dato === 'fechas') return caja(`<div class="dfa-fechas">${c.pasos.map(p => `<label><span>${esc(p.titulo)}</span><input type="date" id="${id}-${p.k}" max="${hoyLocal()}" value="${esc(p.fecha)}" onchange="llenarFechaFaltan(${arg}, ${jsArg(p.k)}, this.value, ${jsArg(c.inicio)})"></label>`).join('')}</div>`, 'alta');
  if (dato === 'res') {
    const a = c.arreglo; const b = (t, texto) => `<button type="button" class="inst-prim sec" onclick="responderFaltan(${arg}, '${t}')">${texto}</button>`;
    return caja(a ? `<div class="dfa-ya">${ic('check')}<span>${a.tipo === 'fondo' ? 'Sí, de fondo' : 'Solo al usuario'}</span><button type="button" class="eqf-link" aria-label="Corregir ${esc(c.codigo)}" onclick="responderFaltan(${arg}, '')">Corregir</button></div>` : `<div class="cft-par">${b('fondo', 'Sí, de fondo')}${b('temporal', 'Solo al usuario')}</div>`, 'alta');
  }
  const valor = dato === 'ds' ? c.ds : c.alim && (casoDe(c)?.alimentador || c.alim); const mt = c.area !== 'CPT BT'; const s = !valor && !(dato === 'al' && mt) && datoSugerido(dato, c, todos);
  return caja(`<div class="dfa-v"><input id="${id}" autocomplete="off" autocapitalize="characters" aria-label="${DATOS[dato]} de ${esc(c.codigo)}" placeholder="${dato === 'ds' ? 'DS' : mt ? 'AL013-23000' : 'AL'}" value="${esc(valor)}" onchange="llenarDatoFaltan('${dato}', ${arg}, this.value)">${valor ? ic('check') : ''}</div>${s ? `<button type="button" class="eqf-link dfa-sug" onclick="llenarDatoFaltan('${dato}', ${arg}, ${jsArg(s.valor)})">Usar ${esc(s.valor)}, de ${esc(s.de)}</button>` : ''}`);
}
