// Pestaña "Liberación" de Equipos: conteos, disponibles por día y diagrama de los equipos en campo hasta su retiro
import { AREAS_DUENAS } from '../domain/inventario.js';
import { liberacionEquipos } from '../domain/liberacion.js';
import { diasEntre, hoyLocal, sumarDias } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const DIA = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const diaSemana = f => DIA[new Date(`${f}T12:00:00`).getDay()];
const COLOR = { midiendo: '#0e7490', pronto: '#d97706', atrasado: '#dc2626', sinFecha: '#94a3b8' };
const ANTES = 5; const DESPUES = 16; // ventana del diagrama: 5 días atrás y 16 adelante

export function renderLiberacion() {
  const hoy = hoyLocal();
  const area = state.invArea || '';
  const r = liberacionEquipos(state.equipos, state.records, hoy, { area });
  let html = `<div class="lib">
    <div class="segmento lib-area">${[['', 'Todas'], ...AREAS_DUENAS.map(a => [a, a])].map(([k, l]) => `<button class="${area === k ? 'active' : ''}" onclick="setInvArea(${jsArg(k)})">${l}</button>`).join('')}</div>
    <div class="lib-kpis"><div><b>${r.disponibles}</b>Disponibles hoy</div><div><b>${r.enCampo}</b>En campo</div><div><b>${r.semana}</b>Se liberan en 7 días</div><div class="${r.atrasados ? 'rojo' : ''}"><b>${r.atrasados}</b>Retiro atrasado</div></div>`;
  // Disponibles por día
  const max = Math.max(1, ...r.porDia.map(d => d.disponibles));
  html += `<div class="lib-card"><div class="lib-t">Disponibles por día (próximas 2 semanas)</div><div class="lib-dias">` + r.porDia.map((d, i) => `<div class="lib-dia ${i === 0 ? 'hoy' : ''}" title="${dm(d.fecha)}: ${d.disponibles} disponibles${d.liberan ? `, se liberan ${d.liberan}` : ''}">
      <b>${d.disponibles}</b><div class="lib-col" style="height:${(d.disponibles - d.liberan) / max * 100}%"></div>${d.liberan ? `<div class="lib-col libera" style="height:${d.liberan / max * 100}%"></div>` : ''}<span>${diaSemana(d.fecha)}${Number(d.fecha.slice(8, 10))}</span></div>`).join('') + `</div>
    <div class="lib-leyenda"><span><i style="background:#99d5e0"></i>Ya disponibles</span><span><i style="background:#0e7490"></i>Se liberan ese día</span><span>Sin contar los que se instalen ni los atrasados</span></div></div>`;
  // Diagrama
  html += '<div class="lib-card"><div class="lib-t"><span>Equipos en campo</span><span class="lib-t2">Tocar uno abre la instalación</span></div>';
  if (!r.grupos.length) return html + '<div class="empty-text">No hay equipos en campo.</div></div></div>';
  const desde = sumarDias(hoy, -ANTES); const N = ANTES + DESPUES + 1;
  const pos = f => Math.max(0, Math.min(N, diasEntre(desde, f)));
  const pct = n => `${(n / N) * 100}%`;
  html += `<div class="lib-esc"><span></span><div class="lib-esc-pista">${Array.from({ length: N }, (_, i) => i % 7 === 0 ? `<span style="left:${pct(i)}">${dm(sumarDias(desde, i))}</span>` : '').join('')}<span class="hoyt" style="left:${pct(ANTES + 0.5)}">hoy</span></div></div>`;
  r.grupos.forEach(g => {
    html += `<div class="lib-grupo">${esc(g.tenedor)} <small>${g.equipos.length}</small></div>`;
    g.equipos.forEach(c => {
      const a = pos(c.ini || hoy); const fin = c.estado === 'atrasado' || c.estado === 'sinFecha' ? ANTES + 1 : pos(c.ret) + 1;
      const texto = c.estado === 'atrasado' ? `atrasado ${-c.faltan} d` : c.estado === 'sinFecha' ? 'sin fecha de retiro' : `retiro ${dm(c.ret)}`;
      html += `<button class="lib-fila" data-serie="${esc(c.eq.serie)}" data-estado="${c.estado}" title="${esc(`${c.eq.serie} · ${c.inst.caso || ''} · instalado ${dm(c.ini)} · retiro ${c.ret ? dm(c.ret) : 'sin fecha'}`)}" onclick="abrirInstalacionLib(${jsArg(c.inst.id)})">
        <span class="lib-lab"><b>${esc(c.eq.serie)}</b><small>${esc(c.inst.caso || '')}${c.inst.lugar ? ` · ${esc(c.inst.lugar)}` : ''}</small></span>
        <span class="lib-pista"><i class="lib-hoy" style="left:${pct(ANTES + 0.5)}"></i><i class="lib-bar" style="left:${pct(a)};width:${pct(Math.max(1, fin - a))};background:${COLOR[c.estado]}">${esc(texto)}</i></span></button>`;
    });
  });
  html += `<div class="lib-leyenda"><span><i style="background:${COLOR.midiendo}"></i>Midiendo</span><span><i style="background:${COLOR.pronto}"></i>Se retira en 2 días o menos</span><span><i style="background:${COLOR.atrasado}"></i>Pasó la fecha y sigue instalado</span></div></div>`;
  return html + '</div>';
}
