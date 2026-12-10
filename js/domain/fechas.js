// Fechas 1, 2 y 3: grupos de instalación de una campaña. Cada caso se asigna a una fecha con su equipo.
// El Excel de cada fecha tiene las columnas que lee Despachos (carga masiva). Funciones puras.
import { normalizar, normalizarNC } from './listados.js';
import { redDeCaso, calcularMultiplicador, grupoDeEstado, NO_SE_MIDEN } from './multiplicadores.js';
import { buscarCasoImportado } from './trabajo.js';

export const FECHAS = ['1', '2', '3'];
// Grupos de una campaña: al menos 3; BT puede tener más (un grupo por día de instalación)
export function fechasDe(g = {}) {
  let max = 3;
  Object.keys(g.fechas || {}).forEach(n => { max = Math.max(max, Number(n) || 0); });
  Object.values(g.casos || {}).forEach(c => { max = Math.max(max, Number(c.programa?.fecha) || 0); });
  return Array.from({ length: max }, (_, i) => String(i + 1));
}
export const ACCESORIOS_DEFECTO = '3 pinzas de corriente, 4 caimanes, 4 alimentadores de voltaje tipo banana';
export const COLUMNAS_FECHA = ['Número SIGET', 'Equipo', 'Nombre del Usuario', 'Id del Usuario', 'Dirección', 'Multiplicador', 'Corrientes', 'Conexion', 'Fecha instalación', 'Fecha retiro', 'Latitud', 'Longitud', 'Accesorios'];
// En BT no hay multiplicadores: en su lugar van el transformador (CT/DS) y el medidor, como en su formato de despacho
export const COLUMNAS_FECHA_BT = ['Número SIGET', 'Equipo', 'Nombre del Usuario', 'Id del Usuario', 'Dirección', 'Transformador', 'Medidor', 'Fecha instalación', 'Fecha retiro', 'Latitud', 'Longitud', 'Accesorios'];

export const casosDeFecha = (casos, n) => casos.filter(c => String(c.programa?.fecha || '') === String(n));

// Fila de un caso con los datos de su fecha (mismo orden que COLUMNAS_FECHA, o COLUMNAS_FECHA_BT si `bt`)
export function filaFecha(c, fecha = {}, bt = false) {
  const m = c.mult || {}; const k = calcularMultiplicador(m, redDeCaso(c));
  const medio = bt ? [c.ct || '', c.medidor || ''] : [k.ecamec, k.ti, m.configuracion || ''];
  return [c.codigo || c.codigoEnte, c.programa?.equipo || '', c.nombre || '', c.nc || '', c.direccion || c.direccionEnte || '', ...medio,
    fecha.instalacion || '', fecha.retiro || '', c.lat ?? '', c.lng ?? '', fecha.accesorios || ACCESORIOS_DEFECTO];
}

// Hoja del Excel: dos filas vacías y el encabezado en la tercera, como las hojas Fecha1/2/3
export const filasFecha = (casos, fecha, bt = false) => [[], [], bt ? COLUMNAS_FECHA_BT : COLUMNAS_FECHA, ...casos.map(c => filaFecha(c, fecha, bt))];

// Tabla para copiar de una Fecha (encabezado y una fila por caso): lo que se toma al programar
export function tablaParaCopiar(casos, bt = false) {
  const enc = bt ? ['Código', 'Transformador', 'Medidor', 'Equipo'] : ['Código', 'Multiplicador ECAMEC', 'TI', 'Tipo de instalación', 'Equipo', 'Testblock'];
  return [enc, ...casos.map(c => {
    const m = c.mult || {}; const k = calcularMultiplicador(m, redDeCaso(c)); const eq = c.programa?.equipo || '';
    return bt ? [c.codigo || c.codigoEnte, c.ct || '', c.medidor || '', eq] : [c.codigo || c.codigoEnte, k.ecamec, k.ti, m.configuracion || '', eq, m.testblock || ''];
  })];
}

// Problemas a revisar antes de despachar una fecha (en BT no hay multiplicadores)
export function revisarFecha(casos, fecha = {}, bt = false) {
  const avisos = [];
  if (!fecha.instalacion || !fecha.retiro) avisos.push('Faltan las fechas de instalación o de retiro');
  const sinEquipo = casos.filter(c => !c.programa?.equipo);
  if (sinEquipo.length) avisos.push(`${sinEquipo.length} sin equipo asignado`);
  const sinMult = bt ? [] : casos.filter(c => !c.mult?.tensionTap || !c.mult?.tensionBT);
  if (sinMult.length) avisos.push(`${sinMult.length} sin multiplicador`);
  const vistos = {};
  casos.forEach(c => { const e = c.programa?.equipo; if (e) vistos[e] = (vistos[e] || 0) + 1; });
  const repetidos = Object.entries(vistos).filter(([, n]) => n > 1).map(([e]) => e);
  if (repetidos.length) avisos.push(`Equipo repetido: ${repetidos.join(', ')}`);
  return avisos;
}

