// Resultados de la campaña: anotar el de cada caso y exportar el cuadro resumen
import { db, get, ref, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { analizarMedicion, corregirTXT, filasResumenAnalisis, resultadoDeAnalisis } from '../domain/analisis.js';
import { analizarMedicionBT, analizarSeriesBT, INSTALACIONES_BT } from '../domain/analisis-bt.js';
import { codigoConSistema } from '../domain/listados.js';
import { corteSubida, cuadroResumen, ESTADOS_CUADRO, obligatoriosDe } from '../domain/resultados.js';
import { hojaConEstilo } from '../excel.js';
import { extraerSeries, fechaDePunto, txtDesdeSerie } from '../domain/series.js';
import { quitarRegistros, registrosTXT } from '../domain/recorte.js';
import { agruparCampanas, flujoBT, hoyLocal, MESES } from '../domain/trabajo.js';
import { resultadoExterno } from '../domain/ft.js';
import { codigoDeArchivo } from '../domain/archivos-recibidos.js';
import { filasResultados } from '../views/resultados.js';
import { render } from '../views/render.js';
import { bajarZip, hayZip } from '../zip.js';

export function abrirResultado(clave, id) {
  const c = state.campanas?.[clave]?.casos?.[id];
  if (!c) return;
  state.resultadoEdit = { clave, id };
  const r = c.resultado || {};
  state.resultadoForm = { medicion: r.medicion || '', tolerancia: r.tolerancia || '', febNoPer: r.febNoPer ?? '', nota: r.nota || '' };
  render();
}
export function cerrarResultado() { state.resultadoEdit = null; render(); }

export function guardarResultado() {
  const { clave, id } = state.resultadoEdit || {};
  const f = state.resultadoForm;
  if (!f.medicion) return showToast('Elige si la medición fue válida, fallida o no se midió');
  const datos = { medicion: f.medicion };
  if (f.medicion === 'valida') {
    if (f.tolerancia) datos.tolerancia = f.tolerancia;
    const v = String(f.febNoPer ?? '').trim().replace(',', '.');
    if (v) {
      if (Number.isNaN(Number(v))) return showToast('FebNoPer debe ser un número');
      datos.febNoPer = Number(v);
    }
  }
  if (String(f.nota || '').trim()) datos.nota = f.nota.trim();
  datos.por = state.sesionUsuario?.nombre || '';
  datos.fecha = hoyLocal();
  set(ref(db, `campanas/${clave}/casos/${id}/resultado`), datos).then(() => showToast('Resultado guardado'));
  state.resultadoEdit = null;
  render();
}

// Cuadro resumen con el formato que entrega el equipo: CR a la izquierda (CASO, ESTADO, COMENTARIO), DA/DF a la
// derecha, conteos con fórmulas y el caso hasta el que se cargan las mediciones (38 en MT, 105 en BT).
export function exportarCuadroResumen(clave) {
  const c = agruparCampanas(state.records, hoyLocal(), state.campanas).find(x => x.clave === clave);
  if (!c) return;
  const filas = filasResultados(c);
  const { cr, otros } = cuadroResumen(filas);
  const obligatorios = obligatoriosDe(state.campanas?.[c.clave], c.area);
  const corte = obligatorios ? corteSubida(filas, obligatorios) : null;
  const ws = {};
  const AZUL = '002060';
  const fin = Math.max(2, cr.length + 1); // última fila de CR
  const rango = col => `${col}2:${col}${fin}`;
  const borde = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };
  const pon = (ref, v, s = {}, f = null) => {
    ws[ref] = { t: typeof v === 'number' ? 'n' : 's', v: v ?? '', s: { font: { sz: 11, ...(s.font || {}) }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true, ...(s.alignment || {}) }, ...s } };
    if (s.font) ws[ref].s.font = { sz: 11, ...s.font };
    if (f) ws[ref].f = f;
  };
  const titulo = { fill: { patternType: 'solid', fgColor: { rgb: AZUL } }, font: { bold: true, color: { rgb: 'FFFFFF' } } };
  const colorEstado = e => {
    const x = ESTADOS_CUADRO[e] || {};
    return { border: borde, ...(x.fill ? { fill: { patternType: 'solid', fgColor: { rgb: x.fill } } } : {}), ...(x.font ? { font: { color: { rgb: x.font } } } : {}) };
  };
  // Encabezados
  ['A', 'H'].forEach(col => {
    const [c1, c2, c3] = col === 'A' ? ['A', 'B', 'C'] : ['H', 'I', 'J'];
    pon(c1 + '1', 'CASO', titulo); pon(c2 + '1', 'ESTADO', titulo); pon(c3 + '1', 'COMENTARIO', titulo);
  });
  // CR, con la columna K que acumula las válidas (DT o FT) para encontrar el caso hasta el que se sube
  let acumulado = 0;
  cr.forEach((x, i) => {
    const r = i + 2;
    pon('A' + r, x.codigo, { border: borde, font: { bold: true } });
    pon('B' + r, x.estado, colorEstado(x.estado));
    pon('C' + r, x.comentario, { border: borde });
    if (x.estado === 'DT' || x.estado === 'FT') acumulado++;
    pon('K' + r, acumulado, {}, r === 2 ? 'IF(OR(B2="DT",B2="FT"),1,0)' : `IF(OR(B${r}="DT",B${r}="FT"),1,0)+K${r - 1}`);
  });
  const n = e => cr.filter(x => x.estado === e).length;
  pon('E2', 'DT', colorEstado('DT')); pon('F2', n('DT'), { font: { color: { rgb: AZUL } } }, `COUNTIFS(${rango('B')},"DT")`);
  pon('E3', 'FT', colorEstado('FT')); pon('F3', n('FT'), { font: { color: { rgb: AZUL } } }, `COUNTIFS(${rango('B')},"FT")`);
  pon('E4', 'VÁLIDAS', { ...titulo, border: borde, font: { bold: true, sz: 12, color: { rgb: 'FFFFFF' } } }); pon('F4', n('DT') + n('FT'), { ...titulo, font: { bold: true, sz: 12, color: { rgb: 'FFFF00' } } }, 'SUM(F2:F3)');
  pon('E6', 'Fallida', colorEstado('Fallida')); pon('F6', n('Fallida'), { font: { color: { rgb: AZUL } } }, `COUNTIFS(${rango('B')},"Fallida")`);
  pon('E7', 'No instalada', { ...colorEstado('No instalada'), font: { bold: true, color: { rgb: 'FF0000' } } }); pon('F7', n('No instalada'), { font: { color: { rgb: AZUL } } }, `COUNTIFS(${rango('B')},"No instalada")`);
  pon('E8', 'NO VÁLIDAS', { ...titulo, border: borde, font: { bold: true, sz: 12, color: { rgb: 'FFFFFF' } } }); pon('F8', n('Fallida') + n('No instalada'), { ...titulo, font: { bold: true, sz: 12, color: { rgb: 'FF4747' } } }, 'SUM(F6:F7)');
  const merges = [];
  if (obligatorios) {
    pon('E11', 'Número de mediciones a subir', titulo); merges.push({ s: { r: 10, c: 4 }, e: { r: 10, c: 5 } });
    pon('G11', obligatorios, { fill: { patternType: 'solid', fgColor: { rgb: '00B050' } }, font: { bold: true, color: { rgb: 'FFFF00' } } });
    pon('E12', 'Número de caso hasta que se cargará', { fill: { patternType: 'solid', fgColor: { rgb: '8497B0' } }, font: { bold: true, color: { rgb: 'FFFFFF' } } }); merges.push({ s: { r: 11, c: 4 }, e: { r: 12, c: 4 } });
    pon('F12', corte.codigo || `Faltan ${corte.faltan}`, { fill: { patternType: 'solid', fgColor: { rgb: '000000' } }, font: { bold: true, sz: 14, color: { rgb: 'FFFF00' } } },
      `IFERROR(INDEX(${rango('A')},MATCH(G11,${rango('K')},0)),"Faltan "&(G11-MAX(${rango('K')})))`);
    merges.push({ s: { r: 11, c: 5 }, e: { r: 12, c: 6 } });
  }
  // DA y DF
  otros.forEach((x, i) => {
    const r = i + 2;
    pon('H' + r, x.codigo, { border: borde, font: { bold: true } });
    pon('I' + r, x.estado, colorEstado(x.estado));
    pon('J' + r, x.comentario, { border: borde });
  });
  if (otros.length) {
    const finO = otros.length + 1; const rO = `I2:I${finO}`;
    const base = Math.max(9, finO + 2);
    const m = e => otros.filter(x => x.estado === e).length;
    const lineas = [['Válidas', '00B050', 'FFFFFF', '00B050'], ['Fallida', 'FFC000', '000000', 'FFC000'], ['No instalada', 'FF0000', '000000', 'C00000']];
    lineas.forEach(([e, fondo, letra, num], i) => {
      pon('I' + (base + i), e, { border: borde, fill: { patternType: 'solid', fgColor: { rgb: fondo } }, font: { bold: true, color: { rgb: letra } } });
      pon('J' + (base + i), m(e === 'Válidas' ? 'Válida' : e), { font: { bold: true, color: { rgb: num } } }, `COUNTIFS(${rO},"${e === 'Válidas' ? 'Válida' : e}")`);
    });
    pon('I' + (base + 3), 'TOTAL', { ...titulo, border: borde, font: { bold: true, sz: 12, color: { rgb: 'FFFFFF' } } });
    pon('J' + (base + 3), m('Válida') + m('Fallida') + m('No instalada'), { ...titulo, font: { bold: true, sz: 12, color: { rgb: 'FFFF00' } } }, `SUM(J${base}:J${base + 2})`);
  }
  const ultima = Math.max(fin, otros.length + 1, otros.length ? Math.max(9, otros.length + 3) + 3 : 0, obligatorios ? 13 : 8);
  ws['!ref'] = `A1:K${ultima}`;
  ws['!merges'] = merges;
  ws['!cols'] = [17.3, 15.7, 44.6, 11.9, 28.4, 19.9, 11.4, 17.4, 15, 30.7, 11.7].map(wch => ({ wch }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Cuadro resumen');
  XLSX.writeFile(wb, `Cuadro_resumen_${MESES[c.mes - 1]}_${c.anio}_${c.area.replace(/\s+/g, '_')}.xlsx`);
  showToast('Cuadro resumen exportado');
}

// ── ANÁLISIS DE LOS TXT (macro CalidadEnergia integrada) ──

// Los TXT se guardan solo en memoria mientras la app está abierta, para poder recalcular
// después de corregir un dato del caso sin volver a subirlos (no se suben a la base de datos).
const txtEnMemoria = {};

// (conserva la marca BOM del inicio, si la trae, para que el TXT corregido quede igual al del equipo)
const leerTexto = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = e => resolve(new TextDecoder('utf-8', { ignoreBOM: true }).decode(e.target.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsArrayBuffer(file);
});

// ── TXT corregido para DELSUR (pedido del equipo): comas, punto decimal y un solo juego de columnas ──
// Se baja con el mismo nombre. Lo que ya está bien se deja igual.
export function bajarTexto(nombre, texto) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function bajarCorregidos(archivos) {
  const conCambios = archivos.map(a => ({ ...a, c: corregirTXT(a.texto) })).filter(a => a.c.cambios.length);
  if (!conCambios.length) return showToast(archivos.length === 1 ? 'Ese TXT ya está en el formato de DELSUR' : 'Esos TXT ya están en el formato de DELSUR');
  // Varios: en un solo ZIP (sin la librería, uno tras otro: el navegador puede preguntar si se permiten varias descargas)
  if (conCambios.length > 1 && hayZip()) bajarZip(conCambios.map(a => ({ ruta: a.nombre, contenido: a.c.texto })), 'TXT corregidos.zip');
  else conCambios.forEach((a, i) => setTimeout(() => bajarTexto(a.nombre, a.c.texto), i * 400));
  showToast(conCambios.length === 1 ? `TXT corregido: ${conCambios[0].c.cambios.join(' · ')}` : `${conCambios.length} TXT corregidos`);
}
// Desde la vista previa del análisis (el TXT está en memoria)
export function descargarTXTCorregido(clave, id) {
  const a = txtEnMemoria[clave]?.[id]; if (!a) return showToast('Vuelve a subir el TXT para corregirlo');
  bajarCorregidos([a]);
}
export function descargarCorregidosAnalisis() {
  const imp = state.analisisTXT; if (!imp) return;
  bajarCorregidos(imp.filas.map(f => txtEnMemoria[imp.clave]?.[f.id]).filter(Boolean));
}
// Sin analizar: elegir los TXT y bajarlos corregidos
export async function corregirArchivosTXT(files) {
  if (!files?.length) return;
  try { const archivos = await leerTodos(files); if (archivos) bajarCorregidos(archivos); }
  catch (err) { showToast('No se pudo leer el archivo: ' + err.message); }
}

// ── PROGRESO ── Con muchas mediciones el análisis tarda: se muestra un aviso con el avance (y no se vuelve a lanzar
// mientras tanto). Entre archivo y archivo se cede el turno al navegador para que pinte el avance.
const pausa = () => new Promise(r => setTimeout(r, 0));
let ultimaPausa = 0;
export async function avance(hecho) {
  const p = state.procesando; if (!p) return;
  p.hecho = hecho;
  const el = typeof document !== 'undefined' && document.getElementById('procesando');
  if (el) { el.querySelector('.proc-num').textContent = `${hecho} de ${p.total}`; el.querySelector('.proc-barra i').style.width = `${Math.round((hecho * 100) / (p.total || 1))}%`; }
  if (performance.now() - ultimaPausa > 60) { await pausa(); ultimaPausa = performance.now(); }
}
export async function conProgreso(titulo, total, trabajo) {
  if (state.procesando) return showToast('Espera, todavía se están analizando las mediciones');
  state.procesando = { titulo, hecho: 0, total };
  render(); await pausa(); ultimaPausa = performance.now();
  try { return await trabajo(); } finally { state.procesando = null; render(); }
}
// files se copia al momento: el FileList del input se vacía al limpiarlo (this.value = '')
const leerTodos = files => { const lista = [...files]; return conProgreso('Leyendo los TXT', lista.length, async () => {
  let n = 0;
  return Promise.all(lista.map(async f => { const texto = await leerTexto(f); await avance(++n); return { nombre: f.name, texto }; }));
}); };

// archivos: [{ nombre, texto }] (separado de la lectura para poder probarlo sin archivos)
export function analizarArchivos(clave, archivos) {
  const g = state.campanas?.[clave];
  if (!g) return;
  return conProgreso('Analizando las mediciones', archivos.length, () => analizar(clave, g, archivos));
}
async function analizar(clave, g, archivos) {
  const casos = Object.entries(g.casos || {});
  const filas = []; const sinCaso = [];
  let hecho = 0;
  for (const a of archivos) {
    await avance(hecho++);
    const codigo = a.nombre.replace(/\.[^.]*$/, '').trim().toUpperCase();
    const hit = casos.find(([, c]) => (c.codigo || '').toUpperCase() === codigo || (c.codigoEnte || '').toUpperCase() === codigo);
    if (!hit) { sinCaso.push(a.nombre); continue; }
    const [id, caso] = hit;
    (txtEnMemoria[clave] ??= {})[id] = a;
    // BT usa su macro (120 V, tipo de instalación del control de puntos); MT, la de CalidadEnergia
    const analisis = flujoBT(g.area)
      ? analizarMedicionBT(a.nombre, a.texto, { tipoInstalacion: caso.tipoInstalacion, urbanidad: caso.urbanidad })
      : analizarMedicion(a.nombre, a.texto, { configuracion: caso.mult?.configuracion, alimentador: caso.alimentador, urbanidad: caso.urbanidad });
    if (a.recorte) analisis.recorte = a.recorte; // registros quitados al inicio y al final (queda en el resultado)
    filas.push({ id, codigo: caso.codigo || caso.codigoEnte, analisis, resultado: resultadoExterno(caso, resultadoDeAnalisis(analisis)), manual: !!caso.resultado && !['txt', 'externo'].includes(caso.resultado.origen), series: extraerSeries(a.texto) });
  }
  filas.sort((x, y) => x.codigo.localeCompare(y.codigo));
  state.analisisTXT = { clave, filas, sinCaso };
}

// ── RECORTAR REGISTROS ── (pedido del equipo: quitar registros del inicio o del final para que encaje con la planilla)
// El TXT recortado reemplaza al de memoria (se guarda el original para cambiar el recorte); se vuelve a analizar.
export function abrirRecorte(clave, id) {
  const a = txtEnMemoria[clave]?.[id]; if (!a) return showToast('Vuelve a subir el TXT para recortarlo');
  state.recorteTXT = { clave, id, ini: a.recorte?.ini || 0, fin: a.recorte?.fin || 0, ver: 12, total: registrosTXT(a.original ?? a.texto).total };
  render();
}
export function cerrarRecorte() { state.recorteTXT = null; render(); }
export function verMasRecorte() { if (state.recorteTXT) { state.recorteTXT.ver += 12; render(); } }
// campo 'ini' | 'fin': cuántos registros se quitan (siempre queda al menos uno)
export function setRecorte(campo, valor) {
  const r = state.recorteTXT; if (!r || !['ini', 'fin'].includes(campo)) return;
  const otro = campo === 'ini' ? r.fin : r.ini;
  r[campo] = Math.min(Math.max(0, Math.floor(Number(valor) || 0)), Math.max(0, r.total - 1 - otro));
  render();
}
export function aplicarRecorte() {
  const r = state.recorteTXT; const a = r && txtEnMemoria[r.clave]?.[r.id]; if (!a) return;
  const original = a.original ?? a.texto;
  if (r.ini || r.fin) Object.assign(a, { original, texto: quitarRegistros(original, r.ini, r.fin), recorte: { ini: r.ini, fin: r.fin, total: r.total } });
  else { a.texto = original; delete a.original; delete a.recorte; }
  state.recorteTXT = null;
  const imp = state.analisisTXT;
  const archivos = imp?.clave === r.clave ? imp.filas.map(f => txtEnMemoria[r.clave]?.[f.id]).filter(Boolean) : [a];
  return analizarArchivos(r.clave, archivos);
}
// El TXT recortado listo para DELSUR (mismo nombre; corregido si venía con tabuladores o columnas repetidas)
export function bajarRecortado() {
  const r = state.recorteTXT; const a = r && txtEnMemoria[r.clave]?.[r.id]; if (!a) return;
  bajarTexto(a.nombre, corregirTXT(quitarRegistros(a.original ?? a.texto, r.ini, r.fin)).texto);
  showToast(`${a.nombre} recortado: ${r.total - r.ini - r.fin} de ${r.total} registros`);
}

export async function analizarTXT(clave, files) {
  if (!files?.length) return;
  try {
    const archivos = await leerTodos(files);
    if (archivos) await analizarArchivos(clave, archivos);
  } catch (err) {
    showToast('No se pudieron leer los TXT: ' + err.message);
  }
}

// Desde el caso FT: el TXT de su medición inicial (los traídos del Excel llegan sin él). Vale aunque el archivo se llame
// distinto, si se confirma que es de este caso
export async function subirTXTCasoFT(clave, id, files) {
  const c = state.campanas?.[clave]?.casos?.[id]; if (!files?.length || !c) return;
  const codigo = c.codigo || c.codigoEnte; const propio = f => [c.codigo, c.codigoEnte].some(x => x && codigoDeArchivo(x) === codigoDeArchivo(f.name));
  const f = [...files].find(propio) || files[0];
  if (!propio(f) && !confirm(`El archivo se llama ${f.name} y el caso es ${codigo}. ¿Es la medición de este caso?`)) return;
  return analizarTXT(clave, [new File([f], `${codigo}.TXT`)]);
}

// Vuelve a analizar los TXT ya subidos con los datos actuales de los casos. En BT, si ya no están en memoria,
// se recalcula con los registros guardados (series/{campaña}/{caso}) sin volver a subirlos.
export function recalcularTXT(clave) {
  const archivos = Object.values(txtEnMemoria[clave] || {});
  if (archivos.length) return analizarArchivos(clave, archivos);
  return recalcularDesdeSeries(clave);
}
export const txtEnMemoriaDe = (clave, id) => txtEnMemoria[clave]?.[id];
export const hayTXTEnMemoria = clave => Object.keys(txtEnMemoria[clave] || {}).length > 0;
// Casos que se pueden recalcular sin el TXT (se analizaron y se guardaron sus registros)
export const recalculablesBT = clave => Object.entries(state.campanas?.[clave]?.casos || {}).filter(([, c]) => c.resultado?.origen === 'txt' && c.resultado.graficas);

// ── BT: RECALCULAR SIN EL TXT Y CORREGIR LA INSTALACIÓN ──

const datosBT = c => ({ tipoInstalacion: c.tipoInstalacion, urbanidad: c.urbanidad });
const datosMT = c => ({ configuracion: c.mult?.configuracion, alimentador: c.alimentador, urbanidad: c.urbanidad });
// Análisis de un caso con su TXT en memoria o, si no está, con los registros guardados (null si no hay).
// BT con su macro; MT con la de CalidadEnergia sobre un TXT armado con los registros (mismo número de columnas)
async function analisisCaso(clave, id, c) {
  const bt = flujoBT(state.campanas?.[clave]?.area);
  const archivo = txtEnMemoria[clave]?.[id];
  if (archivo) return bt ? analizarMedicionBT(archivo.nombre, archivo.texto, datosBT(c)) : analizarMedicion(archivo.nombre, archivo.texto, datosMT(c));
  if (!c.resultado?.graficas) return null;
  const snap = await get(ref(db, `series/${clave}/${id}`));
  if (!snap.exists()) return null;
  const previo = c.resultado.analisis || {};
  const nombre = previo.archivo || c.codigo || c.codigoEnte;
  const a = bt ? analizarSeriesBT(nombre, snap.val(), previo, datosBT(c)) : analizarMedicion(nombre, txtDesdeSerie(snap.val(), previo.columnas), datosMT(c));
  // El aviso del formato es del TXT original (los registros guardados no lo tienen)
  return previo.avisoFormato ? { ...a, avisoFormato: previo.avisoFormato } : a;
}

// Corrige el alimentador o la urbanidad de un caso desde el resultado (queda como dato corregido a mano, el control
// de puntos ya no lo cambia) y recalcula la medición al momento, sin volver a subir el TXT
export async function corregirDatoMedicion(clave, id, campo, valor) {
  const c = state.campanas?.[clave]?.casos?.[id];
  if (!c || !['alimentador', 'urbanidad'].includes(campo)) return;
  const v = String(valor ?? '').trim().toUpperCase();
  if ((c[campo] || '') === v) return;
  c[campo] = v || null; c.manual = { ...(c.manual || {}), [campo]: true };
  const datos = { [`casos/${id}/${campo}`]: v || null, [`casos/${id}/manual/${campo}`]: true };
  let recalculada = null;
  if (c.resultado?.origen === 'txt') {
    const a = await analisisCaso(clave, id, c);
    if (a) {
      recalculada = { ...resultadoExterno(c, resultadoDeAnalisis(a)), analisis: a, origen: 'txt', por: state.sesionUsuario?.nombre || '', fecha: hoyLocal(), ...(c.resultado.graficas ? { graficas: true } : {}) };
      c.resultado = recalculada; datos[`casos/${id}/resultado`] = recalculada;
      if (recalculada.graficas) update(ref(db, `series/${clave}/${id}`), { nominal: a.nominal ?? null, tolerancia: a.tolerancia ?? null });
    }
  }
  try {
    await update(ref(db, 'campanas/' + clave), datos);
  } catch (err) {
    showToast('No se pudo guardar: ' + err.message);
    return;
  }
  const txt = { valida: recalculada?.tolerancia === 'fuera' ? 'fuera de tolerancia' : 'válida', fallida: 'fallida', revisar: 'por revisar' }[recalculada?.medicion];
  showToast(`${campo === 'alimentador' ? 'Alimentador corregido' : 'Urbanidad corregida'}${recalculada ? ` · recalculada: ${txt}${typeof recalculada.febNoPer === 'number' ? ` (FebNoPer ${recalculada.febNoPer} %)` : ''}` : ''}`);
  // Si está abierta la vista previa del análisis, se recalcula con el dato nuevo
  const imp = state.analisisTXT;
  if (imp?.clave === clave) {
    if (imp.desdeSeries) return recalcularDesdeSeries(clave);
    const archivos = imp.filas.map(f => txtEnMemoria[clave]?.[f.id]).filter(Boolean);
    if (archivos.length) return analizarArchivos(clave, archivos);
  }
  render();
}

export async function recalcularDesdeSeries(clave) {
  const lista = recalculablesBT(clave);
  if (!lista.length) return showToast('Primero sube los TXT');
  return conProgreso('Recalculando las mediciones', lista.length, async () => {
    const filas = []; const sinCaso = [];
    let hecho = 0;
    // Los registros se piden todos a la vez (es lo que más tarda); el cálculo va uno por uno mostrando el avance
    const analisis = await Promise.all(lista.map(async ([id, c]) => { const a = await analisisCaso(clave, id, c); await avance(++hecho); return a; }));
    lista.forEach(([id, c], i) => {
      const a = analisis[i];
      if (!a) { sinCaso.push(c.codigo || c.codigoEnte); return; }
      filas.push({ id, codigo: c.codigo || c.codigoEnte, analisis: a, resultado: resultadoExterno(c, resultadoDeAnalisis(a)), manual: false, seriesMeta: { nominal: a.nominal ?? null, tolerancia: a.tolerancia ?? null } });
    });
    filas.sort((x, y) => x.codigo.localeCompare(y.codigo));
    state.analisisTXT = { clave, filas, sinCaso, desdeSeries: true };
  });
}

// La instalación verificada en campo (1 monofásico, 2 bifásico, 3 trifásico) se pone a todos los casos del usuario en la
// campaña (su CR y sus DA/DF, por NC), queda como dato corregido a mano y en las DA/DF cambia el dígito del código.
// Lo que ya estaba analizado se recalcula al momento.
export async function corregirInstalacionBT(clave, id, digito) {
  const g = state.campanas?.[clave];
  const caso = g?.casos?.[id]; const tipo = INSTALACIONES_BT[digito];
  if (!caso || !tipo) return;
  const delUsuario = Object.entries(g.casos).filter(([k, c]) => k === id || (caso.nc && c.nc === caso.nc));
  const datos = {}; const series = {};
  const firma = { por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() };
  for (const [k, c] of delUsuario) {
    // Se copia también en la memoria para recalcular ya, sin esperar a la base
    c.tipoInstalacion = tipo; c.manual = { ...(c.manual || {}), tipoInstalacion: true };
    datos[`casos/${k}/tipoInstalacion`] = tipo; datos[`casos/${k}/manual/tipoInstalacion`] = true;
    if (c.tipo === 'DA' || c.tipo === 'DF') {
      const antes = c.codigo || c.codigoEnte; const nuevo = codigoConSistema(antes, digito);
      if (nuevo !== antes) { c.codigo = nuevo; c.manual.codigo = true; datos[`casos/${k}/codigo`] = nuevo; datos[`casos/${k}/manual/codigo`] = true; }
    }
  }
  let recalculados = 0;
  for (const [k, c] of delUsuario) {
    if (c.resultado?.origen !== 'txt') continue;
    const a = await analisisCaso(clave, k, c);
    if (!a) continue;
    recalculados++;
    const res = { ...resultadoExterno(c, resultadoDeAnalisis(a)), analisis: a, origen: 'txt', ...firma, ...(c.resultado.graficas ? { graficas: true } : {}) };
    c.resultado = res; datos[`casos/${k}/resultado`] = res;
    if (c.resultado.graficas) { series[`${k}/nominal`] = a.nominal ?? null; series[`${k}/tolerancia`] = a.tolerancia ?? null; }
  }
  if (Object.keys(series).length) update(ref(db, 'series/' + clave), series);
  try {
    await update(ref(db, 'campanas/' + clave), datos);
  } catch (err) {
    showToast('No se pudo guardar la instalación: ' + err.message);
    return;
  }
  showToast(`Instalación ${tipo.toLowerCase()}${delUsuario.length > 1 ? ` en ${delUsuario.length} casos del usuario` : ''}${recalculados ? ` · ${recalculados} ${recalculados === 1 ? 'medición recalculada' : 'mediciones recalculadas'}` : ''}`);
  // Si está abierta la vista previa del análisis, se recalcula con la instalación nueva
  const imp = state.analisisTXT;
  if (imp?.clave === clave) {
    if (imp.desdeSeries) return recalcularDesdeSeries(clave);
    const archivos = imp.filas.map(f => txtEnMemoria[clave]?.[f.id]).filter(Boolean);
    if (archivos.length) return analizarArchivos(clave, archivos);
  }
  render();
}

export function cerrarAnalisis() { state.analisisTXT = null; render(); }

export function guardarAnalisis() {
  const imp = state.analisisTXT;
  if (!imp?.filas.length) return;
  const datos = {};
  const firma = { por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() };
  imp.filas.forEach(f => {
    datos[`casos/${f.id}/resultado`] = { ...f.resultado, analisis: f.analisis, origen: 'txt', ...firma, ...(f.series || f.seriesMeta ? { graficas: true } : {}) };
  });
  // Recalculado con los registros guardados: solo cambian la nominal y la tolerancia de la banda
  imp.filas.filter(f => f.seriesMeta).forEach(f => update(ref(db, `series/${imp.clave}/${f.id}`), f.seriesMeta));
  // Las series van aparte (series/{campaña}/{caso}) para no cargarlas con la campaña; se leen al abrir las gráficas
  const series = {};
  imp.filas.forEach(f => { if (f.series) series[f.id] = { ...f.series, nominal: f.analisis.nominal ?? null, tolerancia: f.analisis.tolerancia ?? null, codigo: f.codigo }; });
  if (Object.keys(series).length) update(ref(db, 'series/' + imp.clave), series);
  update(ref(db, 'campanas/' + imp.clave), datos).then(() => showToast(`${imp.filas.length} ${imp.filas.length === 1 ? 'medición analizada' : 'mediciones analizadas'}`));
  state.analisisTXT = null;
  render();
}

// Excel con las columnas de la hoja Resumen de la macro (para comparar)
export function exportarAnalisis(clave) {
  const g = state.campanas?.[clave];
  const analisis = Object.values(g?.casos || {}).map(c => c.resultado?.origen === 'txt' ? c.resultado.analisis : null).filter(Boolean)
    .sort((a, b) => a.archivo.localeCompare(b.archivo));
  if (!analisis.length) return showToast('Todavía no hay mediciones analizadas');
  const ws = hojaConEstilo(filasResumenAnalisis(analisis), { anchos: [22, 14, 12, 14, 16, 12, 10, 12, 14, 60, 18, 18] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Resumen');
  XLSX.writeFile(wb, `Analisis_${MESES[g.mes - 1]}_${g.anio}_${g.area.replace(/\s+/g, '_')}.xlsx`);
  showToast('Análisis exportado');
}

// ── GRÁFICAS DE VOLTAJE Y CORRIENTE ──

export async function verGraficas(clave, id) {
  state.graficas = { clave, id, cargando: true };
  render();
  try {
    const snap = await get(ref(db, `series/${clave}/${id}`));
    if (state.graficas?.id !== id) return;
    state.graficas = { clave, id, datos: snap.exists() ? snap.val() : null };
  } catch (err) {
    state.graficas = { clave, id, error: err.message };
  }
  render();
}
export function cerrarGraficas() { state.graficas = null; render(); }

// Datos de las gráficas en Excel (tabla con fecha y valores por fase)
export function exportarSeries(clave, id) {
  const d = state.graficas?.datos; if (!d) return;
  const n = d.t.length;
  const fU = Object.keys(d.U || {}); const fI = Object.keys(d.I || {});
  const filas = [['Fecha y hora', ...fU.map(p => `U${p} [V]`), ...fI.map(p => `I${p} [A]`)]];
  for (let i = 0; i < n; i++) filas.push([fechaDePunto(d.inicio, d.t[i] ?? 0), ...fU.map(p => d.U[p].v?.[i] ?? ''), ...fI.map(p => d.I[p].v?.[i] ?? '')]);
  const ws = hojaConEstilo(filas, { anchos: [16, ...Array(fU.length + fI.length).fill(12)] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Datos');
  XLSX.writeFile(wb, `Graficas_${d.codigo || id}.xlsx`);
}
