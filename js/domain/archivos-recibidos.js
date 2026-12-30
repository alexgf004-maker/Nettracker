// Archivos que se sueltan en cualquier pantalla (pedido del equipo; se construyó la propuesta recomendada, "Donde
// estés"): qué es cada uno y a dónde va. Cada Excel se prueba con los mismos lectores de su pantalla, así que lo que
// aquí se reconoce es lo que allá se acepta. Funciones puras: reciben lo ya leído y los datos de la app.
import { hojaCuadro } from './cuadro.js';
import { filasDespacho } from './despachos.js';
import { partesCodigoRE, todosFT } from './expedientes.js';
import { esControlGeneral } from './traer-casos.js';
import { fechaDeHoja, ultimaHojaDatos } from './mci.js';
import { leerProgramacion, planificarFechas } from './fechas.js';
import { hojaFNE } from './fne.js';
import { seccionesFotos } from './fotos-memo.js';
import { ftDeRemedicion } from './ft.js';
import { leerControlPuntos, leerCoordenadas, leerHoja, leerListadoEnte, leerListados, normalizar, primeraHoja } from './listados.js';
import { hojaMultiplicadores, planificarMultiplicadores } from './multiplicadores.js';
import { hojaPlanillas } from './planillas-contratista.js';
import { nombreCampana, normalizarCodigo, periodoCampana, tipoDeRegistro } from './trabajo.js';

