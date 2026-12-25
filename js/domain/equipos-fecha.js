// Equipos para instalar en una Fecha de la campaña: los que estarán libres ese día y los que ya están comprometidos.
// - Un equipo en campo cuenta si su retiro programado es a más tardar el día de instalación (igual que en Liberación);
//   con el retiro atrasado no cuenta: no se sabe cuándo vuelve. Si su instalación está programada para después del
//   retiro de esta Fecha, también cuenta.
// - Uno asignado a otro caso que todavía no se instala choca si las dos Fechas se cruzan. Sin fechas solo se sabe dentro
//   de la misma campaña. Los casos ya instalados cuentan por su instalación, no por la asignación.
// - Las perturbaciones (DA y DF) solo se miden con equipos clase A (confirmado). Mientras no se haya marcado ninguno en el
//   inventario no se puede saber: salen todos y la pantalla pide marcarlos.
// Funciones puras.
import { esPerturbacion } from './ft.js';
import { AREAS_DUENAS, CAMPOS, esClaseA, instalacionActiva, tenedor } from './inventario.js';
import { instalacionDeCaso } from './resultados.js';

const f10 = f => String(f || '').slice(0, 10);
export const areaQueUsa = eq => { const t = tenedor(eq); return !t || t === CAMPOS ? eq.area || '' : t; };

// Asignaciones de otros casos que todavía no se instalan: { serie: [{ codigo, clave, n, instalacion, retiro }] }
function asignaciones(campanas, registros, hoy) {
  const por = {};
  for (const [clave, g] of Object.entries(campanas || {})) {
    for (const [id, c] of Object.entries(g?.casos || {})) {
      const serie = c.programa?.equipo; if (!serie) continue;
      const n = String(c.programa.fecha || ''); const f = g.fechas?.[n] || {}; const retiro = f10(f.retiro);
      if ((retiro && retiro < hoy) || instalacionDeCaso(c, registros)) continue;
      (por[serie] ??= []).push({ id, clave, n, codigo: c.codigo || c.codigoEnte || '', instalacion: f10(f.instalacion), retiro });
    }
  }
  return por;
}
// ¿Se cruzan los días de dos Fechas? Retirar e instalar el mismo día se puede
const seCruzan = (a, b, misma) => {
  if ((b.retiro && a.instalacion && b.retiro <= a.instalacion) || (a.retiro && b.instalacion && b.instalacion >= a.retiro)) return false;
  return misma || !!(a.instalacion && b.instalacion);
};

// ¿La instalación del equipo todavía no empieza y es después de que termina esta Fecha?
const despues = (inst, esta, hoy) => { const ini = f10(inst.fechaInstalacion); return ini > hoy && !!esta.retiro && ini >= esta.retiro; };

// { equipos: [{ eq, libera, inst, choca }], dia, libres, propios, otros }: libera = día en que se retira si hoy está en campo;
// choca = otros casos que lo tienen asignado en esos días. id: el caso que se está programando (no choca consigo mismo).
// propios: libres del área de la campaña (o sin área anotada); otros: del área vecina (los prestados a DELSUR no se cuentan).
// soloA: solo los clase A (para una DA o una DF), si en el inventario ya hay marcados
export function equiposParaFecha({ equipos, registros, campanas, hoy, clave, n, id = null, soloA = false }) {
  const g = campanas?.[clave] || {}; const f = g.fechas?.[n] || {}; const esta = { instalacion: f10(f.instalacion), retiro: f10(f.retiro) };
  const dia = esta.instalacion > hoy ? esta.instalacion : hoy; const por = asignaciones(campanas, registros, hoy);
  const filtraA = soloA && equipos.some(esClaseA);
  const lista = equipos.filter(e => e.serie && !['fuera', 'mantenimiento'].includes(e.condicion || 'bueno') && (!filtraA || esClaseA(e))).map(eq => {
    const inst = instalacionActiva(eq, registros); const libera = inst ? f10(inst.fechaRetiro) : null;
    const choca = (por[eq.serie] || []).filter(o => !(o.clave === clave && o.id === id) && (o.clave === clave && o.n === String(n) ? true : seCruzan(esta, o, o.clave === clave)));
    return { eq, inst, libera, choca };
  }).filter(x => !x.inst || (x.libera && x.libera >= hoy && x.libera <= dia) || despues(x.inst, esta, hoy));
  const area = x => areaQueUsa(x.eq) || g.area; const suya = x => Number(area(x) !== g.area);
  lista.sort((a, b) => Number(!!a.choca.length) - Number(!!b.choca.length) || suya(a) - suya(b) || Number(!!a.inst) - Number(!!b.inst) || String(a.eq.serie).localeCompare(String(b.eq.serie)));
  lista.forEach(x => { x.propio = !suya(x); });
  const libres = lista.filter(x => !x.choca.length);
  return { equipos: lista, dia, libres: libres.length, propios: libres.filter(x => x.propio).length, otros: libres.filter(x => !x.propio && AREAS_DUENAS.includes(area(x))).length };
}

