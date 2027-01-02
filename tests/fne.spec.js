// FNE: la RI de los trabajos menores, las filas para el archivo compartido con DELSUR y su comparación con la app. Datos inventados
const { test, expect } = require('@playwright/test');
const XLSX = require('xlsx-js-style');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app; test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const k = '2026-08_CPT-BT'; const ruta = `campanas/${k}/casos`; const f = (fecha, mas = {}) => ({ fecha, por: 'David García', ...mas });
const memo = { inspeccion: f('2026-08-20'), memoFirmado: f('2026-08-28'), memoEnviado: f('2026-08-29'), memoAprobado: f('2026-09-10') };
const caso = (n, inicio, solucion, trabajo, mas = {}) => ({ codigo: `CR18202690${n}`, codigoEnte: `CR18202690${n}`, tipo: 'CR', nombre: `USUARIO ${n}`, direccion: `COLONIA EL ENSAYO,\nCASA ${n}`, ct: `ds90000${n}`, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 }, externo: { inicio },
  ft: { sistema: f('2026-08-15'), resumen: f('2026-08-15'), antes: { trabajo }, estudio: { memo: { codigo: `CPT I-90${n}-2026` } }, solucion }, ...mas });
const ptto = { ...memo, pttoSolicitado: f('2026-09-11'), pttoRecibido: f('2026-09-14'), pttoAprobado: f('2026-09-15') };
const casos = () => ({
  a: caso(1, '2026-08-05', { trabajo: 'menor', hitos: memo }, 'Cambio de TAP en el transformador'), // sin RI
  b: caso(2, '2026-08-06', { trabajo: 'mayor', ri: '01-2026/901 RI00090002', hitos: ptto }, 'Cambio de calibre\nen 80 metros'),
  c: caso(3, '2026-08-07', { trabajo: 'menor', ri: 'RI00090003', hitos: memo }, 'Poda en el vano 2'), // no se sabe el tipo
  d: caso(4, '2026-08-08', { trabajo: 'mayor', ri: '01-2026/904', hitos: { ...ptto, ejecSolicitada: f('2026-09-16') } }, 'Transformador nuevo'), // a Construcción
  e: caso(5, '2026-08-09', { trabajo: 'mayor', ri: '01-2026/905', fne: f('2026-09-16'), hitos: { ...ptto, ejecSolicitada: f('2026-09-16') } }, 'Reforma de red'),
  g: caso(6, '2026-08-10', { trabajo: 'mayor', ri: '01-2026/906', hitos: { ...ptto, pttoAprobado: undefined } }, 'Todavía no toca'),
  h: caso(7, '2026-08-11', { hitos: memo }, 'Sin decidir'),
});
const abrir = async (page, mas = {}) => {
  app = await abrirApp(page, { excel: true, datos: { ...fixture, analizadores: {}, reclamos: {}, instalaciones: {}, campanas: { [k]: { anio: 2026, mes: 8, area: 'CPT BT', casos: JSON.parse(JSON.stringify({ ...casos(), ...mas })) } } } }); await cerrarAlerta(page);
  await page.evaluate(async () => { (await import('/js/state.js')).state.areaFiltro = 'CPT BT'; window.__c = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.__c = t; } } }); });
};
const base = page => page.evaluate(r => window.__DB__.campanas[r].casos, k);
const foto = async (page, n, completa = true) => { if (process.env.FOTOS) { await page.waitForTimeout(3600); await page.screenshot({ path: `${process.env.FOTOS}/${n}.png`, fullPage: completa }); } };
const sinDesborde = page => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('La pestaña: con la RI entra a los que se agregan, se copian las filas en sus 24 columnas y se confirma que se pegaron', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page); await page.evaluate(() => switchTab('control'));
  await page.getByRole('tab', { name: 'FNE 4' }).click(); const g = n => page.locator(`[data-grupo=${n}]`);
  await expect(g('ri').locator('.fne-ri')).toHaveCount(1); await expect(g('dato')).toContainText('Falta el tipo de trabajo, el recurso'); await expect(g('dato')).toContainText('Falta decir si necesita presupuesto');
  await expect(g('espera')).toContainText('CR182026905'); await expect(g('construccion')).toContainText('CR182026904'); await expect(page.locator('.fne')).not.toContainText('CR182026906'); expect(await sinDesborde(page)).toBe(true); await foto(page, 'fne-cel');
  expect(await g('ri').locator('.fne-ri').evaluate(e => { const [a, b] = [...e.children].map(x => x.getBoundingClientRect()); return a.right <= b.left && b.right <= e.getBoundingClientRect().right + 1 && a.width > 120; })).toBe(true); // el campo no tapa el nombre
  // Una RI mal escrita no se guarda; con los últimos números basta
  const ri = page.getByLabel('RI de CR182026901'); await ri.fill('01-2026/9'); await ri.press('Tab'); await expect(page.locator('.toast, #toast')).toContainText('8 números'); await page.evaluate(() => guardarRI('2026-08_CPT-BT', 'a', '90001'));
  await expect(g('ri')).toHaveCount(0); expect((await base(page)).a.ft.solucion.ri).toBe('RI00090001');
  // Lo que falta se completa en su fila
  await g('dato').getByRole('button', { name: /CR182026903/ }).click(); await page.getByLabel('Tipo de trabajo').fill('MENOR-PODA'); await page.getByLabel('Tipo de trabajo').press('Tab'); await page.locator('#fne-recurso').fill('PAREJAS DE LINIEROS'); await page.locator('#fne-recurso').press('Tab');
  await expect(g('agregar').locator('.fne-c')).toHaveCount(3); await expect(g('agregar')).toContainText('Límite 25/9');
  await g('agregar').getByRole('button', { name: 'Copiar 3 filas para el FNE' }).click(); const filas = (await page.evaluate(() => window.__c)).split('\r\n').map(l => l.split('\t'));
  expect(filas.map(l => l.length)).toEqual([24, 24, 24]);
  expect(filas.find(l => l[0] === 'CR182026901')).toEqual(['CR182026901', '', 'CR182026901', 'MENOR-TAP', 'Crítica', '', 'No', '', '49', '26/10/2026', 'DS900001', 'RI00090001', 'CPT I-901-2026', 'Cambio de TAP', 'COLONIA EL ENSAYO, CASA 1', '25/09/2026', 'PAREJAS DE LINIEROS', '', '', '', '', '', '', '2']);
  const b = filas.find(l => l[0] === 'CR182026902'); expect([b[3], b[11], b[13], b[15], b[16], b[23]]).toEqual(['MAYOR', '01-2026/901; RI00090002', 'Cambio de calibre en 80 metros', '15/10/2026', 'CUADRILLAS', '22']);
  // Nada queda marcado hasta decir que ya se pegaron
  expect((await base(page)).b.ft.solucion.fne).toBeUndefined(); const pegar = g('agregar').getByRole('group', { name: '¿Ya se pegó en el FNE?' }); await expect(pegar).toContainText('Copiaste 3 filas. ¿Ya las pegaste en el FNE?'); await foto(page, 'fne-pegar');
  await pegar.getByRole('button', { name: 'Todavía no' }).click(); await expect(pegar).toHaveCount(0); await expect(g('agregar').locator('.fne-c')).toHaveCount(3); await g('agregar').getByRole('button', { name: 'Copiar 3 filas para el FNE' }).click(); await pegar.getByRole('button', { name: 'Sí, ya están' }).click();
  await expect(g('espera').locator('.fne-c')).toHaveCount(4); await expect(g('agregar')).toHaveCount(0); const s = (await base(page)).b.ft.solucion; expect([s.fne.fecha, s.hitos.ejecSolicitada.fecha]).toEqual(['2026-09-23', '2026-09-23']);
  // Con la fecha que puso DELSUR pasa a su grupo
  await g('espera').getByRole('button', { name: /CR182026905/ }).click(); await page.evaluate(() => fechaFNE('2026-08_CPT-BT', 'e', '2026-10-02')); await expect(g('fecha')).toContainText('Se ejecuta 2/10');
});

