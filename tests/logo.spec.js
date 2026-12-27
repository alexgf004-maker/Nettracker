// Logo de la app (la onda sobre amarillo): el mismo dibujo en la entrada, el encabezado, la pestaña, la hoja de vida y los íconos de la
// app instalada
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores, 'errores de JavaScript en la página').toEqual([]); app = null; });

// El dibujo que sale de js/views/logo.js con cada versión, tal como lo deja el navegador
const dibujo = (page, cual, opciones) => page.evaluate(async ([c, o]) => { const d = document.createElement('div'); d.innerHTML = (await import('/js/views/logo.js')).logo(c, o); return d.innerHTML; }, [cual, opciones]);

test('logo: completo en la entrada, sin tocar el dibujo de la red ni el saludo', async ({ page }) => {
  app = await abrirApp(page, { usuario: null });
  const entrada = page.locator('.entrada-saludo .entrada-logo');
  expect(await entrada.innerHTML()).toBe(await dibujo(page, 'completo'));
  // Llena su cuadro y deja aire con los postes del dibujo de la red y con el saludo, en celulares y en la compu
  for (const [ancho, alto, lado] of [[320, 568, 76], [360, 640, 76], [390, 844, 76], [430, 932, 76], [600, 960, 76], [844, 390, 76], [1280, 720, 104], [1366, 600, 104], [1920, 1080, 104]]) {
    await page.setViewportSize({ width: ancho, height: alto });
    const m = await page.evaluate(() => {
      const c = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, x2: r.right, y2: r.bottom, w: r.width, h: r.height }; };
      const caja = document.querySelector('.entrada-saludo .entrada-logo');
      return { caja: c(caja), svg: c(caja.firstElementChild), titulo: c(document.querySelector('.entrada-saludo .entrada-titulo')), postes: [...document.querySelectorAll('.entrada-red > g')].map(c), arriba: document.querySelector('.entrada-ilu').getBoundingClientRect().top };
    });
    const donde = `${ancho}x${alto}`;
    expect([m.caja.w, m.caja.h, m.svg.w, m.svg.h], donde).toEqual([lado, lado, lado, lado]);
    expect(m.caja.y, donde).toBeGreaterThan(m.arriba);
    expect(m.titulo.y - m.caja.y2, donde).toBeGreaterThanOrEqual(12);
    for (const p of m.postes) { const eje = (p.x + p.x2) / 2; expect(eje - m.caja.x2 >= 10 || m.caja.x - eje >= 10 || m.caja.y - p.y2 >= 6, `un poste toca el logo en ${donde}: ${JSON.stringify([p, m.caja])}`).toBe(true); }
  }
});

test('logo: cuadro amarillo entero con la onda azul marino, alterada al entrar y pareja al salir', async ({ page }) => {
  app = await abrirApp(page, { usuario: null });
  const medir = (cual, opciones) => page.evaluate(async ([c, o]) => {
    const { logo } = await import('/js/views/logo.js'); const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(logo(c, o).replace('<svg ', '<svg width="512" height="512" ')); await i.decode();
    const x = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }).getContext('2d'); x.drawImage(i, 0, 0); const { data } = x.getImageData(0, 0, 512, 512);
    const color = (px, py) => { const k = (py * 512 + px) * 4; const [r, g, b, a] = data.slice(k, k + 4); return !a ? 'nada' : r === 251 && g === 191 && b === 36 ? 'amarillo' : r === 15 && g === 31 && b === 61 ? 'azul' : 'mezcla'; };
    // Alto de lo azul en cada tercio y aire a cada lado
    const caja = (de, a) => { let y1 = 512, y2 = 0, x1 = 512, x2 = 0; for (let py = 0; py < 512; py++) for (let px = de; px < a; px++) if (color(px, py) === 'azul') { y1 = Math.min(y1, py); y2 = Math.max(y2, py); x1 = Math.min(x1, px); x2 = Math.max(x2, px); } return { alto: y2 - y1, aire: [x1, 511 - x2, y1, 511 - y2] }; };
    return { esquinas: [[1, 1], [510, 1], [1, 510], [510, 510]].map(p => color(...p)), orillas: [[256, 1], [256, 510], [1, 256], [510, 256]].map(p => color(...p)), entra: caja(0, 200).alto, sale: caja(340, 512).alto, aire: caja(0, 512).aire };
  }, [cual, opciones]);
  for (const cual of ['completo', 'chico', 'minimo']) {
    const m = await medir(cual, {});
    expect([...m.esquinas, ...m.orillas], cual).toEqual(Array(8).fill('amarillo'));
    expect(m.entra, cual).toBeGreaterThan(m.sale * 2);
    // Centrada: el mismo aire a los lados y arriba y abajo
    expect(Math.abs(m.aire[0] - m.aire[1]), cual).toBeLessThanOrEqual(2); expect(Math.abs(m.aire[2] - m.aire[3]), cual).toBeLessThanOrEqual(2); expect(Math.min(...m.aire), cual).toBeGreaterThan(36);
  }
  // Android recorta en círculo: el amarillo llega a la orilla y la onda queda en el 80 % del centro. Con esquinas redondas, no
  const android = await medir('completo', { escala: .84 }); expect(android.esquinas).toEqual(Array(4).fill('amarillo')); expect(Math.min(...android.aire)).toBeGreaterThan(51);
  expect((await medir('completo', { esquinas: 116 })).esquinas).toEqual(Array(4).fill('nada'));
});

