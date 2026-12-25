// Reglas del inventario de analizadores (funciones puras: reciben los equipos y las instalaciones).
// - Cada equipo es de un área (CPT MT o CPT BT): el préstamo sale de esa área y la devolución regresa a ella.
// - Quién lo tiene: si está prestado, el área del último préstamo; si no, su área dueña.
// - Se pueden prestar los que están en Bueno o Con detalles (con aviso); no los de mantenimiento o fuera de servicio.
// - Un equipo despachado a Campos y Servicios se devuelve solo al retirarse de campo.
// - Un equipo instalado también se presta o se devuelve (pedido del equipo: a veces se instala antes de hacer el memo):
//   queda registrado el movimiento, sigue instalado en su caso y su ubicación no cambia hasta que se retire.
import { areaToSede } from '../utils.js';
import { agregarA } from './listas.js';

export const AREAS_DUENAS = ['CPT MT', 'CPT BT'];
export const AREAS_MOVIMIENTO = ['CPT MT', 'CPT BT', 'CPT DELSUR', 'Campos y Servicios'];
export const CAMPOS = 'Campos y Servicios';

export const instalacionActiva = (eq, registros) => registros.find(r => r.equipoId === eq.id && !r.retirado) || null;
export const ultimoPrestamo = eq => [...(eq.movimientos || [])].reverse().find(m => m.tipo === 'prestamo') || null;
export const tenedor = eq => (eq.prestado ? ultimoPrestamo(eq)?.a || eq.prestadoA || 'Otra área' : eq.area || null);
const condicion = eq => eq.condicion || 'bueno';

// Estado principal del equipo (uno solo) para la lista y la ficha
export function estadoEquipo(eq, registros) {
  const inst = instalacionActiva(eq, registros);
  const base = { inst, tenedor: tenedor(eq), conDetalles: condicion(eq) === 'detalles' };
  if (inst) return { ...base, clave: 'campo', label: 'En campo' };
  if (condicion(eq) === 'fuera') return { ...base, clave: 'fuera', label: 'Fuera de servicio' };
  if (condicion(eq) === 'mantenimiento') return { ...base, clave: 'mantenimiento', label: 'En mantenimiento' };
  if (eq.prestado) return { ...base, clave: 'prestado', label: base.tenedor === CAMPOS ? 'Con Campos y Servicios' : `Prestado a ${base.tenedor}` };
  return { ...base, clave: 'disponible', label: 'Disponible' };
}

// Por qué no se puede prestar (null = sí se puede).
// A Campos y Servicios se le entregan equipos de Plantel Central aunque sean de otra área: CPT MT puede
// entregar equipos de CPT BT; al retirarse regresan solos a su área. Entre áreas, el préstamo sale del área dueña.
export function motivoNoPrestamo(eq, de, registros, a = '') {
  if (!eq.area) return 'Sin área asignada';
  if (eq.area !== de && a !== CAMPOS) return `Es de ${eq.area}`;
  if (eq.prestado) { const t = tenedor(eq); return t === CAMPOS ? 'Con Campos y Servicios' : `Prestado a ${t}`; }
  if (instalacionActiva(eq, registros)) return null; // en campo sí se presta
  const e = estadoEquipo(eq, registros);
  if (e.clave === 'fuera' || e.clave === 'mantenimiento') return e.label;
  return null;
}

// Por qué no se puede devolver de `de` a `para` (null = sí se puede)
export function motivoNoDevolucion(eq, de, para, registros) {
  if (!eq.prestado) return 'No está prestado';
  const t = tenedor(eq);
  if (t !== de) return `Lo tiene ${t}`;
  if (!eq.area) return 'Sin área asignada';
  if (eq.area !== para) return `Es de ${eq.area}`;
  return null;
}

export const motivoNoMovimiento = (eq, { tipo, de, a }, registros) =>
  tipo === 'prestamo' ? motivoNoPrestamo(eq, de, registros, a) : motivoNoDevolucion(eq, de, a, registros);

// Sede donde queda el equipo después del movimiento (lo devuelto por Campos y Servicios vuelve a Plantel Central)
export function sedeDespues({ tipo, de, a }) {
  if (tipo === 'devolucion' && de === CAMPOS) return 'Plantel Central';
  return areaToSede(a);
}

// Datos que cambian en el equipo al registrar el movimiento (instalado: la ubicación no cambia hasta que se retire)
export function aplicarMovimiento(eq, mov, { instalado = false } = {}) {
  const movimientos = agregarA(eq.movimientos, mov);
  const sede = instalado ? {} : { sede: sedeDespues(mov) };
  return mov.tipo === 'prestamo'
    ? { prestado: true, prestadoFecha: mov.fecha, ...sede, movimientos }
    : { prestado: false, prestadoFecha: null, ...sede, movimientos };
}

