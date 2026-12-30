// Expedientes de reclamo: crear desde el correo de DELSUR, editar datos, ubicar al usuario
// y registrar la instalación de cada medición.
import { db, leerDeLaBase, mudar, push, ref, set, update } from '../firebase.js';
import { planCorregirCodigo, revisarCodigoNuevo } from '../domain/corregir-codigo.js';
import { sinConexion } from './conexion.js';
import { aplicarDatosPlanilla } from './planilla.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { userArea } from '../config.js';
import { emptyForm } from '../utils.js';
import { CAMPOS_RECLAMO, casoPorCodigo, claveExpediente, codigoDS, codigoMedicion, DIAS_RETIRO_RECLAMO, filasDespachoReclamo, ftReclamos, leerCorreoReclamo, listaExpedientes, partesCodigoRE, PUNTO_DS, reclamosParaDespacho } from '../domain/expedientes.js';
import { leerTension, tipoDeTXT } from '../domain/reclamo.js';
import { abrirAnalisisReclamo, cargarTXTReclamo, completarHorasFT, leerMinimosReclamo } from './analisis-reclamo.js';
import { validarFilaCarga } from './carga.js';
import { coordenadaValida } from '../domain/listados.js';
import { hoyLocal, normalizarCodigo, sumarDias } from '../domain/trabajo.js';
import { buscarCoordenadas } from './campanas.js';
import { abrirEstudio } from './estudio.js';
import { falta } from '../data/sync.js';
import { render } from '../views/render.js';
import { eliminarConCopia } from './papelera.js';

const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });

// ── Nuevo reclamo ──

export function abrirNuevoReclamo() {
  state.nuevoReclamo = { texto: '', datos: Object.fromEntries(CAMPOS_RECLAMO.map(k => [k, ''])), area: userArea(), recibido: hoyLocal() };
  render();
}
export function cerrarNuevoReclamo() { state.nuevoReclamo = null; render(); }

// Al pegar el correo se llenan los campos (lo ya escrito a mano se respeta)
export function leerCorreoNuevoReclamo(texto) {
  const n = state.nuevoReclamo; if (!n) return;
  n.texto = texto;
  const leidos = leerCorreoReclamo(texto);
  for (const k of CAMPOS_RECLAMO) if (leidos[k] && !n.manual?.[k]) n.datos[k] = leidos[k];
  render();
}
export function setCampoNuevoReclamo(campo, valor) {
  const n = state.nuevoReclamo; if (!n) return;
  if (campo === 'area' || campo === 'recibido') n[campo] = valor;
  else { n.datos[campo] = valor; (n.manual ??= {})[campo] = true; }
}

export async function guardarNuevoReclamo() {
  const n = state.nuevoReclamo; if (!n) return;
  const datos = Object.fromEntries(Object.entries(n.datos).map(([k, v]) => [k, String(v || '').trim()]));
  datos.codigo = normalizarCodigo(datos.codigo);
  if (!partesCodigoRE(datos.codigo)) return showToast('El código debe ser de reclamo, por ejemplo RE182026201');
  const id = claveExpediente(datos.codigo);
  if (state.reclamos?.[id]) {
    showToast(`Ya existe el expediente de ${state.reclamos[id].codigo}`);
    state.nuevoReclamo = null; abrirExpediente(id);
    return;
  }
  await set(ref(db, 'reclamos/' + id), { ...datos, area: n.area, recibido: n.recibido || hoyLocal(), creado: firma() });
  Object.assign(state, { nuevoReclamo: null, expedienteId: id, expedienteVista: 'datos', expedientePunto: null, inspAbiertas: {} });
  showToast('Reclamo creado');
  render();
  if (datos.nc) completarCoordenadasReclamo(id, { silencioso: true });
}

// ── Expediente ──

