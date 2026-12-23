// Práctica: aprender a calcular a mano lo que hace la app. Cada quien ve sus lecciones; el encargado ve además el avance
// de sus compañeros y abre o cierra lo que pueden usar (cálculo automático, gráficas, estudios y memos).
import { isAdmin } from '../config.js';
import { avanceDe, bloqueosDe, COMPANEROS, miAvance, PERMISOS, puede, vePractica } from '../actions/practica.js';
import { ejercicioDe, estadoRegistro, leccionDe, LECCIONES, necesariosDe, resumenPractica } from '../domain/practica.js';

import { ladoALado } from '../handlers/ficha-lado.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const ic = i => `<i class="ic ic-${i}"></i>`;
const pil = (c, t) => `<span class="pil ${c}">${t}</span>`;
const boton = (texto, onclick, sec = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" onclick="${onclick}">${texto}</button>`;
const link = (texto, onclick) => `<button type="button" class="eqf-link" onclick="${onclick}">${texto}</button>`;
const caja = (titulo, lado, cuerpo, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t"><span>${titulo}</span>${lado}</div>${cuerpo}</section>`;
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const barra = (n, total) => `<div class="cft-regla"><i class="f ${n === total ? 've' : ''}" style="width:${Math.round((n * 100) / total)}%"></i></div>`;

export function renderPractica() {
  const p = state.practica || {}; if (p.leccion) return renderLeccion(p);
  const admin = isAdmin(); const vista = admin ? p.vista || 'equipo' : 'lecciones';
  const tab = (k, t) => `<button type="button" role="tab" aria-selected="${vista === k}" class="${vista === k ? 'on' : ''}" onclick="verPractica(${jsArg(k)})">${t}</button>`;
  return `<div class="content cft exped pra"><div class="cft-tit"><h1>Práctica</h1><p>${vista === 'equipo' ? 'El avance de cada quien y lo que puede usar de la app' : 'Primero a mano, después con la app'}</p></div>
    ${admin ? `<div class="cft-tabs" role="tablist">${tab('equipo', 'Mi equipo')}${tab('lecciones', 'Lecciones')}</div>` : ''}${vista === 'equipo' ? equipo() : lecciones()}</div>`;
}

// ── Mi equipo (encargado) ──
function equipo() {
  const uno = u => {
    const r = resumenPractica(avanceDe(u.nombre)); const b = bloqueosDe(u.nombre); const cerrados = Object.keys(PERMISOS).filter(k => b[k]).length; const n = jsArg(u.nombre); const abierta = state.practica?.persona === u.nombre;
    const inter = Object.entries(PERMISOS).map(([k, x]) => `<label class="pra-int"><span><b>${x.titulo}</b><small>${x.detalle}</small></span><input type="checkbox" role="switch" aria-label="${x.titulo} para ${esc(u.nombre)}" ${b[k] ? '' : 'checked'} onchange="setBloqueo(${n}, ${jsArg(k)}, !this.checked)"></label>`).join('');
    const detalle = LECCIONES.map(l => { const a = avanceDe(u.nombre)[l.k]; return `<div class="pra-fila"><span>${l.titulo}<small>${a?.hechos ? `${a.buenos} de ${a.hechos} bien${a.ultimo ? `, último ${dm(a.ultimo)}` : ''}` : 'Sin empezar'}</small></span>${a?.aprobada ? pil('dis', 'Aprobada') : a?.hechos ? pil('man', 'En proceso') : ''}</div>`; }).join('');
    return `<section class="eqf-caja pra-persona" data-persona="${esc(u.nombre)}"><div class="eqf-t"><span>${esc(u.nombre)}<small>${esc(u.area)}</small></span>${cerrados ? pil('man', `${cerrados} ${cerrados === 1 ? 'cerrado' : 'cerrados'}`) : pil('dis', 'Todo abierto')}</div>
      <div class="pra-avance"><b>${r.aprobadas} de ${r.total}</b><span>lecciones aprobadas${r.hechos ? `, ${r.buenos} de ${r.hechos} ejercicios bien` : ''}</span></div>${barra(r.aprobadas, r.total)}
      <label class="pra-int pra-ve"><span><b>Mostrarle las lecciones</b><small>${vePractica(u.nombre) ? 'Ve la sección Práctica y puede practicar' : 'No ve la sección Práctica: primero le enseñas tú'}</small></span><input type="checkbox" role="switch" aria-label="Mostrar las lecciones a ${esc(u.nombre)}" ${vePractica(u.nombre) ? 'checked' : ''} onchange="setVePractica(${n}, this.checked)"></label>
      <p class="cft-nota">${r.ultimo ? `Practicó por última vez el ${dm(r.ultimo)}. ${r.sigue ? `Le sigue: ${r.sigue.titulo}.` : 'Ya terminó todas.'}` : 'Todavía no ha practicado.'}</p>
      ${link(abierta ? 'Ocultar lecciones' : 'Ver por lección', `verPersonaPractica(${abierta ? 'null' : n})`)}${abierta ? `<div class="pra-filas">${detalle}</div>` : ''}
      <div class="pra-ints"><small>Puede usar</small>${inter}</div><div class="exped-bot dos">${boton('Cerrar todo', `setBloqueos(${n}, true)`, true)}${boton('Abrir todo', `setBloqueos(${n}, false)`, true)}</div></section>`;
  };
  return `<div class="pra-equipo">${COMPANEROS.map(uno).join('')}</div>
    <p class="cft-nota">Lo que cierres les avisa que por ahora toca hacerlo a mano; el botón para practicar solo le sale a quien le muestres las lecciones. Lo ya calculado se sigue viendo. A ti nunca se te cierra nada.</p>`;
}

// ── Lecciones ──
function lecciones() {
  const av = miAvance(); const r = resumenPractica(av); const cerrados = Object.keys(PERMISOS).filter(k => !puede(k));
  const fila = (l, i) => { const a = av[l.k]; const sigue = r.sigue?.k === l.k; return `<button type="button" class="pra-lec ${a?.aprobada ? 'ok' : sigue ? 'on' : ''}" onclick="abrirLeccion(${jsArg(l.k)})"><i>${a?.aprobada ? ic('check') : i + 1}</i><span><b>${l.titulo}</b><small>${l.corto}</small></span>${a?.aprobada ? pil('dis', 'Aprobada') : a?.hechos ? pil('man', `${a.seguidos} de ${necesariosDe(l)}`) : sigue ? pil('cam', 'Sigue') : ''}${ic('chevron-right')}</button>`; };
  return `<div class="cft-plazo"><div class="cft-pl"><div><b>${r.aprobadas} de ${r.total}</b><span>${r.sigue ? `Te sigue: ${r.sigue.titulo}` : 'Terminaste todas las lecciones'}</span></div></div>${barra(r.aprobadas, r.total)}</div>
    ${cerrados.length ? `<div class="cft-av azul">${ic('candado')}<span>Por ahora te toca hacer a mano: ${cerrados.map(k => PERMISOS[k].titulo.toLowerCase()).join(', ')}.</span></div>` : ''}
    <section class="eqf-caja pra-lista">${LECCIONES.map(fila).join('')}</section>
    <p class="cft-nota">Una lección se aprueba con 3 ejercicios seguidos bien, en dos intentos o menos. Todos los datos son inventados.</p>`;
}

const ESTADOS = [['d', 'Dentro'], ['f', 'Fuera'], ['i', 'No vale']];
function renderLeccion(p) {
  const l = leccionDe(p.leccion); const i = LECCIONES.indexOf(l); const ej = ejercicioDe(l.k, p.codigo); const av = miAvance()[l.k];
  const explica = `<section class="eqf-caja pra-explica"><button type="button" class="exp-punto-main" aria-expanded="${p.explica}" onclick="verExplicacion()"><span><b>Cómo se hace</b><small>${l.corto}</small></span>${ic(p.explica ? 'chevron-down' : 'chevron-right')}</button>
    ${p.explica ? `<ul>${l.explica.map(x => `<li>${x}</li>`).join('')}</ul>${l.ejemplo ? `<div class="pra-ej"><b>Ejemplo</b><span>${l.ejemplo}</span></div>` : ''}` : ''}</section>`;
  const datos = `<div class="pra-datos">${ej.datos.map(([t, v]) => `<div><small>${t}</small><b>${v}</b></div>`).join('')}</div>`;
  const clasifica = ej.pide.some(x => x.tipo === 'filas');
  const cuerpo = `${datos}${ej.medicion ? boton(`${ic('descargar')} Descargar la medición (Excel)`, 'descargarMedicionPractica()', true) : ''}${ej.filas ? tabla(p, ej, clasifica) : ''}`;
  const ejercicio = caja(`Ejercicio ${p.codigo}`, link('Usar otro código', 'pedirCodigoPractica()'), cuerpo + (p.pideCodigo ? `<div class="cft-escribe pra-cod"><input id="pra-codigo" inputmode="numeric" maxlength="4" placeholder="Código de 4 números" aria-label="Código del ejercicio" onkeydown="if (event.key === 'Enter') usarCodigoPractica(this.value)">${boton('Abrir', "usarCodigoPractica(document.getElementById('pra-codigo').value)")}</div><p class="cft-nota">Con el mismo código, todos resuelven el mismo ejercicio.</p>` : ''), 'pra-ejercicio');
  const respuestas = caja('Tus resultados', av?.aprobada ? pil('dis', 'Aprobada') : pil('gris', `${av?.seguidos || 0} de ${necesariosDe(l)} seguidos`), `<div class="cft-form">${ej.pide.filter(x => x.tipo !== 'filas').map(x => campo(p, x)).join('')}
    ${p.rev && !p.fin ? pistas(p, ej) : ''}${p.fin ? '' : `<div class="pra-bot">${p.intentos >= 2 ? boton('Ver cómo se hace', 'verSolucion()', true) : ''}${boton('Revisar', 'revisarEjercicio()')}</div>`}</div>${p.fin ? final(p, l, ej) : ''}`, 'pra-resp');
  const cab = `<div class="cft-tit"><h1>${l.titulo}</h1><p>Lección ${i + 1} de ${LECCIONES.length}</p></div>`;
  return ladoALado() ? `<div class="content cft exped pra pra-dos"><div>${cab}${ejercicio}</div><div>${explica}${respuestas}</div></div>` : `<div class="content cft exped pra">${cab}${explica}${ejercicio}${respuestas}</div>`;
}

// Registros: en una lección se clasifican; en las otras se pueden marcar para llevar la cuenta
function tabla(p, ej, clasifica) {
  const filas = ej.filas.map((f, i) => {
    const m = p.marcas[i]; const mal = p.rev?.filas?.[i] === false; const bien = p.rev?.filas?.[i] === true;
    const real = p.fin && !clasifica ? estadoRegistro(f.u, 120, ej.datos.find(([t]) => t === 'Red')[1].startsWith('Rural') ? 0.08 : 0.07) : null; const e = real && real !== 'd' ? real : m;
    const celdas = `<td>${f.n}</td><td>${f.hora}</td>${f.u.map(x => `<td>${x.toFixed(1)}</td>`).join('')}`;
    if (!clasifica) return `<tr class="${e ? `m-${e}` : ''}" onclick="marcarRegistro(${i})">${celdas}</tr>`;
    return `<tr class="${mal ? 'mal' : bien ? 'bien' : ''}">${celdas}<td class="pra-ops">${ESTADOS.map(([k, t]) => `<button type="button" class="${p.resp.filas?.[i] === k ? `on o-${k}` : ''}" aria-pressed="${p.resp.filas?.[i] === k}" aria-label="Registro ${f.n}: ${t}" onclick="clasificarRegistro(${i}, '${k}')">${t}</button>`).join('')}</td></tr>`;
  }).join('');
  return `<div class="pra-tabla ${clasifica ? 'clasifica' : ''}"><table><thead><tr><th>N.º</th><th>Hora</th><th>U1 (V)</th><th>U2 (V)</th>${clasifica ? '<th></th>' : ''}</tr></thead><tbody>${filas}</tbody></table></div>${clasifica ? '' : '<p class="cft-nota">Toca un registro para marcarlo: rojo, fuera; gris, no vale. Es solo para llevar tu cuenta.</p>'}`;
}

function campo(p, x) {
  const v = p.resp[x.k] ?? ''; const e = p.rev?.campos?.[x.k]; const clase = e === true ? 'bien' : e === false ? 'mal' : ''; const off = p.fin ? 'disabled' : '';
  const marca = e === true ? ic('check') : e === false ? ic('x') : '';
  if (x.tipo === 'op') return `<div class="cft-campo pra-campo ${clase}"><span>${x.label}${marca}</span><div class="pra-elige ${x.opciones.length > 3 ? 'varias' : ''}">${x.opciones.map(([k, t]) => `<button type="button" class="${v === k ? 'on' : ''}" aria-pressed="${v === k}" ${off} onclick="elegirRespuesta(${jsArg(x.k)}, ${jsArg(k)})">${t}</button>`).join('')}</div></div>`;
  return `<label class="cft-campo pra-campo ${clase}"><span>${x.label}${x.unidad ? ` (${x.unidad})` : ''}${marca}</span><input id="pra-${x.k}" ${x.tipo === 'fecha' ? 'type="date"' : 'inputmode="decimal" autocomplete="off"'} value="${esc(v)}" ${off} oninput="setRespuesta(${jsArg(x.k)}, this.value)"></label>`;
}
function pistas(p, ej) {
  const mal = ej.pide.filter(x => p.rev.campos[x.k] === false); if (!mal.length) return '';
  return `<div class="cft-av amarillo">${ic('info')}<span><b>${mal.length === 1 ? 'Una respuesta no coincide' : `${mal.length} respuestas no coinciden`}.</b> ${mal.map(x => (mal.length > 1 ? `<br>${x.label}: ` : '') + x.pista).join('')}</span></div>`;
}
function final(p, l, ej) {
  const f = p.fin; const faltan = necesariosDe(l) - f.seguidos;
  const titulo = f.aprobo ? 'Aprobaste la lección' : f.bien ? 'Bien hecho' : p.solucion ? 'Así se hacía' : 'Correcto, pero en más de dos intentos';
  const texto = f.aprobo ? '' : miAvance()[l.k]?.aprobada ? '' : f.bien ? `Te ${faltan === 1 ? 'falta 1 seguido' : `faltan ${faltan} seguidos`} para aprobar.` : 'La cuenta de seguidos vuelve a empezar.';
  return `<div class="pra-fin ${f.bien ? 'bien' : ''}"><b>${titulo}</b>${texto ? `<p>${texto}</p>` : ''}<ol>${ej.pasos.map(x => `<li>${x}</li>`).join('')}</ol></div>
    <div class="pra-bot">${boton('Otro ejercicio', 'otroEjercicio()', f.aprobo)}${f.aprobo ? boton('Siguiente lección', 'siguienteLeccion()') : ''}</div>`;
}

// Aviso de algo cerrado: qué toca hacer a mano y a qué lección ir
export function renderPermisoCerrado() {
  const k = state.permisoCerrado; const x = PERMISOS[k];
  return `<div class="modal-overlay" onclick="if (event.target === this) cerrarAvisoPermiso()"><div class="modal hoja pra-candado" role="dialog" aria-labelledby="pra-candado-t"><span>${ic('candado')}</span><h2 id="pra-candado-t">${x.titulo}: por ahora a mano</h2>
    ${vePractica() ? `<p>${x.mano} Cuando ya lo domines, el encargado te lo abre.</p><div class="exped-bot dos">${boton('Entendido', 'cerrarAvisoPermiso()', true)}${boton('Practicar', `practicarPermiso(${jsArg(k)})`)}</div>`
    : `<p>El encargado te enseña cómo se hace y te lo abre cuando ya lo domines.</p><div class="exped-bot">${boton('Entendido', 'cerrarAvisoPermiso()')}</div>`}</div></div>`;
}
