// Cierre de un caso (confirmado por el equipo): no lleva memo ni código; se cierra con un correo que lleva adjunto el
// Resumen punto medido de la remedición (texto en domain/correos-caso.js). Aquí van la remedición del caso en un solo
// formato, para el correo y el estudio, y la tabla "Antes y después". Funciones puras.
import { trabajosExpediente } from './trabajos-dt.js';

const FT = 'FUERA DE TOLERANCIA';

// Remedición del caso: { codigo, fecha, febNoPer (%), dt (true/false/null), valida }
// - campaña: el análisis del TXT del seguimiento FT (ft.remedicion.analisis)
// - reclamo: la medición siguiente a la FT del expediente (RE2…) con su resultado de tensión. Si se remidió más de una
//   vez vale la última analizada. En un DT con trabajos, la que sigue a la medición que los motivó (desdeDT: true)
export function remedicionDeCampana(rem = {}) {
  const a = rem.analisis;
  if (!a) return rem.codigo ? { codigo: rem.codigo, fecha: rem.fecha || '', febNoPer: null, dt: null, valida: false } : null;
  return { codigo: rem.codigo || a.archivo || '', fecha: rem.fecha || '', febNoPer: a.febNoPer ?? null, dt: a.tolerancia ? a.tolerancia === 'dentro' : null, valida: a.medicion === 'valida' };
}
export function remedicionDeReclamo(mediciones = [], exp = {}) {
  const ft = mediciones.find(m => m.ft); const desde = ft?.n || trabajosExpediente(exp, mediciones)?.desde; if (!desde) return null;
  const luego = mediciones.filter(m => m.n > desde && m.inst); const rem = [...luego].reverse().find(m => m.resultado?.tension) || luego[0];
  if (!rem) return null;
  const t = rem.resultado?.tension; const sirve = !!t?.estado && !/^ERROR/.test(t.estado);
  return {
    codigo: rem.codigo, fecha: rem.inst.fechaInstalacion || '', febNoPer: typeof t?.febNoPer === 'number' ? Math.round(t.febNoPer * 10000) / 100 : null,
    dt: sirve ? t.estado !== FT : null, valida: sirve, ...(rem.inst.id ? { instId: rem.inst.id } : {}), ...(ft ? {} : { desdeDT: true }),
  };
}

// ── Antes y después (tabla elegida por el equipo) ──
// antes / despues: analizarPunto (js/domain/estudio-bt.js) del usuario en la medición inicial y en la remedición, sin los
// registros inválidos. Solo los datos: no dice por qué mejoró. null si falta alguno de los dos TXT.
const usuarioInicial = ctx => (ctx.puntos || []).find(x => x.rol === 'usuario' && x.analisis?.resumen) || null;
const dec1 = v => (v === null || v === undefined ? '—' : Number(v).toFixed(1));
export function antesDespues(ctx, rem) {
  const a = usuarioInicial(ctx)?.analisis; const b = rem?.analisis;
  if (!a?.resumen || !b?.resumen) return null;
  const fases = a.fases.filter(f => b.fases.includes(f)); if (!fases.length) return null;
  const periodo = l => { const m = String(l?.inicio || '').slice(0, 5); const n = String(l?.fin || '').slice(0, 10); return m && n ? `${m} al ${n}` : ''; };
  const cada = (x, g, k, u) => fases.map(f => `${dec1(x[g]?.[f]?.[k])} ${u}`).join(', ');
  const signo = v => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;
  const cambio = (g, k, u) => (fases.every(f => typeof a[g]?.[f]?.[k] === 'number' && typeof b[g]?.[f]?.[k] === 'number') ? fases.map(f => `${signo(b[g][f][k] - a[g][f][k])} ${u}`).join(', ') : '');
  const feb = x => x.resumen.febNoPer * 100; const ft = x => x.resumen.febNoPer > 0.05; const estado = x => (x.resumen.validos === 0 ? 'SIN REGISTROS VÁLIDOS' : ft(x) ? FT : 'DENTRO DE TOLERANCIA');
  const dif = feb(b) - feb(a); const conI = fases.some(f => a.I?.[f]?.prom || b.I?.[f]?.prom);
  const lista = fases.length > 1 ? ` (${fases.map(f => `fase ${f}`).join(', ')})` : '';
  return {
    ftAntes: ft(a), ftDespues: ft(b),
    filas: [
      { l: 'Periodo', a: periodo(a.lectura), b: periodo(b.lectura), c: '' },
      { l: 'FEBNOPER', a: `${feb(a).toFixed(2)}%`, b: `${feb(b).toFixed(2)}%`, c: `${dif < 0 ? '−' : '+'}${Math.abs(dif).toFixed(2)} puntos`, clave: true },
      { l: 'Registros fuera de banda', a: `${a.resumen.ft} de ${a.resumen.validos}`, b: `${b.resumen.ft} de ${b.resumen.validos}`, c: '' },
      { l: `Tensión mínima${lista}`, a: cada(a, 'U', 'min', 'V'), b: cada(b, 'U', 'min', 'V'), c: cambio('U', 'min', 'V') },
      { l: 'Tensión promedio', a: cada(a, 'U', 'prom', 'V'), b: cada(b, 'U', 'prom', 'V'), c: cambio('U', 'prom', 'V') },
      { l: 'Tensión máxima', a: cada(a, 'U', 'max', 'V'), b: cada(b, 'U', 'max', 'V'), c: cambio('U', 'max', 'V') },
      ...(conI ? [{ l: 'Corriente promedio', a: cada(a, 'I', 'prom', 'A'), b: cada(b, 'I', 'prom', 'A'), c: cambio('I', 'prom', 'A') }] : []),
      { l: 'Estado', a: estado(a), b: estado(b), c: '', clave: true },
    ],
  };
}
