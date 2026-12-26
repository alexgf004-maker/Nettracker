// Libro de códigos CPT I (elegido por el equipo entre 3 propuestas): qué casos esperan código, qué número le toca a cada
// uno y el registro del año, también lo anulado y los memos sin caso. Funciones puras.
// Lo que se sabe por los archivos de 2026 del equipo: una sola numeración al año para campañas y reclamos de BT (MT no
// lleva); en las campañas se dan por tanda, en orden de caso y antes de escribir los memos; un memo puede cubrir varios
// casos del mismo lugar; en los reclamos que no proceden unas veces va código y otras no, así que eso lo elige el equipo.
// El caso lleva su código en estudio/memo/codigo (apartado = { fecha, por } mientras el memo no se hace; traido = vino del
// Excel; noLleva = no lleva código) y cada número queda además en config/memoBT/codigos/{año}/n{número} = { que: 'memo' |
// 'otro', casos: { 'clave~id': { codigo, nombre } del caso }, fuera: { código de un caso que no está en la app: nombre },
// asunto, fecha, por, firmado: { fecha, por }, anulado: { fecha, por, motivo, hecho }, de: archivo del que vino }
// El cierre de un caso no lleva memo ni código (confirmado). La app pedía uno: los que se alcanzaron a dar siguen en
// estudio/cierre/codigo (que: 'cierre'), se ven en el libro y se pueden anular.
import { memoHecho, normBusqueda, pasoSuperado } from './control.js';
import { claveExpediente } from './expedientes.js';
import { normalizar } from './listados.js';
import { codigoCPTI, leerCodigoCPTI } from './memo-bt.js';
import { nombreCampana, normalizarCodigo } from './trabajo.js';

export const tres = n => String(n).padStart(3, '0');
export const claveNumero = n => `n${tres(n)}`;
const numeroDe = k => Number(String(k).slice(1));
export const juntar = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] || '');
export const claveDeCaso = (clave, id) => `${clave}~${id}`;
export const quienEs = c => ({ codigo: c.codigo, nombre: c.nombre || '' }); // lo que el libro guarda de un caso
export const partesClave = key => { const i = key.lastIndexOf('~'); return { clave: key.slice(0, i), id: key.slice(i + 1) }; };

// Orden de los casos: año, mes y correlativo del código (O, N y D son octubre, noviembre y diciembre)
const MES = { O: 10, N: 11, D: 12 };
const orden = c => { const m = /^[A-Z]{2}\d([1-9OND])(20\d{2})(\d+)/.exec(normalizarCodigo(c)); return m ? `${m[2]}${String(MES[m[1]] || m[1]).padStart(2, '0')}${m[3].padStart(8, '0')}` : `9${c}`; };
const porCaso = (a, b) => orden(a.codigo).localeCompare(orden(b.codigo)) || a.codigo.localeCompare(b.codigo);
const datos = (clave, id, c, est, mas = {}) => ({ key: claveDeCaso(clave, id), clave, id, codigo: c.codigo || c.codigoEnte || id, nombre: c.nombre || '', nc: c.nc || '',
  ds: String(est?.trafoVerificado || est?.trafoCaso || c.corte || c.ct || '').trim().toUpperCase(), ...mas });

