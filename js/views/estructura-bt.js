// Estructuras del secundario con su dibujo (elegido por el equipo, "Lista con ficha"): una fila por estructura con sus
// números, y al tocarla su ficha. Dibujos propios: azul la misma red, naranja la que queda separada, claro el tramo que se
// une y punteado el neutro. Lo usa selectorEstructuras (dibujo.js) en Dibujar y Levantamiento.
import { alSeccionar, codigosBT, FICHAS_BT } from '../domain/estructuras-bt.js';
import { state } from '../state.js';
import { escapeHtml as esc, jsArg } from '../utils.js';

const NEUTRO = 36; const FASES = [60, 86];
export function dibujoEstructura(k) {
  let s = '';
  const linea = (x, y, x2, y2, c = '') => { s += `<path class="l ${c}" d="M${x} ${y}L${x2} ${y2}"/>`; };
  const curva = (x, y, cx, cy, x2, y2, c = '') => { s += `<path class="p ${c}" d="M${x} ${y}Q${cx} ${cy} ${x2} ${y2}"/>`; };
  const neutro = (x, y, x2, y2) => { s += `<path class="n" d="M${x} ${y}L${x2} ${y2}"/>`; };
  const conector = (x, y) => { s += `<rect class="k" x="${x - 6}" y="${y - 4}" width="12" height="8" rx="2"/>`; };
  const aislador = (x, y) => { s += `<circle cx="${x}" cy="${y}" r="5"/>`; };
  const cada = fn => FASES.forEach(fn);
  const entero = () => neutro(8, NEUTRO + 22, 192, NEUTRO - 22); const partido = () => { neutro(8, NEUTRO + 22, 86, NEUTRO + 2); neutro(114, NEUTRO - 2, 192, NEUTRO - 22); };
  const izq = d => cada(y => linea(8, y + d, 85, y)); const der = (d, c) => cada(y => linea(115, y, 192, y + d, c)); const remates = () => cada(y => { aislador(86, y); aislador(114, y); });
  if (k === 'TS' || k === 'TD') { entero(); cada(y => { linea(8, y + 22, 192, y - 22); aislador(100, y); }); }
  if (k === 'TD') cada(y => { linea(104, y + 3, 192, y + 34); curva(132, y - 7, 143, y + 6, 136, y + 14); conector(132, y - 7); });
  if (k === 'CE' || k === 'PS') { partido(); izq(22); der(-22, k === 'PS' ? 'otro' : ''); cada(y => { curva(62, y + 7, 104, y + 30, 138, y - 7); if (k === 'PS') conector(100, y + 15); }); remates(); }
  if (k === 'CS' || k === 'CD') { entero(); izq(22); der(-22, 'sep'); if (k === 'CD') cada(y => { linea(115, y + 4, 192, y + 34, 'sep'); curva(136, y - 6, 148, y + 6, 140, y + 14, 'sep'); }); remates(); }
  if (k === 'CV') { neutro(8, NEUTRO - 6, 100, NEUTRO); neutro(100, NEUTRO, 192, NEUTRO + 34); cada(y => { linea(8, y - 6, 100, y); linea(100, y, 192, y + 34); aislador(100, y); }); }
  if (k === 'CR' || k === 'DS') { neutro(8, NEUTRO + 28, 86, NEUTRO); neutro(114, NEUTRO, 192, NEUTRO + 28); izq(28); der(28, k === 'DS' ? 'otro' : ''); cada(y => { curva(62, y + 9, 100, y + 26, 138, y + 9); if (k === 'DS') conector(100, y + 17); }); remates(); }
  if (k === 'RS') { neutro(114, NEUTRO, 192, NEUTRO + 28); der(28); cada(y => aislador(114, y)); }
  return `<svg class="estr-dib" viewBox="0 0 200 142" aria-hidden="true"><rect class="poste" x="91" y="12" width="18" height="136" rx="3"/>${s}</svg>`;
}

// Números de una estructura: agrega ese código o, si ya está puesto, lo quita
const numeros = (k, puestas, acc, completo) => `<div class="estr-num">${codigosBT(k).map(c => { const i = puestas.indexOf(c); return `<button type="button" class="${i >= 0 ? 'on' : ''}" aria-pressed="${i >= 0}" aria-label="${c}" onclick="${i >= 0 ? `${acc.quitar}(${i})` : `${acc.agregar}(${jsArg(c)})`}">${completo ? c : c.slice(k.length)}</button>`; }).join('')}</div>`;
export const familiasBT = () => Object.keys(FICHAS_BT);
export function filasBT(puestas, acc, visible) {
  return familiasBT().map(k => { const cods = codigosBT(k); const f = FICHAS_BT[k]; return `<div class="estr-fila ${cods.some(c => puestas.includes(c)) ? 'puesta' : ''}" id="${acc.id}-fila-${k}" data-g="sec" data-q="${esc([...cods, f.nombre, 'secundario secundaria'].join(' ').toLowerCase())}" ${visible ? '' : 'hidden'}><button type="button" class="estr-ver" aria-label="Ver ${k}, ${esc(f.nombre.toLowerCase())}" onclick="verFichaEstr(${jsArg(acc.id)}, ${jsArg(acc.clave)}, ${jsArg(k)})">${dibujoEstructura(k)}<span><b>${k}</b><small>${esc(f.nombre)}</small></span></button>${numeros(k, puestas, acc)}</div>`; }).join('');
}
// La ficha abierta en este poste, o null
export const fichaAbierta = acc => (state.estrFicha?.clave === acc.clave && state.estrFicha.id === acc.id && FICHAS_BT[state.estrFicha.k] ? state.estrFicha.k : null);
export function fichaBT(k, puestas, acc) {
  const f = FICHAS_BT[k]; const corte = alSeccionar(k); const dato = (t, d) => (d ? `<dt>${t}</dt><dd>${d}</dd>` : ''); const ver = q => `verFichaEstr(${jsArg(acc.id)}, ${jsArg(acc.clave)}, ${jsArg(q)})`;
  return `<div class="estr-ficha" id="${acc.id}-ficha"><button type="button" class="btn-link estr-volver" onclick="verFichaEstr(${jsArg(acc.id)}, ${jsArg(acc.clave)}, null)"><i class="ic ic-chevron-left"></i>Volver a la lista</button>
    ${dibujoEstructura(k)}<div class="estr-nom"><b>${k}</b><span>${esc(f.nombre)}</span></div>${numeros(k, puestas, acc, true)}
    <dl>${dato('Cómo se reconoce', esc(f.reconoce))}${dato('Cuándo va', f.cuando && esc(f.cuando))}${dato('Si seccionas aquí', corte && `Pasa a <b>${corte.k}</b>, ${esc(corte.nombre.toLowerCase())}.`)}</dl>
    <h5>Se confunde con</h5><div class="estr-otras">${f.confunde.map(([q, t]) => `<button type="button" onclick="${ver(q)}">${dibujoEstructura(q)}<small><b>${q}</b> ${esc(FICHAS_BT[q].nombre)}: ${esc(t)}</small></button>`).join('')}</div></div>`;
}