// Reparto de los equipos libres entre los casos de la Fecha que no tienen (propuesta "lista").
// Primero las DA y DF, que solo van con clase A (sin ninguno marcado en el inventario no se les propone nada); a los demás
// les tocan antes los que no lo son. Se reparten los del área de la campaña (o sin área anotada); los de la otra se eligen
// a mano. En orden: los que ya están libres, los que se retiran antes de ese día y, al final, los que tienen detalles o
// fallan seguido (fallan: sus ids). casos: los de la Fecha sin equipo, en su orden → { filas: [{ id, serie }], libres (los
// que se pueden elegir), dia }
export function repartirEquipos({ casos, fallan = new Map(), ...datos }) {
  const { equipos, dia } = equiposParaFecha(datos); const libres = equipos.filter(x => !x.choca.length);
  const peso = x => (x.eq.condicion === 'detalles' || fallan.has(x.eq.id) ? 2 : x.inst ? 1 : 0);
  const cola = libres.filter(x => x.propio).sort((a, b) => peso(a) - peso(b) || String(a.libera || '').localeCompare(String(b.libera || '')) || String(a.eq.serie).localeCompare(String(b.eq.serie)));
  const toca = {};
  const tomar = sirve => { const i = cola.findIndex(sirve); return i < 0 ? '' : cola.splice(i, 1)[0].eq.serie; };
  casos.filter(esPerturbacion).forEach(c => { toca[c.id] = tomar(x => esClaseA(x.eq)); });
  casos.filter(c => !esPerturbacion(c)).forEach(c => { toca[c.id] = tomar(x => !esClaseA(x.eq)) || tomar(() => true); });
  return { filas: casos.map(c => ({ id: c.id, serie: toca[c.id] })), libres, dia };
}
// Cambia el equipo de un caso del reparto. Si ya le tocaba a otro caso, se intercambian (o el otro queda sin equipo si el
// que recibe no le sirve). sirve(id, serie): si ese equipo puede medir ese caso
export function cambiarReparto(filas, id, serie, sirve) {
  const antes = filas.find(f => f.id === id)?.serie || '';
  return filas.map(f => (f.id === id ? { ...f, serie } : serie && f.serie === serie ? { ...f, serie: antes && sirve(f.id, antes) ? antes : '' } : f));
}

// Equipos ya asignados en una Fecha que no son clase A y miden una DA o DF, que ese día seguirán en campo o que están en
// otra Fecha que se cruza
export function choquesFecha({ equipos, registros, campanas, hoy, clave, n }) {
  const g = campanas?.[clave] || {}; const f = g.fechas?.[n] || {}; const esta = { instalacion: f10(f.instalacion), retiro: f10(f.retiro) }; const por = asignaciones(campanas, registros, hoy); const out = [];
  const hayClase = equipos.some(esClaseA);
  for (const [id, c] of Object.entries(g.casos || {})) {
    const serie = c.programa?.equipo; if (!serie || String(c.programa.fecha || '') !== String(n) || instalacionDeCaso(c, registros)) continue;
    const eq = equipos.find(e => e.serie === serie); const inst = eq && instalacionActiva(eq, registros); const retiro = inst ? f10(inst.fechaRetiro) : '';
    if (hayClase && eq && !esClaseA(eq) && esPerturbacion(c)) out.push({ serie, tipo: 'clase', caso: c.codigo || c.codigoEnte || '' });
    if (inst && esta.instalacion && !despues(inst, esta, hoy) && (!retiro || retiro > esta.instalacion || retiro < hoy)) out.push({ serie, tipo: 'campo', caso: inst.caso || '', retiro, desde: f10(inst.fechaInstalacion) > hoy ? f10(inst.fechaInstalacion) : '', atrasado: !!retiro && retiro < hoy });
    const otra = (por[serie] || []).find(o => !(o.clave === clave && (o.id === id || o.n === String(n))) && seCruzan(esta, o, o.clave === clave));
    if (otra) out.push({ serie, tipo: 'fecha', caso: otra.codigo, clave: otra.clave, n: otra.n, instalacion: otra.instalacion, retiro: otra.retiro });
  }
  return out;
}
