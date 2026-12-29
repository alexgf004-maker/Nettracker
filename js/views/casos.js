// Precampaña: tabla de casos de una campaña, importación de listados y edición de un caso
import { contarTipos, faltantes, ordenarCasos, SISTEMAS, sistemaDeCodigo } from '../domain/listados.js';
import { MESES } from '../domain/trabajo.js';
import { casosDocumento } from '../domain/documentos.js';
import { marcasRiesgo } from '../domain/riesgo.js';
import { casosRed } from '../actions/historial-red.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, fmtDate, jsArg } from '../utils.js';
import { avisosDelCaso, MARGEN_LIMITE } from './equipo-avisos.js';
import { barraCampana, celdaCaso, circulo, coincideCaso, diaSem, enLinea, resumenCampana, tablaCampana, tiposDeCaso } from './campana-piezas.js';

const esc = s => escapeHtml(s ?? '');
const falta = '<span class="pil man e-ojo">Falta</span>';
const celda = v => (v === undefined || v === null || v === '' ? falta : esc(v));
// Lo que le falta al caso, corto para la lista del celular
const textoFalta = l => (l.length > 1 ? `Faltan ${l.length} datos` : l[0] === 'Coordenadas' ? 'Faltan coordenadas' : `Falta ${l[0] === 'CT/DS' ? l[0] : l[0].toLowerCase()}`);

