// Conexión a Firebase Realtime Database y referencias a los nodos
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, goOffline, goOnline, ref, onValue, push as fbPush, update as fbUpdate, remove as fbRemove, get as fbGet, set as fbSet, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { AGREGADO } from './domain/listas.js';
import { aplicarCambio, cambioPara } from './domain/cambio-local.js';
import { bovedaAbierta, guardar, leer } from './data/boveda.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDmwLWle24Nldh-Y6YBmYLaaDA6ZTpuKuc",
  authDomain: "pqfind.firebaseapp.com",
  databaseURL: "https://pqfind-default-rtdb.firebaseio.com",
  projectId: "pqfind",
  storageBucket: "pqfind.firebasestorage.app",
  messagingSenderId: "666556457981",
  appId: "1:666556457981:web:2d3dfbecfd3e515387ef94"
};

export const fbApp = initializeApp(firebaseConfig);
export const db = getDatabase(fbApp);
// Inicio de sesión: cada perfil es una cuenta de Firebase (correo interno + PIN). Las reglas de la base solo dejan entrar a esas cuentas.
export const auth = getAuth(fbApp);
// Firebase se conecta por websocket y, si la red lo deja colgado (redes de oficina, wifi con filtro), espera 30 s antes de
// probar la otra vía (consultas largas). Soltar la conexión y volver a pedirla la prueba de una vez: el SDK deja anotado que
// el websocket no respondió y, si más tarde sirve, vuelve a él solo
export const reconectarBase = () => { goOffline(db); goOnline(db); };
export const installsRef = ref(db, 'analizadores');
export const equiposRef = ref(db, 'equipos');
export const historialCargasRef = ref(db, 'historialCargas');
export const historialAccesoriosRef = ref(db, 'historialAccesorios');
export const validacionesRef = ref(db, 'validaciones');
export const mantenimientoRef = ref(db, 'config/mantenimiento');
export const campanasRef = ref(db, 'campanas');
export const reclamosRef = ref(db, 'reclamos'); // expedientes de reclamo
export const seguimientoDesdeRef = ref(db, 'config/seguimientoDesde'); // fecha desde la que el Inicio cuenta pendientes
// Base de coordenadas por NC: coordenadas/{NC} = [latitud, longitud] (se importa como JSON desde la consola de Firebase)
export const coordenadasRef = ref(db, 'coordenadas');
export const levantamientosRef = ref(db, 'levantamientos'); // levantamientos de red en campo con GPS
export const configCartasRef = ref(db, 'config/cartas'); // firmante, contacto y logo de las cartas al cliente // estado de cada campaña (entrega en el sistema CPT DELSUR)
// Firebase rechaza toda la escritura si un valor viene undefined o no es un número válido (NaN, Infinity): en pantalla
// se ve el cambio pero no se guarda nada y al recargar vuelve lo de antes (pasó al corregir la instalación en BT con
// mediciones viejas). Antes de escribir se quitan los undefined y los números inválidos quedan en null.
export function limpiarParaBase(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) return v.map(x => (x === undefined ? null : limpiarParaBase(x)));
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = limpiarParaBase(x);
    return out;
  }
  return v;
}
// Cambios que la base todavía no confirma (sin señal se quedan esperando): js/actions/conexion.js los cuenta, avisa y los
// guarda en el dispositivo por si se cierra la app antes de que se envíen
export const porEnviar = new Map();
let numero = 0; let alCambiar = () => {};
export const alCambiarEnvios = fn => { alCambiar = fn; };
let escrito = () => {}; // registro de cambios (js/actions/papelera.js)
export const alEscribir = fn => { escrito = fn; };
let local = () => {}; // lo que se ve de los datos guardados en el teléfono (js/data/sync.js)
export const alCambiarLocal = fn => { local = fn; };
// Sin señal se puede entrar con lo guardado en el teléfono antes de que Firebase reconozca la cuenta. Mientras tanto los
// cambios esperan aquí: enviados sin cuenta, la base los rechaza y se perderían
let puerta = null; let abrir = null;
export const cerrarPuerta = () => { puerta ??= new Promise(ok => { abrir = ok; }); };
export const abrirPuerta = () => { abrir?.(); puerta = null; abrir = null; };
const DE_ENTRADA = /^(autorizados|solicitudes|cuentas|pines)(\/|$)/; // son parte de entrar: no pueden esperar a haber entrado
const conCuenta = (fn, ruta = '') => (puerta && !DE_ENTRADA.test(ruta) ? puerta.then(fn) : fn());
export const rutaDe = r => (typeof r.path === 'string' ? r.path : decodeURIComponent(new URL(String(r)).pathname.slice(1)));
function seguir(op, r, valor, enviar, key = '') {
  const n = ++numero;
  const cambio = { op, ruta: rutaDe(r) + (key ? '/' + key : ''), valor };
  porEnviar.set(n, { ...cambio, t: Date.now() }); escrito(cambio);
  local(cambio); alCambiar();
  const fin = () => { porEnviar.delete(n); alCambiar(); };
  // Se devuelve la promesa encadenada: si falla y quien la llamó no lo maneja, el aviso general lo dice en pantalla
  const real = conCuenta(enviar, cambio.ruta).then(x => { fin(); return x; }, e => { fin(); throw e; });
  if (!bovedaAbierta() || DE_ENTRADA.test(cambio.ruta)) return real;
  // En el teléfono el cambio ya quedó guardado: sin señal (o si tarda) quien espera para seguir no se queda trabado
  return new Promise((ok, mal) => {
    let ya = false; const reloj = setTimeout(() => { ya = true; ok(key ? { key } : undefined); }, puerta || !hayRed(true) ? 0 : ESPERA_LECTURA);
    real.then(x => { clearTimeout(reloj); ok(x); }, e => { clearTimeout(reloj); if (ya) throw e; mal(e); });
  });
}
const set = (r, v) => { const d = limpiarParaBase(v); return seguir('set', r, d, () => fbSet(r, d)); };
// Suma al final de una lista lo que se agregó, sin pisar lo que otra persona haya agregado mientras tanto
const comoLista = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter(x => x !== null && x !== undefined);
export const agregar = (r, nuevos) => { const d = limpiarParaBase(nuevos); return seguir('agregar', r, d, () => runTransaction(r, v => [...comoLista(v), ...d])); };
const update = (r, v) => {
  const listas = Object.entries(v).filter(([, x]) => Array.isArray(x) && x[AGREGADO]);
  const d = limpiarParaBase(Object.fromEntries(Object.entries(v).filter(([, x]) => !(Array.isArray(x) && x[AGREGADO]))));
  const envios = Object.keys(d).length || !listas.length ? [seguir('update', r, d, () => fbUpdate(r, d))] : [];
  listas.forEach(([k, x]) => envios.push(agregar(ref(db, `${rutaDe(r)}/${k}`), x[AGREGADO])));
  return envios.length === 1 ? envios[0] : Promise.all(envios);
};
const remove = r => seguir('remove', r, null, () => fbRemove(r));
const push = (r, v) => {
  if (v === undefined) return fbPush(r); // solo pide una clave nueva
  const d = limpiarParaBase(v); const nuevo = fbPush(r, ...(puerta ? [] : [d])); const { key } = nuevo;
  return Object.assign(seguir('push', r, d, puerta ? () => fbSet(nuevo, d) : () => nuevo, key), { key });
};
// Cambia un valor a partir del que hay en la base, en un solo paso: si dos personas lo hacen a la vez, la segunda parte de
// lo que dejó la primera. Pide conexión. Devuelve el valor con el que quedó
const transformar = async (r, fn) => { let v; await runTransaction(r, x => { v = fn(x); return v; }); escrito({ op: 'set', ruta: rutaDe(r), valor: v }); return v; };
const pushSuelto = (r, v) => conCuenta(() => fbPush(r, limpiarParaBase(v))); // sin contarlo ni registrarlo (el propio registro de cambios)
// Lo que se pide solo al abrirlo (gráficas, TXT, dibujos y fotos): se guarda en el teléfono al leerlo y, sin señal o si
// tarda, sale de ahí con lo que se haya cambiado después
export const GUARDABLES = /^(series|archivosReclamo|archivosRemedicion|archivosEstudio|dibujosDatos|fotosMemo)\//;
export const copiaDe = v => ({ exists: () => v !== null && v !== undefined, val: () => (v === null || v === undefined ? null : structuredClone(v)), forEach: cb => { if (v && typeof v === 'object') for (const k of Object.keys(v).sort()) if (cb({ key: k, ...copiaDe(v[k]) }) === true) return true; return false; } });
let hayRed = () => true; export const alPreguntarRed = fn => { hayRed = fn; };
async function deGuardado(ruta) {
  const ks = ruta.split('/'); let mejor = null;
  for (let n = ks.length; n >= 2; n--) { // también si se guardó lo de arriba (todos los archivos de una medición)
    const raiz = ks.slice(0, n).join('/'); const g = await leer(raiz); if (!g || mejor?.t >= g.t) continue;
    const v = [...porEnviar.values()].map(c => cambioPara(raiz, c)).filter(Boolean).reduce(aplicarCambio, g.valor);
    mejor = { valor: ks.slice(n).reduce((o, k) => o?.[k], v), t: g.t };
  }
  return mejor;
}
const ESPERA_LECTURA = 6000;
async function get(r) {
  const ruta = rutaDe(r); if (!bovedaAbierta() || !GUARDABLES.test(ruta)) return fbGet(r);
  const g = await deGuardado(ruta);
  if (puerta || !hayRed()) { if (g) return copiaDe(g.valor); throw new Error('no hay señal y esto no quedó guardado en este dispositivo'); }
  const nuevo = fbGet(r).then(s => { guardar(ruta, s.val()).catch(() => {}); return s; });
  if (!g) return nuevo;
  return Promise.race([nuevo.catch(() => copiaDe(g.valor)), new Promise(ok => { setTimeout(() => ok(copiaDe(g.valor)), ESPERA_LECTURA); })]);
}
// Trae de la base y guarda en el teléfono (js/actions/telefono.js): aquí un fallo sí se dice
export const leerYGuardar = async r => { const s = await fbGet(r); await guardar(rutaDe(r), s.val()); };
// Muda datos de una ruta a otra. No queda en la cola de pendientes: pide señal y se espera la respuesta de la base. Primero
// copia los archivos (pesan) y al final, en una sola escritura, cambia lo demás y borra los viejos: si se corta antes, todo
// sigue como estaba. registro: { ruta, valor }, lo que queda en el historial de cambios
export const leerDeLaBase = ruta => fbGet(ref(db, ruta)).then(s => (s.exists() ? s.val() : null));
export async function mudar({ copiar = [], cambios }, registro) {
  const d = limpiarParaBase(cambios);
  for (const [de, a] of copiar) {
    const v = await leerDeLaBase(de); if (v === null) continue;
    for (const [k, x] of Object.entries(v)) await fbSet(ref(db, `${a}/${k}`), x);
    d[de] = null;
  }
  await fbUpdate(ref(db), d); escrito({ op: 'update', ...registro });
}
export { pushSuelto, transformar, ref, onValue, push, update, remove, get, set, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut };
