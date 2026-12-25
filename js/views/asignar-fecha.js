// Ventana "Equipos para la Fecha": un equipo propuesto para cada caso que no tiene (actions/asignar-fecha.js)
import { datosAsignar } from '../actions/asignar-fecha.js';
import { areaQueUsa } from '../domain/equipos-fecha.js';
import { notaFalla } from '../domain/fallos-equipos.js';
import { esPerturbacion } from '../domain/ft.js';
import { AREAS_DUENAS } from '../domain/inventario.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { hayClaseA, pedirClaseA } from './clase-a.js';

const esc = s => escapeHtml(s ?? ''); const dm = f => fmtDate(f).slice(0, 5);

export function renderAsignarFecha() {
  const { n, area, casos, libres, fecha, fallan } = datosAsignar(); const hoy = hoyLocal(); const hayA = hayClaseA();
  const propios = libres.filter(x => x.propio).length; const otros = libres.filter(x => !x.propio && AREAS_DUENAS.includes(areaQueUsa(x.eq))).length;
  const listos = casos.filter(x => x.serie).length; const N = casos.length;
  const cuando = fecha.instalacion ? `Se instala el ${dm(fecha.instalacion)}.` : 'Esta Fecha no tiene día de instalación: son los que están libres hoy.';
  const hay = propios ? `${propios < N ? 'solo hay' : 'hay'} ${cuantos(propios, 'libre', 'libres')} de ${area}` : `no hay libres de ${area}`;
  // El equipo que ya le toca a otro caso se puede elegir: se intercambian
  const opcion = (x, serie, id) => { const s = x.eq.serie; const de = casos.find(o => o.serie === s && o.caso.id !== id); return `<option value="${esc(s)}" ${s === serie ? 'selected' : ''}>${esc(s)}${de ? ` (${esc(de.caso.codigo || de.caso.codigoEnte)})` : ''}</option>`; };
  const fila = ({ caso, serie, opciones }) => {
    const codigo = caso.codigo || caso.codigoEnte; const de = l => l.map(x => opcion(x, serie, caso.id)).join(''); const x = libres.find(l => l.eq.serie === serie); const ajenos = opciones.filter(o => !o.propio);
    const nota = x ? [x.inst ? (x.inst.fechaInstalacion > hoy ? `Programado desde el ${dm(x.inst.fechaInstalacion)}` : `Se retira ${x.libera === hoy ? 'hoy' : `el ${dm(x.libera)}`}`) : '', x.eq.condicion === 'detalles' ? 'Con detalles' : '', notaFalla(fallan.get(x.eq.id)), x.propio ? '' : `De ${areaQueUsa(x.eq)}`].filter(Boolean).join('. ')
      : opciones.length ? (esPerturbacion(caso) && !hayA ? 'Solo con clase A' : '') : `No queda ninguno${esPerturbacion(caso) && hayA ? ' clase A' : ''}`;
    return `<div class="asg-f ${serie ? '' : 'sin-equipo'}"><div><b>${esc(codigo)}</b><small>${esc(caso.nombre)}</small></div>
      <div><select aria-label="Equipo para ${esc(codigo)}" onchange="setAsignarFecha(${jsArg(caso.id)}, this.value)"><option value="">Sin equipo</option>${de(opciones.filter(o => o.propio))}${ajenos.length ? `<optgroup label="De otra área">${de(ajenos)}</optgroup>` : ''}</select>${nota ? `<small>${esc(nota)}</small>` : ''}</div></div>`;
  };
  return `<div class="modal-overlay"><div class="modal hoja cft asg" role="dialog" aria-label="Equipos para la Fecha ${esc(n)}"><div class="modal-head"><div><div class="modal-titulo">Equipos para la Fecha ${esc(n)}</div><div class="page-sub">${cuando} ${N === 1 ? 'Falta 1 equipo' : `Faltan ${N} equipos`} y ${hay}.${otros && propios < N ? ` De otra área hay ${otros}: elígelos en la lista.` : ''}</div></div><button class="modal-cerrar" onclick="cerrarAsignarFecha()" title="Cerrar">✕</button></div>
    <div class="cft-form">${!hayA && casos.some(x => esPerturbacion(x.caso)) ? pedirClaseA() : ''}<div class="ag-caja">${casos.map(fila).join('') || '<div class="eqf-vacio">Todos los casos ya tienen equipo.</div>'}</div>
      ${N ? `<button class="inst-prim" ${listos ? '' : 'disabled'} onclick="guardarAsignarFecha()">${N === 1 ? 'Asignar el equipo' : listos === N ? `Asignar los ${N}` : `Asignar ${listos} de ${N}`}</button>` : ''}<button class="inst-prim sec" onclick="cerrarAsignarFecha()">${N ? 'Cancelar' : 'Cerrar'}</button></div></div></div>`;
}
