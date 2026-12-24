// Levantamiento de red en campo con GPS (levantamientos/{id}). Funciones puras.
// Un levantamiento tiene puntos (postes, transformadores, usuario…) con coordenadas y vanos que los unen. La distancia de
// cada vano sale de las coordenadas (precisión del GPS del celular: 3 a 10 m con buena señal) salvo que se escriban los
// metros medidos (cinta o telémetro), que mandan. Se pasa a la herramienta Dibujar como lámina y se exporta a KML.
import { fmtMetros, TIPOS_TRAMO } from './plano.js';
import { distanciaFuente } from './alimentacion.js';
import { vistoEnCampo } from './inspeccion-red.js';
import { lugarChip, medidaEtiqueta } from './dibujo.js';
import { hayAcometidas, sumaAcometidas, textoAcometidas, textoPoste } from './red.js';

// Tipos de punto que se marcan en campo (los mismos símbolos de red de Dibujar)
export const TIPOS_PUNTO = ['poste', 'poste_nuevo', 'puente', 'trafo', 'trafo_nuevo', 'banco', 'usuario', 'medidor_red', 'seccionador', 'medicion'];
export const PRECISION_BAJA = 15;
// Transformadores sobre un poste: kVA de cada unidad (una = transformador, varias = banco); también se escriben
export const KVA_TRAFO = ['5', '10', '15', '25', '37.5', '50', '75', '100', '167'];
export function textoTrafos(trafos) {
  const t = (trafos || []).filter(Boolean); if (!t.length) return '';
  if (t.length === 1) return `Trafo ${t[0]} kVA`;
  return `Banco ${t.every(k => k === t[0]) ? `${t.length} × ${t[0]}` : t.join(' + ')} kVA`;
}
// Símbolo con que se ve el punto: un poste con transformadores se ve como transformador (o banco si son varios)
export function simboloPunto(p) {
  const n = (p.trafos || []).filter(Boolean).length;
  if (!n || !['poste', 'poste_nuevo', 'trafo', 'trafo_nuevo', 'banco'].includes(p.tipo || 'poste')) return p.tipo || 'poste';
  if (p.tipo === 'poste_nuevo' || p.tipo === 'trafo_nuevo') return 'trafo_nuevo';
  return n > 1 ? 'banco' : p.tipo === 'banco' ? 'banco' : 'trafo';
}
// Estado inicial de la pantalla: marcar con GPS, poste, BT existente, unir al anterior, calles, seguir la ubicación
export const nuevaPantallaLev = () => ({ modo: 'gps', tipo: 'poste', tramo: 'bt', unir: true, actual: null, sel: null, unirDesde: null, movida: null, fondo: 'calles', seguir: true }); // m: se avisa antes de marcar con una precisión peor

const RADIO = 6371008.8; // m
const rad = g => (g * Math.PI) / 180;

// Distancia en metros entre dos coordenadas
export function distancia(a, b) {
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const listaPuntos = lev => Object.entries(lev?.puntos || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.orden || 0) - (b.orden || 0));
export const listaVanos = lev => Object.entries(lev?.vanos || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.orden || 0) - (b.orden || 0));

// Metros de un vano: los medidos a mano mandan; si no, los del GPS
export function metrosDeVano(lev, v) {
  const m = Number(v.metros);
  if (v.metros !== undefined && v.metros !== null && v.metros !== '' && !Number.isNaN(m)) return { metros: m, origen: 'medido' };
  const a = lev.puntos?.[v.a]; const b = lev.puntos?.[v.b];
  return a && b ? { metros: distancia(a, b), origen: 'gps' } : { metros: null, origen: null };
}
export function resumenLevantamiento(lev) {
  const puntos = listaPuntos(lev); const vanos = listaVanos(lev);
  const total = vanos.reduce((s, v) => s + (metrosDeVano(lev, v).metros || 0), 0);
  return { puntos: puntos.length, postes: puntos.filter(p => /^poste/.test(p.tipo)).length, vanos: vanos.length, metros: total };
}

