// Word del memo CPT I de BT (Fase 5) a partir de modeloMemo (js/domain/memo-bt.js). Misma estructura que los memos
// del equipo (encabezado, apertura, resumen, recomendaciones con viñeta de verificación, adjuntos con la tabla de
// ejecución del TAP, fecha límite, firmas y anexos), con un diseño más limpio: una sola fuente, encabezado en tabla,
// firmas alineadas y pie con el código y el número de página.
import { NS_IMAGEN, NS_W, corridas, cuerpoBloques, generarDocx, numerarImagenes, parrafo, xml } from './docx.js';
import { FORMAS_FOTOS } from './domain/fotos-memo.js';

// Opciones de diseño. El equipo eligió "Clásico sobrio" (negro, Arial, doble línea en el encabezado); las otras quedan por si se cambia. acento: color de títulos, líneas y viñetas
export const TEMAS_MEMO = {
  // Versión A2 (elegida por el equipo con una maqueta; letra Century Gothic, pedida al verla en Word): azul marino con acento verde, encabezado con logo, datos en tabla,
  // recuadro de resumen, anexos en azul. Es la que se usa.
  innova: { nombre: 'INNOVA (A2)', fuente: 'Century Gothic', sz: 18, firmaAntes: 440, firmaJuntas: true, acento: '0B3A66', verde: '7CB342', gris: '6B7280', texto: '000000', encabezado: 'innova' },
  turquesa: { nombre: 'Turquesa', fuente: 'Calibri', acento: '0E7490', gris: '64748B', texto: '1F2937', encabezado: 'linea' },
  clasico: { nombre: 'Clásico sobrio', fuente: 'Arial', sz: 19, acento: '000000', gris: '404040', texto: '000000', encabezado: 'doble' },
  azul: { nombre: 'Azul con franja', fuente: 'Calibri', acento: '1F4E79', gris: '5B6B7F', texto: '1F2937', encabezado: 'caja' },
};
let T = TEMAS_MEMO.innova;
const ANCHO = 10800; // carta con márgenes estrechos (1.27 cm, pedido del equipo), en twips
let SZ = 20; // 10 pt (9.5 pt con Arial, que es más ancha)

const sinBordes = '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>';
const celda = (ancho, contenido, extra = '') => `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${extra}</w:tcPr>${contenido}</w:tc>`;
const tabla = (anchos, filas, { bordes = sinBordes, margen = 60 } = {}) => `<w:tbl><w:tblPr><w:tblW w:w="${anchos.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${bordes}<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="${margen}" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:bottom w:w="${margen}" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${anchos.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${filas.join('')}</w:tbl>`;
const r = (texto, o = {}) => corridas(texto, { sz: SZ, color: T.texto, ...o });
const p = (contenido, o = {}) => parrafo(contenido, { despues: 0, ...o });

// Encabezado según el tema: línea de color abajo (turquesa), doble línea (clásico) o recuadro con franja (azul)
function encabezado(m) {
  const izq = 6900; const der = ANCHO - izq;
  if (T.encabezado === 'caja') {
    const titulo = `<w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:spacing w:val="40"/><w:sz w:val="32"/></w:rPr><w:t>MEMORANDO</w:t></w:r></w:p>`;
    const caja = '<w:shd w:val="clear" w:color="auto" w:fill="EEF3F8"/>';
    const franja = `<w:tcBorders><w:left w:val="single" w:sz="36" w:color="${T.acento}"/></w:tcBorders>`;
    const fila = (etq, valor, derecha = '') => `<w:tr>${celda(izq, p(r(`${etq} `, { negrita: true, color: T.gris }) + r(valor, { negrita: true })), caja + franja)}${celda(der, p(derecha, { alineado: 'right' }), caja)}</w:tr>`;
    return titulo + tabla([izq, der], [
      fila('De:', 'UNIDAD DE CALIDAD INNOVA'), fila('Para:', 'UNIDAD DE CALIDAD DELSUR'),
      fila('Asunto:', m.asunto, r(m.codigoCaso, { negrita: true, color: T.acento })),
      fila('Fecha:', m.fecha, r('Código: ', { negrita: true, color: T.gris }) + r(m.codigo, { negrita: true })),
    ], { margen: 20 }) + p('', { despues: 80 });
  }
  const clasico = T.encabezado === 'doble';
  const titulo = clasico
    ? `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="160"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${T.texto}"/><w:spacing w:val="60"/><w:sz w:val="32"/></w:rPr><w:t>MEMORANDO</w:t></w:r></w:p>`
    : `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="100"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${T.gris}"/><w:spacing w:val="80"/><w:sz w:val="36"/></w:rPr><w:t>Memorando</w:t></w:r></w:p>`;
  const linea = clasico ? `<w:tcBorders><w:bottom w:val="double" w:sz="6" w:color="${T.texto}"/></w:tcBorders>` : `<w:tcBorders><w:bottom w:val="single" w:sz="12" w:color="${T.acento}"/></w:tcBorders>`;
  const fila = (etq, valor, derecha = '', ultima = false) => `<w:tr>${celda(izq, p(r(`${etq} `, { negrita: true, color: T.gris }) + r(valor, { negrita: true })), ultima ? linea : '')}${celda(der, p(derecha, { alineado: 'right' }), ultima ? linea : '')}</w:tr>`;
  return titulo + tabla([izq, der], [
    fila('De:', 'UNIDAD DE CALIDAD INNOVA'),
    fila('Para:', 'UNIDAD DE CALIDAD DELSUR'),
    fila('Asunto:', m.asunto, r(m.codigoCaso, { negrita: true, color: T.acento })),
    fila('Fecha:', m.fecha, r('Código: ', { negrita: true, color: T.gris }) + r(m.codigo, { negrita: true }), true),
  ], { margen: 25 }) + p('', { despues: 80 });
}

