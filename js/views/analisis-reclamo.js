// Análisis de una medición ("todo en un tiempo", elegido por el equipo): las macros Graficar y Armónicos a partir de los
// dos TXT, en una pantalla con cinco vistas: Medición, Cortes, Armónicos, TAP y Datos. La usan el análisis del reclamo
// (se guarda) y Graficar (no se guarda). Las gráficas salen de grafica-tiempo.js y medicion-bloques.js.
import {
  analizarArmonicos, analizarTension, ARMONICAS, catalogoSeries, LIMITE_INVALIDO, tituloCombo, CARGA_ALERTA, DATI_LIM, LIMITE_PST, NIVELES, PERC_MAX,
  campoDeMinutos, extremosTension, minimosTension, cargaPorConfirmar, corregirCarga, estadisticas, factorMultiplicador, nominalPrimarioSugerida, proyeccionPrimario, resumenPrimario, tolPrimario, leerTension, minutosDeCampo, P_UMBRAL, recortarTXT, revertirTension, resumenGuardado, textoP95Corriente, TIPOS_RED, UMBRAL_FT, VDAT_LIM,
} from '../domain/reclamo.js';
import { diagnosticarArmonicos } from '../domain/diagnostico.js';
import { minutosDeFecha } from '../domain/analisis.js';
import { claveExpediente, instaladaPorContratista } from '../domain/expedientes.js';
import { normalizarInspeccion } from '../domain/inspeccion.js';
import { compararPosiciones, factorTap, tapRecomendado, PLACAS_TAP, placaDe, POSICIONES, proyectarU, resumenProyectado, totalesFases } from '../domain/tap.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { heroSeccion, htmlPistas } from './componentes.js';
import { fmt, graficaBarras, graficaTiempo } from './grafica-tiempo.js';
import { barrasExtremos, chipsDias, COLOR_FASE, interruptorCortes, corrienteSeparable, interruptorCorriente, interruptorSeparar, lecturaTiempo, separarCorriente, separarPanel, tarjetaHoras, tarjetaTipico, tramoVisto, vistaCortes } from './medicion-bloques.js';
import { pistasMedicion } from '../domain/pistas.js';

const esc = s => escapeHtml(s ?? '');

// ── Cálculo (memorizado: render() se llama con cualquier cambio de la app) ──
// Los armónicos solo dependen del TXT y de las fases; la tensión, además, del nominal, la red y el trafo.
const memo = { lectura: {}, completa: {}, recorteT: {}, recorteA: {}, revertida: {}, tension: {}, armonicos: {} };
function memorizar(caja, entradas, calcular) {
  if (caja.entradas && caja.entradas.length === entradas.length && caja.entradas.every((x, i) => x === entradas[i])) return caja.valor;
  caja.entradas = entradas; caja.valor = calcular();
  return caja.valor;
}
// Análisis activo: el del reclamo abierto o, en la pestaña Graficar, el rápido (sin guardar)
export const analisisActivo = () => state.analisisReclamo || (state.tab === 'graficar' ? state.graficar : null);

export function calculoReclamo(a = analisisActivo()) {
  if (!a) return null;
  const p = a.params || {};
  const tol = TIPOS_RED[p.red]?.tol || 0;
  // Recorte: solo los registros del tramo elegido (tensión y armónicos)
  const r = p.recorte || {}; const desde = minutosDeCampo(r.desde); const hasta = minutosDeCampo(r.hasta);
  // Sin TXT de tensión (15 min, 74 columnas), la tensión, corriente y PST salen del de 10 minutos, que también los trae
  // (sin máximos, mínimos ni STOTAL; pedido del equipo)
  const fuenteT = a.tension || (a.armonicos && /(^|,)U1 \[V\](,|$)/.test(String(a.armonicos.texto).split(/\r?\n/, 1)[0]) ? a.armonicos : null);
  const txtT = memorizar(memo.recorteT, [fuenteT?.texto, desde, hasta], () => recortarTXT(fuenteT?.texto, desde, hasta));
  const txtA = memorizar(memo.recorteA, [a.armonicos?.texto, desde, hasta], () => recortarTXT(a.armonicos?.texto, desde, hasta));
  const leida = memorizar(memo.lectura, [txtT], () => (txtT ? leerTension(txtT) : null));
  // Multiplicador revertido: la tensión dividida para trabajar con la del secundario
  const rev = factorMultiplicador(p.revertirV);
  // STOTAL: con el multiplicador revertido o confirmado como proyección, se divide entre el mismo factor
  const fCarga = rev || factorMultiplicador(p.cargaFactor);
  const d = leida && (rev || fCarga) ? memorizar(memo.revertida, [leida, rev, fCarga], () => corregirCarga(rev ? revertirTension(leida, rev) : leida, fCarga)) : leida;
  // Pregunta: la tensión viene en MT y trae STOTAL, sin multiplicador revertido ni respuesta todavía
  const preguntaCarga = leida && !rev && !p.cargaRevisada ? cargaPorConfirmar(leida, p.relV) : null;
  const t = d ? memorizar(memo.tension, [d, p.fases, p.nominal, p.red, p.kva, p.vll],
    () => analizarTension(d, { fases: p.fases || 3, nominal: Number(p.nominal) || 0, tol, kva: Number(p.kva) || 0, vll: Number(p.vll) || 0 })) : null;
  const arm = memorizar(memo.armonicos, [txtA, p.fases], () => (txtA ? analizarArmonicos(txtA, p.fases || 3) : null));
  // La medición completa (para el aviso del recorte y los límites de las fechas)
  const recortada = desde !== null || hasta !== null;
  const completa = recortada ? memorizar(memo.completa, [a.tension?.texto || a.armonicos?.texto], () => { const tx = a.tension?.texto || a.armonicos?.texto; const l = tx ? leerTension(tx) : null; return l ? { n: l.n, inicio: l.inicio, fin: l.fin } : null; }) : null;
  // Proyección al primario y, si la medición se valida en el primario, su DT/FT es el que cuenta (confirmado)
  const primario = d && t ? calculoPrimario(p, d, t) : null;
  const cuentaPrimario = !!(p.primarioValida && primario?.r);
  return { d, t, arm, tol, recortada, completa, preguntaCarga, tensionDe10: !!d && !a.tension, primario, cuentaPrimario, resumenCuenta: cuentaPrimario ? primario.r : t?.resumen || null };
}
// Mínimos de la medición (en el primario si ahí se valida)
export function minimosReclamo(c, p) {
  if (!c?.d || !c.t) return null;
  if (c.cuentaPrimario) return minimosTension(c.primario.P.U, Object.keys(c.primario.P.U), c.primario.nomP, c.primario.tolP);
  return minimosTension(c.d.U, c.t.fases, Number(p?.nominal) || 0, c.tol);
}
const extremosDe = (a, c) => (c.d && c.t ? extremosTension(c.d.U, c.t.fases, Number(a.params.nominal) || 0, c.tol) : null);
const extremosPrimario = pr => (pr?.P && !pr.falta ? extremosTension(pr.P.U, Object.keys(pr.P.U), pr.nomP, pr.tolP) : null);
function calculoPrimario(p, d, t) {
  const factor = factorMultiplicador(p.primarioV);
  if (!factor) return null;
  const unHilo = !!p.primarioUnHilo;
  const P = proyeccionPrimario(d, t, t.fases, factor, { unHilo });
  if (!P || P.falta) return { factor, unHilo, P, falta: !!P?.falta };
  const sugerida = nominalPrimarioSugerida(P);
  const nomP = Number(p.primarioNominal) || sugerida || 0;
  const tolP = tolPrimario(p.red);
  return { factor, unHilo, P, sugerida, nomP, tolP, r: resumenPrimario(P, p.fases || 3, nomP, tolP) };
}

// Del primer al último registro de los TXT cargados: { desde, hasta } (texto como viene en el TXT)
export function periodoParcial(c) {
  const fuente = c?.d || (c?.arm?.n ? c.arm : null);
  return fuente?.inicio && fuente?.fin ? { desde: String(fuente.inicio), hasta: String(fuente.fin) } : null;
}

// ── Lo que se dibuja ──

const aviso = (texto, color = 'amarillo') => `<div class="cft-av ${color}"><i class="ic ic-${color === 'azul' ? 'info' : 'alerta'}"></i><span>${texto}</span></div>`;
const bandaDe = (nominal, tol) => (nominal > 0 ? { nominal, tol, sup: nominal * (1 + tol), inf: nominal * (1 - tol) } : null);
const veces = f => (Math.round(f * 10000) / 10000).toLocaleString('es-SV', { maximumFractionDigits: 4 });

// Lo común a las vistas: fases, nominal, banda y la lectura en el tiempo (días, cortes, horas)
function datosDe(a, c) {
  const { d, t, tol } = c; const nominal = Number(a.params.nominal) || 0; const fases = t.fases;
  return { d, t, tol, nominal, fases, banda: bandaDe(nominal, tol), piso: nominal > 0 ? nominal * LIMITE_INVALIDO : null, lec: lecturaTiempo(d, { fases, nominal, tol }), dec: nominal >= 1000 ? 0 : 1 };
}
// Máximo, promedio y mínimo sin los registros sin tensión (un corte no es la tensión mínima de la medición)
const validas = (arr, estados) => estadisticas(arr.map((v, i) => (estados[i] === 'x' ? null : v)));
const conRango = (g, p) => ({ v: g[p].v, min: g[p].min || undefined, max: g[p].max || undefined });

