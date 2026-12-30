// Compensación: de dónde sale el monto al traer los casos, los cerrados que se penalizaron y los reclamos, que hoy no se
// compensan. Todos los datos son inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });

const FT = ['Número SIGET', 'MEMORANDO', 'COMPENSACIÓN A LOS 90 DÍAS', 'INICIO DE CASO', 'FECHA CIERRE', 'FECHA ENVÍO DE INFORME A DELSUR'];
const EJ = ['COD SIGET', 'PTTO', '# RI', 'Compensación', 'Solicitud enviada al área de CONSTRUCCIÓN'];
const MCI = ['COD SIGET', 'COD CPT', 'ESTADO', 'COMENTARIO', 'FECHA EN QUE INICIA EL CASO', 'INICIO REMEDICIÓN / FINALIZACIÓN NO PROCEDENTE', ' MONTO COMPENSACION A 90 DÍAS '];
const plan = (page, app0 = { campanas: {}, reclamos: {} }) => page.evaluate(async ([ft, ej, mci, app1]) => {
  const T = await import('/js/domain/traer-casos.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { penalizados } = await import('/js/domain/penalizados.js');
  const control = { orden: ['SEGUIMIENTO', 'SOLICITUD'], hojas: { SEGUIMIENTO: ft, SOLICITUD: ej } }; const m = { orden: ['DATA AL 01-06-2026', 'DATA AL 15-09-2026'], hojas: mci };
  const casos = T.unirCasos(T.leerMCI(m), T.leerControlGeneral(control)); const p = T.planTraerCasos(casos, { ...app1, archivo: 'x.xlsx', firma: { fecha: '2026-09-23', por: 'P' }, hoy: '2026-09-23' });
  const raiz = JSON.parse(JSON.stringify(app1)); Object.entries(p.escribir).forEach(([r, v]) => { const k = r.split('/'); let o = raiz; k.slice(0, -1).forEach(x => { o = o[x] ??= {}; }); o[k.at(-1)] = v; });
  const l = todosFT(raiz.campanas, raiz.reclamos, [], '2026-09-23'); const pen = penalizados(l, '2026-09-23'); const de = g => g.map(f => [f.x.codigo, f.monto === null ? null : Math.round(f.monto * 100) / 100, f.motivo]);
  return { diaria: Object.fromEntries(casos.map(c => [c.codigo, c.compensacion])), que: Object.fromEntries(p.filas.map(f => [f.codigo, f.que])), raiz, siguen: de(pen.siguen), fijos: de(pen.fijos), sinPago: de(pen.sinPago), dudas: de(pen.dudas), n: pen.n, sin: pen.sinDiaria };
}, [
  [FT, ['CR112026901', 'CPT I-001-2026', 90, '2026-01-10', '2026-04-20', ''], ['CR112026902', '', ' $      1,800.00 ', '2026-01-10', '2026-03-10', ''], ['CR112026903', '', '', '2026-01-10', '2026-03-01', ''], ['CR112026904', '', '', '2026-01-10', '', ''],
    ['CR152026905', '', 45, '2026-05-10', '', ''], ['CR152026906', '', 0, '2026-05-10', '', ''], ['RE112026907', '', 0, '2026-01-10', '2026-06-01', ''], ['RE152026908', '', 0, '2026-05-10', '', '']],
  [EJ, ['CR112026903', '', '', 270, '2026-02-01']],
  { 'DATA AL 01-06-2026': [MCI, ['CR112026904', '', 'FINALIZADO', '', '2026-01-10', '2026-04-30', 180], ['RE112026907', '', 'FINALIZADO', '', '2026-01-10', '2026-01-10', 6]],
    'DATA AL 15-09-2026': [MCI, ['CR152026905', '', 'AVANCES DE OBRA', '', '2026-05-10', '', 0], ['CR152026906', '', 'AVANCES DE OBRA', '', '2026-05-10', '', 0], ['RE152026908', '', 'AVANCES DE OBRA', '', '2026-05-10', '', 0]] },
  app0]);

test('El monto sale de donde esté, y los cerrados con más de 90 días salen penalizados', async ({ page }) => {
  app = await abrirApp(page); const r = await plan(page);
  // Número, texto, solicitud de ejecución y MCI; un reclamo no toma el del MCI
  expect(r.diaria).toEqual({ CR112026901: 1, CR112026902: 20, CR112026903: 3, CR112026904: 2, CR152026905: 0.5, CR152026906: null, RE112026907: null, RE152026908: null });
  // La fecha de cierre del control es la de la remedición; sin ella, la del MCI
  expect(r.fijos).toEqual([['CR112026901', 100, 'Remedición el día 100'], ['CR112026904', 220, 'Remedición el día 110']]);
  expect(r.siguen.map(x => x.slice(0, 2))).toEqual([['CR152026905', 68], ['CR152026906', null]]); expect(r.sin).toBe(1);
  expect(r.sinPago.map(x => x.slice(0, 2)).sort()).toEqual([['RE112026907', null], ['RE152026908', null]]); expect(r.dudas).toEqual([]); expect(r.n).toBe(6);
});

test('A lo que ya se había traído se le completa el monto y la fecha, sin tocar lo demás', async ({ page }) => {
  app = await abrirApp(page); const { raiz } = await plan(page); const antes = JSON.parse(JSON.stringify(raiz));
  const c = (a, x, m) => a.campanas[`2026-${m}_CPT-BT`].casos[x]; delete c(antes, 'CR112026903', '01').ft.compensacionDiaria; delete c(antes, 'CR112026904', '01').ft.compensacionDiaria; delete c(antes, 'CR112026904', '01').ft.remedicion.fecha; c(antes, 'CR112026901', '01').ft.compensacionDiaria = 7;
  const r = await plan(page, antes); expect(c(r.raiz, 'CR112026903', '01').ft.compensacionDiaria).toBe(3); expect(c(r.raiz, 'CR112026904', '01').ft).toMatchObject({ compensacionDiaria: 2, remedicion: { fecha: '2026-04-30' } });
  expect(c(r.raiz, 'CR112026901', '01').ft.compensacionDiaria).toBe(7); expect(Object.entries(r.que).filter(([, q]) => q === 'completa').map(([k]) => k)).toEqual(['CR112026903', 'CR112026904']);
});

test('Penalizados y Costo: los reclamos van aparte, sin pedir la diaria; si se anota, cuenta', async ({ page }) => {
  const cr = (codigo, ft) => ({ codigo, codigoEnte: codigo, tipo: 'CR', nombre: `USUARIO ${codigo.slice(-3)}`, externo: { inicio: '2026-05-10' }, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 }, ft });
  const re = (n, ft = {}) => ({ codigo: `RE152026${n}`, area: 'CPT BT', nombre: `RECLAMO ${n}`, recibido: '2026-05-10', ftExterno: { inicio: '2026-05-10' }, ft });
  const datos = { ...fixture, analizadores: {}, campanas: { '2026-05_CPT-BT': { anio: 2026, mes: 5, area: 'CPT BT', casos: { a: cr('CR152026905', { compensacionDiaria: 0.5 }), b: cr('CR152026906') } } }, reclamos: { 'RE-52026908': re(908), 'RE-52026909': re(909) } };
  app = await abrirApp(page, { datos }); await cerrarAlerta(page);
  const ir = v => page.evaluate(async x => { const { state } = await import('/js/state.js'); state.areaFiltro = 'CPT BT'; switchTab('control'); setControlVista(x); }, v);
  await ir('penalizados'); await expect(page.locator('.pen-res b').first()).toHaveText('4'); const g = page.locator('[data-grupo="sinPago"]');
  await expect(g.locator('.pen-f')).toHaveCount(2); await expect(g).toContainText('Reclamos, sin compensación'); await expect(g.locator('.pen-m').first()).toHaveText('No se compensa'); await expect(page.locator('[data-grupo="siguen"] .pen-m')).toHaveText([/\$68\.00/, 'Falta la diaria']);
  await expect(page.locator('.pen')).toContainText('A 1 caso le falta la compensación diaria'); if (process.env.FOTOS) for (const w of [1366, 390]) { await page.setViewportSize({ width: w, height: 860 }); await page.screenshot({ path: `${process.env.FOTOS}/comp-pen-${w}.png` }); }
  for (const w of [320, 390, 1366]) { await page.setViewportSize({ width: w, height: 860 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); }
  await ir('costo'); await expect(page.locator('.cos-sin')).toContainText('1 caso sin la compensación diaria anotada'); await expect(page.locator('.cos')).toContainText('Hoy los reclamos no se compensan: hay 2 abiertos que no salen aquí');
  await page.evaluate(() => setCompensacionFT('reclamo', 'RE-52026908', '1')); await expect(page.locator('.cos-f')).toHaveCount(2); await ir('penalizados'); await expect(g.locator('.pen-f')).toHaveCount(1); await expect(page.locator('[data-grupo="siguen"] .pen-f')).toHaveCount(3);
});

test('Sin la fecha de la remedición, las hojas del MCI dicen si entró a tiempo o entre qué días', async ({ page }) => {
  app = await abrirApp(page); const r = await page.evaluate(async ([FT, MCI]) => {
    const T = await import('/js/domain/traer-casos.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { penalizados } = await import('/js/domain/penalizados.js');
    const m = (c, e) => [c, '', e, '', '2026-05-01', '', 0]; const hojas = { 'DATA AL 20-07-2026': [['CR152026901', 'REMIDIENDO'], ['CR152026902', 'A REMEDIR'], ['CR152026903', 'REMIDIENDO'], ['CR152026904', 'GESTIÓN DE EJECUCIÓN']],
      'DATA AL 10-08-2026': [['CR152026901', 'FINALIZADO'], ['CR152026902', 'REMIDIENDO'], ['CR152026903', 'GESTIÓN DE EJECUCIÓN'], ['CR152026904', 'GESTIÓN DE EJECUCIÓN']], 'DATA AL 20-09-2026': [['CR152026902', 'FINALIZADO'], ['CR152026903', 'FINALIZADO'], ['CR152026904', 'REMEDICIÓN DT']] };
    const mci = T.leerMCI({ orden: Object.keys(hojas), hojas: Object.fromEntries(Object.entries(hojas).map(([k, l]) => [k, [MCI, ...l.map(x => m(...x))]])) });
    const ctl = T.leerControlGeneral({ orden: ['S'], hojas: { S: [FT, ...[1, 2, 3, 4].map(n => [`CR15202690${n}`, '', 90, '2026-05-01', '', ''])] } });
    const p = T.planTraerCasos(T.unirCasos(mci, ctl), { firma: { fecha: '2026-09-23', por: 'P' }, archivo: 'x', hoy: '2026-09-23' }); const casos = Object.fromEntries(p.filas.map(f => [f.codigo, p.escribir[Object.keys(p.escribir).find(k => k.endsWith(f.codigo))]]));
    const l = todosFT({ '2026-05_CPT-BT': { anio: 2026, mes: 5, area: 'CPT BT', casos } }, {}, [], '2026-09-23'); return { estado: l.map(x => [x.codigo, x.plazo.estado]).sort(), dudas: penalizados(l, '2026-09-23').dudas.map(f => [f.x.codigo, f.motivo]).sort() };
  }, [FT, MCI]);
  expect(r.estado).toEqual([['CR152026901', 'aTiempo'], ['CR152026902', 'sinFecha'], ['CR152026903', 'sinFecha'], ['CR152026904', 'sinFecha']]); // vencían el 30/07
  expect(r.dudas).toEqual([['CR152026902', 'Remedición entre el 20/7 y el 10/8, falta el día'], ['CR152026903', 'Remedición después del 10/8, falta el día'], ['CR152026904', 'Remedición después del 10/8, falta el día']]);
});
