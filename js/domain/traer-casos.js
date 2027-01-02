// Traer los casos del equipo (propuesta A elegida: "la del resumen"): lee el MCI de todo el año y el Control general, une lo
// que dicen de cada caso y arma lo que se guarda. Reglas confirmadas por el equipo: el MCI manda en el estado y el control en
// las fechas y los códigos; un FINALIZADO del MCI va cerrado aunque el control no tenga la fecha, salvo que su comentario diga
// que falta cargar la remedición o mandar el correo: entonces queda con eso pendiente; el plazo es de 90 días siempre; lo que
// ya está en la app no se cambia, solo se llenan los vacíos; lo que los archivos no traen no se inventa. Funciones puras.
import { ORDEN_ANTES } from './control.js';
import { claveExpediente, partesCodigoRE } from './expedientes.js';
import { normalizar } from './listados.js';
import { codigoCPTI, leerCodigoCPTI } from './memo-bt.js';
import { claveCasoExterno, tipoCasoExterno } from './remediciones.js';
import { diferencias } from './cuadre.js';
import { DEL_CONTROL, DIAS_SOLUCION_FT, fechaRemedicion } from './ft.js';
import { diasEntre, normalizarCodigo, periodoCampana, sumarDias } from './trabajo.js';

export const AREA = 'CPT BT'; // los dos archivos son del área de BT

