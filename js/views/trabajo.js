// Pestañas de Trabajo: Campañas, Reclamos, Requerimientos y Seguimiento FT.
// Todo se arma a partir de las instalaciones según el código del caso.
import { areaElegida } from '../config.js';
import {
  agruparCampanas, areaDeInstalacion, diasEntre, ETAPAS, etapaInstalacion, flujoBT, hoyLocal, pasoActual,
  registrosDeTipo, subtipoCampana, urgencia,
} from '../domain/trabajo.js';
import { state } from '../state.js';
import { areaHero, heroSeccion } from './componentes.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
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
  const ftSinAviso = bt ? 0 : ft.filter(f => !f.caso.ft?.aviso && !esPerturbacion(f.caso)).length; // en BT no se avisa; las perturbaciones FT solo se informan
  const pasos = [
    ...(bt ? [['casos', 'Listado', casos.length > 0 && !casos.some(x => faltantes(x).length)]] : [
      ['precampana', 'Precampaña', pre.hechos === pre.total],
      ['multiplicadores', 'Multiplicadores', casos.length > 0 && mult.porGrupo.por_resolver === 0],
    ]),
    ['fechas', 'Fechas', listos.length > 0 && listos.every(x => x.programa?.fecha)],
    ['resultados', 'Resultados', res.valida > 0 && res.pendiente === 0 && res.revisar === 0],
    ['entrega', 'Entrega', !!g.entrega],
  ];
  const sinFecha = listos.filter(x => !x.programa?.fecha).length;
  const faltanDatos = casos.filter(x => faltantes(x).length).length;
  // Lo que falta para tener todos los resultados, según dónde va cada medición
  const van = { instalar: 0, campo: 0, descargar: 0, analizar: 0 }; const hoy = hoyLocal();
  filas.filter(f => !f.resultado.medicion && f.situacion.clave !== 'sin_medir').forEach(f => { van[{ descargado: 'analizar', descarga: 'descargar', en_campo: f.inst?.fechaInstalacion > hoy ? 'instalar' : 'campo' }[f.situacion.clave] || 'instalar']++; });
  // En MT las Fechas pueden ir por partes: solo se dan por terminadas cuando ya no hay multiplicadores por resolver
  const { actual, atras } = pasoActual(pasos.map(([k, , ok]) => ({ k, ok: ok && (k !== 'fechas' || bt || mult.porGrupo.por_resolver === 0) })));
  return { bt, pre, mult, listos: listos.length, conFecha, sinFecha, faltanDatos, fechas, res, van, ft, ftSinAviso, pasos, actual, atras, entrega: g.entrega };
}

// Pestaña "DA y DF" (las del mes de MT y BT juntas): cuántas válidas van de las que se suben
function pestanaPerturbaciones(c) {
  if (!c.casos.some(x => x.tipo === 'DA' || x.tipo === 'DF')) return [];
  const todas = filasPerturbacionesMes(c);
  const estado = ['DA', 'DF'].filter(t => todas.some(f => f.caso.tipo === t))
    .map(t => { const n = aSubirDe(state.campanas, c, t); return `${Math.min(subidaPerturbaciones(todas.filter(f => f.caso.tipo === t), n).validas, n)}/${n} ${t}`; }).join(' · ');
  return [['perturbaciones', 'DA y DF', 'antena', estado, estado.replace(/ D[AF]/g, '')]];
}

const CLASE_CHIP_PLAZO = { vencido: 'rojo', hoy: 'rojo', proximo: 'ambar', ok: '' };

