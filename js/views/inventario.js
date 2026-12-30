// Pestaña Inventario
import { CONDICIONES, SEDES } from '../config.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { AREAS_DUENAS } from '../domain/inventario.js';
import { segmentoClaseA } from './clase-a.js';
import { renderListaEquipos, renderMemoNuevo, renderOrdenar } from './equipos.js';

export function renderInventario() {
  let html = '';

  if (state.view === 'lista') html += renderListaEquipos();
  else if (state.view === 'memo_nuevo' && state.memoNuevo) html += renderMemoNuevo();
  else if (state.view === 'ordenar' && state.ordenar) html += renderOrdenar();

  else if (state.view === 'equipo_form') {
    html += `<div class="content">
        <div class="page-title">${state.editEqId ? 'Editar equipo' : 'Agregar equipo'}</div>
        <div class="field"><label>Número de serie *</label>
          <input placeholder="Ej: 1333S2311" value="${escapeHtml(state.equipoForm.serie)}" oninput="setEF('serie',this.value)">
        </div>
        <div class="field"><label>Viñeta (N° inventario)</label>
          <input placeholder="Ej: 11063" value="${escapeHtml(state.equipoForm.vineta || '')}" oninput="setEF('vineta',this.value)">
        </div>
        <div class="field"><label>Modelo / marca *</label>
          <input placeholder="Ej: ECAPLUS / DRANETZ" value="${escapeHtml(state.equipoForm.modelo)}" oninput="setEF('modelo',this.value)">
        </div>
        <div class="field"><label>¿Es clase A?</label>
          <div class="segmento segmento-ancho" id="ef-clase-a">${segmentoClaseA(state.equipoForm)}</div>
          <small class="cft-nota">Solo los clase A miden perturbaciones (DA y DF).</small>
        </div>
        <div class="field"><label>Área dueña *</label>
          <div class="segmento segmento-ancho">${AREAS_DUENAS.map(a => `<button class="${state.equipoForm.area === a ? 'active' : ''}" onclick="setEF('area', ${jsArg(a)})">${a}</button>`).join('')}</div>
        </div>
        <div class="field"><label>Sede de almacenamiento *</label>
          <select oninput="setEF('sede',this.value)" style="background-image:url('data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 12 12%22%3E%3Cpath fill=%2294a3b8%22 d=%22M6 8L1 3h10z%22/%3E%3C/svg%3E');background-repeat:no-repeat;background-position:right 14px center;padding-right:36px;appearance:none">
            ${SEDES.map(s => '<option value="'+s+'" '+(state.equipoForm.sede===s?'selected':'')+'>'+s+'</option>').join('')}
          </select>
        </div>
        <div class="field"><label>Condición del equipo *</label>
          <div style="display:flex;gap:8px">
            ${CONDICIONES.map(c => {
            const sel = state.equipoForm.condicion === c.key;
            return '<div onclick="setEF(\'condicion\',\''+c.key+'\')" style="flex:1;padding:10px 6px;border-radius:10px;border:2px solid '+(sel?c.color:'var(--border)')+';background:'+(sel?c.bg:'#fff')+';text-align:center;cursor:pointer"><div style="font-size:18px">'+c.icon+'</div><div style="font-size:11px;font-weight:700;color:'+(sel?c.color:'var(--text3)')+'">'+c.label+'</div></div>';
          }).join('')}
          </div>
        </div>
        <div class="field"><label>Notas</label>
          <textarea placeholder="Observaciones del equipo..." oninput="setEF('notas',this.value)">${escapeHtml(state.equipoForm.notas)}</textarea>
        </div>
        <button class="btn btn-primary" onclick="saveEquipo()">${state.editEqId ? 'Guardar cambios' : 'Agregar al inventario'}</button>
      </div>`;
  }

  else if (state.view === 'equipo_detalle') {
    const eq = state.equipos.find(x => x.id === state.editEqId);
    if (!eq) { state.view = 'lista'; return null; }
    html += renderListaEquipos(eq); // en la compu, la lista con la ficha a la derecha; en el celular, solo la ficha
  }
  return html;
}
