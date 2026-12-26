// Códigos CPT I de los memos (CPT I-NNN-AAAA). El número sale de la base en un solo paso, así dos personas a la vez no
// quedan con el mismo: config/memoBT/ultimos/{año} = último que dio la app. Los que ya tiene algún caso (también los
// escritos a mano) se saltan. Un código puede ser de varios casos cuando es un solo memo. Lo que se toma queda anotado en
// el libro (config/memoBT/codigos, domain/codigos-cpt.js; la pantalla y sus acciones en libro-codigos.js).
import { db, ref, transformar, update } from '../firebase.js';
import { claveDeCaso, claveNumero, juntar, quienEs } from '../domain/codigos-cpt.js';
import { codigoCPTI, leerCodigoCPTI, siguienteCorrelativo } from '../domain/memo-bt.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { sinConexion } from './conexion.js';

export const SIN_SENAL = 'Sin conexión: el código se asigna con señal, para que no se repita';
export const registroCodigos = () => state.configMemoBT?.codigos || {};
// Códigos del año que ya se usaron: Map número → [{ ruta del estudio, caso }] (memo y cierre de los casos de la app). Los
// que solo están en el libro (anulados, sin caso o de casos que no están en la app) van con la lista vacía
export function codigosUsados(anio) {
  const m = new Map();
  const ver = (ruta, caso, est) => ['memo', 'cierre'].forEach(k => {
    const c = leerCodigoCPTI(est?.[k]?.codigo); if (!c || c.anio !== Number(anio)) return;
    if (!m.has(c.n)) m.set(c.n, []);
    if (!m.get(c.n).some(x => x.ruta === ruta)) m.get(c.n).push({ ruta, caso });
  });
  Object.entries(state.campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, x]) => ver(`campanas/${clave}/casos/${id}/ft/estudio`, x.codigo || x.codigoEnte || id, x.ft?.estudio)));
  Object.entries(state.reclamos || {}).forEach(([id, x]) => ver(`reclamos/${id}/estudio`, x?.codigo || id, x?.estudio));
  Object.keys(registroCodigos()[anio] || {}).forEach(k => { const n = Number(k.slice(1)); if (n && !m.has(n)) m.set(n, []); });
  return m;
}
// Otros casos que ya tienen ese código (ruta: la del estudio que pregunta)
export const casosConCodigo = (codigo, ruta = '') => { const c = leerCodigoCPTI(codigo); return c ? (codigosUsados(c.anio).get(c.n) || []).filter(x => x.ruta !== ruta).map(x => x.caso) : []; };

// Por qué ese código no está libre: null o { texto, mismo: true si puede ser el mismo memo para otro caso }
export function usoDelCodigo(codigo, ruta = '') {
  const c = leerCodigoCPTI(codigo); if (!c) return null;
  const casos = casosConCodigo(codigo, ruta); if (casos.length) return { mismo: true, texto: `ya es del caso ${juntar(casos)}` };
  const r = registroCodigos()[c.anio]?.[claveNumero(c.n)]; if (!r || codigosUsados(c.anio).get(c.n)?.length) return null;
  if (r.anulado) return { texto: 'está anulado en el libro de códigos' };
  if (r.que === 'otro') return { texto: `ya es de un memo sin caso${r.asunto ? `, ${r.asunto}` : ''}` };
  const fuera = Object.keys(r.fuera || {}); return fuera.length ? { mismo: true, texto: `ya es del caso ${juntar(fuera)}, que no está en la app` } : null;
}

// "77", "077" o "CPT I-077-2026" escrito a mano → 77
export const numeroEscrito = v => leerCodigoCPTI(v)?.n || (/^\s*\d{1,4}\s*$/.test(String(v ?? '')) ? Number(v) : 0);
// Código que se asignará al descargar: el escrito a mano o el siguiente del año de la fecha del memo
export function codigoPropuesto(doc = {}) {
  const anio = Number(String(doc.fecha || hoyLocal()).slice(0, 4));
  const n = numeroEscrito(doc.numero) || siguienteCorrelativo(state.configMemoBT?.ultimos, anio, codigosUsados(anio));
  return { n, anio, codigo: codigoCPTI(n, anio) };
}

// Escrito a mano queda siempre igual: "cpti-47-2026" y "CPT_I-0047-2026" → "CPT I-047-2026"
export const codigoParejo = v => { const c = leerCodigoCPTI(v); return c ? codigoCPTI(c.n, c.anio) : String(v ?? ''); };

// Toma el código para un documento del estudio (ruta; que: 'memo' o 'cierre') y lo anota en el libro. Devuelve null si no
// se pudo o si se canceló
const pidiendo = new Set(); // un doble toque no gasta dos números
export async function tomarCodigo(doc, ruta, que = 'memo') {
  if (pidiendo.has(ruta)) return null;
  pidiendo.add(ruta);
  try { const codigo = await tomar(doc, ruta); if (codigo) anotar(codigo, ruta, que); return codigo; } finally { pidiendo.delete(ruta); }
}
async function tomar({ fecha, numero }, ruta) {
  if (sinConexion()) { showToast(SIN_SENAL, { error: true }); return null; }
  const anio = Number(String(fecha).slice(0, 4)); const ultimo = ref(db, `config/memoBT/ultimos/${anio}`);
  const n = numeroEscrito(numero); if (!n) return codigoCPTI(await transformar(ultimo, u => siguienteCorrelativo({ [anio]: u }, anio, codigosUsados(anio))), anio);
  const codigo = codigoCPTI(n, anio); const uso = usoDelCodigo(codigo, ruta);
  if (uso && !confirm(`El ${codigo} ${uso.texto}. ${uso.mismo ? 'Acepta solo si es el mismo memo para esos casos; si no, cancela y escribe otro número.' : '¿Usarlo de todos modos?'}`)) return null;
  await transformar(ultimo, u => Math.max(Number(u) || 0, n));
  return codigo;
}
function anotar(codigo, ruta, que) {
  const { n, anio } = leerCodigoCPTI(codigo); const [raiz, a, , b] = ruta.split('/'); const reclamo = raiz === 'reclamos';
  const caso = reclamo ? state.reclamos?.[a] : state.campanas?.[a]?.casos?.[b]; const key = reclamo ? claveDeCaso('reclamo', a) : claveDeCaso(a, b); const ya = registroCodigos()[anio]?.[claveNumero(n)];
  update(ref(db, `config/memoBT/codigos/${anio}/${claveNumero(n)}`), { que: ya?.casos?.[key] ? ya.que : que, [`casos/${key}`]: quienEs({ codigo: caso?.codigo || caso?.codigoEnte || (reclamo ? a : b), nombre: caso?.nombre }), anulado: null, ...(ya?.fecha ? {} : { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' }) });
}
