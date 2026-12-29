// Pruebas de los equipos: cuáles son clase A, asignar de una vez los de una Fecha y los que más fallan.
// Todos los datos son inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, cerrarAlerta, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const fotos = page => async (n, loc = page) => { if (process.env.FOTOS) { await page.waitForTimeout(350); await loc.screenshot({ path: `${process.env.FOTOS}/${n}.png`, ...(loc === page ? { fullPage: true } : {}) }); } };
const seSalen = page => page.evaluate(() => [...document.querySelectorAll('#app *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 && !e.closest('.tabla-scroll, .pasos-tabs, .inv-vistas, .memo-chips'); }).map(e => e.className).slice(0, 5));
const anchos = async (page, lista = [340, 390]) => { for (const width of lista) { await page.setViewportSize({ width, height: 844 }); expect(await seSalen(page), `a ${width}`).toEqual([]); } };

const eq = (serie, modelo, extra = {}) => ({ serie, modelo, area: 'CPT MT', sede: 'Plantel Central', condicion: 'bueno', ...extra });
const listo = { estado: 'Realizado', configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 240, xMedidor: 80 };
const caso = (codigo, nombre, nc, programa = null, extra = {}) => ({ codigo, nombre, nc, ct: `DS${nc}`, direccion: 'COLONIA INVENTADA, SAN SALVADOR', medidor: `9${nc}`, tipo: codigo.slice(0, 2), mult: listo, ...(programa ? { programa } : {}), ...extra });
const enCampo = (serie, equipoId, codigo, fechaInstalacion, fechaRetiro) => ({ serie, equipoId, caso: codigo, lugar: 'COLONIA INVENTADA', fechaInstalacion, fechaRetiro, areaInstalacion: 'CPT MT', fechaRegistro: `${fechaInstalacion}T08:00` });
const CLAVE = '2026-10_CPT-MT';

test('clase A: se marca por modelo de una vez, se ve en la lista y en la ficha, y un equipo nuevo la toma de su modelo', async ({ page }) => {
  const foto = fotos(page);
  const equipos = { a1: eq('MT-01', 'MODELO UNO'), a2: eq('MT-02', 'modelo  uno'), a3: eq('MT-03', 'MODELO DOS'), a4: eq('MT-04', 'MODELO DOS'), a5: eq('MT-05', 'MODELO DOS'), a6: eq('MT-06', '') };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores: {} } }); await cerrarAlerta(page); await app.ejecutar(() => switchTab('inventario'));
  await page.getByRole('button', { name: 'Registrar' }).click(); await page.getByRole('button', { name: 'Marcar los clase A' }).click();
  const v = page.getByRole('dialog', { name: 'Equipos clase A' }); const modelos = v.getByRole('checkbox');
  // Por modelo (sin importar mayúsculas ni espacios de más); el que no tiene modelo sale solo. Ninguno viene marcado: no se supone
  await expect(modelos).toHaveText(['MODELO DOS3 equipos', 'MODELO UNO2 equipos', 'MT-06, sin modelo1 equipo']); await expect(v.locator('[aria-checked="true"]')).toHaveCount(0); await expect(v.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await modelos.nth(1).click(); await expect(modelos.nth(1)).toHaveAttribute('aria-checked', 'true'); await foto('clase-a-ventana'); await anchos(page);
  await v.getByRole('button', { name: 'Guardar en 2 equipos' }).click(); await expect(v).toHaveCount(0); await expect(page.locator('#toast')).toHaveText('Clase A guardada en 2 equipos');
  expect((await app.escrituras()).at(-1)).toEqual(['update', 'equipos', { 'a1/claseA': true, 'a2/claseA': true }]);
  await expect(page.locator('.eq-item', { hasText: 'Clase A' })).toHaveCount(2); await foto('clase-a-lista'); await anchos(page);
  await page.getByLabel('Buscar equipo').fill('clase a'); await expect(page.locator('.eq-item b')).toHaveText(['MT-01', 'MT-02']); await page.getByLabel('Buscar equipo').fill('');
  // La ficha lo dice; al corregir uno solo, su modelo queda a medias y se puede completar
  await app.ejecutar(() => openEqDetalle('a3')); await expect(page.locator('.eqf-datos')).toContainText('No es clase A'); await app.ejecutar(() => openEqDetalle('a1')); await expect(page.locator('.eqf-datos')).toContainText('Clase A, mide DA y DF');
  await page.getByRole('button', { name: 'Editar equipo' }).click(); const si = page.locator('#ef-clase-a button'); await expect(si.first()).toHaveAttribute('aria-pressed', 'true'); await si.last().click(); await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.locator('.eqf-datos')).toContainText('No es clase A'); await app.ejecutar(() => abrirClaseA()); await expect(modelos.nth(1)).toHaveText('MODELO UNO2 equipos, 1 es clase A'); await expect(modelos.nth(1)).toHaveAttribute('aria-checked', 'mixed');
  await modelos.nth(1).click(); await expect(v.getByRole('button', { name: 'Guardar en 1 equipo' })).toBeEnabled(); await v.getByRole('button', { name: 'Guardar en 1 equipo' }).click();
  // Uno nuevo: al escribir el modelo se pone solo, y se puede cambiar
  await app.ejecutar(() => { cerrarFichaEquipo?.(); }).catch(() => {}); await app.ejecutar(() => newEquipo()); await page.getByPlaceholder('Ej: 1333S2311').fill('MT-07'); await expect(si.last()).toHaveAttribute('aria-pressed', 'true');
  await page.getByPlaceholder('Ej: ECAPLUS / DRANETZ').fill('Modelo uno'); await expect(si.first()).toHaveAttribute('aria-pressed', 'true'); await expect(page.getByPlaceholder('Ej: ECAPLUS / DRANETZ')).toBeFocused(); await foto('clase-a-formulario'); await anchos(page);
  const mt = page.getByRole('button', { name: 'CPT MT', exact: true }); await mt.click(); await expect(mt).toHaveClass(/active/); await page.getByRole('button', { name: 'Agregar al inventario' }).click(); await expect(page.locator('#toast')).toHaveText('Equipo agregado'); await expect.poll(async () => { const [op, , nuevo] = (await app.escrituras()).at(-1); return [op, nuevo.serie, nuevo.claseA]; }).toEqual(['push', 'MT-07', true]);
});

