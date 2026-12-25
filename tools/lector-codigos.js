// Fuente de js/lib/lector-codigos.min.js: el lector de códigos de barras de la app para los navegadores que no traen uno
// (iPhone y la compu). Es ZXing (https://github.com/zxing-js/library, licencia Apache 2.0) con solo los códigos de barras.
// Para generarlo otra vez, en una carpeta aparte:
//   npm i @zxing/library@0.23.0 esbuild@0.28.2 && cp <repo>/tools/lector-codigos.js entrada.js
//   npx esbuild entrada.js --bundle --minify --format=esm --target=es2020 --legal-comments=none \
//     --banner:js="/* ZXing 0.23.0, https://github.com/zxing-js/library, licencia Apache 2.0. Ver tools/lector-codigos.js */" --outfile=lector-codigos.min.js
import BinaryBitmap from '@zxing/library/esnext/core/BinaryBitmap.js';
import GlobalHistogramBinarizer from '@zxing/library/esnext/core/common/GlobalHistogramBinarizer.js';
import RGBLuminanceSource from '@zxing/library/esnext/core/RGBLuminanceSource.js';
import Code128Reader from '@zxing/library/esnext/core/oned/Code128Reader.js';
import Code39Reader from '@zxing/library/esnext/core/oned/Code39Reader.js';
import Code93Reader from '@zxing/library/esnext/core/oned/Code93Reader.js';
import CodaBarReader from '@zxing/library/esnext/core/oned/CodaBarReader.js';
import ITFReader from '@zxing/library/esnext/core/oned/ITFReader.js';
import MultiFormatUPCEANReader from '@zxing/library/esnext/core/oned/MultiFormatUPCEANReader.js';

const LECTORES = [new Code128Reader(), new Code39Reader(), new Code93Reader(), new MultiFormatUPCEANReader(), new ITFReader(), new CodaBarReader()];
const LINEAS = 21; const VECINOS = 4;

// La cámara trae ruido y la viñeta casi nunca queda derecha: en vez de leer renglones sueltos se arma una tira de líneas
// inclinadas `giro` grados, cada una el promedio de 9 renglones vecinos (promediar a lo largo de las barras no las borra)
function tira(gris, w, h, giro) {
  const a = (giro * Math.PI) / 180; const c = Math.cos(a); const s = Math.sin(a); const sal = new Uint8ClampedArray(w * LINEAS);
  const alto = Math.min(Math.abs(h * c) + Math.abs(w * s), Math.abs(s) > 0.7 ? w : h);
  for (let l = 0; l < LINEAS; l++) {
    const v0 = alto * ((l + 1) / (LINEAS + 1) - 0.5);
    for (let u = 0; u < w; u++) {
      let suma = 0; const du = u - w / 2;
      for (let k = -VECINOS; k <= VECINOS; k++) {
        const x = Math.round(w / 2 + du * c - (v0 + k) * s); const y = Math.round(h / 2 + du * s + (v0 + k) * c);
        suma += gris[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + (x < 0 ? 0 : x >= w ? w - 1 : x)];
      }
      sal[l * w + u] = suma / (2 * VECINOS + 1);
    }
  }
  return new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(sal, w, LINEAS)));
}

// gris: Uint8ClampedArray de ancho x alto; giros: las inclinaciones que se prueban, en grados. Devuelve los textos leídos
export function leer(gris, ancho, alto, giros = [0]) {
  for (const g of giros) {
    const imagen = tira(gris, ancho, alto, g);
    const textos = LECTORES.flatMap(l => { try { return [l.decode(imagen).getText()]; } catch { return []; } }).filter(Boolean);
    if (textos.length) return textos;
  }
  return [];
}
