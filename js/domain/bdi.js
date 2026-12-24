// La tabla BDI de los memos CPT I en sus tres formas: matriz (Excel), HTML (para pegar en Word) y texto. Las filas salen de
// filasBDI (domain/propuesta.js). Funciones puras.
const T1 = ['N°', 'NOMENCLATURA', 'PLACAS', 'REMOCION DE INSTALACION ORIGINAL ( R )', '', 'INSTALACION DE MATERIAL REMOVIDO ( IR )', '', 'INSTALACION DE MATERIAL NUEVO ( I )', ''];
const T2 = ['', '', '', 'PUNTO DE UBICACIÓN', 'CANTIDAD /MTS', 'PUNTO DE UBICACIÓN', 'CANTIDAD /MTS', 'PUNTO DE UBICACIÓN', 'CANTIDAD /MTS'];
const valor = n => (/^\d+([.,]\d+)?$/.test(String(n || '').trim()) ? Number(String(n).replace(',', '.')) : String(n || ''));
const celdas = (f, i) => [i + 1, f.nom, f.placa, f.r.pts, valor(f.r.n), f.ir.pts, valor(f.ir.n), f.i.pts, valor(f.i.n)];
export const matrizBDI = filas => [T1, T2, ...filas.map(celdas)];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function tablaBDI(filas) {
  const td = (t, x = '', tag = 'td') => `<${tag} ${x} style="border:1px solid #000;padding:3px 5px;font:${tag === 'th' ? 'normal' : 'bold'} 8pt Calibri,Arial,sans-serif;vertical-align:middle;text-align:${/izq/.test(x) ? 'left' : 'center'}">${esc(t)}</${tag}>`;
  const html = `<table style="border-collapse:collapse;width:100%"><tr>${td('N°', 'rowspan="2"', 'th')}${td('NOMENCLATURA', 'rowspan="2"', 'th')}${td('PLACAS', 'rowspan="2"', 'th')}${[3, 5, 7].map(k => td(T1[k], 'colspan="2"', 'th')).join('')}</tr><tr>${T2.slice(3).map(t => td(t, '', 'th')).join('')}</tr>${filas.map((f, i) => `<tr>${celdas(f, i).map((t, c) => td(t, c === 1 ? 'class="izq"' : '')).join('')}</tr>`).join('')}</table>`;
  return { html, texto: matrizBDI(filas).map(f => f.join('\t')).join('\n') };
}