// ── Celdas ── Una fecha vacía del Excel llega como 0, '_', 'NA', 'PENDIENTE' o #N/A
const VACIO = /^(_+|-+|N\/?A|#N\/A|#REF!|#VALOR!|#VALUE!|PENDIENTE|ESPERA|0)$/i;
export const texto = v => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return VACIO.test(t) ? '' : t; };
// Un monto, también escrito como texto (' $ 1,254.01 '). '' si no hay o es cero
export function dinero(v) {
  if (typeof v === 'number') return v > 0 ? v : '';
  const t = String(v ?? '').replace(/[$,\s]/g, ''); return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : '';
}
const dos = n => String(n).padStart(2, '0');
const isoDe = (a, m, d) => { const f = new Date(Date.UTC(a, m - 1, d)); return f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? `${a}-${dos(m)}-${dos(d)}` : ''; };
export function leerFecha(v) {
  if (v instanceof Date) return Number.isNaN(+v) || v.getFullYear() < 2015 ? '' : `${v.getFullYear()}-${dos(v.getMonth() + 1)}-${dos(v.getDate())}`;
  if (typeof v === 'number') return v > 42000 && v < 60000 ? new Date(Math.round((Math.floor(v) - 25569) * 86400000)).toISOString().slice(0, 10) : '';
  const m = /^\s*(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/.exec(String(v ?? '')); if (m) return isoDe(+m[3], +m[2], +m[1]);
  const i = /^\s*(20\d{2})-(\d{2})-(\d{2})/.exec(String(v ?? '')); return i ? isoDe(+i[1], +i[2], +i[3]) : '';
}
// Una celda puede traer dos códigos (un memo para los dos); con algo más pegado ("-v") no es el del caso
const codigosDe = v => { const t = normalizarCodigo(v); const l = t.match(/(?:CR|RE)\d[1-9OND]20\d{5}(?!\d)/g) || []; return l.length && !t.replace(/(?:CR|RE)\d[1-9OND]20\d{5}/g, '').replace(/[,;/Y&+-]/g, '') ? [...new Set(l)].filter(c => c[2] === '1' && tipoCasoExterno(c)) : []; }; // el de la medición inicial
const nombreHojaFecha = n => { const m = /(\d{1,2})[-_/](\d{1,2})[-_/](20\d{2})/.exec(n); return m ? isoDe(+m[3], +m[2], +m[1]) : ''; };

// Las filas de una hoja como { columna: valor }: cols = { campo: expresión del encabezado }; las primeras son las que la definen
function tabla(filas, cols, obligatorias) {
  const e = (filas || []).slice(0, 12).findIndex(f => { const c = (f || []).map(normalizar); return obligatorias.every(k => c.some(x => cols[k].test(x))); });
  if (e < 0) return null;
  const cab = filas[e].map(normalizar); const en = Object.fromEntries(Object.entries(cols).map(([k, re]) => [k, cab.findIndex(x => re.test(x))]));
  return filas.slice(e + 1).map(f => Object.fromEntries(Object.entries(en).map(([k, i]) => [k, i < 0 ? '' : f?.[i] ?? '']))).filter(f => String(f.codigo).trim());
}

const COLS_MCI = { codigo: /^COD SIGET/, memo: /^COD CPT/, tipo: /^TIPO DE CASO/, estado: /^ESTADO/, nombre: /^CLIENTE/, direccion: /^DIRECCION/, comentario: /^COMENTARIO/, pttoSolicitado: /^FECHA EN QUE SE SOLICITO ELAB/, pttoRecibido: /^FECHA EN QUE SE RECIBIO/,
  ejecSolicitada: /^FECHA EN QUE SE SOLICITO LA PROG/, ri: /^PPTO/, fpe: /^CODIGO FPE/, inicio: /^FECHA EN QUE INICIA/, remedicion: /^INICIO REMEDICION/, monto: /^MONTO COMPENSACION/ };
const COLS_FT = { codigo: /^NUMERO SIGET/, nc: /^ID DEL USUARIO/, memo: /^MEMORANDO/, nombre: /^NOMBRE/, ds: /^TRANSFORMADOR/, direccion: /^DIRECCION/, compensacion: /^COMPENSACION A/, inicio: /^INICIO DE CASO/, trabajo: /^TIPO DE TRABAJO/, cierre: /^FECHA CIERRE/,
  memoEnviado: /^FECHA ENVIO DE INFORME/, memoAprobado: /^FECHA (DE )?APROBACION (DE )?INFORME/, descripcion: /^DESCRIPCION DE TRABAJO/, pttoSolicitado: /^FECHA (DE )?SOLICITUD DE ELABORACION/, pttoRecibido: /^FECHA DE ENTREGA DE PRES/, ri: /^#\s?RI/, ptto: /^#\s?PTTO/,
  pttoAprobado: /^FECHA DE APROBACION DE PRES/, ejecSolicitada: /^FECHA DE SOLICITUD DE EJEC/, ejecucion: /^FECHA DE EJECUCION/ };
const COLS_RE = { codigo: /^NUMERO SIGET/, nc: /^ID DEL USUARIO/, memo: /^MEMORANDO/, nombre: /^NOMBRE/, ds: /^TRANSFORMADOR/, direccion: /^DIRECCION/, solicitud: /^TIPO DE SOLICITUD/, inicio: /^INICIO DE CASO/, trabajo: /^TRABAJO/, cierre: /^FECHA CIERRE/ };
const COLS_EJ = { codigo: /^COD SIGET/, memo: /^MEMORANDO/, ptto: /^PTTO$/, ri: /^#\s?RI/, ds: /^TRANSFORMADOR/, descripcion: /^DESCRIPCION/, compensacion: /^COMPENSACION/, ejecSolicitada: /^SOLICITUD ENVIADA/, ejecucion: /^FECHA PROGRAMADA/ };

const hojasDe = (libro, cols, obligatorias) => (libro?.orden || []).map(n => [n, tabla(libro.hojas[n], cols, obligatorias)]).filter(([, f]) => f);
export const esControlGeneral = libro => hojasDe(libro, COLS_FT, ['codigo', 'cierre', 'memoEnviado']).length > 0;
export const esMCI = libro => hojasDe(libro, COLS_MCI, ['codigo', 'estado', 'comentario']).some(([n]) => nombreHojaFecha(n));

// ── MCI ── Cada caso con lo último que dijo y en qué hoja. { fecha, casos: Map(código → { …fila, fecha }), otros: [códigos] }
export function leerMCI(libro) {
  const hojas = hojasDe(libro, COLS_MCI, ['codigo', 'estado', 'comentario']).map(([n, f]) => [nombreHojaFecha(n), f]).filter(([f]) => f).sort((a, b) => a[0].localeCompare(b[0]));
  const casos = new Map(); const fecha = hojas.at(-1)?.[0] || ''; const otros = new Set();
  hojas.forEach(([f, filas]) => filas.forEach(r => {
    const codigos = codigosDe(r.codigo);
    if (!codigos.length) { if (f === fecha && /[A-Z]/i.test(String(r.codigo)) && !VACIO.test(String(r.codigo).trim())) otros.add(texto(r.codigo)); return; }
    // Lo que una hoja ya no trae (código del memo, tipo, dirección…) queda como la última vez que lo dijo
    codigos.forEach(codigo => { const antes = casos.get(codigo) || {}; const x = { fecha: f };
    ['memo', 'tipo', 'nombre', 'direccion', 'ri', 'fpe'].forEach(k => { x[k] = texto(r[k]) || antes[k] || ''; });
    ['pttoSolicitado', 'pttoRecibido', 'ejecSolicitada', 'inicio', 'remedicion'].forEach(k => { x[k] = leerFecha(r[k]) || antes[k] || ''; });
    x.monto = dinero(r.monto) || antes.monto || '';
    x.dice = String(r.estado ?? '').replace(/\s+/g, ' ').trim(); x.estado = normalizar(x.dice); x.comentario = texto(r.comentario) || antes.comentario || '';
    if (!x.dice && antes.fecha === f) { x.dice = antes.dice; x.estado = antes.estado; } // repetido en la misma hoja, sin estado
    if (REMEDIDO.test(x.estado)) { x.ya = antes.ya || f; x.sinRemedir = antes.sinRemedir || ''; } else { x.ya = ''; x.sinRemedir = f; }
    casos.set(codigo, x); });
  }));
  return { fecha, casos, otros: [...otros] };
}

// ── Control general ── { ft, re: Map(código → fila), otros }. Una fila repetida solo llena lo que a la primera le falta
const FECHAS = ['inicio', 'cierre', 'memoEnviado', 'memoAprobado', 'pttoSolicitado', 'pttoRecibido', 'pttoAprobado', 'ejecSolicitada', 'ejecucion'];
function juntar(m, filas, otros) {
  filas.forEach(r => {
    const codigos = codigosDe(r.codigo); if (!codigos.length) { const t = texto(r.codigo); if (/^[A-Z]{2,}[\d-]/i.test(t)) otros.add(t); }
    codigos.forEach(codigo => { const x = m.get(codigo) || {};
    Object.entries(r).forEach(([k, v]) => { if (k === 'codigo') return; const w = FECHAS.includes(k) ? leerFecha(v) : k === 'compensacion' ? dinero(v) : texto(v); if (w && !x[k]) x[k] = w; });
    m.set(codigo, x); });
  });
}
export function leerControlGeneral(libro) {
  const ft = new Map(); const re = new Map(); const ej = new Map(); const otros = new Set();
  hojasDe(libro, COLS_FT, ['codigo', 'cierre', 'memoEnviado']).forEach(([, f]) => juntar(ft, f, otros));
  hojasDe(libro, COLS_RE, ['codigo', 'solicitud', 'cierre']).forEach(([, f]) => juntar(re, f, otros));
  hojasDe(libro, COLS_EJ, ['codigo', 'ri', 'ptto', 'ejecSolicitada']).forEach(([, f]) => juntar(ej, f, otros));
  return { ft, re, ej, otros: [...otros] };
}

// ── Estado del MCI → estado de la app y hasta qué paso ya llegó ── (paso: de ORDEN_ANTES)
const ESTADOS = [
  [/^REMEDICION FT/, 'Remedición FT (penalizado)', 'remedicion'],
  [/^(REMEDICION DT|PENDIENTE FINALIZAR|(A |PENDIENTE )?CARGAR|A CARGAR|ACTUALIZAR EN SISTEMA|ELABORACION DE INFORME DE CIERRE)/, 'Remedición DT', 'normalizado'],
  [/^(REMIDIENDO|REVISION REMEDICION)/, 'Remidiendo', 'remedicion'],
  [/^(A REMEDIR|NUEVA REMEDIC)/, 'Remidiendo', 'ejecutado'],
  [/^(AVANCES? DE OBRA|EN EJECUCION)/, 'Avances de obra', 'ejecSolicitada'],
  [/^(GESTION (DE )?EJECUCION|GENERAR RI)/, 'Gestión de ejecución', 'memoAprobado'],
  [/^APROBACION (DE )?(PTTO|PRESUP)/, 'Aprobación de presupuesto', 'pttoRecibido'],
  [/^(ELABORACION|MODIFICACION|REVISION) (DE )?(PTTO|PPTTO|PRESUP)/, 'Elaboración de PTTO', 'memoAprobado'],
  [/^APROBACION (DE )?INFORME,? DELSUR|^GESTION DELSUR/, 'Aprobación de informe DELSUR', 'memoEnviado'],
  [/^(APROBACION|REVISION) (DE )?INFORME|^ELABORACION (DE )?INFORME/, 'Elaboración de informe', 'inspeccion'],
  [/^INSPEC/, 'Inspección', ''],
  [/^(ANALISIS|PROCESA|A REPORTAR|A ENTREGAR|REVISION DE (DATA|RESULT)|RESULTADOS|ENTREGA DE DATA|LEVANTAMIENTO)/, 'Inspección', ''],
  [/^(A MEDIR|MIDIENDO)/, 'Midiendo', ''],
  [/^ESPERA/, 'Espera', ''],
];
export const estadoDeMCI = t => { const e = ESTADOS.find(([re]) => re.test(normalizar(t))); return e ? { estado: e[1], paso: e[2] } : { estado: '', paso: '' }; };
const FINALIZADO = /^FINALI/;
// Ya con la remedición puesta. Si después sale FT o vuelve a otro paso, se cuenta de nuevo
const REMEDIDO = /^(REMIDIENDO|REVISION REMEDICION|FINALI|REMEDICION DT|PENDIENTE FINALIZAR|(A |PENDIENTE )?CARGAR|ACTUALIZAR EN SISTEMA|ELABORACION DE INFORME DE CIERRE)/;
// Un FINALIZADO al que le falta algo, según su comentario: lo más reciente va primero y lo viejo ("Pendiente fecha…") no cuenta
export function faltaDelCierre(comentario) {
  const t = normalizar(comentario).slice(0, 200);
  if (/PENDIENTE (DE |A )?(SUBIR|CARGAR|CARGA)|A CARGAR A/.test(t)) return 'cargar';
  return /PENDIENTE (DE )?(ENVIAR |MANDAR )?(EL )?CORREO DE CIERRE|FALTA (EL )?CORREO/.test(t) ? 'correo' : '';
}
// Reclamo que se midió y salió dentro de tolerancia: lleva informe no procedente y no es FT
const NO_PROCEDE = /^(I?NP|NO PROCEDENTE)$/;
const trabajoDe = t => (/^MAYOR/.test(normalizar(t)) ? 'mayor' : /^(MENOR|TAP)/.test(normalizar(t)) ? 'menor' : '');
const medidorDe = t => (/^\d{5,}-/.test(texto(t)) ? texto(t).replace(/\s*\(.*$/, '') : '');
const dsDe = t => { const m = /(DS|CT)\s?-?(\d{3,7})/i.exec(texto(t)); return m ? m[1].toUpperCase() + m[2] : ''; };

// Lo que el comentario del MCI dice y no está en ninguna columna: la fecha en que se pidió el presupuesto, y si el caso ya está
// en el FNE o falta agregarlo. El comentario no trae el año: es el de la hoja, o el anterior si quedaría después de ella
const fechaDicha = (re, t, hoja) => { const m = re.exec(normalizar(t)); if (!m || !hoja) return ''; const a = +hoja.slice(0, 4); const f = isoDe(a, +m[2], +m[1]); return f && f > hoja ? isoDe(a - 1, +m[2], +m[1]) : f || ''; };
const PIDIO = /(?:PTTO|PRESUPUESTO) SOLICITADO (?:EL )?(\d{1,2})\/(\d{1,2})/;
export const enElFNE = t => { const c = normalizar(t).slice(0, 160); return /\bA(NEXAD|GREGAD|GRAGAD)[OA] (A|AL|EN|EN EL) FN[EG]\b|\bYA ESTA EN (EL )?FNE\b/.test(c) ? 'si' : /\bAGREGAR\b[^.]{0,40}\bFNE\b/.test(c) ? 'falta' : ''; };

// ── Unir los dos archivos ── Un caso por código con todo lo que se sabe de él y las preguntas que quedan
// (dudas: [{ k, porque, opciones: [[valor, texto]…], valor }]). hoy: para no tomar como ejecutado algo programado
export function unirCasos(mci, control) {
  const codigos = [...new Set([...mci.casos.keys(), ...control.ft.keys(), ...control.re.keys(), ...control.ej.keys()])].sort();
  return codigos.map(codigo => {
    const m = mci.casos.get(codigo); const f = control.ft.get(codigo); const r = control.re.get(codigo); const e = control.ej.get(codigo) || {};
    const c = f || r || {}; const es = tipoCasoExterno(codigo); const vivo = !!m && m.fecha === mci.fecha; const deCierre = /^ELABORACION (DE )?INFORME$/.test(m?.estado || '') && /^(HACER |ELABORAR )?INFORME DE CIERRE\b/.test(normalizar(m?.comentario)); // ya se remidió y salió DT
    const estado = deCierre ? 'ELABORACION DE INFORME DE CIERRE' : m?.estado || ''; const dice = (m?.dice || '').toLowerCase(); const fin = FINALIZADO.test(estado);
    const dudas = []; const duda = (k, porque, opciones, valor = opciones[0][0]) => dudas.push({ k, porque, opciones, valor });
    const de = k => texto(f?.[k]) || texto(r?.[k]) || ''; const np = es === 'reclamo' && (NO_PROCEDE.test(normalizar(f?.trabajo)) || /NO PROCEDENTE/.test(normalizar(m?.comentario).slice(0, 120)));

    // ¿Está abierto?
    let fase = 'cerrado';
    if (vivo && !fin) {
      fase = estadoDeMCI(estado).paso === 'normalizado' ? 'cargar' : 'activo';
      if (f?.cierre) { duda('cierre', `El MCI todavía lo trae (${dice}) y el control lo cerró el ${dma(f.cierre)}`, [['cerrado', 'Cerrado'], [fase, 'Sigue abierto']]); fase = 'cerrado'; }
    } else if (fin && vivo) {
      const falta = np ? '' : faltaDelCierre(m.comentario);
      if (falta) { fase = falta; duda('cierre', falta === 'cargar' ? 'Finalizado en el MCI, pero falta cargar la remedición al sistema' : 'Finalizado en el MCI, pero falta el correo de cierre', [[falta, falta === 'cargar' ? 'Falta cargarla' : 'Falta el correo'], ['cerrado', falta === 'cargar' ? 'Ya se cargó' : 'Ya se mandó']]); }
    } else if (m && !fin && f && !np && !f.cierre) {
      const p = estadoDeMCI(estado).paso; const rem = p === 'remedicion' || p === 'normalizado';
      fase = rem ? 'cargar' : 'cerrado';
      duda('cierre', `Salió del MCI el ${dma(m.fecha)} (${dice || 'sin estado'}) y el control no tiene fecha de cierre`, rem ? [['cargar', 'Falta cargarla'], ['cerrado', 'Ya se cargó']] : [['cerrado', 'Cerrado'], ['activo', 'Sigue activo']]);
    } else if (!m && f && !np && !f.cierre) { fase = 'fuera'; duda('cierre', 'No sale en ningún MCI y el control no tiene fecha de cierre', [['fuera', 'No traerlo'], ['activo', 'Está activo']]); }

    // ¿Es FT? Los CR siempre; un reclamo, si está en la hoja de casos FT del control y no es un no procedente
    let ft = es === 'campana' || (!!f && !np) || (/\bFT\b/.test(normalizar(m?.tipo)) && !np);
    if (vivo && !fin && !ft && !np && !/^(A MEDIR|MIDIENDO)/.test(estado)) duda('ft', `${cap(dice)} en el MCI, pero no está en la hoja de casos FT`, [['no', 'No se sabe'], ['si', 'Salió FT']]);

    // Desde cuándo: la fecha del control; si el MCI dice otra, se pregunta
    const inicio = c.inicio || r?.inicio || m?.inicio || '';
    const cierra = fase === 'cerrado' && !dudas.length; if (m?.inicio && inicio && m.inicio !== inicio && !cierra) duda('inicio', 'La fecha de inicio no es la misma en los dos archivos', [[inicio, dma(inicio)], [m.inicio, dma(m.inicio)]]);
    if (vivo && !inicio && fase !== 'cerrado') dudas.push({ k: 'sinInicio', porque: 'Ningún archivo trae la fecha de inicio' });

    // Código del memo
    const cod = t => { const k = leerCodigoCPTI(t); return k ? codigoCPTI(k.n, k.anio) : /^CPT/i.test(texto(t)) ? texto(t).toUpperCase() : ''; };
    const memoC = cod(f?.memo) || cod(r?.memo) || cod(e.memo); const memoM = cod(m?.memo); const memo = memoC || memoM;
    if (memoC && !memoM && vivo) duda('memo', 'En espera de código en el MCI; el control ya lo tiene', [[memoC, corto(memoC)], ['', 'Sin código']]);
    else if (memoC && memoM && memoC !== memoM && !cierra) duda('memo', 'El código del memo no es el mismo en los dos archivos', [[memoC, corto(memoC)], [memoM, corto(memoM)]]);

    const ri = [...new Set([de('ptto'), e.ptto, de('ri'), e.ri, m?.ri].flatMap(t => String(t || '').match(/\d{2}-\d{4}\s?\/\s?\d+|RI\s?-?\d{5,}/gi) || []).map(t => t.replace(/\s/g, '').toUpperCase()))].join(' ');
    // El monto a 90 días: el del control y, en los de campaña que ahí no lo tienen, el de la solicitud de ejecución o el del MCI
    const monto = f?.compensacion || (es === 'campana' && (e.compensacion || m?.monto)) || 0;
    // Sin fecha de cierre en el control, la de inicio de la remedición del MCI (a veces trae ahí la del inicio del caso)
    const cierre = f?.cierre || (r?.cierre && leerFecha(r.cierre)) || ''; const remedicion = !cierre && inicio && m?.remedicion > inicio ? m.remedicion : '';
    const fechas = {}; ['memoEnviado', 'memoAprobado', 'pttoSolicitado', 'pttoRecibido', 'pttoAprobado', 'ejecSolicitada'].forEach(k => { fechas[k] = f?.[k] || e[k] || m?.[k] || ''; });
    const pide = /PTTO|PRESUP/.test(estado); if (vivo && pide && !fechas.pttoSolicitado) fechas.pttoSolicitado = fechaDicha(PIDIO, m.comentario, m.fecha);
    return {
      codigo, tipo: es, ft, np, fase, dudas, vivo, estado, dice: m?.dice || '', estadoFecha: m?.fecha || '', comentario: m?.comentario || '', inicio, cierre, remedicion, remedida: m?.ya && !cierre && !remedicion ? sinVacios({ ya: m.ya, antes: m.sinRemedir }) : null, memo, ri, fpe: texto(m?.fpe), fechas, ejecucion: f?.ejecucion || e.ejecucion || '',
      trabajo: vivo && pide ? 'mayor' : trabajoDe(f?.trabajo) || (vivo && /^GENERAR RI/.test(estado) ? 'menor' : ''), fne: vivo && /EJECUCION/.test(estado) ? enElFNE(m.comentario) : '', // en presupuesto: lo lleva, aunque el control diga menor
      compensacion: monto ? Math.round((monto / DIAS_SOLUCION_FT) * 10000) / 10000 : null, descripcion: texto(f?.descripcion) || texto(e.descripcion), solicitud: texto(r?.solicitud) || texto(m?.tipo),
      nombre: de('nombre') || m?.nombre || '', nc: /^\d{5,}$/.test(de('nc')) ? de('nc') : '', direccion: de('direccion') || m?.direccion || '', ds: dsDe(de('ds')) || dsDe(e.ds), medidor: medidorDe(f?.trabajo) || medidorDe(r?.trabajo),
    };
  });
}
const dma = f => f.split('-').reverse().join('/');
const cap = t => { const s = String(t || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
const corto = c => c.replace(/-20\d{2}$/, '');

// Lo que se eligió en "Por decidir": { [código]: { [k]: valor } }
export function resolver(caso, elegido = {}) {
  const v = k => { const d = caso.dudas.find(x => x.k === k && x.opciones); return d ? elegido[k] ?? d.valor : undefined; };
  const de = (k, si) => { const x = v(k); return x === undefined ? si : x; };
  return { ...caso, fase: de('cierre', caso.fase), ft: v('ft') === undefined ? caso.ft : v('ft') === 'si', inicio: de('inicio', caso.inicio), memo: de('memo', caso.memo) };
}

// ── Contra lo que ya hay en la app ──
export function buscarEnApp(caso, { campanas = {}, reclamos = {} }, indice = indiceApp({ campanas, reclamos })) { return indice.get(claveBusca(caso.codigo)) || null; }
const claveBusca = codigo => { const p = partesCodigoRE(codigo); return p ? `RE-${p.resto}` : normalizarCodigo(codigo); };
export function indiceApp({ campanas = {}, reclamos = {} }) {
  const m = new Map();
  Object.entries(campanas).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, c]) => [c.codigo, c.codigoEnte, id].forEach(k => { const n = normalizarCodigo(k); if (k && !m.has(n)) m.set(n, { clave, id, c, ruta: `campanas/${clave}/casos/${id}` }); })));
  Object.entries(reclamos).forEach(([id, c]) => { const k = claveExpediente(c?.codigo); if (k) m.set(k, { clave: 'reclamo', id, c, ruta: `reclamos/${id}` }); });
  return m;
}

const vacio = v => v === undefined || v === null || v === '';
const sinVacios = o => Object.fromEntries(Object.entries(o).filter(([, v]) => !vacio(v) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)));
// El avance más reciente del comentario: sus primeras frases
export function primerAvance(t, max = 150) {
  const s = texto(t); if (s.length <= max) return s;
  const p = s.slice(0, max); const i = p.lastIndexOf('. '); return i > 25 ? p.slice(0, i + 1) : `${p.slice(0, p.lastIndexOf(' '))}…`;
}