// Pestaña Casos: los datos de cada caso, el resumen de arriba (filtra al tocarlo) y sus antecedentes
export function renderCasosCampana(c) {
  const casos = ordenarCasos(c.casos); const n = { ...contarTipos(c.casos), todos: c.casos.length }; const tipos = ['CR', 'DA', 'DF'].filter(t => n[t]);
  // Riesgo antes de medir: los que ya tienen antecedentes (el usuario, su transformador o el primario de su alimentador)
  const marcas = marcasRiesgo(c.clave, casosRed(), state.notasRed || {}, MARGEN_LIMITE); const marcados = casos.filter(x => marcas.has(x.id)).length;
  const tipo = tipos.includes(state.casosTipo) ? state.casosTipo : 'todos'; const delTipo = casos.filter(x => tipo === 'todos' || x.tipo === tipo); const g = state.campanas?.[c.clave] || {};
  const FILTROS = { completos: x => !faltantes(x).length && x.programa?.fecha, faltantes: x => faltantes(x).length, sin_fecha: x => !x.programa?.fecha, marcados: x => marcas.has(x.id) };
  const n1 = f => delTipo.filter(FILTROS[f]).length; const filtro = FILTROS[state.casosFiltro] && n1(state.casosFiltro) ? state.casosFiltro : 'todos';
  const visibles = delTipo.filter(x => (FILTROS[filtro]?.(x) ?? true) && coincideCaso(x));
  // Al que le faltan datos y no tiene Fecha cuenta en los dos números; en la barra va con los que faltan datos
  const grupos = [['completos', n1('completos'), n1('completos') === 1 ? 'Completo' : 'Completos', 'dentro'], ['faltantes', n1('faltantes'), 'Faltan datos', 'revisar'],
    ['sin_fecha', n1('sin_fecha'), 'Sin fecha', 'instalar', delTipo.filter(x => FILTROS.sin_fecha(x) && !faltantes(x).length).length], ['marcados', n1('marcados'), 'Antecedentes', 'marca', 0]];
  const importado = state.campanas?.[c.clave]?.importado;
  const ayuda = `<summary><i class="ic ic-ayuda"></i> ¿De dónde salen los datos?</summary><p>El control de puntos completa CT/DS, medidor, alimentador y urbanidad (se busca por código y, si no está, por NC). Las coordenadas salen de la base cargada en la app. Lo que corrijas a mano en un caso no se vuelve a cambiar.${importado ? ` Listados importados el ${fmtDate(importado.fecha)} por ${esc(importado.por)}.` : ''}</p>`;

  const cab = ['Caso', ...(marcados ? ['Antecedentes'] : []), 'NC', 'Dirección', 'CT/DS', 'Medidor', 'Alimentador', 'Urbanidad', 'Fecha'];
  return barraCampana(c, { ayuda, filtros: tipos.length > 1 ? tiposDeCaso(['todos', ...tipos], n, {}, tipo, 'setCasosTipo') : '' })
    + (casos.length ? resumenCampana({ fina: true, grupos, sel: filtro, fn: 'setCasosFiltro', total: delTipo.length, que: `${delTipo.length === 1 ? 'caso' : 'casos'}${tipo === 'todos' ? '' : ` ${tipo}`}` }) : '') + tablaCampana(cab, visibles.map(x => {
    const m = marcas.get(x.id); const sin = faltantes(x); const fecha = x.programa?.fecha;
    const notas = [x.codigo && x.codigoEnte && x.codigo !== x.codigoEnte ? `Ente: ${esc(x.codigoEnte)}` : '', x.crRelacionado ? `Usuario de ${esc(x.crRelacionado)}` : '', x.ncControl ? `<span class="txt-ambar" title="El control de puntos trae este código con otro NC">En el control de puntos: ${esc(x.ncControl)}</span>` : ''];
    return `<tr onclick="abrirCaso(${jsArg(c.clave)}, ${jsArg(x.id)})">${celdaCaso(x, enLinea([x.ct, x.medidor, x.alimentador]), notas, sin.length ? circulo('revisar', 'alerta', 'Faltan datos') : fecha ? circulo('dentro', 'check', 'Datos completos') : circulo('instalar', 'calendario', 'Sin fecha'))}
      ${marcados ? `<td class="abajo marcas ${m ? '' : 'en-pc'}">${(m || []).map(y => `<span class="pil ${y.nivel === 'rojo' ? 'roj' : 'man e-ojo'}" title="${esc(y.detalle)}">${esc(y.texto)}</span>`).join('')}</td>` : ''}
      <td class="en-pc num">${esc(x.nc)}</td><td class="en-pc dir">${esc(x.direccion || x.direccionEnte)}${sin.includes('Coordenadas') ? '<small class="nota txt-ambar">Faltan las coordenadas</small>' : ''}</td>
      <td class="en-pc">${celda(x.ct)}</td><td class="en-pc">${celda(x.medidor)}</td><td class="en-pc">${celda(x.alimentador)}</td><td class="en-pc">${celda(x.urbanidad)}</td>
      <td class="der"><span class="res-av en-cel">${sin.length ? `<span class="pil man e-ojo larga">${textoFalta(sin)}</span>` : ''}${fecha ? `${sin.length ? `<small>Fecha ${esc(fecha)}</small>` : `<b>Fecha ${esc(fecha)}</b><small>${diaSem(g.fechas?.[fecha]?.instalacion) || 'sin día'}</small>`}` : '<small>Sin fecha</small>'}</span><span class="en-pc">${esc(fecha) || '—'}</span></td></tr>`;
  }));
}

// ── IMPORTAR LISTADOS ──

const NIVEL = { MT: 'Media tensión (CR)', BT: 'Baja tensión (CR)', DA: 'Armónicos (DA)', DF: 'Flicker (DF)' };

