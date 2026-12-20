// Fotografías del memo CPT I (opción B elegida por el equipo entre tres maquetas: "ficha por punto"). Funciones puras.
// Las fotos se agrupan en secciones (p. ej. "Transformador DS104107", "Punto P13"); cada sección lleva un dato a la
// derecha, un resumen corto y una leyenda para los números que se marcan sobre las fotos. En el Word cada sección sale
// en fichas de tres fotos (una grande a la izquierda y dos chicas a la derecha) o en la forma que se elija
// (FORMAS_FOTOS), con su pie "Foto N. …".
// Datos (en el estudio): fotos = { secciones: { sid: { titulo, dato, resumen, orden, forma, leyenda: { n: texto } } },
//   items: { fid: { seccion, orden, pie, fecha, w, h, marcas: { mid: { n, x, y } } } } } (x, y de 0 a 1 sobre la foto).
// La imagen va aparte (fotosEstudio/…/{fid} = { src }) para no cargar la base con el estudio.

export const POR_FICHA = 3;

// Formas de acomodar las fotos de una sección (el equipo elige por sección; pedido: "que me dé a elegir")
// cols: fotos por fila; cm / alto: tamaño máximo de cada foto en el Word. La foto que sobra al final queda del mismo
// tamaño, a la izquierda (decisión del equipo).
export const FORMAS_FOTOS = {
  grande2: { nombre: '1 grande + 2 chicas' },
  una: { nombre: 'Una sola', cols: 1, cm: 18.5, alto: 9.6 },
  dos: { nombre: 'Dos a la mitad', cols: 2, cm: 9.2, alto: 6.6 },
  cuatro: { nombre: 'Cuatro chicas', cols: 2, cm: 9.2, alto: 4.8 },
  tres: { nombre: 'Tres en fila', cols: 3, cm: 6.1, alto: 4.3 },
};
export const formaSeccion = s => (FORMAS_FOTOS[s?.forma] ? s.forma : 'grande2');

// Filas de una sección con forma de cuadrícula
export function filasFotos(fotos, cols) {
  const out = [];
  for (let i = 0; i < fotos.length; i += cols) out.push(fotos.slice(i, i + cols));
  return out;
}

const orden = (a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0);

// Anexos del memo que van con el diseño de las fotos (pedido del equipo: "los anexos deberían ir en las fotos"; antes eran
// recuadros para pegar a mano). Cada uno es una sección con anexo = clave; en el Word van primero, sin "Foto N.".
export const ANEXOS_FOTO = [
  { clave: 'ubicacion', titulo: 'Ubicación aproximada' },
  { clave: 'referencia', titulo: 'Referencia eléctrica' },
  { clave: 'igea', titulo: 'Plano de ubicación IGEA' },
];
const posAnexo = s => { const i = ANEXOS_FOTO.findIndex(a => a.clave === s.anexo); return i < 0 ? ANEXOS_FOTO.length : i; };

// Secciones en orden con sus fotos en orden (las fotos de una sección que ya no existe no salen); los anexos primero
export function seccionesFotos(fotos = {}) {
  const secs = Object.entries(fotos.secciones || {}).map(([sid, s]) => ({ sid, ...s, leyenda: s.leyenda || {} })).sort((a, b) => posAnexo(a) - posAnexo(b) || orden(a, b));
  const items = Object.entries(fotos.items || {}).map(([fid, f]) => ({ fid, ...f, marcas: Object.entries(f.marcas || {}).map(([mid, m]) => ({ mid, ...m })) }));
  return secs.map(s => ({ ...s, fotos: items.filter(f => f.seccion === s.sid).sort(orden) }));
}

// Número de la foto en todo el anexo (Foto 1, Foto 2…), en el orden de las secciones (las de los anexos no se numeran)
export function numerarFotos(secciones) {
  let n = 0;
  return secciones.map(s => ({ ...s, fotos: s.fotos.map(f => ({ ...f, numero: s.anexo ? null : ++n })) }));
}

// Fichas de una sección: grupos de tres (la primera de cada grupo es la grande)
export function fichas(fotos) {
  const out = [];
  for (let i = 0; i < fotos.length; i += POR_FICHA) out.push({ grande: fotos[i], chicas: fotos.slice(i + 1, i + POR_FICHA) });
  return out;
}

// Siguiente número para marcar en una sección (los números se comparten entre las fotos de la sección)
export function siguienteMarca(seccion) {
  const usados = seccion.fotos.flatMap(f => f.marcas.map(m => Number(m.n) || 0));
  return (usados.length ? Math.max(...usados) : 0) + 1;
}

// Leyenda de la sección: los números marcados en sus fotos, con su texto (sin texto: "[completar]")
export function leyendaSeccion(seccion) {
  const nums = [...new Set(seccion.fotos.flatMap(f => f.marcas.map(m => Number(m.n))))].filter(Boolean).sort((a, b) => a - b);
  return nums.map(n => ({ n, texto: String(seccion.leyenda?.[n] ?? '').trim() || '[completar]' }));
}

// Fecha de la foto para la etiqueta: dd/mm/aaaa
export const fechaFoto = iso => (/^\d{4}-\d{2}-\d{2}/.test(String(iso || '')) ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');

// Bloque del anexo para el memo (lo arma docx-memo.js); null si no hay fotos. anexo: la clave de un anexo (solo esa
// sección), o sin anexo las secciones de fotos que no son anexos
export function bloqueFotos(fotos, { anexo = null } = {}) {
  const secciones = numerarFotos(seccionesFotos(fotos)).filter(s => s.fotos.length && (anexo ? s.anexo === anexo : !s.anexo));
  return secciones.length ? { t: 'fotos', secciones: secciones.map(s => {
    const forma = formaSeccion(s); const f = FORMAS_FOTOS[forma];
    return { ...s, forma, fichas: forma === 'grande2' ? fichas(s.fotos) : [], filas: f.cols ? filasFotos(s.fotos, f.cols) : [], leyendaLista: leyendaSeccion(s) };
  }) } : null;
}
