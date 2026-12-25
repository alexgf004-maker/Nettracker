// Pantallas de entrada (elegir perfil) y de mantenimiento
import { ADMIN, USUARIOS } from '../config.js';
import { state } from '../state.js';
import { LARGO_PIN } from '../actions/auth.js';
import { fmtDate, jsArg } from '../utils.js';

const LOGO = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none">
  <rect x="3" y="2" width="18" height="20" rx="2" stroke="white" stroke-width="1.8" fill="none"/>
  <path d="M8 7h8M8 10h5" stroke="white" stroke-width="1.5" stroke-linecap="round"/>
  <path d="M12 14l-2 4h4l-2 4" stroke="#7dd3fc" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

// Logo sobre el cuadro amarillo del login
const LOGO_OSCURO = LOGO.replace(/stroke="white"/g, 'stroke="#0f1f3d"').replace('stroke="#7dd3fc"', 'stroke="#0f1f3d"');
// Color del cuadro de iniciales según el área
const colorArea = area => (area === 'CPT BT' ? 'bt' : 'mt');

export const iniciales = nombre => String(nombre || '').split(' ').map(w => w[0]).slice(0, 2).join('');

export function renderMantenimiento(el) {
  el.innerHTML = `<div class="pantalla-entrada">
    <div class="entrada-marca"><div class="entrada-logo"><i class="ic ic-ajustes"></i></div>
      <div class="entrada-titulo">En mantenimiento</div>
      <div class="entrada-sub">David está haciendo actualizaciones. Vuelve en unos minutos.</div>
    </div>
    <button class="entrada-secundario" onclick="cerrarSesion()"><i class="ic ic-chevron-left"></i> Cambiar de perfil</button>
  </div>`;
}

// PIN del perfil elegido: crearlo (dos veces) la primera vez, o ponerlo para entrar
function renderPin(el) {
  const l = state.login;
  const titulo = l.cargando ? 'Un momento…' : l.paso === 'crear' ? 'Crea tu PIN' : l.paso === 'confirmar' ? 'Confirma tu PIN' : 'Pon tu PIN';
  const sub = l.paso === 'crear' ? `Elige ${LARGO_PIN} números que solo tú sepas. Te los pedirá cada vez que entres en un dispositivo nuevo.` : l.paso === 'confirmar' ? 'Escríbelo otra vez.' : '';
  const valor = l.paso === 'confirmar' ? l.pin2 : l.pin;
  const bloqueado = l.bloqueadoHasta && Date.now() < l.bloqueadoHasta;
  const tecla = d => `<button class="pin-tecla" onclick="teclaPin(${jsArg(d)})" ${l.cargando || bloqueado ? 'disabled' : ''} ${d === 'borrar' ? 'aria-label="Borrar"' : ''}>${d === 'borrar' ? '<i class="ic ic-chevron-left"></i>' : d}</button>`;
  const u = USUARIOS.find(x => x.nombre === l.nombre);
  el.innerHTML = `<div class="pantalla-entrada oscuro">
    <div class="entrada-marca"><div class="perfil-avatar grande ${colorArea(u?.area)}">${iniciales(l.nombre)}</div>
      <div class="entrada-titulo">${l.nombre}</div><div class="entrada-sub">${titulo}${sub ? '<br>' + sub : ''}</div></div>
    <div class="pin-tarjeta">
      <div class="pin-puntos">${Array.from({ length: LARGO_PIN }, (_, i) => `<i class="${i < valor.length ? 'lleno' : ''}"></i>`).join('')}</div>
      <div class="pin-error" role="alert">${l.error || ''}</div>
      <div class="pin-teclado">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'borrar'].map(d => (d ? tecla(d) : '<span></span>')).join('')}</div>
      <small class="pin-ayuda">También puedes escribirlo con el teclado</small>
    </div>
    <button class="entrada-secundario" onclick="volverAPerfiles()"><i class="ic ic-chevron-left"></i> Otro perfil</button>
  </div>`;
}

