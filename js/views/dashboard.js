// Pestaña Inicio: lo que hay que hacer (calculado de los datos), resumen del trabajo y de los equipos
import { isAdmin } from '../config.js';
import { calcularPendientes } from '../domain/pendientes.js';
import { agruparCampanas, areaDeInstalacion, DIAS_AVISO, diasEntre, hoyLocal, registrosDeTipo, urgencia } from '../domain/trabajo.js';
import { informesPorEntregar, listaExpedientes, todosFT } from '../domain/expedientes.js';
import { DIAS_SOLUCION_FT, faltaAviso } from '../domain/ft.js';
import { tareaControl } from '../domain/control.js';
import { filasTrabajo } from '../domain/equipo-trabajo.js';
import { conPronostico } from '../domain/pronostico.js';
import { resumenCaso } from '../domain/linea-caso.js';
import { cuando } from '../domain/recorrido.js';
import { state } from '../state.js';
import { calcSt, cuantos, eqEnCampo, eqSt, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaVista, textoPlazo } from './trabajo.js';
import { areaHero } from './componentes.js';
import { listaPorFirmar } from './por-firmar.js';
import { lineaDistribucion } from './linea.js';

const dias = n => cuantos(n, 'día', 'días');
const esc = s => escapeHtml(s ?? '');
const ICONO_PENDIENTE = { ft: 'ft', retiro: 'ruta', descarga: 'descargar', informe: 'reclamos', reclamo: 'reclamos', subida: 'subir', requerimiento: 'requerimientos', campana: 'campanas', fecha: 'calendario-dias', margen: 'alerta', firma: 'archivo-editar' };

export function renderDashboard() {
  const hoy = hoyLocal();
  const area = areaVista();
  const nombre = state.sesionUsuario?.nombre?.split(' ')[0] || '';
  const fechaLarga = new Date().toLocaleDateString('es-SV', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase());

  // Estado del trabajo (no repite los pendientes)
  const delArea = r => !area || areaDeInstalacion(r) === area;
  const enCampo = state.records.filter(r => delArea(r) && !r.retirado && (r.fechaInstalacion || '') <= hoy).length;
  const retirosSemana = state.records.filter(r => delArea(r) && !r.retirado && r.fechaRetiro && r.fechaRetiro >= hoy && diasEntre(hoy, r.fechaRetiro) <= 7).length;
  const campAbiertas = agruparCampanas(state.records, hoy, state.campanas).filter(c => (!area || c.area === area) && !state.campanas?.[c.clave]?.entrega).length;
  const ftAbiertos = todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => !x.cerrado && (!area || x.area === area)).length;

  const items = pendientesInicio(hoy, area);

  let html = '<div class="content inicio">';
  const expedientes = listaExpedientes(state.reclamos, state.records, hoy).filter(e => (!area || e.area === area) && e.resumen.estado !== 'cerrado');
  const midiendo = expedientes.filter(e => e.resumen.actual?.etapa === 'en_campo').length;
  const informe = expedientes.filter(e => e.resumen.informePendiente.length).length;
  const reqs = registrosDeTipo(state.records, 'requerimiento').filter(r => delArea(r) && !r.entregaRealizada).length;
  html += bienvenida(fechaLarga, nombre, [
    { icono: 'campanas', v: campAbiertas, t: 'Campañas', l: 'campañas sin entregar', onclick: "switchTab('campanas')" },
    { icono: 'reclamos', v: expedientes.length, t: 'Reclamos', l: ['reclamos abiertos', midiendo ? `${midiendo} en campo` : '', informe ? `${informe} con informe pendiente` : ''].filter(Boolean).join(', '), onclick: "switchTab('reclamos')" },
    { icono: 'ft', v: ftAbiertos, t: 'Casos FT', l: 'casos FT abiertos', onclick: "switchTab('ft')" },
    { icono: 'requerimientos', v: reqs, t: 'Requeri&shy;mientos', l: 'requerimientos por entregar', onclick: "switchTab('requerimientos')" },
    { icono: 'antena', v: enCampo, t: 'Midiendo', l: 'mediciones en campo', onclick: 'verInstalacionesInicio()' },
    { icono: 'ruta', v: retirosSemana, t: 'Retiros', l: 'retiros esta semana', onclick: 'verInstalacionesInicio()' },
    { icono: 'equipos', t: 'Equipos', l: 'Equipos', onclick: "switchTab('inventario')" },
    { icono: 'plus', t: 'Instalar', l: 'Nueva instalación', onclick: 'newInstallFromDash()' },
  ]);
  html += '<div class="inicio-layout">';
  html += `<div class="ini-prioridades">${renderPrioridades(hoy, items)}</div>`;
  html += `<div class="ini-equipos">${renderEquipos()}</div>`;
  html += `<div class="ini-acciones">${renderAcciones()}</div>`;
  html += `<div class="ini-actividad">${renderActividad()}</div>`;
  html += '</div>';
  if (state.showReporteModal) html += renderReporteModal();
  return html + '</div>';
}

