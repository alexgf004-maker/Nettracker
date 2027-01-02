// El plazo de 90 días con la hora (domain/plazo90.js): vence a la hora de la medición inicial y cuenta cuándo se colocó la
// remedición. Si se colocó después, el caso se penaliza aunque salga DT, también si ya está cerrado. Datos inventados
const { test, expect } = require('@playwright/test'); const zlib = require('zlib');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const mayo = '2026-05_CPT-BT'; const dentro = inicio => ({ archivo: 'X', medicion: 'valida', tolerancia: 'dentro', febNoPer: 0, registros: 700, validos: 700, ft: 0, inicio });
// Empezó el 20/5 a las 12:00: vence el 18/8 a las 12:00
const caso = (n, rem, mas = {}) => ({ codigo: `CR15202695${n}`, codigoEnte: `CR15202695${n}`, tipo: 'CR', nombre: `USUARIO ${n}`, area: 'CPT BT', tipoInstalacion: 'BIFASICO', urbanidad: 'U', externo: { inicio: '2026-05-20' },
  resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9, origen: 'txt', ...(mas.sinHora ? {} : { analisis: { inicio: '20/05/2026 12:00:00' } }) }, ft: { sistema: { fecha: '2026-06-01' }, compensacionDiaria: 2, ...(rem ? { remedicion: rem } : {}), ...mas.ft } });
const rem = (n, inicio, normalizado) => ({ codigo: `CR25202695${n}`, fecha: `${inicio.slice(6, 10)}-${inicio.slice(3, 5)}-${inicio.slice(0, 2)}`, analisis: dentro(inicio), ...(normalizado === undefined ? {} : { normalizado }) });
const abrir = async (page, casos, mas = {}) => {
  app = await abrirApp(page, { datos: { ...fixture, analizadores: {}, reclamos: {}, campanas: { [mayo]: { anio: 2026, mes: 5, area: 'CPT BT', externa: true, casos: Object.fromEntries(casos.map(c => [c.codigo, c])) } }, ...mas } }); await cerrarAlerta(page); await page.evaluate(() => setAreaFiltro('todas'));
};
const foto = async (page, n) => { if (process.env.FOTOS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); } };
const ve = (page, hoy) => page.evaluate(async hoy => { const { state } = await import('/js/state.js'); const { todosFT } = await import('/js/domain/expedientes.js'); return Object.fromEntries(todosFT(state.campanas, state.reclamos, state.records, hoy).map(x => [x.codigo.slice(-1), [x.plazo.estado, x.vencido, x.plazo.penalizado, x.plazo.detenido]])); }, hoy);

