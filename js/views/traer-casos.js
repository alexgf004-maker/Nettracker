// "Traer casos del equipo" (propuesta A, elegida por el equipo): los dos archivos, cuántos casos entran, lo que no cuadra
// entre ellos con lo más probable ya marcado y en qué van los activos. Acciones: actions/traer-casos.js
import { interfazTraer, planVista } from '../actions/traer-casos.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`; const dma = f => String(f || '').split('-').reverse().join('/');
const link = (t, f, nombre = '') => `<button type="button" class="eqf-link" ${nombre ? `aria-label="${esc(nombre)}"` : ''} onclick="${f}">${t}</button>`;
const VISTAS = 5; const MAX_LISTA = 60;
const cabeza = (sub, dentro = '') => `<div class="hero banda ${dentro ? 'con-n' : ''} tra-cab"><h1 class="hero-titulo">Traer casos del equipo</h1><p>${sub}</p>${dentro ? `<div class="cab-n">${dentro}</div>` : ''}</div>`;

export function renderTraerCasos() {
  const u = interfazTraer(); const p = planVista();
  return `<div class="content tra">${p ? resumen(u, p) : archivos(u)}</div>`;
}

// ── Elegir los archivos ──
function archivos(u) {
  const fila = (t, sub, x) => `<div class="tra-f"><span class="tra-ok ${x ? 'si' : ''}">${x ? ic('check') : ''}</span><div><b>${t}</b><small>${x ? esc(x.archivo) : sub}</small></div></div>`;
  const listo = u.listo ? `<div class="cft-av verde tra-listo" role="status">${ic('check')}<span><b>Listo.</b> Entraron ${cuantos(u.listo.activos, 'activo', 'activos')} y ${cuantos(u.listo.cerrados, 'cerrado', 'cerrados')}${u.listo.completan ? (u.listo.completan === 1 ? ', y se completó 1 que ya estaba' : `, y se completaron ${u.listo.completan} que ya estaban`) : ''}. ${link('Ver los activos', "switchTab('control')")}</span></div>` : '';
  const ultimo = u.ultimo ? `<section class="eqf-caja tra-ultimo"><div><b>${cuantos(u.ultimo.n, 'caso traído', 'casos traídos')} el ${dma(u.ultimo.fecha)}</b><small>${esc(u.ultimo.por || '')}. Al deshacer se quedan los que ya se trabajaron en la app.</small></div>${link(u.guardando ? 'Deshaciendo…' : 'Deshacer', 'deshacerTraer()')}</section>` : '';
  const falta = !u.mci && !u.control ? 'Elegir los archivos' : u.mci ? 'Elegir el Control general' : 'Elegir el MCI';
  return `${cabeza('Los que se llevaban en Excel, para no pasarlos uno por uno')}${listo}
    ${u.listo ? '' : `<section class="eqf-caja"><div class="eqf-t">Hacen falta dos archivos</div>${fila('MCI', 'El más reciente, con sus hojas DATA AL', u.mci)}${fila('Control general', 'El que trae Seguimiento de casos FT', u.control)}
      <label class="inst-prim tra-elegir ${u.leyendo ? 'apagado' : ''}">${u.leyendo ? 'Leyendo…' : falta}<input type="file" accept=".xlsx,.xlsm,.xls" multiple hidden ${u.leyendo ? 'disabled' : ''} onchange="leerTraer(this.files); this.value=''"></label>
      <p class="cft-nota">Antes de guardar se ve todo lo que va a entrar.</p></section>`}${ultimo}`;
}

// ── Lo que va a entrar ──
function resumen(u, p) {
  const n = (v, t) => `<div class="hero-kpi"><b>${v}</b><span>${t}</span></div>`;
  const boton = `<button type="button" class="inst-prim" ${p.total && !u.guardando ? '' : 'disabled'} onclick="guardarTraer()">${u.guardando ? 'Guardando…' : p.total ? `Traer ${p.total === 1 ? 'el caso' : `los ${p.total} casos`}` : 'Ya está todo en la app'}</button>`;
  return `${cabeza(`MCI del ${dma(u.mci.fecha)} y Control general. ${link('Cambiar archivos', 'otrosArchivosTraer()')}`, `<div class="hero-kpis">${n(p.activos.length, 'activos')}${n(p.cerrados.length, 'cerrados, al historial')}${n(p.completan.length, 'ya estaban, se completan')}${n(p.porDecidir.length, 'por decidir')}</div>`)}
    ${noCoinciden(p)}${decidir(u, p)}${entran(u, p)}<div class="tra-pie"><span>Lo que ya está en la app no se cambia. Se puede deshacer.</span>${boton}</div>`;
}

