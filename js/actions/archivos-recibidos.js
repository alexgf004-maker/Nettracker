// Archivos que se sueltan, se pegan o se eligen con "Subir archivos" en cualquier pantalla (se construyó la propuesta
// recomendada, "Donde estés"). Se leen aquí, la ventana dice qué es cada uno (domain/archivos-recibidos.js) y se abren
// uno tras otro en su pantalla de siempre, con las acciones de sus botones (window.X, para que valgan los permisos).
// state.recibidos = { leidos, elegido: { id: { campo: valor } }, fuera: { id: true }, hechos: [{ …fila, estado }],
//   leyendo: { hecho, total }, abierto: { it, abriendo, visto } }. Los archivos solo están en memoria.
import { inputsVisibles, entregarArchivos } from '../arrastrar.js';
import { armarLista, contexto, SOLO_PRINCIPIO, tipoDeExcel, txtDeCampana } from '../domain/archivos-recibidos.js';
import { claveExpediente } from '../domain/expedientes.js';
import { tipoDeTXT } from '../domain/reclamo.js';
import { leerMemo } from '../domain/revisar-memo.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { render } from '../views/render.js';
import { abrirZip, hayZip } from '../zip.js';
import { dejarAnalisis } from './analisis-reclamo.js';
import { leerArchivo } from './campanas.js';
import { motivoMemo, textoDeMemo } from './revisar-memo.js';
import { verArea } from './trabajo.js';

// ── Leer cada archivo ──
const FILAS = 60; // para saber qué Excel es basta el principio
const no = motivo => ({ no: motivo });
const SIN_LIBRERIA = 'Sin conexión todavía no se puede abrir: inténtalo al volver la señal';
async function leerExcel(f) {
  if (!hayZip()) return no(SIN_LIBRERIA);
  let libro;
  try {
    libro = await leerArchivo(f, FILAS); let k = tipoDeExcel(libro);
    if (k && !SOLO_PRINCIPIO.includes(k) && Object.values(libro.hojas).some(h => h.length >= FILAS)) { libro = await leerArchivo(f); k = tipoDeExcel(libro); }
    return k ? { k, libro } : no('No tiene las columnas de los Excel que usa la app');
  } catch (e) { return no(/password/i.test(e.message) ? 'Tiene contraseña: quítasela en Excel y súbelo otra vez' : 'El archivo está dañado o no es de Excel'); }
}
async function leerUnMemo(f) {
  try {
    const { codigo, caso } = leerMemo(await textoDeMemo(f));
    return codigo || caso ? { k: 'memo', memo: { codigo, caso } } : no('No parece un memo: no trae el código CPT I ni el caso');
  } catch (e) { const t = motivoMemo(e); return no(t[0].toUpperCase() + t.slice(1)); }
}
const seVeImagen = async f => { try { (await createImageBitmap(f)).close(); return true; } catch { return false; } };
const LEER = [
  [/\.(xlsx|xlsm|xlsb|xls|csv)$/i, leerExcel],
  [/\.txt$/i, async f => ({ k: 'txt', tipo: tipoDeTXT(await f.slice(0, 65536).text()) })], // el encabezado de armónicos pasa de 4 KB
  [/\.(docx|pdf|doc)$/i, leerUnMemo],
  [/\.hei[cf]$/i, async f => (await seVeImagen(f) ? { k: 'foto' } : no('Es una foto HEIC: guárdala como JPG'))],
  [/\.(jpe?g|jfif|png|webp|gif|bmp|avif)$/i, async () => ({ k: 'foto' })],
  [/\.zip$/i, async () => no(hayZip() ? 'El ZIP está dañado, tiene contraseña o no trae archivos' : SIN_LIBRERIA)],
  [/\.(rar|7z)$/i, async () => no('Descomprímelo y suelta lo que trae')],
  [/\.(msg|eml)$/i, async () => no('Es un correo: si es de un reclamo, copia su texto en Nuevo reclamo')],
];
async function leerUno(archivo) {
  if (!archivo.size) return { archivo, ...no('El archivo está vacío') };
  const leer = LEER.find(([re]) => re.test(archivo.name))?.[1] || (/^image\//.test(archivo.type) ? async () => ({ k: 'foto' }) : async () => no('La app no usa este tipo de archivo'));
  try { return { archivo, ...await leer(archivo) }; } catch (e) { console.warn(e); return { archivo, ...no('No se pudo leer') }; }
}
// Lo que traen los ZIP (también los que vienen dentro de otro); los que no se pueden abrir quedan para decirlo
async function sinComprimir(archivos, nivel = 0) {
  const out = [];
  for (const f of archivos) {
    let dentro = [];
    if (/\.zip$/i.test(f.name) && f.size && hayZip() && nivel < 3) { try { dentro = await abrirZip(f); } catch (e) { console.warn(e); } }
    if (dentro.length) out.push(...await sinComprimir(dentro, nivel + 1)); else out.push(f);
  }
  return out;
}
const OCULTO = /^(\.|~\$|thumbs\.db$|desktop\.ini$)/i; // de Windows, de la Mac y los que Excel deja mientras está abierto

// Una foto suele ser del caso que se está viendo (en su estudio, en Seguimiento FT o en el expediente)
function casoAbierto() {
  const c = state.estudio || state.ftEdit; const id = c?.id || state.expedienteId;
  return id ? `${c?.clave || 'reclamo'}~${id}` : '';
}
// entrada: los archivos, o una promesa con ellos (los de una carpeta se tardan en listar)
export async function recibirArchivos(entrada) {
  if (!state.sesionUsuario || !state.datosListos || state.sinAutorizacion) return showToast('Entra a la app para subir archivos');
  if (state.recibidos?.leyendo) return showToast('Espera a que termine de leer los otros archivos');
  const antes = state.recibidos; const yo = state.recibidos = { ...(antes || { leidos: [], elegido: { foto: { caso: casoAbierto() } }, fuera: {}, hechos: [], abierto: null }), leyendo: { hecho: 0, total: 0 } };
  const aviso = setTimeout(() => { if (state.recibidos === yo) render(); }, 250); // si son pocos no se alcanza a ver
  const nuevos = [];
  try {
    const lista = (await sinComprimir(entrada instanceof Promise ? await entrada : [...entrada])).filter(f => !OCULTO.test(f.name));
    yo.leyendo.total = lista.length;
    for (const f of lista) {
      if (state.recibidos !== yo) return; // se cerró la ventana
      const repetido = x => x.archivo.name === f.name && x.archivo.size === f.size;
      if (!pendientesDe(yo).some(repetido) && !nuevos.some(repetido)) nuevos.push(await leerUno(f));
      yo.leyendo.hecho++; pintarAvance(yo.leyendo);
    }
  } catch (e) { console.warn(e); showToast('No se pudieron leer los archivos: ' + e.message); } finally { clearTimeout(aviso); }
  if (state.recibidos !== yo) return;
  if (!nuevos.length && !yo.leidos.length) { state.recibidos = null; render(); return showToast('No hay archivos para leer'); }
  // Si había uno abierto en su pantalla, ya se vio: la lista vuelve con los que se agregan
  const hechos = yo.abierto ? [...yo.hechos, { ...yo.abierto.it, estado: 'revisado' }] : yo.hechos;
  const junto = { ...yo, leidos: [...yo.leidos, ...nuevos], hechos, abierto: null, leyendo: null };
  state.recibidos = junto; const { filas } = listaRecibidos();
  if (!antes && filas.length === 1 && entregarAqui(filas[0])) return;
  state.recibidos = junto; render();
}
const pendientesDe = r => { const vistos = new Set(r.hechos.flatMap(h => h.archivos)); return r.leidos.filter(x => !vistos.has(x.archivo)); };
function pintarAvance({ hecho, total }) {
  const el = document.getElementById('arc-avance'); if (!el) return;
  el.querySelector('span').textContent = `${hecho} de ${total}`; el.querySelector('i').style.width = `${Math.round((hecho * 100) / (total || 1))}%`;
}
// Una sola cosa y la pantalla abierta la pide: se le entrega como si se hubiera elegido ahí
function entregarAqui(it) {
  if (!it.listo && !it.pide?.length) return false;
  state.recibidos = null; render();
  const es = (i, k, v) => !i.dataset[k] || !v || i.dataset[k] === v;
  const input = inputsVisibles().find(i => (i.dataset.recibe || '').split(' ').includes(it.k) && es(i, 'clave', it.clave) && es(i, 'caso', it.caso));
  if (input) entregarArchivos(input, it.k === 'medicion' ? txtDeCampana(it.archivos) : it.archivos);
  return !!input;
}

// "Subir archivos" (el botón + del celular y el ícono de arriba en la compu)
export function elegirArchivos() {
  let i = document.getElementById('subir-archivos');
  if (!i) {
    const caja = document.createElement('div'); caja.hidden = true; caja.innerHTML = '<input type="file" id="subir-archivos" multiple aria-label="Subir archivos">'; document.body.append(caja); i = caja.firstChild;
    i.addEventListener('change', () => { const l = [...i.files]; i.value = ''; if (l.length) recibirArchivos(l); });
  }
  if (state.showCrear) { state.showCrear = false; render(); }
  i.click();
}

// ── La lista ──
// Un mismo Excel de estos puede traer casos de varias campañas: se abre una vez por cada una
const POR_CAMPANA = ['control', 'planillas'];
let guardada = null;
// { filas (lo que falta), sigue (la próxima), falta (la que espera que se elija algo) }
export function listaRecibidos() {
  const r = state.recibidos; const de = [r.leidos, r.elegido, r.fuera, r.hechos, state.campanas, state.reclamos, state.records, state.equipos];
  if (guardada && guardada.de.every((x, i) => x === de[i])) return guardada;
  const usados = new Set(r.hechos.filter(h => !POR_CAMPANA.includes(h.k)).flatMap(h => h.archivos)); const listas = new Set(r.hechos.filter(h => POR_CAMPANA.includes(h.k)).map(h => h.id));
  const filas = armarLista(r.leidos.filter(x => !usados.has(x.archivo)), contexto({ ...state, hoy: hoyLocal() }), r.elegido).filter(it => !listas.has(it.id)).map(it => ({ ...it, va: it.listo && !r.fuera[it.id] }));
  guardada = { de, filas, sigue: filas.find(it => it.va) || null, falta: filas.find(it => !it.listo && it.pide?.length && !r.fuera[it.id]) || null };
  return guardada;
}
const cambiar = cambios => { if (!state.recibidos) return; state.recibidos = { ...state.recibidos, ...cambios }; render(); };
export function cerrarRecibidos() { state.recibidos = null; render(); }
export function dejarFueraRecibido(id) { const { fuera } = state.recibidos; cambiar({ fuera: { ...fuera, [id]: !fuera[id] } }); }
export function elegirRecibido(id, campo, valor) {
  const { elegido } = state.recibidos; cambiar({ elegido: { ...elegido, [id]: { ...(campo === 'caso' ? {} : elegido[id]), [campo]: valor } } });
}

// ── Abrir cada uno ──
const CANCELADO = Symbol('se quedó donde estaba'); const FALLO = Symbol('la acción ya avisó por qué');
function ir(tab) {
  if (!dejarAnalisis()) throw CANCELADO;
  state.analisisReclamo = null; window.switchTab(tab);
}
function aCampana(clave, vista) { ir('campanas'); verArea(state.campanas[clave].area); window.abrirCampanaTrabajo(clave); window.setCampanaVista(vista); }
const conInput = files => ({ target: { files } });
const ABRIR = {
  listado: it => { ir('campanas'); window.abrirImportListados(); return window.leerListadosEnte(it.archivos); },
  multiplicadores: it => { aCampana(it.clave, 'multiplicadores'); return window.importarMultiplicadores(it.archivos); },
  programacion: it => { aCampana(it.clave, 'fechas'); return window.importarProgramacion(it.archivos); },
  control: async it => { aCampana(it.clave, 'casos'); if (!await window.subirArchivoCampana(it.clave, 'control', it.archivos)) throw FALLO; },
  coordenadas: async it => { aCampana(it.clave, 'casos'); if (!await window.subirArchivoCampana(it.clave, 'coordenadas', it.archivos)) throw FALLO; },
  despacho: it => {
    ir('carga'); if (state.cargaView === 'preview') window.cancelarCarga();
    window.setCargaSubView('subir'); if (it.area) state.cargaAreaOrigen = it.area; return window.handleFileUpload(conInput(it.archivos));
  },
  planillas: it => { aCampana(it.clave, 'resultados'); window.abrirPlanillasContratista(it.clave); window.subirExcelContratista(it.clave, it.archivos); },
  medicion: it => { aCampana(it.clave, 'resultados'); return window.analizarTXT(it.clave, txtDeCampana(it.archivos)); },
  remedicion: it => {
    const verla = () => document.querySelector('.cft-rem')?.scrollIntoView({ block: 'center' });
    ir('ft'); window.irACaso(it.clave, it.caso); window.verPasoFT('remedicion'); verla(); // si no es lo que sigue en el caso, ese paso está cerrado
    window.subirTXTRemedicionFT(it.clave, it.caso, it.archivos)?.then(verla);
  },
  reclamo: async it => {
    const { inst } = it; const id = inst.reclamo?.id || claveExpediente(inst.caso);
    ir('reclamos'); if (state.reclamos?.[id]) window.irAReclamo(id);
    await window.abrirAnalisisReclamo(inst.id); if (state.analisisReclamo?.id === inst.id) await window.subirTXTReclamo(it.archivos);
  },
  fuera: async it => { ir('reclamos'); window.irAReclamo(it.caso); window.abrirMedicionFuera(it.caso, it.n, 'usuario'); await window.archivosMedicionFuera(it.archivos); },
  foto: async it => {
    if (it.clave === 'reclamo') { ir('reclamos'); window.irAReclamo(it.caso); await window.estudioReclamo(it.caso); } else { ir('ft'); window.irACaso(it.clave, it.caso); await window.estudioCasoFT(it.clave, it.caso); }
    if (state.estudio?.id !== it.caso) return;
    window.irPasoEstudio('fotos'); window.subirFotos(it.seccion || window.agregarSeccionFoto(), it.archivos);
  },
  validacion: it => { ir('validaciones'); window.abrirNuevaValidacion(); return window.procesarExcelVal({ files: it.archivos }); },
  equipos: it => { ir('inventario'); return window.handleImportEquipos(conInput(it.archivos)); },
  general: async it => { await window.abrirTraerCasos(); await window.leerTraer(it.archivos); },
  mci: async it => { if (!await window.generarMCIDesdeArchivo(it.archivos)) throw FALLO; },
  cuadro: async it => { if (!await window.llenarCuadroDesdeArchivo(it.archivos)) throw FALLO; },
  fne: it => window.subirFNE(it.archivos),
  memo: it => { ir('firmar'); window.abrirRevisarMemo(); return window.subirMemoRevisar(it.archivos); },
  suelta: async it => { ir('graficar'); if (state.tab === 'graficar') await window.subirTXTReclamo(it.archivos); },
};
// Lo que queda abierto de cada uno: al cerrarse vuelve la lista. Los que no están se guardan o se descargan de una vez
const ABIERTO = {
  listado: () => state.showImportListados, multiplicadores: () => state.importMult, programacion: () => state.importProgramacion,
  despacho: () => state.tab === 'carga' && state.cargaView === 'preview', planillas: () => state.planillasContr,
  medicion: (it, a) => a.abriendo || state.procesando || state.analisisTXT, remedicion: it => state.ftEdit?.id === it.caso,
  reclamo: it => state.analisisReclamo?.id === it.inst.id, fuera: () => state.medicionFuera || state.abriendoMedicion || state.analisisReclamo,
  foto: it => state.estudio?.id === it.caso, validacion: () => state.showValImport, equipos: () => state.showImportModal,
  memo: () => state.tab === 'firmar' && state.revMemo, general: () => state.tab === 'traer' && !state.traer?.listo, suelta: () => state.tab === 'graficar',
};
// Los que ocupan toda la pantalla (los demás son ventanas): mientras tanto, arriba queda cómo volver a la lista
export const EN_PANTALLA = ['despacho', 'remedicion', 'reclamo', 'fuera', 'foto', 'memo', 'suelta', 'general'];

async function abrir(it) {
  const r = state.recibidos; if (!r || r.leyendo || r.abierto) return;
  if (['form', 'equipo_form'].includes(state.view) && !['mci', 'cuadro'].includes(it.k) && !confirm('Hay un registro sin guardar en esta pantalla. ¿Salir y perderlo?')) return;
  const a = { it, abriendo: true, visto: false }; let fallo = false;
  state.recibidos = { ...r, abierto: a };
  try { await ABRIR[it.k](it); } catch (e) {
    if (e === CANCELADO) return cambiar({ abierto: null });
    fallo = true; if (e !== FALLO) { console.error(e); showToast('No se pudo abrir: ' + e.message); }
  }
  a.abriendo = false;
  if (state.recibidos?.abierto !== a) return; // ya se cerró, o se volvió a la lista
  if (state.permisoCerrado) return terminar(a, 'permiso');
  const abierto = ABIERTO[it.k];
  if (fallo || (abierto && !abierto(it, a))) return terminar(a, 'error');
  if (!abierto) return terminar(a, 'listo');
  if (EN_PANTALLA.includes(it.k)) render(); // sale cómo volver a la lista
}
export function seguirRecibidos() { const { sigue } = listaRecibidos(); if (sigue) return abrir(sigue); }
export function abrirOtraVezRecibido(n) {
  const h = state.recibidos?.hechos[n]; if (!h) return;
  state.recibidos = { ...state.recibidos, hechos: state.recibidos.hechos.filter(x => x !== h) }; return abrir(h);
}
// Vuelve la lista con ese ya marcado. Al terminar el último se cierra, si no quedó ninguno sin abrir
function terminar({ it }, estado) {
  const r = state.recibidos; state.recibidos = { ...r, abierto: null, permiso: estado === 'permiso', hechos: [...r.hechos, { ...it, estado }] };
  const { sigue, falta } = listaRecibidos();
  if (!sigue && !falta && !state.recibidos.hechos.some(h => ['error', 'permiso'].includes(h.estado))) state.recibidos = null;
  render();
}
export function verRecibidos() { const a = state.recibidos?.abierto; if (a) terminar(a, 'revisado'); }

// Después de cada redibujo (handlers/apoyo.js): cuando se cierra lo que se abrió, vuelve la lista
export function vigilarRecibidos() {
  const r = state.recibidos; if (!r || r.leyendo) return;
  // Un permiso cerrado abre su aviso encima de la lista; si de ahí se va a Práctica, la lista no estorba
  if (r.permiso && !state.permisoCerrado) { r.permiso = false; if (state.tab === 'practica') return cerrarRecibidos(); }
  const a = r.abierto; const abierto = a && ABIERTO[a.it.k]; if (!abierto) return;
  if (abierto(a.it, a)) a.visto = true; else if (a.visto && !state.permisoCerrado) terminar(a, a.abriendo ? 'error' : 'revisado');
}