test('Lo pedido a INNOVA Construcción pasa a «Por agregar al FNE» con los demás, se puede devolver y conserva la fecha en que se pidió', async ({ page }) => {
  const k2 = "'2026-08_CPT-BT', 'd'"; const confirmada = f('2026-09-18', { programada: '2026-09-30' }); const d = casos().d; d.ft.solucion.hitos.ejecConfirmada = confirmada;
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page, { d, m: caso(9, '2026-08-13', { trabajo: 'menor', hitos: { ...memo, ejecSolicitada: f('2026-09-12') } }, 'Cambio de TAP'), n: caso(8, '2026-08-14', { trabajo: 'mayor', ri: '01-2026/908', hitos: { ejecSolicitada: f('2026-09-12') } }, 'Cambio de calibre') });
  await page.evaluate(() => { switchTab('control'); setControlVista('fne'); }); const g = n => page.locator(`[data-grupo=${n}]`); const sol = async q => (await base(page))[q].ft.solucion;
  await expect(g('construccion').locator('.fne-c')).toHaveCount(3); await foto(page, 'fne-const'); await page.getByRole('button', { name: 'Pasar CR182026904 al FNE' }).click();
  // Queda en la lista aunque no se copie nada, y la fecha que había puesto Construcción ya no cuenta
  await expect(g('agregar')).toContainText('CR182026904'); await expect(g('agregar')).toContainText('Antes pedido a INNOVA Construcción'); await expect(g('agregar').locator('.fne-c')).toHaveCount(2); await expect(g('construccion')).not.toContainText('CR182026904');
  expect(await page.evaluate(() => window.__c)).toBe(null); expect([(await sol('d')).alFNE.fecha, (await sol('d')).fne, (await sol('d')).hitos.ejecConfirmada]).toEqual(['2026-09-23', undefined, undefined]);
  // Al que le falta la RI se le pide; al que no tenía registrada la aprobación no se le exige: ya se había pedido
  await page.getByRole('button', { name: 'Pasar CR182026909 al FNE' }).click(); await expect(g('ri')).toContainText('CR182026909'); await page.getByRole('button', { name: 'Pasar CR182026908 al FNE' }).click(); await expect(g('agregar')).toContainText('CR182026908'); await expect(g('construccion')).toHaveCount(0);
  expect(await sinDesborde(page)).toBe(true); await foto(page, 'fne-pasados');
  // En el caso, lo que sigue es agregarlo
  await page.evaluate(() => abrirFT('2026-08_CPT-BT', 'd')); await expect(page.locator('.cft-sigue h2')).toHaveText('Agregar al FNE'); await expect(page.locator('.cft-sigue')).toBeVisible(); await foto(page, 'fne-caso', false); await page.evaluate(() => { switchTab('control'); setControlVista('fne'); });
  // Se puede devolver, con la fecha que tenía
  await g('agregar').getByRole('button', { name: /CR182026904/ }).click(); await foto(page, 'fne-editor'); await g('agregar').getByRole('button', { name: 'Devolver a INNOVA Construcción' }).click(); await expect(g('construccion')).toContainText('CR182026904'); expect([(await sol('d')).alFNE, (await sol('d')).hitos.ejecConfirmada.programada]).toEqual([undefined, '2026-09-30']);
  // Copiado y pegado con los demás: pasa a los que esperan fecha; al quitarle la marca vuelve a «Por agregar»
  await page.getByRole('button', { name: 'Pasar CR182026904 al FNE' }).click(); await g('agregar').getByRole('button', { name: 'Copiar 3 filas para el FNE' }).click(); await g('agregar').getByRole('button', { name: 'Sí, ya están' }).click(); await expect(g('espera')).toContainText('CR182026904');
  expect([(await sol('d')).fne.fecha, (await sol('d')).hitos.ejecSolicitada.fecha]).toEqual(['2026-09-23', '2026-09-16']); page.on('dialog', x => x.accept()); await page.evaluate(k => eval(`quitarFNE(${k})`), k2); await expect(g('agregar')).toContainText('CR182026904');
});

