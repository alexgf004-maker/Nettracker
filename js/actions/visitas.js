// Para visitar y la hoja de visita (propuesta elegida por el equipo): cada caso con la inspección pendiente trae en una
// pantalla lo que se ocupa en el sitio, y abre sin señal (js/actions/telefono.js guarda su medición).
// Lo revisado queda en el caso: reclamos/{id}/visita/revisado/{pista} o campanas/{clave}/casos/{id}/ft/visita/…
import { db, get, ref, remove, set } from '../firebase.js';
import { casosPorVisitar, medicionDe } from '../domain/visitas.js';
import { completar, fasesActivas } from '../domain/series.js';
import { estadoRegistros } from '../domain/cortes.js';
import { pistasMedicion } from '../domain/pistas.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { render } from '../views/render.js';
import { calculoReclamo } from '../views/analisis-reclamo.js';
import { descomprimir } from './analisis-reclamo.js';
import { levantarRedVisita } from './levantamiento-caso.js';
import { marcarHitoFT } from './ft.js';
import { actualizarTelefono, abrirTelefono, traerMedicion } from './telefono.js';

export const visitas = area => casosPorVisitar(state, hoyLocal(), area);
export const visitaAbierta = () => { const a = state.visita; return a ? visitas('').find(v => v.clave === a.clave && v.id === a.id) || a.v : null; };

// Los registros de la medición listos para la hoja: { d, fases, nominal, tol, min, max, pistas, primario }
async function leerMedicion(v, m) {
  const snap = await traerMedicion(m) || await get(ref(db, m.ruta)); const x = snap.val(); if (!x) return null;
  let d; let nominal; let tol; let fases; let primario = false;
  if (v.tipo === 'campana') {
    const n = x.t?.length || 0; const U = Object.fromEntries(Object.entries(x.U || {}).map(([p, s]) => [p, { v: completar(s.v, n) }])); const I = Object.fromEntries(Object.entries(x.I || {}).map(([p, s]) => [p, { v: completar(s.v, n), ...(s.max ? { max: completar(s.max, n) } : {}) }]));
    d = { inicio: x.inicio, fin: x.fin, t: completar(x.t, n), U, I }; nominal = x.nominal || 0; tol = x.tolerancia || 0; fases = fasesActivas(U);
  } else {
    if (!x.tension?.gz) return null;
    const params = v.inst.analisisReclamo.params || {}; const c = calculoReclamo({ params, tension: { texto: await descomprimir(x.tension.gz) } }); if (!c?.d || !c.t) return null;
    d = c.d; nominal = Number(params.nominal) || 0; tol = c.tol; fases = c.t.fases;
    if (c.cuentaPrimario) { primario = true; d = { ...d, U: c.primario.P.U }; nominal = c.primario.nomP; tol = c.primario.tolP; fases = Object.keys(d.U); }
  }
  if (!fases.length) return null;
  // Sin los registros sin tensión: un corte no es la tensión mínima
  const est = estadoRegistros(d, { fases, nominal, tol }); const vals = fases.flatMap(p => d.U[p].v.filter((y, i) => est[i] !== 'x' && y !== null && y !== undefined));
  const r = primario ? { avisos: [], pistas: [] } : pistasMedicion(d, { fases, nominal: nominal || undefined, tol: tol || undefined, rol: 'usuario' });
  return { d, fases, nominal, tol, primario, min: vals.length ? vals.reduce((a, b) => Math.min(a, b)) : null, max: vals.length ? vals.reduce((a, b) => Math.max(a, b)) : null,
    pistas: [...r.avisos.filter(a => /^(faseSinTension|canal)/.test(a.clave)), ...r.pistas].map(({ clave, titulo, revisar }) => ({ clave, titulo, revisar })) };
}

export async function abrirVisita(clave, id) {
  const v = visitas('').find(x => x.clave === clave && x.id === id); if (!v) { state.visita = null; return render(); }
  const m = medicionDe(v); const a = state.visita = { clave, id, v, cargando: !!m }; render(); window.scrollTo(0, 0); if (!m) return;
  try { a.medicion = await leerMedicion(v, m); } catch (e) { a.error = e.message; }
  a.cargando = false; if (state.visita === a) render();
}
export function cerrarVisita() { state.visita = null; render(); window.scrollTo(0, 0); }

const rutaVisita = v => (v.tipo === 'reclamo' ? `reclamos/${v.id}/visita` : `campanas/${v.clave}/casos/${v.id}/ft/visita`);
export const revisadoDe = v => (v.tipo === 'reclamo' ? state.reclamos?.[v.id]?.visita : state.campanas?.[v.clave]?.casos?.[v.id]?.ft?.visita)?.revisado || {};
function marcarRevisado(clave) {
  const v = visitaAbierta(); if (!v) return; const r = ref(db, `${rutaVisita(v)}/revisado/${clave}`);
  if (revisadoDe(v)[clave]) remove(r); else set(r, { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
}
// La inspección: su formulario en los reclamos; en las campañas no hay formulario, se marca hecha
function inspeccionVisita() {
  const v = visitaAbierta(); if (!v) return;
  if (v.tipo === 'reclamo') { window.irAInspeccion(v.id); state.volverVisita = { clave: v.clave, id: v.id }; return; }
  if (confirm(`¿Marcar hecha la inspección de ${v.codigo}?`)) { marcarHitoFT(v.clave, v.id, 'inspeccion'); cerrarVisita(); }
}
function levantarVisita() { const v = visitaAbierta(); if (v) levantarRedVisita(v); }
function casoDeVisita() { const v = visitaAbierta(); if (!v) return; if (v.tipo === 'reclamo') { window.irAReclamo(v.id); state.volverVisita = { clave: v.clave, id: v.id }; } else window.irACaso(v.clave, v.id); }
Object.assign(window, { abrirVisita, cerrarVisita, marcarRevisado, inspeccionVisita, levantarVisita, casoDeVisita, actualizarTelefono, abrirTelefono });
