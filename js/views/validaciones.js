// Pestaña Validaciones de TAP: campañas de validación, sus usuarios y el cálculo del TAP estimado
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { heroSeccion } from './componentes.js';

const esc = s => escapeHtml(s ?? '');
const TIPOS = { monofasico: 'Monofásico', bifasico: 'Bifásico', trifasico: 'Trifásico' };
const barra = pct => `<div class="cft-regla val-barra"><i class="${pct === 100 ? 'ok' : ''}" style="width:${pct}%"></i></div>`;
const avance = v => { const u = v.usuarios || []; const n = u.filter(x => x.estado === 'validado').length; return { n, total: u.length, pct: u.length ? Math.round(n / u.length * 100) : 0 }; };

export function renderValidaciones() {
  const camp = state.validaciones.find(v => v.id === state.valCampanaId);
  if (state.valView === 'form' && state.valUsuarioIdx !== null && camp?.usuarios?.[state.valUsuarioIdx]) return formulario(camp, camp.usuarios[state.valUsuarioIdx]);
  if (state.valView !== 'lista' && camp) { state.valView = 'detalle'; return detalle(camp); }
  state.valView = 'lista';
  return lista();
}

function lista() {
  const usuarios = state.validaciones.flatMap(v => v.usuarios || []);
  const porValidar = usuarios.filter(u => u.estado !== 'validado').length;
  let html = '<div class="content cft val">';
  html += heroSeccion({
    titulo: 'Validaciones de TAP', sub: 'Posición del TAP de los transformadores, comprobada en campo',
    kpis: [{ v: state.validaciones.length, l: 'Campañas' }, { v: usuarios.length - porValidar, l: 'Validados' }, { v: porValidar, l: 'Por validar' }],
  });
  html += '<div class="sec-acc"><button class="b b-p" onclick="abrirNuevaValidacion()"><i class="ic ic-plus"></i> Nueva campaña</button></div>';
  if (!state.validaciones.length) html += '<div class="empty"><i class="empty-icon ic ic-validacion"></i><div class="empty-text">No hay campañas de validación. Sube el listado de usuarios a validar para crear la primera.</div></div>';
  html += '<div class="val-lista">' + state.validaciones.map(v => {
    const a = avance(v);
    return `<button class="eqf-caja val-camp" data-id="${esc(v.id)}" onclick="abrirCampana(this.dataset.id)"><span class="eqf-t">${esc(v.nombre)}<span class="pil ${a.pct === 100 ? 'dis' : 'cam'}">${a.n} de ${a.total}</span></span>
      ${barra(a.pct)}<small>${fmtDate(v.fecha)} · ${v.campana ? 'De la campaña: el TAP pasa solo al multiplicador' : TIPOS[v.tipo] || 'Desde Excel'}</small></button>`;
  }).join('') + '</div>';
  if (state.showValImport) html += nuevaCampana();
  return html + '</div>';
}

function nuevaCampana() {
  const n = state.valImportData.length;
  return `<div class="modal-overlay"><div class="modal hoja cft"><div class="modal-head"><div class="modal-titulo">Nueva campaña de validación</div><button class="modal-cerrar" onclick="cerrarValImport()" title="Cerrar">✕</button></div>
    <div class="cft-form"><label class="cft-campo"><span>Nombre de la campaña</span><input id="val-nombre" type="text" placeholder="Ej: Campaña Abril 2026"></label>
    <div class="cft-campo"><span>Excel con los usuarios a validar</span><label class="zona-archivo"><i class="ic ic-subir"></i><span>${n ? 'Elegir otro archivo' : 'Elegir archivo de Excel'}</span><input type="file" accept=".xlsx,.xls" onchange="procesarExcelVal(this)" hidden></label></div>
    ${n ? `<div class="cft-av verde"><i class="ic ic-check"></i><span>${cuantos(n, 'usuario cargado', 'usuarios cargados')}</span></div>` : ''}
    <button class="inst-prim" ${n ? '' : 'disabled'} onclick="confirmarNuevaValidacion()">Crear campaña</button><button class="inst-prim sec" onclick="cerrarValImport()">Cancelar</button></div></div></div>`;
}

