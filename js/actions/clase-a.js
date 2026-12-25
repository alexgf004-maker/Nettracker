// Equipos clase A: solo ellos miden perturbaciones, DA y DF (confirmado). El administrador los marca por modelo, todos de
// una vez; qué modelos lo son lo dice el equipo, la app no lo supone
import { isAdmin } from '../config.js';
import { planClaseA } from '../domain/inventario.js';
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { cuantos } from '../utils.js';
import { render } from '../views/render.js';
import { repartirOtraVez } from './asignar-fecha.js';

export function abrirClaseA() {
  if (!isAdmin()) return showToast('Solo el administrador marca los equipos clase A');
  state.invRegistrar = false; state.claseA = { marcas: {} }; render();
}
export function cerrarClaseA() { state.claseA = null; render(); }
export function marcarClaseA(clave, si) { state.claseA.marcas[clave] = si; render(); }
export function guardarClaseA() {
  const plan = planClaseA(state.equipos, state.claseA.marcas); if (!plan.length) return cerrarClaseA();
  update(ref(db, 'equipos'), Object.fromEntries(plan.map(({ eq, claseA }) => [`${eq.id}/claseA`, claseA])));
  plan.forEach(({ eq, claseA }) => { eq.claseA = claseA; }); repartirOtraVez(); // también en memoria, sin esperar a la base
  showToast(`Clase A guardada en ${cuantos(plan.length, 'equipo', 'equipos')}`); cerrarClaseA();
}
