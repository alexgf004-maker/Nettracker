// Control de casos, "Mis pendientes": cuántos informes, presupuestos, remediciones y cierres faltan, y cuáles. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const p = fecha => ({ fecha, por: 'P' }); const hitos = (o, mas = {}) => ({ ft: { solucion: { hitos: Object.fromEntries(Object.entries(o).map(([k, f]) => [k, p(f)])), ...mas } } });
// FT: medidos el 1/8 (día 53 de 90) salvo que se diga otra cosa
const FT = {
  901: {}, // inspección, y sin subir
  902: hitos({ inspeccion: '2026-08-16', subida: '2026-08-12' }), 903: { ...hitos({ inspeccion: '2026-08-16' }), estudio: { memo: { codigo: 'CPT I-903-2026' } } },
  904: hitos({ inspeccion: '2026-08-16', memoFirmado: '2026-08-20', memoEnviado: '2026-08-21' }),
  905: hitos({ memoAprobado: '2026-08-30' }, { trabajo: 'mayor' }), 906: hitos({ memoAprobado: '2026-08-30', pttoSolicitado: '2026-09-01' }, { trabajo: 'mayor' }), 907: hitos({ pttoSolicitado: '2026-09-01', pttoRecibido: '2026-09-20' }, { trabajo: 'mayor' }),
  908: hitos({ memoAprobado: '2026-08-30' }, { trabajo: 'menor' }), 909: hitos({ memoAprobado: '2026-08-30', ejecSolicitada: '2026-09-02' }, { trabajo: 'menor' }), 910: hitos({ ejecutado: '2026-09-15' }),
  911: { ft: { remedicion: { normalizado: true, fecha: '2026-09-18', codigo: 'RE2N2026911' } } }, 912: { ft: { remedicion: { normalizado: true, fecha: '2026-09-18' }, solucion: { hitos: { remCargada: p('2026-09-20') } } } },
  913: { ft: { remedicion: { normalizado: true, fecha: '2026-09-18' }, solucion: { hitos: { remCargada: p('2026-09-20'), correoDT: p('2026-09-21') } } } }, // cerrado: no sale
  914: hitos({ memoEnviado: '2026-08-21' }, { estado: 'Elaboración de PTTO' }), 915: hitos({ inspeccion: '2026-08-16', subida: '2026-08-12' }, { estado: 'Espera' }), 916: hitos({}, { estado: 'Remidiendo' }),
  917: {}, // penalizado, sin inspección
};
const datos = () => {
  const d = { ...fixture, campanas: {}, reclamos: {}, analizadores: {} };
  Object.entries(FT).forEach(([n, mas]) => {
    d.reclamos[`RE-N2026${n}`] = { codigo: `RE1N2026${n}`, nombre: `USUARIO ${n}`, area: 'CPT BT', recibido: '2026-07-28', lat: 13.6, lng: -89.2, ...mas }; const f = n === '917' ? ['2026-06-01', '2026-06-09'] : ['2026-08-01', '2026-08-09'];
    d.analizadores[`a${n}`] = { serie: 'SN-9', modelo: '', lugar: 'X', caso: `RE1N2026${n}`, fechaInstalacion: f[0], fechaRetiro: f[1], retirado: true, fechaRetiroReal: f[1], areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaRegistro: f[0],
      analisisReclamo: { fecha: f[1], por: 'P', resultado: { tension: { estado: 'FUERA DE TOLERANCIA', febNoPer: 0.2 } } } };
  });
  // Dos sin analizar todavía: uno sin instalar y otro en campo
  d.reclamos['RE-N2026918'] = { codigo: 'RE1N2026918', nombre: 'USUARIO 918', area: 'CPT BT', recibido: '2026-09-20' }; d.reclamos['RE-N2026919'] = { codigo: 'RE1N2026919', nombre: 'USUARIO 919', area: 'CPT BT', recibido: '2026-09-10' };
  d.analizadores.a919 = { serie: 'SN-8', modelo: '', lugar: 'X', caso: 'RE1N2026919', fechaInstalacion: '2026-09-12', fechaRetiro: '2026-09-20', areaInstalacion: 'CPT BT', fechaRegistro: '2026-09-12' };
  return d;
};
const abrir = async (page, ancho = 384) => { await page.setViewportSize({ width: ancho, height: ancho > 1000 ? 900 : 832 }); app = await abrirApp(page, { datos: datos() }); await cerrarAlerta(page); await page.evaluate(() => { setAreaFiltro('CPT BT'); switchTab('control'); }); };
const ver = async (page, k) => { await page.locator(`.eta-caja [data-etapa=${k}]`).click(); return page.locator('.eta-lista'); };

