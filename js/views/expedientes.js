// Pestaña Reclamos: expedientes creados a mano desde el correo de DELSUR.
// La lista y sus ventanas; la pantalla de cada reclamo está en expediente.js.
import { conPlazoVencido, limiteSubida, plazoPendiente, indicadoresReclamos, ftReclamos, inspeccionReclamo, ordenReclamos, retiroAtrasado, textoBusquedaExpediente, resultadosMediciones, CAMPOS_RECLAMO, DIAS_RETIRO_RECLAMO, codigoDS, listaExpedientes, reclamosParaDespacho } from '../domain/expedientes.js';
import { cuando, recorridoExpediente } from '../domain/recorrido.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { resumenCaso } from '../domain/linea-caso.js';
import { renderExpediente } from './expediente.js';
import { equiposLibres } from './fechas.js';
import { diasEntre, hoyLocal, sumarDias, tipoDeTrabajo, urgencia } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaHero } from './componentes.js';
import { areaVista, textoPlazo } from './trabajo.js';

const esc = s => escapeHtml(s ?? '');
const ETIQUETA = { codigo: 'Código', wo: 'Orden de trabajo (WO)', ct: 'CT', motivo: 'Motivo', zona: 'Zona', nc: 'ID de usuario (NC)', nombre: 'Nombre del usuario', direccion: 'Dirección', corte: 'Centro MT/BT o corte', medidor: 'Medidor' };
const delArea = e => !areaVista() || !e.area || e.area === areaVista();

// Resultado de cada medición, en una pastilla (FT o DT con su FebNoPer)
function resultados(r) {
  const res = resultadosMediciones(r.mediciones);
  return res.map(x => {
    const pre = res.length > 1 ? `M${x.n} ` : '';
    if (x.estado === 'pend') return res.length > 1 ? `<span class="exp-res pend" data-n="${x.n}">${pre}Sin analizar</span>` : ''; // con una sola ya lo dice "Sigue"
    if (x.estado === 'error') return `<span class="exp-res pend" data-n="${x.n}">${pre}Error de nivel de tensión</span>`;
    const v = x.feb === null ? '' : ` ${(x.feb * 100).toFixed(2)} %`;
    return `<span class="exp-res ${x.estado}" data-n="${x.n}" title="FebNoPer${v || ' —'} (límite 5 %)">${pre}${x.estado.toUpperCase()}${v}</span>`;
  }).join('');
}

