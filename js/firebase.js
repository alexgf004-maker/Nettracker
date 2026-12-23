// Conexión a Firebase Realtime Database y referencias a los nodos
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, push as fbPush, update as fbUpdate, remove as fbRemove, get, set as fbSet } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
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
export const rutaDe = r => (typeof r.path === 'string' ? r.path : decodeURIComponent(new URL(String(r)).pathname.slice(1)));
function seguir(op, r, valor, envio) {
  const n = ++numero;
  porEnviar.set(n, { op, ruta: rutaDe(r) + (op === 'push' ? '/' + envio.key : ''), valor, t: Date.now() });
  alCambiar();
  const fin = () => { porEnviar.delete(n); alCambiar(); };
  // Se devuelve la promesa encadenada: si falla y quien la llamó no lo maneja, el aviso general lo dice en pantalla
  return envio.then(x => { fin(); return x; }, e => { fin(); throw e; });
}
const set = (r, v) => { const d = limpiarParaBase(v); return seguir('set', r, d, fbSet(r, d)); };
const update = (r, v) => { const d = limpiarParaBase(v); return seguir('update', r, d, fbUpdate(r, d)); };
const remove = r => seguir('remove', r, null, fbRemove(r));
const push = (r, v) => {
  if (v === undefined) return fbPush(r); // solo pide una clave nueva
  const d = limpiarParaBase(v); const nuevo = fbPush(r, d); const { key } = nuevo;
  return Object.assign(seguir('push', r, d, nuevo), { key });
};
export { ref, onValue, push, update, remove, get, set, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut };
