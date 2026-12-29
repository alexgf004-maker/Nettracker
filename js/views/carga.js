// Despachos a Campos y Servicios (rediseño elegido por el equipo, "lista por estado"): la lista con su detalle al lado
// en la compu, nuevo despacho, revisión antes de despachar y entrega de accesorios
import { AREAS, isAdmin } from '../config.js';
import { cuentaFirmas } from '../actions/firmas-memo.js';
import { agruparDespachos, estadoEnDespacho, motivoNoDeshacer, nombreDespacho, resumenDespacho, textoAccesorios } from '../domain/despachos.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { falta } from '../data/sync.js';
import { areaHero } from './componentes.js';
import { areaVista } from './trabajo.js';
import { segmento } from './ventana.js';

const esc = s => escapeHtml(s ?? '');
const ic = i => `<i class="ic ic-${i}"></i>`;
const equipos = n => cuantos(n, 'equipo', 'equipos');
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dm = f => (f ? `${Number(String(f).slice(8, 10))}/${Number(String(f).slice(5, 7))}` : '');
const cuadro = f => (f ? `<span class="ag-dia">${MES[Number(f.slice(5, 7)) - 1] || ''}<b>${Number(f.slice(8, 10))}</b></span>` : '<span class="ag-dia"><b>—</b></span>');
const ESTADOS = [['campo', 'cam', 'en campo'], ['descargar', 'man', 'falta descargar'], ['listo', 'dis', 'listos']];
const barra = n => `<span class="des-barra" aria-hidden="true">${ESTADOS.map(([k, c]) => (n[k] ? `<i class="${c}" style="flex-grow:${n[k]}"></i>` : '')).join('')}</span>`;

// ── Lista ──
function etiqueta({ n, insts, grupo }, hoy) {
  if (grupo === 'antes') return '';
  if (!insts.length) return '<span class="pil gris">Sin instalaciones</span>';
  if (n.campo) {
    const dias = insts.map(r => String(r.fechaInstalacion || '').slice(0, 10));
    return !n.descargar && !n.listo && dias.every(d => d > hoy) ? `<span class="pil pre">Se instala ${dm(dias.sort()[0])}</span>` : `<span class="pil cam">${n.campo} en campo</span>`;
  }
  return n.descargar ? `<span class="pil man">${n.descargar} por descargar</span>` : '<span class="pil dis">Listo</span>';
}
const fila = (d, hoy) => `<button class="ag-fila des-fila ${state.cargaSubView === 'despacho' && state.despachoDetalle === d.c.id ? 'sel' : ''}" onclick="gestionarRetiro(${jsArg(d.c.id)})">${cuadro(d.c.fecha)}
    <span class="eq-item-main"><b>${esc(d.nombre)}</b><small>${esc(d.c.areaOrigen || 'CPT BT')}, ${equipos(d.c.total || d.insts.length)}</small>${d.insts.length ? barra(d.n) : ''}</span>${etiqueta(d, hoy)}</button>`;

const filaMemo = (m, borrar) => `<div class="ag-fila des-memo">${cuadro(m.fecha)}<span class="eq-item-main"><b>${esc(textoAccesorios(m.items))}</b><small>${esc(borrar ? (m.items || []).map(i => i.detalle).filter(Boolean).join(', ') || `${m.de || ''} a ${m.para || ''}` : `${m.de || ''} a ${m.para || ''}`)}</small></span>
    <button class="eqf-link" data-id="${esc(m.id)}" onclick="reimprimirMemoAcc(this)">Ver memo</button>${borrar && isAdmin() ? `<button class="des-borrar" data-id="${esc(m.id)}" onclick="eliminarMemoAcc(this)" aria-label="Eliminar el memo" title="Eliminar el memo">${ic('borrar')}</button>` : ''}</div>`;

