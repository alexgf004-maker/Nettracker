// Lo que se calcula varias veces mientras se dibuja una pantalla. Inicio pedía la misma lista de casos cuatro o cinco veces en
// cada dibujo, y en una compu lenta eso era la mitad de la espera. La memoria dura solo ese dibujo: al siguiente se calcula de
// nuevo, así que nunca muestra algo viejo aunque los datos se hayan cambiado sin reemplazar la lista.
let memoria = null;
export const enMemoria = () => !!memoria;
export function conMemoria(fn) {
  if (memoria) return fn();
  memoria = new Map(); try { return fn(); } finally { memoria = null; }
}
// Los mismos argumentos (los mismos objetos, no copias) dan el mismo resultado. Una lista se entrega copiada: quien la ordena o le
// agrega algo no cambia la de los demás
export const recordada = fn => (...args) => {
  if (!memoria) return fn(...args);
  if (!memoria.has(fn)) memoria.set(fn, []); const hechas = memoria.get(fn);
  let h = hechas.find(x => x.args.length === args.length && x.args.every((a, i) => a === args[i]));
  if (!h) { h = { args, r: fn(...args) }; hechas.push(h); }
  return Array.isArray(h.r) ? h.r.slice() : h.r;
};
