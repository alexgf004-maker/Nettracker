// Levantamiento en el celular (elegido por el equipo, "lo de cada poste, a la mano"): el mapa arriba y, abajo, solo lo que
// se usa en cada poste: qué se marca, las acometidas del vano que sigue y "Poste aquí". Lista abre los tramos y postes en
// tabla (y los hallazgos) para revisar antes de irse. Lo que casi no se usa va en el menú ⋯. En la compu: levantamiento.js
import { SIMBOLOS } from '../domain/dibujo.js';
import { distanciaUsuario, acometidasLevantamiento, listaPuntos, listaVanos, metrosDeVano, resumenLevantamiento, simboloPunto, textoTrafos } from '../domain/levantamiento.js';
import { fmtMetros, TIPOS_TRAMO } from '../domain/plano.js';
import { balanceAcometidas, textoAltura, textoEstructuras, TIPOS_ACOMETIDA } from '../domain/red.js';
import { escapeHtml, jsArg } from '../utils.js';
import { controlesVano, hojaHallazgos, hojaMas, hojaPunto, ICONO, mini, muestra, ventanaElegir, volverDeLev } from './levantamiento.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const LISTAS = ['vanos', 'postes', 'hallazgos'];

export function levantamientoMovil(l, u) {
  const vanos = listaVanos(l); const puntos = listaPuntos(l); const r = resumenLevantamiento(l);
  const actual = u.actual && l.puntos?.[u.actual]; const sel = u.sel && l.puntos?.[u.sel] ? { id: u.sel, ...l.puntos[u.sel] } : null;
  const hoja = LISTAS.includes(u.hoja) || u.hoja === 'mas' ? u.hoja : sel ? 'punto' : 'marcar';
  const item = (t, accion, icono, extra = '') => `<button type="button" onclick="${accion}" ${extra}>${ICONO[icono] || ic(icono)}<span>${t}</span></button>`;
  const menu = `<details class="lev-menu menu-sale"><summary class="lev-top-btn" aria-label="Más opciones" title="Más opciones">⋯</summary><div class="lev-menu-lista">
      ${puntos.length ? item('Quitar el último punto', 'deshacerUltimoLev()', 'deshacer', 'aria-label="Quitar el último"') : ''}
      ${vanos.length ? item(u.distancias === false ? 'Mostrar distancias' : 'Ocultar distancias', `setLev('distancias', ${u.distancias === false})`, 'ojo') : ''}
      ${vanos.length ? item('Pasar a Dibujar', 'pasarADibujarLev()', 'editar') + item('KML para Google Earth', 'descargarKmlLev()', 'descargar') : ''}
      ${item('Nombre, mapa y eliminar', "setHojaLev('mas')", 'sliders')}</div></details>`;
  const satelite = u.fondo === 'satelite';
  let html = `<div class="lev-app lev-movil ${hoja === 'marcar' ? '' : 'hoja-abierta'} ${u.hojaMin ? 'hoja-min' : ''}">
    <div class="lev-top"><button class="lev-top-btn" aria-label="${esc(volverDeLev())}" onclick="cerrarLevantamiento()">${ICONO.atras}</button>
      <div class="lev-top-nombre"><b>${esc(l.nombre)}</b><small>${r.puntos} ${r.puntos === 1 ? 'punto' : 'puntos'}, ${r.vanos} ${r.vanos === 1 ? 'vano' : 'vanos'}${r.vanos ? `, ${fmtMetros(r.metros)}` : ''}</small></div>
      <button type="button" id="lev-gps" class="tg gris" onclick="avisoGPS()">Buscando GPS…</button>${menu}</div>
    <div class="lev-cuerpo"><div class="lev-mapa-caja"><div id="lev-mapa" class="lev-mapa"></div>
      <div class="lev-mapa-ctrl"><button class="lev-cuadro ${satelite ? 'activo' : ''}" aria-label="${satelite ? 'Ver calles' : 'Ver satélite'}" onclick="setLev('fondo', ${satelite ? "'calles'" : "'satelite'"})">${ic('capas')}</button>
        <button id="lev-seguir" class="lev-cuadro ${u.seguir ? 'activo' : ''}" aria-label="Seguir mi ubicación" onclick="setLev('seguir', !this.classList.contains('activo'))">${ICONO.seguir}</button></div>
      ${u.movida && l.puntos?.[u.movida.id] ? `<div class="lev-aviso alert-banner alert-yellow">${esc(u.movida.nombre || 'Punto')} movido. <button class="b b-l" onclick="deshacerMovidaLev()">Deshacer</button></div>` : ''}
      ${u.unirDesde ? `<div class="lev-aviso alert-banner alert-yellow">Toca el punto con el que se une ${esc(l.puntos?.[u.unirDesde]?.nombre || '')}. <button class="b b-l" onclick="setLev('unirDesde', null)">Cancelar</button></div>` : ''}</div>`;
  html += `<section class="lev-hoja" aria-label="Controles del levantamiento">${hoja === 'marcar' ? `<div class="lev-hoja-cuerpo" data-hoja="marcar">${marcar(l, u, vanos, actual)}</div>`
    : `<button class="lev-asa" aria-label="${u.hojaMin ? 'Subir la hoja' : 'Bajar la hoja'}" onclick="setLev('hojaMin', ${!u.hojaMin})"><i></i></button>
      <div class="lev-hoja-cab">${LISTAS.includes(hoja) ? `<div class="lev-hoja-tabs" role="tablist">${[['vanos', `Tramos <small>${vanos.length}</small>`], ['postes', `Puntos <small>${puntos.length}</small>`], ['hallazgos', 'Hallazgos']].map(([k, t]) => `<button role="tab" class="lev-tab ${hoja === k ? 'activo' : ''}" aria-selected="${hoja === k}" onclick="setHojaLev(${jsArg(k)})">${t}</button>`).join('')}</div>` : hoja === 'mas' ? '<b>Datos del levantamiento</b>' : `${mini(simboloPunto(sel), 26)}<b>${esc(sel.nombre || 'Punto')}<small>${esc(SIMBOLOS[sel.tipo]?.nombre || '')}</small></b>`}
        <button class="lev-hoja-x" aria-label="Cerrar" onclick="setHojaLev('marcar')">${ic('x')}</button></div>
      <div class="lev-hoja-cuerpo" data-hoja="${hoja}${hoja === 'punto' ? u.sel : ''}" onscroll="guardarScrollLev(this)">${{ vanos: () => tablaVanos(l, u, vanos), postes: () => tablaPuntos(puntos), hallazgos: () => hojaHallazgos(l), mas: () => hojaMas(l, u, true), punto: () => hojaPunto(sel) }[hoja]()}</div>`}</section>`;
  return html + '</div>' + ventanaElegir(l, u, sel, vanos, actual) + '</div>';
}

// Lo de cada poste: qué se marca, las acometidas y el botón grande
function marcar(l, u, vanos, actual) {
  const elige = (que, abrir, dibujo, valor) => `<button type="button" class="lev-elige" aria-label="${que}" onclick="abrirPickerLev(${jsArg(abrir)})">${dibujo}<span>${esc(valor)}</span>${ic('chevron-down')}</button>`;
  const gps = u.modo === 'gps'; const une = actual && u.unir;
  return `<div class="lev-eliges">${elige('Tipo de punto', 'tipoPunto', mini(u.tipo, 17), (SIMBOLOS[u.tipo]?.nombre || '').replace(/^Transformador/, 'Trafo'))}${elige('Tipo de vano', 'tipoVano', u.unir ? muestra(u.tramo) : '', u.unir ? (TIPOS_TRAMO[u.tramo]?.nombre || '').replace(/ existente$/, '') : 'Sin unir')}
      <button type="button" class="lev-elige lev-ver-lista" onclick="setHojaLev('vanos')" ${Object.keys(l.puntos || {}).length ? '' : 'disabled'}>Lista</button></div>
    ${acometidas(l, u, vanos, actual)}
    <div class="lev-marca">${gps ? `<button type="button" class="b b-p lev-aqui" onclick="marcarAqui()">${ic('map-pin')} Poste aquí</button>` : '<div class="lev-aqui lev-aqui-toca">Toca el mapa donde está el punto</div>'}
      <button type="button" class="lev-modo" aria-label="${gps ? 'Tocando el mapa' : 'Marcar con GPS'}" onclick="setLev('modo', ${gps ? "'tocar'" : "'gps'"})">${gps ? ic('mapa') : ICONO.seguir}<small>${gps ? 'En el mapa' : 'Con GPS'}</small></button></div>
    <div class="lev-accion page-sub">${une ? `Se une a ${esc(actual.nombre)}.` : actual ? 'No se une al anterior.' : vanos.length ? 'Queda suelto. Para seguir la red, toca un poste.' : 'Párate junto al primer poste.'}</div>`;
}