const CERRADOS = 5; // terminados que se ven sin pedir más
function lista(hoy) {
  const { total, grupos } = agruparDespachos(state.historialCargas, state.records, { campanas: state.campanas, hoy, area: areaVista(), busqueda: state.cargaBusqueda });
  const TIT = { campo: ['En campo', n => cuantos(n, 'despacho', 'despachos')], descargar: ['Falta descargar', () => 'ya se retiraron'], terminado: ['Terminados', n => cuantos(n, 'despacho', 'despachos')], antes: ['De antes', () => 'ábrelos para ver sus equipos'] };
  const grupo = g => {
    const cerrado = ['terminado', 'antes'].includes(g.k); const ver = cerrado && !state.cargaBusqueda ? g.items.slice(0, CERRADOS + (state.cargaMas[g.k] || 0)) : g.items; const quedan = g.items.length - ver.length;
    return `<section class="ag-grupo ${g.k}"><h3>${TIT[g.k][0]} <small>${TIT[g.k][1](g.items.length)}</small></h3><div class="ag-caja">${ver.map(d => fila(d, hoy)).join('')}</div>
      ${quedan ? `<button class="eqf-mas" onclick="verMasDespachos('${g.k}')">Ver más (quedan ${quedan})</button>` : ''}</section>`;
  };
  const memos = state.cargaBusqueda ? [] : state.historialAccesorios; const vacio = falta('historialCargas') ? 'Trayendo los despachos…' : !state.historialCargas.length ? 'Todavía no hay despachos. Haz el primero con Despachar.' : state.cargaBusqueda ? 'Ningún despacho coincide con la búsqueda.' : 'No hay despachos de esta área.';
  return [`<div class="hero banda con-n eqp-hero"><div class="eqp-hero-t"><h1>Despachos</h1>${areaHero()}</div>
      <div class="cab-n"><div class="des-nums">${ESTADOS.map(([k, c, t]) => `<div><b><i class="${c}"></i>${total[k]}</b><span>${t}</span></div>`).join('')}</div>
      <div class="eqp-flota" aria-hidden="true">${ESTADOS.map(([k, c]) => (total[k] ? `<i class="${c}" style="flex-grow:${total[k]}"></i>` : '')).join('')}</div></div></div>`,
  `<div class="inv-buscar"><label class="eqp-busca">${ic('buscar')}<input class="search-input" placeholder="Caso, equipo o usuario" aria-label="Buscar despacho" value="${esc(state.cargaBusqueda)}" oninput="setCargaBusqueda(this.value)" ${state.cargaBusqueda ? 'data-active="true"' : ''}></label>
      <div class="eqp-reg"><button class="b b-p" onclick="setCargaSubView('subir')">${ic('plus')} Despachar</button></div></div>
    <div class="des-grupos">${grupos.map(grupo).join('') || `<div class="empty"><div class="empty-text">${vacio}</div></div>`}
      ${memos.length ? `<section class="ag-grupo accesorios"><h3>Accesorios entregados <small>${cuantos(memos.length, 'memo', 'memos')}</small></h3><div class="ag-caja">${memos.slice(0, 2).map(m => filaMemo(m)).join('')}</div>
        ${memos.length > 2 ? '<button class="eqf-mas" onclick="setCargaSubView(\'accesorios\')">Ver todos</button>' : ''}</section>` : ''}</div>`];
}

