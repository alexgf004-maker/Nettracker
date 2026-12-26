// Historial de la red (pedido del equipo): qué transformador y qué alimentador dan problemas, cuántos casos y reclamos han
// salido ahí, qué se hizo y qué quedó pendiente. Muchas veces, por costo, solo se corrige al usuario (cambio de fase, TAP)
// aunque la red o el primario necesiten más; así, cuando sale otro caso, ya se sabe qué problema hay. Funciones puras.
// Lo que se anota en el caso: ft/solucion/arreglo = { tipo: 'fondo' | 'temporal', hecho: [], pendiente: [], porque, nota,
// fecha, por, resuelto: { fecha, por } }. Problemas conocidos del punto: notasRed/{DS o AL}/{id} = { texto, fecha, por, resuelto }

export const HECHO = { tap: 'Regular el TAP', fase: 'Cambio de fase', balance: 'Balanceo de cargas', conductor: 'Cambio de conductor', trafo: 'Cambio de transformador', seccionar: 'Seccionamiento', otro: 'Otro' };
export const PENDIENTE = { red: 'Recalibrar la red', kva: 'Repotenciar', balance: 'Balancear cargas', seccionar: 'Seccionar la red', primario: 'Problema en el primario', otro: 'Otro' };
export const PORQUE = { costo: 'Costo', permisos: 'Permisos', material: 'Falta material', delsur: 'Lo decide DELSUR', otro: 'Otro' };
export const TAP_VARIOS = 3; // con el TAP regulado en 3 o más transformadores del alimentador se sugiere revisar el primario

// "AL013-23000", "AL 13" y "AL013" son el mismo alimentador
export const claveAlim = v => { const m = /AL\s*-?\s*0*(\d{1,4})/i.exec(String(v || '')); return m ? `AL${m[1].padStart(3, '0')}` : ''; };
export const textos = (lista, nombres) => (lista || []).map(k => nombres[k]).filter(Boolean);
const unir = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
export const textoPendiente = a => { const t = unir(textos(a?.pendiente, PENDIENTE).filter(x => x !== 'Otro').map((x, i) => (i ? x.toLowerCase() : x))); return t || (a?.nota ? '' : 'Otro trabajo'); };
// Todo lo que le falta a un transformador o alimentador (una fila de historialRed), en una frase
export const faltaDe = x => { const p = [...new Set(x.pendientes.flatMap(c => textos(c.arreglo.pendiente, PENDIENTE)))].filter(t => t !== 'Otro').map((t, i) => (i ? t.toLowerCase() : t)); return p.length ? unir(p) : x.pendientes[0]?.arreglo.nota || x.abiertas[0]?.texto || ''; };

// Un caso cuenta si salió FT o si es un reclamo (aunque saliera dentro); las campañas dentro solo se mencionan
export const daProblema = c => c.ft || c.clave === 'reclamo';
// Se movió el TAP: lo que se contestó en el caso o la posición final anotada en el estudio (c.tap = { de, a })
export const tapMovido = c => !!c.arreglo?.hecho?.includes('tap') || !!c.tap;
export const pendiente = c => c.arreglo?.tipo === 'temporal' && !c.arreglo.resuelto;
const recientes = l => [...l].sort((a, b) => b.mes.localeCompare(a.mes) || a.codigo.localeCompare(b.codigo));
export const notasDe = (notas, k) => Object.entries(notas?.[k] || {}).map(([id, n]) => ({ id, ...n })).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

function resumen(k, todos, notas) {
  const casos = recientes(todos.filter(daProblema)); const pend = casos.filter(pendiente); const conocidos = notasDe(notas, k); const abiertas = conocidos.filter(n => !n.resuelto);
  const desde = [...pend.map(c => c.mes), ...abiertas.map(n => String(n.fecha).slice(0, 7))].filter(Boolean).sort()[0] || '';
  const primero = pend.at(-1);
  return { k, casos, dentro: todos.length - casos.length, ft: casos.filter(c => c.ft).length, reclamos: casos.filter(c => c.clave === 'reclamo').length, usuarios: new Set(casos.map(c => c.nc || c.codigo)).size,
    temporales: casos.filter(c => c.arreglo?.tipo === 'temporal').length, fondo: casos.some(c => c.arreglo?.tipo === 'fondo' || c.arreglo?.resuelto) && !casos.some(c => c.ft && !c.arreglo), tap: casos.some(tapMovido),
    pendientes: pend, notas: conocidos, abiertas, debe: pend.length + abiertas.length > 0, desde, despues: primero ? casos.filter(c => c.mes > primero.mes).length : 0, ultimo: casos[0]?.mes || '' };
}
const agrupar = (l, k) => { const m = new Map(); l.forEach(c => { if (c[k]) { if (!m.has(c[k])) m.set(c[k], []); m.get(c[k]).push(c); } }); return m; };
// Primero los que tienen algo pendiente; luego los de más casos y los más recientes
const orden = l => l.sort((a, b) => b.debe - a.debe || b.casos.length - a.casos.length || b.ultimo.localeCompare(a.ultimo) || a.k.localeCompare(b.k));

