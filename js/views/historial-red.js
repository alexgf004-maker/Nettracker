// Historial de la red (tres vistas conectadas, elegidas por el equipo): lista de transformadores y alimentadores con
// problemas, la historia de un transformador (qué salió, qué se hizo y qué quedó pendiente) y los transformadores que
// cuelgan de un alimentador. En la compu, la lista a la izquierda y la ficha al lado. Incluye el aviso que sale en los
// casos y las ventanas para anotar
import { casosRed, interfazRed } from '../actions/historial-red.js';
import { avisosRed, HECHO, historialRed, PENDIENTE, PORQUE, TAP_VARIOS, textoPendiente, textos } from '../domain/historial-red.js';
import { MESES } from '../domain/trabajo.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaHero } from './componentes.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const mesTexto = m => (/^\d{4}-\d{2}/.test(m) ? `${MESES[Number(m.slice(5, 7)) - 1].toLowerCase()} de ${m.slice(0, 4)}` : ''); const Mes = m => { const t = mesTexto(m); return t[0]?.toUpperCase() + t.slice(1); };
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`; const pil = (c, t) => `<span class="pil ${c}">${esc(t)}</span>`;
const unir = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`); const punto = s => (s && !/[.!?]$/.test(s) ? `${s}.` : s);
const enlace = (t, accion, aria = '') => `<button type="button" class="eqf-link" ${aria ? `aria-label="${esc(aria)}"` : ''} onclick="${accion}">${esc(t)}</button>`;
const irA = c => (c.ft ? `abrirFT(${jsArg(c.clave)}, ${jsArg(c.id)})` : `irAReclamo(${jsArg(c.id)})`);
const POR_LISTA = 30;

export function renderHistorialRed() {
  const u = interfazRed(); const area = areaVista(); const h = historialRed(casosRed().filter(c => !area || c.area === area), state.notasRed); const pc = ladoALado();
  const todos = u.vista === 'ds' ? h.trafos : h.alims; const q = u.buscar.trim().toUpperCase().replace(/\s+/g, ''); const nombre = u.vista === 'ds' ? ['transformador', 'transformadores'] : ['alimentador', 'alimentadores'];
  const lista = todos.filter(x => (!u.solo || x.debe) && (!q || [x.k, x.alim, ...(x.trafos || []).map(t => t.k)].some(v => String(v || '').includes(q))));
  const ficha = x => { const e = x && (x.tipo === 'ds' ? h.trafos : h.alims).find(y => y.k === x.k); return e ? (x.tipo === 'ds' ? fichaTrafo(e, h) : fichaAlim(e)) : ''; };
  const abierto = u.pila.at(-1);
  if (abierto && !pc) return `<div class="content cft hred">${ficha(abierto) || '<div class="empty"><div class="empty-text">Ya no hay casos ahí.</div></div>'}</div>`;
  const nd = todos.filter(x => x.debe).length; const kpi = (n, t, extra = '') => `<div class="hero-kpi"${extra}><b>${n}</b><span>${t}</span></div>`;
  const pest = (k, t) => `<button type="button" role="tab" aria-selected="${u.vista === k}" class="${u.vista === k ? 'active' : ''}" onclick="setVistaRed('${k}')">${t}</button>`;
  const cab = `<div class="hero ctl-cab"><div class="ctl-cab-top"><h1 class="hero-titulo">Historial de la red</h1>${areaHero()}</div>
    <div class="hero-kpis hred-kpis"><button type="button" class="hero-kpi ${u.solo ? 'elegido' : ''}" aria-pressed="${u.solo}" onclick="soloPendientesRed()"><b>${nd}</b><span>Con pendiente</span></button>${kpi(todos.length, `${nombre[1][0].toUpperCase()}${nombre[1].slice(1)}`)}${kpi(h.casos, 'Casos y reclamos')}</div></div>`;
  const barra = `<div class="inv-vistas" role="tablist">${pest('ds', 'Transformadores')}${pest('al', 'Alimentadores')}</div>
    <div class="ctl-buscar">${ic('buscar')}<input id="hred-buscar" type="text" autocomplete="off" autocapitalize="characters" placeholder="Buscar DS o alimentador" aria-label="Buscar DS o alimentador" value="${esc(u.buscar)}" oninput="buscarRed(this.value)"></div>`;
  const elegido = abierto || (pc && lista[0] ? { tipo: u.vista, k: lista[0].k } : null);
  const n = u.todos ? lista.length : POR_LISTA; const falta = u.vista === 'ds' ? h.sinDS : h.sinAlim;
  const filas = lista.slice(0, n).map(x => fila(x, u.vista, pc && elegido?.tipo === u.vista && elegido.k === x.k)).join('') + (lista.length > n ? `<button type="button" class="inst-prim sec" onclick="verMasRed()">Ver los otros ${lista.length - n}</button>` : '');
  const vacio = `<div class="empty"><i class="empty-icon ic ic-capas"></i><div class="empty-text">${todos.length ? 'Nada coincide con lo que buscas.' : `Todavía no hay casos FT ni reclamos con ${u.vista === 'ds' ? 'transformador (DS)' : 'alimentador'} anotado.`}</div></div>`;
  const pie = falta ? `<p class="cft-nota">${cuantos(falta, 'caso no sale', 'casos no salen')} aquí porque no ${falta === 1 ? 'tiene' : 'tienen'} ${u.vista === 'ds' ? 'el DS' : 'el alimentador'} anotado. ${enlace('Llenar', `irADatosFaltan('${u.vista}')`, `Llenar ${u.vista === 'ds' ? 'los transformadores' : 'los alimentadores'} que faltan`)}</p>` : '';
  const izq = `${barra}<div class="hred-lista">${filas || vacio}</div>${pie}`;
  return `<div class="content cft hred control">${cab}${pc ? `<div class="hred-dos"><div>${izq}</div><div class="hred-ficha">${u.pila.length > 1 || (abierto && u.desde) ? `<div>${enlace('Volver', 'volverRed()', 'Volver a lo anterior')}</div>` : ''}${ficha(elegido)}</div></div>` : izq}</div>`;
}

// ── A. Lista ──
const cifras = x => [x.ft ? pil('roj', `${x.ft} FT`) : '', x.reclamos ? pil('gris', cuantos(x.reclamos, 'reclamo', 'reclamos')) : '', x.temporales ? pil('man', cuantos(x.temporales, 'arreglo temporal', 'arreglos temporales')) : '', !x.debe && x.fondo ? pil('dis', 'Resuelto') : ''].join('');
const faltaDe = x => { const p = [...new Set(x.pendientes.flatMap(c => textos(c.arreglo.pendiente, PENDIENTE)))].filter(t => t !== 'Otro').map((t, i) => (i ? t.toLowerCase() : t)); return p.length ? unir(p) : x.pendientes[0]?.arreglo.nota || x.abiertas[0]?.texto || ''; };
function fila(x, tipo, sel) {
  const sub = tipo === 'ds' ? [x.kva ? `${x.kva} kVA` : '', x.alim ? `alimentador ${x.alim}` : ''].filter(Boolean).join(', ') : x.trafos.length ? cuantos(x.trafos.length, 'transformador con casos', 'transformadores con casos') : 'Casos sin transformador anotado';
  return `<button type="button" class="eqf-caja hred-f ${sel ? 'sel' : ''}" ${sel ? 'aria-current="true"' : ''} onclick="verEnRed('${tipo}', ${jsArg(x.k)})"><span class="hred-f1"><span><b>${esc(x.k)}</b><small>${esc(sub[0]?.toUpperCase() + sub.slice(1) || 'Sin más datos')}</small></span><span class="hred-n"><b>${x.casos.length}</b><small>${x.casos.length === 1 ? 'caso' : 'casos'}</small></span></span>
    <span class="hred-p">${cifras(x)}${tipo === 'al' && x.tapEn ? pil('man', `TAP en ${x.tapEn}`) : ''}</span>${x.debe ? `<span class="hred-debe"><b>Pendiente: ${esc(faltaDe(x))}</b><small>Desde ${mesTexto(x.desde)}</small></span>` : ''}</button>`;
}