// Todo lo que hay que hacer en una sola lista por urgencia: casos FT (su siguiente paso), informes de reclamos y
// los demás pendientes (retiros, descargas, campañas, requerimientos…)
export function pendientesInicio(hoy = hoyLocal(), area = areaVista()) {
  const pend = calcularPendientes({ registros: state.records, campanasGuardadas: state.campanas || {}, reclamos: state.reclamos || {}, hoy, area, desde: state.seguimientoDesde });
  const ft = todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => !x.cerrado && (!area || x.area === area));
  const informes = informesPorEntregar(state.reclamos, state.records, hoy).filter(x => (!area || x.area === area) && cuentaDesde(x.retiro));
  const todas = filasTrabajo(state.campanas, state.reclamos, state.records, hoy); const filas = conPronostico(todas, todas, hoy).filter(f => !f.cerrado && (!area || f.x.area === area));
  return itemsInicio(hoy, ft, informes, pend.filter(p => p.clase !== 'ft' && p.clase !== 'informe'), filas);
}
const cuentaDesde = fecha => !state.seguimientoDesde || (!!fecha && fecha >= state.seguimientoDesde);

// Lo mismo que dice Control de casos, con sus plazos (plazosControl), para que las dos pantallas no digan cosas distintas.
// Del caso FT: si se puede penalizar o qué plazo se pasó. La inspección del reclamo va aparte, con los informes; y lo que se
// retiró antes de "Contar desde" no se arrastra
const DESDE_RETIRO = ['subida', 'inspeccion'];
function atrasoFT(f) {
  if (!f) return { urgencia: '', tambien: [] };
  return tareaControl({ ...f, avisos: f.avisos.filter(a => !DESDE_RETIRO.includes(a.k) || (!(a.k === 'inspeccion' && f.x.tipo === 'reclamo') && cuentaDesde(f.x.retiro))) });
}

// Bienvenida ("Accesos", elegida por el equipo): el saludo sobre la línea de distribución, bajita, y los accesos a cada
// sección con su número (cuántos hay abiertos, sin entregar o midiendo)
const acceso = k => `<button class="ini-acceso" onclick="${k.onclick}" aria-label="${k.v === undefined ? k.l : `${k.v} ${k.l}`}" title="${k.v === undefined ? k.l : `${k.v} ${k.l}`}"><span><i class="ic ic-${k.icono}"></i>${k.v ? `<b>${k.v}</b>` : ''}</span>${k.t}</button>`;
function bienvenida(fecha, nombre, accesos) {
  return `<div class="ini-paisaje">${lineaDistribucion()}<h1>Hola, ${esc(nombre)}</h1><small>${esc(fecha)}</small></div>
  <div class="ini-accesos">${accesos.map(acceso).join('')}</div>`;
}

// Lo que hay que hacer: lo atrasado y lo de hoy en tarjetas ("Lo que urge"; en el celular se deslizan) y abajo, en lista,
// los próximos días y lo que está por hacer. Va uno por tipo de tarea; si son varios se abre para ver cada uno y hacerlo ahí mismo.
// Cada elemento: { grupo, fecha, clase, tipo, tarea, corto, cuerpo, plazo, onclick, hacer }
const ETIQUETA_BOTON = { retiro: 'Retirar', descarga: 'Descargar' };
// Lo que urge, por consecuencia: lo que se penaliza (grupo 'penal'), lo que a este ritmo no llega al día 90 ('riesgo'), lo que se le debe a DELSUR y al final lo interno
const URGE = ['penal', 'riesgo', 'vencido', 'hoy'];
const RANGO = { ft: 1, subida: 1, inspeccion: 1, informe: 1, campana: 1, requerimiento: 1 };
const GRUPOS_INICIO = [['proximo', 'Próximos días'], ['sin_fecha', 'Por hacer']];

