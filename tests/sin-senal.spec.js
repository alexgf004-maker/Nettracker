// En el teléfono sin señal: los datos quedan guardados y cifrados, la app abre con ellos, el PIN sirve y lo anotado sale al
// volver la señal
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta } = require('./helpers');

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 60_000 });
const PIN = '482917'; const cuentas = { 'David García': PIN };
let app;
const marcar = async (page, pin) => { for (const d of pin) await page.locator('.pin-tecla', { hasText: new RegExp(`^${d}$`) }).click(); };
const estado = (page, k) => page.evaluate(async c => (await import('/js/state.js')).state[c], k);
const boveda = (page, fn, ...a) => page.evaluate(async ([f, x]) => (await import('/js/data/boveda.js'))[f](...x), [fn, a]);
const franja = page => page.locator('#franja-conexion');
async function entrarYGuardar(page, opciones = {}) {
  app = await abrirApp(page, { usuario: null, cuentas, ...opciones });
  await page.getByText('David García').first().click(); await marcar(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David'); await cerrarAlerta(page);
  await expect.poll(async () => (await boveda(page, 'leer', '_t'))?.valor || 0, { timeout: 15_000 }).toBeGreaterThan(0);
}
// Se cierra la app y se abre otra vez, sin señal (o con la que se diga)
async function reabrir(page, { sinRed = true, mudo = false, antes = () => {} } = {}) {
  await page.evaluate(antes);
  await page.addInitScript(([r, m]) => { window.__SIN_RED__ = r; window.__AUTH_MUDO__ = m; }, [sinRed, mudo]);
  await page.goto('/');
}
const hace9h = () => localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T03:00:00').getTime()));
test.afterEach(async () => { expect(app.errores, 'errores de JavaScript en la página').toEqual([]); });

test('con señal se guarda todo cifrado; sin señal abre con lo guardado y la franja dice de cuándo es', async ({ page }) => {
  await entrarYGuardar(page);
  // Nada legible en el teléfono: ni nombres ni series ni el PIN
  const crudo = await page.evaluate(async () => {
    const bd = await new Promise(ok => { const r = indexedDB.open('cpt-boveda'); r.onsuccess = () => ok(r.result); });
    const todo = a => new Promise(ok => { const r = bd.transaction(a).objectStore(a).getAll(); r.onsuccess = () => ok(r.result); });
    const texto = b => new TextDecoder('latin1').decode(b); const d = await todo('datos'); const l = await todo('llaves');
    return { n: d.length, datos: d.map(x => texto(x.d)).join(''), llave: l.map(x => [x.llave.extractable, texto(x.envuelta)]), local: JSON.stringify({ ...localStorage }) };
  });
  expect(crudo.n).toBeGreaterThan(10); expect(crudo.llave[0][0]).toBe(false);
  for (const t of ['SN-101', 'David', PIN]) { expect(crudo.datos).not.toContain(t); expect(crudo.local.replace('david-garcia', '')).not.toContain(t); }
  await reabrir(page); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 10_000 });
  await expect(franja(page)).toContainText('Ves lo guardado hoy a las 12:00 p. m.', { timeout: 10_000 }); await expect(franja(page)).toContainText('se envía solo');
  expect((await estado(page, 'records')).length).toBeGreaterThan(3); expect(Object.keys(await estado(page, 'reclamos')).length).toBeGreaterThan(0);
  // Vuelve la señal: llegan los de verdad y la franja se quita
  await page.evaluate(() => window.__CONECTAR__(true)); await expect(franja(page)).toBeEmpty(); expect(await estado(page, 'datosGuardados')).toBeNull();
});

test('lo que se anota sin señal se ve, sigue ahí al cerrar y abrir, y sale solo al volver la señal', async ({ page }) => {
  await entrarYGuardar(page); await reabrir(page); await expect(franja(page)).toContainText('Ves lo guardado', { timeout: 10_000 });
  await cerrarAlerta(page); await page.evaluate(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
  await expect(franja(page)).toContainText('Faltan enviar 2 cambios; salen solos');
  const r2 = async () => (await estado(page, 'records')).find(r => r.id === 'r2').retirado; expect(await r2()).toBe(true);
  await expect.poll(async () => (await boveda(page, 'guardados', '_pend/')).length).toBe(2);
  await page.evaluate(async () => (await import('/js/data/sync.js')).guardarYa());
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cpt_por_enviar_')))).toEqual([]); // en claro no queda nada
  await page.goto('/'); await expect(franja(page)).toContainText('Faltan enviar 2 cambios', { timeout: 12_000 }); expect(await r2()).toBe(true);
  await page.evaluate(() => { window.__WRITES__.length = 0; });
  await page.evaluate(() => window.__CONECTAR__(true)); await expect(franja(page)).toBeEmpty();
  await expect.poll(async () => (await boveda(page, 'guardados', '_pend/')).length).toBe(0);
});

test('sin señal, guardar un reclamo nuevo no se queda esperando', async ({ page }) => {
  await entrarYGuardar(page); await reabrir(page); await expect(franja(page)).toContainText('Ves lo guardado', { timeout: 10_000 }); await cerrarAlerta(page);
  await page.evaluate(async () => { const { state } = await import('/js/state.js'); switchTab('reclamos'); state.nuevoReclamo = { datos: { codigo: 'RE182026777', nombre: 'Usuario Sin Red' }, area: 'CPT MT', recibido: '2026-09-23' }; await guardarNuevoReclamo(); });
  await expect(page.locator('#app')).toContainText('RE182026777'); await expect(franja(page)).toContainText('Falta enviar 1 cambio');
  expect(await page.evaluate(async () => { const f = await import('/js/firebase.js'); const r = await f.push(f.ref(f.db, 'analizadores'), { serie: 'X' }); return !!r.key; })).toBe(true);
  await page.evaluate(() => window.__CONECTAR__(true)); await expect(franja(page)).toBeEmpty();
  expect(await page.evaluate(() => window.__WRITES__.some(w => String(w[1]).startsWith('reclamos/') && w[2]?.codigo === 'RE182026777'))).toBe(true);
});

test('sesión cerrada por inactividad: el PIN abre lo guardado sin señal; lo anotado espera a la cuenta y entra sola al volver', async ({ page }) => {
  await entrarYGuardar(page); await reabrir(page, { antes: hace9h });
  await expect(page.locator('#app')).toContainText('Selecciona tu perfil', { timeout: 10_000 });
  await page.evaluate(() => { window.__WRITES__.length = 0; });
  await page.getByText('David García').first().click(); await marcar(page, '111111'); await expect(page.locator('.pin-error')).toContainText('PIN incorrecto');
  await marcar(page, PIN); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 10_000 }); await cerrarAlerta(page);
  await page.evaluate(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
  await expect(franja(page)).toContainText('Faltan enviar 2 cambios'); expect(await app.escrituras()).toEqual([]); // sin cuenta la base lo rechazaría
  await page.evaluate(() => window.__CONECTAR__(true)); await expect(franja(page)).toBeEmpty({ timeout: 10_000 });
  expect((await app.escrituras()).some(([op, ruta]) => op === 'update' && ruta === 'analizadores/r2')).toBe(true); expect(await estado(page, 'sesionLocal')).toBe(false);
});