export function renderReclamos() {
  const hoy = hoyLocal();
  const todos = listaExpedientes(state.reclamos, state.records, hoy).filter(delArea);
  const sel = state.expedienteId && todos.find(e => e.id === state.expedienteId);
  if (sel) return renderExpediente(sel, hoy);

  const ind = indicadoresReclamos(todos, hoy);
  const f = state.recFiltro || 'abiertos';
  const q = (state.recBuscar || '').trim();
  const despacho = reclamosParaDespacho(todos).length;
  const kpi = (k, n, t, alerta) => `<button class="hero-kpi ${alerta ? 'alerta' : ''} ${f === k && !q ? 'elegido' : ''}" onclick="setRecFiltro(${jsArg(k)})"><b>${n}</b><span>${t}</span></button>`;
  let html = '<div class="content rec">';
  html += `<div class="hero ctl-cab"><div class="ctl-cab-top"><h1 class="hero-titulo">Reclamos</h1>${areaHero()}
    ${despacho ? `<details class="ctl-reportes"><summary title="Más opciones" aria-label="Más opciones">⋯</summary><div class="ctl-reportes-menu"><button class="hero-btn" onclick="abrirDespachoReclamos()"><i class="ic ic-despachos"></i> Despachar a Campos y Servicios</button></div></details>` : ''}</div>
    <div class="hero-kpis">${kpi('vencido', ind.vencido, 'Plazo vencido', ind.vencido)}${kpi('pronto', ind.pronto, 'Vence en 3 días')}${kpi('retiro', ind.retiro, 'Retiro atrasado', ind.retiro)}${kpi('abiertos', ind.abiertos, 'Abiertos')}</div></div>`;
  if (!todos.length) {
    return html + '<div class="empty"><i class="empty-icon ic ic-reclamos"></i><div class="empty-text">Todavía no hay reclamos. Cuando llegue el correo de DELSUR, toca "Nuevo reclamo" y pega el asunto y la tabla.</div><button class="b b-p" onclick="abrirNuevoReclamo()"><i class="ic ic-plus"></i> Nuevo reclamo</button></div></div>';
  }
  const chip = (k, t) => `<button class="${f === k ? 'active' : ''}" onclick="setRecFiltro(${jsArg(k)})">${t}</button>`;
  html += `<div class="ctl-barra"><div class="rec-buscador"><div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="rec-buscar" type="text" autocomplete="off" placeholder="Buscar código, nombre, NC, medidor, DS…" value="${esc(state.recBuscar || '')}" oninput="setRecBuscar(this.value)" aria-label="Buscar reclamo">${q ? '<button class="ctl-limpiar" onclick="setRecBuscar(\'\')" title="Limpiar">✕</button>' : ''}</div><button class="b b-p" onclick="abrirNuevoReclamo()" aria-label="Nuevo reclamo"><i class="ic ic-plus"></i> Nuevo</button></div>`;
  const pasa = e => {
    const cerrado = e.resumen.estado === 'cerrado'; const lim = plazoPendiente(e)?.fecha;
    if (f === 'cerrados') return cerrado;
    if (cerrado) return false;
    if (f === 'vencido') return conPlazoVencido(e, hoy);
    if (f === 'pronto') return !!lim && lim >= hoy && diasEntre(hoy, lim) <= 3;
    if (f === 'retiro') return retiroAtrasado(e, hoy);
    if (f === 'ft') return e.resumen.estado === 'ft';
    return true;
  };
  const lista = q ? ordenReclamos(todos.filter(e => coincideTexto(textoBusquedaExpediente(e), q))).sort((x, y) => (x.resumen.estado === 'cerrado') - (y.resumen.estado === 'cerrado')) : ordenReclamos(todos.filter(pasa));
  html += q ? `<div class="ctl-resultados">${lista.length} reclamo${lista.length === 1 ? '' : 's'} con "${esc(q)}" (abiertos y cerrados)</div>`
    : `<div class="memo-chips ctl-filtros">${chip('abiertos', `Abiertos <b>${ind.abiertos}</b>`)}${chip('ft', `Fuera de tolerancia <b>${ind.ft}</b>`)}${chip('cerrados', `Cerrados <b>${ind.cerrados}</b>`)}</div>`;
  html += '</div>';
  if (!lista.length) return html + `<div class="empty"><i class="empty-icon ic ic-reclamos"></i><div class="empty-text">${q ? 'Ningún reclamo coincide con la búsqueda.' : 'No hay reclamos en este filtro.'}</div></div></div>`;
  html += `<div class="rec-lista">${lista.map(e => tarjetaReclamo(e, hoy)).join('')}</div>`;
  return html + '</div>';
}

// Búsqueda: todas las palabras, sin tildes ni mayúsculas
const coincideTexto = (texto, q) => q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean).every(p => texto.includes(p));

// Tarjeta de cada reclamo (elegida por el equipo, "lo que sigue, en grande"): qué hay que hacer y cuánto falta (lo mismo
// que "Sigue ahora" del expediente), los pasos como barra, lo último que se hizo y el resultado de cada medición.
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const TONO = { vencido: 'rj', hoy: 'rj', proximo: 'am', ok: 'az' };
// Cuánto falta para el plazo de lo que sigue. Si el plazo que corre es de otro paso, va en una línea aparte con su nombre
function plazoSigue(e, s, hoy) {
  const r = e.resumen; const inf = plazoPendiente(e); const a = s?.m;
  const act = r.actual; if (act?.etapa === 'en_campo' && act.retiroSugerido) return { fecha: act.retiroSugerido, verbo: ['toca', 'tocaba'], propio: s?.k === 'retirado', de: 'El retiro' };
  if (s?.k === 'instalado' && a?.etapa === 'programada') return { fecha: a.inst.fechaInstalacion, verbo: ['toca', 'tocaba'], propio: true };
  if (s?.k === 'trabajo' && s.trabajo.para) return { fecha: s.trabajo.para, verbo: ['vence', 'venció'], propio: true };
  if (r.estado === 'ft' && s?.ft) return r.ft.limite ? { fecha: r.ft.limite, dia: r.ft.dias } : null;
  if (inf) return { fecha: inf.fecha, verbo: ['vence', 'venció'], propio: s?.k === inf.k, de: inf.k === 'inspeccion' ? 'La inspección' : 'El informe' };
  return null;
}

