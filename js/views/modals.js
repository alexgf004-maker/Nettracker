// Modales (importar, mantenimiento, condición, préstamo, selector, búsqueda, alerta)
import { CONDICIONES, userArea } from '../config.js';
import { state } from '../state.js';
import { badgeSt } from '../ui.js';
import { calcSt, cuantos, daysUntil, eqSt, escapeHtml, jsArg } from '../utils.js';
import { todosFT } from '../domain/expedientes.js';
import { resumenCaso } from '../domain/linea-caso.js';
import { hoyLocal, MESES } from '../domain/trabajo.js';
import { normBusqueda } from '../domain/control.js';
import { coincideBusqueda, esClaseA } from '../domain/inventario.js';
import { noMidePerturbacion } from './clase-a.js';

const esc = s => escapeHtml(s ?? '');

// Ventana con título y cierre; el contenido va en una columna con el estilo de los formularios
const hoja = (titulo, cerrar, cuerpo, sub = '') => `<div class="modal-overlay"><div class="modal hoja cft"><div class="modal-head"><div><div class="modal-titulo">${titulo}</div>${sub ? `<div class="page-sub">${sub}</div>` : ''}</div><button class="modal-cerrar" onclick="${cerrar}" title="Cerrar">✕</button></div>
  <div class="cft-form">${cuerpo}</div></div></div>`;
const campo = (label, control, ayuda = '') => `<label class="cft-campo"><span>${label}</span>${control}${ayuda ? `<small class="cft-nota">${ayuda}</small>` : ''}</label>`;
const opciones = (lista, sel, accion) => `<div class="hoja-opc">${lista.map(([k, texto, icono = '']) => `<button type="button" class="${sel === k ? 'on' : ''}" aria-pressed="${sel === k}" onclick="${accion(k)}">${icono}${texto}</button>`).join('')}</div>`;
const pie = (guardar, texto, cancelar) => `<button class="inst-prim" onclick="${guardar}">${texto}</button><button class="inst-prim sec" onclick="${cancelar}">Cancelar</button>`;

export function renderImportModal() {
  const cuenta = st => state.importData.filter(r => r.status === st).length;
  const nuevos = cuenta('ok');
  const PIL = { ok: ['dis', 'Nuevo'], duplicado: ['man e-ojo', 'Duplicado'], error: ['roj', 'Error'] };
  return hoja('Importar inventario', 'closeImportModal()', `
    <div class="tiles hoja-tiles"><div class="tile t-verde"><span class="v">${nuevos}</span><span class="l">Nuevos</span></div><div class="tile t-ambar"><span class="v">${cuenta('duplicado')}</span><span class="l">Duplicados</span></div><div class="tile t-gris"><span class="v">${cuenta('error')}</span><span class="l">Con error</span></div></div>
    <div class="hoja-lista">${state.importData.map(r => `<div class="hoja-fila"><span><b>${esc(r.serie)}</b><small>${esc([r.modelo, r.vineta && `viñeta ${r.vineta}`, r.sede].filter(Boolean).join(' · '))}</small>${r.problema ? `<small class="txt-rojo">${esc(r.problema)}</small>` : ''}</span><span class="pil ${(PIL[r.status] || PIL.error)[0]}">${(PIL[r.status] || PIL.error)[1]}</span></div>`).join('')}</div>
    ${nuevos ? `<button class="inst-prim" onclick="confirmarImport()">Importar ${cuantos(nuevos, 'equipo nuevo', 'equipos nuevos')}</button>` : ''}<button class="inst-prim sec" onclick="closeImportModal()">Cancelar</button>`);
}

export function renderMantModal() {
  const f = state.mantForm;
  const texto = (k, label, ph) => campo(label, `<textarea rows="3" placeholder="${ph}" oninput="setMantForm('${k}', this.value)">${esc(f[k])}</textarea>`);
  return hoja('Ficha de mantenimiento', 'closeMantModal()', `
    ${texto('descripcion', 'Descripción del problema', '¿Qué falla presenta el equipo?')}${texto('accion', 'Acción realizada', '¿Qué se hizo para resolverlo?')}${texto('observaciones', 'Observaciones (soporte Argentina)', 'Indicaciones del soporte remoto…')}
    <div class="cft-campo"><span>Resultado</span>${opciones([['pendiente', 'Pendiente'], ['resuelto', 'Resuelto'], ['sin_solucion', 'Sin solución']], f.resultado, k => `setMantForm('resultado', '${k}')`)}</div>
    <div class="cft-par">${campo('Fecha de inicio', `<input type="date" value="${esc(f.fechaInicio)}" oninput="setMantForm('fechaInicio', this.value)">`)}${campo('Fecha de resolución', `<input type="date" value="${esc(f.fechaResolucion)}" oninput="setMantForm('fechaResolucion', this.value)">`)}</div>
    ${pie('guardarMant()', 'Guardar ficha', 'closeMantModal()')}`);
}

