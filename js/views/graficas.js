// Gráficas de voltaje y corriente de un caso de campaña (a partir del TXT analizado), con la misma gráfica de tiempo del
// análisis: días para acercar, cortes, horas en que falla, día típico y lista de cortes y huecos.
import { completar, fasesActivas, resumenFase } from '../domain/series.js';
import { extremosTension, LIMITE_INVALIDO } from '../domain/reclamo.js';
import { pistasMedicion } from '../domain/pistas.js';
import { state } from '../state.js';
import { htmlPistas } from './componentes.js';
import { fmt, graficaTiempo } from './grafica-tiempo.js';
import { barrasExtremos, chipsDias, COLOR_FASE, corrienteSeparable, interruptorCorriente, interruptorSeparar, separarCorriente, separarPanel, interruptorCortes, lecturaTiempo, tarjetaHoras, tarjetaTipico, tramoVisto, vistaCortes } from './medicion-bloques.js';
import { escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');

// Normaliza lo que viene de la base (arreglos sin null), una vez por caso
const listos = new WeakMap();
function preparar(d) {
  if (listos.has(d)) return listos.get(d);
  const n = d.t?.length || 0; const t = completar(d.t, n);
  const grupo = g => Object.fromEntries(Object.entries(g || {}).map(([p, s]) => [p, { v: completar(s.v, n), min: s.min ? completar(s.min, n) : undefined, max: s.max ? completar(s.max, n) : undefined }]));
  const x = { ...d, n, t, U: grupo(d.U), I: grupo(d.I) }; listos.set(d, x); return x;
}

export function renderGraficasModal() {
  const g = state.graficas;
  const caso = state.campanas?.[g.clave]?.casos?.[g.id] || {}; const r = caso.resultado || {};
  const estado = r.tolerancia === 'fuera' ? '<span class="pil roj">Fuera de tolerancia</span>' : r.tolerancia === 'dentro' ? '<span class="pil dis">Dentro de tolerancia</span>' : '';
  let html = '<div class="modal-overlay" onclick="if (event.target === this) cerrarGraficas()"><div class="modal hoja modal-ancha graf-modal an-camp">';
  html += `<div class="modal-head"><div><div class="modal-titulo">${esc(caso.nombre || caso.codigo || caso.codigoEnte)}</div><div class="page-sub"><b>${esc(caso.codigo || caso.codigoEnte)}</b>${r.febNoPer !== undefined && r.febNoPer !== '' ? `, FebNoPer ${esc(r.febNoPer)} %` : ''} ${estado}</div></div><button class="modal-cerrar" onclick="cerrarGraficas()" title="Cerrar" aria-label="Cerrar"><i class="ic ic-x"></i></button></div>`;
  if (g.cargando) return html + '<div class="graf-vacio">Cargando las gráficas…</div></div></div>';
  if (g.error) return html + `<div class="cft-av amarillo"><i class="ic ic-alerta"></i><span>No se pudieron cargar: ${esc(g.error)}</span></div></div></div>`;
  if (!g.datos) return html + '<div class="graf-vacio">Este caso no tiene gráficas guardadas. Sube su TXT en Archivos de la campaña ("TXT de las mediciones") y guarda los resultados.</div></div></div>';
  const d = preparar(g.datos); const nominal = d.nominal || 0; const tol = d.tolerancia || 0; const dec = nominal >= 1000 ? 0 : 1;
  const banda = nominal ? { nominal, tol, sup: nominal * (1 + tol), inf: nominal * (1 - tol) } : null;
  const fU = fasesActivas(d.U); const fI = fasesActivas(d.I);
  if (!fU.length) return html + '<div class="graf-vacio">La medición no trae tensión en ninguna fase.</div></div></div>';
  const lec = lecturaTiempo(d, { fases: fU, nominal, tol }); const zoom = g.zoom || null; const conCortes = !g.sinCortes;
  html += `<p class="graf-periodo">${esc(String(d.inicio).slice(0, 16))} al ${esc(String(d.fin).slice(0, 16))}, ${fmt(d.n)} registros${banda ? `. Nominal ${fmt(nominal)} V` : '. Sin nivel de tensión del caso: no se dibuja la banda'}</p>`;
  html += '<div class="graf-resumen">' + fU.map(p => {
    const x = resumenFase({ v: d.U[p].v.map((v, i) => (lec.estados[i] === 'x' ? null : v)), min: (d.U[p].min || d.U[p].v).map((v, i) => (lec.estados[i] === 'x' ? null : v)), max: (d.U[p].max || d.U[p].v) }, banda);
    return `<div class="graf-dato"><span class="graf-fase"><i style="background:${COLOR_FASE[p]}"></i>V${p}</span><b>${fmt(x.prom, dec)} V</b><small>de ${fmt(x.min, dec)} a ${fmt(x.max, dec)}${banda ? `, <span class="${x.fueraPct > 0.05 ? 'txt-rojo' : ''}">${fmt(x.fueraPct * 100, 1)} % fuera</span>` : ''}</small></div>`;
  }).join('') + '</div>';
  // Sin máximos ni mínimos en el TXT, la columna repite el promedio
  const ex = extremosTension(d.U, fU, nominal, tol); const barras = barrasExtremos(ex, nominal); if (barras) html += `<section class="an-ver md-solo">${barras}</section>`;
  const base = d.U[fU[0]].v;
  const serie = (gr, p) => ({ nombre: `V${p}`, leyenda: `Fase ${p}`, fila: p, filaNombre: `fase ${p}`, color: COLOR_FASE[p], ...gr[p] });
  html += `<section class="eqf-caja md-grafica"><div class="md-barra">${lec.eventos.some(e => e.tipo !== 'registro') ? interruptorCortes(g.sinCortes) : ''}</div>${chipsDias(zoom, lec.dias)}${ex?.max || ex?.min ? interruptorSeparar(g.separada) : ''}${corrienteSeparable(d.I, fI) ? interruptorCorriente(g.corrienteAparte) : ''}${tramoVisto(zoom, lec.dias, d.inicio)}${graficaTiempo({ id: 'camp', t: d.t, inicio: d.inicio, ventana: zoom, eventos: lec.eventos, acercar: true, navegador: base.map((v, i) => Math.min(...fU.map(p => d.U[p].v[i] ?? Infinity))), paneles: [
    ...(p => (g.separada && (ex?.max || ex?.min) ? separarPanel(p, ex) : [p]))({ id: 'u', titulo: 'Tensión', unidad: 'V', series: fU.map(p => serie(d.U, p)), banda, piso: banda ? nominal * LIMITE_INVALIDO : null, conCortes, nombraCortes: conCortes, marcaFuera: lec.estados, minimo: banda ? { lejos: v => Math.abs(v / nominal - 1) } : null, alto: 1.35, divisiones: 7, decValor: dec }),
    ...(p => (p && g.corrienteAparte && corrienteSeparable(d.I, fI) ? separarCorriente(p) : [p]))(fI.length ? { id: 'i', titulo: 'Corriente', unidad: 'A', series: fI.map(p => ({ ...serie(d.I, p), min: d.I[p].max ? d.I[p].v : undefined })), desdeCero: true, alto: 0.7, divisiones: 3, decValor: 1 } : null)] })}
    ${fI.length ? '' : `<div class="cft-av amarillo"><i class="ic ic-alerta"></i><span>El TXT no trae columnas de corriente con el nombre esperado (I1 [A], I2 [A], I3 [A])${d.sinCorriente?.length ? `; se encontraron: ${esc(d.sinCorriente.join(', '))}` : ''}.</span></div>`}</section>`;
  if (banda) html += `<div class="an-par">${tarjetaHoras(lec)}${tarjetaTipico(d, { fases: fU, nominal, banda, estados: lec.estados })}</div>${vistaCortes(d, { fases: fU, nominal, lectura: lec, elegido: g.evento ?? null, vista: g })}${htmlPistas(pistasMedicion(d, { fases: fU, nominal, tol, rol: 'usuario' }))}`;
  html += `<button class="inst-prim sec" onclick="exportarSeries(${jsArg(g.clave)}, ${jsArg(g.id)})">Descargar datos en Excel</button>`;
  return html + '</div></div>';
}