const ORDEN = ['memoEnviado', 'memoAprobado', 'pttoSolicitado', 'pttoRecibido', 'pttoAprobado', 'ejecSolicitada', 'ejecutado'];
const PASOS = ORDEN_ANTES;
const fase90 = c => ['cerrado', 'cargar', 'correo'].includes(c.fase); // ya se remidió y salió DT
// El seguimiento (ft) de un caso traído
function seguimiento(c, { archivo, firma }) {
  const hito = (fecha, mas) => (fecha || mas ? sinVacios({ fecha, por: DEL_CONTROL, ...mas }) : null); const e = estadoDeMCI(c.estado);
  const cerrado = c.fase === 'cerrado'; const paso = cerrado ? 'correoDT' : { cargar: 'normalizado', correo: 'remCargada' }[c.fase] || (c.trabajo === 'mayor' && e.paso === 'memoAprobado' && e.estado === 'Gestión de ejecución' ? 'pttoAprobado' : e.paso); const despues = p => PASOS.indexOf(paso) >= PASOS.indexOf(p);
  const hitos = Object.fromEntries(Object.entries(c.fechas).filter(([, f]) => f).map(([k, f]) => [k, hito(f)]));
  // La fecha de ejecución del control es la del trabajo hecho si el caso ya pasó de ahí; si no, para cuándo está programado
  if (c.ejecucion) { if (despues('ejecutado')) hitos.ejecutado = hito(c.ejecucion); else hitos.ejecConfirmada = hito('', { programada: c.ejecucion }); }
  if (cerrado && c.cierre) hitos.correoDT = hito(c.cierre);
  const conFecha = ORDEN.filter(k => hitos[k]).at(-1) || ''; const llego = PASOS.indexOf(conFecha) > PASOS.indexOf(paso) ? conFecha : paso;
  const antes = sinVacios({ paso: c.ft ? llego : '', estado: cerrado ? 'Finalizado' : c.fase === 'activo' ? e.estado : 'Remedición DT', mci: c.dice, fecha: c.estadoFecha, comentario: c.comentario, trabajo: c.descripcion, solicitud: c.solicitud, remedida: c.ft && fase90(c) ? c.remedida : null, archivo, traido: firma.fecha });
  const avance = primerAvance(c.comentario);
  return sinVacios({
    antes, compensacionDiaria: c.compensacion, notas: avance && c.estadoFecha ? [{ fecha: c.estadoFecha, por: 'MCI', texto: avance }] : null,
    solucion: c.ft ? sinVacios({ trabajo: c.trabajo, ri: c.ri, fpe: c.fpe, hitos, fne: c.fne === 'si' ? { fecha: c.estadoFecha, por: 'MCI' } : null, alFNE: c.fne === 'falta' && hitos.ejecSolicitada ? { fecha: c.estadoFecha, por: 'MCI' } : null }) : null,
    ...(c.ft && fase90(c) ? { remedicion: sinVacios({ normalizado: true, fecha: c.remedicion, registradoPor: DEL_CONTROL }) } : c.ft && e.estado.startsWith('Remedición FT') ? { remedicion: { normalizado: false, registradoPor: DEL_CONTROL } } : {}),
  });
}
const datosDe = c => sinVacios({ nombre: c.nombre, nc: c.nc, direccion: c.direccion, medidor: c.medidor });
const memoDe = (c, { archivo, firma }) => (c.memo ? { memo: { codigo: c.memo, traido: { ...firma, de: archivo } } } : null);
// Reclamo medido antes de la app que no es FT (o no se sabe): cerrado lleva su informe entregado
const medidoAntes = (c, firma) => sinVacios({ inicio: c.inicio, noProcede: c.np || null, informe: c.fase === 'cerrado' || c.fechas.memoEnviado ? sinVacios({ fecha: c.fechas.memoEnviado || c.cierre, por: DEL_CONTROL }) : null, por: firma.por });

