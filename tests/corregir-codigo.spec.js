// Corregir el código de un reclamo creado con uno equivocado (domain/corregir-codigo.js): se muda todo lo que cuelga del
// expediente, se avisa si el código ya existe y, si algo falla a la mitad, no cambia nada. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const VIEJO = 'RE-92026700'; const NUEVO = 'RE-92026770';
const expediente = { codigo: 'RE192026700', nombre: 'USUARIO INVENTADO', nc: '900700', area: 'CPT BT', recibido: '2026-08-01', corte: 'DS-7000', creado: { fecha: '2026-08-01', por: 'David García' },
  inspeccion: { fecha: '2026-08-12', observaciones: 'Visita del RE192026700' },
  estudio: { puntos: { p1: { nombre: 'Usuario', archivo: 'RE192026700.TXT' } }, fotos: { items: { f1: { orden: 1 } } }, memo: { codigo: 'CPT I-070-2026', asunto: 'Reclamo RE192026700 y no el RE1920267001', descargado: { fecha: '2026-08-20' } } },
  ft: { remedicion: { codigo: 'RE292026700' }, remediciones: { RE392026700: { fecha: '2026-09-01' } } } };
const inst = (caso, serie, mas = {}) => ({ caso, serie, lugar: 'USUARIO INVENTADO', fechaInstalacion: '2026-08-03', fechaRetiro: '2026-08-11', retirado: true, area: 'CPT BT', ...mas });
const datos = () => ({ ...fixture, campanas: {}, reclamos: { [VIEJO]: expediente, 'RE-92026555': { codigo: 'RE192026555', nombre: 'OTRO INVENTADO', area: 'CPT BT', recibido: '2026-08-01' } },
  analizadores: { i1: inst('RE192026700', 'INV-01', { equipoId: 'q1' }), i2: inst('RE292026700', 'INV-02', { fechaInstalacion: '2026-09-02' }), i3: inst('DS-7000', 'INV-03', { reclamo: { id: VIEJO, n: 1, punto: 'DS' } }), i4: inst('RE192026770', 'INV-04'), i5: inst('RE1920267001', 'INV-05') },
  equipos: { q1: { serie: 'INV-01', modelo: 'X', area: 'CPT BT', movimientos: [{ tipo: 'prestamo', a: 'Campos y Servicios', fecha: '2026-08-02', nota: 'Asignación carga masiva - Caso #RE192026700' }] } },
  archivosEstudio: { reclamo: { [VIEJO]: { p1: { gz: 'AAA' } } } }, fotosEstudio: { reclamo: { [VIEJO]: { f1: { src: 'data:x' } } } }, archivosRemedicion: { reclamo: { [VIEJO]: { gz: 'BBB' } } },
  levantamientos: { l1: { nombre: 'Red RE192026700', referencia: 'RE192026700' }, l2: { nombre: 'Otra', referencia: 'RE192026555' } }, dibujos: { d1: { nombre: 'Red RE192026700', referencia: 'RE192026700' } }, dibujosDatos: { d1: { datos: '{"lamina":{"proyecto":"RE192026700"}}' } },
  config: { memoBT: { codigos: { 2026: { n070: { que: 'memo', casos: { [`reclamo~${VIEJO}`]: { codigo: 'RE192026700', nombre: 'USUARIO INVENTADO' } } } } } } } });
const abrir = async (page, d = datos()) => { app = await abrirApp(page, { datos: d }); await page.evaluate(id => { irAReclamo(id); setExpedienteVista('datos'); }, VIEJO); };
const base = page => page.evaluate(() => JSON.parse(JSON.stringify(window.__DB__)));
const foto = async (page, n) => { if (process.env.FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); } };