export function renderImportListados() {
  const imp = state.importListados;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += '<div class="modal-head"><div class="modal-titulo">Importar listados del ente</div><button class="modal-cerrar" onclick="cerrarImportListados()" title="Cerrar">✕</button></div>';
  html += '<div class="page-sub" style="margin-bottom:12px">Sube los listados de MT, BT, armónicos (DA) y flicker (FK); pueden ir todos juntos. Los DA y DF se ligan al CR del mismo usuario y toman su área. Si son de usuarios distintos a los CR (formato 2027), sube también el control de puntos: su nivel de tensión dice si son de MT o BT.</div>';
  html += `<label class="zona-archivo"><i class="ic ic-subir"></i><span>${imp ? 'Agregar más archivos (control de puntos…)' : 'Elegir archivos de Excel'}</span><input type="file" accept=".xlsx,.xls" multiple hidden onchange="leerListadosEnte(this.files)"></label>`;
  if (imp) {
    html += `<div class="section-title" style="margin-top:14px">Archivos <button class="b b-l b-chico" onclick="limpiarImportListados()">Quitar todos</button></div><div class="filas">`;
    imp.archivos.forEach(a => {
      const reglas = [a.obligatorios ? `${a.obligatorios} obligatorios` : '', a.reemplazo ? `${a.reemplazo} de reemplazo` : '', a.aSubir ? `${a.aSubir} a medir` : ''].filter(Boolean).join(' · ');
      html += `<div class="fila"><div class="fila-main"><div class="fila-titulo">${esc(a.nombre)}</div><div class="fila-sub">${a.error ? `<span class="txt-rojo">${esc(a.error)}</span>` : a.control ? `Control de puntos · ${cuantos(a.puntos, 'punto', 'puntos')} (para saber si las DA/DF son de MT o BT)` : `${NIVEL[a.nivel] || 'Tipo no reconocido'} · ${cuantos(a.casos.length, 'caso', 'casos')}${reglas ? ` · ${reglas}` : ''}`}</div></div></div>`;
    });
    html += '</div>';
    if (imp.campanas.length) {
      html += '<div class="section-title">Se va a guardar</div><div class="filas">';
      imp.campanas.forEach(c => {
        const n = contarTipos(c.casos);
        const existe = state.campanas?.[c.clave]?.casos;
        html += `<div class="fila"><div class="fila-main"><div class="fila-titulo">${MESES[c.mes - 1]} ${c.anio} · ${c.area}</div>
          <div class="fila-sub">${['CR', 'DA', 'DF'].filter(t => n[t]).map(t => `${n[t]} ${t}`).join(' · ')}</div>
          ${existe ? '<div class="fila-plazo"><span class="tag tag-amarillo e-ojo">Ya existe</span> Se actualizan los datos del ente sin tocar lo que ya completaron o corrigieron</div>' : ''}</div></div>`;
      });
      html += '</div>';
    }
    if (imp.avisos.length) html += `<div class="aviso aviso-amarillo avisos-lista"><i class="ic ic-alerta"></i><div>${imp.avisos.map(esc).join('<br>')}</div></div>`;
    html += `<button class="btn btn-primary" style="margin-top:14px" ${imp.campanas.length ? '' : 'disabled'} onclick="guardarImportListados()">Guardar campañas</button>`;
  }
  html += '<button class="btn btn-secondary" onclick="cerrarImportListados()">Cancelar</button>';
  return html + '</div></div>';
}

// ── EDITAR UN CASO ──