test('La regla: antes de la hora entra a tiempo, después se penaliza, y sin la hora no se decide', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 });
  await abrir(page, [caso(1, rem(1, '18/08/2026 11:00:00')), caso(2, rem(2, '18/08/2026 12:15:00')), caso(3, rem(3, '18/08/2026 12:15:00', true)), caso(4, rem(4, '30/08/2026 09:00:00', true)), caso(5, rem(5, '18/08/2026 11:00:00'), { sinHora: true }), caso(6, rem(6, '17/08/2026 23:00:00', false)), caso(7), caso(8, { normalizado: true }, { ft: { solucion: { hitos: { correoDT: { fecha: '2026-09-10' } } } } }), caso(9, rem(9, '10/08/2026 08:00:00', true))]);
  expect(await ve(page, '2026-09-01')).toEqual({ 1: ['aTiempo', false, false, true], 2: ['tarde', true, true, false], 3: ['tarde', false, true, false], 4: ['tarde', false, true, false], 5: ['sinHora', true, false, false], 6: ['aTiempo', true, false, false], 7: ['', true, false, false], 8: ['sinFecha', false, false, false], 9: ['aTiempo', false, false, false] });
  // El mismo día 90 cuenta la hora de ahora (la prueba corre a las 12:00 del 23/9)
  const hora = await page.evaluate(async () => { const { plazo90 } = await import('/js/domain/plazo90.js'); const p = (h, ahora) => plazo90({ inicio: { fecha: '2026-06-25', hora: h }, hoy: '2026-09-23', ...(ahora ? { ahora } : {}) }).vencido; return [p('12:00'), p('11:59'), p(''), p('12:00', '12:01')]; }); expect(hora).toEqual([false, true, false, true]);
  // En el caso: penalizado aunque salió DT, abierto y cerrado, con lo que tocó pagar
  const avisos = async n => { await page.evaluate(([c, i]) => abrirFT(c, i), [mayo, `CR15202695${n}`]); return page.locator('.cft-av').allTextContents(); };
  expect((await avisos(2))[0]).toBe('Se penalizó aunque salió DT: la remedición se colocó el 18/8 a las 12:15 (día 90) y el plazo venció a las 12:00: 15 min después de la hora. Compensación hasta ese día: $180.00 (90 días a $2.00).'); expect((await avisos(2)).join()).not.toMatch(/Vencido hace|126/); await expect(page.locator('.cft-plazo')).toContainText('Remedición el día 90'); await foto(page, 'p-abierto');
  expect((await avisos(3))[0]).toBe('Se penalizó aunque salió DT: la remedición se colocó el 18/8 a las 12:15 (día 90) y el plazo venció a las 12:00: 15 min después de la hora. Compensación hasta ese día: $180.00 (90 días a $2.00).'); await expect(page.locator('.cft-plazo')).toContainText('venció el 18/08/2026, 12:00'); await foto(page, 'p-cerrado');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  expect((await avisos(4))[0]).toContain('el 30/8 a las 09:00 (día 102) y el plazo venció el 18/8 a las 12:00: 12 días tarde. Compensación hasta ese día: $204.00');
  expect((await avisos(1))[0]).toBe('La remedición se colocó a tiempo, el 18/8 a las 11:00 (día 90). Salió DT: no se penaliza.'); await expect(page.locator('.cft-plazo')).toContainText('Remedición el día 90'); expect((await avisos(1)).join()).not.toMatch(/Vencido|ya no cabe/); await foto(page, 'p-atiempo');
  expect((await avisos(5))[0]).toContain('Falta la hora de la medición inicial para saber si se penalizó'); expect((await avisos(8))[0]).toContain('no se sabe cuándo se colocó la remedición'); expect((await avisos(9)).join()).not.toMatch(/penaliz/i);
  // La compensación deja de subir el día en que se colocó la que salió DT; en los demás vencidos sigue (126 días: hoy es 23/9)
  await page.evaluate(() => { cerrarFT(); switchTab('control'); setControlVista('costo'); }); const fila = n => page.locator(`.cos-f[data-codigo=CR15202695${n}]`);
  await expect(fila(2)).toContainText('$180.00'); await expect(fila(2)).toContainText('ya no sube'); await expect(fila(2)).toContainText('Remedición DT el día 90'); await expect(fila(7)).toContainText('$252.00'); await expect(fila(7)).toContainText('+ $2.00 por día'); await expect(fila(1)).toHaveCount(0); await expect(page.locator('.prv-cab')).toContainText('Sube $6.00 cada día'); await foto(page, 'p-costo');
  const mes = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { compensacionFT } = await import('/js/domain/ft.js'); return todosFT(state.campanas, {}, [], '2026-09-23').filter(x => !x.cerrado).map(x => compensacionFT(x)).filter(Boolean).map(c => [c.total, c.fija]); }); expect(mes.sort((a, b) => a[0] - b[0])[0]).toEqual([180, true]); expect(mes.filter(m => m[1])).toHaveLength(1);
  // En la lista, también los cerrados
  await page.evaluate(() => switchTab('ft')); await expect(page.locator('.section-title', { hasText: 'Cerrados' })).toHaveText('Cerrados (4), 2 penalizados');
  const tarjeta = n => page.locator('.ftc').filter({ hasText: `CR15202695${n}` }); await expect(tarjeta(3).locator('.ftc-estado')).toHaveText('Penalizado'); await expect(tarjeta(3)).toContainText('Penalizado: remedición el día 90, después de la hora'); await expect(tarjeta(1).locator('.ftc-estado')).toHaveText('A tiempo'); await expect(tarjeta(9).locator('.ftc-estado')).not.toHaveText('Penalizado');
  await tarjeta(3).evaluate(e => e.scrollIntoView({ block: 'center' })); await foto(page, 'p-lista');
  await page.setViewportSize({ width: 1360, height: 900 }); await avisos(3); await foto(page, 'p-pc');
});

