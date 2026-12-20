// Informe de reclamo en Word (js/domain/informe.js arma las secciones y js/docx.js escribe el archivo):
// - Borrador desde el análisis abierto (un punto).
// - Informe completo desde el expediente (pedido del equipo): todos los puntos medidos de la medición con su análisis
//   guardado (TXT y parámetros), la inspección y los datos del expediente.
import { borradorInforme } from '../domain/informe.js';
import { claveExpediente, medicionesExpediente } from '../domain/expedientes.js';
import { db, get, ref } from '../firebase.js';
import { descomprimir, paramsIniciales } from './analisis-reclamo.js';
import { configCartas } from './documentos.js';
import { tamanoImagen } from './multiplicadores.js';
import { NS_IMAGEN, NS_W, corridas, numerarImagenes, xml } from '../docx.js';
import { fotosXML } from '../docx-memo.js';
import { hoyLocal } from '../domain/trabajo.js';
import { descargarDocx, generarDocx } from '../docx.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { calculoReclamo, periodoParcial } from '../views/analisis-reclamo.js';
import { defInforme, partesGraficaWord } from '../graficas-word.js';

// Pie de la gráfica: el texto del recuadro sin la referencia a la hoja del Excel
const pieGrafica = texto => String(texto || '').replace(/\s*\((Excel|hoja)[^)]*\)\s*$/i, '').trim();

// Las gráficas del Excel van puestas como gráficas de Word (pedido del equipo); sin datos queda el recuadro.
// datos: uno por punto ({ d, t, arm, primario, usuario }); cada gráfica dice de qué punto es (g.punto)
function ponerGraficas(bloques, datos) {
  let puestas = 0;
  bloques.forEach((b, i) => {
    if (b.t !== 'grafica' || !b.g) return;
    const def = defInforme(b.g, datos[b.g.punto ?? 0] || datos[0]); if (!def) return;
    bloques[i] = { t: 'grafico', ...partesGraficaWord(def), cm: 16.5, altoCm: 9.5, pie: pieGrafica(b.texto) }; puestas++;
  });
  return puestas;
}

export function exportarBorradorInforme() {
  const a = state.analisisReclamo; if (!a) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const inst = state.records.find(x => x.id === a.id) || {};
  const exp = state.reclamos?.[inst.reclamo?.id || claveExpediente(inst.caso)] || {};
  const c = calculoReclamo(a);
  if (!c.d && !c.arm?.n) return showToast('Sube al menos un TXT');
  const parcial = a.parcial ? periodoParcial(c) || {} : null;
  const bloques = borradorInforme({ exp, inst, params: a.params, d: c.d, t: c.t, arm: c.arm, hoy: hoyLocal(), parcial, primario: c.cuentaPrimario ? c.primario : null });
  const puestas = ponerGraficas(bloques, [{ d: c.d, t: c.t, arm: c.arm, primario: c.primario, usuario: a.params.usuario || exp.nombre || '' }]);
  descargarDocx(generarDocx(bloques), `${exp.codigo || inst.caso || 'Reclamo'}${inst.reclamo?.punto ? '_' + inst.reclamo.punto : ''}_${parcial ? 'Informe_preliminar' : 'Borrador_informe'}.docx`);
  showToast(`Borrador descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}: completa lo marcado en amarillo`);
}

