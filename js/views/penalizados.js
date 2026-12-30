// Control de casos, "Penalizados" (propuesta A): los que siguen subiendo, los que ya no y los que faltan confirmar
import { estadoControl } from '../domain/control.js';
import { DIAS_SOLUCION_FT, dolares } from '../domain/ft.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const casos = n => `${n} ${n === 1 ? 'caso' : 'casos'}`;

// p: penalizados() de domain/penalizados.js
export function renderPenalizados(p, hoy) {
  const dm = f => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}${f.slice(0, 4) === hoy.slice(0, 4) ? '' : `/${f.slice(0, 4)}`}`;
  const fila = (f, pie, duda) => `<button type="button" class="pen-f" data-codigo="${esc(f.x.codigo)}" onclick="abrirFT(${jsArg(f.x.clave)}, ${jsArg(f.x.id)})"><span class="pen-caso"><b>${esc(f.x.caso?.nombre || f.x.codigo)}</b><small>${esc(f.x.codigo)}<i class="en-cel">, venció&nbsp;el&nbsp;${dm(f.limite)}</i></small></span>
    <span class="en-pc">${esc(f.x.area)}</span><span class="en-pc">${dm(f.limite)}</span><span class="pen-por ${duda ? 'duda' : ''}">${esc(f.motivo)}</span><span class="en-pc">${esc(estadoControl(f.x))}</span>
    <span class="pen-m">${duda ? '' : f.monto ? `<b>${dolares(f.monto)}</b><small>${pie(f)}</small>` : `<small>${pie ? 'Falta la diaria' : 'No se compensa'}</small>`}</span></button>`;
  const grupo = (k, titulo, l, pie, duda) => {
    if (!l.length) return ''; const suma = l.reduce((s, f) => s + (f.monto || 0), 0);
    return `<section class="pen-g" data-grupo="${k}"><div class="pen-t"><b>${titulo}</b><span>${casos(l.length)}${suma ? `, ${dolares(suma)}` : ''}</span></div><div class="pen-cols en-pc"><span>Caso</span><span>Área</span><span>Venció</span><span>${duda ? 'Qué falta' : 'Por qué se penalizó'}</span><span>Estado</span><span>${duda ? '' : 'Compensación'}</span></div>${l.map(f => fila(f, pie, duda)).join('')}</section>`;
  };
  const notas = [p.sinDiaria && `${p.sinDiaria === 1 ? 'A 1 caso le' : `A ${p.sinDiaria} casos les`} falta la compensación diaria y no ${p.sinDiaria === 1 ? 'entra' : 'entran'} en el total: ábre${p.sinDiaria === 1 ? 'lo' : 'los'} para anotarla.`,
    p.dudas.length && 'Los que faltan confirmar no se cuentan arriba. Sube el TXT de su remedición para saber si se penalizaron.',
    p.sinPago.length && 'Hoy los reclamos no se compensan. Salen aquí porque pasaron del día 90.',
    p.n > p.sinPago.length && `La compensación es la diaria por los días desde la medición inicial. Se debe si el caso pasa del día ${DIAS_SOLUCION_FT} y sube hasta el día en que se coloca la remedición que sale DT.`].filter(Boolean);
  if (!p.n && !p.dudas.length) return '<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">Ningún caso se ha penalizado.</div></div>';
  return `<div class="pen"><div class="pen-res"><div class="${p.n ? 'r' : ''}"><b>${p.n}</b><small>${p.n === 1 ? 'penalizado' : 'penalizados'}</small></div><div><b>${dolares(p.total)}</b><small>compensación</small></div><div><b>${dolares(p.porDia)}</b><small>sube cada día</small></div></div>
    ${grupo('siguen', 'Siguen subiendo', p.siguen, f => `+ ${dolares(f.diaria)} por día`)}${grupo('fijos', 'Ya no suben', p.fijos, () => 'ya no sube')}${grupo('sinPago', 'Reclamos, sin compensación', p.sinPago)}${grupo('dudas', 'Por confirmar', p.dudas, null, true)}
    ${notas.map(n => `<p class="cft-nota">${n}</p>`).join('')}</div>`;
}
