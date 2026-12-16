// Ventana del correo de aviso a DELSUR de un caso FT
import { state } from '../state.js';
import { escapeHtml } from '../utils.js';
import { ALIMENTADOR_FALTA } from '../domain/correo-ft.js';

const esc = s => escapeHtml(s ?? '');

export function renderCorreoFT() {
  const c = state.correoFT;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha correo-ft">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Correo de aviso a DELSUR · <span class="mono">${esc(c.codigo)}</span></div><div class="page-sub">Revisa el texto, copia el asunto, el texto y la gráfica en tu correo y agrega los destinatarios. Al enviarlo, marca el aviso como enviado.</div></div><button class="modal-cerrar" onclick="cerrarCorreoFT()" title="Cerrar">✕</button></div>`;
  if (c.texto.includes(ALIMENTADOR_FALTA)) html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El caso no tiene el alimentador: escríbelo en el texto antes de copiarlo.</div>';
  html += `<div class="field"><label>Asunto</label><input id="correo-ft-asunto" value="${esc(c.asunto)}" oninput="setCorreoFT('asunto', this.value)"></div>
    <div class="field"><label>Texto</label><textarea id="correo-ft-texto" rows="18" oninput="setCorreoFT('texto', this.value)">${esc(c.texto)}</textarea></div>`;
  html += '<div class="section-title" style="margin-top:6px">Gráfica de voltaje</div>';
  if (c.cargando) html += '<div class="graf-vacio">Cargando la gráfica…</div>';
  else if (c.png) html += `<img class="correo-ft-graf" src="${c.png}" alt="Gráfica de voltaje de ${esc(c.codigo)}">`;
  else html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El caso no tiene gráfica guardada: sube su TXT (Analizar TXT en Resultados o el análisis del reclamo) para adjuntarla.</div>';
  html += `<div class="barra-acciones correo-ft-acciones">
    <button class="b b-p" onclick="copiarAsuntoFT()"><i class="ic ic-clipboard"></i> Copiar asunto</button>
    <button class="b b-p" onclick="copiarTextoFT()"><i class="ic ic-clipboard"></i> Copiar texto</button>
    <button class="b b-p" onclick="copiarGraficaFT()" ${c.png ? '' : 'disabled'}><i class="ic ic-clipboard"></i> Copiar gráfica</button>
    <button class="b b-g" onclick="bajarGraficaFT()" ${c.png ? '' : 'disabled'}><i class="ic ic-descargar"></i> Descargar gráfica</button>
    <button class="b b-g" onclick="abrirEnCorreoFT()"><i class="ic ic-correo"></i> Abrir en mi correo</button></div>`;
  return html + '</div></div>';
}