// Al retirar de campo: si el equipo estaba con Campos y Servicios, la devolución a su área se registra sola.
// Devuelve los datos a sumar al update del equipo (o {} si no aplica).
export function devolucionAlRetirar(eq, { caso, fecha, por }) {
  if (!eq?.prestado || tenedor(eq) !== CAMPOS) return {};
  const a = eq.area || ultimoPrestamo(eq)?.de || 'CPT MT';
  const mov = { tipo: 'devolucion', de: CAMPOS, a, fecha, nota: `Devolución automática al retirar${caso ? ' el caso #' + caso : ''}`, registradoPor: por || '', auto: true };
  const { prestado, prestadoFecha, movimientos } = aplicarMovimiento(eq, mov);
  return { prestado, prestadoFecha, movimientos };
}

// Ordenar el inventario: los equipos marcados son de CPT MT y todos los demás de CPT BT. Solo cambia el área: ya no hay
// otra sede que Plantel Central (confirmado; antes los de BT se mandaban a la Cucumacayán). Devuelve [{ eq, cambios }].
export function planOrdenar(equipos, registros, idsMT) {
  return equipos.map(eq => {
    const area = idsMT.includes(eq.id) ? 'CPT MT' : 'CPT BT';
    return { eq, cambios: eq.area !== area ? { area } : {} };
  }).filter(x => Object.keys(x.cambios).length);
}
// Equipos que quedaron guardados en la sede vieja (Subestación Cucumacayán): se pasan a Plantel Central
export const enSedeVieja = equipos => equipos.filter(eq => eq.sede === 'Subestación Cucumacayán');

// Clase A (confirmado): solo esos equipos miden perturbaciones (DA y DF). Va en el equipo (claseA: true). Como es del
// modelo, se marca por modelo de una vez; los que no tienen modelo escrito salen uno por uno.
export const esClaseA = eq => eq?.claseA === true;
export const claveModelo = eq => { const m = String(eq?.modelo || '').trim().replace(/\s+/g, ' ').toUpperCase(); return m || `SERIE ${eq?.serie || ''}`; };
// [{ clave, nombre, n, conA }], primero los modelos de los que hay más
export function modelosInventario(equipos) {
  const por = new Map();
  equipos.forEach(eq => {
    const k = claveModelo(eq); const m = por.get(k) || { clave: k, nombre: String(eq.modelo || '').trim().replace(/\s+/g, ' ') || `${eq.serie || 'Sin serie'}, sin modelo`, n: 0, conA: 0 };
    m.n++; if (esClaseA(eq)) m.conA++; por.set(k, m);
  });
  return [...por.values()].sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}
// Equipos que cambian al guardar. marcas: { clave del modelo: true | false }; los modelos que no se tocaron quedan igual
export const planClaseA = (equipos, marcas) => equipos.filter(eq => claveModelo(eq) in marcas && esClaseA(eq) !== marcas[claveModelo(eq)]).map(eq => ({ eq, claseA: marcas[claveModelo(eq)] || null }));
// Un equipo nuevo es clase A si lo son todos los de su modelo
export function modeloEsClaseA(modelo, equipos) { const k = claveModelo({ modelo }); const l = String(modelo || '').trim() ? equipos.filter(e => claveModelo(e) === k) : []; return l.length > 0 && l.every(esClaseA); }

// Texto para buscar: serie, viñeta, modelo y "clase A"
export const coincideBusqueda = (eq, q) => !q || [eq.serie, eq.vineta, eq.modelo, esClaseA(eq) ? 'clase A' : ''].some(v => String(v || '').toLowerCase().includes(q.toLowerCase()));

// Equipos que ya volvieron de campo pero siguen como prestados a Campos y Servicios (de antes de la devolución automática)
export const pendientesDevolverCampos = (equipos, registros) =>
  equipos.filter(eq => eq.prestado && tenedor(eq) === CAMPOS && !instalacionActiva(eq, registros));

// Deshacer un despacho (pedido del equipo): quita el préstamo a Campos y Servicios que registró el despacho del caso.
// Si ese préstamo es el último movimiento se borra y el equipo vuelve a como estaba; si después hubo otros
// movimientos, se registra una devolución. Devuelve los datos a cambiar en el equipo (o {} si no hay préstamo).
export function quitarPrestamoDespacho(eq, { caso, fecha, por }) {
  const movs = eq?.movimientos || [];
  const k = movs.map((m, i) => [m, i]).reverse().find(([m]) => m.tipo === 'prestamo' && m.a === CAMPOS && String(m.nota || '').includes('#' + caso))?.[1];
  if (k === undefined) return {};
  if (k === movs.length - 1) {
    const movimientos = movs.slice(0, -1);
    const ultimo = movimientos[movimientos.length - 1];
    const prestado = ultimo?.tipo === 'prestamo';
    return { movimientos, prestado, prestadoFecha: prestado ? ultimo.fecha || null : null };
  }
  if (!eq.prestado || tenedor(eq) !== CAMPOS) return {};
  const a = eq.area || movs[k].de || 'CPT MT';
  const { prestado, prestadoFecha, movimientos } = aplicarMovimiento(eq, { tipo: 'devolucion', de: CAMPOS, a, fecha, nota: `Despacho deshecho (caso #${caso})`, registradoPor: por || '', auto: true });
  return { prestado, prestadoFecha, movimientos };
}
