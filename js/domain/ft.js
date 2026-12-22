// Seguimiento de casos fuera de tolerancia (FT). Reglas según lo explicado por el equipo:
// - 90 días calendario para solucionar, contados desde la instalación de la medición inicial
// - lo primero es avisar a DELSUR por correo lo antes posible, solo en MT: en BT no se envía ese aviso (confirmado)
// - el caso solo se cierra con una remedición que demuestre que el voltaje se normalizó
// - pasados los 90 días se penalizan los 90 días y la compensación diaria sigue hasta solucionarlo
//   (el cálculo de montos todavía no está definido: solo se anota la compensación informada)
import { corteSubida, instalacionDeCaso, obligatoriosDe } from './resultados.js';
import { ordenarCasos } from './listados.js';
import { analizarMedicion, minutosDeFecha, resultadoDeAnalisis } from './analisis.js';
import { analizarMedicionBT } from './analisis-bt.js';
import { diasEntre, hoyLocal, lineaProceso, MESES, procesoDe, sumarDias } from './trabajo.js';

export const DIAS_SOLUCION_FT = 90;

// El aviso por correo a DELSUR es solo de los casos de MT (de campaña y de reclamo); en BT el primer paso es subirlo
// al sistema. x: caso de casosFT/todosFT (o cualquier objeto con area y ft)
export const llevaAviso = x => x?.area !== 'CPT BT';
export const faltaAviso = x => llevaAviso(x) && !x.ft?.aviso;

