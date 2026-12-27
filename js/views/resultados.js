// Pestañas Resultados y DA y DF de una campaña, el editor de un resultado y la vista previa del análisis de los TXT
import { contarTipos, ordenarCasos } from '../domain/listados.js';
import { aSubirDe, corteSubida, instalacionDeCaso, margenCR, MEDICION, obligatoriosDe, resultadoCaso, resumenResultados, situacionCaso, subidaPerturbaciones } from '../domain/resultados.js';
import { agruparCampanas, flujoBT, hoyLocal } from '../domain/trabajo.js';
import { casosFT, DIAS_SOLUCION_FT, faltaAviso, llevaAviso } from '../domain/ft.js';
import { state } from '../state.js';
import { hayTXTEnMemoria, recalculablesBT, txtEnMemoriaDe } from '../actions/resultados.js';
import { registrosTXT, voltajeBajo } from '../domain/recorte.js';
import { digitoInstalacion, INSTALACIONES_BT } from '../domain/analisis-bt.js';
import { nivelDeAlimentador, UMBRAL_FT } from '../domain/analisis.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { barraCampana, celdaCaso, coincideCaso, dia, diaSem, enLinea, tablaCampana, tiposDeCaso } from './campana-piezas.js';

const esc = s => escapeHtml(s ?? '');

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

const esFT = r => r.medicion === 'valida' && r.tolerancia === 'fuera';
// En qué va cada caso: [clave, nombre de uno, de varios, ícono]. El orden es el de la barra de arriba
const GRUPOS = [['dentro', 'Dentro', 'Dentro', 'check'], ['ft', 'FT', 'FT', 'alerta'], ['fallida', 'Fallida', 'Fallidas', 'equis'], ['revisar', 'Por revisar', 'Por revisar', 'alerta'], ['analizar', 'Por analizar', 'Por analizar', 'grafica'],
  ['campo', 'En campo', 'En campo', 'antena'], ['instalar', 'Por instalar', 'Por instalar', 'calendario'], ['sin_medir', 'No se mide', 'No se miden', 'menos']];
function grupoDe({ caso, resultado: r, situacion: s, inst }) {
  if (r.medicion === 'valida') return caso.tipo === 'CR' && esFT(r) ? 'ft' : 'dentro'; // las DA y DF cuentan como válidas aunque salgan FT: solo se informan
  if (r.medicion) return r.medicion === 'no_medida' ? 'sin_medir' : r.medicion;
  if (s.clave === 'en_campo') return inst.fechaInstalacion > hoyLocal() ? 'instalar' : 'campo';
  return { sin_medir: 'sin_medir', sin_instalar: 'instalar' }[s.clave] || 'analizar';
}
const TRAZO = { check: 'M5 12.5l4.5 4.5L19 7.5', equis: 'M7 7l10 10M17 7L7 17', alerta: 'M12 5.5v8M12 18.2v.2', menos: 'M6.5 12h11' };
function circulo(f) {
  const g = GRUPOS.find(([k]) => k === grupoDe(f)); const t = f.caso.tipo !== 'CR' && g[0] === 'dentro' ? 'Válida' : g[1];
  return `<span class="res-ic ${g[0]}" role="img" aria-label="${t}" title="${t}">${TRAZO[g[3]] ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${TRAZO[g[3]]}"/></svg>` : `<i class="ic ic-${g[3]}"></i>`}</span>`;
}

// La etiqueta de cada caso: cómo salió o, si todavía no tiene resultado, en qué va
const pil = (tono, texto, titulo = '') => `<span class="pil ${tono}" ${titulo ? `title="${titulo}"` : ''}>${texto}</span>`;
const PIL_SITUACION = { sin_instalar: ['gris', 'Por instalar'], sin_medir: ['gris', 'No se mide'], en_campo: ['cam', 'En campo'], descarga: ['man', 'Por descargar'], descargado: ['man', 'Por analizar'] };
function pilResultado({ resultado: r, situacion: s, inst }) {
  const feb = r.febNoPer === '' ? '' : `${esc(r.febNoPer)} %`;
  if (esFT(r)) return `<b class="camp-feb" title="Fuera de tolerancia">${feb || 'FT'}</b>`;
  if (r.medicion === 'valida') return pil(feb ? 'dis feb' : 'dis', feb || (r.tolerancia === 'dentro' ? 'Dentro' : 'Válida'), r.tolerancia === 'dentro' ? 'Dentro de tolerancia' : 'Medición válida');
  if (r.medicion) return pil({ fallida: 'pre e-no', revisar: 'man e-ojo', no_medida: 'gris' }[r.medicion], MEDICION[r.medicion]);
  if (s.clave === 'en_campo' && inst.fechaInstalacion > hoyLocal()) return pil('gris', 'Programada');
  return pil(...PIL_SITUACION[s.clave]);
}

// Lo de la derecha: el FebNoPer con su distancia al límite; en campo, cuánto falta para el retiro; si no, la etiqueta
const dias = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 864e5);
function avance(f, hoy) {
  const { resultado: r, situacion: s, inst } = f; const n = parseFloat(String(r.febNoPer).replace(',', '.')); const g = grupoDe(f);
  if (r.medicion === 'valida' && !esFT(r) && n >= 0) return `<span class="res-av">${pilResultado(f)}<span class="res-esc"><i style="left:${Math.min(100, n / UMBRAL_FT).toFixed(1)}%"></i></span><small>de ${UMBRAL_FT * 100} %</small></span>`;
  if (r.medicion || s.clave !== 'en_campo') return `<span class="res-av">${pilResultado(f)}</span>`;
  if (g === 'instalar') return `<span class="res-av">${pilResultado(f)}<small>se instala ${diaSem(inst.fechaInstalacion)}</small></span>`;
  if (!inst.fechaRetiro || !inst.fechaInstalacion) return `<span class="res-av">${pilResultado(f)}<small>sin día de retiro</small></span>`;
  const total = Math.max(1, dias(inst.fechaInstalacion, inst.fechaRetiro)); const van = dias(inst.fechaInstalacion, hoy); const faltan = dias(hoy, inst.fechaRetiro);
  const cuando = faltan === 0 ? 'hoy' : faltan === 1 ? 'mañana' : diaSem(inst.fechaRetiro);
  return `<span class="res-av">${pil('cam', `Retiro ${cuando}`)}<span class="res-barra"><i style="width:${Math.min(100, van / total * 100).toFixed(1)}%"></i></span>${faltan < 0 ? `<small class="tarde">atrasado ${cuantos(-faltan, 'día', 'días')}</small>` : `<small>${van ? `día ${van} de ${total}` : 'instalado hoy'}</small>`}</span>`;
}

// Resumen de arriba: cuántos hay de cada uno en una sola barra; los números filtran la lista. El total solo
// sale en la compu: en el celular ya lo dice la pestaña del tipo y así la lista queda más arriba
function resumen(filas, tipo, sel, nota) {
  const n = {}; filas.forEach(f => { const g = grupoDe(f); n[g] = (n[g] || 0) + 1; }); const hay = GRUPOS.filter(([k]) => n[k]); const nombre = ([k, uno, varios]) => (k === 'dentro' && tipo !== 'CR' ? (n[k] === 1 ? 'Válida' : 'Válidas') : n[k] === 1 ? uno : varios);
  return `<section class="res-resumen"><p class="res-total en-pc"><b>${filas.length}</b> ${filas.length === 1 ? 'caso' : 'casos'} ${tipo}</p>
    <div class="res-tira" aria-hidden="true">${hay.map(([k]) => `<i class="${k} ${sel === 'todos' || sel === k ? '' : 'baja'}" style="flex-grow:${n[k]}"></i>`).join('')}</div>
    <div class="res-cont" role="group" aria-label="Filtrar la lista">${hay.map(g => `<button class="${g[0] === sel ? 'sel' : ''}" aria-pressed="${g[0] === sel}" onclick="setResultadosFiltro(${jsArg(g[0] === sel ? 'todos' : g[0])})"><i class="${g[0]}"></i><b>${n[g[0]]}</b> <span>${nombre(g)}</span></button>`).join('')}</div>${sel === 'todos' ? (nota ? `<p class="camp-nota">${nota}</p>` : '') : `<p class="camp-nota res-viendo"><span>Viendo ${n[sel]} de ${filas.length} casos</span><button class="eqf-link" onclick="setResultadosFiltro('todos')">Ver todos</button></p>`}</section>`;
}

// Resultado anotado a mano (sin TXT): quién y cuándo, y el fallo de la descarga si lo hubo (así no queda "Fallida" sin más)
const manual = (res = {}, r) => `Anotado a mano${res.por ? ` por ${esc(res.por)}` : ''}${res.fecha ? ` el ${fmtDate(res.fecha)}` : ''}${!r.nota && !r.falloDescarga ? ', sin nota ni TXT analizado' : ''}`;

// Cómo va el seguimiento de un caso FT: a DELSUR se le avisa (menos en BT) y se normaliza con una remedición en 90 días
function estadoFT(x, c) {
  const plazo = !x.limite ? 'Sin instalación registrada' : x.vencido ? `<b class="txt-rojo">Plazo vencido el ${fmtDate(x.limite)}</b>` : `Día ${x.dias} de ${DIAS_SOLUCION_FT}, hasta el ${fmtDate(x.limite)}`;
  const aviso = !llevaAviso(x) ? '' : faltaAviso(x) ? '<b class="txt-rojo">Falta avisar a DELSUR</b>' : `Avisado el ${dia(x.ft.aviso.fecha)}`;
  const partes = x.cerrado ? ['<b class="txt-verde">Normalizado</b>'] : [aviso, plazo, x.limite && x.inicioTXT ? `se cuenta desde el TXT (${fmtDate(x.inicio)})` : ''].filter(Boolean);
  return `<span class="camp-ft"><span>${partes.map(t => `<span>${t}</span>`).join(' ')}</span><button class="eqf-link" aria-label="Ver en Seguimiento FT" onclick="event.stopPropagation(); abrirFT(${jsArg(c.clave)}, ${jsArg(x.id)})"><span class="en-pc">Ver en </span>Seguimiento<span class="en-pc"> FT</span></button></span>`;
}

// Título del bloque rojo: cuántos son y, si se avisa a DELSUR, a cuántos les falta. Los FT de DA y DF solo se informan
function tituloFT(fts, tipo, deFT) {
  if (tipo !== 'CR') return `<i class="ic ic-info"></i><b>${fts.length} ${tipo} fuera de tolerancia</b><small>Solo informativo</small>`;
  const sinAviso = fts.map(f => deFT.get(f.caso.id)).filter(x => x && !x.cerrado && faltaAviso(x)).length;
  return `<i class="ic ic-sirena"></i><b>${cuantos(fts.length, 'caso fuera de tolerancia', 'casos fuera de tolerancia')}</b>${sinAviso ? `<span class="pil">${sinAviso} sin avisar</span>` : ''}`;
}

// Pestaña Resultados: primero los FT en su bloque rojo, y a la derecha de cada caso cómo salió o qué le falta
export function renderResultados(c) {
  const hoy = hoyLocal(); const g = state.campanas?.[c.clave]; const filas = filasResultados(c); const n = resumenResultados(filas);
  // La lista va por tipo de caso (CR, DA o DF) para no mezclarlos; las DA/DF del mes de MT y BT tienen su pestaña
  const tipos = ['CR', 'DA', 'DF'].filter(t => filas.some(f => f.caso.tipo === t));
  const tipo = tipos.includes(state.resultadosTipo) ? state.resultadosTipo : tipos[0];
  const delTipo = filas.filter(f => f.caso.tipo === tipo);
  const filtro = delTipo.some(f => grupoDe(f) === state.resultadosFiltro) ? state.resultadosFiltro : 'todos';
  const obligatorios = obligatoriosDe(g, c.area); const corte = obligatorios ? corteSubida(filas, obligatorios) : null;
  const deFT = new Map(casosFT({ [c.clave]: g }, state.records, hoy).map(x => [x.id, x]));

  // Hasta cuál se sube (o cuántas faltan) y las válidas de más
  const demas = Math.max(0, n.crValidas - obligatorios);
  const nota = [tipo === 'CR' && corte ? (corte.codigo ? `Se sube al sistema hasta <b>${esc(corte.codigo)}</b>` : textoFaltanCR(margenCR(filas, obligatorios))) : '', tipo === 'CR' && obligatorios && demas ? `${demas === 1 ? '1 válida' : `${demas} válidas`} de más` : ''].filter(Boolean).join(' · ');
  const ayuda = '<summary><i class="ic ic-ayuda"></i> ¿Cómo se calculan los resultados?</summary>' + (flujoBT(c.area)
    ? `<p>Sube los TXT de ECAMEC (el nombre del archivo es el código del caso): se validan y se calcula el FebNoPer como en la macro de BT, sobre 120 V con ±7 % urbano y ±8 % rural, usando el tipo de instalación y la urbanidad del control de puntos. Más de ${UMBRAL_FT * 100} % es fuera de tolerancia. Las advertencias quedan "por revisar" (fases que no coinciden con el tipo de instalación, columnas o un dato que falta): corrige el dato del caso y recalcula. También se puede anotar el resultado a mano tocando el caso.</p>`
    : `<p>Sube los TXT de ECAMEC (el nombre del archivo es el código del caso): se validan y se calcula el FebNoPer como en la macro. Más de ${UMBRAL_FT * 100} % es fuera de tolerancia. Las advertencias quedan "por revisar": corrige el dato del caso (suele ser el nivel de tensión) y recalcula. También se puede anotar el resultado a mano tocando el caso.</p>`);
  // En la compu, analizar y recalcular también quedan a mano en la barra (en el celular están en Archivos)
  const accion = `<span class="camp-acc">${hayTXTEnMemoria(c.clave) || recalculablesBT(c.clave).length ? `<button class="camp-b" title="Con los datos actuales, sin volver a subir los TXT" onclick="recalcularTXT(${jsArg(c.clave)})"><i class="ic ic-repetir"></i> Recalcular</button>` : ''}<button class="camp-b p" onclick="this.closest('.camp-barra').querySelector('[data-recibe=medicion]').click()"><i class="ic ic-subir"></i> Analizar TXT</button></span>`;
  const html = barraCampana(c, { accion, ayuda, filtros: tiposDeCaso(tipos, contarTipos(c.casos), Object.fromEntries(tipos.map(t => [t, filas.filter(f => f.caso.tipo === t && esFT(f.resultado)).length])), tipo, 'setResultadosTipo') }) + resumen(delTipo, tipo, filtro, nota);

  // Después del corte, los CR ya no se suben al sistema
  let pasoCorte = false; const despuesDelCorte = new Set();
  filas.forEach(f => { if (pasoCorte && f.caso.tipo === 'CR') despuesDelCorte.add(f.caso.id); if (corte?.codigo && (f.caso.codigo || f.caso.codigoEnte) === corte.codigo) pasoCorte = true; });
  const visibles = delTipo.filter(f => (filtro === 'todos' || grupoDe(f) === filtro) && coincideCaso(f.caso, f.inst?.serie));
  const fila = f => {
    const { caso, inst, situacion, resultado: r } = f; const ft = esFT(r); const esCorte = corte?.codigo && (caso.codigo || caso.codigoEnte) === corte.codigo; const noSube = despuesDelCorte.has(caso.id);
    const equipo = inst?.serie || caso.programa?.equipo || ''; const fecha = caso.programa?.fecha; const bien = r.medicion === 'valida' && !ft;
    // Lo que explica el resultado: [texto, solo en la compu]. En el celular, de las que salieron bien solo se ve la etiqueta
    const detalle = [
      ft && deFT.has(caso.id) ? [estadoFT(deFT.get(caso.id), c)] : '',
      ft && !deFT.has(caso.id) ? [caso.tipo === 'CR' ? 'No lleva seguimiento FT: queda después de la medición hasta la que se sube' : 'Las DA y DF no llevan seguimiento FT'] : '',
      r.analisis?.detalle ? [esc(r.analisis.detalle), bien || ft] : '', r.analisis?.avisoFormato ? [`<b class="txt-rojo">${esc(r.analisis.avisoFormato)}</b>`] : '', r.nota ? [esc(r.nota)] : '',
      r.falloDescarga ? [`<b class="txt-ambar">Al descargar: ${esc(r.falloDescarga)}</b>`] : '', r.medicion && !r.analisis ? [manual(caso.resultado, r), bien] : '', !r.medicion && situacion.clave === 'sin_medir' ? [esc(situacion.texto)] : '',
    ].filter(Boolean);
    const notas = [ft ? esc(caso.direccion || caso.direccionEnte) : '', esCorte ? '<span class="camp-corte"><i class="ic ic-bandera"></i> Hasta aquí se sube</span>' : '', noSube ? 'No se sube' : ''];
    return `<tr class="${noSube ? 'fila-no-sube' : ''}" onclick="abrirResultado(${jsArg(c.clave)}, ${jsArg(caso.id)})">${celdaCaso(caso, enLinea([equipo, fecha ? `Fecha ${fecha}` : 'Sin fecha']), notas, ft ? '' : circulo(f))}
      <td class="en-pc">${esc(fecha) || '—'}</td><td class="en-pc">${esc(equipo) || '—'}</td><td class="en-pc">${diaSem(inst?.fechaInstalacion) || '—'}</td><td class="en-pc">${diaSem(inst?.fechaRetiroReal) || '—'}</td>
      <td class="der">${ft ? pilResultado(f) : avance(f, hoy)}${caso.resultado?.graficas ? `<button class="b-graf en-pc" title="Ver gráficas de voltaje y corriente" onclick="event.stopPropagation(); verGraficas(${jsArg(c.clave)}, ${jsArg(caso.id)})"><i class="ic ic-grafica"></i></button>` : ''}</td>
      <td class="abajo ${detalle.some(([, soloPC]) => !soloPC) ? '' : 'en-pc'}">${detalle.map(([t, soloPC]) => `<small class="${soloPC ? 'en-pc' : ''}">${t}</small>`).join('')}</td></tr>`;
  };
  // En el bloque, el que vence antes va primero; al final, los ya normalizados y los que no llevan seguimiento
  const turno = new Map([...deFT.keys()].map((id, i) => [id, i])); const lugar = f => turno.get(f.caso.id) ?? turno.size;
  const fts = visibles.filter(f => esFT(f.resultado)).sort((a, b) => lugar(a) - lugar(b));
  return html + tablaCampana(['Caso', 'Fecha', 'Equipo', 'Instalado', 'Retirado', 'Resultado', 'Detalle'], visibles.filter(f => !esFT(f.resultado)).map(fila), { titulo: tituloFT(fts, tipo, deFT), filas: fts.map(fila) });
}

// ── DA y DF del mes (MT y BT juntas) ──

// Filas DA/DF de las campañas del mismo mes de todas las áreas, cada una con su área y su campaña
export function filasPerturbacionesMes(c) {
  return agruparCampanas(state.records, hoyLocal(), state.campanas)
    .filter(x => x.anio === c.anio && x.mes === c.mes && x.casos.length)
    .flatMap(x => filasResultados(x).filter(f => f.caso.tipo === 'DA' || f.caso.tipo === 'DF').map(f => ({ ...f, area: x.area, clave: x.clave })));
}

const AREA_CORTA = a => String(a || '').replace('CPT ', '');
const PIL_SUBIDA = { sube: ['dis', 'Se sube'], pendiente: ['cam', 'Pendiente'], no_entra: ['pre e-no', 'No entra'], no_sube: ['gris', 'No se sube'] };

// Pestaña "DA y DF": las perturbaciones del mes de MT y BT juntas y cuáles se suben
export function renderPerturbaciones(c) {
  const todas = filasPerturbacionesMes(c); const nDA = aSubirDe(state.campanas, c, 'DA'); const nDF = aSubirDe(state.campanas, c, 'DF');
  const ayuda = `<summary><i class="ic ic-ayuda"></i> ¿Cómo se reparten las DA y DF?</summary><p>Las DA y DF del mes de MT y BT van juntas. Se suben ${nDA === nDF ? nDA : `${nDA} DA y ${nDF} DF`} (lo que dice el listado del ente; si no lo trae, 9): en orden de código, las primeras válidas, sin importar el área. Si una sale fallida o no se mide, entra la siguiente, si la hay.</p>`;
  return barraCampana(c, { ayuda }) + ['DA', 'DF'].filter(tipo => todas.some(f => f.caso.tipo === tipo)).map(tipo => {
    const aSubir = aSubirDe(state.campanas, c, tipo); const s = subidaPerturbaciones(todas.filter(f => f.caso.tipo === tipo), aSubir);
    const areas = Object.entries(s.porArea).sort(([a], [b]) => a.localeCompare(b)).map(([a, x]) => `${esc(AREA_CORTA(a))} sube ${x.sube} de ${x.total}${x.pendiente ? `, con ${x.pendiente} ${x.pendiente === 1 ? 'pendiente' : 'pendientes'}` : ''}`).join(' · ');
    const van = s.corte ? `Se sube hasta <b>${esc(s.corte)}</b>` : `${s.faltan === 1 ? 'Falta 1 válida' : `Faltan ${s.faltan} válidas`}${s.proyectado ? `: si las pendientes salen válidas, se sube hasta ${esc(s.proyectado)}` : ' y no alcanzan las que quedan'}`;
    const filas = s.filas.map((f, i) => [f, i + 1]).filter(([f]) => coincideCaso(f.caso, f.inst?.serie));
    return `<section class="camp-pert"><h2>${tipo === 'DA' ? 'Armónicos (DA)' : 'Flicker (DF)'}, ${Math.min(s.validas, aSubir)} de ${aSubir} válidas</h2><p class="camp-nota">${van}<br>${areas}</p>` + tablaCampana(['Caso', 'Área', 'Equipo', 'Medición', 'Subida'], filas.map(([f, orden]) => {
      const cod = f.caso.codigo || f.caso.codigoEnte; const est = s.estado[cod]; const equipo = f.inst?.serie || f.caso.programa?.equipo || '';
      const nota = cod === s.corte ? '<span class="camp-corte"><i class="ic ic-bandera"></i> Hasta aquí se sube</span>' : !s.corte && cod === s.proyectado ? '<b class="txt-ambar">Hasta aquí si las pendientes salen válidas</b>' : '';
      return `<tr class="${est === 'no_sube' ? 'fila-no-sube' : ''}" onclick="abrirResultado(${jsArg(f.clave)}, ${jsArg(f.caso.id)})">${celdaCaso({ ...f.caso, codigo: `${orden}. ${cod}` }, enLinea([AREA_CORTA(f.area), equipo, f.resultado.medicion ? MEDICION[f.resultado.medicion] : f.situacion.texto]), [nota])}
        <td class="en-pc">${esc(AREA_CORTA(f.area))}</td><td class="en-pc">${esc(equipo) || '—'}</td><td class="en-pc">${f.resultado.medicion ? pil({ valida: 'dis', fallida: 'pre e-no', revisar: 'man e-ojo', no_medida: 'gris' }[f.resultado.medicion], MEDICION[f.resultado.medicion]) : esc(f.situacion.texto)}</td>
        <td class="der">${PIL_SUBIDA[est] ? pil(...PIL_SUBIDA[est]) : ''}</td></tr>`;
    })) + '</section>';
  }).join('');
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
const CLASE_ESTADO = { VALIDA: 'tag-verde', FALLIDA: 'tag-rojo e-no', ADVERTENCIA: 'tag-amarillo e-ojo' };
const fnp = v => (typeof v === 'number' ? `${(v * 100).toFixed(2)} %` : esc(v));

export function renderAnalisisModal() {
  const imp = state.analisisTXT;
  const n = { VALIDA: 0, FALLIDA: 0, ADVERTENCIA: 0 };
  imp.filas.forEach(f => { n[f.analisis.estado]++; });
  const ft = imp.filas.filter(f => f.resultado.tolerancia === 'fuera').length;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha">';
  html += `<div class="modal-head"><div class="modal-titulo">Análisis de ${imp.filas.length} ${imp.filas.length === 1 ? 'medición' : 'mediciones'}</div><button class="modal-cerrar" onclick="cerrarAnalisis()" title="Cerrar">✕</button></div>`;
  html += `<div class="chips-linea"><span class="tag tag-verde">${cuantos(n.VALIDA, 'válida', 'válidas')}</span><span class="tag tag-rojo e-no">${cuantos(n.FALLIDA, 'fallida', 'fallidas')}</span><span class="tag tag-amarillo e-ojo">${n.ADVERTENCIA} por revisar</span>${ft ? `<span class="tag tag-rojo">${ft} fuera de tolerancia</span>` : ''}</div>`;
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
