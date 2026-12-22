// Ventana para registrar descargas en bloque (ver actions/descargas.js), con el mismo estilo que Registrar retiro y
// Registrar descarga. Cada equipo se marca o desmarca; el fallo se elige en su fila
import { TECNICOS } from '../config.js';
import { FALLAS_MEDICION } from '../actions/descargas.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { area, conTildes, segmento, ventana } from './ventana.js';

const esc = s => escapeHtml(s ?? '');

function fila(r, b) {
  const sel = !!b.sel[r.id]; const fallo = b.fallo[r.id] || ''; const previas = r.descargas?.length || 0;
  const estado = `${r.retirado ? `Retirado ${fmtDate(r.fechaRetiroReal)}` : `Retiro ${fmtDate(r.fechaRetiro)}`}${previas ? `, ${previas} ${previas === 1 ? 'descarga previa' : 'descargas previas'}` : ''}`;
  return `<div class="desc-fila ${sel ? '' : 'apagada'} ${sel && fallo ? 'con-fallo' : ''}">
    <label class="desc-check"><input type="checkbox" ${sel ? 'checked' : ''} onchange="toggleDescargaBloque(${jsArg(r.id)})" aria-label="Descargar ${esc(r.serie)}">
      <span class="desc-tx"><b>${esc(r.serie)}</b><small>${esc([r.caso, r.lugar].filter(Boolean).join(' · '))}</small><small>${estado}</small></span></label>
    <select class="desc-fallo" aria-label="Resultado de ${esc(r.serie)}" ${sel ? '' : 'disabled'} onchange="falloDescargaBloque(${jsArg(r.id)}, this.value)">
      <option value="">Correcta</option>${FALLAS_MEDICION.map(f => `<option value="${esc(f)}" ${fallo === f ? 'selected' : ''}>${esc(conTildes(f))}</option>`).join('')}</select></div>`;
}

export function renderDescargaBloque() {
  const b = state.descargaBloque;
  const regs = b.ids.map(id => state.records.find(r => r.id === id)).filter(Boolean);
  const n = regs.filter(r => b.sel[r.id]).length;
  const izq = `<div><div class="desc-cab"><h3>¿Cuáles descargaste?</h3><button type="button" onclick="todosDescargaBloque(${n < regs.length})">${n < regs.length ? 'Marcar todos' : 'Quitar todos'}</button></div>
    <div class="desc-lista">${regs.map(r => fila(r, b)).join('')}</div><p class="ret-aviso">Si una medición tuvo fallo, elígelo en su fila.</p></div>`;
  const der = `<div class="desc-quien"><h3>¿Quién hizo la descarga?</h3>${segmento(b.tecnico, TECNICOS.map(t => [t, t.split(' ')[0]]), 'setDescargaBloqueTecnico')}</div>
    ${area('desc-notas', 'Notas para todos (opcional)', b.notas, 'setDescargaBloqueNotas')}`;
  return ventana({ titulo: 'Registrar descargas', sub: `${b.titulo}, ${regs.length} ${regs.length === 1 ? 'equipo' : 'equipos'} por descargar`, cerrar: 'cerrarDescargaBloque', clase: 'desc-bloque', tocarFuera: true, izq, der,
    boton: `<button type="button" class="inst-prim" ${n ? '' : 'disabled'} onclick="guardarDescargaBloque()">${n ? `Registrar ${n} ${n === 1 ? 'descarga' : 'descargas'}` : 'Marca al menos un equipo'}</button>` });
}
