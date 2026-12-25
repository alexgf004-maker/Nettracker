// Previsto contra medido: "La regla" en el cierre del estudio y "El marcador" en Control de casos (propuestas A y C)
import { casosPrevisto, guardarPrevisto, previstoEstudio } from '../actions/previsto.js';
import { HECHO, textos } from '../domain/historial-red.js';
import { LIMITE_FEB, marcadorTap } from '../domain/previsto.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`; const pct = v => `${Number(v).toFixed(1)} %`; const V = v => v.toFixed(1);
const signo = v => { const t = Math.abs(v).toFixed(1); return `${t === '0.0' ? '' : v < 0 ? '−' : '+'}${t} V`; }; const unir = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
const trabajos = claves => unir(textos(claves, HECHO).map(t => (t === 'Otro' ? 'otro trabajo' : t.toLowerCase())));
const aviso = (clase, icono, t) => `<div class="cft-av ${clase}">${ic(icono)}<span>${t}</span></div>`; const pasos = x => { const n = Math.abs(x.a - x.de); return `de TAP ${x.de} a TAP ${x.a}${n > 1 ? ` (${n} pasos)` : ''}`; };

// El límite va siempre en el mismo lugar; a cada lado, su propia escala, con los números puestos
function regla(x) {
  const tope = Math.min(100, Math.max(10, Math.ceil(Math.max(x.antes, x.previsto, x.medido) / 10) * 10)); const M = 42; const lugar = v => (v <= LIMITE_FEB ? (v / LIMITE_FEB) * M : M + ((v - LIMITE_FEB) / (tope - LIMITE_FEB)) * (100 - M)).toFixed(1);
  const datos = [['antes', 'Antes', x.antes], ['previsto', 'Previsto', x.previsto], ['medido', 'Medido', x.medido]];
  return `<div class="prv"><div class="prv-regla" role="img" aria-label="FebNoPer: ${datos.map(([, t, v]) => `${t.toLowerCase()} ${pct(v)}`).join(', ')}. Límite ${LIMITE_FEB} %"><i class="den" style="width:${M}%"></i><i class="fue" style="left:${M}%"></i><i class="lim" style="left:${M}%"></i>${datos.map(([k, , v]) => `<i class="p ${k}" style="left:${lugar(v)}%"></i>`).join('')}</div>
    <div class="prv-n"><span>0 %</span><span style="left:${M}%">límite ${LIMITE_FEB} %</span><span>${tope} %</span></div>
    <div class="prv-l">${datos.map(([k, t, v]) => `<div><span><i class="p ${k}"></i>${t}</span><b class="${v > LIMITE_FEB ? 'mal' : ''}">${pct(v)}</b></div>`).join('')}</div></div>`;
}

export function cajaPrevisto(e) {
  const r = previstoEstudio(e); if (!r || e.cargando) return '';
  if (state.estudio === e) queueMicrotask(() => { if (state.estudio === e) guardarPrevisto(e, r.x); });
  const x = r.x; const T = '<div class="eqf-t"><span>Previsto contra medido</span><button type="button" class="eqf-link" onclick="verMarcadorTap()">Ver todos los casos</button></div>'; if (!x) return '';
  const [inf, sup] = x.banda; const celda = v => `<td class="${v < inf || v > sup ? 'mal' : ''}">${V(v)}</td>`;
  return `<section class="eqf-caja est-previsto">${T}${x.acerto ? aviso('verde', 'check', `<b>La simulación acertó.</b> Con el cambio ${pasos(x)} se esperaba ${x.esperaba} de tolerancia y salió ${x.salio}.`) : aviso('amarillo', 'alerta', `<b>La simulación no acertó.</b> Con el cambio ${pasos(x)} se esperaba ${x.esperaba} de tolerancia y salió ${x.salio}.`)}
    <h3>FebNoPer del usuario</h3>${regla(x)}<h3>Voltaje mínimo (V)</h3><div class="est-ancha"><table class="est-val"><thead><tr><th>Fase</th><th>Antes</th><th>Previsto</th><th>Medido</th><th>Diferencia</th></tr></thead><tbody>${x.fases.map(f => `<tr><td>${f.f}</td>${celda(f.antes)}${celda(f.previsto)}${celda(f.medido)}<td>${signo(f.medido - f.previsto)}</td></tr>`).join('')}</tbody></table></div>
    ${r.otros.length ? aviso('amarillo', 'info', `También se hizo: ${esc(trabajos(r.otros))}. La diferencia no es solo por el TAP y este caso no cuenta en el marcador.`) : ''}${x.propuesta ? `<p class="cft-nota">Se compara con el TAP propuesto (${esc(x.a)}). Si quedó en otra posición, escríbela arriba en "Posición final del TAP".</p>` : ''}<p class="cft-nota">Es un dato interno: no va en el memo.</p></section>`;
}