function itemsInicio(hoy, ft, informes, pend, filas) {
  const items = []; const enControl = new Map(filas.map(f => [`${f.x.tipo}|${f.x.clave}|${f.x.id}`, f]));
  // Casos FT: un renglón por caso con lo mismo que dice su pantalla en "Sigue ahora" y la etapa en que va
  ft.forEach(x => {
    const { sigue: sig, etapas } = resumenCaso(x, hoy); const va = etapas.find(e => e.actual)?.titulo || '';
    const urgente = faltaAviso(x) || sig?.urgente || x.vencido;
    const u = x.limite && !x.plazo?.detenido ? urgencia(x.limite, hoy) : 'ok';
    const f = enControl.get(`${x.tipo}|${x.clave}|${x.id}`); const c = atrasoFT(f); const penal = x.vencido || c.urgencia === 'penal'; const pron = !penal && c.urgencia === 'riesgo' ? f.pron : null; const tarde = !penal && c.urgencia === 'tarde' ? c.aviso : null;
    const tambien = (tarde?.k === 'subida' || c.tambien.includes('subir la medición')) && sig?.falta !== 'Subir el caso al sistema' ? 'también falta subir la medición al sistema' : '';
    const grupo = penal ? 'penal' : pron ? 'riesgo' : tarde ? 'vencido' : urgente || u === 'hoy' ? 'hoy' : u === 'proximo' ? 'proximo' : 'sin_fecha';
    items.push({ grupo, fecha: tarde?.fecha || x.limite || hoy, clase: `ft-caso ${urgente ? 'urgente' : ''}`, tipo: 'ft', tarea: penal ? (x.vencido || c.k === 'pasados' ? 'pasados' : 'dia90') : pron ? 'nollega' : tarde?.k === 'subida' ? 'subida' : 'ft', vencido: x.vencido, ganar: pron?.tarde, corto: x.codigo, dia: x.limite ? x.dias : null,
      ...(tarde?.k === 'subida' ? { lugar: `${esc(x.caso.nombre || x.codigo)} <span class="tg rojo">Reclamo FT</span>`, ademas: tambien ? sig.falta : '' } : {}),
      onclick: pron ? `verPronostico(${jsArg(x.clave)}, ${jsArg(x.id)})` : `switchTab('ft'); abrirFT(${jsArg(x.clave)}, ${jsArg(x.id)})`,
      cuerpo: `<span class="ft-sig"><b>${esc(sig ? sig.falta : 'Revisar el caso')}</b><small>${esc(x.codigo)}${x.caso.nombre ? ' · ' + esc(x.caso.nombre) : ''}${sig?.ayuda ? ' · ' + esc(sig.ayuda) : ''}${tambien ? ' · ' + tambien : ''}</small></span>
        <span class="ft-pasos" title="Etapa: ${esc(va)}">${etapas.map(e => `<i class="${e.ok ? 'ok' : e.actual ? 'act' : ''}" title="${esc(e.titulo)}"></i>`).join('')}<span>${esc(va)}</span></span>`,
      plazo: pron ? `<span class="tg ambar">Cerraría ${dias(pron.tarde)} tarde</span>` : tarde ? `<span class="tg ambar" title="${esc(tarde.texto)}">${DESDE_RETIRO.includes(tarde.k) ? textoPlazo(tarde.fecha, hoy) : `sin respuesta hace ${diasEntre(tarde.fecha, hoy)} días`}</span>`
        : x.limite ? `<span class="tg ${penal ? 'rojo' : u === 'ok' ? 'azul' : 'ambar'}">${x.vencido ? 'Plazo vencido' : x.plazo?.detenido ? 'Remedición a tiempo' : `Día ${x.dias} de ${DIAS_SOLUCION_FT}`}</span>` : '' });
  });
  // Reclamos con la medición retirada: la inspección y luego el informe, cada uno con su plazo
  informes.forEach(x => {
    const grupo = x.vencido ? 'vencido' : x.quedan === 0 ? 'hoy' : x.quedan <= DIAS_AVISO ? 'proximo' : 'sin_fecha';
    items.push({ grupo, fecha: x.limite || hoy, clase: 'inf-caso', tipo: 'informe', tarea: x.k === 'inspeccion' ? 'inspeccion' : 'informe', corto: x.codigo, onclick: `switchTab('reclamos'); abrirExpediente(${jsArg(x.id)})`,
      cuerpo: `<b>${x.k === 'inspeccion' ? 'Hacer la inspección' : 'Entregar informe'} ${esc(x.codigo)}${x.ft ? ' <span class="tg rojo">Reclamo FT</span>' : ''}</b><small>${esc(x.nombre)}${x.nombre ? ' · ' : ''}retirado el ${fmtDate(x.retiro)}</small>`,
      plazo: `<span class="tg ${x.quedan <= 2 ? 'ambar' : 'azul'}" title="${esc(x.texto)}">${esc(String(x.texto).split(' · ')[0])}</span>` });
  });
  // Reclamos que no salieron FT: la medición sin subir al sistema (en los FT es uno de sus pasos: arriba)
  filas.filter(f => f.x.tipo === 'reclamoDT').forEach(({ x, avisos }) => {
    const s = avisos.find(a => a.k === 'subida'); const q = avisos.find(a => a.k === 'retirar');
    if (s && cuentaDesde(x.retiro)) items.push({ grupo: urgencia(s.fecha, hoy), fecha: s.fecha, clase: 'pendiente', tipo: 'subida', tarea: 'subida', corto: x.codigo, lugar: esc(x.caso.nombre || x.codigo), onclick: `abrirControlReclamo(${jsArg(x.id)})`,
      cuerpo: `<b>Subir la medición ${esc(x.codigo)} al sistema</b><small>${x.caso.nombre ? `${esc(x.caso.nombre)} · ` : ''}retirado el ${fmtDate(x.retiro)}</small>`,
      plazo: `<span class="tg ambar" title="${esc(s.texto)}">${textoPlazo(s.fecha, hoy)}</span>` });
    // El retiro de un reclamo toca el 8.º día aunque la fecha escrita sea otra o no tenga
    if (q && x.inst && cuentaDesde(q.fecha)) {
      const p = pend.find(o => o.clase === 'retiro' && o.id === x.inst.id);
      if (!p) pend.push({ clase: 'retiro', id: x.inst.id, urgencia: 'vencido', fecha: q.fecha, titulo: `Retirar ${x.inst.serie || 'equipo'}`, detalle: [`Caso ${x.codigo}`, x.inst.lugar].filter(Boolean).join(' · ') });
      else if (p.fecha > q.fecha) Object.assign(p, { urgencia: 'vencido', fecha: q.fecha });
    }
  });
  // Los demás pendientes
  pend.forEach(p => {
    items.push({ grupo: p.urgencia, fecha: p.fecha || '9999', clase: 'pendiente', tipo: p.clase, tarea: p.clase, corto: corto(p), onclick: accionPendiente(p),
      hacer: p.clase === 'retiro' ? `openRetiroModal(${jsArg(p.id)})` : p.clase === 'descarga' ? `openDescargaModal(${jsArg(p.id)})` : '',
      lugar: ['retiro', 'descarga'].includes(p.clase) ? esc(state.records.find(r => r.id === p.id)?.lugar || '') : '',
      cuerpo: `<b>${esc(p.titulo)}</b>${p.detalle ? `<small>${esc(p.detalle)}</small>` : ''}`,
      plazo: p.fecha && p.urgencia !== 'sin_fecha' ? `<span class="tg ${p.urgencia === 'proximo' ? 'azul' : p.urgencia === 'vencido' && p.clase === 'campana' ? 'rojo' : 'ambar'}" title="${fmtDate(p.fecha)}">${p.clase === 'fecha' ? `se instala ${cuando(p.fecha, hoy)}` : textoPlazo(p.fecha, hoy)}</span>` : '' });
  });
  // Los memos que esperan firma, en un solo renglón (administrador)
  const memos = isAdmin() ? listaPorFirmar(areaVista(), hoy).filter(x => x.clase === 'memo') : []; const f = memos[0]?.limite;
  if (memos.length) items.push({ grupo: f && urgencia(f, hoy) === 'vencido' ? 'vencido' : f && urgencia(f, hoy) === 'hoy' ? 'hoy' : 'sin_fecha', fecha: f || hoy, clase: 'pendiente', tipo: 'firma', tarea: 'firma', corto: '', onclick: "switchTab('firmar')", plazo: '',
    cuerpo: `<b>${memos.length === 1 ? 'Firmar 1 memo' : `Firmar ${memos.length} memos`}</b><small>${esc(memos.slice(0, 3).map(x => x.titulo).join(', '))}${memos.length > 3 ? ` y ${memos.length - 3} más` : ''}</small>` });
  const rango = i => (URGE.includes(i.grupo) ? RANGO[i.tarea] || 2 : 0);
  return items.sort((a, b) => rango(a) - rango(b) || String(a.fecha).localeCompare(String(b.fecha)));
}

