// Handlers (onclick) de despachos y accesorios
import { aplicarRetiroCarga, confirmarCargaMasiva, generarMemoCargaMasiva, procesarExcel } from '../actions/carga.js';
import { faltaFechaRetiro } from '../actions/instalaciones.js';
import { SEDE_PLANTEL, isAdmin, userArea } from '../config.js';
import { db, get, historialAccesoriosRef, push, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { abrirDoc, abrirMemo, showToast } from '../ui.js';
import { buildMemoAccesorios } from '../pdf/memos.js';
import { ESTILO_IMPRESION, ponerFirmas } from '../pdf/memo-base.js';
import { fmtDate, horaActual, today } from '../utils.js';
import { abrirFicha, cerrarFicha } from './ficha-lado.js';
import { quitarPrestamoDespacho } from '../domain/inventario.js';
import { devolucionAlRetirar } from '../domain/inventario.js';
import { render } from '../views/render.js';
import { correoDespacho } from '../domain/correo-despacho.js';
import { eliminarConCopia } from '../actions/papelera.js';

window.reimprimirMemoAcc = el => {
  const id = typeof el === 'string' ? el : el.dataset.id;
  const m = state.historialAccesorios.find(x => x.id === id);
  if (!m) return;
  abrirDoc(buildMemoAccesorios(m, m.items || [], m.fecha), 'memo_accesorios_' + m.fecha + '.html');
};

window.eliminarMemoAcc = el => {
  if (!isAdmin()) return showToast('Solo el administrador puede eliminar');
  const id = typeof el === 'string' ? el : el.dataset.id;
  if (!confirm('¿Eliminar este memo del historial?')) return;
  eliminarConCopia('Memo de accesorios', '', ['historialAccesorios/' + id]).then(() => showToast('Memo eliminado'));
};

window.handleFileUpload = e => { const f = e.target.files[0]; return f && procesarExcel(f); };
window.confirmarCarga = confirmarCargaMasiva;
window.aplicarRetiroCarga = aplicarRetiroCarga;
window.cancelarCarga = () => { state.cargaData = []; state.cargaView = 'upload'; render(); };

window.verMemo = id => {
  get(ref(db, 'historialCargas/' + id + '/memo')).then(snap => {
    const f = state.historialCargas.find(x => x.id === id)?.firmas || {};
    // Los guardados antes salían en A4 a sangre: se les pone la impresión actual (carta con márgenes)
    if (snap.exists()) abrirMemo(ponerFirmas(String(snap.val()).replace('</head>', `<style>${ESTILO_IMPRESION}</style></head>`), [f.entrega, f.recibe]));
    else showToast('Memo no disponible');
  }).catch(() => showToast('Error al cargar memo'));
};

// Correo de evidencia del despacho: equipo, caso, Fecha de la campaña, instalación y retiro, usuario, dirección y CT/DS
// de cada uno (correoDespacho), en una tabla que queda copiada para pegarla en el cuerpo del correo.
window.emailDespacho = async id => {
  const c = state.historialCargas.find(x => x.id === id);
  if (!c) return;
  if (!c.instalacionIds?.length && !c._series && !seriesDespacho[id]) {
    showToast('Preparando correo...');
    await cargarSeriesDespacho(id, c);
  }
  const instalaciones = getInstDespacho(c);
  if (!instalaciones.length) return showToast('No se encontraron las instalaciones de este despacho');
  const { asunto, intro, html, texto } = correoDespacho({ instalaciones, campanas: state.campanas, reclamos: state.reclamos || {} });
  // Un mailto solo lleva texto: la tabla con formato queda copiada para pegarla en el cuerpo (confirmado)
  let copiada = false;
  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]);
      copiada = true;
    } else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(texto); copiada = true; }
  } catch { /* sin permiso para copiar */ }
  window.location.href = 'mailto:?subject=' + encodeURIComponent(asunto) + '&body=' + encodeURIComponent(intro + '\n\n' + (copiada ? '' : texto + '\n'));
  showToast(copiada ? 'Tabla copiada: pégala en el cuerpo del correo' : 'No se pudo copiar la tabla: va como texto en el correo');
};

const cerrarDetalle = () => { if (state.cargaSubView === 'despacho') cerrarFicha(() => { state.cargaSubView = 'historial'; state.despachoDetalle = null; }); };
window.eliminarDespacho = id => {
  if (!isAdmin()) return showToast('Solo el administrador puede eliminar');
  if (!confirm('¿Eliminar este despacho del historial? Sus instalaciones no se borran.')) return;
  cerrarDetalle();
  const c = state.historialCargas.find(x => x.id === id);
  eliminarConCopia('Despacho', c ? `del ${fmtDate(c.fecha)}` : '', ['historialCargas/' + id]).then(() => showToast('Despacho eliminado'));
};

// Deshacer un despacho mal hecho (pedido del equipo; solo el administrador): borra sus instalaciones, quita el préstamo
// de los equipos y lo borra del historial. Solo si ninguna instalación está retirada ni tiene descargas o análisis.
window.deshacerDespacho = async id => {
  if (!isAdmin()) return showToast('Solo el administrador puede deshacer un despacho');
  const c = state.historialCargas.find(x => x.id === id); if (!c) return;
  if (!c.instalacionIds?.length) return showToast('Este despacho es de antes y no guarda sus instalaciones: elimínalas a mano');
  const insts = state.records.filter(r => c.instalacionIds.includes(r.id));
  const conDatos = insts.filter(r => r.retirado || r.analisisReclamo || r.analisisParcial || r.descargas?.length);
  if (conDatos.length) return showToast(`No se puede deshacer: ${conDatos.map(r => r.caso).join(', ')} ya ${conDatos.length === 1 ? 'tiene' : 'tienen'} retiro, descargas o análisis`);
  if (!confirm(`¿Deshacer este despacho?\n\nSe borran sus ${insts.length} instalaciones, los equipos dejan de estar prestados a Campos y Servicios y el despacho sale del historial. Después lo puedes generar de nuevo.`)) return;
  const por = state.sesionUsuario?.nombre || '';
  await eliminarConCopia('Despacho deshecho', `del ${fmtDate(c.fecha)} (${insts.length} ${insts.length === 1 ? 'instalación' : 'instalaciones'})`, [...insts.map(r => 'analizadores/' + r.id), 'historialCargas/' + id]);
  for (const r of insts) {
    const eq = r.equipoId && state.equipos.find(x => x.id === r.equipoId);
    const cambios = eq ? quitarPrestamoDespacho(eq, { caso: r.caso, fecha: today(), por }) : {};
    if (Object.keys(cambios).length) await update(ref(db, 'equipos/' + r.equipoId), { ...cambios, sede: SEDE_PLANTEL });
  }
  cerrarDetalle();
  showToast(`Despacho deshecho: ${insts.length} ${insts.length === 1 ? 'instalación borrada' : 'instalaciones borradas'}`);
};

// Pantallas de Despachos: 'historial' (la lista), 'despacho' (con el detalle), 'subir' (nuevo despacho) y 'accesorios'.
// Al empezar un despacho o una entrega se propone el área de quien tiene la sesión
const formAccesorios = () => ({ de: userArea(), para: 'Campos y Servicios', candados: '', candadosNotas: '', cadenas: '', cadenasNotas: '', sellos: '', sellosNotas: '', serieDesde: '', serieHasta: '' });
window.setCargaSubView = v => {
  if (v === 'subir' && state.cargaSubView !== 'subir' && state.cargaView === 'upload') state.cargaAreaOrigen = userArea();
  state.cargaSubView = v; if (v !== 'despacho') state.despachoDetalle = null;
  if (v === 'accesorios') state.accesoriosForm = formAccesorios();
  render(); window.scrollTo(0, 0);
};
window.volverDespachos = () => {
  if (state.cargaSubView === 'subir' && state.cargaView === 'preview') return window.cancelarCarga();
  cerrarFicha(() => { state.cargaSubView = 'historial'; state.despachoDetalle = null; });
};
window.setCargaBusqueda = v => { state.cargaBusqueda = v; render(); };
window.verMasDespachos = k => { state.cargaMas[k] = (state.cargaMas[k] || 0) + 20; render(); };
window.verColumnasCarga = () => { state.cargaColumnas = !state.cargaColumnas; render(); };
window.setAccesorio = (k, v) => { state.accesoriosForm[k] = v; };

window.generarMemoAccesorios = () => {
  const f = state.accesoriosForm;
  const items = [];
  if (parseInt(f.candados) > 0) items.push({ label: 'Candados con llave', qty: parseInt(f.candados), detalle: f.candadosNotas || '' });
  if (parseInt(f.cadenas) > 0) items.push({ label: 'Cadenas', qty: parseInt(f.cadenas), detalle: f.cadenasNotas || '' });
  if (parseInt(f.sellos) > 0) {
    let det = '';
    if (f.serieDesde && f.serieHasta) det += 'Serie: ' + f.serieDesde + ' al ' + f.serieHasta;
    if (f.sellosNotas) det += (det ? ' · ' : '') + f.sellosNotas;
    items.push({ label: 'Sellos de seguridad', qty: parseInt(f.sellos), detalle: det });
  }
  if (items.length === 0) return showToast('Ingresa al menos un accesorio');
  // Queda en el historial (el botón ya decía "Generar y guardar", pero no se guardaba)
  push(historialAccesoriosRef, { fecha: today(), hora: horaActual(), de: f.de, para: f.para, items, realizadoPor: state.sesionUsuario?.nombre || 'Desconocido' }).then(() => showToast('Memo guardado'));
  abrirDoc(buildMemoAccesorios(f, items), 'documento.html');
  state.accesoriosForm = formAccesorios(); render();
};

