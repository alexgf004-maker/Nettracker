// Service worker (sw.js) con un sitio de juguete: abre sin señal, no mezcla versiones y con señal muy débil no se queda pegado
const { test, expect } = require('@playwright/test');
const fs = require('fs'); const http = require('http'); const path = require('path');
test.use({ launchOptions: { ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] } });

const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', svg: 'image/svg+xml' };
let srv; let sitio;
const publicar = (v, fecha) => { sitio = { ...sitio, v, fecha, archivos: {
  'index.html': `<!DOCTYPE html><html><head><link rel="manifest" href="manifest.webmanifest"><link rel="stylesheet" href="css/a.css"></head><body><p id="v"></p><script type="module" src="js/main.js"></script></body></html>`,
  'manifest.webmanifest': '{"icons":[{"src":"icons/i.svg"}]}', 'icons/i.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'css/a.css': `p{--v:"${v}";background:url(../icons/i.svg)}`,
  'js/main.js': `import { b } from './b.js';\nwindow.tarde = () => import('./c.js').then(m => m.c);\ndocument.getElementById('v').textContent = 'main ${v} ' + b;`,
  'js/b.js': `export const b = 'b ${v}';`, 'js/c.js': `export const c = 'c ${v}';`, 'js/lib/lector-codigos.min.js': '// nada' } }; };
test.beforeEach(async () => {
  sitio = { modo: 'bien', pedidos: [], tarda: 0 }; publicar(1, 'Mon, 07 Sep 2026 10:00:00 GMT');
  srv = http.createServer((q, r) => {
    const n = q.url.split('?')[0].slice(1) || 'index.html'; sitio.pedidos.push(n); if (sitio.modo === 'colgado') return; // muy poca señal: nunca contesta
    const c = n === 'sw.js' ? fs.readFileSync(path.join(__dirname, '..', 'sw.js')) : sitio.archivos[n]; if (sitio.modo === 'falla' && n === 'js/b.js') { r.writeHead(500); return r.end(); }
    setTimeout(() => { r.writeHead(c ? 200 : 404, { 'content-type': T[n.split('.').pop()] || 'text/plain', 'last-modified': sitio.fecha }); r.end(c || ''); }, n === 'js/b.js' ? sitio.tarda : 0);
  }); await new Promise(ok => { srv.listen(0, ok); });
});
test.afterEach(async () => { srv.closeAllConnections(); await new Promise(ok => { srv.close(ok); }); });
const url = () => `http://localhost:${srv.address().port}/`;
const texto = async page => { const v = page.locator('#v'); await expect(v).not.toBeEmpty({ timeout: 9000 }); return v.innerText(); }; // vacío mientras el módulo termina de cargar
async function instalar(page) {
  await page.goto(url()); await page.evaluate(async () => { const r = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; void r; });
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('cpt-app-')).length)).toBe(1);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
}

