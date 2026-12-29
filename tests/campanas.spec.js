// Pruebas de las pantallas de una campaña (propuesta A, "la lista primero"): el mismo buscador y Archivos en todas las
// pestañas, contadores que filtran, lo que toca de cada Fecha en un solo botón y nada encimado ni cortado. Datos inventados
const { test, expect } = require('@playwright/test');
const { abrirApp, abrirCampana, cerrarAlerta, enArchivos, fixture } = require('./helpers');

let app;
test.afterEach(() => { if (app) expect(app.errores).toEqual([]); app = null; });
const fotos = page => async (n, loc = page) => { if (process.env.FOTOS) { await page.waitForTimeout(350); await loc.screenshot({ path: `${process.env.FOTOS}/${n}.png` }); } };

// Un mes a medias (hoy es 23/09): la Fecha 1 ya medida, la 2 en campo, la 3 por descargar, la 4 sin equipos, la 5 sin días
const MT = '2026-10_CPT-MT'; const BT = '2026-10_CPT-BT';
const LARGO = 'PANADERIA Y PASTELERIA LA DEMOSTRACION DEL EJEMPLO MAS LARGO';
const caso = (codigo, nc, nombre, extra = {}) => ({ codigo, codigoEnte: codigo, tipo: codigo.slice(0, 2), nc: String(nc), nombre, direccionEnte: 'COLONIA INVENTADA, PASAJE 3, CASA 12, SANTA TECLA, LA LIBERTAD', ct: `CT9${nc}`, medidor: `M-9${nc}`, alimentador: 'AL901-23000', urbanidad: 'U', lat: 13.7, lng: -89.2, ...extra });
const mult = (estado = 'Realizado') => ({ mult: { estado, configuracion: 'Estrella', tap: '3', tensionTap: 13200, tensionBT: 208, xMedidor: 40, testblock: 'Sí' } });
const en = (fecha, equipo) => ({ programa: { fecha, ...(equipo ? { equipo } : {}) } });
const res = (feb, extra = {}) => ({ resultado: { medicion: 'valida', tolerancia: feb > 5 ? 'fuera' : 'dentro', febNoPer: feb, por: 'David García', fecha: '2026-09-14' }, ...extra });
const inst = (serie, codigo, desde, hasta, extra = {}) => ({ serie, caso: codigo, lugar: 'COLONIA INVENTADA', fechaInstalacion: desde, fechaRetiro: hasta, areaInstalacion: 'CPT MT', fechaRegistro: desde, ...extra });
const mes = () => {
  const lista = casos => Object.fromEntries(casos.map(c => [c.codigo, c]));
  const equipos = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`x${i}`, { serie: `SN-02${String(i).padStart(2, '0')}`, modelo: 'MODELO UNO', area: 'CPT MT', sede: 'Plantel Central' }]));
  const analizadores = {
    m1: inst('SN-0301', 'CR1O2026201', '2026-09-03', '2026-09-11', { retirado: true, fechaRetiroReal: '2026-09-11' }), m2: inst('SN-0302', 'CR1O2026202', '2026-09-03', '2026-09-11', { retirado: true, fechaRetiroReal: '2026-09-11' }),
    m3: inst('SN-0303', 'CR1O2026203', '2026-09-03', '2026-09-11', { retirado: true, fechaRetiroReal: '2026-09-11' }), m4: inst('SN-0304', 'CR1O2026204', '2026-09-16', '2026-09-24'), m5: inst('SN-0305', 'CR1O2026205', '2026-09-10', '2026-09-18', { retirado: true, fechaRetiroReal: '2026-09-18', descargaPendiente: true }),
    m6: inst('SN-0306', 'DA1O2026011O00', '2026-09-03', '2026-09-11', { retirado: true, fechaRetiroReal: '2026-09-11' }),
  };
  return { ...fixture, analizadores, equipos, reclamos: {}, historialCargas: {}, campanas: {
    [MT]: { anio: 2026, mes: 10, area: 'CPT MT', obligatorios: 6, fechas: { 1: { instalacion: '2026-09-03', retiro: '2026-09-11' }, 2: { instalacion: '2026-09-16', retiro: '2026-09-24' }, 3: { instalacion: '2026-09-10', retiro: '2026-09-18' }, 4: { instalacion: '2026-09-28', retiro: '2026-10-06' } }, casos: lista([
      caso('CR1O2026201', '201', 'TIENDA EL EJEMPLO', { ...mult(), ...en('1', 'SN-0301'), ...res(3.12) }), caso('CR1O2026202', '202', LARGO, { ...mult(), ...en('1', 'SN-0302'), ...res(10.45) }), caso('CR1O2026203', '203', 'TALLER LA PRUEBA', { ...mult(), ...en('1', 'SN-0303'), resultado: { medicion: 'fallida', nota: 'Archivo vacío' } }),
      caso('CR1O2026204', '204', 'MOLINO EL MODELO', { ...mult(), ...en('2', 'SN-0304') }), caso('CR1O2026205', '205', 'COLEGIO LAS MUESTRAS', { ...mult(), ...en('3', 'SN-0305') }),
      caso('CR1O2026206', '206', 'FARMACIA LA MUESTRA', { ...mult(), ...en('4') }), caso('CR1O2026207', '207', 'COMEDOR EL ENSAYO', { ...mult('Validado con usuario'), ...en('4') }), caso('CR1O2026208', '208', 'BAZAR LOS DATOS', { ...mult(), ...en('5') }),
      caso('CR1O2026209', '209', 'CLINICA EL DATO', { ...mult('Pendiente de validar'), lat: '', lng: '', medidor: '' }), caso('CR1O2026210', '210', 'IGLESIA LA PRUEBA', mult('Acceso denegado')),
      caso('DA1O2026011O00', '201', 'TIENDA EL EJEMPLO', { ...mult(), ...en('1', 'SN-0306'), crRelacionado: 'CR1O2026201' }), caso('DF1O2026013O00', '202', LARGO, { ...mult(), crRelacionado: 'CR1O2026202' })]) },
    [BT]: { anio: 2026, mes: 10, area: 'CPT BT', obligatorios: 2, fechas: { 1: { instalacion: '2026-09-28', retiro: '2026-10-06' } }, casos: lista([caso('CR1O2026001', '301', 'LIBRERIA EL MODELO', en('1', 'SN-0201')), caso('CR1O2026002', '302', 'FERRETERIA EL DATO', en('1')), caso('DA1O2026021O00', '301', 'LIBRERIA EL MODELO')]) },
  } };
};
const abrir = async (page, ancho = 390, alto = 844, opciones = {}) => { await page.setViewportSize({ width: ancho, height: alto }); app = await abrirApp(page, { datos: mes(), ...opciones }); await cerrarAlerta(page); await app.ejecutar(() => setAreaFiltro('todas')); };
const fila = (page, codigo) => page.locator('.camp-t tbody tr', { hasText: codigo });
const contador = (page, texto) => page.locator('.camp-cont, .res-cont').getByRole('button', { name: texto });

