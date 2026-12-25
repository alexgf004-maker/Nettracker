// Estudio de varios puntos de BT (Fase 3): se guarda en el caso FT de la campaña (campanas/{clave}/casos/{id}/ft/estudio)
// o en el expediente del reclamo (reclamos/{id}/estudio). Los TXT de los puntos se guardan comprimidos aparte
// (archivosEstudio/…) y se leen al abrir el estudio. Un punto también puede usar una medición del reclamo ya analizada.
import { db, get, push, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { leerTension, tipoDeTXT } from '../domain/reclamo.js';
import { PLACAS_TAP, placaDe } from '../domain/tap.js';
import { analizarPunto, diagnosticoEstudio, tapEstudio } from '../domain/estudio-bt.js';
import { digitoInstalacion } from '../domain/analisis-bt.js';
import { CIERRE_NO_PROCEDENTE, codigoCPTI, FIRMANTES_VACIOS, inspeccionSugerida, modeloMemo, NOTIFICAR, recomendacionesMemo, siguienteCorrelativo } from '../domain/memo-bt.js';
import { modeloCierre, remedicionDeCampana, remedicionDeReclamo, trabajosCierre } from '../domain/memo-cierre.js';
import { medicionesExpediente, puntosEstudioDeReclamo, todosFT } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { descargarDocx } from '../docx.js';
import { generarDocxMemo } from '../docx-memo.js';
import { defMemo, partesGraficaWord, rotulosPorDia } from '../graficas-word.js';
import { comprimir, descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';
import { configCartas } from './documentos.js';
import { cargarFotosEstudio, imagenFotoWord } from './fotos-memo.js';
import { ANEXOS_FOTO, bloqueFotos, fechaFoto } from '../domain/fotos-memo.js';
import { exportarInformeExpediente, imagenDeConfig } from './informe.js';
import { dibujoAlDia, dibujoDelCaso, imagenPlano } from './plano-caso.js';
import { redDelCaso } from './levantamiento-caso.js';

// Dónde vive el estudio y sus archivos
export const rutaEstudio = e => (e.tipo === 'reclamo' ? `reclamos/${e.id}/estudio` : `campanas/${e.clave}/casos/${e.id}/ft/estudio`);
const rutaArchivos = (e, pid) => `archivosEstudio/${e.tipo === 'reclamo' ? 'reclamo/' + e.id : e.clave + '/' + e.id}/${pid}`;
// El estudio guardado (de la base, siempre al día)
export function datosEstudio(e = state.estudio) {
  if (!e) return null;
  return (e.tipo === 'reclamo' ? state.reclamos?.[e.id]?.estudio : state.campanas?.[e.clave]?.casos?.[e.id]?.ft?.estudio) || {};
}

const leerArchivo = file => new Promise((resolve, reject) => {
  const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsText(file);
});

// tipo: 'campana' | 'reclamo'; clave: la de la campaña (o 'reclamo'); id: caso o expediente. datos.ir: 'memo', 'informe' o
// 'cierre' para entrar directo a ese documento, o 'comparar'
let alturaAntes = 0;
export async function abrirEstudio(tipo, clave, id, datos = {}) {
  if (!state.estudio) alturaAntes = window.scrollY;
  const caso = tipo === 'reclamo' ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id];
  state.estudio = { tipo, clave, id, tab: state.tab, codigo: datos.codigo || '', nombre: caso?.nombre || '', trafoCaso: datos.trafoCaso || '', lecturas: {}, cargando: true, ver: {} };
  render(); window.scrollTo(0, 0);
  const est = datosEstudio();
  // El transformador del caso se toma del caso la primera vez (se puede corregir)
  if (!est.trafoCaso && datos.trafoCaso) update(ref(db, rutaEstudio(state.estudio)), { trafoCaso: datos.trafoCaso });
  const nuevos = tipo === 'reclamo' ? puntosNuevosDelReclamo(state.estudio, est) : {};
  await Promise.all([...Object.entries(est.puntos || {}), ...Object.entries(nuevos)].map(([pid, p]) => cargarLectura(pid, p)));
  await cargarFotosEstudio(state.estudio);
  await cargarRemedicion();
  if (!state.estudio) return;
  Object.assign(state.estudio, { cargando: false, ...pasoDeEntrada(datos.ir) });
  render();
}
// Entra al documento pedido, al memo de cierre si ya se remidió o, si no, al primer paso que falta
function pasoDeEntrada(ir) {
  if (ir === 'comparar') return { paso: ir }; // de vuelta del levantamiento
  if (ir) return { paso: 'memo', doc: ir };
  const est = datosEstudio(); const puntos = puntosEstudio();
  if (est.cierre?.codigo || remedicionEstudio()) return { paso: 'memo', doc: 'cierre' };
  if (!puntos.length || puntos.some(p => !p.analisis)) return { paso: 'puntos' };
  if (est.memo?.codigo) return { paso: 'memo', doc: 'memo' };
  return { paso: 'comparar' };
}
export function irPasoEstudio(paso, doc = null) {
  const e = state.estudio; if (!e) return;
  const otro = e.paso !== paso; Object.assign(e, { paso, fotoMarcar: null }, doc ? { doc } : {});
  render(); if (otro) window.scrollTo(0, 0);
}
// Abrir o cerrar una parte del paso (un punto, los valores por fase, la red y las placas…)
export function verEstudio(k, si) { const e = state.estudio; if (!e) return; e.ver = { ...e.ver, [k]: si }; render(); }
// Mediciones del reclamo ya analizadas que todavía no están en el estudio (ni se quitaron a propósito): se agregan solas
function puntosNuevosDelReclamo(e, est) {
  const exp = state.reclamos?.[e.id]; if (!exp) return {};
  const usados = new Set(Object.values(est.puntos || {}).map(p => p.instId).filter(Boolean));
  const quitados = est.quitados || {};
  const base = Date.now(); const out = {};
  puntosEstudioDeReclamo(exp, medicionesExpediente({ ...exp, id: e.id }, state.records, hoyLocal()))
    .filter(p => !usados.has(p.instId) && !quitados[p.instId])
    .forEach((p, i) => { const r = push(ref(db, rutaEstudio(e) + '/puntos'), { ...p, orden: base + i }); out[r.key] = p; });
  return out;
}
export function cerrarEstudio() { state.estudio = null; render(); window.scrollTo(0, alturaAntes); }

// Lee el TXT de tensión de un punto (el suyo o el de la medición del reclamo que usa); null si no está guardado
export async function leerTXTPunto(e, pid, p) {
  let gz = null;
  if (p.archivo) gz = (await get(ref(db, rutaArchivos(e, pid)))).val()?.gz;
  else if (p.instId) gz = (await get(ref(db, `archivosReclamo/${p.instId}/tension`))).val()?.gz;
  return gz ? leerTension(await descomprimir(gz)) : null;
}
async function cargarLectura(pid, p) {
  const e = state.estudio; if (!e) return;
  try {
    const d = await leerTXTPunto(e, pid, p);
    if (state.estudio === e && d) e.lecturas[pid] = d;
  } catch (err) {
    showToast(`No se pudo leer el TXT de ${p.nombre || 'un punto'}: ${err.message}`);
  }
}

// La urbanidad (todos los puntos) y el tipo de instalación (el usuario) se toman del caso si los tiene (pedido del equipo)
export function agregarPuntoEstudio(rol) {
  const e = state.estudio; if (!e) return;
  const c = (e.tipo === 'reclamo' ? state.reclamos?.[e.id] : state.campanas?.[e.clave]?.casos?.[e.id]) || {};
  const nombres = { usuario: 'Usuario', transformador: e.trafoCaso || 'Transformador', muestra: 'P1' };
  const urbanidad = /^R/i.test(String(c.urbanidad || '')) ? 'R' : 'U';
  const fases = (rol === 'usuario' && digitoInstalacion(c.tipoInstalacion)) || 2;
  push(ref(db, rutaEstudio(e) + '/puntos'), { rol, nombre: nombres[rol] || '', fases, urbanidad, vll: 240, orden: Date.now() });
}
export function quitarPuntoEstudio(pid) {
  const e = state.estudio; if (!e) return;
  if (!confirm('¿Quitar este punto del estudio?')) return;
  // Si venía de una medición del reclamo, no se vuelve a agregar sola
  const instId = datosEstudio(e).puntos?.[pid]?.instId;
  if (instId) update(ref(db, `${rutaEstudio(e)}/quitados`), { [instId]: true });
  remove(ref(db, `${rutaEstudio(e)}/puntos/${pid}`));
  remove(ref(db, rutaArchivos(e, pid)));
  delete e.lecturas[pid];
}
// Campos de un punto: rol, nombre, fases, urbanidad, kva, kvaSistema, vll, distancia, faseConexion, notas, tap…
export function setPuntoEstudio(pid, campo, valor) {
  const e = state.estudio; if (!e) return;
  const v = typeof valor === 'boolean' ? valor : String(valor ?? '').trim();
  update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { [campo]: v === '' ? null : v });
}