// Dibujo de arriba de la entrada: postes y líneas de la red sobre azul marino, con sol de día y luna de noche (decorativo)
function ilustracionRed(noche) {
  const poste = (x, y, s) => `<g transform="translate(${x},${y}) scale(${s})" stroke="#3b5b94" stroke-width="3" fill="none"><path d="M0 0v120M-22 12h44M-16 30h32"/><circle cx="-22" cy="12" r="3" fill="#fbbf24" stroke="none"/><circle cx="22" cy="12" r="3" fill="#fbbf24" stroke="none"/></g>`;
  const astro = noche
    ? '<circle cx="330" cy="40" r="18" fill="#fde68a"/><circle cx="339" cy="34" r="16" fill="#13254a"/>'
    : '<circle cx="330" cy="40" r="18" fill="#fbbf24" opacity=".9"/>';
  return `<svg class="entrada-red" viewBox="0 0 400 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <path d="M-10 92 Q 60 120 120 104 T 250 96 T 410 110" stroke="#2c4a80" stroke-width="2" fill="none"/>
    <path d="M-10 70 Q 60 98 120 82 T 250 74 T 410 88" stroke="#2c4a80" stroke-width="2" fill="none"/>
    ${poste(120, 70, 1)}${poste(250, 62, 1.1)}${poste(372, 80, 0.9)}${astro}</svg>`;
}

// Elegir perfil (rediseño elegido por el equipo, "ilustración"): arriba el dibujo de la red con el saludo según la hora;
// abajo una hoja clara con los perfiles en tarjetas que se deslizan de lado. En la compu, pantalla dividida: el dibujo a
// la izquierda y los perfiles de tres en tres a la derecha
export function renderLogin(el) {
  if (state.login) return renderPin(el);
  const h = new Date().getHours();
  const saludo = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  el.innerHTML = `<div class="pantalla-entrada ilustrada">
    <div class="entrada-ilu">${ilustracionRed(h >= 19 || h < 5)}
      <div class="entrada-saludo"><div class="entrada-logo">${LOGO_OSCURO}</div><div class="entrada-titulo">${saludo}</div><div class="entrada-sub">CPT INNOVA · Calidad del Producto Técnico</div></div>
    </div>
    <div class="entrada-hoja">
      <div class="entrada-pregunta">¿Quién eres?</div>
      <div class="entrada-ayuda"><span class="solo-celular">Desliza para ver a todos</span><span class="solo-compu">Elige tu nombre para entrar.</span></div>
      <div class="perfiles-carrusel">
        ${USUARIOS.map(u => { const [nom, ...resto] = u.nombre.split(' '); return `<button class="perfil" onclick="entrarComo(${jsArg(u.nombre)})">
          <span class="perfil-avatar ${colorArea(u.area)}">${iniciales(u.nombre)}</span>
          <span class="perfil-nombre">${nom} <span class="perfil-apellido">${resto.join(' ')}</span></span><span class="perfil-area">${u.area}</span>
        </button>`; }).join('')}
      </div>
    </div>
  </div>`;
}

// Cuenta que todavía no está autorizada (con las reglas nuevas): no ve datos hasta que el administrador la autorice
// El administrador no tiene quién lo autorice en la app: se agrega una sola vez en la consola de Firebase
function esperaAdmin(uid) {
  const u = String(uid || '').replace(/[^A-Za-z0-9_-]/g, '');
  return `<p>Esta es la cuenta del administrador y todavía no está en la lista de cuentas autorizadas. Como nadie más puede autorizarla, se agrega una sola vez en la consola de Firebase:</p>
    <ol class="pasos-admin"><li>Realtime Database → Datos.</li><li>En la raíz, abre (o crea) <b>autorizados</b>.</li><li>Agrega un hijo con este identificador y, dentro, <b>admin</b> = true (booleano), <b>perfil</b> = ${ADMIN} y <b>fecha</b> = la de hoy.</li></ol>
    <div class="uid-admin"><code>${u || 'sin identificador'}</code>${u ? `<button class="btn-accion" onclick="navigator.clipboard?.writeText(${jsArg(u)}).then(() => { this.textContent = 'Copiado'; })">Copiar</button>` : ''}</div>
    <p class="page-sub">Después toca "Ya me autorizaron: entrar". Desde ahí autorizas las demás cuentas en la app.</p>`;
}

export function renderEsperaAutorizacion(el) {
  const nombre = state.sesionUsuario?.nombre || '';
  el.innerHTML = `<div class="pantalla-entrada"><div class="entrada-marca"><div class="entrada-logo">${LOGO}</div><div class="entrada-titulo">CPT INNOVA</div></div>
    <div class="entrada-tarjeta espera-autorizacion"><div class="entrada-pregunta">Cuenta por autorizar</div>
      ${nombre === ADMIN ? esperaAdmin(state.uidSesion) : `<p>La cuenta de <b>${nombre}</b> se creó, pero todavía no está autorizada para ver los datos. Ya le llegó la solicitud al administrador: la autoriza en la app (menú del perfil → Cuentas autorizadas).</p>`}
      <button class="btn btn-primary" onclick="reintentarAutorizacion()">Ya me autorizaron: entrar</button>
      <button class="btn btn-secondary" style="margin-top:8px" onclick="cerrarSesion()">Cambiar de perfil</button></div></div>`;
}

