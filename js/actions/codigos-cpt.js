// Códigos CPT I de los memos (CPT I-NNN-AAAA). El número sale de la base en un solo paso, así dos personas a la vez no
// quedan con el mismo: config/memoBT/ultimos/{año} = último que dio la app. Los que ya tiene algún caso (también los
// escritos a mano) se saltan. Un código puede ser de varios casos cuando es un solo memo.
import { db, ref, transformar } from '../firebase.js';
import { codigoCPTI, leerCodigoCPTI, siguienteCorrelativo } from '../domain/memo-bt.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { sinConexion } from './conexion.js';

// Códigos del año que ya tienen los casos de la app (memo y cierre): Map número → [{ ruta del estudio, caso }]
export function codigosUsados(anio) {
  const m = new Map();
  const ver = (ruta, caso, est) => ['memo', 'cierre'].forEach(k => {
    const c = leerCodigoCPTI(est?.[k]?.codigo); if (!c || c.anio !== Number(anio)) return;
    if (!m.has(c.n)) m.set(c.n, []);
    if (!m.get(c.n).some(x => x.ruta === ruta)) m.get(c.n).push({ ruta, caso });
  });
  Object.entries(state.campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, x]) => ver(`campanas/${clave}/casos/${id}/ft/estudio`, x.codigo || x.codigoEnte || id, x.ft?.estudio)));
  Object.entries(state.reclamos || {}).forEach(([id, x]) => ver(`reclamos/${id}/estudio`, x?.codigo || id, x?.estudio));
  return m;
}
// Otros casos que ya tienen ese código (ruta: la del estudio que pregunta)
export const casosConCodigo = (codigo, ruta = '') => { const c = leerCodigoCPTI(codigo); return c ? (codigosUsados(c.anio).get(c.n) || []).filter(x => x.ruta !== ruta).map(x => x.caso) : []; };

// "77", "077" o "CPT I-077-2026" escrito a mano → 77
const numeroEscrito = v => leerCodigoCPTI(v)?.n || (/^\s*\d{1,4}\s*$/.test(String(v ?? '')) ? Number(v) : 0);
// Código que se asignará al descargar: el escrito a mano o el siguiente del año de la fecha del memo
export function codigoPropuesto(doc = {}) {
  const anio = Number(String(doc.fecha || hoyLocal()).slice(0, 4));
  const n = numeroEscrito(doc.numero) || siguienteCorrelativo(state.configMemoBT?.ultimos, anio, codigosUsados(anio));
  return { n, anio, codigo: codigoCPTI(n, anio) };
}

// Escrito a mano queda siempre igual: "cpti-47-2026" y "CPT_I-0047-2026" → "CPT I-047-2026"
export const codigoParejo = v => { const c = leerCodigoCPTI(v); return c ? codigoCPTI(c.n, c.anio) : String(v ?? ''); };

// Toma el código para un documento del estudio (ruta). Devuelve null si no se pudo o si se canceló
const pidiendo = new Set(); // un doble toque no gasta dos números
export async function tomarCodigo(doc, ruta) {
  if (pidiendo.has(ruta)) return null;
  pidiendo.add(ruta); try { return await tomar(doc, ruta); } finally { pidiendo.delete(ruta); }
}
async function tomar({ fecha, numero }, ruta) {
  if (sinConexion()) { showToast('Sin conexión: el código se asigna con señal, para que no se repita', { error: true }); return null; }
  const anio = Number(String(fecha).slice(0, 4)); const ultimo = ref(db, `config/memoBT/ultimos/${anio}`);
  const n = numeroEscrito(numero); if (!n) return codigoCPTI(await transformar(ultimo, u => siguienteCorrelativo({ [anio]: u }, anio, codigosUsados(anio))), anio);
  const codigo = codigoCPTI(n, anio); const otros = casosConCodigo(codigo, ruta);
  if (otros.length && !confirm(`El ${codigo} ya es del caso ${otros.join(' y ')}. Acepta solo si es el mismo memo para esos casos; si no, cancela y escribe otro número.`)) return null;
  await transformar(ultimo, u => Math.max(Number(u) || 0, n));
  return codigo;
}