function casoNuevo(c, ctx) {
  const { firma } = ctx; const ft = seguimiento(c, ctx); const est = memoDe(c, ctx);
  if (c.tipo === 'reclamo') {
    const midiendo = !c.ft && c.fase === 'activo' && /^(A MEDIR|MIDIENDO)/.test(c.estado);
    return [`reclamos/${claveExpediente(c.codigo)}`, sinVacios({ ...datosDe(c), codigo: c.codigo, area: AREA, corte: c.ds, recibido: c.inicio, creado: firma, ft, estudio: est, traido: firma,
      ...(c.ft ? { ftExterno: sinVacios({ inicio: c.inicio, por: firma.por }) } : midiendo ? {} : { medidoAntes: medidoAntes(c, firma) }) })];
  }
  return [`campanas/${claveCasoExterno(c.codigo, AREA)}/casos/${c.codigo}`, sinVacios({ ...datosDe(c), ct: c.ds, codigo: c.codigo, codigoEnte: c.codigo, tipo: 'CR', area: AREA, traido: firma, externo: sinVacios({ inicio: c.inicio, ...firma }),
    resultado: { medicion: 'valida', tolerancia: 'fuera', origen: 'externo', ...firma }, ft: { ...ft, ...(est ? { estudio: est } : {}) } })];
}

