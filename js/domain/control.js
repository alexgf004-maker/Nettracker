// Control de casos (pedido del equipo al asumir la jefatura: "que ningún caso se penalice"). Funciones puras.
// Los casos FT (de campaña y de reclamo) se alimentan de lo que el equipo va marcando en su seguimiento: cada paso de
// la solución queda con fecha y quién, y de ahí salen el estado (lista del MCI), el último avance (para el cuadro de
// CPT DELSUR y el MCI), los plazos y el semáforo.
// Flujo de la solución (contado por el equipo): inspección → trabajo menor (cambio de TAP, de fase en el secundario,
// de acometida…) o mayor (con muestras y presupuesto) → memo firmado por la revisión → enviado a CPT DELSUR →
// aprobado → (mayor: presupuesto solicitado a INNOVA, recibido, aprobado por DELSUR; menor: RI) → agregado al FNE, el archivo
// compartido con DELSUR, que ejecuta (domain/fne.js; antes se pedía a INNOVA Construcción) → fecha confirmada → ejecutado → remedición (la cierra si se normaliza) → remedición
// cargada al sistema CPT DELSUR con su resumen de punto medido → correo de cierre (DT).
// Se guarda en el seguimiento FT del caso: ft.solucion = { trabajo: 'menor'|'mayor', responsable, ri, fpe,
//   hitos: { clave: { fecha, por, programada? } } }; la bitácora es ft.notas y la compensación ft.compensacionDiaria.
import { compensacionFT, DIAS_SOLUCION_FT, dolares } from './ft.js';
import { avisoPlazo90, horaDe, venceHoy } from './plazo90.js';
import { DIAS_INFORME_RECLAMO, DIAS_INFORME_REMEDICION, DIAS_INSPECCION_RECLAMO, diasEntre, sumarDias } from './trabajo.js';

// Estados (los del MCI y el cuadro de CPT DELSUR, escritos de una sola forma, en el orden del proceso)
export const ESTADOS_CONTROL = ['A instalar', 'Midiendo', 'Inspección', 'Elaboración de informe', 'Aprobación de informe DELSUR', 'Elaboración de PTTO',
  'Aprobación de presupuesto', 'Gestión de ejecución', 'Avances de obra', 'Remidiendo', 'Remedición DT', 'Remedición FT (penalizado)', 'Espera', 'Finalizado'];

// Plazos internos confirmados por el equipo
export const PLAZOS_CONTROL = {
  diaEjecucion: 82,     // el trabajo ejecutado a más tardar el día 82 (90 menos los 8 días de la remedición)
  avisoDia: 72,         // amarillo desde el día 72 de 90 (como la barra de Seguimiento FT)
  rojoQuedan: 7,        // rojo cuando quedan 7 días o menos
  pttoDias: 7,          // el presupuesto no debería tardar más de una semana
  confirmarDias: 10,    // sin fecha de ejecución: aviso a los 10 días de pedirla (en el FNE o a Construcción)
  sinAvanceDias: 7,     // caso sin ningún movimiento en 7 días: "trabado"
  diaCarga: 10,         // carga al sistema de DELSUR: el día 10 del mes siguiente al retiro
  subidaReclamo: 5,     // reclamo: la medición subida al sistema a más tardar 5 días después del retiro
  inspeccionReclamo: DIAS_INSPECCION_RECLAMO, // reclamo: la inspección a más tardar 9 días después del retiro
};

// Pasos de la solución en orden. mayor: solo con trabajo mayor; avance: el texto que deja en la bitácora
export const HITOS_SOLUCION = [
  { k: 'inspeccion', label: 'Inspección realizada', avance: 'Inspección realizada' },
  { k: 'memoFirmado', label: 'Memo firmado por la revisión', corto: 'Memo firmado', avance: 'Memo firmado' },
  { k: 'memoEnviado', label: 'Memo enviado a CPT DELSUR', avance: 'Informe enviado a CPT DELSUR' },
  { k: 'memoAprobado', label: 'Memo aprobado por CPT DELSUR', avance: 'Memo aprobado por CPT DELSUR' },
  { k: 'pttoSolicitado', label: 'Presupuesto solicitado a INNOVA', avance: 'PTTO solicitado', mayor: true },
  { k: 'pttoRecibido', label: 'Presupuesto recibido', avance: 'PTTO recibido', mayor: true },
  { k: 'pttoAprobado', label: 'Presupuesto aprobado por DELSUR', avance: 'PTTO aprobado por DELSUR', mayor: true },
  { k: 'ejecSolicitada', label: 'Agregado al FNE', avance: 'Ejecución agregada al FNE' },
  { k: 'ejecConfirmada', label: 'Fecha de ejecución confirmada', avance: 'A ejecutar', programada: true },
  { k: 'ejecutado', label: 'Trabajo ejecutado', avance: 'Ejecutado' },
];
export const HITOS_CIERRE = [
  { k: 'remCargada', label: 'Remedición cargada al sistema CPT DELSUR (con su resumen de punto medido)', corto: 'Remedición cargada al sistema CPT DELSUR', avance: 'Remedición cargada al sistema CPT' },
  { k: 'correoDT', label: 'Correo de cierre (DT) enviado', avance: 'Correo de cierre enviado: DT' },
];
// Reclamo que no salió FT (no procedente): subir la medición, inspección, informe (se marca en el expediente) y su
// aprobación por DELSUR. Si el flicker o los armónicos salen mal a veces hay que hacer algo: se avisa, no se cierra solo
export const HITOS_RECLAMO = [
  { k: 'subida', label: 'Medición subida al sistema', avance: 'Medición subida al sistema' },
  { k: 'inspeccion', label: 'Inspección realizada', avance: 'Inspección realizada' },
  { k: 'informeAprobado', label: 'Informe aprobado por CPT DELSUR', avance: 'Informe aprobado por CPT DELSUR' },
];
const TODOS_HITOS = [...HITOS_RECLAMO.filter(h => h.k !== 'inspeccion'), ...HITOS_SOLUCION, ...HITOS_CIERRE];

