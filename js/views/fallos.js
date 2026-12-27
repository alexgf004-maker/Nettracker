// Pestaña "Fallos" de Equipos: los que más fallan en los últimos 12 meses, qué les pasa y el envío a revisión
// (reglas en domain/fallos-equipos.js). Arriba los que fallan seguido; los demás, en listas.
import { fallosEquipos, textoCausas } from '../domain/fallos-equipos.js';
import { estadoEquipo } from '../domain/inventario.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg, tonoArea } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const mediciones = n => cuantos(n, 'medición', 'mediciones');
// El año solo se escribe si no es el de hoy
const dia = (f, hoy) => (f.slice(0, 4) === hoy.slice(0, 4) ? fmtDate(f).slice(0, 5) : fmtDate(f));
const deDonde = eq => [eq.modelo || 'Sin modelo', eq.area ? `de ${eq.area}` : ''].filter(Boolean).join(' ');

// Un equipo que falla seguido: su parte de mediciones con fallo, qué le pasó y qué se puede hacer
function tarjeta(f, hoy) {
  const { eq } = f; const est = estadoEquipo(eq, state.records); const id = jsArg(eq.id); const enCampo = est.clave === 'campo'; const retiro = enCampo ? String(est.inst.fechaRetiro || '').slice(0, 10) : '';
  const notas = [f.arreglo ? `Se arregló el ${dia(f.arreglo, hoy)} y volvió a fallar.` : '',
    enCampo ? `Está en campo${est.inst.caso ? ` con ${est.inst.caso}` : ''}${retiro ? `, con retiro el ${dia(retiro, hoy)}` : ''}: a revisión se envía cuando se retire.` : ''].filter(Boolean);
  return `<article class="fal-c" data-serie="${esc(eq.serie)}"><div class="fal-id"><b>${esc(eq.serie)}</b><small>${esc(deDonde(eq))}</small></div>
    <div class="fal-num"><b>${f.pct} %</b><small>${f.malas} de ${mediciones(f.n)}</small></div>
    <div class="fal-bar" aria-hidden="true"><i style="width:${f.pct}%"></i></div>
    <div class="fal-que">${esc(textoCausas(f.causas))}. El último, el ${dia(f.ultimo.fecha, hoy)}${f.ultimo.caso ? ` en ${esc(f.ultimo.caso)}` : ''}.${notas.map(n => `<small>${esc(n)}</small>`).join('')}</div>
    <div class="fal-acc">${enCampo ? '' : `<button class="b b-p" onclick="openRevisionModal(${id})">Enviar a revisión</button>`}<button class="b b-g" onclick="openEqDetalle(${id})">Ver ficha</button></div></article>`;
}

const fila = (f, sub, der) => `<button class="eq-item ${state.view === 'equipo_detalle' && state.editEqId === f.eq.id ? 'sel' : ''}" onclick="openEqDetalle(${jsArg(f.eq.id)})"><span class="eq-item-main"><span class="eq-item-top"><b>${esc(f.eq.serie)}</b>${f.eq.area ? `<span class="eq-area ${tonoArea(f.eq.area)}">${esc(f.eq.area.replace('CPT ', ''))}</span>` : ''}</span><span class="eq-item-sub">${esc(sub)}</span></span>${der ? `<span class="eq-item-tags">${der}</span>` : ''}</button>`;
const grupo = (titulo, n, filas) => (filas.length ? `<section class="eq-grupo"><div class="eq-grupo-t">${titulo} <span>${n}</span></div><div class="eq-lista">${filas.join('')}</div></section>` : '');

export function renderFallos() {
  const hoy = hoyLocal(); const d = fallosEquipos({ equipos: state.equipos, registros: state.records, campanas: state.campanas || {}, hoy, area: state.invArea || '' });
  if (!d.mediciones) return '<div class="empty"><div class="empty-icon"><i class=ic-equipos></i></div><div class="empty-text">Todavía no hay mediciones terminadas en los últimos 12 meses.</div></div>';
  const de = k => d.filas.filter(f => f.grupo === k); const seguido = de('seguido'); const uno = de('uno'); const atendido = de('atendido'); const bien = de('bien'); const sin = de('sin');
  const cada = Math.round((d.conFallo * 100) / d.mediciones); const partes = f => `<small>${f.malas} de ${f.n}</small>`;
  const cual = f => `${textoCausas(f.causas)}, el ${dia(f.ultimo.fecha, hoy)}`;
  const como = f => (f.eq.condicion === 'mantenimiento' ? '<span class="pil man">En mantenimiento</span>' : f.eq.condicion === 'fuera' ? '<span class="pil roj">Fuera de servicio</span>' : `<span class="pil dis">Arreglado el ${dia(f.arreglo, hoy)}</span>`);
  const resto = [...bien, ...sin]; const buenas = bien.reduce((t, f) => t + f.n, 0);
  return `<div class="fallos"><div class="fal-res"><h2>${d.conFallo ? `${d.conFallo} de ${mediciones(d.mediciones)} con fallo` : `${mediciones(d.mediciones)} sin ningún fallo`}</h2>
      <p>Últimos 12 meses, ${cuantos(d.equipos, 'equipo', 'equipos')}${d.conFallo ? `: ${cada < 1 ? 'menos de 1' : cada} de cada 100` : ''}.</p></div>
    ${seguido.length ? `<section class="fal-lista"><h3>Fallan seguido</h3>${seguido.map(f => tarjeta(f, hoy)).join('')}</section>` : ''}
    <div class="fal-grupos">${grupo('Con un solo fallo', uno.length, uno.map(f => fila(f, cual(f), partes(f))))}${grupo('Ya atendidos', atendido.length, atendido.map(f => fila(f, cual(f), `${como(f)}${partes(f)}`)))}</div>
    ${resto.length ? `<section class="eq-grupo fal-resto"><div class="eq-grupo-t"><div>Sin fallos<small>${[bien.length ? `${cuantos(bien.length, 'equipo', 'equipos')} en ${mediciones(buenas)}` : '', sin.length ? `${bien.length ? sin.length : cuantos(sin.length, 'equipo', 'equipos')} sin medir en 12 meses` : ''].filter(Boolean).join(' y ')}</small></div><button class="fal-mas" aria-expanded="${!!state.fallosTodos}" onclick="toggleFallosTodos()">${state.fallosTodos ? 'Ocultar' : 'Ver todos'}</button></div>
      ${state.fallosTodos ? `<div class="eq-lista">${resto.map(f => fila(f, f.eq.modelo || 'Sin modelo', `<small>${f.n ? mediciones(f.n) : 'No ha medido'}</small>`)).join('')}</div>` : ''}</section>` : ''}
    <details class="ayuda"><summary><i class="ic ic-ayuda"></i> ¿Qué se cuenta?</summary><p>Cada instalación retirada o descargada en los últimos 12 meses es una medición. Cuenta como fallo lo que se anotó al retirar el equipo o al descargarlo, y el TXT de la campaña que llegó vacío o con pocos registros aunque el equipo estuvo los días completos. No se cuentan las fallidas por fases, por el tipo de instalación o por la tensión, porque eso no es del equipo.</p></details></div>`;
}