export function renderCondicionModal() {
  const f = state.condicionForm;
  return hoja('Actualizar condición', 'closeCondicionModal()', `
    <div class="hoja-cond">${CONDICIONES.map(c => `<button type="button" class="${f.condicion === c.key ? 'on' : ''}" aria-pressed="${f.condicion === c.key}" onclick="setCondicionField('condicion', ${jsArg(c.key)})"><span style="color:${c.color}">${c.icon}</span>${c.label}</button>`).join('')}</div>
    ${campo('Nota del cambio (opcional)', `<textarea rows="3" placeholder="Ej: Se reparó el conector de alimentación…" oninput="setCondicionNota(this.value)">${esc(f.nota)}</textarea>`)}
    ${pie('doCondicion()', 'Guardar condición', 'closeCondicionModal()')}`);
}

export function renderSelectorModal() {
  const lista = state.equipos.filter(eq => coincideBusqueda(eq, state.selectorSearch.trim()));
  const libre = eq => ['disponible', 'prestado'].includes(eqSt(eq)) && !['fuera', 'mantenimiento'].includes(eq.condicion || 'bueno');
  return hoja('Elegir equipo', 'closeSelector()', `
    <div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="sel-search" autocomplete="off" placeholder="Serie, viñeta o modelo" value="${esc(state.selectorSearch)}" oninput="setSelectorSearch(this.value)"><button type="button" class="esc-abrir" onclick="abrirEscaner('elegir')" title="Escanear la viñeta" aria-label="Escanear la viñeta"><i class="ic ic-escanear"></i></button></div>
    <div class="hoja-lista">${lista.map(eq => `<button type="button" class="hoja-fila" ${libre(eq) ? `onclick="pickEquipo(${jsArg(eq.id)})"` : 'disabled'}><span><b>${esc(eq.serie)}</b><small>${esc([eq.vineta ? `Viñeta ${eq.vineta}` : '', eq.modelo, esClaseA(eq) ? 'clase A' : ''].filter(Boolean).join(', '))}</small>${noMidePerturbacion(eq, state.form.caso) ? '<small class="txt-ambar">No es clase A: no mide DA ni DF</small>' : ''}</span><span class="pil ${libre(eq) ? 'cam e-sin' : 'gris'}">${libre(eq) ? 'Elegir' : 'En uso'}</span></button>`).join('')
      || `<p class="cft-nota">${state.equipos.length ? `Ningún equipo coincide con "${esc(state.selectorSearch)}"` : 'No hay equipos en el inventario'}</p>`}</div>`);
}

