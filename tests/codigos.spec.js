// Pruebas del libro de códigos CPT I: quién espera código, los números de una tanda, un memo para varios casos, los
// anulados, los memos sin caso, traer los que ya se dieron de un Excel y los permisos. Todos los datos son inventados
const { test, expect } = require('@playwright/test'); const fs = require('fs'); const XLSX = require('xlsx');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const seSalen = page => page.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).map(e => e.className || e.tagName));
const anchos = async page => { for (const width of [340, 390]) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); } };

const firma = (fecha, por = 'Francisco Chulo') => ({ fecha, por });
const caso = (codigo, nombre, ct, mas = {}) => ({ codigo, tipo: codigo.slice(0, 2), nc: `9${codigo.slice(-5)}`, nombre, ct, direccion: 'CALLE DE PRUEBA', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 12.4, fecha: '2026-09-10' }, ...mas });
const medido = (codigo, estado, mas = {}) => ({ serie: `SN-${codigo}`, caso: codigo, areaInstalacion: 'CPT BT', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-08', retirado: true, fechaRetiroReal: '2026-09-08', analisisReclamo: { resultado: { tension: { estado, febNoPer: 0.1 } }, fecha: '2026-09-09' }, ...mas });
const reclamo = (codigo, nombre, ct, mas = {}) => ({ codigo, nombre, ct, nc: `8${codigo.slice(-5)}`, area: 'CPT BT', recibido: '2026-08-28', ...mas });
const BT = '2026-08_CPT-BT';
const datos = (mas = {}) => ({ ...fixture,
  campanas: { [BT]: { anio: 2026, mes: 8, area: 'CPT BT', casos: {
    a19: caso('CR182026019', 'JORGE EJEMPLO', 'DS900034'), a18: caso('CR182026018', 'CARMEN MUESTRA', 'DS900034'), a5: caso('CR182026005', 'PANADERIA DE PRUEBA', 'DS900021'),
    a40: caso('CR182026040', 'YA FIRMADO', 'DS900040', { ft: { solucion: { hitos: { memoFirmado: firma('2026-09-15') } } } }), a41: caso('CR182026041', 'DENTRO DE PRUEBA', 'DS900041', { resultado: { medicion: 'valida', tolerancia: 'dentro' } }) } },
  '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', casos: { m1: caso('CR182026900', 'DE MEDIA TENSION', 'DS900900') } } },
  analizadores: { z1: medido('RE182026003', 'FUERA DE TOLERANCIA'), z2: medido('RE182026004', 'DENTRO DE TOLERANCIA'), z3: medido('RE182026005', 'DENTRO DE TOLERANCIA', { informeEntregado: firma('2026-09-18') }), z4: medido('RE182026006', 'FUERA DE TOLERANCIA') },
  reclamos: { 'RE-82026003': reclamo('RE182026003', 'PEDRO DE PRUEBA', 'DS900077'), 'RE-82026004': reclamo('RE182026004', 'LAURA SUPUESTA', 'DS900078'), 'RE-82026005': reclamo('RE182026005', 'CON SU INFORME', 'DS900079'),
    'RE-82026006': reclamo('RE182026006', 'MOLINO DE PRUEBA', 'DS900080', { estudio: { memo: { codigo: 'CPT I-010-2026', fecha: '2026-09-20', descargado: firma('2026-09-20') } } }) },
  config: { ...(fixture.config || {}), memoBT: { ultimos: { 2026: 10 } } }, ...mas });
const abrir = async (page, { ancho = 390, usuario = 'Francisco Chulo', ...mas } = {}) => {
  await page.setViewportSize({ width: ancho, height: 844 }); app = await abrirApp(page, { usuario, datos: datos(mas), excel: true }); await cerrarAlerta(page);
  await page.evaluate(() => { window.__copiado = []; navigator.clipboard.writeText = async t => { window.__copiado.push(t); }; switchTab('codigos'); });
};
const memoBT = page => page.evaluate(() => window.__DB__.config.memoBT);
const memoDe = (page, id) => page.evaluate(([c, x]) => (window.__DB__.campanas[c].casos[x] || {}).ft?.estudio?.memo || null, [BT, id]);
const sig = (page, t) => expect(page.locator('.cod-sig b')).toHaveText(t);
const hoja = page => page.locator('.cod-hoja');

test('reglas: quién espera, qué número le toca a cada uno, el libro del año y lo que se trae del Excel', async ({ page }) => {
  await abrir(page);
  const r = await page.evaluate(async () => {
    const m = await import('/js/domain/codigos-cpt.js'); const x = {}; const c = (key, codigo, ds) => ({ key, codigo, ds });
    x.siguientes = [m.siguientes(3, 10, new Map([[12, []]])), m.siguientes(1, null, new Map())];
    const l = [c('1', 'A1', 'T1'), c('2', 'A2', 'T2'), c('3', 'A3', 'T1'), c('4', 'A4', '')]; const si = { 1: true, 2: true, 3: true, 4: true }; const ver = ms => ms.map(y => y.map(z => z.codigo).join('+'));
    x.memos = [ver(m.memosDe(l, si)), ver(m.memosDe(l, si, { T1: true })), ver(m.memosDe(l, { 2: true, 4: true }, {}, true)), ver(m.memosDe(l, {}, {}, true))];
    x.trafo = m.mismoTrafo(l, si).map(g => [g.ds, g.casos.length, g.seguidos]);
    x.numeros = [[7], [7, 8], [7, 8, 9], [7, 9, 10], [1, 3, 5, 7, 9, 11]].map(m.textoNumeros);
    // El año del código tiene que cuadrar: antes del caso, después de la hoja donde salió o de un caso de hace dos años en el año que corre, no
    const hojas = { 'DATA AL 05-01-2026': [['COD SIGET', 'COD CPT ', 'ESTADO', 'CLIENTE'], ['DF1D2025001', 'CPT I-001-2026', 'FINALIZADO', 'UNO'], ['RE152024006', 'CPT I-059-2027', 'FINALIZADO', 'MAL ESCRITO']],
      'RESUMEN AL 05-01-2026': [['OTRA', 'COSA']], 'MCI AL 01-09-2026': [['x'], ['COD. SIGET', 'COD MEMO CPT', 'ESTADO', 'NOMBRE'], ['CR182026005 ', 'cpt i-9-2026', 'ELABORACIÓN DE INFORME', 'PANADERIA'], ['CR182026018', 'ESPERA', 'MIDIENDO', ''], ['DF1D2025001', 'CPT I-001-2026', 'FINALIZADO', ''], ['CR182022007', 'CPT I-003-2026', 'FINALIZADO', 'VIEJO']] };
    const leido = m.leerCodigosExcel({ orden: Object.keys(hojas).reverse(), hojas }); x.pares = leido.pares.map(p => [p.caso, p.n, p.anio, p.nombre, p.falta, p.visto]); x.hojas = leido.hojas;
    const casos = { a5: { codigo: 'CR182026005', nombre: 'PANADERIA' } }; const plan = (reg, hoy, est) => { const p = m.planTraer(leido.pares, { campanas: { k: { casos: { a5: { ...casos.a5, ...(est ? { ft: { estudio: { memo: { codigo: est } } } } : {}) } } } }, reclamos: {}, registro: reg, hoy }); return { ...Object.fromEntries(['poner', 'iguales', 'distintos', 'fuera', 'raros'].map(k => [k, p[k].map(y => y.caso)])), ultimos: p.ultimos }; };
    x.plan = [plan({}, '2026-09-23'), plan({ 2026: { n001: { fuera: { DF1D2025001: 'UNO' } } } }, '2026-09-23', 'CPT I-009-2026'), plan({}, '2027-02-01', 'CPT I-008-2026')];
    return x;
  });
  expect(r.siguientes).toEqual([[11, 13, 14], [1]]); expect(r.memos).toEqual([['A1', 'A2', 'A3', 'A4'], ['A1+A3', 'A2', 'A4'], ['A2+A4'], []]); expect(r.trafo).toEqual([['T1', 2, false]]);
  expect(r.numeros).toEqual(['007', '007 y 008', '007 al 009', '007, 009 y 010', 'entre el 001 y el 011']);
  expect(r.hojas).toBe(2); expect(r.pares).toEqual([['DF1D2025001', 1, 2026, 'UNO', false, '2026-01-05'], ['RE152024006', 59, 2027, 'MAL ESCRITO', false, '2026-01-05'], ['CR182026005', 9, 2026, 'PANADERIA', true, '2026-09-01'], ['CR182022007', 3, 2026, 'VIEJO', false, '2026-09-01']]);
  expect(r.plan[0]).toEqual({ poner: ['CR182026005'], iguales: [], distintos: [], fuera: ['DF1D2025001'], raros: ['RE152024006', 'CR182022007'], ultimos: { 2026: 9 } });
  expect(r.plan[1]).toMatchObject({ poner: [], iguales: ['DF1D2025001', 'CR182026005'], fuera: [] }); expect(r.plan[2]).toMatchObject({ distintos: ['CR182026005'], fuera: ['DF1D2025001', 'CR182022007'], raros: ['RE152024006'] });
});

test('celular: los que esperan en orden con su número, un memo para los del mismo transformador, generar, copiar y deshacer', async ({ page }) => {
  await abrir(page); const filas = page.locator('.cod-esperan .cod-fila'); const n = page.locator('.cod-esperan .cod-n'); const marcar = t => filas.filter({ hasText: t }).getByRole('checkbox').click();
  // Las campañas por su mes y al final los reclamos (también el que salió dentro y no tiene informe); MT, el que ya entregó su informe y el dentro de campaña no salen
  await sig(page, 'CPT I-011-2026'); await expect(filas.locator('b')).toHaveText(['CR182026005', 'CR182026018', 'CR182026019', 'RE182026003', 'RE182026004']); await expect(page.locator('.cod-g span')).toHaveText(['Campaña de agosto 2026', 'Reclamos']);
  await expect(page.locator('.cod-otros')).toHaveText('1 caso ya tiene su memo y falta anotar su códigoVer'); await expect(page.getByRole('button', { name: 'Marca los que llevan memo' })).toBeDisabled(); await anchos(page);
  await page.getByRole('button', { name: 'Marcar todos' }).first().click(); await expect(n).toHaveText(['011', '012', '013', '—', '—']); await expect(page.locator('.cod-junta')).toHaveText('Estos dos son del mismo transformador.Un solo memo');
  await page.getByRole('button', { name: 'Un solo memo', exact: true }).click(); await expect(n).toHaveText(['011', '012', '012', '—', '—']); await expect(page.locator('.cod-junta')).toHaveText('Estos dos van en un solo memo, el 012.Separar');
  await page.getByRole('button', { name: 'Un solo memo para los 3' }).click(); await expect(n).toHaveText(['011', '011', '011', '—', '—']); await page.getByRole('button', { name: 'Un memo para cada uno' }).click();
  await marcar('RE182026004'); await expect(page.getByRole('button', { name: 'Generar 3 códigos, 011 al 013' })).toBeVisible(); await anchos(page);
  // Un doble toque no gasta otra tanda
  await page.evaluate(() => { generarCodigos(); generarCodigos(); }); const franja = page.locator('.cod-listo'); await expect(franja).toContainText('011 al 0133 códigos dados'); await sig(page, 'CPT I-014-2026'); await expect(filas).toHaveCount(1);
  let b = await memoBT(page); expect(b.ultimos[2026]).toBe(13); expect(b.codigos[2026]).toEqual({ n011: { que: 'memo', casos: { [`${BT}~a5`]: { codigo: 'CR182026005', nombre: 'PANADERIA DE PRUEBA' } }, ...firma('2026-09-23') },
    n012: { que: 'memo', casos: { [`${BT}~a18`]: { codigo: 'CR182026018', nombre: 'CARMEN MUESTRA' }, [`${BT}~a19`]: { codigo: 'CR182026019', nombre: 'JORGE EJEMPLO' } }, ...firma('2026-09-23') }, n013: { que: 'memo', casos: { 'reclamo~RE-82026004': { codigo: 'RE182026004', nombre: 'LAURA SUPUESTA' } }, ...firma('2026-09-23') } });
  expect(await memoDe(page, 'a19')).toEqual({ codigo: 'CPT I-012-2026', apartado: firma('2026-09-23') });
  await franja.getByRole('button', { name: 'Copiar' }).click(); expect(await page.evaluate(() => window.__copiado)).toEqual(['CR182026005\tCPT I-011-2026\nCR182026018\tCPT I-012-2026\nCR182026019\tCPT I-012-2026\nRE182026004\tCPT I-013-2026']);
  // En el libro, el que comparten dos casos es una sola línea
  await page.getByRole('button', { name: /^Libro/ }).click(); await expect(page.locator('.cod-r')).toHaveCount(4); await expect(page.locator('.cod-r').nth(1)).toContainText('CR182026018 y 019'); await expect(page.locator('.cod-r .pil')).toHaveText(['Falta el Word', 'Falta el Word', 'Falta el Word', 'Por firmar']); await anchos(page);
  // Deshacer: los números quedan libres y las marcas vuelven como estaban
  await page.getByRole('button', { name: /^Esperan/ }).click(); await franja.getByRole('button', { name: 'Deshacer' }).click(); await expect(franja).toHaveCount(0); await sig(page, 'CPT I-011-2026'); await expect(n).toHaveText(['011', '012', '012', '—', '013']);
  b = await memoBT(page); expect(b.ultimos[2026]).toBe(10); expect(Object.keys(b.codigos[2026] || {}).filter(k => b.codigos[2026][k])).toEqual([]); expect((await memoDe(page, 'a5')).codigo).toBeFalsy();
  // Si alguien toma otro después, ya no se deshace la tanda; sin señal no se da ninguno
  await page.getByRole('button', { name: /^Generar 3/ }).click(); await expect(franja).toBeVisible(); await page.evaluate(() => { window.__DB__.config.memoBT.ultimos[2026] = 14; }); await franja.getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('#toast')).toHaveText('Ya se dio otro código después: anula desde el libro los que no van');
  await marcar('RE182026003'); await page.evaluate(() => window.__CONECTAR__(false)); await page.waitForTimeout(30); await page.getByRole('button', { name: /^Generar el código/ }).click(); await expect(page.locator('#toast')).toContainText('Sin conexión: el código se asigna con señal'); expect((await memoBT(page)).ultimos[2026]).toBe(14); await page.evaluate(() => window.__CONECTAR__(true));
  // No lleva: sale de la lista y se puede regresar
  await page.getByRole('button', { name: 'No lleva código' }).click(); await expect(filas).toHaveCount(0); await expect(page.locator('.cod-otros').last()).toHaveText('1 caso no lleva códigoVer'); await page.locator('.cod-otros').last().getByRole('button', { name: 'Ver' }).click(); await page.getByRole('button', { name: 'Sí lleva' }).click(); await expect(page.locator('.cod-esperan label.cod-fila b')).toHaveText(['RE182026003']);
});