// ¿Se pidió a INNOVA Construcción, antes del FNE? Si después pasó al FNE, el paso conserva la fecha en que se pidió
export const aConstruccion = sol => !!sol?.hitos?.ejecSolicitada && sol.fne?.fecha !== sol.hitos.ejecSolicitada.fecha;
// Se había pedido a INNOVA Construcción y se decidió que va al FNE (ft.solucion.alFNE = { fecha, por, confirmada? }), pero todavía
// no está en el archivo: para el caso, lo que sigue es agregarlo
export function pasaAlFNE(x) { const sol = x.ft?.solucion || {}; const rem = x.ft?.remedicion || {}; return !!sol.alFNE && !sol.fne && !x.cerrado && !sol.hitos?.ejecutado && !x.remedicionInstalada && !rem.fecha && typeof rem.normalizado !== 'boolean' && !hechoAntes(x, 'ejecutado'); }
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const hitosDe = x => x.ft?.solucion?.hitos || {};
// Si el trabajo lleva presupuesto ('mayor') o no ('menor'): lo que se contestó en la app; si no, un "GENERAR RI" del MCI ya lo dice
export const trabajoCaso = x => x.ft?.solucion?.trabajo || (/^\s*GENERAR RI/i.test(x.ft?.antes?.mci || '') ? 'menor' : '');
export const hitosAplican = trabajo => HITOS_SOLUCION.filter(h => !h.mayor || trabajo === 'mayor');

// ¿El caso ya pasó de este paso de la solución o del cierre? Sí, si hay uno posterior marcado o, para los de la solución,
// si ya hay remedición (instalada, anotada o con su respuesta): entonces se hizo aunque no se haya registrado
const ORDEN_FT = [...HITOS_SOLUCION, ...HITOS_CIERRE].map(h => h.k);
// Casos traídos del MCI y del Control general (domain/traer-casos.js): ft.antes = { paso, estado, mci, fecha, comentario… } dice
// hasta dónde iban al entrar. Los pasos hasta ahí ya se hicieron, con fecha o sin ella, y no se piden
export const ORDEN_ANTES = ['', ...HITOS_SOLUCION.map(h => h.k).filter(k => k !== 'ejecConfirmada'), 'remedicion', 'normalizado', ...HITOS_CIERRE.map(h => h.k)];
export const hechoAntes = (x, k) => { const a = x.ft?.antes; const i = ORDEN_ANTES.indexOf(k === 'ejecConfirmada' ? 'ejecutado' : k); return !!a && i > 0 && i <= ORDEN_ANTES.indexOf(a.paso || ''); };
// ¿Ya se movió desde que se trajo? Con un paso más adelante, la remedición en la app o su resultado, manda lo de la app
const sigueComoEntro = x => { const a = x.ft?.antes; const i = ORDEN_ANTES.indexOf(a?.paso || ''); return !!a?.estado && !x.remedicionInstalada && !x.inst && !x.informe && !ORDEN_ANTES.slice(i + 1).some(k => hitosDe(x)[k]) && !hitosDe(x).informeAprobado; };
// El estado elegido a mano también lo dice: un caso en "Avances de obra" ya pasó por la inspección, el memo y su aprobación
const LLEGO = { 'Elaboración de informe': 'inspeccion', 'Aprobación de informe DELSUR': 'memoEnviado', 'Elaboración de PTTO': 'memoAprobado', 'Aprobación de presupuesto': 'pttoRecibido', 'Gestión de ejecución': 'memoAprobado',
  'Avances de obra': 'ejecSolicitada', Remidiendo: 'ejecutado', 'Remedición DT': 'ejecutado', 'Remedición FT (penalizado)': 'ejecutado', Finalizado: 'correoDT' };
