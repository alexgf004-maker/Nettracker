// Control de casos (pedido del equipo al asumir la jefatura): todos los casos FT con su estado, último avance, días
// contra 90, plazos internos y responsable, lo más cerca de penalizarse primero. La ficha de cada caso es la de
// Seguimiento FT (ahí se marcan los pasos de la solución y se escribe la bitácora).
import { bitacoraControl, coincideBusqueda, ESTADOS_CONTROL, estadoAutomatico, estadoControl, filasControl, HITOS_RECLAMO, ordenarControl, plazosControl, reclamosControl, resumenControl, textoBusquedaControl } from '../domain/control.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { USUARIOS } from '../config.js';
import { areaVista } from './trabajo.js';
import { areaHero } from './componentes.js';
import { filaHito } from './ft.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { listaFTVista } from './ft.js';
import { faltanVista, renderFaltan } from './datos-faltan.js';
import { renderMarcador } from './previsto.js';
import { renderCosto } from './costo.js';
import { avisosVista, cuentaAvisos, renderAvisos, renderEquipoTrabajo } from './equipo-avisos.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const COLOR = { rojo: '#dc2626', amarillo: '#d97706', verde: '#16a34a', gris: '#64748b', cerrado: '#64748b' };
const COLOR_TX = { ...COLOR, amarillo: '#b45309', verde: '#15803d', gris: '#5b6b82', cerrado: '#5b6b82' }; // para leer: el texto, o el fondo con letra blanca
const iniciales = n => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

// Ancho de compu: tabla; en el celular, lista compacta agrupada por color
export const controlEnCompu = () => !!window.matchMedia?.('(min-width: 1024px)').matches;
const TIPO = c => (c.tipo === 'reclamoDT' ? 'Reclamo' : c.tipo === 'reclamo' ? 'Reclamo FT' : 'Campaña FT');
const GRUPO = { rojo: 'En rojo', amarillo: 'En amarillo', verde: 'En plazo', gris: 'Sin fecha de inicio', cerrado: 'Cerrados' };

// Datos que muestran la lista y la tabla
function datosFila(x) {
  const c = x.x; const dt = c.tipo === 'reclamoDT';
  const color = COLOR[x.semaforo]; const tinta = COLOR_TX[x.semaforo];
  const memo = c.ft?.estudio?.memo?.codigo || (c.tipo === 'reclamo' ? state.reclamos?.[c.id]?.estudio?.memo?.codigo : '') || c.memo || '';
  const aviso = x.avisos[0];
  const plazo = x.cerrado ? 'Cerrado' : aviso ? aviso.texto : c.limite ? `Vence el ${dm(c.limite)}` : '';
  const dias = dt ? (c.retiro ? `Retirado el ${dm(c.retiro)}` : c.inicio ? `Instalado el ${dm(c.inicio)}` : 'Sin instalar') : `${c.dias ?? '—'}/${DIAS_SOLUCION_FT}`;
  const pct = c.dias === null || c.dias === undefined ? 0 : Math.min(100, (c.dias * 100) / DIAS_SOLUCION_FT);
  const abrir = dt ? `abrirControlReclamo(${jsArg(c.id)})` : `abrirFT(${jsArg(c.clave)}, ${jsArg(c.id)})`;
  // Los pasos marcados ya traen su fecha en el texto ("Memo firmado 17/9"): no se repite
  const u = x.ultimo; const cuando = u && !u.texto.endsWith(` ${dm(u.fecha)}`) ? dm(u.fecha) : ''; const detalle = u ? [cuando, u.por ? esc(u.por.split(' ')[0]) : ''].filter(Boolean).join(' · ') : '';
  const avance = u ? `${esc(u.texto)}${detalle ? ` <small>· ${detalle}</small>` : ''}` : '<small class="ctl-sin">Sin avances</small>';
  const resp = `<span class="ctl-resp ${x.responsable ? '' : 'nadie'}" title="${esc(x.responsable || 'Sin asignar')}">${x.responsable ? esc(iniciales(x.responsable)) : '—'}</span>`;
  return { c, dt, color, tinta, memo, aviso, plazo, dias, pct, abrir, avance, resp, nivel: x.cerrado ? '' : aviso?.nivel || '' };
}

