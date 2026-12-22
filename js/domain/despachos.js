// Despachos a Campos y Servicios (pantalla Despachos, "lista por estado"): cómo se llama cada uno, cuánto lleva y en qué
// grupo va. Funciones puras: reciben los despachos, sus instalaciones y las campañas.
import { MESES, normalizarCodigo, periodoCampana, tipoDeRegistro } from './trabajo.js';

// Equipo de un despacho: en campo (o por instalar), retirado sin descargar, o listo
export const estadoEnDespacho = r => (!r.retirado ? 'campo' : r.descargaPendiente ? 'descargar' : 'listo');
export function resumenDespacho(insts) {
  const n = { campo: 0, descargar: 0, listo: 0 };
  insts.forEach(r => { n[estadoEnDespacho(r)]++; });
  return n;
}

// Código de caso → campaña y Fecha. Se arma una vez por cada versión de las campañas (la lista se redibuja seguido)
const indices = new WeakMap();
function indiceCampanas(campanas) {
  if (!campanas) return new Map();
  if (indices.has(campanas)) return indices.get(campanas);
  const m = new Map();
  Object.values(campanas).forEach(g => Object.values(g?.casos || {}).forEach(c => [c.codigo, c.codigoEnte].filter(Boolean).forEach(x => {
    const k = normalizarCodigo(x); if (!m.has(k)) m.set(k, { mes: g.mes, anio: g.anio, n: Number(c.programa?.fecha) || null });
  })));
  indices.set(campanas, m);
  return m;
}

const juntar = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] || '');
// "Octubre, 1.ª Fecha", "Campaña de octubre", "Reclamos", "Remediciones"… según los casos de sus instalaciones
export function nombreDespacho(insts, campanas, hoy) {
  if (!insts.length) return 'Despacho';
  if (insts.every(r => /^(CR|DA|DF|RE)[2-9]/.test(normalizarCodigo(r.caso)))) return 'Remediciones';
  const tipos = new Set(insts.map(tipoDeRegistro));
  if (tipos.size > 1) return 'Varios casos';
  if (tipos.has('reclamo')) return 'Reclamos';
  if (tipos.has('requerimiento')) return 'Requerimientos';
  const idx = indiceCampanas(campanas);
  const casos = insts.map(r => idx.get(normalizarCodigo(r.caso)) || periodoCampana(r.caso)).filter(Boolean);
  const meses = juntar([...new Set(casos.map(c => `${MESES[c.mes - 1]}${String(c.anio) === hoy.slice(0, 4) ? '' : ` ${c.anio}`}`))]);
  if (!meses) return 'Campaña';
  const fechas = [...new Set(casos.map(c => c.n).filter(Boolean))].sort((a, b) => a - b);
  return fechas.length ? `${meses}, ${juntar(fechas.map(n => `${n}.ª`))} Fecha` : `Campaña de ${meses.toLowerCase()}`;
}

// Los que salieron de CPT MT o CPT BT siguen el filtro de área; los de otra área se ven siempre
export const delAreaDespacho = (c, area) => !area || !['CPT MT', 'CPT BT'].includes(c.areaOrigen) || c.areaOrigen === area;

// despachos: del más reciente al más antiguo. area: 'CPT MT' | 'CPT BT' | null (ambas).
// Los de antes, sin la lista de sus instalaciones, van aparte: hay que abrirlos para leer sus equipos del memo
export function agruparDespachos(despachos, registros, { campanas = null, hoy, area = null, busqueda = '' } = {}) {
  const porId = new Map(registros.map(r => [r.id, r])); const q = busqueda.trim().toLowerCase();
  const lista = despachos.filter(c => delAreaDespacho(c, area)).map(c => {
    const antiguo = !c.instalacionIds?.length;
    const insts = antiguo ? [] : c.instalacionIds.map(id => porId.get(id)).filter(Boolean);
    const n = resumenDespacho(insts);
    return { c, insts, n, nombre: antiguo ? 'Despacho' : nombreDespacho(insts, campanas, hoy), grupo: antiguo ? 'antes' : n.campo ? 'campo' : n.descargar ? 'descargar' : 'terminado' };
  });
  const total = { campo: 0, descargar: 0, listo: 0 };
  lista.forEach(d => Object.keys(total).forEach(k => { total[k] += d.n[k]; }));
  const vistos = lista.filter(d => !q || [d.nombre, d.c.areaOrigen, ...d.insts.flatMap(r => [r.caso, r.serie, r.lugar])].some(x => String(x || '').toLowerCase().includes(q)));
  return { total, grupos: ['campo', 'descargar', 'terminado', 'antes'].map(k => ({ k, items: vistos.filter(d => d.grupo === k) })).filter(g => g.items.length) };
}

// Por qué no se puede deshacer un despacho ('' = sí se puede)
export function motivoNoDeshacer(c, insts) {
  if (!c.instalacionIds?.length) return 'No se puede deshacer: es de antes y no guarda sus instalaciones';
  return insts.some(r => r.retirado || r.analisisReclamo || r.analisisParcial || r.descargas?.length) ? 'No se puede deshacer: ya tiene equipos retirados, con descargas o con análisis' : '';
}

// "12 candados, 40 sellos" para la lista de memos de accesorios (los de antes guardaban nombre y cantidad)
const CORTOS = { 'candados con llave': 'candados', 'sellos de seguridad': 'sellos' };
export function textoAccesorios(items) {
  return (items || []).map(i => { const t = String(i.label || i.nombre || 'accesorios').toLowerCase(); const n = Number(i.qty ?? i.cantidad) || 0; const c = CORTOS[t] || t; return `${n} ${n === 1 ? c.replace(/s$/, '') : c}`; }).join(', ');
}
