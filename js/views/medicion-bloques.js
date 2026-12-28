// Bloques de una medición en el tiempo que comparten el análisis del reclamo, Graficar y las gráficas de campaña:
// días para acercar, interruptor de cortes, horas en que falla, día típico y la vista de cortes y huecos.
import { diasMedicion, diaTipico, duracion, estadoRegistros, eventosTension, fraseHoras, momento, pasoDe, resumenEventos } from '../domain/cortes.js';
import { LIMITE_INVALIDO, UMBRAL_FT } from '../domain/reclamo.js';
import { escapeHtml } from '../utils.js';
import { fmt, graficaTiempo } from './grafica-tiempo.js';

const esc = s => escapeHtml(s ?? '');
export const COLOR_FASE = { 1: '#2a78d6', 2: '#eb6834', 3: '#1baf7a', P: '#7c3aed' }; // P: el primario de un solo hilo
const decV = nominal => (nominal >= 1000 ? 0 : 1);

// Lo que se saca de una medición, una sola vez por medición (se dibuja con cada cambio de la app)
const memo = new WeakMap();
export function lecturaTiempo(s, { fases, nominal, tol }) {
  const clave = [fases.join(''), nominal, tol].join('/'); const g = memo.get(s); if (g?.clave === clave) return g.valor;
  const estados = estadoRegistros(s, { fases, nominal, tol }); const paso = pasoDe(s.t); const dias = diasMedicion(s, estados);
  const eventos = eventosTension(s, { fases, nominal });
  const valor = { estados, paso, dias, eventos, resumen: resumenEventos(s, eventos, { fases, nominal }), frase: fraseHoras(dias, paso) };
  memo.set(s, { clave, valor }); return valor;
}