// Varios del mismo tipo: cómo se dicen juntos
const JUNTOS = { retiro: n => `Retirar ${n} equipos`, descarga: n => `Descargar ${n} mediciones`, inspeccion: n => `Hacer ${n} inspecciones`, informe: n => `Entregar ${n} informes`, ft: n => `Seguir ${n} casos FT`, pasados: n => `${n} casos penalizados sin cerrar`, dia90: n => `Cerrar ${n} casos FT`, nollega: n => `${n} casos no van a llegar al día ${DIAS_SOLUCION_FT}`, subida: n => `Subir ${n} mediciones al sistema`,
  campana: n => `Cargar ${n} campañas`, fecha: n => `Preparar ${n} Fechas`, margen: n => `${n} campañas sin CR suficientes`, requerimiento: n => `Entregar ${n} requerimientos`, reclamo: n => `Ubicar e instalar ${n} reclamos` };
const corto = p => String(p.titulo || '').replace(/^(Retirar|Descargar medición de|Entregar requerimiento|Ubicar e instalar el reclamo|Preparar la|Ya no alcanzan las CR de) /, '').replace(/^Cargar la campaña (.*) en el sistema.*$/, '$1');
const femenino = new Set(['descarga', 'inspeccion', 'campana', 'fecha', 'subida']);
function resumenGrupo(clave, tarea, lista, hoy) {
  const vaPor = lista.map(i => i.dia).filter(d => typeof d === 'number');
  if (tarea === 'pasados') return `Ya pasaron del día ${DIAS_SOLUCION_FT}`;
  if (tarea === 'nollega') return `A este ritmo, el que más se pasa cierra ${dias(Math.max(...lista.map(i => i.ganar)))} tarde`;
  if ((tarea === 'dia90' || (tarea === 'ft' && clave !== 'vencido')) && vaPor.length) return `El más avanzado, día ${Math.max(...vaPor)} de ${DIAS_SOLUCION_FT}`;
  const f = lista[0].fecha;
  if (clave !== 'sin_fecha' && f && f !== '9999') { const a = femenino.has(tarea) ? 'a' : 'o'; return `${clave === 'vencido' ? `${a === 'a' ? 'La' : 'El'} más atrasad${a}` : `${a === 'a' ? 'La primera' : 'El primero'}`}, ${cuando(String(f).slice(0, 10), hoy)}`; }
  const l = lista.map(i => i.corto).filter(Boolean); return l.length > 3 ? `${l.slice(0, 2).join(', ')} y ${l.length - 2} más` : l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] || '';
}
const icono = ({ tipo }) => `<span class="ini-tipo ${tipo}"><i class="ic ic-${ICONO_PENDIENTE[tipo] || 'reloj'}"></i></span>`;
const iconoJunto = (tarea, l) => icono(tarea === 'subida' ? { tipo: tarea } : l[0]);
// Dentro de un grupo ya se sabe qué hay que hacer: el lugar va primero y luego el equipo y desde cuándo
const cuerpoSub = (i, hoy) => (i.lugar ? `<b>${i.lugar}</b><small>${esc(i.corto)}${i.grupo !== 'sin_fecha' && i.fecha !== '9999' ? `, ${cuando(i.fecha, hoy)}` : ''}${i.ademas ? `. Además: ${esc(i.ademas)}` : ''}</small>` : i.cuerpo);
const renglon = (i, solo, hoy) => `<div class="ini-item ${i.clase}" role="button" tabindex="0" onclick="${i.onclick}">${solo ? icono(i) : ''}<span class="ini-tx">${solo ? i.cuerpo : cuerpoSub(i, hoy)}</span>${!solo && i.lugar ? '' : i.plazo}${i.hacer
  ? `<button type="button" class="ini-btn" onclick="event.stopPropagation(); ${i.hacer}">${ETIQUETA_BOTON[i.tipo]}</button>` : `<i class="ic ic-chevron-right ini-ir"></i>`}</div>`;

