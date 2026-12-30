// Entrada a la app: se elige el perfil y se pone su PIN de 6 dígitos.
// - Cada perfil es una cuenta de Firebase Authentication: correo interno <perfil>@usuarios.nettracker.app y el PIN como
//   contraseña. Las reglas de la base solo dejan leer y escribir a las cuentas autorizadas (ver database.rules.json).
// - Cuentas autorizadas (pedido del equipo, después de ver una cuenta ajena en Authentication): autorizados/{uid} =
//   { perfil, fecha, admin? }. Con las reglas nuevas solo esas cuentas leen y escriben, y solo el administrador las
//   agrega. Transición: mientras sigan las reglas anteriores (por dominio del correo), cada perfil que entra se anota solo;
//   con las nuevas, una cuenta nueva deja una solicitud (solicitudes/{uid}) y espera a que el administrador la autorice.
// - La primera vez, cada quien crea su PIN (confirmado). En cuentas/{perfil} queda solo que ya tiene cuenta (es lo único
//   público, para saber si pedir el PIN o crearlo). El PIN no se guarda en la base.
// - Firebase bloquea los intentos repetidos; además la app espera un minuto después de 5 PIN equivocados.
// - La sesión la recuerda Firebase en el dispositivo hasta "Cambiar de perfil".
// - Lo guardado en el dispositivo (js/data/boveda.js) se abre de una vez, sin esperar a Firebase, haya señal o no; si la sesión
//   ya se había cerrado por inactividad, lo abre el mismo PIN. La cuenta se revisa mientras tanto: si ya no vale, se sale. Mientras no haya cuenta en Firebase (state.sesionLocal) los
//   cambios esperan; al volver la señal se entra solo con el PIN escrito o, si la app se volvió a abrir, se pide.
import { ADMIN, isAdmin, USUARIOS } from '../config.js';
import { marcarActividad, sesionVencida, vigilarInactividad, HORAS_INACTIVIDAD } from './inactividad.js';
import { abrirConPin, abrirConSesion, abrirGuardada, abrirSinRed, bovedaAbierta, borrarBoveda, cerrarBoveda, falloSinRed, tieneBoveda } from '../data/boveda.js';
import { abrirPuerta, auth, cerrarPuerta, createUserWithEmailAndPassword, db, get, onAuthStateChanged, ref, remove, set, signInWithEmailAndPassword, signOut, update } from '../firebase.js';
import { detenerSync, guardarYa, iniciarSync, servirGuardado } from '../data/sync.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { today } from '../utils.js';
import { faltaEnviar, guardarPendientesYa, olvidarPendientes } from './conexion.js';
import { render } from '../views/render.js';

export const LARGO_PIN = 6; // Firebase pide contraseñas de 6 caracteres como mínimo
export const DOMINIO_CUENTAS = 'usuarios.nettracker.app';
const MAX_INTENTOS = 5; // después se bloquea un rato
const BLOQUEO_MS = 60000;

export const clavePerfil = nombre => String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const correoPerfil = nombre => `${clavePerfil(nombre)}@${DOMINIO_CUENTAS}`;

// Elegir un perfil: se busca si ya tiene cuenta para pedir el PIN o crearlo
export async function entrarComo(nombre) {
  const user = USUARIOS.find(u => u.nombre === nombre);
  if (!user) return;
  // Lo que otro perfil dejó sin enviar no puede salir con esta cuenta: queda guardado con su PIN y se empieza de cero
  if (perfilLocal && perfilLocal !== nombre && faltaEnviar()) { await guardarPendientesYa(); await cerrarBoveda(); location.reload(); return; }
  state.login = { nombre, cargando: true, pin: '', pin2: '', error: '' };
  render();
  // Lo guardado en este teléfono se abre con su PIN: ya tiene cuenta y no hace falta preguntarlo (ni señal)
  if (await tieneBoveda(nombre)) return pedirPaso(nombre, 'pin');
  try {
    const snap = await get(ref(db, 'cuentas/' + clavePerfil(nombre)));
    return pedirPaso(nombre, snap.exists() ? 'pin' : 'crear');
  } catch (err) {
    if (state.login?.nombre !== nombre) return;
    state.login = { ...state.login, cargando: false, pin: '', error: 'No se pudo conectar: ' + err.message };
  }
  render();
}
// Lo que ya se escribió mientras se buscaba el perfil cuenta para el PIN; si toca crearlo, se empieza de cero
function pedirPaso(nombre, paso) {
  const l = state.login; if (l?.nombre !== nombre) return;
  Object.assign(l, { cargando: false, paso, pin: paso === 'pin' ? l.pin : '' }); render(); if (l.pin.length === LARGO_PIN) confirmarPin();
}
export function volverAPerfiles() { state.login = null; render(); }

