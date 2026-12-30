// Lo que queda guardado en el dispositivo para abrir rápido y trabajar sin señal, cifrado y por perfil (IndexedDB).
// - Cada perfil tiene una llave al azar (AES-GCM). Con la sesión abierta queda en el teléfono sin que se pueda sacar
//   (CryptoKey no exportable); al cerrarse la sesión por inactividad se quita y solo queda su copia envuelta con el PIN
//   (PBKDF2). Por eso el PIN abre lo guardado aunque no haya señal, y sin él no se puede leer.
// - En teléfonos, tabletas y compus (las compus, decisión del equipo: con la red de la oficina costaba entrar). Las mediciones
//   de los casos abiertos se bajan por adelantado solo en el teléfono (js/actions/telefono.js).
// - "Cambiar de perfil" borra lo del perfil. Diez PIN equivocados seguidos sin señal también (revisarIntentos).
const BASE = 'cpt-boveda'; const VUELTAS = 600000; const MAX_FALLOS = 10; const FALLOS = 'cpt_pin_fallos';
export const PENDIENTES = '_pend/'; // cambios sin enviar (js/actions/conexion.js)
export const hayBoveda = () => typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;
export const esTelefono = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches; // o tableta

let abierta = null; // { perfil, uid, llave, local }
export const bovedaAbierta = () => abierta;
// Una operación de llaves a la vez (entrar con PIN y el aviso de Firebase llegan casi juntos), también entre pestañas: dos que
// abren a la vez por primera vez harían dos llaves, y lo guardado con una no se leería con la otra
let cola = Promise.resolve();
const sola = fn => (globalThis.navigator?.locks ? navigator.locks.request('cpt-boveda', fn) : fn());
const enFila = fn => { const p = cola.then(() => sola(fn), () => sola(fn)); cola = p.catch(() => {}); return p; };
export const bovedaLista = () => cola;

let bd = null;
function base() {
  return bd ??= new Promise((ok, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('llaves'); r.result.createObjectStore('datos'); };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); bd = null; }; ok(r.result); }; r.onerror = () => { bd = null; mal(r.error); };
  });
}
async function con(almacen, modo, fn) {
  const t = (await base()).transaction(almacen, modo); const r = fn(t.objectStore(almacen));
  return new Promise((ok, mal) => { t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => mal(t.error); });
}
const registro = perfil => con('llaves', 'readonly', s => s.get(perfil));
const anotar = (perfil, r) => con('llaves', 'readwrite', s => s.put(r, perfil));
const rango = (perfil, pre = '') => IDBKeyRange.bound(`${perfil}|${pre}`, `${perfil}|${pre}\uffff`);

const azar = n => crypto.getRandomValues(new Uint8Array(n)); const AES = { name: 'AES-GCM', length: 256 };
async function llaveDelPin(pin, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: VUELTAS }, k, AES, false, ['encrypt', 'decrypt']);
}
const fija = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
async function desenvolver(r, pin) {
  if (!r?.envuelta) return null;
  try { return await fija(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv }, await llaveDelPin(pin, r.sal), r.envuelta)); } catch (e) { return null; }
}
const borrarDatos = perfil => con('datos', 'readwrite', s => s.delete(rango(perfil)));

