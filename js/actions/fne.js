// FNE (domain/fne.js): guardar la RI, copiar las filas para el archivo compartido, marcar los casos que ya están ahí y leer el
// archivo para ver qué cambió. El archivo nunca se modifica desde la app
import { compararFNE, FALTA_FNE, filaFNE, leerFNE, leerRI, textoFNE } from '../domain/fne.js';
import { todosFT } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { cuantos } from '../utils.js';
import { datosFNE, gruposFNEVista } from '../views/fne.js';
import { render } from '../views/render.js';
import { leerArchivo } from './campanas.js';
import { escribir } from './traer-casos.js';

const solucion = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}/ft/solucion` : `campanas/${clave}/casos/${id}/ft/solucion`);
const actual = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id]?.ft?.solucion : state.campanas?.[clave]?.casos?.[id]?.ft?.solucion) || {};
const llave = x => `${x.clave}|${x.id}`; const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
const todos = () => todosFT(state.campanas, state.reclamos, state.records, hoyLocal()); const buscar = (clave, id) => todos().find(x => x.clave === clave && x.id === id);

export function guardarRI(clave, id, valor) {
  if (!String(valor || '').trim()) return showToast('Escribe el número de la RI'); const ri = leerRI(valor);
  if (!ri) return showToast('Una RI lleva 8 números, como RI00000000. Con los últimos basta', { error: true });
  update(ref(db, solucion(clave, id)), { ri, ...(actual(clave, id).riFecha ? {} : { riFecha: hoyLocal() }) }).then(() => showToast(`${ri} guardada. Ya puede ir al FNE`));
}
// Lo que se corrige de la fila, solo para el FNE
export function setFilaFNE(clave, id, campo, valor) { update(ref(db, `${solucion(clave, id)}/fneFila`), { [campo]: String(valor ?? '').replace(/\s+/g, ' ').trim() || null }); }
export function abrirFilaFNE(k) { state.fneAbierta = state.fneAbierta === k ? '' : k; render(); }

// Los cambios de marcar un caso como agregado. La fecha en que se pidió a INNOVA Construcción, si la había, se queda
const agregado = (clave, id, f = firma()) => ({ [`${solucion(clave, id)}/fne`]: f, ...(actual(clave, id).hitos?.ejecSolicitada ? {} : { [`${solucion(clave, id)}/hitos/ejecSolicitada`]: f }) });
export function marcarFNE(clave, id, fecha = null) {
  const x = buscar(clave, id); const f = x && filaFNE(x, datosFNE(x)); if (f?.faltan.includes('ri')) return showToast('Primero escribe la RI: sin ella el caso no entra al FNE', { error: true });
  escribir(agregado(clave, id, { ...firma(), ...(fecha ? { fecha } : {}) })).then(() => showToast('Agregado al FNE'));
}
export function quitarFNE(clave, id) {
  if (!confirm('¿Quitar la marca de que está en el FNE? Vuelve a «Por agregar al FNE». El archivo compartido no cambia.')) return;
  const s = actual(clave, id); const r = solucion(clave, id); const mismo = s.hitos?.ejecSolicitada?.fecha === s.fne?.fecha;
  escribir({ [`${r}/fne`]: null, ...(mismo ? { [`${r}/hitos/ejecSolicitada`]: null } : { [`${r}/alFNE`]: s.alFNE || firma() }) }).then(() => showToast('Vuelve a «Por agregar al FNE»'));
}
// Un caso que se había pedido a INNOVA Construcción y ahora lo va a ejecutar DELSUR: pasa a la lista de los que hay que agregar y
// se copia con los demás. La fecha de ejecución que había puesto Construcción ya no vale
export function pasarAFNE(clave, id) {
  if (!buscar(clave, id)) return; const r = solucion(clave, id); const confirmada = actual(clave, id).hitos?.ejecConfirmada;
  escribir({ [`${r}/alFNE`]: { ...firma(), ...(confirmada ? { confirmada } : {}) }, ...(confirmada ? { [`${r}/hitos/ejecConfirmada`]: null } : {}) }).then(() => {
    const x = buscar(clave, id); const k = x && filaFNE(x, datosFNE(x))?.k; showToast(`${x?.codigoCaso || x?.codigo || 'El caso'} ${{ ri: 'pasó al FNE: le falta la RI', dato: 'pasó al FNE: le falta un dato' }[k] || 'está en «Por agregar al FNE»'}`);
  });
}
export function devolverAConstruccion(clave, id) {
  const r = solucion(clave, id); const { confirmada } = actual(clave, id).alFNE || {}; state.fneAbierta = ''; state.fneCopiados = (state.fneCopiados || []).filter(k => k !== `${clave}|${id}`);
  escribir({ [`${r}/alFNE`]: null, ...(confirmada ? { [`${r}/hitos/ejecConfirmada`]: confirmada } : {}) }).then(() => showToast('Queda como pedido a INNOVA Construcción'));
}

async function copiar(filas, listo) {
  const flojas = filas.filter(f => !f.ppto || !f.descripcion || !f.tipo || !f.recurso);
  if (flojas.length) { const f = flojas[0]; state.fneAbierta = llave(f.x); render(); return showToast(`A ${f.codigo} le falta ${FALTA_FNE[!f.ppto ? 'ppto' : !f.descripcion ? 'descripcion' : !f.tipo ? 'tipo' : 'recurso']}`, { error: true }); }
  try { await navigator.clipboard.writeText(textoFNE(filas, hoyLocal())); } catch { return showToast('No se pudo copiar', { error: true }); }
  listo(); render(); window.scrollTo(0, 0); showToast(`${cuantos(filas.length, 'fila copiada', 'filas copiadas')}: ${filas.length === 1 ? 'pégala' : 'pégalas'} en la primera celda vacía de la columna A`);
}
export function copiarFNE() { const l = gruposFNEVista().agregar; if (l.length) copiar(l, () => { state.fneCopiados = l.map(f => llave(f.x)); }); }
// Desde el caso: copia su fila y abre la pestaña, donde se dice si ya se pegó
export function copiarFilaFNE(clave, id) {
  const x = buscar(clave, id); const f = x && filaFNE(x, datosFNE(x)); if (!f) return; irAFNE(); copiar([f], () => { state.fneCopiados = [llave(x)]; });
}
export function irAFNE() { window.switchTab('control'); window.setControlVista('fne'); }
export function responderFNE(si) {
  const l = state.fneCopiados || []; state.fneCopiados = null; if (!si || !l.length) return render();
  const f = firma(); const cambios = Object.assign({}, ...l.map(k => { const [clave, id] = k.split('|'); return agregado(clave, id, f); }));
  escribir(cambios).then(() => showToast(`${cuantos(l.length, 'caso agregado', 'casos agregados')} al FNE`)); render();
}
export function fechaFNE(clave, id, programada) {
  const r = `${solucion(clave, id)}/hitos/ejecConfirmada`; if (!programada) return escribir({ [r]: null }); escribir({ [r]: { ...firma(), programada } }).then(() => showToast('Fecha de ejecución guardada'));
}

// ── Comparar con el archivo compartido ──
export async function subirFNE(files) {
  const f = files?.[0]; if (!f) return;
  try {
    const filas = leerFNE(await leerArchivo(f)); if (!filas) { showToast('No parece el FNE: falta la columna ID PROPUESTA', { error: true }); return; }
    state.fneLeido = { nombre: f.name, filas }; irAFNE(); window.scrollTo(0, 0);
  } catch (e) { console.error(e); showToast('No se pudo leer el archivo: ' + e.message, { error: true }); }
}
export function cerrarFNE() { state.fneLeido = null; render(); }
export function guardarFNE() {
  const c = state.fneLeido && compararFNE(state.fneLeido.filas, todos(), datosFNE); if (!c) return; const cambios = {}; const f = firma();
  c.marcar.forEach(({ x }) => Object.assign(cambios, agregado(x.clave, x.id, f))); c.fechas.forEach(({ x, programada }) => { cambios[`${solucion(x.clave, x.id)}/hitos/ejecConfirmada`] = { ...f, programada }; });
  if (Object.keys(cambios).length) escribir(cambios).then(() => showToast('Guardado lo que trae el FNE'));
}
