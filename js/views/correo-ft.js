// Ventana del correo "Reporte de caso Fuera de tolerancia DGEHM" de un caso FT
import { CORREOS_PASO, esRecordatorio, htmlCorreoPaso, MEMO_FALTA } from '../domain/correos-caso.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { ALIMENTADOR_FALTA, htmlCorreoFT, PROPUESTA_FALTA } from '../domain/correo-ft.js';

const esc = s => escapeHtml(s ?? '');

export function renderCorreoFT() {
  const c = state.correoFT;
  const area = (k, label, filas, ph = '') => `<div class="field"><label>${label}</label><textarea id="correo-ft-${k}" rows="${filas}" placeholder="${esc(ph)}" oninput="setCorreoFT(${jsArg(k)}, this.value)" onchange="setCorreoFT(${jsArg(k)}, this.value, true)">${esc(c[k])}</textarea></div>`;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha correo-ft">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Reporte de caso FT a DELSUR · <span class="mono">${esc(c.codigo)}</span></div><div class="page-sub">Revisa el párrafo, el borrador del análisis y escribe la propuesta. "Copiar correo" copia todo con la tabla y la gráfica para pegarlo en Outlook; los destinatarios los pones tú. Al enviarlo, marca el aviso como enviado.</div></div><button class="modal-cerrar" onclick="cerrarCorreoFT()" title="Cerrar">✕</button></div>`;
  if (c.tabla.datos.some(([, v]) => v === ALIMENTADOR_FALTA)) html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El caso no tiene el alimentador: agrégalo en los datos del caso (o del reclamo) y vuelve a abrir el correo.</div>';
  html += `<div class="field"><label>Asunto</label><input id="correo-ft-asunto" value="${esc(c.asunto)}" oninput="setCorreoFT('asunto', this.value)"></div>`;
  html += area('intro', 'Párrafo inicial', 3);
  html += c.cargando ? '<div class="graf-vacio">Cargando los registros para la tabla, la gráfica y el análisis…</div>'
    : area('analisis', 'Resumen de análisis (borrador de la app: revísalo)', 5, 'Sin registros guardados no se puede sugerir: escríbelo');
  html += area('propuesta', 'Propuesta', 2, PROPUESTA_FALTA);
  if (!c.cargando && !c.png) html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El caso no tiene registros guardados: sube su TXT (en Archivos de la campaña o en el análisis del reclamo) para la tabla por fase, la gráfica y el borrador del análisis.</div>';
  html += `<div class="barra-acciones correo-ft-acciones">
    <button class="b b-p" onclick="copiarCorreoFT()" ${c.cargando ? 'disabled' : ''}><i class="ic ic-clipboard"></i> Copiar correo</button>
    <button class="b b-g" onclick="copiarAsuntoFT()"><i class="ic ic-clipboard"></i> Copiar asunto</button>
    <button class="b b-g" onclick="copiarGraficaFT()" ${c.png ? '' : 'disabled'}><i class="ic ic-clipboard"></i> Copiar gráfica</button>
    <button class="b b-g" onclick="bajarGraficaFT()" ${c.png ? '' : 'disabled'}><i class="ic ic-descargar"></i> Descargar gráfica</button>
    <button class="b b-g" onclick="abrirEnCorreoFT()"><i class="ic ic-correo"></i> Abrir en mi correo</button></div>`;
  html += `<div class="section-title" style="margin-top:14px">Vista previa</div><div class="correo-ft-previa">${htmlCorreoFT(c, c.png)}</div>`;
  return html + '</div></div>';
}

// Los demás correos del caso (domain/correos-caso.js): el texto se corrige aquí y se copia o se abre en el correo
export function renderCorreoPaso() {
  const c = state.correoPaso; const rec = esRecordatorio(c.k); const aviso = (color, t) => `<div class="aviso aviso-${color}"><i class="ic ic-alerta"></i> ${t}</div>`;
  const falta = c.texto.includes(MEMO_FALTA) || c.asunto.includes(MEMO_FALTA); const huecos = !falta && c.texto.includes('(escribir ');
  return `<div class="modal-overlay"><div class="modal hoja modal-ancha correo-ft"><div class="modal-head"><div><div class="modal-titulo">${CORREOS_PASO[c.k].titulo}</div><div class="page-sub">${esc(c.codigo)}. Revisa el texto y cópialo; los destinatarios${rec ? '' : ' y los adjuntos'} los pones tú.</div></div><button class="modal-cerrar" onclick="cerrarCorreoPaso()" title="Cerrar">✕</button></div>
    ${falta ? aviso('amarillo', 'El caso todavía no tiene el número del memo: escríbelo en el texto.') : huecos ? aviso('amarillo', 'La app no tiene todos los datos de la medición: completa lo que va entre paréntesis.') : ''}${c.revisar ? aviso('rojo', `${esc(c.revisar)}: revísala antes de enviar este correo.`) : ''}
    <div class="field"><label for="correo-paso-asunto">Asunto</label><input id="correo-paso-asunto" value="${esc(c.asunto)}" onchange="setCorreoPaso('asunto', this.value)"></div>
    <div class="field"><label for="correo-paso-texto">Texto</label><textarea id="correo-paso-texto" rows="8" onchange="setCorreoPaso('texto', this.value)">${esc(c.texto)}</textarea></div>
    <div class="barra-acciones correo-ft-acciones"><button class="b b-p" onclick="copiarCorreoPaso()"><i class="ic ic-clipboard"></i> Copiar correo</button><button class="b b-g" onclick="copiarAsuntoPaso()"><i class="ic ic-clipboard"></i> Copiar asunto</button><button class="b b-g" onclick="abrirEnCorreoPaso()"><i class="ic ic-correo"></i> Abrir en mi correo</button>${rec ? '' : '<button class="b b-g" onclick="marcarCorreoPaso()"><i class="ic ic-check"></i> Ya lo envié</button>'}</div>
    <div class="section-title" style="margin-top:14px">Vista previa</div><div class="correo-ft-previa">${htmlCorreoPaso(c)}</div></div></div>`;
}
