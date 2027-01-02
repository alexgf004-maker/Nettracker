// Control de casos (pedido del equipo al asumir la jefatura): todos los casos FT con su estado, último avance, días
// contra 90, plazos internos y responsable, juntos por lo que toca hacer (propuesta elegida por el equipo). La ficha de cada caso es la de
// Seguimiento FT (ahí se marcan los pasos de la solución y se escribe la bitácora).
import { sePenalizo } from '../domain/plazo90.js';
import { bitacoraControl, coincideBusqueda, ESTADOS_CONTROL, estadoAutomatico, estadoControl, filasControl, gruposControl, HITOS_RECLAMO, ordenarControl, plazosControl, reclamosControl, textoBusquedaControl } from '../domain/control.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { USUARIOS } from '../config.js';
import { areaVista, enAreaVista } from './trabajo.js';
import { areaHero } from './componentes.js';
import { filaHito } from './ft.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { diasEntre, hoyLocal } from '../domain/trabajo.js';
import { circulo } from './campana-piezas.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';
import { listaFTVista } from './ft.js';
import { faltanVista, renderFaltan } from './datos-faltan.js';
import { renderMarcador } from './previsto.js';
import { renderCosto } from './costo.js';
import { renderPenalizados } from './penalizados.js';
import { penalizados } from '../domain/penalizados.js';
import { fueraDelControl } from '../domain/cuadre.js';
import { cuadreVista, renderCuadre } from './cuadre.js';
import { gruposFNEVista, renderFNE } from './fne.js';
import { quienEjecuta } from '../domain/fne.js';
import { etapaInicial, porEtapas } from '../domain/etapas-control.js';
import { conPronostico } from '../domain/pronostico.js';
import { filasTrabajo } from '../domain/equipo-trabajo.js';
import { loQueMasTarda } from './pronostico.js';
import { avisosVista, cuentaAvisos, renderAvisos, renderEquipoTrabajo } from './equipo-avisos.js';

const esc = s => escapeHtml(s ?? '');
const dm = f => (f ? `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}` : '');
// Ancho de compu: en el celular los reportes van en el botón ⋯
export const controlEnCompu = () => !!window.matchMedia?.('(min-width: 1024px)').matches;
const TIPO = c => (c.tipo === 'reclamoDT' ? 'Reclamo' : c.tipo === 'reclamo' ? 'Reclamo FT' : 'Campaña FT');
const nombrePila = n => String(n || '').split(' ')[0];
const dias = n => cuantos(n, 'día', 'días');

// Lo de la derecha de cada caso: para cuándo es o cuánto lleva atrasado
function cuando({ f, t }, hoy) {
  const c = f.x; const a = t.aviso; const conDias = c.dias !== null && c.dias !== undefined && c.limite;
  const par = (b, s, barra = '') => `<b>${b}</b>${barra}${s ? `<small>${s}</small>` : ''}`;
  if (t.k === 'cierre') return par(f.porCerrar === 'correoDT' ? 'Falta el correo' : 'Falta cargarla', f.porCerrar === 'correoDT' ? 'de cierre' : 'al sistema');
  if (f.cerrado) return par('Cerrado', f.ultimo ? dm(f.ultimo.fecha) : '');
  if (c.plazo?.detenido && (t.k === 'dia90' || t.k === 'plazo')) return par('Remedición a tiempo', `puesta el día ${c.plazo.dia}`);
  if (t.k === 'pasados') { const d = diasEntre(c.limite, hoy); return par(d > 0 ? `Venció el ${dm(c.limite)}` : `Venció hoy${c.plazo?.hora ? ` a las ${c.plazo.hora}` : ''}`, d > 0 ? `hace ${dias(d)}` : ''); }
  if (t.k === 'dia90' || (t.k === 'plazo' && conDias)) {
    const q = diasEntre(hoy, c.limite);
    return par(q < 0 ? `Venció el ${dm(c.limite)}` : q === 0 ? `${c.vencido ? 'Venció' : 'Vence'} hoy${c.plazo?.hora ? ` a las ${c.plazo.hora}` : ''}` : `Vence en ${dias(q)}`, `día ${c.dias} de ${DIAS_SOLUCION_FT}`, `<span class="res-barra"><i style="width:${Math.min(100, c.dias * 100 / DIAS_SOLUCION_FT).toFixed(1)}%"></i></span>`);
  }
  if (t.k === 'nollega') return par(`Cerraría el ${dm(f.pron.cierre)}`, `${f.pron.sinDato ? 'o después, ' : ''}vence el ${dm(c.limite)}`);
  if (t.k === 'usuario') return par('Por revisar', '');
  if (a) {
    const d = diasEntre(a.fecha, hoy); const que = { ptto: 'pedido el', construccion: 'pedida el' }[t.k]; const interno = !que; // inspección, informe, subida, retiro: atrasan el caso, no lo penalizan
    return par(d > 0 ? (interno ? `${dias(d)} de atraso` : `Hace ${dias(d)}`) : d === 0 ? 'Hoy' : d === -1 ? 'Mañana' : `En ${dias(-d)}`, `${que || (d > 0 ? 'tocaba el' : 'toca el')} ${dm(a.fecha)}`);
  }
  if (t.k === 'sin') return par('Sin fecha', '');
  if (c.retiroSugerido && !c.retiro) return par(`Retiro el ${dm(c.retiroSugerido)}`, '');
  if (c.plazoInforme?.fecha && !c.informe) return par(c.plazoInforme.k === 'inspeccion' ? 'Inspección' : 'Informe', `a más tardar el ${dm(c.plazoInforme.fecha)}`);
  return par('Al día', '');
}

