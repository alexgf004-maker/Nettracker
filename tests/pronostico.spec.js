// Pronóstico del día 90: el grupo "No van a llegar" de Control de casos, las fechas para llegar y el aviso en Inicio
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores, 'errores de JavaScript en la página').toEqual([]); app = null; });

// Casos inventados. Hoy es 23/09/2026. hitos: { paso: día desde la instalación }
const sumar = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function armar(casos) {
  const datos = JSON.parse(JSON.stringify(fixture)); datos.reclamos = {}; datos.analizadores = {}; datos.campanas = {};
  casos.forEach(({ n, nombre, inicio, pasos = {}, trabajo = 'menor', cerrado = false, subida = true, area = 'CPT BT' }) => {
    const id = 'r' + n; const codigo = `RE1O2026${n}`; const f = d => ({ fecha: sumar(inicio, d), por: 'X' });
    datos.reclamos[id] = { codigo, nombre, area, recibido: inicio, ft: { aviso: f(9), ...(subida ? { sistema: f(9) } : {}), solucion: { trabajo, hitos: Object.fromEntries(Object.entries(pasos).map(([k, d]) => [k, f(d)])) }, ...(cerrado ? { remedicion: { normalizado: true, fecha: sumar(inicio, 60) } } : {}) } };
    datos.analizadores['a' + n] = { serie: 'SN-' + n, caso: codigo, lugar: nombre, areaInstalacion: area, fechaInstalacion: inicio, fechaRetiro: sumar(inicio, 8), retirado: true, fechaRetiroReal: sumar(inicio, 8), reclamo: { id, medicion: 1 }, informeEntregado: { fecha: sumar(inicio, 15) }, analisisReclamo: { resultado: { tension: { estado: 'FUERA DE TOLERANCIA', febNoPer: .08 } } } };
  });
  return datos;
}
// Tres cerrados: inspección 5 días, firma 6, envío 2, aprobación 9, pedir la ejecución 3 y ejecución 21 (la mediana de cada paso)
const antes = [[0, 0], [1, -4], [2, 6]].map(([i, m]) => ({ n: 601 + i, nombre: 'Cerrado ' + i, inicio: '2026-05-0' + (i + 1), cerrado: true, pasos: { inspeccion: 13, memoFirmado: 19, memoEnviado: 21, memoAprobado: 30, ejecSolicitada: 33, ejecutado: 54 + m } }));
const TARDE = { n: 621, nombre: 'Panadería El Modelo', inicio: '2026-07-27', pasos: { inspeccion: 13, memoFirmado: 40, memoEnviado: 54 } }; // día 58: 5 + 3 + 21 días más, y 8 de remedición
const LLEGA = { n: 631, nombre: 'Farmacia La Prueba', inicio: '2026-09-03', pasos: { inspeccion: 11 } };                                        // día 20
const enDatos = (page, id) => page.evaluate(async id => { const { state } = await import('/js/state.js'); const { filasTrabajo } = await import('/js/domain/equipo-trabajo.js'); const { conPronostico } = await import('/js/domain/pronostico.js'); const f = filasTrabajo(state.campanas, state.reclamos, state.records, '2026-09-23'); return conPronostico(f, f, '2026-09-23').find(o => o.x.id === id).pron; }, id);
const irAControl = page => page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('control'); verEtapaControl('todos'); });

test('pronóstico: el que no llega al día 90 sale en su grupo, con las fechas para llegar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: armar([...antes, TARDE, LLEGA]) }); await cerrarAlerta(page);
  const p = await enDatos(page, 'r621'); expect(p).toMatchObject({ cierre: '2026-10-30', dia: 95, limite: '2026-10-25', tarde: 5, sinDato: false });
  expect(p.pasos.map(q => [q.k, q.ritmo, q.para])).toEqual([['memoAprobado', '2026-09-28', '2026-09-23'], ['ejecSolicitada', '2026-10-01', '2026-09-26'], ['ejecutado', '2026-10-22', '2026-10-17']]);
  expect((await enDatos(page, 'r631')).tarde).toBeLessThan(0); expect(await enDatos(page, 'r601')).toBeNull();
  // Inicio: en riesgo, no vencido; abre las fechas
  await page.getByRole('button', { name: 'Ambas', exact: true }).click(); await expect(page.locator('.ini-cuenta')).toHaveText('1 en riesgo'); const tarjeta = page.locator('.ini-tarjeta'); await expect(tarjeta).toHaveCount(1); await expect(tarjeta).toContainText('Cerraría 5 días tarde');
  await tarjeta.click(); const hoja = page.locator('.pron'); await expect(hoja).toContainText('A este ritmo cierra 5 días tarde'); await hoja.getByTitle('Cerrar').click(); await expect(hoja).toHaveCount(0);
  // Control: el grupo y su fila; el que sí llega sigue en plazo
  await irAControl(page); const grupo = page.locator('.ctl-grupo[data-grupo="nollega"]'); await expect(grupo).toContainText('No van a llegar al día 90'); await expect(grupo.locator('.ctl-fila')).toHaveCount(1);
  await expect(grupo.locator('.ctl-fila')).toContainText(/Hay que ganar 5 días\. Lo que más tarda: la ejecución, 21 días/); await expect(grupo.locator('.ctl-fila')).toContainText('Cerraría el 30/10');
  await grupo.locator('.ctl-fila').click(); await expect(hoja.locator('tbody tr')).toHaveText([/DELSUR aprueba el memo\s*28\/9\s*hoy/, /Agregar al FNE\s*1\/10\s*26\/9/, /Trabajo ejecutado\s*22\/10\s*17\/10/, /Remedición, 8 días\s*30\/10\s*25\/10/]); await expect(hoja).toContainText('21 días, según 3 casos');
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1366, 768]]) { await page.setViewportSize({ width, height }); expect(await page.evaluate(() => { const h = document.querySelector('.pron'); const c = h.getBoundingClientRect(); return h.scrollWidth <= h.clientWidth + 1 && c.right <= innerWidth + 1 && [...h.querySelectorAll('td, th')].every(e => e.scrollWidth <= e.clientWidth + 1); }), `en ${width}`).toBe(true); }
  await hoja.getByRole('button', { name: 'Abrir el caso' }).click(); await expect(hoja).toHaveCount(0); expect(await page.evaluate(async () => (await import('/js/state.js')).state.ftEdit.id)).toBe('r621');
});

