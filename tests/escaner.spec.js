// Escanear la viñeta de un equipo: la cámara se simula con un dibujo del código de barras (datos inventados)
const { test, expect } = require('@playwright/test');
const { abrirApp } = require('./helpers');
const fixture = require('./fixture');

let app;
test.afterEach(() => { expect(app.errores).toEqual([]); });
const cerrarAlerta = page => page.evaluate(() => window.cerrarAlerta());
const fotos = page => async (n, el = page) => { if (process.env.FOTOS) { await page.waitForTimeout(500); await el.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); } };

// Inventario: uno en campo que toca retirar hoy, uno disponible, uno con la descarga pendiente y uno fuera de servicio
const equipos = {
  a: { serie: 'SN-105', modelo: 'PQ-1', vineta: '900451', area: 'CPT BT', condicion: 'bueno' },
  b: { serie: 'SN-112', modelo: 'PQ-1', vineta: '900458', area: 'CPT BT', condicion: 'bueno' },
  c: { serie: 'SN-087', modelo: 'PQ-2', vineta: '900433', area: 'CPT BT', condicion: 'bueno' },
  d: { serie: 'SN-120', modelo: 'PQ-2', vineta: '900466', area: 'CPT BT', condicion: 'fuera', historialCondicion: [{ condicionNueva: 'fuera', nota: 'Entrada quemada', fecha: '2026-08-02' }] },
};
const analizadores = {
  i1: { equipoId: 'a', serie: 'SN-105', caso: 'CR192026001', lugar: 'Colonia Uno', areaInstalacion: 'CPT BT', fechaInstalacion: '2026-09-16', fechaRetiro: '2026-09-23', fechaRegistro: '2026-09-16T10:00:00' },
  i2: { equipoId: 'c', serie: 'SN-087', caso: 'C-009', lugar: 'Colonia Dos', areaInstalacion: 'CPT BT', fechaInstalacion: '2026-09-01', fechaRetiro: '2026-09-10', retirado: true, fechaRetiroReal: '2026-09-11', descargaPendiente: true, fechaRegistro: '2026-09-01T10:00:00' },
};
const campanas = { 'BT-2026-09': { area: 'CPT BT', anio: 2026, mes: 9, casos: { CR192026001: { codigo: 'CR192026001', tipo: 'CR', nombre: 'USUARIO UNO', nc: '900001' } } } };
const datos = { ...fixture, equipos, analizadores, campanas, reclamos: {} };