// Series de los despachos viejos (sin instalacionIds), leídas del memo; se guardan aparte porque la lista de despachos
// se vuelve a armar con cada cambio en la base
const seriesDespacho = {};
window.getInstDespacho = (c) => {
  if (c.instalacionIds && c.instalacionIds.length > 0) {
    return state.records.filter(r => c.instalacionIds.includes(r.id));
  }
  // Fallback: parse series from memo HTML
  const series = c._series || seriesDespacho[c.id];
  if (series) {
    return state.records.filter(r => series.includes(r.serie) && r.areaInstalacion === 'Campos y Servicios');
  }
  // Last resort: filter by date only (may include multiple despachos)
  return state.records.filter(r => r.fechaRegistro === c.fecha && r.areaInstalacion === 'Campos y Servicios');
};

// Despachos viejos sin instalacionIds: las series se leen del memo
function cargarSeriesDespacho(id, c) {
  return get(ref(db, 'historialCargas/' + id + '/memo')).then(snap => {
    if (snap.exists()) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(snap.val(), 'text/html');
        const rows = doc.querySelectorAll('tbody tr');
        // La serie va en la columna "Equipo" (memo actual: #, N° DGEHM, Equipo…) o "Serie"; en los memos viejos, la segunda
        const ths = [...doc.querySelectorAll('thead th')].map(th => th.textContent.trim().toUpperCase());
        const k = ths.findIndex(t => t === 'EQUIPO' || t === 'SERIE');
        const series = [];
        rows.forEach(row => {
          const cells = row.querySelectorAll('td');
          const cel = cells[k >= 0 ? k : 1];
          if (cel) series.push(cel.textContent.trim());
        });
        c._series = series; seriesDespacho[id] = series;
    }
  }).catch(() => {});
}
window.gestionarRetiro = id => {
  const c = state.historialCargas.find(x => x.id === id);
  if (!c) return;
  const abrir = () => abrirFicha(() => { state.despachoDetalle = id; state.cargaSubView = 'despacho'; });
  if (!c.instalacionIds) cargarSeriesDespacho(id, c).then(abrir); else abrir();
};

window.retiroMasivo = id => {
  const c = state.historialCargas.find(x => x.id === id);
  if (!c) return;
  const ids = getInstDespacho(c).filter(r => !r.retirado).map(r => r.id);
  if (!ids.length) return showToast('No hay instalaciones pendientes');
  state.retiroBloque = { id, ids, fecha: today() }; render();
};
window.setRetiroBloque = v => { state.retiroBloque.fecha = v; };
window.cerrarRetiroBloque = () => { state.retiroBloque = null; render(); };
window.guardarRetiroBloque = () => {
  const { ids, fecha } = state.retiroBloque;
  const instDespacho = state.records.filter(r => ids.includes(r.id) && !r.retirado);
  const mal = faltaFechaRetiro(fecha, instDespacho);
  if (mal) return showToast(mal);
  state.retiroBloque = null; render();
  const usuario = state.sesionUsuario?.nombre || 'Desconocido';
  instDespacho.forEach(r => {
    update(ref(db, 'analizadores/' + r.id), {
      retirado: true, fechaRetiroReal: fecha,
      sinProblema: true, fallas: [],
      retiradoPor: usuario,
      descargaConfirmada: false,
      descargaPendiente: true
    });
    // Return equipo to sede
    if (r.equipoId) {
      const eq = state.equipos.find(x => x.id === r.equipoId);
      // Campos y Servicios los regresa a Plantel Central y la devolución a su área se registra sola
      if (eq) update(ref(db, 'equipos/' + r.equipoId), { sede: SEDE_PLANTEL, ...devolucionAlRetirar(eq, { caso: r.caso, fecha, por: usuario }) });
    }
  });
  showToast(`${instDespacho.length === 1 ? 'Equipo marcado como retirado' : `${instDespacho.length} equipos marcados como retirados`}. Falta la descarga`);
};

window.regenerarMemo = id => {
  const c = state.historialCargas.find(x => x.id === id);
  if (!c) return showToast('No se encontró el registro');
  // Rebuild filas format expected by generarMemoCargaMasiva
  const filas = (c.equipos||[]).map(e => ({
    serie: e.s||e.serie||'', modelo: e.modelo||'', vineta: e.v||e.vineta||'',
    caso: e.c||e.caso||'', lugar: e.l||e.lugar||'',
    fechaInst: e.fi||e.fechaInst||'', fechaRetiro: e.fr||e.fechaRetiro||'', notas: e.n||e.notas||'',
    idUsuario: e.iu||e.idUsuario||'', direccion: e.d||e.direccion||'',
    accesorios: e.ac||e.accesorios||'', multiplicador: e.m||e.multiplicador||'',
    corrientes: e.co||e.corrientes||'', conexion: e.cx||e.conexion||''
  }));
  // Temporarily set cargaAreaOrigen to saved value
  const prevArea = state.cargaAreaOrigen;
  state.cargaAreaOrigen = c.areaOrigen || 'CPT BT';
  generarMemoCargaMasiva(filas);
  state.cargaAreaOrigen = prevArea;
};

window.setCargaOrigen = a => { state.cargaAreaOrigen = a; render(); };
