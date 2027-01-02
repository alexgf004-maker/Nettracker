// Expedientes de reclamo. Funciones puras (sin Firebase ni estado).
// Proceso confirmado por el equipo:
//   recibir el reclamo (correo de DELSUR) → ubicar al usuario → inspección e instalación →
//   retiro (normalmente al 8.º día, a veces más) → análisis de los TXT → inspección (9 días desde el retiro) → informe (10 días
//   desde la inspección).
// - El expediente se crea a mano ("Nuevo reclamo"); las instalaciones RE sueltas no se vuelven expedientes.
// - Un reclamo puede medirse hasta 6 veces: el mismo código con el número de medición siguiente (RE1… → RE2…).
// - En cada medición puede haber varios puntos a la vez (medidor, trafo, tablero…). El principal lleva el código RE
//   y es el que manda (FT y plazo del informe); los demás llevan un nombre libre y se vinculan a mano
//   (campo reclamo: { id, n, punto } en la instalación). Cada punto tiene su análisis; el informe es uno solo.
// - FT (FebNoPer > 5 % en tensión): mismo tratamiento que un caso regulatorio FT (aviso, 90 días, remedición).
// - Armónicos o flicker fuera de límite: solo se avisa; le compete al usuario corregirlo.
import { recordada } from './memoria.js';
import { instalacionesMismoCaso, porReclamo } from './resultados.js';
import { cierreFT, fechaRemedicion, analisisDeReclamo, casosFT, DIAS_SOLUCION_FT, diasCaso, mesFT, resultadoRemedicion } from './ft.js';
import { momento, momentoInst, plazo90 } from './plazo90.js';
import { trabajosCierre, trabajosExpediente } from './trabajos-dt.js';
import { enInforme, informeSupuesto, memoHecho, PLAZOS_CONTROL } from './control.js';
import { DIAS_INSPECCION_RECLAMO, diasEntre, etapaInstalacion, fechaInformeReclamo, normalizarCodigo, sumarDias } from './trabajo.js';

export const MAX_MEDICIONES = 6;
// Campos del reclamo (los del correo de DELSUR)
export const CAMPOS_RECLAMO = ['codigo', 'wo', 'ct', 'motivo', 'zona', 'nc', 'nombre', 'direccion', 'corte', 'medidor'];
export const DIAS_RETIRO_RECLAMO = 8; // el equipo se retira normalmente al 8.º día

// RE + nº de medición + mes + año + correlativo. El mes va de 1 a 9 y O, N, D para octubre,
// noviembre y diciembre (como en campañas): RE182026201 → { n: 1, resto: '82026201' }, RE1O2026201 → { n: 1, resto: 'O2026201' }
const CODIGO_RE = /\bRE\d[1-9OND]20\d{2}\d+\b/i;
export function partesCodigoRE(codigo) {
  const m = /^RE(\d)([1-9OND]20\d{2}\d+)$/.exec(normalizarCodigo(codigo));
  return m ? { n: Number(m[1]), resto: m[2] } : null;
}
export const codigoMedicion = (resto, n) => `RE${n}${resto}`;
// Llave del expediente en Firebase: la parte del código que no cambia entre mediciones
export const claveExpediente = codigo => { const p = partesCodigoRE(codigo); return p ? 'RE-' + p.resto : null; };

