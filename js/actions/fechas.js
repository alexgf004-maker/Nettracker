// Fechas 1, 2 y 3: asignar casos y equipos, fechas de cada grupo, exportar y enviar a Despachos
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { validarFilaCarga } from './carga.js';
import { leerArchivo } from './campanas.js';
import { casosDeFecha, leerProgramacion, planificarFechas, filaFecha, filasFecha, programacionCampana, tablaParaCopiar } from '../domain/fechas.js';
import { ordenarCasos } from '../domain/listados.js';
import { flujoBT, hoyLocal, MESES } from '../domain/trabajo.js';
import { alRedibujar, render } from '../views/render.js';
import { BORDES, COLOR, darEstilo } from '../excel.js';
import { configCartas } from './documentos.js';
import { tamanoImagen } from './multiplicadores.js';
import { conImagen, conImpresionHorizontal, descargarXlsx } from '../excel-graficas.js';
import { cuantos } from '../utils.js';

const dma = f => (f ? f.split('-').reverse().join('/') : ''); // 2026-10-05 → 05/10/2026
const campana = clave => state.campanas?.[clave];
const casosDe = clave => ordenarCasos(Object.entries(campana(clave)?.casos || {}).map(([id, c]) => ({ id, ...c })));

export function asignarFecha(clave, id, fecha) {
  update(ref(db, `campanas/${clave}/casos/${id}/programa`), { fecha: fecha || null });
}
export function asignarEquipo(clave, id, serie) {
  // También en memoria, sin esperar a la base: al elegir equipos seguidos, el siguiente caso se busca con lo ya elegido
  // (si la base tardaba, volvía al caso anterior como si siguiera sin equipo)
  const c = campana(clave)?.casos?.[id];
  if (c) c.programa = { ...(c.programa || {}), equipo: serie || null };
  update(ref(db, `campanas/${clave}/casos/${id}/programa`), { equipo: serie || null });
}
// Ventana para elegir el equipo de un caso, con buscador (en BT son muchos equipos)
export function abrirEquipoFecha(clave, id) { state.equipoFecha = { clave, id }; render(); document.getElementById('eq-fecha-buscar')?.focus(); }
export function cerrarEquipoFecha() { state.equipoFecha = null; render(); }
// Al elegir el equipo pasa solo al siguiente caso de la misma Fecha que todavía no tiene (para programar seguido)
export function elegirEquipoFecha(serie) {
  const { clave, id } = state.equipoFecha || {};
  if (!clave) return;
  asignarEquipo(clave, id, serie);
  const fecha = campana(clave)?.casos?.[id]?.programa?.fecha;
  const lista = fecha && serie ? casosDeFecha(casosDe(clave), fecha) : [];
  const i = lista.findIndex(c => c.id === id);
  const siguiente = [...lista.slice(i + 1), ...lista.slice(0, Math.max(0, i))].find(c => c.id !== id && !c.programa?.equipo);
  state.equipoFecha = siguiente ? { clave, id: siguiente.id } : null;
  render();
  if (siguiente) document.getElementById('eq-fecha-buscar')?.focus();
}
// La ventana del equipo se vuelve a dibujar cuando llega el cambio de la base: el buscador conserva el cursor
let ventanaDe = null;
alRedibujar(() => {
  const id = state.equipoFecha?.id || null;
  if (id && id !== ventanaDe) document.getElementById('eq-fecha-buscar')?.focus();
  else if (id && document.activeElement === document.body) document.getElementById('eq-fecha-buscar')?.focus();
  ventanaDe = id;
});
// Pestaña de la Fecha que se está programando
export function setFechaTab(clave, n) { state.fechaTab = { ...(state.fechaTab || {}), [clave]: n }; render(); }