function filaMovil(x) {
  const d = datosFila(x);
  return `<button class="ctl-fila" data-codigo="${esc(d.c.codigo)}" onclick="${d.abrir}">
    <span class="ctl-l1"><i class="ctl-sem" style="background:${d.color}" title="${GRUPO[x.semaforo] || ''}"></i><b class="mono">${esc(d.c.codigo)}</b><span class="ctl-dias ${d.dt ? 'dt' : ''}" style="${d.dt ? 'color' : 'background'}:${d.tinta}">${esc(d.dias)}</span>${x.sinAvance ? '<span class="tg rojo">sin avance</span>' : ''}</span>
    ${d.resp}
    <span class="ctl-caso">${esc(TIPO(d.c))}${d.memo ? ` · ${esc(d.memo)}` : ''} · ${esc(d.c.caso?.nombre || '')}</span>
    <span class="ctl-l3"><span class="ctl-estado tg">${esc(x.estado)}</span><span class="ctl-plazo ${d.nivel}" title="${esc(d.plazo)}">${esc(d.plazo)}</span></span>
    <span class="ctl-avance">${d.avance}</span></button>`;
}

function filaTabla(x) {
  const d = datosFila(x);
  return `<tr class="ctl-fila" data-codigo="${esc(d.c.codigo)}" onclick="${d.abrir}">
    <td class="ctl-punto"><i class="ctl-sem" style="background:${d.color}" title="${GRUPO[x.semaforo] || ''}"></i></td>
    <td class="ctl-caso"><b class="mono">${esc(d.c.codigo)}</b><small class="ctl-tipo-chico">${esc(TIPO(d.c))}</small>${d.memo ? `<small>${esc(d.memo)}</small>` : ''}</td>
    <td class="ctl-tipo">${esc(TIPO(d.c))}</td>
    <td class="ctl-cliente" title="${esc(d.c.caso?.nombre || '')}">${esc(d.c.caso?.nombre || '')}</td>
    <td class="ctl-dias" style="color:${d.tinta}"><b>${esc(d.dias)}</b>${d.dt ? '' : `<i class="ctl-bar"><i style="width:${d.pct}%;background:${d.color}"></i></i>`}</td>
    <td class="ctl-plazo ${d.nivel}" title="${esc(d.plazo)}"><div>${esc(d.plazo)}</div></td>
    <td><span class="ctl-estado tg">${esc(x.estado)}</span></td>
    <td class="ctl-avance" title="${esc(x.ultimo?.texto || '')}"><div>${d.avance}${x.sinAvance && x.ultimo ? ' <span class="tg rojo">sin avance</span>' : ''}</div></td>
    <td>${d.resp}</td></tr>`;
}