// Lo que se le agrega a uno que ya está: solo lo que tiene vacío. ya: { c, ruta }; medidoAqui: si la app ya lo midió.
// Un reclamo que los archivos llevan como FT y que la app midió pero todavía no analizó entra como FT, con su memo y su
// solución; si la app lo analizó y no le salió FT, solo cuando se elige (comoFT)
const pierdeFT = (c, ya, ctx) => ya.clave === 'reclamo' && c.ft && !ya.c.ftExterno && !ya.c.mismoCaso && ctx.medidoAqui(ya) && !ctx.esFT(ya);
function completar(c, ya, ctx, comoFT = false) {
  const a = ya.c; const out = {}; const poner = (ruta, v) => { if (!vacio(v)) out[`${ya.ruta}/${ruta}`] = v; };
  const d = { ...datosDe(c), [ya.clave === 'reclamo' ? 'corte' : 'ct']: c.ds }; Object.entries(d).forEach(([k, v]) => { if (vacio(a[k]) && !(k === 'corte' && !vacio(a.ct))) poner(k, v); });
  const est = ya.clave === 'reclamo' ? 'estudio' : 'ft/estudio'; const memo = (ya.clave === 'reclamo' ? a.estudio : a.ft?.estudio)?.memo; const s = seguimiento(c, ctx); const f = a.ft || {};
  if (vacio(memo?.codigo) && c.memo) { poner(`${est}/memo/codigo`, c.memo); poner(`${est}/memo/traido`, { ...ctx.firma, de: ctx.archivo }); }
  const pasa = pierdeFT(c, ya, ctx) && (comoFT || ctx.sinAnalizar(ya));
  const medido = ctx.medidoAqui(ya); const sinResultado = ya.clave === 'reclamo' ? pasa || (!medido && !a.ftExterno && !a.medidoAntes) : vacio(a.resultado?.medicion) && !medido;
  const n = casoNuevo(c, ctx)[1]; if (pasa && a.medidoAntes) out[`${ya.ruta}/medidoAntes`] = null;
  if (sinResultado) (ya.clave === 'reclamo' ? ['ftExterno', 'medidoAntes', 'recibido'] : ['externo', 'resultado']).forEach(k => { if (vacio(a[k])) poner(k, n[k]); });
  // El seguimiento, solo en los que siguen siendo FT en la app (o no se sabía) y sin cambiar en qué va
  const esFT = sinResultado ? c.ft : ya.clave === 'reclamo' ? c.ft && ctx.esFT(ya) : a.resultado?.tolerancia === 'fuera'; if (!esFT && !sinResultado) return out;
  const cerrado = f.remedicion?.normalizado === true; const sigue = !cerrado && !pasa && (Object.keys(f.solucion?.hitos || {}).length > 0 || f.sistema || f.remedicion);
  if (!Number(f.compensacionDiaria)) poner('ft/compensacionDiaria', s.compensacionDiaria); if (!f.notas?.length) poner('ft/notas', s.notas);
  ['trabajo', 'ri', 'fpe'].forEach(k => { if (vacio(f.solucion?.[k])) poner(`ft/solucion/${k}`, s.solucion?.[k]); });
  if (!f.solucion?.fne && !f.solucion?.alFNE) ['fne', 'alFNE'].forEach(k => poner(`ft/solucion/${k}`, s.solucion?.[k]));
  // Si en la app se dijo que no lleva presupuesto, no se le pone que se pidió
  Object.entries(s.solucion?.hitos || {}).forEach(([k, v]) => { if (!f.solucion?.hitos?.[k] && !(k === 'pttoSolicitado' && f.solucion?.trabajo === 'menor') && (k !== 'correoDT' || cerrado)) poner(`ft/solucion/hitos/${k}`, v); });
  if (cerrado && f.remedicion.registradoPor === DEL_CONTROL && !fechaRemedicion(f)) poner('ft/remedicion/fecha', s.remedicion?.fecha);
  if (cerrado && f.antes && !f.antes.remedida && f.remedicion.registradoPor === DEL_CONTROL && !fechaRemedicion(f) && !s.remedicion?.fecha) poner('ft/antes/remedida', s.antes?.remedida);
  if (!f.antes && !cerrado && !sigue && (sinResultado || c.fase === 'activo')) { poner('ft/antes', s.antes); if (sinResultado && s.remedicion) poner('ft/remedicion', s.remedicion); }
  return out;
}

