// Las remediciones de un caso de campaña (CR2, CR3…), pedido del equipo: se guardan todas. La última va en ft/remedicion, como
// siempre: es la que decide si se normalizó y la que usan el correo de cierre, el estudio y los reportes. Las anteriores
// quedan en ft/remediciones/{codigo} con su análisis y su respuesta, y su TXT en archivosRemedicion/…/otras/{codigo}.
import { codigoDeArchivo } from './archivos-recibidos.js';
import { ftDeRemedicion } from './ft.js';
import { normalizarCodigo } from './trabajo.js';

export const esRemedicionDe = (codigo, caso) => !!ftDeRemedicion(codigo, [{ codigo: caso }]);
export const numeroRemedicion = codigo => Number(/^\D+(\d)/.exec(codigo || '')?.[1]) || 0;

// Un código que se entiende y no es de una remedición de este caso (suyos: sus códigos): dice de quién es; '' si es suyo o si no
// es un código (usuario.txt). Una remedición ajena da el caso por remedido y se salta la RI y la ejecución
export function deOtroCaso(codigo, ...suyos) {
  const c = normalizarCodigo(codigo); if (!/^(CR|DA|DF|RE)\d[1-9OND]20\d{2}\d+$/.test(c) || suyos.some(s => s && esRemedicionDe(c, normalizarCodigo(s)))) return '';
  return numeroRemedicion(c) === 1 ? `${c} es una medición inicial` : `${c} es la remedición de ${c.replace(/^(\D+)\d/, (_, t) => `${t}1`)}`;
}

// Código de la que está en ft/remedicion con su análisis ('' si no hay). Manda el nombre del TXT; si no lo dice, el escrito
export function codigoUltima(caso, ft) {
  const rem = ft?.remedicion; if (!rem?.analisis) return '';
  return [codigoDeArchivo(rem.analisis.archivo), codigoDeArchivo(rem.codigo)].find(c => esRemedicionDe(c, caso)) || codigoDeArchivo(rem.codigo || rem.analisis.archivo);
}

// Todas las que tienen su análisis, de la primera a la última: [{ codigo, ultima, fecha, analisis, normalizado }]
export function remedicionesCaso(caso, ft) {
  const otras = Object.entries(ft?.remediciones || {}).map(([codigo, r]) => ({ ...r, codigo, ultima: false })).sort((a, b) => numeroRemedicion(a.codigo) - numeroRemedicion(b.codigo));
  const c = codigoUltima(caso, ft); return c ? [...otras, { ...ft.remedicion, codigo: c, ultima: true }] : otras;
}
// El número que sigue: una más que la mayor guardada
export function codigoQueSigue(caso, ft) {
  const n = Math.max(numeroRemedicion(caso), ...remedicionesCaso(caso, ft).map(r => numeroRemedicion(r.codigo))) + 1; return n > 9 ? '' : caso.replace(/^(\D+)\d/, `$1${n}`);
}

const deRem = r => Object.fromEntries(['fecha', 'analisis', 'normalizado', 'registradoPor'].filter(k => r[k] !== undefined && r[k] !== null).map(k => [k, r[k]]));
// Dónde queda una remedición recién analizada. nueva: { codigo, fecha, analisis }. Devuelve { ultima, pasa, cambios }:
// ultima: si es la que va en ft/remedicion (si no, a las anteriores); pasa: código de la que estaba ahí y pasa a las
// anteriores; cambios: rutas dentro de ft → valor. Un caso cerrado sigue cerrado; si se había dicho que no se normalizó, eso
// era de la anterior y para la nueva se vuelve a preguntar
export function ponerRemedicion(caso, ft, nueva) {
  const rem = ft?.remedicion || {}; const hay = codigoUltima(caso, ft); const { codigo, fecha, analisis } = nueva;
  if (hay && numeroRemedicion(codigo) < numeroRemedicion(hay)) return { ultima: false, pasa: '', cambios: { [`remediciones/${codigo}`]: { ...deRem(ft.remediciones?.[codigo] || {}), ...(fecha ? { fecha } : {}), analisis } } };
  const otra = !!hay && hay !== codigo; const misma = !otra && (!rem.codigo || codigoDeArchivo(rem.codigo) === codigo);
  const cambios = { 'remedicion/analisis': analisis, 'remedicion/codigo': codigo };
  if (fecha && !(misma && rem.fecha)) cambios['remedicion/fecha'] = fecha;
  if (otra) {
    cambios[`remediciones/${hay}`] = deRem(rem);
    if (rem.normalizado === false) Object.assign(cambios, { 'remedicion/normalizado': null, 'remedicion/registradoPor': null });
  }
  if (ft?.remediciones?.[codigo]) cambios[`remediciones/${codigo}`] = null;
  return { ultima: true, pasa: otra ? hay : '', cambios };
}

// Quitar una que se subió por error. Si era la última, la anterior vuelve a su lugar. Devuelve { vuelve, cambios } o null.
// Un caso cerrado sigue cerrado, salvo que fuera la única: ahí se va también si se normalizó (sola) y el caso sigue donde iba
export function sacarRemedicion(caso, ft, codigo) {
  const todas = remedicionesCaso(caso, ft); if (todas.length < 2 && ft?.remedicion) return { vuelve: '', sola: true, cambios: { remedicion: null } };
  const r = todas.find(x => x.codigo === codigo); if (!r || todas.length < 2) return null;
  if (!r.ultima) return { vuelve: '', cambios: { [`remediciones/${codigo}`]: null } };
  const v = todas[todas.length - 2]; const cerrado = ft.remedicion.normalizado === true;
  return { vuelve: v.codigo, cambios: { remedicion: { ...deRem(v), codigo: v.codigo, ...(cerrado ? { normalizado: true, registradoPor: ft.remedicion.registradoPor || '' } : {}) }, [`remediciones/${v.codigo}`]: null } };
}
