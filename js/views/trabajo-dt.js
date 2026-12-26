// Ventana de un trabajo de un reclamo DT: qué se manda a hacer, con su orden, quién y para cuándo, y cuándo se hizo
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { hoyLocal } from '../domain/trabajo.js';

const esc = s => escapeHtml(s ?? '');
export function renderTrabajoDT() {
  const f = state.trabajoDT; const nuevo = !f.tid;
  const campo = (k, t, mas = '') => `<div class="field"><label for="tdt-${k}">${t}</label><input id="tdt-${k}" value="${esc(f[k])}" ${mas} oninput="setTrabajoDT(${jsArg(k)}, this.value)"></div>`;
  return `<div class="modal-overlay"><div class="modal hoja trabajo-dt"><div class="modal-head"><div><div class="modal-titulo">${nuevo ? 'Mandar a hacer un trabajo' : 'Trabajo'}</div></div><button class="modal-cerrar" onclick="cerrarTrabajoDT()" title="Cerrar">✕</button></div>
    ${campo('motivo', '¿Por qué?')}${campo('texto', 'Trabajo', 'placeholder="Ej. Cambiar el transformador a 50 kVA"')}
    <div class="form-analisis">${campo('wo', 'Orden de trabajo (opcional)', 'placeholder="WO-000000"')}${campo('quien', '¿Quién lo hace? (opcional)')}${campo('para', '¿Para cuándo? (opcional)', 'type="date"')}${nuevo ? '' : campo('fecha', 'Se hizo el', `type="date" max="${hoyLocal()}"`)}</div>
    <button class="btn btn-primary" onclick="guardarTrabajoDT()">${nuevo ? 'Mandar trabajo' : 'Guardar'}</button>
    ${nuevo ? '<button class="btn btn-secondary" onclick="cerrarTrabajoDT()">Cancelar</button>' : '<button class="btn btn-secondary" onclick="quitarTrabajoDT()">Quitar el trabajo</button>'}</div></div>`;
}
