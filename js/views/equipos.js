// Equipos: lista por estado, memos de préstamo/devolución (nuevo y guardados) y asignación del área dueña
import { renderFallos } from './fallos.js';
import { renderLiberacion } from './liberacion.js';
import { isAdmin } from '../config.js';
import { AREAS_DUENAS, AREAS_MOVIMIENTO, CAMPOS, coincideBusqueda, esClaseA, estadoEquipo, motivoNoMovimiento, enSedeVieja, pendientesDevolverCampos, planOrdenar } from '../domain/inventario.js';
import { equipoEnCampo } from '../domain/liberacion.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg, tonoArea } from '../utils.js';
import { COLOR_ESTADO, dm, etiquetaRetiro, ICONO_ESTADO, renderFichaEquipo } from './ficha-equipo.js';
import { botonFirmas } from './firma.js';

const esc = s => escapeHtml(s ?? '');
// Un equipo en la lista: ícono de su estado, serie y área, y a la derecha lo que importa según dónde está
function filaEquipo({ eq, est }, hoy) {
  const pend = state.records.some(r => r.equipoId === eq.id && r.retirado && r.descargaPendiente);
  const sede = eq.sede || 'Plantel Central';
  const sub = est.clave === 'campo' ? [est.inst.lugar, est.inst.caso, eq.prestado ? `con ${est.tenedor}` : ''].filter(Boolean).join(' · ')
    : est.clave === 'prestado' ? `Lo tiene ${est.tenedor}` : [eq.modelo || 'Sin modelo', sede === 'Plantel Central' ? '' : sede].filter(Boolean).join(' · ');
  const der = [];
  if (est.clave === 'campo') { const [c, t] = etiquetaRetiro(equipoEnCampo(eq, est, hoy)); der.push(`<span class="pil ${c}">${t}</span>`); }
  if (est.clave === 'prestado' && eq.prestadoFecha) der.push(`<small>desde ${dm(eq.prestadoFecha)}</small>`);
  if (est.conDetalles) der.push('<span class="pil man e-ojo">Con detalles</span>');
  if (pend) der.push('<span class="pil man">Descarga pend.</span>');
  return `<button class="eq-item ${state.view === 'equipo_detalle' && state.editEqId === eq.id ? 'sel' : ''}" onclick="openEqDetalle(${jsArg(eq.id)})">
    <span class="eq-ico ${COLOR_ESTADO[est.clave]}"><i class="ic ic-${ICONO_ESTADO[est.clave]}"></i></span>
    <span class="eq-item-main"><span class="eq-item-top"><b>${esc(eq.serie)}</b>${eq.area ? `<span class="eq-area ${tonoArea(eq.area)}">${esc(eq.area.replace('CPT ', ''))}</span>` : '<span class="eq-area falta">Sin área</span>'}${esClaseA(eq) ? '<span class="eq-area ca">Clase A</span>' : ''}${eq.vineta ? `<span class="eq-vineta">${esc(eq.vineta)}</span>` : ''}</span>
      <span class="eq-item-sub">${esc(sub)}</span></span>
    ${der.length ? `<span class="eq-item-tags">${der.join('')}</span>` : ''}</button>`;
}

const TRAMOS = [['disponible', 'dis', 'Disponibles'], ['instalado', 'cam', 'En campo'], ['prestado', 'pre', 'Prestados'], ['mant', 'man', 'Mant. / fuera']];
const tramoDe = est => ({ campo: 'instalado', mantenimiento: 'mant', fuera: 'mant' }[est.clave] || est.clave);