test('la hoja de un código: otro caso en el mismo memo, anular, recuperar y dejar libre; memo sin caso hasta su firma', async ({ page }) => {
  await abrir(page); const toast = page.locator('#toast'); const estado = page.locator('.cod-grande small'); const casos = hoja(page).locator('.cod-fila b');
  await page.evaluate(() => { marcarCodigo('2026-08_CPT-BT~a5', true); generarCodigos(); }); await expect(page.locator('.cod-listo')).toContainText('011Código dado'); await page.getByRole('button', { name: /^Libro/ }).click(); await page.getByRole('button', { name: 'CPT I-011-2026', exact: true }).click();
  await expect(estado).toHaveText('Falta el Word'); await hoja(page).getByLabel('Agregar un caso al mismo memo').selectOption({ label: 'CR182026018, CARMEN MUESTRA, DS900034' }); await expect(casos).toHaveText(['CR182026005', 'CR182026018']); expect(await memoDe(page, 'a18')).toMatchObject({ codigo: 'CPT I-011-2026', apartado: firma('2026-09-23') }); await anchos(page);
  await hoja(page).locator('.cod-fila', { hasText: 'CR182026018' }).getByRole('button', { name: 'Quitar' }).click(); await expect(casos).toHaveText(['CR182026005']); expect((await memoDe(page, 'a18')).codigo).toBeFalsy();
  await hoja(page).getByRole('button', { name: 'Copiar' }).click(); expect(await page.evaluate(() => window.__copiado)).toEqual(['CPT I-011-2026']);
  // Hecho fuera de la app pasa a "Por firmar". Anular pide motivo, el caso vuelve a esperar y el número no se da otra vez
  await hoja(page).getByRole('button', { name: 'Ya se hizo el memo' }).click(); await expect(estado).toHaveText('Por firmar'); await hoja(page).getByRole('button', { name: 'Anular', exact: true }).click(); await hoja(page).getByLabel('Motivo').fill('Se repitió la medición'); await hoja(page).getByRole('button', { name: 'Anular el 011' }).click();
  await expect(estado).toHaveText('Anulado'); await expect(hoja(page)).toContainText('Lo anuló Francisco Chulo el 23/09/2026: Se repitió la medición.'); expect((await memoDe(page, 'a5')).codigo).toBeFalsy(); await sig(page, 'CPT I-012-2026'); expect((await memoBT(page)).codigos[2026].n011.anulado).toEqual({ ...firma('2026-09-23'), motivo: 'Se repitió la medición', hecho: true });
  await hoja(page).getByRole('button', { name: 'Recuperar' }).click(); await expect(estado).toHaveText('Por firmar'); expect(await memoDe(page, 'a5')).toMatchObject({ codigo: 'CPT I-011-2026' }); await expect(hoja(page).getByRole('button', { name: 'Dejar libre el número' })).toHaveCount(0); await hoja(page).getByRole('button', { name: 'Cerrar' }).click();
  // Sin caso: pide de qué es, toma el siguiente y se puede dejar libre mientras sea el último
  await page.getByRole('button', { name: /^Esperan/ }).click(); await page.getByRole('button', { name: 'Código para un memo sin caso' }).click(); await expect(page.locator('.cod-grande b')).toHaveText('CPT I-012-2026'); await hoja(page).getByRole('button', { name: 'Dar el código' }).click(); await expect(toast).toHaveText('Escribe de qué es el memo');
  await hoja(page).getByLabel('¿De qué es el memo?').fill('Revisión del alimentador AL900'); await anchos(page); await hoja(page).getByRole('button', { name: 'Dar el código' }).click(); await expect(estado).toHaveText('Por firmar'); expect((await memoBT(page)).codigos[2026].n012).toEqual({ que: 'otro', asunto: 'Revisión del alimentador AL900', ...firma('2026-09-23') });
  await hoja(page).getByRole('button', { name: 'Dejar libre el número' }).click(); await expect(hoja(page)).toHaveCount(0); await expect(toast).toHaveText('El 012 quedó libre'); expect((await memoBT(page)).ultimos[2026]).toBe(11);
  // Con su número escrito (ya lo dieron fuera): el siguiente parte de ahí, y uno que ya tiene dueño no se acepta
  await page.evaluate(() => abrirMemoSuelto()); await hoja(page).getByLabel('¿De qué es el memo?').fill('Revisión de la red'); await hoja(page).getByLabel('Número').fill('11'); await hoja(page).getByRole('button', { name: 'Dar el código' }).click(); await expect(toast).toHaveText('El CPT I-011-2026 ya es del caso CR182026005');
  await hoja(page).getByLabel('Número').fill('20'); await expect(page.locator('.cod-grande b')).toHaveText('CPT I-020-2026'); await hoja(page).getByRole('button', { name: 'Dar el código' }).click(); await expect(estado).toHaveText('Por firmar'); await hoja(page).getByRole('button', { name: 'Cerrar' }).click(); await sig(page, 'CPT I-021-2026');
  // Sale en Por firmar; firmado ahí, queda firmado en el libro
  await page.evaluate(() => switchTab('firmar')); const f = page.locator('.firm-fila', { hasText: 'CPT I-020-2026' }); await expect(f).toContainText('Revisión de la red, sin caso'); await f.getByRole('button', { name: /^Marcar firmado/ }).click(); await expect(f).toHaveCount(0);
  await page.evaluate(() => switchTab('codigos')); await page.getByRole('button', { name: /^Libro/ }).click(); await expect(page.locator('.cod-r').first().locator('.pil')).toHaveText('Firmado');
});