// ── Correo de DELSUR ──
// Asunto: "RE182026201 _ RV: WO-772546 , CT30656 , Se requiere el estudio de voltaje , COLONIA…, MUNICIPIO…"
// Cuerpo: tabla "Identificación del Punto de medición" con ID Usuario, Nombre del Usuario, Dirección,
// Centro MT/BT ó Corte y Medidor (al copiar de Outlook queda "etiqueta<TAB>valor" o el valor en la línea siguiente).
const ETIQUETAS = [
  ['nc', /^id\s*(de\s*)?usuario\b/i],
  ['nombre', /^nombre\s*(del\s*)?usuario\b/i],
  ['direccion', /^direcci[oó]n\b/i],
  ['corte', /^centro\s*mt\s*\/\s*bt|^corte\b/i],
  ['medidor', /^medidor\b/i],
];
export function leerCorreoReclamo(texto) {
  const lineas = String(texto || '').split(/\r?\n/).map(l => l.replace(/ /g, ' ').trim());
  const out = { codigo: '', wo: '', ct: '', motivo: '', zona: '', nc: '', nombre: '', direccion: '', corte: '', medidor: '' };
  const todo = lineas.join('\n');
  out.codigo = (CODIGO_RE.exec(todo) || [''])[0].toUpperCase();
  // Asunto: la línea con el código y comas (la que trae WO y CT)
  const asunto = lineas.find(l => out.codigo && l.toUpperCase().includes(out.codigo) && l.includes(',')) || '';
  if (asunto) {
    const partes = asunto.split(',').map(s => s.trim()).filter(Boolean);
    const wo = /\bWO\s*-?\s*(\d+)/i.exec(asunto); if (wo) out.wo = `WO-${wo[1]}`;
    const ct = /\bCT\s*-?\s*(\d+)/i.exec(asunto); if (ct) out.ct = `CT${ct[1]}`;
    // Lo que viene después de WO y CT: primero el motivo y luego la zona
    const resto = partes.filter(p => !CODIGO_RE.test(p) && !/^CT\s*-?\s*\d+$/i.test(p) && !/^WO\s*-?\s*\d+$/i.test(p));
    out.motivo = resto[0] || '';
    out.zona = resto.slice(1).join(', ');
  }
  // Tabla del cuerpo
  for (let i = 0; i < lineas.length; i++) {
    for (const [campo, re] of ETIQUETAS) {
      if (out[campo] || !re.test(lineas[i])) continue;
      let valor = lineas[i].replace(re, '').replace(/^[^:\t]*[:\t]/, '').replace(/^[\s:]+/, '').trim();
      if (!valor) valor = (lineas.slice(i + 1).find(l => l !== '') || '');
      if (ETIQUETAS.some(([, r]) => r.test(valor))) valor = ''; // la línea siguiente es otra etiqueta
      out[campo] = valor;
    }
  }
  return out;
}

// ── Mediciones del expediente ──

export const ETAPAS_MEDICION = {
  sin_instalar: 'Sin instalar', externa: 'Medida antes de la app', programada: 'Programada', en_campo: 'En campo', descarga_pendiente: 'Descarga pendiente', retirada: 'Retirada',
};

