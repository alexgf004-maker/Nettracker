// Pestaña Reclamos: expedientes creados a mano desde el correo de DELSUR.
// Lista como tarjetas (igual que campañas) y el expediente con pestañas Datos / Mediciones / Seguimiento.
import { userArea } from '../config.js';
import { indicadoresReclamos, lineaPlazosExpediente, ordenReclamos, retiroAtrasado, textoBusquedaExpediente, resultadosMediciones, CAMPOS_RECLAMO, DIAS_RETIRO_RECLAMO, ETAPAS_MEDICION, codigoDS, instaladaPorContratista, listaExpedientes, PASOS_RECLAMO, procesoExpediente, reclamosParaDespacho } from '../domain/expedientes.js';
import { equiposLibres } from './fechas.js';
import { DIAS_SOLUCION_FT, llevaAviso } from '../domain/ft.js';
import { inspeccionVacia } from '../domain/inspeccion.js';
import { vistaInspeccion } from './inspeccion.js';
import { diasEntre, hoyLocal, sumarDias, tipoDeTrabajo, urgencia } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaHero, heroSeccion, htmlLineaProceso } from './componentes.js';
import { areaVista, tagPlazo, textoPlazo } from './trabajo.js';

const esc = s => escapeHtml(s ?? '');
const ETIQUETA = { codigo: 'Código', wo: 'Orden de trabajo (WO)', ct: 'CT', motivo: 'Motivo', zona: 'Zona', nc: 'ID de usuario (NC)', nombre: 'Nombre del usuario', direccion: 'Dirección', corte: 'Centro MT/BT o corte', medidor: 'Medidor', alimentador: 'Alimentador' };
const CLASE_ETAPA = { sin_instalar: 'gris', externa: 'gris', programada: 'gris', en_campo: 'azul', descarga_pendiente: 'ambar', retirada: 'verde' };
const pct = v => (typeof v === 'number' ? `${(v * 100).toFixed(2)} %` : '—');
const delArea = e => !areaVista() || !e.area || e.area === areaVista();

// Chip del estado del expediente para la tarjeta y el encabezado
function chipEstado(e, hoy) {
  const r = e.resumen;
  if (r.estado === 'ft') return '<span class="hero-chip rojo"><i class="ic ic-sirena"></i> Fuera de tolerancia</span>';
  if (r.estado === 'cerrado') return '<span class="hero-chip verde"><i class="ic ic-check"></i> Cerrado</span>';
  const inf = r.informePendiente[0];
  if (inf) return `<span class="hero-chip ${{ vencido: 'rojo', hoy: 'rojo', proximo: 'ambar', ok: '' }[urgencia(inf.informeLimite, hoy)]}">Informe ${textoPlazo(inf.informeLimite, hoy)}</span>`;
  const a = r.actual;
  if (a?.etapa === 'en_campo' && a.retiroSugerido) return `<span class="hero-chip">Retiro ${fmtDate(a.retiroSugerido)}</span>`;
  return `<span class="hero-chip">${esc(r.siguiente ? 'Sigue: ' + r.siguiente.label.toLowerCase() : '')}</span>`;
}

