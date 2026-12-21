// Pestañas de Trabajo: Campañas, Reclamos, Requerimientos y Seguimiento FT.
// Todo se arma a partir de las instalaciones según el código del caso.
import { areaElegida, userArea } from '../config.js';
import {
  agruparCampanas, areaDeInstalacion, diasEntre, ETAPAS, etapaInstalacion, flujoBT, hoyLocal,
  registrosDeTipo, subtipoCampana, urgencia,
} from '../domain/trabajo.js';
import { state } from '../state.js';
import { areaHero, heroSeccion } from './componentes.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { avancePrecampana, renderCasosCampana, renderPrecampana } from './casos.js';
import { contarTipos, faltantes } from '../domain/listados.js';
import { grupoDeEstado, resumenMultiplicadores } from '../domain/multiplicadores.js';
import { aSubirDe, resumenResultados, subidaPerturbaciones } from '../domain/resultados.js';
import { renderFechas } from './fechas.js';
import { esPerturbacion } from '../domain/ft.js';
import { renderMultiplicadores } from './multiplicadores.js';
import { filasPerturbacionesMes, filasResultados, renderPerturbaciones, renderResultados } from './resultados.js';

const esc = s => escapeHtml(s ?? '');

// Área que se está viendo: la del usuario o todas
export const areaVista = () => (areaElegida() === 'todas' ? null : areaElegida());
const delArea = r => !areaVista() || areaDeInstalacion(r) === areaVista();

// "faltan 3 días", "vence hoy", "venció hace 2 días"
export function textoPlazo(fecha, hoy) {
  const d = diasEntre(hoy, fecha);
  if (d === 0) return 'vence hoy';
  if (d === 1) return 'vence mañana';
  if (d > 0) return `faltan ${d} días`;
  return d === -1 ? 'venció ayer' : `venció hace ${-d} días`;
}

const CLASE_URGENCIA = { vencido: 'tag-rojo', hoy: 'tag-rojo', proximo: 'tag-amarillo', ok: 'tag-gris' };
export const tagPlazo = (fecha, hoy) => `<span class="tag ${CLASE_URGENCIA[urgencia(fecha, hoy)]}">${textoPlazo(fecha, hoy)}</span>`;

const CLASE_ETAPA = { programada: 'tag-gris', en_campo: 'tag-azul', descarga_pendiente: 'tag-amarillo', retirada: 'tag-verde' };
const tagEtapa = (r, hoy) => { const e = etapaInstalacion(r, hoy); return `<span class="tag ${CLASE_ETAPA[e]}">${ETAPAS[e]}</span>`; };

const firmado = f => (f ? `${fmtDate(f.fecha)}${f.por ? ' · ' + esc(f.por) : ''}` : '');

function vacio(icono, texto) {
  return `<div class="empty"><i class="empty-icon ic ic-${icono}"></i><div class="empty-text">${texto}</div></div>`;
}

// Fila de una instalación dentro de un caso (abre el detalle de la instalación)
function filaInstalacion(r, hoy, extra = '') {
  return `<div class="fila" onclick="goToInstall(${jsArg(r.id)})">
    <div class="fila-main">
      <div class="fila-titulo mono">${esc(r.caso) || 'Sin caso'}</div>
      <div class="fila-sub">${esc(r.lugar)}${r.serie ? ' · ' + esc(r.serie) : ''}</div>
    </div>
    <div class="fila-lado">${tagEtapa(r, hoy)}${extra}</div>
  </div>`;
}

// ── CAMPAÑAS ──

