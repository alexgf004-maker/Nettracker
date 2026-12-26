// Acciones del libro de códigos CPT I (pantalla views/codigos-cpt.js, reglas domain/codigos-cpt.js): dar los códigos de una
// tanda, un memo para varios casos, memos sin caso, anular, decir en qué número van, traer los que ya se dieron y el Excel.
// state.codigos = { anio, vista, buscar, marcados: { clave~id }, juntos: { transformador }, unSolo, verHechos, verNo, listo: la tanda
// que se acaba de dar (nuevo: todavía no llega de la base), hoja: { tipo: 'codigo' | 'anotar' | 'otro' | 'ultimo' | 'traer', … } }
import { db, ref, set, transformar, update } from '../firebase.js';
import { aniosLibro, claveNumero, codigosDeCasos, esperanCodigo, filasExcel, leerCodigosExcel, libroDe, memosDe, partesClave, planTraer, quienEs, siguientes, tres } from '../domain/codigos-cpt.js';
import { memoHecho } from '../domain/control.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { codigoCPTI, leerCodigoCPTI } from '../domain/memo-bt.js';
import { hoyLocal } from '../domain/trabajo.js';
import { hojaConEstilo } from '../excel.js';
import { state } from '../state.js';
import { copiarTexto, showToast } from '../ui.js';
import { cuantos } from '../utils.js';
import { render } from '../views/render.js';
import { leerArchivo } from './campanas.js';
import { codigosUsados, numeroEscrito, registroCodigos, SIN_SENAL, usoDelCodigo } from './codigos-cpt.js';
import { sinConexion } from './conexion.js';

const FILAS = 3000; // hay hojas del Resumen con un millón de filas vacías: sin tope tardan casi un minuto en leerse
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
export const estado = () => (state.codigos ??= { anio: null, vista: 'esperan', buscar: '', marcados: {}, juntos: {} });
const poner = v => { Object.assign(estado(), v); render(); };
const enfocar = id => document.getElementById(id)?.focus();
const anioDe = f => Number(String(f).slice(0, 4));
const rutaUltimo = anio => ref(db, `config/memoBT/ultimos/${anio}`);
const rutaLibro = (anio, n) => ref(db, `config/memoBT/codigos/${anio}/${claveNumero(n)}`);
const rutaMemo = ({ clave, id }) => (clave === 'reclamo' ? `${id}/estudio` : `casos/${id}/ft/estudio`);
const casoDe = ({ clave, id }) => (clave === 'reclamo' ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id]);
const memoDe = c => (c.clave === 'reclamo' ? casoDe(c) : casoDe(c)?.ft)?.estudio?.memo;
export const sinHacer = c => !!memoDe(c)?.codigo && !memoHecho(memoDe(c), casoDe(c)?.ft); // tiene su código y el memo no se ha hecho

// ── Lo que muestra la pantalla ──
function leido() {
  const hoy = hoyLocal(); const ft = todosFT(state.campanas, state.reclamos, state.records, hoy); const expedientes = listaExpedientes(state.reclamos, state.records, hoy);
  return { hoy, ft, expedientes, enCasos: codigosDeCasos({ campanas: state.campanas, reclamos: state.reclamos, ft, expedientes }), registro: registroCodigos() };
}
export function datosLibro() {
  const u = estado(); const { hoy, ft, expedientes, enCasos, registro } = leido(); const este = anioDe(hoy);
  const anios = aniosLibro(enCasos, registro, hoy); const anio = anios.includes(u.anio) ? u.anio : este;
  const { esperan, hechos, noLlevan } = esperanCodigo({ ft, expedientes, registro });
  const memos = memosDe(esperan, u.marcados, u.juntos, u.unSolo); const filas = libroDe(anio, enCasos, registro); const ultimo = Number(state.configMemoBT?.ultimos?.[anio]) || 0;
  return { hoy, este, anio, anios, esperan, hechos, noLlevan, memos, ns: siguientes(memos.length, state.configMemoBT?.ultimos?.[este], codigosUsados(este)), filas, ultimo, siguiente: siguientes(1, state.configMemoBT?.ultimos?.[este], codigosUsados(este))[0] };
}
export const filaDelLibro = (anio, n) => { const { enCasos, registro } = leido(); return libroDe(anio, enCasos, registro).find(f => f.n === n) || null; };

// El año que corre no se guarda: si la app queda abierta al cambiar el año, el libro pasa al nuevo
const elAnio = a => (Number(a) === anioDe(hoyLocal()) ? null : Number(a));
export const anioCodigos = anio => poner({ anio: elAnio(anio) });
export const vistaCodigos = vista => poner({ vista });
export const buscarCodigos = buscar => poner({ buscar });
export const verMasCodigos = k => poner({ [k]: !estado()[k] }); // verHechos o verNo