test('En el caso: un trabajo menor pide la RI, luego se agrega al FNE, y al deshacerlo se quita de los dos lados', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page); await page.evaluate(() => { switchTab('ft'); abrirFT('2026-08_CPT-BT', 'a'); });
  const sigue = page.locator('.cft-sigue'); await expect(sigue.locator('h2')).toHaveText('Generar la RI'); await expect(sigue).toContainText('No lleva presupuesto'); await foto(page, 'fne-ri', false); await expect(page.locator('[data-paso=ri]')).toContainText('Generar la RI');
  await sigue.getByLabel('Número de RI').fill('ri 90001'); await sigue.getByRole('button', { name: 'Guardar la RI' }).click(); await expect(sigue.locator('h2')).toHaveText('Agregar al FNE'); await expect(sigue).toContainText('Su límite en el FNE es el 25/9'); await foto(page, 'fne-paso', false);
  const ri = page.locator('[data-paso=ri]'); await expect(ri).toContainText('RI generada'); await expect(ri).toContainText('RI00090001'); await ri.scrollIntoViewIfNeeded(); await foto(page, 'fne-linea', false);
  await ri.getByRole('button', { name: 'RI generada' }).click(); await ri.getByLabel('Número de RI').fill('90011'); await ri.getByLabel('Número de RI').press('Tab'); await expect(ri).toContainText('RI00090011');
  await sigue.getByRole('button', { name: 'Marcar agregado al FNE' }).click(); const s = async () => (await base(page)).a.ft.solucion; expect([(await s()).fne.fecha, (await s()).hitos.ejecSolicitada.fecha]).toEqual(['2026-09-23', '2026-09-23']);
  await expect(page.locator('[data-paso=ejecSolicitada]')).toContainText('Agregado al FNE'); await expect(sigue.getByRole('button', { name: /correo|recordatorio/ })).toHaveCount(0);
  await page.evaluate(() => fechaHitoFT('2026-08_CPT-BT', 'a', 'ejecSolicitada', 'fecha', '2026-09-20')); expect([(await s()).fne.fecha, (await s()).hitos.ejecSolicitada.fecha]).toEqual(['2026-09-20', '2026-09-20']);
  await page.evaluate(() => quitarHitoFT('2026-08_CPT-BT', 'a', 'ejecSolicitada')); expect([(await s()).fne, (await s()).hitos.ejecSolicitada]).toEqual([undefined, undefined]);
  // Lo que ya se había pedido a Construcción sigue diciéndolo
  await page.evaluate(() => abrirFT('2026-08_CPT-BT', 'd')); await expect(page.locator('[data-paso=ejecSolicitada]')).toContainText('Ejecución solicitada a INNOVA Construcción');
});

