// Piezas visuales comunes de las pantallas (encabezado compacto de cada sección)
import { areaElegida } from '../config.js';
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? '');

// Encabezado de una sección: el azul de arriba baja hasta el título (.banda) y los números van en una tarjeta blanca montada encima (.cab-n).
// kpis: [{ v, l, alerta, onclick }]; derecha y acciones son HTML ya armado.
export function heroSeccion({ titulo, sub = '', derecha = '', kpis = [], acciones = '' }) {
  let html = `<div class="hero banda ${kpis.length ? 'con-n' : ''}"><div class="hero-top"><div><h1 class="hero-titulo">${esc(titulo)}</h1>${sub ? `<div class="hero-sub">${sub}</div>` : ''}</div>${derecha ? `<div class="hero-acciones">${derecha}</div>` : ''}</div>`;
  if (kpis.length) {
    html += `<div class="cab-n"><div class="hero-kpis">` + kpis.map(k => {
      const tag = k.onclick ? 'button' : 'div';
      return `<${tag} class="hero-kpi ${k.alerta ? 'alerta' : ''}" ${k.onclick ? `onclick="${k.onclick}"` : ''}><b>${k.v}</b><span>${esc(k.l)}</span></${tag}>`;
    }).join('') + '</div></div>';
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

// Pistas para investigar de una medición (pistasMedicion): avisos de la medición y patrones con qué revisar
export function htmlPistas(res, titulo = 'Pistas para investigar') {
  if (!res || (!res.avisos.length && !res.pistas.length)) return '';
  const item = (x, clase) => `<li class="pista ${clase}" data-pista="${esc(x.clave)}"><b>${esc(x.titulo)}</b><span>${esc(x.texto)}</span><small><b>Qué revisar:</b> ${esc(x.revisar)}</small></li>`;
  return `<div class="pistas"><div class="pistas-t">${esc(titulo)} <small>Patrones que se ven en la medición; son sugerencias, no un diagnóstico.</small></div>
    <ul>${res.avisos.map(x => item(x, 'pista-aviso')).join('')}${res.pistas.map(x => item(x, 'pista-patron')).join('')}</ul></div>`;
}

// Encabezado de algo abierto (caso FT, reclamo o campaña): en el azul, de quién es y cómo va el plazo; con algo que hacer (sigue),
// la tarjeta "Sigue ahora" va montada sobre su borde. sub, plazo y mas son HTML ya armado
export const cabezaCaso = ({ titulo, sub, plazo = '', sigue = false, mas = '' }) => `<div class="banda caso-cab ${sigue ? 'con-s' : ''}"><div class="cft-tit"><h1>${esc(titulo)}</h1><p>${sub}</p></div>${plazo}${mas}</div>`;