// Informe completo desde el expediente: la medición más reciente con puntos analizados (o la n pedida). Cada punto se
// recalcula con su TXT y sus parámetros guardados, sin abrir los análisis.
// bt: { inspeccion, cierre, fotos (bloques t 'fotos' con sus imágenes ya dibujadas) } para el informe no procedente BT
export async function exportarInformeExpediente(id, n = null, bt = null) {
  const exp0 = state.reclamos?.[id]; if (!exp0) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const exp = { ...exp0, id };
  const hoy = hoyLocal();
  const conAnalisis = inst => !!inst?.analisisReclamo?.archivos;
  const meds = medicionesExpediente(exp, state.records, hoy).filter(m => (n ? m.n === n : true) && [m.inst, ...m.puntos.map(x => x.inst)].some(conAnalisis));
  const m = meds[meds.length - 1];
  if (!m) return showToast('Todavía no hay mediciones analizadas en este reclamo: analiza y guarda al menos un punto');
  const lista = [
    ...(conAnalisis(m.inst) ? [{ inst: m.inst, nombre: m.inst.reclamo?.punto || exp.ct || m.codigo }] : []),
    ...m.puntos.filter(x => conAnalisis(x.inst)).map(x => ({ inst: x.inst, nombre: x.nombre })),
  ];
  showToast(`Armando el informe con ${lista.length} ${lista.length === 1 ? 'punto' : 'puntos'}…`);
  const puntos = [];
  for (const x of lista) {
    const g = x.inst.analisisReclamo;
    const a = { id: x.inst.id, params: { ...paramsIniciales(x.inst), ...(g.params || {}) }, tension: null, armonicos: null };
    try {
      const archivos = (await get(ref(db, 'archivosReclamo/' + x.inst.id))).val() || {};
      for (const tipo of ['tension', 'armonicos']) if (archivos[tipo]?.gz) a[tipo] = { nombre: archivos[tipo].nombre, texto: await descomprimir(archivos[tipo].gz) };
    } catch (err) { showToast(`No se pudieron leer los TXT de ${x.nombre}: ${err.message}`); }
    if (!a.tension && !a.armonicos) continue;
    const c = calculoReclamo(a);
    puntos.push({ inst: x.inst, nombre: x.nombre, params: a.params, d: c.d, t: c.t, arm: c.arm, primario: c.cuentaPrimario ? c.primario : null, calculo: c });
  }
  if (!puntos.length) return showToast('No se encontraron los TXT guardados de los puntos analizados');
  const bloques = borradorInforme({ exp, hoy, puntos, completo: true, bt });
  const varios = puntos.length > 1; const usuario = exp.nombre || '';
  const puestas = ponerGraficas(bloques, puntos.map(pt => ({ d: pt.d, t: pt.t, arm: pt.arm, primario: pt.calculo.primario, usuario: varios ? `${usuario} - ${pt.nombre}` : usuario })));
  descargarDocx(await docxInformeCompleto(bloques, exp), `${exp.codigo || m.codigo}_${bt ? 'Informe_no_procedente' : 'Informe_de_calidad'}.docx`);
  showToast(`Informe descargado: ${puntos.length} ${puntos.length === 1 ? 'punto' : 'puntos'}${puestas ? `, ${puestas} gráficas` : ''}. Completa lo marcado en amarillo`);
}

// ── Formato del informe completo (portada, encabezado y pie, como los informes del equipo) ──

// Imagen de la configuración (data URL) → bytes y tamaño
export async function imagenDeConfig(dataUrl) {
  if (!dataUrl) return null;
  const m = String(dataUrl).match(/^data:image\/(png|jpe?g);base64,(.+)$/); if (!m) return null;
  const bin = atob(m[2]); const png = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) png[i] = bin.charCodeAt(i);
  const tam = await tamanoImagen(dataUrl);
  return tam ? { png, ext: m[1] === 'png' ? 'png' : 'jpeg', ancho: tam.w, alto: tam.h } : null;
}

// Portada: foto (si se subió), logo, título, usuario, tipo de reclamo, referencia, NC y la tabla de elaboración
function bloquesPortada(pt, { foto, logo, elaborado, revisor }) {
  const B = [];
  if (foto) B.push({ t: 'imagen', ...foto, cm: 16.6, antes: 0, despues: 360 });
  if (logo) B.push({ t: 'imagen', ...logo, cm: 6.5, antes: foto ? 0 : 1200, despues: 480 });
  else B.push({ t: 'texto', texto: '', despues: foto ? 240 : 1600 });
  B.push({ t: 'texto', texto: 'INFORME DE CALIDAD DE PRODUCTO TÉCNICO Y SERVICIO', negrita: true, sz: 44, color: '1F3864', alineado: 'center', despues: 480 });
  B.push({ t: 'texto', texto: pt.usuario, negrita: true, sz: 32, color: '2E9BD6', alineado: 'center', despues: 60 });
  if (pt.tipo) B.push({ t: 'texto', texto: pt.tipo, italica: true, sz: 22, color: '595959', alineado: 'center', despues: 360 });
  B.push({ t: 'texto', texto: `Referencia de reclamo: ${pt.referencia || '[completar]'}`, negrita: true, sz: 26, color: '1F3864', alineado: 'center', despues: 60 });
  B.push({ t: 'texto', texto: `Número de contrato: NC ${pt.nc || '[completar]'}`, sz: 22, color: '595959', alineado: 'center', despues: 360 });
  B.push({ t: 'tabla', encabezado: null, estilo: 'ficha', anchos: [40, 60], filas: [['Elaborado por', elaborado || '[completar]'], ['Revisado por', revisor || '[completar]'], ['Fecha de emisión', pt.emision], ['Período de medición', pt.periodo]] });
  B.push({ t: 'salto' });
  return B;
}

