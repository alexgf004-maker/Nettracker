// Varios archivos en un solo ZIP, con la misma librería de Excel que arma los Word (js/docx.js)
// archivos: [{ ruta: 'Carpeta/nombre.txt', contenido: texto o bytes }]. Dos con la misma ruta no se pisan: el segundo lleva " (2)"
export function crearZip(archivos) {
  const C = XLSX.CFB; const zip = C.utils.cfb_new(); const enc = new TextEncoder(); const usadas = new Set();
  archivos.forEach(({ ruta: original, contenido }) => {
    // La librería daña lo que no es ASCII en los nombres ("Medición" sale "Medicisn"): van sin tildes
    const ruta = original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_');
    let r = ruta; for (let n = 2; usadas.has(r.toLowerCase()); n++) r = ruta.replace(/(\.[^./]*)?$/, x => ` (${n})${x}`);
    usadas.add(r.toLowerCase()); C.utils.cfb_add(zip, '/' + r, typeof contenido === 'string' ? enc.encode(contenido) : contenido);
  });
  return new Uint8Array(C.write(zip, { fileType: 'zip', type: 'array', compression: true }));
}
export const hayZip = () => typeof XLSX !== 'undefined' && !!XLSX.CFB; // sin señal la librería puede no haber cargado

// Los archivos que trae un ZIP, sin carpetas ni lo que agregan Windows y Mac. Los nombres con tilde vienen en UTF-8 o, si
// lo comprimió Windows, con su código viejo (el texto del ZIP llega byte por byte)
const VIEJO = { '\x82': 'é', '\x90': 'É', '\x81': 'ü', '\x9a': 'Ü', '\xa0': 'á', '\xa1': 'í', '\xa2': 'ó', '\xa3': 'ú', '\xa4': 'ñ', '\xa5': 'Ñ', '\xb5': 'Á', '\xd6': 'Í', '\xe0': 'Ó', '\xe9': 'Ú', '\xf8': '°' };
function nombreZip(t) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(t, c => c.charCodeAt(0))); } catch { return t.replace(/[\x80-\xff]/g, c => VIEJO[c] || '_'); }
}
export async function abrirZip(archivo) {
  const z = XLSX.CFB.read(new Uint8Array(await archivo.arrayBuffer()), { type: 'array' });
  return z.FileIndex.map((e, i) => ({ e, ruta: z.FullPaths[i] })).filter(({ e, ruta }) => e.size > 0 && e.content && !/\/$|(^|\/)__MACOSX\/|Sh33tJ5/.test(ruta))
    .map(({ e, ruta }) => new File([new Uint8Array(e.content)], nombreZip(ruta.split('/').pop()), { lastModified: e.mt ? e.mt.getTime() : Date.now() }));
}

export function bajarZip(archivos, nombre) {
  const url = URL.createObjectURL(new Blob([crearZip(archivos)], { type: 'application/zip' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
