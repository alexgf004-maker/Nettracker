// Pruebas del apoyo para decidir: riesgo antes de medir, resumen del mes, costo de esperar y escáner de viñetas.
// Todos los datos son inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const fotos = page => async (n, loc = page) => { if (process.env.FOTOS) { await page.waitForTimeout(350); await loc.screenshot({ path: `${process.env.FOTOS}/${n}.png`, ...(loc === page ? { fullPage: true } : {}) }); } };
const seSalen = page => page.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.tabla-scroll, .pasos-tabs, .inv-vistas, .memo-chips'); }).map(e => e.className).slice(0, 5));

const caso = (codigo, nombre, nc, ct, feb = null, extra = {}) => ({ codigo, nombre, nc, ct, direccion: 'COLONIA INVENTADA, SAN SALVADOR', medidor: `9${nc}`, alimentador: 'AL901-23000', urbanidad: 'U', lat: 13.7, lng: -89.2, tipo: 'CR',
  ...(feb === null ? {} : { resultado: { medicion: 'valida', tolerancia: feb > 5 ? 'fuera' : 'dentro', febNoPer: feb } }), ...extra });
const camp = (mes, casos, extra = {}) => ({ mes, anio: 2026, area: 'CPT BT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])), ...extra });
const arreglo = (tipo, pendiente = null, nota = null) => ({ ft: { solucion: { arreglo: { tipo, hecho: ['tap'], pendiente, nota, fecha: '2026-04-10', por: 'David García' }, hitos: { ejecutado: { fecha: '2026-04-02', por: 'David García' } } } } });

test('riesgo antes de medir: la marca en el listado, ver solo los marcados y por qué', async ({ page }) => {
  const foto = fotos(page);
  const campanas = {
    'BT-2026-03': camp(3, [caso('CR1O2026301', 'USUARIO UNO', '900001', 'DS900107', 8.2, arreglo('temporal', ['red'], 'Red en #4')), caso('CR1O2026302', 'USUARIO SEIS', '900006', 'DS900318', 6.4), caso('CR1O2026303', 'USUARIO CUATRO', '900004', 'DS900041', 4.62), caso('CR1O2026304', 'USUARIO NUEVE', '900009', 'DS900777', 7.3, arreglo('fondo'))]),
    'BT-2026-08': camp(8, [caso('CR1O2026801', 'USUARIO UNO', '900001', 'DS900107', 9.4), caso('DA1O2026801', 'USUARIO UNO', '900001', 'DS900107', 9.4, { tipo: 'DA' }), caso('CR1O2026802', 'USUARIO OCHO', '900008', 'DS900318', 5.8)]),
    'BT-2026-10': camp(10, [caso('CR112026001', 'USUARIO UNO', '900001', 'DS900107'), caso('CR112026002', 'USUARIO CINCO', '900005', 'DS900411'), caso('CR112026003', 'USUARIO DOS', '900002', 'DS900107'), caso('CR112026004', 'USUARIO TRES', '900003', 'DS900318'), caso('CR112026005', 'USUARIO CUATRO', '900004', 'DS900041'), caso('CR112026006', 'USUARIO NUEVE', '900009', 'DS900777'), caso('CR112026007', 'USUARIO DIEZ', '900010', 'DS900612'), caso('CR112026008', 'USUARIO ONCE', '900011', 'DS900777')]),
  };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos: {} } }); await cerrarAlerta(page);
  const abrir = clave => page.evaluate(async k => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('campanas'); abrirCampanaTrabajo(k); setCampanaVista('casos'); }, clave);
  await abrir('BT-2026-10'); const fila = n => page.locator('.tabla-casos tbody tr', { hasText: n });
  // Una marca por tema: el usuario (dos veces, aunque en agosto también tuvo la DA) y su transformador
  await expect(fila('USUARIO UNO').locator('.pil')).toHaveText(['2 veces FT', 'DS pendiente']); await expect(fila('USUARIO DOS').locator('.pil')).toHaveText(['DS pendiente']); await expect(fila('USUARIO TRES').locator('.pil')).toHaveText(['DS con 2 FT']); await expect(fila('USUARIO CUATRO').locator('.pil')).toHaveText(['Salió 4.62 %']);
  // Resuelto de fondo: al mismo usuario se le recuerda en amarillo y a los vecinos ya no se les marca
  await expect(fila('USUARIO NUEVE').locator('.pil.man')).toHaveText(['1 vez FT']); await expect(fila('USUARIO ONCE').locator('.pil')).toHaveCount(0); await expect(fila('USUARIO CINCO').locator('.pil')).toHaveCount(0);
  await foto('riesgo-cel'); for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); }
  await page.getByRole('button', { name: 'Ver solo los marcados (5)' }).click(); await expect(page.locator('.tabla-casos tbody tr')).toHaveCount(5); await page.getByRole('button', { name: 'Ver todos' }).click(); await expect(page.locator('.tabla-casos tbody tr')).toHaveCount(8);
  // Al tocar el caso se lee por qué, con el enlace a los de antes
  await fila('USUARIO UNO').click(); const v = page.locator('.modal'); await expect(v).toContainText('Este usuario ya tuvo otros 3 casos'); await expect(v).toContainText('El DS900107 ya tenía pendiente: Recalibrar la red. Red en #4.'); await foto('riesgo-caso', v); await v.locator('.modal-cerrar').click();
  await page.setViewportSize({ width: 1360, height: 860 }); await expect(page.locator('.tabla-casos th', { hasText: 'Antecedentes' })).toBeVisible(); await foto('riesgo-pc');
  // En la primera campaña no hay nada antes: ni columna ni botón
  await abrir('BT-2026-03'); await expect(page.locator('.tabla-casos tbody tr')).toHaveCount(4); await expect(page.locator('.tabla-casos th', { hasText: 'Antecedentes' })).toHaveCount(0); await expect(page.getByRole('button', { name: /Ver solo los marcados/ })).toHaveCount(0);
  // Un problema anotado en el alimentador marca a los suyos
  await page.evaluate(() => { window.__DB__.notasRed = { AL901: { n1: { texto: 'Baja tensión al final de la línea', fecha: '2026-09-01', por: 'David García' } } }; });
  const conNota = await page.evaluate(async () => { const { marcasRiesgo } = await import('/js/domain/riesgo.js'); const { casosRed } = await import('/js/actions/historial-red.js'); return marcasRiesgo('BT-2026-10', casosRed(), window.__DB__.notasRed).get('CR112026002'); });
  expect(conNota).toEqual([{ k: 'al', nivel: 'amarillo', texto: 'Primario pendiente', detalle: 'Su alimentador, AL901, tiene anotado un problema sin resolver' }]);
});

