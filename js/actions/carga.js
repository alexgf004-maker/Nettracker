// Carga masiva / despachos desde Excel
import { db, historialCargasRef, push, ref, update } from '../firebase.js';
import { buildMemoCargaMasiva } from '../pdf/memos.js';
import { state } from '../state.js';
import { abrirMemo, showToast } from '../ui.js';
import { eqEnCampo, today } from '../utils.js';
import { noMidePerturbacion } from '../views/clase-a.js';
import { render } from '../views/render.js';
import { filasDespacho, norm } from '../domain/despachos.js';
import { agregarA } from '../domain/listas.js';

export async function procesarExcel(file) {
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    const filas = filasDespacho(aoa);
    if (!filas) return showToast('No encontré el encabezado (Número SIGET, Equipo…) en el archivo');
    if (filas.length === 0) return showToast('El archivo está vacío');
    state.cargaData = filas.map(validarFilaCarga);
    state.cargaView = 'preview';
    render();
  } catch(err) {
    showToast('Error al leer el archivo: ' + err.message);
  }
}

// El formato de BT no trae fecha de retiro: se elige una al cargar y se pone a las filas que no la tienen
export function aplicarRetiroCarga(iso) {
  if (!iso) return showToast('Elige la fecha de retiro');
  const [y, m, d] = iso.split('-');
  state.cargaData = state.cargaData.map(r => r.fechaRetiro ? r : validarFilaCarga({ ...r, fechaRetiro: d + '/' + m + '/' + y }));
  render();
}

// Revisa una fila del despacho (venga del Excel o de las Fechas de una campaña) y le agrega el equipo
export function validarFilaCarga(fila) {
  const { serie, caso, fechaRetiro } = fila;
  const eq = state.equipos.find(e => e.serie === serie) || state.equipos.find(e => norm(e.serie) === norm(serie));
  let status = 'ok';
  let problema = '';
  if (!serie) { status = 'error'; problema = 'Sin número de serie'; }
  else if (!eq) { status = 'error'; problema = 'No está en Equipos'; }
  else if ((eq.condicion||'bueno') === 'fuera') { status = 'error'; problema = 'Fuera de servicio'; }
  else if (eqEnCampo(eq)) { status = 'error'; problema = 'Ya está instalado'; }
  else if (!caso) { status = 'error'; problema = 'Sin número SIGET'; }
  else if (!fechaRetiro) { status = 'error'; problema = 'Sin fecha de retiro'; }
  // Una DA o DF con un equipo que no es clase A no se va a poder analizar: se avisa, pero se deja despachar
  else if (noMidePerturbacion(eq, caso)) { status = 'warning'; problema = 'No es clase A'; }
  return { ...fila, status, problema, sinRetiro: problema === 'Sin fecha de retiro', equipoId: eq?.id, modelo: eq?.modelo||'', vineta: eq?.vineta||'' };
}

export function confirmarCargaMasiva() {
  const validos = state.cargaData.filter(r => r.status === 'ok' || r.status === 'warning');
  if (validos.length === 0) return showToast('No hay registros válidos para importar');

  // Show progress
  let procesados = 0;
  const total = validos.length;
  const progressEl = document.getElementById('carga-progress');
  const progressBar = document.getElementById('carga-progress-bar');
  const progressTxt = document.getElementById('carga-progress-txt');
  if (progressEl) progressEl.style.display = 'block';

  let count = 0;
  const instalacionIds = [];
  validos.forEach(r => {
    const eq = state.equipos.find(e => e.id === r.equipoId);
    if (!eq) return;

    // Parse date - handle DD/MM/YYYY or YYYY-MM-DD
    const parseDate = d => {
      if (!d) return today();
      if (d.includes('/')) { const [dd,mm,yy] = d.split('/'); return yy+'-'+mm.padStart(2,'0')+'-'+dd.padStart(2,'0'); }
      return d.substring(0,10);
    };

    const payload = {
      equipoId: r.equipoId, serie: r.serie, modelo: r.modelo,
      caso: r.caso, lugar: r.lugar,
      lat: r.lat||null, lng: r.lng||null,
      fechaInstalacion: parseDate(r.fechaInst),
      fechaRetiro: parseDate(r.fechaRetiro),
      notas: r.notas, sede: 'Plantel Central',
      areaInstalacion: 'Campos y Servicios',
      areaBeneficiaria: state.cargaAreaOrigen,
      retirado: false, fechaRegistro: today(),
      // Despacho de un reclamo BT: el punto DS queda ligado al expediente (el del usuario se liga por el código RE)
      ...(r.reclamo ? { reclamo: r.reclamo } : {}),
    };

    // Register installation
    const newRef = push(ref(db, 'analizadores'), payload);
    procesados++;
    if (progressBar) { progressBar.style.width = Math.round(procesados/total*100)+'%'; }
    if (progressTxt) { progressTxt.textContent = procesados + ' / ' + total; }
    instalacionIds.push(newRef.key);

    // Register prestamo movement (avoid duplicate if already prestado today to same area)
    const existeMov = (eq.movimientos||[]).some(m => m.tipo==='prestamo' && m.a==='Campos y Servicios' && m.fecha===today() && m.nota && m.nota.includes(r.caso));
    if (existeMov) { return; } // skip duplicate, don't decrement
    const mov = { tipo: 'prestamo', de: state.cargaAreaOrigen, a: 'Campos y Servicios', fecha: today(), nota: 'Asignación carga masiva - Caso #' + r.caso };
    const movimientos = agregarA(eq.movimientos, mov);
    update(ref(db, 'equipos/' + r.equipoId), { prestado: true, prestadoFecha: today(), sede: 'Plantel Central', movimientos });
    count++;
  });

  // Save to historial
  const registroCarga = {
    fecha: today(),
    hora: new Date().toLocaleTimeString('es-SV', {hour:'2-digit', minute:'2-digit'}),
    areaOrigen: state.cargaAreaOrigen,
    total: validos.length,
    realizadoPor: state.sesionUsuario?.nombre || 'Desconocido',
    equipos: validos.map(r => ({ s: r.serie, v: r.vineta||'', c: r.caso, l: r.lugar, fi: r.fechaInst, fr: r.fechaRetiro, n: r.notas||'', iu: r.idUsuario||'', d: r.direccion||'', ac: r.accesorios||'', m: r.multiplicador||'', co: r.corrientes||'', cx: r.conexion||'' }))
  };
  showToast('' + count + ' instalaciones registradas');
  const memoHtml = buildMemoCargaMasiva(validos);
  const nuevoDespacho = push(historialCargasRef, {
    fecha: today(),
    hora: new Date().toLocaleTimeString('es-SV', {hour:'2-digit', minute:'2-digit'}),
    areaOrigen: state.cargaAreaOrigen,
    total: validos.length,
    realizadoPor: state.sesionUsuario?.nombre || 'Desconocido',
    instalacionIds: instalacionIds,
    memo: memoHtml
  });
  abrirMemo(memoHtml);
  state.cargaData = []; state.cargaView = 'upload';
  // Se abre su detalle: ahí están el memo, las firmas y el correo
  state.tab = 'carga'; state.cargaSubView = 'despacho'; state.despachoDetalle = nuevoDespacho?.key || null;
  render();
}

export function generarMemoCargaMasiva(filas) {
  abrirMemo(buildMemoCargaMasiva(filas));
}
