// Piezas visuales comunes de las pantallas (encabezado de sección con degradado y onda)
import { areaElegida } from '../config.js';
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? '');

// Encabezado de una sección. kpis: [{ v, l, alerta, onclick }]; derecha y acciones son HTML ya armado.
export function heroSeccion({ eyebrow = '', titulo, sub = '', derecha = '', kpis = [], acciones = '', rojo = false }) {
  let html = `<div class="hero ${rojo ? 'hero-rojo' : ''}"><div class="hero-top"><div>${eyebrow ? `<div class="hero-eyebrow">${esc(eyebrow)}</div>` : ''}<h1 class="hero-titulo">${esc(titulo)}</h1>${sub ? `<div class="hero-sub">${sub}</div>` : ''}</div>${derecha ? `<div class="hero-acciones">${derecha}</div>` : ''}</div>`;
  if (kpis.length) {
    html += `<div class="hero-kpis" data-n="${kpis.length}">` + kpis.map(k => {
      const tag = k.onclick ? 'button' : 'div';
      return `<${tag} class="hero-kpi ${k.alerta ? 'alerta' : ''}" ${k.onclick ? `onclick="${k.onclick}"` : ''}><b>${k.v}</b><span>${esc(k.l)}</span></${tag}>`;
    }).join('') + '</div>';
  }
  if (acciones) html += `<div class="hero-acciones page-hero-acciones">${acciones}</div>`;
  return html + '</div>';
}

// Selector de área sobre el encabezado
// Selector de área (Inicio y pestañas de Trabajo): Solo MT, Solo BT o Ambas; al entrar, el área del usuario.
// Lo elegido se mantiene al cambiar de pantalla.
export function areaHero() {
  const sel = areaElegida();
  const b = (k, t) => `<button class="${sel === k ? 'active' : ''}" onclick="setAreaFiltro(${JSON.stringify(k).replace(/"/g, '&quot;')})" aria-pressed="${sel === k}">${t}</button>`;
  return `<div class="segmento area-sel" role="group" aria-label="Área">${b('CPT MT', 'MT')}${b('CPT BT', 'BT')}${b('todas', 'Ambas')}</div>`;
}

// Línea de etapas del proceso del caso (MT/BT × campaña/reclamo) con la etapa actual; las que aún no existen salen
// como "próximamente" y las de FT, si el caso no es FT, como "no aplica"
export function htmlLineaProceso(p) {
  if (!p?.etapas?.length) return '';
  const tipo = { CR: 'Campaña', RE: 'Reclamo' }[p.tipo] || p.tipo;
  const nota = { proximamente: 'próximamente', no_aplica: 'no aplica' };
  return `<div class="proceso-linea" data-proceso="${p.clave}"><div class="proceso-t">Proceso: ${p.area} · ${tipo}</div><div class="proceso-etapas">${p.etapas.map(e =>
    `<span class="pe ${e.estado}" title="${escapeHtml(e.label)}${nota[e.estado] ? ' · ' + nota[e.estado] : ''}">${e.estado === 'hecho' ? '<i class="ic ic-check"></i>' : ''}${escapeHtml(e.label)}${e.ft ? ' <em>(FT)</em>' : ''}${nota[e.estado] ? `<small>${nota[e.estado]}</small>` : ''}</span>`).join('<b class="pe-flecha">›</b>')}</div></div>`;
}

// Pistas para investigar de una medición (pistasMedicion): avisos de la medición y patrones con qué revisar
export function htmlPistas(res, titulo = 'Pistas para investigar') {
  if (!res || (!res.avisos.length && !res.pistas.length)) return '';
  const item = (x, clase) => `<li class="pista ${clase}" data-pista="${esc(x.clave)}"><b>${esc(x.titulo)}</b><span>${esc(x.texto)}</span><small><b>Qué revisar:</b> ${esc(x.revisar)}</small></li>`;
  return `<div class="pistas"><div class="pistas-t">${esc(titulo)} <small>Patrones que se ven en la medición; son sugerencias, no un diagnóstico.</small></div>
    <ul>${res.avisos.map(x => item(x, 'pista-aviso')).join('')}${res.pistas.map(x => item(x, 'pista-patron')).join('')}</ul></div>`;
}