// r.texto: en "Mis pendientes", lo que se sabe de su etapa (en vez del estado, que ya lo dice el título)
function filaCaso(r, hoy) {
  const { f, t } = r; const enEtapa = r.texto !== undefined; const c = f.x; const u = f.ultimo;
  const memo = c.ft?.estudio?.memo?.codigo || (c.tipo === 'reclamo' ? state.reclamos?.[c.id]?.estudio?.memo?.codigo : '') || c.memo || '';
  // Los pasos marcados ya traen su fecha en el texto ("Memo firmado 17/9"): no se repite
  const detalle = u ? [u.texto.endsWith(` ${dm(u.fecha)}`) ? '' : dm(u.fecha), esc(nombrePila(u.por)), f.sinAvance ? `hace ${dias(diasEntre(u.fecha, hoy))}` : ''].filter(Boolean).join(' · ') : '';
  if (t.k === 'nollega') t.mas = [`Hay que ganar ${dias(f.pron.tarde)}. ${loQueMasTarda(f.pron)}`];
  const abrir = t.k === 'nollega' ? `verPronostico(${jsArg(c.clave)}, ${jsArg(c.id)})` : c.tipo === 'reclamoDT' ? `abrirControlReclamo(${jsArg(c.id)})` : `abrirFT(${jsArg(c.clave)}, ${jsArg(c.id)})`;
  const enDia = t.tambien.find(x => x.startsWith('día ')); const falta = enEtapa ? r.tambien : t.tambien.filter(x => x && x !== enDia); // qué más le falta, además de lo que dice su grupo
  const dia = t.k !== 'dia90' && t.k !== 'pasados' && t.k !== 'plazo' && c.limite && !f.cerrado && !enDia ? `día ${c.dias} de ${DIAS_SOLUCION_FT}` : '';
  return `<button type="button" class="ctl-fila" data-codigo="${esc(c.codigo)}" onclick="${abrir}">
    <span class="ctl-caso"><b>${esc(c.codigo)}</b><span class="nom">${esc(c.caso?.nombre || '')}</span>${enEtapa ? `<small class="ctl-que">${esc(t.k === 'ptto' && c.dias ? `Va por el día ${c.dias} de ${DIAS_SOLUCION_FT}` : r.texto)}</small>${f.responsable ? `<small class="en-cel">Lo lleva ${esc(nombrePila(f.responsable))}</small>` : ''}` : `<small class="en-cel">${esc(f.estado)}&nbsp;· ${esc(nombrePila(f.responsable) || 'sin asignar')}</small>`}<small class="en-pc">${[TIPO(c), dia, esc(memo)].filter(Boolean).join(' · ')}</small>${c.plazo?.penalizado ? `<small class="mas penal">${sePenalizo(c.plazo)}</small>` : ''}${t.mas.map(x => `<small class="mas">${esc(x)}</small>`).join('')}${enEtapa ? '' : f.ejecuta ? `<small class="ctl-ejec ${f.ejecuta.quien}">${esc(f.ejecuta.texto)}</small>` : t.espera ? `<small class="mas">${esc(t.espera)}</small>` : ''}${falta.length ? `<small class="mas">También falta ${esc(falta.join(' y '))}</small>` : ''}${enDia ? `<small class="mas">Va por el ${enDia}</small>` : ''}</span>
    <span class="ctl-estado en-pc">${esc(f.estado)}</span>
    <span class="ctl-cuando ${t.urgencia}">${cuando(r, hoy)}</span>
    <span class="ctl-avance en-pc">${u ? `${esc(u.texto)}${detalle ? ` <small>${detalle}</small>` : ''}` : '<small>Sin avances</small>'}</span>
    <span class="ctl-resp en-pc ${f.responsable ? '' : 'nadie'}" title="${esc(f.responsable)}">${esc(nombrePila(f.responsable) || 'Sin asignar')}</span></button>`;
}

