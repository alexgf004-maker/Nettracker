// Traer los casos del equipo desde el MCI y el Control general: qué se entiende de cada archivo, lo que se pregunta, lo que
// se guarda, cómo se ven los casos traídos y el deshacer. Todos los datos son inventados (tests/libros-traer.js)
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers'); const { mci, control } = require('./libros-traer');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const yaEsta = { codigo: 'CR182026917', codigoEnte: 'CR182026917', tipo: 'CR', nombre: 'YA ESTA EN LA APP', ct: 'DS900999', resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8.2, fecha: '2026-08-15' } };
const datos = { ...fixture, analizadores: {}, reclamos: {}, campanas: { '2026-08_CPT-BT': { anio: 2026, mes: 8, area: 'CPT BT', casos: { x17: yaEsta } } } };
const abrir = async (page, archivos = [mci, control], mas = {}) => {
  app = await abrirApp(page, { excel: true, datos: { ...datos, ...mas } }); await cerrarAlerta(page); await page.evaluate(async () => { const { state } = await import('/js/state.js'); state.areaFiltro = 'CPT BT'; await abrirTraerCasos(); });
  await page.setInputFiles('.tra input[type=file]', archivos);
};
const estado = page => page.evaluate(async () => { const { state } = await import('/js/state.js'); return { campanas: state.campanas, reclamos: state.reclamos }; });
const sinVacios = v => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sinVacios(x)]).filter(([, x]) => x !== null && !(typeof x === 'object' && !Object.keys(x).length))) : v); // en Firebase un nodo vacío no existe
const pregunta = (page, codigo) => page.locator('.tra-q').filter({ hasText: codigo });

