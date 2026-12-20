// Reportes que salen del Control de casos: el MCI semanal (desde el MCI anterior que sube el equipo)
import { filasControl, reclamosControl } from '../domain/control.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { COLUMNAS_FECHA, COLUMNAS_MCI, fechaDeHoja, filasPrevias, generarMCI, nombreHojaMCI, resumenMCI, ultimaHojaDatos } from '../domain/mci.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';

const leerLibro = file => new Promise((ok, mal) => { const r = new FileReader(); r.onload = e => { try { ok(XLSX.read(e.target.result, { type: 'array', cellDates: true })); } catch (err) { mal(err); } }; r.onerror = mal; r.readAsArrayBuffer(file); });

// Filas del control para el MCI de BT: los FT y los reclamos en curso del área BT
export function filasControlBT(hoy = hoyLocal()) {
  const ft = todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => x.area === 'CPT BT');
  const re = reclamosControl(listaExpedientes(state.reclamos, state.records, hoy), hoy).filter(x => x.area === 'CPT BT');
  return filasControl([...ft, ...re], hoy);
}

// Se sube el MCI anterior y se descarga un libro con las dos hojas nuevas ("DATA AL …" y "RESUMEN AL …") para copiarlas
// al MCI (el libro del equipo tiene tablas dinámicas y formatos que se perderían si la app lo reescribe)
export async function generarMCIDesdeArchivo(files) {
  const f = files?.[0]; if (!f) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería de Excel. Revisa la conexión.');
  let wb;
  try { wb = await leerLibro(f); } catch (err) { return showToast('No se pudo leer el archivo: ' + err.message); }
  const hoja = ultimaHojaDatos(wb.SheetNames);
  if (!hoja) return showToast('El archivo no tiene una hoja "DATA AL …": sube el MCI de la semana anterior');
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[hoja], { header: 1, defval: '', raw: true });
  const hoy = hoyLocal();
  const filas = generarMCI({ filas: filasControlBT(hoy), previas: filasPrevias(aoa), hoy, desde: fechaDeHoja(hoja) });
  descargarMCI(filas, hoy);
  showToast(`MCI armado desde "${hoja}": ${filas.length} casos`);
}

function descargarMCI(filas, hoy) {
  const borde = { style: 'thin', color: { rgb: 'A6A6A6' } }; const B = { top: borde, bottom: borde, left: borde, right: borde };
  const ws = XLSX.utils.aoa_to_sheet([COLUMNAS_MCI, ...filas], { cellDates: true });
  const rango = XLSX.utils.decode_range(ws['!ref']);
  for (let r = rango.s.r; r <= rango.e.r; r++) {
    for (let c = rango.s.c; c <= rango.e.c; c++) {
      const ref = XLSX.utils.encode_cell({ r, c }); const cel = ws[ref] || (ws[ref] = { t: 's', v: '' });
      cel.s = r === 0
        ? { font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 10 }, fill: { fgColor: { rgb: '1F3864' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: B }
        : { font: { sz: 10 }, alignment: { vertical: 'top', wrapText: c === 8 || c === 7 || c === 6 }, border: B };
      if (r > 0 && COLUMNAS_FECHA.has(c) && cel.v instanceof Date) { cel.t = 'd'; cel.z = 'dd/mm/yyyy'; }
      if (r > 0 && c === 16 && typeof cel.v === 'number') cel.z = '"$"#,##0.00';
    }
  }
  ws['!cols'] = [14, 10, 10, 16, 16, 22, 28, 34, 60, 14, 14, 16, 18, 12, 14, 16, 14].map(w => ({ wch: w }));
  ws['!rows'] = [{ hpt: 42 }];
  const rs = XLSX.utils.aoa_to_sheet(resumenMCI(filas));
  rs['!cols'] = [{ wch: 34 }, { wch: 20 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, nombreHojaMCI('DATA AL', hoy));
  XLSX.utils.book_append_sheet(wb, rs, nombreHojaMCI('RESUMEN AL', hoy));
  XLSX.writeFile(wb, `MCI_BT_${nombreHojaMCI('DATA_AL', hoy).replace(/\s+/g, '_')}.xlsx`, { cellDates: true });
}