// Encabezado: cuántos equipos hay y cómo están repartidos; cada número filtra la lista (tocarlo otra vez la quita)
function cabeceraEquipos(todos, filtro) {
  const cuenta = k => todos.filter(x => tramoDe(x.est) === k).length;
  const area = state.invArea || '';
  return `<div class="hero banda con-n eqp-hero"><div class="eqp-hero-t"><h1>${todos.length} ${todos.length === 1 ? 'equipo' : 'equipos'}</h1>
      <div class="segmento area-sel" role="group" aria-label="Área dueña">${[['CPT MT', 'MT'], ['CPT BT', 'BT'], ['', 'Ambas']].map(([k, l]) => `<button class="${area === k ? 'active' : ''}" aria-pressed="${area === k}" onclick="setInvArea(${jsArg(k)})">${l}</button>`).join('')}</div></div>
    <div class="cab-n"><div class="eqp-tramos">${TRAMOS.map(([k, c, l]) => `<button class="${filtro === k ? 'on' : ''}" aria-pressed="${filtro === k}" onclick="setInvFiltro(${jsArg(filtro === k ? 'TODOS' : k)})"><b><i class="${c}"></i>${cuenta(k)}</b><span>${l}</span></button>`).join('')}</div>
    <div class="eqp-flota" aria-hidden="true">${TRAMOS.map(([k, c]) => (cuenta(k) ? `<i class="${c}" style="flex-grow:${cuenta(k)}"></i>` : '')).join('')}</div></div></div>`;
}

// Botón Registrar: préstamo, devolución, equipo nuevo y lo del inventario
function menuRegistrar() {
  const op = (onclick, icono, texto) => `<button onclick="cerrarRegistrarEq(); ${onclick}"><i class="ic ic-${icono}"></i> ${texto}</button>`;
  return `<div class="eqp-reg"><button class="b b-p" aria-expanded="${!!state.invRegistrar}" onclick="toggleRegistrarEq()"><i class="ic ic-plus"></i> Registrar</button>
    ${state.invRegistrar ? `<div class="perfil-menu-fondo" onclick="toggleRegistrarEq()"></div><div class="perfil-menu">
      ${op("abrirMemoNuevo({ tipo: 'prestamo' })", 'repetir', 'Nuevo préstamo')}${op("abrirMemoNuevo({ tipo: 'devolucion' })", 'check', 'Nueva devolución')}${op('newEquipo()', 'plus', 'Agregar equipo')}
      <label class="eqp-reg-excel"><i class="ic ic-bandeja"></i> Importar desde Excel<input type="file" accept=".xlsx,.xls" data-recibe="equipos" onchange="handleImportEquipos(event)" hidden></label>
      ${isAdmin() ? op('abrirOrdenar()', 'ajustes', 'Ordenar equipos (MT / BT)') + op('abrirClaseA()', 'grafica', 'Marcar los clase A') : ''}</div>` : ''}</div>`;
}

// Lista de equipos (rediseño elegido por el equipo, "barra y listas"). Con `ficha`, el equipo abierto va a la derecha
// en la compu; en el celular se ve solo la ficha.
export function renderListaEquipos(ficha = null) {
  const hoy = hoyLocal();
  const conEstado = state.equipos.map(eq => ({ eq, est: estadoEquipo(eq, state.records) }));
  const todos = conEstado.filter(x => !state.invArea || x.eq.area === state.invArea);
  const vista = ['memos', 'liberacion', 'fallos'].includes(state.invVista) ? state.invVista : 'equipos';
  const filtro = vista === 'equipos' ? state.inventarioFiltro || 'TODOS' : 'TODOS';
  const tab = (k, l) => `<button role="tab" aria-selected="${vista === k}" class="${vista === k ? 'active' : ''}" onclick="setInvVista('${k}')">${l}</button>`;
  return `<div class="content eqp ${ficha ? 'con-ficha' : ''}">${cabeceraEquipos(todos, filtro)}
    <div class="eqp-cuerpo"><div class="eqp-lista"><div class="inv-vistas" role="tablist">${tab('equipos', 'Equipos')}${tab('memos', `Memos <small>${state.memosEquipos.length}</small>`)}${tab('liberacion', 'Liberación')}${tab('fallos', 'Fallos')}</div>
      ${vista === 'memos' ? renderMemosEquipos() : vista === 'liberacion' ? renderLiberacion() : vista === 'fallos' ? renderFallos() : listaPorEstado(todos, filtro, hoy)}</div>
      ${ficha ? renderFichaEquipo(ficha) : ''}</div></div>`;
}

