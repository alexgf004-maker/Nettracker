// Pantalla de un caso FT ("línea de vida", elegida por el equipo): plazo, lo que sigue con su botón, todos los pasos con
// fecha y quién, los datos del caso, cómo sale en los reportes y la bitácora. En el celular van en tres pestañas; en la
// compu, todo a la vista: a la izquierda la historia y a la derecha la bitácora y los datos.
import { cajaAntes } from './antes-app.js';
import { cabezaCaso } from './componentes.js';
import { state } from '../state.js';
import { USUARIOS } from '../config.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { hoyLocal } from '../domain/trabajo.js';
import { instaladaPorContratista, todosFT } from '../domain/expedientes.js';
import { bitacoraControl, ESTADOS_CONTROL, estadoAutomatico, estadoControl, PLAZOS_CONTROL, plazosControl } from '../domain/control.js';
import { compensa, analisisDeReclamo, DIAS_SOLUCION_FT, gpsFT, instalacionFT, sugerenciaNormalizado } from '../domain/ft.js';
import { lineaCaso } from '../domain/linea-caso.js';
import { codigoQueSigue, deOtroCaso, remedicionesCaso } from '../domain/remediciones-caso.js';
import { estadoMCI } from '../domain/mci.js';
import { TIPOS_RED } from '../domain/reclamo.js';
import { UMBRAL_FT } from '../domain/analisis.js';
import { INSTALACIONES_BT } from '../domain/analisis-bt.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { avisoFotos } from './ft.js';
import { graficaLinea } from './grafica-tiempo.js';
import { COLOR_FASE } from './medicion-bloques.js';
import { avisosDelCaso } from './equipo-avisos.js';
import { faltaPresupuesto, limiteFNE } from '../domain/fne.js';
import { CORREOS_PASO, esRecordatorio } from '../domain/correos-caso.js';
import { cajaArreglo } from './historial-red.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const ic = i => `<i class="ic ic-${i}"></i>`;

// Memo del caso: el código (con su correlativo) sale del estudio en BT; en MT se escribe en la solución
const estudioDe = x => (x.tipo === 'reclamo' ? state.reclamos?.[x.id]?.estudio : x.ft?.estudio) || {};
const memoDe = x => estudioDe(x).memo?.codigo || '';
const esBT = x => x.area === 'CPT BT';

export const casoAncho = () => matchMedia('(min-width: 1380px)').matches;
export function renderCasoFT() {
  const { clave, id } = state.ftEdit; const hoy = hoyLocal();
  const x = todosFT(clave === 'reclamo' ? {} : { [clave]: state.campanas?.[clave] }, clave === 'reclamo' ? state.reclamos : {}, state.records, hoy).find(f => f.id === id);
  if (!x) { state.ftEdit = null; return null; }
  const inst = instalacionFT(x, state.records);
  const analizado = x.tipo === 'reclamo' ? inst?.analisisReclamo?.fecha : x.caso.resultado?.origen === 'externo' && !x.caso.resultado.analisis ? null : x.caso.resultado?.fecha; // de un caso traído, esa es la fecha en que se trajo
  const c = { x, hoy, inst, a: `${jsArg(clave)}, ${jsArg(id)}`, pz: plazosControl(x, hoy), linea: lineaCaso(x, hoy, { inst, memo: memoDe(x), analizado: analizado || null }), ui: state.ftEdit };
  const v = state.ftEdit.vista || 'traza'; const lado = ladoALado(); const sigue = lado || v === 'traza' ? siguiente(c) : '';
  const cab = cabezaCaso({ titulo: x.caso.nombre || x.codigo, sub: [x.caso.nombre ? `<b>${esc(x.codigo)}</b>` : '', febTexto(x), esc(x.area)].filter(Boolean).join(', '), plazo: plazo(c), sigue: !!sigue });
  const notas = (lado || v === 'traza' ? avisos(c) : '') + avisosDelCaso(clave, id);
  if (lado) {
    // Lo que sigue, primero. Con espacio, lo hecho a la izquierda y lo que falta a su lado (el análisis, en la columna más
    // corta); si no, la historia completa
    const ancha = casoAncho(); const todos = c.linea.etapas.flatMap(e => e.pasos); const n = c.linea.sigue ? todos.indexOf(c.linea.sigue) : todos.length;
    const abajo = ancha ? (n > 8 ? 'der' : 'izq') : '';
    const cuerpo = ancha ? `<div class="cft-dos"><div class="cft-hechas">${historia(c, 'antes')}${abajo === 'izq' ? medicion(c) : ''}</div><div class="cft-faltan">${porRegistrar(c)}${historia(c, 'despues')}${abajo === 'der' ? medicion(c) : ''}</div></div>`
      : porRegistrar(c) + historia(c) + medicion(c);
    return `<div class="content cft cft-pc">${cab}<div class="cft-izq">${sigue}${notas}${cuerpo}${reportes(c)}</div>
      <div class="cft-der">${acciones(c)}${cajaArreglo(x)}${bitacora(c)}${cajaAntes(x.ft?.antes)}${solucion(c)}${usuario(c)}</div></div>`;
  }
  const tab = (k, t) => `<button type="button" role="tab" aria-selected="${v === k}" class="${v === k ? 'on' : ''}" onclick="verCasoFT(${jsArg(k)})">${t}</button>`;
  return `<div class="content cft">${cab}${sigue}${acciones(c)}${notas}${v === 'traza' ? cajaArreglo(x) + porRegistrar(c) : ''}
    <div class="cft-tabs" role="tablist">${tab('traza', 'Trazabilidad')}${tab('datos', 'Datos')}${tab('bitacora', 'Bitácora')}</div>
    ${v === 'datos' ? medicion(c) + usuario(c) + solucion(c) + reportes(c) : v === 'bitacora' ? bitacora(c) + cajaAntes(x.ft?.antes) : historia(c)}</div>`;
}

