// Riesgo antes de medir (elegido por el equipo: una marca en el listado de siempre): lo que ya se sabe de cada caso de una
// campaña por los casos y reclamos anteriores. Sale una marca por tema como mucho: el usuario (ya salió FT o quedó cerca
// del límite), su transformador (quedó algo pendiente u otros usuarios FT en el último año) y el primario de su alimentador.
// Funciones puras: la lista es la de casosConocidos() y las notas, las de notasRed.
import { notasDe, pendiente, textoPendiente } from './historial-red.js';
import { MESES } from './trabajo.js';

const mesTexto = m => `${MESES[Number(m.slice(5, 7)) - 1]?.toLowerCase()} de ${m.slice(0, 4)}`;
const haceUnAnio = m => `${Number(m.slice(0, 4)) - 1}${m.slice(4, 7)}`;
// Lo que se resolvió de fondo ya no es un riesgo
const resuelto = c => c.arreglo?.tipo === 'fondo' || !!c.arreglo?.resuelto;
const recientes = l => [...l].sort((a, b) => b.mes.localeCompare(a.mes));

// Devuelve un Map { id del caso → [{ k, nivel: 'rojo' | 'amarillo', texto, detalle }] } con los casos que tienen algo
export function marcasRiesgo(clave, lista, notas = {}, margen = 1) {
  const grupos = k => { const m = new Map(); lista.forEach(c => { if (c[k]) { if (!m.has(c[k])) m.set(c[k], []); m.get(c[k]).push(c); } }); return v => m.get(v) || []; };
  const delNC = grupos('nc'); const delDS = grupos('ds'); const delAL = grupos('alim'); const salida = new Map();
  for (const c of lista) {
    if (c.clave !== clave || !c.mes) continue; const M = [];
    // Solo cuenta lo de antes: el CR y la DA del mismo usuario van en la misma campaña y no son un antecedente
    const antes = x => x.mes && (x.mes < c.mes || (x.mes === c.mes && x.clave !== c.clave)); const nota = k => notasDe(notas, k).find(n => !n.resuelto && String(n.fecha).slice(0, 7) <= c.mes);

    const suyos = recientes(delNC(c.nc).filter(antes)); const ft = suyos.filter(x => x.ft); const veces = new Set(ft.map(x => (x.clave === 'reclamo' ? x.id : x.clave))).size; const ultimo = suyos.find(x => x.feb !== null);
    if (veces) M.push({ k: 'usuario', nivel: ft.every(resuelto) ? 'amarillo' : 'rojo', texto: `${veces} ${veces === 1 ? 'vez' : 'veces'} FT`, detalle: `Este usuario ya salió fuera de tolerancia: ${[...new Set(ft.map(x => mesTexto(x.mes)))].join(', ')}${ft.every(resuelto) ? '. Se resolvió de fondo' : ''}` });
    else if (ultimo && ultimo.feb >= 5 - margen && ultimo.feb <= 5) M.push({ k: 'usuario', nivel: 'amarillo', texto: `Salió ${ultimo.feb.toFixed(2)} %`, detalle: `La última vez, en ${mesTexto(ultimo.mes)}, quedó cerca del límite` });

    const pend = recientes(delDS(c.ds).filter(x => x.id !== c.id && antes(x) && pendiente(x)))[0]; const notaDS = c.ds && nota(c.ds);
    const vecinos = new Set(delDS(c.ds).filter(x => x.ft && !resuelto(x) && x.nc !== c.nc && x.mes <= c.mes && x.mes >= haceUnAnio(c.mes)).map(x => x.nc || x.codigo)).size;
    if (pend || notaDS) M.push({ k: 'ds', nivel: 'rojo', texto: 'DS pendiente', detalle: `En su transformador, ${c.ds}, quedó pendiente: ${pend ? textoPendiente(pend.arreglo) || pend.arreglo.nota : notaDS.texto}` });
    else if (vecinos) M.push({ k: 'ds', nivel: 'amarillo', texto: `DS con ${vecinos} FT`, detalle: `${vecinos === 1 ? 'Otro usuario' : `Otros ${vecinos} usuarios`} de su transformador, ${c.ds}, ${vecinos === 1 ? 'salió' : 'salieron'} fuera de tolerancia en el último año` });

    if (c.alim && (nota(c.alim) || delAL(c.alim).some(x => x.ds !== c.ds && antes(x) && pendiente(x) && x.arreglo.pendiente?.includes('primario')))) M.push({ k: 'al', nivel: 'amarillo', texto: 'Primario pendiente', detalle: `Su alimentador, ${c.alim}, tiene anotado un problema sin resolver` });
    if (M.length) salida.set(c.id, M);
  }
  return salida;
}