const llegoPorEstado = (x, k) => ORDEN_FT.indexOf(k) <= ORDEN_FT.indexOf(LLEGO[x.ft?.solucion?.estado] || '');
// ¿El memo (o el informe) ya se hizo o se está haciendo? Sin la medición subida al sistema y sin la inspección no se puede hacer
// (confirmado por el equipo): entonces esas dos ya se hicieron, aunque nadie las haya registrado, y no se piden ni se dan por
// atrasadas. x.memoHecho: el del expediente; en un caso de campaña, el de su seguimiento
export const enInforme = x => !!x.informe || !!x.memoHecho || memoHecho(x.ft?.estudio?.memo, x.ft) || !!hitosDe(x).informeAprobado || LLEGO[x.ft?.solucion?.estado] === 'inspeccion' || pasoSuperado(x, 'inspeccion');
// Al caso FT le falta subirse al sistema
export const faltaSistema = x => !x.ft?.sistema && !x.ft?.antes && !enInforme(x);
// Un informe que nadie marcó y que el caso ya dejó atrás: el memo se mandó, o el estado va más adelante
export const informeSupuesto = ft => { const x = { ft }; return !!hitosDe(x).informeAprobado || !!hitosDe(x).memoEnviado || pasoSuperado(x, 'memoEnviado'); };
export function pasoSuperado(x, k) {
  const h = hitosDe(x); const rem = x.ft?.remedicion || {}; const i = ORDEN_FT.indexOf(k);
  if (i < 0) return false;
  if (hechoAntes(x, k) || llegoPorEstado(x, k)) return true;
  if (k === 'inspeccion' && (x.memoHecho || memoHecho(x.ft?.estudio?.memo, x.ft))) return true;
  const remidiendo = !!x.remedicionInstalada || !!rem.fecha || typeof rem.normalizado === 'boolean';
  return ORDEN_FT.slice(i + 1).some(q => h[q]) || (i < HITOS_SOLUCION.length && remidiendo);
}

// ¿El memo ya se hizo? Con el código solo no basta: el libro de códigos lo da antes (`apartado`, se quita al descargar el
// Word o al decir que se hizo fuera de la app). Uno firmado o mandado ya se hizo (ft: el del caso, con sus hitos)
export const memoHecho = (memo, ft) => !!memo?.codigo && (!memo.apartado || ['memoFirmado', 'memoEnviado', 'memoAprobado'].some(k => ft?.solucion?.hitos?.[k]));
// Hecho aquí o escrito a mano: espera la firma. De los que se trajeron del Excel no se sabe, así que no se piden
export const esperaFirma = memo => memoHecho(memo) && (!memo.traido || !!memo.descargado);

// Estado del caso según lo marcado (y lo que la app ya sabe: remedición instalada o normalizada)
export function estadoControl(x) {
  const manual = x.ft?.solucion?.estado;
  if (manual && ESTADOS_CONTROL.includes(manual)) return manual; // elegido a mano (Espera, Avances de obra…)
  return estadoAutomatico(x);
}
export function estadoAutomatico(x) {
  const h = hitosDe(x); const sol = x.ft?.solucion || {};
  if (x.tipo === 'reclamoDT') {
    if (h.informeAprobado || x.ft?.antes?.estado === 'Finalizado') return 'Finalizado';
    if (sigueComoEntro(x)) return x.ft.antes.estado;
    if (x.informe) return 'Aprobación de informe DELSUR';
    if (!x.inst || x.etapa === 'programada' || x.etapa === 'sin_instalar') return 'A instalar';
    if (x.etapa === 'en_campo' || x.etapa === 'descarga_pendiente' || !x.retiro) return 'Midiendo';
    return x.plazoInforme?.k === 'inspeccion' ? 'Inspección' : 'Elaboración de informe';
  }
  const rem = x.ft?.remedicion || {};
  if (h.correoDT) return 'Finalizado';
  if (x.cerrado || rem.normalizado === true) return x.ft?.antes?.estado === 'Finalizado' ? 'Finalizado' : 'Remedición DT';
  if (x.remedicionInstalada) return 'Remidiendo';
  if (rem.normalizado === false) return 'Remedición FT (penalizado)';
  if (sigueComoEntro(x)) return x.ft.antes.estado;
  // Lo que ya estaba hecho al traerlo del Excel también cuenta: marcar un paso nuevo no lo regresa
  const hecho = k => !!h[k] || hechoAntes(x, k); const mayor = sol.trabajo === 'mayor';
  if (hecho('ejecutado') || h.ejecConfirmada || hecho('ejecSolicitada')) return 'Gestión de ejecución';
  if (mayor && hecho('pttoRecibido') && !hecho('pttoAprobado')) return 'Aprobación de presupuesto';
  if (mayor && hecho('memoAprobado') && !hecho('pttoAprobado')) return 'Elaboración de PTTO';
  if (hecho('memoAprobado') || hecho('pttoAprobado')) return 'Gestión de ejecución';
  if (hecho('memoEnviado')) return 'Aprobación de informe DELSUR';
  if (hecho('inspeccion') || x.memoHecho || memoHecho(x.ft?.estudio?.memo, x.ft)) return 'Elaboración de informe';
  return 'Inspección';
}

