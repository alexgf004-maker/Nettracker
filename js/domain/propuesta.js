// Lámina de propuesta (pedido del equipo, estilo "informe moderno"): a partir del dibujo de Dibujar arma la lista de
// trabajos a ejecutar (numerados sobre el plano), las cantidades de obra y dos láminas en carta horizontal:
// 1 · situación actual contra propuesta y 2 · propuesta para ejecutar (plano, trabajos y cantidades).
// Qué se hace con cada elemento: su acción (instalar, reemplazar, retirar, trasladar). Los postes, transformadores y
// tramos proyectados ya son "instalar" y la red a retirar ya es "retirar"; a los demás se les pone en el panel.
// Los textos y cantidades de los trabajos se arman solos y se pueden corregir (lamina.trabajos) o agregar a mano
// (lamina.trabajosExtra). Funciones puras: devuelven SVG (vectorial, en unidades de 1650 × 1275 = carta a 150 ppp).
import { caja, SIMBOLOS, simbologiaUsada, svgLamina } from './dibujo.js';
import { metrosTramo, metrosVano, nombrePunto, TIPOS_TRAMO } from './plano.js';
import { conductorVano, sumaAcometidas } from './red.js';
import { planoLimpio, simbolo as simboloLimpio } from './plano-limpio.js';
import { esTrafo as conTrafo, nombreEnPunto, redesBT, textoTapDe } from './alimentacion.js';
import { enumerar, OBRAS, puntosDeTramo, textoObra } from './obras.js';
import { conEstructuraCorte, esCorte, estructurasCorte, ladosDe, posteEn } from './seccionar.js';

export const ACCIONES = {
  instalar: { nombre: 'Instalar', tinta: '#0e7490', fondo: '#cffafe' },
  reemplazar: { nombre: 'Reemplazar', tinta: '#4338ca', fondo: '#e0e7ff' },
  retirar: { nombre: 'Retirar', tinta: '#be123c', fondo: '#ffe4e6' },
  trasladar: { nombre: 'Trasladar', tinta: '#b45309', fondo: '#fef3c7' },
  // Los de domain/obras.js: regular el TAP, balancear, podar, reparar… (no se eligen en "En la propuesta")
  ajustar: { nombre: 'Ajustar', tinta: '#6d28d9', fondo: '#ede9fe' },
  mantener: { nombre: 'Mantenimiento', tinta: '#166534', fondo: '#dcfce7' },
  // Solo del símbolo de seccionamiento (no se elige en el panel)
  seccionar: { nombre: 'Seccionar', tinta: '#b91c1c', fondo: '#fee2e2' },
};
// Acciones que se eligen para un elemento en "En la propuesta"
export const ACCIONES_ELEGIBLES = Object.fromEntries(Object.entries(ACCIONES).filter(([k]) => !['seccionar', 'ajustar', 'mantener'].includes(k)));
// Colores de la lámina de propuesta: lo existente en gris pizarra, lo nuevo en turquesa y lo que se retira en rojo
export const PALETA = { existente: '#334155', nuevo: '#0e7490', retirar: '#e11d48', fondo: '#f4f1ea' };
const NUEVOS = ['poste_nuevo', 'trafo_nuevo'];
const TRAMOS_NUEVOS = ['bt_nueva', 'mt_nueva'];
const FUENTE = 'Arial, Helvetica, sans-serif';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = v => Math.round(v * 10) / 10;
const fmt = (n, dec = 1) => (Math.round(n * 10 ** dec) / 10 ** dec).toLocaleString('es-SV', { minimumFractionDigits: 0, maximumFractionDigits: dec });

// Acción de un elemento en la propuesta (null: existente, sin cambio)
export function accionDe(el) {
  if (esCorte(el)) return 'seccionar';
  if (el.accion === 'existente') return null;
  if (el.accion && ACCIONES[el.accion]) return el.accion;
  if (el.tipo === 'simbolo' && NUEVOS.includes(el.simbolo)) return 'instalar';
  if (el.tipo === 'polilinea' && TRAMOS_NUEVOS.includes(el.tramo)) return 'instalar';
  if (el.tipo === 'polilinea' && el.tramo === 'retirar') return 'retirar';
  return null;
}
export const conAccion = el => (el.tipo === 'simbolo' && SIMBOLOS[el.simbolo]?.grupo === 'red') || el.tipo === 'polilinea';

const centro = el => [el.x + 30 * el.escala, el.y + 30 * el.escala];
// Nombre del punto (etiqueta que apunta a ese lugar): "P3"
function nombreEn(elementos, [x, y], tol) {
  const et = elementos.find(e => e.tipo === 'etiqueta' && Math.hypot(e.tx - x, e.ty - y) <= tol);
  return et ? nombrePunto(et.texto) : '';
}
const esPoste = k => k === 'poste' || k === 'poste_nuevo';
const esTrafo = k => k === 'trafo' || k === 'trafo_nuevo' || k === 'banco';
export const kvaTexto = trafos => {
  const t = (trafos || []).filter(Boolean); if (!t.length) return '';
  return t.length === 1 ? `${t[0]} kVA` : t.every(k => k === t[0]) ? `${t.length} × ${t[0]} kVA` : `${t.join(' + ')} kVA`;
};
// Conductor con su nombre completo: "#2 Triplex" (el del vano i; por defecto el primero)
const nombreConductor = c => [c?.calibre, c?.tipo].filter(Boolean).join(' ');
const conductorDe = (t, i = 1) => nombreConductor(conductorVano(t, i));

// ── Lo que queda después del cambio ──
// Reemplazar: "Se cambia por" (el.reemplazo: { conductor } en un tramo; { altura, estructuras } en un poste; { trafos } en
// un transformador). Trasladar: dónde queda el poste o símbolo (el.traslado = [x, y], su centro nuevo en el dibujo).
// El elemento guarda lo que hay hoy; la propuesta lo muestra con el cambio aplicado.
const datosPoste = e => [e.altura ? `${e.altura}'` : '', (e.estructuras || []).length ? `con ${e.estructuras.join(' / ')}` : ''].filter(Boolean).join(' ');
const datosCortos = e => [e.altura ? `${e.altura}'` : '', (e.estructuras || []).join(' / ')].filter(Boolean).join(' · ');
export const reemplazoDe = el => (accionDe(el) === 'reemplazar' && el.reemplazo && Object.keys(el.reemplazo).length ? el.reemplazo : null);
export const trasladoDe = el => (el.tipo === 'simbolo' && accionDe(el) === 'trasladar' && Array.isArray(el.traslado) ? el.traslado : null);
// Metros que se mueve un traslado (con escala) o null
export const metrosTraslado = (el, escala) => { const t = trasladoDe(el); if (!t || !escala) return null; const [x, y] = centro(el); return Math.hypot(t[0] - x, t[1] - y) * escala; };
// Elemento con su reemplazo aplicado; _antes: lo de hoy en texto ("#4 ACSR", "35' · RS3", "25 kVA") para tacharlo
function conReemplazo(el) {
  const r = reemplazoDe(el); if (!r) return el;
  if (el.tipo === 'polilinea') {
    if (!r.conductor) return el;
    const { calibres, ...resto } = el; const antes = conductorDe(el);
    return { ...resto, conductor: { ...r.conductor }, ...(antes && antes !== nombreConductor(r.conductor) ? { _antes: antes } : {}) };
  }
  const x = { ...el }; const antes = [];
  if (r.altura !== undefined || r.estructuras) { if (r.altura !== undefined) x.altura = r.altura; if (r.estructuras) x.estructuras = [...r.estructuras]; const a = datosCortos(el); if (a && a !== datosCortos(x)) antes.push(a); }
  if (r.tap) x.tap = r.tap; if (r.unidad) x.unidad = r.unidad;
  if (r.trafos) { x.trafos = [...r.trafos]; const a = kvaTexto(el.trafos); if (a && a !== kvaTexto(r.trafos)) antes.push(a); }
  if (antes.length) x._antes = antes.join(' · ');
  return x;
}
// Situación propuesta: los reemplazos con lo nuevo y lo trasladado en su lugar nuevo, con la red y la etiqueta que
// llegan a ese punto (_traslado: de dónde a dónde, para la flecha). tol: qué tan cerca de su centro está "pegado"
export function elementosPropuestos(elementos, tol = 12) {
  const movidos = elementos.filter(el => trasladoDe(el)).map(el => ({ id: el.id, desde: centro(el), hasta: trasladoDe(el) }));
  const cerca = ([x, y], m) => Math.hypot(m.desde[0] - x, m.desde[1] - y) <= tol;
  const mover = p => { const m = movidos.find(q => cerca(p, q)); return m ? [...m.hasta] : p; };
  // Poste donde se secciona: TS → CS (lo de hoy tachado)
  const cortes = elementos.filter(esCorte);
  const conCorte = e => {
    const c = cortes.find(k => posteEn([e], k, tol) === e); const nuevas = c && conEstructuraCorte(e, c); if (!nuevas) return e;
    const antes = estructurasCorte(e.estructuras).antes.join(' / ');
    return { ...e, estructuras: nuevas, _antes: [e._antes, antes].filter(Boolean).join(' · ') };
  };
  return elementos.map(el => {
    let e = conReemplazo(el);
    if (cortes.length && e.tipo === 'simbolo') e = conCorte(e);
    if (!movidos.length) return e;
    const m = movidos.find(q => q.id === el.id);
    if (m) return { ...e, x: e.x + m.hasta[0] - m.desde[0], y: e.y + m.hasta[1] - m.desde[1], _traslado: { desde: m.desde, hasta: m.hasta } };
    if (e.tipo === 'polilinea') e = { ...e, puntos: e.puntos.map(mover) };
    if (e.tipo === 'etiqueta') { const q = movidos.find(z => cerca([e.tx, e.ty], z)); if (q) { const dx = q.hasta[0] - q.desde[0]; const dy = q.hasta[1] - q.desde[1]; e = { ...e, tx: e.tx + dx, ty: e.ty + dy, x: e.x + dx, y: e.y + dy }; } }
    return e;
  });
}

