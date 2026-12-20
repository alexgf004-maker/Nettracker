// Control de casos (pedido del equipo al asumir la jefatura): todos los casos FT con su estado, último avance, días
// contra 90, plazos internos y responsable, lo más cerca de penalizarse primero. La ficha de cada caso es la de
// Seguimiento FT (ahí se marcan los pasos de la solución y se escribe la bitácora).
import { filasControl, resumenControl } from '../domain/control.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml } from '../utils.js';
import { listaFTVista } from './ft.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const COLOR = { rojo: '#dc2626', amarillo: '#d97706', verde: '#16a34a', gris: '#64748b', cerrado: '#64748b' };
const iniciales = n => String(n || '').split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();

export function renderControl() {
  const hoy = hoyLocal();
  const filas = filasControl(listaFTVista(hoy), hoy);
  const r = resumenControl(filas);
  const yo = state.sesionUsuario?.nombre || '';
  const f = state.controlFiltro || 'abiertos';
  const responsables = [...new Set(filas.map(x => x.responsable).filter(Boolean))];
  const pasa = x => (f === 'cerrados' ? x.cerrado : !x.cerrado) && (
    f === 'mios' ? x.responsable === yo : f === 'sinAsignar' ? !x.responsable : f === 'campanas' ? x.x.tipo !== 'reclamo' : f === 'reclamos' ? x.x.tipo === 'reclamo'
      : f === 'rojo' ? x.semaforo === 'rojo' : f === 'amarillo' ? x.semaforo === 'amarillo' : f === 'trabados' ? x.sinAvance : f.startsWith('p:') ? x.responsable === f.slice(2) : true);
  const lista = filas.filter(pasa);
  const chip = (k, texto) => `<button class="${f === k ? 'active' : ''}" onclick="setControlFiltro('${esc(k)}')">${texto}</button>`;
  let html = '<div class="content control">';
  html += `<div class="hero ${r.rojo ? 'hero-rojo' : ''}"><div class="hero-top"><div><div class="hero-eyebrow">Trabajo</div><h1 class="hero-titulo">Control de casos</h1>
    <div class="hero-sub">Casos FT de campañas y reclamos: ${DIAS_SOLUCION_FT} días desde la instalación, el trabajo ejecutado a más tardar el día 82. Lo que el equipo marca en cada caso alimenta este control.</div></div></div>
    <div class="hero-kpis">
      <button class="hero-kpi ${r.rojo ? 'alerta' : ''}" onclick="setControlFiltro('rojo')"><b>${r.rojo}</b><span>En rojo</span></button>
      <button class="hero-kpi" onclick="setControlFiltro('amarillo')"><b>${r.amarillo}</b><span>En amarillo</span></button>
      <button class="hero-kpi" onclick="setControlFiltro('abiertos')"><b>${r.verde}</b><span>En plazo</span></button>
      <button class="hero-kpi ${r.sinAvance ? 'alerta' : ''}" onclick="setControlFiltro('trabados')"><b>${r.sinAvance}</b><span>Sin avance en 7 días</span></button>
    </div></div>`;
  html += `<div class="memo-chips ctl-filtros">${chip('abiertos', `Abiertos <b>${r.abiertas}</b>`)}${chip('mios', 'Míos')}${responsables.filter(n => n !== yo).map(n => chip('p:' + n, esc(n.split(' ')[0]))).join('')}${chip('sinAsignar', 'Sin asignar')}${chip('campanas', 'Campañas')}${chip('reclamos', 'Reclamos')}${chip('cerrados', 'Cerrados')}</div>`;
  if (!lista.length) return html + '<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">No hay casos en este filtro.</div></div></div>';
  html += '<div class="ctl-lista">';
  lista.forEach(x => {
    const c = x.x; const pct = c.dias === null || c.dias === undefined ? 0 : Math.min(100, (c.dias * 100) / DIAS_SOLUCION_FT);
    const color = COLOR[x.semaforo];
    const memo = c.ft?.estudio?.memo?.codigo || (c.tipo === 'reclamo' ? state.reclamos?.[c.id]?.estudio?.memo?.codigo : '') || '';
    const aviso = x.avisos[0];
    html += `<button class="ctl-fila" data-codigo="${esc(c.codigo)}" onclick="abrirFT('${esc(c.clave)}', '${esc(c.id)}')">
      <span class="ctl-sem" style="background:${color}"></span>
      <span class="ctl-caso"><b class="mono">${esc(c.codigo)}</b><small>${esc(c.tipo === 'reclamo' ? 'Reclamo' : 'Campaña')}${memo ? ` · ${esc(memo)}` : ''} · ${esc(c.caso?.nombre || '')}</small></span>
      <span class="ctl-dias" style="color:${color}"><b>${c.dias ?? '—'}/${DIAS_SOLUCION_FT}</b><i class="ctl-bar"><i style="width:${pct}%;background:${color}"></i></i><small>${x.cerrado ? 'Cerrado' : aviso ? esc(aviso.texto) : c.limite ? `Vence el ${dm(c.limite)}` : 'Sin fecha de instalación'}</small></span>
      <span class="ctl-estado"><span class="tg">${esc(x.estado)}</span></span>
      <span class="ctl-avance">${x.ultimo ? `${esc(x.ultimo.texto)} <small>· ${dm(x.ultimo.fecha)}${x.ultimo.por ? ` · ${esc(x.ultimo.por.split(' ')[0])}` : ''}</small>` : '<small>Sin avances</small>'}${x.sinAvance ? ' <span class="tg rojo">sin avance</span>' : ''}</span>
      <span class="ctl-resp" title="${esc(x.responsable || 'Sin asignar')}">${x.responsable ? esc(iniciales(x.responsable)) : '—'}</span></button>`;
  });
  html += '</div>';
  return html + '</div>';
}
