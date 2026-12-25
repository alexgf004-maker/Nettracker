// Asignar de una vez los equipos que faltan en una Fecha (propuesta "lista"): la app reparte los
// libres de ese día (domain/equipos-fecha.js), se cambia el que se quiera y se guardan todos juntos
import { db, ref, update } from '../firebase.js';
import { esPerturbacion } from '../domain/ft.js';
import { cambiarReparto, repartirEquipos } from '../domain/equipos-fecha.js';
import { fallanSeguido } from '../domain/fallos-equipos.js';
import { casosDeFecha } from '../domain/fechas.js';
import { esClaseA } from '../domain/inventario.js';
import { ordenarCasos } from '../domain/listados.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { cuantos } from '../utils.js';
import { render } from '../views/render.js';

const casosSinEquipo = (clave, n) => casosDeFecha(ordenarCasos(Object.entries(state.campanas?.[clave]?.casos || {}).map(([id, c]) => ({ id, ...c }))), n).filter(c => !c.programa?.equipo);
const base = () => ({ equipos: state.equipos, registros: state.records, campanas: state.campanas || {}, hoy: hoyLocal() });
const reparto = (clave, n) => repartirEquipos({ casos: casosSinEquipo(clave, n), ...base(), fallan: fallanSeguido(base()), clave, n });
// ¿Puede ese equipo medir ese caso? Las DA y DF, solo con clase A (si ya hay marcados en el inventario)
const sirve = (caso, serie) => !esPerturbacion(caso) || !state.equipos.some(esClaseA) || esClaseA(state.equipos.find(e => e.serie === serie));

export function abrirAsignarFecha(clave, n) { state.asignarFecha = { clave, n, filas: reparto(clave, n).filas }; render(); }
// Al marcar los clase A con la ventana abierta se reparte otra vez
export function repartirOtraVez() { const a = state.asignarFecha; if (a) a.filas = reparto(a.clave, a.n).filas; }
export function cerrarAsignarFecha() { state.asignarFecha = null; render(); }
// Lo que muestra la ventana: los casos que siguen sin equipo, con el que les toca y los que se pueden elegir
export function datosAsignar() {
  const { clave, n, filas } = state.asignarFecha; const { libres, dia } = reparto(clave, n); const area = state.campanas?.[clave]?.area || '';
  const casos = casosSinEquipo(clave, n).map(caso => ({ caso, serie: filas.find(f => f.id === caso.id)?.serie || '', opciones: libres.filter(x => sirve(caso, x.eq.serie)) }));
  return { clave, n, area, casos, libres, dia, fallan: fallanSeguido(base()), fecha: state.campanas?.[clave]?.fechas?.[n] || {} };
}
export function setAsignarFecha(id, serie) {
  const a = state.asignarFecha; const casos = state.campanas?.[a.clave]?.casos || {};
  a.filas = cambiarReparto(a.filas, id, serie, (otro, s) => !!casos[otro] && sirve(casos[otro], s)); render();
}
export function guardarAsignarFecha() {
  const a = state.asignarFecha; const { casos, libres } = datosAsignar(); const elegidos = casos.filter(x => x.serie);
  // Mientras la ventana estaba abierta alguien pudo tomar uno de esos equipos: se quita y se vuelve a elegir
  const tomados = elegidos.filter(x => !libres.some(l => l.eq.serie === x.serie)).map(x => x.serie);
  if (tomados.length) { a.filas = a.filas.map(f => (tomados.includes(f.serie) ? { ...f, serie: '' } : f)); render(); return showToast(`${tomados.join(', ')} ya no ${tomados.length === 1 ? 'está libre' : 'están libres'}: elige otro`); }
  if (!elegidos.length) return;
  const datos = {};
  elegidos.forEach(({ caso, serie }) => {
    datos[`casos/${caso.id}/programa/equipo`] = serie;
    const c = state.campanas[a.clave].casos[caso.id]; c.programa = { ...(c.programa || {}), equipo: serie }; // también en memoria, como al elegirlos uno por uno
  });
  update(ref(db, 'campanas/' + a.clave), datos);
  const faltan = casos.length - elegidos.length;
  showToast(`${cuantos(elegidos.length, 'equipo asignado', 'equipos asignados')} en la Fecha ${a.n}${faltan ? `. ${faltan === 1 ? 'Falta 1' : `Faltan ${faltan}`}` : ''}`);
  cerrarAsignarFecha();
}
