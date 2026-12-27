// Inicio ("Accesos"): el paisaje bajito, los accesos con su número y lo urgente en tarjetas, en todos los tamaños
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores, 'errores de JavaScript en la página').toEqual([]); app = null; });

const TAMANOS = [[320, 640], [360, 740], [390, 844], [768, 1024], [844, 390], [1024, 768], [1366, 768], [1920, 1080]];
const revisar = page => page.evaluate(() => {
  const c = e => e.getBoundingClientRect(); const mal = []; const todos = q => [...document.querySelectorAll(q)];
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) mal.push('la página se desliza de lado');
  const cab = c(document.querySelector('header')), p = c(document.querySelector('.ini-paisaje')), a = c(document.querySelector('.ini-accesos')); const visto = a.top - p.top;
  if (visto > 95) mal.push(`paisaje alto: ${visto}`); if (Math.abs(p.top - cab.bottom) > 1) mal.push('el paisaje no llega al encabezado');
  for (const e of todos('.ini-paisaje h1, .ini-paisaje small')) if (c(e).bottom > a.top) mal.push('el saludo queda tapado');
  const poste = todos('.ini-paisaje rect').reduce((m, e) => (c(e).width < 100 ? Math.min(m, c(e).left) : m), 1e9); const r = document.createRange(); for (const e of todos('.ini-paisaje h1, .ini-paisaje small')) { r.selectNodeContents(e); if (c(r).right > poste) mal.push('el dibujo toca el saludo'); }
  for (const e of todos('.ini-acceso')) { r.selectNodeContents(e.lastChild); if (c(r).left < c(e).left - 4 || c(r).right > c(e).right + 4) mal.push(`cortado: ${e.textContent}`); if (c(e).height < 44) mal.push('acceso bajo'); }
  const t = todos('.ini-tarjetas > *'); t.forEach((e, i) => { const s = t[i + 1]; if (s && c(s).top < c(e).bottom - 1 && c(s).left < c(e).right - 1) mal.push('tarjetas encimadas'); });
  for (const e of todos('.ini-tarjeta')) { if (c(e).width > c(document.querySelector('.ini-urge')).width + 1) mal.push(`tarjeta ancha: ${c(e).width}`); const b = c(e.querySelector('.ini-btn')); if (!b.height || b.right > c(e).right) mal.push('botón fuera de su tarjeta'); }
  return mal;
});

test('inicio: accesos con su número y tarjetas de lo urgente, sin nada cortado ni encimado', async ({ page }) => {
  const datos = JSON.parse(JSON.stringify(fixture));
  Object.assign(datos.analizadores, { u1: { serie: 'SN-901', caso: 'CR1O2026301', lugar: 'HOTEL DE PRUEBA CON UN NOMBRE MUY LARGO', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-08', areaInstalacion: 'CPT MT' }, u2: { serie: 'SN-902', caso: 'CR1O2026302', lugar: 'Taller Dos', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'CPT BT' } });
  app = await abrirApp(page, { datos }); await cerrarAlerta(page); await page.getByRole('button', { name: 'Ambas', exact: true }).click();
  expect(await page.locator('.ini-tarjetas > *').count()).toBeGreaterThan(1);
  for (const [width, height] of TAMANOS) { await page.setViewportSize({ width, height }); await page.evaluate(() => scrollTo(0, 0)); expect(await revisar(page), `en ${width}x${height}`).toEqual([]); }
  // El número dice cuántos hay y el acceso lo lee completo; donde no se cuenta nada no sale número
  await expect(page.locator('.ini-acceso', { hasText: 'Midiendo' })).toHaveAttribute('aria-label', /^\d+ mediciones en campo$/); await expect(page.locator('.ini-acceso', { hasText: 'Equipos' }).locator('b')).toHaveCount(0);
  await page.locator('.ini-acceso', { hasText: 'Equipos' }).click(); expect(await page.evaluate(async () => (await import('/js/state.js')).state.tab)).toBe('inventario');
  await page.evaluate(() => switchTab('dashboard')); await page.locator('.ini-acceso', { hasText: 'Instalar' }).click(); await expect(page.locator('.inicio')).toHaveCount(0);
});

test('inicio: abrir una tarjeta con muchos no estira las demás; su lista sale debajo y se abre una a la vez', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); const datos = JSON.parse(JSON.stringify(fixture)); const inst = (n, fin) => { datos.analizadores['x' + n] = { serie: 'SN-9' + n, caso: 'CR1O2026' + (400 + n), lugar: 'Lugar ' + n, fechaInstalacion: '2026-09-01', fechaRetiro: fin, areaInstalacion: 'CPT MT' }; };
  for (let i = 10; i < 35; i++) inst(i, '2026-09-15'); inst(40, '2026-09-23'); inst(41, '2026-09-23');
  app = await abrirApp(page, { datos }); await cerrarAlerta(page);
  const altos = () => page.locator('.ini-tarjetas > *').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().height))); const antes = await altos(); expect(Math.max(...antes)).toBeLessThan(260);
  const vencidos = page.locator('.ini-tarjeta[data-tarea="vencido-retiro"]'), deHoy = page.locator('.ini-tarjeta[data-tarea="hoy-retiro"]');
  await vencidos.click(); await expect(page.locator('.ini-lista .ini-item')).toHaveCount(25); expect(await altos()).toEqual(antes); expect(await revisar(page)).toEqual([]);
  await deHoy.click(); await expect(page.locator('.ini-lista')).toHaveCount(1); await expect(page.locator('.ini-lista .ini-item')).toHaveCount(2); expect(await altos()).toEqual(antes);
  await page.locator('.ini-lista').getByRole('button', { name: 'Cerrar' }).click(); await expect(page.locator('.ini-lista')).toHaveCount(0);
});
