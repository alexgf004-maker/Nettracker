// Planillas del contratista en la entrega de la campaña: Excel, revisión contra los TXT, recorte, energía y copiar
import { db, ref, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { equiposRepetidos, filaParaCopiar, leerPlanillasContratista, revisarFila, tablaParaCopiar } from '../domain/planillas-contratista.js';
import { registrosTXT, quitarRegistros } from '../domain/recorte.js';
import { corregirTXT } from '../domain/analisis.js';
import { aSubirDe, instalacionDeCaso, obligatoriosDe, subidaCR, subidaPerturbaciones } from '../domain/resultados.js';
import { agruparCampanas, hoyLocal, nombreCampana, normalizarCodigo } from '../domain/trabajo.js';
import { leerArchivo } from './campanas.js';
import { analizarArchivos, avance, bajarTexto, conProgreso, txtEnMemoriaDe } from './resultados.js';
import { render } from '../views/render.js';
import { filasPerturbacionesMes, filasResultados } from '../views/resultados.js';
import { bajarZip, hayZip } from '../zip.js';
import { cuantos } from '../utils.js';

const ruta = clave => `campanas/${clave}/planillasContratista`;
export function abrirPlanillasContratista(clave) { state.planillasContr = { clave }; render(); }
export function cerrarPlanillasContratista() { state.planillasContr = null; render(); }

// Lo guardado: { archivo, subido: { fecha, por }, filas: { [codigo]: fila }, correcciones: { [codigo]: { lecturas, x, final, equipo } } }
export const datosPlanillas = clave => state.campanas?.[clave]?.planillasContratista || null;
const limpio = o => JSON.parse(JSON.stringify(o)); // sin undefined (Firebase no los acepta)

export async function subirExcelContratista(clave, files) {
  if (!files?.length) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para leer Excel. Revisa la conexión.');
  try {
    const a = await leerArchivo(files[0]);
    let leido = null;
    for (const n of a.orden) { const r = leerPlanillasContratista(a.hojas[n]); if (r.filas.length) { leido = r; break; } if (!leido) leido = r; }
    if (!leido?.filas.length) return showToast(leido?.faltan?.length ? `No se encontraron las columnas del Excel del contratista (número DGEHM, fecha y hora de instalación y de retiro)` : 'El Excel no trae filas');
    const filas = Object.fromEntries(leido.filas.map(f => [f.codigo, f]));
    // Se conservan las correcciones de los casos que siguen en el Excel
    const previas = datosPlanillas(clave)?.correcciones || {};
    const correcciones = Object.fromEntries(Object.entries(previas).filter(([k]) => filas[k]));
    await set(ref(db, ruta(clave)), limpio({ archivo: a.nombre, subido: { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' }, filas, correcciones }));
    showToast(`${cuantos(leido.filas.length, 'planilla leída', 'planillas leídas')} de ${a.nombre}`);
  } catch (err) {
    showToast('No se pudo leer el Excel: ' + err.message);
  }
}

// Corrección de lo mal digitado: lecturas (0, 1, 2), x, final, equipo
export function setCorreccionPlanilla(clave, codigo, campo, valor) {
  const v = String(valor ?? '').trim();
  const c = { ...(datosPlanillas(clave)?.correcciones?.[codigo] || {}) };
  if (/^lectura[012]$/.test(campo)) {
    const fila = datosPlanillas(clave)?.filas?.[codigo] || {};
    const base = c.lecturas || fila.lecturas || ['', '', ''];
    const l = [0, 1, 2].map(i => String(base[i] ?? ''));
    l[Number(campo.slice(-1))] = v;
    c.lecturas = l;
  } else if (['x', 'final', 'equipo'].includes(campo)) c[campo] = v;
  else return;
  update(ref(db, ruta(clave) + '/correcciones'), { [codigo]: limpio(c) });
}
export function quitarCorreccionPlanilla(clave, codigo) { update(ref(db, ruta(clave) + '/correcciones'), { [codigo]: null }); }

// Revisión de todas las filas con los TXT de la campaña (en memoria o lo guardado del análisis)
export function revisionPlanillas(clave) {
  const d = datosPlanillas(clave); if (!d?.filas) return null;
  const g = state.campanas?.[clave] || {};
  const porCodigo = {};
  Object.entries(g.casos || {}).forEach(([id, c]) => { [c.codigo, c.codigoEnte].filter(Boolean).forEach(k => { porCodigo[normalizarCodigo(k)] = { id, c }; }); });
  const filas = Object.values(d.filas).map(f => ({ ...f, lecturas: f.lecturas || null, x: f.x ?? null, inicialExcel: f.inicialExcel ?? null, finalExcel: f.finalExcel ?? null }));
  const correcciones = d.correcciones || {};
  const repetidos = equiposRepetidos(filas, correcciones);
  const lista = filas.map(r => {
    const caso = porCodigo[r.codigo];
    const mem = caso && txtEnMemoriaDe(clave, caso.id);
    const original = mem ? (mem.original ?? mem.texto) : null;
    const fechas = original ? registrosTXT(original).filas.map(x => x.fecha) : null;
    const actuales = mem ? registrosTXT(mem.texto).filas.map(x => x.fecha) : null;
    const a = caso?.c?.resultado?.analisis;
    const txt = actuales?.length ? { inicio: actuales[0], fin: actuales[actuales.length - 1] } : a?.inicio ? { inicio: a.inicio, fin: a.fin } : null;
    const rev = revisarFila(r, { enCampana: !!caso, txt, fechas, equipoApp: caso ? instalacionDeCaso(caso.c, state.records)?.serie : null, repetido: repetidos[r.codigo], correccion: correcciones[r.codigo] });
    return { r, id: caso?.id || null, ...rev, correccion: correcciones[r.codigo] || null, enMemoria: !!mem, recortado: mem?.recorte || null };
  }).sort((x, y) => x.r.codigo.localeCompare(y.r.codigo));
  // Casos medidos de la campaña que no vienen en el Excel
  const enExcel = new Set(filas.map(f => f.codigo));
  const sinPlanilla = Object.values(g.casos || {}).filter(c => (c.resultado?.analisis || instalacionDeCaso(c, state.records)) && !enExcel.has(normalizarCodigo(c.codigo || c.codigoEnte))).map(c => c.codigo || c.codigoEnte).sort();
  return { lista, sinPlanilla, archivo: d.archivo, subido: d.subido };
}

// Recorta los TXT en memoria para que cuadren con las horas de la planilla y los vuelve a analizar
export function recortarParaPlanillas(clave) {
  const rev = revisionPlanillas(clave); if (!rev) return;
  const aRecortar = rev.lista.filter(x => x.recorte && x.enMemoria);
  if (!aRecortar.length) return showToast('No hay TXT por recortar');
  for (const x of aRecortar) {
    const a = txtEnMemoriaDe(clave, x.id);
    const original = a.original ?? a.texto;
    Object.assign(a, { original, texto: quitarRegistros(original, x.recorte.ini, x.recorte.fin), recorte: { ini: x.recorte.ini, fin: x.recorte.fin, total: x.recorte.total } });
  }
  showToast(`${aRecortar.length} ${aRecortar.length === 1 ? 'TXT recortado' : 'TXT recortados'}: revisa el análisis y guarda los resultados`);
  const ids = new Set(Object.keys(state.campanas?.[clave]?.casos || {}));
  const archivos = [...ids].map(id => txtEnMemoriaDe(clave, id)).filter(Boolean);
  return analizarArchivos(clave, archivos);
}

// Qué se sube al sistema de cada caso de la campaña: los CR válidos hasta completar los obligatorios y las DA y DF del mes (MT y BT juntas)
function subidaCampana(clave) {
  const c = agruparCampanas(state.records, hoyLocal(), state.campanas).find(x => x.clave === clave); if (!c) return {};
  const pert = filasPerturbacionesMes(c);
  return Object.assign(subidaCR(filasResultados(c), obligatoriosDe(state.campanas?.[clave], c.area)), ...['DA', 'DF'].map(t => subidaPerturbaciones(pert.filter(f => f.caso.tipo === t), aSubirDe(state.campanas, c, t)).estado));
}
const CARPETA = { sube: 'Se suben', no_sube: 'No se suben', no_entra: 'No se suben', pendiente: 'Por revisar' };

// Los TXT listos para subir al sistema de DELSUR (recortados y en su formato), con el mismo nombre. Varios van en un
// solo ZIP, en carpetas: los que se suben, los que no (fallidos o después del corte) y los que faltan de revisar
export async function bajarTXTPlanillas(clave) {
  const rev = revisionPlanillas(clave); if (!rev) return;
  const listos = rev.lista.filter(x => x.enMemoria); const n = listos.length;
  if (!n) return showToast('Sube los TXT en "Analizar TXT" para bajarlos listos');
  const sinRecortar = listos.filter(x => x.recorte).length; const falta = sinRecortar ? `. ${sinRecortar} todavía sin recortar` : ''; const de = x => { const a = txtEnMemoriaDe(clave, x.id); return [a.nombre, corregirTXT(a.texto).texto]; };
  if (n === 1 || !hayZip()) { listos.forEach((x, i) => setTimeout(() => bajarTexto(...de(x)), i * 400)); return showToast(`${n} TXT${falta}`); }
  const g = state.campanas?.[clave] || {}; const estado = subidaCampana(clave); const casos = g.casos || {}; const cuenta = {}; const archivos = [];
  await conProgreso('Preparando los TXT', n, async () => {
    for (const x of listos) { const c = casos[x.id] || {}; const k = CARPETA[estado[c.codigo || c.codigoEnte]] || CARPETA.pendiente; const [nombre, contenido] = de(x); cuenta[k] = (cuenta[k] || 0) + 1; archivos.push({ ruta: `${k}/${nombre}`, contenido }); await avance(archivos.length); }
    bajarZip(archivos, `TXT DELSUR ${g.area || ''} ${nombreCampana(g)}.zip`.replace(/ +/g, ' '));
  });
  const partes = [['Se suben', 'se suben'], ['No se suben', 'no se suben'], ['Por revisar', 'por revisar']].filter(([k]) => cuenta[k]).map(([k, t]) => `${cuenta[k]} ${t}`);
  if (archivos.length) showToast(`ZIP con ${n} TXT: ${partes.join(', ')}${falta}`);
}

async function copiar(texto, ok) {
  try { await navigator.clipboard.writeText(texto); showToast(ok); } catch { showToast('No se pudo copiar'); }
}
export function copiarTablaPlanillas(clave) {
  const rev = revisionPlanillas(clave); if (!rev) return;
  const filas = rev.lista.filter(x => x.estado !== 'error').map(x => filaParaCopiar(x.r, x.energia));
  const errores = rev.lista.length - filas.length;
  copiar(tablaParaCopiar(filas), `Tabla copiada (${cuantos(filas.length, 'caso', 'casos')})${errores ? ` · faltan ${errores} con errores` : ''}`);
}
export const copiarValorPlanilla = valor => copiar(String(valor), `Copiado: ${valor}`);
