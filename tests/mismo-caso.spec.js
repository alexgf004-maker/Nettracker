// Un reclamo que es el mismo caso que otro: se sigue en aquel, no cuenta sus 90 días aparte y se puede volver atrás. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app; test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const A = 'RE-92026803'; const B = 'RE-82026802'; const C = 'RE-92026804';
const datos = () => ({ ...fixture, analizadores: {}, instalaciones: {}, campanas: {}, reclamos: {
  [A]: { codigo: 'RE192026803', nombre: 'USUARIO REPETIDO', area: 'CPT BT', recibido: '2026-09-05', ftExterno: { por: 'David García' } },
  [B]: { codigo: 'RE182026802', nombre: 'USUARIO REPETIDO', area: 'CPT BT', recibido: '2026-08-05', ftExterno: { inicio: '2026-08-11' } },
  [C]: { codigo: 'RE192026804', nombre: 'OTRO USUARIO', area: 'CPT BT', recibido: '2026-09-06' } } });
const enControl = page => page.evaluate(async () => { const { filasControlBT } = await import('/js/actions/reportes.js'); return filasControlBT().map(f => f.x.codigoCaso || f.x.codigo).sort(); });
const cuadre = page => page.evaluate(async () => { const { state } = await import('/js/state.js'); const { cuentaMeses, revisarDatos } = await import('/js/domain/cuadre.js'); const { listaExpedientes } = await import('/js/domain/expedientes.js'); const hoy = '2026-09-23';
  const m = cuentaMeses({ expedientes: listaExpedientes(state.reclamos, [], hoy), hoy }, new Set()); return [m[0]?.ft, revisarDatos({ reclamos: state.reclamos, records: [], hoy }).flatMap(g => g.casos.map(c => c.codigo))]; });

for (const [w, h] of [[384, 832], [1366, 860]]) test(`Se marca en Datos, se sigue en el otro y se puede deshacer (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); app = await abrirApp(page, { datos: datos() }); await cerrarAlerta(page); await page.evaluate(async () => { (await import('/js/state.js')).state.areaFiltro = 'CPT BT'; });
  expect(await enControl(page)).toEqual(['RE182026802', 'RE192026803', 'RE192026804']); expect(await cuadre(page)).toEqual([2, ['RE192026803']]);
  await page.evaluate(id => { irAReclamo(id); setExpedienteVista('datos'); }, A); const campo = page.getByLabel('Es el mismo caso que'); const poner = async t => { await campo.fill(t); await campo.press('Tab'); }; const aviso = page.locator('.toast, #toast');
  await poner('RE192026999'); await expect(aviso).toContainText('Ese código no está en la app'); await poner('re1 92026803'); await expect(aviso).toContainText('Es este mismo reclamo'); await expect(campo).toHaveValue('');
  await poner('re182026802'); await expect(campo).toHaveValue('RE182026802'); expect(await page.evaluate(id => window.__DB__.reclamos[id].mismoCaso, A)).toEqual({ codigo: 'RE182026802', fecha: '2026-09-23', por: 'David García' });
  // Ya no se cuenta dos veces ni queda como dato por corregir; en el control se encuentra y dice por qué no está
  expect(await enControl(page)).toEqual(['RE182026802', 'RE192026804']); expect(await cuadre(page)).toEqual([1, []]);
  await page.evaluate(() => setExpedienteVista('recorrido')); const sigue = page.locator('.cft-sigue'); await expect(sigue).toContainText('Es el mismo caso que RE182026802'); await expect(page.locator('.cft')).toContainText('Se sigue en RE182026802'); await expect(page.getByRole('button', { name: /remedici|hacer trabajos/i })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true); if (process.env.FOTOS) { await page.waitForTimeout(3600); await page.screenshot({ path: `${process.env.FOTOS}/mismo-${w}.png` }); }
  await page.evaluate(() => { switchTab('control'); setControlBuscar('RE192026803'); }); await expect(page.locator('.ctl-fuera')).toContainText('Es el mismo caso que RE182026802: se sigue ahí');
  // No se encadenan: al que ya se sigue en otro no se le cuelga nada, y al que lleva uno no se le manda a otro
  await page.evaluate(id => { irAReclamo(id); setExpedienteVista('datos'); }, C); await poner('RE192026803'); await expect(aviso).toContainText('ya se sigue en RE182026802'); await page.evaluate(id => { irAReclamo(id); setExpedienteVista('datos'); }, B); await poner('RE192026804'); await expect(aviso).toContainText('se sigue en este');
  // De vuelta: se abre el otro caso desde aquí, y llevarlo aparte lo deja como estaba
  await page.evaluate(id => irAReclamo(id), A); await page.evaluate(() => setExpedienteVista('recorrido')); await sigue.getByRole('button', { name: 'Abrir RE182026802' }).click(); await expect(page.locator('.cft')).toContainText('RE182026802');
  await page.evaluate(id => irAReclamo(id), A); await page.evaluate(() => setExpedienteVista('recorrido')); await sigue.getByRole('button', { name: 'Llevarlo aparte' }).click(); await expect(sigue).not.toContainText('Es el mismo caso'); expect(await enControl(page)).toEqual(['RE182026802', 'RE192026803', 'RE192026804']);
});

test('Al corregir el código del otro, este sigue apuntando a él', async ({ page }) => {
  const d = datos(); d.reclamos[A].mismoCaso = { codigo: 'RE182026802', fecha: '2026-09-20', por: 'David García' }; app = await abrirApp(page, { datos: d }); await cerrarAlerta(page); await page.evaluate(id => abrirCorregirCodigo(id), B);
  await page.locator('#cc-codigo').fill('RE182026822'); await page.locator('.cc').getByRole('button', { name: 'Corregir código' }).click(); await expect(page.locator('.cc')).toHaveCount(0); expect(await page.evaluate(id => window.__DB__.reclamos[id].mismoCaso.codigo, A)).toBe('RE182026822');
});
