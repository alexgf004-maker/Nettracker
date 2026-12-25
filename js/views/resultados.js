// Pestaña Resultados de una campaña (cuadro resumen) y su editor
import { ordenarCasos } from '../domain/listados.js';
import { aSubirDe, corteSubida, instalacionDeCaso, margenCR, MEDICION, obligatoriosDe, resultadoCaso, resumenResultados, situacionCaso, subidaPerturbaciones } from '../domain/resultados.js';
import { agruparCampanas, flujoBT, hoyLocal } from '../domain/trabajo.js';
import { casosFT, DIAS_SOLUCION_FT, faltaAviso, llevaAviso, perturbacionesFT } from '../domain/ft.js';
import { state } from '../state.js';
import { hayTXTEnMemoria, recalculablesBT, txtEnMemoriaDe } from '../actions/resultados.js';
import { registrosTXT, voltajeBajo } from '../domain/recorte.js';
import { digitoInstalacion, INSTALACIONES_BT } from '../domain/analisis-bt.js';
import { nivelDeAlimentador, UMBRAL_FT } from '../domain/analisis.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const CLASE_SITUACION = { sin_instalar: 'tag-gris', sin_medir: 'tag-gris', en_campo: 'tag-azul', descarga: 'tag-amarillo', descargado: 'tag-verde' };

// Lo que falta para completar los CR obligatorios y cuántos de los que quedan pueden fallar todavía
function textoFaltanCR({ faltan, quedan, margen }) {
  const f = faltan === 1 ? 'Falta 1 CR válida' : `Faltan ${faltan} CR válidas`; if (!quedan) return `${f} y <b class="txt-rojo">ya no quedan por medir</b>`;
  return `${f} y ${quedan === 1 ? 'queda 1' : `quedan ${quedan}`} por medir o analizar: ${margen < 0 ? '<b class="txt-rojo">no alcanzan</b>' : margen ? `${margen === 1 ? 'puede fallar 1' : `pueden fallar hasta ${margen}`}` : 'no puede fallar ninguna'}`;
}

export function filasResultados(c) {
  const hoy = hoyLocal();
  return ordenarCasos(c.casos).map(caso => {
    const inst = instalacionDeCaso(caso, state.records);
    return { caso, inst, situacion: situacionCaso(caso, inst, hoy), resultado: resultadoCaso(caso, inst) };
  });
}

const tagMedicion = r => ({
  valida: '<span class="tg verde"><i class="ic ic-check"></i> Válida</span>',
  fallida: '<span class="tg rojo"><i class="ic ic-x"></i> Fallida</span>',
  revisar: '<span class="tg ambar"><i class="ic ic-alerta"></i> Por revisar</span>',
  no_medida: '<span class="tg gris">No medida</span>',
}[r.medicion] || '');

const esFT = r => r.medicion === 'valida' && r.tolerancia === 'fuera';
const FILTRO_RES = {
  todos: () => true,
  valida: f => f.resultado.medicion === 'valida',
  ft: f => esFT(f.resultado),
  fallida: f => f.resultado.medicion === 'fallida',
  revisar: f => f.resultado.medicion === 'revisar',
  pendiente: f => !f.resultado.medicion && f.situacion.clave !== 'sin_medir',
};

// Resultado anotado a mano (sin TXT): quién y cuándo, y el fallo de la descarga si lo hubo (así no queda "Fallida" sin más)
const manual = (res = {}, r) => `<small class="txt-gris">Anotado a mano${res.por ? ` por ${esc(res.por)}` : ''}${res.fecha ? ` el ${fmtDate(res.fecha)}` : ''}${!r.nota && !r.falloDescarga ? ' · sin nota ni TXT analizado' : ''}</small>${r.falloDescarga ? `<small class="txt-ambar">Al descargar: ${esc(r.falloDescarga)}</small>` : ''}`;