// Teclado del PIN
export function teclaPin(d) {
  const l = state.login; const buscando = l?.cargando && !l.paso; if (!l || (l.cargando && !buscando)) return;
  if (l.bloqueadoHasta && Date.now() < l.bloqueadoHasta) return;
  const campo = l.paso === 'confirmar' ? 'pin2' : 'pin';
  if (d === 'borrar') l[campo] = l[campo].slice(0, -1);
  else if (l[campo].length < LARGO_PIN) l[campo] += d;
  l.error = '';
  render();
  if (l[campo].length === LARGO_PIN && !buscando) confirmarPin();
}

// En la compu el PIN también se escribe con el teclado (fila de números o teclado numérico): Retroceso borra y Esc
// vuelve a los perfiles
document.addEventListener('keydown', ev => {
  if (!state.login || state.sesionUsuario || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const d = /^[0-9]$/.test(ev.key) ? ev.key : /^Numpad([0-9])$/.exec(ev.code)?.[1]; // el numérico sirve aunque Bloq Num esté apagado
  if (d) { if (!ev.repeat) teclaPin(d); } else if (ev.key === 'Backspace') teclaPin('borrar'); else if (ev.key === 'Escape' && !(state.login.cargando && state.login.paso)) volverAPerfiles(); else return;
  ev.preventDefault();
});

// Mensajes de Firebase en palabras del equipo
function mensajeError(err) {
  const c = err?.code || '';
  if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found' || c === 'auth/invalid-login-credentials') return 'PIN incorrecto';
  if (c === 'auth/too-many-requests') return 'Demasiados intentos. Espera unos minutos.';
  if (c === 'auth/email-already-in-use') return 'Este perfil ya tiene cuenta. Si olvidó el PIN, el administrador debe borrarla en Firebase (Authentication).';
  if (c === 'auth/operation-not-allowed' || c === 'auth/admin-restricted-operation') return 'La creación de cuentas está desactivada en Firebase. Pide al administrador que la active un momento.';
  if (c === 'auth/network-request-failed') return 'Sin conexión. Revisa el internet e intenta de nuevo.';
  return 'No se pudo entrar: ' + (err?.message || c);
}

// Entrar en Firebase; si no responde en 6 s y este teléfono tiene lo suyo guardado, se sigue sin señal
const ESPERA_ENTRAR = 6000; let pinPuesto = ''; let entrandoConPin = false;
const sinRed = e => e?.tarde || e?.code === 'auth/network-request-failed';
async function entrarFirebase(l, guardado) {
  if (guardado && navigator.onLine === false) throw { tarde: true };
  const p = signInWithEmailAndPassword(auth, correoPerfil(l.nombre), l.pin); if (!guardado) return p;
  p.catch(() => {}); return Promise.race([p, new Promise((_, mal) => { setTimeout(() => mal({ tarde: true }), ESPERA_ENTRAR); })]);
}
async function entrarSinSenal(l) {
  const r = await abrirSinRed(l.nombre, l.pin);
  if (!r) { if (await falloSinRed(l.nombre)) throw { mensaje: 'Demasiados PIN equivocados: se borró lo guardado en este dispositivo. Entra cuando haya señal.' }; throw { code: 'auth/invalid-credential' }; }
  pinPuesto = l.pin; await entrarLocal(l.nombre, r.uid);
}

// Con el PIN correcto se ve de una vez lo guardado y la cuenta entra por detrás. Si no lo abre (PIN equivocado o cambiado en otro
// aparato) decide Firebase, como siempre
async function entrarConGuardado(l) {
  const r = await abrirSinRed(l.nombre, l.pin); if (!r) return false;
  pinPuesto = l.pin; await entrarLocal(l.nombre, r.uid); saliendo.then(reconectar); return true;
}

async function confirmarPin() {
  const l = state.login;
  if (l.paso === 'crear') { l.paso = 'confirmar'; l.pin2 = ''; render(); return; }
  l.cargando = true; render(); entrandoConPin = true;
  try {
    if (l.paso === 'confirmar') {
      if (l.pin2 !== l.pin) { Object.assign(l, { cargando: false, paso: 'crear', pin: '', pin2: '', error: 'Los PIN no coinciden. Vuelve a crearlo.' }); render(); return; }
      const cred = await createUserWithEmailAndPassword(auth, correoPerfil(l.nombre), l.pin);
      // Primero la marca de que el perfil ya tiene cuenta: preparar lo guardado tarda, y si se cierra antes, volvería a pedir crear el PIN
      l.uid = cred?.user?.uid || null; const marca = set(ref(db, 'cuentas/' + clavePerfil(l.nombre)), { creado: today() }); marca.catch(() => {});
      await abrirConPin(l.nombre, l.uid, l.pin).catch(e => console.warn(e)); await marca;
      remove(ref(db, 'pines/' + clavePerfil(l.nombre))).catch(() => {}); // PIN viejo de 4 dígitos (ya no se usa)
      showToast('PIN creado');
    } else {
      const guardado = await tieneBoveda(l.nombre); let cred;
      if (guardado && await entrarConGuardado(l)) return;
      await saliendo; // la sesión vencida termina de cerrarse antes de abrir la nueva
      try { cred = await entrarFirebase(l, guardado); } catch (e) { if (guardado && sinRed(e)) return await entrarSinSenal(l); throw e; }
      l.uid = cred?.user?.uid || null; await abrirConPin(l.nombre, l.uid, l.pin).catch(e => console.warn(e));
    }
    entrar(l.nombre, l.uid);
  } catch (err) {
    const msg = err?.mensaje || mensajeError(err);
    if (l.paso === 'confirmar') { Object.assign(l, { cargando: false, paso: 'crear', pin: '', pin2: '', error: msg }); render(); return; }
    l.cargando = false; l.pin = '';
    if (msg === 'PIN incorrecto') {
      l.intentos = (l.intentos || 0) + 1;
      if (l.intentos >= MAX_INTENTOS) { l.bloqueadoHasta = Date.now() + BLOQUEO_MS; l.intentos = 0; l.error = 'Demasiados intentos. Espera un minuto.'; setTimeout(render, BLOQUEO_MS + 100); }
      else l.error = msg;
    } else l.error = msg;
    render();
  } finally { entrandoConPin = false; }
}

// ── Sin señal ── entra con lo guardado en el teléfono. Los cambios esperan a que Firebase reconozca la cuenta
let perfilLocal = ''; // quién entró sin señal: suyos son los cambios que esperan
async function entrarLocal(nombre, uid) {
  const user = USUARIOS.find(u => u.nombre === nombre); if (!user) return false;
  cerrarPuerta(); perfilLocal = nombre; state.sesionLocal = true; state.authListo = true; state.login = null; state.uidSesion = uid;
  if (state.sesionUsuario?.nombre !== nombre) { state.sesionUsuario = { nombre }; state.instTab = user.area === 'CPT BT' ? 'cpt_bt' : 'cpt_mt'; state.alertaDismissed = false; }
  marcarActividad(); iniciarSync({ soloGuardado: true }); render();
  return servirGuardado();
}
// Al abrir la app no se espera a Firebase: se ve lo guardado mientras contesta
const ESPERA_ABRIR = 2500; let sinCuenta = false; // sinCuenta: Firebase ya dijo que aquí no hay sesión
async function abrirSinEsperar(yaSinCuenta = false) {
  if (state.datosListos || state.login || (state.sesionUsuario && !state.revisandoCuenta)) return;
  if (sesionVencida()) return cerrarBoveda();
  const a = await abrirGuardada(); if (!a || state.datosListos || state.login) return;
  if (state.sesionUsuario && !state.revisandoCuenta) return; // la cuenta entró mientras tanto: ya lo muestra iniciarSync
  if ((yaSinCuenta || sinCuenta) && !a.local) return cerrarBoveda(); // Firebase dice que la sesión ya no vale: lo guardado queda con su PIN
  await entrarLocal(a.perfil, a.uid);
}
// Volvió la señal con la sesión abierta solo en el teléfono: con el PIN que se escribió entra solo; si no, se pide
let entrandoAtras = false; const REINTENTAR = 5000;
export async function reconectar() {
  if (entrandoAtras || !state.sesionLocal || auth.currentUser || !pinPuesto || !state.sesionUsuario) return;
  const { nombre } = state.sesionUsuario; const pin = pinPuesto; entrandoAtras = true;
  try { await signInWithEmailAndPassword(auth, correoPerfil(nombre), pin); } catch (e) {
    if (sinRed(e)) { if (navigator.onLine !== false) setTimeout(reconectar, REINTENTAR); } else if (state.sesionUsuario?.nombre === nombre) {
      pinPuesto = '';
      // El PIN ya no es ese (se cambió) y no hay nada por enviar: fuera, y que entre con el nuevo. Si hay algo escrito, se pide en la franja
      if (mensajeError(e) === 'PIN incorrecto' && !faltaEnviar()) { pedirPin(); state.login.error = 'PIN incorrecto'; await cerrarBoveda().catch(() => {}); }
      render();
    }
  } finally { entrandoAtras = false; }
}
// Solo si Firebase no tiene la sesión (se cerró por inactividad); si la tiene, entra sola
export const faltaPin = () => !!state.sesionLocal && !!bovedaAbierta()?.local && !pinPuesto && !auth.currentUser;
export function pedirPin() {
  const nombre = state.sesionUsuario?.nombre; if (!nombre) return;
  detenerSync(); state.sesionUsuario = null; state.sesionLocal = false; state.datosListos = false; state.login = { nombre, paso: 'pin', pin: '', pin2: '', error: '' }; render();
}

// ¿La cuenta está autorizada? Si no está en autorizados, se intenta anotar (lo permiten las reglas anteriores, durante la
// transición); si las reglas ya no lo permiten, deja la solicitud para el administrador. true: puede leer los datos.
const hoyISO = today;
export async function revisarAutorizacion(uid, nombre) {
  if (!uid) return true;
  try {
    const ya = await get(ref(db, `autorizados/${uid}`));
    if (ya.exists()) {
      // El administrador autorizado sin su marca no puede leer las solicitudes ni autorizar (pasó una vez): se la pone él
      // mismo (las reglas lo dejan solo a la cuenta de su perfil)
      if (nombre === ADMIN && ya.val()?.admin !== true) await update(ref(db, `autorizados/${uid}`), { admin: true }).catch(() => {});
      return true;
    }
  } catch (e) {
    // Sin señal no se sabe todavía: se deja seguir (los datos los cuidan las reglas de la base) y no se anota nada
    if (!/permission/i.test(`${e?.code || ''} ${e?.message || ''}`)) return true;
  }
  try {
    await set(ref(db, `autorizados/${uid}`), { perfil: nombre, fecha: hoyISO(), ...(nombre === ADMIN ? { admin: true } : {}) });
    return true;
  } catch (e) {
    await set(ref(db, `solicitudes/${uid}`), { perfil: nombre, fecha: hoyISO() }).catch(() => {});
    return false;
  }
}

// Deja la sesión lista para un perfil (la llama el login y el aviso de Firebase al abrir la app)
async function entrar(nombre, uid = null) {
  const user = USUARIOS.find(u => u.nombre === nombre);
  if (!user) return;
  const nuevo = state.sesionUsuario?.nombre !== nombre;
  state.login = null;
  state.sesionUsuario = { nombre: user.nombre };
  marcarActividad();
  if (nuevo) {
    state.instTab = user.area === 'CPT BT' ? 'cpt_bt' : 'cpt_mt';
    state.alertaDismissed = false;
  }
  if (uid) state.uidSesion = uid;
  if (uid && !entrandoConPin) abrirConSesion(user.nombre, uid).catch(e => console.warn(e));
  state.revisandoCuenta = true;
  if (entrandoConPin) setTimeout(() => abrirSinEsperar().catch(e => console.warn(e)), ESPERA_ABRIR); // la cuenta entró, pero la base no contesta: se abre lo guardado
  const autorizada = await revisarAutorizacion(uid, user.nombre); state.revisandoCuenta = false;
  if (state.sesionUsuario?.nombre !== user.nombre) return;
  state.sinAutorizacion = !autorizada; state.sesionLocal = false;
  if (state.sinAutorizacion) { detenerSync(); borrarBoveda(user.nombre).catch(() => {}); } // ya no puede ver los datos: tampoco los guardados
  else { perfilLocal = ''; abrirPuerta(); }
  if (!state.sinAutorizacion && isAdmin()) get(ref(db, 'config/respaldo')).then(s => { state.ultimoRespaldo = s.exists() ? s.val() : null; render(); }).catch(() => {}); // recordatorio en Inicio
  if (!state.sinAutorizacion) iniciarSync(); // los datos se leen solo con sesión autorizada (las reglas no dejan antes)
  render();
}
// "Volver a intentar" en la pantalla de espera (cuando el administrador ya la autorizó)
export function reintentarAutorizacion() { const u = auth.currentUser; if (state.sesionUsuario) entrar(state.sesionUsuario.nombre, u?.uid || state.uidSesion); }

// Al abrir la app: Firebase dice si hay sesión guardada en el dispositivo
let saliendo = Promise.resolve(); let cerrandoVieja = false;
export function iniciarAuth() {
  try { localStorage.removeItem('cpt_session'); } catch (e) { /* sesión del sistema anterior */ }
  vigilarInactividad(cerrarPorInactividad);
  // Vencida por no usarse (lo de cada mañana): los perfiles salen de una vez, sin esperar a que Firebase diga de quién era
  if (sesionVencida()) {
    state.authListo = true; cerrandoVieja = true; cerrarBoveda().catch(() => {}); avisarInactividad();
    const salida = signOut(auth).catch(() => {}).then(() => { cerrandoVieja = false; }); saliendo = Promise.race([salida, new Promise(ok => { setTimeout(ok, ESPERA_ENTRAR); })]);
    render();
  } else abrirSinEsperar().catch(e => console.warn(e));
  setTimeout(() => { if (!state.authListo) { state.authListo = true; render(); } }, 2 * ESPERA_ABRIR); // sin respuesta de Firebase: que al menos deje poner el PIN
  onAuthStateChanged(auth, user => {
    if (cerrandoVieja && user) return; // la sesión vencida que se está cerrando
    state.authListo = true; sinCuenta = !user;
    const perfil = user && USUARIOS.find(u => correoPerfil(u.nombre) === user.email);
    if (perfil && !state.sesionUsuario && sesionVencida()) return cerrarPorInactividad();
    if (perfil) { state.uidSesion = user.uid; return entrar(perfil.nombre, user.uid); }
    if (user) signOut(auth); // cuenta que no es de un perfil de la app
    if (state.sesionUsuario && !(state.sesionLocal && bovedaAbierta()?.local)) { limpiarSesion(); cerrarBoveda().catch(() => {}); }
    render();
    if (!user) reconectar(); // terminó de salir la sesión vencida y ya se había puesto el PIN
    if (!user && !state.sesionUsuario) abrirSinEsperar(true).catch(e => console.warn(e)); // se había entrado sin señal y la app se volvió a abrir
  });
}

// conPendientes: hay cambios esperando a la cuenta; no se sueltan (después se recarga la página)
function limpiarSesion(conPendientes = false) {
  if (!conPendientes) { perfilLocal = ''; abrirPuerta(); }
  detenerSync();
  state.sesionUsuario = null; state.sesionLocal = false; pinPuesto = ''; state.login = null; state.menuPerfil = false; state.sinAutorizacion = false; state.cuentasAut = null; state.respaldo = null; state.areaFiltro = null;
  state.tab = 'dashboard'; state.view = 'lista'; state.showMas = false; state.campanaClave = null;
}

// Sin uso por varias horas: se cierra la sesión y se avisa
async function cerrarPorInactividad() {
  const falta = bovedaAbierta() && faltaEnviar();
  if (falta) { await guardarYa(); await guardarPendientesYa(); }
  limpiarSesion(!!falta); signOut(auth).catch(() => {}); render(); await cerrarBoveda().catch(() => {});
  if (falta) return location.reload(); // lo que falta enviar ya está guardado: que no salga sin cuenta
  avisarInactividad();
}
const avisarInactividad = () => showToast(`La sesión se cerró por no usarse en ${HORAS_INACTIVIDAD} horas. Vuelve a entrar con tu PIN.`);

// Volver a la pantalla de perfiles
export function cerrarSesion() {
  const b = bovedaAbierta(); const n = b ? faltaEnviar() : 0;
  if (n && !confirm(`${n === 1 ? 'Falta enviar 1 cambio' : `Faltan enviar ${n} cambios`}. Si cambias de perfil ${n === 1 ? 'se pierde' : 'se pierden'}. ¿Cambiar de todos modos?`)) return;
  if (b) { olvidarPendientes(); borrarBoveda(b.perfil).catch(() => {}).then(() => { if (n) location.reload(); }); }
  limpiarSesion(n > 0);
  signOut(auth).catch(() => {});
  render();
}

// Menú del perfil (en el encabezado): cambiar de perfil y, para el administrador, borrar PIN
export function toggleMenuPerfil() { state.menuPerfil = !state.menuPerfil; render(); }
export async function borrarPin(nombre) {
  if (!isAdmin()) return;
  state.menuPerfil = false; render();
  if (!confirm(`¿Borrar el PIN de ${nombre}? Después borra también su cuenta en la consola de Firebase (Authentication → Users → ${correoPerfil(nombre)}) para que pueda crear uno nuevo.`)) return;
  await remove(ref(db, 'cuentas/' + clavePerfil(nombre)));
  showToast(`PIN de ${nombre} borrado. Falta borrar su cuenta en Firebase.`);
}

// ── Cuentas autorizadas (solo el administrador) ──
export async function abrirCuentasAutorizadas() {
  if (!isAdmin()) return;
  state.menuPerfil = false;
  state.cuentasAut = { cargando: true };
  render();
  try {
    let errorSol = '';
    const [a, s] = await Promise.all([get(ref(db, 'autorizados')), get(ref(db, 'solicitudes')).catch(e => { errorSol = e.message || 'sin permiso'; return null; })]);
    state.cuentasAut = { autorizados: a.exists() ? a.val() : {}, solicitudes: s?.exists() ? s.val() : {}, errorSol };
  } catch (e) {
    state.cuentasAut = { error: e.message };
  }
  render();
}
export function cerrarCuentasAutorizadas() { state.cuentasAut = null; render(); }
// Autorizar una solicitud: la cuenta queda en autorizados y se quitan las entradas viejas del mismo perfil (PIN borrado)
export async function autorizarCuenta(uid) {
  const c = state.cuentasAut; const sol = c?.solicitudes?.[uid]; if (!sol) return;
  const cambios = { [`autorizados/${uid}`]: { perfil: sol.perfil, fecha: hoyISO(), por: state.sesionUsuario?.nombre || '' }, [`solicitudes/${uid}`]: null };
  Object.entries(c.autorizados || {}).forEach(([k, v]) => { if (k !== uid && v?.perfil === sol.perfil && !v.admin) cambios[`autorizados/${k}`] = null; });
  await Promise.all(Object.entries(cambios).map(([ruta, v]) => (v === null ? remove(ref(db, ruta)) : set(ref(db, ruta), v))));
  showToast(`${sol.perfil} autorizado`);
  abrirCuentasAutorizadas();
}
export async function rechazarSolicitud(uid) {
  await remove(ref(db, `solicitudes/${uid}`));
  abrirCuentasAutorizadas();
}
export async function quitarAutorizacion(uid) {
  const v = state.cuentasAut?.autorizados?.[uid]; if (!v || v.admin) return;
  if (!confirm(`¿Quitar la autorización de ${v.perfil}? Ya no podrá ver ni cambiar los datos hasta que la autorices de nuevo.`)) return;
  await remove(ref(db, `autorizados/${uid}`));
  abrirCuentasAutorizadas();
}
// Copia las reglas nuevas (database.rules.json) para pegarlas en la consola de Firebase
export async function copiarReglas() {
  try {
    const texto = await (await fetch('database.rules.json', { cache: 'no-store' })).text();
    await navigator.clipboard.writeText(texto);
    showToast('Reglas copiadas: pégalas en Firebase → Realtime Database → Reglas y publica');
  } catch (e) { showToast('No se pudieron copiar: ' + e.message); }
}
