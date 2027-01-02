// Control de casos, "FNE" (propuesta A elegida por el equipo): los que esperan la RI, los que hay que agregar al archivo
// compartido con DELSUR y los que ya están ahí. Reglas en domain/fne.js, acciones en actions/fne.js
import { compararFNE, FALTA_FNE, gruposFNE, RECURSOS_FNE, TIPOS_FNE } from '../domain/fne.js';
import { todosFT } from '../domain/expedientes.js';
import { diasEntre, hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';
import { listaFTVista } from './ft.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
const dm = f => { const t = `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`; return f.slice(0, 4) === hoyLocal().slice(0, 4) ? t : `${t}/${f.slice(0, 4)}`; };

// Lo que el FNE toma del caso
export function datosFNE(x) {
  const c = x.clave === 'reclamo' ? state.reclamos?.[x.id] || {} : x.caso || {}; const est = (x.clave === 'reclamo' ? c.estudio : x.ft?.estudio) || {};
  return { nombre: c.nombre, direccion: c.direccion || c.direccionEnte, ds: est.trafoVerificado || est.trafoCaso || c.corte || c.ct, memo: est.memo?.codigo || '' };
}
export const gruposFNEVista = () => gruposFNE(listaFTVista(hoyLocal()), datosFNE);

const args = x => `${jsArg(x.clave)}, ${jsArg(x.id)}`; const llave = f => `${f.x.clave}|${f.x.id}`;
const seccion = (k, titulo, n, cuerpo) => `<section class="eqf-caja" data-grupo="${k}"><div class="eqf-t"><span>${titulo}${n ? `<small>${n}</small>` : ''}</span></div>${cuerpo}</section>`;
const lista = (id, l) => `<datalist id="${id}">${l.map(t => `<option value="${t}"></option>`).join('')}</datalist>`;
const campo = (t, h) => `<label class="cft-campo"><span>${t}</span>${h}</label>`;

// Al tocar un caso: lo que va en su fila, para corregirlo antes de copiarlo o, si ya está en el FNE, su fecha
function editor(f) {
  const a = args(f.x); const en = ['espera', 'fecha'].includes(f.k); const texto = (k, t, v, mas = '') => campo(t, `<input id="fne-${k}" value="${esc(v)}" ${mas} onchange="setFilaFNE(${a}, '${k}', this.value)">`);
  const elegir = f.faltan.some(k => ['trabajo', 'presupuesto'].includes(k)) ? `<div class="cft-campo"><span>¿Necesita presupuesto?</span><div class="cft-par"><button type="button" class="inst-prim sec" onclick="setSolucionFT(${a}, 'trabajo', 'mayor')">Sí</button><button type="button" class="inst-prim sec" onclick="setSolucionFT(${a}, 'trabajo', 'menor')">No, lleva RI</button></div></div>`
    : `${texto('descripcion', 'Descripción de la obra', f.descripcion)}<div class="cft-par">${texto('tipo', 'Tipo de trabajo', f.tipo, 'list="fne-tipos"')}${texto('recurso', 'Recurso', f.recurso, 'list="fne-recursos"')}</div>
      <div class="cft-par">${campo('PPTO / RI', `<input id="fne-ri" value="${esc(f.ppto)}" onchange="setSolucionFT(${a}, 'ri', this.value)">`)}${texto('ds', 'Transformador', f.ds)}</div>`;
  return `<div class="fne-ed cft-form">${en ? campo('Fecha de ejecución que puso DELSUR', `<input type="date" id="fne-fecha" value="${esc(f.programada)}" onchange="fechaFNE(${a}, this.value)">`) : elegir}
    <div class="fne-pie"><button type="button" class="eqf-link" onclick="abrirFT(${a})">Abrir el caso</button>${en ? `<button type="button" class="eqf-link" onclick="quitarFNE(${a})">Quitar del FNE</button>` : f.k === 'agregar' ? `<button type="button" class="eqf-link" onclick="copiarFilaFNE(${a})">Copiar solo esta fila</button>` : ''}</div>${!en && f.deConstruccion ? `<button type="button" class="eqf-link" onclick="devolverAConstruccion(${a})">Devolver a INNOVA Construcción</button>` : ''}</div>`;
}
const limite = (f, hoy) => (!f.limite ? '<span class="fne-l">Sin límite</span>' : f.limite < hoy ? `<span class="fne-l ro">Venció ${dm(f.limite)}</span>` : `<span class="fne-l ${diasEntre(hoy, f.limite) <= 7 ? 'am' : ''}">Límite ${dm(f.limite)}</span>`);
function fila(f, lado, ...lineas) {
  const abierta = state.fneAbierta === llave(f);
  return `<div class="fne-c" data-codigo="${esc(f.codigo)}"><button type="button" class="avs-c" aria-expanded="${abierta}" onclick="abrirFilaFNE(${jsArg(llave(f))})"><span><b>${esc(f.codigo)}</b>${lineas.filter(Boolean).map(t => `<small>${esc(t)}</small>`).join('')}</span>${lado}${ic(`chevron-${abierta ? 'down' : 'right'}`)}</button>${abierta ? editor(f) : ''}</div>`;
}

// Lo que trae el archivo compartido contra la app
function leido(todos) {
  const { nombre, filas } = state.fneLeido; const c = compararFNE(filas, todos, datosFNE); const n = c.marcar.length + c.fechas.length;
  const linea = (x, codigo, t, mas = '') => `<div class="fne-c"><button type="button" class="avs-c" onclick="abrirFT(${args(x)})"><span><b>${esc(codigo)}</b>${t.map(y => `<small>${esc(y)}</small>`).join('')}</span>${ic('chevron-right')}</button>${mas}</div>`;
  return seccion('leido', 'Según el archivo', '', `<p class="cft-nota">${esc(nombre)}: ${cuantos(c.total, 'fila', 'filas')}${c.otros ? `, ${c.otros === 1 ? '1 no es caso FT' : `${c.otros} no son casos FT`} de la app` : ''}.</p>
    ${c.marcar.length ? `<h4>Ya están en el FNE</h4>${c.marcar.map(y => linea(y.x, y.codigo, ['La app todavía no lo sabía'])).join('')}` : ''}
    ${c.fechas.length ? `<h4>DELSUR puso fecha</h4>${c.fechas.map(y => linea(y.x, y.codigo, [`Se ejecuta el ${dm(y.programada)}${y.antes ? `, antes decía ${dm(y.antes)}` : ''}`])).join('')}` : ''}
    ${n ? `<button type="button" class="inst-prim" onclick="guardarFNE()">Guardar ${cuantos(n, 'cambio', 'cambios')} en la app</button>` : ''}
    ${c.difieren.length ? `<h4>No coinciden</h4>${c.difieren.map(y => linea(y.x, y.codigo, y.textos)).join('')}<p class="cft-nota">Esto no se cambia solo: corrígelo en el archivo o en el caso, según cuál esté bien.</p>` : ''}
    ${!n && !c.difieren.length ? `<div class="cua-bien">${ic('check')}<span>El archivo y la app dicen lo mismo.</span></div>` : ''}<button type="button" class="eqf-link" onclick="cerrarFNE()">Cerrar</button>`);
}

export function renderFNE(g) {
  const hoy = hoyLocal(); const copiados = g.agregar.filter(f => state.fneCopiados?.includes(llave(f)));
  // Después de copiar, la pregunta va en la misma lista: los casos siguen ahí hasta decir que ya se pegaron
  const una = copiados.length === 1; const pegar = copiados.length ? `<div class="fne-pegar" role="group" aria-label="¿Ya se pegó en el FNE?"><b>${una ? `Copiaste la fila de ${esc(copiados[0].codigo)}. ¿Ya la pegaste en el FNE?` : `Copiaste ${copiados.length} filas. ¿Ya las pegaste en el FNE?`}</b><div class="cft-par"><button type="button" class="inst-prim" onclick="responderFNE(true)">Sí, ya está${una ? '' : 'n'}</button><button type="button" class="inst-prim sec" onclick="responderFNE(false)">Todavía no</button></div><p class="cft-nota">Con «Todavía no» ${una ? 'se queda' : 'se quedan'} en esta lista.</p></div>` : '';
  const ri = g.ri.map(f => `<div class="fne-ri" data-codigo="${esc(f.codigo)}"><span><b>${esc(f.codigo)}</b><small>${esc([f.nombre, f.descripcion].filter(Boolean).join('. '))}</small></span><input aria-label="RI de ${esc(f.codigo)}" placeholder="RI" autocomplete="off" onchange="guardarRI(${args(f.x)}, this.value)"></div>`).join('');
  const izq = [
    g.ri.length ? seccion('ri', 'Falta la RI', g.ri.length, `<p class="cft-nota">No llevan presupuesto. Con los últimos números basta.</p>${ri}`) : '',
    g.dato.length ? seccion('dato', 'Falta un dato', g.dato.length, g.dato.map(f => fila(f, '', f.nombre, `Falta ${f.faltan.map(k => FALTA_FNE[k]).join(', ')}`)).join('')) : '',
    g.agregar.length ? seccion('agregar', 'Por agregar al FNE', g.agregar.length, `${pegar}${g.agregar.map(f => fila(f, limite(f, hoy), [f.nombre, f.descripcion].filter(Boolean).join('. '), [f.ppto, f.memo || 'sin memo'].join(', '), f.deConstruccion ? 'Antes pedido a INNOVA Construcción' : '')).join('')}${pegar ? '' : `<button type="button" class="inst-prim" onclick="copiarFNE()">${ic('copiar')} Copiar ${cuantos(g.agregar.length, 'fila', 'filas')} para el FNE</button><p class="cft-nota">Se pegan en la primera celda vacía de la columna A, con cada dato en su columna.</p>`}`) : '',
    !g.pendientes ? seccion('nada', 'Por agregar al FNE', '', `<div class="cua-bien">${ic('check')}<span>No hay casos por agregar.</span></div>`) : '',
  ].join('');
  const der = [
    state.fneLeido ? leido(todosFT(state.campanas, state.reclamos, state.records, hoy)) : seccion('comparar', 'Comparar con el archivo', '', `<p class="cft-nota">Sube el FNE compartido para ver qué casos ya están, qué fechas puso DELSUR y qué no coincide. El archivo no se modifica.</p><label class="inst-prim sec fne-subir">${ic('subir')} Subir el FNE<input type="file" accept=".xlsx,.xls" data-recibe="fne" hidden onchange="subirFNE(this.files); this.value=''"></label>`),
    g.espera.length ? seccion('espera', 'En el FNE, esperan fecha', g.espera.length, g.espera.map(f => fila(f, limite(f, hoy), f.nombre, [`Desde el ${dm(f.desde)}`, f.descripcion].filter(Boolean).join('. '))).join('')) : '',
    g.fecha.length ? seccion('fecha', 'Con fecha de ejecución', g.fecha.length, g.fecha.map(f => fila(f, `<span class="fne-l ${f.limite && f.programada > f.limite ? 'ro' : 've'}">${f.programada < hoy ? 'Era el' : 'Se ejecuta'} ${dm(f.programada)}</span>`, f.nombre, f.limite && f.programada > f.limite ? `Después de su límite, ${dm(f.limite)}` : f.descripcion)).join('')) : '',
    g.construccion.length ? seccion('construccion', 'Pedidos a INNOVA Construcción', g.construccion.length, `<p class="cft-nota">Se gestionaron antes del cambio. Si no respondieron y lo va a ejecutar DELSUR, pásalo al FNE: queda en «Por agregar», con los demás.</p>${g.construccion.map(f => `<div class="fne-c fne-con" data-codigo="${esc(f.codigo)}"><button type="button" class="avs-c" onclick="abrirFT(${args(f.x)})"><span><b>${esc(f.codigo)}</b><small>${esc([f.nombre, f.desde ? `Desde el ${dm(f.desde)}` : '', f.programada ? `Programado el ${dm(f.programada)}` : ''].filter(Boolean).join('. '))}</small></span></button><button type="button" class="eqf-link" aria-label="Pasar ${esc(f.codigo)} al FNE" onclick="pasarAFNE(${args(f.x)})">Pasar al FNE</button></div>${state.fneAbierta === llave(f) ? editor(f) : ''}`).join('')}`) : '',
  ].join('');
  return `<div class="avs-cols cua fne cft"><div>${izq}</div><div>${der}</div></div>${lista('fne-tipos', TIPOS_FNE)}${lista('fne-recursos', RECURSOS_FNE)}`;
}
