// Seguimiento FT: aviso a DELSUR, pasos de la solución, bitácora, compensación informada y remedición
import { db, get, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { flujoBT, hoyLocal } from '../domain/trabajo.js';
import { leerTension } from '../domain/reclamo.js';
import { comprimir, descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';
import { codigoDeArchivo } from '../domain/archivos-recibidos.js';
import { codigoSiguiente } from '../domain/linea-caso.js';
import { analizarRemedicion, fechaDeInicioTXT, ftDeRemedicion, kmlFT, mesFT, puntosFT } from '../domain/ft.js';
import { listaFTVista, mesFTElegido } from '../views/ft.js';
import { bitacoraControl } from '../domain/control.js';
import { todosFT } from '../domain/expedientes.js';
import { abrirEstudio } from './estudio.js';
import { abrirExpediente, setExpedienteVista } from './expedientes.js';
import { bajarTexto } from './resultados.js';
import { fotosGuardadasCaso, quitarFotosCaso } from './fotos-memo.js';
import { agregarA } from '../domain/listas.js';
import { abrirArreglo } from './historial-red.js';

// clave 'reclamo': el FT es de un expediente de reclamo (reclamos/{id}/ft)
const ruta = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}/ft` : `campanas/${clave}/casos/${id}/ft`);
const ftActual = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id]?.ft : state.campanas?.[clave]?.casos?.[id]?.ft);
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });

export function setControlFiltro(f) { state.controlVista = 'casos'; state.controlFiltro = f; state.controlBuscar = ''; state.controlGrupos = {}; render(); }
export function verGrupoControl(k, abrir) { state.controlGrupos = { ...state.controlGrupos, [k]: abrir }; render(); }
export function setControlBuscar(v) { state.controlBuscar = v; render(); }
// En la compu: tocar el título de una columna ordena por ella los casos de cada grupo; otra vez, al revés
export function ordenarControlPor(col) { const o = state.controlOrden || { col: 'plazo', dir: 1 }; state.controlOrden = { col, dir: o.col === col ? -o.dir : 1 }; render(); }
// Al pasar de celular a compu (o al revés) cambian los reportes y el orden
window.matchMedia?.('(min-width: 1024px)').addEventListener?.('change', () => { if (state.tab === 'control' || state.ftEdit) render(); });
window.matchMedia?.('(min-width: 1380px)').addEventListener?.('change', () => { if (state.ftEdit) render(); });
// Pronóstico del día 90 de un caso, con las fechas para llegar
export function verPronostico(clave, id) { state.pronostico = { clave, id }; render(); }
export function cerrarPronostico() { state.pronostico = null; render(); }
export function abrirControlReclamo(id) { state.controlReclamo = id; state.ftNota = ''; render(); }
export function cerrarControlReclamo() { state.controlReclamo = null; render(); }
// Pantalla de un caso FT: reemplaza a la que la abrió (tab) y al volver queda donde estaba
let alturaAntes = 0;
export function abrirFT(clave, id) {
  if (!state.ftEdit) alturaAntes = window.scrollY;
  state.ftEdit = { clave, id, tab: state.tab, vista: 'traza', paso: null, solucion: false, registrar: false, fechas: {}, todas: false };
  state.ftNota = ''; state.remLectura = null; render(); window.scrollTo(0, 0);
}
export function cerrarFT() { state.ftEdit = null; state.remLectura = null; render(); window.scrollTo(0, alturaAntes); }
const enCaso = cambios => { if (!state.ftEdit) return; Object.assign(state.ftEdit, cambios); render(); };
export const verCasoFT = vista => enCaso({ vista });
// La medición original que falta: en el celular está en Datos; en la compu, más abajo en la misma pantalla
export function irASubirMedicionFT() { verCasoFT('datos'); document.querySelector('.cft-medicion')?.scrollIntoView({ block: 'center' }); }
export const verPasoFT = k => enCaso({ paso: state.ftEdit?.paso === k ? null : k });
export const verBitacoraFT = () => enCaso({ todas: true });
export const abrirSinRegistrarFT = () => enCaso({ registrar: !state.ftEdit?.registrar });
// Editar la solución: en el celular está en Datos
export function editarSolucionFT(si) {
  enCaso({ solucion: !!si, vista: 'datos' });
  if (si) document.querySelector('.cft-solucion')?.scrollIntoView({ block: 'center' });
}
export const avisoFT = texto => showToast(texto);
// Fechas de los pasos que se hicieron y no se registraron: se guardan todas juntas
export function setFechaSinRegistrarFT(k, v) {
  if (v && v > hoyLocal()) { showToast('La fecha no puede ser después de hoy'); v = ''; }
  enCaso({ fechas: { ...state.ftEdit?.fechas, [k]: v || undefined } });
}
export function guardarSinRegistrarFT(clave, id) {
  const fechas = Object.entries(state.ftEdit?.fechas || {}).filter(([, f]) => f); if (!fechas.length) return;
  const por = state.sesionUsuario?.nombre || '';
  update(ref(db, `${ruta(clave, id)}/solucion/hitos`), Object.fromEntries(fechas.map(([k, fecha]) => [k, { fecha, por }]))).then(() => showToast(fechas.length === 1 ? 'Paso registrado' : `${fechas.length} pasos registrados`));
  enCaso({ fechas: {}, registrar: false });
}
// Estudio de varios puntos (solo BT); ir: 'memo' lo abre en el memo
export function estudioCasoFT(clave, id, ir = '') {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id); if (!x) return;
  const e = x.tipo === 'reclamo' ? state.reclamos?.[id] || {} : x.caso;
  return abrirEstudio(x.tipo === 'reclamo' ? 'reclamo' : 'campana', clave, id, { codigo: x.codigo, trafoCaso: e.ct || e.corte || '', ir });
}
export function expedienteCasoFT(id, vista) { window.switchTab('reclamos'); abrirExpediente(id); setExpedienteVista(vista); }
// Avance como sale en el cuadro de CPT DELSUR
export async function copiarAvanceFT(clave, id) {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id);
  const t = x && bitacoraControl(x)[0]?.texto; if (!t) return;
  try { await navigator.clipboard.writeText(t); showToast('Avance copiado'); } catch { showToast('No se pudo copiar'); }
}
// Número del memo en MT (en BT lo pone el estudio con su correlativo); es el "COD CPT" del MCI
export function setMemoFT(clave, id, valor) {
  update(ref(db, `${clave === 'reclamo' ? `reclamos/${id}` : ruta(clave, id)}/estudio/memo`), { codigo: String(valor || '').trim() || null });
}

// fecha: la elegida al tocar el paso; si no, hoy
export function marcarAvisoFT(clave, id, fecha = null) {
  set(ref(db, ruta(clave, id) + '/aviso'), { ...firma(), ...(fecha ? { fecha } : {}) }).then(() => showToast('Aviso a DELSUR registrado'));
}
export function quitarAvisoFT(clave, id) {
  if (!confirm('¿Quitar el registro del aviso?')) return;
  remove(ref(db, ruta(clave, id) + '/aviso'));
}
// Pasos que se marcan con fecha y quién: sistema, resumen (Resumen punto medido) y fotos (fotos de los trabajos en MEMOS)
export function marcarPasoFT(clave, id, paso, fecha = null) {
  const msg = { sistema: 'Caso subido al sistema', resumen: 'Resumen punto medido enviado', fotos: 'Fotos subidas a MEMOS' }[paso] || 'Paso registrado';
  set(ref(db, ruta(clave, id) + '/' + paso), { ...firma(), ...(fecha ? { fecha } : {}) }).then(() => showToast(msg));
}
export function fechaPasoFT(clave, id, paso, fecha) {
  if (fecha) update(ref(db, ruta(clave, id) + '/' + paso), { fecha });
}
export function quitarPasoFT(clave, id, paso) {
  if (!confirm('¿Quitar este paso como hecho?')) return;
  remove(ref(db, ruta(clave, id) + '/' + paso));
}
// Pasos de la solución (Control de casos): con fecha (hoy si no se elige otra) y quién; ejecConfirmada lleva la fecha
// programada de la ejecución
export function marcarHitoFT(clave, id, hito, fecha = null, extra = {}) {
  if (hito === 'ejecConfirmada' && !extra.programada) return showToast('Elige la fecha programada de la ejecución');
  set(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`), { ...firma(), ...(fecha ? { fecha } : {}), ...extra }).then(() => showToast('Paso registrado'));
  // Con el trabajo hecho se pregunta si resolvió el problema o quedó algo pendiente en la red
  if (hito === 'ejecutado' && !ftActual(clave, id)?.solucion?.arreglo) abrirArreglo(clave, id);
}
export function fechaHitoFT(clave, id, hito, campo, valor) {
  if (!valor) return;
  update(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`), { [campo]: valor });
}
export function quitarHitoFT(clave, id, hito) {
  if (!confirm('¿Quitar este paso como hecho?')) return;
  remove(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`));
}
export function setSolucionFT(clave, id, campo, valor) {
  update(ref(db, `${ruta(clave, id)}/solucion`), { [campo]: String(valor ?? '').trim() || null });
}
export function setCompensacionFT(clave, id, valor) {
  const v = String(valor || '').trim().replace(',', '.');
  if (v && Number.isNaN(Number(v))) return showToast('La compensación debe ser un número');
  update(ref(db, ruta(clave, id)), { compensacionDiaria: v ? Number(v) : null });
}

