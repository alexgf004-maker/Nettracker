// Archivos que se sueltan, se pegan o se eligen en cualquier pantalla: qué es cada uno, a dónde va y abrirlos uno tras
// otro en su ventana de siempre. Todos los datos son inventados.
const { test, expect } = require('@playwright/test');
const XLSX = require('xlsx');
const fixture = require('./fixture');
const { abrirApp, cerrarAlerta, enArchivos } = require('./helpers');

let app;
test.afterEach(() => { expect(app.errores, 'errores de JavaScript en la página').toEqual([]); });

// ── Archivos inventados ──
const libro = (name, hojas) => {
  const wb = XLSX.utils.book_new(); Object.entries(hojas).forEach(([h, filas]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(filas), h));
  return { name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) };
};
const texto = (name, t, mimeType = 'text/plain') => ({ name, mimeType, buffer: Buffer.from(t) });
const PNG = { name: 'poste.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') };
// Medición de 144 registros cada 10 minutos a la tensión que se pida
const txt = (name, u = 120) => {
  const enc = ['Fecha y Hora']; for (const p of [1, 2, 3]) enc.push(`U${p}Max [V]`, `U${p} [V]`, `U${p}Min [V]`); for (const p of [1, 2, 3]) enc.push(`I${p}Max [A]`, `I${p} [A]`, `I${p}Min [A]`);
  while (enc.length < 71) enc.push(`Otra${enc.length} [x]`); enc.push('PST1 [p.u]', 'PST2 [p.u]', 'PST3 [p.u]', '');
  const filas = Array.from({ length: 144 }, (_, i) => {
    const f = [`${String(1 + Math.floor(i / 144)).padStart(2, '0')}/10/2026 ${String(Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}:00.000`, u + 1, u, u - 1, u + 1, u, u - 1, 0, 0, 0, 50, 30, 10, 50, 30, 10, 0, 0, 0];
    while (f.length < 71) f.push(0); return [...f, 0.5, 0.5, 0, 10000].join(',');
  });
  return texto(name, [enc.join(','), ...filas].join('\r\n'));
};
const listado = (name, titulo, casos) => {
  const filas = Array.from({ length: 10 }, () => []); filas[4] = [, , , , , , , titulo]; filas[7] = [, , 'DISTRIBUIDORA', , , 'DELSUR', , , , , 'PERIODO', , , 'OCTUBRE- 2026'];
  filas.push([, 'Número SIGET', , 'Id del Usuario', , , , , 'Nombre del  Usuario', , , 'Dirección', , , , , , 'Fecha Colocación', , 'Departamento', 'Municipio']);
  casos.forEach(([codigo, nc]) => filas.push([, codigo, , nc, , , , , 'USUARIO ' + nc, , , 'COLONIA X', , , 'CALLE 1', , '12', , , 'LA LIBERTAD', 'SANTA TECLA'])); return libro(name, { DetaSorteoCPT: filas });
};
// ZIP sin comprimir, como lo haría otro programa: { ruta, bytes, utf8 }; sin utf8 los nombres van con el código viejo
const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const zip = (name, dentro) => {
  const partes = []; const indice = []; let pos = 0;
  dentro.forEach(([ruta, datos, utf8 = true]) => {
    const n = Buffer.from(ruta, utf8 ? 'utf8' : 'latin1'); const bandera = utf8 ? 0x800 : 0; const h = Buffer.alloc(30); const c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(bandera, 6); h.writeUInt32LE(crc(datos), 14); h.writeUInt32LE(datos.length, 18); h.writeUInt32LE(datos.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(bandera, 8); c.writeUInt32LE(crc(datos), 16); c.writeUInt32LE(datos.length, 20); c.writeUInt32LE(datos.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    partes.push(h, n, datos); indice.push(c, n); pos += 30 + n.length + datos.length;
  });
  const cd = Buffer.concat(indice); const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(dentro.length, 8); fin.writeUInt16LE(dentro.length, 10); fin.writeUInt32LE(cd.length, 12); fin.writeUInt32LE(pos, 16);
  return { name, mimeType: 'application/zip', buffer: Buffer.concat([...partes, cd, fin]) };
};
const LISTADO_MT = listado('Listado MT octubre.xlsx', 'MEDIA TENSION', [['CR1O2026201', 111], ['CR1O2026202', 222], ['CR1O2026203', 333]]);
const CONTROL = libro('Puntos de control.xlsx', { LISTADO: [
  ['CONF', 'Punto de Control', 'NC', 'Tipo de punto de control', 'Nivel de Tensión', 'Fecha de Colocación', 'Fecha de Retiro', 'Tipo de Instalacion', 'Tipo de Medicion', 'comprobacion bdth', 'TARIFA', 'URBANIDAD', 'CENTROMTBT', 'POTENCIA INSTALADA', 'ALIMENTADOR', 'NOMBRE', 'DIRECCION', 'MUNICIPIO', 'VOLTAJE', 'MEDIDOR', 'FASES'],
  [111, 'CR1O2026001', 901, 'B', 'BT', '', '', 'MONOFÁSICO', 'MEDICIONES', '', 212, 'U', 'DS108258', 37.5, 'AL091', 'USUARIO 901', 'CALLE 1', 231, 23000, 1453689, 'A']] });
const MULTIPLICADORES = libro('Multiplicadores octubre.xlsx', { Listado: [['NC', 'CÓDIGO SIGET', 'NOMBRE'], [901, 'CR1O2026001', 'USUARIO 901']], Multiplicadores: [
  ['ESTADO', 'Código SIGET', 'NC', 'Alimentador', 'Configuración ', 'Posición de TAP', 'Nivel de tensión según TAP (KV)', 'Nivel de Baja Tensión (V)', 'Multiplicador ECAMEC', 'Multiplicador DRANETZ', 'X medidor', 'TI', 'Testblock', 'Fecha de instalación', 'Fecha de retiro', 'EQUIPO'],
  ['Realizado', 'CR1O2026001', 901, 'AL091-23000', 'Delta', 1, 13860, 240, '13860/240', 57.75, 160, '800/5', 'Sí', '2026-10-01', '2026-10-09', 'SN-105']] });
const PROGRAMACION = libro('Programacion octubre.xlsx', { 'DATA GENERAL': [
  ['Número SIGET', 'Id del Usuario', 'Nombre del Usuario   4', 'DIRECCIÓN', 'Municipio  7', 'Fecha instalación', 'Transformador', 'Alimentador   16', 'TIPO  B/R', 'TIPO 2  BT/MT', 'EMPRESA'],
  ['CR1O2026001', 901, 'USUARIO 901', 'X', 'Y', new Date(Date.UTC(2026, 9, 2)), 'CT1', 'AL014', 'B', 'BT', 'C&S'], ['CR1O2026002', 902, 'USUARIO 902', 'X', 'Y', new Date(Date.UTC(2026, 9, 5)), 'CT1', 'AL014', 'B', 'BT', 'C&S']] });
const PLANILLAS = libro('Planillas instaladas.xlsx', { Instalaciones: [
  ['CAMPAÑA', 'NÚMERO DGEHM', 'ID DE USUARIO', 'N° DE EQUIPO', 'NOMBRE DE USUARIO', 'DIRECCIÓN', 'MUNICIPIO', 'FECHA DE INSTALACIÓN', 'HORA DE INSTALACIÓN', 'FECHA DE RETIRO', 'HORA DE RETIRO', 'TRANSFORMADOR DS', 'MEDIDOR', 'TIPO M / T / M2 USUARIO', 'LECTURA INICIAL (kWh)', 'LECTURA FINAL (kWh)', 'OBSERVACIÓN INSTALACIÓN USUARIO'],
  ['Regulación (CR)', 'CR1O2026001', '901', 'SN 105', 'USUARIO 901', 'X', 'Y', '01/10/2026', '8:10', '09/10/2026', '12:30', 'CT9', 'M-9', 'T', 48000, 50000, 'LEC (1) 100 - 200 - 300 X80']] });
const DESPACHO = libro('Despacho.xlsx', { Hoja1: [['Número SIGET', 'Equipo', 'Nombre del Usuario', 'Fecha instalación', 'Fecha retiro', 'Transformador'], ['CR1O2026001', 'SN-105', 'USUARIO 901', '01/10/2026', '09/10/2026', 'CT9']] });
const COORDENADAS = libro('coor.xlsx', { Hoja1: [['IDCLIENTE', 'COORDX', 'COORDY'], [901, 13.7001, -89.21], [902, 13.6, -89.2]] });
const VALIDACION = libro('Por validar.xlsx', { Hoja1: [['NC', 'CÓDIGO SIGET', 'NOMBRE', 'DIRECCIÓN', 'CORTE', 'MEDIDOR'], [901, 'CR1O2026001', 'USUARIO 901', 'X', 'DS1', 'M1'], [902, 'CR1O2026002', 'USUARIO 902', 'X', 'DS2', 'M2']] });
const EQUIPOS = libro('Inventario.xlsx', { Hoja1: [['NO_SERIE', 'MODELO', 'MARCA', 'VIÑETA', 'ESTADO'], ['SN-100', 'PQ-1', 'X', 'V1', ''], ['SN-900', 'PQ-1', 'X', 'V900', '']] });
const OTRO = libro('Presupuesto.xlsx', { Hoja1: [['Cantidad', 'Descripción', 'Precio'], [1, 'Algo', 10]] });

// Campaña de BT ya importada: el 001 fuera de tolerancia (con estudio), el 002 y el 003 sin medir
const BT = '2026-10_CPT-BT';
const caso = (codigo, nc, extra = {}) => ({ codigoEnte: codigo, codigo, tipo: codigo.slice(0, 2), nc: String(nc), nombre: 'USUARIO ' + nc, direccionEnte: 'COLONIA X, SANTA TECLA', tipoInstalacion: 'MONOFÁSICO', urbanidad: 'U', ...extra });
const datos = (extra = {}) => {
  const d = JSON.parse(JSON.stringify(fixture));
  d.campanas = { [BT]: { anio: 2026, mes: 10, area: 'CPT BT', casos: { CR1O2026001: caso('CR1O2026001', 901, { resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: 8, origen: 'manual' } }), CR1O2026002: caso('CR1O2026002', 902), CR1O2026003: caso('CR1O2026003', 903) } } };
  return Object.assign(d, extra);
};

// Suelta los archivos en el centro de lo que se diga (o los pega); devuelve cómo se veía mientras se arrastraban
const soltar = (page, archivos, { en = '#app', tipo = 'drop' } = {}) => page.evaluate(([archivos, en, tipo]) => {
  const dt = new DataTransfer();
  archivos.forEach(a => dt.items.add(new File([Uint8Array.from(atob(a.b64), c => c.charCodeAt(0))], a.name, { type: a.mimeType, lastModified: a.fecha || 0 })));
  const el = [...document.querySelectorAll(en)].at(-1); const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = Math.min(r.top + r.height / 2, innerHeight - 4);
  if (tipo === 'paste') { window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y })); const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }); el.dispatchEvent(ev); return ev.defaultPrevented; }
  const ev = t => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt, clientX: x, clientY: y }));
  ev('dragover'); const antes = { todo: document.body.classList.contains('soltar-aqui'), zonas: document.querySelectorAll('.soltar-zona').length };
  if (tipo === 'drop') ev('drop'); return antes;
}, [archivos.map(a => ({ name: a.name, mimeType: a.mimeType, fecha: a.fecha, b64: a.buffer.toString('base64') })), en, tipo]);
const lista = page => page.locator('.modal.arc');
const fila = (page, nombre) => lista(page).locator('.arc-fila', { hasText: nombre });
const abrir = async (page, opciones = {}) => { app = await abrirApp(page, { usuario: 'Francisco Chulo', excel: true, datos: datos(), ...opciones }); await cerrarAlerta(page); };
const titulo = page => lista(page).locator('.modal-titulo');
const seguir = page => lista(page).getByRole('button', { name: /^Seguir con/ });