function detalle(camp) {
  const a = avance(camp);
  let html = `<div class="content cft val"><button class="eqf-link val-volver" onclick="setValView('lista')"><i class="ic ic-chevron-left"></i> Validaciones</button>`;
  html += `<div class="cft-tit"><h1>${esc(camp.nombre)}</h1></div>
    <div class="eqf-caja"><div class="eqf-t">${a.n} de ${a.total} validados<span>${a.pct} %</span></div>${barra(a.pct)}
    ${a.n ? '<button class="inst-prim sec val-exportar" data-id="${esc(camp.id)}" onclick="exportarValidaciones(this)"><i class="ic ic-excel"></i> Exportar Excel</button>' : ''}</div>`;
  html += '<div class="eqf-caja val-usuarios">' + (camp.usuarios || []).map((u, i) => {
    const ok = u.estado === 'validado';
    return `<button class="exp-punto-main" data-idx="${i}" onclick="abrirFormVal(this.dataset.idx)"><span><b>${esc(u.siget) || 'Sin código'}</b><small>${esc(u.nombre) || 'Sin nombre'}</small><small>${esc(u.ct) || 'Sin CT'} · medidor ${esc(u.medidor) || '—'}</small>
      ${ok ? `<small>${u.resultado?.tap ? `<b>TAP ${esc(u.resultado.tap)} · ${esc(u.resultado.multiplicador)}</b> ` : ''}${u.fechaValidacion ? fmtDate(u.fechaValidacion) : ''}${u.validadoPor ? ' · ' + esc(u.validadoPor) : ''}</small>` : ''}</span>
      <span class="pil ${ok ? 'dis' : 'man'}">${ok ? 'Validado' : 'Pendiente'}</span><i class="ic ic-chevron-right"></i></button>`;
  }).join('') + '</div>';
  return html + '</div>';
}

// Un solo formulario para los tres tipos: cambian los voltajes que se ofrecen y cuántas lecturas se piden
const FASES = { monofasico: [['', 'Lectura instantánea (V)']], bifasico: [['1', 'Lectura Vab (V)'], ['2', 'Lectura Vbc (V)']], trifasico: [['1', 'Lectura Vab (V)'], ['2', 'Lectura Vbc (V)'], ['3', 'Lectura Vca (V)']] };
const PRIMARIOS = { monofasico: [13200, 7620, 2400], bifasico: [13200, 7620, 2400], trifasico: [23000, 13200, 4160] };
const SECUNDARIOS = { monofasico: [120, 208, 240, 480], bifasico: [208, 240, 480], trifasico: [208, 240, 480] };
const volt = v => `${v.toLocaleString('en-US')} V`;