function pasosTarjeta(e, s, hoy) {
  const r = e.resumen;
  if (s?.ft) { // el caso FT, con las etapas de su seguimiento
    const x = ftReclamos({ [e.id]: e }, state.records, hoy)[0];
    if (x) { const { etapas } = resumenCaso(x, hoy); const n = Math.max(0, etapas.findIndex(p => p.actual)); return { pasos: etapas.map(p => ({ t: p.titulo, ok: p.ok, act: p.actual })), pie: etapas[n]?.titulo || '', n, etapa: true }; }
  }
  const ok = k => !!r.pasos.find(p => p.k === k)?.ok; const a = r.actual; const i = a?.inst; const primera = a === r.mediciones[0]; const f10 = f => String(f || '').slice(0, 10);
  const pasos = [
    { t: 'Recibido', ok: true, fecha: f10(e.recibido) },
    { t: 'Instalado', ok: ok('instalado'), fecha: f10(i?.fechaInstalacion || a?.externa?.inicio) },
    { t: 'Retirado', ok: ok('retirado'), fecha: f10(i?.fechaRetiroReal || i?.fechaRetiro) },
    { t: 'Analizado', ok: ok('analizado'), fecha: f10(i?.analisisReclamo?.fecha) },
    ...(primera && !a?.externa ? [{ t: 'Inspección', ok: !!inspeccionReclamo(e), fecha: f10(inspeccionReclamo(e)?.fecha) }] : []),
    { t: 'Informe', ok: ok('informe'), fecha: f10(a?.informe?.fecha) }];
  const ultimo = pasos.reduce((u, p, k) => (p.ok ? k : u), 0); const toca = pasos.findIndex(p => !p.ok);
  if (toca >= 0) pasos[toca].act = r.estado !== 'cerrado';
  const u = pasos[ultimo]; return { pasos, n: toca < 0 ? pasos.length - 1 : toca, pie: `${u.t}${u.fecha ? ` el ${dm(u.fecha)}` : u.t === 'Recibido' ? ', sin fecha' : ''}`, completo: toca < 0 };
}

function tarjetaReclamo(e, hoy) {
  const r = e.resumen; const cerrado = r.estado === 'cerrado'; const s = cerrado ? null : recorridoExpediente(e, state.records, hoy, state.minimosReclamo).sigue;
  const p = cerrado ? null : plazoSigue(e, s, hoy); const u = p ? urgencia(p.fecha, hoy) : 'ok'; const vencido = p && p.fecha < hoy;
  const tono = TONO[u]; const cuanto = p && (p.dia !== undefined ? `Día ${p.dia} de ${DIAS_SOLUCION_FT}` : cuando(p.fecha, hoy));
  const { pasos, n, pie, etapa, completo } = pasosTarjeta(e, s, hoy);
  const lim = limiteSubida(e); const sub = lim && lim < hoy ? lim : null; const t = r.trabajos; const esSubir = !!sub && /al sistema/.test(s?.titulo || ''); // si eso es lo que sigue, no se repite abajo
  const caja = cerrado ? '' : `<div class="rec-sigue ${esSubir ? 'rj' : tono}"><div><small>${s?.decidir ? 'Para decidir' : 'Sigue'}</small><b>${esc(s?.titulo || r.siguiente?.label || 'Revisar el reclamo')}</b>${p && !p.propio && p.de ? `<small>${p.de} ${p.verbo[vencido ? 1 : 0]} ${cuanto}</small>` : ''}${esSubir ? `<small>${textoPlazo(sub, hoy).replace(/^v/, 'V')}</small>` : ''}</div>
      ${p && (p.propio || p.dia !== undefined) ? `<strong>${p.verbo ? `<small>${p.verbo[vencido ? 1 : 0]}</small>` : ''}${cuanto}</strong>` : ''}</div>`;
  return `<div class="exp-card rec-card ${r.estado}" role="button" tabindex="0" onclick="abrirExpediente(${jsArg(e.id)})">
    <div class="rec-l1"><b class="mono">${esc(r.actual?.codigo || e.codigo)}</b><span class="rec-area-chip">${esc((e.area || '').replace('CPT ', ''))}</span><span class="rec-res">${cerrado ? '<span class="rec-bd ok"><i class="ic ic-check"></i> Cerrado</span>' : ''}${resultados(r)}</span></div>
    <div class="rec-nom" title="${esc(e.nombre)}">${esc(e.nombre) || 'Sin nombre'}</div>
    ${caja}
    <div class="rec-seg" role="img" aria-label="${esc(pasos.map(x => `${x.t}${x.fecha ? ` ${dm(x.fecha)}` : ''}${x.ok ? ', hecho' : ''}`).join('. '))}">${pasos.map(x => `<i class="${x.ok ? 'ok' : x.act ? tono : ''}" title="${esc([x.t, dm(x.fecha)].filter(Boolean).join(' '))}"></i>`).join('')}</div>
    <div class="rec-pie"><span>${esc(pie)}</span><span>${t ? `Trabajos ${t.hechos} de ${t.lista.length}` : completo ? '' : `${etapa ? 'Etapa' : 'Paso'} ${n + 1} de ${pasos.length}`}</span></div>
    ${sub && !esSubir ? `<div class="rec-aviso rojo"><i class="ic ic-alerta"></i> Falta subirla al sistema, ${textoPlazo(sub, hoy)}</div>` : ''}
    ${r.avisos.length ? `<div class="rec-aviso"><i class="ic ic-alerta"></i> ${esc(r.avisos.join(', '))}: le compete al usuario</div>` : ''}
  </div>`;
}