const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const juntar = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l.at(-1)}` : l[0] || '');
const fecha = f => f.split('-').reverse().join('/');

// ── Qué Excel es ──
// libro: { nombre, hojas: { [hoja]: filas }, orden }. En orden: los que llevan las columnas de otro van antes que él
const cabeza = filas => (filas?.[0] || []).map(normalizar);
const enAlguna = (l, cumple) => l.orden.some(n => cumple(l.hojas[n] || []));
const conColumna = (filas, re) => filas.slice(0, 20).some(f => (f || []).some(c => re.test(normalizar(c))));
const NO_SERIE = ['NO_SERIE', 'NO SERIE', 'SERIE'];
const EXCEL = [
  ['fne', l => !!hojaFNE(l)], // su encabezado también trae COD SIGET, como el del MCI
  ['cuadro', l => !!hojaCuadro(l.orden.map(nombre => ({ nombre, filas: l.hojas[nombre] || [] })))],
  // La programación también trae una hoja que empieza con DATA: el MCI se conoce por su encabezado
  ['general', esControlGeneral],
  ['mci', l => cabeza(l.hojas[ultimaHojaDatos(l.orden)]).includes('COD SIGET')],
  // El listado de puntos por validar trae el ESTADO del multiplicador, pero no su configuración ni su TAP
  ['multiplicadores', l => !!hojaMultiplicadores(l) && enAlguna(l, f => conColumna(f, /^(CONFIGURACION|POSICION DE TAP)/))],
  ['planillas', l => hojaPlanillas(l).filas.length > 0],
  ['despacho', l => (filasDespacho(primeraHoja(l)) || []).some(f => f.serie)],
  ['programacion', l => !!leerHoja(l, leerProgramacion)],
  ['listado', l => !leerListadoEnte(primeraHoja(l), l.nombre).error],
  ['control', l => !leerControlPuntos(l.hojas.LISTADO || primeraHoja(l)).error],
  ['validacion', l => ['NC', 'CODIGO SIGET', 'NOMBRE'].every(c => cabeza(primeraHoja(l)).includes(c))],
  ['equipos', l => { const c = cabeza(primeraHoja(l)); return NO_SERIE.some(x => c.includes(x)) && ['MODELO', 'MARCA', 'VINETA'].some(x => c.includes(x)); }],
  ['coordenadas', l => !!leerHoja(l, f => leerCoordenadas(f, []))],
];
export const tipoDeExcel = libro => EXCEL.find(([, es]) => es(libro))?.[0] || null;
// Para estos no hacen falta todas las filas: basta el principio (la base de coordenadas trae cientos de miles)
export const SOLO_PRINCIPIO = ['cuadro', 'mci', 'general', 'coordenadas'];

// ── De qué caso es un TXT ──
// Se llama como el caso; "(1)", "- copia" o "Copia de" se lo agregan el navegador o Windows al repetir un archivo
export const codigoDeArchivo = nombre => normalizarCodigo(String(nombre || '').replace(/\.[^.]*$/, '').replace(/^copia de\s+/i, '').replace(/(?:\s*-\s*(?:copia|copy))?(?:\s*\(\d+\))?$/i, ''));

export function indiceCasos(campanas) {
  const m = new Map();
  Object.entries(campanas || {}).forEach(([clave, g]) => Object.entries(g?.casos || {}).forEach(([id, caso]) => [caso.codigo, caso.codigoEnte].filter(Boolean).forEach(c => m.set(normalizarCodigo(c), { clave, id, caso }))));
  return m;
}
// { k: 'medicion' (caso de campaña) | 'remedicion' | 'reclamo' (con instalación) | 'fuera' (sin ella) | 'suelta', … }
export function destinoTXT(nombre, ctx) {
  const codigo = codigoDeArchivo(nombre); const caso = ctx.casos.get(codigo);
  if (caso) return { k: 'medicion', codigo, ...caso };
  const deCampana = ctx.ft.filter(x => x.tipo === 'campana'); const ft = ftDeRemedicion(codigo, deCampana) || ftDeRemedicion(codigo, deCampana, { cerrados: true });
  if (ft) return { k: 'remedicion', codigo, clave: ft.clave, id: ft.id, de: ft.codigo, caso: ft.caso };
  // Reclamos: el nombre empieza con el código de la medición (o con el nombre de su punto) y sigue lo que sea
  const empieza = c => c.length > 3 && codigo.startsWith(c) && !/^\d/.test(codigo.slice(c.length));
  const insts = ctx.records.filter(r => tipoDeRegistro(r) === 'reclamo' && empieza(normalizarCodigo(r.caso)))
    .sort((a, b) => normalizarCodigo(b.caso).length - normalizarCodigo(a.caso).length || Number(!!a.analisisReclamo) - Number(!!b.analisisReclamo) || (b.fechaInstalacion || '').localeCompare(a.fechaInstalacion || ''));
  if (insts.length) return { k: 'reclamo', codigo, inst: insts[0] };
  const re = partesCodigoRE(/^RE\d[1-9OND]20\d{2}\d+/.exec(codigo)?.[0]);
  const id = re && Object.keys(ctx.reclamos || {}).find(k => partesCodigoRE(ctx.reclamos[k]?.codigo)?.resto === re.resto);
  return id ? { k: 'fuera', codigo: codigo.slice(0, 3 + re.resto.length), id, n: re.n } : { k: 'suelta', codigo };
}

// ── La lista ──
// Datos de la app con lo que se busca varias veces ya armado
export const contexto = ({ campanas, reclamos, records, equipos, hoy }) => ({
  campanas: campanas || {}, reclamos: reclamos || {}, records: records || [], equipos: equipos || [], hoy,
  casos: indiceCasos(campanas), ft: todosFT(campanas, reclamos, records || [], hoy),
});
const deClave = (ctx, clave, g = ctx.campanas[clave]) => `Campaña de ${nombreCampana(g).toLowerCase()}, ${g.area}`;
const nombres = (archivos, muchos) => (archivos.length < 3 ? juntar(archivos.map(f => f.name)) : `${archivos.length} ${muchos}`);
const sinCoordenadas = g => Object.values(g?.casos || {}).filter(c => c.lat === undefined || c.lat === null || c.lat === '').length;
const recientes = campanas => Object.keys(campanas).sort((a, b) => b.localeCompare(a));
// Cuántas filas de un Excel ({ codigo }) son de cada campaña de la app
function porCampana(ctx, codigos) {
  const n = {}; codigos.forEach(c => { const x = ctx.casos.get(normalizarCodigo(c)); if (x) n[x.clave] = (n[x.clave] || 0) + 1; });
  return Object.entries(n).sort((a, b) => a[0].localeCompare(b[0]));
}
const areaDe = (ctx, codigo) => { const c = normalizarCodigo(codigo); const x = ctx.casos.get(c); const resto = partesCodigoRE(c)?.resto;
  return x ? ctx.campanas[x.clave].area : resto && Object.values(ctx.reclamos).find(e => partesCodigoRE(e?.codigo)?.resto === resto)?.area; };
const SIN_CASOS = 'Ninguno de sus casos está en la app: importa primero el listado de su campaña';

// Cada uno: leídos de ese tipo → filas de la lista. listo: se puede abrir; guarda: se guarda al abrirlo
const ARMAR = {
  // Todos juntos en una sola ventana; el control de puntos que venga con ellos completa los casos
  listado(l, ctx) {
    const { campanas } = leerListados(l.map(x => x.libro)); const control = l.some(x => x.k === 'control');
    const lineas = campanas.map(c => {
      const ids = Object.keys(c.casos); const nuevos = ids.filter(id => !ctx.campanas[c.clave]?.casos?.[id]).length; const ya = ids.length - nuevos;
      return `${deClave(ctx, c.clave, c)}: ${!ya ? cuantos(nuevos, 'caso nuevo', 'casos nuevos') : !nuevos ? cuantos(ya, 'caso que ya está', 'casos que ya están') : `${cuantos(nuevos, 'caso nuevo', 'casos nuevos')} y ${ya} que ya ${ya === 1 ? 'está' : 'están'}`}`;
    });
    const uno = l.filter(x => x.k === 'listado').length === 1;
    return [{ id: 'listado', archivos: l.map(x => x.archivo), nombre: nombres(l.map(x => x.archivo), 'archivos de Excel'), que: `${uno ? 'Listado' : 'Listados'} del ente${control ? ' y control de puntos' : ''}`, lineas: lineas.length ? lineas : ['No trae casos que se puedan guardar'], listo: true, sigue: uno ? 'el listado' : 'los listados' }];
  },
  multiplicadores: (l, ctx) => l.map(x => {
    const { planes, sinCaso } = planificarMultiplicadores(hojaMultiplicadores(x.libro).filas, ctx.campanas);
    return { ...deExcel(x), que: 'Multiplicadores', sigue: 'los multiplicadores', clave: planes[0]?.clave, listo: planes.length > 0,
      lineas: planes.length ? [...planes.map(p => `${deClave(ctx, p.clave)}: ${cuantos(p.asignaciones.length, 'caso', 'casos')}`), ...(sinCaso.length ? [`${cuantos(sinCaso.length, 'caso no está', 'casos no están')} en la app`] : [])] : [SIN_CASOS] };
  }),
  programacion: (l, ctx) => l.map(x => {
    const { planes, sinCampana } = planificarFechas(leerHoja(x.libro, leerProgramacion).filas, ctx.campanas);
    return { ...deExcel(x), que: 'Programación de instalaciones', sigue: 'la programación', clave: planes[0]?.clave, listo: planes.length > 0,
      lineas: planes.length ? [...planes.map(p => `${deClave(ctx, p.clave)}: ${cuantos(p.asignaciones.length, 'caso', 'casos')} en ${cuantos(p.dias.length, 'día', 'días')}`), ...(sinCampana.length ? [`${cuantos(sinCampana.length, 'caso no está', 'casos no están')} en la app`] : [])] : [SIN_CASOS] };
  }),
  // Control de puntos sin listados: completa los casos que ya están
  control: (l, ctx) => l.flatMap(x => {
    const que = 'Control de puntos'; const { porCodigo } = leerControlPuntos(x.libro.hojas.LISTADO || primeraHoja(x.libro)); const claves = porCampana(ctx, Object.keys(porCodigo));
    if (!claves.length) return [{ ...deExcel(x), que, lineas: [`${SIN_CASOS} (se pueden soltar juntos)`] }];
    return claves.map(([clave, n]) => ({ ...deExcel(x, clave), que, clave, listo: true, guarda: true, sigue: 'el control de puntos', lineas: [`${deClave(ctx, clave)}: ${cuantos(n, 'caso', 'casos')}. Se guarda al abrirlo; lo corregido a mano no cambia`] }));
  }),
  coordenadas: (l, ctx, elegido) => l.map(x => {
    const base = { ...deExcel(x), que: 'Base de coordenadas', sigue: 'las coordenadas', guarda: true };
    const opciones = recientes(ctx.campanas).filter(k => sinCoordenadas(ctx.campanas[k])).map(k => [k, `${nombreCampana(ctx.campanas[k])}, ${ctx.campanas[k].area} (${sinCoordenadas(ctx.campanas[k])} sin coordenadas)`]);
    if (!opciones.length) return { ...base, lineas: ['Todos los casos de la app ya tienen coordenadas'] };
    const clave = opciones.length === 1 ? opciones[0][0] : elegido[base.id]?.campana; const g = ctx.campanas[clave];
    return { ...base, clave, listo: !!g, pide: opciones.length > 1 ? [{ campo: 'campana', titulo: 'Elegir campaña', valor: clave || '', opciones }] : [],
      lineas: g ? [`${deClave(ctx, clave)}: ${cuantos(sinCoordenadas(g), 'caso', 'casos')} sin coordenadas. Se guardan al abrirla`] : [], ...(g ? {} : { que: 'Base de coordenadas: ¿para qué campaña?' }) };
  }),
  despacho: (l, ctx) => l.map(x => {
    const filas = filasDespacho(primeraHoja(x.libro)).filter(f => f.serie); const areas = [...new Set(filas.map(f => areaDe(ctx, f.caso)).filter(Boolean))];
    return { ...deExcel(x), que: 'Despacho a Campos y Servicios', sigue: 'el despacho', area: areas.length === 1 ? areas[0] : null, listo: true, lineas: [`${cuantos(filas.length, 'equipo', 'equipos')}${areas.length === 1 ? ` de ${areas[0]}` : ''}`] };
  }),
  planillas: (l, ctx) => l.flatMap(x => {
    const que = 'Planillas del contratista'; const claves = porCampana(ctx, hojaPlanillas(x.libro).filas.map(f => f.codigo));
    if (!claves.length) return [{ ...deExcel(x), que, lineas: [SIN_CASOS] }];
    return claves.map(([clave, n]) => { const antes = ctx.campanas[clave].planillasContratista?.subido?.fecha;
      return { ...deExcel(x, clave), que, clave, listo: true, guarda: true, sigue: 'las planillas', lineas: [`${deClave(ctx, clave)}: ${cuantos(n, 'planilla', 'planillas')}. Se guardan al abrirlas${antes ? ` y reemplazan las del ${fecha(antes)}` : ''}`] }; });
  }),
  foto(l, ctx, elegido) {
    const archivos = l.map(x => x.archivo); const una = archivos.length === 1; const e = elegido.foto || {}; const casos = casosConFotos(ctx); const caso = casos.find(c => c.v === e.caso);
    const base = { id: 'foto', archivos, nombre: nombres(archivos, 'fotos'), sigue: una ? 'la foto' : 'las fotos', guarda: true };
    if (!casos.length) return [{ ...base, que: una ? 'Una foto' : cuantos(archivos.length, 'foto', 'fotos'), lineas: ['Van en el estudio de un caso de BT y no hay ninguno abierto'] }];
    const secciones = caso?.secciones || []; const seccion = secciones.find(s => s.sid === e.seccion) || (e.seccion === 'nueva' ? null : secciones[0]);
    const pide = [{ campo: 'caso', titulo: 'Elegir caso', rotulo: caso ? 'Caso' : '', valor: caso?.v || '', opciones: casos.map(c => [c.v, c.t]) }];
    if (secciones.length) pide.push({ campo: 'seccion', rotulo: 'Sección', valor: seccion?.sid || 'nueva', opciones: [...secciones.map(s => [s.sid, s.titulo || 'Sin nombre']), ['nueva', 'Sección nueva']] });
    if (!caso) return [{ ...base, pide, que: una ? 'Una foto: ¿de qué caso es?' : `${archivos.length} fotos: ¿de qué caso son?`, lineas: [] }];
    return [{ ...base, pide, clave: caso.clave, caso: caso.id, seccion: seccion?.sid || null, listo: true, que: una ? 'Foto del estudio' : 'Fotos del estudio', lineas: [`${una ? 'Se guarda' : 'Se guardan'} al ${una ? 'abrirla' : 'abrirlas'}`] }];
  },
  memo: l => l.map(x => ({ ...deExcel(x), que: 'Memo para revisar', sigue: 'el memo', listo: true, lineas: [`${[x.memo.codigo, x.memo.caso && `caso ${x.memo.caso}`].filter(Boolean).join(', ')}. Se compara con la app; no se guarda`] })),
  validacion: l => l.map(x => ({ ...deExcel(x), que: 'Usuarios para validar el TAP', sigue: 'la validación', listo: true, lineas: [`${cuantos(primeraHoja(x.libro).slice(1).filter(f => (f || []).some(v => String(v ?? '').trim())).length, 'usuario', 'usuarios')}`] })),
  equipos: (l, ctx) => l.map(x => {
    const [enc, ...filas] = primeraHoja(x.libro); const c = (enc || []).map(normalizar).findIndex(h => NO_SERIE.includes(h)); const serie = v => String(v ?? '').trim().toUpperCase();
    const hay = new Set(ctx.equipos.map(e => serie(e.serie))); const series = filas.map(f => serie(f?.[c])).filter(Boolean); const nuevos = series.filter(s => !hay.has(s)).length;
    return { ...deExcel(x), que: 'Equipos para el inventario', sigue: 'los equipos', listo: true, lineas: [`${cuantos(nuevos, 'nuevo', 'nuevos')}${series.length > nuevos ? ` y ${series.length - nuevos} que ya ${series.length - nuevos === 1 ? 'está' : 'están'}` : ''}`] };
  }),
  // El Control general trae los casos del equipo; con él, el MCI no es para el de esta semana sino para traerlos
  general: l => [{ id: 'general', archivos: l.map(x => x.archivo), nombre: nombres(l.map(x => x.archivo), 'archivos de Excel'), que: 'Casos del equipo', sigue: 'los casos del equipo', listo: true,
    lineas: [l.some(x => x.k === 'mci') ? 'Con el MCI. Se ve todo antes de guardarlo' : 'Falta el MCI para traerlos: se pide al abrirlo'] }],
  mci: l => l.map(x => { const f = fechaDeHoja(ultimaHojaDatos(x.libro.orden)); return { ...deExcel(x), que: 'MCI de la semana pasada', sigue: 'el MCI', listo: true, lineas: [`Se descarga el de hoy con los avances${f ? ` desde el ${fecha(f)}` : ''}`] }; }),
  fne: l => l.map(x => ({ ...deExcel(x), que: 'FNE, necesidades de ejecución', sigue: 'el FNE', listo: true, lineas: ['Se compara con la app: qué casos ya están, qué fechas puso DELSUR y qué no coincide'] })),
  cuadro: l => l.map(x => ({ ...deExcel(x), que: 'Cuadro de avance de CPT DELSUR', sigue: 'el cuadro', listo: true, lineas: ['Se descarga lleno, con el estado y el avance de cada caso'] })),
};
const deExcel = (x, extra = '') => ({ id: [x.k, extra, x.archivo.name].join('|'), archivos: [x.archivo], nombre: x.archivo.name });

// Casos de BT con estudio, donde van las fotos del memo: los FT abiertos y los reclamos. secciones: las que ya tienen
export function casosConFotos(ctx) {
  const ft = ctx.ft.filter(x => x.area === 'CPT BT' && !x.cerrado);
  const est = (clave, id) => (clave === 'reclamo' ? ctx.reclamos[id]?.estudio : ctx.campanas[clave]?.casos?.[id]?.ft?.estudio);
  const uno = (clave, id, codigo, nombre) => ({ v: `${clave}~${id}`, clave, id, t: [codigo, nombre].filter(Boolean).join(', '), secciones: seccionesFotos(est(clave, id)?.fotos || {}) });
  return [...ft.map(x => uno(x.clave, x.id, x.codigo, x.caso?.nombre)),
    ...Object.entries(ctx.reclamos).filter(([id, e]) => e?.area === 'CPT BT' && !ft.some(x => x.clave === 'reclamo' && x.id === id)).map(([id, e]) => uno('reclamo', id, e.codigo, e.nombre))];
}

// Los TXT: los de una campaña van juntos; los de un reclamo, con los de su misma medición
function armarTXT(l, ctx) {
  const items = new Map(); const sueltos = [];
  const poner = (id, base, x) => { if (!items.has(id)) items.set(id, { id, archivos: [], codigos: [], listo: true, ...base }); const it = items.get(id); it.archivos.push(x.archivo); it.codigos.push(x.d.codigo); };
  l.map(x => ({ ...x, d: destinoTXT(x.archivo.name, ctx) })).forEach(x => {
    const { d } = x;
    if (d.k === 'medicion') return poner(`medicion|${d.clave}`, { k: 'medicion', clave: d.clave }, x);
    if (d.k === 'remedicion') return poner(`remedicion|${d.clave}|${d.id}`, { k: 'remedicion', clave: d.clave, caso: d.id, de: d.de, guarda: true, sigue: 'la remedición' }, x);
    if (d.k === 'reclamo') return poner(`reclamo|${d.inst.id}`, { k: 'reclamo', inst: d.inst, sigue: 'la medición' }, x);
    if (d.k === 'fuera') return poner(`fuera|${d.id}|${d.n}`, { k: 'fuera', caso: d.id, n: d.n, sigue: 'la medición' }, x);
    return sueltos.push(x);
  });
  const QUE = {
    medicion: it => {
      const ids = [...new Set(it.codigos)]; const n = ids.length; const ya = ids.filter(c => { const r = ctx.casos.get(c)?.caso.resultado; return r && r.origen !== 'externo'; }).length; const repetidos = it.codigos.length - n;
      return { que: n === 1 ? 'Medición' : 'Mediciones', sigue: n === 1 ? 'la medición' : 'las mediciones', lineas: [`${deClave(ctx, it.clave)}: ${n === 1 ? ids[0] : `${n} casos por analizar`}${ya ? `, ${n === 1 ? 'que ya tenía resultado' : `${ya} ya ${ya === 1 ? 'tenía' : 'tenían'} resultado`}` : ''}`, ...(repetidos ? [`${cuantos(repetidos, 'archivo repetido', 'archivos repetidos')}: se toma el más reciente`] : [])] };
    },
    remedicion: it => { const ids = [...new Set(it.codigos)].sort(); const una = ids.length === 1;
      return { que: una ? 'Remedición' : 'Remediciones', sigue: una ? 'la remedición' : 'las remediciones', lineas: [`${juntar(ids)}, del caso ${it.de}. Se ${una ? 'guarda' : 'guardan'} en el caso al ${una ? 'abrirla' : 'abrirlas'}`] }; },
    reclamo: it => ({ que: 'Medición de un reclamo', lineas: [`${it.inst.caso}${it.inst.reclamo?.punto && it.inst.reclamo.punto !== it.inst.caso ? `, ${it.inst.reclamo.punto}` : ''}: se abre su análisis${it.inst.analisisReclamo ? '; el que ya tenía cambia solo si lo guardas' : ''}`] }),
    fuera: it => ({ que: 'Medición de un reclamo', lineas: [`${it.codigos[0]} no tiene instalación en la app: se agrega como medición hecha fuera`] }),
  };
  const out = [...items.values()].map(it => ({ ...it, nombre: nombres(it.archivos, 'archivos TXT'), ...QUE[it.k](it) }));
  // Sin caso en la app: una medición (tensión y armónicos) se puede ver en Graficar; si son varias, falta su campaña
  const una = sueltos.length === 1 || (sueltos.length === 2 && new Set(sueltos.map(x => x.tipo)).size === 2);
  if (sueltos.length) {
    const archivos = sueltos.map(x => x.archivo); const deCampana = sueltos.some(x => periodoCampana(x.d.codigo));
    out.push({ id: 'suelta', k: 'suelta', archivos, nombre: nombres(archivos, 'archivos TXT'), sigue: 'la medición', listo: una, que: una ? 'Medición sin caso en la app' : 'Mediciones de casos que no están en la app',
      lineas: [una ? 'Se abre en Graficar; no se guarda' : deCampana ? 'Importa primero el listado de su campaña' : 'Para verlas en Graficar, súbelas de una en una'] });
  }
  return out;
}

// El orden en que se abren: primero lo que otros necesitan y, al final, lo que solo se mira
const ORDEN = ['listado', 'multiplicadores', 'programacion', 'control', 'coordenadas', 'despacho', 'planillas', 'medicion', 'remedicion', 'reclamo', 'fuera', 'foto', 'validacion', 'equipos', 'general', 'mci', 'cuadro', 'fne', 'memo', 'suelta'];
// todos: [{ archivo, k, libro?, tipo?, memo?, no? }]; elegido: { [id]: { campo: valor } } lo que se eligió en la lista.
// Devuelve [{ id, k, archivos, nombre, que, lineas, listo, guarda, sigue, pide, … }], con lo que no se reconoce al final
export function armarLista(todos, ctx, elegido = {}) {
  // Un TXT con el nombre de un caso va a su campaña aunque no se conozca su formato: el análisis dice qué le falta
  const leidos = todos.map(x => (x.k === 'txt' && !x.tipo && !ctx.casos.has(codigoDeArchivo(x.archivo.name)) ? { ...x, no: 'No es un TXT de tensión ni de armónicos' } : x));
  const de = k => leidos.filter(x => !x.no && x.k === k); const juntos = de('listado').length > 0; const conGeneral = de('general').length > 0;
  const items = Object.entries(ARMAR).flatMap(([k, armar]) => {
    const l = k === 'listado' && juntos ? leidos.filter(x => !x.no && ['listado', 'control'].includes(x.k)) : (k === 'control' && juntos) || (k === 'mci' && conGeneral) ? [] : k === 'general' && conGeneral ? leidos.filter(x => !x.no && ['general', 'mci'].includes(x.k)) : de(k);
    return l.length ? armar(l, ctx, elegido).map(it => ({ k, ...it })) : [];
  });
  if (de('txt').length) items.push(...armarTXT(de('txt'), ctx));
  const no = new Map(); leidos.filter(x => x.no).forEach(x => no.set(x.no, [...(no.get(x.no) || []), x.archivo]));
  // Lo que pide elegir algo va después de lo demás (y ahí se queda al elegirlo, para que no salte de lugar)
  const lugar = it => (it.pide?.length ? 1 : it.listo ? 0 : 2);
  return [...items.sort((a, b) => lugar(a) - lugar(b) || ORDEN.indexOf(a.k) - ORDEN.indexOf(b.k)),
    ...[...no].map(([motivo, archivos]) => ({ id: `no|${motivo}`, k: null, archivos, nombre: nombres(archivos, 'archivos'), que: 'No se reconoce', lineas: [motivo], listo: false }))];
}

// Los TXT de una campaña, listos para su análisis: con el nombre del caso y uno por caso (el más reciente)
export function txtDeCampana(archivos) {
  const m = new Map(); [...archivos].sort((a, b) => (a.lastModified || 0) - (b.lastModified || 0)).forEach(f => m.set(codigoDeArchivo(f.name), f));
  return [...m].map(([codigo, f]) => (f.name.replace(/\.[^.]*$/, '').trim().toUpperCase() === codigo ? f : new File([f], `${codigo}.txt`, { type: f.type, lastModified: f.lastModified })));
}
