// Utilidades puras: fechas, formularios vacíos y cálculo de estados
import { enMemoria, recordada } from './domain/memoria.js';
import { state } from './state.js';

export function areaToSede(area) {
  if (area === 'Campos y Servicios') return 'Con Campos y Servicios';
  return 'Plantel Central';
}

export function emptyForm() {
  return { equipoId: null, serie: '', modelo: '', caso: '', lugar: '', lat: null, lng: null, fechaInstalacion: today(), fechaRetiro: '', notas: '', sede: 'Plantel Central', areaInstalacion: 'CPT MT', energiaTipoInst: 'ninguna', energiaInstUna: '', energiaInstPunta: '', energiaInstResto: '', energiaInstValle: '', horaInstalacion: horaActual(), xMedidor: '', tensionServicio: '', conPlanilla: false, planilla: {}, planillaOrigen: null };
}

export function emptyEF() {
  return { serie: '', modelo: '', notas: '', sede: 'Plantel Central', condicion: 'bueno', vineta: '', area: '' };
}

// Hora actual "HH:MM" (hora de instalación y de retiro de la planilla)
export function horaActual() { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
// Hoy en hora local (toISOString da la fecha UTC: en El Salvador, después de las 6 p. m. ya es la de mañana)
export const fechaLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function today() { return fechaLocal(new Date()); }
// "1 caso", "3 casos"
// Color con que se escribe el área: MT en azul, BT en ámbar y las demás en gris
export const tonoArea = area => ({ 'CPT MT': 'mt', 'CPT BT': 'bt' }[area] || '');
export const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export function fmtDate(d) { if (!d) return '—'; const [y,m,dd] = d.split('-'); return `${dd}/${m}/${y}`; }
export function daysUntil(d) { if (!d || typeof d !== 'string') return 999; const [y,m,dd] = d.split('-').map(Number); if (!y||!m||!dd) return 999; const r = new Date(y, m-1, dd); const n = new Date(); n.setHours(0,0,0,0); r.setHours(0,0,0,0); return Math.round((r-n)/86400000); }

export function calcSt(r) {
  if (r.retirado) return 'RETIRADO';
  if (r.fechaInstalacion && daysUntil(r.fechaInstalacion) > 0) return 'PROGRAMADO';
  const d = daysUntil(r.fechaRetiro);
  if (d < 0) return 'VENCIDO';
  return d <= 3 ? 'PROXIMO' : 'ACTIVO';
}

const idsEnCampo = recordada(registros => new Set(registros.filter(r => !r.retirado).map(r => r.equipoId)));
export function eqEnCampo(eq) { return enMemoria() ? idsEnCampo(state.records).has(eq.id) : state.records.some(r => r.equipoId === eq.id && !r.retirado); }
export function eqSt(eq) {
  if (eqEnCampo(eq)) return 'instalado';
  if (eq.prestado) return 'prestado';
  return 'disponible';
}

export function eqPrestado(eq) { return !!eq.prestado; }

// Escapa texto escrito por el usuario antes de meterlo en HTML
// Valor para pasar a una función dentro de onclick/onchange="…": como cadena de JS (JSON) y escapado para el atributo.
// Con '${esc(x)}' un código con comilla (p. ej. de un Excel importado) cerraba la cadena y se ejecutaba (revisión de
// seguridad); así siempre llega como texto. Uso: onclick="abrir(${jsArg(id)})"
export const jsArg = v => escapeHtml(JSON.stringify(v === null || v === undefined ? '' : String(v)));

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
