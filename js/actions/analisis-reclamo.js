// Análisis de un reclamo: subir los TXT, ajustar los datos de la medición y guardarlo en el reclamo.
// Los TXT se guardan comprimidos en archivosReclamo/{id} (se leen solo al abrir el análisis) y en el
// reclamo queda lo mínimo: datos de la medición, nombres de los archivos y el resultado.
import { db, get, ref, update } from '../firebase.js';
import { nuevaProyeccionTap, PLACAS_TAP } from '../domain/tap.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { registrosTXT } from '../domain/recorte.js';
import { bajarTexto } from './resultados.js';
import { campoDeMinutos, minutosDeCampo, recortarTXT, catalogoSeries, factorMultiplicador, fasesConTension, fasesDe, leerTension, MAX_UNIDADES_COMBO, resumenGuardado, sugerirNominal, tipoDeTXT } from '../domain/reclamo.js';
import { hoyLocal, normalizarCodigo } from '../domain/trabajo.js';
import { minutosDeFecha } from '../domain/analisis.js';
import { analisisActivo, calculoReclamo, minimosReclamo, fechasContratista, periodoParcial, VARIABLES_INICIALES } from '../views/analisis-reclamo.js';
import { instaladaPorContratista } from '../domain/expedientes.js';
import { devolucionAlRetirar } from '../domain/inventario.js';
import { SEDE_PLANTEL } from '../config.js';
import { userArea } from '../config.js';
import { render } from '../views/render.js';