// Nombre automático del siguiente punto: P1, P2… (los que ya tienen nombre se respetan)
export function siguienteNombre(lev, prefijo = 'P') {
  const n = Math.max(0, ...listaPuntos(lev).map(p => Number(String(p.nombre || '').match(new RegExp(`^${prefijo}(\\d+)$`))?.[1] || 0)));
  return `${prefijo}${n + 1}`;
}

// Partir un vano con un punto nuevo en medio: A–B pasa a A–N y N–B, del mismo tipo. Los metros medidos de A–B no se
// pueden repartir, así que los dos vanos nuevos quedan con la distancia del GPS (hay que medirlos de nuevo).
export function cambiosPartirVano(v, nuevoId, keys) {
  const base = { tramo: v.tramo || 'bt' }; const o = Number(v.orden) || 0;
  return { [`vanos/${v.id}`]: null, [`vanos/${keys[0]}`]: { ...base, a: v.a, b: nuevoId, orden: o }, [`vanos/${keys[1]}`]: { ...base, a: nuevoId, b: v.b, orden: o + 0.5 } };
}

// Proyección local (metros al este y al norte del centro), suficiente para unos cuantos kilómetros
export function proyectar(puntos) {
  if (!puntos.length) return { a: () => [0, 0], centro: null };
  const lat0 = puntos.reduce((s, p) => s + p.lat, 0) / puntos.length; const lng0 = puntos.reduce((s, p) => s + p.lng, 0) / puntos.length;
  const kx = RADIO * Math.cos(rad(lat0)) * Math.PI / 180; const ky = RADIO * Math.PI / 180;
  return { a: p => [(p.lng - lng0) * kx, (lat0 - p.lat) * ky], centro: { lat: lat0, lng: lng0 }, kx, ky };
}

