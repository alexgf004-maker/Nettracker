// Lo que por lógica ya se hizo: sin subir la medición y sin la inspección no se puede hacer el informe, así que con el memo
// hecho (o el caso más adelante) no se piden ni salen atrasadas, aunque nadie las haya registrado. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const DT = { analisisReclamo: { fecha: '2026-06-16', por: 'P', resultado: { tension: { estado: 'DENTRO DE TOLERANCIA', febNoPer: 0 }, flicker: 'NO CUMPLE' } } };
const inst = caso => ({ serie: 'SN-9', modelo: '', lugar: 'X', caso, fechaInstalacion: '2026-06-06', fechaRetiro: '2026-06-14', retirado: true, fechaRetiroReal: '2026-06-14', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaRegistro: '2026-06-06', ...DT });
const re = (n, mas = {}) => ({ codigo: `RE162026${n}`, nombre: `USUARIO ${n}`, area: 'CPT BT', recibido: '2026-06-05', lat: 13.6, lng: -89.2, ...mas });
const memo = { estudio: { memo: { codigo: 'CPT I-901-2026' } } };
const casos = {
  'RE-62026901': re(901), // nada registrado: sí falta subirla y la inspección
  'RE-62026902': re(902, memo), // con el memo hecho: solo falta entregar el informe
  'RE-62026903': re(903, { ...memo, ft: { solucion: { estado: 'Avances de obra' } } }), // en obra: el informe también se entregó
  'RE-62026904': re(904, { ft: { solucion: { estado: 'Elaboración de informe' } } }), // se está haciendo el informe
  'RE-62026905': re(905, { ft: { solucion: { hitos: { inspeccion: { fecha: '2026-06-20', por: 'P' } } } } }), // la inspección sola no dice que se subió
  'RE-62026906': re(906, { ftExterno: null, estudio: { memo: { codigo: 'CPT I-906-2026', apartado: true } } }), // solo tiene el código apartado
};
const abrir = async page => {
  await page.setViewportSize({ width: 384, height: 832 });
  app = await abrirApp(page, { datos: { ...fixture, campanas: {}, reclamos: casos, analizadores: Object.fromEntries(Object.values(casos).map((c, i) => [`a${i}`, inst(c.codigo)])) } }); await cerrarAlerta(page); await page.evaluate(() => setAreaFiltro('CPT BT'));
};

test('Con el memo hecho o el caso más adelante no se pide subir la medición ni la inspección', async ({ page }) => {
  await abrir(page); const r = await page.evaluate(async () => {
    const { state } = await import('/js/state.js'); const { listaExpedientes, conPlazoVencido } = await import('/js/domain/expedientes.js'); const { filasControl, reclamosControl } = await import('/js/domain/control.js'); const l = listaExpedientes(state.reclamos, state.records, '2026-09-23');
    return Object.fromEntries(filasControl(reclamosControl(l, '2026-09-23'), '2026-09-23').map(f => [f.x.codigo.slice(-3), [f.avisos.map(a => a.k).filter(k => k !== 'usuario').join(' '), f.estado, conPlazoVencido(l.find(e => e.id === f.x.id), '2026-09-23'), l.find(e => e.id === f.x.id).resumen.estado]]));
  });
  expect(r).toEqual({ 901: ['subida inspeccion', 'Inspección', true, 'abierto'], 902: ['informe', 'Elaboración de informe', true, 'abierto'], 903: ['', 'Avances de obra', false, 'abierto'], 904: ['informe', 'Elaboración de informe', true, 'abierto'],
    905: ['subida informe', 'Elaboración de informe', true, 'abierto'], 906: ['subida inspeccion', 'Inspección', true, 'abierto'] });
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-62026903'); }); const p = k => page.locator(`[data-paso=${k}]`);
  for (const k of ['subida', 'inspeccion', 'informe']) { await expect(p(k)).toHaveClass(/ ok/); await expect(p(k)).toContainText('Ya se hizo, sin fecha registrada'); await expect(p(k).getByRole('button')).toHaveCount(0); }
  await expect(page.locator('.cft-p.act')).toHaveCount(0); await expect(page.locator('.cft-plazo')).not.toContainText(/atrasad/); await page.waitForTimeout(700); await p('analizado').evaluate(e => e.scrollIntoView({ block: 'start' })); if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/supuesto.png` });
  await page.evaluate(() => abrirExpediente('RE-62026902')); await expect(page.locator('.cft-sigue h2')).toHaveText('Entregar el informe'); await expect(p('estudio')).toHaveClass(/ ok/);
});
