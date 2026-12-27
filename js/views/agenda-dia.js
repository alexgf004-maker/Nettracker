// Agenda del día en campo (lista numerada, elegida por el equipo): retiros, instalaciones, inspecciones y trabajos con
// fecha ese día, en el orden más corto, con la ruta en Google Maps. Lo de Campos y Servicios va aparte: lo hacen ellos
import { casosPorVisitar } from '../domain/visitas.js';
import { agendaDelDia, enlaceRuta, km } from '../domain/equipo-trabajo.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { hoyLocal, sumarDias } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { areaHero, heroSeccion } from './componentes.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fecha = f => new Date(`${f}T12:00:00`); const corto = f => `${DIA[fecha(f).getDay()].slice(0, 3)} ${fecha(f).getDate()}`;

export function renderAgendaDia() {
  const hoy = hoyLocal(); const dia = state.agendaDia && state.agendaDia >= hoy ? state.agendaDia : hoy;
  const datos = { registros: state.records, campanas: state.campanas, expedientes: listaExpedientes(state.reclamos, state.records, hoy), ft: todosFT(state.campanas, state.reclamos, state.records, hoy) };
  const de = d => agendaDelDia(datos, d, hoy, areaVista()); const lista = de(dia); const nuestras = lista.filter(t => !t.contratista); const ruta = nuestras.filter(t => t.p); const sin = nuestras.filter(t => !t.p); const cys = lista.filter(t => t.contratista);
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, i)).map(d => ({ d, n: (d === dia ? lista : de(d)).filter(t => !t.contratista).length })).filter(x => x.n || x.d === hoy || x.d === dia);
  const tramo = i => (i ? km(ruta[i - 1].p, ruta[i].p) : 0); const total = ruta.reduce((s, _, i) => s + tramo(i), 0); const km1 = v => (v < 1 ? 'menos de 1 km' : `${Math.round(v)} km`); const titulo = `${dia === hoy ? 'Hoy, ' : ''}${DIA[fecha(dia).getDay()]} ${fecha(dia).getDate()}`.replace(/^./, c => c.toUpperCase());
  const QUE = { instalar: t => `Instalar ${t.equipo || 'equipo'}`, retirar: t => `Retirar ${t.equipo || 'equipo'}`, inspeccion: t => `Inspección ${t.caso}`, ejecucion: t => `Trabajo en ${t.caso}` };
  const boton = t => (t.clase === 'retirar' ? ['Retirar', `openRetiroModal(${jsArg(t.instId)})`] : t.clase === 'instalar' ? ['Ver', `goToInstall(${jsArg(t.instId)})`] : t.clase === 'inspeccion' ? ['Abrir', `irAInspeccion(${jsArg(t.id)})`] : ['Abrir', `switchTab('ft'); abrirFT(${jsArg(t.clave)}, ${jsArg(t.id)})`]);
  const fila = (t, marca, dist) => { const [b, f] = boton(t); return `<div class="agd-fila">${marca}<div class="agd-tx"><b>${esc(QUE[t.clase](t))}</b><small>${[esc(t.lugar || t.caso), dist ? `a ${dist}` : '', t.atraso ? `<span class="exped-urge">${t.atraso === 1 ? '1 día' : `${t.atraso} días`} de atraso</span>` : ''].filter(Boolean).join(', ')}</small></div><button type="button" class="ag-boton" onclick="${f}">${b}</button></div>`; };
  const caja = (t, n, cuerpo) => `<section class="eqf-caja agd"><div class="eqf-t"><span>${t}<small>${n}</small></span></div>${cuerpo}</section>`;
  const enlace = enlaceRuta(ruta); const nVisitar = casosPorVisitar(state, hoy, areaVista()).length;
  return `<div class="content agenda-dia">${heroSeccion({ titulo, sub: `${nuestras.length} ${nuestras.length === 1 ? 'parada' : 'paradas'}${ruta.length > 1 ? `, ${total < 1 ? '' : 'unos '}${km1(total)} en línea recta` : ''}`, derecha: areaHero() })}
    <div class="memo-chips agd-dias">${dias.map(x => `<button type="button" class="${x.d === dia ? 'active' : ''}" aria-pressed="${x.d === dia}" onclick="setAgendaDia(${jsArg(x.d)})">${x.d === hoy ? 'Hoy' : corto(x.d)} <b>${x.n}</b></button>`).join('')}</div>
    ${enlace ? `<a class="b b-p agd-ruta" href="${esc(enlace)}" target="_blank" rel="noopener"><i class="ic ic-map-pin"></i> ${ruta.length > 1 ? 'Abrir la ruta en Google Maps' : 'Cómo llegar'}</a>${ruta.length > 10 ? '<p class="cft-nota">Google Maps acepta 10 paradas: el enlace lleva las primeras 10.</p>' : ''}` : ''}
    ${nVisitar ? `<button type="button" class="vis-enlace" onclick="switchTab('visitas')">Para visitar: ${nVisitar === 1 ? '1 caso' : `${nVisitar} casos`} con la inspección pendiente</button>` : ''}
    <div class="agd-cols">${ruta.length ? `<section class="eqf-caja agd">${ruta.map((t, i) => fila(t, `<span class="agd-n">${i + 1}</span>`, i ? km1(tramo(i)) : '')).join('')}</section>` : !lista.length ? `<div class="empty"><i class="empty-icon ic ic-ruta"></i><div class="empty-text">Nada en campo ${dia === hoy ? 'para hoy' : 'ese día'}.</div></div>` : ''}
    ${sin.length ? caja('Sin ubicación', sin.length, sin.map(t => fila(t, '<span class="agd-n q">?</span>')).join('') + '<p class="cft-nota">Con sus coordenadas entran en la ruta.</p>') : ''}
    ${cys.length ? caja('Campos y Servicios', cys.length, cys.map(t => fila(t, '<span class="agd-n q"><i class="ic ic-usuarios"></i></span>')).join('')) : ''}</div></div>`;
}