// Cada grupo se abre y se cierra tocando su título. Los que van en plazo empiezan cerrados, salvo que se esté buscando o
// que sea lo único que hay (state.controlGrupos guarda lo que se tocó)
const CARA = { penal: ['penal', 'alerta'], riesgo: ['tarde', 'reloj'], tarde: ['tarde', 'reloj'], pronto: ['pronto', 'reloj'], '': ['', 'check'] };
function grupo(g, hoy, abierto, orden) {
  const [color, icono] = g.k === 'sin' ? ['', 'reloj'] : CARA[g.urgencia]; const l = ordenarControl(g.filas.map(r => r.f), orden).map(f => g.filas.find(r => r.f === f));
  const pen = l.filter(r => r.f.x.plazo?.penalizado).length; const por = l.filter(r => r.t.urgencia === 'penal' && !r.f.x.plazo?.penalizado).length;
  const nota = g.k === 'pasados' ? '' : pen || por ? `<em class="penal">${[pen && cuantos(pen, 'penalizado', 'penalizados'), por && `${por} por penalizarse`].filter(Boolean).join(', ')}</em>` : g.tarde ? `<em class="tarde">${cuantos(g.tarde, 'atrasado', 'atrasados')}</em>` : g.pronto ? `<em>${g.pronto} por vencer</em>` : '';
  return `<section class="ctl-grupo" data-grupo="${g.k}"><button type="button" class="ctl-grupo-t" aria-expanded="${abierto}" onclick="verGrupoControl(${jsArg(g.k)}, ${!abierto})">${circulo(color, icono, g.titulo)}<span><b>${g.titulo}</b>${g.sub ? `<small>${g.sub}</small>` : ''}${nota}</span><strong>${g.filas.length}</strong><i class="ic ic-chevron-${abierto ? 'down' : 'right'}"></i></button>${abierto ? `<div class="ctl-filas">${l.map(r => filaCaso(r, hoy)).join('')}</div>` : ''}</section>`;
}