const numeros = l => `<div class="eqf-caja hred-k">${l.map(([n, t]) => `<div><b>${n}</b><span>${t}</span></div>`).join('')}</div>`;
const caja = (t, cuerpo, lado = '') => `<section class="eqf-caja"><div class="eqf-t"><span>${t}</span>${lado}</div>${cuerpo}</section>`;
function conocidos(x) {
  const uno = n => `<div class="hred-nota ${n.resuelto ? 'ya' : ''}"><p>${esc(n.texto)}</p><small>${esc(n.por)}, ${fmtDate(n.fecha)}${n.resuelto ? `. Resuelto el ${fmtDate(n.resuelto.fecha)}` : ''}</small><span>${n.resuelto ? enlace('Sigue pendiente', `resolverNotaRed(${jsArg(x.k)}, ${jsArg(n.id)}, false)`) : enlace('Ya se resolvió', `resolverNotaRed(${jsArg(x.k)}, ${jsArg(n.id)}, true)`)}${enlace('Borrar', `borrarNotaRed(${jsArg(x.k)}, ${jsArg(n.id)})`, 'Borrar la nota')}</span></div>`;
  return caja('Problemas conocidos', x.notas.map(uno).join('') || '<p class="cft-nota">Algo que ya se sabe de aquí, aunque no venga de un caso.</p>', enlace('Agregar', `abrirNotaRed(${jsArg(x.k)})`, `Agregar un problema conocido del ${x.k}`));
}