test('reconoce cada archivo que usa la app y dice a dónde va; de lo demás dice por qué no', async ({ page }) => {
  await abrir(page);
  const antes = await soltar(page, [LISTADO_MT, CONTROL, MULTIPLICADORES, PROGRAMACION, PLANILLAS, DESPACHO, COORDENADAS, VALIDACION, EQUIPOS, OTRO, txt('CR1O2026002 (1).txt'), txt('CR1O2026003.txt'), PNG,
    texto('nota.txt', 'hola'), texto('vacio.xlsx', '', 'x/y'), texto('fotos.rar', 'x', ''), texto('correo.msg', 'x', '')]);
  expect(antes).toEqual({ todo: true, zonas: 0 }); // en Inicio no hay un lugar que los pida: los recibe toda la pantalla
  await expect(titulo(page)).toHaveText('17 archivos, 11 reconocidos');
  const debe = {
    'Listado MT octubre.xlsx y Puntos de control.xlsx': ['Listado del ente y control de puntos', 'Campaña de octubre 2026, CPT MT: 3 casos nuevos'],
    'Multiplicadores octubre.xlsx': ['Multiplicadores', 'Campaña de octubre 2026, CPT BT: 1 caso'],
    'Programacion octubre.xlsx': ['Programación de instalaciones', 'Campaña de octubre 2026, CPT BT: 2 casos en 2 días'],
    'Planillas instaladas.xlsx': ['Planillas del contratista', 'Campaña de octubre 2026, CPT BT: 1 planilla. Se guardan al abrirlas'],
    'Despacho.xlsx': ['Despacho a Campos y Servicios', '1 equipo de CPT BT'],
    'coor.xlsx': ['Base de coordenadas', 'Campaña de octubre 2026, CPT BT: 3 casos sin coordenadas. Se guardan al abrirla'],
    'Por validar.xlsx': ['Usuarios para validar el TAP', '2 usuarios'],
    'Inventario.xlsx': ['Equipos para el inventario', '1 nuevo y 1 que ya está'],
    'CR1O2026002 (1).txt y CR1O2026003.txt': ['Mediciones', 'Campaña de octubre 2026, CPT BT: 2 casos por analizar'],
    'poste.png': ['Una foto: ¿de qué caso es?', 'Elegir caso'],
    'Presupuesto.xlsx': ['No se reconoce', 'No tiene las columnas de los Excel que usa la app'],
    'nota.txt': ['No se reconoce', 'No es un TXT de tensión ni de armónicos'],
    'vacio.xlsx': ['No se reconoce', 'El archivo está vacío'],
    'fotos.rar': ['No se reconoce', 'Descomprímelo y suelta lo que trae'],
    'correo.msg': ['No se reconoce', 'Es un correo: si es de un reclamo, copia su texto en Nuevo reclamo'],
  };
  for (const [nombre, textos] of Object.entries(debe)) for (const t of textos) await expect(fila(page, nombre), nombre).toContainText(t);
  await expect(lista(page).locator('.arc-fila')).toHaveCount(Object.keys(debe).length);
  await expect(seguir(page)).toHaveText('Seguir con los 11 reconocidos');
  // Se abren en orden: primero el listado, que los demás pueden necesitar
  await expect(lista(page).locator('.arc-fila').first()).toContainText('Listado MT octubre.xlsx');
  expect(await app.escrituras()).toEqual([]);
});

