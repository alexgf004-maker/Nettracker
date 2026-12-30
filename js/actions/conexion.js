// Conexión con la base: punto del encabezado, franja cuando no hay señal, cambios que faltan por enviar y aviso cuando
// algo no se guarda. Los cambios sin enviar se guardan en el dispositivo; si la app se cierra antes de que salgan, al
// volver a entrar pregunta si se envían. En el teléfono (js/data/boveda.js) quedan cifrados y se envían solos, salvo los de
// hace más de tres días: esos se preguntan.
import { bovedaAbierta, guardados, guardar, leer, PENDIENTES, quitar } from '../data/boveda.js';
import { faltaPin, reconectar } from './auth.js';
import { enCamino, falta } from '../data/sync.js';
import { agregar, alCambiarEnvios, alPreguntarRed, db, onValue, porEnviar, reconectarBase, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { alRedibujar, render } from '../views/render.js';

const PREFIJO = 'cpt_por_enviar_';
const MIA = PREFIJO + Math.random().toString(36).slice(2, 10);
const NOMBRES = { analizadores: 'instalaciones', equipos: 'equipos', campanas: 'campañas', reclamos: 'reclamos', historialCargas: 'despachos', historialAccesorios: 'accesorios', validaciones: 'validaciones',
  levantamientos: 'levantamientos', dibujos: 'dibujos', memosEquipos: 'memos de equipos', practica: 'práctica', bloqueos: 'permisos', config: 'configuración', fotosMemo: 'fotos' };
// Lo que se trae después de entrar (js/data/sync.js) y la pantalla que lo usa
const USA = { carga: ['historialCargas', 'historialAccesorios'], validaciones: ['validaciones'], levantamiento: ['levantamientos'], dibujar: ['dibujos'], inventario: ['memosEquipos'], firmar: ['memosEquipos', 'historialCargas'] };
const PRINCIPALES = ['analizadores', 'equipos', 'campanas', 'reclamos'];
const nombreRuta = r => NOMBRES[String(r).split('/')[0]] || 'otros datos';
const lista = l => { const u = [...new Set(l)]; return u.length < 2 ? u[0] || '' : `${u.slice(0, -1).join(', ')} y ${u.at(-1)}`; };
const cambios = n => `${n} ${n === 1 ? 'cambio' : 'cambios'}`;

let conectado = null; let desde = 0; const SIN_AVISAR = 5000; let guardado = false; let hubo = false;
// Sin señal de verdad: al abrir y al volver del segundo plano la conexión tarda un momento
const sinSenal = () => conectado === false && Date.now() - desde > 5000;
export const sinConexion = () => conectado === false; // para lo que solo se puede hacer con señal (tomar un código)
export const hayConexion = () => conectado !== false && navigator.onLine !== false;
export const faltaEnviar = () => porEnviar.size;
const atorados = () => [...porEnviar.values()].filter(x => Date.now() - x.t > 5000).length;

// Franja debajo del encabezado; vacía si todo va bien
export function franjaConexion() {
  const f = (clase, texto) => `<div class="franja ${clase}"><i class="ic ic-alerta"></i><span>${texto}</span></div>`;
  const n = porEnviar.size; const g = state.datosGuardados;
  if (state.sesionUsuario && faltaPin() && hayConexion()) return `<div class="franja az"><i class="ic ic-candado"></i><span><b>Volvió la señal.</b> Pon tu PIN para ${n ? `enviar ${cambios(n)} y ` : ''}traer lo nuevo.</span><button type="button" onclick="pedirPin()">Poner PIN</button></div>`;
  // Al abrir se ve lo guardado mientras llega lo nuevo: los primeros segundos no se avisa, para que la pantalla no brinque
  const hay = !sinSenal() && hayConexion(); if (g && !n && hay && performance.now() < SIN_AVISAR) return '';
  if (g) return `<div class="franja gu"><i class="ic ic-reloj"></i><span>${!hay ? '<b>Sin señal.</b>' : conectado ? '<b>Trayendo lo nuevo…</b>' : '<b>Señal débil.</b>'} Ves lo guardado ${cuandoGuardado(g.t)} ${n ? `${n === 1 ? 'Falta enviar 1 cambio; sale solo' : `Faltan enviar ${n} cambios; salen solos`} al volver la señal.` : 'Lo que anotes se envía solo al volver la señal.'}</span></div>`;
  if (sinSenal()) return f('am', n ? `<b>Sin conexión.</b> ${n === 1 ? 'Falta enviar 1 cambio; sale solo' : `Faltan enviar ${n} cambios; salen solos`} al volver la señal.` : '<b>Sin conexión.</b> Ves lo último que llegó; lo que guardes se envía al volver la señal.');
  if (atorados()) return f('am', `Enviando ${cambios(n)}…`);
  const no = (state.datosNegados || []).filter(r => PRINCIPALES.includes(r));
  if (no.length) return f('ro', `<b>Tu cuenta no puede leer ${lista(no.map(nombreRuta))}.</b> Avísale al administrador.`);
  if (state.datosFaltan?.length) return f('am', `<b>Faltan datos por llegar:</b> ${lista(state.datosFaltan.map(nombreRuta))}. Los conteos pueden estar incompletos.`);
  const trae = (USA[state.tab] || []).filter(enCamino); if (state.datosListos && trae.length) return `<div class="franja az"><i class="ic ic-reloj"></i><span><b>Trayendo ${lista(trae.map(nombreRuta))}…</b> ${trae.some(falta) ? 'Lo que ves aquí está incompleto.' : 'Mientras, ves lo guardado.'}</span></div>`;
  if (state.versionNueva) return '<div class="franja az"><i class="ic ic-repetir"></i><span>Hay una versión nueva de la app.</span><button type="button" onclick="actualizarApp()">Actualizar</button></div>';
  return '';
}

// "hoy a las 6:52 a. m." | "ayer a las…" | "el 21/9 a las…"
export function cuandoGuardado(t, ahora = new Date()) {
  const d = new Date(t); const dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const q = Math.round((dia(ahora) - dia(d)) / 86400000);
  return `${q === 0 ? 'hoy' : q === 1 ? 'ayer' : `el ${d.getDate()}/${d.getMonth() + 1}`} a la${d.getHours() % 12 === 1 ? '' : 's'} ${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'a. m.' : 'p. m.'}`;
}

// "Cargando…": en qué va, para saber si es la conexión o que los datos vienen lentos
export function textoCarga() {
  const [van, son] = state.progresoDatos || [0, 0];
  return conectado !== true ? 'Conectando…' : van ? `Trayendo los datos, ${van} de ${son}` : 'Conectado. Trayendo los datos…';
}
// Sin conexión con la base aunque haya internet: a los 6 s se prueba la otra vía y después cada 20 s
const PROBAR = 6000; const PROBAR_CADA = 20000; let probar = 0;
function vigilarConexion() {
  if (conectado === true || navigator.onLine === false || document.visibilityState === 'hidden') { probar = 0; return; }
  if (!probar) probar = Date.now() + PROBAR; else if (Date.now() >= probar) { probar = Date.now() + PROBAR_CADA; reconectarBase(); }
}

function pintar() {
  const carga = document.querySelector('#app .loading-text'); if (carga && state.sesionUsuario) carga.textContent = textoCarga();
  const dot = document.getElementById('conn-dot'); const mal = sinSenal() || (conectado === false && !!state.datosGuardados);
  if (dot) { dot.classList.toggle('sin', mal); dot.title = mal ? 'Sin conexión' : 'Conectado'; }
  const solo = document.getElementById('solo-graficar'); if (solo) solo.hidden = !(sinSenal() || navigator.onLine === false);
  const el = document.getElementById('franja-conexion'); const html = franjaConexion();
  if (el && el.innerHTML !== html) el.innerHTML = html;
}

// ── Cambios sin enviar, guardados en el dispositivo ──
// En el teléfono va uno por uno (las fotos pesan) y solo los que siguen sin salir a los 400 ms
const MIOS = new Set(); let relojPend = null; let turno = Promise.resolve();
const clavePend = n => `${PENDIENTES}${MIA.slice(PREFIJO.length)}/${String(n).padStart(6, '0')}`;
const guardarEnTelefono = () => { turno = turno.then(async () => {
  for (const n of [...MIOS]) if (!porEnviar.has(n)) { await quitar(clavePend(n)); MIOS.delete(n); }
  for (const [n, x] of [...porEnviar]) if (!MIOS.has(n) && await guardar(clavePend(n), x)) MIOS.add(n);
}).catch(e => { console.warn(e); if (!avisoEspacio) { avisoEspacio = true; showToast('No se pudo guardar en este dispositivo lo que falta enviar. No cierres la app hasta que vuelva la señal.', { error: true }); } }); return turno; };
let avisoEspacio = false;
export const olvidarPendientes = () => { porEnviar.clear(); MIOS.clear(); };
export const guardarPendientesYa = () => { clearTimeout(relojPend); return guardarEnTelefono(); };
function guardarPendientes() {
  if (bovedaAbierta()) { clearTimeout(relojPend); relojPend = setTimeout(guardarEnTelefono, document.visibilityState === 'hidden' ? 0 : 400); return; }
  try {
    if (porEnviar.size) { localStorage.setItem(MIA, JSON.stringify([...porEnviar.values()].map(x => ({ ...x, uid: state.uidSesion || null })))); guardado = true; }
    else if (guardado) { localStorage.removeItem(MIA); guardado = false; }
  } catch (e) { /* sin espacio o sin almacenamiento: queda solo el aviso al cerrar */ }
}

// Los que dejó una sesión anterior de esta misma cuenta (no los de otra pestaña que sigue abierta)
const DIAS_SOLOS = 3; // más viejos: alguien pudo cambiar lo mismo después, se pregunta
const HACER = { set, push: set, update, remove: r => remove(r), agregar };
async function anterioresTelefono(abiertas) {
  const claves = (await guardados(PENDIENTES)).filter(k => { const id = PREFIJO + k.split('/')[1]; return id !== MIA && !abiertas.has(id); });
  const datos = (await Promise.all(claves.map(leer))).map(g => g?.valor).filter(Boolean).sort((a, b) => a.t - b.t);
  return datos.length ? { claves, datos, telefono: true } : null;
}
// Se vuelven a mandar: se ven de una vez y, sin señal, esperan otra vez
async function mandarSolos({ claves, datos }) {
  hubo = true; datos.forEach(x => { HACER[x.op](ref(db, x.ruta), x.valor).catch(avisarFalla); const p = [...porEnviar.values()].at(-1); if (p) p.t = x.t; }); // con su hora de antes: a los tres días se pregunta
  await guardarEnTelefono(); for (const k of claves) await quitar(k);
}
async function anteriores() {
  const abiertas = new Set();
  try { (await navigator.locks.query()).held.forEach(l => abiertas.add(l.name)); } catch (e) { /* navegador sin candados */ }
  if (bovedaAbierta()) { const a = await anterioresTelefono(abiertas); if (a) return a; }
  const claves = []; const datos = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k.startsWith(PREFIJO) || k === MIA || abiertas.has(k)) continue;
      const suyos = JSON.parse(localStorage.getItem(k) || '[]'); if (suyos.some(x => x.uid !== state.uidSesion)) continue;
      claves.push(k); datos.push(...suyos);
    }
  } catch (e) { return null; }
  return datos.length ? { claves, datos: datos.sort((a, b) => a.t - b.t) } : null;
}
const olvidar = claves => claves.forEach(k => { if (k.startsWith(PENDIENTES)) quitar(k).catch(() => {}); else try { localStorage.removeItem(k); } catch (e) { /* nada */ } });

