// Formulario de inspección de las instalaciones del usuario (uno por reclamo, en reclamos/{id}/inspeccion).
// Se llena en sitio, genera el PDF del formulario (js/pdf/inspeccion.js) y alimenta la sección 3 del borrador.
// Reglas confirmadas por el equipo:
//   - Subestación monofásica: un transformador, secundario monofásico. Bifásica: dos transformadores (los kVA se
//     suman); secundario delta abierta o estrella de 2 hilos. Trifásica: banco de tres o una unidad trifásica;
//     secundario delta o estrella. Se anota también la conexión del primario.
//   - Resistencia de puesta a tierra: hasta 25 Ω CUMPLE (NEC 2008, 250.56), arriba NO CUMPLE.
//   - Equipo dañado con rango de voltaje de placa: NO CUMPLE si la tensión estuvo fuera del rango más del 5 % del
//     tiempo en alguna fase. Se compara con el secundario equivalente si la medición es en MT con relación TP; si
//     no, con la tensión medida. Opcional ×√3 cuando la placa es fase-fase y la medición fase-neutro.
//   - Fotos fuera de la app. Firmas en pantalla o en blanco para firmar a mano.

export const LIMITE_TIERRA = 25; // Ω
export const UMBRAL_EQUIPO = 0.05; // fracción del tiempo fuera del rango de placa
export const OTRA = 'Otra';

export const TIPOS_SUBESTACION = { mono: 'Monofásica', bi: 'Bifásica', tri: 'Trifásica' };
export const CONSTRUCCION_TRI = { banco: 'Banco de 3 transformadores', unidad: 'Transformador trifásico (1 unidad)' };
export const MONTAJES = ['Poste', 'Pedestal (pad mounted)', 'Caseta o cuarto eléctrico', 'Plataforma o piso'];
export const CONEXIONES_PRI = {
  mono: ['Fase-neutro', 'Fase-fase'],
  bi: ['Estrella abierta', 'Delta abierta'],
  tri: ['Estrella', 'Estrella aterrizada', 'Delta'],
};
export const CONEXIONES_SEC = {
  mono: ['Monofásica'],
  bi: ['Delta abierta', 'Estrella de 2 hilos'],
  tri: ['Delta', 'Estrella'],
};

// Checklists (clave → texto). Lo que no se marca sale como casilla vacía en el formulario.
export const PROTECCIONES = {
  principal: 'Interruptor principal termomagnético',
  derivados: 'Interruptores derivados',
  dps: 'Supresor de transitorios (DPS / TVSS)',
  perdidaFase: 'Relé de pérdida o falla de fase',
  voltaje: 'Relé de sobre/baja tensión',
  desbalance: 'Relé de desbalance de fases',
  guardamotor: 'Guardamotor o relé térmico',
  diferencial: 'Protección diferencial (GFCI / RCD)',
  regulador: 'Regulador de voltaje',
  ups: 'UPS',
  barraTierra: 'Barra de tierra conectada',
  rotulado: 'Circuitos rotulados',
};
export const CONDICIONES_TABLERO = {
  limpio: 'Limpio y ordenado',
  polvo: 'Polvo o material particulado',
  corrosion: 'Corrosión',
  humedad: 'Humedad o filtraciones',
  calentamiento: 'Puntos calientes o evidencia de sobrecalentamiento',
  conexiones: 'Conexiones flojas o deterioradas',
  quemado: 'Evidencia de arco o componentes quemados',
  abierto: 'Tablero sin tapa o expuesto',
};
export const INSTALACION_GENERAL = {
  planta: 'Planta de emergencia',
  transferencia: 'Transferencia automática',
  capacitores: 'Banco de capacitores',
  solar: 'Sistema fotovoltaico',
  trafosSecos: 'Transformadores secos',
  mediaTension: 'Cargas en media tensión',
};
export const CARGAS = {
  motores: 'Motores',
  vfd: 'Variadores de frecuencia',
  clima: 'Aire acondicionado / chiller',
  computo: 'Equipo de cómputo / servidores',
  led: 'Iluminación LED',
  soldadoras: 'Soldadoras',
  hornos: 'Hornos o resistencias',
  refrigeracion: 'Refrigeración',
  bombeo: 'Bombeo',
};
export const LECTURAS = [['v1n', 'V L1-N'], ['v2n', 'V L2-N'], ['v3n', 'V L3-N'], ['v12', 'V L1-L2'], ['v23', 'V L2-L3'], ['v31', 'V L3-L1'], ['i1', 'I L1'], ['i2', 'I L2'], ['i3', 'I L3'], ['in', 'I N']];
export const BASES_EQUIPO = { directa: 'Tensión tal cual', ff: '×√3 (placa fase-fase, medición fase-neutro)' };
export const ROLES_FIRMA = { inspector1: 'Inspector CPT', inspector2: 'Inspector CPT', acompanante: 'Por parte del usuario' };