export function renderCasoModal() {
  const { clave, id } = state.casoEdit;
  const caso = state.campanas?.[clave]?.casos?.[id] || {};
  const f = state.casoForm;
  const campo = (k, label, extra = '') => `<div class="field"><label>${label}</label><input id="caso-${k}" value="${esc(f[k])}" oninput="setCasoField(${jsArg(k)}, this.value)" ${extra}></div>`;
  const sistema = sistemaDeCodigo(f.codigo);
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo mono">${esc(f.codigo)}</div><div class="page-sub">NC ${esc(caso.nc)}${caso.ncControl ? ' · en el control de puntos: ' + esc(caso.ncControl) : ''}${caso.crRelacionado ? ' · usuario de ' + esc(caso.crRelacionado) : ''}${caso.codigoEnte && caso.codigoEnte !== f.codigo ? ' · el ente lo envió como ' + esc(caso.codigoEnte) : ''}</div></div><button class="modal-cerrar" onclick="cerrarCaso()" title="Cerrar">✕</button></div>`;
  html += avisosDelCaso(clave, id);
  if (sistema) {
    html += `<div class="field"><label>Tipo de sistema verificado en campo</label><div class="segmento segmento-ancho">${Object.entries(SISTEMAS).map(([k, label]) => `<button class="${Number(k) === sistema ? 'active' : ''}" onclick="setCasoSistema(${k})">${label}</button>`).join('')}</div></div>`;
  }
  html += campo('nombre', 'Nombre');
  html += campo('direccion', 'Dirección');
  html += '<div class="row">' + campo('ct', 'CT/DS') + campo('medidor', 'Medidor') + '</div>';
  html += '<div class="row">' + campo('alimentador', 'Alimentador', 'placeholder="AL091-23000"') + `<div class="field"><label>Urbanidad</label><select onchange="setCasoField('urbanidad', this.value)"><option value="">—</option>${['U', 'R'].map(u => `<option value="${u}" ${f.urbanidad === u ? 'selected' : ''}>${u === 'U' ? 'U (urbano)' : 'R (rural)'}</option>`).join('')}</select></div></div>`;
  html += '<div class="row">' + campo('lat', 'Latitud', 'inputmode="decimal"') + campo('lng', 'Longitud', 'inputmode="decimal"') + '</div>';
  html += campo('tipoInstalacion', 'Tipo de instalación (control de puntos)');
  html += '<button class="btn btn-primary" onclick="guardarCaso()">Guardar cambios</button>';
  html += '<button class="btn btn-secondary" onclick="cerrarCaso()">Cancelar</button>';
  return html + '</div></div>';
}

// ── SEGUIMIENTO DE LA PRECAMPAÑA ──

// Pasos: los automáticos se cumplen solos; los manuales se marcan con quién y cuándo
export const PASOS_PRECAMPANA = [
  ['listados', 'Listados del ente importados', 'auto'],
  ['datos', 'Datos completos (CT/DS, medidor, alimentador, coordenadas)', 'auto'],
  ['cartas', 'Cartas generadas', 'auto'],
  ['firma', 'Firma de las cartas solicitada por correo', 'manual'],
  ['firmadas', 'Cartas firmadas recibidas', 'manual'],
  ['hojas', 'Hojas de inspección generadas', 'auto'],
  ['contratista', 'Cartas y hojas entregadas al contratista', 'manual'],
  ['evidencias', 'Hojas llenas y fotos recibidas del contratista', 'manual'],
];

// Cuántos pasos de la precampaña están listos
export function avancePrecampana(c) {
  const g = state.campanas?.[c.clave] || {};
  const p = g.precampana || {};
  const conFaltantes = c.casos.filter(x => faltantes(x).length).length;
  const auto = {
    listados: g.importado ? `${fmtDate(g.importado.fecha)} · ${esc(g.importado.por)}` : null,
    datos: c.casos.length && !conFaltantes ? 'Todos los casos tienen sus datos' : null,
  };
  const hechos = PASOS_PRECAMPANA.filter(([k]) => auto[k] || p[k]).length;
  return { hechos, total: PASOS_PRECAMPANA.length, auto, marcados: p, conFaltantes };
}