test('Reclamo: la hora sale del TXT de la remedición que ya estaba guardada', async ({ page }) => {
  const m = min => { const d = new Date(Date.UTC(2026, 7, 18, 12, 15) + min * 60000).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}:00`; };
  const txt = [['Fecha/Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', ...Array.from({ length: 70 }, (_, i) => `C${i + 5}`)].join(','), ...Array.from({ length: 20 }, (_, i) => [m(i * 15), 120, 120, 0, ...Array(70).fill(1)].join(','))].join('\r\n'); const res = { tension: { estado: 'DENTRO DE TOLERANCIA', febNoPer: 0 } };
  const r = { serie: 'SN-1', modelo: '', lugar: 'X', areaInstalacion: 'CPT BT', retirado: true };
  await abrir(page, [], { reclamos: { 'RE-42026905': { codigo: 'RE142026905', nombre: 'USUARIO DE PRUEBA', area: 'CPT BT', recibido: '2026-05-10', lat: 13.6, lng: -89.2, ft: { remedicion: { normalizado: true } } } },
    analizadores: { a: { ...r, caso: 'RE142026905', fechaInstalacion: '2026-05-20', horaInstalacion: '12:00', fechaRetiroReal: '2026-05-28', analisisReclamo: { resultado: { tension: { estado: 'FUERA DE TOLERANCIA', febNoPer: 0.09 } } } }, b: { ...r, caso: 'RE242026905', fechaInstalacion: '2026-08-18', fechaRetiroReal: '2026-08-26', analisisReclamo: { archivos: { tension: 'RE242026905' }, resultado: res } } },
    archivosReclamo: { b: { tension: { nombre: 'RE242026905', gz: zlib.gzipSync(txt).toString('base64') } } } });
  expect(await ve(page, '2026-09-23')).toEqual({ 5: ['sinHora', false, false, false] });
  // Al entrar a Seguimiento FT se lee la hora y queda guardada
  await page.evaluate(() => switchTab('ft')); await expect.poll(() => page.evaluate(() => window.__DB__.analizadores.b.analisisReclamo.desde || '')).toContain('12:15'); await expect(page.locator('.ftc-estado')).toHaveText('Penalizado');
  await page.evaluate(() => abrirFT('reclamo', 'RE-42026905')); await expect(page.locator('.cft-av').first()).toContainText('Se penalizó aunque salió DT: la remedición se colocó el 18/8 a las 12:15 (día 90) y el plazo venció a las 12:00');
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-42026905'); }); await expect(page.locator('body')).toContainText('Se penalizó: ');
});

test('MCI: el monto va en los que se penalizan, no en los puestos a tiempo, y el escrito se respeta', async ({ page }) => {
  await abrir(page, [caso(1, rem(1, '18/08/2026 11:00:00')), caso(2, rem(2, '18/08/2026 12:15:00')), caso(3, rem(3, '18/08/2026 12:15:00', true)), caso(4, rem(4, '18/08/2026 11:00:00')), caso(5, rem(5, '18/08/2026 11:00:00', true)), caso(6, rem(6, '18/08/2026 11:00:00', false)), caso(7), caso(8, { normalizado: true }, { ft: { solucion: { hitos: { correoDT: { fecha: '2026-09-10' } } } } })]);
  const r = await page.evaluate(async () => {
    const { filasControlBT } = await import('/js/actions/reportes.js'); const { generarMCI, montosPorRevisar, vencidosSinMonto } = await import('/js/domain/mci.js'); const hoy = '2026-09-23'; const casos = filasControlBT(hoy);
    const previa = (c, monto) => { const r = Array(17).fill(''); r[0] = c; r[5] = 'REMIDIENDO'; r[16] = monto; return r; };
    const mci = generarMCI({ filas: casos, hoy, previas: [previa('CR152026953', 0), previa('CR152026954', 180), previa('CR152026955', 0), previa('CR152026958', 0)] });
    return { montos: Object.fromEntries(mci.map(f => [f[0].slice(-1), f[16]])), revisar: montosPorRevisar(mci, casos), sin: vencidosSinMonto(mci, casos) };
  });
  expect(r).toEqual({ montos: { 1: 0, 2: 180, 3: 180, 4: 180, 5: 0, 6: 180, 7: 180, 8: 180 }, revisar: ['CR152026954'], sin: [] });
});

test('Manda la hora del TXT sobre la anotada en la instalación, y se dice que no coinciden', async ({ page }) => {
  const inst = { serie: 'SN-1', modelo: '', lugar: 'X', areaInstalacion: 'CPT BT', retirado: true, caso: 'CR252026951', fechaInstalacion: '2026-08-18', horaInstalacion: '09:30', fechaRetiroReal: '2026-08-26' };
  await abrir(page, [caso(1, rem(1, '18/08/2026 18:00:00', true)), caso(2, { codigo: 'CR252026952' })], { analizadores: { a: inst, b: { ...inst, caso: 'CR252026952' } } });
  expect(await ve(page, '2026-09-23')).toEqual({ 1: ['tarde', false, true, false], 2: ['aTiempo', false, false, true] });
  await page.evaluate(c => abrirFT(c, 'CR152026951'), mayo); await expect(page.locator('.cft-av').first()).toHaveText('Se penalizó aunque salió DT: la remedición se colocó el 18/8 a las 18:00 (día 90) y el plazo venció a las 12:00: 6 h después de la hora. Es la hora de su TXT; en la instalación se anotó el 18/8 a las 09:30. Compensación hasta ese día: $180.00 (90 días a $2.00).'); await expect(page.locator('.cft-plazo')).toContainText('venció el 18/08/2026, 12:00');
});

test('Control de casos: se ve en la lista sin abrir el caso, también si solo falta cargarlo o mandar el cierre', async ({ page }) => {
  const traido = { ft: { antes: { paso: 'normalizado', estado: 'Remedición DT', traido: '2026-09-01' } } };
  await page.setViewportSize({ width: 340, height: 832 }); await abrir(page, [caso(1, rem(1, '18/08/2026 18:00:00', true), traido), caso(2, rem(2, '18/08/2026 11:00:00', true), traido), caso(3, rem(3, '30/08/2026 08:00:00'))]);
  await page.evaluate(() => { switchTab('control'); setControlVista('casos'); verEtapaControl('todos'); }); const fila = n => page.locator(`.ctl-fila[data-codigo=CR15202695${n}]`); await expect(page.locator('[data-grupo=cierre] em')).toHaveText('1 penalizado'); await expect(page.locator('[data-grupo=pasados] .ctl-fila')).toHaveCount(1); await expect(page.locator('[data-grupo=dia90]')).toHaveCount(0);
  await expect(fila(1).locator('.mas.penal')).toHaveText('Penalizado: remedición el día 90, después de la hora'); await expect(fila(1)).toContainText('Falta cargarla'); await expect(fila(2).locator('.mas')).toHaveCount(0); await expect(fila(3).locator('.mas.penal')).toHaveText('Penalizado: remedición el día 102');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await page.setViewportSize({ width: 384, height: 832 }); await foto(page, 'c-cel'); await page.setViewportSize({ width: 1360, height: 860 }); await foto(page, 'c-pc');
});

test('Control de casos, Penalizados: los que siguen subiendo, los que ya no y los que faltan confirmar', async ({ page }) => {
  const hitos = { solucion: { hitos: { correoDT: { fecha: '2026-09-10' } } } }; const fuera = { ...rem(6, '17/08/2026 23:00:00', false) };
  await page.setViewportSize({ width: 340, height: 832 });
  await abrir(page, [caso(1, rem(1, '18/08/2026 11:00:00')), caso(2, rem(2, '18/08/2026 12:15:00', true)), caso(3, rem(3, '30/08/2026 09:00:00')), caso(4, null, { ft: { compensacionDiaria: 3.5 } }), caso(5, null, { ft: { compensacionDiaria: null } }), caso(6, fuera), caso(7, rem(7, '18/08/2026 11:00:00', true), { sinHora: true }), caso(8, { normalizado: true }, { ft: hitos })]);
  await page.evaluate(() => { switchTab('control'); }); await expect(page.getByRole('tab', { name: /^Penalizados/ })).toHaveText('Penalizados 5'); await page.getByRole('tab', { name: /^Penalizados/ }).click();
  // Hoy es 23/9: 126 días desde la medición inicial
  await expect(page.locator('.pen-res')).toHaveText(/5\s*penalizados\s*\$1,077\.00\s*compensación\s*\$5\.50\s*sube cada día/); const g = k => page.locator(`.pen-g[data-grupo=${k}]`); const codigos = k => g(k).locator('.pen-f').evaluateAll(l => l.map(e => e.dataset.codigo.slice(-1)).join(''));
  expect([await codigos('siguen'), (await codigos('fijos')).split('').sort().join(''), (await codigos('dudas')).split('').sort().join('')]).toEqual(['465', '23', '78']); const fila = n => page.locator(`.pen-f[data-codigo=CR15202695${n}]`);
  await expect(fila(4)).toContainText('Sin remedición, 36 días tarde'); await expect(fila(4).locator('.pen-m')).toHaveText('$441.00+ $3.50 por día'); await expect(fila(6)).toContainText('La remedición salió FT, 36 días tarde'); await expect(fila(5).locator('.pen-m')).toHaveText('Falta la diaria');
  await expect(fila(2)).toContainText('Remedición el día 90, 15 min después'); await expect(fila(2).locator('.pen-m')).toHaveText('$180.00ya no sube'); await expect(fila(3)).toContainText('Remedición el día 102'); await expect(fila(7)).toContainText('Remedición el día 90, falta la hora'); await expect(fila(8)).toContainText('No se sabe cuándo se colocó la remedición'); await expect(page.locator('.pen')).toContainText('A 1 caso le falta la compensación diaria');
  for (const width of [340, 384, 1024, 1360]) { await page.setViewportSize({ width, height: 860 }); expect(await page.evaluate(() => [...document.querySelectorAll('.pen *')].filter(e => e.offsetWidth && (e.getBoundingClientRect().right > innerWidth || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map(e => e.className))).toEqual([]); if (width !== 1024) await foto(page, `pen-${width}`); }
  await page.evaluate(() => setAreaFiltro('CPT MT')); await expect(page.locator('.empty-text')).toHaveText('Ningún caso se ha penalizado.'); await page.evaluate(() => setAreaFiltro('todas'));
  await fila(2).click(); await expect(page.locator('.cft-av').first()).toContainText('Se penalizó aunque salió DT'); await page.evaluate(() => goBack()); await expect(page.locator('.pen')).toBeVisible();
});
