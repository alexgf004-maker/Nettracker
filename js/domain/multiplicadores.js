// Multiplicadores: cómo se programa el analizador en cada caso, según lo que se vio en campo.
// Mismas opciones y fórmulas que la hoja "Multiplicadores" del Excel del equipo. Funciones puras.
import { filasListado, leerHoja, normalizar, normalizarNC } from './listados.js';
import { buscarCasoImportado } from './trabajo.js';
import { fechaExcel } from './fechas.js';
import { nivelDeAlimentador } from './analisis.js';

export const ESTADOS = ['Realizado', 'Pendiente de validar', 'Validado con histórico', 'Cliente de baja', 'Revisar', 'Validado con usuario', 'Acceso denegado'];
// En el Excel, "Conexión no posible" solo aparece en las filas de flicker (DF)
export const estadosDe = tipo => (tipo === 'DF' ? [...ESTADOS, 'Conexión no posible'] : ESTADOS);

// Para saber cuántas mediciones se podrán hacer
export const GRUPOS_ESTADO = [
  ['listos', 'Listos para medir', ['Realizado', 'Validado con histórico', 'Validado con usuario']],
  ['por_resolver', 'Por resolver', ['Pendiente de validar', 'Revisar', 'Acceso denegado', '']],
  ['no_se_miden', 'No se medirán', ['Cliente de baja', 'Conexión no posible']],
];
export const grupoDeEstado = estado => GRUPOS_ESTADO.find(([, , es]) => es.includes(estado || ''))?.[0] || 'por_resolver';

// Puntos que hay que ir a validar en campo: solo Pendiente de validar y Acceso denegado (los sin estado no)
export const ESTADOS_POR_VALIDAR = ['Pendiente de validar', 'Acceso denegado'];
export const casosPorValidar = casos => casos.filter(c => ESTADOS_POR_VALIDAR.includes(c.mult?.estado));
// Por qué hay que ir a validar el punto (pedido del equipo): el TAP tapón o interno, o el acceso denegado
export function motivoPorValidar(c) {
  const m = c?.mult || {};
  if (m.estado === 'Acceso denegado') return 'Acceso denegado';
  if (m.tap === 'Tapón') return 'Pendiente de validar: TAP con tapón';
  if (m.tap === 'Interno') return 'Pendiente de validar: TAP interno';
  return m.estado || '';
}
// Colores de las gotas del mapa por motivo (KML aabbggrr): tapón ámbar, interno morado, acceso denegado rojo
export const COLORES_POR_VALIDAR = {
  'Acceso denegado': ['ff2626dc', 'red-circle'],
  'Pendiente de validar: TAP con tapón': ['ff0b9ef5', 'ylw-circle'],
  'Pendiente de validar: TAP interno': ['ffd5559b', 'purple-circle'],
  'Pendiente de validar': ['ff0b9ef5', 'ylw-blank'],
};
// Listado de esos puntos: las columnas del listado de la campaña más el estado del multiplicador, el motivo y su nota
export function filasPorValidar(casos) {
  const [enc, ...filas] = filasListado(casos);
  const porCodigo = new Map(casos.map(c => [c.codigo, c]));
  return [[...enc, 'ESTADO', 'MOTIVO', 'NOTAS'], ...filas.map(f => { const c = porCodigo.get(f[1]) || {}; return [...f, c.mult?.estado || '', motivoPorValidar(c), c.mult?.notas || '']; })];
}

export const CONFIGURACIONES = ['Monofásico', 'Bifásico', 'Estrella', 'Delta', 'Estrella 2 hilos'];
export const POSICIONES_TAP = ['1', '2', '3', '4', '5', 'MP', 'Tapón', 'Interno'];
export const TENSIONES_BT = ['120', '208', '240', '480'];
// Mediciones de regulación de tensión de MT que hay que entregar como mínimo
export const CR_OBLIGATORIOS_MT = 38;

const num = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

