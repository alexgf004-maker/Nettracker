// MCI semanal (lo pide la revisión cada viernes): una hoja "DATA AL dd-mm-aaaa" con un caso por fila y su "RESUMEN"
// (conteo por estado). Se arma desde el MCI anterior (que el equipo sube) y el Control de casos: los casos de la app
// toman su estado, sus fechas y los avances nuevos (se anteponen al comentario, como lo escribe el equipo); los que no
// están en la app quedan como estaban. Funciones puras.
import { bitacoraControl, estadoControl } from './control.js';
import { compensa, DIAS_SOLUCION_FT } from './ft.js';
import { diasEntre } from './trabajo.js';

// Columnas del MCI (A–Q), en el orden del archivo del equipo
export const COLUMNAS_MCI = ['COD SIGET', 'DÍAS TRANSCURRIDOS', 'DIAS CON QUE FINALIZA/CIERRE', 'COD CPT ', 'TIPO DE CASO', 'ESTADO', 'CLIENTE', 'DIRECCION', 'COMENTARIO DEL ESTADO',
  'FECHA EN QUE SE SOLICITO ELABORACION DE PRESUPUESTO', 'FECHA EN QUE SE RECIBIO PRESUPUESTO', 'FECHA EN QUE SE SOLICITO LA PROGRAMACION DE MANIOBRA (INNOVA)', 'PPTO/RI', 'CODIGO FPE',
  'FECHA EN QUE INICIA EL CASO', 'INICIO REMEDICIÓN / FINALIZACIÓN NO PROCEDENTE', ' MONTO COMPENSACION A 90 DÍAS '];
export const COLUMNAS_FECHA = new Set([9, 10, 11, 14, 15]);

// Cómo escribe el MCI cada estado del control
const ESTADO_MCI = { 'Gestión de ejecución': 'GESTIÓN EJECUCIÓN', 'Aprobación de informe DELSUR': 'APROBACIÓN INFORME, DELSUR', 'Aprobación de presupuesto': 'APROBACIÓN DE PRESUPUESTO' };
export const estadoMCI = e => ESTADO_MCI[e] || String(e || '').toUpperCase();

