// Lista de Reclamos: la remedición se dice en la tarjeta (con el código del reclamo) y se filtra por el mes en que llegó
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');
const F = process.env.FOTOS;
const med = (caso, ini, ret, feb, mas = {}) => ({ serie: 'SN-1', caso, lugar: 'Usuario', fechaInstalacion: ini, horaInstalacion: '09:00', fechaRetiro: ret, areaInstalacion: 'CPT BT', areaBeneficiaria: 'CPT BT', fechaRegistro: ini,
  ...(feb === undefined ? {} : { retirado: true, fechaRetiroReal: ret }), ...(feb == null ? {} : { analisisReclamo: { fecha: ret, resultado: { tension: { febNoPer: feb, estado: feb > 0.05 ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA' } } } }), ...mas });
const re = (n, mes, nombre, recibido, mas = {}) => ({ codigo: `RE1${mes}20269${n}`, nombre, area: 'CPT BT', recibido, lat: 13.7, lng: -89.2, ...mas });
const visto = f => ({ solucion: { hitos: { inspeccion: { fecha: f, por: 'P' } } } });
const reclamos = {
  'RE-92026901': re('01', 9, 'TIENDA LA ESPIGA', '2026-09-05', { ft: visto('2026-09-20') }),
  'RE-92026902': re('02', 9, 'PANADERIA EL SOL', '2026-09-20'),
  'RE-82026903': re('03', 8, 'TALLER LA PRUEBA', '2026-08-03', { ft: visto('2026-08-15') }),
  'RE-82026904': re('04', 8, 'MOLINO SAN JUAN', '', { ft: { ...visto('2026-08-15'), remedicion: { normalizado: true, fecha: '2026-09-01', codigo: 'RE282026904' } } }),
};
const hecho = { informeEntregado: { fecha: '2026-08-20', por: 'P' } };
const analizadores = {
  a: med('RE192026901', '2026-09-05', '2026-09-13', 0.0612), b: med('RE292026901', '2026-09-21', '2026-09-29'),
  c: med('RE182026903', '2026-08-03', '2026-08-11', 0.08, hecho), d: med('RE282026903', '2026-09-01', '2026-09-09', 0.01),
  e: med('RE182026904', '2026-08-04', '2026-08-12', 0.07, hecho), f: med('RE282026904', '2026-09-01', '2026-09-09', 0),
};
async function abrir(page, mas = {}) {
  const app = await abrirApp(page, { datos: { ...fixture, campanas: {}, analizadores, reclamos, ...mas } }); await cerrarAlerta(page);
  await page.evaluate(() => { setAreaFiltro('CPT BT'); switchTab('reclamos'); }); return app;
}
const tarjeta = (page, t) => page.locator('.rec-card', { hasText: t });
const pasos = c => c.locator('.rec-p').evaluateAll(l => l.map(p => `${p.querySelector('.rec-pt').textContent}${p.classList.contains('ok') ? ' ok' : p.classList.contains('act') ? ' act' : ''} ${p.querySelector('small').textContent}`.trim()));

test('La tarjeta conserva el código del reclamo y dice que se está remidiendo, con los pasos de la remedición', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page);
  const c = tarjeta(page, 'TIENDA LA ESPIGA');
  await expect(c.locator('.rec-l1 b')).toHaveText('RE192026901'); await expect(c.locator('.rec-bd')).toHaveText('Remidiendo'); await expect(c.locator('.rec-de')).toHaveText('Remedición 1, código RE292026901');
  expect(await pasos(c)).toEqual(['Instalada ok 21/9', 'Retirada act 29/9', 'Analizada —', '¿Se normalizó?']); // nada dice que el informe esté hecho
  await expect(c.locator('.rec-plazo')).toHaveText('Día 18 de 90'); await expect(c.locator('.rec-res')).toHaveText('Inicial FT 6.12 %'); await expect(c.locator('.rec-falta')).toHaveText('Falta el informe de la medición inicial, límite 30/9');
  if (F) await page.waitForTimeout(900); if (F) await page.screenshot({ path: `${F}/rem-lista.png` });
  // Ya analizada: dice cómo salió. Cerrado con la remedición: los pasos completos
  const d = tarjeta(page, 'TALLER LA PRUEBA'); await expect(d.locator('.rec-bd')).toHaveText('Remedición DT'); expect((await pasos(d)).at(-1)).toBe('¿Se normalizó? act'); await expect(d.locator('.rec-res')).toContainText('Remedición 1 DT 1.00 %');
  await page.evaluate(() => setRecFiltro('cerrados')); const x = tarjeta(page, 'MOLINO SAN JUAN'); await expect(x.locator('.rec-l1 b')).toHaveText('RE182026904'); expect((await pasos(x)).at(-1)).toBe('Se normalizó ok');
  // Sin remedición, la tarjeta de siempre
  await page.evaluate(() => setRecFiltro('abiertos')); const s = tarjeta(page, 'PANADERIA EL SOL'); await expect(s.locator('.rec-de')).toHaveCount(0); expect((await pasos(s)).map(t => t.split(' ')[0])).toEqual(['Recibido', 'Instalado', 'Retirado', 'Analizado', 'Informe']);
  const an = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); expect(an[0]).toBeLessThanOrEqual(an[1]);
});

test('Al abrirlo sigue el código del reclamo y lo que toca es retirar la remedición, sin olvidar el informe inicial', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); const app = await abrir(page); await tarjeta(page, 'TIENDA LA ESPIGA').click();
  const cab = page.locator('.exped'); await expect(cab).toContainText('RE192026901, CPT BT'); await expect(page.locator('.cft-plazo')).toContainText('6.12 %, remidiendo');
  const s = page.locator('.cft-sigue'); await expect(s.locator('h2')).toHaveText('Retirar la remedición'); await expect(s).toContainText('RE292026901 está en campo desde el 21/09/2026'); await expect(s.locator('.exped-tambien')).toContainText('Falta el informe de la medición inicial: vence en 7 días, el 30/09/2026');
  if (F) await page.waitForTimeout(900); if (F) await page.screenshot({ path: `${F}/rem-caso.png` });
  await s.getByRole('button', { name: 'Marcar entregado el informe de RE192026901' }).click(); await expect(s.locator('.exped-tambien')).toHaveCount(0);
  expect((await app.escrituras()).some(([, r, v]) => r === 'analizadores/a' && !!v?.informeEntregado)).toBe(true);
  // El estudio (y su memo) llevan el código del reclamo, no el de la remedición
  await page.evaluate(() => estudioReclamo('RE-92026901')); await expect(page.locator('.cft-tit')).toContainText('RE192026901');
});

test('Si el informe inicial vence antes que el retiro, el informe va primero', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page, { reclamos: { ...reclamos, 'RE-92026901': { ...reclamos['RE-92026901'], ft: visto('2026-09-14') } } });
  await tarjeta(page, 'TIENDA LA ESPIGA').click(); await expect(page.locator('.cft-sigue h2')).toHaveText('Entregar el informe'); await expect(page.locator('.exped-tambien')).toHaveCount(0);
});