const etiquetaGrupo = (g, tarea) => `<span class="tg ${g === 'penal' || (g === 'vencido' && tarea === 'campana') ? 'rojo' : 'ambar'}">${{ penal: tarea === 'pasados' ? 'Penalizados' : 'Por penalizarse', riesgo: 'En riesgo', vencido: 'Atrasado', hoy: 'Para hoy' }[g]}</span>`;
// Tarjeta de lo urgente: el plazo arriba, qué hay que hacer y su botón
const tarjeta = i => `<div class="ini-item ini-tarjeta ${i.clase}" role="button" tabindex="0" onclick="${i.onclick}"><div class="ini-plazo">${i.plazo.replace(/>([a-z])/, (_, c) => `>${c.toUpperCase()}`) || `${etiquetaGrupo(i.grupo)}`}</div><span class="ini-tx">${i.cuerpo}</span>
  <span class="ini-pie">${icono(i)}${i.hacer ? `<button type="button" class="ini-btn" onclick="event.stopPropagation(); ${i.hacer}">${ETIQUETA_BOTON[i.tipo]}</button>` : '<span class="ini-btn">Abrir</span>'}</span></div>`;
// Varios de la misma tarea: una sola fila que se abre ahí mismo o, si es de lo urgente, una tarjeta que abre su lista debajo
// de todas (dentro de la tarjeta las estiraría a todas a su altura)
const titulo = (tarea, l) => JUNTOS[tarea]?.(l.length) || `${l.length} pendientes`;
const abierta = k => !!state.inicioAbierto?.[k];
function junto(clave, tarea, l, hoy, enTarjeta) {
  const k = `${clave}-${tarea}`; const abierto = abierta(k);
  const texto = `<span class="ini-tx"><b>${titulo(tarea, l)}</b><small>${esc(resumenGrupo(clave, tarea, l, hoy))}</small></span>`;
  if (enTarjeta) return `<button type="button" class="ini-item ini-tarjeta ${abierto ? 'on' : ''}" data-tarea="${k}" aria-expanded="${abierto}" onclick="abrirGrupoInicio(${jsArg(k)}, true)"><span class="ini-plazo">${etiquetaGrupo(clave, tarea)}</span>${texto}<span class="ini-pie">${iconoJunto(tarea, l)}<span class="ini-btn">${abierto ? 'Cerrar' : `Ver los ${l.length}`}</span></span></button>`;
  return `<div class="ini-junto ${abierto ? 'on' : ''}" data-tarea="${k}"><button type="button" class="ini-item" aria-expanded="${abierto}" onclick="abrirGrupoInicio(${jsArg(k)})">${iconoJunto(tarea, l)}${texto}<i class="ic ic-chevron-down ini-ir"></i></button>
    <div class="ini-sub" ${abierto ? '' : 'hidden'}>${l.map(i => renglon(i, false, hoy)).join('')}</div></div>`;
}
// La lista de la tarjeta abierta
function listaUrgente(clave, lista, hoy) {
  return [...new Set(lista.map(i => i.tarea))].map(tarea => { const l = lista.filter(i => i.tarea === tarea); const k = `${clave}-${tarea}`;
    return l.length > 1 && abierta(k) ? `<div class="bloque ini-lista" data-lista="${k}"><div class="bloque-head"><div class="grupo-titulo">${titulo(tarea, l)}</div><button type="button" class="b b-g" onclick="abrirGrupoInicio(${jsArg(k)}, true)">Cerrar</button></div>${l.map(i => renglon(i, false, hoy)).join('')}</div>` : ''; }).join('');
}
const porTarea = (clave, lista, hoy, enTarjeta) => [...new Set(lista.map(i => i.tarea))].map(tarea => {
  const l = lista.filter(i => i.tarea === tarea); return l.length > 1 ? junto(clave, tarea, l, hoy, enTarjeta) : enTarjeta ? tarjeta(l[0]) : renglon(l[0], true, hoy);
}).join('');

