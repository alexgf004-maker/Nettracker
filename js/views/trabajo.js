// Pestañas de Trabajo: Campañas, Reclamos, Requerimientos y Seguimiento FT.
// Todo se arma a partir de las instalaciones según el código del caso.
import { areaElegida } from '../config.js';
import {
  agruparCampanas, areaDeInstalacion, diasEntre, ETAPAS, etapaInstalacion, flujoBT, hoyLocal, pasoActual,
  registrosDeTipo, urgencia,
} from '../domain/trabajo.js';
import { state } from '../state.js';
import { areaHero, cabezaCaso, heroSeccion } from './componentes.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { avancePrecampana, renderCasosCampana, renderPrecampana } from './casos.js';
import { contarTipos, faltantes } from '../domain/listados.js';
import { grupoDeEstado, resumenMultiplicadores } from '../domain/multiplicadores.js';
import { aSubirDe, instalacionDeCaso, obligatoriosDe, resumenResultados, subidaPerturbaciones } from '../domain/resultados.js';
import { avanceCampo, barraCampana, celdaCaso, circulo, coincide, dia, diaSem, enLinea, resumenCampana, tablaCampana } from './campana-piezas.js';
import { renderFechas } from './fechas.js';
import { esPerturbacion } from '../domain/ft.js';
import { renderMultiplicadores } from './multiplicadores.js';
import { filasPerturbacionesMes, filasResultados, renderPerturbaciones, renderResultados } from './resultados.js';

const esc = s => escapeHtml(s ?? '');

// Área que se está viendo: la del usuario o todas
export const areaVista = () => (areaElegida() === 'todas' ? null : areaElegida());
// Un caso o reclamo sin área se ve con cualquiera de las dos: mejor de más que perdido
export const enAreaVista = x => !areaVista() || !x.area || x.area === areaVista();
const delArea = r => !areaVista() || areaDeInstalacion(r) === areaVista();

// Plazos internos (retiro, inspección, informe, subida, entregas): "faltan 3 días", "toca hoy", "tocaba hace 2 días". "Vencido"
// y el rojo se guardan para el día 90, que es lo que penaliza
export function textoPlazo(fecha, hoy) {
  const d = diasEntre(hoy, fecha);
  if (d === 0) return 'toca hoy';
  if (d === 1) return 'toca mañana';
  if (d > 0) return `faltan ${d} días`;
  return d === -1 ? 'tocaba ayer' : `tocaba hace ${-d} días`;
}

const CLASE_URGENCIA = { vencido: 'tag-amarillo', hoy: 'tag-amarillo', proximo: 'tag-amarillo', ok: 'tag-gris' };
export const tagPlazo = (fecha, hoy) => `<span class="tag ${CLASE_URGENCIA[urgencia(fecha, hoy)]}">${textoPlazo(fecha, hoy)}</span>`;

const CLASE_ETAPA = { programada: 'tag-gris', en_campo: 'tag-azul', descarga_pendiente: 'tag-amarillo', retirada: 'tag-verde' };
const tagEtapa = (r, hoy) => { const e = etapaInstalacion(r, hoy); return `<span class="tag ${CLASE_ETAPA[e]}">${ETAPAS[e]}</span>`; };

const firmado = f => (f ? `${fmtDate(f.fecha)}${f.por ? ' · ' + esc(f.por) : ''}` : '');