test('Mis pendientes: cada caso sale en la etapa que le falta', async ({ page }) => {
  await abrir(page); const r = await page.evaluate(async () => {
    const o = {}; for (const b of [...document.querySelectorAll('.eta-caja button')].map(b => b.dataset.etapa)) { verEtapaControl(b); o[b] = [...document.querySelectorAll('.eta-lista .ctl-fila')].map(f => f.dataset.codigo.slice(-3)).sort().join(' '); } return o;
  });
  expect(r).toEqual({ instalar: '918', retirar: '919', subir: '901 917', inspeccion: '901 917', informe: '902', enviar: '903', pedir: '905', fne: '908', remedir: '910', subirRem: '911', cierre: '912', delsur: '904', ptto: '906 914', pttoAprob: '907', ejecucion: '909', remidiendo: '916', espera: '915' });
});

test('Mis pendientes: se toca un número y salen esos casos, con lo que se sabe de cada uno', async ({ page }) => {
  await abrir(page); const caja = page.locator('.eta-caja'); await expect(caja.first()).toContainText('Te toca a ti'); await expect(caja.nth(1)).toContainText('Esperas respuesta'); await page.waitForTimeout(700); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/eta-1.png` });
  let l = await ver(page, 'ptto'); await expect(l.locator('h2')).toHaveText('Presupuestos por recibir'); await expect(l.locator('.ctl-fila')).toHaveCount(2); await expect(l).toContainText('pedido el 1/9'); await expect(l).toContainText('Sin fecha de cuándo se pidió'); await expect(l).toBeInViewport();
  await expect(page.locator('.eta-caja [data-etapa=ptto]')).toHaveAttribute('aria-pressed', 'true'); await page.waitForTimeout(700); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/eta-2.png` });
  l = await ver(page, 'inspeccion'); await expect(l.locator('.eta-t')).toContainText('1 penalizado'); await expect(l.locator('.ctl-fila').first()).toContainText('RE1N2026917'); await expect(l.locator('.ctl-fila').nth(1)).toContainText('También falta subir la medición'); await page.waitForTimeout(700); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/eta-3.png` });
  l = await ver(page, 'fne'); await expect(l).toContainText('Falta la RI'); l = await ver(page, 'espera'); await expect(l).toContainText('Iba por: informes por hacer');
  // La lista completa por urgencia sigue a un toque; al buscar, también
  await page.getByRole('button', { name: /Ver todos los casos/ }).click(); await expect(page.locator('.eta-lista')).toHaveCount(0); await expect(page.locator('.ctl-grupo[data-grupo=pasados]')).toContainText('RE1N2026917');
  await ver(page, 'cierre'); await page.locator('#ctl-buscar').fill('USUARIO 913'); await expect(page.locator('.eta')).toHaveCount(0); await expect(page.locator('.ctl-fila')).toHaveCount(1);
});

test('Mis pendientes en la compu: las dos cajas al lado y nada se sale', async ({ page }) => {
  await abrir(page, 1440); const [a, b] = await page.locator('.eta-caja').evaluateAll(l => l.map(e => e.getBoundingClientRect().toJSON())); expect(a.top).toBe(b.top); expect(b.left).toBeGreaterThan(a.right);
  await ver(page, 'ejecucion'); await expect(page.locator('.ctl-cols')).toBeVisible(); await page.waitForTimeout(700); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/eta-4.png` });
  for (const w of [1440, 1024, 768, 320]) { await page.setViewportSize({ width: w, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(await page.locator('.eta-caja button span').evaluateAll(l => l.filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent))).toEqual([]); }
});
