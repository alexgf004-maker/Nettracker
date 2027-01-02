// Dentro de Control de casos: "Equipo" (barras por persona y cuánto tarda cada etapa) y "Avisos" (casos que se repiten,
// transformadores con varios FT y resultados cerca del 5 %). Los avisos salen también dentro de cada caso
import { USUARIOS } from '../config.js';
import { avisosCasos, cargaEquipo, casosConocidos, tiemposEtapas } from '../domain/equipo-trabajo.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { hoyLocal, MESES, sumarDias } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { avisoRed } from './historial-red.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
export const MARGEN_LIMITE = 1; // "cerca del límite": de 4 a 5 % de FebNoPer (confirmado)
const mesTexto = m => (/^\d{4}-\d{2}$/.test(m) ? `${MESES[Number(m.slice(5)) - 1].toLowerCase()} de ${m.slice(0, 4)}` : ''); const pct = v => `${v.toFixed(2)} %`;

export function renderEquipoTrabajo(filas) {
  const personas = cargaEquipo(filas, USUARIOS.map(u => u.nombre)).filter(p => p.total || !p.nombre).sort((a, b) => !a.nombre - !b.nombre || b.total - a.total);
  const max = Math.max(1, ...personas.map(p => p.total)); const tramo = (n, c) => (n ? `<i class="${c}" style="flex:${n}"></i>` : '');
  const fila = p => `<button type="button" class="eqt-p" onclick="verCasosDe(${jsArg(p.nombre)})"><span class="eqt-l"><b>${esc(p.nombre || 'Sin asignar')}</b><b>${p.total}</b></span><span class="eqt-b" style="width:${Math.max(3, Math.round((p.total * 100) / max))}%">${tramo(p.penal, 'rj')}${tramo(p.riesgo + p.tarde, 'am')}${tramo(p.pronto, 'az')}${tramo(p.total - p.penal - p.tarde - p.pronto, 've')}</span>
      <small>${[p.pasados ? `${p.pasados} ${p.pasados === 1 ? 'penalizado' : 'penalizados'}` : '', p.penal > p.pasados ? `${p.penal - p.pasados} por penalizarse` : '', p.riesgo ? `${p.riesgo} no ${p.riesgo === 1 ? 'llega' : 'llegan'} al día 90` : '', p.tarde ? `${p.tarde} ${p.tarde === 1 ? 'atrasado' : 'atrasados'}` : '', p.pronto ? `${p.pronto} por vencer` : '', p.ft ? `${p.ft} FT` : '', p.reclamos ? `${p.reclamos} ${p.reclamos === 1 ? 'reclamo' : 'reclamos'}` : '', p.sinAvance ? `${p.sinAvance} sin avance` : ''].filter(Boolean).join(', ') || 'Sin casos abiertos'}</small></button>`;
  const t = tiemposEtapas(filas).filter(x => x.n); const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`;
  return `<div class="eqt-cols"><section class="eqf-caja"><div class="eqf-t"><span>Casos abiertos por persona</span></div>${personas.map(fila).join('')}<p class="cft-nota">El responsable se elige dentro de cada caso.</p></section>
    <section class="eqf-caja"><div class="eqf-t"><span>Cuánto tarda cada etapa</span></div>${t.map(x => `<div class="eqt-t"><span><b>${esc(x.titulo)}</b><small>${x.n} ${x.n === 1 ? 'caso' : 'casos'}, el que más, ${dias(x.max)}</small></span><b>${dias(x.dias)}</b></div>`).join('') || '<p class="cft-nota">Todavía no hay casos con las dos fechas de una etapa. Se llena solo al marcar los pasos.</p>'}${t.length ? '<p class="cft-nota">Lo normal en cada etapa (la mitad de los casos tardó menos).</p>' : ''}</section></div>`;
}

// ── Avisos ── (de los últimos 12 meses)
export function avisosVista(area = areaVista()) {
  const hoy = hoyLocal(); const l = casosConocidos(state.campanas, listaExpedientes(state.reclamos, state.records, hoy)).filter(c => !area || c.area === area);
  return avisosCasos(l, { margen: MARGEN_LIMITE, desde: sumarDias(hoy, -365) });
}
export const cuentaAvisos = a => a.repetidos.length + a.transformadores.length + a.cerca.length;
const abrir = c => (c.clave === 'reclamo' ? `irAReclamo(${jsArg(c.id)})` : `irACaso(${jsArg(c.clave)}, ${jsArg(c.id)})`);
const linea = c => `<button type="button" class="avs-c" onclick="${abrir(c)}"><span><b>${esc(c.codigo)}</b><small>${esc([c.nombre, mesTexto(c.mes)].filter(Boolean).join(', '))}</small></span>${c.feb === null ? `<span class="pil gris">${c.ft ? 'FT' : 'Sin resultado'}</span>` : `<span class="pil ${c.ft ? 'roj' : c.feb >= 5 - MARGEN_LIMITE ? 'man e-ojo' : 'dis'}">${pct(c.feb)}</span>`}</button>`;
export function renderAvisos(a) {
  const grupo = (clase, icono, titulo, sub, casos, mas = '') => `<details class="avs"><summary><span class="ini-tipo ${clase}">${ic(icono)}</span><span class="avs-t"><b>${esc(titulo)}</b><small>${esc(sub)}</small></span>${ic('chevron-down')}</summary>${casos.map(linea).join('')}${mas}</details>`;
  const meses = l => { const m = [...new Set(l.map(c => mesTexto(c.mes)).filter(Boolean))]; return m.length > 1 ? `${m.slice(0, -1).join(', ')} y ${m.at(-1)}` : m[0] || ''; };
  const n = Math.min(a.cerca.length, state.avisosTodos ? 9999 : 20);
  if (!cuentaAvisos(a)) return '<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">Sin avisos en los últimos 12 meses: ningún usuario repetido, ningún transformador con varios FT ni resultados de 4 a 5 %.</div></div>';
  const seccion = (t, k, cuerpo) => (k ? `<section class="eqf-caja"><div class="eqf-t"><span>${t}<small>${k}</small></span></div>${cuerpo}</section>` : '');
  return `<div class="avs-cols"><div>${seccion('Usuarios que se repiten', a.repetidos.length, a.repetidos.map(r => grupo(r.ft ? 'ft' : 'retiro', 'repetir', r.nombre || `NC ${r.nc}`, `${r.casos.length} casos: ${meses(r.casos)}${r.ft ? `. ${r.ft} FT` : ''}`, r.casos)).join(''))}
    ${seccion('Transformadores con varios FT', a.transformadores.length, a.transformadores.map(t => grupo('ft', 'capas', t.ds, `${t.usuarios} usuarios fuera de tolerancia. Conviene revisar el transformador`, t.casos, `<button type="button" class="eqf-link avs-mas" onclick="verEnRed('ds', ${jsArg(t.ds)})">Ver su historial</button>`)).join(''))}</div>
    <div>${seccion('Cerca del 5 %', a.cerca.length, a.cerca.slice(0, n).map(linea).join('') + (a.cerca.length > n ? `<button type="button" class="eqf-link avs-mas" onclick="verTodosAvisos()">Ver los otros ${a.cerca.length - n}</button>` : ''))}</div></div><p class="cft-nota">De los últimos 12 meses. "Cerca" es de ${5 - MARGEN_LIMITE} a 5 % de FebNoPer.</p>`;
}

// Dentro de un caso: { clave, id }. Los otros casos del usuario, los FT del mismo transformador y si salió cerca
export function avisosDelCaso(clave, id) {
  const hoy = hoyLocal(); const l = casosConocidos(state.campanas, listaExpedientes(state.reclamos, state.records, hoy)); const c = l.find(x => x.clave === clave && x.id === id); if (!c) return '';
  const T = []; const enlace = x => `<button type="button" class="eqf-link" onclick="${abrir(x)}">${esc(x.codigo)}</button>`; const suyo = x => !(x.clave === clave && x.id === id);
  const otros = c.nc ? l.filter(x => suyo(x) && x.nc === c.nc && x.mes !== c.mes).sort((a, b) => b.mes.localeCompare(a.mes)) : [];
  if (otros.length) T.push(`<b>Este usuario ya tuvo ${otros.length === 1 ? 'otro caso' : `otros ${otros.length} casos`}:</b> ${otros.slice(0, 3).map(x => `${enlace(x)} (${[mesTexto(x.mes), x.feb === null ? '' : `${x.ft ? 'FT ' : ''}${pct(x.feb)}`].filter(Boolean).join(', ')})`).join(', ')}.`);
  const desde = sumarDias(hoy, -365).slice(0, 7); const vecinos = c.ds ? l.filter(x => suyo(x) && x.ds === c.ds && x.ft && x.nc !== c.nc && x.mes >= desde) : [];
  if (vecinos.length) T.push(`<b>El ${esc(c.ds)} tiene ${vecinos.length === 1 ? 'otro usuario' : `otros ${vecinos.length} usuarios`} FT:</b> ${vecinos.slice(0, 3).map(enlace).join(', ')}.`);
  if (!c.ft && c.feb !== null && c.feb >= 5 - MARGEN_LIMITE && c.feb <= 5) T.push(`<b>Salió cerca del límite, ${pct(c.feb)}.</b>`);
  return avisoRed(clave, id) + (T.length ? `<div class="cft-av amarillo caso-avisos">${ic('info')}<span>${T.join('<br>')}</span></div>` : '');
}