test('Archivos está en todas las pestañas con todo lo que entra a la app y lo que sale, en MT y en BT', async ({ page }) => {
  await abrir(page); const foto = fotos(page); const hoja = page.getByRole('dialog', { name: 'Archivos de la campaña' });
  const ver = async () => { await enArchivos(page, 'Cuadro resumen'); const l = await hoja.locator('h3, .camp-op b, .camp-op-dos > label').allTextContents(); await page.keyboard.press('Escape'); await expect(hoja).toBeHidden(); return l; };
  const mt = ['Traer a la app', 'TXT de las mediciones', 'Control de puntos', 'Coordenadas', 'De un archivo', 'Multiplicadores', 'Programación', 'Planillas del contratista', 'Sacar de la app', 'Listado de casos', 'Mapa para My Maps', 'Listado a medir (11)', 'Excel de multiplicadores', 'Excel de la programación', 'Cuadro resumen', 'Análisis', 'Corregir TXT', 'Por validar', 'Listado por validar (2)', 'Mapa por validar', 'Validación de TAP (1)'];
  for (const v of ['precampana', 'casos', 'multiplicadores', 'fechas', 'resultados', 'perturbaciones', 'mediciones']) { await abrirCampana(page, MT, v); expect(await ver(), `en ${v}`).toEqual(mt); }
  // En BT no hay multiplicadores ni nada por validar
  for (const v of ['casos', 'fechas', 'resultados', 'perturbaciones', 'mediciones']) { await abrirCampana(page, BT, v); expect(await ver(), `en ${v}`).toEqual(mt.slice(0, 17).filter(t => !/ultiplicadores|a medir/.test(t))); }
  // Se cierra con ✕, tocando fuera, con Atrás y al cambiar de pestaña; con Esc el foco vuelve al botón
  await abrirCampana(page, MT, 'casos'); const boton = page.locator('.camp-arch [data-abre]'); await boton.click(); await expect(hoja).toBeVisible(); await foto('archivos-cel'); await page.keyboard.press('Escape'); await expect(boton).toBeFocused();
  await boton.click(); await hoja.getByTitle('Cerrar').click(); await expect(hoja).toBeHidden(); await boton.click(); await page.locator('.camp-velo').click({ position: { x: 20, y: 20 } }); await expect(hoja).toBeHidden();
  await boton.click(); await page.goBack(); await expect(hoja).toBeHidden(); await expect(page.locator('.paso-tab.active')).toHaveText(/Casos/); // Atrás solo cierra la hoja
  // Con el teclado: Enter sobre una opción que pide un archivo abre el selector de archivos
  await boton.click(); const elige = page.waitForEvent('filechooser'); await hoja.getByRole('button', { name: 'Control de puntos' }).focus(); await page.keyboard.press('Enter'); await elige;
  // Al arrastrar un archivo y detenerse sobre Archivos, la hoja se abre para soltarlo encima de lo que es
  await page.keyboard.press('Escape'); await expect(hoja).toBeHidden();
  await boton.evaluate(b => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'puntos.xlsx')); b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); }); await expect(hoja).toBeVisible();
});

test('el buscador es el mismo en todas las pestañas: busca sin tildes, en todas las Fechas, y lo escrito sigue al pasar de una a otra', async ({ page }) => {
  await abrir(page); await abrirCampana(page, MT, 'casos'); const caja = page.getByLabel('Buscar un caso');
  await expect(page.locator('.camp-t tbody tr')).toHaveCount(12); await caja.click(); await page.keyboard.type('demostración'); await expect(caja).toBeFocused(); await expect(caja).toHaveValue('demostración'); await expect(page.locator('.camp-t tbody tr')).toHaveCount(2);
  // Por código, NC, nombre, dirección o equipo; en Fechas salen los de todas las Fechas con la suya
  await caja.fill('SN-0302'); await expect(fila(page, 'CR1O2026202')).toHaveCount(1); await expect(page.locator('.camp-t tbody tr')).toHaveCount(1);
  for (const v of ['multiplicadores', 'fechas', 'resultados', 'mediciones']) { await page.locator('.paso-tab', { hasText: { multiplicadores: 'Multiplicadores', fechas: 'Fechas', resultados: 'Resultados', mediciones: 'Mediciones' }[v] }).click(); await expect(caja, `en ${v}`).toHaveValue('SN-0302'); await expect(page.locator('.camp-t tbody tr:not(.camp-fts-t)'), `en ${v}`).toHaveCount(1); }
  await page.locator('.paso-tab', { hasText: 'Fechas' }).click(); await caja.fill('ejemplo'); await expect(page.locator('.camp-t tbody tr')).toHaveCount(4); await expect(fila(page, 'DF1O2026013O00')).toContainText('Sin fecha'); await expect(fila(page, 'CR1O2026201')).toContainText('Fecha 1'); await expect(page.locator('.fecha-tabs')).toHaveCount(0);
  await page.locator('.paso-tab', { hasText: 'DA y DF' }).click(); await expect(page.locator('.camp-pert').first().locator('tbody tr')).toHaveCount(1);
  // Nada con eso: lo dice; al borrarla vuelve todo
  await caja.fill('nadie <b>'); await expect(page.locator('.camp-t').first()).toContainText('No hay casos con “nadie <b>”'); await page.getByLabel('Borrar la búsqueda').click(); await expect(caja).toHaveValue(''); await expect(page.locator('.camp-pert').first().locator('tbody tr')).toHaveCount(2);
  // Otra campaña empieza sin búsqueda
  await caja.fill('ejemplo'); await abrirCampana(page, BT, 'casos'); await expect(caja).toHaveValue(''); await expect(page.locator('.camp-t tbody tr')).toHaveCount(3);
});