// Mediciones RE1…RE6 que tienen instalación en la app (siempre aparece la primera, aunque no esté instalada)
export function medicionesExpediente(exp, registros, hoy) {
  const p = partesCodigoRE(exp.codigo);
  if (!p) return [];
  const lista = [];
  for (let n = 1; n <= MAX_MEDICIONES; n++) {
    const codigo = codigoMedicion(p.resto, n);
    const { principal: inst, otras } = instalacionesMismoCaso({ codigo }, registros);
    const res = inst?.analisisReclamo?.resultado || null;
    // Puntos adicionales de esta medición (medidor, trafo, tablero…): instalaciones vinculadas al expediente y las que
    // se registraron con el mismo código mientras la principal estaba en campo (sinNombre: falta decir qué punto es)
    const vinculadas = ((exp.id && porReclamo(registros).get(exp.id)) || []).filter(r => Number(r.reclamo.n) === n && (r.reclamo.punto || normalizarCodigo(r.caso) !== codigo));
    const puntos = [...vinculadas, ...otras.filter(r => !vinculadas.includes(r))]
      .sort((a, b) => (a.fechaInstalacion || '').localeCompare(b.fechaInstalacion || ''))
      .map(r => {
        const rp = r.analisisReclamo?.resultado || null; const sinNombre = !r.reclamo?.punto && normalizarCodigo(r.caso) === codigo;
        return { inst: r, nombre: sinNombre ? `${r.serie || r.caso} (mismo código)` : r.reclamo?.punto || r.caso, sinNombre, etapa: etapaInstalacion(r, hoy), resultado: rp, avisos: avisosUsuario(rp) };
      });
    const avisos = [...new Set([...avisosUsuario(res), ...puntos.flatMap(x => x.avisos.map(a => `${a} (${x.nombre})`))])];
    if (!inst && !puntos.length && n !== p.n) continue;
    // Medida antes de la app: FT que no estaba en ella (ftExterno) o reclamo traído del MCI que no salió FT o no se sabe
    // (medidoAntes, domain/traer-casos.js). Después se le puede subir su TXT (inst): da las gráficas y el FebNoPer, pero el caso
    // sigue como lo lleva el equipo, con su fecha de inicio; si el TXT dice otra cosa, se avisa (difiere)
    const externa = n === p.n ? exp.ftExterno || exp.medidoAntes || null : null;
    if (externa) {
      const esFT = !!exp.ftExterno; const est = res?.tension?.estado || ''; const sale = !est ? '' : est === 'FUERA DE TOLERANCIA' ? 'fuera' : /^ERROR/.test(est) ? 'error' : 'dentro';
      const informe = inst?.informeEntregado || (esFT ? { fecha: externa.inicio, externo: true } : externa.informe ? { ...externa.informe, externo: true } : null);
      const ft = esFT || (sale === 'fuera' && !informe); const tension = res?.tension || (esFT ? { febNoPer: typeof externa.febNoPer === 'number' ? externa.febNoPer / 100 : null, estado: 'FUERA DE TOLERANCIA' } : null);
      lista.push({
        n, codigo, inst: inst || null, etapa: inst ? etapaInstalacion(inst, hoy) : 'externa', externa, sinAnalizar: !res, difiere: sale && ft !== (sale === 'fuera') ? sale : '',
        retiroSugerido: null, informeLimite: null, informe, resultado: { ...(res || {}), ...(tension ? { tension } : {}) }, ft, avisos, puntos,
      });
      continue;
    }
    // Remedición de un caso traído que ya se había hecho antes de traerlo (o con la que se cerró): su TXT se sube para la
    // trazabilidad y no pide informe ni plazos
    const traido = exp.traido?.fecha || exp.ft?.antes?.traido; const cerradoAntes = exp.ft?.remedicion?.normalizado === true || !!exp.medidoAntes?.informe;
    if (n > p.n && inst?.fueraDeApp && inst.retirado && traido && (cerradoAntes || (inst.fechaRetiroReal || '9') <= traido)) {
      lista.push({ n, codigo, inst, etapa: etapaInstalacion(inst, hoy), previa: true, retiroSugerido: null, informeLimite: null, informe: inst.informeEntregado || { fecha: inst.fechaRetiroReal, externo: true }, resultado: res, ft: res?.tension?.estado === 'FUERA DE TOLERANCIA', avisos, puntos });
      continue;
    }
    lista.push({
      n, codigo, inst,
      etapa: inst ? etapaInstalacion(inst, hoy) : 'sin_instalar',
      retiroSugerido: inst?.fechaInstalacion ? sumarDias(inst.fechaInstalacion, DIAS_RETIRO_RECLAMO) : null,
      ...limitesMedicion(exp, !lista.length, inst),
      informe: inst?.informeEntregado || null,
      resultado: res,
      ft: res?.tension?.estado === 'FUERA DE TOLERANCIA',
      avisos,
      puntos,
    });
  }
  // En un FT de BT la remedición no lleva informe (confirmado): se cierra con el correo, que ya lleva su resultado
  if (exp.area === 'CPT BT' && lista.some(x => x.ft)) lista.filter(x => x.n > p.n && !x.informe).forEach(x => { x.sinInforme = true; x.informeLimite = null; });
  // La inspección falta si no se marcó y nada posterior dice que ya se hizo (diagnóstico, memo, otro paso o la remedición)
  const m = lista[0];
  // Un informe sin marcar que el caso ya dejó atrás (se mandó, o va en presupuesto u obra) no se pide
  if (m?.inst && !m.externa && !m.informe && informeSupuesto(exp.ft)) Object.assign(m, { informe: { fecha: null, supuesto: true }, informeLimite: null, informeTentativo: false });
  if (m?.informeTentativo) {
    const est = exp.estudio || {}; const rem = lista.find(x => x.n > m.n && x.inst);
    if (!est.diagnostico && !enInforme({ ft: exp.ft, memoHecho: memoHecho(est.memo, exp.ft), remedicionInstalada: rem })) m.inspeccionLimite = sumarDias(m.inst.fechaRetiroReal, DIAS_INSPECCION_RECLAMO);
  }
  lista.forEach(x => { x.plazo = x.informe || !x.informeLimite ? null : x.inspeccionLimite ? { k: 'inspeccion', fecha: x.inspeccionLimite } : { k: 'informe', fecha: x.informeLimite }; });
  return lista;
}

// Subir la medición al sistema: 5 días desde el retiro (confirmado). En un reclamo FT es el paso "Caso subido al sistema";
// en los demás, el que se marca en Control de casos. hecho: { fecha, por } o null
export const subidaReclamo = exp => exp.ft?.sistema || exp.ft?.solucion?.hitos?.subida || null;
// Subida que falta de un reclamo abierto (la misma medición que mira Control de casos): su fecha límite, o null
// Nadie la marcó, pero el memo o el informe ya se hicieron: se da por subida
export const yaEnInforme = e => enInforme({ ft: e.ft, memoHecho: memoHecho(e.estudio?.memo, e.ft), informe: e.resumen.mediciones[0]?.informe, remedicionInstalada: e.resumen.ft?.remedicionInstalada });
export const subidaSupuesta = e => !subidaReclamo(e) && yaEnInforme(e);
export function limiteSubida(e) {
  const m = e.resumen.ft?.medicion || e.resumen.actual;
  return e.resumen.estado === 'cerrado' || m?.externa || m?.previa || subidaReclamo(e) || subidaSupuesta(e) || !m?.inst?.retirado || !m.inst.fechaRetiroReal ? null : sumarDias(m.inst.fechaRetiroReal, PLAZOS_CONTROL.subidaReclamo);
}

