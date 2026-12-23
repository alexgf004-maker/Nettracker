// Ventana "Eliminados y cambios" del administrador
import { state } from '../state.js';
import { escapeHtml as esc, fmtDate, jsArg, today } from '../utils.js';

const hora = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const dia = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
// fechaRetiroReal → fecha retiro real
const legible = s => String(s).replace(/([a-zñ])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
const VERBO = { push: 'Agregó', set: 'Guardó', update: 'Cambió', agregar: 'Agregó', remove: 'Quitó' };

// Qué se tocó, con el nombre con el que se conoce
function cosa(ruta) {
  const [nodo, id, sub, casoId] = ruta.split('/'); const que = (t, x) => (x ? `${t} ${x}` : t);
  if (nodo === 'analizadores') { const r = state.records.find(x => x.id === id); return que('instalación', r ? [r.caso, r.serie].filter(Boolean).join(', ') : ''); }
  if (nodo === 'equipos') return que('equipo', state.equipos.find(x => x.id === id)?.serie);
  if (nodo === 'reclamos') return que('reclamo', state.reclamos?.[id]?.codigo || String(id).replace(/^RE-/, ''));
  if (nodo === 'campanas') { const c = sub === 'casos' && state.campanas?.[id]?.casos?.[casoId]; return c ? `caso ${c.codigo || casoId}` : `campaña ${String(id).replace('_', ', ').replace('CPT-', 'CPT ')}`; }
  return { validaciones: 'validación de TAP', historialCargas: 'despacho', memosEquipos: 'memo de equipos', config: 'configuración' }[nodo] || nodo;
}
// La parte de adentro que se cambió (ft/solucion/hitos/inspeccion → inspeccion)
const parte = ruta => { const p = ruta.split('/'); const n = p[0] === 'campanas' && p[2] === 'casos' ? 4 : 2; const x = p.slice(n).filter(k => !/^(-|k?\d)/.test(k)); return x.length ? legible(x.at(-1)) : ''; };

export function renderHistorial() {
  const h = state.historial; const op = (k, t) => `<button type="button" class="${h.vista === k ? 'active' : ''}" aria-pressed="${h.vista === k}" onclick="verHistorial('${k}')">${t}</button>`;
  let html = `<div class="modal-overlay"><div class="modal hoja historial" role="dialog" aria-modal="true" aria-label="Eliminados y cambios"><div class="modal-head"><div class="modal-titulo">Eliminados y cambios</div><button class="modal-cerrar" onclick="cerrarHistorial()" title="Cerrar">✕</button></div>
    <div class="segmento segmento-ancho">${op('eliminados', 'Eliminados')}${op('cambios', 'Cambios')}</div>`;
  if (h.vista === 'cambios') html += `<div class="hist-filtros"><input type="date" id="hist-dia" aria-label="Día" max="${today()}" value="${esc(h.dia)}" onchange="diaHistorial(this.value)"><input id="hist-buscar" autocomplete="off" placeholder="Persona, caso o equipo" aria-label="Buscar en los cambios" value="${esc(h.buscar)}" oninput="buscarHistorial(this.value)"></div>`;
  if (h.cargando) return html + '<p class="cft-nota">Cargando…</p></div></div>';
  if (h.error) return html + `<div class="aviso aviso-rojo">No se pudo leer: ${esc(h.error)}</div></div></div>`;
  if (h.vista === 'eliminados') {
    html += h.lista.length ? `<div class="hoja-lista">${h.lista.map(x => `<div class="hoja-fila"><span><b>${esc([x.tipo, x.nombre].filter(Boolean).join(' '))}</b><small>${esc(`Lo eliminó ${x.por || 'alguien'} el ${dia(x.t)} a las ${hora(x.t)}`)}</small></span><button type="button" class="eqf-link" onclick="restaurarEliminado(${jsArg(x.id)})">Restaurar</button></div>`).join('')}</div>`
      : '<p class="cft-nota">Nada eliminado. Lo que se borre desde ahora queda aquí y se puede restaurar.</p>';
  } else {
    const q = h.buscar.trim().toLowerCase();
    const filas = h.lista.map(x => { const p = parte(x.ruta); return { t: x.t, por: x.por, que: `${x.op === 'remove' && x.ruta.split('/').length === 2 ? 'Eliminó' : VERBO[x.op] || 'Cambió'} ${p ? `${p} en ` : ''}${cosa(x.ruta)}`, texto: legible(x.texto || '') }; }).filter(x => !q || `${x.por} ${x.que} ${x.texto}`.toLowerCase().includes(q));
    html += filas.length ? `<div class="hoja-lista">${filas.slice(0, 200).map(x => `<div class="hoja-fila"><span><b>${esc(x.que)}</b><small>${esc([`${hora(x.t)}, ${x.por}`, x.texto].filter(Boolean).join('. '))}</small></span></div>`).join('')}</div>${filas.length > 200 ? `<p class="cft-nota">Se ven los últimos 200 de ${filas.length}; busca para encontrar los demás.</p>` : ''}`
      : `<p class="cft-nota">${q ? `Ningún cambio con "${esc(h.buscar)}" ese día.` : `Sin cambios el ${fmtDate(h.dia)}.`}</p>`;
  }
  return html + '</div></div>';
}
