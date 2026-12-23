// Práctica y permisos. practica/{perfil}/{leccion} = { hechos, buenos, seguidos, ultimo, aprobada } (el avance de cada
// quien) y bloqueos/{perfil}/{permiso} = true (lo que el encargado tiene cerrado; sin nada, todo abierto). Ahí mismo,
// verPractica = true le muestra la sección Práctica a esa persona (sin nada, no la ve).
import { ADMIN, isAdmin, USUARIOS } from '../config.js';
import { db, ref, set, update } from '../firebase.js';
import { avanzar, codigoNuevo, ejercicioDe, leccionDe, LECCIONES, resumenPractica, revisar } from '../domain/practica.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { render } from '../views/render.js';
import { clavePerfil } from './auth.js';

// ── Permisos ── lo que se puede cerrar a cada compañero mientras aprende a hacerlo a mano
export const PERMISOS = {
  calculo: { titulo: 'Cálculo automático', detalle: 'Subir el TXT y que la app dé el FebNoPer', mano: 'Haz la cuenta en Excel: registros válidos, los que quedan fuera y el FebNoPer.', leccion: 'febnoper' },
  graficas: { titulo: 'Gráficas', detalle: 'Graficar y ver las gráficas de una medición', mano: 'Haz la gráfica en Excel con la tensión de cada fase y las líneas de los límites.', leccion: 'limites' },
  estudio: { titulo: 'Estudios de BT', detalle: 'Comparar puntos, TAP y carga', mano: 'Compara tú al usuario con el transformador y decide dónde está el problema.', leccion: 'problema' },
  memos: { titulo: 'Memos e informes', detalle: 'Generar el memo, el cierre y los informes en Word', mano: 'Escribe el memo o el informe en Word con los datos del caso.', leccion: 'plazos' },
};
export const COMPANEROS = USUARIOS.filter(u => u.nombre !== ADMIN);
const miClave = () => clavePerfil(state.sesionUsuario?.nombre || '');
export const bloqueosDe = nombre => state.bloqueos?.[clavePerfil(nombre)] || {};
// Las lecciones empiezan ocultas para los compañeros: el encargado les enseña primero y después se las muestra
export const vePractica = (nombre = state.sesionUsuario?.nombre || '') => nombre === ADMIN || !!bloqueosDe(nombre).verPractica;
export const puede = k => isAdmin() || !state.bloqueos?.[miClave()]?.[k];
export const avanceDe = nombre => state.avancePractica?.[clavePerfil(nombre)] || {};
export const miAvance = () => state.avancePractica?.[miClave()] || {};

export function setBloqueo(nombre, k, cerrado) {
  if (!isAdmin() || !PERMISOS[k]) return;
  set(ref(db, `bloqueos/${clavePerfil(nombre)}/${k}`), cerrado ? true : null).then(() => showToast(`${PERMISOS[k].titulo}: ${cerrado ? 'cerrado' : 'abierto'} para ${nombre.split(' ')[0]}`));
}
export function setBloqueos(nombre, cerrado) {
  if (!isAdmin()) return;
  update(ref(db, `bloqueos/${clavePerfil(nombre)}`), Object.fromEntries(Object.keys(PERMISOS).map(k => [k, cerrado ? true : null]))).then(() => showToast(`Todo ${cerrado ? 'cerrado' : 'abierto'} para ${nombre.split(' ')[0]}`));
}
export function setVePractica(nombre, si) {
  if (!isAdmin()) return;
  set(ref(db, `bloqueos/${clavePerfil(nombre)}/verPractica`), si ? true : null).then(() => showToast(`${nombre.split(' ')[0]} ${si ? 'ya ve' : 'no ve'} las lecciones de Práctica`));
}
// Envuelve una acción: si está cerrada para quien entró, sale la ventana que lo explica
export const conPermiso = (de, accion) => (...args) => {
  const k = [de(...args)].flat().find(x => x && !puede(x)); if (!k) return accion(...args);
  state.permisoCerrado = k; render();
};
export function cerrarAvisoPermiso() { state.permisoCerrado = null; render(); }
export function practicarPermiso(k) { state.permisoCerrado = null; window.switchTab('practica'); abrirLeccion(PERMISOS[k].leccion); }

