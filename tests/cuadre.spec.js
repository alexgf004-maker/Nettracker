// Que ningún caso falte sin decirlo: lo que no sale en el control y por qué, en qué no coinciden los archivos con la app y
// lo guardado que no cuadra. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers'); const { mci, control } = require('./libros-traer');

let app; test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const k = '2026-05_CPT-BT'; const cr = (n, resultado, mas = {}) => ({ codigo: `CR15202690${n}`, codigoEnte: `CR15202690${n}`, tipo: 'CR', nombre: `USUARIO ${n}`, resultado, ...mas });
const ft = { medicion: 'valida', tolerancia: 'fuera' }; const base = { ...fixture, analizadores: {}, reclamos: {}, instalaciones: {}, campanas: {} };
const bt = page => page.evaluate(async () => { (await import('/js/state.js')).state.areaFiltro = 'CPT BT'; });

test('En Control, buscar un caso que no lleva control dice dónde está y por qué', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 });
  app = await abrirApp(page, { datos: { ...base, campanas: { [k]: { anio: 2026, mes: 5, area: 'CPT BT', casos: { a: cr(1, ft, { externo: { inicio: '2026-07-20' } }), b: cr(2, { medicion: 'valida', tolerancia: 'dentro' }), c: cr(3, { medicion: 'fallida' }), d: cr(4, undefined) } }, '2026-05_CPT-MT': { anio: 2026, mes: 5, area: 'CPT MT', casos: { e: cr(5, ft, { externo: { inicio: '2026-07-20' } }) } } },
    reclamos: { 'RE-52026906': { codigo: 'RE152026906', nombre: 'USUARIO 6', area: 'CPT BT', medidoAntes: { inicio: '2026-05-02', informe: { fecha: '2026-05-20' } } }, 'RE-52026907': { codigo: 'RE152026907', nombre: 'USUARIO 7', ftExterno: { inicio: '2026-07-20' } } } } });
  await cerrarAlerta(page); await bt(page); await page.evaluate(() => { switchTab('control'); setControlBuscar('52026'); }); const fuera = page.locator('.ctl-fuera');
  // El reclamo sin área se ve igual; los demás dicen su motivo
  await expect(page.locator('.ctl-fila')).toHaveCount(2); await expect(page.locator('.ctl-fila[data-codigo=RE152026907]')).toHaveCount(1); await expect(fuera).toContainText('Están en la app, pero no en el control (5)');
  for (const [c, t] of [['CR152026902', 'Salió dentro de tolerancia'], ['CR152026903', 'La medición salió fallida'], ['CR152026904', 'Todavía no tiene resultado'], ['CR152026905', 'Es de CPT MT'], ['RE152026906', 'Su informe se entregó el 20/05/2026: ya terminó']]) await expect(fuera.locator(`[data-codigo=${c}]`)).toContainText(t);
  if (process.env.FOTOS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.FOTOS}/cuadre-buscar.png`, fullPage: true }); }
  await page.evaluate(() => setControlBuscar('CR152026905')); await fuera.getByRole('button').click(); await expect(page.locator('.cft')).toContainText('CR152026905');
});

test('Al traer los Excel sale lo que no coincide con la app, y no se cambia solo', async ({ page }) => {
  const plan = p => p.evaluate(async () => { const { planVista } = await import('/js/actions/traer-casos.js'); return planVista().filas.map(f => [f.codigo, f.fase, f.ft, f.inicio, f.compensacion]); });
  app = await abrirApp(page, { excel: true, datos: base }); await cerrarAlerta(page); await bt(page); await page.evaluate(() => abrirTraerCasos()); await page.setInputFiles('.tra input[type=file]', [mci, control]); await expect(page.locator('.tra')).toContainText('Lo que entra'); await expect(page.locator('.tra-dif')).toHaveCount(0);
  const l = await plan(page); const activo = l.find(([c, f, , i]) => c.startsWith('CR') && f === 'activo' && i); const cerrado = l.find(([c, f]) => c.startsWith('CR') && f === 'cerrado'); expect(activo && cerrado).toBeTruthy();
  await page.evaluate(async ([[a], [b]]) => { const { state } = await import('/js/state.js'); const mes = c => Number({ O: 10, N: 11, D: 12 }[c[3]] || c[3]); const caso = (c, mas) => ({ codigo: c, codigoEnte: c, tipo: 'CR', nombre: 'X', ...mas });
    state.campanas = { ...state.campanas, uno: { anio: 2026, mes: mes(a), area: 'CPT BT', casos: { [a]: caso(a, { resultado: { medicion: 'valida', tolerancia: 'dentro' } }) } }, dos: { anio: 2026, mes: mes(b), area: 'CPT BT', casos: { [b]: caso(b, { externo: { inicio: '2026-01-02' }, resultado: { medicion: 'valida', tolerancia: 'fuera' } }) } } }; (await import('/js/views/render.js')).render(); }, [activo, cerrado]);
  const dif = c => page.locator(`.tra-dif[data-codigo=${c}]`); await expect(dif(activo[0])).toContainText('En los archivos es FT y en la app salió dentro de tolerancia'); await expect(dif(cerrado[0])).toContainText('En los archivos ya cerró y en la app sigue abierto'); await expect(page.locator('.tra-dif')).toHaveCount(2);
  if (process.env.FOTOS) { await page.setViewportSize({ width: 384, height: 832 }); await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.FOTOS}/cuadre-traer.png` }); }
});

