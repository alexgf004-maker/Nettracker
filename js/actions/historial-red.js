// Historial de la red: qué se resolvió en cada caso, qué quedó pendiente y problemas conocidos de un transformador o
// alimentador (notasRed/). Es un dato interno: no va en el memo, el MCI ni el cuadro de CPT DELSUR
import { db, push, ref, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { casosConocidos } from '../domain/equipo-trabajo.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { arregloListo, hechoSugerido, notasDe, pendiente, textoPendiente } from '../domain/historial-red.js';
import { trabajosCierre } from '../domain/trabajos-dt.js';
import { hoyLocal } from '../domain/trabajo.js';
import { render } from '../views/render.js';
import { eliminarConCopia } from './papelera.js';

const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
const casoDe = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id]);
const ruta = (clave, id) => `${clave === 'reclamo' ? `reclamos/${id}` : `campanas/${clave}/casos/${id}`}/ft/solucion/arreglo`;
export const casosRed = () => casosConocidos(state.campanas, listaExpedientes(state.reclamos, state.records, hoyLocal()));
export const interfazRed = () => (state.hred ??= { vista: 'ds', pila: [], buscar: '', solo: false, todos: false });
const cambiar = c => { Object.assign(interfazRed(), c); render(); };

// ── Pantalla ── pila: lo que se fue abriendo (transformador → su alimentador → otro transformador), para volver
let alturaLista = 0;
export const setVistaRed = vista => cambiar({ vista, pila: [], todos: false });
export const buscarRed = buscar => cambiar({ buscar, pila: [] });
export const soloPendientesRed = () => cambiar({ solo: !interfazRed().solo, pila: [] });
export const verMasRed = () => cambiar({ todos: true });
export function verEnRed(tipo, k) {
  // Desde un caso, un reclamo o el estudio: al volver queda ahí mismo
  if (state.tab !== 'red' || state.ftEdit || state.estudio) {
    const desde = Object.fromEntries(['tab', 'ftEdit', 'estudio', 'expedienteId', 'campanaClave', 'hred'].map(c => [c, state[c]])); window.switchTab('red'); if (state.tab !== 'red') return;
    interfazRed().desde = desde;
  }
  const u = interfazRed(); if (!u.pila.length) alturaLista = window.scrollY;
  const ya = u.pila.at(-1); if (ya?.tipo !== tipo || ya.k !== k) u.pila.push({ tipo, k });
  render(); window.scrollTo(0, 0);
}
export function volverRed() { const u = interfazRed(); u.pila.pop(); if (!u.pila.length && u.desde) { Object.assign(state, u.desde); render(); return; } render(); window.scrollTo(0, u.pila.length ? 0 : alturaLista); }