// Entró con su PIN y con señal: su llave de antes si el PIN la abre; si no (primera vez o PIN nuevo), una nueva
export const abrirConPin = (perfil, uid, pin) => enFila(async () => {
  if (!hayBoveda()) return;
  const r = await registro(perfil); let llave = await desenvolver(r, pin); let nuevo = r;
  if (!llave) {
    // Lo que faltaba enviar no se pierde aunque el PIN haya cambiado (si la sesión seguía abierta en el teléfono)
    const antes = []; if (r?.llave) { abierta = { perfil, uid, llave: r.llave }; for (const k of await guardados(PENDIENTES)) { const g = await leer(k); if (g) antes.push([k, g.valor]); } }
    await borrarDatos(perfil);
    const bytes = azar(32); const sal = azar(16); const iv = azar(12);
    llave = await fija(bytes); abierta = { perfil, uid, llave }; for (const [k, v] of antes) await guardar(k, v);
    nuevo = { sal, iv, envuelta: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llaveDelPin(pin, sal), bytes) };
  }
  await anotar(perfil, { ...nuevo, uid, llave, local: false, cerrada: false }); navigator.storage?.persist?.().catch(() => {}); // que el teléfono no lo borre por espacio
  abierta = { perfil, uid, llave, local: false, conPin: true }; olvidarFallos();
});
// La sesión de Firebase seguía abierta (no se pidió PIN). Sin copia envuelta sirve mientras no se cierre la sesión
export const abrirConSesion = (perfil, uid) => enFila(async () => {
  if (!hayBoveda() || abierta?.perfil === perfil && !abierta.local) return;
  const r = (await registro(perfil)) || {}; let { llave } = r;
  if (!llave) { if (r.envuelta) return; await borrarDatos(perfil); llave = await fija(azar(32)); }
  await anotar(perfil, { ...r, uid, llave, local: false, cerrada: false }); abierta = { perfil, uid, llave, local: false, conPin: !!r.envuelta };
});
// Sin señal: con el PIN. { uid } o null si no la abre
export const abrirSinRed = (perfil, pin) => enFila(async () => {
  const r = await registro(perfil); const llave = await desenvolver(r, pin); if (!llave) return null;
  await anotar(perfil, { ...r, llave, local: true }); abierta = { perfil, uid: r.uid, llave, local: true, conPin: true }; olvidarFallos();
  return { uid: r.uid };
});
// La que quedó abierta en el teléfono (la app se cerró sin cerrar la sesión)
export const abrirGuardada = () => enFila(async () => {
  if (!hayBoveda()) return null; if (abierta) return abierta;
  const llaves = await con('llaves', 'readonly', s => s.getAllKeys());
  for (const perfil of llaves) { const r = await registro(perfil); if (r?.llave && !r.cerrada) return abierta = { perfil, uid: r.uid, llave: r.llave, local: !!r.local, conPin: !!r.envuelta }; }
  return null;
});
export const tieneBoveda = async perfil => { try { return hayBoveda() && !!(await registro(perfil))?.envuelta; } catch (e) { return false; } };
// Cerrar por inactividad: se quita la llave y queda solo la envuelta con el PIN
export const cerrarBoveda = () => enFila(async () => {
  abierta = null; if (!hayBoveda()) return;
  for (const perfil of await con('llaves', 'readonly', s => s.getAllKeys())) {
    const { llave, ...r } = await registro(perfil);
    if (r.envuelta) await anotar(perfil, r);
    // Todavía sin PIN de por medio (la sesión venía de antes): solo se deja lo que falta enviar, que sale al entrar con señal
    else if (await con('datos', 'readonly', s => s.count(rango(perfil, PENDIENTES)))) await anotar(perfil, { ...r, llave, cerrada: true });
    else await eliminar(perfil);
  }
});
async function eliminar(perfil) { await borrarDatos(perfil); await con('llaves', 'readwrite', s => s.delete(perfil)); }
export const borrarBoveda = perfil => enFila(async () => { if (abierta?.perfil === perfil) abierta = null; if (typeof indexedDB !== 'undefined' && hayBoveda()) await eliminar(perfil); });

// PIN equivocados seguidos sin señal (Firebase no está para frenarlos): a los diez se borra lo guardado
const olvidarFallos = () => { try { localStorage.removeItem(FALLOS); } catch (e) { /* nada */ } };
export async function falloSinRed(perfil) {
  let n = MAX_FALLOS; try { n = Number(localStorage.getItem(FALLOS) || 0) + 1; localStorage.setItem(FALLOS, String(n)); } catch (e) { /* sin almacenamiento: no se puede contar, se borra */ }
  if (n < MAX_FALLOS) return false;
  olvidarFallos(); await borrarBoveda(perfil); return true;
}

// ── Datos ── (ruta de la base → valor)
const conFlujo = async (datos, Flujo) => new Response(new Blob([datos]).stream().pipeThrough(new Flujo('gzip'))).arrayBuffer();
export async function guardar(ruta, valor) {
  const a = abierta; if (!a) return false;
  const texto = new TextEncoder().encode(JSON.stringify(valor ?? null)); const z = typeof CompressionStream !== 'undefined' && texto.length > 2000;
  const claro = z ? await conFlujo(texto, CompressionStream) : texto; const iv = azar(12);
  const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, a.llave, claro);
  if (abierta?.perfil !== a.perfil) return false; // se cerró mientras se cifraba
  await con('datos', 'readwrite', s => s.put({ iv, d, z, t: Date.now() }, `${a.perfil}|${ruta}`)); return true;
}
// { valor, t } o null
export async function leer(ruta) {
  const a = abierta; if (!a) return null;
  try {
    const x = await con('datos', 'readonly', s => s.get(`${a.perfil}|${ruta}`)); if (!x) return null;
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv }, a.llave, x.d);
    return { valor: JSON.parse(new TextDecoder().decode(x.z ? await conFlujo(claro, DecompressionStream) : claro)), t: x.t };
  } catch (e) { return null; }
}
export const quitar = async ruta => { const a = abierta; if (a) await con('datos', 'readwrite', s => s.delete(`${a.perfil}|${ruta}`)); };
export const guardados = async (pre = '') => { const a = abierta; return a ? (await con('datos', 'readonly', s => s.getAllKeys(rango(a.perfil, pre)))).map(k => k.slice(a.perfil.length + 1)) : []; };
// Quita lo guardado que ya no se ocupa: de esos prefijos, lo que no está en la lista y tiene más de los días dichos
export async function podar(prefijos, siguen, dias) {
  const a = abierta; if (!a) return; const antes = Date.now() - dias * 86400000;
  await con('datos', 'readwrite', s => {
    s.openCursor(rango(a.perfil)).onsuccess = e => {
      const c = e.target.result; if (!c) return; const ruta = c.key.slice(a.perfil.length + 1);
      if (prefijos.some(p => ruta.startsWith(p)) && !siguen.has(ruta) && c.value.t < antes) c.delete(); c.continue();
    };
  });
}