function listaPorEstado(todos, filtro, hoy) {
  const sinArea = state.equipos.filter(eq => !eq.area);
  const pendCampos = pendientesDevolverCampos(state.equipos, state.records);
  let html = `<div class="inv-buscar"><label class="eqp-busca"><i class="ic ic-buscar"></i><input class="search-input" placeholder="Serie, viñeta o modelo" aria-label="Buscar equipo" value="${esc(state.inventarioSearch)}" oninput="setInvSearch(this.value)" ${state.inventarioSearch ? 'data-active="true"' : ''}><button type="button" class="esc-abrir" onclick="abrirEscaner()" title="Escanear la viñeta" aria-label="Escanear la viñeta"><i class="ic ic-escanear"></i></button></label>${menuRegistrar()}</div>`;
  if (sinArea.length) html += `<div class="aviso aviso-amarillo inv-aviso"><i class="ic ic-alerta"></i><span>${sinArea.length} ${sinArea.length === 1 ? 'equipo no tiene' : 'equipos no tienen'} área dueña (MT o BT) y no se pueden prestar ni devolver.</span>
    ${isAdmin() ? '<button class="b b-g" onclick="abrirOrdenar()">Ordenar equipos</button>' : '<span>Pídele al administrador que los ordene.</span>'}</div>`;
  if (pendCampos.length) html += `<div class="aviso aviso-azul inv-aviso"><i class="ic ic-info"></i><span>${pendCampos.length} ${pendCampos.length === 1 ? 'equipo ya no está instalado pero sigue como prestado' : 'equipos ya no están instalados pero siguen como prestados'} a Campos y Servicios: ${pendCampos.map(e => esc(e.serie)).join(', ')}.</span>
    <button class="b b-g" onclick="regularizarDevolucionesCampos()">Registrar devolución</button></div>`;
  if (!state.equipos.length) return html + '<div class="empty"><div class="empty-icon"><i class=ic-equipos></i></div><div class="empty-text">El inventario está vacío. Agrega el primero desde Registrar.</div></div>';

  const visibles = todos.filter(({ eq, est }) => (filtro === 'TODOS' || tramoDe(est) === filtro) && coincideBusqueda(eq, state.inventarioSearch));
  if (!visibles.length) return html + '<div class="empty"><div class="empty-icon"><i class=ic-buscar></i></div><div class="empty-text">Ningún equipo coincide. Prueba con otra serie, estado o área.</div></div>';
  const de = k => visibles.filter(x => x.est.clave === k).sort((a, b) => String(a.eq.serie).localeCompare(String(b.eq.serie)));
  const retiro = x => String(x.est.inst.fechaRetiro || '9').slice(0, 10);
  // En campo, primero el que se retira antes (los atrasados arriba); prestados, juntos los de quien los tiene
  const grupos = {
    disponible: ['Disponibles', de('disponible')], campo: ['En campo', de('campo').sort((a, b) => retiro(a).localeCompare(retiro(b)))],
    prestado: ['Prestados', de('prestado').sort((a, b) => String(a.est.tenedor).localeCompare(String(b.est.tenedor)))],
    mantenimiento: ['En mantenimiento', de('mantenimiento')], fuera: ['Fuera de servicio', de('fuera')],
  };
  const grupo = k => { const [t, items] = grupos[k]; return items.length ? `<section class="eq-grupo ${k}"><div class="eq-grupo-t">${t} <span>${items.length}</span></div><div class="eq-lista">${items.map(x => filaEquipo(x, hoy)).join('')}</div></section>` : ''; };
  const col1 = ['disponible', 'prestado'].map(grupo).join(''); const col2 = ['campo', 'mantenimiento', 'fuera'].map(grupo).join('');
  html += `<div class="eqp-grupos ${col1 && col2 ? '' : 'una'}">${col1 ? `<div>${col1}</div>` : ''}${col2 ? `<div>${col2}</div>` : ''}</div>`;
  const vieja = enSedeVieja(state.equipos).length;
  if (isAdmin() && vieja) html += `<div class="inv-pie"><button class="b b-g" onclick="pasarAPlantelCentral()"><i class="ic ic-check"></i> Pasar ${vieja} de la Cucumacayán a Plantel Central</button></div>`;
  return html;
}