test('en qué número van y el código que ya tiene un caso: sigue desde ahí y avisa si ya es de otro', async ({ page }) => {
  await abrir(page); const toast = page.locator('#toast'); await page.getByRole('button', { name: 'Cambiar' }).click(); await hoja(page).getByLabel('Último código que se dio en 2026').fill('9'); await hoja(page).getByRole('button', { name: 'Guardar' }).click(); await expect(toast).toHaveText('El CPT I-010-2026 ya está en el libro: el último no puede ser menor');
  await hoja(page).getByLabel('Último código que se dio en 2026').fill('136'); await expect(page.locator('.cod-grande b')).toHaveText('CPT I-137-2026'); await anchos(page); await hoja(page).getByRole('button', { name: 'Guardar' }).click(); await sig(page, 'CPT I-137-2026');
  await page.getByRole('button', { name: /^Libro/ }).click(); await expect(page.locator('.cod-faltan')).toHaveText('Hay 135 números que no se sabe a quién se dieron.'); await page.getByRole('button', { name: /^Esperan/ }).click();
  // El que ya se firmó y no tiene código en la app: se escribe
  await page.locator('.cod-otros').getByRole('button', { name: 'Ver' }).click(); await page.getByRole('button', { name: 'Escribirlo' }).click(); await expect(hoja(page).getByRole('button', { name: 'Guardar' })).toBeDisabled(); await hoja(page).getByLabel('Número').fill('130'); await hoja(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(page.locator('.cod-grande small')).toHaveText('Firmado'); expect(await memoDe(page, 'a40')).toMatchObject({ codigo: 'CPT I-130-2026' }); expect((await memoDe(page, 'a40')).apartado).toBeFalsy(); expect((await memoBT(page)).ultimos[2026]).toBe(136); await hoja(page).getByRole('button', { name: 'Cerrar' }).click();
  // El de un caso que espera: con el de otro caso pregunta si es el mismo memo
  await page.evaluate(() => { window.__preguntas = []; window.confirm = t => { window.__preguntas.push(t); return true; }; marcarCodigo('reclamo~RE-82026003', true); }); await page.getByRole('button', { name: 'Ya tiene código' }).click(); await hoja(page).getByLabel('Número').fill('CPT I-010-2026'); await hoja(page).getByRole('button', { name: 'Guardar' }).click();
  await expect(hoja(page).locator('.cod-fila b')).toHaveText(['RE182026003', 'RE182026006']); expect(await page.evaluate(() => window.__preguntas)).toEqual(['El CPT I-010-2026 ya es del caso RE182026006. ¿Es el mismo memo para los dos?']);
});

test('compu: el libro al lado, traer los del MCI sin pisar nada, el año pasado, buscar y el Excel', async ({ page }) => {
  await abrir(page, { ancho: 1360 }); await expect(page.locator('.cod-tabs')).toBeHidden(); await expect(page.locator('.cod-libro')).toBeVisible(); expect(await seSalen(page)).toEqual([]);
  const wb = XLSX.utils.book_new(); const hojaDe = (nombre, filas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['COD SIGET', 'NC', 'COD CPT ', 'ESTADO', 'CLIENTE'], ...filas]), nombre);
  hojaDe('DATA AL 12-01-2026', [['DF1D2025001', 1, 'CPT I-120-2025', 'FINALIZADO', 'DEL AÑO PASADO'], ['RE152024006', 1, 'CPT I-059-2027', 'FINALIZADO', 'MAL ESCRITO']]);
  hojaDe('DATA AL 14-09-2026', [['CR182026005', 1, 'CPT I-004-2026', 'FINALIZADO', 'PANADERIA DE PRUEBA'], ['CR182026018', 1, 'CPT I-005-2026', 'ELABORACIÓN DE INFORME', 'CARMEN MUESTRA'], ['RE182026006', 1, 'CPT I-007-2026', 'FINALIZADO', 'MOLINO DE PRUEBA'], ['CR172026001', 1, 'CPT I-003-2026', 'FINALIZADO', 'NO ESTA EN LA APP'], ['CR182026019', 1, 'ESPERA', 'MIDIENDO', 'JORGE EJEMPLO']]);
  const otro = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(otro, XLSX.utils.aoa_to_sheet([['NADA']]), 'Hoja1'); const excel = (name, l) => ({ name, mimeType: 'application/vnd.ms-excel', buffer: XLSX.write(l, { type: 'buffer', bookType: 'xlsx' }) }); const archivo = excel('MCI de prueba.xlsx', wb);
  await page.getByRole('button', { name: 'Traer códigos del MCI o del Resumen' }).click(); await page.setInputFiles('#cod-archivo', excel('otro.xlsx', otro)); await expect(hoja(page).locator('.cft-av.rojo')).toHaveText('No se pudo con otro.xlsx: no tiene las columnas del código SIGET y del código CPT.');
  await page.setInputFiles('#cod-archivo', archivo); await expect(hoja(page).locator('.cod-fila')).toHaveText(['2025Hasta el 1201', '2026Hasta el 0053']); await expect(hoja(page).locator('summary')).toHaveText(['2 casos de la app quedan con su código', '1 caso tiene otro código en la app: no se cambia', '1 código con el año equivocado: no se trae']); await expect(hoja(page)).not.toContainText('dilo en Cambiar');
  await hoja(page).locator('summary').nth(1).click(); await expect(hoja(page).locator('details[open] div')).toHaveText('RE182026006 tiene CPT I-010-2026 y el archivo dice CPT I-007-2026'); await hoja(page).getByRole('button', { name: 'Traer 4 códigos' }).click(); await expect(page.locator('#toast')).toHaveText('4 códigos traídos al libro');
  const b = await memoBT(page); expect(b.ultimos).toEqual({ 2025: 120, 2026: 10 }); expect(b.codigos[2026].n003).toEqual({ que: 'memo', de: 'MCI de prueba.xlsx', fuera: { CR172026001: 'NO ESTA EN LA APP' } }); expect(await memoDe(page, 'a5')).toMatchObject({ codigo: 'CPT I-004-2026', traido: { ...firma('2026-09-23'), de: 'MCI de prueba.xlsx' } });
  await expect(page.locator('.cod-r .cod-abre')).toHaveText(['CPT I-010-2026', 'CPT I-005-2026', 'CPT I-004-2026', 'CPT I-003-2026']); await expect(page.locator('.cod-r .pil')).toHaveText(['Por firmar', 'Falta el Word', 'De antes', 'De antes']); await expect(page.locator('.cod-faltan')).toHaveText('Sin anotar a quién se dieron: 001, 002, 006, 007, 008 y 009.');
  // Los traídos no llenan "Por firmar": de esos no se sabe si ya se firmaron
  await page.evaluate(() => switchTab('firmar')); await expect(page.locator('.firm-fila b', { hasText: 'CPT I' })).toHaveText(['CPT I-010-2026']); await page.evaluate(() => switchTab('codigos'));
  // Un segundo archivo igual no trae nada nuevo
  await page.evaluate(() => abrirTraer()); await page.setInputFiles('#cod-archivo', archivo); await expect(hoja(page).locator('.cft-av.verde')).toHaveText('Todo lo del archivo ya está en el libro.'); await hoja(page).getByRole('button', { name: 'Cerrar' }).click();
  await page.getByLabel('Buscar en el libro').fill('no esta 003'); await expect(page.locator('.cod-r .cod-abre')).toHaveText(['CPT I-003-2026']); await page.getByRole('button', { name: 'Copiar CPT I-003-2026' }).click(); expect(await page.evaluate(() => window.__copiado)).toEqual(['CPT I-003-2026']); await expect(hoja(page)).toHaveCount(0); await page.getByLabel('Buscar en el libro').fill('nada de eso'); await expect(page.locator('.cod-libro')).toContainText('Nada con ese texto en 2026.'); await page.getByLabel('Buscar en el libro').fill('');
  await page.getByRole('button', { name: '2025', exact: true }).click(); await sig(page, 'CPT I-120-2025'); await expect(page.locator('.cod-esperan')).toHaveCount(0); await expect(page.locator('.cod-r')).toHaveText(/CPT I-120-2025DF1D2025001DEL AÑO PASADODe antes/); await page.getByRole('button', { name: '2026', exact: true }).click();
  const bajar = page.waitForEvent('download'); await page.getByRole('button', { name: 'Excel', exact: true }).click(); const d = await bajar; expect(d.suggestedFilename()).toBe('Codigos_CPT_2026.xlsx'); const l = XLSX.read(fs.readFileSync(await d.path()), { type: 'buffer' });
  expect(XLSX.utils.sheet_to_json(l.Sheets['Códigos 2026'], { header: 1, defval: '' }).map(f => f.slice(0, 5).join('|'))).toEqual(['CÓDIGO|CASO|USUARIO|NC|TRANSFORMADOR', 'CPT I-003-2026|CR172026001|NO ESTA EN LA APP||', 'CPT I-004-2026|CR182026005|PANADERIA DE PRUEBA|926005|DS900021', 'CPT I-005-2026|CR182026018|CARMEN MUESTRA|926018|DS900034', 'CPT I-010-2026|RE182026006|MOLINO DE PRUEBA|826006|DS900080']);
  // Año nuevo: arranca en 001, con el de antes a un toque
  await page.clock.setFixedTime(new Date('2027-01-04T08:00:00')); await page.evaluate(() => switchTab('codigos')); await sig(page, 'CPT I-001-2027'); await expect(page.locator('.cod-empieza')).toContainText('La app empieza 2027 en el 001.'); await expect(page.locator('.cod-libro')).toContainText('Todavía no hay códigos de 2027.');
  const de2027 = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(de2027, XLSX.utils.aoa_to_sheet([['COD SIGET', 'COD CPT', 'ESTADO', 'CLIENTE'], ['CR1D2026001', 'CPT I-006-2027', 'FINALIZADO', 'OTRO DE PRUEBA']]), 'DATA AL 04-01-2027');
  await page.evaluate(() => abrirTraer()); await page.setInputFiles('#cod-archivo', excel('MCI enero.xlsx', de2027)); await expect(hoja(page)).toContainText('Después de traerlos seguiría el 007-2027. Si ya se dieron más, dilo en Cambiar para no repetirlos.'); await hoja(page).getByRole('button', { name: 'Traer 1 código', exact: true }).click(); await sig(page, 'CPT I-007-2027');
});