// Variables que se pueden ver juntas, cada una en su panel con el mismo tiempo
const VARIABLES = [['tension', 'Tensión'], ['corriente', 'Corriente'], ['carga', 'Carga'], ['pst', 'PST'], ['primario', 'Primario'], ['armonicos', 'Armónicos']];
export const VARIABLES_INICIALES = ['tension', 'corriente', 'carga', 'primario'];
function disponibles(c) {
  const { d, t } = c; const hay = g => t.fases.some(p => g?.[p]);
  return { tension: true, corriente: hay(d.I), carga: !!t.S, pst: hay(d.PST), primario: !!c.primario?.P && !c.primario.falta, armonicos: !!c.arm?.n };
}
const deFase = (p, extra) => ({ nombre: `U${p}`, leyenda: `Fase ${p}`, fila: String(p), filaNombre: `fase ${p}`, color: COLOR_FASE[p], ...extra });

const puedeSepararse = (d, fases) => fases.some(p => d.U[p].min && d.U[p].max);
function panelesDe(a, c, x) {
  const { d, t, fases, nominal, banda, piso, lec, dec } = x; const hay = disponibles(c); const ver = k => hay[k] && (a.ver || VARIABLES_INICIALES).includes(k); const conCortes = !a.sinCortes;
  const out = [];
  const partir = a.separada && puedeSepararse(d, fases); const poner = (panel, ex, de) => out.push(...(partir ? separarPanel(panel, ex, de) : [panel]));
  if (ver('tension')) poner({ id: 'u', titulo: 'Tensión', unidad: 'V', series: fases.map(p => deFase(p, conRango(d.U, p))), banda, piso, conCortes, marcaFuera: lec.estados, nombraCortes: conCortes, alto: 1.35, divisiones: 7, decValor: dec, minimo: banda ? { lejos: v => Math.abs(v / nominal - 1) } : null }, partir ? extremosDe(a, c) : null);
  if (ver('primario')) {
    const pr = c.primario; const cols = columnasPrimario(pr, fases);
    poner({ id: 'up', titulo: 'Tensión en el primario', unidad: 'V', nota: `× ${veces(pr.factor)}${pr.unHilo ? ' sobre U1 + U2' : ''}`, series: cols.map(k => ({ nombre: k === 'P' ? 'U primario' : `U${k}`, leyenda: k === 'P' ? 'Primario' : `Fase ${k}`, fila: `pr${k}`, filaNombre: k === 'P' ? 'primario' : `primario, fase ${k}`, color: COLOR_FASE[k], v: pr.P.U[k].v, min: pr.P.U[k].min || undefined, max: pr.P.U[k].max || undefined })), banda: pr.nomP ? bandaDe(pr.nomP, pr.tolP) : null, piso: pr.nomP ? pr.nomP * LIMITE_INVALIDO : null, conCortes, decValor: 0 }, partir ? extremosPrimario(pr) : null, 'en el primario');
  }
  if (ver('corriente')) {
    const conI = fases.filter(p => d.I[p]); const tope = Math.max(0, ...conI.map(p => t.I.max[p]?.max ?? t.I.v[p]?.max ?? 0)); const im = t.iMaxTrafo; const cabe = im && im <= tope * 2;
    const panel = { id: 'i', titulo: 'Corriente', unidad: 'A', nota: im && !cabe ? `máxima del trafo ${fmt(im, 1)} A` : '', series: conI.map(p => ({ ...deFase(p), nombre: `U${p}`, v: d.I[p].v, ...(d.I[p].max ? { min: d.I[p].v, max: d.I[p].max } : {}) })), desdeCero: true, lineas: cabe ? [{ valor: im, nombre: `trafo ${fmt(im, 1)} A`, tipo: 'trafo' }] : [], alto: 0.7, divisiones: 3, decValor: 1 };
    out.push(...(a.corrienteAparte && corrienteSeparable(d.I, fases) ? separarCorriente(panel) : [panel]));
  }
  if (ver('carga')) {
    const kva = Number(a.params.kva) || 0; const max = t.carga?.max;
    out.push({ id: 'carga', titulo: 'Carga', unidad: 'kVA', nota: kva && max ? `máx ${fmt((max / kva) * 100)} % del trafo` : 'escribe los kVA en Datos', series: [{ nombre: 'Carga', leyenda: false, fila: 'carga', filaNombre: 'de carga', color: '#475569', v: t.S, area: true }], desdeCero: true, lineas: kva ? [{ valor: kva, nombre: `${fmt(kva)} kVA`, tipo: 'trafo' }, ...(max > kva * 0.5 ? [{ valor: kva * CARGA_ALERTA, nombre: '85 %', tipo: 'alerta' }] : [])] : [], alto: 0.55, divisiones: 3, decValor: 1 });
  }
  if (ver('pst')) out.push({ id: 'pst', titulo: 'Flicker', unidad: 'PST', series: fases.filter(p => d.PST[p]).map(p => ({ ...deFase(p), v: d.PST[p] })), desdeCero: true, lineas: [{ valor: LIMITE_PST, nombre: 'límite 1' }], alto: 0.6, divisiones: 3, decValor: 2 });
  if (ver('armonicos')) {
    const arm = c.arm; const corre = minutosDeFecha(arm.inicio) - minutosDeFecha(d.inicio); const ta = arm.t.map(m => m + corre);
    out.push(...panelesArmonicos(arm, ta));
  }
  return out;
}
const panelesArmonicos = (arm, t) => [['vdat', 'VDAT', arm.VDAT, VDAT_LIM], ['dati', 'DATI', arm.DATI, DATI_LIM]].map(([id, titulo, g, lim]) => ({ id, titulo, unidad: '%', t, series: arm.fases.filter(p => g[p]).map(p => ({ ...deFase(p), nombre: `${titulo} F${p}`, fila: `${id}${p}`, filaNombre: `${titulo} fase ${p}`, v: g[p] })), desdeCero: true, lineas: [{ valor: lim, nombre: `límite ${lim} %` }], alto: 0.6, divisiones: 3, decValor: 2 }));