// Cuentas autorizadas (administrador): quiénes pueden ver los datos, solicitudes de cuentas nuevas y las reglas
export function renderCuentasAutorizadas() {
  const c = state.cuentasAut;
  const dia = f => (/^\d{4}-\d\d-\d\d/.test(f || '') ? fmtDate(String(f).slice(0, 10)) : f);
  const e = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  let html = '<div class="modal-overlay"><div class="modal hoja cuentas-aut">';
  html += '<div class="modal-head"><div><div class="modal-titulo">Cuentas autorizadas</div><div class="page-sub">Solo estas cuentas pueden ver y cambiar los datos cuando se publiquen las reglas nuevas en Firebase.</div></div><button class="modal-cerrar" onclick="cerrarCuentasAutorizadas()" title="Cerrar">✕</button></div>';
  if (c.cargando) return html + '<div class="page-sub">Cargando…</div></div></div>';
  if (c.error) return html + `<div class="aviso aviso-rojo">No se pudieron leer: ${e(c.error)}</div></div></div>`;
  const aut = Object.entries(c.autorizados || {}).sort(([, a], [, b]) => String(a.perfil).localeCompare(String(b.perfil)));
  const sol = Object.entries(c.solicitudes || {});
  if (c.errorSol) html += `<div class="aviso aviso-rojo">No se pudieron leer las solicitudes: tu cuenta no tiene la marca de administrador en Firebase. Cierra sesión y vuelve a entrar para que la app se la ponga; si sigue igual, avísale a quien mantiene la app.</div>`;
  if (sol.length) {
    html += `<div class="section-title">Solicitudes (${sol.length})</div><div class="filas">` + sol.map(([uid, x]) => `<div class="fila" data-uid="${e(uid)}"><div class="fila-main"><div class="fila-titulo">${e(x.perfil)}</div><div class="fila-sub">Pidió entrar el ${e(dia(x.fecha))} · cuenta ${e(uid.slice(0, 8))}…</div></div>
      <button class="btn-accion" onclick="autorizarCuenta(${jsArg(uid)})">Autorizar</button><button class="btn-accion" onclick="rechazarSolicitud(${jsArg(uid)})">Rechazar</button></div>`).join('') + '</div>';
  }
  html += `<div class="section-title">Autorizadas (${aut.length})</div><div class="filas">` + (aut.map(([uid, x]) => `<div class="fila" data-uid="${e(uid)}"><div class="fila-main"><div class="fila-titulo">${e(x.perfil)}${x.admin ? ' <span class="tg azul">Administrador</span>' : ''}</div><div class="fila-sub">Desde el ${e(dia(x.fecha))}${x.por ? ` · por ${e(x.por)}` : ''}</div></div>
    ${x.admin || uid === state.uidSesion ? '' : `<button class="btn-accion" onclick="quitarAutorizacion(${jsArg(uid)})">Quitar</button>`}</div>`).join('') || '<div class="page-sub">Ninguna todavía.</div>') + '</div>';
  const con = new Set(aut.map(([, x]) => x.perfil));
  const faltan = USUARIOS.filter(u => !con.has(u.nombre)).map(u => u.nombre);
  // Las reglas ya están publicadas: solo quién falta y, plegado, copiar las reglas por si hay que volver a pegarlas
  html += `<div class="bloque cuentas-reglas">
    ${faltan.length ? `<div class="aviso aviso-azul"><span>Sin cuenta autorizada todavía: <b>${e(faltan.join(', '))}</b>. Cuando entren con su PIN verán "Cuenta por autorizar" y su solicitud te llega aquí arriba.</span></div>` : '<div class="aviso aviso-verde">Todos los perfiles tienen su cuenta autorizada.</div>'}
    <details><summary>Reglas de Firebase</summary><ol class="cuentas-pasos"><li>Toca "Copiar reglas".</li><li>En la consola de Firebase: Realtime Database → Reglas.</li><li>Borra lo que hay, pega y toca Publicar.</li></ol>
    <button class="btn btn-primary" onclick="copiarReglas()">Copiar reglas</button></details></div>`;
  return html + '</div></div>';
}