test('Filtro por mes: el de recibido (o el del código), y ni los conteos ni una búsqueda nueva dejan nada escondido', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page);
  const m = page.locator('.rec-meses'); const n = page.locator('.rec-card'); await expect(m.locator('button')).toHaveText(['Todos 3', 'Septiembre 2', 'Agosto 1']); await expect(n).toHaveCount(3);
  await m.getByRole('button', { name: 'Septiembre' }).click(); await expect(n).toHaveCount(2); await expect(m.locator('.active')).toHaveText('Septiembre 2'); await expect(tarjeta(page, 'TALLER LA PRUEBA')).toHaveCount(0);
  await page.locator('.hero-kpi', { hasText: 'Abiertos' }).click(); await expect(n).toHaveCount(3);
  await m.getByRole('button', { name: 'Septiembre' }).click(); await page.locator('#rec-buscar').pressSequentially('2026'); await expect(n).toHaveCount(4); await expect(m.locator('button')).toHaveText(['Todos 4', 'Septiembre 2', 'Agosto 2']); // el que no tiene fecha va por su código
  await m.getByRole('button', { name: 'Agosto' }).click(); await expect(page.locator('.ctl-resultados')).toContainText('2 reclamos con "2026"'); await expect(n).toHaveCount(2);
  await page.locator('#rec-buscar').fill('SOL'); await expect(n).toHaveCount(1); // en agosto no hay ninguno: se ve igual
});