function vacio(icono, texto) {
  return `<div class="empty"><i class="empty-icon ic ic-${icono}"></i><div class="empty-text">${texto}</div></div>`;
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
  const ft = filas.filter(f => f.resultado.medicion === 'valida' && f.resultado.tolerancia === 'fuera' && !esPerturbacion(f.caso)); // las perturbaciones FT solo se informan
  const ftSinAviso = bt ? 0 : ft.filter(f => !f.caso.ft?.aviso).length; // en BT no se avisa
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
function avancePerturbaciones(c) {
  if (!c.casos.some(x => x.tipo === 'DA' || x.tipo === 'DF')) return '';
  const todas = filasPerturbacionesMes(c);
  return ['DA', 'DF'].filter(t => todas.some(f => f.caso.tipo === t))
    .map(t => { const n = aSubirDe(state.campanas, c, t); return `${Math.min(subidaPerturbaciones(todas.filter(f => f.caso.tipo === t), n).validas, n)}/${n} ${t}`; }).join(' · ');
}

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

// "Sigue ahora" de la campaña abierta, con su botón: el paso en el que va. En Resultados, si solo queda esperar los equipos y otro
// paso quedó con algo pendiente, primero eso. null: todo listo
function sigueAhora(a, c, hoy) {
  if (a.actual < 0) return null;
  const ir = (vista, filtro = '') => `irACampana(${jsArg(vista)}, ${jsArg(filtro)})`; const paso = a.pasos[a.actual][0]; const { van, res } = a;
  const de = { casos: [a.faltanDatos ? `Ver ${a.faltanDatos === 1 ? 'el caso' : `los ${a.faltanDatos} casos`}` : 'Ver los casos', ir('casos', a.faltanDatos ? 'faltantes' : '')], precampana: ['Abrir la precampaña', ir('precampana')], multiplicadores: ['Ver los multiplicadores', ir('multiplicadores')],
    fechas: ['Abrir Fechas', ir('fechas')], entrega: ['Marcar como cargada', `marcarCampanaEntregada(${jsArg(c.clave)})`] };
  const armar = (k, detalle = '') => ({ titulo: sigueCampana(a, k, c, hoy), detalle, boton: de[k][0], fn: de[k][1] }); const tambien = a.atras.filter(k => k !== 'resultados').map(k => sigueCampana(a, k, c, hoy)); const min = t => t[0].toLowerCase() + t.slice(1);
  if (paso !== 'resultados') return armar(paso, tambien.length ? `También queda ${tambien.map(min).join(' y ')}.` : '');
  const n = (k, uno, varios) => `${k} ${k === 1 ? uno : varios}`; const unir = l => l.filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' y $1');
  const esperar = unir([van.campo ? `${van.campo} en campo` : '', van.instalar ? `${van.instalar} por instalar` : '']);
  const toca = [[van.analizar, `Analizar ${n(van.analizar, 'medición', 'mediciones')}`, 'analizar'], [res.revisar, `Revisar ${n(res.revisar, 'resultado', 'resultados')}`, 'revisar'], [van.descargar, `Descargar ${n(van.descargar, 'medición', 'mediciones')}`, '']].filter(([k]) => k);
  if (!toca.length && a.atras.some(k => k !== 'resultados')) return armar(a.atras.find(k => k !== 'resultados'), esperar ? `En Resultados: ${esperar}.` : '');
  const [primero, ...resto] = toca; const mas = unir([...resto.map(([, t]) => min(t)), esperar, ...tambien.map(min)]);
  return primero ? { titulo: primero[1], detalle: mas ? `También queda: ${mas}.` : '', boton: primero[0] === 1 ? 'Verla en Resultados' : 'Verlas en Resultados', fn: ir('resultados', primero[2]) } : { titulo: 'Completar los resultados', detalle: esperar ? `${esperar[0].toUpperCase()}${esperar.slice(1)}.` : '', boton: 'Ver Resultados', fn: ir('resultados') };
}

