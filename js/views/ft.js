// Pestaña Seguimiento FT: casos fuera de tolerancia de todas las campañas, con su plazo de 90 días
import { sePenalizo } from '../domain/plazo90.js';
import { compensa, casosFT, DIAS_SOLUCION_FT, faltaAviso, ftDeRemedicion, llevaAviso, llevaResumen, mesFT, plazoFT, puntosFT, faltaResumen, faltaSistema } from '../domain/ft.js';
import { remedicionesPorDespachar } from '../domain/remediciones.js';
import { todosFT } from '../domain/expedientes.js';
import { resumenCaso } from '../domain/linea-caso.js';
import { hoyLocal, nombreCampana } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaVista } from './trabajo.js';
import { areaHero } from './componentes.js';
import { PLAZOS_CONTROL } from '../domain/control.js';

const esc = s => escapeHtml(s ?? '');

// Casos FT que se ven en Seguimiento FT (según el área elegida)
export const listaFTVista = (hoy = hoyLocal()) => todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => !areaVista() || x.area === areaVista());

// Mes elegido en Seguimiento FT (vacío: todos); si ya no hay casos de ese mes se ven todos
export const mesFTElegido = lista => (state.ftMes && lista.some(x => mesFT(x) === state.ftMes) ? state.ftMes : '');
const nombreMes = k => (k ? nombreCampana({ anio: Number(k.slice(0, 4)), mes: Number(k.slice(5, 7)) }) : 'Sin mes');

// Lista de meses que se abre (del más reciente al más antiguo) con los abiertos de cada uno
function filtroMeses(lista, elegido) {
  const meses = [...new Set(lista.map(mesFT))].sort().reverse();
  if (meses.length < 2) return '';
  const abiertos = k => lista.filter(x => !x.cerrado && (!k || mesFT(x) === k)).length;
  const boton = k => `<button type="button" class="${elegido === k ? 'active' : ''}" aria-pressed="${elegido === k}" onclick="setFTMes(${jsArg(k)})"><span>${k ? nombreMes(k) : 'Todos los meses'}</span><b>${abiertos(k)}</b></button>`;
  return `<details class="ft-meses menu-sale"><summary aria-label="Mes: ${elegido ? nombreMes(elegido) : 'todos'}"><span>${elegido ? nombreMes(elegido) : 'Todos los meses'}</span><i class="ic ic-chevron-down"></i></summary><div class="ft-meses-menu">${boton('')}${meses.map(boton).join('')}</div></details>`;
}

