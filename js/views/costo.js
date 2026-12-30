// Control de casos, "Costo": los casos por lo que cuesta esperar (domain/costo.js)
import { estadoControl, PLAZOS_CONTROL } from '../domain/control.js';
import { costoDeEsperar } from '../domain/costo.js';
import { DIAS_SOLUCION_FT, dolares } from '../domain/ft.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { listaFTVista } from './ft.js';

const esc = s => escapeHtml(s ?? ''); const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`; const nombre = x => x.caso?.nombre || x.codigo; const arg = x => `${jsArg(x.clave)}, ${jsArg(x.id)}`;

export function renderCosto() {
  const hoy = hoyLocal(); const c = costoDeEsperar(listaFTVista(hoy), hoy);
  const fila = ({ x, diaria, vencido, fija, dias: d, monto }) => `<button type="button" class="eqf-caja cos-f" data-codigo="${esc(x.codigo)}" onclick="abrirFT(${arg(x)})"><span class="cos-1"><b>${esc(nombre(x))}</b><b class="${vencido ? 'mal' : ''}">${dolares(monto)}</b></span>
    <span class="cos-2"><small>${esc(x.codigo)}</small><small>${fija ? 'ya no sube' : vencido ? `+ ${dolares(diaria)} por día` : 'si se vence'}</small></span><span class="cos-3"><span class="pil ${vencido ? 'roj' : d <= DIAS_SOLUCION_FT - PLAZOS_CONTROL.avisoDia ? 'man' : 'gris'}">${fija ? `Remedición DT el día ${x.plazo.dia}` : vencido ? `Vencido hace ${dias(d)}` : d ? `Vence en ${dias(d)}` : 'Vence hoy'}</span><small>${esc(estadoControl(x))}</small></span></button>`;
  const n = c.sinDato.length; const abierto = state.costoAnotar && n;
  const anotar = x => `<label class="cos-an"><span><b>${esc(nombre(x))}</b><small>${esc(x.codigo)}${x.vencido ? ', <em>vencido</em>' : ''}</small></span><span class="cos-in"><i>$</i><input id="cos-${esc(x.clave)}-${esc(x.id)}" inputmode="decimal" autocomplete="off" placeholder="0.00" aria-label="Compensación diaria de ${esc(x.codigo)}" onchange="setCompensacionFT(${arg(x)}, this.value)"></span></label>`;
  return `<div class="cft cos">${c.filas.length ? `<div class="prv-cab"><b>${dolares(c.total)}</b><span>${c.vencidos ? `acumulado en ${c.vencidos} ${c.vencidos === 1 ? 'caso vencido' : 'casos vencidos'}${c.porDia ? `. Sube ${dolares(c.porDia)} cada día` : ''}` : 'acumulado: ningún caso vencido'}${c.vencidosSinDato ? `. Falta anotar ${c.vencidosSinDato === 1 ? 'otro vencido' : `otros ${c.vencidosSinDato} vencidos`}` : ''}</span></div>` : ''}
    ${!c.filas.length && !n ? `<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">${c.sinPago ? 'Ningún caso abierto lleva compensación.' : 'No hay casos FT abiertos.'}</div></div>` : ''}
    ${n ? `<section class="eqf-caja cos-sin"><div class="cos-1"><span>${n} ${n === 1 ? 'caso' : 'casos'} sin la compensación diaria anotada</span><button type="button" class="eqf-link" aria-expanded="${!!abierto}" onclick="anotarCosto()">${abierto ? 'Listo' : 'Anotar'}</button></div>${abierto ? `<div class="cos-lista">${c.sinDato.map(anotar).join('')}</div>` : ''}</section>` : ''}
    <div class="cos-filas">${c.filas.map(fila).join('')}</div>
    ${c.filas.length ? `<p class="cft-nota">La compensación diaria informada por los días desde la medición inicial. Se debe si el caso llega al día ${DIAS_SOLUCION_FT} y sigue subiendo hasta el día en que se coloca la remedición que sale DT.</p>` : ''}${c.sinPago ? `<p class="cft-nota">Hoy los reclamos no se compensan: ${c.sinPago === 1 ? 'hay 1 abierto que no sale' : `hay ${c.sinPago} abiertos que no salen`} aquí.</p>` : ''}</div>`;
}