// Lo que sigue en el paso actual de la campaña, con los números que ya tiene la app
function sigueCampana(a, paso, c, hoy) {
  const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`;
  if (paso === 'casos') return a.faltanDatos ? `Completar ${n(a.faltanDatos, 'caso con datos faltantes', 'casos con datos faltantes')}` : 'Revisar el listado';
  if (paso === 'precampana') return `Completar la precampaña (${a.pre.hechos} de ${a.pre.total} pasos)`;
  if (paso === 'multiplicadores') return `Validar ${n(a.mult.porGrupo.por_resolver, 'multiplicador pendiente', 'multiplicadores pendientes')}`;
  if (paso === 'fechas') return a.sinFecha ? `Programar ${n(a.sinFecha, 'caso sin fecha', 'casos sin fecha')}` : 'Programar las mediciones';
  if (paso === 'resultados') return [a.van.analizar ? `Analizar ${n(a.van.analizar, 'medición', 'mediciones')}` : '', a.res.revisar ? `${a.res.revisar} por revisar` : '', a.van.descargar ? `${a.van.descargar} por descargar` : '',
    a.van.campo ? `${a.van.campo} en campo` : '', a.van.instalar ? `${a.van.instalar} por instalar` : ''].filter(Boolean).join(' · ') || 'Analizar las mediciones';
  if (paso === 'entrega') return hoy > c.fechaEntrega ? `Cargar en CPT DELSUR, venció el ${fmtDate(c.fechaEntrega)}` : `Cargar en CPT DELSUR antes del ${fmtDate(c.fechaEntrega)}`;
  return '';
}

export function renderCampanas() {
  const hoy = hoyLocal();
  const campanas = agruparCampanas(state.records, hoy, state.campanas).filter(c => !areaVista() || c.area === areaVista());
  const sel = state.campanaClave && campanas.find(c => c.clave === state.campanaClave);
  if (sel) return renderCampanaDetalle(sel, hoy);

  let html = '<div class="content">';
  html += heroSeccion({ titulo: 'Campañas', derecha: areaHero(), sub: 'Se entregan en CPT DELSUR el día 10 del mes siguiente' });
  html += '<div class="sec-acc"><button class="b b-g" onclick="abrirImportListados()"><i class="ic ic-subir"></i> Importar listados del ente</button></div>';
  if (!campanas.length) return html + vacio('campanas', 'Todavía no hay campañas. Importa los listados que manda el ente para empezar la precampaña.') + '</div>';
  // Calendario por mes de entrega (pedido del equipo): cada mes con sus campañas MT y BT y la fecha de entrega (día 10
  // del mes siguiente). Primero los meses con algo sin entregar (el más antiguo arriba); los ya entregados, plegados.
  const meses = new Map();
  campanas.forEach(c => { const k = `${c.anio}-${String(c.mes).padStart(2, '0')}`; if (!meses.has(k)) meses.set(k, { k, nombre: c.nombre, fechaEntrega: c.fechaEntrega, lista: [] }); meses.get(k).lista.push(c); });
  const entregada = c => !!avanceCampana(c).entrega;
  const todos = [...meses.values()].map(m => ({ ...m, lista: m.lista.sort((x, y) => x.area.localeCompare(y.area)), pendiente: m.lista.some(c => !entregada(c)) }));
  const pendientes = todos.filter(m => m.pendiente).sort((x, y) => x.k.localeCompare(y.k));
  const listos = todos.filter(m => !m.pendiente).sort((x, y) => y.k.localeCompare(x.k));
  // Tarjeta de cada campaña (rediseño elegido por el equipo): días para entregar, números, pasos y lo que sigue
  const tarjeta = c => {
    const a = avanceCampana(c); const r = c.resumen;
    const { actual } = a;
    const total = c.casos.length || r.total;
    const medidos = (r.retirada || 0) + (r.descarga_pendiente || 0);
    const d = diasEntre(hoy, c.fechaEntrega);
    const cuenta = a.entrega ? '<div class="cc-cuenta ok"><i class="ic ic-check"></i><small>Entregada</small></div>'
      : `<div class="cc-cuenta ${d < 0 ? 'rojo' : d <= 3 ? 'ambar' : ''}"><b>${Math.abs(d)}</b><small>${d < 0 ? (d === -1 ? 'día de atraso' : 'días de atraso') : d === 1 ? 'día para entregar' : 'días para entregar'}</small></div>`;
    const sigue = !c.casos.length ? `${r.total} ${r.total === 1 ? 'medición registrada' : 'mediciones registradas'}` : actual < 0 ? 'Todo listo' : `<b>Paso actual: ${a.pasos[actual][1]}</b> · ${sigueCampana(a, a.pasos[actual][0], c, hoy)}${a.atras.map(k => { const t = sigueCampana(a, k, c, hoy); return `<small>También queda ${t[0].toLowerCase()}${t.slice(1)}</small>`; }).join('')}`;
    const pasos = a.pasos.map(([, label, ok], i) => `${i ? `<i class="cc-ln ${i <= actual || actual < 0 ? 'ok' : ''}"></i>` : ''}<span class="cc-paso ${i === actual ? 'en' : i > actual && actual >= 0 ? '' : ok ? 'ok' : a.entrega ? '' : 'queda'}"><span class="cc-pt">${ok && (i < actual || actual < 0) ? '<i class="ic ic-check"></i>' : i + 1}</span>${label === 'Multiplicadores' ? 'Multiplic.' : label}</span>`).join('');
    return `<div class="camp-card cc ${a.entrega ? 'entregada' : ''}" onclick="abrirCampanaTrabajo(${jsArg(c.clave)})">
      <div class="cc-l1"><span class="cc-area ${c.area === 'CPT BT' ? 'bt' : 'mt'}">${esc(c.area)}</span><span class="sr">${esc(c.nombre)}</span>${cuenta}</div>
      <div class="cc-nums"><div><b>${total}</b>${total === 1 ? 'caso' : 'casos'}</div><div><b>${medidos}</b>medidos</div><div><b>${a.res.valida}</b>válidas</div><div class="${a.ft.length ? 'rojo' : ''}"><b>${a.ft.length}</b>FT</div></div>
      ${c.casos.length ? `<div class="cc-pasos">${pasos}</div>` : ''}
      <div class="cc-sigue">${sigue}</div>
    </div>`;
  };
  const mes = m => `<div class="cal-mes ${m.pendiente ? '' : 'listo'}"><div class="cal-mes-t"><span>${esc(m.nombre)}</span><span>Entrega ${fmtDate(m.fechaEntrega)}</span></div>${m.lista.map(tarjeta).join('')}</div>`;
  html += `<div class="cal-grid">${pendientes.map(mes).join('')}</div>`;
  if (listos.length) html += `<details class="cal-listos"${pendientes.length ? '' : ' open'}><summary class="section-title">Meses entregados (${listos.length})</summary><div class="cal-grid">${listos.map(mes).join('')}</div></details>`;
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
  // En el celular (elegido por el equipo, "pasos en una tira"): lo que falta para entregar en una línea y la acción en el menú ⋯
  const faltaEntrega = diasEntre(hoy, c.fechaEntrega); const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`;
  const plazoCorto = entrega ? 'Entregada' : faltaEntrega < 0 ? `Atraso de ${dias(-faltaEntrega)}` : faltaEntrega === 0 ? 'Entrega hoy' : `Entrega en ${dias(faltaEntrega)}`;
  const detalle = [tipos, enCurso].filter(Boolean).join(' · ') || `${c.resumen.total} ${c.resumen.total === 1 ? 'medición' : 'mediciones'}`;
  const accionEntrega = entrega ? `<button class="hero-btn" onclick="desmarcarCampanaEntregada(${jsArg(c.clave)})">Quitar marca de entregada</button>`
    : `<button class="hero-btn blanco" onclick="marcarCampanaEntregada(${jsArg(c.clave)})"><i class="ic ic-check"></i> Marcar como cargada en CPT DELSUR</button>`;
  html += `<div class="hero camp-cab"><div class="camp-movil"><details class="ctl-reportes"><summary title="Más de esta campaña" aria-label="Más de esta campaña">⋯</summary><div class="ctl-reportes-menu"><p>${detalle}<br>${entrega ? `Entregada el ${firmado(entrega)}` : `Se entrega el ${fmtDate(c.fechaEntrega)}`}</p>${accionEntrega}</div></details></div>
    <div class="hero-top"><div><h1 class="hero-titulo">${c.nombre} <span class="cc-area ${c.area === 'CPT BT' ? 'bt' : 'mt'}">${esc(c.area)}</span></h1>
      <div class="hero-sub">${detalle}</div><div class="camp-plazo ${entrega ? 'ok' : faltaEntrega < 0 ? 'tarde' : faltaEntrega <= 3 ? 'pronto' : ''}">${plazoCorto}</div></div>
      <div class="hero-acciones">${plazo}${accionEntrega}</div></div>`;
  if (c.casos.length) {
    html += `<div class="hero-kpis">
      <button class="hero-kpi" onclick="setCampanaVista('casos')"><b>${c.casos.length}</b><span>Casos</span></button>
      ${a.bt ? `<button class="hero-kpi" onclick="setCampanaVista('fechas')"><b>${a.conFecha}</b><span>Con fecha</span></button>` : `<button class="hero-kpi" onclick="setCampanaVista('multiplicadores')"><b>${a.listos}</b><span>Listos</span></button>`}
      <button class="hero-kpi" onclick="setCampanaVista('resultados')"><b>${a.res.valida}</b><span>Válidas</span></button>
      <button class="hero-kpi ${a.ft.length ? 'alerta' : ''}" onclick="verFTCampana()"><b>${a.ft.length}</b><span class="lg">${a.ft.length && a.ftSinAviso ? `FT · ${a.ftSinAviso} sin avisar` : 'Fuera de tolerancia'}</span><span class="ct" aria-hidden="true">FT</span></button>
    </div>`;
  }
  html += '</div>';

  // Pestañas como pasos del proceso, cada una con su estado
  const pasoOk = Object.fromEntries(a.pasos.map(([k, , ok]) => [k, ok]));
  const faltan = c.casos.filter(x => faltantes(x).length).length;
  const secciones = [
    ['precampana', 'Precampaña', 'pasos', `${a.pre.hechos} de ${a.pre.total} pasos`, `${a.pre.hechos} de ${a.pre.total}`],
    ['casos', 'Casos', 'usuarios', faltan ? `${faltan} con datos faltantes` : cuantos(c.casos.length, 'caso completo', 'casos completos'), faltan ? `Faltan ${faltan}` : c.casos.length],
    ['multiplicadores', 'Multiplicadores', 'sliders', `${cuantos(a.listos, 'listo', 'listos')} · ${a.mult.porGrupo.por_resolver} por resolver`, cuantos(a.listos, 'listo', 'listos')],
    ['fechas', 'Fechas', 'calendario-dias', a.fechas ? `${a.fechas} ${a.fechas === 1 ? 'fecha' : 'fechas'} · ${cuantos(a.conFecha, 'caso', 'casos')}` : 'Sin programar', a.conFecha ? cuantos(a.conFecha, 'caso', 'casos') : 'Sin fecha'],
    ['resultados', 'Resultados', 'grafica', `${cuantos(a.res.valida, 'válida', 'válidas')} · ${cuantos(a.res.pendiente, 'pendiente', 'pendientes')}`, cuantos(a.res.valida, 'válida', 'válidas')],
    ...pestanaPerturbaciones(c),
    ['mediciones', 'Mediciones', 'instalaciones', `${c.registros.length} en la app`, c.registros.length],
  ].filter(([k]) => (c.casos.length || k === 'mediciones') && !(a.bt && (k === 'precampana' || k === 'multiplicadores')));
  const vista = secciones.some(([k]) => k === state.campanaVista) ? state.campanaVista : secciones[0][0];
  if (secciones.length > 1) {
    html += `<div class="pasos-tabs" role="tablist" style="--n:${secciones.length}">` + secciones.map(([k, label, icono, estado, corto]) => {
      const alerta = k === 'resultados' && a.ft.length;
      const listo = !alerta && (k === 'casos' ? !faltan : pasoOk[k]);
      return `<button role="tab" class="paso-tab ${vista === k ? 'active' : ''} ${listo ? 'listo' : ''} ${alerta ? 'alerta' : ''}" onclick="setCampanaVista(${jsArg(k)})">
        <span class="paso-tab-ic"><i class="ic ic-${listo ? 'check' : icono}"></i></span><span class="paso-tab-tx"><b>${label}</b><small title="${esc(estado)}"><span class="lg">${estado}</span><span class="ct" aria-hidden="true">${corto}</span></small></span>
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
    titulo: 'Requerimientos', sub: 'Mediciones esporádicas, fuera de campañas y reclamos', derecha: areaHero(),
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