test('logo: encabezado, cuenta por autorizar y hoja de vida del equipo', async ({ page }) => {
  app = await abrirApp(page);
  await cerrarAlerta(page);
  const chico = await dibujo(page, 'chico');
  expect(await page.locator('.logo-mark').innerHTML()).toBe(chico);
  await expect(page.locator('.logo-mark svg')).toHaveCSS('width', '36px');
  // El punto de conexión va junto al nombre de la pantalla, no encima del logo
  await expect(page.locator('.logo-sub #conn-dot')).toBeVisible(); await expect(page.locator('.logo-mark .conn-dot')).toHaveCount(0);
  // La hoja de vida se imprime con el logo nuevo
  const hoja = await page.evaluate(async () => {
    const { state } = await import('/js/state.js'); let doc; const crear = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { doc = b.text(); return crear(b); }; window.exportHojaVida(state.equipos[0].id); URL.createObjectURL = crear; return doc;
  });
  expect(hoja).toContain('EQUIPO ANALIZADOR');
  expect(await page.evaluate(h => new DOMParser().parseFromString(h, 'text/html').querySelector('.logo-box').innerHTML, hoja)).toBe(chico);
  // Cuenta por autorizar: el logo completo y el texto separado de los botones
  await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.uidSesion = 'abc123'; const { renderEsperaAutorizacion } = await import('/js/views/login.js'); renderEsperaAutorizacion(document.getElementById('app')); });
  expect(await page.locator('.entrada-logo').innerHTML()).toBe(await dibujo(page, 'completo'));
  const separado = await page.evaluate(() => document.querySelector('.espera-autorizacion .btn-primary').getBoundingClientRect().top - document.querySelector('.espera-autorizacion .page-sub').getBoundingClientRect().bottom);
  expect(separado).toBeGreaterThanOrEqual(12);
});

test('logo: los íconos de la app instalada y de la pestaña salen del mismo dibujo', async ({ page }) => {
  app = await abrirApp(page);
  // Los SVG guardados son los del módulo (si cambia el dibujo hay que correr node tools/gen-app-icons.js)
  const guardado = archivo => page.evaluate(async a => { const d = document.createElement('div'); d.innerHTML = (await (await fetch(a)).text()).trim(); return d.innerHTML; }, archivo);
  expect(await guardado('icons/senal.svg')).toBe(await dibujo(page, 'completo', { esquinas: 116 }));
  expect(await guardado('icons/senal-pestana.svg')).toBe(await dibujo(page, 'minimo', { esquinas: 116 }));
  await expect(page.locator('link[rel=icon]')).toHaveAttribute('href', 'icons/senal-pestana.svg');
  // Cada PNG: su medida real, si la esquina es transparente (el sistema no la recorta) o a sangre (Android y iPhone sí) y
  // que sea el dibujo de hoy: se compara contra el módulo pintado al mismo tamaño
  const png = await page.evaluate(async () => {
    const { logo } = await import('/js/views/logo.js'); const m = await (await fetch('manifest.webmanifest')).json();
    const ESPERADO = { 'icons/senal-32.png': ['minimo', { esquinas: 116 }], 'icons/senal-48.png': ['chico', { esquinas: 116 }], 'icons/senal-96.png': ['chico', { esquinas: 116 }], 'icons/senal-192.png': ['completo', { esquinas: 116 }], 'icons/senal-512.png': ['completo', { esquinas: 116 }], 'icons/senal-android-512.png': ['completo', { escala: .84 }], 'icons/senal-iphone-180.png': ['completo', {}] };
    const pixeles = async (src, lado) => { const i = new Image(); i.src = src; await i.decode(); const l = lado || i.naturalWidth; const c = document.createElement('canvas'); c.width = c.height = l; const x = c.getContext('2d'); x.drawImage(i, 0, 0, l, l); return { l, alto: i.naturalHeight, d: x.getImageData(0, 0, l, l).data }; };
    const salida = {};
    for (const src of [...m.icons.map(i => i.src), document.querySelector('link[rel=apple-touch-icon]').getAttribute('href')]) {
      const a = await pixeles(src); const [cual, op] = ESPERADO[src] || []; if (!cual) { salida[src] = 'sin dibujo'; continue; }
      const svg = logo(cual, op).replace('<svg ', `<svg width="${a.l}" height="${a.l}" `); const b = await pixeles('data:image/svg+xml,' + encodeURIComponent(svg), a.l);
      let dif = 0; for (let i = 0; i < a.d.length; i++) dif += Math.abs(a.d[i] - b.d[i]);
      salida[src] = { medida: `${a.l}x${a.alto}`, esquina: a.d[3], distinto: dif / a.d.length > 3 };
    }
    return salida;
  });
  const ok = (medida, esquina) => ({ medida, esquina, distinto: false });
  expect(png).toEqual({ 'icons/senal-32.png': ok('32x32', 0), 'icons/senal-48.png': ok('48x48', 0), 'icons/senal-96.png': ok('96x96', 0), 'icons/senal-192.png': ok('192x192', 0), 'icons/senal-512.png': ok('512x512', 0), 'icons/senal-android-512.png': ok('512x512', 255), 'icons/senal-iphone-180.png': ok('180x180', 255) });
});