export function historialRed(lista, notas = {}) {
  const trafo = (k, l) => { const r = recientes(l); return { ...resumen(k, l, notas), kva: r.find(c => c.kva)?.kva || '', alim: r.find(c => c.alim)?.alim || '' }; };
  const trafos = orden([...agrupar(lista, 'ds')].map(([k, l]) => trafo(k, l)).filter(t => t.casos.length || t.debe));
  const alims = orden([...agrupar(lista, 'alim')].map(([k, l]) => {
    const suyos = orden([...agrupar(l, 'ds')].map(([d, x]) => trafo(d, x)).filter(t => t.casos.length || t.debe));
    return { ...resumen(k, l, notas), trafos: suyos, tapEn: suyos.filter(t => t.tap).length, sinDS: recientes(l.filter(c => !c.ds && daProblema(c))) };
  }).filter(a => a.casos.length || a.debe));
  const P = lista.filter(daProblema);
  return { trafos, alims, casos: P.length, sinDS: P.filter(c => !c.ds).length, sinAlim: P.filter(c => !c.alim).length };
}

// Al abrir un caso: lo que ya se sabe de su transformador y de su alimentador por los demás casos y las notas
export function avisosRed(c, lista, notas = {}) {
  if (!c) return null;
  const otros = lista.filter(x => !(x.clave === c.clave && x.id === c.id)); const abiertas = k => notasDe(notas, k).filter(n => !n.resuelto);
  const ds = c.ds ? { k: c.ds, casos: recientes(otros.filter(x => x.ds === c.ds && pendiente(x))), notas: abiertas(c.ds) } : null;
  const suyos = c.alim ? otros.filter(x => x.alim === c.alim) : [];
  const al = c.alim ? { k: c.alim, casos: recientes(suyos.filter(x => pendiente(x) && x.arreglo.pendiente?.includes('primario') && x.ds !== c.ds)), notas: abiertas(c.alim), tapEn: new Set(suyos.filter(x => x.ds && tapMovido(x)).map(x => x.ds)).size } : null;
  const hayDs = ds && ds.casos.length + ds.notas.length > 0; const hayAl = al && (al.casos.length + al.notas.length > 0 || al.tapEn >= TAP_VARIOS);
  return hayDs || hayAl ? { ds: hayDs ? ds : null, al: hayAl ? al : null } : null;
}

// Lo que se hizo, según los trabajos ejecutados que se anotaron en el estudio o los del memo (solo para dejarlo marcado de entrada)
const PALABRAS = { tap: /\btaps?\b/i, fase: /(cambi|traslad|pas)\w*[^.\n]*\bfase\b/i, balance: /balance/i, conductor: /recalibr|(cambi|reempla|sustitu)\w*[^.\n]*(conductor|cable|secundario)/i, trafo: /repotenci|(cambi|reempla|sustitu)\w*[^.\n]*(transformador|unidad)/i, seccionar: /seccion/i };
export const hechoSugerido = texto => Object.keys(PALABRAS).filter(k => PALABRAS[k].test(String(texto || '')) && !(k === 'fase' && /balance/i.test(texto) && !/usuario|acometida/i.test(texto)));

// Lo que se guarda. Devuelve { error } si falta algo
export function arregloListo(f) {
  if (!f.tipo) return { error: 'Elige si resuelve el problema o no' };
  const de = (l, n) => Object.keys(n).filter(k => l?.includes(k)); const pend = f.tipo === 'temporal' ? de(f.pendiente, PENDIENTE) : [];
  if (f.tipo === 'temporal' && !pend.length) return { error: 'Elige qué quedó pendiente' };
  const nota = String(f.nota || '').trim(); if (pend.length === 1 && pend[0] === 'otro' && !nota) return { error: 'Escribe en la nota qué quedó pendiente' };
  return { valor: { tipo: f.tipo, hecho: de(f.hecho, HECHO), pendiente: pend, porque: f.tipo === 'temporal' && PORQUE[f.porque] ? f.porque : null, nota: nota || null } };
}
