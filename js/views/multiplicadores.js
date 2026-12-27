// Pestaña Multiplicadores de una campaña: resumen por estado, tabla y editor de cada caso
import { codigosPorAjustar, ordenarCasos } from '../domain/listados.js';
import {
  calcularMultiplicador, redDeCaso, CONFIGURACIONES, estadosDe, GRUPOS_ESTADO, grupoDeEstado, historicoDe, POSICIONES_TAP,
  redondear, resumenMultiplicadores, TENSIONES_BT,
} from '../domain/multiplicadores.js';
import { MESES, nombreCampana } from '../domain/trabajo.js';
import { obligatoriosDe } from '../domain/resultados.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { barraCampana, celdaCaso, coincideCaso, contadores, enLinea, tablaCampana } from './campana-piezas.js';

const esc = s => escapeHtml(s ?? '');

// DA/DF con el código que no coincide con su configuración: se pregunta antes de cambiarlo (también en Fechas)
export function avisoCodigosSistema(c) {
  const lista = codigosPorAjustar(c.casos);
  if (!lista.length) return '';
  const filas = `<ul>${lista.map(x => `<li><span><span class="mono">${esc(x.codigo)}</span> → <b class="mono">${esc(x.nuevo)}</b> <small>(${esc(x.configuracion)})</small></span> <button class="eqf-link" onclick="ajustarCodigosSistema(${jsArg(c.clave)}, [${jsArg(x.id)}])">Cambiar</button></li>`).join('')}</ul>`;
  const porque = 'El dígito del tipo de instalación (1 monofásico, 2 bifásico, 3 trifásico) tiene que ser el mismo que se pone en el analizador.';
  return `<div class="aviso aviso-amarillo codigos-sistema"><i class="ic ic-alerta"></i><div>
    <span><b>${lista.length === 1 ? 'Una perturbación tiene' : `${lista.length} perturbaciones tienen`} el código que no coincide con su configuración.</b> ¿Cambio el código?</span>
    ${lista.length === 1 ? `${filas}<small>${porque}</small>` : `<div class="codigos-acc"><button class="b b-p b-chico" onclick="ajustarCodigosSistema(${jsArg(c.clave)})">Cambiar los ${lista.length}</button><details><summary>Ver cuáles son</summary><p>${porque}</p>${filas}</details></div>`}</div></div>`;
}

const PIL_GRUPO = { listos: 'dis', por_resolver: 'man', no_se_miden: 'gris' };

// Pestaña Multiplicadores: cuántos están listos para medir y lo que se vio en campo de cada caso (tocarlo abre su editor)
export function renderMultiplicadores(c) {
  const casos = ordenarCasos(c.casos); const r = resumenMultiplicadores(casos); const filtro = r.porGrupo[state.multFiltro] === undefined ? 'todos' : state.multFiltro;
  const visibles = casos.filter(x => (filtro === 'todos' || grupoDeEstado(x.mult?.estado) === filtro) && coincideCaso(x));
  const cont = [['todos', casos.length, 'Todos'], ...GRUPOS_ESTADO.map(([k, t]) => [k, r.porGrupo[k], t.replace(' para medir', '<span class="en-pc"> para medir</span>'), k === 'por_resolver' ? 'am' : ''])];
  // Con un grupo elegido, en qué estado está cada uno; con todos, cómo van los CR obligatorios
  const obligatorios = obligatoriosDe(state.campanas?.[c.clave], c.area);
  const nota = filtro !== 'todos' ? Object.entries(r.porEstado).filter(([e]) => grupoDeEstado(e) === filtro).sort((a, b) => b[1] - a[1]).map(([e, n]) => `${n} ${esc(e || 'sin estado')}`).join(' · ') : obligatorios ? `<b>${r.crListos}</b> de ${obligatorios} CR obligatorios listos para medir` : '';
  const ayuda = '<summary><i class="ic ic-ayuda"></i> ¿Cómo se calculan los multiplicadores?</summary><p>Toca un caso para anotar lo que se vio en campo: configuración, posición del TAP, tensión según la placa del transformador, tensión de baja y X del medidor. El multiplicador ECAMEC, el DRANETZ y el TI se calculan con las mismas fórmulas del Excel. Si el usuario ya se midió antes, se puede usar su histórico. "Multiplicadores" carga una hoja ya hecha, con sus fechas y equipos.</p>';
  return barraCampana(c, { ayuda, filtros: contadores(cont, filtro, 'setMultFiltro') }) + (nota ? `<p class="camp-nota">${nota}</p>` : '') + avisoCodigosSistema(c)
    + tablaCampana(['Caso', 'Alimentador', 'Configuración', 'TAP', 'ECAMEC', 'DRANETZ', 'TI', 'X medidor', 'Testblock', 'Estado'], visibles.map(x => {
      const m = x.mult || {}; const k = calcularMultiplicador(m, redDeCaso(x)); const td = v => `<td class="en-pc">${esc(v) || '—'}</td>`;
      return `<tr onclick="abrirMultiplicador(${jsArg(c.clave)}, ${jsArg(x.id)})">${celdaCaso(x, enLinea([m.configuracion, m.tap && `TAP\u00a0${m.tap}`, k.ecamec, k.ti && `TI\u00a0${k.ti}`, m.xMedidor && `X\u00a0${m.xMedidor}`]) || esc(x.alimentador))}
        ${td(x.alimentador)}${td(m.configuracion)}${td(m.tap)}${td(k.ecamec)}${td(k.dranetz === null ? '' : redondear(k.dranetz))}${td(k.ti)}${td(m.xMedidor)}${td(m.testblock)}
        <td class="der">${m.estado ? `<span class="pil ${PIL_GRUPO[grupoDeEstado(m.estado)]}">${esc(m.estado)}</span>` : '<span class="pil man e-ojo">Sin estado</span>'}</td></tr>`;
    }));
}

