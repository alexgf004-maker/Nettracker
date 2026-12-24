// Eliminados y cambios (administrador): lo que se borra queda con su copia en papelera/ y se puede restaurar; cada
// escritura deja una línea en cambios/{día} con quién, cuándo y qué campos
import { isAdmin } from '../config.js';
import { hoyLocal } from '../domain/trabajo.js';
import { alEscribir, db, get, push, pushSuelto, ref, remove, set } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { render } from '../views/render.js';

const quien = () => state.sesionUsuario?.nombre || '';

// Borra una o varias rutas guardando antes su copia. tipo y nombre: lo que se lee en la lista de eliminados
export async function eliminarConCopia(tipo, nombre, rutas) {
  const datos = [];
  for (const ruta of rutas) { const s = await get(ref(db, ruta)); if (s.exists()) datos.push({ ruta, valor: s.val() }); }
  const copia = push(ref(db, 'papelera'), { t: Date.now(), por: quien(), tipo, nombre: nombre || '', datos });
  return Promise.all([copia, ...rutas.map(r => remove(ref(db, r)))]);
}

// ── Registro de cambios ──
const CON_REGISTRO = ['analizadores', 'equipos', 'campanas', 'reclamos', 'validaciones', 'historialCargas', 'memosEquipos', 'notasRed', 'config'];
const corto = v => (v === null || v === '' ? 'vacío' : typeof v === 'boolean' ? (v ? 'sí' : 'no') : String(v)).slice(0, 40);
export function iniciarRegistro() {
  alEscribir(({ op, ruta, valor }) => {
    if (!state.sesionUsuario || !CON_REGISTRO.includes(ruta.split('/')[0]) || ruta === 'config/respaldo') return;
    const campos = valor && typeof valor === 'object' && !Array.isArray(valor) ? Object.entries(valor).filter(([k]) => !['editadoPor', 'fechaEdicion'].includes(k)) : [];
    const texto = op === 'update' ? campos.slice(0, 6).map(([k, v]) => (v !== null && typeof v === 'object' ? k : `${k}: ${corto(v)}`)).join(', ') : op === 'set' && valor !== null && typeof valor !== 'object' ? corto(valor) : '';
    pushSuelto(ref(db, 'cambios/' + hoyLocal()), { t: Date.now(), por: quien(), op, ruta, ...(texto ? { texto: texto + (campos.length > 6 ? '…' : '') } : {}) }).catch(() => {});
  });
}

// ── Ventana ──
export function abrirHistorial(vista = 'eliminados') {
  if (!isAdmin()) return;
  state.menuPerfil = false; state.historial = { vista, dia: hoyLocal(), buscar: '', cargando: true }; render(); cargar();
}
async function cargar() {
  const h = state.historial; h.cargando = true; h.error = ''; render();
  try { const s = await get(ref(db, h.vista === 'eliminados' ? 'papelera' : 'cambios/' + h.dia)); h.lista = Object.entries(s.exists() ? s.val() : {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.t - a.t); }
  catch (e) { h.lista = []; h.error = e.message || 'sin permiso'; }
  if (state.historial === h) { h.cargando = false; render(); }
}
export function cerrarHistorial() { state.historial = null; render(); }
export function verHistorial(vista) { state.historial.vista = vista; state.historial.buscar = ''; cargar(); }
export function diaHistorial(dia) { if (dia) { state.historial.dia = dia; cargar(); } }
export function buscarHistorial(v) { state.historial.buscar = v; render(); }

export async function restaurarEliminado(id) {
  const x = state.historial?.lista.find(y => y.id === id); if (!x || !isAdmin()) return;
  for (const d of x.datos || []) if ((await get(ref(db, d.ruta))).exists()) return showToast('Ya existe un registro en ese lugar: no se restauró para no reemplazarlo.', { error: true });
  await Promise.all((x.datos || []).map(d => set(ref(db, d.ruta), d.valor)));
  await remove(ref(db, 'papelera/' + id));
  showToast(x.tipo === 'Despacho deshecho' ? 'Despacho restaurado. El préstamo de los equipos hay que registrarlo de nuevo.' : `Restaurado: ${x.nombre || x.tipo}`); if (state.historial) cargar();
}