function decidir(u, p) {
  const l = p.porDecidir.flatMap(c => c.dudas.filter(d => d.opciones).map(d => ({ c, d }))); if (!l.length) return '';
  const fila = ({ c, d }) => { const v = u.elegido[c.codigo]?.[d.k] ?? d.valor;
    return `<div class="tra-f tra-q"><div><b>${esc(c.codigo)}</b>${c.nombre ? ` <span>${esc(c.nombre)}</span>` : ''}<small>${esc(d.porque)}</small></div><div class="segmento" role="group" aria-label="${esc(c.codigo)}: ${esc(d.porque)}">${d.opciones.map(([k, t]) => `<button type="button" class="${k === v ? 'active' : ''}" aria-pressed="${k === v}" onclick="elegirTraer(${jsArg(c.codigo)}, ${jsArg(d.k)}, ${jsArg(k)})">${esc(t)}</button>`).join('')}</div></div>`; };
  const resto = l.length - VISTAS;
  return `<section class="eqf-caja"><div class="eqf-t">Por decidir</div><p class="cft-nota">Los dos archivos no dicen lo mismo o falta un dato. Ya viene marcado lo más probable.</p>${(u.todas ? l : l.slice(0, VISTAS)).map(fila).join('')}${resto > 0 ? `<div class="tra-mas">${link(u.todas ? 'Ver menos' : resto === 1 ? 'Ver el otro' : `Ver los otros ${resto}`, 'verTodasTraer()')}</div>` : ''}</section>`;
}

// Los que ya están en la app y los archivos dicen otra cosa: no se cambia nada solo, se corrige en el que esté mal
function noCoinciden(p) {
  if (!p.difieren.length) return '';
  const fila = c => { const ya = p.enApp(c); return `<div class="tra-f tra-dif" data-codigo="${esc(c.codigo)}"><div><b>${esc(c.codigo)}</b>${c.nombre ? ` <span>${esc(c.nombre)}</span>` : ''}${c.difiere.map(t => `<small>${esc(t)}</small>`).join('')}</div>${c.comoFT ? link('Llevarlo como FT', `traerComoFT(${jsArg(c.codigo)})`) : ''}${link('Abrir', ya.clave === 'reclamo' ? `irAReclamo(${jsArg(ya.id)})` : `irACaso(${jsArg(ya.clave)}, ${jsArg(ya.id)})`)}</div>`; };
  return `<section class="eqf-caja"><div class="eqf-t">No coinciden con la app (${p.difieren.length})</div><p class="cft-nota">Ya están en la app y los archivos dicen otra cosa. No se cambia nada solo: abre cada uno y corrige el que esté mal.</p>${p.difieren.map(fila).join('')}</section>`;
}

function entran(u, p) {
  const caso = c => `<div class="tra-c"><b>${esc(c.codigo)}</b><span>${esc(c.nombre || 'Sin nombre')}${c.abiertoAqui ? '<small>En la app sigue abierto y en los archivos ya cerró</small>' : ''}</span><em class="${c.que === 'activo' && c.vencido ? 'mal' : ''}">${c.que === 'cerrado' ? dma(c.cierre) : c.que === 'activo' ? (c.dia === null ? 'Sin fecha' : `día ${c.dia}`) : ''}</em></div>`;
  const grupo = (k, t, nota, filas, urge = false) => { if (!filas.length) return ''; const on = !!u.abierto[k];
    return `<div class="tra-g"><button type="button" class="tra-f" aria-expanded="${on}" onclick="verGrupoTraer(${jsArg(k)})"><div><b>${filas.length} ${t}</b>${nota ? `<small class="${urge ? 'mal' : ''}">${esc(nota)}</small>` : ''}</div><span class="eqf-link">${on ? 'Ocultar' : 'Ver'}</span></button>${on ? `<div class="tra-l">${filas.slice(0, MAX_LISTA).map(caso).join('')}${filas.length > MAX_LISTA ? `<p class="cft-nota">Y ${filas.length - MAX_LISTA} más.</p>` : ''}</div>` : ''}</div>`; };
  const min = t => (/^(PTTO|MCI)/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1)); const sinFT = p.activos.filter(c => !c.ft).length;
  const abiertos = p.filas.filter(c => c.abiertoAqui).length;
  const fuera = [...new Set([...p.fuera.map(c => c.codigo), ...u.mci.otros, ...u.control.otros])];
  return `<section class="eqf-caja"><div class="eqf-t">Lo que entra</div>${p.grupos.map(g => grupo(g.titulo, `${/^(Por|Sin)/.test(g.titulo) ? '' : 'en '}${min(g.titulo)}`, g.nota, g.filas, g.urge)).join('')}
    ${grupo('cerrados', 'cerrados', 'Para el historial de cada transformador y para saber cuánto tarda cada paso', p.cerrados)}
    ${grupo('completan', p.completan.length === 1 ? 'que ya estaba' : 'que ya estaban', `Solo se llena lo que tienen vacío${abiertos ? `. ${abiertos === 1 ? '1 sigue abierto' : `${abiertos} siguen abiertos`} aquí y en los archivos ya ${abiertos === 1 ? 'cerró' : 'cerraron'}` : ''}`, p.completan)}
    ${sinFT ? `<p class="cft-nota">${cuantos(sinFT, 'reclamo entra', 'reclamos entran')} sin marcar como FT, porque no se sabe el resultado.</p>` : ''}
    ${fuera.length ? `<p class="cft-nota">No se traen: ${esc(fuera.join(', '))}.</p>` : ''}</section>`;
}