export function renderGlobalSearch() {
  const q = state.globalSearch.toLowerCase().trim();
  const con = campos => campos.some(v => String(v || '').toLowerCase().includes(q));
  const inst = q.length < 2 ? [] : state.records.filter(r => con([r.serie, r.caso, r.lugar]));
  const eqs = q.length < 2 ? [] : state.equipos.filter(e => con([e.serie, e.modelo, e.vineta]));
  // Reclamos y casos de campaña: código, NC, nombre, medidor, DS y dirección, sin importar tildes ni el orden de las palabras
  const palabras = normBusqueda(q).split(/\s+/).filter(Boolean); const dice = campos => { const t = normBusqueda(campos.filter(Boolean).join(' · ')); return palabras.every(p => t.includes(p)); };
  const nada = q.length < 2; const datos = c => [c.codigo, c.codigoEnte, c.nc, c.nombre, c.medidor, c.ct, c.corte, c.direccion, c.direccionEnte, c.wo, c.estudio?.trafoCaso, c.estudio?.memo?.codigo, c.ft?.estudio?.trafoCaso, c.ft?.estudio?.memo?.codigo];
  const rec = nada ? [] : Object.entries(state.reclamos || {}).filter(([, e]) => e?.codigo && dice(datos(e))).sort(([, a], [, b]) => String(b.recibido || '').localeCompare(String(a.recibido || '')));
  const casos = []; if (!nada) for (const [clave, g] of Object.entries(state.campanas || {}).sort(([a], [b]) => b.localeCompare(a))) for (const [id, c] of Object.entries(g?.casos || {})) if (dice(datos(c))) casos.push([clave, id, c, g]);
  const fila = (onclick, titulo, sub) => `<button type="button" class="hoja-fila" onclick="${onclick}"><span><b>${esc(titulo)}</b><small>${esc(sub.filter(Boolean).join(' · '))}</small></span><i class="ic ic-chevron-right"></i></button>`;
  const TOPE = 6; const grupo = (titulo, filas) => (filas.length ? `<div class="hoja-sec">${titulo}</div>${filas.slice(0, TOPE).join('')}${filas.length > TOPE ? `<p class="cft-nota">Y ${filas.length - TOPE} más: escribe el código completo.</p>` : ''}` : '');
  const cuerpo = q.length < 2 ? '<p class="cft-nota">Escribe al menos 2 letras o números: caso, nombre, NC, medidor, DS, dirección, serie o viñeta.</p>'
    : !inst.length && !eqs.length && !rec.length && !casos.length ? `<p class="cft-nota">No hay resultados para "${esc(state.globalSearch.trim())}".</p>`
      : grupo('Reclamos', rec.map(([id, e]) => fila(`irAReclamo(${jsArg(id)})`, e.codigo, [e.nombre, e.nc && `NC ${e.nc}`, e.area])))
        + grupo('Casos de campaña', casos.map(([clave, id, c, g]) => fila(`irACaso(${jsArg(clave)}, ${jsArg(id)})`, c.codigo || c.codigoEnte || id, [c.nombre, c.nc && `NC ${c.nc}`, g.mes && `${MESES[g.mes - 1]} ${g.anio}`, g.area])))
        + grupo('Instalaciones', inst.map(r => `<button type="button" class="hoja-fila" data-id="${esc(r.id)}" onclick="goToInstall(this.dataset.id)"><span><b>${esc(r.caso) || 'Sin caso'}</b><small>${esc([r.serie, r.lugar].filter(Boolean).join(' · '))}</small></span>${badgeSt(calcSt(r))}</button>`))
        + grupo('Equipos', eqs.map(e => `<button type="button" class="hoja-fila" data-id="${esc(e.id)}" onclick="goToEquipo(this.dataset.id)"><span><b>${esc(e.serie)}</b><small>${esc([e.modelo, e.vineta && `viñeta ${e.vineta}`].filter(Boolean).join(' · '))}</small></span><i class="ic ic-chevron-right"></i></button>`));
  return `<div class="modal-overlay buscador"><div class="modal"><div class="buscador-cab"><div class="ctl-buscar"><i class="ic ic-buscar"></i><input id="gsearch" autofocus autocomplete="off" placeholder="Caso, nombre, NC, medidor, serie…" value="${esc(state.globalSearch)}" oninput="setGlobalSearch(this.value)" aria-label="Buscar en la app"></div>
    <button class="modal-cerrar" onclick="toggleGlobalSearch()" title="Cerrar">✕</button></div><div class="hoja-lista">${cuerpo}</div></div></div>`;
}

// Casos FT abiertos del área del usuario (van primero en el aviso al abrir la app)
export function ftParaAviso() {
  const ua = userArea();
  return todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).filter(x => !x.cerrado && x.area === ua);
}
export function retirosParaAviso() {
  const ua = userArea();
  return state.records.filter(r => !r.retirado && daysUntil(r.fechaRetiro) <= 3 && daysUntil(r.fechaRetiro) >= 0 && (r.areaInstalacion || 'CPT MT') === ua)
    .sort((a, b) => daysUntil(a.fechaRetiro) - daysUntil(b.fechaRetiro));
}

// Aviso al abrir la app: primero los casos FT con su siguiente paso, después los retiros próximos
export function renderAlertaRetiros() {
  const ft = ftParaAviso();
  const proximos = retirosParaAviso();
  const e = escapeHtml;
  let html = '<div class="modal-overlay aviso-inicio-fondo"><div class="aviso-inicio">';
  html += `<div class="aviso-inicio-head ${ft.length ? 'rojo' : ''}"><i class="ic ic-campana"></i><div><b>${ft.length ? 'Antes de empezar' : 'Retiros próximos'}</b>
    <span>${[ft.length ? `${ft.length} ${ft.length === 1 ? 'caso FT abierto' : 'casos FT abiertos'}` : '', proximos.length ? `${proximos.length} ${proximos.length === 1 ? 'retiro próximo' : 'retiros próximos'}` : ''].filter(Boolean).join(' · ')}</span></div></div>`;
  html += '<div class="aviso-inicio-cuerpo">';
  if (ft.length) {
    html += '<div class="aviso-inicio-sec">Casos FT: lo primero</div>';
    ft.forEach(x => {
      const sig = resumenCaso(x, hoyLocal()).sigue;
      html += `<button class="aviso-inicio-fila ft" onclick="cerrarAlerta(); switchTab('ft'); abrirFT(${jsArg(x.clave)}, ${jsArg(x.id)})"><div><b>${e(x.codigo)}</b><small>${sig ? e(sig.falta) : 'Sin pasos pendientes'}</small></div>
        ${x.limite ? `<span class="${x.vencido ? 'rojo' : ''}">${x.vencido ? 'Vencido' : `Día ${x.dias}`}</span>` : ''}</button>`;
    });
  }
  if (proximos.length) {
    html += '<div class="aviso-inicio-sec">Retiros</div>';
    proximos.forEach(r => {
      const d = daysUntil(r.fechaRetiro);
      html += `<div class="aviso-inicio-fila"><div><b>${e(r.serie || '—')}</b><small>${e(r.lugar || 'Sin ubicación')} · ${e(r.areaInstalacion || 'CPT MT')}</small></div>
        <span class="${d === 0 ? 'rojo' : d === 1 ? 'ambar' : ''}">${d === 0 ? 'Hoy' : d === 1 ? 'Mañana' : 'en ' + d + ' días'}</span></div>`;
    });
  }
  html += '</div><div class="aviso-inicio-pie"><button class="b b-g" onclick="cerrarAlerta()">Cerrar</button>';
  if (ft.length) html += `<button class="b b-p" onclick="cerrarAlerta(); switchTab('ft')">Ver casos FT</button>`;
  else if (proximos.length) html += '<button class="b b-p" onclick="verRetiros()">Ver retiros</button>';
  return html + '</div></div></div>';
}

