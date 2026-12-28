// Tamaño en el teléfono (propuesta B): todo 15 % más chico con la escala de js/arranque.js, menos la letra
// que ya era chica, que tiene un piso (.chico en css/styles.css). Tabletas y compus, igual
const { test, expect } = require('@playwright/test'); const { abrirApp, cerrarAlerta } = require('./helpers');
const PANTALLAS = ['dashboard', 'campanas', 'reclamos', 'requerimientos', 'ft', 'control', 'red', 'firmar', 'codigos', 'agenda', 'visitas', 'instalaciones', 'inventario', 'validaciones', 'mapa', 'practica', 'carga', 'levantamiento', 'graficar', 'telefono', 'dibujar'];
const abrir = async (browser, width, height) => { const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true }); const page = await ctx.newPage(); await abrirApp(page, { usuario: 'David García' }); await cerrarAlerta(page); return [ctx, page]; };
// La letra más chica de la pantalla (los dibujos aparte)
const letra = page => page.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT); let min = 99; while (w.nextNode()) { const e = w.currentNode.parentElement; if (w.currentNode.data.trim() && e.getClientRects().length && !e.closest('svg,option,.leaflet-container')) min = Math.min(min, parseFloat(getComputedStyle(e).fontSize)); } return min; });
const mide = page => page.evaluate(() => ({ ancho: innerWidth, escala: Math.round(visualViewport.scale * 100) / 100 }));

for (const [w, h] of [[320, 568], [360, 780], [384, 832], [440, 956]]) test(`teléfono de ${w}: 15 % más chico, a lo ancho y sin nada que se salga`, async ({ browser }) => {
  const [ctx, page] = await abrir(browser, w, h); const m = await mide(page); expect(m.escala).toBe(0.85); expect(Math.abs(m.ancho - w / 0.85)).toBeLessThan(2);
  for (const t of PANTALLAS) { const r = await page.evaluate(t => { switchTab(t); const c = document.body.getBoundingClientRect(); return { sobra: document.documentElement.scrollWidth - innerWidth, margen: Math.round(innerWidth - c.width) }; }, t); expect(r, t).toEqual({ sobra: 0, margen: 0 }); expect(await letra(page), `letra en ${t}`).toBeGreaterThanOrEqual(w < 345 ? 12 : 13); }
  // Al girarlo no salta a la vista de compu (desde 1024), y al volver queda como estaba
  await page.setViewportSize({ width: h, height: w }); await expect.poll(async () => { const x = (await mide(page)).ancho; return x > h - 2 && x < 1010; }, 'ancho al girarlo, ya con la escala puesta').toBe(true);
  await page.setViewportSize({ width: w, height: h }); await expect.poll(async () => (await mide(page)).escala).toBe(0.85); await ctx.close();
});
test('en tableta queda igual', async ({ browser }) => { const [ctx, page] = await abrir(browser, 820, 1180); expect(await mide(page)).toEqual({ ancho: 820, escala: 1 }); expect(await page.evaluate(() => document.documentElement.classList.contains('chico'))).toBe(false); await ctx.close(); });