export function renderPorEnviar() {
  const { datos } = state.porEnviarAntes; const n = datos.length; const d = new Date(datos.at(-1).t); const dos = x => String(x).padStart(2, '0');
  const cuenta = {}; datos.forEach(x => { const k = nombreRuta(x.ruta); cuenta[k] = (cuenta[k] || 0) + 1; });
  return `<div class="modal-overlay"><div class="modal hoja por-enviar" role="dialog" aria-modal="true" aria-labelledby="pen-t"><h2 id="pen-t">${n === 1 ? 'Quedó 1 cambio' : `Quedaron ${n} cambios`} sin enviar</h2>
    <p>La app se cerró sin señal el ${dos(d.getDate())}/${dos(d.getMonth() + 1)} a las ${dos(d.getHours())}:${dos(d.getMinutes())}. ${n === 1 ? 'Es' : 'Son'} de ${lista(Object.entries(cuenta).map(([k, c]) => `${k} (${c})`))}.</p>
    <p>Si alguien cambió lo mismo después, queda lo que envíes ahora.</p>
    <div class="exped-bot dos"><button type="button" class="inst-prim sec" onclick="descartarPorEnviar()">Descartar</button><button type="button" class="inst-prim" onclick="enviarAnteriores()">Enviar ahora</button></div></div></div>`;
}
export async function enviarAnteriores() {
  const { claves, datos } = state.porEnviarAntes; state.porEnviarAntes = null; render();
  if (state.sesionLocal || !hayConexion()) { await mandarSolos({ claves, datos }); return; }
  const r = await Promise.allSettled(datos.map(x => HACER[x.op](ref(db, x.ruta), x.valor)));
  olvidar(claves);
  const mal = r.filter(x => x.status === 'rejected').length;
  showToast(mal ? `No se pudieron enviar ${cambios(mal)}. Revisa si falta algo y vuelve a escribirlo.` : 'Cambios enviados', { error: !!mal });
}
export function descartarPorEnviar() {
  if (!confirm('¿Descartar los cambios sin enviar? No se pueden recuperar.')) return;
  olvidar(state.porEnviarAntes.claves); state.porEnviarAntes = null; render();
}