// ── Lecciones ──
export function verPractica(vista) { state.practica = { ...(state.practica || {}), vista, leccion: null }; render(); window.scrollTo(0, 0); }
export function abrirLeccion(k, codigo = null) {
  if (!leccionDe(k)) return;
  state.practica = { vista: 'lecciones', leccion: k, codigo: codigo || codigoNuevo(), resp: {}, marcas: {}, intentos: 0, rev: null, fin: null, explica: !miAvance()[k]?.hechos };
  render(); window.scrollTo(0, 0);
}
export function cerrarLeccion() { state.practica = { vista: state.practica?.vista || 'lecciones', leccion: null }; render(); window.scrollTo(0, 0); }
export function otroEjercicio() { const p = state.practica; if (p?.leccion) { abrirLeccion(p.leccion); } }
export function siguienteLeccion() { const s = resumenPractica(miAvance()).sigue; if (s) abrirLeccion(s.k); else cerrarLeccion(); }
export function usarCodigoPractica(t) {
  const n = Number(String(t || '').trim()); if (!Number.isInteger(n) || n < 1000 || n > 9999) return showToast('El código son 4 números');
  abrirLeccion(state.practica.leccion, n);
}
export function verExplicacion() { state.practica.explica = !state.practica.explica; render(); }
export function setRespuesta(k, v) { const p = state.practica; if (!p?.leccion || p.fin) return; p.resp = { ...p.resp, [k]: v }; if (p.rev) p.rev = { ...p.rev, campos: { ...p.rev.campos, [k]: null } }; }
export function elegirRespuesta(k, v) { setRespuesta(k, v); render(); }
export function clasificarRegistro(i, e) { const p = state.practica; if (!p?.leccion || p.fin) return; const f = [...(p.resp.filas || [])]; f[i] = f[i] === e ? null : e; setRespuesta('filas', f); if (p.rev?.filas) { p.rev.filas = [...p.rev.filas]; p.rev.filas[i] = null; } render(); }
// Marcar un registro solo para llevar la cuenta (no se califica)
export function marcarRegistro(i) { const p = state.practica; const sigue = { undefined: 'f', f: 'i', i: undefined }; p.marcas = { ...p.marcas, [i]: sigue[p.marcas[i]] }; render(); }

function terminar(bien) {
  const p = state.practica; const l = leccionDe(p.leccion); const antes = miAvance()[l.k]; const despues = avanzar(l, antes, bien, hoyLocal());
  p.fin = { bien, aprobo: !!despues.aprobada && !antes?.aprobada, seguidos: despues.seguidos };
  update(ref(db, `practica/${miClave()}`), { [l.k]: despues }).catch(e => showToast('No se pudo guardar el avance: ' + e.message));
}
export function revisarEjercicio() {
  const p = state.practica; if (!p?.leccion || p.fin) return;
  const r = revisar(ejercicioDe(p.leccion, p.codigo), p.resp);
  if (!r.completo) { p.rev = null; render(); return showToast('Faltan respuestas'); }
  p.intentos++; p.rev = r;
  if (r.bien) terminar(p.intentos <= 2);
  render();
}
export function verSolucion() { const p = state.practica; if (!p?.leccion || p.fin) return; p.solucion = true; terminar(false); render(); }

// La medición inventada en Excel, para hacer la cuenta ahí
export function descargarMedicionPractica() {
  const p = state.practica; const m = ejercicioDe(p.leccion, p.codigo)?.medicion; if (!m) return;
  const ws = XLSX.utils.aoa_to_sheet([['Fecha y hora', 'U1 [V]', 'U2 [V]'], ...m.fechas.map((f, i) => [f, m.U[1].v[i], m.U[2].v[i]])]); ws['!cols'] = [{ wch: 21 }, { wch: 10 }, { wch: 10 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, `Práctica ${p.codigo}`); XLSX.writeFile(wb, `Practica_${p.codigo}.xlsx`);
}
export { LECCIONES };
