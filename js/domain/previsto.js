// Previsto contra medido (propuestas A y C elegidas por el equipo): lo que daba la simulación del TAP con la medición inicial
// contra lo que salió en la remedición. Con la posición en que quedó el TAP (la del cierre del estudio) o, si no se anotó, la propuesta.
// Funciones puras.
import { NOMINAL_BT } from './estudio-bt.js';
import { hechoSugerido } from './historial-red.js';
import { placaDe, factorTap, resumenProyectado } from './tap.js';
import { trabajosCierre } from './trabajos-dt.js';

export const LIMITE_FEB = 5; // %
const r2 = v => Math.round(v * 100) / 100;
export const posicionTap = v => /(?:^|\D)([1-5])(?!\d)/.exec(String(v ?? ''))?.[1] || '';

// Lo que se hizo además del TAP: entonces la diferencia no es solo de la simulación. Claves de HECHO
export function otrosTrabajos(est = {}, arreglo = null) {
  const texto = trabajosCierre(est.cierre || {}).map(t => t.texto || '').join('\n');
  return [...new Set([...(arreglo?.hecho || []), ...hechoSugerido(texto), ...(String(est.cierre?.unidadNueva || '').trim() ? ['trafo'] : [])])].filter(k => k !== 'tap');
}
// La posición que se compara: { de, a, propuesta } o null si el TAP no cambió o faltan placas
export function cambioComparado(est = {}, rt = null) {
  const de = String(est.tap?.actual || ''); const quedo = posicionTap(est.cierre?.tapFinal); const a = quedo || String((rt?.recomendado || rt?.referencia)?.pos || '');
  return placaDe(est.tap, de) && a && a !== de && placaDe(est.tap, a) ? { de, a, propuesta: !quedo } : null;
}

// usuario: el punto del usuario con su análisis; rem: la remedición con el suyo (analizarPunto)
export function previstoContraMedido({ usuario, rem, est = {}, rt = null }) {
  const a = usuario?.analisis; const b = rem?.analisis; if (!a?.lectura || !b?.lectura || !a.resumen.validos || !b.resumen.validos) return null;
  const c = cambioComparado(est, rt); if (!c) return null;
  const factor = factorTap(est.tap, c.de, c.a); const p = resumenProyectado(a.lectura.U, Number(usuario.fases) || 3, NOMINAL_BT, a.tol, factor);
  const feb = r => r2(r.febNoPer * 100); const antes = feb(a.resumen); const previsto = feb(p.resumen); const medido = feb(b.resumen);
  const fases = a.fases.filter(f => b.fases.includes(f)); const difs = fases.map(f => b.U[f]?.prom - a.U[f]?.prom * factor).filter(Number.isFinite);
  return { ...c, antes, previsto, medido, ...veredicto({ previsto, medido }), codigo: rem.codigo || '', dif: difs.length ? r2(difs.reduce((s, v) => s + v, 0) / difs.length) : 0,
    banda: [NOMINAL_BT * (1 - a.tol), NOMINAL_BT * (1 + a.tol)], fases: fases.filter(f => a.U[f]?.min && b.U[f]?.min).map(f => ({ f, antes: a.U[f].min, previsto: a.U[f].min * factor, medido: b.U[f].min })) };
}
// Acierta si dijo bien si el usuario saldría dentro o fuera
export function veredicto({ previsto, medido }) { const pd = previsto <= LIMITE_FEB; const md = medido <= LIMITE_FEB; return { esperaba: pd ? 'dentro' : 'fuera', salio: md ? 'dentro' : 'fuera', acerto: pd === md }; }
// Lo que se guarda en estudio/previsto para el marcador, sin volver a leer los TXT
export const previstoGuardado = x => (x ? { de: x.de, a: x.a, propuesta: x.propuesta, antes: x.antes, previsto: x.previsto, medido: x.medido, dif: x.dif, codigo: x.codigo } : null);

// lista: [{ previsto, otros, ... }]. Solo cuentan los casos en que se movió el TAP y nada más
export function marcadorTap(lista) {
  const L = lista.map(x => ({ ...x, ...x.previsto, ...veredicto(x.previsto) })).sort((a, b) => b.mes.localeCompare(a.mes) || a.caso.localeCompare(b.caso));
  const solo = L.filter(x => !x.otros.length); const fallas = solo.filter(x => !x.acerto);
  const lado = l => (l.length && l.every(x => x.dif < 0) ? 'bajo' : l.length && l.every(x => x.dif > 0) ? 'alto' : '');
  return { solo, conOtros: L.filter(x => x.otros.length), aciertos: solo.length - fallas.length, fallas: fallas.length, ladoFallas: lado(fallas), dif: solo.length ? r2(solo.reduce((s, x) => s + x.dif, 0) / solo.length) : 0 };
}