const febTexto = x => { const f = x.caso.resultado?.febNoPer; return f === undefined || f === '' || f === null ? '' : `FebNoPer ${esc(f)} %`; };

// ── Arriba: día del plazo, estado y barra con los días 72 y 82 ──
function plazo({ x, pz }) {
  const cerrado = pz.cerrado; const estado = `<span class="cft-estado">${esc(estadoControl(x))}</span>`;
  if (x.dias === null || x.dias === undefined) return `<div class="cft-plazo"><div class="caso-pl"><b>Sin fecha de inicio</b></div><div class="caso-pie">${estado}<span>No se puede contar el plazo de ${DIAS_SOLUCION_FT} días</span></div></div>`;
  const pct = n => Math.min(100, Math.max(0, (n * 100) / DIAS_SOLUCION_FT)).toFixed(1);
  const ejec = !cerrado && !x.vencido && pz.limiteEjec && !x.ft?.solucion?.hitos?.ejecutado && !x.remedicionInstalada && !x.plazo?.puesta;
  const p90 = x.plazo || {}; const puesta = p90.detenido || p90.penalizado; const dia = puesta ? p90.dia : x.dias; const mal = x.vencido || p90.penalizado;
  const tono = mal ? 'ro' : cerrado || p90.detenido ? 've' : x.dias >= PLAZOS_CONTROL.avisoDia ? 'am' : '';
  return `<div class="cft-plazo"><div class="caso-pl"><b>${puesta ? `Remedición el día ${dia}` : `Día ${dia} de ${DIAS_SOLUCION_FT}`}</b><span class="${mal ? 'tarde' : ''}">${mal ? 'venció' : cerrado || p90.detenido ? 'vencía' : 'vence'} el ${fmtDate(x.limite)}${p90.hora ? `, ${p90.hora}` : ''}</span></div>
    <div class="cft-regla"><i class="f ${tono}" style="width:${pct(dia)}%"></i>${x.vencido || cerrado || p90.detenido ? '' : `<i class="m" style="left:${pct(PLAZOS_CONTROL.avisoDia)}%" title="Día ${PLAZOS_CONTROL.avisoDia}: por vencer"></i><i class="m z" style="left:${pct(PLAZOS_CONTROL.diaEjecucion)}%" title="Día ${PLAZOS_CONTROL.diaEjecucion}: límite para ejecutar"></i>`}</div>
    <div class="caso-pie">${estado}${ejec ? `<span>ejecutar antes del ${dm(pz.limiteEjec)}</span>` : ''}</div></div>`;
}

const avisos = ({ x, pz, linea }) => [...(pz.plazo ? [pz.plazo] : []), ...pz.avisos].map(a => `<div class="cft-av ${a.nivel}">${ic(a.nivel === 'verde' ? 'check' : 'alerta')}<span>${esc(a.texto)}</span></div>`).join('')
  + (x.cerrado ? `<div class="cft-av verde">${ic('check')}<span>${linea.sigue ? 'El voltaje se normalizó. Falta el correo de cierre' : 'Caso cerrado por remedición normalizada'}</span></div>` : '');

function acciones({ x, a }) {
  const b = (icono, texto, nombre, onclick) => `<button type="button" aria-label="${nombre}" title="${nombre}" onclick="${onclick}">${ic(icono)}${texto}</button>`;
  const gps = gpsFT(x, state.records, state.reclamos);
  const donde = gps ? `<a href="https://maps.google.com/?q=${encodeURIComponent(`${gps.lat},${gps.lng}`)}" target="_blank" rel="noopener" title="Abrir en Google Maps">${ic('mapa')}Cómo llegar</a>` : b('mapa', 'Cómo llegar', 'Cómo llegar', "avisoFT('Este caso no tiene ubicación GPS')");
  const bt = esBT(x); const n = Object.keys(estudioDe(x).puntos || {}).length;
  return `<div class="eqf-acc fila">${b('grafica', 'Análisis', abrirAnalisis(x) ? 'Ver análisis de la medición' : 'Subir la medición', abrirAnalisis(x) || 'irASubirMedicionFT()')}
    ${bt ? b('medidor', `Estudio${n ? ` (${n})` : ''}`, 'Estudio: comparar puntos y proponer solución', `estudioCasoFT(${a})`) : b('correo', 'Correo DELSUR', 'Correo de aviso a DELSUR', `abrirCorreoFT(${a})`)}
    ${donde}${b('archivo', 'Memo', bt ? 'Memo CPT I (en el estudio)' : 'Memo: número en la solución', bt ? `estudioCasoFT(${a}, 'memo')` : 'editarSolucionFT(true)')}</div>`;
}
const abrirAnalisis = x => (x.tipo === 'reclamo' ? (x.instId ? `abrirAnalisisReclamo(${jsArg(x.instId)})` : '') : x.caso.resultado?.graficas ? `verGraficas(${jsArg(x.clave)}, ${jsArg(x.id)})` : '');

// ── Marcar un paso ──
const marcar = (p, a, fecha = 'null', prog = '') => (p.k === 'ejecSolicitada' && !p.sin ? `marcarFNE(${a}, ${fecha})` : p.k === 'aviso' ? `marcarAvisoFT(${a}, ${fecha})` : p.clase === 'paso' ? `marcarPasoFT(${a}, ${jsArg(p.k)}, ${fecha})` : `marcarHitoFT(${a}, ${jsArg(p.k)}, ${fecha}, ${prog ? `{ programada: ${prog} }` : '{}'})`);
const valor = id => `document.getElementById(${jsArg(id)}).value`;
const fechaProg = (id, v = '', cambio = '') => `<label class="cft-campo"><span>Fecha programada</span><input type="date" id="${id}" title="Fecha programada de la ejecución" value="${esc(v)}" ${cambio ? `onchange="${cambio}"` : ''}></label>`;
// Se decide con el memo aprobado: con presupuesto se agregan sus pasos
const PRESUPUESTO = { mayor: 'Sí', menor: 'No' };
const elegirPresupuesto = (x, a) => `<div class="cft-par">${Object.entries(PRESUPUESTO).map(([k, t]) => { const on = x.ft?.solucion?.trabajo === k; return `<button type="button" class="inst-prim sec ${on ? 'on' : ''}" aria-pressed="${on}" onclick="setSolucionFT(${a}, 'trabajo', '${k}')">${t}</button>`; }).join('')}</div>`;

