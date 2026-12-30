// En la compu los datos también quedan guardados y cifrados (decisión del equipo): si la red tarda, la app abre con ellos
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta } = require('./helpers');

test.use({ viewport: { width: 1366, height: 768 } }); test.describe.configure({ timeout: 60_000 });
const PIN = '482917'; let app;
test.afterEach(async () => { expect(app.errores, 'errores de JavaScript en la página').toEqual([]); });
const guardado = page => expect.poll(() => page.evaluate(async () => (await (await import('/js/data/boveda.js')).leer('_t'))?.valor || 0), { timeout: 15_000 }).toBeGreaterThan(0);
const teclear = (page, pin) => page.keyboard.type(pin);
const cruda = page => page.evaluate(async () => {
  const bd = await new Promise(ok => { const r = indexedDB.open('cpt-boveda'); r.onsuccess = () => ok(r.result); }); const s = bd.transaction('datos').objectStore('datos');
  const claves = await new Promise(ok => { const r = s.getAllKeys(); r.onsuccess = () => ok(r.result); }); const todo = await new Promise(ok => { const r = s.getAll(); r.onsuccess = () => ok(r.result); }); bd.close();
  return { claves, texto: todo.map(x => new TextDecoder('latin1').decode(x.d)).join('') };
});

test('Guarda cifrado; si la red no contesta abre con lo guardado, y al llegar los datos se pone al día', async ({ page }) => {
  app = await abrirApp(page); await cerrarAlerta(page); await guardado(page);
  const c = await cruda(page); expect(c.claves.length).toBeGreaterThan(10); expect(c.texto).not.toContain('SN-101'); expect(c.claves.filter(k => /\|(series|archivos|dibujosDatos)/.test(k))).toEqual([]); // las mediciones no se bajan por adelantado
  await page.addInitScript(() => { window.__SIN_RED__ = true; }); await page.goto('/'); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 6000 });
  await expect(page.locator('#franja-conexion')).toContainText('Ves lo guardado', { timeout: 10_000 }); if (process.env.FOTOS) { await cerrarAlerta(page); await page.screenshot({ path: `${process.env.FOTOS}/compu-guardado.png` }); }
  await page.evaluate(() => window.__CONECTAR__(true)); await expect(page.locator('#franja-conexion')).toBeEmpty(); await expect(page.getByText('Guardado en este teléfono')).toHaveCount(0);
});

test('Entró con el PIN pero la base no contesta: abre lo guardado', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': PIN } }); await page.getByText('David García').first().click(); await expect(page.locator('.pin-tecla').first()).toBeVisible(); await teclear(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David'); await guardado(page);
  await page.evaluate(() => localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T03:00:00').getTime()))); // nueve horas sin usarse
  await page.addInitScript(() => { window.__BASE_MUDA__ = true; }); await page.goto('/'); await page.getByText('David García').first().click({ timeout: 12_000 }); await expect(page.locator('.pin-tecla').first()).toBeVisible();
  await page.waitForTimeout(3000); await teclear(page, PIN); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 8000 });
});

test('Lo guardado se ve de una vez, aunque Firebase y la base todavía no contesten; lo nuevo entra después sin avisos', async ({ page }) => {
  app = await abrirApp(page); await cerrarAlerta(page); await guardado(page);
  await page.addInitScript(() => { window.__AUTH_MUDO__ = true; window.__RETENER__ = ['*']; let desde = 0; document.addEventListener('DOMContentLoaded', () => { desde = performance.now(); // ya cargaron los archivos
    new MutationObserver(() => { if (!window.tardo && document.getElementById('app').textContent.includes('Hola, David')) window.tardo = performance.now() - desde; }).observe(document.getElementById('app'), { childList: true }); }); });
  await page.goto('/'); await expect(page.locator('#app')).toContainText('Hola, David'); expect(await page.evaluate(() => window.tardo)).toBeLessThan(2000); // antes esperaba 2.5 s antes de empezar
  await expect(page.locator('#franja-conexion')).not.toContainText('Señal débil'); await page.evaluate(() => window.__SOLTAR__());
});

