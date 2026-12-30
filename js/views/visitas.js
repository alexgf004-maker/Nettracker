// "Para visitar", la hoja de visita de cada caso y "Guardado en este teléfono" (propuesta elegida por el equipo)
import { cuandoGuardado } from '../actions/conexion.js';
import { yaGuardada, guardaEnTelefono } from '../actions/telefono.js';
import { revisadoDe, visitaAbierta, visitas } from '../actions/visitas.js';
import { puede } from '../actions/practica.js';
import { porEnviar } from '../firebase.js';
import { cuandoVisitar, medicionDe } from '../domain/visitas.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';
import { areaHero, heroSeccion } from './componentes.js';
import { graficaTiempo } from './grafica-tiempo.js';
import { COLOR_FASE } from './medicion-bloques.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const n = v => Number(v).toLocaleString('en-US');
const ic = (i, c = '') => `<span class="vis-ic ${c}"><i class="ic ic-${i}"></i></span>`;
const tarjeta = (i, c, b, s) => `<div class="vis-caja vis-estado" role="status">${ic(i, c)}<span><b>${b}</b>${s ? `<small>${s}</small>` : ''}</span></div>`;
const titulo = (t, s, lado = '') => `<div class="vis-titulo"><div><h1>${t}</h1><p>${s}</p></div>${lado}</div>`;
const guardadoEl = () => (state.guardadoT ? cuandoGuardado(state.guardadoT) : '');

// Qué tan listo está el teléfono para los casos de la lista
function estadoLista(l) {
  if (!guardaEnTelefono() || !l.length) return '';
  const listos = l.filter(v => yaGuardada(medicionDe(v))).length; const t = state.telefono;
  if (!t || !state.guardadoT || t.app === false) return tarjeta('reloj', '', 'Guardando en el teléfono…', 'Deja la app abierta un momento con señal.');
  if (listos === l.length) return tarjeta('check', 'ok', l.length === 1 ? 'Abre sin señal' : `Los ${l.length} abren sin señal`, `${l.length === 1 ? 'Guardado' : 'Guardados'} ${guardadoEl()}`);
  if (t.corriendo) return tarjeta('reloj', '', 'Guardando las mediciones…', `Van ${listos} de ${l.length}. Deja la app abierta con señal.`);
  return tarjeta('alerta', 'am', `A ${l.length - listos} le${l.length - listos === 1 ? '' : 's'} falta la medición`, 'Sus datos sí abren sin señal. La medición se guarda sola cuando haya señal.');
}

function fila(v) {
  const c = cuandoVisitar(v);
  return `<button type="button" class="vis-fila" data-codigo="${esc(v.codigo)}" onclick="abrirVisita(${jsArg(v.clave)}, ${jsArg(v.id)})">${ic('map-pin', 'az')}<span><b>${esc(v.codigo)}</b><span>${esc(v.nombre)}</span>${v.direccion ? `<small>${esc(v.direccion)}</small>` : ''}</span><em class="${c.tono}">${c.texto}</em></button>`;
}
export function renderVisitas() {
  if (state.visita) { const v = visitaAbierta(); if (v) return renderHoja(v); }
  const l = visitas(areaVista());
  return `<div class="content vis">${heroSeccion({ titulo: 'Para visitar', sub: 'Casos con la inspección pendiente', derecha: areaHero() })}${estadoLista(l)}
    ${l.length ? `<div class="vis-caja">${l.map(fila).join('')}</div>` : '<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">Ningún caso tiene la inspección pendiente.</div></div>'}</div>`;
}