const pedirRI = a => `<label class="cft-campo cft-ri"><span>Número de RI</span><input id="cft-ri-sigue" placeholder="RI00000000" autocomplete="off" onkeydown="if (event.key === 'Enter') guardarRI(${a}, this.value)"></label><button type="button" class="inst-prim" onclick="guardarRI(${a}, document.getElementById('cft-ri-sigue').value)">Guardar la RI</button>`;
// "Sigue ahora": el paso que toca, con todo lo necesario para hacerlo
function siguiente(c) {
  const { x, a, linea } = c; const p = linea.sigue;
  if (!p) return '';
  const conPpto = ['ri', 'ejecSolicitada'].includes(p.k) && faltaPresupuesto(x); // se marcó que no lleva y es una poda con balanceo
  let cuerpo = ''; const texto = p.clase === 'rem' || p.k === 'fotos' ? p.detalle : p.ayuda;
  if (p.k === 'aviso') cuerpo = `<button type="button" class="inst-prim" onclick="abrirCorreoFT(${a})">${ic('correo')} Preparar correo a DELSUR</button><button type="button" class="inst-prim sec" onclick="${marcar(p, a)}">${p.boton}</button>`;
  else if (p.clase === 'presupuesto' || conPpto) cuerpo = elegirPresupuesto(x, a);
  else if (p.clase === 'rem') cuerpo = remedicion(c, p);
  else if (p.clase === 'ri') cuerpo = pedirRI(a);
  else if (p.k === 'ejecSolicitada') cuerpo = `<button type="button" class="inst-prim" onclick="copiarFilaFNE(${a})">${ic('copiar')} Copiar la fila para el FNE</button><button type="button" class="inst-prim sec" onclick="${marcar(p, a)}">${p.boton}</button>`;
  else {
    if (p.programada !== undefined) cuerpo = fechaProg('cft-prog-sigue');
    // Con correo que enviar, primero se prepara; lo que se está esperando se puede recordar
    const correo = p.k === 'ejecConfirmada' && x.ft?.solucion?.fne ? null : CORREOS_PASO[p.k]; const rec = esRecordatorio(p.k); const abrir = correo ? `<button type="button" class="inst-prim ${rec ? 'sec' : ''}" onclick="abrirCorreoPaso(${a}, ${jsArg(p.k)})">${ic('correo')} ${rec ? 'Preparar recordatorio' : 'Preparar correo'}</button>` : '';
    const hecho = `<button type="button" class="inst-prim ${correo && !rec ? 'sec' : ''}" onclick="${marcar(p, a, 'null', p.programada !== undefined ? valor('cft-prog-sigue') : '')}">${p.boton}</button>`;
    cuerpo += rec ? hecho + abrir : abrir + hecho;
  }
  const resp = x.ft?.solucion?.responsable;
  const lim = ['ri', 'ejecSolicitada'].includes(p.k) ? limiteFNE(x).limite : '';
  const detalle = [esc(conPpto ? 'Está marcado que no, pero una poda con balanceo lleva presupuesto' : texto), lim ? `Su límite en el FNE ${c.hoy > lim ? 'venció' : 'es'} el ${dm(lim)}` : '', p.limite ? `${p.limite.vencido ? 'Venció' : 'A más tardar'} el ${dm(p.limite.fecha)}` : '', resp ? `Responsable: ${esc(resp)}` : ''].filter(Boolean).join('. ');
  return `<div class="cft-sigue"><small>Sigue ahora</small><h2>${esc(conPpto ? '¿Necesita presupuesto?' : p.falta)}</h2>${detalle ? `<p>${detalle}</p>` : ''}${p.k === 'fotos' ? avisoFotos(false) : ''}${p.clase === 'rem' ? cuerpo : `<div class="sigue-bot">${cuerpo}</div>`}</div>`;
}

// Pasos que ya se hicieron pero no quedaron registrados: se les pone la fecha de una vez
function porRegistrar({ x, a, ui, linea }) {
  const n = linea.sinRegistrar.length; if (!n) return '';
  const listas = linea.sinRegistrar.filter(p => ui.fechas?.[p.k]).length;
  return `<div class="eqf-caja cft-sin"><button type="button" class="cft-sin-t" aria-expanded="${!!ui.registrar}" onclick="abrirSinRegistrarFT()"><span><b>Pasos sin registrar</b><small>${x.remedicionInstalada ? 'Ya se está remidiendo' : 'El caso ya va más adelante'}, pero ${n === 1 ? 'este paso no tiene' : 'estos pasos no tienen'} fecha</small></span><span class="pil man e-ojo">${n}</span>${ic(ui.registrar ? 'chevron-down' : 'chevron-right')}</button>
    ${ui.registrar ? `<div class="cft-sin-l">${linea.sinRegistrar.map(p => `<label><span>${esc(p.titulo)}</span><input type="date" id="cft-sin-${p.k}" max="${hoyLocal()}" value="${esc(ui.fechas?.[p.k] || '')}" onchange="setFechaSinRegistrarFT(${jsArg(p.k)}, this.value)"></label>`).join('')}</div>
    <button type="button" class="inst-prim" ${listas ? '' : 'disabled'} onclick="guardarSinRegistrarFT(${a})">${listas ? `Guardar ${listas} ${listas === 1 ? 'fecha' : 'fechas'}` : 'Pon cuándo se hicieron'}</button>` : ''}</div>`;
}