// "Mis pendientes" (propuesta elegida por el equipo): cuántos casos hay en cada etapa, aparte lo que le toca al equipo y lo que
// espera de otros, y debajo los casos de la que se toque
const resumenEtapa = e => [e.penal && `<em class="penal">${cuantos(e.penal, 'penalizado', 'penalizados')}</em>`, e.por && `<em class="penal">${e.por} por penalizarse</em>`, e.tarde && `<em class="tarde">${cuantos(e.tarde, 'atrasado', 'atrasados')}</em>`].filter(Boolean).join('');
function panelEtapas(etapas, puesta) {
  const celda = e => `<button type="button" data-etapa="${e.k}" aria-pressed="${e.k === puesta}" class="${e.k === puesta ? 'sel' : e.filas.length ? '' : 'cero'}" onclick="verEtapaControl(${jsArg(e.k)})"><b>${e.filas.length}</b><span>${e.titulo}</span></button>`;
  const caja = (de, t) => { const l = etapas.filter(e => e.de === de && (e.fija || e.filas.length || e.k === puesta)); return `<section class="eta-caja" data-de="${de}"><h2>${t}</h2><div>${l.map(celda).join('')}</div></section>`; };
  return `<div class="eta">${caja('toca', 'Te toca a ti')}${caja('espera', 'Esperas respuesta')}</div>`;
}
function listaEtapa(e, hoy, orden) {
  const filas = ordenarControl(e.filas.map(r => r.f), orden).map(f => e.filas.find(r => r.f === f));
  return `<section class="ctl-grupo eta-lista" data-etapa-lista="${e.k}"><div class="eta-t"><div><h2>${e.titulo}</h2>${resumenEtapa(e)}</div><strong>${filas.length}</strong></div>${filas.length ? `<div class="ctl-filas">${filas.map(r => filaCaso(r, hoy)).join('')}</div>` : '<p class="eta-nada">No hay casos en esta etapa.</p>'}</section>`;
}