// ── Compresión (gzip + base64) para no guardar 2 MB de texto por reclamo ──
export async function comprimir(texto) {
  const datos = await new Response(new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(datos); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export async function descomprimir(b64) {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

export const paramsIniciales = r => ({
  usuario: '', fases: 3, nominal: '', red: r.areaInstalacion === 'CPT BT' ? 'urbano_bt' : 'urbano_mt', kva: '', vll: '',
});

// Análisis parcial (pedido del equipo): con el TXT de una descarga mientras el equipo sigue en campo. Se guarda aparte
// (analisisParcial y archivosReclamo/{id}/parcial): no decide el FT ni cuenta para plazos; el del retiro lo reemplaza.
const rutaArchivos = (id, parcial) => 'archivosReclamo/' + id + (parcial ? '/parcial' : '');
export async function abrirAnalisisReclamo(id, opciones = {}) {
  const r = state.records.find(x => x.id === id); if (!r) return;
  const parcial = opciones.parcial ?? !r.retirado;
  const g = parcial ? r.analisisParcial : r.analisisReclamo;
  // El primer parcial toma los datos de la medición que ya se hubieran puesto; el final, los del parcial
  const base = g?.params || (parcial ? r.analisisReclamo?.params : r.analisisParcial?.params) || {};
  if (!state.analisisReclamo) alturaAntes = window.scrollY;
  state.analisisReclamo = { id, parcial, tab: state.tab, params: { ...paramsIniciales(r), ...base }, tension: null, armonicos: null, cargando: !!g?.archivos };
  render(); window.scrollTo(0, 0);
  if (!g?.archivos) return;
  try {
    const snap = await get(ref(db, rutaArchivos(id, parcial)));
    const a = state.analisisReclamo; if (a?.id !== id) return;
    const guardados = snap.exists() ? snap.val() : {};
    for (const tipo of ['tension', 'armonicos']) {
      if (guardados[tipo]?.gz) a[tipo] = { nombre: guardados[tipo].nombre, texto: await descomprimir(guardados[tipo].gz) };
    }
  } catch (err) {
    if (state.analisisReclamo?.id === id) state.analisisReclamo.error = err.message;
  }
  if (state.analisisReclamo?.id === id) state.analisisReclamo.cargando = false;
  render();
}
// Mínimos de los análisis DT guardados antes de que se guardaran con el resultado: se leen de su TXT al abrir el reclamo
// (solo para verlos; quedan guardados la próxima vez que se guarde el análisis)
export async function leerMinimosReclamo(mediciones) {
  const faltan = mediciones.filter(m => m.inst?.analisisReclamo?.archivos?.tension && m.resultado?.tension && !m.ft && !m.resultado.minimos && !(m.inst.id in state.minimosReclamo)).map(m => m.inst);
  if (!faltan.length) return;
  await Promise.all(faltan.map(async i => {
    state.minimosReclamo[i.id] = null;
    try {
      const snap = await get(ref(db, `${rutaArchivos(i.id)}/tension`)); const gz = snap.exists() ? snap.val()?.gz : null; if (!gz) return;
      const params = i.analisisReclamo.params || {}; state.minimosReclamo[i.id] = minimosReclamo(calculoReclamo({ params, tension: { texto: await descomprimir(gz) } }), params);
    } catch (err) { console.warn('No se leyeron los mínimos', err.message); }
  }));
  render();
}
// Hora del primer registro de los análisis guardados antes de que se guardara con ellos (para el plazo de 90 días): se lee
// de su TXT y queda en el análisis. lista: casos de todosFT()
const horasLeidas = new Set();
export async function completarHorasFT(lista) {
  const insts = lista.filter(x => x.tipo === 'reclamo').flatMap(x => [x.instId, x.remediciones?.at(-1)?.inst?.id]).map(id => state.records.find(r => r.id === id))
    .filter(i => i?.analisisReclamo?.archivos?.tension && !i.analisisReclamo.desde && (i.fechasDelTXT || !i.horaInstalacion) && !horasLeidas.has(i.id));
  await Promise.all(insts.map(async i => {
    horasLeidas.add(i.id);
    try {
      const gz = (await get(ref(db, `${rutaArchivos(i.id)}/tension`))).val()?.gz; const d = gz ? leerTension(await descomprimir(gz)) : null;
      if (d?.inicio) await update(ref(db, `analizadores/${i.id}/analisisReclamo`), { desde: String(d.inicio), hasta: String(d.fin || '') });
    } catch (err) { horasLeidas.delete(i.id); console.warn('No se leyó la hora del TXT', err.message); }
  }));
}
// La pantalla del análisis reemplaza a la que la abrió: al cerrarla se vuelve ahí, donde estaba
let alturaAntes = 0;
export function cerrarAnalisisReclamo() { state.analisisReclamo = null; render(); window.scrollTo(0, alturaAntes); }
// Salir (con Volver o cambiando de pestaña) con cambios sin guardar pregunta antes: el análisis no queda guardado solo
export const dejarAnalisis = () => !state.analisisReclamo?.cambios || confirm('El análisis tiene cambios sin guardar. ¿Salir sin guardarlos?');
window.matchMedia?.('(min-width: 1024px)').addEventListener?.('change', () => { if (analisisActivo()) render(); });

const leerTexto = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = e => resolve(e.target.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsText(file);
});

export async function subirTXTReclamo(files) {
  const archivos = await Promise.all([...files].map(async f => ({ nombre: f.name, texto: await leerTexto(f) })));
  cargarTXTReclamo(archivos);
}

// Desde el caso FT: abre el análisis final de la remedición con el TXT ya cargado, para revisarlo y guardarlo
export async function subirTXTRemedicionRE(id, files) {
  if (!files?.length) return; const archivos = [...files];
  await abrirAnalisisReclamo(id, { parcial: false }); if (state.analisisReclamo?.id === id) await subirTXTReclamo(archivos);
}
// archivos: [{ nombre, texto }] (separado de la lectura para poder probarlo sin archivos)
export function cargarTXTReclamo(archivos) {
  const a = analisisActivo(); if (!a) return;
  const r = state.records.find(x => x.id === a.id) || {};
  const codigo = r.reclamo?.id ? '' : normalizarCodigo(r.caso); // los puntos adicionales llevan un nombre libre
  const avisos = [];
  for (const f of archivos) {
    const tipo = tipoDeTXT(f.texto);
    if (!tipo) { avisos.push(`${f.nombre} no es un TXT de tensión ni de armónicos (ECAMEC o formato viejo de BT)`); continue; }
    if (codigo && !normalizarCodigo(f.nombre).startsWith(codigo)) avisos.push(`${f.nombre} no parece de ${codigo}`);
    a[tipo] = { nombre: f.nombre.replace(/\.[^.]*$/, ''), texto: f.texto };
    a.cambios = true;
  }
  a.zoom = null; a.evento = null; a.vista = null; // con los TXT nuevos se empieza por la medición
  // Sugerencias la primera vez: fases con tensión y nivel nominal más cercano (el usuario las confirma)
  const base = leerTension((a.tension || a.armonicos)?.texto || '');
  if (base && !a.params.nominal) {
    a.params.fases = fasesConTension(base.U);
    a.params.nominal = String(sugerirNominal(base.U) || '');
  }
  if (avisos.length) showToast(avisos.join(' · '));
  render();
}

export function setParamReclamo(campo, valor) {
  const a = analisisActivo(); if (!a) return;
  a.params[campo] = campo === 'fases' ? Number(valor) : ['primarioUnHilo', 'primarioValida'].includes(campo) ? !!valor : String(valor).trim();
  if (campo === 'primarioV' && a.params.primarioV && !factorMultiplicador(a.params.primarioV)) showToast('Escribe el multiplicador como 13200/240 o como un número (55)');
  // Al revertir (o dejar de revertir) un multiplicador cambia el nivel: nominal sugerido y red MT ↔ BT (se pueden corregir)
  if (campo === 'revertirV') {
    if (a.params.revertirV && !factorMultiplicador(a.params.revertirV)) showToast('Escribe el multiplicador como 22900/240 o como un número (95.42)');
    const d = calculoReclamo(a).d;
    if (d) {
      const nominal = sugerirNominal(d.U); if (nominal) a.params.nominal = String(nominal);
      const familia = Number(a.params.nominal) > 1000 ? 'mt' : 'bt';
      a.params.red = String(a.params.red || 'urbano_mt').replace(/_(mt|bt)$/, '_' + familia);
    }
  }
  a.cambios = true;
  render();
}
// Cargabilidad de una medición de BT proyectada a MT: factor confirmado (divide STOTAL) o null si es MT real
export function confirmarCargaReclamo(valor) {
  const a = analisisActivo(); if (!a) return;
  if (valor !== null && !factorMultiplicador(valor)) return showToast('Escribe el multiplicador con que se programó el equipo, como 13200/240 o como un número (55)');
  a.params.cargaFactor = valor === null ? '' : String(valor).replace(/\s/g, '');
  a.params.cargaRevisada = true;
  a.cambios = true;
  render();
}
// Quitar la corrección: vuelve a preguntar
export function quitarCargaReclamo() {
  const a = analisisActivo(); if (!a) return;
  a.params.cargaFactor = ''; a.params.cargaRevisada = false;
  a.cambios = true;
  render();
}
// Proyección con cambio de TAP (opcional): params.tapProy = { activo, red, placas[5], actual, propuesta }
export function setTapReclamo(campo, valor, i = null) {
  const a = analisisActivo(); if (!a) return;
  const t = a.params.tapProy = { ...nuevaProyeccionTap(), ...(a.params.tapProy || {}) };
  if (campo === 'placa') { t.placas = [...t.placas]; t.placas[i] = String(valor).trim(); } else t[campo] = campo === 'activo' ? !!valor : String(valor);
  // Al elegir la red se llenan sus placas predeterminadas (se pueden corregir)
  if (campo === 'red' && PLACAS_TAP[valor]) t.placas = PLACAS_TAP[valor].v.map(x => (x ? String(x) : ''));
  a.cambios = true;
  render();
}
// Recortar la medición: params.recorte = { desde, hasta } (fecha y hora del campo; vacío = sin límite)
export function setRecorteReclamo(campo, valor) {
  const a = analisisActivo(); if (!a) return;
  const r = { ...(a.params.recorte || {}), [campo]: String(valor || '') };
  if (r.desde && r.hasta && r.desde > r.hasta) return showToast('"Desde" tiene que ser antes de "Hasta"');
  a.params.recorte = r.desde || r.hasta ? r : null; a.zoom = null; a.cambios = true;
  render();
}
// El tramo que se ve en la gráfica acercada pasa a ser el recorte
export function recorteDelZoomReclamo() {
  const a = analisisActivo(); const c = calculoReclamo(a); if (!a?.zoom) return;
  const base = minutosDeFecha((c.d || c.arm)?.inicio); if (!base) return;
  a.params.recorte = { desde: campoDeMinutos(base + Math.floor(a.zoom.desde)), hasta: campoDeMinutos(base + Math.ceil(a.zoom.hasta)) };
  a.zoom = null; a.cambios = true;
  render();
}
// Recortar viendo la tabla de horas y voltajes (la misma ventana que en campañas; pedido del equipo, sobre todo para
// Graficar). Se elige con el TXT de tensión (o el de armónicos si solo está ese) y el recorte queda como desde/hasta.
const archivoTabla = a => a?.tension || a?.armonicos;
export function abrirRecorteTablaReclamo() {
  const a = analisisActivo(); const f = archivoTabla(a); if (!f) return;
  const r = registrosTXT(f.texto); if (!r.total) return showToast('El TXT no trae registros');
  const mins = r.filas.map(d => minutosDeFecha(d.fecha));
  const desde = minutosDeCampo(a.params.recorte?.desde); const hasta = minutosDeCampo(a.params.recorte?.hasta);
  const ini = desde === null ? 0 : Math.max(0, mins.findIndex(m => m >= desde));
  let k = mins.length - 1; if (hasta !== null) while (k > ini && mins[k] > hasta) k--;
  state.recorteTXT = { origen: 'reclamo', nombre: `${f.nombre}.txt`, texto: f.texto, ini, fin: mins.length - 1 - k, ver: 12, total: r.total };
  render();
}
// Desde y hasta (minutos) de la fila donde empieza y donde termina
function limitesTabla(rc) {
  const r = registrosTXT(rc.texto); const m = i => minutosDeFecha(r.filas[i]?.fecha);
  return { desde: rc.ini ? m(rc.ini) : null, hasta: rc.fin ? m(rc.total - 1 - rc.fin) : null };
}
export function aplicarRecorteTablaReclamo() {
  const rc = state.recorteTXT; const a = analisisActivo(); if (!rc || !a) return;
  const { desde, hasta } = limitesTabla(rc);
  a.params.recorte = desde !== null || hasta !== null ? { desde: desde !== null ? campoDeMinutos(desde) : '', hasta: hasta !== null ? campoDeMinutos(hasta) : '' } : null;
  a.zoom = null; a.cambios = true; state.recorteTXT = null;
  render();
}
// Los TXT recortados (tensión y armónicos, con las mismas fechas), con su nombre. El primero se baja en el mismo clic
// (algunos celulares no dejan descargar si se hace después); el segundo, un momento después.
function bajarTXTRecortados(a, desde, hasta) {
  const tipos = ['tension', 'armonicos'].filter(t => a[t]);
  const bajar = t => bajarTexto(`${a[t].nombre}.txt`, recortarTXT(a[t].texto, desde, hasta));
  tipos.forEach((t, i) => (i ? setTimeout(() => bajar(t), i * 600) : bajar(t)));
  return tipos.length;
}
export function bajarRecortadoReclamo() {
  const rc = state.recorteTXT; const a = analisisActivo(); if (!rc || !a) return;
  const { desde, hasta } = limitesTabla(rc);
  bajarTXTRecortados(a, desde, hasta);
  showToast(`TXT recortado: ${rc.total - rc.ini - rc.fin} de ${rc.total} registros`);
}
// Con el recorte ya aplicado (desde/hasta de la medición)
export function bajarTXTRecortadoReclamo() {
  const a = analisisActivo(); const r = a?.params.recorte; if (!r) return;
  const n = bajarTXTRecortados(a, minutosDeCampo(r.desde), minutosDeCampo(r.hasta));
  showToast(n > 1 ? 'Se bajan los dos TXT recortados (tensión y armónicos)' : 'TXT recortado descargado');
}
export function quitarRecorteReclamo() { const a = analisisActivo(); if (!a) return; a.params.recorte = null; a.zoom = null; a.cambios = true; render(); }
export function setVistaReclamo(vista) { const a = analisisActivo(); if (a) { a.vista = vista; render(); } }

export async function guardarAnalisisReclamo() {
  const a = state.analisisReclamo; if (!a || a.guardando) return;
  if (!a.tension && !a.armonicos) return showToast('Sube al menos un TXT');
  const r = state.records.find(x => x.id === a.id);
  // Instalada por Campos y Servicios: al guardar queda retirada con las fechas del TXT
  const fechas = !a.parcial && instaladaPorContratista(r) ? fechasContratista(a) : null;
  if (fechas && (!fechas.inst || !fechas.retiro)) return showToast('Escribe las fechas de instalación y retiro');
  if (fechas && fechas.retiro < fechas.inst) return showToast('El retiro no puede ser antes de la instalación');
  const c = calculoReclamo(a);
  a.guardando = true; render();
  try {
    const archivos = {};
    for (const tipo of ['tension', 'armonicos']) if (a[tipo]) archivos[tipo] = { nombre: a[tipo].nombre, gz: await comprimir(a[tipo].texto) };
    await update(ref(db, rutaArchivos(a.id, a.parcial)), archivos);
    const guardado = {
      params: a.params,
      archivos: Object.fromEntries(Object.entries(archivos).map(([k, v]) => [k, v.nombre])),
      resultado: resumenGuardado(c.t, c.arm, { cuenta: c.resumenCuenta, enPrimario: c.cuentaPrimario, minimos: minimosReclamo(c, a.params) }),
      fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '',
    };
    // Primer y último registro: en la parcial, hasta cuándo llegan los datos; en la final, la hora para el plazo de 90 días
    { const p = periodoParcial(c); if (p) Object.assign(guardado, p); }
    const usuario = state.sesionUsuario?.nombre || '';
    const retiro = fechas ? { fechaInstalacion: fechas.inst, retirado: true, fechaRetiroReal: fechas.retiro, retiradoPor: usuario, sinProblema: true, fallas: [], descargaConfirmada: true, descargaPendiente: false, fechasDelTXT: true } : {};
    await update(ref(db, 'analizadores/' + a.id), { [a.parcial ? 'analisisParcial' : 'analisisReclamo']: guardado, ...retiro });
    if (fechas && r.equipoId) {
      const eq = state.equipos.find(x => x.id === r.equipoId);
      if (eq) await update(ref(db, 'equipos/' + r.equipoId), { sede: SEDE_PLANTEL, ...devolucionAlRetirar(eq, { caso: r.caso, fecha: hoyLocal(), por: usuario }) });
    }
    a.cambios = false;
    showToast(a.parcial ? 'Análisis parcial guardado (no decide el FT)' : fechas ? 'Análisis guardado y medición retirada (el equipo vuelve a Plantel Central)' : 'Análisis guardado en el reclamo');
  } catch (err) {
    showToast('No se pudo guardar: ' + err.message);
  }
  a.guardando = false;
  render();
}

// ── Graficar (pestaña rápida, sin reclamo y sin guardar) ──
export const nuevoGraficar = () => ({ id: null, params: paramsIniciales({ areaInstalacion: userArea() }), tension: null, armonicos: null });
export function limpiarGraficar() { state.graficar = nuevoGraficar(); render(); }

// ── Zoom, escala y gráficas combinadas ──
// Las usan el análisis, Graficar y las gráficas de campaña (la ventana que esté encima)
const enPantalla = () => (state.graficas?.datos ? state.graficas : analisisActivo());
const ver = cambios => { const a = enPantalla(); if (a) { Object.assign(a, cambios); render(); } };
export function setZoomReclamo(desde, hasta) {
  if (hasta - desde < 20) return; // menos de 20 minutos no se acerca más
  ver({ zoom: { desde: Math.round(desde), hasta: Math.round(hasta) } });
}
export const restablecerZoomReclamo = () => ver({ zoom: null });
export const redibujarGraficas = () => render();
// Con cortes, la tensión baja hasta 0; sin cortes, esos registros quedan en blanco
export const verConCortes = si => ver({ sinCortes: !si });
export const separarExtremos = si => ver({ separada: si });
export const separarCorriente = si => ver({ corrienteAparte: si });
export const verEventoReclamo = i => ver({ evento: i });
export const verTodosEventos = () => ver({ todos: true });
export function verVariableReclamo(k) { const v = enPantalla()?.ver || VARIABLES_INICIALES; ver({ ver: v.includes(k) ? v.filter(x => x !== k) : [...v, k] }); }
export function masValoresReclamo(abierto) { const a = analisisActivo(); if (a) a.masValores = !!abierto; }

export function toggleSerieComboReclamo(clave) {
  const a = analisisActivo(); if (!a) return;
  const sel = a.comboSel || [];
  if (sel.includes(clave)) a.comboSel = sel.filter(k => k !== clave);
  else {
    // Máximo dos unidades por gráfica (en el Excel, la segunda va en el eje derecho)
    const cat = catalogoSeries(calculoReclamo(a).d, fasesDe(a.params.fases || 3));
    const unidad = k => cat.find(c => c.clave === k)?.unidad;
    const unidades = new Set([...sel, clave].map(unidad));
    if (unidades.size > MAX_UNIDADES_COMBO) return showToast('Una gráfica combinada admite dos unidades como máximo');
    a.comboSel = [...sel, clave];
  }
  render();
}
export function limpiarComboReclamo() { const a = analisisActivo(); if (a) { a.comboSel = []; render(); } }
export function agregarComboReclamo() {
  const a = analisisActivo(); if (!a?.comboSel?.length) return;
  a.params.combinadas = [...(a.params.combinadas || []), [...a.comboSel]];
  a.comboSel = []; a.cambios = true;
  render();
}
export function quitarComboReclamo(i) {
  const a = analisisActivo(); if (!a) return;
  a.params.combinadas = (a.params.combinadas || []).filter((_, k) => k !== i); a.cambios = true;
  render();
}

// Fechas reales de la medición del contratista (las propone el TXT; se pueden cambiar)
export function setFechaContratista(campo, valor) {
  const a = state.analisisReclamo; if (!a) return;
  a.fechasTXT = { ...fechasContratista(a), [campo]: valor };
  render();
}