// ── Quién espera código ──
// Los FT de BT abiertos (campañas por su mes y luego los reclamos) y los reclamos de BT que salieron dentro y todavía no
// tienen su informe. hechos: su memo ya se firmó o se mandó y la app no sabe el código, o está en el registro y el caso no
// lo tiene (tiene: ese código; pasa si su campaña se subió después); noLlevan: se dijo que no lleva
export function esperanCodigo({ ft = [], expedientes = [], registro = {} }) {
  const esperan = []; const hechos = []; const noLlevan = []; const yaTiene = new Map();
  Object.entries(registro).forEach(([anio, l]) => Object.entries(l || {}).forEach(([k, r]) => { if (r && !r.anulado) Object.keys(r.fuera || {}).forEach(c => yaTiene.set(c, codigoCPTI(numeroDe(k), anio))); }));
  const poner = (c, memo, x) => {
    if (memo?.codigo) return; const tiene = yaTiene.get(normalizarCodigo(c.codigo)) || '';
    (memo?.noLleva ? noLlevan : tiene || x.ft?.solucion?.hitos?.memoFirmado || pasoSuperado(x, 'memoFirmado') ? hechos : esperan).push({ ...c, tiene });
  };
  ft.filter(x => x.tipo !== 'reclamo' && x.area === 'CPT BT' && !x.cerrado).forEach(x => poner(datos(x.clave, x.id, x.caso, x.ft?.estudio, { ft: true, grupo: `Campaña de ${nombreCampana(x).toLowerCase()}` }), x.ft?.estudio?.memo, x));
  const deReclamo = new Map(ft.filter(x => x.tipo === 'reclamo').map(x => [x.id, x]));
  expedientes.filter(e => e.area === 'CPT BT' && e.resumen.estado !== 'cerrado').forEach(e => {
    const x = deReclamo.get(e.id); const m = e.resumen.mediciones[0]; const t = m?.resultado?.tension?.estado;
    if (!x && (!t || /^ERROR/.test(t) || m.informe)) return; // sin analizar, o dentro y con su informe entregado
    poner(datos('reclamo', e.id, e, e.estudio, { ft: !!x, grupo: 'Reclamos' }), e.estudio?.memo, x || { ft: e.ft });
  });
  const lugar = c => (c.clave === 'reclamo' ? 'z' : c.clave); // las campañas por su mes y al final los reclamos
  const ordenar = l => l.sort((a, b) => lugar(a).localeCompare(lugar(b)) || porCaso(a, b));
  return { esperan: ordenar(esperan), hechos: ordenar(hechos), noLlevan: ordenar(noLlevan) };
}

// ── Qué número le toca a cada uno ──
// Los k números que siguen, sin los que ya se usaron
export function siguientes(k, ultimo, usados) { const l = []; for (let n = (Number(ultimo) || 0) + 1; l.length < k; n++) if (!usados.has(n)) l.push(n); return l; }
// Los memos que salen de los casos marcados, en su orden: [[caso, …], …]. juntos: transformadores cuyos casos van en un
// solo memo; unSolo: todos los marcados en uno
export function memosDe(casos, marcados = {}, juntos = {}, unSolo = false) {
  const lista = casos.filter(c => marcados[c.key]); if (unSolo) return lista.length ? [lista] : [];
  const memos = []; const de = new Map();
  lista.forEach(c => { const suyo = c.ds && juntos[c.ds] ? de.get(c.ds) : null; if (suyo) suyo.push(c); else { const m = [c]; memos.push(m); if (c.ds) de.set(c.ds, m); } });
  return memos;
}
// Marcados del mismo transformador (dos o más): se ofrece hacer un solo memo
export function mismoTrafo(casos, marcados = {}) {
  const m = new Map(); casos.filter(c => marcados[c.key] && c.ds).forEach(c => m.set(c.ds, [...(m.get(c.ds) || []), c]));
  return [...m].filter(([, l]) => l.length > 1).map(([ds, l]) => ({ ds, casos: l, seguidos: casos.indexOf(l.at(-1)) - casos.indexOf(l[0]) === l.length - 1 }));
}
export function textoNumeros(ns) {
  const t = ns.map(tres); if (ns.length < 3) return t.join(' y ');
  return ns.at(-1) - ns[0] === ns.length - 1 ? `${t[0]} al ${t.at(-1)}` : ns.length < 6 ? juntar(t) : `entre el ${t[0]} y el ${t.at(-1)}`;
}