export function renderControl() {
  const hoy = hoyLocal();
  const ft = listaFTVista(hoy); const pen = penalizados(ft, hoy);
  const filas = conPronostico(filasControl([...ft, ...reclamosDelControl(hoy)], hoy), filasTrabajo(state.campanas, state.reclamos, state.records, hoy), hoy);
  const vista = state.controlVista || 'casos'; const avisos = avisosVista(); const nAvisos = cuentaAvisos(avisos); const faltan = faltanVista(); const cuadre = cuadreVista(filas); const fne = gruposFNEVista();
  const deFNE = new Map(Object.values(fne).filter(Array.isArray).flat().map(r => [`${r.x.clave}|${r.x.id}`, r])); // quién ejecuta el trabajo de cada caso
  filas.forEach(x => { const r = x.x.tipo !== 'reclamoDT' && deFNE.get(`${x.x.clave}|${x.x.id}`); x.ejecuta = r ? quienEjecuta(r, hoy) : null; });
  const yo = state.sesionUsuario?.nombre || '';
  const f = state.controlFiltro || 'abiertos';
  const q = (state.controlBuscar || '').trim();
  const pc = controlEnCompu();
  const reportes = `<button type="button" class="hero-btn blanco" onclick="abrirResumenMes()"><i class="ic ic-correo"></i> Resumen del mes (texto para el correo)</button>
      <label class="hero-btn"><i class="ic ic-subir"></i> Generar MCI (sube el de la semana pasada)<input type="file" accept=".xlsx,.xls" data-recibe="mci" hidden onchange="generarMCIDesdeArchivo(this.files); this.value=''"></label>
      <label class="hero-btn"><i class="ic ic-subir"></i> Llenar cuadro de CPT DELSUR (sube el que mandaron)<input type="file" accept=".xlsx,.xls" data-recibe="cuadro" hidden onchange="llenarCuadroDesdeArchivo(this.files); this.value=''"></label>
      <button type="button" class="hero-btn" onclick="abrirTraerCasos()"><i class="ic ic-bandeja"></i> Traer casos del MCI y del Control general</button>`;
  let html = '<div class="content control">';
  html += `<div class="hero banda ctl-cab"><div class="ctl-cab-top"><h1 class="hero-titulo">Control de casos</h1>${areaHero()}
    <details class="ctl-reportes"><summary title="Resumen del mes, MCI y cuadro de CPT DELSUR">${pc ? '<i class="ic ic-excel"></i> Reportes' : '⋯'}</summary><div class="ctl-reportes-menu">${reportes}</div></details></div></div>`;
  const pest = (k, t) => `<button type="button" role="tab" aria-selected="${vista === k}" class="${vista === k ? 'active' : ''}" onclick="setControlVista(${jsArg(k)})">${t}</button>`;
  html += `<div class="inv-vistas" role="tablist">${pest('casos', 'Casos')}${pest('fne', `FNE <small>${fne.pendientes}</small>`)}${pest('cuadre', `Cuadre <small>${cuadre.n}</small>`)}${pest('penalizados', `Penalizados <small>${pen.n}</small>`)}${pest('costo', 'Costo')}${pest('equipo', 'Equipo')}${pest('avisos', `Avisos <small>${nAvisos}</small>`)}${pest('faltan', `Faltan <small>${faltan.casos}</small>`)}${pest('tap', 'TAP')}</div>`;
  if (vista === 'faltan') return html + renderFaltan(faltan) + '</div>';
  if (vista === 'fne') return html + renderFNE(fne) + '</div>';
  if (vista === 'cuadre') return html + renderCuadre(cuadre) + '</div>';
  if (vista === 'penalizados') return html + renderPenalizados(pen, hoy) + '</div>';
  if (vista === 'costo') return html + renderCosto() + '</div>';
  if (vista === 'tap') return html + renderMarcador() + '</div>';
  if (vista === 'equipo') return html + renderEquipoTrabajo(filas) + '</div>';
  if (vista === 'avisos') return html + renderAvisos(avisos) + '</div>';
  // Filtros: los tres de siempre a la vista y los demás en el botón. Cada uno: [clave, texto, regla]
  const abiertas = filas.filter(x => !x.cerrado || x.porCerrar); const reclamo = x => String(x.x.tipo || '').startsWith('reclamo');
  const personas = [...new Set(filas.map(x => x.responsable).filter(Boolean))].filter(n => n !== yo).sort();
  const aLaVista = [['abiertos', 'Todos', () => true], ['mios', 'Míos', x => x.responsable === yo], ['sinAsignar', 'Sin asignar', x => !x.responsable]];
  const otros = [['', [['trabados', 'Sin avance en 7 días', x => x.sinAvance]]], ['Quién ejecuta el trabajo', [['fne', 'En el FNE'], ['construccion', 'Con INNOVA Construcción'], ['agregar', 'Por agregar al FNE']].map(([k, t]) => [`e:${k}`, t, x => x.ejecuta?.quien === k])], ['Responsable', personas.map(n => [`p:${n}`, n, x => x.responsable === n])],
    ['Tipo de caso', [['campanas', 'Campañas', x => !reclamo(x)], ['reclamos', 'Reclamos', reclamo]]], ['Ya terminados', [['cerrados', 'Cerrados', x => x.cerrado]]]].filter(([, l]) => l.length);
  const todos = [...aLaVista, ...otros.flatMap(([, l]) => l)]; const de = ([k, , regla]) => (k === 'cerrados' ? filas : abiertas).filter(regla);
  const puesto = todos.find(([k]) => k === f) || aLaVista[0]; const deLosOtros = !aLaVista.includes(puesto);
  // Con algo escrito en el buscador se busca en todos los casos, abiertos y cerrados
  const datos = { reclamos: state.reclamos || {}, records: state.records || [] };
  const lista = q ? filas.filter(x => coincideBusqueda(textoBusquedaControl(x.x, datos), q)) : de(puesto);
  html += `<div class="ctl-barra ${q ? 'buscando' : ''}"><div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="ctl-buscar" type="text" autocomplete="off" placeholder="Nombre, NC, DS, código…" title="Nombre, NC, medidor, dirección, DS, código o memo" value="${esc(state.controlBuscar || '')}" oninput="setControlBuscar(this.value)" aria-label="Buscar caso">${q ? '<button class="ctl-limpiar" onclick="setControlBuscar(\'\')" title="Limpiar">✕</button>' : ''}</div>`;
  if (q) html += `<div class="ctl-resultados">${cuantos(lista.length, 'caso', 'casos')} con "${esc(q)}" (abiertos y cerrados)</div>`;
  else {
    const opcion = x => `<button type="button" class="${x === puesto ? 'sel' : ''}" aria-pressed="${x === puesto}" onclick="setControlFiltro(${jsArg(x === puesto ? 'abiertos' : x[0])})"><span>${esc(x[1])}</span><b>${de(x).length}</b></button>`;
    html += `<details class="ctl-reportes ctl-mas"><summary class="${deLosOtros ? 'sel' : ''}" title="Más filtros"><i class="ic ic-sliders"></i> Filtros</summary><div class="ctl-reportes-menu">${otros.map(([t, l]) => `${t ? `<p>${t}</p>` : ''}${l.map(opcion).join('')}`).join('')}</div></details>
      <div class="segmento ctl-filtros">${aLaVista.map(x => `<button type="button" class="${x === puesto ? 'active' : ''}" aria-pressed="${x === puesto}" onclick="setControlFiltro(${jsArg(x[0])})">${x[1]} <b>${de(x).length}</b></button>`).join('')}</div>`;
  }
  html += `</div>${deLosOtros && !q ? `<p class="ctl-viendo"><span>${esc(puesto[1])}: ${cuantos(lista.length, 'caso', 'casos')}</span><button class="eqf-link" onclick="setControlFiltro('abiertos')">Ver todos</button></p>` : ''}`;
  // Lo que está en la app y no sale aquí se dice con su motivo: un caso no puede faltar sin explicación
  const fuera = q.length > 1 ? fueraDe(q, filas, datos, hoy) : ''; if (!lista.length && fuera) return `${html}${fuera}</div>`;
  if (!lista.length) return html + `<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">${q ? 'Ningún caso coincide con la búsqueda.' : 'No hay casos en este filtro.'}</div></div></div>`;
  const conEtapas = !q && f !== 'cerrados'; const etapas = conEtapas ? porEtapas(lista, hoy) : []; const puesta = conEtapas ? state.controlEtapa || etapaInicial(etapas) || 'todos' : 'todos';
  if (conEtapas) html += panelEtapas(etapas, puesta);
  const grupos = gruposControl(lista); const o = state.controlOrden || { col: 'plazo', dir: 1 };
  const col = (k, t) => `<button type="button" class="${o.col === k ? 'orden' : ''}" title="Ordenar los casos de cada grupo" onclick="ordenarControlPor(${jsArg(k)})">${t}${o.col === k ? (o.dir === 1 ? ' ▾' : ' ▴') : ''}</button>`;
  html += `<div class="ctl-cols en-pc">${col('caso', 'Caso')}${col('estado', 'Estado')}${col('plazo', 'Plazo')}${col('avance', 'Último avance')}${col('resp', 'Responsable')}</div>`;
  const etapa = etapas.find(e => e.k === puesta);
  if (etapa) {
    const urgen = lista.filter(x => x.avisos.some(a => a.k === 'dia90' && a.nivel === 'rojo') && !x.x.vencido && !x.x.plazo?.penalizado).length;
    return `${html}<div class="ctl-grupos">${listaEtapa(etapa, hoy, pc ? o : undefined)}<button type="button" class="ctl-grupo eta-todos" onclick="verEtapaControl('todos')"><span><b>Ver todos los casos</b><small>Por urgencia${urgen ? `, ${urgen} por penalizarse` : ''}</small></span><strong>${lista.length}</strong><i class="ic ic-chevron-right"></i></button></div></div>`;
  }
  const abierto = g => state.controlGrupos?.[g.k] ?? (!!q || grupos.length === 1 || !['plazo', 'cerrado'].includes(g.k));
  return `${html}<div class="ctl-grupos">${grupos.map(g => grupo(g, hoy, abierto(g), pc ? o : undefined)).join('')}</div>${fuera}</div>`;
}