// ── Detalle de un despacho ──
function detalle(c, hoy) {
  const insts = getInstDespacho(c); const n = resumenDespacho(insts); const id = jsArg(c.id); const f = cuentaFirmas('despacho', c); const no = motivoNoDeshacer(c, insts);
  const orden = { campo: 0, descargar: 1, listo: 2 };
  const equipo = r => {
    const e = estadoEnDespacho(r); const inst = String(r.fechaInstalacion || '').slice(0, 10);
    const cuando = r.retirado ? `Retirado ${dm(r.fechaRetiroReal || r.fechaRetiro)}` : `${inst > hoy ? `Se instala ${dm(inst)}, retiro` : 'Retiro'} ${dm(r.fechaRetiro) || 'sin fecha'}`;
    const accion = e === 'campo' ? `<button class="ag-boton" onclick="openRetiroModal(${jsArg(r.id)})">Retirar</button>` : e === 'descargar' ? `<button class="ag-boton" onclick="openDescargaModal(${jsArg(r.id)})">Descargar</button>` : '<span class="pil dis">Listo</span>';
    return `<div class="ag-fila"><button class="ag-abrir" onclick="goToInstall(${jsArg(r.id)})"><span class="eq-item-main des-eq"><b>${esc(r.lugar || 'Sin lugar anotado')}</b><small>${esc([r.caso, r.serie].filter(Boolean).join(' · '))}</small><small>${cuando}</small></span></button>${accion}</div>`;
  };
  const cuenta = [n.campo ? `${n.campo} en campo` : '', n.descargar ? `${n.descargar} por descargar` : '', n.listo ? cuantos(n.listo, 'listo', 'listos') : ''].filter(Boolean).join(', ');
  const b = (icono, texto, nombre, onclick, si = true, clase = '') => `<button class="${clase}" aria-label="${nombre}" title="${nombre}" ${si ? `onclick="${onclick}"` : 'disabled'}>${ic(icono)}${texto}</button>`;
  return `<aside class="eqf"><div class="eqf-cab"><div class="inst-tit"><h2>${esc(nombreDespacho(insts, state.campanas, hoy))}</h2>
      <p>${esc(`${fmtDate(c.fecha)}${c.hora ? ` a las ${c.hora}` : ''}, ${equipos(c.total || insts.length)} de ${c.areaOrigen || 'CPT BT'}.${c.realizadoPor ? ` Registró ${c.realizadoPor}` : ''}`)}</p></div>
      <button class="eqf-cerrar" onclick="goBack()" title="Cerrar el detalle" aria-label="Cerrar el detalle">${ic('x')}</button></div>
    ${n.campo ? `<button class="inst-prim" onclick="retiroMasivo(${id})">${n.campo === 1 ? 'Retirar el que falta' : `Retirar los ${n.campo} que faltan`}</button>` : ''}
    <div class="eqf-acc ${isAdmin() ? '' : 'tres'}">${b('archivo', 'Memo', 'Ver el memo', `verMemo(${id})`)}${b('editar', `Firmas ${f.hechas}/${f.total}`, 'Firmas del memo', `abrirFirmasMemo('despacho', ${id})`, true, 'btn-firmas')}${b('correo', 'Correo', 'Correo con los equipos asignados', `emailDespacho(${id})`)}
      ${isAdmin() ? b('repetir', 'Deshacer', 'Deshacer despacho', `deshacerDespacho(${id})`, !no) : ''}</div>
    ${isAdmin() && no ? `<div class="eqf-motivo">${no}.</div>` : ''}
    <section class="ag-grupo"><h3>Equipos <small>${cuenta}</small></h3>${insts.length ? `<div class="ag-caja">${insts.slice().sort((x, y) => orden[estadoEnDespacho(x)] - orden[estadoEnDespacho(y)] || String(x.fechaRetiro || '').localeCompare(String(y.fechaRetiro || ''))).map(equipo).join('')}</div>` : '<p class="ret-aviso">No se encontraron sus instalaciones.</p>'}</section>
    ${isAdmin() ? `<button class="eqf-eliminar" onclick="eliminarDespacho(${id})">Eliminar del historial</button>` : ''}</aside>`;
}

// ── Nuevo despacho ──
const COLUMNAS = [['Número SIGET', 'Código del caso'], ['Equipo', 'Serie del analizador'], ['Nombre del Usuario', 'Lugar de instalación'], ['Fecha instalación', 'DD/MM/AAAA'], ['Fecha retiro', 'Si no viene, se elige al revisar'],
  ['Transformador', 'Va a las notas'], ['Latitud y Longitud', 'Opcional, para el mapa'], ['Ubicación', 'Opcional, las dos en una columna']];
