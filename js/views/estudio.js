// Pantalla del estudio de BT por pasos (diseño elegido por el equipo, propuesta 1): Puntos (qué se midió), Comparar (dónde
// está el problema), Solución (TAP, carga y qué se propone), Fotos y Memo (memo CPT I, informe no procedente y memo de
// cierre). En la compu los pasos van a la izquierda y, con espacio, el resumen a la derecha. Todo editable.
import { contextoMemo, diagnosticoDeEntrada } from '../actions/estudio.js';
import { puede } from '../actions/practica.js';
import { NOTIFICAR, recomendacionesMemo, recomendacionesSugeridas, recomendacionMarcada } from '../domain/memo-bt.js';
import { avisosEstudio, baseDesbalance, desbalance, DIAGNOSTICOS, diagnosticoEstudio, NOMINAL_BT, PARAMETROS_ESTUDIO, perfilesJuntos, repotenciacion, repotenciarPropuesto, ROLES_PUNTO, tamanosEstudio, trasladoCarga } from '../domain/estudio-bt.js';
import { medicionesExpediente } from '../domain/expedientes.js';
import { pistasEstudio, pistasMedicion } from '../domain/pistas.js';
import { PLACAS_TAP, POSICIONES, placaDe, tapPorVecino } from '../domain/tap.js';
import { hoyLocal } from '../domain/trabajo.js';
import { ladoALado } from '../handlers/ficha-lado.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { casoAncho } from './caso-ft.js';
import { htmlPistas } from './componentes.js';
import { bloqueCierre, bloqueFotosMemo, bloqueInformeNP, bloqueMemo } from './estudio-memo.js';
import { redDelEstudio } from './estudio-red.js';
import { avisoRed } from './historial-red.js';
import { COLOR_FASE } from './medicion-bloques.js';
import { fmt, graficaLinea } from './grafica-tiempo.js';