export function agregarNotaFT(clave, id) {
  const texto = String(state.ftNota || '').trim();
  if (!texto) return;
  const notas = agregarA(ftActual(clave, id)?.notas, { ...firma(), texto });
  update(ref(db, ruta(clave, id)), { notas }).then(() => showToast('Nota agregada'));
  state.ftNota = '';
  render();
}

// Resultado de la remedición: solo "normalizado" cierra el caso
export function setRemedicionFT(clave, id, campo, valor) {
  update(ref(db, ruta(clave, id) + '/remedicion'), { [campo]: valor === '' ? null : valor, ...(campo === 'normalizado' ? { registradoPor: state.sesionUsuario?.nombre || '' } : {}) });
  // Al cerrar el caso se ofrece quitar las fotos del memo (pedido del equipo); si no, queda el botón en Cerrados
  if (campo === 'normalizado' && valor === true && fotosGuardadasCaso(clave, id)) setTimeout(() => quitarFotosCaso(clave, id, { alCerrar: true }), 300);
}
export function quitarFotosCerrado(clave, id) { quitarFotosCaso(clave, id); }

// Lista o mapa en Seguimiento FT
export function setFTMes(k) { state.ftMes = k || ''; render(); }
export function setFTVista(v) { state.ftVista = v === 'mapa' ? 'mapa' : 'lista'; render(); }
// KML de los FT abiertos (los que se ven, según el área) para importarlo en Google My Maps
export function bajarKMLFT() {
  const lista = listaFTVista(); const mes = mesFTElegido(lista);
  const { puntos, sinGPS } = puntosFT(lista.filter(x => !mes || mesFT(x) === mes), state.records);
  if (!puntos.length) return showToast('No hay casos FT abiertos con GPS');
  const f = hoyLocal().split('-').reverse().join('-');
  bajarTexto(`FT abiertos ${f}.kml`, kmlFT(puntos, `FT abiertos al ${f.replace(/-/g, '/')}`));
  showToast(`KML con ${puntos.length} ${puntos.length === 1 ? 'caso' : 'casos'}${sinGPS.length ? ` · ${sinGPS.length} sin GPS no van: ${sinGPS.join(', ')}` : ''}`);
}