// ── ANÁLISIS DE LA REMEDICIÓN (CR2…) ── Con los mismos criterios de Resultados y los datos del caso (MT: configuración,
// alimentador y urbanidad; BT: tipo de instalación y urbanidad). Confirmado: la app solo SUGIERE "se normalizó"; lo
// confirma el equipo.
export function analizarRemedicion(nombre, texto, caso = {}, bt = false) {
  const a = bt
    ? analizarMedicionBT(nombre, texto, { tipoInstalacion: caso.tipoInstalacion, urbanidad: caso.urbanidad })
    : analizarMedicion(nombre, texto, { configuracion: caso.mult?.configuracion, alimentador: caso.alimentador, urbanidad: caso.urbanidad });
  const r = resultadoDeAnalisis(a);
  return {
    archivo: a.archivo, registros: a.registros, validos: a.registrosValidos ?? null, ft: a.registrosFT ?? null, inicio: a.inicio || '', fin: a.fin || '',
    estado: a.estado, detalle: a.detalle || '', medicion: r.medicion, febNoPer: r.febNoPer ?? null, tolerancia: r.tolerancia || null,
    nominal: a.nominal ?? null, tol: a.tolerancia ?? null,
  };
}
// Sugerencia para "¿Se normalizó?": true si la remedición es válida y dentro de tolerancia, false si es válida y fuera;
// null si no es válida (fallida o por revisar) o no se calculó el FebNoPer
export function sugerenciaNormalizado(a) {
  if (!a || a.medicion !== 'valida' || !a.tolerancia) return null;
  return a.tolerancia === 'dentro';
}
// Fecha de la remedición (AAAA-MM-DD) a partir del inicio del TXT ("dd/mm/aaaa hh:mm:ss")
export function fechaDeInicioTXT(inicio) {
  const m = String(inicio || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
// Mes del caso FT según su código ('AAAA-MM'): el de la campaña (CR1N2026… → 2026-11) o el del reclamo (RE182026… →
// 2026-08). Sirve para ver la lista de Seguimiento FT por mes (pedido del equipo: en BT son muchos casos).
const MES_LETRA = { O: 10, N: 11, D: 12 };
export function mesFT(x) {
  if (x.tipo !== 'reclamo' && x.anio && x.mes) return `${x.anio}-${String(x.mes).padStart(2, '0')}`;
  const m = /^(?:CR|DA|DF|RE)\d([1-9OND])(20\d{2})/.exec(String(x.codigo || '').trim().toUpperCase());
  return m ? `${m[2]}-${String(MES_LETRA[m[1]] || Number(m[1])).padStart(2, '0')}` : '';
}
export const RUTAS_FT = ['Estudio y propuesta de obras', 'Transferencia de alimentador', 'CPT DELSUR y Planificación'];

// Código de la remedición: el mismo caso con el número de medición siguiente (CR1… → CR2…)
export function codigoRemedicion(codigo) {
  const m = /^(CR|DA|DF)(\d)(.*)$/.exec(codigo || '');
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : '';
}

// ¿Este código es la remedición de un caso FT abierto? Mismo caso con un número de medición mayor
// (CR1… → CR2…, RE1… → RE2…). Devuelve el caso FT o null.
export function ftDeRemedicion(codigo, listaFT) {
  const partes = c => /^(CR|DA|DF|RE)(\d)(.+)$/.exec(String(c || '').trim().replace(/^[[#]+|\]+$/g, '').replace(/\s+/g, '').toUpperCase());
  const r = partes(codigo);
  if (!r) return null;
  return listaFT.find(x => {
    const f = partes(x.codigo);
    return !x.cerrado && f && f[1] === r[1] && f[3] === r[3] && Number(r[2]) > Number(f[2]);
  }) || null;
}

// Perturbaciones (DA armónicas, DF flicker): un FT en tensión es solo informativo, no lleva seguimiento (confirmado)
export const esPerturbacion = caso => /^D[AF]/i.test(String(caso?.codigo || caso?.codigoEnte || '').trim()) || ['DA', 'DF'].includes(String(caso?.tipo || '').toUpperCase());
const esFT = caso => caso.resultado?.medicion === 'valida' && caso.resultado?.tolerancia === 'fuera';
// Perturbaciones que salieron FT en tensión (para mostrarlas como aviso, sin seguimiento)
export function perturbacionesFT(g) {
  return Object.entries(g?.casos || {}).filter(([, c]) => esFT(c) && esPerturbacion(c)).map(([id, caso]) => ({ id, caso, codigo: caso.codigo || caso.codigoEnte }));
}

// Fecha en que empieza la medición según el TXT analizado ('aaaa-mm-dd'), para contar el plazo cuando el caso no
// tiene instalación registrada en la app (confirmado: BT todavía no registra las instalaciones)
export function inicioDelTXT(caso) {
  const m = minutosDeFecha(caso?.resultado?.analisis?.inicio);
  return m ? new Date(m * 60000).toISOString().slice(0, 10) : null;
}

// CR que no se suben al sistema (confirmado): se suben, en orden de código, los CR válidos hasta completar los
// obligatorios (38 en MT, 105 en BT); los que quedan después del corte no llevan seguimiento FT. Mientras no se
// completan los obligatorios no hay corte y todos los FT se siguen. Devuelve el Set de ids que no se suben.
export function noSeSuben(g) {
  const obligatorios = obligatoriosDe(g);
  if (!obligatorios) return new Set();
  const casos = Object.entries(g.casos || {}).map(([id, caso]) => ({ ...caso, _id: id }));
  const filas = ordenarCasos(casos).map(caso => ({ caso, resultado: { medicion: caso.resultado?.medicion || '' } }));
  const { codigo } = corteSubida(filas, obligatorios);
  if (!codigo) return new Set();
  const i = filas.findIndex(f => (f.caso.codigo || f.caso.codigoEnte) === codigo);
  return new Set(filas.slice(i + 1).filter(f => f.caso.tipo === 'CR').map(f => f.caso._id));
}

// Todos los casos FT de las campañas guardadas que llevan seguimiento (no las perturbaciones ni los CR que no se
// suben al sistema). Con { noSuben: true } devuelve solo los CR FT que quedaron después del corte (sin seguimiento).
export function casosFT(campanas, registros, hoy, { noSuben = false } = {}) {
  const lista = [];
  for (const [clave, g] of Object.entries(campanas || {})) {
    const fuera = noSeSuben(g);
    for (const [id, caso] of Object.entries(g?.casos || {})) {
      // Los casos externos (medidos antes de la app) siempre llevan seguimiento
      if (!esFT(caso) || esPerturbacion(caso) || (fuera.has(id) && !caso.externo) !== noSuben) continue;
      const inst = instalacionDeCaso(caso, registros);
      // El plazo se cuenta desde la instalación registrada; si no hay, desde el inicio del TXT o, en un caso externo,
      // desde la fecha de la medición inicial que se escribió al registrarlo
      const inicioTXT = !inst?.fechaInstalacion && inicioDelTXT(caso);
      const inicio = inst?.fechaInstalacion || inicioTXT || caso.externo?.inicio || null;
      const limite = inicio ? sumarDias(inicio, DIAS_SOLUCION_FT) : null;
      const ft = caso.ft || {};
      const codigo = caso.codigo || caso.codigoEnte;
      const remInst = instalacionDeCaso({ codigo: codigoRemedicion(codigo) }, registros);
      const cerrado = ft.remedicion?.normalizado === true;
      lista.push({
        clave, id, area: g.area, anio: g.anio, mes: g.mes, caso, codigo, ft, inicio, limite, inicioTXT: !!inicioTXT, externo: !!caso.externo,
        retiro: inst?.fechaRetiroReal || inst?.fechaRetiro || null, // para la carga al sistema de DELSUR (día 10 del mes siguiente)
        dias: inicio ? diasEntre(inicio, (cerrado && ft.remedicion?.fecha) || hoy) : null,
        vencido: !!limite && !cerrado && hoy > limite,
        remedicionInstalada: remInst ? { codigo: remInst.caso, fecha: remInst.fechaInstalacion, retirado: !!remInst.retirado, fechaRetiro: remInst.fechaRetiroReal || null } : null,
        cerrado,
      });
    }
  }
  return lista.sort((a, b) => Number(a.cerrado) - Number(b.cerrado) || (a.limite || '9').localeCompare(b.limite || '9'));
}

// Pasos de un caso FT en orden y el siguiente que falta (para el Inicio y el aviso al abrir la app).
// x: caso de casosFT/todosFT. Las fotos de los trabajos se piden al acercarse la remedición: urgente si ya está instalada.
export function pasosFT(x, hoy = hoyLocal()) {
  const ft = x.ft || {}; const rem = ft.remedicion || {}; const inst = x.remedicionInstalada;
  return [
    ...(llevaAviso(x) ? [{ k: 'aviso', label: 'Aviso a DELSUR', hecho: !!ft.aviso, texto: 'Avisar a DELSUR por correo', detalle: 'Lo antes posible' }] : []),
    { k: 'sistema', label: 'Subido al sistema', hecho: !!ft.sistema, texto: 'Subir el caso al sistema', detalle: '' },
    { k: 'resumen', label: 'Resumen punto medido', hecho: !!ft.resumen, texto: 'Enviar por correo el Resumen punto medido', detalle: 'La gráfica que genera el sistema al subir el caso' },
    { k: 'ruta', label: 'Ruta de solución', hecho: !!ft.ruta, texto: 'Definir la ruta de solución', detalle: 'Obras, transferencia de alimentador o CPT DELSUR y Planificación' },
    { k: 'fotos', label: 'Fotos en MEMOS', hecho: !!ft.fotos, texto: inst ? 'Tomar fotos de los trabajos y subirlas a MEMOS' : 'Antes de remedir: fotos de los trabajos a MEMOS',
      detalle: inst ? `La remedición ${inst.codigo} ya está ${inst.retirado ? 'retirada' : 'en campo'}` : 'Lo que se hizo para mejorar el voltaje', urgente: !!inst },
    { k: 'remedicion', label: 'Remedición normalizada', hecho: rem.normalizado === true,
      texto: inst?.retirado ? 'Revisar la remedición: ¿se normalizó?' : inst ? 'Remedición en campo' : 'Programar la remedición', detalle: inst ? `${inst.codigo} desde el ${(inst.fecha || '').split('-').reverse().join('/')}` : '' },
  ];
}
export const siguientePasoFT = (x, hoy = hoyLocal()) => pasosFT(x, hoy).find(p => !p.hecho) || null;

// ── MAPA DE LOS FT ── (abiertos, con color por plazo; también como KML para Google My Maps)
// Plazo: vencido (rojo), por vencer (naranja: desde el día 72 de 90, como la barra), en plazo (azul), sin fecha (gris)
export function plazoFT(x) {
  if (x.vencido) return { clave: 'vencido', texto: 'Plazo vencido', color: '#dc2626' };
  if (x.dias === null || x.dias === undefined) return { clave: 'sin_fecha', texto: 'Sin fecha de instalación', color: '#64748b' };
  if (x.dias * 100 / DIAS_SOLUCION_FT >= 80) return { clave: 'por_vencer', texto: `Por vencer: día ${x.dias} de ${DIAS_SOLUCION_FT}`, color: '#ea580c' };
  return { clave: 'en_plazo', texto: `En plazo: día ${x.dias} de ${DIAS_SOLUCION_FT}`, color: '#0057b8' };
}
const num = v => { const n = parseFloat(v); return Number.isFinite(n) && n !== 0 ? n : null; };
const fechaDMA = f => (f ? String(f).split('-').reverse().join('/') : '');
const paso = v => (v ? `Sí, el ${fechaDMA(v.fecha)}${v.por ? ` (${v.por})` : ''}` : 'Pendiente');
// Datos de cada punto (pedido del equipo: los del caso y los del seguimiento, no solo código y FebNoPer). Las columnas
// del listado van igual que en el mapa del listado; en My Maps salen como tabla. [[columna, valor]]
export function datosPuntoFT(x, inst, lat, lng) {
  const c = x.caso; const feb = c.resultado?.febNoPer; const ft = x.ft || {}; const rem = x.remedicionInstalada;
  return [
    ['NC', c.nc || ''], ['CÓDIGO SIGET', x.codigo || ''], ['NOMBRE', c.nombre || ''], ['DIRECCIÓN', c.direccion || c.direccionEnte || inst?.lugar || ''],
    ['CORTE', c.ct || ''], ['MEDIDOR', c.medidor || ''], ['ALIMENTADOR', c.alimentador || ''], ['URBANIDAD', c.urbanidad || ''],
    ['TIPO DE INSTALACIÓN', c.tipoInstalacion || ''],
    ['CAMPAÑA', x.tipo === 'reclamo' ? 'Reclamo' : x.mes ? `${MESES[x.mes - 1]} ${x.anio}` : ''], ['ÁREA', x.area || ''],
    ['FEBNOPER', feb === undefined || feb === '' ? '' : `${feb} %`], ['PLAZO', plazoFT(x).texto],
    [x.inicioTXT ? 'INICIO (SEGÚN EL TXT)' : 'INSTALACIÓN', fechaDMA(x.inicio)], ['FECHA LÍMITE', fechaDMA(x.limite)],
    ...(llevaAviso(x) ? [['AVISO A DELSUR', paso(ft.aviso)]] : []), ['SUBIDO AL SISTEMA', paso(ft.sistema)], ['RESUMEN PUNTO MEDIDO', paso(ft.resumen)],
    ['RUTA DE SOLUCIÓN', ft.ruta || ''], ['REMEDICIÓN', rem ? `${rem.codigo} ${rem.retirado ? 'retirada' : 'en campo'} desde el ${fechaDMA(rem.fecha)}` : ''],
    ['LATITUD', lat], ['LONGITUD', lng],
  ];
}
// Puntos del mapa: GPS de la instalación de la medición y, si no tiene, el del listado del caso
export function puntosFT(lista, registros) {
  const puntos = []; const sinGPS = [];
  lista.filter(x => !x.cerrado).forEach(x => {
    const inst = x.tipo === 'reclamo' ? registros.find(r => r.id === x.instId) : instalacionDeCaso(x.caso, registros);
    const lat = num(inst?.lat) ?? num(x.caso.lat); const lng = num(inst?.lng) ?? num(x.caso.lng);
    if (lat === null || lng === null) { sinGPS.push(x.codigo); return; }
    const feb = x.caso.resultado?.febNoPer;
    puntos.push({ lat, lng, codigo: x.codigo, febNoPer: feb === undefined || feb === '' ? '' : `${feb} %`, nombre: x.caso.nombre || '',
      direccion: x.caso.direccion || x.caso.direccionEnte || inst?.lugar || '', area: x.area || '', tipo: x.tipo, plazo: plazoFT(x), limite: x.limite || '',
      datos: datosPuntoFT(x, inst, lat, lng) });
  });
  return { puntos, sinGPS };
}
const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ESTILOS_KML = { vencido: 'red', por_vencer: 'orange', en_plazo: 'blu', sin_fecha: 'wht' };
// KML para importar en Google My Maps (un pin por caso, color por plazo). El detalle lleva lo principal y la tabla de
// datos (ExtendedData) todos los del caso y del seguimiento, como el mapa del listado
export function kmlFT(puntos, titulo) {
  const estilos = Object.entries(ESTILOS_KML).map(([k, c]) => `<Style id="${k}"><IconStyle><Icon><href>https://maps.google.com/mapfiles/kml/paddle/${c}-circle.png</href></Icon></IconStyle></Style>`).join('');
  const marcas = puntos.map(p => {
    const fecha = p.limite ? p.limite.split('-').reverse().join('/') : '';
    const detalle = [`FebNoPer: ${p.febNoPer || '—'}`, p.plazo.texto + (fecha ? ` (hasta el ${fecha})` : ''), p.nombre, p.direccion, p.tipo === 'reclamo' ? `Reclamo · ${p.area}` : p.area].filter(Boolean).join('\n');
    const tabla = (p.datos || []).map(([k, v]) => `<Data name="${xml(k)}"><value>${xml(v)}</value></Data>`).join('');
    return `<Placemark><name>${xml(p.codigo)}${p.febNoPer ? ` · ${xml(p.febNoPer)}` : ''}</name><description>${xml(detalle)}</description><styleUrl>#${p.plazo.clave}</styleUrl><ExtendedData>${tabla}</ExtendedData><Point><coordinates>${p.lng},${p.lat},0</coordinates></Point></Placemark>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(titulo)}</name>${estilos}\n${marcas}\n</Document></kml>\n`;
}

// Línea del proceso de un caso FT de campaña (MT-CR o BT-CR): si salió FT ya pasó el listado, la precampaña, las
// fechas y los resultados; el seguimiento queda hecho al haber remedición y la remedición al normalizarse
export function procesoCasoFT(x) {
  const p = procesoDe({ codigo: x.codigo, area: x.area });
  const hecho = { listado: true, precampana: true, multiplicadores: true, fechas: true, resultados: true, seguimiento: x.cerrado || !!x.remedicionInstalada, remedicion: !!x.cerrado, estudio: !!x.ft?.estudio?.diagnostico, memo: !!x.ft?.estudio?.memo?.codigo, cierre: !!x.ft?.estudio?.cierre?.codigo };
  return { ...p, etapas: lineaProceso(p.clave, hecho, { esFT: true }) };
}
