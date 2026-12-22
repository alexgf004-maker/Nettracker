// Pestaña Seguimiento FT: casos fuera de tolerancia de todas las campañas, con su plazo de 90 días
import { casosFT, DIAS_SOLUCION_FT, faltaAviso, ftDeRemedicion, llevaAviso, pasosFT, mesFT, plazoFT, procesoCasoFT, puntosFT, RUTAS_FT, sugerenciaNormalizado } from '../domain/ft.js';
import { graficaLinea } from './analisis-reclamo.js';
import { COLOR_FASE } from './graficas.js';
import { remedicionesPorDespachar } from '../domain/remediciones.js';
import { listaExpedientes, procesoExpediente, todosFT } from '../domain/expedientes.js';
import { hoyLocal, nombreCampana } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { areaVista, tagPlazo } from './trabajo.js';
import { areaHero, htmlLineaProceso } from './componentes.js';
import { USUARIOS, userArea } from '../config.js';
import { ESTADOS_CONTROL, estadoAutomatico, estadoControl, HITOS_CIERRE, hitosAplican, PLAZOS_CONTROL, plazosControl } from '../domain/control.js';

const esc = s => escapeHtml(s ?? '');

// Casos FT que se ven en Seguimiento FT (según el área elegida)
export const listaFTVista = (hoy = hoyLocal()) => todosFT(state.campanas, state.reclamos, state.records, hoy).filter(x => !areaVista() || x.area === areaVista());

// Mes elegido en Seguimiento FT (vacío: todos); si ya no hay casos de ese mes se ven todos
export const mesFTElegido = lista => (state.ftMes && lista.some(x => mesFT(x) === state.ftMes) ? state.ftMes : '');
const nombreMes = k => (k ? nombreCampana({ anio: Number(k.slice(0, 4)), mes: Number(k.slice(5, 7)) }) : 'Sin mes');