// TXT de tensión de un punto: se guarda comprimido y se lee al momento
export async function subirTXTPunto(pid, files) {
  const e = state.estudio; const f = files?.[0]; if (!e || !f) return;
  const texto = await leerArchivo(f);
  const d = leerTension(texto);
  if (!d || tipoDeTXT(texto) === null) return showToast(`${f.name} no es un TXT de tensión del ECAMEC`);
  await set(ref(db, rutaArchivos(e, pid)), { nombre: f.name, gz: await comprimir(texto) });
  await update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { archivo: f.name, instId: null });
  e.lecturas[pid] = d; e.ver = { ...e.ver, [`p:${pid}`]: true }; // queda abierto para completar sus datos
  showToast(`${f.name}: ${d.n} registros`);
  render();
}
// Usar una medición del reclamo ya analizada (su TXT ya está guardado)
export async function usarMedicionPunto(pid, instId) {
  const e = state.estudio; if (!e) return;
  if (!instId) { update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { instId: null }); delete e.lecturas[pid]; return render(); }
  await update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { instId, archivo: null });
  remove(ref(db, rutaArchivos(e, pid)));
  await cargarLectura(pid, { instId });
  if (state.estudio) state.estudio.ver = { ...state.estudio.ver, [`p:${pid}`]: true };
  if (!state.estudio?.lecturas[pid]) showToast('Esa medición no tiene guardado su TXT de tensión: analízala primero en el reclamo');
  render();
}