// Medición hecha fuera de la app: punto, serie, TXT y fechas (del TXT); no usa equipo del inventario
export function renderMedicionFuera() {
  const f = state.medicionFuera;
  const e = state.reclamos?.[f.id] || {};
  const pc = String(e.codigo || '').match(/^RE\d(.*)$/);
  const opcion = (v, t, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(t)}</option>`;
  let html = '<div class="modal-overlay"><div class="modal hoja med-fuera">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Medición hecha fuera de la app</div><div class="page-sub">${esc(e.codigo || '')} · para mediciones que no se registraron en la app o con un equipo que en la app figura en otro lado. No mueve el inventario.</div></div><button class="modal-cerrar" onclick="cerrarMedicionFuera()" title="Cerrar">✕</button></div>`;
  html += `<div class="form-analisis">
    <div class="field"><label>Medición</label><select id="mf-n" onchange="setMedicionFuera('n', this.value)">${[1, 2, 3, 4, 5, 6].map(n => opcion(n, `${pc ? `RE${n}${pc[1]}` : n} · ${n === 1 ? 'inicial' : `remedición ${n - 1}`}`, f.n)).join('')}</select></div>
    <div class="field"><label>Punto</label><select id="mf-punto" onchange="setMedicionFuera('punto', this.value)">${opcion('usuario', 'Usuario (punto principal)', f.punto)}${opcion('ds', 'DS (transformador)', f.punto)}${opcion('otro', 'Otro punto', f.punto)}</select></div>
    ${f.punto === 'otro' ? `<div class="field"><label>Nombre del punto</label><input id="mf-nombre" value="${esc(f.nombre)}" placeholder="Medidor, tablero, P5…" oninput="setMedicionFuera('nombre', this.value)"></div>` : ''}
    <div class="field"><label>Serie del equipo</label><input id="mf-serie" value="${esc(f.serie)}" placeholder="Opcional" oninput="setMedicionFuera('serie', this.value)"></div></div>`;
  html += `<div class="field"><label>TXT de la medición (tensión y, si hay, armónicos)</label><label class="btn-accion"><i class="ic ic-subir"></i> ${f.archivos.length ? 'Cambiar TXT' : 'Subir TXT'}<input id="mf-archivos" type="file" accept=".txt,text/plain" multiple hidden onchange="archivosMedicionFuera(this.files); this.value=''"></label>
    ${f.archivos.length ? `<div class="page-sub">${f.archivos.map(a => esc(a.nombre)).join(' · ')}</div>` : ''}</div>`;
  html += `<label class="check-primario"><input type="checkbox" id="mf-retirado" ${f.retirado ? 'checked' : ''} onchange="setMedicionFuera('retirado', this.checked)"> El equipo ya se retiró</label>
    <div class="form-analisis"><div class="field"><label>Instalación</label><input type="date" id="mf-inicio" value="${esc(f.inicio)}" onchange="setMedicionFuera('inicio', this.value)"></div>
    ${f.retirado ? `<div class="field"><label>Retiro</label><input type="date" id="mf-fin" value="${esc(f.fin)}" onchange="setMedicionFuera('fin', this.value)"></div>`
      : `<div class="field"><label>Retiro programado</label><input type="date" id="mf-retiro" value="${esc(f.retiro)}" onchange="setMedicionFuera('retiro', this.value)"></div>`}</div>
    <div class="page-sub">Las fechas se llenan con el primer y el último registro del TXT; se pueden cambiar.</div>`;
  html += '<button class="btn btn-primary" onclick="guardarMedicionFuera()"><i class="ic ic-grafica"></i> Agregar y analizar</button>';
  return html + '</div></div>';
}

