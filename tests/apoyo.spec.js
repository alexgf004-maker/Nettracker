// Pruebas del apoyo para decidir: riesgo antes de medir, resumen del mes, costo de esperar y escáner de viñetas.
// Todos los datos son inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const fotos = page => async (n, loc = page) => { if (process.env.FOTOS) { await page.waitForTimeout(350); await loc.screenshot({ path: `${process.env.FOTOS}/${n}.png`, ...(loc === page ? { fullPage: true } : {}) }); } };
const seSalen = page => page.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.tabla-scroll, .pasos-tabs, .inv-vistas, .memo-chips, .ini-tarjetas, .ini-paisaje'); }).map(e => e.className).slice(0, 5));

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
  await abrir('BT-2026-10'); const fila = n => page.locator('.camp-t tbody tr', { hasText: n });
  // Una marca por tema: el usuario (dos veces, aunque en agosto también tuvo la DA) y su transformador
  await expect(fila('USUARIO UNO').locator('.pil')).toHaveText(['2 veces FT', 'DS pendiente']); await expect(fila('USUARIO DOS').locator('.pil')).toHaveText(['DS pendiente']); await expect(fila('USUARIO TRES').locator('.pil')).toHaveText(['DS con 2 FT']); await expect(fila('USUARIO CUATRO').locator('.pil')).toHaveText(['Salió 4.62 %']);
  // Resuelto de fondo: al mismo usuario se le recuerda en amarillo y a los vecinos ya no se les marca
  await expect(fila('USUARIO NUEVE').locator('.pil.man')).toHaveText(['1 vez FT']); await expect(fila('USUARIO ONCE').locator('.pil')).toHaveCount(0); await expect(fila('USUARIO CINCO').locator('.pil')).toHaveCount(0);
  await foto('riesgo-cel'); for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); }
  const marcados = page.locator('.res-cont').getByRole('button', { name: /Antecedentes/ }); await expect(marcados).toHaveText('5 Antecedentes'); await marcados.click(); await expect(page.locator('.camp-t tbody tr')).toHaveCount(5); await marcados.click(); await expect(page.locator('.camp-t tbody tr')).toHaveCount(8);
  // Al tocar el caso se lee por qué, con el enlace a los de antes
  await fila('USUARIO UNO').click(); const v = page.locator('.modal'); await expect(v).toContainText('Este usuario ya tuvo otros 3 casos'); await expect(v).toContainText('El DS900107 ya tenía pendiente: Recalibrar la red. Red en #4.'); await foto('riesgo-caso', v); await v.locator('.modal-cerrar').click();
  await page.setViewportSize({ width: 1360, height: 860 }); await expect(page.locator('.camp-t th', { hasText: 'Antecedentes' })).toBeVisible(); await foto('riesgo-pc');
  // En la primera campaña no hay nada antes: ni columna ni botón
  await abrir('BT-2026-03'); await expect(page.locator('.camp-t tbody tr')).toHaveCount(4); await expect(page.locator('.camp-t th', { hasText: 'Antecedentes' })).toHaveCount(0); await expect(marcados).toHaveCount(0);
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
  await page.locator('.ctl-cab .ctl-reportes summary').click(); await foto('reportes-menu', page);
  // El menú cabe en el celular y nada lo tapa
  for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => [...document.querySelectorAll('.ctl-reportes-menu .hero-btn')].map(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4)); }))).toEqual([true, true, true, true]); } await page.getByRole('button', { name: /Resumen del mes/ }).click(); const v = page.getByRole('dialog', { name: 'Resumen del mes' });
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

test('fechas: equipos libres para ese día con los que se retiran antes, y aviso si uno asignado no llega o si no alcanzan', async ({ page }) => {
  const foto = fotos(page); const clave = '2026-10_CPT-MT';
  const enCampo = (serie, n, codigo, fechaInstalacion, fechaRetiro) => ({ serie, equipoId: n, caso: codigo, lugar: 'COLONIA INVENTADA', fechaInstalacion, fechaRetiro, areaInstalacion: 'CPT MT', fechaRegistro: `${fechaInstalacion}T08:00` });
  const equipos = { a1: { serie: 'MT-01', area: 'CPT MT' }, a2: { serie: 'MT-02', area: 'CPT MT' }, a3: { serie: 'MT-03', area: 'CPT MT' }, a4: { serie: 'MT-04', area: 'CPT MT' }, a5: { serie: 'MT-05', area: 'CPT MT', condicion: 'fuera' }, b1: { serie: 'BT-01', area: 'CPT BT' } };
  const analizadores = { r2: enCampo('MT-02', 'a2', 'CR192026102', '2026-09-15', '2026-09-25'), r3: enCampo('MT-03', 'a3', 'CR192026103', '2026-09-20', '2026-10-10'), r4: enCampo('MT-04', 'a4', 'CR192026104', '2026-09-10', '2026-09-20') };
  const listo = { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80 };
  const x = (n, fecha, equipo) => caso(`CR1O202620${n}`, `USUARIO ${n}`, `90020${n}`, `DS90020${n}`, null, { mult: listo, programa: { fecha, ...(equipo ? { equipo } : {}) } });
  const campanas = { [clave]: { ...camp(10, [x(1, '1', 'MT-03'), x(2, '1', 'MT-01'), x(4, '1'), x(5, '1'), x(3, '2', 'MT-01')]), area: 'CPT MT', fechas: { 1: { instalacion: '2026-09-28', retiro: '2026-10-06' }, 2: { instalacion: '2026-10-05', retiro: '2026-10-13' } } } };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores, campanas, reclamos: {} } }); await cerrarAlerta(page);
  await app.ejecutar(k => { abrirCampanaTrabajo(k); setCampanaVista('fechas'); setFechaTab(k, '1'); }, clave);
  // El que sigue en campo ese día, el que está en otra Fecha que se cruza, y cuántos hay libres para los que faltan
  const avisos = page.locator('.camp-avisos li'); await expect(page.getByRole('button', { name: 'Asignar los 2 que faltan' })).toBeVisible();
  await expect(avisos).toHaveText(['MT-03 sigue en campo hasta el 10/10 (CR192026103)', 'MT-01 también está en la Fecha 2 (CR1O2026203)', 'Para el 28/09 hay 1 equipo libre de CPT MT y faltan 2. De otra área hay 1']);
  await foto('fecha-equipos-cel'); for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); }
  // La ventana ofrece el que se retira antes; no el atrasado, el que no llega ni el fuera de servicio. El comprometido va al final
  await page.getByLabel('Equipo de CR1O2026204').click(); const ventana = page.locator('.eqf-modal');
  await expect(ventana.locator('.page-sub').first()).toHaveText('USUARIO 4 · 2 disponibles para el 28/09'); await expect(ventana.locator('.eqf-op b')).toHaveText(['MT-02', 'BT-01', 'MT-01']);
  await expect(ventana.locator('.eqf-op').first()).toContainText('En campo con CR192026102, se retira el 25/09'); await expect(ventana.locator('.eqf-op').last()).toContainText('Ya asignado a CR1O2026202 (Fecha 1), CR1O2026203 (Fecha 2)');
  await foto('fecha-equipo-ventana'); await ventana.locator('.eqf-op').first().click(); await expect(ventana.locator('.modal-titulo')).toHaveText('Equipo para CR1O2026205'); await ventana.locator('.eqf-op').first().click();
  await expect(ventana).toHaveCount(0); await expect(avisos).toHaveText(['MT-03 sigue en campo hasta el 10/10 (CR192026103)', 'MT-01 también está en la Fecha 2 (CR1O2026203)']);
  // La otra Fecha: si se instala cuando la primera ya terminó, el equipo se puede repetir
  await app.ejecutar(k => setFechaTab(k, '2'), clave); await expect(avisos).toHaveText(['MT-01 también está en la Fecha 1 (CR1O2026202)']);
  await app.ejecutar(k => setDatoFecha(k, '2', 'instalacion', '2026-10-06'), clave); await expect(page.locator('.camp-avisos')).toHaveCount(0);
  // Lo programado para después del retiro no estorba; lo programado encima, sí. Los de otra campaña se comparan por fecha
  const r = await page.evaluate(async () => {
    const { choquesFecha, equiposParaFecha } = await import('/js/domain/equipos-fecha.js'); const eq = [{ id: 'a', serie: 'A', area: 'CPT MT' }]; const prog = (i, f) => [{ id: 'r', serie: 'A', equipoId: 'a', caso: 'C-9', fechaInstalacion: i, fechaRetiro: f }];
    const campanas = { x: { area: 'CPT MT', fechas: { 1: { instalacion: '2026-10-05', retiro: '2026-10-13' } }, casos: { k: { codigo: 'K', programa: { fecha: '1', equipo: 'A' } } } }, y: { area: 'CPT BT', fechas: { 1: { instalacion: '2026-10-12', retiro: '2026-10-20' }, 2: {} }, casos: { m: { codigo: 'M', programa: { fecha: '1', equipo: 'A' } } } } };
    const base = { equipos: eq, campanas, hoy: '2026-09-23', clave: 'x', n: '1' }; const solo = { ...base, campanas: { x: campanas.x } };
    return { despues: choquesFecha({ ...solo, registros: prog('2026-10-13', '2026-10-20') }), encima: choquesFecha({ ...solo, registros: prog('2026-10-10', '2026-10-20') }).map(c => [c.tipo, c.desde, c.retiro]), otra: choquesFecha({ ...base, registros: [] }).map(c => [c.tipo, c.clave, c.caso]), sinFecha: choquesFecha({ ...base, registros: [], campanas: { ...campanas, y: { ...campanas.y, casos: { m: { codigo: 'M', programa: { fecha: '2', equipo: 'A' } } } } } }), libre: equiposParaFecha({ ...solo, id: 'k', registros: prog('2026-10-13', '2026-10-20') }).libres };
  });
  expect(r).toEqual({ despues: [], encima: [['campo', '2026-10-10', '2026-10-20']], otra: [['fecha', 'y', 'M']], sinFecha: [], libre: 1 });
});