// Memos guardados, del más reciente al más antiguo
function renderMemosEquipos() {
  if (!state.memosEquipos.length) return '<div class="empty"><div class="empty-icon"><i class=ic-archivo></i></div><div class="empty-text">Todavía no hay memos. Se guardan al registrar un préstamo o una devolución.</div></div>';
  return '<div class="memo-guardados">' + state.memosEquipos.map(m => {
    const n = (m.equipos || []).length;
    return `<div class="memo-item"><div class="memo-item-main">
        <div class="memo-item-top"><span class="tg e-sin ${m.tipo === 'prestamo' ? 'azul' : 'verde'}">${m.tipo === 'prestamo' ? 'Préstamo' : 'Devolución'}</span><b>${esc(m.de)} → ${esc(m.a)}</b></div>
        <div class="memo-item-sub">${fmtDate(m.fecha)}${m.hora ? ' · ' + esc(m.hora) : ''} · ${n} ${n === 1 ? 'equipo' : 'equipos'} · ${esc(m.registradoPor || '')}</div>
        <div class="memo-item-series">${(m.equipos || []).map(e => esc(e.serie)).join(', ')}</div>
        ${m.nota ? `<div class="memo-item-nota">${esc(m.nota)}</div>` : ''}
      </div><div class="memo-item-btns"><button class="b b-g" onclick="reimprimirMemoEquipos(${jsArg(m.id)})"><i class="ic ic-archivo"></i> Memo</button>${botonFirmas('equipos', m)}</div></div>`;
  }).join('') + '</div>';
}