// Bitácora completa: las notas escritas y los pasos marcados, lo más reciente primero
export function bitacoraControl(x) {
  const h = hitosDe(x);
  const sol = x.ft?.solucion; const avance = p => (p.k === 'ejecSolicitada' && aConstruccion(sol) ? 'Ejecución solicitada' : p.avance);
  const pasos = TODOS_HITOS.filter(p => h[p.k]?.fecha).map(p => ({ fecha: h[p.k].fecha, por: h[p.k].por || '', texto: `${avance(p)}${p.programada && h[p.k].programada ? ` ${dm(h[p.k].programada)}` : ` ${dm(h[p.k].fecha)}`}`, paso: p.k }));
  if (sol?.alFNE?.fecha) pasos.push({ fecha: sol.alFNE.fecha, por: sol.alFNE.por || '', texto: `De INNOVA Construcción pasa al FNE ${dm(sol.alFNE.fecha)}`, paso: 'alFNE' });
  if (sol?.fne && aConstruccion(sol)) pasos.push({ fecha: sol.fne.fecha, por: sol.fne.por || '', texto: `Ejecución agregada al FNE ${dm(sol.fne.fecha)}`, paso: 'fne' });
  if (x.tipo === 'reclamoDT' && x.informe?.fecha) pasos.push({ fecha: x.informe.fecha, por: x.informe.por || '', texto: `Informe enviado ${dm(x.informe.fecha)}`, paso: 'informe' });
  const notas = (x.ft?.notas || []).map((n, i) => ({ fecha: n.fecha, por: n.por || '', texto: n.texto, nota: i }));
  // A igual fecha la nota escrita va primero (es lo que el equipo quiso decir ese día)
  return [...pasos, ...notas].filter(a => a.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha) || (a.nota !== undefined ? -1 : 1) - (b.nota !== undefined ? -1 : 1));
}

// Fecha límite de carga al sistema de DELSUR: el día 10 del mes siguiente al retiro de la medición inicial
export function limiteCarga(retiro) {
  if (!retiro) return null;
  const [a, m] = retiro.split('-').map(Number);
  const sa = m === 12 ? a + 1 : a; const sm = m === 12 ? 1 : m + 1;
  return `${sa}-${String(sm).padStart(2, '0')}-${String(PLAZOS_CONTROL.diaCarga).padStart(2, '0')}`;
}

// Normalizado al que le falta cargar la remedición o mandar el correo de cierre: 'remCargada', 'correoDT' o ''. Los que se
// cerraron hace más de 45 días no se arrastran (como los informes de reclamosControl)
export function faltaCierre(x, hoy) {
  const h = hitosDe(x); if (!(x.cerrado || x.ft?.remedicion?.normalizado === true) || estadoControl(x) === 'Finalizado') return '';
  const f = String(x.ft?.remedicion?.fecha || x.remedicionInstalada?.fecha || '').slice(0, 10); if (!x.ft?.antes && (!f || diasEntre(f, hoy) > 45)) return '';
  return h.remCargada || hechoAntes(x, 'remCargada') ? 'correoDT' : 'remCargada';
}