// ── El libro del año ──
const ESTADOS = [['Falta el Word', 'gris'], ['De antes', 'gris'], ['Por firmar', 'man'], ['Firmado', 'dis'], ['Enviado', 'dis'], ['Entregado', 'dis'], ['Aprobado', 'dis']];
const ESTADO = Object.fromEntries(ESTADOS.map(([texto, tono], i) => [texto, { texto, tono, i }]));
const HECHO = { texto: 'Hecho', tono: 'dis', i: 9 }; const SIN_WORD = ESTADO['Falta el Word'];
function estadoMemo(x, memo, informe) {
  const h = x.ft?.solucion?.hitos || {}; const ya = k => !!h[k] || pasoSuperado(x, k);
  if (ya('memoAprobado')) return ESTADO.Aprobado; if (ya('memoEnviado')) return ESTADO.Enviado; if (informe) return ESTADO.Entregado; if (ya('memoFirmado')) return ESTADO.Firmado;
  return !memoHecho(memo, x.ft) ? SIN_WORD : memo.traido && !memo.descargado ? ESTADO['De antes'] : ESTADO['Por firmar'];
}
// Cada código de un caso: [{ n, anio, doc: 'memo' | 'cierre', caso, fecha, por, estado }]
export function codigosDeCasos({ campanas, reclamos, ft = [], expedientes = [] }) {
  const l = []; const xs = new Map(ft.map(x => [claveDeCaso(x.tipo === 'reclamo' ? 'reclamo' : x.clave, x.id), x])); const exps = new Map(expedientes.map(e => [e.id, e]));
  const ver = (clave, id, c, est, ftc) => {
    if (!est?.memo?.codigo && !est?.cierre?.codigo) return;
    const x = xs.get(claveDeCaso(clave, id)) || { ft: ftc }; const caso = datos(clave, id, c, est, { ft: xs.has(claveDeCaso(clave, id)) });
    const m = leerCodigoCPTI(est.memo?.codigo); const z = leerCodigoCPTI(est.cierre?.codigo);
    if (m) l.push({ ...m, doc: 'memo', caso, fecha: est.memo.fecha || '', por: est.memo.descargado?.por || '', estado: estadoMemo(x, est.memo, exps.get(id)?.resumen.mediciones[0]?.informe) });
    if (z) l.push({ ...z, doc: 'cierre', caso, fecha: est.cierre.fecha || '', por: est.cierre.descargado?.por || '', estado: x.ft?.solucion?.hitos?.correoDT ? ESTADO.Enviado : est.cierre.descargado ? HECHO : SIN_WORD });
  };
  Object.entries(campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, c]) => ver(clave, id, c, c.ft?.estudio, c.ft)));
  Object.entries(reclamos || {}).forEach(([id, e]) => { if (e) ver('reclamo', id, e, e.estudio, e.ft); });
  return l;
}
// Filas del libro, la última primero. enCasos: codigosDeCasos; registro: config/memoBT/codigos. Lo que dice el caso manda;
// el registro guarda además lo anulado, los memos sin caso y los de casos que ya no están (o nunca estuvieron) en la app
export function libroDe(anio, enCasos, registro) {
  const m = new Map(); const fila = n => m.get(n) || m.set(n, { n, anio: Number(anio), codigo: codigoCPTI(n, anio), en: [], reg: null }).get(n);
  enCasos.filter(c => c.anio === Number(anio)).forEach(c => fila(c.n).en.push(c));
  Object.entries(registro?.[anio] || {}).forEach(([k, r]) => { if (r && numeroDe(k)) fila(numeroDe(k)).reg = r; });
  return [...m.values()].sort((a, b) => b.n - a.n).map(f => {
    const reg = f.reg || {}; const memos = f.en.filter(c => c.doc === 'memo'); const vivos = memos.length ? memos : f.en;
    const casos = [...new Map(f.en.map(c => [c.caso.key, c.caso])).values()].sort(porCaso);
    // Se borró su caso o ahora tiene otro código: queda dicho de quién era
    const otros = [...Object.entries(reg.casos || {}).filter(([k]) => !casos.some(c => c.key === k)).map(([key, c]) => ({ key, ...c })), ...Object.entries(reg.fuera || {}).filter(([k]) => !casos.some(c => normalizarCodigo(c.codigo) === k)).map(([codigo, nombre]) => ({ codigo, nombre: typeof nombre === 'string' ? nombre : '' }))];
    const anulado = !casos.length && reg.anulado ? reg.anulado : null; const otro = !casos.length && reg.que === 'otro';
    const estado = anulado ? { texto: 'Anulado', tono: 'gris', i: -1 } : casos.length ? vivos.map(c => c.estado).sort((a, b) => b.i - a.i)[0]
      : otro ? (reg.firmado ? ESTADO.Firmado : ESTADO['Por firmar']) : reg.de ? ESTADO['De antes'] : { texto: 'Sin caso', tono: 'roj', i: -1 };
    return { ...f, casos, otros, que: memos.length ? 'memo' : f.en.length ? 'cierre' : reg.que || 'memo', cierre: f.en.some(c => c.doc === 'cierre'), asunto: reg.asunto || '', anulado, estado,
      fecha: vivos.map(c => c.fecha).find(Boolean) || reg.fecha || '', por: reg.por || vivos.map(c => c.por).find(Boolean) || '' };
  });
}
// Memos sin caso que esperan la firma de la revisión (salen en "Por firmar")
export const sueltosPorFirmar = registro => Object.entries(registro || {}).flatMap(([anio, l]) => Object.entries(l || {}).filter(([, r]) => r?.que === 'otro' && !r.firmado && !r.anulado && !Object.keys(r.casos || {}).length)
  .map(([k, r]) => ({ anio: Number(anio), n: numeroDe(k), codigo: codigoCPTI(numeroDe(k), anio), asunto: r.asunto || '', fecha: r.fecha || '' })));