// ── Dar los códigos de una tanda ──
export function marcarCodigo(key, si) { estado().marcados[key] = si; estado().unSolo = false; render(); }
export function marcarGrupoCodigos(clave, si) { datosLibro().esperan.filter(c => c.clave === clave).forEach(c => { estado().marcados[c.key] = si; }); poner({ unSolo: false }); }
export function juntarCodigos(ds, si) { estado().juntos[ds] = si; render(); }
export const unSoloMemo = si => poner({ unSolo: si });

// Varios cambios en una sola escritura por campaña (y otra para los reclamos y otra para el libro)
function escribir(cambios) {
  const m = new Map(); cambios.forEach(([raiz, ruta, v]) => m.set(raiz, { ...(m.get(raiz) || {}), [ruta]: v }));
  return Promise.all([...m].map(([raiz, v]) => update(ref(db, raiz), v)));
}
const raizDe = c => (c.clave === 'reclamo' ? 'reclamos' : `campanas/${c.clave}`);
const enCaso = (c, campos) => Object.entries(campos).map(([k, v]) => [raizDe(c), `${rutaMemo(c)}/memo/${k}`, v]);
const enLibro = (anio, n, v) => [`config/memoBT/codigos/${anio}`, claveNumero(n), v];
// Al darle un código a un caso se olvida lo del que tuvo antes (su Word, que vino de un Excel); al quitárselo, vuelve a esperar
const conCodigo = (codigo, apartado) => ({ codigo, apartado, numero: null, descargado: null, traido: null });
const SIN_CODIGO = { codigo: null, apartado: null, traido: null };
const enCierre = (c, codigo) => [raizDe(c), `${rutaMemo(c)}/cierre/codigo`, codigo]; // el que se le dio a un cierre

// Lo que toma un número necesita señal. Tomado, el resto se escribe sin esperar respuesta: si se corta, queda por enviar
let ocupado = false; // un doble toque no gasta otra tanda
async function conSenal(fn) {
  if (ocupado) return null; if (sinConexion()) { showToast(SIN_SENAL, { error: true }); return null; }
  ocupado = true; try { return await fn(); } finally { ocupado = false; }
}
export const generarCodigos = () => conSenal(async () => {
  const { memos, este: anio } = datosLibro(); if (!memos.length) return;
  let ns = []; let antes = 0;
  await transformar(rutaUltimo(anio), x => { antes = Number(x) || 0; ns = siguientes(memos.length, x, codigosUsados(anio)); return ns.at(-1); });
  const quien = firma(); const { marcados, juntos, unSolo } = estado();
  Object.assign(estado(), { marcados: {}, juntos: {}, unSolo: false, listo: { anio, antes, ns, memos, marcas: { marcados, juntos, unSolo } } });
  escribir(memos.flatMap((m, i) => [...m.flatMap(c => enCaso(c, conCodigo(codigoCPTI(ns[i], anio), quien))), enLibro(anio, ns[i], { que: 'memo', casos: Object.fromEntries(m.map(c => [c.key, quienEs(c)])), ...quien })]));
  render(); // lo dice la franja verde, con Copiar y Deshacer
});
// Recién dados y sin usar: se quitan y los números vuelven a quedar libres
export const deshacerCodigos = () => conSenal(async () => {
  const l = estado().listo; if (!l) return null;
  if (!l.memos.every((m, i) => m.every(c => sinHacer(c) && memoDe(c).codigo === codigoCPTI(l.ns[i], l.anio)))) return showToast('Alguno ya se usó: quítalo desde el libro', { error: true });
  let si = false; await transformar(rutaUltimo(l.anio), x => { si = Number(x) === l.ns.at(-1); return si ? l.antes : x ?? null; });
  if (!si) return showToast('Ya se dio otro código después: anula desde el libro los que no van', { error: true });
  Object.assign(estado(), { listo: null, ...l.marcas });
  escribir(l.memos.flatMap((m, i) => [...m.flatMap(c => enCaso(c, SIN_CODIGO)), enLibro(l.anio, l.ns[i], null)]));
  render(); return showToast('Se quitaron: los números quedaron libres');
});
export const cerrarListo = () => poner({ listo: null });
// Caso y código en dos columnas, para pegarlos en el MCI
export function copiarTanda() {
  const l = estado().listo; const filas = l.memos.flatMap((m, i) => m.map(c => [c.codigo, codigoCPTI(l.ns[i], l.anio)]));
  return copiarTexto(filas.map(f => f.join('\t')).join('\n'), 'Copiado: caso y código en dos columnas');
}
export const copiarCodigo = codigo => copiarTexto(codigo, `${codigo} copiado`);

export function noLlevanCodigo() {
  const l = datosLibro().memos.flat(); if (!l.length) return;
  Object.assign(estado(), { marcados: {}, juntos: {}, unSolo: false }); escribir(l.flatMap(c => enCaso(c, { noLleva: firma() })));
  render(); showToast(l.length === 1 ? 'Ya no sale entre los que esperan' : 'Ya no salen entre los que esperan');
}
export const siLlevaCodigo = key => escribir(enCaso(partesClave(key), { noLleva: null }));

// ── Un caso que ya tiene código ── lo dieron fuera de la app: se escribe el suyo
export function abrirAnotar(key, numero = '') { poner({ hoja: { tipo: 'anotar', key, numero } }); enfocar('cod-numero'); }
export const setNumeroCodigo = v => { estado().hoja.numero = v; render(); };
// "11", "127-2026" o "CPT I-127-2026" → { n, anio }
export function codigoEscrito(v, anio = anioDe(hoyLocal())) {
  const m = /^\s*(\d{1,4})\s*-\s*(20\d{2})\s*$/.exec(v); const n = numeroEscrito(v);
  return leerCodigoCPTI(v) || (m ? { n: Number(m[1]), anio: Number(m[2]) } : n ? { n, anio } : null);
}
export const guardarAnotado = () => conSenal(async () => {
  const h = estado().hoja; const { esperan, hechos } = datosLibro(); const hecho = hechos.find(x => x.key === h.key); const c = hecho || esperan.find(x => x.key === h.key); if (!c) return cerrarHojaCodigo();
  const x = codigoEscrito(h.numero); if (!x) { enfocar('cod-numero'); return showToast('El número va así: 011'); }
  const codigo = codigoCPTI(x.n, x.anio); const uso = codigo === c.tiene ? null : usoDelCodigo(codigo, `${raizDe(c)}/${rutaMemo(c)}`);
  if (uso && !uso.mismo) return showToast(`El ${codigo} ${uso.texto}`, { error: true });
  if (uso && !confirm(`El ${codigo} ${uso.texto}. ¿Es el mismo memo para los dos?`)) return null;
  await transformar(rutaUltimo(x.anio), u => Math.max(Number(u) || 0, x.n));
  estado().marcados[c.key] = false; const r = `config/memoBT/codigos/${x.anio}`; const k = claveNumero(x.n); const ya = registroCodigos()[x.anio]?.[k];
  escribir([...enCaso(c, conCodigo(codigo, hecho ? null : firma())), [r, `${k}/casos/${c.key}`, quienEs(c)], [r, `${k}/que`, 'memo'], ...(ya?.fecha || ya?.de ? [] : [[r, `${k}/por`, firma().por]])]);
  return poner({ anio: elAnio(x.anio), listo: null, hoja: { tipo: 'codigo', ...x, nuevo: true } });
});