// Bloque rojo con los casos fuera de tolerancia: se penalizan, hay que avisar y remedir en 90 días
function bloqueFT(c, hoy) {
  const lista = casosFT({ [c.clave]: state.campanas?.[c.clave] }, state.records, hoy);
  // Perturbaciones FT en tensión: solo se informa (no se avisa a DELSUR ni se remide)
  const pert = perturbacionesFT(state.campanas?.[c.clave]);
  const noSuben = casosFT({ [c.clave]: state.campanas?.[c.clave] }, state.records, hoy, { noSuben: true });
  const infoNoSuben = noSuben.length ? `<div class="aviso aviso-azul ft-info-nosube"><i class="ic ic-info"></i><div><b>${noSuben.length} ${noSuben.length === 1 ? 'CR fuera de tolerancia no se sube' : 'CR fuera de tolerancia no se suben'} al sistema</b> (quedan después de la medición hasta la que se sube; no llevan seguimiento FT): ${noSuben.map(x => `${esc(x.codigo)}${x.caso.resultado?.febNoPer !== undefined ? ` (${esc(x.caso.resultado.febNoPer)} %)` : ''}`).join(', ')}</div></div>` : '';
  const info = infoNoSuben + (pert.length ? `<div class="aviso aviso-azul ft-info-pert"><i class="ic ic-info"></i><div><b>${pert.length} ${pert.length === 1 ? 'perturbación salió' : 'perturbaciones salieron'} fuera de tolerancia en tensión</b> (solo informativo, no lleva seguimiento FT): ${pert.map(x => `${esc(x.codigo)}${x.caso.resultado?.febNoPer !== undefined ? ` (${esc(x.caso.resultado.febNoPer)} %)` : ''}`).join(', ')}</div></div>` : '');
  if (!lista.length) return info;
  const sinAviso = lista.filter(x => faltaAviso(x) && !x.cerrado).length;
  let html = '<div class="ft-bloque">';
  html += `<div class="ft-head"><div class="ft-head-ic"><i class="ic ic-sirena"></i></div><div class="ft-head-tx">
    <div class="ft-head-t">${lista.length} ${lista.length === 1 ? 'caso fuera de tolerancia' : 'casos fuera de tolerancia'}</div>
    <div class="ft-head-s">Se penalizan. ${llevaAviso(c) ? 'Avisa a DELSUR de inmediato y normaliza' : 'Normaliza cada caso'} con una remedición antes de ${DIAS_SOLUCION_FT} días desde la instalación.</div></div>
    ${sinAviso ? `<span class="pil roj">${sinAviso} sin avisar</span>` : ''}</div>`;
  lista.forEach(x => {
    const pct = x.dias === null ? 0 : Math.min(100, Math.round(x.dias * 100 / DIAS_SOLUCION_FT));
    const feb = x.caso.resultado?.febNoPer;
    html += `<div class="ft-item" onclick="abrirFT(${jsArg(c.clave)}, ${jsArg(x.id)})">
      <div class="ft-pct">${feb === undefined || feb === '' ? '—' : esc(feb) + '%'}<small>FebNoPer</small></div>
      <div class="ft-info"><b>${esc(x.codigo)}</b><div class="n">${esc(x.caso.nombre)}</div>${x.caso.direccion || x.caso.direccionEnte ? `<div class="ft-dir"><i class="ic ic-mapa"></i> ${esc(x.caso.direccion || x.caso.direccionEnte)}</div>` : ''}
        <div class="tags">${x.cerrado ? '<span class="tg verde"><i class="ic ic-check"></i> Normalizado</span>' : !llevaAviso(x) ? '' : x.ft.aviso ? `<span class="tg verde"><i class="ic ic-correo"></i> Avisado ${fmtDate(x.ft.aviso.fecha)}</span>` : '<span class="tg rojo"><i class="ic ic-correo"></i> Falta avisar a DELSUR</span>'}
          ${x.limite ? `<span class="tg ${x.vencido ? 'rojo' : 'gris'}"><i class="ic ic-reloj"></i> ${x.vencido ? 'Plazo vencido' : `Día ${x.dias} de ${DIAS_SOLUCION_FT} · hasta ${fmtDate(x.limite)}`}</span>${x.inicioTXT ? `<span class="tg gris" title="Sin instalación registrada: se cuenta desde que empieza el TXT">Desde el TXT (${fmtDate(x.inicio)})</span>` : ''}` : '<span class="tg gris">Sin instalación registrada</span>'}</div>
        ${x.limite && !x.cerrado ? `<div class="ft-dias"><i class="${x.vencido || pct >= 80 ? 'mal' : ''}" style="width:${pct}%"></i></div>` : ''}</div>
      ${x.caso.resultado?.graficas ? `<button class="b b-g" onclick="event.stopPropagation(); verGraficas(${jsArg(c.clave)}, ${jsArg(x.id)})"><i class="ic ic-grafica"></i> Gráficas</button>` : ''}
      <i class="ic ic-chevron-right" style="color:var(--text3)"></i></div>`;
  });
  html += '<div class="ft-pie"><button class="b b-g" onclick="switchTab(\'ft\')"><i class="ic ic-ft"></i> Ir a Seguimiento FT</button></div>';
  return html + '</div>' + info;
}