// Años con algo escrito, más el de hoy
export function aniosLibro(enCasos, registro, hoy) { return [...new Set([...enCasos.map(c => c.anio), ...Object.keys(registro || {}).map(Number), Number(hoy.slice(0, 4))])].filter(a => a > 2000).sort((a, b) => a - b); }
// Números hasta el último que no tienen a quién
export function sinAnotar(filas, ultimo) { const hay = new Set(filas.map(f => f.n)); const max = Math.max(Number(ultimo) || 0, ...hay, 0); return Array.from({ length: max }, (_, i) => i + 1).filter(n => !hay.has(n)); }

// Quién lleva el código, en palabras: el caso (o los casos) y debajo los nombres, el asunto o el motivo
const DE_CIERRE = 'Cierre del caso';
const corto = l => { const p = l[0]?.slice(0, -3); return l.length > 1 && l.every(c => c.slice(0, -3) === p) ? `${l[0]}${l.slice(1, -1).map(c => `, ${c.slice(-3)}`).join('')} y ${l.at(-1).slice(-3)}` : juntar(l); };
export function textoFila(f) {
  const casos = f.casos.length ? f.casos : f.otros; const cods = casos.map(c => c.codigo);
  const nombres = juntar([...new Set(casos.map(c => c.nombre).filter(Boolean))]);
  return { caso: cods.length ? corto(cods) : 'Sin caso', detalle: f.anulado ? f.anulado.motivo || '' : f.que === 'cierre' ? [DE_CIERRE, nombres].filter(Boolean).join(', ') : f.asunto || nombres };
}
export const buscarEnLibro = (filas, texto) => {
  const palabras = normBusqueda(texto).split(/\s+/).filter(Boolean); if (!palabras.length) return filas;
  return filas.filter(f => { const t = normBusqueda([f.codigo, tres(f.n), ...[...f.casos, ...f.otros].flatMap(c => [c.codigo, c.nombre, c.nc, c.ds]), f.asunto, f.por, f.estado.texto, f.anulado?.motivo].filter(Boolean).join(' · ')); return palabras.every(p => t.includes(p)); });
};
// Para Excel: una fila por caso (el código se repite, como en los archivos del equipo), en orden de número
export const COLUMNAS_LIBRO = ['CÓDIGO', 'CASO', 'USUARIO', 'NC', 'TRANSFORMADOR', 'ASUNTO', 'FECHA', 'LO TOMÓ', 'ESTADO', 'MOTIVO'];
export function filasExcel(filas) {
  const dma = f => String(f || '').split('-').reverse().join('/');
  return [COLUMNAS_LIBRO, ...[...filas].reverse().flatMap(f => (f.casos.length + f.otros.length ? [...f.casos, ...f.otros] : [{}]).map(c =>
    [f.codigo, c.codigo || 'Sin caso', c.nombre || '', c.nc || '', c.ds || '', f.asunto || (f.que === 'cierre' ? DE_CIERRE : ''), dma(f.fecha), f.por, f.estado.texto, f.anulado?.motivo || '']))];
}