// ── Autorrelleno (confirmado por el equipo; todo queda editable por si no es nominal) ──
// Tensión según TAP por red (la del alimentador) y tipo de conexión. Trifásico: delta y estrella (entre fases).
// Monofásico: monofásico, bifásico y estrella 2 hilos (fase-neutro).
export const TAPS_RED = {
  23000: { tri: [24940, 23900, 22900, 22290, 21755], mono: [14400, 13800, 13200, 12870, 12540] },
  13200: { tri: [14400, 13800, 13200, 12870, 12540], mono: [8001, 7810, 7620, 7430, 7240] },
  4160: { tri: [4365, 4260, 4160, 4053, 3897], mono: [2520, 2460, 2400, 2340, 2280] },
};
// Tensión de baja según la configuración
export const BT_CONFIGURACION = { Monofásico: 240, Bifásico: 240, Delta: 240, Estrella: 208, 'Estrella 2 hilos': 120 };
// Medición primaria (MP): tensión del primario y de baja según la red, y el divisor del TI
export const MP_RED = { 23000: { tap: 24940, bt: 208, ti: 120 }, 13200: { tap: 13200, bt: 208, ti: 63.5 } };
// Red del caso a partir de su alimentador ("AL013-23000" → 23000; 0 si no se sabe)
export const redDeCaso = c => nivelDeAlimentador(c?.alimentador);
const familia = conf => (conf === 'Delta' || conf === 'Estrella' ? 'tri' : conf ? 'mono' : null);
// Lo que se rellena solo con la red, la configuración y el TAP (null: no se sabe)
export function sugerenciaMultiplicador(m = {}, red = 0) {
  const out = { tensionTap: null, tensionBT: BT_CONFIGURACION[m.configuracion] ?? null };
  if (m.tap === 'MP' && MP_RED[red]) return { tensionTap: MP_RED[red].tap, tensionBT: MP_RED[red].bt };
  const pos = Number(m.tap); const fam = familia(m.configuracion);
  if (pos >= 1 && pos <= 5 && fam && TAPS_RED[red]) out.tensionTap = TAPS_RED[red][fam][pos - 1];
  return out;
}
// Campos que tiene que tener un multiplicador para darlo por realizado (con los datos vistos en campo)
export const CAMPOS_REALIZADO = ['configuracion', 'tap', 'tensionTap', 'tensionBT', 'xMedidor'];
// Estado que pone la app: tapón o interno → Pendiente de validar; todos los datos → Realizado; si no, ninguno
export function estadoAutomatico(m = {}) {
  if (m.tap === 'Tapón' || m.tap === 'Interno') return 'Pendiente de validar';
  return CAMPOS_REALIZADO.every(k => String(m[k] ?? '').trim() !== '') ? 'Realizado' : '';
}
// Redondeo para mostrar (como Excel con pocos decimales), sin ceros de más
export const redondear = (n, dec = 4) => (n === null ? '' : String(Number(n.toFixed(dec))));

