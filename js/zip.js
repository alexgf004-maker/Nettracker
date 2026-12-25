// Varios archivos en un solo ZIP, con la misma librería de Excel que arma los Word (js/docx.js)
// archivos: [{ ruta: 'Carpeta/nombre.txt', contenido: texto o bytes }]. Dos con la misma ruta no se pisan: el segundo lleva " (2)"
export function crearZip(archivos) {
  const C = XLSX.CFB; const zip = C.utils.cfb_new(); const enc = new TextEncoder(); const usadas = new Set();
  archivos.forEach(({ ruta, contenido }) => {
    let r = ruta; for (let n = 2; usadas.has(r.toLowerCase()); n++) r = ruta.replace(/(\.[^./]*)?$/, x => ` (${n})${x}`);
    usadas.add(r.toLowerCase()); C.utils.cfb_add(zip, '/' + r, typeof contenido === 'string' ? enc.encode(contenido) : contenido);
  });
  return new Uint8Array(C.write(zip, { fileType: 'zip', type: 'array', compression: true }));
}
export const hayZip = () => typeof XLSX !== 'undefined' && !!XLSX.CFB; // sin señal la librería puede no haber cargado

export function bajarZip(archivos, nombre) {
  const url = URL.createObjectURL(new Blob([crearZip(archivos)], { type: 'application/zip' }));
  const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
