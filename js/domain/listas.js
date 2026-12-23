// Listas que varias personas alargan a la vez (notas, descargas, movimientos, fichas…). Se guardan como arreglo: si cada
// quien escribe el arreglo completo con lo suyo al final, el último borra lo que agregó el otro. `agregarA` marca lo que
// se agregó y update (js/firebase.js) lo suma con una transacción a lo que haya en la base en ese momento.
export const AGREGADO = Symbol('agregado');
export function agregarA(lista, ...nuevos) {
  const l = [...(lista || []), ...nuevos]; l[AGREGADO] = nuevos;
  return l;
}