// ── Validación de TAP desde la campaña (pedido del equipo: antes se subía un Excel) ──
// Entran los Pendiente de validar; un DA/DF cuyo CR (mismo NC) también está pendiente no va: al validar el CR se rellena
export function usuariosParaValidacion(casos) {
  const pend = (casos || []).filter(c => c.mult?.estado === 'Pendiente de validar');
  const crPend = new Set(pend.filter(c => c.tipo === 'CR').map(c => c.nc));
  return pend.filter(c => c.tipo === 'CR' || !crPend.has(c.nc)).map(c => ({
    nc: String(c.nc ?? ''), siget: c.codigo || c.codigoEnte || '', nombre: c.nombre || '', direccion: c.direccion || c.direccionEnte || '', ct: c.ct || '', medidor: c.medidor || '',
    alimentador: c.alimentador || '', lat: c.lat != null ? String(c.lat) : '', lng: c.lng != null ? String(c.lng) : '', estado: 'pendiente', resultado: null,
    casoId: c.id, ...(c.mult?.configuracion ? { configuracion: c.mult.configuracion } : {}), ...(c.mult?.tap ? { tapCampo: c.mult.tap } : {}),
  }));
}
// Tipo de conexión del formulario de validación según la configuración del caso
export const tipoValidacionDe = conf => (conf === 'Delta' || conf === 'Estrella' ? 'trifasico' : conf === 'Bifásico' || conf === 'Estrella 2 hilos' ? 'bifasico' : 'monofasico');
const CONF_DE_TIPO = { monofasico: 'Monofásico', bifasico: 'Bifásico' };
// Multiplicador con el TAP estimado de la validación: TAP, tensión según TAP y de baja, y Validado con usuario
// (resultado.multiplicador = "VP/VS"). La configuración del caso se respeta; si no tenía, la del formulario (no en trifásico).
export function multDesdeValidacion(mult = {}, resultado = {}, { tipo, id, fecha, por } = {}) {
  const [vp, vs] = String(resultado.multiplicador || '').split('/').map(Number);
  const cambia = ['tap', 'tensionTap', 'tensionBT', 'estado'];
  const out = { ...mult, tap: String(resultado.tap), estado: 'Validado con usuario', validacion: { id, fecha, por } };
  if (vp > 0) out.tensionTap = vp; if (vs > 0) out.tensionBT = vs;
  if (!out.configuracion && CONF_DE_TIPO[tipo]) out.configuracion = CONF_DE_TIPO[tipo];
  const auto = (mult.auto || []).filter(k => !cambia.includes(k)); // lo que puso la validación ya no es "automático"
  if (auto.length) out.auto = auto; else delete out.auto;
  return out;
}

// ── DA y DF: se rellenan con el multiplicador de su CR (pedido del equipo) ──
// Configuración, TAP, X medidor, testblock y estado iguales a los del CR; las tensiones también, salvo en estrella, que
// se mide línea-neutro: tensión según TAP de la tabla monofásica del mismo TAP y 120 en baja (MP, tapón o interno:
// la del primario se escribe a mano).
export const CAMPOS_DE_CR = ['estado', 'configuracion', 'tap', 'tensionTap', 'tensionBT', 'xMedidor', 'testblock'];
export function multiplicadorDeCR(cr = {}, red = 0) {
  const out = {};
  CAMPOS_DE_CR.forEach(k => { if (cr[k] !== undefined && cr[k] !== '') out[k] = cr[k]; });
  if (cr.configuracion === 'Estrella') {
    const pos = Number(cr.tap);
    delete out.tensionTap;
    if (pos >= 1 && pos <= 5 && TAPS_RED[red]) out.tensionTap = TAPS_RED[red].mono[pos - 1];
    out.tensionBT = 120;
  }
  return out;
}
// Lo que queda en el DA/DF: lo escrito o elegido a mano en él se respeta; lo vacío o lo que puso la app se toma del CR.
// Devuelve null si no cambia nada.
// liberar: campos que se toman del CR aunque se hayan escrito a mano (al validar el TAP del CR, en un DA/DF pendiente)
export function aplicarDeCR(actual = {}, deCR = {}, { liberar = [] } = {}) {
  const auto = new Set([...(actual.auto || []), ...liberar]); const out = { ...actual }; let cambio = false;
  CAMPOS_DE_CR.forEach(k => {
    const manual = actual[k] !== undefined && actual[k] !== '' && !auto.has(k);
    if (manual) return;
    const v = deCR[k];
    if (v === undefined) { if (out[k] !== undefined) { delete out[k]; auto.delete(k); cambio = true; } return; }
    if (out[k] !== v) { out[k] = v; cambio = true; }
    auto.add(k);
  });
  out.auto = [...auto].filter(k => out[k] !== undefined);
  if (!out.auto.length) delete out.auto;
  return cambio ? out : null;
}
// DA y DF del mismo usuario que un CR, en la misma campaña
export const relacionadosDeCR = (cr, casos) => Object.entries(casos || {}).filter(([, c]) => (c.tipo === 'DA' || c.tipo === 'DF') && c.nc === cr.nc).map(([id, c]) => ({ id, caso: c }));