// ── B. Historia del transformador ──
function fichaTrafo(t, h) {
  const al = h.alims.find(a => a.k === t.alim); const vecinos = al ? al.trafos.filter(x => x.k !== t.k).length : 0;
  const pend = t.pendientes.length ? `<div class="hred-alerta"><b>Pendiente desde ${mesTexto(t.pendientes.at(-1).mes)}</b>${t.pendientes.map(c => `<p>${esc([textoPendiente(c.arreglo), c.arreglo.nota].filter(Boolean).map(punto).join(' '))}</p>`).join('')}${t.despues ? `<p>Después ${t.despues === 1 ? 'salió otro caso' : `salieron otros ${t.despues} casos`}.</p>` : ''}${enlace('Ya se resolvió', `resolverTrafoRed(${jsArg(t.k)})`, `Ya se resolvió lo pendiente del ${t.k}`)}</div>` : '';
  return `<div class="cft-tit"><h1>${esc(t.k)}</h1><p>${esc([t.kva ? `${t.kva} kVA` : '', t.alim ? `alimentador ${t.alim}` : 'sin alimentador anotado'].filter(Boolean).join(', '))}</p></div>
    ${numeros([[t.casos.length, t.casos.length === 1 ? 'caso' : 'casos'], [t.ft, 'FT'], [t.reclamos, t.reclamos === 1 ? 'reclamo' : 'reclamos'], [t.usuarios, t.usuarios === 1 ? 'usuario' : 'usuarios']])}${pend}
    ${caja('Qué ha pasado', `<div class="hred-tl">${t.casos.map(evento).join('')}</div>${t.dentro ? `<p class="cft-nota">Además, ${cuantos(t.dentro, 'medición de campaña que no salió FT', 'mediciones de campaña que no salieron FT')}.</p>` : ''}`)}
    ${conocidos(t)}${al ? `<button type="button" class="eqf-caja hred-ir" onclick="verEnRed('al', ${jsArg(al.k)})"><span><b>Alimentador ${esc(al.k)}</b><small>${vecinos ? cuantos(vecinos, 'transformador más con casos', 'transformadores más con casos') : 'Sin otros transformadores con casos'}</small></span>${ic('chevron-right')}</button>` : ''}`;
}
function evento(c) {
  const a = c.arreglo; const conRes = c.feb !== null; const listo = c.ft ? c.listo : conRes; const mal = a?.tipo === 'temporal' && !a.resuelto;
  const tono = a ? (mal ? 'am' : 've') : c.ft ? 'ro' : '';
  const como = c.ft ? 'fuera' : conRes ? 'dentro' : 'sin resultado todavía';
  const estado = a ? (a.tipo === 'fondo' ? pil('dis', 'Resuelto de fondo') : a.resuelto ? pil('dis', 'Ya resuelto') : pil('man', 'Arreglo temporal')) : listo ? '' : pil('cam', c.ft ? 'En proceso' : 'Midiendo');
  const hecho = textos(a?.hecho, HECHO).filter(x => x !== 'Otro').map((x, i) => (i ? x.toLowerCase() : x));
  const partes = a ? [hecho.length ? `Se hizo: ${unir(hecho)}` : '', a.tipo === 'temporal' && textoPendiente(a) ? `Quedó pendiente: ${textoPendiente(a).toLowerCase()}` : '', PORQUE[a.porque] && a.porque !== 'otro' ? `Motivo: ${PORQUE[a.porque].toLowerCase().replace('delsur', 'DELSUR')}` : '', a.nota || '', a.resuelto ? `Resuelto el ${fmtDate(a.resuelto.fecha)}` : ''].filter(Boolean).map(punto).join(' ') : '';
  return `<div class="hred-ev ${tono}"><small>${esc([Mes(c.mes), c.clave === 'reclamo' ? 'reclamo' : 'campaña'].filter(Boolean).join(', '))} ${enlace(c.codigo, irA(c), `Abrir ${c.codigo}`)}</small><b>${esc(c.nombre || (c.nc ? `NC ${c.nc}` : 'Usuario'))}, ${como}${conRes ? `: ${c.feb.toFixed(2)} %` : ''}</b>
    <span class="hred-p">${c.ft ? pil('roj', 'FT') : conRes ? pil('dis', 'DT') : ''}${estado}</span>${partes ? `<p>${esc(partes)}</p>` : ''}${a || listo ? `<span>${enlace(a ? 'Corregir' : 'Anotar qué se resolvió', `abrirArreglo(${jsArg(c.clave)}, ${jsArg(c.id)})`, `${a ? 'Corregir lo anotado en' : 'Anotar qué se resolvió en'} ${c.codigo}`)}${a?.resuelto ? enlace('Sigue pendiente', `reabrirArreglo(${jsArg(c.clave)}, ${jsArg(c.id)})`) : ''}</span>` : ''}</div>`;
}