function formulario(camp, u) {
  const tipo = state.valTipoUsuario; const f = state.valForm;
  const campo = (label, control, clase = '') => `<label class="cft-campo ${clase}"><span>${label}</span>${control}</label>`;
  const opciones = (lista, sel, vacio) => `<option value="">${vacio}</option>` + lista.map(v => `<option value="${v}" ${Number(sel) === v ? 'selected' : ''}>${volt(v)}</option>`).join('');
  // Un voltaje guardado que no está en la lista se muestra como "Otro" con su valor
  const secundario = (id, k) => {
    const otro = f[k] === 'otro' || (f[k] && !SECUNDARIOS[tipo].includes(Number(f[k])));
    const valor = f[k + 'Otro'] || (otro && f[k] !== 'otro' ? f[k] : '');
    return `<div class="cft-campo"><span>Voltaje secundario</span><select id="${id}" aria-label="Voltaje secundario" onchange="valVSOtro(this)">${opciones(SECUNDARIOS[tipo], f[k], 'Elegir…')}<option value="otro" ${otro ? 'selected' : ''}>Otro…</option></select>
      <input id="${id}-otro" class="val-otro" type="number" step="0.1" placeholder="Voltaje en V" aria-label="Otro voltaje" oninput="valVSOtroVal(this)" value="${esc(valor)}" style="${otro ? '' : 'display:none'}"></div>`;
  };
  const lecturas = (de, ej) => FASES[tipo].map(([n, label]) => campo(label, `<input id="vf-${de}-lec${n}" type="number" step="0.1" inputmode="decimal" placeholder="Ej: ${ej}" value="${esc(f[`${de}Lec${n}`])}">`)).join('');
  const datos = [['NC', u.nc], ['CT/DS', u.ct], ['Medidor', u.medidor], ['Alimentador', u.alimentador]];

  let html = `<div class="content cft val val-form"><button class="eqf-link val-volver" onclick="setValView('detalle')"><i class="ic ic-chevron-left"></i> ${esc(camp.nombre)}</button>
    <div class="cft-tit"><h1>Validación de TAP</h1><p>${esc(u.siget) || 'Sin código'} · ${esc(u.nombre) || 'Sin nombre'}</p></div>
    <div class="eqf-caja"><div class="pra-datos">${datos.map(([k, v]) => `<div><small>${k}</small><b>${esc(v) || '—'}</b></div>`).join('')}</div>${u.direccion ? `<small class="val-dir">${esc(u.direccion)}</small>` : ''}</div>
    <div class="cft-tabs" role="group" aria-label="Tipo de conexión">${Object.entries(TIPOS).map(([k, t]) => `<button class="${tipo === k ? 'on' : ''}" aria-pressed="${tipo === k}" onclick="setValTipoUsuario(${jsArg(k)})">${t}</button>`).join('')}</div>`;
  html += `<div class="val-dos"><div class="eqf-caja"><div class="eqf-t">Transformador de referencia</div><div class="cft-par">
      ${campo('CT/DS', `<input id="vf-ref-ct" type="text" placeholder="Ej: DS110465" value="${esc(f.refCt)}">`)}${campo('Medidor', `<input id="vf-ref-med" type="text" value="${esc(f.refMed)}">`)}
      ${campo('Voltaje primario', `<select id="vf-ref-vp">${opciones(PRIMARIOS[tipo], f.refVP, 'Elegir…')}</select>`)}${secundario('vf-ref-vs', 'refVS')}
      ${lecturas('ref', 236)}${campo('TAP visible', `<select id="vf-ref-tap"><option value="">Elegir…</option>${[1, 2, 3, 4, 5].map(t => `<option value="${t}" ${Number(f.refTap) === t ? 'selected' : ''}>TAP ${t}</option>`).join('')}</select>`)}</div></div>
    <div class="eqf-caja"><div class="eqf-t">Transformador del usuario (con tapón)</div><div class="cft-par">
      ${campo('Voltaje primario', `<select id="vf-cp-vp" onchange="${tipo === 'trifasico' ? 'autoFillTapsTri()' : 'autoFillTaps()'}">${opciones(PRIMARIOS[tipo], f.cpVP, 'Elegir…')}</select>`)}${secundario('vf-cp-vs', 'cpVS')}
      ${lecturas('cp', 247)}${campo(`TAP de la placa${tipo === 'trifasico' ? ' (valores ×√3)' : ''}, separados por coma`, `<input id="vf-taps" type="text" placeholder="Se llenan al elegir el voltaje primario" value="${esc(f.taps)}">`, 'val-ancho')}</div></div></div>`;
  html += `<button class="inst-prim ${f.resultado ? 'sec' : ''}" onclick="calcularValidacion()">${f.resultado ? 'Calcular de nuevo' : 'Calcular TAP estimado'}</button>`;
  if (f.resultado) {
    const r = f.resultado;
    html += `<div class="eqf-caja val-res"><div class="val-res-n"><div><small>TAP estimado</small><b>TAP ${esc(r.tap)}</b></div><div><small>Multiplicador</small><b>${esc(r.multiplicador)}</b></div></div>
      <p class="cft-nota">${r.primarioProyectado ? `Primario proyectado ${r.primarioProyectado.toFixed(1)} V · ` : ''}relación calculada ${r.relacionCalc.toFixed(4)}</p>
      <button class="inst-prim" onclick="guardarValidacion()">Guardar validación</button></div>`;
  }
  return html + '</div>';
}
