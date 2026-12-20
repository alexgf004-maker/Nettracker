// Borrador del informe de un reclamo con lo que la app ya tiene: datos del expediente, de la instalación y el
// análisis de los TXT. Funciones puras: devuelven bloques (títulos, párrafos, tablas y marcas de gráfica) que
// js/docx.js convierte en un Word para terminarlo a mano. Lo que la app no sabe queda como [completar].
// Redacción y artículos citados como en los informes CPT (SIGET, Acuerdo 38-E-2015).
import { diagnosticarArmonicos } from './diagnostico.js';
import { CARGAS, conexion, normalizarInspeccion, CONDICIONES_TABLERO, INSTALACION_GENERAL, kvasTrafos, kvaTotal, LIMITE_TIERRA, lista, marcados, PROTECCIONES, TIPOS_SUBESTACION, veredictoTierra, tensionVsEquipo } from './inspeccion.js';
import { DATI_LIM, estadisticas, LIMITE_PST, P_UMBRAL, percentil, textoP95Corriente, TIPOS_RED, UMBRAL_FT, VDAT_LIM } from './reclamo.js';

export const COMPLETAR = '[completar]';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ORDINAL_FASE = { 1: 'U1', 2: 'U2', 3: 'U3' };

// Números con punto decimal, como en los informes
const n = (v, dec = 2) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(dec));
const pct = (v, dec = 2) => `${n(v, dec)}%`;
// "a, b y c"
export const enumerar = arr => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} y ${arr[arr.length - 1]}`);

// "dd/mm/aaaa hh:mm:ss" → { d, m, a, hora }
function partesFecha(f) {
  const [fecha, hora = ''] = String(f || '').split(' ');
  const [d, m, a] = fecha.split('/').map(Number);
  return d && m && a ? { d, m, a, hora: hora.slice(0, 5) } : null;
}
// Periodo como en los títulos: "16 al 24 de julio del 2026" (o "28 de julio al 3 de agosto del 2026")
export function periodoTexto(inicio, fin) {
  const a = partesFecha(inicio); const b = partesFecha(fin);
  if (!a || !b) return COMPLETAR;
  if (a.a !== b.a) return `${a.d} de ${MESES[a.m - 1]} del ${a.a} al ${b.d} de ${MESES[b.m - 1]} del ${b.a}`;
  if (a.m === b.m && a.d === b.d) return `${a.d} de ${MESES[a.m - 1]} del ${a.a}`;
  if (a.m !== b.m) return `${a.d} de ${MESES[a.m - 1]} al ${b.d} de ${MESES[b.m - 1]} del ${b.a}`;
  return `${a.d} al ${b.d} de ${MESES[b.m - 1]} del ${b.a}`;
}
const fechaCorta = f => { const p = partesFecha(f); return p ? `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.a} ${p.hora}` : '—'; };
const fechaISO = iso => { const [a, m, d] = String(iso || '').split('-'); return a && m && d ? `${d}/${m}/${a}` : COMPLETAR; };
const dma = fechaISO;

// Recomendaciones del informe completo (confirmado): siempre el texto base de protecciones de los informes del equipo,
// y las que salen de los hallazgos de las mediciones y de la inspección. Se editan en el Word.
export const RECOMENDACION_BASE = 'En vista de que el suministro eléctrico se encuentra conectado a redes aéreas desnudas de media tensión y considerando sus características constructivas, dichas redes están expuestas a perturbaciones externas tales como condiciones climáticas adversas, presencia de fauna, maniobras operativas o eventos normales de la red. Por esta razón, la Normativa de Calidad de los Sistemas de Distribución contempla márgenes de tolerancia derivados de la vulnerabilidad inherente de este tipo de infraestructura, y resulta fundamental que los usuarios cuenten con dispositivos de protección que resguarden sus equipos críticos y sensibles. Se recomienda la implementación de sistemas de protección complementarios, principalmente: supresores de transientes de voltaje (SPD) para mitigar sobretensiones de origen atmosférico o de conmutación; dispositivos de protección contra ausencia y desbalance de fases, que aseguren la correcta secuencia y estabilidad del sistema trifásico; y relés de monitoreo y control de voltaje, que permitan la desconexión preventiva de equipos ante condiciones anómalas de tensión o frecuencia.';
export function recomendaciones({ P = [], tableros = [], equipos = [] } = {}) {
  const R = [RECOMENDACION_BASE];
  const noCumple = param => P.filter(pt => pt.concl.some(([nombre, , , ver]) => nombre.startsWith(param) && /^NO CUMPLE/.test(ver)));
  const nombres = pts => enumerar(pts.map(pt => pt.nombre || 'el punto medido'));
  const ft = noCumple('Regulación de tensión');
  if (ft.length) R.push(`La regulación de tensión no cumple en ${nombres(ft)}: ${COMPLETAR} indicar las acciones de DELSUR para normalizarla (regulación de TAP, traslado de carga u otras) y programar la remedición dentro de los 90 días.`);
  const sinDps = tableros.filter(tb => tb.prot && !tb.prot.dps);
  if (equipos.length || sinDps.length) R.push(`Instalar supresores de transientes (SPD) tipo 2 ${sinDps.length ? `en ${enumerar(sinDps.map(tb => `el tablero ${tb.nombre || ''}`.trim()))}` : 'en el tablero general'}${equipos.length ? ' y en los tableros que alimentan los equipos reportados como dañados' : ''}, y revisar periódicamente su indicador de estado.`);
  tableros.filter(tb => veredictoTierra(tb.tierra) === 'NO CUMPLE').forEach(tb => R.push(`Mejorar el sistema de puesta a tierra del tablero ${tb.nombre || ''}: la resistencia medida fue de ${tb.tierra} Ω, por encima del máximo aceptable de ${LIMITE_TIERRA} Ω (NEC 2008).`.replace('tablero :', 'tablero:')));
  const dati = noCumple('Armónicos de corriente');
  if (dati.length) R.push(`La distorsión armónica de corriente supera el límite en ${nombres(dati)}. Le corresponde al usuario revisar sus cargas no lineales (variadores, fuentes electrónicas, iluminación LED) y evaluar filtros de armónicos.`);
  const cargados = P.filter(pt => { const kva = Number(pt.params?.kva) || 0; return kva && pt.t?.carga?.max > kva; });
  if (cargados.length) R.push(`La demanda máxima supera la capacidad del transformador en ${nombres(cargados)}: evaluar el aumento de capacidad o la redistribución de la carga.`);
  return R;
}

// "22290/240" → { texto, factor: 92.875, primario: 22290, secundario: 240 }
export function leerRelacion(txt) {
  const m = String(txt || '').replace(/\s/g, '').match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const primario = Number(m[1]); const secundario = Number(m[2]);
  return secundario > 0 ? { texto: `${m[1]}/${m[2]}`, factor: primario / secundario, primario, secundario } : null;
}

// Intervalo de registro en minutos (el más común entre registros seguidos)
export function intervaloMinutos(t) {
  const cuenta = {};
  for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; if (d > 0) cuenta[d] = (cuenta[d] || 0) + 1; }
  const [mejor] = Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0] || [];
  return mejor ? Number(mejor) : null;
}

// Máximo y mínimo de una serie con la fecha en que ocurrieron
function extremos(v, fechas) {
  let iMax = -1; let iMin = -1;
  v.forEach((x, i) => {
    if (x === null || x === undefined) return;
    if (iMax < 0 || x > v[iMax]) iMax = i;
    if (iMin < 0 || x < v[iMin]) iMin = i;
  });
  return iMax < 0 ? null : { max: v[iMax], fMax: fechas[iMax], min: v[iMin], fMin: fechas[iMin] };
}

// ── Corrientes: desbalance y ciclo diario ──
// Desbalance por intervalo: mayor desviación respecto al promedio de las fases ÷ promedio (solo con corriente).
export function analizarCorrientes(d, fases) {
  const series = fases.map(p => d.I[p]?.v).filter(Boolean);
  if (series.length < 1) return null;
  const porFase = Object.fromEntries(fases.filter(p => d.I[p]).map(p => [p, { ...estadisticas(d.I[p].v), ...extremos(d.I[p].v, d.fechas) }]));
  const desb = [];
  if (series.length > 1) {
    for (let i = 0; i < d.n; i++) {
      const vs = series.map(s => s[i]);
      if (vs.some(x => x === null || x === undefined)) continue;
      const prom = vs.reduce((a, b) => a + b, 0) / vs.length;
      if (prom > 0) desb.push((Math.max(...vs.map(x => Math.abs(x - prom))) / prom) * 100);
    }
  }
  // Promedio de la corriente total por hora del día
  const horas = Array.from({ length: 24 }, () => ({ s: 0, c: 0 }));
  for (let i = 0; i < d.n; i++) {
    const vs = series.map(s => s[i]);
    if (vs.some(x => x === null || x === undefined)) continue;
    const h = partesFecha(d.fechas[i]); if (!h) continue;
    const hh = Number(h.hora.slice(0, 2));
    horas[hh].s += vs.reduce((a, b) => a + b, 0); horas[hh].c++;
  }
  const perfil = horas.map((x, h) => ({ h, prom: x.c ? x.s / x.c : null })).filter(x => x.prom !== null);
  const pico = perfil.reduce((a, b) => (!a || b.prom > a.prom ? b : a), null);
  const valle = perfil.reduce((a, b) => (!a || b.prom < a.prom ? b : a), null);
  const orden = Object.entries(porFase).filter(([, e]) => e.max !== null).sort((a, b) => b[1].max - a[1].max);
  return {
    porFase,
    mayor: orden[0] ? { fase: orden[0][0], max: orden[0][1].max } : null,
    menor: orden.length > 1 ? { fase: orden[orden.length - 1][0], max: orden[orden.length - 1][1].max } : null,
    desbalance: desb.length ? { prom: desb.reduce((a, b) => a + b, 0) / desb.length, p95: percentil(desb, 0.95), max: Math.max(...desb) } : null,
    pico, valle,
  };
}

// "3 fases" o "F1 y F3"
const fasesNo = lista => (lista.length === 3 ? '3 fases' : enumerar(lista.map(f => 'F' + f)));

// "la Fase 1 y la Fase 3" o "las tres fases"
const enFases = (lista, total) => (lista.length === total && total > 1 ? (total === 3 ? 'las tres fases' : 'las dos fases') : enumerar(lista.map(f => 'la Fase ' + f)));
// Agrupa por orden: "H5 (F1 40.00%, F2 50.00%)"
const porOrden = lista => [...new Set(lista.map(o => o.nombre))].map(nom => `${nom} (${lista.filter(o => o.nombre === nom).map(o => `F${o.fase} ${o.texto || pct(o.p95)}`).join(', ')})`);

// Armónicos que no cumplen (orden individual) de una lista del análisis: [{ orden, fase, p95, limite }]
function ordenesFuera(lista, fases) {
  const out = [];
  lista.slice(1).forEach(f => fases.forEach(p => { if (!f.fases[p].cumple) out.push({ nombre: f.nombre.split(' ')[0], fase: p, p95: f.fases[p].p95, limite: f.limite, ...(f.fases[p].cargados !== undefined ? { texto: textoP95Corriente(f, f.fases[p], 2) } : {}) }); }));
  return out;
}

// ── Borrador completo ──
// datos: { exp, inst, params, d, t, arm, hoy }
// parcial: { desde, hasta } si es con la descarga de una medición en curso (informe preliminar)
// primario: { r, nomP, tolP, factor, unHilo, P } si la medición se valida en el primario (su DT/FT es el que cuenta)
// puntos: [{ inst, params, d, t, arm, primario, nombre }] para el informe completo del expediente (varios puntos medidos);
// sin puntos, el borrador es del análisis abierto (inst, params, d, t, arm, primario)
// completo: el informe de calidad del expediente (portada, índice y recomendaciones base; sin la nota del borrador)
// Interrupciones durante la medición (calidad del servicio técnico, como dato): tramos con todas las fases sin tensión
// (bajo el 70 % del nominal). d: lectura con fechas, t y U; [{ inicio, fin, minutos }]
export function interrupcionesMedicion(d, fases, nominal = 120) {
  if (!d?.t?.length || !d.U) return [];
  const fs = (fases || Object.keys(d.U)).map(String).filter(p => d.U[p]?.v);
  if (!fs.length) return [];
  const inv = nominal * 0.7; const n = d.t.length;
  const paso = d.t.length > 1 ? [...d.t.slice(1).map((x, i) => x - d.t[i])].sort((a, b) => a - b)[Math.floor((n - 1) / 2)] : 0;
  const sin = i => fs.every(p => { const v = d.U[p].v[i]; return v === null || v === undefined || v < inv; });
  const out = []; let ini = -1;
  for (let i = 0; i <= n; i++) {
    const si = i < n && sin(i);
    if (si && ini < 0) ini = i;
    if (!si && ini >= 0) { out.push({ inicio: d.fechas?.[ini] || '', fin: d.fechas?.[i - 1] || '', minutos: d.t[i - 1] - d.t[ini] + paso }); ini = -1; }
  }
  return out;
}
const duracionTxt = min => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${Math.round(min % 60)} min` : ''}` : `${Math.round(min)} min`);

// bt: informe de reclamo BT no procedente con el formato del de MT (pedido del equipo): { inspeccion (texto), fotos
// (bloques de fotos del estudio), cierre (frase final) }. La inspección es el texto y luego las fotos ordenadas; sin
// primario; la calidad del servicio son las interrupciones registradas en la medición, como dato.
export function borradorInforme({ exp = {}, inst = {}, params = {}, d = null, t = null, arm = null, hoy = '', parcial = null, primario = null, puntos = null, completo = false, bt = null }) {
  const P = (puntos?.length ? puntos : [{ inst, params, d, t, arm, primario, nombre: inst.reclamo?.punto || '' }]).map((pt, idx) => ({ ...pt, idx, inst: pt.inst || {}, params: pt.params || {}, concl: [], bullets: [] }));
  if (puntos?.length) ({ inst, params, d, t, arm, primario } = P[0]);
  const B = [];
  const h = (texto, nivel = 1) => B.push({ t: 'h', texto, nivel });
  const p = texto => B.push({ t: 'p', texto });
  const vineta = texto => B.push({ t: 'vineta', texto });
  const tabla = (encabezado, filas, opts = {}) => B.push({ t: 'tabla', encabezado, filas, ...opts });
  // g: qué gráfica es y sus límites (js/domain/graficas-informe.js la dibuja y el Word la lleva puesta)
  const grafica = (texto, g = null) => B.push({ t: 'grafica', texto, ...(g ? { g } : {}) });
  const formula = texto => B.push({ t: 'formula', texto });
  // Tabla de armónicos como el resumen compacto del Excel: P95 de cada fase en verde si cumple y en rojo si no
  const tablaArmonicos = (filas, af) => tabla(['Parámetro', 'Límite', ...af.map(f => `Fase ${f}`)], filas.map((f, i) => [
    { v: f.nombre, negrita: i === 0 }, f.limTxt.split(' / ')[0],
    ...af.map(fa => { const x = f.fases[fa]; return { v: x.cargados !== undefined ? textoP95Corriente(f, x) : `${x.p95.toFixed(3)} %`, fondo: x.cumple ? '50C878' : 'FF5050', color: x.cumple ? '003C0A' : '780000', negrita: true }; }),
  ]), { anchos: [26, 14, ...af.map(() => 60 / af.length)] });
  // Interpretación de una gráfica: recuadro gris con barra azul, como en los informes del equipo
  const analisis = texto => B.push({ t: 'analisis', texto });

  const usuario = exp.nombre || params.usuario || COMPLETAR;
  const red = TIPOS_RED[params.red] || TIPOS_RED.urbano_mt;
  const enMT = /_mt$/.test(params.red || 'urbano_mt');
  const tol = red.tol; const tolTxt = `±${Math.round(tol * 100)}%`;
  const nominal = Number(params.nominal) || 0;
  const relV = leerRelacion(params.relV); const relI = leerRelacion(params.relI);
  const fases = t?.fases || arm?.fases || ['1', '2', '3'];
  const periodo = d ? periodoTexto(d.inicio, d.fin) : arm?.n ? periodoTexto(arm.inicio, arm.fin) : COMPLETAR;
  const punto = inst.reclamo?.punto || '';
  const conclusiones = []; const bullets = [];
  const insp = normalizarInspeccion(exp.inspeccion);
  const sub = insp.subestacion || {}; const med = insp.medidor || {};
  const tableros = lista(insp.tableros); const equipos = lista(insp.equipos);
  const minus = x => String(x || '').replace(/^[A-ZÁÉÍÓÚ](?![A-Z\s/])/, c => c.toLowerCase());
  const foto = texto => B.push({ t: 'grafica', texto: texto, foto: true });

  if (completo) {
    // Portada (la arma la acción con el logo y la foto), índice y salto de página
    const ini = P.map(pt => pt.inst.fechaInstalacion).filter(Boolean).sort()[0];
    const fin = P.map(pt => pt.inst.fechaRetiroReal || pt.inst.fechaRetiro).filter(Boolean).sort().pop();
    const dias = ini && fin ? Math.round((new Date(fin + 'T12:00:00Z') - new Date(ini + 'T12:00:00Z')) / 86400000) : null;
    B.push({ t: 'portada', usuario, tipo: exp.motivo || '', referencia: exp.codigo || inst.caso || '', nc: exp.nc || '', periodo: ini && fin ? `${dma(ini)} al ${dma(fin)}${dias ? ` (${dias} ${dias === 1 ? 'día' : 'días'})` : ''}` : COMPLETAR, emision: hoy ? dma(hoy) : COMPLETAR });
    B.push({ t: 'indice' }, { t: 'salto' });
  } else B.push({ t: 'titulo', texto: `${parcial ? 'INFORME PRELIMINAR' : 'INFORME'} DE RECLAMO ${exp.codigo || inst.caso || ''}`.trim(), sub: `${usuario}${exp.ct ? ' · ' + exp.ct : ''}` });
  if (parcial) B.push({ t: 'nota', texto: `Medición en curso: resultados parciales con los datos ${parcial.desde ? `del ${parcial.desde} ` : ''}${parcial.hasta ? `al ${parcial.hasta}` : 'descargados hasta ahora'}. No es la evaluación final; el informe definitivo se hace con la medición completa al retirar el equipo.` });
  if (!completo) B.push({ t: 'nota', texto: `Borrador generado por NetTracker${hoy ? ' el ' + fechaISO(hoy) : ''} con los datos del expediente y el análisis de los TXT${punto ? ` del punto ${punto}` : ''}. Revisar y completar lo marcado ${COMPLETAR} antes de entregar.` });

  // 1. Generalidades
  h('1. GENERALIDADES');
  tabla([completo ? 'Dato' : 'Característica', completo ? 'Valor' : 'Detalle'], [
    ['Usuario', usuario],
    ['NC (ID de usuario)', exp.nc || COMPLETAR],
    ['Dirección', exp.direccion || COMPLETAR],
    ['Referencia eléctrica (CT)', exp.ct || COMPLETAR],
    ['Circuito / Subestación', insp.circuito || insp.subestacionDist ? [insp.circuito || COMPLETAR, insp.subestacionDist || COMPLETAR].join(' / ') : COMPLETAR],
    ['Tensión nominal', nominal ? `${nominal} V` : COMPLETAR],
    ['Urbanidad y red', `${red.label} (${tolTxt})`],
    ['Código de reclamo / WO', [exp.codigo || inst.caso, exp.wo].filter(Boolean).join(' / ') || COMPLETAR],
    ['Tipo de reclamo', exp.motivo || COMPLETAR],
    ...(completo ? [['Tarifa', COMPLETAR]] : []),
  ], { anchos: [35, 65], estilo: completo ? 'ficha' : null });
  if (completo) {
    p(`El presente estudio atiende el reclamo ${exp.codigo || COMPLETAR}${exp.recibido ? `, recibido el ${fechaISO(exp.recibido)}` : ''}. ${COMPLETAR} Describir lo reportado por el usuario y a qué atribuye el problema.`);
    foto('Croquis de ubicación de la referencia eléctrica');
  }

  // 2. Equipo de medición: una tabla por analizador (cada punto medido)
  h('2. EQUIPO DE MEDICIÓN UTILIZADO');
  p(P.length > 1
    ? `Las mediciones de calidad de energía se realizaron mediante ${P.length} analizadores de red instalados durante el período de medición, conectados en ${enumerar(P.map(pt => pt.nombre || pt.inst.lugar || COMPLETAR))}.`
    : `La medición de calidad de energía se realizó mediante un analizador de red conectado en ${punto ? `el punto ${punto}` : 'el punto de entrega del usuario'}.`);
  P.forEach(pt => {
    const ins = pt.inst; const rv = leerRelacion(pt.params.relV); const ri = leerRelacion(pt.params.relI);
    const iT = pt.d ? intervaloMinutos(pt.d.t) : null; const iA = pt.arm?.t ? intervaloMinutos(pt.arm.t) : null;
    tabla(['Característica', 'Detalle'], [
      ['Analizador de redes', [ins.modelo, ins.serie].filter(Boolean).join(': ') || COMPLETAR],
      ['Puntos de conexión', pt.nombre || ins.lugar || COMPLETAR],
      ['Fecha de instalación', fechaISO(ins.fechaInstalacion)],
      ['Fecha de retiro', fechaISO(ins.fechaRetiroReal || ins.fechaRetiro)],
      ['Factor multiplicador', rv || ri ? [rv && `Voltaje= ${rv.texto}`, ri && `Corriente= ${ri.texto}`].filter(Boolean).join('   ') : COMPLETAR],
      ['Intervalo de regulación de tensión', iT ? `${iT} minutos` : COMPLETAR],
      ['Intervalo de armónicos / flicker', iA ? `${iA} minutos` : iT ? `${iT} minutos` : COMPLETAR],
      ['Total de registros', [pt.d && `${pt.d.n} registros (tensión)`, pt.arm?.n && `${pt.arm.n} registros (armónicos)`].filter(Boolean).join(' · ') || COMPLETAR],
    ], { anchos: [35, 65], estilo: completo ? 'ficha' : null });
  });

  // 3. Inspección: en BT el texto de la inspección de la red y después las fotos del estudio (como en MT)
  if (bt) {
    h('3. INSPECCIÓN DE LA RED');
    const lineas = String(bt.inspeccion || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (lineas.length) lineas.forEach(x => (/^[-•]\s*/.test(x) ? vineta(x.replace(/^[-•]\s*/, '')) : p(x))); else p(COMPLETAR);
    (bt.fotos || []).forEach(b => B.push(b));
  }
  if (!bt) {
  // 3. Inspección (checklist del expediente)
  h('3. INSPECCIÓN DE INSTALACIONES DEL USUARIO');
  let sub3 = 0; const h3 = texto => h(`3.${++sub3}. ${texto}`, 2);
  const acomp = insp.firmas?.acompanante || {};
  if (insp.fecha) p(`La inspección se realizó el ${fechaISO(insp.fecha)}${acomp.nombre ? `, en compañía de ${acomp.nombre}${acomp.cargo ? `, ${acomp.cargo}` : ''}, por parte del usuario` : ''}.`);
  h3('Subestación del usuario');
  if (Object.values(sub).some(Boolean)) {
    const total = kvaTotal(sub); const kvas = kvasTrafos(sub); const cant = kvas.length;
    const iguales = kvas.length > 1 && kvas.every(k => k !== null && k === kvas[0]);
    const tipoTx = TIPOS_SUBESTACION[sub.tipo] ? minus(TIPOS_SUBESTACION[sub.tipo]) : COMPLETAR;
    const cantTx = { 1: 'un transformador', 2: 'dos transformadores', 3: 'tres transformadores' }[cant] || 'transformadores';
    let tx = `La subestación en análisis es ${tipoTx}${cant > 1 ? `, conformada por un banco de ${cantTx}` : cant === 1 ? `, conformada por ${sub.tipo === 'tri' ? 'un transformador trifásico' : cantTx}` : ''}${total ? ` con una capacidad nominal total de ${n(total, 0)} kVA` : ''}${cant > 1 && kvas.some(k => k !== null) ? (iguales ? ` (${cant} × ${n(kvas[0], 0)} kVA)` : ` (${kvas.map(k => (k === null ? COMPLETAR : n(k, 0))).join(' + ')} kVA)`) : ''}${sub.montaje ? `, con montaje en ${minus(sub.montaje)}` : ''}.`;
    const pri = conexion(sub, 'conexionPri'); const secu = sub.tipo === 'mono' ? 'monofásica' : conexion(sub, 'conexionSec');
    if (pri || secu) tx += ` ${cant > 1 ? 'El banco presenta' : 'Presenta'} una configuración ${minus(pri) || COMPLETAR} en el lado primario y ${minus(secu) || COMPLETAR} en el lado secundario${sub.vPri || sub.vSec ? `, con tensión ${[sub.vPri && `primaria de ${sub.vPri} V`, sub.vSec && `secundaria de ${sub.vSec} V`].filter(Boolean).join(' y ')}` : ''}.`;
    if (sub.tap) tx += ` Actualmente, ${cant > 1 ? 'los transformadores se encuentran' : 'el transformador se encuentra'} operando con el TAP en ${sub.tap}.`;
    if (sub.notas) tx += ` ${sub.notas}`;
    p(tx);
  } else p(COMPLETAR);
  foto('Subestación del usuario');
  h3('Punto de entrega – medidor de facturación');
  if (Object.values(med).some(Boolean)) {
    let tx = `El medidor de facturación${med.modelo ? ` ${med.modelo}` : ''} opera a través de transformadores de potencial y de corriente${med.rtc ? `, con una relación de transformación de ${med.rtc} en corriente` : ''}${med.rtp ? ` y ${med.rtp} en voltaje` : ''}.${med.serie ? ` El número de serie del equipo de medición corresponde al ${med.serie}.` : ''}`;
    const rtc = leerRelacion(med.rtc);
    if (rtc && relI && Math.abs(rtc.factor - relI.factor) > 1e-9) tx += ` [verificar] La RTC del medidor (${rtc.texto}) no coincide con la relación de corriente usada en la medición (${relI.texto}).`;
    if (med.notas) tx += ` ${med.notas}`;
    p(tx);
  } else p(COMPLETAR);
  foto('Medidor de facturación');
  const gen = marcados(insp.general, INSTALACION_GENERAL); const cargas = marcados(insp.cargas, CARGAS);
  const secos = lista(insp.trafosSecos);
  if (gen.length || cargas.length || insp.cargasOtras || insp.horario || secos.length) {
    h3('Instalaciones del usuario');
    let tx = '';
    if (gen.length) tx += `La instalación cuenta con ${enumerar(gen.map(k => minus(INSTALACION_GENERAL[k])))}. `;
    const cg = [...cargas.map(k => minus(CARGAS[k])), insp.cargasOtras].filter(Boolean);
    if (cg.length) tx += `Entre las cargas principales se identifican ${enumerar(cg)}. `;
    if (insp.horario) tx += `Horario de operación: ${insp.horario}.`;
    if (tx) p(tx.trim());
    if (secos.length) tabla(['Transformador seco', 'Capacidad (kVA)', 'Voltaje primario (V)', 'Voltaje secundario (V)', 'Ubicación / cargas'], secos.map((x, i) => [`${i + 1}`, x.kva || COMPLETAR, x.vPri || COMPLETAR, x.vSec || COMPLETAR, x.ubicacion || '—']), { anchos: [14, 16, 18, 18, 34] });
  }
  tableros.forEach(tb => {
    h3(`Tablero ${tb.nombre || COMPLETAR}`);
    const prot = marcados(tb.prot, PROTECCIONES); const cond = marcados(tb.cond, CONDICIONES_TABLERO).filter(k => k !== 'limpio');
    if (prot.length || tb.protOtras) p(`El tablero cuenta con los siguientes elementos de protección: ${enumerar([...prot.map(k => minus(PROTECCIONES[k])), tb.protOtras].filter(Boolean))}.${prot.length < Object.keys(PROTECCIONES).length ? ` No se identificaron: ${enumerar(Object.keys(PROTECCIONES).filter(k => !prot.includes(k)).map(k => minus(PROTECCIONES[k])))}.` : ''}`);
    if (cond.length) p(`Durante la inspección se observó: ${enumerar(cond.map(k => minus(CONDICIONES_TABLERO[k])))}.`);
    else if (tb.cond?.limpio) p('El tablero se encontró limpio y ordenado.');
    const lect = tb.lect || {};
    const lv = [['v1n', 'V L1-N'], ['v2n', 'V L2-N'], ['v3n', 'V L3-N'], ['v12', 'V L1-L2'], ['v23', 'V L2-L3'], ['v31', 'V L3-L1'], ['i1', 'I L1'], ['i2', 'I L2'], ['i3', 'I L3'], ['in', 'I N']].filter(([k]) => lect[k]);
    if (lv.length) tabla(['Lectura instantánea', ...lv.map(([, l]) => l)], [['Valor', ...lv.map(([k]) => `${lect[k]} ${k.startsWith('i') ? 'A' : 'V'}`)]]);
    if (tb.observaciones) p(tb.observaciones);
    const ver = veredictoTierra(tb.tierra);
    if (ver) {
      p(`Se realizó medición de resistencia a tierra en este punto, obteniéndose un valor de ${tb.tierra} Ω, valor que, conforme al Código Eléctrico Nacional (NEC 2008), adoptado por referencia por la SIGET para la verificación de redes de puesta a tierra, se encuentra ${ver === 'CUMPLE' ? `dentro del límite máximo aceptable (${LIMITE_TIERRA} Ω)` : `por encima del límite máximo aceptable (${LIMITE_TIERRA} Ω)`}.`);
    }
    foto(`Tablero ${tb.nombre || ''}`.trim());
  });
  if (!tableros.length) { h3('Tablero eléctrico'); p(COMPLETAR); }
  h3('Equipo dañado');
  if (equipos.length) {
    equipos.forEach(eq => {
      const nombre = [eq.equipo, eq.marca && `marca ${eq.marca}`, eq.modelo && `modelo ${eq.modelo}`].filter(Boolean).join(', ') || COMPLETAR;
      let tx = `Equipo reportado como dañado: ${nombre}.`;
      if (eq.descripcion) tx += ` ${eq.descripcion}`;
      if (eq.vmin && eq.vmax) tx += ` Rango de voltaje de operación según placa: ${eq.vmin} – ${eq.vmax} V.`;
      if (eq.disponible === 'no') tx += ` Al momento de la inspección${insp.fecha ? ` (${fechaISO(insp.fecha)})` : ''}, el equipo reportado como dañado ya no se encontraba disponible en sitio para su verificación física, por lo que no fue posible constatar de forma directa el tipo o alcance del daño interno.`;
      p(tx);
      foto(`Placa de ${eq.equipo || 'equipo dañado'}`);
    });
    if (equipos.some(eq => eq.monto)) tabla(['Equipo', 'Marca / modelo', 'Monto reclamado'], equipos.map(eq => [eq.equipo || COMPLETAR, [eq.marca, eq.modelo].filter(Boolean).join(' / ') || '—', eq.monto ? `$${eq.monto}` : COMPLETAR]), { anchos: [40, 35, 25] });
  } else p(COMPLETAR);
  }

  // 4. Mediciones
  h(`4. MEDICIONES – ${usuario}`);
  p(`El usuario ${usuario}${exp.direccion ? `, ubicado en ${exp.direccion},` : ''} está asociado a la referencia eléctrica ${exp.ct || COMPLETAR}, alimentado desde el circuito ${insp.circuito || COMPLETAR}${insp.subestacionDist ? ` proveniente de ${insp.subestacionDist}` : ''}.`);

  // Sección 4 (y 5) de cada punto medido; cada punto junta sus filas de conclusiones y sus viñetas
  const multi = P.length > 1;
  const seccion4 = (pt, k) => {
    const { params = {}, d = null, t = null, arm = null, primario = null } = pt;
    const nombre = pt.nombre || '';
    const red = TIPOS_RED[params.red] || TIPOS_RED.urbano_mt;
    const enMT = /_mt$/.test(params.red || 'urbano_mt');
    const tol = red.tol; const tolTxt = `±${Math.round(tol * 100)}%`;
    const nominal = Number(params.nominal) || 0;
    const relV = leerRelacion(params.relV); const relI = leerRelacion(params.relI);
    const fases = t?.fases || arm?.fases || ['1', '2', '3'];
    const periodo = d ? periodoTexto(d.inicio, d.fin) : arm?.n ? periodoTexto(arm.inicio, arm.fin) : COMPLETAR;
    const intT = d ? intervaloMinutos(d.t) : null;
    const conclusiones = pt.concl; const bullets = pt.bullets;
    const grafica = (texto, g = null) => B.push({ t: 'grafica', texto, ...(g ? { g: { ...g, punto: pt.idx } } : {}) });
    // Con varios puntos (confirmado: como el informe con tres transformadores) cada punto lleva su número 4.k y su nombre
    let sub4 = 0; const h4 = texto => (multi ? h(sub4++ === 0 ? `4.${k + 1}. ${texto} – ${nombre}` : `4.${k + 1}.${sub4}. ${texto} – ${nombre}`, 2) : h(`4.${++sub4}. ${texto}`, 2));
    if (d && t?.resumen) {
      const r = t.resumen;
      h4(`Resultados de calidad de energía en ${enMT ? 'media' : 'baja'} tensión – ${periodo}`);
      p(`Con base en la normativa SIGET de la Calidad de Servicio en Sistemas de Distribución (Calidad de Producto Técnico), Artículo 23, referido por el acuerdo 38-E-2015, se establecen los límites admisibles. Debido a que la medición fue tomada en ${enMT ? 'media' : 'baja'} tensión y el usuario está clasificado como ${red.label.split(' / ')[0]}, le corresponde un límite admisible de ${tolTxt}.`);
      p(`Para determinar si el nivel de tensión se encuentra dentro de los parámetros establecidos por la normativa, el artículo 22 del mismo documento indica que este se evaluará mediante la media de los valores eficaces RMS instantáneos medidos en el punto de entrega en un intervalo de tiempo. A continuación, se presenta la media de los valores eficaces medidos en intervalo de ${intT || COMPLETAR} minutos.`);
      grafica(`Perfil de tensión promedio con las bandas de ${tolTxt} (Excel de tensión, hoja "Tensión promedio")`, { tipo: 'tension', nominal, tol, limInf: r.limInf, limSup: r.limSup });
      p(`Para la medición del usuario mostrada en el gráfico anterior, se obtuvo un total de ${r.total} registros, de los cuales se obtuvieron ${r.invalidos} ${r.invalidos === 1 ? 'registro inválido' : 'registros inválidos'} y ${r.ft} ${r.ft === 1 ? 'registro' : 'registros'} fuera de tolerancia, por lo tanto, el FEBNoPer queda de la siguiente manera:`);
      formula(`FEBNoPer = NtrgNoPer / NrgTOT = ${r.ft} / (${r.total} − ${r.invalidos}) × 100% = ${pct(r.febNoPer * 100)}`);
      p('La tabla mostrada a continuación corresponde al resumen estadístico de los registros que conforman el perfil de tensión mostrado en el gráfico:');
      // Sin los registros inválidos (bajo el 70 % del nominal: cortes), que no cuentan en el FEBNoPer y daban "Mín 0.00 V"
      const valida = x => (x === null || x === undefined || (nominal && x < nominal * 0.7) ? null : x);
      const est = Object.fromEntries(fases.map(f => [f, d.U[f]?.v ? estadisticas(d.U[f].v.map(valida)) : t.U.v[f]]));
      tabla(['Parámetro', ...fases.map(f => `U${f} [V]`)], [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => [l, ...fases.map(f => n(est[f]?.[k], 2))]), { anchos: [25, ...fases.map(() => 75 / fases.length)] });
      // Extremos respecto al nominal
      const ext = fases.map(f => ({ f, e: d.U[f]?.v ? extremos(d.U[f].v.map(valida), d.fechas) : null })).filter(x => x.e);
      if (ext.length && nominal) {
        const alto = ext.reduce((a, b) => (b.e.max > a.e.max ? b : a)); const bajo = ext.reduce((a, b) => (b.e.min < a.e.min ? b : a));
        const dev = v => `${v >= nominal ? '+' : '−'}${n(Math.abs(v / nominal - 1) * 100, 2)}% del nominal`;
        analisis(`La tensión promedio más alta fue de ${n(alto.e.max, 2)} V en la fase ${ORDINAL_FASE[alto.f]} (${fechaCorta(alto.e.fMax)}, ${dev(alto.e.max)}) y la más baja de ${n(bajo.e.min, 2)} V en la fase ${ORDINAL_FASE[bajo.f]} (${fechaCorta(bajo.e.fMin)}, ${dev(bajo.e.min)}). La banda admisible es de ${n(r.limInf, 2)} V a ${n(r.limSup, 2)} V.`);
      }
      const cumpleTension = r.febNoPer <= UMBRAL_FT && r.validos > 0;
      conclusiones.push([`Regulación de tensión (${enMT ? 'MT' : 'BT'})`, `${tolTxt} (Art. 22-23)`, `FEBNoPer ${pct(r.febNoPer * 100, 1)}`, cumpleTension ? 'CUMPLE' : 'NO CUMPLE']);
      bullets.push(`Regulación de tensión. En el punto de medición, ${cumpleTension
        ? `la tensión se mantuvo dentro de la banda de tolerancia de ${tolTxt} (Art. 22-23) respecto a la tensión nominal de ${nominal} V durante el período del ${periodo}, con ${r.ft} ${r.ft === 1 ? 'registro' : 'registros'} fuera de tolerancia (FEBNoPer ${pct(r.febNoPer * 100)}, por debajo del 5%). La tensión entregada cumple desde la óptica normativa.`
        : `${r.ft} de ${r.validos} registros válidos quedaron fuera de la banda de ${tolTxt} (Art. 22-23) respecto a la tensión nominal de ${nominal} V durante el período del ${periodo} (FEBNoPer ${pct(r.febNoPer * 100)}, mayor al 5%). La tensión entregada no cumple con la calidad de producto exigida.`}`);

      // Medición validada en el primario (confirmado): la proyección es la que cuenta; la del secundario queda como referencia
      if (primario?.r) {
        const rp = primario.r; const tolP = `±${Math.round(primario.tolP * 100)}%`;
        h4('Resultados proyectados al primario');
        p(`La medición se tomó en el secundario y se proyectó al primario ${primario.unHilo ? `sumando las dos mitades del secundario del transformador monofásico 120/240 V (U1 + U2) y multiplicando por la relación de placa (${params.primarioV})` : `multiplicando la tensión medida por la relación del transformador (${params.primarioV})`}. La evaluación se hace en el primario, con la tensión nominal de ${n(primario.nomP, 0)} V y un límite admisible de ${tolP} para media tensión. ${COMPLETAR} Justificar por qué se valida en el primario.`);
        grafica(`Perfil de tensión promedio en el primario con las bandas de ${tolP} (Excel de tensión, hoja "Primario promedio")`, { tipo: 'primario', nominal: primario.nomP, tol: primario.tolP });
        p(`En el primario se obtuvo un total de ${rp.total} registros, de los cuales ${rp.invalidos} ${rp.invalidos === 1 ? 'registro es inválido' : 'registros son inválidos'} y ${rp.ft} ${rp.ft === 1 ? 'registro' : 'registros'} fuera de tolerancia:`);
        formula(`FEBNoPer (primario) = ${rp.ft} / (${rp.total} − ${rp.invalidos}) × 100% = ${pct(rp.febNoPer * 100)}`);
        const est = primario.P.est; const cols = Object.keys(est);
        tabla(['Parámetro', ...cols.map(k => (k === 'P' ? 'Primario [V]' : `U${k} primario [V]`))], [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => [l, ...cols.map(c => n(est[c]?.[k], 0))]), { anchos: [25, ...cols.map(() => 75 / cols.length)] });
        const cumpleP = rp.febNoPer <= UMBRAL_FT && rp.validos > 0;
        // La conclusión de regulación de tensión sale del primario (reemplaza la del secundario)
        conclusiones.pop(); bullets.pop();
        conclusiones.push(['Regulación de tensión (proyectada al primario)', `${tolP} (Art. 22-23)`, `FEBNoPer ${pct(rp.febNoPer * 100, 1)}`, cumpleP ? 'CUMPLE' : 'NO CUMPLE']);
        bullets.push(`Regulación de tensión. Evaluada en el primario (tensión medida proyectada, nominal ${n(primario.nomP, 0)} V), ${cumpleP
          ? `la tensión se mantuvo dentro de la banda de ${tolP} durante el período del ${periodo}, con ${rp.ft} ${rp.ft === 1 ? 'registro' : 'registros'} fuera de tolerancia (FEBNoPer ${pct(rp.febNoPer * 100)}, por debajo del 5%). En el secundario, como referencia, el FEBNoPer fue de ${pct(r.febNoPer * 100)}.`
          : `${rp.ft} de ${rp.validos} registros válidos quedaron fuera de la banda de ${tolP} durante el período del ${periodo} (FEBNoPer ${pct(rp.febNoPer * 100)}, mayor al 5%). En el secundario, como referencia, el FEBNoPer fue de ${pct(r.febNoPer * 100)}.`}`);
      }

      // Perfil secundario: la tensión de MT sin la relación del TP
      if (enMT && relV) {
        h4('Perfil de tensión secundario');
        p(`Se removió la relación de transformación aplicada en la medición (${relV.texto} = ${n(relV.factor, 3)}) a fin de obtener el valor equivalente de tensión en el lado secundario correspondiente al punto de entrega. ${COMPLETAR} Justificar si es representativo de la tensión en las instalaciones del usuario.`);
        const sec = Object.fromEntries(fases.map(f => [f, estadisticas(d.U[f].v.map(x => (x === null ? null : x / relV.factor)))]));
        const sup = relV.secundario * (1 + tol); const inf = relV.secundario * (1 - tol);
        const fuera = fases.map(f => d.U[f].v.filter(x => x !== null && (x / relV.factor > sup || x / relV.factor < inf)).length);
        grafica(`Perfil de tensión secundario equivalente con las bandas de ${tolTxt} sobre ${relV.secundario} V`, { tipo: 'secundario', factor: relV.factor, nominal: relV.secundario, tol });
        tabla(['Parámetro', ...fases.map(f => `U${f} [V]`)], [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => [l, ...fases.map(f => n(sec[f][k], 2))]), { anchos: [25, ...fases.map(() => 75 / fases.length)] });
        p(`Respecto a ${relV.secundario} V ${tolTxt} (${n(inf, 1)} V a ${n(sup, 1)} V), ${fuera.every(x => x === 0) ? 'ningún registro del secundario equivalente queda fuera de la banda' : `quedan fuera de la banda ${enumerar(fases.map((f, i) => `${fuera[i]} registros en ${ORDINAL_FASE[f]}`))}`}.`);
      }

      // Tensión frente al rango de placa de los equipos dañados
      const factorEq = enMT && relV ? relV.factor : 1;
      equipos.forEach(eq => {
        const r2 = tensionVsEquipo(d.U, fases, eq, factorEq);
        if (!r2) return;
        const nom = eq.equipo || 'equipo dañado';
        h4(`Tensión frente al rango de operación del ${minus(nom)}`);
        const fs = Object.keys(r2.porFase);
        const base = `${factorEq !== 1 ? 'la tensión secundaria equivalente' : 'la tensión medida'}${eq.base === 'ff' ? ' llevada a fase-fase (×√3)' : ''}`;
        grafica(`Perfil de tensión con la banda del ${minus(nom)} (${r2.vmin}–${r2.vmax} V)`, { tipo: 'equipo', vmin: r2.vmin, vmax: r2.vmax, k: (eq.base === 'ff' ? Math.sqrt(3) : 1) / (factorEq || 1), nombre: nom });
        tabla(['Fase', 'Prom [V]', 'Máx [V]', 'Mín [V]', `Sobre ${r2.vmax} V`, `Bajo ${r2.vmin} V`], fs.map(f => { const x = r2.porFase[f]; return [`U${f}`, n(x.prom, 1), n(x.max, 1), n(x.min, 1), pct(x.pArriba * 100, 1), pct(x.pAbajo * 100, 1)]; }), { anchos: [16, 16, 16, 16, 18, 18] });
        p(`Se comparó ${base} con el rango de tensión de entrada admisible del ${minus(nom)} según su placa (${r2.vmin} – ${r2.vmax} V). ${r2.cumple ? `La tensión se mantuvo dentro de ese rango, con a lo sumo ${pct(r2.peor * 100, 1)} del tiempo fuera de él.` : `La tensión estuvo fuera de ese rango hasta el ${pct(r2.peor * 100, 1)} del tiempo, por encima del 5% admitido.`} ${COMPLETAR} Interpretar la responsabilidad (especificación del equipo o calidad del suministro).`);
        conclusiones.push([`Tensión vs. tolerancia del ${minus(nom)} (${r2.vmin}-${r2.vmax} V, dato de fabricante)`, `${r2.vmin}–${r2.vmax} V (fabricante)`, `${pct(r2.peor * 100, 1)} del tiempo fuera de rango`, r2.cumple ? 'CUMPLE' : 'NO CUMPLE']);
      });

      // Corrientes
      const ic = analizarCorrientes(d, fases);
      if (ic) {
        h4('Perfil de corriente medido');
        p(relI ? `Las corrientes se proyectan al primario mediante la RTC verificada (${relI.texto}).` : 'Corrientes promedio por fase en el punto de medición.');
        grafica('Perfil de corrientes promedio (Excel de tensión, hoja "Corriente promedio")', { tipo: 'corriente' });
        tabla(['Parámetro', ...fases.filter(f => ic.porFase[f]).map(f => `I${f} [A]`)], [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, k]) => [l, ...fases.filter(f => ic.porFase[f]).map(f => n(ic.porFase[f][k], 2))]), { anchos: [25, ...fases.map(() => 75 / fases.length)] });
        let txt = '';
        const hora = x => `${String(x % 24).padStart(2, '0')}:00`;
        if (ic.pico && ic.valle && ic.pico.prom > ic.valle.prom) txt += `En promedio, la mayor demanda se presenta entre las ${hora(ic.pico.h)} y las ${hora(ic.pico.h + 1)} horas (${n(ic.pico.prom, 1)} A sumando las fases) y la menor entre las ${hora(ic.valle.h)} y las ${hora(ic.valle.h + 1)} horas (${n(ic.valle.prom, 1)} A). `;
        if (ic.mayor && ic.menor && ic.mayor.max > ic.menor.max) txt += `La fase I${ic.mayor.fase} es la de mayor magnitud (máximo de ${n(ic.mayor.max, 2)} A) e I${ic.menor.fase} la de menor magnitud (máximo de ${n(ic.menor.max, 2)} A). `;
        if (ic.desbalance) txt += `El desbalance de corrientes (mayor desviación respecto al promedio de las fases) fue en promedio de ${pct(ic.desbalance.prom, 1)}, con un percentil 95 de ${pct(ic.desbalance.p95, 1)}.`;
        if (txt) analisis(txt.trim());
      }
    }

    // Flicker
    const pst = t ? fases.filter(f => d?.PST[f]) : [];
    if (pst.length) {
      const p95 = t.pstP95;
      const picos = Object.fromEntries(pst.map(f => [f, d.PST[f].filter(x => x !== null && x > LIMITE_PST).length]));
      const cumple = pst.every(f => p95[f] !== null && p95[f] <= LIMITE_PST);
      const valores = enumerar(pst.map(f => n(p95[f], 4)));
      h4('Perfil de distorsión por efecto parpadeo flicker');
      p('La distorsión flicker debe ser medida por el índice de severidad de efecto de parpadeo a corto plazo (Pst), según el Artículo 41 de la normativa de Calidad del Servicio de los Sistemas de Distribución vigente, y no debe superar el límite unitario. Para este cálculo se han tomado en cuenta el percentil 95% de los registros de Pst medidos.');
      grafica('Perfil de distorsión por efecto parpadeo con el límite Pst = 1 (Excel de tensión, hoja "PST")', { tipo: 'pst' });
      const totalPicos = pst.reduce((a, f) => a + picos[f], 0);
      const fasesTxt = enumerar(pst.map(f => ORDINAL_FASE[f]));
      analisis(`El índice Pst, evaluado por percentil 95, resultó en ${valores} para ${pst.length > 1 ? 'las fases' : 'la fase'} ${fasesTxt} respectivamente, ${cumple ? 'dentro del' : 'por encima del'} límite unitario establecido (Art. 41).${totalPicos ? ` Se ${totalPicos === 1 ? 'observa 1 registro puntual que supera' : `observan ${totalPicos} registros puntuales que superan`} el límite de referencia (${enumerar(pst.filter(f => picos[f]).map(f => `${picos[f]} en ${ORDINAL_FASE[f]}`))}); ${cumple ? 'sin embargo, dado que el criterio normativo de evaluación se basa en el percentil 95 y no en el valor máximo instantáneo, el indicador cumple.' : 'el indicador no cumple.'}` : ''}`);
      conclusiones.push(['Flicker Pst', 'P95 ≤ 1.00 (Art. 41)', pst.map(f => n(p95[f], 3)).join(' / '), cumple ? 'CUMPLE' : 'NO CUMPLE']);
      bullets.push(`Flicker. El índice Pst, evaluado por percentil 95, resultó en ${valores} para ${pst.length > 1 ? 'las fases' : 'la fase'} ${fasesTxt}, ${cumple ? 'dentro del límite unitario establecido (Art. 41). El indicador cumple.' : 'por encima del límite unitario establecido (Art. 41). El indicador no cumple.'}`);
    }

    // Cargabilidad del transformador: STOTAL contra los kVA (de la medición o de la subestación de la inspección)
    const kva = Number(params.kva) || kvaTotal(sub) || 0;
    if (t?.S && t.carga && kva) {
      h4('Perfil de cargabilidad del transformador');
      p(`Se presenta la demanda aparente registrada (STOTAL) frente a la capacidad del transformador de ${n(kva, 0)} kVA y al 85 % de esa capacidad.`);
      grafica('Perfil de cargabilidad del transformador (Excel de tensión, hoja "Cargabilidad")', { tipo: 'cargabilidad', kva });
      tabla(['Parámetro', 'STOTAL [kVA]', '% Capacidad'], [['Máx', 'max'], ['Prom', 'prom'], ['Mín', 'min']].map(([l, x]) => [l, n(t.carga[x], 2), t.carga[x] === null ? '—' : pct((t.carga[x] / kva) * 100, 1)]), { anchos: [30, 35, 35] });
      const cMax = t.carga.max / kva;
      analisis(`La demanda máxima registrada fue de ${n(t.carga.max, 2)} kVA, equivalente al ${pct(cMax * 100, 1)} de la capacidad del transformador${cMax > 1 ? ', por encima de su capacidad nominal' : cMax > 0.85 ? ', por encima del 85 % de su capacidad' : ''}.`);
    }

  };
  const seccion5 = (pt, k) => {
    const { params = {}, d = null, t = null, arm = null, primario = null } = pt;
    const nombre = pt.nombre || '';
    const red = TIPOS_RED[params.red] || TIPOS_RED.urbano_mt;
    const enMT = /_mt$/.test(params.red || 'urbano_mt');
    const tol = red.tol; const tolTxt = `±${Math.round(tol * 100)}%`;
    const nominal = Number(params.nominal) || 0;
    const relV = leerRelacion(params.relV); const relI = leerRelacion(params.relI);
    const fases = t?.fases || arm?.fases || ['1', '2', '3'];
    const periodo = d ? periodoTexto(d.inicio, d.fin) : arm?.n ? periodoTexto(arm.inicio, arm.fin) : COMPLETAR;
    const intT = d ? intervaloMinutos(d.t) : null;
    const conclusiones = pt.concl; const bullets = pt.bullets;
    const grafica = (texto, g = null) => B.push({ t: 'grafica', texto, ...(g ? { g: { ...g, punto: pt.idx } } : {}) });
    // 5. Armónicos
    if (arm?.n) {
      const af = arm.fases;
      if (k === 0) h(`5. ANÁLISIS DE ARMÓNICOS – ${usuario}`);
      // Tensión
      const vdat = arm.tension[0];
      const vdatCumple = af.filter(f => vdat.fases[f].cumple);
      const fueraV = ordenesFuera(arm.tension, af);
      h(`5.${multi ? `${k + 1}.1` : '1'}. Perfil de espectro armónico de voltaje${multi ? ` – ${nombre}` : ''}`, 2);
      grafica('Espectro armónico de voltaje, TDI percentil 95 con el límite SIGET (Excel de armónicos, hoja "Graficos")', { tipo: 'arm_tension' });
      tablaArmonicos(arm.tension, af);
      let tv = `El VDAT total, evaluado por su percentil 95, ${vdatCumple.length === af.length ? `cumple en ${af.length > 1 ? enFases(af, af.length) : 'la fase'}` : `no cumple en ${enFases(af.filter(f => !vdat.fases[f].cumple), af.length)}`} (${enumerar(af.map(f => pct(vdat.fases[f].p95)))} frente al límite de ${VDAT_LIM}%).`;
      const ordenesV = [...new Set(fueraV.map(o => o.nombre))];
      if (fueraV.length) tv += ` ${vdatCumple.length === af.length ? 'No obstante, ' : 'Además, '}${enumerar(ordenesV.map(nom => { const l = fueraV.filter(o => o.nombre === nom); return `el armónico individual ${nom} incumple su límite propio (${pct(l[0].limite)}) en ${enFases(l.map(o => o.fase), af.length)}, con ${l.length === 1 ? 'un valor' : 'valores'} de ${enumerar(l.map(o => pct(o.p95)))}`; }))}.`;
      else tv += ' Ningún armónico individual supera su límite de la Tabla 4.';
      p(tv);
      // Corriente
      const dati = arm.corriente[0];
      const fueraI = ordenesFuera(arm.corriente, af);
      const sinCarga = af.filter(f => !arm.cargados[f]);
      h(`5.${multi ? `${k + 1}.2` : '2'}. Perfil de espectro armónico de corriente${multi ? ` – ${nombre}` : ''}`, 2);
      grafica('Espectro armónico de corriente, DAII percentil 95 con el límite SIGET (Excel de armónicos, hoja "Graficos")', { tipo: 'arm_corriente' });
      tablaArmonicos(arm.corriente, af);
      // El DATI solo se evalúa en las fases con intervalos de P >= 3.5 kW (Art. 49a)
      const conCarga = af.filter(f => arm.cargados[f]);
      let ti = conCarga.length
        ? `El DATI, evaluado por su percentil 95 en los intervalos con potencia mayor o igual a ${P_UMBRAL} kW (Art. 49a), resultó en ${enumerar(conCarga.map(f => pct(dati.fases[f].p95)))} frente al límite de ${DATI_LIM}%, por lo que ${conCarga.every(f => dati.fases[f].cumple) ? 'cumple' : `no cumple en ${enFases(conCarga.filter(f => !dati.fases[f].cumple), af.length)}`}.`
        : `En todo el periodo la potencia fue menor a ${P_UMBRAL} kW, por lo que el DATI no se evalúa (Art. 49a) y cada armónico de corriente se evalúa en amperios (Tabla 5).`;
      if (af.every(f => arm.cargados[f] === arm.n)) ti += ` Todos los intervalos tuvieron una potencia mayor o igual a ${P_UMBRAL} kW.`;
      else ti += ` Hubo ${enumerar(af.map(f => `${arm.cargados[f]} de ${arm.n} intervalos con carga en la Fase ${f}`))}; en los intervalos por debajo de ${P_UMBRAL} kW cada armónico se evalúa en amperios (Tabla 5).`;
      if (sinCarga.length && conCarga.length) ti += ` En ${enumerar(sinCarga.map(f => 'la Fase ' + f))} no hubo intervalos con carga, por lo que el porcentaje no es representativo y la evaluación es en amperios.`;
      if (fueraI.length) ti += ` Incumplen su límite individual ${enumerar(porOrden(fueraI))}.`;
      // Órdenes con mayor contenido de corriente (promedio de las fases del P95)
      // Sin carga en todo el periodo se comparan en amperios
      const enA = arm.regimenCorriente === 'A';
      const dominantes = arm.espectro.map(e => ({ n: e.n, v: af.reduce((s, f) => s + ((enA ? e.daiiA?.[f] : e.daii[f]) || 0), 0) / af.length })).sort((a, b) => b.v - a.v).slice(0, 3).filter(x => x.v > 0);
      if (dominantes.length) ti += ` Los órdenes con mayor contenido armónico de corriente son ${enumerar(dominantes.map(x => `H${x.n} (${enA ? `${n(x.v, 2)} A` : pct(x.v)})`))}.`;
      p(ti);
      tabla(['Indicador', 'Límite', ...af.map(f => `P95 F${f}`), 'Veredicto'], [
        [vdat.nombre, vdat.limTxt, ...af.map(f => pct(vdat.fases[f].p95)), af.every(f => vdat.fases[f].cumple) ? 'CUMPLE' : 'NO CUMPLE'],
        ...[...new Set(fueraV.map(o => o.nombre))].map(nom => { const f = arm.tension.find(x => x.nombre.startsWith(nom + ' ')); return [f.nombre, f.limTxt, ...af.map(x => pct(f.fases[x].p95)), 'NO CUMPLE']; }),
        [dati.nombre, dati.limTxt, ...af.map(f => (dati.fases[f].cargados !== undefined ? textoP95Corriente(dati, dati.fases[f], 2) : pct(dati.fases[f].p95))), af.every(f => dati.fases[f].cumple) ? 'CUMPLE' : 'NO CUMPLE'],
        ...[...new Set(fueraI.map(o => o.nombre))].map(nom => { const f = arm.corriente.find(x => x.nombre.startsWith(nom + ' ')); return [f.nombre, f.limTxt, ...af.map(x => (f.fases[x].cargados !== undefined ? textoP95Corriente(f, f.fases[x], 2) : pct(f.fases[x].p95))), 'NO CUMPLE']; }),
      ], { veredicto: true });

      // Diagnóstico (indicios con su evidencia)
      const dg = diagnosticarArmonicos(arm, { enMT, subestacion: sub, cargas: insp.cargas || {} });
      if (dg?.parrafos.length) {
        h(`5.${multi ? `${k + 1}.3` : '3'}. Diagnóstico${multi ? ` – ${nombre}` : ''}`, 2);
        dg.parrafos.forEach(t => p(t));
        const filasSev = [...dg.severidad.tension.map(x => ['Tensión', x]), ...dg.severidad.corriente.map(x => ['Corriente', x])];
        if (filasSev.length) tabla(['Orden', 'Tipo', 'Límite', 'P95 (fase)', 'Veces el límite', '% del tiempo fuera'], filasSev.map(([tp, x]) => [`H${x.n}`, tp, x.unidad === 'A' ? `${n(x.limite)} A` : pct(x.limite), `${x.unidad === 'A' ? `${n(x.p95)} A` : pct(x.p95)} (F${x.fase})`, `${n(x.veces, 2)}×`, pct(x.pctTiempo, 1)]), { anchos: [12, 14, 16, 22, 18, 18] });
        p(`${COMPLETAR} Revisar los indicios del diagnóstico y redactar la conclusión sobre el origen de la distorsión.`);
      }

      conclusiones.push(['Armónicos de tensión (VDAT)', `${VDAT_LIM}% (Art. 45/Tabla 4)`, af.map(f => pct(vdat.fases[f].p95)).join(' / '),
        vdatCumple.length === af.length ? 'CUMPLE (VDAT total)' : `NO CUMPLE (${fasesNo(af.filter(f => !vdat.fases[f].cumple))})`]);
      if (fueraV.length) conclusiones.push(['Armónicos individuales de tensión', 'Tabla 4 (Art. 45)', porOrden(fueraV).join(' / '), 'NO CUMPLE']);
      const datiNo = af.filter(f => !dati.fases[f].cumple);
      const datiTxt = f => (dati.fases[f].cargados !== undefined ? textoP95Corriente(dati, dati.fases[f], 2) : pct(dati.fases[f].p95));
      conclusiones.push(['Armónicos de corriente (DATI)', `${DATI_LIM}% (Art. 49-51/Tabla 5)`, af.map(datiTxt).join(' / '),
        datiNo.length ? `NO CUMPLE (${fasesNo(datiNo)})` : conCarga.length ? 'CUMPLE' : 'NO APLICA']);
      if (fueraI.length) conclusiones.push(['Armónicos individuales de corriente', 'Tabla 5 (Art. 49-51)', [...new Set(fueraI.map(o => o.nombre))].join(', '), 'NO CUMPLE']);
      bullets.push(`Armónicos de tensión. ${tv}`);
      bullets.push(`Armónicos de corriente. ${conCarga.length ? `El DATI, evaluado por su percentil 95, ${datiNo.length ? `no cumple en ${enFases(datiNo, af.length)}` : 'cumple en todas las fases'} (${enumerar(conCarga.map(f => pct(dati.fases[f].p95)))} frente al límite de ${DATI_LIM}%).` : `La potencia fue menor a ${P_UMBRAL} kW en todo el periodo: el DATI no aplica y los armónicos se evalúan en amperios.`}${fueraI.length ? ` Incumplen su límite individual ${enumerar([...new Set(fueraI.map(o => o.nombre))])}.` : ''}${datiNo.length || fueraI.length ? ' La distorsión armónica de corriente le compete al usuario.' : ''}`);
    }


  };
  P.forEach((pt, k) => seccion4(pt, k));
  P.filter(pt => pt.arm?.n).forEach((pt, k) => seccion5(pt, k));
  // Conclusiones de todos los puntos: con varios, una columna por punto y el veredicto peor
  if (multi) {
    const filas = new Map();
    P.forEach((pt, k) => pt.concl.forEach(([param, lim, res, ver]) => { const f = filas.get(param) || { lim, res: P.map(() => '—'), ver: [] }; f.res[k] = res; f.ver.push(ver); filas.set(param, f); }));
    filas.forEach((f, param) => conclusiones.push([param, f.lim, ...f.res, f.ver.some(v => /^NO CUMPLE/.test(v)) ? f.ver.find(v => /^NO CUMPLE/.test(v)) : f.ver.every(v => v === 'NO APLICA') ? 'NO APLICA' : 'CUMPLE']));
    P.forEach(pt => pt.bullets.forEach(b => bullets.push(b.replace(/^([^.]+)\./, `$1 (${pt.nombre || 'punto'}).`))));
  } else { conclusiones.push(...P[0].concl); bullets.push(...P[0].bullets); }

  // 6 y 7: datos que la app no tiene (en BT: las interrupciones registradas en la medición, como dato)
  h('6. ANÁLISIS DE CALIDAD DEL SERVICIO');
  if (bt) {
    p('Se presentan como dato las interrupciones registradas por los analizadores durante el periodo de medición (registros con todas las fases sin tensión, bajo el 70% del nominal); no se evalúan frente a límites.');
    const filasI = []; const porPunto = [];
    P.forEach(pt => {
      const nom = Number(pt.params?.nominal) || 120;
      const lista = interrupcionesMedicion(pt.d, pt.t?.fases, nom);
      porPunto.push({ pt, lista });
      lista.forEach(x => filasI.push([pt.nombre || COMPLETAR, x.inicio.slice(0, 16), x.fin.slice(0, 16), duracionTxt(x.minutos)]));
    });
    if (filasI.length) tabla(['Punto', 'Desde', 'Hasta', 'Duración'], filasI, { anchos: [30, 25, 25, 20] });
    else p('Durante el periodo de medición no se registraron interrupciones.');
    const res = ({ lista }) => (lista.length ? `${lista.length} (${duracionTxt(lista.reduce((a, x) => a + x.minutos, 0))})` : 'Ninguna');
    conclusiones.push(['Interrupciones durante la medición (dato)', 'Sin límite (dato)', ...porPunto.map(res), 'DATO']);
  } else {
    p(`${COMPLETAR} Interrupciones momentáneas y sostenidas del año y SAIFI/SAIDI frente a los límites.`);
    h('7. ANÁLISIS DEL EVENTO REPORTADO POR EL USUARIO');
    p(`${COMPLETAR} Contraste con la bitácora de operaciones.`);
  }

  // 8. Conclusiones (7 en BT, que no lleva la sección del evento)
  h(bt ? '7. CONCLUSIONES' : '8. CONCLUSIONES');
  const cols = P.length > 1 ? P.length : 1; const fila = (param, lim, res, ver) => [param, lim, ...Array.from({ length: cols }, (_, i) => (i === 0 ? res : '')), ver];
  if (!bt) conclusiones.push(fila('Continuidad (SAIFI/SAIDI)', '8 / 16 h', COMPLETAR, COMPLETAR));
  tableros.forEach(tb => {
    const ver = veredictoTierra(tb.tierra);
    if (ver) conclusiones.push(fila(`Resistencia a tierra — ${tb.nombre || 'tablero'}`, `${LIMITE_TIERRA} Ω (NEC 2008)`, `${tb.tierra} Ω`, ver));
  });
  if (cols > 1) tabla(['Parámetro', 'Límite SIGET', ...P.map(pt => pt.nombre || COMPLETAR), 'Veredicto'], conclusiones, { veredicto: true, anchos: [24, 18, ...P.map(() => 40 / cols), 18] });
  else tabla(['Parámetro', 'Límite SIGET', 'Resultado', 'Veredicto'], conclusiones, { veredicto: true, anchos: [30, 24, 26, 20] });
  bullets.forEach(vineta);
  if (bt) p(bt.cierre || COMPLETAR);

  h(bt ? '8. RECOMENDACIONES' : '9. RECOMENDACIONES');
  // En BT no van las de MT (redes de media tensión, sistema trifásico): las escribe el equipo
  if (bt) p(COMPLETAR);
  else if (completo) recomendaciones({ P, tableros, equipos }).forEach(vineta);
  else p(COMPLETAR);
  return B;
}
