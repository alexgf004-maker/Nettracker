// El dibujo de Dibujar que lleva el memo de un caso (est.dibujo = { id, plano, bdi }): el plano para el memo y la tabla
// BDI salen de ahí, en lugar de pegarlos a mano. Funciones puras.
import { distanciaFuente, esTrafo, revisarPlano, tolDibujo } from './alimentacion.js';
import { hojaMemo } from './plano-memo.js';
import { accionDe, elementosActuales, filasBDI } from './propuesta.js';
import { conWP } from './red.js';

const plano = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Dibujos guardados del equipo, el más reciente primero; los del caso (su código, NC o reclamo en el nombre o la referencia) van antes
export function dibujosParaCaso(dibujos = {}, caso = {}) {
  const claves = [caso.codigo, caso.id, caso.nc].map(plano).filter(k => k.length >= 5);
  return Object.entries(dibujos || {}).map(([id, x]) => { const t = plano(`${x.referencia || ''} ${x.nombre || ''}`); return { id, ...x, delCaso: claves.some(k => t.includes(k)) }; })
    .sort((a, b) => b.delCaso - a.delCaso || String(b.editado?.fecha || b.creado?.fecha || '').localeCompare(String(a.editado?.fecha || a.creado?.fecha || '')));
}

// El dibujo como está en la base ({ fondo, datos }) listo para el memo. Sin red dibujada: { vacio: true }
export function prepararDibujo(g, { codigo = '', nombre = '' } = {}) {
  const datos = g?.datos ? conWP(JSON.parse(g.datos)) : {};
  const d = { elementos: datos.elementos || [], escala: datos.escala || null, fondoOpacidad: datos.fondoOpacidad || 1, fondo: g?.fondo || null, lamina: { ...(datos.lamina || {}) } };
  if (!d.elementos.some(e => e.tipo === 'polilinea' && e.puntos?.length > 1)) return { vacio: true, nombre };
  // El encabezado de la hoja lleva el código del caso; si el dibujo dice otro, se avisa (puede ser el plano de otro caso)
  const dice = String(d.lamina.proyecto || '').trim(); const otro = dice && plano(codigo) && !plano(dice).includes(plano(codigo)) ? dice : '';
  if (!dice) d.lamina.proyecto = codigo;
  const { filas } = filasBDI(d);
  const dist = distanciaFuente(elementosActuales(d.elementos), d.escala, tolDibujo(d));
  const suyo = dist?.trafo || (t => (t.length === 1 ? t[0] : null))(d.elementos.filter(e => esTrafo(e) && e.simbolo !== 'trafo_nuevo'));
  return { nombre, otro, bajadas: suyo?.bajadasCal ? { bajadasCal: suyo.bajadasCal, bajadasMat: suyo.bajadasMat || '', trafos: suyo.trafos || [], referencia: suyo.referencia || '' } : null, hoja: hojaMemo(d), filas, distancia: dist ? Math.round(dist.metros) : null, trafo: String(dist?.trafo?.referencia || '').trim(), avisos: revisarPlano(d, { accionDe }).filter(a => a.nivel === 'mal'), faltan: filas.filter(f => f.falta).length };
}

export const llevaPlano = (est, x) => !!x?.hoja && est?.dibujo?.plano !== false;
export const llevaBdi = (est, x) => !!x?.filas?.length && est?.dibujo?.bdi !== false;

// Lo que hay que revisar del dibujo antes de mandar el memo
export function revisarDibujo({ est = {}, dibujo: x, caso = {} }) {
  if (!est.dibujo?.id || !x || x.cargando) return [];
  if (x.falta) return ['El dibujo del caso ya no está guardado: elige otro o el memo sale con el recuadro para pegar el plano.'];
  if (x.error) return ['No se pudo leer el dibujo del caso: revisa la conexión.'];
  if (x.vacio) return [`El dibujo "${x.nombre}" no tiene red: dibuja los tramos o el memo sale con el recuadro para pegar el plano.`];
  const A = [];
  if (x.otro && llevaPlano(est, x)) A.push(`El plano dice ${x.otro} y el caso es ${caso.codigo}: revisa que sea el dibujo de este caso.`);
  const num = s => (String(s || '').match(/\d{4,}/) || [''])[0]; const suyo = est.trafoVerificado || est.trafoCaso; // DS o CT y su número
  if (num(x.trafo) && num(suyo) && num(x.trafo) !== num(suyo)) A.push(`En el dibujo al usuario lo alimenta ${x.trafo} y en el estudio ${suyo}: revisa cuál es.`);
  if (x.avisos.length) A.push(`El dibujo tiene ${x.avisos.length === 1 ? '1 cosa' : `${x.avisos.length} cosas`} por corregir: ${x.avisos[0].texto}.`);
  if (x.faltan && llevaBdi(est, x)) A.push(`La BDI tiene ${x.faltan === 1 ? '1 fila' : `${x.faltan} filas`} sin cantidad: faltan metros en el dibujo.`);
  return A;
}

// Los bloques del anexo "Referencia eléctrica". La imagen (b.svg) la pone la app al descargar
export function bloquesDibujo(est, x) {
  const B = []; const h = texto => B.push({ t: 'h', nivel: 2, texto });
  if (llevaPlano(est, x)) B.push({ t: 'seccion', horizontal: true }, { t: 'imagen', plano: true, svg: x.hoja.svg, ancho: x.hoja.w, alto: x.hoja.h, cm: Math.min(25.3, (16.6 * x.hoja.w) / x.hoja.h), antes: 100, despues: 0 }, { t: 'seccion', horizontal: false });
  if (llevaBdi(est, x)) { h('BDI'); B.push({ t: 'bdi', filas: x.filas }); }
  return B;
}