export function renderControl() {
  const hoy = hoyLocal();
  const filas = filasControl([...listaFTVista(hoy), ...reclamosDelControl(hoy)], hoy);
  const r = resumenControl(filas);
  const vista = state.controlVista || 'casos'; const avisos = avisosVista(); const nAvisos = cuentaAvisos(avisos); const faltan = faltanVista();
  const yo = state.sesionUsuario?.nombre || '';
  const f = state.controlFiltro || 'abiertos';
  const q = (state.controlBuscar || '').trim();
  const pc = controlEnCompu();
  const responsables = [...new Set(filas.map(x => x.responsable).filter(Boolean))];
  const pasa = x => (f === 'cerrados' ? x.cerrado : !x.cerrado) && (
    f === 'mios' ? x.responsable === yo : f === 'sinAsignar' ? !x.responsable : f === 'campanas' ? !String(x.x.tipo || '').startsWith('reclamo') : f === 'reclamos' ? String(x.x.tipo || '').startsWith('reclamo')
      : f === 'rojo' ? x.semaforo === 'rojo' : f === 'amarillo' ? x.semaforo === 'amarillo' : f === 'verde' ? x.semaforo === 'verde' : f === 'trabados' ? x.sinAvance : f.startsWith('p:') ? x.responsable === f.slice(2) : true);
  // Con algo escrito en el buscador se busca en todos los casos, abiertos y cerrados
  const datos = { reclamos: state.reclamos || {}, records: state.records || [] };
  const lista = q ? filas.filter(x => coincideBusqueda(textoBusquedaControl(x.x, datos), q)).sort((a, b) => a.cerrado - b.cerrado) : filas.filter(pasa);
  const chip = (k, texto) => `<button class="${f === k ? 'active' : ''}" onclick="setControlFiltro(${jsArg(k)})">${texto}</button>`;
  const kpi = (k, n, texto, alerta) => `<button class="hero-kpi ${alerta ? 'alerta' : ''} ${f === k && !q ? 'elegido' : ''}" onclick="setControlFiltro(${jsArg(k)})"><b>${n}</b><span>${texto}</span></button>`;
  const reportes = `<button type="button" class="hero-btn blanco" onclick="abrirResumenMes()"><i class="ic ic-correo"></i> Resumen del mes (texto para el correo)</button>
      <label class="hero-btn"><i class="ic ic-subir"></i> Generar MCI (sube el de la semana pasada)<input type="file" accept=".xlsx,.xls" data-recibe="mci" hidden onchange="generarMCIDesdeArchivo(this.files); this.value=''"></label>
      <label class="hero-btn"><i class="ic ic-subir"></i> Llenar cuadro de CPT DELSUR (sube el que mandaron)<input type="file" accept=".xlsx,.xls" data-recibe="cuadro" hidden onchange="llenarCuadroDesdeArchivo(this.files); this.value=''"></label>`;
  let html = `<div class="content control ${pc ? 'ctl-pc' : ''}">`;
  html += `<div class="hero ctl-cab"><div class="ctl-cab-top"><h1 class="hero-titulo">Control de casos</h1>${areaHero()}
    <details class="ctl-reportes"><summary title="Resumen del mes, MCI y cuadro de CPT DELSUR">${pc ? '<i class="ic ic-excel"></i> Reportes' : '⋯'}</summary><div class="ctl-reportes-menu">${reportes}</div></details></div>
    <div class="hero-kpis">${kpi('rojo', r.rojo, 'En rojo', r.rojo)}${kpi('amarillo', r.amarillo, 'En amarillo')}${kpi('verde', r.verde, 'En plazo')}${kpi('trabados', r.sinAvance, pc ? 'Sin avance en 7 días' : 'Sin avance', r.sinAvance)}</div></div>`;
  const pest = (k, t) => `<button type="button" role="tab" aria-selected="${vista === k}" class="${vista === k ? 'active' : ''}" onclick="setControlVista(${jsArg(k)})">${t}</button>`;
  html += `<div class="inv-vistas" role="tablist">${pest('casos', 'Casos')}${pest('costo', 'Costo')}${pest('equipo', 'Equipo')}${pest('avisos', `Avisos <small>${nAvisos}</small>`)}${pest('faltan', `Faltan <small>${faltan.casos}</small>`)}${pest('tap', 'TAP')}</div>`;
  if (vista === 'faltan') return html + renderFaltan(faltan) + '</div>';
  if (vista === 'costo') return html + renderCosto() + '</div>';
  if (vista === 'tap') return html + renderMarcador() + '</div>';
  if (vista === 'equipo') return html + renderEquipoTrabajo(filas) + '</div>';
  if (vista === 'avisos') return html + renderAvisos(avisos) + '</div>';
  html += `<div class="ctl-barra"><div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="ctl-buscar" type="text" autocomplete="off" placeholder="Buscar nombre, NC, medidor, DS, caso, memo…" value="${esc(state.controlBuscar || '')}" oninput="setControlBuscar(this.value)" aria-label="Buscar caso">${q ? '<button class="ctl-limpiar" onclick="setControlBuscar(\'\')" title="Limpiar">✕</button>' : ''}</div>`;
  html += q ? `<div class="ctl-resultados">${lista.length} caso${lista.length === 1 ? '' : 's'} con "${esc(q)}" (abiertos y cerrados)</div>`
    : `<div class="memo-chips ctl-filtros">${chip('abiertos', `Abiertos <b>${r.abiertas}</b>`)}${chip('mios', 'Míos')}${responsables.filter(n => n !== yo).map(n => chip('p:' + n, esc(n.split(' ')[0]))).join('')}${chip('sinAsignar', 'Sin asignar')}${chip('campanas', 'Campañas')}${chip('reclamos', 'Reclamos')}${chip('cerrados', 'Cerrados')}</div>`;
  html += '</div>';
  if (!lista.length) return html + `<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">${q ? 'Ningún caso coincide con la búsqueda.' : 'No hay casos en este filtro.'}</div></div></div>`;
  if (pc) {
    const o = state.controlOrden || { col: 'plazo', dir: 1 };
    const th = (k, t) => `<th class="${o.col === k ? 'orden' : ''}" onclick="ordenarControlPor(${jsArg(k)})">${t}${o.col === k ? (o.dir === 1 ? ' ▾' : ' ▴') : ''}</th>`;
    html += `<div class="ctl-tabla-caja"><table class="ctl-tabla"><thead><tr><th></th>${th('caso', 'Caso')}${th('tipo', 'Tipo')}${th('cliente', 'Cliente')}${th('dias', 'Días')}${th('plazo', 'Próximo plazo')}${th('estado', 'Estado')}${th('avance', 'Último avance')}${th('resp', 'Resp.')}</tr></thead><tbody>`;
    html += ordenarControl(lista, o).map(filaTabla).join('') + '</tbody></table></div>';
  } else {
    html += '<div class="ctl-lista">';
    let grupo = null;
    lista.forEach(x => {
      if (x.semaforo !== grupo) { grupo = x.semaforo; html += `<div class="ctl-grupo"><span>${GRUPO[grupo] || ''}</span><span>${lista.filter(y => y.semaforo === grupo).length}</span></div>`; }
      html += filaMovil(x);
    });
    html += '</div>';
  }
  return html + '</div>';
}