// Copia la tabla de la Fecha para pegarla en Excel, Word o un correo (código, multiplicador ECAMEC, TI, tipo de
// instalación, equipo y testblock, en ese orden; en BT, transformador y medidor)
export async function copiarFecha(clave, n) {
  const g = campana(clave); const casos = casosDeFecha(casosDe(clave), n);
  if (!casos.length) return showToast('No hay casos en la Fecha ' + n);
  const filas = tablaParaCopiar(casos, flujoBT(g.area));
  const tsv = filas.map(f => f.join('\t')).join('\n');
  const celda = (t, th) => `<${th ? 'th' : 'td'} style="border:1px solid #999;padding:3px 8px">${String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</${th ? 'th' : 'td'}>`;
  const html = `<table style="border-collapse:collapse;font-family:Calibri,Arial;font-size:11pt">${filas.map((f, i) => `<tr>${f.map(t => celda(t, !i)).join('')}</tr>`).join('')}</table>`;
  try {
    if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([tsv], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
    else await navigator.clipboard.writeText(tsv);
    showToast(`Fecha ${n} copiada: ${casos.length} ${casos.length === 1 ? 'caso' : 'casos'}`);
  } catch { showToast('No se pudo copiar; usa Exportar Excel'); }
}
// Filtra la lista sin redibujar (para no perder lo escrito)
export function buscarEquipoFecha(q) {
  const caja = document.getElementById('eq-fecha-lista'); if (!caja) return;
  const t = String(q || '').trim().toLowerCase(); let n = 0;
  caja.querySelectorAll('.eqf-op').forEach(b => { const ver = !t || b.dataset.q.includes(t); b.hidden = !ver; if (ver) n++; });
  caja.querySelector('.eqf-nada').hidden = n > 0;
}
export function setDatoFecha(clave, n, campo, valor) {
  update(ref(db, `campanas/${clave}/fechas/${n}`), { [campo]: valor || null });
}

export function exportarFecha(clave, n) {
  const g = campana(clave);
  const casos = casosDeFecha(casosDe(clave), n);
  if (!casos.length) return showToast('No hay casos en la Fecha ' + n);
  const bt = flujoBT(g.area);
  const ws = XLSX.utils.aoa_to_sheet(filasFecha(casos, g.fechas?.[n], bt));
  const rango = XLSX.utils.decode_range(ws['!ref']); rango.s.r = 0; ws['!ref'] = XLSX.utils.encode_range(rango); // empieza en la fila 1, como sus hojas
  ws['!cols'] = (bt ? [16, 12, 36, 12, 50, 14, 14, 14, 14, 12, 12, 40] : [16, 12, 36, 12, 50, 14, 10, 12, 14, 14, 12, 12, 40]).map(wch => ({ wch }));
  darEstilo(ws, { encabezado: 2 });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Fecha' + n);
  XLSX.writeFile(wb, `Fecha${n}_${MESES[g.mes - 1]}_${g.anio}_${g.area.replace(/\s+/g, '_')}.xlsx`);
  showToast(`Fecha ${n} exportada`);
}

// Programación completa de la campaña en un Excel: todos los casos que se miden, ordenados por código, con su equipo y las fechas
// de instalación y retiro (mismo formato que el listado a medir: logo, título, datos y tabla con filtro)
export async function exportarProgramacion(clave) {
  const g = campana(clave); if (!g) return;
  const bt = flujoBT(g.area);
  const { filas, porFecha, sinFecha } = programacionCampana(g, casosDe(clave), bt);
  if (!filas.length) return showToast('No hay casos para medir');
  const mes = MESES[g.mes - 1]; const nivel = bt ? 'baja' : 'media';
  const COLS = bt
    ? [['#', 5, '#'], ['FECHA', 9, 'fecha'], ['CÓDIGO SIGET', 17, 'codigo'], ['TIPO', 6, 'tipo'], ['NC', 12, 'nc'], ['NOMBRE', 32, 'nombre'], ['DIRECCIÓN', 50, 'direccion'], ['CT/DS', 12, 'ct'], ['MEDIDOR', 12, 'medidor'], ['EQUIPO', 12, 'equipo'], ['INSTALACIÓN', 12, 'instalacion'], ['RETIRO', 12, 'retiro'], ['COORDENADAS', 24, 'coordenadas']]
    : [['#', 5, '#'], ['FECHA', 9, 'fecha'], ['CÓDIGO SIGET', 17, 'codigo'], ['TIPO', 6, 'tipo'], ['NC', 12, 'nc'], ['NOMBRE', 30, 'nombre'], ['DIRECCIÓN', 44, 'direccion'], ['TIPO DE INSTALACIÓN', 14, 'configuracion'], ['MULTIPLICADOR ECAMEC', 13, 'ecamec'], ['TI', 8, 'ti'], ['TESTBLOCK', 10, 'testblock'], ['EQUIPO', 12, 'equipo'], ['INSTALACIÓN', 12, 'instalacion'], ['RETIRO', 12, 'retiro'], ['COORDENADAS', 24, 'coordenadas']];
  const ws = {}; const ultima = COLS.length - 1; const merges = [];
  const fuente = (extra = {}) => ({ name: 'Calibri', sz: 10, color: { rgb: COLOR.texto }, ...extra });
  const fondo = rgb => ({ patternType: 'solid', fgColor: { rgb } });
  const poner = (r, c, v, st) => { ws[XLSX.utils.encode_cell({ r, c })] = { t: typeof v === 'number' ? 'n' : 's', v: v ?? '', s: st }; };
  const logo = configCartas().logo; const t0 = logo ? 2 : 0;
  poner(0, t0, 'PROGRAMACIÓN DE INSTALACIONES', { font: fuente({ sz: 16, bold: true, color: { rgb: COLOR.oscuro } }), alignment: { vertical: 'bottom' } });
  poner(1, t0, `Campaña SIGET de regulación de ${nivel} tensión · ${mes} ${g.anio}`, { font: fuente({ sz: 11, color: { rgb: COLOR.petroleo } }), alignment: { vertical: 'top' } });
  merges.push({ s: { r: 0, c: t0 }, e: { r: 0, c: ultima } }, { s: { r: 1, c: t0 }, e: { r: 1, c: ultima } });
  for (let c = 0; c <= ultima; c++) poner(2, c, '', { fill: fondo(COLOR.petroleo) });
  const etiqueta = { font: fuente({ bold: true, color: { rgb: '475569' } }), alignment: { vertical: 'center' } };
  const valor = { font: fuente({ bold: true, sz: 11 }), alignment: { vertical: 'center', wrapText: true } };
  const conEquipo = filas.filter(f => f.equipo).length;
  const resumen = porFecha.map(f => `Fecha ${f.fecha}: ${f.casos}${f.instalacion ? ` (${dma(f.instalacion).slice(0, 5)}${f.retiro ? ` al ${dma(f.retiro).slice(0, 5)}` : ''})` : ''}`).join(' · ') + (sinFecha ? ` · Sin fecha: ${sinFecha}` : '');
  [['Periodo', `${mes} ${g.anio}`, 'Casos a medir', `${filas.length} · ${conEquipo} con equipo`],
    ['Empresa contratista', configCartas().contratista || 'Campos & Servicios', 'Generado', dma(hoyLocal())],
    ['Fechas', resumen, '', '']].forEach(([l1, v1, l2, v2], i) => {
    const r = 3 + i;
    poner(r, 0, l1, etiqueta); merges.push({ s: { r, c: 0 }, e: { r, c: 1 } });
    if (!l2) { poner(r, 2, v1, valor); merges.push({ s: { r, c: 2 }, e: { r, c: ultima } }); return; }
    poner(r, 2, v1, valor); merges.push({ s: { r, c: 2 }, e: { r, c: 5 } });
    poner(r, 6, l2, { ...etiqueta, alignment: { horizontal: 'right', vertical: 'center' } });
    poner(r, 7, v2, valor); merges.push({ s: { r, c: 7 }, e: { r, c: ultima } });
  });
  // Tabla en el orden de los casos, con filas alternas; el equipo que falta, en amarillo
  const H = 7;
  COLS.forEach(([t], c) => poner(H, c, t, { fill: fondo(COLOR.petroleo), font: fuente({ bold: true, color: { rgb: 'FFFFFF' } }), alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: BORDES }));
  const centradas = new Set(['#', 'fecha', 'tipo', 'nc', 'ct', 'medidor', 'configuracion', 'ecamec', 'ti', 'testblock', 'equipo', 'instalacion', 'retiro']);
  filas.forEach((f, i) => {
    const r = H + 1 + i; const tono = i % 2 ? fondo(COLOR.zebra) : undefined;
    COLS.forEach(([, , k], c) => {
      let v = k === '#' ? i + 1 : k === 'fecha' ? (f.fecha ? `Fecha ${f.fecha}` : 'Sin fecha') : k === 'instalacion' || k === 'retiro' ? dma(f[k]) : f[k];
      if (k === 'nc' && /^\d+$/.test(String(v))) v = Number(v);
      const falta = k === 'equipo' && !v;
      if (falta) v = 'Sin asignar';
      const negrita = k === 'codigo' || k === 'equipo' || k === 'fecha';
      poner(r, c, v, { font: fuente({ bold: negrita && !falta, italic: falta, color: { rgb: falta ? 'B45309' : k === '#' ? '64748B' : COLOR.texto } }), alignment: { vertical: 'center', horizontal: centradas.has(k) ? 'center' : undefined, wrapText: k === 'nombre' || k === 'direccion' }, border: BORDES, ...(falta ? { fill: fondo('FFF8DB') } : tono ? { fill: tono } : {}) });
      if (k === 'nc' && typeof v === 'number') ws[XLSX.utils.encode_cell({ r, c })].z = '0';
    });
  });
  const rt = H + 1 + filas.length;
  for (let c = 0; c <= ultima; c++) poner(rt, c, '', { fill: fondo('E2EEF2'), border: BORDES });
  poner(rt, 0, `TOTAL: ${cuantos(filas.length, 'caso', 'casos')} a medir · ${conEquipo} con equipo${filas.length - conEquipo ? ` · ${filas.length - conEquipo} sin asignar` : ''}`, { fill: fondo('E2EEF2'), font: fuente({ bold: true, sz: 11, color: { rgb: COLOR.oscuro } }), border: BORDES });
  merges.push({ s: { r: rt, c: 0 }, e: { r: rt, c: ultima } });
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rt, c: ultima } });
  ws['!merges'] = merges;
  ws['!cols'] = COLS.map(([, wch]) => ({ wch }));
  ws['!rows'] = [{ hpt: 30 }, { hpt: 22 }, { hpt: 4 }, { hpt: 18 }, { hpt: 18 }, { hpt: 18 }, { hpt: 10 }, { hpt: 30 }];
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: H, c: 0 }, e: { r: H + filas.length, c: ultima } }) };
  ws['!freeze'] = { xSplit: 0, ySplit: H + 1 };
  ws['!margins'] = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Programacion');
  wb.Workbook = { Names: [{ Name: '_xlnm.Print_Titles', Sheet: 0, Ref: `Programacion!$${H + 1}:$${H + 1}` }] };
  let bytes = conImpresionHorizontal(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  const tam = logo ? await tamanoImagen(logo) : null;
  if (tam) { const alto = 48; bytes = conImagen(bytes, { dataUrl: logo, col: 0, fila: 0, dx: 4, dy: 3, alto, ancho: Math.min(150, Math.round(alto * tam.w / tam.h)) }); }
  descargarXlsx(bytes, `Programacion_instalaciones_${mes.toLowerCase()}_${g.anio}_${bt ? 'BT' : 'MT'}.xlsx`);
  showToast(`Programación: ${cuantos(filas.length, 'caso', 'casos')}${filas.length - conEquipo ? ` · ${filas.length - conEquipo} sin equipo` : ''}`);
}