test('se entró sin señal y se volvió a abrir: al volver la señal pide el PIN y envía', async ({ page }) => {
  await entrarYGuardar(page); await reabrir(page, { antes: hace9h });
  await page.getByText('David García').first().click({ timeout: 12_000 }); await marcar(page, PIN); await expect(franja(page)).toContainText('Ves lo guardado', { timeout: 10_000 }); await cerrarAlerta(page);
  await page.evaluate(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
  await expect.poll(async () => (await boveda(page, 'guardados', '_pend/')).length).toBe(2);
  await page.goto('/'); await expect(franja(page)).toContainText('Faltan enviar 2 cambios', { timeout: 12_000 });  await cerrarAlerta(page);
  await page.evaluate(() => { window.__WRITES__.length = 0; window.__CONECTAR__(true); });
  await expect(franja(page)).toContainText('Volvió la señal. Pon tu PIN para enviar 2 cambios'); expect(await app.escrituras()).toEqual([]);
  await franja(page).getByRole('button', { name: 'Poner PIN' }).click(); await marcar(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 10_000 }); await expect(franja(page)).toBeEmpty();
  expect((await app.escrituras()).some(([, ruta]) => ruta === 'analizadores/r2')).toBe(true);
});

test('señal muy débil: si Firebase no contesta, abre igual y el PIN sirve', async ({ page }) => {
  await entrarYGuardar(page); await reabrir(page, { mudo: true });
  await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 10_000 }); await expect(franja(page)).toContainText('Ves lo guardado');
  await reabrir(page, { mudo: true, antes: hace9h });
  await page.getByText('David García').first().click({ timeout: 12_000 }); await marcar(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 12_000 });
});

test('cambiar de perfil borra lo guardado; diez PIN equivocados sin señal también', async ({ page }) => {
  await entrarYGuardar(page); await page.evaluate(() => cerrarSesion());
  await expect.poll(() => boveda(page, 'tieneBoveda', 'David García')).toBe(false);
  await page.getByText('David García').first().click(); await marcar(page, PIN); await expect(page.locator('#app')).toContainText('Hola, David');
  await expect.poll(() => boveda(page, 'tieneBoveda', 'David García')).toBe(true);
  await page.evaluate(async () => { const b = await import('/js/data/boveda.js'); await b.cerrarBoveda(); for (let i = 0; i < 9; i++) await b.falloSinRed('David García'); });
  expect(await boveda(page, 'tieneBoveda', 'David García')).toBe(true);
  expect(await boveda(page, 'falloSinRed', 'David García')).toBe(true); expect(await boveda(page, 'tieneBoveda', 'David García')).toBe(false);
});

test('otro perfil en el mismo teléfono no envía lo que dejó el primero', async ({ page }) => {
  await entrarYGuardar(page);
  await reabrir(page, { antes: hace9h }); await page.getByText('David García').first().click({ timeout: 12_000 }); await marcar(page, PIN);
  await expect(franja(page)).toContainText('Ves lo guardado', { timeout: 10_000 }); await cerrarAlerta(page);
  await page.evaluate(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
  await page.evaluate(async () => { const { state } = await import('/js/state.js'); pedirPin(); const { USUARIOS } = await import('/js/config.js'); volverAPerfiles(); window.__otro = USUARIOS.find(u => u.nombre !== 'David García').nombre; });
  const otro = await page.evaluate(() => window.__otro); await Promise.all([page.waitForEvent('load'), page.evaluate(n => { entrarComo(n); }, otro)]);
  await expect(page.locator('#app')).toContainText('Selecciona tu perfil', { timeout: 10_000 }); expect(await app.escrituras()).toEqual([]);
  await page.getByText('David García').first().click(); await marcar(page, PIN); await expect(franja(page)).toContainText('Faltan enviar 2 cambios', { timeout: 12_000 });
});