// m: { tap, tensionTap, tensionBT, xMedidor, vab, vbc, vac }; red: tensión de la red (para el TI de MP)
export function calcularMultiplicador(m = {}, red = 0) {
  const prim = num(m.tensionTap); const sec = num(m.tensionBT); const x = num(m.xMedidor);
  const dranetz = prim !== null && sec ? prim / sec : null;
  // TI: =IFS(F="MP",(K/120)*5&"/5", AND(F<>"MP",K<>1),(K*5)&"/5", K=1,"1/1"); en MP de red de 13200 es K/63.5
  let ti = '';
  if (x !== null) {
    if (m.tap === 'MP') ti = `${redondear((x / (MP_RED[red]?.ti || 120)) * 5)}/5`;
    else if (x !== 1) ti = `${redondear(x * 5)}/5`;
    else ti = '1/1';
  }
  const proy = v => (num(v) !== null && dranetz !== null ? num(v) * dranetz : null);
  return {
    ecamec: prim !== null || sec !== null ? `${prim ?? ''}/${sec ?? ''}` : '',
    dranetz,
    ti,
    proyeccion: { ab: proy(m.vab), bc: proy(m.vbc), ac: proy(m.vac) },
  };
}

// Cuántos casos hay en cada estado y en cada grupo
export function resumenMultiplicadores(casos) {
  const porEstado = {}; const porGrupo = { listos: 0, por_resolver: 0, no_se_miden: 0 };
  let crListos = 0;
  for (const c of casos) {
    const e = c.mult?.estado || '';
    porEstado[e] = (porEstado[e] || 0) + 1;
    const g = grupoDeEstado(e);
    porGrupo[g]++;
    if (g === 'listos' && c.tipo === 'CR') crListos++;
  }
  return { porEstado, porGrupo, crListos, total: casos.length };
}

// Último multiplicador registrado del mismo usuario (NC) en una campaña anterior
export function historicoDe(nc, campanas, claveActual) {
  let mejor = null;
  for (const [clave, g] of Object.entries(campanas || {})) {
    if (clave.slice(0, 7) >= claveActual.slice(0, 7)) continue; // solo meses anteriores
    for (const c of Object.values(g?.casos || {})) {
      if (c.nc !== nc || !c.mult?.tensionTap) continue;
      if (!mejor || clave > mejor.clave) mejor = { clave, anio: g.anio, mes: g.mes, codigo: c.codigo || c.codigoEnte, mult: c.mult };
    }
  }
  return mejor;
}

// Filas del Excel "Multiplicadores" con las columnas del equipo
export function filasMultiplicadores(casos) {
  const filas = [['ESTADO', 'Código SIGET', 'NC', 'Alimentador', 'Configuración', 'Posición de TAP', 'Nivel de tensión según TAP (KV)', 'Nivel de Baja Tensión (V)',
    'Multiplicador ECAMEC', 'Multiplicador DRANETZ', 'X medidor', 'TI', 'Testblock', 'Fecha de instalación', 'Fecha de retiro', 'EQUIPO', 'ELEMENTOS',
    'Vab', 'Vbc', 'Vac', 'Proyección primario ab', 'Proyección primario bc', 'Proyección primario ac', 'Urbanidad']];
  for (const c of casos) {
    const m = c.mult || {}; const r = calcularMultiplicador(m, redDeCaso(c));
    const n = v => num(v) ?? '';
    filas.push([m.estado || '', c.codigo || c.codigoEnte, /^\d+$/.test(c.nc) ? Number(c.nc) : c.nc, c.alimentador || '', m.configuracion || '', m.tap || '',
      n(m.tensionTap), n(m.tensionBT), r.ecamec, r.dranetz ?? '', n(m.xMedidor), r.ti, m.testblock || '', '', '', '', '',
      n(m.vab), n(m.vbc), n(m.vac), r.proyeccion.ab ?? '-', r.proyeccion.bc ?? '-', r.proyeccion.ac ?? '-', c.urbanidad || '']);
  }
  return filas;
}