// ── Línea de vida ── parte: 'antes' (hasta lo último antes de lo que sigue) o 'despues'; sin parte, completa
function historia(c, parte = '') {
  const { linea } = c; let pasado = false;
  const etapas = linea.etapas.map(e => {
    const pasos = e.pasos.filter(p => { if (p.actual) pasado = true; return !parte || (parte === 'antes' ? !pasado : pasado); });
    return { ...e, pasos, entera: pasos[0] === e.pasos[0] };
  }).filter(e => e.pasos.length);
  if (!etapas.length) return '';
  const total = etapas.reduce((n, e) => n + e.pasos.length, 0); let i = 0;
  const lado = e => `<span>${e.dias}</span>`;
  return `<div class="eqf-caja cft-vida">${etapas.map(e => `${e.entera ? `<div class="cft-etapa"><h3>${e.titulo}</h3>${lado(e)}</div>` : ''}${e.pasos.map(p => pasoHTML(c, p, ++i === total)).join('')}`).join('')}</div>`;
}

function pasoHTML(c, p, ultimo) {
  const { a, ui, linea } = c;
  const clase = p.clase === 'nota' ? 'nota' : p.mal ? 'mal' : p.hecho ? 'ok' : p.actual ? 'act' : p.sin ? 'sin' : 'fal';
  const icono = { nota: 'editar', mal: 'alerta', ok: 'check', act: 'reloj' }[clase];
  // Lo de la remedición ya está arriba, en "Sigue ahora"
  const seAbre = !['fijo', 'nota'].includes(p.clase) && !(p.clase === 'rem' && linea.sigue?.clase === 'rem');
  const abierto = seAbre && ui.paso === p.k;
  const titulo = seAbre ? `<button type="button" class="cft-pt" aria-expanded="${abierto}" onclick="verPasoFT(${jsArg(p.k)})">${esc(p.titulo)}</button>` : `<b class="cft-pt">${esc(p.titulo)}</b>`;
  const rapido = p.actual && (p.clase === 'paso' || (p.clase === 'hito' && p.programada === undefined)) && !abierto;
  const lado = rapido ? `<button type="button" class="eqf-link" aria-label="Marcar hoy: ${esc(p.titulo)}" onclick="${marcar(p, a)}">Marcar</button>` : p.limite ? `<span class="cft-lim ${p.limite.vencido ? 'ro' : ''}">${p.limite.vencido ? 'venció el' : 'antes del'} ${dm(p.limite.fecha)}</span>` : p.dia !== null && p.dia !== undefined ? `<span class="cft-dia">día ${p.dia}</span>` : '';
  const analisis = p.k === 'resultado' && abrirAnalisis(c.x) ? `<button type="button" class="eqf-link" onclick="${abrirAnalisis(c.x)}">Ver análisis y gráficas</button>` : p.k === 'resultado' ? '<button type="button" class="eqf-link" onclick="irASubirMedicionFT()">Subir su TXT</button>' : p.k === 'remedicion' && !abierto && seAbre ? subirRemedicion(c.x, a) : '';
  return `<div class="cft-p ${clase} ${ultimo ? 'fin' : ''}" data-paso="${p.k}"><span class="cft-f">${p.actual ? 'hoy' : dm(p.fecha)}</span><span class="cft-c">${icono ? ic(icono) : ''}</span><div class="cft-tx">${titulo}${p.detalle ? `<small>${esc(p.detalle)}</small>` : ''}${analisis}</div>${lado}
    ${abierto ? `<div class="cft-pop ${p.clase === 'rem' ? 'ancho' : ''}">${editarPaso(c, p)}</div>` : ''}</div>`;
}

// Al tocar un paso: ponerle fecha y marcarlo o, si ya está, corregir la fecha o deshacerlo
function editarPaso(c, p) {
  const { x, a, hoy } = c; const k = jsArg(p.k);
  if (p.clase === 'presupuesto') return elegirPresupuesto(x, a);
  if (p.clase === 'rem') return remedicion(c, p);
  if (p.clase === 'ri') return p.hecho ? `<label class="cft-campo"><span>Número de RI</span><input id="cft-ri-paso" autocomplete="off" value="${esc(p.detalle)}" onchange="guardarRI(${a}, this.value)"></label>` : p.actual ? '<p class="cft-nota">Se guarda arriba, en «Sigue ahora».</p>' : pedirRI(a);
  const id = `cft-f-${p.k}`; const campo = (v, cambio) => `<label class="cft-campo"><span>Fecha</span><input type="date" id="${id}" title="Fecha" value="${esc(v)}" ${cambio ? `onchange="${cambio}"` : ''}></label>`;
  if (p.hecho) {
    const hito = p.clase === 'hito';
    return `${campo(p.fecha, hito ? `fechaHitoFT(${a}, ${k}, 'fecha', this.value)` : `fechaPasoFT(${a}, ${k}, this.value)`)}${p.programada !== undefined ? fechaProg(`${id}-prog`, p.programada, `fechaHitoFT(${a}, ${k}, 'programada', this.value)`) : ''}
      <button type="button" class="inst-prim sec" onclick="${p.k === 'aviso' ? `quitarAvisoFT(${a})` : hito ? `quitarHitoFT(${a}, ${k})` : `quitarPasoFT(${a}, ${k})`}">Deshacer</button>`;
  }
  const prog = p.programada !== undefined;
  return `${campo(p.sin ? '' : hoy)}${prog ? fechaProg(`${id}-prog`) : ''}<button type="button" class="inst-prim" onclick="${marcar(p, a, valor(id), prog ? valor(`${id}-prog`) : '')}">Marcar</button>`;
}