test('Inicio: la Fecha que se instala pronto y no está lista, y la campaña a la que ya no le alcanzan las CR', async ({ page }) => {
  const foto = fotos(page); const clave = '2026-10_CPT-MT'; const claveBT = '2026-10_CPT-BT'; const res = medicion => ({ resultado: { medicion } });
  const listo = { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80 };
  const x = (n, extra) => caso(`CR1O202620${n}`, `USUARIO ${n}`, `90020${n}`, `DS90020${n}`, null, { mult: listo, ...extra });
  const mt = { ...camp(10, [x(1, { programa: { fecha: '1', equipo: 'SN-105' } }), x(2, { programa: { fecha: '1' } }), x(3, { programa: { fecha: '1' }, mult: { estado: 'Acceso denegado' } }), x(4, res('valida')), x(5, res('fallida')), x(6, res('no_medida')), x(7, res('fallida'))]), area: 'CPT MT', obligatorios: 5,
    fechas: { 1: { instalacion: '2026-09-25', retiro: '2026-10-03' }, 2: { instalacion: '2026-10-05', retiro: '2026-10-13' } } };
  const bt = camp(10, [caso('CR1O2026001', 'USUARIO BT', '900301', 'DS900301', null, { programa: { fecha: '1', equipo: 'SN-106' } }), caso('CR1O2026002', 'USUARIO BT 2', '900302', 'DS900302', null, { programa: { fecha: '2', equipo: 'SN-106' } })], { fechas: { 1: { instalacion: '2026-09-23', retiro: '2026-10-01', cartas: { fecha: '2026-09-22' } }, 2: { instalacion: '2026-09-24', retiro: '2026-10-02' } } });
  await page.setViewportSize({ width: 390, height: 844 });
  app = await abrirApp(page, { datos: { ...fixture, analizadores: {}, equipos: { e6: fixture.equipos.e6, e7: fixture.equipos.e7 }, campanas: { [clave]: mt, [claveBT]: bt }, reclamos: {} } }); await cerrarAlerta(page);
  await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('dashboard'); });
  // La que no se mide no cuenta; la Fecha que todavía está lejos (05/10) no sale
  const item = t => page.locator('.ini-prioridades .ini-item', { hasText: t }); const grupo = t => page.locator('.ini-prioridades .bloque', { hasText: t });
  await expect(item('Preparar la Fecha 1 de Octubre 2026').first()).toContainText('CPT BT · 1 sin enviar a Despachos'); await expect(item('Preparar la Fecha 1 de Octubre 2026').first()).toContainText('Se instala hoy'); await expect(item('Preparar 2 Fechas')).toContainText('La primera, mañana');
  await item('Preparar 2 Fechas').click(); await expect(item('CPT BT · 1 sin enviar a Despachos, sin cartas')).toBeVisible(); await expect(item('CPT MT · 1 sin equipo, 2 sin enviar a Despachos')).toBeVisible();
  // Traía 7 CR para 5 obligatorias: con 2 fallidas, 1 que no se midió y 1 con el acceso denegado quedan 2 por medir y faltan 4
  await expect(item('Ya no alcanzan las CR de Octubre 2026')).toContainText('CPT MT · faltan 4 válidas y quedan 2 por medir o analizar'); await foto('inicio-fechas-cr'); expect(await seSalen(page)).toEqual([]);
  // Cada uno lleva a su pantalla
  await item('CPT MT · 1 sin equipo').click(); await expect(page.locator('.paso-tab.active')).toContainText('Fechas'); await expect(page.locator('.fecha-tab.activo')).toContainText('Fecha 1');
  await app.ejecutar(() => switchTab('dashboard')); await item('Ya no alcanzan las CR').click(); await expect(page.locator('.paso-tab.active')).toContainText('Resultados');
  // Al enviarla a Despachos deja de salir; la campaña que ya se entregó, tampoco. Un listado que no traía las obligatorias no avisa
  const r = await page.evaluate(async ([mt, bt]) => {
    const { calcularPendientes } = await import('/js/domain/pendientes.js'); const ver = (campanas, registros = []) => calcularPendientes({ registros, campanasGuardadas: campanas, hoy: '2026-09-23' }).filter(p => ['fecha', 'margen'].includes(p.clase)).map(p => `${p.clase} ${p.clave} ${p.n || ''}`.trim());
    const inst = c => ({ id: c, caso: c, areaInstalacion: 'CPT MT', fechaInstalacion: '2026-09-25', fechaRetiro: '2026-10-03' }); const corta = { ...mt, casos: Object.fromEntries(Object.entries(mt.casos).slice(0, 4)) };
    return { todo: ver({ mt, bt }), enviada: ver({ mt }, [inst('CR1O2026201'), inst('CR1O2026202')]), entregada: ver({ mt: { ...mt, entrega: { fecha: '2026-09-22' } } }), corta: ver({ mt: { ...corta, fechas: {} } }) };
  }, [mt, bt]);
  expect(r).toEqual({ todo: ['fecha bt 1', 'fecha bt 2', 'fecha mt 1', 'margen mt'], enviada: ['margen mt'], entregada: [], corta: [] });
});