// Días que salen de restar una fecha vacía en la fórmula del Excel (46363, −46213): no son días
const basura = v => typeof v === 'number' && Math.abs(v) > 40000;
const limpiar = v => (v === null || v === undefined ? '' : v);
const norm = c => String(c || '').trim().toUpperCase();
const iso = d => (d instanceof Date && !Number.isNaN(d) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');

// Fecha del nombre de la hoja ("DATA AL 11-12-2026") → '2026-12-11'
export function fechaDeHoja(nombre) {
  const m = String(nombre || '').match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}
// La última hoja de datos del MCI anterior
export const ultimaHojaDatos = nombres => [...nombres].filter(n => /^DATA/i.test(n.trim())).pop() || null;

// Filas del MCI anterior (arreglos de 17 valores; las fechas como Date) sin las vacías ni las de relleno
export function filasPrevias(aoa) {
  return (aoa || []).slice(1).filter(r => norm(r[0])).map(r => Array.from({ length: COLUMNAS_MCI.length }, (_, i) => limpiar(r[i])));
}

// Avances escritos desde el MCI anterior, lo más reciente primero, unidos como en el comentario del equipo
function avancesDesde(x, desde) {
  return bitacoraControl(x).filter(a => !desde || a.fecha > desde).map(a => String(a.texto).trim().replace(/\.?$/, '.')).join(' ');
}

// Si el caso se penaliza (regla del equipo, domain/plazo90.js): vencido con la hora, o remedición colocada tarde aunque salga
// DT. Puesta a tiempo no, aunque siga abierto. Cerrado sin saberse cuándo se colocó, o sin caso FT: por los días, como antes
function vaConMonto(x, dias) {
  const p = x.plazo; const porDias = Number(dias) > DIAS_SOLUCION_FT;
  if (!p?.limite) return porDias; if (p.penalizado || x.vencido) return true;
  return x.cerrado && p.estado !== 'aTiempo' ? porDias : false;
}

// filas: las del Control de casos (filasControl); previas: filasPrevias del MCI anterior; desde: fecha de esa hoja
export function generarMCI({ filas, previas = [], hoy, desde = null }) {
  const porCodigo = new Map(filas.map(f => [norm(f.x.codigo), f]));
  filas.forEach(f => { if (f.x.codigoCaso) porCodigo.set(norm(f.x.codigoCaso), f); });
  const usados = new Set();
  const fecha = v => (v instanceof Date ? v : v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00`) : v);
  const fila = (f, prev) => {
    const x = f.x; const sol = x.ft?.solucion || {}; const h = sol.hitos || {};
    const r = prev ? [...prev] : Array(COLUMNAS_MCI.length).fill('');
    r[0] = prev ? prev[0] : x.codigoCaso || x.codigo;
    const inicio = x.inicio || (prev && iso(prev[14]));
    const fin = estadoControl(x) === 'Finalizado' || f.cerrado;
    const cierre = x.ft?.remedicion?.fecha || h.correoDT?.fecha || null;
    r[1] = inicio ? diasEntre(inicio, fin && cierre ? cierre : hoy) : '';
    r[2] = fin && inicio && cierre ? diasEntre(inicio, cierre) : (prev && !basura(prev[2]) ? prev[2] : '');
    const memo = x.ft?.estudio?.memo?.codigo || x.memo || '';
    if (memo) r[3] = memo; else if (!prev) r[3] = 'ESPERA';
    if (!prev) r[4] = x.tipo === 'reclamo' || x.tipo === 'reclamoDT' ? 'RECLAMO' : 'CAMPAÑA RT';
    // Traído del MCI y sin moverse: el estado queda como lo escribió el equipo (GENERAR RI, APROBACIÓN DE INFORME, INNOVA…)
    r[5] = prev && x.ft?.antes?.estado === f.estado && !basura(prev[5]) && String(prev[5]).trim() ? prev[5] : estadoMCI(f.estado);
    if (x.caso?.nombre) r[6] = x.caso.nombre;
    if (x.direccion || x.caso?.direccion) r[7] = x.direccion || x.caso.direccion;
    const nuevos = avancesDesde(x, desde);
    r[8] = [nuevos, prev ? String(prev[8] || '').trim() : ''].filter(Boolean).join(' ');
    if (h.pttoSolicitado?.fecha) r[9] = fecha(h.pttoSolicitado.fecha); else if (!prev) r[9] = 'PENDIENTE';
    if (h.pttoRecibido?.fecha) r[10] = fecha(h.pttoRecibido.fecha); else if (!prev) r[10] = 'PENDIENTE';
    if (h.ejecSolicitada?.fecha) r[11] = fecha(h.ejecSolicitada.fecha); else if (!prev) r[11] = 'PENDIENTE';
    if (sol.ri) r[12] = sol.ri; else if (!prev) r[12] = 'PENDIENTE';
    if (sol.fpe) r[13] = sol.fpe; else if (!prev) r[13] = '_';
    if (inicio) r[14] = fecha(inicio);
    const remIni = x.remedicionInstalada?.fecha || (x.tipo === 'reclamoDT' && x.informe?.fecha) || null;
    if (remIni) r[15] = fecha(remIni); else if (!prev) r[15] = 'PENDIENTE';
    // Monto a 90 días (confirmado): la compensación diaria por 90. Solo en los que se penalizan (vaConMonto); si
    // el MCI anterior ya trae un monto escrito, se queda ese
    const diaria = Number(x.ft?.compensacionDiaria) || 0; const escrito = prev && String(prev[16]).trim() !== '' && Number(prev[16]) !== 0;
    if (!escrito && diaria > 0 && vaConMonto(x, r[1])) r[16] = Math.round(diaria * DIAS_SOLUCION_FT * 100) / 100;
    else if (!prev) r[16] = 0;
    return r;
  };
  // Los que ya salieron como FINALIZADO en el MCI anterior no se repiten (confirmado por el equipo: aparecen una semana)
  const out = previas.filter(prev => {
    if (norm(prev[5]) !== 'FINALIZADO') return true;
    const f = porCodigo.get(norm(prev[0])); if (f) usados.add(f);
    return false;
  }).map(prev => {
    const f = porCodigo.get(norm(prev[0]));
    if (!f) {
      // No está en la app: igual, solo los días con su fecha de inicio (antes salía 46363 con la fecha vacía)
      const r = [...prev]; const ini = iso(prev[14]);
      if (ini) r[1] = diasEntre(ini, hoy); else if (basura(r[1])) r[1] = '';
      if (basura(r[2])) r[2] = '';
      return r;
    }
    usados.add(f);
    return fila(f, prev);
  });
  filas.filter(f => !usados.has(f) && !f.cerrado).forEach(f => out.push(fila(f, null)));
  return out;
}

// Vencidos de la app que salen sin monto porque les falta la compensación diaria. mci: lo que devuelve generarMCI
export function vencidosSinMonto(mci, filas) {
  const conMonto = new Set(mci.filter(r => String(r[16]).trim() !== '' && Number(r[16]) !== 0).map(r => norm(r[0])));
  const van = new Set(mci.map(r => norm(r[0])));
  return filas.filter(f => compensa(f.x) && (f.x.vencido || (f.x.plazo?.penalizado && [f.x.codigo, f.x.codigoCaso].some(k => k && van.has(norm(k))))) && !(Number(f.x.ft?.compensacionDiaria) > 0) && ![f.x.codigo, f.x.codigoCaso].some(k => k && conMonto.has(norm(k)))).map(f => f.x.codigoCaso || f.x.codigo);
}

// Con monto (venía escrito en el MCI anterior) aunque su remedición se colocó a tiempo: se respeta, y se avisa para revisarlo
export function montosPorRevisar(mci, filas) {
  const conMonto = new Set(mci.filter(r => Number(r[16]) > 0).map(r => norm(r[0])));
  return filas.filter(f => f.x.plazo?.estado === 'aTiempo' && !f.x.vencido && [f.x.codigo, f.x.codigoCaso].some(k => k && conMonto.has(norm(k)))).map(f => f.x.codigoCaso || f.x.codigo);
}

// Hoja RESUMEN: cuántos casos hay en cada estado (como la tabla dinámica del equipo)
export function resumenMCI(filas) {
  const c = new Map();
  filas.forEach(r => { const e = String(r[5] || '').trim() || '(en blanco)'; c.set(e, (c.get(e) || 0) + 1); });
  const lista = [...c.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  return [['Etiquetas de fila', 'Cuenta de COD SIGET'], ...lista, ['Total general', filas.length]];
}

// Nombre de la hoja: "DATA AL 18-12-2026"
export const nombreHojaMCI = (prefijo, hoy) => `${prefijo} ${hoy.slice(8, 10)}-${hoy.slice(5, 7)}-${hoy.slice(0, 4)}`;
