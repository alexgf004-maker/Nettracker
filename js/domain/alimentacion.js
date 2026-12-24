// Quién alimenta a quién en un dibujo de red BT: qué transformador lleva cada red, a qué distancia queda el usuario por la
// red (los memos la piden: "conectado a una distancia aproximada de 207.6 m de la fuente") y la revisión antes de
// exportar (escala rara, redes sin nombre, datos que faltan). Funciones puras.
import { familiaTramo, metrosVano, nombrePunto, redDe, TIPOS_TRAMO } from './plano.js';
import { esCorte } from './seccionar.js';
import { sumaAcometidas } from './red.js';

const TRAFOS = ['trafo', 'trafo_nuevo', 'banco'];
export const esTrafo = e => e?.tipo === 'simbolo' && TRAFOS.includes(e.simbolo);
export const centroDe = e => [e.x + 30 * e.escala, e.y + 30 * e.escala];
const cerca = (a, b, tol) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
export const tolDibujo = d => 14 * Math.max(1, (d.fondo?.w || d.lienzo?.w || 1600) / 1600);

export function nombreEnPunto(elementos, p, tol) {
  const et = elementos.find(e => e.tipo === 'etiqueta' && cerca([e.tx, e.ty], p, tol));
  return et ? nombrePunto(et.texto).split(/[,;]/)[0].trim() : '';
}
export const kvaCorto = t => { const k = (t || []).filter(Boolean); return !k.length ? '' : k.length === 1 ? `${k[0]} kVA` : `${k.every(x => x === k[0]) ? `${k.length} × ${k[0]}` : k.join(' + ')} kVA`; };
export const textoTapDe = t => (t === 'tapon' ? 'TAP de tapón' : t ? `TAP ${t}` : '');
// "DS900764" o "trafo P2" (si no tiene referencia); datos: "2 × 25 kVA, TAP 3"
export const nombreTrafo = (e, elementos, tol) => String(e.referencia || '').trim() || (nombreEnPunto(elementos, centroDe(e), tol) ? `trafo ${nombreEnPunto(elementos, centroDe(e), tol)}` : 'trafo sin nombre');
export const datosTrafo = e => [kvaCorto(e.trafos), textoTapDe(e.tap)].filter(Boolean).join(', ');

// Redes BT del dibujo: { ids, tramos, trafos, trafo, metros (null si falta alguno), acometidas, color, nombre, datos }
export function redesBT(elementos, escala, tol = 14) {
  const bt = elementos.filter(e => e.tipo === 'polilinea' && e.puntos?.length > 1 && familiaTramo(e.tramo) === 'bt'); const cortes = elementos.filter(esCorte); const vistas = new Set(); const redes = [];
  bt.forEach(t => {
    if (vistas.has(t.id)) return;
    const ids = redDe(elementos, t.id, tol); ids.forEach(i => vistas.add(i)); const tramos = bt.filter(x => ids.includes(x.id));
    // Donde se secciona, el lado que pasa a otro trafo ya no es del que está en ese poste
    const ajeno = e => cortes.some(c => cerca(centroDe(c), centroDe(e), tol) && c.lado && ids.includes(c.lado));
    const trafos = elementos.filter(e => esTrafo(e) && tramos.some(x => x.puntos.some(p => cerca(p, centroDe(e), tol))) && !ajeno(e));
    let metros = 0; tramos.forEach(x => { for (let i = 1; i < x.puntos.length; i++) { const m = metrosVano(x, i, escala); metros = m === null || metros === null ? null : metros + m; } });
    const trafo = trafos[0] || null; const puesto = String(tramos.find(x => String(x.nombreRed || '').trim())?.nombreRed || '').trim();
    redes.push({ ids, tramos, trafos, trafo, metros, acometidas: sumaAcometidas(tramos.flatMap(x => Object.values(x.acometidas || {}))), color: tramos.find(x => x.colorRed)?.colorRed || TIPOS_TRAMO[tramos[0].tramo]?.color, puesto,
      nombre: trafo ? `Red BT ${nombreTrafo(trafo, elementos, tol)}` : puesto || 'Red BT sin transformador', datos: trafo ? datosTrafo(trafo) : '' });
  });
  // Ramales separados que salen del mismo transformador (p. ej. al cortar en su poste) son una sola red
  return redes.reduce((l, r) => {
    const q = r.trafo && l.find(x => x.trafo === r.trafo); if (!q) return [...l, r];
    q.ids.push(...r.ids); q.tramos.push(...r.tramos); q.metros = q.metros === null || r.metros === null ? null : q.metros + r.metros; q.acometidas = sumaAcometidas([q.acometidas, r.acometidas]); q.puesto ||= r.puesto; return l;
  }, []);
}

