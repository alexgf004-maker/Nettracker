// Ventana "Planillas del contratista" (Resultados de la campaña): revisión del Excel contra los TXT y datos para DELSUR
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { nombreCampana } from '../domain/trabajo.js';
import { textoFechaHora } from '../domain/planillas-contratista.js';
import { revisionPlanillas } from '../actions/planillas-contratista.js';

const esc = s => escapeHtml(s ?? '');
const n = v => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('es-SV', { maximumFractionDigits: 3 }));
const ETIQUETA = { ok: ['verde', 'Lista'], aviso: ['ambar e-ojo', 'Revisar'], error: ['rojo', 'Corregir'] };

export function renderPlanillasContratista() {
  const { clave } = state.planillasContr;
  const g = state.campanas?.[clave] || {};
  const rev = revisionPlanillas(clave);
  const subir = (texto, clase) => `<label class="b ${clase}"><i class="ic ic-subir"></i> ${texto}<input type="file" accept=".xlsx,.xls" hidden onchange="subirExcelContratista(${jsArg(clave)}, this.files); this.value=''"></label>`;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha pc-modal">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Planillas del contratista${g.anio ? ` · ${esc(nombreCampana(g))} ${esc(g.area || '')}` : ''}</div>
    <div class="page-sub">La hora de instalación tiene que ser antes del primer registro del TXT y la de retiro después del último. La planilla no se corrige: se recorta el TXT. La energía es la suma de las tres lecturas × X.</div></div>
    <button class="modal-cerrar" onclick="cerrarPlanillasContratista()" title="Cerrar">✕</button></div>`;
  if (!rev) return html + `<div class="pc-vacio">${subir('Subir Excel del contratista', 'b-p')}<p class="page-sub">El Excel "Planillas instaladas" con número DGEHM, equipo, fecha y hora de instalación y retiro, lecturas y observación.</p></div></div></div>`;
  const cuenta = k => rev.lista.filter(x => x.estado === k).length;
  const porRecortar = rev.lista.filter(x => x.recorte && x.enMemoria).length;
  const enMemoria = rev.lista.filter(x => x.enMemoria).length;
  html += `<div class="pc-resumen"><span class="tg verde">${cuantos(cuenta('ok'), 'lista', 'listas')}</span><span class="tg ambar e-ojo">${cuenta('aviso')} por revisar</span><span class="tg rojo">${cuenta('error')} por corregir</span>
    <span class="page-sub">${esc(rev.archivo || '')}${rev.subido ? ` · subido el ${fmtDate(rev.subido.fecha)} por ${esc(rev.subido.por)}` : ''}</span></div>`;
  html += `<div class="barra-acciones pc-acciones">
    <button class="b b-p" onclick="copiarTablaPlanillas(${jsArg(clave)})"><i class="ic ic-clipboard"></i> Copiar tabla para DELSUR</button>
    ${porRecortar ? `<button class="b b-p" onclick="recortarParaPlanillas(${jsArg(clave)})"><i class="ic ic-editar"></i> Recortar los TXT (${porRecortar})</button>` : ''}
    <button class="b b-g" onclick="bajarTXTPlanillas(${jsArg(clave)})" ${enMemoria ? '' : 'disabled title="Primero sube los TXT de las mediciones, en Archivos"'}><i class="ic ic-descargar"></i> Bajar TXT para DELSUR${enMemoria ? ` (${enMemoria})` : ''}</button>
    ${subir('Cambiar Excel', 'b-g')}</div>`;
  if (!enMemoria) html += '<div class="aviso aviso-azul"><i class="ic ic-info"></i> Para revisar las horas con el TXT completo, recortar y bajar los TXT, sube los TXT de la campaña en Archivos, "TXT de las mediciones". Sin ellos se revisan contra el inicio y fin del análisis guardado.</div>';
  if (rev.sinPlanilla.length) html += `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Medidos sin fila en el Excel: ${rev.sinPlanilla.map(esc).join(', ')}</div>`;
  // Tabla: cada valor se copia con un toque (como se digita en DELSUR)
  const copiable = v => (v === '' || v === null || v === undefined ? '<span class="pc-nada">—</span>' : `<button class="pc-copiar" title="Copiar" onclick="copiarValorPlanilla(${esc(JSON.stringify(String(v)))})">${esc(v)}</button>`);
  html += '<div class="pc-tabla-env"><table class="pc-tabla"><thead><tr><th>Código</th><th>Instalación</th><th>Retiro</th><th>Energía inicial (kWh)</th><th>Energía final (kWh)</th><th>Estado</th></tr></thead><tbody>';
  for (const x of rev.lista) {
    const r = x.r; const e = x.energia; const [clase, texto] = ETIQUETA[x.estado];
    html += `<tr class="pc-${x.estado}"><td class="mono"><b>${copiable(r.codigo)}</b></td><td data-l="Instalación">${copiable(textoFechaHora(r.fInst, r.hInst))}</td><td data-l="Retiro">${copiable(textoFechaHora(r.fRet, r.hRet))}</td>
      <td data-l="Energía inicial (kWh)">${copiable(e.inicial ?? '')}${e.calculada ? `<small>${esc(e.lecturas.map(v => n(v)).join(' + '))} × ${e.x ?? '?'}</small>` : ''}</td><td data-l="Energía final (kWh)">${copiable(e.final ?? '')}</td>
      <td class="pc-est"><span class="tg ${clase}">${texto}</span>${x.recortado ? `<small>TXT recortado (−${x.recortado.ini} / −${x.recortado.fin})</small>` : ''}</td></tr>`;
    if (x.avisos.length || x.correccion) {
      html += `<tr class="pc-detalle pc-${x.estado}"><td colspan="6"><ul>${x.avisos.map(a => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join('')}</ul>`;
      if (x.recorte) html += `<div class="pc-recorte">Recorte para que cuadre: quitar ${x.recorte.ini} ${x.recorte.ini === 1 ? 'registro' : 'registros'} al inicio y ${x.recorte.fin} al final (quedan ${x.recorte.quedan} de ${x.recorte.total}).</div>`;
      // Corregir lo mal digitado (lecturas, X, lectura final, equipo)
      const energiaMal = x.avisos.some(a => /lectura|X del medidor|suma/i.test(a.texto)) || x.correccion;
      const equipoMal = x.avisos.some(a => /equipo/i.test(a.texto)) || x.correccion?.equipo !== undefined;
      if (energiaMal || equipoMal) {
        const c = x.correccion || {}; const l = c.lecturas || r.lecturas || ['', '', ''];
        const campo = (k, label, valor, ancho = '') => `<label class="pc-campo ${ancho}"><span>${label}</span><input id="pc-${esc(r.codigo)}-${k}" inputmode="decimal" value="${esc(valor ?? '')}" onchange="setCorreccionPlanilla(${jsArg(clave)}, ${jsArg(r.codigo)}, ${jsArg(k)}, this.value)"></label>`;
        html += '<div class="pc-correccion">';
        if (energiaMal) html += campo('lectura0', 'Punta', l[0]) + campo('lectura1', 'Resto', l[1]) + campo('lectura2', 'Valle', l[2]) + campo('x', 'X', c.x ?? r.x) + campo('final', 'Energía final', c.final ?? r.finalExcel);
        if (equipoMal) html += campo('equipo', 'Equipo', c.equipo ?? r.equipo, 'ancho');
        if (x.correccion) html += `<button class="btn-link" onclick="quitarCorreccionPlanilla(${jsArg(clave)}, ${jsArg(r.codigo)})">Volver a lo del Excel</button>`;
        html += '</div>';
      }
      html += '</td></tr>';
    }
  }
  html += '</tbody></table></div>';
  return html + '</div></div>';
}