function renderPrioridades(hoy, items) {
  const de = clave => items.filter(i => i.grupo === clave); const penal = de('penal'); const riesgo = de('riesgo'); const vencidos = de('vencido'); const deHoy = de('hoy');
  const pasados = penal.filter(i => i.tarea === 'pasados').length; const por = penal.length - pasados;
  const cuenta = [pasados ? cuantos(pasados, 'penalizado', 'penalizados') : '', por ? `${por} por penalizarse` : '', riesgo.length ? `${riesgo.length} en riesgo` : '', vencidos.length ? `${vencidos.length} ${vencidos.length === 1 ? 'atrasado' : 'atrasados'}` : '', deHoy.length ? `${deHoy.length} para hoy` : ''].filter(Boolean).join(', ');
  let html = `<div class="grupo ini-urge"><div class="ini-cab"><div><h2 class="grupo-titulo">${cuenta ? 'Lo que urge' : 'Nada urgente'}</h2><small class="ini-cuenta">${cuenta || 'No hay nada atrasado ni para hoy'}</small></div>${areaHero()}</div>
    ${cuenta ? `<div class="ini-tarjetas">${URGE.map(g => porTarea(g, de(g), hoy, true)).join('')}</div>${URGE.map(g => listaUrgente(g, de(g), hoy)).join('')}` : ''}</div>`;
  if (!items.length) html += '<div class="bloque"><div class="todo-al-dia"><i class="ic ic-check"></i> Todo al día. No hay nada atrasado ni para los próximos 3 días.</div></div>';
  GRUPOS_INICIO.forEach(([clave, nombre]) => {
    const lista = de(clave); if (!lista.length) return;
    html += `<div class="bloque grupo ini-grupo ${clave}"><div class="bloque-head"><div class="grupo-titulo">${nombre}</div><span class="cuenta">${lista.length}</span></div>${porTarea(clave, lista, hoy, false)}</div>`;
  });
  html += renderDesde(hoy, state.seguimientoDesde);
  return html;
}

// Desde qué fecha se cuentan los pendientes (lo anterior no se arrastra)
function renderDesde(hoy, desde) {
  if (state.editandoDesde) {
    return `<div class="desde"><label>Contar pendientes desde <input type="date" id="desde-fecha" value="${desde || hoy}"></label>
      <button class="btn-accion" onclick="guardarSeguimientoDesde(document.getElementById('desde-fecha').value)">Guardar</button>
      ${desde ? '<button class="btn-link" onclick="guardarSeguimientoDesde(null)">Contar todo</button>' : ''}
      <button class="btn-link" onclick="toggleEditarDesde()">Cancelar</button></div>`;
  }
  if (desde) return `<div class="desde">Cuenta desde el ${fmtDate(desde)}; lo anterior no aparece. <button class="btn-link" onclick="toggleEditarDesde()">Cambiar</button></div>`;
  return `<div class="desde">¿Aparecen mediciones viejas? <button class="btn-link" onclick="guardarSeguimientoDesde(${jsArg(hoy)})">Contar solo desde hoy</button> <button class="btn-link" onclick="toggleEditarDesde()">Elegir fecha</button></div>`;
}