// Avance de una campaña por paso del proceso (lo usan la lista y el encabezado del detalle)
export function avanceCampana(c) {
  const g = state.campanas?.[c.clave] || {};
  const casos = c.casos;
  const pre = avancePrecampana(c);
  const mult = resumenMultiplicadores(casos);
  const bt = flujoBT(c.area);
  // En BT no hay multiplicadores: todos los casos del listado se programan
  const listos = bt ? casos : casos.filter(x => grupoDeEstado(x.mult?.estado) === 'listos');
  const conFecha = casos.filter(x => x.programa?.fecha).length;
  const fechas = new Set(casos.map(x => x.programa?.fecha).filter(Boolean)).size;
  const filas = casos.length ? filasResultados(c) : [];
  const res = resumenResultados(filas);
  const ft = filas.filter(f => f.resultado.medicion === 'valida' && f.resultado.tolerancia === 'fuera');
  const ftSinAviso = ft.filter(f => !f.caso.ft?.aviso && !esPerturbacion(f.caso)).length; // las perturbaciones FT solo se informan
  const pasos = [
    ...(bt ? [['casos', 'Listado', casos.length > 0 && !casos.some(x => faltantes(x).length)]] : [
      ['precampana', 'Precampaña', pre.hechos === pre.total],
      ['multiplicadores', 'Multiplicadores', casos.length > 0 && mult.porGrupo.por_resolver === 0],
    ]),
    ['fechas', 'Fechas', listos.length > 0 && listos.every(x => x.programa?.fecha)],
    ['resultados', 'Resultados', res.valida > 0 && res.pendiente === 0 && res.revisar === 0],
    ['entrega', 'Entrega', !!g.entrega],
  ];
  return { bt, pre, mult, listos: listos.length, conFecha, fechas, res, ft, ftSinAviso, pasos, entrega: g.entrega };
}

// Pestaña "DA y DF" (las del mes de MT y BT juntas): cuántas válidas van de las que se suben
function pestanaPerturbaciones(c) {
  if (!c.casos.some(x => x.tipo === 'DA' || x.tipo === 'DF')) return [];
  const todas = filasPerturbacionesMes(c);
  const estado = ['DA', 'DF'].filter(t => todas.some(f => f.caso.tipo === t))
    .map(t => { const n = aSubirDe(state.campanas, c, t); return `${Math.min(subidaPerturbaciones(todas.filter(f => f.caso.tipo === t), n).validas, n)}/${n} ${t}`; }).join(' · ');
  return [['perturbaciones', 'DA y DF', 'antena', estado]];
}

const CLASE_CHIP_PLAZO = { vencido: 'rojo', hoy: 'rojo', proximo: 'ambar', ok: '' };