// Flujo de un memo nuevo: tipo, de → para, equipos y nota
export function renderMemoNuevo() {
  const m = state.memoNuevo;
  const esPrestamo = m.tipo === 'prestamo';
  const opcionesDe = esPrestamo ? AREAS_DUENAS : AREAS_MOVIMIENTO;
  const opcionesA = (esPrestamo ? AREAS_MOVIMIENTO : AREAS_DUENAS).filter(a => a !== m.de);
  const chips = (campo, opciones, valor) => `<div class="memo-chips">${opciones.map(a => `<button class="${valor === a ? 'active' : ''}" onclick="setMemoNuevo(${jsArg(campo)}, ${jsArg(a)})">${esc(a)}</button>`).join('')}</div>`;
  const lista = state.equipos.filter(eq => coincideBusqueda(eq, m.busqueda)).map(eq => ({ eq, motivo: motivoNoMovimiento(eq, m, state.records) }));
  const elegibles = lista.filter(x => !x.motivo);
  const noElegibles = lista.filter(x => x.motivo);
  const todosSel = elegibles.length && elegibles.every(x => m.sel.includes(x.eq.id));

  let html = `<div class="content memo-nuevo">
    <div class="memo-nuevo-head"><button class="btn-link" onclick="cerrarMemoNuevo()"><i class="ic ic-chevron-left"></i> Equipos</button><h2>Nuevo memo</h2></div>
    <div class="bloque"><div class="memo-paso">1. ¿Qué vas a registrar?</div>
      <div class="segmento segmento-ancho"><button class="${esPrestamo ? 'active' : ''}" onclick="setMemoNuevo('tipo', 'prestamo')">Préstamo</button><button class="${!esPrestamo ? 'active' : ''}" onclick="setMemoNuevo('tipo', 'devolucion')">Devolución</button></div></div>
    <div class="bloque"><div class="memo-paso">2. ${esPrestamo ? '¿De qué área sale y a quién se presta?' : '¿Quién lo devuelve y a qué área regresa?'}</div>
      <div class="memo-campo"><label>${esPrestamo ? 'Entrega' : 'Entrega (quien lo tiene)'}</label>${chips('de', opcionesDe, m.de)}</div>
      <div class="memo-campo"><label>Recibe</label>${chips('a', opcionesA, m.a)}</div></div>
    <div class="bloque"><div class="memo-paso">3. Equipos <span class="memo-cuenta">${m.sel.length} ${m.sel.length === 1 ? 'elegido' : 'elegidos'}</span></div>
      <div class="search-wrap"><span class="search-icon"><i class="ic ic-buscar"></i></span><input id="memo-buscar" class="search-input" placeholder="Buscar serie, viñeta o modelo" value="${esc(m.busqueda)}" oninput="setMemoBusqueda(this.value)"></div>`;
  if (esPrestamo && m.a === CAMPOS) html += '<div class="memo-ayuda">A Campos y Servicios se le pueden entregar equipos de cualquier área. Al retirarlos de campo regresan solos a su área.</div>';
  if (!elegibles.length) html += `<div class="memo-vacio">${esPrestamo ? `No hay equipos ${m.a === CAMPOS ? '' : 'de ' + esc(m.de) + ' '}disponibles para prestar.` : `${esc(m.de)} no tiene equipos prestados de ${esc(m.a)} para devolver.`}</div>`;
  else {
    // Elegidos siempre a la vista (se quitan con ×); la lista va en una caja desplegable con su propio scroll
    const elegidos = m.sel.map(id => state.equipos.find(x => x.id === id)).filter(Boolean);
    if (elegidos.length) html += `<div class="memo-sel-chips">${elegidos.map(eq => `<span class="memo-sel-chip">${esc(eq.serie)}<button onclick="toggleEquipoMemo(${jsArg(eq.id)})" title="Quitar">×</button></span>`).join('')}</div>`;
    const abierta = m.listaAbierta !== false || !!m.busqueda;
    html += `<div class="memo-lista ${abierta ? 'abierta' : ''}">
      <div class="memo-lista-head"><button class="memo-lista-toggle" onclick="toggleListaMemo()"><i class="ic ic-chevron-down"></i> ${abierta ? 'Ocultar' : 'Ver'} equipos disponibles (${elegibles.length})</button>
        <button class="btn-link memo-todos" onclick="seleccionarTodosMemo(${esc(JSON.stringify(elegibles.map(x => x.eq.id)))})">${todosSel ? 'Quitar todos' : 'Elegir todos'}</button></div>`;
    if (abierta) html += '<div class="memo-eqs">' + elegibles.map(({ eq }) => {
      const sel = m.sel.includes(eq.id);
      const inst = state.records.find(r => r.equipoId === eq.id && !r.retirado);
      return `<button class="memo-eq ${sel ? 'sel' : ''}" onclick="toggleEquipoMemo(${jsArg(eq.id)})"><span class="memo-check">${sel ? '<i class="ic ic-check"></i>' : ''}</span>
        <span class="memo-eq-main"><b>${esc(eq.serie)}</b>${eq.vineta ? ` · ${esc(eq.vineta)}` : ''}<small>${esc(eq.modelo || '')}${eq.area !== m.de && esPrestamo ? ` · de ${esc(eq.area)} (${esc(eq.sede || '')})` : ''}${!esPrestamo && eq.prestadoFecha ? ' · prestado desde ' + fmtDate(eq.prestadoFecha) : ''}</small></span>
        ${inst ? `<span class="tg ambar">En campo · #${esc(inst.caso || '?')}</span>` : ''}${(eq.condicion || 'bueno') === 'detalles' ? '<span class="tg ambar e-ojo">Con detalles</span>' : ''}</button>`;
    }).join('') + '</div>';
    html += '</div>';
  }
  if (noElegibles.length) {
    html += `<details class="memo-no"><summary>No se pueden elegir (${noElegibles.length})</summary>${noElegibles.map(({ eq, motivo }) => `<div class="memo-no-fila"><b>${esc(eq.serie)}</b><span>${esc(motivo)}</span></div>`).join('')}</details>`;
  }
  html += `</div>
    <div class="bloque"><div class="memo-paso">4. Nota (opcional)</div><textarea class="memo-nota" placeholder="Ej.: para la campaña de octubre" oninput="setMemoNuevo('nota', this.value)">${esc(m.nota)}</textarea></div>
    <div class="memo-pie"><div><b>${esPrestamo ? 'Préstamo' : 'Devolución'} · ${esc(m.de)} → ${esc(m.a)}</b><small>${m.sel.length > 1 ? `Memo de lote con ${m.sel.length} equipos` : m.sel.length === 1 ? 'Memo individual' : 'Elige al menos un equipo'}</small></div>
      <button class="b b-p" onclick="confirmarMemoNuevo()" ${m.sel.length ? '' : 'disabled'}><i class="ic ic-archivo"></i> Registrar y generar memo</button></div>
  </div>`;
  return html;
}

