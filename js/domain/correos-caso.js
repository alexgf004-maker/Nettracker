// Correos de un caso FT después del aviso: Resumen punto medido, memo a CPT DELSUR, solicitud de presupuesto y de ejecución,
// cierre (DT) y los recordatorios de lo que se está esperando. El de cierre lleva el Resumen punto medido de la remedición y
// también cierra los reclamos DT a los que se mandaron trabajos. Textos propuestos por Claude con el tono del correo de aviso
// del equipo; se corrigen en la ventana antes de copiarlos. La app no envía nada: los destinatarios los pone quien lo
// envía. Lo que no se sabe sale entre paréntesis. Funciones puras.
import { PLAZOS_CONTROL } from './control.js';
import { diasEntre, sumarDias } from './trabajo.js';

const dma = f => String(f || '').slice(0, 10).split('-').reverse().join('/');
const pct = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '(escribir el porcentaje)' : `${Number(v).toFixed(2)}%`);
const minuscula = t => t.charAt(0).toLowerCase() + t.slice(1);
export const MEMO_FALTA = '(escribir el número del memo)';

// Los que se envían al hacer el paso y los que recuerdan un paso que se espera (desde: el paso que se envió antes)
export const CORREOS_PASO = {
  resumen: { titulo: 'Resumen punto medido' }, memoEnviado: { titulo: 'Memo a CPT DELSUR' }, pttoSolicitado: { titulo: 'Solicitud de presupuesto' },
  ejecSolicitada: { titulo: 'Solicitud de ejecución' }, correoDT: { titulo: 'Cierre del caso' },
  memoAprobado: { titulo: 'Recordatorio: aprobación del memo', desde: 'memoEnviado' }, pttoRecibido: { titulo: 'Recordatorio: presupuesto', desde: 'pttoSolicitado' },
  pttoAprobado: { titulo: 'Recordatorio: aprobación del presupuesto', desde: 'pttoRecibido' }, ejecConfirmada: { titulo: 'Recordatorio: fecha de ejecución', desde: 'ejecSolicitada' },
};
export const esRecordatorio = k => !!CORREOS_PASO[k]?.desde;