function nuevo() {
  const op = (icono, t, s, onclick) => `<button class="ag-fila des-op" onclick="${onclick}">${ic(icono)}<span class="eq-item-main"><b>${t}</b><small>${s}</small></span>${ic('chevron-right')}</button>`;
  return `<div class="content des-hoja"><div class="des-cols"><div class="des-col">
      <div class="inst-tit"><h2>Nuevo despacho</h2><p>De CPT a Campos y Servicios</p></div>
      <div class="ret-campo"><span>¿De qué área salen los equipos?</span>${segmento(state.cargaAreaOrigen, AREAS.map(a => [a, `<span class="des-largo">${a}</span><span class="des-corto">${a === 'Campos y Servicios' ? 'C y S' : a.replace('CPT ', '')}</span>`]), 'setCargaOrigen')}</div>
      <label class="des-excel">${ic('excel')}<b>Elegir el Excel</b><small>.xlsx o .xls, formato de MT o de BT</small><input type="file" accept=".xlsx,.xls" data-recibe="despacho" onchange="handleFileUpload(event)"></label></div>
    <details class="des-columnas" ${matchMedia('(min-width: 1024px)').matches || state.cargaColumnas ? 'open' : ''}><summary onclick="event.preventDefault(); verColumnasCarga()">Qué columnas lleva el archivo</summary><div class="ag-caja"><dl>${COLUMNAS.map(([k, t]) => `<div><dt>${k}</dt><dd>${t}</dd></div>`).join('')}</dl></div></details>
    <section class="ag-grupo des-otros"><h3>O sin Excel</h3><div class="ag-caja">
      ${op('campanas', 'Una Fecha de la campaña', 'Con los equipos ya asignados', "switchTab('campanas')")}
      ${op('reclamos', 'Reclamos de BT', 'Usuario y DS', "switchTab('reclamos'); abrirDespachoReclamos()")}
      ${op('repetir', 'Remediciones', 'Casos FT que se vuelven a medir', "switchTab('ft'); abrirDespachoRemediciones()")}
      ${op('candado', 'Solo accesorios', 'Candados, cadenas y sellos', "setCargaSubView('accesorios')")}</div></section></div></div>`;
}

// ── Revisión antes de despachar ──
function revision() {
  const filas = state.cargaData; const listos = filas.filter(r => r.status !== 'error'); const noA = listos.filter(r => r.status === 'warning'); const sinFecha = filas.filter(r => r.status === 'error' && r.sinRetiro); const malos = filas.filter(r => r.status === 'error' && !r.sinRetiro);
  const faltan = filas.filter(r => !r.fechaRetiro).length;
  const f = (r, c) => `<div class="des-r"><b>${esc(r.lugar || 'Sin lugar')}</b><span class="des-rd"><span>${esc(r.caso || 'Sin caso')}</span><span class="s">${esc(r.serie || 'Sin serie')}</span><span class="v">${esc(r.vineta)}</span><span class="i"><em>Instala </em>${esc(r.fechaInst || 'sin fecha')}</span><span class="t"><em>retira </em>${esc(r.fechaRetiro || 'sin fecha')}</span></span><span class="pil ${c}">${esc(r.problema || 'Listo')}</span></div>`;
  const grupo = (t, l, c, clase = '') => (l.length ? `<section class="ag-grupo ${clase}"><h3>${t} <small>${equipos(l.length)}</small></h3><div class="ag-caja des-tabla"><div class="des-r des-th"><b>Usuario</b><span class="des-rd"><span>Caso</span><span>Equipo</span><span>Viñeta</span><span>Instala</span><span>Retira</span></span><span></span></div>${l.map(r => f(r, c)).join('')}</div></section>` : '');
  return `<div class="content des-hoja"><div class="des-cols rev"><div class="des-col">
      <div class="inst-tit"><h2>Revisa antes de despachar</h2><p>${equipos(filas.length)} de ${esc(state.cargaAreaOrigen)} a Campos y Servicios</p></div>
      ${grupo('No se despachan', malos, 'roj', 'tarde')}${grupo('Falta la fecha de retiro', sinFecha, 'man')}${grupo('No miden DA ni DF', noA, 'man')}${grupo('Listos', listos.filter(r => r.status !== 'warning'), 'dis')}</div>
    <div class="des-lado">${faltan ? `<div class="ag-caja des-fecha"><b>${equipos(faltan)} sin fecha de retiro</b><small>Se pone a todos los que no la tienen.</small><div><input type="date" id="carga-retiro" aria-label="Fecha de retiro"><button class="inst-prim sec" onclick="aplicarRetiroCarga(document.getElementById('carga-retiro').value)">Poner fecha</button></div></div>` : ''}
      <div class="ag-caja des-suma"><div><b>Se despachan</b><strong>${listos.length}</strong></div><p>Se crean sus instalaciones, los equipos quedan prestados a Campos y Servicios y se abre el memo para firmar.</p></div></div>
    <div class="des-pie"><button class="inst-prim sec" onclick="cancelarCarga()">Cancelar</button>${listos.length ? `<button class="inst-prim" onclick="confirmarCarga()">Despachar ${equipos(listos.length)}</button>` : ''}</div></div></div>`;
}

