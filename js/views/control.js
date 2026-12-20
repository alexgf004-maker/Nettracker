// Control de casos (pedido del equipo al asumir la jefatura): todos los casos FT con su estado, último avance, días
// contra 90, plazos internos y responsable, lo más cerca de penalizarse primero. La ficha de cada caso es la de
// Seguimiento FT (ahí se marcan los pasos de la solución y se escribe la bitácora).
import { bitacoraControl, ESTADOS_CONTROL, estadoAutomatico, estadoControl, filasControl, HITOS_RECLAMO, plazosControl, reclamosControl, resumenControl } from '../domain/control.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { USUARIOS } from '../config.js';
import { areaVista } from './trabajo.js';
import { filaHito } from './ft.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { listaFTVista } from './ft.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const COLOR = { rojo: '#dc2626', amarillo: '#d97706', verde: '#16a34a', gris: '#64748b', cerrado: '#64748b' };
const iniciales = n => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

export function renderControl() {
  const hoy = hoyLocal();
  const filas = filasControl([...listaFTVista(hoy), ...reclamosDelControl(hoy)], hoy);
  const r = resumenControl(filas);
  const yo = state.sesionUsuario?.nombre || '';
  const f = state.controlFiltro || 'abiertos';
  const responsables = [...new Set(filas.map(x => x.responsable).filter(Boolean))];
  const pasa = x => (f === 'cerrados' ? x.cerrado : !x.cerrado) && (
    f === 'mios' ? x.responsable === yo : f === 'sinAsignar' ? !x.responsable : f === 'campanas' ? !String(x.x.tipo || '').startsWith('reclamo') : f === 'reclamos' ? String(x.x.tipo || '').startsWith('reclamo')
      : f === 'rojo' ? x.semaforo === 'rojo' : f === 'amarillo' ? x.semaforo === 'amarillo' : f === 'trabados' ? x.sinAvance : f.startsWith('p:') ? x.responsable === f.slice(2) : true);
  const lista = filas.filter(pasa);
  const chip = (k, texto) => `<button class="${f === k ? 'active' : ''}" onclick="setControlFiltro(${jsArg(k)})">${texto}</button>`;
  let html = '<div class="content control">';
  html += `<div class="hero ${r.rojo ? 'hero-rojo' : ''}"><div class="hero-top"><div><div class="hero-eyebrow">Trabajo</div><h1 class="hero-titulo">Control de casos</h1>
    <div class="hero-sub">Casos FT de campañas y reclamos (${DIAS_SOLUCION_FT} días desde la instalación, el trabajo ejecutado a más tardar el día 82) y los reclamos en curso (medición subida en 5 días, inspección en 9 e informe en 8, desde el retiro). Lo que el equipo marca en cada caso alimenta este control.</div></div></div>
    <div class="hero-kpis">
      <button class="hero-kpi ${r.rojo ? 'alerta' : ''}" onclick="setControlFiltro('rojo')"><b>${r.rojo}</b><span>En rojo</span></button>
      <button class="hero-kpi" onclick="setControlFiltro('amarillo')"><b>${r.amarillo}</b><span>En amarillo</span></button>
      <button class="hero-kpi" onclick="setControlFiltro('abiertos')"><b>${r.verde}</b><span>En plazo</span></button>
      <button class="hero-kpi ${r.sinAvance ? 'alerta' : ''}" onclick="setControlFiltro('trabados')"><b>${r.sinAvance}</b><span>Sin avance en 7 días</span></button>
    </div>
    <div class="hero-acciones page-hero-acciones"><label class="hero-btn blanco"><i class="ic ic-subir"></i> Generar MCI (sube el de la semana pasada)<input type="file" accept=".xlsx,.xls" hidden onchange="generarMCIDesdeArchivo(this.files); this.value=''"></label>
      <label class="hero-btn"><i class="ic ic-subir"></i> Llenar cuadro de CPT DELSUR (sube el que mandaron)<input type="file" accept=".xlsx,.xls" hidden onchange="llenarCuadroDesdeArchivo(this.files); this.value=''"></label></div></div>`;
  html += `<div class="memo-chips ctl-filtros">${chip('abiertos', `Abiertos <b>${r.abiertas}</b>`)}${chip('mios', 'Míos')}${responsables.filter(n => n !== yo).map(n => chip('p:' + n, esc(n.split(' ')[0]))).join('')}${chip('sinAsignar', 'Sin asignar')}${chip('campanas', 'Campañas')}${chip('reclamos', 'Reclamos')}${chip('cerrados', 'Cerrados')}</div>`;
  if (!lista.length) return html + '<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">No hay casos en este filtro.</div></div></div>';
  html += '<div class="ctl-lista">';
  lista.forEach(x => {
    const c = x.x; const pct = c.dias === null || c.dias === undefined ? 0 : Math.min(100, (c.dias * 100) / DIAS_SOLUCION_FT);
    const color = COLOR[x.semaforo];
    const memo = c.ft?.estudio?.memo?.codigo || (c.tipo === 'reclamo' ? state.reclamos?.[c.id]?.estudio?.memo?.codigo : '') || '';
    const aviso = x.avisos[0];
    const dt = c.tipo === 'reclamoDT';
    const diasTxt = dt ? (c.retiro ? `Retirado el ${dm(c.retiro)}` : c.inicio ? `Instalado el ${dm(c.inicio)}` : 'Sin instalar') : `${c.dias ?? '—'}/${DIAS_SOLUCION_FT}`;
    html += `<button class="ctl-fila" data-codigo="${esc(c.codigo)}" onclick="${dt ? `abrirControlReclamo(${jsArg(c.id)})` : `abrirFT(${jsArg(c.clave)}, ${jsArg(c.id)})`}">
      <span class="ctl-sem" style="background:${color}"></span>
      <span class="ctl-caso"><b class="mono">${esc(c.codigo)}</b><small>${esc(dt ? 'Reclamo' : c.tipo === 'reclamo' ? 'Reclamo FT' : 'Campaña FT')}${memo ? ` · ${esc(memo)}` : ''} · ${esc(c.caso?.nombre || '')}</small></span>
      <span class="ctl-dias" style="color:${color}"><b>${esc(diasTxt)}</b>${dt ? '' : `<i class="ctl-bar"><i style="width:${pct}%;background:${color}"></i></i>`}<small>${x.cerrado ? 'Cerrado' : aviso ? esc(aviso.texto) : c.limite ? `Vence el ${dm(c.limite)}` : dt ? 'En plazo' : 'Sin fecha de instalación'}</small></span>
      <span class="ctl-estado"><span class="tg">${esc(x.estado)}</span></span>
      <span class="ctl-avance">${x.ultimo ? `${esc(x.ultimo.texto)} <small>· ${dm(x.ultimo.fecha)}${x.ultimo.por ? ` · ${esc(x.ultimo.por.split(' ')[0])}` : ''}</small>` : '<small>Sin avances</small>'}${x.sinAvance ? ' <span class="tg rojo">sin avance</span>' : ''}</span>
      <span class="ctl-resp" title="${esc(x.responsable || 'Sin asignar')}">${x.responsable ? esc(iniciales(x.responsable)) : '—'}</span></button>`;
  });
  html += '</div>';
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
