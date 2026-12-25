// Ventana "Solicitud del alimentador" (se construyó la propuesta recomendada, "memo de solicitud", de tres): lo que va en el
// Word, para revisarlo antes de bajarlo (actions/solicitud-alim.js)
import { alimentadorRed } from '../actions/solicitud-alim.js';
import { solicitudAlimentador } from '../domain/solicitud-alim.js';
import { state } from '../state.js';
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const seguido = t => (/^TAP/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
// Renglones que ocupa un texto en el campo, para que se lea completo sin deslizar
const renglones = (t, min) => Math.min(14, Math.max(min, String(t).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0)));

export function renderSolicitudAlim() {
  const f = state.solicitudAlim; const a = alimentadorRed(f.k); if (!a) return ''; const s = solicitudAlimentador(a); const nc = s.conocidos.length;
  const linea = (k, t, extra = '') => `<label class="cft-campo"><span>${t}</span><input id="sol-${k}" value="${esc(f[k])}" autocomplete="off" oninput="setSolicitud('${k}', this.value)" ${extra}></label>`;
  const largo = (k, t, min) => `<label class="cft-campo"><span>${t}</span><textarea id="sol-${k}" rows="${renglones(f[k], min)}" oninput="setSolicitud('${k}', this.value)">${esc(f[k])}</textarea></label>`;
  const marca = (k, t, sub) => `<label class="sol-marca"><input type="checkbox" ${f[k] ? 'checked' : ''} onchange="setSolicitud('${k}', this.checked)"><span>${t}<small>${esc(sub)}</small></span></label>`;
  const sinAnotar = s.filas.some(x => x[2] === 'Sin anotar' || x[3] === 'Sin anotar');
  return `<div class="modal-overlay"><div class="modal hoja cft sol" role="dialog" aria-label="Solicitud del alimentador ${esc(f.k)}"><div class="modal-head"><div><div class="modal-titulo">Solicitud del alimentador ${esc(f.k)}</div><div class="page-sub">Escrita con lo que hay en el historial. Corrige lo que haga falta antes de bajarla.</div></div><button class="modal-cerrar" onclick="cerrarSolicitud()" title="Cerrar">✕</button></div>
    <div class="sol-dos"><div class="cft-form">${linea('para', 'Para', 'placeholder="Unidad que la recibe" list="sol-unidades"')}<datalist id="sol-unidades"><option value="UNIDAD DE CALIDAD DELSUR"></option></datalist>${largo('asunto', 'Asunto', 1)}${largo('texto', 'Texto', 3)}${largo('solicita', 'Se solicita, una cosa por renglón', 3)}</div>
    <div class="cft-form">${s.filas.length ? `<div class="cft-campo"><span>Tabla de transformadores</span><div class="sol-tabla">${s.filas.map(([t, c, hizo, falta]) => `<div><b>${esc(t)}</b><em>${esc(c)}</em><small>Se hizo: ${esc(seguido(hizo))}. Falta: ${esc(seguido(falta))}.</small></div>`).join('')}</div>${sinAnotar ? '<small class="cft-nota">Lo que dice "sin anotar" se llena en cada caso, en "¿El trabajo resolvió el problema?".</small>' : ''}</div>` : ''}
      ${nc ? marca('conocidos', nc === 1 ? 'Incluir el problema conocido' : `Incluir los ${nc} problemas conocidos`, s.conocidos.join(' ')) : ''}
      ${marca('anotar', `Anotar en el ${esc(f.k)} que se solicitó`, 'Sale como aviso en sus casos nuevos hasta marcarlo como resuelto.')}
      <details class="sol-mas" ${f.mas ? 'open' : ''} ontoggle="setSolicitud('mas', this.open)"><summary>Número de memo, área y firmas</summary><div>${linea('numero', 'Número de memo, si lleva')}${linea('de', 'De')}${linea('elaboro', 'Elaboró')}${linea('reviso', 'Revisó', 'placeholder="Quién la revisa"')}</div></details>
      <button type="button" class="inst-prim" onclick="descargarSolicitud()">Descargar en Word</button><button type="button" class="inst-prim sec" onclick="cerrarSolicitud()">Cancelar</button></div></div></div></div>`;
}