export function renderFT() {
  const hoy = hoyLocal();
  const todos = listaFTVista(hoy);
  const mes = mesFTElegido(todos);
  const lista = todos.filter(x => !mes || mesFT(x) === mes);
  const abiertosTodos = todos.filter(x => !x.cerrado);
  const noSuben = casosFT(state.campanas, state.records, hoy, { noSuben: true }).filter(x => !areaVista() || x.area === areaVista());
  const abiertos = lista.filter(x => !x.cerrado);
  const cerrados = lista.filter(x => x.cerrado);
  // En BT no se avisa a DELSUR: con solo BT a la vista el número es el de los que faltan subir al sistema
  const soloBT = areaVista() === 'CPT BT';
  const sinAviso = abiertosTodos.filter(x => (soloBT ? faltaSistema(x) : faltaAviso(x))).length;
  const vencidos = abiertosTodos.filter(x => x.vencido).length;
  const porDespachar = remedicionesPorDespachar(todos, state.records).length;
  let html = '<div class="content">';
  // Lo que no es de todos los días va en el menú ⋯ (elegido por el equipo, "una sola línea"); el número es de lo que falta despachar
  const opciones = `<details class="ctl-reportes ftk-mas"><summary title="Más opciones" aria-label="Más opciones${porDespachar ? `, ${porDespachar} ${porDespachar === 1 ? 'remedición' : 'remediciones'} por despachar` : ''}">⋯${porDespachar ? `<b class="ftk-aviso">${porDespachar}</b>` : ''}</summary><div class="ctl-reportes-menu">
      <button class="hero-btn" onclick="abrirDespachoRemediciones()" aria-label="Despacho de remediciones${porDespachar ? ` (${porDespachar})` : ''}"><i class="ic ic-despachos"></i> Despachar remediciones${porDespachar ? ` (${porDespachar})` : ''}</button>
      <button class="hero-btn" onclick="abrirCasoExterno()" aria-label="Caso FT que no está en la app"><i class="ic ic-plus"></i> Agregar FT externo</button>
      <button class="hero-btn" onclick="abrirTraerCasos()"><i class="ic ic-bandeja"></i> Traer del MCI y del Control general</button>
      ${abiertos.length ? '<button class="hero-btn" onclick="bajarKMLFT()" title="Archivo para importar en Google My Maps"><i class="ic ic-descargar"></i> Bajar KML (My Maps)</button>' : ''}</div></details>`;
  // Tarjeta de arriba (rediseño elegido por el equipo): chica, con los números y una barra de plazos de los abiertos
  const tramo = { plazo: 0, porVencer: 0, vencido: 0, sinFecha: 0 };
  for (const x of abiertosTodos) tramo[x.vencido ? 'vencido' : x.plazo?.detenido ? 'plazo' : x.dias === null ? 'sinFecha' : x.dias >= PLAZOS_CONTROL.avisoDia ? 'porVencer' : 'plazo']++;
  const seg = (n, cls, t) => n ? `<span class="${cls}" style="flex:${n}" title="${t}: ${n}"></span>` : '';
  html += `<div class="ftk banda con-n"><div class="ftk-top"><h1>Seguimiento FT</h1>${areaHero()}${opciones}</div>
    <div class="cab-n"><div class="ftk-nums">
      <div class="hero-kpi"><b>${abiertosTodos.length}</b><span>Abiertos</span></div>
      <div class="hero-kpi ${vencidos ? 'alerta' : ''}"><b>${vencidos}</b><span>Vencidos</span></div>
      <div class="hero-kpi ${sinAviso ? 'alerta' : ''}"><b>${sinAviso}</b><span>${soloBT ? 'Sin subir' : 'Sin avisar'}</span></div>
      <div class="hero-kpi"><b>${todos.length - abiertosTodos.length}</b><span>Cerrados</span></div>
    </div>
    ${abiertosTodos.length ? `<div class="ftk-barra" aria-label="Plazos de los abiertos: ${tramo.plazo} en plazo, ${tramo.porVencer} por vencer, ${tramo.vencido} vencidos, ${tramo.sinFecha} sin fecha">${seg(tramo.plazo, 'az', 'En plazo')}${seg(tramo.porVencer, 'am', 'Por vencer (desde el día ' + PLAZOS_CONTROL.avisoDia + ')')}${seg(tramo.vencido, 'rj', 'Vencido')}${seg(tramo.sinFecha, 'gr', 'Sin fecha')}</div>` : ''}
  </div></div>`;
  if (!lista.length) {
    return html + `<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">No hay casos fuera de tolerancia. Aparecen aquí cuando un resultado de campaña o el análisis de un reclamo queda fuera de tolerancia.</div></div>${seccionNoSuben(noSuben)}</div>`;
  }
  // Una sola línea: el mes y, si hay abiertos, lista o mapa
  const vista = state.ftVista === 'mapa' && abiertos.length ? 'mapa' : 'lista';
  const verComo = (k, t, icono) => `<button type="button" role="tab" aria-selected="${vista === k}" aria-label="${t}" title="${t}" class="${vista === k ? 'on' : ''}" onclick="setFTVista(${jsArg(k)})"><i class="ic ic-${icono}"></i></button>`;
  const meses = filtroMeses(todos, mes); // con un solo mes, en su lugar va el título de la lista
  const linea = (meses || (abiertos.length ? `<div class="section-title">Abiertos (${abiertos.length})</div>` : '')) + (abiertos.length ? `<div class="seg" role="tablist" aria-label="Ver como">${verComo('lista', 'Lista', 'pasos')}${verComo('mapa', 'Mapa', 'mapa')}</div>` : '');
  if (linea) html += `<div class="ft-linea">${linea}</div>`;
  if (vista === 'mapa') return html + mapaFT(abiertos) + seccionNoSuben(noSuben) + '</div>';
  // Fotos del memo que siguen guardadas en un caso (se quitan al cerrar para liberar espacio)
  const nFotos = x => Object.keys(((x.clave === 'reclamo' ? state.reclamos?.[x.id]?.estudio : x.ft?.estudio)?.fotos?.items) || {}).length;
  // Tarjeta de cada caso (rediseño elegido por el equipo, "línea de pasos"): código y FebNoPer, etiqueta del plazo,
  // los pasos del caso (aviso a DELSUR solo en MT, sistema, Resumen punto medido, solución y remedición) unidos por una línea con el
  // paso actual marcado, barra de días hasta el 90 y lo que sigue
  const tarjeta = x => {
    const feb = x.caso.resultado?.febNoPer;
    const { sigue: sig, etapas } = resumenCaso(x, hoy);
    const solucion = x.cerrado || etapas.filter(e => e.k === 'solucion' || e.k === 'ejecucion').every(e => e.ok);
    const porVencer = !x.vencido && !x.plazo?.detenido && x.dias !== null && x.dias >= PLAZOS_CONTROL.avisoDia;
    const p90 = x.plazo || {}; const falta90 = p90.estado === 'sinHora' || p90.estado === 'sinFecha';
    const estado = p90.penalizado ? ['Penalizado', 'rj'] : x.cerrado ? [sig ? 'Normalizado' : 'Cerrado', 've'] : x.vencido ? ['Vencido', 'rj'] : p90.detenido ? ['A tiempo', 'az'] : x.dias === null ? ['Sin fecha', 'gr'] : porVencer ? ['Por vencer', 'am'] : ['En plazo', 'az'];
    const rem = x.remedicionInstalada;
    const pasos = [
      ...(llevaAviso(x) ? [['Aviso', !faltaAviso(x), x.ft.aviso ? `Aviso enviado ${fmtDate(x.ft.aviso.fecha)}` : faltaAviso(x) ? 'Falta avisar a DELSUR' : '']] : []),
      ['Sistema', !faltaSistema(x) || x.cerrado, !faltaSistema(x) || x.cerrado ? '' : 'Falta subir al sistema'],
      ...(llevaResumen(x) ? [['Resumen', !faltaResumen(x) || x.cerrado, !faltaResumen(x) || x.cerrado ? '' : 'Falta enviar Resumen punto medido']] : []),
      ['Solución', solucion, solucion ? '' : 'Falta la solución'],
      [x.cerrado ? 'Normalizado' : rem ? (rem.retirado ? 'Retirada' : 'En campo') : 'Remedición', !!x.cerrado, rem ? `Remedición ${esc(rem.codigo)} ${rem.retirado ? 'retirada' : 'en campo'}` : ''],
    ];
    const actual = pasos.findIndex(p => !p[1]);
    const pct = x.dias === null ? 0 : Math.min(100, Math.round(x.dias * 100 / DIAS_SOLUCION_FT));
    return `<div class="card ft-card ftc ${x.cerrado ? 'cerrado' : ''}" onclick="abrirFT(${jsArg(x.clave)}, ${jsArg(x.id)})">
      <div class="ftc-cab"><div class="ftc-tx"><b>${esc(x.codigo)}</b>${feb === undefined || feb === '' ? '' : ` <span class="ftc-feb" title="FebNoPer">${esc(feb)}%</span>`}
        <div class="n">${esc(x.caso.nombre)} · ${x.tipo === 'reclamo' ? 'Reclamo' : nombreCampana(x)} · ${esc(x.area)}</div></div>
        <span class="ftc-estado ${estado[1]}">${estado[0]}</span></div>
      <div class="ftc-pasos">${pasos.map(([t, ok, largo], i) => `<div class="ftc-p ${ok ? 'ok' : i === actual ? 'act' : ''}"><span class="ftc-c">${ok ? '<i class="ic ic-check"></i>' : ''}</span><span>${t}</span>${largo ? `<span class="sr">${largo}</span>` : ''}</div>`).join('')}</div>
      ${x.cerrado ? '' : x.dias === null ? '<div class="ftc-plazo"><span class="falta">Sin fecha de instalación</span></div>'
        : `<div class="ftc-plazo"><span>Día ${x.dias}</span><div class="ftc-barra"><i class="${estado[1]}" style="width:${pct}%"></i></div><span>${DIAS_SOLUCION_FT}</span></div>`}
      ${x.inicio ? `<div class="ftc-fecha">${x.inicioTXT ? 'Inicio del TXT' : x.externo ? 'Medición inicial (antes de la app)' : 'Instalación'} ${fmtDate(x.inicio)}${x.limite ? ` · plazo ${fmtDate(x.limite)}` : ''}</div>` : ''}
      ${p90.penalizado ? `<div class="ftc-vencido">${sePenalizo(p90)}</div>` : x.vencido ? `<div class="ftc-vencido">${compensa(x) ? 'Más de 90 días: se penalizan los 90 días y la compensación sigue' : 'Más de 90 días. Los reclamos hoy no se compensan'}</div>` : falta90 ? `<div class="ftc-fecha">${p90.estado === 'sinHora' ? 'Remedición el día 90: falta la hora para saber si se penalizó' : 'Cerrado después del día 90: falta cuándo se colocó la remedición'}</div>` : ''}
      ${sig ? `<div class="ftc-sigue">Sigue: <b>${esc(sig.falta)}</b></div>` : ''}
      ${x.cerrado && nFotos(x) ? `<button class="b b-l b-chico ft-quitar-fotos" onclick="event.stopPropagation(); quitarFotosCerrado(${jsArg(x.clave)}, ${jsArg(x.id)})">Quitar ${nFotos(x)} ${nFotos(x) === 1 ? 'foto' : 'fotos'} del memo</button>` : ''}
    </div>`;
  };
  // Con "Todos" y casos de varios meses, los abiertos van agrupados por mes (del más reciente al más antiguo)
  const porMes = !mes && new Set(abiertos.map(mesFT)).size > 1;
  if (abiertos.length && !porMes) html += `${meses ? `<div class="section-title">Abiertos (${abiertos.length})${mes ? ` · ${nombreMes(mes)}` : ''}</div>` : ''}<div class="list">${abiertos.map(tarjeta).join('')}</div>`;
  if (porMes) {
    for (const k of [...new Set(abiertos.map(mesFT))].sort().reverse()) {
      const grupo = abiertos.filter(x => mesFT(x) === k);
      html += `<div class="ft-mes-titulo">${nombreMes(k)} <span>${grupo.length}</span></div><div class="list">${grupo.map(tarjeta).join('')}</div>`;
    }
  }
  const penalizados = cerrados.filter(x => x.plazo?.penalizado).length;
  if (cerrados.length) html += `<div class="section-title" style="margin-top:16px">Cerrados (${cerrados.length})${penalizados ? `, ${penalizados} ${penalizados === 1 ? 'penalizado' : 'penalizados'}` : ''}</div><div class="list">${cerrados.map(tarjeta).join('')}</div>`;
  return html + seccionNoSuben(noSuben) + '</div>';
}

// CR FT que quedaron después de la medición hasta la que se sube al sistema: solo para verlos, sin seguimiento
function seccionNoSuben(lista) {
  if (!lista.length) return '';
  return `<div class="section-title" style="margin-top:16px">No se suben al sistema (${lista.length})</div>
    <div class="aviso aviso-azul"><i class="ic ic-info"></i><div>Salieron fuera de tolerancia pero quedan después de la medición hasta la que se sube al sistema: no llevan seguimiento FT.</div></div>
    <div class="list">${lista.map(x => { const feb = x.caso.resultado?.febNoPer; return `<div class="card ft-card ft-nosube"><div class="ft-item" style="border:none">
      <div class="ft-pct">${feb === undefined || feb === '' ? '—' : esc(feb) + '%'}<small>FebNoPer</small></div>
      <div class="ft-info"><b>${esc(x.codigo)}</b><div class="n">${esc(x.caso.nombre)} · ${nombreCampana(x)} · ${esc(x.area)}</div><div class="tags"><span class="tg gris">No se sube · sin seguimiento</span></div></div></div></div>`; }).join('')}</div>`;
}

// Mapa de los FT abiertos (Leaflet en un iframe, como la pestaña Mapa): color por plazo, código y FebNoPer en cada punto
function mapaFT(abiertos) {
  const { puntos, sinGPS } = puntosFT(abiertos, state.records);
  const n = k => puntos.filter(p => p.plazo.clave === k).length;
  const leyenda = [['vencido', 'Vencido'], ['por_vencer', 'Por vencer'], ['en_plazo', 'En plazo'], ['sin_fecha', 'Sin fecha']]
    .map(([k, t]) => n(k) ? `<span><i style="background:${plazoFT({ vencido: k === 'vencido', dias: k === 'sin_fecha' ? null : k === 'por_vencer' ? 90 : 0 }).color}"></i>${t} (${n(k)})</span>` : '').join('');
  let html = '<div class="ft-mapa">';
  if (puntos.length) {
    const datos = JSON.stringify(puntos).replace(/</g, '\\u003c');
    const doc = `<!DOCTYPE html><html><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css' integrity='sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H' crossorigin='anonymous'/>\x3cscript src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js' integrity='sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH' crossorigin='anonymous'><\/script><style>*{margin:0;padding:0}body,html,#map{width:100%;height:100%;font-family:sans-serif}.et{background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:1px 5px;font-size:10px;font-weight:700;color:#0f172a;box-shadow:none}.et:before{display:none}.pc{font-weight:800;font-size:14px}.dt{border-collapse:collapse;margin:6px 0;font-size:11px}.dt td{padding:2px 6px 2px 0;vertical-align:top;color:#0f172a}.dt td.k{color:#64748b;font-weight:700;white-space:nowrap;font-size:10px}.leaflet-popup-content{max-height:230px;overflow:auto;margin:10px 12px}.pm{font-size:12px;color:#475569;margin-top:2px}<\/style><\/head><body><div id='map'><\/div>\x3cscript>var P=${datos};var map=L.map('map');L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:''}).addTo(map);var b=[];var e=function(s){return String(s).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});};P.forEach(function(p){var m=L.circleMarker([p.lat,p.lng],{radius:8,color:'#fff',weight:2,fillColor:p.plazo.color,fillOpacity:1}).addTo(map);m.bindTooltip(e(p.codigo)+(p.febNoPer?' · '+e(p.febNoPer):''),{permanent:true,direction:'right',offset:[8,0],className:'et'});m.bindPopup('<div class=pc>'+e(p.codigo)+'<\/div><div class=pm>FebNoPer: '+e(p.febNoPer||'—')+'<\/div><div class=pm style="color:'+p.plazo.color+';font-weight:700">'+e(p.plazo.texto)+'<\/div><table class=dt>'+(p.datos||[]).filter(function(d){return d[1]!==''&&d[1]!==null&&['CÓDIGO SIGET','FEBNOPER','PLAZO','LATITUD','LONGITUD'].indexOf(d[0])<0;}).map(function(d){return '<tr><td class=k>'+e(d[0]==='CORTE'?'CT/DS':d[0])+'<\/td><td>'+e(d[1])+'<\/td><\/tr>';}).join('')+'<\/table><a href="https://maps.google.com/?q='+p.lat+','+p.lng+'" target=_blank style="font-size:11px">Ver en Google Maps<\/a>',{maxWidth:260,minWidth:220,autoPan:false});b.push([p.lat,p.lng]);});map.on('popupopen',function(ev){setTimeout(function(){var px=map.project(ev.popup.getLatLng());px.y-=ev.popup._container.clientHeight/2;map.panTo(map.unproject(px),{animate:false});},0);});if(b.length===1)map.setView(b[0],15);else map.fitBounds(b,{paddingTopLeft:[30,30],paddingBottomRight:[150,30]});<\/script><\/body><\/html>`;
    html += `<iframe title="Mapa de los casos FT" src="data:text/html;charset=utf-8,${encodeURIComponent(doc)}"></iframe>`;
  } else html += '<div class="empty"><i class="empty-icon ic ic-mapa"></i><div class="empty-text">Ningún caso FT abierto tiene GPS.</div></div>';
  html += `<div class="ft-mapa-leyenda">${leyenda}</div>`;
  if (sinGPS.length) html += `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i><div>Sin GPS (no salen en el mapa ni en el KML): ${sinGPS.map(esc).join(', ')}</div></div>`;
  return html + '</div>';
}