// Reclamos en curso que no salieron FT (según el área elegida)
const reclamosDelControl = hoy => reclamosControl(listaExpedientes(state.reclamos, state.records, hoy), hoy).filter(x => !areaVista() || x.area === areaVista());

// Ficha de un reclamo que no salió FT: plazos desde el retiro, pasos, responsable y bitácora (la del caso)
export function renderControlReclamo() {
  const hoy = hoyLocal();
  const x = reclamosDelControl(hoy).find(r => r.id === state.controlReclamo) || reclamosControl(listaExpedientes(state.reclamos, state.records, hoy), null).find(r => r.id === state.controlReclamo);
  if (!x) return '';
  const pz = plazosControl(x, hoy); const sol = x.ft?.solucion || {};
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(x.codigo)}</div><div class="page-sub">${esc(x.caso.nombre)}</div></div><button class="modal-cerrar" onclick="cerrarControlReclamo()" title="Cerrar">✕</button></div>`;
  html += `<div class="panel-fila"><span>Estado</span><b>${esc(estadoControl(x))}</b></div>`;
  if (x.inicio) html += `<div class="panel-fila"><span>Instalación</span><b>${dm(x.inicio)}</b></div>`;
  if (x.retiro) html += `<div class="panel-fila"><span>Retiro</span><b>${dm(x.retiro)}</b></div>`;
  html += `<div class="panel-fila"><span>Informe</span><b>${x.informe ? `Enviado el ${dm(x.informe.fecha)}` : 'Pendiente (se marca en el expediente)'}</b></div>`;
  pz.avisos.forEach(a => { html += `<div class="aviso aviso-${a.nivel}"><i class="ic ic-alerta"></i> ${esc(a.texto)}</div>`; });
  html += `<div class="field"><label>Responsable</label><select onchange="setSolucionFT('reclamo', ${jsArg(x.id)}, 'responsable', this.value)"><option value="">Sin asignar</option>${USUARIOS.map(u => `<option ${sol.responsable === u.nombre ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select></div>`;
  html += `<div class="field"><label>Estado</label><select onchange="setSolucionFT('reclamo', ${jsArg(x.id)}, 'estado', this.value)"><option value="">Automático: ${esc(estadoAutomatico(x))}</option>${ESTADOS_CONTROL.map(e => `<option ${sol.estado === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></div>`;
  html += HITOS_RECLAMO.map(hh => filaHito(x, 'reclamo', x.id, hh)).join('');
  html += '<div class="section-title" style="margin-top:12px">Bitácora</div><div class="filas">';
  bitacoraControl(x).forEach(n => { html += `<div class="fila"><div class="fila-main"><div class="fila-sub">${dm(n.fecha)} · ${esc(n.por)}</div><div>${esc(n.texto)}</div></div></div>`; });
  html += `</div><div class="row"><input id="ft-nota" value="${esc(state.ftNota || '')}" oninput="setFTNota(this.value)" placeholder="Avance (sale en el cuadro de CPT DELSUR y en el MCI)…"><button class="btn-accion" onclick="agregarNotaFT('reclamo', ${jsArg(x.id)})">Agregar</button></div>`;
  html += `<button class="btn btn-secondary" style="margin-top:10px" onclick="cerrarControlReclamo(); switchTab('reclamos'); abrirExpediente(${jsArg(x.id)})"><i class="ic ic-archivo"></i> Abrir el expediente</button>`;
  return html + '</div></div>';
}