const MAX_FUERA = 20;
function fueraDe(q, filas, datos, hoy) {
  const l = fueraDelControl({ campanas: state.campanas, expedientes: listaExpedientes(state.reclamos, state.records, hoy) }, new Set(filas.map(f => `${f.x.clave}|${f.x.id}`)), areaVista() || '')
    .filter(c => coincideBusqueda(textoBusquedaControl(c, datos), q)); if (!l.length) return '';
  const fila = c => `<button type="button" class="avs-c" data-codigo="${esc(c.codigo)}" onclick="${c.clave === 'reclamo' ? `irAReclamo(${jsArg(c.id)})` : `irACaso(${jsArg(c.clave)}, ${jsArg(c.id)})`}"><span><b>${esc(c.codigo)}</b><small>${esc([c.nombre, c.motivo].filter(Boolean).join('. '))}</small></span><i class="ic ic-chevron-right"></i></button>`;
  return `<section class="eqf-caja ctl-fuera"><div class="eqf-t">Está${l.length === 1 ? '' : 'n'} en la app, pero no en el control (${l.length})</div>${l.slice(0, MAX_FUERA).map(fila).join('')}${l.length > MAX_FUERA ? `<p class="cft-nota">Y ${l.length - MAX_FUERA} más: escribe el código completo.</p>` : ''}</section>`;
}

