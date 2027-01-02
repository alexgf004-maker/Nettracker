// Control de casos, "Mis pendientes" (propuesta elegida por el equipo): en qué etapa está cada caso y qué le falta, para
// contar cuántos informes hay por hacer, cuántos presupuestos faltan por recibir, cuántos cierres por mandar… La etapa sale
// del estado que ya se ve en la lista (el elegido a mano manda) y se afina con los pasos marcados. Un caso va en una sola,
// salvo la medición sin subir al sistema, que va además de la inspección o del informe: se puede hacer a la vez y no lo tapa.
// Funciones puras.
import { enInforme, estadoAutomatico, hechoAntes, memoHecho, TAREAS_CONTROL, tareaControl } from './control.js';
import { DIAS_RETIRO_RECLAMO } from './expedientes.js';
import { diasEntre, sumarDias } from './trabajo.js';

// de: 'toca' (lo hace el equipo) | 'espera' (lo debe alguien más). fija: se ve aunque esté en cero. aviso: el de plazosControl
// que le corresponde. falta: cómo se dice en la fila cuando el caso además está en otra
export const ETAPAS = [
  { k: 'instalar', de: 'toca', titulo: 'Equipos por instalar' },
  { k: 'retirar', de: 'toca', titulo: 'Equipos por retirar', aviso: 'retirar' },
  { k: 'subir', de: 'toca', titulo: 'Mediciones por subir', aviso: 'subida', falta: 'subir la medición' },
  { k: 'inspeccion', de: 'toca', titulo: 'Inspecciones por hacer', fija: true, aviso: 'inspeccion', falta: 'hacer la inspección' },
  { k: 'informe', de: 'toca', titulo: 'Informes por hacer', fija: true, aviso: 'informe', falta: 'hacer el informe' },
  { k: 'enviar', de: 'toca', titulo: 'Informes por enviar', aviso: 'informe', falta: 'enviar el informe' },
  { k: 'pedir', de: 'toca', titulo: 'Presupuestos por pedir' },
  { k: 'fne', de: 'toca', titulo: 'Por agregar al FNE', fija: true, aviso: 'construccion' },
  { k: 'remedir', de: 'toca', titulo: 'Remediciones por instalar' },
  { k: 'subirRem', de: 'toca', titulo: 'Remediciones por subir', fija: true },
  { k: 'cierre', de: 'toca', titulo: 'Cierres por mandar', fija: true },
  { k: 'midiendo', de: 'espera', titulo: 'Midiendo' },
  { k: 'delsur', de: 'espera', titulo: 'Informes por aprobar', fija: true },
  { k: 'ptto', de: 'espera', titulo: 'Presupuestos por recibir', fija: true, aviso: 'ptto' },
  { k: 'pttoAprob', de: 'espera', titulo: 'Presupuestos por aprobar' },
  { k: 'ejecucion', de: 'espera', titulo: 'Trabajos por ejecutar', fija: true, aviso: 'construccion' },
  { k: 'remidiendo', de: 'espera', titulo: 'Remidiendo' },
  { k: 'espera', de: 'espera', titulo: 'En espera' }, // el estado "Espera", puesto a mano o traído del Excel
];
const DE = Object.fromEntries(ETAPAS.map(e => [e.k, e]));

const f10 = f => String(f || '').slice(0, 10);
const dm = f => { const d = f10(f); return d ? `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}` : ''; };
const hace = (f, hoy) => { const n = diasEntre(f10(f), hoy); return n > 1 ? `, hace ${n} días` : n === 1 ? ', ayer' : n === 0 ? ', hoy' : ''; };

// La primera frase del comentario; si es muy corta ("Informe CE."), también la que sigue
const primeraFrase = t => { const l = String(t).trim().split(/\.\s+/); const s = l[0].length < 14 && l[1] ? `${l[0]}. ${l[1]}` : l[0]; return s.length > 90 ? `${s.slice(0, 90).replace(/\s\S*$/, '')}…` : s.replace(/\.$/, ''); };

