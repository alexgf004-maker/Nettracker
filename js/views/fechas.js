// Pestaña Fechas de una campaña: grupos de instalación (Fecha 1, 2 y 3) con su equipo por caso
import { ACCESORIOS_DEFECTO, casosDeFecha, fechasDe, revisarFecha } from '../domain/fechas.js';
import { choquesFecha, equiposParaFecha } from '../domain/equipos-fecha.js';
import { fallanSeguido, notaFalla } from '../domain/fallos-equipos.js';
import { esPerturbacion } from '../domain/ft.js';
import { esClaseA } from '../domain/inventario.js';
import { flujoBT, hoyLocal, MESES, nombreCampana } from '../domain/trabajo.js';
import { ordenarCasos } from '../domain/listados.js';
import { redDeCaso, calcularMultiplicador, grupoDeEstado } from '../domain/multiplicadores.js';
import { hayClaseA, pedirClaseA } from './clase-a.js';
import { avisoCodigosSistema } from './multiplicadores.js';
import { state } from '../state.js';
import { descargable } from '../actions/descargas.js';
import { instalacionDeCaso } from '../domain/resultados.js';
import { cuantos, eqEnCampo, escapeHtml, fmtDate, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const TG_GRUPO = { listos: 'verde', por_resolver: 'ambar', no_se_miden: 'gris' };

// Equipos que se pueden asignar: no instalados ni fuera de servicio o en mantenimiento
export const equiposLibres = () => state.equipos
  .filter(e => e.serie && !eqEnCampo(e) && !['fuera', 'mantenimiento'].includes(e.condicion || 'bueno'))
  .sort((a, b) => a.serie.localeCompare(b.serie));

// Lo que hace falta para saber qué equipos hay para una Fecha (id: el caso que se está programando)
const datosFecha = (clave, n, id = null) => ({ equipos: state.equipos, registros: state.records, campanas: state.campanas || {}, hoy: hoyLocal(), clave, n, id });
const dm = f => fmtDate(f).slice(0, 5);
// "SN-100 sigue en campo hasta el 10/10 (C-001)"
const textoChoque = (x, clave) => {
  const caso = x.caso ? ` (${x.caso})` : '';
  if (x.tipo === 'clase') return `${x.serie} no es clase A y no mide perturbaciones${caso}`;
  if (x.tipo === 'campo' && x.desde) return `${x.serie} está programado${x.caso ? ` en ${x.caso}` : ''} desde el ${dm(x.desde)}${x.retiro ? ` hasta el ${dm(x.retiro)}` : ''}`;
  if (x.tipo === 'campo') return x.atrasado ? `${x.serie} sigue en campo con el retiro atrasado${caso}` : x.retiro ? `${x.serie} sigue en campo hasta el ${dm(x.retiro)}${caso}` : `${x.serie} sigue en campo sin fecha de retiro${caso}`;
  const g = state.campanas?.[x.clave] || {};
  return x.clave === clave ? `${x.serie} también está en la Fecha ${x.n || '—'}${caso}` : `${x.serie} también está en ${nombreCampana(g)} de ${g.area}${caso}`;
};
const textoPocos = (hay, faltan, area, clase = '', para = '') => `${hay.dia > hoyLocal() ? `Para el ${dm(hay.dia)}` : 'Hoy'} ${hay.propios ? `hay ${hay.propios === 1 ? '1 equipo' : `${hay.propios} equipos`}${clase} ${hay.propios === 1 ? 'libre' : 'libres'}` : `no hay equipos${clase} libres`} de ${area} y ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}${para}${hay.otros ? `. De otra área hay ${hay.otros}` : ''}`;

export function renderFechas(c) {
  const g = state.campanas?.[c.clave] || {};
  const casos = ordenarCasos(c.casos);
  const FECHAS = fechasDe(g);
  const bt = flujoBT(c.area);
  // En BT no hay multiplicadores: todos los casos del listado se programan
  const sinFecha = casos.filter(x => !x.programa?.fecha && (bt || grupoDeEstado(x.mult?.estado) === 'listos')).length;
  const quien = bt ? ['caso no tiene', 'casos no tienen'] : ['caso listo para medir no tiene', 'casos listos para medir no tienen'];
  let html = avisoCodigosSistema(c) + '<div class="bloque">';
  html += `<div class="bloque-head"><div class="bloque-titulo">Programación de instalaciones</div>
    <div class="bloque-acciones"><button class="b b-g" ${casos.some(x => x.programa?.fecha) ? '' : 'disabled'} onclick="exportarProgramacion(${jsArg(c.clave)})"><i class="ic ic-excel"></i> Excel de la programación</button>
    <label class="b b-p"><i class="ic ic-subir"></i> Importar programación<input type="file" accept=".xlsx,.xls" data-recibe="programacion" hidden onchange="importarProgramacion(this.files)"></label></div></div>`;
  html += sinFecha
    ? `<div class="meta"><div class="meta-tx">${sinFecha} ${quien[sinFecha === 1 ? 0 : 1]} fecha<small>Asígnalos en la tabla de abajo o importa la programación</small></div></div>`
    : `<div class="meta ok"><div class="meta-tx">Todos los casos ${bt ? '' : 'listos para medir '}tienen fecha</div></div>`;
  html += `<details class="ayuda"><summary><i class="ic ic-ayuda"></i> ¿Cómo funciona?</summary><p>Sube el Excel de usuarios seleccionados con la fecha de instalación de cada caso: cada día queda como una Fecha. En cada Fecha pon el retiro y los accesorios, exporta el Excel para Despachos o envíala directo a la carga masiva.${bt ? ' Las cartas se entregan al instalar: genera las de cada Fecha con su día de instalación.' : ''}</p></details>`;
  html += '</div>';

  // Pestañas: cada Fecha con su avance de equipos (y "Sin fecha" si hay casos sin fecha). Se programa una Fecha a la vez
  const delTab = n => (n === 'sin' ? casos.filter(x => !x.programa?.fecha) : casosDeFecha(casos, n));
  const conEquipo = lista => lista.filter(x => x.programa?.equipo).length;
  const sinFechaTodos = casos.filter(x => !x.programa?.fecha).length;
  state.fechaTab ??= {};
  if (!state.fechaTab[c.clave] || (state.fechaTab[c.clave] === 'sin' && !sinFechaTodos)) {
    const pend = FECHAS.find(n => { const l = delTab(n); return l.length && conEquipo(l) < l.length; });
    state.fechaTab[c.clave] = pend || FECHAS.find(n => delTab(n).length) || (sinFechaTodos ? 'sin' : FECHAS[0]);
  }
  const tab = state.fechaTab[c.clave];
  html += '<div class="fecha-tabs" role="tablist">';
  FECHAS.forEach(n => {
    const f = g.fechas?.[n] || {}; const l = delTab(n); const ok = conEquipo(l);
    html += `<button class="fecha-tab ${tab === n ? 'activo' : ''} ${l.length ? '' : 'vacio'}" role="tab" aria-selected="${tab === n}" onclick="setFechaTab(${jsArg(c.clave)}, ${jsArg(n)})">
      <span class="fecha-tab-k">Fecha ${n}${f.instalacion ? ` · ${fmtDate(f.instalacion).slice(0, 5)}${f.retiro ? ` al ${fmtDate(f.retiro).slice(0, 5)}` : ''}` : ''}</span>
      <span class="fecha-tab-n">${l.length} ${l.length === 1 ? 'caso' : 'casos'}</span>
      ${l.length ? `<span class="fecha-tab-barra"><i style="width:${Math.round((ok / l.length) * 100)}%"></i></span><small>${ok === l.length ? 'Todos con equipo' : `${ok} de ${l.length} con equipo`}</small>` : '<small>Sin casos</small>'}</button>`;
  });
  if (sinFechaTodos) html += `<button class="fecha-tab sin ${tab === 'sin' ? 'activo' : ''}" role="tab" aria-selected="${tab === 'sin'}" onclick="setFechaTab(${jsArg(c.clave)}, 'sin')"><span class="fecha-tab-k">Sin fecha</span><span class="fecha-tab-n">${sinFechaTodos} ${sinFechaTodos === 1 ? 'caso' : 'casos'}</span><small>${sinFecha ? `${sinFecha} ${bt ? 'por programar' : sinFecha === 1 ? 'listo para medir' : 'listos para medir'}` : 'no se miden'}</small></button>`;
  html += '</div>';

  const lista = delTab(tab);
  html += `<div class="fecha-panel ${tab === 'sin' ? 'sin' : 'fecha-card'}">`;
  if (tab !== 'sin') {
    const n = tab; const f = g.fechas?.[n] || {};
    const avisos = lista.length ? revisarFecha(lista, f, bt) : [];
    const faltan = lista.length - conEquipo(lista);
    if (lista.length) avisos.push(...choquesFecha(datosFecha(c.clave, n)).map(x => textoChoque(x, c.clave)));
    const hay = faltan ? equiposParaFecha(datosFecha(c.clave, n)) : null; const pocos = !!hay && state.equipos.length > 0 && hay.propios < faltan;
    // Las DA y DF, solo con clase A: si los libres no alcanzan se avisa, y si no hay ninguno marcado se pide marcarlos
    const deClaseA = lista.filter(x => esPerturbacion(x) && !instalacionDeCaso(x, state.records)); const faltanA = deClaseA.filter(x => !x.programa?.equipo).length;
    const hayA = faltanA && hayClaseA() ? equiposParaFecha({ ...datosFecha(c.clave, n), soloA: true }) : null;
    const sinMarcar = deClaseA.length > 0 && state.equipos.length > 0 && !hayClaseA();
    // Equipos de la fecha que se pueden descargar (instalados o retirados con la descarga pendiente)
    const porDescargar = lista.map(x => instalacionDeCaso(x, state.records)).filter(descargable).length;
    html += `<div class="fecha-cab"><div class="fecha-cab-t"><b>Fecha ${n}</b><span>${lista.length} ${lista.length === 1 ? 'caso' : 'casos'}</span></div>
      <div class="fecha-campos">
        <div><label>Instalación</label><input type="date" aria-label="Instalación de la Fecha ${n}" value="${esc(f.instalacion)}" onchange="setDatoFecha(${jsArg(c.clave)}, ${jsArg(n)}, 'instalacion', this.value)"></div>
        <div><label>Retiro</label><input type="date" aria-label="Retiro de la Fecha ${n}" value="${esc(f.retiro)}" onchange="setDatoFecha(${jsArg(c.clave)}, ${jsArg(n)}, 'retiro', this.value)"></div>
        <div class="ancho"><label>Accesorios</label><input aria-label="Accesorios de la Fecha ${n}" value="${esc(f.accesorios || ACCESORIOS_DEFECTO)}" onchange="setDatoFecha(${jsArg(c.clave)}, ${jsArg(n)}, 'accesorios', this.value)"></div>
      </div>
      <div class="fecha-acciones">
        <button class="b b-g" ${lista.length ? '' : 'disabled'} onclick="copiarFecha(${jsArg(c.clave)}, ${jsArg(n)})"><i class="ic ic-clipboard"></i> Copiar tabla</button>
        <button class="b b-g" ${lista.length ? '' : 'disabled'} onclick="exportarFecha(${jsArg(c.clave)}, ${jsArg(n)})"><i class="ic ic-excel"></i> Exportar Excel</button>
        <button class="b b-p" ${lista.length && !faltan ? '' : 'disabled'} title="${faltan ? `Faltan ${faltan} ${faltan === 1 ? 'equipo' : 'equipos'} por asignar` : ''}" onclick="enviarFechaADespachos(${jsArg(c.clave)}, ${jsArg(n)})"><i class="ic ic-despachos"></i> Enviar a Despachos</button>
        ${porDescargar ? `<button class="b b-g" onclick="abrirDescargaFecha(${jsArg(c.clave)}, ${jsArg(n)})"><i class="ic ic-descargar"></i> Registrar descargas (${porDescargar})</button>` : ''}
        ${bt ? `<button class="b b-g" ${lista.length ? '' : 'disabled'} onclick="abrirDocumentos(${jsArg(c.clave)}, 'cartas', ${jsArg(n)})"><i class="ic ic-correo"></i> ${f.cartas ? 'Cartas de nuevo' : 'Cartas'}</button>` : ''}
      </div></div>`;
    if (avisos.length || faltan) html += `<div class="boleto-avisos fecha-avisos">${avisos.map(t => `<span class="tg ambar">${esc(t)}</span>`).join('')}${pocos ? `<span class="tg ambar">${esc(textoPocos(hay, faltan, c.area))}</span>` : ''}${hayA && hayA.propios < faltanA ? `<span class="tg ambar">${esc(textoPocos(hayA, faltanA, c.area, ' clase A', ' para las DA y DF'))}</span>` : ''}${faltan ? `<div class="fecha-asignar">${hay.libres ? `<button class="b b-p" onclick="abrirAsignarFecha(${jsArg(c.clave)}, ${jsArg(n)})">${faltan === 1 ? 'Asignar el que falta' : `Asignar los ${faltan} que faltan`}</button>` : ''}<span class="fecha-aviso-tx">${hay.libres ? 'La app propone un equipo para cada caso y los revisas antes de guardar. También puedes elegirlos uno por uno en la tabla.' : 'Asigna los equipos que faltan para enviar a Despachos.'}</span></div>` : ''}</div>`;
    if (sinMarcar) html += pedirClaseA();
    if (bt && f.cartas) html += `<div class="boleto-nota"><i class="ic ic-check"></i> Cartas generadas ${fmtDate(f.cartas.fecha)}${f.cartas.por ? ' · ' + esc(f.cartas.por) : ''}</div>`;
  } else html += `<div class="fecha-cab"><div class="fecha-cab-t"><b>Sin fecha</b><span>Elige la Fecha de cada caso en la última columna</span></div></div>`;

  if (!lista.length) return html + '<div class="page-sub fecha-vacia">Esta Fecha no tiene casos. Asígnalos desde "Sin fecha" o importa la programación.</div></div>';
  html += `<div class="tabla-scroll"><table class="tabla-r tabla-casos tabla-fechas"><thead><tr><th>Código</th>${bt ? '<th>CT/DS</th><th>Medidor</th>' : '<th>Tipo de instalación</th><th>Multiplicador ECAMEC</th><th>TI</th><th>Testblock</th>'}<th>Equipo</th><th>Fecha</th></tr></thead><tbody>`;
  lista.forEach(x => {
    const m = x.mult || {}; const k = calcularMultiplicador(m, redDeCaso(x));
    const p = x.programa || {}; const grupo = grupoDeEstado(m.estado);
    html += `<tr class="${p.equipo ? 'con-equipo' : ''}">
      <td class="cod"><b>${esc(x.codigo || x.codigoEnte)}</b><small>${esc(x.nombre)}</small></td>
      ${bt ? `<td data-l="CT/DS">${esc(x.ct) || '—'}</td><td data-l="Medidor" class="num">${esc(x.medidor) || '—'}</td>`
        : `<td data-l="Tipo">${m.configuracion ? esc(m.configuracion) : '—'}${grupo !== 'listos' ? `<small>${m.estado ? `<span class="tg ${TG_GRUPO[grupo]}">${esc(m.estado)}</span>` : '<span class="falta">Sin estado</span>'}</small>` : ''}</td>
      <td data-l="ECAMEC" class="num">${k.ecamec ? esc(k.ecamec) : '<span class="tg ambar">Sin multiplicador</span>'}</td>
      <td data-l="TI" class="num">${esc(k.ti) || '—'}</td>
      <td data-l="Testblock">${esc(m.testblock) || '—'}</td>`}
      <td data-l="Equipo"><button class="eqf-elegir ${p.equipo ? '' : 'vacio'}" aria-label="Equipo de ${esc(x.codigo)}" onclick="abrirEquipoFecha(${jsArg(c.clave)}, ${jsArg(x.id)})">${p.equipo ? `<b>${esc(p.equipo)}</b>` : 'Elegir equipo'}<i class="ic ic-chevron-right"></i></button></td>
      <td data-l="Fecha"><select aria-label="Fecha de ${esc(x.codigo)}" onchange="asignarFecha(${jsArg(c.clave)}, ${jsArg(x.id)}, this.value)"><option value="">—</option>${FECHAS.map(n => `<option value="${n}" ${String(p.fecha || '') === n ? 'selected' : ''}>Fecha ${n}</option>`).join('')}</select></td>
    </tr>`;
  });
  return html + '</tbody></table></div></div>';
}

// Ventana para elegir el equipo de un caso: buscador por serie, modelo, viñeta o sede; los que ya tienen otro
// caso de la campaña salen al final con su caso (se pueden elegir; la Fecha avisa si se repiten)
export function renderEquipoFechaModal() {
  const { clave, id } = state.equipoFecha;
  const g = state.campanas?.[clave] || {};
  const caso = g.casos?.[id] || {};
  const actual = caso.programa?.equipo || '';
  // Los que estarán libres el día de la Fecha: primero los del área (los que ya están libres y luego los que se retiran antes), después los de la otra y al final los comprometidos
  const perturbacion = esPerturbacion(caso); const soloA = perturbacion && hayClaseA(); // las DA y DF, solo con clase A
  const { equipos, dia, libres } = equiposParaFecha({ ...datosFecha(clave, caso.programa?.fecha || '', id), soloA });
  const lista = [...(actual && !equipos.some(x => x.eq.serie === actual) ? [{ eq: state.equipos.find(e => e.serie === actual) || { serie: actual }, choca: [] }] : []), ...equipos];
  const fallan = fallanSeguido({ equipos: state.equipos, registros: state.records, campanas: state.campanas || {}, hoy: hoyLocal() });
  const q = e => esc([e.serie, e.modelo, e.vineta, e.sede, e.area, esClaseA(e) ? 'clase A' : ''].filter(Boolean).join(' ').toLowerCase());
  let html = '<div class="modal-overlay" onclick="if (event.target === this) cerrarEquipoFecha()"><div class="modal hoja eqf-modal" role="dialog" aria-label="Elegir equipo">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Equipo para ${esc(caso.codigo || caso.codigoEnte)}</div><div class="page-sub">${esc(caso.nombre)} · ${cuantos(libres, 'disponible', 'disponibles')}${soloA ? ' clase A' : ''}${dia > hoyLocal() ? ` para el ${dm(dia)}` : ''}</div></div><button class="modal-cerrar" onclick="cerrarEquipoFecha()" title="Cerrar">✕</button></div>`;
  if (perturbacion && !soloA && state.equipos.length) html += pedirClaseA();
  html += '<div class="search-wrap eqf-buscar"><span class="search-icon"><i class="ic ic-buscar"></i></span><input id="eq-fecha-buscar" class="search-input" placeholder="Buscar serie, modelo, viñeta o sede" oninput="buscarEquipoFecha(this.value)" onkeydown="if (event.key === \'Enter\') { const b = document.querySelector(\'#eq-fecha-lista .eqf-op:not([hidden])\'); if (b) b.click(); }"></div>';
  html += '<div id="eq-fecha-lista" class="eqf-lista">';
  lista.forEach(({ eq: e, libera, inst, choca }) => {
    const datos = [e.modelo, esClaseA(e) ? 'Clase A' : '', e.vineta ? 'Viñeta ' + e.vineta : '', e.sede, e.area].filter(Boolean).map(esc).join(' · ');
    html += `<button class="eqf-op ${e.serie === actual ? 'activo' : ''} ${choca.length ? 'usado' : ''}" data-q="${q(e)}" onclick="elegirEquipoFecha(${jsArg(e.serie)})">
      <span class="eqf-op-tx"><b>${esc(e.serie)}</b>${datos ? `<small>${datos}</small>` : ''}${inst ? `<small class="txt-azul">${inst.fechaInstalacion > hoyLocal() ? `Programado${inst.caso ? ` en ${esc(inst.caso)}` : ''} desde el ${dm(inst.fechaInstalacion)}` : `En campo${inst.caso ? ` con ${esc(inst.caso)}` : ''}, se retira ${libera === hoyLocal() ? 'hoy' : `el ${dm(libera)}`}`}</small>` : ''}${soloA && !esClaseA(e) ? '<small class="txt-ambar">No es clase A: no mide perturbaciones</small>' : ''}${fallan.has(e.id) ? `<small class="txt-ambar">${notaFalla(fallan.get(e.id))} en 12 meses</small>` : ''}${choca.length ? `<small class="txt-ambar">Ya asignado a ${choca.map(o => esc(`${o.codigo}${o.n ? ` (Fecha ${o.n})` : ''}`)).join(', ')}</small>` : ''}</span>${e.serie === actual ? '<i class="ic ic-check"></i>' : ''}</button>`;
  });
  html += `<div class="eqf-nada page-sub" ${lista.length ? 'hidden' : ''}>${lista.length || !soloA ? 'No hay equipos con esa búsqueda' : 'No hay equipos clase A libres para ese día'}</div></div>`;
  if (actual) html += `<button class="btn btn-secondary" onclick="elegirEquipoFecha('')">Quitar equipo (${esc(actual)})</button>`;
  return html + '</div></div>';
}

// Vista previa de la programación importada
export function renderProgramacionModal() {
  const imp = state.importProgramacion;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Importar programación</div><div class="page-sub">${esc(imp.nombre)}</div></div><button class="modal-cerrar" onclick="cerrarProgramacion()" title="Cerrar">✕</button></div>`;
  if (!imp.planes.length) html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Ningún caso del archivo coincide con las campañas importadas. Primero importa los listados del ente.</div>';
  imp.planes.forEach(p => {
    const g = state.campanas?.[p.clave] || {};
    const corregidos = p.asignaciones.filter(a => a.codigoNuevo);
    html += `<div class="panel" style="margin-top:10px"><div class="panel-titulo">${MESES[(g.mes || 1) - 1]} ${g.anio} · ${esc(g.area)} <span class="chip-dato"><b>${p.asignaciones.length}</b> ${p.asignaciones.length === 1 ? 'caso' : 'casos'}</span></div>`;
    html += '<div class="filas">' + p.dias.map((d, i) => `<div class="panel-fila"><span>Fecha ${i + 1}</span><b>${fmtDate(d)} · ${cuantos(p.asignaciones.filter(a => a.fecha === String(i + 1)).length, 'caso', 'casos')}</b></div>`).join('') + '</div>';
    if (corregidos.length) html += `<div class="aviso aviso-azul avisos-lista"><i class="ic ic-info"></i><div>Se actualiza el código (tipo de sistema verificado): ${corregidos.map(a => `${esc(a.codigo)} → ${esc(a.codigoNuevo)}`).join(', ')}</div></div>`;
    const otroNC = p.asignaciones.filter(a => a.ncArchivo);
    if (otroNC.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>Mismo código con otro NC en el archivo (revisa si cambió el contrato): ${otroNC.map(a => `${esc(a.codigo)} (${esc(a.ncArchivo)})`).join(', ')}</div></div>`;
    if (p.sinFecha.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>No vienen en el archivo (quedan como están): ${p.sinFecha.map(esc).join(', ')}</div></div>`;
    html += '</div>';
  });
  if (imp.sinCampana.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>${cuantos(imp.sinCampana.length, 'fila no coincide', 'filas no coinciden')} con ningún caso importado: ${imp.sinCampana.slice(0, 12).map(f => esc(f.codigo)).join(', ')}${imp.sinCampana.length > 12 ? '…' : ''}</div></div>`;
  html += `<button class="btn btn-primary" style="margin-top:12px" ${imp.planes.length ? '' : 'disabled'} onclick="guardarProgramacion()">Guardar programación</button>`;
  html += '<button class="btn btn-secondary" onclick="cerrarProgramacion()">Cancelar</button>';
  return html + '</div></div>';
}
