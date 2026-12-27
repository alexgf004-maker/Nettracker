// Ficha de un equipo (rediseño elegido por el equipo, "barra y listas"): dónde está ahora, qué se puede hacer con él,
// sus datos y un solo historial con todo lo que le ha pasado. En la compu va a la derecha de la lista; en el celular, sola.
import { CONDICIONES, isAdmin } from '../config.js';
import { conTildes } from '../domain/fallos-equipos.js';
import { eventosEquipo, fallasEquipo, FILTROS_HISTORIAL } from '../domain/historial-equipo.js';
import { CAMPOS, esClaseA, estadoEquipo, motivoNoDevolucion, motivoNoPrestamo, tenedor } from '../domain/inventario.js';
import { equipoEnCampo } from '../domain/liberacion.js';
import { diasEntre, hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { badgeSt } from '../ui.js';
import { calcSt, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { hayClaseA } from './clase-a.js';

const esc = s => escapeHtml(s ?? '');
export const COLOR_ESTADO = { disponible: 'dis', campo: 'cam', prestado: 'pre', mantenimiento: 'man', fuera: 'roj' };
export const ICONO_ESTADO = { disponible: 'equipos', campo: 'antena', prestado: 'repetir', mantenimiento: 'llave', fuera: 'octagon-x' };
export const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
const condicion = k => CONDICIONES.find(c => c.key === (k || 'bueno'));
const etiquetaCondicion = k => condicion(k)?.label || k || 'Bueno';

// Retiro del equipo en campo: texto y color de su etiqueta (los mismos plazos de Liberación)
export function etiquetaRetiro(c) {
  if (c.estado === 'sinFecha') return ['gris', 'Sin fecha de retiro'];
  if (c.estado === 'atrasado') return ['roj', `${-c.faltan} ${c.faltan === -1 ? 'día' : 'días'} tarde`];
  return [c.estado === 'pronto' ? 'man' : 'cam', c.faltan === 0 ? 'Retiro hoy' : `Retiro ${dm(c.ret)}`];
}

// Qué pasa con el equipo ahora mismo
function dondeEsta(eq, est, hoy) {
  if (est.clave === 'campo') {
    const c = equipoEnCampo(eq, est, hoy); const total = c.ini && c.ret ? Math.max(1, diasEntre(c.ini, c.ret)) : null;
    const van = c.ini ? Math.max(0, diasEntre(c.ini, hoy)) : null;
    const quien = eq.prestado ? (est.tenedor === CAMPOS ? 'Lo tiene Campos y Servicios' : `Prestado a ${esc(est.tenedor)}`) : '';
    return `<button class="eqf-caja eqf-donde" onclick="abrirInstalacionLib(${jsArg(est.inst.id)})" title="Abrir la instalación">
      <span class="eqf-donde-t"><b>${esc(est.inst.lugar || 'En campo')}</b><span>${esc(est.inst.caso || 'Sin caso')} <i class="ic ic-chevron-right"></i></span></span>
      ${total !== null && van !== null ? `<span class="eqf-dias"><span>${c.estado === 'atrasado' ? etiquetaRetiro(c)[1] : `Día ${van} de ${total}`}</span><span class="eqf-barra"><i class="${etiquetaRetiro(c)[0]}" style="width:${Math.min(100, Math.round(van * 100 / total))}%"></i></span></span>` : ''}
      <small>Instalado el ${fmtDate(c.ini)}, ${c.ret ? `retiro el ${fmtDate(c.ret)}` : 'sin fecha de retiro'}</small>${quien ? `<small>${quien}</small>` : ''}</button>`;
  }
  const ultima = [...(eq.historialCondicion || [])].reverse().find(h => h.condicionNueva === eq.condicion);
  const [titulo, sub] = est.clave === 'prestado' ? [`Lo tiene ${est.tenedor}`, eq.prestadoFecha ? `Prestado desde el ${fmtDate(eq.prestadoFecha)}` : 'Sin fecha de préstamo']
    : est.clave === 'disponible' ? [`Guardado en ${eq.sede || 'Plantel Central'}`, est.conDetalles ? 'Con detalles: se puede prestar con aviso' : 'Listo para instalar o prestar']
      : [est.label, [ultima ? `Desde el ${fmtDate(ultima.fecha)}` : '', ultima?.nota].filter(Boolean).join(', ') || 'Sin fecha registrada'];
  return `<div class="eqf-caja eqf-donde"><span class="eqf-donde-t"><b>${esc(titulo)}</b></span><small>${esc(sub)}</small></div>`;
}

// Acciones: las mismas de siempre; la que no se puede sale apagada y debajo se dice por qué
function acciones(eq, est) {
  const enCampo = est.clave === 'campo'; const mant = (eq.condicion || 'bueno') === 'mantenimiento';
  const noMueve = eq.prestado ? motivoNoDevolucion(eq, tenedor(eq), eq.area, state.records) : motivoNoPrestamo(eq, eq.area, state.records);
  const b = (icono, texto, nombre, onclick, apagado = false) => `<button aria-label="${nombre}" title="${nombre}" ${apagado ? 'disabled' : `onclick="${onclick}"`}><i class="ic ic-${icono}"></i>${texto}</button>`;
  const motivos = [noMueve ? `No se puede ${eq.prestado ? 'devolver' : 'prestar'}: ${noMueve.charAt(0).toLowerCase() + noMueve.slice(1)}` : '', enCampo && !mant ? 'A revisión se envía cuando se retire de campo' : ''].filter(Boolean);
  return `<div class="eqf-acc">
    ${eq.prestado ? b('check', 'Devolver', 'Registrar devolución', `registrarDevolucion(${jsArg(eq.id)})`, !!noMueve) : b('repetir', 'Prestar', 'Registrar préstamo', `registrarPrestamo(${jsArg(eq.id)})`, !!noMueve)}
    ${b('ajustes', 'Condición', 'Actualizar condición', `openCondicionModal(${jsArg(eq.id)})`)}
    ${mant ? b('llave', 'Ficha', 'Registrar ficha de mantenimiento', `openMantModal(${jsArg(eq.id)})`) : b('llave', 'Revisión', 'Enviar a revisión', `openRevisionModal(${jsArg(eq.id)})`, enCampo)}
    ${b('archivo', 'Hoja de vida', 'Exportar hoja de vida', `exportHojaVida(${jsArg(eq.id)})`)}</div>
  ${motivos.length ? `<div class="eqf-motivo">${esc(motivos.join('. '))}.</div>` : ''}`;
}

function datos(eq) {
  const d = (l, v) => `<div><small>${l}</small><b>${v}</b></div>`;
  return `<section class="eqf-caja"><div class="eqf-t">Datos${isAdmin() ? `<button class="eqf-link" onclick="editEquipo(${jsArg(eq.id)})"><i class="ic ic-editar"></i> Editar equipo</button>` : ''}</div>
    <div class="eqf-datos">${d('Modelo', `${esc(eq.modelo || '—')}${esClaseA(eq) ? '<em>Clase A, mide DA y DF</em>' : hayClaseA() ? '<em>No es clase A</em>' : ''}`)}${d('Viñeta', esc(eq.vineta || '—'))}${d('Área dueña', eq.area ? esc(eq.area) : '<span class="falta">Sin área</span>')}${d('Condición', esc(etiquetaCondicion(eq.condicion)))}
      ${d('Sede', esc(eq.sede || 'Plantel Central'))}${d('Registrado', `${fmtDate(eq.fechaRegistro)}${eq.creadoPor ? `<em>${esc(eq.creadoPor)}</em>` : ''}`)}</div>
    ${eq.notas ? `<div class="eqf-notas"><small>Notas</small>${esc(eq.notas)}</div>` : ''}</section>`;
}

const boton = (onclick, icono, texto, clase = '') => `<button class="eqf-mini ${clase}" onclick="${onclick}"><i class="ic ic-${icono}"></i> ${texto}</button>`;
const borrar = onclick => (isAdmin() ? `<button class="eqf-mini rojo" onclick="${onclick}" title="Eliminar este registro" aria-label="Eliminar este registro"><i class="ic ic-borrar"></i></button>` : '');

// Un renglón del historial: [color, ícono, título, líneas, botones o etiquetas]
function evento(eq, e) {
  const x = e.dato; const id = jsArg(eq.id);
  if (e.tipo === 'instalacion') {
    const malas = (x.descargas || []).filter(d => d.medicionOk === false); const desc = (x.descargas || []).length;
    const fin = x.retirado ? `Retirado el ${fmtDate(x.fechaRetiroReal || x.fechaRetiro)}${x.retiradoPor ? ` por ${esc(x.retiradoPor)}` : ''}` : x.fechaRetiro ? `Retiro el ${fmtDate(x.fechaRetiro)}` : 'Sin fecha de retiro';
    return ['cam', 'antena', `Instalado en ${esc(x.lugar || 'sin lugar')}`, [`${esc(x.caso || 'Sin caso')}. ${fin}`,
      x.retirado && x.fallas?.length ? `<span class="mal">Falla física: ${esc(x.fallas.join(', '))}${x.descripcionFalla ? `. ${esc(x.descripcionFalla)}` : ''}</span>` : '',
      ...malas.map(d => `<span class="mal">Fallo de medición (${fmtDate(d.fecha)}): ${esc(conTildes((d.fallasMedicion || []).join(', ')))}${d.descripcionFalla ? `. ${esc(d.descripcionFalla)}` : ''}</span>`)],
    `${badgeSt(calcSt(x))}${desc ? `<span class="badge badge-gray">${desc} ${desc === 1 ? 'descarga' : 'descargas'}</span>` : ''}${desc && !malas.length && x.descargas.every(d => d.medicionOk === true) ? '<span class="badge badge-green">Medición OK</span>' : ''}${x.retirado && x.sinProblema ? '<span class="badge badge-green">Sin problemas</span>' : ''}${x.retirado && x.descargaPendiente ? boton(`openDescargaModal(${jsArg(x.id)})`, 'descargar', 'Descarga pendiente', 'ambar') : ''}`];
  }
  if (e.tipo === 'movimiento') {
    const p = x.tipo === 'prestamo';
    return [p ? 'pre' : 'dis', p ? 'repetir' : 'check', p ? `Prestado a ${esc(x.a)}` : `Devuelto por ${esc(x.de)}`, [`${esc(x.de)} → ${esc(x.a)}${x.registradoPor ? `. ${esc(x.registradoPor)}` : ''}`, esc(x.nota || '')],
      `${boton(`generarMemo(${id}, ${e.idx})`, 'archivo', 'Memo PDF')}${boton(`emailMemo(${id}, ${e.idx})`, 'correo', 'Correo')}${borrar(`eliminarMovimiento(${id}, ${e.idx})`)}`];
  }
  if (e.tipo === 'condicion') return ['gris', 'ajustes', `Condición: ${esc(etiquetaCondicion(x.condicionNueva))}`, [`Antes: ${esc(etiquetaCondicion(x.condicionAnterior))}${x.registradoPor ? `. ${esc(x.registradoPor)}` : ''}`, esc(x.nota || '')], borrar(`eliminarCondicion(${id}, ${e.idx})`)];
  const res = { resuelto: ['badge-green', 'Resuelto'], sin_solucion: ['badge-red', 'Sin solución'] }[x.resultado] || ['badge-yellow', 'Pendiente'];
  return ['man', 'llave', esc(x.descripcion || 'Mantenimiento'), [x.accion ? `Acción: ${esc(x.accion)}` : '', esc(x.observaciones || ''), [x.fechaResolucion ? `Terminó el ${fmtDate(x.fechaResolucion)}` : '', esc(x.registradoPor || '')].filter(Boolean).join('. ')],
    `<span class="badge ${res[0]}">${res[1]}</span>${x.envioRevision ? boton(`memoRevision(${id}, ${e.idx})`, 'archivo', 'Memo de envío') + boton(`editarRevision(${id}, ${e.idx})`, 'editar', 'Editar') : ''}`];
}

const VER = 6; // eventos a la vista antes de "Ver todo"
function historial(eq) {
  const todos = eventosEquipo(eq, state.records); const tab = FILTROS_HISTORIAL[state.eqDetalleTab] ? state.eqDetalleTab : 'general';
  const de = k => todos.filter(e => FILTROS_HISTORIAL[k].includes(e.tipo));
  const lista = de(tab); const visibles = state.eqHistTodo ? lista : lista.slice(0, VER);
  const chips = [['general', 'Todo'], ['instalaciones', 'Instalaciones'], ['movimientos', 'Préstamos'], ['mantenimiento', 'Mantenimiento']];
  const f = fallasEquipo(eq, state.records);
  const conteo = (t, l) => (l.length ? `<div><b>${t}</b>${l.map(([n, c]) => `<span>${esc(conTildes(n))} <em>${c}</em></span>`).join('')}</div>` : '');
  return `<section class="eqf-caja"><div class="eqf-t">Historial</div>
    <div class="eqf-chips" role="tablist">${chips.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" onclick="setEqDetalleTab('${k}')">${l} <b>${de(k).length}</b></button>`).join('')}</div>
    ${tab === 'instalaciones' && (f.nFisicas || f.nMedicion) ? `<div class="eqf-fallas"><p>${f.nFisicas} con falla física y ${f.nMedicion} con fallo de medición, de ${f.retiradas} ${f.retiradas === 1 ? 'retirada' : 'retiradas'}</p>${conteo('Fallas físicas', f.fisicas)}${conteo('Fallos de medición', f.medicion)}</div>` : ''}
    ${visibles.length ? `<ol class="eqf-linea">${visibles.map(e => { const [color, icono, titulo, lineas, extra] = evento(eq, e);
      return `<li><span class="eqf-p ${color}"><i class="ic ic-${icono}"></i></span><div class="eqf-ev"><div class="eqf-ev-t"><b>${titulo}</b><time>${fmtDate(e.fecha)}</time></div>${lineas.filter(Boolean).map(l => `<small>${l}</small>`).join('')}${extra ? `<div class="eqf-extra">${extra}</div>` : ''}</div></li>`; }).join('')}</ol>` : '<div class="eqf-vacio">Todavía no hay nada registrado aquí.</div>'}
    ${lista.length > VER ? `<button class="eqf-mas" onclick="verTodoHistorial()">${state.eqHistTodo ? 'Ver solo lo último' : `Ver todo (${lista.length})`}</button>` : ''}</section>`;
}

export function renderFichaEquipo(eq) {
  const est = estadoEquipo(eq, state.records);
  const pend = state.records.some(r => r.equipoId === eq.id && r.retirado && r.descargaPendiente);
  return `<aside class="eqf" data-equipo="${esc(eq.id)}"><div class="eqf-cab"><h2>${esc(eq.serie)}</h2>
      <span class="eqf-tags"><span class="pil ${COLOR_ESTADO[est.clave]}">${est.clave === 'prestado' ? 'Prestado' : esc(est.label)}</span>${est.conDetalles ? '<span class="pil man e-ojo">Con detalles</span>' : ''}${pend ? '<span class="pil man">Descarga pendiente</span>' : ''}</span>
      <button class="eqf-cerrar" onclick="volverEquipos()" title="Cerrar la ficha" aria-label="Cerrar la ficha"><i class="ic ic-x"></i></button></div>
    ${dondeEsta(eq, est, hoyLocal())}${acciones(eq, est)}${datos(eq)}${historial(eq)}
    ${isAdmin() ? `<button class="eqf-eliminar" onclick="delEquipo(${jsArg(eq.id)})">Eliminar del inventario</button>` : ''}</aside>`;
}