test('se abren uno tras otro en su ventana de siempre: al cerrarla vuelve la lista y, con el listado guardado, se reconocen sus mediciones', async ({ page }) => {
  await abrir(page, { usuario: 'David García' });
  await soltar(page, [txt('CR1O2026201.txt', 240), txt('CR1O2026202.txt', 240), LISTADO_MT, PNG]);
  // Los TXT son de una campaña que todavía no está
  await expect(fila(page, 'CR1O2026201.txt')).toContainText('Importa primero el listado de su campaña');
  await expect(titulo(page)).toHaveText('4 archivos, 1 reconocido');
  await seguir(page).click();
  await expect(lista(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Guardar campañas' }).click();
  // Vuelve la lista: el listado ya revisado y los TXT con su campaña
  await expect(titulo(page)).toHaveText('Sigue: las mediciones');
  await expect(lista(page).locator('.page-sub')).toHaveText('Revisados 1 de 3');
  await expect(fila(page, 'Listado MT octubre.xlsx')).toContainText('Revisado');
  await expect(fila(page, 'CR1O2026201.txt')).toContainText('Campaña de octubre 2026, CPT MT: 2 casos por analizar');
  await seguir(page).click();
  const analisis = page.locator('.modal-overlay', { hasText: 'CR1O2026201' });
  await expect(analisis).toBeVisible(); await expect(page.locator('.campana-titulo, h1', { hasText: /octubre/i }).first()).toBeVisible();
  await analisis.locator('.modal-cerrar').click();
  // Falta la foto, que no se sabe de qué caso es: se deja fuera al cerrar la lista
  await expect(titulo(page)).toHaveText('Falta la foto'); await expect(seguir(page)).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(lista(page)).toHaveCount(0);
});

test('lo que se guarda o se descarga de una vez queda marcado, y el que no se pudo abrir se puede volver a intentar', async ({ page }) => {
  await abrir(page);
  await soltar(page, [CONTROL, PLANILLAS, COORDENADAS]);
  await expect(lista(page)).toContainText('Solo se guardan de una vez los que lo dicen');
  await expect(seguir(page)).toHaveText('Seguir con los 3 archivos');
  // Dejar fuera las coordenadas
  await fila(page, 'coor.xlsx').getByRole('button', { name: 'Incluir coor.xlsx' }).click();
  await expect(seguir(page)).toHaveText('Seguir con los 2 reconocidos');
  await seguir(page).click();
  await expect(fila(page, 'Puntos de control.xlsx')).toContainText('Guardado');
  expect((await app.escrituras())[0][1]).toBe('campanas/' + BT); expect((await app.escrituras())[0][2]).toMatchObject({ 'casos/CR1O2026001/ct': 'DS108258', 'casos/CR1O2026001/medidor': '1453689' });
  await expect(titulo(page)).toHaveText('Sigue: las planillas');
  await seguir(page).click();
  await expect(page.locator('.pc-modal .pc-tabla')).toBeVisible();
  expect((await app.escrituras()).some(([op, r]) => op === 'set' && r === `campanas/${BT}/planillasContratista`)).toBe(true);
  await page.locator('.pc-modal').getByTitle('Cerrar').click();
  // Era la última de las que iban: la lista se cierra
  await expect(lista(page)).toHaveCount(0);
  // Si no se pudo abrir, se dice y se puede intentar otra vez
  await page.evaluate(() => { window.__mci = generarMCIDesdeArchivo; window.generarMCIDesdeArchivo = async () => false; });
  await soltar(page, [libro('MCI.xlsx', { 'DATA AL 14-09-2026': [['COD SIGET', 'DÍAS TRANSCURRIDOS', 'DIAS CON QUE FINALIZA/CIERRE', 'COD CPT ', 'TIPO DE CASO', 'ESTADO', 'CLIENTE'], ['CR1O2026001', 1]] })]);
  await expect(fila(page, 'MCI.xlsx')).toContainText('Se descarga el de hoy con los avances desde el 14/09/2026');
  await seguir(page).click();
  await expect(fila(page, 'MCI.xlsx')).toContainText('No se abrió'); await expect(titulo(page)).toHaveText('Revisa lo que faltó');
  await page.evaluate(() => { window.generarMCIDesdeArchivo = window.__mci; });
  const bajada = page.waitForEvent('download'); await fila(page, 'MCI.xlsx').getByRole('button', { name: 'Abrir otra vez' }).click();
  expect((await bajada).suggestedFilename()).toBe('MCI_BT_DATA_AL_23-09-2026.xlsx');
  await expect(lista(page)).toHaveCount(0);
});

test('en la pantalla que los pide van directo a su lugar, como siempre; si son de otra cosa sale la lista', async ({ page }) => {
  await abrir(page);
  // La programación soltada en cualquier parte de la pantalla de Fechas abre su ventana sin pasar por la lista
  await app.ejecutar(c => { abrirCampanaTrabajo(c); setCampanaVista('fechas'); }, BT);
  await soltar(page, [PROGRAMACION], { en: 'header' });
  await expect(page.locator('.modal', { hasText: 'Programacion octubre.xlsx' })).toContainText('Fecha 1'); await expect(lista(page)).toHaveCount(0);
  // Con una ventana abierta, solo lo que esa ventana recibe
  await soltar(page, [PNG], { en: '.modal' }); await expect(page.locator('.toast')).toContainText('Esta ventana no recibe ese archivo');
  await page.keyboard.press('Escape');
  // En Resultados: los TXT de la campaña se analizan (aunque se llamen "(1)"); los de un reclamo se reconocen
  await app.ejecutar(() => setCampanaVista('resultados'));
  await soltar(page, [txt('CR1O2026002 (1).txt')], { en: 'header' });
  await expect(page.locator('.modal', { hasText: 'CR1O2026002' })).toBeVisible(); await expect(lista(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await soltar(page, [txt('RE192026456.txt', 13200)], { en: 'header' });
  await expect(fila(page, 'RE192026456.txt')).toContainText('Medición de un reclamo'); await expect(titulo(page)).toHaveText('1 archivo reconocido');
  await lista(page).getByTitle('Cerrar').click();
  // Encima de "Corregir TXT" (en Archivos) sí van ahí, y mientras se arrastran se marca solo esa opción
  await enArchivos(page, 'Corregir TXT');
  const bajada = page.waitForEvent('download');
  const antes = await soltar(page, [texto('CR1O2026002.txt', txt('x').buffer.toString().replace(/,/g, '\t'))], { en: '.camp-op:has([data-encima])' });
  expect(antes).toEqual({ todo: false, zonas: 1 }); expect((await bajada).suggestedFilename()).toBe('CR1O2026002.txt');
  await expect(lista(page)).toHaveCount(0);
});

test('mediciones de reclamos, remediciones y sin caso: cada TXT se abre donde va', async ({ page }) => {
  const d = datos(); d.reclamos['RE-92026888'] = { codigo: 'RE192026888', nc: '900888', nombre: 'OTRO USUARIO', direccion: 'CALLE 2', area: 'CPT BT', recibido: '2026-09-20' };
  await abrir(page, { usuario: 'David García', datos: d });
  const donde = await page.evaluate(async nombres => {
    const m = await import('/js/domain/archivos-recibidos.js'); const { state } = await import('/js/state.js'); const ctx = m.contexto({ ...state, hoy: '2026-09-23' });
    return nombres.map(n => { const r = m.destinoTXT(n, ctx); return [n, r.k, r.codigo, r.id || r.inst?.id || '', r.n || 0]; });
  }, ['CR1O2026003.txt', 'cr1o2026003 - copia.TXT', 'CR2O2026001.txt', 'CR2O2026002.txt', 'RE192026456.txt', 'RE192026456 ARMONICOS (2).txt', 'RE1920264561.txt', 'RE292026456.txt', 'RE192026888.txt', 'usuario.txt']);
  expect(donde).toEqual([
    ['CR1O2026003.txt', 'medicion', 'CR1O2026003', 'CR1O2026003', 0], ['cr1o2026003 - copia.TXT', 'medicion', 'CR1O2026003', 'CR1O2026003', 0],
    ['CR2O2026001.txt', 'remedicion', 'CR2O2026001', 'CR1O2026001', 0], ['CR2O2026002.txt', 'suelta', 'CR2O2026002', '', 0], // el 002 no está fuera de tolerancia
    ['RE192026456.txt', 'reclamo', 'RE192026456', 'r9', 0], ['RE192026456 ARMONICOS (2).txt', 'reclamo', 'RE192026456ARMONICOS', 'r9', 0], ['RE1920264561.txt', 'suelta', 'RE1920264561', '', 0],
    ['RE292026456.txt', 'fuera', 'RE292026456', 'RE-92026456', 2], ['RE192026888.txt', 'fuera', 'RE192026888', 'RE-92026888', 1], ['usuario.txt', 'suelta', 'USUARIO', '', 0]]);
  // El del reclamo abre su análisis en su pantalla: arriba queda cómo volver a la lista
  await soltar(page, [txt('RE192026456.txt', 13200), txt('CR2O2026001.txt', 118), txt('usuario.txt', 121)]);
  await expect(fila(page, 'CR2O2026001.txt')).toContainText('CR2O2026001, del caso CR1O2026001. Se guarda en el caso al abrirla');
  await expect(titulo(page)).toHaveText('3 archivos reconocidos');
  await seguir(page).click(); // la remedición
  await expect(page.locator('.rem-datos').first()).toContainText('CR2O2026001');
  expect((await app.escrituras()).some(([op, r]) => op === 'update' && r === `archivosRemedicion/${BT}/CR1O2026001`)).toBe(true);
  await expect(page.locator('.arc-franja')).toContainText('Quedan 2 archivos por abrir');
  await page.getByRole('button', { name: 'Ver la lista' }).click();
  await expect(fila(page, 'CR2O2026001.txt')).toContainText('Guardado');
  await seguir(page).click(); // el reclamo
  await expect(page.locator('.graf-modal')).toContainText('RE192026456'); await expect(page.locator('.graf-modal')).toContainText('144 registros'); await expect(page.locator('.arc-franja')).toContainText('Queda 1 archivo por abrir');
  await page.locator('.back-btn').click();
  await expect(titulo(page)).toHaveText('Sigue: la medición');
  // Sin caso: Graficar. Si se sale antes de que termine de leerse, la lista lo dice y se puede abrir otra vez
  await page.evaluate(() => { const f = FileReader.prototype.readAsText; FileReader.prototype.readAsText = () => { FileReader.prototype.readAsText = f; }; }); // la primera lectura no termina
  await seguir(page).click(); await expect(page.locator('.logo-sub')).toHaveText('Graficar'); await expect(page.locator('.arc-franja')).toHaveCount(0);
  await app.ejecutar(() => { window.switchTab('dashboard'); });
  await expect(fila(page, 'usuario.txt')).toContainText('No se abrió');
  await fila(page, 'usuario.txt').getByRole('button', { name: 'Abrir otra vez' }).click();
  await expect(page.locator('.logo-sub')).toHaveText('Graficar'); await expect(page.locator('.graf-modal')).toContainText('144 registros');
  await app.ejecutar(() => { window.switchTab('dashboard'); });
  await expect(lista(page)).toHaveCount(0);
  // Un reclamo sin instalación en la app: se agrega como medición hecha fuera
  await soltar(page, [txt('RE192026888.txt', 121)]); await expect(fila(page, 'RE192026888.txt')).toContainText('no tiene instalación en la app');
  await seguir(page).click(); await expect(page.locator('.modal', { hasText: /medición hecha fuera|hecha fuera/i })).toContainText('RE192026888.txt');
});

test('fotos: de qué caso son y en qué sección; la del caso que se está viendo ya viene elegida', async ({ page }) => {
  const d = datos(); d.campanas[BT].casos.CR1O2026001.ft = { estudio: { fotos: { secciones: { s1: { titulo: 'Punto de entrega', orden: 1 } } } } };
  await abrir(page, { usuario: 'David García', datos: d });
  await soltar(page, [PNG, { ...PNG, name: 'trafo.jpg', mimeType: 'image/jpeg' }]);
  await expect(titulo(page)).toHaveText('2 archivos'); await expect(seguir(page)).toBeDisabled(); await expect(seguir(page)).toHaveText('Seguir con las fotos');
  await expect(lista(page)).toContainText('2 fotos: ¿de qué caso son?');
  // En orden: los fuera de tolerancia abiertos y los reclamos de BT
  await expect(lista(page).getByLabel('Elegir caso').locator('option')).toContainText(['Elegir caso', 'CR1O2026001, USUARIO 901']);
  await lista(page).getByLabel('Elegir caso').selectOption({ label: 'CR1O2026001, USUARIO 901' });
  await expect(lista(page).getByLabel('Sección').locator('option')).toHaveText(['Punto de entrega', 'Sección nueva']); await expect(lista(page).getByLabel('Sección')).toHaveValue('s1');
  await expect(titulo(page)).toHaveText('2 archivos reconocidos'); await expect(lista(page)).toContainText('Se guardan al abrirlas');
  await seguir(page).click();
  // Se abre el estudio en Fotos y quedan en esa sección
  const guardadas = async () => (await app.escrituras()).filter(([op, r]) => op === 'push' && r === `campanas/${BT}/casos/CR1O2026001/ft/estudio/fotos/items`).map(x => x[2].seccion);
  await expect.poll(guardadas).toEqual(['s1', 's1']); await expect(page.locator('.foto-mini, .fm-foto, img[src^="data:image/jpeg"]').first()).toBeVisible();
  // Viendo el caso, la foto ya es suya
  await app.ejecutar(c => { window.switchTab('ft'); window.irACaso(c, 'CR1O2026001'); }, BT);
  await soltar(page, [{ ...PNG, name: 'otra.png' }]);
  await expect(titulo(page)).toHaveText('1 archivo reconocido'); await expect(lista(page).getByLabel('Elegir caso')).toHaveValue(`${BT}~CR1O2026001`);
});

test('en el celular se eligen con el botón +, y en la compu también con el ícono de arriba', async ({ page }) => {
  await abrir(page);
  await expect(page.getByRole('button', { name: 'Subir archivos' })).toBeHidden();
  await page.getByRole('button', { name: 'Crear' }).click();
  let elegir = page.waitForEvent('filechooser'); await page.getByRole('button', { name: /^Subir archivos/ }).click();
  await (await elegir).setFiles([txt('CR1O2026003.txt'), PROGRAMACION]);
  await expect(titulo(page)).toHaveText('2 archivos reconocidos');
  // Desde la lista se agregan más; el mismo archivo no se repite
  elegir = page.waitForEvent('filechooser'); await lista(page).getByText('Agregar más archivos').click();
  await (await elegir).setFiles([txt('CR1O2026002.txt'), PROGRAMACION]);
  await expect(titulo(page)).toHaveText('3 archivos reconocidos'); await expect(fila(page, 'CR1O2026003.txt y CR1O2026002.txt')).toContainText('2 casos por analizar');
  await lista(page).getByTitle('Cerrar').click();
  await page.setViewportSize({ width: 1280, height: 800 });
  elegir = page.waitForEvent('filechooser'); await page.getByRole('button', { name: 'Subir archivos' }).click();
  await (await elegir).setFiles([OTRO]);
  await expect(titulo(page)).toHaveText('No se reconoció el archivo'); await expect(seguir(page)).toHaveCount(0);
});

test('lo que trae un ZIP se reconoce igual, y se pueden pegar archivos', async ({ page }) => {
  await abrir(page);
  // Con carpetas, otro ZIP adentro, tildes (en UTF-8 y con el código viejo de Windows) y lo que agregan la Mac y Excel
  const octubre = zip('octubre.zip', [['Octubre/Programaci\xa2n.xlsx', PROGRAMACION.buffer, false], ['Octubre/otro.zip', zip('', [['más/CR1O2026003 - copia.txt', txt('').buffer]]).buffer],
    ['__MACOSX/._x.txt', Buffer.from('x')], ['Octubre/~$Programación.xlsx', Buffer.from('x')]]);
  await soltar(page, [octubre, texto('malo.zip', 'no es un zip', 'application/zip')], { tipo: 'paste' });
  await expect(titulo(page)).toHaveText('3 archivos, 2 reconocidos');
  await expect(fila(page, 'Programación.xlsx')).toContainText('2 casos en 2 días'); await expect(fila(page, 'CR1O2026003 - copia.txt')).toContainText('CPT BT: CR1O2026003');
  await expect(fila(page, 'malo.zip')).toContainText('El ZIP está dañado, tiene contraseña o no trae archivos');
  await lista(page).getByTitle('Cerrar').click();
  // Escribiendo en un campo, pegar sigue siendo pegar
  await page.getByRole('button', { name: 'Buscar' }).first().click(); const campo = page.locator('input:focus, input[type=search]').first(); await campo.focus();
  expect(await soltar(page, [PNG], { en: 'header', tipo: 'paste' })).toBe(false); await expect(lista(page)).toHaveCount(0);
});

test('con un permiso cerrado sale su aviso y la lista sigue con lo demás', async ({ page }) => {
  await abrir(page, { datos: datos({ bloqueos: { 'francisco-chulo': { calculo: true } } }) });
  await soltar(page, [txt('CR1O2026003.txt'), MULTIPLICADORES, texto('nota.txt', 'x')]);
  await seguir(page).click(); await expect(page.locator('.modal')).toContainText('Importar multiplicadores'); await page.keyboard.press('Escape');
  await expect(titulo(page)).toHaveText('Sigue: la medición'); await seguir(page).click();
  const aviso = page.locator('.pra-candado'); await expect(aviso).toContainText('Cálculo automático'); await aviso.getByRole('button', { name: 'Entendido' }).click();
  await expect(titulo(page)).toHaveText('Revisa lo que faltó'); await expect(fila(page, 'CR1O2026003.txt')).toContainText('Sin permiso'); await expect(fila(page, 'nota.txt')).toContainText('No se reconoce');
  await lista(page).getByRole('button', { name: 'Cerrar', exact: true }).last().click(); await expect(lista(page)).toHaveCount(0);
  expect((await app.escrituras()).filter(([, r]) => !/^(autorizados|cuentas)/.test(r))).toEqual([]);
});

test('sin sesión no se recibe nada', async ({ page }) => {
  app = await abrirApp(page, { usuario: null, excel: true });
  await soltar(page, [PROGRAMACION]); await expect(page.locator('.toast')).toContainText('Entra a la app para subir archivos'); await expect(lista(page)).toHaveCount(0);
});

test('se puede soltar una carpeta entera, con las que trae adentro', async ({ page }, info) => {
  const fs = require('fs'); const path = require('path'); const raiz = info.outputPath('Octubre'); fs.mkdirSync(path.join(raiz, 'TXT', 'semana 1'), { recursive: true });
  [[PROGRAMACION, ''], [txt('CR1O2026002.txt'), 'TXT'], [txt('CR1O2026003.txt'), 'TXT/semana 1'], [texto('Thumbs.db', 'x'), 'TXT']].forEach(([a, en]) => fs.writeFileSync(path.join(raiz, en, a.name), a.buffer));
  await abrir(page);
  // Arrastre de verdad (no un evento armado): así el navegador da la carpeta
  const cdp = await page.context().newCDPSession(page); const data = { items: [], files: [raiz], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver']) await cdp.send('Input.dispatchDragEvent', { type, x: 200, y: 400, data });
  await expect(page.locator('body')).toHaveClass(/soltar-aqui/);
  await cdp.send('Input.dispatchDragEvent', { type: 'drop', x: 200, y: 400, data });
  await expect(titulo(page)).toHaveText('3 archivos reconocidos'); await expect(page.locator('body')).not.toHaveClass(/soltar-aqui/);
  await expect(fila(page, 'CR1O2026002.txt')).toContainText('CR1O2026003.txt'); await expect(fila(page, 'Programacion octubre.xlsx')).toContainText('2 casos en 2 días');
});