// ── Remedición ── código y fecha (se llenan solos al instalarla o al subir el TXT), análisis y si se normalizó
function remedicion(c) {
  const { x, a } = c; const rem = x.ft.remedicion || {}; const ri = x.remedicionInstalada; const hechas = x.remediciones || [];
  const an = x.tipo === 'reclamo' ? [...hechas].reverse().map(analisisDeReclamo).find(Boolean) : rem.analisis; const sug = sugerenciaNormalizado(an);
  const marca = v => (sug === v && rem.normalizado !== v ? 'sugerido' : '');
  let html = '<div class="cft-rem">';
  if (ri) html += `<div class="cft-av azul">${ic('info')}<span>Instalación encontrada: ${esc(ri.codigo)} desde el ${fmtDate(ri.fecha)}${ri.retirado ? ' (retirada)' : ''}</span></div>`;
  else html += `<button type="button" class="inst-prim sec" onclick="abrirDespachoRemediciones()">${ic('despachos')} Despachar remediciones</button>`;
  html += `<div class="cft-par"><label class="cft-campo"><span>Código</span><input id="cft-rem-codigo" value="${esc(rem.codigo || ri?.codigo || '')}" onchange="setRemedicionFT(${a}, 'codigo', this.value)"></label>
    <label class="cft-campo"><span>Fecha</span><input type="date" id="cft-rem-fecha" value="${esc(rem.fecha || '')}" onchange="setRemedicionFT(${a}, 'fecha', this.value)"></label></div>`;
  // Quitar la que se puso por error (con varias, cada una lleva el suyo); si es de otro caso, se avisa
  const unica = Object.values(rem).some(v => v !== undefined && v !== null && v !== '') && remedicionesCaso(x.codigo, x.ft).length < 2; const cod = rem.codigo || rem.analisis?.archivo || ''; const otro = deOtroCaso(cod, x.codigo, x.codigoCaso, x.caso?.codigoEnte);
  const quitar = unica ? `<button type="button" class="eqf-link rem-quitar" aria-label="Quitar la remedición${cod ? ` ${esc(cod)}` : ''}" onclick="quitarRemedicionFT(${a}, ${jsArg(cod)})">Quitar esta remedición</button>` : '';
  html += otro ? `<div class="cft-av amarillo">${ic('alerta')}<span>${esc(otro)}, no es de este caso. ${unica ? `Al quitarla, el caso sigue donde iba.<br>${quitar}` : ''}</span></div>` : quitar;
  html += x.tipo === 'reclamo' ? `${hechas.map(m => remedicionReclamo(m, m === hechas[hechas.length - 1] && rem.normalizado === undefined ? sug : null)).join('')}<p class="cft-nota">${hechas.length ? 'Es la misma que está en el expediente del reclamo.' : 'La remedición del reclamo se analiza en su expediente, como las demás mediciones.'} <button type="button" class="eqf-link" onclick="expedienteCasoFT(${jsArg(x.id)}, 'recorrido')">Abrir el expediente</button></p>${subirRemedicion(x, a, 'inst-prim sec')}` : analisisRemedicion(c, an, sug);
  html += `<div class="cft-preg"><span>¿La remedición demuestra que el voltaje se normalizó?</span><div class="cft-par">
    <button type="button" class="inst-prim sec ${rem.normalizado === true ? 'on' : ''} ${marca(true)}" aria-pressed="${rem.normalizado === true}" onclick="setRemedicionFT(${a}, 'normalizado', true)">Sí, se normalizó</button>
    <button type="button" class="inst-prim sec ${rem.normalizado === false ? 'on' : ''} ${marca(false)}" aria-pressed="${rem.normalizado === false}" onclick="setRemedicionFT(${a}, 'normalizado', false)">No</button></div></div>`;
  return html + '</div>';
}
const sugerencia = si => `<div class="cft-av ${si ? 'verde' : 'rojo'}">${ic(si ? 'check' : 'alerta')}<span>Sugerencia: <b>${si ? 'Sí, se normalizó' : 'No se normalizó'}</b> (remedición válida ${si ? 'dentro' : 'fuera'} de tolerancia). Confírmalo abajo.</span></div>`;
// Reclamos: el análisis de cada remedición guardado en su expediente. Si le falta, se sube desde aquí y queda en el mismo lugar
function remedicionReclamo(m, sug) {
  const i = m.inst; const a = analisisDeReclamo(m); const g = i.analisisReclamo; const id = jsArg(i.id);
  let html = `<div class="rem-analisis"><div class="rem-cab"><b>Análisis de la ${esc(m.codigo)}</b>${a ? `<button type="button" class="eqf-link" onclick="abrirAnalisisReclamo(${id})">Ver análisis y gráficas</button>` : ''}</div>`;
  if (a) return `${html}<div class="rem-datos">${g?.archivos?.tension ? `<span>Archivo <b>${esc(g.archivos.tension)}</b></span>` : ''}<span>FebNoPer <b>${a.febNoPer === null ? '—' : `${a.febNoPer.toFixed(2)} %`}</b> ${a.tolerancia ? (a.tolerancia === 'dentro' ? '<span class="tg verde">DT</span>' : '<span class="tg rojo">FT</span>') : ''}</span>${g?.fecha ? `<span>Analizada el <b>${fmtDate(g.fecha)}</b></span>` : ''}</div>
    ${a.medicion === 'valida' ? '' : `<div class="cft-av amarillo">${ic('alerta')}<span>Error de nivel de tensión. Revisa sus datos en el análisis.</span></div>`}${sug === null || sug === undefined ? '' : sugerencia(sug)}</div>`;
  if (!i.retirado && !instaladaPorContratista(i)) return `${html}<div class="page-sub">La app la tiene en campo. Registra el retiro para subir su TXT.</div><button type="button" class="inst-prim sec" onclick="openRetiroModal(${id})">Registrar retiro</button></div>`;
  return `${html}<div class="page-sub">Todavía no tiene su análisis guardado.</div><label class="btn-accion">${ic('subir')} Subir su TXT<input type="file" accept=".txt,text/plain" multiple hidden aria-label="Subir el TXT de la ${esc(m.codigo)}" onchange="subirTXTRemedicionRE(${id}, this.files); this.value=''"></label></div>`;
}
// Casos de campaña: cada remedición con su TXT, su resultado (mismos criterios de Resultados) y su gráfica. La última es la
// que decide; solo sugiere la respuesta
function analisisRemedicion(c, ultimo, sug) {
  const { x, a: args } = c; const todas = remedicionesCaso(x.codigo, x.ft);
  const subir = (t, nombre, para, varios) => `<label class="btn-accion">${ic('subir')} ${t}<input type="file" accept=".txt,text/plain" ${varios ? 'multiple ' : ''}data-recibe="remedicion suelta" data-clave="${esc(x.clave)}" data-caso="${esc(x.id)}" aria-label="${nombre}" hidden onchange="subirTXTRemedicionFT(${args}, this.files${para ? `, ${jsArg(para)}` : ''}); this.value=''"></label>`;
  if (!todas.length) return `<div class="rem-analisis"><div class="rem-cab"><b>Análisis de la remedición</b>${subir('Subir TXT', 'Subir TXT de la remedición', '', true)}</div><div class="page-sub">Sube el TXT de la remedición (CR2…) para calcular su FebNoPer con los datos del caso. Si se midió más de una vez, súbelos todos.</div></div>`;
  const sigue = codigoQueSigue(x.codigo, x.ft); const varias = todas.length > 1;
  return todas.map(r => unaRemedicion(c, r, r.ultima ? sug : null, varias, subir)).join('') + (sigue ? `<div class="rem-otra">${subir('Subir otra remedición', 'Subir otra remedición', '', true)}<small>Cada una se guarda con el número de su nombre. La que sigue es la ${esc(sigue)}.</small></div>` : '');
}
function unaRemedicion({ x, a: args }, r, sug, varias, subir) {
  const a = r.analisis; const cod = jsArg(r.codigo);
  let html = `<div class="rem-analisis" data-rem="${esc(r.codigo)}"><div class="rem-cab"><b>${varias ? esc(r.codigo) : 'Análisis de la remedición'}${varias && r.ultima ? ' <small>La última: decide el caso</small>' : ''}</b>${subir('Cambiar TXT', varias ? `Cambiar el TXT de la ${r.codigo}` : 'Subir TXT de la remedición', r.codigo)}</div>`;
  const dt = a.medicion === 'valida' && a.tolerancia ? (a.tolerancia === 'dentro' ? '<span class="tg verde">DT</span>' : '<span class="tg rojo">FT</span>') : '';
  const est = { valida: 'Válida', fallida: 'Fallida', revisar: 'Por revisar' }[a.medicion] || a.estado;
  html += `<div class="rem-datos"><span>Archivo <b>${esc(a.archivo)}</b></span>${varias && r.fecha ? `<span>Medida el <b>${fmtDate(r.fecha)}</b></span>` : ''}<span>Registros <b>${a.registros ?? '—'}</b></span><span>Válidos <b>${a.validos ?? '—'}</b></span><span>FT <b>${a.ft ?? '—'}</b></span>
    <span>FebNoPer <b>${a.febNoPer !== null && a.febNoPer !== undefined ? `${esc(a.febNoPer)} %` : '—'}</b> ${dt}</span><span>Medición <b>${esc(est)}</b></span>${!r.ultima && r.normalizado === false ? '<span>Se respondió <b>No se normalizó</b></span>' : ''}</div>`;
  const faltan = esBT(x) && (!x.caso.urbanidad || !x.caso.tipoInstalacion);
  if (faltan && r.ultima) {
    const elegir = (campo, t, l) => `<label class="cft-campo"><span>${t}</span><select onchange="datoRemedicionFT(${args}, '${campo}', this.value)"><option value="">Elegir</option>${l.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>`;
    html += `<p class="cft-nota">Para calcular el FebNoPer falta:</p><div class="cft-par">${x.caso.tipoInstalacion ? '' : elegir('instalacion', 'Instalación', Object.entries(INSTALACIONES_BT))}${x.caso.urbanidad ? '' : elegir('urbanidad', 'Urbanidad', [['U', 'Urbano'], ['R', 'Rural']])}</div>`;
  } else if (!faltan && a.medicion !== 'valida' && a.detalle) html += `<div class="cft-av amarillo">${ic('alerta')}<span>${esc(a.detalle)}</span></div>`;
  if (sug !== null) html += sugerencia(sug);
  const l = state.remLectura;
  if (l?.clave === x.clave && l.id === x.id && l.codigo === r.codigo && l.d) {
    const fases = Object.keys(l.d.U || {}).filter(p => l.d.U[p]?.v?.some(v => v > 0));
    const banda = a.nominal && a.tol ? { nominal: a.nominal, tol: a.tol, sup: a.nominal * (1 + a.tol), inf: a.nominal * (1 - a.tol) } : null;
    html += graficaLinea({ id: 'rem-' + x.id, titulo: `Tensión de la remedición ${a.archivo}`, unidad: 'V', t: l.d.t, fechas: l.d.fechas, series: fases.map(p => ({ nombre: `U${p}`, color: COLOR_FASE[p], v: l.d.U[p].v })), banda, piso: banda ? banda.nominal * 0.7 : null });
  } else html += `<button class="b b-g b-chico" onclick="verGraficaRemedicionFT(${args}, ${cod})">${ic('grafica')} Ver gráfica de tensión</button>`;
  if (varias) html += `<button type="button" class="eqf-link rem-quitar" aria-label="Quitar la remedición ${esc(r.codigo)}" onclick="quitarRemedicionFT(${args}, ${cod})">Quitar</button>`;
  return html + '</div>';
}