// ── Accesorios ──
function accesorios() {
  const f = state.accesoriosForm;
  const inp = (k, attrs) => `<input id="acc-${k}" value="${esc(f[k])}" ${attrs} oninput="setAccesorio('${k}', this.value)">`;
  const area = (k, l) => `<label class="ret-campo"><span>${l}</span><select id="acc-${k}" onchange="setAccesorio('${k}', this.value)">${AREAS.map(a => `<option ${f[k] === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>`;
  const linea = (k, icono, t, ej, extra = '') => `<div class="des-acc"><span class="eq-ico cam">${ic(icono)}</span><b>${t}</b>${inp(k, `class="des-cant" type="number" min="0" inputmode="numeric" placeholder="0" aria-label="Cantidad de ${t.toLowerCase()}"`)}
    <div class="des-extra">${inp(`${k}Notas`, `placeholder="Nota, ej: ${ej}" aria-label="Nota de ${t.toLowerCase()}"`)}${extra}</div></div>`;
  const memos = state.historialAccesorios;
  return `<div class="content des-hoja"><div class="des-cols"><div class="des-col">
      <div class="inst-tit"><h2>Entregar accesorios</h2><p>Genera el memo y queda guardado</p></div>
      <div class="des-de">${area('de', 'De')}${area('para', 'Para')}</div>
      <div class="ag-caja">${linea('candados', 'candado', 'Candados con llave', 'cuello largo')}${linea('cadenas', 'enlace', 'Cadenas', 'con argollas')}${linea('sellos', 'etiqueta', 'Sellos de seguridad', 'con distintivo rojo', `<div class="ret-dos"><label class="ret-campo"><span>Serie desde</span>${inp('serieDesde', 'inputmode="numeric" placeholder="134567"')}</label><label class="ret-campo"><span>Serie hasta</span>${inp('serieHasta', 'inputmode="numeric" placeholder="134606"')}</label></div>`)}</div>
      <button class="inst-prim" onclick="generarMemoAccesorios()">Generar y guardar memo</button></div>
    <section class="ag-grupo des-lado"><h3>Memos anteriores <small>${cuantos(memos.length, 'memo', 'memos')}</small></h3>${memos.length ? `<div class="ag-caja">${memos.map(m => filaMemo(m, true)).join('')}</div>` : '<p class="ret-aviso">Todavía no hay memos guardados.</p>'}</section></div></div>`;
}

export function renderCarga() {
  const sub = state.cargaSubView;
  if (sub === 'accesorios') return accesorios();
  if (sub === 'subir') return state.cargaView === 'preview' ? revision() : nuevo();
  const hoy = hoyLocal(); const [cab, cuerpo] = lista(hoy);
  const c = sub === 'despacho' ? state.historialCargas.find(x => x.id === state.despachoDetalle) : null;
  return `<div class="content eqp ag des ${c ? 'con-ficha' : ''}">${cab}<div class="eqp-cuerpo"><div class="eqp-lista">${cuerpo}</div>${c ? detalle(c, hoy) : ''}</div></div>`;
}