// ── Lo que va a entrar ── app: { campanas, reclamos }; medidoAqui(ya), esFT(ya) y casoFT(ya) (su fila de todosFT, para ver en
// qué no coincide con los archivos) los contesta quien tiene las mediciones
export function planTraerCasos(casos, { campanas = {}, reclamos = {}, elegido = {}, archivo = '', firma = {}, hoy, medidoAqui = () => false, esFT = () => false, sinAnalizar = () => false, abierto = () => false, casoFT = null }) {
  const indice = indiceApp({ campanas, reclamos }); const ctx = { archivo, firma, medidoAqui, esFT, sinAnalizar }; const filas = []; const escribir = {};
  casos.forEach(x => {
    const c = resolver(x, elegido[x.codigo]); const ya = buscarEnApp(c, { campanas, reclamos }, indice); let que; let cambios = {};
    if (c.fase === 'fuera') que = 'fuera';
    else if (ya) { cambios = completar(c, ya, ctx); que = Object.keys(cambios).length ? 'completa' : 'igual'; }
    else {
      const [ruta, v] = casoNuevo(c, ctx); cambios = { [ruta]: v }; que = c.fase === 'cerrado' ? 'cerrado' : 'activo'; const clave = /^campanas\/([^/]+)/.exec(ruta)?.[1];
      if (clave && !campanas[clave]) { const p = periodoCampana(c.codigo); Object.assign(cambios, { [`campanas/${clave}/anio`]: p.anio, [`campanas/${clave}/mes`]: p.mes, [`campanas/${clave}/area`]: AREA, [`campanas/${clave}/externa`]: true }); }
    }
    const pierde = !!ya && que !== 'fuera' && pierdeFT(c, ya, ctx) && !sinAnalizar(ya); // se pregunta: la app lo analizó y no le salió FT
    Object.assign(escribir, cambios); const limite = c.ft && c.inicio ? sumarDias(c.inicio, DIAS_SOLUCION_FT) : null;
    filas.push({ ...c, que, comoFT: pierde ? completar(c, ya, ctx, true) : null, dudas: ya ? [] : x.dudas, difiere: ya && casoFT && !(pierdeFT(c, ya, ctx) && !pierde) ? diferencias(c, ya, casoFT(ya), { medido: medidoAqui(ya) }) : [], abiertoAqui: !!ya && c.fase === 'cerrado' && abierto(ya), limite, vencido: !!limite && hoy > limite, dia: c.inicio ? diasEntre(c.inicio, hoy) : null });
  });
  const de = q => filas.filter(f => f.que === q); const porDecidir = filas.filter(f => f.dudas.some(d => d.opciones));
  return { filas, escribir, enApp: c => buscarEnApp(c, { campanas, reclamos }, indice), activos: de('activo'), cerrados: de('cerrado'), completan: de('completa'), iguales: de('igual'), difieren: filas.filter(f => f.difiere.length), fuera: de('fuera'), porDecidir, ultimos: ultimosCodigos(filas), total: de('activo').length + de('cerrado').length + de('completa').length, grupos: gruposActivos(de('activo'), hoy) };
}

