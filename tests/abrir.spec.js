// Abrir la app rápido (js/data/sync.js y vigilarConexion en js/actions/conexion.js): se entra con lo necesario, lo demás llega
// después sin que parezca vacío, y si la conexión se queda colgada se prueba la otra vía sin esperar
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const DESPUES = ['levantamientos', 'dibujos', 'historialCargas', 'historialAccesorios', 'validaciones', 'memosEquipos'];
const datos = () => ({ ...fixture, historialCargas: { h1: { fecha: '2026-09-01', hora: '10:00', areaOrigen: 'CPT BT', total: 1, realizadoPor: 'David García', memo: 'x' } } });
const volver = async (page, antes) => { await page.addInitScript(antes); await page.reload(); };

test('Se entra sin esperar los despachos ni los memos, y mientras llegan la pantalla lo dice', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos: datos() });
  await volver(page, () => { window.__RETENER__ = ['levantamientos', 'dibujos', 'historialCargas', 'historialAccesorios', 'validaciones', 'memosEquipos']; });
  await expect(page.locator('#app')).toContainText('Hola, David'); await cerrarAlerta(page);
  // Primero se piden los nodos con los que se trabaja
  const orden = await page.evaluate(() => window.__LECTURAS__); const ultima = Math.max(...['campanas', 'reclamos', 'analizadores', 'equipos', 'bloqueos', 'config/memoBT'].map(r => orden.indexOf(r)));
  for (const r of DESPUES) expect(orden.indexOf(r)).toBeGreaterThan(ultima);
  await page.evaluate(() => switchTab('carga')); const franja = page.locator('#franja-conexion');
  await expect(franja).toContainText('Trayendo despachos y accesorios'); await expect(page.locator('#app')).toContainText('Trayendo los despachos…'); await expect(page.locator('#app')).not.toContainText('Todavía no hay despachos');
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/abrir-despachos.png` });
  // Sin saber si el caso ya tiene levantamiento no se crea otro
  const antes = (await app.escrituras()).length; await page.evaluate(async () => { const m = await import('/js/actions/levantamiento-caso.js'); m.levantarRedCaso('', '', '', { tipo: 'reclamo', clave: 'reclamo', id: 'x', codigo: 'RE192026700' }); });
  await expect(page.locator('body')).toContainText('Los levantamientos todavía están llegando'); expect((await app.escrituras()).length).toBe(antes);
  await page.evaluate(() => window.__SOLTAR__()); await expect(franja).toBeEmpty(); await expect(page.locator('#app')).not.toContainText('Trayendo los despachos…');
  expect(await page.evaluate(async () => (await import('/js/state.js')).state.historialCargas.length)).toBe(1);
});

test('Mientras carga dice en qué va: conectada pero lenta no es falta de señal', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 }); app = await abrirApp(page);
  await volver(page, () => { window.__RETENER__ = ['campanas', 'reclamos']; });
  await expect(page.locator('.loading-text')).toHaveText('Trayendo los datos, 9 de 11'); expect(await page.evaluate(() => window.__RECONEXIONES__)).toBe(0);
  await page.waitForTimeout(1200); await page.clock.setFixedTime(new Date('2026-09-23T12:00:15')); await expect(page.locator('.loading-ayuda')).toContainText('La conexión está lenta');
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/abrir-lenta.png` });
  await page.evaluate(() => window.__SOLTAR__()); await expect(page.locator('#app')).toContainText('Hola, David');
});

test('Si la conexión se queda colgada, prueba la otra vía a los 6 segundos y después cada 20', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 }); app = await abrirApp(page); const veces = () => page.evaluate(() => window.__RECONEXIONES__);
  await volver(page, () => { window.__RETENER__ = ['*']; }); await expect(page.locator('.loading-text')).toHaveText('Conectado. Trayendo los datos…');
  await page.evaluate(() => window.__CONECTAR__(false)); await expect(page.locator('.loading-text')).toHaveText('Conectando…'); await page.waitForTimeout(1200); expect(await veces()).toBe(0);
  await page.clock.setFixedTime(new Date('2026-09-23T12:00:07')); await expect.poll(veces).toBe(1); await page.waitForTimeout(1200); expect(await veces()).toBe(1);
  await page.clock.setFixedTime(new Date('2026-09-23T12:00:28')); await expect.poll(veces).toBe(2); await expect(page.locator('.loading-ayuda')).toContainText('No se han podido traer los datos');
  await page.evaluate(() => { window.__CONECTAR__(true); window.__SOLTAR__(); }); await expect(page.locator('#app')).toContainText('Hola, David');
  await page.clock.setFixedTime(new Date('2026-09-23T12:01:28')); await page.waitForTimeout(1200); expect(await veces()).toBe(2); // conectada no se toca
});
