// Lo que el MCI dice en el estado y en el comentario, y cómo queda el caso en Control de casos. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const CAB = ['COD SIGET', 'COD CPT', 'TIPO DE CASO', 'ESTADO', 'CLIENTE', 'DIRECCION', 'COMENTARIO DEL ESTADO', 'FECHA EN QUE INICIA EL CASO'];
const CG = ['NÚMERO SIGET', 'NOMBRE', 'INICIO DE CASO', 'TIPO DE TRABAJO', 'FECHA CIERRE', 'FECHA ENVÍO DE INFORME', 'FECHA DE APROBACIÓN DE INFORME', 'FECHA DE SOLICITUD DE EJECUCIÓN', '#PTTO'];
// [código, estado, comentario, trabajo en el control, aprobado, ejecución pedida, presupuesto]
const CASOS = [
  ['CR182026901', 'ELABORACIÓN DE PTTO', 'PTTO solicitado el 7/09. Informe elaborado 24/08', 'MENOR', '01/09/2026'], ['CR182026902', 'GENERAR RI', 'Informe aprobado 18/9.', '', '18/09/2026'],
  ['CR182026903', 'GESTIÓN EJECUCIÓN', 'Ya está en FNE. PTTO solicitado 30/8', 'MAYOR', '01/09/2026', '10/09/2026', '01-2026/901'], ['CR182026904', 'GESTIÓN EJECUCIÓN', 'Ejecución solicitada 7/9. Agregar a FNE.', 'MENOR', '01/09/2026', '07/09/2026'],
  ['CR182026905', 'ELABORACIÓN DE INFORME', 'Hacer informe de cierre con remedición DT instalada el 5/9.', '', ''], ['CR182026906', 'ELABORACIÓN DE INFORME', 'Informe CE. Inspección realizada el 5/9', '', ''],
  ['CR182026907', 'APROBACIÓN INFORME, DELSUR', 'Informe enviado 12/9. Otra cosa', '', ''],
];
const etapas = page => page.evaluate(() => { const o = {}; for (const k of [...document.querySelectorAll('.eta-caja button')].map(b => b.dataset.etapa)) { verEtapaControl(k); document.querySelectorAll('.eta-lista .ctl-fila').forEach(f => { o[f.dataset.codigo.slice(-3)] = [k, f.querySelector('.ctl-que').textContent]; }); } return o; });

test('Cada caso del MCI cae en la etapa que dicen su estado y su comentario', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos: { ...fixture, campanas: {}, reclamos: {}, analizadores: {} } }); await cerrarAlerta(page);
  await page.evaluate(async ([CAB, CG, CASOS]) => {
    const d = await import('/js/domain/traer-casos.js'); const { state } = await import('/js/state.js'); const firma = { fecha: '2026-09-23', por: 'P' };
    const mci = d.leerMCI({ orden: ['DATA AL 21-09-2026'], hojas: { 'DATA AL 21-09-2026': [CAB, ...CASOS.map(c => [c[0], '', 'FT', c[1], `USUARIO ${c[0].slice(-3)}`, '', c[2], '01/08/2026'])] } });
    const control = d.leerControlGeneral({ orden: ['FT'], hojas: { FT: [CG, ...CASOS.map(c => [c[0], `USUARIO ${c[0].slice(-3)}`, '01/08/2026', c[3], '', '', c[4], c[5] || '', c[6] || ''])] } });
    const plan = d.planTraerCasos(d.unirCasos(mci, control), { campanas: {}, reclamos: {}, archivo: 'x', firma, hoy: '2026-09-23' });
    const campanas = {}; Object.entries(plan.escribir).forEach(([r, v]) => { const p = r.split('/'); if (p[0] !== 'campanas') return; let o = campanas; p.slice(1, -1).forEach(k => { o = o[k] ||= {}; }); o[p.at(-1)] = v; }); Object.values(campanas).forEach(g => { g.area ||= 'CPT BT'; g.anio ||= 2026; g.mes ||= 8; });
    state.campanas = campanas; setAreaFiltro('CPT BT'); switchTab('control');
  }, [CAB, CG, CASOS]);
  expect(await etapas(page)).toEqual({ 901: ['ptto', expect.stringMatching(/Pedido el 7\/9|Va por el día/)], 902: ['fne', 'Falta la RI'], 903: ['ejecucion', 'En el FNE desde el 21/9, DELSUR no ha puesto fecha'], 904: ['fne', expect.stringMatching(/RI/)],
    905: ['subirRem', 'La remedición salió DT'], 906: ['informe', 'Según el MCI: Informe CE. Inspección realizada el 5/9'], 907: ['delsur', 'Según el MCI: Informe enviado 12/9'] });
});

test('Marcar un paso en un caso traído del Excel no lo regresa de estado', async ({ page }) => {
  app = await abrirApp(page); await cerrarAlerta(page); const r = await page.evaluate(async () => {
    const { estadoAutomatico } = await import('/js/domain/control.js'); const x = (paso, estado, trabajo, hitos) => estadoAutomatico({ tipo: 'campana', ft: { antes: { paso, estado }, solucion: { trabajo, hitos } } }); const p = { fecha: '2026-09-20', por: 'P' };
    return [x('memoAprobado', 'Elaboración de PTTO', 'mayor', {}), x('memoAprobado', 'Elaboración de PTTO', 'mayor', { pttoSolicitado: p }), x('memoAprobado', 'Elaboración de PTTO', 'mayor', { pttoRecibido: p }), x('inspeccion', 'Elaboración de informe', '', { memoFirmado: p }), x('pttoAprobado', 'Gestión de ejecución', 'mayor', { ejecSolicitada: p })];
  });
  expect(r).toEqual(['Elaboración de PTTO', 'Elaboración de PTTO', 'Aprobación de presupuesto', 'Elaboración de informe', 'Gestión de ejecución']);
});