// El último número de memo que se dio cada año, para que el libro de códigos siga desde ahí: { 2026: 138 }
const ultimosCodigos = filas => filas.reduce((u, c) => { const k = leerCodigoCPTI(c.memo); if (k && c.que !== 'fuera' && Math.abs(k.anio - Number(/20\d{2}/.exec(c.codigo)[0])) <= 1) u[k.anio] = Math.max(u[k.anio] || 0, k.n); return u; }, {});

// Los activos por en qué van, con lo que más urge de cada grupo
const GRUPOS = [['Por cargar al sistema o mandar el cierre', c => ['cargar', 'correo'].includes(c.fase)], ...['Remedición FT (penalizado)', 'Remidiendo', 'Avances de obra', 'Gestión de ejecución', 'Aprobación de presupuesto', 'Elaboración de PTTO', 'Aprobación de informe DELSUR', 'Elaboración de informe', 'Inspección', 'Midiendo', 'Espera'].map(e => [e, c => estadoDeMCI(c.estado).estado === e]), ['Sin estado en el MCI', () => true]];
function gruposActivos(activos, hoy) {
  const quedan = new Set(activos);
  return GRUPOS.map(([titulo, es], i) => {
    const l = [...quedan].filter(es).sort((a, b) => (a.limite || '9').localeCompare(b.limite || '9') || a.codigo.localeCompare(b.codigo)); l.forEach(c => quedan.delete(c)); if (!l.length) return null;
    const v = l.filter(c => c.vencido).length; const primero = l.find(c => c.limite && !c.vencido); const sin = l.filter(c => c.ft && !c.inicio).length;
    const nota = !i ? 'Ya salieron dentro de tolerancia, falta cerrarlos' : [v ? `${v === 1 ? '1 ya pasó' : `${v} ya pasaron`} de los ${DIAS_SOLUCION_FT} días` : primero ? `El que vence primero: ${dma(primero.limite).slice(0, 5)}, en ${diasEntre(hoy, primero.limite)} días` : '', sin ? `${sin} sin fecha de inicio` : ''].filter(Boolean).join('. ');
    return { titulo, filas: l, nota, urge: !!i && v > 0 };
  }).filter(Boolean);
}

