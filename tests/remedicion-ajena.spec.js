// Una remedición que no es del caso: no entra, se avisa y se puede quitar aunque sea la única. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');
const k = '2026-08_CPT-BT'; const f = fecha => ({ fecha, por: 'P' }); const FOTOS = process.env.FOTOS;
const ajena = { codigo: 'CR272026901', fecha: '2026-09-02', normalizado: false, registradoPor: 'P', analisis: { archivo: 'CR272026901', medicion: 'revisar', estado: 'REVISAR', detalle: 'Verificar con planilla física', registros: 745, validos: 745, ft: 0, febNoPer: null, por: 'P', fecha: '2026-09-10' } };
const caso = (n, ft = {}) => ({ codigo: `CR18202690${n}`, codigoEnte: `CR18202690${n}`, tipo: 'CR', nombre: `USUARIO ${n}`, tipoInstalacion: 'MONOFÁSICO', urbanidad: 'R', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 }, externo: { inicio: '2026-08-05' },
  ft: { sistema: f('2026-08-15'), resumen: f('2026-08-15'), solucion: { trabajo: 'menor', hitos: { inspeccion: f('2026-08-20'), memoFirmado: f('2026-08-28'), memoEnviado: f('2026-08-29'), memoAprobado: f('2026-09-10') } }, ...ft } });
async function abrir(page) {
  await page.setViewportSize({ width: 384, height: 832 });
  const app = await abrirApp(page, { datos: { ...fixture, analizadores: {}, reclamos: {}, campanas: { [k]: { anio: 2026, mes: 8, area: 'CPT BT', casos: { a: caso(1, { remedicion: ajena }), b: caso(2) } } }, archivosRemedicion: { [k]: { a: { nombre: 'CR272026901.TXT', gz: 'AAAA' } } } } });
  await cerrarAlerta(page); await page.evaluate(() => { setAreaFiltro('CPT BT'); window.__PREG__ = []; window.confirm = t => { window.__PREG__.push(t); return true; }; }); return app;
}
const verCaso = (page, id) => page.evaluate(([k, id]) => { switchTab('ft'); abrirFT(k, id); }, [k, id]);
const base = page => page.evaluate(k => window.__DB__.campanas[k].casos, k);
const sigue = page => page.locator('.cft-sigue');

test('La remedición de otro caso se avisa y se quita: el caso vuelve a pedir la RI', async ({ page }) => {
  const app = await abrir(page); await page.evaluate(() => { switchTab('control'); }); await page.getByRole('tab', { name: /^Cuadre/ }).click();
  const g = page.locator('[data-grupo=remedicion]'); await expect(g).toContainText('CR272026901 es la remedición de CR172026901'); await expect(g.locator('.cua-c')).toHaveCount(1); await g.locator('.avs-c').click();
  await expect(sigue(page)).toContainText('fotos'); const rem = page.locator('.cft-rem').first(); await expect(rem.locator('.cft-av').first()).toContainText('CR272026901 es la remedición de CR172026901, no es de este caso');
  if (FOTOS) { await rem.scrollIntoViewIfNeeded(); await page.waitForTimeout(3600); await page.screenshot({ path: `${FOTOS}/ajena.png` }); }
  await rem.getByRole('button', { name: 'Quitar la remedición CR272026901' }).click(); await expect(sigue(page).locator('h2')).toHaveText('Generar la RI');
  expect(await page.evaluate(() => window.__PREG__.at(-1))).toContain('¿Quitar la remedición CR272026901 de este caso?');
  const b = await base(page); expect(b.a.ft.remedicion).toBeFalsy(); expect(b.a.ft.solucion.hitos.memoAprobado).toBeTruthy();
  const copia = await page.evaluate(() => Object.values(window.__DB__.papelera || {}).at(-1)); expect(copia.tipo).toBe('Remedición'); expect(copia.datos.map(d => d.ruta)).toEqual([`campanas/${k}/casos/a/ft/remedicion`, `archivosRemedicion/${k}/a`]);
  if (FOTOS) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(3600); await page.screenshot({ path: `${FOTOS}/ajena-ri.png` }); }
  await page.evaluate(() => switchTab('control')); await expect(g).toHaveCount(0); expect(app.errores).toEqual([]);
});

test('Un TXT o un código de otro caso no se guardan; uno con otro nombre se pregunta', async ({ page }) => {
  await abrir(page); await verCaso(page, 'b'); await page.evaluate(() => verPasoFT('remedicion')); const toast = page.locator('.toast, #toast');
  const subir = nombre => page.getByLabel('Subir TXT de la remedición').setInputFiles({ name: nombre, mimeType: 'text/plain', buffer: Buffer.from('x') });
  await subir('CR272026901.TXT'); await expect(toast).toContainText('CR272026901 es la remedición de CR172026901, no es de este caso (CR182026902)');
  await page.locator('#cft-rem-codigo').fill('CR272026901'); await page.locator('#cft-rem-codigo').press('Tab'); await expect(page.locator('#cft-rem-codigo')).toHaveValue('');
  expect((await base(page)).b.ft.remedicion).toBeFalsy(); expect(await page.evaluate(() => window.__PREG__)).toEqual([]);
  await page.locator('#cft-rem-codigo').fill('CR282026902'); await page.locator('#cft-rem-codigo').press('Tab'); await expect.poll(async () => (await base(page)).b.ft.remedicion?.codigo).toBe('CR282026902');
  // La propia también se puede quitar, sin el aviso de que es de otro
  await expect(page.locator('.cft-rem').first()).not.toContainText('no es de este caso'); await page.getByRole('button', { name: 'Quitar la remedición CR282026902' }).first().click(); await expect.poll(async () => (await base(page)).b.ft.remedicion).toBeFalsy();
});