test('del libro al memo y de vuelta: con el código apartado el memo sigue por hacer y el Word lo cumple; el cierre no lleva código', async ({ page }) => {
  await abrir(page); await page.evaluate(() => { marcarCodigo('reclamo~RE-82026004', true); generarCodigos(); }); await expect(page.locator('.cod-listo')).toBeVisible();
  // Reservado no es hecho: el expediente lo sigue pidiendo, con su código
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-82026004'); }); await expect(page.locator('#app')).toContainText('CPT I-011-2026, falta hacerlo'); await page.evaluate(() => switchTab('codigos'));
  await page.getByRole('button', { name: /^Libro/ }).click(); await page.getByRole('button', { name: 'CPT I-011-2026', exact: true }).click(); await hoja(page).getByRole('button', { name: 'Abrir el memo' }).click(); await expect(page.locator('.est-memo .pil').first()).toHaveText('CPT I-011-2026, falta el Word');
  const baja = page.waitForEvent('download'); await page.locator('.est-memo').getByRole('button', { name: 'Descargar memo (Word)' }).click(); expect((await baja).suggestedFilename()).toContain('CPT_I-011-2026'); await expect(page.locator('.est-memo .pil').first()).toHaveText('CPT I-011-2026, descargado 23/09/2026');
  await page.evaluate(() => irPasoEstudio('memo', 'cierre')); await expect(page.locator('.est-cierre')).toContainText('Correo de cierre'); await expect(page.locator('.est-cierre')).not.toContainText(/CPT I-|Word/);
  await page.getByTitle('Volver').click(); await expect(page.locator('.cod-libro .cod-r').first()).toContainText('CPT I-011-2026RE182026004LAURA SUPUESTA'); await expect(page.locator('.cod-r .pil').first()).toHaveText('Por firmar'); expect((await memoBT(page)).ultimos[2026]).toBe(11);
  // El código que se toma desde el estudio también queda en el libro
  await page.evaluate(async () => { const { tomarCodigo } = await import('/js/actions/codigos-cpt.js'); await tomarCodigo({ fecha: '2026-09-23' }, 'reclamos/RE-82026003/estudio'); }); expect((await memoBT(page)).codigos[2026].n012).toEqual({ que: 'memo', casos: { 'reclamo~RE-82026003': { codigo: 'RE182026003', nombre: 'PEDRO DE PRUEBA' } }, ...firma('2026-09-23') });
});

