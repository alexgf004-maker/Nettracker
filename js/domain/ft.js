// Seguimiento de casos fuera de tolerancia (FT). Reglas según lo explicado por el equipo:
// - 90 días calendario para solucionar, contados desde la instalación de la medición inicial
// - lo primero es avisar a DELSUR por correo lo antes posible, solo en MT: en BT no se envía ese aviso (confirmado)
// - el caso solo se cierra con una remedición que demuestre que el voltaje se normalizó
// - pasados los 90 días se penalizan los 90 días y la compensación diaria sigue hasta solucionarlo
//   (confirmado: es diaria y se sigue sumando hasta que el caso se solvente)
import { recordada } from './memoria.js';
import { momento, plazo90 } from './plazo90.js';
import { corteSubida, instalacionDeCaso, obligatoriosDe } from './resultados.js';
import { ordenarCasos } from './listados.js';
import { analizarMedicion, minutosDeFecha, resultadoDeAnalisis } from './analisis.js';
import { analizarMedicionBT } from './analisis-bt.js';
import { diasEntre, MESES, sumarDias } from './trabajo.js';

export const DIAS_SOLUCION_FT = 90;

// Los reclamos hoy no se compensan (confirmado; se supone que en un futuro sí: entonces, true). Siguen teniendo sus 90 días.
// Si a uno se le anota la diaria, cuenta como los demás
const COMPENSA_RECLAMOS = false;
export const compensa = x => COMPENSA_RECLAMOS || x?.tipo !== 'reclamo' || Number(x.ft?.compensacionDiaria) > 0;

// Cuándo se colocó la remedición, si no está en la app. En los traídos del Control general es su FECHA CIERRE: el caso se cierra
// cuando inicia la remedición que sale DT (confirmado); esa fecha entró como la del correo de cierre
export const DEL_CONTROL = 'Control general';
export function fechaRemedicion(ft) {
  const r = ft?.remedicion; const c = ft?.solucion?.hitos?.correoDT;
  return r?.fecha || (r?.normalizado === true && ft.antes && c?.por === DEL_CONTROL ? c.fecha : '') || '';
}
// Lo que se sabe del cierre si no está esa fecha (para plazo90): cuándo se cerró o la última hoja del MCI en que salía
export const cierreFT = ft => ({ cierre: ft?.solucion?.hitos?.correoDT?.fecha || (ft?.remedicion?.registradoPor === DEL_CONTROL ? ft.antes?.fecha : '') || '', vista: ft?.antes?.remedida || null });