test('ícono de la app instalada: el número es lo atrasado y lo de hoy que dice Inicio, y cambia con los datos', async ({ page }) => {
  await page.addInitScript(() => { window.__insignia = []; navigator.setAppBadge = async n => { window.__insignia.push(n); }; navigator.clearAppBadge = async () => { window.__insignia.push(0); }; });
  app = await abrirApp(page, { datos: fixture }); await cerrarAlerta(page); await app.ejecutar(() => switchTab('dashboard'));
  const deInicio = () => page.evaluate(() => (document.querySelector('.ini-cuenta').textContent.match(/\d+/g) || []).reduce((n, x) => n + Number(x), 0)); const ultimo = () => page.evaluate(() => window.__insignia.at(-1));
  const n = await deInicio(); expect(n).toBeGreaterThan(0); expect(await ultimo()).toBe(n);
  // Sin nada atrasado ni para hoy se quita el número; volver a dibujar sin cambios no lo cuenta otra vez
  const veces = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); state.records = []; render(); const k = window.__insignia.length; render(); render(); return [k, window.__insignia.length]; });
  expect(veces[1]).toBe(veces[0]); expect(await ultimo()).toBe(await deInicio());
});

test('El menú ⋯ no se cierra si la pantalla se redibuja sola (llegan datos de otra persona) o termina una descarga, y sí al elegir o tocar fuera', async ({ page }) => {
  app = await abrirApp(page, { datos: { ...fixture } }); await cerrarAlerta(page); const redibujar = () => page.evaluate(async () => { (await import('/js/views/render.js')).render(); });
  for (const t of ['ft', 'control']) {
    await app.ejecutar(k => switchTab(k), t); const menu = page.locator('.banda .ctl-reportes, .ctl-cab .ctl-reportes').first(); await menu.locator('summary').click(); await redibujar(); await expect(menu).toHaveAttribute('open', '');
    await page.evaluate(() => { const a = document.createElement('a'); a.href = 'data:text/plain,x'; a.download = 'x.txt'; document.body.append(a); a.click(); a.remove(); }); await expect(menu).toHaveAttribute('open', '');
    await page.mouse.click(5, 500); await expect(menu).not.toHaveAttribute('open', ''); await redibujar(); await expect(menu).not.toHaveAttribute('open', '');
  }
  const menu = page.locator('.ctl-reportes').first(); await menu.locator('summary').click(); await redibujar(); await menu.locator('.ctl-reportes-menu button').first().click(); await expect(menu).not.toHaveAttribute('open', '');
});