// Camino más corto por la red desde el usuario hasta el transformador que lo alimenta.
// { metros, trafo, poste, camino: [[x, y]…], aprox } o null. aprox: el usuario no tiene acometida dibujada (se cuenta desde
// el punto más cercano de la red)
export function distanciaFuente(elementos, escala, tol = 14) {
  const u = elementos.find(e => e.tipo === 'simbolo' && e.simbolo === 'usuario'); if (!u) return null; const pu = centroDe(u);
  const redes = redesBT(elementos, escala, tol); if (!redes.length) return null;
  // Por dónde entra: la acometida que llega al usuario o el punto más cercano de una red
  const aco = elementos.find(e => e.tipo === 'polilinea' && e.tramo === 'acometida' && e.puntos.length > 1 && [e.puntos[0], e.puntos.at(-1)].some(p => cerca(p, pu, tol * 2)));
  const entrada = aco ? (cerca(aco.puntos[0], pu, tol * 2) ? aco.puntos.at(-1) : aco.puntos[0]) : pu;
  let mejor = null; redes.forEach(r => r.tramos.forEach(t => t.puntos.forEach(p => { const dd = Math.hypot(p[0] - entrada[0], p[1] - entrada[1]); if (!mejor || dd < mejor.dd) mejor = { dd, p, r }; })));
  if (!mejor?.r.trafo) return null;
  const { r } = mejor; const nodos = []; const nodo = p => { let k = nodos.findIndex(q => cerca(q, p, tol)); if (k < 0) { nodos.push(p); k = nodos.length - 1; } return k; };
  const todos = r.tramos.flatMap(t => t.puntos); const aristas = [];
  r.tramos.forEach(t => { for (let i = 1; i < t.puntos.length; i++) {
    const m = metrosVano(t, i, escala); const [a, b] = [t.puntos[i - 1], t.puntos[i]]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Otro tramo que nace a media línea parte el vano en dos
    const medios = todos.map(p => ({ p, f: ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L) })).filter(({ p, f }) => f > 0 && f < 1 && !cerca(p, a, tol) && !cerca(p, b, tol) && Math.hypot(a[0] + (b[0] - a[0]) * f - p[0], a[1] + (b[1] - a[1]) * f - p[1]) <= tol).sort((x, y) => x.f - y.f);
    let previo = { p: a, f: 0 }; [...medios, { p: b, f: 1 }].forEach(x => { aristas.push([nodo(previo.p), nodo(x.p), m === null ? null : m * (x.f - previo.f)]); previo = x; });
  } });
  const ini = nodo(mejor.p); const fin = nodo(centroDe(r.trafo)); const dist = nodos.map(() => Infinity); const de = nodos.map(() => -1); dist[ini] = 0; const cola = new Set(nodos.keys());
  while (cola.size) { let k = -1; cola.forEach(j => { if (k < 0 || dist[j] < dist[k]) k = j; }); cola.delete(k); if (dist[k] === Infinity) break; aristas.forEach(([a, b, m]) => { const o = a === k ? b : b === k ? a : -1; if (o < 0 || m === null) return; if (dist[k] + m < dist[o]) { dist[o] = dist[k] + m; de[o] = k; } }); }
  if (dist[fin] === Infinity) return null;
  const camino = []; for (let k = fin; k >= 0; k = de[k]) camino.push(nodos[k]);
  const propia = aco ? metrosVano(aco, 1, escala) : null;
  return { metros: dist[fin] + (propia || 0), trafo: r.trafo, poste: nombreEnPunto(elementos, mejor.p, tol), camino: camino.reverse(), aprox: !aco };
}