function tablaArmonicos(lista, fases, nf) {
  return `<div class="tabla-scroll"><table class="tabla-est tabla-arm"><thead><tr><th>Parámetro</th><th>Límite</th>${['1', '2', '3'].map(p => `<th>Fase ${p}</th>`).join('')}</tr></thead><tbody>
    ${lista.map((f, i) => `<tr class="${i === 0 ? 'total' : ''}"><td>${esc(f.nombre)}</td><td>${esc(f.limTxt)}</td>${['1', '2', '3'].map(p => {
      const x = f.fases[p];
      if (!x || Number(p) > nf) return '<td class="na">N/A</td>';
      // Corriente: en % con carga, en amperios sin carga (P < 3.5 kW); el DATI sin carga no aplica
      const valor = x.cargados !== undefined ? esc(textoP95Corriente(f, x)) : `${fmt(x.p95, 3)} %`;
      return `<td class="${x.cumple ? 'ok' : 'mal'}" title="${x.exc} intervalos fuera (${fmt(x.pct, 2)} % del tiempo)">${valor}<small>${fmt(x.pct, 1)} % fuera</small></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ── Datos y archivos ──

const tarjeta = (titulo, der, contenido, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t">${titulo}${der ? ` ${der}` : ''}</div>${contenido}</section>`;

function bloqueArchivos(a, c) {
  const fila = (tipo, titulo, sub, info) => {
    const f = a[tipo];
    return `<div class="an-arch ${f ? 'lleno' : ''}"><div><b>${titulo}</b><small>${f ? `${esc(f.nombre)}${info ? ', ' + info : ''}` : sub}</small></div>${f ? '<i class="ic ic-check"></i>' : ''}</div>`;
  };
  const infoT = c?.d && a.tension ? `${c.d.n} registros, ${c.d.columnas} columnas` : a.tension ? 'no se pudo leer' : '';
  const hay = a.tension || a.armonicos;
  return `<section class="eqf-caja an-archivos"><div class="eqf-t">Archivos</div>${fila('tension', 'Tensión', 'TXT de 74 columnas, con máximos y mínimos', infoT)}${fila('armonicos', 'Armónicos', 'TXT de 10 minutos, de 197 columnas', c?.arm ? `${c.arm.n} registros` : '')}
    <label class="inst-prim ${hay ? 'sec' : ''} an-subir"><i class="ic ic-subir"></i> ${hay ? 'Cambiar TXT' : 'Subir los TXT'}<input type="file" accept=".txt,text/plain" multiple hidden onchange="subirTXTReclamo(this.files); this.value=''"></label>
    <p class="md-nota">Puedes subir los dos a la vez, o arrastrarlos hasta aquí. La app reconoce cuál es cuál.</p></section>`;
}

const opcionSel = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${label}</option>`;
function datosMedicion(p) {
  return `<div class="form-analisis">
      <div class="field"><label>Usuario o empresa</label><input id="ar-usuario" value="${esc(p.usuario)}" onchange="setParamReclamo('usuario', this.value)" placeholder="Aparece en los títulos del Excel"></div>
      <div class="field"><label>Tipo de instalación</label><select id="ar-fases" onchange="setParamReclamo('fases', this.value)">${opcionSel(1, 'Monofásico', p.fases)}${opcionSel(2, 'Bifásico', p.fases)}${opcionSel(3, 'Trifásico', p.fases)}</select></div>
      <div class="field"><label>Tensión nominal (V)</label><input id="ar-nominal" inputmode="numeric" list="ar-niveles" value="${esc(p.nominal)}" onchange="setParamReclamo('nominal', this.value)"><datalist id="ar-niveles">${NIVELES.map(n => `<option value="${n}">`).join('')}</datalist></div>
      <div class="field"><label>Urbanidad y red</label><select id="ar-red" onchange="setParamReclamo('red', this.value)">${Object.entries(TIPOS_RED).map(([k, x]) => opcionSel(k, `${x.label} (±${Math.round(x.tol * 100)} %)`, p.red)).join('')}</select></div>
    </div>`;
}
function datosTrafo(p) {
  return `<div class="form-analisis">
      <div class="field"><label>Capacidad del trafo (kVA)</label><input id="ar-kva" inputmode="decimal" value="${esc(p.kva)}" onchange="setParamReclamo('kva', this.value)" placeholder="Para corriente máxima y cargabilidad"></div>
      <div class="field"><label>Voltaje L-L de salida del trafo (V)</label><input id="ar-vll" inputmode="decimal" value="${esc(p.vll)}" onchange="setParamReclamo('vll', this.value)" placeholder="Para la corriente máxima del trafo"></div>
      <div class="field"><label>Relación de voltaje (TP)</label><input id="ar-relv" value="${esc(p.relV || '')}" onchange="setParamReclamo('relV', this.value)" placeholder="Ej. 22290/240 · para el informe"></div>
      <div class="field"><label>Relación de corriente (TC)</label><input id="ar-reli" value="${esc(p.relI || '')}" onchange="setParamReclamo('relI', this.value)" placeholder="Ej. 800/5 · para el informe"></div>
    </div>`;
}
function revertirMultiplicador(p) {
  return `<div class="field revertir-mult"><label>Revertir multiplicador de tensión</label><input id="ar-revertir" value="${esc(p.revertirV || '')}" onchange="setParamReclamo('revertirV', this.value)" placeholder="Ej. 22900/240 o 95.42">
      <div class="page-sub">Si la medición ya viene multiplicada (en MT), la tensión se divide entre este multiplicador para trabajar con la del secundario (BT): gráficas, FebNoPer, proyección de TAP, Excel e informe. La corriente no cambia; la STOTAL (cargabilidad) también se divide. Déjalo vacío para usar la medición tal cual.</div></div>`;
}
// Proyectar al primario: los datos (multiplicador, un hilo, nominal y si la medición se valida en el primario)
function configPrimario(p, c) {
  const pr = c.primario; const unHilo = !!p.primarioUnHilo;
  let html = `<div class="bloque-primario"><div class="an-sub">Proyectar al primario</div>
    <div class="field"><label>Multiplicador o relación del trafo</label><input id="ar-primario" value="${esc(p.primarioV || '')}" onchange="setParamReclamo('primarioV', this.value)" placeholder="${unHilo ? 'Relación de placa, ej. 7620/240' : 'Ej. 13200/240 o 55'}">
      <div class="page-sub">La tensión medida (máximos, promedio y mínimos) se multiplica por este factor para verla en el primario. Déjalo vacío para no proyectar.</div></div>
    <label class="check-primario"><input type="checkbox" id="ar-primario-hilo" ${unHilo ? 'checked' : ''} onchange="setParamReclamo('primarioUnHilo', this.checked)"> Trafo monofásico 120/240 (un hilo en el primario)
      <small>Medido en estrella con U1 y U2 de 120 V: las dos son mitades del mismo devanado. Primario = (U1 + U2) × relación de placa contra los 240 V (ej. 7620/240).</small></label>`;
  if (p.primarioV && !factorMultiplicador(p.primarioV)) return html + aviso('Escribe el multiplicador como 13200/240 o como un número (55).') + '</div>';
  if (pr && !pr.falta) {
    html += `<div class="page-sub">Factor: × ${(Math.round(pr.factor * 10000) / 10000).toLocaleString('es-SV', { maximumFractionDigits: 4 })}${pr.unHilo ? ' · sobre U1 + U2' : ''}</div>
      <div class="field"><label>Tensión nominal del primario (V)</label><input id="ar-primario-nominal" inputmode="numeric" list="ar-niveles" value="${esc(p.primarioNominal || pr.sugerida || '')}" onchange="setParamReclamo('primarioNominal', this.value)">
      <div class="page-sub">${p.primarioNominal ? '' : 'Sugerida: el nivel estándar más cercano a lo proyectado. Cámbiala si es otra. '}Límites con la tolerancia de MT, ${String(p.red || '').startsWith('rural') ? 'rural' : 'urbano'} ±${Math.round(pr.tolP * 100)} %${pr.nomP ? ` (${fmt(pr.nomP * (1 - pr.tolP))} a ${fmt(pr.nomP * (1 + pr.tolP))} V)` : ''}.</div></div>
      <label class="check-primario"><input type="checkbox" id="ar-primario-valida" ${p.primarioValida ? 'checked' : ''} onchange="setParamReclamo('primarioValida', this.checked)"> La medición se valida en el primario
        <small>El DT/FT que se guarda en el reclamo, el seguimiento FT y el informe salen del primario; el secundario queda como referencia.</small></label>`;
  } else if (pr?.falta) html += aviso('Para un solo hilo se necesitan U1 y U2 en el TXT.');
  return html + '</div>';
}

// Tramo que se analiza: desde / hasta (fecha y hora), el que se ve en la gráfica o la medición completa
function bloqueRecorte(a, c) {
  if (!a.tension && !a.armonicos) return '';
  const r = a.params.recorte || {}; const fuente = c.completa || c.d || c.arm;
  const lim = fuente ? { min: campoDeMinutos(minutosDeFecha(fuente.inicio)), max: campoDeMinutos(minutosDeFecha(fuente.fin)) } : { min: '', max: '' };
  const campo = (k, t) => `<div class="field"><label>${t}</label><input id="ar-recorte-${k}" type="datetime-local" min="${lim.min}" max="${lim.max}" value="${esc(r[k] || '')}" onchange="setRecorteReclamo('${k}', this.value)"></div>`;
  return tarjeta('Tramo que se analiza', `<span>${c.recortada ? 'Recortada' : 'Completa'}</span>`, `<div class="form-analisis">${campo('desde', 'Desde')}${campo('hasta', 'Hasta')}</div>
    <div class="an-botones"><button class="inst-prim sec" onclick="abrirRecorteTablaReclamo()">Elegir en la tabla de registros</button>${a.zoom ? '<button class="inst-prim sec" onclick="recorteDelZoomReclamo()">Usar el tramo que estoy viendo</button>' : ''}${c.recortada ? '<button class="inst-prim sec" onclick="bajarTXTRecortadoReclamo()">Bajar TXT recortado</button><button class="inst-prim sec" onclick="quitarRecorteReclamo()">Quitar recorte</button>' : ''}</div>
    <p class="md-nota">${c.recortada ? 'Todo se calcula solo con los registros de ese tramo.' : 'También puedes acercar la gráfica a un tramo y analizar solo eso.'}</p>`, 'recorte-bloque');
}
const diasEntreFechas = (a, b) => (minutosDeFecha(b) - minutosDeFecha(a)) / 1440;
function avisoRecorte(c) {
  if (!c.recortada) return ''; const f = c.d || c.arm;
  return f?.n ? `<div class="cft-av amarillo aviso-recorte"><i class="ic ic-alerta"></i><span><b>Medición recortada:</b> del ${esc(f.inicio.slice(0, 16))} al ${esc(f.fin.slice(0, 16))}, ${f.n} de ${c.completa?.n ?? '—'} registros.${diasEntreFechas(f.inicio, f.fin) < 7 ? ' Son menos de 7 días: no es una evaluación completa.' : ''}</span></div>` : aviso('No hay registros en ese tramo: revisa las fechas.');
}
function vistaDatos(a, c) {
  const p = a.params;
  return `<div class="an-datos">${bloqueArchivos(a, c)}${bloqueRecorte(a, c)}${tarjeta('Medición', '', datosMedicion(p))}${tarjeta('Transformador', '<span>Opcional</span>', datosTrafo(p))}${tarjeta('Conversión de tensión', '<span>Opcional</span>', `<div class="an-conv">${revertirMultiplicador(p)}${configPrimario(p, c)}</div>`, 'an-conversion')}</div>`;
}

// ── Medición ──

const sinTension = a => (a.tension ? aviso('No se pudo leer el TXT de tensión: no trae la columna U1 [V].') : aviso('Sube el TXT de tensión, en Datos, para ver los perfiles de tensión, corriente, PST y carga.', 'azul'));

function avisosMedicion(a, c) {
  const { d } = c; let html = avisoRecorte(c); if (!d) return html;
  if (c.tensionDe10) html += '<div class="cft-av azul aviso-de10"><i class="ic ic-info"></i><span>Tensión, corriente y PST tomados del TXT de 10 minutos (no subiste el de 15). Ese archivo no trae máximos y mínimos ni STOTAL.</span></div>';
  if (d.revertida) html += `<div class="cft-av azul aviso-revertida"><i class="ic ic-info"></i><span>Tensión del secundario: la medida dividida entre ${fmt(d.revertida, 2)} (${esc(a.params.revertirV)}).</span></div>`;
  if (!Number(a.params.nominal)) html += aviso('Escribe la tensión nominal, en Datos, para calcular el FebNoPer y dibujar los límites.');
  if (d.cargaCorregida && c.t.S) html += notaCarga(a, d);
  return html;
}

function vistaMedicion(a, c, x, junto) {
  if (!c.d) return sinTension(a);
  const { d, fases, nominal, banda, lec } = x; const hay = disponibles(c); const ver = a.ver || VARIABLES_INICIALES; const zoom = a.zoom || null;
  const chips = VARIABLES.filter(([k]) => hay[k]).map(([k, l]) => `<button type="button" class="md-chip ${ver.includes(k) ? 'on' : ''}" aria-pressed="${ver.includes(k)}" onclick="verVariableReclamo(${jsArg(k)})">${l}</button>`).join('');
  const base = d.U[fases[0]].v;
  const graf = graficaTiempo({ id: 'an', t: d.t, fechas: d.fechas, ventana: zoom, eventos: lec.eventos, acercar: true, navegador: fases.length > 1 ? base.map((v, i) => Math.min(...fases.map(p => d.U[p].v[i] ?? Infinity))) : base, paneles: panelesDe(a, c, x) });
  const falta = !c.t.S && a.tension ? '<p class="md-nota">El TXT no trae STOTAL (ni por nombre ni en la columna 75): no se puede ver la carga.</p>' : '';
  const tramo = tramoVisto(zoom, lec.dias, d.inicio);
  let html = `<section class="eqf-caja md-grafica"><div class="md-barra"><div class="md-chips">${chips}</div>${lec.eventos.some(e => e.tipo !== 'registro') ? interruptorCortes(a.sinCortes) : ''}</div>${chipsDias(zoom, lec.dias)}${puedeSepararse(d, fases) && (ver.includes('tension') || (hay.primario && ver.includes('primario'))) ? interruptorSeparar(a.separada) : ''}${hay.corriente && ver.includes('corriente') && corrienteSeparable(d.I, fases) ? interruptorCorriente(a.corrienteAparte) : ''}${tramo ? tramo.replace('</div>', '<button type="button" class="eqf-link" onclick="recorteDelZoomReclamo()">Analizar solo este tramo</button></div>') : ''}
    ${graf || '<p class="md-nota">Elige al menos una variable.</p>'}${falta}</section>`;
  const tipico = tarjetaTipico(d, { fases, nominal, banda, estados: lec.estados }); const horas = nominal > 0 ? tarjetaHoras(lec) : '';
  html += junto ? junto(horas, tipico) : `<div class="an-par">${horas}${tipico}</div>`;
  return html;
}

// ── Resultado ──

const esFT = r => r.febNoPer > UMBRAL_FT;
const nombreEstado = r => (r.validos === 0 ? 'Revisar' : esFT(r) ? 'FT' : 'DT');
// Arriba: el DT/FT que cuenta (el del primario si la medición se valida ahí) contra el límite de 5 %
function veredicto(a, c) {
  const r = c.resumenCuenta; if (!r) return '';
  const err = r.validos === 0; const ft = esFT(r); const pr = c.primario; const pct = r.febNoPer * 100; const tope = Math.max(12, Math.min(100, pct * 1.35));
  const donde = c.cuentaPrimario ? `Evaluado en el primario, ${fmt(pr.nomP)} V ±${Math.round(pr.tolP * 100)} %` : pr?.r ? 'Evaluado en la medición' : '';
  const otro = c.cuentaPrimario && c.t?.resumen ? `Secundario: ${nombreEstado(c.t.resumen)} ${fmt(c.t.resumen.febNoPer * 100, 2)} %` : pr?.r ? `Primario: ${nombreEstado(pr.r)} ${fmt(pr.r.febNoPer * 100, 2)} %` : '';
  return `<section class="an-ver ${err ? 'error' : ft ? 'ft' : 'dt'}"><div class="an-ver-t"><b>${err ? 'Revisar' : ft ? 'FT' : 'DT'}</b><div><strong>${err ? 'Sin registros válidos' : `${fmt(pct, 2)} %`}</strong><span>${err ? 'Revisa la tensión nominal' : `FebNoPer, el límite es ${UMBRAL_FT * 100} %`}</span></div></div>
    ${err ? '' : `<div class="cft-regla"><i class="f ${ft ? 'ro' : 've'}" style="width:${Math.min(100, (pct / tope) * 100)}%"></i><i class="m" style="left:${(5 / tope) * 100}%"></i></div><small class="an-cinco" style="left:${(5 / tope) * 100}%">5 %</small>`}
    ${err ? '' : c.cuentaPrimario ? barrasExtremos(extremosPrimario(pr), pr.nomP) : barrasExtremos(extremosDe(a, c), Number(a.params.nominal) || 0)}
    ${donde || otro ? `<p>${esc(donde)}${otro ? `<span>${esc(otro)}</span>` : ''}</p>` : ''}</section>`;
}
function resumenDatos(a) {
  const p = a.params; const t = [['', 'Monofásica', 'Bifásica', 'Trifásica'][p.fases], p.nominal ? `${fmt(Number(p.nominal))} V` : 'sin nominal', TIPOS_RED[p.red]?.label || '', p.kva ? `${p.kva} kVA` : ''].filter(Boolean).join(', ');
  return `<section class="eqf-caja an-res"><span>${esc(t)}</span><button type="button" class="eqf-link" onclick="setVistaReclamo('datos')">Datos y archivos</button></section>`;
}
const cabFases = (titulo, cols, letra) => `<thead><tr><th>${titulo}</th>${cols.map(p => `<th><i style="background:${COLOR_FASE[p]}"></i>${p === 'P' ? 'Primario' : letra + p}</th>`).join('')}</tr></thead>`;
const filasTabla = filas => `<tbody>${filas.map(([l, celdas]) => `<tr><td>${l}</td>${celdas.map(x => (Array.isArray(x) ? `<td class="${x[1]}">${x[0]}</td>` : `<td>${x}</td>`)).join('')}</tr>`).join('')}</tbody>`;
const tabla = (cab, filas, clase = '') => `<table class="an-tabla ${clase}">${cab}${filasTabla(filas)}</table>`;

function tarjetaResultado(a, c, x) {
  const { d, t, fases, nominal, banda, lec, dec } = x; const r = t.resumen; const est = lec.estados;
  const fuera = v => (banda && v !== null && (v > banda.sup || v < banda.inf) ? 'mal' : '');
  const de = campo => Object.fromEntries(fases.filter(p => d.U[p]?.[campo]).map(p => [p, validas(d.U[p][campo], est)])); const U = de('v'); const Ux = de('max'); const Un = de('min');
  const celda = v => [fmt(v, dec), fuera(v)];
  let html = tabla(cabFases('Tensión (V)', fases, 'U'), [
    ['Máxima', fases.map(p => celda((Ux[p] || U[p]).max))], ['Promedio', fases.map(p => celda(U[p].prom))], ['Mínima', fases.map(p => celda((Un[p] || U[p]).min))],
    ...(r && r.validos > 0 ? [['FebNoPer', fases.map(p => [`${fmt((r.porFase[p]?.febNoPer || 0) * 100, 2)} %`, r.porFase[p]?.febNoPer > UMBRAL_FT ? 'mal' : ''])]] : []),
  ], 'an-tension');
  const conI = fases.filter(p => t.I.v[p]);
  if (conI.length) html += tabla(cabFases('Corriente (A)', conI, 'I'), [['Máxima', conI.map(p => { const m = (t.I.max[p] || t.I.v[p]).max; return [fmt(m, 1), t.iMaxTrafo && m > t.iMaxTrafo ? 'mal' : '']; })], ['Promedio', conI.map(p => fmt(t.I.v[p].prom, 1))]]);
  const dato = (l, v) => `<div class="an-dato"><span>${l}</span>${v}</div>`; const pil = (ok, t1) => `<span class="pil ${ok ? 'dis' : 'roj'}">${t1}</span>`;
  const kva = Number(a.params.kva) || 0;
  if (t.S) html += dato('Carga máxima', `<b class="${kva && t.carga.max > kva ? 'mal' : ''}">${fmt(t.carga.max, 1)} kVA${kva ? `, ${fmt((t.carga.max / kva) * 100, 1)} %` : ''}</b>`);
  if (t.iMaxTrafo) html += dato('Corriente máxima del trafo', `<b>${fmt(t.iMaxTrafo, 1)} A</b>`);
  if (r) html += dato('Registros válidos', `<b>${fmt(r.validos)} de ${fmt(r.total)}</b>`) + (r.invalidos ? dato('Inválidos, bajo el 70 %', `<b>${fmt(r.invalidos)}</b>`) : '') + dato('Fuera de tolerancia', `<b>${fmt(r.ft)}</b>`);
  html += otrosResultados(c, dato, pil);
  html += masValores(a, x);
  return tarjeta('Resultado', '', html, 'an-resultado');
}
function otrosResultados(c, dato, pil) {
  const g = resumenGuardado(c.t, c.arm); let html = '';
  if (g.flicker) html += dato('Flicker (PST)', pil(g.flicker === 'CUMPLE', g.flicker === 'CUMPLE' ? 'Cumple' : 'No cumple'));
  if (g.armonicos) { const v = g.armonicos.tension === 'CUMPLE'; const i = g.armonicos.corriente === 'CUMPLE'; html += dato('Armónicos', pil(v && i, v && i ? 'Cumplen' : v ? 'Corriente no cumple' : i ? 'Tensión no cumple' : 'No cumplen')); }
  return html;
}
// Todas las tablas de la macro: promedios, máximos y mínimos de cada serie (con los registros sin tensión), PST y carga
function masValores(a, { d, t, fases, dec }) {
  const tres = (titulo, est, letra, k) => { const cols = fases.filter(p => est[p]); return cols.length ? tabla(cabFases(titulo, cols, letra), [['Máx', cols.map(p => fmt(est[p].max, k))], ['Prom', cols.map(p => fmt(est[p].prom, k))], ['Mín', cols.map(p => fmt(est[p].min, k))]]) : ''; };
  const pst = fases.filter(p => t.pstP95[p] !== undefined && d.PST[p]); const kva = Number(a.params.kva) || 0;
  return `<details class="an-mas" ${a.masValores ? 'open' : ''} ontoggle="masValoresReclamo(this.open)"><summary>Todos los valores</summary><p class="md-nota">De todos los registros, también los que quedaron sin tensión.</p>
    ${tres('Promedios (V)', t.U.v, 'U', dec)}${tres('Máximos (V)', t.U.max, 'U', dec)}${tres('Mínimos (V)', t.U.min, 'U', dec)}${tres('Corriente (A)', t.I.v, 'I', 2)}${tres('Corriente máx (A)', t.I.max, 'I', 2)}
    ${t.S ? tabla(`<thead><tr><th>Carga</th><th>kVA</th>${kva ? '<th>% de la capacidad</th>' : ''}</tr></thead>`, [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => [l, [fmt(t.carga[k], 2), ...(kva ? [[`${fmt((t.carga[k] / kva) * 100, 1)} %`, t.carga[k] > kva ? 'mal' : '']] : [])]]), 'an-carga') + `<p class="md-nota">STOTAL tomado de la ${esc(d.stotal.origen === 'nombre' ? 'columna ' + d.stotal.encabezado : d.stotal.origen + (d.stotal.encabezado ? ` (${d.stotal.encabezado})` : ''))}.</p>` : ''}
    ${pst.length ? tabla(cabFases('PST', pst, 'F'), [['Percentil 95 %', pst.map(p => [fmt(t.pstP95[p], 4), t.pstP95[p] > LIMITE_PST ? 'mal' : ''])]]) : ''}</details>`;
}

// ── En el primario ──
const columnasPrimario = (pr, fases) => (pr.unHilo ? ['P'] : fases).filter(k => pr.P.U[k]?.v);
function tarjetaPrimario(c, x) {
  const pr = c.primario; if (!pr || pr.falta || !pr.P) return ''; const { P, r, nomP } = pr; const cols = columnasPrimario(pr, x.fases);
  const V = Object.fromEntries(cols.map(k => { const g = P.U[k]; const e = x.lec.estados; return [k, { max: validas(g.max || g.v, e).max, prom: validas(g.v, e).prom, min: validas(g.min || g.v, e).min }]; }));
  const banda = nomP ? bandaDe(nomP, pr.tolP) : null; const celda = v => [fmt(v), banda && v !== null && (v > banda.sup || v < banda.inf) ? 'mal' : ''];
  const fila = (l, y) => `<div class="an-dato"><span>${l}</span><span class="pil ${y.validos === 0 ? 'man e-ojo' : esFT(y) ? 'roj' : 'dis'}">${nombreEstado(y)} ${fmt(y.febNoPer * 100, 2)} %</span></div>`;
  return tarjeta('En el primario', `<span>${c.cuentaPrimario ? 'Es el que cuenta' : 'Referencia'}</span>`, `${r ? fila(`Evaluado a ${fmt(nomP)} V, ±${Math.round(pr.tolP * 100)} %`, r) + (c.t.resumen ? fila(`Medición${c.cuentaPrimario ? ' (referencia)' : ''}`, c.t.resumen) : '') + `<div class="an-dato"><span>Fuera de tolerancia</span><b>${fmt(r.ft)} de ${fmt(r.validos)} válidos</b></div>` : aviso('Escribe la tensión nominal del primario para calcular el FebNoPer.')}
    ${tabla(cabFases('Primario (V)', cols, 'U'), [['Máxima', cols.map(k => celda(V[k].max))], ['Promedio', cols.map(k => celda(V[k].prom))], ['Mínima', cols.map(k => celda(V[k].min))]], 'tabla-primario')}
    ${r && !c.cuentaPrimario ? '<p class="md-nota">Para que cuente el primario, marca "La medición se valida en el primario" en Datos.</p>' : ''}`, 'primario-analisis');
}

const tarjetaPistas = (c, x) => (x.nominal > 0 ? htmlPistas(pistasMedicion(c.d, { fases: x.fases, nominal: x.nominal, tol: x.tol, rol: 'usuario' })) : '');

// ── TAP y comparar ──
function vistaMas(a, c, x) {
  if (!c.d) return sinTension(a);
  return bloqueTap(a, c.d, x.fases, x.nominal, x.tol, x) + bloqueCombinadas(a, c.d, x);
}
const GRIS_HOY = { 1: '#9aa5b4', 2: '#c3cbd6', 3: '#dde2e9' };
// La medida en gris y la proyectada encima con los colores de fase (elegido por el equipo)
function graficaTap(a, d, fases, factor, x) {
  if (!factor || factor === 1) return ''; const Up = proyectarU(d.U, fases, factor); const pos = a.params.tapProy.propuesta;
  return graficaTiempo({ id: 'tap', t: d.t, fechas: d.fechas, ventana: a.zoom || null, acercar: true, eventos: x.lec.eventos.filter(e => e.tipo !== 'hueco'), paneles: [{ id: 'tap', titulo: `Tensión medida y proyectada en TAP ${pos}`, unidad: 'V', series: [...fases.map(p => ({ nombre: `U${p} hoy`, fondo: true, color: GRIS_HOY[p], v: d.U[p].v })), ...fases.map(p => ({ nombre: `U${p} en TAP ${pos}`, color: COLOR_FASE[p], v: Up[p].v }))], banda: x.banda, piso: x.piso, decValor: x.dec, alto: 1.1 }] });
}

// Proyección con cambio de TAP: placas por posición (predeterminadas por red), posición actual → propuesta, resumen
// proyectado y tabla con todas las posiciones
function bloqueTap(a, d, fases, nominal, tol, x) {
  const t = a.params.tapProy || {};
  // Sin los registros sin tensión: el FebNoPer es el mismo y la mínima no es la del corte
  const U = Object.fromEntries(Object.entries(d.U).map(([p, g]) => [p, Object.fromEntries(Object.entries(g).map(([k, v]) => [k, v ? v.map((y, i) => (x.lec.estados[i] === 'x' ? null : y)) : v]))]));
  let html = `<section class="eqf-caja tap-bloque"><div class="eqf-t">Cambio de TAP
    <label class="insp-check"><input type="checkbox" id="ar-tap-activo" ${t.activo ? 'checked' : ''} onchange="setTapReclamo('activo', this.checked)"><span>Proyectar</span></label></div>`;
  if (!t.activo) return html + '<div class="md-nota">Opcional: cómo quedaría la tensión si se cambia el TAP del transformador.</div></section>';
  const opcion = (v, label, sel) => `<option value="${v}" ${String(sel) === String(v) ? 'selected' : ''}>${label}</option>`;
  const posiciones = sel => '<option value="">—</option>' + POSICIONES.map(pos => opcion(pos, `${pos}${placaDe(t, pos) ? ` · ${fmt(placaDe(t, pos))} V` : ''}`, sel)).join('');
  html += `<div class="form-analisis">
      <div class="field"><label>Red y transformador</label><select id="ar-tap-red" onchange="setTapReclamo('red', this.value)"><option value="">Elige la red</option>${Object.entries(PLACAS_TAP).map(([k, x]) => opcion(k, x.nombre, t.red)).join('')}</select></div>
      <div class="field"><label>Posición actual</label><select id="ar-tap-actual" onchange="setTapReclamo('actual', this.value)">${posiciones(t.actual)}</select></div>
      <div class="field"><label>Posición propuesta</label><select id="ar-tap-propuesta" onchange="setTapReclamo('propuesta', this.value)">${posiciones(t.propuesta)}</select></div></div>
    <div class="tap-placas"><small>Tensión de placa por posición (V)</small><div>${POSICIONES.map((pos, i) => `<label>${pos}<input id="ar-tap-placa-${pos}" inputmode="numeric" value="${esc(t.placas?.[i] || '')}" onchange="setTapReclamo('placa', this.value, ${i})"></label>`).join('')}</div></div>`;
  if (!nominal) return html + aviso('Escribe la tensión nominal para proyectar.') + '</section>';
  if (!placaDe(t, t.actual)) return html + `<div class="md-nota">${t.actual ? 'Escribe la placa de la posición actual.' : 'Elige la posición en que está el TAP.'}</div></section>`;
  const filas = compararPosiciones(U, a.params.fases || 3, nominal, tol, t);
  // Recomendado: el menor cambio desde la actual que deja DT (confirmado); el de menor FebNoPer queda como dato
  const rec = tapRecomendado([{ nombre: 'Medición', U, nFases: a.params.fases || 3, nominal, tol }], t);
  const signo = x => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), 2)} %`;
  if (rec?.recomendado) {
    const r0 = rec.recomendado;
    html += `<div class="cft-av verde tap-recomendado"><i class="ic ic-check"></i><span><b>Recomendado: menor cambio que deja DT: ${r0.pos === String(t.actual) ? `sin cambio (TAP ${esc(r0.pos)})` : `TAP ${esc(r0.pos)} (${signo(r0.cambio)})`}</b> · FebNoPer proyectado ${fmt(r0.puntos[0].febNoPer * 100, 2)} %. ${r0.pos === String(t.actual) ? 'La posición actual ya deja la medición dentro de tolerancia.' : `El paso sale de las placas: ${fmt(placaDe(t, t.actual))} ÷ ${fmt(r0.placa)}.`}</span></div>`;
  } else if (rec) {
    const ref = rec.referencia;
    html += `<div class="cft-av amarillo tap-recomendado"><i class="ic ic-alerta"></i><span><b>${esc(rec.motivo)}.</b>${ref ? ` Ninguna posición deja DT; la de menor FebNoPer es TAP ${esc(ref.pos)} (${signo(ref.cambio)}) con ${fmt(ref.maxFebNoPer * 100, 2)} %.` : ''}</span></div>`;
  }
  // Resumen de la propuesta
  const factor = factorTap(t);
  if (t.propuesta && factor) {
    const pr = resumenProyectado(U, a.params.fases || 3, nominal, tol, factor); const r = pr.resumen;
    const err = r.validos === 0; const ft = r.estado === 'FUERA DE TOLERANCIA';
    const { max, min } = totalesFases(pr.est);
    html += `<div class="veredicto-dtft ${err ? 'error' : ft ? 'ft' : 'dt'}"><b>${err ? 'Revisar' : ft ? 'FT' : 'DT'}</b><span>En TAP ${esc(t.propuesta)} (${factor >= 1 ? '+' : '−'}${fmt(Math.abs(factor - 1) * 100, 2)} %): ${err ? 'ningún registro válido' : ft ? 'quedaría fuera de tolerancia' : 'quedaría dentro de tolerancia'}, FebNoPer ${fmt(r.febNoPer * 100, 2)} %</span></div>${graficaTap(a, d, fases, factor, x)}
      <table class="an-tabla"><thead><tr><th>Proyectada en TAP ${esc(t.propuesta)} (V)</th>${fases.filter(p => pr.est[p]).map(p => `<th><i style="background:${COLOR_FASE[p]}"></i>Fase ${p}</th>`).join('')}</tr></thead><tbody>
      ${[['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => `<tr><td>${l}</td>${fases.filter(p => pr.est[p]).map(p => { const v = pr.est[p][k]; return `<td class="${v !== null && v > 0 && (v > nominal * (1 + tol) || v < nominal * (1 - tol)) ? 'mal' : ''}">${fmt(v, 1)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
      <div class="md-nota">Máxima proyectada ${fmt(max, 1)} V y mínima ${fmt(min, 1)} V; límites ${fmt(nominal * (1 - tol), 1)} a ${fmt(nominal * (1 + tol), 1)} V.</div>`;
  } else if (t.propuesta) html += '<div class="md-nota">Escribe la placa de la posición propuesta.</div>';
  // Todas las posiciones
  if (filas.length > 1) {
    html += `<div class="tabla-scroll"><table class="an-tabla tap-tabla"><thead><tr><th>Posición</th><th>Placa (V)</th><th>Cambio</th><th>U prom (V)</th><th>U máx (V)</th><th>U mín (V)</th><th>FebNoPer</th><th></th></tr></thead><tbody>
      ${filas.map(f => {
        const r = f.resumen; const { prom, max: mx, min: mn } = totalesFases(f.est);
        const esRec = rec?.recomendado?.pos === f.pos;
        const nota = [f.pos === String(t.actual) ? 'actual' : '', f.pos === String(t.propuesta) ? 'propuesta' : '', esRec ? 'recomendado' : '', f.mejor ? 'menor FebNoPer' : ''].filter(Boolean).join(' · ');
        return `<tr class="${f.pos === String(t.propuesta) ? 'tap-prop' : ''} ${f.mejor ? 'tap-mejor' : ''} ${esRec ? 'tap-recom' : ''}"><td><b>${f.pos}</b></td><td>${fmt(f.placa)}</td><td>${f.cambio >= 0 ? '+' : '−'}${fmt(Math.abs(f.cambio), 2)} %</td><td>${fmt(prom, 1)}</td><td>${fmt(mx, 1)}</td><td>${fmt(mn, 1)}</td>
          <td class="${r.validos === 0 || r.febNoPer > 0.05 ? 'mal' : 'ok'}">${r.validos === 0 ? '—' : `${fmt(r.febNoPer * 100, 2)} % ${r.febNoPer > 0.05 ? 'FT' : 'DT'}`}</td><td class="md-nota">${nota}</td></tr>`;
      }).join('')}</tbody></table></div>
      <div class="md-nota">Cada posición multiplica la tensión medida por placa actual ÷ placa de la posición. Es una proyección: no considera cambios de carga ni del alimentador.</div>`;
  }
  return html + '</section>';
}

// Gráficas combinadas: el usuario elige series de distintas variables (máximo dos unidades: la segunda va a la derecha)
export const COLORES_COMBO = ['#2a78d6', '#eb6834', '#1baf7a', '#8b5cf6', '#d6457a', '#c9a227', '#475569', '#0891b2'];
export function seriesCombo(claves, catalogo) {
  const elegidas = claves.map(k => catalogo.find(c => c.clave === k)).filter(Boolean);
  const unidadIzq = elegidas[0]?.unidad;
  return elegidas.map((c, i) => ({ ...c, color: COLORES_COMBO[i % COLORES_COMBO.length], eje: c.unidad === unidadIzq ? undefined : 'der', desdeCero: c.unidad !== 'V' }));
}
function bloqueCombinadas(a, d, x) {
  const catalogo = catalogoSeries(d, x.fases); const combos = a.params.combinadas || [];
  let html = '<p class="md-nota">Elige series de distintas variables, por ejemplo la tensión mínima y la corriente máxima. Cada unidad va en su gráfica, con el mismo tiempo.</p>';
  combos.forEach((claves, i) => {
    const series = seriesCombo(claves, catalogo); if (!series.length) return;
    const unidades = [...new Set(series.map(s => s.unidad))];
    const paneles = unidades.map(u => { const s = series.filter(y => y.unidad === u); return { id: `combo${i}${u === unidades[0] ? '' : 'b'}`, titulo: [...new Set(s.map(y => y.grupo))].join(' y '), unidad: u, series: s, desdeCero: u !== 'V', banda: u === 'V' ? x.banda : null, piso: u === 'V' ? x.piso : null, conCortes: !a.sinCortes, alto: 0.8, decValor: u === 'V' ? x.dec : u === 'p.u.' ? 2 : 1 }; });
    html += `<div class="combo-graf"><div class="combo-cab"><b>${esc(tituloCombo(series))}</b><button type="button" class="combo-quitar" onclick="quitarComboReclamo(${i})" title="Quitar gráfica" aria-label="Quitar gráfica"><i class="ic ic-x"></i></button></div>${graficaTiempo({ id: 'combo' + i, t: d.t, fechas: d.fechas, ventana: a.zoom || null, acercar: true, eventos: x.lec.eventos.filter(e => e.tipo !== 'hueco'), paneles })}</div>`;
  });
  const sel = a.comboSel || []; const grupos = [...new Set(catalogo.map(c => c.grupo))];
  html += '<div class="combo-elegir">' + grupos.map(gr => `<div class="combo-grupo"><small>${esc(gr)}</small><div>${catalogo.filter(c => c.grupo === gr).map(c => `<button type="button" class="md-chip ${sel.includes(c.clave) ? 'on' : ''}" aria-pressed="${sel.includes(c.clave)}" onclick="toggleSerieComboReclamo(${jsArg(c.clave)})">${esc(c.nombre)}</button>`).join('')}</div></div>`).join('') + '</div>';
  html += `<div class="an-botones"><button class="inst-prim" onclick="agregarComboReclamo()" ${sel.length ? '' : 'disabled'}>Agregar gráfica combinada${sel.length ? ` (${sel.length} ${sel.length === 1 ? 'serie' : 'series'})` : ''}</button>${sel.length ? '<button class="inst-prim sec" onclick="limpiarComboReclamo()">Limpiar selección</button>' : ''}</div><p class="md-nota">También salen en el Excel de tensión.</p>`;
  return tarjeta('Comparar variables', '<span>Mismo tiempo</span>', html, 'combo-bloque');
}

// Datos del reclamo que usa el diagnóstico: si es MT y la subestación y cargas de la inspección
export function contextoDiagnostico(a) {
  const rec = a?.id ? state.records.find(x => x.id === a.id) : null;
  const exp = rec ? state.reclamos?.[rec.reclamo?.id || claveExpediente(rec.caso)] : null;
  const insp = normalizarInspeccion(exp?.inspeccion);
  return { enMT: /_mt$/.test(a?.params?.red || 'urbano_mt'), subestacion: insp.subestacion || {}, cargas: insp.cargas || {} };
}

// Diagnóstico: contexto en amperios, tipo de carga, origen (como indicio), horario y severidad
function bloqueDiagnostico(arm, ctx) {
  const dg = diagnosticarArmonicos(arm, ctx);
  if (!dg) return '';
  const filas = [...dg.severidad.tension.map(x => ({ ...x, tipo: 'Tensión' })), ...dg.severidad.corriente.map(x => ({ ...x, tipo: 'Corriente' }))];
  const tabla = filas.length ? `<div class="tabla-scroll"><table class="tabla-est"><thead><tr><th>Orden</th><th>Tipo</th><th>Límite</th><th>P95 (fase)</th><th>Veces el límite</th><th>% del tiempo fuera</th></tr></thead><tbody>
    ${filas.map(x => `<tr><td>H${x.n}</td><td>${x.tipo}</td><td>${fmt(x.limite, 2)} ${x.unidad || '%'}</td><td>${fmt(x.p95, 2)} ${x.unidad || '%'} (F${x.fase})</td><td><b>${fmt(x.veces, 2)}×</b></td><td>${fmt(x.pctTiempo, 1)} %</td></tr>`).join('')}</tbody></table></div>` : '';
  const sinInsp = !ctx.subestacion?.tipo ? '<div class="page-sub">Con la conexión del transformador de la inspección del reclamo, el diagnóstico también revisa los armónicos triplen.</div>' : '';
  return `<section class="eqf-caja diagnostico"><div class="eqf-t">Diagnóstico <span>Indicios para el informe</span></div>
    ${dg.parrafos.map(t => `<p class="diag-p">${esc(t)}</p>`).join('') || '<div class="page-sub">Sin hallazgos que comentar.</div>'}
    ${tabla ? `<div class="an-sub">Severidad de lo que no cumple</div>${tabla}` : ''}${sinInsp}</section>`;
}

function vistaArmonicos(a, c) {
  const arm = c.arm;
  if (!a.armonicos) return aviso('Sube el TXT de armónicos (el de 10 minutos, 197 columnas), en Datos, para evaluar los armónicos según SIGET 38-E-2015.', 'azul');
  if (!arm?.n) return aviso('No se pudo leer el TXT de armónicos: ninguna fila trae las 194 columnas que usa la macro.');
  const fases = arm.fases; let html = '';
  if (arm.intervalo && arm.intervalo !== 10) html += aviso(`Los registros vienen cada ${arm.intervalo} minutos y la norma evalúa los armónicos en intervalos de 10 minutos. Revisa que sea el TXT de armónicos correcto o cómo quedó configurado el equipo.`);
  if (arm.regimenCorriente === 'A') html += aviso(`En todo el periodo la potencia fue menor a ${P_UMBRAL} kW: la corriente se evalúa en amperios (Tabla 5) y el DATI no aplica (Art. 49a).`, 'azul');
  if (arm.incompletas) html += aviso(`${arm.incompletas} ${arm.incompletas === 1 ? 'fila no trae' : 'filas no traen'} las 194 columnas y no se ${arm.incompletas === 1 ? 'toma' : 'toman'} en cuenta.`);
  html += tarjeta('Armónicos', '<span>SIGET 38-E-2015</span>', '<div class="veredictos">' + fases.map(p => `<div class="veredicto"><span class="graf-fase"><i style="background:${COLOR_FASE[p]}"></i>Fase ${p}</span>
    <span class="pil ${arm.cumpleTension[p] ? 'dis' : 'roj'}">Tensión: ${arm.cumpleTension[p] ? 'CUMPLE' : 'NO CUMPLE'}</span><span class="pil ${arm.cumpleCorriente[p] ? 'dis' : 'roj'}">Corriente: ${arm.cumpleCorriente[p] ? 'CUMPLE' : 'NO CUMPLE'}</span></div>`).join('') + `</div><p class="md-nota graf-periodo">${esc(arm.inicio.slice(0, 16))} al ${esc(arm.fin.slice(0, 16))}, ${arm.n} intervalos de ${arm.intervalo || '?'} minutos. Cumple si está fuera del límite ${PERC_MAX} % del tiempo o menos (Arts. 45 y 51).</p>`);
  const cats = ARMONICAS.map(n => 'H' + n); const serie = k => fases.map(p => ({ nombre: `F${p}`, color: COLOR_FASE[p], v: arm.espectro.map(e => e[k][p]) }));
  const enA = arm.regimenCorriente === 'A';
  html += tarjeta('Corriente por orden', `<span>Percentil 95, Tabla 5${enA ? `, P < ${P_UMBRAL} kW` : ''}</span>`, graficaBarras({ titulo: enA ? 'Ii' : 'DAII', unidad: enA ? 'A' : '%', categorias: cats, limite: arm.espectro.map(e => (enA ? e.limIiA : e.limDAII)), series: serie(enA ? 'daiiA' : 'daii') }));
  html += tarjeta('Tensión por orden', '<span>Percentil 95, Tabla 4</span>', graficaBarras({ titulo: 'TDI', unidad: '%', categorias: cats, limite: arm.espectro.map(e => e.limTDI), series: serie('tdi') }));
  html += bloqueDiagnostico(arm, contextoDiagnostico(a));
  html += tarjeta('Distorsión total en el tiempo', '', graficaTiempo({ id: 'arm', t: arm.t, fechas: arm.fechas, paneles: panelesArmonicos(arm, null) }));
  html += tarjeta('Armónicos de tensión', '<span>Tabla 4 (Art. 45)</span>', `${tablaArmonicos(arm.tension, fases, arm.nf)}<p class="md-nota">Percentil 95 (IEC 61000-4-7) y % del tiempo fuera del límite. TDI = Un/U1 × 100.</p>`);
  html += tarjeta('Armónicos de corriente', '<span>Tabla 5 (Arts. 49-51)</span>', `${tablaArmonicos(arm.corriente, fases, arm.nf)}<p class="md-nota">DAII = In/I1 × 100. Cada intervalo se evalúa en % si P ≥ ${P_UMBRAL} kW y en amperios si es menor.</p>`);
  return html;
}

// Fecha ISO (AAAA-MM-DD) de un registro del TXT
export const isoDeRegistro = texto => { const m = minutosDeFecha(texto); return m ? new Date(m * 60000).toISOString().slice(0, 10) : ''; };
// Fechas reales de una medición que instaló el contratista: las del primer y último registro (se pueden cambiar)
export function fechasContratista(a) {
  const per = periodoParcial(calculoReclamo(a));
  return { inst: a.fechasTXT?.inst || (per ? isoDeRegistro(per.desde) : ''), retiro: a.fechasTXT?.retiro || (per ? isoDeRegistro(per.hasta) : '') };
}
// Medición de BT con multiplicador de proyección: la app pregunta antes de corregir la cargabilidad
function preguntaCarga(a, c) {
  const q = c.preguntaCarga; if (!q) return '';
  const kva = Number(a.params.kva) || 0; const max = c.t?.carga?.max;
  const veces = kva && max ? max / kva : 0;
  return `<div class="cft-av amarillo carga-pregunta"><i class="ic ic-alerta"></i><div>
    <b>¿Se midió en BT con multiplicador de tensión?</b> La tensión viene en nivel de MT (cerca de ${fmt(q.nominal)} V) y el TXT trae STOTAL. Si se midió en BT y el equipo se programó con un multiplicador para proyectar a MT, la STOTAL sale multiplicada por ese mismo factor y la cargabilidad queda muy alta. Escribe el multiplicador con que se programó.${veces > 1.5 ? ` Ahora la carga máxima es ${fmt(max, 1)} kVA, ${fmt(veces, 1)} veces el trafo de ${fmt(kva)} kVA.` : ''}
    <div class="carga-pregunta-fila"><label>Multiplicador <input id="ar-carga-factor" value="${esc(q.sugerido)}" placeholder="Ej. 13200/240 o 7240/240"></label>
      <button class="inst-prim" onclick="confirmarCargaReclamo(document.getElementById('ar-carga-factor').value)">Sí, corregir la cargabilidad</button>
      <button class="inst-prim sec" onclick="confirmarCargaReclamo(null)">No, es MT real</button></div></div></div>`;
}
function notaCarga(a, d) {
  const rev = factorMultiplicador(a.params.revertirV);
  return `<div class="cft-av azul carga-nota"><i class="ic ic-info"></i><span>STOTAL dividida entre ${fmt(d.cargaCorregida, Number.isInteger(Math.round(d.cargaCorregida * 100) / 100) ? 0 : 2)} (${esc(rev ? a.params.revertirV : a.params.cargaFactor)}): ${rev ? 'el multiplicador de tensión está revertido' : 'medición en BT con multiplicador de proyección'}.${rev ? '' : ' <button class="eqf-link" onclick="quitarCargaReclamo()">Quitar la corrección</button>'}</span></div>`;
}

function bloqueFechasContratista(a, r) {
  if (a.parcial || !instaladaPorContratista(r)) return '';
  const f = fechasContratista(a);
  return `<section class="eqf-caja">${aviso('<b>Instaló Campos y Servicios.</b> Las fechas salen del primer y último registro del TXT; revísalas. Al guardar, la medición queda retirada y el equipo vuelve a Plantel Central.', 'azul')}
    <div class="form-analisis"><div class="field"><label>Instalación</label><input type="date" id="ar-fecha-inst" value="${esc(f.inst)}" onchange="setFechaContratista('inst', this.value)"></div>
      <div class="field"><label>Retiro</label><input type="date" id="ar-fecha-retiro" value="${esc(f.retiro)}" onchange="setFechaContratista('retiro', this.value)"></div></div></section>`;
}
function botones(a, c, { guardar }) {
  if (!a.tension && !a.armonicos) return '';
  const b = (accion, texto, sec = true, dis = false) => `<button class="inst-prim ${sec ? 'sec' : ''}" onclick="${accion}" ${dis ? 'disabled' : ''}>${texto}</button>`;
  return `<div class="an-acc">${c.d ? b('exportarTensionReclamo()', 'Excel de tensión') : ''}${c.arm?.n ? b('exportarArmonicosReclamo()', 'Excel de armónicos') : ''}
    ${guardar ? b('exportarBorradorInforme()', a.parcial ? 'Informe preliminar (Word)' : 'Borrador de informe (Word)') : ''}
    ${guardar ? b('guardarAnalisisReclamo()', a.guardando ? 'Guardando…' : a.parcial ? 'Guardar parcial en el reclamo' : instaladaPorContratista(state.records.find(x => x.id === a.id)) ? 'Guardar y marcar retirada' : 'Guardar en el reclamo', false, a.guardando) : ''}</div>`;
}
const VISTAS = [['medicion', 'Medición'], ['cortes', 'Cortes'], ['armonicos', 'Armónicos'], ['mas', 'TAP<em> y comparar</em>'], ['datos', 'Datos']];
const hora = f => String(f || '').slice(0, 16);

function pagina(a, { titulo, sub, avisos = '', guardar, extra = '' }) {
  const c = calculoReclamo(a); const hay = !!(a.tension || a.armonicos); const x = c.d ? datosDe(a, c) : null;
  const per = c.d || (c.arm?.n ? c.arm : null);
  const periodo = per ? `${hora(per.inicio)} al ${hora(per.fin)}, ${fmt(per.n)} registros${c.d ? ` cada ${x.lec.paso} min` : ''}` : '';
  const cab = `<div class="cft-tit an-tit"><h1>${titulo}${a.parcial ? ' <span class="pil man e-ojo">Parcial</span>' : ''}</h1><p>${[sub, periodo ? `<span class="${c.d ? 'graf-periodo' : ''}">${esc(periodo)}</span>` : ''].filter(Boolean).join(', ')}</p></div>`;
  const error = a.error ? aviso(`No se pudieron cargar los archivos guardados: ${esc(a.error)}`) : '';
  if (a.cargando) return `<div class="content an graf-modal">${cab}<div class="graf-vacio">Cargando los archivos guardados…</div></div>`;
  if (!hay) return `<div class="content an graf-modal ${ladoALado() ? 'an-vacio' : ''} ${guardar ? '' : 'graf-pagina'}">${cab}${error}${avisos}${vistaDatos(a, c)}</div>`;
  const vista = VISTAS.some(([k]) => k === a.vista) ? a.vista : !c.d && c.arm?.n ? 'armonicos' : 'medicion';
  const tabs = `<div class="cft-tabs an-tabs" role="tablist">${VISTAS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${vista === k}" class="${vista === k ? 'on' : ''}" onclick="setVistaReclamo(${jsArg(k)})">${l}${k === 'cortes' && x?.lec.eventos.length ? `<i>${x.lec.eventos.length}</i>` : ''}</button>`).join('')}</div>`;
  // Soltar o pegar otro TXT funciona en cualquier vista, no solo en Datos
  const soltar = vista === 'datos' ? '' : '<label class="an-soltar" aria-hidden="true"><input type="file" accept=".txt,text/plain" multiple tabindex="-1" onchange="subirTXTReclamo(this.files); this.value=\'\'"></label>';
  const arriba = error + avisos + preguntaCarga(a, c) + avisosMedicion(a, c); const pc = ladoALado();
  const lado = x ? tarjetaResultado(a, c, x) + tarjetaPrimario(c, x) : c.arm?.n ? tarjeta('Resultado', '', otrosResultados(c, (l, v) => `<div class="an-dato"><span>${l}</span>${v}</div>`, (ok, t) => `<span class="pil ${ok ? 'dis' : 'roj'}">${t}</span>`), 'an-resultado') : '';
  const pistas = x ? tarjetaPistas(c, x) : '';
  const cuerpo = vista === 'datos' ? vistaDatos(a, c) : vista === 'armonicos' ? vistaArmonicos(a, c) : vista === 'mas' ? vistaMas(a, c, x)
    : vista === 'cortes' ? (x ? vistaCortes(c.d, { fases: x.fases, nominal: x.nominal, lectura: x.lec, elegido: a.evento ?? null, vista: a }) : sinTension(a))
      : vistaMedicion(a, c, x, pc ? null : (horas, tipico) => lado + horas + pistas + tipico);
  if (pc) return `<div class="content an an-pc graf-modal ${guardar ? '' : 'graf-pagina'}"><div class="an-cab">${cab}${extra}${botones(a, c, { guardar })}</div><div class="an-izq">${arriba}${tabs}${soltar}${cuerpo}</div><div class="an-der">${veredicto(a, c)}${resumenDatos(a)}${lado}${pistas}</div></div>`;
  return `<div class="content an graf-modal ${guardar ? '' : 'graf-pagina'}">${cab}${extra}${arriba}${veredicto(a, c)}${resumenDatos(a)}${tabs}${soltar}${cuerpo}${botones(a, c, { guardar })}</div>`;
}

export function renderAnalisisReclamo() {
  const a = state.analisisReclamo; const r = state.records.find(x => x.id === a.id) || {}; const g = a.parcial ? r.analisisParcial : r.analisisReclamo;
  let avisos = '';
  if (a.parcial) {
    const per = periodoParcial(calculoReclamo(a));
    avisos += `<div class="cft-av amarillo aviso-parcial"><i class="ic ic-alerta"></i><span><b>Análisis parcial${per ? `: datos del ${esc(hora(per.desde))} al ${esc(hora(per.hasta))}` : ''}.</b> ${r.retirado ? 'Se hizo antes del retiro.' : 'El equipo sigue en campo: sube el TXT de la descarga que hiciste.'} No decide el FT ni cuenta para los plazos; al retirar, el análisis final lo reemplaza.</span></div>`;
  }
  avisos += a.cargando ? '' : bloqueFechasContratista(a, r);
  const nombre = r.lugar || a.params.usuario;
  return pagina(a, { titulo: esc(nombre || r.caso), sub: [nombre ? `<b>${esc(r.caso)}</b>` : '', g ? `guardado el ${fmtDate(g.fecha)}${g.por ? ' por ' + esc(g.por) : ''}` : ''].filter(Boolean).join(', '), avisos, guardar: true });
}

// Graficar: lo mismo, rápido y sin guardar (para revisar una medición en campo)
export function renderGraficar() {
  const a = state.graficar; const hay = a.tension || a.armonicos;
  if (!hay) return `<div class="content an graf-modal graf-pagina">${heroSeccion({ titulo: 'Graficar', sub: 'Revisa un TXT al instante: valores, gráficas y si sale DT o FT. No se guarda nada.' })}<div class="an-solo">${bloqueArchivos(a, null)}</div></div>`;
  return pagina(a, { titulo: esc(a.params.usuario || (a.tension || a.armonicos).nombre), sub: 'No se guarda', guardar: false, extra: '<button type="button" class="eqf-link an-nuevo" onclick="limpiarGraficar()">Empezar de nuevo</button>' });
}
