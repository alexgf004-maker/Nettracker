// Un reclamo que el equipo lleva como FT y que la app midió: no se pierde su seguimiento. Y los plazos internos atrasados no se
// ven como si el caso ya se hubiera penalizado (datos inventados, tests/libros-traer.js)
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers'); const { mci, control } = require('./libros-traer');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const ID = 'RE-62026910'; const COD = 'RE162026910';
const inst = mas => ({ serie: 'SN-9', modelo: '', lugar: 'X', caso: COD, fechaInstalacion: '2026-06-06', fechaRetiro: '2026-06-14', retirado: true, fechaRetiroReal: '2026-06-14', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaRegistro: '2026-06-06', ...mas });
const DT = { analisisReclamo: { fecha: '2026-06-16', por: 'P', resultado: { tension: { estado: 'DENTRO DE TOLERANCIA', febNoPer: 0.01 }, flicker: 'NO CUMPLE' } } };
const abrir = async (page, mas = {}) => {
  await page.setViewportSize({ width: 384, height: 832 });
  app = await abrirApp(page, { excel: true, datos: { ...fixture, campanas: {}, reclamos: { [ID]: { codigo: COD, nombre: 'USUARIO DE PRUEBA', area: 'CPT BT', recibido: '2026-06-05', lat: 13.6, lng: -89.2 } }, analizadores: { a: inst(mas) } } });
  await cerrarAlerta(page); await page.evaluate(async () => { window.confirm = () => true; const { state } = await import('/js/state.js'); state.areaFiltro = 'CPT BT'; });
};
const foto = async (page, n) => { if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); };
const traer = async page => { await page.evaluate(() => abrirTraerCasos()); await page.setInputFiles('.tra input[type=file]', [mci, control]); await expect(page.locator('.tra')).toContainText('Lo que entra'); };
const caso = page => page.evaluate(async id => {
  const { state } = await import('/js/state.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { estadoControl } = await import('/js/domain/control.js');
  const x = todosFT(state.campanas, state.reclamos, state.records, '2026-09-23').find(f => f.id === id); return x ? [x.inicio, x.limite, estadoControl(x), x.ft?.antes?.paso || '', x.memo] : null;
}, ID);

test('Medido en la app y sin analizar: al traer los Excel entra como FT, con su memo y los pasos que ya tenía', async ({ page }) => {
  await abrir(page); expect(await caso(page)).toBeNull(); await traer(page); await expect(page.locator(`.tra-dif[data-codigo=${COD}]`)).toHaveCount(0);
  await page.getByRole('button', { name: /^Traer / }).click(); await expect.poll(() => caso(page)).not.toBeNull(); const c = await caso(page);
  expect(c.slice(0, 2)).toEqual(['2026-06-05', '2026-09-03']); expect(c[2]).toBe('Avances de obra'); expect(c[4]).toMatch(/^CPT I-/);
  await page.evaluate(id => { switchTab('reclamos'); abrirExpediente(id); }, ID); await expect(page.locator('.caso-cab')).toContainText('FT'); await expect(page.locator('.cft-sigue')).not.toContainText(/Analizar la medición|inspección|informe/i);
  await expect(page.locator('[data-paso=instalado]')).toContainText('Equipo SN-9'); await expect(page.locator('[data-paso=retirado]')).toBeVisible(); await foto(page, 'ft-traido');
  // Ya es FT: volver a traerlos no cambia nada
  await traer(page); expect(await page.evaluate(async c => { const { planVista } = await import('/js/actions/traer-casos.js'); const f = planVista().filas.find(x => x.codigo === c); return [f.que, f.comoFT]; }, COD)).toEqual(['igual', null]);
});

test('Analizado y sin salir FT: se dice que no coincide y se elige llevarlo como FT', async ({ page }) => {
  await abrir(page, DT); await traer(page); const f = page.locator(`.tra-dif[data-codigo=${COD}]`); await expect(f).toContainText('En los archivos es FT y en la app no salió FT'); await foto(page, 'ft-no-coincide');
  await f.getByRole('button', { name: 'Llevarlo como FT' }).click(); await expect.poll(() => caso(page)).not.toBeNull(); const c = await caso(page); expect(c[0]).toBe('2026-06-05'); expect(c[2]).toBe('Avances de obra'); expect(c[4]).toMatch(/^CPT I-/); await expect(f).toHaveCount(0);
});

test('Desde el expediente se lleva como FT y se puede regresar', async ({ page }) => {
  await abrir(page, DT); await page.evaluate(id => { switchTab('reclamos'); abrirExpediente(id); }, ID); const an = page.locator('[data-paso=analizado]');
  await an.getByRole('button', { name: 'Llevarlo como FT' }).click(); await expect.poll(() => caso(page)).not.toBeNull(); expect((await caso(page)).slice(0, 2)).toEqual(['2026-06-06', '2026-09-04']);
  await expect(an).toContainText('El voltaje da dentro de tolerancia; el equipo lo lleva como FT'); await an.scrollIntoViewIfNeeded(); await foto(page, 'ft-a-mano');
  await an.getByRole('button', { name: 'No es FT' }).click(); await expect.poll(() => caso(page)).toBeNull(); await expect(an.getByRole('button', { name: 'Llevarlo como FT' })).toBeVisible();
});

test('Un plazo interno atrasado va en ámbar, sin decir vencido: el rojo es del día 90', async ({ page }) => {
  await abrir(page, { fechaInstalacion: '2026-08-20', fechaRetiro: '2026-08-28', fechaRetiroReal: '2026-08-28' }); const color = l => l.evaluate(e => getComputedStyle(e).color); const AMBAR = 'rgb(169, 77, 8)';
  await page.evaluate(() => switchTab('reclamos')); const bd = page.locator('.rec-card .rec-bd'); await expect(bd).toHaveText('Inspección tocaba hace 17 días'); expect(await color(bd)).toBe(AMBAR); await expect(page.locator('.hero-kpi.alerta')).toHaveCount(0); await foto(page, 'atraso-lista');
  await page.evaluate(id => abrirExpediente(id), ID); const pl = page.locator('.cft-plazo'); await expect(pl).toContainText('Inspección atrasada 17 días'); await expect(pl).toContainText('Tocaba el 06/09/2026'); await expect(pl.locator('.cft-regla')).toHaveCount(0);
  const sub = page.locator('[data-paso=subida] .exped-urge'); await expect(sub).toHaveText('Tocaba hace 21 días'); expect(await color(sub)).toBe(AMBAR); await expect(page.locator('.exped')).not.toContainText(/venci/i); await foto(page, 'atraso-expediente');
  await page.evaluate(() => switchTab('control')); const fila = page.locator(`.ctl-fila[data-codigo="${COD}"]`); await expect(fila.locator('.ctl-cuando')).toContainText('21 días de atraso'); await expect(fila.locator('.ctl-cuando')).toContainText('tocaba el 2/9'); await fila.scrollIntoViewIfNeeded(); await foto(page, 'atraso-control');
  await page.evaluate(() => switchTab('dashboard')); await foto(page, 'atraso-inicio');
});