// Agregar un punto: registrar una instalación nueva o vincular una que ya existe
export function renderPuntoReclamo() {
  const p = state.puntoReclamo;
  const e = state.reclamos?.[p.id] || {};
  const desde = e.recibido || '';
  const candidatas = state.records
    .filter(r => !r.reclamo?.id && !['campana', 'reclamo'].includes(tipoDeTrabajo(r.caso)) && (!r.retirado || (r.fechaInstalacion || '') >= desde))
    .sort((a, b) => (b.fechaInstalacion || '').localeCompare(a.fechaInstalacion || '')).slice(0, 20);
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  const inst = p.instId ? state.records.find(r => r.id === p.instId) : null;
  html += `<div class="modal-head"><div><div class="modal-titulo">${inst ? 'Nombre del punto de medición' : 'Agregar punto de medición'}</div><div class="page-sub">${esc(e.codigo)} · medición ${p.n}${inst ? ` · ${esc(inst.serie || '')} instalado el ${fmtDate(inst.fechaInstalacion)}` : ''}</div></div><button class="modal-cerrar" onclick="cerrarPuntoReclamo()" title="Cerrar">✕</button></div>`;
  html += `<div class="field"><label>Nombre del punto</label><input id="punto-nombre" list="punto-nombres" value="${esc(p.nombre)}" oninput="setNombrePunto(this.value)" placeholder="Medidor, trafo, tablero principal…">
    <datalist id="punto-nombres">${['Medidor', 'Trafo', 'Tablero principal', 'Tablero secundario'].map(x => `<option value="${x}">`).join('')}</datalist></div>`;
  // Instalación con el mismo código que la principal: solo falta su nombre
  if (inst) return html + `<button class="btn btn-primary" onclick="vincularPuntoReclamo(${jsArg(inst.id)})">Guardar nombre</button></div></div>`;
  html += `<button class="btn btn-primary" onclick="registrarPuntoReclamo()"><i class="ic ic-plus"></i> Registrar instalación nueva</button>`;
  html += '<div class="section-title" style="margin-top:14px">O vincular una instalación que ya está registrada</div>';
  html += candidatas.length ? '<div class="filas">' + candidatas.map(r => `<div class="fila"><div class="fila-main"><div class="fila-titulo">${esc(r.caso)}</div><div class="fila-sub">${esc(r.serie || '')} · ${fmtDate(r.fechaInstalacion)} · ${esc(r.lugar || '')}</div></div>
      <button class="btn-accion" onclick="vincularPuntoReclamo(${jsArg(r.id)})">Vincular</button></div>`).join('') + '</div>'
    : '<div class="page-sub">No hay instalaciones sin código desde que se recibió el reclamo.</div>';
  return html + '</div></div>';
}

// Nuevo reclamo: pegar el correo y revisar los campos
export function renderNuevoReclamo() {
  const n = state.nuevoReclamo;
  const campo = (label, control, clase = '') => `<label class="cft-campo ${clase}"><span>${label}</span>${control}</label>`;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha cft nr">';
  html += '<div class="modal-head"><div class="modal-titulo">Nuevo reclamo</div><button class="modal-cerrar" onclick="cerrarNuevoReclamo()" title="Cerrar">✕</button></div>';
  html += `${campo('Pega aquí el asunto y la tabla del correo de DELSUR', `<textarea id="nr-correo" rows="4" placeholder="RE182026201 _ RV: WO-… , CT… , Se requiere el estudio de voltaje , …&#10;ID Usuario:  …&#10;Nombre del Usuario:  …" onchange="leerCorreoNuevoReclamo(this.value)">${esc(n.texto)}</textarea>`)}
    <p class="cft-nota">Los datos se llenan solos al salir del cuadro. Revísalos antes de guardar.</p>`;
  html += `<div class="cft-par">${campo('Fecha en que se recibió', `<input type="date" id="nr-recibido" value="${esc(n.recibido)}" oninput="setCampoNuevoReclamo('recibido', this.value)">`)}
    ${campo('Área', `<select id="nr-area" onchange="setCampoNuevoReclamo('area', this.value)">${['CPT MT', 'CPT BT'].map(a => `<option ${n.area === a ? 'selected' : ''}>${a}</option>`).join('')}</select>`)}
    ${CAMPOS_RECLAMO.map(k => campo(ETIQUETA[k], `<input id="nr-${k}" value="${esc(n.datos[k])}" oninput="setCampoNuevoReclamo(${jsArg(k)}, this.value)">`, ['nombre', 'direccion'].includes(k) ? 'ancho' : '')).join('')}</div>`;
  html += '<button class="inst-prim" onclick="guardarNuevoReclamo()">Crear expediente</button><button class="inst-prim sec" onclick="cerrarNuevoReclamo()">Cancelar</button>';
  return html + '</div></div>';
}