export function renderCampanas() {
  const hoy = hoyLocal();
  const campanas = agruparCampanas(state.records, hoy, state.campanas).filter(c => !areaVista() || c.area === areaVista());
  const sel = state.campanaClave && campanas.find(c => c.clave === state.campanaClave);
  if (sel) return renderCampanaDetalle(sel, hoy);

  let html = '<div class="content">';
  html += `<div class="hero"><div class="hero-top"><div><div class="hero-eyebrow">Trabajo</div><h1 class="hero-titulo">Campañas</h1>
    <div class="hero-sub">Casos CR, DA y DF por mes. La entrega en el sistema CPT DELSUR vence el día 10 del mes siguiente.</div></div></div>
    <div class="hero-acciones page-hero-acciones"><button class="hero-btn blanco" onclick="abrirImportListados()"><i class="ic ic-subir"></i> Importar listados del ente</button>${areaHero()}</div></div>`;
  if (!campanas.length) return html + vacio('campanas', 'Todavía no hay campañas. Importa los listados que manda el ente para empezar la precampaña.') + '</div>';
  // Calendario por mes de entrega (pedido del equipo): cada mes con sus campañas MT y BT y la fecha de entrega (día 10
  // del mes siguiente). Primero los meses con algo sin entregar (el más antiguo arriba); los ya entregados, plegados.
  const meses = new Map();
  campanas.forEach(c => { const k = `${c.anio}-${String(c.mes).padStart(2, '0')}`; if (!meses.has(k)) meses.set(k, { k, nombre: c.nombre, fechaEntrega: c.fechaEntrega, lista: [] }); meses.get(k).lista.push(c); });
  const entregada = c => !!avanceCampana(c).entrega;
  const todos = [...meses.values()].map(m => ({ ...m, lista: m.lista.sort((x, y) => x.area.localeCompare(y.area)), pendiente: m.lista.some(c => !entregada(c)) }));
  const pendientes = todos.filter(m => m.pendiente).sort((x, y) => x.k.localeCompare(y.k));
  const listos = todos.filter(m => !m.pendiente).sort((x, y) => y.k.localeCompare(x.k));
  const tarjeta = c => {
    const a = avanceCampana(c); const r = c.resumen;
    const actual = a.pasos.findIndex(([, , ok]) => !ok);
    const total = c.casos.length || r.total;
    const u = urgencia(c.fechaEntrega, hoy);
    const chip = a.entrega ? '<span class="cal-bd ok"><i class="ic ic-check"></i> Entregada</span>' : `<span class="cal-bd ${CLASE_CHIP_PLAZO[u] || 'azul'}">${textoPlazo(c.fechaEntrega, hoy)}</span>`;
    const partes = [['programada', '#94a3b8'], ['en_campo', '#3b82f6'], ['descarga_pendiente', '#f59e0b'], ['retirada', '#10b981']].filter(([k]) => r[k]);
    return `<div class="camp-card cal-card ${a.entrega ? 'ok' : u === 'vencido' || u === 'hoy' ? 'rojo' : ''}" onclick="abrirCampanaTrabajo(${jsArg(c.clave)})">
      <div class="cal-l1"><b>${esc(c.area)}</b><span class="sr">${esc(c.nombre)}</span>${chip}</div>
      <div class="cal-barra">${partes.length ? partes.map(([k, col]) => `<i style="flex:${r[k]};background:${col}" title="${r[k]} ${ETAPAS[k].toLowerCase()}"></i>`).join('') : '<i style="flex:1"></i>'}</div>
      <div class="cal-datos"><span><b>${total}</b> ${total === 1 ? 'caso' : 'casos'}</span><span><b>${a.res.valida}</b> válidas</span><span class="${a.ft.length ? 'ft' : ''}"><b>${a.ft.length}</b> FT</span></div>
      <div class="cal-paso">${c.casos.length ? (actual < 0 ? 'Todo listo' : 'Paso actual: ' + a.pasos[actual][1]) : `${r.total} ${r.total === 1 ? 'medición registrada' : 'mediciones registradas'}`}</div>
    </div>`;
  };
  const mes = m => `<div class="cal-mes ${m.pendiente ? '' : 'listo'}"><div class="cal-mes-t"><span>${esc(m.nombre)}</span><span>Entrega ${fmtDate(m.fechaEntrega)}</span></div>${m.lista.map(tarjeta).join('')}</div>`;
  html += `<div class="cal-grid">${pendientes.map(mes).join('')}</div>`;
  if (listos.length) html += `<details class="cal-listos"${pendientes.length ? '' : ' open'}><summary class="section-title">Meses entregados (${listos.length})</summary><div class="cal-grid">${listos.map(mes).join('')}</div></details>`;
  html += `<div class="cal-leyenda"><span><i style="background:#94a3b8"></i>Programadas</span><span><i style="background:#3b82f6"></i>En campo</span><span><i style="background:#f59e0b"></i>Descarga pendiente</span><span><i style="background:#10b981"></i>Retiradas</span></div>`;
  return html + '</div>';
}

function barraEtapas(r) {
  const partes = [['programada', 'gris'], ['en_campo', 'azul'], ['descarga_pendiente', 'amarillo'], ['retirada', 'verde']];
  let barra = '<div class="barra">';
  partes.forEach(([k, color]) => { if (r[k]) barra += `<span class="barra-${color}" style="flex:${r[k]}"></span>`; });
  barra += '</div><div class="barra-leyenda">';
  partes.forEach(([k, color]) => { if (r[k]) barra += `<span><i class="punto punto-${color}"></i>${r[k]} ${ETAPAS[k].toLowerCase()}</span>`; });
  return barra + '</div>';
}