// Casos FT medidos antes de la app: el plazo corre desde su fecha
const ft = (codigo, nombre, nc, inicio, extra = {}, hitos = {}) => ({ ...caso(codigo, nombre, nc, `DS${nc}`, 7.5), externo: { inicio }, ft: { ...extra, solucion: { trabajo: 'mayor', ...(extra.solucion || {}), hitos: Object.fromEntries(Object.entries(hitos).map(([k, fecha]) => [k, { fecha, por: 'David García' }])) } } });
const verControl = (page, vista) => page.evaluate(async v => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('control'); setControlVista(v); }, vista);

test('costo de esperar: los casos por dinero y anotar la compensación que falta', async ({ page }) => {
  const foto = fotos(page);
  const campanas = {
    'BT-2026-06': camp(6, [ft('CR162026001', 'USUARIO UNO', '900001', '2026-06-20', { compensacionDiaria: 13.89 }, { inspeccion: '2026-07-10', memoFirmado: '2026-07-20', memoEnviado: '2026-07-21', memoAprobado: '2026-08-01', pttoSolicitado: '2026-08-03' }), ft('CR162026002', 'USUARIO CERRADO', '900009', '2026-06-20', { compensacionDiaria: 50, remedicion: { normalizado: true, fecha: '2026-08-20' } })]),
    'BT-2026-07': camp(7, [ft('CR172026022', 'USUARIO TRES', '900003', '2026-07-14', { compensacionDiaria: 4.15 }), ft('CR172026014', 'USUARIO DOS', '900002', '2026-07-01', { compensacionDiaria: 9.2 }), ft('CR172026030', 'USUARIO CUATRO', '900004', '2026-06-10'), ft('CR172026031', 'USUARIO CINCO', '900005', '2026-08-01')]),
  };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos: {} } }); await cerrarAlerta(page); await verControl(page, 'costo');
  // Lo vencido arriba, con lo acumulado; los demás, por lo que costarían si se vencen
  await expect(page.locator('.prv-cab')).toHaveText('$1,319.55acumulado en 1 caso vencido. Sube $13.89 cada día. Falta anotar otro vencido'); const filas = page.locator('.cos-f'); await expect(filas).toHaveCount(3);
  await expect(filas.nth(0)).toContainText('USUARIO UNO'); await expect(filas.nth(0)).toContainText('$1,319.55'); await expect(filas.nth(0)).toContainText('+ $13.89 por día'); await expect(filas.nth(0)).toContainText('Vencido hace 5 días'); await expect(filas.nth(0)).toContainText('Elaboración de PTTO');
  await expect(filas.nth(1)).toContainText('USUARIO DOS'); await expect(filas.nth(1)).toContainText('$828.00'); await expect(filas.nth(1)).toContainText('si se vence'); await expect(filas.nth(1).locator('.pil.man')).toHaveText('Vence en 6 días'); await expect(filas.nth(2).locator('.pil.gris')).toHaveText('Vence en 19 días'); await foto('costo-cel');
  for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); }
  // Se anota ahí mismo, uno tras otro: el que venció primero va arriba
  await page.getByRole('button', { name: 'Anotar' }).click(); await expect(page.locator('.cos-an')).toHaveCount(2); await expect(page.locator('.cos-an').first()).toContainText('USUARIO CUATRO'); await foto('costo-anotar'); await page.getByLabel('Compensación diaria de CR172026030').fill('abc'); await page.keyboard.press('Tab'); await expect(page.locator('#toast')).toContainText('debe ser un número');
  await page.getByLabel('Compensación diaria de CR172026030').fill('2,5'); await page.keyboard.press('Tab'); await expect(filas).toHaveCount(4); await expect(page.locator('.cos-an')).toHaveCount(1); await expect(page.getByLabel('Compensación diaria de CR172026031')).toBeFocused();
  await expect(page.locator('.prv-cab')).toContainText('acumulado en 2 casos vencidos. Sube $16.39 cada día'); expect((await app.escrituras()).some(([m, r, v]) => m === 'update' && /CR172026030\/ft$/.test(r) && v.compensacionDiaria === 2.5)).toBe(true);
  await page.setViewportSize({ width: 1360, height: 860 }); await foto('costo-pc'); await filas.nth(0).click(); await expect(page.locator('.cft-tit h1')).toHaveText('USUARIO UNO');
});

