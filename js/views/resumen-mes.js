// Ventana del resumen del mes (Control de casos, Reportes)
import { resumenDelMes } from '../actions/resumen-mes.js';
import { hoyLocal, MESES } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;

export function renderResumenMes() {
  const { mes, texto } = state.resumenMes; const r = resumenDelMes(mes); const ultimo = mes >= hoyLocal().slice(0, 7);
  const cuerpo = texto === null ? `<section class="eqf-caja resm-tx"><b>${esc(r.titulo)}</b>${r.parrafos.map(p => `<p>${esc(p)}</p>`).join('')}</section>`
    : `<label class="cft-campo"><span>Texto</span><textarea id="resumen-texto" rows="16" oninput="setResumenMes(this.value)">${esc(texto)}</textarea></label>`;
  return `<div class="modal-overlay"><div class="modal hoja cft resm" role="dialog" aria-label="Resumen del mes"><div class="modal-head"><div><div class="modal-titulo">Resumen del mes</div><div class="page-sub">La app lo redacta con lo que está registrado. Revísalo antes de mandarlo.</div></div><button class="modal-cerrar" onclick="cerrarResumenMes()" title="Cerrar">✕</button></div>
    <div class="cal-nav"><button type="button" onclick="moverResumenMes(-1)" aria-label="Mes anterior">${ic('chevron-left')}</button><b>${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}${ultimo ? ' (en curso)' : ''}</b><button type="button" onclick="moverResumenMes(1)" aria-label="Mes siguiente" ${ultimo ? 'disabled' : ''}>${ic('chevron-right')}</button></div>
    ${cuerpo}<button type="button" class="inst-prim" onclick="copiarResumenMes()">${ic('clipboard')} Copiar texto</button><button type="button" class="inst-prim sec" onclick="corregirResumenMes(${texto === null})">${texto === null ? 'Corregir antes de copiar' : 'Volver al texto de la app'}</button></div></div>`;
}
