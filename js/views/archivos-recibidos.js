// Ventana de los archivos que se soltaron en cualquier pantalla: qué es cada uno, a dónde va y con cuál seguir
import { EN_PANTALLA, listaRecibidos } from '../actions/archivos-recibidos.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const contar = l => new Set(l.flatMap(x => x.archivos)).size;
const icono = nombre => (/\.(xlsx|xlsm|xlsb|xls|csv)$/i.test(nombre) ? 'excel' : /\.(jpe?g|jfif|png|webp|gif|bmp|avif|hei[cf])$/i.test(nombre) ? 'foto' : 'archivo');
const ESTADO = { permiso: ['man', 'Sin permiso'], error: ['man', 'No se abrió'] };
const estadoDe = h => ESTADO[h.estado] || ['dis', ['mci', 'cuadro'].includes(h.k) ? 'Descargado' : h.guarda ? 'Guardado' : 'Revisado'];

// Lo que hay que elegir (de qué caso es la foto, de qué campaña son las coordenadas)
const elegir = it => (p, i) => `<label class="cft-campo">${p.rotulo ? `<span>${esc(p.rotulo)}</span>` : ''}<select id="arc-${esc(it.k)}-${i}" aria-label="${esc(p.titulo || p.rotulo)}" onchange="elegirRecibido(${jsArg(it.id)}, ${jsArg(p.campo)}, this.value)">
  ${p.titulo && !p.valor ? `<option value="">${esc(p.titulo)}</option>` : ''}${p.opciones.map(([v, t]) => `<option value="${esc(v)}" ${v === p.valor ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
function fila(it, lado, clase = '') {
  const si = it.listo ? 'si' : 'no';
  return `<li class="arc-fila ${clase}"><span class="arc-ic">${ic(icono(it.archivos[0].name))}</span><div class="arc-txt"><b>${esc(it.nombre)}</b><span class="arc-que ${si}">${esc(it.que)}</span>${it.lineas.map(t => `<small>${esc(t)}</small>`).join('')}</div>${lado}${it.pide?.length ? `<div class="arc-pide">${it.pide.map(elegir(it)).join('')}</div>` : ''}</li>`;
}
export function renderRecibidos() {
  const r = state.recibidos; const cabeza = (t, sub = '') => `<div class="modal-overlay"><div class="modal hoja cft arc" role="dialog" aria-label="Archivos"><div class="modal-head"><div><div class="modal-titulo">${t}</div>${sub ? `<div class="page-sub">${sub}</div>` : ''}</div><button class="modal-cerrar" onclick="cerrarRecibidos()" title="Cerrar">✕</button></div>`;
  if (r.leyendo) {
    const { hecho, total } = r.leyendo;
    return `${cabeza('Leyendo los archivos')}<div class="arc-leyendo" id="arc-avance" role="status"><span>${total ? `${hecho} de ${total}` : 'Un momento'}</span><div class="proc-barra"><i style="width:${Math.round((hecho * 100) / (total || 1))}%"></i></div></div></div></div>`;
  }
  if (r.abierto) return '';
  const { filas, sigue, falta } = listaRecibidos(); const { hechos } = r;
  const listas = filas.filter(it => it.listo); const van = filas.filter(it => it.va); const total = contar([...hechos, ...filas]); const bien = contar(listas);
  const titulo = hechos.length ? (sigue ? `Sigue: ${sigue.sigue}` : falta ? `Falta ${falta.sigue}` : 'Revisa lo que faltó')
    : bien === total ? cuantos(total, 'archivo reconocido', 'archivos reconocidos') : bien ? `${total} archivos, ${cuantos(bien, 'reconocido', 'reconocidos')}`
      : falta ? cuantos(total, 'archivo', 'archivos') : total === 1 ? 'No se reconoció el archivo' : `No se reconoció ninguno de los ${total}`;
  const sub = hechos.length ? `Revisados ${hechos.filter(h => !ESTADO[h.estado]).length} de ${hechos.length + van.length + filas.filter(it => !it.listo && it.pide?.length).length}` : '';
  // Con uno solo no hace falta poder dejarlo fuera
  const marca = it => (!it.listo || hechos.length + filas.length === 1 ? '' : `<button type="button" class="arc-si ${it.va ? 'on' : ''}" aria-pressed="${it.va}" aria-label="Incluir ${esc(it.nombre)}" title="${it.va ? 'Dejar fuera' : 'Incluir'}" onclick="dejarFueraRecibido(${jsArg(it.id)})">${it.va ? ic('check') : ''}</button>`);
  const hecha = (h, n) => { const [c, t] = estadoDe(h); return fila({ ...h, pide: [] }, `<span class="arc-hecho"><span class="pil ${c}">${t}</span><button type="button" class="eqf-link" onclick="abrirOtraVezRecibido(${n})">Abrir otra vez</button></span>`, 'hecho'); };
  const texto = hechos.length || van.length === 1 || !sigue ? `Seguir con ${(sigue || falta)?.sigue}` : `Seguir con los ${contar(van)} ${contar(van) === total ? 'archivos' : 'reconocidos'}`;
  const guardan = van.some(it => it.guarda);
  return `${cabeza(titulo, sub)}<div class="cft-form"><ul class="arc-lista">${hechos.map(hecha).join('')}${filas.map(it => fila(it, marca(it), it.listo && !it.va ? 'fuera' : '')).join('')}</ul>
    ${sigue || falta ? `<div class="arc-seguir"><button class="inst-prim" ${sigue ? '' : 'disabled'} onclick="seguirRecibidos()">${esc(texto)}</button></div>` : hechos.length ? '<button class="inst-prim" onclick="cerrarRecibidos()">Cerrar</button>' : ''}
    <label class="inst-prim sec arc-mas">Agregar más archivos<input type="file" data-todo multiple hidden onchange="recibirArchivos(this.files); this.value=''"></label>
    ${van.length ? `<p class="arc-nota">${guardan ? 'Cada uno abre su ventana de siempre. Solo se guardan de una vez los que lo dicen.' : 'Nada se guarda sin que lo revises: cada uno abre su ventana de siempre.'}</p>` : ''}</div></div></div>`;
}
// Mientras uno está abierto en su pantalla y quedan más: cómo volver a la lista
export function franjaRecibidos() {
  const r = state.recibidos; if (!r?.abierto || r.leyendo || !EN_PANTALLA.includes(r.abierto.it.k)) return '';
  const { it } = r.abierto; const n = contar(listaRecibidos().filas.filter(x => x.id !== it.id && (x.va || x.pide?.length)));
  return n ? `<div class="franja az arc-franja">${ic('subir')}<span>${n === 1 ? 'Queda 1 archivo por abrir' : `Quedan ${n} archivos por abrir`}</span><button type="button" onclick="verRecibidos()">Ver la lista</button></div>` : '';
}