test('con una sola visita abre completa sin señal, también lo que se carga después', async ({ page, context }) => {
  await instalar(page); await context.setOffline(true); await page.reload();
  expect(await texto(page)).toBe('main 1 b 1'); expect(await page.evaluate(() => window.tarde())).toBe('c 1');
});
test('señal muy débil (nada contesta): abre con lo guardado en segundos', async ({ page }) => {
  await instalar(page); sitio.modo = 'colgado'; const t = Date.now(); await page.goto(url(), { waitUntil: 'commit' });
  expect(await texto(page)).toBe('main 1 b 1'); expect(Date.now() - t).toBeLessThan(6000);
});
// La versión que ya quedó completa para la próxima vez
const lista = (page, fecha) => expect.poll(() => page.evaluate(async () => { const m = await (await caches.open('cpt-meta-v1')).match(new URL('_meta', location.href).href); return (await m.json()).version; }), { timeout: 12_000 }).toContain(fecha);
test('versión nueva: se abre de una vez con la de antes, sin esperarla ni mezclar; baja por detrás, se avisa y la siguiente vez entra', async ({ page }) => {
  await instalar(page); publicar(2, 'Tue, 08 Sep 2026 10:00:00 GMT'); sitio.tarda = 1500;
  await page.addInitScript(() => { window.avisos = []; navigator.serviceWorker.addEventListener('message', e => window.avisos.push(e.data.tipo)); });
  await page.reload(); expect(await texto(page)).toBe('main 1 b 1'); await expect.poll(() => page.evaluate(() => window.avisos)).toEqual(['version-nueva']);
  await page.reload(); expect(await texto(page)).toBe('main 2 b 2'); await page.waitForTimeout(500); expect(await page.evaluate(() => window.avisos)).toEqual([]);
  publicar(3, 'Wed, 09 Sep 2026 10:00:00 GMT'); sitio.tarda = 5000; await page.goto(url(), { waitUntil: 'commit' }); expect(await texto(page)).toBe('main 2 b 2');
  await lista(page, '09 Sep');
  expect(await page.evaluate(() => window.tarde())).toBe('c 2'); // la ventana abierta sigue con la suya
  await page.reload(); expect(await texto(page)).toBe('main 3 b 3');
});
test('si la versión nueva no baja completa se queda la de antes; el botón Actualizar la pide otra vez', async ({ page }) => {
  await instalar(page); publicar(2, 'Tue, 08 Sep 2026 10:00:00 GMT'); sitio.modo = 'falla'; await page.reload(); expect(await texto(page)).toBe('main 1 b 1');
  sitio.modo = 'bien'; const r = await page.evaluate(() => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); navigator.serviceWorker.controller.postMessage({ tipo: 'actualizar' }, [c.port2]); }));
  expect(r).toEqual({ ok: true, nueva: true }); await page.reload(); expect(await texto(page)).toBe('main 2 b 2');
});

// Lo que contesta el service worker cuando la app pregunta si hay algo nuevo (js/actions/version.js)
const revisar = page => page.evaluate(() => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); navigator.serviceWorker.controller.postMessage({ tipo: 'revisar' }, [c.port2]); }));
const juegos = page => page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('cpt-app-')).length);
test('la fecha del servidor cambia pero los archivos son los mismos: no hay nada que actualizar', async ({ page }) => {
  await instalar(page); await page.addInitScript(() => { window.avisos = []; navigator.serviceWorker.addEventListener('message', e => window.avisos.push(e.data.tipo)); }); await page.reload(); expect(await texto(page)).toBe('main 1 b 1');
  for (const f of ['Mon, 07 Sep 2026 10:00:09 GMT', 'Mon, 07 Sep 2026 10:00:00 GMT', 'Tue, 08 Sep 2026 10:00:00 GMT', 'Mon, 07 Sep 2026 10:00:09 GMT']) {
    sitio.fecha = f; expect(await revisar(page)).toEqual({ ok: true, nueva: false }); await page.reload(); expect(await texto(page)).toBe('main 1 b 1'); await page.waitForTimeout(400); expect(await page.evaluate(() => window.avisos)).toEqual([]);
  }
  expect(await juegos(page)).toBe(1); publicar(2, 'Wed, 09 Sep 2026 10:00:00 GMT'); expect(await revisar(page)).toEqual({ ok: true, nueva: true });
});
test('una copia vieja del servidor no regresa la app a la versión de antes, y si la nueva no baja no se avisa', async ({ page }) => {
  await instalar(page); await page.reload(); publicar(2, 'Tue, 08 Sep 2026 10:00:00 GMT'); sitio.modo = 'falla'; expect(await revisar(page)).toEqual({ ok: false, nueva: false });
  sitio.modo = 'bien'; expect(await revisar(page)).toEqual({ ok: true, nueva: true }); await page.reload(); expect(await texto(page)).toBe('main 2 b 2');
  publicar(1, 'Mon, 07 Sep 2026 10:00:00 GMT'); expect(await revisar(page)).toEqual({ ok: true, nueva: false }); await page.reload(); expect(await texto(page)).toBe('main 2 b 2');
});
