// Trabajos de un reclamo que salió DT pero con mínimos bajos (pedido del equipo): se mandan a hacer, se remide y se
// cierra. El reclamo sigue siendo DT: no es caso FT ni corren los 90 días. Funciones puras.
// Los trabajos se guardan una sola vez, en reclamos/{id}/estudio/cierre/trabajos (los mismos del paso Cierre del estudio):
// { texto, wo, quien, para, fecha (hecho), n (medición por la que se mandó), orden }. En reclamos/{id}/trabajosDT queda
// mandados: { motivo, fecha, por }, sinTrabajos: { n, fecha, por } (se vio la medición n y no hace falta) y
// correo: { n, fecha, por } (el correo de cierre, con el Resumen punto medido de la remedición n).

import { UMBRAL_FT } from './reclamo.js';

// Trabajos en orden: [{ id, texto, wo, fecha… }] (también los usa el estudio)
export const trabajosCierre = (cierre = {}) => Object.entries(cierre.trabajos || {}).map(([id, t]) => ({ id, ...t })).sort((a, b) => (a.orden || 0) - (b.orden || 0));

// null si no se mandaron trabajos. desde y n: la primera y la última medición que los motivaron; rem: la remedición hecha
// después; correo: el de cierre, si ya se envió con esa remedición. terminado: todo hecho, remedido, analizado y, en BT, con
// su correo de cierre (los que se cerraron antes con un código en estudio/cierre siguen cerrados)
export function trabajosExpediente(exp, mediciones) {
  const marca = exp.trabajosDT?.mandados;
  const lista = trabajosCierre(exp.estudio?.cierre).filter(t => String(t.texto || '').trim());
  if (!marca || !lista.length) return null;
  const pendientes = lista.filter(t => !t.fecha).sort((a, b) => (a.para || '9').localeCompare(b.para || '9'));
  const ns = lista.map(t => Number(t.n) || 1); const n = Math.max(...ns);
  const rem = [...mediciones].reverse().find(m => m.n > n && m.inst) || null;
  const c = exp.trabajosDT.correo; const correo = rem && c && Number(c.n) >= rem.n ? c : null;
  return { ...marca, lista, pendientes, hechos: lista.length - pendientes.length, desde: Math.min(...ns), n, rem, correo,
    terminado: !pendientes.length && !!rem?.inst.retirado && !!rem.resultado && (exp.area !== 'CPT BT' || !!correo || !!exp.estudio.cierre.codigo) };
}

// Mínimos de una medición: los guardados en su análisis o los leídos de su TXT (análisis guardados antes de esto)
// Devuelve { min, fase, limite, bajos, validos } o null
export const minimosMedicion = (m, leidos = {}) => m?.resultado?.minimos || (m?.inst && leidos[m.inst.id]) || null;
export const minimoBajo = x => !!x && x.min < x.limite;
// Muchos: más del 5 % de los registros bajo el límite (el mismo 5 % del FebNoPer); uno suelto no es para avisar
export const muchosMinimos = x => !!x && x.validos > 0 && x.bajos / x.validos > UMBRAL_FT;

// La última medición analizada salió DT con muchos mínimos bajos y todavía no se decide si se mandan trabajos: { m, x } o null
export function mandarTrabajos(e, leidos = {}) {
  const m = [...e.resumen.mediciones].reverse().find(y => y.inst?.retirado && y.resultado?.tension && !y.externa && !y.previa); if (!m || m.ft || e.resumen.ft) return null;
  const x = minimosMedicion(m, leidos); if (!muchosMinimos(x)) return null;
  const visto = Math.max(Number(e.trabajosDT?.sinTrabajos?.n) || 0, e.resumen.trabajos?.n || 0);
  return visto >= m.n ? null : { m, x };
}
export const voltios = v => `${Number(v).toLocaleString('en-US', { maximumFractionDigits: v >= 1000 ? 0 : 1 })} V`;
