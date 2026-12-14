// SVG → PNG en el navegador, para meter las gráficas en los Word (js/domain/graficas-doc.js las dibuja).
// escala 2: buena nitidez al imprimir sin hacer pesado el archivo.
export function svgAPng(svg, { escala = 2 } = {}) {
  return new Promise((resolve, reject) => {
    const m = svg.match(/width="(\d+)" height="(\d+)"/);
    const w = Number(m?.[1]) || 1000; const h = Number(m?.[2]) || 440;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w * escala; c.height = h * escala;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => (b ? b.arrayBuffer().then(buf => resolve({ png: new Uint8Array(buf), ancho: w, alto: h })) : reject(new Error('No se pudo crear la imagen'))), 'image/png');
    };
    img.onerror = () => reject(new Error('No se pudo dibujar la gráfica'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