function accionPendiente(p) {
  if (p.clase === 'campana') return `abrirCampanaTrabajo('${p.clave}')`;
  if (p.clase === 'fecha') return `abrirCampanaTrabajo(${jsArg(p.clave)}); setCampanaVista('fechas'); setFechaTab(${jsArg(p.clave)}, ${jsArg(p.n)})`;
  if (p.clase === 'margen') return `abrirCampanaTrabajo(${jsArg(p.clave)}); setCampanaVista('resultados')`;
  if (p.clase === 'ft') return `switchTab('ft'); abrirFT('${p.clave}', '${p.id}')`;
  if (p.clase === 'informe' || p.clase === 'reclamo') return `switchTab('reclamos'); abrirExpediente('${p.id}')`;
  if (p.clase === 'requerimiento') return "switchTab('requerimientos')";
  return `goToInstall('${p.id}')`;
}

function renderEquipos() {
  const activos = state.records.filter(r => ['ACTIVO', 'PROXIMO', 'VENCIDO'].includes(calcSt(r)));
  const cond = e => e.condicion || 'bueno';
  const items = [
    [state.equipos.filter(e => eqSt(e) === 'disponible').length, 'Disponibles', 'verde'],
    [state.equipos.filter(e => eqEnCampo(e)).length, 'En campo', 'azul'],
    [state.equipos.filter(e => cond(e) === 'mantenimiento').length, 'En mantenimiento', 'morado'],
    [state.equipos.filter(e => cond(e) === 'fuera').length, 'Fuera de servicio', 'rojo'],
  ];
  let html = `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Equipos <span class="cuenta">${state.equipos.length}</span></div><button class="b b-l" onclick="switchTab('inventario')">Ver equipos</button></div>`;
  html += '<div class="equipos-grid">';
  items.forEach(([n, label, color]) => { html += `<button class="equipo-dato" onclick="switchTab('inventario')"><b class="txt-${color}">${n}</b><span>${label}</span></button>`; });
  html += '</div>';
  html += '<div class="instalaciones-area"><span>Instalaciones en campo</span>';
  ['CPT MT', 'CPT BT', 'Campos y Servicios'].forEach(a => {
    html += `<span class="chip-dato"><b>${activos.filter(r => (r.areaInstalacion || 'CPT MT') === a).length}</b> ${a === 'Campos y Servicios' ? 'C&S' : a}</span>`;
  });
  return html + '</div></div>';
}

function renderAcciones() {
  const accion = (onclick, icono, texto) => `<button class="accion" onclick="${onclick}"><i class="ic ic-${icono}"></i><span>${texto}</span></button>`;
  let html = '<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Acciones rápidas</div></div><div class="acciones">';
  html += accion('newInstallFromDash()', 'instalaciones', 'Nueva instalación');
  html += accion("switchTab('carga'); setCargaSubView('subir')", 'despachos', 'Despacho');
  html += accion("switchTab('validaciones')", 'validacion', 'Validaciones de TAP' + (state.validaciones.length ? ` (${state.validaciones.length})` : ''));
  html += accion('abrirReporteModal()', 'excel', 'Reporte mensual');
  html += '</div>';
  if (isAdmin()) html += `<button class="b b-l" style="margin-top:8px" onclick="toggleMantenimiento()"><i class="ic ic-ajustes"></i> ${state.modoMantenimiento ? 'Desactivar' : 'Activar'} modo mantenimiento de la app</button>${avisoRespaldo()}`;
  return html + '</div>';
}