test('Lee los dos archivos, une cada caso y pregunta solo lo que no cuadra', async ({ page }) => {
  await abrir(page, [mci]); await expect(page.locator('.tra-ok.si')).toHaveCount(1); await expect(page.locator('.tra-elegir')).toContainText('Elegir el Control general');
  await page.setInputFiles('.tra input[type=file]', control); await expect(page.locator('.tra .hero-kpi')).toHaveText(['6activos', '5cerrados, al historial', '1ya estaban, se completan', '6por decidir']);
  await expect(page.locator('.tra-q')).toHaveCount(5); await page.getByRole('button', { name: /^Ver (el otro|los otros)/ }).click();
  await expect(pregunta(page, 'CR152026901')).toContainText('Salió del MCI el 07/09/2026 (remidiendo) y el control no tiene fecha de cierre'); await expect(pregunta(page, 'CR152026901').locator('.active')).toHaveText('Falta cargarla');
  await expect(pregunta(page, 'CR162026913').locator('.active')).toHaveText('Falta cargarla'); await expect(pregunta(page, 'CR132026919').locator('.active')).toHaveText('No traerlo');
  await expect(pregunta(page, 'CR172026912').locator('.active')).toHaveText(['22/07/2026', 'CPT I-096']); await expect(pregunta(page, 'RE182026915').locator('.active')).toHaveText(['No se sabe', 'CPT I-095']);
  await expect(page.locator('.tra-g > .tra-f b')).toHaveText(['2 por cargar al sistema o mandar el cierre', '1 en avances de obra', '1 en gestión de ejecución', '1 en aprobación de informe DELSUR', '1 en elaboración de informe', '5 cerrados', '1 que ya estaba']);
  await expect(page.locator('.tra')).toContainText('No se traen: CR132026919, ELGD-90/2026, RE162026910-v.');
  // Elegir otra cosa cambia lo que va a entrar
  await pregunta(page, 'CR162026913').getByRole('button', { name: 'Ya se cargó' }).click(); await expect(page.locator('.tra .hero-kpi b')).toHaveText(['5', '6', '1', '6']);
  await page.setViewportSize({ width: 340, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('Guarda cada caso con lo que se sabe, sin cambiar lo que ya estaba', async ({ page }) => {
  await abrir(page); await page.getByRole('button', { name: 'Traer los 12 casos' }).click(); await expect(page.locator('.tra-listo')).toContainText('Entraron 6 activos y 5 cerrados, y se completó 1 que ya estaba');
  const { campanas, reclamos } = await estado(page);
  const obra = reclamos['RE-62026910']; expect(obra).toMatchObject({ codigo: 'RE162026910', area: 'CPT BT', corte: 'DS900100', recibido: '2026-06-05', ftExterno: { inicio: '2026-06-05' }, estudio: { memo: { codigo: 'CPT I-091-2026', traido: { de: 'Control de prueba.xlsx' } } } });
  expect(obra.ft).toMatchObject({ compensacionDiaria: 0.5, antes: { estado: 'Avances de obra', paso: 'ejecSolicitada', mci: 'AVANCES DE OBRA', trabajo: 'Reforma de la red secundaria' }, notas: [{ fecha: '2026-09-18', por: 'MCI', texto: 'Finaliza en octubre. Ejecución solicitada el 1/08.' }] });
  expect(obra.ft.solucion).toMatchObject({ trabajo: 'mayor', ri: '01-2026/95 RI00090095', hitos: { memoEnviado: { fecha: '2026-07-01', por: 'Control general' }, pttoAprobado: { fecha: '2026-07-28' }, ejecSolicitada: { fecha: '2026-08-01' }, ejecConfirmada: { programada: '2026-10-05' } } }); expect(obra.ft.solucion.hitos.ejecutado).toBeUndefined();
  // Cerrado: con su correo en la fecha del control; sin fecha, cerrado igual y sin inventarla
  expect(campanas['2026-03_CPT-BT']).toMatchObject({ anio: 2026, mes: 3, externa: true }); const c5 = campanas['2026-03_CPT-BT'].casos.CR132026905; expect(c5.ft.solucion.hitos).toMatchObject({ correoDT: { fecha: '2026-05-30' }, ejecutado: { fecha: '2026-05-20' } }); expect(c5.resultado).toMatchObject({ medicion: 'valida', tolerancia: 'fuera', origen: 'externo' }); expect(c5.resultado.febNoPer).toBeUndefined();
  const c2 = campanas['2026-04_CPT-BT'].casos.CR142026902; expect(c2.ft.remedicion.normalizado).toBe(true); expect(c2.ft.solucion.hitos?.correoDT).toBeUndefined(); expect(c2.ft.antes.estado).toBe('Finalizado');
  // Los que no son FT no entran como FT
  expect(reclamos['RE-82026916']).toMatchObject({ medidoAntes: { inicio: '2026-08-02', noProcede: true, informe: { fecha: '2026-09-01' } } }); expect(reclamos['RE-82026916'].ftExterno).toBeUndefined(); expect(reclamos['RE-82026915'].medidoAntes.informe).toBeUndefined(); expect(campanas['2026-03_CPT-BT'].casos.CR132026919).toBeUndefined();
  // El que ya estaba: solo lo vacío
  const ya = campanas['2026-08_CPT-BT'].casos.x17; expect(ya).toMatchObject({ ct: 'DS900999', nc: '900917', resultado: { febNoPer: 8.2, fecha: '2026-08-15' } }); expect(ya.externo).toBeUndefined(); expect(ya.ft.solucion.hitos.memoAprobado.fecha).toBe('2026-09-15'); expect(ya.ft.antes.estado).toBe('Gestión de ejecución');
  expect(await page.evaluate(() => window.__WRITES__.filter(w => /ultimos/.test(w[1])).map(w => [w[1], w[2]]))).toEqual([['config/memoBT/ultimos', { 2026: 98 }]]);
  // Traerlo otra vez no repite nada
  await page.evaluate(() => abrirTraerCasos()); await page.setInputFiles('.tra input[type=file]', [mci, control]); await expect(page.getByRole('button', { name: 'Ya está todo en la app' })).toBeDisabled();
});

test('Los casos traídos siguen desde donde iban', async ({ page }) => {
  await abrir(page); await page.getByRole('button', { name: 'Traer los 12 casos' }).click(); await expect(page.locator('.tra-listo')).toBeVisible();
  const v = await page.evaluate(async () => {
    const { state } = await import('/js/state.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { filasControl, tareaControl } = await import('/js/domain/control.js'); const { lineaCaso } = await import('/js/domain/linea-caso.js');
    return Object.fromEntries(filasControl(todosFT(state.campanas, state.reclamos, state.records, '2026-09-23'), '2026-09-23').map(f => [f.x.codigo, [f.estado, lineaCaso(f.x, '2026-09-23').sigue?.falta || '', f.x.dias, tareaControl(f).k]]));
  });
  expect(v).toEqual({
    RE162026910: ['Avances de obra', 'Ejecutar el trabajo', 110, 'dia90'], CR172026911: ['Gestión de ejecución', 'Solicitar la ejecución a INNOVA Construcción', 75, 'dia90'], CR172026912: ['Aprobación de informe DELSUR', 'Aprobación del memo por CPT DELSUR', 63, 'plazo'], CR182026917: ['Gestión de ejecución', 'Solicitar la ejecución a INNOVA Construcción', null, 'sin'],
    CR152026901: ['Remedición DT', 'Cargar la remedición al sistema CPT DELSUR', null, 'cierre'], CR162026913: ['Remedición DT', 'Cargar la remedición al sistema CPT DELSUR', null, 'cierre'], CR162026914: ['Finalizado', '', 83, 'cerrado'], CR142026902: ['Finalizado', '', null, 'cerrado'], CR132026905: ['Finalizado', '', 86, 'cerrado'],
  });
  // Control de casos: los que falta cerrar se ven como tarea; al marcarlo avanzan
  await page.evaluate(() => switchTab('control')); await expect(page.locator('.ctl-grupo[data-grupo=cierre] .ctl-fila')).toHaveCount(2); await expect(page.locator('.ctl-fila[data-codigo=CR162026913]')).toContainText('Falta cargarla');
  await page.evaluate(() => marcarHitoFT('2026-06_CPT-BT', 'CR162026913', 'remCargada')); await expect(page.locator('.ctl-fila[data-codigo=CR162026913]')).toContainText('Falta el correo');
  await page.evaluate(() => marcarHitoFT('2026-06_CPT-BT', 'CR162026913', 'correoDT')); await expect(page.locator('.ctl-grupo[data-grupo=cierre] .ctl-fila')).toHaveCount(1);
  // Al avanzar un paso manda lo de la app
  await page.evaluate(() => marcarHitoFT('2026-07_CPT-BT', 'CR172026912', 'memoAprobado')); await page.evaluate(() => abrirFT('2026-07_CPT-BT', 'CR172026912')); await expect(page.locator('#app')).toContainText('¿Necesita presupuesto?');
  await page.evaluate(() => abrirFT('reclamo', 'RE-62026910')); await expect(page.locator('#app')).toContainText('Antes de la app'); await page.evaluate(() => setFebAntes('reclamo', 'RE-62026910', '7,5')); expect((await estado(page)).reclamos['RE-62026910'].ftExterno.febNoPer).toBe(7.5);
  // El reclamo que no se sabe si es FT: se decide en su pantalla
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-82026915'); }); await expect(page.locator('.cft-sigue h2')).toHaveText('Entregar el informe'); await expect(page.locator('.cft-plazo .caso-pl')).toHaveText('Día 29Falta: informe'); await page.getByRole('button', { name: 'La medición salió fuera de tolerancia' }).click();
  await expect(page.locator('.cft-sigue h2')).not.toHaveText('Entregar el informe'); expect((await estado(page)).reclamos['RE-82026915']).toMatchObject({ ftExterno: { inicio: '2026-08-25' } });
  // Los demás no salen como pendientes de subir ni de mandar el resumen
  const pend = await page.evaluate(async () => { const { state } = await import('/js/state.js'); const { calcularPendientes } = await import('/js/domain/pendientes.js'); return calcularPendientes({ registros: state.records, campanasGuardadas: state.campanas, reclamos: state.reclamos, hoy: '2026-09-23' }).map(p => p.titulo); });
  expect(pend.filter(t => /Subir al sistema|Resumen punto/.test(t))).toEqual([]); expect(pend).toContain('Cargar al sistema la remedición de CR152026901');
});

test('El pronóstico no se cae con un inicio más adelante que hoy ni pide pasos hechos antes de la app', async ({ page }) => {
  app = await abrirApp(page, { datos }); const v = await page.evaluate(async () => { const { pronostico } = await import('/js/domain/pronostico.js'); const x = (inicio, ft) => ({ tipo: 'campana', area: 'CPT BT', inicio, limite: '2026-12-30', dias: 1, ft }); const r = () => ({ ejecutado: { dias: 5, n: 4 } });
    return [pronostico(x('2026-10-01', {}), r, '2026-09-23').pasos.length > 0, pronostico(x('2026-09-01', { antes: { paso: 'memoAprobado', estado: 'Gestión de ejecución' }, solucion: { trabajo: 'menor' } }), r, '2026-09-23').pasos.map(p => p.k)]; });
  expect(v).toEqual([true, ['ejecSolicitada', 'ejecutado']]);
});

test('Deshacer quita lo que entró y deja lo que ya se trabajó', async ({ page }) => {
  await abrir(page); await page.getByRole('button', { name: 'Traer los 12 casos' }).click(); await expect(page.locator('.tra-ultimo')).toContainText('12 casos traídos el 23/09/2026');
  await page.evaluate(() => marcarHitoFT('2026-07_CPT-BT', 'CR172026912', 'memoAprobado')); await page.evaluate(() => abrirTraerCasos()); await page.locator('.tra-ultimo').getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('.tra-ultimo')).toHaveCount(0);
  const { campanas, reclamos } = await estado(page); expect(Object.keys(reclamos || {})).toEqual([]); const quedan = Object.keys(campanas).filter(k => campanas[k].anio || Object.keys(campanas[k].casos || {}).length); expect(quedan.sort()).toEqual(['2026-07_CPT-BT', '2026-08_CPT-BT']); // en Firebase un nodo vacío ya no existe
  expect(Object.keys(campanas['2026-07_CPT-BT'].casos)).toEqual(['CR172026912']);
  expect(sinVacios(campanas['2026-08_CPT-BT'].casos.x17)).toEqual(yaEsta);
});

test('Se sueltan en cualquier pantalla y se avisa si no son esos archivos', async ({ page }) => {
  await abrir(page, [{ name: 'otro.xlsx', mimeType: mci.mimeType, buffer: Buffer.from('nada') }]); await expect(page.locator('.tra-ok.si')).toHaveCount(0);
  await page.evaluate(async l => { switchTab('dashboard'); const { recibirArchivos } = await import('/js/actions/archivos-recibidos.js'); await recibirArchivos(l.map(([n, b]) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n))); }, [mci, control].map(f => [f.name, f.buffer.toString('base64')]));
  await expect(page.locator('.rcb, .modal').first()).toContainText('Casos del equipo'); await expect(page.locator('.rcb, .modal').first()).toContainText('Con el MCI. Se ve todo antes de guardarlo');
});

// ── La medición original de los casos traídos ── TXT inventado, bifásico: 700 registros de 15 min desde el 11/07/2026
const f2 = x => String(x).padStart(2, '0');
const txt = v => {
  const enc = ['Fecha/Hora', 'U1 [V]', 'U2 [V]', 'U3 [V]', ...Array.from({ length: 70 }, (_, i) => 'C' + (i + 5))]; const filas = ['\ufeff' + enc.join(',')];
  for (let i = 0; i < 700; i++) { const d = new Date(Date.UTC(2026, 6, 11, 8, i * 15)); filas.push([`${f2(d.getUTCDate())}/${f2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${f2(d.getUTCHours())}:${f2(d.getUTCMinutes())}:00`, ...v(i), ...Array(70).fill('1')].join(',')); }
  return filas.join('\r\n');
};
const archivo = (name, texto) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(texto) });
const traerTodo = async page => { await abrir(page); await page.getByRole('button', { name: 'Traer los 12 casos' }).click(); await expect(page.locator('.tra-listo')).toBeVisible(); };
const casoFT = (page, clave, id) => page.evaluate(async ([c, i]) => { const { state } = await import('/js/state.js'); const { todosFT } = await import('/js/domain/expedientes.js'); const { estadoControl } = await import('/js/domain/control.js'); const x = todosFT(state.campanas, state.reclamos, state.records, '2026-09-23').find(y => y.clave === c && y.id === i); return x ? [x.inicio, x.limite, x.cerrado, estadoControl(x), x.caso.resultado.febNoPer, x.difiere || x.caso.resultado.difiere || ''] : null; }, [clave, id]);

test('A un CR traído se le sube su medición original: se completan los datos que el Excel no trae y sigue en su seguimiento', async ({ page }) => {
  const clave = '2026-07_CPT-BT'; const id = 'CR172026911'; await page.setViewportSize({ width: 384, height: 832 }); await traerTodo(page); const antes = await casoFT(page, clave, id);
  await page.evaluate(([c, i]) => abrirFT(c, i), [clave, id]); await page.getByRole('button', { name: 'Subir la medición' }).click();
  const subir = page.getByLabel('Subir el TXT de la medición'); await expect(page.locator('.cft-medicion')).toContainText('Todavía no está su TXT en la app');
  // Con otro nombre se pregunta si es de este caso
  await page.evaluate(() => { window.__PREG__ = []; window.confirm = t => { window.__PREG__.push(t); return true; }; });
  await subir.setInputFiles(archivo('descarga.TXT', txt(i => [i % 10 ? 120 : 131, 120, 0]))); const v = page.locator('.modal'); await expect(v).toContainText('Análisis de 1 medición');
  expect(await page.evaluate(() => window.__PREG__)).toEqual([`El archivo se llama descarga.TXT y el caso es ${id}. ¿Es la medición de este caso?`]);
  // Falta la instalación y la urbanidad: se avisa, no se pierde el FT y se ponen ahí mismo
  await expect(v).toContainText('Sigue en Seguimiento FT'); await expect(v).toContainText('Elige la instalación y si es urbano o rural'); await v.getByLabel(`Instalación de ${id}`).selectOption('2'); await v.getByLabel(`Urbanidad de ${id}`).selectOption('U');
  await expect(v.locator('[data-l=FebNoPer]')).toHaveText('10.00 %'); await expect(v).not.toContainText('Sigue en Seguimiento FT'); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await v.getByRole('button', { name: 'Guardar resultados' }).click(); await expect(page.locator('.cft-medicion')).toContainText('10 %'); await expect(page.locator('.cft-medicion')).toContainText('Ver gráficas y análisis completo');
  // El plazo sigue contando desde la fecha del control, aunque el TXT empiece un día después
  expect(await casoFT(page, clave, id)).toEqual([...antes.slice(0, 4), 10, '']); expect(antes[0]).toBe('2026-07-10'); expect(await page.evaluate(([c, i]) => !!window.__DB__.series[c][i].U, [clave, id])).toBe(true);
  // Un TXT que da DT no lo saca del seguimiento: lo dice
  await page.getByLabel('Cambiar el TXT').setInputFiles(archivo(`${id}.TXT`, txt(() => [120, 120, 0]))); await expect(v).toContainText('el TXT da dentro de tolerancia'); await v.getByRole('button', { name: 'Guardar resultados' }).click();
  await expect(page.locator('.cft-medicion')).toContainText('El TXT da dentro de tolerancia y el caso se lleva como FT'); expect(await casoFT(page, clave, id)).toEqual([...antes.slice(0, 4), 0, 'dentro']);
});

test('A un reclamo traído se le sube su medición original sin sacarlo de donde iba', async ({ page }) => {
  await traerTodo(page); const id = 'RE-62026910'; const antes = await casoFT(page, 'reclamo', id); const otros = () => page.evaluate(async () => { const { state } = await import('/js/state.js'); const { listaExpedientes } = await import('/js/domain/expedientes.js'); const { reclamosControl, estadoControl } = await import('/js/domain/control.js'); const { calcularPendientes } = await import('/js/domain/pendientes.js');
    const l = listaExpedientes(state.reclamos, state.records, '2026-09-23'); return { estados: l.map(e => [e.id, e.resumen.estado]), control: reclamosControl(l, '2026-09-23').map(x => [x.id, estadoControl(x)]), pend: calcularPendientes({ registros: state.records, campanasGuardadas: state.campanas, reclamos: state.reclamos, hoy: '2026-09-23' }).map(p => p.titulo).sort() }; });
  const como = await otros();
  const subir = async (texto, guardar = true) => {
    await page.locator('#mf-archivos').setInputFiles(archivo('medicion.TXT', texto)); await expect(page.locator('#mf-inicio')).toHaveValue('2026-07-11'); await page.getByRole('button', { name: 'Agregar y analizar' }).click();
    await expect.poll(() => page.evaluate(async () => { const { state } = await import('/js/state.js'); return !!state.analisisReclamo?.tension; })).toBe(true); if (guardar) await page.evaluate(() => guardarAnalisisReclamo());
  };
  await page.evaluate(i => abrirFT('reclamo', i), id); await page.getByRole('button', { name: 'Subir la medición' }).click(); await page.getByRole('button', { name: 'Subir el TXT de la medición' }).click(); await subir(txt(i => [i % 10 ? 120 : 131, 120, 0]), false);
  // Sin guardar el análisis todavía, el caso no se pierde ni cambia
  expect(await casoFT(page, 'reclamo', id)).toEqual(antes); expect(await otros()).toEqual(como);
  await page.evaluate(() => guardarAnalisisReclamo()); await expect.poll(() => casoFT(page, 'reclamo', id)).toEqual([...antes.slice(0, 4), 10, '']); expect(await otros()).toEqual(como);
  await page.evaluate(i => { switchTab('reclamos'); abrirExpediente(i); }, id); await expect(page.locator('[data-paso=analizado]')).toContainText('FebNoPer 10.00 %, fuera de tolerancia'); await expect(page.locator('[data-paso=analizado]').getByRole('button', { name: 'Ver análisis' })).toBeVisible();
  // El que se cerró como no procedente, desde su expediente: sigue cerrado y, si el TXT da FT, se dice
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-82026916'); }); await page.getByRole('button', { name: 'Subir el TXT de la medición' }).click(); await subir(txt(i => [i % 10 ? 120 : 131, 120, 0]));
  await expect.poll(otros).toEqual(como); expect(await casoFT(page, 'reclamo', 'RE-82026916')).toBeNull();
  await page.evaluate(() => { switchTab('reclamos'); abrirExpediente('RE-82026916'); }); await expect(page.locator('[data-paso=analizado]')).toContainText('El TXT da fuera de tolerancia y el reclamo no se lleva como FT');
  // Deshacer no deja sueltas las mediciones que ya se subieron
  await page.evaluate(() => abrirTraerCasos()); await page.locator('.tra-ultimo').getByRole('button', { name: 'Deshacer' }).click(); await expect(page.locator('.tra-ultimo')).toHaveCount(0);
  expect(Object.keys((await estado(page)).reclamos).sort()).toEqual(['RE-62026910', 'RE-82026916']);
});

test('La remedición original también se sube: CR abiertos, por cargar y cerrados, y RE sin reabrirlos', async ({ page }) => {
  await page.setViewportSize({ width: 384, height: 832 }); await traerTodo(page); await page.evaluate(() => { window.__PREG__ = []; window.confirm = t => { window.__PREG__.push(t); return true; }; });
  const mayo = '2026-05_CPT-BT'; const id = 'CR152026901'; const dt = txt(() => [120, 120, 0]); const antes = await casoFT(page, mayo, id); const cerrado = await casoFT(page, '2026-04_CPT-BT', 'CR142026902');
  // A la vista en su paso; la instalación y la urbanidad que faltan se eligen ahí y se calcula
  await page.evaluate(([c, i]) => abrirFT(c, i), [mayo, id]); const paso = page.locator('[data-paso=remedicion]'); await paso.getByLabel('Subir el TXT de la remedición').setInputFiles(archivo('CR252026901.TXT', dt));
  await expect(paso).toContainText('Para calcular el FebNoPer falta'); expect(await page.evaluate(() => window.__PREG__)).toEqual([]);
  await paso.getByLabel('Instalación').selectOption('2'); await expect(paso.getByLabel('Instalación')).toHaveCount(0); await paso.getByLabel('Urbanidad').selectOption('U'); await expect(paso.locator('.rem-datos')).toContainText('FebNoPer 0 % DT');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect((await casoFT(page, mayo, id)).slice(0, 4)).toEqual(antes.slice(0, 4));
  expect((await estado(page)).campanas[mayo].casos[id].ft.remedicion).toMatchObject({ codigo: 'CR252026901', fecha: '2026-07-11', normalizado: true, analisis: { tolerancia: 'dentro' } });
  // Otra remedición se guarda además de la que ya está, sin preguntar ni abrir el caso cerrado
  await paso.getByLabel('Subir otra remedición').setInputFiles(archivo('CR352026901.TXT', dt)); await expect(paso.locator('.rem-analisis')).toHaveCount(2); expect(await page.evaluate(() => window.__PREG__)).toEqual([]);
  expect((await estado(page)).campanas[mayo].casos[id].ft).toMatchObject({ remedicion: { codigo: 'CR352026901', normalizado: true }, remediciones: { CR252026901: { normalizado: true, analisis: { tolerancia: 'dentro' } } } });
  // Con "Subir archivos", la de un caso ya cerrado encuentra su caso
  const destino = () => page.evaluate(async () => { const { destinoTXT, contexto } = await import('/js/domain/archivos-recibidos.js'); const { state } = await import('/js/state.js'); const d = destinoTXT('CR242026902.TXT', contexto({ ...state, hoy: '2026-09-23' })); return [d.k, d.id]; });
  expect(await destino()).toEqual(['remedicion', 'CR142026902']); await page.evaluate(b => subirTXTRemedicionFT('2026-04_CPT-BT', 'CR142026902', [new File([b], 'CR242026902.TXT')]), dt); expect(await destino()).toEqual(['suelta', undefined]); expect(await casoFT(page, '2026-04_CPT-BT', 'CR142026902')).toEqual(cerrado);
  // Los reclamos: el cerrado sigue cerrado y no pide informe de una remedición vieja
  const ver = i => page.evaluate(async i => { const { state } = await import('/js/state.js'); const { listaExpedientes } = await import('/js/domain/expedientes.js'); const { recorridoExpediente } = await import('/js/domain/recorrido.js'); const e = listaExpedientes(state.reclamos, state.records, '2026-09-23').find(y => y.id === i); return [e.resumen.estado, recorridoExpediente(e, state.records, '2026-09-23').sigue?.k || '', e.resumen.informePendiente.length, e.resumen.mediciones.map(m => m.codigo)]; }, i);
  for (const [i, dice, sigue] of [['RE-82026916', 'cerrado', ''], ['RE-62026910', 'ft', null]]) {
    await page.evaluate(x => { switchTab('reclamos'); abrirExpediente(x); }, i); await page.getByRole('button', { name: 'Remedición hecha fuera de la app' }).click(); await page.locator('#mf-archivos').setInputFiles(archivo('m.TXT', dt)); await expect(page.locator('#mf-inicio')).toHaveValue('2026-07-11'); await page.getByRole('button', { name: 'Agregar y analizar' }).click();
    await expect.poll(() => page.evaluate(async () => { const { state } = await import('/js/state.js'); return !!state.analisisReclamo?.tension; })).toBe(true); const v = await ver(i); expect(v[0]).toBe(dice); expect(v[1]).not.toMatch(/informe|analizado/); if (sigue !== null) expect(v[1]).toBe(sigue); expect(v[2]).toBe(0); expect(v[3]).toHaveLength(2);
    await page.evaluate(() => guardarAnalisisReclamo()); await expect.poll(async () => (await ver(i)).slice(0, 3)).toEqual(v.slice(0, 3));
  }
  // Desde el caso FT de un reclamo se abre la misma ventana, ya en la remedición
  await page.evaluate(() => { const r = 'RE-82026915'; switchTab('reclamos'); abrirExpediente(r); }); await page.getByRole('button', { name: 'La medición salió fuera de tolerancia' }).click(); await expect.poll(() => casoFT(page, 'reclamo', 'RE-82026915')).not.toBeNull(); await page.evaluate(() => abrirFT('reclamo', 'RE-82026915')); await paso.getByRole('button', { name: 'Subir el TXT de la remedición' }).click(); await expect(page.locator('#mf-n')).toHaveValue('2');
});

test('El caso FT de un reclamo muestra el análisis de su remedición, guardado en el expediente, y deja subirlo si falta', async ({ page }) => {
  const foto = async n => { if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); };
  const r = { serie: 'SN-1', modelo: '', lugar: 'X', fechaInstalacion: '2026-07-11', fechaRetiro: '2026-07-19', areaInstalacion: 'Campos y Servicios', areaBeneficiaria: 'CPT BT', fechaRegistro: '2026-07-10' };
  const reclamos = { 'RE-42026905': { codigo: 'RE142026905', nombre: 'USUARIO DE PRUEBA', area: 'CPT BT', recibido: '2026-06-01', lat: 13.6, lng: -89.2, ftExterno: { inicio: '2026-06-10' } } };
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos: { ...datos, reclamos, analizadores: { rem: { ...r, caso: 'RE242026905', retirado: true, fechaRetiroReal: '2026-07-19' } } } }); await cerrarAlerta(page);
  const ver = async () => { await page.evaluate(() => abrirFT('reclamo', 'RE-42026905')); if (!await page.locator('.cft-rem').count()) await page.evaluate(() => verPasoFT('remedicion')); await page.evaluate(() => document.querySelector('.cft-rem')?.scrollIntoView({ block: 'center' })); };
  const rem = page.locator('.cft-rem .rem-analisis'); const paso = page.locator('[data-paso=remedicion]');
  await ver(); await expect(rem).toContainText('Todavía no tiene su análisis guardado'); await expect(paso).toContainText('Retirada, falta analizarla'); await foto('re-falta');
  // En el expediente, el botón de abajo lleva a la que falta analizar (RE2), no a una RE3
  await page.evaluate(() => { switchTab('reclamos'); setAreaFiltro('todas'); abrirExpediente('RE-42026905'); }); await expect(page.getByRole('button', { name: 'Remedición hecha fuera de la app' })).toHaveCount(0); await expect(page.getByRole('button', { name: 'Subir el TXT de la remedición RE242026905' })).toHaveText('Subir TXT de la RE2');
  // Se sube desde el caso, se guarda en la misma instalación y al volver ya está
  await ver(); await rem.getByLabel('Subir el TXT de la RE242026905').setInputFiles(archivo('RE242026905.TXT', txt(() => [120, 120, 0]))); await expect(page.locator('.an')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => { const { state } = await import('/js/state.js'); return !!state.analisisReclamo?.tension; })).toBe(true); await page.evaluate(() => guardarAnalisisReclamo());
  await expect.poll(() => page.evaluate(() => window.__DB__.analizadores.rem.analisisReclamo?.resultado?.tension?.estado)).toBe('DENTRO DE TOLERANCIA'); await page.evaluate(() => cerrarAnalisisReclamo());
  await ver(); await expect(rem).toHaveCount(1); await expect(rem).toContainText('RE242026905'); await expect(rem.locator('.rem-datos')).toContainText('FebNoPer 0.00 % DT'); await expect(rem).toContainText('Sugerencia: Sí, se normalizó'); await expect(rem.getByRole('button', { name: 'Ver análisis y gráficas' })).toBeVisible();
  await expect(paso).toContainText('Retirada, FebNoPer 0.00 %, dentro de tolerancia'); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await foto('re-lista');
  await page.setViewportSize({ width: 1360, height: 860 }); await page.evaluate(() => document.querySelector('.cft-rem')?.scrollIntoView({ block: 'center' })); await foto('re-lista-pc');
  // La app solo sugiere; al confirmarlo se cierra, sin pedir informe. Una en campo pide primero el retiro
  await page.locator('.cft-rem').getByRole('button', { name: 'Sí, se normalizó' }).click(); await expect.poll(async () => (await estado(page)).reclamos['RE-42026905'].ft?.remedicion?.normalizado).toBe(true);
});

test('Un CR guarda todas sus remediciones: la última decide, las demás quedan con su TXT, y se puede quitar una', async ({ page }) => {
  const foto = async n => { if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); };
  const clave = '2026-05_CPT-BT'; const id = 'CR152026950'; const mal = txt(i => [i % 5 ? 120 : 105, 120, 0]); const bien = txt(() => [120, 120, 0]); const medio = txt(i => [i % 40 ? 119 : 105, 119, 0]);
  const caso = { codigo: id, codigoEnte: id, tipo: 'CR', nombre: 'USUARIO DE PRUEBA', area: 'CPT BT', tipoInstalacion: 'BIFASICO', urbanidad: 'U', externo: { inicio: '2026-05-20' }, resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 9, origen: 'externo' } };
  await page.setViewportSize({ width: 384, height: 832 }); app = await abrirApp(page, { datos: { ...datos, campanas: { [clave]: { anio: 2026, mes: 5, area: 'CPT BT', externa: true, casos: { [id]: caso } } } } }); await cerrarAlerta(page);
  await page.evaluate(() => { window.__PREG__ = []; window.confirm = t => { window.__PREG__.push(t); return true; }; }); const ft = async () => (await estado(page)).campanas[clave].casos[id].ft; const gz = () => page.evaluate(([c, i]) => { const a = window.__DB__.archivosRemedicion[c][i]; return [a.nombre, Object.entries(a.otras || {}).map(([k, v]) => [k, v.nombre, !!v.gz && v.gz !== a.gz])]; }, [clave, id]);
  await page.evaluate(([c, i]) => abrirFT(c, i), [clave, id]); const paso = page.locator('[data-paso=remedicion]'); const rem = c => page.locator(`[data-rem=${c}]`);
  // Sale mal y se responde que no; al subir la CR3 se vuelve a preguntar y la CR2 conserva su análisis, su respuesta y su TXT
  await paso.getByLabel('Subir el TXT de la remedición').setInputFiles(archivo('CR252026950.TXT', mal)); await expect(rem('CR252026950').locator('.tg')).toHaveText('FT'); await page.getByRole('button', { name: 'No', exact: true }).click(); await expect.poll(async () => (await ft()).remedicion.normalizado).toBe(false);
  await page.evaluate(([c, i]) => { abrirFT(c, i); verPasoFT('remedicion'); }, [clave, id]); await page.getByLabel('Subir otra remedición').setInputFiles([archivo('CR452026950.TXT', bien), archivo('CR352026950.TXT', medio)]); await expect(page.locator('.rem-analisis')).toHaveCount(3);
  expect(await page.locator('.rem-analisis').evaluateAll(l => l.map(x => x.dataset.rem))).toEqual(['CR252026950', 'CR352026950', 'CR452026950']); await expect(rem('CR452026950')).toContainText('La última: decide el caso'); await expect(rem('CR452026950')).toContainText('Sugerencia: Sí, se normalizó'); await expect(rem('CR252026950')).toContainText('Se respondió No se normalizó');
  const f = await ft(); expect(f.remedicion).toMatchObject({ codigo: 'CR452026950', analisis: { tolerancia: 'dentro' } }); expect(f.remedicion.normalizado ?? null).toBeNull(); expect(f.remediciones).toMatchObject({ CR252026950: { normalizado: false, analisis: { tolerancia: 'fuera' } }, CR352026950: { analisis: { archivo: 'CR352026950' } } });
  expect(await gz()).toEqual(['CR452026950.TXT', [['CR252026950', 'CR252026950.TXT', true], ['CR352026950', 'CR352026950.TXT', true]]]); await expect(page.locator('[data-paso=remedicion] .cft-pt')).toHaveText('Remedición CR452026950');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); await page.evaluate(() => document.querySelector('.cft-rem')?.scrollIntoView({ block: 'center' })); await rem('CR252026950').evaluate(e => e.scrollIntoView({ block: 'center' })); await foto('cr-varias'); await rem('CR452026950').evaluate(e => e.scrollIntoView({ block: 'start' })); await page.mouse.wheel(0, -90); await foto('cr-varias-2');
  // Cada una con su gráfica
  await rem('CR252026950').getByRole('button', { name: 'Ver gráfica de tensión' }).click(); await expect(rem('CR252026950').locator('.graf-svg')).toHaveCount(1); await expect(page.locator('.rem-analisis .graf-svg')).toHaveCount(1);
  await page.setViewportSize({ width: 1360, height: 900 }); await rem('CR352026950').evaluate(e => e.scrollIntoView({ block: 'center' })); await foto('cr-varias-pc');
  // Subir de nuevo una de en medio cambia solo esa. Un archivo sin código pregunta con qué número se guarda
  await page.getByLabel('Cambiar el TXT de la CR352026950').setInputFiles(archivo('CR352026950.TXT', bien)); await expect(rem('CR352026950').locator('.rem-datos')).toContainText('FebNoPer 0 %'); expect((await ft()).remedicion.codigo).toBe('CR452026950');
  await page.getByLabel('Subir otra remedición').setInputFiles(archivo('usuario.txt', mal)); await expect(rem('CR552026950')).toHaveCount(1); expect((await page.evaluate(() => window.__PREG__)).at(-1)).toBe('El archivo se llama usuario.txt y el caso es CR152026950. ¿Guardarlo como su remedición CR552026950?');
  // Se quita la que se subió por error: la anterior vuelve a decidir, con su TXT, y queda copia
  await page.getByRole('button', { name: 'Quitar la remedición CR552026950' }).click(); await expect(rem('CR552026950')).toHaveCount(0); expect((await ft()).remedicion).toMatchObject({ codigo: 'CR452026950', analisis: { tolerancia: 'dentro' } }); expect((await gz())[0]).toBe('CR452026950.TXT'); expect((await gz())[1]).toHaveLength(2);
  expect(await page.evaluate(() => Object.values(window.__DB__.papelera).at(-1))).toMatchObject({ tipo: 'Remedición', datos: [{ valor: { analisis: { tolerancia: 'fuera' } } }, { valor: { nombre: 'usuario.txt' } }] });
});