// Despacho de reclamos BT a Campos y Servicios: dos equipos por reclamo (usuario y DS) y la fecha prevista
export function renderDespachoReclamos() {
  const d = state.despachoReclamos;
  const hoy = hoyLocal();
  const lista = reclamosParaDespacho(listaExpedientes(state.reclamos, state.records, hoy));
  const libres = equiposLibres();
  // Buscador: se escribe parte de la serie o la viñeta y sugiere los equipos disponibles
  const sugerencias = `<datalist id="desp-equipos">${libres.map(q => `<option value="${esc(q.serie)}">${esc([q.vineta, q.modelo].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>`;
  const buscador = (id, campo, actual) => `<input type="search" list="desp-equipos" autocomplete="off" placeholder="Buscar serie o viñeta…" value="${esc(actual)}" onchange="setDespachoReclamo(${jsArg(id)}, ${jsArg(campo)}, this.value)">`;
  const n = Object.keys(d.sel).filter(id => lista.some(x => x.e.id === id)).length;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Despacho de reclamos BT a Campos y Servicios</div><div class="page-sub">Cada reclamo lleva dos equipos: usuario (código RE, el principal) y DS. Al poner la instalación se propone el retiro al ${DIAS_RETIRO_RECLAMO}.º día.</div></div><button class="modal-cerrar" onclick="cerrarDespachoReclamos()" title="Cerrar">✕</button></div>`;
  if (!lista.length) return html + '<div class="page-sub">No hay reclamos de BT sin instalar.</div></div></div>';
  html += lista.map(({ e, m }) => {
    const s = d.sel[e.id];
    let t = `<div class="desp-rec ${s ? 'sel' : ''}"><label class="desp-rec-head"><input type="checkbox" ${s ? 'checked' : ''} onchange="marcarDespachoReclamo(${jsArg(e.id)})">
      <span><b class="mono">${esc(m.codigo)}</b><small>${esc([e.nombre, e.direccion, e.ct || e.corte].filter(Boolean).join(' · '))}</small></span></label>`;
    if (s) {
      t += `<div class="form-analisis desp-rec-campos">
        <div class="field"><label>¿Cuándo se instala?</label><input type="date" value="${esc(s.fecha)}" onchange="setDespachoReclamo(${jsArg(e.id)}, 'fecha', this.value)"></div>
        <div class="field"><label>¿Cuándo se retira?</label><input type="date" value="${esc(s.retiro)}" min="${esc(s.fecha)}" onchange="setDespachoReclamo(${jsArg(e.id)}, 'retiro', this.value)">${s.fecha && s.retiro === sumarDias(s.fecha, DIAS_RETIRO_RECLAMO) ? `<small class="page-sub">${DIAS_RETIRO_RECLAMO}.º día</small>` : ''}</div>
        <div class="field"><label>Equipo usuario</label>${buscador(e.id, 'usuario', s.usuario)}</div>
        <div class="field"><label>Equipo DS${codigoDS(e) ? ` · <span class="mono">${esc(codigoDS(e))}</span>` : ''}</label>${buscador(e.id, 'ds', s.ds)}</div></div>`;
      if (!codigoDS(e)) t += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El reclamo no tiene el código del DS ("Centro MT/BT o corte" en Datos): el equipo del DS irá con el código RE.</div>';
    }
    return t + '</div>';
  }).join('');
  html += sugerencias + `<button class="btn btn-primary" onclick="enviarReclamosADespachos()" ${n ? '' : 'disabled'}>Revisar despacho${n ? ` (${n} ${n === 1 ? 'reclamo' : 'reclamos'} · ${n * 2} equipos)` : ''}</button>
    <button class="btn btn-secondary" onclick="cerrarDespachoReclamos()">Cancelar</button>`;
  return html + '</div></div>';
}