// Recordatorio del respaldo (administrador): sin ninguno o de hace más de un mes
function avisoRespaldo() {
  const r = state.ultimoRespaldo; if (r === undefined) return '';
  const d = r?.fecha ? diasEntre(r.fecha, hoyLocal()) : null; if (d !== null && d <= 31) return '';
  return `<div class="aviso aviso-amarillo dash-respaldo"><span>${d === null ? 'Todavía no has bajado un respaldo de los datos.' : `El último respaldo es de hace ${d} días.`}</span><button type="button" class="eqf-link" onclick="abrirRespaldo()">Hacer respaldo</button></div>`;
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function renderReporteModal() {
  const anio = new Date().getFullYear();
  const botones = (lista, sel, accion, clase = '') => `<div class="hoja-opc ${clase}">${lista.map(([k, t]) => `<button type="button" class="${sel === k ? 'on' : ''}" aria-pressed="${sel === k}" onclick="${accion}(${typeof k === 'number' ? k : jsArg(k)})">${t}</button>`).join('')}</div>`;
  return `<div class="modal-overlay"><div class="modal hoja cft"><div class="modal-head"><div class="modal-titulo">Reporte mensual</div><button class="modal-cerrar" onclick="cerrarReporteModal()" title="Cerrar">✕</button></div><div class="cft-form">
    <div class="cft-campo"><span>Mes</span>${botones(MESES.map((m, i) => [i + 1, m]), state.reporteMes, 'setReporteMes', 'cuatro')}</div>
    <div class="cft-campo"><span>Año</span>${botones([anio - 1, anio, anio + 1].map(a => [a, a]), state.reporteAnio, 'setReporteAnio')}</div>
    <div class="cft-campo"><span>Área</span>${botones([['TODOS', 'Todas'], ['CPT MT', 'CPT MT'], ['CPT BT', 'CPT BT'], ['Campos y Servicios', 'Campos y Serv.']], state.reporteArea, 'setReporteArea', 'dos')}</div>
    <button class="inst-prim" onclick="generarReporteMensual()"><i class="ic ic-descargar"></i> Generar Excel</button><button class="inst-prim sec" onclick="cerrarReporteModal()">Cancelar</button></div></div></div>`;
}

// Calendario con lo que pasó cada día: instalaciones, retiros, descargas, despachos y validaciones
const TIPO_ACT = { install: ['Instalación', '#16a34a'], retiro: ['Retiro', '#ea580c'], descarga: ['Descarga', '#1d4ed8'], despacho: ['Despacho', '#7c3aed'], validacion: ['Validación', '#0891b2'] };

function actividadPorDia() {
  const mapa = {};
  const add = (fecha, tipo, texto, sub = '') => { if (fecha) (mapa[String(fecha).slice(0, 10)] ??= []).push({ tipo, texto, sub }); };
  state.records.forEach(r => {
    const sub = [r.lugar || r.nombre || r.usuario, r.idUsuario || r.id_usuario || r.nc, r.direccion].filter(Boolean).join(' · ');
    const cual = r.caso || r.serie || '';
    add(r.fechaInstalacion, 'install', cual, sub);
    if (r.retirado) add(r.fechaRetiroReal, 'retiro', cual, sub);
    (r.descargas || []).forEach(d => add(d.fecha, 'descarga', cual + (d.medicionOk === false ? ' (falló)' : ''), sub));
  });
  state.historialCargas.forEach(h => add(h.fecha, 'despacho', h.total ? cuantos(h.total, 'equipo', 'equipos') : '', h.areaOrigen));
  state.validaciones.forEach(v => (v.usuarios || []).forEach(u => add(u.fechaValidacion, 'validacion', u.siget || u.nombre || '')));
  return mapa;
}

function renderActividad() {
  let html = `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Actividad</div><button class="b b-g" onclick="toggleCal()"><i class="ic ic-calendario"></i> ${state.calView ? 'Ocultar calendario' : 'Ver calendario'}</button></div>`;
  if (state.calView) {
    const actividad = actividadPorDia();
    const dosCifras = n => String(n).padStart(2, '0');
    const mes = `${state.calYear}-${dosCifras(state.calMonth + 1)}`;
    const dias = new Date(state.calYear, state.calMonth + 1, 0).getDate();
    const hoy = hoyLocal(); const sel = state.calDiaSeleccionado;
    html += `<div class="ini-calendario"><div><div class="cal-nav"><button onclick="calNav(-1)" aria-label="Mes anterior"><i class="ic ic-chevron-left"></i></button><b>${MESES[state.calMonth]} ${state.calYear}</b><button onclick="calNav(1)" aria-label="Mes siguiente"><i class="ic ic-chevron-right"></i></button></div>
      <div class="cal-dias">${['D', 'L', 'M', 'X', 'J', 'V', 'S'].map(d => `<small>${d}</small>`).join('')}${'<span></span>'.repeat(new Date(state.calYear, state.calMonth, 1).getDay())}`;
    for (let d = 1; d <= dias; d++) {
      const f = `${mes}-${dosCifras(d)}`; const tipos = [...new Set((actividad[f] || []).map(a => a.tipo))];
      html += `<button class="${f === sel ? 'sel' : ''} ${f === hoy ? 'hoy' : ''}" onclick="selCal('${f}')">${d}<span>${tipos.slice(0, 4).map(t => `<i style="background:${TIPO_ACT[t][1]}"></i>`).join('')}</span></button>`;
    }
    html += `</div><div class="cal-leyenda">${Object.values(TIPO_ACT).map(([t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div></div>`;
    if (sel) {
      const lista = actividad[sel] || [];
      html += `<div class="cal-dia"><b>${Number(sel.slice(8))} de ${MESES[Number(sel.slice(5, 7)) - 1].toLowerCase()} de ${sel.slice(0, 4)}</b>${lista.map(a => `<div class="hoja-fila"><i class="cal-p" style="background:${TIPO_ACT[a.tipo][1]}"></i><span><b>${TIPO_ACT[a.tipo][0]}${a.texto ? ` · ${esc(a.texto)}` : ''}</b>${a.sub ? `<small>${esc(a.sub)}</small>` : ''}</span></div>`).join('') || '<p class="cft-nota">Sin actividad este día.</p>'}</div>`;
    }
    html += '</div>';
  }
  return html + '</div>';
}