// Un paso de la solución: marcado (con su fecha editable y quién) o el botón para marcarlo
export function filaHito(x, clave, id, hh) {
  const v = x.ft?.solucion?.hitos?.[hh.k];
  const ids = `ctl-${hh.k}`;
  if (v) {
    return `<div class="hito hecho"><i class="ic ic-check"></i><div class="hito-main"><b>${esc(hh.label)}</b><span>${esc(v.por || '')}</span></div>
      <input type="date" value="${esc(v.fecha)}" title="Fecha" onchange="fechaHitoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(hh.k)}, 'fecha', this.value)">
      ${hh.programada ? `<input type="date" value="${esc(v.programada || '')}" title="Fecha programada" onchange="fechaHitoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(hh.k)}, 'programada', this.value)">` : ''}
      <button class="btn-link" onclick="quitarHitoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(hh.k)})">Deshacer</button></div>`;
  }
  return `<div class="hito"><div class="hito-main"><b>${esc(hh.label)}</b></div>
    ${hh.programada ? `<input type="date" id="${ids}-prog" title="Fecha programada de la ejecución">` : ''}
    <button class="btn-accion" onclick="marcarHitoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(hh.k)}, null, ${hh.programada ? `{ programada: document.getElementById('${ids}-prog').value }` : '{}'})"><i class="ic ic-check"></i> Marcar</button></div>`;
}

// Recordatorio de las fotos de los trabajos antes de la remedición (en Seguimiento FT y al registrar la remedición)
export function avisoFotos(hecho) {
  if (hecho) return '';
  return `<div class="aviso-fotos"><i class="ic ic-alerta"></i><div><b>Antes de remedir: toma fotografías de los trabajos realizados</b>
    <span>Todo lo que se hizo para mejorar el voltaje (cambio de trafo, transferencia, conexiones, etc.). Después súbelas a la carpeta compartida <b>MEMOS</b>.</span></div></div>`;
}

// En el formulario de instalación: si el código es la remedición de un caso FT abierto, recuerda las fotos
export function avisoRemedicionHTML(codigo) {
  const x = ftDeRemedicion(codigo, todosFT(state.campanas, state.reclamos, state.records, hoyLocal()));
  if (!x) return '';
  return `<div class="aviso-remedicion-tit">Remedición del caso FT ${esc(x.codigo)}</div>` + (avisoFotos(x.ft.fotos) || '<div class="aviso aviso-verde"><i class="ic ic-check"></i> Fotos de los trabajos ya subidas a MEMOS</div>');
}