// Plazos y avisos del caso: [{ nivel: 'rojo'|'amarillo', texto, k, fecha }] y el semáforo. k: qué es (TAREAS_CONTROL);
// fecha: el día límite, o desde cuándo se espera; tarde: ya se pasó; mas: lo que se agrega en la lista
export function plazosControl(x, hoy, P = PLAZOS_CONTROL) {
  const h = hitosDe(x); const sol = x.ft?.solucion || {};
  const avisos = []; const rojo = (k, texto, mas) => avisos.push({ nivel: 'rojo', texto, k, tarde: true, ...mas }); const amarillo = (k, texto, mas) => avisos.push({ nivel: 'amarillo', texto, k, tarde: false, ...mas });
  // Desde el retiro de la medición del reclamo: subirla al sistema (5 días) e inspeccionar (9 días); FT o no
  const desdeRetiro = (k, dias, texto) => {
    if (!x.retiro || h[k] || (k === 'subida' && x.ft?.sistema) || enInforme(x)) return; // sin registrar no es atrasada
    const d = diasEntre(x.retiro, hoy); const lim = sumarDias(x.retiro, dias);
    if (d > dias) amarillo(k, `${texto}: tocaba el ${dm(lim)} (${dias} días desde el retiro)`, { fecha: lim, tarde: true }); // interno: atrasa, no penaliza
    else if (dias - d <= 1) amarillo(k, `${texto} a más tardar el ${dm(lim)}`, { fecha: lim });
  };
  const esReclamo = x.tipo === 'reclamo' || x.tipo === 'reclamoDT';
  if (x.tipo === 'reclamoDT') {
    const fin = estadoControl(x) === 'Finalizado';
    if (!fin) {
      desdeRetiro('subida', P.subidaReclamo, 'Subir la medición al sistema');
      desdeRetiro('inspeccion', P.inspeccionReclamo, 'Inspección');
      if (x.plazoInforme?.k === 'informe') { // antes de eso corre el de la inspección
        const lim = x.plazoInforme.fecha; const q = diasEntre(hoy, lim);
        if (q < 0) amarillo('informe', `Informe atrasado: tocaba el ${dm(lim)} (${x.informeDesde})`, { fecha: lim, tarde: true }); else if (q <= 2) amarillo('informe', `Informe a entregar a más tardar el ${dm(lim)}`, { fecha: lim });
      }
      if (x.retiroSugerido && !x.retiro && x.etapa === 'en_campo' && hoy > x.retiroSugerido) amarillo('retirar', `Retirar los equipos: tocaba el ${dm(x.retiroSugerido)}`, { fecha: x.retiroSugerido, tarde: true });
      if (x.avisosUsuario?.length) amarillo('usuario', `${x.avisosUsuario.join(', ')} fuera de límite: revisar si hace falta alguna acción`, { mas: x.avisosUsuario.join(', ') });
    }
    const ult = [bitacoraControl(x)[0]?.fecha, x.retiro, x.inst?.fechaInstalacion, x.recibido].filter(Boolean).sort().pop() || null;
    const sinAvance = !fin && ult ? diasEntre(ult, hoy) >= P.sinAvanceDias : false;
    return { avisos, semaforo: fin ? 'cerrado' : avisos.some(a => a.nivel === 'rojo') ? 'rojo' : avisos.length ? 'amarillo' : 'verde', limiteEjec: null, sinAvance, ultimoMovimiento: ult, cerrado: fin };
  }
  if (esReclamo) { desdeRetiro('subida', P.subidaReclamo, 'Subir la medición al sistema'); desdeRetiro('inspeccion', P.inspeccionReclamo, 'Inspección'); }
  const cerrado = estadoControl(x) === 'Finalizado' || x.cerrado;
  const limiteEjec = x.inicio ? sumarDias(x.inicio, P.diaEjecucion) : null;
  const comp = compensacionFT(x);
  const plazo = avisoPlazo90(x, hoy, dolares); // la remedición contra los 90 días, con la hora
  if (!cerrado && x.inicio) {
    const quedan = diasEntre(hoy, x.limite); const tarde = plazo && x.plazo.estado === 'tarde';
    if (tarde) rojo('dia90', plazo.texto, { fecha: x.limite, mas: x.plazo.penalizado ? '' : 'La remedición se colocó tarde' });
    if (x.plazo?.penalizado) { /* ya lo dice el aviso de la remedición, con la compensación hasta ese día */ }
    else if (x.vencido && quedan === 0) { if (!tarde) rojo('dia90', `Venció hoy${x.plazo.hora ? ` a las ${x.plazo.hora}` : ''}`, { fecha: x.limite }); }
    else if (x.vencido) rojo('dia90', `Vencido hace ${-quedan} ${quedan === -1 ? 'día' : 'días'}${comp ? `: compensación de ${dolares(comp.total)} (${comp.dias} días a ${dolares(comp.diaria)})` : ''}`, { fecha: x.limite, mas: comp ? `Compensación de ${dolares(comp.total)}` : '' });
    else if (x.plazo?.detenido) { /* la remedición se colocó a tiempo: el plazo ya no corre */ }
    else if (quedan === 0 && x.plazo) rojo('dia90', venceHoy(x.plazo, horaDe(hoy)), { fecha: x.limite });
    else if (quedan <= P.rojoQuedan) rojo('dia90', `Vence el ${dm(x.limite)}: quedan ${quedan} ${quedan === 1 ? 'día' : 'días'}`, { fecha: x.limite });
    else if (x.dias >= P.avisoDia) amarillo('dia90', `Día ${x.dias} de ${DIAS_SOLUCION_FT}: vence el ${dm(x.limite)}`, { fecha: x.limite });
    if (!h.ejecutado && !x.remedicionInstalada && !x.plazo?.puesta && !hechoAntes(x, 'ejecutado') && limiteEjec) {
      if (hoy > limiteEjec) rojo('dia90', `Pasó el día ${P.diaEjecucion} sin ejecutar el trabajo: ya no cabe la remedición antes del día ${DIAS_SOLUCION_FT}`, { fecha: x.limite });
      else if (h.ejecConfirmada?.programada && h.ejecConfirmada.programada > limiteEjec) rojo('dia90', `La ejecución está programada el ${dm(h.ejecConfirmada.programada)}, después del día ${P.diaEjecucion} (${dm(limiteEjec)})`, { fecha: x.limite, mas: `Se ejecuta el ${dm(h.ejecConfirmada.programada)}, después del día ${P.diaEjecucion}` });
    }
    if (sol.trabajo === 'mayor' && h.pttoSolicitado?.fecha && !h.pttoRecibido && !hechoAntes(x, 'pttoRecibido')) {
      const d = diasEntre(h.pttoSolicitado.fecha, hoy);
      if (d > P.pttoDias) amarillo('ptto', `Presupuesto sin respuesta hace ${d} días (máximo ${P.pttoDias})`, { fecha: h.pttoSolicitado.fecha, tarde: true, espera: `INNOVA no ha respondido: se pidió el ${dm(h.pttoSolicitado.fecha)}, hace ${d} días` });
    }
    if (h.ejecSolicitada?.fecha && !h.ejecConfirmada && !h.ejecutado && !hechoAntes(x, 'ejecutado')) {
      const desde = sol.fne?.fecha || h.ejecSolicitada.fecha; const d = diasEntre(desde, hoy);
      if (d >= P.confirmarDias) amarillo('construccion', sol.fne ? `En el FNE sin fecha de ejecución hace ${d} días` : pasaAlFNE(x) ? `Falta agregarlo al FNE: se pidió a Construcción hace ${d} días` : `Construcción sin fecha confirmada hace ${d} días`, { fecha: desde, tarde: true, espera: pasaAlFNE(x) ? 'Hay que agregarlo al FNE' : sol.fne ? `DELSUR no ha puesto fecha: está en el FNE desde el ${dm(desde)}, hace ${d} días` : `Sin fecha confirmada: se pidió el ${dm(desde)}, hace ${d} días` });
    }
    const lc = x.tipo !== 'reclamo' ? limiteCarga(x.retiro) : null;
    if (lc && !h.inspeccion && !pasoSuperado(x, 'inspeccion') && hoy <= lc && diasEntre(hoy, lc) <= 7) amarillo('inspeccion', `Inspección pendiente antes de la carga al sistema de DELSUR (${dm(lc)})`, { fecha: lc });
  }
  // Sin movimiento: ningún paso, nota ni remedición en los últimos días
  const ult = [bitacoraControl(x)[0]?.fecha, x.remedicionInstalada?.fecha, x.inicio].filter(Boolean).sort().pop() || null;
  const sinAvance = !cerrado && ult ? diasEntre(ult, hoy) >= P.sinAvanceDias : false;
  const semaforo = cerrado ? 'cerrado' : !x.inicio ? 'gris' : avisos.some(a => a.nivel === 'rojo') ? 'rojo' : avisos.length ? 'amarillo' : 'verde';
  return { avisos, semaforo, limiteEjec, sinAvance, ultimoMovimiento: ult, cerrado, porCerrar: faltaCierre(x, hoy), plazo: avisos.some(a => a.texto === plazo?.texto) ? null : plazo };
}

