// Para visitar, la hoja de visita y lo guardado en el teléfono: se baja solo y abre sin señal
const { test, expect } = require('@playwright/test'); const zlib = require('zlib');
const { abrirApp, cerrarAlerta } = require('./helpers');

test.describe.configure({ timeout: 60_000 });
const PIN = '482917'; let app; const C = '2026-10_CPT-MT';
const t = Array.from({ length: 672 }, (_, i) => i * 15); const cae = i => 18 * Math.exp(-((((i % 96) / 4 - 19.5) / 1.8) ** 2)); // baja cada noche con la carga
const u = i => +(120 - cae(i) + Math.sin(i)).toFixed(1); const a = i => +(8 + 3 * cae(i)).toFixed(1); const z = x => String(x).padStart(2, '0');
const fecha = m => { const d = new Date(Date.UTC(2026, 7, 30, 0, m)); return `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:00`; };
const txt = ['Fecha y Hora,U1 [V],I1 [A]', ...t.map((m, i) => `${fecha(m)},${i === 100 ? 0 : u(i)},${a(i)}`)].join('\n');
const inst = (caso, retiro, x = {}) => ({ serie: 'SN-' + caso.slice(-3), caso, lugar: 'Calle de prueba', fechaInstalacion: '2026-08-30', fechaRetiro: retiro, retirado: true, fechaRetiroReal: retiro, areaInstalacion: 'CPT BT', fechaRegistro: '2026-08-30', ...x });
const analisis = { params: { red: 'urbano_bt', fases: 1, nominal: 120, kva: 25 }, fecha: '2026-09-13', archivos: { tension: 'a.txt' }, resultado: { tension: { febNoPer: 0.083 } } };
const datos = () => ({
  equipos: { e1: { serie: 'SN-1', modelo: 'PQ' } },
  analizadores: { r1: inst('RE182026701', '2026-09-12', { lat: 13.7, lng: -89.2, analisisReclamo: analisis }), r2: inst('RE182026702', '2026-09-20'), r3: inst('CR1O2026201', '2026-09-05', { areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT' }) },
  reclamos: {
    'RE-1': { codigo: 'RE182026701', nombre: 'Usuario Uno', direccion: 'Colonia Ejemplo 12', nc: '700001', medidor: 'M-701', ct: 'CT701', area: 'CPT BT', motivo: 'Voltaje bajo', recibido: '2026-08-28' },
    'RE-2': { codigo: 'RE182026702', nombre: 'Usuario Dos', nc: '700002', area: 'CPT BT', recibido: '2026-08-28' } },
  campanas: { [C]: { area: 'CPT MT', casos: { CR1O2026201: { codigo: 'CR1O2026201', codigoEnte: 'CR1O2026201', tipo: 'CR', nombre: 'Usuario Tres', nc: '700003', direccionEnte: 'Barrio Prueba', ct: 'CT703', lat: 13.6, lng: -89.1,
    resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8.3, graficas: true, fecha: '2026-09-06', analisis: { nominal: 120, tolerancia: 0.07 } } },
    CR1O2026202: { codigo: 'CR1O2026202', codigoEnte: 'CR1O2026202', tipo: 'CR', nombre: 'Dentro', resultado: { medicion: 'valida', tolerancia: 'dentro', febNoPer: 1, graficas: true } } } } },
  series: { [C]: { CR1O2026201: { inicio: fecha(0), fin: fecha(t.at(-1)), t, U: { 1: { v: t.map((_, i) => u(i)) } }, I: { 1: { v: t.map((_, i) => a(i)) } }, nominal: 120, tolerancia: 0.07 } } },
  archivosReclamo: { r1: { tension: { nombre: 'a.txt', gz: zlib.gzipSync(txt).toString('base64') } } },
});
const abrir = async (page, tab) => { await cerrarAlerta(page); await page.evaluate(x => { setAreaFiltro('todas'); switchTab(x); }, tab); };
const fila = (page, c) => page.locator(`.vis-fila[data-codigo="${c}"]`);
test.afterEach(async () => { expect(app.errores, 'errores de JavaScript en la página').toEqual([]); });

test.describe('en el teléfono', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('las mediciones de los casos abiertos se bajan solas; sin señal abren la hoja, la gráfica y lo revisado', async ({ page }) => {
    app = await abrirApp(page, { usuario: null, cuentas: { 'David García': PIN }, datos: datos() });
    await page.getByText('David García').first().click(); for (const d of PIN) await page.locator('.pin-tecla', { hasText: new RegExp(`^${d}$`) }).click();
    await expect(page.locator('#app')).toContainText('Hola, David'); await abrir(page, 'visitas');
    await expect(page.locator('.vis-estado')).toContainText('Los 3 abren sin señal', { timeout: 20_000 }); await expect(page.locator('.vis-estado')).toContainText('Guardados hoy a las 12:00 p. m.');
    const g = await page.evaluate(async () => (await import('/js/data/boveda.js')).guardados());
    expect(g).toContain(`series/${C}/CR1O2026201`); expect(g).toContain('archivosReclamo/r1'); expect(g.join()).not.toContain('CR1O2026202'); // el que quedó dentro ya no se visita
    await page.evaluate(() => abrirTelefono()); await expect(page.locator('.vis')).toContainText('Listo para salir sin señal'); await expect(page.locator('.vis-fila', { hasText: 'Mediciones y dibujos' }).locator('em')).toHaveText('2');
    // Se cierra y se abre sin nada de señal
    await page.addInitScript(() => { window.__SIN_RED__ = true; }); await page.goto('/'); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 10_000 }); await expect(page.locator('#franja-conexion')).toContainText('Ves lo guardado', { timeout: 10_000 });
    await abrir(page, 'visitas'); await expect(page.locator('.vis-estado')).toContainText('Los 3 abren sin señal'); await fila(page, 'RE182026701').click();
    const hoja = page.locator('.vis-hoja'); await expect(hoja.locator('.vis-medicion h2')).toHaveText('Medición, del 30 de agosto al 5 de septiembre'); await expect(hoja.locator('.vis-graf svg').first()).toBeVisible();
    for (const x of ['700001', 'M-701', 'CT701, 25 kVA', '120 V, Monofásico', 'Colonia Ejemplo 12', '8.3 %']) await expect(hoja).toContainText(x);
    expect(await hoja.locator('.vis-num b').nth(1).innerText()).toMatch(/^10\d\.\d V$/); // el corte no cuenta como mínima
    await expect(hoja.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', 'https://www.google.com/maps?q=13.7,-89.2');
    const p = hoja.locator('.vis-revisar button').first(); await p.click(); await expect(p).toHaveAttribute('aria-checked', 'true'); await expect(page.locator('#franja-conexion')).toContainText('Falta enviar 1 cambio');
    await page.evaluate(() => goBack()); await fila(page, 'CR1O2026201').click(); await expect(hoja.locator('.vis-graf svg').first()).toBeVisible();
    await page.evaluate(() => window.__CONECTAR__(true)); await expect(page.locator('#franja-conexion')).toBeEmpty();
  });

  test('actualizar ahora sin señal lo dice; una medición que no bajó también', async ({ page }) => {
    const d = datos(); app = await abrirApp(page, { datos: d }); await abrir(page, 'visitas'); await expect(page.locator('.vis-estado')).toContainText('abren sin señal', { timeout: 20_000 });
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.records.find(r => r.id === 'r1').analisisReclamo.fecha = '2026-09-20'; switchTab('visitas'); });
    await expect(page.locator('.vis-estado')).toContainText('A 1 le falta la medición'); // cambió allá: la guardada ya no es la misma
    await page.evaluate(() => abrirTelefono()); await expect(page.locator('.vis')).toContainText('Falta poner tu PIN una vez'); await page.getByRole('button', { name: 'Actualizar ahora' }).click(); await expect(page.locator('#toast')).toContainText('Todo guardado en este teléfono');
    await page.evaluate(() => { window.__CONECTAR__(false); }); await page.getByRole('button', { name: 'Actualizar ahora' }).click(); await expect(page.locator('#toast')).toContainText('No hay señal');
  });
});