test('Fecha: la app propone un equipo para cada caso; las DA y DF, solo clase A', async ({ page }) => {
  const foto = fotos(page);
  const equipos = { a1: eq('MT-01', 'MODELO UNO'), a2: eq('MT-02', 'MODELO DOS'), a3: eq('MT-03', 'MODELO DOS', { condicion: 'detalles' }), a4: eq('MT-04', 'MODELO DOS'), a5: eq('MT-05', 'MODELO DOS'), b1: eq('BT-01', 'MODELO UNO', { area: 'CPT BT' }) };
  const analizadores = { r5: enCampo('MT-05', 'a5', 'CR192026105', '2026-09-15', '2026-09-25') };
  const f = { fecha: '1' };
  const casos = [caso('CR1O2026201', 'USUARIO UNO', '900201', { ...f, equipo: 'MT-04' }), caso('CR1O2026202', 'USUARIO DOS', '900202', f), caso('CR1O2026203', 'USUARIO TRES', '900203', f), caso('DA1O2026011', 'USUARIO DOS', '900202', f)];
  const campanas = { [CLAVE]: { mes: 10, anio: 2026, area: 'CPT MT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])), fechas: { 1: { instalacion: '2026-09-28', retiro: '2026-10-06' } } } };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores, campanas, reclamos: {} } }); await cerrarAlerta(page);
  await app.ejecutar(k => { abrirCampanaTrabajo(k); setCampanaVista('fechas'); setFechaTab(k, '1'); }, CLAVE); await foto('asignar-fecha-cel'); await anchos(page); await page.setViewportSize({ width: 1360, height: 860 }); await foto('asignar-fecha-pc'); await page.setViewportSize({ width: 390, height: 844 });
  // Sin ninguno marcado no se sabe cuál sirve para la DA: no se propone y se pide marcarlos
  await page.getByRole('button', { name: 'Asignar los 3 que faltan' }).click(); const v = page.getByRole('dialog', { name: 'Equipos para la Fecha 1' }); const de = c => v.getByLabel(`Equipo para ${c}`); const fila = c => v.locator('.asg-f', { has: page.locator('b', { hasText: c }) });
  await expect(v.locator('.page-sub')).toHaveText('Se instala el 28/09. Faltan 3 equipos y hay 4 libres de CPT MT.'); await expect(de('DA1O2026011')).toHaveValue(''); await expect(de('CR1O2026202')).toHaveValue('MT-01'); await expect(v.getByRole('button', { name: 'Asignar 2 de 3' })).toBeEnabled();
  await v.getByRole('button', { name: 'Marcarlos' }).click(); const ca = page.getByRole('dialog', { name: 'Equipos clase A' }); await ca.getByRole('checkbox', { name: 'MODELO UNO' }).click(); await ca.getByRole('button', { name: 'Guardar en 2 equipos' }).click();
  // Marcados: la DA toma el clase A y a los demás les tocan los otros, primero el que ya está libre y luego el que se retira antes; el que tiene detalles queda de último
  await expect(ca).toHaveCount(0); await expect(de('DA1O2026011')).toHaveValue('MT-01'); await expect(de('CR1O2026202')).toHaveValue('MT-02'); await expect(de('CR1O2026203')).toHaveValue('MT-05'); await expect(fila('CR1O2026203')).toContainText('Se retira el 25/09');
  await expect(de('DA1O2026011').locator('option')).toHaveText(['Sin equipo', 'MT-01', 'BT-01']); await expect(v.locator('.aviso')).toHaveCount(0); await foto('asignar-ventana'); await anchos(page);
  await page.setViewportSize({ width: 1360, height: 860 }); await foto('asignar-ventana-pc'); await page.setViewportSize({ width: 390, height: 844 });
  // Al elegir uno que ya le toca a otro caso se intercambian; si al otro no le sirve, queda sin equipo
  await de('CR1O2026202').selectOption('MT-05'); await expect(de('CR1O2026203')).toHaveValue('MT-02'); await de('CR1O2026203').selectOption('MT-01'); await expect(de('DA1O2026011')).toHaveValue(''); await expect(v.getByRole('button', { name: 'Asignar 2 de 3' })).toBeVisible();
  await de('DA1O2026011').selectOption('BT-01'); await expect(fila('DA1O2026011')).toContainText('De CPT BT'); await v.getByRole('button', { name: 'Asignar los 3' }).click(); await expect(v).toHaveCount(0); await expect(page.locator('#toast')).toHaveText('3 equipos asignados en la Fecha 1');
  expect((await app.escrituras()).at(-1)).toEqual(['update', `campanas/${CLAVE}`, { 'casos/CR1O2026202/programa/equipo': 'MT-05', 'casos/CR1O2026203/programa/equipo': 'MT-01', 'casos/DA1O2026011/programa/equipo': 'BT-01' }]);
  await expect(page.getByRole('button', { name: 'Enviar a Despachos' })).toBeEnabled(); await expect(page.locator('.camp-avisos')).toHaveCount(0);
  // Una DA con un equipo que no es clase A: la Fecha lo avisa y la ventana de ese caso solo ofrece los que sí
  await app.ejecutar(k => asignarEquipo(k, 'DA1O2026011', 'MT-02'), CLAVE); await expect(page.locator('.camp-avisos li')).toHaveText(['MT-02 no es clase A y no mide perturbaciones (DA1O2026011)']);
  await page.getByLabel('Equipo de DA1O2026011').click(); const uno = page.locator('.eqf-modal'); await expect(uno.locator('.page-sub').first()).toHaveText('USUARIO DOS · 1 disponible clase A para el 28/09'); await expect(uno.locator('.eqf-op b')).toHaveText(['MT-02', 'BT-01', 'MT-01']); await foto('asignar-uno-da'); await uno.locator('.modal-cerrar').click();
  // Si los clase A no alcanzan, lo dice
  await app.ejecutar(k => { asignarEquipo(k, 'DA1O2026011', ''); }, CLAVE); await expect(page.getByRole('button', { name: 'Asignar el equipo que falta' })).toBeVisible(); await expect(page.locator('.camp-avisos li')).toHaveText(['Para el 28/09 no hay equipos clase A libres de CPT MT y falta 1 para las DA y DF. De otra área hay 1']);
  // En Despachos sale aparte, pero se deja enviar
  await app.ejecutar(k => { asignarEquipo(k, 'DA1O2026011', 'MT-02'); enviarFechaADespachos(k, '1'); }, CLAVE); const g = page.locator('.des-hoja .ag-grupo', { hasText: 'No miden DA ni DF' }); await expect(g.locator('.des-r').last()).toContainText('No es clase A'); await foto('asignar-despacho');
});

test('Fecha: si no alcanzan los equipos se asignan los que hay, y si alguien toma uno mientras tanto se vuelve a elegir', async ({ page }) => {
  const equipos = { a1: eq('MT-01', 'MODELO UNO'), b1: eq('BT-01', 'MODELO UNO', { area: 'CPT BT' }) }; const f = { fecha: '1' };
  const casos = [caso('CR1O2026201', 'USUARIO UNO', '900201', f), caso('CR1O2026202', 'USUARIO DOS', '900202', f), caso('CR1O2026203', 'USUARIO TRES', '900203')];
  const campanas = { [CLAVE]: { mes: 10, anio: 2026, area: 'CPT MT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])) } };
  app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores: {}, campanas, reclamos: {} } }); await cerrarAlerta(page); await app.ejecutar(k => { abrirCampanaTrabajo(k); setCampanaVista('fechas'); setFechaTab(k, '1'); abrirAsignarFecha(k, '1'); }, CLAVE);
  const v = page.getByRole('dialog', { name: 'Equipos para la Fecha 1' }); await expect(v.locator('.page-sub')).toHaveText('Esta Fecha no tiene día de instalación: son los que están libres hoy. Faltan 2 equipos y solo hay 1 libre de CPT MT. De otra área hay 1: elígelos en la lista.');
  const de = c => v.getByLabel(`Equipo para ${c}`); await expect(de('CR1O2026201')).toHaveValue('MT-01'); await expect(de('CR1O2026202')).toHaveValue(''); await expect(v.getByRole('button', { name: 'Asignar 1 de 2' })).toBeVisible();
  // Otra persona lo asigna en la Fecha 1 a otro caso: aquí se quita y se avisa
  await app.ejecutar(async k => { const { state } = await import('/js/state.js'); state.campanas[k].casos.CR1O2026203.programa = { fecha: '1', equipo: 'MT-01' }; }, CLAVE); await v.getByRole('button', { name: 'Asignar 1 de 2' }).click();
  await expect(page.locator('#toast')).toHaveText('MT-01 ya no está libre: elige otro'); await expect(v.getByRole('button', { name: 'Asignar 0 de 2' })).toBeDisabled(); await de('CR1O2026202').selectOption('BT-01'); await v.getByRole('button', { name: 'Asignar 1 de 2' }).click(); await expect(page.locator('#toast')).toHaveText('1 equipo asignado en la Fecha 1. Falta 1');
  expect((await app.escrituras()).at(-1)).toEqual(['update', `campanas/${CLAVE}`, { 'casos/CR1O2026202/programa/equipo': 'BT-01' }]);
});

test('nueva instalación: avisa si a una DA o DF le toca un equipo que no es clase A', async ({ page }) => {
  const equipos = { a1: eq('MT-01', 'MODELO UNO', { claseA: true }), a2: eq('MT-02', 'MODELO DOS') };
  app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores: {} } }); await cerrarAlerta(page); await app.ejecutar(() => { newInstallFromDash(); pickEquipo('a2'); });
  const cod = page.getByPlaceholder('Ej: CR1D2025201'); await cod.fill('CR1O2026201'); await expect(page.locator('#aviso-remedicion')).toBeEmpty(); await cod.fill('DF1O2026201'); await expect(page.locator('#aviso-remedicion')).toHaveText('MT-02 no es clase A: no mide perturbaciones (DA y DF).');
  await page.getByRole('button', { name: 'Cambiar' }).click(); await expect(page.locator('.hoja-fila', { hasText: 'MT-02' })).toContainText('No es clase A'); await page.locator('.hoja-fila', { hasText: 'MT-01' }).click(); await expect(page.locator('#aviso-remedicion')).toBeEmpty();
});

