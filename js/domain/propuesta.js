// Lo que se propone en Dibujar: a partir del dibujo arma la lista de trabajos a ejecutar (numerados), la tabla BDI y cómo
// queda la red hoy y con la propuesta. La hoja que se exporta la dibuja plano-memo.js.
// Qué se hace con cada elemento: su acción (instalar, reemplazar, retirar, trasladar). Los postes, transformadores y
// tramos proyectados ya son "instalar" y la red a retirar ya es "retirar"; a los demás se les pone en el panel.
// Los textos y cantidades de los trabajos se arman solos y se pueden corregir (lamina.trabajos) o agregar a mano
// (lamina.trabajosExtra). Funciones puras.
import { caja, SIMBOLOS, tamano } from './dibujo.js';
import { metrosTramo, metrosVano, nombrePunto } from './plano.js';
import { conductorVano, sumaAcometidas } from './red.js';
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
const NUEVOS = ['poste_nuevo', 'trafo_nuevo'];
const TRAMOS_NUEVOS = ['bt_nueva', 'mt_nueva'];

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
// Estructuras con que queda un poste (x: el poste con su reemplazo) si ahí mismo se secciona
const estructurasTrasCorte = (elementos, el, x, tol) => { const c = elementos.find(k => esCorte(k) && posteEn([el], k, tol) === el); return (c && conEstructuraCorte(x, c)) || x.estructuras; };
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
      const nuevo = { altura: r.altura !== undefined ? r.altura : el.altura, estructuras: estructurasTrasCorte(d.elementos, el, conReemplazo(el), tol) };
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
  E.filter(esCorte).forEach(c => { const p = pto(c); poner(`Seccionar red BT${p ? ` en ${p}` : ''}`, { r: [[p], 1] }); const poste = posteEn(E, c, tol); if (conEstructuraCorte(poste, c) && !(esPoste(poste.simbolo) && ['retirar', 'reemplazar', 'instalar'].includes(accionDe(poste)))) { const x = estructurasCorte(poste.estructuras); x.antes.forEach(s => poner(`Remover ${s}`, { r: [[p], 1] })); x.despues.forEach(s => poner(`Instalar ${s}`, { i: [[p], 1] })); } });
  // 3. Postes con sus estructuras (si ahí se secciona, el poste nuevo ya va con la de corte)
  const poste = (e, de) => `poste${e.material ? ` de ${e.material.toLowerCase()}` : ''}${de ? ` de ${de} ft` : ''}`;
  E.filter(e => e.tipo === 'simbolo' && esPoste(e.simbolo)).forEach(e => {
    const a = accionDe(e); if (!a) return; const p = pto(e); const n = conReemplazo(e);
    if (a === 'retirar' || a === 'reemplazar') { poner(`Remover ${poste(e, e.altura)}`, { r: [[p], 1] }); (e.estructuras || []).forEach(s => poner(`Remover ${s}`, { r: [[p], 1] })); }
    if (a === 'instalar' || a === 'reemplazar') { poner(`Instalar ${poste(n, n.altura)}`, { i: [[p], 1] }); (estructurasTrasCorte(E, e, n, tol) || []).forEach(s => poner(`Instalar ${s}`, { i: [[p], 1] })); }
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
  E.filter(e => e.obras?.length).flatMap(e => e.obras.filter(o => OBRAS[o.k]).map(o => ({ e, o }))).sort((a, b) => (OBRAS[a.o.k].accion !== 'ajustar') - (OBRAS[b.o.k].accion !== 'ajustar')).forEach(({ e, o }) => { [textoObra(o, e, d, tol).bdi].flat().forEach(bdi => { const cols = {}; ['r', 'ir', 'i'].forEach(k => { if (bdi[k] !== undefined) cols[k] = [bdi.pts, bdi[k]]; }); poner(bdi.nom, { placa: bdi.junta ? '' : bdi.placa, junta: true, ...cols }); }); });
  const l = d.lamina || {}; const cambios = l.bdi || {}; const celda = c => (c ? { pts: enumerar(c.pts), n: c.n === null ? '' : String(Math.round(c.n * 10) / 10) } : { pts: '', n: '' });
  const auto = filas.map(f => ({ clave: f.clave, nom: f.nom, placa: f.placa, r: celda(f.r), ir: celda(f.ir), i: celda(f.i), falta: ['r', 'ir', 'i'].some(k => f[k] && f[k].n === null) }));
  const con = f => { const c = cambios[f.clave]; return c ? { ...f, ...c, r: { ...f.r, ...c.r }, ir: { ...f.ir, ...c.ir }, i: { ...f.i, ...c.i }, tocada: true } : f; };
  return { filas: [...auto.filter(f => !cambios[f.clave]?.oculto).map(con), ...(l.bdiExtra || []).map((f, k) => ({ clave: `extra${k}`, extra: k, nom: '', placa: '', ...f, r: { pts: '', n: '', ...f.r }, ir: { pts: '', n: '', ...f.ir }, i: { pts: '', n: '', ...f.i } }))], ocultas: auto.filter(f => cambios[f.clave]?.oculto) };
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

// Lo que ocupa el dibujo: se acerca a lo dibujado para que llene la tarjeta (la imagen de fondo se recorta igual)
export function encuadre(d, elementos) {
  const p = tamano(d);
  // Las etiquetas van junto a su punto: cuenta solo la red (y deja aire para los rótulos)
  const base = elementos.filter(e => e.tipo === 'polilinea' || e.tipo === 'simbolo').concat(elementos.filter(e => e.tipo === 'etiqueta').map(e => ({ tipo: 'linea', x1: e.tx, y1: e.ty, x2: e.tx, y2: e.ty })));
  const cajas = base.map(caja).filter(c => Number.isFinite(c.x) && Number.isFinite(c.y));
  if (!cajas.length) return { x: 0, y: 0, w: p.w, h: p.h };
  const x0 = Math.min(...cajas.map(c => c.x)); const y0 = Math.min(...cajas.map(c => c.y));
  const x1 = Math.max(...cajas.map(c => c.x + c.w)); const y1 = Math.max(...cajas.map(c => c.y + c.h));
  const m = Math.max(x1 - x0, y1 - y0) * 0.14 + 40;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + m * 2, h: y1 - y0 + m * 2 };
}