// Lleva la fecha a Despachos con las mismas validaciones que la carga desde Excel
export function enviarFechaADespachos(clave, n) {
  const g = campana(clave);
  const casos = casosDeFecha(casosDe(clave), n);
  if (!casos.length) return showToast('No hay casos en la Fecha ' + n);
  // Se envía con todos los equipos asignados (confirmado)
  const faltan = casos.filter(c => !c.programa?.equipo).length;
  if (faltan) return showToast(`Faltan ${faltan} ${faltan === 1 ? 'equipo' : 'equipos'} por asignar en la Fecha ${n}`);
  state.cargaData = casos.map(c => {
    if (flujoBT(g.area)) {
      // Formato de despacho de BT: transformador (en las notas) y medidor en lugar del multiplicador
      const [caso, serie, lugar, idUsuario, direccion, notas, medidor, fechaInst, fechaRetiro, lat, lng, accesorios] = filaFecha(c, g.fechas?.[n], true);
      return validarFilaCarga({ serie, caso, lugar, fechaInst: dma(fechaInst), fechaRetiro: dma(fechaRetiro), notas, medidor, lat: String(lat), lng: String(lng), idUsuario, direccion, accesorios, multiplicador: '', corrientes: '', conexion: '' });
    }
    const [caso, serie, lugar, idUsuario, direccion, multiplicador, corrientes, conexion, fechaInst, fechaRetiro, lat, lng, accesorios] = filaFecha(c, g.fechas?.[n]);
    return validarFilaCarga({ serie, caso, lugar, fechaInst: dma(fechaInst), fechaRetiro: dma(fechaRetiro), notas: '', lat: String(lat), lng: String(lng), idUsuario, direccion, accesorios, multiplicador, corrientes, conexion });
  });
  state.cargaAreaOrigen = g.area;
  state.cargaView = 'preview';
  state.cargaSubView = 'subir';
  state.tab = 'carga'; state.view = 'lista'; state.campanaClave = null;
  render();
}