export function renderResultados(c) {
  const hoy = hoyLocal();
  const filas = filasResultados(c);
  const n = resumenResultados(filas);
  // La lista va por tipo de caso (CR, DA o DF) para no mezclarlos; las DA/DF del mes de MT y BT tienen su pestaña
  const tipos = ['CR', 'DA', 'DF'].filter(t => filas.some(f => f.caso.tipo === t));
  const tipo = tipos.includes(state.resultadosTipo) ? state.resultadosTipo : tipos[0];
  const delTipo = filas.filter(f => f.caso.tipo === tipo);
  const nt = resumenResultados(delTipo);
  const filtro = FILTRO_RES[state.resultadosFiltro] ? state.resultadosFiltro : 'todos';
  const visibles = delTipo.filter(FILTRO_RES[filtro]);
  let html = bloqueFT(c, hoy);

  // Analizar y recalcular quedan fijos arriba al bajar por la lista (con 100 casos no hay que volver a subir)
  html += `<div class="barra-acciones res-fija">
    <label class="b b-p"><i class="ic ic-subir"></i> Analizar TXT<input type="file" accept=".txt" data-recibe="medicion" data-clave="${esc(c.clave)}" multiple hidden onchange="analizarTXT(${jsArg(c.clave)}, this.files); this.value=''"></label>
    ${hayTXTEnMemoria(c.clave) || recalculablesBT(c.clave).length ? `<button class="b b-g" aria-label="Recalcular con los datos actuales" title="Recalcular con los datos actuales" onclick="recalcularTXT(${jsArg(c.clave)})"><i class="ic ic-repetir"></i> Recalcular</button>` : ''}
    <label class="b b-g" title="Corregir TXT para DELSUR: pasa los TXT a comas y quita las columnas repetidas"><i class="ic ic-archivo-editar"></i> Corregir TXT<input type="file" accept=".txt" data-encima multiple hidden onchange="corregirArchivosTXT(this.files); this.value=''"></label>
    <button class="b b-g" onclick="abrirPlanillasContratista(${jsArg(c.clave)})" title="Excel del contratista: horas contra los TXT, energía y datos para DELSUR"><i class="ic ic-clipboard"></i> Planillas del contratista</button>
  </div>`;

  // 1. Resumen y acciones
  html += '<div class="bloque">';
  html += '<div class="bloque-head"><div class="bloque-titulo">Resultados de la campaña</div></div>';
  const obligatorios = obligatoriosDe(state.campanas?.[c.clave], c.area);
  const corte = obligatorios ? corteSubida(filas, obligatorios) : null;
  if (obligatorios) {
    const ok = n.crValidas >= obligatorios;
    // Lo de abajo del título: hasta cuál se sube (o cuántas faltan) y cuántas no se medirán, separados por un solo punto
    const detalle = [corte.codigo ? `<b class="txt-corte">Se sube al sistema hasta ${esc(corte.codigo)}</b>` : textoFaltanCR(margenCR(filas, obligatorios)), n.sinMedir ? `${n.sinMedir} no se medirán` : ''].filter(Boolean).join(' · ');
    // Con más válidas que las obligatorias: se cuentan las obligatorias y aparte las de más (no se suben)
    const demas = Math.max(0, n.crValidas - obligatorios);
    html += `<div class="meta ${ok ? 'ok' : ''}"><div class="meta-tx">CR obligatorios con medición válida<small>${detalle}</small></div>
      <div class="meta-barra"><i style="width:${Math.min(100, Math.round(n.crValidas * 100 / obligatorios))}%"></i></div><div class="meta-num">${Math.min(n.crValidas, obligatorios)}<small> / ${obligatorios}</small>${demas ? `<small class="meta-demas">+${demas} de más</small>` : ''}</div></div>`;
  }
  html += `<div class="barra-acciones">
    <button class="b b-g" onclick="exportarCuadroResumen(${jsArg(c.clave)})"><i class="ic ic-excel"></i> Exportar cuadro resumen</button>
    <button class="b b-g" onclick="exportarAnalisis(${jsArg(c.clave)})"><i class="ic ic-grafica"></i> Exportar análisis (Resumen de la macro)</button>
  </div>`;
  html += flujoBT(c.area)
    ? `<details class="ayuda"><summary><i class="ic ic-ayuda"></i> ¿Cómo se calculan?</summary><p>Sube los TXT de ECAMEC (el nombre del archivo es el código del caso): se validan y se calcula el FebNoPer como en la macro de BT, sobre 120 V con ±7 % urbano y ±8 % rural, usando el tipo de instalación y la urbanidad del control de puntos. Más de ${UMBRAL_FT * 100} % es fuera de tolerancia. Las advertencias quedan "por revisar" (fases que no coinciden con el tipo de instalación, columnas o un dato que falta): corrige el dato del caso y recalcula. También se puede anotar el resultado a mano tocando el caso.</p></details>`
    : `<details class="ayuda"><summary><i class="ic ic-ayuda"></i> ¿Cómo se calculan?</summary><p>Sube los TXT de ECAMEC (el nombre del archivo es el código del caso): se validan y se calcula el FebNoPer como en la macro. Más de ${UMBRAL_FT * 100} % es fuera de tolerancia. Las advertencias quedan "por revisar": corrige el dato del caso (suele ser el nivel de tensión) y recalcula. También se puede anotar el resultado a mano tocando el caso.</p></details>`;
  html += '</div>';

  // 2. Casos del tipo elegido, con sus filtros por resultado
  html += '<div class="bloque res-casos">';
  html += `<div class="bloque-head"><div class="bloque-titulo">Casos</div>${tipos.length > 1 ? `<div class="segmento">${tipos.map(t => `<button class="${t === tipo ? 'active' : ''}" onclick="setResultadosTipo(${jsArg(t)})">${t} <b>${filas.filter(f => f.caso.tipo === t).length}</b></button>`).join('')}</div>` : ''}</div>`;
  const tile = (k, v, l, clase, icono = '') => `<button class="tile ${clase} ${filtro === k ? 'sel' : ''} ${v ? '' : 'vacio'}" onclick="setResultadosFiltro(${jsArg(filtro === k ? 'todos' : k)})">${icono ? `<i class="ic ic-${icono}"></i>` : ''}<span class="v">${v}</span><span class="l">${l}</span></button>`;
  html += '<div class="tiles resumen-estado-lista">'
    + tile('valida', nt.valida, 'Válidas', 't-verde', 'check')
    + (tipo === 'CR' ? tile('ft', nt.ft, 'Fuera de tolerancia', nt.ft ? 't-rojo pulso' : 't-gris', 'sirena') : '')
    + tile('fallida', nt.fallida, 'Fallidas', 't-morado', 'x')
    + tile('revisar', nt.revisar, 'Por revisar', 't-ambar', 'alerta')
    + tile('pendiente', nt.pendiente, 'Sin resultado', 't-azul', 'reloj') + '</div>';
  if (filtro !== 'todos') html += `<div class="filtros"><span class="pildora active">${{ valida: 'Válidas', ft: 'Fuera de tolerancia', fallida: 'Fallidas', revisar: 'Por revisar', pendiente: 'Sin resultado' }[filtro]} <b>${visibles.length}</b></span><button class="b b-l" onclick="setResultadosFiltro('todos')">Ver todos</button></div>`;
  html += '</div>';

  html += '<div class="tabla-caja"><div class="tabla-scroll"><table class="tabla-r tabla-casos"><thead><tr><th>Código</th><th>Situación</th><th>Instalación</th><th>Resultado</th><th>FebNoPer</th></tr></thead><tbody>';
  // Después del corte, los CR ya no se suben al sistema
  let pasoCorte = false;
  const despuesDelCorte = new Set();
  filas.forEach(f => { if (pasoCorte && f.caso.tipo === 'CR') despuesDelCorte.add(f.caso.id); if (corte?.codigo && (f.caso.codigo || f.caso.codigoEnte) === corte.codigo) pasoCorte = true; });
  visibles.forEach(({ caso, inst, situacion, resultado: r }) => {
    const ft = esFT(r);
    const esCorte = corte?.codigo && (caso.codigo || caso.codigoEnte) === corte.codigo;
    const noSube = despuesDelCorte.has(caso.id);
    html += `<tr class="${ft ? 'fila-ft' : ''} ${esCorte ? 'fila-corte' : ''} ${noSube ? 'fila-no-sube' : ''}" onclick="abrirResultado(${jsArg(c.clave)}, ${jsArg(caso.id)})">
      <td class="cod"><b>${esc(caso.codigo || caso.codigoEnte)}</b><small>${esc(caso.nombre)}</small>${esCorte ? '<span class="tg azul tg-corte"><i class="ic ic-bandera"></i> Hasta aquí se sube</span>' : ''}${noSube ? '<small>No se sube</small>' : ''}</td>
      <td data-l="Situación"><span class="tag ${CLASE_SITUACION[situacion.clave]}">${esc(situacion.texto)}</span></td>
      <td data-l="Instalación" class="${inst ? '' : 'vacio-m'}">${inst ? `${fmtDate(inst.fechaInstalacion)}<small>${esc(inst.serie)}${inst.fechaRetiroReal ? ' · retiro ' + fmtDate(inst.fechaRetiroReal) : ''}</small>` : '—'}</td>
      <td data-l="Resultado">${r.medicion ? `${ft ? '<span class="tg ft"><i class="ic ic-sirena"></i> Fuera de tolerancia</span>' : r.medicion === 'valida' && r.tolerancia === 'dentro' ? '<span class="tg verde"><i class="ic ic-check"></i> Dentro de tolerancia</span>' : tagMedicion(r)}${r.analisis ? `<small>${esc(r.analisis.detalle)}</small>${r.analisis.avisoFormato ? `<small class="txt-rojo">${esc(r.analisis.avisoFormato)}</small>` : ''}` : ''}${r.nota ? `<small>${esc(r.nota)}</small>` : ''}${!r.analisis ? manual(caso.resultado, r) : ''}` : situacion.clave === 'sin_medir' ? '<span class="tg gris">No medida</span>' : `<span class="falta">${situacion.clave === 'descargado' ? 'Falta analizar el TXT' : 'Pendiente'}</span>${r.falloDescarga ? `<small class="txt-ambar">Al descargar: ${esc(r.falloDescarga)}</small>` : ''}`}</td>
      <td data-l="FebNoPer" class="num">${r.febNoPer === '' ? '—' : `<span class="${ft ? 'ft-valor' : ''}">${esc(r.febNoPer)} %</span>`}${caso.resultado?.graficas ? `<button class="b-graf" title="Ver gráficas de voltaje y corriente" onclick="event.stopPropagation(); verGraficas(${jsArg(c.clave)}, ${jsArg(caso.id)})"><i class="ic ic-grafica"></i></button>` : ''}</td>
    </tr>`;
  });
  if (!visibles.length) html += '<tr><td colspan="5" class="vacia">No hay casos con ese filtro</td></tr>';
  return html + '</tbody></table></div></div>';
}

// ── DA y DF del mes (MT y BT juntas) ──

// Filas DA/DF de las campañas del mismo mes de todas las áreas, cada una con su área y su campaña
export function filasPerturbacionesMes(c) {
  return agruparCampanas(state.records, hoyLocal(), state.campanas)
    .filter(x => x.anio === c.anio && x.mes === c.mes && x.casos.length)
    .flatMap(x => filasResultados(x).filter(f => f.caso.tipo === 'DA' || f.caso.tipo === 'DF').map(f => ({ ...f, area: x.area, clave: x.clave })));
}

const AREA_CORTA = a => String(a || '').replace('CPT ', '');
const TAG_SUBIDA = {
  sube: '<span class="tg verde"><i class="ic ic-check"></i> Se sube</span>',
  pendiente: '<span class="tg azul"><i class="ic ic-reloj"></i> Pendiente</span>',
  no_entra: '<span class="tg morado"><i class="ic ic-x"></i> No entra</span>',
  no_sube: '<span class="tg gris">No se sube</span>',
};

// Pestaña "DA y DF": las perturbaciones del mes de MT y BT juntas y cuáles se suben
export function renderPerturbaciones(c) {
  const todas = filasPerturbacionesMes(c);
  if (!todas.length) return '<div class="empty"><div class="empty-text">No hay DA ni DF este mes.</div></div>';
  let html = '<div class="bloque bloque-pert">';
  html += `<div class="bloque-head"><div class="bloque-titulo">DA y DF del mes · MT y BT</div></div>`;
  const nDA = aSubirDe(state.campanas, c, 'DA'); const nDF = aSubirDe(state.campanas, c, 'DF');
  html += `<details class="ayuda"><summary><i class="ic ic-ayuda"></i> ¿Cómo se reparten?</summary><p>Las DA y DF del mes de MT y BT van juntas. Se suben ${nDA === nDF ? nDA : `${nDA} DA y ${nDF} DF`} (lo que dice el listado del ente; si no lo trae, 9): en orden de código, las primeras válidas, sin importar el área. Si una sale fallida o no se mide, entra la siguiente, si la hay.</p></details>`;
  ['DA', 'DF'].forEach(tipo => {
    const filas = todas.filter(f => f.caso.tipo === tipo);
    if (!filas.length) return;
    const PERTURBACIONES_A_SUBIR = aSubirDe(state.campanas, c, tipo);
    const s = subidaPerturbaciones(filas, PERTURBACIONES_A_SUBIR);
    const areas = Object.entries(s.porArea).sort(([a], [b]) => a.localeCompare(b));
    const pie = s.corte
      ? `<b class="txt-corte">Se sube hasta ${esc(s.corte)}</b>`
      : `${s.faltan === 1 ? 'Falta 1 válida' : `Faltan ${s.faltan} válidas`}${s.proyectado ? ` · si las pendientes salen válidas, se sube hasta ${esc(s.proyectado)}` : ' · no alcanzan las que quedan'}`;
    html += `<div class="pert-tipo"><div class="meta ${s.corte ? 'ok' : ''}"><div class="meta-tx">${tipo === 'DA' ? 'Armónicos (DA)' : 'Flicker (DF)'}: ${s.validas >= PERTURBACIONES_A_SUBIR ? PERTURBACIONES_A_SUBIR : s.validas} de ${PERTURBACIONES_A_SUBIR} válidas
      <small>${pie}</small><small>${areas.map(([a, x]) => `${esc(AREA_CORTA(a))} sube ${x.sube}${x.pendiente ? ` · ${x.pendiente} ${x.pendiente === 1 ? 'pendiente' : 'pendientes'}` : ''} (${x.total} en el listado)`).join(' · ')}</small></div>
      <div class="meta-barra"><i style="width:${Math.min(100, Math.round(s.validas * 100 / PERTURBACIONES_A_SUBIR))}%"></i></div><div class="meta-num">${Math.min(s.validas, PERTURBACIONES_A_SUBIR)}<small> / ${PERTURBACIONES_A_SUBIR}</small></div></div>`;
    html += '<div class="tabla-caja"><div class="tabla-scroll"><table class="tabla-r tabla-casos tabla-pert"><thead><tr><th>Código</th><th>Área</th><th>Equipo</th><th>Situación</th><th>Subida</th></tr></thead><tbody>';
    s.filas.forEach((f, i) => {
      const cod = f.caso.codigo || f.caso.codigoEnte;
      const est = s.estado[cod];
      const propia = f.area === c.area;
      const marca = cod === s.corte ? '<span class="tg azul tg-corte"><i class="ic ic-bandera"></i> Hasta aquí se sube</span>' : !s.corte && cod === s.proyectado ? '<span class="tg ambar tg-corte">Hasta aquí si las pendientes salen válidas</span>' : '';
      const equipo = f.inst?.serie || f.caso.programa?.equipo || '';
      html += `<tr class="${propia ? '' : 'fila-otra-area'} ${cod === s.corte ? 'fila-corte' : ''} ${est === 'no_sube' ? 'fila-no-sube' : ''}" onclick="abrirResultado(${jsArg(f.clave)}, ${jsArg(f.caso.id)})">
        <td class="cod"><b><span class="pert-n">${i + 1}</span> ${esc(cod)}</b><small>${esc(f.caso.nombre)}</small>${marca}</td>
        <td data-l="Área"><span class="tg ${propia ? 'azul' : 'gris'}">${esc(AREA_CORTA(f.area))}</span></td>
        <td data-l="Equipo" class="${equipo ? 'num' : 'vacio-m'}">${esc(equipo) || '—'}</td>
        <td data-l="Situación">${f.resultado.medicion ? tagMedicion(f.resultado) : `<span class="tag ${CLASE_SITUACION[f.situacion.clave]}">${esc(f.situacion.texto)}</span>`}</td>
        <td data-l="Subida">${TAG_SUBIDA[est] || ''}</td>
      </tr>`;
    });
    html += '</tbody></table></div></div></div>';
  });
  return html + '</div>';
}

export function renderResultadoModal() {
  const { clave, id } = state.resultadoEdit;
  const caso = state.campanas?.[clave]?.casos?.[id] || {};
  const f = state.resultadoForm;
  const seg = (k, opciones) => `<div class="segmento segmento-ancho">${Object.entries(opciones).map(([v, label]) => `<button class="${f[k] === v ? 'active' : ''}" onclick="setResultadoOpcion(${jsArg(k)}, ${jsArg(v)})">${label}</button>`).join('')}</div>`;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(caso.codigo || caso.codigoEnte)}</div><div class="page-sub">${esc(caso.nombre)}</div></div><button class="modal-cerrar" onclick="cerrarResultado()" title="Cerrar">✕</button></div>`;
  const g = state.campanas?.[clave] || {};
  if (flujoBT(g.area)) {
    // Instalación verificada en campo: corrige el dato del caso (y de las DA/DF del usuario) y recalcula al momento
    const dig = digitoInstalacion(caso.tipoInstalacion);
    html += `<div class="field"><label>Instalación verificada en campo</label><div class="segmento segmento-ancho">${Object.entries(INSTALACIONES_BT).map(([d, t]) => `<button class="${Number(d) === dig ? 'active' : ''}" onclick="corregirInstalacionBT(${jsArg(clave)}, ${jsArg(id)}, ${d}).then(cerrarResultado)">${esc(t.charAt(0) + t.slice(1).toLowerCase())}</button>`).join('')}</div>
      <small class="page-sub">${caso.resultado?.origen === 'txt' ? 'Al cambiarla se recalcula la medición sin volver a subir el TXT.' : 'Se usa al analizar el TXT.'}${caso.tipoInstalacion ? ` Ahora: ${esc(caso.tipoInstalacion)}${caso.manual?.tipoInstalacion ? ' (corregida en campo)' : ' (control de puntos)'}.` : ''}</small></div>`;
  }
  if (!flujoBT(g.area)) {
    // Alimentador y urbanidad: si están mal la medición sale 100 % FT o fallida; se corrigen aquí y se recalcula al momento
    const a = caso.resultado?.origen === 'txt' ? caso.resultado.analisis : null;
    const nivel = nivelDeAlimentador(caso.alimentador);
    html += `<div class="res-red"><div class="res-red-campos">
      <div class="field"><label>Alimentador</label><div class="res-alim"><input id="res-alimentador" value="${esc(caso.alimentador)}" placeholder="AL091-23000" onkeydown="if (event.key === 'Enter') this.nextElementSibling.click()"><button class="b b-p" onclick="corregirDatoMedicion(${jsArg(clave)}, ${jsArg(id)}, 'alimentador', document.getElementById('res-alimentador').value).then(cerrarResultado)">Corregir</button></div></div>
      <div class="field"><label>Urbanidad</label><div class="segmento segmento-ancho">${['U', 'R'].map(u => `<button class="${caso.urbanidad === u ? 'active' : ''}" onclick="corregirDatoMedicion(${jsArg(clave)}, ${jsArg(id)}, 'urbanidad', ${jsArg(u)}).then(cerrarResultado)">${u === 'U' ? 'Urbano' : 'Rural'}</button>`).join('')}</div></div></div>
      <small class="page-sub">${nivel ? `Nivel de tensión: ${nivel} V. ` : 'Sin nivel de tensión: falta el alimentador (p. ej. AL091-23000). '}${a ? `Ahora: ${esc(a.estado === 'VALIDA' ? (typeof a.febNoPer === 'number' ? `válida, FebNoPer ${(a.febNoPer * 100).toFixed(2)} %` : 'válida') : a.estado === 'FALLIDA' ? 'fallida' : 'por revisar')}. Al corregirlo se recalcula sin volver a subir el TXT.` : 'Se usa al analizar el TXT.'}</small></div>`;
  }
  html += `<div class="field"><label>Medición</label>${seg('medicion', MEDICION)}</div>`;
  if (f.medicion === 'valida') {
    html += `<div class="field"><label>Tolerancia</label>${seg('tolerancia', { dentro: 'Dentro', fuera: 'Fuera (FT)' })}</div>`;
    html += `<div class="field"><label>FebNoPer (%)</label><input id="res-febNoPer" inputmode="decimal" value="${esc(f.febNoPer)}" oninput="setResultadoField('febNoPer', this.value)"></div>`;
  }
  html += `<div class="field"><label>Observaciones</label><input id="res-nota" value="${esc(f.nota)}" oninput="setResultadoField('nota', this.value)" placeholder="Por qué falló, situación final, etc."></div>`;
  if (caso.resultado?.graficas) html += `<button class="btn btn-secondary" onclick="cerrarResultado(); verGraficas(${jsArg(clave)}, ${jsArg(id)})"><i class="ic ic-grafica"></i> Ver gráficas de voltaje y corriente</button>`;
  html += '<button class="btn btn-primary" onclick="guardarResultado()">Guardar</button>';
  html += '<button class="btn btn-secondary" onclick="cerrarResultado()">Cancelar</button>';
  return html + '</div></div>';
}

// Vista previa del análisis de los TXT
const CLASE_ESTADO = { VALIDA: 'tag-verde', FALLIDA: 'tag-rojo', ADVERTENCIA: 'tag-amarillo' };
const fnp = v => (typeof v === 'number' ? `${(v * 100).toFixed(2)} %` : esc(v));

export function renderAnalisisModal() {
  const imp = state.analisisTXT;
  const n = { VALIDA: 0, FALLIDA: 0, ADVERTENCIA: 0 };
  imp.filas.forEach(f => { n[f.analisis.estado]++; });
  const ft = imp.filas.filter(f => f.resultado.tolerancia === 'fuera').length;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha">';
  html += `<div class="modal-head"><div class="modal-titulo">Análisis de ${imp.filas.length} ${imp.filas.length === 1 ? 'medición' : 'mediciones'}</div><button class="modal-cerrar" onclick="cerrarAnalisis()" title="Cerrar">✕</button></div>`;
  html += `<div class="chips-linea"><span class="tag tag-verde">${cuantos(n.VALIDA, 'válida', 'válidas')}</span><span class="tag tag-rojo">${cuantos(n.FALLIDA, 'fallida', 'fallidas')}</span><span class="tag tag-amarillo">${n.ADVERTENCIA} por revisar</span>${ft ? `<span class="tag tag-rojo">${ft} fuera de tolerancia</span>` : ''}</div>`;
  if (imp.sinCaso.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>Sin caso con ese código (no se guardan): ${imp.sinCaso.map(esc).join(', ')}</div></div>`;
  const manuales = imp.filas.filter(f => f.manual);
  if (manuales.length) html += `<div class="aviso aviso-azul avisos-lista"><i class="ic ic-info"></i><div>Reemplaza el resultado anotado a mano en: ${manuales.map(f => esc(f.codigo)).join(', ')}</div></div>`;
  const bt = flujoBT(state.campanas?.[imp.clave]?.area);
  if (imp.desdeSeries) html += '<div class="aviso aviso-azul"><i class="ic ic-info"></i> Recalculado con los registros guardados de cada medición, sin los TXT.</div>';
  html += `<div class="page-sub" style="margin:6px 0">${bt ? 'Si en campo la instalación es otra, cámbiala en la columna Instalación: se corrige el caso y se recalcula.' : 'Si una medición sale 100 % FT o fallida por el alimentador, corrígelo en la columna Instalación: se corrige el caso y se recalcula.'}</div>`;
  const malos = imp.filas.filter(f => f.analisis.avisoFormato).length;
  if (malos) html += `<div class="aviso aviso-rojo avisos-lista"><i class="ic ic-alerta"></i><div><b>${malos} ${malos === 1 ? 'TXT no tiene' : 'TXT no tienen'} el formato de DELSUR</b> (tabuladores o columnas repetidas). Se analizaron igual; bájalos corregidos para subirlos al sistema.${imp.desdeSeries ? '' : ` <button class="b b-g b-chico" onclick="descargarCorregidosAnalisis()"><i class="ic ic-descargar"></i> Bajar ${malos === 1 ? 'el corregido' : `los ${malos} corregidos`}</button>`}</div></div>`;
  html += '<div class="tabla-wrap"><table class="tabla-r tabla-casos an-txt"><thead><tr><th>Archivo</th><th>Estado</th><th>FebNoPer</th><th>Registros</th><th>Intervalo</th><th>Instalación</th><th>Detalle</th></tr></thead><tbody>';
  imp.filas.forEach(({ id, analisis: a }) => {
    const instalacion = bt
      ? `<select class="sel-instalacion" aria-label="Instalación de ${esc(a.archivo)}" onchange="corregirInstalacionBT(${jsArg(imp.clave)}, ${jsArg(id)}, this.value)">${digitoInstalacion(a.tipoInstalacion) ? '' : '<option value="">—</option>'}${Object.entries(INSTALACIONES_BT).map(([d, t]) => `<option value="${d}" ${Number(d) === digitoInstalacion(a.tipoInstalacion) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><small>${a.nivelTension || '—'} V · ${esc(a.urbanidad || '—')}</small>`
      : `${esc(a.tipoInstalacion)}<input class="sel-instalacion" aria-label="Alimentador de ${esc(a.archivo)}" value="${esc(state.campanas?.[imp.clave]?.casos?.[id]?.alimentador)}" placeholder="Alimentador" onchange="corregirDatoMedicion(${jsArg(imp.clave)}, ${jsArg(id)}, 'alimentador', this.value)"><small>${a.nivelTension || '—'} V · ${esc(a.urbanidad || '—')}</small>`;
    const recorte = a.recorte ? `<small class="txt-recorte">Recortado: ${a.recorte.ini ? `−${a.recorte.ini} al inicio` : ''}${a.recorte.ini && a.recorte.fin ? ', ' : ''}${a.recorte.fin ? `−${a.recorte.fin} al final` : ''}</small>` : '';
    html += `<tr><td class="cod"><b>${esc(a.archivo)}</b>${recorte}${imp.desdeSeries ? '' : `<button class="b b-g b-chico" onclick="abrirRecorte(${jsArg(imp.clave)}, ${jsArg(id)})"><i class="ic ic-archivo-editar"></i> Recortar</button>`}</td><td data-l="Estado"><span class="tag ${CLASE_ESTADO[a.estado]}">${a.estado === 'ADVERTENCIA' ? 'POR REVISAR' : a.estado}</span></td>
      <td data-l="FebNoPer" class="mono ${typeof a.febNoPer === 'number' && a.febNoPer > UMBRAL_FT ? 'txt-rojo' : ''}">${fnp(a.febNoPer)}</td><td data-l="Registros" class="mono">${a.registros}</td><td data-l="Intervalo">${esc(a.intervalo)}</td>
      <td data-l="Instalación" class="inst">${instalacion}</td><td class="col-dir">${esc(a.detalle)}${a.avisoFormato ? `<br><b class="txt-rojo">${esc(a.avisoFormato)}</b>${imp.desdeSeries ? '' : `<br><button class="b b-g b-chico" onclick="descargarTXTCorregido(${jsArg(imp.clave)}, ${jsArg(id)})"><i class="ic ic-descargar"></i> TXT corregido</button>`}` : ''}</td></tr>`;
  });
  html += '</tbody></table></div>';
  // Guardar queda fijo abajo aunque la lista sea larga
  html += `<div class="analisis-pie"><button class="btn btn-primary" ${imp.filas.length ? '' : 'disabled'} onclick="guardarAnalisis()">Guardar resultados</button>`;
  html += '<button class="btn btn-secondary" onclick="cerrarAnalisis()">Cancelar</button></div>';
  return html + '</div></div>';
}

// Aviso mientras se leen o analizan los TXT (el avance se actualiza sin volver a dibujar la página)
export function renderProcesando() {
  const p = state.procesando;
  const pct = Math.round((p.hecho * 100) / (p.total || 1));
  return `<div class="modal-overlay proc-overlay"><div class="proc-caja" id="procesando" role="status" aria-live="polite"><div class="spinner"></div>
    <b>${esc(p.titulo)}…</b><span class="proc-num">${p.hecho} de ${p.total}</span><div class="proc-barra"><i style="width:${pct}%"></i></div><small>Puede tardar unos segundos con muchas mediciones</small></div></div>`;
}

// Recortar registros del TXT: hora y voltajes del inicio y del final para decidir dónde cortar
const cacheRegistros = { texto: null, r: null };
export function renderRecorteModal() {
  const rc = state.recorteTXT;
  const reclamo = rc.origen === 'reclamo';
  const a = reclamo ? { nombre: rc.nombre, texto: rc.texto } : txtEnMemoriaDe(rc.clave, rc.id);
  if (!a) return '';
  const fuente = a.original ?? a.texto;
  if (cacheRegistros.texto !== fuente) Object.assign(cacheRegistros, { texto: fuente, r: registrosTXT(fuente) });
  const r = cacheRegistros.r; const total = r.total;
  const ultimo = total - 1 - rc.fin; const quedan = Math.max(0, total - rc.ini - rc.fin);
  const fecha = f => esc(String(f || '').replace(/:00$/, ''));
  const corta = f => fecha(f).replace(/^(\d+\/\d+)(\/\d{4})/, '$1<span class="solo-ancho">$2</span>'); // en el celular, sin el año
  const v = x => (x === null ? '—' : x < 1000 ? x.toFixed(1) : x.toFixed(1).replace(/(\.\d)$/, '<span class="solo-ancho">$1</span>')); // en el celular, los de MT sin decimales
  const fila = (d, i, tipo) => {
    const quitado = tipo === 'ini' ? i < rc.ini : i > ultimo;
    const aqui = tipo === 'ini' ? i === rc.ini : i === ultimo;
    const accion = aqui ? `<span class="corte-tag">${tipo === 'ini' ? 'Empieza' : 'Termina'}<span class="solo-ancho"> aquí</span></span>`
      : `<button class="b b-g b-chico" aria-label="${tipo === 'ini' ? 'Empezar' : 'Terminar'} aquí" onclick="setRecorte(${jsArg(tipo)}, ${tipo === 'ini' ? i : total - 1 - i})"><span class="solo-ancho">${tipo === 'ini' ? 'Empezar' : 'Terminar'}</span> aquí</button>`;
    return `<tr class="${quitado ? 'quitado' : ''}"><td class="n">${d.n}</td><td class="mono">${corta(d.fecha)}</td>${d.v.map((x, k) => `<td class="${voltajeBajo(x, k, r) ? 'bajo' : ''} ${r.activas[k] ? '' : 'inactiva'}">${v(x)}</td>`).join('')}<td class="acc">${accion}</td></tr>`;
  };
  const tabla = (lista, tipo) => `<table class="tabla-recorte"><thead><tr><th>#</th><th>Fecha y hora</th><th>V1</th><th>V2</th><th>V3</th><th></th></tr></thead><tbody>${lista.map(([d, i]) => fila(d, i, tipo)).join('')}</tbody></table>`;
  // Inicio: los primeros (y hasta donde está el corte); final: los últimos
  const nIni = Math.min(total, Math.max(rc.ver, rc.ini + 3)); const nFin = Math.min(total - nIni, Math.max(rc.ver, rc.fin + 3));
  const ini = r.filas.slice(0, nIni).map((d, i) => [d, i]);
  const fin = r.filas.slice(total - nFin).map((d, j) => [d, total - nFin + j]);
  const primero = r.filas[rc.ini]; const final = r.filas[ultimo];
  let html = '<div class="modal-overlay"><div class="modal hoja recorte-modal">';
  html += `<div class="modal-head"><div class="modal-titulo">Recortar ${esc(a.nombre)}</div><button class="modal-cerrar" onclick="cerrarRecorte()" title="Cerrar">✕</button></div>`;
  html += `<div class="recorte-resumen"><div>TXT completo<b>${total} registros</b>${fecha(r.filas[0]?.fecha)} → ${fecha(r.filas[total - 1]?.fecha)}</div>
    <div class="queda">Queda<b>${quedan} registros</b>${fecha(primero?.fecha)} → ${fecha(final?.fecha)}</div></div>`;
  html += `<div class="recorte-num"><label>Quitar al inicio <input id="rc-ini" type="number" min="0" inputmode="numeric" value="${rc.ini}" onchange="setRecorte('ini', this.value)"></label>
    <label>Quitar al final <input id="rc-fin" type="number" min="0" inputmode="numeric" value="${rc.fin}" onchange="setRecorte('fin', this.value)"></label></div>`;
  html += `<div class="recorte-sec">Inicio del TXT</div>${tabla(ini, 'ini')}`;
  if (nIni + nFin < total) html += `<button class="recorte-mas" onclick="verMasRecorte()">Ver 12 más · faltan ${total - nIni - nFin} registros en medio</button>`;
  if (nFin) html += `<div class="recorte-sec">Final del TXT</div>${tabla(fin, 'fin')}`;
  html += reclamo
    ? `<div class="analisis-pie"><button class="btn btn-primary" onclick="aplicarRecorteTablaReclamo()">Aplicar recorte y recalcular</button>
    <button class="btn btn-secondary" onclick="bajarRecortadoReclamo()">Bajar TXT recortado</button><div class="page-sub">Con el TXT de tensión y el de armónicos se recortan los dos con las mismas fechas.</div></div>`
    : `<div class="analisis-pie"><button class="btn btn-primary" onclick="aplicarRecorte()">Aplicar recorte y recalcular</button>
    <button class="btn btn-secondary" onclick="bajarRecortado()">Bajar TXT recortado para DELSUR</button></div>`;
  return html + '</div></div>';
}