test('orden, plazos y área; la inspección y el levantamiento vuelven a la hoja', async ({ page }) => {
  app = await abrirApp(page, { datos: datos() }); await abrir(page, 'visitas');
  expect(await page.locator('.vis-fila').evaluateAll(l => l.map(e => [e.dataset.codigo, e.querySelector('em').textContent]))).toEqual([['RE182026701', 'Atrasada'], ['RE182026702', 'En 6 días'], ['CR1O2026201', expect.stringMatching(/^Día \d+ de 90$/)]]);
  await expect(page.locator('.vis-estado')).toHaveCount(0); // en la compu no se guarda nada
  await page.locator('.vis .area-sel').getByRole('button', { name: 'MT' }).click(); expect(await page.locator('.vis-fila').count()).toBe(1); await page.evaluate(() => setAreaFiltro('todas'));
  // En la compu se entra desde Agenda del día: en el menú sale solo en el teléfono
  await expect(page.locator('nav.bottom-nav button[title="Para visitar"]')).toHaveCount(0); await page.evaluate(() => switchTab('agenda')); await page.getByRole('button', { name: 'Para visitar: 3 casos con la inspección pendiente' }).click();
  await fila(page, 'RE182026702').click(); await expect(page.locator('.vis-hoja')).toContainText('no tiene su medición guardada'); await expect(page.getByRole('button', { name: 'Sin ubicación' })).toBeDisabled();
  await page.evaluate(() => goBack()); await fila(page, 'RE182026701').click(); await expect(page.locator('.vis-revisar button').first()).toBeVisible();
  await page.getByRole('button', { name: 'Inspección', exact: true }).click(); await expect(page.locator('.vis')).toHaveCount(0); await page.evaluate(() => goBack()); await expect(page.locator('.vis-hoja h1')).toHaveText('RE182026701');
  await page.getByRole('button', { name: 'Levantar red' }).click(); await expect(page.locator('.vis')).toHaveCount(0);
  const nuevo = (await app.escrituras()).find(e => String(e[1]).startsWith('levantamientos')); expect(JSON.stringify(nuevo)).toContain('RE182026701');
  await page.evaluate(() => cerrarLevantamiento()); await expect(page.locator('.vis-hoja h1')).toHaveText('RE182026701');
  // Campaña: no tiene formulario, se marca hecha y sale de la lista
  await page.evaluate(() => goBack()); await fila(page, 'CR1O2026201').click(); await page.getByRole('button', { name: 'Inspección hecha' }).click(); await expect(page.locator('.vis-fila')).toHaveCount(2);
  expect((await app.escrituras()).some(e => e[1] === `campanas/${C}/casos/CR1O2026201/ft/solucion/hitos/inspeccion`)).toBe(true);
});