// f: fila de filasControl, con f.ejecuta (quienEjecuta de domain/fne.js) si ya le toca. → [{ k, texto }], la primera es la suya
export function etapasDe(f, hoy) {
  const x = f.x; if (f.cerrado && !f.porCerrar) return [];
  const ft = x.ft || {}; const h = ft.solucion?.hitos || {};
  if (f.estado === 'Espera' && !f.porCerrar) { const auto = estadoAutomatico(x); return [{ k: 'espera', texto: auto === 'Espera' ? f.ultimo?.texto || 'Sin detalle' : `Iba por: ${DE[etapa({ ...f, estado: auto }, x, h, hoy).k].titulo.toLowerCase()}` }]; }
  const principal = etapa(f, x, h, hoy);
  const reclamo = x.tipo === 'reclamo' || x.tipo === 'reclamoDT'; const medida = reclamo ? !!x.retiro : !!x.inicio;
  const sinSubir = medida && !h.subida && !ft.sistema && !ft.antes && !enInforme(x) && ['inspeccion', 'informe', 'enviar'].includes(principal.k);
  return sinSubir ? [principal, { k: 'subir', texto: [x.retiro ? `Retirada el ${dm(x.retiro)}` : '', x.sinAnalizar ? 'falta analizarla' : ''].filter(Boolean).join(', ') || 'Sin subir al sistema' }] : [principal];
}

function etapa(f, x, h, hoy) {
  const ft = x.ft || {}; const rem = ft.remedicion || {}; const ri = x.remedicionInstalada; const hecho = k => !!h[k] || hechoAntes(x, k);
  const con = (k, si, no) => (h[k]?.fecha ? si(h[k].fecha) : no); const va = (k, texto) => ({ k, texto });
  const est = f.estado; const aMano = est !== estadoAutomatico(x) || ft.antes?.estado === est;
  // Sin la fecha del paso, lo último que dijo el MCI si el caso sigue donde estaba
  const mci = no => (ft.antes?.comentario && ft.antes.estado === est ? `Según el MCI: ${primeraFrase(ft.antes.comentario)}` : no);
  // Ya se normalizó: falta cargar la remedición o mandar el correo
  const cargar = () => va('subirRem', rem.fecha || ri?.fecha ? `Remedición del ${dm(rem.fecha || ri.fecha)}, salió DT` : 'La remedición salió DT'); const correo = () => va('cierre', con('remCargada', d => `Remedición cargada el ${dm(d)}`, 'Falta el correo de cierre'));
  if (f.porCerrar) return f.porCerrar === 'correoDT' ? correo() : cargar();
  if (est === 'Remedición DT') return hecho('remCargada') ? correo() : cargar();
  // DT con trabajos mandados: hacerlos, remedir y cerrar
  const t = x.tipo === 'reclamoDT' && x.informe ? x.trabajos : null;
  if (t?.pendientes?.length) return va('ejecucion', t.pendientes[0].texto);
  if (t && !t.rem) return va('remedir', 'Los trabajos ya están hechos');
  if (t && !t.terminado && x.area === 'CPT BT') return va('cierre', 'Falta el correo de cierre');
  // Remedición puesta, o que volvió a salir fuera de tolerancia
  if (rem.normalizado === false && (!ri || ri.codigo === rem.codigo)) return va('remedir', 'La remedición salió FT: hay que corregir y volver a medir');
  if (ri?.retirado) return va('subirRem', `${ri.codigo}, falta analizarla`);
  if (ri) return ri.fecha && sumarDias(f10(ri.fecha), DIAS_RETIRO_RECLAMO) <= hoy ? va('retirar', `Remedición ${ri.codigo}, en campo desde el ${dm(ri.fecha)}`) : va('remidiendo', `${ri.codigo}, en campo desde el ${dm(ri.fecha)}`);
  if (est === 'Remidiendo') return va('remidiendo', mci('Sin la remedición en la app'));
  if (est === 'Remedición FT (penalizado)') return va('remedir', 'La remedición salió FT: hay que corregir y volver a medir');
  if (est === 'A instalar') return va('instalar', x.recibido ? `Recibido el ${dm(x.recibido)}` : 'Sin fecha de recibido');
  if (est === 'Midiendo') {
    if (x.retiro) return va('subir', `Retirada el ${dm(x.retiro)}, falta la descarga del equipo`);
    const desde = x.inicio ? `En campo desde el ${dm(x.inicio)}` : 'En campo'; return va(x.retiroSugerido && x.retiroSugerido <= hoy ? 'retirar' : 'midiendo', desde);
  }
  if (est === 'Inspección') return va('inspeccion', x.retiro ? `Retirada el ${dm(x.retiro)}` : x.inicio ? `Medida desde el ${dm(x.inicio)}` : mci('Sin fecha de la medición'));
  if (est === 'Elaboración de informe') {
    if (x.tipo !== 'reclamoDT' && h.memoFirmado) return va('enviar', `Memo firmado el ${dm(h.memoFirmado.fecha)}, falta enviarlo`);
    if (x.memoHecho || memoHecho(ft.estudio?.memo, ft)) return va('enviar', x.tipo === 'reclamoDT' ? 'Memo hecho, falta entregar el informe' : 'Memo hecho, falta firmarlo y enviarlo');
    return va('informe', con('inspeccion', d => `Inspección hecha el ${dm(d)}`, mci('Inspección sin fecha registrada')));
  }
  if (est === 'Aprobación de informe DELSUR') { const d = x.tipo === 'reclamoDT' ? x.informe?.fecha : h.memoEnviado?.fecha; return va('delsur', d ? `Enviado el ${dm(d)}${hace(d, hoy)}` : mci('Sin fecha de envío')); }
  if (est === 'Aprobación de presupuesto') return va('pttoAprob', con('pttoRecibido', d => `Recibido el ${dm(d)}${hace(d, hoy)}`, mci('Sin fecha de recibido')));
  const q = f.ejecuta;
  if (est === 'Elaboración de PTTO') return aMano || hecho('pttoSolicitado') ? va('ptto', con('pttoSolicitado', d => `Pedido el ${dm(d)}${hace(d, hoy)}`, mci('Sin fecha de cuándo se pidió')))
    : va('pedir', con('memoAprobado', d => `Memo aprobado el ${dm(d)}`, 'El memo ya está aprobado'));
  // Ejecución: el FNE dice quién la debe
  if (hecho('ejecutado')) return va('remedir', con('ejecutado', d => `Trabajo ejecutado el ${dm(d)}`, 'El trabajo ya está ejecutado'));
  if (q?.quien === 'agregar') { const falta = q.texto.replace(/^Por agregar al FNE,? ?/, ''); return va('fne', falta ? falta.charAt(0).toUpperCase() + falta.slice(1) : 'Listo para agregarlo'); }
  if (q) return va('ejecucion', q.texto);
  return est === 'Avances de obra' || x.tipo === 'reclamoDT' ? va('ejecucion', mci('Sin fecha de ejecución')) : va('fne', mci('Falta agregarlo'));
}

