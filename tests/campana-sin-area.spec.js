// Una campaña con algo marcado antes de traerle casos quedaba sin mes ni área, y sus casos no salían en ninguna lista
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app; test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const clave = '2026-05_CPT-BT'; const id = 'CR152026901';
const caso = { codigo: id, codigoEnte: id, tipo: 'CR', nombre: 'USUARIO DE PRUEBA', area: 'CPT BT', externo: { inicio: '2026-05-01' }, resultado: { medicion: 'valida', tolerancia: 'fuera', origen: 'externo', fecha: '2026-09-20' },
  ft: { compensacionDiaria: 2, antes: { estado: 'Finalizado', fecha: '2026-09-20' }, remedicion: { normalizado: true, fecha: '2026-08-10', registradoPor: 'Control general' }, solucion: { hitos: { correoDT: { fecha: '2026-08-10', por: 'Control general' } } } } };
const datos = { ...fixture, analizadores: {}, reclamos: {}, campanas: { [clave]: { entrega: { fecha: '2026-09-01', por: 'P' }, casos: { [id]: caso } } } };

test('El caso de una campaña sin área guardada sale en Seguimiento FT, en Control y en Penalizados', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos }); await cerrarAlerta(page); await page.evaluate(async () => { (await import('/js/state.js')).state.areaFiltro = 'CPT BT'; }); const pantalla = page.locator('#app');
  await page.evaluate(() => { switchTab('ft'); }); await expect(pantalla).toContainText('Cerrados (1), 1 penalizado'); await expect(pantalla).toContainText(id);
  await page.evaluate(() => { switchTab('control'); setControlBuscar('CR152026901'); }); await expect(page.locator(`.ctl-fila[data-codigo=${id}]`)).toHaveCount(1);
  await page.evaluate(() => { setControlBuscar(''); setControlVista('penalizados'); }); await expect(pantalla).toContainText('Remedición el día 101');
  // En el caso, el día en que se trajo no es el día en que salió fuera de tolerancia
  await page.evaluate(([c, i]) => abrirFT(c, i), [clave, id]); await expect(page.locator('.cft')).toContainText('CPT BT'); await expect(page.locator('.cft')).not.toContainText('20/9'); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/sin-area-caso.png` });
  const r = await page.evaluate(async c => { const { campanasCompletas, agruparCampanas } = await import('/js/domain/trabajo.js'); const g = campanasCompletas({ [c]: { casos: { X: {} } }, raro: { a: 1 } });
    return [g, agruparCampanas([], '2026-09-23', g).length, agruparCampanas([], '2026-09-23', { [c]: { ...g[c], importado: { fecha: 'x' } } }).length]; }, clave);
  expect(r).toEqual([{ [clave]: { casos: { X: {} }, anio: 2026, mes: 5, area: 'CPT BT', externa: true }, raro: { a: 1 } }, 0, 1]); // no se lista como campaña hasta que llega su listado
});