// ── Lo que falla y nadie más maneja ──
function avisarFalla(e) {
  const t = `${e?.code || ''} ${e?.message || e || ''}`;
  if (/permission[_ ]denied/i.test(t)) return showToast('No se guardó: tu cuenta no tiene permiso para ese cambio.', { error: true });
  if (/values argument|(set|update|push|remove) failed/i.test(t)) return showToast('No se guardó el cambio. Inténtalo otra vez; si sigue, avísale al administrador.', { error: true });
  if (/failed to fetch|importing a module|dynamically imported|networkerror|load failed/i.test(t)) return showToast('No se pudo completar: falló la conexión. Inténtalo otra vez.', { error: true });
}

export function iniciarConexion() {
  Object.assign(window, { enviarAnteriores, descartarPorEnviar });
  addEventListener('unhandledrejection', e => avisarFalla(e.reason));
  addEventListener('error', e => avisarFalla(e.error || e.message));
  try { navigator.locks.request(MIA, () => new Promise(() => {})); } catch (e) { /* navegador sin candados */ }
  onValue(ref(db, '.info/connected'), snap => {
    const ahora = snap.val() === true; if (ahora === conectado) return;
    conectado = ahora; if (!ahora) { desde = Date.now(); if (porEnviar.size) guardarPendientes(); }
    if (ahora) reconectar();
    pintar();
  });
  alPreguntarRed(ya => (ya ? conectado !== false : !sinSenal()) && navigator.onLine !== false);
  addEventListener('online', () => { reconectar(); pintar(); }); addEventListener('offline', pintar);
  alCambiarEnvios(() => {
    if (sinSenal() && porEnviar.size) hubo = true;
    if (!porEnviar.size && hubo) { hubo = false; showToast('Cambios enviados'); }
    if (conectado === false || !porEnviar.size || bovedaAbierta()) guardarPendientes();
    pintar();
  });
  addEventListener('cpt-franja', pintar);
  setInterval(pintar, 2000); vigilarConexion(); setInterval(vigilarConexion, 1000);
  window.cargaConectada = () => conectado === true && textoCarga(); // para js/arranque.js
  alRedibujar(pintar);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarPendientes(); });
  addEventListener('pagehide', guardarPendientes);
  addEventListener('beforeunload', e => { if (porEnviar.size && sinSenal()) e.preventDefault(); });
  // Al entrar: ¿quedó algo de la vez anterior?
  let revisado = null;
  alRedibujar(async () => {
    if (!state.datosListos || !state.uidSesion || revisado === state.uidSesion) return;
    revisado = state.uidSesion; const a = await anteriores();
    if (a?.telefono && Date.now() - a.datos[0].t < DIAS_SOLOS * 86400000) return mandarSolos(a);
    if (a) { state.porEnviarAntes = a; render(); }
  });
}