test('un código que se dio a un cierre se ve en el libro, no se repite y se puede anular sin tocar el del memo', async ({ page }) => {
  const base = datos().reclamos; const con = base['RE-82026006']; const cierre = { codigo: 'CPT I-011-2026', descargado: firma('2026-09-21') };
  await abrir(page, { reclamos: { ...base, 'RE-82026006': { ...con, estudio: { ...con.estudio, cierre } } }, config: { ...(fixture.config || {}), memoBT: { ultimos: { 2026: 11 }, codigos: { 2026: { n011: { que: 'cierre', casos: { 'reclamo~RE-82026006': { codigo: 'RE182026006', nombre: 'MOLINO DE PRUEBA' } }, ...firma('2026-09-21') } } } } } });
  await sig(page, 'CPT I-012-2026'); await page.getByRole('button', { name: /^Libro/ }).click(); const fila = page.locator('.cod-r', { hasText: 'CPT I-011-2026' }); await expect(fila).toContainText('cierre del caso, MOLINO DE PRUEBA');
  const estudio = () => page.evaluate(() => { const e = window.__DB__.reclamos['RE-82026006'].estudio; return [e.memo.codigo, e.cierre?.codigo || null]; });
  await page.getByRole('button', { name: 'CPT I-011-2026', exact: true }).click(); await expect(hoja(page)).toContainText('Se dio para el cierre del caso, que no lleva código: si no se usó, anúlalo.'); await hoja(page).getByRole('button', { name: 'Anular', exact: true }).click(); await expect(hoja(page)).not.toContainText('esperan código');
  await hoja(page).getByRole('button', { name: 'Anular el 011' }).click(); expect(await estudio()).toEqual(['CPT I-010-2026', null]); await expect(fila.locator('.pil')).toHaveText('Anulado'); await hoja(page).getByRole('button', { name: 'Recuperar' }).click(); expect(await estudio()).toEqual(['CPT I-010-2026', 'CPT I-011-2026']);
});