test('En la lista de Control se ve quién ejecuta el trabajo de cada caso, y se puede filtrar', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); const d2 = caso(8, '2026-08-08', { trabajo: 'mayor', ri: '01-2026/908', hitos: { ...ptto, ejecSolicitada: f('2026-09-16'), ejecConfirmada: f('2026-09-18', { programada: '2026-09-21' }) } }, 'Reforma'); const e2 = caso(9, '2026-08-09', { trabajo: 'mayor', ri: '01-2026/909', fne: f('2026-09-16'), hitos: { ...ptto, ejecSolicitada: f('2026-09-16'), ejecConfirmada: f('2026-09-18', { programada: '2026-10-02' }) } }, 'Reforma');
  await abrir(page, { d2, e2 }); await page.evaluate(() => { switchTab('control'); setControlVista('casos'); verEtapaControl('todos'); document.querySelectorAll('.ctl-grupo-t[aria-expanded=false]').forEach(b => b.click()); }); for (const g of await page.locator('.ctl-grupo-t[aria-expanded=false]').all()) await g.click();
  const dice = n => page.locator(`.ctl-fila[data-codigo=CR18202690${n}] .ctl-ejec`);
  await expect(dice(1)).toHaveText('Por agregar al FNE, falta la RI'); await expect(dice(2)).toHaveText('Por agregar al FNE'); await expect(dice(4)).toHaveText('Con INNOVA Construcción desde el 16/9, sin fecha de ejecución'); await expect(dice(5)).toHaveText('En el FNE desde el 16/9, DELSUR no ha puesto fecha');
  await expect(dice(8)).toHaveText('Con INNOVA Construcción desde el 16/9, la ejecución era el 21/9'); await expect(dice(9)).toHaveText('En el FNE desde el 16/9, se ejecuta el 2/10'); await expect(page.locator('.ctl-fila[data-codigo=CR182026906]')).toHaveCount(1); await expect(dice(6)).toHaveCount(0); expect(await sinDesborde(page)).toBe(true); await foto(page, 'ctl-fne');
  for (const [filtro, n] of [['En el FNE', 2], ['Con INNOVA Construcción', 2], ['Por agregar al FNE', 4]]) { await page.locator('.ctl-mas summary').click(); if (n === 4) await foto(page, 'ctl-filtro', false); await page.locator('.ctl-mas').getByRole('button', { name: filtro }).click(); await expect(page.locator('.ctl-viendo')).toContainText(`${filtro}: ${n} casos`); }
  await page.setViewportSize({ width: 1366, height: 860 }); await page.evaluate(() => setControlFiltro('abiertos')); await foto(page, 'ctl-fne-pc');
});