test('pronóstico: sin casos suficientes no avisa de más, y lo que ya se puede penalizar o se ejecutó no se repite', async ({ page }) => {
  const otro = (n, inicio, pasos, mas = {}) => ({ n, nombre: 'Caso ' + n, inicio, pasos, ...mas });
  app = await abrirApp(page, { datos: armar([...antes, TARDE,
    otro(641, '2026-06-29', { inspeccion: 13 }),                                                                        // día 86: ya está por penalizarse
    otro(642, '2026-07-27', { inspeccion: 13, memoAprobado: 40, ejecSolicitada: 50, ejecutado: 56 }),                    // ejecutado: solo falta remedir
    otro(643, '2026-08-05', { inspeccion: 13, memoFirmado: 20, memoEnviado: 22, memoAprobado: 40, pttoSolicitado: 44 }, { trabajo: 'mayor' }), // sin datos del presupuesto
    otro(644, '2026-07-27', { inspeccion: 13, memoFirmado: 40, memoEnviado: 54 }, { subida: false })]) }); await cerrarAlerta(page);  // nadie registró la subida
  expect(await enDatos(page, 'r642')).toBeNull(); const m = await enDatos(page, 'r643'); expect(m.sinDato).toBe(true); expect(m.pasos.filter(q => q.sinDato).map(q => q.k)).toEqual(['pttoRecibido', 'pttoAprobado']); expect(m.cierre).toBe('2026-10-23'); // 3 + 19 (la mediana con el 642) + 8 días, por lo menos
  // En Inicio, juntos en una tarjeta, después de lo que se penaliza; al abrirla, uno por uno
  await page.getByRole('button', { name: 'Ambas', exact: true }).click(); await expect(page.locator('.ini-cuenta')).toContainText('1 por penalizarse, 2 en riesgo'); const t = page.locator('.ini-tarjeta').nth(1); await expect(t).toContainText('2 casos no van a llegar al día 90');
  await t.click(); await expect(page.locator('.ini-lista .ini-item')).toHaveCount(2); await expect(page.locator('.ini-lista')).not.toContainText('Subir el caso al sistema'); // con el memo enviado ya se subió
  await page.evaluate(() => verPronostico('reclamo', 'r643')); await expect(page.locator('.pron')).toContainText('Todavía no se sabe si llega'); await expect(page.locator('.pron tbody tr').first()).toContainText('sin dato'); await page.evaluate(() => cerrarPronostico());
  await irAControl(page); await expect(page.locator('.ctl-grupo[data-grupo="dia90"]')).toContainText('RE1O2026641'); const g = page.locator('.ctl-grupo[data-grupo="nollega"]'); await expect(g.locator('.ctl-fila')).toHaveCount(2); await expect(g).not.toContainText('subir la medición'); await expect(page.locator('.ctl-grupo').first()).toHaveAttribute('data-grupo', 'dia90');
  // Con solo dos casos de antes no se sabe cuánto tarda nada: no hay aviso. Y no cambia el semáforo que usan el MCI y los reportes
  const r = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { filasTrabajo } = await import('/js/domain/equipo-trabajo.js'); const { conPronostico } = await import('/js/domain/pronostico.js'); const { tareaControl } = await import('/js/domain/control.js'); const f = filasTrabajo(state.campanas, state.reclamos, state.records, '2026-09-23'); const x = l => l.find(o => o.x.id === 'r621');
    return { pocos: conPronostico(f, f.filter(o => ['r601', 'r602'].includes(o.x.id)), '2026-09-23').filter(o => tareaControl(o).k === 'nollega').length, semaforo: [x(f).semaforo, x(conPronostico(f, f, '2026-09-23')).semaforo] }; });
  expect(r.pocos).toBe(0); expect(r.semaforo[0]).toBe(r.semaforo[1]);
  await page.evaluate(() => setControlVista('equipo')); await expect(page.locator('.eqt-p').first()).toContainText('2 no llegan al día 90');
});