// ── IMPORTAR LA HOJA "Multiplicadores" DE UN EXCEL YA HECHO ──

const NUMERICOS = ['tensionTap', 'tensionBT', 'xMedidor', 'vab', 'vbc', 'vac'];
const enLista = (v, lista) => lista.find(x => normalizar(x) === normalizar(v)) || '';

// filas: hoja con encabezados ESTADO, Código SIGET, NC, Configuración, Posición de TAP, ...
// Las columnas calculadas (ECAMEC, DRANETZ, TI, proyecciones) no se leen: la app las calcula.
export function leerMultiplicadoresExcel(filas) {
  let h = -1;
  for (let i = 0; i < Math.min(filas.length, 20) && h < 0; i++) {
    const enc = (filas[i] || []).map(normalizar);
    if (enc.includes('ESTADO') && enc.includes('CODIGO SIGET')) h = i;
  }
  if (h < 0) return { error: 'No se encontró la hoja de multiplicadores (columnas "ESTADO" y "Código SIGET")' };
  const enc = filas[h].map(normalizar);
  const busca = inicio => enc.findIndex(e => e.startsWith(inicio));
  const proy = busca('PROYECCION PRIMARIO AB');
  const col = {
    estado: enc.indexOf('ESTADO'), codigo: enc.indexOf('CODIGO SIGET'), nc: enc.indexOf('NC'), configuracion: busca('CONFIGURACION'),
    tap: busca('POSICION DE TAP'), tensionTap: busca('NIVEL DE TENSION SEGUN TAP'), tensionBT: busca('NIVEL DE BAJA TENSION'),
    xMedidor: busca('X MEDIDOR'), testblock: busca('TESTBLOCK'),
    instalacion: busca('FECHA DE INSTALACION'), retiro: busca('FECHA DE RETIRO'), equipo: enc.indexOf('EQUIPO'),
    // Vab, Vbc y Vac van justo antes de las proyecciones (en el Excel del equipo a veces sin título)
    vab: enc.indexOf('VAB') >= 0 ? enc.indexOf('VAB') : (proy >= 3 ? proy - 3 : -1),
    vbc: enc.indexOf('VBC') >= 0 ? enc.indexOf('VBC') : (proy >= 2 ? proy - 2 : -1),
    vac: enc.indexOf('VAC') >= 0 ? enc.indexOf('VAC') : (proy >= 1 ? proy - 1 : -1),
  };
  const filasOk = []; const estadosRaros = new Set();
  for (const f of filas.slice(h + 1)) {
    const codigo = String(f?.[col.codigo] ?? '').replace(/[[\]#\s]/g, '').toUpperCase();
    if (!/^(CR|DA|DF)/.test(codigo)) continue;
    const celda = k => (col[k] >= 0 ? f[col[k]] : '');
    const tipo = codigo.slice(0, 2);
    const mult = {};
    const estadoTxt = String(celda('estado') ?? '').trim();
    if (estadoTxt) { mult.estado = enLista(estadoTxt, estadosDe(tipo)) || estadoTxt; if (!enLista(estadoTxt, estadosDe(tipo))) estadosRaros.add(estadoTxt); }
    const conf = enLista(celda('configuracion'), CONFIGURACIONES); if (conf) mult.configuracion = conf;
    const tap = String(celda('tap') ?? '').trim(); if (tap) mult.tap = enLista(tap, POSICIONES_TAP) || tap;
    const tb = normalizar(celda('testblock')); if (tb === 'SI' || tb === 'NO') mult.testblock = tb === 'SI' ? 'Sí' : 'No';
    // Vab/Vbc/Vac en 0 es la celda vacía del Excel
    NUMERICOS.forEach(k => { const v = celda(k); const n = num(typeof v === 'string' ? v.replace(',', '.') : v); if (n !== null && !(k.startsWith('v') && n === 0)) mult[k] = n; });
    // Programación del caso: día de instalación, retiro y equipo (las hojas Fecha del Excel salen de aquí)
    const instalacion = fechaExcel(celda('instalacion')); const retiro = fechaExcel(celda('retiro'));
    const equipo = String(celda('equipo') ?? '').trim().replace(/^0$/, '');
    if (!Object.keys(mult).length && !instalacion && !equipo) continue; // fila sin nada que importar
    filasOk.push({ codigo, nc: normalizarNC(celda('nc')), mult, instalacion, retiro, equipo });
  }
  return { filas: filasOk, estadosRaros: [...estadosRaros] };
}

// La hoja "Multiplicadores" del libro o, si ninguna se llama así, la primera que tenga sus columnas
export const hojaMultiplicadores = libro => leerHoja(libro, leerMultiplicadoresExcel, [...libro.orden].sort((a, b) => (/multiplicador/i.test(b) ? 1 : 0) - (/multiplicador/i.test(a) ? 1 : 0)));

// Cruza las filas con los casos guardados (mismo criterio que la programación)
export function planificarMultiplicadores(filas, campanas) {
  const porCampana = {}; const sinCaso = [];
  for (const p of filas) {
    const hit = buscarCasoImportado(p, campanas);
    if (!hit) { sinCaso.push(p); continue; }
    const actual = hit.caso.codigo || hit.caso.codigoEnte;
    (porCampana[hit.clave] ??= []).push({
      id: hit.id, codigo: actual, mult: p.mult, instalacion: p.instalacion, retiro: p.retiro, equipo: p.equipo, reemplaza: !!hit.caso.mult?.estado || !!hit.caso.mult?.tensionTap, notas: hit.caso.mult?.notas,
      codigoNuevo: p.codigo !== actual && !hit.caso.manual?.codigo ? p.codigo : null,
    });
  }
  const planes = Object.entries(porCampana).map(([clave, asignaciones]) => {
    const ids = new Set(asignaciones.map(a => a.id));
    const faltan = Object.entries(campanas[clave].casos || {}).filter(([id]) => !ids.has(id)).map(([id, c]) => c.codigo || c.codigoEnte || id).sort();
    // Cada día de instalación es una Fecha (1, 2, 3…) en orden, igual que al importar la programación.
    // El retiro de la Fecha se toma si viene en el archivo.
    const dias = [...new Set(asignaciones.map(a => a.instalacion).filter(Boolean))].sort().map((instalacion, i) => {
      const retiros = [...new Set(asignaciones.filter(a => a.instalacion === instalacion && a.retiro).map(a => a.retiro))].sort();
      return { n: String(i + 1), instalacion, retiro: retiros.at(-1) || '', casos: asignaciones.filter(a => a.instalacion === instalacion).length };
    });
    asignaciones.forEach(a => { a.fecha = dias.find(d => d.instalacion === a.instalacion)?.n || ''; });
    return { clave, asignaciones, faltan, dias };
  });
  return { planes: planes.sort((a, b) => a.clave.localeCompare(b.clave)), sinCaso };
}

// ── LISTADO A MEDIR (pedido del equipo) ──
// Después de la precampaña se le pasa al contratista para que arme su ruta: todos los casos menos los que no se pueden
// medir según el multiplicador (confirmado): cliente de baja, acceso denegado y, en DF, conexión no posible.
export const NO_SE_MIDEN = ['Cliente de baja', 'Acceso denegado', 'Conexión no posible'];
export function listadoAMedir(casos) {
  const medir = []; const fuera = [];
  for (const c of casos) (NO_SE_MIDEN.includes(c.mult?.estado) ? fuera : medir).push(c);
  return {
    filas: medir.map(c => ({ codigo: c.codigo || c.codigoEnte || '', tipo: c.tipo || String(c.codigo || c.codigoEnte || '').slice(0, 2), nc: c.nc || '', nombre: c.nombre || '', direccion: c.direccion || c.direccionEnte || '', corte: c.ct || '', medidor: c.medidor || '' })),
    descartados: fuera.map(c => ({ codigo: c.codigo || c.codigoEnte || '', motivo: c.mult.estado })),
  };
}
