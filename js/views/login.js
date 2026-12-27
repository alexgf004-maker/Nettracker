// Pantallas de entrada (elegir perfil) y de mantenimiento
import { ADMIN, USUARIOS } from '../config.js';
import { state } from '../state.js';
import { puedeSoloGraficar } from '../actions/solo-graficar.js';
import { LARGO_PIN } from '../actions/auth.js';
import { fmtDate, jsArg } from '../utils.js';
import { LOGO } from './logo.js';
import { lineaDistribucion } from './linea.js';

export const iniciales = nombre => String(nombre || '').split(' ').map(w => w[0]).slice(0, 2).join('');

// Presentación de todas las pantallas de entrada (diseño "La línea", elegido por el equipo): la línea de distribución con el nombre
// de la app y, abajo en el celular o a la derecha en la compu, un panel blanco con lo que toca hacer
const marco = contenido => `<div class="pantalla-entrada">
    <div class="entrada-arte">
      <div class="entrada-marca"><div class="entrada-logo">${LOGO}</div><div class="entrada-nombre"><b>CPT</b> <span>INNOVA</span></div><div class="entrada-lema">Calidad del Producto Técnico</div></div>
      <div class="entrada-dibujo">${lineaDistribucion()}</div>
    </div>
    <div class="entrada-panel"><div class="entrada-cont">${contenido}</div></div>
  </div>`;

export function renderMantenimiento(el) {
  el.innerHTML = marco(`<h1 class="entrada-titulo">En mantenimiento</h1>
    <p class="entrada-texto">David está haciendo actualizaciones. Vuelve en unos minutos.</p>
    <button class="entrada-secundario" onclick="cerrarSesion()">Cambiar de perfil</button>`);
}

// PIN del perfil elegido: crearlo (dos veces) la primera vez, o ponerlo para entrar
function renderPin(el) {
  const l = state.login;
  const guia = l.cargando ? 'Un momento…' : l.paso === 'crear' ? `<b>Crea tu PIN.</b> Elige ${LARGO_PIN} números que solo tú sepas. Te los pedirá cada vez que entres en un dispositivo nuevo.` : l.paso === 'confirmar' ? '<b>Confirma tu PIN.</b> Escríbelo otra vez.' : `Ingresa tu PIN de ${LARGO_PIN} números`;
  const valor = l.paso === 'confirmar' ? l.pin2 : l.pin;
  const quieto = l.cargando || (l.bloqueadoHasta && Date.now() < l.bloqueadoHasta);
  const tecla = d => `<button class="pin-tecla${d === 'borrar' ? ' borrar' : ''}" onclick="teclaPin(${jsArg(d)})" ${quieto ? 'disabled' : ''}>${d === 'borrar' ? 'Borrar' : d}</button>`;
  const u = USUARIOS.find(x => x.nombre === l.nombre);
  el.innerHTML = marco(`<div class="pin-quien"><div><h1 class="entrada-titulo">${l.nombre}</h1><div class="entrada-sub">${u?.area || ''}</div></div>
      <button class="pin-cambiar" onclick="volverAPerfiles()">Cambiar</button></div>
    <div class="pin-puntos${l.error ? ' mal' : ''}" role="img" aria-label="${valor.length} de ${LARGO_PIN} números">${Array.from({ length: LARGO_PIN }, (_, i) => `<i class="${i < valor.length ? 'lleno' : i === valor.length && !quieto ? 'sigue' : ''}"></i>`).join('')}</div>
    <div class="pin-aviso">${l.error ? '' : `<div class="pin-guia">${guia}</div>`}<div class="pin-error" role="alert">${l.error || ''}</div></div>
    <div class="pin-teclado">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'borrar'].map(d => (d ? tecla(d) : '<span></span>')).join('')}</div>
    <div class="pin-ayuda">También puedes escribirlo con el teclado</div>`);
}

// Elegir perfil: la lista completa, sin deslizar
export function renderLogin(el) {
  if (state.login) return renderPin(el);
  el.innerHTML = marco(`<h1 class="entrada-titulo">Selecciona tu perfil</h1>
    <div class="perfiles">${USUARIOS.map(u => `<button class="perfil" onclick="entrarComo(${jsArg(u.nombre)})">
      <span class="perfil-iniciales" aria-hidden="true">${iniciales(u.nombre)}</span><span class="perfil-nombre">${u.nombre}</span><span class="perfil-area">${u.area}</span><i class="ic ic-chevron-right" aria-hidden="true"></i>
    </button>`).join('')}</div>
    ${puedeSoloGraficar() ? '<button type="button" id="solo-graficar" class="entrada-secundario" onclick="soloGraficar()" hidden><i class="ic ic-grafica"></i> Sin señal: graficar un TXT</button>' : ''}`);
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
  el.innerHTML = marco(`<div class="espera-autorizacion"><h1 class="entrada-titulo">Cuenta por autorizar</h1>
      ${nombre === ADMIN ? esperaAdmin(state.uidSesion) : `<p>La cuenta de <b>${nombre}</b> se creó, pero todavía no está autorizada para ver los datos. Ya le llegó la solicitud al administrador: la autoriza en la app (menú del perfil → Cuentas autorizadas).</p>`}
      <button class="btn btn-primary" onclick="reintentarAutorizacion()">Ya me autorizaron: entrar</button>
      <button class="btn btn-secondary" style="margin-top:8px" onclick="cerrarSesion()">Cambiar de perfil</button></div>`);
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
  html += `<div class="section-title">Autorizadas (${aut.length})</div><div class="filas">` + (aut.map(([uid, x]) => `<div class="fila" data-uid="${e(uid)}"><div class="fila-main"><div class="fila-titulo">${e(x.perfil)}${x.admin ? ' <span class="tg azul e-sin">Administrador</span>' : ''}</div><div class="fila-sub">Desde el ${e(dia(x.fecha))}${x.por ? ` · por ${e(x.por)}` : ''}</div></div>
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
