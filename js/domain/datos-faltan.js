// Datos que faltan (propuesta B elegida por el equipo: por dato): los casos sin transformador, sin alimentador, con pasos
// ya hechos pero sin fecha y los ejecutados sin anotar qué se resolvió. Cuentan los mismos casos que el Historial de la
// red (los FT y los reclamos). Funciones puras.
import { daProblema } from './historial-red.js';
import { lineaCaso } from './linea-caso.js';

export const DATOS = { ds: 'Transformador', al: 'Alimentador', fechas: 'Fechas de pasos', res: 'Qué se resolvió' };
export const claveDato = c => `${c.clave}|${c.id}`;
const recientes = l => l.sort((a, b) => b.mes.localeCompare(a.mes) || a.codigo.localeCompare(b.codigo));

// casos: casosConocidos; ft: todosFT; tocados: { [dato]: { 'clave|id': true | [pasos] } } lo que se llenó en esta visita, que
// sigue en la lista para poder corregirlo. Cada fila: { ...caso, listo } y en fechas, pasos: [{ k, titulo, fecha }]
export function datosQueFaltan(casos, ft, hoy, tocados = {}) {
  // A los que se trajeron ya cerrados (antes) no se les piden datos: sirven para el historial con lo que tengan
  const P = casos.filter(c => daProblema(c) && !c.antes); const toco = (d, c) => tocados[d]?.[claveDato(c)];
  const filas = (d, falta) => recientes(P.filter(c => falta(c) || toco(d, c)).map(c => ({ ...c, listo: !falta(c) })));
  const de = new Map(casos.map(c => [claveDato(c), c]));
  const fechas = ft.map(x => {
    const c = de.get(`${x.tipo === 'reclamo' ? 'reclamo' : x.clave}|${x.id}`); if (!c || c.antes) return null; const l = lineaCaso(x, hoy); const ya = toco('fechas', c) || [];
    const faltan = new Set(l.sinRegistrar.map(p => p.k)); const pasos = l.etapas.flatMap(e => e.pasos).filter(p => faltan.has(p.k) || ya.includes(p.k)).map(p => ({ k: p.k, titulo: p.titulo, fecha: p.fecha || '' }));
    return pasos.length ? { ...c, inicio: x.inicio || '', pasos, listo: !faltan.size } : null;
  }).filter(Boolean);
  const r = { ds: filas('ds', c => !c.ds), al: filas('al', c => !c.alim), fechas: recientes(fechas), res: filas('res', c => c.ft && c.listo && !c.arreglo) };
  const faltan = Object.fromEntries(Object.entries(r).map(([d, l]) => [d, l.filter(c => !c.listo).length]));
  return { ...r, faltan, casos: new Set(Object.values(r).flatMap(l => l.filter(c => !c.listo).map(claveDato))).size };
}

// Lo que ya dicen otros casos: el DS del mismo usuario; el alimentador del mismo transformador o, si no, del mismo usuario
export function datoSugerido(d, c, casos) {
  const otros = recientes(casos.filter(x => claveDato(x) !== claveDato(c))); const con = (k, v) => c[k] && otros.find(x => x[k] === c[k] && x[v]);
  const x = d === 'ds' ? con('nc', 'ds') : con('ds', 'alim') || con('nc', 'alim');
  return x ? { valor: d === 'ds' ? x.ds : x.alim, de: x.codigo } : null;
}

// "900107", "ds 900107" → DS900107. Devuelve { valor } o { error }
export function leerDS(v) { const m = /^(?:DS)?[\s-]*(\d{4,7})$/i.exec(String(v || '').trim()); return m ? { valor: `DS${m[1]}` } : { error: 'Escribe el código del transformador, como DS900107' }; }
// "13", "al 13" → AL013. En MT el análisis necesita también la tensión: AL013-23000
export function leerAlim(v, mt = false) {
  const m = /^(?:AL)?[\s-]*(\d{1,4})(?:\s*-\s*(\d[\d.]*\s*(?:KV)?))?$/i.exec(String(v || '').trim()); if (!m) return { error: `Escribe el alimentador, como ${mt ? 'AL013-23000' : 'AL013'}` };
  if (mt && !/^\d{4,5}$/.test(m[2] || '')) return { error: 'En MT va también la tensión, como AL013-23000' };
  return { valor: `AL${m[1].replace(/^0+(?=\d)/, '').padStart(3, '0')}${m[2] ? `-${m[2].replace(/\s+/g, '').toUpperCase()}` : ''}` };
}