export function renderMarcador() {
  const area = areaVista(); const { hechos, listos } = casosPrevisto(area); const m = marcadorTap(hechos); const n = m.solo.length;
  const falta = listos.length ? `<div class="eqf-caja prv-falta"><p>${listos.length === 1 ? 'Hay 1 caso más que ya se remidió y se puede comparar.' : `Hay ${listos.length} casos más que ya se remidieron y se pueden comparar.`}</p><button type="button" class="inst-prim ${n ? 'sec' : ''}" ${state.comparando ? 'disabled' : ''} onclick="compararPrevistos(${jsArg(area || '')})">${state.comparando ? `Comparando ${state.comparando}` : listos.length === 1 ? 'Comparar ese caso' : 'Comparar esos casos'}</button></div>` : '';
  if (!hechos.length) return `<div class="cft prv-m">${falta || `<div class="empty"><i class="empty-icon ic ic-medidor"></i><div class="empty-text">${area === 'CPT MT' ? 'La simulación de TAP es de los estudios de BT.' : 'Todavía no hay casos para comparar. Hace falta el estudio de BT con el TAP que tenía el transformador, el TXT del usuario y el de la remedición.'}</div></div>`}</div>`;
  const fila = x => `<button type="button" class="eqf-caja prv-f" onclick="abrirPrevisto(${jsArg(x.clave)}, ${jsArg(x.id)})"><span><b>${esc(x.ds || x.nombre || x.caso)}</b><small>${esc(x.caso)}, TAP ${x.de} a ${x.a}</small>${x.otros.length ? `<small>También: ${esc(trabajos(x.otros))}</small>` : ''}</span><span class="prv-r"><span>${pct(x.previsto)} ${ic('chevron-right')} <b>${pct(x.medido)}</b></span>${x.otros.length ? '' : `<em class="${x.acerto ? 'bien' : 'mal'}">${x.acerto ? 'Acertó' : x.salio === 'fuera' ? 'No alcanzó' : 'Salió mejor'}</em>`}</span></button>`;
  const nota = n >= 2 && m.ladoFallas && m.fallas ? `${m.fallas === 1 ? 'En el que falló' : `En los ${m.fallas} que fallaron`}, el voltaje medido salió más ${m.ladoFallas} que el previsto. ` : ''; const media = n >= 3 && Math.abs(m.dif) >= 0.1 ? `En promedio, el voltaje medido queda ${Math.abs(m.dif).toFixed(1)} V por ${m.dif < 0 ? 'debajo' : 'encima'} de lo previsto.` : '';
  return `<div class="cft prv-m">${n ? `<div class="prv-cab"><b>${m.aciertos} de ${n}</b><span>${n === 1 ? 'vez' : 'veces'} la simulación de TAP dijo bien si el usuario saldría dentro o fuera de tolerancia</span></div>` : ''}${nota || media ? aviso('amarillo', 'info', nota + media) : ''}${falta}
    ${n ? `<p class="cft-nota">FebNoPer previsto y medido</p><div class="prv-lista">${m.solo.map(fila).join('')}</div>` : ''}${m.conOtros.length ? `<h3>Con otros trabajos además del TAP</h3><p class="cft-nota">No cuentan arriba: la diferencia no es solo de la simulación.</p><div class="prv-lista">${m.conOtros.map(fila).join('')}</div>` : ''}</div>`;
}