// Lámina de Dibujar: croquis en blanco con el norte arriba y la escala exacta (m por px), postes, vanos con sus metros
// y una etiqueta por punto con su nombre, transformadores y nota.
export function aDibujo(lev, { ancho = 1600, alto = 1000, margen = 140 } = {}) {
  const puntos = listaPuntos(lev);
  const pr = proyectar(puntos);
  const xy = puntos.map(p => pr.a(p));
  const xs = xy.map(c => c[0]); const ys = xy.map(c => c[1]);
  const w = Math.max(20, Math.max(...xs, 0) - Math.min(...xs, 0)); const h = Math.max(20, Math.max(...ys, 0) - Math.min(...ys, 0));
  const k = Math.min((ancho - margen * 2) / w, (alto - margen * 2) / h); // px por metro
  const x0 = Math.min(...xs); const y0 = Math.min(...ys);
  const ox = (ancho - w * k) / 2; const oy = (alto - h * k) / 2;
  const pos = {};
  puntos.forEach((p, i) => { pos[p.id] = [ox + (xy[i][0] - x0) * k, oy + (xy[i][1] - y0) * k]; });
  const elementos = [];
  let n = 0; const id = () => `lev${n++}`;
  listaVanos(lev).forEach(v => {
    if (!pos[v.a] || !pos[v.b]) return;
    const m = metrosDeVano(lev, v);
    const i = v.insp || {}; const tipoC = v.conductor || i.fasesMat; const visto = vistoEnCampo(v);
    const conductor = v.calibre || tipoC ? { ...(v.calibre ? { calibre: v.calibre } : {}), ...(tipoC ? { tipo: tipoC } : {}) } : null; const neutro = i.neutroCal || i.neutroMat ? { ...(i.neutroCal ? { calibre: i.neutroCal } : {}), ...(i.neutroMat ? { tipo: i.neutroMat } : {}) } : null;
    elementos.push({ id: id(), tipo: 'polilinea', tramo: TIPOS_TRAMO[v.tramo] ? v.tramo : 'bt', color: '#000000', grosor: 6, puntos: [pos[v.a], pos[v.b]], metros: m.origen === 'medido' ? { 1: m.metros } : {}, ...(conductor ? { conductor } : {}), ...(neutro ? { neutro } : {}), ...(visto.length ? { visto } : {}), ...(hayAcometidas(v.acom) ? { acometidas: { 1: { a: Number(v.acom.a) || 0, b: Number(v.acom.b) || 0, d: Number(v.acom.d) || 0 } } } : {}) });
  });
  puntos.forEach(p => {
    const [x, y] = pos[p.id]; const escala = p.tipo === 'usuario' ? 0.8 : 0.6;
    const sim = simboloPunto(p);
    elementos.push({ id: id(), tipo: 'simbolo', simbolo: sim, color: SIMBOLO_COLOR[sim] || '#111827', grosor: 3, escala, rot: 0, x: x - 30 * escala, y: y - 30 * escala,
      ...(p.altura ? { altura: Number(p.altura) } : {}), ...(p.estructuras?.length ? { estructuras: [...p.estructuras] } : {}), ...(p.trafos?.length ? { trafos: [...p.trafos] } : {}), ...(p.referencia ? { referencia: p.referencia } : {}), ...(p.trafos?.length && p.inspTrafo?.tap ? { tap: p.inspTrafo.tap } : {}), ...(p.trafos?.length && p.unidad ? { unidad: p.unidad } : {}), ...(p.insp?.material ? { material: p.insp.material } : {}), ...(p.medidor ? { medidor: p.medidor } : {}), ...(p.fase ? { fase: p.fase } : {}), ...(vistoEnCampo(p).length ? { visto: vistoEnCampo(p) } : {}) });
    // Seccionamiento marcado en campo: el corte ya llega puesto (de través al primer vano; el lado se elige en Dibujar)
    if (p.seccionar) {
      const v = listaVanos(lev).find(q => (q.a === p.id || q.b === p.id) && pos[q.a] && pos[q.b]);
      let g = v ? (Math.atan2(pos[v.b][1] - pos[v.a][1], pos[v.b][0] - pos[v.a][0]) * 180) / Math.PI : 0; if (g > 90) g -= 180; if (g <= -90) g += 180;
      elementos.push({ id: id(), tipo: 'simbolo', simbolo: 'seccionamiento', color: '#dc2626', grosor: 3, escala, rot: Math.round(g * 10) / 10, x: x - 30 * escala, y: y - 30 * escala });
    }
  });
  // Etiquetas: nombre y nota (en dos líneas) hacia el lado más libre de vanos, dentro de la lámina
  const vecinos = {};
  listaVanos(lev).forEach(v => { if (pos[v.a] && pos[v.b]) { (vecinos[v.a] ??= []).push(pos[v.b]); (vecinos[v.b] ??= []).push(pos[v.a]); } });
  // Lo que las etiquetas no deben tapar: los metros de cada vano, los símbolos y las otras etiquetas
  const ocupado = puntos.map(p => ({ id: p.id, c: [pos[p.id][0] - 20, pos[p.id][1] - 20, pos[p.id][0] + 20, pos[p.id][1] + 20] }));
  listaVanos(lev).forEach(v => {
    const m = metrosDeVano(lev, v).metros; if (!pos[v.a] || !pos[v.b] || m === null) return;
    const c = lugarChip(pos[v.a], pos[v.b], 6 * (TIPOS_TRAMO[v.tramo] || TIPOS_TRAMO.bt).ancho, [fmtMetros(m), [[v.calibre, v.conductor].filter(Boolean).join(' '), textoAcometidas(v.acom)].filter(Boolean).join(' · ')]);
    ocupado.push({ c: [c.x - c.w / 2, c.y - c.h / 2, c.x + c.w / 2, c.y + c.h / 2] });
  });
  const tapa = ([x, y], m) => ocupado.filter(({ c }) => x < c[2] + 4 && x + m.w > c[0] - 4 && y < c[3] + 4 && y + m.h > c[1] - 4).length;
  const lineas = listaVanos(lev).filter(v => pos[v.a] && pos[v.b]).map(v => [pos[v.a], pos[v.b]]);
  const cruza = ([x, y], m) => lineas.filter(([a, b]) => { for (let i = 0; i <= 20; i++) { const px = a[0] + ((b[0] - a[0]) * i) / 20; const py = a[1] + ((b[1] - a[1]) * i) / 20; if (px > x && px < x + m.w && py > y && py < y + m.h) return true; } return false; }).length;
  const DIRS = [-90, -45, -135, 0, 180, 45, 135, 90].map(g => (g * Math.PI) / 180); // arriba primero
  const difAng = (a, b) => { const d = Math.abs(a - b) % (2 * Math.PI); return d > Math.PI ? 2 * Math.PI - d : d; };
  puntos.forEach(p => {
    const [x, y] = pos[p.id];
    // (la referencia y los kVA del transformador los pone Dibujar debajo del nombre, con los datos del punto)
    const texto = [p.nombre, p.nota].filter(Boolean).join('\n');
    if (!texto) return;
    const proyectado = p.tipo === 'poste_nuevo' || p.tipo === 'trafo_nuevo';
    const tam = 22; const m = medidaEtiqueta({ texto: p.referencia ? texto.replace(/^[^\n]*/, t => `${t}: ${p.referencia}`) : texto, tam }, [textoPoste(p), textoTrafos(p.trafos)].filter(Boolean).join('\n'));
    const angs = (vecinos[p.id] || []).map(([vx, vy]) => Math.atan2(vy - y, vx - x));
    // Puntaje: lo más lejos posible de los vanos, mejor arriba (abajo van los metros) y sin salirse de la lámina
    const caja = (a, lejos = 0) => { const ux = Math.cos(a); const uy = Math.sin(a); const dist = 34 + lejos + Math.abs(ux) * m.w / 2 + Math.abs(uy) * m.h / 2; return [x + ux * dist - m.w / 2, y + uy * dist - m.h / 2]; };
    const puntaje = (a, i, lejos) => {
      const libre = (angs.length ? Math.min(...angs.map(b => difAng(a, b))) : Math.PI) * 180 / Math.PI;
      const [bx, by] = caja(a, lejos); const fuera = bx < 8 || by < 8 || bx + m.w > ancho - 8 || by + m.h > alto - 8;
      return Math.min(libre, 90) - (fuera ? 200 : 0) - (Math.sin(a) > 0.3 ? 30 : 0) - i - tapa([bx, by], m) * 120 - cruza([bx, by], m) * 90 - lejos * 0.4;
    };
    const mejor = [0, 35, 70, 110].flatMap(lejos => DIRS.map((a, i) => ({ a, lejos, p: puntaje(a, i, lejos) }))).sort((p, q) => q.p - p.p)[0];
    const [bx, by] = caja(mejor.a, mejor.lejos);
    const ex = Math.max(8, Math.min(ancho - m.w - 8, bx)); const ey = Math.max(8, Math.min(alto - m.h - 8, by)); ocupado.push({ c: [ex, ey, ex + m.w, ey + m.h] });
    elementos.push({ id: id(), tipo: 'etiqueta', estilo: p.tipo === 'usuario' ? 'destacado' : proyectado ? 'proyectado' : 'existente', texto, tam, tx: x, ty: y, x: ex, y: ey });
  });
  // geo: para pasar de un píxel de la lámina a su latitud y longitud (y armar el mapa de fondo)
  return { fondo: null, elementos, escala: 1 / k, lienzo: { w: ancho, h: alto }, geo: pr.centro ? { lat0: pr.centro.lat, lng0: pr.centro.lng, kx: pr.kx, ky: pr.ky, k, ox, oy, x0, y0 } : null };
}
const SIMBOLO_COLOR = { puente: '#0f766e', poste: '#111827', poste_nuevo: '#2563eb', trafo: '#15803d', trafo_nuevo: '#2563eb', banco: '#15803d', usuario: '#dc2626', medidor_red: '#0f172a', seccionador: '#ea580c', medicion: '#f59e0b' };

