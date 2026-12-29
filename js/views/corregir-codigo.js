// Ventana para corregir el código de un reclamo: se escribe el correcto y se ve qué va a cambiar antes de guardar
import { revisarCodigoNuevo } from '../domain/corregir-codigo.js';
import { inspeccionVacia } from '../domain/inspeccion.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const lista = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);

export function renderCorregirCodigo() {
  const c = state.corregirCodigo; const e = state.reclamos?.[c.id] || {}; const r = revisarCodigoNuevo(c.id, c.codigo, state); const listo = !r.vacio && !r.error;
  let html = `<div class="modal-overlay"><div class="modal hoja cft cc"><div class="modal-head"><div><div class="modal-titulo">Corregir código</div><div class="page-sub">${esc([e.codigo, e.nombre].filter(Boolean).join(', '))}</div></div><button class="modal-cerrar" onclick="cerrarCorregirCodigo()" title="Cerrar">✕</button></div>
    <label class="cft-campo"><span>Código correcto</span><input id="cc-codigo" value="${esc(c.codigo)}" placeholder="RE1…" autocapitalize="characters" autocomplete="off" spellcheck="false" ${c.guardando ? 'disabled' : ''} oninput="setCodigoCorrecto(this.value)">${r.error ? `<small class="cc-mal">${esc(r.error)}</small>` : ''}</label>`;
  if (listo) html += cambios(c, e, r);
  html += `<button class="inst-prim" ${listo && !c.guardando ? '' : 'disabled'} onclick="guardarCodigoCorregido()">${c.guardando ? 'Guardando…' : 'Corregir código'}</button>`;
  return html + '</div></div>';
}

function cambios(c, e, r) {
  const linea = (t, d) => `<div class="cc-f"><b>${t}</b><small>${d}</small></div>`;
  if (r.soloNumero) return `<div class="cc-l">${linea('Solo cambia el código del expediente', 'Es el mismo reclamo con otro número de medición')}</div>`;
  const tiene = [!inspeccionVacia(e.inspeccion) && 'inspección', e.estudio?.puntos && 'estudio', e.estudio?.memo && 'memo', e.ft && 'seguimiento FT'].filter(Boolean);
  let html = `<div class="cc-l"><div class="cc-t">Qué va a cambiar</div>${linea('El expediente', tiene.length ? `Se pasa completo: ${lista(['datos', ...tiene])}` : 'Se pasa completo con sus datos')}`;
  r.instalaciones.forEach(({ inst, ligada }) => {
    const sub = [inst.reclamo?.punto || inst.caso, inst.fechaInstalacion ? `instalado el ${fmtDate(inst.fechaInstalacion)}` : '', inst.lugar].filter(Boolean).join(', ');
    html += ligada ? linea(esc(inst.serie || 'Analizador sin serie'), esc(sub))
      : `<label class="cc-f cc-m"><input type="checkbox" ${c.dejar[inst.id] ? '' : 'checked'} ${c.guardando ? 'disabled' : ''} onchange="marcarInstCodigo(${jsArg(inst.id)}, this.checked)"><span><b>${esc(inst.serie || 'Analizador sin serie')}</b><small>${esc(sub)}</small></span></label>`;
  });
  if (r.yaEstaban.length) html += linea(`${r.yaEstaban.length} ${r.yaEstaban.length === 1 ? 'instalación que ya tenía' : 'instalaciones que ya tenían'} el código correcto`, `${r.yaEstaban.length === 1 ? 'Queda ligada' : 'Quedan ligadas'} a este reclamo: ${esc(r.yaEstaban.map(i => i.serie || i.caso).join(', '))}`);
  if (r.levantamientos.length || r.dibujos.length) html += linea(r.levantamientos.length && r.dibujos.length ? 'Levantamiento y dibujo' : r.dibujos.length ? 'Dibujo' : 'Levantamiento', esc([...new Set([...r.levantamientos, ...r.dibujos].map(([, x]) => x.nombre || x.referencia))].join(', ')));
  html += '</div>';
  const notas = [r.instalaciones.some(x => !x.ligada) && 'Desmarca una instalación solo si es de otro reclamo que sí lleva el código viejo.',
    e.estudio?.memo?.descargado && 'El memo ya se descargó con el código viejo: bájalo de nuevo.'].filter(Boolean);
  return html + notas.map(n => `<p class="cft-nota">${n}</p>`).join('');
}
