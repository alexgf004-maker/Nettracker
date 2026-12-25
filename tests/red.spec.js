// Historial de la red: la solicitud de un alimentador en Word. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta } = require('./helpers');
const { fixture } = require('./fixture');

const fotos = page => async n => { if (process.env.FOTOS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); } };
const caso = (codigo, nc, ct, al, feb, arreglo, extra = {}) => ({ codigo, nombre: `USUARIO ${nc}`, nc, ct, alimentador: al, tipo: 'CR', resultado: { medicion: 'valida', tolerancia: feb > 5 ? 'fuera' : 'dentro', febNoPer: feb }, ft: { ...(extra.estudio ? { estudio: extra.estudio } : {}), solucion: { ...(arreglo ? { arreglo } : {}), hitos: extra.hitos || {} } } });
const temporal = (hecho, pendiente, nota = null) => ({ tipo: 'temporal', hecho, pendiente, porque: 'costo', nota, fecha: '2026-04-10', por: 'David García' }); const ya = f => ({ ejecutado: { fecha: f, por: 'David García' } });
const camp = (mes, casos, area = 'CPT BT') => ({ mes, anio: 2026, area, casos: Object.fromEntries(casos.map(c => [c.codigo, c])) });
const estudio = (kva, de, a) => ({ puntos: { p1: { rol: 'transformador', kva } }, tap: { actual: de }, cierre: { tapFinal: a } });
const campanas = {
  'BT-2026-03': camp(3, [caso('CR1O2026301', '900001', 'DS900107', 'AL901-23000', 8.2, temporal(['fase'], ['red', 'kva'], 'Red en #4, conviene #1/0'), { hitos: ya('2026-04-02') }), caso('CR1O2026302', '900004', 'DS900233', 'AL901', 6.4, temporal(['tap'], ['primario']), { hitos: ya('2026-04-02'), estudio: estudio(50, '3', 'TAP 4') }),
    caso('CR1O2026303', '900005', 'DS900318', 'AL901-23000', 5.9, temporal(['tap'], ['otro'], 'Podar cerca del poste.'), { hitos: ya('2026-04-02'), estudio: estudio(25, '2', '4') })]),
  'BT-2026-05': camp(5, [caso('CR1O2026501', '900003', 'DS900107', 'AL901', 7.1, null, { hitos: ya('2026-06-02') }), caso('CR1O2026502', '900006', 'DS900041', 'AL901', 6.1, { tipo: 'fondo', hecho: ['trafo', 'tap'], fecha: '2026-06-01', por: 'David García' }, { hitos: ya('2026-06-01') }), caso('CR1O2026503', '900007', 'DS900107', 'AL901', 1.2, null)]),
  'BT-2026-08': camp(8, [caso('CR1O2026801', '900008', 'DS900233', 'AL901', 9.4, null), caso('CR1O2026802', '900009', '', 'AL901', 6.6, null), caso('CR1O2026803', '900010', 'DS900500', 'AL902', 6.6, null)]),
};
const reclamos = { 'RE-92026905': { codigo: 'RE192026905', nombre: 'USUARIO B', nc: '900002', ct: 'DS900107', alimentador: 'AL901', area: 'CPT BT', recibido: '2026-07-05', motivo: 'Bajo voltaje' } };
const notasRed = { AL901: { n1: { texto: 'Baja tensión al final de la línea', fecha: '2026-05-02', por: 'David García' } }, DS900107: { n2: { texto: 'Poste inclinado.', fecha: '2026-05-02', por: 'David García' } } };
let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const abrir = async (page, datos = {}) => {
  app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos, notasRed, ...datos } }); await cerrarAlerta(page);
  await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'todas'; switchTab('red'); setVistaRed('al'); });
};
// Nada se sale de la ventana, ni a lo ancho en ningún tamaño
const dentro = async page => { const antes = page.viewportSize(); for (const width of [340, 390, 768, 1024, 1360]) { await page.setViewportSize({ width, height: antes.height }); await expect.poll(() => page.evaluate(() => { const m = document.querySelector('.modal.sol').getBoundingClientRect(); return [...document.querySelectorAll('.modal.sol *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > m.right - 10 || r.left < m.left + 10); }).map(e => e.outerHTML.slice(0, 80)); }), `a ${width}`).toEqual([]); } await page.setViewportSize(antes); };
// Texto del Word que se bajó (el .docx es un ZIP): sin etiquetas, un renglón por párrafo
const escucharWord = page => page.evaluate(() => { const crear = URL.createObjectURL; URL.createObjectURL = b => { window.__WORD__ = b; return crear.call(URL, b); }; });
const leerWord = page => page.evaluate(async () => {
  const zip = XLSX.CFB.read(new Uint8Array(await window.__WORD__.arrayBuffer()), { type: 'array' }); const de = n => new TextDecoder().decode(zip.FileIndex[zip.FullPaths.findIndex(p => p.endsWith(n))].content);
  const doc = de('word/document.xml'); const mal = new DOMParser().parseFromString(doc, 'text/xml').querySelector('parsererror');
  return { mal: !!mal, texto: doc.replace(/<w:tab\/>/g, ' ').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').split('\n').map(x => x.trim()).filter(Boolean), pie: de('word/footer1.xml').replace(/<[^>]+>/g, '') };
});

test('solicitud del alimentador: lo que hay en el historial se vuelve un memo que se revisa, se baja en Word y queda anotado', async ({ page }) => {
  const foto = fotos(page); await page.setViewportSize({ width: 390, height: 844 }); await abrir(page);
  await page.locator('.hred-f', { hasText: 'AL901' }).click(); await foto('sol-ficha'); await page.getByRole('button', { name: 'Hacer la solicitud en Word' }).click();
  const v = page.getByRole('dialog', { name: 'Solicitud del alimentador AL901' }); await expect(v.getByLabel('Asunto')).toHaveValue('Revisión del primario del alimentador AL901'); await foto('sol-cel');
  await dentro(page);
  // Solo hechos: cuántos, de qué, en cuántos transformadores, y que después del TAP volvió a salir otro
  await expect(v.getByLabel('Texto')).toHaveValue(['Entre marzo y agosto de 2026 se atendieron 8 casos (7 de campaña y 1 reclamo) en 4 transformadores del alimentador AL901; 7 resultaron fuera de tolerancia. De 1 caso no se tiene anotado el transformador.',
    'En 3 transformadores ya se reguló el TAP y en 1 volvió a salir otro caso después. En 1 transformador quedó pendiente revisar el primario.', 'Quedaron trabajos pendientes en 2 transformadores, que se detallan en la tabla.'].join('\n'));
  await expect(v.getByLabel('Se solicita')).toHaveValue(['Verificar el voltaje del primario del alimentador AL901 en el tramo que alimenta a los transformadores DS900233, DS900318 y DS900041.', 'Programar los trabajos pendientes de cada transformador, según la tabla.', 'Informar la fecha prevista, para programar la medición siguiente.'].join('\n'));
  const filas = v.locator('.sol-tabla > div'); await expect(filas).toHaveCount(5);
  await expect(filas.filter({ hasText: 'DS900233' })).toHaveText('DS900233, 50 kVA2 FTSe hizo: TAP de 3 a 4. Falta: revisar el primario.'); await expect(filas.filter({ hasText: 'DS900318' })).toContainText('TAP de 2 a 4. Falta: podar cerca del poste.');
  await expect(filas.filter({ hasText: 'DS900107' })).toContainText('2 FT, 1 reclamoSe hizo: cambio de fase. Falta: recalibrar la red y repotenciar.'); await expect(filas.filter({ hasText: 'DS900041' })).toContainText('TAP regulado y cambio de transformador. Falta: nada.');
  await expect(filas.last()).toHaveText('Sin transformador anotado1 FTSe hizo: sin anotar. Falta: en proceso.'); await expect(v).toContainText('se llena en cada caso');
  // Lo conocido es interno: no va si no se marca
  await expect(v.getByLabel('Incluir los 2 problemas conocidos')).not.toBeChecked(); await escucharWord(page);
  await v.getByLabel('Para', { exact: true }).fill('UNIDAD DE REDES'); await v.getByLabel('Se solicita').fill('1. Verificar el voltaje del primario.\n\n- Informar la fecha.'); await v.getByText('Número de memo, área y firmas').click(); await v.getByLabel('Número de memo').fill('CPT I 045-2026'); await v.getByLabel('Revisó').fill('REVISIÓN DE PRUEBA');
  await v.getByRole('button', { name: 'Descargar en Word' }).click(); await expect(page.locator('.toast')).toHaveText('Solicitud descargada en Word. Quedó anotada en el AL901'); await expect(page.getByRole('dialog')).toHaveCount(0);
  const w = await leerWord(page); expect(w.mal).toBe(false); const t = w.texto; expect(t.slice(0, 12)).toEqual(['MEMORANDO', 'CPT I 045-2026', 'DE', 'CPT BT', 'FECHA', '23 de septiembre del 2026', 'PARA', 'UNIDAD DE REDES', 'ALIMENTADOR', 'AL901', 'ASUNTO', 'Revisión del primario del alimentador AL901']);
  expect(t.join('\n')).toContain('Se solicita\n1. Verificar el voltaje del primario.\n2. Informar la fecha.\nAtentamente,\nDavid García\nElaboró\nREVISIÓN DE PRUEBA\nRevisó'); expect(t.join(' ')).not.toMatch(/Baja tensión|Poste inclinado|conviene #1\/0|Costo/); expect(w.pie).toContain('CPT I 045-2026 · AL901');
  expect(t.slice(t.indexOf('Transformador'), t.indexOf('Transformador') + 8)).toEqual(['Transformador', 'Casos', 'Qué se hizo', 'Qué falta', 'DS900107', '2 FT, 1 reclamo', 'Cambio de fase', 'Recalibrar la red y repotenciar']);
  // Queda anotado una sola vez y la siguiente lo menciona; quién la recibe y revisa ya sale escrito
  const nota = page.locator('.hred-nota', { hasText: 'Solicitado el 23/09/2026: Revisión del primario del alimentador AL901, a UNIDAD DE REDES (CPT I 045-2026)' }); await expect(nota).toHaveCount(1);
  await page.getByRole('button', { name: 'Hacer la solicitud en Word' }).click(); await expect(v.getByLabel('Para', { exact: true })).toHaveValue('UNIDAD DE REDES'); await expect(v.getByLabel('Texto')).toHaveValue(/Ya se había hecho una solicitud el 23\/09\/2026 \(Revisión del primario del alimentador AL901\)\.$/);
  await v.getByLabel('Incluir los 2 problemas conocidos').check(); await v.getByRole('button', { name: 'Descargar en Word' }).click(); await expect(page.locator('.toast')).toHaveText('Solicitud descargada en Word'); await expect(nota).toHaveCount(1);
  expect((await leerWord(page)).texto).toContain('De este alimentador ya se conoce lo siguiente: Baja tensión al final de la línea. DS900107: Poste inclinado.');
});

test('solicitud del alimentador: en la compu, a dos columnas; un solo caso, sin nada pendiente y con lo que se escriba', async ({ page }) => {
  const foto = fotos(page); await page.setViewportSize({ width: 1360, height: 900 }); await abrir(page); await page.locator('.hred-f', { hasText: 'AL901' }).click(); await page.getByRole('button', { name: 'Hacer la solicitud en Word' }).click(); await foto('sol-pc');
  await dentro(page); const cols = await page.locator('.sol-dos > .cft-form').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().left))); expect(cols[1]).toBeGreaterThan(cols[0] + 300); await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('.hred-f', { hasText: 'AL902' }).click(); await page.getByRole('button', { name: 'Hacer la solicitud en Word' }).click(); const v = page.getByRole('dialog');
  await expect(v.getByLabel('Texto')).toHaveValue('En agosto de 2026 se atendió 1 caso de campaña en el transformador DS900500 del alimentador AL902; resultó fuera de tolerancia.'); await expect(v.getByLabel('Se solicita')).toHaveValue('Verificar el voltaje del primario del alimentador AL902.\nInformar la fecha prevista, para programar la medición siguiente.');
  await expect(v.getByText('Incluir')).toHaveCount(0); await v.getByLabel('Texto').fill('  '); await v.getByRole('button', { name: 'Descargar en Word' }).click(); await expect(page.locator('.toast')).toHaveText('Escribe el texto de la solicitud');
  // Sin "Para" queda marcado para completar; sin la marca, no se anota nada
  await v.getByLabel('Texto').fill('Se pide revisar.'); await v.getByLabel('Anotar en el AL902 que se solicitó').uncheck(); await escucharWord(page); await v.getByRole('button', { name: 'Descargar en Word' }).click(); await expect(page.locator('.toast')).toHaveText('Solicitud descargada en Word');
  const w = await leerWord(page); expect(w.texto.slice(0, 11)).toEqual(['MEMORANDO', 'DE', 'CPT BT', 'FECHA', '23 de septiembre del 2026', 'PARA', '[completar]', 'ALIMENTADOR', 'AL902', 'ASUNTO', 'Revisión del primario del alimentador AL902']); expect(w.pie).toContain('Alimentador AL902'); expect(await page.evaluate(() => window.__DB__.notasRed.AL902 ?? null)).toBeNull();
});
