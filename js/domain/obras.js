// Trabajos que los memos piden y que no son "poner, cambiar o quitar" algo del dibujo: regular el TAP, podar, prolongar una
// fase, reparar el neutro, puesta a tierra, balancear… Se agregan a un punto, transformador, usuario o tramo (el.obras =
// [{ id, k, ...datos }]) y salen numerados con los demás. Los textos siguen los de los memos CPT I. Funciones puras.
import { centroDe, esTrafo, nombreEnPunto } from './alimentacion.js';
import { metrosTramo } from './plano.js';

export const UNIDADES_TRAFO = ['23T1C', '13T1C', '4T1C'];
export const POSTE_MATERIAL = ['Concreto', 'Madera', 'Metálico'];
const FASES = [['A', 'Fase A'], ['B', 'Fase B']];
const esPoste = e => e?.tipo === 'simbolo' && ['poste', 'poste_nuevo', 'puente'].includes(e.simbolo); const esUsuario = e => e?.tipo === 'simbolo' && e.simbolo === 'usuario'; const esTramo = e => e?.tipo === 'polilinea' && e.tramo !== 'acometida';
// en: dónde se ofrece; campos: [clave, nombre, tipo ('num' | 'texto' | lista de opciones), por defecto]
export const OBRAS = {
  tap: { nombre: 'Regular TAP', accion: 'ajustar', en: esTrafo, campos: [['modo', 'Cómo', [['sube', 'Aumentar'], ['baja', 'Disminuir'], ['deja', 'Dejar en el TAP']], 'sube'], ['n', 'Pasos o posición', 'num', '1']] },
  validar: { nombre: 'Validar TAP', accion: 'ajustar', en: esTrafo, campos: [] },
  balance: { nombre: 'Balancear carga', accion: 'ajustar', en: esTrafo, campos: [['de', 'De la fase', FASES, 'A'], ['amperios', 'Amperios', 'num', '']] },
  tierra: { nombre: 'Puesta a tierra', accion: 'instalar', en: e => esTrafo(e) || esPoste(e), campos: [] },
  neutro: { nombre: 'Reparar neutro', accion: 'mantener', en: e => esPoste(e) || esTrafo(e), campos: [] },
  corta: { nombre: 'Reacomodar cortacircuito', accion: 'mantener', en: e => esPoste(e) || esTrafo(e), campos: [['codigo', 'Código', 'texto', 'CC1']] },
  luminaria: { nombre: 'Luminaria (retirar e instalar)', accion: 'mantener', en: e => esPoste(e) || esTrafo(e), campos: [] },
  poda: { nombre: 'Poda lineal', accion: 'mantener', en: esTramo, campos: [['metros', 'Metros (vacío: los del tramo)', 'num', '']] },
  fase: { nombre: 'Prolongar una fase', accion: 'instalar', en: esTramo, campos: [['cual', 'Fase', FASES, 'A'], ['conductor', 'Conductor', 'texto', '']] },
  acometida: { nombre: 'Cambiar acometida', accion: 'reemplazar', en: esUsuario, campos: [['metros', 'Metros', 'num', '']] },
  aFase: { nombre: 'Pasar acometida a otra fase', accion: 'ajustar', en: esUsuario, campos: [['cual', 'Pasa a', FASES, 'A']] },
};
export const obrasPara = el => Object.entries(OBRAS).filter(([, o]) => o.en(el)).map(([k, o]) => [k, o.nombre]);
export const obraNueva = (k, id) => ({ id, k, ...Object.fromEntries(OBRAS[k].campos.map(([c, , , v]) => [c, v])) });

const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };
const m1 = v => String(Math.round(v * 10) / 10);
// Puntos por donde pasa un tramo: ["P3", "P4", …] (los que tienen etiqueta)
export const puntosDeTramo = (el, elementos, tol) => el.puntos.map(p => nombreEnPunto(elementos, p, tol)).filter(Boolean);
export const enumerar = l => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);