// ── REMEDICIÓN: análisis del TXT (casos de campaña, MT y BT) ──
// El resultado va en ft/remedicion/analisis y el TXT comprimido en archivosRemedicion/{clave}/{id}. Si el código o la
// fecha de la remedición están vacíos, se llenan con el nombre del archivo y el inicio del TXT. Solo se SUGIERE la
// respuesta de "¿Se normalizó?" (confirmado).
export async function subirTXTRemedicionFT(clave, id, files) {
  const f = files?.[0]; const caso = state.campanas?.[clave]?.casos?.[id];
  if (!f || !caso) return;
  const rem = caso.ft?.remedicion || {}; const codigo = caso.codigo || caso.codigoEnte; const suyo = codigoDeArchivo(f.name);
  // Se guarda una remedición por caso. El nombre dice cuál es: si no es de este caso, o hay otra guardada, se pregunta
  const deEste = !!ftDeRemedicion(suyo, [{ codigo }]); const cual = deEste ? suyo : rem.codigo || codigoSiguiente(codigo);
  if (!deEste && !confirm(`El archivo se llama ${f.name} y el caso es ${codigo}. ¿Es la remedición de este caso?`)) return;
  const hay = rem.analisis?.archivo ? codigoDeArchivo(rem.analisis.archivo) : '';
  if (hay && hay !== cual && !confirm(`Este caso ya tiene guardada la remedición ${hay}. ¿Cambiarla por ${cual}?`)) return;
  const texto = await f.text();
  const a = analizarRemedicion(deEste ? f.name : `${cual}.TXT`, texto, caso, flujoBT(state.campanas[clave].area));
  await set(ref(db, `archivosRemedicion/${clave}/${id}`), { nombre: f.name, gz: await comprimir(texto) });
  await update(ref(db, ruta(clave, id) + '/remedicion'), {
    analisis: { ...a, por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() },
    ...(rem.codigo && (!hay || hay === cual) ? {} : { codigo: cual }), ...((rem.fecha && (!hay || hay === cual)) || !fechaDeInicioTXT(a.inicio) ? {} : { fecha: fechaDeInicioTXT(a.inicio) }),
  });
  state.remLectura = { clave, id, d: leerTension(texto) };
  if (state.ftEdit?.clave === clave && state.ftEdit.id === id) Object.assign(state.ftEdit, { paso: 'remedicion', vista: 'traza' }); // que se vea lo que dio
  showToast(`${f.name}: ${a.medicion === 'valida' ? `FebNoPer ${a.febNoPer ?? '—'} %` : a.estado.toLowerCase()}`);
  render();
}
// La instalación o la urbanidad que el Excel no trae: queda en el caso y se vuelve a calcular la remedición (y la inicial, si está)
export async function datoRemedicionFT(clave, id, campo, valor) {
  if (!valor) return; await (campo === 'urbanidad' ? window.corregirDatoMedicion(clave, id, 'urbanidad', valor) : window.corregirInstalacionBT(clave, id, valor));
  const caso = state.campanas?.[clave]?.casos?.[id]; const antes = caso?.ft?.remedicion?.analisis; const gz = antes && (await get(ref(db, `archivosRemedicion/${clave}/${id}`))).val()?.gz; if (!gz) return;
  const a = analizarRemedicion(`${antes.archivo}.TXT`, await descomprimir(gz), caso, flujoBT(state.campanas[clave].area));
  await update(ref(db, ruta(clave, id) + '/remedicion'), { analisis: { ...a, por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() } }); render();
}
// Gráfica de la remedición: se lee el TXT guardado al pedirla
export async function verGraficaRemedicionFT(clave, id) {
  const gz = (await get(ref(db, `archivosRemedicion/${clave}/${id}`))).val()?.gz;
  if (!gz) return showToast('No está guardado el TXT de la remedición: súbelo de nuevo');
  state.remLectura = { clave, id, d: leerTension(await descomprimir(gz)) };
  render();
}