const igual = (z, d) => z && Math.abs(z.desde - d.desde) < 1 && Math.abs(z.hasta - d.hasta) < 1;
// Todo o un solo día; el punto rojo marca los días con más del 5 % del tiempo fuera
export function chipsDias(zoom, dias) {
  if (dias.length < 2) return '';
  const chip = (on, texto, accion, clase = '', t = '') => `<button type="button" class="md-chip ${on ? 'on' : ''} ${clase}" aria-pressed="${!!on}" onclick="${accion}" ${t ? `title="${t}"` : ''}>${texto}</button>`;
  return `<div class="md-chips md-dias">${chip(!zoom, 'Todo', 'restablecerZoomReclamo()')}${dias.map(d => { const v = d.n - d.corte; const mal = v > 0 && d.fuera / v > UMBRAL_FT; return chip(igual(zoom, d), `${mal ? '<i></i>' : ''}${esc(d.etiqueta)}`, `setZoomReclamo(${d.desde}, ${d.hasta})`, '', mal ? `${fmt((d.fuera / v) * 100, 1)} % del día fuera de tolerancia` : ''); }).join('')}</div>`;
}
// Aviso del tramo que se ve cuando no es un día completo
export function tramoVisto(zoom, dias, inicio) {
  if (!zoom || dias.some(d => igual(zoom, d))) return '';
  const t = m => { const x = momento(inicio, m); return `${x.etiqueta} ${x.hora}`; };
  return `<div class="md-tramo"><span>Viendo del ${t(zoom.desde)} al ${t(zoom.hasta)}</span><button type="button" class="eqf-link" onclick="restablecerZoomReclamo()">Restablecer zoom</button></div>`;
}
// ── Máximos y mínimos ── (propuesta 2, elegida por el equipo) ex: extremosTension
const PARTES = [['max', 'Máximos', 'sobre el límite'], ['v', 'Promedio', 'fuera'], ['min', 'Mínimos', 'bajo el límite']];
const pct1 = p => `${fmt(p * 100, p > 0 && p < 0.1 ? 1 : 0)} %`;
// Barras de cuántos registros quedaron fuera y, si son muchos (más del 5 %), el aviso. Van en la tarjeta del DT/FT
export function barrasExtremos(ex, nominal) {
  if (!ex || !ex.validos || !(ex.max || ex.min)) return '';
  const dec = nominal >= 1000 ? 0 : 1; const lista = PARTES.filter(([k]) => ex[k]); const tope = Math.max(0.5, ...lista.map(([k]) => ex[k].pct)); const muchos = k => ex[k]?.pct > UMBRAL_FT;
  const avisos = [muchos('min') ? `Muchos mínimos bajos: ${fmt(ex.min.fuera)} de ${fmt(ex.validos)} registros bajo ${fmt(ex.inf, dec)}\u00a0V` : '', muchos('max') ? `Muchos máximos altos: ${fmt(ex.max.fuera)} de ${fmt(ex.validos)} registros sobre ${fmt(ex.sup, dec)}\u00a0V` : ''].filter(Boolean);
  return `<div class="md-ext"><small>Registros fuera del límite</small>${lista.map(([k, t]) => `<div class="${muchos(k) ? 'mal' : ''}" data-ext="${k}"><span>${t}</span><i><u style="width:${Math.min(100, (ex[k].pct / tope) * 100)}%"></u><s style="left:${(UMBRAL_FT / tope) * 100}%"></s></i><b>${pct1(ex[k].pct)}</b></div>`).join('')}${avisos.map(x => `<p class="md-ext-av">${x}</p>`).join('')}</div>`;
}
export const interruptorSeparar = separada => `<div class="md-sep"><span>Máximos y mínimos</span><div class="segmento" role="group" aria-label="Máximos y mínimos en la gráfica"><button type="button" class="${separada ? '' : 'active'}" aria-pressed="${!separada}" onclick="separarExtremos(false)">Juntos</button><button type="button" class="${separada ? 'active' : ''}" aria-pressed="${!!separada}" onclick="separarExtremos(true)">Separados</button></div></div>`;
// El panel de tensión en tres (máximos, promedio y mínimos), cada uno con sus registros fuera
export function separarPanel(panel, ex, de = 'de tensión') {
  return PARTES.filter(([k]) => k === 'v' || panel.series.some(s => s[k])).map(([k, t, donde], n) => ({ ...panel, id: panel.id + k, titulo: `${t} ${de}`, nota: ex?.[k] ? `${pct1(ex[k].pct)} ${donde}` : '',
    series: panel.series.map(s => ({ ...s, aparte: { max: 'máx', min: 'mín' }[k], v: s[k] || s.v, min: undefined, max: undefined })), marcaFuera: ex?.[k]?.estados, nombraCortes: n === 0 && panel.nombraCortes, alto: 0.8, divisiones: 4,
    minimo: ex ? { lejos: v => (k === 'max' ? v : k === 'min' ? -v : Math.abs(v - (ex.sup + ex.inf) / 2)) } : null }));
}

// La corriente en dos: la máxima y el promedio de cada registro, cada una con su escala (junta, un pico aplasta el promedio)
export const interruptorCorriente = separada => `<div class="md-sep"><span>Máximas de corriente</span><div class="segmento" role="group" aria-label="Corriente máxima y promedio en la gráfica"><button type="button" class="${separada ? '' : 'active'}" aria-pressed="${!separada}" onclick="separarCorriente(false)">Juntas</button><button type="button" class="${separada ? 'active' : ''}" aria-pressed="${!!separada}" onclick="separarCorriente(true)">Separadas</button></div></div>`;
export const corrienteSeparable = (I, fases) => fases.some(p => I[p]?.max);
export function separarCorriente(panel) {
  const tope = l => Math.max(0, ...l.flatMap(s => s.v.filter(Number.isFinite))); const nota = l => `la mayor, ${fmt(tope(l), 1)} A`;
  const max = panel.series.filter(s => s.max).map(s => ({ ...s, aparte: 'pico', v: s.max, min: undefined, max: undefined })); const prom = panel.series.map(s => ({ ...s, min: undefined, max: undefined }));
  return [{ ...panel, id: `${panel.id}max`, titulo: 'Corriente máxima', nota: [nota(max), panel.nota?.replace('máxima del trafo', 'trafo')].filter(Boolean).join('; '), series: max },
    // La línea del trafo solo si cabe sin aplastar el promedio
    { ...panel, id: `${panel.id}v`, titulo: 'Corriente promedio', nota: nota(prom), series: prom, lineas: (panel.lineas || []).filter(l => l.valor <= tope(prom) * 2) }];
}