// Trabajo que sale de un elemento: { id, accion, texto, cantidad, ancla }
function trabajoDe(el, d, tol) {
  const accion = accionDe(el); if (!accion) return null;
  // Seccionamiento: "Seccionar red BT en P3 (TS3 → CS3); hacia P4 pasa al trafo P6"
  if (accion === 'seccionar') {
    const pt = nombreEn(d.elementos, centro(el), tol); const poste = posteEn(d.elementos, el, tol);
    const cambio = conEstructuraCorte(poste, el) ? estructurasCorte(poste.estructuras) : null;
    const lado = ladosDe(d.elementos, el, tol).find(l => l.ids.includes(el.lado));
    let texto = `Seccionar red BT${pt ? ` en ${pt}` : ''}${cambio ? ` (${cambio.antes.join(' / ')} → ${cambio.despues.join(' / ')})` : ''}`;
    if (lado && el.alimenta) texto += `; ${lado.hacia ? `hacia ${lado.hacia} ` : ''}pasa al trafo ${el.alimenta}`;
    if (el.detalleAccion) texto += `: ${el.detalleAccion}`;
    const [cx, cy] = centro(el); const s = 30 * el.escala;
    return { id: el.id, accion, texto, cantidad: '1 u', ancla: [cx + s * 1.45, cy - s * 1.45] };
  }
  if (el.tipo === 'simbolo') {
    const k = el.simbolo; const pt = nombreEn(d.elementos, centro(el), tol);
    const datos = [el.altura ? `${el.altura}'` : '', (el.estructuras || []).length ? `con ${el.estructuras.join(' / ')}` : ''].filter(Boolean).join(' ');
    let texto;
    const r = reemplazoDe(el); const nombre = SIMBOLOS[k]?.nombre.replace(/ (existente|proyectado)$/i, '') || 'Elemento';
    const ref = String(el.referencia || '').trim();
    const trafo = `${k === 'banco' ? 'Banco de transformadores' : 'Transformador'}${ref ? ` ${ref}` : ''}`;
    const trafoMin = `${k === 'banco' ? 'banco de transformadores' : 'transformador'}${ref ? ` ${ref}` : ''}`;
    if (accion === 'trasladar') {
      // "Trasladar poste P5 6.5 m" (los metros con escala y el lugar marcado)
      const m = metrosTraslado(el, d.escala);
      texto = `Trasladar ${esPoste(k) ? 'poste' : esTrafo(k) ? trafoMin : nombre.toLowerCase()}${pt ? ` ${pt}` : ''}${m !== null ? ` ${fmt(m)} m` : ''}`;
    } else if (r && esPoste(k) && (r.altura !== undefined || r.estructuras)) {
      // "Cambiar poste 35' con RS3 por 40' con TS3 (P2)"
      const nuevo = { altura: r.altura !== undefined ? r.altura : el.altura, estructuras: r.estructuras || el.estructuras };
      texto = `Cambiar poste${datos ? ` ${datos}` : ''} por ${datosPoste(nuevo) || 'otro'}${pt ? ` (${pt})` : ''}`;
    } else if (r && esTrafo(k) && r.trafos) texto = `Cambiar ${trafoMin}${kvaTexto(el.trafos) ? ` ${kvaTexto(el.trafos)}` : ''} por ${kvaTexto(r.trafos)}${r.unidad ? ` (${r.unidad})` : ''}${pt ? ` en ${pt}` : ''}${r.tap ? `, dejar en ${textoTapDe(r.tap)}` : ''}`;
    else if (esPoste(k)) texto = `Poste ${datos}${pt ? ` (${pt})` : ''}`.replace(/\s+/g, ' ').trim();
    else if (esTrafo(k)) texto = `${trafo}${kvaTexto(el.trafos) ? ` ${kvaTexto(el.trafos)}` : ''}${el.unidad ? ` (${el.unidad})` : ''}${pt ? ` en ${pt}` : ''}${accion === 'instalar' && el.tap ? `, dejar en ${textoTapDe(el.tap)}` : ''}`;
    else texto = `${nombre}${pt ? ` en ${pt}` : ''}`;
    if (el.detalleAccion) texto += `: ${el.detalleAccion}`;
    // Marca abajo a la derecha del símbolo (arriba suele ir su etiqueta); en un traslado, junto a su lugar nuevo
    const [cx, cy] = trasladoDe(el) || centro(el); const s = 30 * el.escala;
    return { id: el.id, accion, texto, cantidad: '1 u', ancla: [cx + s * 1.45, cy + s * 1.45] };
  }
  // Tramo: entre los puntos de sus extremos, con el conductor y los metros
  const a = nombreEn(d.elementos, el.puntos[0], tol); const b = nombreEn(d.elementos, el.puntos[el.puntos.length - 1], tol);
  const tramo = el.tramo === 'acometida' ? 'Acometida' : /^mt/.test(el.tramo) ? 'Red MT' : el.tramo === 'retirar' ? 'Red' : 'Red BT';
  const cond = conductorDe(el);
  // Reemplazo con el conductor nuevo elegido: "Cambiar conductor #4 ACSR por #2 Triplex"
  const nuevo = reemplazoDe(el)?.conductor ? nombreConductor(reemplazoDe(el).conductor) : '';
  const base = nuevo ? `Cambiar ${el.tramo === 'acometida' ? 'acometida' : 'conductor'}${cond ? ` ${cond}` : ''} por ${nuevo}` : accion === 'retirar' ? `Conductor${cond ? ` ${cond}` : ''}` : `${tramo}${cond ? ` ${cond}` : ''}`;
  let texto = base;
  if (a && b) texto += `, ${a}–${b}`;
  if (el.detalleAccion) texto += `: ${el.detalleAccion}`;
  const m = metrosTramo(el, d.escala);
  // Marca junto al vano más largo, hacia afuera de la línea
  let mejor = 1; let largo = -1;
  for (let i = 1; i < el.puntos.length; i++) { const l = Math.hypot(el.puntos[i][0] - el.puntos[i - 1][0], el.puntos[i][1] - el.puntos[i - 1][1]); if (l > largo) { largo = l; mejor = i; } }
  const [x0, y0] = el.puntos[mejor - 1] || el.puntos[0]; const [x1, y1] = el.puntos[mejor] || el.puntos[0];
  const L = Math.hypot(x1 - x0, y1 - y0) || 1; const sep = 34 * tol / 12;
  let nx = -(y1 - y0) / L; let ny = (x1 - x0) / L; if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
  return { id: el.id, accion, texto, cantidad: m !== null ? `${fmt(m)} m` : el.tramo === 'acometida' ? '1 u' : '— m', metros: m, ancla: [(x0 + x1) / 2 + nx * sep, (y0 + y1) / 2 + ny * sep],
    tramo: { clave: `${accion}|${el.tramo}|${cond}|${nuevo}|${el.detalleAccion || ''}`, a: el.puntos[0], b: el.puntos[el.puntos.length - 1], na: a, nb: b, largo, base, detalle: el.detalleAccion || '' } };
}
// Los tramos seguidos con el mismo trabajo (acción, tipo y conductor) salen como uno solo: "Red BT #2 Triplex, P1–P3"
function juntarTramos(lista, tol) {
  const out = []; const usados = new Set();
  const toca = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
  lista.forEach((t, i) => {
    if (usados.has(i)) return;
    if (!t.tramo) { out.push(t); return; }
    const grupo = [t]; usados.add(i);
    let crecio = true;
    while (crecio) {
      crecio = false;
      lista.forEach((u, j) => {
        if (usados.has(j) || !u.tramo || u.tramo.clave !== t.tramo.clave) return;
        if (grupo.some(g => toca(g.tramo.a, u.tramo.a) || toca(g.tramo.a, u.tramo.b) || toca(g.tramo.b, u.tramo.a) || toca(g.tramo.b, u.tramo.b))) { grupo.push(u); usados.add(j); crecio = true; }
      });
    }
    if (grupo.length === 1) { out.push(t); return; }
    // Extremos de la cadena: los que no tocan a otro tramo del grupo
    const puntas = grupo.flatMap(g => [[g.tramo.a, g.tramo.na], [g.tramo.b, g.tramo.nb]]).filter(([p], k, todos) => todos.filter(([q]) => toca(p, q)).length === 1);
    const nombres = puntas.map(([, n]) => n);
    const metros = grupo.every(g => g.metros !== null && g.metros !== undefined) ? grupo.reduce((a, g) => a + g.metros, 0) : null;
    const largo = grupo.reduce((m, g) => (g.tramo.largo > m.tramo.largo ? g : m), grupo[0]);
    let texto = t.tramo.base;
    if (nombres.length === 2 && nombres.every(Boolean)) texto += `, ${nombres[0]}–${nombres[1]}`; else if (nombres.length > 2 && nombres.every(Boolean)) texto += `, entre ${enumerar(nombres.sort(ordenPunto))}`;
    if (t.tramo.detalle) texto += `: ${t.tramo.detalle}`;
    out.push({ ...t, texto, metros, cantidad: metros !== null ? `${fmt(metros)} m` : '— m', ancla: largo.ancla, ids: grupo.map(g => g.id) });
  });
  return out;
}