test('Lo guardado que no cuadra: repetidos, sin código, en otra campaña, fechas, cierres y mediciones sin caso', async ({ page }) => {
  app = await abrirApp(page, { datos: base }); const r = await page.evaluate(async ([k, casos]) => {
    const { revisarDatos, diferencias } = await import('/js/domain/cuadre.js'); const hoy = '2026-09-23';
    const g = revisarDatos({ hoy, campanas: { [k]: { anio: 2026, mes: 5, area: 'CPT BT', casos }, '2026-06_CPT-BT': { anio: 2026, mes: 6, area: 'CPT BT', externa: true, casos: { z: { ...casos.ok, externo: { inicio: '2026-07-01' } } } } },
      reclamos: { a: { nombre: 'SIN CODIGO', ft: {} }, 'RE-52026906': { codigo: 'RE152026906', area: 'CPT BT' } },
      records: [{ id: 'i1', caso: 'CR152026999', serie: 'S1', fechaInstalacion: '2026-05-09' }, { id: 'i2', caso: 'CR252026901', serie: 'S2', fechaInstalacion: '2026-08-09' }, { id: 'i3', caso: 'CR162026999', serie: 'S3', fechaInstalacion: '2026-06-09' }, { id: 'i4', caso: 'RE252026906', serie: 'S4', fechaInstalacion: '2026-08-09' }, { id: 'i5', caso: 'RE152026950', serie: 'S5', fechaInstalacion: '2026-08-09' }] });
    const x = { cerrado: true, inicio: '2026-05-02', ft: { compensacionDiaria: 2 } }; const c = { fase: 'activo', ft: true, tipo: 'campana', inicio: '2026-05-01', compensacion: 3 };
    return [g.map(y => [y.k, y.casos.map(z => [z.codigo, z.texto])]), diferencias(c, { clave: k, c: {} }, x), diferencias(c, { clave: k, c: {} }, null), diferencias({ ...c, fase: 'fuera' }, { clave: k, c: {} }, x), revisarDatos({ hoy })];
  }, [k, { ok: cr(1, ft, { externo: { inicio: '2026-07-01' } }), fin: cr(2, ft, { externo: { inicio: '2026-07-01' }, ft: { solucion: { estado: 'Finalizado' } } }), tarde: cr(3, ft, { externo: { inicio: '2026-12-01' } }), sin: cr(4, ft), antes: cr(5, ft, { externo: { inicio: '2026-07-01' }, ft: { remedicion: { normalizado: true, fecha: '2026-06-01' } } }) }]);
  expect(r[0]).toEqual([
    ['oculto', [['a', 'No tiene código']]], ['repetido', [['CR152026901', 'Este está en Mayo 2026, traído del Excel'], ['CR152026901', 'Este está en Junio 2026, traído del Excel']]], ['campana', [['CR152026901', 'Su código es de Mayo 2026 y está en Junio 2026']]],
    ['cierre', [['CR152026902', 'Se marcó Finalizado y falta decir si la remedición se normalizó']]],
    ['fecha', [['CR152026903', 'Los 90 días empiezan el 01/12/2026, que todavía no llega'], ['CR152026904', 'No tiene fecha de inicio: no se cuentan los 90 días'], ['CR152026905', 'La remedición (01/06/2026) es de antes del inicio (01/07/2026)']]],
    ['suelta', [['CR152026999', 'Equipo S1, instalado el 09/05/2026'], ['RE152026950', 'Equipo S5, instalado el 09/08/2026']]],
  ]);
  expect(r[1]).toEqual(['En los archivos sigue abierto y en la app ya cerró', 'Los 90 días empiezan el 01/05/2026 en los archivos y el 02/05/2026 en la app', 'La compensación diaria es $3.00 en los archivos y $2.00 en la app']); expect(r.slice(2)).toEqual([[], [], []]);
});

