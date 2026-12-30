// Sincronización en tiempo real con Firebase
import { campanasCompletas } from '../domain/trabajo.js';
import { alCambiarLocal, campanasRef, copiaDe, reclamosRef, configCartasRef, levantamientosRef, seguimientoDesdeRef, equiposRef, historialAccesoriosRef, historialCargasRef, installsRef, mantenimientoRef, onValue as onValueFb, rutaDe, validacionesRef, db, ref } from '../firebase.js';
import { aplicarCambio, cambioPara } from '../domain/cambio-local.js';
import { conWP } from '../domain/red.js';
import { bovedaAbierta, bovedaLista, guardar, hayBoveda, leer } from './boveda.js';
import { state } from '../state.js';
import { render as renderAhora } from '../views/render.js';

// Los datos que llegan se dibujan en la siguiente vuelta (una sola vez aunque lleguen varios nodos juntos).
// Así, si al salir de un campo se guarda y llega el dato, el foco ya pasó al campo siguiente y render() lo conserva.
// Si llegan con el dedo o el ratón todavía abajo (se escribe en un campo y se toca un botón), se espera a que se suelte:
// al redibujar en ese momento el botón se reemplaza y el toque se pierde. Como mucho, segundo y medio.
const JUNTAR = 400; let pendiente = false; let abajo = false; let alSoltar = null;
const dibujar = () => { alSoltar = null; pendiente = false; renderAhora(); };
window.addEventListener('pointerdown', () => { abajo = true; }, true);
['pointerup', 'pointercancel'].forEach(e => window.addEventListener(e, () => { abajo = false; if (alSoltar) { clearTimeout(alSoltar); alSoltar = setTimeout(dibujar, 30); } }, true));
function render() {
  if (pendiente) return;
  pendiente = true;
  // Viendo lo guardado, lo nuevo llega nodo por nodo: se junta para no redibujar la pantalla una vez por cada uno
  setTimeout(() => { if (abajo) alSoltar = setTimeout(dibujar, 1500); else dibujar(); }, state.datosGuardados ? JUNTAR : 0);
}