function acometidas(l, u, vanos, actual) {
  if (!actual && !vanos.length) return '';
  const nombre = id => esc(l.puntos?.[id]?.nombre || '?'); const elegido = u.vanoAcom && l.vanos?.[u.vanoAcom] ? u.vanoAcom : '';
  const cuenta = elegido ? l.vanos[elegido].acom || {} : l.pendiente?.desde === u.actual ? l.pendiente : {}; const b = balanceAcometidas(acometidasLevantamiento(l));
  const donde = elegido ? `Vano ${nombre(l.vanos[elegido].a)} – ${nombre(l.vanos[elegido].b)}` : actual ? `Próximo vano desde ${esc(actual.nombre)}` : 'Elige el vano';
  return `<div class="lev-acom"><div class="lev-acom-cab"><span>Acometidas</span><button type="button" class="eqf-link" id="lev-acom-vano" aria-label="Vano donde se cuentan" onclick="abrirPickerLev('vanoAcom')">${donde}${ic('chevron-down')}</button></div>
    <div class="lev-acom-botones">${TIPOS_ACOMETIDA.map(x => { const n = Number(cuenta[x.k]) || 0; return `<div class="lev-cuenta"><button type="button" class="lev-cuenta-menos" aria-label="Restar acometida ${x.nombre}" onclick="sumarAcometidaLev(${jsArg(x.k)}, -1)" ${n ? '' : 'disabled'}>−</button><button type="button" class="lev-cuenta-mas" aria-label="Sumar acometida ${x.nombre}" onclick="sumarAcometidaLev(${jsArg(x.k)}, 1)"><span><b id="lev-acom-${x.k}">${n}</b><small>${x.nombre}</small></span><i>+</i></button></div>`; }).join('')}</div>
    ${b.total ? `<div class="lev-acom-total"><span>Total: fase A ${b.faseA} · fase B ${b.faseB}</span><span class="${b.dif ? 'lev-acom-dif' : 'lev-acom-ok'}">${b.mayor ? `Diferencia ${b.dif} (más en ${b.mayor})` : 'Balanceadas'}</span></div>` : ''}</div>`;
}

// ── Lista ── (un renglón por tramo; al tocarlo se abre ahí mismo para llenarlo)
const falta = t => `<i class="lev-falta">${t}</i>`;
const total = a => (Number(a?.a) || 0) + (Number(a?.b) || 0) + (Number(a?.d) || 0);
// Del usuario a su transformador por la red (lo primero que pide el memo)
export function distanciaHTML(l) { const q = distanciaUsuario(l); return q ? `<div class="lev-dist-usuario"><b>${fmtMetros(q.metros)}</b><span>del usuario a ${esc(q.trafo.referencia || 'su transformador')} por la red</span></div>` : ''; }
function tablaVanos(l, u, vanos) {
  if (!vanos.length) return '<div class="page-sub">Todavía no hay vanos: marca dos postes seguidos.</div>';
  return `${distanciaHTML(l)}<div class="lev-tabla"><div class="lev-tr lev-th"><span>Tramo</span><span>Metros</span><span>Conductor</span><span>Acomet.</span></div>${vanos.map(v => {
    const m = metrosDeVano(l, v); const abierto = u.vanoAbierto === v.id; const n = total(v.acom);
    return `<div class="lev-vano ${abierto ? 'on' : ''}"><button type="button" class="lev-tr" aria-expanded="${abierto}" onclick="abrirVanoLev(${jsArg(v.id)})"><b>${muestra(v.tramo)}${esc(l.puntos?.[v.a]?.nombre || '?')} – ${esc(l.puntos?.[v.b]?.nombre || '?')}</b><span class="${m.origen === 'medido' ? 'lev-medido' : ''}">${m.metros === null ? '' : m.metros.toFixed(1)}</span><span>${esc([v.calibre, v.conductor].filter(Boolean).join(' ')) || falta('Falta')}</span><span>${n || ''}</span></button>${abierto ? `<div class="lev-vano-abierto">${controlesVano(l, v)}</div>` : ''}</div>`;
  }).join('')}</div><div class="page-sub">En verde, los metros medidos a mano; los demás son del GPS (3 a 10 m de precisión).</div>`;
}
function tablaPuntos(puntos) {
  if (!puntos.length) return '<div class="page-sub">Todavía no hay puntos.</div>';
  return `<div class="lev-tabla lev-tabla-p"><div class="lev-tr lev-th"><span>Punto</span><span>Altura</span><span>Estructura</span><span></span></div>${puntos.map(p => {
    const poste = ['poste', 'poste_nuevo', 'trafo', 'trafo_nuevo', 'banco'].includes(p.tipo || 'poste'); const extra = [p.referencia, textoTrafos(p.trafos), p.nota].filter(Boolean).join(', ');
    return `<button type="button" class="lev-tr" onclick="verPuntoLev(${jsArg(p.id)})"><b>${mini(p.tipo, 14)}${esc(p.nombre || 'Punto')}</b><span>${p.altura ? esc(textoAltura(p.altura)) : poste ? falta('Falta') : ''}</span><span>${p.estructuras?.length ? esc(textoEstructuras(p.estructuras).replace(/ \/ /g, ', ')) : poste ? falta('Falta') : esc(SIMBOLOS[p.tipo]?.nombre || '')}${extra ? `<small>${esc(extra)}</small>` : ''}</span><span>${ic('chevron-right')}</span></button>`;
  }).join('')}</div>`;
}