// ¿Es la remedición de un FT de BT? No lleva informe: sigue "¿Se normalizó?", la carga al sistema y el correo de cierre
export const remedicionSinInforme = (exp, n, registros, hoy) => exp?.area === 'CPT BT' && medicionesExpediente(exp, registros, hoy).some(m => m.ft && m.n < n);
// Límite del informe de una medición retirada; informeTentativo: todavía no está marcada la inspección de la que se cuenta
export const inspeccionReclamo = exp => exp.ft?.solucion?.hitos?.inspeccion || null;
function limitesMedicion(exp, primera, inst) {
  const retiro = inst?.retirado ? inst.fechaRetiroReal : null; const inspeccion = inspeccionReclamo(exp)?.fecha || null;
  return { informeLimite: fechaInformeReclamo(retiro, { inspeccion, remedicion: !primera }), informeTentativo: !!retiro && primera && !inspeccion };
}

// Resultado de cada medición para la lista (sin entrar al expediente): DT o FT con su FebNoPer (fracción), error de
// nivel de tensión o sin analizar (instalada pero sin análisis). Las que no se han instalado no salen.
export function resultadosMediciones(mediciones) {
  // "Sin analizar" solo cuando ya se retiró (mientras está en campo no hay nada que analizar)
  return mediciones.filter(m => (m.externa && m.ft) || (m.inst && (m.resultado?.tension || m.inst.retirado))).map(m => {
    const t = m.resultado?.tension;
    if (!t?.estado) return { n: m.n, estado: 'pend', feb: null };
    if (/^ERROR/.test(t.estado)) return { n: m.n, estado: 'error', feb: null };
    return { n: m.n, estado: (m.externa ? m.ft : t.estado === 'FUERA DE TOLERANCIA') ? 'ft' : 'dt', feb: typeof t.febNoPer === 'number' ? t.febNoPer : null };
  });
}

// Armónicos o flicker fuera de límite: le toca al usuario (no es FT de la distribuidora)
export function avisosUsuario(res) {
  const out = [];
  if (res?.armonicos?.tension === 'NO CUMPLE') out.push('Armónicos de tensión');
  if (res?.armonicos?.corriente === 'NO CUMPLE') out.push('Armónicos de corriente');
  if (res?.flicker === 'NO CUMPLE') out.push('Flicker');
  return out;
}

// Pasos de la medición actual (la última que existe)
export const PASOS_RECLAMO = [
  ['recibido', 'Recibido'], ['ubicado', 'Ubicado'], ['instalado', 'Instalado'], ['retirado', 'Retirado'], ['analizado', 'Analizado'], ['informe', 'Informe entregado'],
];

// El mismo problema llegó con otro reclamo (exp.mismoCaso = { codigo, fecha, por }): se lleva en aquel caso, así que este no
// cuenta sus 90 días aparte, no sale en el control y no pide nada más. Un caso por su código, de reclamo o de campaña
export function casoPorCodigo(codigo, { campanas = {}, reclamos = {} }) {
  const c = normalizarCodigo(codigo); const id = claveExpediente(c); if (id && reclamos?.[id]) return { clave: 'reclamo', id, caso: reclamos[id] };
  for (const [clave, g] of Object.entries(campanas || {})) { const y = c && Object.entries(g?.casos || {}).find(([, x]) => [x?.codigo, x?.codigoEnte].some(z => z && normalizarCodigo(z) === c)); if (y) return { clave, id: y[0], caso: y[1] }; }
  return null;
}
export function resumenExpediente(exp, registros, hoy) {
  const mediciones = medicionesExpediente(exp, registros, hoy);
  const actual = mediciones[mediciones.length - 1] || null;
  const inst = actual?.inst;
  const hecho = {
    recibido: true,
    ubicado: exp.lat != null && exp.lat !== '' && exp.lng != null && exp.lng !== '',
    instalado: (!!inst && actual.etapa !== 'programada') || !!actual?.externa,
    retirado: !!inst?.retirado || !!actual?.externa,
    analizado: !!actual?.resultado || !!actual?.previa,
    informe: !!actual?.informe || !!actual?.sinInforme,
  };
  const pasos = PASOS_RECLAMO.map(([k, label]) => ({ k, label, ok: hecho[k] }));
  const ft = ftExpediente(exp, mediciones, hoy);
  const informePendiente = mediciones.filter(m => m.inst?.retirado && !m.informe && !m.sinInforme && !m.externa);
  const avisos = [...new Set(mediciones.flatMap(m => m.avisos))];
  // DT con trabajos mandados: sigue abierto hasta que se hagan y se remida (si la remedición sale FT, manda el caso FT)
  const trabajos = trabajosExpediente(exp, mediciones);
  // Medido antes de la app: las coordenadas no hacen falta para darlo por cerrado
  const completo = pasos.every(x => x.ok || (x.k === 'ubicado' && (actual?.externa || actual?.previa))) && (ft ? ft.cerrado : (!trabajos || trabajos.terminado) && (!actual?.informe?.supuesto || exp.ft?.solucion?.estado === 'Finalizado' || !!exp.ft?.solucion?.hitos?.informeAprobado));
  let estado = 'abierto';
  if (ft && !ft.cerrado) estado = 'ft';
  else if (completo) estado = 'cerrado';
  const siguiente = pasos.find(x => !x.ok) || null;
  if (exp.mismoCaso?.codigo) return { mediciones, actual, pasos, siguiente: null, ft: null, informePendiente: [], avisos, trabajos: null, estado: 'cerrado', mismo: exp.mismoCaso.codigo };
  return { mediciones, actual, pasos, siguiente, ft, informePendiente, avisos, trabajos, estado };
}

// FT del expediente: la primera medición fuera de tolerancia; los 90 días corren desde su instalación
// y lo cierra la remedición normalizada (como en los casos regulatorios)
export function ftExpediente(exp, mediciones, hoy) {
  const inicial = mediciones.find(m => m.ft);
  if (!inicial) return null;
  const ft = exp.ft || {};
  const inicio = inicial.externa?.inicio || inicial.inst?.fechaInstalacion || null; // la de antes de la app manda: es la que se reporta
  const limite = inicio ? sumarDias(inicio, DIAS_SOLUCION_FT) : null;
  const cerrado = ft.remedicion?.normalizado === true;
  const rem = mediciones.find(m => m.n > inicial.n && m.inst);
  // La remedición que cuenta para el plazo es la última: si una sale mal se vuelve a medir
  const ult = mediciones.filter(m => m.n > inicial.n && m.inst).at(-1);
  const plazo = plazo90({ inicio: inicio && momento(inicio, inicial.externa ? '' : inicial.inst?.horaInstalacion, inicial.inst?.analisisReclamo?.desde, true), puesta: ult ? momentoInst(ult.inst) : momento(fechaRemedicion(ft)),
    resultado: resultadoRemedicion(analisisDeReclamo(ult), ft.remedicion?.normalizado), cerrado, ...cierreFT(ft), hoy });
  return {
    medicion: inicial, ft, inicio, limite, cerrado, plazo,
    dias: diasCaso(ft, inicio, hoy),
    vencido: plazo.vencido, // con la hora y la remedición (domain/plazo90.js)
    remedicionInstalada: rem ? { codigo: rem.codigo, fecha: rem.inst.fechaInstalacion, retirado: !!rem.inst.retirado, fechaRetiro: rem.inst.fechaRetiroReal || null } : null,
  };
}

// Expedientes guardados con su resumen, del más reciente al más antiguo
export const listaExpedientes = recordada((reclamos, registros, hoy) => {
  return Object.entries(reclamos || {})
    .filter(([, e]) => e?.codigo)
    .map(([id, e]) => ({ id, ...e, resumen: resumenExpediente({ id, ...e }, registros, hoy) }))
    .sort((a, b) => (b.recibido || '').localeCompare(a.recibido || '') || b.codigo.localeCompare(a.codigo));
});