// Cámara simulada: transmite un lienzo con la etiqueta. window.ponerCodigo(texto, tipo, giro) cambia lo que "ve"
const camaraSimulada = page => page.addInitScript(() => {
  const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
  const de128 = t => { const v = [104, ...[...t].map(c => c.charCodeAt(0) - 32)]; return [...v, v.reduce((a, x, i) => a + x * Math.max(1, i), 0) % 103, 106].map(x => C128[x]).join(''); };
  const A39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn', '*': 'nwnnwnwnn' };
  const de39 = t => [...`*${t}*`].map(c => A39[c].replace(/n/g, '1').replace(/w/g, '3')).join('1');
  const l = document.createElement('canvas'); l.width = 1080; l.height = 1920; const g = l.getContext('2d'); let ahora = ['', '128', 0]; window.encendida = 0;
  const pintar = () => {
    const [t, tipo, giro] = ahora; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#6b7280'; g.fillRect(0, 0, 1080, 1920); if (!t) return;
    const p = tipo === '39' ? de39(t) : de128(t); const m = [...p].reduce((a, x) => a + Number(x), 0); const px = 3; const w = m * px;
    g.translate(540, 960); g.rotate(giro * Math.PI / 180); g.fillStyle = '#f8fafc'; g.fillRect(-w / 2 - 40, -110, w + 80, 220); g.fillStyle = '#111827'; let x = -w / 2; [...p].forEach((n, i) => { if (i % 2 === 0) g.fillRect(x, -85, n * px, 130); x += n * px; }); g.font = '32px sans-serif'; g.textAlign = 'center'; g.fillText(t, 0, 85);
  };
  window.ponerCodigo = (...a) => { ahora = [a[0], a[1] || '128', a[2] || 0]; }; setInterval(pintar, 60); pintar();
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { if (window.sinPermiso) throw new DOMException('no', 'NotAllowedError'); window.encendida++; const s = l.captureStream(20); s.getTracks().forEach(t => { const parar = t.stop.bind(t); t.stop = () => { window.encendida--; parar(); }; }); return s; } } });
});
const enCelular = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test.describe('en el celular', () => {
  test.use(enCelular);
  test('escanear y decidir: retirar el que está en campo, y la cámara se apaga al leer', async ({ page }) => {
    const foto = fotos(page); await camaraSimulada(page); app = await abrirApp(page, { datos }); await cerrarAlerta(page);
    await page.locator('.nav-crear').click(); await foto('crear'); await page.locator('.crear-item', { hasText: 'Escanear equipo' }).click(); const v = page.getByRole('dialog', { name: 'Escanear equipo' });
    await expect(v.locator('video')).toBeVisible(); await expect(v).toContainText('Apunta al código de la viñeta'); await expect(v.getByTitle('Linterna')).toHaveCount(0); await foto('camara'); expect(await page.evaluate(() => window.encendida)).toBe(1);
    // Code 128 un poco inclinado
    await page.evaluate(() => window.ponerCodigo('900451', '128', 7)); await expect(v.locator('.esc-eq')).toContainText('SN-105'); await expect(v.locator('.esc-eq')).toContainText('En campo');
    await expect(v.locator('.esc-eq > p')).toHaveText('Instalado en CR192026001, USUARIO UNO. Toca retirarlo hoy.'); await expect(v.locator('.esc-leido img')).toBeVisible(); await foto('retirar'); expect(await page.evaluate(() => window.encendida)).toBe(0);
    // Escanear otro: uno disponible, con Code 39 y de lado
    await page.evaluate(() => window.ponerCodigo('900458', '39', 90)); await v.getByRole('button', { name: 'Escanear otro' }).click(); await expect(v.locator('.esc-eq')).toContainText('SN-112'); await expect(v.getByRole('button', { name: 'Instalar' })).toBeVisible(); await foto('instalar');
    // Con la descarga pendiente; y el que está fuera de servicio no se ofrece instalar
    await page.evaluate(() => window.ponerCodigo('900433')); await v.getByRole('button', { name: 'Escanear otro' }).click(); await expect(v.locator('.esc-eq > p')).toHaveText('Falta descargar la medición de C-009, Colonia Dos, retirado el 11/09/2026.'); await expect(v.getByRole('button', { name: 'Registrar descarga' })).toBeVisible(); await foto('descargar');
    await page.evaluate(() => window.ponerCodigo('900466')); await v.getByRole('button', { name: 'Escanear otro' }).click(); await expect(v.locator('.esc-eq > p')).toHaveText('Fuera de servicio desde el 02/08/2026. Entrada quemada'); await expect(v.getByRole('button', { name: 'Instalar' })).toHaveCount(0);
    // Uno que no está en el inventario
    await page.evaluate(() => window.ponerCodigo('777123')); await v.getByRole('button', { name: 'Escanear otro' }).click(); await expect(v).toContainText('Ningún equipo tiene la viñeta o la serie 777123.'); await foto('no-esta');
    // Retirar abre la ventana de siempre
    await page.evaluate(() => window.ponerCodigo('900451')); await v.getByRole('button', { name: 'Escanear otro' }).click(); await v.getByRole('button', { name: 'Retirar', exact: true }).click(); await expect(v).toHaveCount(0); const r = page.getByRole('dialog', { name: 'Registrar retiro' }); await expect(r).toContainText('Colonia Uno, CR192026001, equipo SN-105');
  });

  test('sin permiso de cámara se escribe a mano; al salir o cerrar, la cámara se apaga', async ({ page }) => {
    const foto = fotos(page); await camaraSimulada(page); app = await abrirApp(page, { datos }); await cerrarAlerta(page); await page.evaluate(() => { window.sinPermiso = true; window.abrirEscaner(); }); const v = page.getByRole('dialog', { name: 'Escanear equipo' });
    await expect(v).toContainText('La cámara está bloqueada'); await foto('sin-permiso');
    // A mano: una parte del número pregunta cuál es; con guion o ceros de más es el mismo
    await v.getByLabel('Viñeta o serie').fill('9004'); await v.getByRole('button', { name: 'Buscar' }).click(); await expect(v.locator('.esc-fila')).toHaveCount(4); await foto('cual-es'); await v.locator('.esc-fila', { hasText: 'SN-112' }).click(); await expect(v.locator('.esc-eq')).toContainText('Viñeta 900458'); await v.getByLabel('Viñeta o serie').fill('00900-451'); await page.keyboard.press('Enter'); await expect(v.locator('.esc-eq')).toContainText('SN-105');
    // Con permiso, redibujar la pantalla no corta la cámara; Atrás o cerrar la apagan
    await page.evaluate(() => { window.sinPermiso = false; }); await v.getByRole('button', { name: 'Escanear otro' }).click(); await expect(v.locator('video')).toBeVisible(); await page.evaluate(async () => { const { render } = await import('/js/views/render.js'); render(); render(); }); await expect(v.locator('video')).toHaveCount(1); await expect.poll(() => v.locator('video').evaluate(x => x.paused)).toBe(false); expect(await page.evaluate(() => window.encendida)).toBe(1);
    await page.goBack(); await expect(v).toHaveCount(0); expect(await page.evaluate(() => window.encendida)).toBe(0);
    await page.evaluate(() => window.abrirEscaner()); await expect(v.locator('video')).toBeVisible(); await page.evaluate(() => switchTab('mapa')); await page.evaluate(() => window.cerrarEscaner()); expect(await page.evaluate(() => window.encendida)).toBe(0);
  });

  test('con el lector del teléfono se elige el código más centrado; en Nueva instalación, el equipo queda elegido', async ({ page }) => {
    await camaraSimulada(page); await page.addInitScript(() => { window.BarcodeDetector = class { static async getSupportedFormats() { return ['code_128', 'code_39', 'qr_code']; } async detect(c) { const r = (rawValue, x) => ({ rawValue, boundingBox: { x, y: c.height / 2 - 10, width: 20, height: 20 } }); return window.leeTelefono ? [r('900451', 0), r('900458', c.width / 2 - 10)] : []; } }; });
    app = await abrirApp(page, { datos }); await cerrarAlerta(page); await page.evaluate(() => window.newInstallFromDash()); await page.getByRole('button', { name: 'Elegir del inventario' }).click();
    // La búsqueda del selector ahora también encuentra por viñeta
    await page.locator('#sel-search').fill('900458'); await expect(page.locator('.hoja-lista .hoja-fila')).toHaveCount(1); await page.locator('.modal').getByTitle('Escanear la viñeta').click(); const v = page.getByRole('dialog', { name: 'Escanear equipo' }); await expect(v.locator('video')).toBeVisible();
    await page.evaluate(() => { window.leeTelefono = true; }); await expect(v.locator('.esc-eq')).toContainText('SN-112'); await v.getByRole('button', { name: 'Elegir para esta instalación' }).click(); await expect(page.locator('.inst-eq')).toContainText('SN-112'); await expect(page.locator('.modal')).toHaveCount(0);
  });
});