const tolDe = d => 12 * Math.max(1, (d.fondo?.w || 1600) / 1600);
// Trabajos agregados a un punto, transformador, usuario o tramo (domain/obras.js)
function trabajosObras(d, tol) {
  return d.elementos.filter(e => e.obras?.length).flatMap(el => el.obras.filter(o => OBRAS[o.k]).map((o, i) => {
    const t = textoObra(o, el, d, tol); let ancla;
    if (el.tipo === 'polilinea') { const k = Math.max(1, Math.round((el.puntos.length - 1) / 2)); const [a, b] = [el.puntos[k - 1], el.puntos[k]]; ancla = [(a[0] + b[0]) / 2 + 26, (a[1] + b[1]) / 2 + 26]; } else { const [x, y] = centro(el); const s = 30 * el.escala; ancla = [x - s * 1.45 - i * 8, y + s * 1.45 + i * 40]; }
    return { id: `${el.id}:${o.id}`, el: el.id, accion: OBRAS[o.k].accion, texto: t.texto, cantidad: t.cantidad, bdi: t.bdi, ancla };
  }));
}
// En el orden en que se hacen y en que van en los memos: seccionar, postes, red, transformadores, ajustes y lo demás
const ORDEN = { seccionar: 0, ajustar: 4, mantener: 5 };
const rango = (t, d) => { if (t.accion in ORDEN) return ORDEN[t.accion]; if (t.tramo) return 2; const e = d.elementos.find(x => x.id === (t.el || t.id)); return t.el ? 5 : esPoste(e?.simbolo) ? 1 : esTrafo(e?.simbolo) ? 3 : 4; };
const enOrden = (l, d) => l.map((t, i) => [t, rango(t, d), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(([t]) => t);
const automaticos = (d, tol) => enOrden([...juntarTramos(d.elementos.filter(conAccion).map(el => trabajoDe(el, d, tol)).filter(Boolean), tol), ...trabajosObras(d, tol)], d);
// Trabajos a ejecutar, numerados: los de los elementos (con las correcciones de la lámina) y luego los escritos a mano
export function trabajos(d) {
  const l = d.lamina || {}; const tol = 12 * Math.max(1, (d.fondo?.w || 1600) / 1600);
  const cambios = l.trabajos || {};
  const auto = automaticos(d, tol)
    .filter(t => !cambios[t.id]?.oculto)
    .map(t => ({ ...t, auto: { texto: t.texto, cantidad: t.cantidad }, texto: cambios[t.id]?.texto || t.texto, cantidad: cambios[t.id]?.cantidad || t.cantidad }));
  const extra = (l.trabajosExtra || []).filter(t => String(t.texto || '').trim()).map((t, i) => ({ id: `extra${i}`, extra: i, accion: ACCIONES[t.accion] ? t.accion : 'instalar', texto: t.texto, cantidad: t.cantidad || '' }));
  return [...auto, ...extra].map((t, i) => ({ ...t, n: i + 1 }));
}
// Trabajos que se quitaron de la lista (para volver a ponerlos)
export function trabajosOcultos(d) {
  const tol = 12 * Math.max(1, (d.fondo?.w || 1600) / 1600); const cambios = d.lamina?.trabajos || {};
  return automaticos(d, tol).filter(t => cambios[t.id]?.oculto);
}

// Cantidades de obra: postes por altura, estructuras, transformadores por kVA, conductor por calibre, retiros y traslados
export function cantidades(d) {
  const filas = new Map();
  const sumar = (k, ud, n) => { const x = filas.get(k) || { material: k, unidad: ud, cantidad: 0, incompleto: false }; if (n === null) x.incompleto = true; else x.cantidad += n; filas.set(k, x); };
  // Lo que se instala sale con los datos nuevos (lo elegido en "Se cambia por"); lo que se retira, con los de hoy
  d.elementos.filter(conAccion).forEach(hoy => {
    const acc = accionDe(hoy); if (!acc) return;
    const el = conReemplazo(hoy);
    if (acc === 'seccionar') {
      sumar('Seccionamiento de red BT', 'u', 1);
      const poste = posteEn(d.elementos, el, tolDe(d));
      if (conEstructuraCorte(poste, el)) estructurasCorte(poste.estructuras).despues.forEach(c => sumar(`Estructura ${c}`, 'u', 1));
      return;
    }
    if (el.tipo === 'simbolo') {
      const k = el.simbolo;
      if (esPoste(k)) {
        if (acc === 'instalar' || acc === 'reemplazar') {
          sumar(el.altura ? `Poste de ${el.altura}'` : 'Poste (sin altura)', 'u', 1);
          (el.estructuras || []).forEach(c => sumar(`Estructura ${c}`, 'u', 1));
        }
        if (acc === 'retirar' || acc === 'reemplazar') sumar('Retiro de poste', 'u', 1);
        if (acc === 'trasladar') sumar('Traslado de poste', 'u', 1);
      } else if (esTrafo(k)) {
        const lista = (el.trafos || []).filter(Boolean);
        if (acc === 'instalar' || acc === 'reemplazar') (lista.length ? lista : ['']).forEach(kva => sumar(kva ? `Transformador ${kva} kVA` : 'Transformador', 'u', 1));
        if (acc === 'retirar' || acc === 'reemplazar') sumar('Retiro de transformador', 'u', (hoy.trafos || []).filter(Boolean).length || 1);
        if (acc === 'trasladar') sumar('Traslado de transformador', 'u', lista.length || 1);
      } else {
        const nom = SIMBOLOS[k]?.nombre.replace(/ (existente|proyectado)$/i, '') || 'Elemento';
        sumar(acc === 'instalar' ? nom : `${ACCIONES[acc].nombre} ${nom.toLowerCase()}`, 'u', 1);
      }
      return;
    }
    // Tramos: metros por conductor (por vano, por si cambia el calibre)
    const porConductor = new Map();
    for (let i = 1; i < el.puntos.length; i++) {
      const c = conductorDe(el, i) || 'sin calibre'; const m = metrosVano(el, i, d.escala);
      porConductor.set(c, porConductor.get(c) === null || m === null ? null : (porConductor.get(c) || 0) + m);
    }
    const acometida = el.tramo === 'acometida';
    porConductor.forEach((m, c) => {
      if (acometida) { sumar(acc === 'trasladar' ? 'Traslado de acometida' : acc === 'retirar' ? 'Retiro de acometida' : 'Acometida nueva', 'u', 1); return; }
      if (acc === 'instalar' || acc === 'reemplazar') sumar(`Conductor ${c}`, 'm', m);
      if (acc === 'retirar') sumar(`Retiro de conductor ${c}`, 'm', m);
      if (acc === 'trasladar') sumar(`Traslado de red ${c}`, 'm', m);
    });
    // Reemplazo: el conductor de hoy también se retira
    if (acc === 'reemplazar' && !acometida) for (let i = 1; i < hoy.puntos.length; i++) sumar(`Retiro de conductor ${conductorDe(hoy, i) || 'sin calibre'}`, 'm', metrosVano(hoy, i, d.escala));
  });
  const orden = x => (/^Poste/.test(x) ? 0 : /^Transformador|^Banco/.test(x) ? 1 : /^Estructura/.test(x) ? 2 : /^Conductor|^Acometida nueva/.test(x) ? 3 : /^Retiro/.test(x) ? 4 : 5);
  return [...filas.values()].sort((a, b) => orden(a.material) - orden(b.material) || a.material.localeCompare(b.material))
    .map(f => ({ ...f, texto: f.incompleto && !f.cantidad ? `— ${f.unidad}` : `${fmt(f.cantidad)}${f.incompleto ? '+' : ''} ${f.unidad}` }));
}

// ── BDI ── la tabla de los memos: qué se retira (R), qué se retira y se vuelve a instalar (IR) y qué se instala nuevo (I),
// con sus puntos y cantidades. Sale de lo dibujado; se corrige en la app (lamina.bdi y lamina.bdiExtra).
// Fila: { clave, nom, placa, r: { pts, n }, ir, i } (n: número o null si falta un dato)
const calibreCorto = c => { const m = /^#(\d+\/0)$/.exec(String(c || '')); return m ? m[1] : c; };
const cable = c => [c?.tipo, calibreCorto(c?.calibre)].filter(Boolean).join(' ');
const ordenPunto = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
export function filasBDI(d) {
  const tol = tolDe(d); const E = d.elementos; const filas = []; const pto = el => nombreEnPunto(E, centro(el), tol);
  const poner = (nom, { placa = '', junta = true, ...cols } = {}) => {
    let f = junta && filas.find(x => x.nom === nom && x.placa === placa); if (!f) { f = { clave: `${nom}|${placa}`, nom, placa }; filas.push(f); }
    ['r', 'ir', 'i'].forEach(k => { if (!cols[k]) return; const q = f[k] || { pts: [], n: 0 }; const [pts, n] = cols[k]; q.pts = [...new Set([...q.pts, ...pts.filter(Boolean)])].sort(ordenPunto); q.n = n === null || q.n === null ? null : q.n + n; f[k] = q; });
  };
  const tocados = new Set(); const activos = E.filter(e => (conAccion(e) && accionDe(e)) || e.obras?.length);
  // 1. Apertura de los transformadores de hoy en las redes que se tocan (así empieza la BDI en todos los memos)
  const redes = redesBT(elementosActuales(E), d.escala, tol);
  activos.forEach(e => { const ps = e.tipo === 'polilinea' ? e.puntos : [centro(e)]; redes.forEach(r => { if (r.trafo && r.tramos.some(t => t.puntos.some(p => ps.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol)))) tocados.add(String(r.trafo.referencia || '').trim()); }); });
  const placas = [...tocados].filter(Boolean).sort(); if (placas.length) poner(`Apertura del ${enumerar(placas)} (validar y aperturar CT aguas arriba)`, { placa: placas.join(', ') });
  // 2. Seccionamientos, con el cambio de estructura del poste
  E.filter(esCorte).forEach(c => { const p = pto(c); poner(`Seccionar red BT${p ? ` en ${p}` : ''}`, { r: [[p], 1] }); const poste = posteEn(E, c, tol); if (conEstructuraCorte(poste, c)) { const x = estructurasCorte(poste.estructuras); x.antes.forEach(s => poner(`Remover ${s}`, { r: [[p], 1] })); x.despues.forEach(s => poner(`Instalar ${s}`, { i: [[p], 1] })); } });
  // 3. Postes con sus estructuras
  const poste = (e, de) => `poste${e.material ? ` de ${e.material.toLowerCase()}` : ''}${de ? ` de ${de} ft` : ''}`;
  E.filter(e => e.tipo === 'simbolo' && esPoste(e.simbolo)).forEach(e => {
    const a = accionDe(e); if (!a) return; const p = pto(e); const n = conReemplazo(e);
    if (a === 'retirar' || a === 'reemplazar') { poner(`Remover ${poste(e, e.altura)}`, { r: [[p], 1] }); (e.estructuras || []).forEach(s => poner(`Remover ${s}`, { r: [[p], 1] })); }
    if (a === 'instalar' || a === 'reemplazar') { poner(`Instalar ${poste(n, n.altura)}`, { i: [[p], 1] }); (n.estructuras || []).forEach(s => poner(`Instalar ${s}`, { i: [[p], 1] })); }
    if (a === 'trasladar') poner(`Reubicar ${poste(e, e.altura)}`, { r: [[p], 1], ir: [[p], 1] });
  });
  // 4. Conductor: fases y neutro por separado (metros × número de fases)
  E.filter(e => e.tipo === 'polilinea' && e.tramo !== 'acometida' && accionDe(e)).forEach(e => {
    const a = accionDe(e); const pts = puntosDeTramo(e, E, tol); const mt = /^mt/.test(e.tramo);
    const linea = (verbo, t, col) => {
      for (let i = 1; i < t.puntos.length; i++) { const m = metrosVano(e, i, d.escala); const c = conductorVano(t, i); const trenzado = /plex/i.test(c?.tipo || ''); const n = trenzado || mt ? 1 : Number(t.fases) || 1; poner(`${verbo} cable ${cable(c) || '(sin calibre)'}${mt ? ', red MT' : !trenzado && t.fases ? `, ${t.fases} ${Number(t.fases) === 1 ? 'fase' : 'fases'}` : ''}`, { [col]: [pts, m === null ? null : m * n] }); }
      if (cable(t.neutro)) { let m = 0; for (let i = 1; i < e.puntos.length; i++) { const x = metrosVano(e, i, d.escala); m = x === null || m === null ? null : m + x; } poner(`${verbo} neutro ${cable(t.neutro)}`, { [col]: [pts, m] }); }
    };
    if (a === 'retirar' || a === 'reemplazar') linea('Remover', e, 'r');
    if (a === 'instalar' || a === 'reemplazar') { const n = conReemplazo(e); linea('Instalar', { ...n, neutro: e.reemplazo?.neutro || (a === 'instalar' ? e.neutro : null), calibres: a === 'reemplazar' ? undefined : n.calibres }, 'i'); }
    // Al cambiar el conductor, las acometidas del tramo se retiran y se vuelven a instalar
    if (a === 'reemplazar') { const s = sumaAcometidas(Object.values(e.acometidas || {})); if (s.a + s.b) poner('RI acometidas 120 V', { r: [pts, s.a + s.b], ir: [pts, s.a + s.b] }); if (s.d) poner('RI acometidas 240 V', { r: [pts, s.d], ir: [pts, s.d] }); }
  });
  // 5. Transformadores
  E.filter(conTrafo).forEach(e => {
    const a = accionDe(e); if (!a) return; const p = pto(e); const ref = String(e.referencia || '').trim(); const n = conReemplazo(e); const kva = t => (t || []).filter(Boolean); const u = x => x.unidad || 'transformador'; const cada = (l, f) => (l.length ? l : ['']).forEach(f);
    if (a === 'retirar' || a === 'reemplazar') cada(kva(e.trafos), k => poner(`Remover ${u(e)}${k ? ` de ${k} kVA` : ''}`, { placa: ref, r: [[p], 1] }));
    if (a === 'instalar' || a === 'reemplazar') cada(kva(n.trafos), k => poner(`Instalar ${u(n)}${k ? ` de ${k} kVA` : ''}${n.tap && (a === 'instalar' || e.reemplazo?.tap) ? `, dejar en ${textoTapDe(n.tap)}` : ''}`, { i: [[p], 1] }));
    if (a === 'trasladar') { const t = trasladoDe(e); const q = t && nombreEnPunto(E, t, tol); cada(kva(e.trafos), k => poner(`Reubicar ${u(e)}${k ? ` de ${k} kVA` : ''}`, { placa: ref, r: [[p], 1], ir: [[q || p], 1] })); }
  });
  // 6. Los demás trabajos (TAP, poda, fase, tierra, acometida…)
  E.filter(e => e.obras?.length).flatMap(e => e.obras.filter(o => OBRAS[o.k]).map(o => ({ e, o }))).sort((a, b) => (OBRAS[a.o.k].accion !== 'ajustar') - (OBRAS[b.o.k].accion !== 'ajustar')).forEach(({ e, o }) => { const { bdi } = textoObra(o, e, d, tol); const cols = {}; ['r', 'ir', 'i'].forEach(k => { if (bdi[k] !== undefined) cols[k] = [bdi.pts, bdi[k]]; }); poner(bdi.nom, { placa: bdi.junta ? '' : bdi.placa, junta: true, ...cols }); });
  const l = d.lamina || {}; const cambios = l.bdi || {}; const celda = c => (c ? { pts: enumerar(c.pts), n: c.n === null ? '' : String(Math.round(c.n * 10) / 10) } : { pts: '', n: '' });
  const auto = filas.map(f => ({ clave: f.clave, nom: f.nom, placa: f.placa, r: celda(f.r), ir: celda(f.ir), i: celda(f.i), falta: ['r', 'ir', 'i'].some(k => f[k] && f[k].n === null) }));
  const con = f => { const c = cambios[f.clave]; return c ? { ...f, ...c, r: { ...f.r, ...c.r }, ir: { ...f.ir, ...c.ir }, i: { ...f.i, ...c.i }, tocada: true } : f; };
  return { filas: [...auto.filter(f => !cambios[f.clave]?.oculto).map(con), ...(l.bdiExtra || []).map((f, k) => ({ clave: `extra${k}`, extra: k, nom: '', placa: '', ...f, r: { pts: '', n: '', ...f.r }, ir: { pts: '', n: '', ...f.ir }, i: { pts: '', n: '', ...f.i } }))], ocultas: auto.filter(f => cambios[f.clave]?.oculto) };
}

// Cifras del encabezado: trabajos, metros de red nueva, postes nuevos y kVA que se agregan
export function cifras(d, lista = trabajos(d)) {
  let red = 0; let redOk = false; let postes = 0; const kva = [];
  d.elementos.filter(conAccion).forEach(el => {
    const acc = accionDe(el);
    if (el.tipo === 'polilinea' && el.tramo !== 'acometida' && (acc === 'instalar' || acc === 'reemplazar')) { const m = metrosTramo(el, d.escala); if (m !== null) { red += m; redOk = true; } }
    if (el.tipo === 'simbolo' && esPoste(el.simbolo) && (acc === 'instalar' || acc === 'reemplazar')) postes++;
    if (el.tipo === 'simbolo' && esTrafo(el.simbolo) && acc === 'instalar') kva.push(...(el.trafos || []).filter(Boolean).map(Number).filter(n => n > 0));
    // Cambio de transformador: lo que se agrega (kVA nuevos menos los de hoy)
    const r = reemplazoDe(el); const suma = t => (t || []).map(Number).filter(n => n > 0).reduce((a, b) => a + b, 0);
    if (el.tipo === 'simbolo' && esTrafo(el.simbolo) && r?.trafos && suma(r.trafos) > suma(el.trafos)) kva.push(suma(r.trafos) - suma(el.trafos));
  });
  const out = [['Trabajos', String(lista.length)]];
  if (redOk) out.push(['Red nueva', `${fmt(red)} m`]);
  if (postes) out.push(['Postes nuevos', String(postes)]);
  if (kva.length) out.push(['Transformador', `+${fmt(kva.reduce((a, b) => a + b, 0))} kVA`]);
  return out;
}

// Elementos con los colores de la lámina de propuesta (existente gris, nuevo turquesa, a retirar rojo)
function conPaleta(elementos) {
  return elementos.map(el => {
    const acc = accionDe(el);
    if (el.tipo === 'polilinea' && el.tramo !== 'acometida') return { ...el, colorRed: acc === 'retirar' ? PALETA.retirar : acc === 'instalar' || acc === 'reemplazar' ? PALETA.nuevo : PALETA.existente };
    if (el.tipo === 'simbolo' && SIMBOLOS[el.simbolo]?.grupo === 'red' && (acc === 'instalar' || acc === 'reemplazar')) return { ...el, color: PALETA.nuevo };
    return el;
  });
}
// Situación actual: sin lo nuevo (ni sus etiquetas de punto proyectado) y lo que se retira o cambia, como existe hoy
export function elementosActuales(elementos) {
  const nuevos = elementos.filter(el => conAccion(el) && accionDe(el) === 'instalar');
  // (si en ese lugar ya hay un poste o transformador de hoy, su nombre se queda)
  const quedan = elementos.filter(el => el.tipo === 'simbolo' && SIMBOLOS[el.simbolo]?.grupo === 'red' && !nuevos.includes(el) && !esCorte(el)).map(centro);
  const puntas = nuevos.flatMap(el => (el.tipo === 'simbolo' && !quedan.some(([x, y]) => Math.hypot(centro(el)[0] - x, centro(el)[1] - y) < 3) ? [centro(el)] : []));
  const enNuevo = e => e.tipo === 'etiqueta' && (e.estilo === 'proyectado' || puntas.some(([x, y]) => Math.hypot(e.tx - x, e.ty - y) < 3));
  // Acometidas que salen de un poste nuevo (p. ej. la trasladada) tampoco existen hoy
  const deNuevo = el => el.tipo === 'polilinea' && el.tramo === 'acometida' && el.puntos.some(([px, py]) => puntas.some(([x, y]) => Math.hypot(px - x, py - y) < 3));
  // Hoy no hay corte: la red seccionada se ve como una sola (con su color y nombre de antes)
  return elementos.filter(el => !nuevos.includes(el) && !enNuevo(el) && !deNuevo(el) && !esCorte(el)).map(el => {
    if (!conAccion(el)) return el;
    const { detalleAccion, reemplazo, traslado, redAntes, ...sinDetalle } = el;
    const r = { ...sinDetalle, accion: 'existente' };
    if (redAntes) { delete r.colorRed; delete r.nombreRed; if (redAntes.colorRed) r.colorRed = redAntes.colorRed; if (redAntes.nombreRed) r.nombreRed = redAntes.nombreRed; }
    if (el.tipo === 'polilinea' && el.tramo === 'retirar') r.tramo = 'bt';
    return r;
  });
}

// ── SVG de las láminas ──
function partirTexto(texto, max) {
  const out = []; let linea = '';
  String(texto || '').split(/\s+/).forEach(p => { if ((linea + ' ' + p).trim().length > max && linea) { out.push(linea); linea = p; } else linea = (linea + ' ' + p).trim(); });
  if (linea) out.push(linea);
  return out;
}
const T = (x, y, t, { tam = 13, peso = 400, color = '#0f172a', anc = 'start', esp = 0 } = {}) => `<text x="${r1(x)}" y="${r1(y)}" font-family="${FUENTE}" font-size="${tam}" font-weight="${peso}" fill="${color}" text-anchor="${anc}"${esp ? ` letter-spacing="${esp}"` : ''}>${esc(t)}</text>`;

// Marcas numeradas de los trabajos sobre el plano (en unidades del dibujo)
function marcas(lista, w) {
  const k = w / 1600; const r = 21 * k;
  return lista.filter(t => t.ancla).map(t => { const [x, y] = t.ancla; return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="#0f172a" stroke="#ffffff" stroke-width="${r1(4 * k)}"/><text x="${r1(x)}" y="${r1(y + 7 * k)}" text-anchor="middle" font-family="${FUENTE}" font-size="${r1(20 * k)}" font-weight="800" fill="#ffffff">${t.n}</text>`; }).join('');
}
// Marca X roja sobre los símbolos que se retiran o se reemplazan
function equis(elementos, w) {
  const k = w / 1600;
  return elementos.filter(el => el.tipo === 'simbolo' && ['retirar', 'reemplazar'].includes(accionDe(el))).map(el => {
    const [x, y] = centro(el); const s = 30 * el.escala * 0.95;
    return `<g stroke="${PALETA.retirar}" stroke-width="${r1(5 * k)}" stroke-linecap="round"><line x1="${r1(x - s)}" y1="${r1(y - s)}" x2="${r1(x + s)}" y2="${r1(y + s)}"/><line x1="${r1(x + s)}" y1="${r1(y - s)}" x2="${r1(x - s)}" y2="${r1(y + s)}"/></g>`;
  }).join('');
}
// Plano en una tarjeta (x, y, ancho, alto): el dibujo encajado sin deformar, con fondo tipo mapa si no hay imagen
// Lo que ocupa el dibujo: se acerca a lo dibujado para que llene la tarjeta (la imagen de fondo se recorta igual)
export function encuadre(d, elementos, { limpio = false } = {}) {
  const p = svgLamina({ ...d, elementos: [], lamina: { ...(d.lamina || {}), activa: false } });
  if (!elementos.length) return { x: 0, y: 0, w: p.w, h: p.h };
  // En el estilo de presentación las etiquetas van junto a su punto: cuenta solo la red (y deja aire para los rótulos)
  const base = limpio ? elementos.filter(e => e.tipo === 'polilinea' || e.tipo === 'simbolo').concat(elementos.filter(e => e.tipo === 'etiqueta').map(e => ({ tipo: 'linea', x1: e.tx, y1: e.ty, x2: e.tx, y2: e.ty }))) : elementos;
  const cajas = base.map(caja).filter(c => Number.isFinite(c.x) && Number.isFinite(c.y));
  if (!cajas.length) return { x: 0, y: 0, w: p.w, h: p.h };
  const x0 = Math.min(...cajas.map(c => c.x)); const y0 = Math.min(...cajas.map(c => c.y));
  const x1 = Math.max(...cajas.map(c => c.x + c.w)); const y1 = Math.max(...cajas.map(c => c.y + c.h));
  const m = Math.max(x1 - x0, y1 - y0) * (limpio ? 0.14 : 0.07) + 40;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + m * 2, h: y1 - y0 + m * 2 };
}
function tarjetaPlano(d, elementos, { x, y, w, h, id, extra = '', vista, limpio = false, lista = [] }) {
  const v = vista || encuadre(d, elementos, { limpio });
  // Estilo de presentación: la red redibujada a tamaño de hoja (letras y grosores fijos, etiquetas sin cajas)
  if (limpio) return `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/></clipPath></defs>
    <g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PALETA.fondo}"/>${planoLimpio(d, elementos, { x, y, w, h, vista: v, accion: accionDe, marcas: lista })}</g>`;
  const p = svgLamina({ ...d, elementos, sel: null, lamina: { ...(d.lamina || {}), activa: false } });
  const fondo = d.fondo ? p.fondo : '';
  return `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/></clipPath></defs>
    <g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PALETA.fondo}"/>
    <svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${r1(v.x)} ${r1(v.y)} ${r1(v.w)} ${r1(v.h)}" preserveAspectRatio="xMidYMid meet">${fondo}${p.capa}${extra}</svg></g>`;
}
// Conductor que se cambia: el viejo en rojo punteado al lado del nuevo
function reemplazos(elementos, w) {
  const k = w / 1600; const sep = 9 * k;
  return elementos.filter(el => el.tipo === 'polilinea' && accionDe(el) === 'reemplazar' && el.puntos.length > 1).map(el => {
    const d = el.puntos.map(([px, py], i) => {
      const [ax, ay] = el.puntos[Math.max(0, i - 1)]; const [bx, by] = el.puntos[Math.min(el.puntos.length - 1, i + 1)];
      const L = Math.hypot(bx - ax, by - ay) || 1; return `${i ? 'L' : 'M'}${r1(px - ((by - ay) / L) * sep)} ${r1(py + ((bx - ax) / L) * sep)}`;
    }).join(' ');
    return `<path d="${d}" fill="none" stroke="${PALETA.retirar}" stroke-width="${r1(3 * k)}" stroke-dasharray="${r1(10 * k)} ${r1(8 * k)}"/>`;
  }).join('');
}
// Leyenda flotante (solo lo que aparece) y escala gráfica
function leyendaFlotante(elementos, { x, y, conMarca, limpio = false }) {
  const items = [];
  const hay = f => elementos.some(f);
  // Lo existente, una entrada por red (con su color y su nombre si se le pusieron); si es una sola sin nombre, "Existente"
  const redes = [];
  elementos.filter(e => e.tipo === 'polilinea' && e.tramo !== 'acometida' && e.tramo !== 'retirar' && !accionDe(e)).forEach(e => {
    const color = limpio && e.colorRed ? e.colorRed : PALETA.existente; const nombre = String(e.nombreRed || '').trim();
    if (!redes.some(r => r.color === color && r.nombre === nombre)) redes.push({ color, nombre });
  });
  const variasRedes = redes.length > 1;
  redes.forEach(r => items.push(['linea', r.color, r.nombre || (variasRedes ? `Existente${r.color !== PALETA.existente ? '' : ' (sin nombre)'}` : 'Existente')]));
  // Lo nuevo de una red con nombre lo dice (sigue en turquesa)
  const nuevasConNombre = [...new Set(elementos.filter(e => e.tipo === 'polilinea' && ['instalar', 'reemplazar'].includes(accionDe(e)) && String(e.nombreRed || '').trim()).map(e => e.nombreRed.trim()))];
  if (hay(e => e.tipo === 'polilinea' && ['instalar', 'reemplazar'].includes(accionDe(e)))) items.push(['gruesa', PALETA.nuevo, nuevasConNombre.length === 1 ? `Nuevo · ${nuevasConNombre[0]}` : 'Nuevo']);
  if (hay(e => e.tipo === 'polilinea' && accionDe(e) === 'retirar')) items.push(['guion', PALETA.retirar, 'Se retira']);
  if (hay(e => e.tipo === 'polilinea' && e.tramo === 'acometida')) items.push(['punteada', '#0f172a', 'Acometida']);
  simbologiaUsada(elementos).filter(s => s.clase === 'simbolo').forEach(s => items.push(['simbolo', s.color, s.nombre, s.simbolo]));
  if (hay(e => e.tipo === 'simbolo' && ['retirar', 'reemplazar'].includes(accionDe(e)))) items.push(['equis', PALETA.retirar, 'Se retira / cambia']);
  if (conMarca) items.push(['marca', '#0f172a', 'Trabajo']);
  if (!items.length) return '';
  const cols = 3; const anchoCol = 192; const filas = Math.ceil(items.length / cols); const W = cols * anchoCol + 20; const H = filas * 24 + 18;
  let s = `<rect x="${x}" y="${y - H}" width="${W}" height="${H}" rx="12" fill="#ffffff" fill-opacity="0.95"/>`;
  items.forEach(([tipo, color, nombre, sim], i) => {
    const cx = x + 14 + (i % cols) * anchoCol; const cy = y - H + 21 + Math.floor(i / cols) * 24;
    if (tipo === 'linea') s += `<line x1="${cx}" y1="${cy}" x2="${cx + 30}" y2="${cy}" stroke="${color}" stroke-width="3"/>`;
    else if (tipo === 'gruesa') s += `<line x1="${cx}" y1="${cy}" x2="${cx + 30}" y2="${cy}" stroke="${color}" stroke-width="5"/>`;
    else if (tipo === 'guion') s += `<line x1="${cx}" y1="${cy}" x2="${cx + 30}" y2="${cy}" stroke="${color}" stroke-width="2.5" stroke-dasharray="6 5"/>`;
    else if (tipo === 'punteada') s += `<line x1="${cx}" y1="${cy}" x2="${cx + 30}" y2="${cy}" stroke="${color}" stroke-width="1.6" stroke-dasharray="3 3"/>`;
    else if (tipo === 'simbolo' && limpio) s += simboloLimpio(sim, cx + 15, cy + (sim === 'usuario' ? 8 : 0), { nuevo: /_nuevo$/.test(sim), color: SIMBOLOS[sim].color }, sim === 'usuario' ? 0.75 : 1);
    else if (tipo === 'simbolo') s += `<g transform="translate(${cx + 6} ${cy - 9}) scale(0.3)" color="${color}" stroke="${color}" stroke-width="3" fill="none">${SIMBOLOS[sim].svg}</g>`;
    else if (tipo === 'equis') s += `<g stroke="${color}" stroke-width="2.5" stroke-linecap="round"><line x1="${cx + 8}" y1="${cy - 7}" x2="${cx + 22}" y2="${cy + 7}"/><line x1="${cx + 22}" y1="${cy - 7}" x2="${cx + 8}" y2="${cy + 7}"/></g>`;
    else s += `<circle cx="${cx + 15}" cy="${cy}" r="9" fill="#0f172a"/><text x="${cx + 15}" y="${cy + 4}" text-anchor="middle" font-family="${FUENTE}" font-size="10" font-weight="800" fill="#fff">1</text>`;
    s += T(cx + 40, cy + 4.5, nombre.length > 24 ? nombre.slice(0, 23) + '…' : nombre, { tam: 12.5, peso: 500 });
  });
  return s;
}
function escalaGrafica(d, { x, y, factor }) {
  if (!d.escala) return '';
  // factor: px de la lámina por px del dibujo
  const opciones = [5, 10, 20, 25, 50, 100, 200, 500]; const maxPx = 120;
  const largo = opciones.filter(m => (m / d.escala) * factor <= maxPx).pop(); if (!largo) return '';
  const px = (largo / d.escala) * factor; const W = px + 150;
  let s = `<rect x="${x - W}" y="${y - 36}" width="${W}" height="36" rx="10" fill="#ffffff" fill-opacity="0.95"/>`;
  s += T(x - W + 12, y - 13, 'Escala', { tam: 12, peso: 700 });
  for (let i = 0; i < 4; i++) s += `<rect x="${r1(x - W + 62 + (px / 4) * i)}" y="${y - 21}" width="${r1(px / 4)}" height="6" fill="${i % 2 ? '#ffffff' : '#0f172a'}" stroke="#0f172a" stroke-width="1"/>`;
  return s + T(x - 12, y - 13, `${largo} m`, { tam: 12, peso: 700, anc: 'end' });
}
const norte = (x, y) => `<circle cx="${x}" cy="${y}" r="24" fill="#ffffff"/><path d="M${x} ${y - 15} L${x + 8} ${y + 6} L${x} ${y + 2} L${x - 8} ${y + 6} Z" fill="#0f172a"/>${T(x, y + 18, 'N', { tam: 10, peso: 800, anc: 'middle' })}`;

// Encabezado común: tipo, título, datos y cifras clave
function encabezado(d, lista) {
  const l = d.lamina || {};
  let s = T(34, 54, String(l.etiquetaPropuesta || 'Propuesta de mejora · Red de distribución').toUpperCase(), { tam: 12.5, peso: 800, color: '#0e7490', esp: 2 });
  s += T(34, 94, l.subtitulo || l.titulo || 'Propuesta', { tam: 31, peso: 800 });
  const datos = [l.proyecto, l.referencia].filter(Boolean).join(' · ');
  if (datos) s += T(34, 121, datos, { tam: 15, color: '#475569' });
  let x = 1616;
  [...cifras(d, lista)].reverse().forEach(([e, v]) => {
    const w = Math.max(e.length * 7.6, v.length * 10) + 28; x -= w;
    s += `<rect x="${x}" y="52" width="${w}" height="56" rx="10" fill="#f1f5f9"/>` + T(x + 14, 74, e.toUpperCase(), { tam: 10.5, peso: 700, color: '#64748b', esp: 0.6 }) + T(x + 14, 97, v, { tam: 17, peso: 800 });
    x -= 10;
  });
  return s + `<rect x="34" y="136" width="1582" height="3" fill="#0b2e3b"/>`;
}
// Pie: empresa, fecha, firmas y número de lámina
function pie(d, n, total) {
  const l = d.lamina || {};
  let s = `<rect x="34" y="1196" width="1582" height="1" fill="#e2e8f0"/>`;
  s += T(34, 1226, 'CPT INNOVA', { tam: 14, peso: 800 }) + T(34, 1244, ['Calidad del Producto Técnico', l.fecha].filter(Boolean).join(' · '), { tam: 12, color: '#475569' });
  [['Elaboró', l.elaboro], ['Revisó', l.reviso], ['Aprobó', l.aprobo]].forEach(([e, v], i) => {
    const x = 440 + i * 345;
    s += `<rect x="${x}" y="1214" width="320" height="1" fill="#94a3b8"/>` + (v ? T(x, 1232, v, { tam: 13, peso: 700 }) : '') + T(x, 1248, e, { tam: 12, color: '#475569' });
  });
  return s + T(1616, 1210, 'LÁMINA', { tam: 10, peso: 700, color: '#94a3b8', anc: 'end', esp: 1.5 }) + T(1616, 1246, `${n}/${total}`, { tam: 34, peso: 800, anc: 'end' });
}
const marco = cuerpo => `<svg xmlns="http://www.w3.org/2000/svg" width="1650" height="1275" viewBox="0 0 1650 1275"><rect width="1650" height="1275" fill="#ffffff"/>${cuerpo}</svg>`;

// Lámina de la propuesta para ejecutar: plano con los trabajos numerados, lista de trabajos y cantidades de obra
export function svgPropuesta(d, { n = 2, total = 2, limpio = true } = {}) {
  const lista = trabajos(d); const elementos = limpio ? elementosPropuestos(d.elementos, tolDe(d)) : conPaleta(d.elementos);
  const p = svgLamina({ ...d, elementos, lamina: { ...(d.lamina || {}), activa: false } });
  const W = 1092; const H = 1026;
  // El encuadre abarca lo de hoy y lo propuesto (un traslado se ve de dónde a dónde)
  const v = encuadre(d, limpio ? [...elementos, ...d.elementos] : elementos, { limpio }); const factor = Math.min(W / v.w, H / v.h);
  let s = encabezado(d, lista);
  s += tarjetaPlano(d, elementos, { x: 34, y: 154, w: W, h: H, id: 'clip-prop', vista: v, limpio, lista, extra: limpio ? '' : reemplazos(d.elementos, p.w) + equis(d.elementos, p.w) + marcas(lista, p.w) });
  if (d.lamina?.norte !== false) s += norte(34 + W - 40, 194);
  s += leyendaFlotante(d.elementos, { x: 48, y: 154 + H - 14, conMarca: lista.length > 0, limpio });
  s += escalaGrafica(d, { x: 34 + W - 14, y: 154 + H - 14, factor });
  // Columna derecha: trabajos (tarjetas) y cantidades de obra
  const X = 1146; let y = 172;
  s += T(X, y, 'TRABAJOS A EJECUTAR', { tam: 12.5, peso: 800, color: '#64748b', esp: 1.6 }); y += 14;
  const compacto = lista.length > 7;
  lista.forEach(t => {
    const lineas = partirTexto(t.texto, compacto ? 44 : 40).slice(0, compacto ? 1 : 2);
    const h = compacto ? 46 : 30 + lineas.length * 17 + 6;
    const a = ACCIONES[t.accion];
    s += `<rect x="${X}" y="${y}" width="470" height="${h}" rx="12" fill="#f8fafc"/>`;
    s += `<circle cx="${X + 26}" cy="${y + h / 2}" r="14" fill="#0f172a"/>` + T(X + 26, y + h / 2 + 4.5, String(t.n), { tam: 13, peso: 800, color: '#ffffff', anc: 'middle' });
    const etW = a.nombre.length * 7.4 + 16;
    if (compacto) {
      s += `<rect x="${X + 52}" y="${y + 8}" width="${etW}" height="17" rx="8.5" fill="${a.fondo}"/>` + T(X + 52 + etW / 2, y + 20.5, a.nombre.toUpperCase(), { tam: 10, peso: 800, color: a.tinta, anc: 'middle', esp: 0.6 });
      s += T(X + 52, y + 39, lineas[0] + (partirTexto(t.texto, 44).length > 1 ? '…' : ''), { tam: 13, peso: 600 });
    } else {
      s += `<rect x="${X + 52}" y="${y + 11}" width="${etW}" height="18" rx="9" fill="${a.fondo}"/>` + T(X + 52 + etW / 2, y + 24, a.nombre.toUpperCase(), { tam: 10, peso: 800, color: a.tinta, anc: 'middle', esp: 0.6 });
      lineas.forEach((ln, i) => { s += T(X + 52, y + 47 + i * 17, ln, { tam: 13.5, peso: 600 }); });
    }
    const [num, ...ud] = String(t.cantidad || '').split(' ');
    s += T(X + 456, y + h / 2 + (ud.length ? 1 : 6), num, { tam: 18, peso: 800, anc: 'end' });
    if (ud.length) s += T(X + 456, y + h / 2 + 17, { m: 'metros', u: num === '1' ? 'unidad' : 'unidades' }[ud.join(' ')] || ud.join(' '), { tam: 10.5, peso: 600, color: '#94a3b8', anc: 'end' });
    y += h + 8;
  });
  if (!lista.length) { s += T(X, y + 20, 'Marca en el dibujo qué se instala, reemplaza, retira o traslada.', { tam: 13, color: '#94a3b8' }); y += 40; }
  const cant = cantidades(d);
  if (cant.length && y < 1120) {
    y += 16; s += T(X, y, 'CANTIDADES DE OBRA', { tam: 12.5, peso: 800, color: '#64748b', esp: 1.6 }); y += 12;
    const filas = cant.slice(0, Math.max(1, Math.floor((1180 - y - 12) / 28)));
    s += `<rect x="${X}" y="${y}" width="470" height="${filas.length * 28 + 10}" rx="12" fill="#f8fafc"/>`;
    filas.forEach((f, i) => {
      const fy = y + 5 + i * 28;
      if (i) s += `<rect x="${X + 14}" y="${fy}" width="442" height="1" fill="#e2e8f0"/>`;
      s += T(X + 14, fy + 19, f.material, { tam: 13 }) + T(X + 456, fy + 19, f.texto, { tam: 13, peso: 800, anc: 'end' });
    });
  }
  s += pie(d, n, total);
  return marco(s);
}

// Lámina de comparación: situación actual y propuesta lado a lado, con el problema y lo que se logra
export function svgComparacion(d, { n = 1, total = 2, limpio = true } = {}) {
  const lista = trabajos(d); const l = d.lamina || {};
  const W = 781; const H = 770;
  let s = encabezado(d, lista);
  const actual = limpio ? elementosActuales(d.elementos) : elementosActuales(d.elementos).map(el => (el.tipo === 'polilinea' && el.tramo !== 'acometida' ? { ...el, colorRed: PALETA.existente } : el));
  const prop = limpio ? elementosPropuestos(d.elementos, tolDe(d)) : conPaleta(d.elementos);
  const pw = svgLamina({ ...d, lamina: { ...(l), activa: false } }).w;
  // Las dos vistas con el mismo encuadre (lo de hoy y lo propuesto) para compararlas lado a lado
  const v = encuadre(d, limpio ? [...prop, ...d.elementos] : prop, { limpio });
  s += tarjetaPlano(d, actual, { x: 34, y: 154, w: W, h: H, id: 'clip-act', vista: v, limpio });
  s += tarjetaPlano(d, prop, { x: 835, y: 154, w: W, h: H, id: 'clip-pro', vista: v, limpio, extra: limpio ? '' : reemplazos(d.elementos, pw) + equis(d.elementos, pw) });
  const pastilla = (x, texto, color) => { const w = texto.length * 9.6 + 26; return `<rect x="${x + 14}" y="168" width="${w}" height="30" rx="8" fill="${color}"/>` + T(x + 27, 188, texto, { tam: 14, peso: 800, color: '#ffffff', esp: 1.4 }); };
  s += pastilla(34, '1 · SITUACIÓN ACTUAL', '#475569') + pastilla(835, '2 · SITUACIÓN PROPUESTA', PALETA.nuevo);
  // Problema y resultado: una línea por dato ("Transformador P1: 25 kVA al 118 %")
  const bloque = (x, titulo, color, texto) => {
    let b = T(x, 962, titulo, { tam: 12.5, peso: 800, color, esp: 1.6 });
    const lineas = String(texto || '').split(/\r?\n/).map(t => t.trim()).filter(Boolean).slice(0, 7);
    if (!lineas.length) b += T(x, 992, 'Escríbelo en el panel de la lámina (una línea por dato)', { tam: 13, color: '#94a3b8' });
    lineas.forEach((ln, i) => {
      const [k, ...v] = ln.split(':'); const yy = 992 + i * 26;
      if (v.length) b += T(x, yy, k.trim(), { tam: 13.5, peso: 600, color: '#475569' }) + T(x + 210, yy, v.join(':').trim(), { tam: 15, peso: 700, color });
      else b += T(x, yy, ln, { tam: 15, peso: 700, color });
    });
    return b;
  };
  s += bloque(34, 'PROBLEMA ENCONTRADO', '#b91c1c', l.problema) + bloque(835, 'CON LA PROPUESTA', PALETA.nuevo, l.solucion);
  s += pie(d, n, total);
  return marco(s);
}
