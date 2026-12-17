// Word del memo CPT I de BT (Fase 5) a partir de modeloMemo (js/domain/memo-bt.js). Misma estructura que los memos
// del equipo (encabezado, apertura, resumen, recomendaciones con viñeta de verificación, adjuntos con la tabla de
// ejecución del TAP, fecha límite, firmas y anexos), con un diseño más limpio: una sola fuente, encabezado en tabla,
// firmas alineadas y pie con el código y el número de página.
import { NS_IMAGEN, NS_W, corridas, cuerpoBloques, generarDocx, numerarImagenes, parrafo, xml } from './docx.js';

// Opciones de diseño. El equipo eligió "Clásico sobrio" (negro, Arial, doble línea en el encabezado); las otras quedan por si se cambia. acento: color de títulos, líneas y viñetas
export const TEMAS_MEMO = {
  turquesa: { nombre: 'Turquesa', fuente: 'Calibri', acento: '0E7490', gris: '64748B', texto: '1F2937', encabezado: 'linea' },
  clasico: { nombre: 'Clásico sobrio', fuente: 'Arial', sz: 19, acento: '000000', gris: '404040', texto: '000000', encabezado: 'doble' },
  azul: { nombre: 'Azul con franja', fuente: 'Calibri', acento: '1F4E79', gris: '5B6B7F', texto: '1F2937', encabezado: 'caja' },
};
let T = TEMAS_MEMO.clasico;
const ANCHO = 9972; // carta con márgenes de 2 cm, en twips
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
  const firma = f => `<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="2" w:color="94A3B8"/></w:pBdr><w:spacing w:before="480" w:after="0"/><w:ind w:left="${sangria}" w:right="${sangria}"/><w:jc w:val="center"/></w:pPr>${r(f.nombre || '[completar]', { negrita: true })}</w:p>`
    + p(r(f.unidad, { color: T.gris, sz: 19 }), { alineado: 'center', despues: 40 });
  const [a, b, c, d] = m.firmantes;
  return tabla([w, ANCHO - w], [`<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(w, firma(a))}${celda(ANCHO - w, firma(b))}</w:tr>`, `<w:tr><w:trPr><w:cantSplit/></w:trPr>${celda(w, firma(c))}${celda(ANCHO - w, firma(d))}</w:tr>`]);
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
<w:document xmlns:w="${NS_W}" ${NS_IMAGEN}><w:body>${c}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="794" w:right="1134" w:bottom="851" w:left="1134" w:header="567" w:footer="454" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

// Pie: código del memo y del caso a la izquierda, número de página a la derecha
function pieXML(m) {
  const fld = instr => `<w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`;
  const t = s => `<w:r><w:rPr><w:color w:val="${T.gris}"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${xml(s)}</w:t></w:r>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="${NS_W}"><w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/></w:pBdr><w:tabs><w:tab w:val="right" w:pos="${ANCHO}"/></w:tabs><w:spacing w:after="0"/></w:pPr>${t(`${m.codigo} · ${m.codigoCaso}`)}<w:r><w:tab/></w:r>${t('Página ')}${fld('PAGE')}${t(' de ')}${fld('NUMPAGES')}</w:p></w:ftr>`;
}

const estilosMemo = () => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${T.fuente}" w:hAnsi="${T.fuente}" w:cs="${T.fuente}" w:eastAsia="${T.fuente}"/><w:color w:val="${T.texto}"/><w:sz w:val="${SZ}"/><w:lang w:val="es-SV"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Titulo1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="${T.acento}"/></w:pBdr><w:spacing w:after="200"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.acento}"/><w:spacing w:val="40"/><w:sz w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="${T.texto}"/><w:sz w:val="23"/></w:rPr></w:style>
</w:styles>`;

// Bytes del .docx del memo
export function generarDocxMemo(m, tema = 'clasico') {
  T = TEMAS_MEMO[tema] || TEMAS_MEMO.clasico; SZ = T.sz || 20;
  const imagenes = numerarImagenes(m.anexos || []);
  return generarDocx(null, { documento: documentoMemoXML(m), estilos: estilosMemo(), pie: pieXML(m), imagenes });
}