// KML para Google Earth o My Maps: un punto por poste y una línea por vano
export function kmlLevantamiento(lev, nombresTipo = {}) {
  const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const puntos = listaPuntos(lev);
  const pm = puntos.map(p => `<Placemark><name>${x(p.nombre || '')}</name><description>${x([nombresTipo[p.tipo] || p.tipo, p.referencia, textoTrafos(p.trafos), p.altura ? `${p.altura}'` : '', (p.estructuras || []).join(' / '), p.nota, p.acc ? `Precisión ±${Math.round(p.acc)} m` : ''].filter(Boolean).join(' · '))}</description><Point><coordinates>${p.lng},${p.lat},0</coordinates></Point></Placemark>`).join('');
  const ln = listaVanos(lev).map(v => {
    const a = lev.puntos?.[v.a]; const b = lev.puntos?.[v.b]; if (!a || !b) return '';
    const m = metrosDeVano(lev, v);
    return `<Placemark><name>${x(`${a.nombre || ''} – ${b.nombre || ''}`)}</name><description>${x([TIPOS_TRAMO[v.tramo]?.nombre || '', [v.calibre, v.conductor].filter(Boolean).join(' '), textoAcometidas(v.acom), `${m.metros?.toFixed(1)} m (${m.origen === 'medido' ? 'medido' : 'GPS'})`].filter(Boolean).join(' · '))}</description><LineString><coordinates>${a.lng},${a.lat},0 ${b.lng},${b.lat},0</coordinates></LineString></Placemark>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(lev.nombre || 'Levantamiento')}</name>${pm}${ln}</Document></kml>`;
}

// Acometidas de todo el levantamiento (los vanos y las pendientes del próximo vano)
export const acometidasLevantamiento = lev => sumaAcometidas([...listaVanos(lev).map(v => v.acom), lev?.pendiente]);

// ── Mapa de fondo para Dibujar (calles o satélite) ──
// Latitud y longitud de un píxel (x, y) de la lámina armada por aDibujo
export function latLngDe(geo, x, y) {
  const mx = (x - geo.ox) / geo.k + geo.x0; const my = (y - geo.oy) / geo.k + geo.y0;
  return { lat: geo.lat0 - my / geo.ky, lng: geo.lng0 + mx / geo.kx };
}
// Píxel del mundo en Web Mercator (el de los mapas en teselas de 256 px) a un zoom
const mundoX = (lng, z) => ((lng + 180) / 360) * 256 * 2 ** z;
const mundoY = (lat, z) => { const f = rad(lat); return ((1 - Math.log(Math.tan(f) + 1 / Math.cos(f)) / Math.PI) / 2) * 256 * 2 ** z; };
// Teselas que cubren la lámina (ancho × alto px) y dónde va cada una. Se usa el zoom con más detalle que la lámina
// (hasta 19) sin pasar de `max` teselas. En una zona de unas cuadras, Mercator y la proyección local coinciden.
export function teselasLamina(geo, ancho, alto, { max = 48, zMax = 19, detalleMin = 1 } = {}) {
  const a = latLngDe(geo, 0, 0); const b = latLngDe(geo, ancho, alto);
  const plan = z => {
    const xa = mundoX(a.lng, z); const ya = mundoY(a.lat, z); const xb = mundoX(b.lng, z); const yb = mundoY(b.lat, z);
    const tx0 = Math.floor(xa / 256); const tx1 = Math.floor((xb - 1e-9) / 256); const ty0 = Math.floor(ya / 256); const ty1 = Math.floor((yb - 1e-9) / 256);
    return { z, xa, ya, sx: ancho / (xb - xa), sy: alto / (yb - ya), tx0, tx1, ty0, ty1, n: (tx1 - tx0 + 1) * (ty1 - ty0 + 1), detalle: (xb - xa) / ancho };
  };
  let z = 1; while (z < zMax && plan(z).detalle < detalleMin) z++;
  while (z > 1 && plan(z).n > max) z--;
  const p = plan(z); const teselas = [];
  for (let tx = p.tx0; tx <= p.tx1; tx++) for (let ty = p.ty0; ty <= p.ty1; ty++) {
    teselas.push({ z, x: tx, y: ty, dx: (tx * 256 - p.xa) * p.sx, dy: (ty * 256 - p.ya) * p.sy, dw: 256 * p.sx, dh: 256 * p.sy });
  }
  return { z, teselas };
}

// Del usuario marcado a su transformador, por la red: { metros, trafo, poste } o null (la misma cuenta de Dibujar)
export function distanciaUsuario(lev) {
  if (!listaPuntos(lev).some(p => p.tipo === 'usuario') || !listaVanos(lev).length) return null;
  const d = aDibujo(lev); return distanciaFuente(d.elementos, d.escala);
}