// ── C. Alimentador ──
const TRI = c => `<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M10 2 19 18H1z" fill="${c}"/></svg>`;
function fichaAlim(a) {
  const prim = a.pendientes.filter(c => c.arreglo.pendiente?.includes('primario')); const n = new Set(prim.map(c => c.ds || c.codigo)).size;
  const tap = a.tapEn >= TAP_VARIOS ? `<div class="cft-av amarillo">${ic('info')}<span>Se reguló el TAP en ${a.tapEn} de ${a.trafos.length} transformadores con casos. Conviene revisar el primario antes de volver a moverlo.</span></div>` : '';
  const pp = n ? `<div class="hred-alerta"><b>Problema en el primario, desde ${mesTexto(prim.at(-1).mes)}</b><p>Quedó anotado como pendiente en ${cuantos(n, 'transformador', 'transformadores')}.</p>${enlace('Ya se corrigió el primario', `resolverPrimarioRed(${jsArg(a.k)})`)}</div>` : '';
  const uno = t => `<button type="button" class="hred-t" onclick="verEnRed('ds', ${jsArg(t.k)})">${TRI(t.debe ? '#dc2626' : t.fondo ? '#15803d' : '#64748b')}<span><b>${esc(t.k)}</b><small>${esc([t.kva ? `${t.kva} kVA` : '', cuantos(t.usuarios, 'usuario', 'usuarios')].filter(Boolean).join(', '))}</small>${t.debe ? `<em>Pendiente: ${esc(faltaDe(t))}</em>` : t.fondo ? '<em class="ve">Resuelto</em>' : ''}</span><span class="hred-n"><b>${t.casos.length}</b><small>${t.casos.length === 1 ? 'caso' : 'casos'}</small></span></button>`;
  return `<div class="cft-tit"><h1>Alimentador ${esc(a.k)}</h1><p>${cuantos(a.trafos.length, 'transformador con casos', 'transformadores con casos')}</p></div>
    ${numeros([[a.casos.length, a.casos.length === 1 ? 'caso' : 'casos'], [a.ft, 'FT'], [a.reclamos, a.reclamos === 1 ? 'reclamo' : 'reclamos'], [a.usuarios, a.usuarios === 1 ? 'usuario' : 'usuarios']])}${pp}${tap}
    ${a.trafos.length ? caja('Transformadores con casos', `<div class="hred-uni">${a.trafos.map(uno).join('')}</div>`) : ''}${a.sinDS.length ? caja('Casos sin transformador anotado', `<div class="hred-tl">${a.sinDS.map(evento).join('')}</div>`) : ''}${conocidos(a)}`;
}

// ── Aviso dentro de un caso (y en la solución del estudio): lo que ya se sabe de su red ──
export function avisoRed(clave, id) {
  const l = casosRed(); const r = avisosRed(l.find(c => c.clave === clave && c.id === id), l, state.notasRed); if (!r) return '';
  const de = (x, tipo) => enlace(x.k, `verEnRed('${tipo}', ${jsArg(x.k)})`, `Ver el historial del ${x.k}`); const T = [];
  if (r.ds) T.push(`<b>El ${de(r.ds, 'ds')} ya tenía pendiente:</b> ${[...r.ds.casos.map(c => esc(punto([textoPendiente(c.arreglo), c.arreglo.nota].filter(Boolean).join('. '))) + ` Desde ${mesTexto(c.mes)}, ${esc(c.codigo)}.`), ...r.ds.notas.map(n => esc(punto(n.texto)))].join(' ')}`);
  if (r.al) { const p = [r.al.casos.length ? `Problema en el primario anotado en ${unir([...new Set(r.al.casos.map(c => esc(c.ds || c.codigo)))])}.` : '', ...r.al.notas.map(n => esc(punto(n.texto))), r.al.tapEn >= TAP_VARIOS ? `Ya se reguló el TAP en otros ${r.al.tapEn} transformadores.` : ''].filter(Boolean); T.push(`<b>Alimentador ${de(r.al, 'al')}:</b> ${p.join(' ')}`); }
  return `<div class="cft-av rojo caso-avisos aviso-red">${ic('alerta')}<span>${T.join('<br>')}</span></div>`;
}

// Dentro del caso, con el trabajo ejecutado: si resolvió el problema o quedó algo pendiente
export function cajaArreglo(x) {
  const a = x.ft?.solucion?.arreglo; const arg = `${jsArg(x.tipo === 'reclamo' ? 'reclamo' : x.clave)}, ${jsArg(x.id)}`;
  if (!a && !x.cerrado && !x.ft?.solucion?.hitos?.ejecutado) return '';
  const cuerpo = a ? `<p class="hred-res"><b>${a.tipo === 'fondo' ? 'Sí, de fondo' : a.resuelto ? 'Quedó pendiente y ya se resolvió' : 'No, es un arreglo temporal'}</b>${[a.tipo === 'temporal' && textoPendiente(a) ? `Quedó pendiente: ${textoPendiente(a).toLowerCase()}` : '', a.nota].filter(Boolean).map(t => esc(punto(t))).join(' ')}</p>` : `<button type="button" class="inst-prim sec" onclick="abrirArreglo(${arg})">Responder</button>`;
  return `<section class="eqf-caja cft-arreglo"><div class="eqf-t"><span>¿El trabajo resolvió el problema?</span>${a ? enlace('Corregir', `abrirArreglo(${arg})`) : ''}</div>${cuerpo}</section>`;
}