// Casos FT de los reclamos con la misma forma que los de campaña (para Seguimiento FT, Inicio y pendientes)
export function ftReclamos(reclamos, registros, hoy) {
  return listaExpedientes(reclamos, registros, hoy).filter(e => e.resumen.ft).map(e => {
    const f = e.resumen.ft;
    const feb = f.medicion.resultado?.tension?.febNoPer;
    return {
      tipo: 'reclamo', clave: 'reclamo', externo: !!f.medicion.externa, id: e.id, area: e.area, codigo: f.medicion.codigo, codigoCaso: e.codigo, direccion: e.direccion || '', memo: e.estudio?.memo?.codigo || '', memoHecho: memoHecho(e.estudio?.memo, e.ft),
      caso: { nombre: e.nombre, resultado: { febNoPer: typeof feb === 'number' ? Math.round(feb * 10000) / 100 : '' } },
      instId: f.medicion.inst?.id || null, n: f.medicion.n, sinAnalizar: !!f.medicion.sinAnalizar, difiere: f.medicion.difiere || '',
      ft: f.ft, inicio: f.inicio, limite: f.limite, dias: f.dias, plazo: f.plazo, vencido: f.vencido, remedicionInstalada: f.remedicionInstalada, cerrado: f.cerrado,
      remediciones: e.resumen.mediciones.filter(m => m.n > f.medicion.n && m.inst), // con su análisis, para verlo desde el caso
      retiro: f.medicion.externa ? null : f.medicion.inst?.fechaRetiroReal || null, // para subir la medición (5 días) y la inspección (9 días)
    };
  });
}

// Todos los casos FT (campañas y reclamos), abiertos primero y por plazo
export const todosFT = recordada((campanas, reclamos, registros, hoy) => {
  return [...casosFT(campanas, registros, hoy).map(x => ({ tipo: 'campana', ...x })), ...ftReclamos(reclamos, registros, hoy)]
    .sort((a, b) => Number(a.cerrado) - Number(b.cerrado) || (a.limite || '9').localeCompare(b.limite || '9'));
});

// Inspecciones e informes de reclamo por hacer: lo que sigue de cada medición retirada, con su plazo (FT o no). Los casos FT de
// campaña no llevan informe: solo su plazo de 90 días. Ordenados por fecha límite (lo más urgente primero).
export function informesPorEntregar(reclamos, registros, hoy) {
  const lista = [];
  for (const e of listaExpedientes(reclamos, registros, hoy)) {
    for (const m of e.resumen.informePendiente) {
      if (!m.plazo) continue;
      lista.push({ tipo: 'reclamo', id: e.id, codigo: m.codigo, nombre: e.nombre || '', area: e.area, ft: !!m.ft, retiro: m.inst.fechaRetiroReal, k: m.plazo.k, ...conteoPlazo(m.plazo.fecha, hoy) });
    }
  }
  return lista.sort((a, b) => a.limite.localeCompare(b.limite));
}

// Lo que falta para un límite, en palabras
export function conteoPlazo(limite, hoy) {
  const quedan = diasEntre(hoy, limite);
  const f = limite.split('-').reverse().join('/');
  const texto = quedan > 1 ? `Quedan ${quedan} días · toca el ${f}` : quedan === 1 ? `Toca mañana (${f})` : quedan === 0 ? `Toca hoy (${f})` : `Atrasado ${-quedan} ${quedan === -1 ? 'día' : 'días'} (tocaba el ${f})`;
  return { limite, quedan, vencido: quedan < 0, texto };
}

// ── Despacho de reclamos BT a Campos y Servicios ──
// En BT el contratista instala: se le despachan dos equipos por reclamo, uno en el usuario (el principal, con el
// código RE) y otro en el DS (punto adicional "DS" de la misma medición). Aparecen los reclamos de BT abiertos cuya
// medición actual todavía no tiene ninguna instalación.
export const PUNTO_DS = 'DS';
export function reclamosParaDespacho(lista) {
  return lista.filter(e => e.area === 'CPT BT' && e.resumen.estado !== 'cerrado').map(e => {
    const m = e.resumen.mediciones[e.resumen.mediciones.length - 1];
    return m && !m.inst && !m.puntos.length && m.etapa !== 'externa' ? { e, m } : null;
  }).filter(Boolean);
}

// Código del DS del reclamo: el campo "Centro MT/BT o corte" del expediente
export const codigoDS = e => String(e?.corte || '').trim();

// Puntos del estudio que salen solos de un reclamo (pedido del equipo: no volver a subir lo que ya se analizó): las
// instalaciones de la medición FT (en un DT con trabajos, la que los motivó; si no, la última) con su TXT de tensión
// guardado. La principal es el usuario, la del DS el transformador y los demás puntos, muestras. Los datos del punto salen
// de su análisis.
export function puntosEstudioDeReclamo(exp, mediciones) {
  const desde = trabajosExpediente(exp, mediciones)?.desde;
  const m = mediciones.find(x => x.ft && x.inst) || (desde && mediciones.find(x => x.n === desde && x.inst)) || [...mediciones].reverse().find(x => x.inst || x.puntos.length);
  if (!m) return [];
  const datos = (inst, rol, nombre) => {
    const pr = inst.analisisReclamo?.params || {};
    const urb = String(pr.red || '').startsWith('rural') || /^R/i.test(String(exp.urbanidad || '')) ? 'R' : 'U';
    return { instId: inst.id, rol, nombre, fases: Number(pr.fases) || 2, urbanidad: urb, vll: Number(pr.vll) || 240, ...(pr.kva ? { kva: String(pr.kva) } : {}) };
  };
  const conTXT = inst => inst?.id && inst.analisisReclamo?.archivos?.tension;
  const out = [];
  if (conTXT(m.inst)) out.push(datos(m.inst, 'usuario', 'Usuario'));
  m.puntos.filter(x => conTXT(x.inst)).forEach(x => {
    const ds = x.inst.reclamo?.punto === PUNTO_DS;
    out.push(datos(x.inst, ds ? 'transformador' : 'muestra', ds ? codigoDS(exp) || exp.ct || 'Transformador' : x.nombre));
  });
  return out;
}

