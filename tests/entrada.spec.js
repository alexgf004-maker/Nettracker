// Entrada ("La línea"): perfiles, PIN y las otras pantallas de antes de entrar, en todos los tamaños
const { test, expect } = require('@playwright/test');
const { abrirApp } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores, 'errores de JavaScript en la página').toEqual([]); app = null; });

const TAMANOS = [[320, 568], [360, 640], [390, 844], [430, 932], [768, 1024], [844, 390], [1024, 768], [1280, 650], [1366, 768], [1920, 1080]];
// Lo que se sale de la pantalla, lo que se encima y lo que quedó chico para el dedo
const revisar = page => page.evaluate(() => {
  const c = e => e.getBoundingClientRect(); const mal = []; const ancho = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > ancho) mal.push('la página se desliza de lado');
  const piezas = [...document.querySelectorAll('.entrada-cont > *, .perfil, .pin-aviso > *, .entrada-marca')].filter(e => c(e).height > 0);
  for (const e of piezas) { const r = c(e); if (r.left < 0 || r.right > ancho + .5) mal.push(`se sale: ${e.className}`); }
  const hijos = [...document.querySelectorAll('.entrada-cont > *')].filter(e => c(e).height > 0);
  hijos.forEach((e, i) => { const s = hijos[i + 1]; if (s && c(s).top < c(e).bottom - .5) mal.push(`encimado: ${e.className} con ${s.className}`); });
  for (const e of document.querySelectorAll('.perfil-nombre, .perfil-area, .entrada-titulo, .entrada-sub, .pin-tecla')) if (e.scrollWidth > e.clientWidth + 1 || (e.matches('.perfil-nombre, .perfil-area') && c(e).height > 30)) mal.push(`cortado o partido: ${e.textContent}`);
  for (const e of document.querySelectorAll('.entrada-panel button')) if (c(e).height && c(e).height < 44) mal.push(`botón bajo: ${e.textContent.trim()} ${c(e).height}`);
  // El dibujo llega hasta arriba, llena su espacio y ninguno de sus trazos pasa por el logo ni por las letras del nombre
  const d = c(document.querySelector('.entrada-dibujo')), m = c(document.querySelector('.entrada-marca')), arte = c(document.querySelector('.entrada-arte')); if (d.top > 0 || d.height < 150 || d.width < 250) mal.push(`dibujo: ${d.top} ${d.width}x${d.height}`);
  if (m.bottom > arte.bottom - 4) mal.push('el nombre no cabe en el dibujo');
  const letras = [...document.querySelectorAll('.entrada-logo, .entrada-nombre b, .entrada-nombre span, .entrada-lema')].flatMap(e => { const r = document.createRange(); r.selectNodeContents(e); return e.matches('.entrada-logo') ? [c(e)] : [...r.getClientRects()]; });
  const toca = (x, y) => letras.some(r => x > r.left - 4 && x < r.right + 4 && y > r.top - 4 && y < r.bottom + 4);
  for (const p of document.querySelectorAll('.entrada-linea path[stroke]')) { const k = p.getScreenCTM(), l = p.getTotalLength(); for (let i = 0; i <= 40; i++) { const q = p.getPointAtLength(l * i / 40); if (toca(q.x * k.a + k.e, q.y * k.d + k.f)) { mal.push('el dibujo toca el nombre'); return mal; } } }
  return mal;
});

test('entrada: perfiles, PIN y cuenta nueva caben sin cortarse ni encimarse en todos los tamaños', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': '482917' } });
  const medir = async (que, cabe) => { for (const [width, height] of TAMANOS) { await page.setViewportSize({ width, height }); expect(await revisar(page), `${que} en ${width}x${height}`).toEqual([]); if (cabe) expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${que} en ${width}x${height}: sin deslizar`).toBeLessThanOrEqual(0); } };
  await expect(page.locator('.perfil')).toHaveCount(5); await medir('perfiles', true);
  await page.locator('.perfil').first().click(); await expect(page.locator('.pin-teclado')).toBeVisible(); await medir('PIN', true);
  await page.locator('.pin-cambiar').click(); await page.getByText('Samuel Villalobos').click(); await expect(page.locator('.pin-guia')).toContainText('Crea tu PIN'); await medir('crear PIN', false);
  for (const f of ['renderMantenimiento', 'renderEsperaAutorizacion']) {
    await page.evaluate(async n => { const { state } = await import('/js/state.js'); state.uidSesion = 'abc123'; state.sesionUsuario = { nombre: 'Samuel Villalobos' }; (await import('/js/views/login.js'))[n](document.getElementById('app')); }, f);
    await medir(f, false);
  }
});

test('entrada: las casillas marcan cuántos números van y el error se ve en ellas', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': '482917' } });
  await page.locator('.perfil').first().click(); const casillas = page.locator('.pin-puntos i');
  await expect(page.locator('.pin-guia')).toHaveText('Ingresa tu PIN de 6 números'); await expect(casillas.nth(0)).toHaveClass('sigue');
  await page.keyboard.type('48'); await expect(page.locator('.pin-puntos i.lleno')).toHaveCount(2); await expect(casillas.nth(2)).toHaveClass('sigue'); await expect(page.locator('.pin-puntos')).toHaveAttribute('aria-label', '2 de 6 números');
  await page.locator('.pin-tecla.borrar').click(); await expect(page.locator('.pin-puntos i.lleno')).toHaveCount(1);
  await page.keyboard.type('00000'); await expect(page.locator('.pin-error')).toContainText('PIN incorrecto'); await expect(page.locator('.pin-puntos')).toHaveClass(/mal/); await expect(page.locator('.pin-guia')).toHaveCount(0);
  await page.keyboard.type('4'); await expect(page.locator('.pin-puntos')).not.toHaveClass(/mal/); await expect(page.locator('.pin-guia')).toBeVisible();
  await page.keyboard.type('82917'); await expect(page.locator('#app')).toContainText('Hola, David');
  // Ya adentro, la página recupera su ancho y su fondo de siempre
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgb(255, 255, 255)');
});