test('los contadores filtran la lista y tocar el puesto la deja completa', async ({ page }) => {
  await abrir(page); const filas = page.locator('.camp-t tbody tr'); const cuentas = () => page.locator('.camp-cont button, .res-cont button').allTextContents(); const todos = page.getByRole('button', { name: 'Ver todos' });
  await abrirCampana(page, MT, 'casos'); expect(await cuentas()).toEqual(['9 Completos', '1 Faltan datos', '3 Sin fecha']); await expect(page.locator('.camp-tipos button')).toHaveText(['Todos 12', 'CR 10', 'DA 1', 'DF 1']);
  await contador(page, 'Faltan datos').click(); await expect(filas).toHaveCount(1); await expect(filas).toContainText('Faltan 2 datos'); await expect(contador(page, 'Faltan datos')).toHaveAttribute('aria-pressed', 'true'); await contador(page, 'Faltan datos').click(); await expect(filas).toHaveCount(12);
  await abrirCampana(page, MT, 'multiplicadores'); expect(await cuentas()).toEqual(['12 Todos', '10 Listos para medir', '2 Por resolver', '0 No se medirán']); await expect(page.locator('.camp-nota')).toHaveText('8 de 6 CR obligatorios listos para medir');
  await contador(page, 'Por resolver').click(); await expect(filas).toHaveCount(2); await expect(page.locator('.camp-nota')).toHaveText('1 Pendiente de validar · 1 Acceso denegado');
  // Resultados: los FT primero con lo que sigue; en el celular, de los que salieron bien solo se ve la etiqueta
  await abrirCampana(page, MT, 'resultados'); expect(await cuentas()).toEqual(['1 Dentro', '1 FT', '1 Fallida', '1 Por analizar', '1 En campo', '4 Por instalar', '1 No se mide']); const ft = page.locator('.camp-fts tr:not(.quieta)'); await expect(filas.first()).toHaveText('1 caso fuera de tolerancia1 sin avisar'); await expect(ft).toHaveCount(1); await expect(ft).toContainText('CR1O2026202'); await expect(ft.locator('.camp-feb')).toHaveText('10.45 %');
  await expect(ft).toContainText('Falta avisar a DELSUR'); await expect(ft).toContainText('Día 20 de 90, hasta el 02/12/2026'); await expect(page.locator('.camp-nota')).toHaveText('Faltan 4 CR válidas y quedan 6 por medir o analizar: pueden fallar hasta 2'); await expect(todos).toHaveCount(0);
  await contador(page, /^\d+ Dentro/).click(); await expect(filas).toHaveCount(1); await expect(filas.locator('.pil')).toHaveText('3.12 %'); await expect(filas.locator('.abajo')).toBeHidden(); await contador(page, /^\d+ Fallida/).click(); await expect(filas).toContainText('Archivo vacío');
  await filas.click(); await expect(page.locator('.modal-titulo')).toHaveText('CR1O2026203'); await page.keyboard.press('Escape');
  await todos.click(); await ft.getByRole('button', { name: 'Ver en Seguimiento FT' }).click(); await expect(page.locator('.cft')).toContainText('CR1O2026202'); await app.ejecutar(() => cerrarFT());
  await abrirCampana(page, MT, 'mediciones'); expect(await cuentas()).toEqual(['1 En campo', '1 Por descargar', '4 Retiradas']); await contador(page, 'Por descargar').click(); await expect(filas).toHaveCount(1); await expect(filas).toContainText('SN-0305');
});