// Filas del despacho (formato de BT) para un reclamo: usuario y DS. fecha y retiro: ISO (sin retiro, al 8.º día).
export function filasDespachoReclamo(e, m, { fecha, retiro, usuario, ds }) {
  const dmy = iso => iso.split('-').reverse().join('/');
  const base = {
    caso: m.codigo, idUsuario: e.nc || '', direccion: e.direccion || '', medidor: e.medidor || '',
    notas: e.ct || e.corte || '', lat: e.lat != null ? String(e.lat) : '', lng: e.lng != null ? String(e.lng) : '',
    fechaInst: dmy(fecha), fechaRetiro: dmy(retiro || sumarDias(fecha, DIAS_RETIRO_RECLAMO)),
    accesorios: '', multiplicador: '', corrientes: '', conexion: '',
  };
  return [
    { ...base, serie: usuario, lugar: e.nombre || '' },
    // El DS lleva como número el código del DS (el corte del reclamo; pedido del equipo); sin él, el código RE
    { ...base, caso: codigoDS(e) || m.codigo, serie: ds, lugar: `${PUNTO_DS} · ${e.nombre || ''}`, reclamo: { id: e.id, n: m.n, punto: PUNTO_DS } },
  ];
}

// Medición instalada por el contratista que sigue sin retirar: sus fechas reales salen del TXT
export const instaladaPorContratista = r => !!r && r.areaInstalacion === 'Campos y Servicios' && !r.retirado;

// Reclamo BT con punto DS: la planilla es una sola, arriba el usuario y en el recuadro DS el equipo del DS
// (pedido del equipo). Desde cualquiera de las dos instalaciones devuelve { usuario, ds }, o null si no es un par.
export function parUsuarioDS(rec, registros) {
  if (!rec) return null;
  const esDS = rec.reclamo?.punto === PUNTO_DS;
  // El DS lleva su propio código: la medición sale del vínculo con el expediente
  const id = esDS ? rec.reclamo.id : claveExpediente(rec.caso);
  const n = esDS ? Number(rec.reclamo.n) : partesCodigoRE(rec.caso)?.n;
  if (!id || !n) return null;
  const codigo = codigoMedicion(id.slice(3), n);
  const usuario = esDS ? instalacionesMismoCaso({ codigo }, registros).principal : rec;
  const ds = esDS ? rec : registros.filter(r => r.reclamo?.punto === PUNTO_DS && r.reclamo.id === id && Number(r.reclamo.n) === n)
    .sort((a, b) => (b.fechaInstalacion || '').localeCompare(a.fechaInstalacion || ''))[0];
  return usuario && ds ? { usuario, ds } : null;
}

// ── Pantalla de Reclamos (tarjetas con línea de plazos) ──
const f10 = f => (f ? String(f).slice(0, 10) : null);

// Fechas de la medición actual: recibido, instalación, retiro (real o sugerido) y límite del informe (10 días después
// de la inspección; si aún no se hace o no se retira el equipo, el estimado). hecho: ya pasó; tentativo: aún no es la fecha real.
export function lineaPlazosExpediente(e, hoy) {
  const a = e.resumen.actual; const inst = (!a?.externa && !a?.previa && a?.inst) || null;
  const rec = f10(e.recibido);
  const ini = f10(inst?.fechaInstalacion) || f10(a?.externa?.inicio);
  const retReal = inst?.retirado ? f10(inst.fechaRetiroReal || inst.fechaRetiro) : null;
  const ret = retReal || f10(a?.retiroSugerido);
  const lim = a?.sinInforme ? null : a?.informeLimite || (ret ? fechaInformeReclamo(ret, { remedicion: a !== e.resumen.mediciones[0] }) : null);
  const informe = a?.informe ? f10(a.informe.fecha) : null;
  const hitos = [
    rec && { k: 'rec', fecha: rec, hecho: true },
    ini && { k: 'inst', fecha: ini, hecho: true },
    ret && { k: 'ret', fecha: ret, hecho: !!retReal, tentativo: !retReal },
    lim && { k: 'lim', fecha: informe || lim, hecho: !!informe, tentativo: !informe && (!retReal || !!a?.informeTentativo) },
  ].filter(Boolean);
  const fechas = [...hitos.map(h => h.fecha), hoy].sort();
  const desde = fechas[0]; const hasta = fechas[fechas.length - 1];
  const span = Math.max(1, diasEntre(desde, hasta));
  const pos = f => Math.round((diasEntre(desde, f) / span) * 1000) / 10;
  return { hitos: hitos.map(h => ({ ...h, pos: pos(h.fecha) })), hoy: pos(hoy) };
}