// ── Deshacer ── De cada ruta escrita se guarda una huella: al deshacer se quita solo lo que sigue tal como entró
const ordenado = v => (Array.isArray(v) ? v.map(ordenado) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => !vacio(v[k])).map(k => [k, ordenado(v[k])])) : v);
export function huella(v) { let a = 0xdeadbeef; let b = 0x41c6ce57; for (const ch of JSON.stringify(ordenado(v)) || '') { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`; }
export const registroDe = escribir => Object.entries(escribir).map(([r, v]) => `${r}|${huella(v)}`);
// leer(ruta) → lo que hay hoy. Devuelve { quitar: { ruta: null }, quedan: [códigos que ya se trabajaron] }
// medido(id): al reclamo ya se le subió su medición en la app, que quedaría suelta
export function planDeshacer(registro, leer, medido = () => false) {
  const quitar = {}; const quedan = new Set(); const campo = /^campanas\/([^/]+)\/(anio|mes|area|externa)$/; const nuevas = new Map();
  registro.forEach(x => {
    const i = x.lastIndexOf('|'); const ruta = x.slice(0, i); const hay = leer(ruta); const g = campo.exec(ruta);
    if (g) { nuevas.set(g[1], [...(nuevas.get(g[1]) || []), ruta]); return; }
    if (vacio(hay)) return;
    const id = /(?:casos|reclamos)\/([^/]+)/.exec(ruta)?.[1];
    if (huella(hay) === x.slice(i + 1) && !(/^reclamos/.test(ruta) && medido(id))) quitar[ruta] = null; else quedan.add(id || ruta);
  });
  // Una campaña que se creó para esto se quita si se queda sin casos
  nuevas.forEach((rutas, clave) => { if (Object.keys(leer(`campanas/${clave}/casos`) || {}).every(id => quitar[`campanas/${clave}/casos/${id}`] === null)) rutas.forEach(r => { quitar[r] = null; }); });
  return { quitar, quedan: [...quedan].map(k => k.replace(/^RE-/, 'RE1')) };
}