export function renderRevisionModal() {
  const eq = state.equipos.find(x => x.id === state.revisionEqId);
  if (!eq) return '';
  const f = state.revisionForm;
  const editando = state.revisionFichaIdx !== null;
  return hoja(editando ? 'Editar envío a revisión' : 'Enviar a revisión', 'closeRevisionModal()', `
    ${campo('Motivo de la entrega', `<input id="rev-motivo" value="${esc(f.motivo)}" oninput="setRevisionField('motivo', this.value)">`)}
    ${campo('¿Qué le pasó al equipo? *', `<textarea id="rev-descripcion" rows="4" placeholder="Ej: No enciende desde el retiro del caso C-001, LED intermitente…" oninput="setRevisionField('descripcion', this.value)">${esc(f.descripcion)}</textarea>`, 'Trae lo último registrado del equipo; puedes corregirlo.')}
    ${campo('Fecha del incidente *', `<input id="rev-fecha" type="date" value="${esc(f.fechaIncidente)}" onchange="setRevisionField('fechaIncidente', this.value)">`)}
    <div class="cft-av azul"><i class="ic ic-info"></i><span>${editando ? 'Se corrigen los datos del memo y de su ficha de mantenimiento. La sede y la condición del equipo no cambian.' : 'Se genera el memo y el equipo queda en Plantel Central, En mantenimiento y con una ficha pendiente.'}</span></div>
    ${pie('doEnvioRevision()', editando ? 'Guardar cambios' : 'Enviar y generar memo', 'closeRevisionModal()')}`, `${esc(eq.serie)} · ${esc(eq.sede || 'Plantel Central')}`);
}

export function renderDanioModal() {
  const r = state.records.find(x => x.id === state.danioId);
  if (!r) return '';
  const f = state.danioForm;
  const condiciones = CONDICIONES.filter(c => c.key === 'fuera' || c.key === 'detalles');
  return hoja(state.danioEditando ? 'Editar memo de equipo dañado' : 'Equipo dañado en campo', 'closeDanioModal()', `
    ${campo('¿Qué le pasó al equipo? *', `<textarea id="danio-descripcion" rows="4" placeholder="Ej: El equipo se recibió golpeado y no enciende…" oninput="setDanioField('descripcion', this.value)">${esc(f.descripcion)}</textarea>`, 'Trae las fallas marcadas al retirarlo; puedes corregirlo.')}
    ${campo('Fecha del daño *', `<input id="danio-fecha" type="date" value="${esc(f.fechaDanio)}" onchange="setDanioField('fechaDanio', this.value)">`)}
    <div class="cft-campo"><span>¿En qué condición queda el equipo?</span>${opciones(condiciones.map(c => [c.key, c.label, `<span style="color:${c.color}">${c.icon}</span> `]), f.condicion, k => `setDanioField('condicion', ${jsArg(k)})`)}</div>
    ${campo('Técnico de Campos y Servicios (opcional)', `<input id="danio-tecnico" value="${esc(f.tecnicoCampos)}" placeholder="Quién reportó o tenía el equipo" oninput="setDanioField('tecnicoCampos', this.value)">`)}
    <div class="cft-av azul"><i class="ic ic-info"></i><span>${state.danioEditando ? 'Se corrige el memo. Si cambias la condición, el equipo también cambia y queda en su historial.' : 'Se genera el memo con firmas de CPT y Campos y Servicios. El equipo queda en Plantel Central con la condición elegida.'}</span></div>
    ${pie('doMemoDanio()', state.danioEditando ? 'Guardar cambios' : 'Generar memo', 'closeDanioModal()')}`, `${esc(r.serie)} · caso ${esc(r.caso)} · Campos y Servicios`);
}
