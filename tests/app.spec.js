// Pruebas automáticas de NetTracker: recorren la app con datos de ejemplo
// (tests/fixture.js) y una Firebase falsa en memoria. Ver tests/README.md
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, enArchivos, fixture } = require('./helpers');

const app$ = page => page.locator('#app');
// Análisis (Graficar y reclamos): cambia de vista (Medición, Cortes, Armónicos, TAP, Datos)
const verVista = (page, t) => page.locator('.an-tabs').getByRole('tab', { name: new RegExp('^' + t) }).click();
// Navega con el menú; en celular las secciones que no caben están en "Más"
async function nav(page, texto) {
  const boton = page.locator('nav.bottom-nav button:visible', { hasText: texto });
  if (await boton.count()) return boton.first().click();
  await page.locator('nav.bottom-nav button', { hasText: 'Más' }).click();
  await page.locator('.mas-item', { hasText: texto }).click();
}

// Levantamiento: pestañas de la hoja de abajo (Marcar, Punto, Vanos, Más)
// Caso FT: abre un paso de la línea de vida (para marcarlo, corregir su fecha o deshacerlo)
const verPaso = (caso, k) => caso.locator(`[data-paso="${k}"] button.cft-pt`).click();
// En la compu, la pestaña del panel. En el celular: Lista y su pestaña (los vanos se abren todos), Marcar cierra la hoja y Más va en ⋯
const pestana = async (page, t) => {
  if (!await page.locator('.lev-movil').count()) return page.locator('.lev-tab', { hasText: t }).first().click();
  const cerrar = page.locator('.lev-hoja-x'); if (await cerrar.count()) await cerrar.click();
  if (t === 'Marcar') return; if (t === 'Más') return page.locator('.lev-menu summary').click();
  await page.locator('.lev-ver-lista').click(); if (t !== 'Vanos') await page.locator('.lev-tab', { hasText: t }).click();
};
const abrirVano = (page, t) => page.locator('.lev-tabla .lev-vano > .lev-tr', { hasText: t }).click();

// Cada prueba termina verificando que no hubo errores de JavaScript
let app;
test.afterEach(async () => {
  expect(app.errores, 'errores de JavaScript en la página').toEqual([]);
});

// Inspección del reclamo: abre las secciones que estén cerradas
async function abrirSecciones(page) {
  for (const k of await page.locator('.insp-sec:not(.on)').evaluateAll(l => l.map(x => x.dataset.sec))) await page.locator(`.insp-sec[data-sec="${k}"] .insp-sec-t`).click();
}

test.describe('Perfiles', () => {
  const marcar = async (page, pin) => { for (const d of pin) await page.locator('.pin-tecla', { hasText: new RegExp(`^${d}$`) }).click(); };

  test('seguridad: si nadie usa la app en 8 horas, la sesión se cierra y pide el PIN otra vez', async ({ page }) => {
    // Último uso hace 9 horas en este dispositivo (la fecha de prueba es el 23/09/2026 12:00)
    await page.addInitScript(() => { if (window === window.top) localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T03:00:00').getTime())); });
    app = await abrirApp(page);
    await expect(app$(page)).toContainText('Selecciona tu perfil');
    await expect(page.locator('#toast')).toContainText('se cerró por no usarse en 8 horas');
  });

  test('seguridad: con uso reciente la sesión sigue abierta y queda anotado el último uso', async ({ page }) => {
    await page.addInitScript(() => { if (window === window.top) localStorage.setItem('cpt_actividad', String(new Date('2026-09-23T05:00:00').getTime())); });
    app = await abrirApp(page);
    await expect(app$(page)).toContainText('Hola, David');
    expect(Number(await page.evaluate(() => localStorage.getItem('cpt_actividad')))).toBe(new Date('2026-09-23T12:00:00').getTime());
  });

  test('la primera vez cada quien crea su PIN de 6 dígitos (dos veces): queda una cuenta de Firebase y entra', async ({ page }) => {
    app = await abrirApp(page, { usuario: null });
    await expect(app$(page)).toContainText('Selecciona tu perfil');
    await page.getByText('David García').first().click();
    await expect(app$(page)).toContainText('Crea tu PIN');
    await expect(page.locator('.pin-puntos i')).toHaveCount(6);
    await marcar(page, '123456');
    await expect(app$(page)).toContainText('Confirma tu PIN');
    await marcar(page, '999999');
    await expect(page.locator('.pin-error')).toContainText('no coinciden');
    await marcar(page, '123456'); await marcar(page, '123456');
    await expect(app$(page)).toContainText('Hola, David');
    // La cuenta queda en Auth (el PIN es la contraseña); en la base solo la marca de que ya tiene cuenta
    expect(await page.evaluate(() => window.__AUTH__.cuentas)).toEqual({ 'david-garcia@usuarios.nettracker.app': '123456' });
    const escrituras = await app.escrituras();
    expect(escrituras.find(([op, ruta]) => op === 'set' && ruta === 'cuentas/david-garcia')[2]).toEqual({ creado: expect.any(String) });
    expect(JSON.stringify(escrituras)).not.toContain('123456'); // el PIN no se guarda en la base
    // Transición a las cuentas autorizadas: con las reglas actuales, el perfil que entra queda anotado solo (y el administrador con su marca)
    expect(escrituras).toContainEqual(['set', 'autorizados/uid-david-garcia@usuarios.nettracker.app', { perfil: 'David García', fecha: '2026-09-23', admin: true }]);
  });

  test('reglas nuevas: una cuenta sin autorizar no ve datos, deja su solicitud y entra cuando el administrador la autoriza', async ({ page }) => {
    await page.addInitScript(() => { window.__DENEGAR__ = ['autorizados']; }); // como Firebase con las reglas nuevas
    app = await abrirApp(page, { usuario: null });
    await page.getByText('Samuel Villalobos').click();
    await marcar(page, '246810'); await marcar(page, '246810');
    await expect(app$(page)).toContainText('Cuenta por autorizar');
    await expect(app$(page)).not.toContainText('Hola, Samuel');
    const uid = 'uid-samuel-villalobos@usuarios.nettracker.app';
    expect(await app.escrituras()).toContainEqual(['set', `solicitudes/${uid}`, { perfil: 'Samuel Villalobos', fecha: '2026-09-23' }]);
    // No se pidieron los datos de la app
    expect((await page.evaluate(() => window.__LECTURAS__)).filter(r => !r.startsWith('autorizados'))).toEqual([]);
    // El administrador la autoriza: al volver a intentar entra
    await page.evaluate(u => { window.__DENEGAR__ = []; window.__DB__.autorizados = { [u]: { perfil: 'Samuel Villalobos', fecha: '2026-09-23' } }; }, uid);
    // La app revisa la autorización dos veces al entrar (al iniciar sesión y con el aviso de Firebase): si la segunda
    // llega después de autorizar, entra sola y el botón ya no está (falló así en CI). Las dos formas valen; el toque lleva
    // tope porque, si el botón se va entre mirarlo y tocarlo, se quedaría esperándolo (también falló así en CI)
    const boton = page.getByRole('button', { name: 'Ya me autorizaron: entrar' });
    await expect(async () => {
      if (await boton.isVisible()) await boton.click({ timeout: 1000 });
      await expect(app$(page)).toContainText('Hola, Samuel', { timeout: 1000 });
    }).toPass({ timeout: 10000 });
  });

  test('reglas nuevas: el administrador sin autorizar ve su identificador y cómo agregarse en la consola', async ({ page }) => {
    await page.addInitScript(() => { window.__DENEGAR__ = ['autorizados']; });
    app = await abrirApp(page, { usuario: null });
    await page.getByText('David García').click();
    await marcar(page, '135790'); await marcar(page, '135790');
    await expect(app$(page)).toContainText('Esta es la cuenta del administrador');
    await expect(page.locator('.uid-admin code')).toHaveText('uid-david-garciausuariosnettrackerapp'); // el uid del simulador lleva @ y puntos; los de Firebase son alfanuméricos
    await expect(app$(page)).not.toContainText('Ya le llegó la solicitud al administrador');
  });

  test('respaldo de datos (administrador): peso de cada parte, descarga de toda la base y fecha del último respaldo', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.config = { ...(datos.config || {}), respaldo: { fecha: '2026-08-01', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => toggleMenuPerfil());
    await page.getByRole('button', { name: 'Respaldo de datos' }).click();
    const modal = page.locator('.respaldo');
    await expect(modal.locator('.aviso').first()).toContainText('Último respaldo: 2026-08-01 por David García (hace 53 días)');
    await expect(modal).toContainText('Instalaciones de equipos');
    await expect(modal).toContainText('Uso de la base:');
    const descarga = page.waitForEvent('download');
    await modal.getByRole('button', { name: /Descargar respaldo/ }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('respaldo-nettracker-2026-09-23.json');
    const json = JSON.parse(require('fs').readFileSync(await archivo.path(), 'utf8'));
    expect(json.analizadores).toEqual(datos.analizadores);
    expect(json.campanas).toEqual(datos.campanas);
    expect(json).not.toHaveProperty('pines');
    expect(await app.escrituras()).toContainEqual(['set', 'config/respaldo', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(modal.locator('.aviso').first()).toContainText('(hoy)');
  });

  test('respaldo de datos: solo el administrador lo ve en su menú', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Samuel Villalobos' });
    await cerrarAlerta(page);
    await app.ejecutar(() => toggleMenuPerfil());
    await expect(page.getByRole('button', { name: 'Respaldo de datos' })).toHaveCount(0);
  });

  test('cuentas autorizadas (administrador): solicitudes, autorizar, quién falta y copiar las reglas', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.solicitudes = { 'uid-nuevo': { perfil: 'Samuel Villalobos', fecha: '2026-09-20' } };
    datos.autorizados = { 'uid-viejo': { perfil: 'Samuel Villalobos', fecha: '2026-01-01' } }; // su cuenta anterior (PIN borrado)
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => toggleMenuPerfil());
    await page.getByRole('button', { name: 'Cuentas autorizadas' }).click();
    const modal = page.locator('.cuentas-aut');
    await expect(modal.locator('.fila[data-uid="uid-nuevo"]')).toContainText('Samuel Villalobos');
    await expect(modal.locator('.cuentas-reglas .aviso')).toContainText('Sin cuenta autorizada todavía:');
    await modal.locator('.fila[data-uid="uid-nuevo"]').getByRole('button', { name: 'Autorizar' }).click();
    const esc = await app.escrituras();
    expect(esc).toContainEqual(['set', 'autorizados/uid-nuevo', { perfil: 'Samuel Villalobos', fecha: '2026-09-23', por: 'David García' }]);
    expect(esc).toContainEqual(['remove', 'solicitudes/uid-nuevo']);
    expect(esc).toContainEqual(['remove', 'autorizados/uid-viejo']); // la cuenta vieja del mismo perfil
    await expect(modal.locator('.fila[data-uid="uid-nuevo"]')).toContainText('por David García');
    await expect(modal.locator('.fila', { hasText: 'Administrador' })).toHaveCount(1);
    // Copiar las reglas nuevas para pegarlas en la consola de Firebase
    await page.evaluate(() => { window.__copiado = null; navigator.clipboard.writeText = t => { window.__copiado = t; return Promise.resolve(); }; });
    await modal.locator('.cuentas-reglas summary').click();
    await modal.getByRole('button', { name: 'Copiar reglas' }).click();
    await expect.poll(() => page.evaluate(() => window.__copiado)).toContain("root.child('autorizados').child(auth.uid).exists()");
  });

  test('cuentas autorizadas: el administrador autorizado sin su marca se la pone al entrar y ve las solicitudes', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.solicitudes = { 'uid-fran': { perfil: 'Samuel Villalobos', fecha: '2026-09-23' } };
    datos.autorizados = { 'uid-david-garcia@usuarios.nettracker.app': { perfil: 'David García', fecha: '2026-09-22', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    expect(await app.escrituras()).toContainEqual(['update', 'autorizados/uid-david-garcia@usuarios.nettracker.app', { admin: true }]);
    await app.ejecutar(() => toggleMenuPerfil());
    await page.getByRole('button', { name: 'Cuentas autorizadas' }).click();
    const modal = page.locator('.cuentas-aut');
    await expect(modal.locator('.fila[data-uid="uid-fran"]')).toContainText('Samuel Villalobos');
    await expect(modal.locator('.fila', { hasText: 'David García' }).getByRole('button', { name: 'Quitar' })).toHaveCount(0); // no se quita a sí mismo
  });

  test('cuentas autorizadas: si no se pueden leer las solicitudes, lo dice', async ({ page }) => {
    await page.addInitScript(() => { window.__DENEGAR__ = ['solicitudes']; });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => toggleMenuPerfil());
    await page.getByRole('button', { name: 'Cuentas autorizadas' }).click();
    await expect(page.locator('.cuentas-aut .aviso-rojo')).toContainText('No se pudieron leer las solicitudes');
  });

  test('en la compu el PIN se escribe con el teclado: números, numérico, Retroceso y Esc', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    app = await abrirApp(page, { usuario: null, cuentas: { 'Samuel Villalobos': '432100' } });
    const llenos = page.locator('.pin-puntos i.lleno');
    await page.getByText('Samuel Villalobos').click(); await expect(page.locator('.pin-ayuda')).toBeVisible();
    await page.keyboard.type('43x'); await expect(llenos).toHaveCount(2); // las letras no cuentan
    await page.keyboard.press('Backspace'); await expect(llenos).toHaveCount(1);
    await page.keyboard.press('Escape'); await expect(app$(page)).toContainText('Selecciona tu perfil');
    await page.getByText('Samuel Villalobos').click(); await expect(llenos).toHaveCount(0);
    await page.keyboard.type('111111'); await expect(page.locator('.pin-error')).toContainText('PIN incorrecto');
    await page.keyboard.type('4321'); await page.keyboard.press('Numpad0'); await page.keyboard.press('Numpad0');
    await expect(app$(page)).toContainText('Hola, Samuel');
    await page.keyboard.type('123'); await expect(page.locator('.pin-puntos')).toHaveCount(0); // ya adentro no hace nada
  });

  test('con cuenta: un PIN equivocado no deja entrar y el correcto sí', async ({ page }) => {
    app = await abrirApp(page, { usuario: null, cuentas: { 'Samuel Villalobos': '432100' } });
    await page.getByText('Samuel Villalobos').click();
    await expect(app$(page)).toContainText('Ingresa tu PIN de 6 números');
    await marcar(page, '111111');
    await expect(page.locator('.pin-error')).toContainText('PIN incorrecto');
    await expect(app$(page)).not.toContainText('Hola, Samuel');
    await marcar(page, '432100');
    await expect(app$(page)).toContainText('Hola, Samuel');
  });

  test('sin sesión no se lee nada de la base', async ({ page }) => {
    app = await abrirApp(page, { usuario: null });
    await expect(app$(page)).toContainText('Selecciona tu perfil');
    expect(await page.evaluate(() => window.__LECTURAS__)).toEqual([]);
  });

  test('cambiar de perfil cierra la sesión de Firebase; el administrador puede borrar un PIN', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.locator('.user-chip').click();
    await page.locator('.perfil-menu button', { hasText: 'Samuel Villalobos' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['remove', 'cuentas/samuel-villalobos']);
    await page.locator('.user-chip').click();
    await page.getByRole('button', { name: 'Cambiar de perfil' }).click();
    await expect(app$(page)).toContainText('Selecciona tu perfil');
    await expect(app$(page)).not.toContainText('Vicente Ramos');
    await page.reload();
    await expect(app$(page)).toContainText('Selecciona tu perfil'); // la sesión ya no se recuerda
  });
});

test.describe('Navegación', () => {
  test('todas las pestañas cargan sin errores', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await expect(app$(page)).toContainText('Lo que urge');
    for (const [pestana, texto] of [['Campañas', 'Agosto 2026'], ['Reclamos', 'USUARIO DE PRUEBA'], ['Requerimientos', 'C-001'], ['Seguimiento FT', 'No hay casos fuera de tolerancia']]) {
      await nav(page, pestana);
      await expect(app$(page)).toContainText(texto);
    }
    await nav(page, 'Instalaciones');
    await expect(app$(page)).toContainText('SN-100');
    await nav(page, 'Equipos');
    await expect(app$(page)).toContainText(/disponibles/i);
    await nav(page, 'Despachos');
    await expect(page.locator('.des')).toContainText('En campo');
    await nav(page, 'Mapa');
    await expect(app$(page)).toContainText('En el mapa');
    await nav(page, 'Inicio');
    await expect(app$(page)).toContainText(/acciones rápidas/i);
  });

  test('búsqueda global, calendario y modo oscuro', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => { toggleGlobalSearch(); setGlobalSearch('SN-102'); });
    await expect(app$(page)).toContainText('SN-102');
    await app.ejecutar(() => { toggleGlobalSearch(); toggleCal(); calNav(1); calNav(-1); });
    await app.ejecutar(() => toggleDarkMode());
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});

test.describe('Inicio', () => {
  test('varios pendientes del mismo tipo van en una fila: se abre y se hacen ahí mismo', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); const inst = (serie, lugar, fin) => ({ serie, caso: 'C-' + serie, lugar, fechaInstalacion: '2026-09-05', fechaRetiro: fin, areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-05' });
    Object.assign(datos.analizadores, { v1: inst('SN-901', 'Hotel Uno', '2026-09-14'), v2: inst('SN-902', 'Hotel Dos', '2026-09-22') });
    app = await abrirApp(page, { datos }); await cerrarAlerta(page);
    const abrir = page.locator('.ini-tarjeta[data-tarea="vencido-retiro"]'); const lista = page.locator('.ini-lista[data-lista="vencido-retiro"]');
    await expect(abrir).toHaveText(/Atrasado\s*Retirar 2 equipos\s*El más atrasado, hace 9 días\s*Ver los 2/); await expect(lista).toHaveCount(0);
    await abrir.click(); await expect(lista.locator('.ini-item')).toHaveText([/Hotel Uno\s*SN-901, hace 9 días\s*Retirar/, /Hotel Dos\s*SN-902, ayer\s*Retirar/]);
    await lista.locator('.ini-btn').first().click(); await expect(page.locator('.ret-cab')).toContainText('Hotel Uno'); // la ventana del retiro, sin salir de Inicio
    await page.locator('.ret-cab').getByRole('button', { name: 'Cerrar', exact: true }).click(); await expect(lista).toBeVisible(); await expect(page.locator('.inicio')).toBeVisible();
    await abrir.click(); await expect(lista).toHaveCount(0);
  });

  test('muestra los pendientes del área agrupados por urgencia', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    const grupo = titulo => page.locator('.grupo', { has: page.locator('.grupo-titulo', { hasText: titulo }) });
    await expect(grupo('Lo que urge')).toContainText('Cargar la campaña Agosto 2026 en el sistema CPT DELSUR');
    // El informe del reclamo va en su propio bloque, con el plazo que corre: primero la inspección
    await expect(page.locator('.inf-caso', { hasText: 'RE192026456' })).toContainText('Hacer la inspección');
    await expect(page.locator('.pendiente', { hasText: 'Entregar informe' })).toHaveCount(0);
    await expect(grupo('Próximos días')).toContainText('Retirar SN-101');
    await expect(grupo('Por hacer')).toContainText('Descargar medición de SN-201');
    // SN-102 es de CPT BT: solo aparece al ver todas las áreas
    await expect(app$(page)).not.toContainText('Retirar SN-102');
    await page.getByRole('button', { name: 'Ambas' }).click();
    await expect(grupo('Lo que urge')).toContainText('Retirar SN-102');
    await expect(app$(page)).toContainText('Validaciones de TAP (1)');
  });

  test('en celular un nombre largo no hace la página más ancha que la pantalla', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.analizadores.largo = { serie: 'SN-900', caso: 'CR1O2026299', lugar: 'INMOBILIARIA DE PRUEBA SOCIEDAD ANONIMA DE CAPITAL VARIABLE CON UN NOMBRE MUY LARGO', fechaInstalacion: '2026-09-18', fechaRetiro: '2026-09-25', areaInstalacion: 'CPT MT' };
    app = await abrirApp(page, { datos });
    await page.evaluate(() => document.querySelectorAll('.ini-junto > button[aria-expanded="false"]').forEach(b => b.click())); // y con los grupos abiertos
    await expect(page.locator('.ini-item:not(button)', { hasText: 'SN-900' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400);
  });

  test('contar pendientes solo desde una fecha deja fuera lo viejo', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await expect(page.locator('.pendiente')).toHaveCount(4); await expect(page.locator('.pendiente', { hasText: 'Subir la medición RE192026456 al sistema' })).toBeVisible();
    await expect(page.locator('.inf-caso')).toHaveCount(1);
    await page.getByRole('button', { name: 'Contar solo desde hoy' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'config/seguimientoDesde', '2026-09-23']);
    // Quedan solo los que vencen desde hoy: la campaña de agosto, la descarga, la subida y el informe eran de antes
    await expect(page.locator('.pendiente')).toHaveCount(1);
    await expect(page.locator('.inf-caso')).toHaveCount(0);
    await expect(page.locator('.pendiente')).toContainText('Retirar SN-101');
    await expect(page.locator('.desde')).toContainText('Cuenta desde el 23/09/2026');
    await page.getByRole('button', { name: 'Cambiar' }).click();
    await page.getByRole('button', { name: 'Contar todo' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'config/seguimientoDesde', null]);
    await expect(page.locator('.pendiente')).toHaveCount(4); await expect(page.locator('.pendiente', { hasText: 'Subir la medición RE192026456 al sistema' })).toBeVisible();
  });

  test('un pendiente lleva a lo que hay que hacer', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.locator('.pendiente', { hasText: 'Retirar SN-101' }).click();
    await expect(app$(page)).toContainText('Santa Tecla');
    await app.ejecutar(() => goBack());
    await expect(app$(page)).toContainText('Lo que urge');
    await page.locator('.pendiente', { hasText: 'Cargar la campaña' }).click();
    await expect(app$(page)).toContainText('Marcar como cargada en CPT DELSUR');
  });

  test('el botón de reporte abre el reporte mensual', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.getByRole('button', { name: 'Reporte mensual' }).click();
    await expect(app$(page)).toContainText('Generar Excel');
    // Lo elegido queda marcado y el mes y el año siguen siendo números (el Excel los compara así)
    const marcado = page.locator('.hoja-opc .on');
    await expect(marcado).toHaveText(['Septiembre', '2026', 'Todas']);
    await page.getByRole('button', { name: 'Agosto', exact: true }).click(); await page.getByRole('button', { name: '2025', exact: true }).click(); await page.getByRole('button', { name: 'CPT BT', exact: true }).click();
    await expect(marcado).toHaveText(['Agosto', '2025', 'CPT BT']);
    expect(await page.evaluate(async () => { const { state } = await import('/js/state.js'); return [state.reporteMes, state.reporteAnio, state.reporteArea]; })).toEqual([8, 2025, 'CPT BT']);
  });

  test('Inicio en BT: "Mediciones en campo" abre las mismas que contó, también las que instaló Campos y Servicios', async ({ page }) => {
    const inst = (serie, areaInstalacion, areaBeneficiaria) => ({ serie, caso: `RE1920269${serie.slice(-2)}`, lugar: `Lugar ${serie}`, fechaInstalacion: '2026-09-18', fechaRetiro: '2026-09-26', areaInstalacion, ...(areaBeneficiaria ? { areaBeneficiaria } : {}) });
    const analizadores = { a: inst('SN-901', 'Campos y Servicios', 'CPT BT'), b: inst('SN-902', 'Campos y Servicios', 'CPT BT'), c: inst('SN-903', 'CPT BT'), d: inst('SN-904', 'Campos y Servicios', 'CPT MT'), e: inst('SN-905', 'CPT MT') };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: { ...fixture, analizadores } }); await cerrarAlerta(page);
    const kpi = page.locator('.ini-acceso', { hasText: 'Midiendo' }); const lista = page.locator('.ag-grupo.semana .ag-fila'); const area = page.locator('.ag-hero .area-sel button.active');
    await expect(kpi).toContainText('3'); await kpi.click();
    await expect(area).toHaveText('BT'); await expect(page.locator('.ag-hero h1')).toContainText('3 en campo'); await expect(lista).toHaveCount(3);
    await expect(lista.filter({ hasText: 'SN-901' }).locator('.eq-area')).toHaveText('C y S'); // a quién le toca el retiro
    await expect(lista.filter({ hasText: 'SN-903' }).locator('.eq-area')).toHaveCount(0);
    // Con Ambas elegida en Inicio, todas
    await nav(page, 'Inicio'); await page.getByRole('button', { name: 'Ambas', exact: true }).click(); await expect(kpi).toContainText('5'); await kpi.click();
    await expect(area).toHaveText('Todas'); await expect(lista).toHaveCount(5);
    // C y S sigue siendo solo lo que instaló Campos y Servicios
    await page.locator('.ag-hero .area-sel button', { hasText: 'C y S' }).click(); await expect(lista).toHaveCount(3);
  });

  test('los números del Inicio llevan a su pantalla y el calendario lista lo que pasó un día', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await expect(page.locator('.ini-acceso')).toHaveCount(8);
    await page.locator('.ini-acceso', { hasText: 'Reclamos' }).click();
    await expect(page.locator('.rec .hero-titulo')).toHaveText('Reclamos');
    await nav(page, 'Inicio');
    await page.getByRole('button', { name: 'Ver calendario' }).click();
    await expect(page.locator('.cal-nav b')).toHaveText('Septiembre 2026');
    await page.locator('.cal-dias button:has(i)').first().click();
    await expect(page.locator('.cal-dia .hoja-fila').first()).toContainText(/Instalación|Retiro|Descarga/);
  });
});

test.describe('Trabajo', () => {
  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
  });

  test('el paso actual de la campaña no se regresa por un dato suelto que falte', async ({ page }) => {
    const caso = (n, mas = {}) => { const codigo = `CR182026${n}`; return [codigo, { codigo, codigoEnte: codigo, tipo: 'CR', nc: String(n), nombre: `USUARIO ${n}`, ct: 'CT1', medidor: 'M1', alimentador: 'AL1', urbanidad: 'U', lat: 13.7, lng: -89.2, programa: { fecha: '1' }, resultado: { medicion: 'valida', tolerancia: 'dentro' }, ...mas }]; };
    const bt = casos => ({ ...fixture, analizadores: {}, campanas: { '2026-08_CPT-BT': { anio: 2026, mes: 8, area: 'CPT BT', fechas: { 1: { instalacion: '2026-08-03', retiro: '2026-08-11' } }, casos: Object.fromEntries(casos) } } });
    const tarjeta = page.locator('.camp-card'); const paso = page.locator('.cc-paso'); const sigue = page.locator('.cc-sigue');
    // Todo medido y con atraso: toca cargarla; el dato que falta se recuerda aparte
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: bt([caso(101), caso(102, { urbanidad: '' })]) }); await cerrarAlerta(page); await nav(page, 'Campañas');
    await expect(tarjeta).toHaveCount(1); await expect(sigue).toContainText('Paso actual: Entrega · Cargar en CPT DELSUR, venció el 10/09/2026'); await expect(sigue.locator('small')).toHaveText('También queda completar 1 caso con datos faltantes');
    await expect(page.locator('.cc-paso.queda')).toHaveText(/1\s*Listado/); await expect(paso.nth(1)).toHaveClass(/ok/); await expect(paso.nth(2)).toHaveClass(/ok/); await expect(paso.nth(3)).toHaveClass(/en/);
    // En Resultados dice lo que falta de verdad: lo que está en campo o sin instalar todavía no se puede analizar
    const inst = (n, mas) => ({ serie: `SN-9${n}`, caso: `CR182026${n}`, areaInstalacion: 'CPT BT', fechaInstalacion: '2026-09-15', fechaRetiro: '2026-09-24', ...mas }); const sinRes = { resultado: null };
    const faltan = { ...bt([caso(101), caso(102, sinRes), caso(103, sinRes), caso(104, sinRes), caso(105, sinRes)]), analizadores: { a: inst(102, { retirado: true, fechaRetiroReal: '2026-09-22' }), b: inst(103, { retirado: true, fechaRetiroReal: '2026-09-22', descargaPendiente: true }), c: inst(104) } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: faltan }); await cerrarAlerta(page); await nav(page, 'Campañas');
    await expect(sigue).toHaveText('Paso actual: Resultados · Analizar 1 medición · 1 por descargar · 1 en campo · 1 por instalar');
    // La regla: el que sigue del último terminado; sin ninguno terminado, el primero; con todo listo, ninguno
    const r = await page.evaluate(async () => { const { pasoActual } = await import('/js/domain/trabajo.js'); const p = (...l) => pasoActual(l.map((ok, i) => ({ k: 'abcd'[i], ok }))); return [p(false, false, false, false), p(true, false, false, false), p(false, true, false, false), p(false, true, true, false), p(true, true, true, true)]; });
    expect(r).toEqual([{ actual: 0, atras: [] }, { actual: 1, atras: [] }, { actual: 2, atras: ['a'] }, { actual: 3, atras: ['a'] }, { actual: -1, atras: [] }]);
  });

  test('en MT, unas fechas puestas no dan por terminado el paso si quedan multiplicadores por resolver', async ({ page }) => {
    const caso = (n, mult, mas = {}) => { const codigo = `CR182026${n}`; return [codigo, { codigo, codigoEnte: codigo, tipo: 'CR', nc: String(n), nombre: `USUARIO ${n}`, mult, ...mas }]; };
    const casos = Object.fromEntries([caso(201, { configuracion: 'Delta', estado: 'Listo para medir' }, { programa: { fecha: '1' } }), caso(202, { estado: 'Pendiente de validar' })]);
    app = await abrirApp(page, { datos: { ...fixture, analizadores: {}, campanas: { '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', fechas: { 1: { instalacion: '2026-08-03', retiro: '2026-08-11' } }, casos } } } }); await cerrarAlerta(page); await nav(page, 'Campañas');
    await expect(page.locator('.cc-sigue')).toContainText('Paso actual: Precampaña'); await expect(page.locator('.cc-sigue small')).toHaveCount(0);
  });

  test('campañas agrupadas por mes; marcar la entrega quita el aviso', async ({ page }) => {
    await nav(page, 'Campañas');
    await expect(page.locator('.camp-card', { hasText: 'Septiembre 2026' }).locator('.cc-cuenta')).toHaveText(/^17\s*días para entregar$/);
    await expect(page.locator('.camp-card', { hasText: 'Agosto 2026' }).locator('.cc-cuenta')).toHaveText(/^13\s*días de atraso$/);
    await page.locator('.camp-card', { hasText: 'Agosto 2026' }).click();
    await expect(app$(page)).toContainText('DA182026201');
    await expect(app$(page)).toContainText('1 con descarga pendiente');
    await page.getByLabel('Más de esta campaña').click(); // va en el menú ⋯
    await page.getByRole('button', { name: 'Marcar como cargada en CPT DELSUR' }).click();
    expect(await app.escrituras()).toContainEqual(['set', 'campanas/2026-08_CPT-MT/entrega', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(app$(page)).toContainText('Entregada el 23/09/2026 · David García');
    await nav(page, 'Inicio');
    await expect(app$(page)).not.toContainText('Cargar la campaña Agosto 2026');
  });

  test('desde una medición de la campaña, volver regresa a la campaña', async ({ page }) => {
    await app.ejecutar(() => abrirCampanaTrabajo('2026-08_CPT-MT'));
    await page.locator('.camp-t tr', { hasText: 'DA182026201' }).click();
    await expect(app$(page)).toContainText('Quezaltepeque');
    await app.ejecutar(() => goBack());
    await expect(app$(page)).toContainText('Marcar como cargada en CPT DELSUR');
  });

  test('reclamos: primero corre la inspección (9 días del retiro) y luego el informe; marcarlo entregado', async ({ page }) => {
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await expect(page.locator('.cft-plazo')).toContainText('Inspección en 2 días');
    await expect(page.locator('.cft-plazo')).toContainText('25/09/2026');
    await expect(page.locator('.exp-medicion .cft-p[data-paso="informe"]')).toContainText('10 días después de la inspección');
    await page.getByRole('button', { name: 'Marcar informe entregado' }).click();
    expect(await app.escrituras()).toContainEqual(['update', 'analizadores/r9', { informeEntregado: { fecha: '2026-09-23', por: 'David García' } }]);
    await page.getByRole('button', { name: 'Quitar marca de informe' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'analizadores/r9', { informeEntregado: null }]);
  });

  test('requerimientos: la fecha de entrega genera el aviso en Inicio', async ({ page }) => {
    await nav(page, 'Requerimientos');
    await page.locator('.fila', { hasText: 'C-001' }).locator('input[type=date]').fill('2026-09-25');
    await expect.poll(async () => (await app.escrituras()).at(-1)).toEqual(['update', 'analizadores/r1', { entregaLimite: '2026-09-25' }]);
    await nav(page, 'Inicio');
    await expect(page.locator('.pendiente', { hasText: 'Entregar requerimiento C-001' })).toContainText('faltan 2 días');
    await nav(page, 'Requerimientos');
    await page.locator('.fila', { hasText: 'C-001' }).getByRole('button', { name: 'Entregado' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'analizadores/r1', { entregaRealizada: { fecha: '2026-09-23', por: 'David García' } }]);
  });
});

test.describe('Reglas del trabajo', () => {
  // Funciones puras de js/domain: se prueban importándolas en la página
  test('clasificación de casos y plazos', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const t = await import('/js/domain/trabajo.js');
      return {
        tipos: ['CR112026201', 'da1n2026031o00', '[DF3D2025101]', 'RE-2026-1', 'C-001', ''].map(t.tipoDeTrabajo),
        periodos: ['CR112026201', 'DA1N2026031O00', 'DF3D2025101', 'CRX'].map(t.periodoCampana),
        entregaDic: t.fechaEntregaCampana({ anio: 2026, mes: 12 }),
        informe: [t.fechaInformeReclamo('2026-09-28', { inspeccion: '2026-10-02' }), t.fechaInformeReclamo('2026-09-28', { inspeccion: '2026-09-20' }), t.fechaInformeReclamo('2026-09-28'), t.fechaInformeReclamo('2026-09-28', { remedicion: true }), t.fechaInformeReclamo(null)],
        urgencias: ['2026-09-22', '2026-09-23', '2026-09-26', '2026-09-27', null].map(f => t.urgencia(f, '2026-09-23')),
        areaCyS: t.areaDeInstalacion({ areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT' }),
        hoy: t.hoyLocal(new Date(2026, 8, 23, 23, 30)),
      };
    });
    expect(r.tipos).toEqual(['campana', 'campana', 'campana', 'reclamo', 'requerimiento', 'requerimiento']);
    expect(r.periodos).toEqual([{ mes: 1, anio: 2026 }, { mes: 11, anio: 2026 }, { mes: 12, anio: 2025 }, null]);
    expect(r.entregaDic).toBe('2027-01-10');
    // 10 días desde la inspección (o desde el retiro si fue antes); sin ella, contando sus 9 días; la remedición, 8 desde el retiro
    expect(r.informe).toEqual(['2026-10-12', '2026-10-08', '2026-10-17', '2026-10-06', null]);
    expect(r.urgencias).toEqual(['vencido', 'hoy', 'proximo', 'ok', 'ok']);
    expect(r.areaCyS).toBe('CPT BT');
    expect(r.hoy).toBe('2026-09-23');
  });
});

test.describe('Instalaciones', () => {
  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Instalaciones');
  });

  test('filtra por área y por día de retiro', async ({ page }) => {
    await expect(app$(page)).toContainText('SN-100');
    await expect(app$(page)).not.toContainText('SN-102'); // es de CPT BT
    await app.ejecutar(() => setInstTab('cpt_bt'));
    await expect(app$(page)).toContainText('SN-102');
    await app.ejecutar(() => { setInstTab('cpt_mt'); setInstDia('2026-09-25'); });
    await expect(app$(page)).toContainText('SN-101');
    await expect(app$(page)).not.toContainText('SN-100');
    await app.ejecutar(() => { setInstTab('campos'); });
    await expect(app$(page)).toContainText('SN-104');
  });

  test('detalle, editar y volver', async ({ page }) => {
    await app.ejecutar(() => openDetail('r1'));
    await expect(app$(page)).toContainText('#C-001');
    await expect(app$(page)).toContainText('Col. Escalón');
    await app.ejecutar(() => editInstall('r1'));
    await app.ejecutar(() => goBack()); // de editar se vuelve al detalle
    await expect(page.locator('.eqf')).toContainText('#C-001');
    await app.ejecutar(() => goBack());
    await expect(page.locator('.eqf')).toHaveCount(0);
    await expect(page.locator('.ag-hero')).toContainText('Retiros');
  });

  test('el administrador corrige una instalación ya retirada y sigue retirada', async ({ page }) => {
    await app.ejecutar(() => openDetail('r9'));
    await page.getByRole('button', { name: 'Editar (ya retirada)' }).click();
    await expect(app$(page)).toContainText('Esta instalación ya se retiró');
    await expect(page.locator('#inst-retiro-real')).toHaveValue('2026-09-16');
    await app.ejecutar(() => { setField('lugar', 'Antiguo Cuscatlán, poste 4'); setField('fechaRetiroReal', '2026-09-17'); setField('horaRetiro', '10:30'); setField('energiaTipoRet', 'una'); setField('energiaRetUna', '1520'); });
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const [op, ruta, v] = (await app.escrituras()).at(-1);
    expect([op, ruta]).toEqual(['update', 'analizadores/r9']);
    expect(v).toMatchObject({ retirado: true, fechaRetiroReal: '2026-09-17', horaRetiro: '10:30', lugar: 'Antiguo Cuscatlán, poste 4', energiaRetiro: { tipo: 'una', una: '1520' }, caso: 'RE192026456', editadoPor: 'David García' });
    expect(v).not.toHaveProperty('creadoPor');
    expect(Object.values(v)).not.toContain(undefined); // Firebase no acepta undefined (se registró sin equipo del inventario)
  });

  test('un registro que ya no existe vuelve a la lista', async ({ page }) => {
    await app.ejecutar(() => openDetail('no-existe'));
    await expect(page.locator('.ag-hero')).toContainText('Retiros');
  });

  test('agenda: grupos por fecha, cuántos por día y retirar desde la fila', async ({ page }) => {
    const grupo = k => page.locator(`.ag-grupo.${k}`);
    await app.ejecutar(() => setInstTab('todas'));
    await expect(grupo('tarde')).toContainText('SN-102'); await expect(grupo('tarde')).toContainText('22 días de atraso');
    await expect(grupo('semana')).toContainText('SN-101');
    await expect(grupo('despues')).toContainText('SN-100');
    await expect(grupo('descargar')).toContainText('SN-201');
    await expect(grupo('programada')).toContainText('SN-104');
    await expect(grupo('terminada')).not.toContainText('SN-202'); // cerradas hasta pedirlas
    await grupo('terminada').getByRole('button', { name: 'Ver las últimas' }).click();
    await expect(grupo('terminada')).toContainText('SN-202');
    await page.getByRole('button', { name: 'Retiros atrasados: 1' }).click();
    await expect(page.locator('.ag-fila')).toHaveCount(1);
    await page.getByRole('button', { name: 'Ver toda la agenda' }).click();
    await expect(grupo('semana')).toBeVisible();
    await grupo('tarde').getByRole('button', { name: 'Retirar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Confirmar retiro' })).toBeVisible();
    expect(await app.ejecutar(async () => (await import('/js/state.js')).state.retiroId)).toBe('r3');
  });

  test('en la compu el detalle se abre al lado de la agenda y el formulario muestra los tres pasos', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.locator('.ag-fila', { hasText: 'SN-101' }).locator('.ag-abrir').click();
    await expect(page.locator('.eqf')).toContainText('#C-002');
    await expect(page.locator('.ag-fila.sel')).toContainText('SN-101');
    await app.ejecutar(() => newInstall());
    for (const t of ['Equipo y caso', 'Lugar y fechas', 'Lecturas y notas']) await expect(page.locator('.inst-paso h2', { hasText: t })).toBeVisible();
  });

  test('formulario por pasos: no deja seguir si falta algo y al final registra', async ({ page }) => {
    await page.getByRole('button', { name: 'Instalar', exact: true }).click();
    const paso = page.locator('.inst-paso.actual'); const seguir = page.getByRole('button', { name: 'Seguir', exact: true });
    await seguir.click();
    await expect(paso).toContainText('Equipo y caso'); await expect(page.locator('.toast')).toBeVisible();
    await app.ejecutar(() => { openSelector(); setSelectorSearch('105'); pickEquipo('e6'); });
    await paso.getByPlaceholder('Ej: CR1D2025201').fill('C-998');
    await seguir.click();
    await expect(paso).toContainText('Lugar y fechas');
    await paso.getByPlaceholder('Ej: Quezaltepeque, Edificio Central').fill('Lugar Y');
    await paso.locator('input[type=date]').nth(1).fill('2026-10-30');
    await seguir.click();
    await expect(page.locator('.inst-resumen')).toContainText('SN-105 en Lugar Y');
    await page.getByRole('button', { name: 'Registrar instalación' }).click();
    await expect.poll(async () => (await app.escrituras()).some(([op, ruta, v]) => op === 'push' && ruta === 'analizadores' && v.caso === 'C-998' && v.lugar === 'Lugar Y')).toBe(true);
  });

  test('instalaciones no se desborda en celulares angostos', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const cabe = () => page.evaluate(() => { const d = document.documentElement; return d.scrollWidth <= d.clientWidth && ![...document.querySelectorAll('.content .segmento, .content .row, .ag-caja, .eqf-caja')].some(x => x.scrollWidth > x.clientWidth + 1); });
    await app.ejecutar(() => setInstTab('todas')); expect(await cabe()).toBe(true);
    await app.ejecutar(() => openDetail('r4')); expect(await cabe()).toBe(true);
    await app.ejecutar(() => { goBack(); newInstall(); openSelector(); pickEquipo('e6'); setField('caso', 'C-997'); setField('lugar', 'Lugar'); setField('fechaRetiro', '2026-10-30'); setField('conPlanilla', true); });
    for (const n of [1, 2, 3]) { await app.ejecutar(k => irPasoInst(k), n); await expect(page.locator('.inst-prog [aria-current]')).toHaveAttribute('aria-label', new RegExp(`Paso ${n}`)); expect(await cabe()).toBe(true); }
  });

  test('registrar una instalación nueva guarda en Firebase', async ({ page }) => {
    await page.getByRole('button', { name: 'Instalar', exact: true }).click();
    await expect(app$(page)).toContainText('Nueva instalación');
    await app.ejecutar(() => {
      openSelector(); setSelectorSearch('105'); pickEquipo('e6');
      setField('caso', 'C-999'); setField('lugar', 'Lugar X'); setField('fechaRetiro', '2026-10-30');
    });
    await app.ejecutar(() => saveInstall());
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
    expect(push, 'se guardó la instalación').toBeTruthy();
    expect(push[2]).toMatchObject({ caso: 'C-999', serie: 'SN-105', fechaRetiro: '2026-10-30' });
  });

  test('hora de instalación y de retiro, X del medidor y tensión de servicio', async ({ page }) => {
    await page.getByRole('button', { name: 'Instalar', exact: true }).click();
    await expect(page.locator('input[type=time]')).toHaveValue(/^\d\d:\d\d$/); // la hora de ahora
    await expect(app$(page)).toContainText('La hora de inicio se tomó al abrir este formulario');
    await app.ejecutar(() => {
      openSelector(); setSelectorSearch('105'); pickEquipo('e6');
      setField('caso', 'RE192026777'); setField('lugar', 'Lugar X'); setField('fechaRetiro', '2026-10-30');
      setField('horaInstalacion', '09:40'); setField('tensionServicio', '240'); setField('energiaTipoInst', 'tres');
    });
    await expect(page.locator('.form-section', { hasText: 'Lecturas de energía' })).toContainText('(punta + resto + valle) × X');
    await app.ejecutar(() => { setField('energiaInstPunta', '1'); setField('energiaInstResto', '2'); setField('energiaInstValle', '3'); setField('xMedidor', '40'); saveInstall(); });
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
    expect(push[2]).toMatchObject({ horaInstalacion: '09:40', tensionServicio: '240', xMedidor: '40', energiaInstalacion: { tipo: 'tres', punta: '1', resto: '2', valle: '3' } });

    // Al retirar: la hora y la misma X (se puede corregir)
    await app.ejecutar(() => openRetiroModal('r2'));
    await page.locator('.modal-overlay input[type=time]').fill('16:05');
    await app.ejecutar(() => setRetiroEnergia('una'));
    await page.getByLabel('Energía (kWh)').fill('500');
    await page.locator('.modal-overlay input[placeholder="1"]').fill('80');
    await page.getByRole('button', { name: 'Sí', exact: true }).click();
    await app.ejecutar(() => setRetiroEstado(true));
    await page.getByText('Confirmar retiro').click();
    const retiro = (await app.escrituras()).find(([op, ruta]) => op === 'update' && ruta === 'analizadores/r2');
    expect(retiro[2]).toMatchObject({ horaRetiro: '16:05', xMedidor: '80', energiaRetiro: { tipo: 'una', una: '500' } });
  });

  test('modales de retiro y descarga', async ({ page }) => {
    await app.ejecutar(() => { openRetiroModal('r2'); toggleFalla('LED intermitente'); });
    await expect(app$(page)).toContainText('Registrar retiro');
    await app.ejecutar(() => { closeRetiroModal(); openDescargaModal('r1'); });
    await app.ejecutar(() => closeDescargaModal());
    await expect(app$(page)).not.toContainText('Registrar retiro');
  });

  test('descarga: pide si fue correcta, cuál fallo y quién la hizo; por defecto quien tiene la sesión', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await app.ejecutar(() => openDescargaModal('r1'));
    const confirmar = page.getByRole('button', { name: 'Confirmar descarga' }); const aviso = page.locator('.toast');
    await expect(page.locator('.ret-cab')).toContainText('Col. Escalón, C-001, equipo SN-100');
    await expect(page.getByRole('button', { name: 'David', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await confirmar.click(); await expect(aviso).toContainText('Indica si la medición fue correcta');
    await page.getByRole('button', { name: 'Tuvo fallos' }).click();
    await confirmar.click(); await expect(aviso).toContainText('Selecciona al menos un tipo de fallo');
    await page.getByRole('button', { name: 'No midió (archivo vacío)' }).click();
    await page.getByPlaceholder('Describe el fallo (opcional)').fill('Solo el encabezado');
    await page.getByRole('button', { name: 'Bryan', exact: true }).click();
    await page.getByPlaceholder('Notas (opcional)').fill('Se repite');
    expect(await page.locator('.ret').evaluate(x => [...x.querySelectorAll('*')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline'))).toBe(true);
    await confirmar.click();
    await expect.poll(async () => (await app.escrituras())[0]?.[2]?.descargas?.at(-1)).toMatchObject({ tecnico: 'Bryan Francia', medicionOk: false, fallasMedicion: ['No midio (archivo vacio)'], descripcionFalla: 'Solo el encabezado', notas: 'Se repite', registradoPor: 'David García' });
    expect((await app.escrituras())[0][2].descargaPendiente).toBe(false);
  });

  // Al retirar, la falla marcada define la nueva condición del equipo
  for (const [falla, condicion] of [
    ['No enciende / Sin señales de vida', 'fuera'],
    ['Equipo calcinado / Explosión', 'fuera'],
    ['LED intermitente', 'detalles'],
  ]) {
    test(`retiro con "${falla}" deja el equipo como ${condicion}`, async ({ page }) => {
      await app.ejecutar(() => openRetiroModal('r2')); // SN-101, equipo e2 en condición "bueno"
      await page.getByRole('button', { name: 'Con falla' }).click();
      await page.getByRole('button', { name: falla }).click();
      await page.getByRole('button', { name: 'Sí', exact: true }).click();
      await page.getByText('Confirmar retiro').click();
      await expect.poll(async () => (await app.escrituras()).length).toBe(2);
      const [retiro, equipo] = await app.escrituras();
      expect(retiro.slice(0, 2)).toEqual(['update', 'analizadores/r2']);
      expect(retiro[2].fallas).toEqual([falla]);
      expect(equipo.slice(0, 2)).toEqual(['update', 'equipos/e2']);
      expect(equipo[2].condicion).toBe(condicion);
      expect(equipo[2].historialCondicion.at(-1)).toMatchObject({ condicionAnterior: 'bueno', condicionNueva: condicion });
    });
  }

  test('retiro: pide cómo regresó, cuál falla y si se descargó, en ese orden', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await app.ejecutar(() => openRetiroModal('r2'));
    const confirmar = page.getByRole('button', { name: 'Confirmar retiro' }); const aviso = page.locator('.toast');
    await expect(page.locator('.ret-cab')).toContainText('Santa Tecla, C-002, equipo SN-101');
    await confirmar.click(); await expect(aviso).toContainText('Indica cómo regresó el equipo');
    await page.getByRole('button', { name: 'Con falla' }).click();
    await page.setViewportSize({ width: 360, height: 560 }); // en un celular bajo el botón sigue a la vista
    await expect(confirmar).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 360, height: 740 });
    await confirmar.click(); await expect(aviso).toContainText('Marca cuál fue la falla');
    await page.getByRole('button', { name: 'No agarra WiFi' }).click();
    await page.getByPlaceholder('Describe el problema (opcional)').fill('Se cae a ratos');
    await confirmar.click(); await expect(aviso).toContainText('Indica si ya descargaste');
    await page.getByRole('button', { name: 'Todavía no' }).click();
    await expect(page.locator('.ret')).toContainText('Queda en la agenda, en Falta descargar.');
    expect(await page.locator('.ret').evaluate(x => [...x.querySelectorAll('*')].every(e => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline'))).toBe(true);
    await confirmar.click();
    await expect.poll(async () => (await app.escrituras())[0]?.[2]).toMatchObject({ retirado: true, sinProblema: false, fallas: ['No agarra WiFi'], descripcionFalla: 'Se cae a ratos', descargaPendiente: true });
    // Al cambiar a "Sin problemas" se borran las fallas marcadas
    await app.ejecutar(() => { openRetiroModal('r1'); toggleFalla('LED intermitente'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
    await expect.poll(async () => (await app.escrituras()).find(([, ruta]) => ruta === 'analizadores/r1')?.[2]).toMatchObject({ sinProblema: true, fallas: [], descargaConfirmada: true });
  });

  test('retiro registrado días después: se escribe la fecha real, sin futuras ni anteriores a la instalación, y de ella salen los plazos', async ({ page }) => {
    const ini = await page.evaluate(() => window.__DB__.analizadores.r2.fechaInstalacion);
    await app.ejecutar(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); });
    const fecha = page.getByLabel('Fecha de retiro'); const aviso = page.locator('.toast'); const confirmar = page.getByRole('button', { name: 'Confirmar retiro' });
    await expect(fecha).toHaveValue('2026-09-23');
    await fecha.fill('2026-09-25'); await confirmar.click(); await expect(aviso).toContainText('no puede ser futura');
    await fecha.fill('2025-01-01'); await confirmar.click(); await expect(aviso).toContainText('anterior a la instalación');
    await fecha.fill(ini); await confirmar.click();
    await expect.poll(async () => (await app.escrituras()).find(([, r]) => r === 'analizadores/r2')?.[2].fechaRetiroReal).toBe(ini);
  });

  test('eliminar una instalación', async ({ page }) => {
    await app.ejecutar(() => delInstall('r2'));
    expect(await app.escrituras()).toContainEqual(['remove', 'analizadores/r2']);
  });
});

test.describe('Conexión y avisos', () => {
  test('memo CPT I: sin medición del usuario no afirma que salió dentro de tolerancia', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => { const { textoApertura } = await import('/js/domain/memo-bt.js'); const con = dtft => textoApertura({ tipo: 'reclamo', caso: {}, est: {}, puntos: [{ rol: 'usuario', analisis: dtft ? { dtft } : null }] });
      return [con(null), con('DT'), con('FT')].map(t => t.match(/resultó (.*?) de tolerancia/)[1]); });
    expect(r).toEqual(['[completar]', 'dentro', 'fuera']);
  });

  test('después de las 6 p. m. la fecha sigue siendo la de hoy (hora de El Salvador)', async ({ page }) => {
    app = await abrirApp(page); await page.clock.setFixedTime(new Date('2026-09-23T22:30:00'));
    const r = await page.evaluate(async () => { const real = Date.prototype.toISOString; Date.prototype.toISOString = () => '2026-09-24T04:30:00.000Z'; const x = (await import('/js/utils.js')).today(); Date.prototype.toISOString = real; return x; });
    expect(r).toBe('2026-09-23');
  });

  test('si la base rechaza un cambio, lo dice en pantalla', async ({ page }) => {
    app = await abrirApp(page); await cerrarAlerta(page);
    await page.evaluate(() => { window.__DENEGAR__ = ['analizadores']; });
    await app.ejecutar(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
    await expect(page.locator('.toast.toast-error')).toContainText('No se guardó: tu cuenta no tiene permiso');
    app.errores.length = 0; // el rechazo que se provocó
  });

  test('sin señal: franja con lo que falta enviar, se guarda en el dispositivo y al volver sale solo', async ({ page }) => {
    app = await abrirApp(page); await cerrarAlerta(page);
    const franja = page.locator('#franja-conexion'); await expect(franja).toBeEmpty();
    await page.evaluate(() => window.__CONECTAR__(false)); await page.clock.setFixedTime(new Date('2026-09-23T12:00:30'));
    await expect(franja).toContainText('Sin conexión'); await expect(page.locator('#conn-dot')).toHaveClass(/sin/);
    await app.ejecutar(() => { openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
    await expect(franja).toContainText('Faltan enviar 2 cambios'); // el retiro y su anotación
    const guardados = () => page.evaluate(async () => { const b = await import('/js/data/boveda.js'); return Promise.all((await b.guardados('_pend/')).map(async k => (await b.leer(k)).valor)); });
    await expect.poll(async () => (await guardados()).map(x => [x.op, x.ruta])).toContainEqual(['update', 'analizadores/r2']); expect((await guardados()).length).toBe(2);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cpt_por_enviar_')))).toEqual([]); // sin cifrar no queda nada
    await page.evaluate(() => window.__CONECTAR__(true));
    await expect(franja).toBeEmpty(); await expect.poll(async () => (await guardados()).length).toBe(0);
  });

  const donde = page => page.evaluate(async () => { const { state: s } = await import('/js/state.js'); return [s.tab, s.expedienteId || '', document.querySelector('.modal-overlay') ? 'ventana' : ''].join(' ').trim(); });

  test('botón Atrás: cierra la ventana, luego el detalle, luego vuelve a Inicio y ahí avisa antes de salir; Esc cierra ventanas', async ({ page }) => {
    app = await abrirApp(page); await cerrarAlerta(page);
    await nav(page, 'Reclamos'); await page.locator('.exp-card').first().click();
    await app.ejecutar(() => toggleGlobalSearch()); expect(await donde(page)).toBe('reclamos RE-92026456 ventana');
    await page.keyboard.press('Escape'); expect(await donde(page)).toBe('reclamos RE-92026456');
    await app.ejecutar(() => toggleGlobalSearch());
    for (const x of ['reclamos RE-92026456', 'reclamos', 'dashboard']) { await page.evaluate(() => history.back()); await expect.poll(() => donde(page)).toBe(x); }
    await nav(page, 'Campañas'); await nav(page, 'Inicio'); await page.evaluate(() => history.back());
    await expect(page.locator('.toast')).toContainText('Toca Atrás otra vez para salir'); expect(await donde(page)).toBe('dashboard');
  });

  test('recargar deja en la misma pantalla; abrir de nuevo, en Inicio', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(document, 'wasDiscarded', { get: () => window.name === 'recarga' })); // el reloj de prueba no da el tipo de navegación
    app = await abrirApp(page); await cerrarAlerta(page);
    await nav(page, 'Reclamos'); await page.locator('.exp-card').first().click();
    await page.evaluate(() => { window.name = 'recarga'; }); await page.reload();
    await expect(page.locator('.exped')).toBeVisible(); expect(await donde(page)).toContain('reclamos RE-92026456');
    await page.evaluate(() => { window.name = ''; }); await page.goto('/'); await expect(app$(page)).toContainText('Hola, David');
  });

  test('buscador: encuentra reclamos y casos de campaña por NC, medidor, DS o nombre sin tildes, y los abre', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.campanas = { ...datos.campanas, '2026-07_CPT-BT': { anio: 2026, mes: 7, area: 'CPT BT', casos: { c1: { codigo: 'CR1N2026701', tipo: 'CR', nc: '777001', nombre: 'José Peña', medidor: 'MED-55', ct: 'DS30001' } } } };
    app = await abrirApp(page, { datos }); await cerrarAlerta(page);
    const b = page.locator('.buscador'); const buscar = async t => { if (!(await b.count())) await app.ejecutar(() => toggleGlobalSearch()); await page.locator('#gsearch').fill(t); };
    for (const t of ['777001', 'med-55', 'ds30001', 'pena jose']) { await buscar(t); await expect(b.locator('.hoja-fila')).toHaveCount(1); await expect(b).toContainText('CR1N2026701'); }
    await b.locator('.hoja-fila').click(); await expect(page.locator('.modal')).toContainText('NC 777001'); await app.ejecutar(() => cerrarCaso());
    await buscar('900100'); await b.locator('.hoja-fila', { hasText: 'RE192026456' }).click(); expect(await donde(page)).toBe('reclamos RE-92026456');
  });

  test('versión nueva publicada: lo dice en la franja con el botón Actualizar', async ({ page }) => {
    await page.route('**/index.html', r => (r.request().method() === 'HEAD' ? r.fulfill({ headers: { 'Last-Modified': 'Fri, 01 Jan 2100 00:00:00 GMT' } }) : r.continue()));
    app = await abrirApp(page); await cerrarAlerta(page);
    await page.evaluate(async () => (await import('/js/actions/version.js')).revisarVersion());
    await expect(page.locator('#franja-conexion')).toContainText('Hay una versión nueva'); await expect(page.getByRole('button', { name: 'Actualizar' })).toBeVisible();
  });

  test('recordatorio de respaldo en Inicio: solo al administrador y si pasó más de un mes', async ({ page }) => {
    const con = fecha => { const d = JSON.parse(JSON.stringify(fixture)); d.config = { ...(d.config || {}), respaldo: { fecha, por: 'X' } }; return d; };
    app = await abrirApp(page, { datos: con('2026-08-01') }); await cerrarAlerta(page);
    await expect(page.locator('.dash-respaldo')).toContainText('hace 53 días');
    app = await abrirApp(page, { datos: con('2026-09-10') }); await cerrarAlerta(page); await expect(page.locator('.dash-respaldo')).toHaveCount(0);
    app = await abrirApp(page, { datos: con('2026-08-01'), usuario: 'Samuel Villalobos' }); await cerrarAlerta(page); await expect(page.locator('.dash-respaldo')).toHaveCount(0);
  });

  test('dos personas agregan a la vez: la nota, el movimiento y la validación de una no borran los de la otra', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); datos.reclamos['RE-92026456'].ft = { notas: [{ fecha: '2026-09-20', por: 'A', texto: 'uno' }] };
    app = await abrirApp(page, { datos }); await cerrarAlerta(page);
    // La otra persona agregó algo que a este teléfono todavía no le llega
    await page.evaluate(() => { window.__DB__.reclamos['RE-92026456'].ft.notas.push({ fecha: '2026-09-23', por: 'B', texto: 'dos' }); window.__DB__.validaciones.v1.usuarios[1].estado = 'otra persona'; });
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.ftNota = 'tres'; agregarNotaFT('reclamo', 'RE-92026456'); });
    await expect.poll(() => page.evaluate(() => window.__DB__.reclamos['RE-92026456'].ft.notas.map(n => n.texto))).toEqual(['uno', 'dos', 'tres']);
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.valCampanaId = 'v1'; state.valUsuarioIdx = 0; state.valForm = { resultado: null }; guardarValidacion(); });
    await expect.poll(() => page.evaluate(() => window.__DB__.validaciones.v1.usuarios.slice(0, 2).map(u => u.estado))).toEqual(['validado', 'otra persona']);
  });

  test('eliminados y cambios (administrador): lo borrado se restaura y queda quién cambió qué', async ({ page }) => {
    app = await abrirApp(page); await cerrarAlerta(page);
    const antes = await page.evaluate(() => window.__DB__.analizadores.r2);
    await app.ejecutar(() => delInstall('r2')); expect(await page.evaluate(() => window.__DB__.analizadores.r2)).toBeUndefined();
    await app.ejecutar(() => toggleMenuPerfil()); await page.getByRole('button', { name: 'Eliminados y cambios' }).click();
    const m = page.locator('.historial'); await expect(m).toContainText('Instalación C-002, SN-101'); await expect(m).toContainText('Lo eliminó David García el 23/09/2026 a las 12:00');
    await m.getByRole('button', { name: 'Restaurar' }).click();
    await expect.poll(() => page.evaluate(() => window.__DB__.analizadores.r2)).toEqual(antes); await expect(m).toContainText('Nada eliminado');
    await app.ejecutar(() => { cerrarHistorial(); openRetiroModal('r2'); setRetiroEstado(true); setRetiroDescarga(true); doRetiro(); });
    await app.ejecutar(() => { abrirHistorial('cambios'); });
    await expect(m.locator('.hoja-fila', { hasText: 'Cambió instalación C-002, SN-101' }).first()).toContainText('12:00, David García. retirado: sí, fecha retiro real: 2026-09-23');
    await page.locator('#hist-buscar').fill('nadie'); await expect(m).toContainText('Ningún cambio con "nadie" ese día');
  });

  test('cambios que quedaron sin enviar al cerrar la app: al volver pregunta y los envía', async ({ page }) => {
    await page.addInitScript(() => { if (window === window.top) localStorage.setItem('cpt_por_enviar_vieja', JSON.stringify([{ op: 'update', ruta: 'analizadores/r2', valor: { notas: 'Sin señal' }, t: new Date('2026-09-22T15:05:00').getTime(), uid: 'uid-david-garcia@usuarios.nettracker.app' }])); });
    app = await abrirApp(page); await cerrarAlerta(page);
    const m = page.locator('.por-enviar'); await expect(m).toContainText('Quedó 1 cambio sin enviar'); await expect(m).toContainText('22/09 a las 15:05. Es de instalaciones (1)');
    await m.getByRole('button', { name: 'Enviar ahora' }).click();
    await expect.poll(async () => await app.escrituras()).toContainEqual(['update', 'analizadores/r2', { notas: 'Sin señal' }]);
    await expect(m).toHaveCount(0); expect(await page.evaluate(() => localStorage.getItem('cpt_por_enviar_vieja'))).toBeNull();
  });
});

test.describe('Inventario', () => {
  test('liberación: disponibles por día según el retiro programado, por área, y diagrama de los equipos en campo', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    const eq = (serie, area, extra = {}) => ({ serie, modelo: 'PQ-1', area, sede: 'Plantel Central', condicion: 'bueno', ...extra });
    datos.equipos = { b1: eq('BT-01', 'CPT BT'), b2: eq('BT-02', 'CPT BT'), b3: eq('BT-03', 'CPT BT'), b4: eq('BT-04', 'CPT BT'), b5: eq('BT-05', 'CPT BT', { condicion: 'fuera' }), m1: eq('MT-01', 'CPT MT'), m2: eq('MT-02', 'CPT MT') };
    const inst = (equipoId, serie, caso, ini, ret) => ({ serie, caso, lugar: 'Colonia Prueba', fechaInstalacion: ini, fechaRetiro: ret, areaInstalacion: 'CPT BT', equipoId, fechaRegistro: ini });
    // Hoy es 23/9: BT-01 se retira el 26 (en 3 días), BT-02 mañana, BT-03 ya pasó su fecha (20/9), MT-01 el 30
    datos.analizadores = { i1: inst('b1', 'BT-01', 'CR192026301', '2026-09-15', '2026-09-26'), i2: inst('b2', 'BT-02', 'CR192026302', '2026-09-16', '2026-09-24'),
      i3: inst('b3', 'BT-03', 'CR192026303', '2026-09-10', '2026-09-20'), i4: inst('m1', 'MT-01', 'CR1O2026304', '2026-09-20', '2026-09-30') };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await page.locator('.inv-vistas button', { hasText: 'Liberación' }).click();
    const kpis = page.locator('.lib-kpis div');
    // Todas: disponibles BT-04 y MT-02 (BT-05 está fuera de servicio); los conteos van arriba, en la barra
    await expect(page.locator('.eqp-tramos b')).toHaveText(['2', '4', '0', '1']);
    await expect(kpis).toHaveText(['2Se liberan en 7 días', '1Retiro atrasado']);
    const dias = page.locator('.lib-dia b');
    await expect(dias).toHaveCount(14);
    expect(await dias.allTextContents()).toEqual(['2', '3', '3', '4', '4', '4', '4', '5', '5', '5', '5', '5', '5', '5']);
    // Solo CPT BT
    await page.locator('.area-sel button', { hasText: 'BT' }).click();
    await expect(page.locator('.eqp-hero h1')).toHaveText('5 equipos');
    await expect(page.locator('.eqp-tramos b')).toHaveText(['1', '3', '0', '1']);
    await expect(kpis).toHaveText(['2Se liberan en 7 días', '1Retiro atrasado']);
    expect(await dias.allTextContents()).toEqual(['1', '2', '2', '3', '3', '3', '3', '3', '3', '3', '3', '3', '3', '3']);
    // Diagrama: atrasado primero, el de mañana en naranja
    const filas = page.locator('.lib-fila');
    expect(await filas.evaluateAll(f => f.map(x => `${x.dataset.serie}:${x.dataset.estado}`))).toEqual(['BT-03:atrasado', 'BT-02:pronto', 'BT-01:midiendo']);
    await expect(filas.first()).toContainText('atrasado 3 d');
    await expect(filas.first()).toHaveAttribute('title', /retiro 20\/9/);
    await expect(filas.nth(2)).toContainText('retiro 26/9');
    // Tocar un equipo abre su instalación
    await filas.nth(2).click();
    await expect(page.locator('#app')).toContainText('CR192026301');
  });

  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
  });

  test('sin parpadeo: la animación de entrada no se repite al escribir en el buscador', async ({ page }) => {
    const anim = () => page.evaluate(() => getComputedStyle(document.querySelector('#app .content')).animationName);
    await page.locator('.inv-buscar .search-input').pressSequentially('SN-1');
    expect(await anim()).toBe('none');
    await nav(page, 'Inicio'); // al cambiar de pantalla sí entra con su animación
    expect(await anim()).toBe('fadeSlide');
  });

  test('lista, filtros y búsqueda', async ({ page }) => {
    await expect(app$(page)).toContainText('SN-105');
    await app.ejecutar(() => setInvFiltro('prestado'));
    await expect(app$(page)).toContainText('SN-103');
    await expect(app$(page)).not.toContainText('SN-105');
    await app.ejecutar(() => { setInvFiltro('TODOS'); setInvSearch('102'); });
    await expect(app$(page)).toContainText('SN-102');
    await expect(app$(page)).not.toContainText('SN-105');
  });

  test('detalle del equipo en todas sus pestañas', async ({ page }) => {
    for (const t of ['general', 'mantenimiento', 'instalaciones', 'movimientos']) {
      await app.ejecutar(t => { openEqDetalle('e1'); setEqDetalleTab(t); }, t);
      await expect(app$(page)).toContainText('SN-100');
    }
  });

  test('ficha: un solo historial con instalaciones, préstamos y mantenimiento; en el celular reemplaza a la lista', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    Object.assign(datos.equipos.e4, { area: 'CPT MT', movimientos: [{ tipo: 'prestamo', de: 'CPT MT', a: 'CPT BT', fecha: '2026-08-15', nota: '<b>nota</b>' }],
      historialCondicion: [{ condicionAnterior: 'bueno', condicionNueva: 'mantenimiento', fecha: '2026-03-02' }],
      historialMantenimiento: [{ descripcion: 'Cambio de batería', resultado: 'resuelto', fechaInicio: '2026-03-03', envioRevision: { fechaIncidente: '2026-03-01' } }] });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await page.locator('.eq-item', { hasText: 'SN-103' }).click();
    await expect(page.locator('.eqp-lista')).toBeHidden();
    // Del más reciente al más antiguo, con todo lo que antes estaba en cuatro pestañas
    await expect(page.locator('.eqf-ev-t b')).toHaveText(['Prestado a CPT BT', 'Instalado en Apopa', 'Cambio de batería', 'Condición: En mantenimiento']);
    await expect(page.locator('.eqf-linea')).toContainText('Falla física: LED intermitente, No agarra WiFi. Se apaga solo');
    await expect(page.locator('.eqf-linea')).toContainText('<b>nota</b>'); // lo escrito por el usuario sale como texto
    for (const n of ['Memo PDF', 'Correo', 'Memo de envío', 'Editar']) await expect(page.locator('.eqf-linea').getByRole('button', { name: n, exact: true })).toBeVisible();
    await page.locator('.eqf-chips button', { hasText: 'Instalaciones' }).click();
    await expect(page.locator('.eqf-ev')).toHaveCount(1);
    await expect(page.locator('.eqf-fallas')).toContainText('1 con falla física y 0 con fallo de medición, de 1 retirada');
    // Volver deja la lista
    await page.locator('.back-btn').click();
    await expect(page.locator('.eqp-lista')).toBeVisible();
    // Nada se sale de su tarjeta en un celular angosto
    await page.setViewportSize({ width: 360, height: 780 });
    expect(await page.evaluate(() => [...document.querySelectorAll('.eqp-hero, .eq-item, .inv-buscar')].flatMap(c => [...c.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 1.5)).length)).toBe(0);
  });

  test('ficha: un equipo en campo se puede prestar (regla confirmada); sin área dueña dice por qué no', async ({ page }) => {
    await app.ejecutar(() => openEqDetalle('e1')); // en campo y sin área
    await expect(page.getByRole('button', { name: 'Registrar préstamo' })).toBeDisabled();
    await expect(page.locator('.eqf-motivo')).toContainText('No se puede prestar: sin área asignada');
    const datos = JSON.parse(JSON.stringify(fixture)); datos.equipos.e1.area = 'CPT MT'; datos.equipos.e1.prestado = false; datos.equipos.e1.movimientos = [];
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await app.ejecutar(() => openEqDetalle('e1'));
    await page.getByRole('button', { name: 'Registrar préstamo' }).click();
    await expect(page.locator('.memo-eq.sel')).toContainText('SN-100');
  });

  test('guardar mantenimiento y condición', async ({ page }) => {
    await app.ejecutar(() => { openMantModal('e1'); setMantForm('descripcion', 'falla x'); guardarMant(); });
    await app.ejecutar(() => { openCondicionModal('e1'); setCondicionField('condicion', 'malo'); doCondicion(); });
    const rutas = (await app.escrituras()).map(([op, ruta]) => op + ' ' + ruta);
    expect(rutas).toEqual(['update equipos/e1', 'update equipos/e1']);
  });

  test('crear equipo nuevo: pide el área dueña; editar conserva la fecha de registro', async ({ page }) => {
    await app.ejecutar(() => { newEquipo(); setEF('serie', 'SN-777'); setEF('modelo', 'PQ-9'); saveEquipo(); });
    await expect(page.locator('.toast')).toContainText('Elige el área dueña');
    await app.ejecutar(() => { setEF('area', 'CPT BT'); saveEquipo(); });
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'equipos');
    expect(push[2]).toMatchObject({ serie: 'SN-777', modelo: 'PQ-9', area: 'CPT BT', creadoPor: 'David García' });
    await app.ejecutar(() => { editEquipo('e1'); setEF('area', 'CPT MT'); saveEquipo(); });
    const edicion = (await app.escrituras()).at(-1);
    expect(edicion[1]).toBe('equipos/e1');
    expect(edicion[2]).toMatchObject({ area: 'CPT MT', editadoPor: 'David García' });
    expect(edicion[2].fechaRegistro).toBeUndefined();
    expect(edicion[2].creadoPor).toBeUndefined();
  });

});

test.describe('Memos de préstamo y devolución', () => {
  // Inventario con áreas dueñas: e2/e6 de CPT MT disponibles, e7 de CPT BT, e4 de CPT MT prestado a CPT BT,
  // e8 de CPT MT con Campos y Servicios pero ya sin instalación (de antes de la devolución automática)
  const conAreas = () => {
    const d = JSON.parse(JSON.stringify(fixture));
    Object.assign(d.equipos.e1, { area: 'CPT MT' }); Object.assign(d.equipos.e2, { area: 'CPT MT' }); Object.assign(d.equipos.e6, { area: 'CPT MT' });
    Object.assign(d.equipos.e7, { area: 'CPT BT' }); Object.assign(d.equipos.e3, { area: 'CPT BT' });
    Object.assign(d.equipos.e4, { area: 'CPT MT', movimientos: [{ tipo: 'prestamo', de: 'CPT MT', a: 'CPT BT', fecha: '2026-09-01' }] });
    Object.assign(d.equipos.e5, { area: 'CPT MT' });
    d.equipos.e8 = { serie: 'SN-108', modelo: 'PQ-1', sede: 'Subestación Cucumacayán', condicion: 'detalles', area: 'CPT MT', prestado: true, prestadoFecha: '2026-08-01',
      movimientos: [{ tipo: 'prestamo', de: 'CPT MT', a: 'Campos y Servicios', fecha: '2026-08-01' }] };
    d.equipos.e9 = { serie: 'SN-109', modelo: 'PQ-3', sede: 'Plantel Central', condicion: 'detalles', area: 'CPT MT', vineta: 'V9' };
    return d;
  };
  const capturar = page => page.evaluate(() => {
    window.__docs = [];
    const crear = URL.createObjectURL.bind(URL);
    URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
  });

  test('lista por estado: nadie se queda fuera y los ya retirados con Campos y Servicios se pueden devolver', async ({ page }) => {
    app = await abrirApp(page, { datos: conAreas() });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    // Prestados: juntos los de quien los tiene
    await expect(page.locator('.eq-grupo.prestado .eq-item')).toHaveText([/SN-108.*Lo tiene Campos y Servicios/s, /SN-103.*Lo tiene CPT BT/s]);
    // En campo: primero el que se retira antes, con su fecha; lo atrasado en rojo (hoy es 23/9)
    await expect(page.locator('.eq-grupo.campo .eq-item')).toHaveText([/SN-102.*22 días tarde/s, /SN-101.*Retiro 25\/9/s, /SN-100.*Retiro 10\/10/s, /SN-104.*Retiro 20\/10/s]);
    // Los números de arriba suman todos los equipos y filtran la lista; tocar el mismo otra vez quita el filtro
    await expect(page.locator('.eqp-tramos b')).toHaveText(['3', '4', '2', '0']);
    const total = await page.locator('.eq-item').count(); expect(total).toBe(9);
    await page.locator('.eqp-tramos button', { hasText: 'Prestados' }).click();
    await expect(page.locator('.eq-item')).toHaveCount(2);
    await page.locator('.eqp-tramos button', { hasText: 'Prestados' }).click();
    await expect(page.locator('.eq-item')).toHaveCount(9);
    // Buscar por viñeta
    await app.ejecutar(() => setInvSearch('V7'));
    await expect(page.locator('.eq-item')).toHaveCount(1);
    await app.ejecutar(() => setInvSearch(''));
    // Aviso: ya no están instalados pero siguen prestados a Campos y Servicios
    await expect(page.locator('.inv-aviso')).toContainText('SN-108');
    await page.getByRole('button', { name: 'Registrar devolución' }).click();
    const [, ruta, datos] = (await app.escrituras()).at(-1);
    expect(ruta).toBe('equipos/e8');
    expect(datos).toMatchObject({ prestado: false, prestadoFecha: null });
    expect(datos.movimientos.at(-1)).toMatchObject({ tipo: 'devolucion', de: 'Campos y Servicios', a: 'CPT MT', auto: true });
  });

  test('préstamo de varios equipos: solo deja elegir los que se pueden, registra todos y guarda un memo de lote', async ({ page }) => {
    app = await abrirApp(page, { datos: conAreas() });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByRole('button', { name: 'Nuevo préstamo' }).click();
    await expect(page.locator('.memo-nuevo h2')).toHaveText('Nuevo memo');
    // De CPT MT: disponibles SN-105 y SN-109 (Con detalles, se presta con aviso) y los instalados (en campo también se
    // prestan); los demás explican por qué no
    await expect(page.locator('.memo-eq')).toHaveCount(4);
    await expect(page.locator('.memo-eq', { hasText: 'En campo · #C-001' })).toHaveCount(1);
    await expect(page.locator('.memo-eq', { hasText: 'SN-109' })).toContainText('Con detalles');
    await page.locator('.memo-no summary').click();
    await expect(page.locator('.memo-no')).toContainText('Es de CPT BT');
    await expect(page.locator('.memo-no')).toContainText('Prestado a CPT BT');
    await page.locator('.memo-eq', { hasText: 'SN-105' }).click();
    await page.locator('.memo-eq', { hasText: 'SN-109' }).click();
    await page.locator('.memo-chips').nth(1).getByRole('button', { name: 'Campos y Servicios' }).click();
    await page.locator('.memo-nota').fill('Campaña de octubre');
    await expect(page.locator('.memo-pie')).toContainText('Memo de lote con 2 equipos');
    // Los elegidos quedan como chips arriba (se quitan con ×) y la lista se puede plegar
    await expect(page.locator('.memo-sel-chip')).toHaveText(['SN-105×', 'SN-109×']);
    await page.getByRole('button', { name: /Ocultar equipos disponibles/ }).click();
    await expect(page.locator('.memo-eq')).toHaveCount(0);
    await page.getByRole('button', { name: /Ver equipos disponibles \(6\)/ }).click(); // a Campos y Servicios también los de CPT BT (y los instalados)
    await expect(page.locator('.memo-eq')).toHaveCount(6);
    await capturar(page);
    await page.getByRole('button', { name: 'Registrar y generar memo' }).click();
    const esc = await app.escrituras();
    const memo = esc.find(([op, ruta]) => op === 'push' && ruta === 'memosEquipos')[2];
    expect(memo).toMatchObject({ tipo: 'prestamo', de: 'CPT MT', a: 'Campos y Servicios', nota: 'Campaña de octubre', registradoPor: 'David García' });
    expect(memo.equipos.map(e => e.serie)).toEqual(['SN-105', 'SN-109']);
    const eqs = esc.filter(([op, ruta]) => op === 'update' && ruta.startsWith('equipos/'));
    expect(eqs.map(e => e[1])).toEqual(['equipos/e6', 'equipos/e9']);
    expect(eqs[0][2]).toMatchObject({ prestado: true, sede: 'Con Campos y Servicios' });
    expect(eqs[0][2].movimientos.at(-1)).toMatchObject({ tipo: 'prestamo', de: 'CPT MT', a: 'Campos y Servicios', memoId: expect.any(String) });
    await expect.poll(() => page.evaluate(() => window.__docs.length)).toBe(1);
    const doc = (await page.evaluate(() => window.__docs))[0];
    for (const t of ['Préstamo de lote', 'SN-105', 'SN-109', 'Campaña de octubre', 'Con detalles']) expect(doc).toContain(t);
    // Queda en Memos para reimprimirlo
    await expect(page.locator('.memo-item')).toContainText('CPT MT → Campos y Servicios');
    await page.locator('.memo-item').getByRole('button', { name: 'Memo', exact: true }).click();
    await expect.poll(() => page.evaluate(() => window.__docs.length)).toBe(2);
  });

  test('un equipo instalado también se presta y se devuelve: queda el movimiento y no cambia su ubicación', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/inventario.js');
      const regs = [{ equipoId: 'x', caso: 'C-9', retirado: false }];
      const eq = { id: 'x', serie: 'S', area: 'CPT MT', sede: 'Plantel Central' };
      const mov = { tipo: 'prestamo', de: 'CPT MT', a: 'CPT BT', fecha: '2026-10-16' };
      const prestado = { ...eq, ...m.aplicarMovimiento(eq, mov, { instalado: true }) };
      return {
        puede: m.motivoNoPrestamo(eq, 'CPT MT', regs, 'CPT BT'), cambios: m.aplicarMovimiento(eq, mov, { instalado: true }),
        otraVez: m.motivoNoPrestamo(prestado, 'CPT MT', regs, 'CPT BT'), devolver: m.motivoNoDevolucion(prestado, 'CPT BT', 'CPT MT', regs),
        estado: m.estadoEquipo(prestado, regs).label, guardado: m.aplicarMovimiento(eq, mov).sede,
      };
    });
    expect(r.puede).toBeNull();
    expect(r.cambios).toMatchObject({ prestado: true, prestadoFecha: '2026-10-16' });
    expect(r.cambios).not.toHaveProperty('sede');
    expect(r.otraVez).toBe('Prestado a CPT BT');
    expect(r.devolver).toBeNull();
    expect(r.estado).toBe('En campo');
    expect(r.guardado).toBeTruthy(); // sin instalar sí cambia de ubicación
  });

  test('a Campos y Servicios, CPT MT puede entregar equipos de CPT BT', async ({ page }) => {
    app = await abrirApp(page, { datos: conAreas() });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await page.getByRole('button', { name: 'Registrar', exact: true }).click();
    await page.getByRole('button', { name: 'Nuevo préstamo' }).click();
    await expect(page.locator('.memo-eq', { hasText: 'SN-106' })).toHaveCount(0); // a CPT BT no: es de CPT BT
    await page.locator('.memo-chips').nth(1).getByRole('button', { name: 'Campos y Servicios' }).click();
    const bt = page.locator('.memo-eq', { hasText: 'SN-106' });
    await expect(bt).toContainText('de CPT BT');
    await bt.click();
    await capturar(page);
    await page.getByRole('button', { name: 'Registrar y generar memo' }).click();
    const [, ruta, datos] = (await app.escrituras()).filter(([op]) => op === 'update').at(-1);
    expect(ruta).toBe('equipos/e7');
    expect(datos.movimientos.at(-1)).toMatchObject({ tipo: 'prestamo', de: 'CPT MT', a: 'Campos y Servicios' });
    // Al volver de campo regresa a su área (CPT BT)
    const r = await page.evaluate(async eq => (await import('/js/domain/inventario.js')).devolucionAlRetirar(eq, { fecha: '2026-09-30', por: 'x' }), { area: 'CPT BT', prestado: true, movimientos: datos.movimientos });
    expect(r.movimientos.at(-1)).toMatchObject({ tipo: 'devolucion', de: 'Campos y Servicios', a: 'CPT BT' });
  });

  test('devolución desde la ficha: el mismo flujo con el equipo ya elegido y memo individual', async ({ page }) => {
    app = await abrirApp(page, { datos: conAreas() });
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await app.ejecutar(() => openEqDetalle('e4'));
    await expect(app$(page)).toContainText('Lo tiene');
    await page.getByRole('button', { name: 'Registrar devolución' }).click();
    await expect(page.locator('.memo-chips').first().locator('.active')).toHaveText('CPT BT');
    await expect(page.locator('.memo-eq.sel')).toContainText('SN-103');
    await expect(page.locator('.memo-pie')).toContainText('Memo individual');
    await capturar(page);
    await page.getByRole('button', { name: 'Registrar y generar memo' }).click();
    const [, ruta, datos] = (await app.escrituras()).filter(([op]) => op === 'update').at(-1);
    expect(ruta).toBe('equipos/e4');
    expect(datos).toMatchObject({ prestado: false, sede: 'Plantel Central' });
    expect(datos.movimientos.at(-1)).toMatchObject({ tipo: 'devolucion', de: 'CPT BT', a: 'CPT MT' });
    await expect.poll(() => page.evaluate(() => window.__docs.length)).toBe(1);
    const doc = (await page.evaluate(() => window.__docs))[0];
    expect(doc).toContain('Devolución');
    expect(doc).not.toContain('de lote');
  });

  test('ordenar equipos: se marcan los de CPT MT y todos los demás pasan a CPT BT (sin cambiar de sede)', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await expect(page.locator('.inv-aviso').first()).toContainText('no tienen área dueña');
    await page.getByRole('button', { name: 'Ordenar equipos' }).first().click();
    await expect(page.locator('.memo-nuevo h2')).toHaveText('Ordenar equipos');
    // Se marcan los dos de CPT MT (SN-105 está guardado en Plantel; SN-100 está en campo)
    await page.locator('.memo-eq', { hasText: 'SN-105' }).click();
    await page.locator('.memo-eq', { hasText: 'SN-100' }).click();
    await expect(page.locator('.ordenar-resumen')).toContainText('2CPT MT');
    // Solo cambia el área: ninguno cambia de sede
    await expect(page.locator('.memo-nuevo')).not.toContainText('Cucumacayán');
    await page.locator('.memo-pie').getByRole('button', { name: 'Guardar' }).click();
    const esc = Object.fromEntries((await app.escrituras()).filter(([op, ruta]) => op === 'update' && ruta.startsWith('equipos/')).map(([, r, d]) => [r.split('/')[1], d]));
    expect(esc.e6).toMatchObject({ area: 'CPT MT' }); expect(esc.e6.sede).toBeUndefined();
    expect(esc.e1).toMatchObject({ area: 'CPT MT' });
    expect(esc.e7).toMatchObject({ area: 'CPT BT' }); expect(esc.e7.sede).toBeUndefined();
    expect(esc.e2).toMatchObject({ area: 'CPT BT' }); expect(esc.e2.sede).toBeUndefined(); // en campo
    expect(esc.e4).toMatchObject({ area: 'CPT BT' }); expect(esc.e4.sede).toBeUndefined(); // prestado
    expect(esc.e3).toMatchObject({ area: 'CPT BT' }); expect(esc.e3.sede).toBeUndefined();
  });

  test('ya no hay otra sede: el administrador pasa a Plantel Central los equipos que quedaron en la Cucumacayán', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
    await expect(page.locator('.eq-grupo-t', { hasText: 'Cucumacayán' })).toHaveCount(0);
    page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: 'Pasar 2 de la Cucumacayán a Plantel Central' }).click();
    const esc = Object.fromEntries((await app.escrituras()).filter(([op, ruta]) => op === 'update' && ruta.startsWith('equipos/')).map(([, r, d]) => [r.split('/')[1], d]));
    expect(Object.keys(esc).sort()).toEqual(['e3', 'e5']);
    expect(esc.e3).toMatchObject({ sede: 'Plantel Central', editadoPor: 'David García' });
  });

  test('al retirar un equipo de Campos y Servicios la devolución se registra sola', async ({ page }) => {
    app = await abrirApp(page, { datos: conAreas() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('instalaciones'); openRetiroModal('r5'); });
    await page.getByRole('button', { name: 'Sin problemas' }).click();
    await page.getByRole('button', { name: 'Sí', exact: true }).click();
    await page.getByText('Confirmar retiro').click();
    await expect.poll(async () => (await app.escrituras()).length).toBe(2);
    const [, [, ruta, datos]] = await app.escrituras();
    expect(ruta).toBe('equipos/e5');
    expect(datos).toMatchObject({ sede: 'Plantel Central', prestado: false });
    expect(datos.movimientos.at(-1)).toMatchObject({ tipo: 'devolucion', de: 'Campos y Servicios', a: 'CPT MT', auto: true, nota: 'Devolución automática al retirar el caso #C-005' });
  });
});

test.describe('Validaciones de TAP', () => {
  test('campaña y formulario para cada tipo de conexión', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('validaciones'); abrirCampana('v1'); });
    await expect(app$(page)).toContainText('Usuario A');
    await expect(app$(page)).toContainText('1 de 3 validados');
    for (const tipo of ['monofasico', 'bifasico', 'trifasico']) {
      await app.ejecutar(tipo => { abrirFormVal('0'); setValTipoUsuario(tipo); }, tipo);
      await expect(app$(page)).toContainText('Validación de TAP');
    }
    await expect(app$(page)).toContainText('23,000 V'); // opciones trifásicas
  });

  test('monofásico ofrece 120 V', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('validaciones'); abrirCampana('v1'); abrirFormVal('0'); setValTipoUsuario('monofasico'); });
    await page.locator('#vf-ref-vs').selectOption('120');
    await page.locator('#vf-cp-vs').selectOption('120');
    await expect(page.locator('#vf-ref-vs')).toHaveValue('120');
  });

  test('bifásico: calcula, conserva el voltaje primario de cada transformador y muestra "Otro" con su valor', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('validaciones'); abrirCampana('v1'); abrirFormVal('0'); setValTipoUsuario('bifasico'); });
    const llenar = async o => { for (const [id, v] of Object.entries(o)) { const c = page.locator('#' + id); await ((await c.evaluate(e => e.tagName)) === 'SELECT' ? c.selectOption(v) : c.fill(v)); } };
    await llenar({ 'vf-ref-vp': '13200', 'vf-ref-vs': '240', 'vf-ref-tap': '3', 'vf-ref-lec1': '236', 'vf-ref-lec2': '238', 'vf-cp-vp': '7620', 'vf-cp-vs': 'otro', 'vf-cp-vs-otro': '139', 'vf-cp-lec1': '236', 'vf-cp-lec2': '238' });
    await expect(page.locator('#vf-taps')).toHaveValue('8001,7810,7620,7430,7240');
    await page.getByRole('button', { name: 'Calcular TAP estimado' }).click();
    await expect(page.locator('.val-res')).toContainText('TAP 3'); await expect(page.locator('.val-res')).toContainText('7620/139');
    await expect(page.locator('#vf-ref-vp')).toHaveValue('13200'); await expect(page.locator('#vf-cp-vp')).toHaveValue('7620');
    await expect(page.locator('#vf-cp-vs')).toHaveValue('otro'); await expect(page.locator('#vf-cp-vs-otro')).toHaveValue('139');
  });

  // Elegir "Otro" solo muestra el campo manual, sin redibujar: lo ya escrito no se borra
  for (const [tipo, lectura] of [['monofasico', 'vf-ref-lec'], ['bifasico', 'vf-ref-lec1'], ['trifasico', 'vf-ref-lec1']]) {
    test(`voltaje secundario "Otro" no borra lo escrito (${tipo})`, async ({ page }) => {
      app = await abrirApp(page);
      await cerrarAlerta(page);
      await app.ejecutar(tipo => { switchTab('validaciones'); abrirCampana('v1'); abrirFormVal('0'); setValTipoUsuario(tipo); }, tipo);
      await expect(page.locator('#vf-ref-vs-otro')).toBeHidden();
      await page.locator('#' + lectura).fill('236');
      await page.locator('#vf-ref-vs').selectOption('otro');
      await page.locator('#vf-ref-vs-otro').fill('250');
      await page.locator('#vf-cp-vs').selectOption('otro');
      await expect(page.locator('#' + lectura)).toHaveValue('236');
      await expect(page.locator('#vf-ref-vs')).toHaveValue('otro');
      await expect(page.locator('#vf-ref-vs-otro')).toHaveValue('250');
      await expect(page.locator('#vf-cp-vs-otro')).toBeVisible();
      // volver a un voltaje normal oculta el campo manual
      await page.locator('#vf-cp-vs').selectOption('240');
      await expect(page.locator('#vf-cp-vs-otro')).toBeHidden();
    });
  }
});

test.describe('Despachos y mapa', () => {
  test('sub-vistas de despachos', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Despachos');
    // La lista abre primero; el detalle, con sus acciones; volver regresa a la lista
    const fila = page.locator('.ag-grupo.campo .des-fila');
    await expect(fila).toHaveText(/sep\s*20\s*Requerimientos.*CPT MT, 1 equipo.*Se instala 1\/10/s);
    await fila.click();
    await expect(page.locator('.eqf')).toContainText('20/09/2026 a las 09:00, 1 equipo de CPT MT. Registró David García');
    await expect(page.locator('.eqf')).toContainText('Se instala 1/10, retiro 20/10');
    await page.getByTitle('Volver').click();
    await expect(page.locator('.eqf')).toHaveCount(0);
    // Buscar por equipo, caso o usuario
    await page.getByLabel('Buscar despacho').fill('sn-104'); await expect(fila).toHaveCount(1);
    await page.getByLabel('Buscar despacho').fill('zzz'); await expect(app$(page)).toContainText('Ningún despacho coincide');
    await page.getByLabel('Buscar despacho').fill('');
    await page.getByRole('button', { name: 'Despachar', exact: true }).click();
    await expect(app$(page)).toContainText('Nuevo despacho');
    await expect(page.getByRole('button', { name: /MT/, pressed: true })).toHaveCount(1); // el área de quien tiene la sesión
    await page.getByRole('button', { name: /Solo accesorios/ }).click();
    await expect(app$(page)).toContainText('Entregar accesorios');
  });

  test('despachos: nombre, grupos y filtro de área', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { agruparDespachos, motivoNoDeshacer, textoAccesorios } = await import('/js/domain/despachos.js');
      const c = (id, areaOrigen, ids) => ({ id, areaOrigen, instalacionIds: ids });
      const campanas = { a: { anio: 2026, mes: 10, casos: { x: { codigo: 'CR1O2026201', programa: { fecha: '1' } }, y: { codigo: 'CR1O2026202', programa: { fecha: '2' } } } } };
      const regs = [{ id: '1', caso: 'CR1O2026201' }, { id: '2', caso: 'CR1O2026202', retirado: true }, { id: '3', caso: 'RE1N2026014', retirado: true, descargaPendiente: true }, { id: '4', caso: 'DS1', reclamo: { id: 'RE-X' }, retirado: true },
        { id: '5', caso: 'CR2O2026201', retirado: true }, { id: '6', caso: 'CR1D2025105', retirado: true }];
      const lista = [c('d1', 'CPT MT', ['1', '2']), c('d2', 'CPT BT', ['3', '4']), c('d3', 'CPT MT', ['5']), c('d4', 'CPT DELSUR', ['6']), c('d5', 'CPT MT')];
      const ver = op => { const g = agruparDespachos(lista, regs, { campanas, hoy: '2026-09-23', ...op }); return [g.total, ...g.grupos.map(x => `${x.k}: ${x.items.map(d => `${d.c.id} ${d.nombre}`).join('; ')}`)]; };
      return { todos: ver({}), bt: ver({ area: 'CPT BT' }), busca: ver({ busqueda: 're1n' }), no: [motivoNoDeshacer(lista[0], [regs[0]]), !!motivoNoDeshacer(lista[0], regs), !!motivoNoDeshacer(lista[4], [])],
        acc: textoAccesorios([{ label: 'Candados con llave', qty: 1 }, { label: 'Sellos de seguridad', qty: 40 }]) };
    });
    expect(r.todos).toEqual([{ campo: 1, descargar: 1, listo: 4 }, 'campo: d1 Octubre, 1.ª y 2.ª Fecha', 'descargar: d2 Reclamos', 'terminado: d3 Remediciones; d4 Campaña de diciembre 2025', 'antes: d5 Despacho']);
    expect(r.bt.slice(1)).toEqual(['descargar: d2 Reclamos', 'terminado: d4 Campaña de diciembre 2025']); // los de otra área se ven siempre
    expect(r.busca.slice(1)).toEqual(['descargar: d2 Reclamos']);
    expect(r.no).toEqual(['', true, true]);
    expect(r.acc).toBe('1 candado, 40 sellos');
  });

  test('accesorios: el memo queda guardado y no se pierde lo escrito si llegan datos', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Despachos');
    await app.ejecutar(() => setCargaSubView('accesorios'));
    await expect(page.getByLabel('Nota de cadenas')).toBeHidden(); // la nota sale al poner la cantidad
    await page.getByLabel('Cantidad de candados con llave').fill('12'); await page.getByLabel('Nota de candados con llave').fill('cuello largo');
    await page.getByLabel('Cantidad de sellos de seguridad').fill('40'); await page.getByLabel('Serie desde').fill('100'); await page.getByLabel('Serie hasta').fill('139');
    await page.evaluate(async () => { (await import('/js/views/render.js')).render(); });
    await expect(page.getByLabel('Cantidad de candados con llave')).toHaveValue('12');
    await page.getByRole('button', { name: 'Generar y guardar memo' }).click();
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'historialAccesorios');
    expect(push[2]).toMatchObject({ de: 'CPT MT', para: 'Campos y Servicios', realizadoPor: 'David García', items: [{ label: 'Candados con llave', qty: 12, detalle: 'cuello largo' }, { label: 'Sellos de seguridad', qty: 40, detalle: 'Serie: 100 al 139' }] });
    await expect(page.locator('.des-memo').first()).toContainText('12 candados, 40 sellos');
    await expect(page.getByLabel('Cantidad de candados con llave')).toHaveValue('');
  });

  test('correo del despacho: equipo, caso, Fecha de la campaña, instalación, usuario, dirección y CT/DS de cada uno', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { correoDespacho } = await import('/js/domain/correo-despacho.js');
      const campanas = { '2026-12_CPT-MT': { anio: 2026, mes: 12, area: 'CPT MT', fechas: { 1: { instalacion: '2026-12-02', retiro: '2026-12-09' }, 2: { instalacion: '2026-12-10', retiro: '2026-12-17' } }, casos: {
        CR1D2026201: { codigo: 'CR1D2026201', nombre: 'EMPRESA UNO', nc: '111', direccionEnte: 'COLONIA X, SANTA TECLA', ct: 'DS108258', programa: { fecha: '1' } },
        CR1D2026202: { codigo: 'CR1D2026202', nombre: 'EMPRESA DOS', nc: '222', direccion: 'BARRIO Y, ZARAGOZA', ct: 'CT999', programa: { fecha: '2' } },
      } } };
      const instalaciones = [
        { caso: 'CR1D2026202', serie: 'SN-2', equipoId: 'e2', fechaInstalacion: '2026-12-10', fechaRetiro: '2026-12-17' },
        { caso: 'CR1D2026201', serie: 'SN-1', equipoId: 'e1', fechaInstalacion: '2026-12-02', fechaRetiro: '2026-12-09' },
      ];
      return correoDespacho({ instalaciones, campanas });
    });
    expect(r.asunto).toBe('Equipos asignados · Diciembre 2026 · 1.ª y 2.ª Fecha');
    expect(r.intro).toBe('Buen día,\nSe detallan los equipos asignados para las mediciones de diciembre 2026:');
    expect(r.texto.split('\n')).toEqual([
      'Fecha\tInstalación\tRetiro\tCaso\tEquipo\tUsuario\tNC\tDirección\tCT/DS',
      '1.ª\t02/12/2026\t09/12/2026\tCR1D2026201\tSN-1\tEMPRESA UNO\t111\tCOLONIA X, SANTA TECLA\tDS108258',
      '2.ª\t10/12/2026\t17/12/2026\tCR1D2026202\tSN-2\tEMPRESA DOS\t222\tBARRIO Y, ZARAGOZA\tCT999',
    ]);
    expect(r.html).toContain('<th style=');
    expect(r.html).toContain('>CR1D2026201</td>');
    // El botón del despacho arma el correo con sus instalaciones
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.evaluate(() => { window.__copiado = null; Object.defineProperty(navigator, 'clipboard', { value: { write: async items => { window.__copiado = await (await items[0].getType('text/html')).text(); } }, configurable: true }); });
    await app.ejecutar(() => emailDespacho('hc1'));
    await expect.poll(() => page.evaluate(() => window.__copiado)).toContain('>SN-104</td>');
    await expect(page.locator('.toast')).toContainText('Tabla copiada: pégala en el cuerpo del correo');
    expect(errores).toEqual([]);
  });

  test('el detalle de un despacho lista sus instalaciones y deja marcarlas todas como retiradas (también con el memo nuevo)', async ({ page }) => {
    const datos = structuredClone(fixture);
    // Despacho de otro día que el registro de la instalación (así no sirve buscar por fecha): por sus instalacionIds…
    datos.historialCargas.hc2 = { fecha: '2026-11-30', hora: '10:00', areaOrigen: 'CPT MT', total: 1, realizadoPor: 'David García', instalacionIds: ['r5'] };
    // …y uno viejo sin instalacionIds: la serie se lee del memo actual (#, N° SIGET, Equipo…)
    datos.historialCargas.hc3 = { fecha: '2026-11-29', hora: '10:00', areaOrigen: 'CPT MT', total: 1, realizadoPor: 'David García',
      memo: '<html><body><table><thead><tr><th>#</th><th>N° SIGET</th><th>Equipo</th></tr></thead><tbody><tr><td>1</td><td>C-005</td><td>SN-104</td></tr></tbody></table></body></html>' };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Despachos');
    for (const id of ['hc2', 'hc3']) {
      await app.ejecutar(i => gestionarRetiro(i), id);
      await expect(app$(page)).toContainText('SN-104');
      await expect(page.getByRole('button', { name: 'Retirar el que falta' })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Retirar el que falta' }).click();
    await page.getByRole('button', { name: 'Confirmar retiro' }).click();
    await expect.poll(async () => (await app.escrituras()).some(([op, ruta, v]) => op === 'update' && ruta === 'analizadores/r5' && v.retirado === true)).toBe(true);
  });

  test('acepta el formato de despacho de BT: encabezado más abajo, fechas de Excel, ubicación y retiro elegido al cargar', async ({ page }) => {
    const XLSX = require('xlsx');
    const serial = (Date.UTC(2026, 8, 4) - Date.UTC(1899, 11, 30)) / 864e5; // 04/09/2026 (el Excel lo muestra 9/4/26)
    const filas = [
      ['De: Calidad de producto BT'], ['Para: Campos y servicios.'], ['Asunto: Asignación de equipos'], ['Fecha: 04 DE SEPTIEMBRE'], [],
      ['Mediante la presente se notifica asignación de 2 equipos'], [],
      ['Número SIGET', 'Equipo', 'Id del Usuario', 'Nombre del Usuario', 'DIRECCION', 'Fecha instalación', 'Transformador', 'Medidor', 'Accesorio', 'Ubicación'],
      ['CR192026901', 'SN-105', 100001, 'Usuario de prueba A', 'Colonia Ejemplo 1', serial, 'T-1', 'M-1', 'Cables', '13.5 -88.8'],
      ['CR192026902', 'sn-106', 100002, 'Usuario de prueba B', 'Colonia Ejemplo 2', serial, 'T-2', 'M-2', 'Cables', '13.6 -88.9'],
      [], [], ['', '', '', 'Firma de quien entrega'], ['', '', '', 'Unidad de Calidad', '', '', '', 'Campos & Servicios'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(filas);
    for (const c of ['F9', 'F10']) ws[c].z = 'm/d/yy';
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Hoja1');
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Despachos');
    await app.ejecutar(() => setCargaSubView('subir'));
    await page.getByRole('button', { name: 'BT', exact: true }).click(); // se propone el área de la sesión (MT); este archivo es de BT
    await page.locator('input[type=file][accept=".xlsx,.xls"]').setInputFiles({ name: 'Despacho_BT.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) });
    // Dos filas (las firmas del pie no cuentan), con la fecha bien leída y sin retiro
    await expect(app$(page)).toContainText('2 equipos sin fecha de retiro');
    await expect(app$(page)).toContainText('Instala 04/09/2026');
    await expect(app$(page)).not.toContainText('Sin serie');
    await page.locator('#carga-retiro').fill('2026-09-11');
    await page.getByRole('button', { name: 'Poner fecha' }).click();
    await expect(app$(page)).toContainText('retira 11/09/2026');
    await page.getByRole('button', { name: 'Despachar 2 equipos' }).click();
    const inst = (await app.escrituras()).filter(([op, ruta]) => op === 'push' && ruta === 'analizadores').map(e => e[2]);
    expect(inst).toHaveLength(2);
    expect(inst[0]).toMatchObject({ serie: 'SN-105', caso: 'CR192026901', fechaInstalacion: '2026-09-04', fechaRetiro: '2026-09-11', lat: '13.5', lng: '-88.8', areaBeneficiaria: 'CPT BT' });
    expect(inst[1]).toMatchObject({ caso: 'CR192026902', lat: '13.6', lng: '-88.9' });
  });

  test('mapa con filtros por área', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Mapa');
    await expect(page.locator('#app iframe')).toHaveCount(1);
    await app.ejecutar(() => setMapaFiltro('CPT BT'));
    await app.ejecutar(() => setMapaFiltro('TODOS'));
    await expect(app$(page)).toContainText('3');
  });
});

test.describe('Modo mantenimiento', () => {
  test('bloquea a los usuarios que no son admin', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Bryan Francia', datos: { ...fixture, config: { mantenimiento: true } } });
    await expect(app$(page)).toContainText('En mantenimiento');
  });

  test('el admin lo activa desde el dashboard', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await app.ejecutar(() => toggleMantenimiento());
    expect(await app.escrituras()).toContainEqual(['set', 'config/mantenimiento', true]);
  });
});

test.describe('Envío a revisión', () => {
  // Guarda el HTML de cada documento que la app abre (memos) para poder revisarlo
  async function capturarDocs(page) {
    await page.evaluate(() => {
      window.__docs = [];
      const crear = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
    });
    return () => page.evaluate(() => window.__docs);
  }

  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Equipos');
  });

  test('prellena con las fallas del último retiro, genera el memo y registra la entrega', async ({ page }) => {
    const docs = await capturarDocs(page);
    await app.ejecutar(() => openEqDetalle('e4'));
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(page.locator('#rev-descripcion')).toHaveValue(/LED intermitente, No agarra WiFi\. Se apaga solo/);
    await expect(page.locator('#rev-descripcion')).toHaveValue(/caso C-004, Apopa/);
    await expect(page.locator('#rev-fecha')).toHaveValue('2026-07-21');

    await page.locator('#rev-motivo').fill('Diagnóstico de batería');
    await page.locator('#rev-descripcion').fill('No enciende <sin batería>');
    await page.getByText('Enviar y generar memo').click();

    // Memo
    await expect.poll(async () => (await docs()).length).toBe(1);
    const memo = (await docs())[0];
    expect(memo).toContain('Envío a revisión');
    expect(memo).toContain('SN-103');
    expect(memo).toContain('Diagnóstico de batería');
    expect(memo).toContain('No enciende &lt;sin batería&gt;'); // el texto del usuario se escapa
    expect(memo).toContain('21/07/2026'); // fecha del incidente
    expect(memo).toContain('Recibe para revisión');
    expect(memo).not.toContain('Cucumacayán');
    expect(memo).toContain('David García');

    // Trazabilidad en Firebase
    const [op, ruta, datos] = (await app.escrituras()).at(-1);
    expect([op, ruta]).toEqual(['update', 'equipos/e4']);
    expect(datos).toMatchObject({ sede: 'Plantel Central', condicion: 'mantenimiento' });
    expect(datos.historialCondicion.at(-1)).toMatchObject({ condicionAnterior: 'malo', condicionNueva: 'mantenimiento' });
    expect(datos.historialMantenimiento.at(-1)).toMatchObject({
      resultado: 'pendiente', descripcion: 'No enciende <sin batería>', observaciones: 'Diagnóstico de batería',
      envioRevision: { fechaIncidente: '2026-07-21', sedeOrigen: 'Plantel Central', entregadoPor: 'David García' },
    });

    // Ya no ofrece enviarlo otra vez, y el memo se puede reimprimir desde su ficha
    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Registrar ficha de mantenimiento' })).toBeEnabled();
    await app.ejecutar(() => setEqDetalleTab('mantenimiento'));
    await page.getByText('Memo de envío').click();
    await expect.poll(async () => (await docs()).length).toBe(2);
    expect((await docs())[1]).toContain('No enciende &lt;sin batería&gt;');
  });

  test('sin historial queda en blanco y exige describir la falla', async ({ page }) => {
    await app.ejecutar(() => openEqDetalle('e6'));
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await expect(page.locator('#rev-descripcion')).toHaveValue('');
    await expect(page.locator('#rev-fecha')).toHaveValue('2026-09-23');
    await page.getByText('Enviar y generar memo').click();
    await expect(page.locator('#toast')).toHaveText('Describe qué le pasó al equipo');
    expect(await app.escrituras()).toEqual([]);
  });

  test('no se ofrece para equipos instalados en campo', async ({ page }) => {
    await app.ejecutar(() => openEqDetalle('e1'));
    await expect(app$(page)).toContainText('SN-100');
    await expect(page.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
    await expect(page.locator('.eqf-motivo')).toContainText('A revisión se envía cuando se retire de campo');
  });
});

test.describe('Campos y Servicios', () => {
  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
  });

  test('el retiro individual regresa el equipo a Plantel Central', async ({ page }) => {
    await app.ejecutar(() => { switchTab('instalaciones'); openRetiroModal('r5'); });
    await page.getByRole('button', { name: 'Sin problemas' }).click();
    await page.getByRole('button', { name: 'Sí', exact: true }).click();
    await page.getByText('Confirmar retiro').click();
    await expect.poll(async () => (await app.escrituras()).length).toBe(2);
    const [, equipo] = await app.escrituras();
    expect(equipo.slice(0, 2)).toEqual(['update', 'equipos/e5']);
    expect(equipo[2].sede).toBe('Plantel Central');
  });

  test('el retiro masivo de un despacho de CPT MT pide la fecha y regresa los equipos a Plantel Central', async ({ page }) => {
    await app.ejecutar(() => retiroMasivo('hc1'));
    const fecha = page.getByLabel('Fecha de retiro'); await expect(fecha).toHaveValue('2026-09-23');
    await fecha.fill('2026-09-24'); await page.getByRole('button', { name: 'Confirmar retiro' }).click();
    await expect(page.locator('.toast')).toContainText('no puede ser futura'); expect(await app.escrituras()).toEqual([]);
    await fecha.fill('2026-09-22'); await page.getByRole('button', { name: 'Confirmar retiro' }).click();
    expect((await app.escrituras()).find(([op, ruta]) => op === 'update' && ruta.startsWith('analizadores/'))[2]).toMatchObject({ retirado: true, fechaRetiroReal: '2026-09-22', descargaPendiente: true });
    const datos = (await app.escrituras()).find(([op, ruta]) => op === 'update' && ruta === 'equipos/e5')[2];
    expect(datos).toMatchObject({ sede: 'Plantel Central', prestado: false });
    expect(datos.movimientos.at(-1)).toMatchObject({ tipo: 'devolucion', de: 'Campos y Servicios', auto: true });
  });

  test('la devolución de Campos y Servicios a CPT MT deja el equipo en Plantel Central', async ({ page }) => {
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/inventario.js');
      return [m.sedeDespues({ tipo: 'devolucion', de: 'Campos y Servicios', a: 'CPT MT' }), m.sedeDespues({ tipo: 'devolucion', de: 'CPT BT', a: 'CPT MT' }), m.sedeDespues({ tipo: 'prestamo', de: 'CPT MT', a: 'CPT BT' })];
    });
    expect(r).toEqual(['Plantel Central', 'Plantel Central', 'Plantel Central']);
  });

  test('eliminar el préstamo a Campos y Servicios devuelve el equipo a Plantel Central', async ({ page }) => {
    await app.ejecutar(() => eliminarMovimiento('e5', 0));
    const [, ruta, datos] = (await app.escrituras()).at(-1);
    expect(ruta).toBe('equipos/e5');
    expect(datos).toMatchObject({ prestado: false, sede: 'Plantel Central' });
  });

  test('memo de equipo dañado: prellenado, dos firmas y trazabilidad', async ({ page }) => {
    await page.evaluate(() => {
      window.__docs = [];
      const crear = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
    });
    const docs = () => page.evaluate(() => window.__docs);
    await app.ejecutar(() => { switchTab('instalaciones'); setInstTab('campos'); openDetail('r6'); });
    await page.getByText('Memo de equipo dañado').click();
    await expect(page.locator('#danio-descripcion')).toHaveValue('No enciende / Sin señales de vida. Carcasa quebrada');
    await expect(page.locator('#danio-fecha')).toHaveValue('2026-09-12');
    await expect(page.locator('.hoja-opc .on')).toContainText('Fuera de servicio');
    await page.locator('#danio-tecnico').fill('Juan Pérez');
    await page.getByText('Generar memo').click();

    await expect.poll(async () => (await docs()).length).toBe(1);
    const memo = (await docs())[0];
    for (const texto of ['Equipo dañado en campo', 'SN-106', '#C-006', 'Zaragoza', 'Carcasa quebrada', 'Fuera de servicio', 'Juan Pérez', 'David García']) {
      expect(memo, texto).toContain(texto);
    }
    // Retiro programado (10/09) y fecha del daño (retiro real, 12/09)
    expect(memo).toMatch(/Retiro programado<\/div><div class="dato-val">10\/09\/2026/);
    expect(memo).toMatch(/Fecha del daño<\/div><div class="dato-val">12\/09\/2026/);
    expect(memo.match(/class="firma-eti"/g)).toHaveLength(2); // CPT y Campos y Servicios (sin la Cucumacayán)
    expect(memo).not.toContain('Cucumacayán');
    expect(memo).toContain('<div class="firma-eti">Campos y Servicios</div>');

    const escrituras = await app.escrituras();
    const inst = escrituras.find(([, ruta]) => ruta === 'analizadores/r6');
    expect(inst[2].memoDanio).toMatchObject({ caso: 'C-006', condicion: 'fuera', tecnicoCampos: 'Juan Pérez', fechaDanio: '2026-09-12' });
    const eq = escrituras.find(([, ruta]) => ruta === 'equipos/e7');
    expect(eq[2]).toMatchObject({ sede: 'Plantel Central', condicion: 'fuera' });
    expect(eq[2].historialCondicion.at(-1)).toMatchObject({ condicionAnterior: 'bueno', condicionNueva: 'fuera' });

    // Queda guardado y se puede reimprimir
    await page.getByText('Ver memo de equipo dañado').click();
    await expect.poll(async () => (await docs()).length).toBe(2);
    expect((await docs())[1]).toContain('Carcasa quebrada');
  });

  test('no aparece en instalaciones de CPT MT', async ({ page }) => {
    await app.ejecutar(() => { switchTab('instalaciones'); openDetail('r1'); });
    await expect(app$(page)).toContainText('#C-001');
    await expect(app$(page)).not.toContainText('Memo de equipo dañado');
  });
});

test.describe('Editar memos', () => {
  async function capturarDocs(page) {
    await page.evaluate(() => {
      window.__docs = [];
      const crear = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
    });
    return () => page.evaluate(() => window.__docs);
  }

  test.beforeEach(async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
  });

  test('memo de equipo dañado: se corrige y el cambio de condición llega al equipo', async ({ page }) => {
    const docs = await capturarDocs(page);
    await app.ejecutar(() => { switchTab('instalaciones'); setInstTab('campos'); openDetail('r6'); });
    await page.getByText('Memo de equipo dañado').click();
    await page.getByText('Generar memo').click();
    await expect(page.getByText('Ver memo de equipo dañado')).toBeVisible();

    await page.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByText('Editar memo de equipo dañado')).toBeVisible();
    await expect(page.locator('#danio-descripcion')).toHaveValue('No enciende / Sin señales de vida. Carcasa quebrada');
    await page.locator('#danio-descripcion').fill('Pantalla rota');
    await page.locator('.hoja-opc button', { hasText: 'Con detalles' }).click();
    await page.getByText('Guardar cambios').click();

    await expect.poll(async () => (await docs()).length).toBe(2);
    const memo = (await docs())[1];
    expect(memo).toContain('Pantalla rota');
    expect(memo).toContain('Con detalles');
    expect(memo).toContain('Última edición: 23/09/2026 por David García');

    const escrituras = await app.escrituras();
    const memos = escrituras.filter(([, ruta]) => ruta === 'analizadores/r6').map(w => w[2].memoDanio);
    expect(memos).toHaveLength(2);
    expect(memos[1]).toMatchObject({ descripcion: 'Pantalla rota', condicion: 'detalles', editadoPor: 'David García', caso: 'C-006' });
    expect(memos[1].fecha).toBe(memos[0].fecha); // conserva la fecha original del memo
    const eq = escrituras.filter(([, ruta]) => ruta === 'equipos/e7').at(-1)[2];
    expect(eq.condicion).toBe('detalles');
    expect(eq.historialCondicion.at(-1)).toMatchObject({ condicionAnterior: 'fuera', condicionNueva: 'detalles' });
    expect(eq.sede).toBeUndefined(); // editar no mueve el equipo
  });

  test('memo de envío a revisión: se corrige sin cambiar sede ni condición', async ({ page }) => {
    const docs = await capturarDocs(page);
    await app.ejecutar(() => { switchTab('inventario'); openEqDetalle('e6'); });
    await page.getByRole('button', { name: 'Enviar a revisión' }).click();
    await page.locator('#rev-descripcion').fill('No enciende');
    await page.getByText('Enviar y generar memo').click();
    await app.ejecutar(() => setEqDetalleTab('mantenimiento'));

    await page.getByRole('button', { name: 'Editar', exact: true }).click();
    await expect(page.getByText('Editar envío a revisión')).toBeVisible();
    await expect(page.locator('#rev-descripcion')).toHaveValue('No enciende');
    await page.locator('#rev-descripcion').fill('No enciende y huele a quemado');
    await page.locator('#rev-fecha').fill('2026-09-20');
    await page.getByText('Guardar cambios').click();

    await expect.poll(async () => (await docs()).length).toBe(2);
    expect((await docs())[1]).toContain('No enciende y huele a quemado');
    expect((await docs())[1]).toContain('Última edición: 23/09/2026 por David García');

    const [, ruta, datos] = (await app.escrituras()).at(-1);
    expect(ruta).toBe('equipos/e6');
    expect(Object.keys(datos)).toEqual(['historialMantenimiento']);
    const ficha = datos.historialMantenimiento.at(-1);
    expect(ficha.descripcion).toBe('No enciende y huele a quemado');
    expect(ficha.envioRevision).toMatchObject({ descripcion: 'No enciende y huele a quemado', fechaIncidente: '2026-09-20', editadoPor: 'David García', entregadoPor: 'David García' });
  });
});

test.describe('Vista de PC', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('menú lateral, listas en columnas y modales centrados', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    // El menú queda a la izquierda, en vertical
    const nav = await page.locator('nav.bottom-nav').boundingBox();
    expect(nav.x).toBe(0);
    // En PC se ven todas las secciones con su nombre, en grupos, sin "Más" ni el botón +
    expect(nav.width).toBe(214); await expect(page.locator('nav.bottom-nav .nav-seccion')).toHaveText(['Casos', 'Campo', 'Análisis']); await expect(page.locator('nav.bottom-nav .nav-label', { hasText: 'Mapa' })).toBeVisible();
    await expect(page.locator('nav.bottom-nav button[title="Mapa"]')).toBeVisible();
    await expect(page.locator('nav.bottom-nav .nav-crear')).toBeHidden();
    await expect(page.locator('nav.bottom-nav button', { hasText: 'Más' })).toBeHidden();
    expect(nav.height).toBeGreaterThan(nav.width);
    // Equipos: las listas por estado en dos columnas y la ficha a la derecha, sin salir de la lista
    await page.locator('nav.bottom-nav button', { hasText: 'Equipos' }).click();
    const [a, b] = await Promise.all(['.eq-grupo.disponible', '.eq-grupo.campo'].map(x => page.locator(x).boundingBox()));
    expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(b.x).toBeGreaterThan(a.x + a.width);
    await page.locator('.eq-item', { hasText: 'SN-106' }).click();
    await expect(page.locator('.eqf h2')).toHaveText('SN-106');
    await expect(page.locator('.eq-item.sel')).toContainText('SN-106');
    const [lista, ficha] = await Promise.all(['.eqp-lista', '.eqf'].map(x => page.locator(x).boundingBox()));
    expect(ficha.x).toBeGreaterThanOrEqual(lista.x + lista.width);
    await page.getByRole('button', { name: 'Cerrar la ficha' }).click();
    await expect(page.locator('.eqf')).toHaveCount(0);
    // Los modales se muestran como ventana centrada
    await app.ejecutar(() => { openEqDetalle('e6'); openRevisionModal('e6'); });
    const modal = await page.locator('.modal-overlay > div').boundingBox();
    expect(modal.width).toBeLessThanOrEqual(560);
    expect(modal.y).toBeGreaterThan(20);
  });

  test('compu con poca altura: todos los botones del menú lateral caben en la pantalla', async ({ page }) => {
    // Laptop con la escala de Windows al 125 %: el navegador deja ~650 px de alto (antes los últimos quedaban fuera)
    await page.setViewportSize({ width: 1366, height: 650 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    // Con los nombres (1366), solo los íconos (1100) y en Dibujar
    for (const [width, tab] of [[1366, 'dashboard'], [1100, 'dashboard'], [1366, 'dibujar']]) {
      await page.setViewportSize({ width, height: 650 }); await app.ejecutar(t => switchTab(t), tab);
      const r = await page.evaluate(() => { const b = [...document.querySelectorAll('nav.bottom-nav .nav-btn')].filter(x => x.getBoundingClientRect().height > 0);
        return { n: b.length, ultimo: b[b.length - 1].getBoundingClientRect().bottom, alto: innerHeight, minimo: Math.min(...b.map(x => x.getBoundingClientRect().height)) }; });
      expect(r.n).toBe(19);
      expect(r.ultimo, `${width} ${tab}`).toBeLessThanOrEqual(r.alto);
      expect(r.minimo).toBeGreaterThanOrEqual(30);
      await expect(page.locator('nav.bottom-nav button[title="Mapa"]')).toBeInViewport({ ratio: 1 });
    }
  });

  test('en celular el menú sigue abajo', async ({ page }) => {
    await page.setViewportSize({ width: 400, height: 800 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    // Barra flotante (separada de los bordes) con Inicio, Campañas, el botón +, Reclamos y Más
    const nav = await page.locator('nav.bottom-nav').boundingBox();
    expect(nav.y + nav.height).toBeGreaterThan(770);
    expect(nav.x).toBeGreaterThan(0);
    expect(nav.width).toBeLessThan(400);
    const visibles = await page.locator('nav.bottom-nav > button:visible').evaluateAll(b => b.sort((p, q) => p.getBoundingClientRect().x - q.getBoundingClientRect().x).map(x => x.title || x.textContent.trim()));
    expect(visibles).toEqual(['Inicio', 'Campañas', 'Crear', 'Reclamos', 'Más']);
    await page.locator('.nav-crear').click();
    await expect(page.locator('.crear-hoja')).toContainText('Nueva instalación');
    await page.locator('.crear-item', { hasText: 'Nuevo reclamo' }).click();
    await expect(page.locator('#nr-correo')).toBeVisible();
  });
});

test('el selector de equipo se abre como ventana sobre el formulario', async ({ page }) => {
  app = await abrirApp(page);
  await cerrarAlerta(page);
  await app.ejecutar(() => { switchTab('instalaciones'); newInstall(); openSelector(); });
  await expect(page.locator('.modal-overlay')).toHaveCSS('position', 'fixed');
});

test('instalar la app: manifiesto con íconos PNG, aviso del navegador y pasos si no lo da', async ({ page }) => {
  app = await abrirApp(page);
  await cerrarAlerta(page);
  // Manifiesto e íconos que pide Android y el iPhone
  const r = await page.evaluate(async () => {
    const m = await (await fetch('manifest.webmanifest')).json();
    const estados = await Promise.all([...m.icons.map(i => i.src), 'icons/senal-iphone-180.png', 'sw.js'].map(async u => [u, (await fetch(u)).status]));
    return { tipos: m.icons.map(i => `${i.sizes} ${i.purpose}`), estados, apple: document.querySelector('link[rel=apple-touch-icon]').getAttribute('href'), sw: (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0 };
  });
  expect(r.tipos).toEqual(['32x32 any', '48x48 any', '96x96 any', '192x192 any', '512x512 any', '512x512 maskable']);
  expect(r.estados.every(([, e]) => e === 200)).toBe(true);
  expect(r.apple).toBe('icons/senal-iphone-180.png');
  expect(r.sw).toBe(0); // en local no se registra el service worker

  // Sin aviso del navegador: se explican los pasos
  await page.locator('.user-chip').click();
  await page.locator('.perfil-menu').getByRole('button', { name: 'Instalar app' }).click();
  await expect(page.locator('.modal-titulo')).toHaveText('Instalar CPT INNOVA');
  await expect(page.locator('.pasos-instalar')).toContainText('Instalar app o Agregar a la pantalla principal');
  await page.getByRole('button', { name: 'Entendido' }).click();

  // Con el aviso del navegador (Android/Chrome): el botón lo abre
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => { window.__avisoAbierto = true; };
    e.userChoice = Promise.resolve({ outcome: 'accepted' });
    window.dispatchEvent(e);
  });
  await page.locator('.user-chip').click();
  await page.locator('.perfil-menu').getByRole('button', { name: 'Instalar app' }).click();
  expect(await page.evaluate(() => window.__avisoAbierto)).toBe(true);
  await expect(page.locator('.modal-titulo')).toHaveCount(0);
});

test('planilla de instalación y retiro: reclamos y remediciones FT, con horas y energía × X del medidor', async ({ page }) => {
  const datos = JSON.parse(JSON.stringify(fixture));
  Object.assign(datos.analizadores.r9, { horaInstalacion: '08:15', horaRetiro: '14:30', tensionServicio: '13200', xMedidor: '80', notas: 'Medidor en poste',
    energiaInstalacion: { tipo: 'tres', punta: '10', resto: '20', valle: '5' }, energiaRetiro: { tipo: 'una', una: '50' } });
  // Remedición (CR2…) de un caso FT de campaña (CR1…)
  datos.campanas = { '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', casos: { CR182026201: { codigo: 'CR182026201', codigoEnte: 'CR182026201', tipo: 'CR', nc: '700700', nombre: 'USUARIO FT', direccionEnte: 'CALLE FT 2', ct: 'CT-FT', medidor: 'MED-FT', mult: { configuracion: 'Monofásico' }, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 } } } } };
  datos.analizadores.r30 = { serie: 'SN-105', caso: 'CR282026201', lugar: 'USUARIO FT', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-20' };
  datos.analizadores.r31 = { serie: 'SN-106', caso: 'C-777', lugar: 'X', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-20' };
  app = await abrirApp(page, { datos });
  await cerrarAlerta(page);
  await page.evaluate(() => { window.__docs = []; const crear = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); }; });
  const docs = () => page.evaluate(() => window.__docs);

  await app.ejecutar(() => { switchTab('instalaciones'); openDetail('r9'); });
  await page.getByRole('button', { name: 'Planilla de instalación y retiro (PDF)' }).click();
  await expect.poll(async () => (await docs()).length).toBe(1);
  let html = (await docs())[0];
  expect(html.match(/class="copia"/g)).toHaveLength(2); // las dos copias del formato (la de arriba y la de DS)
  // Mismo formato que la hoja del Excel: A4 horizontal, textos del formato y pie
  for (const t of ['size: letter landscape', 'CAMPAÑA DE CONTROL DEL PRODUCTO TECNICO', 'Número DGEHM', '>DS<', 'Analizador de redes</td><td class="v bt bb">SN-202<',
    'RE192026456', 'CT10001', '900100', 'USUARIO DE PRUEBA', 'CALLE PRUEBA 1, SANTA TECLA', 'MED-1', '13200 V', 'Septiembre 2026',
    '01/09/2026 08:15', '16/09/2026 14:30', 'Medidor en poste']) expect(html).toContain(t);
  expect(html).not.toContain('Formato_A2_Reemplazo');
  expect(html).not.toContain('Número Contador');
  // La copia de DS va en blanco
  const ds = html.slice(html.indexOf('>DS<'));
  for (const t of ['RE192026456', 'USUARIO DE PRUEBA', 'MED-1', 'kWh', '>X<']) expect(ds).not.toContain(t);
  expect(html).toMatch(/2[.,]?800 kWh/); // (10 + 20 + 5) × 80
  expect(html).toMatch(/4[.,]?000 kWh/); // 50 × 80

  // Remedición: los datos salen del caso FT de la campaña; monofásico → casilla M
  await app.ejecutar(() => { switchTab('instalaciones'); openDetail('r30'); });
  await page.getByRole('button', { name: 'Planilla de instalación y retiro (PDF)' }).click();
  await expect.poll(async () => (await docs()).length).toBe(2);
  html = (await docs())[1];
  for (const t of ['CR282026201', 'CT-FT', '700700', 'USUARIO FT', 'CALLE FT 2', 'MED-FT', '>M</td><td class="bt bb bl br x">X</td>']) expect(html).toContain(t);

  // Un requerimiento cualquiera no lleva planilla
  await app.ejecutar(() => { switchTab('instalaciones'); openDetail('r31'); });
  await expect(page.getByRole('button', { name: 'Planilla de instalación y retiro (PDF)' })).toBeDisabled();
});

test('escribir un código de la base y tocar Seguir avanza con el primer toque', async ({ page }) => {
  const datos = JSON.parse(JSON.stringify(fixture));
  datos.campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: { CR1O2026001: { codigo: 'CR1O2026001', codigoEnte: 'CR1O2026001', tipo: 'CR', nc: '901', nombre: 'USUARIO BT', direccionEnte: 'CALLE BT 9', ct: 'CT9', medidor: 'M-9', tipoInstalacion: 'TRIFÁSICO' } } } };
  app = await abrirApp(page, { datos });
  await cerrarAlerta(page);
  await app.ejecutar(() => { switchTab('instalaciones'); newInstall(); openSelector(); pickEquipo('e6'); });
  await page.getByPlaceholder('Ej: CR1D2025201').fill('CR1O2026001');
  await page.getByRole('button', { name: 'Seguir', exact: true }).click();
  await expect(page.locator('.inst-paso.actual')).toContainText('Lugar y fechas');
  await expect(page.getByPlaceholder('Ej: Quezaltepeque, Edificio Central')).toHaveValue('USUARIO BT');
});

test('planilla en cualquier instalación: se completa sola si el código está en la base y si no es opcional', async ({ page }) => {
  const datos = JSON.parse(JSON.stringify(fixture));
  datos.campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: { CR1O2026001: { codigo: 'CR1O2026001', codigoEnte: 'CR1O2026001', tipo: 'CR', nc: '901', nombre: 'USUARIO BT', direccionEnte: 'CALLE BT 9', ct: 'CT9', medidor: 'M-9', tipoInstalacion: 'TRIFÁSICO' } } } };
  app = await abrirApp(page, { datos });
  await cerrarAlerta(page);
  await page.evaluate(() => { window.__docs = []; const crear = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); }; });
  const docs = () => page.evaluate(() => window.__docs);
  await app.ejecutar(() => { switchTab('instalaciones'); newInstall(); });
  const seccion = page.locator('.form-section', { hasText: 'Planilla de instalación y retiro' });
  const campo = l => seccion.locator('.field', { hasText: l }).locator('input');

  // Código en la base (caso de campaña): se completa solo, con el tipo de instalación
  const codigo = page.locator('input[placeholder="Ej: CR1D2025201"]');
  await codigo.fill('CR1O2026001'); await codigo.blur();
  await expect(seccion).toContainText('está en la base (caso de campaña)');
  await expect(campo('Nombre del usuario')).toHaveValue('USUARIO BT');
  await expect(campo('ID Usuario (NC)')).toHaveValue('901');
  await expect(campo('Centro MT/BT ó Corte')).toHaveValue('CT9');
  await expect(seccion.getByRole('button', { name: 'Trifásico' })).toHaveClass(/active/);
  await expect(page.locator('input[placeholder*="Colonia"], input[oninput*="lugar"]').first()).toHaveValue('USUARIO BT');

  // Código que no está: la planilla es opcional; al marcarla se llenan los datos a mano
  await codigo.fill('C-900'); await codigo.blur();
  await expect(seccion).toContainText('Generar planilla para esta instalación');
  await expect(campo('Nombre del usuario')).toHaveCount(0);
  await seccion.locator('.check-planilla input').check();
  await campo('Nombre del usuario').fill('EMPRESA MANUAL');
  await campo('ID Usuario (NC)').fill('555');
  await campo('Dirección').fill('KM 5 CARRETERA');
  await campo('Código del medidor').fill('MED-555');
  await seccion.getByRole('button', { name: 'Monofásico' }).click();
  await app.ejecutar(() => { openSelector(); setSelectorSearch('105'); pickEquipo('e6'); setField('lugar', 'Planta'); setField('fechaRetiro', '2026-10-30'); saveInstall(); });
  const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
  expect(push[2]).toMatchObject({ caso: 'C-900', conPlanilla: true, planilla: { nombre: 'EMPRESA MANUAL', nc: '555', direccion: 'KM 5 CARRETERA', medidor: 'MED-555', tipo: 'M' } });
  expect(push[2]).not.toHaveProperty('planillaOrigen');
  expect(push[2]).not.toHaveProperty('planillaCodigo');

  // La instalación guardada lleva su planilla con esos datos
  const id = await page.evaluate(async () => { const { state } = await import('/js/state.js'); return state.records.find(r => r.caso === 'C-900').id; });
  await app.ejecutar(i => openDetail(i), id);
  await page.getByRole('button', { name: 'Planilla de instalación y retiro (PDF)' }).click();
  await expect.poll(async () => (await docs()).length).toBe(1);
  const html = (await docs())[0];
  for (const t of ['C-900', 'EMPRESA MANUAL', '555', 'KM 5 CARRETERA', 'MED-555', '>M</td><td class="bt bb bl br x">X</td>']) expect(html).toContain(t);
});

test('memos firmados en pantalla: préstamo, despacho a Campos y equipo dañado; las que faltan quedan para firmar a mano', async ({ page }) => {
  const d = JSON.parse(JSON.stringify(fixture));
  d.memosEquipos = { m1: { tipo: 'prestamo', de: 'CPT MT', a: 'Campos y Servicios', fecha: '2026-09-20', hora: '08:00', nota: '', registradoPor: 'David García', equipos: [{ id: 'e6', serie: 'SN-106', modelo: 'PQ-1', vineta: 'V6', condicion: 'bueno' }] } };
  d.analizadores.r6.memoDanio = { fecha: '2026-09-15', hora: '10:00', fechaDanio: '2026-09-12', descripcion: 'No enciende', condicion: 'fuera',
    tecnicoCampos: '', generadoPor: 'David García', areaGenera: 'CPT MT', serie: 'SN-106', modelo: 'PQ-1', caso: 'C-006', lugar: 'Zaragoza', fechaRetiro: '2026-09-10' };
  app = await abrirApp(page, { datos: d });
  await cerrarAlerta(page);
  // El memo del despacho se guarda como HTML (con los recuadros de firma de memo-base)
  const memoDespacho = await page.evaluate(async () => {
    const { firmas } = await import('/js/pdf/memo-base.js');
    return `<html><body><table><tbody><tr><td>1</td></tr></tbody></table>${firmas([{ eti: 'Entrega', nom: 'CPT MT' }, { eti: 'Recibe', nom: 'Campos y Servicios' }])}</body></html>`;
  });
  await app.ejecutar(async html => { const { db, ref, set } = await import('/js/firebase.js'); set(ref(db, 'historialCargas/hc1/memo'), html); }, memoDespacho);
  await page.evaluate(() => { window.__docs = []; const crear = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); }; });
  const docs = () => page.evaluate(() => window.__docs);
  const firmar = async nombre => {
    if (nombre) await page.locator('#firma-nombre').fill(nombre);
    const c = await page.locator('#firma-canvas').boundingBox();
    const en = (u, v) => [c.x + v, c.y + c.height - u]; // recuadro acostado (teléfono vertical)
    await page.mouse.move(...en(40, 60)); await page.mouse.down();
    await page.mouse.move(...en(200, 90), { steps: 8 }); await page.mouse.move(...en(300, 40), { steps: 8 }); await page.mouse.up();
    await page.getByRole('button', { name: 'Guardar firma' }).click();
  };

  // 1. Préstamo: firma quien entrega; quien recibe queda en blanco
  await nav(page, 'Equipos');
  await page.getByRole('tab', { name: /^Memos/ }).click();
  await expect(page.locator('.memo-item .btn-firmas')).toHaveText('Firmas 0/2');
  await page.locator('.memo-item .btn-firmas').click();
  const ventana = page.locator('.modal', { hasText: 'Firmas del memo' });
  await expect(ventana).toContainText('Préstamo · CPT MT → Campos y Servicios');
  await ventana.locator('.firma-memo', { hasText: 'Entrega' }).getByRole('button', { name: 'Firmar en pantalla' }).click();
  await firmar('David García');
  const esc = await app.escrituras();
  const w = esc.find(([op, ruta]) => op === 'update' && ruta === 'memosEquipos/m1/firmas/entrega');
  expect(w[2]).toMatchObject({ nombre: 'David García', img: expect.stringMatching(/^data:image\/png;base64,/), por: 'David García' });
  await expect(ventana.locator('.firma-memo', { hasText: 'Entrega' }).locator('img')).toHaveCount(1);
  await expect(ventana.locator('.firma-memo', { hasText: 'Recibe' })).toContainText('Sin firma');
  await ventana.getByRole('button', { name: 'Ver memo con las firmas' }).click();
  await expect.poll(async () => (await docs()).length).toBe(1);
  let html = (await docs())[0];
  expect(html.match(/<img src="data:image\/png;base64,[^"]+" alt="Firma"/g)).toHaveLength(1);
  expect(html).toContain('Firmó: David García');
  expect(html).toContain('@page { size: letter; margin: 0; }'); // carta; el margen lo pone la hoja (así el navegador no imprime el enlace ni la fecha)
  expect(html).toContain('.marca-logo { display: none; }'); // sin el logo de la app, también en los memos ya guardados
  await page.locator('.modal', { hasText: 'Firmas del memo' }).locator('.modal-cerrar').click();
  await expect(page.locator('.memo-item .btn-firmas')).toHaveText('Firmas 1/2');

  // 2. Despacho a Campos y Servicios: firma quien recibe y la firma entra al memo guardado
  await nav(page, 'Despachos');
  await app.ejecutar(() => gestionarRetiro('hc1'));
  await page.locator('.btn-firmas').first().click();
  await page.locator('.firma-memo', { hasText: 'Recibe' }).getByRole('button', { name: 'Firmar en pantalla' }).click();
  await firmar('Técnico de Campos');
  await page.getByRole('button', { name: 'Ver memo con las firmas' }).click();
  await expect.poll(async () => (await docs()).length).toBe(2);
  html = (await docs())[1];
  expect(html.match(/alt="Firma"/g)).toHaveLength(1);
  expect(html.indexOf('alt="Firma"')).toBeGreaterThan(html.indexOf('Entrega')); // en el segundo recuadro (Recibe)
  expect(html).toContain('Firmó: Técnico de Campos');
  // Quitar la firma: vuelve la línea para firmar a mano
  page.once('dialog', dl => dl.accept());
  await page.locator('.firma-memo', { hasText: 'Recibe' }).getByRole('button', { name: 'Quitar firma' }).click();
  expect(await app.escrituras()).toContainEqual(['remove', 'historialCargas/hc1/firmas/recibe']);
  await page.locator('.modal', { hasText: 'Firmas del memo' }).locator('.modal-cerrar').click();

  // 3. Equipo dañado: dos firmas (CPT y Campos y Servicios; sin la Cucumacayán)
  await app.ejecutar(() => { switchTab('instalaciones'); openDetail('r6'); });
  await expect(page.locator('.btn-firmas')).toHaveText('Firmas 0/2');
  await page.locator('.btn-firmas').click();
  await page.locator('.firma-memo', { hasText: 'Campos y Servicios' }).getByRole('button', { name: 'Firmar en pantalla' }).click();
  await firmar('');
  expect((await app.escrituras()).find(([op, ruta]) => ruta === 'analizadores/r6/memoDanio/firmas/campos')[2]).toMatchObject({ nombre: null });
  await page.getByRole('button', { name: 'Ver memo con las firmas' }).click();
  await expect.poll(async () => (await docs()).length).toBe(3);
  expect((await docs())[2].match(/alt="Firma"/g)).toHaveLength(1);
});

test.describe('Firma de quien genera el memo', () => {
  const conMemos = () => {
    const d = JSON.parse(JSON.stringify(fixture));
    d.analizadores.r6.memoDanio = { fecha: '2026-09-15', hora: '10:00', fechaDanio: '2026-09-12', descripcion: 'No enciende', condicion: 'fuera',
      tecnicoCampos: '', generadoPor: 'David García', areaGenera: 'CPT MT', serie: 'SN-106', modelo: 'PQ-1', caso: 'C-006', lugar: 'Zaragoza', fechaRetiro: '2026-09-10' };
    d.equipos.e6.historialMantenimiento = [{ descripcion: 'No enciende', accion: 'Enviado a revisión', resultado: 'pendiente', fechaInicio: '2026-09-15',
      envioRevision: { fecha: '2026-09-15', hora: '10:00', fechaIncidente: '2026-09-14', motivo: 'Revisión', descripcion: 'No enciende',
        sedeOrigen: 'Plantel Central', condicionAnterior: 'bueno', entregadoPor: 'David García', antecedentes: [] } }];
    return d;
  };
  async function capturarDocs(page) {
    await page.evaluate(() => {
      window.__docs = [];
      const crear = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
    });
    return () => page.evaluate(() => window.__docs);
  }

  test('al editar el memo de equipo dañado firma quien lo edita', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Bryan Francia', datos: conMemos() });
    await cerrarAlerta(page);
    const docs = await capturarDocs(page);
    await app.ejecutar(() => editarDanio('r6'));
    await page.getByText('Guardar cambios').click();
    await expect.poll(async () => (await docs()).length).toBe(1);
    expect((await docs())[0]).toMatch(/firma-eti">CPT MT<\/div>\s*<div class="firma-nom">Bryan Francia/);
    const memo = (await app.escrituras()).find(([, ruta]) => ruta === 'analizadores/r6')[2].memoDanio;
    expect(memo).toMatchObject({ generadoPor: 'Bryan Francia', areaGenera: 'CPT MT', creadoPor: 'David García', fecha: '2026-09-15' });
  });

  test('al editar el memo de envío a revisión firma quien lo edita', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: conMemos() });
    await cerrarAlerta(page);
    const docs = await capturarDocs(page);
    await app.ejecutar(() => editarRevision('e6', 0));
    await page.getByText('Guardar cambios').click();
    await expect.poll(async () => (await docs()).length).toBe(1);
    expect((await docs())[0]).toMatch(/firma-nom">Francisco Chulo<\/div>\s*<div class="firma-sub">CPT BT/);
    const envio = (await app.escrituras()).at(-1)[2].historialMantenimiento[0].envioRevision;
    expect(envio).toMatchObject({ entregadoPor: 'Francisco Chulo', creadoPor: 'David García' });
  });
});

test.describe('Precampaña', () => {
  const XLSX = require('xlsx');
  // Arma un Excel en memoria a partir de filas (arreglo de arreglos)
  const excel = (nombre, filas, hoja = 'Hoja1') => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), hoja);
    return { name: nombre, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
  };
  // Excel con varias hojas: { nombreHoja: filas }
  const excelLibro = (nombre, hojas) => {
    const wb = XLSX.utils.book_new();
    Object.entries(hojas).forEach(([hoja, filas]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), hoja));
    return { name: nombre, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
  };
  // Mismo formato que los listados del ente: título, periodo y datos debajo de "Número SIGET"
  const listadoEnte = (nombre, titulo, casos) => {
    const filas = Array.from({ length: 10 }, () => []);
    filas[2] = [, , , , , , , 'CAMPAÑA DE CONTROL DEL PRODUCTO TECNICO - DATOS USUARIOS SELECCIONADOS'];
    filas[4] = [, , , , , , , titulo];
    filas[7] = [, , 'DISTRIBUIDORA', , , 'DELSUR', , , , , 'PERIODO', , , 'OCTUBRE- 2026'];
    filas.push([, 'Número SIGET', , 'Id del Usuario', , , , , 'Nombre del  Usuario', , , 'Dirección', , , , , , 'Fecha Colocación', , 'Departamento', 'Municipio']);
    casos.forEach(([codigo, nc, nombre]) => filas.push([, codigo, , nc, , , , , nombre + '  ', , , 'COLONIA X', , , 'CALLE 1', , '12', , , 'LA LIBERTAD', 'SANTA TECLA']));
    return excel(nombre, filas, 'DetaSorteoCPT');
  };
  const LISTADOS = [
    listadoEnte('Listado_MT_CPT_DELSUR_Octubre_2026.xlsx', 'MEDIA TENSION', [['CR1O2026201', '111', 'EMPRESA UNO'], ['CR1O2026202', '222', 'EMPRESA DOS'], ['CR1O2026203', '333', 'EMPRESA TRES']]),
    listadoEnte('Listado_BT_CPT_DELSUR_Octubre_2026.xlsx', 'BAJA TENSION', [['CR1O2026001', '901', 'PERSONA UNO'], ['CR1O2026002', '902', 'PERSONA DOS']]),
    listadoEnte('Listado_DA_CPT_DELSUR_Octubre_2026.xlsx', 'ARMONICO', [['DA1O2026011O00', '222', 'EMPRESA DOS'], ['DA1O2026041O00', '901', 'PERSONA UNO'], ['DA1O2026051O00', '999', 'NADIE']]),
    listadoEnte('Listado_FK_CPT_DELSUR_Octubre_2026.xlsx', 'FLICKER', [['DF1O2026011O00', '333', 'EMPRESA TRES']]),
  ];
  // Campaña ya importada, para probar completar, corregir y exportar
  const caso = (codigo, nc, extra = {}) => ({ codigoEnte: codigo, codigo, tipo: codigo.slice(0, 2), nc, nombre: 'USUARIO ' + nc, direccionEnte: 'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD', ...extra });
  // Guarda el HTML de los documentos que abre la app
  async function capturarDocsPrecampana(page) {
    await page.evaluate(() => {
      window.__docs = [];
      const crear = URL.createObjectURL.bind(URL);
      URL.createObjectURL = b => { b.text().then(t => window.__docs.push(t)); return crear(b); };
    });
    return () => page.evaluate(() => window.__docs);
  }
  const conCampana = () => ({ ...fixture, campanas: { '2026-10_CPT-MT': { anio: 2026, mes: 10, area: 'CPT MT', casos: {
    CR1O2026201: caso('CR1O2026201', '111'), CR1O2026202: caso('CR1O2026202', '222', { ct: 'CT1', manual: { ct: true } }),
    DA1O2026011O00: caso('DA1O2026011O00', '222', { crRelacionado: 'CR1O2026202' }),
  } } } });

  test('DA/DF: si el código no coincide con la configuración de multiplicadores, se pregunta antes de cambiarlo', async ({ page }) => {
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    casos.DA1O2026011O00.mult = { configuracion: 'Delta', estado: 'Listo para medir' }; // dígito 1 → trifásico 3
    casos.DF1O2026012O00 = caso('DF1O2026012O00', '111', { crRelacionado: 'CR1O2026201', mult: { configuracion: 'Estrella 2 hilos' } }); // ya es 2
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/listados.js');
      return m.codigosPorAjustar([{ id: 'a', codigo: 'DA1O2026011O00', mult: { configuracion: 'Monofásico' } }, { id: 'b', codigo: 'DA1O2026011O00', mult: { configuracion: 'Estrella' } }, { id: 'c', codigo: 'DF1O2026013O00', mult: { configuracion: 'Bifásico' } }, { id: 'd', codigo: 'CR1O2026201', mult: { configuracion: 'Delta' } }, { id: 'e', codigo: 'DA1O2026011O00', mult: {} }]);
    });
    expect(r).toEqual([{ id: 'b', codigo: 'DA1O2026011O00', nuevo: 'DA1O2026013O00', configuracion: 'Estrella' }, { id: 'c', codigo: 'DF1O2026013O00', nuevo: 'DF1O2026012O00', configuracion: 'Bifásico' }]);
    // En Multiplicadores y en Fechas sale la pregunta; no cambia nada hasta confirmar
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    const aviso = page.locator('.codigos-sistema');
    await expect(aviso).toContainText('Una perturbación tiene el código que no coincide con su configuración');
    await expect(aviso).toContainText('DA1O2026011O00 → DA1O2026013O00 (Delta)');
    expect((await app.escrituras()).filter(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')).toEqual([]);
    await app.ejecutar(() => setCampanaVista('fechas'));
    await expect(aviso).toContainText('DA1O2026011O00 → DA1O2026013O00');
    await aviso.getByRole('button', { name: 'Cambiar' }).click();
    await expect(page.locator('.toast')).toContainText('Código cambiado: DA1O2026011O00 → DA1O2026013O00');
    await expect(aviso).toHaveCount(0);
    expect((await app.escrituras()).find(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')[2]).toEqual({ 'casos/DA1O2026011O00/codigo': 'DA1O2026013O00', 'casos/DA1O2026011O00/manual/codigo': true });
  });

  test('importar los listados del ente arma las campañas por área y liga DA/DF a su CR', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Campañas');
    await page.getByRole('button', { name: 'Importar listados del ente' }).click();
    await page.locator('.modal input[type=file]').setInputFiles(LISTADOS);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('Media tensión (CR) · 3 casos');
    await expect(modal).toContainText('Flicker (DF) · 1 caso');
    await expect(modal.locator('.fila', { hasText: 'Octubre 2026 · CPT MT' })).toContainText('3 CR · 1 DA · 1 DF');
    await expect(modal.locator('.fila', { hasText: 'Octubre 2026 · CPT BT' })).toContainText('2 CR · 1 DA');
    await expect(modal.locator('.avisos-lista')).toContainText('1 DA no se va a guardar');
    await expect(modal.locator('.avisos-lista')).toContainText('Sin área: DA1O2026051O00');
    await page.getByRole('button', { name: 'Guardar campañas' }).click();

    const escrituras = await app.escrituras();
    const mt = escrituras.find(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')[2];
    expect(mt).toMatchObject({ anio: 2026, mes: 10, area: 'CPT MT', 'casos/CR1O2026201/codigo': 'CR1O2026201', 'casos/CR1O2026201/nc': '111',
      'casos/CR1O2026201/nombre': 'EMPRESA UNO', 'casos/CR1O2026201/direccionEnte': 'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD',
      'casos/DA1O2026011O00/crRelacionado': 'CR1O2026202', 'casos/DF1O2026011O00/tipo': 'DF' });
    expect(mt.importado).toMatchObject({ fecha: '2026-09-23', por: 'David García' });
    const bt = escrituras.find(([, ruta]) => ruta === 'campanas/2026-10_CPT-BT')[2];
    expect(bt['casos/DA1O2026041O00/crRelacionado']).toBe('CR1O2026001');
    await expect(page.locator('.camp-card', { hasText: 'Octubre 2026' })).toContainText('Paso actual: Precampaña');
  });

  test('listados formato 2027 (Número DGEHM): obligatorios y puntos a medir del listado, y las DA/DF van a MT o BT según el control de puntos', async ({ page }) => {
    // Mismo formato que los listados 2027: título, renglón con obligatorios o puntos a medir, notas y la tabla
    const listado2027 = (nombre, subtitulo, resumen, enc, casos) => excel(nombre, [
      ['', '', 'CAMPAÑA DE CONTROL DEL PRODUCTO TÉCNICO — PERTURBACIONES'], ['', '', subtitulo], [resumen],
      ['Este listado corresponde solo a la campaña de flicker; la campaña de armónicos se entrega en un archivo aparte.'], ['Nota'], [], enc, ...casos,
    ], 'Listado');
    const ENC_PERT = ['Número DGEHM', 'Tipo Campaña', 'Lugar de Colocación', 'Id del Usuario', 'Nombre del Usuario', 'Dirección', 'Fecha Colocación'];
    const archivos = [
      listado2027('CPTR_2027-01_Enero_DELSUR_MT.xlsx', 'Datos de usuarios seleccionados · Media tensión · Año de control 2027',
        'Distribuidora: DELSUR      |      Período: Enero 2027      |      Obligatorios: 2 (órdenes 1 a 2)      |      Reemplazo: 1 (órdenes 3 a 3)      |      Total del listado: 3',
        ['Número DGEHM', 'Id del Usuario', 'Nombre del Usuario', 'Dirección', 'Fecha Colocación'],
        [['CR112027201', '111', 'EMPRESA UNO', 'LA LIBERTAD, SANTA TECLA, COLONIA X', ''], ['CR112027202', '222', 'EMPRESA DOS', 'SAN SALVADOR, CENTRO', ''], ['CR112027203', '333', 'EMPRESA TRES', 'LA PAZ, ZACATECOLUCA', '']]),
      listado2027('CPTP_2027-01_Enero_DELSUR_Flicker.xlsx', 'Datos de puntos seleccionados · Flicker · Año de control 2027',
        'Distribuidora: DELSUR      |      Período: Enero 2027      |      Campaña: Flicker      |      Puntos a medir: 2', ENC_PERT,
        [['DF112027011O00', 'Flicker', 'Usuario', '701', 'USUARIO A', 'LA LIBERTAD, X', ''], ['DF112027021O00', 'Flicker', 'Usuario', '702', 'USUARIO B', 'LA LIBERTAD, Y', '']]),
      listado2027('CPTP_2027-01_Enero_DELSUR_Armonicos.xlsx', 'Datos de puntos seleccionados · Armónicos · Año de control 2027',
        'Distribuidora: DELSUR      |      Período: Enero 2027      |      Campaña: Armónicos      |      Puntos a medir: 1', ENC_PERT,
        [['DA112027011O00', 'Armónicos', 'Usuario', '703', 'USUARIO C', 'LA LIBERTAD, Z', '']]),
    ];
    const control = excel('Control de puntos enero.xlsx', [
      ['CONF', 'Punto de Control', 'NC', 'Tipo de punto de control', 'Nivel de Tensión', 'Tipo de Instalacion', 'URBANIDAD', 'CENTROMTBT', 'AL', 'TENSION'],
      [1, 'DF112027011O00', 701, 'B', 'MT', 'TRIFÁSICO', 'U', 'DS1', 'AL013', 23000],
      [2, 'DF112027021O00', 702, 'B', 'BT', 'MONOFÁSICO', 'U', 'CT2', 'AL014', 23000],
      [3, 'DA112027011O00', 703, 'B', 'BT', 'BIFÁSICO', 'R', 'CT3', 'AL015', 13200],
    ], 'LISTADO');
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('campanas'); abrirImportListados(); });
    // Sin el control de puntos no se sabe el área de las DA/DF (son de usuarios distintos a los CR)
    await page.locator('.modal input[type=file]').setInputFiles(archivos);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('Media tensión (CR) · 3 casos · 2 obligatorios · 1 de reemplazo');
    await expect(modal).toContainText('Flicker (DF) · 2 casos · 2 a medir');
    await expect(modal).toContainText('Armónicos (DA) · 1 caso · 1 a medir');
    await expect(modal.locator('.avisos-lista')).toContainText('Falta el control de puntos: 2 DF y 1 DA no se van a guardar');
    await expect(modal.locator('.avisos-lista')).toContainText('Sin área: DF112027011O00, DF112027021O00, DA112027011O00');
    // Con el control de puntos (agregado después: se suma a los listados), cada una va a MT o BT según su nivel de tensión
    await page.locator('.modal input[type=file]').setInputFiles([control]);
    await expect(modal.locator('.fila-titulo', { hasText: '.xlsx' })).toHaveCount(4);
    await expect(modal).toContainText('Control de puntos · 3 puntos');
    await expect(modal.locator('.fila', { hasText: 'Enero 2027 · CPT MT' })).toContainText('3 CR · 1 DF');
    await expect(modal.locator('.fila', { hasText: 'Enero 2027 · CPT BT' })).toContainText('1 DA · 1 DF');
    await expect(modal.locator('.avisos-lista')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar campañas' }).click();
    const escrituras = await app.escrituras();
    const mt = escrituras.find(([, ruta]) => ruta === 'campanas/2027-01_CPT-MT')[2];
    expect(mt).toMatchObject({ obligatorios: 2, reemplazo: 1, 'aSubir/DF': 2, 'aSubir/DA': 1, 'casos/CR112027201/direccionEnte': 'LA LIBERTAD, SANTA TECLA, COLONIA X', 'casos/DF112027011O00/tipo': 'DF' });
    const bt = escrituras.find(([, ruta]) => ruta === 'campanas/2027-01_CPT-BT')[2];
    expect(bt).toMatchObject({ 'aSubir/DF': 2, 'aSubir/DA': 1, 'casos/DA112027011O00/nc': '703', 'casos/DF112027021O00/tipo': 'DF' });
    // Cada DA/DF se llena con sus propios datos del control de puntos (no son usuarios de los CR)
    expect(mt).toMatchObject({ 'casos/DF112027011O00/ct': 'DS1', 'casos/DF112027011O00/alimentador': 'AL013-23000', 'casos/DF112027011O00/tipoInstalacion': 'TRIFÁSICO', 'casos/DF112027011O00/urbanidad': 'U' });
    expect(bt).toMatchObject({ 'casos/DA112027011O00/ct': 'CT3', 'casos/DA112027011O00/alimentador': 'AL015-13200', 'casos/DA112027011O00/tipoInstalacion': 'BIFÁSICO', 'casos/DF112027021O00/ct': 'CT2' });
    expect(mt['casos/DF112027011O00/crRelacionado']).toBeUndefined();
    expect(mt['casos/CR112027201/ct']).toBeUndefined(); // los CR no están en este control de puntos
    expect(bt.obligatorios).toBeUndefined(); // BT no vino en estos listados: se usan los 105 de siempre
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/resultados.js');
      const campanas = { a: { anio: 2027, mes: 1, area: 'CPT MT', obligatorios: 35, aSubir: { DA: 8, DF: 8 } }, b: { anio: 2027, mes: 1, area: 'CPT BT' } };
      return [m.obligatoriosDe(campanas.a), m.obligatoriosDe(campanas.b), m.aSubirDe(campanas, { anio: 2027, mes: 1 }, 'DF'), m.aSubirDe(campanas, { anio: 2026, mes: 10 }, 'DF')];
    });
    expect(r).toEqual([35, 105, 8, 9]);
  });

  test('volver a importar no cambia el código corregido', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.DA1O2026011O00.codigo = 'DA1O2026013O00';
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('campanas'); abrirImportListados(); });
    await page.locator('.modal input[type=file]').setInputFiles(LISTADOS);
    await expect(page.locator('.modal')).toContainText('Ya existe');
    await page.getByRole('button', { name: 'Guardar campañas' }).click();
    const mt = (await app.escrituras()).find(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')[2];
    expect(mt['casos/DA1O2026011O00/codigo']).toBeUndefined();
    expect(mt['casos/CR1O2026203/codigo']).toBe('CR1O2026203'); // caso nuevo
  });

  test('completar con el control de puntos y la base de coordenadas, sin pisar lo corregido a mano', async ({ page }) => {
    app = await abrirApp(page, { excel: true, datos: conCampana() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    const fila = page.locator('.camp-t tr', { hasText: 'CR1O2026201' });
    await expect(fila).toContainText('Faltan las coordenadas');
    await expect(page.locator('.res-cont button', { hasText: 'Faltan datos' })).toHaveText('3 Faltan datos');

    const control = excel('Puntos_Control_TOTAL.xlsx', [
      ['CONF', 'Punto de Control', 'NC', 'Tipo de punto de control', 'Nivel de Tensión', 'Fecha de Colocación', 'Fecha de Retiro', 'Tipo de Instalacion', 'Tipo de Medicion', 'comprobacion bdth', 'TARIFA', 'URBANIDAD', 'CENTROMTBT', 'POTENCIA INSTALADA', 'AL', 'NOMBRE', 'DIRECCION', 'ENERGIA', 'TENSION', 'MEDIDOR', 'FASES', 'PERIODO', 'X', 'PERIODO', 'NC'],
      [111, 'CR1O2026201', 111, 'B', 'MT', '', '', 'TRIFÁSICO', 'MEDICIONES', '', 212, 'U', 'DS108258', 37.5, 'AL091', 'USUARIO 111', 'COLONIA X, CALLE 1, 12, 0, SANTA TECLA, LA LIBERTAD', 231, 23000, 1453689, 'ABC', '', '', '', 555],
      [222, 'CR1O2026202', 222, 'B', 'MT', '', '', 'MONOFÁSICO', 'MEDICIONES', '', 212, 'R', 'CT999', 10, 'AL013', 'USUARIO 222', 'DIR 222', 1, 13200, 777, 'A'],
      ['Usuario', 'Punto', 111, 'basura', '', '', '', 'BASURA', '', '', '', '#N/A', '#N/A'],
    ], 'LISTADO');
    await (await enArchivos(page, 'Control de puntos')).locator('input').setInputFiles(control);
    await expect.poll(async () => (await app.escrituras()).length).toBe(1);
    const [op, ruta, datos] = (await app.escrituras())[0];
    expect([op, ruta]).toEqual(['update', 'campanas/2026-10_CPT-MT']);
    expect(datos).toMatchObject({ 'casos/CR1O2026201/ct': 'DS108258', 'casos/CR1O2026201/medidor': '1453689', 'casos/CR1O2026201/alimentador': 'AL091-23000',
      'casos/CR1O2026201/urbanidad': 'U', 'casos/CR1O2026201/tipoInstalacion': 'TRIFÁSICO', 'casos/DA1O2026011O00/alimentador': 'AL013-13200' });
    expect(datos['casos/CR1O2026202/ct']).toBeUndefined(); // se corrigió a mano

    // Mismo formato que la base del equipo: IDCLIENTE, COORDX (latitud), COORDY (longitud)
    const coordenadas = excel('coor.xlsx', [['IDCLIENTE', 'COORDX', 'COORDY'], [111, 13.7001, -89.21], [222, 506769.6, 264759.8], [444, 13.5, -89.0]]);
    await (await enArchivos(page, 'De un archivo')).locator('input').setInputFiles(coordenadas);
    await expect.poll(async () => (await app.escrituras()).length).toBe(2);
    expect((await app.escrituras())[1][2]).toEqual({ 'casos/CR1O2026201/lat': 13.7001, 'casos/CR1O2026201/lng': -89.21 });
    await expect(fila).not.toContainText('Faltan las coordenadas');
  });

  test('el control de puntos se busca por código: si el ente cambió el NC, completa y avisa', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026220 = caso('CR1O2026220', '500447201');
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    const control = excel('Puntos_Control_TOTAL.xlsx', [
      ['CONF', 'Punto de Control', 'NC', 'Tipo de punto de control', 'Nivel de Tensión', 'Fecha de Colocación', 'Fecha de Retiro', 'Tipo de Instalacion', 'Tipo de Medicion', 'comprobacion bdth', 'TARIFA', 'URBANIDAD', 'CENTROMTBT', 'POTENCIA INSTALADA', 'AL', 'NOMBRE', 'DIRECCION', 'ENERGIA', 'TENSION', 'MEDIDOR', 'FASES'],
      [903857600, 'CR1O2026220', 903857600, 'B', 'MT', '', '', 'MONOFÁSICO', 'MEDICIONES', '', 212, 'R', 'CT3708', 50, 'AL181', 'ISRAEL CALDERON', 'CASERIO BARRIO NUEVO', 137, 13200, 1311583, 'C'],
      ['', '', '', ''], ['', 'Usuarios con cambios o de baja'], ['', 'Punto de Control', 'IDCLIENTE', 'nombre', 'PERIODO', 'DIRECCION', 'IDCENTRO'],
      ['', 'CR1O2026220', 500447201, 'ISRAEL CRUZ CALDERON', 45901, 'CASERIO BARRIO NUEVO', 'CT3708'], ['', '', 903857600, 'ISRAEL CALDERON', 46235, 'CASERIO BARRIO NUEVO', 'CT3708'],
    ], 'LISTADO');
    await (await enArchivos(page, 'Control de puntos')).locator('input').setInputFiles(control);
    await expect.poll(async () => (await app.escrituras()).length).toBe(1);
    const escrito = (await app.escrituras())[0][2];
    expect(escrito).toMatchObject({ 'casos/CR1O2026220/ct': 'CT3708', 'casos/CR1O2026220/alimentador': 'AL181-13200', 'casos/CR1O2026220/ncControl': '903857600' });
    expect(escrito['casos/CR1O2026220/tipoInstalacion']).toBe('MONOFÁSICO'); // la tabla de cambios del final no se lee
    expect(escrito['casos/CR1O2026220/nc']).toBeUndefined(); // el NC del ente no se cambia
    await expect(page.locator('.toast')).toContainText('1 con otro NC en el control de puntos');
    await expect(page.locator('.camp-t tr', { hasText: 'CR1O2026220' })).toContainText('En el control de puntos: 903857600');

    // Sin coordenadas para el NC del ente, se usan las del NC del control de puntos
    const coordenadas = excel('coor.xlsx', [['IDCLIENTE', 'COORDX', 'COORDY'], [903857600, 13.974043, -89.340876]]);
    await (await enArchivos(page, 'De un archivo')).locator('input').setInputFiles(coordenadas);
    await expect.poll(async () => (await app.escrituras()).length).toBe(2);
    expect((await app.escrituras())[1][2]).toMatchObject({ 'casos/CR1O2026220/lat': 13.974043, 'casos/CR1O2026220/lng': -89.340876 });
  });

  test('corregir el tipo de sistema de un DA cambia su código y queda marcado como manual', async ({ page }) => {
    app = await abrirApp(page, { datos: conCampana() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    await page.locator('.camp-t tr', { hasText: 'DA1O2026011O00' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Trifásico' }).click();
    await expect(page.locator('.modal-titulo')).toHaveText('DA1O2026013O00');
    await page.locator('#caso-ct').fill('CT555');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    const [, ruta, datos] = (await app.escrituras()).at(-1);
    expect(ruta).toBe('campanas/2026-10_CPT-MT/casos/DA1O2026011O00');
    expect(datos).toMatchObject({ codigo: 'DA1O2026013O00', ct: 'CT555', 'manual/codigo': true, 'manual/ct': true, editadoPor: 'David García' });
    await expect(page.locator('.camp-t tr', { hasText: 'DA1O2026013O00' })).toContainText('Ente: DA1O2026011O00');
  });

  test('filtros de la tabla y exportar el listado con las columnas del equipo', async ({ page }) => {
    app = await abrirApp(page, { excel: true, datos: conCampana() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    await app.ejecutar(() => setCasosTipo('DA'));
    await expect(page.locator('.camp-t tbody tr')).toHaveCount(1);
    await app.ejecutar(() => { setCasosTipo('todos'); setCasosBusqueda('usuario 111'); });
    await expect(page.locator('.camp-t tbody tr')).toHaveCount(1);
    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Listado de casos')).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Listado_Octubre_2026_CPT_MT.xlsx');
    const wb = XLSX.readFile(await archivo.path());
    const filas = XLSX.utils.sheet_to_json(wb.Sheets.Listado, { header: 1 });
    expect(filas[0]).toEqual(['NC', 'CÓDIGO SIGET', 'NOMBRE', 'DIRECCIÓN', 'CORTE', 'MEDIDOR', 'LATITUD', 'LONGITUD', 'UBICACIÓN', 'ALIMENTADOR', 'URBANIDAD']);
    expect(filas.map(f => f[1])).toEqual(['CÓDIGO SIGET', 'CR1O2026201', 'CR1O2026202', 'DA1O2026011O00']);
    expect(filas[2].slice(0, 5)).toEqual([222, 'CR1O2026202', 'USUARIO 222', 'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD', 'CT1']);
  });

  test('mapa para My Maps: un punto por caso con coordenadas y los datos del listado', async ({ page }) => {
    const datos = conCampana();
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { lat: 13.67, lng: -89.28, medidor: 'M-1' });
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.DA1O2026011O00, { lat: 13.7, lng: -89.2 });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Mapa para My Maps')).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Mapa_Octubre_2026_CPT_MT.kml');
    const kml = require('fs').readFileSync(await archivo.path(), 'utf8');
    expect(kml.match(/<Placemark>/g)).toHaveLength(2);
    expect(kml.match(/<styleUrl>#caso<\/styleUrl>/g)).toHaveLength(2); // todos del mismo color
    expect(kml).toContain('<name>CR1O2026201</name>');
    expect(kml).toContain('<coordinates>-89.28,13.67,0</coordinates>');
    expect(kml).toContain('<Data name="MEDIDOR"><value>M-1</value></Data>');
    expect(kml).toContain('<Data name="DIRECCIÓN"><value>COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD</value></Data>');
    await expect(page.locator('.toast')).toContainText('Sin coordenadas: CR1O2026202');
  });

  test('multiplicadores: listado a medir para el contratista (sin cliente de baja, acceso denegado ni conexión no posible)', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    Object.assign(casos.CR1O2026201, { medidor: 'M-1', mult: { estado: 'Realizado' } });
    Object.assign(casos.CR1O2026202, { mult: { estado: 'Pendiente de validar' } });
    Object.assign(casos.DA1O2026011O00, { mult: { estado: 'Acceso denegado' } });
    casos.CR1O2026203 = caso('CR1O2026203', '333', { mult: { estado: 'Cliente de baja' } });
    casos.CR1O2026204 = caso('CR1O2026204', '444'); // sin estado: sí va
    casos.DF1O2026012O00 = caso('DF1O2026012O00', '555', { mult: { estado: 'Conexión no posible' } });
    casos.DF1O2026022O00 = caso('DF1O2026022O00', '666', { mult: { estado: 'Revisar' } });
    datos.config = { ...datos.config, cartas: { logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Listado a medir (4)')).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Listado_usuarios_a_medir_octubre_2026_MT.xlsx');
    const ruta = await archivo.path();
    const ws = XLSX.readFile(ruta).Sheets.Listado;
    const filas = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    // El logo de "Datos de las cartas" arriba a la izquierda y el título a su lado
    expect(filas[0][2]).toBe('LISTADO DE USUARIOS A MEDIR');
    expect(filas[1][2]).toBe('Campaña SIGET de regulación de media tensión · Octubre 2026');
    const zip = XLSX.CFB.read(require('fs').readFileSync(ruta), { type: 'buffer' });
    expect(XLSX.CFB.find(zip, '/xl/media/logo1.png')).toBeTruthy();
    expect(XLSX.CFB.find(zip, '/xl/worksheets/sheet1.xml').content.toString()).toContain('<pageSetup paperSize="1" orientation="landscape" fitToWidth="1" fitToHeight="0"/>');
    expect(filas[3].filter(Boolean)).toEqual(['Periodo', 'Octubre 2026', 'Puntos a medir', '4 (3 CR · 1 DF)']);
    expect(filas[6]).toEqual(['#', 'CÓDIGO SIGET', 'TIPO', 'NC', 'NOMBRE', 'DIRECCIÓN', 'CORTE', 'MEDIDOR', 'RUTA']);
    expect(filas.slice(7, 11).map(f => f.slice(0, 4))).toEqual([[1, 'CR1O2026201', 'CR', 111], [2, 'CR1O2026202', 'CR', 222], [3, 'CR1O2026204', 'CR', 444], [4, 'DF1O2026022O00', 'DF', 666]]);
    expect(filas[7].slice(6, 8)).toEqual(['', 'M-1']);
    expect(filas[8][6]).toBe('CT1');
    expect(filas[11][0]).toBe('TOTAL: 4 puntos a medir · 3 CR · 1 DF');
    expect(filas[13][0]).toBe('No se miden (3): CR1O2026203 (cliente de baja), DA1O2026011O00 (acceso denegado), DF1O2026012O00 (conexión no posible).');
    await expect(page.locator('.toast')).toContainText('Listado a medir: 4 puntos · 3 no se miden');
  });

  test('fechas: Excel de la programación con todos los casos a medir ordenados por código, su equipo y las fechas de instalación y retiro', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = conCampana();
    const g = datos.campanas['2026-10_CPT-MT'];
    const casos = g.casos;
    Object.assign(casos.CR1O2026201, { lat: 13.67, lng: -89.28, mult: { estado: 'Realizado', configuracion: 'Delta' }, programa: { fecha: '2', equipo: 'EQ-7' } });
    Object.assign(casos.CR1O2026202, { mult: { estado: 'Realizado' }, programa: { fecha: '1' } });
    Object.assign(casos.DA1O2026011O00, { mult: { estado: 'Acceso denegado' } }); // no se mide: no va
    casos.CR1O2026204 = caso('CR1O2026204', '444', { mult: { estado: 'Validado con usuario' } }); // se mide, sin fecha
    g.fechas = { 1: { instalacion: '2026-10-05', retiro: '2026-10-12' }, 2: { instalacion: '2026-10-06', retiro: '2026-10-13' } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('fechas'); });
    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Excel de la programación')).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Programacion_instalaciones_octubre_2026_MT.xlsx');    const filas = XLSX.utils.sheet_to_json(XLSX.readFile(await archivo.path()).Sheets.Programacion, { header: 1, defval: '' });
    expect(filas[0][0]).toBe('PROGRAMACIÓN DE INSTALACIONES');
    expect(filas[3].filter(Boolean)).toEqual(['Periodo', 'Octubre 2026', 'Casos a medir', '3 · 1 con equipo']);
    expect(filas[5].filter(Boolean)).toEqual(['Fechas', 'Fecha 1: 1 (05/10 al 12/10) · Fecha 2: 1 (06/10 al 13/10) · Sin fecha: 1']);
    expect(filas[7]).toEqual(['#', 'FECHA', 'CÓDIGO SIGET', 'TIPO', 'NC', 'NOMBRE', 'DIRECCIÓN', 'TIPO DE INSTALACIÓN', 'MULTIPLICADOR ECAMEC', 'TI', 'TESTBLOCK', 'EQUIPO', 'INSTALACIÓN', 'RETIRO', 'COORDENADAS']);
    const col = n => filas[7].indexOf(n);
    expect(filas.slice(8, 11).map(f => [f[1], f[2], f[col('EQUIPO')], f[col('INSTALACIÓN')], f[col('RETIRO')]])).toEqual([
      ['Fecha 2', 'CR1O2026201', 'EQ-7', '06/10/2026', '13/10/2026'], // por código, aunque su Fecha sea la 2
      ['Fecha 1', 'CR1O2026202', 'Sin asignar', '05/10/2026', '12/10/2026'],
      ['Sin fecha', 'CR1O2026204', 'Sin asignar', '', '']]);
    expect(filas[8][col('TIPO DE INSTALACIÓN')]).toBe('Delta');
    expect(filas[8][col('COORDENADAS')]).toBe('13.67, -89.28');
    expect(filas[11][0]).toBe('TOTAL: 3 casos a medir · 1 con equipo · 2 sin asignar');
    await expect(page.locator('.toast')).toContainText('Programación: 3 casos · 2 sin equipo');
  });

  test('multiplicadores: listado y mapa de los puntos por validar (pendientes y acceso denegado)', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    Object.assign(casos.CR1O2026201, { lat: 13.67, lng: -89.28, mult: { estado: 'Realizado' } });
    Object.assign(casos.CR1O2026202, { lat: 13.68, lng: -89.27, mult: { estado: 'Pendiente de validar', tap: 'Tapón', notas: 'Llamar antes' } });
    Object.assign(casos.DA1O2026011O00, { mult: { estado: 'Acceso denegado' } });
    casos.CR1O2026205 = { ...casos.CR1O2026202, codigo: 'CR1O2026205', codigoEnte: 'CR1O2026205', nc: '555', lat: 13.69, mult: { estado: 'Pendiente de validar', tap: 'Interno' } };
    casos.CR1O2026203 = { ...casos.CR1O2026202, codigo: 'CR1O2026203', codigoEnte: 'CR1O2026203', nc: '333', mult: {} }; // sin estado: no va
    casos.CR1O2026204 = { ...casos.CR1O2026202, codigo: 'CR1O2026204', codigoEnte: 'CR1O2026204', nc: '444', mult: { estado: 'Revisar' } }; // tampoco
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    // Por validar: el pendiente y el de acceso denegado (no el realizado, el sin estado ni el de revisar)
    let descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Listado por validar (3)')).click();
    let archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Por_validar_Octubre_2026_CPT_MT.xlsx');
    const filas = XLSX.utils.sheet_to_json(XLSX.readFile(await archivo.path()).Sheets['Por validar'], { header: 1 });
    // Con el motivo: TAP con tapón, TAP interno o acceso denegado
    expect(filas[0].slice(-3)).toEqual(['ESTADO', 'MOTIVO', 'NOTAS']);
    expect(filas.slice(1).map(f => [f[1], f[11], f[12], f[13]])).toEqual([['CR1O2026202', 'Pendiente de validar', 'Pendiente de validar: TAP con tapón', 'Llamar antes'],
      ['CR1O2026205', 'Pendiente de validar', 'Pendiente de validar: TAP interno', ''], ['DA1O2026011O00', 'Acceso denegado', 'Acceso denegado', '']]);
    descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Mapa por validar')).click();
    archivo = await descarga;
    const kml = require('fs').readFileSync(await archivo.path(), 'utf8');
    // La gota dice por qué está ahí (nombre y descripción) y tiene el color del motivo
    expect(kml.match(/<Placemark>/g)).toHaveLength(2);
    expect(kml).toContain('<name>CR1O2026202 · Pendiente de validar: TAP con tapón</name><description>Pendiente de validar: TAP con tapón — Llamar antes</description><styleUrl>#motivo1</styleUrl>');
    expect(kml).toContain('<name>CR1O2026205 · Pendiente de validar: TAP interno</name><description>Pendiente de validar: TAP interno</description><styleUrl>#motivo2</styleUrl>');
    expect(kml).toContain('<Style id="motivo1"><IconStyle><color>ff0b9ef5</color>');
    expect(kml).toContain('<Data name="ESTADO"><value>Pendiente de validar</value></Data>');
    await expect(page.locator('.toast')).toContainText('Sin coordenadas: DA1O2026011O00');
  });

  test('cartas: piden los datos del firmante la primera vez y se generan con el texto del equipo', async ({ page }) => {
    app = await abrirApp(page, { datos: conCampana() });
    await cerrarAlerta(page);
    const docs = await capturarDocsPrecampana(page);
    await app.ejecutar(() => abrirCampanaTrabajo('2026-10_CPT-MT'));
    await expect(page.locator('.bloque', { hasText: 'Pasos de la precampaña' })).toContainText('0 de 8');
    await page.getByRole('button', { name: 'Generar cartas' }).click();
    await expect(page.locator('.modal-titulo')).toHaveText('Datos de las cartas');
    await page.locator('#cfg-firmante').fill('Persona Firmante');
    await page.locator('#cfg-cargo').fill('Coordinadora');
    await page.locator('#cfg-contratista').fill('CONTRATISTA S.A. DE C.V.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'config/cartas', expect.objectContaining({ firmante: 'Persona Firmante', cargo: 'Coordinadora', distribuidora: 'DELSUR', ciudad: 'La Libertad', acuerdo: 'N°38-E-2015' })]);

    await page.getByRole('button', { name: 'Generar cartas' }).click();
    await expect(page.locator('.modal input[type=text], .modal input:not([type])').first()).toHaveValue('la primera semana del mes de octubre del 2026');
    await page.locator('.caso-check', { hasText: 'DA1O2026011O00' }).locator('input').uncheck();
    await page.getByRole('button', { name: 'Generar 2 cartas' }).click();
    await expect.poll(async () => (await docs()).length).toBe(1);
    const html = (await docs())[0];
    expect(html.match(/class="pagina"/g)).toHaveLength(2);
    for (const t of ['Extendida en La Libertad, 23 de septiembre de 2026', 'Código DGEHM', 'CR1O2026201', 'USUARIO 111', 'acuerdo N°38-E-2015',
      'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD', 'la primera semana del mes de octubre del 2026', 'CONTRATISTA S.A. DE C.V.', 'Persona Firmante']) expect(html).toContain(t);
    expect(html).not.toContain('DA1O2026011O00');
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/precampana/cartas', { fecha: '2026-09-23', por: 'David García', total: 2 }]);
    await expect(page.locator('.paso', { hasText: 'Cartas generadas' })).toContainText('23/09/2026 · David García · 2 casos');
  });

  test('hojas de inspección y pasos manuales de la precampaña', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201 = caso('CR1O2026201', '111', { ct: 'DS108258', alimentador: 'AL091-23000', medidor: '1453689', lat: 13.7, lng: -89.2 });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    const docs = await capturarDocsPrecampana(page);
    await app.ejecutar(() => abrirCampanaTrabajo('2026-10_CPT-MT'));
    await page.getByRole('button', { name: 'Generar hojas' }).click();
    await page.getByRole('button', { name: 'Generar 3 hojas' }).click();
    await expect.poll(async () => (await docs()).length).toBe(1);
    const html = (await docs())[0];
    expect(html.match(/class="pagina"/g)).toHaveLength(3);
    for (const t of ['Hoja de inspección', 'DS108258', 'AL091-23000', '1453689', '13.7, -89.2', 'Medición auxiliar', 'Multiplicador ECAMEC', 'Parámetro 17:', 'Carta entregada a:']) expect(html).toContain(t);

    await page.locator('.paso', { hasText: 'Firma de las cartas' }).getByRole('button', { name: 'Marcar' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/precampana/firma', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(page.locator('.bloque', { hasText: 'Pasos de la precampaña' })).toContainText('2 de 8');
    await page.locator('.paso', { hasText: 'Firma de las cartas' }).getByRole('button', { name: 'Deshacer' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['remove', 'campanas/2026-10_CPT-MT/precampana/firma']);
  });

  test('multiplicadores: estado, cálculo con las fórmulas del Excel y resumen', async ({ page }) => {
    app = await abrirApp(page, { excel: true, datos: conCampana() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    await expect(page.locator('.camp-nota')).toHaveText('0 de 38 CR obligatorios listos para medir');
    await page.locator('.camp-t tr', { hasText: 'CR1O2026201' }).click();
    const modal = page.locator('.modal');
    await modal.locator('select').nth(0).selectOption('Realizado');
    await modal.locator('select').nth(1).selectOption('Estrella');
    await modal.locator('select').nth(2).selectOption('3');
    await page.locator('#mult-tensionTap').fill('13200');
    await page.locator('#mult-tensionBT').fill('240');
    await page.locator('#mult-xMedidor').fill('80');
    await page.locator('#mult-vab').fill('241');
    await expect(page.locator('#mult-calculo')).toContainText('13200/240');
    await expect(page.locator('#mult-calculo')).toContainText('55');
    await expect(page.locator('#mult-calculo')).toContainText('400/5');
    await expect(page.locator('#mult-calculo')).toContainText('ab: 13255');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/mult',
      { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80, vab: 241, editadoPor: 'David García', fecha: '2026-09-23' }]);
    await expect(page.locator('.camp-cont button', { hasText: 'Listos para medir' })).toHaveText('1 Listos para medir');
    await expect(page.locator('.camp-nota')).toContainText('1 de 38 CR obligatorios');

    // Medición primaria: TI = (X/120)·5/5
    await page.locator('.camp-t tr', { hasText: 'CR1O2026202' }).click();
    await modal.locator('select').nth(2).selectOption('MP');
    await page.locator('#mult-xMedidor').fill('240');
    await expect(page.locator('#mult-calculo')).toContainText('10/5');
    await page.locator('#mult-xMedidor').fill('1');
    await modal.locator('select').nth(2).selectOption('2');
    await expect(page.locator('#mult-calculo')).toContainText('1/1');
    await app.ejecutar(() => cerrarMultiplicador());

    // Solo los DF pueden quedar como "Conexión no posible"
    await page.locator('.camp-t tr', { hasText: 'DA1O2026011O00' }).click();
    await expect(modal.locator('select').nth(0).locator('option', { hasText: 'Conexión no posible' })).toHaveCount(0);
    await app.ejecutar(() => cerrarMultiplicador());

    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Excel de multiplicadores')).click();
    const wb = XLSX.readFile(await (await descarga).path());
    const filas = XLSX.utils.sheet_to_json(wb.Sheets.Multiplicadores, { header: 1 });
    expect(filas[0].slice(0, 13)).toEqual(['ESTADO', 'Código SIGET', 'NC', 'Alimentador', 'Configuración', 'Posición de TAP', 'Nivel de tensión según TAP (KV)', 'Nivel de Baja Tensión (V)', 'Multiplicador ECAMEC', 'Multiplicador DRANETZ', 'X medidor', 'TI', 'Testblock']);
    expect(filas[1].slice(0, 12)).toEqual(['Realizado', 'CR1O2026201', 111, '', 'Estrella', '3', 13200, 240, '13200/240', 55, 80, '400/5']);
  });

  test('multiplicadores: autorrelleno de tensiones según la red, el TAP y la configuración, y estado automático', async ({ page }) => {
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    casos.CR1O2026201.alimentador = 'AL013-23000'; casos.CR1O2026202.alimentador = 'AL020-13200'; casos.DA1O2026011O00.alimentador = 'AL030-4160';
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    const abrir = async cod => { await page.locator('.camp-t tr', { hasText: cod }).click(); };
    const v = id => page.locator('#mult-' + id);
    // Red de 23000, delta: TAP 3 → 22900 y 240 en baja; TAP 4 → 22290; estrella → 208
    await abrir('CR1O2026201');
    await expect(page.locator('.mult-red')).toContainText('Red de 23000 V');
    await v('configuracion').selectOption('Delta');
    await expect(v('tensionBT')).toHaveValue('240');
    await v('tap').selectOption('3');
    await expect(v('tensionTap')).toHaveValue('22900');
    await v('tap').selectOption('4');
    await expect(v('tensionTap')).toHaveValue('22290');
    await v('configuracion').selectOption('Estrella');
    await expect(v('tensionBT')).toHaveValue('208');
    await expect(v('estado')).toHaveValue(''); // falta el X del medidor
    // Con todos los datos queda Realizado (sin testblock); editable si la placa no es nominal
    await v('xMedidor').fill('1');
    await expect(v('estado')).toHaveValue('Realizado');
    await expect(page.locator('#mult-estado-auto')).toBeVisible();
    await v('tensionTap').fill('22500');
    await v('tap').selectOption('5'); // lo escrito a mano no se pisa
    await expect(v('tensionTap')).toHaveValue('22500');
    // Tapón: Pendiente de validar; al volver a un TAP con datos, Realizado otra vez
    await v('tap').selectOption('Tapón');
    await expect(v('estado')).toHaveValue('Pendiente de validar');
    await v('tap').selectOption('3');
    await expect(v('estado')).toHaveValue('Realizado');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/mult',
      { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 22500, tensionBT: 208, xMedidor: 1, auto: ['tensionBT', 'estado'], editadoPor: 'David García', fecha: '2026-09-23' }]);

    // Red de 13200: monofásico TAP 3 → 7620; trifásico usa las monofásicas de 23000; MP → 13200/208 y TI entre 63.5
    await abrir('CR1O2026202');
    await v('configuracion').selectOption('Monofásico'); await v('tap').selectOption('3');
    await expect(v('tensionTap')).toHaveValue('7620'); await expect(v('tensionBT')).toHaveValue('240');
    await v('configuracion').selectOption('Delta');
    await expect(v('tensionTap')).toHaveValue('13200');
    await v('configuracion').selectOption('Estrella 2 hilos');
    await expect(v('tensionTap')).toHaveValue('7620'); await expect(v('tensionBT')).toHaveValue('120');
    await v('tap').selectOption('MP');
    await expect(v('tensionTap')).toHaveValue('13200'); await expect(v('tensionBT')).toHaveValue('208');
    await v('xMedidor').fill('127');
    await expect(page.locator('#mult-calculo')).toContainText('10/5');
    // Un estado elegido a mano no lo cambia la app
    await v('estado').selectOption('Cliente de baja');
    await v('tap').selectOption('Interno');
    await expect(v('estado')).toHaveValue('Cliente de baja');
    await app.ejecutar(() => cerrarMultiplicador());

    // Red de 4160: bifásico (tabla monofásica) y trifásico
    await abrir('DA1O2026011O00');
    await v('configuracion').selectOption('Bifásico'); await v('tap').selectOption('1');
    await expect(v('tensionTap')).toHaveValue('2520');
    await v('configuracion').selectOption('Delta');
    await expect(v('tensionTap')).toHaveValue('4365');
    expect(errores).toEqual([]);
  });

  test('multiplicadores: al guardar el CR se rellenan sus DA y DF (estrella línea-neutro) sin pisar lo escrito a mano', async ({ page }) => {
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    casos.CR1O2026202.alimentador = 'AL013-23000';
    casos.DF1O2026012O00 = caso('DF1O2026012O00', '222', { crRelacionado: 'CR1O2026202', mult: { notas: 'poste en patio', xMedidor: 2 } });
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    const v = id => page.locator('#mult-' + id);
    // CR en estrella, TAP 3: 22900/208, X 1, testblock Sí → Realizado
    await page.locator('.camp-t tr', { hasText: 'CR1O2026202' }).click();
    await v('configuracion').selectOption('Estrella'); await v('tap').selectOption('3');
    await v('xMedidor').fill('1'); await v('testblock').selectOption('Sí');
    await expect(v('estado')).toHaveValue('Realizado');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('.toast')).toContainText('también en DA1O2026011O00, DF1O2026012O00');
    const esc = await app.escrituras();
    const upd = esc.find(e => e[0] === 'update' && e[1] === 'campanas/2026-10_CPT-MT');
    // DA vacío: todo del CR, con la estrella línea-neutro (13200/120 de la tabla monofásica)
    expect(upd[2]['casos/DA1O2026011O00/mult']).toEqual({ estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 120, xMedidor: 1, testblock: 'Sí',
      auto: ['estado', 'configuracion', 'tap', 'tensionTap', 'tensionBT', 'xMedidor', 'testblock'], editadoPor: 'David García', fecha: '2026-09-23', origen: 'cr' });
    // DF con X escrito a mano y una nota: se conservan
    expect(upd[2]['casos/DF1O2026012O00/mult']).toMatchObject({ estado: 'Realizado', configuracion: 'Estrella', tensionTap: 13200, tensionBT: 120, xMedidor: 2, notas: 'poste en patio' });
    // El DA abierto muestra de dónde salió
    await page.locator('.camp-t tr', { hasText: 'DA1O2026011O00' }).click();
    await expect(page.locator('.modal')).toContainText('Se rellena al guardar el multiplicador de su CR (CR1O2026202)');
    await expect(v('tensionTap')).toHaveValue('13200');
    await app.ejecutar(() => cerrarMultiplicador());
    // Delta: igual que el CR
    await page.locator('.camp-t tr', { hasText: 'CR1O2026202' }).click();
    await v('configuracion').selectOption('Delta');
    await expect(v('tensionTap')).toHaveValue('22900'); await expect(v('tensionBT')).toHaveValue('240');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    const ult = (await app.escrituras()).filter(e => e[0] === 'update' && e[1] === 'campanas/2026-10_CPT-MT').at(-1);
    expect(ult[2]['casos/DA1O2026011O00/mult']).toMatchObject({ configuracion: 'Delta', tensionTap: 22900, tensionBT: 240 });
    expect(errores).toEqual([]);
  });

  test('validación de TAP desde la campaña (sin Excel): los pendientes de validar y el TAP estimado vuelve al multiplicador', async ({ page }) => {
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    casos.CR1O2026201.mult = { estado: 'Realizado' };
    Object.assign(casos.CR1O2026202, { alimentador: 'AL020-13200', mult: { estado: 'Pendiente de validar', configuracion: 'Monofásico', tap: 'Tapón', xMedidor: 1, notas: 'Tapón en el trafo' } });
    casos.DA1O2026011O00.mult = { estado: 'Pendiente de validar' }; // mismo usuario que el CR202: se valida con él
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    await (await enArchivos(page, 'Validación de TAP (1)')).click();
    const creada = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'validaciones');
    expect(creada[2]).toMatchObject({ nombre: 'Validación Octubre 2026 · CPT MT', campana: '2026-10_CPT-MT', creadoPor: 'David García' });
    expect(creada[2].usuarios).toEqual([expect.objectContaining({ siget: 'CR1O2026202', nc: '222', casoId: 'CR1O2026202', configuracion: 'Monofásico', tapCampo: 'Tapón', estado: 'pendiente', alimentador: 'AL020-13200' })]);
    // Se abre en Validaciones de TAP, con el tipo de conexión del caso
    await expect(app$(page)).toContainText('Validación Octubre 2026 · CPT MT');
    await app.ejecutar(() => abrirFormVal('0'));
    expect(await page.evaluate(async () => (await import('/js/state.js')).state.valTipoUsuario)).toBe('monofasico');
    // Resultado de la validación (TAP 2 → 7810/240) y guardar: pasa al multiplicador del CR y a su DA
    await page.evaluate(async () => {
      const { state } = await import('/js/state.js');
      state.valForm = { tipoConexion: 'monofasico', resultado: { tap: 2, multiplicador: '7810/240', primarioProyectado: 7790, relacionCalc: 32.5, ok: true } };
      window.guardarValidacion();
    });
    await expect(page.locator('.toast')).toContainText('multiplicador de CR1O2026202 Validado con usuario (y DA1O2026011O00)');
    const esc = await app.escrituras();
    const cr = esc.filter(([op, ruta]) => op === 'set' && ruta === 'campanas/2026-10_CPT-MT/casos/CR1O2026202/mult').at(-1)[2];
    expect(cr).toEqual({ estado: 'Validado con usuario', configuracion: 'Monofásico', tap: '2', tensionTap: 7810, tensionBT: 240, xMedidor: 1, notas: 'Tapón en el trafo',
      validacion: { id: 'k0001', fecha: '2026-09-23', por: 'David García' } });
    const da = esc.filter(([op, ruta]) => op === 'update' && ruta === 'campanas/2026-10_CPT-MT').at(-1)[2]['casos/DA1O2026011O00/mult'];
    expect(da).toMatchObject({ estado: 'Validado con usuario', configuracion: 'Monofásico', tap: '2', tensionTap: 7810, tensionBT: 240, origen: 'cr' });
    expect(errores).toEqual([]);
  });

  test('multiplicadores: importar un Excel ya hecho con sus fechas y equipos, con vista previa', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202.mult = { estado: 'Revisar', notas: 'llamar antes' };
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); });
    const enc = ['ESTADO', 'Código SIGET', 'NC', 'Alimentador', 'Configuración ', 'Posición de TAP', 'Nivel de tensión según TAP (KV)', 'Nivel de Baja Tensión (V)',
      'Multiplicador ECAMEC', 'Multiplicador DRANETZ', 'X medidor', 'TI', 'Testblock', 'Fecha de instalación', 'Fecha de retiro', 'EQUIPO', 'ELEMENTOS', '', '', '', 'Vac',
      'Proyección primario ab', 'Proyección primario bc', 'Proyección primario ac', 'Urbanidad'];
    const archivo = excelLibro('Listado_octubre__2026.xlsx', {
      Listado: [['NC', 'CÓDIGO SIGET', 'NOMBRE'], [111, 'CR1O2026201', 'USUARIO 111']],
      Multiplicadores: [enc,
        ['Realizado', 'CR1O2026201', 111, 'AL091-23000', 'Delta', 1, 13860, 240, '13860/240', 57.75, 160, '800/5', 'Sí', '2026-10-01', '2026-10-09', '1350S2402', '', '', '', '', '', 0, 0, 0, 'U'],
        ['Validado con usuario', 'CR1O2026202', 222, 'AL013', 'Monofásico', 'Tapón', 7620, 240, '7620/240', 31.75, 1, '1/1', 'No', 46300, '', '1351S2402', '', '', '', '', '', 0, 0, 0, 'R'],
        ['Validado con usuario', 'DA1O2026013O00', 222, 'AL013', 'Delta', 'Tapón', 23900, 240, '23900/240', 99.58, 120, '600/5', 'Sí', '2026-10-01', '', 0],
        ['Acceso denegado', 'CR1O2026299', 999, '', '', '', '', '', '/', '#DIV/0!', '', '0/5'],
        ['', 'DF1O2026023O00', 333, '', '', '', '', '', '/', '#DIV/0!', '', '0/5'],
      ],
    });
    await (await enArchivos(page, /^Multiplicadores/)).locator('input').setInputFiles(archivo);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('3 casos');
    await expect(modal).toContainText('Ya tenían multiplicador y se reemplaza con el del archivo: CR1O2026202');
    await expect(modal).toContainText('DA1O2026011O00 → DA1O2026013O00');
    await expect(modal).toContainText('1 fila no coincide con ningún caso importado: CR1O2026299');
    await expect(modal).toContainText('Fecha 101/10/2026 al 09/10/2026 · 2 casos');
    await expect(modal).toContainText('Fecha 205/10/2026 · 1 caso');
    await expect(modal).toContainText('2 casos con equipo asignado');
    await page.getByRole('button', { name: 'Guardar multiplicadores' }).click();
    const [op, ruta, escrito] = (await app.escrituras()).at(-1);
    expect([op, ruta]).toEqual(['update', 'campanas/2026-10_CPT-MT']);
    expect(escrito['casos/CR1O2026201/mult']).toMatchObject({ estado: 'Realizado', configuracion: 'Delta', tap: '1', tensionTap: 13860, tensionBT: 240, xMedidor: 160, testblock: 'Sí', origen: 'excel' });
    expect(escrito['casos/CR1O2026201/mult'].vab).toBeUndefined();
    expect(escrito['casos/CR1O2026202/mult']).toMatchObject({ estado: 'Validado con usuario', tap: 'Tapón', notas: 'llamar antes' });
    expect(escrito['casos/DA1O2026011O00/mult']).toMatchObject({ configuracion: 'Delta', xMedidor: 120 });
    expect(escrito['casos/DA1O2026011O00/codigo']).toBe('DA1O2026013O00');
    // Fechas: cada día de instalación es una Fecha, con el retiro y el equipo del archivo
    expect(escrito).toMatchObject({ 'fechas/1/instalacion': '2026-10-01', 'fechas/1/retiro': '2026-10-09', 'fechas/2/instalacion': '2026-10-05',
      'casos/CR1O2026201/programa/fecha': '1', 'casos/CR1O2026201/programa/equipo': '1350S2402', 'casos/CR1O2026202/programa/fecha': '2',
      'casos/CR1O2026202/programa/equipo': '1351S2402', 'casos/DA1O2026011O00/programa/fecha': '1' });
    expect(escrito['fechas/2/retiro']).toBeUndefined();
    expect(escrito['casos/DA1O2026011O00/programa/equipo']).toBeUndefined();
    await expect(page.locator('.toast')).toContainText('Multiplicadores importados · 3 casos');
  });

  test('multiplicadores: usar el histórico del mismo usuario de una campaña anterior', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-09_CPT-MT'] = { anio: 2026, mes: 9, area: 'CPT MT', casos: { CR192026210: caso('CR192026210', '111', { mult: { estado: 'Realizado', configuracion: 'Delta', tap: '2', tensionTap: 23900, tensionBT: 480, xMedidor: 40, testblock: 'Sí' } }) } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('multiplicadores'); abrirMultiplicador('2026-10_CPT-MT', 'CR1O2026201'); });
    await expect(page.locator('.modal .aviso-azul')).toContainText('Histórico de Septiembre 2026 (CR192026210): Delta · TAP 2 · 23900/480 · X 40');
    await page.locator('.modal').getByRole('button', { name: 'Usar' }).click();
    await expect(page.locator('#mult-tensionTap')).toHaveValue('23900');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    expect((await app.escrituras()).at(-1)[2]).toMatchObject({ estado: 'Validado con histórico', configuracion: 'Delta', tap: '2', tensionTap: 23900, tensionBT: 480, xMedidor: 40, testblock: 'Sí', historico: { clave: '2026-09_CPT-MT', codigo: 'CR192026210' } });
  });

  test('fechas: asignar casos y equipos, exportar el Excel de la fecha y enviarla a Despachos', async ({ page }) => {
    const datos = conCampana();
    const mult = { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80 };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { mult, lat: 13.7, lng: -89.2 });
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202, { mult, programa: { fecha: '1', equipo: 'SN-101' } });
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('fechas'); });
    await expect(page.locator('.paso-tab', { hasText: 'Fechas' })).toContainText('1 sin fecha');
    await expect(page.locator('.fecha-tab', { hasText: 'Sin fecha' })).toHaveText('Sin fecha2 casos1 listo');
    // Pestañas: se abre la Fecha 1 (solo sus casos, con lo que se toma al programar); el caso sin fecha está en "Sin fecha"
    await expect(page.locator('.fecha-tab.activo')).toContainText('Fecha 1');
    await expect(page.locator('.fecha-tab.activo')).toContainText('Con equipos');
    await expect(page.locator('.camp-t thead')).toContainText('Tipo de instalación');
    await expect(page.locator('.camp-t tbody tr')).toHaveCount(1);
    await expect(page.locator('.camp-t tbody tr')).toContainText('Estrella');
    await expect(page.locator('.camp-t tbody tr')).toContainText('13200/240');
    await page.locator('.fecha-tab', { hasText: 'Sin fecha' }).click();
    await page.getByLabel('Fecha de CR1O2026201').selectOption('1');
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/programa', { fecha: '1' }]);
    // La Fecha 1 ahora tiene uno sin equipo y no deja enviar a Despachos
    await page.locator('.fecha-tab', { hasText: 'Fecha 1' }).click(); // en "Sin fecha" queda el que no se mide
    await expect(page.locator('.fecha-tab.activo')).toContainText('Faltan 1');
    const tarjeta = page.locator('.camp-fecha'); const mas = tarjeta.getByLabel('Más de la Fecha 1');
    await expect(tarjeta.getByRole('button', { name: 'Asignar el equipo que falta' })).toBeVisible();
    await mas.click(); await expect(tarjeta.getByRole('button', { name: 'Enviar a Despachos' })).toBeDisabled(); await mas.click();
    const copia = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const f = await import('/js/domain/fechas.js');
      const casos = Object.entries(state.campanas['2026-10_CPT-MT'].casos).map(([id, c]) => ({ id, ...c })).filter(c => c.programa?.fecha === '1');
      return f.tablaParaCopiar(casos); });
    expect(copia[0]).toEqual(['Código', 'Multiplicador ECAMEC', 'TI', 'Tipo de instalación', 'Equipo', 'Testblock']);
    expect(copia).toContainEqual(['CR1O2026202', '13200/240', '400/5', 'Estrella', 'SN-101', '']);
    // Elegir el equipo con el buscador
    await page.getByLabel('Equipo de CR1O2026201').click();
    const ventana = page.locator('.eqf-modal');
    await expect(page.locator('#eq-fecha-buscar')).toBeFocused();
    await page.locator('#eq-fecha-buscar').fill('105');
    await expect(ventana.locator('.eqf-op:visible')).toHaveCount(1);
    await page.locator('#eq-fecha-buscar').fill('zzz');
    await expect(ventana.locator('.eqf-nada')).toBeVisible();
    await page.locator('#eq-fecha-buscar').fill('sn-105');
    await page.locator('#eq-fecha-buscar').press('Enter');
    await expect(ventana).toHaveCount(0);
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/programa', { equipo: 'SN-105' }]);
    // Para el otro caso, el equipo ya asignado sale al final con su caso
    await page.getByLabel('Equipo de CR1O2026202').click();
    await expect(ventana.locator('.eqf-op').last()).toContainText('SN-105');
    await expect(ventana.locator('.eqf-op').last()).toContainText('Ya asignado a CR1O2026201 (Fecha 1)');
    await app.ejecutar(() => cerrarEquipoFecha());
    await expect(tarjeta).toContainText('Fecha 1, 2 casos');
    await expect(tarjeta).toContainText('Pon los días de instalación y de retiro');
    await tarjeta.locator('input[type=date]').nth(0).fill('2026-10-05');
    await tarjeta.locator('input[type=date]').nth(1).fill('2026-10-13');
    await expect.poll(async () => (await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/fechas/1', { retiro: '2026-10-13' }]);
    await expect(tarjeta).toContainText('Del lun 5/10 al mar 13/10');
    await expect(tarjeta.locator('.camp-avisos')).toHaveCount(0);

    await mas.click(); const descarga = page.waitForEvent('download');
    await tarjeta.getByRole('button', { name: 'Exportar Excel' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe('Fecha1_Octubre_2026_CPT_MT.xlsx');
    const filas = XLSX.utils.sheet_to_json(XLSX.readFile(await archivo.path()).Sheets.Fecha1, { header: 1, defval: '', blankrows: true });
    expect(filas[2]).toEqual(['Número SIGET', 'Equipo', 'Nombre del Usuario', 'Id del Usuario', 'Dirección', 'Multiplicador', 'Corrientes', 'Conexion', 'Fecha instalación', 'Fecha retiro', 'Latitud', 'Longitud', 'Accesorios']);
    expect(filas[3]).toEqual(['CR1O2026201', 'SN-105', 'USUARIO 111', '111', 'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD', '13200/240', '400/5', 'Estrella', '2026-10-05', '2026-10-13', 13.7, -89.2, '3 pinzas de corriente, 4 caimanes, 4 alimentadores de voltaje tipo banana']);

    // En Despachos se valida igual que el Excel: SN-101 ya está instalado
    await tarjeta.getByRole('button', { name: 'Enviar a Despachos' }).click();
    await expect(app$(page)).toContainText('CR1O2026201');
    await expect(app$(page)).toContainText('Ya está instalado');
    await app.ejecutar(() => confirmarCarga());
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
    expect(push[2]).toMatchObject({ caso: 'CR1O2026201', serie: 'SN-105', fechaInstalacion: '2026-10-05', fechaRetiro: '2026-10-13', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', lat: '13.7' });
  });

  test('fechas: al elegir un equipo pasa solo al siguiente caso de la Fecha sin equipo', async ({ page }) => {
    const datos = conCampana();
    const mult = { estado: 'Realizado', configuracion: 'Delta', tap: '3', tensionTap: 22900, tensionBT: 240, xMedidor: 20, testblock: 'Sí' };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { mult, programa: { fecha: '1' } });
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202, { mult, programa: { fecha: '1' } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('fechas'); });
    await expect(page.locator('.camp-t tbody tr').first()).toContainText('Sí'); // testblock
    await page.getByLabel('Equipo de CR1O2026201').click();
    await page.locator('#eq-fecha-buscar').fill('sn-105'); await page.locator('#eq-fecha-buscar').press('Enter');
    await expect(page.locator('.eqf-modal .modal-titulo')).toHaveText('Equipo para CR1O2026202');
    await expect(page.locator('#eq-fecha-buscar')).toBeFocused();
    await page.locator('#eq-fecha-buscar').fill('sn-106'); await page.locator('#eq-fecha-buscar').press('Enter');
    await expect(page.locator('.eqf-modal')).toHaveCount(0);
    await expect(page.locator('.camp-toca').getByRole('button', { name: 'Enviar a Despachos' })).toBeEnabled(); // ya es lo que toca: queda a la vista
  });

  test('descargas en bloque desde una Fecha: técnico para todos y fallo por equipo', async ({ page }) => {
    const datos = conCampana();
    const casos = datos.campanas['2026-10_CPT-MT'].casos;
    ['CR1O2026201', 'CR1O2026202', 'DA1O2026011O00'].forEach(k => { casos[k].programa = { fecha: '1' }; });
    datos.analizadores = { ...datos.analizadores,
      d1: { serie: 'SN-401', caso: 'CR1O2026201', lugar: 'USUARIO 111', fechaInstalacion: '2026-09-15', fechaRetiro: '2026-09-25', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', fechaRegistro: '2026-09-15' },
      d2: { serie: 'SN-402', caso: 'CR1O2026202', lugar: 'USUARIO 222', fechaInstalacion: '2026-09-15', fechaRetiro: '2026-09-22', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-22', descargaPendiente: true, fechaRegistro: '2026-09-15' },
      d3: { serie: 'SN-403', caso: 'DA1O2026011O00', lugar: 'USUARIO 222', fechaInstalacion: '2026-10-05', fechaRetiro: '2026-10-13', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', fechaRegistro: '2026-09-20' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('fechas'); });
    // La programada a futuro (SN-403) no se puede descargar todavía
    await page.locator('.camp-toca').getByRole('button', { name: 'Registrar descargas (2)' }).click();
    const modal = page.locator('.desc-bloque');
    await expect(modal.locator('.desc-fila')).toHaveCount(2);
    await expect(modal.locator('.desc-fila', { hasText: 'SN-402' })).toContainText('Retirado 22/09/2026');
    await expect(modal.locator('.segmento button.active')).toHaveText('David'); // quien tiene la sesión
    await modal.getByLabel('Resultado de SN-402').selectOption('No midio (archivo vacio)');
    await expect(modal.locator('.desc-fila.con-fallo')).toContainText('No midió (archivo vacío)');
    // Quitar y marcar todos, y uno por uno: el botón dice cuántas se registran
    await modal.getByRole('button', { name: 'Quitar todos' }).click();
    await expect(modal.getByRole('button', { name: 'Marca al menos un equipo' })).toBeDisabled();
    await modal.getByLabel('Descargar SN-402').check();
    await expect(modal.getByRole('button', { name: 'Registrar 1 descarga', exact: true })).toBeEnabled();
    await modal.getByRole('button', { name: 'Marcar todos' }).click();
    await modal.getByPlaceholder('Notas para todos (opcional)').fill('En la oficina');
    await modal.getByRole('button', { name: 'Registrar 2 descargas' }).click();
    await expect(page.locator('.toast')).toContainText('2 descargas registradas · 1 con fallo');
    const esc = await app.escrituras();
    const d1 = esc.find(([op, ruta]) => op === 'update' && ruta === 'analizadores/d1')[2];
    const d2 = esc.find(([op, ruta]) => op === 'update' && ruta === 'analizadores/d2')[2];
    expect(d1).toMatchObject({ descargaPendiente: false, descargas: [{ tecnico: 'David García', medicionOk: true, fallasMedicion: [], enBloque: true, notas: 'En la oficina', registradoPor: 'David García' }] });
    expect(d2).toMatchObject({ descargaPendiente: false, descargas: [{ medicionOk: false, fallasMedicion: ['No midio (archivo vacio)'] }] });
    expect(esc.some(([, ruta]) => ruta === 'analizadores/d3')).toBe(false);
    // Descargar no da resultado: eso solo sale del análisis de los TXT (o anotado a mano)
    await app.ejecutar(() => setCampanaVista('resultados'));
    const fila = codigo => page.locator('.camp-t tr', { hasText: codigo });
    await expect(fila('CR1O2026201').getByRole('img', { name: 'En campo' })).toHaveCount(1); // descargado, pero sigue instalado
    await expect(fila('CR1O2026202').locator('.pil')).toHaveText('Por analizar');
    await expect(fila('CR1O2026202')).toContainText('Al descargar: No midio (archivo vacio)');
    await expect(page.locator('.camp-van')).toContainText('0 de 38 obligatorias');
  });

  test('importar la programación: cada día de instalación queda como una Fecha', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.DA1O2026011O00.manual = undefined;
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('fechas'); });
    const programacion = excel('10-Usuarios_seleccionados-octubre-2026.xlsx', [
      ['Número SIGET', 'Id del Usuario', 'Nombre del Usuario   4', 'DIRECCIÓN', 'Municipio  7', 'Fecha instalación', 'Transformador', 'Alimentador   16', 'TIPO  B/R', 'TIPO 2  BT/MT', 'EMPRESA'],
      ['CR1O2026202', 222, 'USUARIO 222', 'X', 'Y', new Date(Date.UTC(2026, 9, 2)), 'CT1', 'AL014', 'B', 'MT', 'C&S'],
      ['DA1O2026013O00', 222, 'USUARIO 222', 'X', 'Y', new Date(Date.UTC(2026, 9, 2)), 'CT1', 'AL014', 'B', 'MT', 'C&S'],
      ['CR1O2026201', 999, 'OTRO DUEÑO', 'X', 'Y', new Date(Date.UTC(2026, 9, 1)), 'CT1', 'AL014', 'B', 'MT', 'C&S'],
      ['CR1O2026999', 555, 'NO EXISTE', 'X', 'Y', new Date(Date.UTC(2026, 9, 1)), 'CT1', 'AL014', 'B', 'MT', 'C&S'],
    ], 'DATA GENERAL');
    await (await enArchivos(page, /^Programación/)).locator('input').setInputFiles(programacion);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('Fecha 1');
    await expect(modal).toContainText('01/10/2026 · 1 caso');
    await expect(modal).toContainText('02/10/2026 · 2 casos');
    await expect(modal).toContainText('DA1O2026011O00 → DA1O2026013O00');
    await expect(modal).toContainText('CR1O2026201 (999)');
    await expect(modal).toContainText('1 fila no coincide con ningún caso importado: CR1O2026999');
    await page.getByRole('button', { name: 'Guardar programación' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT', {
      'fechas/1/instalacion': '2026-10-01', 'fechas/2/instalacion': '2026-10-02',
      'casos/CR1O2026201/programa/fecha': '1', 'casos/CR1O2026202/programa/fecha': '2',
      'casos/DA1O2026011O00/programa/fecha': '2', 'casos/DA1O2026011O00/codigo': 'DA1O2026013O00',
    }]);
  });

  test('resultados: situación de cada caso, anotar el resultado y exportar el cuadro resumen', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores, r20: { serie: 'SN-300', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-09-10', fechaRetiro: '2026-09-18', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-18', descargaPendiente: false, descargas: [{ fecha: '2026-09-19', medicionOk: true }], fechaRegistro: '2026-09-10' } };
    datos.campanas['2026-10_CPT-MT'].casos.DA1O2026011O00.mult = { estado: 'Acceso denegado' };
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    const fila = codigo => page.locator('.camp-t tr', { hasText: codigo }); const van = page.locator('.camp-van');
    // Descargado pero sin analizar: marcar "medición correcta" al descargar no la da por válida
    await expect(fila('CR1O2026201').locator('.pil')).toHaveText('Por analizar');
    await expect(van).toContainText('0 de 38 obligatorias');
    await fila('CR1O2026201').click();
    await page.locator('.modal').getByRole('button', { name: 'Válida' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Dentro', exact: true }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(fila('CR1O2026201').locator('.pil')).toHaveText('Dentro');
    await expect(fila('CR1O2026202').locator('.pil')).toHaveText('Por instalar');
    // La lista va por tipo: CR primero; las DA en su pestaña de la lista
    await expect(fila('DA1O2026011O00')).toHaveCount(0);
    await page.locator('.camp-tipos').getByRole('button', { name: /^DA/ }).click();
    await expect(fila('DA1O2026011O00')).toContainText('Acceso denegado');
    await page.locator('.camp-tipos').getByRole('button', { name: /^CR/ }).click();
    await expect(van).toContainText('1 de 38 obligatorias');

    await fila('CR1O2026202').click();
    await page.locator('.modal').getByRole('button', { name: 'Válida' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Fuera (FT)' }).click();
    await page.locator('#res-febNoPer').fill('7,5');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026202/resultado', { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5, por: 'David García', fecha: '2026-09-23' }]);
    await expect(page.locator('.camp-t tbody').first()).toHaveClass('camp-fts'); // va primero, en el bloque rojo
    await expect(page.locator('.camp-fts')).toContainText('1 caso fuera de tolerancia'); await expect(page.locator('.camp-fts').locator('tr', { hasText: 'CR1O2026202' }).locator('.camp-feb')).toHaveText('7.5 %');
    await expect(fila('CR1O2026202')).toContainText('Falta avisar a DELSUR');
    await expect(page.locator('.res-cont button', { hasText: 'FT' })).toHaveText('1 FT');
    await expect(page.locator('.paso-tab', { hasText: 'Resultados' })).toContainText('1 FT');

    const descarga = page.waitForEvent('download');
    await (await enArchivos(page, 'Cuadro resumen')).click();
    const hoja = XLSX.readFile(await (await descarga).path(), { cellStyles: true, cellFormula: true }).Sheets['Cuadro resumen'];
    const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: '', blankrows: true });
    // Mismo formato que el cuadro del equipo: CR a la izquierda y DA/DF a la derecha
    expect(filas[0].slice(0, 3)).toEqual(['CASO', 'ESTADO', 'COMENTARIO']);
    expect(filas[0].slice(7, 10)).toEqual(['CASO', 'ESTADO', 'COMENTARIO']);
    expect(filas.slice(1, 3).map(f => f.slice(0, 2))).toEqual([['CR1O2026201', 'DT'], ['CR1O2026202', 'FT']]);
    expect(filas[1].slice(7, 10)).toEqual(['DA1O2026011O00', 'No instalada', 'Acceso denegado']);
    expect([hoja.B2.s.fgColor.rgb, hoja.B3.s.fgColor.rgb]).toEqual(['00B050', 'FF0000']); // DT verde, FT rojo
    // Conteos con fórmula (se recalculan si editan un estado)
    expect([hoja.E2.v, hoja.F2.v, hoja.F2.f, hoja.E4.v, hoja.F4.v]).toEqual(['DT', 1, 'COUNTIFS(B2:B3,"DT")', 'VÁLIDAS', 2]);
    // Caso hasta el que se carga: todavía faltan 36 CR válidas para llegar a 38
    expect([hoja.E11.v, hoja.G11.v, hoja.E12.v, hoja.F12.v]).toEqual(['Número de mediciones a subir', 38, 'Número de caso hasta que se cargará', 'Faltan 36']);
    expect(hoja.F12.f).toContain('MATCH(G11,K2:K3,0)');
  });

  test('hasta qué medición se sube: se cuentan los CR válidos en orden de código hasta 38', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { corteSubida } = await import('/js/domain/resultados.js');
      const fila = (codigo, tipo, medicion) => ({ caso: { codigo, tipo }, resultado: { medicion } });
      const filas = [];
      for (let i = 1; i <= 42; i++) filas.push(fila('CR' + String(i).padStart(3, '0'), 'CR', i === 5 ? 'fallida' : 'valida'));
      filas.splice(3, 0, fila('DA001', 'DA', 'valida')); // los DA no cuentan
      return [corteSubida(filas, 38), corteSubida(filas.slice(0, 10), 38)];
    });
    expect(r[0]).toEqual({ codigo: 'CR039', contados: 38, faltan: 0 }); // CR005 fallida no cuenta
    expect(r[1]).toEqual({ codigo: null, contados: 8, faltan: 30 });
  });

  test('mientras faltan CR válidas dice cuántos de los que quedan pueden fallar, y qué se sube de cada caso', async ({ page }) => {
    const datos = conCampanaBT(); const casos = datos.campanas['2026-10_CPT-BT'].casos; const g = datos.campanas['2026-10_CPT-BT']; Object.keys(casos).forEach(k => delete casos[k]); g.obligatorios = 3;
    const poner = (n, medicion) => { const codigo = `CR1O202690${n}`; casos[codigo] = { codigo, codigoEnte: codigo, tipo: 'CR', nc: String(n), nombre: `USUARIO ${n}`, ...(medicion ? { resultado: { medicion, ...(medicion === 'valida' ? { tolerancia: 'dentro' } : {}) } } : {}) }; };
    poner(1, 'valida'); poner(2, 'fallida'); poner(3); poner(4, 'revisar'); poner(5); poner(6);
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos }); await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    const meta = page.locator('.camp-nota');
    await expect(meta).toContainText('Faltan 2 CR válidas y quedan 4 por medir o analizar: pueden fallar hasta 2');
    // Conforme se anotan resultados: justo los que hacen falta, no alcanzan y completo
    const anotar = (n, medicion) => page.evaluate(async ([k, m]) => { const { state } = await import('/js/state.js'); state.campanas['2026-10_CPT-BT'].casos[k].resultado = { medicion: m }; (await import('/js/views/render.js')).render(); }, [`CR1O202690${n}`, medicion]);
    await anotar(3, 'fallida'); await anotar(4, 'fallida'); await expect(meta).toContainText('Faltan 2 CR válidas y quedan 2 por medir o analizar: no puede fallar ninguna');
    await anotar(5, 'fallida'); await expect(meta).toContainText('Faltan 2 CR válidas y queda 1 por medir o analizar: no alcanzan');
    const r = await page.evaluate(async () => {
      const { margenCR, subidaCR } = await import('/js/domain/resultados.js'); const fila = (n, medicion, situacion = '') => ({ caso: { codigo: `CR${n}`, tipo: 'CR' }, resultado: { medicion }, situacion: { clave: situacion } });
      const filas = [fila(1, 'valida'), fila(2, 'fallida'), fila(3, ''), fila(4, 'valida'), fila(5, 'valida'), fila(6, '', 'sin_medir')];
      return [subidaCR(filas, 2), subidaCR(filas, 9), margenCR(filas, 9), margenCR(filas, 2)];
    });
    expect(r[0]).toEqual({ CR1: 'sube', CR2: 'no_entra', CR3: 'pendiente', CR4: 'sube', CR5: 'no_sube', CR6: 'no_sube' });
    expect(r[1]).toEqual({ CR1: 'sube', CR2: 'no_entra', CR3: 'pendiente', CR4: 'sube', CR5: 'sube', CR6: 'no_entra' });
    expect([r[2], r[3]]).toEqual([{ faltan: 6, quedan: 1, margen: -5 }, { faltan: 0, quedan: 1, margen: 1 }]);
  });

  // Campaña de BT: sin precampaña ni multiplicadores; cartas por Fecha
  test('encabezado bajo y pasos en una tira: el abierto queda a la vista y deslizarla no se pierde al redibujar', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    app = await abrirApp(page, { datos: conCampana() }); await cerrarAlerta(page);
    await app.ejecutar(() => abrirCampanaTrabajo('2026-10_CPT-MT'));
    const tira = page.locator('.pasos-tabs'); const activo = page.locator('.paso-tab.active');
    expect((await tira.boundingBox()).y).toBeLessThan(330); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    for (const v of ['precampana', 'mediciones', 'resultados']) { await app.ejecutar(x => setCampanaVista(x), v); await expect(activo).toBeInViewport({ ratio: 1 }); }
    await tira.evaluate(x => { x.scrollLeft = 5; }); await app.ejecutar(async () => { (await import('/js/views/render.js')).render(); }); expect(await tira.evaluate(x => x.scrollLeft)).toBe(5);
    const mas = page.locator('.camp-mas'); await expect(mas.getByRole('button')).toBeHidden(); await page.getByLabel('Más de esta campaña').click(); await expect(mas).toContainText('Se entrega el');
  });

  const conCampanaBT = () => {
    const datos = conCampana();
    datos.config = { ...datos.config, cartas: { firmante: 'Persona Firmante', distribuidora: 'DELSUR', ciudad: 'La Libertad', acuerdo: 'N°38-E-2015' } };
    datos.campanas['2026-10_CPT-BT'] = { anio: 2026, mes: 10, area: 'CPT BT', fechas: { 1: { instalacion: '2026-10-05', retiro: '2026-10-13' } }, casos: {
      CR1O2026001: caso('CR1O2026001', '901', { ct: 'CT9', medidor: 'M-9', lat: 13.7, lng: -89.2, programa: { fecha: '1', equipo: 'SN-105' } }),
      CR1O2026002: caso('CR1O2026002', '902', { programa: { fecha: '2' } }),
      CR1O2026003: caso('CR1O2026003', '903'),
    } };
    return datos;
  };

  test('campaña: la cabecera de la Fecha no se descuadra a ningún ancho de compu', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: conCampanaBT() }); await cerrarAlerta(page); await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('fechas'); setFechaTab('2026-10_CPT-BT', '1'); cambiarDiasFecha('2026-10_CPT-BT', '1'); });
    for (const width of [1100, 1280, 1366, 1440, 1536, 1680, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const tops = await page.locator('.camp-campos input').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().top))); expect(tops.length).toBe(3); expect(new Set(tops).size, `a ${width}`).toBe(1); // los tres campos en un renglón
    }
  });

  test('campaña de BT: sin precampaña ni multiplicadores, fechas con transformador y medidor', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', excel: true, datos: conCampanaBT() });
    await cerrarAlerta(page);
    await app.ejecutar(() => abrirCampanaTrabajo('2026-10_CPT-BT'));
    const tabs = page.locator('.paso-tab');
    await expect(tabs).toHaveText([/Casos/, /Fechas/, /Resultados/, /Mediciones/]);
    await expect(page.locator('.paso-tab', { hasText: 'Fechas' })).toContainText('1 sin fecha');

    await app.ejecutar(() => setCampanaVista('fechas'));
    await expect(page.locator('.camp-t thead')).toContainText('CT/DS');
    await expect(page.locator('.camp-t thead')).not.toContainText('Multiplicador');
    await expect(page.locator('.fecha-tab', { hasText: 'Sin fecha' })).toHaveText('Sin fecha1 casoPor poner');
    // Se abre la primera Fecha con equipos por asignar (la 2); la 1 ya está completa
    await expect(page.locator('.fecha-tab.activo')).toContainText('Fecha 2');
    await page.locator('.fecha-tab', { hasText: 'Fecha 1' }).click();
    const tarjeta = page.locator('.camp-fecha');
    await expect(tarjeta.locator('.camp-avisos')).toHaveCount(0); // sin aviso de multiplicador

    await tarjeta.getByLabel('Más de la Fecha 1').click(); const descarga = page.waitForEvent('download');
    await tarjeta.getByRole('button', { name: 'Exportar Excel' }).click();
    const archivo = await descarga;
    const filas = XLSX.utils.sheet_to_json(XLSX.readFile(await archivo.path()).Sheets.Fecha1, { header: 1, defval: '', blankrows: true });
    expect(filas[2]).toEqual(['Número SIGET', 'Equipo', 'Nombre del Usuario', 'Id del Usuario', 'Dirección', 'Transformador', 'Medidor', 'Fecha instalación', 'Fecha retiro', 'Latitud', 'Longitud', 'Accesorios']);
    expect(filas[3].slice(0, 9)).toEqual(['CR1O2026001', 'SN-105', 'USUARIO 901', '901', 'COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD', 'CT9', 'M-9', '2026-10-05', '2026-10-13']);

    await tarjeta.getByRole('button', { name: 'Enviar a Despachos' }).click();
    await app.ejecutar(() => confirmarCarga());
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
    expect(push[2]).toMatchObject({ caso: 'CR1O2026001', serie: 'SN-105', notas: 'CT9', areaBeneficiaria: 'CPT BT' });
  });

  test('campaña de BT: las cartas se generan por Fecha con el día de instalación', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: conCampanaBT() });
    await cerrarAlerta(page);
    const docs = await capturarDocsPrecampana(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('fechas'); setFechaTab('2026-10_CPT-BT', '1'); });
    const tarjeta = page.locator('.camp-fecha'); await expect(tarjeta).toContainText('sin cartas');
    await tarjeta.getByLabel('Más de la Fecha 1').click(); await tarjeta.getByRole('button', { name: 'Cartas' }).click();
    await expect(page.locator('.modal-titulo')).toHaveText('Generar cartas · Fecha 1');
    await expect(page.locator('.caso-check')).toHaveCount(1);
    await expect(page.locator('.modal input:not([type])').first()).toHaveValue('el 5 de octubre de 2026');
    await page.getByRole('button', { name: 'Generar 1 carta' }).click();
    await expect.poll(async () => (await docs()).length).toBe(1);
    const html = (await docs())[0];
    expect(html.match(/class="pagina"/g)).toHaveLength(1);
    expect(html).toContain('realizar la visita para la instalación del mismo el 5 de octubre de 2026');
    expect(html).toContain('CR1O2026001');
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-BT/fechas/1/cartas', { fecha: '2026-09-23', por: 'Francisco Chulo', total: 1 }]);
  });

  test('DA y DF del mes: se suben las primeras 9 válidas en orden de código, MT y BT juntas', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { subidaPerturbaciones } = await import('/js/domain/resultados.js');
      const cod = i => 'DA1O2026' + String(i).padStart(2, '0') + '1O00';
      const fila = (i, area, medicion) => ({ caso: { codigo: cod(i), codigoEnte: cod(i), tipo: 'DA' }, area, resultado: { medicion }, situacion: { clave: 'descargado' } });
      // MT tiene la 1, la 2 y la 12; BT de la 3 a la 11
      const filas = [fila(12, 'CPT MT', ''), fila(1, 'CPT MT', 'valida'), fila(2, 'CPT MT', 'valida')];
      for (let i = 3; i <= 11; i++) filas.push(fila(i, 'CPT BT', i <= 9 ? 'valida' : ''));
      const todas = subidaPerturbaciones(filas);
      filas.find(f => f.caso.codigo === cod(4)).resultado.medicion = 'fallida'; // la 4 falla: entra la 10
      const falla = subidaPerturbaciones(filas);
      filas.find(f => f.caso.codigo === cod(10)).resultado.medicion = 'valida';
      const conDiez = subidaPerturbaciones(filas);
      return { todas: [todas.corte, todas.porArea, todas.estado[cod(12)]], falla: [falla.corte, falla.proyectado, falla.faltan, falla.estado[cod(4)]], conDiez: [conDiez.corte, conDiez.porArea['CPT BT'].sube] };
    });
    expect(r.todas).toEqual(['DA1O2026091O00', { 'CPT MT': { total: 3, sube: 2, pendiente: 0 }, 'CPT BT': { total: 9, sube: 7, pendiente: 0 } }, 'no_sube']);
    expect(r.falla).toEqual([null, 'DA1O2026101O00', 1, 'no_entra']);
    expect(r.conDiez).toEqual(['DA1O2026101O00', 7]);
  });

  test('resultados: BT sube 105 CR y la pestaña DA y DF muestra las de MT y BT juntas', async ({ page }) => {
    const datos = conCampanaBT();
    datos.campanas['2026-10_CPT-MT'].casos.DA1O2026011O00.resultado = { medicion: 'valida' };
    datos.campanas['2026-10_CPT-BT'].casos.DA1O2026021O00 = caso('DA1O2026021O00', '901', { crRelacionado: 'CR1O2026001', resultado: { medicion: 'fallida' }, programa: { fecha: '1', equipo: 'SN-106' } });
    datos.campanas['2026-10_CPT-BT'].casos.DA1O2026031O00 = caso('DA1O2026031O00', '902', { crRelacionado: 'CR1O2026002' });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await expect(page.locator('.camp-van')).toContainText('0 de 105 obligatorias');
    // Las DA/DF del mes de MT y BT van en su propia pestaña, no en Resultados
    await expect(page.locator('.camp-pert')).toHaveCount(0);
    await expect(page.locator('.paso-tab', { hasText: 'DA y DF' })).toContainText('1/9 DA');
    await page.locator('.paso-tab', { hasText: 'DA y DF' }).click();
    const bloque = page.locator('.camp-pert');
    await expect(bloque).toContainText('Armónicos (DA), 1 de 9 válidas');
    await expect(bloque).toContainText('BT sube 0 de 2, con 1 pendiente · MT sube 1 de 1');
    const filas = bloque.locator('tbody tr');
    await expect(filas).toHaveCount(3);
    await expect(filas.nth(0)).toContainText('DA1O2026011O00');
    await expect(filas.nth(0).locator('td').nth(1)).toHaveText('MT'); // la de la otra área, con su área
    await expect(filas.nth(0)).toContainText('Se sube');
    await expect(filas.nth(1)).toContainText('SN-106');
    await expect(filas.nth(1)).toContainText('No entra');
    await expect(filas.nth(2)).toContainText('Pendiente');
    await expect(bloque).not.toContainText('Flicker'); // no hay DF en el mes
  });

  test('seguimiento FT: plazo de 90 días desde la instalación, aviso, bitácora y cierre con remedición', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores,
      r20: { serie: 'SN-300', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-07-01', fechaRetiro: '2026-07-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-07-09', fechaRegistro: '2026-07-01' },
      r21: { serie: 'SN-301', caso: 'CR2O2026201', lugar: 'X', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-20' } };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    // Fotos del memo guardadas (se ofrecen quitar al cerrar el caso)
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.ft = { estudio: { memo: { descargado: { fecha: '2026-09-10', por: 'David García' } }, fotos: { secciones: { s1: { titulo: 'Trafo', orden: 1 } }, items: { f1: { seccion: 's1', orden: 1 }, f2: { seccion: 's1', orden: 2 } } } } };
    datos.fotosEstudio = { '2026-10_CPT-MT': { CR1O2026201: { f1: { src: 'data:image/jpeg;base64,AA' }, f2: { src: 'data:image/jpeg;base64,AA' } } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // En Inicio, primero los casos FT con su siguiente paso (01/07 + 90 = 29/09: día 84)
    const caso = page.locator('.ft-caso', { hasText: 'CR1O2026201' });
    await expect(caso).toContainText('Avisar a DELSUR por correo');
    await expect(caso).toContainText('Día 84 de 90');
    await expect(page.locator('.pendiente', { hasText: 'Avisar a DELSUR' })).toHaveCount(0); // no se repite en Pendientes
    await caso.click();
    const modal = page.locator('.cft');
    await expect(modal).toContainText('Día 84 de 90'); await expect(modal).toContainText('vence el 29/09/2026');
    await modal.getByRole('button', { name: 'Marcar aviso enviado por correo' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/aviso', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(modal).not.toContainText(/ruta de solución/i); // ya no se pide: solo si necesita presupuesto, con el memo aprobado
    await modal.getByRole('tab', { name: 'Bitácora' }).click();
    await page.locator('#ft-nota').fill('Se transfirió al AL092');
    await modal.getByRole('button', { name: 'Agregar' }).click();
    expect((await app.escrituras()).at(-1)[2].notas).toEqual([{ fecha: '2026-09-23', por: 'David García', texto: 'Se transfirió al AL092' }]);
    await expect(modal).toContainText('Se transfirió al AL092');
    // "No" no cierra; "Sí" cierra
    await modal.getByRole('tab', { name: 'Trazabilidad' }).click();
    await expect(modal.locator('[data-paso="nota-0"]')).toContainText('Se transfirió al AL092'); // la nota va en la línea
    await verPaso(modal, 'normalizado');
    await expect(modal).toContainText('Instalación encontrada: CR2O2026201');
    await modal.getByRole('button', { name: 'No', exact: true }).click();
    await expect(modal).not.toContainText('Caso cerrado');
    // Al cerrar se pregunta si se quitan las fotos del memo; la primera vez se responde que no
    await page.evaluate(() => { window.__preguntas = []; window.confirm = m => { window.__preguntas.push(m); return false; }; });
    await modal.getByRole('button', { name: 'Sí, se normalizó' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/remedicion', { normalizado: true, registradoPor: 'David García' }]);
    await expect(modal).toContainText('El voltaje se normalizó. Falta el correo de cierre');
    await expect.poll(() => page.evaluate(() => window.__preguntas.join(' '))).toContain('El caso quedó cerrado. ¿Quitar de la app las 2 fotos del memo para liberar espacio?');
    expect(await page.evaluate(() => window.__preguntas.join(' '))).toContain('Ya van en el Word del memo (descargado el 10/09/2026)');
    await app.ejecutar(() => cerrarFT());
    await expect(page.locator('.section-title', { hasText: 'Cerrados (1)' })).toBeVisible();
    // En Cerrados queda el botón para quitarlas después
    await page.evaluate(() => { window.confirm = () => true; });
    await page.getByRole('button', { name: 'Quitar 2 fotos del memo' }).click();
    await expect.poll(async () => (await app.escrituras()).filter(([op, r]) => op === 'remove' && /fotos/.test(r)).map(([, r]) => r)).toEqual(['fotosEstudio/2026-10_CPT-MT/CR1O2026201', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/estudio/fotos']);
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/estudio', { fotosQuitadas: { fecha: '2026-09-23', por: 'David García', n: 2 } }]);
    await expect(page.getByRole('button', { name: /fotos del memo/ })).toHaveCount(0);
  });

  test('caso FT, línea de vida: lo que sigue, pasos sin registrar, corregir y deshacer, datos, reportes y volver', async ({ page }) => {
    const datos = conCampana();
    const f = (fecha, por = 'David García') => ({ fecha, por });
    const inst = (caso, ini, fin) => ({ serie: 'SN-9', caso, lugar: 'X', fechaInstalacion: ini, fechaRetiro: fin, areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: fin, fechaRegistro: ini });
    datos.analizadores = { ...datos.analizadores, v1: inst('CR1O2026201', '2026-06-18', '2026-06-26'), v2: { ...inst('CR2O2026201', '2026-09-16', '2026-09-24'), retirado: false, fechaRetiroReal: null } };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { lat: 13.6, lng: -89.2, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 12.4, fecha: '2026-06-27', graficas: true, analisis: { registros: 1008, registrosValidos: 1006, registrosFT: 125, inicio: '18/06/2026 10:00:00', fin: '26/06/2026 10:00:00' } },
      ft: { aviso: f('2026-06-27'), sistema: f('2026-06-28'), resumen: f('2026-06-28'), ruta: 'Estudio y propuesta de obras', fotos: f('2026-09-15'), notas: [{ ...f('2026-07-02'), texto: 'Mediciones aledañas bien' }] } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Seguimiento FT');
    await page.locator('.ftc', { hasText: 'CR1O2026201' }).click();
    const caso = page.locator('.cft');
    // Ya se está remidiendo: lo que sigue es la remedición, no la inspección, que solo quedó sin registrar
    await expect(caso.locator('.cft-sigue')).toContainText('Remedición en campo');
    await expect(caso).toContainText('Día 97');
    await expect(caso.locator('.cft-av.rojo')).toHaveCount(1);
    await expect(caso.locator('.cft-av.rojo')).toContainText('Vencido hace 7 días');
    await expect(caso.locator('[data-paso="inspeccion"]')).toContainText('Sin registrar');
    // Cada paso en su renglón: la marca al lado del texto, también en los que faltan
    expect(await caso.locator('.cft-p').evaluateAll(l => l.filter(e => { const [c, t] = ['.cft-c', '.cft-tx'].map(s => e.querySelector(s).getBoundingClientRect()); return Math.abs(c.top - t.top) > 6 || c.right > t.left; }).map(e => e.dataset.paso))).toEqual([]);
    // Las tarjetas y el Inicio dicen lo mismo que el caso
    const mismo = async paso => {
      await expect(caso.locator('.cft-sigue h2')).toHaveText(paso);
      await page.getByTitle('Volver').click();
      await expect(page.locator('.ftc', { hasText: 'CR1O2026201' }).locator('.ftc-sigue b')).toHaveText(paso);
      await nav(page, 'Inicio');
      await expect(page.locator('.ft-caso', { hasText: 'CR1O2026201' }).locator('.ft-sig b')).toHaveText(paso);
      await page.locator('.ft-caso', { hasText: 'CR1O2026201' }).click();
    };
    await mismo('Remedición en campo');
    // Pasos en orden, con su día y la nota intercalada por fecha
    expect(await caso.locator('.cft-p').evaluateAll(ps => ps.map(p => p.dataset.paso))).toEqual(['instalada', 'retirada', 'resultado', 'aviso', 'sistema', 'resumen', 'nota-0', 'inspeccion', 'memoFirmado', 'memoEnviado', 'memoAprobado', 'presupuesto', 'ejecSolicitada', 'ejecConfirmada', 'ejecutado', 'fotos', 'remedicion', 'normalizado', 'remCargada', 'correoDT']);
    await expect(caso.locator('[data-paso="aviso"]')).toContainText('día 9');
    // Poner las fechas que faltan de una vez; no acepta fechas futuras
    await caso.getByRole('button', { name: /Pasos sin registrar/ }).click();
    await expect(caso.locator('.cft-sin-l label')).toHaveCount(6);
    await page.locator('#cft-sin-inspeccion').fill('2026-10-01');
    await page.locator('#cft-sin-inspeccion').dispatchEvent('change');
    await expect(caso.getByRole('button', { name: 'Pon cuándo se hicieron' })).toBeDisabled();
    for (const [k, v] of [['inspeccion', '2026-07-05'], ['ejecutado', '2026-09-14']]) { await page.locator('#cft-sin-' + k).fill(v); await page.locator('#cft-sin-' + k).dispatchEvent('change'); }
    await caso.getByRole('button', { name: 'Guardar 2 fechas' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/solucion/hitos', { inspeccion: f('2026-07-05'), ejecutado: f('2026-09-14') }]);
    await expect(caso.locator('.cft-sin .pil')).toHaveText('4');
    await expect(caso.locator('[data-paso="ejecutado"]')).toContainText('día 88');
    // Tocar un paso: corregir su fecha (también los que antes no se podían) y deshacerlo
    await verPaso(caso, 'sistema');
    await page.locator('#cft-f-sistema').fill('2026-06-30');
    await page.locator('#cft-f-sistema').dispatchEvent('change');
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/sistema', { fecha: '2026-06-30' }]);
    await verPaso(caso, 'ejecutado');
    await caso.getByRole('button', { name: 'Deshacer' }).click();
    expect((await app.escrituras()).at(-1).slice(0, 2)).toEqual(['remove', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/solucion/hitos/ejecutado']);
    // Todos los pasos de la solución y del cierre tienen su nombre como tarea y su botón
    const tareas = await page.evaluate(async () => { const c = await import('/js/domain/control.js'); const l = await import('/js/domain/linea-caso.js');
      const x = { area: 'CPT MT', codigo: 'CR1O2026201', caso: {}, inicio: '2026-07-01', dias: 10, ft: { solucion: { trabajo: 'mayor' } } }; const pasos = l.lineaCaso(x, '2026-07-11').etapas.flatMap(e => e.pasos);
      return [...c.HITOS_SOLUCION, ...c.HITOS_CIERRE].filter(h => { const p = pasos.find(y => y.k === h.k); return !p?.falta || !p.boton; }).map(h => h.k); });
    expect(tareas).toEqual([]);
    // Datos: análisis de la medición, usuario, solución (el memo se escribe en MT) y cómo sale en los reportes
    await expect(caso.getByRole('link', { name: 'Cómo llegar' })).toHaveAttribute('href', 'https://maps.google.com/?q=13.6%2C-89.2');
    await caso.getByRole('button', { name: 'Memo: número en la solución' }).click();
    await expect(caso.locator('.cft-medicion')).toContainText('1,006 de 1,008');
    await page.locator('#cft-memo').fill('MT-2026-031');
    await page.locator('#cft-memo').dispatchEvent('change');
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/estudio/memo', { codigo: 'MT-2026-031' }]);
    await caso.getByRole('button', { name: 'Listo' }).click();
    await expect(caso.locator('.cft-solucion')).toContainText('MemoMT-2026-031');
    await expect(caso.locator('.cft-reportes')).toContainText('Estado en el MCIREMIDIENDO');
    await expect(caso.locator('.cft-reportes')).toContainText('Inicio de remedición16/09/2026');
    // Bitácora: pasos y notas; el botón de volver regresa a la lista, y cambiar de pestaña cierra el caso
    await caso.getByRole('tab', { name: 'Bitácora' }).click();
    await expect(caso.locator('.cft-nt')).toHaveCount(2);
    await page.getByTitle('Volver').click();
    await expect(page.locator('.ftc', { hasText: 'CR1O2026201' })).toBeVisible();
    await app.ejecutar(() => { abrirFT('2026-10_CPT-MT', 'CR1O2026201'); switchTab('control'); });
    await expect(page.locator('.cft')).toHaveCount(0);
    // En la compu todo está a la vista, sin pestañas
    await page.setViewportSize({ width: 1440, height: 900 });
    await app.ejecutar(() => abrirFT('2026-10_CPT-MT', 'CR1O2026201'));
    await expect(caso.locator('.cft-tabs')).toHaveCount(0);
    for (const c of ['.cft-hechas', '.cft-izq > .cft-sigue', '.cft-medicion', '.cft-bitacora', '.cft-solucion', '.cft-reportes']) await expect(caso.locator(c)).toBeVisible();
  });

  test('caso FT: con el memo aprobado pregunta si necesita presupuesto; Sí agrega sus pasos y No pasa a la ejecución', async ({ page }) => {
    const datos = conCampana(); const f = { fecha: '2026-09-10', por: 'David García' }; const c = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201;
    c.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 }; c.ft = { aviso: f, sistema: f, resumen: f, ruta: 'Transferencia de alimentador', solucion: { hitos: { inspeccion: f, memoFirmado: f, memoEnviado: f } } };
    app = await abrirApp(page, { datos }); await cerrarAlerta(page); await app.ejecutar(() => { switchTab('ft'); abrirFT('2026-10_CPT-MT', 'CR1O2026201'); });
    const caso = page.locator('.cft'); const sigue = caso.locator('.cft-sigue');
    await expect(sigue.locator('h2')).toHaveText('Aprobación del memo por CPT DELSUR'); await sigue.getByRole('button', { name: 'Marcar memo aprobado' }).click();
    await expect(sigue.locator('h2')).toHaveText('¿Necesita presupuesto?'); await expect(caso.locator('[data-paso="pttoSolicitado"]')).toHaveCount(0);
    await sigue.getByRole('button', { name: 'Sí', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/solucion', { trabajo: 'mayor' }]);
    await expect(sigue.locator('h2')).toHaveText('Solicitar el presupuesto a INNOVA'); await expect(caso.locator('[data-paso="presupuesto"]')).toContainText('Sí');
    // Se puede cambiar tocando el paso
    await verPaso(caso, 'presupuesto'); await caso.locator('[data-paso="presupuesto"]').getByRole('button', { name: 'No', exact: true }).click();
    await expect(sigue.locator('h2')).toHaveText('Generar la RI'); await expect(caso.locator('[data-paso="pttoSolicitado"]')).toHaveCount(0);
  });

  test('casos FT de BT: no se avisa a DELSUR por correo (solo MT), en campaña y en reclamo', async ({ page }) => {
    const datos = conCampanaBT();
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.1 } });
    datos.reclamos = { ...datos.reclamos, 'RE-82026301': { codigo: 'RE182026301', area: 'CPT BT', nombre: 'USUARIO RECLAMO', recibido: '2026-08-03', ftExterno: { inicio: '2026-08-03', febNoPer: 12 } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    // Inicio: el primer paso es subirlo al sistema
    const caso = page.locator('.ft-caso', { hasText: 'CR1O2026001' });
    await expect(caso).toContainText('Subir el caso al sistema');
    await expect(caso.locator('.ft-pasos')).toHaveText('Registro en el sistema');
    await expect(page.locator('.ft-caso', { hasText: 'RE182026301' })).toContainText('Subir el caso al sistema');
    await expect(page.locator('#app')).not.toContainText('Avisar a DELSUR');
    // Seguimiento FT: tres pasos y el número de arriba son los que faltan subir
    await nav(page, 'Seguimiento FT');
    await expect(page.locator('.ftk-nums')).toContainText('Sin subir');
    await expect(page.locator('.ftk-nums')).not.toContainText('Sin avisar');
    await expect(page.locator('.ftc', { hasText: 'CR1O2026001' }).locator('.ftc-p')).toHaveText(['SistemaFalta subir al sistema', 'ResumenFalta enviar Resumen punto medido', 'SoluciónFalta la solución', 'Remedición']);
    // La ventana del caso, de campaña y de reclamo, sin el aviso ni su correo
    for (const [clave, id] of [['2026-10_CPT-BT', 'CR1O2026001'], ['reclamo', 'RE-82026301']]) {
      await page.evaluate(([c, i]) => abrirFT(c, i), [clave, id]);
      const modal = page.locator('.cft');
      await expect(modal).toContainText('Sigue ahoraSubir el caso al sistema');
      await expect(modal).toContainText('Registro en el sistema');
      await expect(modal).not.toContainText('Aviso a DELSUR');
      await expect(modal.getByRole('button', { name: 'Preparar correo a DELSUR' })).toHaveCount(0);
      await expect(modal.getByRole('button', { name: /^Estudio/ })).toBeVisible();
      await app.ejecutar(() => cerrarFT());
    }
    // Resultados de la campaña
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    const deFT = page.locator('.camp-fts tr', { hasText: 'CR1O2026001' });
    await expect(deFT.getByRole('button', { name: 'Ver en Seguimiento FT' })).toBeVisible();
    await expect(deFT).not.toContainText(/avisa/i);
    await expect(page.locator('#app')).not.toContainText('sin avisar');
    // Pendientes y datos del mapa: en MT sí, en BT no
    const r = await page.evaluate(async () => {
      const f = await import('/js/domain/ft.js'); const l = await import('/js/domain/linea-caso.js'); const x = area => ({ area, codigo: 'CR1O2026001', caso: {}, ft: {} });
      return ['CPT MT', 'CPT BT'].map(a => [f.faltaAviso(x(a)), l.resumenCaso(x(a), '2026-09-23').sigue.k, f.datosPuntoFT(x(a)).some(([k]) => k === 'AVISO A DELSUR')]);
    });
    expect(r).toEqual([[true, 'aviso', true], [false, 'sistema', false]]);
  });

  test('correos del caso FT: memo, presupuesto, ejecución, recordatorios y cierre; "Ya lo envié" marca el paso', async ({ page }) => {
    const datos = conCampanaBT(); const h = f => ({ fecha: f, por: 'David García' });
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { nombre: 'USUARIO <UNO>', nc: '900100', ct: 'DS900001', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.1 }, externo: { inicio: '2026-07-20', fecha: '2026-07-20', por: 'David' },
      ft: { sistema: h('2026-08-01'), resumen: h('2026-08-01'), estudio: { memo: { codigo: 'CPT I-900-2026' }, trafoCaso: 'DS900001' }, solucion: { hitos: { inspeccion: h('2026-08-10'), memoFirmado: h('2026-08-20') } } } });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos }); await cerrarAlerta(page); await page.evaluate(() => { switchTab('ft'); abrirFT('2026-10_CPT-BT', 'CR1O2026001'); });
    const sigue = page.locator('.cft-sigue'); const v = page.locator('.modal.correo-ft'); await sigue.getByRole('button', { name: 'Preparar correo' }).click();
    await expect(v.locator('.modal-titulo')).toHaveText('Memo a CPT DELSUR'); await expect(v.locator('#correo-paso-asunto')).toHaveValue('Memo CPT I-900-2026, caso CR1O2026001'); await expect(v.locator('#correo-paso-texto')).toHaveValue('Buenos días estimados.\n\nAdjunto el memo CPT I-900-2026 del caso CR1O2026001, con el análisis y la propuesta de solución, para su revisión y aprobación.\n\nEl plazo de 90 días del caso vence el 18/10/2026.');
    // Lo corregido es lo que se copia; el nombre va como texto
    await v.locator('#correo-paso-texto').fill('Texto corregido'); await v.locator('#correo-paso-texto').press('Tab'); await expect(v.locator('.correo-ft-previa')).toContainText('Texto corregido'); await expect(v.locator('.correo-ft-previa')).toContainText('USUARIO <UNO>');
    await page.evaluate(() => { window.__c = null; window.ClipboardItem = class { constructor(x) { this.x = x; } }; navigator.clipboard.write = async ([i]) => { window.__c = await i.x['text/plain'].text(); }; }); await v.getByRole('button', { name: 'Copiar correo' }).click();
    await expect.poll(() => page.evaluate(() => window.__c)).toBe('Texto corregido\n\nCaso: CR1O2026001\nUsuario: USUARIO <UNO>\nNC: 900100\nMedidor: M-9\nDirección: COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD\nTransformador: DS900001\n\nSaludos.\nAtt:\nFrancisco Chulo');
    await v.getByRole('button', { name: 'Ya lo envié' }).click(); await expect(v).toHaveCount(0); expect(await page.evaluate(() => window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft.solucion.hitos.memoEnviado.fecha)).toBe('2026-09-23');
    // Mientras se espera la aprobación: recordatorio, sin "Ya lo envié"
    await sigue.getByRole('button', { name: 'Preparar recordatorio' }).click(); await expect(v.locator('#correo-paso-texto')).toHaveValue(/estado de aprobación del memo CPT I-900-2026 del caso CR1O2026001, enviado el 23\/09\/2026\./); await expect(v.getByRole('button', { name: 'Ya lo envié' })).toHaveCount(0); await v.getByRole('button', { name: '✕' }).click();
    const r = await page.evaluate(async () => { const { correoDePaso } = await import('/js/domain/correos-caso.js'); const f = x => ({ fecha: x }); const d = { codigo: 'CR1X', febNoPer: 9.1, inicio: '2026-07-20', limite: '2026-10-18', hoy: '2026-09-23', memo: '', ri: 'RI-1', hitos: { pttoSolicitado: f('2026-09-13'), pttoAprobado: f('2026-09-20'), ejecutado: f('2026-09-21') }, remedicion: { codigo: 'CR2X', febNoPer: 1.2 } };
      const t = (k, mas = {}) => correoDePaso(k, { ...d, ...mas }).texto.split('\n\n').slice(1); return { ptto: t('pttoSolicitado'), rec: t('pttoRecibido'), ejec: correoDePaso('ejecSolicitada', d), cierre: t('correoDT'), otro: correoDePaso('inspeccion', d) }; });
    expect(r).toEqual({ ptto: ['Solicito su apoyo con el presupuesto de los trabajos propuestos en el memo (escribir el número del memo), que adjunto, para el caso CR1X.', 'El plazo de 90 días del caso vence el 18/10/2026. Los trabajos deben quedar ejecutados a más tardar el 10/10/2026.'],
      rec: ['Quisiera consultar el estado del presupuesto RI-1 del caso CR1X, solicitado el 13/09/2026 (10 días).', 'El plazo de 90 días del caso vence el 18/10/2026. Los trabajos deben quedar ejecutados a más tardar el 10/10/2026.'],
      ejec: null, // la ejecución ya no se pide por correo: va en el FNE
      cierre: ['Les informo que la remedición CR2X se encuentra dentro de tolerancia, con un FebNoPer de 1.20%. La medición inicial CR1X había resultado fuera de tolerancia con 9.10%.', 'Los trabajos se ejecutaron el 21/09/2026. Adjunto el Resumen punto medido de la remedición.'], otro: null });
    expect(app.errores).toEqual([]);
  });

  test('correo "Reporte de caso Fuera de tolerancia DGEHM": párrafo, resumen de medición, gráfica, borrador del análisis y propuesta', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores,
      r20: { serie: 'SN-300', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-05', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-05', fechaRegistro: '2026-09-01' } };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { alimentador: 'AL01-13.2', urbanidad: 'URBANO', tipoInstalacion: 'Trifásico',
      resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 25, graficas: true, analisis: { inicio: '01/09/2026 00:00:00', fin: '04/09/2026 23:45:00', nominal: 120, tolerancia: 0.06, registros: 384, registrosValidos: 384, registrosFT: 96 } } });
    // Cuatro días; el segundo, la fase 1 sobre el límite y la fase 2 bajo el límite
    const t = Array.from({ length: 384 }, (_, i) => i * 15);
    const dia2 = i => i >= 96 && i < 192;
    datos.series = { '2026-10_CPT-MT': { CR1O2026201: { inicio: '01/09/2026 00:00:00', fin: '04/09/2026 23:45:00', t,
      U: { 1: { v: t.map((_, i) => (dia2(i) ? 130 : 120)) }, 2: { v: t.map((_, i) => (dia2(i) ? 110 : 120)) }, 3: { v: t.map(() => 121) } }, I: {}, nominal: 120, tolerancia: 0.06 } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => abrirFT('2026-10_CPT-MT', 'CR1O2026201'));
    await page.getByRole('button', { name: 'Preparar correo a DELSUR' }).click();
    const modal = page.locator('.correo-ft');
    await expect(page.locator('#correo-ft-asunto')).toHaveValue('Reporte de caso Fuera de tolerancia DGEHM CR1O2026201');
    await expect(page.locator('#correo-ft-intro')).toHaveValue('Quiero reportarles que en la campaña de regulación de tensión de octubre 2026 la medición CR1O2026201 del alimentador AL01-13.2 se encuentra fuera de tolerancia con un FebNoPer 25.00% con una densidad de carga alta (urbano 6%).');
    // Borrador del análisis a partir de los registros
    await expect(page.locator('#correo-ft-analisis')).toHaveValue(/^Se identifican variaciones puntuales durante el día 02\/09, las cuales no se presentan de manera constante\. Durante estos eventos la fase A supera el límite superior de tolerancia, mientras que la fase B presenta niveles por debajo del límite inferior\. Conviene revisar si en esos días hubo maniobras o transferencias de carga en el alimentador AL01-13\.2\. Durante los días posteriores/);
    await expect(page.locator('#correo-ft-propuesta')).toHaveValue('');
    // Vista previa: tabla del resumen (totales del análisis, por fase de los registros) y la gráfica
    const previa = modal.locator('.correo-ft-previa');
    await expect(previa).toContainText('RESUMEN DE MEDICIÓN');
    const celdas = await previa.locator('table').first().locator('tr').nth(1).locator('td').allInnerTexts();
    expect(celdas).toEqual(['384', '0', '384', '96', '25.00%', 'FUERA DE TOLERANCIA']);
    const fases = await previa.locator('table').nth(1).locator('tr').evaluateAll(trs => trs.slice(1).map(tr => [...tr.cells].map(c => c.innerText)));
    expect(fases).toEqual([['U1', '96', '25.00%'], ['U2', '96', '25.00%'], ['U3', '0', '0.00%']]);
    await expect(previa.locator('table').nth(2)).toContainText('AlimentadorAL01-13.2');
    await expect(previa.locator('table').nth(2)).toContainText('Urbanidad / redUrbano / MT (±6%)');
    await expect(previa.locator('table').nth(2)).toContainText('Tipo de instalaciónTrifásico');
    await expect(previa.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    expect(await previa.locator('img').evaluate(i => i.naturalWidth)).toBe(1300);
    await expect(previa).toContainText('(escribir la propuesta)');
    // La propuesta escrita entra al correo; "Copiar correo" copia el HTML con la tabla y la gráfica
    await page.locator('#correo-ft-propuesta').fill('Instalar una medición nueva con código 01.');
    await page.locator('#correo-ft-propuesta').dispatchEvent('change');
    await expect(previa).toContainText('Instalar una medición nueva con código 01.');
    await page.evaluate(() => { navigator.clipboard.write = async items => { window.__copiado = await (await items[0].getType('text/html')).text(); }; });
    await modal.getByRole('button', { name: 'Copiar correo' }).click();
    const copiado = await (await page.waitForFunction(() => window.__copiado)).jsonValue();
    expect(copiado).toContain('<table');
    expect(copiado).toContain('data:image/png;base64,');
    expect(copiado).toContain('Instalar una medición nueva con código 01.');
    expect(copiado).toContain('David García');
    // Sin alimentador se avisa y la tabla lo deja para escribirlo
    const sin = await page.evaluate(async () => (await import('/js/domain/correo-ft.js')).correoAvisoFT({ tipo: 'reclamo', codigo: 'RE182026301', area: 'CPT BT', nombre: 'X', febNoPer: 12 }));
    expect(sin.tabla.datos).toContainEqual(['Alimentador', '(escribir el alimentador)']);
    expect(sin.intro).toBe('Quiero reportarles que la medición del reclamo RE182026301 se encuentra fuera de tolerancia con un FebNoPer 12.00%.');
  });

  test('pistas para investigar: patrones de un solo TXT (TAP, caída por carga, neutro, horario laboral, una fase, flicker) y avisos de la medición', async ({ page }) => {
    app = await abrirApp(page, {});
    const r = await page.evaluate(async () => {
      const { pistasMedicion } = await import('/js/domain/pistas.js');
      // Una semana desde el lunes 07/09/2026, cada 15 minutos
      const N = 7 * 96;
      const t = Array.from({ length: N }, (_, i) => i * 15);
      const hora = i => Math.floor((i % 96) / 4);
      const dia = i => (1 + Math.floor(i / 96)) % 7; // 1 lunes … 0 domingo
      const carga = i => (hora(i) >= 18 && hora(i) < 22 ? 1 : hora(i) >= 8 ? 0.5 : 0.1);
      const serie = (U, I = {}, PST) => ({ inicio: '07/09/2026 00:00:00', t, U: Object.fromEntries(Object.entries(U).map(([p, f]) => [p, { v: t.map((_, i) => f(i)) }])),
        I: Object.fromEntries(Object.entries(I).map(([p, f]) => [p, { v: t.map((_, i) => f(i)), max: t.map((_, i) => f(i) * 1.2) }])), PST });
      const claves = (s, o = {}) => { const x = pistasMedicion(s, { nominal: 120, tol: 0.07, ...o }); return { avisos: x.avisos.map(a => a.clave), pistas: x.pistas.map(a => a.clave), x }; };
      const out = {};
      // Alta todo el día, poca variación: TAP
      out.tapAlto = claves(serie({ 1: i => 130 + 2 * carga(i), 2: i => 130 + 2 * carga(i) }));
      out.tapBajo = claves(serie({ 1: i => 110 - 2 * carga(i) }));
      // Variación de 20 V con la carga: el TAP no alcanza
      out.caida = claves(serie({ 1: i => 124 - 20 * carga(i), 2: i => 124 - 20 * carga(i) }));
      // Fases en espejo (neutro): no se da además la pista de caída por carga
      out.neutro = claves(serie({ 1: i => 120 + 12 * (carga(i) - 0.4), 2: i => 120 - 12 * (carga(i) - 0.4) }));
      // Caídas de lunes a viernes de 8:00 a 16:00 con más corriente entre semana
      const trabajo = i => dia(i) >= 1 && dia(i) <= 5 && hora(i) >= 8 && hora(i) < 16;
      out.laboral = claves(serie({ 1: i => (trabajo(i) ? 109 : 121) }, { 1: i => (trabajo(i) ? 40 : 10) }));
      // Usuario con casi toda la carga en la fase 1 (y en un trafo, otra recomendación)
      out.unaFase = claves(serie({ 1: () => 120, 2: () => 121 }, { 1: () => 20, 2: () => 1 }));
      out.unaFaseTrafo = claves(serie({ 1: () => 120, 2: () => 121 }, { 1: () => 20, 2: () => 1 }), { rol: 'transformador' });
      // Flicker sobre 1 que sigue a la variación de la corriente del punto
      const salto = i => (i % 7 === 0 ? 1 : 0);
      out.flicker = claves({ ...serie({ 1: () => 120 }), I: { 1: { v: t.map(() => 10), max: t.map((_, i) => 10 + 30 * salto(i)) } }, PST: { 1: t.map((_, i) => 0.4 + 1.2 * salto(i)) } });
      // Avisos: corte de 2 horas, fase 2 sin tensión 1 hora, corriente de la fase 2 en cero desde el día 5
      out.avisos = claves(serie({ 1: i => (i >= 100 && i < 108 ? 0 : 120), 2: i => (i >= 100 && i < 112 ? 0 : 120) }, { 1: () => 5, 2: i => (i >= 4 * 96 ? 0 : 5) }));
      // Medición corta y solo de fin de semana (sábado 12/09)
      const corta = serie({ 1: () => 120 }); corta.t = t.slice(0, 2 * 96); corta.U['1'].v = corta.U['1'].v.slice(0, 2 * 96);
      out.corta = claves(corta);
      out.finDe = claves({ ...corta, inicio: '12/09/2026 00:00:00' });
      out.dentro = claves(serie({ 1: () => 120 }));
      return out;
    });
    expect(r.tapAlto.pistas).toEqual(['tapAlto']);
    expect(r.tapAlto.x.pistas[0].texto).toContain('Bajarla al menos 2.7 % la dejaría dentro');
    expect(r.tapBajo.pistas).toEqual(['tapBajo']);
    expect(r.caida.pistas).toEqual(['caidaCarga']);
    expect(r.caida.x.pistas[0].texto).toContain('La tensión varía 18.0 V');
    expect(r.neutro.pistas).toEqual(['neutro']);
    expect(r.neutro.x.pistas[0].texto).toMatch(/^Cuando la fase 1 sube, la 2 baja \(correlación -1\.00\); llegan a separarse 14\.4 V/);
    expect(r.laboral.pistas).toContain('laboral');
    expect(r.laboral.x.pistas.find(x => x.clave === 'laboral').texto).toBe('El 100 % de los registros fuera son de lunes a viernes de 08:00 a 16:00 (lunes, martes, miércoles, jueves y viernes); el fin de semana casi no hay. En esas horas la corriente promedio es 40.0 A entre semana y 10.0 A el fin de semana.');
    expect(r.unaFase.x.pistas).toEqual([expect.objectContaining({ clave: 'unaFase', titulo: 'Carga del usuario casi toda en una fase', texto: 'El 95 % de la corriente va por la fase 1 (promedio 20.0 A de 21.0 A).' })]);
    expect(r.unaFaseTrafo.x.pistas[0].revisar).toBe('Repartir las acometidas entre las fases para balancear la carga.');
    expect(r.flicker.pistas).toEqual(['flicker']);
    expect(r.flicker.x.pistas[0].texto).toContain('Coincide con las variaciones de la corriente de este punto');
    expect(r.avisos.avisos).toEqual(['corte', 'faseSinTension2', 'canal2']);
    expect(r.avisos.x.avisos[0].texto).toBe('Todas las fases sin tensión del 08/09 01:00 al 08/09 02:45; en total 2 h.');
    expect(r.avisos.x.avisos[1].texto).toBe('La fase 2 quedó bajo el 70 % del nominal, con las otras fases con tensión, del 08/09 03:00 al 08/09 03:45; en total 1 h.');
    expect(r.avisos.x.avisos[2].texto).toBe('La corriente de la fase 2 quedó en cero desde el 11/09 00:00 hasta el final, con tensión presente (antes tenía unos 5.0 A).');
    expect(r.corta.avisos).toEqual(['corta']);
    expect(r.finDe.avisos).toEqual(['finDeSemana']);
    expect(r.dentro).toMatchObject({ avisos: [], pistas: [] });
  });

  test('pistas en las gráficas del caso de la campaña', async ({ page }) => {
    const datos = conCampana();
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 100, graficas: true } });
    const t = Array.from({ length: 7 * 96 }, (_, i) => i * 15);
    datos.series = { '2026-10_CPT-MT': { CR1O2026201: { inicio: '07/09/2026 00:00:00', fin: '13/09/2026 23:45:00', t, nominal: 120, tolerancia: 0.07,
      U: { 1: { v: t.map((_, i) => (i >= 100 && i < 108 ? 0 : 130)) } }, I: { 1: { v: t.map(() => 5) } } } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => verGraficas('2026-10_CPT-MT', 'CR1O2026201'));
    const pistas = page.locator('.graf-modal .pistas');
    await expect(pistas).toContainText('Pistas para investigar');
    await expect(pistas.locator('.pista-aviso')).toHaveText(/Corte de energía durante la medición/);
    await expect(pistas.locator('.pista-patron')).toHaveText(/Sobretensión que se corrige moviendo la tensión \(TAP\).*Qué revisar: Validar la posición de TAP/s);
  });

  test('seguimiento FT por mes: botones con los abiertos de cada mes, lista agrupada y filtro (también el KML)', async ({ page }) => {
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 6.1 };
    datos.reclamos = { ...datos.reclamos, 'RE-82026301': { codigo: 'RE182026301', area: 'CPT BT', nombre: 'USUARIO RECLAMO', recibido: '2026-08-03', ftExterno: { inicio: '2026-08-03', febNoPer: 12 } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Seguimiento FT');
    await app.ejecutar(() => setAreaFiltro('todas'));
    const meses = page.locator('.ft-meses button');
    const abrirMes = () => page.locator('.ft-meses summary').click();
    await expect(page.locator('.ft-meses summary')).toHaveText('Todos los meses'); await abrirMes(); await expect(meses).toHaveText(['Todos los meses3', 'Octubre 20262', 'Agosto 20261']);
    await page.locator('.ftk-nums').click(); await expect(meses.first()).toBeHidden(); await abrirMes(); // al tocar afuera se cierra
    // Con "Todos": agrupados por mes, del más reciente al más antiguo
    await expect(page.locator('.ft-mes-titulo')).toHaveText(['Octubre 2026 2', 'Agosto 2026 1']);
    await meses.filter({ hasText: 'Agosto' }).click();
    await expect(page.locator('.ft-card')).toHaveCount(1);
    await expect(page.locator('.ft-card')).toContainText('RE182026301');
    await expect(page.locator('.section-title', { hasText: 'Abiertos (1) · Agosto 2026' })).toBeVisible();
    await expect(page.locator('.hero-kpi').first()).toContainText('3'); // los indicadores son de todos los meses
    expect(await page.evaluate(async () => (await import('/js/domain/ft.js')).mesFT({ tipo: 'campana', codigo: 'CR1N2026007' }))).toBe('2026-11');
    await expect(page.locator('.ft-meses summary')).toHaveText('Agosto 2026'); await abrirMes(); await meses.filter({ hasText: 'Todos' }).click();
    await expect(page.locator('.ft-card')).toHaveCount(3);
  });

  test('control de casos: estado, último avance y plazos salen de los pasos marcados; día 82, Construcción y compensación', async ({ page }) => {
    const datos = conCampana();
    const inst = (id, caso, ini, fin) => ({ serie: 'SN-' + id, caso, lugar: 'X', fechaInstalacion: ini, fechaRetiro: fin, areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: fin, fechaRegistro: ini });
    datos.analizadores = { ...datos.analizadores, c1: inst('c1', 'CR1O2026201', '2026-07-10', '2026-07-18'), c2: inst('c2', 'CR1O2026202', '2026-06-20', '2026-06-28') };
    const c1 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201; const c2 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202;
    c1.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    c2.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 6.1 };
    const f = (fecha, por = 'Persona A') => ({ fecha, por });
    c1.ft = { notas: [{ fecha: '2026-09-06', por: 'Persona B', texto: 'Construcción pidió reprogramar' }],
      solucion: { trabajo: 'menor', responsable: 'Samuel Villalobos', hitos: { inspeccion: f('2026-08-01'), memoFirmado: f('2026-08-10'), memoEnviado: f('2026-08-11'), memoAprobado: f('2026-08-20'), ejecSolicitada: f('2026-09-05') } } };
    c2.ft = { compensacionDiaria: 13.89 };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Control de casos'); await page.evaluate(() => verEtapaControl('todos'));
    await app.ejecutar(() => setAreaFiltro('todas'));
    const filas = page.locator('.ctl-fila[data-codigo^="CR"]'); // (el reclamo de los datos de prueba también sale, como reclamo en curso)
    await expect(filas).toHaveCount(2);
    // El vencido primero, con la compensación por los días pasados; sin pasos: estado Inspección
    await expect(filas.nth(0)).toHaveAttribute('data-codigo', 'CR1O2026202');
    await expect(filas.nth(0).locator('.ctl-cuando')).toHaveText('Venció el 18/9hace 5 días');
    await expect(filas.nth(0)).toContainText('Compensación de $1,319.55'); await expect(page.locator('.ctl-grupo').first().locator('.ctl-grupo-t')).toHaveText('Penalizados sin cerrarYa pasaron del día 901'); await expect(page.locator('.ctl-grupo').first()).not.toContainText('por penalizarse');
    await expect(filas.nth(0).locator('.ctl-estado')).toHaveText('Inspección');
    // El otro: Construcción sin fecha hace 18 días y además va en el día 75; en Gestión de ejecución, su último avance es la nota
    await expect(page.locator('[data-grupo="construccion"] .ctl-fila')).toHaveCount(1); await expect(filas.nth(1).locator('.ctl-cuando')).toHaveText('Hace 18 díaspedida el 5/9'); await expect(filas.nth(1)).toContainText('Va por el día 75 de 90');
    await expect(filas.nth(1).locator('.ctl-estado')).toHaveText('Gestión de ejecución');
    await expect(filas.nth(1).locator('.ctl-avance')).toContainText('Construcción pidió reprogramar');
    await expect(filas.nth(1).locator('.ctl-resp')).toHaveText('Samuel');
    await expect(page.locator('.ctl-grupo em.penal')).toHaveCount(0); // el reclamo de los datos de prueba solo tiene plazos internos vencidos: atrasado, no por penalizarse
    // La ficha: avisos y la solución; confirmar la ejecución después del día 82 lo marca en rojo
    await filas.nth(1).click();
    const modal = page.locator('.cft');
    await expect(modal).toContainText('ejecutar antes del 30/9');
    await expect(modal.locator('.cft-av.amarillo', { hasText: 'Construcción sin fecha confirmada hace 18 días' })).toBeVisible();
    for (const k of ['inspeccion', 'memoFirmado', 'memoEnviado', 'memoAprobado', 'ejecSolicitada']) await expect(modal.locator(`[data-paso="${k}"]`)).toHaveClass(/ ok /);
    await verPaso(modal, 'ejecConfirmada');
    await modal.locator('#cft-f-ejecConfirmada-prog').fill('2026-10-05');
    await modal.locator('[data-paso="ejecConfirmada"]').getByRole('button', { name: 'Marcar' }).click();
    await expect(modal.locator('.cft-av.rojo', { hasText: 'La ejecución está programada el 5/10, después del día 82 (30/9)' })).toBeVisible();
    expect((await app.escrituras()).find(([op, r]) => op === 'set' && r.endsWith('/solucion/hitos/ejecConfirmada'))[2]).toEqual({ fecha: '2026-09-23', por: 'David García', programada: '2026-10-05' });
    // Necesita presupuesto: aparecen sus pasos
    await modal.getByRole('tab', { name: 'Datos' }).click();
    await modal.locator('.cft-solucion').getByRole('button', { name: 'Editar' }).click();
    await modal.locator('.cft-solucion').getByRole('button', { name: 'Sí', exact: true }).click();
    await modal.getByRole('tab', { name: 'Trazabilidad' }).click();
    await expect(modal.locator('[data-paso="pttoSolicitado"]')).toContainText('Sin registrar'); // la ejecución ya se solicitó
    // Dominio: estado del flujo mayor y la carga al sistema (día 10 del mes siguiente al retiro)
    const r = await page.evaluate(async () => {
      const c = await import('/js/domain/control.js');
      const x = h => ({ ft: { solucion: { trabajo: 'mayor', hitos: h } } });
      return { a: c.estadoControl(x({ memoAprobado: { fecha: '2026-09-01' } })), b: c.estadoControl(x({ memoAprobado: { fecha: '2026-09-01' }, pttoSolicitado: { fecha: '2026-09-02' }, pttoRecibido: { fecha: '2026-09-05' } })),
        c: c.estadoControl(x({ correoDT: { fecha: '2026-09-20' } })), carga: [c.limiteCarga('2026-10-18'), c.limiteCarga('2026-12-28')] };
    });
    expect(r).toEqual({ a: 'Elaboración de PTTO', b: 'Aprobación de presupuesto', c: 'Finalizado', carga: ['2026-11-10', '2027-01-10'] });
  });

  test('control de casos: buscador (nombre sin tildes, NC, medidor, DS del estudio) y tabla en la compu ordenable', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(conCampana()));
    const inst = (id, caso, ini, fin) => ({ serie: 'SN-' + id, caso, lugar: 'X', fechaInstalacion: ini, fechaRetiro: fin, areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: fin, fechaRegistro: ini });
    datos.analizadores = { ...datos.analizadores, c1: inst('c1', 'CR1O2026201', '2026-07-10', '2026-07-18'), c2: inst('c2', 'CR1O2026202', '2026-06-27', '2026-07-05') };
    const c1 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201; const c2 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026202;
    c1.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    c2.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 6.1 };
    c1.medidor = 'MED-7788';
    c1.ft = { estudio: { trafoCaso: 'TR-4521' } };
    c2.nombre = 'José Peña Ávalos';
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Control de casos'); await page.evaluate(() => verEtapaControl('todos'));
    await app.ejecutar(() => setAreaFiltro('todas'));
    const filas = page.locator('.ctl-fila');
    const buscar = async t => { await page.locator('#ctl-buscar').fill(t); };
    await page.locator('#ctl-buscar').pressSequentially('jose pena'); // letra por letra: el cursor sigue en el buscador
    await expect(page.locator('#ctl-buscar')).toBeFocused();
    await expect(page.locator('#ctl-buscar')).toHaveValue('jose pena');
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toHaveAttribute('data-codigo', 'CR1O2026202');
    await expect(page.locator('.ctl-resultados')).toContainText('1 caso con "jose pena"');
    await buscar('tr-4521'); // el transformador (DS) del estudio
    await expect(filas).toHaveCount(1);
    await expect(filas.first()).toHaveAttribute('data-codigo', 'CR1O2026201');
    await buscar('MED-7788');
    await expect(filas.first()).toHaveAttribute('data-codigo', 'CR1O2026201');
    await buscar('222'); // NC
    await expect(filas.first()).toHaveAttribute('data-codigo', 'CR1O2026202');
    await buscar('no existe');
    await expect(page.locator('.empty-text')).toContainText('Ningún caso coincide');
    await page.locator('.ctl-limpiar').click();
    await expect(page.locator('.ctl-filtros')).toBeVisible();
    // Juntos por lo que toca hacer, primero lo que se puede penalizar
    await expect(page.locator('.ctl-grupo').first()).toContainText('Cerrar antes del día 90');
    // Compu: con columnas; tocar un título ordena los casos de cada grupo y otra vez al revés
    await page.setViewportSize({ width: 1400, height: 900 });
    const tabla = page.locator('[data-grupo="dia90"]'); const col = page.locator('.ctl-cols button');
    await expect(col).toHaveText(['Caso', 'Estado', 'Plazo ▾', 'Último avance', 'Responsable']);
    const cods = () => tabla.locator('.ctl-fila[data-codigo^="CR"]').evaluateAll(t => t.map(x => x.dataset.codigo));
    await col.first().click();
    expect(await cods()).toEqual(['CR1O2026201', 'CR1O2026202']);
    await col.first().click();
    expect(await cods()).toEqual(['CR1O2026202', 'CR1O2026201']);
    await tabla.locator('.ctl-fila[data-codigo="CR1O2026201"]').click();
    await expect(page.locator('.cft')).toBeVisible();
  });

  test('control de casos: reclamos en curso con sus plazos desde el retiro (subida 5, inspección 9) y el informe 10 días después de la inspección y su ficha', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos = { ...datos.reclamos,
      'RE-92026771': { codigo: 'RE192026771', area: 'CPT BT', nombre: 'USUARIO RETIRADO', recibido: '2026-09-01' },
      'RE-92026772': { codigo: 'RE192026772', area: 'CPT BT', nombre: 'USUARIO MIDIENDO', recibido: '2026-09-18' } };
    const inst = (caso, ini, ret) => ({ serie: 'SN-' + caso, caso, lugar: 'Usuario', fechaInstalacion: ini, fechaRetiro: ret || '2026-09-27', areaInstalacion: 'CPT BT', fechaRegistro: ini, ...(ret ? { retirado: true, fechaRetiroReal: ret } : {}) });
    datos.analizadores = { ...datos.analizadores, a1: inst('RE192026771', '2026-09-07', '2026-09-15'), a2: inst('RE192026772', '2026-09-19') };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Control de casos'); await page.evaluate(() => verEtapaControl('todos'));
    await app.ejecutar(() => setAreaFiltro('todas'));
    const fila = page.locator('.ctl-fila[data-codigo="RE192026771"]');
    await expect(fila.locator('.ctl-estado')).toHaveText('Inspección'); // sin marcar la visita, eso es lo que toca
    await expect(page.locator('[data-grupo="subida"]')).toContainText('A más tardar 5 días después del retiro'); await expect(page.locator('[data-grupo="subida"] .ctl-fila[data-codigo="RE192026771"] .ctl-cuando')).toHaveText('3 días de atrasotocaba el 20/9'); await expect(fila).toContainText('También falta hacer la inspección');
    await expect(page.locator('.ctl-fila[data-codigo="RE192026772"]')).toHaveCount(0); await page.locator('[data-grupo="plazo"] .ctl-grupo-t').click(); // los que van en plazo empiezan cerrados
    await expect(page.locator('.ctl-fila[data-codigo="RE192026772"] .ctl-estado')).toHaveText('Midiendo');
    await fila.click();
    const modal = page.locator('.modal');
    await expect(modal.locator('.aviso-amarillo', { hasText: 'Inspección a más tardar el 24/9' })).toBeVisible();
    await expect(modal.locator('.aviso-amarillo', { hasText: 'Informe' })).toHaveCount(0); // corre después de la inspección
    await modal.locator('.hito', { hasText: 'Medición subida al sistema' }).getByRole('button', { name: 'Marcar' }).click();
    await expect(modal.locator('.aviso-rojo')).toHaveCount(0);
    expect((await app.escrituras()).find(([op, r]) => op === 'set' && r === 'reclamos/RE-92026771/ft/solucion/hitos/subida')[2]).toEqual({ fecha: '2026-09-23', por: 'David García' });
    await modal.locator('#ft-nota').fill('Inspección coordinada para mañana');
    await modal.getByRole('button', { name: 'Agregar' }).click();
    await expect(modal.locator('.filas .fila').first()).toContainText('Inspección coordinada para mañana');
    await modal.locator('.modal-cerrar').click();
    await expect(fila.locator('.ctl-avance')).toContainText('Inspección coordinada para mañana');
  });

  test('control de casos por lo que toca hacer: cada caso una vez en lo más urgente, rojo solo si se puede penalizar, y los filtros', async ({ page }) => {
    // Regla: qué toca hacer en cada caso (el semáforo del MCI y los reportes no cambia)
    app = await abrirApp(page); await cerrarAlerta(page);
    const r = await page.evaluate(async () => {
      const c = await import('/js/domain/control.js'); const { sumarDias, diasEntre } = await import('/js/domain/trabajo.js'); const hoy = '2026-09-23'; const f = d => ({ fecha: sumarDias(hoy, -d) });
      const ft = (codigo, dia, solucion = {}, mas = {}) => { const inicio = sumarDias(hoy, -dia); const limite = sumarDias(inicio, 90); return { tipo: 'campana', codigo, inicio, limite, dias: dia, vencido: hoy > limite, retiro: null, ft: { solucion }, ...mas }; };
      const re = (codigo, mas) => ({ tipo: 'reclamoDT', codigo, inst: {}, etapa: 'retirada', ft: {}, inicio: '2026-09-01', ...mas });
      const hecho = { hitos: { inspeccion: f(9), ejecutado: f(9) } }; const lista = [
        ft('PLAZO', 20), ft('CERCA', 75, hecho), ft('VENCIDO', 95, hecho), ft('SIETE', 83, hecho), ft('TARDE82', 60, { hitos: { ejecConfirmada: { ...f(1), programada: sumarDias(hoy, 25) } } }),
        ft('PTTO', 30, { trabajo: 'mayor', hitos: { memoAprobado: f(12), pttoSolicitado: f(8) } }), ft('FECHA', 74, { hitos: { memoAprobado: f(12), ejecSolicitada: f(10) } }), ft('RESUELTO', 95, { hitos: { correoDT: f(1) } }),
        ft('SUBIR90', 88, {}, { tipo: 'reclamo', retiro: sumarDias(hoy, -20) }), re('SUBIR', { retiro: sumarDias(hoy, -12) }), re('HASTA', { retiro: sumarDias(hoy, -4) }), re('RETIRAR', { etapa: 'en_campo', retiroSugerido: sumarDias(hoy, -1) }), re('LIMITE', { etapa: 'en_campo', avisosUsuario: ['Flicker'] }), { ...ft('NADA', 0), inicio: null, limite: null, dias: null }];
      const vencido = c.filasControl([ft('V', 95, { trabajo: 'mayor', hitos: { memoAprobado: f(12), pttoSolicitado: f(8) } })], hoy)[0]; const v = c.tareaControl(vencido); const filas = c.filasControl(lista, hoy); const g = c.gruposControl(filas);
      return { v: [vencido.estado, v.k, v.tambien, v.espera], grupos: g.map(x => [x.k, x.penal, x.tarde, x.pronto, x.filas.map(y => y.f.x.codigo).join(' ')]), total: g.reduce((n, x) => n + x.filas.length, 0), tambien: Object.fromEntries(filas.map(x => [x.x.codigo, c.tareaControl(x).tambien.join(', ')]).filter(x => x[1])), mas: c.tareaControl(filas.find(x => x.x.codigo === 'TARDE82')).mas, rojos: filas.filter(x => x.semaforo === 'rojo').length };
    });
    expect(r.grupos).toEqual([['pasados', 1, 0, 0, 'VENCIDO'], ['dia90', 3, 0, 1, 'SUBIR90 SIETE TARDE82 CERCA'], ['subida', 0, 1, 1, 'SUBIR HASTA'], ['retirar', 0, 1, 0, 'RETIRAR'], ['ptto', 0, 1, 0, 'PTTO'], ['construccion', 0, 1, 0, 'FECHA'], ['usuario', 0, 0, 1, 'LIMITE'], ['plazo', 0, 0, 0, 'PLAZO'], ['sin', 0, 0, 0, 'NADA'], ['cerrado', 0, 0, 0, 'RESUELTO']]);
    expect(r.v).toEqual(['Elaboración de PTTO', 'pasados', [], 'INNOVA no ha respondido: se pidió el 15/9, hace 8 días']); // no repite lo que ya dice el estado
    expect(r.total).toBe(14); expect(r.rojos).toBe(4); expect(r.mas).toEqual(['Se ejecuta el 18/10, después del día 82']); expect(r.tambien).toEqual({ SUBIR90: 'subir la medición, hacer la inspección', SUBIR: 'hacer la inspección', FECHA: 'día 74 de 90' });
    // Pantalla: los grupos se abren y se cierran, los filtros cuentan lo que muestran y nada queda cortado
    const caso = (codigo, inicio, ft = {}) => ({ codigo, codigoEnte: codigo, tipo: 'CR', nc: codigo.slice(-3), nombre: `USUARIO DE NOMBRE BASTANTE LARGO ${codigo.slice(-3)}`, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8 }, externo: { inicio, fecha: inicio, por: 'David García' }, ft });
    const casos = { CR182026301: caso('CR182026301', '2026-06-20'), CR182026302: caso('CR182026302', '2026-07-20', { solucion: { responsable: 'Bryan Francia', hitos: { inspeccion: { fecha: '2026-09-22', por: 'Bryan Francia' } } } }), CR182026303: caso('CR182026303', '2026-08-20', { solucion: { responsable: 'David García' } }) };
    await page.context().clearCookies(); app = await abrirApp(page, { datos: { ...fixture, reclamos: {}, analizadores: {}, campanas: { '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', casos } } } }); await cerrarAlerta(page); await nav(page, 'Control de casos'); await page.evaluate(() => verEtapaControl('todos')); await app.ejecutar(() => setAreaFiltro('todas'));
    const filas = page.locator('.ctl-fila'); await expect(page.locator('.ctl-grupo-t')).toContainText(['Penalizados sin cerrar', 'En plazo']); await expect(filas).toHaveCount(1);
    await page.locator('[data-grupo="plazo"] .ctl-grupo-t').click(); await expect(filas).toHaveCount(3); await page.locator('[data-grupo="pasados"] .ctl-grupo-t').click(); await expect(filas).toHaveCount(2);
    await expect(page.locator('.ctl-filtros button')).toHaveText(['Todos 3', 'Míos 1', 'Sin asignar 1']); await page.locator('.ctl-filtros button', { hasText: 'Míos' }).click(); await expect(filas).toHaveCount(1); await expect(filas).toContainText('CR182026303');
    await page.locator('.ctl-mas summary').click(); await page.locator('.ctl-mas').getByRole('button', { name: /Bryan Francia/ }).click(); await expect(filas).toHaveCount(1); await expect(filas).toContainText('CR182026302'); await expect(page.locator('.ctl-viendo')).toContainText('Bryan Francia: 1 caso');
    await page.getByRole('button', { name: 'Ver todos' }).click(); await expect(page.locator('.ctl-viendo')).toHaveCount(0); await page.locator('[data-grupo="plazo"] .ctl-grupo-t').click();
    // Los menús Reportes y Filtros quedan encima de todo lo demás, en el celular y en la compu
    for (const width of [320, 390, 1024, 1366]) for (const menu of ['.ctl-cab .ctl-reportes', '.ctl-mas']) {
      await page.setViewportSize({ width, height: 900 }); await page.locator(`${menu} summary`).click();
      expect(await page.locator(`${menu} .ctl-reportes-menu > *`).evaluateAll(l => l.filter(b => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || !b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 4)); }).map(b => b.textContent.trim())), `${menu} a ${width}`).toEqual([]);
      await page.locator(`${menu} summary`).click();
    }
    for (const width of [320, 390, 768, 1024, 1366, 1920]) { await page.setViewportSize({ width, height: 900 }); await expect.poll(() => page.evaluate(() => [document.documentElement.scrollWidth > innerWidth ? 'ancho' : '', ...[...document.querySelectorAll('.ctl-grupos *, .ctl-barra *')].filter(e => e.getClientRects().length && e.clientWidth && e.scrollWidth > e.clientWidth + 1 && !e.matches('input')).map(e => e.textContent.trim())].filter(Boolean)), `a ${width}`).toEqual([]); }
  });

  test('Control: el último avance dice la fecha del paso una sola vez', async ({ page }) => {
    const casoFT = (codigo, ft) => ({ codigo, codigoEnte: codigo, tipo: 'CR', nc: codigo.slice(-3), nombre: `USUARIO ${codigo.slice(-3)}`, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8 }, externo: { inicio: '2026-08-20', fecha: '2026-08-20', por: 'David García' }, ft });
    const casos = { CR182026301: casoFT('CR182026301', { solucion: { hitos: { inspeccion: { fecha: '2026-09-17', por: 'Bryan Francia' } } } }), CR182026302: casoFT('CR182026302', { notas: [{ fecha: '2026-09-18', por: 'David García', texto: 'Se habló con construcción' }] }) };
    await page.setViewportSize({ width: 1280, height: 900 }); app = await abrirApp(page, { datos: { ...fixture, campanas: { '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', casos } } } }); await cerrarAlerta(page); await nav(page, 'Control de casos'); await page.evaluate(() => verEtapaControl('todos'));
    const avance = codigo => page.locator(`.ctl-fila[data-codigo="${codigo}"] .ctl-avance`);
    await page.locator('[data-grupo="plazo"] .ctl-grupo-t').click();
    await expect(avance('CR182026301')).toHaveText('Inspección realizada 17/9 Bryan'); await expect(avance('CR182026302')).toHaveText('Se habló con construcción 18/9 · David');
  });

  test('MCI: desde el MCI anterior, los casos de la app con su estado, fechas y avances nuevos; los demás igual y sin el 46363', async ({ page }) => {
    const XLSX = require('xlsx-js-style'); const fs = require('fs'); const path = require('path'); const os = require('os');
    const datos = conCampana();
    datos.campanas['2026-10_CPT-MT'].area = 'CPT BT';
    const c1 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201;
    c1.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    c1.ft = { notas: [{ fecha: '2026-09-20', por: 'Persona B', texto: 'Construcción confirma para la otra semana' }],
      solucion: { trabajo: 'mayor', ri: 'RI00099999', hitos: { pttoSolicitado: { fecha: '2026-09-10', por: 'A' }, pttoRecibido: { fecha: '2026-09-15', por: 'A' }, pttoAprobado: { fecha: '2026-09-16', por: 'A' }, ejecSolicitada: { fecha: '2026-09-18', por: 'A' } } } };
    datos.analizadores = { ...datos.analizadores, c1: { serie: 'SN-1', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-08-01', fechaRetiro: '2026-08-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', retirado: true, fechaRetiroReal: '2026-08-09', fechaRegistro: '2026-08-01' } };
    // MCI anterior inventado: el caso de la app (con su comentario viejo) y uno que no está en la app (sin fecha de inicio)
    const enc = ['COD SIGET', 'DÍAS TRANSCURRIDOS', 'DIAS CON QUE FINALIZA/CIERRE', 'COD CPT ', 'TIPO DE CASO', 'ESTADO', 'CLIENTE', 'DIRECCION', 'COMENTARIO DEL ESTADO', 'FECHA EN QUE SE SOLICITO ELABORACION DE PRESUPUESTO', 'FECHA EN QUE SE RECIBIO PRESUPUESTO', 'FECHA EN QUE SE SOLICITO LA PROGRAMACION DE MANIOBRA (INNOVA)', 'PPTO/RI', 'CODIGO FPE', 'FECHA EN QUE INICIA EL CASO', 'INICIO REMEDICIÓN / FINALIZACIÓN NO PROCEDENTE', ' MONTO COMPENSACION A 90 DÍAS '];
    const wbIn = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbIn, XLSX.utils.aoa_to_sheet([enc, ['CR1O2026201', 40, '', 'CPT I-001-2026', 'CAMPAÑA RT', 'ELABORACIÓN DE PTTO', 'USUARIO 111', 'CALLE 1', 'PTTO solicitado 10/9.', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', '_', new Date('2026-08-01T12:00:00'), 'PENDIENTE', 0], ['ER-0001-26', 46363, -46213, 'ESPERA', '', 'ELABORACIÓN DE INFORME', 'CASO EXTERNO', '', 'Caso DGEHM', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', '_', '', 'PENDIENTE', 0], ['RE1X2026001', 90, 85, 'CPT I-002-2026', 'RECLAMO', 'FINALIZADO', 'YA CERRADO', '', 'Remedición DT.', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', '_', '', 'PENDIENTE', 0]]), 'DATA AL 11-09-2026');
    XLSX.utils.book_append_sheet(wbIn, XLSX.utils.aoa_to_sheet([['Etiquetas de fila']]), 'RESUMEN AL 11-09-2026');
    const archivo = path.join(os.tmpdir(), `mci-prueba-${Date.now()}.xlsx`); XLSX.writeFile(wbIn, archivo);
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Control de casos');
    const descarga = page.waitForEvent('download');
    await page.locator('.control input[type=file]').first().setInputFiles(archivo); // el primero: Generar MCI
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('MCI_BT_DATA_AL_23-09-2026.xlsx');
    const wb = XLSX.read(fs.readFileSync(await d.path()), { type: 'buffer', cellDates: true });
    expect(wb.SheetNames).toEqual(['DATA AL 23-09-2026', 'RESUMEN AL 23-09-2026']);
    const filas = XLSX.utils.sheet_to_json(wb.Sheets['DATA AL 23-09-2026'], { header: 1, defval: '', raw: false, dateNF: 'dd/mm/yyyy' });
    expect(filas[0]).toEqual(enc);
    expect(filas).toHaveLength(3); // el FINALIZADO de la semana pasada ya no sale
    const [cr, er] = [filas[1], filas[2]];
    // El caso de la app: días desde la instalación, estado por sus pasos, avances nuevos antes del comentario viejo, fechas y RI
    expect([cr[0], cr[1], cr[5], cr[12]]).toEqual(['CR1O2026201', '53', 'GESTIÓN EJECUCIÓN', 'RI00099999']);
    expect(cr[8]).toBe('Construcción confirma para la otra semana. Ejecución solicitada 18/9. PTTO aprobado por DELSUR 16/9. PTTO recibido 15/9. PTTO solicitado 10/9.');
    expect([cr[9], cr[10], cr[11]]).toEqual(['10/09/2026', '15/09/2026', '18/09/2026']);
    // El que no está en la app queda igual, sin los días de la fórmula con la fecha vacía
    expect([er[0], er[1], er[2], er[5], er[8]]).toEqual(['ER-0001-26', '', '', 'ELABORACIÓN DE INFORME', 'Caso DGEHM']);
    const resumen = XLSX.utils.sheet_to_json(wb.Sheets['RESUMEN AL 23-09-2026'], { header: 1 });
    expect(resumen).toEqual([['Etiquetas de fila', 'Cuenta de COD SIGET'], ['ELABORACIÓN DE INFORME', 1], ['GESTIÓN EJECUCIÓN', 1], ['Total general', 2]]);
  });

  test('cuadro de CPT DELSUR: se llena el ESTADO y el avance de los casos de la app; los demás quedan y van a "Revisar"', async ({ page }) => {
    const XLSX = require('xlsx-js-style'); const fs = require('fs'); const path = require('path'); const os = require('os');
    const datos = conCampana();
    const c1 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201;
    c1.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    c1.ft = { solucion: { trabajo: 'menor', hitos: { inspeccion: { fecha: '2026-09-02', por: 'A' }, memoEnviado: { fecha: '2026-09-12', por: 'A' } } } };
    datos.analizadores = { ...datos.analizadores, c1: { serie: 'SN-1', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-08-01', fechaRetiro: '2026-08-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-08-09', fechaRegistro: '2026-08-01' } };
    // Cuadro inventado con dos hojas: la más reciente (por la fecha del nombre) es la que se llena
    const enc = ['ITEM', 'TIPO DE CASO', 'SUBTIPO', 'CÓDIGO SIGET-CGD', 'Días sin solución', 'CODIGO MEMO CPT', 'TIPO DE TRABAJO', 'NC', 'NOMBRE', 'DIRECCION', 'ESTADO', 'Avance al 10-09-2026', 'Observación'];
    const wbIn = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wbIn, XLSX.utils.aoa_to_sheet([enc, [1, 'Campaña RT', 'BT', 'CR1O2026201', 53, '', 'MENOR', '111', 'USUARIO 111', 'CALLE 1', '', '', 'Observación de DELSUR'], [2, 'RETE', 'BT', 'RE1X2026999', 10, '', '', '', 'OTRO', '', '', '', '']]), 'Resumen 10-09-2026');
    XLSX.utils.book_append_sheet(wbIn, XLSX.utils.aoa_to_sheet([enc, [1, 'Campaña RT', 'BT', 'CR1O2026201']]), 'Resumen 27-08-2026');
    const archivo = path.join(os.tmpdir(), `cuadro-prueba-${Date.now()}.xlsx`); XLSX.writeFile(wbIn, archivo);
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Control de casos');
    const descarga = page.waitForEvent('download');
    await page.locator('.control input[type=file]').nth(1).setInputFiles(archivo);
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('Cuadro_CPT_DELSUR_Resumen_23-09-2026.xlsx');
    await expect(page.locator('.toast')).toContainText('Cuadro llenado desde "Resumen 10-09-2026": 1 caso con estado y avance; 1 para llenar a mano');
    const wb = XLSX.read(fs.readFileSync(await d.path()), { type: 'buffer' });
    const filas = XLSX.utils.sheet_to_json(wb.Sheets['Resumen 23-09-2026'], { header: 1, defval: '' });
    expect(filas[0][11]).toBe('Avance al 23-09-2026');
    expect([filas[1][3], filas[1][10], filas[1][11], filas[1][12]]).toEqual(['CR1O2026201', 'Aprobación de informe', 'Informe enviado a CPT DELSUR 12/9', 'Observación de DELSUR']);
    expect([filas[2][3], filas[2][10], filas[2][11]]).toEqual(['RE1X2026999', '', '']);
    const rev = XLSX.utils.sheet_to_json(wb.Sheets.Revisar, { header: 1 });
    expect(rev[1]).toEqual(['En el cuadro y no en la app (llenarlos a mano)', 'RE1X2026999']);
  });

  test('seguridad: un código de caso con comillas y código (p. ej. de un Excel importado) no se ejecuta al tocar el caso', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    const k = "CR1O2026201');window.__XSS=1;//";
    datos.campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: { [k]: { codigo: k, nc: '1', nombre: '<img src=x onerror="window.__XSS=2">', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7 } } } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    for (const t of ['ft', 'control', 'dashboard']) {
      await app.ejecutar(t => { switchTab(t); setAreaFiltro('todas'); if (t === 'control') verEtapaControl('todos'); }, t);
      const el = page.locator('[onclick*="__XSS"]');
      await expect(el.first()).toBeAttached(); // el código llega al botón, pero como texto
      await el.first().click({ force: true });
      expect(await page.evaluate(() => window.__XSS || 0)).toBe(0);
      if (await page.locator('.modal-cerrar').count()) await page.locator('.modal-cerrar').first().click();
    }
  });

  test('despacho de remediciones: casos FT de campaña y reclamo, y casos que no estaban en la app', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores,
      r20: { serie: 'SN-300', caso: 'CR1O2026201', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    const c1 = datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201;
    c1.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 };
    c1.mult = { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80 };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Seguimiento FT');
    await app.ejecutar(() => setAreaFiltro('todas'));
    // Caso de una campaña pasada (antes de la app): se registra como caso FT con su plazo desde la medición inicial
    await page.locator('.ftk-mas summary').click(); await page.getByRole('button', { name: 'Caso FT que no está en la app' }).click();
    const form = page.locator('.modal');
    await form.getByRole('button', { name: 'Registrar caso FT' }).click();
    await expect(page.locator('.toast')).toContainText('El código debe ser de un CR');
    const llenar = async (k, v) => { const el = page.locator('#ext-' + k); await el.fill(v); await el.dispatchEvent('change'); };
    await llenar('codigo', 'cr1d2025105');
    await expect(form).toContainText('Caso de campaña');
    await page.locator('#ext-area').selectOption('CPT MT');
    await llenar('febNoPer', '9,4');
    await llenar('inicio', '2025-12-10');
    await llenar('nombre', 'USUARIO ANTIGUO');
    await llenar('nc', '555');
    await llenar('alimentador', 'AL01');
    await llenar('lat', '13.7');
    await llenar('lng', '-89.2');
    await form.getByRole('button', { name: 'Registrar caso FT' }).click();
    const w = await app.escrituras();
    expect(w).toContainEqual(['set', 'campanas/2025-12_CPT-MT/externa', true]);
    const casoExt = w.find(([op, r]) => op === 'set' && r === 'campanas/2025-12_CPT-MT/casos/CR1D2025105')[2];
    expect(casoExt).toMatchObject({ codigo: 'CR1D2025105', tipo: 'CR', nombre: 'USUARIO ANTIGUO', alimentador: 'AL01', lat: 13.7, lng: -89.2,
      externo: { inicio: '2025-12-10' }, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.4 } });
    const cardExt = page.locator('.ft-card', { hasText: 'CR1D2025105' });
    await expect(cardExt).toContainText('Medición inicial (antes de la app) 10/12/2025');
    await expect(cardExt).toContainText('Más de 90 días');
    // Reclamo BT que no se creó: se crea su expediente con la medición inicial hecha fuera de la app
    await page.locator('.ftk-mas summary').click(); await page.getByRole('button', { name: 'Caso FT que no está en la app' }).click();
    await llenar('codigo', 'RE182026301');
    await page.locator('#ext-area').selectOption('CPT BT');
    await llenar('febNoPer', '12');
    await llenar('inicio', '2026-08-03');
    await llenar('nombre', 'USUARIO RECLAMO');
    await llenar('ct', 'DS300');
    await llenar('medidor', 'M-30');
    await form.getByRole('button', { name: 'Registrar caso FT' }).click();
    const exp = (await app.escrituras()).find(([op, r]) => op === 'set' && r === 'reclamos/RE-82026301')[2];
    expect(exp).toMatchObject({ codigo: 'RE182026301', area: 'CPT BT', corte: 'DS300', medidor: 'M-30', ftExterno: { inicio: '2026-08-03', febNoPer: 12 } });
    await expect(page.locator('.ft-card', { hasText: 'RE182026301' })).toContainText('12%');
    // Despacho: los tres FT abiertos sin remedición, con el código de la remedición
    await page.locator('.ftk-mas summary').click(); await page.getByRole('button', { name: /Despacho de remediciones \(3\)/ }).click();
    const modal = page.locator('.modal');
    await expect(modal.locator('.desp-rec')).toHaveCount(3);
    const item = cod => modal.locator('.desp-rec', { hasText: cod });
    await expect(item('CR2O2026201')).toContainText('Remedición de CR1O2026201');
    await item('RE282026301').locator('input[type=checkbox]').check();
    await item('CR2O2026201').locator('input[type=checkbox]').check();
    await modal.getByRole('button', { name: /Revisar despacho \(2 remediciones\)/ }).click();
    await expect(page.locator('.toast')).toContainText('Despacha un área a la vez');
    await item('RE282026301').locator('input[type=checkbox]').uncheck();
    await item('CR2D2025105').locator('input[type=checkbox]').check();
    // MT: el multiplicador se propone del caso; el externo no tiene y se escribe
    const mult = cod => item(cod).locator('input[inputmode=decimal]');
    await expect(mult('CR2O2026201')).not.toHaveValue('');
    await expect(item('CR2D2025105')).toContainText('no tiene multiplicador guardado');
    const libres = await page.locator('#rem-equipos option').evaluateAll(os => os.map(o => o.value));
    for (const [i, cod] of ['CR2O2026201', 'CR2D2025105'].entries()) {
      const f = item(cod).locator('input[type=date]');
      await f.nth(0).fill('2026-09-25'); await f.nth(0).dispatchEvent('change');
      await expect(f.nth(1)).toHaveValue(''); // en campañas no se propone el retiro
      await f.nth(1).fill('2026-10-02'); await f.nth(1).dispatchEvent('change');
      const eq = item(cod).locator('input[list=rem-equipos]');
      await eq.fill(libres[i]); await eq.dispatchEvent('change');
    }
    await mult('CR2D2025105').fill('120'); await mult('CR2D2025105').dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho/ }).click();
    await expect(app$(page)).toContainText('CR2D2025105');
    const filas = await page.evaluate(async () => (await import('/js/state.js')).state.cargaData.map(f => [f.caso, f.multiplicador, f.status]));
    expect(filas.find(f => f[0] === 'CR2D2025105')).toEqual(['CR2D2025105', '120', 'ok']);
    await page.getByRole('button', { name: 'Despachar 2 equipos' }).click();
    const inst = (await app.escrituras()).filter(([op, ruta]) => op === 'push' && ruta === 'analizadores').map(e => e[2]);
    expect(inst.map(i => i.caso).sort()).toEqual(['CR2D2025105', 'CR2O2026201']);
    expect(inst.find(i => i.caso === 'CR2D2025105')).toMatchObject({ lugar: 'USUARIO ANTIGUO', fechaInstalacion: '2026-09-25', fechaRetiro: '2026-10-02', areaBeneficiaria: 'CPT MT', lat: '13.7' });
    await page.locator('.modal-overlay').evaluateAll(ms => ms.forEach(m => m.remove())); // memo
    // El seguimiento detecta solo la remedición; queda la del reclamo BT, con el retiro al 8.º día y solo el usuario
    await nav(page, 'Seguimiento FT');
    await expect(page.locator('.ft-card', { hasText: 'CR1D2025105' })).toContainText('Remedición CR2D2025105 en campo');
    await page.locator('.ftk-mas summary').click(); await page.getByRole('button', { name: /Despacho de remediciones \(1\)/ }).click();
    await item('RE282026301').locator('input[type=checkbox]').check();
    const f = item('RE282026301').locator('input[type=date]');
    await f.nth(0).fill('2026-09-26'); await f.nth(0).dispatchEvent('change');
    await expect(f.nth(1)).toHaveValue('2026-10-04');
    await expect(item('RE282026301').locator('input[inputmode=decimal]')).toHaveCount(0);
    const eq = item('RE282026301').locator('input[list=rem-equipos]');
    const libres2 = await page.locator('#rem-equipos option').evaluateAll(os => os.map(o => o.value));
    await eq.fill(libres2[0]); await eq.dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho \(1 remedición\)/ }).click();
    await page.getByRole('button', { name: 'Despachar 1 equipo' }).click();
    const bt = (await app.escrituras()).filter(([op, ruta]) => op === 'push' && ruta === 'analizadores').map(e => e[2]).at(-1);
    expect(bt).toMatchObject({ caso: 'RE282026301', lugar: 'USUARIO RECLAMO', notas: 'DS300', areaBeneficiaria: 'CPT BT', fechaRetiro: '2026-10-04' });
    expect(bt.reclamo).toBeUndefined();
    // El expediente: la medición inicial "medida antes de la app" y la remedición ligada sola
    const r = await page.evaluate(async () => {
      const { listaExpedientes, reclamosParaDespacho } = await import('/js/domain/expedientes.js');
      const { state } = await import('/js/state.js');
      const e = listaExpedientes(state.reclamos, state.records, '2026-09-23').find(x => x.id === 'RE-82026301');
      return { etapas: e.resumen.mediciones.map(m => `${m.codigo}:${m.etapa}`), ft: { inicio: e.resumen.ft.inicio, rem: e.resumen.ft.remedicionInstalada?.codigo }, despacho: reclamosParaDespacho([e]).length };
    });
    expect(r).toEqual({ etapas: ['RE182026301:externa', 'RE282026301:programada'], ft: { inicio: '2026-08-03', rem: 'RE282026301' }, despacho: 0 });
  });

  test('seguimiento FT: subir al sistema, Resumen punto medido y fotos de los trabajos para la remedición', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores, r20: { serie: 'SN-300', caso: 'CR1O2026201', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.resultado = { medicion: 'valida', tolerancia: 'fuera' };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.ft = { aviso: { fecha: '2026-09-20', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // En Inicio, hasta marcarlos
    // En Inicio, el caso FT va primero con el paso que sigue (el aviso ya está: toca subirlo al sistema)
    const ftInicio = page.locator('.ini-prioridades .ft-caso', { hasText: 'CR1O2026201' });
    await expect(ftInicio.locator('.ft-sig')).toContainText('Subir el caso al sistema');
    await expect(ftInicio.locator('.ft-pasos')).toHaveText('Aviso');
    await nav(page, 'Seguimiento FT');
    const card = page.locator('.card', { hasText: 'CR1O2026201' });
    await expect(card).toContainText('Falta subir al sistema');
    await expect(card).toContainText('Falta enviar Resumen punto medido');
    await card.click();
    const modal = page.locator('.cft');
    await modal.getByRole('button', { name: 'Marcar caso subido al sistema' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/sistema', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(modal.locator('.cft-sigue')).toContainText('la gráfica que genera el sistema');
    await modal.getByRole('button', { name: 'Marcar Resumen punto medido enviado' }).click();
    expect((await app.escrituras()).at(-1)[1]).toBe('campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/resumen');
    await expect(modal.locator('[data-paso="resumen"]')).toContainText('23/9');
    await expect(modal.locator('[data-paso="resumen"]')).toContainText('David García');
    await app.ejecutar(() => cerrarFT());
    await expect(card).not.toContainText('Falta subir al sistema');
    // Al registrar la remedición (CR2…), el recordatorio de las fotos aparece mientras se escribe el código
    await app.ejecutar(() => newInstallFromDash());
    const codigo = page.getByPlaceholder('Ej: CR1D2025201');
    await codigo.fill('CR1O2026202');
    await expect(page.locator('#aviso-remedicion')).toBeEmpty();
    await codigo.fill('CR2O2026201');
    await expect(page.locator('#aviso-remedicion')).toContainText('Remedición del caso FT CR1O2026201');
    await expect(page.locator('#aviso-remedicion .aviso-fotos')).toContainText('MEMOS');
    // Marcadas las fotos en el seguimiento, ya no insiste
    await app.ejecutar(() => { abrirFT('2026-10_CPT-MT', 'CR1O2026201'); });
    await verPaso(modal, 'fotos');
    await modal.locator('[data-paso="fotos"]').getByRole('button', { name: 'Marcar', exact: true }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'campanas/2026-10_CPT-MT/casos/CR1O2026201/ft/fotos', { fecha: '2026-09-23', por: 'David García' }]);
    await expect(modal.locator('[data-paso="fotos"]')).toContainText('23/9');
  });

  test('Inicio y aviso al abrir: los casos FT van primero, con las fotos de los trabajos cuando ya hay remedición', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores,
      r20: { serie: 'SN-300', caso: 'CR1O2026201', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'CPT MT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' },
      r21: { serie: 'SN-301', caso: 'CR2O2026201', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-24', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-20' } };
    const f = { fecha: '2026-09-10', por: 'David García' };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { resultado: { medicion: 'valida', tolerancia: 'fuera' }, ft: { aviso: f, sistema: f, resumen: f, ruta: 'Transferencia de alimentador' } });
    app = await abrirApp(page, { datos });
    // Aviso al abrir: primero el caso FT con su paso, después los retiros
    const aviso = page.locator('.aviso-inicio');
    await expect(aviso).toContainText('Antes de empezar');
    await expect(aviso.locator('.aviso-inicio-sec').first()).toHaveText('Casos FT: lo primero');
    await expect(aviso.locator('.aviso-inicio-fila.ft')).toContainText('Tomar fotos de los trabajos y subirlas a MEMOS');
    await expect(aviso).toContainText('Retiros');
    await aviso.getByRole('button', { name: 'Cerrar' }).click();
    // En Inicio la remedición ya está en campo: las fotos son el siguiente paso y va marcado como urgente
    const caso = page.locator('.ft-caso', { hasText: 'CR1O2026201' });
    await expect(caso).toHaveClass(/urgente/);
    await expect(caso.locator('.ft-sig')).toContainText('Tomar fotos de los trabajos y subirlas a MEMOS');
    await expect(caso.locator('.ft-sig')).toContainText('La remedición CR2O2026201 ya está en campo');
    await expect(caso.locator('.ft-pasos')).toHaveText('Remedición y cierre');
    await expect(caso.locator('.ft-pasos i.ok')).toHaveCount(3);
  });

  test('informes: el conteo es solo de reclamos (remedición: 8 días); la remedición de un caso FT no lleva informe', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores,
      r20: { serie: 'SN-300', caso: 'CR1O2026201', fechaInstalacion: '2026-08-01', fechaRetiro: '2026-08-09', areaInstalacion: 'CPT MT', retirado: true, fechaRetiroReal: '2026-08-09', fechaRegistro: '2026-08-01' },
      r21: { serie: 'SN-301', caso: 'CR2O2026201', lugar: 'X', fechaInstalacion: '2026-09-12', fechaRetiro: '2026-09-23', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-12' },
      r22: { serie: 'SN-302', caso: 'RE292026456', lugar: 'Y', fechaInstalacion: '2026-09-15', fechaRetiro: '2026-09-23', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-15' },
      r23: { serie: 'SN-303', caso: 'RE242026905', lugar: 'Z', fechaInstalacion: '2026-09-15', fechaRetiro: '2026-09-23', areaInstalacion: 'CPT BT', fechaRegistro: '2026-09-15' } };
    datos.reclamos['RE-42026905'] = { codigo: 'RE142026905', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-06-01', ftExterno: { inicio: '2026-06-10' } };
    const f = { fecha: '2026-08-10', por: 'David García' };
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { resultado: { medicion: 'valida', tolerancia: 'fuera' }, ft: { aviso: f, sistema: f, resumen: f, ruta: 'Transferencia de alimentador', fotos: f } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    const retirar = async id => {
      await app.ejecutar(id => { switchTab('instalaciones'); openRetiroModal(id); }, id);
      await page.getByRole('button', { name: 'Sin problemas' }).click();
      await page.getByRole('button', { name: 'Sí', exact: true }).click();
      await page.getByText('Confirmar retiro').click();
    };
    // La remedición del caso FT: retiro normal, sin conteo de informe
    await retirar('r21');
    await expect(page.locator('.toast')).toHaveText('Equipo marcado como retirado');
    // El reclamo: empieza el conteo de 8 días
    await retirar('r22');
    await expect(page.locator('.toast')).toContainText('Empieza el conteo: 8 días para entregar el informe (vence el 01/10/2026)');
    // La remedición de un FT de BT no lleva informe: sin conteo
    await retirar('r23');
    await expect(page.locator('.toast')).toHaveText('Retirado. Sigue analizar la remedición');
    await nav(page, 'Inicio');
    await expect(page.locator('.inf-caso', { hasText: 'RE292026456' })).toContainText('Quedan 8 días');
    await expect(page.locator('.inf-caso', { hasText: 'CR2O2026201' })).toHaveCount(0);
    // En el caso FT solo cuenta el plazo de 90 días; con la remedición retirada sigue confirmar si se normalizó
    const caso = page.locator('.ft-caso', { hasText: 'CR1O2026201' });
    await expect(caso).toContainText('de 90');
    await expect(caso.locator('.ft-sig')).toContainText('Revisar la remedición: ¿se normalizó?');
    await expect(caso.locator('.ft-pasos')).toHaveText('Remedición y cierre');
  });

  test('caso FT de campaña BT: botón Estudio en el seguimiento, guardado en ft/estudio (Fase 3)', async ({ page }) => {
    const datos = conCampanaBT();
    datos.analizadores = { ...datos.analizadores, r30: { serie: 'SN-300', caso: 'CR1O2026001', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.1 }, tipoInstalacion: 'MONOFÁSICO', urbanidad: 'R' });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await page.locator('.ft-caso', { hasText: 'CR1O2026001' }).click();
    await expect(page.locator('.cft')).toContainText('CPT BT');
    await page.getByRole('button', { name: /^Estudio/ }).click();
    await expect(page.locator('.est .cft-tit')).toContainText('EstudioCR1O2026001');
    await expect(page.locator('#est-trafo-caso')).toHaveValue('CT9');
    await page.locator('.est').getByRole('button', { name: 'Transformador' }).click();
    await expect(page.locator('.est-punto')).toHaveCount(1);
    const est = await page.evaluate(() => window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft.estudio);
    expect(est.trafoCaso).toBe('CT9');
    expect(Object.values(est.puntos)[0]).toMatchObject({ rol: 'transformador', nombre: 'CT9', urbanidad: 'R', fases: 2 });
    // El usuario toma del caso el tipo de instalación (monofásico) y la urbanidad (rural)
    await page.locator('.est').getByRole('button', { name: 'Usuario' }).click();
    await expect(page.locator('.est-punto')).toHaveCount(2);
    const puntos = await page.evaluate(() => Object.values(window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft.estudio.puntos));
    expect(puntos.find(p => p.rol === 'usuario')).toMatchObject({ fases: 1, urbanidad: 'R' });
  });

  test('remedición de un caso FT de campaña: se analiza el TXT con los criterios de Resultados y solo se sugiere "se normalizó"', async ({ page }) => {
    // TXT de BT de 7 días a 15 min (672 registros, 74 columnas), dos fases; u(i): tensión del registro i
    const txtRem = u => {
      const enc = ['Fecha y Hora'];
      for (const p of [1, 2, 3]) enc.push(`U${p}Max [V]`, `U${p} [V]`, `U${p}Min [V]`);
      for (const p of [1, 2, 3]) enc.push(`I${p}Max [A]`, `I${p} [A]`, `I${p}Min [A]`);
      while (enc.length < 71) enc.push(`Otra${enc.length} [x]`);
      enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]');
      const z = n => String(n).padStart(2, '0');
      const filas = [enc.join(',')];
      for (let i = 0; i < 672; i++) {
        const d = new Date(Date.UTC(2026, 10, 2) + i * 900000); const v = u(i);
        const f = [`${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:00`, v + 1, v, v - 1, v + 1, v, v - 1, 0, 0, 0];
        while (f.length < 71) f.push(0);
        f.push(0.5, 0.5, 0); filas.push(f.join(','));
      }
      return filas.join('\r\n');
    };
    const datos = conCampanaBT();
    datos.analizadores = { ...datos.analizadores, r30: { serie: 'SN-300', caso: 'CR1O2026001', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { tipoInstalacion: 'BIFASICO', urbanidad: 'U', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.1 } });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await page.locator('.ft-caso', { hasText: 'CR1O2026001' }).click();
    const modal = page.locator('.cft');
    await verPaso(modal, 'normalizado');
    await expect(modal.locator('.rem-analisis')).toContainText('Sube el TXT de la remedición');
    // Remedición con 120 V y 20 registros a 110 V (2.98 % < 5 %): válida y DT → sugiere "Sí, se normalizó"
    await modal.locator('.rem-analisis input[type=file]').setInputFiles({ name: 'CR2O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(txtRem(i => (i < 20 ? 110 : 120))) });
    await expect(modal.locator('.rem-datos')).toContainText('FebNoPer 2.98 %');
    await expect(modal.locator('.rem-datos')).toContainText('Registros 672');
    await expect(modal.locator('.rem-datos .tg')).toHaveText('DT');
    await expect(modal.locator('.rem-analisis')).toContainText('Sugerencia: Sí, se normalizó');
    await expect(modal.locator('.rem-analisis .graf-svg')).toHaveCount(1);
    await expect(modal.getByRole('button', { name: 'Sí, se normalizó' })).toHaveClass(/sugerido/);
    // No se marca solo: el caso sigue abierto hasta confirmarlo
    let ft = await page.evaluate(() => window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft);
    expect(ft.remedicion).toMatchObject({ codigo: 'CR2O2026001', fecha: '2026-11-02', analisis: { medicion: 'valida', febNoPer: 2.98, tolerancia: 'dentro', registros: 672 } });
    expect(ft.remedicion.normalizado).toBeUndefined();
    expect(await page.evaluate(() => Object.keys(window.__DB__.archivosRemedicion['2026-10_CPT-BT']))).toEqual(['CR1O2026001']);
    await modal.getByRole('button', { name: 'Sí, se normalizó' }).click();
    await expect(modal).toContainText('El voltaje se normalizó. Falta el correo de cierre');
    // Con una remedición FT la sugerencia es "No"
    await modal.locator('.rem-analisis input[type=file]').setInputFiles({ name: 'CR2O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(txtRem(i => (i < 100 ? 110 : 120))) });
    await expect(modal.locator('.rem-datos .tg')).toHaveText('FT');
    await expect(modal.locator('.rem-analisis')).toContainText('Sugerencia: No se normalizó');
    await expect(modal.getByRole('button', { name: 'No', exact: true })).toHaveClass(/sugerido/);
    // Al volver a abrir, la gráfica se lee del TXT guardado
    await app.ejecutar(() => cerrarFT());
    await app.ejecutar(() => abrirFT('2026-10_CPT-BT', 'CR1O2026001'));
    await verPaso(modal, 'normalizado');
    await modal.getByRole('button', { name: 'Ver gráfica de tensión' }).click();
    await expect(modal.locator('.rem-analisis .graf-svg')).toHaveCount(1);
    // Dominio: sugerencia
    const s = await page.evaluate(async () => { const f = await import('/js/domain/ft.js'); return [f.sugerenciaNormalizado({ medicion: 'valida', tolerancia: 'dentro' }), f.sugerenciaNormalizado({ medicion: 'valida', tolerancia: 'fuera' }), f.sugerenciaNormalizado({ medicion: 'fallida' }), f.sugerenciaNormalizado(null)]; });
    expect(s).toEqual([true, false, null, null]);
  });

  test('cierre del estudio: el cuadro Antes y después con la medición inicial del usuario y la remedición', async ({ page }) => {
    const datos = conCampanaBT();
    datos.analizadores = { ...datos.analizadores, r30: { serie: 'SN-300', caso: 'CR1O2026001', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    const gz = t => require('zlib').gzipSync(Buffer.from(t)).toString('base64');
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 100 }, ft: {
      remedicion: { codigo: 'CR2O2026001', fecha: '2026-11-02', analisis: { archivo: 'CR2O2026001', medicion: 'valida', febNoPer: 0, tolerancia: 'dentro', registros: 144 } },
      estudio: { trafoCaso: 'CT9', puntos: { u1: { rol: 'usuario', nombre: 'Usuario', fases: 2, urbanidad: 'U', archivo: 'CR1O2026001.txt', orden: 1 } }, memo: { codigo: 'CPT I-010-2026', region: '4', alimentador: 'AL124-23.2KV' } } } });
    datos.archivosEstudio = { '2026-10_CPT-BT': { CR1O2026001: { u1: { nombre: 'CR1O2026001.txt', gz: gz(txtBT({ u: () => 105 })) } } } };
    datos.archivosRemedicion = { '2026-10_CPT-BT': { CR1O2026001: { nombre: 'CR2O2026001.txt', gz: gz(txtBT({ u: () => 121, i1: 40 })) } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await page.locator('.ft-caso', { hasText: 'CR1O2026001' }).click();
    await page.getByRole('button', { name: /^Estudio/ }).click();
    const tabla = page.locator('.cierre-ad'); const fila = t => tabla.locator('tr', { hasText: t });
    await expect(fila('FEBNOPER')).toHaveText('FEBNOPER100.00%0.00%−100.00 puntos');
    await expect(fila('Tensión promedio')).toHaveText('Tensión promedio105.0 V, 105.0 V121.0 V, 121.0 V+16.0 V, +16.0 V');
    await expect(fila('Corriente promedio')).toHaveText('Corriente promedio30.0 A, 30.0 A24.0 A, 30.0 A−6.0 A, +0.0 A');
    await expect(fila('Estado')).toHaveText('EstadoFTDT');
  });

  test('previsto contra medido: la regla en el cierre del estudio, se guarda solo y el marcador compara los casos de antes', async ({ page }) => {
    const FOTO = process.env.FOTOS; const foto = async (n, loc = page) => { if (FOTO) { await page.waitForTimeout(400); await loc.screenshot({ path: `${FOTO}/pv-${n}.png` }); } };
    const datos = conCampanaBT(); const gz = t => require('zlib').gzipSync(Buffer.from(t)).toString('base64'); const casos = datos.campanas['2026-10_CPT-BT'].casos; const base = casos.CR1O2026001;
    const tap = { red: '13.2kv', placas: ['8001', '7810', '7620', '7430', '7240'], actual: '3' };
    const pon = (id, u, u2, cierre, arreglo = null, conTXT = true) => {
      casos[id] = { ...base, codigo: id, nombre: `USUARIO ${id.slice(-1)}`, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 20 }, ft: { solucion: { hitos: {}, ...(arreglo ? { arreglo } : {}) }, remedicion: { codigo: id.replace('CR1', 'CR2'), fecha: '2026-11-02', analisis: { archivo: 'x', medicion: 'valida', febNoPer: 0, tolerancia: 'dentro', registros: 144 } },
        estudio: { trafoCaso: `DS90010${id.slice(-1)}`, tap, cierre, puntos: { u1: { rol: 'usuario', nombre: 'Usuario', fases: 2, urbanidad: 'U', archivo: 'a.txt', orden: 1 } } } } };
      ((datos.archivosEstudio ??= {})['2026-10_CPT-BT'] ??= {})[id] = conTXT ? { u1: { nombre: 'a.txt', gz: gz(txtBT({ u })) } } : {}; ((datos.archivosRemedicion ??= {})['2026-10_CPT-BT'] ??= {})[id] = { nombre: 'b.txt', gz: gz(txtBT({ u: u2 })) };
    };
    const inicial = i => (i % 5 ? 115 : 108); // con TAP 5 (+5.2 %) queda dentro
    pon('CR1O2026001', inicial, i => (i % 5 ? 119 : 113), { tapFinal: 'TAP 5' }); pon('CR1O2026002', inicial, i => (i % 5 ? 117 : 109), null); pon('CR1O2026003', inicial, () => 121, { tapFinal: '5' }, { tipo: 'fondo', hecho: ['tap', 'balance'], fecha: '2026-10-20', por: 'David' });
    pon('CR1O2026004', inicial, () => 121, { tapFinal: '3' }); pon('CR1O2026005', inicial, () => 121, { tapFinal: '5' }, null, false); // el TAP no cambió; sin el TXT
    await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { usuario: 'Francisco Chulo', datos }); await cerrarAlerta(page); await page.evaluate(() => { switchTab('ft'); abrirPrevisto('2026-10_CPT-BT', 'CR1O2026001'); });
    const caja = page.locator('.est-previsto'); await expect(caja).toContainText('La simulación acertó. Con el cambio de TAP 3 a TAP 5 (2 pasos) se esperaba dentro de tolerancia y salió dentro.'); await expect(caja.locator('.prv-l')).toHaveText('Antes20.1 %Previsto0.0 %Medido0.0 %');
    await expect(caja.locator('tbody tr')).toHaveText(['1107.0112.6112.0−0.6 V', '2107.0112.6112.0−0.6 V']); await expect(caja.locator('td.mal')).toHaveCount(2); await expect(caja).not.toContainText('También se hizo'); await foto('regla', caja);
    const guardado = id => page.evaluate(i => window.__DB__.campanas['2026-10_CPT-BT'].casos[i].ft.estudio.previsto || null, id); await expect.poll(() => guardado('CR1O2026001')).toEqual({ de: '3', a: '5', propuesta: false, antes: 20.14, previsto: 0, medido: 0, dif: -1.76, codigo: 'CR2O2026001' });
    // El marcador: los demás se comparan de una vez; el del TAP sin cambio no se ofrece y el que no tiene TXT se dice
    await caja.getByRole('button', { name: 'Ver todos los casos' }).click(); const m = page.locator('.prv-m'); await expect(m.locator('.prv-cab')).toContainText('1 de 1'); await expect(m.locator('.prv-falta')).toContainText('Hay 3 casos más'); await m.getByRole('button', { name: 'Comparar esos casos' }).click();
    await expect(m.locator('.prv-cab')).toContainText('1 de 2'); await expect(page.locator('.toast')).toContainText('2 casos comparados. 1 sin comparar'); await expect(m.locator('.prv-falta')).toHaveCount(0); const fila = t => m.locator('.prv-f', { hasText: t });
    await expect(fila('DS900102')).toContainText('0.0 %'); await expect(fila('DS900102')).toContainText('20.1 %'); await expect(fila('DS900102')).toContainText('No alcanzó'); await expect(fila('DS900103')).toContainText('También: balanceo de cargas'); await expect(m).toContainText('En el que falló, el voltaje medido salió más bajo que el previsto.'); await foto('marcador');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.setViewportSize({ width: 1360, height: 860 }); await foto('marcador-pc');
    await fila('DS900103').click(); await expect(caja).toContainText('También se hizo: balanceo de cargas.'); await foto('regla-pc'); await page.locator('.back-btn').click(); await expect(m).toBeVisible(); expect(await guardado('CR1O2026004')).toBe(null); expect(app.errores).toEqual([]);
  });

  test('cierre de un caso FT: sin memo ni código, con el correo del Resumen punto medido y los trabajos que se hicieron', async ({ page }) => {
    const datos = conCampanaBT(); const casos = datos.campanas['2026-10_CPT-BT'].casos;
    datos.analizadores = { ...datos.analizadores, r30: { serie: 'SN-300', caso: 'CR1O2026001', lugar: 'X', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', retirado: true, fechaRetiroReal: '2026-09-09', fechaRegistro: '2026-09-01' } };
    const ft = (febNoPer, tolerancia) => ({ remedicion: { codigo: 'CR2O2026001', fecha: '2026-11-02', analisis: { archivo: 'CR2O2026001', medicion: 'valida', febNoPer, tolerancia, registros: 672 } },
      estudio: { trafoCaso: 'CT9', memo: { codigo: 'CPT I-010-2026', region: '4', alimentador: 'AL124-23.2KV', extras: 'Cambio de unidad de 15 KVA dañada en CT9' } } });
    const fuera = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9.1 }; Object.assign(casos.CR1O2026001, { resultado: fuera, ft: ft(2.98, 'dentro') });
    casos.CR1O2026007 = { ...casos.CR1O2026001, codigo: 'CR1O2026007', nombre: 'SIGUE FUERA', ft: ft(8.5, 'fuera') };
    datos.config = { ...datos.config, memoBT: { ultimos: { 2026: 10 } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('ft'); abrirFT('2026-10_CPT-BT', 'CR1O2026001'); });
    await page.getByRole('button', { name: /^Estudio/ }).click();
    const bloque = page.locator('.est-cierre'); const v = page.locator('.modal.correo-ft'); const ver = () => page.evaluate(() => window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft);
    await expect(page.locator('.est').getByRole('tab', { name: 'Cierre' })).toHaveAttribute('aria-selected', 'true'); // ya remedido, entra al cierre
    await expect(bloque.locator('.rem-datos')).toContainText('RemediciónCR2O2026001'); await expect(bloque.locator('.rem-datos .pil')).toHaveText('DT');
    await expect(bloque).not.toContainText('CPT I-'); await expect(bloque.getByRole('button', { name: /Descargar/ })).toHaveCount(0); // ni código ni Word
    // El correo lleva el Resumen punto medido de la remedición; al enviarlo queda marcado en el caso
    await bloque.getByRole('button', { name: 'Preparar correo' }).click();
    await expect(v.locator('.modal-titulo')).toHaveText('Cierre del caso'); await expect(v.locator('#correo-paso-asunto')).toHaveValue('Cierre del caso CR1O2026001, dentro de tolerancia');
    await expect(v.locator('#correo-paso-texto')).toHaveValue('Buenos días estimados.\n\nLes informo que la remedición CR2O2026001 se encuentra dentro de tolerancia, con un FebNoPer de 2.98%. La medición inicial CR1O2026001 había resultado fuera de tolerancia con 9.10%.\n\nAdjunto el Resumen punto medido de la remedición.'); await expect(v.locator('.aviso')).toHaveCount(0);
    await v.getByRole('button', { name: 'Ya lo envié' }).click(); expect((await ver()).solucion.hitos.correoDT).toEqual({ fecha: '2026-09-23', por: 'Francisco Chulo' });
    await expect(bloque.locator('.eqf-t .pil')).toHaveText('Enviado el 23/09/2026'); await expect(bloque.getByRole('button', { name: 'Ver el correo' })).toBeVisible();
    // Trabajos: se traen las recomendaciones del memo CPT I y se completan con la orden de trabajo y la fecha
    await bloque.getByRole('button', { name: 'Traer las recomendaciones del memo CPT I' }).click();
    await expect(bloque.locator('.ct-texto')).toHaveValue('Cambio de unidad de 15 KVA dañada en CT9');
    await bloque.locator('.ct-wo').fill('WO-735955'); await bloque.locator('.ct-wo').press('Tab');
    await bloque.locator('.ct-fecha').fill('2026-10-17'); await bloque.locator('.ct-fecha').press('Tab');
    await page.locator('#cierre-unidad').fill('15'); await page.locator('#cierre-unidad').press('Tab');
    await page.locator('#cierre-tap').fill('3'); await page.locator('#cierre-tap').press('Tab');
    const { cierre } = (await ver()).estudio; expect(Object.keys(cierre).sort()).toEqual(['tapFinal', 'trabajos', 'unidadNueva']); expect(cierre).toMatchObject({ tapFinal: '3', unidadNueva: '15' });
    expect(Object.values(cierre.trabajos)).toMatchObject([{ texto: 'Cambio de unidad de 15 KVA dañada en CT9', wo: 'WO-735955', fecha: '2026-10-17' }]); expect(await page.evaluate(() => window.__DB__.config.memoBT.ultimos)).toEqual({ 2026: 10 }); // no gasta número
    // Si la remedición sigue fuera, no hay correo que mandar; desde el caso sale el aviso
    await page.evaluate(() => estudioCasoFT('2026-10_CPT-BT', 'CR1O2026007', 'cierre')); await expect(bloque.locator('.cft-av.rojo')).toHaveText('Salió fuera de tolerancia: el caso no se puede cerrar todavía.'); await expect(bloque.getByRole('button', { name: /correo/i })).toHaveCount(0);
    await page.evaluate(() => abrirCorreoPaso('2026-10_CPT-BT', 'CR1O2026007', 'correoDT')); await expect(v.locator('.aviso-rojo')).toContainText('La remedición CR2O2026001 salió fuera de tolerancia'); await v.getByRole('button', { name: '✕' }).click();
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.campanas['2026-10_CPT-BT'].casos.CR1O2026001.ft.remedicion.analisis.medicion = 'novalida'; abrirCorreoPaso('2026-10_CPT-BT', 'CR1O2026001', 'correoDT'); });
    await expect(v.locator('.aviso-rojo')).toHaveText('La remedición CR2O2026001 no es una medición válida: revísala antes de enviar este correo.'); await v.getByRole('button', { name: '✕' }).click();
    const rem = await page.evaluate(async () => (await import('/js/domain/cierre-caso.js')).remedicionDeCampana({ codigo: 'CR2X', analisis: { medicion: 'valida', febNoPer: 8.5, tolerancia: 'fuera' } }));
    expect(rem).toEqual({ codigo: 'CR2X', fecha: '', febNoPer: 8.5, dt: false, valida: true });
  });

  test('seguimiento FT: pasados los 90 días queda vencido', async ({ page }) => {
    const datos = conCampana();
    datos.analizadores = { ...datos.analizadores, r20: { serie: 'SN-300', caso: 'CR1O2026201', fechaInstalacion: '2026-06-01', fechaRetiro: '2026-06-09', areaInstalacion: 'CPT MT', retirado: true, fechaRetiroReal: '2026-06-09', fechaRegistro: '2026-06-01' } };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.resultado = { medicion: 'valida', tolerancia: 'fuera' };
    datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201.ft = { aviso: { fecha: '2026-06-20', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await expect(page.locator('.ft-caso', { hasText: 'CR1O2026201' })).toContainText('Plazo vencido');
    await nav(page, 'Seguimiento FT');
    await expect(page.locator('.card', { hasText: 'CR1O2026201' })).toContainText('Más de 90 días: se penalizan los 90 días y la compensación sigue');
  });

  // TXT de prueba con el formato de ECAMEC: fecha + U1/U2/U3 + columnas de relleno
  const hacerTXT = ({ n = 700, paso = 15, columnas = 74, v = () => [13200, 13200, 13200], saltos = [] } = {}) => {
    const enc = ['Fecha/Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', ...Array.from({ length: columnas - 4 }, (_, i) => 'C' + (i + 5))];
    const lineas = ['\ufeff' + enc.join(',')];
    let t = Date.UTC(2026, 9, 1, 8, 0, 0);
    const f = x => String(x).padStart(2, '0');
    for (let i = 0; i < n; i++) {
      const d = new Date(t);
      const [a, b, c] = v(i);
      lineas.push([`${f(d.getUTCDate())}/${f(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${f(d.getUTCHours())}:${f(d.getUTCMinutes())}:00`, a, b, c, ...Array(columnas - 4).fill('1')].join(','));
      t += (saltos.includes(i) ? paso * 2 : paso) * 60000;
    }
    return lineas.join('\r\n');
  };

  test('planillas del contratista: horas contra el TXT, recorte, energía (lecturas × X), correcciones y tabla para DELSUR', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = conCampanaBT();
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos, excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    // TXT de 20 registros cada 15 min: 01/10/2026 08:00 a 12:45
    const txt = hacerTXT({ n: 20, v: () => [120, 120, 0] });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([
      { name: 'CR1O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) }, { name: 'CR1O2026002.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) }]);
    await page.getByRole('button', { name: 'Guardar resultados' }).click();
    // Excel del contratista (datos inventados): el 001 instalado después del primer registro y retirado antes del último;
    // el 002 cuadra en horas pero la observación no trae la X
    const filas = [
      ['CAMPAÑA', 'NÚMERO DGEHM', 'ID DE USUARIO', 'N° DE EQUIPO', 'NOMBRE DE USUARIO', 'DIRECCIÓN', 'MUNICIPIO', 'FECHA DE INSTALACIÓN', 'HORA DE INSTALACIÓN', 'FECHA DE RETIRO', 'HORA DE RETIRO', 'TRANSFORMADOR DS', 'MEDIDOR', 'TIPO M / T / M2 USUARIO', 'LECTURA INICIAL (kWh)', 'LECTURA FINAL (kWh)', 'OBSERVACIÓN INSTALACIÓN USUARIO'],
      ['Regulación (CR)', 'CR1O2026001', '901', 'SN 105', 'USUARIO 901', 'X', 'Y', '01/10/2026', '8:10', '01/10/2026', '12:30', 'CT9', 'M-9', 'T', 48000, 50000, 'LEC (1) 100 - 200 - 300 X80'],
      ['Regulación (CR)', 'CR1O2026002', '902', 'SN-106', 'USUARIO 902', 'X', 'Y', '01/10/2026', '7:55', '01/10/2026', '12:50', 'CT8', 'M-8', 'M', 60, 70, 'Lectura 10 + 20 + 30'],
    ];
    const libro = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), 'Instalaciones');
    await (await enArchivos(page, 'Planillas del contratista')).click();
    const modal = page.locator('.pc-modal');
    await modal.locator('input[type=file]').setInputFiles({ name: 'Planillas-instaladas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(libro, { type: 'buffer', bookType: 'xlsx' }) });
    await expect(modal.locator('.pc-tabla')).toBeVisible();
    const guardado = (await app.escrituras()).find(([op, r]) => op === 'set' && r === 'campanas/2026-10_CPT-BT/planillasContratista')[2];
    expect(guardado.filas.CR1O2026001).toMatchObject({ fInst: '2026-10-01', hInst: '08:10', fRet: '2026-10-01', hRet: '12:30', lecturas: [100, 200, 300], x: 80 });
    const fila = cod => modal.locator('tr', { hasText: cod }).first();
    const detalle = cod => fila(cod).locator('xpath=following-sibling::tr[1]');
    await expect(fila('CR1O2026001')).toContainText('Corregir');
    await expect(detalle('CR1O2026001')).toContainText('Instalación 08:10 del 01/10/2026, pero el TXT empieza 01/10/2026 08:00: la hora anotada tiene que ser antes');
    await expect(detalle('CR1O2026001')).toContainText('Retiro 12:30 del 01/10/2026, pero el TXT termina 01/10/2026 12:45: la hora anotada tiene que ser después');
    await expect(detalle('CR1O2026001')).toContainText('quitar 1 registro al inicio y 2 al final (quedan 17 de 20)');
    await expect(fila('CR1O2026001')).toContainText('48000'); // (100 + 200 + 300) × 80
    await expect(detalle('CR1O2026002')).toContainText('no la X del medidor');
    // La planilla no se corrige: se recorta el TXT y vuelve a cuadrar
    await modal.getByRole('button', { name: 'Recortar los TXT (1)' }).click();
    await expect(fila('CR1O2026001')).toContainText('Lista');
    await expect(fila('CR1O2026001')).toContainText('TXT recortado (−1 / −2)');
    // Lo mal digitado sí: la X del 002
    await page.locator('#pc-CR1O2026002-x').fill('1'); await page.locator('#pc-CR1O2026002-x').dispatchEvent('change');
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'campanas/2026-10_CPT-BT/planillasContratista/correcciones', { CR1O2026002: { x: '1' } }]);
    await expect(fila('CR1O2026002')).toContainText('Lista');
    // Tabla para copiar al sistema de DELSUR (dd/mm/aaaa hh:mm y energías calculadas)
    await page.evaluate(() => { navigator.clipboard.writeText = async t => { window.__copiado = t; }; });
    await modal.getByRole('button', { name: 'Copiar tabla para DELSUR' }).click();
    const copiado = await (await page.waitForFunction(() => window.__copiado)).jsonValue();
    expect(copiado.split('\n')).toEqual(['Código\tInstalación\tRetiro\tEnergía inicial (kWh)\tEnergía final (kWh)',
      'CR1O2026001\t01/10/2026 08:10\t01/10/2026 12:30\t48000\t50000', 'CR1O2026002\t01/10/2026 07:55\t01/10/2026 12:50\t60\t70']);
    // Los TXT listos para DELSUR en un solo ZIP, por carpetas: el recortado va sin los registros de fuera
    const bajada = page.waitForEvent('download'); await modal.getByRole('button', { name: /Bajar TXT para DELSUR \(2\)/ }).click(); const zip = await bajada;
    expect(zip.suggestedFilename()).toBe('TXT DELSUR CPT BT Octubre 2026.zip');
    const dentro = XLSX.CFB.read(require('fs').readFileSync(await zip.path()), { type: 'buffer' }); const rutas = dentro.FullPaths.map(r => r.replace(/^Root Entry\//, '')).filter(r => r.endsWith('.txt'));
    expect(rutas).toEqual(['No se suben/CR1O2026001.txt', 'No se suben/CR1O2026002.txt']); // 20 registros: las dos salieron fallidas
    await expect(page.locator('.toast')).toContainText('ZIP con 2 TXT: 2 no se suben');
    const t1 = Buffer.from(dentro.FileIndex.find(f => f.name === 'CR1O2026001.txt').content).toString('utf8').trim().split(/\r?\n/);
    expect(t1.length).toBe(18);
    expect(t1[1]).toMatch(/^01\/10\/2026 08:15:00,/);
    expect(t1.at(-1)).toMatch(/^01\/10\/2026 12:15:00,/);
  });

  test('análisis de TXT en BT: misma lógica que la macro de BT (120 V, 7 % urbano, 8 % rural)', async ({ page }) => {
    app = await abrirApp(page);
    const viejo = ['X-Data,AVrmsAvg[Volts],BVrmsAvg[Volts],CVrmsAvg[Volts]'];
    for (let i = 0; i < 700; i++) { const m = 8 * 60 + i * 15; viejo.push(`${String(1 + Math.floor(m / 1440)).padStart(2, '0')}/10/2026 ${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00,120,120,120`); }
    const txts = {
      valida: hacerTXT({ v: () => [120, 120, 120] }),
      ft: hacerTXT({ v: i => (i % 10 === 0 ? [130, 120, 120] : [120, 120, 120]) }),
      rural: hacerTXT({ v: i => (i % 10 === 0 ? [129, 120, 120] : [120, 120, 120]) }),
      bi: hacerTXT({ v: () => [120, 120, 0] }),
      pocos: hacerTXT({ n: 500, v: () => [120, 120, 120] }),
      pocosColumnas: hacerTXT({ n: 500, columnas: 73, v: () => [120, 120, 120] }),
      intervalo: hacerTXT({ paso: 30, v: () => [120, 120, 120] }),
      saltos: hacerTXT({ saltos: [100, 200], v: () => [120, 120, 120] }),
      alim: hacerTXT({ v: () => [50, 50, 50] }),
      perturb: hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [120, 0, 0] }),
      viejo: viejo.join('\r\n'),
      vacio: '',
    };
    const r = await page.evaluate(async t => {
      const m = await import('/js/domain/analisis-bt.js');
      const { resultadoDeAnalisis } = await import('/js/domain/analisis.js');
      const tri = { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' };
      const a = (n, x, d = tri) => { const z = m.analizarMedicionBT(n, x, d); return [z.estado, z.detalle, typeof z.febNoPer === 'number' ? Math.round(z.febNoPer * 10000) / 10000 : z.febNoPer]; };
      return {
        valida: a('CR1O2026001.txt', t.valida),
        ft: a('CR1O2026001.txt', t.ft),
        ruralR: a('CR1O2026001.txt', t.rural, { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'R' }),
        ruralU: a('CR1O2026001.txt', t.rural),
        bi: a('CR1O2026001.txt', t.bi, { tipoInstalacion: 'BIFÁSICO', urbanidad: 'U' }),
        fases: a('CR1O2026001.txt', t.ft, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' }),
        sinUrbanidad: a('CR1O2026001.txt', t.valida, { tipoInstalacion: 'TRIFÁSICO' }),
        sinTipo: a('CR1O2026001.txt', t.valida, { urbanidad: 'U' }),
        pocos: a('CR1O2026001.txt', t.pocos),
        pocosColumnas: a('CR1O2026001.txt', t.pocosColumnas),
        intervalo: a('CR1O2026001.txt', t.intervalo),
        saltos: a('CR1O2026001.txt', t.saltos),
        alim: a('CR1O2026001.txt', t.alim),
        perturb: a('DA1O2026013O00.txt', t.perturb, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' }),
        viejo: a('CR1O2026001.txt', t.viejo),
        vacio: a('CR1O2026001.txt', t.vacio),
        resultadoFT: resultadoDeAnalisis(m.analizarMedicionBT('CR1O2026001.txt', t.ft, tri)),
        banda: (({ nominal, tolerancia }) => [nominal, tolerancia])(m.analizarMedicionBT('CR1O2026001.txt', t.valida, { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'R' })),
      };
    }, txts);
    expect(r.valida).toEqual(['VALIDA', '', 0]);
    expect(r.ft).toEqual(['VALIDA', '', 0.1]); // 130 V pasa de 120 + 7 %
    expect(r.ruralR).toEqual(['VALIDA', '', 0]); // 129 V está dentro de 120 + 8 %
    expect(r.ruralU).toEqual(['VALIDA', '', 0.1]);
    expect(r.bi).toEqual(['VALIDA', '', 0]);
    // Fases que no coinciden: por revisar y el FebNoPer con las fases del TXT
    expect(r.fases).toEqual(['ADVERTENCIA', 'Verificar con planilla física: listado=MONOFÁSICO (1 fase(s)) pero TXT tiene 3 fase(s) activa(s)', 0.1]);
    expect(r.sinUrbanidad).toEqual(['ADVERTENCIA', 'Falta la urbanidad del caso: no se calculó el FebNoPer', 'N/D']);
    expect(r.sinTipo).toEqual(['ADVERTENCIA', 'Falta el tipo de instalación del caso: no se calculó el FebNoPer', 'N/D']);
    expect(r.pocos).toEqual(['FALLIDA', 'Insuficientes registros válidos: 500 (mínimo 576)', 0]);
    expect(r.pocosColumnas).toEqual(['FALLIDA', 'Número de columnas incorrecto: 73 (se esperan 74) | Insuficientes registros válidos: 500 (mínimo 576)', 0]);
    expect(r.intervalo).toEqual(['FALLIDA', 'Intervalo predominante NO es de 15 min. Registros: 700', 0]);
    expect(r.saltos).toEqual(['VALIDA', '', 0]); // más del 80 % de los intervalos son de 15 min
    expect(r.alim).toEqual(['FALLIDA', 'Insuficientes registros válidos: 0 (mínimo 576) | ERROR ALIM. - Todos los registros son inválidos', 'N/A']);
    expect(r.perturb).toEqual(['ADVERTENCIA', 'Tipo en nombre archivo (TRIFASICO) no coincide con listado (MONOFÁSICO)', 0]);
    expect(r.viejo).toEqual(['VALIDA', '', 0]); // formato viejo: no se revisan las columnas
    expect(r.vacio).toEqual(['FALLIDA', 'Archivo TXT vacío o sin datos', 'N/D']);
    expect(r.resultadoFT).toEqual({ medicion: 'valida', febNoPer: 10, tolerancia: 'fuera' });
    expect(r.banda).toEqual([120, 0.08]);
  });

  test('en una campaña de BT "Analizar TXT" usa la macro de BT con los datos del control de puntos', async ({ page }) => {
    const datos = conCampanaBT();
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await expect(page.locator('details.ayuda', { hasText: 'macro de BT' })).toHaveCount(1);
    const txt = hacerTXT({ v: i => (i % 10 === 0 ? [130, 120, 120] : [120, 120, 120]) });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([{ name: 'CR1O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) }]);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('1 válida');
    await expect(modal).toContainText('1 fuera de tolerancia');
    await expect(modal).toContainText('120 V · U');
    await page.getByRole('button', { name: 'Guardar resultados' }).click();
    const [op, ruta, valor] = (await app.escrituras()).find(([, r]) => r === 'campanas/2026-10_CPT-BT');
    expect([op, ruta]).toEqual(['update', 'campanas/2026-10_CPT-BT']);
    expect(valor['casos/CR1O2026001/resultado']).toMatchObject({ medicion: 'valida', febNoPer: 10, tolerancia: 'fuera', origen: 'txt', analisis: { tipoCaso: 'Regulatorio BT', nivelTension: 120 } });
  });

  test('analizar muchas mediciones: aviso con el avance, no se lanza dos veces y los botones quedan fijos', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: conCampanaBT() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await expect(page.locator('.camp-barra')).toHaveCSS('position', 'sticky');
    const txt = hacerTXT({ v: () => [120, 0, 0] });
    const r = await page.evaluate(async t => {
      const archivos = ['CR1O2026001', 'CR1O2026002', 'CR1O2026003'].map(c => ({ nombre: c + '.txt', texto: t }));
      const p = analizarArchivos('2026-10_CPT-BT', archivos);
      const aviso = document.getElementById('procesando')?.textContent.replace(/\s+/g, ' ').trim();
      const segunda = await analizarArchivos('2026-10_CPT-BT', archivos); // mientras tanto no hace nada
      await p;
      return { aviso, segunda: segunda ?? null, queda: !!document.getElementById('procesando') };
    }, txt);
    expect(r.aviso).toContain('Analizando las mediciones…0 de 3');
    expect(r.queda).toBe(false);
    await expect(page.locator('.toast')).toContainText('todavía se están analizando');
    await expect(page.locator('.modal')).toContainText('Análisis de 3 mediciones');
    await expect(page.locator('.analisis-pie')).toHaveCSS('position', 'sticky');
  });

  test('BT: con los registros guardados se recalcula igual que con el TXT', async ({ page }) => {
    app = await abrirApp(page);
    const txt = hacerTXT({ v: i => (i % 10 === 0 ? [130, 121.37, 0] : [120.04, 119.96, 0]) });
    const r = await page.evaluate(async t => {
      const { analizarMedicionBT, analizarSeriesBT } = await import('/js/domain/analisis-bt.js');
      const { extraerSeries } = await import('/js/domain/series.js');
      const datos = { tipoInstalacion: 'BIFÁSICO', urbanidad: 'U' };
      const conTXT = analizarMedicionBT('CR1O2026001.txt', t, datos);
      const serie = JSON.parse(JSON.stringify(extraerSeries(t))); // como vuelve de la base
      const conSerie = analizarSeriesBT('CR1O2026001', serie, conTXT, datos);
      return { conTXT, conSerie, decimales: serie.U['2'].v[0] };
    }, txt);
    expect(r.conSerie).toEqual(r.conTXT);
    expect(r.conTXT.febNoPer).toBeCloseTo(0.1, 4);
    expect(r.decimales).toBe(121.37); // se guardan con 2 decimales
  });

  test('gráficas: una medición que se quedó sin tensión más de la mitad del periodo igual se grafica', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { fasesActivas } = await import('/js/domain/series.js');
      // 300 registros con tensión y 401 en cero (el equipo se quedó sin tensión desde el tercer día)
      const v = k => [...Array(300).fill(13600 + k), ...Array(401).fill(0)];
      return { cortada: fasesActivas({ 1: { v: v(0) }, 2: { v: v(10) }, 3: { v: v(20) } }), sinFase3: fasesActivas({ 1: { v: v(0) }, 2: { v: v(10) }, 3: { v: Array(701).fill(0.3) } }) };
    });
    expect(r.cortada).toEqual(['1', '2', '3']);
    expect(r.sinFase3).toEqual(['1', '2']); // una fase en cero o con ruido sigue sin graficarse
  });

  test('gráficas: el TXT del formato viejo de BT (X-Data, AVrmsAvg[Volts]) también se grafica', async ({ page }) => {
    // Datos inventados con el encabezado del equipo viejo (la última columna del encabezado viene sin nombre)
    const enc = ['X-Data', ...['A', 'B', 'C'].flatMap(f => [`${f}VrmsMax[Volts]`, `${f}VrmsAvg[Volts]`, `${f}VrmsMin[Volts]`]),
      'AIrmsMax[Amps]', 'AIrmsAvg[Amps]', 'AImsMin[Amps]', 'BIrmsMax[Amps]', 'BIrmsAvg[Amps]', 'BIrmsMin[Amps]', 'CIrmsMax[Amps]', 'CIrmsAvg[Amps]', 'CIrmsMin[Amps]', '0.00'];
    const filas = [0, 1, 2].map(k => [`01/10/2026 0${k}:00:00`, 121, 120 - k, 119, 0.3, 0.2, 0.1, 0.3, 0.2, 0.1, 5, 4 + k, 3, 0, 0, 0, 0, 0, 0].join(','));
    const txt = [enc.join(','), ...filas].join('\r\n');
    app = await abrirApp(page);
    const s = await page.evaluate(async t => (await import('/js/domain/series.js')).extraerSeries(t), txt);
    expect(s.t).toEqual([0, 60, 120]);
    expect(s.U['1']).toEqual({ v: [120, 119, 118], min: [119, 119, 119], max: [121, 121, 121] });
    expect(s.I['1']).toEqual({ v: [4, 5, 6], max: [5, 5, 5] });
    expect(s.sinCorriente).toBeUndefined();
  });

  test('BT: corregir la instalación verificada en campo recalcula sin volver a subir el TXT', async ({ page }) => {
    // Listado: monofásico; en campo es bifásico (el TXT trae dos fases)
    const txt = hacerTXT({ v: () => [120, 120, 0] });
    app = await abrirApp(page);
    const { serie, analisis } = await page.evaluate(async t => {
      const { analizarMedicionBT } = await import('/js/domain/analisis-bt.js');
      const { extraerSeries } = await import('/js/domain/series.js');
      return { serie: extraerSeries(t), analisis: analizarMedicionBT('CR1O2026001.txt', t, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' }) };
    }, txt);
    expect(analisis.estado).toBe('ADVERTENCIA');
    const datos = conCampanaBT();
    const casos = datos.campanas['2026-10_CPT-BT'].casos;
    Object.assign(casos.CR1O2026001, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U', resultado: { medicion: 'revisar', analisis, origen: 'txt', graficas: true } });
    casos.DA1O2026021O00 = caso('DA1O2026021O00', '901', { crRelacionado: 'CR1O2026001', tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' });
    datos.series = { '2026-10_CPT-BT': { CR1O2026001: { ...serie, nominal: 120, tolerancia: 0.07, codigo: 'CR1O2026001' } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    // Sin TXT en memoria igual se puede recalcular
    await expect(await enArchivos(page, 'Recalcular')).toBeVisible(); await page.keyboard.press('Escape');
    await page.locator('.camp-t tr', { hasText: 'CR1O2026001' }).click();
    await expect(page.locator('.modal')).toContainText('Ahora: MONOFÁSICO (control de puntos)');
    await page.locator('.modal').getByRole('button', { name: 'Bifásico' }).click();
    await expect(page.locator('.modal')).toHaveCount(0);
    await expect(page.locator('.toast')).toContainText('Instalación bifásico en 2 casos del usuario · 1 medición recalculada');
    const escritura = (await app.escrituras()).findLast(([, ruta]) => ruta === 'campanas/2026-10_CPT-BT')[2];
    expect(escritura).toMatchObject({
      'casos/CR1O2026001/tipoInstalacion': 'BIFÁSICO', 'casos/CR1O2026001/manual/tipoInstalacion': true,
      'casos/DA1O2026021O00/tipoInstalacion': 'BIFÁSICO', 'casos/DA1O2026021O00/codigo': 'DA1O2026022O00', 'casos/DA1O2026021O00/manual/codigo': true,
      'casos/CR1O2026001/resultado': { medicion: 'valida', febNoPer: 0, tolerancia: 'dentro', origen: 'txt', graficas: true, analisis: { estado: 'VALIDA', tipoInstalacion: 'BIFÁSICO' } },
    });
    expect(await app.escrituras()).toContainEqual(['update', 'series/2026-10_CPT-BT', { 'CR1O2026001/nominal': 120, 'CR1O2026001/tolerancia': 0.07 }]);

    // Recalcular todo sin TXT: vista previa con los registros guardados
    await (await enArchivos(page, 'Recalcular')).click();
    const modal = page.locator('.modal');
    await expect(modal).toContainText('Recalculado con los registros guardados');
    await expect(modal).toContainText('1 válida');
    await expect(modal.getByLabel('Instalación de CR1O2026001')).toHaveValue('2');
  });

  test('BT: la instalación corregida se guarda aunque la medición vieja no tenga todos los datos (Firebase no acepta undefined)', async ({ page }) => {
    const txt = hacerTXT({ v: () => [120, 120, 0] });
    app = await abrirApp(page);
    const { serie, analisis } = await page.evaluate(async t => {
      const { analizarMedicionBT } = await import('/js/domain/analisis-bt.js');
      const { extraerSeries } = await import('/js/domain/series.js');
      return { serie: extraerSeries(t), analisis: analizarMedicionBT('CR1O2026001.txt', t, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' }) };
    }, txt);
    // Medición guardada antes de que se guardaran el inicio y el fin: al recalcular salían undefined
    delete serie.inicio; delete serie.fin; analisis.inicio = ''; analisis.fin = '';
    const datos = conCampanaBT();
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U', resultado: { medicion: 'revisar', analisis, origen: 'txt', graficas: true } });
    datos.series = { '2026-10_CPT-BT': { CR1O2026001: { ...serie, nominal: 120, tolerancia: 0.07, codigo: 'CR1O2026001' } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await page.locator('.camp-t tr', { hasText: 'CR1O2026001' }).click();
    await page.locator('.modal').getByRole('button', { name: 'Bifásico' }).click();
    await expect(page.locator('.toast')).toContainText('Instalación bifásico · 1 medición recalculada');
    // Quedó en la base (no solo en pantalla): al recargar sigue bifásico y la medición recalculada
    const guardado = await page.evaluate(() => { const c = window.__DB__.campanas['2026-10_CPT-BT'].casos.CR1O2026001; return { tipo: c.tipoInstalacion, manual: c.manual?.tipoInstalacion, medicion: c.resultado.medicion, inst: c.resultado.analisis.tipoInstalacion }; });
    expect(guardado).toEqual({ tipo: 'BIFÁSICO', manual: true, medicion: 'valida', inst: 'BIFÁSICO' });
    // Cambiar de pestaña y volver no lo cambia
    await app.ejecutar(() => setCampanaVista('casos'));
    await app.ejecutar(() => setCampanaVista('resultados'));
    await page.locator('.camp-t tr', { hasText: 'CR1O2026001' }).click();
    await expect(page.locator('.modal')).toContainText('Ahora: BIFÁSICO (corregida en campo)');
  });

  test('BT: en la vista previa del análisis se corrige la instalación y se recalcula', async ({ page }) => {
    const datos = conCampanaBT();
    Object.assign(datos.campanas['2026-10_CPT-BT'].casos.CR1O2026001, { tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U' });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([{ name: 'CR1O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(hacerTXT({ v: () => [120, 120, 0] })) }]);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('1 por revisar');
    await expect(modal).toContainText('Verificar con planilla física');
    await modal.getByLabel('Instalación de CR1O2026001').selectOption('2');
    await expect(modal).toContainText('1 válida');
    await expect(modal).toContainText('0 por revisar');
  });

  test('fases con distinto voltaje nominal (estrella programada, delta en campo: 120, 120 y 208 V) es medición fallida, en BT y en MT', async ({ page }) => {
    const bt = hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [121, 119, 208] });
    const btCR = hacerTXT({ v: () => [121, 119, 208] });
    const btOk = hacerTXT({ v: () => [121, 118, 124] });
    const mt = hacerTXT({ v: () => [23000, 23100, 39840] });
    app = await abrirApp(page);
    const r = await page.evaluate(async t => {
      const { analizarMedicionBT } = await import('/js/domain/analisis-bt.js');
      const { analizarMedicion, resultadoDeAnalisis } = await import('/js/domain/analisis.js');
      const tri = { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' };
      const pert = analizarMedicionBT('DA1O2026083O00.txt', t.bt, tri);
      const cr = analizarMedicionBT('CR1O2026001.txt', t.btCR, tri);
      const ok = analizarMedicionBT('CR1O2026001.txt', t.btOk, tri);
      const m = analizarMedicion('CR1O2026201.txt', t.mt, { configuracion: 'Estrella', alimentador: 'AL013-23000', urbanidad: 'U' });
      return { pert: [pert.estado, pert.detalle, resultadoDeAnalisis(pert)], cr: [cr.estado, cr.detalle], ok: ok.estado, mt: [m.estado, m.detalle] };
    }, { bt, btCR, btOk, mt });
    expect(r.pert[0]).toBe('FALLIDA');
    expect(r.pert[1]).toContain('Fases con distinto voltaje nominal (V1 121 V, V2 119 V, V3 208 V)');
    expect(r.pert[2]).toEqual({ medicion: 'fallida' }); // no queda como FT
    expect(r.cr).toEqual(['FALLIDA', expect.stringContaining('Fases con distinto voltaje nominal')]);
    expect(r.ok).toBe('VALIDA'); // un desbalance normal no cuenta
    expect(r.mt[0]).toBe('FALLIDA');
    expect(r.mt[1]).toMatch(/V3 39.840 V/);
  });

  test('TXT separado por tabuladores: se lee igual, con coma decimal, y avisa que DELSUR no lo acepta', async ({ page }) => {
    const comas = hacerTXT({ v: i => [120.5, 119.25, i % 9 ? 121 : 131.5] });
    const tabs = comas.split('\r\n').map(l => l.split(',').join('\t')).join('\r\n');
    const tabsComa = tabs.replace(/(\d)\.(\d)/g, '$1,$2');
    app = await abrirApp(page);
    const r = await page.evaluate(async t => {
      const { analizarMedicionBT } = await import('/js/domain/analisis-bt.js');
      const { separadorTXT } = await import('/js/domain/analisis.js');
      const { extraerSeries } = await import('/js/domain/series.js');
      const tri = { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' };
      const x = n => { const a = analizarMedicionBT('CR1O2026046.txt', t[n], tri); return { estado: a.estado, columnas: a.columnas, feb: a.febNoPer, aviso: a.avisoFormato || '' }; };
      return { comas: x('comas'), tabs: x('tabs'), tabsComa: x('tabsComa'), sep: [separadorTXT(t.comas), separadorTXT(t.tabs)], serie: extraerSeries(t.tabsComa).U['1'].v[0] };
    }, { comas, tabs, tabsComa });
    expect(r.sep).toEqual([',', '\t']);
    expect(r.comas.aviso).toBe('');
    expect(r.tabs).toEqual({ ...r.comas, aviso: expect.stringContaining('Formato no válido para DELSUR: el TXT viene separado por tabuladores') });
    expect(r.tabsComa).toEqual(r.tabs); // "120,5" se lee como 120.5
    expect(r.tabs.columnas).toBe(74);
    expect(r.serie).toBe(120.5); // las gráficas también
  });

  test('recortar registros del inicio y del final de un TXT de campaña: se ve la hora y los voltajes, se recalcula y se baja recortado', async ({ page }) => {
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: conCampanaBT() });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    // Los 2 primeros registros sin voltaje (el equipo todavía sin conectar) y el último con una fase caída
    const txt = hacerTXT({ v: i => (i < 2 ? [0, 0, 0] : i === 699 ? [96, 0, 0] : [120, 120, 0]) });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([{ name: 'CR1O2026001.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) }]);
    const fila = page.locator('.modal .an-txt tr', { hasText: 'CR1O2026001' });
    await expect(fila).toContainText('700');
    await fila.getByRole('button', { name: 'Recortar' }).click();
    const rc = page.locator('.recorte-modal');
    await expect(rc).toContainText('TXT completo700 registros01/10/2026 08:00 → 08/10/2026 14:45');
    await expect(rc.locator('.tabla-recorte').first().locator('tr').nth(1).locator('td.bajo')).toHaveCount(2); // V1 y V2 en cero; V3 no se usa
    // Empezar en el registro 3 y terminar en el penúltimo
    await rc.locator('.tabla-recorte').first().locator('tr').nth(3).getByRole('button', { name: 'Empezar aquí' }).click();
    await rc.locator('.tabla-recorte').last().locator('tr', { hasText: '08/10/2026 14:30' }).getByRole('button', { name: 'Terminar aquí' }).click();
    await expect(page.locator('#rc-ini')).toHaveValue('2');
    await expect(page.locator('#rc-fin')).toHaveValue('1');
    await expect(rc.locator('.queda')).toContainText('697 registros01/10/2026 08:30 → 08/10/2026 14:30');
    await expect(rc.locator('tr.quitado')).toHaveCount(3);
    await page.locator('#rc-fin').fill('3'); await page.locator('#rc-fin').press('Tab');
    await expect(rc.locator('.queda')).toContainText('695 registros');
    // TXT recortado para DELSUR: mismo nombre, encabezado y BOM, sin los registros quitados
    const descarga = page.waitForEvent('download');
    await rc.getByRole('button', { name: 'Bajar TXT recortado para DELSUR' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('CR1O2026001.txt');
    const bajado = require('fs').readFileSync(await d.path(), 'utf8');
    const lineas = bajado.split('\r\n');
    expect(lineas.length).toBe(696);
    expect(lineas[0]).toBe(txt.split('\r\n')[0]);
    expect(lineas[1].startsWith('01/10/2026 08:30:00,120,120,0')).toBe(true);
    expect(lineas[695].startsWith('08/10/2026 14:00:00')).toBe(true);
    // Aplicar: se recalcula con los registros que quedan y el recorte queda en el resultado
    await rc.getByRole('button', { name: 'Aplicar recorte y recalcular' }).click();
    await expect(rc).toHaveCount(0);
    await expect(fila).toContainText('695');
    await expect(fila).toContainText('Recortado: −2 al inicio, −3 al final');
    await page.getByRole('button', { name: 'Guardar resultados' }).click();
    const escritura = (await app.escrituras()).findLast(([, r]) => r === 'campanas/2026-10_CPT-BT')[2];
    expect(escritura['casos/CR1O2026001/resultado'].analisis).toMatchObject({ registros: 695, inicio: '01/10/2026 08:30:00', recorte: { ini: 2, fin: 3, total: 700 } });
  });

  test('TXT con columnas repetidas (2 o 3 veces): se analiza con un juego y se baja corregido como lo acepta DELSUR', async ({ page }) => {
    const comas = hacerTXT({ v: () => [120.5, 119.25, 121] });
    const triple = comas.split('\r\n').map(l => { const c = l.replace(/^\ufeff/, '').split(','); return (l.startsWith('\ufeff') ? '\ufeff' : '') + [...c, ...c, ...c].join('\t'); }).join('\r\n').replace(/(\d)\.(\d)/g, '$1,$2');
    const doble = comas.split('\r\n').map(l => { const c = l.replace(/^\ufeff/, '').split(','); return (l.startsWith('\ufeff') ? '\ufeff' : '') + [...c, ...c].join(','); }).join('\r\n');
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: {
      CR1O2026046: { codigo: 'CR1O2026046', codigoEnte: 'CR1O2026046', tipo: 'CR', nc: '1', nombre: 'USUARIO TXT', tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' } } } };
    app = await abrirApp(page, { datos, usuario: 'Francisco Chulo' });
    await cerrarAlerta(page);
    const r = await page.evaluate(async t => {
      const m = await import('/js/domain/analisis.js'); const { analizarMedicionBT } = await import('/js/domain/analisis-bt.js');
      const tri = { tipoInstalacion: 'TRIFÁSICO', urbanidad: 'U' };
      const a = analizarMedicionBT('CR1O2026046.txt', t.doble, tri); const b = analizarMedicionBT('CR1O2026046.txt', t.comas, tri);
      const c = m.corregirTXT(t.triple);
      return { formato: m.formatoTXT(t.triple), columnas: a.columnas, estado: [a.estado, b.estado], feb: [a.febNoPer, b.febNoPer], aviso: a.avisoFormato, corregido: c.texto === t.comas, cambios: c.cambios, yaBien: m.corregirTXT(t.comas).cambios };
    }, { comas, triple, doble });
    expect(r.formato).toEqual({ separador: '\t', columnas: 74, copias: 3, total: 222 });
    expect(r.columnas).toBe(74); // sin el aviso de "Número de columnas incorrecto"
    expect(r.estado).toEqual(['VALIDA', 'VALIDA']); expect(r.feb[0]).toBe(r.feb[1]);
    expect(r.aviso).toContain('con las columnas repetidas 2 veces (148 en lugar de 74)');
    expect(r.corregido).toBe(true); // comas, punto decimal, un juego y el mismo fin de línea
    expect(r.cambios).toEqual(['Tabuladores cambiados por comas', 'Columnas repetidas quitadas: 222 → 74']);
    expect(r.yaBien).toEqual([]);
    // En la vista previa del análisis: aviso y botón para bajarlo corregido
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await page.evaluate(t => analizarArchivos('2026-10_CPT-BT', [{ nombre: 'CR1O2026046.txt', texto: t }]), triple);
    await expect(page.locator('.aviso-rojo')).toContainText('1 TXT no tiene el formato de DELSUR');
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'TXT corregido' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('CR1O2026046.txt');
    expect(require('fs').readFileSync(await d.path(), 'utf8')).toBe(comas);
    // Sin analizar: "Corregir TXT" (para DELSUR) baja el corregido
    await app.ejecutar(() => cerrarAnalisis());
    const otra = page.waitForEvent('download');
    await (await enArchivos(page, 'Corregir TXT')).locator('input').setInputFiles({ name: 'DA1O2026072O00.txt', mimeType: 'text/plain', buffer: Buffer.from(triple) });
    const d2 = await otra;
    expect(d2.suggestedFilename()).toBe('DA1O2026072O00.txt');
    expect(require('fs').readFileSync(await d2.path(), 'utf8')).toBe(comas);
  });

  test('resultado anotado a mano sin TXT: dice quién y cuándo lo anotó', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: {
      CR1O2026045: { codigo: 'CR1O2026045', codigoEnte: 'CR1O2026045', tipo: 'CR', nc: '1', nombre: 'USUARIO A MANO', resultado: { medicion: 'fallida', por: 'David García', fecha: '2026-10-20' } },
    } } };
    app = await abrirApp(page, { datos, usuario: 'Francisco Chulo' });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-BT'); setCampanaVista('resultados'); });
    await expect(page.locator('tr', { hasText: 'CR1O2026045' })).toContainText('Anotado a mano por David García el 20/10/2026, sin nota ni TXT analizado');
  });

  test('FT sin instalación registrada: el plazo se cuenta desde que empieza el TXT', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { casosFT, inicioDelTXT } = await import('/js/domain/ft.js');
      const res = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9, origen: 'txt', analisis: { inicio: '05/10/2026 08:00:00' } };
      const campanas = { '2026-10_CPT-BT': { anio: 2026, mes: 10, area: 'CPT BT', casos: {
        CR1O2026001: { codigo: 'CR1O2026001', tipo: 'CR', resultado: res },
        CR1O2026002: { codigo: 'CR1O2026002', tipo: 'CR', resultado: res },
        CR1O2026003: { codigo: 'CR1O2026003', tipo: 'CR', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 } },
      } } };
      const registros = [{ id: 'r1', caso: 'CR1O2026002', fechaInstalacion: '2026-10-01' }];
      const l = casosFT(campanas, registros, '2026-10-20');
      const de = c => l.find(x => x.codigo === c);
      return { a: [de('CR1O2026001').inicio, de('CR1O2026001').inicioTXT, de('CR1O2026001').dias, de('CR1O2026001').limite],
        b: [de('CR1O2026002').inicio, de('CR1O2026002').inicioTXT], c: [de('CR1O2026003').inicio, de('CR1O2026003').limite], vacio: inicioDelTXT({}) };
    });
    expect(r.a).toEqual(['2026-10-05', true, 15, '2027-01-03']);
    expect(r.b).toEqual(['2026-10-01', false]); // con instalación registrada vale la instalación
    expect(r.c).toEqual([null, null]); // anotado a mano, sin TXT: sin fecha
    expect(r.vacio).toBe(null);
  });

  test('FT: los CR después del corte de subida no llevan seguimiento; mapa de los abiertos y KML para My Maps', async ({ page }) => {
    // MT: se suben los primeros 38 CR válidos. FT en el 5, el 12 y el 33 (se suben) y en el 39 (no se sube)
    const casos = {};
    for (let i = 1; i <= 40; i++) {
      const c = 'CR1O2026' + String(200 + i);
      casos[c] = caso(c, String(i), { lat: 13.6 + i / 1000, lng: -89.2, resultado: [5, 12, 33, 39].includes(i) ? { medicion: 'valida', tolerancia: 'fuera', febNoPer: i } : { medicion: 'valida', tolerancia: 'dentro', febNoPer: 0 } });
    }
    delete casos.CR1O2026233.lat; // sin GPS: no va en el mapa
    app = await abrirApp(page, { datos: { ...fixture, campanas: { '2026-08_CPT-MT': { anio: 2026, mes: 8, area: 'CPT MT', casos } } } });
    await cerrarAlerta(page);
    const r = await page.evaluate(async () => {
      const { casosFT, kmlFT, noSeSuben, puntosFT } = await import('/js/domain/ft.js');
      const { state } = await import('/js/state.js');
      const g = state.campanas['2026-08_CPT-MT'];
      const lista = casosFT(state.campanas, state.records, '2026-09-01');
      const { puntos, sinGPS } = puntosFT(lista, state.records);
      // Sin completar los 38 válidos no hay corte: se siguen todos
      const sinCorte = { ...g, casos: Object.fromEntries(Object.entries(g.casos).slice(0, 37)) };
      return { fuera: [...noSeSuben(g)], seguidos: lista.map(x => x.codigo), noSuben: casosFT(state.campanas, state.records, '2026-09-01', { noSuben: true }).map(x => x.codigo),
        sinCorte: noSeSuben(sinCorte).size, puntos: puntos.map(p => p.codigo), sinGPS, kml: kmlFT(puntos, 'FT') };
    });
    expect(r.fuera).toEqual(['CR1O2026239', 'CR1O2026240']);
    expect(r.seguidos.sort()).toEqual(['CR1O2026205', 'CR1O2026212', 'CR1O2026233']);
    expect(r.noSuben).toEqual(['CR1O2026239']);
    expect(r.sinCorte).toBe(0);
    expect(r.puntos.sort()).toEqual(['CR1O2026205', 'CR1O2026212']);
    expect(r.sinGPS).toEqual(['CR1O2026233']);
    expect(r.kml).toContain('<Placemark><name>CR1O2026205 · 5 %</name>');
    expect(r.kml).toContain('<coordinates>-89.2,13.605,0</coordinates>');
    expect(r.kml).toContain('COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD');
    // Todos los datos del caso y del seguimiento en la tabla del punto (como el mapa del listado)
    expect(r.kml).toContain('<Data name="NC"><value>5</value></Data><Data name="CÓDIGO SIGET"><value>CR1O2026205</value></Data>');
    expect(r.kml).toContain('<Data name="CORTE"><value></value></Data><Data name="MEDIDOR">');
    expect(r.kml).toContain('<Data name="AVISO A DELSUR"><value>Pendiente</value></Data>');
    expect(r.kml).toContain('<Data name="CAMPAÑA"><value>Agosto 2026</value></Data>');
    // Seguimiento FT: los que no se suben van aparte; el mapa y el KML con los abiertos
    await app.ejecutar(() => switchTab('ft'));
    await expect(page.locator('.section-title', { hasText: 'No se suben al sistema (1)' })).toBeVisible();
    await expect(page.locator('.ft-nosube')).toContainText('CR1O2026239');
    await expect(page.locator('.hero-kpi', { hasText: 'Abiertos' })).toContainText('3');
    await page.getByRole('tab', { name: 'Mapa' }).click();
    await expect(page.locator('.ft-mapa iframe')).toHaveCount(1);
    await expect(page.locator('.ft-mapa')).toContainText('Sin GPS (no salen en el mapa ni en el KML): CR1O2026233');
    const descarga = page.waitForEvent('download');
    await page.locator('.ftk-mas summary').click(); await page.getByRole('button', { name: /Bajar KML/ }).click();
    expect((await descarga).suggestedFilename()).toMatch(/^FT abiertos \d\d-\d\d-\d{4}\.kml$/);
    // En Resultados de la campaña: los FT van primero, con su plazo o por qué no llevan seguimiento
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-08_CPT-MT'); setCampanaVista('resultados'); });
    const deFT = page.locator('.camp-fts tr:not(.quieta)'); await expect(deFT).toHaveCount(4); await expect(deFT.getByRole('button', { name: 'Ver en Seguimiento FT' })).toHaveCount(3);
    await expect(deFT.filter({ hasText: 'CR1O2026239' })).toContainText('No lleva seguimiento FT: queda después de la medición hasta la que se sube');
    await expect(deFT.filter({ hasText: 'CR1O2026205' })).toContainText('COLONIA X, CALLE 1, 12, SANTA TECLA, LA LIBERTAD');
  });

  test('perturbaciones: un FT en tensión es solo informativo, sin seguimiento FT', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.campanas = { '2026-10_CPT-MT': { anio: 2026, mes: 10, area: 'CPT MT', casos: {
      DA1O2026083O00: { codigo: 'DA1O2026083O00', codigoEnte: 'DA1O2026083O00', tipo: 'DA', nc: '1', nombre: 'USUARIO PERTURBACION', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 12 } },
      CR1O2026201: { codigo: 'CR1O2026201', codigoEnte: 'CR1O2026201', tipo: 'CR', nc: '2', nombre: 'USUARIO CR', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9 } },
    } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    const ft = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const m = await import('/js/domain/ft.js'); return m.casosFT(state.campanas, state.records, '2026-10-30').map(x => x.codigo); });
    expect(ft).toEqual(['CR1O2026201']);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    await expect(page.locator('.paso-tab', { hasText: 'Resultados' })).toContainText('1 FT'); // solo el CR
    await expect(page.locator('.camp-tipos')).toHaveText('CR 1 1 FTDA 1 1 FT');
    await page.locator('.camp-tipos').getByRole('button', { name: /^DA/ }).click();
    const da = page.locator('.camp-t tr', { hasText: 'DA1O2026083O00' });
    await expect(page.locator('.camp-fts-t')).toHaveText('1 DA fuera de toleranciaSolo informativo'); await expect(da).toContainText('12 %'); await expect(da).toContainText('Las DA y DF no llevan seguimiento FT');
    await expect(da.getByRole('button', { name: 'Ver en Seguimiento FT' })).toHaveCount(0);
  });

  test('MT: corregir el alimentador desde el resultado recalcula sin volver a subir el TXT', async ({ page }) => {
    // Medición en 23 kV, pero el caso dice 13.2 kV: sale 100 % FT
    const txt = hacerTXT({ v: () => [23000, 23000, 23000] });
    app = await abrirApp(page);
    const r = await page.evaluate(async t => {
      const { analizarMedicion } = await import('/js/domain/analisis.js');
      const { extraerSeries, txtDesdeSerie } = await import('/js/domain/series.js');
      const datos = { configuracion: 'Estrella', alimentador: 'AL013-13200', urbanidad: 'U' };
      const conTXT = analizarMedicion('CR1O2026201.txt', t, datos);
      const serie = JSON.parse(JSON.stringify(extraerSeries(t)));
      const conSerie = analizarMedicion('CR1O2026201', txtDesdeSerie(serie, conTXT.columnas), datos);
      return { conTXT, conSerie, serie };
    }, txt);
    const clave = a => [a.estado, a.detalle, a.febNoPer, a.registros, a.columnas, a.intervalo];
    expect(clave(r.conSerie)).toEqual(clave(r.conTXT)); // los registros guardados dan lo mismo que el TXT
    expect(r.conTXT.febNoPer).toBe(1);

    const datos = conCampana();
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { alimentador: 'AL013-13200', urbanidad: 'U', mult: { configuracion: 'Estrella' },
      resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 100, analisis: r.conTXT, origen: 'txt', graficas: true } });
    datos.series = { '2026-10_CPT-MT': { CR1O2026201: { ...r.serie, nominal: 13200, tolerancia: 0.06, codigo: 'CR1O2026201' } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    await page.locator('.camp-t tr', { hasText: 'CR1O2026201' }).click();
    const modal = page.locator('.modal');
    await expect(modal.locator('.res-red')).toContainText('Nivel de tensión: 13200 V. Ahora: válida, FebNoPer 100.00 %');
    await page.locator('#res-alimentador').fill('AL013-23000');
    await modal.getByRole('button', { name: 'Corregir' }).click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.toast')).toContainText('Alimentador corregido · recalculada: válida (FebNoPer 0 %)');
    const escritura = (await app.escrituras()).findLast(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')[2];
    expect(escritura).toMatchObject({ 'casos/CR1O2026201/alimentador': 'AL013-23000', 'casos/CR1O2026201/manual/alimentador': true,
      'casos/CR1O2026201/resultado': { medicion: 'valida', tolerancia: 'dentro', febNoPer: 0, origen: 'txt', graficas: true } });
    expect(await app.escrituras()).toContainEqual(['update', 'series/2026-10_CPT-MT/CR1O2026201', { nominal: 23000, tolerancia: 0.06 }]);
    await expect(page.locator('.camp-t tr', { hasText: 'CR1O2026201' }).getByTitle('Dentro de tolerancia')).toHaveText('0 %');
  });

  test('MT: en la vista previa del análisis se corrige el alimentador y se recalcula', async ({ page }) => {
    const datos = conCampana();
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { alimentador: 'AL013-13200', urbanidad: 'U', mult: { configuracion: 'Estrella' } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([{ name: 'CR1O2026201.txt', mimeType: 'text/plain', buffer: Buffer.from(hacerTXT({ v: () => [23000, 23000, 23000] })) }]);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('1 fuera de tolerancia');
    await modal.getByLabel('Alimentador de CR1O2026201').fill('AL013-23000');
    await modal.getByLabel('Alimentador de CR1O2026201').press('Tab');
    await expect(modal).toContainText('1 válida');
    await expect(modal).not.toContainText('fuera de tolerancia');
    await expect(modal).toContainText('23000 V · U');
  });

  test('análisis de TXT: misma lógica que la macro CalidadEnergia', async ({ page }) => {
    app = await abrirApp(page);
    const txts = {
      valida: hacerTXT(),
      ft: hacerTXT({ v: i => (i % 10 === 0 ? [14500, 13200, 13200] : [13200, 13200, 13200]) }),
      pocos: hacerTXT({ n: 500 }),
      intervalo: hacerTXT({ paso: 30 }),
      columnas: hacerTXT({ columnas: 73 }),
      saltos: hacerTXT({ saltos: [100, 200] }),
      monoSinV1: hacerTXT({ v: () => [0, 0, 0] }),
      monoConV2: hacerTXT({ v: () => [7620, 7620, 0] }),
      alim: hacerTXT({ v: () => [400, 400, 400] }),
      perturb: hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [13200, 13200, 13200] }),
      perturbLN: hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [7620, 7620, 7620] }),
      perturbMono: hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [7620, 0, 0] }),
      perturbBiSinV2: hacerTXT({ n: 1100, paso: 10, columnas: 197, v: () => [13300, 0, 0] }),
      vacio: '',
    };
    const r = await page.evaluate(async t => {
      const m = await import('/js/domain/analisis.js');
      const tri = { configuracion: 'Estrella', alimentador: 'AL013-13200', urbanidad: 'U' };
      const mono = { configuracion: 'Monofásico', alimentador: 'AL013-13200', urbanidad: 'R' };
      const a = (n, x, d = tri) => { const z = m.analizarMedicion(n, x, d); return [z.estado, z.detalle, typeof z.febNoPer === 'number' ? Math.round(z.febNoPer * 10000) / 10000 : z.febNoPer]; };
      return {
        valida: a('CR1O2026201.txt', t.valida),
        ft: a('CR1O2026201.txt', t.ft),
        pocos: a('CR1O2026201.txt', t.pocos),
        intervalo: a('CR1O2026201.txt', t.intervalo),
        columnas: a('CR1O2026201.txt', t.columnas),
        saltos: a('CR1O2026201.txt', t.saltos),
        monoSinV1: a('CR1O2026201.txt', t.monoSinV1, { configuracion: 'Monofásico', alimentador: 'AL013', urbanidad: 'U' }),
        monoConV2: a('CR1O2026201.txt', t.monoConV2, mono),
        alim: a('CR1O2026201.txt', t.alim),
        sinDatos: a('CR1O2026201.txt', t.valida, {}),
        perturb: a('DA1O2026013O00.txt', t.perturb, { configuracion: '', alimentador: 'AL013-13200', urbanidad: 'U' }),
        perturbLN: a('DA1O2026013O00.txt', t.perturbLN, { configuracion: '', alimentador: 'AL013-13200', urbanidad: 'U' }),
        perturbMono: a('DF1O2026011O00.txt', t.perturbMono, { configuracion: '', alimentador: 'AL013-13200', urbanidad: 'U' }),
        perturbBiSinV2: a('DF1N2026012O00.txt', t.perturbBiSinV2, { configuracion: 'Bifásico', alimentador: 'AL013-23000', urbanidad: 'U' }),
        perturbMonoBien: a('DF1N2026011O00.txt', t.perturbBiSinV2, { configuracion: '', alimentador: 'AL013-23000', urbanidad: 'U' }),
        vacio: a('CR1O2026201.txt', t.vacio),
        resultadoFT: m.resultadoDeAnalisis(m.analizarMedicion('CR1O2026201.txt', t.ft, tri)),
        resultadoOk: m.resultadoDeAnalisis(m.analizarMedicion('CR1O2026201.txt', t.valida, tri)),
        resultadoRevisar: m.resultadoDeAnalisis(m.analizarMedicion('CR1O2026201.txt', t.columnas, tri)),
      };
    }, txts);
    expect(r.valida).toEqual(['VALIDA', 'Registros: 700 | Estrella | Fases OK', 0]);
    expect(r.ft).toEqual(['VALIDA', 'Registros: 700 | Estrella | Fases OK', 0.1]); // 70 de 700 registros por encima de +6 %
    expect(r.pocos).toEqual(['FALLIDA', 'Insuficientes registros válidos: 500 (mínimo 576)', 0]);
    expect(r.intervalo).toEqual(['FALLIDA', 'Intervalo predominante NO es de 15 min. Registros: 700', 0]);
    expect(r.columnas).toEqual(['ADVERTENCIA', 'Número de columnas incorrecto: 73 (se esperan 74)', 0]);
    expect(r.saltos).toEqual(['ADVERTENCIA', 'Registros OK (700) pero 2 intervalo(s) fuera de 15 min', 0]);
    expect(r.monoSinV1).toEqual(['FALLIDA', 'Monofásico sin tensión en V1(0%)', 'N/D']);
    expect(r.monoConV2).toEqual(['FALLIDA', 'Monofásico con tensión en V2(100%) o V3(0%)', 0]);
    expect(r.alim).toEqual(['FALLIDA', 'Insuficientes registros válidos: 0 (mínimo 576)', 'ERROR ALIM.']);
    expect(r.sinDatos[0]).toBe('ADVERTENCIA');
    // Perturbaciones como los CR: trifásica contra 13200 (L-L), monofásica contra 7620 (L-N)
    expect(r.perturb).toEqual(['VALIDA', 'Registros: 1100 | Trifásico | Fases OK', 0]);
    expect(r.perturbLN).toEqual(['FALLIDA', 'Insuficientes registros válidos: 0 (mínimo 1008)', 'ERROR ALIM.']);
    expect(r.perturbMono).toEqual(['VALIDA', 'Registros: 1100 | Monofásico | Fases OK', 0]);
    // El código dice bifásico pero el TXT solo trae V1: se dice la causa de fondo (no solo "Insuficientes registros válidos: 0")
    expect(r.perturbBiSinV2).toEqual(['FALLIDA', 'Bifásico sin tensión en V2(0%): el tipo de instalación del código no coincide con las fases del TXT. Revisa la configuración en multiplicadores o la conexión del equipo (registros válidos: 0 de 1100)', 'ERROR ALIM.']);
    expect(r.perturbMonoBien).toEqual(['VALIDA', 'Registros: 1100 | Monofásico | Fases OK', 0]); // el mismo TXT con el código monofásico
    expect(r.vacio).toEqual(['FALLIDA', 'Archivo TXT vacío o sin datos', 'N/D']);
    expect(r.resultadoFT).toEqual({ medicion: 'valida', febNoPer: 10, tolerancia: 'fuera' });
    expect(r.resultadoOk).toEqual({ medicion: 'valida', febNoPer: 0, tolerancia: 'dentro' });
    expect(r.resultadoRevisar).toEqual({ medicion: 'revisar' });
  });

  test('gráficas: al analizar el TXT se guardan voltaje y corriente y se ven con la banda de tolerancia', async ({ page }) => {
    const datos = conCampana();
    Object.assign(datos.campanas['2026-10_CPT-MT'].casos.CR1O2026201, { alimentador: 'AL013-13200', urbanidad: 'U', mult: { configuracion: 'Monofásico' } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    // Mismo formato que el TXT de ECAMEC: U1Max, U1, U1Min … I1Max, I1, I1Min …
    const enc = ['Fecha y Hora', 'U1Max [V]', 'U1 [V]', 'U1Min [V]', 'U2Max [V]', 'U2 [V]', 'U2Min [V]', 'U3Max [V]', 'U3 [V]', 'U3Min [V]', 'I1Max [A]', 'I1 [A]', 'I1Min [A]', 'I2Max [A]', 'I2 [A]', 'I2Min [A]', 'I3Max [A]', 'I3 [A]', 'I3Min [A]'];
    const f = x => String(x).padStart(2, '0');
    const lineas = ['\ufeff' + [...enc, ...Array.from({ length: 74 - enc.length }, (_, i) => 'C' + i)].join(',')];
    for (let i = 0; i < 700; i++) {
      const d = new Date(Date.UTC(2026, 9, 1, 8, 0) + i * 15 * 60000);
      const u = i % 10 === 0 ? 8300 : 7700; // 10 % de los registros arriba del +6 %
      lineas.push([`${f(d.getUTCDate())}/${f(d.getUTCMonth() + 1)}/2026 ${f(d.getUTCHours())}:${f(d.getUTCMinutes())}:00`, u + 50, u, u - 50, 6, 5, 4, 2, 1, 1, 30, 25 + (i % 4), 20, 0, 0, 0, 0, 0, 0, ...Array(74 - enc.length).fill('1')].join(','));
    }
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([{ name: 'CR1O2026201.txt', mimeType: 'text/plain', buffer: Buffer.from(lineas.join('\r\n')) }]);
    await page.getByRole('button', { name: 'Guardar resultados' }).click();
    const escritas = await app.escrituras();
    const serie = escritas.find(([op, ruta]) => op === 'update' && ruta === 'series/2026-10_CPT-MT')[2].CR1O2026201;
    expect(serie).toMatchObject({ inicio: '01/10/2026 08:00:00', nominal: 7620, tolerancia: 0.06, codigo: 'CR1O2026201' });
    expect(serie.t.length).toBe(700);
    expect(serie.U['1'].v.slice(0, 2)).toEqual([8300, 7700]);
    expect(serie.I['1'].v.slice(0, 2)).toEqual([25, 26]);
    expect(escritas.find(([, ruta]) => ruta === 'campanas/2026-10_CPT-MT')[2]['casos/CR1O2026201/resultado']).toMatchObject({ graficas: true, tolerancia: 'fuera' });

    // Desde el caso (en la compu, también desde su fila): voltaje (solo V1, la única fase con tensión) y corriente
    const fila = page.locator('.camp-t tr', { hasText: 'CR1O2026201' }); await expect(fila.locator('.b-graf')).toHaveCount(1);
    await fila.click(); await page.getByRole('button', { name: 'Ver gráficas de voltaje y corriente' }).click();
    const modal = page.locator('.graf-modal');
    await expect(modal).toContainText('±6 %, 7,163 a 8,077 V');
    await expect(modal.locator('.graf-dato')).toHaveCount(1);
    await expect(modal.locator('.graf-dato')).toContainText('10.0 % fuera');
    await expect(modal.locator('[data-graf="u"] .graf-linea')).toHaveCount(1);
    await expect(modal.locator('[data-graf="u"] .graf-banda')).toHaveCount(1);
    await expect(modal.locator('[data-graf="i"] .graf-linea')).toHaveCount(1);
    // Al pasar el cursor se ven fecha, voltaje y corriente de ese momento
    const area = modal.locator('[data-graf="u"]');
    await area.evaluate(e => e.scrollIntoView({ block: 'center' })); const caja = await area.boundingBox();
    await page.mouse.move(caja.x + 0.2, caja.y + caja.height / 2);
    await expect(modal.locator('.graf-tooltip').first()).toContainText('01/10 08:00');
    await expect(modal.locator('.graf-tooltip').first()).toContainText('8,300 V');
    await expect(modal.locator('.graf-tooltip').first()).toContainText('25.0 A');
    expect(app.errores).toEqual([]);
  });

  test('resultados: subir los TXT llena los resultados y los FT pasan a seguimiento', async ({ page }) => {
    const datos = conCampana();
    const cs = datos.campanas['2026-10_CPT-MT'].casos;
    Object.assign(cs.CR1O2026201, { alimentador: 'AL013-13200', urbanidad: 'U', mult: { configuracion: 'Estrella' } });
    Object.assign(cs.CR1O2026202, { alimentador: 'AL013-13200', urbanidad: 'U', mult: { configuracion: 'Estrella' } });
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('resultados'); });
    const archivo = (name, texto) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(texto) });
    await (await enArchivos(page, 'TXT de las mediciones')).locator('input').setInputFiles([
      archivo('CR1O2026201.txt', hacerTXT({ v: i => (i % 10 === 0 ? [14500, 13200, 13200] : [13200, 13200, 13200]) })),
      archivo('CR1O2026202.txt', hacerTXT({ columnas: 73 })),
      archivo('CR1O2026999.txt', hacerTXT()),
    ]);
    const modal = page.locator('.modal');
    await expect(modal).toContainText('Análisis de 2 mediciones');
    await expect(modal).toContainText('1 fuera de tolerancia');
    await expect(modal).toContainText('Sin caso con ese código (no se guardan): CR1O2026999.txt');
    await expect(modal.locator('tr', { hasText: 'CR1O2026201' })).toContainText('10.00 %');
    await expect(modal.locator('tr', { hasText: 'CR1O2026202' })).toContainText('POR REVISAR');
    await page.getByRole('button', { name: 'Guardar resultados' }).click();
    const [op, ruta, guardado] = (await app.escrituras()).at(-1);
    expect([op, ruta]).toEqual(['update', 'campanas/2026-10_CPT-MT']);
    expect(guardado['casos/CR1O2026201/resultado']).toMatchObject({ medicion: 'valida', febNoPer: 10, tolerancia: 'fuera', origen: 'txt', por: 'David García', analisis: { estado: 'VALIDA', registros: 700 } });
    expect(guardado['casos/CR1O2026202/resultado']).toMatchObject({ medicion: 'revisar', analisis: { estado: 'ADVERTENCIA' } });
    await expect(page.locator('.camp-t tr', { hasText: 'CR1O2026202' })).toContainText('Por revisar');
    await expect(page.locator('.camp-t tr', { hasText: 'CR1O2026202' })).toContainText('Número de columnas incorrecto');

    // Recalcular con los datos actuales (sin volver a subir los TXT)
    await (await enArchivos(page, 'Recalcular')).click();
    await expect(modal).toContainText('Análisis de 2 mediciones');
    await app.ejecutar(() => cerrarAnalisis());
    await nav(page, 'Seguimiento FT');
    await expect(page.locator('.card', { hasText: 'CR1O2026201' })).toContainText('Falta avisar a DELSUR');
  });

  test('coordenadas desde la base en Firebase: al importar los listados y con el botón', async ({ page }) => {
    const datos = conCampana();
    datos.coordenadas = { 111: [13.7001, -89.21], 222: [13.6, -89.3], 333: [13.5, -88.9], 901: [13.65, -89.2] };
    app = await abrirApp(page, { excel: true, datos });
    await cerrarAlerta(page);
    // Botón de la campaña: CR1O2026202 tiene el CT corregido a mano pero no coordenadas
    await app.ejecutar(() => { abrirCampanaTrabajo('2026-10_CPT-MT'); setCampanaVista('casos'); });
    await (await enArchivos(page, 'Coordenadas')).click();
    await expect.poll(async () => (await app.escrituras()).at(-1)?.[1]).toBe('campanas/2026-10_CPT-MT');
    expect((await app.escrituras()).at(-1)[2]).toMatchObject({ 'casos/CR1O2026201/lat': 13.7001, 'casos/CR1O2026201/lng': -89.21, 'casos/CR1O2026202/lat': 13.6, 'casos/DA1O2026011O00/lat': 13.6 });

    // Al importar listados nuevos, los casos traen sus coordenadas
    await app.ejecutar(() => { switchTab('campanas'); abrirImportListados(); });
    await page.locator('.modal input[type=file]').setInputFiles(LISTADOS);
    await page.getByRole('button', { name: 'Guardar campañas' }).click();
    await expect.poll(async () => (await app.escrituras()).filter(([, r]) => r === 'campanas/2026-10_CPT-BT').length).toBe(1);
    const bt = (await app.escrituras()).find(([, r]) => r === 'campanas/2026-10_CPT-BT')[2];
    expect(bt).toMatchObject({ 'casos/CR1O2026001/lat': 13.65, 'casos/CR1O2026001/lng': -89.2 });
    expect(bt['casos/CR1O2026002/lat']).toBeUndefined();
    const mt = (await app.escrituras()).filter(([, r]) => r === 'campanas/2026-10_CPT-MT').at(-1)[2];
    expect(mt['casos/CR1O2026203/lat']).toBe(13.5); // caso nuevo
    expect(mt['casos/CR1O2026201/lat']).toBeUndefined(); // ya las tenía (se completaron arriba con el botón)
  });
});

// ── Análisis de reclamos (macros Graficar y Armónicos) ──
// TXT sintéticos con el mismo formato del ECAMEC: 144 registros de 10 minutos.
const fechaTXT = i => { const d = new Date(Date.UTC(2026, 8, 1) + i * 600000); const z = n => String(n).padStart(2, '0'); return `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:00`; };
// Tensión (74 columnas): 13.2 kV, los primeros 10 registros 8 % arriba (FT); PST 2 en el primero
// TXT de tensión de BT (dos fases de 120 V) con STOTAL en VA: u(i) da la tensión del registro i
function txtBT({ u = () => 120, i1 = 50, i2 = 50, sVA = 10000 } = {}) {
  const enc = ['Fecha y Hora'];
  for (const p of [1, 2, 3]) enc.push(`U${p}Max [V]`, `U${p} [V]`, `U${p}Min [V]`);
  for (const p of [1, 2, 3]) enc.push(`I${p}Max [A]`, `I${p} [A]`, `I${p}Min [A]`);
  while (enc.length < 71) enc.push(`Otra${enc.length} [x]`);
  enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]', '');
  const filas = [enc.join(',')];
  for (let i = 0; i < 144; i++) {
    const v = u(i); const f = [fechaTXT(i)];
    f.push(v + 1, v, v - 1, v + 1, v, v - 1, 0, 0, 0);
    f.push(i1, i1 * 0.6, i1 * 0.3, i2, i2 * 0.6, i2 * 0.3, 0, 0, 0);
    while (f.length < 71) f.push(0);
    f.push(0.5, 0.5, 0);
    f.push(sVA);
    filas.push(f.join(','));
  }
  return filas.join('\r\n');
}
function txtTension({ stotal = false } = {}) {
  const enc = ['Fecha y Hora'];
  for (const p of [1, 2, 3]) enc.push(`U${p}Max [V]`, `U${p} [V]`, `U${p}Min [V]`);
  for (const p of [1, 2, 3]) enc.push(`I${p}Max [A]`, `I${p} [A]`, `I${p}Min [A]`);
  while (enc.length < 71) enc.push(`Otra${enc.length} [x]`);
  enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]');
  if (stotal) enc.push('');
  const filas = [enc.join(',')];
  for (let i = 0; i < 144; i++) {
    const u = i < 10 ? 13200 * 1.08 : 13200;
    const f = [fechaTXT(i)];
    for (let p = 0; p < 3; p++) f.push(u + 50, u, u - 50);
    for (let p = 0; p < 3; p++) f.push(80, 50, 30);
    while (f.length < 71) f.push(0);
    f.push(i === 0 ? 2 : 0.5, 0.5, 0.5);
    if (stotal) f.push(400000);
    filas.push(f.join(','));
  }
  return filas.join('\r\n');
}
// Armónicos (197 columnas): H5 de tensión al 3 %, salvo en la fase 1 los primeros 15 registros al 7 % (límite 6 %)
function txtArmonicos() {
  const enc = ['Fecha y Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', 'I1 [A]', 'I2 [A]', 'I3 [A]', 'I4 [A]', 'P1 [kW]', 'P2 [kW]', 'P3 [kW]', 'PTotal [kW]', 'FP1', 'FP2', 'FP3', 'EA1 [kWh]', 'EA2 [kWh]', 'EA3 [kWh]', 'EATot [kWh]'];
  for (let n = 1; n <= 25; n++) for (let p = 1; p <= 3; p++) enc.push(`Uarm${n}-${p}`);
  for (let n = 1; n <= 25; n++) for (let p = 1; p <= 4; p++) enc.push(`Iarm${n}-${p}`);
  enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]');
  const filas = [enc.join(',')];
  for (let i = 0; i < 144; i++) {
    const f = [fechaTXT(i), 13200, 13200, 13200, 50, 50, 50, 1, 5, 5, 5, 15, 1, 1, 1, 0, 0, 0, 0];
    for (let n = 1; n <= 25; n++) for (let p = 1; p <= 3; p++) f.push(n === 1 ? 13200 : n === 5 ? 13200 * (p === 1 && i < 15 ? 0.07 : 0.03) : 0);
    for (let n = 1; n <= 25; n++) for (let p = 1; p <= 4; p++) f.push(n === 1 ? 50 : n === 5 ? 2.5 : 0);
    f.push(0.5, 0.5, 0.5);
    filas.push(f.join(','));
  }
  return filas.join('\r\n');
}

// Armónicos a la medida: u(i, n, p) e iA(i, n, p) en V y A por orden (n = 1 fundamental), P(i, p) en kW
function txtArmonicosCon({ u, iA, P, filas = 144, paso = 10 }) {
  const enc = ['Fecha y Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', 'I1 [A]', 'I2 [A]', 'I3 [A]', 'I4 [A]', 'P1 [kW]', 'P2 [kW]', 'P3 [kW]', 'PTotal [kW]', 'FP1', 'FP2', 'FP3', 'EA1 [kWh]', 'EA2 [kWh]', 'EA3 [kWh]', 'EATot [kWh]'];
  for (let n = 1; n <= 25; n++) for (let p = 1; p <= 3; p++) enc.push(`Uarm${n}-${p}`);
  for (let n = 1; n <= 25; n++) for (let p = 1; p <= 4; p++) enc.push(`Iarm${n}-${p}`);
  enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]');
  const out = [enc.join(',')];
  for (let i = 0; i < filas; i++) {
    const ps = [1, 2, 3].map(p => P(i, p));
    const f = [fechaTXT(i * paso / 10), 13200, 13200, 13200, 50, 50, 50, 1, ...ps, ps.reduce((a, b) => a + b, 0), 1, 1, 1, 0, 0, 0, 0];
    for (let n = 1; n <= 25; n++) for (let p = 1; p <= 3; p++) f.push(u(i, n, p));
    for (let n = 1; n <= 25; n++) for (let p = 1; p <= 4; p++) f.push(p === 4 ? 0 : iA(i, n, p));
    f.push(0.5, 0.5, 0.5);
    out.push(f.join(','));
  }
  return out.join('\r\n');
}

test.describe('Análisis de reclamos', () => {
  test('armónicos sin carga y cada 15 min: intervalo real, P95 de corriente en amperios y DATI que no aplica', async ({ page }) => {
    const XLSX = require('xlsx');
    app = await abrirApp(page, { excel: true });
    // Monofásico de 1.2 kW: I1 = 9 A; H9 de 1 A en 1 de cada 4 intervalos (límite 0.8 A) y H3 de 1 A siempre
    const txt = txtArmonicosCon({ filas: 200, paso: 15, P: (i, p) => (p === 1 ? 1.2 : 0), u: (i, n, p) => (p === 1 ? (n === 1 ? 120 : n === 3 ? 3 : 0.1) : 0),
      iA: (i, n, p) => (p !== 1 ? 0 : n === 1 ? 9 : n === 3 ? 1 : n === 9 && i % 4 === 0 ? 1 : 0) });
    const r = await page.evaluate(async t => {
      const m = await import('/js/domain/reclamo.js');
      const a = m.analizarArmonicos(t, 1);
      const fila = nombre => a.corriente.find(f => f.nombre === nombre);
      return {
        intervalo: a.intervalo, regimen: a.regimenCorriente,
        dati: m.textoP95Corriente(fila('DATI (Total)'), fila('DATI (Total)').fases['1']),
        h3: [m.textoP95Corriente(fila('H3 - DAII'), fila('H3 - DAII').fases['1']), fila('H3 - DAII').fases['1'].cumple],
        h9: [m.textoP95Corriente(fila('H9 - DAII'), fila('H9 - DAII').fases['1']), fila('H9 - DAII').fases['1'].pct, fila('H9 - DAII').fases['1'].cumple],
        espectroH9: [a.espectro.find(e => e.n === 9).daiiA['1'], a.espectro.find(e => e.n === 9).limIiA],
      };
    }, txt);
    expect(r.intervalo).toBe(15);
    expect(r.regimen).toBe('A');
    expect(r.dati).toBe('No aplica (P < 3.5 kW)');
    expect(r.h3).toEqual(['1.000 A', true]);
    expect(r.h9).toEqual(['1.000 A', 25, false]); // 1 A pasa de 0.8 A en el 25 % del tiempo
    expect(r.espectroH9).toEqual([1, 0.8]);

    // En la pantalla y en el Excel se ve el intervalo real, el aviso y la corriente en amperios
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'RE192026999.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) });
    await verVista(page, 'Armónicos');
    await expect(page.locator('p.graf-periodo')).toContainText('200 intervalos de 15 minutos');
    await expect(page.locator('.cft-av', { hasText: 'cada 15 minutos' })).toBeVisible();
    await expect(page.locator('.cft-av', { hasText: 'la corriente se evalúa en amperios' })).toBeVisible();
    const tablaI = page.locator('.eqf-caja', { hasText: 'Tabla 5 (Arts. 49-51)' });
    await expect(tablaI.locator('tr', { hasText: 'DATI' })).toContainText('No aplica');
    await expect(tablaI.locator('tr', { hasText: 'H9 - DAII' })).toContainText('1.000 A');
    await expect(page.locator('.veredicto').first()).toContainText('Corriente: NO CUMPLE');
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel de armónicos' }).click();
    const libro = XLSX.readFile(await (await descarga).path());
    const resumen = XLSX.utils.sheet_to_json(libro.Sheets.Resumen_Armonicos, { header: 1, defval: '' });
    expect(resumen[1][0]).toContain('Intervalos: 200 (15 min c/u)');
    expect(resumen[2][0]).toContain('los registros vienen cada 15 min');
    const fila = nombre => resumen.find(f => f[0] === nombre);
    expect(fila('DATI (Total)')[2]).toBe('No aplica (P < 3.5 kW)');
    expect(fila('H9 - DAII').slice(2, 3).concat(fila('H9 - DAII').slice(11, 12))).toEqual(['1.000 A', 'NO CUMPLE']);
    const graficos = XLSX.utils.sheet_to_json(libro.Sheets.Graficos, { header: 1, defval: '' });
    // La pestaña rápida analiza como trifásico (por defecto): la fase 1 es la que tiene carga
    expect(graficos[0].slice(5, 7)).toEqual(['Lim.Ii(A)', 'Ii P95 F1(A)']);
    expect(graficos.find(f => f[0] === 'H9').slice(5, 7)).toEqual([0.8, 1]);
    const detalle = XLSX.utils.sheet_to_json(libro.Sheets.Detalle_I, { header: 1 });
    expect(detalle[0]).toContain('Ii H9 F1 (A)');
    expect(detalle[0]).toContain('DAII H9 F1 (%)');
  });

  test('calcula el FebNoPer y los armónicos como las macros', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async ([tt, ta, ts]) => {
      const m = await import('/js/domain/reclamo.js');
      const d = m.leerTension(tt);
      const t = m.analizarTension(d, { fases: 3, nominal: 13200, tol: 0.06, kva: 100, vll: 240 });
      const a = m.analizarArmonicos(ta, 3);
      const h5 = a.tension.find(f => f.nombre === 'H5 - TDI');
      return {
        tipos: [m.tipoDeTXT(tt), m.tipoDeTXT(ta)], fases: m.fasesConTension(d.U), nominal: m.sugerirNominal(d.U), stotal: d.stotal,
        resumen: t.resumen, pst: t.pstP95, iTrafo: t.iMaxTrafo, conS: m.leerTension(ts).stotal, carga: m.analizarTension(m.leerTension(ts), { fases: 3, nominal: 13200, tol: 0.06 }).carga,
        n: a.n, vdat: a.tension[0].fases['1'].p95, h5: h5.fases, cumpleT: a.cumpleTension, cumpleI: a.cumpleCorriente, lim: [h5.limTxt, a.tension[1].limTxt],
        guardado: m.resumenGuardado(t, a),
      };
    }, [txtTension(), txtArmonicos(), txtTension({ stotal: true })]);
    expect(r.tipos).toEqual(['tension', 'armonicos']);
    expect(r.fases).toBe(3);
    expect(r.nominal).toBe(13200);
    expect(r.stotal).toBeNull(); // sin STOTAL no hay cargabilidad (la macro tomaba PST3)
    expect(r.conS).toEqual({ origen: 'columna 75', encabezado: '' });
    expect(r.carga.max).toBe(400); // STOTAL en VA → kVA
    expect(r.resumen).toMatchObject({ total: 144, invalidos: 0, validos: 144, ft: 10, estado: 'FUERA DE TOLERANCIA' });
    expect(r.resumen.febNoPer).toBeCloseTo(10 / 144, 6);
    expect(r.resumen.porFase['1']).toEqual({ ft: 10, febNoPer: 10 / 144 }); // dato de análisis por fase
    expect(r.iTrafo).toBeCloseTo(100 * 1000 / (Math.sqrt(3) * 240), 6); // trifásico: kVA × 1000 / (√3 × V L-L)
    expect(r.pst['1']).toBeCloseTo(0.5, 6);
    expect(r.n).toBe(144);
    expect(r.h5['1']).toMatchObject({ exc: 15, cumple: false });
    expect(r.h5['1'].pct).toBeCloseTo(1500 / 144, 6);
    expect(r.h5['2']).toMatchObject({ exc: 0, cumple: true });
    expect(r.cumpleT).toEqual({ 1: false, 2: true, 3: true });
    expect(r.cumpleI).toEqual({ 1: true, 2: true, 3: true });
    expect(r.lim).toEqual(['6.0%', '2.0%']);
    expect(r.guardado).toEqual({ tension: { febNoPer: 10 / 144, estado: 'FUERA DE TOLERANCIA' }, flicker: 'CUMPLE', armonicos: { tension: 'NO CUMPLE', corriente: 'CUMPLE' } });
  });

  test('sube los dos TXT, muestra las gráficas y lo guarda en el reclamo', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.locator('.cft-sigue').getByRole('button', { name: 'Analizar TXT' }).click();
    await page.locator('.graf-modal input[type=file]').setInputFiles([
      { name: 'RE192026456.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) },
      { name: 'RE1920264560.txt', mimeType: 'text/plain', buffer: Buffer.from(txtArmonicos()) }]);
    await verVista(page, 'Datos');
    const modal = page.locator('.graf-modal');
    await expect(modal.locator('.an-arch.lleno')).toHaveCount(2);
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    // Arriba, el resultado que cuenta contra el límite de 5 %
    await expect(modal.locator('.an-ver')).toContainText('FT6.94 %FebNoPer, el límite es 5 %');
    // Medición: las variables apiladas con el mismo tiempo; cada una se enciende y se apaga
    await verVista(page, 'Medición');
    for (const g of ['u', 'i']) await expect(modal.locator(`[data-graf="${g}"]`)).toHaveCount(1);
    await expect(modal.locator('[data-graf="u"] .graf-sombra')).toHaveCount(3); // del mínimo al máximo de cada fase
    await expect(modal).toContainText('no trae STOTAL');
    await expect(modal.locator('.an-tension tr', { hasText: 'FebNoPer' })).toContainText('6.94 %');
    await modal.getByRole('button', { name: 'PST', exact: true }).click();
    await expect(modal.locator('[data-graf="pst"]')).toHaveCount(1);
    await modal.getByRole('button', { name: 'Corriente', exact: true }).click();
    await expect(modal.locator('[data-graf="i"]')).toHaveCount(0);
    await modal.locator('.md-chips').getByRole('button', { name: 'Armónicos', exact: true }).click();
    for (const g of ['vdat', 'dati']) await expect(modal.locator(`[data-graf="${g}"]`)).toHaveCount(1);
    // Cambiar la tolerancia recalcula
    await verVista(page, 'Datos');
    await page.locator('#ar-red').selectOption('rural_bt');
    await expect(modal.locator('.an-ver')).toContainText('DT0.00 %');
    await page.locator('#ar-red').selectOption('urbano_mt');
    await verVista(page, 'Armónicos');
    await expect(modal.locator('.veredicto').first()).toContainText('Tensión: NO CUMPLE');
    await expect(modal.locator('.veredicto').nth(1)).toContainText('Tensión: CUMPLE');
    await expect(modal.locator('.tabla-arm td.mal')).toHaveCount(1); // H5 de la fase 1
    await expect(modal.locator('.diagnostico')).toContainText('Severidad de lo que no cumple');
    await expect(modal.locator('.diagnostico')).toContainText('H5');
    await modal.getByRole('button', { name: 'Guardar en el reclamo' }).click();
    await expect(page.locator('.toast')).toContainText('Análisis guardado');
    const esc = await app.escrituras();
    const archivos = esc.find(([, ruta]) => ruta === 'archivosReclamo/r9')[2];
    expect(archivos.tension.nombre).toBe('RE192026456');
    expect(archivos.armonicos.gz.length).toBeGreaterThan(100);
    const guardado = esc.find(([, ruta, v]) => ruta === 'analizadores/r9' && v.analisisReclamo)[2].analisisReclamo;
    expect(guardado.params).toMatchObject({ fases: 3, nominal: '13200', red: 'urbano_mt' });
    expect(guardado.resultado.armonicos).toEqual({ tension: 'NO CUMPLE', corriente: 'CUMPLE' });
    await page.locator('.back-btn').click();
    // El expediente muestra el resultado; con FebNoPer > 5 % pasa a fuera de tolerancia
    const med = page.locator('.exp-medicion');
    await expect(med).toContainText('FebNoPer 6.94 %, fuera de tolerancia');
    await expect(med).toContainText('Armónicos de tensión no cumplen');
    await expect(med).toContainText('Armónicos de corriente cumplen');
    await expect(page.locator('.exped-chip')).toHaveText('FT');
    await expect(app$(page)).toContainText('Armónicos de tensión fuera de límite. Le toca corregirlo al usuario');
    await expect(med).toContainText('Falta avisar a DELSUR');
    await nav(page, 'Seguimiento FT');
    await expect(page.locator('.ft-card')).toContainText('USUARIO DE PRUEBA · Reclamo');
    // Al reabrir se cargan los TXT guardados (comprimidos) y los datos de la medición
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.locator('.exp-medicion').getByRole('button', { name: 'Ver análisis' }).click();
    await expect(modal.locator('.an-ver')).toContainText('6.94 %');
    await verVista(page, 'Datos');
    await expect(modal.locator('.an-arch.lleno')).toHaveCount(2);
  });

  test('despacho de reclamos BT a Campos y Servicios: usuario y DS, y el TXT los retira', async ({ page }) => {
    const datos = { ...fixture, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', corte: 'DS200002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', direccion: 'COLONIA BT 2, ZARAGOZA', medidor: 'MED-2', area: 'CPT BT', recibido: '2026-09-20', lat: 13.6, lng: -89.2 } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.ctl-reportes summary').click(); // Despachar está en el menú ⋯
    await page.getByRole('button', { name: 'Despachar a Campos y Servicios' }).click();
    const modal = page.locator('.modal');
    // Solo los de BT sin instalar (el de MT no aparece)
    await expect(modal.locator('.desp-rec')).toHaveCount(1);
    await modal.locator('.desp-rec input[type=checkbox]').check();
    // Pregunta cuándo se instala y se retira (al poner la instalación propone el 8.º día)
    await modal.getByRole('button', { name: /Revisar despacho \(1 reclamo · 2 equipos\)/ }).click();
    await expect(page.locator('.toast')).toContainText('Escribe cuándo se instala y se retira RE192026777');
    const fechas = modal.locator('.desp-rec input[type=date]');
    await fechas.nth(0).fill('2026-09-24');
    await fechas.nth(0).dispatchEvent('change');
    await expect(fechas.nth(1)).toHaveValue('2026-10-02');
    await fechas.nth(1).fill('2026-10-03');
    await fechas.nth(1).dispatchEvent('change');
    // Buscador de equipos: por serie (sin importar mayúsculas) o por viñeta
    const buscar = modal.locator('.desp-rec input[list=desp-equipos]');
    const libres = await page.locator('#desp-equipos option').evaluateAll(os => os.map(o => o.value));
    expect(libres.length).toBeGreaterThan(1);
    await buscar.nth(0).fill(libres[0].toLowerCase());
    await buscar.nth(0).dispatchEvent('change');
    await expect(buscar.nth(0)).toHaveValue(libres[0]);
    await buscar.nth(1).fill(libres[0]);
    await buscar.nth(1).dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho/ }).click();
    await expect(page.locator('.toast')).toContainText('está elegido dos veces');
    await buscar.nth(1).fill(libres[1]);
    await buscar.nth(1).dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho/ }).click();
    // Vista previa de Despachos
    await expect(app$(page)).toContainText('RE192026777');
    await page.getByRole('button', { name: 'Despachar 2 equipos' }).click();
    const inst = (await app.escrituras()).filter(([op, ruta]) => op === 'push' && ruta === 'analizadores').map(e => e[2]);
    expect(inst).toHaveLength(2);
    expect(inst[0]).toMatchObject({ caso: 'RE192026777', lugar: 'USUARIO BT DE PRUEBA', fechaInstalacion: '2026-09-24', fechaRetiro: '2026-10-03', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', notas: 'CT20002' });
    expect(inst[0].reclamo).toBeUndefined();
    // Correo del despacho: los datos del usuario salen del expediente (en el DS, su código en CT/DS)
    const correo = await page.evaluate(async ({ inst, reclamos }) => {
      const { correoDespacho } = await import('/js/domain/correo-despacho.js');
      return correoDespacho({ instalaciones: inst, campanas: {}, reclamos }).texto.split('\n').map(l => l.split('\t'));
    }, { inst, reclamos: datos.reclamos });
    expect(correo[1]).toEqual(['', '24/09/2026', '03/10/2026', 'RE192026777', inst[0].serie, 'USUARIO BT DE PRUEBA', '900200', 'COLONIA BT 2, ZARAGOZA', 'CT20002']);
    expect(correo[2]).toEqual(['', '24/09/2026', '03/10/2026', 'DS200002', inst[1].serie, 'DS · USUARIO BT DE PRUEBA', '900200', 'COLONIA BT 2, ZARAGOZA', 'DS200002']);
    expect((await app.escrituras()).find(([op, r]) => op === 'push' && r === 'historialCargas')[2].memo).toContain('N° DGEHM');
    expect(inst[1]).toMatchObject({ caso: 'DS200002', lugar: 'DS · USUARIO BT DE PRUEBA', reclamo: { id: 'RE-92026777', n: 1, punto: 'DS' } });
    await page.locator('.modal-overlay').evaluateAll(ms => ms.forEach(m => m.remove())); // memo
    // Deshacer el despacho (administrador): borra las instalaciones, quita el préstamo y el reclamo vuelve a la lista
    const antes = (await app.escrituras()).length;
    await page.getByRole('button', { name: /Deshacer despacho/ }).first().click();
    await expect(page.locator('.toast')).toContainText('Despacho deshecho: 2 instalaciones borradas');
    const hechas = (await app.escrituras()).slice(antes);
    expect(hechas.filter(([op, r]) => op === 'remove' && r.startsWith('analizadores/'))).toHaveLength(2);
    const equiposUpd = hechas.filter(([op, r]) => op === 'update' && r.startsWith('equipos/')).map(e => e[2]);
    expect(equiposUpd).toHaveLength(2);
    for (const u of equiposUpd) { expect(u.prestado).toBe(false); expect(u.movimientos.some(m => String(m.nota).includes('RE192026777') || String(m.nota).includes('DS200002'))).toBe(false); }
    expect(hechas.some(([op, r]) => op === 'remove' && r.startsWith('historialCargas/'))).toBe(true);
    // Se genera de nuevo
    await nav(page, 'Reclamos');
    await page.locator('.ctl-reportes summary').click(); // Despachar está en el menú ⋯
    await page.getByRole('button', { name: 'Despachar a Campos y Servicios' }).click();
    await modal.locator('.desp-rec input[type=checkbox]').check();
    await fechas.nth(0).fill('2026-09-24');
    await fechas.nth(0).dispatchEvent('change');
    await fechas.nth(1).fill('2026-10-03');
    await fechas.nth(1).dispatchEvent('change');
    await buscar.nth(0).fill(libres[0]);
    await buscar.nth(0).dispatchEvent('change');
    await buscar.nth(1).fill(libres[1]);
    await buscar.nth(1).dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho/ }).click();
    await page.getByRole('button', { name: 'Despachar 2 equipos' }).click();
    await page.locator('.modal-overlay').evaluateAll(ms => ms.forEach(m => m.remove()));
    // En el expediente: el usuario como principal y el DS como punto, los dos con Campos y Servicios
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    const med = page.locator('.exp-medicion');
    await expect(med.locator('.pil', { hasText: 'Campos y Servicios' })).toHaveCount(1);
    await expect(page.locator('.exp-punto')).toContainText('DS'); await expect(page.locator('.exp-punto')).toContainText('Campos y Servicios');
    // Recorrido BT: despacho hecho (usuario + DS) y sigue el TXT, que pone las fechas reales
    await expect(med.locator('.cft-p.ok[data-paso="despachado"]')).toContainText('Usuario y DS, a Campos y Servicios');
    await expect(med.locator('.cft-p.act')).toHaveAttribute('data-paso', 'analizado');
    await expect(med.locator('.cft-p[data-paso="cierre"]')).toHaveCount(0); // no aplica (no es FT)
    await expect(med.locator('.cft-p.fal[data-paso="memo"]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Analizar TXT (parcial)' })).toHaveCount(0);
    // Una sola planilla con los dos: arriba el usuario (CT) y en el recuadro DS el equipo del DS (corte del reclamo)
    await page.evaluate(() => { window.__docs = []; const o = URL.createObjectURL; URL.createObjectURL = b => { b.text?.().then(t => window.__docs.push(t)); return o(b); }; });
    await page.locator('.exp-punto-main').click();
    await page.locator('.exp-punto').getByRole('button', { name: 'Ver instalación' }).click();
    await page.getByRole('button', { name: /Planilla de instalación/ }).click();
    await expect.poll(() => page.evaluate(() => window.__docs.length)).toBe(1);
    const planilla = await page.evaluate(() => window.__docs[0]);
    const copias = planilla.split('class="copia"');
    expect(copias).toHaveLength(3);
    expect(copias[1]).toContain(inst[0].serie);
    expect(copias[1].split('CT20002')).toHaveLength(2); // el CT va arriba y ya no se repite en Observación
    expect(copias[2]).not.toContain('CT20002');
    expect(copias[2]).toContain(inst[1].serie);
    // En el recuadro DS: el número es el código del DS y en Centro MT/BT ó Corte va el código DGEHM del reclamo
    expect(copias[2]).toMatch(/Número DGEHM<\/td><td[^>]*>DS200002</);
    expect(copias[2]).toMatch(/Corte<\/td><td[^>]*>RE192026777</);
    expect(planilla).not.toContain('SIGET');
    expect(copias[2]).toContain('USUARIO BT DE PRUEBA');
    expect(copias[2]).not.toContain('DS · ');
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    // El TXT del usuario propone las fechas reales y al guardar queda retirada
    await page.locator('.cft-sigue').getByRole('button', { name: 'Analizar TXT del usuario' }).click();
    await page.locator('.graf-modal input[type=file]').setInputFiles([{ name: 'RE192026777.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) }]);
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-fecha-inst')).toHaveValue('2026-09-01');
    await expect(page.locator('#ar-fecha-retiro')).toHaveValue('2026-09-01');
    await page.locator('#ar-fecha-retiro').fill('2026-09-02');
    await page.locator('#ar-fecha-retiro').dispatchEvent('change');
    await page.getByRole('button', { name: 'Guardar y marcar retirada' }).click();
    await expect(page.locator('.toast')).toContainText('medición retirada');
    const esc = await app.escrituras();
    const ret = esc.find(([, ruta, v]) => ruta.startsWith('analizadores/') && v?.analisisReclamo)[2];
    expect(ret).toMatchObject({ fechaInstalacion: '2026-09-01', retirado: true, fechaRetiroReal: '2026-09-02', descargaConfirmada: true });
    const eqUpd = esc.filter(([op, ruta]) => op === 'update' && ruta.startsWith('equipos/')).at(-1)[2];
    expect(eqUpd).toMatchObject({ sede: 'Plantel Central', prestado: false });
  });

  test('estudio BT: cargabilidad, corriente nominal, desbalance, traslado de carga, repotenciación y diagnóstico (Fase 3)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const e = await import('/js/domain/estudio-bt.js');
      const n = 96;
      const lectura = (u1, u2, i1, i2, sVA) => ({ n, U: { 1: { v: Array(n).fill(u1), max: Array(n).fill(u1 + 1), min: Array(n).fill(u1 - 1) }, 2: { v: Array(n).fill(u2), max: Array(n).fill(u2 + 1), min: Array(n).fill(u2 - 1) } },
        I: { 1: { v: Array(n).fill(i1 * 0.6), max: Array(n).fill(i1) }, 2: { v: Array(n).fill(i2 * 0.6), max: Array(n).fill(i2) } }, PST: {}, S: Array(n).fill(sVA), t: [], fechas: [] });
      // Trafo de 25 kVA (120/240): demanda máx 28.19 kVA; fase 1 con 110 A (sobre la nominal), fase 2 con 84 A
      const trafo = e.analizarPunto(lectura(121, 120, 110, 84, 28190), { fases: 2, urbanidad: 'U', kva: 25, vll: 240 });
      const des = e.desbalance(trafo.I);
      const tras = e.trasladoCarga({ desde: { demanda: 28.19, kva: 25 }, hacia: { demanda: 25.74, kva: 50 }, carga: 11.48 });
      const rep = e.repotenciacion(trafo, { objetivo: 0.8, tamanos: [10, 15, 25, 37.5, 50, 75] });
      const sinTam = e.repotenciacion(trafo, { objetivo: 0.8, tamanos: [] });
      // Diagnóstico: trafo FT por alto; trafo DT y usuario FT; trafo en sobretensión y usuario en subtensión
      const p = (u, kva) => e.analizarPunto(lectura(u, u, 40, 40, 10000), { fases: 2, urbanidad: 'U', kva });
      const tFT = p(130); const tDT = p(121); const uFT = p(108); const tSobre = { ...p(130), condicion: 'sobretension' };
      return {
        carg: Math.round(trafo.cargabilidad * 10000) / 100, iNom: Math.round(trafo.iNominal * 100) / 100, sobre: trafo.fasesSobreNominal,
        des: [des.faseAlta, des.faseBaja, des.difMax, des.trasladar],
        tras: [Math.round(tras.hacia.demanda * 100) / 100, Math.round(tras.hacia.cargabilidad * 10000) / 100, Math.round(tras.desde.demanda * 100) / 100, Math.round(tras.desde.cargabilidad * 10000) / 100],
        rep: [rep.necesaria, rep.sugerido, Math.round(rep.cargaSugerido * 10000) / 100, rep.motivos.length], sinTam: [sinTam.necesaria, sinTam.sugerido, sinTam.sinTamanos],
        diag: [e.diagnosticoEstudio(tFT, tDT)?.clave, e.diagnosticoEstudio(tDT, uFT)?.clave, e.diagnosticoEstudio(tSobre, uFT)?.clave, e.diagnosticoEstudio(tDT, tDT)],
        cond: [tFT.condicion, uFT.condicion, tDT.dtft, uFT.dtft],
        avisos: e.avisosEstudio({ trafoCaso: 'CT100', trafoVerificado: 'CT200' }, [{ nombre: 'Trafo', kva: 25, kvaSistema: 37.5, analisis: trafo }]),
      };
    });
    expect(r.carg).toBe(112.76); // 28.19 kVA en 25 kVA
    expect(r.iNom).toBe(104.17); // 25 kVA / 240 V
    expect(r.sobre).toEqual(['1']); // 110 A > 104.17 A
    expect(r.des).toEqual(['1', '2', 26, 13]); // 26 A de diferencia → trasladar 13 A
    expect(r.tras).toEqual([37.22, 74.44, 16.71, 66.84]);
    expect(r.rep).toEqual([true, 37.5, 75.17, 2]); // el siguiente tamaño mayor a 25 que deja la carga bajo el 80 %: 28.19 / 37.5 = 75.17 %
    expect(r.sinTam).toEqual([true, null, true]);
    expect(r.diag).toEqual(['tap', 'red_bt', 'distribucion', null]);
    expect(r.cond).toEqual(['sobretension', 'subtension', 'DT', 'FT']);
    expect(r.avisos).toEqual([
      'Trafo: el kVA del punto (25) no coincide con el de la placa registrada (37.5).',
      'Trafo: cargabilidad mayor al 100 % sin una acción de carga propuesta (traslado o repotenciación).',
      'El transformador del caso (CT100) no es el verificado en campo (CT200).',
    ]);
  });

  test('pistas del estudio: comparan el transformador con los otros puntos (red BT, primario, sobrecarga, neutro)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const e = await import('/js/domain/estudio-bt.js');
      const { pistasEstudio } = await import('/js/domain/pistas.js');
      const N = 7 * 96;
      const t = Array.from({ length: N }, (_, i) => i * 15);
      const hora = i => Math.floor((i % 96) / 4);
      const carga = i => (hora(i) >= 18 && hora(i) < 22 ? 1 : hora(i) >= 8 ? 0.5 : 0.1);
      const arr = f => t.map((_, i) => f(i));
      // u1, u2: tensión por registro; i: corriente por fase; s: VA
      const lectura = ({ u1, u2 = u1, i = () => 10, s = () => 5000, inicio = '07/09/2026 00:00:00' }) => ({ inicio, t, n: N, fechas: [],
        U: { 1: { v: arr(u1), max: arr(u1), min: arr(u1) }, 2: { v: arr(u2), max: arr(u2), min: arr(u2) } },
        I: { 1: { v: arr(i), max: arr(i) }, 2: { v: arr(i), max: arr(i) } }, PST: {}, S: arr(s) });
      const punto = (rol, nombre, l, extra = {}) => ({ rol, nombre, pid: nombre, ...extra, analisis: e.analizarPunto(l, { fases: 2, urbanidad: 'U', kva: extra.kva }) });
      const iT = i => 10 + 90 * carga(i);
      const claves = res => res.pistas.map(x => x.clave);
      const out = {};
      // Trafo dentro, usuario fuera: la caída sigue a la corriente del trafo (0.12 Ω)
      const trafo = punto('transformador', 'DS1', lectura({ u1: () => 121, i: iT }), { kva: 50, distancia: 0 });
      const lejos = pistasEstudio([trafo, punto('usuario', '', lectura({ u1: i => 121 - 0.12 * iT(i), i: () => 3 }), { distancia: 300 })]);
      out.lejos = { claves: claves(lejos), texto: lejos.pistas[0]?.texto, revisar: lejos.pistas[0]?.revisar, titulo: lejos.pistas[0]?.titulo };
      const cerca = pistasEstudio([trafo, punto('usuario', 'NC1', lectura({ u1: i => 121 - 0.12 * iT(i) }), { distancia: 50 })]);
      out.cerca = cerca.pistas[0]?.revisar;
      // Trafo fuera y el usuario con casi la misma tensión
      const tFT = punto('transformador', 'DS2', lectura({ u1: i => 131 - carga(i), i: iT }), { kva: 50 });
      out.misma = claves(pistasEstudio([tFT, punto('usuario', 'NC2', lectura({ u1: i => 130.5 - carga(i) }))]));
      // Trafo fuera con poca carga y una tensión que no sigue a su corriente: viene del primario
      const prim = punto('transformador', 'DS3', lectura({ u1: i => 112 + 3 * Math.sin(i / 30), i: iT, s: () => 8000 }), { kva: 50 });
      out.primario = pistasEstudio([prim]).pistas.map(x => [x.clave, x.titulo]);
      // Trafo sobrecargado: su tensión baja con su corriente
      const sobre = punto('transformador', 'DS4', lectura({ u1: i => 125 - 0.15 * iT(i), i: iT, s: i => 28000 * carga(i) }), { kva: 25 });
      out.sobre = pistasEstudio([sobre]).pistas.map(x => x.clave);
      // Neutro: P3 parejo, P5 con las fases en espejo
      const espejo = (sg) => i => 120 + sg * 12 * (carga(i) - 0.4);
      const neutro = pistasEstudio([trafo, punto('muestra', 'P5', lectura({ u1: espejo(1), u2: espejo(-1) }), { distancia: 200 }), punto('muestra', 'P3', lectura({ u1: () => 120 }), { distancia: 100 })]);
      out.neutro = neutro.pistas.filter(x => x.clave === 'neutroTramo').map(x => [x.titulo, x.texto]);
      // Mediciones de semanas distintas
      out.sinComunes = pistasEstudio([trafo, punto('usuario', 'NC9', lectura({ u1: () => 110, inicio: '21/09/2026 00:00:00' }))]).avisos.map(x => [x.titulo, x.texto]);
      return out;
    });
    expect(r.lejos.claves).toEqual(['caidaRed-']);
    expect(r.lejos.titulo).toBe('La caída está en la red BT entre DS1 y el usuario');
    expect(r.lejos.texto).toBe('DS1 está dentro de tolerancia y el usuario fuera. Entre los dos hay 12.0 V de caída cuando DS1 tiene más carga y 2.3 V cuando tiene menos (la caída sigue a la corriente del transformador: correlación 1.00). Resistencia aparente del tramo: 0.120 Ω en 300 m (0.40 Ω/km), calculada con toda la corriente del transformador (el tramo lleva menos, así que la real es mayor). El usuario está a 300 m de la fuente.');
    expect(r.lejos.revisar).toMatch(/^La distancia pesa/);
    expect(r.cerca).toMatch(/^La resistencia aparente es mayor que la de un conductor #4 de aluminio/);
    expect(r.misma).toEqual(['mismaTension-NC2']);
    expect(r.primario).toEqual([['primario', 'La tensión ya llega fuera a DS3']]);
    expect(r.sobre).toEqual(['trafoSobrecarga']);
    expect(r.neutro).toEqual([['Neutro: el daño estaría entre P3 y P5', 'P3 (a 100 m) tiene las fases parejas y P5 (a 200 m) en espejo.']]);
    expect(r.sinComunes).toEqual([['NC9: no coincide en el tiempo con DS1', 'Solo 0 registros a la misma fecha y hora en los dos TXT.']]);
  });

  test('estudio de un reclamo BT: puntos con su TXT, TAP para todos, repotenciación, diagnóstico y avisos (Fase 3)', async ({ page }) => {
    const datos = { ...fixture, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20' } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: /Estudio/ }).click();
    const modal = page.locator('.est');
    await expect(modal.locator('.cft-tit')).toContainText('RE192026777');
    await expect(page.locator('#est-trafo-caso')).toHaveValue('CT20002');
    const paso = t => modal.locator('.est-pasos').getByRole('button', { name: t }).click();
    await expect(modal.locator('.est-pasos .on')).toContainText('Puntos');
    // Usuario en subtensión (108 V) y transformador de 25 kVA en sobretensión (130 V) con 28.19 kVA y 110 A en la fase 1
    await modal.getByRole('button', { name: 'Usuario' }).click();
    await modal.getByRole('button', { name: 'Transformador' }).click();
    await expect(modal.locator('.est-punto')).toHaveCount(2);
    const usuario = modal.locator('.est-punto').nth(0); const trafo = modal.locator('.est-punto').nth(1);
    await usuario.locator('input[type=file]').setInputFiles({ name: 'usuario.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 108 })) });
    await expect(usuario).toContainText('FT');
    await trafo.locator('input[type=file]').setInputFiles({ name: 'trafo.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 130, i1: 110, i2: 84, sVA: 28190 })) });
    await trafo.locator('input[id$="-kva"]').fill('25'); await trafo.locator('input[id$="-kva"]').press('Tab');
    await expect(trafo).toContainText('carga 112.76 %');
    // Comparar: los dos juntos en el mismo tiempo, los valores de cada punto y, por fase, la corriente y el desbalance
    await modal.getByRole('button', { name: 'Comparar los puntos' }).click();
    await expect(modal.locator('.est-fichas > div')).toHaveText([/FT100\.00 %Mínima 107/, /FT100\.00 %Carga 113 %/]);
    await expect(modal.locator('.est-juntos .graf-linea')).toHaveCount(2);
    await expect(modal.locator('.est-valores')).toContainText('104.17 A');
    await modal.locator('.est-fases').getByRole('button', { name: /CT20002/ }).click();
    await expect(modal.locator('.est-fases')).toContainText('La fase 1 supera la corriente nominal (104.17 A)');
    await expect(modal.locator('.est-fases')).toContainText('Sugerencia: trasladar 13.0 A de la fase 1 a la 2');
    await modal.getByRole('button', { name: 'Seguir con la solución' }).click();
    await modal.getByRole('button', { name: 'Objetivo y tamaños' }).click();
    // Repotenciar: con los tamaños estándar del equipo sugiere 37.5 kVA (75.17 %); la lista se puede cambiar en el estudio
    await expect(page.locator('#est-tamanos')).toHaveValue('15, 25, 37.5, 50, 75, 100, 167');
    await expect(modal.locator('.est-carga')).toContainText('37.5 kVA (75.17 %)');
    await page.locator('#est-tamanos').fill('10, 15, 25, 37.5, 50'); await page.locator('#est-tamanos').press('Tab');
    await expect(modal.locator('.est-carga')).toContainText('37.5 kVA (75.17 %)');
    // "Se propone repotenciar" viene marcada por la carga (> 100 %); si se desmarca, aparece el aviso de la acción de carga
    await expect(modal.locator('.est-carga .est-marca')).toContainText('Sugerido por la carga');
    await expect(modal.locator('.est-carga input[type=checkbox]')).toBeChecked();
    await expect(modal.locator('.avisos-lista')).toHaveCount(0);
    await modal.locator('.est-carga input[type=checkbox]').uncheck();
    await expect(modal.locator('.avisos-lista')).toContainText('cargabilidad mayor al 100 % sin una acción de carga');
    await modal.locator('.est-carga input[type=checkbox]').check();
    await expect(modal.locator('.avisos-lista')).toHaveCount(0);
    // TAP para todos los puntos: un punto alto y otro bajo → el TAP no resuelve
    await page.locator('#est-tap-red').selectOption('13.2kv');
    await page.locator('#est-tap-actual').selectOption('3');
    await expect(modal.locator('.est-tap')).toContainText('El TAP no resuelve: revisar distribución de carga o red');
    await expect(modal.locator('.est-taps button')).toHaveCount(5); await expect(modal.locator('.est-taps button').first().locator('i')).toHaveCount(2);
    await paso('Comparar');
    // Diagnóstico sugerido: distribución de carga
    // El sugerido queda puesto de entrada (y guardado), sin tocar "Usar el sugerido"
    await expect(page.locator('#est-diagnostico')).toHaveValue(/distribución de la carga/);
    await expect(modal.getByRole('button', { name: 'Usar el sugerido' })).toHaveCount(0);
    // Quedó guardado en el reclamo y los TXT aparte; la línea del proceso marca el estudio
    const db = await page.evaluate(() => window.__DB__);
    const est = db.reclamos['RE-92026777'].estudio;
    expect(Object.values(est.puntos).map(p => [p.rol, p.archivo]).sort()).toEqual([['transformador', 'trafo.txt'], ['usuario', 'usuario.txt']]);
    expect(est).toMatchObject({ tamanos: '10, 15, 25, 37.5, 50', repotenciar: true, tap: { red: '13.2kv', actual: '3' } });
    expect(Object.keys(db.archivosEstudio.reclamo['RE-92026777'])).toHaveLength(2);
    await page.locator('.back-btn').click();
    await expect(page.locator('.exp-medicion .cft-p[data-paso="estudio"]', { hasText: 'punto' })).toHaveCount(1);
    // Al volver a abrir, los TXT se leen de la base
    await page.getByRole('button', { name: /^Estudio.*\(2 puntos\)/ }).click();
    await expect(modal.locator('.est-pasos .on')).toContainText('Comparar'); // ya con los TXT, entra a comparar
    await paso('Puntos'); await expect(page.locator('.est-punto').nth(1)).toContainText('112.76 %');
  });

  test('estudio de un reclamo: carga solas las mediciones ya analizadas (usuario y DS) y no vuelve a poner las que se quitan', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026777'] = { codigo: 'RE192026777', ct: 'CT20002', corte: 'DS20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-01' };
    const analisis = (kva) => ({ resultado: { tension: { febNoPer: 1, estado: 'FUERA DE TOLERANCIA' } }, archivos: { tension: 'x.txt' }, params: { fases: 2, nominal: 120, red: 'urbano_bt', vll: 240, ...(kva ? { kva } : {}) } });
    datos.analizadores.u7 = { serie: 'SN-701', caso: 'RE192026777', lugar: 'x', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', retirado: true, fechaRetiroReal: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', analisisReclamo: analisis() };
    datos.analizadores.d7 = { serie: 'SN-702', caso: 'DS20002', lugar: 'DS', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', retirado: true, fechaRetiroReal: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', reclamo: { id: 'RE-92026777', n: 1, punto: 'DS' }, analisisReclamo: analisis('25') };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // Los TXT de las dos mediciones, ya guardados por su análisis
    await page.evaluate(async ([tu, td]) => {
      const { comprimir } = await import('/js/actions/analisis-reclamo.js');
      window.__DB__.archivosReclamo = { u7: { tension: { gz: await comprimir(tu) } }, d7: { tension: { gz: await comprimir(td) } } };
    }, [txtBT({ u: () => 108 }), txtBT({ u: () => 121, sVA: 20000 })]);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: /^Estudio: comparar puntos y proponer solución/ }).click();
    const modal = page.locator('.est');
    await modal.locator('.est-pasos').getByRole('button', { name: 'Puntos' }).click();
    await expect(modal.locator('.est-punto')).toHaveCount(2);
    const usuario = modal.locator('.est-punto').nth(0); const trafo = modal.locator('.est-punto').nth(1);
    await usuario.locator('.exp-punto-main').click(); await trafo.locator('.exp-punto-main').click(); // con su TXT salen cerrados
    await expect(usuario.locator('select').first()).toHaveValue('usuario');
    await expect(usuario).toContainText('FT');
    await expect(trafo.locator('select').first()).toHaveValue('transformador');
    await expect(trafo.locator('.est-nombre')).toHaveValue('DS20002');
    await expect(trafo.locator('input[id$="-kva"]')).toHaveValue('25');
    await expect(trafo).toContainText('Medición del reclamo');
    // Quitar el DS: al volver a abrir no se agrega solo
    page.once('dialog', d => d.accept());
    await trafo.getByRole('button', { name: 'Quitar punto' }).click();
    await expect(modal.locator('.est-punto')).toHaveCount(1);
    expect(await app.escrituras()).toContainEqual(['update', 'reclamos/RE-92026777/estudio/quitados', { d7: true }]);
    await app.ejecutar(() => cerrarEstudio());
    await page.getByRole('button', { name: /^Estudio: comparar puntos y proponer solución \(1 punto\)/ }).click();
    await page.locator('.est-pasos').getByRole('button', { name: 'Puntos' }).click(); await expect(page.locator('.est .est-punto')).toHaveCount(1);
  });

  test('medición hecha fuera de la app: usuario y DS con su TXT, sin equipo del inventario, y su análisis', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026888'] = { codigo: 'RE192026888', ct: 'CT30003', corte: 'DS30003', nc: '900300', nombre: 'USUARIO MEDIDO FUERA', direccion: 'CALLE INVENTADA 9', area: 'CPT BT', recibido: '2026-08-25' };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026888' }).click();
    await page.getByRole('button', { name: 'Agregar medición hecha fuera de la app' }).click();
    const modal = page.locator('.med-fuera');
    await expect(page.locator('#mf-punto')).toHaveValue('usuario');
    await expect(page.locator('#mf-n')).toHaveValue('1');
    // Sin TXT no deja guardar
    await modal.getByRole('button', { name: 'Agregar y analizar' }).click();
    await expect(page.locator('#toast')).toContainText('Sube el TXT de la medición');
    await page.locator('#mf-serie').fill('sn-900');
    await page.locator('#mf-archivos').setInputFiles({ name: 'RE192026888.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 108 })) });
    await expect(page.locator('#mf-inicio')).toHaveValue('2026-09-01'); // fechas del primer y último registro
    await expect(page.locator('#mf-fin')).toHaveValue('2026-09-01');
    await modal.getByRole('button', { name: 'Agregar y analizar' }).click();
    const alta = (await app.escrituras()).find(([op, ruta, v]) => op === 'push' && ruta === 'analizadores' && v?.fueraDeApp);
    expect(alta[2]).toMatchObject({ caso: 'RE192026888', serie: 'SN-900', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-01', retirado: true, fechaRetiroReal: '2026-09-01', areaInstalacion: 'CPT BT', fueraDeApp: true });
    expect(alta[2].equipoId).toBeUndefined(); // no usa ni mueve un equipo del inventario
    // Se abre el análisis con el TXT ya cargado
    await expect.poll(() => page.evaluate(async () => { const { state } = await import('/js/state.js'); return state.analisisReclamo?.tension?.nombre || null; })).toBe('RE192026888');
    await app.ejecutar(() => cerrarAnalisisReclamo());
    // El DS, como punto medido fuera de la app (en BT se propone el DS si la medición todavía no lo tiene)
    await page.getByRole('button', { name: 'Punto medido fuera de la app' }).first().click();
    await expect(page.locator('#mf-punto')).toHaveValue('ds');
    await page.locator('#mf-archivos').setInputFiles({ name: 'ds.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 121 })) });
    await expect(modal).toContainText('ds.txt');
    await page.locator('.med-fuera').getByRole('button', { name: 'Agregar y analizar' }).click();
    const ds = (await app.escrituras()).filter(([op, ruta, v]) => op === 'push' && ruta === 'analizadores' && v?.fueraDeApp)[1][2];
    expect(ds).toMatchObject({ caso: 'DS30003', serie: 'SIN SERIE', reclamo: { id: 'RE-92026888', n: 1, punto: 'DS' }, fueraDeApp: true });
    await expect.poll(() => page.evaluate(async () => { const { state } = await import('/js/state.js'); return state.analisisReclamo?.tension?.nombre || null; })).toBe('ds');
    await app.ejecutar(() => cerrarAnalisisReclamo());
    await expect(page.locator('.exp-medicion').first()).toContainText('Equipo SN-900');
    await expect(page.locator('.exp-punto', { hasText: 'DS' })).toHaveCount(1);
  });

  test('estudio por pasos: tocar "Seguir" recién escrito un campo guarda y avanza; los puntos en un mismo tiempo', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026777'] = { codigo: 'RE192026777', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20', estudio: { puntos: { a: { rol: 'usuario', nombre: 'NC900200', orden: 1 } } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await app.ejecutar(() => { switchTab('reclamos'); setAreaFiltro('todas'); abrirExpediente('RE-92026777'); estudioReclamo('RE-92026777'); });
    const est = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__DB__.reclamos['RE-92026777'].estudio)));
    // El dedo tarda en levantarse: la pantalla no se redibuja hasta soltar y el toque no se pierde
    const tocarBoton = async loc => { let b; await expect(async () => { await loc.scrollIntoViewIfNeeded({ timeout: 800 }); b = await loc.boundingBox(); await page.waitForTimeout(120); expect(b).toBeTruthy(); expect(await loc.boundingBox()).toEqual(b); }).toPass(); /* se apunta cuando la pantalla ya está quieta, como una persona */ await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up(); };
    await page.locator('#est-trafo-verificado').click(); await page.keyboard.type('DS1');
    await tocarBoton(page.getByRole('button', { name: 'Comparar los puntos' }));
    await expect(page.locator('.est-pasos .on')).toContainText('Comparar'); expect((await est()).trafoVerificado).toBe('DS1');
    await tocarBoton(page.getByRole('button', { name: 'Seguir con la solución' }));
    await page.locator('#memo-extras').click(); await page.keyboard.type('Poda');
    await tocarBoton(page.getByRole('button', { name: 'Seguir con las fotos' }));
    await expect(page.locator('.est-pasos .on')).toContainText('Fotos'); expect((await est()).memo.extras).toBe('Poda');
    await page.locator('.back-btn').click(); await expect(page.locator('.exp-medicion').first()).toBeVisible();
    // Mediciones que no empiezan a la misma hora ni con el mismo intervalo: cada una en su momento y sin inválidos
    const r = await page.evaluate(async () => {
      const { perfilesJuntos } = await import('/js/domain/estudio-bt.js');
      const p = (ini, paso, v, v2 = v) => ({ analisis: { fases: ['1', '2'], lectura: { n: v.length, t: v.map((_, i) => i * paso), fechas: [ini], U: { 1: { v }, 2: { v: v2 } } } } });
      const a = perfilesJuntos([p('08/09/2026 10:00:00', 10, [120, 118, 116, 114], [122, 120, 0, 116]), p('08/09/2026 10:10:00', 20, [110, 112])]);
      return { t: a.t, inicio: a.inicio, v: a.series.map(s => s.v), juntos: a.mismoTiempo, aparte: perfilesJuntos([p('01/09/2026 10:00:00', 10, [120, 118]), p('08/09/2026 10:00:00', 10, [120, 118])]).mismoTiempo, nada: perfilesJuntos([]) };
    });
    expect(r).toEqual({ t: [0, 10, 20, 30], inicio: '08/09/2026 10:00:00', v: [[121, 119, 116, 115], [110, 110, 112, 112]], juntos: true, aparte: false, nada: null });
  });

  test('estudio: perfiles del usuario y del transformador con el mismo cambio de TAP, a la vez', async ({ page }) => {
    const datos = { ...fixture, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20' } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: /Estudio/ }).click();
    const modal = page.locator('.est');
    await modal.getByRole('button', { name: 'Usuario' }).click();
    await modal.getByRole('button', { name: 'Transformador' }).click();
    const usuario = modal.locator('.est-punto').nth(0); const trafo = modal.locator('.est-punto').nth(1);
    // Cada paso espera a que la pantalla se vuelva a dibujar (en una máquina lenta el siguiente control podía ser el viejo)
    await usuario.locator('input[type=file]').setInputFiles({ name: 'usuario.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 108 })) });
    await expect(usuario).toContainText('144 registros');
    await usuario.locator('.est-nombre').fill('NC900200'); await usuario.locator('.est-nombre').press('Tab');
    await expect(usuario.locator('.est-nombre')).toHaveValue('NC900200');
    await trafo.locator('input[type=file]').setInputFiles({ name: 'trafo.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 121 })) });
    await expect(trafo).toContainText('144 registros');
    await trafo.locator('.est-nombre').fill('CT20002'); await trafo.locator('.est-nombre').press('Tab');
    await expect(trafo.locator('.est-nombre')).toHaveValue('CT20002');
    await modal.locator('.est-pasos').getByRole('button', { name: 'Solución' }).click();
    await page.locator('#est-tap-red').selectOption('13.2kv');
    await expect(modal.locator('.est-placas input').first()).toHaveValue('8001');
    await page.locator('#est-tap-actual').selectOption('3');
    // Por defecto, la recomendada (TAP 5: +5.25 %): el usuario sube a 113.7 V y el trafo a 127.4 V, los dos dentro
    const sim = modal.locator('.est-sim'); const tap = n => modal.locator(`.est-taps [data-tap="${n}"]`); const filas = sim.locator('.est-sim-t tbody tr');
    await expect(tap(5)).toHaveAttribute('aria-pressed', 'true'); await expect(modal.locator('.est-tap .cft-av.verde')).toContainText('Recomendado, TAP 5');
    await expect(filas).toHaveText(['NC900200FT 100.00 %DT 0.00 %', 'CT20002DT 0.00 %DT 0.00 %']);
    // Los dos juntos: hoy en gris y la simulada con el color de cada punto
    await expect(sim.locator('.est-juntos .graf-linea')).toHaveCount(4); await expect(sim.locator('.est-juntos .graf-linea[stroke="#b6c0cd"]')).toHaveCount(2);
    // Cada punto por fase: hoy en gris de fondo y la simulada con los colores de fase, sin punteadas (opción elegida por el equipo)
    await modal.getByRole('button', { name: 'Cada punto por fase' }).click();
    await expect(modal.locator('.est-sim-punto')).toHaveCount(2); await expect(modal.locator('.est-sim-punto').first()).toContainText('NC900200');
    await expect(modal.locator('.est-sim-punto').first().locator('.graf-linea[stroke="#9aa5b4"], .graf-linea[stroke="#c3cbd6"]')).toHaveCount(2);
    // Con un paso menos (TAP 4) el trafo queda bien pero el usuario no
    await tap(4).click();
    await expect(filas.first()).toHaveText('NC900200FT 100.00 %FT 100.00 %');
    await expect(sim.locator('.cft-av')).toHaveText('Con TAP 4 queda fuera: NC900200.');
    expect((await app.escrituras()).some(([op, ruta, v]) => op === 'update' && /ft\/estudio|estudio/.test(ruta) && v?.tap?.simular === '4')).toBe(true);
    await tap(3).click();
    await expect(sim).toContainText('Es la posición actual');
  });

  test('fotografías del memo: los anexos (ubicación, referencia, plano IGEA) van con el diseño de las fotos, primero y sin número', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const f = await import('/js/domain/fotos-memo.js');
      const m = await import('/js/domain/memo-bt.js');
      const fotos = { secciones: { s1: { titulo: 'Transformador', orden: 1 }, ax: { titulo: 'Referencia eléctrica', anexo: 'referencia', forma: 'una', orden: 9 } },
        items: { a: { seccion: 's1', orden: 1 }, b: { seccion: 's1', orden: 2 }, c: { seccion: 'ax', orden: 1, pie: 'Placa del poste' } } };
      const B = m.anexosMemo({ tipo: 'reclamo', est: { fotos }, puntos: [], caso: { nc: '1' } });
      const tras = B.slice(B.findIndex(b => b.t === 'h' && b.texto === 'ANEXOS'));
      return {
        orden: f.seccionesFotos(fotos).map(x => x.sid),
        numeros: f.numerarFotos(f.seccionesFotos(fotos)).flatMap(x => x.fotos.map(y => y.numero)),
        resumen: tras.map(b => (b.t === 'fotos' ? `fotos:${b.secciones.map(x => x.titulo).join('+')}` : `${b.t}:${b.texto}`)),
      };
    });
    expect(r.orden).toEqual(['ax', 's1']);
    expect(r.numeros).toEqual([null, 1, 2]);
    expect(r.resumen).toEqual(['h:ANEXOS', 'h:Ubicación aproximada', 'grafica:Ubicación aproximada', 'fotos:Referencia eléctrica', 'h:Plano de ubicación IGEA', 'grafica:Plano de ubicación IGEA', 'h:Fotografías', 'fotos:Transformador']);
  });

  test('fotografías del memo: cada sección elige su forma (la que sobra queda a la izquierda)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const f = await import('/js/domain/fotos-memo.js');
      const items = Object.fromEntries([1, 2, 3, 4, 5].map(i => [`f${i}`, { seccion: 's1', orden: i }]));
      const forma = x => f.bloqueFotos({ secciones: { s1: { titulo: 'T', orden: 1, ...(x ? { forma: x } : {}) } }, items }).secciones[0];
      const filas = s => s.filas.map(fl => fl.map(x => x.numero));
      return { nombres: Object.values(f.FORMAS_FOTOS).map(x => x.nombre), defecto: forma(null), una: filas(forma('una')), dos: filas(forma('dos')), cuatro: filas(forma('cuatro')), tres: filas(forma('tres')), rara: forma('otra').forma };
    });
    expect(r.nombres).toEqual(['1 grande + 2 chicas', 'Una sola', 'Dos a la mitad', 'Cuatro chicas', 'Tres en fila']);
    expect(r.defecto.forma).toBe('grande2'); expect(r.defecto.fichas).toHaveLength(2); expect(r.defecto.filas).toEqual([]);
    expect(r.una).toEqual([[1], [2], [3], [4], [5]]);
    expect(r.dos).toEqual([[1, 2], [3, 4], [5]]); expect(r.cuatro).toEqual([[1, 2], [3, 4], [5]]);
    expect(r.tres).toEqual([[1, 2, 3], [4, 5]]);
    expect(r.rara).toBe('grande2');
  });

  test('fotografías del memo (ficha por punto): secciones, fotos con pie, números sobre la foto, leyenda y Word', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = { ...fixture, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20' } } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: /^Estudio/ }).click();
    await page.locator('.est-pasos').getByRole('button', { name: 'Fotos' }).click();
    const bloque = page.locator('.est-cuerpo');
    await expect(bloque).toContainText('Sin fotos, el memo deja el recuadro para pegarlas');
    await bloque.getByRole('button', { name: 'Sección', exact: true }).click();
    const sec = bloque.locator('.fs-sec').first();
    // Cada campo se guarda antes de escribir el siguiente (la pantalla se vuelve a dibujar al guardar)
    // Escribir y confirmar en la base; si un redibujado reemplazó el campo justo al escribir, se vuelve a escribir
    const escribir = (loc, valor, ruta) => expect(async () => {
      await loc().fill(valor); await loc().press('Tab');
      await expect.poll(() => page.evaluate(r => r.split('/').reduce((o, k) => o?.[k], window.__DB__), ruta), { timeout: 1500 }).toBe(valor);
    }).toPass({ timeout: 10000 });
    const secId = await sec.getAttribute('data-sid');
    await sec.locator('.fs-titulo').fill('Transformador CT20002'); await sec.locator('.fs-titulo').press('Tab');
    await expect.poll(() => page.evaluate(id => window.__DB__.reclamos['RE-92026777'].estudio.fotos.secciones[id].titulo, secId)).toBe('Transformador CT20002');
    await escribir(() => sec.locator('.fs-dato'), 'P1 · 25 kVA', `reclamos/RE-92026777/estudio/fotos/secciones/${secId}/dato`);
    await escribir(() => sec.locator('.fs-resumen'), 'Bajadas en buen estado.', `reclamos/RE-92026777/estudio/fotos/secciones/${secId}/resumen`);
    // Forma de la sección: se guarda al tocarla
    await sec.locator('.fs-forma[data-forma="tres"]').click();
    await expect.poll(() => page.evaluate(id => window.__DB__.reclamos['RE-92026777'].estudio.fotos.secciones[id].forma, secId)).toBe('tres');
    await expect(bloque.locator('.fs-sec').first().locator('.fs-forma.on')).toHaveText('Tres en fila');
    await expect(bloque.locator('.fs-sec').first().locator('.fs-fotos.fs-forma-tres')).toHaveCount(1);
    await bloque.locator('.fs-sec').first().locator('.fs-forma[data-forma="grande2"]').click();
    await expect.poll(() => page.evaluate(id => window.__DB__.reclamos['RE-92026777'].estudio.fotos.secciones[id].forma, secId)).toBe('grande2');
    // Tres fotos inventadas (imágenes de colores hechas en el navegador)
    const png = await page.evaluate(() => ['#4a90d9', '#7cb342', '#d97706'].map(c => { const k = document.createElement('canvas'); k.width = 160; k.height = 120; const g = k.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 160, 120); return k.toDataURL('image/png').split(',')[1]; }));
    await sec.locator('input[type=file]').setInputFiles(png.map((b, i) => ({ name: `foto${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })));
    await expect(sec.locator('.fs-foto')).toHaveCount(3);
    await expect(sec.locator('.fs-foto.grande')).toHaveCount(1); // la primera de cada ficha es la grande
    await expect(sec.locator('.fs-foto img')).toHaveCount(3);
    const esc = await app.escrituras();
    const blobs = esc.filter(([op, ruta]) => op === 'set' && /^fotosEstudio\/reclamo\/RE-92026777\/k\d+$/.test(ruta));
    expect(blobs).toHaveLength(3);
    expect(blobs[0][2].src).toMatch(/^data:image\/jpeg;base64,/); // comprimida a JPEG
    // Pie y un número sobre la primera foto (tocar "Marcar" y luego la foto)
    const f1 = sec.locator('.fs-foto').first();
    await f1.locator('.fs-pie input').fill('Vista general.'); await f1.locator('.fs-pie input').press('Tab');
    await expect(f1.locator('.fs-pie input')).toHaveValue('Vista general.');
    await f1.getByRole('button', { name: 'Marcar' }).click();
    await expect.poll(() => f1.locator('.fs-img img').evaluate(i => i.complete && i.naturalWidth)).toBeGreaterThan(0);
    await f1.locator('.fs-img').scrollIntoViewIfNeeded();
    const caja = await f1.locator('.fs-img').boundingBox();
    await page.mouse.click(caja.x + caja.width * 0.5, caja.y + caja.height * 0.25);
    await expect(f1.locator('.fs-marca')).toHaveText('1');
    await f1.getByRole('button', { name: 'Listo' }).click();
    await escribir(() => sec.locator('.fs-leyenda input'), 'Transformador CT20002, 25 kVA', `reclamos/RE-92026777/estudio/fotos/secciones/${secId}/leyenda/1`);
    const marca = (await app.escrituras()).find(([op, ruta]) => op === 'push' && /\/fotos\/items\/k\d+\/marcas$/.test(ruta))[2];
    expect(marca).toMatchObject({ n: 1, x: 0.5 });
    // Word: la sección con su dato, la ficha (foto grande y dos chicas), los pies y la leyenda
    await page.getByRole('button', { name: 'Seguir con el memo' }).click();
    const descarga = page.waitForEvent('download');
    await page.locator('.est-memo').getByRole('button', { name: 'Descargar memo (Word)' }).click();
    const archivo = await descarga;
    const zip = XLSX.CFB.read(require('fs').readFileSync(await archivo.path()), { type: 'buffer' });
    const doc = XLSX.CFB.find(zip, '/word/document.xml').content.toString();
    const texto = doc.replace(/<[^>]+>/g, '');
    expect(texto).toMatch(/FotografíasTransformador CT20002P1 · 25 kVABajadas en buen estado\./);
    expect(texto).toMatch(/Foto 1\. Vista general\.Foto 2\. Foto 3\. *1  *Transformador CT20002, 25 kVA/);
    expect(texto).not.toContain('[insertar foto: Fotografías de la inspección]');
    expect(zip.FullPaths.filter(r => /\/word\/media\/imagen\d+\.jpeg$/.test(r))).toHaveLength(3);
  });

  test('memo CPT I: borrador desde el estudio, revisión de coherencia, correlativo del año y Word (Fase 5)', async ({ page }) => {
    const XLSX = require('xlsx');
    const datos = { ...fixture, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', medidor: '555111', direccion: 'CALLE DE PRUEBA 1', area: 'CPT BT', recibido: '2026-09-20' } } };
    datos.config = { ...(datos.config || {}), memoBT: { ultimos: { 2026: 76, 2027: 3 }, firmantes: { 0: { nombre: 'Firmante Uno' } } },
      cartas: { logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: /Estudio/ }).click();
    const modal = page.locator('.est');
    await modal.getByRole('button', { name: 'Usuario' }).click();
    await modal.getByRole('button', { name: 'Transformador' }).click();
    const usuario = modal.locator('.est-punto').nth(0); const trafo = modal.locator('.est-punto').nth(1);
    await usuario.locator('input[type=file]').setInputFiles({ name: 'usuario.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 108 })) });
    await trafo.locator('input[type=file]').setInputFiles({ name: 'trafo.txt', mimeType: 'text/plain', buffer: Buffer.from(txtBT({ u: () => 130, i1: 110, i2: 84, sVA: 28190 })) });
    await trafo.locator('input[id$="-kva"]').fill('25'); await trafo.locator('input[id$="-kva"]').press('Tab');
    await expect(trafo).toContainText('112.76 %');
    const paso = t => modal.locator('.est-pasos').getByRole('button', { name: t }).click(); await paso('Memo');
    const memo = modal.locator('.est-memo');
    // Reclamo con el usuario FT: asunto "estudio por variaciones"; apertura con el NC, el medidor y el trafo
    await expect(page.locator('#memo-asunto')).toHaveValue('estudio');
    await expect(page.locator('#memo-apertura')).toHaveValue(/^En atención a requerimiento por estudio de variaciones de voltaje, el usuario resultó fuera de tolerancia/);
    await expect(page.locator('#memo-apertura')).toHaveValue(/número de contrato NC900200 y medidor 555111; ubicados en CALLE DE PRUEBA 1\. .*con código CT20002, alimentado por \[completar\], en la REGION \[completar\]\./);
    await expect(page.locator('#memo-resumen')).toHaveValue(/unidad de 25 KVA con TAP \[completar\]\. En el transformador se registra una demanda promedio de .* KVA y una demanda máxima de 28\.19 KVA\. Este se encuentra operando a 112\.76% de su capacidad nominal\. El transformador presenta transgresiones por alto voltaje\./);
    await expect(page.locator('#memo-resumen')).toHaveValue(/En el usuario se registró un FEBNOPER de 100\.00% por bajo voltaje/);
    // Lo que detecta el estudio entra solo: sin la posición del TAP y con el trafo en sobretensión, validar y bajar 1 o 2 TAP;
    // balanceo; y la repotenciación por la carga > 100 % con el tamaño estándar que deja la carga bajo el 80 %
    await paso('Solución'); const recs = modal.locator('.memo-rec-tx');
    await expect(recs.nth(0)).toHaveText('Validar posición de TAP en el CT20002');
    await expect(recs.nth(1)).toHaveText('Regular TAP en el CT20002, disminuir 1 o 2 TAP según la posición actual. Considerando una banda de regulación de ±7% la tensión nominal');
    await expect(recs.nth(2)).toHaveText(/Realizar balanceo de carga en la red alimentada por el CT20002, trasladar 13 A de la fase A a la fase B/);
    await expect(recs.nth(3)).toHaveText('Se recomienda repotenciar la unidad CT20002 a capacidad de 37.5 KVA');
    await modal.getByRole('button', { name: 'Objetivo y tamaños' }).click();
    await page.locator('#est-tamanos').fill('10, 15, 25, 37.5, 50'); await page.locator('#est-tamanos').press('Tab');
    await expect(recs.nth(3)).toHaveText('Se recomienda repotenciar la unidad CT20002 a capacidad de 37.5 KVA');
    // Quitar una recomendación (el balanceo) y escribir otra; datos del encabezado
    await modal.locator('.memo-rec input[type=checkbox]').nth(2).uncheck();
    await page.locator('#memo-extras').fill('Poda en tramo de P1 a P2'); await page.locator('#memo-extras').press('Tab');
    // El texto de una recomendación se edita ahí mismo
    await modal.locator('.memo-rec').nth(3).getByRole('button', { name: 'Editar recomendación' }).click();
    await expect(page.locator('#rec-repotenciar')).toHaveValue('Se recomienda repotenciar la unidad CT20002 a capacidad de 37.5 KVA');
    await modal.getByRole('button', { name: 'Terminar de editar' }).click(); await expect(modal.locator('.eqf-t .pil')).toHaveText('4 elegidas');
    await paso('Memo'); await expect(memo.locator('.cft-av.rojo', { hasText: 'cargabilidad' })).toHaveCount(0);
    await page.locator('#memo-region').fill('4'); await page.locator('#memo-region').press('Tab');
    await page.locator('#memo-alimentador').fill('AL123-13.2KV'); await page.locator('#memo-alimentador').press('Tab');
    await expect(page.locator('#memo-apertura')).toHaveValue(/alimentado por AL123-13\.2KV, en la REGION 4\./);
    // Correlativo: el siguiente del año de la fecha del memo
    const anio = await page.evaluate(async () => (await import('/js/domain/trabajo.js')).hoyLocal().slice(0, 4));
    const esperado = anio === '2026' ? 77 : anio === '2027' ? 4 : 1;
    await expect(page.locator('#memo-numero')).toHaveValue(String(esperado));
    const codigo = `CPT I-${String(esperado).padStart(3, '0')}-${anio}`;
    const descarga = page.waitForEvent('download');
    await memo.getByRole('button', { name: 'Descargar memo (Word)' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toBe(`MEMO_${codigo.replace(' ', '_')}_RE192026777.docx`);
    await expect(page.locator('#memo-codigo')).toHaveValue(codigo);
    const db = await page.evaluate(() => window.__DB__);
    expect(db.config.memoBT.ultimos[anio]).toBe(esperado);
    expect(db.reclamos['RE-92026777'].estudio.memo).toMatchObject({ codigo, region: '4', extras: 'Poda en tramo de P1 a P2' });
    // El Word: asunto, código, recomendaciones elegidas, notificar al final y los firmantes
    const zip = XLSX.CFB.read(require('fs').readFileSync(await archivo.path()), { type: 'buffer' });
    const doc = XLSX.CFB.find(zip, '/word/document.xml').content.toString();
    const texto = doc.replace(/<[^>]+>/g, '');
    expect(texto).toContain('MEMORANDO');
    expect(texto).toContain('ESTUDIO POR VARIACIONES DE VOLTAJE');
    expect(texto).toContain(codigo);
    expect(texto).not.toContain('trasladar 13 A');
    expect(texto).toMatch(/repotenciar la unidad CT20002 a capacidad de 37\.5 KVA.*Poda en tramo de P1 a P2.*Notificar al finalizar los trabajos/);
    expect(texto).toContain('Firmante Uno');
    expect(texto).toContain('Ejecutado por:');
    expect(texto).toContain('ANEXOS');
    // Diseño A2 (elegido por el equipo): Century Gothic azul marino, logo en la primera página y en el encabezado de las demás,
    // datos en tabla, recuadro Resumen con el estado de cada punto, adjuntos y tabla del TAP, fecha límite resaltada
    expect(XLSX.CFB.find(zip, '/word/styles.xml').content.toString()).toContain('w:ascii="Century Gothic"'); // pedida por el equipo al verlo en Word
    expect(XLSX.CFB.find(zip, '/word/styles.xml').content.toString()).toContain('<w:color w:val="000000"/>'); // texto en negro (pedido del equipo)
    // Las cuatro firmas nunca se parten: la primera fila queda pegada a la segunda y "Atentamente" a las firmas
    expect(doc).toMatch(/<w:keepNext\/><w:spacing w:before="0" w:after="0"\/><\/w:pPr><w:r><w:rPr>(?:(?!<\/w:p>).)*Atentamente,/);
    expect((doc.match(/<w:keepNext\/><w:pBdr><w:top w:val="single" w:sz="6"/g) || []).length).toBe(2);
    // Word no marca la ortografía de las etiquetas técnicas (FebNoPer, Va-n, Ia…)
    expect(doc).toMatch(/<w:noProof\/>(?:(?!<\/w:r>).)*Va-n/);
    expect(texto).toMatch(/DEUNIDAD DE CALIDAD INNOVAFECHA.*PARAUNIDAD DE CALIDAD DELSURCASORE192026777ASUNTOESTUDIO POR VARIACIONES DE VOLTAJE/);
    expect(texto).toMatch(/Resumen.*Usuario: fuera de tolerancia · FebNoPer 100\.00%.*CT20002: fuera de tolerancia · 112\.8% de carga/);
    expect(texto).toMatch(/Se adjuntan a este memorando:1\. +Perfil de voltaje del cliente/);
    expect(texto).toContain('Antes del cambio de TAPDespués del cambio de TAP');
    expect(doc).toContain('w:fill="FFF8E1"'); // fecha límite resaltada
    expect(doc).toContain('<w:titlePg/>');
    const encabezado = XLSX.CFB.find(zip, '/word/header1.xml').content.toString();
    expect(encabezado.replace(/<[^>]+>/g, '').trim()).toBe(`${codigo} · RE192026777`);
    expect(encabezado).toContain('r:embed="rIdLogo"');
    expect(zip.FullPaths.some(r => r.endsWith('/word/media/logo_encabezado.png'))).toBe(true);
    expect(zip.FullPaths.some(r => r.endsWith('/word/media/imagen1.png'))).toBe(true); // el logo de la primera página
    // Anexos con las gráficas de Word y las tablas de los memos del equipo (pedido del equipo)
    const graficas = zip.FullPaths.filter(r => /\/word\/charts\/chart\d+\.xml$/.test(r)).map(r => XLSX.CFB.find(zip, r).content.toString().replace(/<[^>]+>/g, ' '));
    expect(graficas.length).toBe(8); // usuario: tensión, corriente, flicker y demanda (su TXT trae STOTAL); trafo: tensión, corriente, flicker y cargabilidad
    expect(graficas.some(g => g.includes('PERFIL DE TENSIÓN PROMEDIO - NC900200') && g.includes('SOBRE+7%') && g.includes('SUB-7%'))).toBe(true);
    expect(graficas.some(g => g.includes('PERFIL DE CORRIENTES PROMEDIO - CT20002 (25 KVA)') && g.includes('I Max Trafo (104.17 A)'))).toBe(true);
    expect(graficas.some(g => g.includes('PERFIL DE DISTORSIÓN POR EFECTO PARPADEO - NC900200') && g.includes('Límite PST = 1'))).toBe(true);
    expect(graficas.some(g => g.includes('PERFIL DE CARGABILIDAD - CT20002 (25 KVA)') && g.includes('Capacidad (25 KVA)') && g.includes('85% Capacidad (21.25 KVA)'))).toBe(true);
    expect(texto).toContain('Al calcular el percentil 95 se obtiene un valor de 0.50 p.u. en la fase A y un valor de 0.50 p.u. en la fase B. Según normativa de calidad del producto técnico, acuerdo 38-E-2015 anexo D, el valor PST no debe superar la unidad. El usuario se encuentra dentro de tolerancia.');
    expect(texto).toMatch(/ParámetrosI1 \[A\]I2 \[A\]Máx110\.00084\.000Prom66\.00050\.400/);
    expect(texto).toMatch(/ParámetrosU1 \[PST\]U2 \[PST\]Percentil 95%0\.50000\.5000/);
    expect(texto).toMatch(/ParámetrosSTOTAL \[KVA\]% CapacidadMáx28\.190112\.8%Prom28\.190112\.8%/);
    expect(texto).toContain('El transformador se encuentra operando a 112.8% de su capacidad nominal.');
    expect(texto).not.toContain('[insertar gráfica: Perfil de tensión promedio');
    // Con el código ya puesto, sin señal también baja (antes se quedaba esperando la conexión)
    await page.evaluate(() => window.__CONECTAR__(false)); const otra = page.waitForEvent('download');
    await memo.getByRole('button', { name: 'Descargar memo (Word)' }).click(); expect((await otra).suggestedFilename()).toBe(archivo.suggestedFilename());
    await page.evaluate(() => window.__CONECTAR__(true));
    // La línea del proceso marca el memo
    await page.locator('.back-btn').click();
    await expect(page.locator('.exp-medicion .cft-p.ok[data-paso="memo"]')).toHaveCount(1);
  });

  test('código del memo: no se repite aunque dos lo pidan a la vez, se escriba a mano o cambie el año', async ({ page }) => {
    const datos = { ...fixture, config: { ...(fixture.config || {}), memoBT: { ultimos: { 2026: 76 } } }, reclamos: { ...fixture.reclamos,
      'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20' },
      'RE-92026778': { codigo: 'RE192026778', ct: 'CT20003', nc: '900201', nombre: 'OTRO USUARIO', area: 'CPT BT', recibido: '2026-09-20', estudio: { memo: { codigo: 'CPT I-077-2026', fecha: '2026-09-21' } } } } };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos }); await cerrarAlerta(page);
    const r = await page.evaluate(async () => {
      const { casosConCodigo, codigoParejo, codigoPropuesto, tomarCodigo } = await import('/js/actions/codigos-cpt.js'); const base = () => window.__DB__.config.memoBT.ultimos; const mio = 'reclamos/RE-92026777/estudio'; const x = {};
      const preguntas = []; const contestar = si => { window.confirm = t => { preguntas.push(t); return si; }; };
      x.propuesto = codigoPropuesto({ fecha: '2026-09-23' }).codigo; // el 077 lo escribieron a mano en otro caso: se salta
      x.dos = await Promise.all([tomarCodigo({ fecha: '2026-09-23' }, mio), tomarCodigo({ fecha: '2026-09-23' }, 'reclamos/otro/estudio'), tomarCodigo({ fecha: '2026-09-23' }, mio)]); x.trasDos = base()[2026]; // el tercero es un doble toque del primero
      base()[2026] = 90; x.otraPersona = await tomarCodigo({ fecha: '2026-09-23' }, mio); // alguien avanzó y a esta pantalla no le ha llegado
      contestar(false); x.cancela = await tomarCodigo({ fecha: '2026-09-23', numero: '77' }, mio); contestar(true); x.mismoMemo = await tomarCodigo({ fecha: '2026-09-23', numero: 'CPT I-077-2026' }, mio); x.preguntas = preguntas;
      x.trasEscribir = base()[2026]; x.otros = casosConCodigo('CPT I-077-2026', mio); x.propio = casosConCodigo('CPT I-077-2026', 'reclamos/RE-92026778/estudio');
      x.escrito = [await tomarCodigo({ fecha: '2026-09-23', numero: '95' }, mio), base()[2026]];
      x.anioNuevo = [await tomarCodigo({ fecha: '2027-01-04' }, mio), await tomarCodigo({ fecha: '2026-12-30' }, mio), await tomarCodigo({ fecha: '2027-01-04' }, mio)];
      window.__CONECTAR__(false); await new Promise(ok => setTimeout(ok, 20)); x.sinSenal = await tomarCodigo({ fecha: '2027-01-05' }, mio); x.final = { ...base() }; window.__CONECTAR__(true); x.parejo = ['cpti-47-2026', 'CPT_I-0100-2026', ' CPT I - 9 - 2027 ', 'pendiente', undefined].map(codigoParejo); return x;
    });
    expect(r.parejo).toEqual(['CPT I-047-2026', 'CPT I-100-2026', 'CPT I-009-2027', 'pendiente', '']);
    expect(r.propuesto).toBe('CPT I-078-2026'); expect(r.dos).toEqual(['CPT I-078-2026', 'CPT I-079-2026', null]); expect(r.trasDos).toBe(79); expect(r.otraPersona).toBe('CPT I-091-2026');
    expect(r.cancela).toBeNull(); expect(r.mismoMemo).toBe('CPT I-077-2026'); expect(r.preguntas).toHaveLength(2); expect(r.preguntas[0]).toContain('El CPT I-077-2026 ya es del caso RE192026778'); expect(r.trasEscribir).toBe(91);
    expect(r.otros).toEqual(['RE192026778']); expect(r.propio).toEqual([]); expect(r.escrito).toEqual(['CPT I-095-2026', 95]);
    expect(r.anioNuevo).toEqual(['CPT I-001-2027', 'CPT I-096-2026', 'CPT I-002-2027']); expect(r.sinSenal).toBeNull(); expect(r.final).toEqual({ 2026: 96, 2027: 2 });
    await expect(page.locator('.toast')).toContainText('Sin conexión: el código se asigna con señal');
    // En el memo: avisa si el número ya es de otro caso, si no tiene la forma o si el año no es el de la fecha; escrito a mano queda parejo
    await nav(page, 'Reclamos'); await app.ejecutar(() => abrirExpediente('RE-92026777')); await page.getByRole('button', { name: /^Estudio/ }).click(); const est = page.locator('.est'); await est.getByRole('button', { name: 'Usuario' }).click();
    await est.locator('.est-pasos').getByRole('button', { name: 'Memo' }).click(); const poner = async (id, v) => { await page.locator(id).fill(v); await page.locator(id).press('Tab'); }; const aviso = est.locator('.est-memo .cft-campo small.mal');
    await expect(page.locator('#memo-numero')).toHaveValue('97'); await expect(aviso).toHaveCount(0); await poner('#memo-numero', '77'); await expect(aviso).toHaveText('Ya es del caso RE192026778: úsalo solo si es el mismo memo.');
    await page.evaluate(() => setMemo('codigo', 'cpti-98-2026')); await expect(page.locator('#memo-codigo')).toHaveValue('CPT I-098-2026'); await expect(aviso).toHaveCount(0);
    await poner('#memo-fecha', '2027-01-04'); await expect(aviso).toHaveText('El código es de 2026 y el memo tiene fecha de 2027.'); await poner('#memo-codigo', 'pendiente'); await expect(aviso).toHaveText('No tiene la forma CPT I-001-2026.');
  });

  test('memo CPT I: el plano y la BDI del dibujo del caso van solos en el Word; elegirlo, ir a Dibujar y volver', async ({ page }) => {
    const XLSX = require('xlsx'); const P = [[300, 300], [500, 300], [700, 300], [900, 300]];
    const E = [...P.map(([x, y], i) => ({ id: 's' + i, tipo: 'simbolo', simbolo: i ? 'poste' : 'trafo', color: '#111', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: y - 18, ...(i ? {} : { trafos: ['50'], tap: '3', referencia: 'CT20002' }) })),
      ...P.map(([x, y], i) => ({ id: 'e' + i, tipo: 'etiqueta', estilo: 'existente', texto: 'P' + (i + 1), tam: 22, tx: x, ty: y, x, y: y - 50 })),
      { id: 'u', tipo: 'simbolo', simbolo: 'usuario', color: '#111', grosor: 3, escala: 0.6, rot: 0, x: 882, y: 322, medidor: '555111' }, { id: 't1', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: P, conductor: { tipo: 'ACSR', calibre: '#4' } }, { id: 'ac', tipo: 'polilinea', tramo: 'acometida', color: '#000', grosor: 3, puntos: [P[3], [900, 340]] }];
    E[2].accion = 'reemplazar'; Object.assign(E[2], { altura: '26', reemplazo: { altura: '35' } });
    const datos = { ...fixture, reclamos: { ...fixture.reclamos, 'RE-92026777': { codigo: 'RE192026777', ct: 'CT20002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', medidor: '555111', direccion: 'CALLE DE PRUEBA 1', area: 'CPT BT', recibido: '2026-09-20' } },
      dibujos: { otro: { nombre: 'Plano de otro caso', referencia: 'WO-000001' }, d1: { nombre: 'Propuesta de prueba', referencia: 're1-92026777', editado: { fecha: '2026-09-21', por: 'David' } } },
      dibujosDatos: { d1: { datos: JSON.stringify({ elementos: E, escala: 0.2, lamina: {} }) }, otro: { datos: JSON.stringify({ elementos: E, escala: 0.2, lamina: { proyecto: 'RE1O2026999' } }) } } };
    app = await abrirApp(page, { datos, excel: true }); await cerrarAlerta(page);
    await page.evaluate(() => { switchTab('reclamos'); estudioReclamo('RE-92026777', 'memo'); });
    const caja = page.locator('.plano-caso'); const enlace = () => page.evaluate(() => window.__DB__.reclamos['RE-92026777'].estudio?.dibujo || null);
    const word = async () => { const d = page.waitForEvent('download'); await page.getByRole('button', { name: 'Descargar memo (Word)' }).click(); const zip = XLSX.CFB.read(require('fs').readFileSync(await (await d).path()), { type: 'buffer' }); return { zip, doc: XLSX.CFB.find(zip, '/word/document.xml').content.toString() }; };
    // Se sugiere el que tiene el código del caso; los demás están en la lista
    await expect(caja.getByRole('button', { name: 'Usar este' })).toHaveCount(1); await expect(caja.locator('.pc-dib')).toContainText('Propuesta de prueba');
    // Sin dibujo, el recuadro de siempre y ninguna página acostada
    expect((await word()).doc).toMatch(/insertar gráfica: Referencia eléctrica/); expect((await word()).doc).not.toContain('landscape');
    // Uno de otro caso se avisa
    await caja.locator('#memo-dibujo').selectOption('otro'); await expect(page.locator('.memo-revision')).toContainText('El plano dice RE1O2026999 y el caso es RE192026777');
    await caja.getByRole('button', { name: 'Quitar del memo' }).click(); expect(await enlace()).toBe(null);
    await caja.getByRole('button', { name: 'Usar este' }).click(); await expect(caja.locator('.pc-hoja svg').first()).toBeVisible(); expect(await enlace()).toMatchObject({ id: 'd1' });
    await expect(page.locator('.memo-revision')).not.toContainText('El plano dice'); await expect(page.locator('.memo-revision')).not.toContainText('lo alimenta');
    await expect(page.locator('#memo-resumen')).toHaveValue(/distancia aproximada de 128 m de la fuente/); // la del dibujo con su acometida, si no se escribió otra
    // Word: la hoja acostada con su encabezado propio, la imagen y la BDI como tabla
    const w = await word(); const texto = w.doc.replace(/<[^>]+>/g, ' ');
    expect(w.doc.match(/<w:sectPr>/g)).toHaveLength(3); expect(w.doc.match(/w:orient="landscape"/g)).toHaveLength(1); expect(w.doc.match(/<w:titlePg\/>/g)).toHaveLength(1);
    expect(texto).toMatch(/BDI.*Nomenclatura.*Remoción de instalación original \(R\).*Remover poste de 26 ft.*Instalar poste de 35 ft/); expect(texto).not.toMatch(/insertar gráfica: Referencia eléctrica/); expect(texto).toMatch(/insertar gráfica: Plano de ubicación IGEA/);
    expect(w.zip.FullPaths.filter(r => /imagen\d+\.jpeg$/.test(r))).toHaveLength(1); ['header2.xml', 'footer2.xml'].forEach(f => expect(w.zip.FullPaths.some(r => r.endsWith(f))).toBe(true));
    // Lo que no se marca no sale
    await caja.getByRole('button', { name: /^BDI/ }).click(); await caja.getByRole('button', { name: 'Plano', exact: true }).click(); const sin = (await word()).doc;
    expect(sin).not.toContain('Nomenclatura'); expect(sin).toMatch(/insertar gráfica: Referencia eléctrica/); expect(sin).not.toContain('landscape');
    // Ir a corregirlo y volver: se guarda solo
    await caja.getByRole('button', { name: 'Abrir en Dibujar' }).click(); await expect(page.locator('.dib-app')).toBeVisible();
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.dibujo.elementos.find(e => e.id === 's2').reemplazo.altura = '40'; state.dibujo.sinGuardar = true; });
    await page.getByRole('button', { name: 'Volver al memo' }).click(); await expect(caja.locator('.pc-hoja')).toContainText("40'");
    // Dibujar uno nuevo: al volver pide el nombre (ya con el código), lo guarda y queda puesto en el memo
    await caja.getByRole('button', { name: 'Quitar del memo' }).click(); await caja.getByRole('button', { name: 'Dibujar el plano' }).click();
    await page.evaluate(async E => { const { state } = await import('/js/state.js'); state.dibujo.elementos = E; state.dibujo.escala = 0.2; const { render } = await import('/js/views/render.js'); render(); }, E);
    await page.getByRole('button', { name: 'Volver al memo' }).click(); await expect(page.locator('#dib-proy-ref')).toHaveValue('RE192026777');
    await page.locator('.dib-modal').getByRole('button', { name: 'Guardar', exact: true }).click(); await expect(caja.locator('.pc-dib')).toContainText('Plano RE192026777'); await expect(caja.locator('.pc-hoja')).toBeVisible();
    expect((await enlace()).nombre).toBe('Plano RE192026777'); expect(app.errores).toEqual([]);
  });

  // Red de prueba en línea recta: DS900107 en P1 y el usuario junto a P6, con sus acometidas; ohm del calibre #4 de aluminio
  const redCaso = (cambios = {}) => {
    const M = [40, 45, 60, 45, 40]; const cal = ['#1/0', '#1/0', '#2', '#4', '#4']; const puntos = {}; const vanos = {}; let x = 0;
    [0, ...M].forEach((m, i) => { x += m; puntos['p' + (i + 1)] = { lat: 13.6, lng: -89.2 + x / 108200, tipo: 'poste', nombre: `P${i + 1}`, orden: i + 1, ...(i ? {} : { trafos: ['50'], referencia: 'DS900107', inspTrafo: { bajadasCal: '#2', bajadasMat: 'Cobre', conectores: 'flojos' } }) }; if (i) vanos['v' + i] = { a: 'p' + i, b: 'p' + (i + 1), tramo: 'bt', metros: m, orden: i, calibre: cal[i - 1], conductor: 'ALFP', acom: { a: 2, b: 2, d: 0 }, ...(i === 5 ? { insp: { marcas: { empalmes: true } } } : {}) }; });
    puntos.u = { lat: 13.60005, lng: -89.2 + x / 108200, tipo: 'usuario', nombre: 'Usuario', orden: 9 };
    return { nombre: 'Red de prueba', referencia: 'RE192026777', creado: { fecha: '2026-09-21', por: 'David' }, puntos, vanos, ...cambios };
  };

  test('caída por calibre: resistencias, camino por la red, reparto por acometidas y lo que no explica', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async l => {
      const { caidaCalibre, caminoUsuario, leerConductor, levantamientoDelCaso, ohmKm } = await import('/js/domain/caida-calibre.js');
      const N = 200; const t = [...Array(N)].map((_, i) => i * 10); const serie = v => ({ v: t.map(() => v) });
      const an = (U, I) => ({ fases: Object.keys(U), tol: 0.07, lectura: { inicio: '08/09/2026 10:00:00', t, U: Object.fromEntries(Object.entries(U).map(([k, v]) => [k, serie(v)])), I: Object.fromEntries(Object.entries(I).map(([k, v]) => [k, serie(v)])) } });
      const T = { analisis: an({ 1: 122, 2: 122 }, { 1: 70, 2: 70 }) }; const U = (v, i = 0) => ({ analisis: an({ 1: v, 2: v }, { 1: i, 2: i }) }); const c = caminoUsuario(l); const con = (f, op) => { const x = JSON.parse(JSON.stringify(l)); f(x); return caminoUsuario(x, op); };
      const x = caidaCalibre(c, T, U(110)); const red = n => Math.round(n * 100) / 100;
      const mono = { faseConexion: 'a', analisis: an({ 1: 110 }, { 1: 0 }) }; const T2 = { analisis: an({ 1: 122, 2: 122 }, { 1: 70, 2: 30 }) };
      return {
        ohm: ['#4', '#2', '#1/0'].map(k => red(ohmKm(k, 'ACSR'))), cobre: red(ohmKm('#2', 'Cobre')), cw: ohmKm('#6', 'Copperweld'), lee: ['WP 1/0', 'ACSR #4', '2 hilos #6', 'ALFP 2', 'nada'].map(s => leerConductor(s).cal),
        metros: Math.round(c.metros), sinUnir: c.sinUnir, partes: c.tramos.map(y => red(y.parte.prom)), caidas: x.tramos.map(y => red(y.caida)), calc: red(x.calc), medida: x.medida, estado: x.estado, peor: [x.peor.desde, x.peor.hasta, x.peor.cal], cambio: [x.cambio.desde, x.cambio.hasta, red(x.cambio.queda), red(x.cambio.todo)],
        explica: caidaCalibre(c, T, U(122 - x.calc)).estado, sobra: caidaCalibre(c, T, U(120)).estado, carga: red(caidaCalibre(c, T, U(110, 20)).calc), fase: red(caidaCalibre(c, T2, mono).calc), prom: red(caidaCalibre(c, T2, U(110)).calc),
        tope: caidaCalibre(con(y => Object.values(y.vanos).forEach(v => { delete v.acom; })), T, U(120)).estado, falta: caidaCalibre(con(y => { delete y.vanos.v3.calibre; }), T, U(110)).sinCal.map(y => y.a), sistema: caidaCalibre(con(y => { delete y.vanos.v3.calibre; y.vanos.v3.insp = { sistema: 'WP 1/0' }; }), T, U(110)).sistema.length,
        motivos: [con(y => { delete y.puntos.p1.trafos; }), con(y => { delete y.puntos.u; }), con(y => { delete y.vanos.v2; })].map(y => y.motivo), proyectada: con(y => { y.vanos.v2.tramo = 'bt_nueva'; }).motivo,
        dos: [con(y => { y.puntos.p4.trafos = ['25']; y.puntos.p4.referencia = 'DS900555'; }), con(y => { y.puntos.p4.trafos = ['25']; }, { caso: 'DS900107' })].map(y => [y.trafo.nombre, y.tramos.length]),
        solo: levantamientoDelCaso({ a: l, b: { nombre: 'Otra', referencia: 'RE192026778' } }, {}, { codigo: 'RE192026777' })?.id, varios: levantamientoDelCaso({ a: l, b: l }, {}, { codigo: 'RE192026777' }), quitado: levantamientoDelCaso({ a: l }, { levantamiento: { quitado: true } }, { codigo: 'RE192026777' }),
      };
    }, redCaso());
    // 70 A: 40 m × 0.602 Ω/km × 90 % de la carga = 1.52 V, y así cada vano
    expect(r).toEqual({ ohm: [1.52, 0.96, 0.6], cobre: 0.6, cw: null, lee: ['#1/0', '#4', '#6', '#2', ''], metros: 230, sinUnir: true, partes: [0.9, 0.7, 0.5, 0.3, 0.1], caidas: [1.52, 1.33, 2.01, 1.44, 0.43], calc: 6.72, medida: 12, estado: 'falta', peor: ['DS900107', 'P3', '#1/0'], cambio: ['P3', 'P6', 111.87, 117.15],
      explica: 'explica', sobra: 'sobra', carga: expect.any(Number), fase: expect.any(Number), prom: expect.any(Number), tope: 'tope', falta: ['P3'], sistema: 1, motivos: ['trafo', 'usuario', 'red'], proyectada: 'red', dos: [['P4', 2], ['P1', 5]], solo: 'a', varios: null, quitado: null });
    expect(r.carga).toBeGreaterThan(r.calc); expect(r.fase).toBeGreaterThan(r.prom * 1.5); // el neutro del monofásico suma
  });

  test('bajadas del transformador según los kVA (SIGET 66-E-2001) y calibre de la red que alcanza el voltaje mínimo', async ({ page }) => {
    app = await abrirApp(page, { leaflet: true, datos: { ...fixture, levantamientos: { L1: redCaso() } } }); await cerrarAlerta(page);
    const r = await page.evaluate(async l => {
      const { hallazgosLevantamiento, normaBajadas, revisarBajadas } = await import('/js/domain/inspeccion-red.js'); const { calibreQueAlcanza, caminoUsuario } = await import('/js/domain/caida-calibre.js');
      const e = (bajadasCal, bajadasMat, ...kva) => revisarBajadas({ bajadasCal, bajadasMat }, kva)?.estado ?? null; const t = [...Array(200)].map((_, i) => i * 10); const serie = v => ({ v: t.map(() => v) });
      const P = (v, i) => ({ analisis: { fases: ['1', '2'], lectura: { inicio: '08/09/2026 10:00:00', t, U: { 1: serie(v), 2: serie(v) }, I: { 1: serie(i), 2: serie(i) } } } }); const q = (v, inf = 111.6) => { const x = calibreQueAlcanza(caminoUsuario(l), P(122, 70), P(v, 0), { inf }); return x && [x.cal, Math.round(x.queda * 10) / 10]; };
      return {
        norma: ['5', '15', '25', '37.5', '50', '75', '100', '167'].map(k => { const n = normaBajadas([k]); return n && [n.cal, n.ohm, n.electrodos].join(' '); }), banco: normaBajadas(['25', '25']), sin: normaBajadas([]),
        estados: [e('#2', 'Cobre', '25'), e('#2', 'WP', '25'), e('#2/0', 'Cobre', '25'), e('#4/0', 'Cobre', '25'), e('#2/0', 'WP', '25'), e('#2/0', '', '25'), e('', 'Cobre', '25'), e('#4/0', 'Cobre', '100'), e('#2', 'Cobre', '167')],
        hallazgo: hallazgosLevantamiento(l).trafos.map(x => x.titulo + '|' + x.detalle), red: [q(112), q(105), q(115, 115.5), q(115, 116.5), q(114, 119), q(105, 116.5)],
      };
    }, redCaso());
    expect(r.norma).toEqual(['#2/0 25 1', '#2/0 25 1', '#2/0 20 1', '#2/0 15 1', '#2/0 12 1', '#4/0 8 2', '250 MCM 6 3', null]); expect([r.banco, r.sin]).toEqual([null, null]);
    expect(r.estados).toEqual(['delgado', 'delgado', 'cumple', 'cumple', 'otro', 'cumple', 'falta', 'delgado', null]);
    expect(r.hallazgo).toEqual(['DS900107: conectores flojos|Bajadas de Cobre #2, más delgadas que el cobre #2/0 para 50 kVA (SIGET 66-E-2001)']); expect(r.red).toEqual([null, [null, 115.3], ['#2', 115.7], ['#1/0', 116.9], ['', 117.7], ['#1/0', 117.2]]);
    // En el levantamiento: dice lo que piden los kVA y cambia al anotar
    await page.evaluate(() => { switchTab('levantamiento'); }); await page.locator('.lev-card', { hasText: 'Red de prueba' }).click(); await page.locator('.leaflet-marker-icon', { hasText: 'P1' }).first().click();
    const trafo = page.locator('.lev-insp', { hasText: 'Inspección del transformador' }); await trafo.locator('summary').click(); const dice = trafo.locator('.lev-norma');
    await expect(dice).toHaveText(['Para 50 kVA: cobre #2/0. Tiene #2: es más delgado. SIGET 66-E-2001', 'Para 50 kVA: hasta 12 Ω, con 1 electrodo como mínimo. SIGET 66-E-2001']);
    await trafo.locator('.lev-insp-g', { hasText: 'Bajadas · calibre' }).getByRole('button', { name: '#2/0' }).click(); await trafo.locator('.lev-insp-g', { hasText: 'Bajadas · material' }).getByRole('button', { name: 'WP' }).click(); await expect(dice.first()).toContainText('Es WP: las bajadas van de cobre.');
    await trafo.locator('.lev-insp-g', { hasText: 'Bajadas · material' }).getByRole('button', { name: 'Cobre' }).click(); await expect(dice.first()).toContainText('Cumple. '); await trafo.locator('.lev-insp-g', { hasText: 'Bajadas · material' }).getByRole('button', { name: 'Cobre' }).click(); await expect(dice.first()).toContainText('Cumple si es de cobre.'); expect(app.errores).toEqual([]);
  });

  test('hallazgos del levantamiento: el párrafo que entra al resumen del memo', async ({ page }) => {
    app = await abrirApp(page); const l = redCaso(); Object.assign(l.vanos.v2, { insp: { fasesMat: 'WP', estado: 'alto', marcas: { hilos: true } } }); Object.assign(l.vanos.v3, { insp: { marcas: { poda: true } } }); Object.assign(l.puntos.p4, { altura: '35', insp: { marcas: { podrido: true } } }); l.puntos.p1.inspTrafo.tap = 'tapon';
    const r = await page.evaluate(async l => { const m = await import('/js/domain/inspeccion-red.js'); return [m.parrafoHallazgos(m.hallazgosLevantamiento(l)), m.parrafoHallazgos(m.hallazgosLevantamiento({ puntos: {}, vanos: {} }))]; }, l);
    expect(r).toEqual(["En el levantamiento de la red BT se observó: de P2 a P3, alto deterioro en 45.0 m (WP #1/0, hilos rotos); de P5 a P6, empalmes en 40.0 m (conductor #4); vegetación sobre la red de P3 a P4 (60.0 m); en P4, poste 35' corroído o podrido; en el transformador DS900107, conectores flojos y bajadas de cobre #2, más delgadas que el cobre #2/0 para 50 kVA (SIGET 66-E-2001).", '']);
  });

  test('WP: lo guardado antes como ALFP (el mismo cable) se lee como WP en el levantamiento, el dibujo y lo que dice el sistema', async ({ page }) => {
    const l = redCaso(); l.vanos.v4.insp = { fasesMat: 'ALFP', estado: 'alto', sistema: 'ALFP 4' }; const linea = { id: 's', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 300], [600, 300]], conductor: { calibre: '#2', tipo: 'ALFP' } };
    app = await abrirApp(page, { leaflet: true, datos: { ...fixture, levantamientos: { L1: l }, dibujos: { d1: { nombre: 'Plano viejo' } }, dibujosDatos: { d1: { datos: JSON.stringify({ elementos: [linea], lamina: { verCalibre: true } }) } } } }); await cerrarAlerta(page);
    const r = await page.evaluate(async () => {
      const { state } = await import('/js/state.js'); const { hallazgosLevantamiento, MATERIALES_INSP } = await import('/js/domain/inspeccion-red.js'); const { TIPOS_CONDUCTOR } = await import('/js/domain/red.js'); const L = state.levantamientos.L1;
      const { abrirProyectoDib } = await import('/js/actions/dibujo.js'); switchTab('dibujar'); await abrirProyectoDib('d1');
      return { vano: [L.vanos.v4.conductor, L.vanos.v4.insp.fasesMat], red: hallazgosLevantamiento(L).red.map(x => x.detalle), dib: state.dibujo.elementos[0].conductor, listas: [MATERIALES_INSP, TIPOS_CONDUCTOR].map(x => [x.includes('WP'), x.includes('ALFP')]) };
    });
    expect(r).toEqual({ vano: ['WP', 'WP'], red: ['WP #4.', expect.any(String)], dib: { calibre: '#2', tipo: 'WP' }, listas: [[true, false], [true, false]] }); expect(app.errores).toEqual([]);
  });

  test('bajadas del transformador: su fila en el levantamiento, en Dibujar, y en el estudio valen las del dibujo si no se anotaron', async ({ page }) => {
    const l = redCaso(); l.puntos.p1.inspTrafo = {}; const P = [[100, 300], [500, 300]];
    const E = [{ id: 'r', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: P, metros: { 1: 40 }, conductor: { calibre: '#2', tipo: 'WP' } }, ...P.map(([x, y], i) => ({ id: 's' + i, tipo: 'simbolo', simbolo: i ? 'usuario' : 'trafo', color: '#111', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: y - 18, ...(i ? {} : { trafos: ['50'], referencia: 'DS900107' }) }))];
    const est = { trafoCaso: 'DS900107', dibujo: { id: 'd1', nombre: 'Plano' }, puntos: { t: { rol: 'transformador', nombre: 'DS900107', fases: 2, urbanidad: 'U', kva: '50', vll: 240, orden: 1 } } };
    await page.setViewportSize({ width: 390, height: 844 });
    app = await abrirApp(page, { leaflet: true, datos: { ...fixture, reclamos: { ...fixture.reclamos, 'RE-92026777': { codigo: 'RE192026777', ct: 'DS900107', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20', estudio: est } }, levantamientos: { L1: l }, dibujos: { d1: { nombre: 'Plano RE192026777' } }, dibujosDatos: { d1: { datos: JSON.stringify({ elementos: E, escala: 0.1, lamina: {} }) } } } }); await cerrarAlerta(page);
    // Dibujar: la fila del transformador, lo que piden los kVA y al cambiarlo por uno mayor
    await page.evaluate(async () => { switchTab('dibujar'); const m = await import('/js/actions/dibujo.js'); await m.abrirProyectoDib('d1'); m.seleccionarDib('s0'); }); await page.setViewportSize({ width: 1280, height: 860 });
    const norma = page.locator('.lev-norma'); await expect(norma).toHaveText('Para 50 kVA: cobre #2/0. SIGET 66-E-2001'); await page.getByLabel('Calibre de las bajadas').selectOption('#2'); await expect(norma).toContainText('Tiene #2: es más delgado.');
    await page.evaluate(async () => { const m = await import('/js/actions/dibujo.js'); setDatoDib('bajadasCal', '#2/0'); window.setAccionDib?.('reemplazar'); setReemplazoKvaDib('75'); await m.guardarProyectoDib?.(); }); await expect(norma.first()).toContainText('Cumple si es de cobre.');
    expect(await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === 's0').bajadasCal)).toBe('#2/0');
    // Estudio: sin anotar en el levantamiento valen las del dibujo; "Anotarlo" abre la fila en el levantamiento
    await page.evaluate(d => { window.__DB__.dibujosDatos.d1.datos = d; }, JSON.stringify({ elementos: E.map(e => (e.id === 's0' ? { ...e, bajadasCal: '#2' } : e)), escala: 0.1, lamina: {} }));
    await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { window.confirm = () => true; switchTab('reclamos'); estudioReclamo('RE-92026777'); }); await page.locator('.est-pasos').getByRole('button', { name: 'Comparar' }).click(); const baj = page.locator('.red-baj');
    await expect(baj).toContainText('#2. Según el dibujo.'); await expect(baj.locator('.cft-av.rojo')).toContainText('para 50 kVA debe llevar cobre #2/0'); await baj.scrollIntoViewIfNeeded();
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.estudio.dibujo.x = { ...state.estudio.dibujo.x, bajadas: null }; (await import('/js/views/render.js')).render(); });
    await baj.getByRole('button', { name: 'Anotar las bajadas en el levantamiento' }).click(); const v = page.getByRole('dialog', { name: 'Bajadas de DS900107' }); await expect(v).toBeVisible(); await v.getByRole('button', { name: '#1/0' }).click(); await expect(v.locator('.lev-norma')).toContainText('Tiene #1/0: es más delgado.');
    await v.getByRole('button', { name: 'Listo' }).click(); await expect(page.getByRole('button', { name: 'Bajadas del transformador' })).toContainText('#1/0'); await expect(page.locator('.lev-insp', { hasText: 'Inspección del transformador' }).locator('summary')).toContainText('bajadas #1/0');
    // En la compu, en la sección Transformador; y pasan a Dibujar
    await page.setViewportSize({ width: 1280, height: 860 }); await page.evaluate(async () => (await import('/js/views/render.js')).render()); await page.locator('#lev-p-baj-cal').selectOption('#2/0'); await page.locator('#lev-p-baj-mat').selectOption('Cobre'); await expect(page.locator('.lev-norma').first()).toContainText('Cumple.');
    expect(await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { aDibujo } = await import('/js/domain/levantamiento.js'); const r = aDibujo(state.levantamientos.L1); const e = (r.elementos || r).find(x => x.trafos); return [e.bajadasCal, e.bajadasMat]; })).toEqual(['#2/0', 'Cobre']);
    expect(app.errores).toEqual([]);
  });

  test('estudio: el levantamiento del caso se enlaza solo y muestra el camino del transformador al usuario; ir a corregirlo y volver', async ({ page }) => {
    const E = { trafoCaso: 'DS900107', puntos: { t: { rol: 'transformador', nombre: 'DS900107', fases: 2, urbanidad: 'U', kva: '50', vll: 240, archivo: 't.txt', orden: 1 }, u: { rol: 'usuario', nombre: 'Usuario', fases: 2, urbanidad: 'U', vll: 240, archivo: 'u.txt', orden: 2 } } };
    const gz = async txt => page.evaluate(async t => (await import('/js/actions/analisis-reclamo.js')).comprimir(t), txt);
    const datos = { ...fixture, reclamos: { ...fixture.reclamos, 'RE-92026777': { codigo: 'RE192026777', ct: 'DS900107', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20', estudio: E } }, levantamientos: { L1: redCaso(), L2: { nombre: 'Otra red', creado: { fecha: '2026-09-01', por: 'David' } } } };
    app = await abrirApp(page, { datos, leaflet: true }); await cerrarAlerta(page); const [t, u] = [await gz(txtBT({ u: () => 122, i1: 117, i2: 117 })), await gz(txtBT({ u: () => 108, i1: 0, i2: 0 }))];
    await page.evaluate(([t, u]) => { window.__DB__.archivosEstudio = { reclamo: { 'RE-92026777': { t: { gz: t }, u: { gz: u } } } }; switchTab('reclamos'); estudioReclamo('RE-92026777'); }, [t, u]);
    const red = page.locator('.est-red'); const enlace = () => page.evaluate(() => window.__DB__.reclamos['RE-92026777'].estudio.levantamiento || null);
    await page.locator('.est-pasos').getByRole('button', { name: 'Comparar' }).click(); await expect(red).toContainText('Red de prueba'); expect(await enlace()).toBe(null);
    await expect(red.locator('.red-nodo')).toHaveCount(6); await expect(red.locator('.red-nodo').first()).toHaveText('DS900107122.0'); await expect(red.locator('.red-tramo')).toHaveCount(5); await expect(red.locator('.red-tramo').nth(4)).toContainText('empalmes');
    await expect(red.locator('.red-cif')).toContainText('14.0 V'); await expect(red).toContainText('Faltan 7.3 V por explicar. En campo se anotó: empalmes de P5 a P6'); await expect(red.locator('.red-baj')).toContainText('Cobre #2, conectores flojos. Pasan hasta 117.0 A'); await expect(red.locator('.red-baj .cft-av.rojo')).toHaveText('Tiene Cobre #2 y para 50 kVA debe llevar cobre #2/0. SIGET 66-E-2001.'); await expect(red).toContainText('Aquí no hace falta cambiar el calibre. Corrigiendo lo que falta por explicar el usuario quedaría cerca de 115.3 V');
    // Nada se sale ni se encima: compu, compu angosta y celular
    for (const width of [1440, 1100, 760, 390]) { await page.setViewportSize({ width, height: 900 }); await expect.poll(() => red.evaluate(c => { const R = [...c.querySelectorAll('.red-nodo small, .red-nodo b, .red-tramo > *')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }); const k = c.getBoundingClientRect(); return R.filter((a, i) => a.left < k.left || a.right > k.right || R.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length; }), { message: `a ${width}` }).toBe(0); }
    await expect(red.locator('.red-cam')).toHaveClass(/baja/); await page.setViewportSize({ width: 1280, height: 900 }); await expect(red.locator('.red-cam')).not.toHaveClass(/baja/);
    // Probar otro calibre: habla de los tramos que se cambiarían
    await expect(red.locator('.cft-av').first()).toContainText('De P3 a P6 hay 145 m en #2 y #4 y ahí se pierden 3.9 V. Con #1/0 en ese tramo el usuario quedaría cerca de 109.9 V');
    const texto = await red.locator('.cft-av').first().textContent(); await red.getByRole('button', { name: '#3/0' }).click(); await expect(red.locator('.cft-av').first()).not.toHaveText(texto);
    // El memo toma la distancia del levantamiento si no se escribió otra
    expect(await page.evaluate(async () => { const { contextoMemo } = await import('/js/actions/estudio.js'); const { textoResumen } = await import('/js/domain/memo-bt.js'); return textoResumen(contextoMemo()).join(' '); })).toMatch(/En el levantamiento de la red BT se observó: de P5 a P6, empalmes.*distancia aproximada de 230 m/);
    // Tocar un tramo abre ese vano; al volver, el mismo paso del estudio
    await red.locator('.red-tramo').nth(2).click(); await expect(page.locator('.lev-app')).toBeVisible(); await page.evaluate(() => conductorVanoLev('v3', 'calibre', '')); await page.getByRole('button', { name: 'Volver al estudio de RE192026777' }).click();
    await expect(red).toContainText('Falta el calibre de P3 a P4'); await expect(red.locator('.red-cif')).toHaveCount(0);
    // Usar otro: ya no se enlaza solo
    await red.getByRole('button', { name: 'Usar otro levantamiento' }).click(); await expect(red.getByRole('button', { name: 'Usar este' })).toHaveCount(1); expect(await enlace()).toEqual({ quitado: true });
    await red.locator('#red-levantamiento').selectOption('L2'); await expect(red).toContainText('todavía no tiene'); expect((await enlace()).id).toBe('L2');
    // Uno nuevo nace con el código del caso y se vuelve desde él
    await red.getByRole('button', { name: 'Usar otro levantamiento' }).click(); await red.getByRole('button', { name: 'Levantar la red' }).click(); await expect(page.locator('.lev-top-nombre')).toContainText('Red RE192026777');
    await page.getByRole('button', { name: 'Volver al estudio de RE192026777' }).click(); await expect(red).toContainText('Red RE192026777');
    // Desde la pestaña Levantamiento: los casos abiertos se eligen y llevan a su estudio
    await page.evaluate(() => switchTab('levantamiento')); expect(await page.locator('#lev-casos option').evaluateAll(o => o.map(x => x.value))).toContain('RE192026777');
    await page.locator('.lev-card', { hasText: 'Red de prueba' }).click(); await page.evaluate(() => setHojaLev('mas')); await page.getByRole('button', { name: 'Ir al estudio de RE192026777' }).click(); await expect(red).toBeVisible();
    expect(app.errores).toEqual([]);
  });

  test('Dibujar en la compu: la barra de arriba cabe completa aunque la pantalla sea angosta', async ({ page }) => {
    app = await abrirApp(page, { excel: true }); await cerrarAlerta(page);
    await page.evaluate(async () => { const { cargarEnDibujo } = await import('/js/actions/dibujo.js'); cargarEnDibujo({ elementos: [{ id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 300], [600, 300]] }], paraCaso: { codigo: 'RE192026777' }, proyecto: { id: 'x', nombre: 'Propuesta de prueba con un nombre muy largo' }, sinGuardar: true }); switchTab('dibujar'); });
    for (const width of [1600, 1366, 1180, 1024, 920]) { await page.setViewportSize({ width, height: 760 }); await expect.poll(() => page.locator('.dib-superior').evaluate(b => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(1); await expect(page.getByRole('button', { name: 'Ordenar rótulos' })).toBeVisible(); }
  });

  test('memo CPT I: la simulación del cambio de TAP va como gráfica de Word (medida y simulada)', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    const r = await page.evaluate(async ({ tUsuario, tTrafo }) => {
      const { leerTension } = await import('/js/domain/reclamo.js');
      const { analizarPunto, tapEstudio } = await import('/js/domain/estudio-bt.js');
      const { PLACAS_TAP } = await import('/js/domain/tap.js');
      const { anexosMemo } = await import('/js/domain/memo-bt.js');
      const { defMemo } = await import('/js/graficas-word.js');
      const punto = (pid, rol, nombre, txt, extra = {}) => { const p = { pid, rol, nombre, fases: 2, urbanidad: 'URBANO', ...extra }; return { ...p, analisis: analizarPunto(leerTension(txt), p) }; };
      const puntos = [punto('u', 'usuario', 'Usuario', tUsuario), punto('t', 'transformador', 'DS111530', tTrafo, { kva: '50' })];
      const tap = { placas: PLACAS_TAP['23kv'].v, actual: '1' };
      const ctx = { tipo: 'reclamo', est: { tap, trafoVerificado: 'DS111530' }, puntos, rt: tapEstudio(puntos, tap), caso: { nc: '900200', codigo: 'RE192026777' } };
      const sims = anexosMemo(ctx).filter(b => b.g?.tipo === 'simulacion');
      return sims.map(b => {
        const d = defMemo(b.g, puntos.find(p => p.pid === b.g.pid).analisis);
        return { texto: b.texto, titulo: d.titulo, series: d.series.map(s => [s.nombre, s.guion, s.valores[0]]) };
      });
    }, { tUsuario: txtBT({ u: () => 108 }), tTrafo: txtBT({ u: () => 110 }) });
    expect(r.map(x => x.texto)).toEqual(['Simulación del perfil de tensión promedio en el DS111530', 'Simulación del perfil de tensión promedio en el usuario']);
    expect(r[0].titulo).toMatch(/^SIMULACIÓN PERFIL DE TENSIÓN PROMEDIO TAP \d - DS111530 \(50 KVA\)$/);
    expect(r[1].titulo).toMatch(/^SIMULACIÓN PERFIL DE TENSIÓN PROMEDIO TAP \d - NC900200$/);
    // Medida en gris y simulada en los colores de fase, las dos continuas (la medida por el factor de placas), y la banda
    const [u1, u2, s1, s2, sobre, sub] = r[1].series;
    expect([u1[0], u1[1], u1[2]]).toEqual(['U1 [V]', false, 108]);
    expect(s1[0]).toMatch(/^U1 TAP \d \[V\]$/); expect(s1[1]).toBe(false); expect(s1[2]).toBeGreaterThan(108);
    expect([sobre[0], sub[0]]).toEqual(['SOBRE+7%', 'SUB-7%']);
    expect(u2[0]).toBe('U2 [V]'); expect(s2[0]).toMatch(/^U2 TAP/);
  });

  test('memo CPT I: cuadro de la medición por punto, TAP con tapón por el vecino y el porqué con sus datos', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async ({ tUsuario, tTrafo }) => {
      const { leerTension } = await import('/js/domain/reclamo.js');
      const { analizarPunto, tapEstudio } = await import('/js/domain/estudio-bt.js');
      const { PLACAS_TAP, tapPorVecino } = await import('/js/domain/tap.js');
      const { anexosMemo } = await import('/js/domain/memo-bt.js');
      const punto = (pid, rol, nombre, txt, extra = {}) => { const p = { pid, rol, nombre, fases: 2, urbanidad: 'URBANO', ...extra }; return { ...p, analisis: analizarPunto(leerTension(txt), p) }; };
      const puntos = [punto('u', 'usuario', 'Usuario', tUsuario), punto('t', 'transformador', 'DS111530', tTrafo, { kva: '50', tapon: true, tapVecinoPos: '3', tapVecinoV: '122', tapReferencia: 'DS222' })];
      const tap = { placas: PLACAS_TAP['23kv'].v.map(String), actual: '1' };
      const ctx = { tipo: 'reclamo', est: { tap, trafoVerificado: 'DS111530' }, puntos, rt: tapEstudio(puntos, tap), caso: { nc: '900200', codigo: 'RE192026777' } };
      const B = anexosMemo(ctx);
      return { B, vec: tapPorVecino(tap, { posVecino: '3', vVecino: 122, vDS: 110 }), res: puntos[0].analisis.resumen };
    }, { tUsuario: txtBT({ u: () => 108 }), tTrafo: txtBT({ u: () => 110 }) });
    // Cuadro de la medición en cada punto, con su nota
    const cuadros = r.B.filter(b => b.t === 'tabla' && b.encabezado?.[0] === 'Periodo');
    expect(cuadros).toHaveLength(2);
    expect(cuadros[0].encabezado).toEqual(['Periodo', 'Registros', 'Inválidos', 'Válidos', 'Fuera de banda', 'FEBNOPER', 'Estado']);
    expect(cuadros[0].filas[0].slice(1, 5)).toEqual([String(r.res.total), String(r.res.invalidos), String(r.res.validos), String(r.res.ft)]);
    expect(cuadros[0].filas[0][6]).toBe('FUERA DE TOLERANCIA');
    expect(r.B.find(b => b.t === 'nota').texto).toMatch(/^Banda de ±7% de 120 V \(111\.6 a 128\.4 V\); fuera de tolerancia si el FEBNOPER supera el 5%\./);
    // TAP con tapón: el cálculo con el vecino (primario y placa) en la sección de la placa
    expect(r.vec.primario).toBeCloseTo(122 * r.vec.placaVecino / 120, 6);
    expect(r.vec.placa).toBeCloseTo(r.vec.primario * 120 / 110, 6);
    const i = r.B.findIndex(b => b.t === 'h' && b.texto === 'Posición del TAP en el DS111530');
    expect(i).toBeGreaterThan(r.B.findIndex(b => b.t === 'h' && b.texto === 'Placa técnica del DS111530'));
    expect(r.B[i + 1].texto).toContain('transformador vecino DS222');
    expect(r.B[i + 2]).toMatchObject({ t: 'formula' }); expect(r.B[i + 2].texto).toMatch(/^Tensión del primario = 122\.0 V × /);
    expect(r.B[i + 3].texto).toMatch(/ \/ 110\.0 V = /);
    expect(r.B[i + 4].texto).toContain(`TAP ${r.vec.pos}`);
    // Simulación: hoy y con el cambio, con sus números
    const sim = r.B.filter(b => b.t === 'p' && /Hoy /.test(b.texto)).map(b => b.texto).join(' ');
    expect(sim).toMatch(/Hoy el usuario tiene un FEBNOPER de 100\.00% y una tensión promedio mínima de 108\.0 V; con el cambio quedaría en 0\.00% y \d+\.\d V, dentro de los límites/);
  });

  test('memo CPT I: subtítulos por perfil, elegir qué va de cada punto, máximas y mínimas, y la tabla antes y después del TAP', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    const r = await page.evaluate(async ({ tUsuario, tTrafo }) => {
      const { leerTension } = await import('/js/domain/reclamo.js');
      const { analizarPunto, tapEstudio } = await import('/js/domain/estudio-bt.js');
      const { PLACAS_TAP } = await import('/js/domain/tap.js');
      const m = await import('/js/domain/memo-bt.js');
      const { defMemo } = await import('/js/graficas-word.js');
      const punto = (pid, rol, nombre, txt, extra = {}) => { const p = { pid, rol, nombre, fases: 2, urbanidad: 'URBANO', ...extra }; return { ...p, analisis: analizarPunto(leerTension(txt), p) }; };
      const armar = (incU, incT, simulacionMemo, actual = '1') => {
        const puntos = [punto('u', 'usuario', 'Usuario', tUsuario, { incluir: incU }), punto('t', 'transformador', 'DS111530', tTrafo, { kva: '50', incluir: incT })];
        const tap = { red: '23kv', placas: PLACAS_TAP['23kv'].v.map(String), actual };
        const ctx = { tipo: 'reclamo', est: { tap, trafoVerificado: 'DS111530', simulacionMemo }, puntos, rt: tapEstudio(puntos, tap), caso: { nc: '900200', codigo: 'RE192026777' } };
        return { ctx, puntos, B: m.anexosMemo(ctx) };
      };
      const def = armar();
      const elegido = armar({ flicker: false, tensionMin: true, corrienteMax: true }, { corrienteProm: false, tensionProm: false }, { graficas: false });
      const sinTap = armar(undefined, undefined, undefined, '');
      const gr = x => x.B.filter(b => b.g).map(b => `${b.g.pid}:${b.g.tipo}`);
      const tit = (x, pid) => x.B.filter(b => b.t === 'h' && b.nivel === 3).map(b => b.texto);
      const min = elegido.B.find(b => b.g?.tipo === 'tensionMin');
      const dMin = defMemo(min.g, elegido.puntos[0].analisis); const dMax = defMemo({ tipo: 'corrienteMax', etiqueta: 'X' }, elegido.puntos[0].analisis);
      const tablaAD = def.B.filter(b => b.t === 'tabla' && b.encabezado?.[0] === 'Tensión promedio');
      const rev = m.revisarMemo(sinTap.ctx, m.modeloMemo(sinTap.ctx, { fecha: '2026-09-23', codigoCPTI: 'X', firmantes: [] }));
      return { defecto: gr(def), elegido: gr(elegido), titDef: tit(def), titEl: tit(elegido), textoMin: elegido.B[elegido.B.indexOf(min) - 1].texto,
        dMin: [dMin.titulo, dMin.series.map(s => s.nombre)], dMax: [dMax.titulo, dMax.series.map(s => s.nombre)], tablaAD, sinTablaGraf: elegido.B.filter(b => b.g?.tipo === 'simulacion').length,
        avisos: rev.map(a => a.texto), defaults: m.CONTENIDO_PUNTO.filter(c => c.defecto).map(c => c.clave) };
    }, { tUsuario: txtBT({ u: () => 108 }), tTrafo: txtBT({ u: () => 110 }) });
    // Por defecto, lo de antes: tensión y corriente promedio, flicker y cargabilidad, y la simulación
    expect(r.defaults).toEqual(['tensionProm', 'corrienteProm', 'flicker', 'cargabilidad']);
    expect(r.defecto.filter(x => !x.endsWith('simulacion'))).toEqual(['u:tension', 'u:corriente', 'u:pst', 'u:demanda', 't:tension', 't:corriente', 't:pst', 't:cargabilidad']);
    expect(r.titDef.slice(0, 3)).toEqual(['Perfil de tensión', 'Perfil de corriente', 'Flicker']);
    // Lo elegido: sin flicker en el usuario, con mínimas y corrientes máximas; en el trafo sin promedios
    expect(r.elegido.filter(x => !x.endsWith('simulacion'))).toEqual(['u:tension', 'u:tensionMin', 'u:corriente', 'u:corrienteMax', 'u:demanda', 't:pst', 't:cargabilidad']);
    expect(r.titEl).toEqual(['Perfil de tensión', 'Perfil de corriente', 'Demanda', 'Flicker', 'Cargabilidad']);
    expect(r.textoMin).toMatch(/^Se presenta el perfil de tensiones mínimas en el usuario NC900200\. La tensión mínima registrada fue de \d+\.\d V en la fase [AB], bajo el límite de 111\.6 V\.$/);
    expect(r.dMin[0]).toMatch(/^PERFIL DE TENSIONES MÍNIMAS - NC900200$/); expect(r.dMin[1].slice(0, 2)).toEqual(['U1Min [V]', 'U2Min [V]']);
    expect(r.dMax).toEqual(['PERFIL DE CORRIENTES MÁXIMAS - X', ['I1Max [A]', 'I2Max [A]']]);
    // Simulación: sin gráficas si se quitan; la tabla antes y después por defecto
    expect(r.sinTablaGraf).toBe(0);
    expect(r.tablaAD).toHaveLength(2);
    expect(r.tablaAD[1].encabezado).toEqual(['Tensión promedio', 'U1 hoy', expect.stringMatching(/^U1 con TAP \d$/), 'U2 hoy', expect.stringMatching(/^U2 con TAP \d$/)]);
    expect(r.tablaAD[1].filas.map(f => f[0])).toEqual(['Máx', 'Prom', 'Mín', 'FEBNOPER']);
    expect(Number(r.tablaAD[1].filas[1][2])).toBeGreaterThan(Number(r.tablaAD[1].filas[1][1]));
    expect(r.tablaAD[1].filas[3][1]).toBe('100.00%'); expect(r.tablaAD[1].filas[3][2]).toBe('0.00%');
    // Sin TAP actual: la revisión dice qué falta para simular
    expect(r.avisos).toContain('El memo no lleva simulación del cambio de TAP: falta el TAP actual.');
  });

  test('usuario con arranques: desbalance con las corrientes promedio, pista de picos y su frase en el memo', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { analizarPunto, desbalance } = await import('/js/domain/estudio-bt.js');
      const { arranques, pistasMedicion } = await import('/js/domain/pistas.js');
      const m = await import('/js/domain/memo-bt.js');
      // 8 días cada 15 min; fase 1 con 2 A de promedio y picos de 30 A cada hora (con caída de la U mín en esos picos)
      const n = 768; const z = x => String(x).padStart(2, '0');
      const fechas = Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(2026, 10, 16) + i * 900000); return `${z(d.getUTCDate())}/${z(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:00`; });
      const pico = i => i % 4 === 0;
      const L = { n, inicio: fechas[0], fin: fechas[n - 1], fechas, t: fechas.map((_, i) => i * 15), PST: {}, S: null,
        U: { 1: { v: fechas.map(() => 115), max: fechas.map(() => 117), min: fechas.map((_, i) => (pico(i) ? 108 : 113)) }, 2: { v: fechas.map(() => 116), max: fechas.map(() => 118), min: fechas.map(() => 114) } },
        I: { 1: { v: fechas.map(() => 2), max: fechas.map((_, i) => (pico(i) ? 30 : 3)) }, 2: { v: fechas.map(() => 3.4), max: fechas.map(() => 8) } } };
      const pt = { pid: 'u', rol: 'usuario', nombre: 'Usuario', fases: 2, urbanidad: 'U' };
      const a = analizarPunto(L, pt);
      const ctx = { tipo: 'reclamo', est: {}, puntos: [{ ...pt, analisis: a }], caso: { nc: '900200' } };
      return { dMax: desbalance(a.I), dProm: desbalance(a.I, { base: 'prom' }), arr: arranques(L, { fases: ['1', '2'] }),
        pista: pistasMedicion(L, { fases: ['1', '2'], rol: 'usuario' }).pistas.find(x => x.clave === 'arranques'),
        recs: m.recomendacionesSugeridas(ctx).map(x => [x.clave, x.marcada]),
        corriente: m.anexosMemo(ctx).find(b => b.t === 'p' && b.texto.startsWith('Se presenta el perfil de corriente promedio')).texto };
    });
    // Desbalance: con las máximas 22 A; con los promedios 1.4 A (la base del usuario)
    expect(r.dMax.dif).toBeCloseTo(22, 6); expect(r.dProm.base).toBe('prom'); expect(r.dProm.dif).toBeCloseTo(1.4, 6); expect(r.dProm.faseAlta).toBe('2');
    // Arranques en la fase 1: 15 veces, picos en el 25 % y las 192 caídas coinciden
    expect(r.arr).toHaveLength(1);
    expect(r.arr[0]).toMatchObject({ fase: '1', max: 30, veces: 15, picos: 192, caidas: 192, coinciden: 192, causa: true });
    expect(r.pista.texto).toBe('La corriente máxima de la fase 1 (30.00 A) es 15 veces su promedio (2.00 A); hay picos en el 25 % de los intervalos. De los 192 intervalos con la tensión mínima de la fase 1 bajo el límite (111.6 V), 192 coinciden con esos picos: las caídas van con los arranques.');
    // Recomendaciones: balanceo (por 1.4 A de promedio) y revisar los arranques, las dos sin marcar
    expect(r.recs).toEqual(expect.arrayContaining([['usuario_balanceo', false], ['usuario_arranques', false]]));
    expect(r.corriente).toContain('Existe desbalance de carga entre las corrientes promedio, aproximadamente 1 A.');
    expect(r.corriente).toContain('La corriente máxima de la fase A es unas 15 veces su promedio, lo que indica picos cortos de corriente, como el arranque de un motor; 192 de los 192 intervalos con la tensión mínima bajo el límite coinciden con esos picos.');
  });

  test('memo CPT I: textos, fechas, correlativo y revisión (dominio, Fase 5)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/memo-bt.js');
      return {
        fecha: m.fechaMemo('2026-01-06'), limite: m.fechaLimiteSugerida('2026-01-06'), limiteTx: m.fechaLimiteTexto('2026-01-26'),
        codigo: m.codigoCPTI(4, 2026), sig: [m.siguienteCorrelativo({ 2026: 76 }, 2026), m.siguienteCorrelativo({ 2026: 76 }, 2027), m.siguienteCorrelativo({ 2026: 76 }, 2026, new Map([[77, 1], [78, 1], [80, 1]]))],
        leer: m.leerCodigoCPTI('cpt i-012-2026'),
        asuntos: [m.asuntoSugerido({ tipo: 'campana' }), m.asuntoSugerido({ tipo: 'reclamo', usuario: { dtft: 'FT' } }), m.asuntoSugerido({ tipo: 'reclamo', usuario: { dtft: 'DT', bajos: 3 } }), m.asuntoSugerido({ tipo: 'reclamo', usuario: { dtft: 'DT', bajos: 0 } })],
        marcada: [m.recomendacionMarcada({ clave: 'a' }, {}), m.recomendacionMarcada({ clave: 'a', marcada: false }, {}), m.recomendacionMarcada({ clave: 'a', marcada: false }, { quitar: { a: false } }), m.recomendacionMarcada({ clave: 'a' }, { quitar: { a: true } })],
        // Sin la posición del TAP: el trafo bien y el usuario en subtensión → validar y AUMENTAR 1 o 2 TAP (banda ±8 % rural)
        tapSinPosicion: m.recomendacionesSugeridas({ caso: {}, est: { trafoVerificado: 'DS1' }, puntos: [
          { pid: 'a', rol: 'transformador', nombre: 'DS1', analisis: { condicion: 'normal', altos: 0, bajos: 0, I: {}, tol: 0.08 } },
          { pid: 'b', rol: 'usuario', nombre: 'Usuario', analisis: { condicion: 'subtension', altos: 0, bajos: 5, I: {}, tol: 0.08 } }] }).map(x => x.texto),
        plazo: m.revisarMemo({ caso: {}, est: {}, puntos: [], limite: '2026-03-01' }, { fechaLimite: '2026-03-05', resumen: [], recomendaciones: [] }).map(a => a.texto),
      };
    });
    expect(r.fecha).toBe('06 de enero del 2026');
    expect(r.limite).toBe('2026-01-26'); // + 20 días
    expect(r.limiteTx).toBe('26/enero/2026');
    expect(r.codigo).toBe('CPT I-004-2026');
    expect(r.sig).toEqual([77, 1, 79]); // vuelve a 1 cada año y se salta los que ya tiene algún caso
    expect(r.leer).toEqual({ n: 12, anio: 2026 });
    expect(r.asuntos).toEqual(['ft', 'estudio', 'tendencia', 'estudio']);
    expect(r.marcada).toEqual([true, false, true, false]);
    expect(r.tapSinPosicion).toEqual(['Validar posición de TAP en el DS1', 'Regular TAP en el DS1, aumentar 1 o 2 TAP según la posición actual. Considerando una banda de regulación de ±8% la tensión nominal']);
    expect(r.plazo).toContain('La fecha límite (05/marzo/2026) pasa de los 90 días del caso (01/marzo/2026).');
  });

  test('TAP recomendado: el menor cambio que deja DT a todos los puntos (no el de menor FebNoPer) (Fase 2)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const t = await import('/js/domain/tap.js');
      const proy = { placas: [14400, 13800, 13200, 12870, 12540], actual: '4' };
      const f45 = t.factorTap(proy, '4', '5');
      // Un punto en 120 V ±7 %: 96 % de los registros en 110 V y 4 % en 108.5 V, TAP en 3
      const v = Array.from({ length: 100 }, (_, i) => (i < 4 ? 108.5 : 110));
      const punto = { nombre: 'Usuario', U: { 1: { v } }, nFases: 1, nominal: 120, tol: 0.07 };
      const p3 = { ...proy, actual: '3' };
      const rec = t.tapRecomendado([punto], p3);
      const comp = t.compararPosiciones(punto.U, 1, 120, 0.07, p3);
      // Un punto alto y otro bajo: ninguna posición deja DT a los dos
      const alto = { nombre: 'Trafo', U: { 1: { v: Array(100).fill(134) } }, nFases: 1, nominal: 120, tol: 0.07 };
      const bajo = { nombre: 'Usuario', U: { 1: { v: Array(100).fill(107) } }, nFases: 1, nominal: 120, tol: 0.07 };
      const nada = t.tapRecomendado([alto, bajo], p3);
      // Ya está bien: no se cambia
      const bien = t.tapRecomendado([{ ...punto, U: { 1: { v: Array(100).fill(120) } } }], p3);
      return {
        f45, cambio45: (f45 - 1) * 100,
        rec: [rec.recomendado.pos, Math.round(rec.recomendado.cambio * 100) / 100, Math.round(rec.recomendado.puntos[0].febNoPer * 10000) / 100],
        mejor: comp.find(x => x.mejor).pos, orden: rec.posiciones.map(x => x.pos),
        nada: [nada.recomendado, nada.motivo, nada.referencia?.pos], bien: bien.recomendado.pos,
      };
    });
    expect(r.f45).toBeCloseTo(12870 / 12540, 10);
    expect(r.cambio45).toBeCloseTo(2.63, 2); // el paso sale de las placas, no de un 2.5 % fijo
    expect(r.rec).toEqual(['4', 2.56, 4]); // +1 ya deja DT (4 %)…
    expect(r.mejor).toBe('5'); // …aunque +2 da menor FebNoPer
    expect(r.orden).toEqual(['3', '4', '2', '5', '1']); // la actual, luego ±1 (primero el de menor cambio real: +2.56 % antes que −4.35 %), ±2
    expect(r.nada[0]).toBeNull();
    expect(r.nada[1]).toBe('El TAP no resuelve: revisar distribución de carga o red');
    expect(r.nada[2]).toBeTruthy();
    expect(r.bien).toBe('3');
  });

  test('Graficar: proyección opcional con cambio de TAP (placas por red, medida en gris, resumen y todas las posiciones)', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) });
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    await expect(page.locator('.an-ver')).toContainText('6.94 %');
    // Apagada por defecto
    await expect(page.locator('#ar-tap-red')).toHaveCount(0);
    await verVista(page, 'TAP');
    await page.locator('#ar-tap-activo').check();
    // Red de 23 kV: placas predeterminadas
    await page.locator('#ar-tap-red').selectOption('23kv');
    await expect(page.locator('#ar-tap-placa-1')).toHaveValue('14400');
    await expect(page.locator('#ar-tap-placa-5')).toHaveValue('12540');
    await page.locator('#ar-tap-actual').selectOption('3');
    // Sin propuesta ya sale la tabla de todas las posiciones; la 2 es la de menor FebNoPer
    const tabla = page.locator('.tap-tabla');
    await expect(tabla.locator('tbody tr')).toHaveCount(5);
    await expect(tabla.locator('tr', { hasText: 'actual' })).toContainText('6.94 % FT');
    await expect(tabla.locator('tr.tap-mejor')).toContainText('13,800');
    await expect(tabla.locator('tr.tap-mejor')).toContainText('0.00 % DT');
    await expect(tabla.locator('tbody tr').first()).toContainText('FT'); // posición 1: baja demasiado
    // Propuesta 2: resumen proyectado DT y la gráfica con la medida y la proyectada
    await expect(page.locator('.tap-recomendado')).toContainText('Recomendado: menor cambio que deja DT');
    await page.locator('#ar-tap-propuesta').selectOption('2');
    const ver = page.locator('.tap-bloque .veredicto-dtft');
    await expect(ver).toContainText('DT');
    await expect(ver).toContainText('En TAP 2 (−4.35 %)');
    await expect(page.locator('[data-graf="tap"] path.graf-linea[stroke="#9aa5b4"], [data-graf="tap"] path.graf-linea[stroke="#c3cbd6"], [data-graf="tap"] path.graf-linea[stroke="#dde2e9"]')).toHaveCount(3);
    await expect(page.locator('.graf-titulo', { hasText: 'proyectada en TAP 2' })).toHaveCount(1);
    // La medición sigue igual (FT); la proyección no la cambia
    await expect(page.locator('.an-ver')).toContainText('6.94 %');
    // Red de 4.16 kV: placas del trafo de 2.4 kV (nominal monofásico 2400 en la posición 3)
    await page.locator('#ar-tap-red').selectOption('4.16kv');
    await expect(page.locator('#ar-tap-placa-3')).toHaveValue('2400');
    await expect(page.locator('#ar-tap-placa-2')).toHaveValue('2460');
    // Placa corregida a mano: si se borra la propuesta, la pide; al escribirla vuelve la proyección
    await page.locator('#ar-tap-placa-2').fill(''); await page.locator('#ar-tap-placa-2').press('Enter');
    await expect(page.locator('.tap-bloque')).toContainText('Escribe la placa de la posición propuesta');
    await page.locator('#ar-tap-placa-2').fill('2455'); await page.locator('#ar-tap-placa-2').press('Enter');
    await expect(page.locator('.tap-bloque .veredicto-dtft')).toContainText('En TAP 2');
    expect((await app.escrituras()).length).toBe(0);
  });

  test('Graficar: acepta el TXT del formato viejo de BT (X-Data, AVrmsAvg[Volts]) y saca tensión y corriente', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    // Datos inventados con el encabezado del equipo viejo; 2 días cada 15 minutos, una sola fase con tensión
    const enc = ['X-Data', ...['A', 'B', 'C'].flatMap(f => [`${f}VrmsMax[Volts]`, `${f}VrmsAvg[Volts]`, `${f}VrmsMin[Volts]`]),
      'AIrmsMax[Amps]', 'AIrmsAvg[Amps]', 'AImsMin[Amps]', 'BIrmsMax[Amps]', 'BIrmsAvg[Amps]', 'BIrmsMin[Amps]', 'CIrmsMax[Amps]', 'CIrmsAvg[Amps]', 'CIrmsMin[Amps]', '0.00'];
    const filas = Array.from({ length: 192 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 9, 1, 0, i * 15));
      const f = `${String(d.getUTCDate()).padStart(2, '0')}/10/2026 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:00`;
      return [f, 122, 120, 118, 0.3, 0.2, 0.1, 0.3, 0.2, 0.1, 6, 5, 4, 0, 0, 0, 0, 0, 0].join(',');
    });
    const txt = [enc.join(','), ...filas].join('\r\n');
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR1O2026105.txt', mimeType: 'text/plain', buffer: Buffer.from(txt) });
    await verVista(page, 'Datos');
    await expect(page.locator('.toast')).toHaveCount(0);
    await expect(page.locator('#ar-nominal')).toHaveValue('120');
    await expect(page.locator('.graf-periodo')).toContainText('192 registros');
    await expect(page.locator('.an-ver')).toContainText('DT0.00 %');
    const t = await page.evaluate(async () => { const v = await import('/js/views/analisis-reclamo.js'); const c = v.calculoReclamo(); return [c.d.U['1'].v[0], c.d.U['1'].max[0], c.d.I['1'].v[0]]; });
    expect(t).toEqual([120, 122, 5]);
    expect(errores).toEqual([]);
  });

  test('Graficar: solo con el TXT de 10 minutos también saca tensión, corriente y PST', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'DA1O2026011O00.txt', mimeType: 'text/plain', buffer: Buffer.from(txtArmonicos()) });
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    await expect(page.locator('.aviso-de10')).toContainText('tomados del TXT de 10 minutos');
    await expect(page.locator('.an-ver')).toContainText('DT0.00 %');
    await expect(page.locator('.graf-periodo')).toContainText('144 registros');
    const t = await page.evaluate(async () => { const v = await import('/js/views/analisis-reclamo.js'); const c = v.calculoReclamo(); return [c.d.U['1'].v[0], c.d.I['1'].v[0], c.d.PST['1'][0], c.d.S]; });
    expect(t).toEqual([13200, 50, 0.5, null]);
    // El Excel de tensión también sale
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel de tensión' }).click();
    expect((await descarga).suggestedFilename()).toBe('DA1O2026011O00_Graficas.xlsx');
    expect(errores).toEqual([]);
  });

  test('Graficar: recortar eligiendo en la tabla de registros (hora y voltajes) y bajar el TXT recortado', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) });
    await verVista(page, 'Datos');
    await page.getByRole('button', { name: 'Elegir en la tabla de registros' }).click();
    const rc = page.locator('.recorte-modal');
    await expect(rc).toContainText('Recortar CR192026100.txt');
    await expect(rc).toContainText('TXT completo144 registros01/09/2026 00:00 → 01/09/2026 23:50');
    await rc.locator('.tabla-recorte').first().locator('tr').nth(3).getByRole('button', { name: 'Empezar aquí' }).click();
    await rc.locator('.tabla-recorte').last().locator('tr', { hasText: '01/09/2026 23:30' }).getByRole('button', { name: 'Terminar aquí' }).click();
    await expect(rc.locator('.queda')).toContainText('140 registros01/09/2026 00:20 → 01/09/2026 23:30');
    // TXT recortado (mismo nombre, sin los registros quitados)
    const descarga = page.waitForEvent('download');
    await rc.getByRole('button', { name: 'Bajar TXT recortado' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('CR192026100.txt');
    const lineas = require('fs').readFileSync(await d.path(), 'utf8').split('\r\n');
    expect(lineas.length).toBe(141);
    expect(lineas[1].startsWith('01/09/2026 00:20:00')).toBe(true);
    // Aplicar: queda como el recorte desde/hasta de la medición
    await rc.getByRole('button', { name: 'Aplicar recorte y recalcular' }).click();
    await expect(rc).toHaveCount(0);
    await expect(page.locator('#ar-recorte-desde')).toHaveValue('2026-09-01T00:20');
    await expect(page.locator('#ar-recorte-hasta')).toHaveValue('2026-09-01T23:30');
    await expect(page.locator('.aviso-recorte')).toContainText('140 de 144 registros');
    // También se baja con el recorte ya aplicado, sin abrir la tabla
    const descarga2 = page.waitForEvent('download');
    await page.locator('.recorte-bloque').getByRole('button', { name: 'Bajar TXT recortado' }).click();
    const d2 = await descarga2;
    expect(d2.suggestedFilename()).toBe('CR192026100.txt');
    expect(require('fs').readFileSync(await d2.path(), 'utf8').split('\r\n').length).toBe(141);
    // Al volver a abrir la tabla, sigue marcado donde empieza y termina
    await page.getByRole('button', { name: 'Elegir en la tabla de registros' }).click();
    await expect(page.locator('#rc-ini')).toHaveValue('2');
    await expect(page.locator('#rc-fin')).toHaveValue('2');
    expect(errores).toEqual([]);
  });

  test('Graficar: medición de BT proyectada a MT con multiplicador: la app pregunta y corrige la cargabilidad', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension({ stotal: true })) });
    await verVista(page, 'Datos');
    await page.locator('#ar-kva').fill('100'); await page.locator('#ar-kva').press('Tab');
    const carga = () => page.evaluate(async () => (await import('/js/views/analisis-reclamo.js')).calculoReclamo().t.carga.max);
    // Tensión en 13200 V con STOTAL: pregunta y avisa que la carga es 4 veces el trafo. El multiplicador no se deduce
    // del TXT: sin la relación del TP escrita va vacío y lo pide
    const pregunta = page.locator('.carga-pregunta');
    await expect(pregunta).toContainText('¿Se midió en BT con multiplicador de tensión?');
    await expect(pregunta).toContainText('400.0 kVA, 4.0 veces el trafo de 100 kVA');
    await expect(page.locator('#ar-carga-factor')).toHaveValue('');
    await pregunta.getByRole('button', { name: 'Sí, corregir la cargabilidad' }).click();
    await expect(page.locator('.toast')).toContainText('Escribe el multiplicador con que se programó el equipo');
    // Con la relación del TP escrita, la propone
    await page.locator('#ar-relv').fill('13200/240'); await page.locator('#ar-relv').press('Tab');
    await expect(page.locator('#ar-carga-factor')).toHaveValue('13200/240');
    expect(await carga()).toBe(400);
    await pregunta.getByRole('button', { name: 'Sí, corregir la cargabilidad' }).click();
    await expect(pregunta).toHaveCount(0);
    await expect(page.locator('.carga-nota')).toContainText('STOTAL dividida entre 55 (13200/240)');
    expect(await carga()).toBeCloseTo(400 / 55, 6);
    const u = await page.evaluate(async () => (await import('/js/views/analisis-reclamo.js')).calculoReclamo().d.U['1'].v.at(-1));
    expect(u).toBe(13200); // la tensión no cambia
    // Quitar la corrección: vuelve a preguntar; "No, es MT real" la deja como viene y no pregunta más
    await page.locator('.carga-nota').getByRole('button', { name: 'Quitar la corrección' }).click();
    await expect(pregunta).toHaveCount(1);
    await pregunta.getByRole('button', { name: 'No, es MT real' }).click();
    await expect(pregunta).toHaveCount(0);
    expect(await carga()).toBe(400);
    // Con el multiplicador revertido, la STOTAL también se divide (y no se pregunta)
    await page.locator('#ar-revertir').fill('13200/240'); await page.locator('#ar-revertir').press('Tab');
    expect(await carga()).toBeCloseTo(400 / 55, 6);
    await expect(page.locator('.carga-nota')).toContainText('el multiplicador de tensión está revertido');
    expect(errores).toEqual([]);
  });

  test('Graficar: revertir un multiplicador para trabajar con la tensión del secundario (y proyectar el TAP con ella)', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) });
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    // Medido en MT (13200): con 13200/240 se divide entre 55 → 240 V en BT, la red pasa a BT y la nominal a 240
    await page.locator('#ar-revertir').fill('13200/240'); await page.locator('#ar-revertir').press('Tab');
    await expect(page.locator('#ar-nominal')).toHaveValue('240');
    await expect(page.locator('#ar-red')).toHaveValue('urbano_bt');
    await expect(page.locator('.aviso-revertida')).toContainText('dividida entre 55');
    const u = await page.evaluate(async () => { const v = await import('/js/views/analisis-reclamo.js'); const c = v.calculoReclamo(); return [c.d.U['1'].v.at(-1), c.d.U['1'].max.at(-1), c.d.I['1'].v.at(-1)]; });
    expect(u[0]).toBeCloseTo(240, 6); expect(u[1]).toBeCloseTo(13250 / 55, 6); expect(u[2]).toBe(50); // la corriente no cambia
    // Proyección de TAP con la tensión de BT
    await verVista(page, 'TAP');
    await page.locator('#ar-tap-activo').check();
    await page.locator('#ar-tap-red').selectOption('13.2kv');
    await page.locator('#ar-tap-actual').selectOption('3'); await page.locator('#ar-tap-propuesta').selectOption('2');
    await expect(page.locator('.tap-bloque')).toContainText('En TAP 2');
    const proy = await page.evaluate(async () => { const v = await import('/js/views/analisis-reclamo.js'); const t = await import('/js/domain/tap.js'); const c = v.calculoReclamo(); return c.d.U['1'].v.at(-1) * t.factorTap(c ? (await import('/js/state.js')).state.graficar.params.tapProy : null); });
    expect(proy).toBeCloseTo(240 * 7620 / 7810, 4);
    // Vacío: vuelve a la medición tal cual (MT)
    await verVista(page, 'Datos');
    await page.locator('#ar-revertir').fill(''); await page.locator('#ar-revertir').press('Tab');
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    await expect(page.locator('#ar-red')).toHaveValue('urbano_mt');
    await expect(page.locator('.aviso-revertida')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('Graficar: proyectar al primario con un multiplicador: máximos, promedio y mínimos en tabla, gráficas y Excel', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) });
    await verVista(page, 'Datos');
    // Medición en BT (240 V): se revierte 13200/240 y se proyecta al primario con la misma relación
    await page.locator('#ar-revertir').fill('13200/240'); await page.locator('#ar-revertir').press('Tab');
    await expect(page.locator('#ar-nominal')).toHaveValue('240');
    await expect(page.locator('.tabla-primario')).toHaveCount(0);
    await page.locator('#ar-primario').fill('abc'); await page.locator('#ar-primario').press('Tab');
    await expect(page.locator('.bloque-primario')).toContainText('Escribe el multiplicador como 13200/240');
    await page.locator('#ar-primario').fill('13200/240'); await page.locator('#ar-primario').press('Tab');
    await expect(page.locator('.bloque-primario')).toContainText('Factor: × 55');
    // Nominal del primario: se propone la estándar más cercana (13200) y la tolerancia es la de MT urbano (±6 %)
    await expect(page.locator('#ar-primario-nominal')).toHaveValue('13200');
    await expect(page.locator('.bloque-primario')).toContainText('tolerancia de MT, urbano ±6 % (12,408 a 13,992 V)');
    // Análisis como si fuera la medición: 10 de 144 registros sobre 13,992 V → FebNoPer 6.94 %, FT
    await expect(page.locator('.an-ver')).toContainText('Primario: FT 6.94 %');
    await verVista(page, 'Medición');
    await expect(page.locator('.primario-analisis')).toContainText('10 de 144 válidos');
    await verVista(page, 'Datos');
    await page.locator('#ar-primario-nominal').fill('13800'); await page.locator('#ar-primario-nominal').press('Tab');
    await expect(page.locator('#ar-primario-nominal')).toHaveValue('13800');
    await expect(page.locator('.bloque-primario')).toContainText('(12,972 a 14,628 V)');
    await expect(page.locator('.an-ver')).toContainText('Primario: DT 0.00 %'); // con 13800 todo queda en la banda
    await page.locator('#ar-primario-nominal').fill(''); await page.locator('#ar-primario-nominal').press('Tab');
    await expect(page.locator('#ar-primario-nominal')).toHaveValue('13200');
    // Fase 1: el mayor de los máximos 14306 V, el promedio 13273 V y el menor de los mínimos 13150 V (la medición de MT)
    const P = await page.evaluate(async () => {
      const v = await import('/js/views/analisis-reclamo.js'); const r = await import('/js/domain/reclamo.js');
      const c = v.calculoReclamo(); const p = r.proyeccionPrimario(c.d, c.t, c.t.fases, 55); return p.est['1'];
    });
    expect(P.max).toBeCloseTo(14306, 6); expect(P.prom).toBeCloseTo(13273.3333, 3); expect(P.min).toBeCloseTo(13150, 6);
    await verVista(page, 'Medición');
    const fila = n => page.locator('.tabla-primario tbody tr').nth(n).locator('td').nth(1);
    await expect(fila(0)).toHaveText(/14.306/); await expect(fila(1)).toHaveText(/13.273/); await expect(fila(2)).toHaveText(/13.150/);
    await expect(page.locator('[data-graf="up"]')).toHaveCount(1);
    await expect(page.locator('[data-graf="up"] .graf-sombra')).toHaveCount(3);
    // Excel de tensión: una hoja por promedio, máximos y mínimos en el primario
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel de tensión' }).click();
    const XLSX = require('xlsx');
    const libro = XLSX.readFile(await (await descarga).path());
    expect(libro.SheetNames).toEqual(expect.arrayContaining(['Primario promedio', 'Primario máxima', 'Primario mínima']));
    const hoja = XLSX.utils.sheet_to_json(libro.Sheets['Primario promedio'], { header: 1, defval: '' });
    expect(hoja[0][1]).toBe('U1 primario [V]');
    expect(hoja[144][1]).toBeCloseTo(13200, 3);
    const celdas = hoja.flat();
    expect(celdas).toContain('RESUMEN DE MEDICIÓN EN EL PRIMARIO');
    expect(celdas).toContain('FUERA DE TOLERANCIA');
    // Trafo monofásico 120/240 (un hilo en el primario): primario = (U1 + U2) × relación de placa, una sola curva
    await verVista(page, 'Datos');
    await page.locator('#ar-primario-hilo').check();
    await page.locator('#ar-primario').fill('7620/240'); await page.locator('#ar-primario').press('Tab');
    await expect(page.locator('#ar-primario-nominal')).toHaveValue('13200'); // (241 + 241) × 31.75 ≈ 15,300: la más cercana de la lista
    const hilo = await page.evaluate(async () => {
      const v = await import('/js/views/analisis-reclamo.js'); const r = await import('/js/domain/reclamo.js');
      const c = v.calculoReclamo(); const P = r.proyeccionPrimario(c.d, c.t, c.t.fases, 7620 / 240, { unHilo: true });
      const suma = c.d.U['1'].v.map((x, i) => (x + c.d.U['2'].v[i]) * 7620 / 240);
      return { est: P.est.P, prom: suma.reduce((a, b) => a + b, 0) / suma.length, max: Math.max(...c.d.U['1'].max.map((x, i) => (x + c.d.U['2'].max[i]) * 7620 / 240)), claves: Object.keys(P.U) };
    });
    expect(hilo.claves).toEqual(['P']);
    expect(hilo.est.prom).toBeCloseTo(hilo.prom, 6); expect(hilo.est.max).toBeCloseTo(hilo.max, 6);
    await verVista(page, 'Medición');
    await expect(page.locator('.tabla-primario thead')).toContainText('Primario');
    await expect(page.locator('.tabla-primario thead')).not.toContainText('U2');
    await expect(page.locator('[data-graf="up"] .graf-linea')).toHaveCount(1);
    const desc2 = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel de tensión' }).click();
    const libro2 = XLSX.readFile(await (await desc2).path());
    expect(XLSX.utils.sheet_to_json(libro2.Sheets['Primario promedio'], { header: 1, defval: '' })[0].slice(0, 3)).toEqual(['Fecha/Hora', 'U primario [V]', expect.anything()]);
    await verVista(page, 'Datos');
    await page.locator('#ar-primario-hilo').uncheck();
    // Vacío: sin proyección
    await page.locator('#ar-primario').fill(''); await page.locator('#ar-primario').press('Tab');
    await verVista(page, 'Medición');
    await expect(page.locator('.tabla-primario')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('medición que se valida en el primario: su DT/FT es el que cuenta (arriba, guardado en el reclamo e informe)', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.locator('.cft-sigue').getByRole('button', { name: 'Analizar TXT' }).click();
    await page.locator('.graf-modal input[type=file]').setInputFiles([{ name: 'RE192026456.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) }]);
    await verVista(page, 'Datos');
    const modal = page.locator('.graf-modal');
    // Medido en el secundario (1 a 1): 240 V urbano BT ±7 % → FT 6.94 %
    await page.locator('#ar-revertir').fill('13200/240'); await page.locator('#ar-revertir').press('Tab');
    await page.locator('#ar-red').selectOption('urbano_bt');
    await expect(modal.locator('.an-ver')).toContainText('FT6.94 %');
    // En el primario con nominal 13,800 V y ±6 % de MT queda DT
    await page.locator('#ar-primario').fill('13200/240'); await page.locator('#ar-primario').press('Tab');
    await page.locator('#ar-primario-nominal').fill('13800'); await page.locator('#ar-primario-nominal').press('Tab');
    await expect(modal.locator('.an-ver')).toContainText('Primario: DT 0.00 %');
    await expect(modal.locator('.an-ver')).toContainText('Evaluado en la medición');
    await page.locator('#ar-primario-valida').check();
    await expect(modal.locator('.an-ver')).toContainText('DT0.00 %');
    await expect(modal.locator('.an-ver')).toContainText('Evaluado en el primario, 13,800 V ±6 %');
    await expect(modal.locator('.an-ver')).toContainText('Secundario: FT 6.94 %');
    await verVista(page, 'Medición');
    await expect(modal.locator('.primario-analisis')).toContainText('Es el que cuenta');
    // El informe concluye con el primario
    const concl = await page.evaluate(async () => {
      const v = await import('/js/views/analisis-reclamo.js'); const inf = await import('/js/domain/informe.js'); const { state } = await import('/js/state.js');
      const a = state.analisisReclamo; const c = v.calculoReclamo(a);
      const b = inf.borradorInforme({ params: a.params, d: c.d, t: c.t, arm: c.arm, hoy: '2026-09-23', primario: c.cuentaPrimario ? c.primario : null });
      return b.filter(x => x.t === 'h' || x.t === 'tabla').map(x => x.texto || (x.filas || []).map(f => f.join(' | ')).join(' / ')).join('\n');
    });
    expect(concl).toContain('Resultados proyectados al primario');
    expect(concl).toContain('Regulación de tensión (proyectada al primario)');
    // Se guarda el del primario: el reclamo no pasa a FT
    await modal.getByRole('button', { name: 'Guardar en el reclamo' }).click();
    await expect(page.locator('.toast')).toContainText('Análisis guardado');
    const guardado = (await app.escrituras()).find(([, ruta, v]) => ruta === 'analizadores/r9' && v?.analisisReclamo)[2].analisisReclamo;
    expect(guardado.resultado.tension).toMatchObject({ estado: 'DENTRO DE TOLERANCIA', febNoPer: 0, evaluadoEn: 'primario', secundario: { estado: 'FUERA DE TOLERANCIA' } });
    expect(guardado.params).toMatchObject({ primarioV: '13200/240', primarioNominal: '13800', primarioValida: true });
    await page.locator('.back-btn').click();
    await expect(page.locator('.exp-medicion')).toContainText('dentro de tolerancia');
  });

  test('al cambiar un dato en el análisis del reclamo la pantalla se queda donde estaba (no se va hacia arriba)', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.locator('.cft-sigue').getByRole('button', { name: /Analizar TXT|Ver análisis/ }).first().click();
    await page.locator('.graf-modal input[type=file]').setInputFiles([{ name: 'RE192026456.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) }]);
    await verVista(page, 'Datos');
    await page.locator('#ar-primario').scrollIntoViewIfNeeded();
    const antes = await page.evaluate(() => scrollY);
    expect(antes).toBeGreaterThan(500);
    await page.locator('#ar-primario').fill('13200/240'); await page.locator('#ar-primario').press('Tab');
    await expect(page.locator('.bloque-primario')).toContainText('Factor: × 55');
    expect(Math.abs((await page.evaluate(() => scrollY)) - antes)).toBeLessThan(5);
  });

  test('cortes, huecos, horas en que falla y día típico a partir de una medición', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const c = await import('/js/domain/cortes.js');
      // 8 días cada 15 min desde el lunes 31/08/2026: 120 V; de 18:00 a 19:59 la fase 1 baja a 108 V de lunes a viernes
      const n = 8 * 96; const t = Array.from({ length: n }, (_, i) => i * 15); const dia = i => Math.floor(i / 96); const h = i => Math.floor((i % 96) / 4);
      const v1 = t.map((_, i) => (h(i) >= 18 && h(i) < 20 && dia(i) % 7 < 5 ? 108 : 120)); const v2 = t.map(() => 121);
      const m1 = v1.map(x => x - 2); const m2 = v2.map(x => x - 2); const im = t.map(() => 8);
      for (let i = 100; i < 104; i++) { v1[i] = 0; v2[i] = 0; m1[i] = 0; m2[i] = 0; } // corte de 1 h
      m1[99] = 20; im[104] = 40; // la mínima pegada al corte es del corte; al volver, el pico
      v2[200] = 10; v2[201] = 10; m2[200] = 0; m2[201] = 0; // la fase 2 sola, 30 min
      m1[300] = 60; // hueco
      const s = { inicio: '31/08/2026 00:00:00', t, U: { 1: { v: v1, min: m1, max: v1 }, 2: { v: v2, min: m2, max: v2 } }, I: { 1: { v: t.map(() => 5), max: im }, 2: { v: t.map(() => 5), max: t.map(() => 6) } } };
      const p = { fases: ['1', '2'], nominal: 120, tol: 0.07 };
      const ev = c.eventosTension(s, p); const est = c.estadoRegistros(s, p); const dias = c.diasMedicion(s, est);
      // El mismo TXT con una hora que falta
      const q = [...Array(n).keys()].filter(i => i < 400 || i >= 404); const cortar = a => q.map(i => a[i]);
      const s2 = { inicio: s.inicio, t: cortar(t), U: { 1: { v: cortar(v1) } }, I: {} };
      const tip = c.diaTipico(s, { u: v1 }, est);
      return {
        ev: ev.map(e => [e.tipo, e.ini, e.minutos, e.fases.join(''), e.antes, e.volver, e.minima, e.pico]), res: c.resumenEventos(s, ev, p), frase: c.fraseHoras(dias, 15), nada: c.fraseHoras(c.diasMedicion(s, est.map(() => 'd')), 15),
        dias: dias.map(d => [d.etiqueta, d.n, d.fuera, d.corte]), hora: dias[0].horas[18], salto: c.eventosTension(s2, { fases: ['1'], nominal: 120 }).filter(e => e.tipo === 'registro').map(e => [e.desde, e.minutos]),
        sinNominal: c.eventosTension(s, { ...p, nominal: 0 }), tip: [tip.dias, tip.t.length, tip.series.u.min[72], tip.series.u.max[72], tip.series.u.v[0]], dur: [c.duracion(45), c.duracion(60), c.duracion(135)], paso: c.pasoDe(t),
      };
    });
    expect(r.ev).toEqual([['total', 100, 60, '12', 120.5, 120.5, 0, 40], ['fase', 200, 30, '2', 121, 121, 0, 8], ['hueco', 300, 15, '1', 120, 120, 60, 8]]);
    expect(r.res).toMatchObject({ totales: 1, fase: 1, huecos: 1, saltos: 0, minutosSin: 90 });
    expect(r.res.conTension).toBeCloseTo(1 - 6 / 768, 9);
    expect(r.frase).toEqual({ principal: 'De 18:00 a 20:00, 6 de 8 días.', detalle: 'Entre semana es peor.' });
    expect(r.nada).toBe(null);
    expect(r.dias[0]).toEqual(['lun 31', 96, 8, 0]); expect(r.dias[1]).toEqual(['mar 1', 96, 8, 4]); expect(r.dias.length).toBe(8);
    expect(r.hora).toEqual({ n: 4, fuera: 4, corte: 0 });
    expect(r.salto).toEqual([[400 * 15, 60]]);
    expect(r.sinNominal).toEqual([]);
    expect(r.tip).toEqual([8, 96, 108, 120, 120]);
    expect(r.dur).toEqual(['45 min', '1 h', '2 h 15 min']); expect(r.paso).toBe(15);
  });

  test('Graficar: con cortes la tensión llega a 0 y la vista Cortes los lista y los acerca', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    // Corte de 1 h en las tres fases: registros 60 a 65 (cada 10 min, desde las 10:00)
    const lineas = txtTension().split('\r\n');
    for (let i = 60; i < 66; i++) { const f = lineas[i + 1].split(','); for (let k = 1; k <= 9; k++) f[k] = 0; lineas[i + 1] = f.join(','); }
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(lineas.join('\r\n')) });
    const u = page.locator('[data-graf="u"]');
    await expect(u.locator('.graf-franja0')).toHaveCount(1);
    await expect(u.locator('.graf-corte-l')).toContainText('1 h');
    // La tabla no toma el corte como tensión mínima
    await expect(page.locator('.an-tension tr', { hasText: 'Mínima' })).toContainText('13,150');
    await page.getByRole('button', { name: 'Sin cortes' }).click();
    await expect(u.locator('.graf-franja0')).toHaveCount(0);
    await page.getByRole('button', { name: 'Con cortes' }).click();
    await expect(u.locator('.graf-franja0')).toHaveCount(1);
    await verVista(page, 'Cortes');
    const ev = page.locator('.md-lista .md-e:not(.md-et)');
    await expect(ev).toHaveCount(1);
    await expect(ev).toContainText('Corte total'); await expect(ev).toContainText('mar 1, 10:00 a 10:50'); await expect(ev).toContainText('Las tres fases');
    await expect(page.locator('.md-nums')).toContainText('1 h');
    await expect(page.locator('.md-cerca [data-graf="ev-u"] .graf-linea')).toHaveCount(3);
    await expect(page.locator('.md-cerca')).toContainText('Escala desde 0 V');
    // Las horas que fallan (los 10 primeros registros) y el salto a Datos
    await verVista(page, 'Medición');
    await expect(page.locator('.md-horas')).toContainText('De 00:00 a 02:00');
    await expect(page.locator('.md-h.cx')).toHaveCount(2); // la hora sin tensión y su leyenda
    await page.getByRole('button', { name: 'Datos y archivos' }).click();
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    expect((await app.escrituras()).length).toBe(0);
  });

  test('máximos y mínimos: DT con 0 % avisa de muchos mínimos bajos y la gráfica se separa en tres (reclamos, Graficar y campaña)', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // El promedio queda siempre dentro; la mínima baja del límite (111.6 V) en 36 de 144 registros
    const lineas = txtBT().split('\r\n'); const enc = lineas[0].split(','); const k = enc.indexOf('U1Min [V]');
    const txt = [lineas[0], ...lineas.slice(1).map((l, i) => { const f = l.split(','); if (i < 36) f[k] = i === 7 ? '103.4' : '108'; return f.join(','); })].join('\r\n');
    await page.evaluate(t => { abrirAnalisisReclamo('r9'); cargarTXTReclamo([{ nombre: 'RE192026456.txt', texto: t }]); }, txt);
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); Object.assign(state.analisisReclamo.params, { fases: 2, nominal: '120', red: 'urbano_bt' }); (await import('/js/views/render.js')).render(); });
    const ver = page.locator('.an-ver');
    await expect(ver).toContainText('DT0.00 %');
    await expect(ver.locator('[data-ext="min"]')).toHaveText('Mínimos25 %'); await expect(ver.locator('[data-ext="min"]')).toHaveClass('mal');
    await expect(ver.locator('[data-ext="max"]')).toHaveText('Máximos0 %'); await expect(ver.locator('[data-ext="v"]')).toHaveText('Promedio0 %');
    await expect(ver.locator('.md-ext-av')).toHaveText(['Muchos mínimos bajos: 36 de 144 registros bajo 111.6 V']);
    // Juntos: la de las sombras; separados: una gráfica por cada una, con lo que quedó fuera
    const titulos = page.locator('[data-gt="an"] .graf-titulo b');
    await expect(titulos.first()).toHaveText('Tensión'); await expect(page.locator('[data-gt="an"] .graf-bloque').first().locator('.graf-sombra')).toHaveCount(2);
    await page.getByRole('button', { name: 'Separados' }).click();
    await expect(titulos).toContainText(['Máximos de tensión', 'Promedio de tensión', 'Mínimos de tensión', 'Corriente']);
    const minimos = page.locator('[data-gt="an"] .graf-bloque').nth(2);
    await expect(minimos).toContainText('25 % bajo el límite'); await expect(minimos).toContainText('103.4 V'); await expect(minimos.locator('.graf-fuera')).toHaveCount(1); await expect(minimos.locator('.graf-sombra')).toHaveCount(0);
    // El cursor lee las tres en una sola línea por fase
    await minimos.scrollIntoViewIfNeeded(); const q = await minimos.locator('.graf-area').boundingBox(); await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2);
    await expect(page.locator('[data-gt="an"] .graf-tooltip')).toContainText('120.0 V, 30.0 A fase 1máx 121.0 V, mín 119.0 V, pico 50.0 A');
    await page.getByRole('button', { name: 'Juntos' }).click();
    await expect(titulos.first()).toHaveText('Tensión');
    // La corriente se separa aparte: la máxima y el promedio, cada una en su gráfica; la tensión no cambia
    await expect(titulos).toContainText(['Tensión', 'Corriente']); await page.getByRole('button', { name: 'Separadas' }).click();
    await expect(titulos).toContainText(['Tensión', 'Corriente máxima', 'Corriente promedio']);
    const iMax = page.locator('[data-gt="an"] [data-graf="imax"]'); const iProm = page.locator('[data-gt="an"] [data-graf="iv"]');
    await expect(iMax.locator('.graf-sombra')).toHaveCount(0); await expect(iProm.locator('.graf-sombra')).toHaveCount(0); await expect(page.locator('[data-gt="an"]')).toContainText('la mayor, 50.0 A'); await expect(page.locator('[data-gt="an"]')).toContainText('la mayor, 30.0 A');
    await iMax.scrollIntoViewIfNeeded(); const qi = await iMax.locator('.graf-ejes').boundingBox(); await page.mouse.move(qi.x + qi.width / 2, qi.y + qi.height / 2);
    await expect(page.locator('[data-gt="an"] .graf-tooltip')).toContainText('120.0 V, 30.0 A fase 1'); await expect(page.locator('[data-gt="an"] .graf-tooltip')).toContainText('pico 50.0 A');
    await page.getByRole('button', { name: 'Juntas' }).click(); await expect(iMax).toHaveCount(0);
    // Sin columnas de máximos y mínimos no hay nada que separar
    const r = await page.evaluate(async () => {
      const { extremosTension } = await import('/js/domain/reclamo.js'); const v = [120, 129, 110, 50];
      const x = extremosTension({ 1: { v, max: [129, 130, 111, 60], min: [119, 120, 0, 40] } }, ['1'], 120, 0.07); const y = extremosTension({ 1: { v, max: [...v], min: null } }, ['1'], 120, 0.07);
      return { validos: x.validos, max: [x.max.fuera, x.max.peor.v, x.max.estados.join('')], v: [x.v.fuera, x.v.estados.join('')], min: [x.min.fuera, x.min.estados.join('')], sin: [y.max, y.min], nada: extremosTension({ 1: { v } }, ['1'], 0, 0.07) };
    });
    expect(r).toEqual({ validos: 3, max: [2, 130, 'ffdx'], v: [2, 'dffx'], min: [0, 'dddx'], sin: [null, null], nada: null }); // los huecos (0 V) no cuentan como mínimo bajo
    // Campaña: las mismas barras y el mismo interruptor
    await app.ejecutar(() => cerrarAnalisisReclamo());
    await page.evaluate(async t => {
      const { state } = await import('/js/state.js'); const { extraerSeries } = await import('/js/domain/series.js'); const clave = Object.keys(state.campanas)[0] || 'x';
      state.graficas = { clave, id: 'x', datos: { ...extraerSeries(t), nominal: 120, tolerancia: 0.07 } }; (await import('/js/views/render.js')).render();
    }, txt);
    await expect(page.locator('.an-camp .md-ext-av')).toContainText('Muchos mínimos bajos: 36 de 144');
    await page.locator('.an-camp').getByRole('button', { name: 'Separados' }).click();
    await expect(page.locator('[data-gt="camp"] .graf-titulo b')).toContainText(['Máximos de tensión', 'Promedio de tensión', 'Mínimos de tensión']);
    await page.locator('.an-camp').getByRole('button', { name: 'Separadas' }).click();
    await expect(page.locator('[data-gt="camp"] .graf-titulo b')).toContainText(['Mínimos de tensión', 'Corriente máxima', 'Corriente promedio']);
  });

  test('análisis del reclamo: salir con cambios sin guardar pregunta antes; al guardar ya no', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.locator('.cft-sigue').getByRole('button', { name: 'Analizar TXT' }).click();
    await page.locator('.graf-modal input[type=file]').setInputFiles([{ name: 'RE192026456.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) }]);
    await expect(page.locator('.an-ver')).toBeVisible();
    // Responde que no a la pregunta y anota lo que dice
    await page.evaluate(() => { window.preguntas = []; window.confirm = t => { window.preguntas.push(t); return false; }; });
    const preguntas = () => page.evaluate(() => window.preguntas);
    await page.locator('.back-btn').click();
    expect(await preguntas()).toEqual(['El análisis tiene cambios sin guardar. ¿Salir sin guardarlos?']);
    await expect(page.locator('.an-ver')).toBeVisible();
    await nav(page, 'Inicio'); // cambiar de pestaña también pregunta
    expect((await preguntas()).length).toBe(2);
    await expect(page.locator('.an-ver')).toBeVisible();
    await page.getByRole('button', { name: 'Guardar en el reclamo' }).click();
    await expect(page.locator('.toast')).toContainText('Análisis guardado');
    await page.locator('.back-btn').click();
    await expect(page.locator('.exp-medicion')).toContainText('FebNoPer 6.94 %');
    expect((await preguntas()).length).toBe(2);
  });

  test('Graficar: recortar la medición a un tramo (por fechas o el tramo acercado) y quitar el recorte', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    // 144 registros de 10 min desde el 01/09/2026 00:00; los 10 primeros fuera de tolerancia (13200 × 1.08)
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension()) });
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-recorte-desde')).toHaveAttribute('min', '2026-09-01T00:00');
    const calc = () => page.evaluate(async () => { const v = await import('/js/views/analisis-reclamo.js'); const c = v.calculoReclamo(); return { n: c.d.n, inicio: c.d.inicio, fin: c.d.fin, max: Math.max(...c.d.U['1'].v), feb: c.t.febNoPer ?? c.t.febnoper ?? null }; });
    // Desde las 02:00: sin los registros altos
    await page.locator('#ar-recorte-desde').fill('2026-09-01T02:00'); await page.locator('#ar-recorte-desde').dispatchEvent('change');
    let c = await calc();
    expect(c.n).toBe(132); expect(c.inicio).toBe('01/09/2026 02:00:00'); expect(c.max).toBe(13200);
    await expect(page.locator('.aviso-recorte')).toContainText('132 de 144 registros');
    await expect(page.locator('.aviso-recorte')).toContainText('menos de 7 días');
    // Hasta las 05:00
    await page.locator('#ar-recorte-hasta').fill('2026-09-01T05:00'); await page.locator('#ar-recorte-hasta').dispatchEvent('change');
    c = await calc(); expect(c.n).toBe(19); expect(c.fin).toBe('01/09/2026 05:00:00');
    // Quitar el recorte: la medición completa
    await page.getByRole('button', { name: 'Quitar recorte' }).click();
    c = await calc(); expect(c.n).toBe(144);
    await expect(page.locator('.aviso-recorte')).toHaveCount(0);
    // Acercar la gráfica (de 60 a 120 min) y usar ese tramo
    await page.evaluate(() => setZoomReclamo(60, 120));
    await page.getByRole('button', { name: 'Usar el tramo que estoy viendo' }).click();
    await expect(page.locator('#ar-recorte-desde')).toHaveValue('2026-09-01T01:00');
    await expect(page.locator('#ar-recorte-hasta')).toHaveValue('2026-09-01T02:00');
    c = await calc(); expect(c.n).toBe(7);
    expect(errores).toEqual([]);
  });

  test('Graficar: subir un TXT en la pestaña rápida muestra DT o FT sin guardar nada', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Graficar');
    await page.locator('.graf-pagina input[type=file]').setInputFiles({ name: 'CR192026100.txt', mimeType: 'text/plain', buffer: Buffer.from(txtTension({ stotal: true })) });
    await verVista(page, 'Datos');
    await expect(page.locator('#ar-nominal')).toHaveValue('13200');
    // FebNoPer por fase como dato y cargabilidad en % de la capacidad (STOTAL 400 kVA de 500 kVA)
    await page.locator('#ar-kva').fill('500'); await page.locator('#ar-kva').press('Enter');
    await verVista(page, 'Medición');
    await expect(page.locator('.an-tension tr', { hasText: 'FebNoPer' })).toContainText('6.94 %');
    await expect(page.locator('.an-dato', { hasText: 'Fuera de tolerancia' })).toContainText('10');
    await expect(page.locator('.an-dato', { hasText: 'Carga máxima' })).toContainText('400.0 kVA, 80.0 %');
    await page.locator('.an-mas summary').click();
    await expect(page.locator('.an-carga')).toContainText('80.0 %');
    await expect(page.locator('.an-ver')).toContainText('FT6.94 %');
    await verVista(page, 'Datos');
    await page.locator('#ar-red').selectOption('rural_bt');
    await expect(page.locator('.an-ver')).toContainText('DT');
    await expect(page.getByRole('button', { name: 'Guardar en el reclamo' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Excel de tensión' })).toBeVisible();
    expect((await app.escrituras()).length).toBe(0);
    // Zoom: arrastrar sobre una gráfica acerca ese tramo; Restablecer vuelve a verlo todo
    await verVista(page, 'Medición');
    const area = page.locator('[data-graf="u"]'); await area.scrollIntoViewIfNeeded(); const caja = await area.boundingBox();
    await page.mouse.move(caja.x + caja.width * 0.1, caja.y + caja.height / 2); await page.mouse.down();
    await page.mouse.move(caja.x + caja.width * 0.4, caja.y + caja.height / 2, { steps: 5 }); await page.mouse.up();
    await expect(page.locator('.md-tramo')).toContainText('Viendo del mar 1');
    await page.getByRole('button', { name: 'Restablecer zoom' }).click();
    await expect(page.locator('.md-tramo')).toHaveCount(0);
    // Combinada con dos unidades: cada una en su gráfica con el mismo tiempo; una tercera unidad no se permite
    await verVista(page, 'TAP');
    await page.locator('.combo-grupo', { hasText: 'Tensión mínima' }).getByRole('button', { name: 'U1 mín' }).click();
    await page.locator('.combo-grupo', { hasText: 'Corriente máxima' }).getByRole('button', { name: 'I1 máx' }).click();
    await page.locator('.combo-grupo', { hasText: 'Flicker PST' }).getByRole('button', { name: 'PST1' }).click();
    await expect(page.locator('.toast')).toContainText('dos unidades');
    await page.getByRole('button', { name: /Agregar gráfica combinada/ }).click();
    await expect(page.locator('.combo-graf')).toContainText('Tensión mínima vs Corriente máxima');
    await expect(page.locator('.combo-graf [data-graf]')).toHaveCount(2);
    await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
    await expect(page.locator('.an-arch.lleno')).toHaveCount(0);
  });

  test('diagnóstico de armónicos: amperios, tipo de carga, origen como indicio, horario y severidad', async ({ page }) => {
    app = await abrirApp(page);
    // Caso 1: variadores del usuario. De día (8 a 17 h) inyecta H5/H7 y la tensión H5 sube con ella; la fase 3 con muy poca corriente
    const dia = i => { const h = Math.floor(i / 6) % 24; return h >= 8 && h < 17; };
    const usuario = txtArmonicosCon({
      u: (i, n, p) => (n === 1 ? 7620 : n === 5 ? 7620 * (dia(i) ? 0.065 : 0.02) : 0),
      iA: (i, n, p) => { const i1 = p === 3 ? 1.5 : dia(i) ? 100 : 30; return n === 1 ? i1 : n === 5 ? i1 * (p === 3 ? 0.5 : dia(i) ? 0.3 : 0.05) : n === 7 ? i1 * (p === 3 ? 0.2 : dia(i) ? 0.12 : 0.02) : 0; },
      P: (i, p) => (p === 3 ? 5 : dia(i) ? 60 : 20),
    });
    // Caso 2: red. H3 de tensión alto de noche, sin relación con la corriente del usuario (constante); banco Y-Δ en MT
    const red = txtArmonicosCon({
      u: (i, n, p) => (n === 1 ? 7620 : n === 3 ? 7620 * (dia(i) ? 0.02 : 0.06 + 0.002 * ((i * 7) % 5)) : 0),
      iA: (i, n, p) => (n === 1 ? 80 : n === 5 ? 80 * (0.1 + 0.01 * ((i * 3) % 4)) : 0),
      P: () => 40,
    });
    const r = await page.evaluate(async ([tu, tr]) => {
      const m = await import('/js/domain/reclamo.js');
      const d = await import('/js/domain/diagnostico.js');
      const a1 = d.diagnosticarArmonicos(m.analizarArmonicos(tu, 3), { enMT: false, cargas: { vfd: true } });
      const a2 = d.diagnosticarArmonicos(m.analizarArmonicos(tr, 3), { enMT: true, subestacion: { tipo: 'tri', conexionPri: 'Estrella', conexionSec: 'Delta' } });
      return { a1: { infladas: a1.amperios.infladas, dom: a1.dominantes.map(x => x.n), tipos: a1.tipos.map(t => t.clave), indicio: a1.origen.indicio, sevI: a1.severidad.corriente.map(x => x.n), parrafos: a1.parrafos },
        a2: { indicio: a2.origen.indicio, delta: a2.origen.delta, sevV: a2.severidad.tension.map(x => ({ n: x.n, veces: x.veces })), parrafos: a2.parrafos },
        r: [d.correlacion([1, 2, 3, 4], [2, 4, 6, 8]), d.correlacion([1, 1, 1], [1, 2, 3])] };
    }, [usuario, red]);
    expect(r.r[0]).toBeCloseTo(1, 6); expect(r.r[1]).toBeNull();
    // Usuario: F3 con DATI alto por poca carga; H5/H7 de variadores; la tensión sigue a su corriente
    expect(r.a1.infladas).toEqual(['3']);
    expect(r.a1.dom.slice(0, 2)).toEqual([5, 7]);
    expect(r.a1.tipos).toContain('seisPulsos');
    expect(r.a1.indicio).toBe('usuario');
    expect(r.a1.parrafos.join(' ')).toContain('Esto concuerda con los variadores de frecuencia identificados en la inspección.');
    expect(r.a1.parrafos.join(' ')).toContain('sugiere que las cargas del usuario contribuyen');
    expect(r.a1.parrafos.join(' ')).toContain('conviene leerlo junto con su valor en amperios');
    expect(r.a1.parrafos.join(' ')).not.toContain('Art. 49'); // la fase 3 sí tuvo carga (P ≥ 3.5 kW)
    expect(r.a1.sevI).toContain(5);
    // Red: la tensión no sigue al usuario; con delta, el H3 medido en MT no viene del usuario
    expect(r.a2.indicio).toBe('red');
    expect(r.a2.delta).toBe(true);
    expect(r.a2.sevV[0].n).toBe(3);
    expect(r.a2.sevV[0].veces).toBeGreaterThan(1);
    const t2 = r.a2.parrafos.join(' ');
    expect(t2).toContain('sugiere que proviene principalmente de la red');
    expect(t2).toContain('el H3 de tensión medido en media tensión no puede atribuirse a las cargas del usuario');
    expect(t2).toMatch(/La distorsión de tensión es mayor en promedio entre las (0\d|1[7-9]|2\d):00/); // de noche
    expect(t2).toContain('La corriente armónica del usuario se mantiene prácticamente constante a lo largo del día');
    expect(r.a1.parrafos.join(' ')).toContain('Ambos máximos coinciden en horario.');
  });

  test('borrador de informe: redacta las secciones con los datos del expediente y del análisis', async ({ page }) => {
    app = await abrirApp(page);
    const b = await page.evaluate(async ([tt, ta]) => {
      const m = await import('/js/domain/reclamo.js');
      const inf = await import('/js/domain/informe.js');
      const d = m.leerTension(tt);
      const params = { fases: 3, nominal: '13200', red: 'urbano_mt', relV: '13200/120', relI: '800/5' };
      const t = m.analizarTension(d, { fases: 3, nominal: 13200, tol: 0.06 });
      const arm = m.analizarArmonicos(ta, 3);
      const exp = { codigo: 'RE192026456', wo: 'WO-100200', ct: 'CT10001', motivo: 'Se requiere el estudio de voltaje', nc: '900100', nombre: 'USUARIO DE PRUEBA', direccion: 'CALLE PRUEBA 1' };
      const inst = { serie: 'SN-202', modelo: 'PQ-2', caso: 'RE192026456', fechaInstalacion: '2026-09-01', fechaRetiroReal: '2026-09-02' };
      return { bloques: inf.borradorInforme({ exp, inst, params, d, t, arm, hoy: '2026-10-11' }), periodo: inf.periodoTexto('28/07/2026 10:00', '03/08/2026 09:50'), rel: inf.leerRelacion('22290 / 240') };
    }, [txtTension(), txtArmonicos()]);
    const texto = b.bloques.map(x => x.texto || '').join('\n');
    expect(b.periodo).toBe('28 de julio al 3 de agosto del 2026');
    expect(b.rel.factor).toBeCloseTo(92.875, 6);
    // Generalidades y equipo de medición
    const [gen, equipo] = b.bloques.filter(x => x.t === 'tabla' && x.encabezado[0] === 'Característica');
    expect(gen.filas).toContainEqual(['Referencia eléctrica (CT)', 'CT10001']);
    expect(gen.filas).toContainEqual(['Circuito / Subestación', '[completar]']);
    expect(equipo.filas).toContainEqual(['Analizador de redes', 'PQ-2: SN-202']);
    expect(equipo.filas).toContainEqual(['Factor multiplicador', 'Voltaje= 13200/120   Corriente= 800/5']);
    expect(equipo.filas).toContainEqual(['Intervalo de regulación de tensión', '10 minutos']);
    expect(equipo.filas).toContainEqual(['Total de registros', '144 registros (tensión) · 144 registros (armónicos)']);
    // Regulación: FEBNoPer con su fórmula y el periodo
    expect(texto).toContain('4.1. Resultados de calidad de energía en media tensión – 1 de septiembre del 2026');
    expect(texto).toContain('se obtuvo un total de 144 registros, de los cuales se obtuvieron 0 registros inválidos y 10 registros fuera de tolerancia');
    expect(texto).toContain('FEBNoPer = NtrgNoPer / NrgTOT = 10 / (144 − 0) × 100% = 6.94%');
    expect(texto).toContain('4.2. Perfil de tensión secundario');
    expect(texto).toContain('4.3. Perfil de corriente medido');
    expect(texto).toContain('4.4. Perfil de distorsión por efecto parpadeo flicker');
    // Flicker: P95 cumple aunque haya un pico
    expect(texto).toContain('resultó en 0.5000, 0.5000 y 0.5000 para las fases U1, U2 y U3 respectivamente, dentro del límite unitario');
    expect(texto).toContain('Se observa 1 registro puntual que supera el límite de referencia (1 en U1)');
    expect(texto).not.toContain('mayor magnitud'); // con corrientes iguales no se inventa una fase mayor
    // Armónicos: el VDAT cumple pero el H5 de la fase 1 no (como el hallazgo del informe)
    expect(texto).toContain('No obstante, el armónico individual H5 incumple su límite propio (6.00%) en la Fase 1');
    // Conclusiones con su veredicto
    const concl = b.bloques.find(x => x.t === 'tabla' && x.encabezado[0] === 'Parámetro' && x.encabezado[1] === 'Límite SIGET');
    expect(concl.filas[0]).toEqual(['Regulación de tensión (MT)', '±6% (Art. 22-23)', 'FEBNoPer 6.9%', 'NO CUMPLE']);
    expect(concl.filas.map(f => f[0])).toEqual(['Regulación de tensión (MT)', 'Flicker Pst', 'Armónicos de tensión (VDAT)', 'Armónicos individuales de tensión', 'Armónicos de corriente (DATI)', 'Continuidad (SAIFI/SAIDI)']);
    expect(concl.filas[3][3]).toBe('NO CUMPLE');
    expect(b.bloques.filter(x => x.t === 'vineta').length).toBe(4);
    expect(texto).toContain('5.3. Diagnóstico');
  });

  test('descarga el borrador de informe en Word desde el análisis del reclamo', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await page.evaluate(([tt, ta]) => {
      abrirAnalisisReclamo('r9');
      cargarTXTReclamo([{ nombre: 'RE192026456.txt', texto: tt }, { nombre: 'RE1920264560.txt', texto: ta }]);
    }, [txtTension(), txtArmonicos()]);
    await verVista(page, 'Datos');
    await page.locator('#ar-reli').fill('800/5'); await page.locator('#ar-reli').press('Tab');
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Borrador de informe (Word)' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('RE192026456_Borrador_informe.docx');
    const XLSX = require('xlsx-js-style');
    const zip = XLSX.CFB.read(require('fs').readFileSync(await d.path()), { type: 'buffer' });
    const doc = Buffer.from(XLSX.CFB.find(zip, '/word/document.xml').content).toString();
    expect(doc).toContain('INFORME DE RECLAMO RE192026456');
    expect(doc).toContain('USUARIO DE PRUEBA');
    expect(doc).toContain('Corriente= 800/5');
    expect(doc).toContain('w:highlight w:val="yellow"'); // lo que falta va resaltado
    expect(XLSX.CFB.find(zip, '/word/styles.xml')).toBeTruthy();
    expect(XLSX.CFB.find(zip, '/[Content_Types].xml')).toBeTruthy();
    // Las gráficas del Excel van puestas como gráficas de Word, con su libro de datos incrustado y su pie (pedido del
    // equipo): tensión, corrientes, PST y los dos espectros (sin relación del TP no hay perfil secundario)
    const graficas = zip.FullPaths.filter(r => /\/word\/charts\/chart\d+\.xml$/.test(r));
    expect(graficas).toHaveLength(5);
    const g1 = Buffer.from(XLSX.CFB.find(zip, '/word/charts/chart1.xml').content).toString();
    expect(g1).toContain('PERFIL DE TENSIÓN PROMEDIO - USUARIO DE PRUEBA');
    expect(g1).toContain('SOBRE+6%');
    expect(g1).toContain('<a:srgbClr val="FFC000"/>'); // U1 amarilla, como en el Excel
    expect(g1).toContain('<c:numCache>'); // se dibuja sin abrir el libro
    expect(g1).toContain('<c:externalData r:id="rId1">');
    expect(Buffer.from(XLSX.CFB.find(zip, '/word/charts/chart5.xml').content).toString()).toContain('Espectro Armonico de Corriente - DAII Percentil 95 vs Limite Tabla 5');
    expect(XLSX.CFB.find(zip, '/word/embeddings/Datos_grafica1.xlsx')).toBeTruthy();
    const datos = XLSX.read(XLSX.CFB.find(zip, '/word/embeddings/Datos_grafica1.xlsx').content, { type: 'buffer' });
    expect(XLSX.utils.sheet_to_json(datos.Sheets.Datos, { header: 1 })[0]).toEqual(['Categoría', 'U1 [V]', 'U2 [V]', 'U3 [V]', 'SOBRE+6%', 'SUB-6%']);
    const rels = Buffer.from(XLSX.CFB.find(zip, '/word/_rels/document.xml.rels').content).toString();
    expect(rels).toContain('Target="charts/chart5.xml"');
    expect(Buffer.from(XLSX.CFB.find(zip, '/[Content_Types].xml').content).toString()).toContain('/word/charts/chart1.xml');
    const texto = doc.replace(/<[^>]+>/g, '');
    expect(texto).toContain('Gráfica 1. Perfil de tensión promedio con las bandas de ±6%');
    expect(texto).toContain('Gráfica 5. Espectro armónico de corriente, DAII percentil 95 con el límite SIGET');
    expect(texto).not.toContain('[Gráfica:');
    await expect(page.locator('.toast')).toContainText('con 5 gráficas');
  });

  test('informe no procedente BT: formato del de MT desde el estudio, inspección con las fotos, interrupciones como dato y cierre', async ({ page }) => {
    const XLSX = require('xlsx-js-style');
    const datos = JSON.parse(JSON.stringify(fixture));
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    datos.reclamos['RE-92026777'] = { codigo: 'RE192026777', ct: 'DS200002', nc: '900200', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', motivo: 'Variaciones de voltaje', recibido: '2026-09-10',
      estudio: { informeNP: { inspeccion: 'Se inspeccionó la red del DS200002.\n- Bajadas en buen estado' }, fotos: { secciones: { s1: { titulo: 'Transformador DS200002', orden: 1, forma: 'dos' }, ax: { titulo: 'Referencia eléctrica', anexo: 'referencia', forma: 'una', orden: 0 } },
        items: { a: { seccion: 's1', orden: 1, pie: 'Vista general.', fecha: '2026-09-16' }, r: { seccion: 'ax', orden: 1, fecha: '2026-09-16' } } } } };
    datos.fotosEstudio = { reclamo: { 'RE-92026777': { a: { src: png }, r: { src: png } } } };
    const base = { modelo: 'ECAMEC', areaInstalacion: 'CPT BT', fechaInstalacion: '2026-09-16', fechaRetiro: '2026-09-18', fechaRegistro: '2026-09-16T10:00', retirado: true, fechaRetiroReal: '2026-09-18', caso: 'RE192026777' };
    datos.analizadores.bu = { ...base, serie: 'BT-101', lugar: 'Usuario', reclamo: { id: 'RE-92026777', n: 1, punto: 'Usuario' } };
    datos.analizadores.bt = { ...base, serie: 'BT-102', lugar: 'DS200002', reclamo: { id: 'RE-92026777', n: 1, punto: 'DS200002' } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    // Un corte de 3 registros (todas las fases en cero) en las dos mediciones
    const conCorte = txt => txt.split('\r\n').map((l, i) => (i >= 51 && i <= 53 ? l.split(',').map((x, k) => (k >= 1 && k <= 9 ? '0' : x)).join(',') : l)).join('\r\n');
    const analizar = async (id, nombre, texto) => {
      await page.evaluate(([id, archivos]) => { abrirAnalisisReclamo(id); cargarTXTReclamo(archivos); }, [id, [{ nombre, texto }]]);
      await page.getByRole('button', { name: 'Guardar en el reclamo' }).click();
      await expect(page.locator('.toast')).toContainText('Análisis guardado');
      await app.ejecutar(() => cerrarAnalisisReclamo());
    };
    await analizar('bu', 'RE192026777.txt', conCorte(txtBT({ u: () => 118 })));
    await analizar('bt', 'DS200002.txt', conCorte(txtBT({ u: () => 121 })));
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await page.locator('.exp-card', { hasText: 'RE192026777' }).click();
    await page.getByRole('button', { name: 'Informe no procedente' }).click();
    await expect(page.locator('.est-informe #np-cierre')).toHaveValue(/por lo que el reclamo no procede\.$/);
    await expect(page.locator('.est-informe #np-inspeccion')).toHaveValue('Se inspeccionó la red del DS200002.\n- Bajadas en buen estado');
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar informe no procedente (Word)' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('RE192026777_Informe_no_procedente.docx');
    const zip = XLSX.CFB.read(require('fs').readFileSync(await d.path()), { type: 'buffer' });
    const texto = Buffer.from(XLSX.CFB.find(zip, '/word/document.xml').content).toString().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(texto).toContain('INFORME DE CALIDAD DE PRODUCTO TÉCNICO Y SERVICIO');
    // Inspección: el texto, la viñeta y luego las fotos (la referencia eléctrica sin número y la foto 1)
    expect(texto).toMatch(/3\. INSPECCIÓN DE LA RED Se inspeccionó la red del DS200002\. ▪ Bajadas en buen estado Referencia eléctrica .*Transformador DS200002 .*Foto 1\. Vista general\./);
    expect(texto).not.toContain('INSPECCIÓN DE INSTALACIONES DEL USUARIO');
    expect(texto).toContain('Resultados de calidad de energía en baja tensión');
    // Interrupciones como dato, conclusiones por atributo y el cierre
    expect(texto).toMatch(/6\. ANÁLISIS DE CALIDAD DEL SERVICIO .* Usuario 01\/09\/2026 08:20 01\/09\/2026 08:40 30 min DS200002/);
    expect(texto).toMatch(/Interrupciones durante la medición \(dato\) Sin límite \(dato\) 1 \(30 min\) 1 \(30 min\) DATO/);
    expect(texto).toContain('7. CONCLUSIONES');
    expect(texto).toContain('por lo que el reclamo no procede.');
    expect(texto).not.toContain('SAIFI');
    expect(texto).not.toContain('ANÁLISIS DEL EVENTO REPORTADO');
    // Recomendaciones: las de MT no van (redes de media tensión)
    expect(texto).toMatch(/8\. RECOMENDACIONES \[completar\]/);
    expect(texto).not.toContain('redes aéreas desnudas de media tensión');
    // La tabla de tensión sin los registros del corte (no "Mín 0.00")
    expect(texto).not.toMatch(/Mín 0\.00/);
  });

  test('informe completo desde el expediente: todos los puntos analizados, una tabla de equipo por analizador y conclusiones por punto', async ({ page }) => {
    const XLSX = require('xlsx-js-style');
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.analizadores.tab = { serie: 'SN-203', modelo: 'PQ-3', caso: 'RE192026456', lugar: 'Tablero', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-15', areaInstalacion: 'CPT MT', fechaRegistro: '2026-09-01T10:00',
      retirado: true, fechaRetiroReal: '2026-09-16', reclamo: { id: 'RE-92026456', n: 1, punto: 'Tablero principal' } };
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    datos.config = { ...(datos.config || {}), cartas: { logo: png, portada: png, revisor: 'Persona Revisora' } };
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    // Se analizan y guardan los dos puntos (el principal con armónicos)
    const analizar = async (id, archivos) => {
      await page.evaluate(([id, archivos]) => { abrirAnalisisReclamo(id); cargarTXTReclamo(archivos); }, [id, archivos]);
      await page.getByRole('button', { name: 'Guardar en el reclamo' }).click();
      await expect(page.locator('.toast')).toContainText('Análisis guardado');
      await app.ejecutar(() => cerrarAnalisisReclamo());
    };
    await analizar('r9', [{ nombre: 'RE192026456.txt', texto: txtTension() }, { nombre: 'RE1920264560.txt', texto: txtArmonicos() }]);
    await analizar('tab', [{ nombre: 'TABLERO.txt', texto: txtTension() }]);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar el informe' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('RE192026456_Informe_de_calidad.docx');
    const zip = XLSX.CFB.read(require('fs').readFileSync(await d.path()), { type: 'buffer' });
    const doc = Buffer.from(XLSX.CFB.find(zip, '/word/document.xml').content).toString();
    const texto = doc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    // Una tabla de equipo por analizador
    expect(texto).toContain('mediante 2 analizadores de red');
    expect(texto).toContain('PQ-2: SN-202');
    expect(texto).toContain('PQ-3: SN-203');
    // Cada punto con su número y su nombre; los armónicos solo del punto que los tiene
    expect(texto).toContain('4.1. Resultados de calidad de energía en media tensión – 1 de septiembre del 2026 – CT10001');
    expect(texto).toContain('4.2. Resultados de calidad de energía en media tensión – 1 de septiembre del 2026 – Tablero principal');
    expect(texto).toContain('4.2.2. Perfil de corriente medido – Tablero principal');
    expect(texto).toContain('5.1.1. Perfil de espectro armónico de voltaje – CT10001');
    // Conclusiones: una columna por punto y el veredicto peor
    expect(texto).toMatch(/Parámetro Límite SIGET CT10001 Tablero principal Veredicto/);
    expect(texto).toMatch(/Regulación de tensión \(MT\) ±6% \(Art\. 22-23\) FEBNoPer 6\.9% FEBNoPer 6\.9% NO CUMPLE/);
    expect(texto).toContain('Regulación de tensión (Tablero principal).');
    // Gráficas del Excel de los dos puntos (3 + 3 de tensión, corriente y PST, y 2 espectros del principal)
    const graficas = zip.FullPaths.filter(r => /\/word\/charts\/chart\d+\.xml$/.test(r));
    expect(graficas).toHaveLength(8);
    const titulos = graficas.map(r => (Buffer.from(XLSX.CFB.find(zip, r).content).toString().match(/<a:t>([^<]+)<\/a:t>/) || [])[1]);
    expect(titulos).toContain('PERFIL DE TENSIÓN PROMEDIO - USUARIO DE PRUEBA - TABLERO PRINCIPAL');
    expect(titulos).toContain('PERFIL DE TENSIÓN PROMEDIO - USUARIO DE PRUEBA - CT10001');
    await expect(page.locator('.toast')).toContainText('Informe descargado: 2 puntos, 8 gráficas');
    // Formato de los informes del equipo: portada, índice, encabezado con logo, pie con página, carta
    expect(texto).toContain('INFORME DE CALIDAD DE PRODUCTO TÉCNICO Y SERVICIO');
    expect(texto).toMatch(/Elaborado por David García Revisado por Persona Revisora Fecha de emisión 23\/09\/2026 Período de medición 01\/09\/2026 al 16\/09\/2026 \(15 días\)/);
    expect(doc).toContain('TOC \\o "1-2"');
    expect(doc).toContain('<w:titlePg/>');
    expect(doc).toContain('<w:pgSz w:w="12240" w:h="15840"/>');
    expect(Buffer.from(XLSX.CFB.find(zip, '/word/header1.xml').content).toString()).toContain('Informe CPT — NC 900100 — RE192026456');
    expect(XLSX.CFB.find(zip, '/word/media/logo_encabezado.png')).toBeTruthy();
    expect(Buffer.from(XLSX.CFB.find(zip, '/word/footer1.xml').content).toString()).toContain('USUARIO DE PRUEBA — Calidad de Producto Técnico');
    expect(Buffer.from(XLSX.CFB.find(zip, '/word/settings.xml').content).toString()).toContain('<w:updateFields w:val="true"/>');
    expect(zip.FullPaths.filter(r => /\/word\/media\/imagen\d+\.png$/.test(r))).toHaveLength(2); // foto y logo de la portada
    // Tablas como las del equipo, análisis en recuadro y armónicos en verde y rojo
    expect(doc).toContain('w:fill="1F3864"');
    expect(doc).toContain('w:fill="F2F2F2"');
    expect(doc).toContain('w:fill="50C878"');
    expect(doc).toContain('w:fill="FF5050"');
    expect(texto).not.toContain('Borrador generado por NetTracker');
    // Recomendaciones: la base de protecciones y la de la regulación que no cumple
    expect(texto).toContain('Se recomienda la implementación de sistemas de protección complementarios');
    expect(texto).toContain('La regulación de tensión no cumple en CT10001 y Tablero principal');
  });

  test('análisis parcial con el equipo en campo: no decide el FT y el borrador sale como informe preliminar', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    // Remedición RE2 todavía en campo
    datos.analizadores.rem = { serie: 'SN-300', caso: 'RE292026456', lugar: 'x', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', areaInstalacion: 'CPT MT' };
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { datos, excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    const rem = page.locator('.exp-medicion', { hasText: 'RE292026456' });
    await rem.getByRole('button', { name: 'Analizar TXT (parcial)' }).click();
    await expect(page.locator('.aviso-parcial')).toContainText('El equipo sigue en campo');
    await page.evaluate(tt => cargarTXTReclamo([{ nombre: 'RE292026456.txt', texto: tt }]), txtTension());
    await expect(page.locator('.aviso-parcial')).toContainText('Análisis parcial: datos del');
    await page.getByRole('button', { name: 'Guardar parcial en el reclamo' }).click();
    await expect(page.locator('.toast')).toContainText('Análisis parcial guardado');
    const esc = await app.escrituras();
    const upd = esc.filter(([op, ruta]) => op === 'update' && ruta === 'analizadores/rem').at(-1)[2];
    expect(Object.keys(upd)).toEqual(['analisisParcial']); // el análisis final no se toca
    expect(upd.analisisParcial).toMatchObject({ archivos: { tension: 'RE292026456' }, desde: expect.any(String), hasta: expect.any(String), por: 'David García' });
    expect(esc.some(([op, ruta]) => op === 'update' && ruta === 'archivosReclamo/rem/parcial')).toBe(true);
    // Informe preliminar en Word
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Informe preliminar (Word)' }).click();
    const d = await descarga;
    expect(d.suggestedFilename()).toBe('RE192026456_Informe_preliminar.docx') // el nombre del archivo lleva el código del reclamo, como el borrador final;
    const XLSX = require('xlsx-js-style');
    const doc = Buffer.from(XLSX.CFB.find(XLSX.CFB.read(require('fs').readFileSync(await d.path()), { type: 'buffer' }), '/word/document.xml').content).toString();
    expect(doc).toContain('INFORME PRELIMINAR DE RECLAMO RE192026456');
    expect(doc).toContain('Medición en curso: resultados parciales');
    // En el expediente sale como preliminar, sin FT
    await app.ejecutar(() => cerrarAnalisisReclamo());
    await expect(rem).toContainText('(preliminar)');
    await expect(rem.getByRole('button', { name: 'Ver análisis parcial' })).toBeVisible();
    await expect(page.locator('.exped-chip', { hasText: 'FT' })).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('arrastrar y soltar o pegar archivos: van al lugar donde se pide subir uno', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await app.ejecutar(() => abrirAnalisisReclamo('r9'));
    // Soltar un archivo arrastrado sobre la ventana del análisis: se toma como si se hubiera elegido con el botón
    const soltar = (tipo, nombre, texto) => page.evaluate(([tipo, nombre, texto]) => {
      const dt = new DataTransfer(); dt.items.add(new File([texto], nombre, { type: nombre.endsWith('.png') ? 'image/png' : 'text/plain' }));
      const destino = document.querySelector('.graf-modal');
      const r = destino.getBoundingClientRect(); const x = r.left + 10; const y = r.top + 10;
      if (tipo === 'drop') {
        destino.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        const marcada = document.querySelectorAll('.soltar-zona').length;
        destino.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
        return marcada;
      }
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
      const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); document.body.dispatchEvent(ev); return ev.defaultPrevented;
    }, [tipo, nombre, texto]);
    const cargado = tipo => expect.poll(() => page.evaluate(async t => !!(await import('/js/state.js')).state.analisisReclamo?.[t], tipo)).toBe(true); // al terminar de leerse vuelve a Medición
    expect(await soltar('drop', 'RE192026456.txt', txtTension())).toBe(1); // la zona se marca mientras se arrastra
    await cargado('tension');
    await verVista(page, 'Datos');
    await expect(page.locator('.an-arch.lleno')).toHaveCount(1);
    await expect(page.locator('.soltar-zona')).toHaveCount(0);
    await verVista(page, 'Medición'); // el segundo TXT también se suelta o se pega viendo la medición
    // Un tipo de archivo que no va ahí se reconoce en la lista (tests/archivos.spec.js)
    await soltar('drop', 'foto.png', 'x');
    const lista = page.locator('.modal.arc'); await expect(lista).toContainText('Una foto'); await lista.getByTitle('Cerrar').click(); await expect(page.locator('.graf-modal')).toBeVisible();
    // Pegar (Ctrl+V) también lo sube
    expect(await soltar('paste', 'RE1920264560.txt', txtArmonicos())).toBe(true);
    await cargado('armonicos');
    await verVista(page, 'Datos');
    await expect(page.locator('.an-arch.lleno')).toHaveCount(2);
    expect(errores).toEqual([]);
  });

  test('inspección: reglas de puesta a tierra y del rango de placa del equipo', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async tt => {
      const m = await import('/js/domain/reclamo.js');
      const i = await import('/js/domain/inspeccion.js');
      const d = m.leerTension(tt);
      return {
        tierra: [i.veredictoTierra('22.3'), i.veredictoTierra(25), i.veredictoTierra('320'), i.veredictoTierra('')],
        kva: [i.kvaTotal({ tipo: 'bi', kvas: { 1: '50', 2: '25', 3: '999' } }), i.kvaTotal({ tipo: 'tri', kvas: { 1: '100', 2: '100', 3: '100' } }), i.kvaTotal({ tipo: 'tri', construccion: 'unidad', kvas: { 1: '300', 2: '5' } }), i.kvaTotal({ tipo: 'mono', kvas: { 1: '37.5' } })],
        cant: ['mono', 'bi', 'tri'].map(tipo => i.cantidadTrafos({ tipo })),
        vacia: [i.inspeccionVacia({ firmas: { inspector1: { nombre: 'X' } } }), i.inspeccionVacia({ general: { planta: true } })],
        // 13200 V entre 12 000 y 13 500: los 10 registros al 8 % (14 256 V) quedan arriba → 6.9 % del tiempo
        eq: i.tensionVsEquipo(d.U, ['1', '2', '3'], { vmin: '12000', vmax: '13500' }),
        // Secundario equivalente (÷ 55) contra 200–240 V: 13200/55 = 240 dentro; 14256/55 = 259 arriba
        sec: i.tensionVsEquipo(d.U, ['1'], { vmin: 200, vmax: 240 }, 55),
        sinRango: i.tensionVsEquipo(d.U, ['1'], { vmin: '', vmax: 240 }),
      };
    }, txtTension());
    expect(r.tierra).toEqual(['CUMPLE', 'CUMPLE', 'NO CUMPLE', null]);
    expect(r.kva).toEqual([75, 300, 300, 37.5]); // bifásica suma 2 trafos; trifásica de 1 unidad usa solo el primero
    expect(r.cant).toEqual([1, 2, 3]);
    expect(r.vacia).toEqual([true, false]);
    expect(r.eq.porFase['1']).toMatchObject({ n: 144, arriba: 10, abajo: 0 });
    expect(r.eq.peor).toBeCloseTo(10 / 144, 6);
    expect(r.eq.cumple).toBe(false); // más del 5 % del tiempo
    expect(r.sec.porFase['1'].arriba).toBe(10);
    expect(r.sinRango).toBeNull();
  });

  test('inspección: abre lo llenado con la primera versión del formulario y lo pasa al formato nuevo', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026456'].inspeccion = { fecha: '2026-09-01', atendio: 'Persona X',
      subestacion: { tipo: 'Banco de transformadores', cantidad: '3', kva: '100', conexionPri: 'Estrella', conexionSec: 'Delta', tap: '4' },
      tableros: { a: { orden: 1, nombre: 'Tablero general', tierra: '22', protecciones: 'DPS en cada fase' } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.getByRole('tab', { name: /Inspección/ }).click();
    await abrirSecciones(page);
    await expect(page.locator('.insp-op.sel')).toHaveText(['Trifásica', 'Banco de 3 transformadores']);
    await expect(page.locator('.insp-sec[data-sec="subestacion"]')).toContainText('300 kVA en total');
    await expect(page.locator('#insp-subestacion-conexionPri')).toHaveValue('Estrella');
    await expect(page.locator('#insp-subestacion-conexionSec')).toHaveValue('Delta');
    await expect(page.locator('input[id$="-protOtras"]')).toHaveValue('DPS en cada fase');
    await expect(page.locator('#insp-firmas-acompanante-nombre')).toHaveValue('Persona X');
    // Al editar cualquier campo se guarda en el formato nuevo
    await page.locator('#insp-circuito').fill('AL1'); await page.locator('#insp-circuito').press('Tab');
    await expect.poll(async () => (await app.escrituras()).some(([, ruta, v]) => ruta === 'reclamos/RE-92026456/inspeccion' && v['subestacion/tipo'] === 'tri' && v['subestacion/kvas']?.[3] === '100' && v.atendio === null)).toBe(true);
    expect(errores).toEqual([]);
  });

  test('firma en el teléfono vertical: el recuadro sale acostado y la firma se guarda derecha', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.getByRole('tab', { name: /Inspección/ }).click();
    await abrirSecciones(page);
    await page.locator('.insp-firma').first().getByRole('button', { name: 'Firmar en pantalla' }).click();
    const c = await page.locator('#firma-canvas').boundingBox();
    expect(c.height).toBeGreaterThan(c.width * 2); // acostado: lo ancho del recuadro va a lo largo de la pantalla
    // Firma a lo ancho con el teléfono de lado (girado a la izquierda): (u, v) como lo ve quien firma
    const p = (u, v) => [c.x + c.width * v, c.y + c.height * (1 - u)];
    await page.mouse.move(...p(0.1, 0.6)); await page.mouse.down();
    for (const [u, v] of [[0.3, 0.3], [0.5, 0.7], [0.7, 0.35], [0.9, 0.6]]) await page.mouse.move(...p(u, v), { steps: 8 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Guardar firma' }).click();
    const img = page.locator('.insp-firma').first().locator('img.insp-firma-img');
    await expect(img).toHaveCount(1);
    const [w, h] = await img.evaluate(i => new Promise(r => { const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete ? f() : (i.onload = f); }));
    expect(w / h).toBeGreaterThan(2.5); // derecha y ancha, no de lado
  });

  test('inspección: formulario en el expediente, PDF con firmas y sección en el borrador', async ({ page }) => {
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await page.getByRole('tab', { name: /Inspección/ }).click();
    await expect(page.locator('.insp-sec .pil', { hasText: 'Vacío' })).toHaveCount(7);
    await expect(page.locator('.insp-cabecera')).toHaveCount(0); // las secciones salen cerradas
    await abrirSecciones(page);
    // Encabezado con los datos del expediente
    const cab = page.locator('.insp-cabecera');
    await expect(cab).toContainText('900100'); await expect(cab).toContainText('USUARIO DE PRUEBA'); await expect(cab).toContainText('DS100001 / CT10001'); await expect(cab).toContainText('MED-1');
    // Equipo de medición: de la instalación del reclamo
    await expect(page.locator('.insp-sec[data-sec="reclamo"]')).toContainText('RE192026456');
    await expect(page.locator('.insp-equipos')).toContainText('Punto principal');
    await expect(page.locator('.insp-equipos')).toContainText('PQ-2 · SN-202');
    const campo = async (sel, v) => { await page.locator(sel).fill(v); await page.locator(sel).press('Tab'); };
    await page.locator('#insp-fecha').fill('2026-09-01'); await page.locator('#insp-fecha').dispatchEvent('change');
    await campo('#insp-circuito', 'AL999-23KV');
    // Bifásica: dos transformadores que se suman; secundario delta abierta o estrella de 2 hilos
    await page.getByRole('button', { name: 'Bifásica' }).click();
    await expect(page.locator('#insp-subestacion-kvas-3')).toHaveCount(0);
    await campo('#insp-subestacion-kvas-1', '50'); await campo('#insp-subestacion-kvas-2', '25');
    await expect(page.locator('.insp-sec[data-sec="subestacion"]')).toContainText('75 kVA en total');
    expect(await page.locator('#insp-subestacion-conexionSec option').allTextContents()).toEqual(['—', 'Delta abierta', 'Estrella de 2 hilos', 'Otra']);
    // Monofásica: un solo transformador y secundario monofásico fijo
    await page.getByRole('button', { name: 'Monofásica' }).click();
    await expect(page.locator('#insp-subestacion-kvas-2')).toHaveCount(0);
    await expect(page.locator('.field', { hasText: 'Conexión del secundario' }).locator('input')).toHaveValue('Monofásica');
    // Trifásica en banco: tres transformadores; conexiones delta o estrella
    await page.getByRole('button', { name: 'Trifásica' }).click();
    await page.getByRole('button', { name: 'Banco de 3 transformadores' }).click();
    for (const k of [1, 2, 3]) await campo(`#insp-subestacion-kvas-${k}`, '100');
    await expect(page.locator('.insp-sec[data-sec="subestacion"]')).toContainText('300 kVA en total');
    await page.locator('#insp-subestacion-conexionPri').selectOption('Estrella');
    await page.locator('#insp-subestacion-conexionSec').selectOption('Delta');
    await page.locator('#insp-subestacion-montaje').selectOption('Poste');
    await campo('#insp-medidor-rtc', '600/5');
    await page.locator('#insp-general-trafosSecos').check();
    await page.locator('.insp-sec[data-sec="secos"] .insp-sec-t').click(); // la sección aparece al marcarla
    await page.getByRole('button', { name: 'Agregar transformador seco' }).click();
    await campo('.insp-item input[id$="-vSec"]', '240/120');
    await page.getByRole('button', { name: 'Agregar tablero' }).click();
    const tb = page.locator('.insp-item', { hasText: 'Tablero sin nombre' });
    await campo('.insp-item input[id^="insp-tableros-"][id$="-nombre"]', 'Sub-tablero del VFD');
    const tablero = page.locator('.insp-item', { hasText: 'Protecciones que tiene' });
    await tablero.locator('input[id$="-tierra"]').fill('abc'); await tablero.locator('input[id$="-tierra"]').press('Tab');
    await expect(page.locator('.toast')).toContainText('solo el número');
    await tablero.locator('input[id$="-tierra"]').fill('320'); await tablero.locator('input[id$="-tierra"]').press('Tab');
    await expect(tablero).toContainText('320 Ω · no cumple');
    await tablero.locator('label', { hasText: 'Supresor de transitorios' }).locator('input').check();
    await tablero.locator('label', { hasText: 'Corrosión' }).locator('input').check();
    await tablero.locator('input[id$="-lect-v12"]').fill('247'); await tablero.locator('input[id$="-lect-v12"]').press('Tab');
    await page.getByRole('button', { name: 'Agregar equipo dañado' }).click();
    const eq = page.locator('.insp-item', { hasText: 'Voltaje mínimo de placa' });
    await eq.locator('input[id$="-equipo"]').fill('Variador de frecuencia'); await eq.locator('input[id$="-equipo"]').press('Tab');
    await eq.locator('input[id$="-vmin"]').fill('12000'); await eq.locator('input[id$="-vmin"]').press('Tab');
    await eq.locator('input[id$="-vmax"]').fill('13500'); await eq.locator('input[id$="-vmax"]').press('Tab');
    await eq.locator('input[id$="-monto"]').fill('$1500'); await eq.locator('input[id$="-monto"]').press('Tab');
    await eq.locator('select[id$="-disponible"]').selectOption('no');
    // Firmas: el inspector firma en pantalla; el acompañante queda en blanco para firmar a mano
    await campo('#insp-firmas-acompanante-nombre', 'Persona de prueba'); await campo('#insp-firmas-acompanante-cargo', 'Mantenimiento');
    await page.locator('.insp-firma').first().getByRole('button', { name: 'Firmar en pantalla' }).click();
    await page.getByRole('button', { name: 'Guardar firma' }).click();
    await expect(page.locator('.toast')).toContainText('Firma dentro del recuadro');
    const lienzo = await page.locator('#firma-canvas').boundingBox();
    // A pantalla completa: el recuadro toma casi todo el alto
    expect(lienzo.height).toBeGreaterThan(page.viewportSize().height * 0.5);
    // El teléfono de la prueba está vertical: el recuadro sale acostado y se firma con el teléfono de lado
    const enLienzo = (u, v) => [lienzo.x + v, lienzo.y + lienzo.height - u];
    await page.mouse.move(...enLienzo(40, 60)); await page.mouse.down();
    await page.mouse.move(...enLienzo(200, 90), { steps: 8 }); await page.mouse.move(...enLienzo(300, 40), { steps: 8 }); await page.mouse.up();
    await page.getByRole('button', { name: 'Guardar firma' }).click();
    await expect(page.locator('.insp-firma').first().locator('img.insp-firma-img')).toHaveCount(1);
    // Se guarda recortada a lo dibujado (como máximo 600 × 240)
    const tam = await page.locator('.insp-firma').first().locator('img.insp-firma-img').evaluate(i => new Promise(r => { const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete ? f() : (i.onload = f); }));
    expect(tam[0]).toBeLessThanOrEqual(600); expect(tam[1]).toBeLessThanOrEqual(240);
    expect(tam[0] / tam[1]).toBeGreaterThan(2.5); // el trazo de prueba es ancho y bajo
    await expect(page.locator('.insp-firma').nth(2)).toContainText('Sin firma en pantalla');
    await expect(page.locator('.insp-sec[data-sec="visita"] .insp-sec-t')).toContainText('01/09/2026, AL999-23KV');
    await expect(page.locator('.insp-sec[data-sec="visita"] .pil')).toHaveText('Faltan 3');
    await expect(page.locator('.insp-sec[data-sec="firmas"] .pil')).toHaveText('Falta 1');
    // PDF del formulario
    const html = await page.evaluate(async () => {
      const { buildFormularioInspeccion } = await import('/js/pdf/inspeccion.js');
      const { state } = await import('/js/state.js');
      const { medicionesExpediente } = await import('/js/domain/expedientes.js');
      const { equiposMedicion } = await import('/js/domain/inspeccion.js');
      const exp = { ...state.reclamos['RE-92026456'], id: 'RE-92026456' };
      const medicion = equiposMedicion(medicionesExpediente(exp, state.records, '2026-09-23'), state.equipos);
      return buildFormularioInspeccion(exp, exp.inspeccion, { inspector: 'David García', medicion });
    });
    expect(html).toContain('Formulario de');
    expect(html).toContain('Calidad del Producto Técnico</div>');
    expect(html).not.toContain('Documento generado');
    expect(html).toContain('CPT INNOVA'); // sin logo configurado
    const conLogo = await page.evaluate(async () => (await import('/js/pdf/inspeccion.js')).buildFormularioInspeccion({}, {}, { logo: 'data:image/png;base64,AAAA' }));
    expect(conLogo).toContain('<div class="marca marca-img"><img src="data:image/png;base64,AAAA" alt=""><div class="marca-sub">Calidad del Producto Técnico</div>');
    expect(conLogo).not.toContain('CPT INNOVA</div>');
    expect(html).toContain('Equipo de medición · RE192026456');
    expect(html).toMatch(/Punto principal<\/td><td class="val">PQ-2<\/td><td class="val">SN-202/);
    expect(html).toContain('DS100001 / CT10001');
    expect(html).toContain('<span class="cb on"><i></i>Trifásica</span>');
    expect(html).toContain('<span class="cb"><i></i>Monofásica</span>');
    expect(html).toContain('<b>Total: 300 kVA</b>');
    expect(html).toContain('<span class="cb on"><i></i>Supresor de transitorios (DPS / TVSS)</span>');
    expect(html).toContain('<span class="cb"><i></i>UPS</span>');
    expect(html).toContain('320 Ω');
    expect(html).toContain('data:image/png;base64,'); // firma del inspector
    expect(html).toContain('Persona de prueba');
    expect(html).toContain('David García');
    // Borrador desde el análisis con relación TC distinta a la del medidor (aviso para verificar)
    await page.evaluate(([tt, ta]) => {
      abrirAnalisisReclamo('r9');
      cargarTXTReclamo([{ nombre: 'RE192026456.txt', texto: tt }, { nombre: 'RE1920264560.txt', texto: ta }]);
      setParamReclamo('relI', '800/5');
    }, [txtTension(), txtArmonicos()]);
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Borrador de informe (Word)' }).click();
    const XLSX = require('xlsx-js-style');
    const zip = XLSX.CFB.read(require('fs').readFileSync(await (await descarga).path()), { type: 'buffer' });
    const doc = Buffer.from(XLSX.CFB.find(zip, '/word/document.xml').content).toString().replace(/<[^>]+>/g, '');
    expect(doc).toContain('AL999-23KV / [completar]');
    expect(doc).toContain('en compañía de Persona de prueba, Mantenimiento, por parte del usuario');
    expect(doc).toContain('La subestación en análisis es trifásica, conformada por un banco de tres transformadores con una capacidad nominal total de 300 kVA (3 × 100 kVA), con montaje en poste. El banco presenta una configuración estrella en el lado primario y delta en el lado secundario.');
    expect(doc).toContain('[verificar] La RTC del medidor (600/5) no coincide con la relación de corriente usada en la medición (800/5).');
    expect(doc).toContain('La instalación cuenta con transformadores secos.');
    expect(doc).toContain('El tablero cuenta con los siguientes elementos de protección: supresor de transitorios (DPS / TVSS).');
    expect(doc).toContain('Durante la inspección se observó: corrosión.');
    expect(doc).toContain('247 V');
    expect(doc).toContain('obteniéndose un valor de 320 Ω');
    expect(doc).toContain('ya no se encontraba disponible en sitio');
    expect(doc).toContain('$1500');
    expect(doc).toContain('Tensión frente al rango de operación del variador de frecuencia');
    expect(doc).toContain('Resistencia a tierra — Sub-tablero del VFD25 Ω (NEC 2008)320 ΩNO CUMPLE');
    expect(doc).toContain('6.9% del tiempo fuera de rangoNO CUMPLE');
  });

  test('descarga los Excel de tensión y armónicos con sus gráficas', async ({ page }) => {
    const XLSX = require('xlsx-js-style');
    app = await abrirApp(page, { excel: true });
    await cerrarAlerta(page);
    await page.evaluate(([tt, ta]) => {
      abrirAnalisisReclamo('r9');
      cargarTXTReclamo([{ nombre: 'RE192026456.txt', texto: tt }, { nombre: 'RE1920264560.txt', texto: ta }]);
      setParamReclamo('usuario', 'Empresa');
      toggleSerieComboReclamo('U.min.1'); toggleSerieComboReclamo('I.max.1'); agregarComboReclamo();
    }, [txtTension(), txtArmonicos()]);
    const bajar = async boton => { const d = page.waitForEvent('download'); await page.getByRole('button', { name: boton }).click(); return d; };
    const dt = await bajar('Excel de tensión');
    expect(dt.suggestedFilename()).toBe('RE192026456_Graficas.xlsx');
    const bt = require('fs').readFileSync(await dt.path());
    const wt = XLSX.read(bt);
    expect(wt.SheetNames).toEqual(['Tensión promedio', 'Tensión máxima', 'Tensión mínima', 'Corriente promedio', 'Corriente máxima', 'PST', 'Combinada 1']);
    const prom = XLSX.utils.sheet_to_json(wt.Sheets['Tensión promedio'], { header: 1 });
    expect(prom[0].slice(0, 6)).toEqual(['Fecha/Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', 'SOBRE+6%', 'SUB-6%']);
    expect(prom[1][0]).toBe('1/9/2026 00:00');
    // La gráfica va arriba (H2) y las tablas debajo: el resumen queda en las filas 25 a 27
    expect(prom[25].slice(7, 13)).toEqual(['Registros Totales', 'Registros Inválidos', 'Registros Válidos', 'Registros FT', 'FebNoPer', 'Estado']);
    expect(prom[26].slice(7, 13)).toEqual([144, 0, 144, 10, 10 / 144, 'FUERA DE TOLERANCIA']);
    // Cada hoja lleva su gráfica nativa de Excel, con las series apuntando a sus columnas
    const zt = XLSX.CFB.read(bt, { type: 'buffer' });
    const chart1 = Buffer.from(XLSX.CFB.find(zt, '/xl/charts/chart1.xml').content).toString();
    expect(chart1).toContain("'Tensión promedio'!$B$2:$B$145");
    expect(chart1).toContain('PERFIL DE TENSIÓN PROMEDIO - EMPRESA');
    expect(XLSX.CFB.find(zt, '/xl/charts/chart6.xml')).toBeTruthy();
    expect(Buffer.from(XLSX.CFB.find(zt, '/xl/worksheets/sheet1.xml').content).toString()).toContain('<drawing r:id="rIdDibujo1"/>');
    // Escala de tensión ajustada al nivel (13.2 kV ±6 %: 12 000 a 14 500), también en mínimos
    expect(chart1).toContain('<c:max val="14500"/><c:min val="12000"/>');
    expect(Buffer.from(XLSX.CFB.find(zt, '/xl/charts/chart3.xml').content).toString()).toContain('<c:min val="12000"/>');
    // Combinada: tensión mínima vs corriente máxima, la corriente en el eje derecho
    const combo = Buffer.from(XLSX.CFB.find(zt, '/xl/charts/chart7.xml').content).toString();
    expect(combo).toContain('TENSIÓN MÍNIMA VS CORRIENTE MÁXIMA');
    expect(combo).toContain('<c:axPos val="r"/>');
    expect(combo).toContain("'Combinada 1'!$C$2:$C$145");

    // Proyección con cambio de TAP activa: hoja propia con medida y proyectada (punteada), resumen y todas las posiciones
    await page.evaluate(() => { setTapReclamo('activo', true); setTapReclamo('red', '23kv'); setTapReclamo('actual', '3'); setTapReclamo('propuesta', '2'); });
    const dp = await bajar('Excel de tensión');
    const bp = require('fs').readFileSync(await dp.path());
    const wp = XLSX.read(bp);
    expect(wp.SheetNames.slice(0, 2)).toEqual(['Tensión promedio', 'Proyección TAP']);
    const proy = XLSX.utils.sheet_to_json(wp.Sheets['Proyección TAP'], { header: 1 });
    expect(proy[0].slice(0, 9)).toEqual(['Fecha/Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', 'U1 TAP 2 [V]', 'U2 TAP 2 [V]', 'U3 TAP 2 [V]', 'SOBRE+6%', 'SUB-6%']);
    expect(proy[1][4]).toBeCloseTo(14256 * 13200 / 13800, 2); // primer registro (alto) proyectado
    const fila = txt => proy.find(f => f.includes(txt));
    expect(fila('Posición propuesta')).toContain('2 (placa 13800 V)');
    const resumen = proy[proy.indexOf(fila('Registros Totales')) + 1].filter(v => v !== undefined && v !== null && v !== '');
    expect(resumen.slice(-2)).toEqual([0, 'DENTRO DE TOLERANCIA']);
    const pos2 = proy.find(f => f[10] === 2 && f[11] === 13800);
    expect(pos2).toContain('propuesta · recomendado (menor cambio que deja DT) · menor FebNoPer');
    expect(proy.filter(f => typeof f[10] === 'number' && f[11] >= 12540 && f[11] <= 14400)).toHaveLength(5);
    const zp = XLSX.CFB.read(bp, { type: 'buffer' });
    const chartP = Buffer.from(XLSX.CFB.find(zp, '/xl/charts/chart2.xml').content).toString();
    expect(chartP).toContain('TENSIÓN PROMEDIO MEDIDA Y PROYECTADA EN TAP 2');
    expect(chartP).toContain("'Proyección TAP'!$E$2:$E$145");
    expect(chartP).toContain('A6A6A6'); // la medida en gris; la proyectada con el color de la fase

    const da = await bajar('Excel de armónicos');
    expect(da.suggestedFilename()).toBe('RE1920264560_Armonicos.xlsx');
    const ba = require('fs').readFileSync(await da.path());
    const wa = XLSX.read(ba);
    expect(wa.SheetNames).toEqual(['Detalle_V', 'Detalle_I', 'Resumen_Armonicos', 'Resumen_Compacto', 'Graficos']);
    const res = XLSX.utils.sheet_to_json(wa.Sheets.Resumen_Armonicos, { header: 1 });
    const h5 = res.find(f => f[0] === 'H5 - TDI');
    expect(h5.slice(1, 2)).toEqual(['6.0%']);
    expect(h5.slice(5, 8)).toEqual([15, 0, 0]);
    expect(h5.slice(11, 14)).toEqual(['NO CUMPLE', 'CUMPLE', 'CUMPLE']);
    expect(XLSX.utils.sheet_to_json(wa.Sheets.Detalle_V, { header: 1 })[0].slice(0, 5)).toEqual(['Fecha y Hora', 'VDAT F1 (%)', 'VDAT F2 (%)', 'VDAT F3 (%)', 'TDI H2 F1 (%)']);
    const za = XLSX.CFB.read(ba, { type: 'buffer' });
    const espectro = Buffer.from(XLSX.CFB.find(za, '/xl/charts/chart1.xml').content).toString();
    expect(espectro).toContain('<c:barChart>');
    expect(espectro).toContain("'Graficos'!$B$2:$B$25"); // límite de la Tabla 4
    expect(XLSX.CFB.find(za, '/xl/charts/chart4.xml')).toBeTruthy();
  });
});

// ── Expedientes de reclamo ──
test.describe('Expedientes de reclamo', () => {
  // Correo como queda al copiarlo de Outlook (datos inventados)
  const CORREO = [
    'RE182026999 _ RV: WO-123456 , CT20001 , Se requiere el estudio de voltaje , COLONIA PRUEBA, MUNICIPIO PRUEBA LA LIBERTAD',
    'Buenas tardes David.',
    'Favor su apoyo con la atención de este requerimiento.',
    'RE182026999',
    'Identificación del Punto de medición',
    'ID Usuario:\t900999',
    'Nombre del Usuario:\tUSUARIO INVENTADO',
    'Dirección:',
    'CALLE INVENTADA 5, SAN SALVADOR',
    'Centro MT/BT ó Corte:\tDS999999',
    'Medidor\t999999-XT',
  ].join('\n');

  test('procesos: MT/BT × campaña/reclamo con sus etapas y la etapa actual (Fase 1)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const t = await import('/js/domain/trabajo.js'); const ex = await import('/js/domain/expedientes.js');
      const claves = [
        t.procesoDe({ caso: 'CR112026001', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT' }),
        t.procesoDe({ caso: 'RE1O2026203', areaInstalacion: 'CPT MT' }),
        t.procesoDe({ codigo: 'CR1N2026201', area: 'CPT MT' }),
        t.procesoDe({ codigo: 'RE1D2026777', area: 'CPT BT' }),
        t.procesoDe({ caso: 'DS200002', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', reclamo: { id: 'RE-D2026777', n: 1, punto: 'DS' } }),
        t.procesoDe({ caso: 'DA1O2026011O00', areaInstalacion: 'CPT MT' }),
        t.procesoDe({ caso: 'MEDICION-ESPECIAL', areaInstalacion: 'CPT MT' }),
      ].map(p => p.clave);
      const meses = [t.periodoCampana('CR1O2026201'), t.periodoCampana('CR1N2026201'), t.periodoCampana('CR1D2026201'), ex.partesCodigoRE('RE1O2026203')];
      const linea = t.lineaProceso('BT-RE', { expediente: true, despacho: true }, { esFT: false }).map(e => `${e.k}:${e.estado}`);
      const lineaFT = t.lineaProceso('MT-RE', { expediente: true, instalacion: true, retiro: true, analisis: true, informe: true }, { esFT: true }).map(e => e.estado);
      return { claves, meses, linea, lineaFT, da: t.etapasProceso('MT-DA').length, req: t.etapasProceso('MT-REQ').length, btcr: t.etapasProceso('BT-CR').map(e => e.k) };
    });
    expect(r.claves).toEqual(['BT-CR', 'MT-RE', 'MT-CR', 'BT-RE', 'BT-RE', 'MT-DA', 'MT-REQ']);
    expect(r.meses.slice(0, 3).map(m => m.mes)).toEqual([10, 11, 12]);
    expect(r.meses[3]).toEqual({ n: 1, resto: 'O2026203' });
    expect(r.linea).toEqual(['expediente:hecho', 'despacho:hecho', 'retiro:actual', 'analisis:pendiente', 'estudio:pendiente', 'memo:pendiente', 'seguimiento:no_aplica', 'remedicion:no_aplica', 'cierre:no_aplica']);
    expect(r.lineaFT).toEqual(['hecho', 'hecho', 'hecho', 'hecho', 'hecho', 'actual', 'pendiente', 'pendiente']); // seguimiento, remedición y correo de cierre
    expect([r.da, r.req]).toEqual([0, 0]); // DA, DF y requerimientos sin línea por ahora
    expect(r.btcr).toEqual(['listado', 'fechas', 'resultados', 'seguimiento', 'estudio', 'memo', 'remedicion', 'cierre']);
  });

  test('lee el asunto y la tabla del correo de DELSUR', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async c => (await import('/js/domain/expedientes.js')).leerCorreoReclamo(c), CORREO);
    expect(r).toEqual({ codigo: 'RE182026999', wo: 'WO-123456', ct: 'CT20001', motivo: 'Se requiere el estudio de voltaje', zona: 'COLONIA PRUEBA, MUNICIPIO PRUEBA LA LIBERTAD', nc: '900999', nombre: 'USUARIO INVENTADO', direccion: 'CALLE INVENTADA 5, SAN SALVADOR', corte: 'DS999999', medidor: '999999-XT' });
  });

  test('acepta los códigos de octubre, noviembre y diciembre (O, N, D)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async c => {
      const m = await import('/js/domain/expedientes.js');
      return {
        partes: ['RE1O2026201', 'RE1N2026201', 'RE2D2026201', 'RE182026201', 'RE-2026-01'].map(m.partesCodigoRE),
        clave: m.claveExpediente('RE1O2026201'),
        correo: m.leerCorreoReclamo(c.replace('RE182026999', 'RE1O2026999').replace('RE182026999', 'RE1O2026999')).codigo,
      };
    }, CORREO);
    expect(r.partes).toEqual([{ n: 1, resto: 'O2026201' }, { n: 1, resto: 'N2026201' }, { n: 2, resto: 'D2026201' }, { n: 1, resto: '82026201' }, null]);
    expect(r.clave).toBe('RE-O2026201');
    expect(r.correo).toBe('RE1O2026999');
  });

  test('recorrido del reclamo: qué sigue, plazo y pasos en cada estado (MT y BT, abierto, FT y cerrado)', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { listaExpedientes } = await import('/js/domain/expedientes.js'); const { recorridoExpediente } = await import('/js/domain/recorrido.js');
      const hoy = '2026-09-23'; const res = feb => ({ fecha: '2026-09-17', resultado: { tension: { febNoPer: feb, estado: feb > 0.05 ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA' } } });
      const inst = (mas = {}) => ({ id: 'i', serie: 'SN-1', caso: 'RE192026900', fechaInstalacion: '2026-09-08', fechaRetiro: '2026-09-16', areaInstalacion: 'CPT MT', ...mas });
      const ret = { retirado: true, fechaRetiroReal: '2026-09-16' };
      const ver = (exp, regs) => {
        const e = listaExpedientes({ 'RE-92026900': { codigo: 'RE192026900', area: 'CPT MT', recibido: '2026-08-30', lat: 13.6, lng: -89.2, ...exp } }, regs, hoy)[0];
        const x = recorridoExpediente(e, regs, hoy);
        return { sigue: x.sigue && [x.sigue.k, x.sigue.titulo], plazo: x.plazo.titulo, pasos: x.mediciones.map(m => m.pasos.map(p => `${p.k}:${p.estado}`).join(' ')) };
      };
      const visto = { ft: { solucion: { hitos: { inspeccion: { fecha: '2026-09-19', por: 'X' } } } } };
      const bt = { area: 'CPT BT' }; const cs = { areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaRegistro: '2026-09-07' };
      const ds = { ...inst({ ...cs, ...ret }), id: 'd', caso: 'DS1', reclamo: { id: 'RE-92026900', n: 1, punto: 'DS' }, analisisReclamo: res(0.01) };
      const entregado = { informeEntregado: { fecha: '2026-09-20', por: 'X' } };
      return {
        nuevo: ver({ lat: null, lng: null }, []), campo: ver({}, [inst({ fechaInstalacion: '2026-09-12' })]), retirado: ver({}, [inst(ret)]),
        inspeccion: ver({}, [inst({ ...ret, analisisReclamo: res(0.01) })]), informe: ver(visto, [inst({ ...ret, analisisReclamo: res(0.01) })]), cerrado: ver({}, [inst({ ...ret, analisisReclamo: res(0.01), ...entregado })]),
        sinUbicar: ver({ lat: null, lng: null }, [inst({ ...ret, analisisReclamo: res(0.01), ...entregado })]),
        ft: ver({}, [inst({ ...ret, analisisReclamo: res(0.09), ...entregado })]),
        ftAvisado: ver({ ft: { aviso: { fecha: '2026-09-18' } } }, [inst({ ...ret, analisisReclamo: res(0.09), ...entregado })]),
        btNuevo: ver(bt, []), btVisita: ver(bt, [inst({ ...cs, ...ret, analisisReclamo: res(0.09) }), ds]), btEstudio: ver({ ...bt, ...visto }, [inst({ ...cs, ...ret, analisisReclamo: res(0.09) }), ds]),
        // Remedición retirada y analizada, sin marcar informe: [área, FebNoPer inicial]
        ...Object.fromEntries([['remBT', bt, 0.09], ['remMT', {}, 0.09], ['remDT', bt, 0.01]].map(([k, area, feb]) => [k, ver({ ...area, estudio: { diagnostico: 'x', memo: { codigo: 'M-1' } }, ft: { aviso: { fecha: '2026-09-18' } } },
          [inst({ ...cs, ...ret, fechaRetiroReal: '2026-08-20', fechaInstalacion: '2026-08-12', analisisReclamo: res(feb), ...entregado }), { ...ds, fechaInstalacion: '2026-08-12' }, inst({ ...cs, ...ret, id: 'r', caso: 'RE292026900', analisisReclamo: res(0.01) })])])),
        btMemo: ver({ ...bt, estudio: { diagnostico: 'x', puntos: { a: {} } } }, [inst({ ...cs, ...ret, analisisReclamo: res(0.01) }), ds]),
        ...Object.fromEntries([['Cargar', {}], ['Correo', { remCargada: { fecha: '2026-09-22', por: 'X' } }], ['Fin', { remCargada: { fecha: '2026-09-22', por: 'X' }, correoDT: { fecha: '2026-09-23', por: 'X' } }]].flatMap(([k, hitos]) => {
          const ft = { remedicion: { normalizado: true, fecha: '2026-09-21', codigo: 'RE292026900' }, solucion: { hitos } }; const mal = { ...ret, analisisReclamo: res(0.09), ...entregado };
          return [[`bt${k}`, ver({ ...bt, estudio: { diagnostico: 'x', memo: { codigo: 'M-1' } }, ft }, [inst({ ...cs, ...mal }), ds])], [`mt${k}`, ver({ ft }, [inst(mal)])]];
        })),
      };
    });
    expect(r.nuevo).toEqual({ sigue: ['ubicado', 'Ubicar al usuario e instalar'], plazo: 'Sin instalar', pasos: ['recibido:ok ubicado:act instalado:fal retirado:fal analizado:fal subida:fal inspeccion:fal informe:fal'] });
    expect(r.campo.sigue).toEqual(['retirado', 'Retirar el equipo']); expect(r.campo.plazo).toBe('Retiro atrasado 3 días');
    expect(r.retirado.sigue).toEqual(['analizado', 'Analizar la medición']); expect(r.retirado.plazo).toBe('Inspección en 2 días');
    // La inspección va después del análisis y antes del informe (y del estudio en BT), salga DT o FT; se puede saltar
    expect(r.inspeccion).toEqual({ sigue: ['inspeccion', 'Hacer la inspección'], plazo: 'Inspección en 2 días', pasos: ['recibido:ok ubicado:ok instalado:ok retirado:ok analizado:ok subida:fal inspeccion:act informe:fal'] });
    expect(r.btVisita.sigue).toEqual(['inspeccion', 'Hacer la inspección']);
    expect(r.informe).toEqual({ sigue: ['informe', 'Entregar el informe'], plazo: 'Informe en 6 días', pasos: ['recibido:ok ubicado:ok instalado:ok retirado:ok analizado:ok subida:sin inspeccion:ok informe:act'] });
    expect(r.cerrado).toEqual({ sigue: null, plazo: 'Cerrado', pasos: ['recibido:ok ubicado:ok instalado:ok retirado:ok analizado:ok subida:ok inspeccion:ok informe:ok'] });
    expect(r.sinUbicar.sigue).toEqual(['ubicado', 'Ubicar al usuario']);
    expect(r.ft).toEqual({ sigue: ['aviso', 'Avisar a DELSUR por correo'], plazo: '9.00 %', pasos: ['recibido:ok ubicado:ok instalado:ok retirado:ok analizado:mal subida:ok inspeccion:ok informe:ok aviso:act solucion:fal remedicion:fal normalizado:fal cierre:fal'] });
    expect(r.ftAvisado.sigue).toEqual(['solucion', 'Subir el caso al sistema']);
    expect(r.btNuevo).toEqual({ sigue: ['despachado', 'Despachar los equipos'], plazo: 'Sin instalar', pasos: ['recibido:ok ubicado:ok despachado:act instalado:fal retirado:fal analizado:fal subida:fal inspeccion:fal estudio:fal memo:fal informe:fal'] });
    expect(r.btEstudio.sigue).toEqual(['estudio', 'Hacer el estudio']);
    expect(r.btEstudio.pasos[0]).toBe('recibido:ok ubicado:ok despachado:ok instalado:ok retirado:ok analizado:mal subida:sin inspeccion:ok estudio:act memo:fal informe:fal solucion:fal remedicion:fal normalizado:fal cierre:fal'); // en BT no va el aviso
    // En un FT de BT la remedición no lleva informe: sigue el caso. En MT, y en un DT de BT, sí
    expect(r.remBT.sigue[0]).not.toBe('informe'); expect(r.remBT.pasos).toHaveLength(2); expect(r.remBT.pasos[0]).toContain('informe:ok'); expect(r.remBT.pasos[1]).toBe('despachado:ok instalado:ok retirado:ok analizado:ok');
    for (const x of [r.remMT, r.remDT]) { expect(x.sigue).toEqual(['informe', 'Entregar el informe de la remedición 1']); expect(x.pasos[1]).toContain('informe:act'); }
    expect(r.btMemo.sigue).toEqual(['memo', 'Hacer el memo CPT I']); // el memo se emite aunque salga DT
    // Un FT se cierra, en BT y en MT, con el correo que lleva el Resumen punto medido: antes hay que cargar la remedición al sistema, que es de donde sale
    for (const [cargar, correo, fin] of [[r.btCargar, r.btCorreo, r.btFin], [r.mtCargar, r.mtCorreo, r.mtFin]]) {
      expect(cargar.sigue).toEqual(['cierre', 'Cargar la remedición al sistema CPT DELSUR']); expect(correo.sigue).toEqual(['cierre', 'Enviar el correo de cierre (DT)']); expect(correo.pasos[0]).toMatch(/ normalizado:ok cierre:act$/);
      expect(fin.sigue).toBeNull(); expect(fin.pasos[0]).toMatch(/ normalizado:ok cierre:ok$/); expect([cargar, correo, fin].map(x => x.plazo)).toEqual(['Normalizado', 'Normalizado', 'Cerrado']);
    }
    // En la compu: pasos, lo que sigue y, a la derecha, accesos, usuario e inspección
    await cerrarAlerta(page); await page.setViewportSize({ width: 1440, height: 900 });
    await nav(page, 'Reclamos'); await page.locator('.exp-card', { hasText: 'RE192026456' }).click();
    await expect(page.locator('.cft-dos .cft-hechas .exp-medicion')).toHaveCount(1); await expect(page.locator('.cft-izq > .cft-sigue')).toContainText('Analizar la medición');
    await page.locator('.cft-der').getByRole('button', { name: 'Abrir la inspección' }).click();
    await expect(page.locator('.cft-izq .insp-sec')).toHaveCount(8); await expect(page.locator('.cft-der')).toContainText('900100');
    await page.getByRole('tab', { name: 'Recorrido' }).click(); await expect(page.locator('.cft-dos')).toHaveCount(1);
  });

  test('inspección de un reclamo FT: se marca con la fecha del formulario, pasa al informe y el caso ya no pide el Resumen punto medido', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026777'] = { codigo: 'RE192026777', nombre: 'USUARIO FT DE PRUEBA', area: 'CPT MT', recibido: '2026-09-01', lat: 13.6, lng: -89.2, inspeccion: { fecha: '2026-09-18' } };
    datos.analizadores.ins = { serie: 'SN-777', caso: 'RE192026777', lugar: 'x', fechaInstalacion: '2026-09-08', fechaRetiro: '2026-09-16', retirado: true, fechaRetiroReal: '2026-09-16', areaInstalacion: 'CPT MT',
      analisisReclamo: { fecha: '2026-09-17', archivos: { tension: 'x.txt' }, resultado: { tension: { febNoPer: 0.09, estado: 'FUERA DE TOLERANCIA' } } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page); await nav(page, 'Reclamos');
    await app.ejecutar(() => { setAreaFiltro('todas'); abrirExpediente('RE-92026777'); });
    const sigue = page.locator('.cft-sigue'); const paso = page.locator('[data-paso="inspeccion"]');
    const hitos = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__DB__.reclamos['RE-92026777'].ft?.solucion?.hitos || {})));
    await expect(sigue).toContainText('Hacer la inspección'); await expect(paso).toHaveClass(/ act /);
    await sigue.getByRole('button', { name: 'Marcar la inspección como hecha' }).click();
    expect(await hitos()).toEqual({ inspeccion: { fecha: '2026-09-18', por: 'David García' } }); // la de la visita, no la de hoy
    await expect(sigue).toContainText('Entregar el informe'); await expect(paso).toContainText('David García');
    await paso.getByRole('button', { name: 'Quitar la inspección como hecha' }).click();
    expect((await hitos()).inspeccion).toBeUndefined(); await expect(sigue).toContainText('Hacer la inspección');
    await sigue.getByRole('button', { name: 'Abrir el formulario de inspección' }).click(); await expect(page.locator('.insp-sec', { hasText: 'Visita' })).toContainText('18/09/2026');
    // En el caso FT de un reclamo no va el correo del Resumen punto medido (en campaña sí)
    await app.ejecutar(() => abrirFT('reclamo', 'RE-92026777'));
    await expect(page.locator('.cft [data-paso="sistema"]')).toHaveCount(1); await expect(page.locator('.cft [data-paso="resumen"]')).toHaveCount(0);
  });

  test('cierre de un reclamo: en BT el DT con trabajos se cierra con el correo de su remedición; el FT, en BT y en MT, cargándola antes al sistema', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); const h = f => ({ fecha: f, por: 'David García' });
    const re = (codigo, nombre, mas) => ({ codigo, nombre, ct: 'CT30003', corte: 'DS30003', nc: '900300', area: 'CPT BT', recibido: '2026-08-20', lat: 13.6, lng: -89.2, ...mas });
    const medida = (caso, dia, febNoPer, min, id, mas = {}) => ({ serie: `SN-${id}`, caso, lugar: 'x', fechaInstalacion: `2026-08-${dia}`, fechaRetiro: `2026-08-${dia + 7}`, retirado: true, fechaRetiroReal: `2026-08-${dia + 7}`, areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', informeEntregado: h('2026-09-12'),
      analisisReclamo: { fecha: '2026-09-10', archivos: { tension: 'x.txt' }, params: { fases: 2, nominal: '120', red: 'urbano_bt' }, resultado: { tension: { febNoPer, estado: febNoPer > 0.05 ? 'FUERA DE TOLERANCIA' : 'DENTRO DE TOLERANCIA' }, minimos: { min, fase: '1', limite: 111.6, bajos: min < 111.6 ? 20 : 0, validos: 100 } } }, ...mas });
    const memo = { codigo: 'CPT I-900-2026', descargado: h('2026-09-01') };
    datos.reclamos = { 'RE-82026881': re('RE182026881', 'DENTRO CON TRABAJOS', { trabajosDT: { mandados: { motivo: 'Mínimos bajos', ...h('2026-09-01') } }, estudio: { diagnostico: 'x', memo, cierre: { trabajos: { a: { texto: 'Cambiar la acometida', n: 1, fecha: '2026-09-05', orden: 1 }, b: { texto: 'Balancear cargas', n: 1, fecha: '2026-09-02', orden: 2 } } } } }),
      'RE-82026882': re('RE182026882', 'FUERA YA NORMALIZADO', { estudio: { diagnostico: 'x', memo }, ft: { remedicion: { normalizado: true, fecha: '2026-08-20', codigo: 'RE282026882' }, solucion: { hitos: { ejecutado: h('2026-08-19') } } } }),
      'RE-82026883': re('RE182026883', 'DE MT YA NORMALIZADO', { area: 'CPT MT', ft: { aviso: h('2026-08-19'), remedicion: { normalizado: true, fecha: '2026-08-20', codigo: 'RE282026883' } } }) };
    const mt = { areaInstalacion: 'CPT MT', areaBeneficiaria: undefined };
    datos.analizadores = { c1: medida('RE182026883', 10, 0.12, 100, 'c1', mt), c2: medida('RE282026883', 20, 0.02, 115, 'c2', mt), a1: medida('RE182026881', 10, 0.012, 104, 'a1'), a2: medida('RE282026881', 20, 0, 114.2, 'a2'), b1: medida('RE182026882', 10, 0.09, 100, 'b1'), b2: medida('RE282026882', 20, 0.01, 115, 'b2') };
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos }); await cerrarAlerta(page); page.on('dialog', d => d.accept());
    const sigue = page.locator('.cft-sigue'); const v = page.locator('.modal.correo-ft'); const texto = v.locator('#correo-paso-texto'); const paso = n => page.locator(`.exp-medicion[data-n="${n}"] [data-paso="cierre"]`); const db = id => page.evaluate(k => JSON.parse(JSON.stringify(window.__DB__.reclamos[k])), id);
    const abrir = id => app.ejecutar(k => { setAreaFiltro('todas'); switchTab('reclamos'); abrirExpediente(k); }, id);
    // DT con trabajos: la remedición salió bien y solo falta el correo
    await abrir('RE-82026881'); await expect(sigue).toContainText('Enviar el correo de cierre (DT)'); await expect(sigue).toContainText('Lleva el Resumen punto medido de RE282026881'); await expect(page.locator('#app')).not.toContainText(/memo de cierre/i);
    await sigue.getByRole('button', { name: 'Preparar el correo de cierre' }).click(); await expect(v.locator('#correo-paso-asunto')).toHaveValue('Cierre del caso RE182026881, dentro de tolerancia');
    await expect(texto).toHaveValue('Buenos días estimados.\n\nLes informo que la remedición RE282026881 se encuentra dentro de tolerancia, con un FebNoPer de 0.00%. La medición inicial RE182026881 también resultó dentro de tolerancia, con 1.20%, y se mandaron trabajos por mínimos bajos.\n\nLos trabajos se ejecutaron entre el 02/09/2026 y el 05/09/2026. Adjunto el Resumen punto medido de la remedición.');
    await v.getByRole('button', { name: 'Ya lo envié' }).click(); expect((await db('RE-82026881')).trabajosDT.correo).toEqual({ n: 2, fecha: '2026-09-23', por: 'Francisco Chulo' }); expect((await db('RE-82026881')).ft).toBeUndefined(); // no se vuelve caso FT
    await expect(sigue).toHaveCount(0); await expect(page.locator('.cft-plazo')).toContainText('Cerrado'); await expect(paso(2)).toHaveClass(/ ok /); await expect(paso(2)).toContainText('Correo de cierre'); await expect(paso(1)).toHaveCount(0);
    // En el estudio se ve enviado y compara la medición que motivó los trabajos, no la remedición
    const est = await page.evaluate(async () => {
      const x = await import('/js/domain/expedientes.js'); const { state } = await import('/js/state.js'); const { remedicionDeReclamo } = await import('/js/domain/cierre-caso.js');
      const e = { ...state.reclamos['RE-82026881'], id: 'RE-82026881' }; const m = x.medicionesExpediente(e, state.records, '2026-09-23'); const con = n => [...m, { n, codigo: `RE${n}82026881`, puntos: [], inst: { id: `a${n}`, fechaInstalacion: '2026-09-15' }, resultado: null }];
      return { usuario: x.puntosEstudioDeReclamo(e, m).map(p => [p.rol, p.instId]), rem: [remedicionDeReclamo(m, e).codigo, remedicionDeReclamo(con(3), e).codigo, remedicionDeReclamo(m, { ...e, trabajosDT: null })] };
    });
    expect(est).toEqual({ usuario: [['usuario', 'a1']], rem: ['RE282026881', 'RE282026881', null] }); // sin analizar la tercera, vale la segunda
    await app.ejecutar(() => estudioReclamo('RE-82026881', 'cierre')); await expect(page.locator('.est-cierre .eqf-t .pil').first()).toHaveText('Enviado el 23/09/2026'); await expect(page.locator('.est-cierre .rem-datos')).toContainText('RE282026881'); await page.locator('.back-btn').click();
    await paso(2).getByRole('button', { name: 'Quitar el correo de cierre como enviado' }).click(); await expect(sigue).toContainText('Enviar el correo de cierre (DT)'); expect((await db('RE-82026881')).trabajosDT.correo).toBeUndefined();
    await sigue.getByRole('button', { name: 'Marcar el correo de cierre como enviado' }).click(); await expect(page.locator('.cft-plazo')).toContainText('Cerrado');
    // FT que ya se normalizó: se carga la remedición al sistema y de ahí sale lo que lleva el correo. Son los pasos del caso FT
    const lista = page.locator('.exp-card', { hasText: 'FUERA YA NORMALIZADO' }).locator('.rec-bd'); await page.evaluate(() => { document.querySelector('.back-btn').click(); setRecFiltro('cerrados'); }); await expect(lista).toHaveText('Falta el correo de cierre');
    await abrir('RE-82026882'); await expect(page.locator('.cft-plazo')).toContainText('Normalizado'); await expect(page.locator('.cft-plazo')).toContainText('Falta el correo de cierre'); await expect(sigue).toContainText('Cargar la remedición al sistema CPT DELSUR'); await expect(sigue).toContainText('De ahí sale el Resumen punto medido de RE282026882, para el correo de cierre'); await sigue.getByRole('button', { name: 'Marcar la remedición como cargada al sistema' }).click();
    await expect(sigue).toContainText('Enviar el correo de cierre (DT)'); await expect(paso(1)).toContainText('Remedición cargada al sistema el 23/09/2026'); await sigue.getByRole('button', { name: 'Preparar el correo de cierre' }).click(); await expect(texto).toHaveValue(/La medición inicial RE182026882 había resultado fuera de tolerancia con 9\.00%\.\n\nLos trabajos se ejecutaron el 19\/08\/2026\./);
    await v.getByRole('button', { name: 'Ya lo envié' }).click(); const ft = (await db('RE-82026882')).ft.solucion.hitos; expect([ft.remCargada.fecha, ft.correoDT.fecha]).toEqual(['2026-09-23', '2026-09-23']); await expect(sigue).toHaveCount(0); await expect(paso(1)).toHaveClass(/ ok /);
    await expect(page.locator('.cft-plazo')).toContainText('Cerrado'); await page.locator('.back-btn').click(); await expect(lista).toHaveText('Cerrado');
    // En MT, igual cuando salió FT
    await expect(page.locator('.exp-card', { hasText: 'DE MT YA NORMALIZADO' }).locator('.rec-bd')).toHaveText('Falta el correo de cierre'); await expect(page.locator('.exp-card', { hasText: 'DE MT YA NORMALIZADO' })).toHaveCSS('opacity', '1'); await abrir('RE-82026883'); await expect(page.locator('.cft-plazo')).toContainText('Normalizado'); await expect(sigue).toContainText('De ahí sale el Resumen punto medido de RE282026883, para el correo de cierre');
    await sigue.getByRole('button', { name: 'Marcar la remedición como cargada al sistema' }).click(); await sigue.getByRole('button', { name: 'Preparar el correo de cierre' }).click(); await expect(v.locator('#correo-paso-asunto')).toHaveValue('Cierre del caso RE182026883, dentro de tolerancia'); await expect(v.locator('.aviso')).toHaveCount(0);
    await v.getByRole('button', { name: 'Ya lo envié' }).click(); await expect(sigue).toHaveCount(0); await expect(page.locator('.cft-plazo')).toContainText('Cerrado'); await expect(paso(1)).toHaveClass(/ ok /);
  });

  test('trabajos de un reclamo DT con mínimos bajos: avisa, se mandan, queda abierto, pasan al estudio y se cierra al remedir', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); const dt = { tension: { febNoPer: 0.01, estado: 'DENTRO DE TOLERANCIA' } };
    datos.reclamos['RE-92026888'] = { codigo: 'RE192026888', ct: 'CT30003', corte: 'DS30003', nc: '900300', nombre: 'USUARIO DT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-01', lat: 13.6, lng: -89.2, estudio: { diagnostico: 'x', memo: { codigo: 'CPT I-900-2026' }, puntos: { a: { rol: 'usuario' } } } };
    // Análisis guardado antes de que se guardaran los mínimos: se leen de su TXT
    datos.analizadores.dt = { serie: 'SN-801', caso: 'RE192026888', lugar: 'x', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', retirado: true, fechaRetiroReal: '2026-09-09', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT',
      analisisReclamo: { fecha: '2026-09-10', archivos: { tension: 'x.txt' }, params: { fases: 2, nominal: '120', red: 'urbano_bt' }, resultado: dt }, informeEntregado: { fecha: '2026-09-12', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await page.evaluate(async t => { const { comprimir } = await import('/js/actions/analisis-reclamo.js'); window.__DB__.archivosReclamo = { dt: { tension: { nombre: 'x.txt', gz: await comprimir(t) } } }; }, txtBT({ u: i => (i < 20 ? 112.5 : 120) }));
    await nav(page, 'Reclamos');
    await app.ejecutar(() => { setAreaFiltro('todas'); abrirExpediente('RE-92026888'); });
    const sigue = page.locator('.cft-sigue');
    await expect(sigue).toContainText('Salió DT, pero con muchos mínimos bajos');
    await expect(sigue).toContainText('La mínima llegó a 111.5 V y el límite es 111.6 V. Bajó del límite en 20 de 144 registros (14 %)');
    await expect(page.locator('.cft-plazo')).toContainText('Cerrado');
    // Mandar un trabajo: el reclamo se vuelve a abrir, sin ser caso FT
    await sigue.getByRole('button', { name: 'Mandar trabajos', exact: true }).click();
    await expect(page.locator('#tdt-motivo')).toHaveValue('Mínimos bajos');
    await page.getByRole('button', { name: 'Mandar trabajo', exact: true }).click();
    await expect(page.locator('.toast')).toContainText('Escribe qué trabajo');
    await page.locator('#tdt-texto').fill('Cambiar el transformador a 50 kVA'); await page.locator('#tdt-wo').fill('WO-700101'); await page.locator('#tdt-para').fill('2026-09-26');
    await page.getByRole('button', { name: 'Mandar trabajo', exact: true }).click();
    const db = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__DB__.reclamos['RE-92026888'])));
    let e = await db(); const [tid, t] = Object.entries(e.estudio.cierre.trabajos)[0];
    expect(t).toMatchObject({ texto: 'Cambiar el transformador a 50 kVA', wo: 'WO-700101', para: '2026-09-26', n: 1 });
    expect(e.trabajosDT.mandados).toEqual({ motivo: 'Mínimos bajos', fecha: '2026-09-23', por: 'David García' });
    await expect(page.locator('.cft-plazo')).toContainText('Trabajos en proceso'); await expect(page.locator('.exped-chip')).toHaveText('0/1');
    await expect(sigue).toContainText('Cambiar el transformador a 50 kVA'); await expect(sigue).toContainText('para el 26/09/2026, en 3 días');
    const caja = page.locator('.tdt');
    await expect(caja).toContainText('0 de 1 hecho'); await expect(caja.locator('.mal')).toHaveText('111.5 V'); await expect(caja).toContainText('Sin remedir');
    await app.ejecutar(() => goBack());
    await expect(page.locator('.exp-card', { hasText: 'RE192026888' }).locator('.rec-bd')).toHaveText('Trabajos 0 de 1');
    await app.ejecutar(() => abrirExpediente('RE-92026888'));
    // Hecho: toca remedir, y el trabajo ya está en el cierre del estudio
    await sigue.getByRole('button', { name: 'Marcar hecho' }).click();
    expect((await db()).estudio.cierre.trabajos[tid].fecha).toBe('2026-09-23');
    await expect(sigue).toContainText('Remedir'); await expect(sigue.getByRole('button', { name: 'Despachar remedición RE292026888' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Registrar remedición/ })).toHaveCount(1);
    await app.ejecutar(() => estudioReclamo('RE-92026888', 'cierre')); await expect(page.locator('.est-cierre')).toContainText('Todavía no hay remedición analizada: se analiza en el expediente.'); await expect(page.locator('.est-cierre').getByRole('button', { name: /correo/i })).toHaveCount(0);
    await expect(page.locator('.est-cierre .ct-texto')).toHaveValue('Cambiar el transformador a 50 kVA'); await expect(page.locator('.est-cierre .ct-fecha')).toHaveValue('2026-09-23');
    await page.locator('.back-btn').click();
    // Corregir y quitar: sin trabajos vuelve a quedar cerrado
    await caja.locator('.exp-punto-main').click();
    await page.locator('#tdt-fecha').fill('2026-09-22'); await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    e = await db(); expect(e.estudio.cierre.trabajos[tid]).toMatchObject({ fecha: '2026-09-22', wo: 'WO-700101' }); expect(e.trabajosDT.mandados.fecha).toBe('2026-09-23');
    await caja.locator('.exp-punto-main').click(); await page.getByRole('button', { name: 'Quitar el trabajo' }).click();
    await expect(caja).toHaveCount(0); expect((await db()).trabajosDT?.mandados).toBeUndefined();
    await sigue.getByRole('button', { name: 'No hace falta mandar trabajos' }).click();
    expect((await db()).trabajosDT.sinTrabajos).toEqual({ n: 1, fecha: '2026-09-23', por: 'David García' });
    await expect(sigue).toHaveCount(0); await expect(page.getByRole('button', { name: 'Mandar a hacer trabajos' })).toBeVisible(); // se puede cambiar de idea
    // El resto del camino: remedición con mínimos bajos o buenos, correo de cierre solo en BT, y FT manda sobre los trabajos
    const r = await page.evaluate(async () => {
      const { listaExpedientes } = await import('/js/domain/expedientes.js'); const { recorridoExpediente } = await import('/js/domain/recorrido.js'); const { minimosTension } = await import('/js/domain/reclamo.js');
      const inst = (n, min, mas = {}) => ({ id: 'i' + n, serie: 'S' + n, caso: `RE${n}92026900`, fechaInstalacion: '2026-09-0' + n, retirado: true, fechaRetiroReal: '2026-09-1' + n, areaInstalacion: 'CPT MT', informeEntregado: { fecha: '2026-09-15', por: 'X' },
        analisisReclamo: { resultado: { tension: { febNoPer: 0, estado: 'DENTRO DE TOLERANCIA' }, minimos: { min, fase: '1', limite: 111.6, bajos: min < 110 ? 20 : 5, validos: 100 } } }, ...mas });
      const ver = (area, cierre, regs, mas = {}) => {
        const e = listaExpedientes({ 'RE-92026900': { codigo: 'RE192026900', area, recibido: '2026-08-30', lat: 1, lng: 1, estudio: { diagnostico: 'x', memo: { codigo: 'M' }, cierre: { trabajos: { a: { texto: 'T', n: 1, fecha: '2026-09-20' } }, ...cierre } }, trabajosDT: { mandados: { motivo: 'm' } }, ...mas } }, regs, '2026-09-23')[0];
        const x = recorridoExpediente(e, regs, '2026-09-23'); return [e.resumen.estado, x.sigue?.k || null, x.plazo.titulo, x.plazo.detalle];
      };
      const ft = { analisisReclamo: { resultado: { tension: { febNoPer: 0.2, estado: 'FUERA DE TOLERANCIA' } } } }; const correo = n => ({ trabajosDT: { mandados: { motivo: 'm' }, correo: { n, fecha: '2026-09-22', por: 'X' } } });
      return { bt: ver('CPT BT', {}, [inst(1, 104), inst(2, 114.2)]), btFin: ver('CPT BT', {}, [inst(1, 104), inst(2, 114.2)], correo(2)), btDeAntes: ver('CPT BT', { codigo: 'C' }, [inst(1, 104), inst(2, 114.2)]), btOtra: ver('CPT BT', {}, [inst(1, 104), inst(2, 114.2), inst(3, 114.3)], correo(2)), mtFin: ver('CPT MT', {}, [inst(1, 104), inst(2, 114.2)]),
        bajos: ver('CPT BT', {}, [inst(1, 104), inst(2, 106)]), otraVez: ver('CPT MT', { trabajos: { a: { texto: 'T', n: 1, fecha: '2026-09-20' }, b: { texto: 'Otro', n: 2 } } }, [inst(1, 104), inst(2, 106)]),
        remFT: ver('CPT BT', {}, [inst(1, 104), inst(2, 0, ft)]), sinMandar: ver('CPT BT', {}, [inst(1, 114)], { trabajosDT: null }), pocos: ver('CPT MT', {}, [inst(1, 110.5)], { trabajosDT: null }),
        min: minimosTension({ 1: { v: [120, 120, 50, null], min: [104.04, 0, 40, null] }, 2: { v: [120, 113, 120, 120], min: [118, 110, 118, 118] } }, ['1', '2'], 120, 0.07), sinColumna: minimosTension({ 1: { v: [120], min: null } }, ['1'], 120, 0.07) };
    });
    expect(r.bt.slice(0, 2)).toEqual(['abierto', 'cierre']);
    expect(r.btFin).toEqual(['cerrado', null, 'Cerrado', 'Los mínimos mejoraron, de 104 V a 114.2 V']); expect(r.btDeAntes).toEqual(r.btFin); // el que se cerró con un código no se reabre
    expect(r.btOtra.slice(0, 2)).toEqual(['abierto', 'cierre']); // se remidió otra vez: el correo de la anterior no la cierra
    expect(r.mtFin.slice(0, 3)).toEqual(['cerrado', null, 'Cerrado']);
    expect(r.bajos.slice(0, 2)).toEqual(['abierto', 'decidir']);
    expect(r.otraVez.slice(0, 3)).toEqual(['abierto', 'trabajo', 'Trabajos en proceso']);
    expect(r.remFT[0]).toBe('ft');
    expect(r.sinMandar.slice(0, 2)).toEqual(['cerrado', null]); // trabajos escritos solo en el estudio no lo abren
    expect(r.pocos.slice(0, 2)).toEqual(['cerrado', null]); // hasta el 5 % de los registros no pregunta
    expect(r.min).toEqual({ min: 104, fase: '1', limite: 111.6, bajos: 2, validos: 2 }); // sin cortes ni huecos
    expect(r.sinColumna).toBeNull();
  });

  test('despachar la remedición desde un reclamo DT: solo el usuario, ligada al reclamo y sin volverlo caso FT', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos['RE-92026888'] = { codigo: 'RE192026888', ct: 'CT30003', corte: 'DS30003', nc: '900300', nombre: 'USUARIO DT DE PRUEBA', direccion: 'CALLE INVENTADA 9', area: 'CPT BT', recibido: '2026-09-01', lat: 13.6, lng: -89.2 };
    datos.analizadores.dt = { serie: 'SN-801', caso: 'RE192026888', lugar: 'x', fechaInstalacion: '2026-09-05', fechaRetiro: '2026-09-13', retirado: true, fechaRetiroReal: '2026-09-13', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT',
      analisisReclamo: { fecha: '2026-09-14', resultado: { tension: { febNoPer: 0.01, estado: 'DENTRO DE TOLERANCIA' } } }, informeEntregado: { fecha: '2026-09-15', por: 'David García' } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => { setAreaFiltro('todas'); abrirExpediente('RE-92026888'); });
    await expect(page.locator('.cft-plazo')).toContainText('Cerrado');
    await page.getByRole('button', { name: 'Despachar remedición RE292026888' }).click();
    const modal = page.locator('.modal.hoja');
    await expect(modal.locator('.desp-rec')).toHaveCount(1);
    await expect(modal.locator('.desp-rec.sel')).toContainText('RE292026888'); await expect(modal).toContainText('FebNoPer 1%');
    await modal.locator('input[type=date]').first().fill('2026-09-23'); await modal.locator('input[type=date]').first().dispatchEvent('change');
    await expect(modal.locator('input[type=date]').nth(1)).toHaveValue('2026-10-01'); // 8.º día
    const libre = await page.evaluate(async () => (await import('/js/views/fechas.js')).equiposLibres()[0].serie);
    await modal.locator('input[type=search]').fill(libre); await modal.locator('input[type=search]').dispatchEvent('change');
    await modal.getByRole('button', { name: /Revisar despacho/ }).click();
    await page.getByRole('button', { name: 'Despachar 1 equipo' }).click();
    const inst = (await app.escrituras()).filter(([op, ruta]) => op === 'push' && ruta === 'analizadores').map(e => e[2]);
    expect(inst).toHaveLength(1);
    expect(inst[0]).toMatchObject({ caso: 'RE292026888', serie: libre, areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaInstalacion: '2026-09-23' });
    expect(inst[0].reclamo).toBeUndefined();
    await page.locator('.modal-overlay').evaluateAll(ms => ms.forEach(m => m.remove()));
    // En el reclamo: la remedición despachada solo al usuario, abierto otra vez y sin caso FT
    await nav(page, 'Reclamos');
    await app.ejecutar(() => { setAreaFiltro('todas'); abrirExpediente('RE-92026888'); });
    const rem = page.locator('.exp-medicion').nth(1);
    await expect(rem).toContainText('Remedición 1'); await expect(rem.locator('.cft-p.ok[data-paso="despachado"]')).toContainText('Usuario, a Campos y Servicios');
    await expect(rem).not.toContainText('Falta el equipo del DS');
    await expect(page.locator('.cft-plazo')).not.toContainText('Cerrado'); await expect(page.locator('.exped-chip', { hasText: 'FT' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Despachar remedición/ })).toHaveCount(0);
    // En Seguimiento FT no aparece
    await nav(page, 'Seguimiento FT');
    await expect(app$(page)).not.toContainText('USUARIO DT DE PRUEBA');
  });

  test('nuevo reclamo desde el correo: crea el expediente y lleva a registrar la instalación', async ({ page }) => {
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    // Las instalaciones RE sueltas no son expedientes: solo aparece el que se creó a mano
    await expect(page.locator('.exp-card')).toHaveCount(1);
    await page.getByRole('button', { name: 'Nuevo reclamo' }).click();
    await page.locator('#nr-correo').fill(CORREO);
    await page.locator('#nr-correo').blur();
    await expect(page.locator('#nr-nombre')).toHaveValue('USUARIO INVENTADO');
    await expect(page.locator('#nr-wo')).toHaveValue('WO-123456');
    await page.getByRole('button', { name: 'Crear expediente' }).click();
    const creado = (await app.escrituras()).find(([op, ruta]) => op === 'set' && ruta === 'reclamos/RE-82026999');
    expect(creado[2]).toMatchObject({ codigo: 'RE182026999', nc: '900999', medidor: '999999-XT', area: 'CPT MT', recibido: '2026-09-23', creado: { fecha: '2026-09-23', por: 'David García' } });
    await expect(page.locator('.cft-tit')).toContainText('RE182026999');
    await expect(page.locator('#exp-direccion')).toHaveValue('CALLE INVENTADA 5, SAN SALVADOR');
    // Pendiente en el Inicio hasta instalar
    await nav(page, 'Inicio');
    await expect(app$(page)).toContainText('Ubicar e instalar el reclamo RE182026999');
    // Registrar la instalación: formulario con el código y el retiro al 8.º día
    await page.locator('.pendiente', { hasText: 'RE182026999' }).click();
    await expect(page.locator('.cft-sigue')).toContainText('Ubicar al usuario e instalar');
    await page.getByRole('button', { name: 'Registrar instalación' }).click();
    await expect(page.locator('input[oninput*="\'caso\'"]')).toHaveValue('RE182026999');
    await expect(page.locator('input[oninput*="\'fechaRetiro\'"]')).toHaveValue('2026-10-01');
    await expect(page.locator('input[oninput*="\'lugar\'"]')).toHaveValue('USUARIO INVENTADO · CALLE INVENTADA 5, SAN SALVADOR');
  });

  test('las remediciones (RE2…) se ligan al mismo expediente y el FT se sigue como en campañas', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.analizadores.r9.analisisReclamo = { resultado: { tension: { febNoPer: 0.12, estado: 'FUERA DE TOLERANCIA' }, flicker: 'NO CUMPLE' } };
    datos.analizadores.rem = { serie: 'SN-300', caso: 'RE292026456', lugar: 'x', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', areaInstalacion: 'CPT MT' };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    await expect(page.locator('.exp-medicion')).toHaveCount(2);
    await expect(page.locator('.exp-medicion').nth(1)).toContainText('Remedición 1RE292026456');
    await expect(page.locator('.exp-medicion').first()).toContainText('Flicker no cumple');
    await expect(page.locator('.exp-medicion').first().locator('.cft-p[data-paso="remedicion"]')).toContainText('RE292026456 en campo');
    await page.getByRole('button', { name: 'Abrir el caso FT' }).click();
    await page.getByRole('button', { name: 'Marcar aviso enviado por correo' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['set', 'reclamos/RE-92026456/ft/aviso', { fecha: '2026-09-23', por: 'David García' }]);
  });

  test('lista de reclamos: DT o FT y el FebNoPer de cada medición contra el límite de 5 %, sin entrar', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos = { ...datos.reclamos,
      'RE-92026771': { codigo: 'RE192026771', area: 'CPT BT', nombre: 'USUARIO FUERA', recibido: '2026-09-01' },
      'RE-92026772': { codigo: 'RE192026772', area: 'CPT BT', nombre: 'USUARIO DENTRO', recibido: '2026-09-01' },
      'RE-92026773': { codigo: 'RE192026773', area: 'CPT BT', nombre: 'USUARIO ERROR', recibido: '2026-09-01' } };
    const inst = (caso, ini, ret, resultado) => ({ serie: 'SN-' + caso, caso, lugar: 'Usuario', fechaInstalacion: ini, fechaRetiro: ret, areaInstalacion: 'CPT BT', fechaRegistro: ini, retirado: true, fechaRetiroReal: ret, ...(resultado ? { analisisReclamo: { resultado } } : {}) });
    const t = (estado, febNoPer) => ({ tension: { estado, febNoPer } });
    datos.analizadores = { ...datos.analizadores,
      a1: inst('RE192026771', '2026-09-02', '2026-09-09', t('FUERA DE TOLERANCIA', 0.0752)), a2: inst('RE292026771', '2026-09-15', '2026-09-22'),
      a3: inst('RE192026772', '2026-09-02', '2026-09-09', t('DENTRO DE TOLERANCIA', 0.0185)),
      a4: inst('RE192026773', '2026-09-02', '2026-09-09', t('ERROR - NIVEL DE TENSIÓN INCORRECTO', 0)) };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    const fuera = page.locator('.exp-card', { hasText: 'USUARIO FUERA' });
    await expect(fuera.locator('.exp-res')).toHaveCount(2);
    await expect(fuera.locator('.exp-res.ft')).toContainText('Inicial FT 7.52 %');
    await expect(fuera.locator('.exp-res.ft .exp-res-barra i')).toHaveAttribute('style', /left:\s*75\.2%/);
    await expect(fuera.locator('.exp-res.pend')).toContainText('Remedición 1 sin analizar');
    const dentro = page.locator('.exp-card', { hasText: 'USUARIO DENTRO' });
    await expect(dentro.locator('.exp-res.dt')).toHaveText('DT 1.85 %');
    await expect(dentro.locator('.exp-res.dt .exp-res-barra i')).toHaveAttribute('style', /left:\s*18\.5%/);
    await expect(page.locator('.exp-card', { hasText: 'USUARIO ERROR' }).locator('.exp-res')).toHaveText('Error de nivel de tensión');
  });

  test('área: al entrar sale la del usuario; se cambia a Solo MT, Solo BT o Ambas y se mantiene entre pantallas', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos = { 'RE-92026901': { codigo: 'RE192026901', area: 'CPT MT', nombre: 'USUARIO MT', recibido: '2026-09-20' },
      'RE-92026902': { codigo: 'RE192026902', area: 'CPT BT', nombre: 'USUARIO BT', recibido: '2026-09-20' } };
    app = await abrirApp(page, { datos }); // David García es de CPT MT
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    const sel = page.locator('.area-sel').first();
    await expect(sel.locator('button')).toHaveText(['MT', 'BT', 'Ambas']);
    await expect(sel.locator('button.active')).toHaveText('MT');
    await expect(page.locator('.rec-card .rec-nom')).toHaveText(['USUARIO MT']);
    await sel.getByRole('button', { name: 'BT' }).click();
    await expect(page.locator('.rec-card .rec-nom')).toHaveText(['USUARIO BT']);
    // Se mantiene en otra pantalla
    await nav(page, 'Control de casos');
    await expect(page.locator('.area-sel button.active').first()).toHaveText('BT');
    await page.locator('.area-sel').first().getByRole('button', { name: 'Ambas' }).click();
    await nav(page, 'Reclamos');
    await expect(page.locator('.rec-card')).toHaveCount(2);
  });

  test('área: un usuario de CPT BT entra viendo solo BT', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos = { 'RE-92026901': { codigo: 'RE192026901', area: 'CPT MT', nombre: 'USUARIO MT', recibido: '2026-09-20' },
      'RE-92026902': { codigo: 'RE192026902', area: 'CPT BT', nombre: 'USUARIO BT', recibido: '2026-09-20' } };
    app = await abrirApp(page, { datos, usuario: 'Samuel Villalobos' });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await expect(page.locator('.area-sel button.active').first()).toHaveText('BT');
    await expect(page.locator('.rec-card .rec-nom')).toHaveText(['USUARIO BT']);
  });

  test('pantalla de reclamos: conteos de plazos, línea de fechas, orden por urgencia y buscador (DS)', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.reclamos = {
      'RE-92026801': { codigo: 'RE192026801', area: 'CPT BT', nombre: 'USUARIO VENCIDO', recibido: '2026-09-01', corte: 'DS300001' },
      'RE-92026802': { codigo: 'RE192026802', area: 'CPT BT', nombre: 'USUARIO EN CAMPO', recibido: '2026-09-08' },
      'RE-92026803': { codigo: 'RE192026803', area: 'CPT BT', nombre: 'USUARIO ATRASADO', recibido: '2026-09-05' } };
    const inst = (caso, ini, ret) => ({ serie: 'SN-' + caso, caso, lugar: 'Usuario', fechaInstalacion: ini, fechaRetiro: ret || '2026-10-30', areaInstalacion: 'CPT BT', fechaRegistro: ini, ...(ret ? { retirado: true, fechaRetiroReal: ret } : {}) });
    // Hoy 23/9: el 801 se retiró el 9/9 (inspección al 18/9, vencida; con la misma fecha va antes que el retiro del 803); el 802 se instaló el 20/9 (retiro 28/9); el 803 el 10/9 y sigue (retiro 18/9, atrasado)
    datos.analizadores = { a1: inst('RE192026801', '2026-09-02', '2026-09-09'), a2: inst('RE192026802', '2026-09-20'), a3: inst('RE192026803', '2026-09-10') };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    await nav(page, 'Reclamos');
    await app.ejecutar(() => setAreaFiltro('todas'));
    await expect(page.locator('.hero-kpi')).toHaveText(['1Con atraso', '0Toca en 3 días', '1Retiro atrasado', '3Abiertos']);
    const tarjetas = page.locator('.rec-card');
    await expect(tarjetas.locator('.rec-l1 b')).toHaveText(['RE192026801', 'RE192026803', 'RE192026802']);
    await expect(tarjetas.nth(0).locator('.rec-bd')).toHaveText('Inspección tocaba hace 5 días');
    await expect(tarjetas.nth(1).locator('.rec-bd')).toHaveText('Retiro 18/9 (atrasado)');
    await expect(tarjetas.nth(2).locator('.rec-bd')).toHaveText('Retiro 28/9');
    // Línea de pasos con su fecha: recibido, instalación, retiro y límite del informe; lo hecho marcado y lo estimado en cursiva
    const l = tarjetas.nth(0).locator('.rec-pasos');
    await expect(l.locator('.rec-p small')).toHaveText(['1/9', '2/9', '9/9', '—', 'límite 28/9']);
    await expect(l.locator('.rec-p.ok')).toHaveCount(3);
    await expect(l.locator('.rec-p.act .rec-pt')).toHaveText('Analizado');
    await expect(tarjetas.nth(2).locator('.rec-p small.tent')).toHaveCount(2);
    // Barra de días desde que se recibió hasta el límite del informe (atrasado: llena y en ámbar; el rojo es del día 90)
    await expect(tarjetas.nth(0).locator('.rec-plazo')).toContainText('5 días de atraso');
    await expect(tarjetas.nth(0).locator('.rec-barra i.am')).toHaveAttribute('style', /width:\s*100%/);
    // Filtro desde el conteo y buscador por el DS (corte)
    await page.locator('.hero-kpi', { hasText: 'Retiro atrasado' }).click();
    await expect(tarjetas).toHaveCount(1);
    await page.locator('#rec-buscar').pressSequentially('ds300001');
    await expect(page.locator('#rec-buscar')).toBeFocused();
    await expect(tarjetas).toHaveCount(1);
    await expect(tarjetas.first()).toContainText('USUARIO VENCIDO');
    await expect(page.locator('.ctl-resultados')).toContainText('1 reclamo con "ds300001"');
  });

  test('varios puntos en la misma medición: el principal lleva el código y los demás se vinculan', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.analizadores.tab = { serie: 'SN-400', caso: 'tableroprincipal', lugar: 'x', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-09', retirado: true, fechaRetiroReal: '2026-09-16', areaInstalacion: 'CPT MT',
      analisisReclamo: { resultado: { flicker: 'NO CUMPLE' } } };
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // Sin vincular, la instalación sin código sale en Requerimientos
    await nav(page, 'Requerimientos');
    await expect(app$(page)).toContainText('tableroprincipal');
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    await page.getByRole('button', { name: 'Agregar punto' }).click();
    await page.locator('#punto-nombre').fill('Tablero principal');
    await page.locator('.modal .fila', { hasText: 'tableroprincipal' }).getByRole('button', { name: 'Vincular' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'analizadores/tab', { reclamo: { id: 'RE-92026456', n: 1, punto: 'Tablero principal' } }]);
    const punto = page.locator('.exp-punto', { hasText: 'Tablero principal' });
    await punto.locator('.exp-punto-main').click();
    await expect(punto).toContainText('Flicker no cumple');
    await expect(punto.getByRole('button', { name: 'Ver análisis' })).toBeVisible();
    // El aviso al usuario incluye el punto; el FT solo lo decide el principal (no hay FT)
    await expect(page.locator('.exped-aviso')).toContainText('Flicker (Tablero principal)');
    await expect(page.locator('.exped-chip', { hasText: 'FT' })).toHaveCount(0);
    // Ya no es un requerimiento
    await nav(page, 'Requerimientos');
    await expect(app$(page)).not.toContainText('tableroprincipal');
    // Registrar un punto nuevo: formulario con el nombre como caso y vuelta al expediente al guardar
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    await page.getByRole('button', { name: 'Agregar punto' }).click();
    await page.locator('#punto-nombre').fill('Trafo');
    await page.getByRole('button', { name: 'Registrar instalación nueva' }).click();
    await expect(page.locator('input[oninput*="\'caso\'"]')).toHaveValue('trafo');
  });

  test('varios analizadores con el mismo código de reclamo: salen como puntos sin nombre y al registrar pregunta si es otro punto', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    // Otro analizador con el mismo código, en campo al mismo tiempo que r9 (instalado un día después)
    datos.analizadores.dup = { serie: 'SN-203', caso: 'RE192026456', lugar: 'x', fechaInstalacion: '2026-09-02', fechaRetiro: '2026-09-15', retirado: true, fechaRetiroReal: '2026-09-16', areaInstalacion: 'CPT MT',
      analisisReclamo: { resultado: { flicker: 'NO CUMPLE' } } };
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { datos });
    await cerrarAlerta(page);
    // Una reinstalación (sin encimarse) reemplaza a la anterior; las que están juntas en campo: la primera es la principal
    const dom = await page.evaluate(async () => {
      const { instalacionesMismoCaso } = await import('/js/domain/resultados.js');
      const a = { id: 'a', caso: 'RE1', fechaInstalacion: '2026-09-01', retirado: true, fechaRetiroReal: '2026-09-03' };
      const b = { id: 'b', caso: 'RE1', fechaInstalacion: '2026-09-05', fechaRetiro: '2026-09-12' };
      const c = { id: 'c', caso: 'RE1', fechaInstalacion: '2026-09-05', fechaRetiro: '2026-09-12' };
      const r1 = instalacionesMismoCaso({ codigo: 'RE1' }, [a, b]); const r2 = instalacionesMismoCaso({ codigo: 'RE1' }, [a, c, b]);
      return [r1.principal.id, r1.otras.map(x => x.id), r2.principal.id, r2.otras.map(x => x.id)];
    });
    expect(dom).toEqual(['b', [], 'b', ['c']]);
    await nav(page, 'Reclamos');
    await page.locator('.exp-card', { hasText: 'USUARIO DE PRUEBA' }).click();
    const punto = page.locator('.exp-punto', { hasText: 'SN-203 (mismo código)' });
    await punto.locator('.exp-punto-main').click();
    await expect(punto).toContainText('Flicker no cumple');
    await expect(page.locator('.exp-puntos .aviso')).toContainText('Se registró con el mismo código');
    await punto.getByRole('button', { name: 'Ponerle nombre' }).click();
    await page.locator('#punto-nombre').fill('Medidor');
    await page.getByRole('button', { name: 'Guardar nombre' }).click();
    expect((await app.escrituras()).at(-1)).toEqual(['update', 'analizadores/dup', { reclamo: { id: 'RE-92026456', n: 1, punto: 'Medidor' } }]);
    await expect(page.locator('.exp-punto', { hasText: 'Medidor' })).toHaveCount(1);
    await expect(page.locator('.exp-puntos .aviso')).toHaveCount(0);

    // Al registrar con un código que ya tiene analizador en campo pregunta si es otro punto y pide su nombre
    await page.evaluate(async () => {
      const { state } = await import('/js/state.js'); const { emptyForm } = await import('/js/utils.js');
      state.records.push({ id: 'activo', serie: 'SN-204', caso: 'RE1O2026777', fechaInstalacion: '2026-09-20', fechaRetiro: '2026-09-28', retirado: false });
      window.__preguntas = []; window.confirm = m => { window.__preguntas.push(m); return true; }; window.prompt = () => 'Trafo';
      state.form = { ...emptyForm(), equipoId: 'e7', caso: 're1o2026777', fechaInstalacion: '2026-09-21', fechaRetiro: '2026-09-29', lugar: 'x' };
      window.saveInstall();
    });
    expect((await page.evaluate(() => window.__preguntas))[0]).toContain('RE1O2026777 ya tiene un analizador en campo (SN-204');
    const push = (await app.escrituras()).find(([op, ruta]) => op === 'push' && ruta === 'analizadores');
    expect(push[2].reclamo).toEqual({ id: 'RE-O2026777', n: 1, punto: 'Trafo' });
    expect(errores).toEqual([]);
  });

  test('en el celular el aviso de la subida vencida cabe al lado del código, y en la compu sale completo', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page); await cerrarAlerta(page); await nav(page, 'Reclamos');
    const card = page.locator('.rec-card').first(); const aviso = card.locator('.rec-bd'); const y = async l => (await l.boundingBox()).y;
    await expect(aviso).toBeVisible(); expect(await aviso.innerText()).toBe('Subida tocaba hace 2 días');
    expect(Math.abs(await y(aviso) - await y(card.locator('.rec-l1 b')))).toBeLessThan(8); // en el mismo renglón
    await page.setViewportSize({ width: 1280, height: 900 }); expect(await aviso.innerText()).toBe('Subida al sistema tocaba hace 2 días');
  });
});

test.describe('Herramienta Dibujar', () => {
  // Imagen de fondo hecha en el navegador (w×h) y subida con el botón
  async function subirImagen(page, w, h) {
    const png = await page.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#e5e7eb'; x.fillRect(0, 0, w, h); return c.toDataURL('image/png').split(',')[1]; }, [w, h]);
    await page.locator('label', { hasText: /Subir imagen|Cambiar la imagen/ }).locator('input').setInputFiles({ name: 'mapa.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', new RegExp(`^0 0 ${w} `));
  }
  // El detalle técnico en el lienzo (conductor, altura, estructuras, acometidas) viene apagado: se pide en Lámina
  const conDetalle = page => page.evaluate(async () => { const { state } = await import('/js/state.js'); Object.assign(state.dibujo.lamina, { verCalibre: true, verAltura: true, verEstructuras: true, verAcometidas: true }); (await import('/js/views/render.js')).render(); });
  // Opción de un menú de la barra de arriba (Archivo, Imagen de fondo, Exportar)
  const menuDib = async (page, menu, opcion) => {
    await page.locator('.dib-menu > summary', { hasText: menu }).click();
    await page.locator('.dib-menu[open] .dib-menu-item', { hasText: opcion }).first().click();
  };
  // Coordenadas de pantalla de un punto del plano (en píxeles de la imagen)
  // (se sube al inicio para que la barra fija no tape el lienzo)
  // (se lleva el punto al centro de la ventana para que la barra fija no lo tape)
  const pantalla = async (page, x, y) => page.evaluate(([x, y]) => {
    const s = document.getElementById('dib-svg'); const a = new DOMPoint(x, y).matrixTransform(s.getScreenCTM());
    window.scrollBy(0, a.y - window.innerHeight / 2);
    const p = new DOMPoint(x, y).matrixTransform(s.getScreenCTM()); return [p.x, p.y];
  }, [x, y]);
  const tocar = async (page, x, y) => { await page.mouse.click(...await pantalla(page, x, y)); await page.waitForTimeout(380); };
  // (un solo desplazamiento de la página, centrado entre los dos puntos, antes de apretar)
  const enPantalla = async (page, x, y) => page.evaluate(([x, y]) => { const p = new DOMPoint(x, y).matrixTransform(document.getElementById('dib-svg').getScreenCTM()); return [p.x, p.y]; }, [x, y]);
  const arrastrar = async (page, a, b) => {
    await pantalla(page, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    const pa = await enPantalla(page, ...a); const pb = await enPantalla(page, ...b);
    await page.mouse.move(...pa); await page.mouse.down(); await page.mouse.move(...pb, { steps: 6 }); await page.mouse.up();
  };

  test('lámina de propuesta: acción por elemento, trabajos numerados y corregibles, y el plano para el memo en una hoja', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1400, height: 1000 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    // Red de ejemplo desde un levantamiento: P1–P3 existente, P3–P4 proyectado, poste P4 nuevo y transformador nuevo en P3
    await page.evaluate(async () => {
      const lev = await import('/js/domain/levantamiento.js'); const ad = await import('/js/actions/dibujo.js');
      const dl = 0.00036;
      const L = { nombre: 'X', puntos: {
        a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'poste', altura: 35, estructuras: ['TS3'], orden: 1 },
        b: { lat: 13.5, lng: -88.87 + dl, nombre: 'P2', tipo: 'poste', altura: 35, orden: 2 },
        c: { lat: 13.5, lng: -88.87 + 2 * dl, nombre: 'P3', tipo: 'trafo_nuevo', trafos: ['37.5'], orden: 3 },
        d: { lat: 13.5, lng: -88.87 + 3 * dl, nombre: 'P4', tipo: 'poste_nuevo', altura: 26, estructuras: ['RS3'], orden: 4 } },
        vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', calibre: '#4', conductor: 'ACSR', metros: 40, orden: 1 }, v2: { a: 'b', b: 'c', tramo: 'bt', calibre: '#4', conductor: 'ACSR', metros: 38, orden: 2 },
          v3: { a: 'c', b: 'd', tramo: 'bt_nueva', calibre: '#2', conductor: 'Triplex', metros: 31.5, orden: 3 } } };
      const x = lev.aDibujo(L);
      ad.cargarEnDibujo({ elementos: x.elementos, escala: x.escala, lamina: { titulo: 'Propuesta', subtitulo: 'Col. Las Brisas', elaboro: 'David García' } });
    });
    await nav(page, 'Dibujar');
    // Lo proyectado ya sale como trabajo; los tramos P1–P3 se marcan como "Reemplazar" (cambio de conductor)
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); window.__sel = p => { state.dibujo.sel = state.dibujo.elementos.find(p).id; render(); }; });
    const sel = cond => page.evaluate(cond);
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); window.__tramos = () => state.dibujo.elementos.filter(e => e.tipo === 'polilinea' && e.tramo === 'bt'); });
    for (const i of [0, 1]) {
      await page.evaluate(i => window.__sel(e => e === window.__tramos()[i]), i);
      await page.locator('.dib-acciones-prop .dib-chip', { hasText: 'Reemplazar' }).click();
    }
    await expect(page.locator('#dib-detalle-accion')).toBeVisible();
    // Sin selección: la lista de trabajos (los dos tramos juntos en uno) y la corrección de un texto
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); state.dibujo.sel = null; render(); });
    const trab = page.locator('.dib-prop-trab');
    await expect(trab).toHaveCount(4);
    await expect(trab.nth(1)).toContainText('Reemplazar');
    await expect(trab.nth(1).locator('input').first()).toHaveAttribute('placeholder', 'Red BT #4 ACSR, P1–P3');
    await expect(trab.nth(1).locator('.dib-prop-cant')).toHaveAttribute('placeholder', '78 m');
    await expect(trab.nth(2).locator('input').first()).toHaveAttribute('placeholder', 'Red BT #2 Triplex, P3–P4');
    await expect(trab.nth(3).locator('input').first()).toHaveAttribute('placeholder', 'Transformador 37.5 kVA en P3');
    await expect(trab.nth(0).locator('input').first()).toHaveAttribute('placeholder', "Poste 26' con RS3 (P4)");
    await trab.nth(1).locator('input').first().fill('Cambiar conductor a #2 Triplex, P1–P3');
    await page.getByRole('button', { name: 'Agregar trabajo' }).click();
    await page.getByLabel('Trabajo nuevo', { exact: true }).fill('Podar árbol entre P1 y P2'); await page.getByLabel('Trabajo nuevo', { exact: true }).press('Tab');
    await expect(trab).toHaveCount(5);
    const r = await page.evaluate(async () => {
      const { state } = await import('/js/state.js'); const pr = await import('/js/domain/propuesta.js'); const { hojaMemo } = await import('/js/domain/plano-memo.js'); const d = state.dibujo;
      return { t: pr.trabajos(d).map(t => [t.n, t.accion, t.texto, t.cantidad]), hoja: hojaMemo(d), actual: pr.elementosActuales(d.elementos).filter(e => e.tipo === 'simbolo').map(e => e.simbolo) };
    });
    expect(r.t.map(t => t.slice(0, 3))).toEqual([[1, 'instalar', "Poste 26' con RS3 (P4)"], [2, 'reemplazar', 'Cambiar conductor a #2 Triplex, P1–P3'], [3, 'instalar', 'Red BT #2 Triplex, P3–P4'],
      [4, 'instalar', 'Transformador 37.5 kVA en P3'], [5, 'instalar', 'Podar árbol entre P1 y P2']]);
    expect(r.t.map(t => t[3])).toEqual(['1 u', '78 m', expect.stringMatching(/^31[.,]5 m$/), '1 u', '']);
    for (const t of ['Como está hoy', 'Con la propuesta', 'Trabajos', 'Qué cambia', 'Cambiar conductor a #2 Triplex', 'Podar árbol', 'Col. Las Brisas', 'David García']) expect(r.hoja.svg).toContain(t);
    expect(r.hoja.encimados).toBe(0); expect(r.actual).not.toContain('trafo_nuevo'); expect(r.actual).not.toContain('poste_nuevo');
    // Una sola hoja, siempre la misma: en PDF, en PNG y copiada
    await page.evaluate(() => { window.__docs = []; const crear = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { if (/html/.test(b.type)) b.text().then(t => window.__docs.push(t)); return crear(b); }; });
    await page.locator('.dib-panel').getByRole('button', { name: 'PDF' }).click();
    await expect.poll(() => page.evaluate(() => window.__docs.length)).toBe(1);
    const html = (await page.evaluate(() => window.__docs))[0]; expect(html).toContain('size: letter landscape'); expect(html.match(/<div class="hoja"><svg/g)).toHaveLength(1);
    const baja = page.waitForEvent('download'); await menuDib(page, 'Exportar', 'Plano en PNG'); const png = require('fs').readFileSync(await (await baja).path()); expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([3300, r.hoja.h * 2]);
    await page.evaluate(() => { window.ClipboardItem = class { constructor(x) { this.x = x; } }; navigator.clipboard.write = async ([i]) => { window.__c = (await i.x['image/png']).type; }; }); await page.locator('.dib-panel').getByRole('button', { name: 'Copiar el plano' }).click(); await expect.poll(() => page.evaluate(() => window.__c)).toBe('image/png');
    expect(errores).toEqual([]);
  });

  test('propuesta: reemplazar con "Se cambia por" (tramo, poste, transformador) y trasladar marcando dónde queda', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1400, height: 1000 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(async () => {
      const lev = await import('/js/domain/levantamiento.js'); const ad = await import('/js/actions/dibujo.js');
      const dl = 0.00036;
      const L = { nombre: 'X', puntos: {
        a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'trafo', trafos: ['25'], orden: 1 },
        b: { lat: 13.5, lng: -88.87 + dl, nombre: 'P2', tipo: 'poste', altura: 35, estructuras: ['RS3'], orden: 2 },
        c: { lat: 13.5 - dl, lng: -88.87 + dl, nombre: 'P3', tipo: 'poste', altura: 30, orden: 3 } },
        vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', calibre: '#4', conductor: 'ACSR', metros: 40, orden: 1 }, v2: { a: 'b', b: 'c', tramo: 'bt', calibre: '#6', conductor: 'ACSR', metros: 40, orden: 2 } } };
      const x = lev.aDibujo(L);
      ad.cargarEnDibujo({ elementos: x.elementos, escala: x.escala, lamina: { titulo: 'Propuesta' } });
    });
    await nav(page, 'Dibujar');
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); window.__sel = p => { state.dibujo.sel = state.dibujo.elementos.find(p).id; render(); }; });
    const sel = cond => page.evaluate(cond);
    const chip = t => page.locator('.dib-acciones-prop .dib-chip', { hasText: t });
    // Tramo P1–P2: cambio de conductor
    await sel(() => window.__sel(e => e.tipo === 'polilinea' && e.conductor?.calibre === '#4'));
    await expect(chip('Trasladar')).toHaveCount(0); // en un tramo no se traslada (la red sigue a los postes)
    await chip('Reemplazar').click();
    await expect(page.locator('.dib-ayuda-accion')).toContainText('Elige abajo lo nuevo');
    await expect(page.locator('.dib-reemplazo')).toContainText('Hoy: #4 ACSR');
    await page.locator('#dib-remp-calibre').selectOption('#2');
    await page.locator('#dib-remp-tipo').selectOption('Triplex');
    // P2: poste de 40' con TS3 (escrita) y P1: transformador de 50 kVA
    await sel(() => window.__sel(e => e.tipo === 'simbolo' && e.simbolo === 'poste' && e.altura === 35));
    await chip('Reemplazar').click();
    await page.locator('#dib-remp-altura').selectOption('40');
    await page.locator('.dib-reemplazo .dib-agregar-estr summary').click();
    await page.fill('#dib-remp-estr-otra', 'ts3'); await page.locator('.dib-reemplazo .dib-estr-otra button').click();
    await sel(() => window.__sel(e => e.tipo === 'simbolo' && e.simbolo === 'trafo'));
    await chip('Reemplazar').click();
    await page.fill('#dib-remp-kva', '50'); await page.press('#dib-remp-kva', 'Tab');
    // P3: se traslada; el toque en el plano marca dónde queda
    await sel(() => window.__sel(e => e.tipo === 'simbolo' && e.altura === 30));
    await chip('Trasladar').click();
    await page.getByRole('button', { name: 'Marcar dónde queda' }).click();
    const pos = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const e = state.dibujo.elementos.find(x => x.tipo === 'simbolo' && x.altura === 30); const svg = document.querySelector('#dib-svg'); const pt = svg.createSVGPoint(); pt.x = e.x + 30 * e.escala - 150; pt.y = e.y + 30 * e.escala; const s = pt.matrixTransform(svg.getScreenCTM()); return [s.x, s.y]; });
    await page.mouse.click(pos[0], pos[1]);
    await expect(page.locator('.dib-reemplazo')).toContainText('se mueve');
    // En el editor: lo nuevo junto a lo de hoy y la flecha del traslado
    await conDetalle(page); await expect(page.locator('#dib-capa')).toContainText("35' · RS3 → 40' · TS3");
    await expect(page.locator('#dib-capa')).toContainText('25 kVA → 50 kVA');
    await expect(page.locator('#dib-capa')).toContainText('#4 ACSR → #2 Tpx');
    const r = await page.evaluate(async () => {
      const { state } = await import('/js/state.js'); const pr = await import('/js/domain/propuesta.js'); const d = state.dibujo;
      const prop = pr.elementosPropuestos(d.elementos); const p3 = d.elementos.find(x => x.tipo === 'simbolo' && x.altura === 30); const p3n = prop.find(x => x.id === p3.id);
      return { t: pr.trabajos(d).map(t => t.texto), b: pr.filasBDI(d).filas.map(f => f.nom),
        movido: Math.round(p3.x - p3n.x), tramoSigue: prop.some(x => x.tipo === 'polilinea' && x.puntos.some(([px]) => Math.abs(px - (p3n.x + 30 * p3n.escala)) < 1)),
        actual: pr.elementosActuales(d.elementos).some(x => x.reemplazo || x.traslado) };
    });
    expect(r.t).toEqual(["Cambiar poste 35' con RS3 por 40' con TS3 (P2)", expect.stringMatching(/^Trasladar poste P3 \d+(\.\d)? m$/), 'Cambiar conductor #4 ACSR por #2 Triplex, P1–P2', 'Cambiar transformador 25 kVA por 50 kVA en P1']);
    expect(r.b).toEqual(expect.arrayContaining(['Instalar poste de 40 ft', 'Remover poste de 35 ft', 'Instalar cable Triplex #2', 'Remover cable ACSR #4']));
    expect(r.movido).toBe(150); expect(r.tramoSigue).toBe(true); expect(r.actual).toBe(false);
    expect(errores).toEqual([]);
  });

  test('dibujo libre: líneas, figuras, texto y unifilar; deshacer, borrador, cajetín opcional y PNG', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1000 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 800, 400);
    await page.getByRole('button', { name: 'Línea', exact: true }).click();
    await arrastrar(page, [80, 80], [400, 80]);
    await expect(page.locator('#dib-capa line[stroke="#dc2626"]')).toHaveCount(1);
    await tocar(page, 700, 350); // un clic sin arrastrar no deja una línea vacía
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Color #2563eb' }).click();
    await page.getByRole('button', { name: 'Flecha' }).click();
    await arrastrar(page, [160, 240], [320, 320]);
    await expect(page.locator('#dib-capa marker#punta-2563eb')).toHaveCount(1);
    await page.getByRole('button', { name: 'Rectángulo' }).click();
    await arrastrar(page, [480, 200], [720, 360]);
    await page.getByRole('button', { name: 'Texto (X)', exact: true }).click();
    await pantalla(page, 80, 200);
    const y0 = (await page.locator('#dib-svg').boundingBox()).y;
    await tocar(page, 80, 200);
    expect((await page.locator('#dib-svg').boundingBox()).y).toBe(y0); // al seleccionar, el lienzo no se mueve
    await page.locator('#dib-texto').fill('Tablero general'); await page.locator('#dib-texto').press('Tab');
    await expect(page.locator('#dib-capa text')).toContainText('Tablero general');
    await page.getByRole('button', { name: 'Unifilar' }).click();
    await page.locator('.dib-simbolo', { hasText: 'Transformador' }).click();
    await tocar(page, 600, 100);
    await page.getByRole('button', { name: 'Girar 90°' }).click();
    await expect(page.locator('#dib-capa g[transform*="rotate(90"]')).toHaveCount(1);
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(5);
    // Mover, borrar y deshacer
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    const antes = await page.locator('#dib-capa rect[data-id]').getAttribute('x');
    await arrastrar(page, [600, 280], [560, 260]);
    expect(await page.locator('#dib-capa rect[data-id]').getAttribute('x')).not.toBe(antes);
    await page.getByRole('button', { name: 'Borrar' }).click();
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(4);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(5);
    // El borrador queda en el navegador
    await nav(page, 'Inicio'); await nav(page, 'Dibujar');
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(5);
    // Sin cajetín la lámina es solo la imagen; el PNG sale de ese tamaño
    await page.locator('#dib-lam-activa').uncheck();
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', '0 0 800 400');
    const descarga = page.waitForEvent('download');
    await menuDib(page, 'Exportar', 'Solo el dibujo en PNG');
    const buf = require('fs').readFileSync(await (await descarga).path());
    expect(buf.slice(1, 4).toString()).toBe('PNG');
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([2400, 1200]); // al triple de resolución
    page.once('dialog', dl => dl.accept());
    await menuDib(page, 'Archivo', 'Nuevo dibujo');
    await expect(page.locator('#dib-capa [data-id]')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('lámina de red: escala calibrada, postes, tramos ajustados, etiquetas, distancias automáticas y cajetín', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    // Calibrar: 800 px = 100 m → 0.125 m/px
    await page.getByRole('button', { name: 'Calibrar', exact: true }).click();
    await arrastrar(page, [100, 850], [900, 850]);
    await page.locator('#dib-metros').fill('100');
    await page.getByRole('button', { name: 'Aplicar escala' }).click();
    await expect(page.locator('.tg', { hasText: '1 m = 8.0 px' })).toHaveCount(1);
    // Postes existentes y un transformador proyectado
    const postes = [[200, 500], [600, 400], [1000, 300]];
    await page.getByRole('button', { name: 'Poste existente' }).click();
    for (const [x, y] of postes) await tocar(page, x, y);
    await page.getByRole('button', { name: 'Transformador proyectado' }).click();
    await tocar(page, 1000, 200);
    // Tramo BT existente: los toques cerca de los postes se ajustan a su centro
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await page.locator('#dib-tipo-red').selectOption({ label: 'Red BT existente' });
    for (const [x, y] of postes) await tocar(page, x + 6, y - 5);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    const d = await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.tipo === 'polilinea').puntos.map(p => p.map(Math.round)));
    expect(d).toEqual(postes);
    // Metros por vano sobre el tramo: √(400²+100²) × 0.125 = 51.5 m
    await expect(page.locator('#dib-capa text', { hasText: '51.5 m' })).toHaveCount(2);
    // Etiquetas: P1 en el primer poste; W2 (estilo proyectado) en el tercero (W1 es la del transformador proyectado, que se pone sola)
    await page.getByRole('button', { name: 'Etiqueta de punto (E)' }).click();
    await tocar(page, 205, 495);
    await page.locator('#dib-texto').fill('P1: DS111267'); await page.locator('#dib-texto').press('Tab');
    await page.getByRole('button', { name: 'Etiqueta de punto (E)' }).click();
    await page.locator('.dib-chip', { hasText: 'Punto proyectado' }).click();
    await expect(page.locator('#dib-prefijo')).toHaveValue('W');
    await tocar(page, 995, 305);
    await expect(page.locator('#dib-capa text', { hasText: /^W2$/ })).toHaveCount(1);
    // Distancias automáticas en el cajetín: P1 – W2 = 103.1 m y el total del tipo
    await page.locator('#dib-ver-cajetin').check();
    const caj = page.locator('#dib-cajetin');
    await expect(caj.locator('text', { hasText: 'P1 – W2' })).toHaveCount(1);
    await expect(caj.locator('text', { hasText: /^103\.1$/ })).toHaveCount(2); // tramo y total
    await expect(caj.locator('text', { hasText: 'Total red BT existente' })).toHaveCount(1);
    // Simbología: solo lo usado
    const exacto = t => caj.locator('text', { hasText: new RegExp(`^${t}$`) });
    for (const t of ['Red BT existente', 'Poste existente', 'Transformador proyectado', 'Punto existente', 'Punto proyectado']) await expect(exacto(t)).toHaveCount(1);
    await expect(exacto('Red MT')).toHaveCount(0);
    // Escala gráfica y título
    await expect(caj.locator('text', { hasText: /^\d+ m$/ })).toHaveCount(1);
    // Sin nada seleccionado, el panel muestra la lámina (cajetín)
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click(); await page.keyboard.press('Escape');
    await page.locator('#dib-lam-titulo').fill('Referencia eléctrica');
    await expect(caj.locator('text', { hasText: 'REFERENCIA ELÉCTRICA' })).toHaveCount(1);
    // Cota entre dos postes (se ajusta a ellos): 400 px × 0.125 = 50.0 m… en diagonal √(400²+100²) = 51.5 m
    await page.getByRole('button', { name: 'Cota de medida (C)' }).click();
    await arrastrar(page, [604, 396], [996, 304]);
    await expect(page.locator('.dib-panel')).toContainText('Mide 51.5 m');
    // Cambiar el tipo del tramo seleccionado cambia su estilo y la simbología
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    await tocar(page, 400, 450);
    await page.locator('#dib-tipo-red').selectOption({ label: 'Red BT proyectada' });
    await expect(exacto('Red BT proyectada')).toHaveCount(1);
    await expect(exacto('Red BT existente')).toHaveCount(0);
    // PNG de la lámina completa (imagen + cajetín)
    const descarga = page.waitForEvent('download');
    await menuDib(page, 'Exportar', 'Solo el dibujo en PNG');
    const dl = await descarga;
    expect(dl.suggestedFilename()).toMatch(/^referencia_electrica-\d{4}-\d{2}-\d{2}\.png$/);
    const buf = require('fs').readFileSync(await dl.path());
    expect(buf.readUInt32BE(16)).toBe(4800); // 1600 × 3
    expect(buf.readUInt32BE(20)).toBeGreaterThan(2700);
    const filas = await page.evaluate(async () => (await import('/js/domain/dibujo.js')).leerFilasTabla('A 1\nB C, 2\n\nD'));
    expect(filas).toEqual([['A', '1'], ['B C', '2'], ['D', '']]);
    expect(errores).toEqual([]);
  });
  test('sin escala: metros escritos por vano, tabla de distancias y textos rápidos de etiqueta', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    await page.getByRole('button', { name: 'Más símbolos…' }).click();
    await page.getByRole('button', { name: 'Banco de transformadores' }).click();
    await tocar(page, 300, 200);
    const postes = [[200, 500], [600, 400], [1000, 300]];
    await page.getByRole('button', { name: 'Poste existente' }).click();
    for (const [x, y] of postes) await tocar(page, x, y);
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    for (const [x, y] of postes) await tocar(page, x, y);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await page.getByRole('button', { name: 'Etiqueta de punto (E)' }).click();
    await tocar(page, 200, 500);
    await page.getByRole('button', { name: 'Etiqueta de punto (E)' }).click();
    await tocar(page, 1000, 300);
    // Texto rápido: conserva el nombre del punto
    await page.locator('.dib-acciones .dib-chip', { hasText: 'Seccionar red BT' }).click();
    await expect(page.locator('#dib-capa text', { hasText: 'P3: Seccionar red BT' })).toHaveCount(1);
    // Sin escala no hay metros; se escriben por vano al seleccionar el tramo
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-cajetin text', { hasText: 'Escribe los metros de los vanos o calibra' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    await tocar(page, 400, 450);
    await expect(page.locator('.dib-tabla-vanos .dib-tv-fila').first()).toContainText('P2 → punto 2');
    await page.locator('#dib-vano-1').fill('20'); await page.locator('#dib-vano-2').fill('30.5');
    await page.locator('#dib-vano-2').press('Tab');
    await expect(page.locator('#dib-capa text', { hasText: '20.0 m' })).toHaveCount(1);
    await expect(page.locator('#dib-capa text', { hasText: '30.5 m' })).toHaveCount(1);
    await page.locator('#dib-ver-cajetin').check();
    const caj = page.locator('#dib-cajetin');
    await expect(caj.locator('text', { hasText: 'P2 – P3' })).toHaveCount(1);
    await expect(caj.locator('text', { hasText: /^50\.5$/ })).toHaveCount(2); // trecho y total
    await expect(caj.locator('text', { hasText: /^Banco de transformadores$/ })).toHaveCount(1);
    await expect(page.locator('.dib-panel')).toContainText('Total 50.5 m');
    // Letras en el campo de metros no se aceptan
    await page.locator('#dib-vano-1').fill('abc');
    await expect(page.locator('.toast')).toContainText('solo el número');
    expect(errores).toEqual([]);
  });
  test('pantalla en la compu: menú de íconos, herramientas con nombre y tecla, menús de arriba, barra de estado y cajetín a pedido', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    // El menú de la app queda como columna de íconos (el nombre al pasar el mouse)
    expect((await page.locator('nav.bottom-nav').boundingBox()).width).toBeLessThan(90);
    await expect(page.locator('nav.bottom-nav .nav-label').first()).toBeHidden();
    await expect(page.locator('nav.bottom-nav button[title="Dibujar"]')).toHaveCount(1);
    // Herramientas con su nombre a la vista; "Más símbolos…" muestra los demás
    await expect(page.locator('.dib-herr', { hasText: 'Tramo de red' }).locator('.dib-herr-nombre')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Seccionador / cuchilla' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Más símbolos…' }).click();
    await expect(page.getByRole('button', { name: 'Seccionador / cuchilla' })).toHaveCount(1);
    // Teclas rápidas
    await page.keyboard.press('t'); await expect(page.locator('.dib-herr.activo')).toContainText('Tramo de red');
    await page.keyboard.press('p'); await expect(page.locator('.dib-herr.activo')).toContainText('Poste existente');
    await page.keyboard.press('v'); await expect(page.locator('.dib-herr.activo')).toContainText('Seleccionar');
    // Menús de arriba: se abren, se cierran al tocar fuera y no se salen de la pantalla
    await page.locator('.dib-menu > summary', { hasText: 'Exportar' }).click();
    const lista = page.locator('.dib-menu[open] .dib-menu-lista');
    await expect(lista).toContainText('Solo el dibujo en PNG'); await expect(lista).not.toContainText('Plano en PDF'); // el plano sale cuando ya hay red
    const caja = await lista.boundingBox();
    expect(caja.x + caja.width).toBeLessThanOrEqual(1440);
    await page.locator('.dib-estado').click({ position: { x: 5, y: 5 } });
    await expect(page.locator('.dib-menu[open]')).toHaveCount(0);
    // Imagen: la barra de estado dice la escala y lo que hay; el cajetín no se ve hasta pedirlo (al exportar va igual)
    await subirImagen(page, 800, 400);
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', '0 0 800 400');
    await expect(page.locator('.dib-estado')).toContainText('Sin escala');
    await page.getByRole('button', { name: 'Poste existente (P)' }).click();
    await tocar(page, 200, 200); await tocar(page, 500, 200);
    await expect(page.locator('.dib-estado')).toContainText('2 postes');
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-svg')).not.toHaveAttribute('viewBox', '0 0 800 400');
    await page.locator('#dib-ver-cajetin').uncheck();
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', '0 0 800 400');
    // "Lámina" abre sus datos en el panel y muestra el cajetín mientras tanto
    await page.getByRole('button', { name: /^Lámina/ }).click();
    await expect(page.locator('#dib-lam-titulo')).toBeVisible();
    await expect(page.locator('#dib-svg')).not.toHaveAttribute('viewBox', '0 0 800 400');
    await page.getByRole('button', { name: 'Tramo de red (T)' }).click();
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', '0 0 800 400');
    await expect(page.locator('.dib-est-pista')).toContainText('Toca cada poste del recorrido'); // la indicación va abajo, sin tapar el dibujo
    await expect(page.locator('.dib-lienzo .dib-est-pista')).toHaveCount(0);
    // Al salir de Dibujar el menú de la app vuelve a tener nombres
    await nav(page, 'Inicio');
    await expect(page.locator('nav.bottom-nav .nav-label').first()).toBeVisible();
  });

  test('panel de propiedades: cabecera con resumen, Duplicar y Borrar, listas con "Otro…", tabla de vanos y Apariencia plegable', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    await page.getByRole('button', { name: 'Tramo de red (T)' }).click();
    await tocar(page, 300, 400); await tocar(page, 700, 400); await tocar(page, 1100, 400);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    // Cabecera: tipo de red y resumen de los vanos
    await expect(page.locator('.dib-panel-cab')).toContainText('2 vanos');
    await expect(page.locator('.dib-tabla-vanos .dib-tv-fila')).toHaveCount(2);
    // Calibre escrito con "Otro…"
    await page.locator('#dib-cond-calibre').selectOption('__otro');
    await page.locator('#dib-cond-calibre-otra').fill('#3/0'); await page.locator('#dib-cond-calibre-otra').press('Enter');
    await expect(page.locator('#dib-cond-calibre')).toHaveValue('#3/0');
    // Apariencia cerrada; al abrirla queda abierta para lo siguiente
    await expect(page.getByRole('button', { name: 'Al frente' })).toBeHidden();
    await page.locator('.dib-apariencia summary').click();
    await expect(page.getByRole('button', { name: 'Al frente' })).toBeVisible();
    // Duplicar y Borrar desde la cabecera
    await page.locator('.dib-panel-cab').getByRole('button', { name: 'Duplicar' }).click();
    const tramos = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.filter(e => e.tipo === 'polilinea').length);
    expect(await tramos()).toBe(2);
    await expect(page.getByRole('button', { name: 'Al frente' })).toBeVisible();
    await page.locator('.dib-panel-cab').getByRole('button', { name: 'Borrar' }).click();
    expect(await tramos()).toBe(1);
    // Poste: altura en lista y la lista de estructuras se abre con "Agregar estructura"
    await page.getByRole('button', { name: 'Poste existente (P)' }).click();
    await tocar(page, 1300, 700);
    await expect(page.locator('#dib-poste-buscar')).toBeHidden();
    await page.locator('.dib-agregar-estr summary').click();
    await page.locator('#dib-poste-lista').getByRole('button', { name: 'RS3', exact: true }).click();
    await expect(page.locator('#dib-poste-buscar')).toBeVisible(); // sigue abierta para agregar otra
    await expect(page.locator('.dib-panel-cab')).toContainText('RS3');
  });

  test('seccionamiento de carga: corta la red en un poste, un lado pasa a otro trafo, TS a CS y la situación actual como una sola red', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(async () => {
      const ad = await import('/js/actions/dibujo.js');
      const P = [[200, 450], [450, 450], [700, 450], [950, 450], [1200, 450]];
      const s = (id, simbolo, [x, y], extra = {}) => ({ id, tipo: 'simbolo', simbolo, color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: y - 18, ...extra });
      const et = (id, t, [x, y], estilo = 'existente') => ({ id, tipo: 'etiqueta', estilo, texto: t, tam: 19, tx: x, ty: y, x: x + 10, y: y - 70 });
      ad.cargarEnDibujo({ escala: 0.16, elementos: [
        { id: 't1', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: P, metros: { 3: 41 }, conductor: { calibre: '#2', tipo: 'Triplex' } },
        { id: 't2', tipo: 'polilinea', tramo: 'bt_nueva', color: '#000', grosor: 6, puntos: [[1200, 450], [1300, 650]] },
        s('p1', 'trafo', P[0], { trafos: ['25'] }), s('p2', 'poste', P[1], { estructuras: ['TS3'] }), s('p3', 'poste', P[2], { altura: 35, estructuras: ['TS3'] }),
        s('p4', 'poste', P[3]), s('p5', 'poste', P[4]), s('p6', 'trafo_nuevo', [1300, 650], { trafos: ['37.5'] }),
        et('e1', 'P1', P[0]), et('e2', 'P2', P[1]), et('e3', 'P3', P[2]), et('e4', 'P4', P[3]), et('e5', 'P5', P[4]), et('e6', 'P6', [1300, 650], 'proyectado'),
      ] });
    });
    await nav(page, 'Dibujar');
    const d = () => page.evaluate(async () => { const { state } = await import('/js/state.js'); return JSON.parse(JSON.stringify(state.dibujo.elementos)); });
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const m = await import('/js/domain/propuesta.js'); window.__pr = f => f(m, state.dibujo); });
    const pr = calc => page.evaluate(calc);
    // Seccionar red: se toca el poste P3; el tramo se parte ahí (los metros del vano 3 siguen con su vano)
    await page.getByRole('button', { name: 'Seccionar red' }).click();
    await tocar(page, 703, 452);
    let e = await d();
    const tramos = e.filter(x => x.tipo === 'polilinea' && x.tramo === 'bt');
    expect(tramos.map(t => t.puntos.length)).toEqual([3, 3]);
    expect(tramos[1].metros).toEqual({ 1: 41 });
    expect(e.filter(x => x.simbolo === 'seccionamiento')).toHaveLength(1);
    await expect(page.locator('.dib-panel-cab')).toContainText('Falta elegir el lado que cambia');
    // El lado hacia P4 pasa al trafo P6: otro color y su nombre en toda esa red (también lo proyectado)
    await page.getByRole('button', { name: 'Hacia P4' }).click();
    await page.locator('#dib-corte-trafo').selectOption('P6');
    e = await d();
    const der = e.filter(x => x.tipo === 'polilinea' && x.id !== 't1');
    expect(der.every(t => t.nombreRed === 'Red BT trafo P6' && t.colorRed && t.redAntes)).toBe(true);
    expect(e.find(x => x.id === 't1').colorRed).toBeUndefined();
    await expect(page.locator('.dib-panel-cab')).toContainText('Hacia P4 pasa a trafo P6');
    // Trabajo y cantidades: TS3 → CS3 en el poste del corte
    expect(await pr(() => window.__pr((m, d) => m.trabajos(d).map(t => t.texto)))).toContain('Seccionar red BT en P3 (TS3 → CS3); hacia P4 pasa al trafo P6');
    expect(await pr(() => window.__pr((m, d) => m.filasBDI(d).filas.map(f => f.nom)))).toEqual(expect.arrayContaining(['Seccionar red BT en P3', 'Remover TS3', 'Instalar CS3']));
    expect(await pr(() => window.__pr((m, d) => m.elementosPropuestos(d.elementos).find(x => x.id === 'p3')))).toMatchObject({ estructuras: ['CS3'], _antes: 'TS3' });
    // Situación actual: sin el corte y como una sola red (sin el color ni el nombre nuevos)
    const act = await pr(() => window.__pr((m, d) => m.elementosActuales(d.elementos)));
    expect(act.some(x => x.simbolo === 'seccionamiento')).toBe(false);
    expect(act.filter(x => x.tipo === 'polilinea' && x.tramo === 'bt').every(t => !t.colorRed && !t.nombreRed)).toBe(true);
    // Sin cambio de estructura
    await page.locator('#dib-corte-estr').uncheck();
    expect(await pr(() => window.__pr((m, d) => m.trabajos(d).map(t => t.texto)))).toContain('Seccionar red BT en P3; hacia P4 pasa al trafo P6');
    // Otro lado: el de P4 vuelve a como estaba y cambia el de P2
    await page.getByRole('button', { name: 'Hacia P2' }).click();
    e = await d();
    expect(e.find(x => x.id === 't1')).toMatchObject({ nombreRed: 'Red BT trafo P6' });
    expect(e.filter(x => x.tipo === 'polilinea' && x.id !== 't1').every(t => !t.colorRed && !t.nombreRed && !t.redAntes)).toBe(true);
    // Quitar el corte devuelve la red como estaba
    await page.locator('.dib-panel-cab').getByRole('button', { name: 'Borrar' }).click();
    e = await d();
    expect(e.filter(x => x.tipo === 'polilinea').every(t => !t.colorRed && !t.nombreRed && !t.redAntes)).toBe(true);
    // Desde el panel del poste también se secciona
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.dibujo.sel = 'p2'; (await import('/js/views/render.js')).render(); });
    await page.getByRole('button', { name: 'Seccionar la red aquí' }).click();
    await expect(page.locator('.dib-panel-cab')).toContainText('Seccionamiento de red');
    // En Levantamiento el punto marcado "Seccionar la red aquí" llega a Dibujar con el corte puesto
    const lev = await page.evaluate(async () => { const m = await import('/js/domain/levantamiento.js');
      const L = { nombre: 'X', puntos: { a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'poste', orden: 1 }, b: { lat: 13.5, lng: -88.8696, nombre: 'P2', tipo: 'poste', seccionar: true, orden: 2 }, c: { lat: 13.5, lng: -88.8692, nombre: 'P3', tipo: 'poste', orden: 3 } },
        vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', orden: 1 }, v2: { a: 'b', b: 'c', tramo: 'bt', orden: 2 } } };
      return m.aDibujo(L).elementos.filter(e => e.simbolo === 'seccionamiento').length; });
    expect(lev).toBe(1);
  });

  test('transformador sobre un poste: se fusionan en un punto con su etiqueta, referencia eléctrica (obligatoria en los existentes), kVA y comentario', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(async () => {
      const ad = await import('/js/actions/dibujo.js');
      ad.cargarEnDibujo({ escala: 0.16, elementos: [
        { id: 't1', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 450], [700, 450]] },
        { id: 'p1', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 282, y: 432, altura: 35, estructuras: ['TS3'] },
        { id: 'p2', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 682, y: 432 },
        { id: 'e1', tipo: 'etiqueta', estilo: 'existente', texto: 'P1', tam: 19, tx: 300, ty: 450, x: 330, y: 360 },
      ] });
    });
    await nav(page, 'Dibujar');
    const d = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos);
    // Trafo existente sobre P1: el mismo punto pasa a poste con transformador (conserva altura y estructuras), sin otra etiqueta
    await page.getByRole('button', { name: 'Transformador existente (R)' }).click();
    await tocar(page, 302, 451);
    let e = await d();
    expect(e.filter(x => x.tipo === 'simbolo')).toHaveLength(2);
    expect(e.find(x => x.id === 'p1')).toMatchObject({ simbolo: 'trafo', altura: 35, estructuras: ['TS3'] });
    expect(e.filter(x => x.tipo === 'etiqueta')).toHaveLength(1);
    // Sin referencia: aviso en rojo en el panel y en la etiqueta (no impide exportar)
    await expect(page.locator('.dib-panel .dib-falta')).toHaveText('Falta referencia');
    await expect(page.locator('#dib-capa text', { hasText: /^Falta referencia$/ })).toHaveCount(1);
    await expect(page.locator('#dib-ref')).toBeFocused();
    await page.locator('#dib-ref').fill('ds102277'); await page.locator('#dib-ref').press('Enter');
    await page.locator('#dib-kva').fill('37.5'); await page.locator('#dib-kva').press('Tab');
    await page.locator('#dib-nota').fill('Sobrecargado'); await page.locator('#dib-nota').press('Tab');
    await expect(page.locator('.dib-panel .dib-falta')).toHaveCount(0);
    // La etiqueta: "P1: DS102277" y debajo los datos del poste, los kVA y el comentario
    await conDetalle(page); for (const t of [/^P1: DS102277$/, /^35' · TS3$/, /^Trafo 37\.5 kVA$/, /^Sobrecargado$/]) await expect(page.locator('#dib-capa text', { hasText: t })).toHaveCount(1);
    // Un trafo proyectado suelto: lleva su etiqueta (W1) y no pide referencia
    await page.getByRole('button', { name: 'Transformador proyectado' }).click();
    await tocar(page, 1000, 250);
    e = await d();
    expect(e.filter(x => x.tipo === 'etiqueta').map(x => x.texto)).toEqual(['P1', 'W1']);
    await expect(page.locator('.dib-panel .dib-falta')).toHaveCount(0);
    // En la propuesta: la referencia va en el rótulo y en el trabajo del transformador existente
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.dibujo.elementos.find(x => x.id === 'p1').accion = 'retirar'; });
    const r = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const m = await import('/js/domain/propuesta.js'); return { t: m.trabajos(state.dibujo).map(x => x.texto), svg: (await import('/js/domain/plano-memo.js')).hojaMemo(state.dibujo).svg }; });
    expect(r.t).toContain('Transformador DS102277 37.5 kVA en P1');
    for (const t of ['P1: DS102277', '37.5 kVA']) expect(r.svg).toContain(t);
  });

  test('zoom: acercar y dibujar en el lugar correcto, desplazar el fondo, Ctrl + rueda, pellizco con dos dedos y pantalla completa', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    const vb = () => page.locator('#dib-svg').getAttribute('viewBox');
    // La lámina toma el tamaño de la imagen al terminar de cargarla (en CI puede tardar): esperarla antes de leer la vista
    await expect(page.locator('#dib-svg')).toHaveAttribute('viewBox', '0 0 1600 900');
    const completa = await vb();
    await expect(page.locator('#dib-zoom-pct')).toHaveText('100 %');
    await page.getByRole('button', { name: 'Acercar' }).click();
    await page.getByRole('button', { name: 'Acercar' }).click();
    await expect(page.locator('#dib-zoom-pct')).toHaveText('156 %');
    expect(await vb()).not.toBe(completa);
    // Con zoom, un poste cae donde se toca (en coordenadas de la lámina)
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await tocar(page, 800, 450);
    const c = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.filter(e => e.tipo === 'simbolo').map(e => [Math.round(e.x + 30 * e.escala), Math.round(e.y + 30 * e.escala)]));
    expect(await c()).toEqual([[800, 450]]);
    // Arrastrar el fondo con Seleccionar desplaza la vista (no mueve nada)
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    const antes = (await vb()).split(' ').map(Number);
    await arrastrar(page, [300, 300], [400, 300]);
    const despues = (await vb()).split(' ').map(Number);
    expect(despues[0]).toBeCloseTo(antes[0] - 100, 0);
    expect(await c()).toEqual([[800, 450]]);
    // Ajustar vuelve a toda la lámina
    await page.getByRole('button', { name: 'Ajustar' }).click();
    expect(await vb()).toBe(completa);
    // Ctrl + rueda acerca; la rueda sola no
    const [mx, my] = await pantalla(page, 800, 450);
    await page.mouse.move(mx, my);
    await page.mouse.wheel(0, -300);
    expect(await vb()).toBe(completa);
    // (Chromium de las pruebas toma Ctrl + rueda como zoom del navegador: el evento se manda directo)
    await page.evaluate(([x, y]) => document.getElementById('dib-svg').dispatchEvent(new WheelEvent('wheel', { deltaY: -300, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })), await pantalla(page, 800, 450));
    await expect(page.locator('#dib-zoom-pct')).not.toHaveText('100 %');
    await page.getByRole('button', { name: 'Ajustar' }).click();
    // Pellizco con dos dedos: acerca y no deja nada dibujado (estando en Poste)
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await page.evaluate(() => {
      const s = document.getElementById('dib-svg'); const r = s.getBoundingClientRect(); const cx = r.left + r.width / 2; const cy = r.top + r.height / 3;
      const ev = (tipo, id, x) => s.dispatchEvent(new PointerEvent(tipo, { pointerId: id, pointerType: 'touch', clientX: x, clientY: cy, bubbles: true, cancelable: true, isPrimary: id === 1 }));
      ev('pointerdown', 1, cx - 40); ev('pointerdown', 2, cx + 40);
      for (let k = 1; k <= 6; k++) { ev('pointermove', 1, cx - 40 - k * 15); ev('pointermove', 2, cx + 40 + k * 15); }
      ev('pointerup', 2, cx + 130); ev('pointerup', 1, cx - 130);
    });
    await expect(page.locator('#dib-zoom-pct')).not.toHaveText('100 %');
    expect(await c()).toEqual([[800, 450]]); // el primer dedo no dejó un poste
    // Pantalla completa: solo la barra y el lienzo; Escape sale
    await page.getByRole('button', { name: 'Pantalla completa' }).click();
    await expect(page.locator('.dib-pagina.ampliada')).toHaveCount(1);
    await expect(page.locator('.dib-pagina .hero')).toBeHidden();
    const alto = (await page.locator('.dib-lienzo').boundingBox()).height;
    expect(alto).toBeGreaterThan(550);
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await expect(page.locator('.dib-pagina.ampliada')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('metros de los vanos que se arrastran (y vuelven a su lugar) y puente al vuelo sobre la línea', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 200, 500); await tocar(page, 1000, 500);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await page.locator('#dib-vano-1').fill('40'); await page.locator('#dib-vano-1').press('Tab');
    await expect(page.locator('#dib-capa [data-chip="1"]')).toContainText('40.0 m');
    const tramo = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.tipo === 'polilinea'));
    // Arrastrar el chip de metros: se corre (con guía) y el tramo no se mueve
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    // (el chip va al lado de la línea, debajo en un vano acostado)
    const chip = await page.evaluate(() => { const b = document.querySelector('#dib-capa [data-chip="1"]').getBBox(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    expect(chip[1]).toBeGreaterThan(510);
    await arrastrar(page, chip, [chip[0], chip[1] - 100]);
    let t = await tramo();
    expect(t.puntos.map(q => q.map(Math.round))).toEqual([[200, 500], [1000, 500]]);
    expect(t.desfases['1'].map(Math.round)).toEqual([0, -100]);
    await expect(page.locator('#dib-capa line[stroke-dasharray]')).toHaveCount(1);
    await page.getByRole('button', { name: 'Metros a su lugar' }).click();
    t = await tramo();
    expect(t.desfases).toBeUndefined();
    // Puente al vuelo: cae sobre la línea (imán) y sale en la simbología del cajetín
    await page.getByRole('button', { name: 'Más símbolos…' }).click();
    await page.getByRole('button', { name: 'Puente al vuelo' }).click();
    await tocar(page, 400, 488);
    const p = await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.filter(e => e.simbolo === 'puente').map(e => [Math.round(e.x + 30 * e.escala), Math.round(e.y + 30 * e.escala)]));
    expect(p).toEqual([[400, 500]]);
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-cajetin text', { hasText: 'Puente al vuelo' })).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  test('editor: con Poste activo, tocar un poste lo selecciona (no pone otro), se agranda y los nuevos salen de ese tamaño; color y nombre de cada red', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    const elementos = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos);
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await tocar(page, 400, 400);
    let e = await elementos();
    const escala0 = e[0].escala;
    // Tocar el mismo poste: queda seleccionado, no se pone otro
    await tocar(page, 404, 402);
    e = await elementos();
    expect(e).toHaveLength(1);
    await expect(page.locator('.dib-panel-cab')).toContainText('Poste existente');
    await page.locator('.dib-apariencia summary').click();
    await page.getByRole('button', { name: 'Más grande' }).click();
    await page.getByRole('button', { name: 'Más grande' }).click();
    e = await elementos();
    expect(e[0].escala).toBeCloseTo(escala0 * 1.18 * 1.18, 3);
    expect(Math.round(e[0].x + 30 * e[0].escala)).toBe(400); // crece desde su centro
    // El siguiente poste sale del mismo tamaño
    await tocar(page, 800, 400);
    e = await elementos();
    expect(e).toHaveLength(2);
    expect(e[1].escala).toBeCloseTo(e[0].escala, 3);
    // Dos redes BT: la segunda en azul con nombre; cada una sale aparte en la simbología
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 200, 600); await tocar(page, 700, 600);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await page.getByRole('button', { name: 'Red color #2563eb' }).click();
    await tocar(page, 200, 750); await tocar(page, 700, 750);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await page.locator('#dib-nombre-red').fill('Red BT trafo 2'); await page.locator('#dib-nombre-red').press('Tab');
    e = await elementos();
    const tramos = e.filter(x => x.tipo === 'polilinea');
    expect(tramos.map(t => t.colorRed || null)).toEqual([null, '#2563eb']);
    expect(tramos[1].nombreRed).toBe('Red BT trafo 2');
    const caj = page.locator('#dib-cajetin');
    await page.locator('#dib-ver-cajetin').check();
    await expect(caj.locator('text', { hasText: /^Red BT existente$/ })).toHaveCount(1);
    await expect(caj.locator('text', { hasText: /^Red BT trafo 2$/ })).toHaveCount(1);
    await expect(page.locator('#dib-capa path[stroke="#2563eb"]')).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  test('datos técnicos: altura y estructuras del poste, conductor del tramo y calibre distinto en un vano', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await tocar(page, 400, 400);
    await page.locator('#dib-poste-altura').selectOption('40');
    await page.locator('.dib-agregar-estr summary').click();
    // Sin tramos llegando al poste se abre Secundaria; un toque agrega la estructura
    await page.locator('#dib-poste-lista').getByRole('button', { name: 'RS3', exact: true }).click();
    await expect(page.locator('#dib-capa')).not.toContainText('RS3'); await conDetalle(page); // en el lienzo solo si se pide
    await expect(page.locator('#dib-capa text', { hasText: "40' · RS3" })).toHaveCount(1);
    await page.locator('.dib-estr button').click(); // quitar RS3
    await expect(page.locator('#dib-capa text', { hasText: /^40'$/ })).toHaveCount(1);
    // Tramo de dos vanos con conductor; el segundo vano con otro calibre
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 400, 400); await tocar(page, 900, 400); await tocar(page, 900, 800);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await page.locator('#dib-cond-calibre').selectOption('#1/0');
    await page.locator('#dib-cond-tipo').selectOption('Triplex');
    await page.locator('#dib-vano-cal-2').selectOption('#2');
    await expect(page.locator('#dib-capa text', { hasText: /^#1\/0 Tpx$/ })).toHaveCount(1);
    await expect(page.locator('#dib-capa text', { hasText: /^#2 Tpx$/ })).toHaveCount(1);
    const t = await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.tipo === 'polilinea'));
    expect(t.conductor).toEqual({ calibre: '#1/0', tipo: 'Triplex' });
    expect(t.calibres).toEqual({ 2: '#2' });
    // El siguiente tramo sale con el mismo conductor
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 200, 700); await tocar(page, 600, 700);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    await expect(page.locator('#dib-cond-calibre')).toHaveValue('#1/0');
    expect(errores).toEqual([]);
  });

  test('imagen del croquis encima de un levantamiento: el dibujo se ajusta a la imagen sin perder los metros y se encaja a mano', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    // Lámina de un levantamiento: 1600 × 1000 sin imagen, escala 0.1 m/px, un vano de 400 px = 40 m
    await page.evaluate(async () => {
      const a = await import('/js/actions/dibujo.js');
      a.cargarEnDibujo({ elementos: [{ id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[600, 500], [1000, 500]], metros: {} }, { id: 's', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 982, y: 482 }], escala: 0.1 });
      (await import('/js/views/render.js')).render();
    });
    await expect(page.locator('#dib-capa text', { hasText: /^40\.0 m$/ })).toHaveCount(1);
    // Croquis de 800 × 500: el dibujo pasa a la mitad, los metros siguen en 40 m y queda en "Encajar"
    await subirImagen(page, 800, 500);
    const estado = () => page.evaluate(async () => { const d = (await import('/js/state.js')).state.dibujo; return { t: d.elementos.find(e => e.tipo === 'polilinea'), s: d.elementos.find(e => e.tipo === 'simbolo'), escala: d.escala, h: d.herramienta }; });
    let e = await estado();
    expect(e.t.puntos).toEqual([[300, 250], [500, 250]]);
    expect(e.t.grosor).toBe(3);
    expect(e.s.escala).toBeCloseTo(0.3, 5);
    expect(e.escala).toBeCloseTo(0.2, 5);
    expect(e.h).toBe('encajar');
    await expect(page.locator('#dib-capa text', { hasText: /^40\.0 m$/ })).toHaveCount(1);
    await expect(page.locator('.dib-panel-cab')).toContainText('Encajar el dibujo sobre la imagen');
    // Arrastrar mueve todo el dibujo
    await arrastrar(page, [400, 250], [450, 300]);
    e = await estado();
    expect(e.t.puntos.map(p => p.map(Math.round))).toEqual([[350, 300], [550, 300]]);
    expect(Math.round(e.s.x + 30 * e.s.escala)).toBe(550);
    // Agrandar: el vano mide más px pero sigue siendo 40 m
    await page.getByRole('button', { name: 'Agrandar mucho el dibujo' }).click();
    e = await estado();
    expect(e.t.puntos[1][0] - e.t.puntos[0][0]).toBeCloseTo(250, 3);
    await expect(page.locator('#dib-capa text', { hasText: /^40\.0 m$/ })).toHaveCount(1);
    // Imagen más tenue y listo
    await page.locator('#dib-opacidad').fill('0.5');
    await expect(page.locator('#dib-svg > image')).toHaveAttribute('opacity', '0.5');
    await page.getByRole('button', { name: 'Listo' }).click();
    await expect(page.locator('.dib-panel-cab')).toContainText('Lámina');
    expect(errores).toEqual([]);
  });

  test('mover o girar todo el dibujo: el trazo gira desde su centro, los postes y etiquetas siguen derechos y los metros no cambian', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    // Vano horizontal de 40 m (400 px a 0.1 m/px) con un poste en cada punta y la etiqueta del segundo
    await page.evaluate(async () => {
      const a = await import('/js/actions/dibujo.js');
      a.cargarEnDibujo({ elementos: [
        { id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[600, 500], [1000, 500]], metros: {} },
        { id: 's1', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 582, y: 482 },
        { id: 's2', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 982, y: 482 },
        { id: 'e', tipo: 'etiqueta', estilo: 'existente', texto: 'P2', tam: 28, tx: 1000, ty: 500, x: 1030, y: 420 },
      ], escala: 0.1 });
      (await import('/js/views/render.js')).render();
    });
    await menuDib(page, 'Imagen de fondo', 'Mover o girar todo');
    await expect(page.locator('.dib-panel-cab')).toContainText('Encajar el dibujo sobre la imagen');
    await page.getByRole('button', { name: 'Girar el dibujo 90° a la derecha' }).click();
    const est = () => page.evaluate(async () => { const d = (await import('/js/state.js')).state.dibujo; const by = id => d.elementos.find(e => e.id === id); return { t: by('t').puntos, s2: [by('s2').x + 18, by('s2').y + 18], e: by('e'), escala: d.escala }; });
    let e = await est();
    const r = v => v.map(p => p.map(Math.round));
    // Gira desde el centro de los puntos → el vano queda vertical, mismo largo
    expect(r(e.t)[0][0]).toBe(r(e.t)[1][0]);
    expect(Math.abs(e.t[1][1] - e.t[0][1])).toBeCloseTo(400, 5);
    expect(e.escala).toBe(0.1);
    // El poste 2 sigue en la punta del vano; la etiqueta se mueve con su punto, sin girar ni cambiar de lado
    expect(e.s2.map(Math.round)).toEqual(r([e.t[1]])[0]);
    expect([e.e.tx, e.e.ty].map(Math.round)).toEqual(r([e.t[1]])[0]);
    expect(Math.round(e.e.x - e.e.tx)).toBe(30); expect(Math.round(e.e.y - e.e.ty)).toBe(-80);
    await expect(page.locator('#dib-capa text', { hasText: /^40\.0 m$/ })).toHaveCount(1);
    // Ángulo escrito: 90 más vuelve al revés; deshacer regresa un paso
    await page.locator('#dib-giro').fill('-90'); await page.locator('#dib-giro').press('Enter');
    e = await est();
    expect(r(e.t)).toEqual([[600, 500], [1000, 500]]);
    await page.getByRole('button', { name: 'Deshacer' }).click();
    e = await est();
    expect(r(e.t)[0][0]).toBe(r(e.t)[1][0]);
    expect(errores).toEqual([]);
  });

  test('anclar medidas: se mueven los postes y los metros de los vanos no cambian; al soltarlas vuelven a la escala', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    // Vano de 400 px a 0.1 m/px = 40 m, con un poste en cada punta
    await page.evaluate(async () => {
      const a = await import('/js/actions/dibujo.js');
      a.cargarEnDibujo({ elementos: [
        { id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[600, 500], [1000, 500]], metros: {} },
        { id: 's1', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 582, y: 482 },
        { id: 's2', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 982, y: 482 },
      ], escala: 0.1 });
      (await import('/js/views/render.js')).render();
    });
    const metros = () => page.locator('#dib-capa [data-id="t"] [data-chip] text').first();
    await expect(metros()).toHaveText('40.0 m');
    await page.getByRole('button', { name: 'Anclar medidas' }).click();
    await expect(page.getByRole('button', { name: 'Medidas ancladas' })).toHaveAttribute('aria-pressed', 'true');
    // Mover el poste 2 hacia abajo: el vano se estira en pantalla pero sigue midiendo 40 m
    await arrastrar(page, [1000, 500], [1000, 700]);
    const t = await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === 't'));
    expect(t.puntos[1].map(Math.round)).toEqual([1000, 700]);
    expect(t.metrosAncla).toEqual({ 1: 40 });
    await expect(metros()).toHaveText('40.0 m');
    // Un tramo nuevo con las medidas ancladas también queda anclado al terminarlo
    await page.evaluate(async () => { const a = await import('/js/actions/dibujo.js'); const { state } = await import('/js/state.js'); const d = state.dibujo; d.elementos.push({ id: 'n', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[600, 500], [600, 300]], metros: {} }); d.tramo = 'n'; a.terminarTramoDib(); });
    expect(await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === 'n').metrosAncla)).toEqual({ 1: 20 });
    // Soltar: los metros vuelven a salir de la escala (el vano movido ahora mide 44.7 m)
    await page.getByRole('button', { name: 'Medidas ancladas' }).click();
    await expect(metros()).toHaveText('44.7 m');
    expect(errores).toEqual([]);
  });

  test('varias redes: un tramo que no toca la red pregunta si es otra, se nombra toda la red y salen aparte en la simbología y en la lámina', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await page.evaluate(async () => {
      const a = await import('/js/actions/dibujo.js');
      a.cargarEnDibujo({ elementos: [{ id: 'r1', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[100, 200], [500, 200]], metros: {} }], escala: 0.1 });
      window.__preguntas = []; window.confirm = m => { window.__preguntas.push(m); return true; }; window.prompt = (m, def) => { window.__preguntas.push(def); return 'Trafo P4'; };
      // Termina un tramo (como al dibujarlo)
      window.__tramo = async (id, puntos) => { const { state } = await import('/js/state.js'); state.dibujo.elementos.push({ id, tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos, metros: {} }); state.dibujo.tramo = id; a.terminarTramoDib(); };
    });
    const el = id => page.evaluate(async id => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === id), id);
    // Lejos de la red: pregunta si es otra y la nombra (con otro color)
    await page.evaluate(() => window.__tramo('r2', [[100, 600], [500, 600]]));
    expect((await page.evaluate(() => window.__preguntas))[0]).toContain('no toca la red BT que ya está dibujada');
    expect((await page.evaluate(() => window.__preguntas))[1]).toBe('Red BT 2');
    let r2 = await el('r2');
    expect(r2.nombreRed).toBe('Trafo P4'); expect(r2.colorRed).toBe('#2563eb');
    // Un tramo que sale de esa red toma su color y su nombre, sin preguntar
    await page.evaluate(() => window.__tramo('r3', [[500, 600], [500, 800]]));
    expect(await page.evaluate(() => window.__preguntas.length)).toBe(2);
    expect(await el('r3')).toMatchObject({ nombreRed: 'Trafo P4', colorRed: '#2563eb' });
    // Renombrar desde el panel cambia toda la red conectada
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); state.dibujo.sel = 'r3'; render(); });
    await expect(page.locator('.dib-panel')).toContainText('2 tramos conectados');
    await expect(page.locator('.dib-panel')).toContainText('Se aplican a toda la red conectada');
    await page.locator('#dib-nombre-red').fill('Red BT trafo P4'); await page.locator('#dib-nombre-red').press('Tab');
    expect((await el('r2')).nombreRed).toBe('Red BT trafo P4');
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); state.dibujo.sel = 'r1'; render(); });
    await page.locator('#dib-nombre-red').fill('Red BT trafo P1'); await page.locator('#dib-nombre-red').press('Tab');
    expect((await el('r2')).nombreRed).toBe('Red BT trafo P4'); // la otra red no cambia
    // Simbología del cajetín y leyenda de la lámina de propuesta: una entrada por red
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-cajetin text', { hasText: /^Red BT trafo P1$/ })).toHaveCount(1);
    await expect(page.locator('#dib-cajetin text', { hasText: /^Red BT trafo P4$/ })).toHaveCount(1);
    const svg = await page.evaluate(async () => (await import('/js/domain/plano-memo.js')).hojaMemo((await import('/js/state.js')).state.dibujo).svg);
    expect(svg).toContain('>Red BT trafo P1<'); expect(svg).toContain('>Red BT trafo P4<');
    for (const c of ['#1d4ed8', '#15803d']) expect(svg).toContain(`stroke="${c}"`); // cada red con su color también en el plano
    expect(errores).toEqual([]);
  });

  test('transformador sobre el poste encima de las líneas, la etiqueta no lo tapa y el usuario lleva una nota', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 900 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await page.evaluate(async () => {
      const a = await import('/js/actions/dibujo.js');
      // El trafo y el poste se pusieron antes que el tramo (en el arreglo van primero)
      a.cargarEnDibujo({ elementos: [
        { id: 'tr', tipo: 'simbolo', simbolo: 'trafo', color: '#15803d', grosor: 3, escala: 0.6, rot: 0, x: 782, y: 432 },
        { id: 'p3', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 782, y: 432, altura: 35 },
        { id: 't1', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 300], [800, 450], [1300, 600]], metros: {} },
        { id: 'u', tipo: 'simbolo', simbolo: 'usuario', color: '#dc2626', grosor: 3, escala: 0.8, rot: 0, x: 1000, y: 700 },
        { id: 'e', tipo: 'etiqueta', estilo: 'existente', texto: 'P3, DS10379', tam: 28, tx: 800, ty: 450, x: 900, y: 250 },
      ], escala: 0.1 });
      (await import('/js/views/render.js')).render();
    });
    // Orden de dibujo: tramo, poste, trafo y usuario, etiqueta
    const orden = await page.evaluate(() => [...document.querySelectorAll('#dib-capa > [data-id]')].map(g => g.dataset.id));
    expect(orden).toEqual(['t1', 'p3', 'tr', 'u', 'e']);
    // La guía de la etiqueta termina en el borde del símbolo (sin el punto encima)
    const guia = await page.evaluate(() => { const l = document.querySelectorAll('#dib-capa [data-id="e"] line')[1]; return [Number(l.getAttribute('x2')), Number(l.getAttribute('y2'))]; });
    expect(Math.hypot(guia[0] - 800, guia[1] - 450)).toBeGreaterThan(10);
    expect(await page.locator('#dib-capa [data-id="e"] circle').count()).toBe(0);
    // Nota del usuario: se escribe en el panel y sale junto al símbolo
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); state.dibujo.sel = 'u'; render(); });
    await expect(page.locator('.dib-panel')).not.toContainText('Datos del poste');
    await page.locator('#dib-nota').fill('Medidor 12345678'); await page.locator('#dib-nota').press('Tab');
    await expect(page.locator('#dib-capa [data-id="u"] text', { hasText: 'Medidor 12345678' })).toHaveCount(1);
    const svg = await page.evaluate(async () => (await import('/js/domain/plano-memo.js')).hojaMemo((await import('/js/state.js')).state.dibujo).svg);
    expect(svg).toContain('Medidor 12345678');
    // La simbología usa solo el nombre corto del punto
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-cajetin text', { hasText: /^P3$/ })).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  test('proyectos: se guardan en la base para el equipo, se marcan los cambios sin guardar y se vuelven a abrir', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 200, 500); await tocar(page, 1000, 500);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    // Guardar como proyecto: nombre y referencia
    await menuDib(page, 'Archivo', 'Guardar como proyecto');
    await page.locator('#dib-proy-nombre').fill('Propuesta Col. Prueba');
    await page.locator('#dib-proy-ref').fill('WO-1');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('.dib-proyecto')).toContainText('Propuesta Col. Prueba');
    await expect(page.locator('.dib-proyecto .tg')).toHaveText('Guardado');
    let esc = await app.escrituras();
    const meta = esc.find(([op, r]) => op === 'set' && /^dibujos\/[^/]+$/.test(r));
    const datos = esc.find(([op, r]) => op === 'set' && /^dibujosDatos\/[^/]+$/.test(r));
    expect(meta[2]).toMatchObject({ nombre: 'Propuesta Col. Prueba', referencia: 'WO-1' });
    expect(datos[2].fondo.src.startsWith('data:image/jpeg')).toBe(true); // la imagen se guarda en JPG
    expect(JSON.parse(datos[2].datos).elementos.filter(e => e.tipo === 'polilinea')).toHaveLength(1);
    // Un cambio: queda "sin guardar"; Guardar actualiza el mismo proyecto
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await tocar(page, 600, 500);
    await expect(page.locator('.dib-proyecto .tg')).toHaveText('Cambios sin guardar');
    await page.locator('.dib-proyecto').getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('.dib-proyecto .tg')).toHaveText('Guardado');
    esc = await app.escrituras();
    expect(esc.filter(([op, r]) => op === 'set' && /^dibujos\/[^/]+$/.test(r)).map(([, r]) => r)).toEqual([meta[1], meta[1]]);
    // Nuevo dibujo y volver a abrir el proyecto desde la lista
    await menuDib(page, 'Archivo', 'Nuevo dibujo');
    await expect(page.locator('.dib-proyecto')).toContainText('Borrador');
    await menuDib(page, 'Archivo', 'Abrir proyecto (1)');
    await expect(page.locator('.dib-proy-card')).toContainText('WO-1');
    await page.locator('.dib-proy-card').getByRole('button', { name: 'Abrir' }).click();
    await expect(page.locator('.dib-proyecto')).toContainText('Propuesta Col. Prueba');
    const el = await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.map(e => e.tipo));
    expect(el.sort()).toEqual(['polilinea', 'simbolo']);
    await expect(page.locator('#dib-svg image')).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  test('red del plano: qué trafo alimenta, distancia del usuario, trabajos de los memos, BDI, revisión y planos sin encimar', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const lv = await import('/js/domain/levantamiento.js'); const al = await import('/js/domain/alimentacion.js'); const pr = await import('/js/domain/propuesta.js'); const sc = await import('/js/domain/seccionar.js'); const pm = await import('/js/domain/plano-memo.js'); const bd = await import('/js/domain/bdi.js');
      const xy = { P1: [0, 0], P2: [40, 0], P3: [80, 0], P4: [120, 0], P5: [0, 50], U: [120, 12] }; const puntos = {}; const vanos = {}; Object.entries(xy).forEach(([k, [x, y]], i) => { puntos[k] = { lat: 13.6 + y / 111320, lng: -89.2 + x / 108100, tipo: k === 'U' ? 'usuario' : 'poste', nombre: k === 'U' ? 'USUARIO' : k, orden: i, altura: 35, estructuras: ['TS2'] }; });
      Object.assign(puntos.P1, { trafos: ['50'], referencia: 'DS900001', inspTrafo: { tap: '3' }, unidad: '23T1C' }); puntos.U.medidor = 'M-1'; puntos.P4.insp = { material: 'Concreto', marcas: { fisurado: true } };
      [['P1', 'P2'], ['P2', 'P3'], ['P3', 'P4'], ['P1', 'P5']].forEach(([a, b], i) => { vanos['v' + i] = { a, b, tramo: 'bt', orden: i, metros: 40, calibre: '#4', insp: { fasesMat: 'WP', neutroCal: '#6', neutroMat: 'Copperweld', ...(i === 3 ? { marcas: { poda: true } } : {}) }, acom: { a: 1, b: 1, d: 2 } }; }); vanos.u = { a: 'P4', b: 'U', tramo: 'acometida', metros: 12, orden: 9 };
      const lev = { puntos, vanos }; const d = { ...lv.aDibujo(lev), lamina: { titulo: 'X' }, fondo: null }; const E = () => d.elementos; const et = n => E().find(e => e.tipo === 'etiqueta' && e.texto.split('\n')[0] === n); const sim = n => E().find(e => e.tipo === 'simbolo' && Math.hypot(e.x + 30 * e.escala - et(n).tx, e.y + 30 * e.escala - et(n).ty) < 2); const tramo = (a, b) => E().find(e => e.tipo === 'polilinea' && [a, b].every(n => e.puntos.some(p => Math.hypot(p[0] - et(n).tx, p[1] - et(n).ty) < 2)));
      const lejos = lv.distanciaUsuario(lev); const antes = al.revisarPlano(d, { accionDe: pr.accionDe }).map(x => x.texto); const llega = { trafo: [sim('P1').tap, sim('P1').unidad], neutro: tramo('P1', 'P2').neutro, medidor: E().find(e => e.simbolo === 'usuario').medidor, material: sim('P4').material };
      // Propuesta: seccionar en P2 hacia P3, trafo nuevo en P3, cambiar el conductor P3–P4, poste P4 por uno de 40' y regular el TAP
      const p2 = [et('P2').tx, et('P2').ty]; const s = sc.seccionar(E(), p2, 12, () => 'n1'); d.elementos = s.elementos; const lado = tramo('P2', 'P3').id; d.elementos.push({ id: 'corte', tipo: 'simbolo', simbolo: 'seccionamiento', escala: .6, x: p2[0] - 18, y: p2[1] - 18, lado, alimenta: 'P3' }); d.elementos.push({ ...sim('P3'), id: 'tn', simbolo: 'trafo_nuevo', trafos: ['25'], unidad: '13T1C', tap: '2', altura: undefined, estructuras: undefined });
      Object.assign(tramo('P3', 'P4'), { accion: 'reemplazar', fases: '2', reemplazo: { conductor: { calibre: '#2', tipo: 'WP' }, neutro: { calibre: '#2', tipo: 'ACSR' } } }); Object.assign(sim('P4'), { accion: 'reemplazar', reemplazo: { altura: 40 } }); sim('P1').obras = [{ id: 'o', k: 'tap', modo: 'baja', n: '1' }]; tramo('P1', 'P5').obras = [{ id: 'q', k: 'poda', metros: '' }];
      const luego = al.distanciaFuente(pr.elementosPropuestos(E()), d.escala); const bdi = pr.filasBDI(d).filas; const svg = pm.hojaMemo(d).svg;
      // Escala equivocada: los mismos vanos a 4 m
      const mala = { ...d, elementos: E().map(e => (e.tipo === 'polilinea' ? { ...e, metros: { 1: 4 } } : e)) };
      return { lejos: [lejos.metros, lejos.trafo.referencia, lejos.poste], antes, llega, luego: [luego.metros, luego.trafo.id], redes: al.redesBT(E(), d.escala).map(q => [q.nombre, q.datos, q.metros]), trabajos: pr.trabajos(d).map(t => `${t.texto} | ${t.cantidad}`), bdi: bdi.map(f => [f.nom, f.placa, f.r.pts, f.r.n, f.ir.pts, f.ir.n, f.i.pts, f.i.n].join('|')), mala: al.revisarPlano(mala, { accionDe: pr.accionDe }).map(x => x.texto), svg, html: bd.tablaBDI(bdi).html, actual: pr.elementosActuales(E()).filter(e => e.tipo === 'etiqueta').map(e => e.texto) };
    });
    expect(r.lejos).toEqual([132, 'DS900001', 'P4']); expect(r.luego).toEqual([52, 'tn']); expect(r.llega).toEqual({ trafo: ['3', '23T1C'], neutro: { calibre: '#6', tipo: 'Copperweld' }, medidor: 'M-1', material: 'Concreto' });
    expect(r.antes).toEqual(expect.arrayContaining(['En campo, P4: fisurado. No tiene trabajo', 'En campo, P1–P5: vegetación (poda). No tiene trabajo'])); expect(r.mala[0]).toBe('Los vanos miden de 4.0 a 4.0 m: revisa la escala');
    expect(r.redes).toEqual([['Red BT DS900001', '50 kVA, TAP 3', 80], ['Red BT trafo P3', '25 kVA, TAP 2', 80]]); expect(r.actual).toContain('P3'); // donde va el trafo nuevo hoy ya hay un poste
    expect(r.trabajos).toEqual(['Seccionar red BT en P2 (TS2 → CS2); hacia P3 pasa al trafo P3 | 1 u', "Cambiar poste 35' con TS2 por 40' con TS2 (P4) | 1 u", 'Cambiar conductor #4 WP por #2 WP, P3–P4 | 40 m', 'Transformador 25 kVA (13T1C) en P3, dejar en TAP 2 | 1 u', 'Regular TAP en DS900001, disminuir 1 TAP | 1 u', 'Realizar poda lineal de P1 a P5 | 40 m']);
    expect(r.bdi).toEqual(['Apertura del DS900001 (validar y aperturar CT aguas arriba)|DS900001||||||', 'Seccionar red BT en P2||P2|1||||', 'Remover TS2||P2 y P4|2||||', 'Instalar CS2||||||P2|1', 'Remover poste de concreto de 35 ft||P4|1||||', 'Instalar poste de concreto de 40 ft||||||P4|1', 'Instalar TS2||||||P4|1',
      'Remover cable WP #4, 2 fases||P3 y P4|80||||', 'Remover neutro Copperweld #6||P3 y P4|40||||', 'Instalar cable WP #2, 2 fases||||||P3 y P4|80', 'Instalar neutro ACSR #2||||||P3 y P4|40', 'RI acometidas 120 V||P3 y P4|2|P3 y P4|2||', 'RI acometidas 240 V||P3 y P4|2|P3 y P4|2||', 'Instalar 13T1C de 25 kVA, dejar en TAP 2||||||P3|1', 'Regular TAP en DS900001, disminuir 1 TAP|DS900001||||||', 'Realizar poda lineal||||||P1 y P5|40']);
    expect(r.html).toContain('REMOCION DE INSTALACION ORIGINAL ( R )'); expect(r.svg).toContain('52 m'); expect(r.svg).not.toContain('NaN'); expect(r.svg).not.toContain('undefined');
  });

  test('estructuras al seccionar: TS, TD, CE y CR pasan a corte con su número; el poste que además se cambia no se cuenta dos veces', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const { estructurasCorte } = await import('/js/domain/seccionar.js'); const { nombreEstructura } = await import('/js/domain/red.js'); const pr = await import('/js/domain/propuesta.js');
      const s = (id, x, k, m = {}) => ({ id, tipo: 'simbolo', simbolo: k, escala: 0.6, rot: 0, x: x - 18, y: 482, ...m });
      const plano = poste => ({ lamina: {}, elementos: [{ id: 't1', tipo: 'polilinea', tramo: 'bt', grosor: 6, puntos: [[300, 500], [500, 500]] }, { id: 't2', tipo: 'polilinea', tramo: 'bt', grosor: 6, puntos: [[500, 500], [700, 500]] }, s('p', 500, 'poste', { altura: 26, ...poste }), s('c', 500, 'seccionamiento'), { id: 'e', tipo: 'etiqueta', texto: 'P2', tx: 500, ty: 500, x: 480, y: 400 }] });
      const ver = poste => { const d = plano(poste); return { bdi: pr.filasBDI(d).filas.map(f => `${f.nom} ${f.r.n || '-'} ${f.i.n || '-'}`), queda: pr.elementosPropuestos(d.elementos).find(e => e.id === 'p').estructuras, textos: pr.trabajos(d).map(t => t.texto) }; };
      return { cambia: estructurasCorte(['TS2', 'TD1', 'CE2', 'cr2']), igual: estructurasCorte(['CS2', 'RS2', 'CV1', 'CR', 'TD', '23CR2', '23TS1']).antes, cv: ['CV1', 'CV'].map(nombreEstructura),
        ce: ver({ estructuras: ['23TS1', 'CE2', 'CN'] }), cambiado: ver({ estructuras: ['CE2'], accion: 'reemplazar', reemplazo: { altura: 35 } }), aMano: ver({ estructuras: ['CE2'], accion: 'reemplazar', reemplazo: { altura: 35, estructuras: ['CS2'] } }), proyectado: ver({ simbolo: 'poste_nuevo', estructuras: ['TS2'] }) };
    });
    expect(r.cambia).toEqual({ antes: ['TS2', 'TD1', 'CE2', 'cr2'], despues: ['CS2', 'CD1', 'CS2', 'CS2'] }); expect(r.igual).toEqual([]); expect(r.cv).toEqual(['Cruce vertical secundario', 'Cruce vertical sencillo para neutro']);
    expect(r.ce).toEqual({ bdi: ['Seccionar red BT en P2 1 -', 'Remover CE2 1 -', 'Instalar CS2 - 1'], queda: ['23TS1', 'CS2', 'CN'], textos: ['Seccionar red BT en P2 (CE2 → CS2)'] });
    const poste = ['Seccionar red BT en P2 1 -', 'Remover poste de 26 ft 1 -', 'Remover CE2 1 -', 'Instalar poste de 35 ft - 1', 'Instalar CS2 - 1'];
    expect(r.cambiado).toMatchObject({ bdi: poste, queda: ['CS2'] }); expect(r.cambiado.textos).toContain("Cambiar poste 26' con CE2 por 35' con CS2 (P2)"); expect(r.aMano).toMatchObject({ bdi: poste, queda: ['CS2'] });
    expect(r.proyectado).toMatchObject({ bdi: ['Seccionar red BT en P2 1 -', 'Instalar poste de 26 ft - 1', 'Instalar CS2 - 1'], queda: ['CS2'] });
  });

  test('estructuras del secundario con dibujo: una fila cada una, se pone y se quita con su número, ficha, buscador y Atrás', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); app = await abrirApp(page); await cerrarAlerta(page); await page.evaluate(() => localStorage.removeItem('nettracker_dibujo')); await nav(page, 'Dibujar');
    // Todas las familias de la lista tienen ficha, y las que se confunden también existen
    expect(await page.evaluate(async () => { const { FICHAS_BT, codigosBT, alSeccionar } = await import('/js/domain/estructuras-bt.js'); const { ESTRUCTURAS } = await import('/js/domain/red.js'); const fam = [...new Set(ESTRUCTURAS.find(g => g.k === 'sec').items.map(i => i.codigo.replace(/\d+$/, '')))]; return { sin: fam.filter(k => !FICHAS_BT[k]), malas: Object.entries(FICHAS_BT).filter(([k, f]) => !codigosBT(k).length || f.confunde.some(([q]) => q === k || !FICHAS_BT[q])).map(([k]) => k), corte: ['TS', 'TD', 'CE', 'CR', 'CS', 'RS'].map(k => alSeccionar(k)?.k || '') }; })).toEqual({ sin: [], malas: [], corte: ['CS', 'CD', 'CS', 'CS', '', ''] });
    await page.evaluate(async () => { const { cargarEnDibujo } = await import('/js/actions/dibujo.js'); const { render } = await import('/js/views/render.js'); cargarEnDibujo({ elementos: [{ id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 500], [700, 500]], metros: { 1: 40 } }, { id: 'p', tipo: 'simbolo', simbolo: 'poste', color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: 682, y: 482 }], lamina: {} }); render(); seleccionarDib('p'); });
    const puestas = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === 'p').estructuras || []);
    await page.locator('.dib-agregar-estr summary').click(); const lista = page.locator('#dib-poste-lista');
    await expect(lista.locator('.estr-fila:visible')).toHaveCount(10); await expect(lista.locator('.dib-estr-op:visible')).toHaveCount(0);
    const num = c => page.locator('.dib-agregar-estr').getByRole('button', { name: c, exact: true });
    await num('CE2').click(); expect(await puestas()).toEqual(['CE2']); await expect(num('CE2')).toHaveAttribute('aria-pressed', 'true');
    // La ficha: a qué pasa al seccionar, de una a otra, y el número también se pone ahí
    await page.getByRole('button', { name: 'Ver CE, corte empuentado' }).click(); const ficha = page.locator('#dib-poste-ficha');
    await expect(ficha).toContainText('Pasa a CS, corte.'); await expect(ficha).toContainText('vanos de más de 60 m'); await expect(lista).toHaveCount(0);
    await ficha.locator('.estr-otras button', { hasText: 'Prolongación' }).click(); await expect(ficha.locator('.estr-nom')).toHaveText('PSProlongación'); await expect(ficha).not.toContainText('Si seccionas aquí');
    await num('PS1').click(); expect(await puestas()).toEqual(['CE2', 'PS1']); await num('PS1').click(); expect(await puestas()).toEqual(['CE2']);
    await page.goBack(); await expect(ficha).toHaveCount(0); await expect(lista).toBeVisible(); // Atrás vuelve a la lista, no sale de Dibujar
    await num('CE2').click(); expect(await puestas()).toEqual([]);
    // El buscador encuentra por código o nombre, también lo de otros grupos
    await page.locator('#dib-poste-buscar').fill('remate'); await expect(lista.locator('.estr-fila:visible b')).toHaveText(['RS', 'CR']); await expect(lista.locator('.dib-estr-op:visible', { hasText: '23RH1' })).toHaveCount(1);
    await page.locator('#dib-poste-buscar').fill('zz'); await expect(lista.locator('.dib-estr-nada')).toBeVisible();
    await page.locator('.dib-estr-grupos button', { hasText: 'Primaria' }).click(); await expect(lista.locator('.estr-fila:visible')).toHaveCount(0); expect(app.errores).toEqual([]);
  });

  test('otros trabajos en el panel y tabla BDI que se corrige: lo escrito encima se queda, filas a mano y copiar', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); app = await abrirApp(page, { excel: true }); await cerrarAlerta(page); await page.evaluate(() => localStorage.removeItem('nettracker_dibujo')); await nav(page, 'Dibujar');
    await page.evaluate(async () => { const { cargarEnDibujo } = await import('/js/actions/dibujo.js'); const { render } = await import('/js/views/render.js'); const s = (id, x, k, m = {}) => ({ id, tipo: 'simbolo', simbolo: k, color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: 482, ...m }); const e = (id, x, t) => ({ id, tipo: 'etiqueta', estilo: 'existente', texto: t, tam: 22, tx: x, ty: 500, x: x - 20, y: 400 });
      cargarEnDibujo({ elementos: [{ id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 500], [700, 500]], metros: { 1: 40 } }, s('a', 300, 'trafo', { trafos: ['50'], referencia: 'DS900001' }), s('b', 700, 'poste'), e('ea', 300, 'P1'), e('eb', 700, 'P2')], lamina: {} }); render(); seleccionarDib('a'); });
    await page.locator('#dib-tr-tap').selectOption('3'); await page.locator('#dib-tr-unidad').selectOption('23T1C'); await page.getByRole('button', { name: '+ Regular TAP' }).click(); await page.locator('.dib-obra select').selectOption('baja'); await page.locator('.dib-obra input').fill('2'); await page.locator('.dib-obra input').press('Tab');
    await page.evaluate(() => seleccionarDib('b')); await page.getByRole('button', { name: '+ Reparar neutro' }).click(); await page.locator('.dib-menu > summary', { hasText: 'Exportar' }).click(); await page.locator('.dib-menu-item', { hasText: 'Tabla BDI' }).click();
    const filas = page.locator('.bdi tbody tr'); await expect(filas).toHaveCount(3); await expect(filas.nth(1).locator('textarea').first()).toHaveValue('Regular TAP en DS900001, disminuir 2 TAP'); await expect(filas.nth(2).locator('textarea').first()).toHaveValue('Reparar neutro en P2, instalar camisa de compresión');
    await filas.nth(1).locator('textarea').first().fill('Regular TAP con guantes'); await filas.nth(1).locator('textarea').first().press('Tab'); await page.getByRole('button', { name: 'Fila', exact: true }).click(); await expect(filas).toHaveCount(4); await filas.nth(3).locator('textarea').first().fill('Cable dúplex #6'); await filas.nth(3).locator('textarea').first().press('Tab');
    await page.getByRole('button', { name: 'Quitar la fila 1' }).click(); await expect(filas).toHaveCount(3); await expect(page.getByRole('button', { name: /^Volver a poner: Apertura/ })).toBeVisible();
    await page.evaluate(() => { window.__c = null; window.ClipboardItem = class { constructor(x) { this.x = x; } }; navigator.clipboard.write = async ([i]) => { window.__c = await i.x['text/plain'].text(); }; }); await page.getByRole('button', { name: 'Copiar para Word' }).click(); await expect.poll(() => page.evaluate(() => window.__c)).toContain('Regular TAP con guantes'); expect(await page.evaluate(() => window.__c)).toContain('Cable dúplex #6');
    const baja = page.waitForEvent('download'); await page.getByRole('button', { name: 'Bajar en Excel' }).click(); expect((await baja).suggestedFilename()).toMatch(/^BDI .*\.xlsx$/);
  });

  test('cambiar bajadas: calibre nuevo según los kVA, texto de la propuesta y dos filas en la BDI', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); app = await abrirApp(page); await cerrarAlerta(page); await page.evaluate(() => localStorage.removeItem('nettracker_dibujo')); await nav(page, 'Dibujar');
    await page.evaluate(async () => { const { cargarEnDibujo } = await import('/js/actions/dibujo.js'); const { render } = await import('/js/views/render.js'); const s = (id, x, k, m = {}) => ({ id, tipo: 'simbolo', simbolo: k, color: '#111827', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: 482, ...m }); const e = (id, x, t) => ({ id, tipo: 'etiqueta', estilo: 'existente', texto: t, tam: 22, tx: x, ty: 500, x: x - 20, y: 400 });
      cargarEnDibujo({ elementos: [{ id: 't', tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [[300, 500], [700, 500]], metros: { 1: 40 } }, s('a', 300, 'trafo', { trafos: ['50'], referencia: 'DS900001', bajadasCal: '#2' }), s('b', 700, 'poste'), s('n', 1000, 'trafo_nuevo', { trafos: ['25'] }), e('ea', 300, 'P1'), e('eb', 700, 'P2')], lamina: {} }); render(); seleccionarDib('a'); });
    const bdi = () => page.evaluate(async () => { const pr = await import('/js/domain/propuesta.js'); const { state } = await import('/js/state.js'); const f = pr.filasBDI(state.dibujo).filas.filter(x => /bajadas/.test(x.nom)); return { t: pr.trabajos(state.dibujo).filter(x => /bajadas/.test(x.texto)).map(x => x.texto), f: f.map(x => [x.nom, x.placa, x.r.pts, x.r.n, x.i.pts, x.i.n].join('|')) }; });
    await page.getByRole('button', { name: '+ Cambiar bajadas' }).click(); const cal = page.locator('.dib-obra select'); await expect(cal).toHaveValue('#2/0'); await expect(page.locator('.dib-obra')).toContainText('Para 50 kVA: cobre #2/0');
    expect(await bdi()).toEqual({ t: ['Cambiar bajadas del transformador DS900001 de cobre #2 a cobre 2/0'], f: ['Remover bajadas de transformador, cobre #2|DS900001|P1|1||', 'Instalar bajadas de transformador, cobre 2/0|DS900001|||P1|1'] });
    // Al cambiar el transformador, el calibre sigue a los kVA nuevos; el elegido a mano se respeta y se avisa si es más delgado
    await page.evaluate(() => { setAccionDib('reemplazar'); setReemplazoKvaDib('75'); }); await expect(cal).toHaveValue('#4/0'); await cal.selectOption('#1/0'); await expect(page.locator('.dib-obra .lev-norma.mal')).toContainText('es más delgado'); expect((await bdi()).f[1]).toContain('cobre 1/0');
    // Banco sin calibre anotado: no se inventa el de hoy ni el nuevo, y es un juego por transformador
    await page.evaluate(() => { setAccionDib('existente'); setDatoDib('bajadasCal', ''); setKvaDib('25, 25, 25'); }); await cal.selectOption(''); await expect(cal).toHaveValue('');
    expect(await bdi()).toEqual({ t: ['Cambiar bajadas del transformador DS900001'], f: ['Remover bajadas de transformador|DS900001|P1|3||', 'Instalar bajadas de transformador|DS900001|||P1|3'] });
    await page.evaluate(() => seleccionarDib('n')); await expect(page.locator('.dib-obras')).toBeVisible(); await expect(page.getByRole('button', { name: '+ Cambiar bajadas' })).toHaveCount(0);
  });

  test('nada encima de nada: lienzo y plano del memo con una red apretada, con y sin detalle; lo puesto a mano se respeta', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); app = await abrirApp(page); await cerrarAlerta(page); await page.evaluate(() => localStorage.removeItem('nettracker_dibujo')); await nav(page, 'Dibujar');
    const choques = detalle => page.evaluate(async detalle => {
      const { state } = await import('/js/state.js'); const { svgLamina } = await import('/js/domain/dibujo.js'); const l = Object.fromEntries(['verCalibre', 'verAltura', 'verEstructuras', 'verAcometidas'].map(k => [k, detalle])); const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 1600 1000'); s.style.cssText = 'position:fixed;inset:0;width:1600px;height:1000px'; s.innerHTML = svgLamina({ ...state.dibujo, sel: null, lamina: { activa: false, ...l } }).capa; document.body.appendChild(s);
      const cajas = [...s.querySelectorAll('[data-chip] rect'), ...state.dibujo.elementos.filter(e => e.tipo === 'etiqueta').map(e => s.querySelector(`[data-id="${e.id}"] rect`))].map(e => e.getBBox()); let mal = 0; cajas.forEach((a, i) => { cajas.slice(i + 1).forEach(b => { if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) mal++; }); if (a.x < 0 || a.y < 0 || a.x + a.width > 1600 || a.y + a.height > 1000) mal++; }); s.remove(); return mal;
    }, detalle);
    const hoja = await page.evaluate(async () => {
      const { cargarEnDibujo } = await import('/js/actions/dibujo.js'); const { render } = await import('/js/views/render.js'); const E = []; const P = [[700, 200], [760, 260], [800, 340], [830, 420], [880, 470], [820, 540], [760, 600], [700, 640], [640, 600], [600, 540], [560, 470], [620, 400], [690, 350]];
      P.forEach(([x, y], i) => { E.push({ id: 's' + i, tipo: 'simbolo', simbolo: i ? 'poste' : 'trafo', color: '#111', grosor: 3, escala: 0.6, rot: 0, x: x - 18, y: y - 18, altura: 35, estructuras: ['TS2'], ...(i ? {} : { trafos: ['50'], tap: '3', referencia: 'DS900001' }) }, { id: 'e' + i, tipo: 'etiqueta', estilo: 'existente', texto: 'P' + (i + 1), tam: 22, tx: x, ty: y, x: 720, y: 420 }); if (i) E.push({ id: 't' + i, tipo: 'polilinea', tramo: 'bt', color: '#000', grosor: 6, puntos: [P[i - 1], [x, y]], conductor: { calibre: '#4', tipo: 'ACSR' }, acometidas: { 1: { a: 2, b: 1, d: 1 } } }); });
      E.push({ id: 'u', tipo: 'simbolo', simbolo: 'usuario', color: '#dc2626', grosor: 3, escala: 0.8, rot: 0, x: 620, y: 660, medidor: 'M-1' }, { id: 'ac', tipo: 'polilinea', tramo: 'acometida', color: '#000', grosor: 6, puntos: [P[7], [644, 684]] }); E.find(e => e.id === 's4').obras = [{ id: 'o', k: 'neutro' }, { id: 'p', k: 'tierra' }];
      cargarEnDibujo({ elementos: E, escala: 0.4, lamina: {} }); render(); const { hojaMemo } = await import('/js/domain/plano-memo.js'); return hojaMemo((await import('/js/state.js')).state.dibujo).encimados;
    }); expect(hoja).toBe(0); expect(await choques(false)).toBe(0); expect(await choques(true)).toBeLessThanOrEqual(1);
    // Lo que se arrastra se queda donde se suelta y los demás se acomodan alrededor
    const et = id => page.evaluate(async id => (await import('/js/state.js')).state.dibujo.elementos.find(e => e.id === id), id); const ver = id => page.evaluate(id => document.querySelector(`#dib-capa [data-id="${id}"] rect`).getBoundingClientRect().toJSON(), id);
    const a = await ver('e3'); const b = await ver('e5'); await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2 + 2, b.y + b.height / 2, { steps: 4 }); await page.mouse.up();
    const c = await ver('e3'); expect(Math.abs(c.x + c.width / 2 - (b.x + b.width / 2 + 2))).toBeLessThan(3); expect((await et('e3')).fija).toBe(true); expect(await choques(false)).toBe(0);
    await page.getByRole('button', { name: 'Ordenar rótulos' }).click(); expect((await et('e3')).fija).toBeUndefined(); expect(await choques(false)).toBe(0); await page.keyboard.press('Control+z'); expect((await et('e3')).fija).toBe(true);
  });

  test('imán: el poste cae sobre la línea, se pega a los vértices y arrastra lo que tiene pegado', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page);
    await cerrarAlerta(page);
    await page.evaluate(() => localStorage.removeItem('nettracker_dibujo'));
    await nav(page, 'Dibujar');
    await subirImagen(page, 1600, 900);
    const estado = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.map(e => ({ tipo: e.tipo, puntos: e.puntos?.map(p => p.map(Math.round)), c: e.tipo === 'simbolo' ? [Math.round(e.x + 30 * e.escala), Math.round(e.y + 30 * e.escala)] : null, t: e.tipo === 'etiqueta' ? [Math.round(e.tx), Math.round(e.ty)] : null })));
    // Tramo de dos vértices
    await page.getByRole('button', { name: 'Tramo de red' }).click();
    await tocar(page, 200, 500); await tocar(page, 1000, 500);
    await page.getByRole('button', { name: 'Terminar tramo' }).click();
    // Poste tocado 15 px por encima de la línea: cae sobre ella (imán a la línea)
    await page.getByRole('button', { name: 'Poste existente' }).click();
    await tocar(page, 600, 485);
    // Poste tocado cerca del extremo: cae en el vértice (el punto manda sobre la línea)
    await tocar(page, 1008, 492);
    let e = await estado();
    expect(e.filter(x => x.tipo === 'simbolo').map(x => x.c)).toEqual([[600, 500], [1000, 500]]);
    // Etiqueta al poste del extremo: su punta se pega al centro
    await page.getByRole('button', { name: 'Etiqueta de punto (E)' }).click();
    await tocar(page, 1006, 494);
    // Mover el poste del extremo arrastra el vértice del tramo y la punta de la etiqueta
    await page.getByRole('button', { name: 'Seleccionar y mover (V)' }).click();
    await arrastrar(page, [1000, 500], [1100, 300]);
    e = await estado();
    expect(e.find(x => x.tipo === 'polilinea').puntos).toEqual([[200, 500], [1100, 300]]);
    expect(e.filter(x => x.tipo === 'simbolo')[1].c).toEqual([1100, 300]);
    expect(e.find(x => x.tipo === 'etiqueta').t).toEqual([1100, 300]);
    expect(errores).toEqual([]);
  });
});

test.describe('Levantamiento en campo', () => {
  test('distancia entre coordenadas y lámina para Dibujar', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/levantamiento.js');
      const lev = { nombre: 'X', puntos: { a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'poste', orden: 1 }, b: { lat: 13.50027, lng: -88.87, nombre: 'P2', tipo: 'poste', orden: 2 }, c: { lat: 13.50027, lng: -88.8697, nombre: 'P3', tipo: 'trafo', nota: 'CT nuevo', orden: 3 } },
        vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', orden: 1 }, v2: { a: 'b', b: 'c', tramo: 'bt_nueva', metros: 35, orden: 2 } } };
      const d = m.aDibujo(lev);
      const { tablaDistancias } = await import('/js/domain/plano.js');
      return { d1: m.metrosDeVano(lev, lev.vanos.v1), d2: m.metrosDeVano(lev, lev.vanos.v2), sig: m.siguienteNombre(lev), tipos: d.elementos.map(e => e.tipo), escala: d.escala,
        tabla: tablaDistancias(d.elementos, d.escala, 14).map(f => [f.desde, f.hasta, Math.round(f.metros * 10) / 10]), kml: m.kmlLevantamiento(lev) };
    });
    expect(r.d1.origen).toBe('gps'); expect(r.d1.metros).toBeCloseTo(30.0, 0);
    expect(r.d2).toEqual({ metros: 35, origen: 'medido' });
    expect(r.sig).toBe('P4');
    expect(r.tipos.filter(t => t === 'polilinea').length).toBe(2);
    expect(r.tipos.filter(t => t === 'simbolo').length).toBe(3);
    expect(r.tipos.filter(t => t === 'etiqueta').length).toBe(3);
    // La escala de la lámina sale exacta de las coordenadas: el vano por GPS mide lo mismo en Dibujar
    expect(r.tabla[0][0]).toBe('P1'); expect(r.tabla[0][2]).toBeCloseTo(30.0, 0);
    expect(r.tabla[1]).toEqual(['P2', 'P3', 35]);
    expect(r.kml).toContain('<coordinates>-88.87,13.5,0</coordinates>');
    expect(r.kml).toContain('<LineString>');
  });

  test('en campo: marca postes con el GPS, mide los vanos, corrige, exporta y pasa a Dibujar', async ({ page, context }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 13.5, longitude: -88.87, accuracy: 5 });
    await page.setViewportSize({ width: 412, height: 1100 });
    app = await abrirApp(page, { leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('#lev-nombre').fill('Calle de prueba');
    await page.locator('#lev-referencia').fill('WO-PRUEBA');
    await page.getByRole('button', { name: 'Empezar levantamiento' }).click();
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±5 m');
    await expect(page.locator('#lev-mapa.leaflet-container')).toHaveCount(1);
    // P1 aquí; caminar 30 m al norte y P2
    await page.getByRole('button', { name: 'Poste aquí' }).click();
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P1' })).toHaveCount(1);
    await context.setGeolocation({ latitude: 13.50027, longitude: -88.87, accuracy: 4 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    await page.getByRole('button', { name: 'Poste aquí' }).click();
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P2' })).toHaveCount(1);
    await expect(page.locator('.lev-dist:not(.medido)', { hasText: '30.0 m' })).toHaveCount(1);
    const esc = await app.escrituras();
    const vano = esc.find(([op, ruta]) => op === 'push' && /^levantamientos\/[^/]+\/vanos$/.test(ruta))[2];
    expect(vano.tramo).toBe('bt');
    // Medido a mano: manda sobre el GPS
    await pestana(page, 'Vanos');
    await abrirVano(page, 'P1 – P2'); const inp = page.locator('.lev-vano input[aria-label="Metros medidos"]');
    await inp.fill('32'); await inp.press('Tab');
    // Conductor del vano: calibre y tipo
    await page.locator('.lev-vano .dib-op', { hasText: /^#2$/ }).click();
    await page.locator('.lev-vano .dib-op', { hasText: /^ACSR$/ }).click();
    await expect(page.locator('.lev-dist.medido', { hasText: '32.0 m' })).toHaveCount(1);
    await expect(page.locator('.lev-vano .lev-medido')).toHaveText('32.0'); await expect(page.locator('.lev-vano > .lev-tr')).toContainText('#2 ACSR');
    // Con precisión baja pide confirmar; transformador como tipo de punto
    await pestana(page, 'Marcar');
    await page.getByRole('button', { name: 'Tipo de punto' }).click();
    await page.locator('.lev-elegir-op', { hasText: 'Transformador existente' }).click();
    await context.setGeolocation({ latitude: 13.50027, longitude: -88.86975, accuracy: 30 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±30 m');
    page.once('dialog', dl => dl.accept());
    await page.getByRole('button', { name: 'Poste aquí' }).click();
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P3' })).toHaveCount(1);
    // Seleccionar P1, nota y ramal desde ahí tocando el mapa
    await page.locator('.leaflet-marker-icon', { hasText: 'P1' }).click();
    await expect(page.locator('.lev-panel')).toContainText('GPS ±5 m');
    await page.getByRole('button', { name: 'Nota del punto' }).click();
    await page.locator('#lev-p-nota').fill('Poste de madera deteriorado'); await page.locator('#lev-p-nota').press('Enter');
    // Altura y estructuras del poste: de la lista y una escrita
    await page.getByRole('button', { name: 'Altura del poste' }).click();
    await page.locator('.lev-elegir .dib-op', { hasText: /^35'$/ }).click(); // se cierra sola
    await expect(page.locator('.lev-elegir')).toHaveCount(0);
    // Llega red BT: se abre Secundaria; con el buscador se encuentra una primaria
    await page.getByRole('button', { name: 'Estructuras del poste' }).click();
    await expect(page.locator('.lev-elegir .dib-estr-grupos .active')).toHaveText('Secundaria');
    await page.locator('#lev-poste-buscar').fill('23ts3');
    await expect(page.locator('#lev-poste-lista .dib-estr-op:visible')).toHaveCount(1);
    await page.locator('#lev-poste-lista .dib-estr-op:visible').click();
    await page.locator('#lev-poste-estr-otra').fill('ts3'); await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(page.locator('.lev-elegir .dib-estr')).toHaveText(['23TS3✕', 'TS3✕']);
    await page.getByRole('button', { name: 'Listo' }).click();
    await expect(page.locator('.lev-panel .tg')).toContainText("35' · 23TS3 / TS3");
    await page.getByRole('button', { name: 'Seguir desde aquí' }).click();
    await page.getByRole('button', { name: 'Tocando el mapa' }).click();
    await page.evaluate(() => document.getElementById('lev-mapa').scrollIntoView({ block: 'center' }));
    const caja = await page.locator('#lev-mapa').boundingBox();
    await page.mouse.click(caja.x + caja.width * 0.2, caja.y + caja.height * 0.8);
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P4' })).toHaveCount(1);
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano')).toHaveCount(3);
    await expect(page.locator('.lev-vano', { hasText: 'P1 – P4' })).toHaveCount(1);
    // KML
    await pestana(page, 'Más');
    const kml = page.waitForEvent('download');
    await page.getByRole('button', { name: 'KML para Google Earth' }).click();
    const k = require('fs').readFileSync(await (await kml).path(), 'utf8');
    expect((k.match(/<Point>/g) || []).length).toBe(4);
    expect(k).toContain('Poste de madera deteriorado');
    expect(k).toContain("35' · 23TS3 / TS3");
    expect(k).toContain('#2 ACSR');
    // Pasar a Dibujar: lámina con escala exacta, tramos y etiquetas
    await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Pasar a Dibujar' }).click();
    await expect(page.locator('.dib-movil #dib-svg')).toHaveCount(1); await page.setViewportSize({ width: 1280, height: 1100 }); await expect(page.locator('.dib-movil')).toHaveCount(0); // en la compu, con todo a la vista
    await page.locator('#dib-ver-cajetin').check();
    await expect(page.locator('#dib-cajetin text', { hasText: /^P1 – P2$/ })).toHaveCount(1);
    await expect(page.locator('#dib-cajetin text', { hasText: /^32\.0$/ })).toHaveCount(1);
    await expect(page.locator('#dib-cajetin text', { hasText: 'LEVANTAMIENTO DE RED' })).toHaveCount(1);
    // Llega con las medidas ancladas (las distancias son las de campo)
    await expect(page.getByRole('button', { name: 'Medidas ancladas' })).toHaveCount(1);
    expect(await page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.filter(e => e.tipo === 'polilinea').every(e => e.metrosAncla || Object.keys(e.metros || {}).length))).toBe(true);
    // Etiqueta en dos líneas: nombre y nota
    await expect(page.locator('#dib-capa text', { hasText: /^P1$/ })).toHaveCount(1);
    await expect(page.locator('#dib-capa text', { hasText: /^Poste de madera deteriorado$/ })).toHaveCount(1);
    // Pasan a la lámina: altura y estructuras junto al poste y el conductor junto a los metros del vano
    for (const k of ['verAltura', 'verEstructuras', 'verCalibre']) await page.locator(`#dib-lam-${k}`).check();
    await expect(page.locator('#dib-capa text', { hasText: "35' · 23TS3 / TS3" })).toHaveCount(1);
    await expect(page.locator('#dib-capa [data-chip] text', { hasText: /^#2 ACSR$/ })).toHaveCount(3); // debajo de los metros; los vanos siguientes heredan el conductor
    // Se pueden ocultar desde la lámina
    await page.locator('#dib-lam-verEstructuras').uncheck();
    await expect(page.locator('#dib-capa text', { hasText: /^35'$/ })).toHaveCount(1);
    await page.locator('#dib-lam-verCalibre').uncheck();
    await expect(page.locator('#dib-capa text', { hasText: /^32\.0 m$/ })).toHaveCount(1);
    expect(errores).toEqual([]);
  });
  test('transformador sobre el poste con sus kVA y distancias que no se enciman en vanos cortos', async ({ page, context }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    app = await abrirApp(page, { leaflet: true });
    // Dominio: texto, símbolo, lámina y KML
    const dom = await page.evaluate(async () => {
      const m = await import('/js/domain/levantamiento.js');
      const lev = { nombre: 'X', puntos: { a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'poste', trafos: ['25'], orden: 1 }, b: { lat: 13.5003, lng: -88.87, nombre: 'P2', tipo: 'poste', trafos: ['50', '50', '50'], orden: 2 } },
        vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', orden: 1 } } };
      const d = m.aDibujo(lev);
      return { textos: [m.textoTrafos(['25']), m.textoTrafos(['50', '50', '50']), m.textoTrafos(['25', '50']), m.textoTrafos([])],
        simbolos: [m.simboloPunto({ tipo: 'poste', trafos: ['25'] }), m.simboloPunto({ tipo: 'poste', trafos: ['25', '25'] }), m.simboloPunto({ tipo: 'poste_nuevo', trafos: ['25'] }), m.simboloPunto({ tipo: 'poste' }), m.simboloPunto({ tipo: 'usuario', trafos: ['25'] })],
        lamina: d.elementos.filter(e => e.tipo === 'simbolo').map(e => e.simbolo), etiquetas: d.elementos.filter(e => e.tipo === 'etiqueta').map(e => e.texto), kml: m.kmlLevantamiento(lev) };
    });
    expect(dom.textos).toEqual(['Trafo 25 kVA', 'Banco 3 × 50 kVA', 'Banco 25 + 50 kVA', '']);
    expect(dom.simbolos).toEqual(['trafo', 'banco', 'trafo_nuevo', 'poste', 'usuario']);
    expect(dom.lamina).toEqual(['trafo', 'banco']);
    expect(dom.etiquetas).toEqual(['P1', 'P2']); // los kVA los pone Dibujar debajo del nombre (con la referencia)
    expect(dom.kml).toContain('Trafo 25 kVA');

    // En campo: varios vanos cortos de 6 m; las distancias que se enciman no se muestran
    await context.grantPermissions(['geolocation']);
    const datos = JSON.parse(JSON.stringify(fixture));
    const puntos = {}; const vanos = {};
    for (let i = 0; i < 6; i++) puntos['p' + i] = { lat: 13.5 + i * 0.000108, lng: -88.87, nombre: `P${i + 1}`, tipo: 'poste', orden: i + 1 };
    for (let i = 0; i < 5; i++) vanos['v' + i] = { a: 'p' + i, b: 'p' + (i + 1), tramo: 'bt', orden: i + 1 };
    puntos.p6 = { lat: 13.5, lng: -88.868, nombre: 'P7', tipo: 'poste', orden: 7 }; vanos.v5 = { a: 'p0', b: 'p6', tramo: 'bt', orden: 6 }; // uno largo (216 m): su distancia cabe con holgura lejos de los nombres
    datos.levantamientos = { L1: { nombre: 'Cortos', puntos, vanos, creado: { fecha: '2026-10-01', por: 'David García' } } };
    await page.setViewportSize({ width: 412, height: 1100 });
    app = await abrirApp(page, { datos, leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('.lev-card', { hasText: 'Cortos' }).click();
    await expect(page.locator('#lev-mapa.leaflet-container')).toHaveCount(1);
    await page.evaluate(async () => { const { mapaLev } = await import('/js/actions/levantamiento.js'); mapaLev().setView([13.50013, -88.869], 17, { animate: false }); });
    await expect(page.locator('.lev-dist')).toHaveText(['216.2 m']); // de lejos solo se ve la del vano largo
    await page.evaluate(async () => { const { mapaLev } = await import('/js/actions/levantamiento.js'); mapaLev().setView([13.50027, -88.87], 21, { animate: false }); });
    await expect.poll(() => page.locator('.lev-dist').count()).toBeGreaterThan(3); // al acercar aparecen las de los vanos cortos
    // Botón para ocultarlas todas
    await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Ocultar distancias' }).click();
    await expect(page.locator('.lev-dist')).toHaveCount(0);
    await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Mostrar distancias' }).click();
    await expect.poll(() => page.locator('.lev-dist').count()).toBeGreaterThan(3);

    // Transformador sobre un poste: se elige en el punto con sus kVA
    await page.locator('.leaflet-marker-icon', { hasText: 'P3' }).click();
    await page.getByRole('button', { name: 'Transformador sobre el poste' }).click();
    await page.locator('.lev-kva .b', { hasText: /^37\.5$/ }).click();
    await expect(page.locator('.lev-elegir')).toContainText('Trafo 37.5 kVA');
    await page.locator('#lev-trafo-otro').fill('37,5'); await page.locator('#lev-trafo-otro').press('Enter');
    await expect(page.locator('.lev-elegir')).toContainText('Banco 2 × 37.5 kVA');
    await page.getByRole('button', { name: 'Quitar 37.5 kVA' }).first().click();
    await expect(page.locator('.lev-elegir')).toContainText('Trafo 37.5 kVA');
    expect(await app.escrituras()).toContainEqual(['update', 'levantamientos/L1/puntos/p2', { trafos: ['37.5'] }]);
    await page.getByRole('button', { name: 'Listo' }).click();
    await expect(page.locator('.lev-op', { hasText: 'Transformador' })).toContainText('Trafo 37.5 kVA');
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P3' })).toContainText('37.5 kVA');
    expect(errores).toEqual([]);
  });

  test('inspección de red BT: conductor y estado del vano, poste, transformador y hallazgos por tramo seguido', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    const datos = JSON.parse(JSON.stringify(fixture));
    const puntos = {}; const vanos = {};
    for (let i = 0; i < 4; i++) puntos['p' + i] = { lat: 13.5 + i * 0.0004, lng: -88.87, nombre: `P${i + 1}`, tipo: 'poste', orden: i + 1, altura: 26 };
    puntos.p0.trafos = ['25']; puntos.p0.referencia = 'DS100001';
    for (let i = 0; i < 3; i++) vanos['v' + i] = { a: 'p' + i, b: 'p' + (i + 1), tramo: 'bt', orden: i + 1, metros: [40, 45.5, 30][i], acom: { a: 2, b: 1, d: i } };
    datos.levantamientos = { L1: { nombre: 'Inspección', puntos, vanos, creado: { fecha: '2026-10-01', por: 'David García' } } };
    await page.setViewportSize({ width: 412, height: 1100 });
    app = await abrirApp(page, { datos, leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('.lev-card', { hasText: 'Inspección' }).click();
    await pestana(page, 'Hallazgos');
    await expect(page.locator('.lev-hallazgos')).toContainText('Todavía no hay hallazgos');
    // Vanos P1–P2 y P2–P3: mismo conductor y alto deterioro → un solo tramo; P3–P4 con poda
    await pestana(page, 'Vanos');
    const vano = n => page.locator('.lev-vano').nth(n);
    for (const n of [0, 1]) {
      await abrirVano(page, `P${n + 1} – P${n + 2}`); await vano(n).locator('.lev-insp > summary').click();
      const insp = vano(n).locator('.lev-insp');
      await insp.locator('.lev-insp-g', { hasText: 'Disposición' }).getByRole('button', { name: 'Abierta (separados)' }).click();
      await vano(n).locator('.lev-vano-cond').getByRole('button', { name: '#4', exact: true }).click();
      await insp.locator('.lev-insp-g', { hasText: 'Fases · material' }).getByRole('button', { name: 'WP' }).click();
      await insp.locator('.lev-insp-g', { hasText: 'Neutro · calibre' }).getByRole('button', { name: '#6' }).click();
      await insp.locator('.lev-insp-g', { hasText: 'Neutro · material' }).getByRole('button', { name: 'Copperweld' }).click();
      await expect(insp.locator('.lev-insp-g', { hasText: 'Neutro · material' }).getByRole('button', { name: 'Copperweld' })).toHaveAttribute('aria-pressed', 'true');
      await insp.locator('.lev-insp-sistema').fill('WP 1/0'); await insp.locator('.lev-insp-sistema').press('Tab');
      await insp.getByRole('button', { name: 'Alto deterioro' }).click();
      await insp.getByRole('button', { name: 'Tramos desnudos' }).click();
      await insp.getByRole('button', { name: 'Empalmes' }).click();
      await expect(insp.getByRole('button', { name: 'Empalmes' })).toHaveAttribute('aria-pressed', 'true');
    }
    // El plegable sigue abierto después de cada toque y resume la inspección
    await abrirVano(page, 'P1 – P2'); await expect(vano(0).locator('.lev-insp')).toHaveAttribute('open', '');
    await expect(vano(0).locator('.lev-insp > summary')).toContainText('Alto deterioro · WP #4 y neutro Copperweld #6 · Tramos desnudos, Empalmes');
    // Tocar la opción elegida la quita
    await vano(0).getByRole('button', { name: 'Tramos desnudos' }).click();
    await expect(vano(0).getByRole('button', { name: 'Tramos desnudos' })).toHaveAttribute('aria-pressed', 'false');
    await vano(0).getByRole('button', { name: 'Tramos desnudos' }).click();
    await abrirVano(page, 'P3 – P4'); await vano(2).locator('.lev-insp > summary').click();
    await vano(2).getByRole('button', { name: 'Vegetación (poda)' }).click();
    const L = () => page.evaluate(async () => (await import('/js/state.js')).state.levantamientos.L1);
    await expect.poll(async () => (await L()).vanos.v1).toMatchObject({ calibre: '#4', insp: { disp: 'abierta', fasesMat: 'WP', neutroCal: '#6', neutroMat: 'Copperweld', sistema: 'WP 1/0', estado: 'alto', marcas: { desnudos: true, empalmes: true } } });
    // Poste P2 fisurado ("Bueno" se quita al marcar un daño) y transformador en P1
    await page.locator('.leaflet-marker-icon', { hasText: 'P2' }).click();
    await expect(page.locator('.lev-hoja-cab')).toContainText('P2');
    await page.locator('.lev-insp', { hasText: 'Inspección del poste' }).locator('summary').click();
    const poste = page.locator('.lev-insp', { hasText: 'Inspección del poste' });
    await poste.getByRole('button', { name: 'Concreto' }).click();
    await poste.getByRole('button', { name: 'Bueno' }).click();
    await poste.getByRole('button', { name: 'Fisurado' }).click();
    await expect(poste.getByRole('button', { name: 'Bueno' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.lev-insp', { hasText: 'Inspección del transformador' })).toHaveCount(0); // P2 no tiene trafo
    await page.locator('.leaflet-marker-icon', { hasText: 'P1' }).click();
    const trafo = page.locator('.lev-insp', { hasText: 'Inspección del transformador' });
    await trafo.locator('summary').click();
    await trafo.getByRole('button', { name: 'Tapón (no visible)' }).click();
    await trafo.locator('.lev-insp-g', { hasText: 'Conectores' }).getByRole('button', { name: 'Recalentados' }).click();
    await trafo.locator('.lev-insp-g', { hasText: 'Puesta a tierra' }).getByRole('button', { name: 'No tiene' }).click();
    await trafo.getByRole('button', { name: 'Bajada con forro dañado' }).click();
    await expect.poll(async () => (await L()).puntos.p0.inspTrafo).toEqual({ tap: 'tapon', conectores: 'recalentados', tierra: 'no', marcas: { bajadaForro: true } });
    // Hallazgos
    await pestana(page, 'Hallazgos');
    const h = page.locator('.lev-hallazgos');
    await expect(h.locator('.lev-h')).toHaveText([
      'P1 – P3: alto deterioro (85.5 m)WP #4 y neutro Copperweld #6, red abierta; tramos desnudos y empalmes. El sistema dice WP 1/0.',
      'P3 – P4: vegetaciónPoda en 30.0 m',
      "P2: poste 26' fisuradoConcreto",
      'DS100001: sin puesta a tierraConectores recalentados; bajada con forro dañado',
      'DS100001: TAP con tapónValidar la posición en el estudio',
    ]);
    await expect(h.locator('.lev-h-acom')).toContainText('9 / 3');
    await page.evaluate(() => { window.__copiado = null; navigator.clipboard.writeText = t => { window.__copiado = t; return Promise.resolve(); }; });
    await h.getByRole('button', { name: 'Copiar para el memo' }).click();
    await expect.poll(() => page.evaluate(() => window.__copiado)).toBe([
      'Red BT:', '- P1 – P3: alto deterioro (85.5 m). WP #4 y neutro Copperweld #6, red abierta; tramos desnudos y empalmes. El sistema dice WP 1/0.', '- P3 – P4: vegetación. Poda en 30.0 m.',
      'Postes:', "- P2: poste 26' fisurado. Concreto.",
      'Transformador:', '- DS100001: sin puesta a tierra. Conectores recalentados; bajada con forro dañado.', '- DS100001: TAP con tapón. Validar la posición en el estudio.',
      'Acometidas: 9 de 120 V y 3 de 240 V.',
    ].join('\n'));
  });

  test('imán en campo: junto a un poste ya marcado pregunta si es el mismo, y tocar cerca de un punto lo une', async ({ page, context }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 13.5, longitude: -88.87, accuracy: 4 });
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page, { leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('#lev-nombre').fill('Imán');
    await page.getByRole('button', { name: 'Empezar levantamiento' }).click();
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    const poste = page.getByRole('button', { name: 'Poste aquí' });
    await poste.click();
    await context.setGeolocation({ latitude: 13.50027, longitude: -88.87, accuracy: 4 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    await poste.click(); // P2
    await expect(page.locator('.leaflet-marker-icon', { hasText: 'P2' })).toHaveCount(1);
    // De vuelta junto a P1 (a 2 m): es el mismo poste → no se crea otro; el siguiente sale desde P1
    await context.setGeolocation({ latitude: 13.500018, longitude: -88.87, accuracy: 3 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±3 m');
    await page.evaluate(() => { window.__preguntas = []; window.confirm = m => { window.__preguntas.push(m); return true; }; });
    await poste.click();
    expect((await page.evaluate(() => window.__preguntas)).join(' ')).toContain('Estás a 2.0 m de P1. ¿Es el mismo poste?');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(2); // no se creó otro poste
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano')).toHaveCount(1); // P1 – P2 ya existía: no se duplica el vano
    await pestana(page, 'Marcar');
    await expect(page.locator('.lev-accion')).toContainText('Se une a P1.');
    await context.setGeolocation({ latitude: 13.5, longitude: -88.86973, accuracy: 5 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±5 m');
    await poste.click(); // P3 unido a P1
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano', { hasText: 'P1 – P3' })).toHaveCount(1);
    // Tocando el mapa cerca (no encima) de P2 con "unir al anterior": cierra la red P3 – P2 sin crear un punto
    await pestana(page, 'Marcar');
    await page.getByRole('button', { name: 'Tocando el mapa' }).click();
    const p2 = await page.locator('.leaflet-marker-icon', { hasText: 'P2' }).boundingBox();
    await page.mouse.click(p2.x + p2.width / 2 + 26, p2.y + p2.height / 2 + 10);
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano', { hasText: 'P3 – P2' })).toHaveCount(1);
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(3);
    expect(errores).toEqual([]);
  });

  test('acometidas por vano: se cuentan antes de marcar el siguiente poste, se corrigen en un vano y pasan a la lámina y al KML', async ({ page, context }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 13.5, longitude: -88.87, accuracy: 4 });
    await page.setViewportSize({ width: 1280, height: 1100 });
    await page.setViewportSize({ width: 412, height: 1000 }); // en el celular: datos con ventanas de un toque
    app = await abrirApp(page, { leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('#lev-nombre').fill('Acometidas');
    await page.getByRole('button', { name: 'Empezar levantamiento' }).click();
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    const poste = page.getByRole('button', { name: 'Poste aquí' });
    await poste.click();
    // Caminando hacia el siguiente poste: 2 de 120 en A y una de 240
    await expect(page.locator('#lev-acom-vano')).toContainText('Próximo vano desde P1');
    await page.getByRole('button', { name: 'Sumar acometida 120 A' }).click();
    await page.getByRole('button', { name: 'Sumar acometida 120 A' }).click();
    await page.getByRole('button', { name: 'Sumar acometida 240' }).click();
    await expect(page.locator('#lev-acom-a')).toHaveText('2');
    // En un teléfono chico, lo de cada poste cabe sin deslizar y el mapa sigue a la vista
    await page.setViewportSize({ width: 360, height: 640 });
    expect(await page.locator('.lev-hoja-cuerpo').evaluate(e => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0); expect((await page.locator('#lev-mapa').boundingBox()).height).toBeGreaterThan(220); await expect(poste).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Sumar acometida 120 B' }).click(); await expect(page.locator('#lev-acom-b')).toHaveText('1');
    await page.getByRole('button', { name: 'Restar acometida 120 B' }).click();
    await expect(page.locator('#lev-acom-b')).toHaveText('0');
    await page.setViewportSize({ width: 412, height: 1000 });
    await expect(page.locator('#lev-acom-d')).toHaveText('1');
    await context.setGeolocation({ latitude: 13.50027, longitude: -88.87, accuracy: 4 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    await poste.click();
    // Pasaron al vano P1 – P2; el contador vuelve a cero para el próximo vano
    await pestana(page, 'Vanos');
    await abrirVano(page, 'P1 – P2'); await expect(page.locator('.lev-vano', { hasText: 'P1 – P2' })).toContainText('Acom. A:2 240:1');
    await pestana(page, 'Marcar');
    await expect(page.locator('#lev-acom-a')).toHaveText('0');
    // Corregir en el vano P1 – P2: una de 120 en B
    await page.getByRole('button', { name: 'Vano donde se cuentan' }).click();
    await page.locator('.lev-elegir-op', { hasText: 'P1 – P2' }).click();
    await page.getByRole('button', { name: 'Sumar acometida 120 B' }).click();
    await expect(page.locator('.lev-acom-total')).toContainText('fase A 3 · fase B 2');
    await expect(page.locator('.lev-acom-total')).toContainText('Diferencia 1 (más en A)');
    // Restar no baja de cero
    await page.getByRole('button', { name: 'Restar acometida 120 B' }).click();
    await expect(page.getByRole('button', { name: 'Restar acometida 120 B' })).toBeDisabled();
    await expect(page.locator('#lev-acom-b')).toHaveText('0');
    await page.getByRole('button', { name: 'Sumar acometida 120 B' }).click();
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano', { hasText: 'P1 – P2' })).toContainText('Acom. A:2 B:1 240:1');
    // KML y lámina
    await pestana(page, 'Más');
    const kml = page.waitForEvent('download');
    await page.getByRole('button', { name: 'KML para Google Earth' }).click();
    expect(require('fs').readFileSync(await (await kml).path(), 'utf8')).toContain('Acom. A:2 B:1 240:1');
    await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Pasar a Dibujar' }).click(); await page.setViewportSize({ width: 1280, height: 1000 });
    await expect(page.locator('#dib-capa')).not.toContainText('Acom.'); await page.locator('#dib-lam-verAcometidas').check(); await expect(page.locator('#dib-capa text', { hasText: 'Acom. A:2 B:1 240:1' })).toHaveCount(1);
    const caj = page.locator('#dib-cajetin');
    await page.locator('#dib-ver-cajetin').check();
    await expect(caj.locator('text', { hasText: /^Cant\.$/ })).toHaveCount(1); // tabla de acometidas
    await expect(caj.locator('text', { hasText: '1 (más en A)' })).toHaveCount(1);
    expect(errores).toEqual([]);
  });

  // Seis puntos con todos sus datos, para revisar cómo se acomodan
  const conRed = () => { const d = JSON.parse(JSON.stringify(fixture)); const puntos = {}; const vanos = {}; const xy = [[0, 0], [38, 4], [79, 2], [118, 9], [80, 44], [84, 86]]; const de = [null, 0, 1, 2, 2, 4];
    xy.forEach(([x, y], i) => { puntos['p' + (i + 1)] = { lat: 13.6 + y / 111320, lng: -89.2 + x / 108100, tipo: 'poste', nombre: `P${i + 1}`, orden: i + 1, altura: 35, estructuras: ['23TS3'], ...(i === 2 ? { trafos: ['25'], referencia: 'DS900001' } : {}) }; if (i) vanos['v' + i] = { a: `p${de[i] + 1}`, b: `p${i + 1}`, tramo: 'bt', orden: i, ...(i < 5 ? { calibre: '#2', conductor: 'Triplex' } : {}), acom: { a: 2, b: 1, d: 1 } }; });
    d.levantamientos = { L1: { nombre: 'Barrio de prueba', creado: { fecha: '2026-09-20', por: 'David García' }, puntos, vanos } }; return d; };

  test('celular: Lista con tramos y puntos (lo que falta en ámbar), sin unir y Atrás cierra la hoja', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: conRed(), leaflet: true }); await cerrarAlerta(page); await nav(page, 'Levantamiento'); await page.locator('.lev-card').click();
    await page.locator('.lev-ver-lista').click(); await expect(page.locator('.lev-tabla .lev-vano')).toHaveCount(5); await expect(page.locator('.lev-tabla .lev-falta')).toHaveCount(1); await expect(page.locator('.lev-vano', { hasText: 'P5 – P6' }).locator('.lev-falta')).toHaveText('Falta');
    await page.locator('.lev-tab', { hasText: 'Puntos' }).click(); await page.locator('.lev-tr', { hasText: 'DS900001' }).click(); await expect(page.locator('.lev-hoja-cab')).toContainText('P3'); await expect(page.locator('.lev-panel')).toContainText('Trafo 25 kVA');
    await page.getByRole('button', { name: 'Seguir desde aquí' }).click(); await expect(page.locator('.lev-accion')).toHaveText('Se une a P3.');
    await page.getByRole('button', { name: 'Tipo de vano' }).click(); await page.locator('.lev-elegir-op', { hasText: 'Sin unir' }).click(); await expect(page.locator('.lev-accion')).toHaveText('No se une al anterior.');
    await page.getByRole('button', { name: 'Tipo de vano' }).click(); await page.locator('.lev-elegir-op', { hasText: 'Red MT' }).first().click(); await expect(page.locator('.lev-accion')).toHaveText('Se une a P3.');
    await page.locator('.lev-ver-lista').click(); await page.evaluate(() => history.back()); await expect(page.locator('.lev-tabla')).toHaveCount(0); await expect(page.locator('.lev-movil')).toHaveCount(1);
  });

  test('celular: Dibujar a pantalla completa, herramientas con nombre, Más, tira de lo que se hace y volver al levantamiento', async ({ page }) => {
    const d = conRed(); await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: d, leaflet: true }); await cerrarAlerta(page); await nav(page, 'Levantamiento'); await page.locator('.lev-card').click();
    await page.evaluate(() => setLev('fondoDibujo', 'ninguno')); await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Pasar a Dibujar' }).click();
    const caja = await page.locator('.dib-movil').boundingBox(); expect([caja.y, caja.height]).toEqual([0, 844]); expect((await page.locator('.dib-lienzo').boundingBox()).height).toBeGreaterThan(560);
    // De lejos, solo el nombre y los metros, legibles; al acercar sale todo
    await expect(page.locator('#dib-capa')).not.toContainText('Tpx'); await expect(page.locator('#dib-capa text', { hasText: /^P3$/ })).toHaveCount(1); expect((await page.locator('#dib-capa text', { hasText: /^P3$/ }).boundingBox()).height).toBeGreaterThan(9);
    await page.evaluate(async () => { const { state } = await import('/js/state.js'); Object.assign(state.dibujo.lamina, { verCalibre: true, verAltura: true, verEstructuras: true, verAcometidas: true }); (await import('/js/views/render.js')).render(); }); await page.evaluate(() => { zoomDib(3); }); await expect(page.locator('#dib-capa')).toContainText('Tpx'); await page.getByRole('button', { name: 'Ver todo el dibujo' }).click(); await expect(page.locator('#dib-capa')).not.toContainText('Tpx');
    // Nada se sale del ancho; Exportar y ⋯ a la vista
    for (const t of ['Exportar', 'Más opciones']) await expect(page.locator(`.dib-arriba summary[title="${t}"]`)).toBeInViewport({ ratio: 1 });
    // Trazar un tramo con el dedo y terminarlo desde la tira
    await page.getByRole('button', { name: 'Tramo', exact: true }).click(); const l = await page.locator('.dib-lienzo').boundingBox(); await page.mouse.click(l.x + 50, l.y + 240); await page.mouse.click(l.x + 170, l.y + 250);
    await page.evaluate(() => { window.confirm = () => false; }); await page.locator('.dib-tira').getByRole('button', { name: 'Terminar tramo' }).click();
    const tramos = () => page.evaluate(async () => (await import('/js/state.js')).state.dibujo.elementos.filter(e => e.tipo === 'polilinea').length); expect(await tramos()).toBe(6);
    expect((await page.locator('.dib-lienzo').boundingBox()).height).toBe(l.height); // el dibujo no se mueve debajo del dedo
    await page.getByRole('button', { name: 'Deshacer' }).click(); expect(await tramos()).toBe(5);
    // Más: todas, con su nombre; la elegida se ve en la barra
    await page.getByRole('button', { name: 'Más herramientas' }).click(); await expect(page.locator('.dib-hoja .dib-herr')).toHaveCount(23); await page.locator('.dib-hoja').getByRole('button', { name: /^Texto/ }).click(); await expect(page.locator('.dib-hoja')).toHaveCount(0); await expect(page.getByRole('button', { name: 'Más herramientas' })).toHaveClass('on');
    await page.mouse.click(l.x + 80, l.y + 260); await expect(page.locator('#dib-texto')).toBeVisible(); await page.locator('#dib-texto').fill('Nota'); await page.evaluate(() => history.back()); await expect(page.locator('.dib-panel')).toBeHidden();
    await page.locator('.dib-arriba').getByRole('button', { name: 'Volver' }).click(); await expect(page.locator('.lev-movil')).toContainText('Barrio de prueba');
  });

  test('pasar a Dibujar: las etiquetas no tapan los metros de los vanos ni se enciman', async ({ page }) => {
    app = await abrirApp(page); const r = await page.evaluate(async lev => {
      const { aDibujo } = await import('/js/domain/levantamiento.js'); const { svgLamina } = await import('/js/domain/dibujo.js'); const d = aDibujo(lev); const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 1600 1000'); s.style.cssText = 'position:fixed;inset:0;width:1600px;height:1000px'; s.innerHTML = svgLamina({ ...d, lamina: { activa: false } }).capa; document.body.appendChild(s);
      const cajas = [...s.querySelectorAll('[data-chip] rect'), ...d.elementos.filter(e => e.tipo === 'etiqueta').map(e => s.querySelector(`[data-id="${e.id}"] rect`))].map(e => e.getBBox()); const mal = [];
      cajas.forEach((a, i) => cajas.slice(i + 1).forEach(b => { if (a.x + 1 < b.x + b.width && b.x + 1 < a.x + a.width && a.y + 1 < b.y + b.height && b.y + 1 < a.y + a.height) mal.push([a.x, a.y, b.x, b.y].map(Math.round)); })); s.remove(); return { n: cajas.length, mal };
    }, conRed().levantamientos.L1); expect(r).toEqual({ n: 11, mal: [] });
  });

  test('en la compu: menú de íconos, datos del punto y de los vanos en el panel con listas, y salidas arriba', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.levantamientos = { L1: { nombre: 'Compu', creado: { fecha: '2026-10-01', por: 'David García' }, puntos: {
      a: { lat: 13.5, lng: -88.87, nombre: 'P1', tipo: 'poste', orden: 1 }, b: { lat: 13.5, lng: -88.8696, nombre: 'P2', tipo: 'poste', orden: 2 } },
      vanos: { v1: { a: 'a', b: 'b', tramo: 'bt', orden: 1 } } } };
    await page.setViewportSize({ width: 1440, height: 900 });
    app = await abrirApp(page, { datos, leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('.lev-card', { hasText: 'Compu' }).click();
    expect((await page.locator('nav.bottom-nav').boundingBox()).width).toBeLessThan(90);
    await expect(page.locator('.lev-top-pc').getByRole('button', { name: 'Pasar a Dibujar' })).toBeVisible();
    // Marcar: tipo de punto y de vano en listas
    await page.locator('#lev-tipo').selectOption('poste_nuevo');
    await expect(page.locator('#lev-tipo')).toHaveValue('poste_nuevo');
    // Punto: se edita en el panel, sin ventanas
    await page.locator('.leaflet-marker-icon', { hasText: 'P2' }).click();
    await page.locator('#lev-poste-altura').selectOption('40');
    await page.locator('#lev-p-kva').selectOption('50');
    await page.locator('#lev-p-nota').fill('Retenida floja'); await page.locator('#lev-p-nota').press('Tab');
    await expect(page.locator('.lev-elegir')).toHaveCount(0);
    const punto = async () => page.evaluate(async () => (await import('/js/state.js')).state.levantamientos.L1.puntos.b);
    await expect.poll(punto).toMatchObject({ altura: 40, trafos: ['50'], nota: 'Retenida floja' });
    await page.locator('.dib-agregar-estr summary').click();
    await page.locator('#lev-poste-estr-otra').fill('TS3'); await page.locator('#lev-poste-estr-otra').press('Enter');
    await expect.poll(async () => (await punto()).estructuras).toEqual(['TS3']);
    // Vanos: calibre y conductor en listas
    await pestana(page, 'Vanos');
    await page.locator('#lev-v-v1-calibre').selectOption('#2');
    await page.locator('#lev-v-v1-tipo').selectOption('Triplex');
    await expect.poll(async () => page.evaluate(async () => (await import('/js/state.js')).state.levantamientos.L1.vanos.v1)).toMatchObject({ calibre: '#2', conductor: 'Triplex' });
  });

  test('pasar a Dibujar con el mapa de la zona de fondo (calles o satélite), alineado con los postes', async ({ page }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    // Teselas de prueba: un PNG gris que se deja leer (CORS)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN4/f//fwAJdAPeKFQxVwAAAABJRU5ErkJggg==', 'base64');
    const pedidas = [];
    const datos = JSON.parse(JSON.stringify(fixture));
    datos.levantamientos = { L1: { nombre: 'Con mapa', puntos: { a: { lat: 13.6764, lng: -89.2897, nombre: 'P1', tipo: 'poste', orden: 1 }, b: { lat: 13.6764, lng: -89.2893, nombre: 'P2', tipo: 'poste', orden: 2 } },
      vanos: { v: { a: 'a', b: 'b', tramo: 'bt', orden: 1 } }, creado: { fecha: '2026-10-01', por: 'David García' } } };
    app = await abrirApp(page, { datos, leaflet: true });
    await page.route(/tile\.openstreetmap\.org|arcgisonline/, route => { pedidas.push(route.request().url()); route.fulfill({ contentType: 'image/png', body: png, headers: { 'Access-Control-Allow-Origin': '*' } }); });
    await cerrarAlerta(page);
    // La lámina y el mapa coinciden: el píxel de cada poste vuelve a su latitud y longitud
    const r = await page.evaluate(async () => {
      const m = await import('/js/domain/levantamiento.js');
      const { state } = await import('/js/state.js');
      const L = state.levantamientos.L1; const d = m.aDibujo(L);
      const postes = d.elementos.filter(e => e.tipo === 'simbolo').map(e => m.latLngDe(d.geo, e.x + 30 * e.escala, e.y + 30 * e.escala));
      const t = m.teselasLamina(d.geo, 1600, 1000, { detalleMin: 1.5 });
      return { postes, z: t.z, n: t.teselas.length, cubre: t.teselas.some(x => x.dx <= 0 && x.dy <= 0) && t.teselas.some(x => x.dx + x.dw >= 1600 && x.dy + x.dh >= 1000) };
    });
    expect(r.postes[0].lat).toBeCloseTo(13.6764, 6); expect(r.postes[0].lng).toBeCloseTo(-89.2897, 6);
    expect(r.postes[1].lng).toBeCloseTo(-89.2893, 6);
    expect(r.z).toBeGreaterThanOrEqual(18); expect(r.z).toBeLessThanOrEqual(19);
    expect(r.cubre).toBe(true); expect(r.n).toBeLessThanOrEqual(48);
    // Satélite: se elige en Más y el fondo de Dibujar es el mapa (JPG), con el crédito dibujado
    await nav(page, 'Levantamiento');
    await page.locator('.lev-card', { hasText: 'Con mapa' }).click();
    await pestana(page, 'Más');
    await page.getByRole('button', { name: 'Nombre, mapa y eliminar' }).click(); await page.locator('.lev-hoja').getByRole('button', { name: 'Satélite' }).click();
    pedidas.length = 0; // (el mapa en vivo del levantamiento también pide teselas)
    await page.locator('.lev-menu summary').click(); await page.getByRole('button', { name: 'Pasar a Dibujar' }).click();
    await expect(page.locator('#dib-svg image')).toHaveCount(1);
    expect(await page.locator('#dib-svg image').getAttribute('href')).toMatch(/^data:image\/jpeg;base64,/);
    const delMapa = pedidas.filter(u => new RegExp(`/tile/${r.z}/\\d+/\\d+$`).test(u));
    expect(delMapa.length).toBe(r.n);
    expect(delMapa.every(u => /arcgisonline\.com\//.test(u))).toBe(true);
    expect(errores).toEqual([]);
  });

  test('corregir en campo: arrastrar un poste sin seleccionarlo (y deshacer) y poner un poste en medio de un vano', async ({ page, context }) => {
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 13.5, longitude: -88.87, accuracy: 4 });
    await page.setViewportSize({ width: 1280, height: 1100 });
    app = await abrirApp(page, { leaflet: true });
    await cerrarAlerta(page);
    await nav(page, 'Levantamiento');
    await page.locator('#lev-nombre').fill('Corregir');
    await page.getByRole('button', { name: 'Empezar levantamiento' }).click();
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    const poste = page.getByRole('button', { name: 'Poste aquí' });
    await poste.click();
    await context.setGeolocation({ latitude: 13.5, longitude: -88.8694, accuracy: 4 });
    await expect(page.locator('#lev-gps')).toHaveText('GPS ±4 m');
    await poste.click();
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(2);
    // Que el mapa no se mueva solo: el botón apaga el seguimiento (y lo vuelve a prender) según está, aunque el mapa lo haya cambiado
    const seguir = page.getByRole('button', { name: 'Seguir mi ubicación' });
    if (await seguir.evaluate(b => b.classList.contains('activo'))) await seguir.click();
    await expect(seguir).not.toHaveClass(/activo/);
    await seguir.click(); await expect(seguir).toHaveClass(/activo/);
    await seguir.click(); await expect(seguir).not.toHaveClass(/activo/);
    // Centro de un poste en pantalla (los marcadores se vuelven a dibujar al mover el mapa: se espera a que esté)
    const centro = async n => { let b = null; await expect.poll(async () => { b = await page.locator('.leaflet-marker-icon', { hasText: n }).boundingBox(); return !!b; }).toBe(true); return [b.x + b.width / 2, b.y + b.height / 2]; };
    const pos = async n => page.evaluate(async n => { const { state } = await import('/js/state.js'); return Object.values(state.levantamientos[state.levId].puntos).find(p => p.nombre === n); }, n);
    // Arrastrar P1 directo (sin tocarlo antes)
    const antes = await pos('P1');
    const [x1, y1] = await centro('P1');
    await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x1, y1 + 60, { steps: 8 }); await page.mouse.up();
    await expect(page.locator('.alert-banner', { hasText: 'P1 movido' })).toHaveCount(1);
    // El aviso sale al soltar; el dato guardado llega un instante después
    await expect.poll(async () => (await pos('P1')).lat).toBeLessThan(antes.lat);
    expect((await pos('P1')).movido).toBe(true);
    await page.locator('.alert-banner', { hasText: 'P1 movido' }).getByRole('button', { name: 'Deshacer' }).click();
    await expect(page.locator('.alert-banner', { hasText: 'P1 movido' })).toHaveCount(0);
    expect((await pos('P1')).lat).toBeCloseTo(antes.lat, 7);
    // Tocar la línea entre P1 y P2: poste nuevo en medio, el vano se parte en dos
    const [a, b] = [await centro('P1'), await centro('P2')];
    await page.evaluate(() => { window.__preguntas = []; window.confirm = m => { window.__preguntas.push(m); return true; }; });
    await page.mouse.click((a[0] + b[0]) / 2 + 10, (a[1] + b[1]) / 2 + 8);
    expect((await page.evaluate(() => window.__preguntas)).join(' ')).toContain('en medio del vano P1 – P2');
    await expect(page.locator('.leaflet-marker-icon')).toHaveCount(3);
    await expect(page.locator('.lev-tab.activo')).toHaveText('P3'); // queda seleccionado
    await pestana(page, 'Vanos');
    await expect(page.locator('.lev-vano')).toHaveCount(2);
    await expect(page.locator('.lev-vano', { hasText: 'P1 – P3' })).toHaveCount(1);
    await expect(page.locator('.lev-vano', { hasText: 'P3 – P2' })).toHaveCount(1);
    const p3 = await pos('P3');
    expect(Math.abs(p3.lat - 13.5)).toBeLessThan(0.00002); // sobre la línea
    expect(errores).toEqual([]);
  });
});

test.describe('Práctica y permisos', () => {
  test('las lecciones se resuelven con las mismas cuentas de la app, con cualquier código', async ({ page }) => {
    app = await abrirApp(page);
    const r = await page.evaluate(async () => {
      const p = await import('/js/domain/practica.js'); const rec = await import('/js/domain/reclamo.js'); const mal = []; const dt = new Set();
      for (const l of p.LECCIONES) for (let c = 1000; c < 1000 + (l.k === 'caso' ? 25 : 150); c++) {
        const ej = p.ejercicioDe(l.k, c); const resp = Object.fromEntries(ej.pide.map(x => [x.k, x.tipo === 'num' ? String(Number(x.ok.toFixed(2))) : x.ok]));
        if (!p.revisar(ej, resp).bien || !ej.pasos.length || ej.pide.some(x => x.tipo !== 'filas' && (x.ok === undefined || x.ok === null || Number.isNaN(x.ok)))) mal.push([l.k, c]);
        if (JSON.stringify(p.ejercicioDe(l.k, c)) !== JSON.stringify(ej)) mal.push([l.k, c, 'cambia']);
        if (l.k === 'febnoper') { // contra el resumen de la app
          const tol = ej.datos[0][1].startsWith('Rural') ? 0.08 : 0.07; const s = rec.resumenTension({ 1: { v: ej.filas.map(f => f.u[0]) }, 2: { v: ej.filas.map(f => f.u[1]) } }, 2, 120, tol); const de = k => ej.pide.find(x => x.k === k).ok; dt.add(de('dtft'));
          if (s.validos !== de('validos') || s.ft !== de('fuera') || Math.abs(s.febNoPer * 100 - de('feb')) > 1e-9 || (s.febNoPer > 0.05 ? 'FT' : 'DT') !== de('dtft')) mal.push([c, s]);
        }
      }
      const l = p.leccionDe('febnoper'); let a = {}; for (const b of [true, true, false, true, true, true]) a = p.avanzar(l, a, b, '2026-09-23');
      return { mal, dt: [...dt].sort(), n: ['1,234.5', '12,5', '−2.4 %', ' 7 ', 'x', ''].map(p.numeroEscrito), a };
    });
    expect(r.mal).toEqual([]); expect(r.dt).toEqual(['DT', 'FT']);
    expect(r.n).toEqual([1234.5, 12.5, -2.4, 7, null, null]);
    expect(r.a).toEqual({ hechos: 6, buenos: 5, seguidos: 3, ultimo: '2026-09-23', aprobada: '2026-09-23' });
  });

  test('un compañero practica: pistas, solución, el mismo código para todos y su avance guardado', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); datos.bloqueos = { 'bryan-francia': { verPractica: true } };
    app = await abrirApp(page, { usuario: 'Bryan Francia', excel: true, datos });
    await cerrarAlerta(page); await nav(page, 'Práctica');
    await expect(page.getByRole('tab', { name: 'Mi equipo' })).toHaveCount(0); // solo el encargado
    await page.getByRole('button', { name: /Límites de tolerancia/ }).click();
    await page.getByRole('button', { name: 'Usar otro código' }).click(); await page.locator('#pra-codigo').fill('1234'); await page.locator('#pra-codigo').press('Enter');
    await expect(page.locator('.pra-ejercicio')).toContainText('Ejercicio 1234');
    const ok = await page.evaluate(async () => { const p = await import('/js/domain/practica.js'); return Object.fromEntries(p.ejercicioDe('limites', 1234).pide.map(x => [x.k, x.ok.toFixed(1)])); });
    await page.getByRole('button', { name: 'Revisar' }).click(); await expect(page.locator('.toast')).toContainText('Faltan respuestas');
    await page.locator('#pra-sup').fill(ok.sup); await page.locator('#pra-inf').fill('1'); await page.getByRole('button', { name: 'Revisar' }).click();
    await expect(page.locator('.pra-campo.bien')).toHaveCount(1); await expect(page.locator('.pra-campo.mal')).toContainText('Límite de abajo'); await expect(page.locator('.pra-resp .cft-av')).toContainText('Resta el');
    await page.locator('#pra-inf').fill(ok.inf); await page.getByRole('button', { name: 'Revisar' }).click();
    await expect(page.locator('.pra-fin')).toContainText('Bien hecho'); await expect(page.locator('.pra-fin')).toContainText('Te faltan 2 seguidos');
    const db = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__DB__.practica || {})));
    expect(await db()).toEqual({ 'bryan-francia': { limites: { hechos: 1, buenos: 1, seguidos: 1, ultimo: '2026-09-23' } } });
    // Ver la solución cuenta como hecho, pero la cuenta de seguidos vuelve a empezar
    await page.getByRole('button', { name: 'Otro ejercicio' }).click(); await page.locator('#pra-sup').fill('1'); await page.locator('#pra-inf').fill('1');
    await expect(page.getByRole('button', { name: 'Ver cómo se hace' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Revisar' }).click(); await page.getByRole('button', { name: 'Revisar' }).click(); await page.getByRole('button', { name: 'Ver cómo se hace' }).click();
    await expect(page.locator('.pra-fin')).toContainText('Así se hacía'); expect((await db())['bryan-francia'].limites).toMatchObject({ hechos: 2, buenos: 1, seguidos: 0 });
    // Clasificar registros y la medición del caso completo en Excel
    await app.ejecutar(() => abrirLeccion('registros', 1234));
    const est = await page.evaluate(async () => (await import('/js/domain/practica.js')).ejercicioDe('registros', 1234).pide[0].ok); const nombre = { d: 'Dentro', f: 'Fuera', i: 'No vale' };
    for (const [i, e] of est.entries()) await page.getByRole('button', { name: `Registro ${i + 1}: ${nombre[e]}`, exact: true }).click();
    await page.getByRole('button', { name: 'Revisar' }).click(); await expect(page.locator('.pra-fin')).toContainText('Bien hecho');
    await app.ejecutar(() => abrirLeccion('caso', 1234)); const baja = page.waitForEvent('download'); await page.getByRole('button', { name: /Descargar la medición/ }).click();
    const d = await baja; expect(d.suggestedFilename()).toBe('Practica_1234.xlsx');
    const X = require('xlsx-js-style'); const filas = X.utils.sheet_to_json(X.read(require('fs').readFileSync(await d.path()), { type: 'buffer' }).Sheets['Práctica 1234'], { header: 1 }); expect(filas).toHaveLength(1009); expect(filas[0]).toEqual(['Fecha y hora', 'U1 [V]', 'U2 [V]']);
    await page.locator('.back-btn').click(); await expect(page.locator('.pra-lista .pra-lec')).toHaveCount(10);
  });

  test('el encargado cierra y abre por persona; lo cerrado explica qué hacer a mano y lleva a la lección', async ({ page }) => {
    app = await abrirApp(page); await cerrarAlerta(page); await nav(page, 'Práctica');
    const bryan = page.locator('.pra-persona', { hasText: 'Bryan Francia' }); await expect(page.locator('.pra-persona')).toHaveCount(4);
    await bryan.getByRole('switch', { name: /Cálculo automático/ }).uncheck();
    await expect(bryan).toContainText('1 cerrado'); expect(await page.evaluate(() => window.__DB__.bloqueos['bryan-francia'])).toEqual({ calculo: true });
    await bryan.getByRole('button', { name: 'Cerrar todo' }).click(); await expect(bryan).toContainText('4 cerrados');
    // Las lecciones empiezan ocultas; mostrarlas va aparte de cerrar o abrir todo
    const ve = bryan.getByRole('switch', { name: /Mostrar las lecciones/ }); await expect(ve).not.toBeChecked(); await ve.check(); await expect(bryan).toContainText('4 cerrados');
    await bryan.getByRole('button', { name: 'Abrir todo' }).click(); await expect(bryan).toContainText('Todo abierto'); await expect(ve).toBeChecked();
    expect(await page.evaluate(() => window.__DB__.bloqueos['bryan-francia'])).toEqual({ verPractica: true });
    await nav(page, 'Graficar'); await expect(page.locator('.pra-candado')).toHaveCount(0); // al encargado nunca se le cierra
  });

  test('con todo cerrado: ni graficar, ni analizar, ni estudio, ni memo; lo demás sigue igual', async ({ page }) => {
    const datos = JSON.parse(JSON.stringify(fixture)); datos.bloqueos = { 'bryan-francia': { calculo: true, graficas: true, estudio: true, memos: true } };
    datos.reclamos['RE-92026777'] = { codigo: 'RE192026777', nombre: 'USUARIO BT DE PRUEBA', area: 'CPT BT', recibido: '2026-09-20' };
    app = await abrirApp(page, { datos, usuario: 'Bryan Francia' }); await cerrarAlerta(page);
    const aviso = page.locator('.pra-candado'); const entendido = async t => { await expect(aviso).toContainText(t); await aviso.getByRole('button', { name: 'Entendido' }).click(); await expect(aviso).toHaveCount(0); };
    await nav(page, 'Graficar'); await entendido('Gráficas');
    await nav(page, 'Reclamos'); await app.ejecutar(() => { setAreaFiltro('todas'); abrirExpediente('RE-92026456'); });
    await page.locator('.cft-sigue').getByRole('button', { name: 'Analizar TXT' }).click(); await entendido('Cálculo automático');
    await app.ejecutar(() => abrirExpediente('RE-92026777')); await page.getByRole('button', { name: /^Estudio/ }).click(); await entendido('Estudios de BT'); await expect(page.locator('.est')).toHaveCount(0);
    // Sin mostrarle las lecciones no hay botón para practicar ni sección en el menú, tampoco entrando directo
    await expect(page.locator('.nav-btn[data-tab="practica"]')).toHaveCount(0); await app.ejecutar(() => switchTab('practica')); await expect(page.locator('.inicio')).toBeVisible();
    await app.ejecutar(() => exportarInformeExpediente('RE-92026777')); await expect(aviso).toContainText('Esta opción no está habilitada para ti actualmente.'); await expect(aviso.getByRole('button', { name: 'Practicar' })).toHaveCount(0); await entendido('Memos e informes');
    await page.evaluate(async () => { const { ref, set, db } = await import('/js/firebase.js'); await set(ref(db, 'bloqueos/bryan-francia/verPractica'), true); }); await expect(page.locator('.nav-btn[data-tab="practica"]')).toHaveCount(1);
    await app.ejecutar(() => exportarInformeExpediente('RE-92026777')); await expect(aviso).toContainText('Memos e informes');
    await aviso.getByRole('button', { name: 'Practicar' }).click(); await expect(page.locator('.pra .cft-tit')).toContainText('Plazos de un reclamo');
    // El encargado lo abre y ya puede
    await page.evaluate(async () => { const { ref, set, db } = await import('/js/firebase.js'); await set(ref(db, 'bloqueos/bryan-francia'), null); }); await nav(page, 'Graficar'); await expect(aviso).toHaveCount(0); await expect(page.locator('.pra')).toHaveCount(0);
  });
});

// ─── Por firmar, revisar un memo, agenda del día, equipo y avisos (ideas de la revisión general) ───
test.describe('Por firmar, revisor, agenda, equipo y avisos', () => {
  const firma = (fecha, por = 'David García') => ({ fecha, por });
  const datos = () => {
    const d = JSON.parse(JSON.stringify(fixture)); d.analizadores = {}; d.reclamos = {};
    const c = (codigo, nc, nombre, mas = {}) => ({ codigo, codigoEnte: codigo, tipo: codigo.slice(0, 2), nc, nombre, ct: 'DS900001', medidor: 'M-1', lat: 13.6, lng: -89.2, ...mas }); const res = (feb, fuera) => ({ medicion: 'valida', tolerancia: fuera ? 'fuera' : 'dentro', febNoPer: feb });
    const ft = codigo => ({ aviso: firma('2026-09-15'), sistema: firma('2026-09-15'), estudio: { memo: { codigo, fecha: '2026-09-20' } }, solucion: { responsable: 'David García', hitos: { inspeccion: firma('2026-09-20') } } });
    d.campanas = {
      '2026-9_CPT-MT': { anio: 2026, mes: 9, area: 'CPT MT', casos: { CR1O2026091: c('CR1O2026091', '800001', 'HOTEL INVENTADO', { fechaInstalacion: '2026-09-02', fechaRetiro: '2026-09-10', resultado: res(7.5, true), ft: ft('CPT I-900-2026') }), CR1O2026092: c('CR1O2026092', '800002', 'MOLINO DE PRUEBA', { fechaInstalacion: '2026-09-02', fechaRetiro: '2026-09-10', resultado: res(9.1, true) }), CR1O2026093: c('CR1O2026093', '800003', 'COLEGIO DE EJEMPLO', { ct: 'DS900009', resultado: res(4.62, false) }), CR1O2026094: c('CR1O2026094', '800004', 'CLINICA INVENTADA', { ct: 'DS900009', resultado: res(3.99, false) }) } },
      '2026-3_CPT-MT': { anio: 2026, mes: 3, area: 'CPT MT', casos: { CR1O2026031: c('CR1O2026031', '800001', 'HOTEL INVENTADO', { ct: 'DS900009', resultado: res(1.1, false) }) } },
    };
    const i = (serie, caso, ini, fin, mas = {}) => ({ serie, caso, lugar: `LUGAR ${serie}`, fechaInstalacion: ini, fechaRetiro: fin, areaInstalacion: 'CPT MT', fechaRegistro: ini, ...mas });
    d.analizadores = { a0: i('SN-0', 'CR1O2026091', '2026-09-02', '2026-09-10', { retirado: true, fechaRetiroReal: '2026-09-10' }), a1: i('SN-1', 'X1', '2026-09-15', '2026-09-23', { lat: 13.60, lng: -89.20 }), a2: i('SN-2', 'X2', '2026-09-14', '2026-09-22', { lat: 13.90, lng: -89.60 }), a3: i('SN-3', 'X3', '2026-09-15', '2026-09-23', { lat: 13.61, lng: -89.21 }), a4: i('SN-4', 'X4', '2026-09-15', '2026-09-23'), a5: i('SN-5', 'X5', '2026-09-15', '2026-09-23', { areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT MT' }), a6: i('SN-6', 'X6', '2026-09-24', '2026-10-01', { lat: 13.6, lng: -89.2 }) };
    return d;
  };
  const MEMO = `MEMORÁNDUM CPT I-900-2026
San Salvador, 20 de septiembre de 2026
Asunto: Resultados de medición CR1O2026091
Se atendió el caso. El suministro corresponde a HOTEL INVENTADO, con número de contrato NC: 800077, medidor: 1234567, alimentado por el transformador código: DS900001. La medición resultó fuera de tolerancia con un FEBNOPER de 7.50 %.
Resumen
El usuario se alimenta de una unidad de 50 KVA con demanda máxima de 30.00 KVA, operando al 85.00 % de su capacidad. Se observo un trasformador en buen estado.
Para solventar lo anterior se sugiere: Cambiar la unidad.
Atentamente`;
  const docx = async (page, texto) => page.evaluate(t => { const X = window.XLSX.CFB; const z = X.utils.cfb_new(); const xml = `<?xml version="1.0"?><w:document><w:body>${t.split('\n').map(p => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`; X.utils.cfb_add(z, '/word/document.xml', new TextEncoder().encode(xml)); return Array.from(X.write(z, { type: 'array', fileType: 'zip' })); }, texto);

  test('por firmar: revisar el Word de otra persona, copiar lo que falta y marcarlo firmado', async ({ page }) => {
    app = await abrirApp(page, { datos: datos(), excel: true }); await cerrarAlerta(page);
    await expect(page.locator('.ini-item', { hasText: 'Firmar 1 memo' })).toBeVisible(); await nav(page, 'Por firmar');
    const fila = page.locator('.firm-fila', { hasText: 'CPT I-900-2026' }); await expect(fila).toContainText('HOTEL INVENTADO');
    await fila.getByRole('button', { name: 'Revisar', exact: true }).click(); await expect(page.locator('.hero-titulo')).toHaveText('Revisar CPT I-900-2026');
    await page.setInputFiles('#memo-archivo', { name: 'CPT I-900-2026.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(await docx(page, MEMO)) });
    await expect(page.locator('.rev-hero')).toContainText('No lo firmes todavía'); await expect(page.locator('.rev-g.rojo')).toContainText('800077'); await expect(page.locator('.rev-g.rojo')).toContainText('85.00 %'); await expect(page.locator('.rev-g.texto')).toContainText('transformador');
    await expect(page.locator('.rev-nota')).toContainText('Comparado con CR1O2026091');
    // Un archivo que no es Word lo dice, sin romper la pantalla
    await page.setInputFiles('#memo-archivo', { name: 'malo.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('nada') }); await expect(page.locator('.cft-av.rojo')).toContainText('No se pudo leer malo.docx');
    await page.locator('.back-btn').click(); await fila.getByRole('button', { name: /Marcar firmado/ }).click(); await expect(fila).toHaveCount(0);
    expect(await page.evaluate(() => window.__DB__.campanas['2026-9_CPT-MT'].casos.CR1O2026091.ft.solucion.hitos.memoFirmado)).toMatchObject({ fecha: '2026-09-23', por: 'David García' });
  });

  test('revisar un memo: el código de otro caso se marca; el de un memo para dos casos no', async ({ page }) => {
    const d = datos(); const g = d.campanas['2026-9_CPT-MT'].casos; g.CR1O2026092.ft = { ...(g.CR1O2026092.ft || {}), estudio: { memo: { codigo: 'CPT I-900-2026' }, cierre: { codigo: 'CPT I-950-2026' } } };
    app = await abrirApp(page, { datos: d }); await cerrarAlerta(page);
    const r = await page.evaluate(async memo => {
      const { revisarTexto } = await import('/js/actions/revisar-memo.js'); const ver = t => revisarTexto(t).hallazgos.map(h => `${h.titulo}. ${h.detalle}`).filter(t2 => /código de memo/.test(t2));
      return { mismo: ver(memo), segundo: ver(memo.replaceAll('CR1O2026091', 'CR1O2026092')), otro: ver(memo.replaceAll('CR1O2026091', 'CR1O2026093')), distinto: ver(memo.replaceAll('I-900-', 'I-901-')) };
    }, MEMO);
    expect(r.mismo).toEqual([]); expect(r.segundo).toEqual([]); expect(r.otro).toEqual(['Ese código de memo ya lo tiene otro caso. CPT I-900-2026 es de CR1O2026091 y CR1O2026092.']);
    expect(r.distinto).toEqual(['El caso ya tiene otro código de memo en la app. CPT I-900-2026; este dice CPT I-901-2026.']);
  });

  test('revisar un memo en PDF: se lee en el navegador, sin guardar nada', async ({ page }) => {
    app = await abrirApp(page, { datos: datos() }); await cerrarAlerta(page); await nav(page, 'Por firmar'); await page.getByRole('button', { name: /Revisar un memo en Word o PDF/ }).click();
    const lineas = ['MEMORANDUM CPT I-900-2026', '20 de septiembre de 2026', 'Asunto: Resultados CR1O2026091', 'corresponde a HOTEL INVENTADO, con contrato NC: 800001', 'Atentamente']; const texto = `BT /F1 11 Tf 40 740 Td 16 TL ${lineas.map(l => `(${l}) Tj T*`).join(' ')} ET`;
    const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${texto.length} >>\nstream\n${texto}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const pdf = `%PDF-1.4\n${obj.map((o, k) => `${k + 1} 0 obj\n${o}\nendobj\n`).join('')}trailer << /Root 1 0 R /Size 6 >>\n%%EOF`; const antes = app.escrituras ? (await app.escrituras()).length : 0;
    await page.setInputFiles('#memo-archivo', { name: 'memo.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) });
    await expect(page.locator('.rev-hero')).toContainText('CPT I-900-2026, CR1O2026091', { timeout: 15000 }); await expect(page.locator('.rev-nota')).toContainText('Comparado con CR1O2026091'); if (app.escrituras) expect((await app.escrituras()).length).toBe(antes);
  });

  test('agenda del día: orden más corto, enlace a Google Maps y lo del contratista aparte', async ({ page }) => {
    app = await abrirApp(page, { datos: datos() }); await cerrarAlerta(page); await nav(page, 'Agenda del día');
    await expect(page.locator('.hero-titulo')).toHaveText('Hoy, miércoles 23'); const ruta = page.locator('.agd').first().locator('.agd-fila'); await expect(ruta).toHaveCount(3);
    expect(await ruta.locator('.agd-tx b').allTextContents()).toEqual(['Retirar SN-1', 'Retirar SN-3', 'Retirar SN-2']); await expect(ruta.nth(2)).toContainText('1 día de atraso');
    await expect(page.locator('.agd-ruta')).toHaveAttribute('href', /destination=13\.9,-89\.6&waypoints=13\.6%2C-89\.2%7C13\.61%2C-89\.21/);
    await expect(page.locator('.agd', { hasText: 'Sin ubicación' })).toContainText('SN-4'); await expect(page.locator('.agd', { hasText: 'Campos y Servicios' })).toContainText('SN-5');
    await page.locator('.agd-dias button', { hasText: 'jue 24' }).click(); await expect(page.locator('.agd-fila')).toHaveCount(1); await expect(page.locator('.agd-fila')).toContainText('Instalar SN-6');
    await page.locator('.agd-dias button', { hasText: 'Hoy' }).click(); await ruta.first().getByRole('button', { name: 'Retirar' }).click(); await expect(page.locator('.modal-overlay')).toContainText('SN-1');
  });

  test('datos que faltan: por dato, se guarda solo, sugiere lo de otros casos y el foco sigue en el campo siguiente', async ({ page }) => {
    const FOTO = process.env.FOTOS; const foto = async n => { if (FOTO) { await page.waitForTimeout(400); await page.screenshot({ path: `${FOTO}/df-${n}.png`, fullPage: true }); } }; const h = f => ({ fecha: f, por: 'David García' });
    const caso = (codigo, nombre, nc, ct, al, ft = {}, inicio = '2026-07-01') => ({ codigo, nombre, nc, ct, alimentador: al, tipo: 'CR', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8 }, externo: { inicio, fecha: inicio, por: 'David' }, ft });
    const camp = (mes, area, casos) => ({ mes, anio: 2026, area, casos: Object.fromEntries(casos.map(c => [c.codigo, c])) });
    const campanas = { B8: camp(8, 'CPT BT', [caso('CR1O2026801', 'USUARIO <UNO>', '900001', '', 'AL901'), caso('CR1O2026802', 'USUARIO DOS', '900002', 'CT9', 'AL901'), caso('CR1O2026803', 'USUARIO TRES', '900003', 'DS900107', '')]),
      B3: camp(3, 'CPT BT', [caso('CR1O2026301', 'USUARIO UNO', '900001', 'DS900107', 'AL901', { sistema: h('2026-03-20'), resumen: h('2026-03-20'), solucion: { hitos: { inspeccion: h('2026-03-25'), memoFirmado: h('2026-04-01'), ejecutado: h('2026-05-10') } } }, '2026-03-02')]), M8: camp(8, 'CPT MT', [caso('CR1N2026804', 'USUARIO MT', '900004', 'DS900500', '')]) };
    const reclamos = { 'RE-92026905': { codigo: 'RE192026905', nombre: 'USUARIO RE', nc: '900005', area: 'CPT BT', recibido: '2026-07-05', motivo: 'Bajo voltaje' } };
    await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos } }); await cerrarAlerta(page); await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('red'); });
    await page.getByRole('button', { name: 'Llenar los transformadores que faltan' }).click(); const tab = t => page.locator('.dfa-tabs button', { hasText: t }); const fila = t => page.locator(`.dfa-f[data-caso="${t}"]`); const db = r => page.evaluate(x => x.split('/').reduce((o, k) => o?.[k], window.__DB__) ?? null, r); const toast = page.locator('.toast');
    await expect(tab('Trafo')).toHaveText('3Trafo (DS)'); await expect(tab('Alimentador')).toHaveText('3Alimentador'); await expect(tab('Fechas de pasos')).toHaveText('1Fechas de pasos'); await expect(tab('Qué se resolvió')).toHaveText('1Qué se resolvió'); await expect(fila('CR1O2026802')).toContainText('Tiene anotado CT9'); await foto('ds');
    // Escribir y pasar al siguiente: se completa el DS, queda en la lista para corregirlo y el foco no se pierde
    const campo = t => fila(t).locator('input'); await campo('CR1O2026802').fill('abc'); await campo('CR1O2026802').press('Tab'); await expect(toast).toContainText('como DS900107'); await campo('CR1O2026802').fill('900233'); await campo('RE192026905').click(); await expect(fila('CR1O2026802')).toHaveClass(/listo/); await expect(campo('CR1O2026802')).toHaveValue('DS900233'); await expect(campo('RE192026905')).toBeFocused();
    expect([await db('campanas/B8/casos/CR1O2026802/ct'), await db('campanas/B8/casos/CR1O2026802/ft/estudio/trafoCaso')]).toEqual(['CT9', 'DS900233']); await campo('RE192026905').fill('ds 900300'); await campo('RE192026905').press('Enter'); await expect.poll(() => db('reclamos/RE-92026905/corte')).toBe('DS900300');
    await fila('CR1O2026801').getByRole('button', { name: 'Usar DS900107, de CR1O2026301' }).click(); await expect.poll(() => db('campanas/B8/casos/CR1O2026801/ct')).toBe('DS900107'); expect(await db('campanas/B8/casos/CR1O2026801/manual/ct')).toBe(true); await expect(tab('Trafo')).toHaveText('0Trafo (DS)');
    await campo('CR1O2026801').fill('DS900108'); await campo('CR1O2026801').press('Tab'); await expect.poll(() => db('campanas/B8/casos/CR1O2026801/ct')).toBe('DS900108'); // corregir lo recién puesto
    // Alimentador: el del mismo transformador; en MT pide la tensión
    await tab('Alimentador').click(); await fila('CR1O2026803').getByRole('button', { name: 'Usar AL901, de CR1O2026301' }).click(); await expect.poll(() => db('campanas/B8/casos/CR1O2026803/alimentador')).toBe('AL901'); await campo('CR1N2026804').fill('13'); await campo('CR1N2026804').press('Tab'); await expect(toast).toContainText('En MT va también la tensión'); expect(await db('campanas/M8/casos/CR1N2026804/alimentador')).toBeFalsy();
    await campo('CR1N2026804').fill('al13-23000'); await campo('CR1N2026804').press('Tab'); await expect.poll(() => db('campanas/M8/casos/CR1N2026804/alimentador')).toBe('AL013-23000'); await expect(campo('CR1N2026804')).toHaveValue('AL013-23000'); await foto('al');
    // Fechas de pasos que el caso ya pasó
    await tab('Fechas de pasos').click(); const f = fila('CR1O2026301'); const antes = await f.locator('input').count(); expect(antes).toBeGreaterThan(2); await f.getByLabel('Memo enviado').fill('2026-02-01'); await expect(toast).toContainText('antes de la medición'); await f.getByLabel('Memo enviado').fill('2026-04-03');
    await expect.poll(() => db('campanas/B3/casos/CR1O2026301/ft/solucion/hitos/memoEnviado')).toEqual({ fecha: '2026-04-03', por: 'David García' }); await expect(f.locator('input')).toHaveCount(antes); await foto('fechas');
    await tab('Qué se resolvió').click(); await fila('CR1O2026301').getByRole('button', { name: 'Sí, de fondo' }).click(); const v = page.getByRole('dialog'); await v.getByRole('button', { name: 'Cambio de conductor' }).click(); await v.getByRole('button', { name: 'Guardar' }).click(); await expect(fila('CR1O2026301')).toContainText('Sí, de fondo'); expect((await db('campanas/B3/casos/CR1O2026301/ft/solucion/arreglo')).hecho).toEqual(['conductor']); await foto('res');
    // Nada se sale en el celular más angosto; en la compu, dos columnas
    for (const width of [340, 1360]) { await page.setViewportSize({ width, height: 860 }); for (const t of ['Trafo', 'Alimentador', 'Fechas de pasos', 'Qué se resolvió']) { await tab(t).click(); expect(await page.evaluate(() => [...document.querySelectorAll('.dfa *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < 0); }).length), `${t} a ${width}`).toBe(0); } } await foto('pc');
    expect(app.errores).toEqual([]);
  });

  test('historial de la red: un transformador sin kVA ni alimentador lo dice, sin textos rotos', async ({ page }) => {
    const reclamo = (n, mas = {}) => ({ codigo: `RE1920269${n}`, nombre: `USUARIO ${n}`, nc: `9000${n}`, ct: `DS9009${n}`, area: 'CPT BT', recibido: '2026-09-05', motivo: 'Bajo voltaje', ...mas });
    app = await abrirApp(page, { usuario: 'Francisco Chulo', datos: { ...fixture, campanas: {}, reclamos: { a: reclamo(31), b: reclamo(32, { alimentador: 'AL901' }) } } }); await cerrarAlerta(page); await nav(page, 'Historial de la red');
    const fila = ds => page.locator('.hred-f', { hasText: ds }).locator('.hred-f1 small').first();
    await expect(fila('DS900931')).toHaveText('Sin más datos'); await expect(fila('DS900932')).toHaveText('Alimentador AL901'); await expect(app$(page)).not.toContainText('undefined');
  });

  test('historial de la red: lista, historia del transformador, alimentador, lo que quedó pendiente y el aviso en el caso nuevo', async ({ page }) => {
    const FOTO = process.env.FOTOS; const foto = async n => { if (FOTO) { await page.waitForTimeout(400); await page.screenshot({ path: `${FOTO}/hr-${n}.png`, fullPage: true }); } };
    const caso = (codigo, nombre, nc, ct, al, feb, arreglo, hitos = {}) => ({ codigo, nombre, nc, ct, alimentador: al, tipo: 'CR', resultado: { medicion: 'valida', tolerancia: feb > 5 ? 'fuera' : 'dentro', febNoPer: feb }, ft: { solucion: { ...(arreglo ? { arreglo } : {}), hitos } } });
    const temporal = (hecho, pendiente, nota) => ({ tipo: 'temporal', hecho, pendiente, porque: 'costo', nota, fecha: '2026-04-10', por: 'David García' }); const ya = { ejecutado: { fecha: '2026-04-02', por: 'David García' } };
    const camp = (mes, casos) => ({ mes, anio: 2026, area: 'CPT BT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])) });
    const campanas = { 'BT-2026-03': camp(3, [caso('CR1O2026301', 'USUARIO A', '900001', 'DS900107', 'AL901-23000', 8.2, temporal(['fase'], ['red', 'kva'], 'Red en #4, conviene #1/0'), ya), caso('CR1O2026302', 'USUARIO D', '900004', 'DS900233', 'AL901', 6.4, temporal(['tap'], ['primario'], null), ya), caso('CR1O2026303', 'USUARIO E', '900005', 'DS900318', 'AL901-23000', 5.9, temporal(['tap'], ['primario'], null), ya)]),
      'BT-2026-05': camp(5, [caso('CR1O2026501', 'USUARIO C', '900003', 'DS900107', 'AL901', 7.1, null, ya), caso('CR1O2026502', 'USUARIO F', '900006', 'DS900041', 'AL901', 6.1, { tipo: 'fondo', hecho: ['trafo', 'tap'], fecha: '2026-06-01', por: 'David García' }, ya), caso('CR1O2026503', 'USUARIO G', '900007', 'DS900107', 'AL901', 1.2, null)]),
      'BT-2026-08': camp(8, [caso('CR1O2026801', 'USUARIO H', '900008', 'DS900107', 'AL901', 9.4, null), caso('CR1O2026802', 'USUARIO I', '900009', '', 'AL902', 6.6, null)]) };
    const reclamos = { 'RE-92026905': { codigo: 'RE192026905', nombre: 'USUARIO B', nc: '900002', ct: 'DS900107', alimentador: 'AL901', area: 'CPT BT', recibido: '2026-07-05', motivo: 'Bajo voltaje' } };
    await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos } }); await cerrarAlerta(page); await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('red'); });
    // A. Lista: primero lo pendiente
    const filas = page.locator('.hred-f'); await expect(filas).toHaveCount(4); await expect(filas.first()).toContainText('DS900107'); await expect(filas.first().locator('.hred-n')).toContainText('4'); await expect(filas.first()).toContainText('Pendiente: Recalibrar la red y repotenciar'); await expect(filas.first()).toContainText('Desde marzo de 2026');
    await expect(page.locator('.hero-kpi').first()).toHaveText('3Con pendiente'); await expect(filas.last()).toContainText('Resuelto'); await expect(page.locator('.cft-nota')).toContainText('1 caso no sale aquí'); await foto('lista');
    await page.getByRole('button', { name: 'Con pendiente' }).click(); await expect(filas).toHaveCount(3); await page.getByRole('button', { name: 'Con pendiente' }).click(); await page.locator('#hred-buscar').fill('900233'); await expect(filas).toHaveCount(1); await page.locator('#hred-buscar').fill('');
    // B. Historia: lo que pasó después, y anotar un caso que no tenía respuesta
    await filas.first().click(); await expect(page.locator('.hred-alerta')).toContainText('Pendiente desde marzo de 2026'); await expect(page.locator('.hred-alerta')).toContainText('Después salieron otros 3 casos'); await expect(page.locator('.hred-ev')).toHaveCount(4); await expect(page.locator('.hred-ev').last()).toContainText('Se hizo: Cambio de fase. Quedó pendiente: recalibrar la red y repotenciar. Motivo: costo.'); await expect(page.locator('.hred')).toContainText('1 medición de campaña que no salió FT'); await foto('trafo');
    await page.getByRole('button', { name: 'Anotar qué se resolvió en CR1O2026501' }).click(); const v = page.getByRole('dialog', { name: '¿El trabajo resuelve el problema?' }); await v.getByRole('button', { name: /No, solo al usuario/ }).click(); await v.getByRole('button', { name: 'Regular el TAP' }).click(); await v.getByRole('button', { name: 'Guardar' }).click(); await expect(v).toBeVisible(); // falta qué quedó pendiente
    await v.getByRole('button', { name: 'Recalibrar la red' }).click(); await v.getByRole('button', { name: 'Costo' }).click(); await v.locator('textarea').fill('Falta la red'); await foto('anotar'); await v.getByRole('button', { name: 'Guardar' }).click(); await expect(v).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.__DB__.campanas['BT-2026-05'].casos.CR1O2026501.ft.solucion.arreglo)).toMatchObject({ tipo: 'temporal', hecho: ['tap'], pendiente: ['red'], porque: 'costo', nota: 'Falta la red' });
    // C. Alimentador: con el TAP movido en varios, se sugiere ver el primario; un problema conocido
    await page.locator('.hred-ir').click(); await expect(page.locator('.cft-tit h1')).toHaveText('Alimentador AL901'); await expect(page.locator('.hred-t')).toHaveCount(4); await expect(page.locator('.cft-av.amarillo')).toContainText('Se reguló el TAP en 4 de 4 transformadores'); await expect(page.locator('.hred-alerta')).toContainText('Quedó anotado como pendiente en 2 transformadores');
    await page.getByRole('button', { name: 'Agregar un problema conocido del AL901' }).click(); await page.locator('#nota-red').fill('Baja tensión al final de la línea'); await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click(); await expect(page.locator('.hred-nota')).toContainText('Baja tensión al final de la línea'); await foto('alim');
    await page.locator('.back-btn').click(); await expect(page.locator('.cft-tit h1')).toHaveText('DS900107');
    // Caso nuevo: avisa lo que ya se sabía, lleva al historial y al volver queda en el caso
    await page.getByRole('button', { name: 'Abrir CR1O2026801' }).click(); const av = page.locator('.aviso-red'); await expect(av).toContainText('El DS900107 ya tenía pendiente: Recalibrar la red. Falta la red.'); await expect(av).toContainText('Alimentador AL901: Problema en el primario anotado en DS900233 y DS900318. Baja tensión al final de la línea.'); await expect(av).toContainText('Ya se reguló el TAP en otros 4 transformadores'); await foto('caso');
    await av.getByRole('button', { name: 'Ver el historial del AL901' }).click(); await expect(page.locator('.cft-tit h1')).toHaveText('Alimentador AL901'); await page.locator('.back-btn').click(); await expect(page.locator('.cft-tit')).toContainText('CR1O2026801');
    await page.evaluate(() => { estudioCasoFT('BT-2026-08', 'CR1O2026801'); }); await page.locator('.est-pasos').getByRole('button', { name: 'Solución' }).click(); await expect(page.locator('.aviso-red')).toContainText('El DS900107 ya tenía pendiente'); await page.locator('.back-btn').click();
    // Al marcar el trabajo ejecutado pregunta; de fondo ofrece cerrar lo que venía pendiente
    await page.evaluate(() => { window.preguntas = []; window.confirm = t => { window.preguntas.push(t); return true; }; marcarHitoFT('BT-2026-08', 'CR1O2026801', 'ejecutado'); }); await v.getByRole('button', { name: /Sí, de fondo/ }).click(); await v.getByRole('button', { name: 'Cambio de conductor' }).click(); await v.getByRole('button', { name: 'Guardar' }).click();
    await expect.poll(() => page.evaluate(() => ['BT-2026-03/CR1O2026301', 'BT-2026-05/CR1O2026501'].map(r => { const [g, c] = r.split('/'); return !!window.__DB__.campanas[g].casos[c].ft.solucion.arreglo.resuelto; }))).toEqual([true, true]);
    await expect(page.locator('.cft-arreglo')).toContainText('Sí, de fondo'); await expect(av).not.toContainText('ya tenía pendiente');
    // En la compu, la lista y la ficha lado a lado
    await page.setViewportSize({ width: 1360, height: 900 }); await page.evaluate(() => switchTab('red')); await expect(page.locator('.hred-dos .hred-ficha h1')).toHaveText('DS900233'); await expect(page.locator('.hred-f.sel')).toHaveCount(1); await foto('pc'); await page.getByRole('tab', { name: 'Alimentadores' }).click(); await foto('pc-alim'); await page.getByRole('button', { name: 'Ya se corrigió el primario' }).click(); await expect(page.locator('.hred-ficha .hred-alerta')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); expect(app.errores).toEqual([]);
  });

  test('control de casos: equipo, avisos y el aviso dentro del caso', async ({ page }) => {
    app = await abrirApp(page, { datos: datos() }); await cerrarAlerta(page); await nav(page, 'Control de casos');
    await page.getByRole('tab', { name: 'Equipo' }).click(); await expect(page.locator('.eqt-p', { hasText: 'David García' })).toContainText('1 FT'); await expect(page.locator('.eqt-t', { hasText: 'Del retiro a la inspección' })).toContainText('10 días');
    await page.locator('.eqt-p', { hasText: 'Sin asignar' }).click(); await expect(page.getByRole('tab', { name: 'Casos' })).toHaveAttribute('aria-selected', 'true'); await expect(page.locator('#app')).toContainText('CR1O2026092'); await expect(page.locator('#app')).not.toContainText('CR1O2026091');
    await page.getByRole('tab', { name: /Avisos/ }).click(); const caja = t => page.locator('.eqf-caja', { hasText: t });
    await expect(caja('Usuarios que se repiten')).toContainText('HOTEL INVENTADO'); await expect(caja('Transformadores con varios FT')).toContainText('DS900001'); await expect(caja('Cerca del 5 %').locator('.avs-c')).toHaveCount(1); await expect(caja('Cerca del 5 %')).toContainText('4.62 %');
    await caja('Transformadores con varios FT').locator('summary').click(); await page.locator('.avs-c', { hasText: 'CR1O2026091' }).last().click();
    const aviso = page.locator('.caso-avisos'); await expect(aviso).toContainText('Este usuario ya tuvo otro caso: CR1O2026031'); await expect(aviso).toContainText('El DS900001 tiene otro usuario FT: CR1O2026092');
    await aviso.getByRole('button', { name: 'CR1O2026092' }).click(); await expect(page.locator('.cft-tit h1')).toHaveText('MOLINO DE PRUEBA');
  });
});