// ── Datos ──
const dato = (t, v, ancho, falta = 'Pendiente') => `<div class="${ancho ? 'w2' : ''}"><small>${t}</small><b class="${v ? '' : 'q'}">${v ? esc(v) : falta}</b></div>`;
const caja = (titulo, lado, cuerpo, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t"><span>${titulo}</span>${lado}</div>${cuerpo}</section>`;

// Medida antes de la app o anotada a mano: se le sube su TXT original para tener sus gráficas. En los reclamos, con la ventana de
// una medición hecha fuera de la app; en las campañas, con el análisis de siempre
function subirMedicion(x, a, hay) {
  const t = hay ? 'Cambiar el TXT' : 'Subir el TXT de la medición';
  if (x.tipo === 'reclamo') return hay ? '' : `<button type="button" class="inst-prim" onclick="abrirMedicionFuera(${jsArg(x.id)}, ${x.n})">${ic('subir')} ${t}</button>`;
  return hay && !x.externo ? '' : `<label class="${hay ? 'eqf-link' : 'inst-prim'}">${hay ? '' : ic('subir')} ${t}<input type="file" accept=".txt,text/plain" hidden aria-label="${t}" onchange="subirTXTCasoFT(${a}, this.files); this.value=''"></label>`;
}
// La remedición de un caso de antes de la app, a la vista en su paso (en los demás se llega tocando el paso)
function subirRemedicion(x, a, clase = 'eqf-link') {
  if (!(x.externo || x.ft.antes) || x.remedicionInstalada || x.ft.remedicion?.analisis) return '';
  const t = 'Subir el TXT de la remedición';
  if (x.tipo === 'reclamo') return x.n < 6 ? `<button type="button" class="${clase}" onclick="abrirMedicionFuera(${jsArg(x.id)}, ${x.n + 1})">${t}</button>` : '';
  return `<label class="${clase}">${t}<input type="file" accept=".txt,text/plain" multiple hidden aria-label="${t}" onchange="subirTXTRemedicionFT(${a}, this.files); this.value=''"></label>`;
}
const DIFIERE = { dentro: 'El TXT da dentro de tolerancia y el caso se lleva como FT. Revisa que sea su medición, la instalación y la urbanidad.', error: 'El TXT da error de nivel de tensión. Revisa sus datos en el análisis.' };
function medicion({ x, inst, a }) {
  const r = x.caso.resultado || {}; const an = r.analisis || {}; const abrir = abrirAnalisis(x); const n = v => Number(v).toLocaleString('en-US');
  const dif = x.difiere || r.difiere; const difiere = dif === 'revisar' ? `El TXT quedó por revisar${an.detalle ? `: ${an.detalle}` : ''}. El caso sigue como FT.` : DIFIERE[dif];
  const datos = [dato('FebNoPer', febTexto(x).replace('FebNoPer ', ''), false, 'Sin dato'), dato('Límite', `${UMBRAL_FT * 100} %`)];
  if (an.registros) datos.push(dato('Registros válidos', `${n(an.registrosValidos ?? an.registros)} de ${n(an.registros)}`), dato('Registros fuera', an.registrosFT === undefined || an.registrosFT === null ? '' : n(an.registrosFT), false, 'Sin dato'));
  const corta = t => String(t || '').replace(/:\d\d$/, '');
  if (an.inicio || an.fin) datos.push(dato('Desde', corta(an.inicio), false, 'Sin dato'), dato('Hasta', corta(an.fin), false, 'Sin dato'));
  else datos.push(dato('Instalada', x.inicio ? fmtDate(x.inicio) : '', false, 'Sin dato'), dato('Retirada', inst?.retirado && inst.fechaRetiroReal ? fmtDate(inst.fechaRetiroReal) : '', false, inst && !inst.retirado ? 'En campo' : 'Sin dato'));
  return caja('Análisis de la medición', '<span class="pil roj">Fuera de tolerancia</span>', `<div class="eqf-datos">${datos.join('')}</div>${difiere ? `<div class="cft-av amarillo">${ic('alerta')}<span>${esc(difiere)}</span></div>` : ''}${abrir ? `<button type="button" class="inst-prim sec" onclick="${abrir}">${x.sinAnalizar ? 'Analizar la medición' : 'Ver gráficas y análisis completo'}</button>` : '<p class="cft-nota">Todavía no está su TXT en la app. Con él salen sus gráficas y el FebNoPer.</p>'}${subirMedicion(x, a, !!abrir)}`, 'cft-medicion');
}

function usuario({ x, a, inst }) {
  const re = x.tipo === 'reclamo' ? state.reclamos?.[x.id] || {} : null; const c = re || x.caso; const pr = inst?.analisisReclamo?.params || {};
  const tipoInst = c.tipoInstalacion || (re ? { 1: 'Monofásico', 2: 'Bifásico', 3: 'Trifásico' }[pr.fases] : '') || '';
  const urb = c.urbanidad || (re && TIPOS_RED[pr.red] ? TIPOS_RED[pr.red].label.split(' / ')[0] : '');
  const v = (t, val, ancho) => dato(t, val, ancho, 'Sin dato');
  return caja('Usuario', re ? `<button type="button" class="eqf-link" onclick="expedienteCasoFT(${jsArg(x.id)}, 'datos')">Abrir expediente</button>` : `<button type="button" class="eqf-link" onclick="abrirCaso(${a})">Editar</button>`,
    `<div class="eqf-datos">${v('Nombre', c.nombre, true)}${v('Dirección', c.direccion || c.direccionEnte, true)}${v('NC', c.nc)}${v('Medidor', c.medidor)}${v('CT / DS', [...new Set([c.ct, c.corte].filter(Boolean))].join(' / '))}${v('Alimentador', c.alimentador)}${v('Urbanidad', { U: 'Urbano', R: 'Rural' }[urb] || urb)}${v('Instalación', tipoInst)}</div>`);
}

function solucion({ x, a, ui }) {
  const sol = x.ft?.solucion || {}; const comp = x.ft?.compensacionDiaria; const ri = x.remedicionInstalada; const rem = x.ft?.remedicion || {};
  if (!ui.solucion) {
    return caja('Solución', '<button type="button" class="eqf-link" onclick="editarSolucionFT(true)">Editar</button>', `<div class="eqf-datos">${dato('¿Necesita presupuesto?', PRESUPUESTO[sol.trabajo], false, 'Sin definir')}${dato('Responsable', sol.responsable, false, 'Sin asignar')}
      ${dato('Memo', memoDe(x))}${dato('Estado en los reportes', sol.estado ? `${sol.estado} (a mano)` : 'Automático')}${dato('PPTO / RI', sol.ri)}${dato('Código FPE', sol.fpe)}${dato('Compensación diaria', comp ? `$${Number(comp).toFixed(2)}` : '', false, compensa(x) ? 'Sin dato' : 'No se compensa')}${dato('Remedición', ri?.codigo || rem.codigo)}</div>`, 'cft-solucion');
  }
  const campo = (t, h) => `<label class="cft-campo"><span>${t}</span>${h}</label>`; const guardar = k => `onchange="setSolucionFT(${a}, '${k}', this.value)"`;
  const op = (lista, v) => lista.map(o => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('');
  return caja('Solución', '<button type="button" class="eqf-link" onclick="editarSolucionFT(false)">Listo</button>', `<div class="cft-form">
    <div class="cft-campo"><span>¿Necesita presupuesto?</span>${elegirPresupuesto(x, a)}</div>
    ${campo('Responsable', `<select id="cft-responsable" ${guardar('responsable')}><option value="">Sin asignar</option>${op(USUARIOS.map(u => u.nombre), sol.responsable)}</select>`)}
    ${campo('Estado en los reportes', `<select id="cft-estado" ${guardar('estado')}><option value="">Automático: ${esc(estadoAutomatico(x))}</option>${op(ESTADOS_CONTROL, sol.estado)}</select>`)}
    ${esBT(x) ? '' : campo('Memo (Cód. CPT del MCI)', `<input id="cft-memo" value="${esc(memoDe(x))}" onchange="setMemoFT(${a}, this.value)">`)}
    <div class="cft-par">${campo('PPTO / RI', `<input id="cft-ri" value="${esc(sol.ri || '')}" ${guardar('ri')}>`)}${campo('Código FPE', `<input id="cft-fpe" value="${esc(sol.fpe || '')}" ${guardar('fpe')}>`)}</div>
    ${campo('Compensación diaria informada ($)', `<input id="cft-compensacion" inputmode="decimal" value="${esc(comp ?? '')}" onchange="setCompensacionFT(${a}, this.value)">`)}
    ${x.externo ? campo('Inicio de los 90 días (medición inicial)', `<input id="cft-inicio" type="date" max="${hoyLocal()}" value="${esc(x.inicio || '')}" onchange="setInicioFT(${a}, this.value)">`) : ''}
    ${x.externo && !(x.tipo === 'reclamo' ? x.instId && !x.sinAnalizar : typeof x.caso.resultado?.analisis?.febNoPer === 'number') ? campo('FebNoPer de la medición inicial (%)', `<input id="cft-feb" inputmode="decimal" value="${esc(x.caso.resultado?.febNoPer ?? '')}" onchange="setFebAntes(${a}, this.value)">`) : ''}</div>`, 'cft-solucion');
}

// Lo que se manda en el MCI y en el cuadro de CPT DELSUR
function reportes({ x }) {
  const h = x.ft?.solucion?.hitos || {}; const f = k => (h[k] ? fmtDate(h[k].fecha) : ''); const ult = bitacoraControl(x)[0];
  return caja('Así sale en los reportes', '', `<div class="eqf-datos cft-seis">${dato('Estado en el MCI', estadoMCI(estadoControl(x)))}${dato('Días', x.dias === null || x.dias === undefined ? '' : String(x.dias), false, 'Sin dato')}${dato('PTTO solicitado', f('pttoSolicitado'))}${dato('PTTO recibido', f('pttoRecibido'))}${dato('Ejecución solicitada', f('ejecSolicitada'))}${dato('Inicio de remedición', x.remedicionInstalada ? fmtDate(x.remedicionInstalada.fecha) : '')}
    ${dato('Avance en el cuadro de CPT DELSUR', ult?.texto, true, 'Sin avances')}</div>`, 'cft-reportes');
}

function bitacora({ x, a, ui }) {
  const lista = bitacoraControl(x); const corta = ladoALado() && !ui.todas && lista.length > 6;
  return caja('Bitácora', lista.length ? `<button type="button" class="eqf-link" onclick="copiarAvanceFT(${a})">Copiar avance</button>` : '', `<div class="cft-escribe"><input id="ft-nota" aria-label="Avance" value="${esc(state.ftNota)}" oninput="setFTNota(this.value)" onkeydown="if (event.key === 'Enter') agregarNotaFT(${a})" placeholder="Escribe un avance"><button type="button" class="inst-prim" onclick="agregarNotaFT(${a})">Agregar</button></div>
    ${(corta ? lista.slice(0, 5) : lista).map(n => `<div class="cft-nt"><small>${[dm(n.fecha), esc(n.por)].filter(Boolean).join(', ')}</small>${esc(n.texto)}</div>`).join('') || '<p class="cft-nota">Lo que escribas aquí sale como avance en el MCI y en el cuadro de CPT DELSUR.</p>'}
    ${corta ? `<button type="button" class="eqf-link" onclick="verBitacoraFT()">Ver las ${lista.length}</button>` : ''}`, 'cft-bitacora');
}