test('MCI: el monto a 90 días de los vencidos es la compensación diaria por 90, y el escrito por el equipo se respeta', async ({ page }) => {
  const XLSX = require('xlsx-js-style'); const fs = require('fs'); const path = require('path'); const os = require('os');
  const ft = (codigo, nombre, nc, inicio, diaria = null) => ({ ...caso(codigo, nombre, nc), resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.5 }, externo: { inicio }, ft: { ...(diaria ? { compensacionDiaria: diaria } : {}), solucion: { trabajo: 'mayor', hitos: {} } } });
  // Vencidos: uno con la diaria anotada, uno sin ella y uno que ya trae su monto en el MCI anterior. El último todavía está en plazo
  const casos = [ft('CR162026001', 'USUARIO UNO', '900001', '2026-06-20', 13.89), ft('CR162026002', 'USUARIO DOS', '900002', '2026-06-20'), ft('CR162026003', 'USUARIO TRES', '900003', '2026-06-20', 2), ft('CR172026004', 'USUARIO CUATRO', '900004', '2026-07-20', 5)];
  const campanas = { 'BT-2026-06': { mes: 6, anio: 2026, area: 'CPT BT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])) } };
  app = await abrirApp(page, { datos: { ...fixture, campanas, reclamos: {} }, excel: true }); await cerrarAlerta(page); await app.ejecutar(() => switchTab('control'));
  const enc = ['COD SIGET', 'DÍAS TRANSCURRIDOS', 'DIAS CON QUE FINALIZA/CIERRE', 'COD CPT ', 'TIPO DE CASO', 'ESTADO', 'CLIENTE', 'DIRECCION', 'COMENTARIO DEL ESTADO', 'FECHA EN QUE SE SOLICITO ELABORACION DE PRESUPUESTO', 'FECHA EN QUE SE RECIBIO PRESUPUESTO', 'FECHA EN QUE SE SOLICITO LA PROGRAMACION DE MANIOBRA (INNOVA)', 'PPTO/RI', 'CODIGO FPE', 'FECHA EN QUE INICIA EL CASO', 'INICIO REMEDICIÓN / FINALIZACIÓN NO PROCEDENTE', ' MONTO COMPENSACION A 90 DÍAS '];
  const previa = (c, monto) => [c, 80, '', 'ESPERA', 'CAMPAÑA RT', 'INSPECCIÓN', 'X', '', '', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'PENDIENTE', '_', new Date('2026-06-20T12:00:00'), 'PENDIENTE', monto];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([enc, previa('CR162026001', 0), previa('CR162026003', 999.5)]), 'DATA AL 11-09-2026'); const archivo = path.join(os.tmpdir(), `mci-monto-${Date.now()}.xlsx`); XLSX.writeFile(wb, archivo);
  const baja = page.waitForEvent('download'); await page.locator('.control input[type=file]').first().setInputFiles(archivo); const libro = XLSX.read(fs.readFileSync(await (await baja).path()), { type: 'buffer' }); fs.unlinkSync(archivo);
  const montos = Object.fromEntries(XLSX.utils.sheet_to_json(libro.Sheets['DATA AL 23-09-2026'], { header: 1, defval: '' }).slice(1).map(r => [r[0], r[16]]));
  expect(montos).toEqual({ CR162026001: 1250.1, CR162026002: 0, CR162026003: 999.5, CR172026004: 0 });
  await expect(page.locator('#toast')).toHaveText('MCI armado desde "DATA AL 11-09-2026": 4 casos. CR162026002 va sin monto: falta su compensación diaria');
});