// Encabezado de la campaña: cuánto va de lo que hay que entregar y cuánto falta para la entrega; lo demás, en el menú ⋯
function cabezaCampana(c, a, hoy, primera) {
  const { entrega } = a; const d = diasEntre(hoy, c.fechaEntrega); const dias = n => cuantos(n, 'día', 'días');
  const obligatorios = c.casos.length ? obligatoriosDe(state.campanas?.[c.clave], c.area) : 0; const van = obligatorios ? Math.min(a.res.crValidas, obligatorios) : a.res.valida; const total = obligatorios || c.casos.length;
  const cuando = entrega ? '' : d === 0 ? 'hoy' : d === 1 ? 'mañana' : dias(d);
  const plazo = entrega ? 'Entregada'
    : d < 0 ? `<b>Atraso de ${dias(-d)}</b>` : `Entrega ${d > 1 ? 'en ' : ''}<b>${cuando}</b>`;
  const n = contarTipos(c.casos); const r = c.resumen; const enCampo = r.en_campo + r.programada;
  const detalle = [['CR', 'DA', 'DF'].filter(t => n[t]).map(t => `${n[t]} ${t}`).join(' · '), enCampo ? `${enCampo} en campo o ${enCampo === 1 ? 'programada' : 'programadas'}` : '', r.descarga_pendiente ? `${r.descarga_pendiente} con descarga pendiente` : '',
    entrega ? `Entregada el ${firmado(entrega)}` : `<span class="en-cel">Se entrega el ${fmtDate(c.fechaEntrega)}</span>`].filter(Boolean);
  const accion = entrega ? `<button class="hero-btn" onclick="desmarcarCampanaEntregada(${jsArg(c.clave)})">Quitar marca de entregada</button>`
    : `<button class="hero-btn blanco" onclick="marcarCampanaEntregada(${jsArg(c.clave)})"><i class="ic ic-check"></i> Marcar como cargada en CPT DELSUR</button>`;
  const barra = `<div class="cft-plazo"><div class="caso-pl"><p class="camp-van">${c.casos.length ? `<b>${van} de ${total}</b> ${obligatorios ? 'obligatorias<span class="en-pc"> válidas</span>' : 'casos<span class="en-pc"> con medición válida</span>'}` : `<b>${r.total}</b> ${r.total === 1 ? 'medición' : 'mediciones'}`}</p><p class="camp-plazo ${entrega ? 'ok' : d < 0 ? 'tarde' : d <= 3 ? 'pronto' : ''}">${plazo}</p></div>
    ${total ? `<div class="cft-regla"><i class="f" style="width:${Math.min(100, Math.round(van * 100 / total))}%"></i></div>` : ''}</div>`;
  const s = c.casos.length ? sigueAhora(a, c, hoy) : null;
  // En el celular, fuera de la primera pestaña queda en un renglón que se toca, para que la lista no baje (menos la que marca la entrega)
  const corta = s && !primera && !s.fn.startsWith('marcar');
  return cabezaCaso({ titulo: c.nombre, sub: `${esc(c.area)}, ${entrega ? `entregada el ${fmtDate(entrega.fecha)}` : `se entrega el ${fmtDate(c.fechaEntrega)}`}`, plazo: barra, sigue: !!s,
    mas: `<details class="ctl-reportes camp-mas"><summary title="Más de esta campaña" aria-label="Más de esta campaña">⋯</summary><div class="ctl-reportes-menu"><p>${detalle.join('<br>')}</p>${accion}</div></details>` })
    + (s ? `<section class="cft-sigue ${corta ? 'corta' : ''}"><small>Sigue ahora</small><h2>${esc(s.titulo)}</h2>${s.detalle ? `<p>${esc(s.detalle)}</p>` : ''}<div class="sigue-bot"><button type="button" class="inst-prim" onclick="${s.fn}">${s.boton}</button></div></section>` : '');
}

// Las etapas en el orden de la barra: [clave, nombre de una, de varias, color, ícono]
const ETAPA = [['en_campo', 'En campo', 'En campo', 'campo', 'antena'], ['programada', 'Programada', 'Programadas', 'instalar', 'calendario'], ['descarga_pendiente', 'Por descargar', 'Por descargar', 'revisar', 'descargar'], ['retirada', 'Retirada', 'Retiradas', 'dentro', 'check']];
// Pestaña Mediciones: las instalaciones registradas en la app con códigos de la campaña
function renderMediciones(c, hoy) {
  const r = c.resumen; const filtro = r[state.medFiltro] ? state.medFiltro : 'todos'; const deCodigo = new Map(c.casos.map(x => [x.codigo || x.codigoEnte, x])); const total = c.registros.length;
  if (!total) return barraCampana(c) + vacio('instalaciones', 'Todavía no hay instalaciones registradas con códigos de esta campaña.');
  // Primero lo que está en campo, por día de retiro (los atrasados arriba); lo demás, por código
  const orden = x => { const e = etapaInstalacion(x, hoy); return `${ETAPA.findIndex(([k]) => k === e)}${e === 'en_campo' ? x.fechaRetiro || '9' : ''}${x.caso || ''}`; };
  const filas = [...c.registros].sort((x, y) => orden(x).localeCompare(orden(y)))
    .filter(x => (filtro === 'todos' || etapaInstalacion(x, hoy) === filtro) && coincide(x.caso, x.idUsuario, x.lugar, x.serie, x.direccion, deCodigo.get(x.caso)?.nombre));
  const fin = x => (x.retirado ? x.fechaRetiroReal || x.fechaRetiro : x.fechaRetiro) || ''; const av = (t, sub, tono = 'gris') => `<span class="res-av"><span class="pil ${tono}">${t}</span>${sub ? `<small>${sub}</small>` : ''}</span>`;
  // A la derecha: en campo, cuánto falta para el retiro; retirada, los días que estuvo midiendo
  const avance = (x, e) => { const desde = x.fechaInstalacion; const hasta = fin(x);
    if (e === 'en_campo') return avanceCampo(desde, hasta, hoy); if (e === 'programada') return av('Programada', `se instala ${diaSem(desde)}`);
    if (e === 'descarga_pendiente') return av('Por descargar', hasta && `retirado el ${dia(hasta)}`, 'man e-ojo'); return desde && hasta ? av(cuantos(diasEntre(desde, hasta), 'día', 'días'), `del ${dia(desde)} al ${dia(hasta)}`, 'dis') : av('Retirada', hasta && `el ${dia(hasta)}`, 'dis'); };
  return barraCampana(c) + resumenCampana({ grupos: ETAPA.map(([k, uno, varias, color]) => [k, r[k], r[k] === 1 ? uno : varias, color]), sel: filtro, fn: 'setMedFiltro', total, que: total === 1 ? 'medición' : 'mediciones' })
    + tablaCampana(['Caso', 'Equipo', 'Dirección', 'Instalado', 'Retiro', 'Etapa'], filas.map(x => { const [e, nombre, , color, icono] = ETAPA.find(([k]) => k === etapaInstalacion(x, hoy)); const suyo = deCodigo.get(x.caso); return `<tr onclick="goToInstall(${jsArg(x.id)})">
    ${celdaCaso({ codigo: x.caso || 'Sin caso', nombre: suyo?.nombre || x.lugar }, enLinea([x.serie, suyo?.programa?.fecha && `Fecha ${suyo.programa.fecha}`]), [], circulo(color, icono, nombre))}
    <td class="en-pc">${esc(x.serie) || '—'}</td><td class="en-pc dir">${esc(x.lugar) || '—'}</td><td class="en-pc">${diaSem(x.fechaInstalacion) || '—'}</td><td class="en-pc">${diaSem(fin(x)) || '—'}</td><td class="der">${avance(x, e)}</td></tr>`; }));
}