export function renderPrecampana(c) {
  const { hechos, total, auto, marcados: p, conFaltantes } = avancePrecampana(c);
  const actual = PASOS_PRECAMPANA.findIndex(([k]) => !(auto[k] || p[k]));
  let html = barraCampana(c, { izq: '<button class="camp-b camp-izq" onclick="abrirConfigCartas()"><i class="ic ic-ajustes"></i> Datos de las cartas</button>' }) + '<div class="bloque">';
  html += `<div class="bloque-head"><div class="bloque-titulo">Pasos de la precampaña <span class="cuenta">${hechos} de ${total}</span></div></div>`;
  html += `<div class="meta ${hechos === total ? 'ok' : ''}"><div class="meta-tx">${hechos === total ? 'Precampaña completa' : `Sigue: ${PASOS_PRECAMPANA[actual][1]}`}</div><div class="meta-barra"><i style="width:${Math.round(hechos * 100 / total)}%"></i></div><div class="meta-num">${Math.round(hechos * 100 / total)}<small> %</small></div></div>`;
  html += '<div class="tl pasos">';
  PASOS_PRECAMPANA.forEach(([k, label, tipo], i) => {
    const hecho = p[k] || null;
    const listo = auto[k] || hecho;
    let detalle = auto[k] || (hecho ? `${fmtDate(hecho.fecha)} · ${esc(hecho.por)}${hecho.total ? ` · ${cuantos(hecho.total, 'caso', 'casos')}` : ''}` : '');
    let claseDetalle = '';
    if (k === 'datos' && !listo) { detalle = `${conFaltantes} ${conFaltantes === 1 ? 'caso' : 'casos'} con datos faltantes`; claseDetalle = 'falta-tx'; }
    let accion = '';
    if (k === 'datos' && !listo) accion = '<button class="b b-g" onclick="setCampanaVista(\'casos\')"><i class="ic ic-usuarios"></i> Ver casos</button>';
    if (tipo === 'manual') accion = hecho ? `<button class="b b-l" onclick="desmarcarPaso(${jsArg(c.clave)}, ${jsArg(k)})">Deshacer</button>` : `<button class="b ${i === actual ? 'b-p' : 'b-g'}" onclick="marcarPaso(${jsArg(c.clave)}, ${jsArg(k)})"><i class="ic ic-check"></i> Marcar</button>`;
    if (k === 'cartas') accion = `<button class="b ${hecho || i !== actual ? 'b-g' : 'b-p'}" onclick="abrirDocumentos(${jsArg(c.clave)}, 'cartas')"><i class="ic ic-correo"></i> ${hecho ? 'Generar de nuevo' : 'Generar cartas'}</button>`;
    if (k === 'hojas') accion = `<button class="b ${hecho || i !== actual ? 'b-g' : 'b-p'}" onclick="abrirDocumentos(${jsArg(c.clave)}, 'hojas')"><i class="ic ic-archivo"></i> ${hecho ? 'Generar de nuevo' : 'Generar hojas'}</button>`;
    html += `<div class="tl-paso paso ${listo ? 'listo paso-listo' : ''} ${i === actual ? 'actual' : ''}"><div class="tl-num">${listo ? '<i class="ic ic-check"></i>' : i + 1}</div>
      <div class="tl-cuerpo"><div class="tl-tx paso-texto"><b>${label}</b>${detalle ? `<small class="${claseDetalle}">${detalle}</small>` : ''}</div>${accion}</div></div>`;
  });
  html += '</div>';
  return html + '</div>';
}

// ── GENERAR CARTAS U HOJAS ──