let alturaLista = 0;
export function abrirExpediente(id) {
  if (!state.expedienteId) alturaLista = window.scrollY;
  Object.assign(state, { expedienteId: id, expedienteVista: 'recorrido', expedientePunto: null, inspAbiertas: {} });
  render(); window.scrollTo(0, 0);
  const e = listaExpedientes({ [id]: state.reclamos?.[id] }, state.records, hoyLocal())[0]; if (e) leerMinimosReclamo(e.resumen.mediciones); completarHorasFT(ftReclamos({ [id]: state.reclamos?.[id] }, state.records, hoyLocal()));
}
export function cerrarExpediente() { state.expedienteId = null; render(); window.scrollTo(0, alturaLista); }
export function setExpedienteVista(vista) { state.expedienteVista = vista; render(); }
export function verPuntoReclamo(instId) { state.expedientePunto = state.expedientePunto === instId ? null : instId; render(); }
export function verSeccionInspeccion(k) { state.inspAbiertas = { ...state.inspAbiertas, [k]: !state.inspAbiertas[k] }; render(); }
// Estudio del reclamo; ir: 'memo' o 'informe' lo abre ahí
export function estudioReclamo(id, ir = '') {
  const e = listaExpedientes({ [id]: state.reclamos?.[id] }, state.records, hoyLocal())[0]; if (!e) return;
  return abrirEstudio('reclamo', 'reclamo', id, { codigo: e.resumen.actual?.codigo || e.codigo, trafoCaso: e.ct || e.corte || '', ir });
}
// En la compu el reclamo va en columnas: al cambiar el ancho de la ventana se vuelve a acomodar
['(min-width: 1024px)', '(min-width: 1380px)'].forEach(q => window.matchMedia?.(q).addEventListener?.('change', () => { if ((state.tab === 'reclamos' && state.expedienteId) || state.estudio) render(); }));

export function guardarDatoExpediente(id, campo, valor) {
  let v = String(valor ?? '').trim();
  if (campo === 'lat' || campo === 'lng') {
    if (v && Number.isNaN(Number(v))) return showToast('La coordenada debe ser un número');
    v = v ? Number(v) : null;
  }
  update(ref(db, 'reclamos/' + id), { [campo]: v === '' ? null : v });
}

// "Es el mismo caso que…": se sigue en aquel. Lo que ya tenía este no se borra; al quitarlo vuelve a como estaba
export function guardarMismoCaso(id, valor) {
  const e = state.reclamos?.[id]; if (!e) return; const no = t => { render(); showToast(t, { error: true }); };
  if (!String(valor || '').trim()) return e.mismoCaso ? update(ref(db, 'reclamos/' + id), { mismoCaso: null }).then(() => showToast('Vuelve a llevarse aparte')) : null;
  const y = casoPorCodigo(valor, state); if (!y) return no('Ese código no está en la app');
  if (y.clave === 'reclamo' && y.id === id) return no('Es este mismo reclamo');
  const codigo = y.caso.codigo || y.caso.codigoEnte; if (y.caso.mismoCaso) return no(`${codigo} ya se sigue en ${y.caso.mismoCaso.codigo}: escribe ese`);
  const otro = Object.values(state.reclamos || {}).find(x => x?.mismoCaso && normalizarCodigo(x.mismoCaso.codigo) === normalizarCodigo(e.codigo)); if (otro) return no(`${otro.codigo} se sigue en este: cámbialo primero`);
  if (!confirm(`¿${e.codigo} es el mismo caso que ${codigo}? Se sigue ahí y este deja de contar sus 90 días aparte.`)) return render();
  update(ref(db, 'reclamos/' + id), { mismoCaso: { codigo, ...firma() } }).then(() => showToast(`Se sigue en ${codigo}`));
}

// Coordenadas desde la base cargada en la app (nodo coordenadas, por NC)
export async function completarCoordenadasReclamo(id, { silencioso = false } = {}) {
  const e = state.reclamos?.[id]; if (!e?.nc) return silencioso || showToast('Escribe el NC (ID de usuario) para buscar sus coordenadas');
  const coords = await buscarCoordenadas([e.nc]);
  const c = coords[e.nc];
  if (!c || !coordenadaValida(c.lat, c.lng)) return silencioso || showToast('El NC no está en la base de coordenadas; escríbelas a mano');
  await update(ref(db, 'reclamos/' + id), { lat: c.lat, lng: c.lng });
  showToast('Coordenadas del usuario completadas');
}

