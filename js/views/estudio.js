// Pantalla del estudio de varios puntos de BT (Fase 3): puntos como tarjetas (cada uno con su análisis y su gráfica),
// TAP para todos los puntos, traslado de carga, repotenciación, diagnóstico y avisos de coherencia. Todo editable.
import { codigoPropuesto, contextoMemo, datosEstudio, diagnosticoDeEntrada, firmantesMemo, puntosEstudio, remedicionEstudio } from '../actions/estudio.js';
import { antesDespues, modeloCierre, revisarCierre, textoFraseCierre, textoTrabajos, trabajosCierre } from '../domain/memo-cierre.js';
import { ASUNTOS_MEMO, CIERRE_NO_PROCEDENTE, inspeccionSugerida, CONTENIDO_PUNTO, CONTENIDO_SIMULACION, incluye, incluyeSimulacion, asuntoSugerido, fechaLimiteSugerida, NOTIFICAR, recomendacionMarcada, recomendacionesSugeridas, revisarMemo, textoApertura, textoResumen, modeloMemo } from '../domain/memo-bt.js';
import { avisosEstudio, baseDesbalance, repotenciarPropuesto, tamanosEstudio, desbalance, diagnosticoEstudio, NOMINAL_BT, PARAMETROS_ESTUDIO, repotenciacion, ROLES_PUNTO, tapEstudio, trasladoCarga } from '../domain/estudio-bt.js';
import { medicionesExpediente } from '../domain/expedientes.js';
import { pistasEstudio, pistasMedicion } from '../domain/pistas.js';
import { ANEXOS_FOTO, FORMAS_FOTOS, formaSeccion, leyendaSeccion, numerarFotos, seccionesFotos, siguienteMarca } from '../domain/fotos-memo.js';
import { PLACAS_TAP, POSICIONES, placaDe, tapPorVecino } from '../domain/tap.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { htmlPistas } from './componentes.js';
import { COLOR_FASE } from './medicion-bloques.js';
import { fmt, graficaLinea } from './grafica-tiempo.js';

