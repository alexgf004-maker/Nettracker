// Detalle de una instalación (rediseño elegido por el equipo): en qué paso va, qué toca hacer, sus datos y descargas.
// En la compu va a la derecha de la agenda; en el celular, solo.
import { isAdmin } from '../config.js';
import { planillaDisponible } from '../actions/planilla.js';
import { areaDe, beneficiariaDe, pasosInstalacion, situacion } from '../domain/agenda.js';
import { conTildes } from '../domain/fallos-equipos.js';
import { diasEntre, hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { botonFirmas } from './firma.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');

// Etiqueta de la instalación según su situación (los mismos plazos de siempre: próximo con 3 días o menos)
export function etiquetaInstalacion(r, hoy) {
  const s = situacion(r);
  if (s === 'terminada') return ['gris', 'Terminada'];
  if (s === 'descargar') return ['man', 'Falta descargar'];
  if (s === 'programada') return ['pre', `Se instala ${dm(r.fechaInstalacion)}`];
  if (!r.fechaRetiro) return ['gris', 'Sin fecha de retiro'];
  const d = diasEntre(hoy, r.fechaRetiro);
  if (d < 0) return ['roj', `${cuantos(-d, 'día', 'días')} tarde`];
  return d === 0 ? ['roj', 'Retiro hoy'] : [d <= 3 ? 'man' : 'cam', `Retiro ${dm(r.fechaRetiro)}`];
}

const energia = e => (!e || e.tipo === 'ninguna' || !e.tipo ? '' : e.tipo === 'una' ? `${e.una || '—'} kWh` : `P ${e.punta || '—'}, R ${e.resto || '—'}, V ${e.valle || '—'} kWh`);

function linea(r, hoy) {
  const T = { instalado: 'Instalado', midiendo: 'Midiendo', retiro: 'Retiro', descarga: 'Descarga' };
  return `<div class="eqf-caja"><div class="rec-pasos inst-pasos">${pasosInstalacion(r, hoy).map(p => `<div class="rec-p ${p.estado}"><span class="rec-c">${p.estado === 'ok' ? '<i class="ic ic-check"></i>' : ''}</span><span class="rec-pt">${T[p.k]}</span><small>${p.dia ? `día ${p.dia[0]} de ${p.dia[1]}` : dm(p.fecha) || '&nbsp;'}</small></div>`).join('')}</div></div>`;
}

function acciones(r, s) {
  const id = jsArg(r.id); const hayPlanilla = planillaDisponible(r); const ic = i => `<i class="ic ic-${i}"></i>`;
  const b = (icono, texto, nombre, onclick, si) => `<button aria-label="${nombre}" title="${nombre}" ${si ? `onclick="${onclick}"` : 'disabled'}>${ic(icono)}${texto}</button>`;
  const grande = s === 'descargar' ? `<button class="inst-prim" onclick="openDescargaModal(${id})">${ic('descargar')} Registrar descarga</button>`
    : !r.retirado ? `<button class="inst-prim ${s === 'programada' ? 'sec' : ''}" onclick="openRetiroModal(${id})">${ic('check')} Registrar retiro</button>` : '';
  const faltan = [r.lat ? '' : 'No tiene ubicación GPS', hayPlanilla ? '' : 'No tiene datos para la planilla'].filter(Boolean);
  return `${grande}<div class="eqf-acc">
    ${b('descargar', 'Descarga', 'Registrar descarga parcial', `openDescargaModal(${id})`, !r.retirado)}
    ${r.lat ? `<a href="https://maps.google.com/?q=${encodeURIComponent(`${r.lat},${r.lng}`)}" target="_blank" rel="noopener" title="Abrir en Google Maps">${ic('mapa')}Cómo llegar</a>` : b('mapa', 'Cómo llegar', 'Abrir en Google Maps', '', false)}
    ${b('calendario', 'Calendario', 'Agregar el retiro a Google Calendar', `addToCalendar(${id})`, !r.retirado)}
    ${b('imprimir', 'Planilla', 'Planilla de instalación y retiro (PDF)', `abrirPlanilla(${id})`, hayPlanilla)}</div>
  ${faltan.length ? `<div class="eqf-motivo">${faltan.join('. ')}.</div>` : ''}`;
}