// Encabezado: logo a la izquierda y "Informe CPT — NC … — RE…" a la derecha, con una línea abajo
function encabezadoXML(texto, logo) {
  const cx = Math.round(3.8 * 360000); const cy = logo ? Math.round(cx * (logo.alto / logo.ancho)) : 0;
  const img = logo ? `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="900" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="900" name="logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="${NS_W}" ${NS_IMAGEN}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="4" w:color="BFBFBF"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="9404"/></w:tabs><w:spacing w:after="0"/></w:pPr>${img}<w:r><w:tab/></w:r>${corridas(texto, { sz: 16, color: '8C8C8C' })}</w:p></w:hdr>`;
}
// Pie: "USUARIO — Calidad de Producto Técnico" y "Página X de Y"
function pieXML(texto) {
  const g = s => `<w:r><w:rPr><w:color w:val="8C8C8C"/><w:sz w:val="16"/></w:rPr>${s}</w:r>`;
  const campo = instr => g('<w:fldChar w:fldCharType="begin"/>') + g(`<w:instrText xml:space="preserve"> ${instr} </w:instrText>`) + g('<w:fldChar w:fldCharType="separate"/>') + g('<w:t>1</w:t>') + g('<w:fldChar w:fldCharType="end"/>');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="${NS_W}"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="BFBFBF"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="9404"/></w:tabs><w:spacing w:after="0"/></w:pPr>${g(`<w:t xml:space="preserve">${xml(texto)}</w:t>`)}${g('<w:tab/>')}${g('<w:t xml:space="preserve">Página </w:t>')}${campo('PAGE')}${g('<w:t xml:space="preserve"> de </w:t>')}${campo('NUMPAGES')}</w:p></w:ftr>`;
}

// El Word del informe completo con portada, índice, encabezado y pie
async function docxInformeCompleto(bloques, exp) {
  const cfg = configCartas();
  const [logo, foto] = await Promise.all([imagenDeConfig(cfg.logo), imagenDeConfig(cfg.portada)]);
  const i = bloques.findIndex(b => b.t === 'portada');
  if (i >= 0) bloques.splice(i, 1, ...bloquesPortada(bloques[i], { foto, logo, elaborado: state.sesionUsuario?.nombre || '', revisor: cfg.revisor }));
  const encabezado = encabezadoXML(`Informe CPT — NC ${exp.nc || '[completar]'} — ${exp.codigo || ''}`, logo);
  // Fotos del estudio (informe no procedente BT): con el mismo diseño que en el memo, al ancho del informe
  const fotos = bloques.filter(b => b.t === 'fotos').flatMap(b => b.secciones.flatMap(x => x.fotos.map(f => f.bloque).filter(Boolean)));
  const imagenes = numerarImagenes([...bloques, ...fotos]);
  bloques.forEach((b, i) => { if (b.t === 'fotos') bloques[i] = { t: 'xml', xml: fotosXML(b, { ancho: 9404, acento: '1F3864', gris: '595959', texto: '000000', sz: 20 }) }; });
  return generarDocx(bloques, { imagenes, documento: null, pie: pieXML(`${exp.nombre || ''} — Calidad de Producto Técnico`), encabezado, logoEncabezado: logo, ajustes: true, carta: true });
}