// Botones por mes (del más reciente al más antiguo) con los abiertos de cada uno
function filtroMeses(lista, elegido) {
  const meses = [...new Set(lista.map(mesFT))].sort().reverse();
  if (meses.length < 2) return '';
  const abiertos = k => lista.filter(x => !x.cerrado && mesFT(x) === k).length;
  const boton = (k, texto, n) => `<button class="${elegido === k ? 'active' : ''}" onclick="setFTMes(${jsArg(k)})">${texto}${n ? ` <b>${n}</b>` : ''}</button>`;
  return `<div class="ft-meses memo-chips" role="tablist">${boton('', 'Todos', lista.filter(x => !x.cerrado).length)}${meses.map(k => boton(k, nombreMes(k), abiertos(k))).join('')}</div>`;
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
  const sinAviso = abiertosTodos.filter(x => (soloBT ? !x.ft.sistema : faltaAviso(x))).length;
  const vencidos = abiertosTodos.filter(x => x.vencido).length;
  const porDespachar = remedicionesPorDespachar(todos, state.records).length;
  let html = '<div class="content">';
  // Tarjeta de arriba (rediseño elegido por el equipo): chica, con los números y una barra de plazos de los abiertos
  const tramo = { plazo: 0, porVencer: 0, vencido: 0, sinFecha: 0 };
  for (const x of abiertosTodos) tramo[x.vencido ? 'vencido' : x.dias === null ? 'sinFecha' : x.dias >= PLAZOS_CONTROL.avisoDia ? 'porVencer' : 'plazo']++;
  const seg = (n, cls, t) => n ? `<span class="${cls}" style="flex:${n}" title="${t}: ${n}"></span>` : '';
  html += `<div class="ftk"><div class="ftk-top"><h1>Seguimiento FT</h1>${areaHero()}</div>
    <div class="ftk-nums">
      <div class="hero-kpi"><b>${abiertosTodos.length}</b><span>Abiertos</span></div>
      <div class="hero-kpi ${vencidos ? 'alerta' : ''}"><b>${vencidos}</b><span>Vencidos</span></div>
      <div class="hero-kpi ${sinAviso ? 'alerta' : ''}"><b>${sinAviso}</b><span>${soloBT ? 'Sin subir' : 'Sin avisar'}</span></div>
      <div class="hero-kpi"><b>${todos.length - abiertosTodos.length}</b><span>Cerrados</span></div>
    </div>
    ${abiertosTodos.length ? `<div class="ftk-barra" aria-label="Plazos de los abiertos: ${tramo.plazo} en plazo, ${tramo.porVencer} por vencer, ${tramo.vencido} vencidos, ${tramo.sinFecha} sin fecha">${seg(tramo.plazo, 'az', 'En plazo')}${seg(tramo.porVencer, 'am', 'Por vencer (desde el día ' + PLAZOS_CONTROL.avisoDia + ')')}${seg(tramo.vencido, 'rj', 'Vencido')}${seg(tramo.sinFecha, 'gr', 'Sin fecha')}</div>` : ''}
  </div>
  <div class="ftk-acc"><button class="b b-g" onclick="abrirDespachoRemediciones()" aria-label="Despacho de remediciones${porDespachar ? ` (${porDespachar})` : ''}" title="Despacho de remediciones"><i class="ic ic-despachos"></i> Despachar remediciones${porDespachar ? ` (${porDespachar})` : ''}</button>
    <button class="b b-g" onclick="abrirCasoExterno()" aria-label="Caso FT que no está en la app" title="Caso FT que no está en la app"><i class="ic ic-plus"></i> FT externo</button></div>`;
  html += filtroMeses(todos, mes);
  if (!lista.length) {
    return html + `<div class="empty"><i class="empty-icon ic ic-ft"></i><div class="empty-text">No hay casos fuera de tolerancia. Aparecen aquí cuando un resultado de campaña o el análisis de un reclamo queda fuera de tolerancia.</div></div>${seccionNoSuben(noSuben)}</div>`;
  }
  // Lista o mapa de los abiertos; el mapa también se baja como KML para Google My Maps
  const vista = state.ftVista === 'mapa' && abiertos.length ? 'mapa' : 'lista';
  if (abiertos.length) {
    html += `<div class="ft-vista"><div class="seg" role="tablist"><button role="tab" class="${vista === 'lista' ? 'on' : ''}" onclick="setFTVista('lista')"><i class="ic ic-ft"></i> Lista</button><button role="tab" class="${vista === 'mapa' ? 'on' : ''}" onclick="setFTVista('mapa')"><i class="ic ic-mapa"></i> Mapa</button></div>
      <button class="b b-g" onclick="bajarKMLFT()" title="Archivo para importar en Google My Maps"><i class="ic ic-descargar"></i> Bajar KML (My Maps)</button></div>`;
  }
  if (vista === 'mapa') return html + mapaFT(abiertos) + seccionNoSuben(noSuben) + '</div>';
  // Fotos del memo que siguen guardadas en un caso (se quitan al cerrar para liberar espacio)
  const nFotos = x => Object.keys(((x.clave === 'reclamo' ? state.reclamos?.[x.id]?.estudio : x.ft?.estudio)?.fotos?.items) || {}).length;
  // Tarjeta de cada caso (rediseño elegido por el equipo, "línea de pasos"): código y FebNoPer, etiqueta del plazo,
  // los pasos del caso (aviso a DELSUR solo en MT, sistema, Resumen punto medido y remedición) unidos por una línea con el
  // paso actual marcado, barra de días hasta el 90 y lo que sigue
  const tarjeta = x => {
    const feb = x.caso.resultado?.febNoPer;
    const sig = x.cerrado ? null : pasosFT(x, hoy).find(p => !p.hecho) || null;
    const porVencer = !x.vencido && x.dias !== null && x.dias >= PLAZOS_CONTROL.avisoDia;
    const estado = x.cerrado ? ['Cerrado', 've'] : x.vencido ? ['Vencido', 'rj'] : x.dias === null ? ['Sin fecha', 'gr'] : porVencer ? ['Por vencer', 'am'] : ['En plazo', 'az'];
    const rem = x.remedicionInstalada;
    const pasos = [
      ...(llevaAviso(x) ? [['Aviso', !!x.ft.aviso, x.ft.aviso ? `Aviso enviado ${fmtDate(x.ft.aviso.fecha)}` : 'Falta avisar a DELSUR']] : []),
      ['Sistema', !!x.ft.sistema || x.cerrado, x.ft.sistema || x.cerrado ? '' : 'Falta subir al sistema'],
      ['Resumen', !!x.ft.resumen || x.cerrado, x.ft.resumen || x.cerrado ? '' : 'Falta enviar Resumen punto medido'],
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
      ${x.vencido ? '<div class="ftc-vencido">Más de 90 días: se penalizan los 90 días y la compensación sigue</div>' : ''}
      ${sig || x.ft.ruta ? `<div class="ftc-sigue">${sig ? `Sigue: <b>${esc(sig.texto)}</b>` : ''}${x.ft.ruta ? `<span class="ftc-ruta">${sig ? ' · ' : ''}Ruta ${esc(x.ft.ruta)}</span>` : ''}</div>` : ''}
      ${x.cerrado && nFotos(x) ? `<button class="b b-l b-chico ft-quitar-fotos" onclick="event.stopPropagation(); quitarFotosCerrado(${jsArg(x.clave)}, ${jsArg(x.id)})">Quitar ${nFotos(x)} ${nFotos(x) === 1 ? 'foto' : 'fotos'} del memo</button>` : ''}
    </div>`;
  };
  // Con "Todos" y casos de varios meses, los abiertos van agrupados por mes (del más reciente al más antiguo)
  const porMes = !mes && new Set(abiertos.map(mesFT)).size > 1;
  if (abiertos.length && !porMes) html += `<div class="section-title">Abiertos (${abiertos.length})${mes ? ` · ${nombreMes(mes)}` : ''}</div><div class="list">${abiertos.map(tarjeta).join('')}</div>`;
  if (porMes) {
    html += `<div class="section-title">Abiertos (${abiertos.length})</div>`;
    for (const k of [...new Set(abiertos.map(mesFT))].sort().reverse()) {
      const grupo = abiertos.filter(x => mesFT(x) === k);
      html += `<div class="ft-mes-titulo">${nombreMes(k)} <span>${grupo.length}</span></div><div class="list">${grupo.map(tarjeta).join('')}</div>`;
    }
  }
  if (cerrados.length) html += `<div class="section-title" style="margin-top:16px">Cerrados (${cerrados.length})</div><div class="list">${cerrados.map(tarjeta).join('')}</div>`;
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

export function renderFTModal() {
  const { clave, id } = state.ftEdit;
  const x = todosFT(clave === 'reclamo' ? {} : { [clave]: state.campanas?.[clave] }, clave === 'reclamo' ? state.reclamos : {}, state.records, hoyLocal()).find(f => f.id === id);
  if (!x) return '';
  const ft = x.ft; const rem = ft.remedicion || {};
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(x.codigo)}</div><div class="page-sub">${esc(x.caso.nombre)} · FebNoPer ${esc(x.caso.resultado?.febNoPer ?? '—')} %</div></div><button class="modal-cerrar" onclick="cerrarFT()" title="Cerrar">✕</button></div>`;
  // Línea de etapas del proceso del caso (Fase 1)
  const exp = x.tipo === 'reclamo' ? listaExpedientes(state.reclamos, state.records, hoyLocal()).find(e => e.id === x.id) : null;
  html += htmlLineaProceso(x.tipo === 'reclamo' ? (exp ? procesoExpediente(exp) : null) : procesoCasoFT(x));
  // Estudio de varios puntos (solo BT, Fase 3)
  if (x.area === 'CPT BT') {
    const trafo = x.tipo === 'reclamo' ? (state.reclamos?.[x.id]?.ct || state.reclamos?.[x.id]?.corte || '') : (x.caso.ct || '');
    const n = Object.keys((x.tipo === 'reclamo' ? state.reclamos?.[x.id]?.estudio : x.ft?.estudio)?.puntos || {}).length;
    html += `<button class="btn btn-secondary btn-estudio" onclick='abrirEstudio(${JSON.stringify(x.tipo === 'reclamo' ? 'reclamo' : 'campana')}, ${JSON.stringify(clave)}, ${JSON.stringify(id)}, ${esc(JSON.stringify({ codigo: x.codigo, trafoCaso: trafo }))})'><i class="ic ic-grafica"></i> Estudio: comparar puntos y proponer solución${n ? ` (${n} ${n === 1 ? 'punto' : 'puntos'})` : ''}</button>`;
  }
  if (x.tipo === 'reclamo' && x.instId) html += `<button class="btn btn-secondary" onclick="cerrarFT(); abrirAnalisisReclamo(${jsArg(x.instId)})"><i class="ic ic-grafica"></i> Ver análisis de la medición</button>`;
  else if (x.caso.resultado?.graficas) html += `<button class="btn btn-secondary" onclick="verGraficas(${jsArg(clave)}, ${jsArg(id)})"><i class="ic ic-grafica"></i> Ver gráficas de voltaje y corriente</button>`;
  html += `<div class="panel-fila"><span>${x.inicioTXT ? 'Inicio de la medición inicial (según el TXT, sin instalación registrada)' : 'Instalación de la medición inicial'}</span><b>${fmtDate(x.inicio)}</b></div>`;
  html += `<div class="panel-fila"><span>Plazo de ${DIAS_SOLUCION_FT} días</span><b>${fmtDate(x.limite)}${x.dias !== null ? ` · día ${x.dias}` : ''}</b></div>`;

  // Plazos del Control de casos (día 82 para ejecutar, presupuesto, Construcción, carga al sistema)
  const pz = plazosControl(x, hoyLocal());
  html += `<div class="panel-fila"><span>Estado</span><b>${esc(estadoControl(x))}</b></div>`;
  if (pz.limiteEjec && !pz.cerrado) html += `<div class="panel-fila"><span>Ejecutar a más tardar (día ${PLAZOS_CONTROL.diaEjecucion})</span><b>${fmtDate(pz.limiteEjec)}</b></div>`;
  pz.avisos.forEach(a => { html += `<div class="aviso aviso-${a.nivel}"><i class="ic ic-alerta"></i> ${esc(a.texto)}</div>`; });
  // En BT no se avisa a DELSUR por correo (confirmado): los pasos empiezan en subir el caso al sistema
  let n = 0; const titulo = t => `<div class="section-title" style="margin-top:12px">${++n}. ${t}</div>`;
  if (llevaAviso(x)) {
    html += titulo('Aviso a DELSUR');
    html += `<button class="btn ${ft.aviso ? 'btn-secondary' : 'btn-primary'}" onclick="abrirCorreoFT(${jsArg(clave)}, ${jsArg(id)})"><i class="ic ic-correo"></i> Preparar correo a DELSUR</button>`;
    html += ft.aviso
      ? `<div class="aviso aviso-verde"><i class="ic ic-check"></i> Enviado el ${fmtDate(ft.aviso.fecha)} por ${esc(ft.aviso.por)} <button class="btn-link" onclick="quitarAvisoFT(${jsArg(clave)}, ${jsArg(id)})">Deshacer</button></div>`
      : `<button class="btn btn-secondary" onclick="marcarAvisoFT(${jsArg(clave)}, ${jsArg(id)})"><i class="ic ic-check"></i> Marcar aviso enviado por correo</button>`;
  }

  // Pasos que se marcan con fecha y quién (salen en Inicio hasta marcarlos)
  const paso = (k, hecho, boton, icono) => ft[k]
    ? `<div class="aviso aviso-verde"><i class="ic ic-check"></i> ${hecho} el ${fmtDate(ft[k].fecha)} por ${esc(ft[k].por)} <button class="btn-link" onclick="quitarPasoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(k)})">Deshacer</button></div>`
    : `<button class="btn btn-primary" onclick="marcarPasoFT(${jsArg(clave)}, ${jsArg(id)}, ${jsArg(k)})"><i class="ic ic-${icono}"></i> ${boton}</button>`;
  html += titulo('Subir el caso al sistema');
  html += paso('sistema', 'Subido', 'Marcar caso subido al sistema', 'subir');
  html += titulo('Resumen punto medido');
  if (!ft.resumen) html += '<div class="aviso aviso-amarillo ft-recordatorio"><i class="ic ic-correo"></i> Envía por correo el <b>Resumen punto medido</b>: la gráfica que genera el sistema al subir el caso.</div>';
  html += paso('resumen', 'Enviado', 'Marcar Resumen punto medido enviado', 'correo');

  html += titulo('Ruta de solución');
  html += `<div class="field"><select onchange="setRutaFT(${jsArg(clave)}, ${jsArg(id)}, this.value)"><option value="">Sin definir</option>${RUTAS_FT.map(r => `<option ${ft.ruta === r ? 'selected' : ''}>${r}</option>`).join('')}</select></div>`;
  html += `<div class="field"><label>Compensación diaria informada (el cálculo de montos está pendiente de definir)</label><input inputmode="decimal" value="${esc(ft.compensacionDiaria ?? '')}" onchange="setCompensacionFT(${jsArg(clave)}, ${jsArg(id)}, this.value)"></div>`;

  html += bloqueSolucion(x, clave, id);
  html += '<div class="section-title" style="margin-top:12px">Bitácora</div><div class="filas">';
  (ft.notas || []).forEach(n => { html += `<div class="fila"><div class="fila-main"><div class="fila-sub">${fmtDate(n.fecha)} · ${esc(n.por)}</div><div>${esc(n.texto)}</div></div></div>`; });
  html += `</div><div class="row"><input id="ft-nota" value="${esc(state.ftNota)}" oninput="setFTNota(this.value)" placeholder="Ej.: mediciones aledañas, memo de soluciones, presupuesto enviado…"><button class="btn-accion" onclick="agregarNotaFT(${jsArg(clave)}, ${jsArg(id)})">Agregar</button></div>`;

  html += titulo('Remedición (cierra el caso)');
  html += avisoFotos(ft.fotos);
  html += paso('fotos', 'Fotos subidas a MEMOS', 'Marcar fotos subidas a MEMOS', 'subir');
  if (x.remedicionInstalada) html += `<div class="aviso aviso-azul"><i class="ic ic-info"></i> Instalación encontrada: ${esc(x.remedicionInstalada.codigo)} desde el ${fmtDate(x.remedicionInstalada.fecha)}${x.remedicionInstalada.retirado ? ' (retirada)' : ''}</div>`;
  html += `<div class="row"><div class="field"><label>Código</label><input value="${esc(rem.codigo || x.remedicionInstalada?.codigo || '')}" onchange="setRemedicionFT(${jsArg(clave)}, ${jsArg(id)}, 'codigo', this.value)"></div>
    <div class="field"><label>Fecha</label><input type="date" value="${esc(rem.fecha || '')}" onchange="setRemedicionFT(${jsArg(clave)}, ${jsArg(id)}, 'fecha', this.value)"></div></div>`;
  // Análisis del TXT de la remedición (casos de campaña, MT y BT): solo sugiere la respuesta (confirmado)
  const ra = rem.analisis; const sug = sugerenciaNormalizado(ra);
  if (x.tipo !== 'reclamo') html += bloqueRemedicion(clave, id, ra, sug);
  else html += '<div class="page-sub">La remedición del reclamo (RE2…) se analiza en su expediente, como las demás mediciones.</div>';
  const marca = v => (sug === v && rem.normalizado !== v ? ' sugerido' : '');
  html += `<div class="field"><label>¿La remedición demuestra que el voltaje se normalizó?</label><div class="segmento segmento-ancho">
    <button class="${rem.normalizado === true ? 'active' : ''}${marca(true)}" onclick="setRemedicionFT(${jsArg(clave)}, ${jsArg(id)}, 'normalizado', true)">Sí, se normalizó</button>
    <button class="${rem.normalizado === false ? 'active' : ''}${marca(false)}" onclick="setRemedicionFT(${jsArg(clave)}, ${jsArg(id)}, 'normalizado', false)">No</button></div></div>`;
  html += x.cerrado ? '<div class="aviso aviso-verde"><i class="ic ic-check"></i> Caso cerrado por remedición normalizada</div>' : '';
  html += titulo('Cierre');
  html += HITOS_CIERRE.map(hh => filaHito(x, clave, id, hh)).join('');
  html += '<button class="btn btn-secondary" style="margin-top:8px" onclick="cerrarFT()">Cerrar</button>';
  return html + '</div></div>';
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

// Solución del caso (Control de casos): trabajo menor o mayor, responsable, pasos con fecha y los datos del MCI
function bloqueSolucion(x, clave, id) {
  const sol = x.ft?.solucion || {};
  let html = '<div class="section-title" style="margin-top:12px">Solución (Control de casos)</div>';
  html += `<div class="row"><div class="field"><label>Trabajo</label><div class="segmento">
      <button class="${sol.trabajo === 'menor' ? 'active' : ''}" onclick="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'trabajo', 'menor')">Menor</button>
      <button class="${sol.trabajo === 'mayor' ? 'active' : ''}" onclick="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'trabajo', 'mayor')">Mayor (con presupuesto)</button></div></div>
    <div class="field"><label>Responsable</label><select onchange="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'responsable', this.value)"><option value="">Sin asignar</option>${USUARIOS.map(u => `<option ${sol.responsable === u.nombre ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}</select></div></div>`;
  html += `<div class="field"><label>Estado</label><select onchange="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'estado', this.value)"><option value="">Automático: ${esc(estadoAutomatico(x))}</option>${ESTADOS_CONTROL.map(e => `<option ${sol.estado === e ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></div>`;
  html += hitosAplican(sol.trabajo).map(hh => filaHito(x, clave, id, hh)).join('');
  html += `<div class="row"><div class="field"><label>PPTO / RI</label><input value="${esc(sol.ri || '')}" onchange="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'ri', this.value)"></div>
    <div class="field"><label>Código FPE</label><input value="${esc(sol.fpe || '')}" onchange="setSolucionFT(${jsArg(clave)}, ${jsArg(id)}, 'fpe', this.value)"></div></div>`;
  return html;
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

// Remedición de un caso de campaña: subir el TXT, su resultado (mismos criterios de Resultados) y su gráfica
function bloqueRemedicion(clave, id, a, sug) {
  let html = `<div class="rem-analisis"><div class="rem-cab"><b>Análisis de la remedición</b>
    <label class="btn-accion"><i class="ic ic-subir"></i> ${a ? 'Cambiar TXT' : 'Subir TXT de la remedición'}<input type="file" accept=".txt,text/plain" hidden onchange="subirTXTRemedicionFT(${jsArg(clave)}, ${jsArg(id)}, this.files); this.value=''"></label></div>`;
  if (!a) return html + '<div class="page-sub">Sube el TXT de la remedición (CR2…) para calcular su FebNoPer con los datos del caso.</div></div>';
  const dt = a.medicion === 'valida' && a.tolerancia ? (a.tolerancia === 'dentro' ? '<span class="tg verde">DT</span>' : '<span class="tg rojo">FT</span>') : '';
  const est = { valida: 'Válida', fallida: 'Fallida', revisar: 'Por revisar' }[a.medicion] || a.estado;
  html += `<div class="rem-datos"><span>Archivo <b>${esc(a.archivo)}</b></span><span>Registros <b>${a.registros ?? '—'}</b></span><span>Válidos <b>${a.validos ?? '—'}</b></span><span>FT <b>${a.ft ?? '—'}</b></span>
    <span>FebNoPer <b>${a.febNoPer !== null && a.febNoPer !== undefined ? `${esc(a.febNoPer)} %` : '—'}</b> ${dt}</span><span>Medición <b>${esc(est)}</b></span></div>`;
  if (a.medicion !== 'valida' && a.detalle) html += `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> ${esc(a.detalle)}</div>`;
  if (sug !== null) html += `<div class="aviso ${sug ? 'aviso-verde' : 'aviso-rojo'}"><i class="ic ${sug ? 'ic-check' : 'ic-alerta'}"></i> Sugerencia: <b>${sug ? 'Sí, se normalizó' : 'No se normalizó'}</b> (remedición válida ${sug ? 'dentro' : 'fuera'} de tolerancia). Confírmalo abajo.</div>`;
  const l = state.remLectura;
  if (l?.clave === clave && l.id === id && l.d) {
    const fases = Object.keys(l.d.U || {}).filter(p => l.d.U[p]?.v?.some(v => v > 0));
    const banda = a.nominal && a.tol ? { nominal: a.nominal, tol: a.tol, sup: a.nominal * (1 + a.tol), inf: a.nominal * (1 - a.tol) } : null;
    html += graficaLinea({ id: 'rem-' + id, titulo: `Tensión de la remedición ${a.archivo}`, unidad: 'V', t: l.d.t, fechas: l.d.fechas, series: fases.map(p => ({ nombre: `U${p}`, color: COLOR_FASE[p], v: l.d.U[p].v })), banda, piso: banda ? banda.nominal * 0.7 : null });
  } else html += `<button class="b b-g b-chico" onclick="verGraficaRemedicionFT(${jsArg(clave)}, ${jsArg(id)})"><i class="ic ic-grafica"></i> Ver gráfica de tensión</button>`;
  return html + '</div>';
}
