// Lectura de los archivos de la precampaña: listados del ente, control de puntos y base de coordenadas.
// Funciones puras: reciben las filas de cada hoja (arreglo de arreglos, como XLSX.utils.sheet_to_json con header: 1)
// y devuelven datos listos para guardar. Así se pueden probar sin Excel ni Firebase.
import { claveCampana, periodoCampana, subtipoCampana } from './trabajo.js';

// Mayúsculas, sin tildes ni espacios repetidos (para comparar encabezados)
export const normalizar = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const texto = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const valido = v => { const t = texto(v); return t && t !== '#N/A' && t !== '0' ? t : ''; };
// NC como texto (en unos archivos viene como número y en otros como texto)
export const normalizarNC = v => String(v ?? '').trim().replace(/\.0+$/, '');

// Busca la fila de encabezados: la primera que contiene todos los textos pedidos
function filaEncabezados(filas, requeridos, maxFilas = 40) {
  for (let i = 0; i < Math.min(filas.length, maxFilas); i++) {
    const celdas = (filas[i] || []).map(normalizar);
    if (requeridos.every(r => celdas.includes(r))) return i;
  }
  return -1;
}
// Columna del primer encabezado que coincida con alguno de los nombres
const columna = (encabezados, nombres) => encabezados.findIndex(h => nombres.includes(h));

// ── LISTADOS DEL ENTE ──

const TITULOS = { 'MEDIA TENSION': 'MT', 'BAJA TENSION': 'BT', 'ARMONICO': 'DA', 'ARMONICOS': 'DA', 'FLICKER': 'DF' };
// Formato 2027 (pedido del equipo): el título dice "Datos de usuarios seleccionados · Media tensión · …" o
// "Datos de puntos seleccionados · Flicker · …". Vale el primer renglón que nombre el tipo (los de abajo explican y
// pueden mencionar el otro tipo de perturbación).
const TITULOS_EN_TEXTO = [['MEDIA TENSION', 'MT'], ['BAJA TENSION', 'BT'], ['ARMONICO', 'DA'], ['FLICKER', 'DF']];
const nivelDeTexto = t => { const n = normalizar(t); return TITULOS[n] || TITULOS_EN_TEXTO.find(([k]) => n.includes(k))?.[1] || null; };
// Del encabezado del formato 2027: "Obligatorios: 35", "Reemplazo: 9", "Puntos a medir: 8"
function numeroDelEncabezado(filas, etiqueta) {
  for (const f of filas) for (const c of f || []) { const m = new RegExp(`${etiqueta}\\s*:\\s*(\\d+)`).exec(normalizar(c)); if (m) return Number(m[1]); }
  return null;
}