// ── La hoja de un código ──
export const abrirCodigo = (anio, n) => poner({ hoja: { tipo: 'codigo', anio, n } });
export const cerrarHojaCodigo = () => poner({ hoja: null });
// Al memo de su caso (Atrás vuelve al libro); uno de campaña que no es FT no tiene estudio: al caso en su campaña
export function abrirMemoLibro(clave, id) {
  const c = filaDelLibro(estado().hoja.anio, estado().hoja.n)?.casos.find(x => x.clave === clave && x.id === id); estado().hoja = null;
  return clave === 'reclamo' ? window.estudioReclamo(id, 'memo') : c?.ft ? window.estudioCasoFT(clave, id, 'memo') : window.irACaso(clave, id);
}
export const setHojaCodigo = (k, v) => { estado().hoja[k] = v; };
export function anularPide(si) { estado().hoja.anula = si; render(); if (si) enfocar('cod-motivo'); }
const hojaFila = () => { const h = estado().hoja; return h?.tipo === 'codigo' ? filaDelLibro(h.anio, h.n) : null; };
// El código deja de servir y no se vuelve a dar: sus casos esperan otro (los que lo tenían de un cierre no llevan)
export function anularCodigo() {
  const f = hojaFila(); if (!f) return;
  const { motivo = '' } = estado().hoja; const hecho = f.casos.some(c => !sinHacer(c));
  escribir([...f.en.flatMap(x => (x.doc === 'cierre' ? [enCierre(x.caso, null)] : enCaso(x.caso, SIN_CODIGO))), enLibro(f.anio, f.n, { ...(f.reg || {}), que: f.que, casos: { ...(f.reg?.casos || {}), ...Object.fromEntries(f.casos.map(c => [c.key, quienEs(c)])) }, fecha: f.reg?.fecha || f.fecha || hoyLocal(), por: f.por, anulado: { ...firma(), motivo: motivo.trim(), ...(hecho ? { hecho: true } : {}) } })]);
  estado().hoja.anula = false; render(); showToast(`${f.codigo} anulado`);
}
// Vuelve a servir y regresa a los casos que todavía no tienen otro
export function recuperarCodigo() {
  const f = hojaFila(); if (!f?.anulado) return;
  const casos = Object.keys(f.reg.casos || {}).map(partesClave).filter(casoDe); const libres = casos.filter(c => !memoDe(c)?.codigo);
  const suyos = f.reg.que === 'cierre' ? casos.map(c => enCierre(c, f.codigo)) : libres.flatMap(c => enCaso(c, { codigo: f.codigo, apartado: f.anulado.hecho ? null : firma(), traido: f.reg.de ? { ...firma(), de: f.reg.de } : null }));
  escribir([...suyos, [`config/memoBT/codigos/${f.anio}`, `${claveNumero(f.n)}/anulado`, null]]);
  render(); showToast(`${f.codigo} vuelve a servir`);
}
// El último de todos y sin usar: el número queda libre para el siguiente
export const puedeSoltar = f => f.n === Number(state.configMemoBT?.ultimos?.[f.anio]) && !f.cierre && !f.reg?.de && !f.reg?.firmado && f.casos.every(sinHacer);
export const soltarCodigo = () => conSenal(async () => {
  const f = hojaFila(); if (!f || !puedeSoltar(f)) return null;
  let si = false; await transformar(rutaUltimo(f.anio), x => { si = Number(x) === f.n; return si ? f.n - 1 || null : x ?? null; });
  if (!si) return showToast('Ya se dio otro código después: solo se puede anular', { error: true });
  Object.assign(estado(), { hoja: null, listo: null });
  escribir([...f.casos.flatMap(c => enCaso(c, SIN_CODIGO)), enLibro(f.anio, f.n, null)]);
  render(); return showToast(`El ${tres(f.n)} quedó libre`);
});
export function yaSeHizo() { const f = hojaFila(); if (f) escribir(f.casos.flatMap(c => enCaso(c, { apartado: null }))); }
export function firmarMemoSuelto(anio, n) {
  const codigo = codigoCPTI(n, anio); if (confirm(`¿Marcar ${codigo} como firmado por la revisión? Queda con la fecha de hoy.`)) update(rutaLibro(anio, n), { firmado: firma() });
}
// Un solo memo para otro caso más, o sacar uno de los que lo comparten
export function agregarAlCodigo(key) {
  const f = hojaFila(); const c = datosLibro().esperan.find(x => x.key === key); if (!f || !c) return;
  escribir([...enCaso(c, conCodigo(f.codigo, f.casos.length && !f.casos.some(sinHacer) ? null : firma())), [`config/memoBT/codigos/${f.anio}`, `${claveNumero(f.n)}/casos/${key}`, quienEs(c)]]);
}
export function sacarDelCodigo(key) {
  const f = hojaFila(); const c = f?.casos.find(x => x.key === key); if (!c || !confirm(`¿Quitar ${c.codigo} del ${f.codigo}? Vuelve a los que esperan código.`)) return;
  escribir([...enCaso(c, SIN_CODIGO), [`config/memoBT/codigos/${f.anio}`, `${claveNumero(f.n)}/casos/${key}`, null]]);
}

// ── Memo sin caso ── también para anotar uno que se dio fuera de la app (se escribe su número)
export function abrirMemoSuelto() { poner({ hoja: { tipo: 'otro', asunto: '', fecha: hoyLocal(), numero: '' } }); enfocar('cod-asunto'); }
export function fechaMemoSuelto(v) { if (v) { estado().hoja.fecha = v; render(); } }
export const siguienteDe = anio => siguientes(1, state.configMemoBT?.ultimos?.[anio], codigosUsados(anio))[0];
export const guardarMemoSuelto = () => conSenal(async () => {
  const h = estado().hoja; const asunto = h.asunto.trim(); if (!asunto) { enfocar('cod-asunto'); return showToast('Escribe de qué es el memo'); }
  const anio = anioDe(h.fecha); const escrito = numeroEscrito(h.numero); if (String(h.numero).trim() && !escrito) return showToast('El número va así: 011', { error: true });
  if (escrito) { const uso = usoDelCodigo(codigoCPTI(escrito, anio)); if (uso) return showToast(`El ${codigoCPTI(escrito, anio)} ${uso.texto}`, { error: true }); }
  const n = escrito || await transformar(rutaUltimo(anio), x => siguientes(1, x, codigosUsados(anio))[0]);
  if (escrito) await transformar(rutaUltimo(anio), x => Math.max(Number(x) || 0, escrito));
  set(rutaLibro(anio, n), { que: 'otro', asunto, ...firma(), fecha: h.fecha }); return poner({ anio: elAnio(anio), vista: 'libro', hoja: { tipo: 'codigo', anio, n, nuevo: true } });
});