// ── Revisión antes de exportar ── { nivel: 'mal' | 'ojo', texto, id? }
const VANO_MIN = 12; const VANO_MAX = 110; // metros: la mitad de los vanos fuera de este rango es señal de escala equivocada
export function revisarPlano(d, { accionDe, hoja } = {}) {
  const E = d.elementos; const tol = tolDibujo(d); const out = []; const mal = (texto, id) => out.push({ nivel: 'mal', texto, id }); const ojo = (texto, id) => out.push({ nivel: 'ojo', texto, id }); const accion = e => accionDe?.(e) || null;
  const lineas = E.filter(e => e.tipo === 'polilinea' && e.tramo !== 'acometida' && TIPOS_TRAMO[e.tramo] && e.puntos.length > 1); const vanos = lineas.flatMap(t => t.puntos.slice(1).map((_, i) => ({ t, m: metrosVano(t, i + 1, d.escala) })));
  const con = vanos.map(v => v.m).filter(m => m !== null).sort((a, b) => a - b); const mediana = con[Math.floor(con.length / 2)];
  if (con.length >= 3 && (mediana < VANO_MIN || mediana > VANO_MAX)) mal(`Los vanos miden de ${con[0].toFixed(1)} a ${con.at(-1).toFixed(1)} m: revisa la escala`);
  const sin = vanos.length - con.length; if (sin) (sin === vanos.length ? mal : ojo)(sin === vanos.length ? 'Ningún vano tiene metros: calibra la escala o escríbelos' : `${sin === 1 ? 'Falta 1 vano' : `Faltan ${sin} vanos`} sin metros`, vanos.find(v => v.m === null)?.t.id);
  E.filter(esTrafo).forEach(e => {
    const n = nombreEnPunto(E, centroDe(e), tol); const que = String(e.referencia || '').trim() || `El trafo${n ? ` de ${n}` : ''}`; const nuevo = accion(e) === 'instalar';
    if (!nuevo && !String(e.referencia || '').trim()) mal(`${que} no tiene referencia (DS)`, e.id); if (!(e.trafos || []).filter(Boolean).length) mal(`${que} no tiene kVA`, e.id); if (!e.tap) ojo(nuevo ? `${que} es nuevo: falta en qué TAP se deja` : `${que} no tiene TAP`, e.id);
  });
  const nombres = E.filter(e => e.tipo === 'etiqueta').map(e => nombrePunto(e.texto).split(/[,;]/)[0].trim()).filter(t => /^[PW]\d+$/i.test(t)); [...new Set(nombres.filter((t, i) => nombres.indexOf(t) !== i))].forEach(t => mal(`Hay dos puntos ${t}`));
  redesBT(E, d.escala, tol).forEach(r => { if (!r.trafo) ojo(`Una red BT${r.puesto ? ` (${r.puesto})` : ''} no llega a ningún transformador`, r.ids[0]); });
  const u = E.find(e => e.tipo === 'simbolo' && e.simbolo === 'usuario'); if (!u) ojo('No está marcado el usuario'); else if (lineas.length && !distanciaFuente(E, d.escala, tol)) ojo('No se pudo medir del usuario a su transformador: revisa que la red esté unida', u.id);
  E.filter(esCorte).forEach(c => { if (!c.lado) mal('El seccionamiento no dice qué lado cambia', c.id); else if (!c.alimenta) mal('El seccionamiento no dice qué trafo alimenta el lado que cambia', c.id); });
  E.filter(e => accion(e) === 'reemplazar' && !Object.keys(e.reemplazo || {}).length).forEach(e => mal(`${e.tipo === 'polilinea' ? 'Un tramo' : nombreEnPunto(E, centroDe(e), tol) || 'Un punto'} se reemplaza, pero no dice por qué`, e.id));
  E.filter(e => accion(e) === 'trasladar' && !e.traslado && e.tipo === 'simbolo').forEach(e => mal(`${nombreEnPunto(E, centroDe(e), tol) || 'Un punto'} se traslada, pero no dice adónde`, e.id));
  // Lo que en campo se vio mal y no tiene ningún trabajo en la propuesta
  E.filter(e => e.visto?.length && !accion(e) && !e.obras?.length).forEach(e => { const n = e.tipo === 'polilinea' ? [e.puntos[0], e.puntos.at(-1)].map(p => nombreEnPunto(E, p, tol)).filter(Boolean).join('–') : nombreEnPunto(E, centroDe(e), tol); ojo(`En campo, ${n || 'un punto'}: ${e.visto.join(', ')}. No tiene trabajo`, e.id); });
  if (hoja) E.filter(e => e.tipo === 'etiqueta').forEach(e => { const m = hoja.medida(e); if (e.x < -2 || e.y < -2 || e.x + m.w > hoja.w + 2 || e.y + m.h > hoja.h + 2) mal(`El rótulo ${nombrePunto(e.texto).slice(0, 24)} se sale de la hoja`, e.id); });
  return out.sort((a, b) => (a.nivel !== 'mal') - (b.nivel !== 'mal'));
}
