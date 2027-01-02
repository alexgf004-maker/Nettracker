// Línea de vida de un caso FT (diseño elegido por el equipo): todos sus pasos en orden, desde la medición hasta el
// correo de cierre, con fecha, quién y día del plazo; las notas de la bitácora van intercaladas por fecha. De aquí sale
// también lo que sigue y los pasos que quedaron sin registrar aunque el caso ya avanzó. Funciones puras.
import { aConstruccion, pasaAlFNE, bitacoraControl, enInforme, hechoAntes, HITOS_CIERRE, hitosAplican, pasoSuperado, PLAZOS_CONTROL, trabajoCaso } from './control.js';
import { analisisDeReclamo, llevaAviso, llevaResumen } from './ft.js';
import { diasEntre, sumarDias } from './trabajo.js';

const EJECUCION = new Set(['ejecSolicitada', 'ejecConfirmada', 'ejecutado']);
// Lo que dice el botón de cada paso de la solución y del cierre
const BOTON = {
  inspeccion: 'Marcar inspección realizada', memoFirmado: 'Marcar memo firmado', memoEnviado: 'Marcar memo enviado', memoAprobado: 'Marcar memo aprobado',
  pttoSolicitado: 'Marcar presupuesto solicitado', pttoRecibido: 'Marcar presupuesto recibido', pttoAprobado: 'Marcar presupuesto aprobado',
  ejecSolicitada: 'Marcar agregado al FNE', ejecConfirmada: 'Guardar fecha de ejecución', ejecutado: 'Marcar trabajo ejecutado',
  remCargada: 'Marcar remedición cargada', correoDT: 'Marcar correo de cierre enviado',
  sistema: 'Marcar caso subido al sistema', resumen: 'Marcar Resumen punto medido enviado', fotos: 'Marcar fotos subidas a MEMOS', aviso: 'Marcar aviso enviado por correo',
};
// Cómo se dice el paso cuando es lo que sigue (como tarea, para que no parezca ya hecho)
const TAREA = {
  inspeccion: 'Hacer la inspección', memoFirmado: 'Firmar el memo', memoEnviado: 'Enviar el memo a CPT DELSUR', memoAprobado: 'Aprobación del memo por CPT DELSUR',
  pttoSolicitado: 'Solicitar el presupuesto a INNOVA', pttoRecibido: 'Recibir el presupuesto de INNOVA', pttoAprobado: 'Aprobación del presupuesto por DELSUR',
  ejecSolicitada: 'Agregar al FNE', ejecConfirmada: 'Confirmar la fecha de ejecución', ejecutado: 'Ejecutar el trabajo',
  remCargada: 'Cargar la remedición al sistema CPT DELSUR', correoDT: 'Enviar el correo de cierre (DT)',
};
const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`;
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const junta = (...t) => t.filter(Boolean).join(', ');
// Código de la remedición: el mismo caso con el número de medición siguiente (CR1… → CR2…, RE1… → RE2…)
// Reclamos: el resultado de su última remedición analizada, el guardado en el expediente
const deRE = x => {
  if (x.tipo !== 'reclamo' || !x.remediciones?.length) return '';
  const a = [...x.remediciones].reverse().map(analisisDeReclamo).find(Boolean);
  return !a ? ', falta analizarla' : a.febNoPer === null || !a.tolerancia ? '' : `, FebNoPer ${a.febNoPer.toFixed(2)} %, ${a.tolerancia} de tolerancia`;
};
export const codigoSiguiente = c => { const m = /^([A-Z]{2})(\d)(.*)$/.exec(String(c || '').trim()); return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : ''; };

// x: caso de todosFT; inst: su instalación (o null); memo: código del memo; analizado: fecha en que se analizó
export function lineaCaso(x, hoy, { inst = null, memo = '', analizado = null } = {}) {
  const ft = x.ft || {}; const sol = { ...ft.solucion, trabajo: trabajoCaso(x) }; const h = sol.hitos || {}; const rem = ft.remedicion || {}; const ri = x.remedicionInstalada;
  const dia = f => (f && x.inicio && f >= x.inicio ? diasEntre(x.inicio, f) : null);
  const limite = f => (f ? { fecha: f, vencido: hoy > f } : null);
  const lleva = desde => (desde ? `Lleva ${dias(diasEntre(desde, hoy))} esperando` : '');
  const tardo = (de, a) => (de && a && a >= de ? `tardó ${dias(diasEntre(de, a))}` : '');

  // Medición inicial
  const medicion = [{ k: 'instalada', clase: 'fijo', titulo: x.externo ? 'Medición inicial (antes de la app)' : 'Medición inicial instalada', fecha: x.inicio, hecho: !!x.inicio,
    detalle: x.inicioTXT ? 'Según el TXT, sin instalación registrada' : inst?.serie ? `Equipo ${inst.serie}` : '' }];
  if (inst) medicion.push({ k: 'retirada', clase: 'fijo', titulo: 'Retirada', fecha: inst.retirado ? inst.fechaRetiroReal || inst.fechaRetiro : null, hecho: !!inst.retirado, detalle: inst.retirado ? inst.retiradoPor || inst.areaInstalacion || '' : 'Todavía en campo' });
  const feb = x.caso?.resultado?.febNoPer;
  medicion.push({ k: 'resultado', clase: 'fijo', titulo: `Fuera de tolerancia${feb === undefined || feb === '' || feb === null ? '' : `, ${feb} %`}`, fecha: analizado, hecho: true, mal: true, detalle: '' });

  // Pasos con fecha y quién que se guardan en ft/{paso}
  // Los de un caso traído del MCI se hicieron antes de la app (las fotos, si ya iba por la remedición)
  const antes = k => !ft[k] && !!ft.antes && (k !== 'fotos' || hechoAntes(x, 'remedicion'));
  const paso = (k, titulo, falta, mas = {}) => ({ k, clase: 'paso', titulo, falta, boton: BOTON[k], fecha: ft[k]?.fecha || null, por: ft[k]?.por || '', hecho: !!ft[k], sin: antes(k), antes: antes(k), detalle: antes(k) ? 'Antes de la app' : ft[k]?.por || '', ...mas });
  const reclamo = x.tipo === 'reclamo';
  const registro = [
    ...(llevaAviso(x) ? [paso('aviso', 'Aviso a DELSUR', 'Avisar a DELSUR por correo')] : []),
    paso('sistema', 'Caso subido al sistema', 'Subir el caso al sistema', !ft.sistema && !ft.antes && enInforme(x) ? { sin: true, detalle: 'Sin registrar' } : reclamo && x.retiro ? { limite: limite(sumarDias(x.retiro, PLAZOS_CONTROL.subidaReclamo)) } : {}),
    ...(llevaResumen(x) ? [paso('resumen', 'Resumen punto medido enviado', 'Enviar por correo el Resumen punto medido')] : []),
  ];

  // Pasos de la solución y del cierre (ft/solucion/hitos)
  const f = k => h[k]?.fecha || null;
  const detalleHito = { memoFirmado: () => (memo ? `memo ${memo}` : ''), memoAprobado: () => tardo(f('memoEnviado'), f('memoAprobado')), pttoSolicitado: () => (sol.ri ? `RI ${sol.ri}` : ''),
    pttoRecibido: () => tardo(f('pttoSolicitado'), f('pttoRecibido')), ejecSolicitada: () => (aConstruccion(sol) && sol.fne ? `en el FNE desde el ${dm(sol.fne.fecha)}` : ''), ejecConfirmada: () => (h.ejecConfirmada?.programada ? `programada para el ${dm(h.ejecConfirmada.programada)}` : '') };
  const espera = { memoAprobado: 'memoEnviado', pttoRecibido: 'pttoSolicitado', pttoAprobado: 'pttoRecibido', ejecConfirmada: 'ejecSolicitada' };
  const limiteHito = { ejecutado: () => (x.inicio ? sumarDias(x.inicio, PLAZOS_CONTROL.diaEjecucion) : null), inspeccion: () => (reclamo && x.retiro ? sumarDias(x.retiro, PLAZOS_CONTROL.inspeccionReclamo) : null) };
  const hito = hh => {
    const pasa = hh.k === 'ejecSolicitada' && pasaAlFNE(x); const v = pasa ? null : h[hh.k]; const sin = !v && !pasa && pasoSuperado(x, hh.k); // se pidió a Construcción, pero falta agregarlo al FNE
    return { k: hh.k, clase: 'hito', titulo: hh.k === 'ejecSolicitada' && !pasa && (aConstruccion(sol) || sin) ? `Ejecución solicitada${sin ? '' : ' a INNOVA Construcción'}` : hh.corto || hh.label, falta: TAREA[hh.k], boton: BOTON[hh.k], fecha: v?.fecha || null, por: v?.por || '', programada: hh.programada ? v?.programada || '' : undefined, hecho: !!v, sin, antes: sin && hechoAntes(x, hh.k),
      detalle: pasa ? `Se había pedido a INNOVA Construcción${h[hh.k]?.fecha ? ` el ${dm(h[hh.k].fecha)}` : ''}` : v ? junta(v.por, detalleHito[hh.k]?.()) : sin ? (hechoAntes(x, hh.k) ? 'Antes de la app' : 'Sin registrar') : lleva(hh.k === 'ejecConfirmada' && sol.fne ? sol.fne.fecha : f(espera[hh.k])), limite: v || sin ? null : limite(limiteHito[hh.k]?.()) };
  };
  const hitos = hitosAplican(sol.trabajo);
  const solucion = hitos.filter(hh => !EJECUCION.has(hh.k)).map(hito);
  // Con el memo aprobado se decide si el trabajo necesita presupuesto (trabajo: 'mayor' = sí, agrega sus tres pasos; 'menor' = no)
  solucion.splice(solucion.findIndex(p => p.k === 'memoAprobado') + 1, 0, { k: 'presupuesto', clase: 'presupuesto', titulo: '¿Necesita presupuesto?', falta: '¿Necesita presupuesto?', fecha: null, hecho: !!sol.trabajo,
    sin: !sol.trabajo && (!!h.pttoSolicitado || pasoSuperado(x, 'pttoSolicitado')), detalle: { mayor: 'Sí', menor: 'No' }[sol.trabajo] || '' });
  // Un trabajo menor no lleva presupuesto sino una RI, que genera el equipo y va en el FNE
  const numRI = String(sol.ri || '').trim();
  if (sol.trabajo === 'menor' && (numRI || pasaAlFNE(x) || !(h.ejecSolicitada || pasoSuperado(x, 'ejecSolicitada')))) solucion.splice(solucion.findIndex(p => p.k === 'presupuesto') + 1, 0,
    { k: 'ri', clase: 'ri', titulo: numRI ? 'RI generada' : 'Generar la RI', falta: 'Generar la RI', fecha: (numRI && sol.riFecha) || null, hecho: !!numRI, detalle: numRI });
  const ejecucion = hitos.filter(hh => EJECUCION.has(hh.k)).map(hito);

  // Remedición y cierre
  const codigoRem = (ft.remediciones && rem.codigo) || ri?.codigo || rem.codigo || codigoSiguiente(x.codigo);
  const a = rem.analisis; const conRem = !!ri || !!rem.fecha;
  const cierre = [
    paso('fotos', 'Fotos de los trabajos en MEMOS', ri ? 'Tomar fotos de los trabajos y subirlas a MEMOS' : 'Antes de remedir: fotos de los trabajos a MEMOS'),
    { k: 'remedicion', clase: 'rem', titulo: `Remedición ${codigoRem}`.trim(), falta: 'Programar la remedición', fecha: (ft.remediciones && rem.fecha) || ri?.fecha || rem.fecha || null, hecho: conRem, sin: !conRem && hechoAntes(x, 'remedicion'), antes: true, detalle: ri ? (ri.retirado ? `Retirada${deRE(x)}` : 'En campo') : conRem ? '' : hechoAntes(x, 'remedicion') ? 'Antes de la app' : 'Se detecta al instalarla', limite: conRem || hechoAntes(x, 'remedicion') ? null : limite(x.limite) },
    { k: 'normalizado', clase: 'rem', titulo: rem.normalizado === true ? 'Se normalizó' : rem.normalizado === false ? 'No se normalizó' : '¿Se normalizó?', falta: ri?.retirado ? 'Revisar la remedición: ¿se normalizó?' : ri ? 'Remedición en campo' : 'Confirmar si se normalizó', fecha: null, hecho: rem.normalizado === true, mal: rem.normalizado === false,
      detalle: junta(rem.registradoPor, a?.febNoPer !== undefined && a?.febNoPer !== null ? `FebNoPer ${a.febNoPer} %` : '') },
    ...HITOS_CIERRE.map(hito),
  ];

  const etapas = [{ k: 'medicion', titulo: 'Medición', pasos: medicion }, { k: 'registro', titulo: llevaAviso(x) ? 'Aviso' : 'Registro en el sistema', pasos: registro },
    { k: 'solucion', titulo: 'Solución', pasos: solucion }, { k: 'ejecucion', titulo: 'Ejecución', pasos: ejecucion }, { k: 'cierre', titulo: 'Remedición y cierre', pasos: cierre }];
  const todos = etapas.flatMap(e => e.pasos);
  todos.forEach(p => { p.dia = p.hecho ? dia(p.fecha) : null; if (p.hecho) p.limite = null; });

  // Lo que sigue: el primer paso que falta y que el caso no haya dejado atrás; cerrado, solo quedan los del cierre
  const cerrado = x.cerrado || rem.normalizado === true;
  const sigue = (cerrado ? cierre.filter(p => p.clase === 'hito') : todos).find(p => !p.hecho && !p.sin && p.clase !== 'fijo' && !(h.correoDT && p.clase === 'hito')) || null;
  if (sigue) {
    sigue.actual = true;
    // Explicación corta para el Inicio, las tarjetas y el caso
    sigue.ayuda = { aviso: 'Lo antes posible', resumen: 'Es la gráfica que genera el sistema al subir el caso', presupuesto: 'Una poda con balanceo sí lleva; un cambio de TAP no', ri: 'No lleva presupuesto: con la RI entra al FNE',
      fotos: ri ? `La remedición ${ri.codigo} ya está ${ri.retirado ? 'retirada' : 'en campo'}` : 'Lo que se hizo para mejorar el voltaje' }[sigue.k] || (sigue.clase === 'rem' && ri ? `${ri.codigo} desde el ${dm(ri.fecha)}` : sigue.detalle);
    sigue.urgente = sigue.k === 'fotos' && !!ri; // con la remedición instalada, las fotos no esperan
  }
  // Pasos que ya se hicieron (el caso va más adelante) y no tienen fecha; la ejecución confirmada pide otra fecha y va aparte
  const sinRegistrar = todos.filter(p => p.sin && !p.antes && p.k !== 'ejecConfirmada' && p.clase !== 'presupuesto');

  // Días que tomó cada etapa
  etapas.forEach(e => {
    const d = e.pasos.map(p => p.dia).filter(n => n !== null); const va = e.pasos.some(p => p.actual) && x.dias !== null && x.dias !== undefined;
    const [min, max] = [Math.min(...d), Math.max(...d)];
    e.dias = !d.length ? '' : va ? `día ${min}, va por el ${x.dias}` : min === max ? `día ${min}` : `día ${min} al ${max}`;
  });

  // Notas de la bitácora: después del último paso hecho en esa fecha o antes
  bitacoraControl(x).filter(n => n.nota !== undefined).sort((p, q) => p.fecha.localeCompare(q.fecha) || p.nota - q.nota).forEach(n => {
    let lugar = null;
    etapas.forEach(e => e.pasos.forEach((p, i) => { if (p.fecha && p.hecho && p.fecha <= n.fecha) lugar = [e, i]; }));
    const [e, i] = lugar || [etapas[0], -1];
    e.pasos.splice(i + 1, 0, { k: `nota-${n.nota}`, clase: 'nota', titulo: n.texto, fecha: n.fecha, hecho: true, dia: dia(n.fecha), detalle: n.por ? `Nota de ${n.por}` : 'Nota' });
  });
  return { etapas, sigue, sinRegistrar, cerrado };
}

// Lo mismo en corto, para que el Inicio, el aviso al abrir y las tarjetas digan lo que dice el caso: el paso que sigue y
// sus etapas después de la medición. ok: no le falta nada (lo que quedó sin registrar ya se hizo); actual: la que va
export function resumenCaso(x, hoy) {
  const { etapas, sigue } = lineaCaso(x, hoy);
  return { sigue, etapas: etapas.slice(1).map(e => ({ k: e.k, titulo: e.titulo, ok: e.pasos.every(p => p.hecho || p.sin), actual: e.pasos.some(p => p.actual) })) };
}