export const interruptorCortes = sinCortes => `<div class="segmento md-cortes" role="group" aria-label="Cortes en la gráfica"><button type="button" class="${sinCortes ? '' : 'active'}" onclick="verConCortes(true)">Con cortes</button><button type="button" class="${sinCortes ? 'active' : ''}" onclick="verConCortes(false)">Sin cortes</button></div>`;

// ── Horas en que falla ──
export function tarjetaHoras({ dias, frase, resumen }) {
  const nivel = h => { if (!h.n) return 'nada'; if (h.fuera) { const f = h.fuera / h.n; return f <= 0.3 ? 'f1' : f <= 0.55 ? 'f2' : f <= 0.8 ? 'f3' : 'f4'; } return h.corte ? 'cx' : 'ok'; };
  const texto = (d, k, h) => `${d.etiqueta}, ${String(k).padStart(2, '0')}:00: ${!h.n ? 'sin datos' : h.fuera ? `${fmt((h.fuera / h.n) * 100)} % de la hora fuera de tolerancia` : h.corte ? 'sin tensión' : 'dentro'}`;
  const falla = dias.some(d => d.fuera);
  const filas = dias.map(d => `<div class="md-hf"><b>${esc(d.etiqueta)}</b>${d.horas.map((h, k) => `<button type="button" class="md-h ${nivel(h)}" title="${texto(d, k, h)}" aria-label="${texto(d, k, h)}" ${h.n ? `onclick="setZoomReclamo(${d.desde}, ${d.hasta})"` : 'disabled'}></button>`).join('')}</div>`).join('');
  const cab = `<div class="md-hf md-hc"><b></b>${Array.from({ length: 24 }, (_, h) => `<span class="${h % 4 ? 'dos' : ''}">${h % 2 ? '' : h}</span>`).join('')}</div>`;
  const ley = [['ok', 'dentro'], ...(falla ? [['f1', 'un cuarto de hora'], ['f2', 'media'], ['f3', 'tres cuartos'], ['f4', 'toda la hora']] : []), ...(resumen.totales || resumen.fase ? [['cx', 'sin tensión']] : [])];
  return `<section class="eqf-caja md-horas"><div class="eqf-t">Horas en que falla</div><p class="md-frase">${frase ? `<b>${esc(frase.principal)}</b> ${esc(frase.detalle)}` : 'Ningún registro válido queda fuera de tolerancia.'}</p>
    <div class="md-mapa">${cab}${filas}</div><div class="graf-leyenda md-hl">${ley.map(([k, t]) => `<span><i class="md-h ${k}"></i>${t}</span>`).join('')}</div></section>`;
}

// ── Un día típico ──
export function tarjetaTipico(s, { fases, nominal, banda, estados }) {
  const conI = fases.filter(p => s.I?.[p]?.v?.some(v => v > 0));
  const d = diaTipico(s, { ...Object.fromEntries(fases.map(p => [`U${p}`, s.U[p].v])), ...Object.fromEntries(conI.map(p => [`I${p}`, s.I[p].v])) }, estados); if (!d) return '';
  const de = (letra, lista) => lista.map(p => ({ nombre: `Fase ${p}`, fila: p, color: COLOR_FASE[p], ...d.series[letra + p] }));
  return `<section class="eqf-caja md-tipico"><div class="eqf-t">Un día típico <span>Promedio de ${d.dias} días</span></div>
    ${graficaTiempo({ id: 'tipico', t: d.t, inicio: '01/01/2024 00:00:00', ventana: { desde: 0, hasta: 1440 }, soloHora: true, sinSaltos: true, paneles: [{ id: 'tip-u', titulo: 'Tensión', unidad: 'V', series: de('U', fases), banda, alto: 0.8, decValor: decV(nominal), textoSombra: 'del día más bajo al más alto' }, conI.length ? { id: 'tip-i', titulo: 'Corriente', unidad: 'A', series: de('I', conI), desdeCero: true, alto: 0.55, divisiones: 3, decValor: 1 } : null] })}</section>`;
}