// ── Traer los que ya se dieron ── del MCI o del Resumen CPT del equipo (todas sus hojas; manda la más reciente)
const fechaHoja = n => { const m = /(\d{1,2})[-_](\d{1,2})[-_](20\d{2})/.exec(n); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const SIN_HACER = /^(ELABORACION DE INFORME|INSPEC|ANALISIS|MIDIENDO|PROCESAR|ESPERA)/; // el código ya estaba dado y el memo no
export function leerCodigosExcel(libro) {
  const por = new Map(); let hojas = 0;
  [...libro.orden].sort((a, b) => fechaHoja(a).localeCompare(fechaHoja(b))).forEach(h => {
    const filas = libro.hojas[h] || []; const e = filas.slice(0, 10).findIndex(f => { const c = f.map(normalizar); return c.some(x => /^COD\w*\.? SIGET/.test(x)) && c.some(x => /^COD\w*\.? (MEMO )?CPT/.test(x)); }); if (e < 0) return;
    const cab = filas[e].map(normalizar); const col = re => cab.findIndex(x => re.test(x)); const [caso, cod, nombre, estado] = [/^COD\w*\.? SIGET/, /^COD\w*\.? (MEMO )?CPT/, /^(CLIENTE|NOMBRE)/, /^ESTADO/].map(col); hojas++;
    filas.slice(e + 1).forEach(f => {
      const c = /^(?:CR|DA|DF|RE)\d[1-9OND]20\d{2}\d\w*/.exec(normalizarCodigo(f[caso]))?.[0]; const k = leerCodigoCPTI(f[cod]);
      if (!c || !k) return;
      const antes = por.get(c); const mismo = antes?.n === k.n && antes.anio === k.anio;
      por.set(c, { caso: c, ...k, nombre: String(f[nombre] ?? '').replace(/\s+/g, ' ').trim() || antes?.nombre || '', falta: SIN_HACER.test(normalizar(f[estado])), visto: (mismo && antes.visto) || fechaHoja(h) });
    });
  });
  return { pares: [...por.values()], hojas };
}
// Qué se hace con cada uno. poner: casos de la app sin código; iguales: ya lo tienen; distintos: tienen otro (no se tocan);
// fuera: de casos que no están en la app (quedan en el registro); raros: el año del código no puede ser (antes del caso,
// después de la hoja donde salió por primera vez o, en el año que corre, de un caso de hace dos o más): no se traen
export function planTraer(pares, { campanas, reclamos, registro, hoy }) {
  const p = { poner: [], iguales: [], distintos: [], fuera: [], raros: [], ultimos: {} }; const m = new Map(); const este = Number(hoy.slice(0, 4));
  Object.entries(campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, c]) => [c.codigo, c.codigoEnte].filter(Boolean).forEach(k => m.set(normalizarCodigo(k), { clave, id, c, est: c.ft?.estudio }))));
  pares.forEach(x => {
    const del = Number(/^..\d.(20\d{2})/.exec(x.caso)[1]); const codigo = codigoCPTI(x.n, x.anio);
    if (x.anio < del || x.anio > este || (x.visto && x.anio > Number(x.visto.slice(0, 4))) || (x.anio === este && x.anio > del + 1)) return p.raros.push({ ...x, codigo });
    p.ultimos[x.anio] = Math.max(p.ultimos[x.anio] || 0, x.n);
    const id = claveExpediente(x.caso); const y = m.get(x.caso) || (id && reclamos?.[id] ? { clave: 'reclamo', id, c: reclamos[id], est: reclamos[id].estudio } : null);
    if (!y) { if (registro?.[x.anio]?.[claveNumero(x.n)]?.fuera?.[x.caso]) p.iguales.push({ ...x, codigo }); else p.fuera.push({ ...x, codigo }); return null; }
    const fila = { ...x, codigo, key: claveDeCaso(y.clave, y.id), clave: y.clave, id: y.id }; const tiene = y.est?.memo?.codigo; const t = leerCodigoCPTI(tiene);
    return (!tiene ? p.poner : t?.n === x.n && t.anio === x.anio ? p.iguales : p.distintos).push(tiene ? { ...fila, tiene } : fila);
  });
  return p;
}