// Resultado calculado (se actualiza sin redibujar mientras se escribe)
export function htmlCalculo(m, red = 0) {
  const k = calcularMultiplicador(m, red);
  const p = k.proyeccion;
  const proy = [['ab', p.ab], ['bc', p.bc], ['ac', p.ac]].filter(([, v]) => v !== null);
  return `<div class="calc"><small>Multiplicador ECAMEC</small><b class="mono">${esc(k.ecamec) || '—'}</b></div>
    <div class="calc"><small>Multiplicador DRANETZ</small><b class="mono">${redondear(k.dranetz) || '—'}</b></div>
    <div class="calc"><small>TI</small><b class="mono">${esc(k.ti) || '—'}</b></div>
    ${proy.length ? `<div class="calc calc-ancho"><small>Proyección al primario</small><b class="mono">${proy.map(([n, v]) => `${n}: ${redondear(v, 1)}`).join(' · ')}</b></div>` : ''}`;
}

export function renderMultModal() {
  const { clave, id } = state.multEdit;
  const caso = state.campanas?.[clave]?.casos?.[id] || {};
  const f = state.multForm;
  const sel = (k, opciones, vacio = '—') => `<select id="mult-${k}" onchange="setMultSelect(${jsArg(k)}, this.value)"><option value="">${vacio}</option>${opciones.map(o => `<option ${String(f[k] ?? '') === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const inp = (k, ph = '', extra = 'inputmode="decimal"') => `<input id="mult-${k}" value="${esc(f[k])}" placeholder="${esc(ph)}" ${extra} oninput="setMultField(${jsArg(k)}, this.value)">`;
  const hist = historicoDe(caso.nc, state.campanas, clave);

  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(caso.codigo || caso.codigoEnte)}</div><div class="page-sub">${esc(caso.nombre)} · ${esc(caso.alimentador || 'sin alimentador')}</div></div><button class="modal-cerrar" onclick="cerrarMultiplicador()" title="Cerrar">✕</button></div>`;
  if (hist) {
    const k = calcularMultiplicador(hist.mult, state.multEdit.red);
    html += `<div class="aviso aviso-azul"><i class="ic ic-reloj"></i><div style="flex:1">Histórico de ${nombreCampana(hist)} (${esc(hist.codigo)}): ${esc(hist.mult.configuracion || '')} · TAP ${esc(hist.mult.tap || '—')} · ${esc(k.ecamec)}${hist.mult.xMedidor ? ' · X ' + esc(hist.mult.xMedidor) : ''}</div>
      <button class="btn-accion" onclick="usarHistorico()">Usar</button></div>`;
  }
  const auto = new Set(f.auto || []); const red = state.multEdit.red;
  const marcaAuto = (k, id = '') => `<span class="mult-auto"${id ? ` id="${id}"` : ''}${auto.has(k) ? '' : ' hidden'}>automático</span>`;
  if ((caso.tipo === 'DA' || caso.tipo === 'DF') && caso.crRelacionado) html += `<div class="page-sub mult-red">Se rellena al guardar el multiplicador de su CR (${esc(caso.crRelacionado)}): igual que el CR, salvo en estrella, que va línea-neutro (tabla monofásica y 120 en baja). Lo que cambies aquí a mano se respeta.</div>`;
  html += `<div class="field"><label>Estado ${marcaAuto('estado', 'mult-estado-auto')}</label>${sel('estado', estadosDe(caso.tipo), 'Sin estado')}</div>`;
  html += `<div class="row"><div class="field"><label>Configuración</label>${sel('configuracion', CONFIGURACIONES)}</div><div class="field"><label>Posición de TAP</label>${sel('tap', POSICIONES_TAP)}</div></div>`;
  html += `<div class="row"><div class="field"><label>Tensión según TAP (V, de la placa del trafo) ${marcaAuto('tensionTap')}</label>${inp('tensionTap', '13200')}</div>
    <div class="field"><label>Tensión de baja (V) ${marcaAuto('tensionBT')}</label>${inp('tensionBT', '240', `inputmode="decimal" list="tensiones-bt"`)}<datalist id="tensiones-bt">${TENSIONES_BT.map(t => `<option value="${t}">`).join('')}</datalist></div></div>`;
  html += `<div class="page-sub mult-red">${red ? `Red de ${red} V (del alimentador): al elegir configuración y TAP se rellenan las tensiones nominales; cámbialas si la placa dice otra cosa.` : 'El caso no tiene alimentador con su tensión: escribe las tensiones a mano.'}</div>`;
  html += `<div class="row"><div class="field"><label>X medidor</label>${inp('xMedidor', '1')}</div><div class="field"><label>Testblock</label>${sel('testblock', ['Sí', 'No'])}</div></div>`;
  html += `<div class="field"><label>Lecturas de voltaje secundario (opcional, para proyectar al primario)</label><div class="row">${inp('vab', 'Vab')}${inp('vbc', 'Vbc')}${inp('vac', 'Vac')}</div></div>`;
  html += `<div class="calculo" id="mult-calculo">${htmlCalculo(f, red)}</div>`;
  html += `<div class="field"><label>Notas</label><input id="mult-notas" value="${esc(f.notas)}" oninput="setMultField('notas', this.value)" placeholder="Detalle o duda del caso"></div>`;
  html += '<button class="btn btn-primary" onclick="guardarMultiplicador()">Guardar</button>';
  html += '<button class="btn btn-secondary" onclick="cerrarMultiplicador()">Cancelar</button>';
  return html + '</div></div>';
}

// Vista previa del Excel de multiplicadores importado
export function renderImportMultModal() {
  const imp = state.importMult;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Importar multiplicadores</div><div class="page-sub">${esc(imp.nombre)}</div></div><button class="modal-cerrar" onclick="cerrarImportMultiplicadores()" title="Cerrar">✕</button></div>`;
  if (!imp.planes.length) html += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Ningún caso del archivo coincide con las campañas importadas. Primero importa los listados del ente.</div>';
  imp.planes.forEach(p => {
    const g = state.campanas?.[p.clave] || {};
    const porEstado = {};
    p.asignaciones.forEach(a => { const e = a.mult.estado || 'Sin estado'; porEstado[e] = (porEstado[e] || 0) + 1; });
    html += `<div class="panel" style="margin-top:10px"><div class="panel-titulo">${MESES[(g.mes || 1) - 1]} ${g.anio} · ${esc(g.area)} <span class="chip-dato"><b>${p.asignaciones.length}</b> ${p.asignaciones.length === 1 ? 'caso' : 'casos'}</span></div>`;
    html += `<div class="chips-linea">${Object.entries(porEstado).sort((a, b) => b[1] - a[1]).map(([e, n]) => `<span class="chip-dato"><b>${n}</b> ${esc(e)}</span>`).join('')}</div>`;
    if (p.dias.length) {
      html += '<div class="filas">' + p.dias.map(d => `<div class="panel-fila"><span>Fecha ${d.n}</span><b>${fmtDate(d.instalacion)}${d.retiro ? ' al ' + fmtDate(d.retiro) : ''} · ${d.casos} ${d.casos === 1 ? 'caso' : 'casos'}</b></div>`).join('') + '</div>';
      const conEquipo = p.asignaciones.filter(a => a.equipo).length;
      html += `<div class="page-sub" style="margin:6px 0">${cuantos(conEquipo, 'caso', 'casos')} con equipo asignado</div>`;
    }
    const reemplaza = p.asignaciones.filter(a => a.reemplaza);
    if (reemplaza.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>Ya tenían multiplicador y se reemplaza con el del archivo: ${reemplaza.map(a => esc(a.codigo)).join(', ')}</div></div>`;
    const corregidos = p.asignaciones.filter(a => a.codigoNuevo);
    if (corregidos.length) html += `<div class="aviso aviso-azul avisos-lista"><i class="ic ic-info"></i><div>Se actualiza el código (tipo de sistema verificado): ${corregidos.map(a => `${esc(a.codigo)} → ${esc(a.codigoNuevo)}`).join(', ')}</div></div>`;
    if (p.faltan.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>Sin datos en el archivo (quedan como están): ${p.faltan.map(esc).join(', ')}</div></div>`;
    html += '</div>';
  });
  if (imp.estadosRaros.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>Estados que la app no conoce (se guardan tal cual): ${imp.estadosRaros.map(esc).join(', ')}</div></div>`;
  if (imp.sinCaso.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>${cuantos(imp.sinCaso.length, 'fila no coincide', 'filas no coinciden')} con ningún caso importado: ${imp.sinCaso.slice(0, 12).map(f => esc(f.codigo)).join(', ')}${imp.sinCaso.length > 12 ? '…' : ''}</div></div>`;
  html += `<button class="btn btn-primary" style="margin-top:12px" ${imp.planes.length ? '' : 'disabled'} onclick="guardarImportMultiplicadores()">Guardar multiplicadores</button>`;
  html += '<button class="btn btn-secondary" onclick="cerrarImportMultiplicadores()">Cancelar</button>';
  return html + '</div></div>';
}
