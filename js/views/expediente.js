// Pantalla de un reclamo ("Recorrido", elegida por el equipo): plazo, accesos, lo que sigue con sus botones y los pasos
// de cada medición. En el celular va en tres pestañas (Recorrido, Datos e Inspección); en la compu, el recorrido con los
// accesos, el usuario y la inspección a la derecha.
import { cajaAntes } from './antes-app.js';
import { cabezaCaso } from './componentes.js';
import { casoPorCodigo, ETAPAS_MEDICION, instaladaPorContratista, PUNTO_DS } from '../domain/expedientes.js';
import { inspeccionVacia, normalizarInspeccion, seccionesInspeccion } from '../domain/inspeccion.js';
import { cumple, pct, recorridoExpediente, textoTension } from '../domain/recorrido.js';
import { minimoBajo, minimosMedicion, voltios } from '../domain/trabajos-dt.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { casoAncho } from './caso-ft.js';
import { avisosDelCaso } from './equipo-avisos.js';
import { vistaInspeccion } from './inspeccion.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const ddmm = f => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}` : '');
const ic = i => `<i class="ic ic-${i}"></i>`;
const pil = (c, t) => `<span class="pil ${c}">${esc(t)}</span>`;
const PIL_ETAPA = { sin_instalar: 'gris', externa: 'gris', programada: 'gris', en_campo: 'cam', descarga_pendiente: 'man', retirada: 'dis' };
const link = (texto, onclick, nombre = '') => `<button type="button" class="eqf-link" ${nombre ? `aria-label="${esc(nombre)}"` : ''} onclick="${onclick}">${texto}</button>`;
const boton = (texto, onclick, sec = false, nombre = '') => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" ${nombre ? `aria-label="${esc(nombre)}"` : ''} onclick="${onclick}">${texto}</button>`;
const caja = (titulo, lado, cuerpo, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t"><span>${titulo}</span>${lado}</div>${cuerpo}</section>`;
const dato = (t, v, ancho) => `<div class="${ancho ? 'w2' : ''}"><small>${t}</small><b class="${v ? '' : 'q'}">${v ? esc(v) : 'Sin dato'}</b></div>`;
const ubicado = e => e.lat != null && e.lat !== '' && e.lng != null && e.lng !== '';
const mapa = e => `https://www.google.com/maps?q=${encodeURIComponent(`${e.lat},${e.lng}`)}`;

export function renderExpediente(e, hoy) {
  const r = e.resumen; const c = { e, hoy, r, id: jsArg(e.id), bt: e.area === 'CPT BT', ...recorridoExpediente(e, state.records, hoy, state.minimosReclamo) };
  if (r.mismo) { c.sigue = null; c.plazo = { titulo: `Se sigue en ${r.mismo}`, pct: null, detalle: '' }; }
  c.archivos = r.mediciones.some(m => [m.inst, ...m.puntos.map(x => x.inst)].some(i => i?.analisisReclamo?.archivos));
  const vista = ['datos', 'inspeccion'].includes(state.expedienteVista) ? state.expedienteVista : 'recorrido';
  const codigo = e.codigo; // el del reclamo; el de cada remedición va en su recorrido
  const sigue = vista !== 'recorrido' ? '' : r.mismo ? mismoCaso(c) : siguiente(c);
  const cab = cabezaCaso({ titulo: e.nombre || codigo, sub: [e.nombre ? `<b>${esc(codigo)}</b>` : '', esc(e.area), esc(e.motivo)].filter(Boolean).join(', '), plazo: plazo(c), sigue: !!sigue });
  const tab = (k, t) => `<button type="button" role="tab" aria-selected="${vista === k}" class="${vista === k ? 'on' : ''}" onclick="setExpedienteVista(${jsArg(k)})">${t}</button>`;
  const tabs = `<div class="cft-tabs" role="tablist">${tab('recorrido', 'Recorrido')}${tab('datos', 'Datos')}${tab('inspeccion', 'Inspección')}</div>`;
  const otros = avisosDelCaso('reclamo', e.id);
  const forma = vista === 'datos' ? vistaDatos(e) : vista === 'inspeccion' ? vistaInspeccion(e) : '';
  if (ladoALado()) {
    const pasos = r.mediciones.map((m, i) => medicion(c, i)).join(''); const lado = trabajos(c) + avisos(c) + r.mediciones.map(m => puntos(c, m)).join('') + remedir(c);
    const cuerpo = forma ? tabs + forma : sigue + otros + (casoAncho() ? `<div class="cft-dos"><div class="cft-hechas">${pasos}</div><div class="cft-faltan">${lado}</div></div>` : trabajos(c) + pasos + avisos(c) + r.mediciones.map(m => puntos(c, m)).join('') + remedir(c));
    return `<div class="content cft cft-pc exped">${cab}<div class="cft-izq">${cuerpo}</div><div class="cft-der">${acciones(c)}${vista === 'datos' ? '' : usuario(c)}${vista === 'inspeccion' ? '' : inspeccion(c)}${cajaAntes(c.e.ft?.antes)}</div></div>`;
  }
  return `<div class="content cft exped">${cab}${forma ? tabs + forma : sigue + acciones(c) + otros + trabajos(c) + tabs + r.mediciones.map((m, i) => medicion(c, i)).join('') + avisos(c) + r.mediciones.map(m => puntos(c, m)).join('') + remedir(c) + cajaAntes(e.ft?.antes)}</div>`;
}

// ── Arriba ──
// El día a la izquierda y lo que urge a la derecha; debajo de la barra, el detalle y la fecha límite (si el detalle no la dice)
function plazo({ plazo: p }) {
  const punta = ([t, f]) => (f ? `${t} ${ddmm(f)}` : ''); const porDia = /^Día/.test(p.chip || '');
  const chip = p.chip || p.icono ? `<span class="exped-chip ${p.chipTono || ''}">${p.icono ? ic(p.icono) : esc(p.chip)}</span>` : '';
  const hasta = p.pct === null || !p.hasta?.[1] || (p.detalle || '').includes(`${ddmm(p.hasta[1])}/`) ? '' : punta(p.hasta);
  return `<div class="cft-plazo"><div class="caso-pl">${porDia ? `<b>${esc(p.chip)}</b><span class="${{ ro: 'tarde', am: 'ojo' }[p.tono] || ''}">${esc(p.titulo)}</span>` : `<b>${chip}${esc(p.titulo)}</b>`}</div>
    ${p.pct === null ? '' : `<div class="cft-regla"><i class="f ${p.tono}" style="width:${p.pct}%"></i></div>`}${p.detalle || hasta ? `<div class="caso-pie"><span>${esc(p.detalle)}</span>${hasta ? `<span>${hasta}</span>` : ''}</div>` : ''}</div>`;
}

function acciones({ e, id, r, bt, archivos }) {
  const b = (icono, texto, nombre, onclick) => `<button type="button" aria-label="${esc(nombre)}" title="${esc(nombre)}" ${onclick ? `onclick="${onclick}"` : 'disabled'}>${ic(icono)}${texto}</button>`;
  const retiradas = [...r.mediciones].reverse().filter(m => m.inst?.retirado); const med = retiradas.find(m => m.resultado) || retiradas[0]; const ultima = [...r.mediciones].reverse().find(m => m.inst)?.inst;
  const n = Object.keys(e.estudio?.puntos || {}).length;
  const caso = b('ft', 'Caso FT', 'Abrir el caso FT', `abrirFT('reclamo', ${id})`);
  const analisis = b('grafica', 'Análisis', 'Análisis de la medición', med && `abrirAnalisisReclamo(${jsArg(med.inst.id)})`);
  const llegar = ubicado(e) ? `<a href="${mapa(e)}" target="_blank" rel="noopener" title="Abrir en Google Maps">${ic('map-pin')}Cómo llegar</a>` : b('map-pin', 'Cómo llegar', 'Cómo llegar', '');
  const estudio = b('capas', `Estudio${n ? ` (${n})` : ''}`, `Estudio: comparar puntos y proponer solución${n ? ` (${n} ${n === 1 ? 'punto' : 'puntos'})` : ''}`, `estudioReclamo(${id})`);
  const informe = bt ? b('archivo', 'Informe', 'Informe no procedente', archivos && `estudioReclamo(${id}, 'informe')`) : b('archivo', 'Informe', 'Descargar el informe', archivos && `exportarInformeExpediente(${id})`);
  const cuatro = r.ft ? (bt ? [caso, estudio, b('archivo', 'Memo', 'Memo CPT I (en el estudio)', `estudioReclamo(${id}, 'memo')`), llegar] : [caso, analisis, informe, llegar])
    : bt ? [analisis, estudio, informe, llegar] : [analisis, informe, llegar, b('instalaciones', 'Instalación', 'Ver la instalación', ultima && `goToInstall(${jsArg(ultima.id)})`)];
  return `<div class="eqf-acc fila">${cuatro.join('')}</div>`;
}

// La fecha de la visita sale del formulario de inspección si es posterior al retiro (antes pudo ser el levantamiento); si no, hoy
function marcarInspeccion({ e, id, hoy }, m) {
  const f = e.inspeccion?.fecha || ''; const retiro = m.inst?.fechaRetiroReal || '';
  return `marcarHitoFT('reclamo', ${id}, 'inspeccion'${retiro && f >= retiro && f <= hoy ? `, ${jsArg(f)}` : ''})`;
}

const fuera = (c, m, punto, texto, nombre, clase = 'link') => { const f = `abrirMedicionFuera(${c.id}, ${m}, ${jsArg(punto)})`; return clase === 'link' ? link(texto, f, nombre) : boton(texto, f, true, nombre); };

// Es el mismo caso que otro: no pide nada, lleva al otro
function mismoCaso({ e, r }) {
  const y = casoPorCodigo(r.mismo, state); const ir = y && (y.clave === 'reclamo' ? `irAReclamo(${jsArg(y.id)})` : `abrirFT(${jsArg(y.clave)}, ${jsArg(y.id)})`);
  return `<div class="cft-sigue"><small>Sin seguimiento aparte</small><h2>Es el mismo caso que ${esc(r.mismo)}</h2><p>Los 90 días y la solución se llevan ahí${e.mismoCaso.por ? `. Lo marcó ${esc(e.mismoCaso.por)} el ${dm(e.mismoCaso.fecha)}` : ''}.</p><div class="exped-bot ${ir ? 'dos' : ''}">${boton('Llevarlo aparte', `guardarMismoCaso(${jsArg(e.id)}, '')`, true)}${ir ? boton(`Abrir ${esc(r.mismo)}`, ir) : ''}</div></div>`;
}

// "Sigue ahora": lo que toca, con todo lo necesario para hacerlo
function siguiente(c) {
  const { e, id, sigue: s, bt, archivos } = c; if (!s) return '';
  const m = s.m; const i = m?.inst; const analizar = (inst, texto, op = '', sec = false) => boton(texto, `abrirAnalisisReclamo(${jsArg(inst.id)}${op})`, sec);
  let b = []; let pie = '';
  if (!i && ['ubicado', 'instalado', 'despachado'].includes(s.k) && !m.externa) {
    const registrar = sec => boton('Registrar instalación', `registrarInstalacionReclamo(${id}, ${jsArg(m.codigo)})`, sec);
    b = bt ? [registrar(true), boton('Despachar', 'abrirDespachoReclamos()', false, 'Despachar a Campos y Servicios')] : [...(ubicado(e) ? [] : [boton('Buscar por NC', `completarCoordenadasReclamo(${id})`, true, 'Buscar ubicación por NC')]), registrar(false)];
    pie = fuera(c, m.n, 'usuario', 'Ya se midió, fuera de la app', 'Agregar medición hecha fuera de la app');
  } else if (s.k === 'ubicado') b = [boton('Escribirlas', "setExpedienteVista('datos')", true, 'Escribir las coordenadas'), boton('Buscar por NC', `completarCoordenadasReclamo(${id})`, false, 'Buscar ubicación por NC')];
  else if (s.k === 'instalado') b = [boton('Ver la instalación', `goToInstall(${jsArg(i.id)})`)];
  else if (s.k === 'retirado') b = [analizar(i, i.analisisParcial ? 'Ver análisis parcial' : 'Analizar TXT (parcial)', ', { parcial: true }', true), boton('Registrar retiro', `openRetiroModal(${jsArg(i.id)})`)];
  else if (s.k === 'analizado') {
    const cs = instaladaPorContratista(i); const ds = m.puntos.find(p => p.nombre === PUNTO_DS && instaladaPorContratista(p.inst))?.inst;
    b = cs ? [...(ds ? [analizar(ds, 'Analizar TXT del DS', ', { parcial: false }', true)] : []), analizar(i, 'Analizar TXT del usuario', ', { parcial: false }')] : [analizar(i, 'Analizar TXT')];
  } else if (s.k === 'trabajo') b = [boton('Marcar hecho', `marcarTrabajoDT(${id}, ${jsArg(s.trabajo.id)})`)];
  else if (s.k === 'decidir') b = [boton('No hace falta', `sinTrabajosDT(${id}, ${s.n})`, true, 'No hace falta mandar trabajos'), boton('Mandar trabajos', `abrirTrabajoDT(${id})`)];
  else if (s.k === 'remedir') {
    const q = proxima(c); if (!q) return '';
    b = [boton('Registrar remedición', `registrarInstalacionReclamo(${id}, ${jsArg(q.codigo)})`, true, `Registrar remedición ${q.codigo}`), boton('Despachar', `despacharRemedicionReclamo(${id})`, false, `Despachar remedición ${q.codigo}`)];
    pie = fuera(c, q.n, 'usuario', 'Ya se midió, fuera de la app', 'Remedición hecha fuera de la app');
  } else if (s.k === 'inspeccion') b = [boton('Abrir el formulario', "setExpedienteVista('inspeccion')", true, 'Abrir el formulario de inspección'), boton('Marcar hecha', marcarInspeccion(c, m), false, 'Marcar la inspección como hecha')];
  else if (s.k === 'estudio') b = [boton('Abrir el estudio', `estudioReclamo(${id})`)];
  else if (s.k === 'memo') b = [boton('Abrir el memo', `estudioReclamo(${id}, 'memo')`)];
  else if (s.k === 'cierre') {
    const hecho = c.r.ft ? `marcarHitoFT('reclamo', ${id}, ${jsArg(s.hito)})` : `marcarCorreoCierre(${id})`;
    b = s.hito === 'correoDT' ? [boton('Marcar enviado', hecho, true, 'Marcar el correo de cierre como enviado'), boton('Preparar correo', `abrirCorreoPaso('reclamo', ${id}, 'correoDT')`, false, 'Preparar el correo de cierre')] : [boton('Marcar cargada', hecho, false, 'Marcar la remedición como cargada al sistema')];
  }
  else if (s.antes) b = [boton('Salió FT', `salioFTAntes(${id})`, true, 'La medición salió fuera de tolerancia'), boton('Marcar entregado', `informeAntes(${id})`, false, 'Marcar el informe como entregado')];
  else if (s.k === 'informe') b = [...(!archivos ? [] : bt ? [boton('Abrir el memo', `estudioReclamo(${id}, 'memo')`, true)] : [boton('Informe Word', `exportarInformeExpediente(${id})`, true)]), boton('Marcar entregado', `marcarInformeEntregado(${jsArg(i.id)})`, false, 'Marcar el informe como entregado')];
  else if (s.ft) b = [boton('Seguir el caso FT', `abrirFT('reclamo', ${id})`)];
  return `<div class="cft-sigue"><small>${s.decidir ? 'Para decidir' : 'Sigue ahora'}</small><h2>${esc(s.titulo)}</h2>${s.detalle ? `<p class="${s.urge ? 'exped-urge' : ''}">${esc(s.detalle)}</p>` : ''}<div class="exped-bot ${b.length > 1 ? 'dos' : ''}">${b.join('')}</div>${pie}${tambien(c, s.tambien)}</div>`;
}
// Con la remedición puesta, el informe o la inspección de la medición inicial que todavía falta
function tambien(c, t) {
  if (!t) return '';
  const ir = t.k === 'inspeccion' ? link('Marcar hecha', marcarInspeccion(c, t.m), 'Marcar la inspección de la medición inicial como hecha') : link('Marcar entregado', `marcarInformeEntregado(${jsArg(t.m.inst.id)})`, `Marcar entregado el informe de ${t.m.codigo}`);
  return `<div class="exped-tambien"><span class="${t.urge ? 'exped-urge' : ''}">${esc(t.texto)}</span>${ir}</div>`;
}

// ── Trabajos de un reclamo DT ── los mínimos de antes y después y cada trabajo (son los mismos del estudio)
function trabajos(c) {
  const { r, id, hoy } = c; const t = r.trabajos; if (!t) return '';
  const antes = minimosMedicion(r.mediciones.find(m => m.n === t.n), state.minimosReclamo); const x = minimosMedicion(t.rem, state.minimosReclamo);
  const v = (l, m, q) => `<div><small>${l}</small><b class="${m ? (minimoBajo(m) ? 'mal' : 'bien') : 'q'}">${m ? voltios(m.min) : q}</b></div>`;
  const minimos = antes || x ? `<div class="tdt-min">${v('Mínima antes', antes, 'Sin dato')}<div><small>Límite</small><b>${voltios((antes || x).limite)}</b></div>${v('Mínima después', x, t.rem ? 'Sin analizar' : 'Sin remedir')}</div>` : '';
  const fila = y => {
    const tarde = !y.fecha && y.para && y.para < hoy;
    const estado = y.fecha ? pil('dis', 'Hecho') : tarde ? pil('roj', 'Atrasado') : pil('man', 'Pendiente');
    return `<div class="exp-punto"><button type="button" class="exp-punto-main" onclick="abrirTrabajoDT(${id}, ${jsArg(y.id)})"><span><b>${esc(y.texto)}</b><small>${[esc(y.wo), esc(y.quien), y.fecha ? `hecho el ${dm(y.fecha)}` : y.para ? `para el ${dm(y.para)}` : ''].filter(Boolean).join(', ')}</small></span>${estado}${ic('chevron-right')}</button></div>`;
  };
  return `<section class="eqf-caja exp-puntos tdt"><div class="eqf-t"><span>Trabajos<small>${t.hechos} de ${t.lista.length} ${t.lista.length === 1 ? 'hecho' : 'hechos'}</small></span>${link('Agregar', `abrirTrabajoDT(${id})`, 'Agregar trabajo')}</div>${minimos}${t.lista.map(fila).join('')}</section>`;
}

const avisos = ({ r }) => (r.avisos.length ? `<div class="cft-av amarillo exped-aviso">${ic('alerta')}<span>${esc(r.avisos.join(', '))} fuera de límite. Le toca corregirlo al usuario; no es un FT.</span></div>` : '');

// Flicker y armónicos, como etiquetas
function otros(res) {
  if (!res) return ''; const a = res.armonicos; const t = [];
  if (res.flicker) t.push(pil(cumple(res.flicker) ? 'dis' : 'man e-ojo', `Flicker ${cumple(res.flicker) ? 'cumple' : 'no cumple'}`));
  if (a) ['tension', 'corriente'].forEach(k => t.push(pil(cumple(a[k]) ? 'dis' : 'man e-ojo', `Armónicos de ${k === 'tension' ? 'tensión' : 'corriente'}${cumple(a[k]) ? ' cumplen' : ' no cumplen'}`)));
  return t.length ? `<div class="exped-pil">${t.join('')}</div>` : '';
}
// Análisis parcial (con una descarga mientras el equipo sigue en campo): solo informativo
function parcial(i) {
  const p = i?.analisisParcial; const res = p?.resultado; if (!res) return '';
  return `<small>Parcial${p.hasta ? ` hasta ${esc(p.hasta)}` : ''}${res.tension ? `: FebNoPer ${pct(res.tension.febNoPer)} (preliminar)` : ''}${res.flicker ? `, flicker ${cumple(res.flicker) ? 'cumple' : 'no cumple'}` : ''}</small>`;
}

// ── Pasos de una medición ──
function medicion(c, n) {
  const { m, titulo, pasos } = c.mediciones[n]; const total = pasos.length;
  const cs = instaladaPorContratista(m.inst) ? pil('cam e-sin', 'Campos y Servicios') : '';
  return `<section class="eqf-caja cft-vida exp-medicion" data-n="${m.n}"><div class="eqf-t"><span>${titulo}${c.mediciones.length > 1 ? `<small>${esc(m.codigo)}</small>` : ''}</span><span class="exped-pil">${cs}${pil(PIL_ETAPA[m.etapa], ETAPAS_MEDICION[m.etapa])}</span></div>
    ${pasos.map((p, i) => paso(c, m, p, i === total - 1)).join('')}</section>`;
}

function paso(c, m, p, ultimo) {
  const { e, id, sigue } = c; const i = m.inst; let lado = ''; let mas = '';
  if (p.k === 'recibido' && !p.fecha) lado = link('Poner fecha', "setExpedienteVista('datos')", 'Poner la fecha en que se recibió');
  if (p.k === 'ubicado') lado = p.hecho ? `<a class="eqf-link" href="${mapa(e)}" target="_blank" rel="noopener" aria-label="Ver la ubicación en Google Maps">Ver</a>` : sigue?.k === 'ubicado' ? '' : link('Buscar', `completarCoordenadasReclamo(${id})`, 'Buscar la ubicación por NC');
  if (p.k === 'instalado' && i) lado = link('Ver', `goToInstall(${jsArg(i.id)})`, 'Ver instalación');
  // Los botones de lo que sigue ya están arriba; en las demás mediciones se hacen desde su paso
  const aqui = sigue?.m === m ? sigue.k : ''; const cs = instaladaPorContratista(i);
  if (p.k === 'retirado' && m.etapa === 'en_campo' && !cs && aqui !== 'retirado') lado = link('Retirar', `openRetiroModal(${jsArg(i.id)})`, 'Registrar retiro');
  if (p.k === 'analizado' && !i && m.externa) lado = fuera(c, m.n, 'usuario', 'Subir TXT', 'Subir el TXT de la medición');
  if (p.k === 'analizado' && m.difiere === 'fuera' && !m.ft && e.medidoAntes) mas = link('Salió FT', `salioFTAntes(${id})`, 'La medición salió fuera de tolerancia');
  if (p.k === 'analizado' && i) {
    const abrir = (t, op, nombre) => link(t, `abrirAnalisisReclamo(${jsArg(i.id)}${op})`, nombre); const res = m.sinAnalizar ? null : m.resultado;
    if (res) lado = abrir('Análisis', '', 'Ver análisis');
    else if (aqui !== 'analizado' && (i.retirado || cs)) lado = abrir('Analizar', cs ? ', { parcial: false }' : '', cs ? 'Analizar TXT del usuario' : 'Analizar TXT');
    const mn = p.minimos;
    mas += (mn ? `<div class="exped-pil">${pil(minimoBajo(mn) ? 'man e-ojo' : 'dis', `Mínima ${voltios(mn.min)}, límite ${voltios(mn.limite)}`)}</div>` : '') + otros(res) + (i.retirado && res ? '' : parcial(i));
    if (i.analisisParcial ? i.retirado || aqui !== 'retirado' : m.etapa === 'en_campo' && !cs && aqui !== 'retirado') mas += abrir(i.analisisParcial ? 'Ver análisis parcial' : 'Analizar TXT (parcial)', ', { parcial: true }');
  }
  // El equipo (o el MCI) lo lleva como FT aunque el análisis de la app no lo diga
  if (p.k === 'analizado' && m === c.r.mediciones[0] && i?.retirado && !c.r.mismo) mas += e.ftExterno?.aMano ? link('No es FT', `yaNoEsFT(${id})`) : !c.r.ft && !m.externa ? link('Llevarlo como FT', `llevarComoFT(${id})`) : '';
  // Mandar trabajos aunque los mínimos no se hayan podido leer
  if (p.k === 'analizado' && m.resultado?.tension && !c.r.ft && !c.r.mismo && !c.r.trabajos && m === c.r.actual && sigue?.k !== 'decidir') mas += link('Mandar a hacer trabajos', `abrirTrabajoDT(${id})`);
  if (p.k === 'estudio' && sigue?.k !== 'estudio') lado = link('Abrir', `estudioReclamo(${id})`, 'Abrir el estudio');
  // En un reclamo FT es el paso "sistema" del caso; en los demás, el de Control de casos
  if (p.k === 'subida' && i?.retirado) {
    const marcar = c.r.ft ? `marcarPasoFT('reclamo', ${id}, 'sistema')` : `marcarHitoFT('reclamo', ${id}, 'subida')`; const quitar = e.ft?.sistema ? `quitarPasoFT('reclamo', ${id}, 'sistema')` : `quitarHitoFT('reclamo', ${id}, 'subida')`;
    lado = p.hecho ? link('Quitar', quitar, 'Quitar la subida al sistema') : link('Marcar', marcar, 'Marcar la medición como subida al sistema');
  }
  if (p.k === 'inspeccion') lado = p.hecho ? link('Quitar', `quitarHitoFT('reclamo', ${id}, 'inspeccion')`, 'Quitar la inspección como hecha') : sigue?.k !== 'inspeccion' && m.resultado ? link('Marcar', marcarInspeccion(c, m), 'Marcar la inspección como hecha') : '';
  if (p.k === 'memo' && p.hecho) lado = link('Ver', `estudioReclamo(${id}, 'memo')`, 'Ver el memo CPT I');
  if (p.k === 'cierre' && p.fecha) lado = link('Quitar', c.r.ft ? `quitarHitoFT('reclamo', ${id}, 'correoDT')` : `quitarCorreoCierre(${id})`, 'Quitar el correo de cierre como enviado');
  if (p.k === 'informe' && i?.retirado) lado = p.hecho ? link('Quitar', `desmarcarInformeEntregado(${jsArg(i.id)})`, 'Quitar marca de informe') : sigue?.k === 'informe' && sigue.m === m ? '' : link('Marcar', `marcarInformeEntregado(${jsArg(i.id)})`, 'Marcar informe entregado');
  if (p.estado !== 'act' && ((p.k === 'aviso' && !p.hecho) || p.k === 'solucion')) lado = link('Caso FT', `abrirFT('reclamo', ${id})`, 'Ver el caso FT');
  if (p.supuesto) lado = ''; // ya se hizo: marcarlo pondría la fecha de hoy, que no es la suya
  const icono = { mal: 'alerta', ok: 'check', act: 'reloj' }[p.estado];
  return `<div class="cft-p ${p.estado} ${ultimo ? 'fin' : ''}" data-paso="${p.k}"><span class="cft-f">${dm(p.fecha)}</span><span class="cft-c">${icono ? ic(icono) : ''}</span><div class="cft-tx"><b class="cft-pt">${esc(p.titulo)}</b>${p.detalle ? `<small class="${p.vencido ? 'exped-urge' : ''}">${esc(p.detalle)}</small>` : ''}</div>${lado}${mas ? `<div class="exped-mas">${mas}</div>` : ''}</div>`;
}

// ── Otros puntos de la medición (medidor, trafo, tablero…): cada uno con su análisis; al tocarlo salen sus botones ──
function puntos(c, m) {
  if (m.externa && !m.inst) return '';
  const varias = c.r.mediciones.length > 1 ? (m.n === 1 ? ' de la medición inicial' : ` de la remedición ${m.n - 1}`) : '';
  const sinDS = c.bt && !m.puntos.some(x => x.inst?.reclamo?.punto === PUNTO_DS);
  return `<section class="eqf-caja exp-puntos"><div class="eqf-t"><span>Otros puntos${varias}</span>${link('Agregar', `abrirPuntoReclamo(${c.id}, ${m.n})`, 'Agregar punto')}</div>
    ${m.puntos.map(p => punto(c, m, p)).join('') || (varias ? '' : '<p class="cft-nota">Medidor, trafo o tablero medidos al mismo tiempo.</p>')}
    ${fuera(c, m.n, sinDS ? 'ds' : 'otro', 'Punto medido fuera de la app')}</section>`;
}
function punto(c, m, p) {
  const i = p.inst; const abierto = state.expedientePunto === i.id; const cs = instaladaPorContratista(i); const t = p.resultado?.tension;
  const ft = t?.estado === 'FUERA DE TOLERANCIA';
  const estado = t && typeof t.febNoPer === 'number' ? pil(ft ? 'roj' : 'dis', pct(t.febNoPer)) : p.resultado ? pil('dis', 'Analizado') : i.retirado ? pil('man', 'Sin analizar') : pil(PIL_ETAPA[p.etapa], ETAPAS_MEDICION[p.etapa]);
  const an = cs ? [`Analizar TXT${p.nombre === PUNTO_DS ? ' del DS' : ''}`, ', { parcial: false }'] : i.retirado ? [p.resultado ? 'Ver análisis' : 'Analizar TXT', ''] : [i.analisisParcial ? 'Ver análisis parcial' : 'Analizar TXT (parcial)', ', { parcial: true }'];
  return `<div class="exp-punto ${abierto ? 'on' : ''}"><button type="button" class="exp-punto-main" aria-expanded="${abierto}" onclick="verPuntoReclamo(${jsArg(i.id)})"><span><b>${esc(p.nombre)}</b><small>${[esc(i.serie), i.fechaInstalacion ? `del ${dm(i.fechaInstalacion)} al ${dm(i.retirado ? i.fechaRetiroReal || i.fechaRetiro : i.fechaRetiro) || 'retiro'}` : '', cs ? 'Campos y Servicios' : ''].filter(Boolean).join(', ')}</small></span>${estado}${ic(abierto ? 'chevron-down' : 'chevron-right')}</button>
    ${p.sinNombre ? `<div class="cft-av amarillo aviso">${ic('alerta')}<span>Se registró con el mismo código mientras el analizador principal estaba en campo: es otro punto de esta medición. ${link('Ponerle nombre', `abrirPuntoReclamo(${c.id}, ${m.n}, ${jsArg(i.id)})`)}</span></div>` : ''}
    ${abierto ? `<div class="exp-punto-det">${p.resultado?.tension ? `<small>${esc(textoTension(t, ft))}</small>` : ''}${otros(p.resultado)}${i.retirado && p.resultado ? '' : parcial(i)}<div class="exped-bot dos">${boton('Ver la instalación', `goToInstall(${jsArg(i.id)})`, true, 'Ver instalación')}${boton(an[0], `abrirAnalisisReclamo(${jsArg(i.id)}${an[1]})`, !!p.resultado || (!i.retirado && !cs))}</div>${p.sinNombre ? '' : link('Quitar del reclamo', `desvincularPuntoReclamo(${jsArg(i.id)})`)}</div>` : ''}</div>`;
}

// Hasta 6 mediciones: el mismo código con el número siguiente. Se despacha a Campos y Servicios (también si salió DT: a
// veces por los mínimos se mandan trabajos) o la registra CPT
function proxima(c) {
  const u = c.r.mediciones[c.r.mediciones.length - 1]; if (!u || u.n >= 6 || !(u.inst?.retirado || u.externa)) return null;
  return { n: u.n + 1, codigo: `RE${u.n + 1}${u.codigo.slice(3)}` };
}
function remedir(c) {
  const q = proxima(c); if (!q || c.r.mismo || c.sigue?.k === 'remedir') return '';
  // Con una remedición ya instalada y sin analizar, su TXT va en esa, no en la siguiente. El botón dice en cuál queda
  const u = c.r.mediciones[c.r.mediciones.length - 1]; const falta = u.n > 1 && u.inst && !u.resultado;
  const txt = falta ? boton(`Subir TXT de la RE${u.n}`, `abrirAnalisisReclamo(${jsArg(u.inst.id)}, { parcial: false })`, true, `Subir el TXT de la remedición ${u.codigo}`)
    : fuera(c, q.n, 'usuario', c.e.traido || c.e.ft?.antes ? `Subir TXT de la RE${q.n}` : 'Medida fuera de la app', 'Remedición hecha fuera de la app', 'boton');
  return `${boton('Despachar remedición', `despacharRemedicionReclamo(${c.id})`, true, `Despachar remedición ${q.codigo}`)}<div class="cft-par">${boton('Registrar remedición', `registrarInstalacionReclamo(${c.id}, ${jsArg(q.codigo)})`, true, `Registrar remedición ${q.codigo}`)}${txt}</div>`;
}

// ── A la derecha, en la compu ──
const usuario = ({ e }) => caja('Usuario', link('Editar', "setExpedienteVista('datos')", 'Editar los datos'), `<div class="eqf-datos">${dato('NC', e.nc)}${dato('Medidor', e.medidor)}${dato('CT / DS', [...new Set([e.ct, e.corte].filter(Boolean))].join(' / '))}${dato('Alimentador', e.alimentador)}${dato('Dirección', e.direccion, true)}</div>`);
function inspeccion({ e }) {
  const abrir = link('Abrir', "setExpedienteVista('inspeccion')", 'Abrir la inspección');
  if (inspeccionVacia(e.inspeccion)) return caja('Inspección', abrir, '<p class="cft-nota">Sin llenar</p>');
  const s = seccionesInspeccion(normalizarInspeccion(e.inspeccion), e); const sub = s.find(x => x.k === 'subestacion');
  return caja('Inspección', abrir, `<div class="eqf-datos">${dato('Visita', e.inspeccion.fecha ? fmtDate(e.inspeccion.fecha) : '')}${dato('Subestación', sub.detalle)}</div>`);
}

// ── Datos ──
function vistaDatos(e) {
  const id = jsArg(e.id); const guardar = k => `onchange="guardarDatoExpediente(${id}, '${k}', this.value)"`;
  const campo = (k, t, mas = '') => `<label class="cft-campo"><span>${t}</span><input id="exp-${k}" value="${esc(e[k] ?? '')}" ${mas} ${guardar(k)}></label>`;
  const antes = Object.entries(e.codigosAntes || {}).filter(([c]) => c !== e.codigo);
  return `${caja('Datos del reclamo', '<span>Se guarda solo</span>', `<div class="cft-form"><div class="exped-cod"><div><small>Código</small><b>${esc(e.codigo)}</b></div>${link('Corregir', `abrirCorregirCodigo(${id})`, 'Corregir código')}</div>${campo('nombre', 'Nombre del usuario')}<div class="cft-par exped-campos">${campo('nc', 'NC (ID de usuario)')}${campo('medidor', 'Medidor')}${campo('wo', 'Orden de trabajo (WO)')}${campo('ct', 'CT')}${campo('corte', 'Centro MT/BT o corte')}${campo('alimentador', 'Alimentador')}${campo('recibido', 'Recibido', 'type="date"')}
      <label class="cft-campo"><span>Área</span><select id="exp-area" ${guardar('area')}>${['CPT MT', 'CPT BT'].map(a => `<option ${e.area === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label></div>
      <label class="cft-campo"><span>Es el mismo caso que</span><input id="exp-mismo" placeholder="Código del otro caso, si lo hay" autocomplete="off" value="${esc(e.mismoCaso?.codigo ?? '')}" onchange="guardarMismoCaso(${id}, this.value)"></label>
      ${campo('direccion', 'Dirección')}${campo('motivo', 'Motivo')}${campo('zona', 'Zona')}</div>`)}
    ${caja('Ubicación', ubicado(e) ? pil('dis', 'Ubicado') : pil('man e-ojo', 'Sin coordenadas'), `<div class="cft-form"><div class="cft-par">${campo('lat', 'Latitud', 'inputmode="decimal"')}${campo('lng', 'Longitud', 'inputmode="decimal"')}</div>
      <div class="exped-bot ${ubicado(e) ? 'dos' : ''}">${boton('Buscar por NC', `completarCoordenadasReclamo(${id})`, true, 'Buscar ubicación por NC')}${ubicado(e) ? `<a class="inst-prim sec" href="${mapa(e)}" target="_blank" rel="noopener">Cómo llegar</a>` : ''}</div></div>`)}
    ${e.creado ? `<p class="cft-nota exped-creado">Creado el ${fmtDate(e.creado.fecha)}${e.creado.por ? ` por ${esc(e.creado.por)}` : ''}</p>` : ''}${antes.length ? `<p class="cft-nota exped-creado">${antes.map(([c, f]) => `Antes tenía el código ${esc(c)}; corregido el ${fmtDate(f.fecha)}${f.por ? ` por ${esc(f.por)}` : ''}`).join('<br>')}</p>` : ''}
    <button type="button" class="eqf-eliminar" onclick="eliminarExpediente(${id})">Eliminar expediente</button>`;
}