// Filas del control: un caso por fila con su estado, último avance, plazos y responsable; lo más urgente primero
const ORDEN_SEMAFORO = { rojo: 0, amarillo: 1, verde: 2, gris: 3, cerrado: 4 };
export function filasControl(lista, hoy) {
  return lista.map(x => {
    const p = plazosControl(x, hoy); const bit = bitacoraControl(x);
    return { x, estado: estadoControl(x), ultimo: bit[0] || null, responsable: x.ft?.solucion?.responsable || '', ...p };
  }).sort((a, b) => ORDEN_SEMAFORO[a.semaforo] - ORDEN_SEMAFORO[b.semaforo] || (a.x.limite || '9').localeCompare(b.x.limite || '9'));
}

// ── Por lo que toca hacer (propuesta elegida por el equipo) ── Cada caso va una vez, en lo más urgente que le falta; lo
// demás se menciona en su fila. urgencia: 'penal' (se puede penalizar: solo los 90 días), 'riesgo' (a este ritmo no llega al
// día 90: f.pron, de pronostico.js), 'tarde' (se pasó un plazo
// interno), 'pronto' (está por vencer) o '' (en plazo). El semáforo no cambia: lo usan el MCI, los reportes y Equipo
export const TAREAS_CONTROL = [
  { k: 'pasados', titulo: 'Penalizados sin cerrar', sub: `Ya pasaron del día ${DIAS_SOLUCION_FT}`, falta: '' },
  { k: 'dia90', titulo: `Cerrar antes del día ${DIAS_SOLUCION_FT}`, falta: '' },
  { k: 'nollega', titulo: `No van a llegar al día ${DIAS_SOLUCION_FT}`, sub: 'Según lo que han tardado los demás casos', falta: '' },
  { k: 'subida', titulo: 'Subir la medición al sistema', sub: `A más tardar ${PLAZOS_CONTROL.subidaReclamo} días después del retiro`, falta: 'subir la medición' },
  { k: 'inspeccion', titulo: 'Hacer la inspección', falta: 'hacer la inspección' },
  { k: 'informe', titulo: 'Entregar el informe', falta: 'entregar el informe' },
  { k: 'retirar', titulo: 'Retirar los equipos', falta: 'retirar los equipos' },
  { k: 'ptto', titulo: 'Presupuesto sin respuesta', sub: `No debería tardar más de ${PLAZOS_CONTROL.pttoDias} días`, falta: 'el presupuesto' },
  { k: 'construccion', titulo: 'Ejecución sin fecha confirmada', falta: 'la fecha de ejecución' },
  { k: 'cierre', titulo: 'Cargar la remedición o mandar el cierre', sub: 'Ya se normalizaron, falta cerrarlos', falta: '' },
  { k: 'usuario', titulo: 'Fuera de límite, por revisar', sub: 'Ver si hace falta alguna acción', falta: 'revisar lo que salió fuera de límite' },
  { k: 'plazo', titulo: 'En plazo' },
  { k: 'sin', titulo: 'Sin fecha de inicio' },
  { k: 'cerrado', titulo: 'Cerrados' },
];
const ORDEN_TAREA = Object.fromEntries(TAREAS_CONTROL.map((t, i) => [t.k, i]));
const URGENCIAS = ['penal', 'riesgo', 'tarde', 'pronto', ''];
const urgenciaDe = a => (a.k === 'dia90' && a.nivel === 'rojo' ? 'penal' : a.k === 'nollega' ? 'riesgo' : a.tarde ? 'tarde' : 'pronto');