// Lleva al formulario de nueva instalación con el código de la medición, la dirección y el retiro al 8.º día.
// punto: { n, nombre } para un punto adicional (medidor, trafo, tablero…): lleva el nombre como caso y queda vinculado.
export function registrarInstalacionReclamo(id, codigo, punto = null) {
  const e = state.reclamos?.[id]; if (!e) return;
  const hoy = hoyLocal();
  state.form = {
    ...emptyForm(), caso: codigo, lugar: [e.nombre, e.direccion].filter(Boolean).join(' · '),
    ...(punto ? { reclamo: { id, n: punto.n, punto: punto.nombre } } : {}),
    lat: e.lat ?? null, lng: e.lng ?? null, fechaInstalacion: hoy, fechaRetiro: sumarDias(hoy, DIAS_RETIRO_RECLAMO), areaInstalacion: e.area || userArea(),
  };
  aplicarDatosPlanilla(state.form); // los datos del reclamo ya van a la planilla
  state.volverA = { tab: 'reclamos', expedienteId: id };
  state.tab = 'instalaciones'; state.instTab = e.area === 'CPT BT' ? 'cpt_bt' : 'cpt_mt';
  state.editId = null; state.formPaso = 1; state.view = 'form';
  render();
}

export function eliminarExpediente(id) {
  const e = state.reclamos?.[id]; if (!e) return;
  if (!confirm(`¿Eliminar el expediente de ${e.codigo}? Las instalaciones y sus análisis no se borran.`)) return;
  eliminarConCopia('Reclamo', [e.codigo, e.nombre].filter(Boolean).join(', '), ['reclamos/' + id]).then(() => showToast('Expediente eliminado'));
  state.expedienteId = null; render();
}

// ── Corregir el código (domain/corregir-codigo.js) ──
export function abrirCorregirCodigo(id) { state.corregirCodigo = { id, codigo: '', dejar: {} }; render(); document.getElementById('cc-codigo')?.focus(); }
export function cerrarCorregirCodigo() { if (state.corregirCodigo?.guardando) return; state.corregirCodigo = null; render(); }
export function setCodigoCorrecto(v) { const c = state.corregirCodigo; if (c) { c.codigo = v; render(); } }
export function marcarInstCodigo(instId, si) { const c = state.corregirCodigo; if (c) { c.dejar[instId] = !si; render(); } }
export async function guardarCodigoCorregido() {
  const c = state.corregirCodigo; if (!c || c.guardando) return;
  const r = revisarCodigoNuevo(c.id, c.codigo, state); if (r.vacio || r.error) return showToast(r.error || 'Escribe el código correcto', { error: true });
  if (sinConexion() || state.datosGuardados) return showToast('Para corregir el código hace falta señal', { error: true });
  if (falta('levantamientos') || falta('dibujos')) return showToast('Todavía están llegando los levantamientos y dibujos. Prueba en unos segundos.');
  c.guardando = true; render();
  try {
    // Se parte de lo que hay en la base en este momento, no de lo que se ve
    const e = await leerDeLaBase(`reclamos/${c.id}`); if (!e) throw new Error('el reclamo ya no está');
    if (!r.soloNumero && await leerDeLaBase(`reclamos/${r.idNuevo}`)) throw new Error(`ya hay un reclamo con el código ${r.nuevo}`);
    const datosDibujos = {}; for (const [k] of r.dibujos) datosDibujos[k] = await leerDeLaBase(`dibujosDatos/${k}/datos`);
    await mudar(planCorregirCodigo(c.id, r, { e, dejar: c.dejar, equipos: state.equipos, libro: state.configMemoBT?.codigos, datosDibujos, firma: firma(), reclamos: state.reclamos }), { ruta: `reclamos/${r.idNuevo}`, valor: { codigo: r.nuevo, antes: e.codigo } });
    state.corregirCodigo = null; if (state.expedienteId === c.id) state.expedienteId = r.idNuevo;
    showToast(`Código corregido: ${r.nuevo}`);
  } catch (err) { console.warn(err); c.guardando = false; showToast(`No se cambió nada: ${err.message}`, { error: true }); }
  render();
}

// ── Puntos adicionales de una medición ──

export function abrirPuntoReclamo(id, n, instId = null) { state.puntoReclamo = { id, n, nombre: '', ...(instId ? { instId } : {}) }; render(); }
export function cerrarPuntoReclamo() { state.puntoReclamo = null; render(); }
export function setNombrePunto(v) { if (state.puntoReclamo) state.puntoReclamo.nombre = v; }

const nombrePunto = () => {
  const nombre = String(state.puntoReclamo?.nombre || '').trim();
  if (!nombre) showToast('Escribe el nombre del punto (medidor, trafo, tablero principal…)');
  return nombre;
};

// Instalación nueva para el punto: el nombre va como caso (así lo anotan en campo)
export function registrarPuntoReclamo() {
  const p = state.puntoReclamo; const nombre = nombrePunto(); if (!p || !nombre) return;
  state.puntoReclamo = null;
  registrarInstalacionReclamo(p.id, nombre.replace(/\s+/g, '').toLowerCase(), { n: p.n, nombre });
}