const esc = s => escapeHtml(s ?? '');
const pct = (v, dec = 2) => (v === null || v === undefined ? 'Sin dato' : `${fmt(v * 100, dec)} %`);
const volt = v => (v === null || v === undefined ? 'Sin dato' : `${fmt(v, 1)} V`);
const signo = (x, dec = 2) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), dec)} %`;
const numero = x => { const n = Number(String(x ?? '').replace(',', '.')); return String(x ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
const ic = i => `<i class="ic ic-${i}"></i>`;
const opcion = (v, label, sel) => `<option value="${esc(v)}" ${String(sel ?? '') === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
const pil = (c, t) => `<span class="pil ${c}">${t}</span>`;
const link = (texto, onclick, nombre = '') => `<button type="button" class="eqf-link" ${nombre ? `aria-label="${esc(nombre)}"` : ''} onclick="${onclick}">${texto}</button>`;
const boton = (texto, onclick, sec = false) => `<button type="button" class="inst-prim ${sec ? 'sec' : ''}" onclick="${onclick}">${texto}</button>`;
const caja = (titulo, lado, cuerpo, clase = '') => `<section class="eqf-caja ${clase}"><div class="eqf-t"><span>${titulo}</span>${lado}</div>${cuerpo}</section>`;
const aviso = (texto, color = 'amarillo') => `<div class="cft-av ${color}">${ic(color === 'verde' ? 'check' : 'alerta')}<span>${texto}</span></div>`;
const campo = (label, control, clase = '') => `<label class="cft-campo ${clase}"><span>${label}</span>${control}</label>`;
const nombreDe = p => p.nombre || ROLES_PUNTO[p.rol];
const dtft = a => (a?.dtft ? pil(a.dtft === 'DT' ? 'dis' : 'roj', a.dtft) : '');
// Usuario, transformador y luego las muestras
const ORDEN = { usuario: 0, transformador: 1, muestra: 2 };
const enOrden = puntos => [...puntos].sort((a, b) => (ORDEN[a.rol] ?? 3) - (ORDEN[b.rol] ?? 3));
const COLOR_MUESTRA = ['#7c3aed', '#a16207', '#be185d', '#15803d'];
const colorPunto = (p, lista) => ({ usuario: '#c2410c', transformador: lista.filter(x => x.rol === 'transformador').indexOf(p) > 0 ? '#1e40af' : '#0e7490' }[p.rol] || COLOR_MUESTRA[lista.filter(x => x.rol === 'muestra').indexOf(p) % COLOR_MUESTRA.length]);
// Lo que se abre y se cierra dentro de un paso
const abierto = (k, porDefecto = false) => state.estudio.ver?.[k] ?? porDefecto;
const alternar = (k, on) => `verEstudio(${jsArg(k)}, ${!on})`;
const desplegable = (k, titulo, detalle, cuerpo, { lado = '', on = abierto(k) } = {}) => `<div class="exp-punto est-des ${on ? 'on' : ''}"><button type="button" class="exp-punto-main" aria-expanded="${on}" onclick="${alternar(k, on)}"><span><b>${titulo}</b>${detalle ? `<small>${detalle}</small>` : ''}</span>${lado}${ic(on ? 'chevron-down' : 'chevron-right')}</button>${on ? `<div class="est-des-c">${cuerpo()}</div>` : ''}</div>`;

// ── Los pasos ── ok: ya tiene lo suyo; detalle: en qué va
const CORTO_DIAG = { distribucion: 'Distribución de la carga', tap: 'Se corrige con el TAP', red_bt: 'Caída en la red de baja' };
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export function pasosEstudio(ctx) {
  const { est, puntos } = ctx; const sin = puntos.filter(p => !p.analisis).length;
  const recs = recomendacionesMemo(ctx).length - 1; const fotos = Object.keys(est.fotos?.items || {}).length; const diag = String(est.diagnostico || '').trim();
  const clave = Object.keys(DIAGNOSTICOS).find(k => DIAGNOSTICOS[k] === diag);
  return [
    { k: 'puntos', titulo: 'Puntos', ok: puntos.length > 0 && !sin, detalle: !puntos.length ? 'Sin puntos' : sin ? `${sin} sin TXT` : cuantos(puntos.length, 'punto', 'puntos') },
    { k: 'comparar', titulo: 'Comparar', ok: !!diag, detalle: diag ? CORTO_DIAG[clave] || 'Diagnóstico escrito' : 'Falta el diagnóstico' },
    { k: 'solucion', titulo: 'Solución', ok: puntos.length > sin && recs > 0, detalle: recs ? cuantos(recs, 'recomendación', 'recomendaciones') : 'Sin recomendaciones' },
    { k: 'fotos', titulo: 'Fotos', ok: fotos > 0, detalle: fotos ? cuantos(fotos, 'foto', 'fotos') : 'Sin fotos' },
    { k: 'memo', titulo: 'Memo', ok: !!est.memo?.codigo, detalle: est.memo?.codigo ? esc(est.memo.codigo) : 'Sin código' },
  ];
}
const SEGUIR = { comparar: 'Comparar los puntos', solucion: 'Seguir con la solución', fotos: 'Seguir con las fotos', memo: 'Seguir con el memo' };

export function renderEstudio() {
  const e = state.estudio;
  const cab = `<div class="cft-tit"><h1>Estudio</h1><p><b>${esc(e.codigo)}</b>${e.nombre ? `, ${esc(e.nombre)}` : ''}</p></div>`;
  if (e.cargando) return `<div class="content cft exped est">${cab}<div class="eqf-caja"><p class="cft-nota">Cargando los TXT del estudio…</p></div></div>`;
  const ctx = contextoMemo(e); const { est, puntos } = ctx; const analizados = puntos.filter(p => p.analisis);
  const c = { e, ctx, est, puntos, analizados, orden: enOrden(analizados), trafos: analizados.filter(p => p.rol === 'transformador'), usuario: analizados.find(p => p.rol === 'usuario') };
  c.sug = diagnosticoEstudio(c.trafos[0]?.analisis, c.usuario?.analisis);
  if (c.sug && !est.diagnostico) queueMicrotask(() => diagnosticoDeEntrada(e)); // se guarda el sugerido de entrada
  if (e.paso === 'memo' && !puede('memos')) e.paso = 'comparar';
  const pasos = pasosEstudio(ctx); const i = Math.max(0, pasos.findIndex(p => p.k === e.paso)); const paso = pasos[i];
  const lista = `<nav class="est-pasos" aria-label="Pasos del estudio">${pasos.map((p, n) => `<button type="button" class="${n === i ? 'on' : p.ok ? 'ok' : ''}" ${n === i ? 'aria-current="step"' : ''} onclick="irPasoEstudio(${jsArg(p.k)})"><span>${p.ok && n !== i ? ic('check') : n + 1}</span><b>${p.titulo}<small>${p.detalle}</small></b></button>`).join('')}</nav>`;
  const av = avisosEstudio(est, puntos);
  const avisos = av.length ? `<div class="cft-av rojo avisos-lista">${ic('alerta')}<span>${av.map(esc).join('<br>')}</span></div>` : '';
  const antes = pasos[i - 1]; const luego = pasos[i + 1];
  const pie = `<div class="est-pie">${antes ? boton(antes.titulo, `irPasoEstudio(${jsArg(antes.k)})`, true) : ''}${luego ? boton(SEGUIR[luego.k], `irPasoEstudio(${jsArg(luego.k)})`) : ''}</div>`;
  const cuerpo = `<div class="est-cuerpo" data-paso-est="${paso.k}">${avisos}${{ puntos: pasoPuntos, comparar: pasoComparar, solucion: pasoSolucion, fotos: pasoFotos, memo: pasoMemo }[paso.k](c)}${pie}</div>`;
  const lado = ladoALado() && casoAncho() ? resumen(c, paso.k) : '';
  return `<div class="content cft exped est ${lado ? 'con-lado' : ''}">${cab}${lista}${cuerpo}${lado}</div>`;
}

// A la derecha, en la compu: lo que ya se sabe, sin volver a los otros pasos
function resumen(c, paso) {
  const recs = recomendacionesMemo(c.ctx);
  const html = (paso === 'comparar' ? '' : fichas(c)) + (paso === 'comparar' ? '' : caja('Dónde está el problema', link('Editar', "irPasoEstudio('comparar')", 'Editar el diagnóstico'), `<p class="est-texto">${esc(c.est.diagnostico) || 'Falta medir al usuario y al transformador.'}</p>`))
    + (paso === 'solucion' ? '' : caja('Qué se propone', link('Editar', "irPasoEstudio('solucion')", 'Editar las recomendaciones'), `<ol class="est-texto">${recs.map(r => `<li>${esc(r)}</li>`).join('')}</ol>`));
  return `<aside class="est-lado">${html}</aside>`;
}

// ── 1. Puntos ──
// Mediciones del reclamo con su TXT guardado (para usarlas como punto)
function medicionesDelReclamo(id) {
  const exp = state.reclamos?.[id]; if (!exp) return [];
  const out = [];
  medicionesExpediente({ ...exp, id }, state.records, hoyLocal()).forEach(m => {
    [m.inst, ...m.puntos.map(x => x.inst)].filter(Boolean).forEach(i => {
      if (i.analisisReclamo?.archivos?.tension) out.push({ id: i.id, nombre: `${i.reclamo?.punto ? i.reclamo.punto + ', ' : ''}${i.caso}, ${i.serie || ''}` });
    });
  });
  return out;
}

function pasoPuntos(c) {
  const { est, puntos } = c;
  return `${puntos.map(p => tarjetaPunto(p, c)).join('') || '<section class="eqf-caja"><p class="cft-nota">Agrega lo que se midió: el usuario, el transformador y los puntos de muestra.</p></section>'}
    <div class="est-agregar"><small>Agregar</small>${Object.entries(ROLES_PUNTO).map(([k, l]) => boton(l, `agregarPuntoEstudio(${jsArg(k)})`, true)).join('')}</div>
    ${caja('Transformador', '', `<div class="cft-par">${campo('Del caso', `<input id="est-trafo-caso" value="${esc(est.trafoCaso)}" onchange="setEstudio('trafoCaso', this.value)">`)}${campo('Verificado en campo', `<input id="est-trafo-verificado" value="${esc(est.trafoVerificado)}" onchange="setEstudio('trafoVerificado', this.value)">`)}</div>`)}`;
}

function tarjetaPunto(p, { e, est }) {
  const a = p.analisis; const pid = jsArg(p.pid);
  const poner = k => `onchange="setPuntoEstudio(${pid}, ${jsArg(k)}, this.value)"`;
  const texto = (k, label, extra = '') => campo(label, `<input id="est-${p.pid}-${k}" value="${esc(p[k])}" ${extra} ${poner(k)}>`);
  const k = `p:${p.pid}`; const on = abierto(k, !a);
  const detalle = `${ROLES_PUNTO[p.rol] || ''}, ${a ? `${fmt(a.lectura.n)} registros` : 'sin TXT'}${a?.cargabilidad != null ? `, carga ${pct(a.cargabilidad)}` : ''}`;
  const formulario = () => {
    const meds = e.tipo === 'reclamo' ? medicionesDelReclamo(e.id) : [];
    return `<div class="cft-form"><div class="cft-par">${campo('Tipo de punto', `<select ${poner('rol')}>${Object.entries(ROLES_PUNTO).map(([r, l]) => opcion(r, l, p.rol)).join('')}</select>`)}
      ${campo('Nombre', `<input id="est-${p.pid}-nombre" class="est-nombre" value="${esc(p.nombre)}" placeholder="DS115966, P9…" ${poner('nombre')}>`)}</div>
      <div class="est-fuente"><label class="inst-prim sec">${ic('subir')} ${p.archivo ? 'Cambiar TXT' : 'Subir TXT de tensión'}<input type="file" accept=".txt,text/plain" hidden onchange="subirTXTPunto(${pid}, this.files); this.value=''"></label>
        ${meds.length ? `<select aria-label="Usar una medición del reclamo" onchange="usarMedicionPunto(${pid}, this.value)"><option value="">O una medición del reclamo</option>${meds.map(m => opcion(m.id, m.nombre, p.instId)).join('')}</select>` : ''}
        <small>${p.archivo ? esc(p.archivo) : p.instId ? 'Medición del reclamo' : 'Sin TXT'}</small></div>
      <div class="cft-par est-tres">${campo('Tipo de instalación', `<select ${poner('fases')}>${opcion(1, 'Monofásico', p.fases)}${opcion(2, 'Bifásico', p.fases)}${opcion(3, 'Trifásico', p.fases)}</select>`)}
        ${campo('Urbanidad', `<select ${poner('urbanidad')}>${opcion('U', 'Urbano (±7 %)', p.urbanidad)}${opcion('R', 'Rural (±8 %)', p.urbanidad)}</select>`)}
        ${texto('kva', 'kVA de placa', 'inputmode="decimal"')}${texto('kvaSistema', 'kVA en el sistema', 'inputmode="decimal"')}${texto('vll', 'Voltaje L-L (V)', 'inputmode="decimal"')}
        ${texto('distancia', 'Distancia a la fuente (m)', 'inputmode="decimal"')}${p.rol === 'usuario' ? texto('faseConexion', 'Fase de conexión') : ''}</div>
      ${p.rol === 'transformador' ? `<label class="est-marca"><input type="checkbox" ${p.tapon ? 'checked' : ''} onchange="setPuntoEstudio(${pid}, 'tapon', this.checked)"><span>TAP con tapón o no visible</span></label>
        <div class="cft-par">${p.tapon ? texto('tapDeducido', 'Posición deducida') + texto('tapReferencia', 'Tomada del trafo vecino') : texto('tapActual', 'Posición de TAP actual')}</div>${p.tapon ? calculoTapon(p, a, est) : ''}` : ''}
      ${campo('Notas de inspección', `<input value="${esc(p.notas)}" ${poner('notas')}>`)}
      <button type="button" class="eqf-link est-quitar" onclick="quitarPuntoEstudio(${pid})">Quitar punto</button></div>`;
  };
  return `<section class="eqf-caja est-punto" data-rol="${esc(p.rol)}">${desplegable(k, esc(nombreDe(p)), detalle, formulario, { on, lado: a?.dtft ? pil(a.dtft === 'DT' ? 'dis' : 'roj', `${a.dtft} ${pct(a.resumen.febNoPer)}`) : pil('man', 'Falta el TXT') })}</section>`;
}

// TAP con tapón: la posición sale del trafo vecino de la misma fase de MT (pedido del equipo, como en MT)
function calculoTapon(p, a, est) {
  const proy = est.tap || {}; const pid = jsArg(p.pid);
  const fases = a?.fases?.filter(f => a.U[f]?.prom != null) || [];
  const promDS = fases.length ? fases.reduce((s, f) => s + a.U[f].prom, 0) / fases.length : null;
  const texto = (k, label, extra = '') => campo(label, `<input id="est-${p.pid}-${k}" value="${esc(p[k])}" ${extra} onchange="setPuntoEstudio(${pid}, ${jsArg(k)}, this.value)">`);
  let html = `<div class="est-tapon"><b>Cálculo con el trafo vecino</b><div class="cft-par est-tres">
    ${campo('TAP del vecino', `<select onchange="setPuntoEstudio(${pid}, 'tapVecinoPos', this.value)"><option value="">Elige</option>${POSICIONES.map(x => opcion(x, `TAP ${x}${placaDe(proy, x) ? ` (${placaDe(proy, x)} V)` : ''}`, p.tapVecinoPos)).join('')}</select>`)}
    ${texto('tapVecinoV', 'Tensión del vecino (V)', 'inputmode="decimal"')}
    ${texto('tapDSV', 'Tensión de este trafo (V)', `inputmode="decimal" placeholder="${promDS ? `promedio medido ${fmt(promDS, 1)}` : ''}"`)}</div>`;
  if (!POSICIONES.some(x => placaDe(proy, x))) return html + '<p class="cft-nota">Llena la red y las placas del TAP (paso Solución) para calcular la posición.</p></div>';
  const v = tapPorVecino(proy, { posVecino: p.tapVecinoPos, vVecino: numero(p.tapVecinoV), vDS: numero(p.tapDSV) ?? promDS });
  if (!v) return html + '<p class="cft-nota">Pon el TAP y la tensión del vecino medidos en el mismo momento que este trafo.</p></div>';
  html += `<p class="cft-nota">Primario = ${fmt(numero(p.tapVecinoV), 1)} × ${v.placaVecino} / ${v.secundario} = <b>${Math.round(v.primario)} V</b>. Placa de este trafo = ${Math.round(v.primario)} × ${v.secundario} / ${fmt(numero(p.tapDSV) ?? promDS, 1)} = <b>${Math.round(v.placa)} V</b>. La más cercana es <b>TAP ${v.pos}</b> (${v.placaPos} V)${v.otra ? `; luego TAP ${v.otra.pos} (${v.otra.placa} V)` : ''}.</p>
    ${String(p.tapDeducido || '').trim() === v.pos ? pil('dis', 'En uso') : boton(`Usar TAP ${v.pos}`, `usarTapVecino(${pid}, ${jsArg(v.pos)})`, true)}`;
  return html + '</div>';
}

// ── 2. Comparar ──
const minimaDe = a => { const m = a.fases.map(f => a.U[f]?.min).filter(x => x !== null && x !== undefined); return m.length ? Math.min(...m) : null; };
const extremo = (a, q, k, f) => { const m = a.fases.map(x => a[q][x]?.[k]).filter(x => x !== null && x !== undefined); return m.length ? f(m) : null; };
const media = m => m.reduce((s, x) => s + x, 0) / m.length;
function fichas({ orden }) {
  return orden.length ? `<div class="est-fichas">${orden.map(p => { const a = p.analisis; return `<div class="eqf-caja"><div><b>${esc(nombreDe(p))}</b>${dtft(a)}</div><em>${pct(a.resumen.febNoPer)}</em><small>${a.cargabilidad !== null ? `Carga ${pct(a.cargabilidad, 0)}` : `Mínima ${volt(minimaDe(a))}`}</small></div>`; }).join('')}</div>` : '';
}
const sinPuntos = '<section class="eqf-caja"><p class="cft-nota">Primero sube el TXT de los puntos medidos.</p></section>';

// Todos los puntos en el mismo tiempo, cada uno con el promedio de sus fases. sim: con otro TAP (la de hoy, en gris)
function juntos({ orden }, id, sim = null) {
  const j = perfilesJuntos(orden); if (!j) return '';
  const tol = Math.min(...orden.map(p => p.analisis.tol));
  const linea = (s, f = 1) => (f === 1 ? s.v : s.v.map(x => (x === null ? x : x * f)));
  const series = [...(sim ? j.series.map(s => ({ nombre: 'Hoy', color: '#b6c0cd', v: s.v, fondo: true })) : []), ...j.series.map((s, i) => ({ nombre: esc(nombreDe(orden[i])), color: colorPunto(orden[i], orden), v: linea(s, sim?.factor) }))];
  return `<div class="est-juntos">${graficaLinea({ id, titulo: sim ? `Tensión con TAP ${sim.pos}` : 'Tensión promedio', unidad: 'V', t: j.t, fechas: [j.inicio], series, banda: { nominal: NOMINAL_BT, tol, sup: NOMINAL_BT * (1 + tol), inf: NOMINAL_BT * (1 - tol) }, piso: NOMINAL_BT * 0.7 })}</div>${orden.length > 1 && !j.mismoTiempo ? '<p class="cft-nota">No se midieron al mismo tiempo.</p>' : ''}`;
}

function pasoComparar(c) {
  const { orden, est, sug } = c;
  const conDist = c.analizados.map(p => (p === c.usuario && !String(p.distancia || '').trim() && c.ctx.red?.distancia ? { ...p, distancia: c.ctx.red.distancia } : p));
  const pista = orden.length ? htmlPistas(pistasEstudio(conDist, { nominal: NOMINAL_BT }), 'Pistas comparando los puntos') : '';
  const diag = caja('Dónde está el problema', sug && est.diagnostico !== sug.texto ? link('Usar el sugerido', `setEstudio('diagnostico', ${esc(JSON.stringify(sug.texto))})`) : '', `${!sug ? '<p class="cft-nota">Con el transformador y el usuario medidos se sugiere dónde está la caída.</p>' : est.diagnostico && est.diagnostico !== sug.texto ? `<p class="cft-nota">Sugerido: ${esc(sug.texto)}</p>` : ''}
    <textarea id="est-diagnostico" rows="4" aria-label="Diagnóstico" onchange="setEstudio('diagnostico', this.value)" placeholder="Dónde está la caída y qué se recomienda">${esc(est.diagnostico || '')}</textarea>`, 'est-diag');
  const red = redDelEstudio(c);
  if (!orden.length) return sinPuntos + red + diag;
  return `${fichas(c)}${caja(orden.length === 1 ? 'Perfil de tensión' : orden.length === 2 ? 'Los dos juntos' : 'Todos juntos', '', juntos(c, 'est-juntos'))}${red}${diag}${valores(orden)}${pista}${porFase(orden)}`;
}

function valores(orden) {
  const fila = (l, f, mal = () => false) => `<tr><td>${l}</td>${orden.map(({ analisis: a }) => { const v = f(a); return `<td class="${v !== null && mal(a, v) ? 'mal' : ''}">${v === null ? 'Sin dato' : v}</td>`; }).join('')}</tr>`;
  const V = (k, f) => a => { const v = extremo(a, 'U', k, f); return v === null ? null : volt(v); }; const A = (k, f) => a => { const v = extremo(a, 'I', k, f); return v === null ? null : `${fmt(v, 1)} A`; };
  const n = parseFloat;
  return caja('Valores por punto', '', `<div class="est-ancha"><table class="est-val"><thead><tr><th></th>${orden.map(p => `<th>${esc(nombreDe(p))}</th>`).join('')}</tr></thead><tbody>
    ${fila('FebNoPer', a => pct(a.resumen.febNoPer), a => a.dtft === 'FT')}
    ${fila('Tensión máxima', V('max', m => Math.max(...m)), (a, v) => n(v) > NOMINAL_BT * (1 + a.tol))}${fila('Tensión promedio', V('prom', media), (a, v) => Math.abs(n(v) - NOMINAL_BT) > NOMINAL_BT * a.tol)}${fila('Tensión mínima', V('min', m => Math.min(...m)), (a, v) => n(v) < NOMINAL_BT * (1 - a.tol))}
    ${fila('Corriente máxima', A('max', m => Math.max(...m)), a => a.fasesSobreNominal.length > 0)}${fila('Corriente nominal', a => (a.iNominal ? `${fmt(a.iNominal, 2)} A` : null))}
    ${fila('Demanda máxima', a => (a.demanda ? `${fmt(a.demanda.max, 2)} kVA` : null))}${fila('Demanda promedio', a => (a.demanda ? `${fmt(a.demanda.prom, 2)} kVA` : null))}${fila('Carga', a => (a.cargabilidad === null ? null : pct(a.cargabilidad)), a => a.cargabilidad > 1)}</tbody></table></div>`, 'est-valores');
}

// Cada punto por fase: valores, desbalance, pistas y su gráfica
function porFase(orden) {
  const cond = { sobretension: 'sobretensión', subtension: 'subtensión', normal: 'sin registros fuera' };
  const cuerpo = p => {
    const a = p.analisis; const fases = a.fases; const des = desbalance(a.I, { base: baseDesbalance(p.rol) });
    const fila = (l, f) => `<tr><td>${l}</td>${fases.map(x => `<td>${f(x)}</td>`).join('')}</tr>`;
    let html = `<div class="est-ancha"><table class="est-val"><thead><tr><th>Fase</th>${fases.map(x => `<th><i style="background:${COLOR_FASE[x]}"></i>${x}</th>`).join('')}</tr></thead><tbody>
      ${fila('FebNoPer', x => pct(a.resumen.porFase?.[x]?.febNoPer))}${fila('Tensión máxima', x => volt(a.U[x]?.max))}${fila('Tensión promedio', x => volt(a.U[x]?.prom))}${fila('Tensión mínima', x => volt(a.U[x]?.min))}
      ${fila('Corriente máxima', x => `<span class="${a.fasesSobreNominal.includes(x) ? 'mal' : ''}">${a.I[x] ? `${fmt(a.I[x].max, 1)} A` : 'Sin dato'}</span>`)}${fila('Corriente promedio', x => (a.I[x] ? `${fmt(a.I[x].prom, 1)} A` : 'Sin dato'))}</tbody></table></div>`;
    if (a.fasesSobreNominal.length) html += aviso(`La fase ${a.fasesSobreNominal.join(', ')} supera la corriente nominal (${fmt(a.iNominal, 2)} A).`, 'rojo');
    if (des && des.dif > 0) html += `<p class="cft-nota est-desb">Desbalance${des.base === 'prom' ? ' (corrientes promedio)' : ''}: ${fmt(des.dif, 1)} A entre la fase ${des.faseAlta} y la ${des.faseBaja}${des.base === 'prom' ? (des.difMax !== null ? ` (con las máximas ${fmt(des.difMax, 1)} A)` : '') : des.difProm !== null ? ` (promedio ${fmt(des.difProm, 1)} A)` : ''}. Sugerencia: trasladar ${fmt(des.trasladar, 1)} A de la fase ${des.faseAlta} a la ${des.faseBaja}. ${p.rol === 'usuario' ? 'Es desbalance interno: lo corrige el usuario con personal acreditado por SIGET.' : 'Es balanceo de la red BT.'}</p>`;
    html += htmlPistas(pistasMedicion(a.lectura, { fases, nominal: NOMINAL_BT, tol: a.tol, rol: p.rol }));
    return html + graficaLinea({ id: 'est-' + p.pid, titulo: `Tensión por fase, ${esc(nombreDe(p))}`, unidad: 'V', t: a.lectura.t, fechas: a.lectura.fechas, series: fases.map(x => ({ nombre: `U${x}`, color: COLOR_FASE[x], v: a.lectura.U[x].v })), banda: { nominal: NOMINAL_BT, tol: a.tol, sup: NOMINAL_BT * (1 + a.tol), inf: NOMINAL_BT * (1 - a.tol) }, piso: NOMINAL_BT * 0.7 });
  };
  return `<section class="eqf-caja est-fases"><div class="eqf-t"><span>Por fase</span></div>${orden.map(p => desplegable(`f:${p.pid}`, esc(nombreDe(p)), `Condición: ${cond[p.analisis.condicion]}`, () => cuerpo(p), { lado: dtft(p.analisis) })).join('')}</section>`;
}

// ── 3. Solución ──
function pasoSolucion(c) { const e = state.estudio; return `${avisoRed(e.tipo === 'reclamo' ? 'reclamo' : e.clave, e.id)}${c.orden.length ? '' : sinPuntos}${bloqueTap(c)}${propuestas(c)}${bloqueCarga(c)}`; }

function bloqueTap(c) {
  const { est, orden, analizados, ctx: { rt } } = c; const tap = { red: '', placas: ['', '', '', '', ''], actual: '', ...(est.tap || {}) };
  const nombreRed = PLACAS_TAP[tap.red]?.nombre; const listo = !!rt;
  const datos = () => `<div class="cft-form"><div class="cft-par">${campo('Red y transformador', `<select id="est-tap-red" onchange="setTapEstudio('red', this.value)"><option value="">Elige la red</option>${Object.entries(PLACAS_TAP).map(([k, x]) => opcion(k, x.nombre, tap.red)).join('')}</select>`)}
    ${campo('Posición actual', `<select id="est-tap-actual" onchange="setTapEstudio('actual', this.value)"><option value="">Elige</option>${POSICIONES.map(pos => opcion(pos, `${pos}${placaDe(tap, pos) ? `, ${fmt(placaDe(tap, pos))} V` : ''}`, tap.actual)).join('')}</select>`)}</div>
    <div class="est-placas"><small>Tensión de placa por posición (V)</small><div>${POSICIONES.map((pos, i) => campo(pos, `<input inputmode="numeric" value="${esc(tap.placas?.[i] || '')}" onchange="setTapEstudio('placa', this.value, ${i})">`)).join('')}</div></div></div>`;
  let html = '';
  if (rt && orden.length) {
    const idx = orden.map(p => analizados.indexOf(p)); // rt trae los puntos en el orden en que se agregaron
    const sim = rt.posiciones.find(x => x.pos === String(tap.simular ?? '')) || rt.recomendado || rt.referencia;
    const pos = [...rt.posiciones].sort((a, b) => Number(a.pos) - Number(b.pos)); const actual = String(tap.actual);
    html += `<div class="est-taps" role="group" aria-label="Probar un TAP">${pos.map(x => `<button type="button" class="${sim?.pos === x.pos ? 'on' : ''}" aria-pressed="${sim?.pos === x.pos}" data-tap="${x.pos}" onclick="setTapEstudio('simular', ${jsArg(x.pos)})"><b>TAP ${x.pos}</b><small>${x.pos === actual ? 'actual' : signo(x.cambio, 1)}</small>${idx.map(i => { const y = x.puntos[i]; return `<i class="${y.dt ? '' : 'f'}" title="${esc(nombreDe(analizados[i]))}: ${pct(y.febNoPer)}">${y.dt ? 'DT' : 'FT'}<em> ${pct(y.febNoPer, 1)}</em></i>`; }).join('')}</button>`).join('')}</div>
      <p class="cft-nota">${orden.length > 1 ? `De arriba abajo: ${orden.map(p => esc(nombreDe(p))).join(', ')}.` : ''}</p>`;
    html += rt.recomendado ? aviso(rt.recomendado.pos === actual ? '<b>Recomendado, sin cambio:</b> con el TAP actual todos quedan dentro de tolerancia.' : `<b>Recomendado, TAP ${esc(rt.recomendado.pos)} (${signo(rt.recomendado.cambio)}):</b> es el menor cambio que deja a todos dentro de tolerancia.`, 'verde')
      : aviso(`<b>${esc(rt.motivo)}.</b>${rt.referencia ? ` La de menor FebNoPer máximo es TAP ${esc(rt.referencia.pos)} (${signo(rt.referencia.cambio)}).` : ''}`);
    if (sim) html += simulacion(c, sim, actual, idx);
  } else if (orden.length) html += '<p class="cft-nota">Elige la red y la posición actual del TAP para probar todas las posiciones con todos los puntos.</p>';
  html += desplegable('red', 'Red y placas', listo ? `${esc(nombreRed || 'Placas a mano')}, TAP actual ${esc(tap.actual)}` : 'Falta la red o la posición actual', datos, { on: abierto('red', !listo) });
  return caja('Probar el TAP', '', html, 'est-tap');
}

const GRIS_HOY = { 1: '#9aa5b4', 2: '#c3cbd6', 3: '#dde2e9' };
// Con un cambio de TAP hay que ver cómo quedan todos los puntos a la vez (pedido del equipo): juntos y, si se quiere, cada
// uno por fase con la medida en gris de fondo y la simulada en los colores de fase. Por defecto, la posición recomendada
function simulacion(c, sim, actual, idx) {
  const { rt } = c.ctx;
  if (sim.pos === actual) return '<div class="est-sim"><p class="cft-nota">Es la posición actual: elige otra para ver cómo quedarían los puntos.</p></div>';
  const lista = c.orden.map((p, n) => ({ p, y: sim.puntos[idx[n]], hoy: p.analisis.resumen }));
  const estado = (dt, feb) => `<b class="${dt ? 'bien' : 'mal'}">${dt ? 'DT' : 'FT'} ${pct(feb)}</b>`; const mal = lista.filter(x => !x.y.dt);
  const fases = ({ p }) => {
    const a = p.analisis; const l = a.lectura;
    const series = [...a.fases.map(f => ({ nombre: `U${f} hoy`, color: GRIS_HOY[f] || GRIS_HOY[1], v: l.U[f].v })), ...a.fases.map(f => ({ nombre: `U${f} TAP ${sim.pos}`, color: COLOR_FASE[f], v: l.U[f].v.map(x => (x === null || x === undefined ? x : x * sim.factor)) }))];
    return `<div class="est-sim-punto" data-punto="${esc(p.pid)}"><b>${esc(nombreDe(p))}</b>${graficaLinea({ id: `est-sim-${p.pid}`, titulo: `Tensión con TAP ${sim.pos}`, unidad: 'V', t: l.t, fechas: l.fechas, series, banda: { nominal: NOMINAL_BT, tol: a.tol, sup: NOMINAL_BT * (1 + a.tol), inf: NOMINAL_BT * (1 - a.tol) }, piso: NOMINAL_BT * 0.7 })}</div>`;
  };
  return `<div class="est-sim">${juntos(c, 'est-sim-juntos', sim)}
    <table class="est-val est-sim-t"><thead><tr><th></th><th>Hoy</th><th>Con TAP ${esc(sim.pos)}</th></tr></thead><tbody>${lista.map(({ p, y, hoy }) => `<tr><td>${esc(nombreDe(p))}</td><td>${estado(hoy.validos > 0 && hoy.febNoPer <= 0.05, hoy.febNoPer)}</td><td>${estado(y.dt, y.febNoPer)}</td></tr>`).join('')}</tbody></table>
    ${sim === rt.recomendado ? '' : mal.length ? aviso(`Con TAP ${esc(sim.pos)} queda fuera: ${esc(mal.map(x => nombreDe(x.p)).join(', '))}.`) : aviso(`Con TAP ${esc(sim.pos)} todos los puntos quedan dentro de tolerancia.`, 'verde')}</div>
    ${desplegable('simfase', 'Cada punto por fase', 'Hoy en gris y la simulada en los colores de fase', () => lista.map(fases).join(''))}`;
}

// Qué se propone: lo que detecta el estudio (se marca o se quita, y se edita) y lo que se agregue; pasa solo al memo
function propuestas({ ctx }) {
  const memo = ctx.est.memo || {}; const sug = recomendacionesSugeridas(ctx); const n = recomendacionesMemo(ctx).length - 1;
  const fila = r => {
    const on = recomendacionMarcada(r, memo); const texto = memo.rec?.[r.clave] ?? r.texto; const k = `r:${r.clave}`; const edita = abierto(k);
    return `<div class="memo-rec ${on ? 'on' : ''}"><input type="checkbox" aria-label="Incluir recomendación" ${on ? 'checked' : ''} onchange="marcarRecMemo(${jsArg(r.clave)}, this.checked)">
      ${edita ? `<textarea id="rec-${esc(r.clave)}" class="memo-rec-tx" rows="3" aria-label="Texto de la recomendación" onchange="textoRecMemo(${jsArg(r.clave)}, this.value)">${esc(texto)}</textarea>` : `<span class="memo-rec-tx">${esc(texto)}</span>`}${link(edita ? 'Listo' : 'Editar', alternar(k, edita), edita ? 'Terminar de editar' : 'Editar recomendación')}</div>`;
  };
  return caja('Qué se propone', pil(n ? 'cam' : 'gris', cuantos(n, 'elegida', 'elegidas')), `<div class="memo-recs">${sug.map(fila).join('') || '<p class="cft-nota">Con el estudio completo (TAP, carga, desbalance) se sugieren recomendaciones.</p>'}</div>
    ${campo('Otras recomendaciones y trabajos de red (una por línea)', `<textarea id="memo-extras" rows="3" onchange="setMemo('extras', this.value)" placeholder="Trasladar al área de mantenimiento de redes…">${esc(memo.extras || '')}</textarea>`)}
    <p class="cft-nota">Pasan solas al memo. "${NOTIFICAR}" va siempre al final.</p>`, 'est-prop');
}

// Carga del transformador: repotenciación y escenario de traslado
function bloqueCarga({ est, analizados, trafos }) {
  const objetivo = (Number(est.objetivo) || PARAMETROS_ESTUDIO.objetivo * 100) / 100; const s = est.escenario || {};
  let html = trafos.map(p => {
    const rep = repotenciacion(p.analisis, { objetivo, tamanos: tamanosEstudio(est) });
    if (!rep?.necesaria) return `<p class="cft-nota">${esc(nombreDe(p))}: no necesita repotenciación${p.analisis.cargabilidad !== null ? ` (carga ${pct(p.analisis.cargabilidad)})` : ''}.</p>`;
    return aviso(`<b>${esc(nombreDe(p))}: repotenciar</b> (${esc(rep.motivos.join(' y '))}). ${rep.sugerido ? `Siguiente tamaño que deja la carga bajo el objetivo: <b>${fmt(rep.sugerido, 1)} kVA</b> (${pct(rep.cargaSugerido)}).` : rep.sinTamanos ? 'Escribe los tamaños estándar para sugerir uno.' : 'Ningún tamaño de la lista deja la carga bajo el objetivo.'}`);
  }).join('') || '<p class="cft-nota">Falta el TXT del transformador.</p>';
  html += `<label class="est-marca"><input type="checkbox" ${repotenciarPropuesto(est, analizados) ? 'checked' : ''} onchange="setEstudio('repotenciar', this.checked)"><span>Se propone repotenciar${typeof est.repotenciar === 'boolean' ? '' : '<small>Sugerido por la carga</small>'}</span></label>`;
  html += desplegable('tamanos', 'Objetivo y tamaños', `Dejar la carga bajo el ${esc(est.objetivo ?? PARAMETROS_ESTUDIO.objetivo * 100)} %`, () => `<div class="cft-form">${campo('Objetivo de carga al repotenciar (%)', `<input id="est-objetivo" inputmode="decimal" value="${esc(est.objetivo ?? PARAMETROS_ESTUDIO.objetivo * 100)}" onchange="setEstudio('objetivo', this.value)">`)}
    ${campo('Tamaños estándar (kVA, separados por coma)', `<input id="est-tamanos" value="${esc(est.tamanos ?? PARAMETROS_ESTUDIO.tamanos.join(', '))}" onchange="setEstudio('tamanos', this.value)">`)}</div>`);
  const muestras = analizados.filter(p => p.rol !== 'transformador'); const elegir = (k, l, lista) => campo(l, `<select id="est-esc-${k}" onchange="setEstudio('escenario/${k}', this.value)"><option value="">Elige</option>${lista.map(p => opcion(p.pid, nombreDe(p), s[k])).join('')}</select>`);
  const traslado = () => {
    const pM = muestras.find(p => p.pid === s.punto); const tD = trafos.find(p => p.pid === s.desde); const tH = trafos.find(p => p.pid === s.hacia);
    let t = `<div class="cft-par est-tres">${elegir('punto', 'Carga de (punto)', muestras)}${elegir('desde', 'Se resta de (trafo)', trafos)}${elegir('hacia', 'Se suma a (trafo)', trafos)}</div>`;
    if (pM && tD && tH && pM.analisis.demanda) {
      const de = x => ({ demanda: x.analisis.demanda?.max, kva: x.analisis.kva }); const r = trasladoCarga({ desde: de(tD), hacia: de(tH), carga: pM.analisis.demanda.max });
      const fila = (x, sg, y) => `<tr><td>${esc(nombreDe(x))} (${sg} ${fmt(pM.analisis.demanda.max, 2)})</td><td>${fmt(y.demanda, 2)} kVA</td><td class="${y.cargabilidad > 1 ? 'mal' : 'bien'}">${pct(y.cargabilidad)}</td></tr>`;
      t += `<table class="est-val est-traslado"><thead><tr><th></th><th>Demanda máxima</th><th>Carga</th></tr></thead><tbody>${fila(tD, '−', r.desde)}${fila(tH, '+', r.hacia)}</tbody></table>`;
    }
    return t;
  };
  html += desplegable('traslado', 'Trasladar carga a otro transformador', trafos.length < 2 ? 'Hace falta medir otro transformador' : 'Cómo quedarían los dos', traslado, { on: abierto('traslado', !!s.punto) });
  return caja('Carga del transformador', '', html, 'est-carga');
}

// ── 4 y 5. Fotos y memo ──
const pasoFotos = ({ e, est }) => bloqueFotosMemo(e, est);
function pasoMemo({ e, ctx }) {
  const docs = [['memo', 'Memo CPT I'], ...(e.tipo === 'reclamo' ? [['informe', 'No procedente']] : []), ['cierre', 'Cierre']]; const doc = docs.some(([k]) => k === e.doc) ? e.doc : 'memo';
  const tabs = `<div class="cft-tabs" role="tablist">${docs.map(([k, t]) => `<button type="button" role="tab" aria-selected="${doc === k}" class="${doc === k ? 'on' : ''}" onclick="irPasoEstudio('memo', ${jsArg(k)})">${t}</button>`).join('')}</div>`;
  return tabs + { memo: bloqueMemo, informe: bloqueInformeNP, cierre: bloqueCierre }[doc](e, ctx);
}
