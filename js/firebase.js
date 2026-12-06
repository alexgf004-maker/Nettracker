// Conexión a Firebase Realtime Database y referencias a los nodos
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, onValue, push as fbPush, update as fbUpdate, remove, get, set as fbSet } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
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
const set = (r, v) => fbSet(r, limpiarParaBase(v));
const update = (r, v) => fbUpdate(r, limpiarParaBase(v));
const push = (r, v) => (v === undefined ? fbPush(r) : fbPush(r, limpiarParaBase(v)));
export { ref, onValue, push, update, remove, get, set, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut };
