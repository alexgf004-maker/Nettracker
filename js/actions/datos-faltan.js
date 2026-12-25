// Datos que faltan (Control de casos): cada dato se guarda al escribirlo, en el mismo lugar que si se llenara en el caso
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { leerAlim, leerDS } from '../domain/datos-faltan.js';
import { flujoBT, hoyLocal } from '../domain/trabajo.js';
import { render } from '../views/render.js';
import { abrirArreglo } from './historial-red.js';
import { corregirDatoMedicion } from './resultados.js';

export const interfazFaltan = () => (state.faltan ??= { dato: '', tocados: {}, todos: false });
export function setDatoFaltan(dato) { state.faltan = { dato, tocados: {}, todos: false }; render(); }
export function verMasFaltan() { interfazFaltan().todos = true; render(); }
export function irADatosFaltan(dato = '') { window.switchTab('control'); if (state.tab === 'control') { state.controlVista = 'faltan'; setDatoFaltan(dato); } }

const casoDe = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id]);
const ruta = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}` : `campanas/${clave}/casos/${id}`);
const vacio = v => !String(v ?? '').trim();
const tocar = (dato, clave, id, v = true) => { (interfazFaltan().tocados[dato] ??= {})[`${clave}|${id}`] = v; };
// Se guarda después de que el foco pasa al campo siguiente: la pantalla se redibuja y así no se pierde donde se va a escribir
const luego = fn => setTimeout(fn, 0);

export function llenarDatoFaltan(dato, clave, id, texto) {
  const c = casoDe(clave, id); if (!c || vacio(texto)) return;
  const reclamo = clave === 'reclamo'; const mt = !reclamo && !flujoBT(state.campanas[clave].area);
  const { valor, error } = dato === 'ds' ? leerDS(texto) : leerAlim(texto, mt); if (error) return showToast(error);
  luego(() => {
    tocar(dato, clave, id);
    if (dato === 'al') {
      if (mt) return corregirDatoMedicion(clave, id, 'alimentador', valor); // con el alimentador se recalcula la medición de MT
      return guardar(clave, id, reclamo ? { alimentador: valor } : conMarca('alimentador', valor));
    }
    // El DS va donde el caso lo lleva; si ahí ya hay otro código (CT9), se respeta y queda como el transformador del estudio
    const est = reclamo ? 'estudio' : 'ft/estudio'; const usa = (reclamo ? ['corte', 'ct'] : ['ct']).find(k => vacio(c[k]) || c[k] === state.faltan.puso?.[`${clave}|${id}`]);
    (state.faltan.puso ??= {})[`${clave}|${id}`] = valor;
    guardar(clave, id, !usa ? { [`${est}/trafoCaso`]: valor } : reclamo ? { [usa]: valor } : conMarca(usa, valor));
  });
}
// En una campaña queda como corregido a mano, para que el control de puntos no lo cambie
const conMarca = (k, valor) => ({ [k]: valor, [`manual/${k}`]: true, editadoPor: state.sesionUsuario?.nombre || '', fechaEdicion: hoyLocal() });
const guardar = (clave, id, datos) => { update(ref(db, ruta(clave, id)), datos).then(() => showToast('Guardado'), err => showToast('No se pudo guardar: ' + err.message)); render(); };

export function llenarFechaFaltan(clave, id, k, fecha, inicio = '') {
  if (!fecha || fecha < '2000') return; // el año a medio escribir
  if (fecha > hoyLocal()) return showToast('La fecha no puede ser después de hoy');
  if (inicio && fecha < inicio) return showToast('La fecha es antes de la medición inicial');
  luego(() => {
    const ya = interfazFaltan().tocados.fechas?.[`${clave}|${id}`] || []; tocar('fechas', clave, id, [...new Set([...ya, k])]);
    guardar(clave, id, { [`ft/solucion/hitos/${k}`]: { fecha, por: state.sesionUsuario?.nombre || '' } });
  });
}
export function responderFaltan(clave, id, tipo) { tocar('res', clave, id); abrirArreglo(clave, id, tipo); }