test('En la mañana: los perfiles salen sin esperar a Firebase y con el PIN se ve lo guardado mientras entra la cuenta', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': PIN } }); await page.getByText('David García').first().click(); await teclear(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David'); await guardado(page); const hace9h = () => localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T03:00:00').getTime()));
  await page.evaluate(hace9h); await page.addInitScript(() => { window.__AUTH_MUDO__ = true; }); await page.goto('/'); await expect(page.locator('#app')).toContainText('Selecciona tu perfil', { timeout: 2000 });
  await expect(page.locator('#toast')).toContainText('se cerró por no usarse en 8 horas'); await page.getByText('David García').first().click(); await expect(page.locator('.pin-tecla').first()).toBeVisible();
  await teclear(page, '111111'); await page.waitForTimeout(1500); await expect(page.locator('#app')).not.toContainText('Hola, David'); // un PIN equivocado no abre nada
  await page.evaluate(hace9h); await page.goto('/'); await page.getByText('David García').first().click(); await expect(page.locator('.pin-tecla').first()).toBeVisible(); await teclear(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 3000 }); // la cuenta sigue sin contestar
});

test('Si el PIN se cambió en otro aparato, el de antes muestra lo guardado solo hasta que Firebase dice que no: se sale y se pide el nuevo', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': PIN } }); await page.getByText('David García').first().click(); await teclear(page, PIN);
  await expect(page.locator('#app')).toContainText('Hola, David'); await guardado(page); await page.evaluate(() => localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T03:00:00').getTime())));
  await page.addInitScript(() => { window.__AUTH__.cuentas['david-garcia@usuarios.nettracker.app'] = '735190'; }); await page.goto('/'); await page.getByText('David García').first().click(); await expect(page.locator('.pin-tecla').first()).toBeVisible();
  await teclear(page, PIN); await expect(page.locator('#app')).toContainText('PIN incorrecto', { timeout: 6000 }); await expect(page.locator('#app')).not.toContainText('Hola, David');
  await teclear(page, '735190'); await expect(page.locator('#app')).toContainText('Hola, David', { timeout: 6000 }); expect(await page.evaluate(async () => (await import('/js/state.js')).state.sesionLocal)).toBe(false);
});

test('Dos pestañas que abren a la vez usan la misma llave', async ({ page, context }) => {
  app = await abrirApp(page, { usuario: null }); const otra = await context.newPage(); await otra.route(/gstatic|cdnjs|jsdelivr|unpkg|googleapis/, r => r.abort()); await otra.goto('/js/arranque.js');
  const abrir = p => p.evaluate(async () => { const b = await import('/js/data/boveda.js'); await b.abrirConSesion('David García', 'u1'); });
  await Promise.all([abrir(page), abrir(otra)]);
  await page.evaluate(async () => (await import('/js/data/boveda.js')).guardar('campanas', { a: 1 })); await otra.evaluate(async () => (await import('/js/data/boveda.js')).guardar('reclamos', { b: 2 }));
  expect(await otra.evaluate(async () => (await (await import('/js/data/boveda.js')).leer('campanas'))?.valor)).toEqual({ a: 1 }); expect(await page.evaluate(async () => (await (await import('/js/data/boveda.js')).leer('reclamos'))?.valor)).toEqual({ b: 2 });
});

test('Lo que se teclea apenas se toca el perfil no se pierde', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, cuentas: { 'David García': PIN } });
  const teclas = await page.evaluate(pin => { entrarComo('David García'); [...pin].forEach(k => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))); return document.querySelectorAll('.pin-puntos i.lleno').length; }, PIN); // sin dar tiempo a buscar el perfil
  expect(teclas).toBe(6); await expect(page.locator('#app')).toContainText('Hola, David');
});
