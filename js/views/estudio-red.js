// "Del transformador al usuario" (elegido por el equipo, propuesta B), en el paso Comparar del estudio: la red del
// levantamiento del caso, con el calibre, los metros y el voltaje que se pierde en cada tramo, contra lo medido.
import { levantamientosDelCaso } from '../actions/levantamiento-caso.js';
import { CALIBRES_CAIDA, caidaCalibre, calibreQueAlcanza } from '../domain/caida-calibre.js';
import { NOMINAL_BT } from '../domain/estudio-bt.js';
import { CONECTORES, NORMA_BAJADAS, revisarBajadas } from '../domain/inspeccion-red.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { fmt } from './grafica-tiempo.js';
import { render } from './render.js';

const ANGOSTO = window.matchMedia('(max-width: 700px)'); ANGOSTO.addEventListener?.('change', () => { if (state.estudio?.paso === 'comparar') render(); });
const esc = s => escapeHtml(s ?? ''); const n1 = x => fmt(x, 1); const ic = i => `<i class="ic ic-${i}"></i>`; const m0 = x => `${fmt(x, 0)} m`;
const boton = (t, accion, sec = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" onclick="${accion}">${t}</button>`;
const link = (t, accion, nombre) => `<button type="button" class="eqf-link" aria-label="${esc(nombre)}" onclick="${accion}">${t}</button>`;
const caja = (cuerpo, lado = '') => `<section class="eqf-caja est-red"><div class="eqf-t"><span>Del transformador al usuario</span>${lado}</div>${cuerpo}</section>`;
const aviso = (t, color) => `<div class="cft-av ${color}">${ic(color === 'verde' ? 'check' : 'alerta')}<span>${t}</span></div>`;
const nota = t => `<p class="cft-nota">${t}</p>`;
const opcion = (v, t, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
const datos = l => [l.referencia, l.creado ? `${fmtDate(l.creado.fecha)}, ${l.creado.por || ''}`.replace(/, $/, '') : ''].filter(Boolean).join(' · ');

export function redDelEstudio(c) {
  const x = c.ctx.red; if (!x?.l) return elegir(x, c.ctx.dibujo?.bajadas, c.trafos[0]);
  const { l, camino } = x; const u = c.usuario; const trafo = c.trafos[0];
  const ver = `<div class="pc-dib"><div><b>${esc(l.nombre)}</b><small>${esc(datos(l))}</small></div>${link('Cambiar', "elegirLevantamientoCaso('')", 'Usar otro levantamiento')}</div>`;
  const lado = link('Abrir', `levantarRedCaso(${jsArg(x.id)})`, 'Abrir el levantamiento');
  const cual = (campo, texto, lista, sel) => (lista.length ? `<label class="cft-campo"><span>${texto}</span><select id="red-${campo}" onchange="puntoRedCaso('${campo}', this.value)">${sel ? '' : '<option value="">Elige</option>'}${lista.map(p => opcion(p.id, p.nombre || 'Sin nombre', sel)).join('')}</select></label>` : '');
  const elige = [camino.trafos.length > 1 ? cual('trafo', 'Transformador del caso', camino.trafos, camino.trafo?.id) : '', camino.usuarios.length > 1 || (!camino.usuarios.length && camino.puntos.length) ? cual('usuario', camino.usuarios.length ? 'Usuario del caso' : 'Dónde está el usuario', camino.usuarios.length ? camino.usuarios : camino.puntos, camino.usuario?.id) : ''].filter(Boolean);
  const eliges = elige.length ? `<div class="cft-par red-elige">${elige.join('')}</div>` : '';
  if (camino.motivo) return caja(ver + eliges + aviso({ vacio: 'El levantamiento todavía no tiene puntos.', trafo: 'En el levantamiento falta el transformador: marca el poste donde está y ponle sus kVA.', usuario: 'En el levantamiento falta el usuario: márcalo o elige arriba el poste que lo alimenta.', red: 'El usuario y el transformador no están unidos por la red BT: revisa los vanos del levantamiento.' }[camino.motivo], 'amarillo') + `<div class="pc-acc">${boton('Completar el levantamiento', `levantarRedCaso(${jsArg(x.id)})`)}</div>`, lado);
  const con = state.estudio.ver?.conCal || '#1/0'; const r = caidaCalibre(camino, trafo, u, { nominal: NOMINAL_BT, con });
  const inf = NOMINAL_BT * (1 - (u?.analisis?.tol ?? 0.07));
  return caja(ver + eliges + dibujo(r, camino, x.id, inf) + numeros(r, camino, x.id, con, inf, { trafo, u, alcanza: calibreQueAlcanza(camino, trafo, u, { nominal: NOMINAL_BT, inf }) }) + bajadas(camino.trafo, trafo, c.ctx.dibujo?.bajadas, x.id) + (r.notas.length ? `<div class="red-notas">${r.notas.map(t => nota(esc(t))).join('')}</div>` : ''), lado);
}

// Todavía sin levantamiento: hacerlo o usar uno del equipo
function elegir(x, dib, trafo) {
  const lista = levantamientosDelCaso(); const suyos = lista.filter(l => l.delCaso).slice(0, 3);
  return caja(`${x ? aviso('El levantamiento de este caso ya no está guardado.', 'amarillo') : nota('Con los metros y el calibre vistos en campo se ve en qué tramo se pierde el voltaje y cuánto se debe al calibre.')}
    ${suyos.map(l => `<div class="pc-dib"><div><b>${esc(l.nombre)}</b><small>${esc(datos(l))}</small></div>${boton('Usar este', `elegirLevantamientoCaso(${jsArg(l.id)})`)}</div>`).join('')}
    <div class="pc-acc">${boton(`${ic('plus')} Levantar la red`, 'levantarRedCaso()', suyos.length > 0)}${lista.length ? `<div class="pc-otro"><select id="red-levantamiento" aria-label="Usar un levantamiento ya hecho" onchange="elegirLevantamientoCaso(this.value)"><option value="">Usar uno ya hecho</option>${lista.map(l => opcion(l.id, [l.nombre, l.referencia].filter(Boolean).join(', '), '')).join('')}</select></div>` : ''}</div>${dib ? bajadas({}, trafo, dib) : ''}`);
}

// El camino: cada tramo con su grosor según el calibre. Angosto o con muchos vanos, hacia abajo (css, .red-cam)
const GROSOR = { '#6': 3, '#4': 4, '#2': 8, '#1/0': 12, '#2/0': 14, '#3/0': 16 }; const COLOR = { '#6': '#991b1b', '#4': '#b91c1c', '#2': '#b45309' };
function dibujo(r, camino, id, inf) {
  const T = r.tramos; const min = (camino.metros / T.length) * 0.75; const volt = v => (v === null || v === undefined ? '' : `<b class="${v < inf ? 'mal' : ''}">${n1(v)}</b>`);
  const nodo = (nombre, v, clase = '') => `<span class="red-nodo ${clase}"><small>${esc(nombre)}</small>${volt(v)}</span>`;
  const tramo = (t, i) => {
    const mal = ['#4', '#6'].includes(t.cal); const falta = !t.cal && !t.acometida;
    const dice = `${t.a} a ${t.b}: ${t.cal || 'sin calibre'}, ${Math.round(t.metros)} metros${t.caida === null ? '' : `, se pierden ${n1(t.caida)} voltios`}${t.origen === 'sistema' ? ', calibre del sistema' : ''}. Abrir en el levantamiento`;
    return `<li style="--w:${Math.max(t.metros, min).toFixed(1)};--g:${GROSOR[t.cal] || 3}px;--c:${COLOR[t.cal] || (t.cal ? '#64748b' : '#a3afbf')}" class="${t.cal ? '' : 'sin'}">${nodo(t.a, i ? T[i - 1].v : r.v0, i ? '' : 'trafo')}<i class="red-linea"></i>
      <button type="button" class="red-tramo" aria-label="${esc(dice)}" onclick="levantarRedCaso(${jsArg(id)}, ${jsArg(t.id)})"><b>${t.cal ? esc(t.cal) : t.acometida ? 'Acometida' : 'Falta'}</b><small>${m0(t.metros)}</small>${t.caida !== null ? `<em class="${mal ? 'mal' : ''}">−${n1(t.caida)} V</em>` : ''}${falta ? '<em class="ojo">Sin calibre</em>' : t.origen === 'sistema' ? '<em class="ojo">Del sistema</em>' : ''}${t.visto.length ? `<small class="red-visto">${esc(t.visto.join(', '))}</small>` : ''}</button></li>`;
  };
  return `<ol class="red-cam ${T.length > 8 || ANGOSTO.matches ? 'baja' : ''}">${T.map(tramo).join('')}<li class="fin">${nodo('Usuario', T.at(-1)?.v ?? null, 'usuario')}</li></ol>
    ${r.calc !== null ? `<p class="cft-nota red-pie">Voltaje calculado en cada poste con ${n1(r.i)} A ${r.fase ? `en la fase ${r.fase}` : 'por fase'} en el transformador, en su hora de más carga.</p>` : ''}`;
}

// Calibre recomendado para la red, solo por la caída de voltaje
function recomienda({ corrige, cal, con, metros, queda }) {
  const antes = corrige ? 'corrigiendo antes lo que falta por explicar' : '';
  if (cal === null) return aviso(`<b>Aquí no hace falta cambiar el calibre.</b> Corrigiendo lo que falta por explicar el usuario quedaría cerca de ${n1(queda)} V, sobre el mínimo.`, 'azul');
  if (cal) return aviso(`<b>Calibre recomendado para la red: ${esc(cal)}, en ${m0(metros)}.</b> Es el más delgado con el que el usuario llega al mínimo${antes ? `, ${antes}` : ''}: quedaría cerca de ${n1(queda)} V. Solo toma en cuenta la caída de voltaje.`, 'azul');
  return aviso(`<b>Con cambiar el calibre no alcanza.</b> Ni con ${esc(con)}${antes ? `, y ${antes},` : ''} se llega al mínimo: quedaría cerca de ${n1(queda)} V. Hay que acercar el transformador o seccionar la red.`, 'amarillo');
}
const juntar = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} y ${a.at(-1)}`);
function numeros(r, camino, id, con, inf, { trafo, u, alcanza }) {
  let h = '';
  if (r.sinCal.length) h += aviso(`<b>Falta el calibre de ${esc(juntar(r.sinCal.map(t => `${t.a} a ${t.b}`)))}.</b> Con eso se calcula cuánto se pierde.`, 'amarillo');
  if (r.sistema.length) h += aviso(`El calibre de ${esc(juntar(r.sistema.map(t => `${t.a} a ${t.b}`)))} es el del sistema: falta verificarlo en campo.`, 'amarillo');
  if (r.calc === null) return h + (r.i === null ? nota(trafo?.analisis ? 'El TXT del transformador no trae corriente: no se puede calcular la caída.' : 'Con el TXT del transformador sale cuánto se pierde en cada tramo.') : '');
  if (r.medida !== null && r.medida < 0) h += aviso(`<b>En esa hora el usuario midió ${n1(-r.medida)} V más que el transformador.</b> Revisa que las dos mediciones sean de la misma red y la misma fase.`, 'amarillo');
  else if (r.medida !== null) {
    h += `<div class="red-cif"><div><small>Se midió</small><b>${n1(r.medida)} V</b><span>de caída en la hora de más carga</span></div><div><small>El calibre explica</small><b>${r.maximo ? 'hasta ' : ''}${n1(r.calc)} V</b><span>en ${m0(camino.metros)} de red</span></div><div class="${r.estado === 'falta' ? 'ojo' : ''}"><small>${r.resto < 0 ? 'De más' : 'Sin explicar'}</small><b>${n1(Math.abs(r.resto))} V</b><span>${{ falta: 'empalmes, conectores o calibre mal anotado', sobra: 'el cálculo da más que lo medido', tope: 'faltan las acometidas para repartir la carga', explica: 'dentro de lo que se espera' }[r.estado]}</span></div></div>`;
  } else h += nota(u?.analisis ? `El calibre explica ${r.maximo ? 'hasta ' : ''}${n1(r.calc)} V. La medición del usuario no coincide en el tiempo con la del transformador: no se puede comparar.` : `El calibre explica ${r.maximo ? 'hasta ' : ''}${n1(r.calc)} V. Con el TXT del usuario se compara con lo medido.`);
  // Lo que se cambiaría (lo más delgado que el calibre a probar) o, si ya todo es de ese calibre, donde más se pierde
  const k = r.cambio; const p = r.peor;
  if ((k?.caida ?? 0) >= 0.5 || p?.caida >= 1) {
    h += k ? aviso(`<b>${k.seguido ? `De ${esc(k.desde)} a ${esc(k.hasta)} hay` : 'En total hay'} ${m0(k.metros)} en ${esc(juntar(k.calibres))} y ahí se pierden ${n1(k.caida)} V.</b> Con ${esc(con)} en ese tramo el usuario quedaría cerca de ${n1(k.queda)} V${k.todo ? `; corrigiendo también lo que falta por explicar, ${n1(k.todo)} V` : ''}. El mínimo es ${n1(inf)} V.`, k.hoy < inf ? 'rojo' : 'amarillo')
      : aviso(`<b>Donde más se pierde es de ${esc(p.desde)} a ${esc(p.hasta)}: ${n1(p.caida)} V en ${m0(p.metros)} ${p.acometida ? 'de acometida ' : ''}de ${esc(p.cal)}.</b> No hay tramos más delgados que ${esc(con)}.`, 'amarillo');
    h += `<div class="red-con"><small>Probar con</small><div class="memo-cont-g">${CALIBRES_CAIDA.filter(c => !['#6', '#4'].includes(c)).map(c => `<button type="button" class="memo-chip ${c === con ? 'on' : ''}" aria-pressed="${c === con}" onclick="verEstudio('conCal', ${jsArg(c)})">${c}</button>`).join('')}</div></div>`;
  }
  if (r.estado === 'falta') { const visto = r.tramos.filter(t => t.visto.length); h += aviso(`<b>Faltan ${n1(r.resto)} V por explicar.</b> ${visto.length ? `En campo se anotó: ${esc(juntar(visto.map(t => `${t.visto.join(', ')} de ${t.a} a ${t.b}`)))}. Conviene revisarlo primero.` : 'Puede haber empalmes malos, conectores flojos o un calibre mal anotado: conviene revisarlo en campo.'}`, 'amarillo'); }
  if (r.estado === 'sobra') h += aviso(`<b>El cálculo da ${n1(-r.resto)} V más que lo medido.</b> Revisa los calibres, los metros y las acometidas contadas.`, 'amarillo');
  if (alcanza) h += recomienda(alcanza);
  if (r.estado === 'explica' && r.medida >= 1) h += aviso('<b>El calibre y los metros explican la caída medida.</b>', 'verde');
  return h;
}

// Por las bajadas pasa toda la corriente del transformador: se comparan con lo que pide SIGET según los kVA (los del
// levantamiento o, si no están, los del punto medido)
function bajadas(p, trafo, dib, id = '') {
  // Si no se anotaron en el levantamiento, valen las del dibujo del caso (si es el mismo transformador)
  const num = s => (String(s || '').match(/\d{4,}/) || [''])[0]; const esta = p.inspTrafo?.bajadasCal; const suyo = !esta && dib && (!num(dib.referencia) || !num(p.referencia) || num(dib.referencia) === num(p.referencia));
  const t = suyo ? { ...p.inspTrafo, ...dib } : p.inspTrafo || {}; const a = trafo?.analisis; const I = Object.values(a?.I || {}).map(x => x.max).filter(x => x !== null && x !== undefined);
  const que0 = [t.bajadasMat, t.bajadasCal].filter(Boolean).join(' ');
  const que = [que0, t.conectores ? `conectores ${(CONECTORES.find(([k]) => k === t.conectores) || ['', ''])[1].toLowerCase()}` : '', t.marcas?.bajadaForro ? 'forro dañado' : ''].filter(Boolean).join(', ');
  const corriente = I.length ? ` Pasan hasta ${n1(Math.max(...I))} A${a.iNominal ? ` (nominal ${n1(a.iNominal)} A)` : ''}.` : '';
  const kva = p.trafos?.some(Boolean) ? p.trafos : suyo && dib.trafos.length ? dib.trafos : [trafo?.kva]; const b = Number(trafo?.fases) === 3 ? null : revisarBajadas(t, kva); const pide = b && `cobre ${b.cal}`;
  const norma = !b ? '' : { delgado: aviso(`<b>Tiene ${esc(que0)} y para ${b.kva} kVA debe llevar ${pide}.</b> ${NORMA_BAJADAS}.`, 'rojo'), otro: aviso(`<b>Son de ${esc(que0)} y para ${b.kva} kVA van de ${pide}.</b> ${NORMA_BAJADAS}.`, 'rojo'), cumple: aviso(`<b>Cumplen${b.asume ? ' si son de cobre' : ''}: para ${b.kva} kVA se pide ${pide}.</b> ${NORMA_BAJADAS}.`, 'verde') }[b.estado] || nota(`Para ${b.kva} kVA debe llevar ${pide} (${NORMA_BAJADAS}).`);
  return `<div class="red-baj"><small>Bajadas del transformador</small><p>${que ? `<b>${esc(que)}.</b>` : ''}${suyo ? ' Según el dibujo.' : ''}${t.bajadasCal ? '' : ` <b class="falta">Falta anotar el calibre.</b> ${id && p.id ? link('Anotarlo', `levantarRedCaso(${jsArg(id)}, '', ${jsArg(p.id)})`, 'Anotar las bajadas en el levantamiento') : ''}`}${corriente}</p>${norma}</div>`;
}