// Los casos de cada etapa. → [{ ...ETAPAS, filas: [{ f, t, texto, tambien }], penal, por, tarde }]; t: como tareaControl, pero con
// lo que toca en esa etapa (y los 90 días, que siempre mandan)
const URGENCIAS = ['penal', 'riesgo', 'tarde', 'pronto', '']; const OTROS = new Set(TAREAS_CONTROL.map(t => t.k).filter(k => !['dia90', 'usuario'].includes(k)));
export function porEtapas(filas, hoy) {
  const m = Object.fromEntries(ETAPAS.map(e => [e.k, []]));
  filas.forEach(f => {
    const l = etapasDe(f, hoy);
    l.forEach(({ k, texto }) => {
      const t = tareaControl({ ...f, avisos: f.avisos.filter(a => !OTROS.has(a.k) || a.k === DE[k].aviso) });
      m[k].push({ f, t, texto, tambien: l.filter(o => o.k !== k).map(o => DE[o.k].falta) });
    });
  });
  const fecha = r => r.t.aviso?.fecha || r.f.x.limite || r.f.x.plazoInforme?.fecha || '9'; const u = r => URGENCIAS.indexOf(r.t.urgencia);
  return ETAPAS.map(e => { const l = m[e.k].sort((a, b) => u(a) - u(b) || fecha(a).localeCompare(fecha(b)) || a.f.x.codigo.localeCompare(b.f.x.codigo)); const pen = r => !!r.f.x.plazo?.penalizado || r.t.k === 'pasados';
    return { ...e, filas: l, penal: l.filter(pen).length, por: l.filter(r => r.t.urgencia === 'penal' && !pen(r)).length, tarde: l.filter(r => r.t.urgencia === 'tarde').length }; });
}
// La que se abre sola: la primera con casos, antes lo que le toca al equipo
export const etapaInicial = etapas => (etapas.find(e => e.de === 'toca' && e.filas.length) || etapas.find(e => e.filas.length))?.k || '';