const esc = s => escapeHtml(s ?? '');
const pct = (v, dec = 2) => (v === null || v === undefined ? '—' : `${fmt(v * 100, dec)} %`);
const opcion = (v, label, sel) => `<option value="${esc(v)}" ${String(sel ?? '') === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
const aviso = (texto, color = 'amarillo') => `<div class="aviso aviso-${color}"><i class="ic ic-alerta"></i> ${texto}</div>`;

// Puntos del estudio con su análisis (en el orden en que se agregaron)
export const puntosConAnalisis = puntosEstudio;
const listaTamanos = est => tamanosEstudio(est);

// Mediciones del reclamo con su TXT guardado (para usarlas como punto)
function medicionesDelReclamo(id) {
  const exp = state.reclamos?.[id]; if (!exp) return [];
  const out = [];
  medicionesExpediente({ ...exp, id }, state.records, hoyLocal()).forEach(m => {
    [m.inst, ...m.puntos.map(x => x.inst)].filter(Boolean).forEach(i => {
      if (i.analisisReclamo?.archivos?.tension) out.push({ id: i.id, nombre: `${i.reclamo?.punto ? i.reclamo.punto + ' · ' : ''}${i.caso} · ${i.serie || ''}` });
    });
  });
  return out;
}

// TAP con tapón: la posición sale del trafo vecino de la misma fase de MT (pedido del equipo, como en MT)
function calculoTapon(p, a, e) {
  const proy = datosEstudio(e).tap || {};
  const fases = a?.fases?.filter(f => a.U[f]?.prom != null) || [];
  const promDS = fases.length ? fases.reduce((s, f) => s + a.U[f].prom, 0) / fases.length : null;
  const campo = (k, label, extra = '') => `<div class="field"><label>${label}</label><input id="est-${p.pid}-${k}" value="${esc(p[k])}" ${extra} onchange="setPuntoEstudio(${jsArg(p.pid)}, ${jsArg(k)}, this.value)"></div>`;
  let html = `<div class="est-tapon"><div class="est-tapon-tit">Cálculo con el trafo vecino</div><div class="form-analisis">
    <div class="field"><label>TAP del vecino</label><select onchange="setPuntoEstudio(${jsArg(p.pid)}, 'tapVecinoPos', this.value)"><option value="">—</option>${POSICIONES.map(x => opcion(x, `TAP ${x}${placaDe(proy, x) ? ` (${placaDe(proy, x)} V)` : ''}`, p.tapVecinoPos)).join('')}</select></div>
    ${campo('tapVecinoV', 'Tensión del vecino (V)', 'inputmode="decimal"')}
    ${campo('tapDSV', 'Tensión de este trafo (V)', `inputmode="decimal" placeholder="${promDS ? `promedio medido ${fmt(promDS, 1)}` : ''}"`)}</div>`;
  if (!POSICIONES.some(x => placaDe(proy, x))) return html + '<p class="nota-mini">Llena la red y las placas del TAP (Proyección de TAP) para calcular la posición.</p></div>';
  const v = tapPorVecino(proy, { posVecino: p.tapVecinoPos, vVecino: numero(p.tapVecinoV), vDS: numero(p.tapDSV) ?? promDS });
  if (!v) return html + '<p class="nota-mini">Pon el TAP y la tensión del vecino medidos en el mismo momento que este trafo.</p></div>';
  html += `<p class="nota-mini">Primario = ${fmt(numero(p.tapVecinoV), 1)} × ${v.placaVecino} / ${v.secundario} = <b>${Math.round(v.primario)} V</b> · Placa de este trafo = ${Math.round(v.primario)} × ${v.secundario} / ${fmt(numero(p.tapDSV) ?? promDS, 1)} = <b>${Math.round(v.placa)} V</b> → la más cercana es <b>TAP ${v.pos}</b> (${v.placaPos} V)${v.otra ? `; luego TAP ${v.otra.pos} (${v.otra.placa} V)` : ''}.</p>
    ${String(p.tapDeducido || '').trim() === v.pos ? '<span class="tg verde">En uso</span>' : `<button class="btn-accion" onclick="usarTapVecino(${jsArg(p.pid)}, ${jsArg(v.pos)})">Usar TAP ${v.pos}</button>`}`;
  return html + '</div>';
}
const numero = x => { const n = Number(String(x ?? '').replace(',', '.')); return String(x ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };

function tarjetaPunto(p, e) {
  const a = p.analisis;
  const campo = (k, label, extra = '') => `<div class="field"><label>${label}</label><input id="est-${p.pid}-${k}" value="${esc(p[k])}" ${extra} onchange="setPuntoEstudio(${jsArg(p.pid)}, ${jsArg(k)}, this.value)"></div>`;
  let html = `<div class="est-punto est-${p.rol}"><div class="est-punto-head"><select onchange="setPuntoEstudio(${jsArg(p.pid)}, 'rol', this.value)">${Object.entries(ROLES_PUNTO).map(([k, l]) => opcion(k, l, p.rol)).join('')}</select>
    <input class="est-nombre" value="${esc(p.nombre)}" placeholder="Nombre (DS115966, P9…)" onchange="setPuntoEstudio(${jsArg(p.pid)}, 'nombre', this.value)">
    ${a?.dtft ? `<span class="tg ${a.dtft === 'DT' ? 'verde' : 'rojo'}">${a.dtft} · ${pct(a.resumen.febNoPer)}</span>` : ''}
    <button class="modal-cerrar" title="Quitar punto" onclick="quitarPuntoEstudio(${jsArg(p.pid)})">✕</button></div>`;
  // Fuente de los datos
  const meds = e.tipo === 'reclamo' ? medicionesDelReclamo(e.id) : [];
  html += `<div class="est-fuente"><label class="btn-accion"><i class="ic ic-subir"></i> ${p.archivo ? 'Cambiar TXT' : 'Subir TXT de tensión'}<input type="file" accept=".txt,text/plain" hidden onchange="subirTXTPunto(${jsArg(p.pid)}, this.files); this.value=''"></label>
    ${meds.length ? `<select onchange="usarMedicionPunto(${jsArg(p.pid)}, this.value)"><option value="">o usar una medición del reclamo…</option>${meds.map(m => opcion(m.id, m.nombre, p.instId)).join('')}</select>` : ''}
    <span class="page-sub">${p.archivo ? esc(p.archivo) : p.instId ? 'Medición del reclamo' : 'Sin TXT'}${a ? ` · ${a.lectura.n} registros` : ''}</span></div>`;
  html += `<div class="form-analisis">
    <div class="field"><label>Tipo de instalación</label><select onchange="setPuntoEstudio(${jsArg(p.pid)}, 'fases', this.value)">${opcion(1, 'Monofásico', p.fases)}${opcion(2, 'Bifásico', p.fases)}${opcion(3, 'Trifásico', p.fases)}</select></div>
    <div class="field"><label>Urbanidad</label><select onchange="setPuntoEstudio(${jsArg(p.pid)}, 'urbanidad', this.value)">${opcion('U', 'Urbano (±7 %)', p.urbanidad)}${opcion('R', 'Rural (±8 %)', p.urbanidad)}</select></div>
    ${campo('kva', 'kVA de placa', 'inputmode="decimal"')}${campo('kvaSistema', 'kVA en el sistema', 'inputmode="decimal"')}${campo('vll', 'Voltaje L-L (V)', 'inputmode="decimal"')}
    ${campo('distancia', 'Distancia a la fuente (m)', 'inputmode="decimal"')}${p.rol === 'usuario' ? campo('faseConexion', 'Fase de conexión') : ''}
    </div>`;
  if (p.rol === 'transformador') {
    html += `<div class="form-analisis"><label class="check-primario"><input type="checkbox" ${p.tapon ? 'checked' : ''} onchange="setPuntoEstudio(${jsArg(p.pid)}, 'tapon', this.checked)"> TAP con tapón o no visible</label>
      ${p.tapon ? campo('tapDeducido', 'Posición deducida') + campo('tapReferencia', 'Tomada del trafo vecino (misma fase MT)') : campo('tapActual', 'Posición de TAP actual')}</div>`;
    if (p.tapon) html += calculoTapon(p, a, e);
  }
  html += `<div class="field"><label>Notas de inspección</label><input value="${esc(p.notas)}" onchange="setPuntoEstudio(${jsArg(p.pid)}, 'notas', this.value)"></div>`;
  if (!a) return html + '</div>';
  // Resultados del punto
  const fases = a.fases;
  const fila = (l, f) => `<tr><td>${l}</td>${fases.map(x => `<td>${f(x)}</td>`).join('')}</tr>`;
  html += `<table class="tabla-est est-tabla"><thead><tr><th>Fase</th>${fases.map(x => `<th><i style="background:${COLOR_FASE[x]}"></i>${x}</th>`).join('')}</tr></thead><tbody>
    ${fila('FebNoPer', x => pct(a.resumen.porFase?.[x]?.febNoPer))}
    ${fila('U máx (V)', x => fmt(a.U[x]?.max, 1))}${fila('U prom (V)', x => fmt(a.U[x]?.prom, 1))}${fila('U mín (V)', x => fmt(a.U[x]?.min, 1))}
    ${fila('I máx (A)', x => `<span class="${a.fasesSobreNominal.includes(x) ? 'mal' : ''}">${fmt(a.I[x]?.max, 1)}</span>`)}${fila('I prom (A)', x => fmt(a.I[x]?.prom, 1))}</tbody></table>`;
  const cond = { sobretension: 'sobretensión', subtension: 'subtensión', normal: 'sin registros fuera' }[a.condicion];
  html += `<div class="est-datos"><span>Condición: <b>${cond}</b></span><span>Demanda prom / máx: <b>${a.demanda ? `${fmt(a.demanda.prom, 2)} / ${fmt(a.demanda.max, 2)} kVA` : 'sin STOTAL'}</b></span>
    <span>Cargabilidad: <b class="${a.cargabilidad > 1 ? 'txt-rojo' : ''}">${a.cargabilidad === null ? '—' : pct(a.cargabilidad)}</b></span>
    <span>Corriente nominal: <b>${a.iNominal ? `${fmt(a.iNominal, 2)} A` : 'falta el kVA'}</b>${a.fasesSobreNominal.length ? ` <span class="tg rojo">fase ${a.fasesSobreNominal.join(', ')} la supera</span>` : ''}</span></div>`;
  const des = desbalance(a.I, { base: baseDesbalance(p.rol) });
  if (des && des.dif > 0) {
    html += `<div class="page-sub est-desb">Desbalance${des.base === 'prom' ? ' (corrientes promedio)' : ''}: ${fmt(des.dif, 1)} A entre la fase ${des.faseAlta} y la ${des.faseBaja}${des.base === 'prom' ? (des.difMax !== null ? ` (con las máximas ${fmt(des.difMax, 1)} A)` : '') : des.difProm !== null ? ` (promedio ${fmt(des.difProm, 1)} A)` : ''}. Sugerencia: trasladar ${fmt(des.trasladar, 1)} A de la fase ${des.faseAlta} a la ${des.faseBaja}. ${p.rol === 'usuario' ? 'Es desbalance interno: lo corrige el usuario con personal acreditado por SIGET.' : 'Es balanceo de la red BT.'}</div>`;
  }
  html += htmlPistas(pistasMedicion(a.lectura, { fases: a.fases, nominal: NOMINAL_BT, tol: a.tol, rol: p.rol }));
  const t0 = a.lectura.t;
  html += `<details class="est-graf"><summary>Gráfica de tensión</summary>${graficaLinea({ id: 'est-' + p.pid, titulo: `Tensión promedio · ${p.nombre || ''}`, unidad: 'V', t: t0, fechas: a.lectura.fechas, series: fases.map(x => ({ nombre: `U${x}`, color: COLOR_FASE[x], v: a.lectura.U[x].v })), banda: { nominal: NOMINAL_BT, tol: a.tol, sup: NOMINAL_BT * (1 + a.tol), inf: NOMINAL_BT * (1 - a.tol) }, piso: NOMINAL_BT * 0.7 })}</details>`;
  return html + '</div>';
}

export function renderEstudio() {
  const e = state.estudio; const est = datosEstudio(e);
  const puntos = puntosConAnalisis(est, e.lecturas);
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha est-modal">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Estudio · <span class="mono">${esc(e.codigo)}</span></div><div class="page-sub">Todas las mediciones del caso: usuario, transformador y puntos de muestra</div></div><button class="modal-cerrar" onclick="cerrarEstudio()" title="Cerrar">✕</button></div>`;
  if (e.cargando) return html + '<div class="graf-vacio">Cargando los TXT del estudio…</div></div></div>';
  const avisos = avisosEstudio(est, puntos);
  if (avisos.length) html += `<div class="aviso aviso-rojo avisos-lista"><i class="ic ic-alerta"></i><div>${avisos.map(esc).join('<br>')}</div></div>`;
  html += `<div class="form-analisis"><div class="field"><label>Transformador del caso</label><input id="est-trafo-caso" value="${esc(est.trafoCaso)}" onchange="setEstudio('trafoCaso', this.value)"></div>
    <div class="field"><label>Transformador verificado en campo</label><input id="est-trafo-verificado" value="${esc(est.trafoVerificado)}" onchange="setEstudio('trafoVerificado', this.value)"></div></div>`;
  // Puntos
  html += `<div class="section-title">Puntos medidos (${puntos.length})</div>`;
  html += puntos.map(p => tarjetaPunto(p, e)).join('') || '<div class="page-sub">Agrega los puntos medidos del caso.</div>';
  html += `<div class="barra-acciones">${Object.entries(ROLES_PUNTO).map(([k, l]) => `<button class="b b-g" onclick="agregarPuntoEstudio(${jsArg(k)})"><i class="ic ic-plus"></i> ${l}</button>`).join('')}</div>`;
  const analizados = puntos.filter(p => p.analisis);
  // TAP para todos los puntos
  const tap = { red: '', placas: ['', '', '', '', ''], actual: '', ...(est.tap || {}) };
  html += `<div class="bloque est-tap"><div class="bloque-head"><div class="bloque-titulo">TAP para todos los puntos</div></div>
    <div class="form-analisis"><div class="field"><label>Red y transformador</label><select onchange="setTapEstudio('red', this.value)"><option value="">Elige la red</option>${Object.entries(PLACAS_TAP).map(([k, x]) => opcion(k, x.nombre, tap.red)).join('')}</select></div>
    <div class="field"><label>Posición actual</label><select onchange="setTapEstudio('actual', this.value)"><option value="">—</option>${POSICIONES.map(pos => opcion(pos, `${pos}${placaDe(tap, pos) ? ` · ${fmt(placaDe(tap, pos))} V` : ''}`, tap.actual)).join('')}</select></div></div>
    <div class="tap-placas"><small>Tensión de placa por posición (V)</small><div>${POSICIONES.map((pos, i) => `<label>${pos}<input inputmode="numeric" value="${esc(tap.placas?.[i] || '')}" onchange="setTapEstudio('placa', this.value, ${i})"></label>`).join('')}</div></div>`;
  const rt = analizados.length && placaDe(tap, tap.actual) ? tapEstudio(analizados, tap) : null;
  if (rt) {
    const signo = x => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), 2)} %`;
    html += rt.recomendado
      ? `<div class="aviso aviso-verde"><i class="ic ic-check"></i><div><b>Recomendado: menor cambio que deja DT a todos: ${rt.recomendado.pos === String(tap.actual) ? 'sin cambio' : `TAP ${esc(rt.recomendado.pos)} (${signo(rt.recomendado.cambio)})`}</b></div></div>`
      : `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i><div><b>${esc(rt.motivo)}.</b>${rt.referencia ? ` La de menor FebNoPer máximo es TAP ${esc(rt.referencia.pos)} (${signo(rt.referencia.cambio)}).` : ''}</div></div>`;
    const orden = [...rt.posiciones].sort((a, b) => Number(a.pos) - Number(b.pos));
    html += `<div class="tabla-scroll"><table class="tabla-est est-tap-tabla"><thead><tr><th>Punto</th>${orden.map(x => `<th>TAP ${x.pos}<small>${signo(x.cambio)}</small></th>`).join('')}</tr></thead><tbody>
      ${analizados.map((p, i) => `<tr><td>${esc(p.nombre)}</td>${orden.map(x => { const y = x.puntos[i]; return `<td class="${y.dt ? 'ok' : 'mal'} ${rt.recomendado?.pos === x.pos ? 'est-recom' : ''}">${y.dt ? 'DT' : 'FT'} ${pct(y.febNoPer)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
    html += simulacionPerfiles(analizados, rt, tap);
  } else html += '<div class="page-sub">Elige la red y la posición actual del TAP para comparar todas las posiciones con todos los puntos.</div>';
  html += '</div>';
  // Cargabilidad: traslado de carga y repotenciación
  const trafos = analizados.filter(p => p.rol === 'transformador');
  const esc0 = est.escenario || {};
  html += '<div class="bloque est-carga"><div class="bloque-head"><div class="bloque-titulo">Carga del transformador</div></div>';
  html += `<div class="form-analisis"><div class="field"><label>Objetivo de carga al repotenciar (%)</label><input inputmode="decimal" value="${esc(est.objetivo ?? PARAMETROS_ESTUDIO.objetivo * 100)}" onchange="setEstudio('objetivo', this.value)"></div>
    <div class="field"><label>Tamaños estándar (kVA, separados por coma)</label><input id="est-tamanos" value="${esc(est.tamanos ?? PARAMETROS_ESTUDIO.tamanos.join(', '))}" onchange="setEstudio('tamanos', this.value)"></div></div>`;
  trafos.forEach(p => {
    const rep = repotenciacion(p.analisis, { objetivo: (Number(est.objetivo) || PARAMETROS_ESTUDIO.objetivo * 100) / 100, tamanos: listaTamanos(est) });
    if (!rep?.necesaria) { html += `<div class="page-sub">${esc(p.nombre)}: no necesita repotenciación${p.analisis.cargabilidad !== null ? ` (cargabilidad ${pct(p.analisis.cargabilidad)})` : ''}.</div>`; return; }
    html += aviso(`<b>${esc(p.nombre)}: repotenciar</b> (${esc(rep.motivos.join(' y '))}). ${rep.sugerido ? `Siguiente tamaño que deja la carga bajo el objetivo: <b>${fmt(rep.sugerido, 1)} kVA</b> (${pct(rep.cargaSugerido)}).` : rep.sinTamanos ? 'Escribe los tamaños estándar para sugerir uno.' : 'Ningún tamaño de la lista deja la carga bajo el objetivo.'}`);
  });
  html += `<label class="check-primario"><input type="checkbox" ${repotenciarPropuesto(est, analizados) ? 'checked' : ''} onchange="setEstudio('repotenciar', this.checked)"> Se propone repotenciar${typeof est.repotenciar === 'boolean' ? '' : ' <small class="page-sub">(sugerido por la carga)</small>'}</label>`;
  // Escenario de traslado
  const opcionesTrafo = sel => '<option value="">—</option>' + trafos.map(p => opcion(p.pid, p.nombre, sel)).join('');
  const muestras = analizados.filter(p => p.rol !== 'transformador');
  html += `<div class="insp-sub">Escenario de traslado de carga</div><div class="form-analisis">
    <div class="field"><label>Carga de (punto)</label><select onchange="setEstudio('escenario/punto', this.value)"><option value="">—</option>${muestras.map(p => opcion(p.pid, p.nombre, esc0.punto)).join('')}</select></div>
    <div class="field"><label>Se resta de (trafo)</label><select onchange="setEstudio('escenario/desde', this.value)">${opcionesTrafo(esc0.desde)}</select></div>
    <div class="field"><label>Se suma a (trafo)</label><select onchange="setEstudio('escenario/hacia', this.value)">${opcionesTrafo(esc0.hacia)}</select></div></div>`;
  const pM = muestras.find(p => p.pid === esc0.punto); const tD = trafos.find(p => p.pid === esc0.desde); const tH = trafos.find(p => p.pid === esc0.hacia);
  if (pM && tD && tH && pM.analisis.demanda) {
    const r = trasladoCarga({ desde: { demanda: tD.analisis.demanda?.max, kva: tD.analisis.kva }, hacia: { demanda: tH.analisis.demanda?.max, kva: tH.analisis.kva }, carga: pM.analisis.demanda.max });
    html += `<table class="tabla-est est-traslado"><thead><tr><th>Transformador</th><th>Demanda máx (kVA)</th><th>Cargabilidad</th></tr></thead><tbody>
      <tr><td>${esc(tD.nombre)} (− ${fmt(pM.analisis.demanda.max, 2)})</td><td>${fmt(r.desde.demanda, 2)}</td><td class="${r.desde.cargabilidad > 1 ? 'mal' : 'ok'}">${pct(r.desde.cargabilidad)}</td></tr>
      <tr><td>${esc(tH.nombre)} (+ ${fmt(pM.analisis.demanda.max, 2)})</td><td>${fmt(r.hacia.demanda, 2)}</td><td class="${r.hacia.cargabilidad > 1 ? 'mal' : 'ok'}">${pct(r.hacia.cargabilidad)}</td></tr></tbody></table>`;
  }
  html += '</div>';
  // Pistas que comparan el transformador con los otros puntos
  html += htmlPistas(pistasEstudio(analizados, { nominal: NOMINAL_BT }), 'Pistas comparando los puntos');
  // Diagnóstico
  const usuario = analizados.find(p => p.rol === 'usuario'); const trafo = trafos[0];
  const sug = diagnosticoEstudio(trafo?.analisis, usuario?.analisis);
  if (sug && !est.diagnostico) queueMicrotask(() => diagnosticoDeEntrada(e)); // se guarda el sugerido de entrada
  html += `<div class="bloque est-diag"><div class="bloque-head"><div class="bloque-titulo">Diagnóstico</div>${sug && est.diagnostico !== sug.texto ? `<button class="b b-g b-chico" onclick="setEstudio('diagnostico', ${esc(JSON.stringify(sug.texto))})">Usar el sugerido</button>` : ''}</div>
    ${sug ? `<div class="page-sub">Sugerido: ${esc(sug.texto)}</div>` : '<div class="page-sub">Con el transformador y el usuario medidos se sugiere dónde está la caída.</div>'}
    <textarea id="est-diagnostico" rows="4" onchange="setEstudio('diagnostico', this.value)" placeholder="Dónde está la caída y qué se recomienda">${esc(est.diagnostico || '')}</textarea></div>`;
  html += bloqueFotosMemo(e, est);
  html += bloqueMemo(e);
  html += bloqueCierre(e);
  if (e.tipo === 'reclamo') html += bloqueInformeNP(e);
  return html + '</div></div>';
}

// ── MEMO CPT I (Fase 5) ── Borrador editable del memorando; el Word se descarga con el diseño "Clásico sobrio"
// Informe no procedente (formato del informe de MT, pedido del equipo): texto de la inspección, frase de cierre y Word
function bloqueInformeNP(e) {
  const ctx = contextoMemo(e); const inf = ctx.est.informeNP || {};
  const u = ctx.puntos.find(p => p.rol === 'usuario' && p.analisis)?.analisis;
  const volver = campo => `<button class="link-btn" onclick="setInformeNP(${jsArg(campo)}, '')">Volver al texto sugerido</button>`;
  let html = `<div class="bloque est-informe"><div class="bloque-head"><div class="bloque-titulo">Informe no procedente (formato MT)</div></div>
    <div class="page-sub">Con el formato del informe de MT: portada, generalidades, equipo, la inspección (este texto y luego las fotos de arriba, con los anexos), las mediciones del reclamo (usuario y DS), las interrupciones como dato, las conclusiones por atributo y el cierre.</div>`;
  if (u?.dtft === 'FT') html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> La medición del usuario está fuera de tolerancia: este informe es para los reclamos que no proceden.</div>';
  html += `<div class="field"><label>Texto de la inspección (una idea por línea; las que empiezan con "-" van como viñetas) ${inf.inspeccion ? volver('inspeccion') : ''}</label><textarea id="np-inspeccion" rows="5" onchange="setInformeNP('inspeccion', this.value)">${esc(inf.inspeccion || inspeccionSugerida(ctx))}</textarea></div>
    <div class="field"><label>Frase de cierre ${inf.cierre ? volver('cierre') : ''}</label><textarea id="np-cierre" rows="3" onchange="setInformeNP('cierre', this.value)">${esc(inf.cierre || CIERRE_NO_PROCEDENTE)}</textarea></div>
    <div class="barra-acciones"><button class="b b-p" onclick="descargarInformeNoProcedente()"><i class="ic ic-descargar"></i> Descargar informe no procedente (Word)</button></div>`;
  return html + '</div>';
}

function bloqueMemo(e) {
  const ctx = contextoMemo(e); const memo = ctx.est.memo || {};
  const hoy = hoyLocal(); const fecha = memo.fecha || hoy;
  const usuario = ctx.puntos.find(p => p.rol === 'usuario' && p.analisis)?.analisis;
  const asunto = ASUNTOS_MEMO[memo.asunto] ? memo.asunto : asuntoSugerido({ tipo: ctx.tipo, usuario });
  const prop = codigoPropuesto({ ...memo, fecha });
  const m = modeloMemo(ctx, { fecha, codigoCPTI: memo.codigo || prop.codigo, firmantes: firmantesMemo() });
  const revision = revisarMemo(ctx, m);
  const restablecer = campo => `<button class="link-btn" onclick="setMemo('textos/${campo}', '')">Volver al texto sugerido</button>`;
  let html = `<div class="bloque est-memo"><div class="bloque-head"><div class="bloque-titulo">Memo CPT I</div>
    ${memo.codigo ? `<span class="tg verde">${esc(memo.codigo)}${memo.descargado ? ` · descargado ${esc(memo.descargado.fecha.split('-').reverse().join('/'))}` : ''}</span>` : ''}</div>`;
  if (revision.length) html += `<div class="memo-revision">${revision.map(a => `<div class="aviso aviso-${a.nivel}"><i class="ic ic-alerta"></i> ${esc(a.texto)}</div>`).join('')}</div>`;
  else html += '<div class="aviso aviso-verde"><i class="ic ic-check"></i> Revisión de coherencia sin observaciones.</div>';
  // Datos del encabezado
  html += `<div class="form-analisis">
    <div class="field"><label>Asunto</label><select id="memo-asunto" onchange="setMemo('asunto', this.value)">${Object.entries(ASUNTOS_MEMO).map(([k, l]) => opcion(k, l, asunto)).join('')}</select></div>
    <div class="field"><label>Fecha del memo</label><input type="date" value="${esc(fecha)}" onchange="setMemo('fecha', this.value)"></div>
    <div class="field"><label>Fecha límite de los trabajos</label><input id="memo-limite" type="date" value="${esc(memo.fechaLimite || fechaLimiteSugerida(fecha))}" onchange="setMemo('fechaLimite', this.value)"></div>
    ${memo.codigo
      ? `<div class="field"><label>Código</label><input id="memo-codigo" value="${esc(memo.codigo)}" onchange="setMemo('codigo', this.value)"></div>`
      : `<div class="field"><label>Correlativo (se asigna al descargar)</label><input id="memo-numero" inputmode="numeric" value="${esc(prop.n)}" onchange="setMemo('numero', this.value)"><small class="page-sub">${esc(prop.codigo)}</small></div>`}
    <div class="field"><label>Alimentador</label><input id="memo-alimentador" value="${esc(memo.alimentador ?? ctx.caso.alimentador)}" placeholder="AL000-23KV" onchange="setMemo('alimentador', this.value)"></div>
    <div class="field"><label>Región</label><input id="memo-region" value="${esc(memo.region)}" placeholder="2" onchange="setMemo('region', this.value)"></div>
    </div>
    <label class="check-primario"><input type="checkbox" ${memo.privada ? 'checked' : ''} onchange="setMemo('privada', this.checked)"> La red o el transformador son privados</label>`;
  // Textos
  html += `<div class="field"><label>Párrafo de apertura ${memo.textos?.apertura ? restablecer('apertura') : ''}</label><textarea id="memo-apertura" rows="5" onchange="setMemo('textos/apertura', this.value)">${esc(memo.textos?.apertura || textoApertura(ctx))}</textarea></div>
    <div class="field"><label>Resumen (un párrafo por línea) ${memo.textos?.resumen ? restablecer('resumen') : ''}</label><textarea id="memo-resumen" rows="8" onchange="setMemo('textos/resumen', this.value)">${esc(memo.textos?.resumen || textoResumen(ctx).join('\n'))}</textarea></div>`;
  // Recomendaciones
  const sug = recomendacionesSugeridas(ctx);
  html += `<div class="insp-sub">Recomendaciones</div><div class="memo-recs">${sug.map(r => `<div class="memo-rec">
      <input type="checkbox" aria-label="Incluir recomendación" ${recomendacionMarcada(r, memo) ? 'checked' : ''} onchange="marcarRecMemo(${jsArg(r.clave)}, this.checked)">
      <input class="memo-rec-tx" value="${esc(memo.rec?.[r.clave] ?? r.texto)}" onchange="textoRecMemo(${jsArg(r.clave)}, this.value)"></div>`).join('') || '<div class="page-sub">Con el estudio completo (TAP, carga, desbalance) se sugieren recomendaciones.</div>'}</div>
    <div class="field"><label>Otras recomendaciones y trabajos de red (una por línea)</label><textarea id="memo-extras" rows="3" onchange="setMemo('extras', this.value)" placeholder="Trasladar al área de mantenimiento de redes…">${esc(memo.extras || '')}</textarea></div>
    <div class="page-sub">"${NOTIFICAR}" va siempre al final.</div>`;
  // Contenido de los anexos: qué va de cada punto (pedido del equipo); lo que no se marca no sale, ni su texto ni su gráfica
  const conDatos = ctx.puntos.filter(p => p.analisis);
  if (conDatos.length) {
    const chip = (on, accion, texto) => `<button class="memo-chip ${on ? 'on' : ''}" aria-pressed="${on}" onclick="${accion}">${texto}</button>`;
    html += `<div class="insp-sub">Contenido de los anexos</div><div class="page-sub">Marca lo que va en el memo de cada punto. Lo que no marques no sale (ni su texto ni su gráfica).</div><div class="memo-contenido">`;
    conDatos.forEach(p => {
      const items = CONTENIDO_PUNTO.filter(c => !c.soloConDemanda || p.analisis.demanda);
      const grupos = [...new Set(items.map(c => c.grupo))];
      html += `<div class="memo-cont-pt" data-pid="${esc(p.pid)}"><b>${esc(p.rol === 'usuario' ? `Usuario ${ctx.caso.nc ? `NC${String(ctx.caso.nc).replace(/^NC/i, '')}` : ''}` : p.nombre || ROLES_PUNTO[p.rol])}</b>${grupos.map(g => `<div class="memo-cont-g"><span>${g}</span>${items.filter(c => c.grupo === g).map(c => chip(incluye(p, c.clave), `setIncluirPunto('${p.pid}', '${c.clave}', ${!incluye(p, c.clave)})`, c.nombre)).join('')}</div>`).join('')}</div>`;
    });
    html += `<div class="memo-cont-pt"><b>Simulación del cambio de TAP</b><div class="memo-cont-g">${CONTENIDO_SIMULACION.map(c => chip(incluyeSimulacion(ctx.est, c.clave), `setSimulacionMemo('${c.clave}', ${!incluyeSimulacion(ctx.est, c.clave)})`, c.nombre)).join('')}</div></div></div>`;
  }
  // Firmantes
  html += `<details class="memo-firmantes"><summary>Firmantes (se guardan para todos los memos)</summary><div class="form-analisis">${firmantesMemo().map((f, i) => `
    <div class="field"><label>Firmante ${i + 1}</label><input id="memo-firmante-${i}" value="${esc(f.nombre)}" placeholder="Nombre" onchange="setFirmanteMemo(${i}, 'nombre', this.value)"></div>
    <div class="field"><label>Unidad</label><input value="${esc(f.unidad)}" onchange="setFirmanteMemo(${i}, 'unidad', this.value)"></div>`).join('')}</div></details>`;
  const rojos = revision.filter(a => a.nivel === 'rojo').length;
  html += `<div class="barra-acciones"><button class="b b-p" onclick="descargarMemo()"><i class="ic ic-descargar"></i> Descargar memo (Word)</button>${rojos ? `<span class="txt-rojo">${rojos} ${rojos === 1 ? 'observación' : 'observaciones'} en rojo: revísalas antes de enviarlo</span>` : ''}</div>`;
  return html + '</div>';
}

// ── MEMO DE CIERRE (Fase 6) ── Cuando la remedición sale DT: trabajos ejecutados, frase de cierre y Word
function bloqueCierre(e) {
  const ctx = contextoMemo(e); const cierre = ctx.est.cierre || {}; const memo = ctx.est.memo || {};
  const rem = remedicionEstudio(e);
  const fecha = cierre.fecha || hoyLocal();
  const prop = codigoPropuesto({ ...cierre, fecha });
  const m = modeloCierre(ctx, rem, { fecha, codigoCPTI: cierre.codigo || prop.codigo, firmantes: firmantesMemo() });
  const revision = revisarCierre(ctx, rem, m);
  const restablecer = campo => `<button class="link-btn" onclick="setCierre('textos/${campo}', '')">Volver al texto sugerido</button>`;
  let html = `<details class="bloque est-cierre" ${rem || cierre.codigo ? 'open' : ''}><summary class="bloque-head"><span class="bloque-titulo">Memo de cierre</span>
    ${cierre.codigo ? `<span class="tg verde">${esc(cierre.codigo)}${cierre.descargado ? ` · descargado ${esc(cierre.descargado.fecha.split('-').reverse().join('/'))}` : ''}</span>` : ''}</summary>`;
  // Remedición
  html += rem
    ? `<div class="rem-datos"><span>Remedición <b>${esc(rem.codigo)}</b></span>${rem.fecha ? `<span>Fecha <b>${esc(rem.fecha.split('-').reverse().join('/'))}</b></span>` : ''}<span>FebNoPer <b>${rem.febNoPer !== null ? `${esc(rem.febNoPer)} %` : '—'}</b> ${rem.dt === true ? '<span class="tg verde">DT</span>' : rem.dt === false ? '<span class="tg rojo">FT</span>' : ''}</span></div>`
    : `<div class="page-sub">Todavía no hay remedición analizada: ${e.tipo === 'reclamo' ? 'analiza la medición RE2 en el expediente' : 'sube su TXT en el seguimiento FT del caso'}.</div>`;
  html += revision.length ? `<div class="memo-revision">${revision.map(a => `<div class="aviso aviso-${a.nivel}"><i class="ic ic-alerta"></i> ${esc(a.texto)}</div>`).join('')}</div>` : '<div class="aviso aviso-verde"><i class="ic ic-check"></i> Revisión sin observaciones.</div>';
  // Antes y después: lo mismo que lleva la primera hoja de los anexos del Word
  const ad = antesDespues(ctx, rem);
  const corto = v => esc({ 'FUERA DE TOLERANCIA': 'FT', 'DENTRO DE TOLERANCIA': 'DT' }[v] || v);
  if (ad) html += `<div class="insp-sub">Antes y después</div><div class="tabla-scroll"><table class="an-tabla cierre-ad"><thead><tr><th>Parámetro</th><th>Antes</th><th>Después</th><th>Cambio</th></tr></thead><tbody>${ad.filas.map(f => `<tr><td>${esc(f.l)}</td><td class="${f.clave ? (ad.ftAntes ? 'ft' : 'dt') : ''}">${corto(f.a)}</td><td class="${f.clave ? (ad.ftDespues ? 'ft' : 'dt') : ''}">${corto(f.b)}</td><td>${esc(f.c)}</td></tr>`).join('')}</tbody></table></div>
    <p class="md-nota">Va al inicio de los anexos del Word, con los dos perfiles de tensión en la misma escala.</p>`;
  // Trabajos ejecutados
  const trabajos = trabajosCierre(cierre);
  html += `<div class="insp-sub">Trabajos ejecutados</div><div class="cierre-trabajos">${trabajos.map(t => `<div class="cierre-trabajo">
      <input class="ct-texto" aria-label="Trabajo" value="${esc(t.texto)}" placeholder="Cambio de la unidad…" onchange="setTrabajoCierre(${jsArg(t.id)}, 'texto', this.value)">
      <input class="ct-wo" aria-label="Orden de trabajo" value="${esc(t.wo)}" placeholder="WO-000000" onchange="setTrabajoCierre(${jsArg(t.id)}, 'wo', this.value)">
      <input class="ct-fecha" aria-label="Fecha del trabajo" type="date" value="${esc(t.fecha)}" onchange="setTrabajoCierre(${jsArg(t.id)}, 'fecha', this.value)">
      <button class="modal-cerrar" title="Quitar trabajo" onclick="quitarTrabajoCierre(${jsArg(t.id)})">✕</button></div>`).join('') || '<div class="page-sub">Agrega los trabajos que se ejecutaron (o trae las recomendaciones del memo CPT I y deja las que se hicieron).</div>'}</div>
    <div class="barra-acciones"><button class="b b-g" onclick="traerRecomendacionesCierre()"><i class="ic ic-clipboard"></i> Traer las recomendaciones del memo CPT I</button><button class="b b-g" onclick="agregarTrabajoCierre()"><i class="ic ic-plus"></i> Agregar trabajo</button></div>`;
  html += `<div class="form-analisis">
    <div class="field"><label>Unidad nueva (kVA, si se cambió)</label><input id="cierre-unidad" inputmode="decimal" value="${esc(cierre.unidadNueva)}" onchange="setCierre('unidadNueva', this.value)"></div>
    <div class="field"><label>Posición final del TAP</label><input id="cierre-tap" value="${esc(cierre.tapFinal)}" onchange="setCierre('tapFinal', this.value)"></div>
    <div class="field"><label>Fecha del memo</label><input type="date" value="${esc(fecha)}" onchange="setCierre('fecha', this.value)"></div>
    ${cierre.codigo
      ? `<div class="field"><label>Código</label><input id="cierre-codigo" value="${esc(cierre.codigo)}" onchange="setCierre('codigo', this.value)"></div>`
      : `<div class="field"><label>Correlativo (se asigna al descargar)</label><input id="cierre-numero" inputmode="numeric" value="${esc(prop.n)}" onchange="setCierre('numero', this.value)"><small class="page-sub">${esc(prop.codigo)}</small></div>`}</div>`;
  // Textos (la apertura es la del memo CPT I)
  html += `<div class="field"><label>Resumen del problema original (un párrafo por línea) ${cierre.textos?.resumen ? restablecer('resumen') : ''}</label><textarea id="cierre-resumen" rows="6" onchange="setCierre('textos/resumen', this.value)">${esc(cierre.textos?.resumen || m.resumen.join('\n'))}</textarea></div>
    <div class="field"><label>Trabajos ejecutados (texto) ${cierre.textos?.trabajos ? restablecer('trabajos') : ''}</label><textarea id="cierre-trabajos-texto" rows="4" onchange="setCierre('textos/trabajos', this.value)">${esc(cierre.textos?.trabajos || textoTrabajos(cierre).join('\n'))}</textarea></div>
    <div class="field"><label>Frase de cierre ${cierre.textos?.frase ? restablecer('frase') : ''}</label><textarea id="cierre-frase" rows="3" onchange="setCierre('textos/frase', this.value)">${esc(cierre.textos?.frase || textoFraseCierre(rem))}</textarea></div>`;
  if (!memo.codigo) html += '<div class="page-sub">La apertura, la región y el alimentador se toman del memo CPT I del caso.</div>';
  const rojos = revision.filter(a => a.nivel === 'rojo').length;
  html += `<div class="barra-acciones"><button class="b b-p" onclick="descargarCierre()"><i class="ic ic-descargar"></i> Descargar memo de cierre (Word)</button>${rojos ? `<span class="txt-rojo">${rojos} ${rojos === 1 ? 'observación' : 'observaciones'} en rojo: revísalas antes de enviarlo</span>` : ''}</div>`;
  return html + '</details>';
}

const GRIS_HOY = { 1: '#9aa5b4', 2: '#c3cbd6', 3: '#dde2e9' };
// Perfiles con un cambio de TAP en todos los puntos a la vez (pedido del equipo: al mover el TAP hay que ver cómo quedan
// el usuario y el transformador juntos; no se puede arreglar uno y dejar el otro fuera). La medida en gris de fondo y la
// simulada en los colores de fase, con la banda de tolerancia. Por defecto la posición recomendada (o la de menor FebNoPer).
function simulacionPerfiles(analizados, rt, tap) {
  const sim = rt.posiciones.find(x => x.pos === String(tap.simular ?? '')) || rt.recomendado || rt.referencia;
  if (!sim) return '';
  const orden = [...rt.posiciones].sort((a, b) => Number(a.pos) - Number(b.pos));
  const signo = x => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), 2)} %`;
  let html = `<div class="est-sim"><div class="form-analisis"><div class="field"><label>Ver perfiles con</label><select id="est-tap-simular" onchange="setTapEstudio('simular', this.value)">${orden.map(x => opcion(x.pos, `TAP ${x.pos}${x.pos === String(tap.actual) ? ' (actual)' : ` (${signo(x.cambio)})`}${x === rt.recomendado ? ' · recomendado' : ''}`, sim.pos)).join('')}</select></div></div>`;
  if (sim.pos === String(tap.actual)) return html + '<div class="page-sub">Es la posición actual: elige otra para ver cómo quedarían los perfiles.</div></div>';
  const rol = { usuario: 0, transformador: 1, muestra: 2 };
  const lista = analizados.map((p, i) => ({ p, y: sim.puntos[i], antes: p.analisis.resumen })).sort((a, b) => (rol[a.p.rol] ?? 3) - (rol[b.p.rol] ?? 3));
  const estado = (dt, feb) => `<span class="tg ${dt ? 'verde' : 'rojo'}">${dt ? 'DT' : 'FT'} ${pct(feb)}</span>`;
  html += `<div class="est-sim-graf">${lista.map(({ p, y, antes }) => {
    const a = p.analisis; const l = a.lectura;
    // Opción elegida por el equipo: la medición de hoy en gris de fondo y la del TAP encima con los colores de fase
    const series = [
      ...a.fases.map(f => ({ nombre: `U${f} hoy`, color: GRIS_HOY[f] || GRIS_HOY[1], v: l.U[f].v })),
      ...a.fases.map(f => ({ nombre: `U${f} TAP ${sim.pos}`, color: COLOR_FASE[f], v: l.U[f].v.map(x => (x === null || x === undefined ? x : x * sim.factor)) })),
    ];
    return `<div class="est-sim-punto" data-punto="${esc(p.pid)}"><div class="est-sim-cab"><b>${esc(p.nombre || ROLES_PUNTO[p.rol])}</b><small>${esc(ROLES_PUNTO[p.rol] || '')}</small>
        <span class="est-sim-estado">Hoy ${estado(antes.validos > 0 && antes.febNoPer <= 0.05, antes.febNoPer)} → TAP ${esc(sim.pos)} ${estado(y.dt, y.febNoPer)}</span></div>
      ${graficaLinea({ id: `est-sim-${p.pid}`, titulo: `Tensión con TAP ${sim.pos} · ${p.nombre || ''}`, unidad: 'V', t: l.t, fechas: l.fechas, series, banda: { nominal: NOMINAL_BT, tol: a.tol, sup: NOMINAL_BT * (1 + a.tol), inf: NOMINAL_BT * (1 - a.tol) }, piso: NOMINAL_BT * 0.7 })}</div>`;
  }).join('')}</div>`;
  const todos = lista.every(x => x.y.dt);
  html += `<div class="aviso ${todos ? 'aviso-verde' : 'aviso-amarillo'}"><i class="ic ${todos ? 'ic-check' : 'ic-alerta'}"></i><div>${todos ? `Con TAP ${esc(sim.pos)} todos los puntos quedan dentro de tolerancia.` : `Con TAP ${esc(sim.pos)} queda fuera: ${esc(lista.filter(x => !x.y.dt).map(x => x.p.nombre || ROLES_PUNTO[x.p.rol]).join(', '))}.`}</div></div>`;
  return html + '</div>';
}

// Fotografías del memo (opción B, ficha por punto): secciones con sus fotos, pie, números marcados y leyenda
function bloqueFotosMemo(e, est) {
  const secs = numerarFotos(seccionesFotos(est.fotos));
  const src = e.fotosSrc || {};
  let html = `<div class="bloque est-fotos"><div class="bloque-head"><div class="bloque-titulo">Fotografías del memo</div><button class="b b-g b-chico" onclick="agregarSeccionFoto()"><i class="ic ic-plus"></i> Sección</button></div>
    <div class="page-sub">Una sección por punto (transformador, P13, medidor…). En el memo cada sección sale en la forma que elijas (1 grande + 2 chicas, una sola, dos a la mitad, cuatro chicas o tres en fila). Para poner un número sobre una foto toca "Marcar" y luego el lugar en la foto; el texto del número va en la leyenda.</div>`;
  const faltanAnexos = ANEXOS_FOTO.filter(ax => !secs.some(x => x.anexo === ax.clave));
  if (faltanAnexos.length) html += `<div class="fs-anexos"><span>Anexos con el mismo diseño:</span>${faltanAnexos.map(ax => `<button class="b b-g b-chico" onclick="agregarAnexoFoto(${jsArg(ax.clave)})"><i class="ic ic-plus"></i> ${ax.titulo}</button>`).join('')}</div>`;
  if (est.fotosQuitadas && !secs.length) html += `<div class="aviso aviso-azul"><i class="ic ic-info"></i> Las ${esc(est.fotosQuitadas.n)} fotos del memo se quitaron de la app el ${esc(String(est.fotosQuitadas.fecha).split('-').reverse().join('/'))} al cerrar el caso: van en el Word del memo que se descargó.</div>`;
  if (!secs.length) return html + '<div class="page-sub">Sin fotos: el memo deja el recuadro para pegarlas.</div></div>';
  secs.forEach((sec, si) => {
    const ley = leyendaSeccion(sec); const forma = formaSeccion(sec);
    html += `<div class="fs-sec" data-sid="${esc(sec.sid)}"><div class="fs-sec-cab">
        <input class="fs-titulo" value="${esc(sec.titulo || '')}" placeholder="Título (Transformador DS104107, Punto P13…)" ${sec.anexo ? 'readonly title="Anexo del memo"' : ''} onchange="setSeccionFoto(${jsArg(sec.sid)}, 'titulo', this.value)">
        <input class="fs-dato" value="${esc(sec.dato || '')}" placeholder="Dato a la derecha (P1 · 75 kVA · TAP 3)" onchange="setSeccionFoto(${jsArg(sec.sid)}, 'dato', this.value)">
        <span class="fs-sec-acc"><button class="b b-l b-chico" title="Subir" ${si ? '' : 'disabled'} onclick="moverSeccionFoto(${jsArg(sec.sid)}, -1)">↑</button><button class="b b-l b-chico" title="Bajar" ${si < secs.length - 1 ? '' : 'disabled'} onclick="moverSeccionFoto(${jsArg(sec.sid)}, 1)">↓</button><button class="b b-l b-chico" onclick="quitarSeccionFoto(${jsArg(sec.sid)})">Quitar sección</button></span></div>
      <textarea class="fs-resumen" rows="2" placeholder="Resumen corto de lo encontrado (opcional)" onchange="setSeccionFoto(${jsArg(sec.sid)}, 'resumen', this.value)">${esc(sec.resumen || '')}</textarea>
      <div class="fs-formas">${Object.entries(FORMAS_FOTOS).map(([k, f]) => `<button class="fs-forma ${forma === k ? 'on' : ''}" data-forma="${k}" onclick="setSeccionFoto(${jsArg(sec.sid)}, 'forma', ${jsArg(k)})"><span class="fs-ic fs-ic-${k}">${'<i></i>'.repeat({ grande2: 3, una: 1, dos: 2, cuatro: 4, tres: 3 }[k])}</span>${f.nombre}</button>`).join('')}</div>
      <div class="fs-fotos fs-forma-${forma}">`;
    sec.fotos.forEach((f, fi) => {
      const marcando = e.fotoMarcar === f.fid;
      const usados = [...new Set(sec.fotos.flatMap(x => x.marcas.map(m => Number(m.n))))].sort((a, b) => a - b);
      const nuevo = siguienteMarca(sec);
      const nSel = e.marcaN || nuevo;
      html += `<div class="fs-foto ${forma === 'grande2' && fi % 3 === 0 ? 'grande' : ''}" data-fid="${esc(f.fid)}">
        <div class="fs-img ${marcando ? 'marcando' : ''}" onclick="tocarFoto(event, ${jsArg(f.fid)})">${src[f.fid] ? `<img src="${src[f.fid]}" alt="Foto ${f.numero}">` : '<div class="fs-sin">Cargando…</div>'}
          ${f.marcas.map(m => `<span class="fs-marca" style="left:${m.x * 100}%;top:${m.y * 100}%" ${marcando ? `title="Quitar" onclick="quitarMarca(event, ${jsArg(f.fid)}, ${jsArg(m.mid)})"` : ''}>${esc(m.n)}</span>`).join('')}</div>
        <div class="fs-pie"><b>Foto ${f.numero}.</b><input value="${esc(f.pie || '')}" placeholder="Pie de la foto" onchange="setFoto(${jsArg(f.fid)}, 'pie', this.value)"></div>
        <div class="fs-acc"><button class="b b-l b-chico" title="Antes" ${fi ? '' : 'disabled'} onclick="moverFoto(${jsArg(f.fid)}, -1)">◀</button><button class="b b-l b-chico" title="Después" ${fi < sec.fotos.length - 1 ? '' : 'disabled'} onclick="moverFoto(${jsArg(f.fid)}, 1)">▶</button>
          <button class="b ${marcando ? 'b-p' : 'b-g'} b-chico" onclick="marcarFoto(${jsArg(f.fid)})">${marcando ? 'Listo' : 'Marcar'}</button><button class="b b-l b-chico" onclick="quitarFoto(${jsArg(f.fid)})">Quitar</button></div>
        ${marcando ? `<div class="fs-numeros"><span>Número:</span>${usados.map(n => `<button class="lev-chip ${nSel === n ? 'on' : ''}" onclick="elegirNumeroMarca(${n})">${n}</button>`).join('')}<button class="lev-chip ${nSel === nuevo ? 'on' : ''}" onclick="elegirNumeroMarca(${nuevo})">Nuevo (${nuevo})</button><small>Toca la foto donde va; toca un número puesto para quitarlo.</small></div>` : ''}</div>`;
    });
    html += `<label class="fs-subir"><i class="ic ic-subir"></i> Agregar fotos<input type="file" accept="image/*" multiple hidden onchange="subirFotos(${jsArg(sec.sid)}, this.files); this.value=''"></label></div>`;
    if (ley.length) html += `<div class="fs-leyenda"><div class="fs-leyenda-t">Leyenda</div>${ley.map(l => `<label><span class="fs-marca fija">${l.n}</span><input value="${esc(sec.leyenda?.[l.n] || '')}" placeholder="Qué señala el ${l.n}" onchange="setLeyendaFoto(${jsArg(sec.sid)}, ${l.n}, this.value)"></label>`).join('')}</div>`;
    html += '</div>';
  });
  return html + '</div>';
}
