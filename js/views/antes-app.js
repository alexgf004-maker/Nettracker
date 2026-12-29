// Lo que decían el MCI y el Control general de un caso que se trajo (ft.antes, domain/traer-casos.js): se ve completo en el
// caso FT y en el reclamo, para no volver a los Excel
import { escapeHtml } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const dma = f => String(f || '').split('-').reverse().join('/');
export function cajaAntes(antes) {
  if (!antes || !(antes.comentario || antes.trabajo || antes.solicitud)) return '';
  const p = (t, v) => (v ? `<p><b>${t}</b>${esc(v)}</p>` : '');
  return `<section class="eqf-caja antes-app"><div class="eqf-t">Antes de la app<span>${antes.fecha ? `MCI del ${dma(antes.fecha)}` : 'Control general'}</span></div>${p('Estado', antes.mci)}${p('Comentario', antes.comentario)}${p('Trabajo', antes.trabajo)}${p('Tipo de caso', antes.solicitud)}</section>`;
}