// Diagnóstico de entrada (pedido del equipo): si el estudio todavía no tiene, se guarda el sugerido en cuanto el usuario y
// el trafo están medidos. Sigue siendo editable; si se borra, vuelve a sugerirse al abrir el estudio otra vez.
export function diagnosticoDeEntrada(e = state.estudio) {
  if (!e || e.cargando || e.diagPuesto) return;
  const est = datosEstudio(e); if (est.diagnostico) return;
  const puntos = puntosEstudio(est, e.lecturas).filter(p => p.analisis);
  const sug = diagnosticoEstudio(puntos.find(p => p.rol === 'transformador')?.analisis, puntos.find(p => p.rol === 'usuario')?.analisis);
  if (!sug) return;
  e.diagPuesto = true;
  update(ref(db, rutaEstudio(e)), { diagnostico: sug.texto });
}

// Datos generales del estudio: trafoCaso, trafoVerificado, diagnostico, repotenciar, objetivo, tamanos, escenario/…, tap/…
export function setEstudio(campo, valor) {
  const e = state.estudio; if (!e) return;
  const v = typeof valor === 'boolean' ? valor : String(valor ?? '').trim();
  update(ref(db, rutaEstudio(e)), { [campo]: v === '' ? null : v });
}
// TAP del estudio: al elegir la red se llenan las placas
export function setTapEstudio(campo, valor, i = null) {
  const e = state.estudio; if (!e) return;
  const tap = { red: '', placas: ['', '', '', '', ''], actual: '', ...(datosEstudio().tap || {}) };
  if (campo === 'red') { tap.red = valor; tap.placas = (PLACAS_TAP[valor]?.v || [null, null, null, null, null]).map(x => (x ? String(x) : '')); }
  else if (campo === 'placa') { tap.placas = [...(tap.placas || [])]; tap.placas[i] = String(valor || '').trim(); }
  else tap[campo] = valor;
  update(ref(db, rutaEstudio(e)), { tap });
}