test('nada se sale ni queda chico entre 320 y 1920', async ({ page }) => {
  app = await abrirApp(page, { datos: datos() }); await abrir(page, 'visitas');
  for (const w of [320, 360, 390, 768, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const paso of ['lista', 'hoja', 'telefono']) {
      await page.evaluate(p => { if (p === 'telefono') return abrirTelefono(); switchTab('visitas'); if (p === 'hoja') abrirVisita('', 'RE-1'); }, paso); if (paso === 'hoja') { if (!await page.locator('.vis-hoja').count()) { await fila(page, 'RE182026701').click(); } await expect(page.locator('.vis-graf svg').first()).toBeVisible(); }
      const mal = await page.evaluate(() => { const v = e => e.getClientRects().length; const l = document.documentElement.scrollWidth > innerWidth ? ['ancho'] : [];
        document.querySelectorAll('.vis button:not(.area-sel button), .vis a').forEach(e => { if (v(e) && e.getBoundingClientRect().height < 43) l.push('bajo ' + e.textContent.trim()); });
        document.querySelectorAll('.vis h1, .vis h2, .vis b, .vis small, .vis dd, .vis em, .vis button').forEach(e => { if (v(e) && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) l.push('cortado ' + e.textContent.trim().slice(0, 30)); }); return l; });
      expect(mal, `${w} ${paso}`).toEqual([]);
    }
  }
});