test('Comparar con el archivo: qué casos ya están, qué fechas puso DELSUR y qué no coincide', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 }); await abrir(page); const cab = await page.evaluate(async () => (await import('/js/domain/fne.js')).COLUMNAS_FNE);
  const fila = (codigo, v) => cab.map((_, i) => ({ 0: codigo, 2: codigo, ...v }[i] ?? '')); const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([cab, fila('CR182026902', { 9: '27/10/2026', 11: '01-2025/901; RI00090002', 12: 'CPT I-902-2026', 17: '01/10/2026' }), fila('CR182026904', { 9: 46324, 11: '01-2026/904', 12: 'CPT I-904-2026' }), fila('DA182024902O00', {})]), 'PROPUESTAS');
  const buffer = XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }); await page.evaluate(() => { switchTab('control'); setControlVista('fne'); }); await page.setInputFiles('.fne input[type=file]', { name: 'FNE.xlsx', mimeType: 'application/vnd.ms-excel', buffer });
  const l = page.locator('[data-grupo=leido]'); await expect(l).toContainText('3 filas, 1 no es caso FT de la app'); await expect(l).toContainText('Se ejecuta el 1/10'); await expect(l).toContainText('en el archivo 01-2025/901; RI00090002, en la app 01-2026/901; RI00090002'); await expect(l).toContainText('en el archivo no aparece');
  await expect(l).not.toContainText('Penalización'); expect(await sinDesborde(page)).toBe(true); await foto(page, 'fne-pc');
  await l.getByRole('button', { name: 'Guardar 3 cambios en la app' }).click(); const c = await base(page); expect([c.b.ft.solucion.fne.fecha, c.b.ft.solucion.hitos.ejecConfirmada.programada, c.d.ft.solucion.fne.fecha, c.b.ft.solucion.ri]).toEqual(['2026-09-23', '2026-10-01', '2026-09-23', '01-2026/901 RI00090002']);
  await expect(page.locator('[data-grupo=fecha]')).toContainText('CR182026902');
  // Soltado en cualquier pantalla se reconoce, aunque también lleve COD SIGET como el MCI
  expect(await page.evaluate(async cab => { const { tipoDeExcel } = await import('/js/domain/archivos-recibidos.js'); return tipoDeExcel({ orden: ['PROPUESTAS'], hojas: { PROPUESTAS: [cab] } }); }, cab)).toBe('fne');
});

test('Una poda con balanceo marcada sin presupuesto: avisa y no pide la RI', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page, { p: caso(8, '2026-08-12', { trabajo: 'menor', hitos: memo }, 'Balanceo de cargas y poda en el vano 3') });
  await page.evaluate(() => { switchTab('control'); setControlVista('fne'); }); const fila = page.locator('[data-grupo=dato] .fne-c[data-codigo=CR182026908]'); await expect(fila).toContainText('una poda con balanceo sí lleva'); await expect(page.getByLabel('RI de CR182026908')).toHaveCount(0);
  await page.evaluate(() => abrirFT('2026-08_CPT-BT', 'p')); const sigue = page.locator('.cft-sigue'); await expect(sigue.locator('h2')).toHaveText('¿Necesita presupuesto?'); await expect(sigue).toContainText('una poda con balanceo lleva presupuesto'); await foto(page, 'fne-poda', false);
  await page.evaluate(() => setSolucionFT('2026-08_CPT-BT', 'p', 'ri', 'RI00090008')); await expect(sigue.locator('h2')).toHaveText('¿Necesita presupuesto?'); // también si ya tenía RI
  await sigue.getByRole('button', { name: 'Sí', exact: true }).click(); await expect(sigue.locator('h2')).toHaveText('Solicitar el presupuesto a INNOVA'); expect((await base(page)).p.ft.solucion.trabajo).toBe('mayor');
});

test('Si llegan datos mientras se escribe, no se pierde lo escrito ni el cursor (también en campos sin id)', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page); await page.evaluate(() => { switchTab('control'); setControlVista('fne'); }); const redibujar = () => page.evaluate(async () => (await import('/js/views/render.js')).render());
  const ri = page.getByLabel('RI de CR182026901'); await ri.pressSequentially('900'); await redibujar(); await expect(ri).toBeFocused(); await expect(ri).toHaveValue('900'); await page.keyboard.type('01'); await page.keyboard.press('Tab'); await expect.poll(async () => (await base(page)).a.ft.solucion.ri).toBe('RI00090001');
  await page.evaluate(() => { switchTab('inventario'); newEquipo(); }); const serie = page.getByPlaceholder('Ej: 1333S2311'); await serie.pressSequentially('MT-'); await redibujar(); await page.keyboard.type('07'); await expect(serie).toHaveValue('MT-07');
});