test('Cuadre: los FT de cada mes contra el control, lo que hay que corregir, y se corrige desde ahí', async ({ page }) => {
  const foto = async n => { if (process.env.FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.FOTOS}/${n}.png`, fullPage: true }); } };
  const ext = inicio => ({ externo: { inicio } }); const c5 = cr(5, ft, ext('2026-07-20')); await page.setViewportSize({ width: 384, height: 832 });
  app = await abrirApp(page, { datos: { ...base, campanas: { [k]: { anio: 2026, mes: 5, area: 'CPT BT', casos: { a: cr(1, ft, ext('2026-07-20')), b: cr(2, { medicion: 'valida', tolerancia: 'dentro' }), c: cr(3, { medicion: 'fallida' }), d: cr(4, ft, { externo: { inicio: '2026-12-20' } }) } },
    '2026-06_CPT-BT': { anio: 2026, mes: 6, area: 'CPT BT', externa: true, casos: { CR152026901: cr(1, ft, ext('2026-07-21')), CR162026905: { ...c5, codigo: 'CR162026905', codigoEnte: 'CR162026905' } } }, '2026-05_CPT-MT': { anio: 2026, mes: 5, area: 'CPT MT', casos: { m: cr(9, ft, ext('2026-07-20')) } } },
  reclamos: { 'RE-52026906': { codigo: 'RE152026906', nombre: 'USUARIO 6', area: 'CPT BT', ftExterno: { inicio: '2026-07-20' } }, 'RE-52026907': { ft: { notas: [{ fecha: '2026-09-01', texto: 'x' }] } } } } });
  await cerrarAlerta(page); await bt(page); await page.evaluate(() => { window.confirm = t => { window.__PREG__ = t; return true; }; switchTab('control'); }); const pest = page.getByRole('tab', { name: /^Cuadre/ }); await expect(pest).toHaveText('Cuadre 4'); await pest.click();
  const filas = () => page.locator('.cua-t tbody tr').evaluateAll(l => l.map(t => [...t.children].slice(0, 4).map(x => x.innerText.replace(/\s+/g, ' ').trim()).concat(t.children[4].innerText.trim())));
  expect(await filas()).toEqual([['Junio', '–', '2', '2', 'Cuadra'], ['Mayo', '3', '2', '2', 'Cuadra'], ['Reclamos', '1', '1', '1', 'Cuadra']]); await expect(page.locator('.cua')).toContainText('Los 5 casos FT están en el control');
  expect(await page.locator('.cua [data-grupo]').evaluateAll(l => l.map(g => [g.dataset.grupo, g.querySelectorAll('.cua-c').length]))).toEqual([['oculto', 1], ['repetido', 2], ['campana', 1], ['fecha', 1]]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await foto('cuadre-cel'); await page.setViewportSize({ width: 1366, height: 860 }); await foto('cuadre-pc'); await page.setViewportSize({ width: 384, height: 832 });
  // El que quedó a medias no se puede abrir, pero sí quitar; el repetido traído también. Queda copia
  const db = r => page.evaluate(x => x.split('/').reduce((o, y) => o?.[y], window.__DB__), r); const oculto = page.locator('[data-grupo=oculto]'); await expect(oculto.locator('.ic-chevron-right')).toHaveCount(0); await oculto.getByRole('button', { name: 'Quitar' }).click(); await expect(oculto).toHaveCount(0); expect(await db('reclamos/RE-52026907') ?? null).toBeNull();
  await page.locator('[data-grupo=repetido] .cua-c').last().getByRole('button', { name: 'Quitar CR152026901' }).click(); expect(await page.evaluate(() => window.__PREG__)).toBe('¿Quitar CR152026901 de la campaña de Junio 2026? Se va con sus pasos y sus notas. Queda una copia en Eliminados.'); await expect(page.locator('[data-grupo=repetido]')).toHaveCount(0); expect(await db(`campanas/${k}/casos/a/codigo`)).toBe('CR152026901'); expect(Object.values(await db('papelera')).map(x => x.tipo).sort()).toEqual(['Caso', 'Reclamo']);
  // La fecha imposible se corrige en el caso y deja de salir
  await page.locator('[data-grupo=fecha]').getByRole('button').click(); await page.evaluate(() => { verCasoFT('datos'); editarSolucionFT(true); }); await page.locator('#cft-inicio').fill('2026-07-19'); await page.locator('#cft-inicio').blur(); await expect.poll(() => db(`campanas/${k}/casos/d/externo/inicio`)).toBe('2026-07-19'); expect(await page.evaluate(() => window.__PREG__)).toContain('del 20/12/2026 al 19/07/2026');
  await page.evaluate(() => { switchTab('control'); setControlVista('cuadre'); }); await expect(pest).toHaveText('Cuadre 0'); await expect(page.locator('.cua')).toContainText('No hay nada por corregir');
});

test('La cuenta del mes avisa si un FT no sale en el control, y separa los que no se suben', async ({ page }) => {
  app = await abrirApp(page, { datos: base }); const r = await page.evaluate(async ([k, casos]) => {
    const { cuentaMeses } = await import('/js/domain/cuadre.js'); const uno = (g, l, area = 'CPT BT') => cuentaMeses({ campanas: { [k]: g } }, new Set(l), area).map(m => [m.k, m.medidos, m.ft, m.control, m.noSube, m.faltan.map(c => c.codigo)]);
    return [uno({ casos, externa: true }, [`${k}|a`]), uno({ anio: 2026, mes: 5, area: 'CPT BT', obligatorios: 1, casos }, [`${k}|a`]), uno({ anio: 2026, mes: 5, area: 'CPT MT', casos }, [])]; // la primera, sin mes ni área: como el error que hubo
  }, [k, { a: cr(1, ft), b: cr(2, ft), c: cr(3, { medicion: 'valida', tolerancia: 'dentro' }) }]);
  expect(r).toEqual([[['2026-05', null, 2, 1, 0, ['CR152026902']]], [['2026-05', 3, 2, 1, 1, []]], []]);
});

test('Cuadre: dice cuántos siguen sin resultado, y un FT sin fecha se abre listo para ponérsela', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos: { ...base, campanas: { [k]: { anio: 2026, mes: 5, area: 'CPT BT', casos: { a: cr(1, { medicion: 'valida', tolerancia: 'dentro' }), b: cr(2, {}), c: cr(3, { medicion: 'revisar' }), d: cr(4, {}, { mult: { estado: 'Acceso denegado' } }), e: cr(5, { medicion: 'no_medida' }) } }, '2026-09_CPT-BT': { anio: 2026, mes: 9, area: 'CPT BT', casos: { z: { ...cr(8, {}), codigo: 'CR192026908', codigoEnte: 'CR192026908' } } } },
    reclamos: { 'RE-52026906': { codigo: 'RE152026906', nombre: 'USUARIO 6', area: 'CPT BT', medidoAntes: { por: 'P' } } } } });
  await cerrarAlerta(page); await bt(page); await page.evaluate(() => { window.confirm = () => true; irAReclamo('RE-52026906'); }); await page.getByRole('button', { name: 'La medición salió fuera de tolerancia' }).first().click(); await expect(page.locator('#cft-inicio')).toBeInViewport(); await expect(page.locator('body')).toContainText('Falta su fecha');
  await page.evaluate(() => { switchTab('control'); setControlVista('cuadre'); }); const mayo = page.locator('[data-mes="2026-05"]'); await expect(mayo).toContainText('2 sin resultado'); await expect(page.locator('.cua-t tbody tr')).toHaveCount(2); if (process.env.FOTOS) { await page.waitForTimeout(3500); await page.screenshot({ path: `${process.env.FOTOS}/cuadre-sin.png` }); }
  await page.locator('[data-grupo=fecha]').getByRole('button').click(); await page.locator('#cft-inicio').fill('2026-07-19'); await page.locator('#cft-inicio').blur(); await expect.poll(() => page.evaluate(() => window.__DB__.reclamos['RE-52026906'].ftExterno.inicio)).toBe('2026-07-19');
  await page.evaluate(() => { switchTab('control'); setControlVista('cuadre'); }); await expect(page.locator('[data-grupo=fecha]')).toHaveCount(0); await mayo.getByRole('button', { name: '2 sin resultado' }).click(); await expect(page.locator('.content')).toContainText('CR152026902');
});