test('resumen del mes: lo redacta la app con la fecha de corte, se corrige y se copia', async ({ page }) => {
  const foto = fotos(page); const dt = (n, feb = 1.2) => caso(`CR1820261${String(n).padStart(2, '0')}`, `USUARIO ${n}`, `91${String(n).padStart(4, '0')}`, `DS91${String(n).padStart(4, '0')}`, feb);
  const pend = { solucion: { arreglo: { tipo: 'temporal', hecho: ['tap'], pendiente: ['red'], nota: null, fecha: '2026-04-10', por: 'David García' } } };
  const campanas = {
    'BT-2026-03': camp(3, [{ ...ft('CR132026001', 'USUARIO MARZO', '900031', '2026-03-05', { ...pend, remedicion: { normalizado: true, fecha: '2026-05-10' } }), ct: 'DS900107' }, { ...ft('CR132026002', 'USUARIO MARZO DOS', '900032', '2026-03-05', { remedicion: { normalizado: true, fecha: '2026-05-10' } }), ct: 'DS900107' }]),
    'BT-2026-05': camp(5, [ft('CR152026001', 'USUARIO UNO', '900001', '2026-05-28', { compensacionDiaria: 13.89 }, { inspeccion: '2026-06-20', memoFirmado: '2026-06-28', memoEnviado: '2026-06-29', memoAprobado: '2026-07-10', pttoSolicitado: '2026-08-03' }), ft('CR152026002', 'USUARIO DOS', '900002', '2026-05-28', { remedicion: { normalizado: true, fecha: '2026-08-10' } }), ft('CR152026003', 'USUARIO SEPTIEMBRE', '900003', '2026-06-15', { remedicion: { normalizado: true, fecha: '2026-09-05' } })]),
    'BT-2026-08': camp(8, [...[1, 2, 3, 4, 5, 6].map(n => dt(n)), { ...ft('CR182026120', 'USUARIO AGOSTO', '900020', '2026-08-04', {}, { inspeccion: '2026-08-15', memoFirmado: '2026-08-20', memoEnviado: '2026-08-21', memoAprobado: '2026-08-22', pttoSolicitado: '2026-08-13' }), ct: 'DS900107' }, dt(8), { ...caso('DA182026101', 'USUARIO 1', '910001', 'DS910001', 2), tipo: 'DA' }, { ...caso('CR182026121', 'USUARIO FALLIDO', '900021', 'DS900021'), resultado: { medicion: 'fallida' } }, caso('CR182026122', 'USUARIO PENDIENTE', '900022', 'DS900022')]),
  };
  const reclamos = { r1: { codigo: 'RE182026901', nombre: 'RECLAMO UNO', nc: '900051', area: 'CPT BT', recibido: '2026-08-03', motivo: 'Bajo voltaje' }, r2: { codigo: 'RE182026902', nombre: 'RECLAMO DOS', nc: '900052', area: 'CPT BT', recibido: '2026-08-05', motivo: 'Bajo voltaje' }, r3: { codigo: 'RE172026903', nombre: 'DE JULIO', nc: '900053', area: 'CPT BT', recibido: '2026-07-05', motivo: 'Bajo voltaje' } };
  const inst = (id, cod, ini, ret) => ({ caso: cod, serie: `SN-${id}`, areaInstalacion: 'CPT BT', fechaInstalacion: ini, fechaRetiro: ret, retirado: true, fechaRetiroReal: ret, fechaRegistro: `${ini}T10:00:00` });
  // El primero se retiró el 12 y no se inspeccionó (vencía el 21); el segundo se retiró el 28
  const analizadores = { i1: inst('i1', 'RE182026901', '2026-08-04', '2026-08-12'), i2: inst('i2', 'RE182026902', '2026-08-20', '2026-08-28') };
  await page.addInitScript(() => { window.copiado = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copiado.push(t); } } }); });
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos, analizadores } }); await cerrarAlerta(page); await verControl(page, 'casos');
  await page.locator('.ctl-reportes summary').click(); await foto('reportes-menu', page);
  // El menú cabe en el celular y nada lo tapa
  for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => [...document.querySelectorAll('.ctl-reportes-menu .hero-btn')].map(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4)); }))).toEqual([true, true, true]); } await page.getByRole('button', { name: /Resumen del mes/ }).click(); const v = page.getByRole('dialog', { name: 'Resumen del mes' });
  // Abre en el último mes terminado, con todo al 31 de agosto
  await expect(v.locator('.cal-nav b')).toHaveText('Agosto 2026'); await expect(v.locator('.resm-tx b')).toHaveText('Resumen de agosto de 2026');
  await expect(v.locator('.resm-tx p')).toHaveText([
    'En agosto se midieron 8 usuarios de campaña y 1 salió fuera de tolerancia (12.5 %). Además, 1 medición de armónicos. Falló 1 medición. Falta 1 caso por medir o analizar.',
    'Se recibieron 2 reclamos, 1 dentro del plazo y 1 con atraso.',
    'Se cerró 1 caso fuera de tolerancia, en 74 días. Al 31 de agosto quedaban 3 abiertos: 1 por vencer y 1 vencido. La compensación del vencido iba en $1,319.55 y subía $13.89 cada día.',
    'El mayor atraso estaba en el presupuesto de INNOVA: 2 casos esperaban, 23 días en promedio.',
    'El DS900107 suma 3 casos desde marzo y tiene pendiente recalibrar la red.']);
  await foto('resumen-cel', v); await v.getByRole('button', { name: 'Copiar texto' }).click(); await expect(page.locator('#toast')).toContainText('Resumen copiado'); expect((await page.evaluate(() => window.copiado))[0]).toMatch(/^Resumen de agosto de 2026\n\nEn agosto se midieron 8 usuarios/);
  // Corregido: se copia lo escrito y al cambiar de mes avisa
  await v.getByRole('button', { name: 'Corregir antes de copiar' }).click(); await v.getByLabel('Texto').fill('Resumen de agosto\n\nTexto del equipo.'); await foto('resumen-corregir', v); await v.getByRole('button', { name: 'Copiar texto' }).click(); await expect.poll(() => page.evaluate(() => window.copiado.at(-1))).toBe('Resumen de agosto\n\nTexto del equipo.');
  await page.evaluate(() => { window.confirm = () => false; }); await v.getByRole('button', { name: 'Mes siguiente' }).click(); await expect(v.getByLabel('Texto')).toHaveValue(/Texto del equipo/); await page.evaluate(() => { window.confirm = () => true; }); await v.getByRole('button', { name: 'Mes siguiente' }).click();
  // El mes en curso va a la fecha de hoy
  await expect(v.locator('.cal-nav b')).toHaveText('Septiembre 2026 (en curso)'); await expect(v.getByRole('button', { name: 'Mes siguiente' })).toBeDisabled(); await expect(v.locator('.resm-tx')).toContainText('En septiembre no hubo campaña.'); await expect(v.locator('.resm-tx')).toContainText('No entraron reclamos.'); await expect(v.locator('.resm-tx')).toContainText('Se cerró 1 caso fuera de tolerancia, en 82 días. Al 23 de septiembre quedan 2 abiertos: 1 vencido.');
  await page.setViewportSize({ width: 1360, height: 860 }); await v.getByRole('button', { name: 'Mes anterior' }).click(); await foto('resumen-pc', page); await v.getByTitle('Cerrar').click(); await expect(v).toHaveCount(0);
});
