// Pestaña Mapa
import { state } from '../state.js';
import { calcSt, daysUntil } from '../utils.js';

export function renderMapa() {
  let html = '';
  const areaColor = a => a === 'CPT BT' ? '#16a34a' : a === 'Campos y Servicios' ? '#ea580c' : '#0057b8';
  const visibles = state.records.filter(r => {
    const st = calcSt(r);
    const areaOk = state.mapaFiltro === 'TODOS' || (r.areaInstalacion||'CPT MT') === state.mapaFiltro;
    return (st === 'ACTIVO' || st === 'PROXIMO' || st === 'VENCIDO') && r.lat && r.lng && areaOk;
  });
  const sinGPS = state.records.filter(r => {
    const st = calcSt(r);
    return (st === 'ACTIVO' || st === 'PROXIMO' || st === 'VENCIDO') && (!r.lat || !r.lng);
  });
  const countActivo = state.records.filter(r => calcSt(r)==='ACTIVO' && r.lat).length;
  const countProximo = state.records.filter(r => calcSt(r)==='PROXIMO' && r.lat).length;
  const countVencido = state.records.filter(r => calcSt(r)==='VENCIDO' && r.lat).length;

  // Build iframe HTML with embedded Leaflet map
  const markers = visibles.map(r => {
    const st = calcSt(r);
    const area = r.areaInstalacion || 'CPT MT';
    const color = areaColor(area);
    const proximo = st === 'PROXIMO';
    const vencido = st === 'VENCIDO';
    const markerColor = vencido ? '#dc2626' : areaColor(area);
    const label = vencido ? 'Vencido' : proximo ? 'Retiro próximo' : 'Activo';
    const dias = daysUntil(r.fechaRetiro);
    const diasTxt = dias === 0 ? 'HOY' : dias > 0 ? 'en ' + dias + 'd' : Math.abs(dias) + 'd vencido';
    return JSON.stringify({lat: parseFloat(r.lat), lng: parseFloat(r.lng), serie: r.serie, modelo: r.modelo||'', caso: r.caso, lugar: r.lugar||'', label, color: markerColor, proximo, vencido, dias: diasTxt, area});
  });

  const mapHtml = `<!DOCTYPE html><html><head><meta charset='UTF-8'><meta name='viewport' content='width=device-width,initial-scale=1'><link rel='stylesheet' href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css' integrity='sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H' crossorigin='anonymous'/>\x3cscript src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js' integrity='sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH' crossorigin='anonymous'><\/script><style>*{margin:0;padding:0}body,html,#map{width:100%;height:100%}.leaflet-popup-content{font-family:sans-serif;min-width:140px}.ps{font-weight:800;font-size:14px;color:#0a1628}.pm{font-size:12px;color:#64748b;margin-top:2px}.pb{display:inline-block;padding:2px 8px;border-radius:20px;font-size:10px;font-weight:700;margin-top:5px}<\/style><\/head><body><div id='map'><\/div>\x3cscript>var markers=${JSON.stringify(markers)};var map=L.map('map');L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:''}).addTo(map);var bounds=[];markers.forEach(function(m){var d=JSON.parse(m);var border=d.vencido?'3px solid #dc2626':d.proximo?'3px solid #ef4444':'3px solid white';var dot=d.proximo?'<div style="position:absolute;top:-4px;right:-4px;width:7px;height:7px;border-radius:50%;background:#ef4444;border:1px solid white"><\/div>':'';var icon=L.divIcon({className:'',html:'<div style="position:relative;width:16px;height:16px;border-radius:50%;background:'+d.color+';border:'+border+';box-shadow:0 2px 8px rgba(0,0,0,.4)">'+(d.proximo?'<div style="position:absolute;top:-5px;right:-5px;width:8px;height:8px;border-radius:50%;background:#ef4444;border:1px solid white"><\/div>':'')+'<\/div>',iconSize:[16,16],iconAnchor:[8,8]});var popup='<div class=ps>'+d.serie+'<\/div><div class=pm>'+d.modelo+'<\/div><div class=pm>'+d.lugar+'<\/div><div class=pm>#'+d.caso+' · '+(d.area||'CPT MT')+'<\/div><span class=pb style="background:'+(d.color=='#0057b8'?'#e8f0fb':'#fffbeb')+';color:'+d.color+'">'+d.label+'<\/span><br><a href="https://maps.google.com/?q='+d.lat+','+d.lng+'" target=_blank style="font-size:11px;color:#0057b8;margin-top:4px;display:inline-block">Ver en Google Maps →<\/a>';L.marker([d.lat,d.lng],{icon:icon}).bindPopup(popup).addTo(map);bounds.push([d.lat,d.lng]);});if(bounds.length>0){if(bounds.length===1){map.setView(bounds[0],14);}else{map.fitBounds(bounds,{padding:[20,20]});}}else{map.setView([13.7942,-88.8965],8);}<\/script><\/body><\/html>`;

  const encodedHtml = 'data:text/html;charset=utf-8,' + encodeURIComponent(mapHtml);

  const num = (n, texto, clase = '') => `<div class="hero-kpi ${clase}"><b>${n}</b><span>${texto}</span></div>`;
  html += `<div class="mapa-pag"><div class="hero banda con-n"><div class="hero-top"><div><h1 class="hero-titulo">Mapa</h1></div><div class="segmento area-sel" role="group" aria-label="Área">${[['TODOS', 'Todas'], ['CPT MT', 'MT'], ['CPT BT', 'BT'], ['Campos y Servicios', 'Campos']].map(([k, t]) => `<button class="${state.mapaFiltro === k ? 'active' : ''}" aria-pressed="${state.mapaFiltro === k}" onclick="setMapaFiltro('${k}')">${t}</button>`).join('')}</div></div>
    <div class="cab-n"><div class="hero-kpis">${num(visibles.length, 'En el mapa')}${num(countActivo, 'Activos')}${num(countProximo, 'Retiro próximo')}${num(countVencido, 'Vencidos', countVencido ? 'alerta' : '')}</div></div></div>`;
  html += visibles.length ? `<iframe class="mapa-marco" title="Mapa de instalaciones" src="${encodedHtml}"></iframe>`
    : '<div class="empty mapa-marco"><i class="empty-icon ic ic-mapa"></i><div class="empty-text">No hay instalaciones en campo con GPS.</div></div>';
  if (sinGPS.length) html += `<div class="cft-av amarillo"><i class="ic ic-alerta"></i><span>${sinGPS.length} ${sinGPS.length === 1 ? 'instalación' : 'instalaciones'} sin GPS: no ${sinGPS.length === 1 ? 'sale' : 'salen'} en el mapa</span></div>`;
  html += `<div class="cal-leyenda">${[['#0057b8', 'CPT MT'], ['#16a34a', 'CPT BT'], ['#ea580c', 'Campos y Servicios'], ['#dc2626', 'Vencido']].map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}<span><i class="aro"></i>Retiro próximo</span></div>`;
  html += '</div>';
  return html;
}