// Lista de adjuntos a la izquierda y la tabla de ejecución del TAP (en blanco, se llena en campo) a la derecha
function adjuntosYEjecucion(m) {
  const izq = 4700; const der = ANCHO - izq;
  const adj = p(r('Se adjuntan a este memorando los siguientes documentos:'), { despues: 80 })
    + m.adjuntos.map((a, i) => p(r(`${i + 1}.  ${a}`), { despues: 20, sangria: 360 })).join('');
  const b = 'single" w:sz="4" w:color="94A3B8';
  const bordes = `<w:tblBorders><w:top w:val="${b}"/><w:left w:val="${b}"/><w:bottom w:val="${b}"/><w:right w:val="${b}"/><w:insideH w:val="${b}"/><w:insideV w:val="${b}"/></w:tblBorders>`;
  const w4 = Math.floor((der - 120) / 4); const ws = [w4, w4, w4, der - 120 - 3 * w4];
  const t = (texto, o = {}) => p(corridas(texto, { sz: 15, color: T.texto, ...o }), { alineado: o.centro ? 'center' : null });
  const gris = '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>';
  const span = n => `<w:gridSpan w:val="${n}"/>`;
  const filas = [
    `<w:tr>${celda(ws[0] + ws[1] + ws[2], t('Ejecutado por:'), span(3))}${celda(ws[3], t('Hora:'))}</w:tr>`,
    `<w:tr>${celda(der - 120, t('Fecha de ejecución:'), span(4))}</w:tr>`,
    `<w:tr>${['Voltaje antes del cambio de TAP', 'Corriente antes del cambio de TAP', 'Voltaje después del cambio de TAP', 'Corriente después del cambio de TAP'].map((x, i) => celda(ws[i], t(x, { negrita: true, centro: true }), gris)).join('')}</w:tr>`,
    ...[['Va-n', 'Ia'], ['Vb-n', 'Ib'], ['Va-b', 'In']].map(([v, a]) => `<w:tr>${[v, a, v, a].map((x, i) => celda(ws[i], t(x))).join('')}</w:tr>`),
    `<w:tr>${celda(ws[0], t('Posición actual del TAP', { negrita: true, centro: true }), gris)}${celda(ws[1], t(''))}${celda(ws[2], t('Posición posterior del TAP', { negrita: true, centro: true }), gris)}${celda(ws[3], t(''))}</w:tr>`,
  ];
  const ejec = tabla(ws, filas, { bordes, margen: 20 });
  return tabla([izq, der], [`<w:tr>${celda(izq, adj)}${celda(der, ejec + p(''), '<w:tcMar><w:left w:w="120" w:type="dxa"/></w:tcMar>')}</w:tr>`]);
}

// Firmas: dos columnas (INNOVA a la izquierda, DELSUR a la derecha), con espacio para firmar y línea sobre el nombre
function firmas(m) {
  const w = Math.floor(ANCHO / 2); const linea = Math.floor(w * 0.72);
  const sangria = Math.round((w - linea) / 2);
  // Línea de firma: borde superior del nombre (espacio arriba para firmar)
  // Con firmaJuntas (diseño A2) la primera fila queda pegada a la segunda: las cuatro firmas nunca se parten entre páginas
  const junta = sig => (T.firmaJuntas && sig ? '<w:keepNext/>' : '');
  const firma = (f, sig) => `<w:p><w:pPr>${junta(sig)}<w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="94A3B8"/></w:pBdr><w:spacing w:before="${T.firmaAntes || 480}" w:after="0"/><w:ind w:left="${sangria}" w:right="${sangria}"/><w:jc w:val="center"/></w:pPr>${r(f.nombre || '[completar]', { negrita: true })}</w:p>`
    + `<w:p><w:pPr>${junta(sig)}<w:spacing w:before="0" w:after="${T.firmaJuntas ? 0 : 40}"/><w:jc w:val="center"/></w:pPr>${r(f.unidad, { color: T.gris, sz: T.firmaJuntas ? 16 : 19 })}</w:p>`;
  const [a, b, c, d] = m.firmantes;
  return tabla([w, ANCHO - w], [`<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(w, firma(a, true))}${celda(ANCHO - w, firma(b, true))}</w:tr>`, `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(w, firma(c))}${celda(ANCHO - w, firma(d))}</w:tr>`], { margen: 0 });
}

