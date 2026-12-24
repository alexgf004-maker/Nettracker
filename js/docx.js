// Word (.docx) a partir de los bloques del borrador de informe (js/domain/informe.js), sin librerías extra:
// se escribe el WordprocessingML a mano y se empaqueta con XLSX.CFB (viene con xlsx-js-style), igual que
// las gráficas del Excel. Century Gothic, encabezados de tabla azules y veredictos en verde o rojo.
const FUENTE = 'Century Gothic';
const AZUL = '4472C4';
export const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
let ANCHO_TEXTO = 9638; // A4 con márgenes de 2 cm, en twips (carta con 2.5 cm: 9404)

export const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Texto con [completar] resaltado en amarillo para encontrarlo rápido
// sinRevisar: Word no marca la ortografía (etiquetas técnicas como FebNoPer, Ia, Va-n)
export function corridas(texto, { negrita = false, color = null, sz = 20, italica = false, fondo = null, sinRevisar = false } = {}) {
  return String(texto ?? '').split(/(\[completar\])/).filter(Boolean).map(parte => {
    const marca = parte === '[completar]';
    const rpr = `<w:rPr>${negrita ? '<w:b/>' : ''}${italica ? '<w:i/>' : ''}${sinRevisar ? '<w:noProof/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}<w:sz w:val="${sz}"/>${marca ? '<w:highlight w:val="yellow"/>' : ''}${fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ''}</w:rPr>`;
    return `<w:r>${rpr}<w:t xml:space="preserve">${xml(parte)}</w:t></w:r>`;
  }).join('');
}
export const parrafo = (contenido, { estilo = null, alineado = null, antes = 0, despues = 120, sangria = null } = {}) =>
  `<w:p><w:pPr>${estilo ? `<w:pStyle w:val="${estilo}"/>` : ''}<w:spacing w:before="${antes}" w:after="${despues}"/>${sangria ? `<w:ind w:left="${sangria}" w:hanging="240"/>` : ''}${alineado ? `<w:jc w:val="${alineado}"/>` : ''}</w:pPr>${contenido}</w:p>`;

const colorVeredicto = v => (/^NO CUMPLE/.test(v) ? 'C00000' : /^CUMPLE/.test(v) ? '00863D' : null);

