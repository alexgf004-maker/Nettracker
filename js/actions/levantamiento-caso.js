// El levantamiento de un caso: se abre desde el estudio (o se enlaza solo por la referencia), el estudio toma de ahí los
// metros, los calibres y lo visto en campo, y al volver queda en el mismo caso.
// Se guarda en estudio/levantamiento = { id, usuario, trafo } (los dos últimos, solo si se eligen a mano) o { quitado: true }
import { db, push, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { caminoUsuario, levantamientoDelCaso, levantamientosParaCaso } from '../domain/caida-calibre.js';
import { todosFT } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { render } from '../views/render.js';
import { datosEstudio, rutaEstudio } from './estudio.js';
import { falta } from '../data/sync.js';
import { showToast } from '../ui.js';

const casoDe = e => (e.tipo === 'reclamo' ? state.reclamos?.[e.id] : state.campanas?.[e.clave]?.casos?.[e.id]) || {};
export const claveCaso = (e = state.estudio) => { const c = casoDe(e); return { codigo: e.codigo || c.codigo || c.codigoEnte || '', id: e.id, nc: c.nc || '' }; };
// { id, l, solo, camino, distancia } o null. l: null si ya no está guardado. El camino se calcula una vez por cambio
const hechos = new WeakMap();
export function redDelCaso(e = state.estudio) {
  if (!e) return null;
  const est = datosEstudio(e); const x = levantamientoDelCaso(state.levantamientos, est, claveCaso(e)); if (!x?.l) return x;
  const { usuario = '', trafo = '' } = est.levantamiento || {}; const op = { usuario, trafo, caso: est.trafoVerificado || est.trafoCaso || e.trafoCaso || '' };
  const k = JSON.stringify(op); let h = hechos.get(x.l); if (h?.k !== k) { h = { k, camino: caminoUsuario(x.l, op) }; hechos.set(x.l, h); }
  return { ...x, camino: h.camino, distancia: h.camino.motivo ? null : Math.round(h.camino.metros) };
}
export const levantamientosDelCaso = (e = state.estudio) => levantamientosParaCaso(state.levantamientos, claveCaso(e));

const guardar = v => { const e = state.estudio; if (e) { update(ref(db, rutaEstudio(e)), { levantamiento: v }); render(); } };
export function elegirLevantamientoCaso(id) { guardar(id ? { id } : { quitado: true }); }
// Con varios usuarios o transformadores en el levantamiento, cuál es el del caso
export function puntoRedCaso(campo, id) { const x = redDelCaso(); if (x?.l) guardar({ ...(datosEstudio().levantamiento || {}), id: x.id, quitado: null, [campo]: id || null }); }

// Ir al levantamiento del caso, o a uno nuevo con su código. vano: para abrir ese tramo en la lista; trafo: sus bajadas
export function levantarRedCaso(id = '', vano = '', trafo = '', e = state.estudio) {
  if (!e) return;
  if (!id && falta('levantamientos')) return showToast('Los levantamientos todavía están llegando. Prueba en unos segundos.'); // puede que ya tenga uno
  const c = claveCaso(e); const levCaso = { tipo: e.tipo, clave: e.clave, id: e.id, codigo: c.codigo, trafoCaso: e.trafoCaso || '', tab: e.tab, visita: !!e.visita };
  if (!id) {
    id = push(ref(db, 'levantamientos'), { nombre: `Red ${c.codigo || c.nc || c.id}`, referencia: c.codigo || c.nc || c.id, creado: { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' } }).key;
    update(ref(db, rutaEstudio(e)), { levantamiento: { id } });
  }
  window.switchTab('levantamiento'); window.abrirLevantamiento(id); state.levCaso = levCaso;
  if (trafo) { window.verPuntoLev(trafo); if (window.innerWidth <= 900) window.abrirPickerLev('bajadas'); } else if (vano) { window.setHojaLev('vanos'); if (state.lev.vanoAbierto !== vano) window.abrirVanoLev(vano); } else render();
}
// Desde la hoja de visita: el del caso si ya tiene, o uno nuevo; al cerrarlo se vuelve a la hoja
export function levantarRedVisita(v) {
  const e = { tipo: v.tipo, clave: v.clave, id: v.id, codigo: v.codigo, trafoCaso: v.de.ct || v.de.corte || '', tab: 'visitas', visita: true };
  levantarRedCaso(redDelCaso(e)?.id || '', '', '', e);
}
export function volverAlEstudio(c) { if (c.visita) { window.switchTab('visitas'); return window.abrirVisita(c.clave, c.id); } window.switchTab(c.tab); window.abrirEstudio(c.tipo, c.clave, c.id, { codigo: c.codigo, trafoCaso: c.trafoCaso, ir: 'comparar' }); }

// Casos de BT abiertos, para ponerlos como referencia del levantamiento (así queda enlazado solo)
export function casosParaLevantar() {
  const hoy = hoyLocal(); const m = new Map();
  todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => !x.cerrado).forEach(x => {
    const d = x.tipo === 'reclamo' ? state.reclamos?.[x.id] || {} : x.caso || {}; const area = x.tipo === 'reclamo' ? d.area : state.campanas?.[x.clave]?.area;
    if (area === 'CPT BT' && x.codigo) m.set(x.codigo, { tipo: x.tipo === 'reclamo' ? 'reclamo' : 'campana', clave: x.clave, id: x.id, codigo: x.codigo, nombre: d.nombre || '', trafoCaso: d.ct || d.corte || '', tab: 'ft' });
  });
  Object.entries(state.reclamos || {}).forEach(([id, d]) => { if (d?.area === 'CPT BT' && d.codigo && !m.has(d.codigo)) m.set(d.codigo, { tipo: 'reclamo', clave: 'reclamo', id, codigo: d.codigo, nombre: d.nombre || '', trafoCaso: d.ct || d.corte || '', tab: 'reclamos' }); });
  return [...m.values()];
}
export const casoDelLevantamiento = l => { const r = String(l?.referencia || '').trim().toUpperCase(); return r ? casosParaLevantar().find(c => c.codigo.toUpperCase() === r) || null : null; };
export function estudioDelLevantamiento() { const c = state.levCaso || casoDelLevantamiento(state.levantamientos?.[state.levId]); if (!c) return; state.levCaso = c; window.cerrarLevantamiento(); }
