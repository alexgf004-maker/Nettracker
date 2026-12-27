// Graficar un TXT recién descargado cuando no hay señal: en el teléfono, dentro de la app; en la compu, sin entrar
const { test, expect } = require('@playwright/test'); const { abrirApp, cerrarAlerta } = require('./helpers');
test.describe.configure({ timeout: 60_000 });
let app; const z = x => String(x).padStart(2, '0'); const N = 288;
const fecha = m => { const d = new Date(Date.UTC(2026, 8, 20, 0, m)); return `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:00`; };
const txt = ['Fecha y Hora,U1 [V],I1 [A]', ...Array.from({ length: N }, (_, i) => `${fecha(i * 15)},${i < 29 ? 100 : 120},5`)].join('\n'); // 29 de 288 bajo el límite
const subir = page => page.locator('.an-archivos input[type=file]').setInputFiles({ name: 'SN-1.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) });
const seVe = async page => { await expect(page.locator('#app')).toContainText('FebNoPer'); await expect(page.locator('#app')).toContainText(/10\.\d+\s?%/); await expect(page.locator('#app .graf-tiempo svg, #app svg.graf, #app .an svg').first()).toBeVisible(); };
const sinRed = page => page.addInitScript(() => { window.__SIN_RED__ = true; Object.defineProperty(navigator, 'onLine', { get: () => !window.__SIN_RED__, configurable: true }); });
test.afterEach(async () => { expect(app.errores, 'errores de JavaScript en la página').toEqual([]); });

test.describe('en el teléfono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
  test('sin señal grafica, y el análisis parcial de un reclamo se guarda y sale solo', async ({ page }) => {
    const base = require('./fixture'); const d = structuredClone(base); d.analizadores.rs = { serie: 'SN-1', caso: 'RE192026456', lugar: 'X', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-27', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-20' };
    app = await abrirApp(page, { datos: d }); await cerrarAlerta(page);
    await expect.poll(() => page.evaluate(async () => (await (await import('/js/data/boveda.js')).leer('_t'))?.valor || 0), { timeout: 15_000 }).toBeGreaterThan(0);
    await sinRed(page); await page.goto('/'); await expect(page.locator('#franja-conexion')).toContainText('Ves lo guardado', { timeout: 12_000 }); await cerrarAlerta(page);
    await page.evaluate(() => switchTab('graficar')); await subir(page); await seVe(page);
    await page.evaluate(() => { limpiarGraficar(); switchTab('reclamos'); abrirAnalisisReclamo('rs', true); }); await subir(page); await seVe(page);
    await page.evaluate(() => guardarAnalisisReclamo()); await expect(page.locator('#toast')).toContainText('Análisis parcial guardado'); await expect(page.locator('#franja-conexion')).toContainText('enviar');
    await page.evaluate(() => window.__CONECTAR__(true)); await expect.poll(async () => (await app.escrituras()).map(e => e[1])).toContain('archivosReclamo/rs/parcial');
  });
});

test('en la compu: sin señal se grafica desde "Cargando" sin ver ningún dato, y al volver la señal sigue la misma medición', async ({ page }) => {
  app = await abrirApp(page); await cerrarAlerta(page); await expect.poll(() => page.evaluate(() => localStorage.getItem('cpt_graficar'))).toBe('1');
  await sinRed(page); await page.goto('/'); await expect.poll(() => page.evaluate(() => typeof window.soloGraficar)).toBe('function');
  await page.evaluate(() => fallaArranque()); await page.getByRole('button', { name: 'Graficar un TXT sin señal' }).click(); // sale sola a los 5 s; en las pruebas el reloj está detenido
  await subir(page); await seVe(page); await expect(page.locator('nav.bottom-nav')).toHaveCount(0); await expect(page.locator('#franja-solo')).toContainText('Sin entrar solo se grafica');
  for (const w of [320, 390, 768, 1024, 1366, 1920]) { await page.setViewportSize({ width: w, height: 800 }); expect(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.querySelector('header .back-btn').getBoundingClientRect().left >= 0]), `${w}`).toEqual([true, true]); }
  await page.evaluate(() => { window.__SIN_RED__ = false; window.__CONECTAR__(true); }); await page.locator('#franja-solo').getByRole('button', { name: 'Abrir la app' }).click({ timeout: 10_000 });
  await expect(page.locator('nav.bottom-nav')).toBeVisible(); await seVe(page);
});

test('sin sesión se ofrece solo cuando no hay señal, y no a quien tiene cerrado Graficar', async ({ page }) => {
  app = await abrirApp(page, { usuario: null }); await expect(page.locator('#solo-graficar')).toHaveCount(0); // aquí nadie ha entrado
  await page.evaluate(() => localStorage.setItem('cpt_graficar', '1')); await page.goto('/'); await expect(page.locator('.perfil').first()).toBeVisible(); await expect(page.locator('#solo-graficar')).toBeHidden();
  await sinRed(page); await page.goto('/'); await page.locator('#solo-graficar').click({ timeout: 15_000 }); await subir(page); await seVe(page);
  await page.locator('header .back-btn').click(); await expect(page.locator('.perfil').first()).toBeVisible();
  await page.evaluate(() => localStorage.setItem('cpt_graficar', '0')); await page.goto('/'); await expect(page.locator('.perfil').first()).toBeVisible({ timeout: 12_000 }); await expect(page.locator('#solo-graficar')).toHaveCount(0);
});