// estilo 'ficha': encabezado azul oscuro y primera columna celeste en negrita (Generalidades y Equipo de medición).
// Una celda puede ser { v, fondo, color, negrita } (tabla de armónicos en verde y rojo).
const AZUL_OSCURO = '1F3864';
function tablaXML({ encabezado, filas, anchos = null, veredicto = false, estilo = null }) {
  const ficha = estilo === 'ficha';
  // 'parametros': tabla corta centrada debajo de una gráfica (memos: Máx / Prom, percentil 95), como en los memos del equipo
  const param = estilo === 'parametros';
  const cols = (encabezado || filas[0] || []).length;
  const pesos = anchos && anchos.length === cols ? anchos : Array(cols).fill(1);
  const total = pesos.reduce((a, b) => a + b, 0);
  const anchoTabla = param ? Math.min(ANCHO_TEXTO, 1900 * cols) : ANCHO_TEXTO;
  const w = pesos.map(x => Math.round((x / total) * anchoTabla));
  const borde = '<w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/>';
  const celda = (dato, i, { enc = false } = {}) => {
    const c = dato && typeof dato === 'object' ? dato : { v: dato };
    const texto = c.v ?? '';
    const ver = !enc && veredicto && i === cols - 1 ? colorVeredicto(texto) : null;
    const fondo = enc ? (ficha ? AZUL_OSCURO : param ? '4472C4' : AZUL) : c.fondo || ((ficha || param) && i === 0 ? 'D9E2F3' : null);
    return `<w:tc><w:tcPr><w:tcW w:w="${w[i]}" w:type="dxa"/>${fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fondo}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>`
      + parrafo(corridas(texto, { negrita: c.negrita ?? (enc || !!ver || (i === 0 && !enc)), color: enc ? 'FFFFFF' : c.color || ver, sz: ficha ? 20 : 18 }), { alineado: param ? 'center' : ficha ? (enc ? 'center' : null) : i === 0 ? null : 'center', despues: 0, antes: ficha ? 40 : 0 }) + '</w:tc>';
  };
  return `<w:tbl><w:tblPr><w:tblW w:w="${anchoTabla}" w:type="dxa"/>${param ? '<w:jc w:val="center"/>' : ''}<w:tblBorders>${borde}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>`
    + `<w:tblGrid>${w.map(x => `<w:gridCol w:w="${x}"/>`).join('')}</w:tblGrid>`
    + (encabezado ? `<w:tr><w:trPr><w:tblHeader/></w:trPr>${encabezado.map((t, i) => celda(t, i, { enc: true })).join('')}</w:tr>` : '')
    + filas.map(f => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${f.map((t, i) => celda(t, i)).join('')}</w:tr>`).join('')
    + '</w:tbl>' + parrafo('', { despues: 120 });
}

// Cuerpo de los bloques del informe (también los anexos del memo)
export function cuerpoBloques(bloques) {
  return bloques.map(b => {
    switch (b.t) {
      case 'titulo': return parrafo(corridas(b.texto, { negrita: true, sz: 32, color: '0B2E3B' }), { alineado: 'center', despues: 60 })
        + (b.sub ? parrafo(corridas(b.sub, { sz: 22, color: '475569' }), { alineado: 'center', despues: 240 }) : '');
      case 'nota': return parrafo(corridas(b.texto, { italica: true, sz: 18, color: '64748B' }), { despues: 240 });
      case 'h': return parrafo(corridas(b.texto), { estilo: b.nivel === 1 ? 'Titulo1' : b.nivel === 3 ? 'Titulo3' : 'Titulo2', antes: b.nivel === 1 ? 240 : b.nivel === 3 ? 120 : 160 });
      case 'xml': return b.xml || ''; // ya armado (p. ej. las fotos del estudio en el informe no procedente)
      case 'p': return parrafo(corridas(b.texto), { alineado: 'both' });
      case 'vineta': return parrafo(corridas('▪ ') + corridas(b.texto), { alineado: 'both', sangria: 360 });
      case 'formula': return parrafo(corridas(b.texto, { negrita: true, sz: 22 }), { alineado: 'center', antes: 60, despues: 180 });
      case 'grafica': return parrafo(corridas(`[${b.foto ? 'Foto' : 'Gráfica'}: ${b.texto}]`, { italica: true, color: '0E7490' }), { alineado: 'center', antes: 60, despues: 180 });
      case 'tabla': return tablaXML(b);
      // Marco para pegar una gráfica, foto o plano (anexos del memo)
      case 'marco': return `<w:p><w:pPr><w:pBdr><w:top w:val="dashed" w:sz="6" w:space="10" w:color="94A3B8"/><w:left w:val="dashed" w:sz="6" w:space="10" w:color="94A3B8"/><w:bottom w:val="dashed" w:sz="6" w:space="10" w:color="94A3B8"/><w:right w:val="dashed" w:sz="6" w:space="10" w:color="94A3B8"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/><w:spacing w:before="200" w:after="240"/><w:ind w:left="400" w:right="400"/><w:jc w:val="center"/></w:pPr>${corridas(`[insertar ${b.doc ? 'documento' : b.foto ? 'foto' : 'gráfica'}: ${b.texto}]`, { italica: true, color: '64748B', sz: 18 })}</w:p>`;
      // Gráfica como imagen PNG (b.rid y b.n los pone numerarImagenes); ancho en cm, alto según la proporción
      case 'imagen': {
        const cx = Math.round((b.cm || 16.5) * 360000); const cy = Math.round(cx * (b.alto / b.ancho));
        const dibujo = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${b.n}" name="Grafica ${b.n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${b.n}" name="imagen${b.k}.${b.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${b.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
        return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="${b.antes ?? 120}" w:after="${b.pie ? 40 : b.despues ?? 120}"/><w:jc w:val="${b.alineado || 'center'}"/></w:pPr><w:r>${dibujo}</w:r></w:p>`
          + (b.pie ? parrafo(corridas(`Gráfica ${b.n}. ${b.pie}`, { italica: true, sz: 17, color: '475569' }), { alineado: 'center', despues: 200 }) : '');
      }
      // Gráfica nativa de Office (la del Excel), con su libro de datos incrustado; b.rid y b.n de numerarImagenes
      case 'grafico': {
        const cx = Math.round((b.cm || 16.5) * 360000); const cy = Math.round((b.altoCm || 9) * 360000);
        const dibujo = `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${b.n}" name="Grafica ${b.n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${b.rid}"/></a:graphicData></a:graphic></wp:inline></w:drawing>`;
        return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="120" w:after="40"/><w:jc w:val="center"/></w:pPr><w:r>${dibujo}</w:r></w:p>`
          + (b.pie ? parrafo(corridas(`Gráfica ${b.n}. ${b.pie}`, { italica: true, sz: 17, color: '475569' }), { alineado: 'center', despues: 200 }) : '');
      }
      // Párrafo de análisis: recuadro gris con barra azul a la izquierda (como en los informes del equipo)
      case 'analisis': return `<w:p><w:pPr><w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="2E75B6"/></w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/><w:spacing w:before="60" w:after="200"/><w:ind w:left="240" w:right="120"/><w:jc w:val="both"/></w:pPr>${corridas(b.texto)}</w:p>`;
      // Párrafo con formato propio (portada)
      case 'texto': return parrafo(corridas(b.texto, { negrita: !!b.negrita, italica: !!b.italica, color: b.color || null, sz: b.sz || 20 }), { alineado: b.alineado || null, antes: b.antes || 0, despues: b.despues ?? 120 });
      // Índice automático (Word lo llena al abrir el documento; settings.xml pide actualizar los campos)
      case 'indice': return parrafo(corridas('Contenido', { negrita: true, sz: 32, color: '1F3864' }), { despues: 120 })
        + '<w:p><w:pPr><w:pStyle w:val="TDC1"/></w:pPr><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Actualiza el índice: clic derecho → Actualizar campo.</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
      case 'salto': return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
      default: return '';
    }
  }).join('');
}

// Espacios de nombres que necesitan las imágenes en el documento
export const NS_IMAGEN = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
// Numera las imágenes de los bloques (rid y n) y devuelve la lista para el paquete
// (imágenes y gráficas nativas comparten la numeración "Gráfica N"; k es el número de archivo de cada tipo)
export function numerarImagenes(bloques = []) {
  const lista = []; let ki = 0; let kg = 0; let nPie = 0;
  bloques.forEach(b => {
    if (b?.t === 'imagen' && b.png) { lista.push(b); b.k = ++ki; b.rid = `rIdImg${b.k}`; b.ext = b.ext || 'png'; }
    else if (b?.t === 'grafico' && b.chart) { lista.push(b); b.k = ++kg; b.rid = `rIdChart${b.k}`; }
    else return;
    b.n = b.pie ? ++nPie : 1000 + lista.length; // las del número "Gráfica N" son solo las que llevan pie
  });
  return lista;
}

// carta: página carta con márgenes de 2.5 cm, encabezado (rId3) y pie (rId2) desde la segunda página (la portada va sin ellos)
export function documentoXML(bloques, { carta = false } = {}) {
  ANCHO_TEXTO = carta ? 9404 : 9638;
  const cuerpo = cuerpoBloques(bloques);
  ANCHO_TEXTO = 9638;
  const sect = carta
    ? '<w:sectPr><w:headerReference w:type="default" r:id="rId3"/><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="567" w:footer="567" w:gutter="0"/><w:titlePg/></w:sectPr>'
    : '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${NS_W}" ${NS_IMAGEN}><w:body>${cuerpo}${sect}</w:body></w:document>`;
}

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${NS_W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FUENTE}" w:hAnsi="${FUENTE}" w:cs="${FUENTE}" w:eastAsia="${FUENTE}"/><w:sz w:val="20"/><w:lang w:val="es-SV"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Titulo1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="0B2E3B"/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="0E7490"/><w:sz w:val="21"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titulo3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:color w:val="0E7490"/><w:sz w:val="20"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TDC1"><w:name w:val="toc 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9394"/></w:tabs><w:spacing w:after="60"/></w:pPr><w:rPr><w:b/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="TDC2"><w:name w:val="toc 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9394"/></w:tabs><w:spacing w:after="40"/><w:ind w:left="240"/></w:pPr></w:style>
</w:styles>`;

// Bytes del .docx. opciones: { documento, estilos, pie } para otros formatos (memo de BT)
// encabezado: XML del encabezado (rId3) con su logo (logoEncabezado: { png, ext }); ajustes: settings.xml que pide
// actualizar los campos al abrir (el índice); horizontal: { encabezado, pie } de las páginas acostadas (rId5 y rId6)
export function generarDocx(bloques, { documento = null, estilos = ESTILOS, pie = null, imagenes = null, encabezado = null, logoEncabezado = null, ajustes = false, carta = false, horizontal = null } = {}) {
  const imgs = imagenes || numerarImagenes(bloques || []);
  const exts = new Set([...imgs.filter(b => b.t === 'imagen').map(b => b.ext || 'png'), ...(logoEncabezado ? [logoEncabezado.ext || 'png'] : [])]);
  const tipoImg = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg' };
  const C = XLSX.CFB;
  const zip = C.utils.cfb_new();
  const enc = new TextEncoder();
  const agregar = (ruta, contenido) => C.utils.cfb_add(zip, '/' + ruta, enc.encode(contenido));
  agregar('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...exts].map(e => `<Default Extension="${e}" ContentType="${tipoImg[e] || 'image/png'}"/>`).join('')}${imgs.some(b => b.t === 'grafico') ? '<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/>' : ''}${imgs.filter(b => b.t === 'grafico').map(b => `<Override PartName="/word/charts/chart${b.k}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join('')}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${pie ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}${horizontal ? '<Override PartName="/word/header2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}${encabezado ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}${ajustes ? '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' : ''}</Types>`);
  agregar('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  agregar('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${pie ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : ''}${encabezado ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}${horizontal ? '<Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header2.xml"/><Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/>' : ''}${ajustes ? '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' : ''}${imgs.map(b => (b.t === 'grafico'
    ? `<Relationship Id="${b.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart${b.k}.xml"/>`
    : `<Relationship Id="${b.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imagen${b.k}.${b.ext || 'png'}"/>`)).join('')}</Relationships>`);
  if (encabezado) {
    agregar('word/header1.xml', encabezado); if (horizontal) { agregar('word/header2.xml', horizontal.encabezado); agregar('word/footer2.xml', horizontal.pie); }
    if (logoEncabezado) {
      [1, ...(horizontal ? [2] : [])].forEach(k => agregar(`word/_rels/header${k}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${NS_REL}"><Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo_encabezado.${logoEncabezado.ext || 'png'}"/></Relationships>`));
      C.utils.cfb_add(zip, `/word/media/logo_encabezado.${logoEncabezado.ext || 'png'}`, logoEncabezado.png);
    }
  }
  if (ajustes) agregar('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="${NS_W}"><w:updateFields w:val="true"/><w:defaultTabStop w:val="708"/></w:settings>`);
  imgs.forEach(b => {
    if (b.t === 'imagen') { C.utils.cfb_add(zip, `/word/media/imagen${b.k}.${b.ext || 'png'}`, b.png); return; }
    agregar(`word/charts/chart${b.k}.xml`, b.chart);
    agregar(`word/charts/_rels/chart${b.k}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${NS_REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/package" Target="../embeddings/Datos_grafica${b.k}.xlsx"/></Relationships>`);
    C.utils.cfb_add(zip, `/word/embeddings/Datos_grafica${b.k}.xlsx`, b.xlsx);
  });
  agregar('word/styles.xml', estilos);
  if (pie) agregar('word/footer1.xml', pie);
  agregar('word/document.xml', documento || documentoXML(bloques, { carta }));
  return new Uint8Array(C.write(zip, { fileType: 'zip', type: 'array', compression: true }));
}

export function descargarDocx(bytes, nombre) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