test('Resultados: los FT van aparte en su bloque rojo, con cuántos son y cuántos faltan de avisar; el que vence antes, primero', async ({ page }) => {
  const datos = mes(); const g = datos.campanas[MT]; const aviso = { fecha: '2026-09-12', por: 'David García' }; const pon = (id, feb, ft) => Object.assign(g.casos[id], res(feb), { ft });
  g.obligatorios = 40; pon('CR1O2026201', 7.1, { aviso, remedicion: { normalizado: true, fecha: '2026-09-20' } }); pon('CR1O2026203', 6.2, { aviso }); pon('CR1O2026205', 100, {}); datos.analizadores.m5.fechaInstalacion = '2026-06-10'; g.casos.DA1O2026011O00.resultado = { medicion: 'valida', tolerancia: 'fuera', febNoPer: 7.4 }; Object.assign(datos.campanas[BT].casos.CR1O2026001, res(9.8));
  await abrir(page, 390, 844, { datos }); const foto = fotos(page); await abrirCampana(page, MT, 'resultados'); const titulo = page.locator('.camp-fts-t'); const ft = page.locator('.camp-fts .cod > b'); const demas = page.locator('.camp-t tbody:not(.camp-fts) .cod > b'); const color = (l, k) => l.evaluate((e, p) => getComputedStyle(e)[p], k);
  // El vencido primero y el ya normalizado al final; el normalizado y los avisados no cuentan como "sin avisar"
  await expect(titulo).toHaveText('4 casos fuera de tolerancia2 sin avisar'); await expect(ft).toHaveText(['CR1O2026205', 'CR1O2026202', 'CR1O2026203', 'CR1O2026201']); await expect(demas).toHaveCount(6); await expect(page.locator('.camp-fts')).toContainText('Plazo vencido el 08/09/2026'); await foto('ft-cel');
  // Se nota: título, borde y porcentaje en rojo, y el número de la pestaña en rojo sólido. En la compu, la fila también
  const pestana = page.locator('.paso-tab small', { hasText: 'FT' }); await expect(pestana).toHaveText('4 FT'); expect(await color(pestana, 'color')).toBe('rgb(220, 38, 38)'); expect(await color(titulo, 'backgroundColor')).toBe('rgb(254, 226, 226)'); expect(await color(page.locator('.camp-feb').first(), 'color')).toBe('rgb(220, 38, 38)'); expect(await color(page.locator('.camp-fts'), 'borderTopColor')).toBe('rgb(252, 165, 165)');
  await page.setViewportSize({ width: 1366, height: 860 }); expect(await color(page.locator('.camp-fts tr').nth(1), 'backgroundColor')).toBe('rgb(255, 247, 247)'); await foto('ft-pc'); await page.setViewportSize({ width: 390, height: 844 });
  // Con filtro o búsqueda, el título cuenta los que se ven; sin FT no hay bloque y sin nada más no queda una tarjeta vacía
  await contador(page, /FT/).click(); await expect(ft).toHaveCount(4); await expect(page.locator('.camp-t tbody')).toHaveCount(1); await expect(contador(page, /Dentro/)).toHaveCount(0); await contador(page, /En campo/).click(); await expect(titulo).toHaveCount(0); await expect(demas).toHaveText(['CR1O2026204']);
  await page.getByRole('button', { name: 'Ver todos' }).click(); await page.getByLabel('Buscar un caso').fill('SN-0302'); await expect(titulo).toHaveText('1 caso fuera de tolerancia1 sin avisar'); await expect(demas).toHaveCount(0); await page.getByLabel('Buscar un caso').fill('');
  // Las DA y DF solo se informan; en BT no se avisa a DELSUR. En Fechas el FT también va en rojo
  await page.locator('.camp-tipos').getByRole('button', { name: /^DA/ }).click(); await expect(titulo).toHaveText('1 DA fuera de toleranciaSolo informativo'); await abrirCampana(page, BT, 'resultados'); await expect(titulo).toHaveText('1 caso fuera de tolerancia');
  await abrirCampana(page, MT, 'fechas'); await page.locator('.fecha-tab', { hasText: 'Fecha 1' }).click(); await expect(page.locator('.camp-toca .txt-rojo')).toHaveText('4 FT');
});

