// Sincronización en tiempo real con Firebase
import { campanasRef, reclamosRef, configCartasRef, levantamientosRef, seguimientoDesdeRef, equiposRef, historialAccesoriosRef, historialCargasRef, installsRef, mantenimientoRef, onValue as onValueFb, rutaDe, validacionesRef, db, ref } from '../firebase.js';
import { conWP } from '../domain/red.js';
import { state } from '../state.js';
import { render as renderAhora } from '../views/render.js';

// Los datos que llegan se dibujan en la siguiente vuelta (una sola vez aunque lleguen varios nodos juntos).
// Así, si al salir de un campo se guarda y llega el dato, el foco ya pasó al campo siguiente y render() lo conserva.
// Si llegan con el dedo o el ratón todavía abajo (se escribe en un campo y se toca un botón), se espera a que se suelte:
// al redibujar en ese momento el botón se reemplaza y el toque se pierde. Como mucho, segundo y medio.
let pendiente = false; let abajo = false; let alSoltar = null;
const dibujar = () => { alSoltar = null; pendiente = false; renderAhora(); };
window.addEventListener('pointerdown', () => { abajo = true; }, true);
['pointerup', 'pointercancel'].forEach(e => window.addEventListener(e, () => { abajo = false; if (alSoltar) { clearTimeout(alSoltar); alSoltar = setTimeout(dibujar, 30); } }, true));
function render() {
  if (pendiente) return;
  pendiente = true;
  setTimeout(() => { if (abajo) alSoltar = setTimeout(dibujar, 1500); else dibujar(); }, 0);
}

// Cada listener actualiza su arreglo en el estado y vuelve a renderizar.
// Se inicia al entrar (las reglas de la base no dejan leer sin sesión) y se detiene al cerrar sesión.
// Al entrar se espera a que llegue todo (cada nodo llega por su lado): antes la pantalla de inicio y el aviso se
// dibujaban con lo que hubiera llegado y cambiaban varias veces (parpadeo). Si a los 8 s falta algo, se muestra
// lo que llegó y la franja de arriba dice qué falta; si no llegó nada, sigue el "Cargando…" (antes salía todo en cero).
let activos = null;
let esperaDatos = null;
export function detenerSync() { (activos || []).forEach(off => off()); activos = null; clearTimeout(esperaDatos); }
export function iniciarSync() {
  if (activos) return;
  activos = [];
  state.datosListos = false;
  let esperados = 0; let registrados = false; const llegaron = new Set();
  const rutas = []; state.datosFaltan = null; state.datosNegados = null;
  const listos = () => { if (state.datosListos) return; state.datosListos = true; clearTimeout(esperaDatos); render(); };
  let vencio = false;
  const revisar = () => {
    if (registrados && llegaron.size === esperados) { state.datosFaltan = null; if (state.datosListos) render(); else listos(); return; }
    if (!vencio || !llegaron.size) return;
    state.datosFaltan = rutas.filter((_, n) => !llegaron.has(n)); if (state.datosListos) render(); else listos();
  };
  esperaDatos = setTimeout(() => { vencio = true; revisar(); }, 8000);
  const onValue = (r, cb) => {
    const n = esperados++; rutas.push(rutaDe(r));
    const llego = () => { if (!llegaron.has(n)) { llegaron.add(n); revisar(); } };
    activos.push(onValueFb(r, snap => { cb(snap); llego(); }, e => { console.warn(e); state.datosNegados = [...(state.datosNegados || []), rutas[n]]; llego(); }));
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
    state.campanas = snap.exists() ? snap.val() : {};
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
  revisar();
}
