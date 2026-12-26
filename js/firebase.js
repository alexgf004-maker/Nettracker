// Conexión a Firebase Realtime Database y referencias a los nodos
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, push as fbPush, update as fbUpdate, remove as fbRemove, get, set as fbSet, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { AGREGADO } from './domain/listas.js';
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
export const rutaDe = r => (typeof r.path === 'string' ? r.path : decodeURIComponent(new URL(String(r)).pathname.slice(1)));
function seguir(op, r, valor, envio) {
  const n = ++numero;
  const cambio = { op, ruta: rutaDe(r) + (op === 'push' ? '/' + envio.key : ''), valor };
  porEnviar.set(n, { ...cambio, t: Date.now() }); escrito(cambio);
  alCambiar();
  const fin = () => { porEnviar.delete(n); alCambiar(); };
  // Se devuelve la promesa encadenada: si falla y quien la llamó no lo maneja, el aviso general lo dice en pantalla
  return envio.then(x => { fin(); return x; }, e => { fin(); throw e; });
}
const set = (r, v) => { const d = limpiarParaBase(v); return seguir('set', r, d, fbSet(r, d)); };
// Suma al final de una lista lo que se agregó, sin pisar lo que otra persona haya agregado mientras tanto
const comoLista = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : []).filter(x => x !== null && x !== undefined);
export const agregar = (r, nuevos) => { const d = limpiarParaBase(nuevos); return seguir('agregar', r, d, runTransaction(r, v => [...comoLista(v), ...d])); };
const update = (r, v) => {
  const listas = Object.entries(v).filter(([, x]) => Array.isArray(x) && x[AGREGADO]);
  const d = limpiarParaBase(Object.fromEntries(Object.entries(v).filter(([, x]) => !(Array.isArray(x) && x[AGREGADO]))));
  const envios = Object.keys(d).length || !listas.length ? [seguir('update', r, d, fbUpdate(r, d))] : [];
  listas.forEach(([k, x]) => envios.push(agregar(ref(db, `${rutaDe(r)}/${k}`), x[AGREGADO])));
  return envios.length === 1 ? envios[0] : Promise.all(envios);
};
const remove = r => seguir('remove', r, null, fbRemove(r));
const push = (r, v) => {
  if (v === undefined) return fbPush(r); // solo pide una clave nueva
  const d = limpiarParaBase(v); const nuevo = fbPush(r, d); const { key } = nuevo;
  return Object.assign(seguir('push', r, d, nuevo), { key });
};
// Cambia un valor a partir del que hay en la base, en un solo paso: si dos personas lo hacen a la vez, la segunda parte de
// lo que dejó la primera. Pide conexión. Devuelve el valor con el que quedó
const transformar = async (r, fn) => { let v; await runTransaction(r, x => { v = fn(x); return v; }); escrito({ op: 'set', ruta: rutaDe(r), valor: v }); return v; };
const pushSuelto = (r, v) => fbPush(r, limpiarParaBase(v)); // sin contarlo ni registrarlo (el propio registro de cambios)
export { pushSuelto, transformar, ref, onValue, push, update, remove, get, set, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut };
