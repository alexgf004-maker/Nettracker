// Pestaña Levantamiento (Herramientas): levantamientos de red en campo con GPS, guardados en la base para el equipo.
import { SIMBOLOS } from '../domain/dibujo.js';
import { acometidasLevantamiento, KVA_TRAFO, listaPuntos, listaVanos, metrosDeVano, nuevaPantallaLev, resumenLevantamiento, simboloPunto, textoTrafos, TIPOS_PUNTO } from '../domain/levantamiento.js';
import { fmtMetros, TIPOS_TRAMO } from '../domain/plano.js';
import { balanceAcometidas, CALIBRES, grupoEstructurasDe, textoAcometidas, textoAltura, textoEstructuras, TIPOS_ACOMETIDA, TIPOS_CONDUCTOR } from '../domain/red.js';
import { CALIBRES_BAJADA, CALIBRES_INSP, CONECTORES, DISPOSICION, ESTADO_VANO, hallazgosLevantamiento, MARCAS_POSTE, MARCAS_TRAFO, MARCAS_VANO, MATERIAL_POSTE, MATERIALES_INSP, NORMA_BAJADAS, normaBajadas, resumenInspVano, TAP_INSP, textoTap, TIERRA } from '../domain/inspeccion-red.js';
import { UNIDADES_TRAFO } from '../domain/obras.js';
import { state } from '../state.js';
import { controlesConductor, fila as filaC, lista as listaC, listaBajadas, normaTrafo, posteCompacto, selectorAltura, selectorEstructuras } from './dibujo.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { heroSeccion } from './componentes.js';
import { casoDelLevantamiento, casosParaLevantar } from '../actions/levantamiento-caso.js';
import { distanciaHTML, levantamientoMovil } from './levantamiento-movil.js';

const esc = s => escapeHtml(s ?? '');
const textoFase = f => ({ A: 'Fase A', B: 'Fase B', 'A y B': '240 V (A y B)' }[f] || f);
export const mini = (k, t = 20) => { const s = SIMBOLOS[k] || SIMBOLOS.poste; const c = s.color || 'currentColor'; return `<svg viewBox="-2 -2 64 64" width="${t}" height="${t}" color="${c}" stroke="${c}" stroke-width="4" fill="none">${s.svg}</svg>`; };
// En la compu (panel a la derecha) los datos se editan ahí mismo con listas y campos, como en Dibujar;
// en el celular siguen las filas que abren una ventana con botones grandes de un toque
export const enCompu = () => !!window.matchMedia?.('(min-width: 901px)').matches;
export const muestra = k => { const t = TIPOS_TRAMO[k]; return `<svg viewBox="0 0 30 10" width="30" height="10"><line x1="2" y1="5" x2="28" y2="5" stroke="${t.color}" stroke-width="${4 * t.ancho}" stroke-linecap="round" ${t.dash ? `stroke-dasharray="${t.dash.split(' ').map(v => v * 4).join(' ')}"` : ''}/></svg>`; };

export function renderLevantamientos() {
  const l = state.levId ? state.levantamientos?.[state.levId] : null;
  if (state.levId && l) return renderDetalle(state.levId, l);
  // Recién creado: el dato llega de la base en un momento
  if (state.levId && !l) return '<div class="content"><div class="empty"><div class="empty-text">Abriendo el levantamiento…</div><button class="b b-l" onclick="cerrarLevantamiento()">Volver</button></div></div>';
  const lista = Object.entries(state.levantamientos || {}).map(([id, x]) => ({ id, ...x })).sort((a, b) => String(b.creado?.fecha || '').localeCompare(String(a.creado?.fecha || '')));
  let html = '<div class="content">';
  html += heroSeccion({
    titulo: 'Levantamiento',
    sub: 'Marca cada poste donde estás parado: la app traza los vanos y mide. Después pasa a Dibujar o a Google Earth.',
  });
  html += `<div class="bloque"><div class="bloque-head"><div class="bloque-titulo">Nuevo levantamiento</div></div>
    <div class="form-analisis"><div class="field"><label>Nombre</label><input id="lev-nombre" placeholder="Ej. Barrio San José, 5a calle oriente"></div>
    <div class="field"><label for="lev-referencia">Caso o referencia (opcional)</label><input id="lev-referencia" list="lev-casos" autocomplete="off" placeholder="Código del caso, WO, NC…">${casosBT()}</div></div>
    <button class="b b-p" onclick="crearLevantamiento()"><i class="ic ic-plus"></i> Empezar levantamiento</button></div>`;
  if (!lista.length) return html + '<div class="empty"><div class="empty-text">Todavía no hay levantamientos.</div></div></div>';
  html += `<div class="list">${lista.map(x => {
    const r = resumenLevantamiento(x);
    return `<div class="camp-card lev-card" onclick="abrirLevantamiento(${jsArg(x.id)})"><div class="camp-card-cuerpo">
      <div class="exp-nombre">${esc(x.nombre)}</div><div class="exp-sub">${esc([x.referencia, x.creado ? `${fmtDate(x.creado.fecha)} · ${x.creado.por}` : ''].filter(Boolean).join(' · '))}</div>
      <div class="tags" style="margin-top:8px"><span class="tg gris">${r.puntos} ${r.puntos === 1 ? 'punto' : 'puntos'}</span><span class="tg gris">${r.vanos} ${r.vanos === 1 ? 'vano' : 'vanos'}</span>${r.vanos ? `<span class="tg gris">${fmtMetros(r.metros)}</span>` : ''}</div></div></div>`;
  }).join('')}</div>`;
  return html + '</div>';
}