export function renderDocsModal() {
  const { clave, tipo, fecha } = state.docsModal;
  const g = state.campanas?.[clave] || {};
  const casos = ordenarCasos(casosDocumento(g, fecha));
  const f = state.docsForm;
  const incluidos = casos.filter(c => !f.excluidos[c.id]).length;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div class="modal-titulo">${tipo === 'cartas' ? 'Generar cartas' : 'Generar hojas de inspección'}${fecha ? ` · Fecha ${esc(fecha)}` : ''}</div><button class="modal-cerrar" onclick="cerrarDocumentos()" title="Cerrar">✕</button></div>`;
  if (tipo === 'cartas') {
    html += `<div class="field"><label>Fecha de la carta</label><input type="date" value="${esc(f.fecha)}" onchange="setDocsField('fecha', this.value)"></div>`;
    html += `<div class="field"><label>Visita de instalación (completa la frase "realizar la visita para la instalación del mismo …")</label><input value="${esc(f.periodo)}" oninput="setDocsField('periodo', this.value)"></div>`;
  }
  html += `<div class="field"><label>Casos (${incluidos} de ${casos.length})</label>
    <div class="fila-plazo" style="margin:0 0 6px"><button class="btn-link" onclick="excluirTodos(false)">Todos</button><button class="btn-link" onclick="excluirTodos(true)">Ninguno</button></div>
    <div class="lista-casos">${casos.map(c => `<label class="caso-check"><input type="checkbox" ${f.excluidos[c.id] ? '' : 'checked'} onchange="toggleExcluirCaso(${jsArg(c.id)})"><span class="mono">${esc(c.codigo || c.codigoEnte)}</span><span>${esc(c.nombre)}</span>${faltantes(c).length && tipo === 'hojas' ? '<span class="falta">Faltan datos</span>' : ''}</label>`).join('')}</div></div>`;
  html += `<button class="btn btn-primary" onclick="generarDocumentos()">${tipo === 'cartas' ? 'Generar' : 'Generar'} ${incluidos} ${tipo === 'cartas' ? (incluidos === 1 ? 'carta' : 'cartas') : (incluidos === 1 ? 'hoja' : 'hojas')}</button>`;
  html += '<button class="btn btn-secondary" onclick="cerrarDocumentos()">Cancelar</button>';
  return html + '</div></div>';
}

// ── DATOS DE LAS CARTAS ──

export function renderConfigCartas() {
  const f = state.configCartasForm;
  const campo = (k, label, ph = '') => `<div class="field"><label>${label}</label><input id="cfg-${k}" value="${esc(f[k])}" placeholder="${esc(ph)}" oninput="setConfigCartasField(${jsArg(k)}, this.value)"></div>`;
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += '<div class="modal-head"><div class="modal-titulo">Datos de las cartas</div><button class="modal-cerrar" onclick="cerrarConfigCartas()" title="Cerrar">✕</button></div>';
  html += '<div class="page-sub" style="margin-bottom:12px">Se usan en todas las cartas. Se guardan en la base de datos de la app, no en el código.</div>';
  html += campo('firmante', 'Nombre de quien firma *') + campo('cargo', 'Cargo');
  html += '<div class="row">' + campo('telefono', 'Teléfono de contacto') + campo('email', 'Correo de contacto') + '</div>';
  html += campo('contratista', 'Empresa contratista', 'Nombre como aparece en la carta');
  html += '<div class="row">' + campo('distribuidora', 'Distribuidora') + campo('ciudad', 'Ciudad (Extendida en …)') + '</div>';
  html += campo('acuerdo', 'Acuerdo de la DGEHM') + campo('pie', 'Pie de página', 'Dirección y teléfonos de la empresa');
  html += `<div class="field"><label>Logo</label><div class="logo-config">${f.logo ? `<img src="${esc(f.logo)}" alt="Logo"><button class="btn-link" onclick="quitarLogo()">Quitar</button>` : '<span class="page-sub">Sin logo: se muestra el nombre de la distribuidora</span>'}
    <label class="btn-accion"><i class="ic ic-subir"></i> ${f.logo ? 'Cambiar' : 'Subir imagen'}<input type="file" accept="image/*" hidden onchange="cargarLogo(this.files)"></label></div></div>`;
  html += '<div class="section-title" style="margin-top:12px">Informes de calidad de MT</div>';
  html += campo('revisor', 'Revisado por', 'Nombre que va en la portada del informe');
  html += `<div class="field"><label>Foto de la portada</label><div class="logo-config">${f.portada ? `<img src="${esc(f.portada)}" alt="Foto de portada"><button class="btn-link" onclick="quitarPortada()">Quitar</button>` : '<span class="page-sub">Sin foto: la portada empieza con el logo</span>'}
    <label class="btn-accion"><i class="ic ic-subir"></i> ${f.portada ? 'Cambiar' : 'Subir imagen'}<input type="file" accept="image/*" hidden onchange="cargarPortada(this.files)"></label></div></div>`;
  html += '<button class="btn btn-primary" onclick="guardarConfigCartas()">Guardar</button>';
  html += '<button class="btn btn-secondary" onclick="cerrarConfigCartas()">Cancelar</button>';
  return html + '</div></div>';
}