function renderCampanaDetalle(c, hoy) {
  const a = avanceCampana(c); const pert = avancePerturbaciones(c); const { hechos, total } = a.pre; const resolver = a.mult.porGrupo.por_resolver;
  const sinEquipo = c.casos.filter(x => x.programa?.fecha && !x.programa.equipo && !x.resultado?.medicion && !instalacionDeCaso(x, state.records)).length;
  // Pestañas con lo que les falta. En el celular solo sale el FT; lo demás se ve al entrar a cada una
  const secciones = [
    ['precampana', 'Precampaña', `${hechos} de ${total} pasos`, hechos < total ? 'am' : ''],
    ['casos', 'Casos', a.faltanDatos ? `faltan datos en ${a.faltanDatos}` : '', 'am'],
    ['multiplicadores', 'Multiplicadores', resolver ? `${resolver} por resolver` : '', 'am'],
    ['fechas', 'Fechas', a.sinFecha ? `${a.sinFecha} sin fecha` : sinEquipo ? `${sinEquipo === 1 ? 'falta 1 equipo' : `faltan ${sinEquipo} equipos`}` : '', 'am'],
    ['resultados', 'Resultados', a.ft.length ? `${a.ft.length} FT` : '', 'ro'],
    ...(pert ? [['perturbaciones', 'DA y DF', pert, '']] : []),
    ['mediciones', 'Mediciones', '', ''],
  ].filter(([k]) => (c.casos.length || k === 'mediciones') && !(a.bt && (k === 'precampana' || k === 'multiplicadores')));
  const vista = secciones.some(([k]) => k === state.campanaVista) ? state.campanaVista : secciones[0][0];
  let html = '<div class="content camp">' + cabezaCampana(c, a, hoy, vista === secciones[0][0]);
  if (secciones.length > 1) html += `<div class="pasos-tabs" role="tablist" aria-label="Partes de la campaña">${secciones.map(([k, t, s, tono]) => `<button role="tab" aria-selected="${vista === k}" class="paso-tab ${vista === k ? 'active' : ''}" onclick="setCampanaVista(${jsArg(k)})">${t}${s ? ` <small class="${tono} ${tono === 'ro' ? '' : 'en-pc'}">${s}</small>` : ''}</button>`).join('')}</div>`;
  html += { precampana: renderPrecampana, casos: renderCasosCampana, multiplicadores: renderMultiplicadores, fechas: renderFechas, resultados: renderResultados, perturbaciones: renderPerturbaciones, mediciones: renderMediciones }[vista](c, hoy);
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