test('en la compu: con un lector de mano, que escribe y da Enter', async ({ page }) => {
  const foto = fotos(page); await camaraSimulada(page); await page.setViewportSize({ width: 1360, height: 860 }); app = await abrirApp(page, { datos }); await cerrarAlerta(page); await page.evaluate(() => { switchTab('inventario'); window.setInvArea(''); });
  await foto('equipos-pc'); await page.getByTitle('Escanear la viñeta').click(); const v = page.getByRole('dialog', { name: 'Escanear equipo' }); await expect(v.getByLabel('Viñeta o serie')).toBeFocused(); expect(await page.evaluate(() => window.encendida)).toBe(0);
  await page.keyboard.type('900458'); await page.keyboard.press('Enter'); await expect(v.locator('.esc-eq')).toContainText('SN-112'); await expect(v.getByLabel('Viñeta o serie')).toBeFocused(); await expect(v.getByLabel('Viñeta o serie')).toHaveValue(''); await page.keyboard.type('SN 105'); await page.keyboard.press('Enter'); await expect(v.locator('.esc-eq')).toContainText('Viñeta 900451'); await page.keyboard.type('900458'); await page.keyboard.press('Enter'); await expect(v.locator('.esc-eq')).toContainText('SN-112'); await foto('escanear-pc'); await v.getByRole('button', { name: 'Instalar' }).click(); await expect(page.locator('.inst-eq')).toContainText('SN-112');
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { switchTab('inventario'); }); await foto('equipos-cel');
});