test('con los memos cerrados se ve el libro, pero no se dan códigos ni se abre el memo', async ({ page }) => {
  await abrir(page, { bloqueos: { 'francisco-chulo': { memos: true } } }); const aviso = page.locator('.pra-candado'); const cerrado = async () => { await expect(aviso).toContainText('Memos e informes'); await aviso.getByRole('button', { name: 'Entendido' }).click(); await expect(aviso).toHaveCount(0); };
  await page.evaluate(() => marcarCodigo('2026-08_CPT-BT~a5', true)); await page.getByRole('button', { name: 'Generar el código 011' }).click(); await cerrado(); await page.getByRole('button', { name: 'Cambiar' }).click(); await cerrado();
  await page.getByRole('button', { name: /^Libro/ }).click(); await page.getByRole('button', { name: 'CPT I-010-2026', exact: true }).click(); await hoja(page).getByRole('button', { name: 'Abrir el memo' }).click(); await cerrado(); expect((await memoBT(page)).ultimos[2026]).toBe(10);
  // Tampoco desde el caso de una campaña
  await page.evaluate(() => estudioCasoFT('2026-08_CPT-BT', 'a5', 'memo')); await cerrado(); await expect(page.locator('.est')).toHaveCount(0); await page.evaluate(() => estudioCasoFT('2026-08_CPT-BT', 'a5')); await expect(page.locator('.est')).toBeVisible();
});
