// Piezas comunes de las ventanas de retiro y descarga (retiro.js, descargas.js): botones grandes, pastillas y la hoja
import { escapeHtml, jsArg } from '../utils.js';

export const opcion = (on, tono, icono, texto, accion) => `<button type="button" class="ret-op ${on ? tono : ''}" aria-pressed="${on}" onclick="${accion}"><i class="ic ic-${icono}"></i>${texto}</button>`;
export const entrada = (l, attrs) => `<label class="ret-campo"><span>${l}</span><input ${attrs}></label>`;
export const segmento = (valor, ops, accion) => `<div class="segmento segmento-ancho">${ops.map(([k, l]) => `<button type="button" class="${valor === k ? 'active' : ''}" aria-pressed="${valor === k}" onclick="${accion}(${jsArg(k)})">${l}</button>`).join('')}</div>`;
export const pastilla = (on, texto, accion, grave) => `<button type="button" class="ret-falla ${grave ? 'grave' : ''} ${on ? 'on' : ''}" aria-pressed="${on}" onclick="${accion}">${texto}</button>`;
export const area = (id, ph, valor, accion) => `<textarea id="${id}" rows="1" placeholder="${ph}" aria-label="${ph}" oninput="${accion}(this.value)">${escapeHtml(valor)}</textarea>`;
// Hoja con el equipo (o los equipos) arriba, las dos columnas y el botón (siempre a la vista en el celular)
export const ventana = ({ titulo, sub, cerrar, izq, der, boton, clase = '', tocarFuera = false }) => `<div class="modal-overlay" ${tocarFuera ? `onclick="if (event.target === this) ${cerrar}()"` : ''}><div class="ret ${clase}" role="dialog" aria-modal="true" aria-labelledby="ret-titulo">
    <div class="ret-cab"><div><h2 id="ret-titulo">${titulo}</h2><p>${escapeHtml(sub)}</p></div><button type="button" aria-label="Cerrar" onclick="${cerrar}()"><i class="ic ic-x"></i></button></div>
    <div class="ret-cols"><div class="ret-col">${izq}</div><div class="ret-col">${der}<div class="ret-pie">${boton}</div></div></div>
  </div></div>`;
export const datosEquipo = r => [r?.lugar, r?.caso, r?.serie ? `equipo ${r.serie}` : ''].filter(Boolean).join(', ');
// Las fallas de medición se guardan sin tildes (así están en los registros de siempre); en pantalla van con tildes
export const conTildes = x => x.replace('midio', 'midió').replace('vacio', 'vacío');
