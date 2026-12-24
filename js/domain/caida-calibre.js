// Caída de tensión por el calibre (elegido por el equipo, propuesta B): el camino del transformador al usuario sale del
// levantamiento del caso (metros, calibre y acometidas por vano) y la corriente, del TXT del transformador. Se compara lo
// que explica el calibre con lo medido en la hora de más carga. Es una estimación. Funciones puras.
import { horaDeMasCarga } from './pistas.js';
import { listaPuntos, listaVanos, metrosDeVano } from './levantamiento.js';
import { MARCAS_VANO } from './inspeccion-red.js';

// Resistencia (Ω/km) = resistividad × 1.02 del trenzado ÷ sección AWG, llevada a 50 °C. Aluminio 1350 (61.2 % IACS) y cobre
// duro (97 % IACS). En el ACSR conduce el aluminio. El Copperweld no está: depende de su tipo. No cuenta la reactancia.
const MM2 = { '#6': 13.3, '#4': 21.15, '#2': 33.63, '#1/0': 53.48, '#2/0': 67.43, '#3/0': 85.03 };
const METAL = { aluminio: 0.028172 * (1 + 0.00403 * 30), cobre: 0.017774 * (1 + 0.00381 * 30) };
export const CALIBRES_CAIDA = Object.keys(MM2);
const metalDe = m => (/cobre/i.test(m || '') ? 'cobre' : /copperweld/i.test(m || '') ? null : 'aluminio'); // sin material anotado, aluminio
export const ohmKm = (cal, mat = '') => { const k = metalDe(mat); return MM2[cal] && k ? (METAL[k] * 1.02 * 1000) / MM2[cal] : null; };
// "WP 1/0", "ACSR #4", "ALFP 2" (el nombre anterior del WP): el calibre y el material de lo que dice el sistema
export function leerConductor(texto) {
  const t = String(texto || ''); const c = (t.match(/([123]\/0)/) || t.match(/#\s*([246])(?!\d)/) || t.match(/(?:acsr|alfp|wp|cobre|copperweld)\s*([246])(?!\d)/i) || [])[1];
  return { cal: c ? `#${c}` : '', mat: (t.match(/copperweld|cobre|acsr|alfp/i) || [''])[0] };
}

// ── El camino ──
const EXISTENTE = ['bt', 'retirar', 'acometida']; // lo proyectado todavía no lleva corriente
export const esTrafo = p => p.tipo !== 'trafo_nuevo' && p.tipo !== 'poste_nuevo' && (['trafo', 'banco'].includes(p.tipo) || (p.trafos || []).filter(Boolean).length > 0);
const numeroDe = s => (String(s || '').match(/\d{4,}/) || [''])[0];
const uno = x => Number(x) || 0;
// Peso de las acometidas de un vano: cada una pone la misma corriente y las de 240 V cargan las dos fases
const PESO = { prom: c => uno(c?.a) + uno(c?.b) + 2 * uno(c?.d), 1: c => uno(c?.a) + uno(c?.d), 2: c => uno(c?.b) + uno(c?.d) };

// { trafo, usuario, trafos, usuarios, tramos, metros, sinUnir } o { motivo, … }. est: { usuario, trafo } elegidos a mano; caso: DS o CT
export function caminoUsuario(l, { usuario = '', trafo = '', caso = '' } = {}) {
  const puntos = listaPuntos(l); const red = listaVanos(l).filter(v => EXISTENTE.includes(v.tramo || 'bt') && l.puntos?.[v.a] && l.puntos?.[v.b]);
  const trafos = puntos.filter(esTrafo); const usuarios = puntos.filter(p => p.tipo === 'usuario'); const base = { trafos, usuarios, puntos };
  const u = puntos.find(p => p.id === usuario) || usuarios[0];
  if (!puntos.length) return { ...base, motivo: 'vacio' }; if (!trafos.length) return { ...base, motivo: 'trafo' }; if (!u) return { ...base, motivo: 'usuario' };
  // Marcado al lado de la red, sin unirlo: se cuenta hasta el poste más cercano
  const unido = id => red.some(v => v.a === id || v.b === id); let ini = u.id; const grado = Math.cos((u.lat * Math.PI) / 180);
  if (!unido(ini)) { const d2 = p => (p.lat - u.lat) ** 2 + ((p.lng - u.lng) * grado) ** 2; ini = puntos.filter(p => p !== u && unido(p.id)).sort((a, b) => d2(a) - d2(b))[0]?.id; if (!ini) return { ...base, usuario: u, motivo: 'red' }; }
  const metros = new Map(red.map(v => [v.id, metrosDeVano(l, v).metros || 0]));
  // Desde cada transformador a la vez: cada poste queda con el que tiene más cerca por la red
  const recorrer = origenes => {
    const d = new Map(origenes.map(id => [id, { m: 0, de: null, dueno: id }])); const cola = new Set(origenes); const listos = [];
    while (cola.size) {
      const k = [...cola].reduce((a, b) => (d.get(b).m < d.get(a).m ? b : a)); cola.delete(k); listos.push(k);
      red.forEach(v => { const o = v.a === k ? v.b : v.b === k ? v.a : null; if (!o) return; const m = d.get(k).m + metros.get(v.id); if (!d.has(o) || m < d.get(o).m - 1e-9) { d.set(o, { m, de: k, vano: v, dueno: d.get(k).dueno }); cola.add(o); } });
    }
    return { d, listos };
  };
  const num = numeroDe(caso); const delCaso = num && trafos.find(p => numeroDe([p.referencia, p.nombre, p.nota].join(' ')) === num || [p.referencia, p.nombre, p.nota].join(' ').includes(num));
  const pedido = trafos.find(p => p.id === trafo) || delCaso; let { d, listos } = recorrer(trafos.map(p => p.id));
  if (pedido && d.get(ini)?.dueno !== pedido.id) ({ d, listos } = recorrer([pedido.id])); // otro queda más cerca, pero lo alimenta este
  if (!d.has(ini)) return { ...base, usuario: u, trafo: pedido || trafos[0], motivo: 'red' };
  const t = puntos.find(p => p.id === d.get(ini).dueno);
  // Carga que pasa por cada vano: la de más allá y la mitad de la suya (sus acometidas están repartidas en el vano)
  const reparto = k => {
    const abajo = new Map(); const suma = (id, x) => abajo.set(id, (abajo.get(id) || 0) + x); let total = 0; const w = PESO[k];
    red.forEach(v => { const [a, b] = [d.get(v.a), d.get(v.b)]; if (a?.dueno !== t.id || b?.dueno !== t.id) return; const x = w(v.acom); total += x; suma(a.m > b.m ? v.a : v.b, x); });
    [...listos].reverse().forEach(id => { const de = d.get(id).de; if (de && d.get(id).dueno === t.id) suma(de, abajo.get(id) || 0); });
    return { total, parte: (v, fin) => (total ? Math.min(1, Math.max(1, (abajo.get(fin) || 0) - w(v.acom) / 2) / total) : 1) };
  };
  const partes = { prom: reparto('prom'), 1: reparto(1), 2: reparto(2) }; const tramos = [];
  for (let k = ini; d.get(k).de; k = d.get(k).de) {
    const v = d.get(k).vano; const i = v.insp || {}; const s = leerConductor(i.sistema); const n = id => (id === t.id && t.referencia) || l.puntos[id].nombre || '?';
    const cal = v.calibre || s.cal; const mat = v.conductor || i.fasesMat || (v.calibre ? '' : s.mat);
    tramos.unshift({ id: v.id, a: n(d.get(k).de), b: n(k), metros: metros.get(v.id), cal, mat, origen: v.calibre ? 'campo' : s.cal ? 'sistema' : null, nCal: i.neutroCal || '', nMat: i.neutroMat || '', acometida: v.tramo === 'acometida',
      visto: [...(i.estado === 'alto' ? ['alto deterioro'] : i.estado === 'leve' ? ['leve deterioro'] : []), ...MARCAS_VANO.filter(([m, , nivel]) => nivel === 'mal' && m !== 'flecha' && i.marcas?.[m]).map(([, x]) => x.toLowerCase())],
      parte: { prom: partes.prom.parte(v, k), 1: partes[1].parte(v, k), 2: partes[2].parte(v, k) } });
  }
  return { ...base, trafo: t, usuario: u, tramos, metros: tramos.reduce((x, y) => x + y.metros, 0), sinUnir: ini !== u.id, contadas: partes.prom.total > 0 };
}

// ── La caída ──
// Se da por explicada si la diferencia es de hasta 1 V o el 20 % de lo medido (propuesto): es una estimación
export const TOLERANCIA_CAIDA = { volts: 1, parte: 0.2 };
const FASE = { A: '1', B: '2', C: '3' };
// c: caminoUsuario; pt y pu: transformador y usuario del estudio con su análisis (pu puede faltar)
export function caidaCalibre(c, pt, pu, { nominal = 120, con = '#1/0' } = {}) {
  if (c.motivo) return { motivo: c.motivo };
  const letra = String(pu?.faseConexion || '').trim().toUpperCase(); const mono = pu?.analisis?.fases?.length === 1;
  const fase = mono && pt?.analisis?.fases?.includes(FASE[letra]) ? FASE[letra] : null;
  const m = pt?.analisis ? horaDeMasCarga(pt, pu, { nominal, fase }) : null;
  const notas = []; const sinCal = c.tramos.filter(t => ohmKm(t.cal, t.mat) === null && !t.acometida);
  const sinAcom = c.tramos.filter(t => ohmKm(t.cal, t.mat) === null && t.acometida);
  const r = { fase: fase ? letra : null, i: m?.i ?? null, v0: m?.v ?? null, medida: m?.du ?? null, sinCal, notas, maximo: !c.contadas, sistema: c.tramos.filter(t => t.origen === 'sistema') };
  if (sinAcom.length) notas.push(`No cuenta la acometida (${Math.round(sinAcom.reduce((s, t) => s + t.metros, 0))} m): le falta el calibre.`);
  if (c.sinUnir) notas.push(`El usuario no está unido a la red: se cuenta hasta el poste más cercano (${c.tramos.at(-1)?.b || c.trafo.nombre}).`);
  if (m?.i == null || sinCal.length) return { ...r, tramos: c.tramos.map(t => ({ ...t, caida: null, v: null })), calc: null };
  if (r.maximo) notas.push('Sin acometidas contadas se supone toda la corriente del transformador hasta el usuario: es lo más que se puede caer por el calibre.');
  if (mono && !fase) notas.push('Pon la fase de conexión del usuario (paso Puntos) para contar también el neutro.');
  if (fase && c.tramos.some(t => ohmKm(t.nCal || t.cal, t.nMat || t.mat) === null && !t.acometida)) notas.push('El neutro Copperweld no está en el cálculo: la caída es un poco mayor.');
  // Corriente del vano: la medida del usuario y, del resto, la parte de las acometidas que siguen
  const iu = Math.min(m.iu ?? 0, m.i); const paso = (t, cal, mat, nCal, nMat) => {
    const p = t.acometida ? (m.iu != null ? 0 : t.parte.prom) : t.parte[fase || 'prom'] ?? t.parte.prom; const i = iu + (m.i - iu) * p;
    const km = t.metros / 1000; return { i, caida: i * km * (ohmKm(cal, mat) ?? 0) + (fase ? (i / (m.i || 1)) * m.in * km * (ohmKm(nCal, nMat) ?? 0) : 0) };
  };
  let v = m.v; const tramos = c.tramos.map(t => { const x = paso(t, t.cal, t.mat, t.nCal || t.cal, t.nMat || t.mat); v -= x.caida; return { ...t, ...x, v }; });
  const calc = tramos.reduce((s, t) => s + t.caida, 0); const out = { ...r, tramos, calc };
  if (r.medida !== null) {
    const resto = r.medida - calc; const tol = Math.max(TOLERANCIA_CAIDA.volts, r.medida * TOLERANCIA_CAIDA.parte);
    Object.assign(out, { resto, estado: resto > tol ? 'falta' : resto < -tol ? (r.maximo ? 'tope' : 'sobra') : 'explica' });
  }
  // Con otro calibre en los vanos más delgados que él
  const obj = ohmKm(con); const cambia = tramos.filter(t => !t.acometida && ohmKm(t.cal, t.mat) > obj * 1.001);
  if (cambia.length) {
    const nuevo = calc - cambia.reduce((s, t) => s + t.caida - paso(t, con, '', con, '').caida, 0); const hoy = m.v - (r.medida ?? calc);
    out.cambio = { con, metros: cambia.reduce((s, t) => s + t.metros, 0), caida: cambia.reduce((s, t) => s + t.caida, 0), calibres: [...new Set(cambia.map(t => t.cal))], seguido: cambia.every((t, k) => !k || tramos.indexOf(t) === tramos.indexOf(cambia[k - 1]) + 1), desde: cambia[0].a, hasta: cambia.at(-1).b, hoy, queda: hoy + calc - nuevo, todo: out.estado === 'falta' ? m.v - nuevo : null };
  }
  // El calibre donde más se pierde (vanos del mismo calibre, uno tras otro)
  const g = []; tramos.forEach(t => { const u = g.at(-1); if (u && u.cal === t.cal && u.acometida === t.acometida) { u.hasta = t.b; u.metros += t.metros; u.caida += t.caida; } else g.push({ cal: t.cal, acometida: t.acometida, desde: t.a, hasta: t.b, metros: t.metros, caida: t.caida }); });
  out.peor = g.length ? g.reduce((a, b) => (b.caida > a.caida ? b : a)) : null;
  return out;
}

// Qué hace falta para que el usuario llegue al voltaje mínimo. Lo que el calibre no explica (empalmes, conectores) se corrige
// primero: si con eso basta no se recomienda cambiar cable. { corrige, cal, metros, queda }; cal: '' si ni con el más grueso
// alcanza, null si no hay que cambiarlo. null: ya llega o no hay con qué calcular
export function calibreQueAlcanza(c, pt, pu, { nominal = 120, inf }) {
  let ult = null;
  for (const con of CALIBRES_CAIDA) {
    const r = caidaCalibre(c, pt, pu, { nominal, con }); const k = r.cambio; if (!k) continue; if (k.hoy >= inf) return null;
    const corrige = r.estado === 'falta' ? r.resto : 0; if (corrige && k.hoy + corrige >= inf) return { corrige, cal: null, queda: k.hoy + corrige };
    ult = { corrige, cal: con, metros: k.metros, queda: k.queda + corrige }; if (ult.queda >= inf) return ult;
  }
  return ult && { ...ult, cal: '', con: ult.cal };
}

// Levantamientos del equipo para elegir: los del caso (código, NC o expediente en la referencia o el nombre) van antes
const plano = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export function levantamientosParaCaso(levs = {}, caso = {}) {
  const claves = [caso.codigo, caso.id, caso.nc].map(plano).filter(k => k.length >= 5);
  return Object.entries(levs || {}).map(([id, x]) => { const partes = `${x.referencia || ''} ${x.nombre || ''}`; const t = plano(partes); return { id, ...x, delCaso: claves.some(k => (/^\d+$/.test(k) ? new RegExp(`(^|\\D)${k}(\\D|$)`).test(partes) : t.includes(k))) }; })
    .sort((a, b) => b.delCaso - a.delCaso || String(b.creado?.fecha || '').localeCompare(String(a.creado?.fecha || '')));
}
// El que usa el estudio: el elegido o, si solo hay uno del caso, ese. quitado: no volver a ponerlo solo
export function levantamientoDelCaso(levs, est = {}, caso = {}) {
  const e = est.levantamiento || {}; if (e.id) return { id: e.id, l: levs?.[e.id] || null }; if (e.quitado) return null;
  const suyos = levantamientosParaCaso(levs, caso).filter(x => x.delCaso); return suyos.length === 1 ? { id: suyos[0].id, l: levs[suyos[0].id], solo: true } : null;
}