export function tareaControl(f) {
  if (f.cerrado) return { k: f.porCerrar ? 'cierre' : 'cerrado', urgencia: '', aviso: null, tambien: [], mas: [] };
  const avisos = f.pron?.tarde > 0 ? [...f.avisos, { k: 'nollega', nivel: 'amarillo', fecha: f.x.limite }] : f.avisos;
  if (!avisos.length) return { k: f.semaforo === 'gris' ? 'sin' : 'plazo', urgencia: '', aviso: null, tambien: [], mas: [] };
  const [aviso] = [...avisos].sort((a, b) => URGENCIAS.indexOf(urgenciaDe(a)) - URGENCIAS.indexOf(urgenciaDe(b)) || ORDEN_TAREA[a.k] - ORDEN_TAREA[b.k]);
  const otros = avisos.filter(a => a.k !== aviso.k && a.k !== 'nollega' && !a.espera); // lo que se espera ya lo dice el estado: solo se agrega desde cuándo
  // Pasado el día 90 ya no se cierra "antes": va con los penalizados, aparte de los que todavía alcanzan
  const k = aviso.k === 'dia90' && (f.x.vencido || f.x.plazo?.penalizado) ? 'pasados' : aviso.k;
  return { k, urgencia: urgenciaDe(aviso), aviso, tambien: [...new Set(otros.map(a => (a.k === 'dia90' ? `día ${f.x.dias} de ${DIAS_SOLUCION_FT}` : TAREAS_CONTROL[ORDEN_TAREA[a.k]].falta)))], espera: avisos.find(a => a.k !== aviso.k && a.espera)?.espera || '',
    mas: [...new Set(f.avisos.filter(a => a.k === aviso.k && a.mas).map(a => a.mas))] };
}

// Los grupos de la lista, con lo más urgente primero, y adentro lo que lleva más tiempo atrasado. filas: las de filasControl
export function gruposControl(filas) {
  const m = new Map(); const fecha = r => r.t.aviso?.fecha || r.f.x.limite || r.f.x.retiroSugerido || '9';
  filas.map(f => ({ f, t: tareaControl(f) })).forEach(r => m.set(r.t.k, [...(m.get(r.t.k) || []), r]));
  const u = r => URGENCIAS.indexOf(r.t.urgencia);
  return [...m].map(([k, l]) => { l.sort((a, b) => u(a) - u(b) || fecha(a).localeCompare(fecha(b))); const n = q => l.filter(r => r.t.urgencia === q).length;
    return { ...TAREAS_CONTROL[ORDEN_TAREA[k]], filas: l, urgencia: l[0].t.urgencia, penal: n('penal'), riesgo: n('riesgo'), tarde: n('tarde'), pronto: n('pronto') };
  }).sort((a, b) => URGENCIAS.indexOf(a.urgencia) - URGENCIAS.indexOf(b.urgencia) || ORDEN_TAREA[a.k] - ORDEN_TAREA[b.k]);
}