// Compensación de un caso vencido: la diaria informada por todos los días desde la medición inicial (los 90 y los que
// sigan hasta solventarlo). Deja de subir el día en que se colocó la remedición que salió DT (fija: true; confirmado).
// null si no está vencido o no se anotó la diaria.
export function compensacionFT(x) {
  const diaria = Number(x?.ft?.compensacionDiaria) || 0;
  const fija = !!x?.plazo?.penalizado; const dias = fija ? x.plazo.dia : x?.dias;
  return x?.vencido && diaria > 0 ? { diaria, dias, total: diaria * dias, fija } : null;
}
export const dolares = v => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// El aviso por correo a DELSUR es solo de los casos de MT (de campaña y de reclamo); en BT el primer paso es subirlo
// al sistema. x: caso de casosFT/todosFT (o cualquier objeto con area y ft)
export const llevaAviso = x => x?.area !== 'CPT BT';
// El Resumen punto medido se manda por correo solo en campaña; en el reclamo no va (confirmado)
export const llevaResumen = x => x?.tipo !== 'reclamo';
export const faltaAviso = x => llevaAviso(x) && !x.ft?.aviso && !x.ft?.antes;
// Los que se trajeron del MCI (ft.antes) ya se habían subido y reportado
export const faltaSistema = x => !x.ft?.sistema && !x.ft?.antes;
export const faltaResumen = x => llevaResumen(x) && !x.ft?.resumen && !x.ft?.antes;
// Días del caso hasta hoy o, cerrado, hasta la remedición o el correo de cierre. De uno traído que no trae esa fecha no se sabe
export function diasCaso(ft, inicio, hoy) {
  if (!inicio) return null; if (ft?.remedicion?.normalizado !== true) return diasEntre(inicio, hoy);
  const fin = ft.remedicion.fecha || ft.solucion?.hitos?.correoDT?.fecha; return fin ? diasEntre(inicio, fin) : ft.antes ? null : diasEntre(inicio, hoy);
}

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
// Lo mismo para la remedición de un reclamo, que se analiza en su expediente (resultado: el guardado en su instalación)
export function analisisDeReclamo(m) {
  const t = m?.resultado?.tension; if (!t?.estado) return null;
  return { medicion: /^ERROR/.test(t.estado) ? 'revisar' : 'valida', tolerancia: t.estado === 'FUERA DE TOLERANCIA' ? 'fuera' : /^ERROR/.test(t.estado) ? null : 'dentro', febNoPer: typeof t.febNoPer === 'number' ? Math.round(t.febNoPer * 10000) / 100 : null };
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

// Código de la remedición: el mismo caso con el número de medición siguiente (CR1… → CR2…)
export function codigoRemedicion(codigo) {
  const m = /^(CR|DA|DF)(\d)(.*)$/.exec(codigo || '');
  return m && Number(m[2]) < 9 ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : '';
}

// ¿Este código es la remedición de un caso FT abierto? Mismo caso con un número de medición mayor
// (CR1… → CR2…, RE1… → RE2…). Devuelve el caso FT o null.
// cerrados: también los cerrados a los que les falta el TXT de esa remedición (los traídos del Excel)
export function ftDeRemedicion(codigo, listaFT, { cerrados = false } = {}) {
  const partes = c => /^(CR|DA|DF|RE)(\d)(.+)$/.exec(String(c || '').trim().replace(/^[[#]+|\]+$/g, '').replace(/\s+/g, '').toUpperCase());
  const r = partes(codigo);
  if (!r) return null;
  const yaEsta = x => !!x.ft?.remediciones?.[r[0]] || (!!x.ft?.remedicion?.analisis && [x.ft.remedicion.codigo, x.ft.remedicion.analisis.archivo].some(c => partes(c)?.[0] === r[0]));
  return listaFT.find(x => {
    const f = partes(x.codigo);
    return (!x.cerrado || (cerrados && !yaEsta(x))) && f && f[1] === r[1] && f[3] === r[3] && Number(r[2]) > Number(f[2]);
  }) || null;
}

// Perturbaciones (DA armónicas, DF flicker): un FT en tensión es solo informativo, no lleva seguimiento (confirmado)
export const esPerturbacion = caso => /^D[AF]/i.test(String(caso?.codigo || caso?.codigoEnte || '').trim()) || ['DA', 'DF'].includes(String(caso?.tipo || '').toUpperCase());
const esFT = caso => caso.resultado?.medicion === 'valida' && caso.resultado?.tolerancia === 'fuera';

// Fecha en que empieza la medición según el TXT analizado ('aaaa-mm-dd'), para contar el plazo cuando el caso no
// tiene instalación registrada en la app (confirmado: BT todavía no registra las instalaciones)
// Un caso externo es FT porque así lo lleva el equipo: al subir su TXT no sale del seguimiento aunque dé dentro de tolerancia
// o todavía no se pueda calcular (falta la instalación o la urbanidad). Queda dicho en `difiere` para revisarlo
export function resultadoExterno(caso, r) {
  if (!caso?.externo || r.tolerancia === 'fuera') return r;
  const feb = r.febNoPer ?? caso.resultado?.febNoPer;
  return { ...r, medicion: 'valida', tolerancia: 'fuera', ...(feb === undefined || feb === null ? {} : { febNoPer: feb }), difiere: r.medicion === 'valida' && r.tolerancia ? 'dentro' : 'revisar' };
}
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

// Lo que dice el análisis de una remedición sobre el plazo: 'dentro', 'fuera', 'no' (fallida: hay que volver a medir) o ''
export function resultadoRemedicion(a, normalizado) {
  const s = typeof normalizado === 'boolean' ? normalizado : sugerenciaNormalizado(a); // la respuesta manda sobre el análisis
  return s === true ? 'dentro' : s === false ? 'fuera' : a?.medicion === 'fallida' ? 'no' : '';
}
// Plazo de un CR: la remedición que cuenta es la última, la guardada (ft.remedicion) o una instalada después de esa
function plazoCampana(caso, inst, inicio, ft, instaladas, cerrado, hoy) {
  const rem = ft.remedicion || {}; const n = c => Number(/^\D+(\d)/.exec(c || '')?.[1]) || 0; const ultima = instaladas.at(-1) || null; const mia = instaladas.find(i => n(i.caso) === n(rem.codigo));
  const nueva = ultima && !cerrado && n(ultima.caso) > n(rem.codigo) && (rem.codigo || !rem.analisis);
  const i = nueva ? ultima : mia || (rem.codigo ? null : ultima); const r = nueva && rem.codigo ? {} : rem; const txt = r.analisis?.inicio;
  const puesta = i ? momento(i.fechaInstalacion, i.horaInstalacion, txt) : momento(txt ? '' : r === rem ? fechaRemedicion(ft) : '', '', txt); // con el TXT, su hora
  return plazo90({ inicio: inicio && momento(inicio, inst?.fechaInstalacion ? inst.horaInstalacion : '', caso.resultado?.analisis?.inicio, true), puesta, resultado: resultadoRemedicion(r.analisis, r.normalizado), cerrado, ...cierreFT(ft), hoy });
}

// Todos los casos FT de las campañas guardadas que llevan seguimiento (no las perturbaciones ni los CR que no se
// suben al sistema). Con { noSuben: true } devuelve solo los CR FT que quedaron después del corte (sin seguimiento).
export const casosFT = recordada((campanas, registros, hoy, { noSuben = false } = {}) => {
  const lista = [];
  for (const [clave, g] of Object.entries(campanas || {})) {
    const fuera = noSeSuben(g);
    for (const [id, caso] of Object.entries(g?.casos || {})) {
      // Los casos externos (medidos antes de la app) siempre llevan seguimiento
      if (!esFT(caso) || esPerturbacion(caso) || (fuera.has(id) && !caso.externo) !== noSuben) continue;
      const inst = instalacionDeCaso(caso, registros);
      // El plazo se cuenta desde la instalación registrada; si no hay, desde la fecha de la medición inicial que se escribió
      // o se trajo (caso externo: es la que se reporta, aunque después se suba su TXT) o desde el inicio del TXT
      const inicioTXT = !inst?.fechaInstalacion && !caso.externo?.inicio && inicioDelTXT(caso);
      const inicio = inst?.fechaInstalacion || caso.externo?.inicio || inicioTXT || null;
      const limite = inicio ? sumarDias(inicio, DIAS_SOLUCION_FT) : null;
      const ft = caso.ft || {};
      const codigo = caso.codigo || caso.codigoEnte;
      // La última instalada: si con la CR2 no se normalizó, se vuelve a medir (CR3…)
      const instaladas = []; for (let c = codigoRemedicion(codigo), n = 0; c && n < 8; c = codigoRemedicion(c), n++) { const i = instalacionDeCaso({ codigo: c }, registros); if (i) instaladas.push(i); }
      const remInst = instaladas.at(-1); const cerrado = ft.remedicion?.normalizado === true; const plazo = plazoCampana(caso, inst, inicio, ft, instaladas, cerrado, hoy);
      lista.push({
        clave, id, area: g.area, anio: g.anio, mes: g.mes, caso, codigo, ft, inicio, limite, inicioTXT: !!inicioTXT, externo: !!caso.externo,
        retiro: inst?.fechaRetiroReal || inst?.fechaRetiro || null, // para la carga al sistema de DELSUR (día 10 del mes siguiente)
        dias: diasCaso(ft, inicio, hoy),
        plazo, vencido: plazo.vencido, // con la hora y la remedición (domain/plazo90.js)
        remedicionInstalada: remInst ? { codigo: remInst.caso, fecha: remInst.fechaInstalacion, retirado: !!remInst.retirado, fechaRetiro: remInst.fechaRetiroReal || null } : null,
        cerrado,
      });
    }
  }
  return lista.sort((a, b) => Number(a.cerrado) - Number(b.cerrado) || (a.limite || '9').localeCompare(b.limite || '9'));
});

// ── MAPA DE LOS FT ── (abiertos, con color por plazo; también como KML para Google My Maps)
// Plazo: vencido (rojo), por vencer (naranja: desde el día 72 de 90, como la barra), en plazo (azul), sin fecha (gris)
export function plazoFT(x) {
  if (x.vencido) return { clave: 'vencido', texto: 'Plazo vencido', color: '#dc2626' };
  if (x.plazo?.detenido) return { clave: 'en_plazo', texto: `Remedición puesta a tiempo, el día ${x.plazo.dia}`, color: '#0057b8' };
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
    ...(llevaAviso(x) ? [['AVISO A DELSUR', paso(ft.aviso)]] : []), ['SUBIDO AL SISTEMA', paso(ft.sistema)], ...(llevaResumen(x) ? [['RESUMEN PUNTO MEDIDO', paso(ft.resumen)]] : []),
    ['REMEDICIÓN', rem ? `${rem.codigo} ${rem.retirado ? 'retirada' : 'en campo'} desde el ${fechaDMA(rem.fecha)}` : ''],
    ['LATITUD', lat], ['LONGITUD', lng],
  ];
}
// Instalación de la medición inicial de un caso (campaña o reclamo) y su GPS: el de la instalación y, si no tiene, el del
// listado del caso o el del expediente del reclamo
export const instalacionFT = (x, registros) => (x.tipo === 'reclamo' ? registros.find(r => r.id === x.instId) : instalacionDeCaso(x.caso, registros)) || null;
export function gpsFT(x, registros, reclamos = {}) {
  const inst = instalacionFT(x, registros); const de = x.tipo === 'reclamo' ? reclamos?.[x.id] : x.caso;
  const lat = num(inst?.lat) ?? num(de?.lat); const lng = num(inst?.lng) ?? num(de?.lng);
  return lat === null || lng === null ? null : { lat, lng };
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