// Pantalla del levantamiento pensada para el celular: el mapa en toda la pantalla con "Poste aquí" encima y una hoja
// abajo con pestañas (Marcar siempre a la vista; Punto, Vanos y Más se abren). En la compu la hoja es un panel a la derecha.
export const ICONO = {
  atras: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  deshacer: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/></svg>',
  seguir: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>',
};
function renderDetalle(id, l) {
  state.lev ??= nuevaPantallaLev();
  const u = state.lev;
  if (!enCompu()) return levantamientoMovil(l, u);
  const puntos = listaPuntos(l); const vanos = listaVanos(l);
  const actual = u.actual && l.puntos?.[u.actual];
  const sel = u.sel && l.puntos?.[u.sel] ? { id: u.sel, ...l.puntos[u.sel] } : null;
  const r = resumenLevantamiento(l);
  // Pestaña activa: con un punto seleccionado se abre "Punto"
  const hoja = sel && !['vanos', 'mas', 'hallazgos'].includes(u.hoja) ? 'punto' : ['punto', 'postes'].includes(u.hoja) || !u.hoja ? 'marcar' : u.hoja;
  const abierta = hoja !== 'marcar';
  let html = `<div class="lev-app ${abierta ? 'hoja-abierta' : ''} ${u.hojaMin ? 'hoja-min' : ''}">`;

  // Barra de arriba: volver, nombre, GPS y quitar el último
  html += `<div class="lev-top"><button class="lev-top-btn" aria-label="${esc(volverDeLev())}" title="${esc(volverDeLev())}" onclick="cerrarLevantamiento()">${ICONO.atras}</button>
    <div class="lev-top-nombre"><b>${esc(l.nombre)}</b><small>${cuantos(r.puntos, 'punto', 'puntos')} · ${cuantos(r.vanos, 'vano', 'vanos')}${r.vanos ? ` · ${fmtMetros(r.metros)}` : ''}</small></div>
    <span id="lev-gps" class="tg gris">Buscando señal GPS…</span>
    ${vanos.length ? `<div class="lev-top-pc"><button class="b b-g" onclick="descargarKmlLev()" title="KML para Google Earth">Google Earth (KML)</button><button class="b b-p" onclick="pasarADibujarLev()" title="Pasar a Dibujar como lámina">Pasar a Dibujar</button></div>` : ''}
    <button class="lev-top-btn" aria-label="Quitar el último" title="Quitar el último punto" onclick="deshacerUltimoLev()" ${puntos.length ? '' : 'disabled'}>${ICONO.deshacer}</button></div>`;

  html += '<div class="lev-cuerpo">';
  // Mapa con sus controles encima
  html += `<div class="lev-mapa-caja"><div id="lev-mapa" class="lev-mapa"></div>
    <div class="lev-mapa-ctrl"><div class="segmento"><button class="${u.fondo === 'calles' ? 'active' : ''}" onclick="setLev('fondo', 'calles')">Calles</button><button class="${u.fondo === 'satelite' ? 'active' : ''}" onclick="setLev('fondo', 'satelite')">Satélite</button></div>
      <button class="lev-redondo lev-dist-btn ${u.distancias === false ? '' : 'activo'}" aria-label="${u.distancias === false ? 'Mostrar distancias' : 'Ocultar distancias'}" title="Distancias de los vanos" onclick="setLev('distancias', ${u.distancias === false})">m</button>
      <button id="lev-seguir" class="lev-redondo ${u.seguir ? 'activo' : ''}" aria-label="Seguir mi ubicación" title="Seguir mi ubicación" onclick="setLev('seguir', !this.classList.contains('activo'))">${ICONO.seguir}</button></div>
    ${u.movida && l.puntos?.[u.movida.id] ? `<div class="lev-aviso alert-banner alert-yellow">${esc(u.movida.nombre || 'Punto')} movido. <button class="b b-l" onclick="deshacerMovidaLev()">Deshacer</button></div>` : ''}
    ${u.unirDesde ? `<div class="lev-aviso alert-banner alert-yellow">Toca el punto con el que se une ${esc(l.puntos?.[u.unirDesde]?.nombre || '')}. <button class="b b-l" onclick="setLev('unirDesde', null)">Cancelar</button></div>` : ''}
    ${u.modo === 'gps' ? '<button class="b b-p lev-flotante" onclick="marcarAqui()"><i class="ic ic-map-pin"></i> Poste aquí</button>' : '<div class="lev-flotante lev-flotante-info">Toca el mapa donde está el punto</div>'}</div>`;

  // Hoja con pestañas
  const pest = (k, t, dis = false) => `<button class="lev-tab ${hoja === k ? 'activo' : ''}" ${dis ? 'disabled' : ''} onclick="setHojaLev(${jsArg(k)})">${t}</button>`;
  // En el celular la hoja se baja con el asa para dejar casi todo el mapa (quedan las pestañas)
  html += `<section class="lev-hoja" aria-label="Controles del levantamiento"><button class="lev-asa" aria-label="${u.hojaMin ? 'Subir la hoja' : 'Bajar la hoja'}" onclick="setLev('hojaMin', ${!u.hojaMin})"><i></i></button><div class="lev-tabs">${pest('marcar', 'Marcar')}${pest('punto', sel ? esc(sel.nombre || 'Punto') : 'Punto', !sel)}${pest('vanos', `Vanos (${vanos.length})`)}${pest('hallazgos', 'Hallazgos')}${pest('mas', 'Más')}
      ${abierta ? '<button class="lev-tab-cerrar" aria-label="Cerrar" onclick="setHojaLev(\'marcar\')">✕</button>' : ''}</div>
    <div class="lev-hoja-cuerpo" data-hoja="${hoja}${hoja === 'punto' ? u.sel : ''}" onscroll="guardarScrollLev(this)">${hoja === 'punto' ? panelPunto(sel, l) : hoja === 'vanos' ? panelVanos(l, vanos) : hoja === 'hallazgos' ? hojaHallazgos(l) : hoja === 'mas' ? hojaMas(l, u) : hojaMarcar(l, u, vanos, actual)}</div></section>`;
  html += '</div>' + ventanaElegir(l, u, sel, vanos, actual);
  return html + '</div>';
}

// Fila de "ajustes": qué es, su valor y una flecha; al tocarla se abre una ventana solo para elegir eso
const fila = (k, valor, abrir, extra = '') => `<button class="lev-op" onclick="abrirPickerLev(${jsArg(abrir)})" ${extra}><span class="lev-op-k">${k}</span><span class="lev-op-v">${valor}</span><span class="lev-op-f" aria-hidden="true">›</span></button>`;