// ── ¿El trabajo resuelve el problema? ──
export function abrirArreglo(clave, id, tipo = '') {
  const c = casoDe(clave, id); if (!c) return;
  const est = (clave === 'reclamo' ? c.estudio : c.ft?.estudio) || {}; const a = c.ft?.solucion?.arreglo;
  const texto = trabajosCierre(est.cierre).map(t => t.texto).concat(Object.values(est.memo?.rec || {}), est.memo?.extras || '').join('\n');
  state.arregloRed = a ? { clave, id, tipo: a.tipo, hecho: [...(a.hecho || [])], pendiente: [...(a.pendiente || [])], porque: a.porque || '', nota: a.nota || '', antes: a } : { clave, id, tipo, hecho: hechoSugerido(texto), pendiente: [], porque: '', nota: '' };
  render();
}
export function cerrarArreglo() { state.arregloRed = null; render(); }
export function setArreglo(campo, v) {
  const f = state.arregloRed; if (!f) return;
  if (campo === 'nota') { f.nota = v; return; }
  if (campo === 'hecho' || campo === 'pendiente') f[campo] = f[campo].includes(v) ? f[campo].filter(x => x !== v) : [...f[campo], v];
  else f[campo] = campo === 'porque' && f.porque === v ? '' : v;
  render();
}
export function guardarArreglo() {
  const f = state.arregloRed; if (!f) return; const r = arregloListo(f); if (r.error) return showToast(r.error);
  const { clave, id, antes } = f; const lista = casosRed(); const c = lista.find(x => x.clave === clave && x.id === id);
  set(ref(db, ruta(clave, id)), { ...r.valor, fecha: antes?.fecha || hoyLocal(), por: antes?.por || firma().por, ...(antes?.resuelto && r.valor.tipo === 'temporal' ? { resuelto: antes.resuelto } : {}) }).then(() => showToast('Guardado en el historial de la red'));
  state.arregloRed = null; render();
  // Si esto resuelve el problema, lo que venía pendiente de otros casos del mismo transformador puede quedar resuelto también
  const otros = r.valor.tipo === 'fondo' && c?.ds ? lista.filter(x => x !== c && x.ds === c.ds && pendiente(x)) : [];
  if (otros.length) setTimeout(() => resolver(otros, `El ${c.ds} tenía pendiente:\n${lineas(otros)}\n\n¿También quedó resuelto con este trabajo?`), 200);
}
const lineas = l => l.map(x => `- ${[textoPendiente(x.arreglo), x.arreglo.nota].filter(Boolean).join('. ')} (${x.codigo})`).join('\n');
function resolver(l, pregunta) {
  if (!l.length || !confirm(pregunta)) return;
  Promise.all(l.map(x => update(ref(db, ruta(x.clave, x.id)), { resuelto: firma() }))).then(() => showToast('Queda como resuelto'));
}
export function resolverTrafoRed(ds) { const l = casosRed().filter(x => x.ds === ds && pendiente(x)); resolver(l, `¿Ya se hizo lo que estaba pendiente en el ${ds}?\n${lineas(l)}`); }
// Al corregir el primario se quita de lo pendiente de cada transformador; si le faltaba algo más, eso sigue pendiente
export function resolverPrimarioRed(alim) {
  const l = casosRed().filter(x => x.alim === alim && pendiente(x) && x.arreglo.pendiente?.includes('primario')); if (!l.length) return;
  if (!confirm(`¿Ya se corrigió el primario del ${alim}?\n${lineas(l)}\n\nSi un transformador tiene algo más pendiente, eso se queda.`)) return;
  Promise.all(l.map(x => { const quedan = x.arreglo.pendiente.filter(p => p !== 'primario'); const f = firma();
    return update(ref(db, ruta(x.clave, x.id)), quedan.length ? { pendiente: quedan, nota: [x.arreglo.nota, `Primario corregido el ${f.fecha.split('-').reverse().join('/')}`].filter(Boolean).join('. ') } : { resuelto: f }); })).then(() => showToast('Queda como resuelto'));
}
export function reabrirArreglo(clave, id) { if (confirm('¿Volver a dejarlo pendiente?')) update(ref(db, ruta(clave, id)), { resuelto: null }); }

// ── Problemas conocidos ── (aunque no hayan salido en un caso de la app)
export function abrirNotaRed(k) { state.notaRed = { k, texto: '' }; render(); document.getElementById('nota-red')?.focus(); }
export function cerrarNotaRed() { state.notaRed = null; render(); }
export const setNotaRed = v => { if (state.notaRed) state.notaRed.texto = v; };
export function guardarNotaRed() {
  const { k, texto } = state.notaRed || {}; const t = String(texto || '').trim(); if (!t) return showToast('Escribe el problema');
  push(ref(db, `notasRed/${k}`), { texto: t, ...firma() }).then(() => showToast('Problema anotado')); state.notaRed = null; render();
}
export function resolverNotaRed(k, id, si) { update(ref(db, `notasRed/${k}/${id}`), { resuelto: si ? firma() : null }).then(() => showToast(si ? 'Queda como resuelto' : 'Vuelve a quedar pendiente')); }
export function borrarNotaRed(k, id) { const n = notasDe(state.notasRed, k).find(x => x.id === id); if (n && confirm('¿Borrar esta nota?')) eliminarConCopia('Nota de la red', `${k}: ${n.texto.slice(0, 60)}`, [`notasRed/${k}/${id}`]).then(() => showToast('Nota borrada')); }