// Contenido de los anexos del memo: qué va de cada punto y de la simulación
export function setIncluirPunto(pid, clave, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaEstudio(e)}/puntos/${pid}/incluir`), { [clave]: !!valor });
}
export function setSimulacionMemo(clave, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaEstudio(e)}/simulacionMemo`), { [clave]: !!valor });
}

// TAP con tapón: usar la posición calculada con el trafo vecino (y como TAP actual del estudio si no hay)
export async function usarTapVecino(pid, pos) {
  const e = state.estudio; if (!e) return;
  await update(ref(db, `${rutaEstudio(e)}/puntos/${pid}`), { tapDeducido: String(pos) });
  if (!String(datosEstudio().tap?.actual || '').trim()) setTapEstudio('actual', String(pos));
}

// ── MEMO CPT I (Fase 5) ──

// Puntos del estudio con su análisis (en el orden en que se agregaron)
export function puntosEstudio(est = datosEstudio(), lecturas = state.estudio?.lecturas || {}) {
  return Object.entries(est.puntos || {}).sort(([, a], [, b]) => (a.orden || 0) - (b.orden || 0))
    .map(([pid, p]) => ({ ...p, pid, analisis: lecturas[pid] ? analizarPunto(lecturas[pid], p) : null }));
}

// Datos del caso que lleva el memo (del caso de la campaña o del expediente del reclamo) y su fecha límite de 90 días
export function contextoMemo(e = state.estudio) {
  const est = datosEstudio(e); const puntos = puntosEstudio(est, e.lecturas);
  const c = e.tipo === 'reclamo' ? state.reclamos?.[e.id] || {} : state.campanas?.[e.clave]?.casos?.[e.id] || {};
  const hoy = hoyLocal();
  const ft = todosFT(e.tipo === 'reclamo' ? {} : { [e.clave]: state.campanas?.[e.clave] }, e.tipo === 'reclamo' ? state.reclamos : {}, state.records, hoy).find(f => f.id === e.id);
  const tap = est.tap || {};
  const analizados = puntos.filter(p => p.analisis);
  const rt = analizados.length && placaDe(tap, tap.actual) ? tapEstudio(analizados, tap) : null;
  return {
    tipo: e.tipo, est, puntos, rt, limite: ft?.limite || null, dibujo: dibujoDelCaso(e), red: redDelCaso(e),
    caso: { codigo: e.codigo || c.codigo || c.codigoEnte || '', nc: c.nc || '', nombre: c.nombre || '', direccion: c.direccion || c.direccionEnte || '', medidor: c.medidor || '', alimentador: c.alimentador || '', ft: !!ft },
  };
}
export const firmantesMemo = () => FIRMANTES_VACIOS.map((f, i) => ({ ...f, ...(state.configMemoBT?.firmantes?.[i] || {}) }));
// Código que se asignará al descargar: el escrito a mano o el siguiente del año de la fecha del memo
export function codigoPropuesto(memo = {}) {
  const anio = Number(String(memo.fecha || hoyLocal()).slice(0, 4));
  const n = Number(memo.numero) || siguienteCorrelativo(state.configMemoBT?.ultimos, anio);
  return { n, anio, codigo: codigoCPTI(n, anio) };
}

