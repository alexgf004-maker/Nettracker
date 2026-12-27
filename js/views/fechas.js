// Pestaña Fechas de una campaña: grupos de instalación (Fecha 1, 2, 3…) con su equipo por caso
import { ACCESORIOS_DEFECTO, casosDeFecha, fechasDe, revisarFecha } from '../domain/fechas.js';
import { choquesFecha, equiposParaFecha } from '../domain/equipos-fecha.js';
import { fallanSeguido, notaFalla } from '../domain/fallos-equipos.js';
import { esPerturbacion } from '../domain/ft.js';
import { esClaseA } from '../domain/inventario.js';
import { diasEntre, flujoBT, hoyLocal, MESES, nombreCampana } from '../domain/trabajo.js';
import { ordenarCasos } from '../domain/listados.js';
import { redDeCaso, calcularMultiplicador, grupoDeEstado } from '../domain/multiplicadores.js';
import { hayClaseA, pedirClaseA } from './clase-a.js';
import { barraCampana, buscado, celdaCaso, circulo, coincideCaso, dia, diaSem, enLinea, tablaCampana, tira } from './campana-piezas.js';
import { avisoCodigosSistema } from './multiplicadores.js';
import { state } from '../state.js';
import { descargable } from '../actions/descargas.js';
import { instalacionDeCaso, situacionCaso } from '../domain/resultados.js';
import { cuantos, eqEnCampo, escapeHtml, fmtDate, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
const PIL_GRUPO = { listos: 'dis', por_resolver: 'man', no_se_miden: 'gris' };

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

// En qué va una Fecha. faltan: casos sin equipo (0 si ya no queda ninguno por instalar); quedan: por instalar; los demás, por su instalación
function estadoFecha(lista, hoy) {
  const n = { faltan: 0, quedan: 0, programada: 0, en_campo: 0, descarga: 0 }; let sinEquipo = false;
  lista.forEach(x => {
    const inst = instalacionDeCaso(x, state.records); const s = situacionCaso(x, inst, hoy).clave;
    if (inst) { if (s === 'en_campo') n[inst.fechaInstalacion > hoy ? 'programada' : 'en_campo']++; else if (s === 'descarga') n.descarga++; } else if (!x.resultado?.medicion && s !== 'sin_medir') { n.quedan++; if (!x.programa?.equipo) sinEquipo = true; }
  });
  const sin = lista.filter(x => !x.programa?.equipo).length; if (sinEquipo) n.faltan = sin;
  const [corto, tono] = !lista.length ? ['Sin casos', ''] : n.faltan ? [`Faltan ${n.faltan}`, 'am'] : n.en_campo ? ['En campo', ''] : n.descarga ? ['Por descargar', 'am'] : n.quedan ? ['Con equipos', ''] : n.programada ? ['Programada', ''] : ['Medida', ''];
  return { ...n, sin, corto, tono };
}
// Cómo salieron los casos de una Fecha ya medida: "11 dentro, 1 FT, 2 fallidas", con los FT en rojo
function resumenMedida(lista) {
  const es = f => lista.filter(x => f(x.resultado || {})).length; const fallidas = es(r => r.medicion === 'fallida');
  return [[es(r => r.medicion === 'valida' && r.tolerancia !== 'fuera'), 'dentro'], [es(r => r.medicion === 'valida' && r.tolerancia === 'fuera'), 'FT', 'txt-rojo'], [fallidas, fallidas === 1 ? 'fallida' : 'fallidas'], [es(r => r.medicion === 'revisar'), 'por revisar'], [es(r => !r.medicion), 'por analizar']]
    .filter(([n]) => n).map(([n, t, tono]) => (tono ? `<b class="${tono}">${n} ${t}</b>` : `${n} ${t}`)).join(', ');
}

// Días de medición que lleva una Fecha en campo: { van, total }
function diasDeFecha(f, hoy) {
  if (!f.instalacion || !f.retiro) return null; const total = Math.max(1, diasEntre(f.instalacion, f.retiro)); return { van: Math.max(0, Math.min(total, diasEntre(f.instalacion, hoy))), total };
}
// La línea de avance del mosaico, [porcentaje, color]: los que ya tienen equipo, los días en campo o completa si ya se midió
function avanceFecha(lista, e, f, hoy) {
  if (!lista.length) return [0, '']; if (e.faltan) return [(lista.length - e.sin) / lista.length * 100, '']; const d = e.en_campo && diasDeFecha(f, hoy);
  return d ? [d.van / d.total * 100, ''] : [100, e.en_campo || e.descarga ? '' : e.quedan || e.programada ? 'cl' : 'ma'];
}
// La barra de la Fecha elegida: por instalar, cuántos tienen equipo; en campo, los días que van; ya medida, cómo salieron
function barraFecha(lista, e, f, hoy) {
  const con = lista.length - e.sin; if (e.faltan || e.quedan) return `${tira([['con', con, 'campo'], ['sin', e.sin, 'instalar']])}<p>${e.sin ? `<b>${con}</b> con equipo, ${e.sin === 1 ? 'falta' : 'faltan'} <b>${e.sin}</b>` : `${con === 1 ? 'El caso ya tiene' : `Los <b>${con}</b> ya tienen`} equipo`}</p>`;
  const d = e.en_campo && diasDeFecha(f, hoy); if (d) return tira([['van', d.van, 'campo'], ['quedan', d.total - d.van, 'instalar']]);
  if (e.en_campo || e.programada) return ''; const es = m => lista.filter(x => x.resultado?.medicion === m); const ft = es('valida').filter(x => x.resultado.tolerancia === 'fuera').length; const n = [['dentro', es('valida').length - ft], ['ft', ft], ['fallida', es('fallida').length], ['revisar', es('revisar').length]];
  return tira([...n.map(([k, v]) => [k, v, k]), ['analizar', lista.length - n.reduce((t, [, v]) => t + v, 0), 'analizar']]);
}

// Pestaña Fechas: arriba las Fechas con lo que les falta, la elegida con lo que toca en un solo botón (lo demás en ⋯) y
// sus casos. Al buscar salen los casos de todas las Fechas
export function renderFechas(c) {
  const g = state.campanas?.[c.clave] || {}; const casos = ordenarCasos(c.casos); const FECHAS = fechasDe(g); const bt = flujoBT(c.area); const hoy = hoyLocal();
  const ayuda = `<summary><i class="ic ic-ayuda"></i> ¿Cómo se programa?</summary><p>Trae el Excel de usuarios seleccionados con la fecha de instalación de cada caso (Programación): cada día queda como una Fecha. En cada Fecha pon el retiro y los accesorios, asigna los equipos y envíala a Despachos o expórtala.${bt ? ' Las cartas se entregan al instalar: genera las de cada Fecha con su día de instalación.' : ''}</p>`;
  const html = barraCampana(c, { ayuda }) + avisoCodigosSistema(c);
  if (buscado()) return html + tablaFechas(c, casos.filter(x => coincideCaso(x)), FECHAS, bt, true);

  // Pestañas: cada Fecha con su día y lo que le falta (y "Sin fecha" si hay casos sin fecha). Se programa una Fecha a la vez
  const delTab = n => (n === 'sin' ? casos.filter(x => !x.programa?.fecha) : casosDeFecha(casos, n));
  const sinFecha = delTab('sin'); const porProgramar = sinFecha.filter(x => bt || grupoDeEstado(x.mult?.estado) === 'listos').length; // en BT no hay multiplicadores: todos se programan
  const estados = Object.fromEntries(FECHAS.map(n => [n, estadoFecha(delTab(n), hoy)]));
  state.fechaTab ??= {};
  if (!state.fechaTab[c.clave] || (state.fechaTab[c.clave] === 'sin' && !sinFecha.length)) state.fechaTab[c.clave] = FECHAS.find(n => estados[n].faltan) || FECHAS.find(n => delTab(n).length) || (sinFecha.length ? 'sin' : FECHAS[0]);
  const tab = state.fechaTab[c.clave];
  const mosaico = (n, titulo, linea, corto, tono, [pc, color] = [0, '']) => `<button class="fecha-tab ${tab === n ? 'activo' : ''}" role="tab" aria-selected="${tab === n}" onclick="setFechaTab(${jsArg(c.clave)}, ${jsArg(n)})">${titulo}<small>${linea}</small><span class="res-barra ${color}" aria-hidden="true"><i style="width:${pc.toFixed(1)}%"></i></span><small class="${tono}">${corto}</small></button>`;
  const mosaicos = `<div class="fecha-tabs" role="tablist" aria-label="Fechas">${FECHAS.map(n => mosaico(n, `Fecha ${n}`, dia(g.fechas?.[n]?.instalacion) || 'Sin día', estados[n].corto, estados[n].tono, avanceFecha(delTab(n), estados[n], g.fechas?.[n] || {}, hoy))).join('')}${sinFecha.length ? mosaico('sin', 'Sin fecha', cuantos(sinFecha.length, 'caso', 'casos'), porProgramar ? (bt ? 'Por poner' : cuantos(porProgramar, 'listo', 'listos')) : 'No se miden', porProgramar ? 'am' : '') : ''}</div>`;
  const lista = delTab(tab);
  if (tab === 'sin') return html + mosaicos + `<section class="camp-fecha"><div class="camp-fecha-t"><div><h2>Sin fecha, ${cuantos(lista.length, 'caso', 'casos')}</h2><p>Elige la Fecha de cada uno en la lista o trae la programación desde Archivos.${porProgramar && porProgramar < lista.length ? ` ${porProgramar === 1 ? 'Solo 1 está listo' : `Solo ${porProgramar} están listos`} para medir.` : ''}</p></div></div></section>` + tablaFechas(c, lista, FECHAS, bt);
  return html + mosaicos + tarjetaFecha(c, tab, lista, estados[tab], g.fechas?.[tab] || {}, bt, hoy)
    + (lista.length ? tablaFechas(c, lista, FECHAS, bt) : '');
}

// La Fecha elegida: sus días, un solo botón azul con lo que toca y lo demás en ⋯
function tarjetaFecha(c, n, lista, e, f, bt, hoy) {
  const k = `${jsArg(c.clave)}, ${jsArg(n)}`; const sinDias = !f.instalacion || !f.retiro; const abierta = sinDias || state.fechaCampos === `${c.clave}/${n}`;
  const hay = e.faltan ? equiposParaFecha(datosFecha(c.clave, n)) : null;
  // Equipos de la fecha que se pueden descargar (instalados o retirados con la descarga pendiente)
  const porDescargar = lista.map(x => instalacionDeCaso(x, state.records)).filter(descargable).length;
  const toca = e.faltan ? (hay.libres ? 'asignar' : '') : e.quedan ? (e.sin ? '' : 'despacho') : porDescargar && (e.descarga || (f.retiro && f.retiro <= hoy)) ? 'descargas' : '';
  const BOTON = {
    asignar: [e.faltan === 1 ? 'Asignar el equipo que falta' : e.faltan === lista.length ? `Asignar los ${e.faltan} equipos` : `Asignar los ${e.faltan} que faltan`, `abrirAsignarFecha(${k})`],
    despacho: ['<i class="ic ic-despachos"></i> Enviar a Despachos', `enviarFechaADespachos(${k})`], descargas: [`<i class="ic ic-descargar"></i> Registrar descargas (${porDescargar})`, `abrirDescargaFecha(${k})`],
  };
  const enCurso = e.faltan ? 'Asigna los equipos que faltan para enviar a Despachos' : e.en_campo ? `${cuantos(e.en_campo, 'equipo', 'equipos')} en campo${f.retiro ? `, se ${e.en_campo === 1 ? 'retira' : 'retiran'} el ${diaSem(f.retiro)}` : ''}` : e.programada ? `Ya en Despachos${f.instalacion ? `, se instala el ${diaSem(f.instalacion)}` : ''}` : e.quedan ? '' : resumenMedida(lista);
  const op = (icono, texto, clic, no = '') => `<button onclick="${clic}" ${no ? `disabled title="${no}"` : ''}><i class="ic ic-${icono}"></i>${texto}</button>`;
  const mas = [op('clipboard', 'Copiar tabla', `copiarFecha(${k})`), op('excel', 'Exportar Excel', `exportarFecha(${k})`),
    toca !== 'despacho' ? op('despachos', 'Enviar a Despachos', `enviarFechaADespachos(${k})`, e.sin ? `${e.sin === 1 ? 'Falta 1 equipo' : `Faltan ${e.sin} equipos`} por asignar` : '') : '',
    porDescargar && toca !== 'descargas' ? op('descargar', `Registrar descargas (${porDescargar})`, `abrirDescargaFecha(${k})`) : '',
    bt ? op('correo', `${f.cartas ? 'Cartas de nuevo' : 'Cartas'}${f.cartas ? `<small>Generadas el ${fmtDate(f.cartas.fecha)}${f.cartas.por ? `, ${esc(f.cartas.por)}` : ''}</small>` : ''}`, `abrirDocumentos(${jsArg(c.clave)}, 'cartas', ${jsArg(n)})`) : ''].join('');
  const campo = (id, texto, valor, tipo = 'date') => `<label class="${id === 'accesorios' ? 'ancho' : ''}">${texto}<input ${tipo ? `type="${tipo}"` : ''} aria-label="${texto} de la Fecha ${n}" value="${esc(valor)}" onchange="setDatoFecha(${k}, '${id}', this.value)"></label>`;
  let html = `<section class="camp-fecha"><div class="camp-fecha-t"><div><h2>Fecha ${n}, ${cuantos(lista.length, 'caso', 'casos')}</h2><p>${sinDias ? (f.instalacion ? `Se instala el ${diaSem(f.instalacion)}, falta el día de retiro` : 'Pon los días de instalación y de retiro') : `Del ${diaSem(f.instalacion)} al ${diaSem(f.retiro)}${e.en_campo && f.instalacion < hoy && f.retiro >= hoy ? `, día ${diasEntre(f.instalacion, hoy)} de ${diasEntre(f.instalacion, f.retiro)}` : ''}`}${bt && e.quedan && !f.cartas ? '<span class="txt-ambar">, sin cartas</span>' : ''}</p></div>${sinDias ? '' : `<button class="eqf-link" aria-expanded="${abierta}" onclick="cambiarDiasFecha(${k})">${abierta ? 'Listo' : 'Cambiar'}</button>`}</div>`;
  if (abierta) html += `<div class="camp-campos">${campo('instalacion', 'Instalación', f.instalacion)}${campo('retiro', 'Retiro', f.retiro)}${campo('accesorios', 'Accesorios', f.accesorios || ACCESORIOS_DEFECTO, '')}</div>`;
  if (!lista.length) return `${html}<p class="camp-nota">Esta Fecha no tiene casos. Asígnalos desde “Sin fecha” o trae la programación desde Archivos.</p></section>`;
  const barra = barraFecha(lista, e, f, hoy); if (barra) html += `<div class="camp-equipos">${barra}</div>`;
  html += `<div class="camp-toca">${toca ? `<button class="camp-b p" onclick="${BOTON[toca][1]}">${BOTON[toca][0]}</button>` : `<p>${enCurso}</p>`}<details class="menu-sale camp-menu"><summary class="camp-b cu" aria-label="Más de la Fecha ${n}" title="Más de esta Fecha">⋯</summary><div class="camp-menu-l">${mas}</div></details></div>`;

  // Lo que hay que revisar antes de despachar (los que faltan de equipo ya los dice el botón y el mosaico)
  const avisos = [...revisarFecha(lista, f, bt).filter(t => !/sin equipo asignado|Faltan las fechas/.test(t)), ...choquesFecha(datosFecha(c.clave, n)).map(x => textoChoque(x, c.clave))];
  if (hay && state.equipos.length && hay.propios < e.faltan) avisos.push(textoPocos(hay, e.faltan, c.area));
  // Las DA y DF, solo con clase A: si los libres no alcanzan se avisa, y si no hay ninguno marcado se pide marcarlos
  const deClaseA = lista.filter(x => esPerturbacion(x) && !instalacionDeCaso(x, state.records)); const faltanA = deClaseA.filter(x => !x.programa?.equipo).length;
  const hayA = faltanA && hayClaseA() ? equiposParaFecha({ ...datosFecha(c.clave, n), soloA: true }) : null;
  if (hayA && hayA.propios < faltanA) avisos.push(textoPocos(hayA, faltanA, c.area, ' clase A', ' para las DA y DF'));
  const items = avisos.map(esc); if (deClaseA.length && state.equipos.length && !hayClaseA()) items.push(pedirClaseA());
  // Uno solo se lee de una vez; si son varios quedan en una línea que se abre al tocarla
  const varios = items.length > 1; const abiertos = !varios || state.fechaAvisos === `${c.clave}/${n}`;
  if (items.length) html += `<div class="camp-avisos ${varios ? 'varios' : ''}">${varios ? `<button aria-expanded="${abiertos}" onclick="verAvisosFecha(${k})"><i class="ic ic-alerta"></i><span><b>${items.length} cosas por revisar</b>${e.quedan ? ' antes de despachar' : ''}</span><i class="ic ic-chevron-${abiertos ? 'down' : 'right'}"></i></button>` : '<i class="ic ic-alerta"></i>'}<ul ${abiertos ? '' : 'hidden'}>${items.map(t => `<li>${t}</li>`).join('')}</ul></div>`;
  return html + '</section>';
}

const elegirFecha = (c, x, FECHAS, id = '') => `<select ${id ? `id="${id}"` : ''} aria-label="Fecha de ${esc(x.codigo || x.codigoEnte)}" onchange="asignarFecha(${jsArg(c.clave)}, ${jsArg(x.id)}, this.value)"><option value="">${x.programa?.fecha ? 'Sin fecha' : 'Elegir'}</option>${FECHAS.map(n => `<option value="${n}" ${String(x.programa?.fecha || '') === n ? 'selected' : ''}>Fecha ${n}</option>`).join('')}</select>`;
// Casos de una Fecha (o los que se buscaron, de todas). En el celular la Fecha se cambia al tocar el equipo; sin Fecha, ahí mismo
function tablaFechas(c, lista, FECHAS, bt, buscando = false) {
  const cab = ['Caso', ...(bt ? ['Dirección', 'CT/DS', 'Medidor'] : ['Tipo de instalación', 'Multiplicador ECAMEC', 'TI', 'Testblock']), 'Equipo', 'Fecha'];
  return tablaCampana(cab, lista.map(x => {
    const m = x.mult || {}; const k = calcularMultiplicador(m, redDeCaso(x)); const p = x.programa || {}; const grupo = grupoDeEstado(m.estado);
    const estado = !bt && grupo !== 'listos' ? `<span class="pil ${PIL_GRUPO[grupo]}">${esc(m.estado) || 'Sin estado'}</span>` : '';
    const datos = enLinea([buscando && (p.fecha ? `Fecha ${p.fecha}` : 'Sin fecha'), ...(bt ? [x.ct, x.medidor, x.alimentador] : [m.configuracion, k.ecamec || 'Sin multiplicador', k.ti && `TI ${k.ti}`])]);
    return `<tr class="quieta">${celdaCaso(x, datos, [estado && `<span class="en-cel">${estado}</span>`], p.equipo ? circulo('campo', 'check', 'Con equipo') : p.fecha ? circulo('vacio', 'mas', 'Sin equipo') : circulo('instalar', 'calendario', 'Sin fecha'))}
      ${bt ? `<td class="en-pc dir">${esc(x.direccion || x.direccionEnte)}</td><td class="en-pc">${esc(x.ct) || '—'}</td><td class="en-pc">${esc(x.medidor) || '—'}</td>`
        : `<td class="en-pc">${esc(m.configuracion) || '—'}${estado ? `<small class="nota">${estado}</small>` : ''}</td><td class="en-pc">${k.ecamec ? esc(k.ecamec) : '<span class="pil man e-ojo">Sin multiplicador</span>'}</td><td class="en-pc">${esc(k.ti) || '—'}</td><td class="en-pc">${esc(m.testblock) || '—'}</td>`}
      <td class="${p.fecha ? 'der' : 'en-pc'}"><button class="camp-eleg ${p.equipo ? 'con' : ''}" aria-label="Equipo de ${esc(x.codigo || x.codigoEnte)}" onclick="abrirEquipoFecha(${jsArg(c.clave)}, ${jsArg(x.id)})">${esc(p.equipo) || 'Elegir'} <i class="ic ic-chevron-right"></i></button></td>
      <td class="${p.fecha ? 'en-pc' : 'der'}">${elegirFecha(c, x, FECHAS)}</td></tr>`;
  }));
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
  html += `<label class="eqf-fecha">Fecha del caso ${elegirFecha({ clave }, { id, ...caso }, fechasDe(g), 'eq-fecha-de')}</label>`;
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