// ── Ventanas ──
const ventana = (t, sub, cerrar, cuerpo) => `<div class="modal-overlay"><div class="modal hoja cft" role="dialog" aria-label="${esc(t)}"><div class="modal-head"><div><div class="modal-titulo">${t}</div><div class="page-sub">${esc(sub)}</div></div><button class="modal-cerrar" onclick="${cerrar}" title="Cerrar">✕</button></div><div class="cft-form">${cuerpo}</div></div></div>`;
export function renderArreglo() {
  const f = state.arregloRed; const c = casosRed().find(x => x.clave === f.clave && x.id === f.id);
  const op = (k, t, s) => `<button type="button" class="${f.tipo === k ? 'on' : ''}" aria-pressed="${f.tipo === k}" onclick="setArreglo('tipo', '${k}')"><b>${t}</b><small>${s}</small></button>`;
  const chips = (campo, lista, on) => `<div class="hred-ch">${Object.entries(lista).map(([k, t]) => `<button type="button" class="${on(k) ? 'on' : ''}" aria-pressed="${on(k)}" onclick="setArreglo('${campo}', '${k}')">${t}</button>`).join('')}</div>`; const grupo = (t, h) => `<div class="cft-campo" role="group" aria-label="${t}"><span>${t}</span>${h}</div>`;
  return ventana('¿El trabajo resuelve el problema?', [c?.codigo, c?.ds, c?.alim].filter(Boolean).join(', '), 'cerrarArreglo()', `<div class="hred-op">${op('fondo', 'Sí, de fondo', 'No queda nada pendiente en la red')}${op('temporal', 'No, solo al usuario', 'El problema sigue y puede salir otro caso')}</div>
    ${f.tipo ? grupo('¿Qué se hizo?', chips('hecho', HECHO, k => f.hecho.includes(k))) : ''}${f.tipo === 'temporal' ? grupo('¿Qué quedó pendiente?', chips('pendiente', PENDIENTE, k => f.pendiente.includes(k))) + grupo('¿Por qué no se hizo?', chips('porque', PORQUE, k => f.porque === k)) : ''}
    ${f.tipo ? `<label class="cft-campo"><span>Nota</span><textarea id="arreglo-nota" rows="2" placeholder="Ej. red en #4, conviene #1/0" oninput="setArreglo('nota', this.value)">${esc(f.nota)}</textarea></label>` : ''}<p class="cft-nota">Es un dato interno: no sale en el memo, el MCI ni el cuadro de CPT DELSUR.</p>
    <button type="button" class="inst-prim" ${f.tipo ? '' : 'disabled'} onclick="guardarArreglo()">Guardar</button><button type="button" class="inst-prim sec" onclick="cerrarArreglo()">${f.antes ? 'Cancelar' : 'Después'}</button>`);
}
export function renderNotaRed() {
  const { k, texto } = state.notaRed;
  return ventana('Problema conocido', k, 'cerrarNotaRed()', `<label class="cft-campo"><span>¿Qué problema tiene?</span><textarea id="nota-red" rows="3" placeholder="Ej. baja tensión en horas de carga al final de la línea" oninput="setNotaRed(this.value)">${esc(texto)}</textarea></label><p class="cft-nota">Sale como aviso en los casos nuevos de aquí. Es un dato interno: no va en el memo.</p><button type="button" class="inst-prim" onclick="guardarNotaRed()">Guardar</button><button type="button" class="inst-prim sec" onclick="cerrarNotaRed()">Cancelar</button>`);
}