// Reclamos en curso que no salieron FT (según el área elegida)
const reclamosDelControl = hoy => reclamosControl(listaExpedientes(state.reclamos, state.records, hoy), hoy).filter(enAreaVista);

// Ficha de un reclamo que no salió FT: plazos desde el retiro, pasos, responsable y bitácora (la del caso)
export function renderControlReclamo() {
  const hoy = hoyLocal();
  const x = reclamosDelControl(hoy).find(r => r.id === state.controlReclamo) || reclamosControl(listaExpedientes(state.reclamos, state.records, hoy), null).find(r => r.id === state.controlReclamo);
  if (!x) return '';
  const pz = plazosControl(x, hoy); const sol = x.ft?.solucion || {};
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(x.codigo)}</div><div class="page-sub">${esc(x.caso.nombre)}</div></div><button class="modal-cerrar" onclick="cerrarControlReclamo()" title="Cerrar">✕</button></div>`;
  html += `<div class="panel-fila"><span>Estado</span><b>${esc(estadoControl(x))}</b></div>`;
  if (x.inicio) html += `<div class="panel-fila"><span>Instalación</span><b>${dm(x.inicio)}</b></div>`;
  if (x.retiro) html += `<div class="panel-fila"><span>Retiro</span><b>${dm(x.retiro)}</b></div>`;
  html += `<div class="panel-fila"><span>Informe</span><b>${x.informe ? (x.informe.fecha ? `Enviado el ${dm(x.informe.fecha)}` : 'Ya se hizo, sin fecha') : 'Pendiente (se marca en el expediente)'}</b></div>`;
  [...(pz.plazo ? [pz.plazo] : []), ...pz.avisos].forEach(a => { html += `<div class="aviso aviso-${a.nivel}"><i class="ic ic-${a.nivel === 'verde' ? 'check' : 'alerta'}"></i> ${esc(a.texto)}</div>`; });
  html += `<div class="field"><label>Responsable</label><select onchange="setSolucionFT('reclamo', ${jsArg(x.id)}, 'responsable', this.value)"><option value="">Sin asignar</option>${USUARIOS.map(u => `<option ${sol.responsable === u.nombre ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select></div>`;
  html += `<div class="field"><label>Estado</label><select onchange="setSolucionFT('reclamo', ${jsArg(x.id)}, 'estado', this.value)"><option value="">Automático: ${esc(estadoAutomatico(x))}</option>${ESTADOS_CONTROL.map(e => `<option ${sol.estado === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></div>`;
  html += HITOS_RECLAMO.map(hh => filaHito(x, 'reclamo', x.id, hh)).join('');
  html += '<div class="section-title" style="margin-top:12px">Bitácora</div><div class="filas">';
  bitacoraControl(x).forEach(n => { html += `<div class="fila"><div class="fila-main"><div class="fila-sub">${dm(n.fecha)} · ${esc(n.por)}</div><div>${esc(n.texto)}</div></div></div>`; });
  html += `</div><div class="row"><input id="ft-nota" value="${esc(state.ftNota || '')}" oninput="setFTNota(this.value)" placeholder="Avance (sale en el cuadro de CPT DELSUR y en el MCI)…"><button class="btn-accion" onclick="agregarNotaFT('reclamo', ${jsArg(x.id)})">Agregar</button></div>`;
  html += `<button class="btn btn-secondary" style="margin-top:10px" onclick="cerrarControlReclamo(); switchTab('reclamos'); abrirExpediente(${jsArg(x.id)})"><i class="ic ic-archivo"></i> Abrir el expediente</button>`;
  return html + '</div></div>';
}
