// In-memory fake of the Realtime Database API used by the app.
const T = window.__FIXTURE__ ? JSON.parse(JSON.stringify(window.__FIXTURE__)) : {};
window.__DB__ = T; window.__WRITES__ = []; window.__LECTURAS__ = [];
let seq = 0; const listeners = [];
const parts = p => p.split('/').filter(Boolean);
const getAt = p => parts(p).reduce((o, k) => (o == null ? undefined : o[k]), T);
const setAt = (p, v) => { const ks = parts(p); let o = T; ks.slice(0, -1).forEach(k => { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }); if (v === null || v === undefined) delete o[ks.at(-1)]; else o[ks.at(-1)] = JSON.parse(JSON.stringify(v)); };
const snap = (key, v) => ({ key, val: () => (v === undefined ? null : JSON.parse(JSON.stringify(v))), exists: () => v !== undefined && v !== null,
  forEach: cb => { if (v && typeof v === 'object') Object.keys(v).forEach(k => cb(snap(k, v[k]))); } });
const fire = () => setTimeout(() => listeners.forEach(l => l.cb(snap(parts(l.path).at(-1), getAt(l.path)))), 0);
export function getDatabase() { return {}; }
window.__RECONEXIONES__ = 0; export function goOffline() { window.__RECONEXIONES__++; } export function goOnline() {}
export function ref(db, path) { return { path: path || '' }; }
// __PENDIENTES__: lecturas iniciales que faltan por entregar (las pruebas esperan a que llegue a 0)
window.__PENDIENTES__ = 0;
// Conexión: window.__CONECTAR__(false) simula quedarse sin señal. window.__SIN_RED__ = true al abrir: la app se abre sin
// señal; no llega nada (y leer falla) hasta __CONECTAR__(true)
const porOir = []; const retenidos = []; window.__SOLTAR__ = () => { window.__RETENER__ = []; retenidos.splice(0).forEach(f => f()); };
let red = window.__SIN_RED__ !== true; const oyentesRed = []; let esperando = [];
window.__HAY_RED__ = red; window.__CONECTAR__ = v => { red = v; window.__HAY_RED__ = v; if (v) porOir.splice(0).forEach(f => f()); oyentesRed.forEach(f => f(snap('connected', v))); if (v) { esperando.forEach(f => f()); esperando = []; } };
const enviar = v => (red ? Promise.resolve(v) : new Promise(ok => { esperando.push(() => ok(v)); }));
export function onValue(r, cb, mal) { if (r.path === '.info/connected') { oyentesRed.push(cb); setTimeout(() => cb(snap('connected', red)), 0); return () => {}; }
  if (window.__SIN_RED__ && !red) { window.__LECTURAS__.push(r.path); let vivo = true; porOir.push(() => { if (vivo) onValue(r, cb, mal); }); return () => { vivo = false; }; }
  if (window.__BASE_MUDA__) return () => {};
  // __RETENER__ = ['historialCargas', …] o ['*']: esos nodos se piden pero no llegan hasta __SOLTAR__()
  if ((window.__RETENER__ || []).some(x => x === '*' || x === r.path)) { window.__LECTURAS__.push(r.path); let vivo = true; retenidos.push(() => { if (vivo) onValue(r, cb, mal); }); return () => { vivo = false; }; }
  window.__LECTURAS__.push(r.path); listeners.push({ path: r.path, cb }); window.__PENDIENTES__++; setTimeout(() => { cb(snap(parts(r.path).at(-1), getAt(r.path))); window.__PENDIENTES__--; }, 0); return () => {}; }
// Como la base real: rechaza valores undefined (en cualquier nivel) y no guarda nada de esa escritura
function revisar(v, ruta) {
  if (v === undefined) throw new Error(`update failed: values argument contains undefined in property '${ruta}'`);
  if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`update failed: values argument contains an invalid number in property '${ruta}'`);
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) revisar(x, ruta + '.' + k);
}
// Reglas: window.__DENEGAR__ = ['autorizados', …] hace que leer o escribir bajo esas rutas falle como en Firebase sin permiso
const denegado = p => (window.__DENEGAR__ || []).some(x => p === x || p.startsWith(x + '/'));
const sinPermiso = () => Promise.reject(Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' }));
window.__CAMBIOS__ = [];
export function push(r, v) { if (r.path.startsWith('cambios/')) { window.__CAMBIOS__.push(v); setAt(r.path + '/c' + (++seq), v); return Object.assign(Promise.resolve({}), { key: 'c' + seq }); } if (v !== undefined && denegado(r.path)) return Object.assign(sinPermiso(), { key: 'kx' }); if (v !== undefined) revisar(v, r.path); const key = 'k' + String(++seq).padStart(4, '0'); window.__WRITES__.push(['push', r.path, v]); if (v !== undefined) { setAt(r.path + '/' + key, v); fire(); } return Object.assign(enviar({ key }), { key }); }
export function set(r, v) { if (denegado(r.path)) return sinPermiso(); revisar(v, r.path); window.__WRITES__.push(['set', r.path, v]); setAt(r.path, v); fire(); return enviar(); }
export function update(r, v) { if (denegado(r.path)) return sinPermiso(); revisar(v, r.path); window.__WRITES__.push(['update', r.path, v]); for (const [k, x] of Object.entries(v)) setAt(r.path + '/' + k, x); fire(); return enviar(); }
export function remove(r) { if (denegado(r.path)) return sinPermiso(); window.__WRITES__.push(['remove', r.path]); setAt(r.path, null); fire(); return enviar(); }
// Transacción: en la lista de escrituras se junta con el update de la misma ruta (para la app es un solo cambio)
export function runTransaction(r, fn) {
  if (denegado(r.path)) return sinPermiso();
  const antes = getAt(r.path); const v = fn(antes === undefined ? null : JSON.parse(JSON.stringify(antes))); revisar(v, r.path); setAt(r.path, v);
  const ks = r.path.split('/'); const campo = ks.pop(); const padre = ks.join('/'); const ult = window.__WRITES__.at(-1);
  if (ult && ult[0] === 'update' && ult[1] === padre) ult[2] = { ...ult[2], [campo]: v }; else window.__WRITES__.push(['update', padre, { [campo]: v }]);
  fire(); return enviar({ committed: true });
}
// __BASE_MUDA__ = true al abrir: la cuenta entra, pero la base no contesta nada
export function get(r) { if (window.__BASE_MUDA__) return new Promise(() => {}); if (window.__SIN_RED__ && !red) return Promise.reject(new Error('Client is offline.')); if (denegado(r.path)) return sinPermiso(); if (!r.path.startsWith('cuentas/')) window.__LECTURAS__.push(r.path); return Promise.resolve(snap(parts(r.path).at(-1), getAt(r.path))); }