test('Fallos: los que fallan seguido van primero con qué les pasa, y de ahí se envían a revisión con todo escrito', async ({ page }) => {
  const foto = fotos(page); const bt = { area: 'CPT BT' };
  const equipos = {
    e1: eq('SN-204', 'PQ-1', bt), e2: eq('SN-118', 'PQ-2'), e3: eq('SN-310', 'PQ-1', bt), e4: eq('SN-077', 'PQ-2', { condicion: 'mantenimiento' }), e6: eq('SN-125', 'PQ-2'), e7: eq('SN-130', 'PQ-3'), e8: eq('SN-140', 'PQ-3'),
    e5: eq('SN-090', 'PQ-1', { ...bt, historialMantenimiento: [{ descripcion: 'No guarda datos', resultado: 'resuelto', fechaInicio: '2026-08-10', fechaResolucion: '2026-08-20', fecha: '2026-08-20' }] }),
  };
  let n = 0; const analizadores = {};
  // Una instalación retirada con su descarga; fallo: el de medición
  const med = (equipoId, codigo, ini, fin, fallo = '', extra = {}) => { analizadores[`m${++n}`] = { ...enCampo(equipos[equipoId].serie, equipoId, codigo, ini, fin), retirado: true, fechaRetiroReal: fin, fallas: [], descargas: [{ fecha: fin, tecnico: 'X', medicionOk: !fallo, fallasMedicion: fallo ? [fallo] : [] }], ...extra }; };
  const VACIO = 'No midio (archivo vacio)'; const PEGADOS = 'Valores repetidos / pegados';
  med('e1', 'CR1O2026301', '2025-11-03', '2025-11-12', PEGADOS); ['02', '03', '04', '05'].forEach(m => med('e1', `CR1O20263${m}`, `2026-${m}-02`, `2026-${m}-10`)); med('e1', 'CR1O2026306', '2026-07-01', '2026-07-09', VACIO); med('e1', 'CR1O2026307', '2026-08-03', '2026-08-11'); med('e1', 'CR1O2026308', '2026-09-03', '2026-09-12', VACIO);
  med('e2', 'CR1O2026311', '2026-05-04', '2026-05-12', '', { fallas: ['LED intermitente'], descripcionFalla: 'Parpadea al encender' }); med('e2', 'CR1O2026312', '2026-06-02', '2026-06-10'); med('e2', 'CR1O2026313', '2026-08-04', '2026-08-13'); analizadores.campo = enCampo('SN-118', 'e2', 'CR1O2026314', '2026-09-18', '2026-09-27');
  med('e3', 'CR1O2026321', '2026-06-02', '2026-06-11'); med('e3', 'CR1O2026322', '2026-07-02', '2026-07-10');
  med('e4', 'CR1O2026331', '2026-07-02', '2026-07-10', VACIO); med('e4', 'CR1O2026332', '2026-08-02', '2026-08-10', VACIO);
  med('e5', 'CR1O2026341', '2026-07-02', '2026-07-10', VACIO); med('e5', 'CR1O2026342', '2026-08-01', '2026-08-09', VACIO); med('e5', 'CR1O2026343', '2026-09-01', '2026-09-10');
  med('e6', 'CR1O2026351', '2026-08-04', '2026-08-13'); med('e7', 'CR1O2025001', '2025-03-04', '2025-03-13', VACIO); med('e8', 'CR1O2026352', '2026-08-04', '2026-08-07');
  // Lo que dijeron los TXT: vacío (es del equipo), pocos con los días completos (también), pocos porque estuvo tres días y fases que no coinciden (no son del equipo)
  const txt = (codigo, registros, detalle) => caso(codigo, 'USUARIO', codigo.slice(-6), null, { resultado: { origen: 'txt', medicion: 'fallida', analisis: { estado: 'FALLIDA', registros, columnas: registros ? 74 : 0, detalle } } });
  const casos = [txt('CR1O2026313', 0, 'Archivo TXT vacío o sin datos'), txt('CR1O2026321', 200, 'Insuficientes registros'), txt('CR1O2026352', 280, 'Insuficientes registros'), txt('CR1O2026351', 860, 'Trifásico')];
  const campanas = { '2026-08_CPT-MT': { mes: 8, anio: 2026, area: 'CPT MT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])) } };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores, campanas, reclamos: {} } }); await cerrarAlerta(page); await app.ejecutar(() => switchTab('inventario'));
  await page.getByRole('tab', { name: 'Fallos' }).click(); const c = s => page.locator(`.fal-c[data-serie="${s}"]`);
  // 20 mediciones en 12 meses (la de marzo de 2025 ya no entra): 10 con fallo
  await expect(page.locator('.fal-res')).toHaveText('10 de 20 mediciones con fallo Últimos 12 meses, 8 equipos: 50 de cada 100.');
  await expect(page.locator('.fal-c .fal-id b')).toHaveText(['SN-118', 'SN-204']); await expect(c('SN-204').locator('.fal-num')).toHaveText('38 %3 de 8 mediciones'); await expect(c('SN-204').locator('.fal-que')).toHaveText('No midió (2) y valores pegados. El último, el 12/09 en CR1O2026308.');
  // En campo no se envía todavía a revisión; el TXT vacío cuenta aunque al descargar se anotó correcta
  await expect(c('SN-118').locator('.fal-que')).toHaveText('LED intermitente y no midió. El último, el 13/08 en CR1O2026313.Está en campo con CR1O2026314, con retiro el 27/09: a revisión se envía cuando se retire.'); await expect(c('SN-118').getByRole('button')).toHaveText(['Ver ficha']);
  const g = t => page.locator('.eq-grupo', { hasText: t }); await expect(g('Con un solo fallo').locator('.eq-item')).toHaveText(['SN-310BTPocas mediciones, el 11/061 de 2']);
  await expect(g('Ya atendidos').locator('.eq-item')).toHaveText(['SN-077MTNo midió (2), el 10/08En mantenimiento2 de 2', 'SN-090BTNo midió (2), el 09/08Arreglado el 20/082 de 3']);
  await expect(page.locator('.fal-resto')).toContainText('2 equipos en 2 mediciones y 1 sin medir en 12 meses'); await foto('fallos-cel'); await anchos(page);
  await page.getByRole('button', { name: 'Ver todos' }).click(); await expect(page.locator('.fal-resto .eq-item')).toHaveText(['SN-125MTPQ-21 medición', 'SN-140MTPQ-31 medición', 'SN-130MTPQ-3No ha medido']);
  // Filtro por área, y en la compu: en renglones, y como tarjetas junto a la ficha
  await page.getByRole('button', { name: 'BT', exact: true }).click(); await expect(page.locator('.fal-c .fal-id b')).toHaveText(['SN-204']); await page.getByRole('button', { name: 'Ambas' }).click();
  await page.setViewportSize({ width: 1360, height: 860 }); await foto('fallos-pc'); await anchos(page, [768, 1024, 1360]); await c('SN-204').getByRole('button', { name: 'Ver ficha' }).click(); await expect(page.locator('.eqf h2')).toHaveText('SN-204'); await expect(c('SN-204')).toBeVisible(); await foto('fallos-pc-ficha'); await anchos(page, [1024, 1360]);
  // A revisión: el memo ya trae cuántas veces falló y de qué, y los antecedentes con lo de las descargas
  await c('SN-204').getByRole('button', { name: 'Enviar a revisión' }).click(); await expect(page.locator('#rev-descripcion')).toHaveValue('Falló en 3 de sus 8 mediciones de los últimos 12 meses: no midió (2) y valores pegados. El último, el 12/09/2026 (CR1O2026308).\nNo midió (archivo vacío) — Detectado al descargar la medición (caso CR1O2026308, COLONIA INVENTADA).'); await expect(page.locator('#rev-fecha')).toHaveValue('2026-09-12');
  await page.evaluate(() => { const crear = URL.createObjectURL.bind(URL); URL.createObjectURL = b => { b.text().then(t => { window.__memo = t; }); return crear(b); }; });
  await page.getByRole('button', { name: 'Enviar y generar memo' }).click(); await expect.poll(() => page.evaluate(() => (window.__memo || '').length)).toBeGreaterThan(0); const memo = await page.evaluate(() => window.__memo); for (const t of ['Falló en 3 de sus 8 mediciones', 'Valores repetidos / pegados', 'Detectado al descargar la medición (caso CR1O2026301']) expect(memo).toContain(t);
  const [, , envio] = (await app.escrituras()).find(([, ruta]) => ruta === 'equipos/e1'); expect([envio.condicion, envio.historialMantenimiento.at(-1).envioRevision.antecedentes.length]).toEqual(['mantenimiento', 3]);
  await expect(c('SN-204')).toHaveCount(0); await expect(g('Ya atendidos')).toContainText('SN-204');
});

test('Fallos: al descargar con un fallo que ya se repite se dice cuántos lleva, y ese equipo se propone de último en la Fecha', async ({ page }) => {
  const equipos = { a1: eq('MT-01', 'MODELO UNO'), a2: eq('MT-02', 'MODELO UNO') }; const malo = { medicionOk: false, fallasMedicion: ['No midio (archivo vacio)'] };
  const analizadores = { r1: { ...enCampo('MT-01', 'a1', 'CR1O2026401', '2026-08-01', '2026-08-10'), retirado: true, fechaRetiroReal: '2026-08-10', descargas: [{ fecha: '2026-08-10', ...malo }] }, r2: { ...enCampo('MT-01', 'a1', 'CR1O2026402', '2026-09-01', '2026-09-10'), retirado: true, fechaRetiroReal: '2026-09-10', descargaPendiente: true } };
  const casos = [caso('CR1O2026501', 'USUARIO UNO', '900501', { fecha: '1' }), caso('CR1O2026502', 'USUARIO DOS', '900502', { fecha: '1' })];
  const campanas = { [CLAVE]: { mes: 10, anio: 2026, area: 'CPT MT', casos: Object.fromEntries(casos.map(c => [c.codigo, c])), fechas: { 1: { instalacion: '2026-09-28', retiro: '2026-10-06' } } } };
  await page.setViewportSize({ width: 390, height: 844 }); app = await abrirApp(page, { datos: { ...fixture, equipos, analizadores, campanas, reclamos: {} } }); await cerrarAlerta(page);
  await app.ejecutar(() => openDescargaModal('r2')); await page.getByRole('button', { name: 'Tuvo fallos' }).click(); await page.getByRole('button', { name: 'No midió (archivo vacío)' }).click(); await page.locator('.ret .segmento button').first().click();
  await page.getByRole('button', { name: 'Confirmar descarga' }).click(); await expect(page.locator('#toast')).toHaveText('Descarga registrada, fallo anotado. MT-01 ya lleva 2 en 12 meses');
  await app.ejecutar(k => { abrirCampanaTrabajo(k); setCampanaVista('fechas'); setFechaTab(k, '1'); }, CLAVE); await page.getByRole('button', { name: 'Asignar los 2 equipos' }).click();
  const v = page.getByRole('dialog', { name: 'Equipos para la Fecha 1' }); await expect(v.getByLabel('Equipo para CR1O2026501')).toHaveValue('MT-02'); await expect(v.getByLabel('Equipo para CR1O2026502')).toHaveValue('MT-01'); await expect(v.locator('.asg-f').last()).toContainText('Falló en 2 de sus 2 mediciones'); await anchos(page);
  await app.ejecutar(k => { cerrarAsignarFecha(); abrirEquipoFecha(k, 'CR1O2026501'); }, CLAVE); await expect(page.locator('.eqf-op', { hasText: 'MT-01' })).toContainText('Falló en 2 de sus 2 mediciones en 12 meses');
});