// Remedición que se lleva ahora (la última, si no es la primera medición); remidiendo: ya está puesta y falta su resultado
export const remedicionActual = r => (r.actual?.inst && r.actual !== r.mediciones[0] ? r.actual : null);
export const remidiendo = r => { const m = r.estado === 'cerrado' ? null : remedicionActual(r); return !!m && !m.resultado && m.etapa !== 'programada'; };
export const nombreMedicion = m => (m.n === 1 ? 'Medición inicial' : `Remedición ${m.n - 1}`);
// Mes del reclamo ('AAAA-MM'): el de la fecha en que se recibió; sin ella, el de su código (RE1D2026… es de diciembre)
export const mesReclamo = e => (f10(e.recibido) || '').slice(0, 7) || mesFT({ tipo: 'reclamo', codigo: e.codigo });

// Retiro atrasado: el equipo sigue en campo después del retiro sugerido (8.º día)
export const retiroAtrasado = (e, hoy) => { const a = e.resumen.actual; return a?.etapa === 'en_campo' && !!a.retiroSugerido && hoy > a.retiroSugerido; };
// Plazo que corre: el de la inspección y, hecha, el del informe
export const plazoPendiente = e => e.resumen.informePendiente[0]?.plazo || null;
const limitePendiente = e => plazoPendiente(e)?.fecha || null;

// Con algún plazo vencido: la inspección, el informe o la subida al sistema
export const conPlazoVencido = (e, hoy) => [limitePendiente(e), limiteSubida(e)].some(f => f && f < hoy);

// Conteos de arriba (de los abiertos)
export function indicadoresReclamos(lista, hoy) {
  const ab = lista.filter(e => e.resumen.estado !== 'cerrado');
  const lim = e => limitePendiente(e);
  return {
    vencido: ab.filter(e => conPlazoVencido(e, hoy)).length,
    pronto: ab.filter(e => lim(e) && lim(e) >= hoy && diasEntre(hoy, lim(e)) <= 3).length,
    retiro: ab.filter(e => retiroAtrasado(e, hoy)).length,
    ft: ab.filter(e => e.resumen.estado === 'ft').length,
    abiertos: ab.length, cerrados: lista.length - ab.length,
  };
}

// Lo más urgente primero: la fecha que viene (límite del informe o retiro sugerido); sin fecha, al final
export function ordenReclamos(lista) {
  // con la misma fecha, primero el informe (es lo que se penaliza) y luego el retiro
  const clave = e => (limitePendiente(e) ? limitePendiente(e) + '0' : '') || (e.resumen.actual?.etapa === 'en_campo' && e.resumen.actual.retiroSugerido ? e.resumen.actual.retiroSugerido + '1' : '') || '9999';
  return [...lista].sort((a, b) => clave(a).localeCompare(clave(b)) || (b.recibido || '').localeCompare(a.recibido || ''));
}

// Texto para el buscador: datos del expediente (código, nombre, NC, medidor, dirección, corte/DS…), el transformador
// del estudio y los puntos medidos (código y lugar de cada instalación de sus mediciones)
export function textoBusquedaExpediente(e) {
  const partes = Object.values(e).filter(v => typeof v === 'string' || typeof v === 'number');
  partes.push(e.estudio?.trafoCaso, e.estudio?.memo?.codigo);
  trabajosCierre(e.estudio?.cierre).forEach(t => partes.push(t.texto, t.wo));
  (e.resumen?.mediciones || []).forEach(m => { partes.push(m.codigo, m.inst?.caso, m.inst?.lugar); (m.puntos || []).forEach(p => partes.push(p.nombre, p.inst?.caso, p.inst?.lugar)); });
  return partes.filter(v => v !== null && v !== undefined && v !== '').join(' · ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