const num = v => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

// Listas guardadas como objetos con claves de push → arreglo con su clave, en el orden en que se agregaron
export const lista = obj => Object.entries(obj || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => (a.orden || 0) - (b.orden || 0) || a.id.localeCompare(b.id));
export const marcados = (obj, catalogo) => Object.keys(catalogo).filter(k => obj?.[k]);

// Cantidad de transformadores según el tipo
export function cantidadTrafos(sub = {}) {
  if (sub.tipo === 'mono') return 1;
  if (sub.tipo === 'bi') return 2;
  if (sub.tipo === 'tri') return sub.construccion === 'unidad' ? 1 : 3;
  return 0;
}
// kVA de cada transformador (los que corresponden al tipo) y el total
export function kvasTrafos(sub = {}) {
  const n = cantidadTrafos(sub);
  return Array.from({ length: n }, (_, i) => num(sub.kvas?.[i + 1]));
}
export function kvaTotal(sub = {}) {
  const v = kvasTrafos(sub).filter(x => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}
// Conexión elegida (con "Otra" se usa lo escrito)
export const conexion = (sub = {}, lado) => (sub[lado] === OTRA ? sub[lado + 'Otra'] || '' : sub[lado] || '');

export function veredictoTierra(ohm) {
  const v = num(ohm);
  return v === null ? null : v <= LIMITE_TIERRA ? 'CUMPLE' : 'NO CUMPLE';
}

// ¿Tiene la inspección algo capturado?
export function inspeccionVacia(insp) {
  if (!insp) return true;
  const lleno = v => v && (typeof v !== 'object' || Object.values(v).some(lleno));
  return !Object.entries(insp).some(([k, v]) => k !== 'firmas' && lleno(v));
}

// Secciones del formulario con lo que falta en cada una (se abren y cierran en la pantalla). Nada es obligatorio: lo que
// falta sale en blanco en el PDF. Las observaciones y lo que solo aplica a veces no cuentan.
// → [{ k, titulo, detalle, faltan: [], vacia }]
export function seccionesInspeccion(insp = {}, exp = {}) {
  const lleno = v => v !== undefined && v !== null && String(v).trim() !== '';
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`; const junta = (...t) => t.filter(lleno).join(', ');
  const sec = (k, titulo, campos, detalle, vacio) => {
    const faltan = campos.filter(([, v]) => !lleno(v)).map(([n]) => n);
    return { k, titulo, detalle: detalle || vacio, faltan, vacia: !detalle && faltan.length === campos.length };
  };
  const out = [];
  const f = insp.fecha ? String(insp.fecha).split('-').reverse().join('/') : '';
  out.push(sec('visita', 'Visita', [['fecha', insp.fecha], ['hora de inicio', insp.horaInicio], ['hora de finalización', insp.horaFin], ['circuito', insp.circuito], ['subestación de distribución', insp.subestacionDist]],
    junta(f, [insp.horaInicio, insp.horaFin].filter(lleno).join(' a '), insp.circuito), 'Sin fecha'));
  const s = insp.subestacion || {}; const tipo = TIPOS_SUBESTACION[s.tipo]; const total = kvaTotal(s);
  out.push(sec('subestacion', 'Subestación del usuario', !tipo ? [['tipo', '']] : [...(s.tipo === 'tri' ? [['construcción', s.construccion]] : []), ...kvasTrafos(s).map((v, i) => [`kVA del transformador ${i + 1}`, v]), ['montaje', s.montaje],
    ['conexión del primario', conexion(s, 'conexionPri')], ...(s.tipo === 'mono' ? [] : [['conexión del secundario', conexion(s, 'conexionSec')]]), ['tensión primaria', s.vPri], ['tensión secundaria', s.vSec], ['TAP', s.tap]],
  tipo ? junta(tipo, total ? `${total} kVA en total` : '', lleno(s.tap) ? `TAP ${s.tap}` : '') : '', 'Sin tipo'));
  const md = insp.medidor || {}; const algo = ['modelo', 'serie', 'rtc', 'rtp', 'notas'].some(c => lleno(md[c]));
  out.push(sec('medidor', 'Medidor de facturación', [['modelo', md.modelo], ['serie', md.serie || exp.medidor], ['RTC', md.rtc]], algo ? junta(md.modelo, md.serie || exp.medidor, md.rtc ? `RTC ${md.rtc}` : '') || 'Con observaciones' : '', exp.medidor ? `Serie ${exp.medidor}` : 'Sin datos'));
  if (!algo) out[out.length - 1].vacia = true;
  const carga = [...marcados(insp.cargas, CARGAS).map(k => CARGAS[k]), insp.cargasOtras].filter(lleno); const general = marcados(insp.general, INSTALACION_GENERAL).map(k => INSTALACION_GENERAL[k]);
  out.push(sec('instalacion', 'Instalación y cargas', [['cargas principales', carga.join('')], ['horario de operación', insp.horario]], junta(...general, ...carga, insp.horario), 'Sin marcar'));
  const secos = lista(insp.trafosSecos);
  if (insp.general?.trafosSecos || secos.length) out.push(sec('secos', 'Transformadores secos', secos.length ? secos.flatMap((t, i) => [[`kVA del ${i + 1}`, t.kva], [`voltajes del ${i + 1}`, t.vPri && t.vSec]]) : [['agregar el transformador', '']], secos.length ? plural(secos.length, 'transformador', 'transformadores') : '', 'Ninguno'));
  const tb = lista(insp.tableros);
  out.push(sec('tableros', 'Tableros', tb.length ? tb.flatMap((t, i) => [[`nombre del ${i + 1}`, t.nombre], [`resistencia a tierra del ${i + 1}`, t.tierra]]) : [], tb.length ? junta(...tb.map(t => t.nombre || 'Sin nombre')) : '', 'Ninguno'));
  const eq = lista(insp.equipos);
  out.push(sec('equipos', 'Equipo dañado', eq.flatMap((t, i) => [[`nombre del ${i + 1}`, t.equipo], [`rango de placa del ${i + 1}`, t.vmin && t.vmax]]), eq.length ? junta(...eq.map(t => t.equipo || 'Sin nombre')) : '', 'Ninguno'));
  const fi = insp.firmas || {}; const con = Object.keys(ROLES_FIRMA).filter(k => fi[k]?.img).length;
  out.push(sec('firmas', 'Observaciones y firmas', [['firma del inspector', fi.inspector1?.img], ['firma del usuario', fi.acompanante?.img]], junta(con ? plural(con, 'firma', 'firmas') : '', lleno(insp.observaciones) ? 'Con observaciones' : ''), 'Sin firmas'));
  return out;
}

// Firmas que faltan (nombre sin firma en pantalla): se firman a mano en el impreso
export const firmasEnBlanco = insp => Object.keys(ROLES_FIRMA).filter(r => insp?.firmas?.[r]?.nombre && !insp.firmas[r].img);

// Tensión del equipo frente a su rango de placa.
// U: { fase: { v: [...] } } de leerTension; factor: relación TP (1 si no aplica); base: 'directa' | 'ff'
export function tensionVsEquipo(U, fases, { vmin, vmax, base = 'directa' }, factor = 1) {
  const lo = num(vmin); const hi = num(vmax);
  if (lo === null || hi === null || hi <= lo) return null;
  const k = (base === 'ff' ? Math.sqrt(3) : 1) / (factor || 1);
  const porFase = {};
  fases.filter(p => U[p]).forEach(p => {
    const v = U[p].v.filter(x => x !== null && x !== undefined).map(x => x * k);
    const arriba = v.filter(x => x > hi).length; const abajo = v.filter(x => x < lo).length;
    porFase[p] = { n: v.length, arriba, abajo, pArriba: v.length ? arriba / v.length : 0, pAbajo: v.length ? abajo / v.length : 0,
      max: v.length ? Math.max(...v) : null, min: v.length ? Math.min(...v) : null, prom: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null };
  });
  const peor = Math.max(0, ...Object.values(porFase).map(x => x.pArriba + x.pAbajo));
  return { vmin: lo, vmax: hi, porFase, peor, cumple: peor <= UMBRAL_EQUIPO };
}

// Equipos de la medición inicial del reclamo (punto principal y puntos adicionales), para el formulario.
// mediciones: medicionesExpediente(); equipos: inventario (para la viñeta)
export function equiposMedicion(mediciones = [], equipos = []) {
  const m = mediciones.find(x => x.inst || x.puntos?.length);
  if (!m) return { codigo: null, lista: [] };
  const fila = (inst, punto) => {
    const eq = equipos.find(x => x.id === inst.equipoId) || {};
    return { punto, modelo: inst.modelo || eq.modelo || '', serie: inst.serie || eq.serie || '', vineta: eq.vineta || '',
      instalacion: inst.fechaInstalacion || '', retiro: inst.fechaRetiroReal || inst.fechaRetiro || '', retirado: !!inst.retirado };
  };
  return { codigo: m.codigo, lista: [...(m.inst ? [fila(m.inst, 'Punto principal')] : []), ...(m.puntos || []).map(p => fila(p.inst, p.nombre))] };
}

// ── Datos de la primera versión del formulario ──
// Subestación con tipo libre ("Banco de transformadores"…), cantidad y un solo kVA; tableros con protecciones en
// texto; "atendió" en lugar de la firma del acompañante. Se leen como el formato nuevo para no perder lo llenado.
const TIPO_ANTERIOR = {
  'Banco de transformadores': { tipo: 'tri', construccion: 'banco' },
  'Transformador trifásico': { tipo: 'tri', construccion: 'unidad' },
  'Transformador pad mounted': { tipo: 'tri', construccion: 'unidad', montaje: 'Pedestal (pad mounted)' },
  'Transformador monofásico': { tipo: 'mono' },
};
export function subestacionAnterior(sub) {
  if (!sub || !sub.tipo || TIPOS_SUBESTACION[sub.tipo]) return null;
  const base = TIPO_ANTERIOR[sub.tipo] || { tipo: null };
  const cant = Number(sub.cantidad) || 0;
  if (base.tipo === 'tri' && base.construccion === 'banco' && cant === 2) Object.assign(base, { tipo: 'bi', construccion: null });
  const nuevo = { ...base, montaje: base.montaje || sub.montaje || null, kvas: null, cantidad: null, kva: null };
  const n = cantidadTrafos(nuevo);
  if (sub.kva && n) nuevo.kvas = Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, sub.kva]));
  // Conexiones que no existen para el tipo se dejan como "Otra" con lo que decía
  for (const [lado, lista] of [['conexionPri', CONEXIONES_PRI], ['conexionSec', CONEXIONES_SEC]]) {
    const v = sub[lado];
    if (!v || !nuevo.tipo) nuevo[lado] = null;
    else if ((lista[nuevo.tipo] || []).includes(v)) nuevo[lado] = v;
    else { nuevo[lado] = OTRA; nuevo[lado + 'Otra'] = v; }
  }
  return nuevo;
}
export function normalizarInspeccion(insp) {
  if (!insp) return {};
  const out = { ...insp };
  const sub = subestacionAnterior(insp.subestacion);
  if (sub) out.subestacion = { ...insp.subestacion, ...sub };
  if (insp.tableros) {
    out.tableros = Object.fromEntries(Object.entries(insp.tableros).map(([k, t]) => [k, t.protecciones && !t.protOtras ? { ...t, protOtras: t.protecciones } : t]));
  }
  if (insp.atendio && !insp.firmas?.acompanante?.nombre) out.firmas = { ...insp.firmas, acompanante: { ...insp.firmas?.acompanante, nombre: insp.atendio } };
  return out;
}
// Cambios a guardar para dejar la inspección en el formato nuevo (rutas → valores), o null si ya lo está
export function migracionInspeccion(insp) {
  if (!insp) return null;
  const c = {};
  const sub = subestacionAnterior(insp.subestacion);
  if (sub) Object.entries(sub).forEach(([k, v]) => { c['subestacion/' + k] = v ?? null; });
  Object.entries(insp.tableros || {}).forEach(([k, t]) => { if (t.protecciones) { if (!t.protOtras) c[`tableros/${k}/protOtras`] = t.protecciones; c[`tableros/${k}/protecciones`] = null; } });
  if (insp.atendio) { if (!insp.firmas?.acompanante?.nombre) c['firmas/acompanante/nombre'] = insp.atendio; c.atendio = null; }
  return Object.keys(c).length ? c : null;
}