// Ordenar el inventario: se marcan los equipos de CPT MT; todos los demás son de CPT BT (solo cambia el área)
export function renderOrdenar() {
  const o = state.ordenar;
  const plan = planOrdenar(state.equipos, state.records, o.mt);
  const lista = [...state.equipos].sort((a, b) => Number(b.area === 'CPT MT') - Number(a.area === 'CPT MT') || (a.serie || '').localeCompare(b.serie || '')) // no se reordena al marcar
    .filter(eq => coincideBusqueda(eq, o.busqueda));
  let html = `<div class="content memo-nuevo"><div class="memo-nuevo-head"><button class="btn-link" onclick="volverEquipos()"><i class="ic ic-chevron-left"></i> Equipos</button><h2>Ordenar equipos</h2></div>
    <div class="bloque"><p class="memo-ayuda">Marca solo los equipos que son de <b>CPT MT</b>. Todos los demás quedan como <b>CPT BT</b>. Solo se corrige el área: todos siguen en Plantel Central.</p>
      <div class="ordenar-resumen"><div><b>${o.mt.length}</b><span>CPT MT</span></div><div><b>${state.equipos.length - o.mt.length}</b><span>CPT BT</span></div></div>
      <div class="search-wrap"><span class="search-icon"><i class="ic ic-buscar"></i></span><input id="ordenar-buscar" class="search-input" placeholder="Buscar serie, viñeta o modelo" value="${esc(o.busqueda)}" oninput="setOrdenarBusqueda(this.value)"></div>
      <div class="memo-lista abierta"><div class="memo-eqs">${lista.map(eq => {
        const mt = o.mt.includes(eq.id);
        const est = estadoEquipo(eq, state.records);
        const nota = '';
        return `<button class="memo-eq ${mt ? 'sel' : ''}" onclick="toggleOrdenarMT(${jsArg(eq.id)})"><span class="memo-check">${mt ? '<i class="ic ic-check"></i>' : ''}</span>
          <span class="memo-eq-main"><b>${esc(eq.serie)}</b>${eq.vineta ? ` · ${esc(eq.vineta)}` : ''}<small>${mt ? 'CPT MT' : 'CPT BT'} · ${esc(est.clave === 'disponible' ? eq.sede || 'Plantel Central' : est.label)}</small></span>${nota}</button>`;
      }).join('')}</div></div></div>
    <div class="memo-pie"><div><b>${o.mt.length} de CPT MT · ${state.equipos.length - o.mt.length} de CPT BT</b><small>${plan.length ? `${plan.length} ${plan.length === 1 ? 'cambio' : 'cambios'}` : 'Sin cambios'}</small></div>
      <button class="b b-p" onclick="guardarOrdenar()" ${plan.length ? '' : 'disabled'}><i class="ic ic-check"></i> Guardar</button></div>
  </div>`;
  return html;
}