// Programación completa de la campaña (Excel para el equipo y el contratista): todos los casos que se miden, ordenados
// por código (CR…201, 202, 203…), con su Fecha, su equipo y las fechas de instalación y retiro de su Fecha. Los que se
// miden pero aún no tienen Fecha dicen "Sin fecha". En MT se miden los listos de multiplicadores; en BT todos menos los que no se miden.
// casos: ordenados; devuelve { filas, porFecha: [{ fecha, instalacion, retiro, casos, conEquipo }], sinFecha }
export function programacionCampana(g = {}, casos = [], bt = false) {
  const seMide = c => (bt ? !NO_SE_MIDEN.includes(c.mult?.estado) : grupoDeEstado(c.mult?.estado) === 'listos');
  const fila = (c, n) => {
    const f = (n && g.fechas?.[n]) || {}; const m = c.mult || {}; const k = calcularMultiplicador(m, redDeCaso(c));
    return {
      fecha: n || '', codigo: c.codigo || c.codigoEnte || '', tipo: c.tipo || String(c.codigo || c.codigoEnte || '').slice(0, 2), nc: c.nc || '',
      nombre: c.nombre || '', direccion: c.direccion || c.direccionEnte || '', ct: c.ct || '', medidor: c.medidor || '',
      configuracion: m.configuracion || '', ecamec: k.ecamec || '', ti: k.ti || '', testblock: m.testblock || '',
      equipo: c.programa?.equipo || '', instalacion: f.instalacion || '', retiro: f.retiro || '',
      coordenadas: c.lat != null && c.lat !== '' && c.lng != null && c.lng !== '' ? `${c.lat}, ${c.lng}` : '',
    };
  };
  // Filas en el orden de los casos (CR primero y por código: CR…201, 202, 203…), con su Fecha en una columna
  const filas = casos.filter(c => c.programa?.fecha || seMide(c)).map(c => fila(c, c.programa?.fecha ? String(c.programa.fecha) : ''));
  const porFecha = fechasDe(g).map(n => {
    const lista = casosDeFecha(casos, n); const f = g.fechas?.[n] || {};
    return { fecha: n, instalacion: f.instalacion || '', retiro: f.retiro || '', casos: lista.length, conEquipo: lista.filter(c => c.programa?.equipo).length };
  }).filter(x => x.casos);
  const sin = filas.filter(f => !f.fecha);
  return { filas, porFecha, sinFecha: sin.length };
}

// ── PROGRAMACIÓN (Excel "Usuarios seleccionados" con la fecha de instalación de cada caso) ──

// Fecha de Excel (número de serie, Date o texto dd/mm/aaaa) → AAAA-MM-DD
export function fechaExcel(v) {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
  const t = String(v).trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? m[0] : '';
}

export function leerProgramacion(filas) {
  let h = -1;
  for (let i = 0; i < Math.min(filas.length, 20) && h < 0; i++) {
    const enc = (filas[i] || []).map(normalizar);
    if (enc.includes('NUMERO SIGET') && enc.some(e => e.startsWith('FECHA INSTALACION'))) h = i;
  }
  if (h < 0) return { error: 'No se encontraron las columnas "Número SIGET" y "Fecha instalación"' };
  const enc = filas[h].map(normalizar);
  const col = { codigo: enc.indexOf('NUMERO SIGET'), nc: enc.findIndex(e => e.startsWith('ID DEL USUARIO')), fecha: enc.findIndex(e => e.startsWith('FECHA INSTALACION')) };
  const filasOk = [];
  for (const f of filas.slice(h + 1)) {
    const codigo = String(f?.[col.codigo] ?? '').replace(/[[\]#\s]/g, '').toUpperCase();
    if (!/^(CR|DA|DF)/.test(codigo)) continue;
    filasOk.push({ codigo, nc: normalizarNC(f[col.nc]), fecha: fechaExcel(f[col.fecha]) });
  }
  return { filas: filasOk };
}

// Cruza la programación con las campañas guardadas (por NC y tipo de caso; el código puede venir corregido).
// Cada día de instalación de una campaña es una Fecha (1, 2, 3…) en orden.
export function planificarFechas(programacion, campanas) {
  const porCampana = {};
  const sinCampana = [];
  for (const p of programacion) {
    const encontrado = buscarCasoImportado(p, campanas);
    if (!encontrado) { sinCampana.push(p); continue; }
    (porCampana[encontrado.clave] ??= []).push({ ...p, id: encontrado.id, caso: encontrado.caso });
  }
  const planes = Object.entries(porCampana).map(([clave, filas]) => {
    const dias = [...new Set(filas.map(f => f.fecha).filter(Boolean))].sort();
    const numero = Object.fromEntries(dias.map((d, i) => [d, String(i + 1)]));
    const asignaciones = filas.map(f => ({
      id: f.id, codigo: f.caso.codigo || f.caso.codigoEnte, fecha: numero[f.fecha] || '',
      // El código del archivo trae el tipo de sistema verificado; se toma si no se corrigió a mano
      codigoNuevo: f.codigo !== (f.caso.codigo || f.caso.codigoEnte) && !f.caso.manual?.codigo ? f.codigo : null,
      ncArchivo: f.nc && f.nc !== f.caso.nc ? f.nc : null, // mismo código con otro NC: se avisa, no se cambia
    }));
    const programados = new Set(filas.map(f => f.id));
    const sinFecha = Object.entries(campanas[clave].casos || {}).filter(([id]) => !programados.has(id)).map(([id, c]) => c.codigo || c.codigoEnte || id).sort();
    return { clave, dias, asignaciones, sinFecha };
  });
  return { planes: planes.sort((a, b) => a.clave.localeCompare(b.clave)), sinCampana };
}
