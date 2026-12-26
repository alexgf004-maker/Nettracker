// Conexión con la base: punto del encabezado, franja cuando no hay señal, cambios que faltan por enviar y aviso cuando
// algo no se guarda. Los cambios sin enviar se guardan en el dispositivo; si la app se cierra antes de que salgan, al
// volver a entrar pregunta si se envían.
import { agregar, alCambiarEnvios, db, onValue, porEnviar, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { alRedibujar, render } from '../views/render.js';

const PREFIJO = 'cpt_por_enviar_';
const MIA = PREFIJO + Math.random().toString(36).slice(2, 10);
const NOMBRES = { analizadores: 'instalaciones', equipos: 'equipos', campanas: 'campañas', reclamos: 'reclamos', historialCargas: 'despachos', historialAccesorios: 'accesorios', validaciones: 'validaciones',
  levantamientos: 'levantamientos', dibujos: 'dibujos', memosEquipos: 'memos de equipos', practica: 'práctica', bloqueos: 'permisos', config: 'configuración', fotosMemo: 'fotos' };
const PRINCIPALES = ['analizadores', 'equipos', 'campanas', 'reclamos'];
const nombreRuta = r => NOMBRES[String(r).split('/')[0]] || 'otros datos';
const lista = l => { const u = [...new Set(l)]; return u.length < 2 ? u[0] || '' : `${u.slice(0, -1).join(', ')} y ${u.at(-1)}`; };
const cambios = n => `${n} ${n === 1 ? 'cambio' : 'cambios'}`;

let conectado = null; let desde = 0; let guardado = false; let hubo = false;
// Sin señal de verdad: al abrir y al volver del segundo plano la conexión tarda un momento
const sinSenal = () => conectado === false && Date.now() - desde > 5000;
export const sinConexion = () => conectado === false; // para lo que solo se puede hacer con señal (tomar un código)
const atorados = () => [...porEnviar.values()].filter(x => Date.now() - x.t > 5000).length;

// Franja debajo del encabezado; vacía si todo va bien
export function franjaConexion() {
  const f = (clase, texto) => `<div class="franja ${clase}"><i class="ic ic-alerta"></i><span>${texto}</span></div>`;
  const n = porEnviar.size;
  if (sinSenal()) return f('am', n ? `<b>Sin conexión.</b> ${n === 1 ? 'Falta enviar 1 cambio; sale solo' : `Faltan enviar ${n} cambios; salen solos`} al volver la señal.` : '<b>Sin conexión.</b> Ves lo último que llegó; lo que guardes se envía al volver la señal.');
  if (atorados()) return f('am', `Enviando ${cambios(n)}…`);
  const no = (state.datosNegados || []).filter(r => PRINCIPALES.includes(r));
  if (no.length) return f('ro', `<b>Tu cuenta no puede leer ${lista(no.map(nombreRuta))}.</b> Avísale al administrador.`);
  if (state.datosFaltan?.length) return f('am', `<b>Faltan datos por llegar:</b> ${lista(state.datosFaltan.map(nombreRuta))}. Los conteos pueden estar incompletos.`);
  if (state.versionNueva) return '<div class="franja az"><i class="ic ic-repetir"></i><span>Hay una versión nueva de la app.</span><button type="button" onclick="actualizarApp()">Actualizar</button></div>';
  return '';
}

function pintar() {
  const dot = document.getElementById('conn-dot'); const mal = sinSenal();
  if (dot) { dot.classList.toggle('sin', mal); dot.title = mal ? 'Sin conexión' : 'Conectado'; }
  const el = document.getElementById('franja-conexion'); const html = franjaConexion();
  if (el && el.innerHTML !== html) el.innerHTML = html;
}

// ── Cambios sin enviar, guardados en el dispositivo ──
function guardarPendientes() {
  try {
    if (porEnviar.size) { localStorage.setItem(MIA, JSON.stringify([...porEnviar.values()].map(x => ({ ...x, uid: state.uidSesion || null })))); guardado = true; }
    else if (guardado) { localStorage.removeItem(MIA); guardado = false; }
  } catch (e) { /* sin espacio o sin almacenamiento: queda solo el aviso al cerrar */ }
}

// Los que dejó una sesión anterior de esta misma cuenta (no los de otra pestaña que sigue abierta)
async function anteriores() {
  const abiertas = new Set();
  try { (await navigator.locks.query()).held.forEach(l => abiertas.add(l.name)); } catch (e) { /* navegador sin candados */ }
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
const olvidar = claves => claves.forEach(k => { try { localStorage.removeItem(k); } catch (e) { /* nada */ } });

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
  const hacer = { set, push: set, update, remove: r => remove(r), agregar };
  const r = await Promise.allSettled(datos.map(x => hacer[x.op](ref(db, x.ruta), x.valor)));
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
    pintar();
  });
  alCambiarEnvios(() => {
    if (sinSenal() && porEnviar.size) hubo = true;
    if (!porEnviar.size && hubo) { hubo = false; showToast('Cambios enviados'); }
    if (conectado === false || !porEnviar.size) guardarPendientes();
    pintar();
  });
  addEventListener('cpt-franja', pintar);
  setInterval(pintar, 2000);
  alRedibujar(pintar);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarPendientes(); });
  addEventListener('pagehide', guardarPendientes);
  addEventListener('beforeunload', e => { if (porEnviar.size && sinSenal()) e.preventDefault(); });
  // Al entrar: ¿quedó algo de la vez anterior?
  let revisado = null;
  alRedibujar(async () => {
    if (!state.datosListos || !state.uidSesion || revisado === state.uidSesion) return;
    revisado = state.uidSesion; const a = await anteriores();
    if (a) { state.porEnviarAntes = a; render(); }
  });
}