// ── Cortes y huecos ──
const NOMBRE_EVENTO = { total: 'Corte total', fase: 'Sin tensión en una fase', hueco: 'Hueco corto', registro: 'Sin registros' };
const fasesTexto = (e, fases) => (fases.length === 1 ? 'La fase medida' : e.fases.length === fases.length ? (fases.length === 2 ? 'Las dos fases' : 'Las tres fases') : `Fase ${e.fases.join(' y ')}`);
const cuando = (s, e) => { const a = momento(s.inicio, e.desde); const b = momento(s.inicio, e.hasta); return a.inicioDia === b.inicioDia ? `${a.etiqueta}, ${a.hora}${e.hasta > e.desde ? ` a ${b.hora}` : ''}` : `${a.etiqueta} ${a.hora} al ${b.etiqueta} ${b.hora}`; };
const dura = (e, paso) => (e.tipo === 'hueco' ? (e.registros > 1 ? `${e.registros} registros` : `< ${paso} min`) : duracion(e.minutos));
export function vistaCortes(s, { fases, nominal, lectura, elegido, vista }) {
  const { eventos, resumen, paso } = lectura; const dec = decV(nominal);
  if (!(nominal > 0)) return '<section class="eqf-caja"><div class="eqf-t">Cortes y huecos</div><p class="md-frase">Escribe la tensión nominal para encontrar los cortes.</p></section>';
  if (!eventos.length) return `<section class="eqf-caja md-ev"><div class="eqf-t">Cortes y huecos</div><p class="md-frase"><b>Sin cortes ni huecos.</b> En toda la medición la tensión se mantuvo sobre el 70 % del nominal (${fmt(nominal * LIMITE_INVALIDO)} V)${s.U[fases[0]]?.min ? ', también en las mínimas' : ''}.</p></section>`;
  // Sin elegir ninguno, se ve de cerca el que más duró
  elegido ??= eventos.reduce((m, e, i) => ((e.tipo === 'hueco' ? 0 : e.minutos) > (eventos[m].tipo === 'hueco' ? 0 : eventos[m].minutos) ? i : m), 0);
  const t = s.t; const largo = t[t.length - 1] - t[0] + paso || 1; const px = m => ((m - t[0]) / largo) * 100;
  const dato = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
  const nums = `<div class="md-nums">${dato(resumen.totales, resumen.totales === 1 ? 'corte total' : 'cortes totales')}${dato(resumen.minutosSin ? duracion(resumen.minutosSin) : '0 min', 'con alguna fase sin tensión')}${dato(resumen.huecos, resumen.huecos === 1 ? 'hueco corto' : 'huecos cortos')}${dato(`${fmt(resumen.conTension * 100, resumen.conTension > 0.9995 || resumen.conTension < 0.9 ? 0 : 1)} %`, fases.length === 1 ? 'del tiempo con tensión' : 'del tiempo con tensión en todas las fases')}</div>`;
  const tira = `<div class="md-tiras">${fases.map(p => `<div class="md-tira"><span>Fase ${p}</span><div>${eventos.map((e, i) => (e.fases.includes(String(p)) ? `<button type="button" class="${e.tipo}" style="left:${px(e.desde)}%;width:${px(e.desde + Math.max(paso, e.minutos)) - px(e.desde)}%" onclick="verEventoReclamo(${i})" title="${esc(NOMBRE_EVENTO[e.tipo])}, ${esc(cuando(s, e))}" aria-label="${esc(NOMBRE_EVENTO[e.tipo])}, ${esc(cuando(s, e))}"></button>` : '')).join('')}</div></div>`).join('')}
    <div class="md-tira md-tira-x"><span></span><div>${lectura.dias.filter(d => Math.min(d.hasta, t[t.length - 1]) - Math.max(d.desde, 0) > 800).map((d, i, l) => `<span class="${l.length > 8 && i % 2 ? 'otra' : ''}" style="left:${px(d.desde + 720)}%">${d.etiqueta.replace(/^(\S+)/, '<em>$1</em>')}</span>`).join('')}</div></div></div>`;
  const TOPE = 40; const fila = (e, i) => `<button type="button" class="md-e ${i === elegido ? 'on' : ''}" aria-pressed="${i === elegido}" onclick="verEventoReclamo(${i})"><i class="${e.tipo}"></i><b>${NOMBRE_EVENTO[e.tipo]}</b><span class="c">${esc(cuando(s, e))}</span><span class="d">${dura(e, paso)}</span><span class="f">${fasesTexto(e, fases)}</span>
      <span class="a"><em>Antes </em>${e.antes === null ? '—' : `${fmt(e.antes, dec)} V`}</span><span class="m"><em>Bajó a </em>${e.minima === null ? '—' : `${fmt(e.minima, dec)} V`}</span><span class="v"><em>Al volver </em>${e.volver === null ? '—' : `${fmt(e.volver, dec)} V`}</span><span class="p"><em>Pico de corriente </em>${e.pico === null ? '—' : `${fmt(e.pico, 1)} A`}</span></button>`;
  const lista = eventos.map(fila); const mostrar = vista?.todos ? lista : lista.slice(0, TOPE);
  let html = `<section class="eqf-caja md-ev"><div class="eqf-t">Cortes y huecos <span>Toca uno para acercarlo</span></div>${nums}${tira}
    <div class="md-lista"><div class="md-e md-et"><i></i><b>Evento</b><span class="c">Cuándo</span><span class="d">Duración</span><span class="f">Fases</span><span class="a">Antes</span><span class="m">Bajó a</span><span class="v">Al volver</span><span class="p">Pico de corriente</span></div>${mostrar.join('')}</div>
    ${lista.length > mostrar.length ? `<button type="button" class="eqf-mas" onclick="verTodosEventos()">Ver los ${lista.length} eventos</button>` : ''}
    <p class="md-nota">Sin tensión es menos del 70 % del nominal (${fmt(nominal * LIMITE_INVALIDO)} V), como los registros inválidos. La duración cuenta registros completos de ${paso} min, así que es aproximada; un hueco es cuando solo la mínima del registro bajó.</p></section>`;
  const e = eventos[elegido]; if (e) html += acercado(s, { fases, nominal, e, eventos, paso });
  return html;
}
// El evento de cerca, con la tensión desde 0 y la corriente antes y después
function acercado(s, { fases, nominal, e, eventos, paso }) {
  const lado = Math.min(1440, Math.max(180, paso * 8, e.minutos * 0.6)); const ventana = { desde: e.desde - lado, hasta: e.hasta + lado }; const dec = decV(nominal);
  const conMin = e.tipo === 'hueco';
  const serie = (g, letra) => fases.filter(p => g?.[p]?.v).map(p => ({ nombre: `Fase ${p}`, fila: p, color: COLOR_FASE[p], v: g[p].v, ...(letra === 'I' ? { min: g[p].max ? g[p].v : undefined, max: g[p].max } : { min: g[p].min, max: g[p].max }) }));
  const conI = serie(s.I, 'I');
  return `<section class="eqf-caja md-cerca"><div class="eqf-t">${NOMBRE_EVENTO[e.tipo]}, ${esc(cuando(s, e))} <span>Escala desde 0 V</span></div>
    ${graficaTiempo({ id: 'evento', t: s.t, inicio: s.inicio, ventana, eventos: eventos.filter(x => x.tipo !== 'hueco'), paneles: [
    { id: 'ev-u', titulo: 'Tensión', unidad: 'V', series: serie(s.U, 'U'), lineas: [{ valor: nominal, nombre: `${fmt(nominal)} V` }], desdeCero: true, escalon: !conMin, nombraCortes: true, decValor: dec, alto: 1 },
    conI.length ? { id: 'ev-i', titulo: 'Corriente', unidad: 'A', series: conI, desdeCero: true, escalon: !conMin, decValor: 1, divisiones: 3, alto: 0.6, nota: e.pico !== null && e.volver !== null ? `pico al volver ${fmt(e.pico, 1)} A` : '' } : null] })}</section>`;
}