// ── Hoja de visita ──
const dato = (t, v, ancho = false) => (v ? `<div class="${ancho ? 'w2' : ''}"><dt>${t}</dt><dd>${esc(v)}</dd></div>` : '');
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// "23/07/2026 10:00" → del 23 al 30 de julio
function periodo(d) {
  const f = x => /^"?(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(x || '')); const a = f(d.inicio); const b = f(d.fin); if (!a || !b) return '';
  const mes = x => MESES[Number(x[2]) - 1] || ''; return `, del ${Number(a[1])}${a[2] === b[2] ? '' : ` de ${mes(a)}`} al ${Number(b[1])} de ${mes(b)}`;
}
function usuario(v) {
  const { de, inst } = v; const p = inst?.analisisReclamo?.params || {}; const a = de.resultado?.analisis || {}; const nom = Number(p.nominal || a.nivelTension || a.nominal) || 0; const kva = Number(p.kva || a.kva) || 0;
  const trafo = [...new Set([de.ct, de.corte].filter(Boolean))].join(' / '); const tipo = de.tipoInstalacion || a.tipoInstalacion || { 1: 'Monofásico', 2: 'Bifásico', 3: 'Trifásico' }[p.fases] || '';
  return `<section class="vis-caja vis-usuario"><h2>Usuario</h2><dl>${dato('NC', de.nc)}${dato('Medidor', de.medidor)}${dato('Transformador', [trafo, kva ? `${kva} kVA` : ''].filter(Boolean).join(', '))}${dato('Servicio', [nom ? `${n(nom)} V` : '', tipo].filter(Boolean).join(', '))}${dato('Alimentador', de.alimentador)}${dato('Teléfono', de.telefono)}${dato('Dirección', v.direccion, true)}${dato('Motivo', de.motivo, true)}</dl></section>`;
}
function medicion(v) {
  const a = state.visita; const m = a.medicion; const febC = v.x.caso?.resultado?.febNoPer; const febR = v.inst?.analisisReclamo?.resultado?.tension?.febNoPer;
  const feb = v.tipo === 'campana' ? (febC === '' || febC === undefined || febC === null ? null : Number(febC)) : typeof febR === 'number' ? febR * 100 : febC ? Number(febC) : null;
  const num = (b, s, c = '') => `<div class="${c}"><b>${b}</b><small>${s}</small></div>`; const V = x => `${n(x >= 1000 ? Math.round(x) : x.toFixed(1))} V`;
  const numeros = `<div class="vis-num">${feb !== null && !Number.isNaN(feb) ? num(`${n(feb.toFixed(feb < 10 ? 2 : 1))} %`, 'fuera de tolerancia', feb > 5 ? 'ro' : '') : ''}${m?.min !== null && m?.min !== undefined ? num(V(m.min), 'mínima') + num(V(m.max), 'máxima') : ''}</div>`;
  let cuerpo = '';
  if (a.cargando) cuerpo = '<p class="vis-nota">Abriendo la medición…</p>';
  else if (a.error) cuerpo = `<p class="vis-nota">No se pudo abrir la gráfica: ${esc(a.error)}</p>`;
  else if (!m) cuerpo = '<p class="vis-nota">Este caso no tiene su medición guardada en la app.</p>';
  else {
    const banda = m.nominal > 0 && m.tol ? { nominal: m.nominal, tol: m.tol, sup: m.nominal * (1 + m.tol), inf: m.nominal * (1 - m.tol) } : null;
    cuerpo = `${m.primario ? '<p class="vis-nota">En el primario, como se valida.</p>' : ''}<div class="vis-graf">${graficaTiempo({ id: 'visita', t: m.d.t, inicio: m.d.inicio, paneles: [{ id: 'u', titulo: 'Tensión', unidad: 'V', banda, piso: m.nominal ? m.nominal * 0.7 : null, conCortes: false, alto: 1.05, divisiones: 5, decValor: m.nominal >= 1000 ? 0 : 1, series: m.fases.map(p => ({ nombre: `V${p}`, leyenda: `Fase ${p}`, color: COLOR_FASE[p] || '#2a78d6', v: m.d.U[p].v })) }] })}</div>`;
    const abrir = !puede('graficas') ? '' : v.tipo === 'campana' ? `verGraficas(${jsArg(v.clave)}, ${jsArg(v.id)})` : `abrirAnalisisReclamo(${jsArg(v.inst.id)})`;
    if (abrir) cuerpo += `<button type="button" class="vis-enlace" onclick="${abrir}">Ver gráficas y análisis completo</button>`;
  }
  return `<section class="vis-caja vis-medicion"><h2>Medición${m ? periodo(m.d) : ''}</h2>${numeros}${cuerpo}</section>`;
}
function revisar(v) {
  const l = state.visita.medicion?.pistas || []; if (state.visita.cargando || !state.visita.medicion) return ''; const ya = revisadoDe(v);
  return `<section class="vis-caja vis-revisar"><h2>Qué revisar en el sitio</h2>${l.length ? `<div>${l.map(p => `<button type="button" role="checkbox" aria-checked="${!!ya[p.clave]}" data-pista="${esc(p.clave)}" onclick="marcarRevisado(${jsArg(p.clave)})"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><span><b>${esc(p.titulo)}</b>${esc(p.revisar)}</span></button>`).join('')}</div>` : '<p class="vis-nota">La medición no muestra un patrón claro. Revisa acometida, conexiones y transformador como siempre.</p>'}</section>`;
}
function renderHoja(v) {
  const b = (t, f, i) => `<button type="button" onclick="${f}">${i ? `<i class="ic ic-${i}"></i>` : ''}${t}</button>`; const c = cuandoVisitar(v);
  const ir = v.gps ? `<a href="https://www.google.com/maps?q=${v.gps.lat},${v.gps.lng}" target="_blank" rel="noopener"><i class="ic ic-map-pin"></i>Cómo llegar</a>` : '<button type="button" disabled>Sin ubicación</button>';
  return `<div class="content vis vis-hoja">${titulo(esc(v.codigo), esc(v.nombre), c.texto ? `<em class="${c.tono}">${v.faltan === null || c.tono === 'penal' ? c.texto : c.tono ? 'Inspección atrasada' : `Inspección: ${c.texto.toLowerCase()}`}</em>` : '')}
    <div class="vis-acc">${ir}${b(v.tipo === 'reclamo' ? 'Inspección' : 'Inspección hecha', 'inspeccionVisita()')}${b('Levantar red', 'levantarVisita()')}</div>
    ${v.gps ? `<p class="vis-gps">Coordenadas: ${v.gps.lat.toFixed(6)}, ${v.gps.lng.toFixed(6)}</p>` : ''}
    <div class="vis-cols">${usuario(v)}${medicion(v)}${revisar(v)}</div><button type="button" class="vis-enlace" onclick="casoDeVisita()">Ver el caso completo</button></div>`;
}