// ── Diseño A2 ──
// Apertura con los datos del usuario en negrita (m.resaltar: textos tal como aparecen)
function aperturaResaltada(m) {
  const marcas = (m.resaltar || []).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!marcas.length) return r(m.apertura);
  const er = new RegExp(`(${marcas.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return String(m.apertura).split(er).filter(x => x !== '').map(x => r(x, { negrita: marcas.includes(x) })).join('');
}
const borde = (lado, color, sz = 4) => `<w:${lado} w:val="single" w:sz="${sz}" w:space="0" w:color="${color}"/>`;
const fondo = color => `<w:shd w:val="clear" w:color="auto" w:fill="${color}"/>`;

// Encabezado de la primera página: logo a la izquierda, MEMORANDO y el código a la derecha, barra azul con un tramo verde
function encabezadoA2(m, logo) {
  const izq = 4200; const der = ANCHO - izq;
  const logoXML = logo ? cuerpoBloques([{ ...logo, cm: 2.8, antes: 0, despues: 0, alineado: 'left' }]) : p(''); // pequeño para que las firmas quepan en la primera página
  const titulo = `<w:p><w:pPr><w:jc w:val="right"/><w:spacing w:after="0"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:spacing w:val="100"/><w:sz w:val="40"/></w:rPr><w:t>MEMORANDO</w:t></w:r></w:p>`
    + p(r(m.codigo, { negrita: true, color: T.acento, sz: 22 }), { alineado: 'right' });
  const cab = tabla([izq, der], [`<w:tr>${celda(izq, logoXML, '<w:vAlign w:val="center"/>')}${celda(der, titulo, '<w:vAlign w:val="bottom"/>')}</w:tr>`], { margen: 0 });
  const v = Math.round(ANCHO * 0.28);
  const barra = tabla([v, ANCHO - v], [`<w:tr><w:trPr><w:trHeight w:val="60" w:hRule="exact"/></w:trPr>${celda(v, p(''), `<w:tcBorders>${borde('top', T.verde, 24)}</w:tcBorders>`)}${celda(ANCHO - v, p(''), `<w:tcBorders>${borde('top', T.acento, 24)}</w:tcBorders>`)}</w:tr>`], { margen: 0 });
  return cab + p('', { despues: 30 }) + barra + p('', { despues: 40 });
}

// De, Para, Fecha, Caso y Asunto en tabla (etiquetas grises en mayúsculas)
function datosA2(m, { de = 'UNIDAD DE CALIDAD INNOVA', para = 'UNIDAD DE CALIDAD DELSUR', etiqueta = 'CASO', w = [1300, 3900, 1100, ANCHO - 6300] } = {}) {
  const etq = t => p(r(t, { negrita: true, color: T.gris, sz: 16 }));
  const val = (t, o = {}) => p(r(t, o));
  return tabla(w, [
    `<w:tr>${celda(w[0], etq('DE'))}${celda(w[1], val(de))}${celda(w[2], etq('FECHA'))}${celda(w[3], val(m.fecha))}</w:tr>`,
    `<w:tr>${celda(w[0], etq('PARA'))}${celda(w[1], val(para))}${celda(w[2], etq(etiqueta))}${celda(w[3], val(m.codigoCaso, { negrita: true }))}</w:tr>`,
    `<w:tr>${celda(w[0], etq('ASUNTO'))}${celda(ANCHO - w[0], val(m.asunto, { negrita: true }), '<w:gridSpan w:val="3"/>')}</w:tr>`,
  ], { margen: 30 }) + p('', { despues: 60 });
}

// Recuadro "Resumen": fondo gris azulado con barra azul a la izquierda y, abajo, el estado de cada punto medido
function resumenA2(m) {
  const caja = (contenido, o = {}) => `<w:p><w:pPr><w:pBdr>${borde('left', T.acento, 24).replace('w:space="0"', 'w:space="8"')}</w:pBdr>${fondo('F5F8FB')}<w:spacing w:before="${o.antes || 0}" w:after="${o.despues ?? 40}"/><w:ind w:left="200" w:right="80"/><w:jc w:val="${o.jc || 'both'}"/></w:pPr>${contenido}</w:p>`;
  let c = caja(r('Resumen', { negrita: true, color: T.acento, sz: 22 }), { antes: 80, despues: 30, jc: 'left' });
  m.resumen.forEach(x => { c += caja(r(x), { despues: 30 }); });
  if (m.estados?.length) {
    c += caja(m.estados.map((e, i) => (i ? r('     ') : '') + corridas(` ${e.texto} `, { sz: 15, negrita: true, sinRevisar: true, color: T.texto, fondo: e.ft ? 'FDE2E1' : 'E3F2E1' })).join(''), { antes: 30, despues: 80, jc: 'left' });
  }
  return c;
}

// Adjuntos a la izquierda y tabla de ejecución del TAP (para llenar en campo) a la derecha
function adjuntosA2(m) {
  const izq = 4500; const der = ANCHO - izq;
  const adj = p(r('Se adjuntan a este memorando:', { negrita: true, color: T.acento }), { despues: 60 })
    + m.adjuntos.map((a, i) => p(r(`${i + 1}.  `, { negrita: true, color: T.acento }) + r(String(a).replace(/\.$/, '')), { despues: 20, sangria: 200 })).join('');
  const b = 'single" w:sz="4" w:color="9CB3D9';
  const bordes = `<w:tblBorders><w:top w:val="${b}"/><w:left w:val="${b}"/><w:bottom w:val="${b}"/><w:right w:val="${b}"/><w:insideH w:val="${b}"/><w:insideV w:val="${b}"/></w:tblBorders>`;
  const an = der - 160; const w4 = Math.floor(an / 4); const ws = [w4, w4, w4, an - 3 * w4];
  const t = (texto, o = {}) => p(corridas(texto, { sz: 15, sinRevisar: true, color: o.blanco ? 'FFFFFF' : o.azul ? T.acento : T.texto, negrita: !!(o.negrita || o.azul || o.blanco) }), { alineado: o.centro ? 'center' : null });
  const span = n => `<w:gridSpan w:val="${n}"/>`;
  const claro = fondo('EEF3F8'); const oscuro = fondo(T.acento);
  const filas = [
    `<w:tr>${celda(ws[0] + ws[1], t('Ejecutado por:', { azul: true }), span(2) + claro)}${celda(ws[2] + ws[3], t('Hora:', { azul: true }), span(2) + claro)}</w:tr>`,
    `<w:tr>${celda(an, t('Fecha de ejecución:', { azul: true }), span(4) + claro)}</w:tr>`,
    `<w:tr>${celda(ws[0] + ws[1], t('Antes del cambio de TAP', { blanco: true, centro: true }), span(2) + oscuro)}${celda(ws[2] + ws[3], t('Después del cambio de TAP', { blanco: true, centro: true }), span(2) + oscuro)}</w:tr>`,
    ...[['Va-n', 'Ia'], ['Vb-n', 'Ib'], ['Va-b', 'In']].map(([v, a]) => `<w:tr>${[v, a, v, a].map((x, i) => celda(ws[i], t(x))).join('')}</w:tr>`),
    `<w:tr>${celda(ws[0] + ws[1], t('Posición actual del TAP:'), span(2))}${celda(ws[2] + ws[3], t('Posición posterior:'), span(2))}</w:tr>`,
  ];
  const ejec = tabla(ws, filas, { bordes, margen: 15 });
  return tabla([izq, der], [`<w:tr>${celda(izq, adj)}${celda(der, ejec + '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="40" w:lineRule="exact"/></w:pPr></w:p>', '<w:tcMar><w:left w:w="160" w:type="dxa"/></w:tcMar>')}</w:tr>`], { margen: 0 });
}

// Fecha límite resaltada (fondo amarillo claro y barra naranja)
const limiteA2 = m => `<w:p><w:pPr><w:pBdr>${borde('left', 'F9A825', 24).replace('w:space="0"', 'w:space="8"')}</w:pBdr>${fondo('FFF8E1')}<w:spacing w:before="140" w:after="100"/><w:ind w:left="200" w:right="80"/><w:jc w:val="both"/></w:pPr>${r('Dichos trabajos deberán ser ejecutados a más tardar con fecha ')}<w:r><w:rPr><w:b/><w:u w:val="single"/><w:color w:val="${T.texto}"/><w:sz w:val="${SZ}"/></w:rPr><w:t>${xml(m.fechaLimiteTexto)}</w:t></w:r>${r(' para poder programar una remedición, comprobar a SIGET que el caso ha sido resuelto y evitar una penalización.')}</w:p>`;

// Encabezado de las páginas siguientes: logo pequeño y "CPT I-… · caso" con la línea azul
const rotulo = m => [m.codigo, m.codigoCaso].filter(Boolean).join(' · ');
function encabezadoPaginasXML(m, logo, ancho = ANCHO) {
  const cx = Math.round(2.6 * 360000); const cy = logo ? Math.round(cx * (logo.alto / logo.ancho)) : 0;
  const img = logo ? `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="900" name="Logo"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="900" name="logo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="${NS_W}" ${NS_IMAGEN}><w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="18" w:space="4" w:color="${T.acento}"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${ancho}"/></w:tabs><w:spacing w:after="0"/></w:pPr>${img}<w:r><w:tab/></w:r><w:r><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${xml(rotulo(m))}</w:t></w:r></w:p></w:hdr>`;
}

// Tabla BDI con las columnas de los memos: retiro (R), removido que se instala (IR) y material nuevo (I)
function bdiXML(b, ancho = ANCHO) {
  const pesos = [4, 30, 11, 12, 7, 12, 7, 12, 7]; const w = pesos.map(x => Math.floor((ancho * x) / 102)); w[1] += ancho - w.reduce((a, x) => a + x, 0);
  const t = (texto, o = {}) => p(corridas(String(texto ?? ''), { sz: 15, sinRevisar: true, color: o.enc ? 'FFFFFF' : T.texto, negrita: !!o.enc }), { alineado: o.izq ? null : 'center' });
  const enc = fondo(T.acento) + '<w:vAlign w:val="center"/>'; const medio = '<w:vAlign w:val="center"/>'; const linea = 'single" w:sz="4" w:color="9CB3D9';
  const bordes = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(l => `<w:${l} w:val="${linea}"/>`).join('')}</w:tblBorders>`;
  const alta = (i, texto) => celda(w[i], t(texto, { enc: true }), '<w:vMerge w:val="restart"/>' + enc); const sigue = i => celda(w[i], p(''), '<w:vMerge/>' + enc); const cab = '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>';
  const filas = [
    `<w:tr>${cab}${alta(0, 'N°')}${alta(1, 'Nomenclatura')}${alta(2, 'Placas')}${[[3, 'Remoción de instalación original (R)'], [5, 'Instalación de material removido (IR)'], [7, 'Instalación de material nuevo (I)']].map(([i, x]) => celda(w[i] + w[i + 1], t(x, { enc: true }), '<w:gridSpan w:val="2"/>' + enc)).join('')}</w:tr>`,
    `<w:tr>${cab}${[0, 1, 2].map(sigue).join('')}${[3, 5, 7].map(i => celda(w[i], t('Punto de ubicación', { enc: true }), enc) + celda(w[i + 1], t('Cant. / m', { enc: true }), enc)).join('')}</w:tr>`,
    ...b.filas.map((f, k) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${[k + 1, f.nom, f.placa, f.r.pts, f.r.n, f.ir.pts, f.ir.n, f.i.pts, f.i.n].map((x, i) => celda(w[i], t(x, { izq: i === 1 }), (k % 2 ? fondo('EEF3F8') : '') + medio)).join('')}</w:tr>`),
  ];
  return tabla(w, filas, { bordes, margen: 25 }) + p('', { despues: 120 });
}

// Fotografías (opción B, ficha por punto): por sección el título con su dato a la derecha, el resumen, fichas de una foto
// grande y dos chicas con su pie, y la leyenda de los números marcados sobre las fotos
// o: { ancho (twips), acento, gris, texto, sz } para usarlo en otro documento (el informe no procedente BT, pedido del
// equipo: las fotos del estudio con el mismo diseño); los tamaños de las fotos se escalan con el ancho
export function fotosXML(b, o = {}) {
  const ANCHO_F = o.ancho || ANCHO; const escala = ANCHO_F / ANCHO;
  const C = { acento: o.acento || T.acento, gris: o.gris || T.gris, texto: o.texto || T.texto };
  const r = (texto, op = {}) => corridas(texto, { sz: o.sz || SZ, color: C.texto, ...op });
  // Anchos para que la grande mida casi lo mismo que las dos chicas apiladas con sus pies
  const izq = Math.round(ANCHO_F * 0.662); const der = ANCHO_F - izq;
  // Centradas en su espacio, con el pie centrado debajo (pedido del equipo)
  const img = (f, cmMax, altoMax) => {
    if (!f.bloque) return p(r(`[insertar foto ${f.numero}]`, { italica: true, color: C.gris, sz: 16 }), { alineado: 'center' });
    const cm = Math.min(cmMax, altoMax * (f.bloque.ancho / f.bloque.alto));
    return cuerpoBloques([{ ...f.bloque, cm, antes: 0, despues: 0, alineado: 'center' }]);
  };
  // Los anexos (ubicación, referencia, plano) no llevan "Foto N.": solo su pie si tiene
  const pie = f => (f.numero ? p(r(`Foto ${f.numero}. `, { negrita: true, color: C.acento, sz: 16 }) + r(f.pie || '', { sz: 16 }), { despues: 100, alineado: 'center' })
    : p(r(f.pie || '', { sz: 16 }), { despues: f.pie ? 100 : 60, alineado: 'center' }));
  let x = '';
  for (const s of b.secciones) {
    x += `<w:p><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="D6E0EA"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${ANCHO_F}"/></w:tabs><w:spacing w:before="200" w:after="100"/></w:pPr>${r(s.titulo || '[completar]', { negrita: true, color: C.acento, sz: 22 })}${s.dato ? `<w:r><w:tab/></w:r>${r(s.dato, { color: C.gris, sz: 16 })}` : ''}</w:p>`;
    if (s.resumen) x += `<w:p><w:pPr><w:keepNext/><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${C.acento}"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F5F8FB"/><w:spacing w:before="0" w:after="100"/><w:ind w:left="200" w:right="80"/></w:pPr>${r(s.resumen)}</w:p>`;
    // Cuadrícula (una, dos, cuatro o tres por fila): la que sobra al final queda del mismo tamaño, a la izquierda
    const forma = FORMAS_FOTOS[s.forma];
    (s.filas || []).forEach((fila, k) => {
      const w = Math.floor(ANCHO_F / forma.cols); const anchos = Array(forma.cols).fill(w);
      const sep = i => (i ? '<w:tcMar><w:left w:w="140" w:type="dxa"/></w:tcMar>' : '');
      const celdas = anchos.map((cw, i) => celda(cw, fila[i] ? img(fila[i], forma.cm * escala, forma.alto) + pie(fila[i]) : p(''), `${sep(i)}<w:vAlign w:val="top"/>`)).join('');
      x += tabla(anchos, [`<w:tr><w:trPr><w:cantSplit/></w:trPr>${celdas}</w:tr>`], { margen: 0 });
      if (k < s.filas.length - 1) x += p('', { despues: 40 });
    });
    s.fichas.forEach((fi, k) => {
      const ultima = k === s.fichas.length - 1;
      const filaPr = '<w:trPr><w:cantSplit/></w:trPr>';
      const derecha = fi.chicas.map(f => img(f, 6.0 * escala, 4.3) + pie(f)).join('') || p('');
      x += tabla([izq, der], [`<w:tr>${filaPr}${celda(izq, img(fi.grande, 12.4 * escala, 9.6) + pie(fi.grande), '<w:vAlign w:val="top"/>')}${celda(der, derecha, '<w:tcMar><w:left w:w="160" w:type="dxa"/></w:tcMar><w:vAlign w:val="top"/>')}</w:tr>`], { margen: 0 });
      if (!ultima) x += p('', { despues: 60 });
    });
    if (s.leyendaLista.length) {
      x += `<w:p><w:pPr><w:spacing w:before="40" w:after="160"/></w:pPr>${s.leyendaLista.map((l, i) => `${i ? r('      ') : ''}${corridas(` ${l.n} `, { negrita: true, sz: 16, color: 'FFFFFF', fondo: C.acento, sinRevisar: true })}${r(` ${l.texto}`, { sz: 17 })}`).join('')}</w:p>`;
    } else x += p('', { despues: 120 });
  }
  return x;
}

function documentoA2(m, logo) {
  let c = encabezadoA2(m, logo) + datosA2(m);
  c += p(aperturaResaltada(m), { alineado: 'both', despues: 100 });
  const vineta = x => `<w:p><w:pPr><w:spacing w:after="40"/><w:ind w:left="400" w:hanging="300"/><w:jc w:val="both"/></w:pPr>${corridas('✓\t', { sz: SZ, color: T.verde, negrita: true })}${r(x, { negrita: true })}</w:p>`;
  if (m.tipo === 'cierre') {
    m.resumen.forEach((x, i) => { c += p((i === 0 ? r('Resumen: ', { negrita: true, color: T.acento }) : '') + r(x), { alineado: 'both', despues: 60 }); });
    m.trabajosTexto.forEach((x, i) => { c += p(r(x), { alineado: 'both', despues: 60, antes: i ? 0 : 80 }); });
    const partes = String(m.fraseCierre).split(/(DENTRO DE TOLERANCIA|FUERA DE TOLERANCIA)/);
    c += p(partes.map((x, i) => r(x, { negrita: i % 2 === 1 })).join(''), { alineado: 'both', antes: 80, despues: 80 });
    c += p(r('Trabajos de mejora:', { negrita: true, color: T.acento }), { antes: 80, despues: 80 });
    m.recomendaciones.forEach(x => { c += vineta(x); });
    c += p('', { despues: 60 }) + p(r('Se adjuntan a este memorando:', { negrita: true, color: T.acento }), { despues: 60 })
      + m.adjuntos.map((a, i) => p(r(`${i + 1}.  `, { negrita: true, color: T.acento }) + r(String(a).replace(/\.$/, '')), { despues: 20, sangria: 200 })).join('') + p('', { despues: 160 });
  } else {
    c += resumenA2(m);
    c += p(r('Para solventar los problemas por variaciones de voltaje presentados en el usuario se sugiere:'), { antes: 100, despues: 60 });
    m.recomendaciones.forEach(x => { c += vineta(x); });
    c += p('', { despues: 40 }) + adjuntosA2(m) + limiteA2(m);
  }
  c += `<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0"/></w:pPr>${r('Atentamente,')}</w:p>` + firmas(m);
  // Anexos con los colores del diseño: tablas con encabezado azul marino
  // La hoja del plano va acostada: cada cambio de orientación cierra la sección anterior (la primera es la de la portada)
  let secciones = 0; let acostada = false;
  const seccion = h => `<w:sectPr>${h ? '<w:headerReference w:type="default" r:id="rId5"/><w:footerReference w:type="default" r:id="rId6"/>' : '<w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId2"/><w:footerReference w:type="first" r:id="rId2"/>'}<w:pgSz ${h ? 'w:w="15840" w:h="12240" w:orient="landscape"' : 'w:w="12240" w:h="15840"'}/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="454" w:footer="454" w:gutter="0"/>${secciones++ ? '' : '<w:titlePg/>'}</w:sectPr>`;
  const cambio = h => { if (h === acostada) return ''; const x = seccion(acostada); acostada = h; return `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${x}</w:pPr></w:p>`; };
  const anexos = m.anexos.map(b => (b.t === 'seccion' ? cambio(b.horizontal) : b.t === 'bdi' ? bdiXML(b, acostada ? 14400 : ANCHO) : b.t === 'fotos' ? fotosXML(b) : b.t === 'formula' ? parrafo(corridas(b.texto, { negrita: true, sz: T.sz }), { alineado: 'center', antes: 40, despues: 100 })
    // Las gráficas no se amarran a lo que sigue: en cadena (gráfica, gráfica, tabla, título) saltaban de página juntas y
    // dejaban media hoja vacía (pedido del equipo)
    : b.t === 'grafico' ? cuerpoBloques([b]).replace('<w:keepNext/>', '') : cuerpoBloques([b.t === 'grafica' ? { ...b, t: 'marco' } : b]))).join('').replace(/w:fill="4472C4"/g, `w:fill="${T.acento}"`).replace(/w:fill="D9E2F3"/g, 'w:fill="EEF3F8"');
  c += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + anexos;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS_W}" ${NS_IMAGEN}><w:body>${c}${seccion(acostada)}</w:body></w:document>`;
}