function hojaMarcar(l, u, vanos, actual) {
  let html = `<section class="dib-sec lev-marcar-pc">
    ${filaC('Punto', `<div class="dib-con-muestra">${mini(u.tipo)}<select id="lev-tipo" aria-label="Tipo de punto" onchange="elegirLev('tipo', this.value)">${TIPOS_PUNTO.map(k => `<option value="${k}" ${u.tipo === k ? 'selected' : ''}>${esc(SIMBOLOS[k].nombre)}</option>`).join('')}</select></div>`, 'lev-tipo')}
    ${filaC('Vano', `<div class="dib-con-muestra">${muestra(u.tramo)}<select id="lev-tramo" aria-label="Tipo de vano" onchange="elegirLev('tramo', this.value)">${Object.entries(TIPOS_TRAMO).map(([k, t]) => `<option value="${k}" ${u.tramo === k ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></div>`, 'lev-tramo')}
    ${filaC('Marcar con', `<div class="segmento dib-seg"><button class="${u.modo === 'gps' ? 'active' : ''}" aria-label="Marcar con GPS" onclick="setLev('modo', 'gps')">GPS</button><button class="${u.modo === 'tocar' ? 'active' : ''}" aria-label="Tocando el mapa" onclick="setLev('modo', 'tocar')">Tocar mapa</button></div>`)}
    ${filaC('Unir', `<label class="insp-check"><input type="checkbox" id="lev-unir" ${u.unir ? 'checked' : ''} onchange="setLev('unir', this.checked)"><span>Al anterior${actual ? ` (${esc(actual.nombre)})` : ''}</span></label>`)}
  </section>`;
  html += `
  <div class="lev-accion page-sub">${u.modo === 'gps' ? `Párate junto al poste y toca "Poste aquí".${actual && u.unir ? ` Se une a ${esc(actual.nombre)}.` : ''}` : `Toca el mapa donde está el punto.${actual && u.unir ? ` Se une a ${esc(actual.nombre)}.` : ''}`}</div>`;
  html += bloqueAcometidas(l, u, vanos, actual);
  return html;
}

export function hojaPunto(sel) {
  if (!sel) return '';
  const info = [sel.manual ? 'Marcado en el mapa' : sel.acc ? `GPS ±${Math.round(sel.acc)} m` : '', sel.movido ? 'ajustado' : '', textoTrafos(sel.trafos), textoAltura(sel.altura), textoEstructuras(sel.estructuras)].filter(Boolean).join(' · ');
  const nada = '<i class="lev-op-nada">Sin dato</i>';
  return `<div class="lev-panel">
    ${info ? `<span class="tg gris">${esc(info)}</span>` : ''}
    <div class="lev-acciones lev-acciones-punto"><button class="b b-p" onclick="seguirDesdeLev()">Seguir desde aquí</button><button class="b b-g" onclick="unirConLev()">Unir con otro punto</button><button class="b b-g" onclick="moverAGpsLev()">Mover a mi ubicación</button><button class="b b-l dib-borrar" onclick="borrarPuntoLev()">Borrar</button></div>
    <div class="lev-lista">
      ${sel.tipo === 'usuario' ? `${fila('Medidor', sel.medidor ? esc(sel.medidor) : nada, 'medidor', 'aria-label="Medidor del usuario"')}${fila('Conectado en', sel.fase ? esc(textoFase(sel.fase)) : nada, 'fase', 'aria-label="Fase del usuario"')}` : `${fila('Transformador', sel.trafos?.length ? esc([sel.referencia, textoTrafos(sel.trafos)].filter(Boolean).join(' · ')) : nada, 'trafos', 'aria-label="Transformador sobre el poste"')}${sel.trafos?.length ? fila('Bajadas', textoBajadas(sel.inspTrafo) ? esc(textoBajadas(sel.inspTrafo)) : nada, 'bajadas', 'aria-label="Bajadas del transformador"') : ''}
      ${fila('Altura', sel.altura ? esc(textoAltura(sel.altura)) : nada, 'altura', 'aria-label="Altura del poste"')}
      ${fila('Estructuras', sel.estructuras?.length ? esc(textoEstructuras(sel.estructuras).replace(/ \/ /g, ', ')) : nada, 'estructuras', 'aria-label="Estructuras del poste"')}${sel.trafos?.length ? '' : fila('Placa', sel.referencia ? esc(sel.referencia) : nada, 'referencia', 'aria-label="Placa del poste"')}`}
      ${fila('Tipo', `${mini(sel.tipo)}${esc(SIMBOLOS[sel.tipo]?.nombre || '')}`, 'tipoDelPunto', 'aria-label="Tipo del punto"')}
      ${fila('Nombre', esc(sel.nombre || ''), 'nombre', 'aria-label="Nombre del punto"')}
      ${fila('Nota', sel.nota ? esc(sel.nota) : nada, 'nota', 'aria-label="Nota del punto"')}
      ${sel.tipo === 'usuario' ? '' : corteLev(sel)}
    </div>
    ${sel.tipo === 'usuario' ? '' : inspPunto(sel)}
    <div class="page-sub">Para corregir la posición, arrastra el punto en el mapa.</div></div>`;
}

// Seccionamiento en el punto: aquí se cortaría la red BT (en Dibujar llega puesto y ahí se elige el lado que cambia)
const corteLev = sel => `<label class="lev-op lev-op-sin"><span class="lev-op-k">Seccionar la red aquí</span><span class="lev-op-v">${sel.seccionar ? 'Corte de la red BT' : ''}</span><input type="checkbox" class="lev-switch" id="lev-p-corte" ${sel.seccionar ? 'checked' : ''} onchange="seccionarPuntoLev(this.checked)"></label>`;

// Punto en la compu: todo a la vista y se edita ahí mismo
function panelPunto(sel, l) {
  if (!sel) return '';
  const info = [sel.manual ? 'Marcado en el mapa' : sel.acc ? `GPS ±${Math.round(sel.acc)} m` : '', sel.movido ? 'ajustado' : ''].filter(Boolean).join(' · ');
  const tramos = listaVanos(l).filter(v => v.a === sel.id || v.b === sel.id).map(v => v.tramo);
  const trafos = sel.trafos || [];
  return `<div class="lev-panel lev-panel-pc">
    <div class="lev-punto-cab">${mini(simboloPunto(sel), 28)}<div><b>${esc(sel.nombre || 'Punto')}</b><span>${esc([SIMBOLOS[sel.tipo]?.nombre, info].filter(Boolean).join(' · '))}</span></div>
      <button class="dib-btn dib-btn-chico dib-borrar" title="Borrar el punto" aria-label="Borrar" onclick="borrarPuntoLev()"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button></div>
    <div class="lev-acciones lev-acciones-punto"><button class="b b-p" onclick="seguirDesdeLev()">Seguir desde aquí</button><button class="b b-g" onclick="unirConLev()">Unir con otro punto</button><button class="b b-g" onclick="moverAGpsLev()">Mover a mi ubicación</button></div>
    <section class="dib-sec"><h4>Punto</h4>
      ${filaC('Nombre', `<input id="lev-p-nombre" value="${esc(sel.nombre || '')}" placeholder="Ej. P3" onchange="datoPuntoLev('nombre', this.value)">`, 'lev-p-nombre')}
      ${filaC('Tipo', `<select id="lev-p-tipo" aria-label="Tipo del punto" onchange="datoPuntoLev('tipo', this.value)">${TIPOS_PUNTO.map(k => `<option value="${k}" ${sel.tipo === k ? 'selected' : ''}>${esc(SIMBOLOS[k].nombre)}</option>`).join('')}</select>`, 'lev-p-tipo')}
      ${filaC('Nota', `<input id="lev-p-nota" value="${esc(sel.nota || '')}" placeholder="Ej. poste de madera deteriorado" onchange="datoPuntoLev('nota', this.value)">`, 'lev-p-nota')}
      ${sel.tipo === 'usuario' ? filaC('Medidor', `<input id="lev-p-medidor" value="${esc(sel.medidor || '')}" placeholder="Número del medidor" onchange="datoPuntoLev('medidor', this.value.toUpperCase())">`, 'lev-p-medidor') + filaC('Conectado en', listaC('lev-p-fase', ['A', 'B', 'A y B'].map(f => [f, textoFase(f)]), sel.fase, "datoPuntoLev('fase', ", { otro: '', aria: 'Fase del usuario' }), 'lev-p-fase') : `<div class="lev-lista">${corteLev(sel)}</div>`}</section>
    ${sel.tipo === 'usuario' ? '' : `    <section class="dib-sec"><h4>Transformador <span class="dib-sec-extra">${esc(textoTrafos(trafos))}</span></h4>
      ${filaC(trafos.length ? 'Referencia' : 'Placa', `<input id="lev-p-referencia" value="${esc(sel.referencia || '')}" placeholder="${trafos.length ? 'Ej. DS102277' : 'Ej. DS102277 o CT6820'}" onchange="datoPuntoLev('referencia', this.value.toUpperCase())">`, 'lev-p-referencia')}
      ${trafos.length ? filaC('Unidad', listaC('lev-p-unidad', UNIDADES_TRAFO.map(k => [k, k]), sel.unidad, "datoPuntoLev('unidad', ", { aria: 'Unidad (23T1C, 13T1C…)' }), 'lev-p-unidad') : ''}
      ${filaC('Unidades', `<div class="dib-estructuras">${trafos.map((k, i) => `<span class="dib-estr">${esc(k)} kVA<button aria-label="Quitar ${esc(k)} kVA" onclick="quitarTrafoLev(${i})">✕</button></span>`).join('') || '<span class="page-sub">Ninguno</span>'}</div>`)}
      ${filaC('Agregar', listaC('lev-p-kva', KVA_TRAFO.map(k => [k, `${k} kVA`]), '', 'agregarTrafoLev(', { vacio: 'kVA…', aria: 'Agregar transformador (kVA)' }))}
      ${trafos.length ? listaBajadas(sel.inspTrafo, trafos, 'lev-p-baj', "bajadaTrafoLev(") : ''}
      <div class="page-sub">Para un banco, agrega uno por cada unidad.</div></section>
    <section class="dib-sec"><h4>Poste</h4>${posteCompacto(sel, { id: 'lev-poste', altura: 'alturaPuntoLev', agregar: 'agregarEstructuraLev', quitar: 'quitarEstructuraLev', escrita: 'agregarEstructuraEscritaLev', clave: `lev-${sel.id}`, grupo: grupoEstructurasDe(tramos) })}</section>
    ${inspPunto(sel)}`}
    <div class="page-sub">Para corregir la posición, arrastra el punto en el mapa.</div></div>`;
}

// Vanos en la compu: una tarjeta corta por vano con listas
function panelVanos(l, vanos) {
  if (!vanos.length) return '<div class="page-sub">Todavía no hay vanos: marca dos postes seguidos.</div>';
  return `${distanciaHTML(l)}${vanos.map(v => {
    const a = l.puntos?.[v.a]; const b = l.puntos?.[v.b]; const m = metrosDeVano(l, v);
    const gps = a && b ? metrosDeVano(l, { ...v, metros: null }).metros : null;
    return `<div class="lev-vano lev-vano-pc"><div class="lev-vano-nombre">${muestra(v.tramo)}<b>${esc(a?.nombre || '?')} – ${esc(b?.nombre || '?')}</b>
        <span class="tg ${m.origen === 'medido' ? 'verde' : 'gris'}">${fmtMetros(m.metros)} ${m.origen === 'medido' ? 'medido' : 'GPS'}</span>${textoAcometidas(v.acom) ? `<span class="tg azul e-sin">${esc(textoAcometidas(v.acom))}</span>` : ''}
        <button class="lev-vano-quitar" aria-label="Quitar vano" title="Quitar vano" onclick="borrarVanoLev(${jsArg(v.id)})">✕</button></div>
      <div class="lev-vano-grid">
        <label><span>Metros medidos</span><input id="lev-v-${v.id}" inputmode="decimal" value="${v.metros ?? ''}" placeholder="${gps !== null ? `GPS ${gps.toFixed(1)}` : 'm'}" onchange="datoVanoLev(${jsArg(v.id)}, 'metros', this.value)" aria-label="Metros medidos"></label>
        <label><span>Tipo de vano</span><select onchange="datoVanoLev(${jsArg(v.id)}, 'tramo', this.value)" aria-label="Tipo de vano">${Object.entries(TIPOS_TRAMO).map(([k, t]) => `<option value="${k}" ${v.tramo === k ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></label>
        <label><span>Calibre</span>${listaC(`lev-v-${v.id}-calibre`, CALIBRES.map(x => [x, x]), v.calibre, `conductorVanoLev('${v.id}', 'calibre', `, { aria: 'Calibre' })}</label>
        <label><span>Conductor</span>${listaC(`lev-v-${v.id}-tipo`, TIPOS_CONDUCTOR.map(x => [x, x]), v.conductor, `conductorVanoLev('${v.id}', 'tipo', `, { otro: '', aria: 'Conductor' })}</label></div>${inspVano(v)}</div>`;
  }).join('')}
    <div class="page-sub">La distancia sale del GPS (3 a 10 m de precisión con buena señal). Si mediste el vano con cinta o telémetro, escríbelo: manda sobre el GPS.</div>`;
}

// Ventana para elegir un solo dato (encima de la hoja). Las de una opción se cierran al elegir.
export function ventanaElegir(l, u, sel, vanos, actual) {
  const p = u.picker; if (!p) return '';
  const opcion = (activo, contenido, accion, extra = '') => `<button class="lev-elegir-op ${activo ? 'activo' : ''}" onclick="${accion}" ${extra}>${contenido}${activo ? '<span class="lev-elegir-ok">✓</span>' : ''}</button>`;
  let titulo = ''; let cuerpo = ''; let listo = false;
  if (p === 'tipoPunto' || (p === 'tipoDelPunto' && sel)) {
    const actualTipo = p === 'tipoPunto' ? u.tipo : sel.tipo;
    titulo = p === 'tipoPunto' ? 'Tipo de punto a marcar' : `Tipo de ${esc(sel.nombre || 'punto')}`;
    cuerpo = TIPOS_PUNTO.map(k => opcion(actualTipo === k, `${mini(k, 24)}<span>${esc(SIMBOLOS[k].nombre)}</span>`, p === 'tipoPunto' ? `elegirLev('tipo', '${k}')` : `elegirPuntoLev('tipo', '${k}')`)).join('');
  } else if (p === 'tipoVano') {
    titulo = 'Tipo de vano';
    cuerpo = Object.keys(TIPOS_TRAMO).map(k => opcion(u.unir && u.tramo === k, `${muestra(k)}<span>${esc(TIPOS_TRAMO[k].nombre)}</span>`, `elegirLev('tramo', '${k}')`)).join('') + opcion(!u.unir, '<span>Sin unir<small>El próximo punto queda suelto, sin vano con el anterior</small></span>', "elegirLev('unir', false)");
  } else if (p === 'vanoAcom') {
    const nombre = id => esc(l.puntos?.[id]?.nombre || '?');
    const elegido = u.vanoAcom && l.vanos?.[u.vanoAcom] ? u.vanoAcom : '';
    titulo = 'Contar acometidas en';
    cuerpo = (actual ? opcion(!elegido, `<span>Próximo vano desde ${esc(actual.nombre)}<small>Se pasan al vano al marcar el siguiente poste</small></span>`, "elegirLev('vanoAcom', '')") : '')
      + vanos.slice().reverse().map(v => opcion(elegido === v.id, `<span>${nombre(v.a)} – ${nombre(v.b)}${textoAcometidas(v.acom) ? `<small>${esc(textoAcometidas(v.acom))}</small>` : ''}</span>`, `elegirLev('vanoAcom', '${v.id}')`)).join('');
  } else if (sel && p === 'altura') {
    titulo = `Altura de ${esc(sel.nombre || 'poste')}`;
    cuerpo = selectorAltura(sel.altura, { id: 'lev-poste', altura: 'alturaYCerrarLev' });
  } else if (sel && p === 'estructuras') {
    const tramos = listaVanos(l).filter(v => v.a === sel.id || v.b === sel.id).map(v => v.tramo);
    titulo = `Estructuras de ${esc(sel.nombre || 'poste')}`; listo = true;
    cuerpo = selectorEstructuras(sel.estructuras, { id: 'lev-poste', agregar: 'agregarEstructuraLev', quitar: 'quitarEstructuraLev', escrita: 'agregarEstructuraEscritaLev', clave: sel.id, grupo: grupoEstructurasDe(tramos) });
  } else if (sel && p === 'trafos') {
    // Uno o varios transformadores sobre el poste: cada toque agrega una unidad con esos kVA (varias = banco)
    titulo = `Transformador en ${esc(sel.nombre || 'poste')}`; listo = true;
    const lista = sel.trafos || [];
    cuerpo = `<div class="field lev-trafo-ref"><label for="lev-p-referencia">Referencia eléctrica${sel.tipo === 'poste_nuevo' || sel.tipo === 'trafo_nuevo' ? '' : ' (obligatoria si ya existe)'}</label><input id="lev-p-referencia" value="${esc(sel.referencia || '')}" placeholder="Ej. DS102277" autocapitalize="characters" onchange="datoPuntoLev('referencia', this.value.toUpperCase())"></div>
      <div class="dib-estructuras lev-trafos">${lista.length ? lista.map((k, i) => `<span class="dib-estr">${esc(k)} kVA<button aria-label="Quitar ${esc(k)} kVA" onclick="quitarTrafoLev(${i})">✕</button></span>`).join('') : '<span class="page-sub">Sin transformador</span>'}</div>
      ${lista.length ? `<div class="lev-trafo-texto">${esc(textoTrafos(lista))}</div>` : ''}
      <div class="lev-trafo-sub">Toca los kVA para agregar un transformador (para un banco, agrega uno por cada unidad)</div>
      <div class="lev-kva">${KVA_TRAFO.map(k => `<button class="b b-g" onclick="agregarTrafoLev(${jsArg(k)})">${k}</button>`).join('')}</div>
      <div class="lev-trafo-sub">Unidad</div><div class="lev-kva">${UNIDADES_TRAFO.map(k => `<button class="b ${sel.unidad === k ? 'b-p' : 'b-g'}" aria-pressed="${sel.unidad === k}" onclick="datoPuntoLev('unidad', ${jsArg(sel.unidad === k ? '' : k)})">${k}</button>`).join('')}</div>
      <div class="dib-estr-otra lev-trafo-otro"><input id="lev-trafo-otro" inputmode="decimal" placeholder="Otro (kVA)" onkeydown="if (event.key === 'Enter') agregarTrafoEscritoLev()"><button class="b b-g" onclick="agregarTrafoEscritoLev()">Agregar</button></div>`;
  } else if (sel && p === 'bajadas') {
    titulo = `Bajadas de ${esc(sel.referencia || sel.nombre || 'transformador')}`; listo = true; cuerpo = camposBajadas(sel);
  } else if (sel && p === 'fase') {
    titulo = 'Conectado en'; cuerpo = ['A', 'B', 'A y B'].map(f => opcion(sel.fase === f, `<span>${textoFase(f)}</span>`, `elegirPuntoLev('fase', '${f}')`)).join('');
  } else if (sel && ['nombre', 'nota', 'medidor', 'referencia'].includes(p)) {
    titulo = { nombre: 'Nombre del punto', nota: 'Nota del punto', medidor: 'Medidor del usuario', referencia: 'Placa del poste' }[p]; listo = true;
    cuerpo = `<input id="lev-p-${p}" class="lev-elegir-texto" value="${esc(sel[p] || '')}" placeholder="${{ nota: 'Ej. poste de madera deteriorado, retenida…', medidor: 'Número del medidor', referencia: 'Ej. CT6820' }[p] || 'Ej. P3'}" ${p === 'medidor' || p === 'referencia' ? 'autocapitalize="characters"' : ''} onchange="datoPuntoLev(${jsArg(p)}, this.value)" onkeydown="if (event.key === 'Enter') { datoPuntoLev(${jsArg(p)}, this.value); cerrarPickerLev(); }">`;
  } else return '';
  return `<div class="lev-elegir-fondo" onclick="if (event.target === this) cerrarPickerLev()"><div class="lev-elegir" role="dialog" aria-label="${titulo}">
    <div class="lev-elegir-cab"><b>${titulo}</b><button class="${listo ? 'b b-p' : 'lev-elegir-x'}" onclick="cerrarPickerLev()" aria-label="${listo ? 'Listo' : 'Cerrar'}">${listo ? 'Listo' : '✕'}</button></div>
    <div class="lev-elegir-cuerpo ${p === 'altura' || p === 'estructuras' || ['trafos', 'bajadas', 'nombre', 'nota', 'medidor', 'referencia'].includes(p) ? '' : 'lev-elegir-lista'}">${cuerpo}</div></div></div>`;
}

// Los datos de un vano en el celular (en la tabla de Lista, al tocar su renglón)
export function controlesVano(l, v) {
  const gps = l.puntos?.[v.a] && l.puntos?.[v.b] ? metrosDeVano(l, { ...v, metros: null }).metros : null;
  return `<div class="lev-vano-campos">
        <label><span>Metros medidos</span><input id="lev-v-${v.id}" inputmode="decimal" value="${v.metros ?? ''}" placeholder="${gps !== null ? `GPS ${gps.toFixed(1)}` : 'm'}" onchange="datoVanoLev(${jsArg(v.id)}, 'metros', this.value)" aria-label="Metros medidos"></label>
        <label><span>Tipo de vano</span><select onchange="datoVanoLev(${jsArg(v.id)}, 'tramo', this.value)" aria-label="Tipo de vano">${Object.entries(TIPOS_TRAMO).map(([k, t]) => `<option value="${k}" ${v.tramo === k ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></label></div>
      <div class="lev-vano-cond">${controlesConductor({ calibre: v.calibre, tipo: v.conductor }, { id: `lev-v-${v.id}`, fn: (c, val) => `conductorVanoLev('${v.id}', '${c}', ${val})` })}</div>${inspVano(v)}
      <div class="lev-vano-pie">${textoAcometidas(v.acom) ? `<span>${esc(textoAcometidas(v.acom))}</span>` : ''}<button class="b b-l dib-borrar" aria-label="Quitar vano" onclick="borrarVanoLev(${jsArg(v.id)})">Quitar vano</button></div>`;
}

// Los casos de BT abiertos, para elegir el código en vez de escribirlo
const casosBT = () => `<datalist id="lev-casos">${casosParaLevantar().map(c => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>`;
const irAlEstudio = l => { const c = state.levCaso || casoDelLevantamiento(l); return c ? `<div class="lev-acciones"><button class="b b-g" onclick="estudioDelLevantamiento()"><i class="ic ic-grafica"></i> Ir al estudio de ${esc(c.codigo)}</button></div>` : ''; };
// A dónde lleva la flecha de arriba
export const volverDeLev = () => (state.levCaso ? `Volver al estudio de ${state.levCaso.codigo}` : 'Volver a los levantamientos');
export function hojaMas(l, u, movil = false) {
  return `<div class="field"><label>Nombre del levantamiento</label><input class="lev-titulo" id="lev-titulo" value="${esc(l.nombre)}" onchange="guardarDatoLev('nombre', this.value)"></div>
    <div class="field"><label for="lev-ref">Caso o referencia</label><input class="lev-ref" id="lev-ref" list="lev-casos" autocomplete="off" value="${esc(l.referencia || '')}" placeholder="Código del caso, WO, NC…" onchange="guardarDatoLev('referencia', this.value)">${casosBT()}
      <div class="page-sub">Con el código de un caso de BT, los metros y calibres pasan solos a su estudio.</div>${irAlEstudio(l)}</div>
    <div class="field"><label>Mapa de fondo en Dibujar</label><div class="segmento segmento-ancho">${[['calles', 'Calles'], ['satelite', 'Satélite'], ['ninguno', 'Sin mapa']].map(([k, t]) => `<button class="${(u.fondoDibujo || 'calles') === k ? 'active' : ''}" onclick="setLev('fondoDibujo', ${jsArg(k)})">${t}</button>`).join('')}</div>
      <div class="page-sub">El mapa de la zona queda de fondo, a la misma escala del levantamiento (necesita conexión).</div></div>
    ${movil ? '' : `<div class="lev-acciones lev-salidas"><button class="b b-p" onclick="pasarADibujarLev()"><i class="ic ic-editar"></i> Pasar a Dibujar (lámina)</button>
      <button class="b b-g" onclick="descargarKmlLev()"><i class="ic ic-descargar"></i> KML para Google Earth</button></div>`}
    <div class="page-sub">Arrastra un punto para corregirlo. Toca una línea para poner un poste en medio de ese vano.</div>
    <div class="lev-acciones"><button class="b b-l dib-borrar" onclick="eliminarLevantamiento()">Eliminar levantamiento</button></div>`;
}

// Contador de acometidas: en el vano elegido o en el próximo vano que sale del punto actual
function bloqueAcometidas(l, u, vanos, actual) {
  const nombre = id => l.puntos?.[id]?.nombre || '?';
  const elegido = u.vanoAcom && l.vanos?.[u.vanoAcom] ? u.vanoAcom : '';
  const pend = l.pendiente?.desde === u.actual ? l.pendiente : null;
  const cuenta = elegido ? l.vanos[elegido].acom || {} : pend || {};
  const t = acometidasLevantamiento(l); const b = balanceAcometidas(t);
  if (!actual && !vanos.length) return '';
  const donde = elegido ? `${esc(nombre(l.vanos[elegido].a))} – ${esc(nombre(l.vanos[elegido].b))}` : `Próximo vano desde ${esc(actual?.nombre || '')}`;
  return `<div class="lev-acom"><div class="lev-acom-titulo">Acometidas</div>
    ${filaC('Contando en', `<select id="lev-acom-donde" aria-label="Vano donde se cuentan" onchange="elegirLev('vanoAcom', this.value)">${actual ? `<option value="" ${!elegido ? 'selected' : ''}>Próximo vano desde ${esc(actual.nombre)}</option>` : !elegido ? '<option value="" selected disabled>Elige el vano</option>' : ''}${vanos.slice().reverse().map(v => `<option value="${v.id}" ${elegido === v.id ? 'selected' : ''}>${esc(nombre(v.a))} – ${esc(nombre(v.b))}${textoAcometidas(v.acom) ? ` (${esc(textoAcometidas(v.acom))})` : ''}</option>`).join('')}</select><span id="lev-acom-vano" hidden>${donde}</span>`, 'lev-acom-donde')}
    <div class="lev-acom-botones">${TIPOS_ACOMETIDA.map(x => `<div class="lev-acom-tipo"><button class="lev-acom-mas" onclick="sumarAcometidaLev(${jsArg(x.k)}, 1)" aria-label="Sumar acometida ${x.nombre}"><span>${x.nombre}</span><b class="lev-acom-n" id="lev-acom-${x.k}">${Number(cuenta[x.k]) || 0}</b><small>toca para sumar</small></button>
      <button class="lev-acom-menos" onclick="sumarAcometidaLev(${jsArg(x.k)}, -1)" aria-label="Restar acometida ${x.nombre}">− 1</button></div>`).join('')}</div>
    ${b.total ? `<div class="lev-acom-total"><span>Total del levantamiento: fase A <b>${b.faseA}</b> · fase B <b>${b.faseB}</b></span><span class="${b.dif ? 'lev-acom-dif' : 'lev-acom-ok'}">${b.mayor ? `Diferencia ${b.dif} (más en ${b.mayor})` : 'Balanceadas'}</span></div>` : ''}</div>`;
}

// ── Inspección de la red BT ──
// Opción de un toque (tocar la elegida la quita). nivel: 'mal', 'reg', 'ok' o 'info' (color cuando está elegida)
const chip = (on, texto, accion, nivel = '') => `<button class="lev-chip ${on ? `on ${nivel}` : ''}" aria-pressed="${on ? 'true' : 'false'}" onclick="${accion}">${esc(texto)}</button>`;
const grupoInsp = (titulo, html) => `<div class="lev-insp-g"><span class="lev-insp-t">${titulo}</span><div class="lev-chips">${html}</div></div>`;
// El plegable recuerda si quedó abierto (cada toque guarda y la pantalla se vuelve a dibujar)
const plegable = (clave, resumen, cuerpo, titulo) => `<details class="lev-insp" data-insp="${clave}" ${state.lev?.inspAbierta?.[clave] ? 'open' : ''} ontoggle="toggleInspLev(${jsArg(clave)}, this.open)"><summary><b>${titulo}</b><span>${resumen}</span></summary>${cuerpo}</details>`;

function inspVano(v) {
  const i = v.insp || {}; const m = i.marcas || {}; const id = v.id;
  const cuerpo = [
    grupoInsp('Disposición', DISPOSICION.map(([k, t]) => chip(i.disp === k, t, `inspVanoLev('${id}', 'disp', '${k}')`)).join('')),
    grupoInsp('Fases · material (el calibre va arriba)', MATERIALES_INSP.map(x => chip(i.fasesMat === x, x, `inspVanoLev('${id}', 'fasesMat', '${x}')`)).join('')),
    grupoInsp('Neutro · calibre', CALIBRES_INSP.map(c => chip(i.neutroCal === c, c, `inspVanoLev('${id}', 'neutroCal', '${c}')`)).join('')),
    grupoInsp('Neutro · material', MATERIALES_INSP.map(x => chip(i.neutroMat === x, x, `inspVanoLev('${id}', 'neutroMat', '${x}')`)).join('')),
    `<label class="lev-insp-g"><span class="lev-insp-t">Según el sistema</span><input class="lev-insp-sistema" value="${esc(i.sistema || '')}" placeholder="Ej. WP 1/0 (lo que dice el sistema)" onchange="inspVanoLev(${jsArg(id)}, 'sistema', this.value)"></label>`,
    grupoInsp('Estado', ESTADO_VANO.map(([k, t]) => chip(i.estado === k, t, `inspVanoLev('${id}', 'estado', '${k}')`, { bueno: 'ok', leve: 'reg', alto: 'mal' }[k])).join('')),
    grupoInsp('Problemas', MARCAS_VANO.map(([k, t, n]) => chip(!!m[k], t, `marcaVanoLev('${id}', '${k}')`, n)).join('')),
  ].join('');
  return plegable(`v:${id}`, esc(resumenInspVano(v) || 'Sin inspeccionar'), cuerpo, 'Inspección');
}

// Bajadas del transformador: calibre, material y si cumplen (en su fila y en la inspección)
const camposBajadas = sel => { const t = sel.inspTrafo || {}; return grupoInsp('Bajadas · calibre', CALIBRES_BAJADA.map(c => chip(t.bajadasCal === c, c, `inspPuntoLev('inspTrafo', 'bajadasCal', '${c}')`)).join(''))
  + grupoInsp('Bajadas · material', MATERIALES_INSP.map(x => chip(t.bajadasMat === x, x, `inspPuntoLev('inspTrafo', 'bajadasMat', '${x}')`)).join('') + normaTrafo(t, sel.trafos)); };
const textoBajadas = t => [t?.bajadasMat, t?.bajadasCal].filter(Boolean).join(' ');
function inspPunto(sel) {
  const i = sel.insp || {}; const m = i.marcas || {};
  let html = plegable(`p:${sel.id}`, esc([i.material, MARCAS_POSTE.filter(([k]) => m[k]).map(([, t]) => t).join(', ')].filter(Boolean).join(' · ') || 'Sin inspeccionar'), [
    grupoInsp('Material', MATERIAL_POSTE.map(x => chip(i.material === x, x, `inspPuntoLev('insp', 'material', '${x}')`)).join('')),
    grupoInsp('Estado', MARCAS_POSTE.map(([k, t, n]) => chip(!!m[k], t, `marcaPuntoLev('insp', '${k}')`, n)).join('')),
  ].join(''), 'Inspección del poste');
  if (sel.trafos?.length) {
    const t = sel.inspTrafo || {}; const mt = t.marcas || {}; const norma = normaBajadas(sel.trafos);
    const resumen = [textoTap(t.tap), textoBajadas(t) ? `bajadas ${textoBajadas(t)}` : '', { no: 'sin puesta a tierra', danada: 'puesta a tierra dañada', tiene: 'con puesta a tierra' }[t.tierra], t.conectores ? `conectores ${t.conectores}` : '', ...MARCAS_TRAFO.filter(([k]) => mt[k]).map(([, x]) => x.toLowerCase())].filter(Boolean).join(' · ');
    html += plegable(`t:${sel.id}`, esc(resumen || 'Sin inspeccionar'), [
      grupoInsp('TAP', TAP_INSP.map(x => chip(t.tap === x, x === 'tapon' ? 'Tapón (no visible)' : x, `inspPuntoLev('inspTrafo', 'tap', '${x}')`, x === 'tapon' ? 'reg' : '')).join('')),
      camposBajadas(sel),
      grupoInsp('Conectores en bornes', CONECTORES.map(([k, x]) => chip(t.conectores === k, x, `inspPuntoLev('inspTrafo', 'conectores', '${k}')`, k === 'bien' ? 'ok' : 'mal')).join('')),
      grupoInsp('Puesta a tierra', TIERRA.map(([k, x]) => chip(t.tierra === k, x, `inspPuntoLev('inspTrafo', 'tierra', '${k}')`, k === 'tiene' ? 'ok' : 'mal')).join('') + (norma ? `<div class="lev-norma">Para ${norma.kva} kVA: hasta ${norma.ohm} Ω, con ${norma.electrodos} electrodo${norma.electrodos > 1 ? 's' : ''} como mínimo. <small>${NORMA_BAJADAS}</small></div>` : '')),
      grupoInsp('Otros', MARCAS_TRAFO.map(([k, x, n]) => chip(!!mt[k], x, `marcaPuntoLev('inspTrafo', '${k}')`, n)).join('')),
      '<div class="page-sub">Toma foto de la placa: kVA, voltajes y posiciones del TAP.</div>',
    ].join(''), 'Inspección del transformador');
  }
  return html;
}

// Pestaña Hallazgos: lo encontrado, agrupado por tramo seguido, listo para el memo
export function hojaHallazgos(l) {
  const h = hallazgosLevantamiento(l);
  const item = x => `<div class="lev-h ${x.nivel}"><b>${esc(x.titulo)}</b>${x.detalle ? `<small>${esc(x.detalle)}</small>` : ''}</div>`;
  const sec = (t, lista) => (lista.length ? `<div class="lev-h-sec">${t}</div>${lista.map(item).join('')}` : '');
  const ac = h.acometidas;
  let html = '<div class="lev-hallazgos">';
  if (!h.total) html += '<div class="page-sub">Todavía no hay hallazgos. Marca el estado al abrir cada vano, cada poste y el transformador.</div>';
  html += sec('Red BT', h.red) + sec('Postes', h.postes) + sec('Transformador', h.trafos);
  if (ac.v120 || ac.v240) html += `<div class="lev-h-sec">Acometidas</div><div class="lev-h-acom"><span>120 V / 240 V</span><b>${ac.v120} / ${ac.v240}</b></div>`;
  if (h.total) html += '<div class="lev-acciones"><button class="b b-p" onclick="copiarHallazgosLev()">Copiar para el memo</button></div>';
  return html + '</div>';
}