// d: { codigo, nombre, nc, direccion, medidor, ds, alimentador, febNoPer, inicio, limite, hoy, memo, ri, hitos, remedicion: { codigo, febNoPer },
//   trabajos (reclamo DT): { motivo, fechas }, firma }
export function correoDePaso(k, d) {
  const h = d.hitos || {}; const f = p => (h[p]?.fecha ? dma(h[p].fecha) : ''); const memo = d.memo || MEMO_FALTA; const caso = `el caso ${d.codigo}`; const el = p => (f(p) ? ` el ${f(p)}` : '');
  const vence = d.limite && !d.aTiempo ? `El plazo de 90 días del caso ${d.hoy > d.limite ? 'venció' : 'vence'} el ${dma(d.limite)}.` : '';
  // Día 82: a más tardar para ejecutar. Pasado, ya no se pide para esa fecha
  const tope = d.inicio ? sumarDias(d.inicio, PLAZOS_CONTROL.diaEjecucion) : ''; const ejecutar = tope && d.hoy <= tope ? `Los trabajos deben quedar ejecutados a más tardar el ${dma(tope)}.` : '';
  const plazo = [vence, ejecutar].filter(Boolean).join(' '); const desde = CORREOS_PASO[k]?.desde; const dias = desde && h[desde]?.fecha ? diasEntre(h[desde].fecha.slice(0, 10), d.hoy) : 0;
  const dt = d.trabajos; const fechas = [...new Set((dt ? dt.fechas : [h.ejecutado?.fecha]).filter(Boolean))].sort().map(dma);
  const hechos = fechas.length > 1 ? `entre el ${fechas[0]} y el ${fechas.at(-1)}` : fechas.length ? `el ${fechas[0]}` : '';
  const van = dias > 0 ? ` (${dias} ${dias === 1 ? 'día' : 'días'})` : ''; const ppto = d.ri ? ` ${d.ri}` : ''; const rem = d.remedicion || {};
  const T = {
    resumen: [`Resumen punto medido, caso ${d.codigo}`, [`Adjunto el Resumen punto medido de la medición ${d.codigo}, que se encuentra fuera de tolerancia con un FebNoPer de ${pct(d.febNoPer)}.`]],
    memoEnviado: [`Memo ${memo}, caso ${d.codigo}`, [`Adjunto el memo ${memo} de${caso.slice(1)}, con el análisis y la propuesta de solución, para su revisión y aprobación.`, vence]],
    pttoSolicitado: [`Solicitud de presupuesto, caso ${d.codigo}`, [`Solicito su apoyo con el presupuesto de los trabajos propuestos en el memo ${memo}, que adjunto, para ${caso}.`, plazo]],
    ejecSolicitada: [`Solicitud de ejecución, caso ${d.codigo}`, [`Solicito la ejecución de los trabajos propuestos en el memo ${memo}, que adjunto, para ${caso}.${f('pttoAprobado') ? ` El presupuesto${ppto} fue aprobado${el('pttoAprobado')}.` : ''}`, [plazo, 'Agradezco confirmar la fecha programada.'].filter(Boolean).join(' ')]],
    correoDT: [`Cierre del caso ${d.codigo}, dentro de tolerancia`, [`Les informo que la remedición ${rem.codigo || '(escribir el código)'} se encuentra dentro de tolerancia, con un FebNoPer de ${pct(rem.febNoPer)}. La medición inicial ${d.codigo} ${dt ? `también resultó dentro de tolerancia, con ${pct(d.febNoPer)}, y se mandaron trabajos${dt.motivo ? ` por ${minuscula(dt.motivo)}` : ''}` : `había resultado fuera de tolerancia con ${pct(d.febNoPer)}`}.`,
      `${hechos ? `Los trabajos se ejecutaron ${hechos}. ` : ''}Adjunto el Resumen punto medido de la remedición.`]],
    memoAprobado: [`Seguimiento del memo ${memo}, caso ${d.codigo}`, [`Quisiera consultar el estado de aprobación del memo ${memo} de${caso.slice(1)}, enviado${el('memoEnviado')}${van}.`, vence]],
    pttoRecibido: [`Seguimiento del presupuesto, caso ${d.codigo}`, [`Quisiera consultar el estado del presupuesto${ppto} de${caso.slice(1)}, solicitado${el('pttoSolicitado')}${van}.`, plazo]],
    pttoAprobado: [`Seguimiento de la aprobación del presupuesto, caso ${d.codigo}`, [`Quisiera consultar el estado de aprobación del presupuesto${ppto} de${caso.slice(1)}, recibido${el('pttoRecibido')}${van}.`, plazo]],
    ejecConfirmada: [`Seguimiento de la ejecución, caso ${d.codigo}`, [`Quisiera consultar la fecha programada de los trabajos de${caso.slice(1)}, solicitados${el('ejecSolicitada')}${van}.`, plazo]],
  }[k];
  if (!T) return null;
  const datos = [['Caso', d.codigo], ['Usuario', d.nombre], ['NC', d.nc], ['Medidor', d.medidor], ['Dirección', d.direccion], ['Transformador', d.ds], ['Alimentador', d.alimentador]].filter(([, v]) => String(v || '').trim());
  return { asunto: T[0], texto: ['Buenos días estimados.', ...T[1].filter(Boolean)].join('\n\n'), datos, firma: d.firma || '' };
}

export const textoCorreoPaso = c => [c.texto, '', ...c.datos.map(([k, v]) => `${k}: ${v}`), '', 'Saludos.', ...(c.firma ? ['Att:', c.firma] : [])].join('\n');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function htmlCorreoPaso(c) {
  const td = 'border:1px solid #8eaadb;padding:4px 10px;font:13px Calibri,Arial,sans-serif;text-align:left';
  return `<div style="font:14px Calibri,Arial,sans-serif;color:#1f2937">${esc(c.texto).split(/\n+/).filter(Boolean).map(x => `<p style="margin:0 0 8px">${x}</p>`).join('')}
    <table style="border-collapse:collapse;margin:12px 0">${c.datos.map(([k, v]) => `<tr><td style="${td};background:#1f3864;color:#fff;font-weight:bold">${esc(k)}</td><td style="${td}">${esc(v)}</td></tr>`).join('')}</table>
    <p style="margin:12px 0 0">Saludos.</p>${c.firma ? `<p style="margin:4px 0 0">Att:<br>${esc(c.firma)}</p>` : ''}</div>`;
}