// ── En qué número van ── para empezar a usar la app a medio año, o si se dieron códigos fuera de ella
export function abrirUltimo() { poner({ hoja: { tipo: 'ultimo', valor: '' } }); enfocar('cod-ultimo'); }
export const setUltimoCodigo = v => { estado().hoja.valor = v; render(); };
export const guardarUltimo = () => conSenal(async () => {
  const anio = anioDe(hoyLocal()); const n = numeroEscrito(estado().hoja.valor); if (!n) { enfocar('cod-ultimo'); return showToast('Escribe el número del último código, por ejemplo 011'); }
  const mayor = Math.max(0, ...codigosUsados(anio).keys()); if (n < mayor) return showToast(`El ${codigoCPTI(mayor, anio)} ya está en el libro: el último no puede ser menor`, { error: true });
  await transformar(rutaUltimo(anio), () => n); Object.assign(estado(), { hoja: null, listo: null }); render(); return showToast(`El siguiente es ${codigoCPTI(siguienteDe(anio), anio)}`);
});

// ── Traer los que ya se dieron ── del MCI o del Resumen CPT del equipo
export const abrirTraer = () => poner({ hoja: { tipo: 'traer' } });
export async function leerCodigos(files) {
  const f = files?.[0]; if (!f) return;
  const h = { tipo: 'traer', archivo: f.name, cargando: true }; poner({ hoja: h });
  try {
    await new Promise(ok => { setTimeout(ok, 30); }); // que se vea "Leyendo…" antes de ocupar el teléfono
    const { pares, hojas } = leerCodigosExcel(await leerArchivo(f, FILAS));
    if (pares.length) h.plan = planTraer(pares, { campanas: state.campanas, reclamos: state.reclamos, registro: registroCodigos(), hoy: hoyLocal() });
    else h.error = hojas ? 'no trae ningún código CPT I' : 'no tiene las columnas del código SIGET y del código CPT';
  } catch (err) { h.error = err?.message || 'archivo dañado'; }
  h.cargando = false; if (estado().hoja === h) render();
}
export const guardarTraidos = () => conSenal(async () => {
  const { plan, archivo } = estado().hoja; const quien = firma(); const libro = new Map();
  const anotar = (x, campo, k, v) => { const r = `${claveNumero(x.n)}`; libro.set(`${x.anio}/${r}`, { x, ya: registroCodigos()[x.anio]?.[r], v: { ...(libro.get(`${x.anio}/${r}`)?.v || {}), [`${campo}/${k}`]: v } }); };
  plan.poner.forEach(x => anotar(x, 'casos', x.key, quienEs({ codigo: x.caso, nombre: x.nombre }))); plan.fuera.forEach(x => anotar(x, 'fuera', x.caso, x.nombre || true));
  const cambios = [...plan.poner.flatMap(x => enCaso(x, { codigo: x.codigo, traido: { ...quien, de: archivo }, apartado: x.falta ? quien : null, numero: null })),
    ...[...libro.values()].flatMap(({ x, ya, v }) => Object.entries(ya ? v : { ...v, que: 'memo', de: archivo }).map(([k, y]) => [`config/memoBT/codigos/${x.anio}`, `${claveNumero(x.n)}/${k}`, y]))];
  for (const [anio, n] of Object.entries(plan.ultimos)) await transformar(rutaUltimo(anio), x => Math.max(Number(x) || 0, n));
  Object.assign(estado(), { hoja: null, listo: null, vista: 'libro' }); escribir(cambios); render();
  return showToast(cuantos(libro.size, 'código traído al libro', 'códigos traídos al libro'));
});

// ── Excel del año ──
export function exportarCodigos() {
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería de Excel. Revisa la conexión.');
  const { filas, anio } = datosLibro(); const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hojaConEstilo(filasExcel(filas), { anchos: [17, 15, 34, 11, 17, 34, 12, 20, 14, 28] }), `Códigos ${anio}`);
  XLSX.writeFile(wb, `Codigos_CPT_${anio}.xlsx`); return showToast('Excel descargado');
}
