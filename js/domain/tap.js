// Proyección de la tensión medida con un cambio de TAP del transformador. Funciones puras.
// El secundario es proporcional a la tensión del primario dividida entre la tensión de placa de la posición, así que al
// pasar de la posición A a la B la tensión medida se multiplica por placa(A) / placa(B). La posición 1 es la de mayor
// tensión de placa (la que da menos tensión en el secundario).
import { estadisticas, fasesDe, resumenTension, UMBRAL_FT } from './reclamo.js';

export const POSICIONES = ['1', '2', '3', '4', '5'];
// Placas de cada posición según la red (confirmado por el equipo; trafo monofásico, fase-neutro)
export const PLACAS_TAP = {
  '23kv': { nombre: 'Red 23 kV (trafo 13.2 kV)', v: [14400, 13800, 13200, 12870, 12540] },
  '13.2kv': { nombre: 'Red 13.2 kV (trafo 7.62 kV)', v: [8001, 7810, 7620, 7430, 7240] },
  '4.16kv': { nombre: 'Red 4.16 kV (trafo 2.4 kV)', v: [2520, 2460, 2400, 2340, 2280] },
  otra: { nombre: 'Otra (escribir las placas)', v: [null, null, null, null, null] },
};
export const nuevaProyeccionTap = () => ({ activo: false, red: '', placas: ['', '', '', '', ''], actual: '', propuesta: '' });

const num = x => { const n = Number(String(x ?? '').replace(',', '.')); return x !== '' && x !== null && x !== undefined && n > 0 ? n : null; };
export const placaDe = (proy, pos) => num(proy?.placas?.[Number(pos) - 1]);

// Factor por el que se multiplica la tensión al pasar de `actual` a `propuesta` (null si falta alguna placa)
export function factorTap(proy, actual = proy?.actual, propuesta = proy?.propuesta) {
  const a = placaDe(proy, actual); const b = placaDe(proy, propuesta);
  return a && b ? a / b : null;
}
// Tensiones por fase multiplicadas por el factor (los vacíos siguen vacíos)
export function proyectarU(U, fases, factor) {
  return Object.fromEntries(fases.filter(p => U[p]).map(p => [p, { ...U[p], v: U[p].v.map(x => (x === null || x === undefined ? x : x * factor)) }]));
}
// Resumen de la tensión promedio con un factor: el mismo FebNoPer y DT/FT de la medición y las estadísticas por fase
export function resumenProyectado(U, nFases, nominal, tol, factor) {
  const fases = fasesDe(nFases).filter(p => U[p]);
  const Up = proyectarU(U, fases, factor);
  return { factor, resumen: resumenTension(Up, nFases, nominal, tol), est: Object.fromEntries(fases.map(p => [p, estadisticas(Up[p].v)])) };
}
// U prom (promedio de las fases), máx y mín de todas las fases de unas estadísticas por fase
export function totalesFases(est) {
  const e = Object.values(est || {});
  const conMin = e.filter(x => x.min !== null);
  return { prom: e.length ? e.reduce((s, x) => s + (x.prom || 0), 0) / e.length : null, max: e.length ? Math.max(...e.map(x => x.max ?? -Infinity)) : null, min: conMin.length ? Math.min(...conMin.map(x => x.min)) : null };
}
// Todas las posiciones con placa, comparadas desde la actual; `mejor`: la de menor FebNoPer (empate: la más cercana a la actual)
export function compararPosiciones(U, nFases, nominal, tol, proy) {
  if (!placaDe(proy, proy?.actual)) return [];
  const filas = POSICIONES.filter(pos => placaDe(proy, pos)).map(pos => {
    const factor = factorTap(proy, proy.actual, pos);
    return { pos, placa: placaDe(proy, pos), cambio: (factor - 1) * 100, ...resumenProyectado(U, nFases, nominal, tol, factor) };
  });
  const validas = filas.filter(f => f.resumen.validos > 0);
  const mejor = validas.sort((a, b) => a.resumen.febNoPer - b.resumen.febNoPer || Math.abs(a.pos - proy.actual) - Math.abs(b.pos - proy.actual))[0];
  return filas.map(f => ({ ...f, mejor: f === mejor }));
}

// TAP recomendado (confirmado): el CAMBIO MÁS PEQUEÑO desde la posición actual que deja DT (FebNoPer ≤ 5 %) a todos los
// puntos evaluados. Subir de más arregla al usuario del final de la red pero puede dejar en sobretensión a los que están
// cerca del transformador. Orden: la actual primero, luego ±1, ±2…; a igual distancia, el de menor cambio real según las
// placas (confirmado). puntos: [{ nombre, U, nFases, nominal, tol }]. Si ninguna posición deja DT a todos, recomendado es
// null y la referencia es la de menor FebNoPer máximo entre los puntos, con el motivo.
export const MOTIVO_TAP_NO_RESUELVE = 'El TAP no resuelve: revisar distribución de carga o red';
export function tapRecomendado(puntos, proy) {
  const actual = proy?.actual;
  if (!placaDe(proy, actual) || !puntos?.length) return null;
  const posiciones = POSICIONES.filter(pos => placaDe(proy, pos)).map(pos => {
    const factor = factorTap(proy, actual, pos);
    const evaluados = puntos.map(pt => {
      const r = resumenProyectado(pt.U, pt.nFases || 3, pt.nominal, pt.tol, factor).resumen;
      return { nombre: pt.nombre, febNoPer: r.febNoPer, validos: r.validos, dt: r.validos > 0 && r.febNoPer <= UMBRAL_FT };
    });
    return {
      pos, placa: placaDe(proy, pos), factor, cambio: (factor - 1) * 100, distancia: Math.abs(Number(pos) - Number(actual)), puntos: evaluados,
      todosDT: evaluados.every(e => e.dt), maxFebNoPer: Math.max(...evaluados.map(e => (e.validos > 0 ? e.febNoPer : Infinity))),
    };
  }).sort((a, b) => a.distancia - b.distancia || Math.abs(a.cambio) - Math.abs(b.cambio));
  const recomendado = posiciones.find(p => p.todosDT) || null;
  const referencia = recomendado ? null : [...posiciones].sort((a, b) => a.maxFebNoPer - b.maxFebNoPer || a.distancia - b.distancia)[0] || null;
  return { recomendado, referencia, motivo: recomendado ? '' : MOTIVO_TAP_NO_RESUELVE, posiciones };
}

// TAP de un transformador con tapón (método del equipo, el mismo de la validación de MT): con el transformador vecino de la
// misma fase de MT y el TAP visible se calcula la tensión del primario; con ese primario y la tensión del secundario del
// transformador con tapón (en el mismo momento) sale su placa, y la posición es la de placa más cercana.
// proy: { placas } de la red; posVecino: posición visible del vecino; vVecino y vDS: tensiones del secundario (V)
export function tapPorVecino(proy, { posVecino, vVecino, vDS, secundario = 120 } = {}) {
  const pv = placaDe(proy, posVecino); const a = Number(vVecino); const b = Number(vDS);
  if (!pv || !(a > 0) || !(b > 0)) return null;
  const primario = (a * pv) / secundario; const placa = (primario * secundario) / b;
  const pos = POSICIONES.filter(p => placaDe(proy, p)).sort((x, y) => Math.abs(placaDe(proy, x) - placa) - Math.abs(placaDe(proy, y) - placa));
  if (!pos.length) return null;
  return { placaVecino: pv, primario, placa, pos: pos[0], placaPos: placaDe(proy, pos[0]), otra: pos[1] ? { pos: pos[1], placa: placaDe(proy, pos[1]) } : null, secundario };
}