// Reclamos que no salieron FT (los FT ya están en Seguimiento FT), con la forma de las filas del control. Los que ya
// tenían el informe entregado antes de usar el control no se arrastran: solo los entregados en los últimos 45 días
// (o los que ya tienen algo marcado en el control)
export function reclamosControl(expedientes, hoy) {
  const reciente = e => { const f = e.resumen.actual?.informe?.fecha; return !f || !hoy || diasEntre(f, hoy) <= 45 || !!e.ft?.solucion || !!e.ft?.antes; };
  return expedientes.filter(e => !e.resumen.ft && !e.resumen.mismo && reciente(e)).map(e => {
    const m = e.resumen.actual || {}; const inst = (!m.externa && !m.previa && m.inst) || null; // el TXT de una medida antes de la app no cambia en qué iba
    return {
      tipo: 'reclamoDT', clave: 'reclamo', id: e.id, area: e.area, codigo: m.codigo || e.codigo, codigoCaso: e.codigo, direccion: e.direccion || '', memo: e.estudio?.memo?.codigo || '', memoHecho: memoHecho(e.estudio?.memo, e.ft), caso: { nombre: e.nombre || '' }, ft: e.ft || {},
      inst, etapa: m.etapa, sinAnalizar: !!inst?.retirado && !m.resultado, trabajos: e.resumen.trabajos || null, retiro: inst?.retirado ? inst.fechaRetiroReal || null : null, retiroSugerido: m.retiroSugerido || null, informe: m.informe || null, plazoInforme: m.plazo || null,
      informeDesde: m.informeTentativo ? 'falta marcar la inspección' : m === e.resumen.mediciones[0] ? `${DIAS_INFORME_RECLAMO} días desde la inspección` : `${DIAS_INFORME_REMEDICION} días desde el retiro`,
      recibido: e.recibido || null, avisosUsuario: e.resumen.avisos || [], inicio: inst?.fechaInstalacion || null, limite: null, dias: null, vencido: false,
    };
  });
}

// ── Buscador del Control de casos ──
// Texto sin tildes ni mayúsculas, para comparar
export const normBusqueda = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const sinEspacios = c => String(c || '').replace(/\s+/g, '').toUpperCase();
const textos = o => (o && typeof o === 'object' ? Object.values(o).filter(v => typeof v === 'string' || typeof v === 'number') : []);

// Todo lo que se puede buscar de un caso: código, memo, cliente, NC, medidor, dirección, alimentador (datos del caso),
// el transformador (DS) del estudio y los puntos medidos (instalaciones del caso o del expediente: código y lugar)
export function textoBusquedaControl(x, { reclamos = {}, records = [] } = {}) {
  const partes = [x.codigo, x.codigoCaso, x.direccion, x.memo, x.area, ...textos(x.caso)];
  const exp = x.clave === 'reclamo' ? reclamos[x.id] : null;
  if (exp) partes.push(...textos(exp));
  for (const est of [x.ft?.estudio, exp?.estudio]) if (est) partes.push(est.trafoCaso, est.memo?.codigo);
  if (x.inst) partes.push(x.inst.caso, x.inst.lugar);
  const cod = sinEspacios(x.codigo);
  records.forEach(r => {
    if ((exp && r.reclamo?.id === x.id) || (cod && sinEspacios(r.caso) === cod)) partes.push(r.caso, r.lugar, r.reclamo?.punto);
  });
  return normBusqueda(partes.filter(v => v !== null && v !== undefined && v !== '').join(' · '));
}

// ¿El texto del caso tiene todas las palabras buscadas?
export function coincideBusqueda(texto, buscado) {
  const palabras = normBusqueda(buscado).split(/\s+/).filter(Boolean);
  return palabras.every(p => texto.includes(p));
}

// Orden de las filas de cada grupo (compu): por columna; 'plazo' es el orden normal (lo más urgente primero)
const VALOR_ORDEN = {
  caso: f => f.x.codigo || '', estado: f => f.estado || '', avance: f => f.ultimo?.fecha || '', resp: f => f.responsable || '~',
};
export function ordenarControl(filas, { col = 'plazo', dir = 1 } = {}) {
  const v = VALOR_ORDEN[col]; if (!v) return dir === 1 ? filas : [...filas].reverse();
  return [...filas].sort((a, b) => { const p = v(a); const q = v(b); return (typeof p === 'number' ? p - q : String(p).localeCompare(String(q))) * dir; });
}
