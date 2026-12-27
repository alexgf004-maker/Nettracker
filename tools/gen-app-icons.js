// Genera los archivos de icons/ a partir del logo de la app (js/views/logo.js): node tools/gen-app-icons.js
// Si el dibujo cambia, los PNG llevan nombre nuevo (aquí, en manifest.webmanifest, index.html y sw.js): Chrome da por fija
// la dirección de cada ícono y, con el mismo nombre, a quien ya instaló la app no le ofrece el cambio.
const fs = require('fs'); const path = require('path');
const { chromium } = require('@playwright/test');
const dir = path.join(__dirname, '../icons');
const ESQUINAS = 116;
// archivo, lado en px (los SVG no llevan) y versión: la pestaña y la barra de tareas usan la línea más gruesa; Android
// recorta el suyo en círculo (la onda va dentro del 80 % del centro) y el iPhone le redondea las esquinas
const SALIDAS = [
  ['senal.svg', 0, 'completo', { esquinas: ESQUINAS }], ['senal-pestana.svg', 0, 'minimo', { esquinas: ESQUINAS }],
  ['senal-32.png', 32, 'minimo', { esquinas: ESQUINAS }], ['senal-48.png', 48, 'chico', { esquinas: ESQUINAS }], ['senal-96.png', 96, 'chico', { esquinas: ESQUINAS }],
  ['senal-192.png', 192, 'completo', { esquinas: ESQUINAS }], ['senal-512.png', 512, 'completo', { esquinas: ESQUINAS }],
  ['senal-android-512.png', 512, 'completo', { escala: .84 }], ['senal-iphone-180.png', 180, 'completo', {}],
];
(async () => {
  const { logo } = await import('../js/views/logo.js');
  const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const pagina = await navegador.newPage();
  for (const [nombre, lado, cual, opciones] of SALIDAS) {
    const svg = logo(cual, opciones); const archivo = path.join(dir, nombre);
    if (!lado) fs.writeFileSync(archivo, svg + '\n');
    else {
      await pagina.setViewportSize({ width: lado, height: lado });
      await pagina.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${lado}" height="${lado}" style="display:block" `)}</body>`);
      await pagina.screenshot({ path: archivo, omitBackground: true });
    }
    console.log(`icons/${nombre} ${fs.statSync(archivo).size} bytes`);
  }
  await navegador.close();
})();