// ── IMPORTAR PROGRAMACIÓN (Excel con la fecha de instalación de cada caso) ──

export async function importarProgramacion(files) {
  if (!files?.length) return;
  try {
    procesarProgramacion(await leerArchivo(files[0]));
  } catch (err) {
    showToast('No se pudo leer el archivo: ' + err.message);
  }
}

// archivo: { nombre, hojas, orden } (separado para poder probarlo sin archivo)
export function procesarProgramacion(archivo) {
  let leido = null;
  for (const n of archivo.orden) { const r = leerProgramacion(archivo.hojas[n]); if (!r.error) { leido = r; break; } }
  if (!leido) return showToast('No se encontraron las columnas "Número SIGET" y "Fecha instalación"');
  state.importProgramacion = { nombre: archivo.nombre, ...planificarFechas(leido.filas, state.campanas) };
  render();
}
export function cerrarProgramacion() { state.importProgramacion = null; render(); }

export function guardarProgramacion() {
  const imp = state.importProgramacion;
  if (!imp?.planes.length) return;
  imp.planes.forEach(p => {
    const datos = {};
    p.dias.forEach((d, i) => { datos[`fechas/${i + 1}/instalacion`] = d; });
    p.asignaciones.forEach(a => {
      if (a.fecha) datos[`casos/${a.id}/programa/fecha`] = a.fecha;
      if (a.codigoNuevo) datos[`casos/${a.id}/codigo`] = a.codigoNuevo;
    });
    update(ref(db, 'campanas/' + p.clave), datos);
  });
  const total = imp.planes.reduce((n, p) => n + p.asignaciones.length, 0);
  showToast(`Programación guardada · ${cuantos(total, 'caso', 'casos')}`);
  state.importProgramacion = null;
  render();
}