export function documentoMemoXML(m) {
  let c = encabezado(m);
  c += p(r(m.apertura), { alineado: 'both', despues: 120 });
  m.resumen.forEach((x, i) => { c += p((i === 0 ? r('Resumen: ', { negrita: true, color: T.acento }) : '') + r(x), { alineado: 'both', despues: 60 }); });
  const vineta = x => `<w:p><w:pPr><w:spacing w:after="40"/><w:ind w:left="400" w:hanging="300"/><w:jc w:val="both"/></w:pPr>${corridas('✓\t', { sz: SZ, color: T.acento, negrita: true })}${r(x, { negrita: true })}</w:p>`;
  if (m.tipo === 'cierre') {
    // Memo de cierre: trabajos ejecutados, frase de cierre (el resultado en negrita), trabajos de mejora y adjuntos
    m.trabajosTexto.forEach((x, i) => { c += p(r(x), { alineado: 'both', despues: 60, antes: i ? 0 : 80 }); });
    const partes = String(m.fraseCierre).split(/(DENTRO DE TOLERANCIA|FUERA DE TOLERANCIA)/);
    c += p(partes.map((x, i) => r(x, { negrita: i % 2 === 1 })).join(''), { alineado: 'both', antes: 80, despues: 80 });
    c += p(r('Trabajos de mejora:', { negrita: true }), { antes: 80, despues: 80 });
    m.recomendaciones.forEach(x => { c += vineta(x); });
    c += p('', { despues: 60 }) + p(r('Se adjuntan a este memorando los siguientes documentos:'), { despues: 80 })
      + m.adjuntos.map((a, i) => p(r(`${i + 1}.  ${a}`), { despues: 20, sangria: 360 })).join('') + p('', { despues: 160 });
  } else {
    c += p(r('Para solventar los problemas por variaciones de voltaje presentados en el usuario se sugiere:'), { antes: 80, despues: 80 });
    m.recomendaciones.forEach(x => { c += vineta(x); });
    c += p('', { despues: 60 }) + adjuntosYEjecucion(m);
    c += `<w:p><w:pPr><w:spacing w:before="120" w:after="120"/><w:jc w:val="both"/></w:pPr>${r('Dichos trabajos deberán ser ejecutados a más tardar con fecha ')}<w:r><w:rPr><w:b/><w:u w:val="single"/><w:color w:val="${T.texto}"/><w:sz w:val="${SZ}"/></w:rPr><w:t>${xml(m.fechaLimiteTexto)}</w:t></w:r>${r(' para poder programar una remedición, comprobar a SIGET que el caso ha sido resuelto y evitar una penalización.')}</w:p>`;
  }
  c += p(r('Atentamente.'), { despues: 0, antes: 0 }) + firmas(m);
  // Las gráficas que la app pudo armar llegan como 'grafico' (gráfica de Word); las demás quedan como recuadro para pegar
  c += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' + cuerpoBloques(m.anexos.map(b => (b.t === 'grafica' ? { ...b, t: 'marco' } : b)));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS_W}" ${NS_IMAGEN}><w:body>${c}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

// Pie: código del memo y del caso a la izquierda, número de página a la derecha
function pieXML(m, ancho = ANCHO) {
  const fld = instr => `<w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const t = s => `<w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${xml(s)}</w:t></w:r>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="${NS_W}"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${ancho}"/></w:tabs><w:spacing w:after="0"/></w:pPr>${t(rotulo(m))}<w:r><w:tab/></w:r>${t('Página ')}${fld('PAGE')}${t(' de ')}${fld('NUMPAGES')}</w:p></w:ftr>`;
}

const estilosA2 = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${T.fuente}" w:hAnsi="${T.fuente}" w:cs="${T.fuente}" w:eastAsia="${T.fuente}"/><w:color w:val="${T.texto}"/><w:sz w:val="${SZ}"/><w:lang w:val="es-SV"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="270" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Titulo1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:left w:val="single" w:sz="36" w:space="8" w:color="${T.verde}"/></w:pBdr><w:spacing w:after="160"/><w:ind w:left="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:spacing w:val="20"/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="2" w:color="D6E0EA"/></w:pBdr><w:spacing w:before="240" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:sz w:val="23"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pBdr><w:left w:val="single" w:sz="18" w:space="5" w:color="${T.verde}"/></w:pBdr><w:spacing w:before="160" w:after="60"/><w:ind w:left="100"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`;

const estilosMemo = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${T.fuente}" w:hAnsi="${T.fuente}" w:cs="${T.fuente}" w:eastAsia="${T.fuente}"/><w:color w:val="${T.texto}"/><w:sz w:val="${SZ}"/><w:lang w:val="es-SV"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Titulo1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${T.acento}"/></w:pBdr><w:spacing w:after="200"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:spacing w:val="40"/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.texto}"/><w:sz w:val="23"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.texto}"/><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`;

// Bytes del .docx del memo
// logo: { png, ext, ancho, alto } (el de la configuración de las cartas e informes); va en la primera página y, pequeño,
// en el encabezado de las demás
export function generarDocxMemo(m, tema = 'innova', { logo = null } = {}) {
  T = TEMAS_MEMO[tema] || TEMAS_MEMO.innova; SZ = T.sz || 20;
  if (T.encabezado === 'innova') {
    const logoBloque = logo ? { t: 'imagen', ...logo } : null;
    const fotos = (m.anexos || []).filter(b => b.t === 'fotos').flatMap(b => b.secciones.flatMap(x => x.fotos.map(f => f.bloque).filter(Boolean)));
    const imagenes = numerarImagenes([...(logoBloque ? [logoBloque] : []), ...(m.anexos || []), ...fotos]);
    return generarDocx(null, { documento: documentoA2(m, logoBloque), estilos: estilosA2(), pie: pieXML(m), imagenes, encabezado: encabezadoPaginasXML(m, logo), logoEncabezado: logo, horizontal: (m.anexos || []).some(b => b.t === 'seccion') ? { encabezado: encabezadoPaginasXML(m, logo, 14400), pie: pieXML(m, 14400) } : null });
  }
  const imagenes = numerarImagenes(m.anexos || []);
  return generarDocx(null, { documento: documentoMemoXML(m), estilos: estilosMemo(), pie: pieXML(m), imagenes });
}

// ── Solicitud de un alimentador (js/domain/solicitud-alim.js) ── Mismo encabezado que los memos; el texto, la tabla de
// transformadores con casos, lo que se solicita y dos firmas
function tablaSolicitud(filas) {
  const w = [3000, 1900, 2900, ANCHO - 7800]; const linea = 'single" w:sz="4" w:color="9CB3D9';
  const bordes = `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(l => `<w:${l} w:val="${linea}"/>`).join('')}</w:tblBorders>`;
  const t = (texto, o = {}) => p(corridas(texto, { sz: 17, color: o.enc ? 'FFFFFF' : T.texto, negrita: !!(o.enc || o.negrita) })); const medio = '<w:vAlign w:val="center"/>';
  return tabla(w, [
    `<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>${['Transformador', 'Casos', 'Qué se hizo', 'Qué falta'].map((x, i) => celda(w[i], t(x, { enc: true }), fondo(T.acento) + medio)).join('')}</w:tr>`,
    ...filas.map((f, k) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${f.map((x, i) => celda(w[i], t(x, { negrita: !i }), (k % 2 ? fondo('EEF3F8') : '') + medio)).join('')}</w:tr>`),
  ], { bordes, margen: 45 });
}
function firmasDos([a, b]) {
  const w = Math.floor(ANCHO / 2); const s = Math.round(w * 0.14);
  const uno = f => `<w:p><w:pPr><w:keepNext/><w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="94A3B8"/></w:pBdr><w:spacing w:before="900" w:after="0"/><w:ind w:left="${s}" w:right="${s}"/><w:jc w:val="center"/></w:pPr>${r(f.nombre || ' ', { negrita: true })}</w:p>` + p(r(f.unidad, { color: T.gris, sz: 16 }), { alineado: 'center' });
  return tabla([w, ANCHO - w], [`<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(w, uno(a))}${celda(ANCHO - w, uno(b))}</w:tr>`], { margen: 0 });
}
export function generarDocxSolicitud(m, { logo = null } = {}) {
  T = TEMAS_MEMO.innova; SZ = T.sz; const datos = { ...m, codigoCaso: m.alimentador }; const logoBloque = logo ? { t: 'imagen', ...logo } : null; const imagenes = numerarImagenes(logoBloque ? [logoBloque] : []);
  const titulo = t => `<w:p><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/></w:pPr>${r(t, { negrita: true, color: T.acento, sz: 20 })}</w:p>`;
  let c = encabezadoA2(datos, logoBloque) + datosA2(datos, { de: m.de || '[completar]', para: m.para || '[completar]', etiqueta: 'ALIMENTADOR', w: [1300, 3600, 1600, ANCHO - 6500] });
  m.parrafos.forEach(x => { c += p(r(x), { alineado: 'both', despues: 90 }); });
  if (m.tabla.length) c += titulo('Transformadores con casos') + tablaSolicitud(m.tabla);
  if (m.solicita.length) c += titulo('Se solicita') + m.solicita.map((x, i) => `<w:p><w:pPr><w:spacing w:after="50"/><w:ind w:left="380" w:hanging="380"/><w:jc w:val="both"/></w:pPr>${r(`${i + 1}.`, { negrita: true, color: T.acento })}<w:r><w:tab/></w:r>${r(x)}</w:p>`).join('');
  c += `<w:p><w:pPr><w:keepNext/><w:spacing w:before="260" w:after="0"/></w:pPr>${r('Atentamente,')}</w:p>` + firmasDos(m.firmas);
  const documento = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS_W}" ${NS_IMAGEN}><w:body>${c}<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p><w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId2"/><w:footerReference w:type="first" r:id="rId2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="454" w:footer="454" w:gutter="0"/><w:titlePg/></w:sectPr></w:body></w:document>`;
  const pie = m.codigo ? datos : { codigoCaso: `Alimentador ${m.alimentador}` };
  return generarDocx(null, { documento, estilos: estilosA2(), pie: pieXML(pie), imagenes, encabezado: encabezadoPaginasXML(pie, logo), logoEncabezado: logo });
}
