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

test('Versión nueva recién bajada: entra sola si nadie ha tocado nada; si ya se está usando, solo avisa, y nunca se queda recargando', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 }); app = await abrirApp(page); await page.reload(); await expect(page.locator('#app')).toContainText('Hola, David');
  const llega = juego => page.evaluate(j => { window.estaVentana = true; navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'version-nueva', juego: j } })); }, juego); const sigue = () => page.evaluate(() => !!window.estaVentana).catch(() => null);
  await llega('cpt-app-1'); await expect.poll(sigue).toBe(false); await expect(page.locator('#app')).toContainText('Hola, David');
  await llega('cpt-app-1'); await expect(page.locator('#franja-conexion')).toContainText('Hay una versión nueva'); expect(await sigue()).toBe(true); // la misma otra vez: ya no recarga
  await page.reload(); await expect(page.locator('#app')).toContainText('Hola, David'); await page.keyboard.press('Shift'); await llega('cpt-app-2'); await expect(page.locator('#franja-conexion')).toContainText('Hay una versión nueva'); expect(await sigue()).toBe(true);
});

test('Lo que se calcula varias veces en un mismo dibujo se recuerda solo durante ese dibujo', async ({ page }) => {
  app = await abrirApp(page);
  const r = await page.evaluate(async () => {
    const { conMemoria, recordada } = await import('/js/domain/memoria.js'); let n = 0; const lista = recordada((a, b) => { n++; return [a.v, b]; }); const o = { v: 1 }; const r = {};
    r.igual = conMemoria(() => { const x = lista(o, 2); x.push('mío'); return lista(o, 2); }); r.una = n; conMemoria(() => { lista(o, 2); lista(o, 3); lista({ v: 1 }, 2); }); r.distintas = n; o.v = 9; r.despues = conMemoria(() => lista(o, 2)); lista(o, 2); lista(o, 2); r.fuera = n;
    try { conMemoria(() => { throw new Error('x'); }); } catch (e) { /* se suelta aunque falle */ } o.v = 5; r.trasFallo = lista(o, 1); return r;
  });
  expect(r).toEqual({ igual: [1, 2], una: 1, distintas: 4, despues: [9, 2], fuera: 7, trasFallo: [5, 1] });
});