const rutaMemo = () => `${rutaEstudio(state.estudio)}/memo`;
// Campos del memo: asunto, fecha, fechaLimite, numero, codigo, region, alimentador, privada, extras, textos/apertura…
export function setMemo(campo, valor) {
  if (!state.estudio) return;
  const v = typeof valor === 'boolean' ? valor : String(valor ?? '');
  update(ref(db, rutaMemo()), { [campo]: typeof v === 'string' && !v.trim() ? null : v });
}
// Recomendación sugerida: marcarla o quitarla, o editar su texto
export function marcarRecMemo(clave, marcada) { setMemo(`quitar/${clave}`, !marcada); }
export function textoRecMemo(clave, texto) { setMemo(`rec/${clave}`, texto); }
// Firmantes (para todos los memos): config/memoBT/firmantes/{i}
export function setFirmanteMemo(i, campo, valor) {
  update(ref(db, `config/memoBT/firmantes/${i}`), { [campo]: String(valor || '').trim() || null });
}

// Logo de la configuración de cartas e informes (si no hay o no se puede leer, el memo sale sin logo)
const logoMemo = () => imagenDeConfig(configCartas().logo).catch(() => null);

// Descarga el Word. La primera vez asigna el código CPT I (correlativo del año) y lo guarda en el memo
export async function descargarMemo() {
  const e = state.estudio; if (!e) return;
  if ((await dibujoAlDia(e))?.error) return showToast('No se pudo leer el dibujo del caso: revisa la conexión');
  const ctx = contextoMemo(e); const memo = ctx.est.memo || {};
  const fecha = memo.fecha || hoyLocal();
  let codigo = memo.codigo;
  if (!codigo) {
    const p = codigoPropuesto({ ...memo, fecha });
    codigo = p.codigo;
    const ultimo = Number(state.configMemoBT?.ultimos?.[p.anio]) || 0;
    if (p.n > ultimo) await set(ref(db, `config/memoBT/ultimos/${p.anio}`), p.n);
    await update(ref(db, rutaMemo()), { codigo, fecha, numero: null });
  }
  const m = modeloMemo({ ...ctx, est: { ...ctx.est, memo: { ...memo, fecha, codigo } } }, { fecha, codigoCPTI: codigo, firmantes: firmantesMemo() });
  const puestas = graficasMemo(m.anexos, ctx.puntos); await imagenPlano(m.anexos);
  // Fotografías: cada foto dibujada con sus números y la fecha para el Word
  const bfs = m.anexos.filter(b => b.t === 'fotos');
  if (bfs.length) {
    for (const f of bfs.flatMap(bf => bf.secciones.flatMap(x => x.fotos))) {
      const src = e.fotosSrc?.[f.fid];
      if (src) f.bloque = { t: 'imagen', ...(await imagenFotoWord(src, f, fechaFoto(f.fecha)).catch(() => ({}))) };
      if (!f.bloque?.png) f.bloque = null;
    }
  }
  await update(ref(db, rutaMemo()), { descargado: { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' } });
  descargarDocx(generarDocxMemo(m, 'innova', { logo: await logoMemo() }), `MEMO_${codigo.replace(/\s+/g, '_')}_${String(ctx.caso.codigo || e.id).replace(/[^\w-]+/g, '_')}.docx`);
  showToast(`Memo ${codigo} descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}`);
}

// Informe no procedente BT con el formato del de MT (pedido del equipo): las mediciones del reclamo (usuario y DS), el
// texto de la inspección y las fotos del estudio (anexos y fotografías) ordenadas como en el memo
export function setInformeNP(campo, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaEstudio(e)}/informeNP`), { [campo]: String(valor ?? '').trim() || null });
}
export async function descargarInformeNoProcedente() {
  const e = state.estudio; if (!e || e.tipo !== 'reclamo') return;
  const ctx = contextoMemo(e); const inf = ctx.est.informeNP || {};
  const fotos = [...ANEXOS_FOTO.map(ax => bloqueFotos(ctx.est.fotos, { anexo: ax.clave })), bloqueFotos(ctx.est.fotos)].filter(Boolean);
  for (const f of fotos.flatMap(bf => bf.secciones.flatMap(x => x.fotos))) {
    const src = e.fotosSrc?.[f.fid];
    if (src) f.bloque = { t: 'imagen', ...(await imagenFotoWord(src, f, fechaFoto(f.fecha)).catch(() => ({}))) };
    if (!f.bloque?.png) f.bloque = null;
  }
  await exportarInformeExpediente(e.id, null, { inspeccion: inf.inspeccion ?? inspeccionSugerida(ctx), cierre: inf.cierre ?? CIERRE_NO_PROCEDENTE, fotos });
}

// Las gráficas de los anexos van como gráficas de Word (pedido del equipo), con los datos de cada punto del estudio;
// sin datos queda el recuadro para pegarla. Devuelve cuántas se pusieron.
export function graficasMemo(anexos, puntos) {
  const defs = anexos.map(b => (b.t === 'grafica' && b.g ? defMemo(b.g, puntos.find(x => x.pid === b.g.pid)?.analisis) : null));
  // Las que se comparan (antes y después) llevan la misma escala y un rótulo por día, para que quepan en una hoja
  const juntas = defs.filter((d, i) => d && anexos[i].g.comparar);
  if (juntas.length) { const y = { min: Math.min(...juntas.map(d => d.y.min)), max: Math.max(...juntas.map(d => d.y.max)) }; juntas.forEach(d => { d.y = y; Object.assign(d, rotulosPorDia(d.categorias)); }); }
  let n = 0;
  defs.forEach((def, i) => {
    if (!def) return;
    anexos[i] = { t: 'grafico', ...partesGraficaWord(def), cm: 17, altoCm: anexos[i].g.comparar ? 7.2 : 9 }; n++; // 9 es el tamaño de siempre (el equipo las vio aplastadas más bajas)
  });
  return n;
}

// ── MEMO DE CIERRE (Fase 6) ──

// TXT de la remedición, para la hoja "Antes y después" y su perfil: el del seguimiento FT o el de la medición RE2
export async function leerTXTRemedicion(e) {
  const rem = remedicionEstudio(e); if (!rem) return null;
  const gz = (await get(ref(db, rem.instId ? `archivosReclamo/${rem.instId}/tension` : `archivosRemedicion/${e.clave}/${e.id}`))).val()?.gz;
  return gz ? leerTension(await descomprimir(gz)) : null;
}
async function cargarRemedicion() {
  const e = state.estudio; if (!e) return;
  try {
    const d = await leerTXTRemedicion(e);
    if (state.estudio === e && d) e.lecturaRem = d;
  } catch { /* sin el TXT el memo sale sin esa hoja y la revisión lo avisa */ }
}
// Remedición del caso: el análisis del TXT del seguimiento FT (campaña) o la medición RE2 del expediente (reclamo)
export function remedicionEstudio(e = state.estudio) {
  let rem;
  if (e.tipo === 'reclamo') {
    const exp = state.reclamos?.[e.id];
    rem = exp ? remedicionDeReclamo(medicionesExpediente({ ...exp, id: e.id }, state.records, hoyLocal())) : null;
  } else rem = remedicionDeCampana(state.campanas?.[e.clave]?.casos?.[e.id]?.ft?.remedicion);
  if (!rem || !e.lecturaRem) return rem;
  // Con las fases y la tolerancia del usuario del estudio, para comparar lo mismo
  const u = Object.values(datosEstudio(e).puntos || {}).find(p => p.rol === 'usuario') || {};
  return { ...rem, analisis: analizarPunto(e.lecturaRem, { fases: u.fases, urbanidad: u.urbanidad, vll: u.vll }) };
}
const rutaCierre = () => `${rutaEstudio(state.estudio)}/cierre`;
// Campos del cierre: fecha, numero, codigo, tapFinal, unidadNueva, textos/resumen, textos/trabajos, textos/frase…
export function setCierre(campo, valor) {
  if (!state.estudio) return;
  const v = String(valor ?? '');
  update(ref(db, rutaCierre()), { [campo]: v.trim() ? v : null });
}
export function agregarTrabajoCierre(texto = '') {
  if (!state.estudio) return;
  push(ref(db, rutaCierre() + '/trabajos'), { texto, orden: Date.now() });
}
// Trae como trabajos las recomendaciones del memo CPT I (sin "Notificar…"), las que todavía no están
export function traerRecomendacionesCierre() {
  const e = state.estudio; if (!e) return;
  const ctx = contextoMemo(e);
  const ya = new Set(trabajosCierre(ctx.est.cierre).map(t => String(t.texto || '').trim()));
  const nuevas = recomendacionesMemo(ctx).filter(r => r !== NOTIFICAR && !ya.has(r));
  if (!nuevas.length) return showToast('No hay recomendaciones nuevas que traer');
  const base = Date.now();
  const datos = Object.fromEntries(nuevas.map((texto, i) => [push(ref(db, rutaCierre() + '/trabajos')).key, { texto, orden: base + i }]));
  update(ref(db, rutaCierre() + '/trabajos'), datos);
}
export function setTrabajoCierre(tid, campo, valor) {
  if (!state.estudio) return;
  update(ref(db, `${rutaCierre()}/trabajos/${tid}`), { [campo]: String(valor || '').trim() || null });
}
export function quitarTrabajoCierre(tid) {
  if (!state.estudio || !confirm('¿Quitar este trabajo del cierre?')) return;
  remove(ref(db, `${rutaCierre()}/trabajos/${tid}`));
}

// Descarga el Word del cierre; la primera vez asigna el código CPT I (mismo correlativo que los memos)
export async function descargarCierre() {
  const e = state.estudio; if (!e) return;
  const ctx = contextoMemo(e); const cierre = ctx.est.cierre || {};
  const fecha = cierre.fecha || hoyLocal();
  let codigo = cierre.codigo;
  if (!codigo) {
    const p = codigoPropuesto({ ...cierre, fecha });
    codigo = p.codigo;
    const ultimo = Number(state.configMemoBT?.ultimos?.[p.anio]) || 0;
    if (p.n > ultimo) await set(ref(db, `config/memoBT/ultimos/${p.anio}`), p.n);
    await update(ref(db, rutaCierre()), { codigo, fecha, numero: null });
  }
  const est = { ...ctx.est, cierre: { ...cierre, fecha, codigo } };
  const rem = remedicionEstudio(e);
  const m = modeloCierre({ ...ctx, est }, rem, { fecha, codigoCPTI: codigo, firmantes: firmantesMemo() });
  // Las gráficas van puestas, como en el memo CPT I: las del estudio y las del antes y después
  const usuario = ctx.puntos.find(x => x.rol === 'usuario' && x.analisis);
  const puestas = graficasMemo(m.anexos, [...ctx.puntos, { pid: 'antes', analisis: usuario?.analisis }, { pid: 'despues', analisis: rem?.analisis }]);
  await update(ref(db, rutaCierre()), { descargado: { fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' } });
  descargarDocx(generarDocxMemo(m, 'innova', { logo: await logoMemo() }), `MEMO_${codigo.replace(/\s+/g, '_')}_CIERRE_${String(ctx.caso.codigo || e.id).replace(/[^\w-]+/g, '_')}.docx`);
  showToast(`Memo de cierre ${codigo} descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}`);
}
