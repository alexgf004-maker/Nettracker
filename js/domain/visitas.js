// Para visitar: los casos con la inspección pendiente (los mismos que el Control de casos tiene en "Inspección"), con lo
// que se ocupa en el sitio, y lo que hay que tener guardado en el teléfono para abrirlos sin señal. Funciones puras.
import { estadoControl, reclamosControl } from './control.js';
import { listaExpedientes, medicionesExpediente, todosFT } from './expedientes.js';
import { DIAS_SOLUCION_FT, gpsFT, instalacionFT } from './ft.js';
import { diasEntre, DIAS_INSPECCION_RECLAMO, sumarDias } from './trabajo.js';

// Casos abiertos, FT o no, con la forma del Control de casos
export const casosAbiertos = ({ campanas, reclamos, records }, hoy) => [...todosFT(campanas, reclamos, records, hoy), ...reclamosControl(listaExpedientes(reclamos, records, hoy), hoy)]
  .filter(x => !x.cerrado && estadoControl(x) !== 'Finalizado');

// Primero los que tienen fecha para la inspección (reclamos: 9 días desde el retiro) y luego los de campaña, por su día 90
export function casosPorVisitar(datos, hoy, area = '') {
  return casosAbiertos(datos, hoy).filter(x => (!area || x.area === area) && estadoControl(x) === 'Inspección').map(x => {
    const reclamo = x.tipo !== 'campana'; const de = reclamo ? datos.reclamos?.[x.id] || {} : x.caso; const inst = x.tipo === 'reclamoDT' ? x.inst : instalacionFT(x, datos.records);
    const limite = x.plazoInforme?.k === 'inspeccion' ? x.plazoInforme.fecha : reclamo && x.retiro ? sumarDias(x.retiro, DIAS_INSPECCION_RECLAMO) : null;
    return { x, tipo: reclamo ? 'reclamo' : 'campana', clave: x.clave, id: x.id, codigo: x.codigo, nombre: de.nombre || '', direccion: de.direccion || de.direccionEnte || inst?.lugar || '', area: x.area, de, inst,
      limite, faltan: limite ? diasEntre(hoy, limite) : null, dia: x.dias ?? null, gps: gpsFT(x.tipo === 'reclamoDT' ? { ...x, tipo: 'reclamo', instId: inst?.id } : x, datos.records, datos.reclamos) };
  }).sort((a, b) => (a.limite || '9').localeCompare(b.limite || '9') || (b.dia ?? -1) - (a.dia ?? -1));
}
// { texto, tono: 'penal' | 'tarde' | '' } para la derecha de la fila. Rojo solo si ya se penaliza (pasó el día 90)
export function cuandoVisitar(v) {
  if (v.dia !== null && v.dia > DIAS_SOLUCION_FT) return { texto: `Día ${v.dia} de ${DIAS_SOLUCION_FT}`, tono: 'penal' };
  if (v.faltan === null) return { texto: v.dia !== null ? `Día ${v.dia} de ${DIAS_SOLUCION_FT}` : '', tono: '' };
  if (v.faltan < 0) return { texto: 'Atrasada', tono: 'tarde' };
  return { texto: v.faltan === 0 ? 'Hoy' : v.faltan === 1 ? 'Mañana' : `En ${v.faltan} días`, tono: '' };
}

// Dónde está la medición del caso en la base: { ruta, marca }. La marca cambia cuando cambia lo guardado allá
export function medicionDe(v) {
  if (v.tipo === 'campana') return v.x.caso.resultado?.graficas ? { ruta: `series/${v.clave}/${v.id}`, marca: marcaCampana(v.x.caso) } : null;
  return v.inst?.analisisReclamo?.archivos?.tension ? { ruta: `archivosReclamo/${v.inst.id}`, marca: marcaReclamo(v.inst) } : null;
}
const marcaCampana = c => [c.resultado?.fecha, c.resultado?.febNoPer, c.resultado?.analisis?.registros].join('|');
const marcaReclamo = r => JSON.stringify([r.analisisReclamo, r.analisisParcial].map(a => a && [a.fecha, a.archivos, a.resultado?.tension?.febNoPer]));

// Todo lo que se guarda para trabajar sin señal, además de lo que la app ya trae al abrir: mediciones, TXT del estudio,
// remediciones y dibujos de los casos abiertos. Map ruta → marca
export function paraElTelefono({ campanas, reclamos, records, dibujos }, hoy) {
  const m = new Map(); const inst = new Map((records || []).map(r => [r.id, r]));
  const deInst = r => { if (r && (r.analisisReclamo?.archivos || r.analisisParcial?.archivos)) m.set(`archivosReclamo/${r.id}`, marcaReclamo(r)); };
  casosAbiertos({ campanas, reclamos, records }, hoy).forEach(x => {
    const reclamo = x.tipo !== 'campana'; const e = reclamo ? { ...(reclamos?.[x.id] || {}), id: x.id } : null;
    if (reclamo) medicionesExpediente(e, records, hoy).forEach(k => { deInst(k.inst); k.puntos.forEach(p => deInst(p.inst)); });
    else if (x.caso.resultado?.graficas) m.set(`series/${x.clave}/${x.id}`, marcaCampana(x.caso));
    const rem = x.ft?.remedicion; if (rem?.analisis && !rem.instId) m.set(`archivosRemedicion/${x.clave}/${x.id}`, [rem.fecha || '', rem.codigo || '', ...Object.entries(x.ft.remediciones || {}).map(([c, r]) => `${c} ${r.analisis?.fecha || ''}`)].join('|')); else if (rem?.instId) deInst(inst.get(rem.instId));
    const est = (reclamo ? e.estudio : x.ft?.estudio) || {};
    Object.entries(est.puntos || {}).forEach(([pid, p]) => { if (p?.instId) deInst(inst.get(p.instId)); else if (p?.archivo) m.set(`archivosEstudio/${reclamo ? 'reclamo' : x.clave}/${x.id}/${pid}`, String(p.archivo)); });
    const dib = est.memo?.dibujo?.id || est.dibujo?.id; if (dib && dibujos?.[dib]) m.set(`dibujosDatos/${dib}`, JSON.stringify(dibujos[dib].editado || dibujos[dib].creado || ''));
  });
  return m;
}