// Instalación que ya existe (registrada con un nombre libre): se vincula al expediente
export function vincularPuntoReclamo(instId) {
  const p = state.puntoReclamo; const nombre = nombrePunto(); if (!p || !nombre) return;
  update(ref(db, 'analizadores/' + instId), { reclamo: { id: p.id, n: p.n, punto: nombre } }).then(() => showToast('Punto vinculado al reclamo'));
  state.puntoReclamo = null; render();
}

export function desvincularPuntoReclamo(instId) {
  if (!confirm('¿Quitar este punto del reclamo? La instalación y su análisis no se borran.')) return;
  update(ref(db, 'analizadores/' + instId), { reclamo: null }).then(() => showToast('Punto quitado del reclamo'));
}

// ── Despacho de reclamos BT a Campos y Servicios ──
// Se eligen los reclamos, la fecha de instalación prevista y los dos equipos (usuario y DS); se arma el despacho
// y se va a la vista previa de Despachos, como el envío de una Fecha de campaña.
export function abrirDespachoReclamos() { state.despachoReclamos = { sel: {} }; render(); }
export function cerrarDespachoReclamos() { state.despachoReclamos = null; render(); }
export function marcarDespachoReclamo(id) {
  const d = state.despachoReclamos; if (!d) return;
  if (d.sel[id]) delete d.sel[id]; else d.sel[id] = { fecha: '', retiro: '', usuario: '', ds: '' };
  render();
}
// Equipo escrito en el buscador: por serie o viñeta, sin importar mayúsculas
const normEq = v => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
export function equipoDeBusqueda(texto) {
  const t = normEq(texto); if (!t) return null;
  return state.equipos.find(q => normEq(q.serie) === t) || state.equipos.find(q => normEq(q.vineta) === t) || null;
}
export function setDespachoReclamo(id, campo, valor) {
  const s = state.despachoReclamos?.sel[id]; if (!s) return;
  if (campo === 'usuario' || campo === 'ds') {
    const eq = equipoDeBusqueda(valor);
    s[campo] = eq ? eq.serie : String(valor || '').trim();
    if (valor && !eq) showToast(`No encontré el equipo ${valor}`);
  } else s[campo] = valor;
  // Al poner la instalación se propone el retiro al 8.º día (se puede cambiar)
  if (campo === 'fecha' && valor && !s.retiro) s.retiro = sumarDias(valor, DIAS_RETIRO_RECLAMO);
  render();
}
export function enviarReclamosADespachos() {
  const d = state.despachoReclamos; if (!d) return;
  const lista = reclamosParaDespacho(listaExpedientes(state.reclamos, state.records, hoyLocal()));
  const elegidos = lista.filter(x => d.sel[x.e.id]);
  if (!elegidos.length) return showToast('Elige al menos un reclamo');
  for (const x of elegidos) {
    const s = d.sel[x.e.id];
    if (!s.fecha || !s.retiro) return showToast(`Escribe cuándo se instala y se retira ${x.m.codigo}`);
    if (s.retiro < s.fecha) return showToast(`En ${x.m.codigo} el retiro es antes de la instalación`);
    if (!s.usuario || !s.ds) return showToast(`Falta un equipo en ${x.m.codigo}`);
  }
  const series = elegidos.flatMap(x => [d.sel[x.e.id].usuario, d.sel[x.e.id].ds]);
  const repetido = series.find((s, i) => series.indexOf(s) !== i);
  if (repetido) return showToast(`El equipo ${repetido} está elegido dos veces`);
  state.cargaData = elegidos.flatMap(x => filasDespachoReclamo(x.e, x.m, d.sel[x.e.id])).map(validarFilaCarga);
  state.cargaAreaOrigen = 'CPT BT';
  state.despachoReclamos = null;
  state.cargaView = 'preview'; state.cargaSubView = 'subir';
  state.tab = 'carga'; state.expedienteId = null;
  render();
}

