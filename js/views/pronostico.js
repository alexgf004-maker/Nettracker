// Fechas para llegar al día 90 (propuesta C, elegida por el equipo junto con el grupo "No van a llegar" de Control): por cada
// paso que falta, cuándo se haría a este ritmo y para cuándo tendría que estar
import { conPronostico, DIAS_REMEDICION } from '../domain/pronostico.js';
import { filasTrabajo } from '../domain/equipo-trabajo.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const dias = n => cuantos(n, 'día', 'días');
const dm = f => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;
// [en la tabla, en una frase]
const PASO = {
  inspeccion: ['Inspección', 'la inspección'], memoFirmado: ['Memo firmado', 'el memo firmado'], memoEnviado: ['Memo enviado a DELSUR', 'enviar el memo'], memoAprobado: ['DELSUR aprueba el memo', 'la aprobación del memo'],
  pttoSolicitado: ['Pedir el presupuesto', 'pedir el presupuesto'], pttoRecibido: ['Recibir el presupuesto', 'el presupuesto de INNOVA'], pttoAprobado: ['DELSUR aprueba el presupuesto', 'la aprobación del presupuesto'],
  ejecSolicitada: ['Pedir la ejecución', 'pedir la ejecución'], ejecutado: ['Trabajo ejecutado', 'la ejecución'],
};
export const loQueMasTarda = p => (p.mayor ? `Lo que más tarda: ${PASO[p.mayor.k][1]}, ${dias(p.mayor.queda)}` : '');

export function renderPronostico() {
  const { clave, id } = state.pronostico; const hoy = hoyLocal(); const filas = filasTrabajo(state.campanas, state.reclamos, state.records, hoy);
  const f = conPronostico(filas, filas, hoy).find(o => o.x.clave === clave && o.x.id === id && o.x.tipo !== 'reclamoDT'); const p = f?.pron; if (!p) return '';
  const x = f.x; const cuando = (d, quiere) => (d < hoy && quiere ? 'ya pasó' : d <= hoy ? 'hoy' : dm(d)); const tarde = p.tarde > 0;
  const fila = (t, a, b) => `<tr><td>${t}</td><td class="${tarde ? 'am' : ''}">${a}</td><td>${b}</td></tr>`;
  const sin = p.pasos.filter(q => q.sinDato).map(q => PASO[q.k][1]); const notas = [];
  if (p.pasos.some(q => q.para < hoy)) notas.push('Donde dice "ya pasó", ni haciéndolo hoy alcanza: también hay que acortar lo que sigue.');
  if (p.mayor?.tarda) notas.push(`Lo que más tarda es ${PASO[p.mayor.k][1]}: ${dias(p.mayor.tarda)}, según ${cuantos(p.mayor.n, 'caso', 'casos')}.`);
  if (sin.length) notas.push(`${tarde ? 'Puede ser más' : 'La fecha es la más temprana posible'}: todavía no hay casos suficientes para saber cuánto tarda ${sin.length > 1 ? `${sin.slice(0, -1).join(', ')} ni ${sin.at(-1)}` : sin[0]}.`);
  if (p.sinDecidir) notas.push('No cuenta un presupuesto: si lo necesita, tarda más.');
  return `<div class="modal-overlay"><div class="modal hoja cft pron"><div class="modal-head"><div class="modal-titulo">${esc(x.codigo)}</div><button class="modal-cerrar" onclick="cerrarPronostico()" title="Cerrar">✕</button></div>
    <p>${x.caso?.nombre ? `${esc(x.caso.nombre)}, ` : ''}día ${x.dias} de ${DIAS_SOLUCION_FT}</p><h3>${tarde ? `A este ritmo cierra ${dias(p.tarde)} tarde` : p.sinDato ? 'Todavía no se sabe si llega' : 'A este ritmo sí llega'}</h3><p>Cerraría el ${dm(p.cierre)}${p.sinDato ? ' o después' : ''} y vence el ${dm(x.limite)}.</p>
    <table><thead><tr><th>Lo que falta</th><th>A este ritmo</th><th>Para llegar</th></tr></thead><tbody>${p.pasos.map(q => fila(PASO[q.k][0], q.sinDato ? 'sin dato' : cuando(q.ritmo), cuando(q.para, true))).join('')}${fila(`Remedición, ${dias(DIAS_REMEDICION)}`, dm(p.cierre), dm(x.limite))}</tbody></table>
    ${notas.map(n => `<p>${esc(n)}</p>`).join('')}<button type="button" class="inst-prim" onclick="cerrarPronostico(); switchTab('ft'); abrirFT(${jsArg(clave)}, ${jsArg(id)})">Abrir el caso</button></div></div>`;
}
