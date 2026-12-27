// Aplica un cambio (el mismo que se manda a la base) sobre los datos guardados en el teléfono, para que lo que se anota
// sin señal se vea de una vez y siga ahí al volver a abrir la app. No modifica lo que recibe: devuelve una copia.
// op: set | push | update | remove | agregar; ruta: relativa a los datos ('' = todos), con '/' entre claves
const partes = r => String(r || '').split('/').filter(Boolean);
const vacio = v => v === null || v === undefined || (typeof v === 'object' && !Object.keys(v).length);
const comoLista = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter(x => x !== null && x !== undefined);
// Como la base: sin null adentro y lo que queda vacío desaparece
function limpio(v) {
  if (vacio(v)) return undefined; if (typeof v !== 'object') return v;
  if (Array.isArray(v)) { const l = v.map(x => limpio(x) ?? null); return l.some(x => x !== null) ? l : undefined; }
  const o = {}; for (const [k, x] of Object.entries(v)) { const y = limpio(x); if (y !== undefined) o[k] = y; }
  return vacio(o) ? undefined : o;
}
function poner(v, ks, fn) {
  if (!ks.length) return limpio(fn(v));
  const [k, ...resto] = ks; const o = Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : v && typeof v === 'object' ? { ...v } : {};
  const y = poner(o[k], resto, fn); if (y === undefined) delete o[k]; else o[k] = y;
  if (vacio(o)) return undefined;
  // Una lista sigue siendo lista si sus claves siguen siendo 0, 1, 2…
  return Array.isArray(v) && Object.keys(o).every((c, i) => c === String(i)) ? Object.values(o) : o;
}
export function aplicarCambio(datos, { op, ruta = '', valor }) {
  const ks = partes(ruta);
  if (op === 'remove') return poner(datos, ks, () => null);
  if (op === 'update') return Object.entries(valor || {}).reduce((d, [k, v]) => poner(d, [...ks, ...partes(k)], () => v), datos);
  if (op === 'agregar') return poner(datos, ks, v => { // al volver a mandar lo que quedó pendiente puede que ya esté puesto
    const l = comoLista(v); const ya = new Set(l.map(x => JSON.stringify(x))); return [...l, ...valor.filter(x => !ya.has(JSON.stringify(x)))];
  });
  return poner(datos, ks, () => valor);
}
// El cambio visto desde un nodo: lo que hay que aplicarle, o null si es de otro lado
export function cambioPara(nodo, { op, ruta, valor }) {
  if (ruta === nodo) return { op, ruta: '', valor }; if (ruta.startsWith(nodo + '/')) return { op, ruta: ruta.slice(nodo.length + 1), valor };
  return null;
}