// ── Guardado en este teléfono ──
export function renderTelefono() {
  const t = state.telefono; const casos = Object.values(state.campanas || {}).reduce((s, g) => s + Object.keys(g?.casos || {}).length, 0) + Object.keys(state.reclamos || {}).length; const nEnv = porEnviar.size;
  const listo = t && state.guardadoT && !t.faltan && t.app !== false && !state.errorGuardar;
  const est = !guardaEnTelefono() ? tarjeta('info', '', 'En esta compu quedan guardados los datos de la app', 'Las mediciones de los casos abiertos se bajan solas en teléfonos y tabletas.') : state.errorGuardar ? tarjeta('alerta', 'am', state.errorGuardar, state.guardadoT ? `Lo último se guardó ${guardadoEl()}` : '') : listo ? tarjeta('check', 'ok', 'Listo para salir sin señal', guardadoEl().replace(/^./, x => x.toUpperCase()))
    : t?.corriendo || !t || !state.guardadoT ? tarjeta('reloj', '', 'Guardando…', t?.total ? `Van ${t.total - t.faltan} de ${t.total} mediciones y dibujos. Deja la app abierta con señal.` : 'Deja la app abierta un momento con señal.') : tarjeta('alerta', 'am', t.app === false ? 'Falta guardar la app' : `Faltan ${cuantos(t.faltan, 'archivo', 'archivos')} por guardar`, t.app === false ? 'Ciérrala y ábrela otra vez con señal.' : 'Toca Actualizar ahora con buena señal.');
  const f = (i, b, s, v) => `<div class="vis-fila">${ic(i, 'az')}<span><b>${b}</b><small>${s}</small></span><em>${v}</em></div>`;
  return `<div class="content vis">${heroSeccion({ titulo: 'Guardado en este teléfono', sub: 'Se guarda solo cada vez que abres la app con señal' })}${est}
    ${t && t.conPin === false ? `<div class="vis-caja vis-aviso"><b>Falta poner tu PIN una vez</b><p>Así tu PIN abre lo guardado aunque no haya señal y la sesión se haya cerrado por no usarse en 8 horas.</p><button type="button" onclick="pedirPin()">Poner mi PIN</button></div>` : ''}
    <div class="vis-caja">${f('ft', 'Casos y datos del usuario', 'Campañas, reclamos y sus fechas', n(casos))}${f('grafica', 'Mediciones y dibujos', 'De los casos abiertos', t ? `${n(t.total - t.faltan)}${t.faltan ? ` de ${n(t.total)}` : ''}` : '')}${f('mapa', 'Levantamientos', 'Todos', n(Object.keys(state.levantamientos || {}).length))}${f('equipos', 'Equipos', 'Inventario completo', n((state.equipos || []).length))}${nEnv ? f('subir', 'Por enviar', 'Sale solo al volver la señal', n(nEnv)) : ''}</div>
    <button type="button" class="inst-prim sec" onclick="actualizarTelefono()" ${t?.corriendo ? 'disabled' : ''}>${t?.corriendo ? 'Guardando…' : 'Actualizar ahora'}</button>
    <p class="vis-pie">Queda cifrado y se abre con tu PIN. Al cambiar de perfil se borra. El dibujo del mapa sí necesita internet; las direcciones y coordenadas no.</p></div>`;
}
