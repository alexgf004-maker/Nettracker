// Ventana de la BDI (se arma con lo dibujado; se escribe encima para corregir) y la revisión del plano antes de exportar
import { distanciaFuente, revisarPlano, tolDibujo } from '../domain/alimentacion.js';
import { medidaEtiqueta } from '../domain/dibujo.js';
import { fmtMetros } from '../domain/plano.js';
import { accionDe, elementosActuales, elementosPropuestos, filasBDI } from '../domain/propuesta.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
export function ventanasDib(d) {
  if (!state.dibBdi) return '';
  const { filas, ocultas } = filasBDI(d);
  const celda = (f, campo, v, nombre, clase = '') => { const at = `aria-label="${nombre}, ${esc(f.nom || 'fila nueva')}" onchange="setBdiDib(${jsArg(f.clave)}, ${jsArg(campo)}, this.value)"`; return `<td class="${clase || 'bdi-pts'} ${String(v || '').trim() || f.extra !== undefined ? '' : 'vacia'}" data-t="${nombre}">${clase ? `<input value="${esc(v)}" ${at}>` : `<textarea rows="${Math.max(1, Math.ceil(String(v || '').length / 22))}" ${at}>${esc(v)}</textarea>`}</td>`; };
  const cuerpo = filas.map((f, i) => `<tr class="${f.falta ? 'falta' : ''}"><td class="bdi-n">${i + 1}</td><td class="bdi-nom"><textarea rows="${Math.max(1, Math.ceil(String(f.nom).length / 40))}" aria-label="Nomenclatura ${i + 1}" onchange="setBdiDib(${jsArg(f.clave)}, 'nom', this.value)">${esc(f.nom)}</textarea></td>${celda(f, 'placa', f.placa, 'Placas')}${[['r', 'Retiro'], ['ir', 'Removido que se instala'], ['i', 'Nuevo']].map(([k, t]) => celda(f, `${k}.pts`, f[k].pts, `${t}, puntos`) + celda(f, `${k}.n`, f[k].n, `${t}, cantidad`, 'bdi-cant')).join('')}<td><button class="b b-l" aria-label="Quitar la fila ${i + 1}" onclick="ocultarBdiDib(${jsArg(f.clave)}, true)">✕</button></td></tr>`).join('');
  return `<div class="modal-overlay dib-modal bdi-fondo" onclick="if (event.target === this) abrirBdiDib(false)"><div class="modal hoja bdi">
    <div class="modal-head"><div class="modal-titulo">Tabla BDI</div><button class="modal-cerrar" onclick="abrirBdiDib(false)" title="Cerrar" aria-label="Cerrar">✕</button></div>
    <p class="page-sub">Sale de lo que marcaste en el dibujo. Escribe encima para corregir; lo que escribas se queda aunque cambies el dibujo.${filas.some(f => f.falta) ? ' En ámbar, lo que no tiene metros.' : ''}</p>
    ${filas.length ? `<div class="bdi-tabla"><table><thead><tr><th rowspan="2">N°</th><th rowspan="2">Nomenclatura</th><th rowspan="2">Placas</th><th colspan="2">Remoción (R)</th><th colspan="2">Removido que se instala (IR)</th><th colspan="2">Material nuevo (I)</th><th rowspan="2"></th></tr><tr>${'<th>Puntos</th><th>Cant. / m</th>'.repeat(3)}</tr></thead><tbody>${cuerpo}</tbody></table></div>` : '<div class="empty"><div class="empty-text">Todavía no hay trabajos en el dibujo. Selecciona un punto o un tramo y elige qué se hace en "En la propuesta".</div></div>'}
    <div class="barra-acciones">${filas.length ? '<button class="b b-p" onclick="copiarBdiDib()">Copiar para Word</button><button class="b b-g" onclick="excelBdiDib()">Bajar en Excel</button>' : ''}<button class="b b-g" onclick="agregarBdiDib()"><i class="ic ic-plus"></i> Fila</button>${ocultas.map(f => `<button class="b b-l" onclick="ocultarBdiDib(${jsArg(f.clave)}, false)">Volver a poner: ${esc(f.nom.slice(0, 30))}</button>`).join('')}</div></div></div>`;
}

// Avisos del plano y la distancia del usuario a la fuente, hoy y con la propuesta (arriba del panel de la lámina)
export function avisosPlano(d) {
  if (!d.elementos.some(e => e.tipo === 'polilinea' && e.puntos.length > 1)) return '';
  const w = d.fondo?.w || d.lienzo?.w || 1600; const h = d.fondo?.h || d.lienzo?.h || 1000; const avisos = revisarPlano(d, { accionDe, hoja: { w, h, medida: e => medidaEtiqueta(e) } });
  const tol = tolDibujo(d); const hoy = distanciaFuente(elementosActuales(d.elementos), d.escala, tol); const luego = distanciaFuente(elementosPropuestos(d.elementos, tol), d.escala, tol); const cambia = hoy && luego && Math.abs(hoy.metros - luego.metros) > 1;
  const dist = hoy ? `<div class="dib-dist"><b>${fmtMetros(hoy.metros)}</b><span>del usuario a ${esc(hoy.trafo.referencia || 'su transformador')} por la red${cambia ? `. Con la propuesta, <b>${fmtMetros(luego.metros)}</b>` : ''}${hoy.aprox ? ', desde el poste más cercano' : ''}</span></div>` : '';
  if (!dist && !avisos.length) return '';
  return `<section class="dib-sec"><h4>Revisión del plano</h4>${dist}${avisos.length ? avisos.slice(0, 12).map(a => `<button class="dib-aviso ${a.nivel}" ${a.id ? `onclick="seleccionarDib(${jsArg(a.id)})"` : 'disabled'}><i class="ic ic-${a.nivel === 'mal' ? 'alerta' : 'info'}"></i><span>${esc(a.texto)}</span></button>`).join('') : '<div class="dib-aviso ok"><i class="ic ic-check"></i><span>No le encontré nada raro</span></div>'}</section>`;
}