// { texto, cantidad, bdi: { nom, placa, r, ir, i } } — en cada columna de la BDI: [puntos, cantidad]
export function textoObra(o, el, d, tol) {
  const E = d.elementos; const punto = el.tipo === 'simbolo'; const pt = punto ? nombreEnPunto(E, centroDe(el), tol) : ''; const ref = String(el.referencia || '').trim(); const donde = ref || pt; const en = donde ? ` en ${donde}` : ''; const med = String(el.medidor || '').trim(); const del = med ? `del medidor ${med}` : 'del usuario';
  const pts = punto ? [pt].filter(Boolean) : puntosDeTramo(el, E, tol); const rango = pts.length > 1 ? ` de ${pts[0]} a ${pts.at(-1)}` : ''; const largo = punto ? null : metrosTramo(el, d.escala); const u = (texto, bdi, cantidad = '1 u') => ({ texto, cantidad, bdi: { placa: ref, pts, ...bdi } });
  if (o.k === 'tap') { const n = num(o.n) || 1; const t = o.modo === 'deja' ? `dejar en TAP ${n}` : `${o.modo === 'baja' ? 'disminuir' : 'aumentar'} ${n} TAP`; return u(`Regular TAP${en}, ${t}`, { nom: `Regular TAP${en}, ${t}` }); }
  if (o.k === 'validar') return u(`Validar posición de TAP${en}`, { nom: `Validar TAP${en}` });
  if (o.k === 'balance') { const a = num(o.amperios); const b = o.de === 'B' ? 'A' : 'B'; const t = `Balancear carga en la red${donde ? ` de ${donde}` : ''}${a ? `, pasar ${m1(a)} A de la fase ${o.de || 'A'} a la ${b}` : ''}`; return u(t, { nom: t }); }
  if (o.k === 'tierra') return u(`Instalar sistema de puesta a tierra${en}`, { nom: `Instalar sistema puesta a tierra${en}`, i: 1 });
  if (o.k === 'neutro') return u(`Reparar neutro${en}, instalar camisa de compresión`, { nom: `Reparar neutro${en}, instalar camisa de compresión`, i: 1 });
  if (o.k === 'corta') { const c = String(o.codigo || '').trim().toUpperCase(); return u(`Reacomodar ${c || 'cortacircuito'}${en}`, { nom: `Reacomodar ${c || 'cortacircuito'}${en}`, r: 1, ir: 1 }); }
  if (o.k === 'luminaria') return u(`Retirar e instalar luminaria${en}`, { nom: 'RI luminarias', r: 1, ir: 1, junta: true });
  if (o.k === 'poda') { const m = num(o.metros) ?? largo; return u(`Realizar poda lineal${rango}`, { nom: 'Realizar poda lineal', i: m }, m ? `${m1(m)} m` : '— m'); }
  if (o.k === 'fase') { const c = String(o.conductor || '').trim(); return u(`Prolongar fase ${o.cual || 'A'}${rango}${c ? ` con ${c}` : ''}`, { nom: `Prolongar fase ${o.cual || 'A'}. Instalar conductor${c ? ` ${c}` : ''}`, i: largo }, largo ? `${m1(largo)} m` : '— m'); }
  if (o.k === 'acometida') { const m = num(o.metros); return u(`Cambiar acometida ${del}`, { nom: `Cambiar acometida ${del}`, i: m || 1 }, m ? `${m1(m)} m` : '1 u'); }
  if (o.k === 'aFase') return u(`Pasar la acometida ${del} a la fase ${o.cual || 'A'}`, { nom: `Trasladar acometida ${del} a la fase ${o.cual || 'A'}`, r: 1, ir: 1 });
  return u(OBRAS[o.k]?.nombre || 'Trabajo', { nom: OBRAS[o.k]?.nombre || 'Trabajo' });
}