// Barra del FebNoPer de cada medición contra el límite de 5 % (la marca del medio); escala de 0 a 10 %
function barrasResultado(r) {
  const res = resultadosMediciones(r.mediciones);
  const varias = res.length > 1;
  return res.map(x => {
    const pre = varias ? `M${x.n} ` : '';
    if (x.estado === 'pend') return `<div class="exp-res pend" data-n="${x.n}"><small>${pre}Sin analizar</small></div>`;
    if (x.estado === 'error') return `<div class="exp-res pend" data-n="${x.n}"><small>${pre}Error de nivel de tensión</small></div>`;
    const v = x.feb === null ? null : x.feb * 100;
    const marca = v === null ? '' : `<i style="left:${Math.max(1, Math.min(99, v * 10))}%"></i>`;
    return `<div class="exp-res ${x.estado}" data-n="${x.n}" title="FebNoPer ${v === null ? '—' : v.toFixed(2) + ' %'} (límite 5 %)"><span class="exp-res-barra"><u></u>${marca}</span><b>${pre}${x.estado.toUpperCase()} ${v === null ? '' : v.toFixed(2) + ' %'}</b></div>`;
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
  html += `<div class="hero ctl-cab"><div class="ctl-cab-top"><div><div class="hero-eyebrow">Trabajo</div><h1 class="hero-titulo">Reclamos</h1></div>
    <div class="rec-acc"><button class="hero-btn blanco" onclick="abrirNuevoReclamo()" aria-label="Nuevo reclamo"><i class="ic ic-plus"></i> Nuevo</button>
    ${despacho ? `<details class="ctl-reportes"><summary title="Más opciones" aria-label="Más opciones">⋯</summary><div class="ctl-reportes-menu"><button class="hero-btn" onclick="abrirDespachoReclamos()"><i class="ic ic-despachos"></i> Despachar a Campos y Servicios</button></div></details>` : ''}</div></div>
    <div class="hero-kpis">${kpi('vencido', ind.vencido, 'Informe vencido', ind.vencido)}${kpi('pronto', ind.pronto, 'Vence en 3 días')}${kpi('retiro', ind.retiro, 'Retiro atrasado', ind.retiro)}${kpi('abiertos', ind.abiertos, 'Abiertos')}</div>
    <div class="rec-area">${areaHero()}</div></div>`;
  if (!todos.length) {
    return html + '<div class="empty"><i class="empty-icon ic ic-reclamos"></i><div class="empty-text">Todavía no hay reclamos. Cuando llegue el correo de DELSUR, toca "Nuevo reclamo" y pega el asunto y la tabla.</div></div></div>';
  }
  const chip = (k, t) => `<button class="${f === k ? 'active' : ''}" onclick="setRecFiltro(${jsArg(k)})">${t}</button>`;
  html += `<div class="ctl-barra"><div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="rec-buscar" type="text" autocomplete="off" placeholder="Buscar código, nombre, NC, medidor, DS…" value="${esc(state.recBuscar || '')}" oninput="setRecBuscar(this.value)" aria-label="Buscar reclamo">${q ? '<button class="ctl-limpiar" onclick="setRecBuscar(\'\')" title="Limpiar">✕</button>' : ''}</div>`;
  const pasa = e => {
    const cerrado = e.resumen.estado === 'cerrado'; const lim = e.resumen.informePendiente[0]?.informeLimite;
    if (f === 'cerrados') return cerrado;
    if (cerrado) return false;
    if (f === 'vencido') return !!lim && lim < hoy;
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

// Estado del reclamo en la esquina de la tarjeta
function insigniaReclamo(e, hoy) {
  const r = e.resumen;
  if (r.estado === 'ft') return '<span class="rec-bd ft"><i class="ic ic-sirena"></i> Fuera de tolerancia</span>';
  if (r.estado === 'cerrado') return '<span class="rec-bd ok"><i class="ic ic-check"></i> Cerrado</span>';
  const inf = r.informePendiente[0];
  if (inf) return `<span class="rec-bd ${{ vencido: 'rojo', hoy: 'rojo', proximo: 'ambar', ok: 'azul' }[urgencia(inf.informeLimite, hoy)]}">Informe ${textoPlazo(inf.informeLimite, hoy)}</span>`;
  const a = r.actual;
  if (a?.etapa === 'en_campo' && a.retiroSugerido) return retiroAtrasado(e, hoy) ? `<span class="rec-bd rojo">Retiro ${fmtCorta(a.retiroSugerido)} (atrasado)</span>` : `<span class="rec-bd azul">Retiro ${fmtCorta(a.retiroSugerido)}</span>`;
  return r.siguiente ? `<span class="rec-bd gris">Sigue: ${esc(r.siguiente.label.toLowerCase())}</span>` : '';
}
const fmtCorta = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');

// Tarjeta de cada reclamo (rediseño elegido por el equipo, "línea de pasos" como en Seguimiento FT): código, área y
// estado; los pasos Recibido, Instalado, Retirado, Analizado e Informe unidos por una línea, cada uno con su fecha
// (las estimadas en gris); barra de días desde que se recibió hasta el límite del informe; resultado y avisos.
// Cada paso tiene su propio espacio, así que las fechas nunca se enciman.
function tarjetaReclamo(e, hoy) {
  const r = e.resumen; const l = lineaPlazosExpediente(e, hoy);
  const med = r.mediciones.filter(m => m.inst || m.externa).length;
  const hito = k => l.hitos.find(h => h.k === k) || null;
  const ok = k => !!r.pasos.find(p => p.k === k)?.ok;
  const lim = hito('lim');
  const pasos = [
    ['rec', 'Recibido', ok('recibido'), hito('rec')],
    ['inst', 'Instalado', ok('instalado'), hito('inst')],
    ['ret', 'Retirado', ok('retirado'), hito('ret')],
    ['ana', 'Analizado', ok('analizado'), null],
    ['inf', 'Informe', ok('informe'), lim],
  ];
  const actual = r.estado === 'cerrado' ? -1 : pasos.findIndex(p => !p[2]);
  const fecha = (k, h, hecho) => (!h ? '—' : `${k === 'inf' && !hecho ? 'límite ' : ''}${fmtCorta(h.fecha)}`);
  const linea = `<div class="rec-pasos">${pasos.map(([k, t, hecho, h], i) => `<div class="rec-p ${k} ${hecho ? 'ok' : i === actual ? 'act' : ''}"><span class="rec-c">${hecho ? '<i class="ic ic-check"></i>' : ''}</span><span class="rec-pt">${t}</span><small class="${h?.tentativo ? 'tent' : ''}" title="${h?.tentativo ? 'Estimado' : ''}">${fecha(k, h, hecho)}</small></div>`).join('')}</div>`;
  // Barra: días desde que se recibió hasta el límite del informe, con el color de su urgencia
  let barra = '';
  if (e.recibido && lim && !ok('informe') && r.estado !== 'cerrado') {
    const total = Math.max(1, diasEntre(e.recibido, lim.fecha)); const van = Math.max(0, diasEntre(e.recibido, hoy));
    const u = urgencia(lim.fecha, hoy);
    barra = `<div class="rec-plazo"><span>${van > total ? `${van - total} ${van - total === 1 ? 'día' : 'días'} de atraso` : `Día ${van} de ${total}`}</span><div class="rec-barra"><i class="${{ vencido: 'rj', hoy: 'rj', proximo: 'am', ok: 'az' }[u] || 'az'}" style="width:${Math.min(100, Math.round(van * 100 / total))}%"></i></div></div>`;
  }
  return `<div class="exp-card rec-card ${r.estado}" onclick="abrirExpediente(${jsArg(e.id)})">
    <div class="rec-l1"><b class="mono">${esc(r.actual?.codigo || e.codigo)}</b><span class="rec-area-chip">${esc((e.area || '').replace('CPT ', ''))}</span>${insigniaReclamo(e, hoy)}</div>
    <div class="rec-nom">${esc(e.nombre) || 'Sin nombre'}</div>
    ${linea}
    ${barra}
    <div class="rec-res">${barrasResultado(r)}</div>
    <div class="rec-pie"><span>${med} de ${r.mediciones.length} ${r.mediciones.length === 1 ? 'medición' : 'mediciones'}${e.recibido ? '' : ' · sin fecha de recibido'}</span>${r.avisos.length ? `<div class="rec-aviso"><i class="ic ic-alerta"></i> ${esc(r.avisos.join(', '))}: le compete al usuario</div>` : ''}</div>
  </div>`;
}

function renderExpediente(e, hoy) {
  const r = e.resumen;
  let html = '<div class="content">';
  html += `<div class="hero ${r.estado === 'ft' ? 'hero-rojo' : ''}"><div class="hero-top"><div><div class="hero-eyebrow">Reclamo · ${esc(e.area || '')}</div><h1 class="hero-titulo mono">${esc(r.actual?.codigo || e.codigo)}</h1>
      <div class="hero-sub">${esc(e.nombre || '')}${e.motivo ? ' · ' + esc(e.motivo) : ''}</div></div>
      <div class="hero-acciones">${chipEstado(e, hoy)}${e.area !== 'CPT BT' && r.mediciones.some(m => [m.inst, ...m.puntos.map(x => x.inst)].some(i => i?.analisisReclamo?.archivos)) ? `<button class="hero-btn btn-informe" onclick="exportarInformeExpediente(${esc(JSON.stringify(e.id))})"><i class="ic ic-archivo"></i> Informe Word</button>` : ''}${e.area === 'CPT BT' && r.mediciones.some(m => [m.inst, ...m.puntos.map(x => x.inst)].some(i => i?.analisisReclamo?.archivos)) ? `<button class="hero-btn btn-informe" onclick='abrirEstudio("reclamo", "reclamo", ${JSON.stringify(e.id)}, ${esc(JSON.stringify({ codigo: r.actual?.codigo || e.codigo, trafoCaso: e.ct || e.corte || '', ir: 'informe' }))})'><i class="ic ic-archivo"></i> Informe no procedente</button>` : ''}${e.area === 'CPT BT' ? `<button class="hero-btn btn-estudio" onclick='abrirEstudio("reclamo", "reclamo", ${JSON.stringify(e.id)}, ${esc(JSON.stringify({ codigo: r.actual?.codigo || e.codigo, trafoCaso: e.ct || e.corte || '' }))})'><i class="ic ic-grafica"></i> Estudio: comparar puntos y proponer solución${(n => (n ? ` (${n} ${n === 1 ? 'punto' : 'puntos'})` : ''))(Object.keys(e.estudio?.puntos || {}).length)}</button>` : ''}</div></div>
    <div class="exp-pasos">${r.pasos.map(p => `<span class="${p.ok ? 'ok' : ''}"><i class="ic ic-${p.ok ? 'check' : 'reloj'}"></i>${p.label}</span>`).join('')}</div></div>`;
  html += htmlLineaProceso(procesoExpediente(e));
  const secciones = [
    ['datos', 'Datos', 'usuarios', [e.wo, e.ct].filter(Boolean).join(' · ') || 'Del correo de DELSUR'],
    ['inspeccion', 'Inspección', 'archivo-editar', inspeccionVacia(e.inspeccion) ? 'Sin llenar' : e.inspeccion.fecha ? 'Visita ' + fmtDate(e.inspeccion.fecha) : 'En curso'],
    ['mediciones', 'Mediciones', 'instalaciones', `${r.mediciones.filter(m => m.inst).length} de ${r.mediciones.length} instaladas`],
    ['seguimiento', 'Seguimiento', r.ft ? 'ft' : 'check', r.ft ? (r.ft.cerrado ? 'FT cerrado' : 'Fuera de tolerancia') : r.avisos.length ? 'Avisos al usuario' : 'Sin FT'],
  ];
  const vista = secciones.some(([k]) => k === state.expedienteVista) ? state.expedienteVista : 'mediciones';
  html += '<div class="pasos-tabs" role="tablist">' + secciones.map(([k, label, icono, estado]) => {
    const alerta = k === 'seguimiento' && r.estado === 'ft';
    return `<button role="tab" class="paso-tab ${vista === k ? 'active' : ''} ${alerta ? 'alerta' : ''}" onclick="setExpedienteVista(${jsArg(k)})">
      <span class="paso-tab-ic"><i class="ic ic-${icono}"></i></span><span class="paso-tab-tx"><b>${label}</b><small>${esc(estado)}</small></span></button>`;
  }).join('') + '</div>';
  if (vista === 'datos') html += vistaDatos(e);
  if (vista === 'inspeccion') html += vistaInspeccion(e);
  if (vista === 'mediciones') html += vistaMediciones(e, hoy);
  if (vista === 'seguimiento') html += vistaSeguimiento(e, hoy);
  return html + '</div>';
}

function vistaDatos(e) {
  const campo = k => `<div class="field"><label>${ETIQUETA[k]}</label><input id="exp-${k}" value="${esc(e[k] ?? '')}" ${k === 'codigo' ? 'disabled' : ''} onchange="guardarDatoExpediente(${jsArg(e.id)}, ${jsArg(k)}, this.value)"></div>`;
  let html = `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Datos del reclamo</div>${e.creado ? `<span class="page-sub">Creado el ${fmtDate(e.creado.fecha)} por ${esc(e.creado.por)}</span>` : ''}</div>
    <div class="form-analisis">${[...CAMPOS_RECLAMO, 'alimentador'].map(campo).join('')}
      <div class="field"><label>Fecha en que se recibió</label><input type="date" id="exp-recibido" value="${esc(e.recibido || '')}" onchange="guardarDatoExpediente(${jsArg(e.id)}, 'recibido', this.value)"></div>
      <div class="field"><label>Área</label><select onchange="guardarDatoExpediente(${jsArg(e.id)}, 'area', this.value)">${['CPT MT', 'CPT BT'].map(a => `<option ${e.area === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div></div></div>`;
  const ubicado = e.lat != null && e.lng != null && e.lat !== '' && e.lng !== '';
  html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Ubicación del usuario</div>${ubicado ? '<span class="tg verde"><i class="ic ic-check"></i> Ubicado</span>' : '<span class="tg ambar">Sin coordenadas</span>'}</div>
    <div class="form-analisis">
      <div class="field"><label>Latitud</label><input id="exp-lat" inputmode="decimal" value="${esc(e.lat ?? '')}" onchange="guardarDatoExpediente(${jsArg(e.id)}, 'lat', this.value)"></div>
      <div class="field"><label>Longitud</label><input id="exp-lng" inputmode="decimal" value="${esc(e.lng ?? '')}" onchange="guardarDatoExpediente(${jsArg(e.id)}, 'lng', this.value)"></div></div>
    <div class="barra-acciones"><button class="b b-g" onclick="completarCoordenadasReclamo(${jsArg(e.id)})"><i class="ic ic-map-pin"></i> Buscar en la base por NC</button>
      ${ubicado ? `<a class="b b-g" href="https://www.google.com/maps?q=${e.lat},${e.lng}" target="_blank" rel="noopener"><i class="ic ic-mapa"></i> Ver en Google Maps</a>` : ''}
      <span class="sep"></span><button class="b b-l" onclick="eliminarExpediente(${jsArg(e.id)})">Eliminar expediente</button></div></div>`;
  return html;
}

function vistaMediciones(e, hoy) {
  const r = e.resumen;
  let html = '';
  r.mediciones.forEach(m => {
    const i = m.inst; const res = m.resultado;
    html += `<div class="bloque exp-medicion"><div class="bloque-head"><div class="bloque-titulo">${m.n === 1 ? 'Medición inicial' : `Remedición ${m.n - 1}`} · <span class="mono">${esc(m.codigo)}</span></div>
      <span class="tg ${CLASE_ETAPA[m.etapa]}">${ETAPAS_MEDICION[m.etapa]}</span></div>`;
    if (m.externa) {
      html += `<div class="page-sub" style="margin-bottom:10px">Se midió antes de que el reclamo estuviera en la app: se registró como caso FT externo con su fecha de instalación y su FebNoPer.</div>
        <div class="exp-fechas"><div><small>Instalación</small><b>${fmtDate(m.externa.inicio)}</b><span>Medición inicial</span></div></div>
        <div class="tags" style="margin:10px 0 2px"><span class="tg rojo">FebNoPer ${pct(m.resultado.tension.febNoPer)} · fuera de tolerancia</span></div></div>`;
      return;
    }
    if (!i) {
      html += `<div class="page-sub" style="margin-bottom:10px">Todavía no hay una instalación con el código ${esc(m.codigo)} (punto principal). Al registrarla con ese código se liga sola a este expediente.</div>
        <div class="barra-acciones"><button class="b b-p" onclick="registrarInstalacionReclamo(${jsArg(e.id)}, ${jsArg(m.codigo)})"><i class="ic ic-plus"></i> Registrar instalación</button>
        <button class="b b-g" onclick="abrirMedicionFuera(${jsArg(e.id)}, ${m.n}, 'usuario')"><i class="ic ic-subir"></i> Agregar medición hecha fuera de la app</button></div>${bloquePuntos(e, m)}</div>`;
      return;
    }
    html += `<div class="exp-punto-t">Punto principal · ${esc(i.serie || '')}</div><div class="exp-fechas">
      <div><small>Instalación</small><b>${fmtDate(i.fechaInstalacion)}</b><span>${esc(i.serie || '')}</span></div>
      <div><small>Retiro</small><b>${i.retirado ? fmtDate(i.fechaRetiroReal) : fmtDate(i.fechaRetiro || m.retiroSugerido)}</b><span>${i.retirado ? 'Retirado' : `Programado · 8.º día ${fmtDate(m.retiroSugerido)}`}</span></div>
      <div><small>Informe</small><b>${m.informe ? fmtDate(m.informe.fecha) : m.informeLimite ? fmtDate(m.informeLimite) : '—'}</b><span>${m.informe ? 'Entregado' + (m.informe.por ? ' · ' + esc(m.informe.por) : '') : m.informeLimite ? 'Límite (8 días del retiro)' : 'Después del retiro'}</span></div>
    </div>`;
    if (res) {
      html += '<div class="tags" style="margin:10px 0 2px">';
      if (res.tension) html += `<span class="tg ${m.ft ? 'rojo' : 'verde'}">FebNoPer ${pct(res.tension.febNoPer)} · ${m.ft ? 'fuera de tolerancia' : 'dentro de tolerancia'}</span>`;
      if (res.flicker) html += `<span class="tg ${res.flicker === 'CUMPLE' ? 'verde' : 'ambar'}">Flicker ${res.flicker === 'CUMPLE' ? 'cumple' : 'no cumple'}</span>`;
      if (res.armonicos) html += `<span class="tg ${res.armonicos.tension === 'CUMPLE' && res.armonicos.corriente === 'CUMPLE' ? 'verde' : 'ambar'}">Armónicos: tensión ${res.armonicos.tension === 'CUMPLE' ? 'cumple' : 'no cumple'} · corriente ${res.armonicos.corriente === 'CUMPLE' ? 'cumple' : 'no cumple'}</span>`;
      html += '</div>';
    }
    // Análisis parcial (con una descarga mientras el equipo sigue en campo): solo informativo
    const rp = i.analisisParcial;
    if (rp?.resultado && !(i.retirado && res)) {
      html += `<div class="tags" style="margin:10px 0 2px"><span class="tg ambar">Parcial${rp.hasta ? ' hasta ' + esc(rp.hasta) : ''}</span>`;
      if (rp.resultado.tension) html += `<span class="tg gris">FebNoPer ${pct(rp.resultado.tension.febNoPer)} (preliminar)</span>`;
      if (rp.resultado.flicker) html += `<span class="tg gris">Flicker ${rp.resultado.flicker === 'CUMPLE' ? 'cumple' : 'no cumple'} (preliminar)</span>`;
      html += '</div>';
    }
    html += '<div class="barra-acciones" style="margin-top:10px">';
    // Instalada por Campos y Servicios: el análisis del TXT retira la medición con las fechas del primer y último registro
    if (instaladaPorContratista(i)) html += `<button class="b b-p" onclick="abrirAnalisisReclamo(${jsArg(i.id)}, { parcial: false })"><i class="ic ic-grafica"></i> Analizar TXT del usuario</button><span class="tg azul">Campos y Servicios</span>`;
    else if (i.retirado) html += `<button class="b ${res ? 'b-g' : 'b-p'}" onclick="abrirAnalisisReclamo(${jsArg(i.id)})"><i class="ic ic-grafica"></i> ${res ? 'Ver análisis' : 'Analizar TXT'}</button>`;
    if ((!i.retirado && !instaladaPorContratista(i)) || rp) html += `<button class="b ${i.retirado ? 'b-l' : rp ? 'b-g' : 'b-p'}" onclick="abrirAnalisisReclamo(${jsArg(i.id)}, { parcial: true })"><i class="ic ic-grafica"></i> ${rp ? 'Ver análisis parcial' : 'Analizar TXT (parcial)'}</button>`;
    if (i.retirado && !m.informe) html += `<button class="b b-p" onclick="marcarInformeEntregado(${jsArg(i.id)})"><i class="ic ic-check"></i> Informe entregado</button> ${m.informeLimite ? tagPlazo(m.informeLimite, hoy) : ''}`;
    if (m.informe) html += `<button class="b b-l" onclick="desmarcarInformeEntregado(${jsArg(i.id)})">Quitar marca de informe</button>`;
    html += `<span class="sep"></span><button class="b b-l" onclick="goToInstall(${jsArg(i.id)})">Ver instalación</button></div>${bloquePuntos(e, m)}</div>`;
  });
  const ultima = r.mediciones[r.mediciones.length - 1];
  const siguiente = ultima && ultima.n < 6 && ultima.inst?.retirado ? `RE${ultima.n + 1}${ultima.codigo.slice(3)}` : null;
  if (siguiente) html += `<div class="barra-acciones"><button class="b b-g" onclick="registrarInstalacionReclamo(${jsArg(e.id)}, ${jsArg(siguiente)})"><i class="ic ic-plus"></i> Registrar remedición ${esc(siguiente)}</button>
    <button class="b b-l" onclick="abrirMedicionFuera(${jsArg(e.id)}, ${ultima.n + 1}, 'usuario')"><i class="ic ic-subir"></i> Remedición hecha fuera de la app</button></div>`;
  return html;
}

// Puntos adicionales de la medición (medidor, trafo, tablero…): cada uno con su análisis
const tagsResultado = res => {
  if (!res) return '';
  let t = '';
  if (res.tension) t += `<span class="tg gris">FebNoPer ${pct(res.tension.febNoPer)}</span>`;
  if (res.flicker) t += `<span class="tg ${res.flicker === 'CUMPLE' ? 'verde' : 'ambar'}">Flicker ${res.flicker === 'CUMPLE' ? 'cumple' : 'no cumple'}</span>`;
  if (res.armonicos) t += `<span class="tg ${res.armonicos.tension === 'CUMPLE' && res.armonicos.corriente === 'CUMPLE' ? 'verde' : 'ambar'}">Armónicos ${res.armonicos.tension === 'CUMPLE' && res.armonicos.corriente === 'CUMPLE' ? 'cumplen' : 'no cumplen'}</span>`;
  return t;
};
function bloquePuntos(e, m) {
  let html = `<div class="exp-puntos"><div class="exp-punto-t">Otros puntos de esta medición${m.puntos.length ? ` (${m.puntos.length})` : ''}</div>`;
  m.puntos.forEach(p => {
    const i = p.inst;
    html += `<div class="exp-punto"><div class="exp-punto-main"><b>${esc(p.nombre)}</b><span>${esc(i.serie || '')} · ${fmtDate(i.fechaInstalacion)} → ${i.retirado ? fmtDate(i.fechaRetiroReal) : fmtDate(i.fechaRetiro)}</span>
      <div class="tags"><span class="tg ${CLASE_ETAPA[p.etapa]}">${ETAPAS_MEDICION[p.etapa]}</span>${instaladaPorContratista(i) ? '<span class="tg azul">Campos y Servicios</span>' : ''}${tagsResultado(p.resultado)}</div></div>
      <div class="exp-punto-acc">${instaladaPorContratista(i) ? `<button class="b b-p" onclick="abrirAnalisisReclamo(${jsArg(i.id)}, { parcial: false })"><i class="ic ic-grafica"></i> Analizar TXT${p.nombre === 'DS' ? ' del DS' : ''}</button>` : i.retirado ? `<button class="b ${p.resultado ? 'b-g' : 'b-p'}" onclick="abrirAnalisisReclamo(${jsArg(i.id)})"><i class="ic ic-grafica"></i> ${p.resultado ? 'Ver análisis' : 'Analizar TXT'}</button>` : `<button class="b ${i.analisisParcial ? 'b-g' : 'b-p'}" onclick="abrirAnalisisReclamo(${jsArg(i.id)}, { parcial: true })"><i class="ic ic-grafica"></i> ${i.analisisParcial ? 'Ver análisis parcial' : 'Analizar TXT (parcial)'}</button>`}
        <button class="b b-l" onclick="goToInstall(${jsArg(i.id)})">Ver</button>${p.sinNombre ? `<button class="b b-p" onclick="abrirPuntoReclamo(${jsArg(e.id)}, ${m.n}, ${jsArg(i.id)})">Ponerle nombre</button>` : `<button class="b b-l" onclick="desvincularPuntoReclamo(${jsArg(i.id)})">Quitar</button>`}</div></div>`;
    if (p.sinNombre) html += `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Se registró con el mismo código mientras el analizador principal estaba en campo: es otro punto de esta medición. Ponle nombre (medidor, trafo, tablero…).</div>`;
  });
  const sinDS = e.area === 'CPT BT' && !m.puntos.some(x => x.inst?.reclamo?.punto === 'DS');
  return html + `<div class="barra-acciones"><button class="b b-g" onclick="abrirPuntoReclamo(${jsArg(e.id)}, ${m.n})"><i class="ic ic-plus"></i> Agregar punto (medidor, trafo, tablero…)</button>
    <button class="b b-l" onclick="abrirMedicionFuera(${jsArg(e.id)}, ${m.n}, ${jsArg(sinDS ? 'ds' : 'otro')})"><i class="ic ic-subir"></i> Punto medido fuera de la app</button></div></div>`;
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

function vistaSeguimiento(e, hoy) {
  const r = e.resumen;
  let html = '';
  if (r.avisos.length) {
    html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Avisos al usuario</div></div>
      <div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> ${esc(r.avisos.join(', '))} fuera de límite. Le compete al usuario corregirlo; no es un FT de la distribuidora.</div></div>`;
  }
  const f = r.ft;
  if (!f) return html || `<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">Sin casos fuera de tolerancia. Si el análisis de una medición da FebNoPer mayor a 5 %, aquí empieza el seguimiento FT (${llevaAviso(e) ? 'aviso a DELSUR, ' : ''}90 días y remedición).</div></div>`;
  const p = f.dias === null ? 0 : Math.min(100, Math.round(f.dias * 100 / DIAS_SOLUCION_FT));
  html += `<div class="ft-bloque"><div class="ft-head"><div class="ft-head-ic"><i class="ic ic-sirena"></i></div><div class="ft-head-tx">
      <div class="ft-head-t">${f.cerrado ? 'FT cerrado por remedición normalizada' : 'Fuera de tolerancia'} · ${esc(f.medicion.codigo)}</div>
      <div class="ft-head-s">Mismo tratamiento que un caso regulatorio: ${llevaAviso(e) ? 'avisar a DELSUR y ' : ''}normalizar con una remedición antes de ${DIAS_SOLUCION_FT} días desde la instalación.</div></div></div>
    <div class="ft-item" onclick="abrirFT('reclamo', ${jsArg(e.id)})">
      <div class="ft-pct">${pct(f.medicion.resultado?.tension?.febNoPer)}<small>FebNoPer</small></div>
      <div class="ft-info"><b>${esc(f.medicion.codigo)}</b><div class="n">Instalación ${fmtDate(f.inicio)} · plazo ${fmtDate(f.limite)}</div>
        <div class="tags">${f.cerrado ? '<span class="tg verde"><i class="ic ic-check"></i> Normalizado</span>' : !llevaAviso(e) ? '' : f.ft.aviso ? `<span class="tg verde"><i class="ic ic-correo"></i> Avisado ${fmtDate(f.ft.aviso.fecha)}</span>` : '<span class="tg rojo"><i class="ic ic-correo"></i> Falta avisar a DELSUR</span>'}
          ${f.limite && !f.cerrado ? `<span class="tg ${f.vencido ? 'rojo' : 'gris'}"><i class="ic ic-reloj"></i> ${f.vencido ? 'Plazo vencido' : `Día ${f.dias} de ${DIAS_SOLUCION_FT}`}</span>` : ''}
          ${f.remedicionInstalada ? `<span class="tg gris">Remedición ${esc(f.remedicionInstalada.codigo)} ${f.remedicionInstalada.retirado ? 'retirada' : 'en campo'}</span>` : ''}</div>
        ${f.limite && !f.cerrado ? `<div class="ft-dias"><i class="${f.vencido || p >= 80 ? 'mal' : ''}" style="width:${p}%"></i></div>` : ''}</div>
      <button class="b b-g" onclick="event.stopPropagation(); abrirFT('reclamo', ${jsArg(e.id)})">Seguimiento</button></div></div>`;
  return html;
}

// Nuevo reclamo: pegar el correo y revisar los campos
export function renderNuevoReclamo() {
  const n = state.nuevoReclamo;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha">';
  html += '<div class="modal-head"><div class="modal-titulo">Nuevo reclamo</div><button class="modal-cerrar" onclick="cerrarNuevoReclamo()" title="Cerrar">✕</button></div>';
  html += `<div class="field"><label>Pega aquí el asunto y la tabla del correo de DELSUR</label>
    <textarea id="nr-correo" rows="6" placeholder="RE182026201 _ RV: WO-… , CT… , Se requiere el estudio de voltaje , …&#10;ID Usuario:  …&#10;Nombre del Usuario:  …" onchange="leerCorreoNuevoReclamo(this.value)">${esc(n.texto)}</textarea>
    <small class="page-sub">Los campos se llenan solos al salir del cuadro. Revisa que estén bien antes de guardar.</small></div>`;
  html += `<div class="form-analisis">${CAMPOS_RECLAMO.map(k => `<div class="field"><label>${ETIQUETA[k]}</label><input id="nr-${k}" value="${esc(n.datos[k])}" oninput="setCampoNuevoReclamo(${jsArg(k)}, this.value)"></div>`).join('')}
    <div class="field"><label>Fecha en que se recibió</label><input type="date" id="nr-recibido" value="${esc(n.recibido)}" oninput="setCampoNuevoReclamo('recibido', this.value)"></div>
    <div class="field"><label>Área</label><select id="nr-area" onchange="setCampoNuevoReclamo('area', this.value)">${['CPT MT', 'CPT BT'].map(a => `<option ${n.area === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div></div>`;
  html += '<button class="btn btn-primary" onclick="guardarNuevoReclamo()">Crear expediente</button><button class="btn btn-secondary" onclick="cerrarNuevoReclamo()">Cancelar</button>';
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