function datos(r) {
  const eq = state.equipos.find(e => e.id === r.equipoId);
  const d = (l, v, extra = '') => (v ? `<div><small>${l}</small><b>${v}</b>${extra ? `<em>${extra}</em>` : ''}</div>` : '');
  const area = areaDe(r); const para = area === 'Campos y Servicios' ? beneficiariaDe(r) : '';
  return `<section class="eqf-caja"><div class="eqf-t">Datos${isAdmin() ? `<button class="eqf-link" onclick="editInstall(${jsArg(r.id)})"><i class="ic ic-editar"></i> ${r.retirado ? 'Editar (ya retirada)' : 'Editar'}</button>` : ''}</div>
    <div class="eqf-datos">
      ${d('Caso', `#${esc(r.caso)}`)}${eq ? `<div><small>Equipo</small><button class="inst-equipo" onclick="goToEquipo(${jsArg(eq.id)})">${esc(r.serie)}</button><em>${esc([r.modelo, eq.vineta ? `viñeta ${eq.vineta}` : ''].filter(Boolean).join(', '))}</em></div>` : d('Equipo', esc(r.serie || 'Sin serie'), esc(r.modelo))}
      ${d('Instalado', fmtDate(r.fechaInstalacion), esc(r.horaInstalacion || ''))}${d('Retiro programado', fmtDate(r.fechaRetiro))}
      ${d('Área que instaló', esc(area), para ? `para ${esc(para)}` : '')}${d('Sale de', esc(r.sede))}
      ${r.retirado ? d('Retirado', fmtDate(r.fechaRetiroReal), esc([r.horaRetiro, r.retiradoPor].filter(Boolean).join(', '))) : ''}
      ${r.retirado ? d('Cómo regresó', r.fallas?.length ? `<span class="mal">${esc(r.fallas.join(', '))}</span>` : r.sinProblema ? 'Sin problemas' : '', esc(r.descripcionFalla)) : ''}
      ${d('Tensión de servicio', r.tensionServicio ? `${esc(r.tensionServicio)} V` : '')}${d('X del medidor', esc(r.xMedidor))}
      ${d('Energía al instalar', esc(energia(r.energiaInstalacion)))}${d('Energía al retirar', esc(energia(r.energiaRetiro)))}
      ${d('GPS', r.lat ? `${esc(r.lat)}, ${esc(r.lng)}` : '')}${d('Registró', esc(r.creadoPor))}${d('Editó', esc(r.editadoPor), fmtDate(r.fechaEdicion))}</div>
    ${r.notas ? `<div class="eqf-notas"><small>Notas</small>${esc(r.notas)}</div>` : ''}</section>`;
}

function descargas(r) {
  if (!r.descargas?.length) return '';
  return `<section class="eqf-caja"><div class="eqf-t">Descargas</div><ol class="eqf-linea">${r.descargas.slice().reverse().map(x => `<li><span class="eqf-p ${x.medicionOk === false ? 'man' : 'dis'}"><i class="ic ic-descargar"></i></span><div class="eqf-ev">
    <div class="eqf-ev-t"><b>${x.medicionOk === false ? 'Con fallo de medición' : x.medicionOk ? 'Medición correcta' : 'Descarga'}</b><time>${fmtDate(x.fecha)}</time></div>
    <small>${esc(x.tecnico || '')}${x.registradoPor && x.registradoPor !== x.tecnico ? `. Registró ${esc(x.registradoPor)}` : ''}</small>
    ${x.medicionOk === false ? `<small class="mal">${esc(conTildes((x.fallasMedicion || []).join(', ')))}${x.descripcionFalla ? `. ${esc(x.descripcionFalla)}` : ''}</small>` : ''}${x.notas ? `<small>${esc(x.notas)}</small>` : ''}</div></li>`).join('')}</ol></section>`;
}

// Memo de equipo dañado: solo los que instaló Campos y Servicios
function danio(r) {
  if (areaDe(r) !== 'Campos y Servicios' || !r.equipoId) return '';
  const id = jsArg(r.id);
  return `<div class="inst-danio">${r.memoDanio
    ? `<button class="b b-g" onclick="memoDanio(${id})"><i class="ic ic-archivo"></i> Ver memo de equipo dañado</button>${botonFirmas('danio', r.memoDanio, r.id)}<button class="b b-g" onclick="editarDanio(${id})"><i class="ic ic-editar"></i> Editar</button>`
    : `<button class="b b-g" onclick="openDanioModal(${id})"><i class="ic ic-archivo-editar"></i> Memo de equipo dañado</button>`}</div>`;
}

export function renderDetalleInstalacion(r) {
  const hoy = hoyLocal(); const s = situacion(r); const [color, texto] = etiquetaInstalacion(r, hoy);
  return `<aside class="eqf" data-instalacion="${esc(r.id)}"><div class="eqf-cab"><div class="inst-tit"><h2>${esc(r.lugar || 'Sin lugar anotado')}</h2><p>${esc([r.caso, r.serie].filter(Boolean).join(', equipo '))}</p></div>
      <span class="pil ${color}">${texto}</span><button class="eqf-cerrar" onclick="goBack()" title="Cerrar el detalle" aria-label="Cerrar el detalle"><i class="ic ic-x"></i></button></div>
    ${linea(r, hoy)}${acciones(r, s)}${datos(r)}${descargas(r)}${danio(r)}
    ${isAdmin() ? `<button class="eqf-eliminar" onclick="delInstall(${jsArg(r.id)})">Eliminar registro</button>` : ''}</aside>`;
}