// ── Medición hecha fuera de la app (pedido del equipo: reclamos que se midieron antes de estar en la app, o con un
// equipo que en la app figura en otro lado). Se registra sin equipo del inventario (no lo mueve), con la serie escrita y
// las fechas del TXT, ligada al expediente; después se abre su análisis con el TXT ya cargado.
// punto: 'usuario' (principal, con el código RE), 'ds' o 'otro' (con nombre)
export function abrirMedicionFuera(id, n, punto = 'usuario') {
  state.medicionFuera = { id, n: Number(n) || 1, punto, nombre: '', serie: '', retirado: true, archivos: [], inicio: '', fin: '', retiro: '' };
  render();
}
export function cerrarMedicionFuera() { state.medicionFuera = null; render(); }
export function setMedicionFuera(campo, valor) {
  const f = state.medicionFuera; if (!f) return;
  f[campo] = campo === 'retirado' ? !!valor : campo === 'n' ? Number(valor) || 1 : valor;
  if (['punto', 'retirado', 'n'].includes(campo)) render();
}
const isoDeTXT = s => { const m = String(s || '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const leerArchivoTexto = f => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => mal(r.error); r.readAsText(f); });
export async function archivosMedicionFuera(files) {
  const f = state.medicionFuera; if (!f) return;
  const archivos = await Promise.all([...files].map(async x => ({ nombre: x.name, texto: await leerArchivoTexto(x) })));
  cargarArchivosMedicionFuera(archivos);
}
// archivos: [{ nombre, texto }] (separado de la lectura para poder probarlo)
export function cargarArchivosMedicionFuera(archivos) {
  const f = state.medicionFuera; if (!f) return;
  const buenos = archivos.filter(a => tipoDeTXT(a.texto));
  if (buenos.length < archivos.length) showToast('Algún archivo no es un TXT de tensión ni de armónicos');
  f.archivos = buenos;
  const t = buenos.find(a => tipoDeTXT(a.texto) === 'tension') || buenos[0];
  const d = t ? leerTension(t.texto) : null;
  if (d) { f.inicio = isoDeTXT(d.inicio); f.fin = isoDeTXT(d.fin); }
  render();
}
export async function guardarMedicionFuera() {
  const f = state.medicionFuera; if (!f) return;
  const e = state.reclamos?.[f.id]; const pc = partesCodigoRE(e?.codigo); if (!e || !pc) return;
  if (!f.archivos.length) return showToast('Sube el TXT de la medición');
  if (!f.inicio) return showToast('Escribe la fecha de instalación');
  if (f.retirado && !f.fin) return showToast('Escribe la fecha de retiro');
  if (!f.retirado && !f.retiro) return showToast('Escribe la fecha programada de retiro');
  const nombre = f.punto === 'ds' ? PUNTO_DS : String(f.nombre || '').trim();
  if (f.punto === 'otro' && !nombre) return showToast('Escribe el nombre del punto');
  const codigo = codigoMedicion(pc.resto, f.n);
  const rec = {
    caso: f.punto === 'ds' ? codigoDS(e) || codigo : f.punto === 'otro' ? nombre.replace(/\s+/g, '').toLowerCase() : codigo,
    serie: String(f.serie || '').trim().toUpperCase() || 'SIN SERIE', modelo: '',
    lugar: f.punto === 'ds' ? `${PUNTO_DS} · ${e.nombre || ''}` : [e.nombre, e.direccion].filter(Boolean).join(' · ') || e.codigo,
    fechaInstalacion: f.inicio, fechaRetiro: f.retirado ? f.fin : f.retiro, retirado: !!f.retirado, ...(f.retirado ? { fechaRetiroReal: f.fin } : {}),
    areaInstalacion: e.area || userArea(), fechaRegistro: hoyLocal(), creadoPor: state.sesionUsuario?.nombre || 'Desconocido',
    fueraDeApp: true, ...(f.punto !== 'usuario' ? { reclamo: { id: f.id, n: f.n, punto: nombre } } : {}),
  };
  const archivos = f.archivos;
  state.medicionFuera = null; state.abriendoMedicion = true; // hasta que se abra su análisis
  try {
    const nuevo = await push(ref(db, 'analizadores'), rec);
    showToast('Medición agregada: revisa su análisis y guárdalo');
    // La instalación llega a state.records por el listener; luego se abre su análisis con el TXT ya cargado
    for (let i = 0; i < 40 && !state.records.some(r => r.id === nuevo.key); i++) await new Promise(ok => setTimeout(ok, 50));
    await abrirAnalisisReclamo(nuevo.key, { parcial: !rec.retirado });
  } finally { state.abriendoMedicion = false; }
  cargarTXTReclamo(archivos);
}