// Lee un listado del ente (MT, BT, DA o FK). Los datos empiezan debajo de "Número SIGET" (o "Número DGEHM", formato 2027).
// La dirección viene partida en varias columnas (colonia, calle, número) entre "Dirección" y "Fecha Colocación"
// (en el formato 2027 viene en una sola). Devuelve también, si el listado los trae, los obligatorios y reemplazos (CR) o
// los puntos a medir (DA/DF).
export function leerListadoEnte(filas, nombreArchivo = '') {
  let h = filaEncabezados(filas, ['NUMERO SIGET', 'ID DEL USUARIO']);
  if (h < 0) h = filaEncabezados(filas, ['NUMERO DGEHM', 'ID DEL USUARIO']);
  if (h < 0) return { error: 'No se encontró la fila "Número DGEHM" (o "Número SIGET") / "Id del Usuario"' };
  const enc = filas[h].map(normalizar);
  const col = {
    codigo: enc.findIndex(x => x === 'NUMERO SIGET' || x === 'NUMERO DGEHM'), nc: enc.indexOf('ID DEL USUARIO'), nombre: enc.indexOf('NOMBRE DEL USUARIO'),
    direccion: enc.indexOf('DIRECCION'), fecha: enc.indexOf('FECHA COLOCACION'), depto: enc.indexOf('DEPARTAMENTO'), municipio: enc.indexOf('MUNICIPIO'),
  };
  const finDireccion = [col.fecha, col.depto, col.municipio].filter(c => c > col.direccion).sort((a, b) => a - b)[0] ?? col.direccion + 1;

  let nivel = null;
  for (const f of filas.slice(0, h)) { for (const c of f || []) { nivel = nivelDeTexto(c); if (nivel) break; } if (nivel) break; }
  if (!nivel) {
    const n = normalizar(nombreArchivo).replace(/\.[A-Z]+$/, '_');
    nivel = ['MT', 'BT', 'DA', 'FK', 'DF'].find(t => n.includes('_' + t + '_')) || (n.includes('FLICKER') ? 'DF' : n.includes('ARMONICO') ? 'DA' : null);
    if (nivel === 'FK') nivel = 'DF';
  }

  const casos = [];
  for (const f of filas.slice(h + 1)) {
    const codigo = texto(f?.[col.codigo]).replace(/[[\]#\s]/g, '').toUpperCase();
    if (!/^(CR|DA|DF)/.test(codigo)) continue;
    const partes = (f.slice(col.direccion, finDireccion) || []).map(texto).filter(Boolean);
    casos.push({
      codigo, nc: normalizarNC(f[col.nc]), nombre: texto(f[col.nombre]),
      direccionEnte: [...partes, texto(f[col.municipio]), texto(f[col.depto])].filter(Boolean).join(', '),
      municipio: texto(f[col.municipio]), depto: texto(f[col.depto]),
    });
  }
  // DA y DF: el código manda (aunque el título no se reconozca)
  const prefijos = [...new Set(casos.map(c => c.codigo.slice(0, 2)))];
  if (prefijos.length === 1 && (prefijos[0] === 'DA' || prefijos[0] === 'DF')) nivel = prefijos[0];
  const encabezado = filas.slice(0, h);
  const extra = nivel === 'DA' || nivel === 'DF'
    ? { aSubir: numeroDelEncabezado(encabezado, 'PUNTOS A MEDIR') }
    : { obligatorios: numeroDelEncabezado(encabezado, 'OBLIGATORIOS'), reemplazo: numeroDelEncabezado(encabezado, 'REEMPLAZO') };
  Object.keys(extra).forEach(k => { if (extra[k] === null) delete extra[k]; });
  return { nivel, casos, ...extra };
}

export const AREA_NIVEL = { MT: 'CPT MT', BT: 'CPT BT' };
export const claveArea = area => area.replace(/\s+/g, '-');

// Nivel de tensión del control de puntos (MT o BT)
export const areaDeNivel = v => { const n = normalizar(v); return /\bMEDIA\b|^MT\b/.test(n) ? 'CPT MT' : /\bBAJA\b|^BT\b/.test(n) ? 'CPT BT' : null; };

// Une los listados en campañas por mes/año y área.
// Los CR toman el área de su listado (MT o BT); los DA y DF, la del CR del mismo usuario (NC). En el formato 2027 las
// perturbaciones son de puntos distintos: si el usuario no está en los CR, el área sale del nivel de tensión del control
// de puntos (confirmado), si se sube en la misma importación (control: { datos, porCodigo } de leerControlPuntos).
// Los obligatorios del listado de CR y los puntos a medir de DA/DF quedan en la campaña.
export function armarCampanas(listados, control = null) {
  const avisos = [];
  const campanas = {};
  const areaPorNC = {};
  const crPorNC = {};
  // Obligatorios por mes y área (del listado de CR) y puntos a medir por mes y tipo (de los de DA/DF; valen para MT y BT)
  const reglas = {}; const reglasMes = {};
  listados.forEach(l => {
    const p = periodoCampana(l.casos?.[0]?.codigo || ''); if (!p) return;
    if ((l.nivel === 'MT' || l.nivel === 'BT') && l.obligatorios) reglas[`${claveCampana(p)}_${AREA_NIVEL[l.nivel]}`] = { obligatorios: l.obligatorios, ...(l.reemplazo ? { reemplazo: l.reemplazo } : {}) };
    if ((l.nivel === 'DA' || l.nivel === 'DF') && l.aSubir) (reglasMes[claveCampana(p)] ??= {})[l.nivel] = l.aSubir;
  });
  const agregar = (caso, area, extra = {}) => {
    const periodo = periodoCampana(caso.codigo);
    if (!periodo) { avisos.push(`${caso.codigo}: no se pudo leer el mes y año del código`); return; }
    const clave = claveCampana(periodo) + '_' + claveArea(area);
    campanas[clave] ??= { clave, ...periodo, area, casos: {} };
    Object.assign(campanas[clave], reglas[`${claveCampana(periodo)}_${area}`] || {}, reglasMes[claveCampana(periodo)] ? { aSubir: { ...campanas[clave].aSubir, ...reglasMes[claveCampana(periodo)] } } : {});
    campanas[clave].casos[caso.codigo] = { ...caso, tipo: subtipoCampana(caso.codigo), area, ...extra };
  };

  for (const l of listados.filter(l => l.nivel === 'MT' || l.nivel === 'BT')) {
    for (const c of l.casos) {
      areaPorNC[c.nc] = AREA_NIVEL[l.nivel];
      crPorNC[c.nc] = c.codigo;
      agregar(c, AREA_NIVEL[l.nivel]);
    }
  }
  const sinControl = [];
  for (const l of listados.filter(l => l.nivel === 'DA' || l.nivel === 'DF')) {
    for (const c of l.casos) {
      if (areaPorNC[c.nc]) { agregar(c, areaPorNC[c.nc], { crRelacionado: crPorNC[c.nc] }); continue; }
      const nivel = control && (control.porCodigo?.[c.codigo]?.nivel || control.datos?.[c.nc]?.nivel);
      const area = nivel ? areaDeNivel(nivel) : null;
      if (area) { agregar(c, area); continue; }
      if (control) avisos.push(`${c.codigo}: el usuario ${c.nc} no está en los CR ni tiene nivel de tensión en el control de puntos${nivel ? ` ("${nivel}")` : ''}; no se sabe si es de MT o BT`);
      else sinControl.push(c.codigo);
    }
  }
  // Sin control de puntos: un solo aviso con todas (no se guardan hasta saber si son de MT o BT)
  if (sinControl.length) {
    const n = t => sinControl.filter(x => x.startsWith(t)).length;
    const cuantas = [n('DF') && `${n('DF')} DF`, n('DA') && `${n('DA')} DA`].filter(Boolean).join(' y ');
    const uno = sinControl.length === 1;
    avisos.push(`Falta el control de puntos: ${cuantas} no se ${uno ? 'va' : 'van'} a guardar porque ${uno ? 'su usuario no está' : 'sus usuarios no están'} en los listados de CR y no se sabe si ${uno ? 'es' : 'son'} de MT o BT. Agrega el archivo del control de puntos (se suma a los que ya elegiste). Sin área: ${sinControl.join(', ')}`);
  }
  return { campanas: Object.values(campanas).sort((a, b) => a.clave.localeCompare(b.clave)), avisos };
}

// La primera hoja del libro que el lector entiende (un libro trae varias y no siempre en el mismo orden); null si ninguna.
// libro: { nombre, hojas: { [hoja]: filas }, orden: [hojas] }
export const primeraHoja = libro => libro.hojas[libro.orden[0]] || [];
export function leerHoja(libro, leer, orden = libro.orden) {
  for (const n of orden) { const r = leer(libro.hojas[n] || []); if (!r.error) return r; }
  return null;
}

// Los listados del ente y, si viene junto, el control de puntos. Formato 2027: las DA/DF son de puntos distintos a los CR;
// el nivel de tensión del control dice si cada una es de MT o BT (un archivo que no es listado se prueba como control)
export function leerListados(libros) {
  let control = null;
  const archivos = libros.map(a => {
    const l = { nombre: a.nombre, ...leerListadoEnte(primeraHoja(a), a.nombre) };
    if (!l.error) return l;
    const cp = leerControlPuntos(a.hojas.LISTADO || primeraHoja(a));
    if (cp.error) return l;
    control = { datos: { ...control?.datos, ...cp.datos }, porCodigo: { ...control?.porCodigo, ...cp.porCodigo } };
    return { nombre: a.nombre, control: true, puntos: Object.keys(cp.porCodigo).length || Object.keys(cp.datos).length };
  });
  const { campanas, avisos } = armarCampanas(archivos.filter(l => !l.error && l.nivel), control);
  archivos.filter(l => !l.error && !l.nivel && !l.control).forEach(l => avisos.push(`${l.nombre}: no se reconoce si es MT, BT, DA o FK`));
  return { archivos, campanas, avisos, control };
}

// Cuenta CR, DA y DF de un conjunto de casos
export function contarTipos(casos) {
  const n = { CR: 0, DA: 0, DF: 0 };
  Object.values(casos || {}).forEach(c => { if (n[c.tipo] !== undefined) n[c.tipo]++; });
  return n;
}

// ── CONTROL DE PUNTOS ──

// Datos por NC desde el archivo "control de puntos". Se toma la primera columna de cada nombre
// (el archivo repite NC, NOMBRE, etc. en un segundo bloque que no corresponde a las mismas filas).
// Alimentador = AL + tensión (AL162-13200). Las coordenadas de este archivo no sirven y no se usan.
export function leerControlPuntos(filas) {
  const h = filaEncabezados(filas, ['NC', 'CENTROMTBT']);
  if (h < 0) return { error: 'No se encontraron las columnas "NC" y "CENTROMTBT"' };
  const enc = filas[h].map(normalizar);
  const col = {
    codigo: enc.indexOf('PUNTO DE CONTROL'), nc: enc.indexOf('NC'), ct: enc.indexOf('CENTROMTBT'), urbanidad: enc.indexOf('URBANIDAD'), al: enc.indexOf('AL'),
    tension: enc.indexOf('TENSION'), medidor: enc.indexOf('MEDIDOR'), direccion: enc.indexOf('DIRECCION'), nombre: enc.indexOf('NOMBRE'),
    tipoInstalacion: enc.indexOf('TIPO DE INSTALACION'), nivel: enc.indexOf('NIVEL DE TENSION'),
  };
  const datos = {}; const porCodigo = {};
  let empezo = false;
  for (const f of filas.slice(h + 1)) {
    // Al terminar la tabla principal el ente pega otras (p. ej. "Usuarios con cambios o de baja", con el NC anterior):
    // se deja de leer en la primera fila vacía
    const vacia = !f || f.every(v => v === '' || v === null || v === undefined);
    if (vacia) { if (empezo) break; continue; }
    empezo = true;
    const nc = normalizarNC(f?.[col.nc]);
    if (!/^\d+$/.test(nc)) continue;
    // Al final del archivo suele haber otras tablas pegadas: solo cuentan las filas con código de caso
    if (col.codigo >= 0 && !/^(CR|DA|DF)/.test(normalizar(f[col.codigo]))) continue;
    const al = valido(f[col.al]); const tension = valido(f[col.tension]);
    const d = {
      ct: valido(f[col.ct]), urbanidad: valido(f[col.urbanidad]), medidor: valido(f[col.medidor]),
      alimentador: al ? (tension ? `${al}-${tension}` : al) : '', direccion: valido(f[col.direccion]),
      tipoInstalacion: valido(f[col.tipoInstalacion]), nivel: valido(f[col.nivel]),
    };
    Object.keys(d).forEach(k => { if (!d[k]) delete d[k]; });
    if (!Object.keys(d).length) continue;
    datos[nc] = { ...d, ...datos[nc] }; // si el NC se repite (CR y DA), gana la primera fila
    if (col.codigo >= 0) porCodigo[normalizar(f[col.codigo])] ??= { ...d, nc };
  }
  // porCodigo: el ente a veces cambia el usuario de un punto; el código manda y el NC del archivo se informa
  return { datos, porCodigo };
}

// ── BASE DE COORDENADAS ──

const NOMBRES_NC = ['NC', 'IDCLIENTE', 'ID CLIENTE', 'IDUSUARIO', 'ID USUARIO', 'ID DEL USUARIO', 'NUMERO DE CONTRATO', 'CONTRATO'];
const NOMBRES_LAT = ['LATITUD', 'LATITUDE', 'LAT', 'COORDX', 'COORD X', 'COORDENADA X', 'Y'];
const NOMBRES_LNG = ['LONGITUD', 'LONGITUDE', 'LON', 'LNG', 'LONG', 'COORDY', 'COORD Y', 'COORDENADA Y', 'X'];
// Rango aproximado de El Salvador (descarta coordenadas en otro sistema, como las del control de puntos)
export const coordenadaValida = (lat, lng) => lat >= 13 && lat <= 14.6 && lng >= -90.2 && lng <= -87.6;

// Coordenadas por NC, solo de los NC pedidos (la base completa tiene cientos de miles de usuarios)
export function leerCoordenadas(filas, ncBuscados) {
  let h = -1; let col = null;
  for (let i = 0; i < Math.min(filas.length, 20) && h < 0; i++) {
    const enc = (filas[i] || []).map(normalizar);
    const c = { nc: columna(enc, NOMBRES_NC), lat: columna(enc, NOMBRES_LAT), lng: columna(enc, NOMBRES_LNG) };
    if (c.nc >= 0 && c.lat >= 0 && c.lng >= 0) { h = i; col = c; }
  }
  if (h < 0) return { error: 'No se encontraron columnas de NC, latitud y longitud' };
  const buscados = new Set(ncBuscados.map(normalizarNC));
  const coords = {}; let descartadas = 0;
  for (let i = h + 1; i < filas.length; i++) {
    const f = filas[i]; if (!f) continue;
    const nc = normalizarNC(f[col.nc]);
    if (!buscados.has(nc)) continue;
    let lat = parseFloat(f[col.lat]); let lng = parseFloat(f[col.lng]);
    // Hay bases donde "X" es la latitud y "Y" la longitud: se acomodan por el rango de El Salvador
    if (!coordenadaValida(lat, lng) && coordenadaValida(lng, lat)) [lat, lng] = [lng, lat];
    if (coordenadaValida(lat, lng)) coords[nc] = { lat, lng }; else descartadas++;
  }
  return { coords, descartadas };
}

// ── CASOS ──

// Campos que se completan con el control de puntos y las coordenadas; si faltan, la tabla los marca
export const CAMPOS_COMPLETAR = [['ct', 'CT/DS'], ['medidor', 'Medidor'], ['alimentador', 'Alimentador'], ['urbanidad', 'Urbanidad'], ['lat', 'Coordenadas']];
export const faltantes = caso => CAMPOS_COMPLETAR.filter(([k]) => caso[k] === undefined || caso[k] === null || caso[k] === '').map(([, label]) => label);

// Tipo de sistema en los códigos DA/DF (dígito después del correlativo): 1 monofásico, 2 bifásico, 3 trifásico.
// El ente lo propone y se corrige con lo que se verifica en campo durante la precampaña.
export const SISTEMAS = { 1: 'Monofásico', 2: 'Bifásico', 3: 'Trifásico' };
const RE_PERTURBACION = /^(DA|DF)(\d)([1-9OND])(20\d{2})(\d{2})(\d)(.*)$/;
export function sistemaDeCodigo(codigo) {
  const m = RE_PERTURBACION.exec(codigo || '');
  return m ? Number(m[6]) : null;
}
export function codigoConSistema(codigo, sistema) {
  const m = RE_PERTURBACION.exec(codigo || '');
  return m ? `${m[1]}${m[2]}${m[3]}${m[4]}${m[5]}${sistema}${m[7]}` : codigo;
}
// Dígito del sistema según la configuración de los multiplicadores (confirmado: Estrella 2 hilos cuenta como bifásico)
export const SISTEMA_DE_CONFIGURACION = { 'Monofásico': 1, 'Bifásico': 2, 'Estrella 2 hilos': 2, 'Estrella': 3, 'Delta': 3 };
// DA/DF cuyo código no coincide con la configuración declarada en multiplicadores (pedido del equipo: el código que se
// pone en los analizadores tiene que ser consistente con la instalación). No se cambia solo: se pregunta antes.
// casos: [{ id, codigo, codigoEnte, mult }] → [{ id, codigo, nuevo, configuracion }]
export function codigosPorAjustar(casos) {
  return (casos || []).map(c => {
    const codigo = c.codigo || c.codigoEnte; const actual = sistemaDeCodigo(codigo);
    const s = SISTEMA_DE_CONFIGURACION[c.mult?.configuracion];
    return actual && s && s !== actual ? { id: c.id, codigo, nuevo: codigoConSistema(codigo, s), configuracion: c.mult.configuracion } : null;
  }).filter(Boolean);
}

// Orden de la tabla: CR, luego DA, luego DF, cada uno por código
const ORDEN_TIPO = { CR: 0, DA: 1, DF: 2 };
export const ordenarCasos = casos => [...casos].sort((a, b) => (ORDEN_TIPO[a.tipo] ?? 9) - (ORDEN_TIPO[b.tipo] ?? 9) || (a.codigoEnte || a.codigo).localeCompare(b.codigoEnte || b.codigo));

// Filas del Excel "Listado" con las mismas columnas que usa el equipo
export function filasListado(casos) {
  const filas = [['NC', 'CÓDIGO SIGET', 'NOMBRE', 'DIRECCIÓN', 'CORTE', 'MEDIDOR', 'LATITUD', 'LONGITUD', 'UBICACIÓN', 'ALIMENTADOR', 'URBANIDAD']];
  ordenarCasos(casos).forEach(c => filas.push([
    /^\d+$/.test(c.nc) ? Number(c.nc) : c.nc, c.codigo, c.nombre, c.direccion || c.direccionEnte || '', c.ct || '', c.medidor || '',
    c.lat ?? '', c.lng ?? '', c.lat != null && c.lng != null && c.lat !== '' ? `${c.lat} , ${c.lng}` : '', c.alimentador || '', c.urbanidad || '',
  ]));
  return filas;
}

// Mapa para el contratista (Google My Maps): KML con un punto por caso, todos del mismo color
// (en la precampaña todavía no hay fechas de instalación). Cada punto lleva las columnas del listado,
// que My Maps muestra como tabla. Devuelve { kml, conPunto, sinCoordenadas: [códigos] }.
// `armarFilas` permite otro listado con las mismas columnas base (p. ej. los puntos por validar, con su estado).
// opciones.motivo: columna que dice por qué está el punto; va en el nombre de la gota, en su descripción y le da color
// (opciones.colores: { valor que empieza con…: [color KML aabbggrr, ícono] })
export function kmlMapa(nombre, casos, armarFilas = filasListado, opciones = {}) {
  const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const [enc, ...filas] = armarFilas(casos);
  const iLat = enc.indexOf('LATITUD'); const iLng = enc.indexOf('LONGITUD'); const iCod = enc.indexOf('CÓDIGO SIGET');
  const num = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
  const conPunto = filas.filter(f => num(f[iLat]) !== null && num(f[iLng]) !== null);
  const sinCoordenadas = filas.filter(f => !conPunto.includes(f)).map(f => f[iCod]);
  const iMot = opciones.motivo ? enc.indexOf(opciones.motivo) : -1;
  const colores = Object.entries(opciones.colores || {});
  const estilo = f => { if (iMot < 0) return 'caso'; const k = colores.findIndex(([v]) => String(f[iMot] || '').startsWith(v)); return k >= 0 ? `motivo${k}` : 'caso'; };
  const titulo = f => (iMot >= 0 && f[iMot] ? `${f[iCod]} · ${f[iMot]}` : f[iCod]);
  const iNotas = enc.indexOf('NOTAS');
  const descripcion = f => (iMot >= 0 ? `<description>${x([f[iMot], iNotas >= 0 ? f[iNotas] : ''].filter(Boolean).join(' — '))}</description>` : '');
  const marca = f => `<Placemark><name>${x(titulo(f))}</name>${descripcion(f)}<styleUrl>#${estilo(f)}</styleUrl><ExtendedData>${enc.map((h, i) => `<Data name="${x(h)}"><value>${x(f[i])}</value></Data>`).join('')}</ExtendedData>`
    + `<Point><coordinates>${num(f[iLng])},${num(f[iLat])},0</coordinates></Point></Placemark>`;
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(nombre)}</name>
<Style id="caso"><IconStyle><color>ff90740e</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/paddle/blu-circle.png</href></Icon></IconStyle></Style>
${colores.map(([, [color, icono]], k) => `<Style id="motivo${k}"><IconStyle><color>${color}</color><scale>1.1</scale><Icon><href>https://maps.google.com/mapfiles/kml/paddle/${icono}.png</href></Icon></IconStyle></Style>`).join('\n')}
<Folder><name>${x(nombre)}</name>
${conPunto.map(marca).join('\n')}
</Folder></Document></kml>`;
  return { kml, conPunto: conPunto.length, sinCoordenadas };
}