test('Resultados: cada caso con su avance, la barra reparte todos los casos y el color solo sale donde hay algo que ver', async ({ page }) => {
  const datos = mes(); const g = datos.campanas[MT]; const a = datos.analizadores;
  g.casos.CR1O2026203.resultado = { medicion: 'revisar', nota: 'Fases que no coinciden' }; // hoy es 23/9
  Object.assign(a, { p1: inst('SN-0401', 'CR1O2026206', '2026-09-14', '2026-09-21'), p2: inst('SN-0402', 'CR1O2026207', '2026-09-23', '2026-09-30'), p3: inst('SN-0403', 'CR1O2026208', '2026-09-25', '2026-10-02') });
  await abrir(page, 390, 844, { datos }); const foto = fotos(page); await abrirCampana(page, MT, 'resultados'); const der = c => fila(page, c).locator('.res-av'); const color = (l, k = 'color') => l.evaluate((e, p) => getComputedStyle(e)[p], k); const ancho = async l => parseFloat(await l.evaluate(e => e.style.width || e.style.left));
  // A la derecha: el FebNoPer sobre el límite de 5 %, y en campo el retiro con los días que lleva
  await expect(der('CR1O2026201')).toHaveText('3.12 %de 5 %'); expect(await ancho(der('CR1O2026201').locator('.res-esc i'))).toBeCloseTo(62.4, 1);
  await expect(der('CR1O2026204')).toHaveText('Retiro mañanadía 7 de 8'); expect(await ancho(der('CR1O2026204').locator('.res-barra i'))).toBeCloseTo(87.5, 1);
  await expect(der('CR1O2026206')).toHaveText('Retiro lun 21/9atrasado 2 días'); expect(await ancho(der('CR1O2026206').locator('.res-barra i'))).toBe(100);
  await expect(der('CR1O2026207')).toHaveText('Retiro mié 30/9instalado hoy'); await expect(der('CR1O2026208')).toHaveText('Programadase instala vie 25/9'); await expect(der('CR1O2026203')).toHaveText('Por revisar'); await expect(der('CR1O2026205')).toHaveText('Por descargar');
  // El círculo dice el estado también a quien no lo ve; los FT van en su bloque, sin círculo
  for (const [c, t] of [['CR1O2026201', 'Dentro'], ['CR1O2026203', 'Por revisar'], ['CR1O2026204', 'En campo'], ['CR1O2026205', 'Por analizar'], ['CR1O2026208', 'Por instalar'], ['CR1O2026210', 'No se mide']]) await expect(fila(page, c).getByRole('img', { name: t }), c).toHaveCount(1);
  await expect(page.locator('.camp-fts .res-ic')).toHaveCount(0);
  // La barra suma todos los casos
  const partes = await page.locator('.res-tira i').evaluateAll(l => l.map(e => [e.className.trim(), Number(e.style.flexGrow)])); expect(partes).toEqual([['dentro', 1], ['ft', 1], ['revisar', 1], ['analizar', 1], ['campo', 3], ['instalar', 2], ['sin_medir', 1]]);
  // Poco color: texto oscuro; ámbar solo en lo que hay que revisar o va atrasado
  const oscuro = await color(der('CR1O2026201').locator('.pil')); for (const c of ['CR1O2026204', 'CR1O2026205', 'CR1O2026206']) expect(await color(der(c).locator('.pil')), c).toBe(oscuro);
  expect(await color(der('CR1O2026203').locator('.pil'))).toBe('rgb(169, 77, 8)'); expect(await color(der('CR1O2026206').locator('small'))).toBe('rgb(169, 77, 8)'); await foto('res-estados');
  await contador(page, /En campo/).click(); await expect(page.locator('.camp-t tbody tr')).toHaveCount(3); await expect(page.locator('.res-tira .baja')).toHaveCount(6); await expect(page.locator('.res-viendo')).toContainText('Viendo 3 de 10 casos'); await contador(page, /En campo/).click(); await expect(page.locator('.res-tira .baja')).toHaveCount(0);
  // Las DA no hablan de dentro: válidas
  await page.locator('.camp-tipos').getByRole('button', { name: /^DA/ }).click(); await expect(page.locator('.res-cont')).toHaveText('1 Por analizar');
  // Nada cortado ni encimado, en celulares angostos y en la compu
  for (const w of [320, 360, 768, 1024, 1366, 1920]) { await page.setViewportSize({ width: w, height: 860 }); await page.locator('.camp-tipos').getByRole('button', { name: /^CR/ }).click();
    await expect(page.locator('.res-total')).toBeVisible({ visible: w >= 1024 }); const mal = await page.evaluate(() => [...document.querySelectorAll('.res-cont button, .res-cont span, .res-av, .res-av *')].filter(e => e.clientWidth && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)); expect(mal, `${w}`).toEqual([]); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${w}`).toBeLessThanOrEqual(0); }
});

test('Casos, Fechas y Mediciones con el estilo de Resultados: barra de resumen, círculo por caso y lo importante a la derecha', async ({ page }) => {
  const datos = mes(); datos.campanas[MT].casos.CR1O2026206.mult = {}; datos.campanas[MT].casos.CR1O2026206.programa.equipo = 'SN-0203'; Object.assign(datos.analizadores, { p1: inst('SN-0401', 'CR1O2026208', '2026-09-25', '2026-10-02'), p2: inst('SN-0402', 'CR1O2026207', '2026-09-14', '2026-09-21') });
  await abrir(page, 390, 844, { datos }); const der = c => fila(page, c).locator('.res-av'); const icono = (c, t) => expect(fila(page, c).getByRole('img', { name: t }), c).toHaveCount(1); const partes = sel => page.locator(`${sel} .res-tira i`).evaluateAll(l => l.map(e => [e.className.trim(), Number(e.style.flexGrow)]));
  // Casos: al que le faltan datos y no tiene Fecha cuenta en los dos números, pero va una vez en la barra
  await abrirCampana(page, MT, 'casos'); expect(await partes('.res-resumen')).toEqual([['dentro', 9], ['revisar', 1], ['instalar', 2]]); await expect(der('CR1O2026201').first()).toHaveText('Fecha 1jue 3/9'); await expect(der('CR1O2026209')).toHaveText('Faltan 2 datosSin fecha'); await expect(der('CR1O2026210')).toHaveText('Sin fecha');
  await icono('CR1O2026204', 'Datos completos'); await icono('CR1O2026209', 'Faltan datos'); await icono('CR1O2026210', 'Sin fecha'); await contador(page, 'Sin fecha').click(); await expect(page.locator('.camp-t tbody tr')).toHaveCount(3); await expect(page.locator('.res-viendo')).toContainText('Viendo 3 de 12 casos');
  await page.locator('.camp-tipos').getByRole('button', { name: /^DA/ }).click(); await expect(page.locator('.camp-t tbody tr')).toHaveCount(1); await expect(page.locator('.res-cont')).toHaveText('1 Completo'); // al cambiar de tipo se ve completo
  // Fechas: el avance en cada mosaico y en la tarjeta: equipos asignados, días en campo o cómo salieron
  await abrirCampana(page, MT, 'fechas'); const ancho = n => page.locator('.fecha-tab', { hasText: n }).locator('.res-barra i').evaluate(e => parseFloat(e.style.width)); const equipos = page.locator('.camp-equipos'); expect(await ancho('Fecha 1')).toBe(100); expect(await ancho('Fecha 2')).toBeCloseTo(87.5, 1);
  await page.locator('.fecha-tab', { hasText: 'Fecha 2' }).click(); await expect(page.locator('.camp-fecha-t p')).toHaveText('Del mié 16/9 al jue 24/9, día 7 de 8'); expect(await partes('.camp-equipos')).toEqual([['campo', 7], ['instalar', 1]]); await icono('CR1O2026204', 'Con equipo');
  await page.locator('.fecha-tab', { hasText: 'Fecha 1' }).click(); expect(await partes('.camp-equipos')).toEqual([['dentro', 1], ['ft', 1], ['fallida', 1], ['analizar', 1]]);
  // Un solo aviso se lee de una vez; varios quedan en una línea que se abre al tocarla
  await page.locator('.fecha-tab', { hasText: 'Fecha 4' }).click(); await expect(page.locator('.camp-avisos li')).toHaveText(['1 sin multiplicador']); await expect(page.locator('.camp-avisos li')).toBeVisible(); await expect(page.locator('.camp-avisos > button')).toHaveCount(0);
  await app.ejecutar(k => asignarEquipo(k, 'CR1O2026207', 'SN-0203'), MT); const abre = page.locator('.camp-avisos > button'); await expect(abre).toContainText('2 cosas por revisar'); await expect(page.locator('.camp-avisos li').first()).toBeHidden(); await abre.click(); await expect(page.locator('.camp-avisos li').first()).toBeVisible(); await expect(abre).toHaveAttribute('aria-expanded', 'true'); await abre.click(); await expect(page.locator('.camp-avisos li').first()).toBeHidden();
  // Mediciones: el nombre del cliente y, a la derecha, el retiro, los días que midió o cuándo se instala
  await abrirCampana(page, MT, 'mediciones'); await expect(der('CR1O2026204')).toHaveText('Retiro mañanadía 7 de 8'); await expect(der('CR1O2026207')).toHaveText('Retiro lun 21/9atrasado 2 días'); await expect(der('CR1O2026208')).toHaveText('Programadase instala vie 25/9'); await expect(der('CR1O2026205')).toHaveText('Por descargarretirado el 18/9'); await expect(der('CR1O2026201')).toHaveText('8 díasdel 3/9 al 11/9');
  await expect(page.locator('.camp-t .cod > b')).toHaveText(['CR1O2026207', 'CR1O2026204', 'CR1O2026208', 'CR1O2026205', 'CR1O2026201', 'CR1O2026202', 'CR1O2026203', 'DA1O2026011O00']); // en campo primero, y de esos el que se retira antes
  await expect(fila(page, 'CR1O2026201')).toContainText('TIENDA EL EJEMPLO'); await icono('CR1O2026205', 'Por descargar'); await page.getByLabel('Buscar un caso').fill('tienda el ejemplo'); await expect(page.locator('.camp-t tbody tr')).toHaveCount(2);
});

test('Fechas: cada una dice en qué va, lo que toca es el único botón azul y lo demás queda en ⋯', async ({ page }) => {
  await abrir(page); const foto = fotos(page); await abrirCampana(page, MT, 'fechas'); const tarjeta = page.locator('.camp-fecha'); const azul = tarjeta.locator('.camp-b.p'); const ir = n => page.locator('.fecha-tab', { hasText: n }).click();
  expect(await page.locator('.fecha-tab').allTextContents()).toEqual(['Fecha 13/9Medida', 'Fecha 216/9En campo', 'Fecha 310/9Por descargar', 'Fecha 428/9Faltan 2', 'Fecha 5Sin díaFaltan 1', 'Sin fecha3 casos1 listo']);
  // Abre la primera a la que le faltan equipos, con su mosaico a la vista
  await expect(page.locator('.fecha-tab.activo')).toContainText('Fecha 4'); await expect(page.locator('.fecha-tab.activo')).toBeInViewport({ ratio: 1 }); await expect(azul).toHaveText('Asignar los 2 equipos'); await expect(tarjeta).toContainText('Del lun 28/9 al mar 6/10'); await foto('fechas-cel');
  await tarjeta.getByLabel('Más de la Fecha 4').click(); await expect(tarjeta.locator('.camp-menu-l button')).toHaveText(['Copiar tabla', 'Exportar Excel', 'Enviar a Despachos']); await expect(tarjeta.getByRole('button', { name: 'Enviar a Despachos' })).toBeDisabled();
  // Asignados: lo que toca es enviarla a Despachos
  await app.ejecutar(k => { asignarEquipo(k, 'CR1O2026206', 'SN-0201'); asignarEquipo(k, 'CR1O2026207', 'SN-0202'); }, MT); await expect(azul).toHaveText('Enviar a Despachos'); await expect(page.locator('.fecha-tab.activo')).toContainText('Con equipos');
  await ir('Fecha 1'); await expect(azul).toHaveCount(0); await expect(tarjeta.locator('.camp-toca p')).toHaveText('1 dentro, 1 FT, 1 fallida, 1 por analizar'); await ir('Fecha 2'); await expect(azul).toHaveCount(0); await expect(tarjeta.locator('.camp-toca p')).toHaveText('1 equipo en campo, se retira el jue 24/9'); await ir('Fecha 3'); await expect(azul).toHaveText('Registrar descargas (1)');
  // Los días se cambian solo cuando hace falta; a la que no los tiene se le piden
  const dias = tarjeta.locator('input[type=date]'); await expect(dias).toHaveCount(0); await tarjeta.getByRole('button', { name: 'Cambiar' }).click(); await expect(dias).toHaveCount(2); await tarjeta.getByLabel('Retiro de la Fecha 3').fill('2026-09-21'); await expect(tarjeta).toContainText('al lun 21/9'); await tarjeta.getByRole('button', { name: 'Listo' }).click(); await expect(dias).toHaveCount(0);
  await ir('Fecha 5'); await expect(tarjeta).toContainText('Pon los días de instalación y de retiro'); await expect(dias).toHaveCount(2);
  // En el celular la Fecha de un caso se cambia al tocar su equipo
  await ir('Fecha 4'); await page.getByLabel('Equipo de CR1O2026206').click(); await page.locator('.eqf-modal').getByLabel('Fecha de CR1O2026206').selectOption('2'); expect((await app.escrituras()).at(-1)).toEqual(['update', `campanas/${MT}/casos/CR1O2026206/programa`, { fecha: '2' }]); await page.keyboard.press('Escape'); await expect(fila(page, 'CR1O2026206')).toHaveCount(0);
  await ir('Sin fecha'); await expect(tarjeta).toContainText('Sin fecha, 3 casos'); await expect(tarjeta).toContainText('Solo 1 está listo para medir'); await page.getByLabel('Fecha de DF1O2026013O00').selectOption('4'); await expect(page.locator('.camp-t tbody tr')).toHaveCount(2);
});

// Lo encimado, cortado o fuera de la pantalla, medido por los renglones de cada texto
const encimado = () => {
  document.getAnimations().forEach(a => { try { a.finish(); } catch { a.cancel(); } }); // la pantalla entra con una transición
  const W = document.documentElement.clientWidth; const mal = new Set(); const textos = []; const w = document.createTreeWalker(document.querySelector('.camp'), NodeFilter.SHOW_TEXT);
  const fijo = e => e.closest('.camp-barra, .camp-top') ? 1 : 0; const corto = n => n.textContent.trim().slice(0, 24);
  while (w.nextNode()) {
    const n = w.currentNode; const e = n.parentElement; if (!n.textContent.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; const tira = e.closest('.pasos-tabs, .fecha-tabs'); const q = document.createRange(); q.selectNodeContents(n); const tope = getComputedStyle(e).textOverflow === 'ellipsis' ? e.getBoundingClientRect().right : Infinity; // un nombre largo termina en …
    for (const c of q.getClientRects()) { const r = { left: c.left, right: Math.min(c.right, tope), top: c.top, bottom: c.bottom }; if (r.right - r.left < 2) continue; if (!tira && (r.right > W + 1 || r.left < -1)) mal.add(`fuera: ${corto(n)}`); const k = e.closest('.camp-lista, .camp-fecha, .caso-cab, .cft-sigue')?.getBoundingClientRect(); if (k && (r.right > k.right + 1 || r.left < k.left - 1)) mal.add(`se sale de su tarjeta: ${corto(n)}`); if (!tira || (r.left >= 0 && r.right <= W)) textos.push({ n, r, f: fijo(e) }); }
  }
  textos.forEach((a, i) => textos.slice(i + 1).forEach(b => { if (a.n !== b.n && a.f === b.f && Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 1.5 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 6) mal.add(`encimado: ${corto(a.n)} con ${corto(b.n)}`); }));
  document.querySelectorAll('.camp button, .camp .pil').forEach(b => { if (b.checkVisibility({ visibilityProperty: true }) && b.scrollWidth > b.clientWidth + 1 && getComputedStyle(b, '::after').position !== 'absolute') mal.add(`cortado: ${b.textContent.trim().slice(0, 24)}`); }); document.querySelectorAll('.camp .tabla-scroll').forEach(t => { if (t.scrollWidth > t.clientWidth + 1) mal.add(`tabla ${t.scrollWidth - t.clientWidth} px más ancha que su tarjeta`); });
  if (document.documentElement.scrollWidth > W) mal.add('la página se corre a los lados'); if (textos.length < 20) mal.add(`solo ${textos.length} textos a la vista`); return [...mal];
};
for (const [quien, anchos] of [['celular', [320, 390, 768]], ['compu', [1024, 1366, 1920]]]) {
  test(`nada encimado, cortado ni fuera de su tarjeta en ninguna pestaña: ${quien}`, async ({ page }) => {
    await abrir(page, anchos[0], 900);
    for (const width of anchos) {
      await page.setViewportSize({ width, height: 900 });
      for (const [clave, v, antes] of [[MT, 'precampana'], [MT, 'casos'], [MT, 'multiplicadores'], [MT, 'fechas'], [MT, 'fechas', k => cambiarDiasFecha(k, '4')], [MT, 'fechas', k => setFechaTab(k, 'sin')], [MT, 'resultados'], [MT, 'perturbaciones'], [MT, 'mediciones'], [BT, 'casos'], [BT, 'fechas'], [BT, 'resultados']]) { await abrirCampana(page, clave, v); if (antes) await app.ejecutar(antes, clave); expect(await page.evaluate(encimado), `${clave} ${v} a ${width}`).toEqual([]); }
    }
  });
}

test('la lista primero: el primer caso queda arriba y el buscador con Archivos sigue a la vista al bajar', async ({ page }) => {
  await abrir(page); const y = async () => Math.round((await page.locator('.camp-t tbody tr').first().boundingBox()).y); const alto = {};
  for (const [quien, width, height] of [['cel', 390, 844], ['pc', 1366, 768]]) { await page.setViewportSize({ width, height }); for (const v of ['casos', 'resultados', 'fechas']) { await abrirCampana(page, BT, v); alto[`${quien} ${v}`] = await y(); } await abrirCampana(page, MT, 'resultados'); alto[`${quien} todos`] = await y(); }
  if (process.env.FOTOS) console.log(JSON.stringify(alto));
  expect(alto['cel casos']).toBeLessThan(530); expect(alto['cel resultados']).toBeLessThan(570); expect(alto['cel todos']).toBeLessThan(655); expect(alto['pc todos']).toBeLessThan(520); expect(alto['cel fechas']).toBeLessThan(700); expect(alto['pc casos']).toBeLessThan(495); expect(alto['pc resultados']).toBeLessThan(520); expect(alto['pc fechas']).toBeLessThan(660);
  for (const [width, height] of [[390, 500], [1366, 420]]) { await page.setViewportSize({ width, height }); await abrirCampana(page, MT, 'casos'); await page.evaluate(() => scrollTo(0, 400)); await expect(page.getByLabel('Buscar un caso')).toBeInViewport(); await expect(page.locator('.camp-arch [data-abre]')).toBeInViewport(); }
});

test('Sigue ahora: lleva a lo que toca con su filtro, no tapa el plazo y fuera de la primera pestaña queda en un renglón', async ({ page }) => {
  const datos = mes(); for (const x of Object.values(datos.campanas[BT].casos)) Object.assign(x, { ct: x.ct || 'CT1', lat: 13.7, lng: -89.2 }); await abrir(page, 390, 844, { datos }); const sigue = page.locator('.cft-sigue'); const alto = async () => (await sigue.boundingBox()).height;
  await abrirCampana(page, MT, 'precampana'); await expect(sigue.locator('h2')).toHaveText(/^Completar la precampaña \(\d+ de 8 pasos\)$/); const entero = await alto();
  const plazo = await page.locator('.caso-cab .cft-plazo').boundingBox(); expect((await sigue.boundingBox()).y).toBeGreaterThan(plazo.y + plazo.height); // montada sobre el azul, sin tapar la barra
  await abrirCampana(page, MT, 'casos'); expect(await alto()).toBeLessThan(entero - 40); await sigue.getByRole('button', { name: 'Abrir la precampaña' }).click(); await expect(page.locator('.paso-tab.active')).toContainText('Precampaña');
  // Con cada paso, su botón: a la pestaña y con el filtro puesto
  await app.ejecutar(async k => { const { state } = await import('/js/state.js'); const { render } = await import('/js/views/render.js'); const c = Object.values(state.campanas[k].casos); c.forEach(x => Object.assign(x, { nc: '1', medidor: 'M1', alimentador: 'AL1', urbanidad: 'U', direccion: 'X' })); delete c[0].medidor; render(); }, BT); await abrirCampana(page, BT, 'resultados');
  await sigue.getByRole('button', { name: /^Ver (el caso|los \d+ casos)$/ }).click(); await expect(page.locator('.paso-tab.active')).toContainText('Casos'); await expect(page.locator('.res-cont .sel')).toContainText('Faltan datos');
});

test('en la compu: las columnas de cada pestaña, las gráficas desde la fila y los TXT con el botón de la barra', async ({ page }) => {
  const datos = mes(); datos.campanas[MT].casos.CR1O2026201.resultado = { medicion: 'valida', tolerancia: 'dentro', febNoPer: 3.12, origen: 'txt', graficas: true, analisis: { estado: 'VALIDA', febNoPer: 0.0312, registros: 700 } };
  await abrir(page, 1366, 860, { datos }); const cab = () => page.locator('.camp-t').first().locator('thead th').allTextContents(); const foto = fotos(page);
  const debe = { casos: ['Caso', 'NC', 'Dirección', 'CT/DS', 'Medidor', 'Alimentador', 'Urbanidad', 'Fecha'], multiplicadores: ['Caso', 'Alimentador', 'Configuración', 'TAP', 'ECAMEC', 'DRANETZ', 'TI', 'X medidor', 'Testblock', 'Estado'], fechas: ['Caso', 'Tipo de instalación', 'Multiplicador ECAMEC', 'TI', 'Testblock', 'Equipo', 'Fecha'],
    resultados: ['Caso', 'Fecha', 'Equipo', 'Instalado', 'Retirado', 'Resultado', 'Detalle'], perturbaciones: ['Caso', 'Área', 'Equipo', 'Medición', 'Subida'], mediciones: ['Caso', 'Equipo', 'Dirección', 'Instalado', 'Retiro', 'Etapa'] };
  for (const [v, l] of Object.entries(debe)) { await abrirCampana(page, MT, v); expect(await cab(), v).toEqual(l); await foto(`campana-${v}-pc`); } await abrirCampana(page, BT, 'fechas'); expect(await cab()).toEqual(['Caso', 'Dirección', 'CT/DS', 'Medidor', 'Equipo', 'Fecha']);
  await abrirCampana(page, MT, 'resultados'); await expect(fila(page, 'CR1O2026201').getByTitle('Ver gráficas de voltaje y corriente')).toBeVisible(); const recalcular = page.locator('.camp-acc').getByRole('button', { name: 'Recalcular' }); await expect(recalcular).toBeVisible(); await abrirCampana(page, BT, 'resultados'); await expect(recalcular).toHaveCount(0); // sin TXT que recalcular
  const elige = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'Analizar TXT' }).click(); expect((await elige).isMultiple()).toBe(true);
  // Archivos sale debajo de su botón y no tapa la barra
  const boton = page.locator('.camp-arch [data-abre]'); await boton.click(); const hoja = await page.getByRole('dialog', { name: 'Archivos de la campaña' }).boundingBox(); const b = await boton.boundingBox(); expect(hoja.y).toBeGreaterThanOrEqual(b.y + b.height); expect(hoja.x + hoja.width).toBeLessThanOrEqual(1366); expect(hoja.y + hoja.height).toBeLessThanOrEqual(860); await foto('archivos-pc');
});

test('las etiquetas de estado son ícono y texto en color, sin rectángulo', async ({ page }) => {
  await abrir(page); const de = sel => page.evaluate(q => [...document.querySelectorAll(q)].filter(e => e.getClientRects().length).map(e => { const c = getComputedStyle(e); const i = getComputedStyle(e, '::before'); return { t: e.textContent.trim(), fondo: c.backgroundColor, borde: c.borderTopWidth, color: c.color, icono: i.content === 'none' ? '' : i.maskImage.slice(0, 4) }; }), sel);
  const VISTAS = { inicio: () => switchTab('dashboard'), campanas: () => switchTab('campanas'), reclamos: () => switchTab('reclamos'), ft: () => switchTab('ft'), control: () => switchTab('control'), equipos: () => switchTab('inventario') };
  const plano = l => { for (const e of l) expect(e, e.t).toMatchObject({ fondo: 'rgba(0, 0, 0, 0)', borde: '0px' }); return l.length; }; const TODAS = '.pil, .tg, .tag, .badge, .rec-bd, .ftc-estado, .ftc-feb, .cc-area, .eq-area, .rec-area-chip, .cuenta, .ctl-dias, .paso-tab small'; let n = 0;
  for (const v of ['casos', 'multiplicadores', 'fechas', 'resultados', 'mediciones']) { await abrirCampana(page, MT, v); n += plano(await de(TODAS)); }
  await abrirCampana(page, MT, 'multiplicadores'); const mul = await de('.camp-t .pil'); expect(mul.find(e => e.t.startsWith('Pendiente de validar'))).toMatchObject({ color: 'rgb(169, 77, 8)', icono: 'url(' }); await page.evaluate(() => goBack());
  for (const f of Object.values(VISTAS)) { await page.evaluate(f); n += plano(await de(TODAS)); } expect(n).toBeGreaterThan(20);
});