function renderCampanaDetalle(c, hoy) {
  const a = avanceCampana(c);
  const entrega = a.entrega;
  const pendientesDescarga = c.resumen.descarga_pendiente;
  const enCampo = c.resumen.en_campo + c.resumen.programada;
  const n = contarTipos(c.casos);
  let html = '<div class="content">';

  // Encabezado: campaña, plazo de entrega y lo más importante en números
  const plazo = entrega
    ? `<span class="hero-chip verde"><i class="ic ic-check"></i> Entregada el ${firmado(entrega)}</span>`
    : `<span class="hero-chip ${CLASE_CHIP_PLAZO[urgencia(c.fechaEntrega, hoy)]}"><i class="ic ic-calendario"></i> Entrega ${fmtDate(c.fechaEntrega)} · ${textoPlazo(c.fechaEntrega, hoy)}</span>`;
  const enCurso = [enCampo ? `${enCampo} en campo o programadas` : '', pendientesDescarga ? `${pendientesDescarga} con descarga pendiente` : ''].filter(Boolean).join(' · ');
  const tipos = ['CR', 'DA', 'DF'].filter(t => n[t]).map(t => `${n[t]} ${t}`).join(' · ');
  html += `<div class="hero"><div class="hero-top"><div><div class="hero-eyebrow">Campaña ${esc(c.area)}</div><h1 class="hero-titulo">${c.nombre}</h1>
      <div class="hero-sub">${[tipos, enCurso].filter(Boolean).join(' · ') || `${c.resumen.total} ${c.resumen.total === 1 ? 'medición' : 'mediciones'}`}</div></div>
      <div class="hero-acciones">${plazo}</div></div>`;
  if (c.casos.length) {
    html += `<div class="hero-kpis">
      <button class="hero-kpi" onclick="setCampanaVista('casos')"><b>${c.casos.length}</b><span>Casos</span></button>
      ${a.bt ? `<button class="hero-kpi" onclick="setCampanaVista('fechas')"><b>${a.conFecha}</b><span>Programados</span></button>` : `<button class="hero-kpi" onclick="setCampanaVista('multiplicadores')"><b>${a.listos}</b><span>Listos para medir</span></button>`}
      <button class="hero-kpi" onclick="setCampanaVista('resultados')"><b>${a.res.valida}</b><span>Mediciones válidas</span></button>
      <button class="hero-kpi ${a.ft.length ? 'alerta' : ''}" onclick="verFTCampana()"><b>${a.ft.length}</b><span>${a.ft.length ? (a.ftSinAviso ? `FT · ${a.ftSinAviso} sin avisar` : 'Fuera de tolerancia') : 'Fuera de tolerancia'}</span></button>
    </div>`;
  }
  html += `<div class="hero-acciones" style="margin-top:12px">${entrega
    ? `<button class="hero-btn" onclick="desmarcarCampanaEntregada(${jsArg(c.clave)})">Quitar marca de entregada</button>`
    : `<button class="hero-btn blanco" onclick="marcarCampanaEntregada(${jsArg(c.clave)})"><i class="ic ic-check"></i> Marcar como cargada en CPT DELSUR</button>`}</div>`;
  html += '</div>';

  // Pestañas como pasos del proceso, cada una con su estado
  const pasoOk = Object.fromEntries(a.pasos.map(([k, , ok]) => [k, ok]));
  const faltan = c.casos.filter(x => faltantes(x).length).length;
  const secciones = [
    ['precampana', 'Precampaña', 'pasos', `${a.pre.hechos} de ${a.pre.total} pasos`],
    ['casos', 'Casos', 'usuarios', faltan ? `${faltan} con datos faltantes` : `${c.casos.length} casos completos`],
    ['multiplicadores', 'Multiplicadores', 'sliders', `${a.listos} listos · ${a.mult.porGrupo.por_resolver} por resolver`],
    ['fechas', 'Fechas', 'calendario-dias', a.fechas ? `${a.fechas} ${a.fechas === 1 ? 'fecha' : 'fechas'} · ${a.conFecha} casos` : 'Sin programar'],
    ['resultados', 'Resultados', 'grafica', `${a.res.valida} válidas · ${a.res.pendiente} pendientes`],
    ...pestanaPerturbaciones(c),
    ['mediciones', 'Mediciones', 'instalaciones', `${c.registros.length} en la app`],
  ].filter(([k]) => (c.casos.length || k === 'mediciones') && !(a.bt && (k === 'precampana' || k === 'multiplicadores')));
  const vista = secciones.some(([k]) => k === state.campanaVista) ? state.campanaVista : secciones[0][0];
  if (secciones.length > 1) {
    html += '<div class="pasos-tabs" role="tablist">' + secciones.map(([k, label, icono, estado]) => {
      const alerta = k === 'resultados' && a.ft.length;
      const listo = !alerta && (k === 'casos' ? !faltan : pasoOk[k]);
      return `<button role="tab" class="paso-tab ${vista === k ? 'active' : ''} ${listo ? 'listo' : ''} ${alerta ? 'alerta' : ''}" onclick="setCampanaVista(${jsArg(k)})">
        <span class="paso-tab-ic"><i class="ic ic-${listo ? 'check' : icono}"></i></span><span class="paso-tab-tx"><b>${label}</b><small>${estado}</small></span>
        ${alerta ? `<span class="badge-ft">${a.ft.length} FT</span>` : ''}</button>`;
    }).join('') + '</div>';
  }
  if (vista === 'precampana') html += renderPrecampana(c);
  if (vista === 'casos') html += renderCasosCampana(c);
  if (vista === 'multiplicadores') html += renderMultiplicadores(c);
  if (vista === 'fechas') html += renderFechas(c);
  if (vista === 'resultados') html += renderResultados(c, a);
  if (vista === 'perturbaciones') html += renderPerturbaciones(c);
  if (vista === 'mediciones') {
    if (!c.registros.length) return html + vacio('instalaciones', 'Todavía no hay instalaciones registradas con códigos de esta campaña.') + '</div>';
    html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Mediciones en la app <span class="cuenta">${c.registros.length}</span></div></div>${barraEtapas(c.resumen)}</div>`;
    html += '<div class="filas">';
    [...c.registros].sort((x, y) => (x.caso || '').localeCompare(y.caso || ''))
      .forEach(r => { html += filaInstalacion(r, hoy, `<span class="tag tag-gris">${subtipoCampana(r.caso)}</span>`); });
    html += '</div>';
  }
  return html + '</div>';
}

// ── RECLAMOS ── (expedientes: ver views/expedientes.js)

function seccion(titulo, n, filas) {
  if (!n) return '';
  return `<div class="section-title">${titulo} (${n})</div><div class="filas">${filas.join('')}</div>`;
}

function filaConAccion(r, hoy, linea, accion) {
  return `<div class="fila fila-con-accion">
    <div class="fila-main">
      <div class="fila-link" onclick="goToInstall(${jsArg(r.id)})">
        <div class="fila-titulo mono">${esc(r.caso) || 'Sin caso'} ${tagEtapa(r, hoy)}</div>
        <div class="fila-sub">${esc(r.lugar)}${r.serie ? ' · ' + esc(r.serie) : ''}</div>
      </div>
      ${linea ? `<div class="fila-plazo">${linea}</div>` : ''}
    </div>
    ${accion ? `<div class="fila-accion">${accion}</div>` : ''}
  </div>`;
}

// ── REQUERIMIENTOS ──

export function renderRequerimientos() {
  const hoy = hoyLocal();
  const reqs = registrosDeTipo(state.records, 'requerimiento').filter(delArea);
  let html = '<div class="content">';

  const pendientes = reqs.filter(r => !r.entregaRealizada)
    .sort((a, b) => (a.entregaLimite || '9').localeCompare(b.entregaLimite || '9') || (b.fechaInstalacion || '').localeCompare(a.fechaInstalacion || ''));
  const entregados = reqs.filter(r => r.entregaRealizada);
  const vencidosReq = pendientes.filter(r => r.entregaLimite && urgencia(r.entregaLimite, hoy) === 'vencido').length;
  html += heroSeccion({
    eyebrow: 'Trabajo', titulo: 'Requerimientos', sub: 'Mediciones esporádicas (otros códigos). La fecha de entrega se anota en cada una.', derecha: areaHero(),
    kpis: [{ v: pendientes.length, l: 'Por entregar' }, { v: vencidosReq, l: 'Entrega vencida', alerta: vencidosReq > 0 }, { v: entregados.length, l: 'Entregados' }],
  });
  if (!reqs.length) return html + vacio('requerimientos', 'No hay requerimientos registrados.') + '</div>';

  html += seccion('Por entregar', pendientes.length, pendientes.map(r => filaConAccion(r, hoy,
    `<label class="fecha-inline">Entrega <input type="date" value="${r.entregaLimite || ''}" onchange="setEntregaLimite(${jsArg(r.id)}, this.value)"></label>${r.entregaLimite ? ' ' + tagPlazo(r.entregaLimite, hoy) : ''}`,
    `<button class="btn-accion" onclick="marcarRequerimientoEntregado(${jsArg(r.id)})"><i class="ic ic-check"></i> Entregado</button>`)));
  html += seccion('Entregados', entregados.length, entregados.map(r => filaConAccion(r, hoy, `Entregado ${firmado(r.entregaRealizada)}`,
    `<button class="btn-link" onclick="desmarcarRequerimientoEntregado(${jsArg(r.id)})">Deshacer</button>`)));
  return html + '</div>';
}
