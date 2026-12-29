// Pronóstico del día 90: con lo que han tardado los demás casos en cada paso, cuándo cerraría cada caso FT y, si no llega,
// para cuándo tendría que estar cada paso. Funciones puras. Solo avisa: no cambia los plazos ni el semáforo de Control
import { hechoAntes, hitosAplican, pasoSuperado, PLAZOS_CONTROL } from './control.js';
import { DIAS_SOLUCION_FT } from './ft.js';
import { diasEntre, sumarDias } from './trabajo.js';

export const MIN_CASOS = 3; // con menos casos no se da por sabido cuánto tarda un paso (propuesta de Claude, dicha al equipo)
export const DIAS_REMEDICION = DIAS_SOLUCION_FT - PLAZOS_CONTROL.diaEjecucion;
const f10 = f => String(f || '').slice(0, 10);
// La fecha confirmada de Construcción no es un paso del camino: si ya está, es la del trabajo ejecutado
const camino = trabajo => hitosAplican(trabajo).map(h => h.k).filter(k => k !== 'ejecConfirmada');
const trabajoDe = ({ trabajo, hitos } = {}) => trabajo || (hitos?.pttoSolicitado ? 'mayor' : ''); // pedido el presupuesto, lo lleva
const mediana = l => { const s = [...l].sort((a, b) => a - b); const k = Math.floor(s.length / 2); return s.length % 2 ? s[k] : Math.round((s[k - 1] + s[k]) / 2); };

// Días de cada paso desde el anterior (el primero, desde el retiro), de los casos con las dos fechas en orden. filas: las de
// filasControl, abiertas y cerradas. Devuelve area => { paso: { dias, n } }: los del área y, si son pocos, los de las dos
export function ritmoPasos(filas) {
  const datos = {};
  filas.forEach(({ x }) => {
    const h = x.ft?.solucion?.hitos || {}; let antes = f10(x.retiro);
    camino(trabajoDe(x.ft?.solucion)).forEach(k => { const f = f10(h[k]?.fecha); if (f && antes && f >= antes) (datos[k] ??= []).push({ area: x.area, d: diasEntre(antes, f) }); antes = f; });
  });
  return area => Object.fromEntries(Object.entries(datos).map(([k, l]) => { const suyos = l.filter(o => o.area === area); const usa = suyos.length >= MIN_CASOS ? suyos : l; return [k, { dias: mediana(usa.map(o => o.d)), n: usa.length }]; }).filter(([, r]) => r.n >= MIN_CASOS));
}

// null si no hay qué pronosticar: reclamo que no salió FT, cerrado, vencido, con el trabajo ejecutado o ya remidiendo.
// pasos: [{ k, ritmo, para, tarda, n, sinDato }]; ritmo: cuándo se haría; para: a más tardar, para que lo que sigue quepa
// cierre y dia: cuándo cerraría; tarde: días que hay que ganar (0 o menos: llega); sinDato: hay pasos sin tiempo conocido, que
// cuentan 0 (el caso cerraría ese día o después); mayor: el paso que más tarda de los que faltan
export function pronostico(x, ritmo, hoy) {
  const sol = x.ft?.solucion || {}; const h = sol.hitos || {};
  if (x.tipo === 'reclamoDT' || x.cerrado || x.vencido || x.plazo?.detenido || !x.inicio || h.ejecutado || pasoSuperado(x, 'ejecutado')) return null;
  const r = ritmo(x.area); const programada = f10(h.ejecConfirmada?.programada);
  const todos = camino(trabajoDe(sol)); const ultimo = todos.findLastIndex(k => h[k] || hechoAntes(x, k)); const faltan = h.ejecConfirmada ? ['ejecutado'] : todos.slice(ultimo + 1);
  // Lo que ya lleva esperando el paso que sigue: desde la última fecha que se conoce
  const desde = [x.inicio, x.retiro, ...todos.map(k => h[k]?.fecha)].map(f10).filter(f => f && f <= hoy).sort().pop() || hoy; // con el inicio más adelante que hoy, desde hoy
  let fecha = hoy;
  const pasos = faltan.map((k, i) => {
    const t = r[k]; const antes = fecha;
    if (k === 'ejecutado' && programada) fecha = programada > hoy ? programada : hoy;
    else if (t) { const f = sumarDias(i ? fecha : desde, t.dias); fecha = f > fecha ? f : fecha; }
    return { k, ritmo: fecha, queda: diasEntre(antes, fecha), tarda: t?.dias ?? null, n: t?.n || 0, sinDato: !t && !(k === 'ejecutado' && programada) };
  });
  let para = sumarDias(x.inicio, PLAZOS_CONTROL.diaEjecucion);
  [...pasos].reverse().forEach(p => { p.para = para; para = sumarDias(para, -p.queda); });
  const cierre = sumarDias(fecha, DIAS_REMEDICION);
  return { pasos, cierre, dia: diasEntre(x.inicio, cierre), limite: x.limite, tarde: diasEntre(x.limite, cierre), sinDato: pasos.some(p => p.sinDato), programada: !!programada,
    mayor: pasos.reduce((m, p) => (p.queda > (m?.queda || 0) ? p : m), null), sinDecidir: !trabajoDe(sol) && faltan.includes('ejecSolicitada') };
}

// Las filas de Control con su pronóstico (f.pron). todas: de donde salen los tiempos (sin filtrar por área)
export function conPronostico(filas, todas, hoy) {
  const ritmo = ritmoPasos(todas); return filas.map(f => ({ ...f, pron: f.cerrado ? null : pronostico(f.x, ritmo, hoy) }));
}