// Cada listener actualiza su arreglo en el estado y vuelve a renderizar.
// Se inicia al entrar (las reglas de la base no dejan leer sin sesión) y se detiene al cerrar sesión.
// Al entrar se espera a que llegue todo (cada nodo llega por su lado): antes la pantalla de inicio y el aviso se
// dibujaban con lo que hubiera llegado y cambiaban varias veces (parpadeo). Si a los 8 s falta algo, se muestra
// lo que llegó y la franja de arriba dice qué falta; si no llegó nada, sigue el "Cargando…" (antes salía todo en cero).
let activos = null;
let esperaDatos = null;
// ── Lo guardado en el teléfono (js/data/boveda.js) ── Cada nodo que llega se guarda cifrado y al abrir se muestra
// de una vez lo guardado, sin esperar a la red (en la oficina hacía esperar varios segundos). Conforme llega lo de verdad, lo
// reemplaza; lo que llega igual a lo guardado no redibuja nada
const GUARDAR_CADA = 4000;
// Al entrar se piden primero los nodos con los que se trabaja; los de después (despachos, memos, levantamientos…) se piden
// cuando esos ya llegaron, para no hacer esperar por ellos. falta: ese nodo todavía no llega (ni está guardado)
const DESPUES = new Set(['levantamientos', 'dibujos', 'historialCargas', 'historialAccesorios', 'validaciones', 'memosEquipos']);
export const falta = ruta => { const n = nodos.get(ruta); return !!n && !n.llego && !n.local; };
export const enCamino = ruta => { const n = nodos.get(ruta); return !!n && !n.llego; }; // aunque se esté viendo lo guardado
export async function esperarNodo(ruta) { while (falta(ruta)) await new Promise(ok => { setTimeout(ok, 200); }); }
let nodos = new Map(); let porUnir = null; let relojGuardar = null; const porGuardar = new Map();
export async function guardarYa() {
  clearTimeout(relojGuardar); relojGuardar = null; if (!porGuardar.size) return;
  await bovedaLista(); if (!bovedaAbierta()) return; const l = [...porGuardar]; porGuardar.clear();
  try {
    for (const [ruta, val] of l) await guardar(ruta, val()); state.errorGuardar = '';
    // la hora es la de lo último que llegó completo de la base. Los de después no cuentan: con internet lento tardan, y si
    // alguno falta al abrir, su pantalla dice que viene en camino
    if (nodos.size && [...nodos].every(([r, n]) => n.llego || DESPUES.has(r))) { state.guardadoT = Date.now(); await guardar('_t', state.guardadoT); if (['telefono', 'visitas'].includes(state.tab)) render(); }
  } catch (e) { console.warn(e); state.errorGuardar = e?.name === 'QuotaExceededError' ? 'El dispositivo no tiene espacio.' : 'No se pudo guardar en el dispositivo.'; }
}
function anotarNodo(ruta, val) { if (!hayBoveda()) return; porGuardar.set(ruta, val); relojGuardar ??= setTimeout(guardarYa, GUARDAR_CADA); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarYa(); });
// Muestra lo guardado de los nodos que no han llegado. true si había algo
export async function servirGuardado() {
  await bovedaLista(); const a = bovedaAbierta(); if (!a || !activos || a.perfil !== state.sesionUsuario?.nombre) return false;
  const t = await leer('_t'); if (!t) return false; let hubo = false;
  const copias = await Promise.all([...nodos].map(async ([ruta, n]) => [n, n.llego || n.local ? null : await leer(ruta)]));
  for (const [n, g] of copias) {
    if (n.llego || n.local || !g) continue;
    n.local = true; n.valor = g.valor; n.cb(copiaDe(n.valor)); hubo = true;
  }
  if (!hubo || [...nodos.values()].every(n => n.llego)) return hubo;
  state.datosGuardados = { t: t.valor }; state.datosFaltan = null; state.guardadoT = t.valor; clearTimeout(esperaDatos); state.datosListos = true; render(); return true;
}
// Lo que se anota mientras se ve lo guardado: la base no lo devuelve hasta que haya señal, así que se aplica aquí
alCambiarLocal(cambio => nodos.forEach((n, ruta) => {
  if (!n.local || n.llego) return; const c = cambioPara(ruta, cambio); if (!c) return;
  n.valor = aplicarCambio(n.valor, c) ?? null; n.cb(copiaDe(n.valor)); const v = n.valor; anotarNodo(ruta, () => v);
}));
export function detenerSync() { (activos || []).forEach(off => off()); activos = null; clearTimeout(esperaDatos); clearTimeout(relojGuardar); relojGuardar = null; porGuardar.clear(); nodos = new Map(); porUnir = null; state.datosGuardados = null; }
// soloGuardado: se entró sin señal y todavía no hay cuenta en Firebase; al reconocerla se llama otra vez y se conecta
export function iniciarSync({ soloGuardado = false } = {}) {
  if (activos) { if (!soloGuardado && porUnir) { const l = porUnir; porUnir = null; l.forEach(f => f()); } return; }
  if (soloGuardado) porUnir = [];
  activos = [];
  state.datosListos = false;
  let esperados = 0; let registrados = false; const llegaron = new Set();
  const rutas = []; state.datosFaltan = null; state.datosNegados = null;
  const listos = () => { if (state.datosListos) return; state.datosListos = true; clearTimeout(esperaDatos); render(); };
  let vencio = false;
  const deDespues = []; const esDespues = n => DESPUES.has(rutas[n]); const primeros = () => registrados && rutas.every((_, n) => esDespues(n) || llegaron.has(n));
  const revisar = () => {
    if (primeros()) deDespues.splice(0).forEach(f => f());
    state.progresoDatos = [rutas.filter((_, n) => !esDespues(n) && llegaron.has(n)).length, rutas.filter((_, n) => !esDespues(n)).length];
    if (registrados && llegaron.size === esperados) { state.datosGuardados = null; state.datosFaltan = null; if (state.datosListos) render(); else listos(); return; }
    if (primeros()) { state.datosGuardados = null; state.datosFaltan = null; // lo de después que se ve guardado lo dice su pantalla (enCamino)
      if (state.datosListos) render(); else listos(); return; }
    if (!state.datosListos) render(); // el avance en el "Cargando…"
    if (!vencio || !llegaron.size || state.datosGuardados) return;
    state.datosFaltan = rutas.filter((_, n) => !esDespues(n) && !llegaron.has(n)); if (state.datosListos) render(); else listos();
  };
  esperaDatos = setTimeout(() => { vencio = true; revisar(); }, 8000);
  const onValue = (r, cb) => {
    const n = esperados++; rutas.push(rutaDe(r));
    const llego = () => { if (!llegaron.has(n)) { llegaron.add(n); revisar(); } };
    const ruta = rutas[n]; const nodo = { cb, llego: false, local: false, valor: null }; nodos.set(ruta, nodo);
    const unir = () => activos.push(onValueFb(r, snap => { const igual = nodo.local && !nodo.llego && JSON.stringify(nodo.valor ?? null) === JSON.stringify(snap.val()); nodo.llego = true; nodo.valor = null; if (!igual) cb(snap); anotarNodo(ruta, () => snap.val()); llego(); }, e => { console.warn(e); nodo.llego = true; state.datosNegados = [...(state.datosNegados || []), rutas[n]]; llego(); }));
    const pedir = () => { if (esDespues(n) && !primeros()) deDespues.push(unir); else unir(); };
    if (porUnir) porUnir.push(pedir); else pedir();
  };
  onValue(installsRef, snap => {
    state.records = [];
    snap.forEach(child => {
      state.records.push({ id: child.key, ...child.val() });
    });
    state.records.sort((a, b) => (b.fechaRegistro || '').localeCompare(a.fechaRegistro || ''));
    render();
  });

  onValue(historialCargasRef, snap => {
    state.historialCargas = [];
    snap.forEach(c => {
      const v = c.val();
      // Only load metadata - NOT memo HTML (too heavy for listener)
      state.historialCargas.push({ id: c.key, fecha: v.fecha, hora: v.hora, areaOrigen: v.areaOrigen, total: v.total, realizadoPor: v.realizadoPor, firmas: v.firmas || null, ...(Array.isArray(v.instalacionIds) ? { instalacionIds: v.instalacionIds } : {}) }); // las instalaciones del despacho (para ver y retirar)
    });
    state.historialCargas.sort((a, b) => ((b.fecha||'')+' '+(b.hora||'')).localeCompare((a.fecha||'')+' '+(a.hora||'')));
    render();
  });

  onValue(historialAccesoriosRef, snap => {
    state.historialAccesorios = [];
    snap.forEach(x => { const v = x.val(); state.historialAccesorios.push({ id: x.key, ...v }); });
    state.historialAccesorios.reverse();
    render();
  });

  onValue(mantenimientoRef, snap => {
    state.modoMantenimiento = snap.exists() ? snap.val() === true : false;
    render();
  });

  onValue(campanasRef, snap => {
    state.campanas = campanasCompletas(snap.val());
    render();
  });

  onValue(reclamosRef, snap => {
    state.reclamos = snap.exists() ? snap.val() : {};
    render();
  });

  onValue(seguimientoDesdeRef, snap => {
    state.seguimientoDesde = snap.exists() ? snap.val() : null;
    render();
  });

  onValue(levantamientosRef, snap => {
    state.levantamientos = snap.exists() ? conWP(snap.val()) : {};
    render();
  });
  onValue(ref(db, 'dibujos'), snap => {
    state.dibujos = snap.exists() ? snap.val() : {};
    render();
  });
  onValue(configCartasRef, snap => {
    state.configCartas = snap.exists() ? snap.val() : null;
    render();
  });
  // Memo CPT I de BT: firmantes y último correlativo de cada año
  onValue(ref(db, 'config/memoBT'), snap => {
    state.configMemoBT = snap.exists() ? snap.val() : null;
    render();
  });

  // Problemas conocidos por transformador o alimentador (Historial de la red)
  onValue(ref(db, 'notasRed'), snap => { state.notasRed = snap.exists() ? snap.val() : {}; render(); });

  // Práctica: avance de cada quien y lo que el encargado tiene cerrado
  onValue(ref(db, 'practica'), snap => { state.avancePractica = snap.exists() ? snap.val() : {}; render(); });
  onValue(ref(db, 'bloqueos'), snap => { state.bloqueos = snap.exists() ? snap.val() : {}; render(); });

  onValue(validacionesRef, snap => {
    state.validaciones = [];
    snap.forEach(x => {
      const v = x.val();
      state.validaciones.push({ id: x.key, ...v });
    });
    state.validaciones.reverse();
    render();
  });

  // Memos de préstamo/devolución guardados (para reimprimirlos), del más reciente al más antiguo
  onValue(ref(db, 'memosEquipos'), snap => {
    state.memosEquipos = [];
    snap.forEach(x => { state.memosEquipos.push({ id: x.key, ...x.val() }); });
    state.memosEquipos.sort((a, b) => ((b.fecha || '') + (b.hora || '')).localeCompare((a.fecha || '') + (a.hora || '')));
    render();
  });

  onValue(equiposRef, snap => {
    state.equipos = [];
    snap.forEach(child => {
      state.equipos.push({ id: child.key, ...child.val() });
    });
    state.equipos.sort((a, b) => (a.serie || '').localeCompare(b.serie || ''));
    render();
  });
  registrados = true;
  revisar(); if (!state.datosListos && !soloGuardado) servirGuardado().catch(e => console.warn(e)); // si se entró sin cuenta lo pide quien llama
}