for (const [w, h] of [[384, 832], [1366, 860]]) test(`Se muda todo al código correcto (${w})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await abrir(page);
  await expect(page.locator('.exped-cod')).toContainText('RE192026700'); await foto(page, `cc-datos-${w}`);
  await page.getByRole('button', { name: 'Corregir código' }).click(); const v = page.locator('.cc'); const guardar = v.getByRole('button', { name: 'Corregir código' });
  await expect(guardar).toBeDisabled(); await page.locator('#cc-codigo').pressSequentially('re1 92026770');
  await expect(v.locator('.cc-f')).toHaveCount(6); await expect(v).toContainText('Se pasa completo: datos, inspección, estudio, memo y seguimiento FT'); await expect(v).toContainText('1 instalación que ya tenía el código correcto');
  await expect(v).toContainText('bájalo de nuevo'); await expect(v).not.toContainText('INV-05'); await foto(page, `cc-ventana-${w}`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await guardar.click(); await expect(v).toHaveCount(0); await expect(page.locator('.exped-cod')).toContainText('RE192026770');
  await expect(page.locator('.exped')).toContainText('Antes tenía el código RE192026700; corregido el 23/09/2026 por David García');
  const b = await base(page); const e = b.reclamos[NUEVO]; const { codigosAntes, ...resto } = e;
  expect(Object.keys(b.reclamos).sort()).toEqual(['RE-92026555', NUEVO].sort()); expect(Object.keys(codigosAntes)).toEqual(['RE192026700']);
  // Nada se pierde: es el mismo expediente con el código cambiado, y lo parecido (otro reclamo) queda igual
  expect(resto).toEqual(JSON.parse(JSON.stringify(expediente).replace(/(RE\d)92026700(?!\d)/g, (_, n) => n + '92026770'))); expect(e.estudio.memo.asunto).toBe('Reclamo RE192026770 y no el RE1920267001');
  expect(e.ft.remedicion.codigo).toBe('RE292026770'); expect(Object.keys(e.ft.remediciones)).toEqual(['RE392026770']);
  expect(Object.values(b.analizadores).map(x => x.caso)).toEqual(['RE192026770', 'RE292026770', 'DS-7000', 'RE192026770', 'RE1920267001']); expect(b.analizadores.i3.reclamo).toEqual({ id: NUEVO, n: 1, punto: 'DS' });
  for (const [n, x] of [['archivosEstudio', { p1: { gz: 'AAA' } }], ['fotosEstudio', { f1: { src: 'data:x' } }], ['archivosRemedicion', { gz: 'BBB' }]]) expect(b[n].reclamo).toEqual({ [NUEVO]: x });
  expect([b.levantamientos.l1, b.levantamientos.l2.referencia, b.dibujos.d1.referencia, b.dibujosDatos.d1.datos]).toEqual([{ nombre: 'Red RE192026770', referencia: 'RE192026770' }, 'RE192026555', 'RE192026770', '{"lamina":{"proyecto":"RE192026770"}}']);
  expect(b.config.memoBT.codigos[2026].n070.casos).toEqual({ [`reclamo~${NUEVO}`]: { codigo: 'RE192026770', nombre: 'USUARIO INVENTADO' } }); expect(b.equipos.q1.movimientos[0].nota).toContain('#RE192026770');
  expect((await page.evaluate(() => window.__CAMBIOS__)).at(-1)).toMatchObject({ ruta: `reclamos/${NUEVO}`, texto: 'codigo: RE192026770, antes: RE192026700' });
});

test('No se mezclan dos reclamos y una instalación se puede dejar', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page); await page.evaluate(id => abrirCorregirCodigo(id), VIEJO);
  const v = page.locator('.cc'); const campo = page.locator('#cc-codigo'); const guardar = v.getByRole('button', { name: 'Corregir código' });
  for (const [t, error] of [['RE192026555', 'Ya hay un reclamo con ese código: RE192026555, OTRO INVENTADO'], ['CR192026700', 'El código va así'], ['RE192026700', 'Es el mismo código que ya tiene']]) { await campo.fill(t); await expect(v.locator('.cc-mal')).toContainText(error); await expect(guardar).toBeDisabled(); }
  await campo.fill('RE192026770'); await v.locator('.cc-m', { hasText: 'INV-02' }).locator('input').uncheck(); await guardar.click(); await expect(v).toHaveCount(0);
  const b = await base(page); expect([b.analizadores.i1.caso, b.analizadores.i2.caso]).toEqual(['RE192026770', 'RE292026700']);
});

test('Si se corta copiando los archivos o no hay señal, no cambia nada', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await abrir(page); const antes = await base(page);
  await page.evaluate(id => { window.__DENEGAR__ = ['fotosEstudio']; abrirCorregirCodigo(id); setCodigoCorrecto('RE192026770'); }, VIEJO); const guardar = page.locator('.cc').getByRole('button', { name: 'Corregir código' });
  await guardar.click(); await expect(page.locator('body')).toContainText('No se cambió nada'); await expect(guardar).toBeEnabled();
  let b = await base(page); for (const n of ['reclamos', 'analizadores', 'fotosEstudio', 'levantamientos', 'config']) expect(b[n]).toEqual(antes[n]); expect(b.archivosEstudio.reclamo[VIEJO]).toEqual(antes.archivosEstudio.reclamo[VIEJO]);
  await page.evaluate(() => { window.__DENEGAR__ = []; window.__CONECTAR__(false); }); await guardar.click(); await expect(page.locator('body')).toContainText('hace falta señal');
  await page.evaluate(() => window.__CONECTAR__(true)); await guardar.click(); await expect(page.locator('.cc')).toHaveCount(0); b = await base(page); expect(Object.keys(b.archivosEstudio.reclamo)).toEqual([NUEVO]); expect(b.reclamos[NUEVO].codigo).toBe('RE192026770');
  app.errores = app.errores.filter(x => !/PERMISSION_DENIED/.test(x));
});

test('Si solo estaba mal el número de medición, cambia el código y nada se muda', async ({ page }) => {
  await abrir(page); await page.evaluate(id => { abrirCorregirCodigo(id); setCodigoCorrecto('RE292026700'); }, VIEJO); await expect(page.locator('.cc')).toContainText('Solo cambia el código del expediente');
  await page.locator('.cc').getByRole('button', { name: 'Corregir código' }).click(); await expect(page.locator('.cc')).toHaveCount(0);
  const b = await base(page); expect(b.reclamos[VIEJO].codigo).toBe('RE292026700'); expect(b.analizadores.i1.caso).toBe('RE192026700');
});
