// Pestaña Instalaciones (rediseño elegido por el equipo, "agenda de retiros"): qué hay que ir a retirar y cuándo
import { SEDES } from '../config.js';
import { descargable } from '../actions/descargas.js';
import { agendaRetiros, areaDe, delArea } from '../domain/agenda.js';
import { diasEntre, hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { calcSt, escapeHtml, fmtDate, jsArg, tonoArea } from '../utils.js';
import { renderDetalleInstalacion } from './detalle-instalacion.js';
import { avisoClaseAHTML } from './clase-a.js';
import { avisoRemedicionHTML } from './ft.js';

const texto = s => escapeHtml(s ?? '');
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dia = f => new Date(`${f}T12:00:00`).getDay();
const num = f => Number(f.slice(8, 10));
const mes = f => MESES[Number(f.slice(5, 7)) - 1];

// Datos para la planilla de instalación y retiro: si el código está en la base se completan solos (y se pueden
// corregir); si no, son opcionales: se marcan "Generar planilla" y se escriben a mano
function seccionPlanilla(f) {
  const p = f.planilla || {};
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  let html = '<div class="form-section inst-planilla"><div class="inst-lab">Planilla de instalación y retiro</div>';
  if (f.planillaOrigen) html += `<div class="aviso aviso-verde" style="margin-bottom:10px"><i class="ic ic-check"></i> ${esc(f.caso)} está en la base (${esc(f.planillaOrigen)}): los datos se completaron solos. Revísalos y corrige si hace falta.</div>`;
  else html += `<label class="check-planilla"><input type="checkbox" ${f.conPlanilla ? 'checked' : ''} onchange="setField('conPlanilla', this.checked)"> Generar planilla para esta instalación<small>El código no está en la base: marca si quieres la planilla y llena los datos del usuario.</small></label>`;
  if (f.conPlanilla) {
    const campo = (k, label, ph = '') => `<div class="field"><label>${label}</label><input value="${esc(p[k])}" placeholder="${ph}" oninput="setPlanillaCampo(${jsArg(k)}, this.value)"></div>`;
    html += campo('nombre', 'Nombre del usuario') + '<div class="row">' + campo('nc', 'ID Usuario (NC)') + campo('medidor', 'Código del medidor') + '</div>';
    html += campo('direccion', 'Dirección') + campo('centro', 'Centro MT/BT ó Corte', 'CT o DS');
    html += `<div class="field"><label>Tipo de instalación</label><div class="segmento segmento-ancho">${[['M', 'Monofásico'], ['M2', 'Bifásico'], ['T', 'Trifásico']].map(([k, l]) => `<button type="button" class="${p.tipo === k ? 'active' : ''}" onclick="setPlanillaCampo('tipo', ${jsArg(p.tipo === k ? '' : k)})">${l}</button>`).join('')}</div></div>`;
    html += `<div class="field"><label>Tensión de servicio (V)</label><input inputmode="decimal" placeholder="Ej. 120/240" value="${esc(f.tensionServicio)}" oninput="setField('tensionServicio', this.value)"></div>`;
  }
  return html + '</div>';
}


// 16/9, o 16/9/25 si no es de este año
const fechaCorta = (f, hoy) => (f ? `${num(f)}/${Number(f.slice(5, 7))}${f.slice(0, 4) === hoy.slice(0, 4) ? '' : `/${f.slice(2, 4)}`}` : '');
// Cuadro con el día: el nombre del día, o el mes si no es el de hoy
function cuadroDia(f, hoy, color = '') {
  if (!f) return '<span class="ag-dia"><b>—</b></span>';
  return `<span class="ag-dia ${color}">${f.slice(0, 7) === hoy.slice(0, 7) ? DIAS[dia(f)] : mes(f)}<b>${num(f)}</b></span>`;
}

// Quién la instaló: en Todas siempre; en MT y BT, solo si fue Campos y Servicios (para saber a quién le toca el retiro)
function quienInstalo(r) {
  const campos = areaDe(r) === 'Campos y Servicios';
  if (state.instTab === 'campos' || (state.instTab !== 'todas' && !campos)) return '';
  return `<span class="eq-area ${tonoArea(areaDe(r))}" title="Instaló ${texto(areaDe(r))}">${campos ? 'C y S' : texto(areaDe(r).replace('CPT ', ''))}</span>`;
}

function fila(r, k, hoy) {
  const ret = String(r.fechaRetiro || '').slice(0, 10);
  const color = ['tarde', 'hoy'].includes(k) ? 'roj' : calcSt(r) === 'PROXIMO' ? 'man' : '';
  const izq = k === 'descargar' ? '<span class="eq-ico man"><i class="ic ic-descargar"></i></span>' : k === 'terminada' ? '<span class="eq-ico gris"><i class="ic ic-check"></i></span>'
    : k === 'programada' ? cuadroDia(r.fechaInstalacion, hoy, 'pre') : cuadroDia(ret, hoy, color);
  const tarde = k === 'tarde' ? -diasEntre(hoy, ret) : 0;
  const der = ['descargar', 'terminada'].includes(k) ? `<small>${fechaCorta(String(r.fechaRetiroReal || r.fechaRetiro || ''), hoy)}</small>` : '';
  const boton = ['tarde', 'hoy'].includes(k) ? ['openRetiroModal', 'Retirar'] : k === 'descargar' ? ['openDescargaModal', 'Descargar'] : null;
  return `<div class="ag-fila ${state.view === 'detalle' && state.editId === r.id ? 'sel' : ''}"><button class="ag-abrir" onclick="openDetail(${jsArg(r.id)})">${izq}
      <span class="eq-item-main"><span class="eq-item-top"><b>${texto(r.lugar || 'Sin lugar anotado')}</b>${quienInstalo(r)}</span>
      <span class="eq-item-sub">${texto([r.caso, r.serie].filter(Boolean).join(' · '))}${tarde ? `<em class="mal">${tarde} ${tarde === 1 ? 'día' : 'días'} de atraso</em>` : ''}</span></span>${der ? `<span class="eq-item-tags">${der}</span>` : ''}</button>
    ${boton ? `<button class="ag-boton" onclick="${boton[0]}(${jsArg(r.id)})">${boton[1]}</button>` : ''}</div>`;
}

function cabecera(tira, enCampo, hoy) {
  const areas = [['cpt_mt', 'MT', 'Las de CPT MT, también las que instaló Campos y Servicios'], ['cpt_bt', 'BT', 'Las de CPT BT, también las que instaló Campos y Servicios'], ['campos', 'C y S', 'Las que instaló Campos y Servicios'], ['todas', 'Todas', 'Todas las áreas']];
  const campos = state.instTab === 'campos' ? `<div class="ag-para">Instalado para ${[['TODOS', 'las dos áreas'], ['CPT MT', 'MT'], ['CPT BT', 'BT']].map(([k, l]) => `<button class="${state.camposFiltro === k ? 'on' : ''}" onclick="setCamposFiltro(${jsArg(k)})">${l}</button>`).join('')}</div>` : '';
  return `<div class="hero banda con-n eqp-hero ag-hero"><div class="eqp-hero-t"><h1>Retiros <small>${enCampo} en campo</small></h1>
      <div class="segmento area-sel" role="group" aria-label="Área">${areas.map(([k, l, t]) => `<button class="${state.instTab === k ? 'active' : ''}" aria-pressed="${state.instTab === k}" title="${t}" onclick="setInstTab('${k}')">${l}</button>`).join('')}</div></div>${campos}
    <div class="cab-n"><div class="ag-tira">${tira.map(({ k, n }) => {
      const nombre = k === 'tarde' ? 'tarde' : k === 'luego' ? 'luego' : k === hoy ? 'hoy' : `${DIAS[dia(k)]} ${num(k)}`;
      const largo = k === 'tarde' ? 'Retiros atrasados' : k === 'luego' ? 'Retiros después' : `Retiros del ${DIAS_L[dia(k)]} ${num(k)}`;
      return `<button class="${k === 'tarde' && n ? 'tarde' : ''} ${n ? '' : 'cero'} ${state.instDia === k ? 'on' : ''}" aria-pressed="${state.instDia === k}" aria-label="${largo}: ${n}" onclick="setInstDia('${k}')"><span>${nombre}</span><b>${n}</b></button>`; }).join('')}</div></div></div>`;
}

function agenda() {
  const hoy = hoyLocal(); const regs = delArea(state.records, state.instTab, state.camposFiltro);
  const { tira, grupos, terminadas, enCampo } = agendaRetiros(regs, hoy, { dia: state.instDia, busqueda: state.search });
  const TIT = { tarde: ['Atrasados', 'ya debían retirarse'], hoy: ['Hoy', `${DIAS_L[dia(hoy)]} ${num(hoy)}`], semana: ['Esta semana', ''], proxima: ['Próxima semana', ''], despues: ['Más adelante', ''], sinFecha: ['Sin fecha de retiro', 'edítalos para ponerla'], descargar: ['Falta descargar', 'ya se retiraron'], programada: ['Por instalar', 'programadas'] };
  const grupo = g => { const [t, sub] = TIT[g.k]; return `<section class="ag-grupo ${g.k}"><h3>${t} <small>${g.k === 'semana' ? `hasta el domingo ${num(g.hasta)}` : sub || `${g.items.length} ${g.items.length === 1 ? 'retiro' : 'retiros'}`}</small></h3><div class="ag-caja">${g.items.map(r => fila(r, g.k, hoy)).join('')}</div></section>`; };
  // Descargas en bloque: los equipos de la lista que se ven y se pueden descargar
  state.instDescargables = grupos.flatMap(g => g.items).filter(descargable).map(r => r.id);
  const visibles = state.search ? terminadas.slice(0, Math.max(20, state.instTerminadas)) : terminadas.slice(0, state.instTerminadas);
  const cierre = terminadas.length ? `<section class="ag-grupo terminada"><h3>Terminadas <small>${terminadas.length}</small></h3>
    ${visibles.length ? `<div class="ag-caja">${visibles.map(r => fila(r, 'terminada', hoy)).join('')}</div>` : ''}
    ${visibles.length < terminadas.length ? `<button class="eqf-mas" onclick="verTerminadas()">${visibles.length ? `Ver más (quedan ${terminadas.length - visibles.length})` : 'Ver las últimas'}</button>` : ''}</section>` : '';
  const una = ['tarde', 'hoy', 'semana', 'sinFecha']; const col1 = grupos.filter(g => una.includes(g.k)).map(grupo).join(''); const col2 = grupos.filter(g => !una.includes(g.k)).map(grupo).join('') + cierre;
  let cuerpo = `<div class="eqp-grupos ${col1 && col2 ? '' : 'una'}">${col1 ? `<div>${col1}</div>` : ''}${col2 ? `<div>${col2}</div>` : ''}</div>`;
  if (!grupos.length && !terminadas.length) {
    const vacio = !state.records.length ? 'Todavía no hay instalaciones. Registra la primera con Instalar.' : state.search ? 'Ninguna instalación coincide con la búsqueda.' : state.instDia ? 'No hay retiros en ese día.' : 'No hay instalaciones de esta área.';
    cuerpo = `<div class="empty"><div class="empty-icon"><i class=ic-antena></i></div><div class="empty-text">${vacio}</div></div>`;
  }
  return [cabecera(tira, enCampo, hoy), `<div class="inv-buscar"><label class="eqp-busca"><i class="ic ic-buscar"></i><input class="search-input" placeholder="Serie, caso o lugar" aria-label="Buscar instalación" value="${texto(state.search)}" oninput="setSearch(this.value)" ${state.search ? 'data-active="true"' : ''}></label>
      <div class="eqp-reg"><button class="b b-p" onclick="newInstall()"><i class="ic ic-plus"></i> Instalar</button></div></div>
    ${state.instDia || state.instDescargables.length > 1 ? `<div class="ag-extra">${state.instDia ? '<button onclick="setInstDia(\'\')"><i class="ic ic-chevron-left"></i> Ver toda la agenda</button>' : ''}${state.instDescargables.length > 1 ? `<button class="inst-descargas" onclick="abrirDescargaInstalaciones()"><i class="ic ic-descargar"></i> Descargar en bloque (${state.instDescargables.length})</button>` : ''}</div>` : ''}${cuerpo}`];
}

export function renderInstalaciones() {
  if (state.view === 'form') return formulario();
  const r = state.view === 'detalle' ? state.records.find(x => x.id === state.editId) : null;
  if (state.view === 'detalle' && !r) { state.view = 'lista'; return null; }
  const [cab, lista] = agenda();
  return `<div class="content eqp ag ${r ? 'con-ficha' : ''}">${cab}<div class="eqp-cuerpo"><div class="eqp-lista">${lista}</div>${r ? renderDetalleInstalacion(r) : ''}</div></div>`;
}

// ── Formulario: tres pasos en el celular; en la compu, los tres lado a lado ──
const PASOS = ['Equipo y caso', 'Lugar y fechas', 'Lecturas y notas'];
const campo = (label, input) => `<div class="field"><label>${label}</label>${input}</div>`;
const opciones = (k, valor, ops) => `<div class="segmento segmento-ancho">${ops.map(([v, l]) => `<button type="button" class="${valor === v ? 'active' : ''}" aria-pressed="${valor === v}" onclick="setField('${k}', ${jsArg(v)})">${l}</button>`).join('')}</div>`;
const pideNumero = (k, label, ph = '') => campo(label, `<input type="number" placeholder="${ph}" value="${texto(state.form[k])}" oninput="setField('${k}', this.value)">`);

// Vista del punto capturado (un cuadro de OpenStreetMap con el punto al centro); sin señal queda en gris
function mapita(lat, lng) {
  const Z = 16; const n = 2 ** Z; const la = Number(lat) * Math.PI / 180; if (!Number.isFinite(la) || !Number.isFinite(Number(lng))) return '';
  const x = (Number(lng) + 180) / 360 * n * 256; const y = (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * n * 256;
  const tx = Math.floor(x / 256); const ty = Math.floor(y / 256); let imgs = '';
  for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) imgs += `<img alt="" loading="lazy" onerror="this.remove()" src="https://tile.openstreetmap.org/${Z}/${tx + i}/${ty + j}.png" style="left:calc(50% + ${Math.round((tx + i) * 256 - x)}px);top:calc(50% + ${Math.round((ty + j) * 256 - y)}px)">`;
  return `<div class="inst-mapa" aria-hidden="true">${imgs}<i class="ic ic-map-pin"></i><small>© OpenStreetMap</small></div>`;
}

function paso1(f) {
  const eq = f.equipoId ? state.equipos.find(e => e.id === f.equipoId) : null; const serie = eq?.serie || f.serie;
  return `${campo('Equipo', serie ? `<div class="inst-eq"><span class="eq-ico cam"><i class="ic ic-equipos"></i></span><span><b>${texto(serie)}</b><small>${texto([eq?.modelo || f.modelo, eq?.vineta ? `viñeta ${eq.vineta}` : ''].filter(Boolean).join(', '))}</small></span><button type="button" onclick="openSelector()">Cambiar</button></div>`
      : '<button type="button" class="inst-elegir" onclick="openSelector()"><i class="ic ic-equipos"></i> Elegir del inventario</button>')}
    ${campo('Código del caso', `<input placeholder="Ej: CR1D2025201" value="${texto(f.caso)}" oninput="setField('caso',this.value)" onchange="autocompletarPlanilla()">`)}
    <div id="aviso-remedicion">${avisoRemedicionHTML(f.caso)}${avisoClaseAHTML(f.caso, f.equipoId)}</div>
    ${campo('Quién instala', opciones('areaInstalacion', f.areaInstalacion, [['CPT MT', 'CPT MT'], ['CPT BT', 'CPT BT'], ['Campos y Servicios', 'Campos y Serv.']]))}
    ${seccionPlanilla(f)}`;
}

function paso2(f) {
  const manual = state.locMode === 'manual';
  return `<div class="field"><label>Ubicación</label><div class="inst-ubica">${f.lat && !manual ? mapita(f.lat, f.lng) : ''}
      ${manual ? `<div class="row">${campo('Latitud', `<input inputmode="decimal" placeholder="13.8333" value="${texto(f.lat)}" oninput="setField('lat',this.value)">`)}${campo('Longitud', `<input inputmode="decimal" placeholder="-89.2833" value="${texto(f.lng)}" oninput="setField('lng',this.value)">`)}</div>`
        : `<div class="inst-gps">${f.lat ? `<span>${texto(f.lat)}, ${texto(f.lng)}</span>` : ''}<button type="button" class="gps-btn" id="gps-btn" onclick="triggerGPS()"><i class="ic ic-map-pin"></i> ${f.lat ? 'Tomar otra vez' : 'Tomar ubicación GPS'}</button></div>`}
      <button type="button" class="eqf-link" onclick="setLocMode('${manual ? 'gps' : 'manual'}')">${manual ? 'Usar el GPS' : 'Escribir las coordenadas'}</button></div></div>
    ${campo('Descripción del lugar', `<input placeholder="Ej: Quezaltepeque, Edificio Central" value="${texto(f.lugar)}" oninput="setField('lugar',this.value)">`)}
    <div class="row">${campo('Se instala el', `<input type="date" value="${texto(f.fechaInstalacion)}" oninput="setField('fechaInstalacion',this.value)">`)}${campo('Hora de inicio', `<input type="time" value="${texto(f.horaInstalacion)}" oninput="setField('horaInstalacion',this.value)">`)}</div>
    ${state.editId ? '' : '<p class="inst-nota">La hora de inicio se tomó al abrir este formulario, no al tocar Registrar. Si empezaste antes, cámbiala.</p>'}
    ${campo('Se retira el', `<input type="date" value="${texto(f.fechaRetiro)}" oninput="setField('fechaRetiro',this.value)">`)}
    ${SEDES.length > 1 ? campo('Sede de donde sale', `<select oninput="setField('sede',this.value)">${SEDES.map(s => `<option ${f.sede === s ? 'selected' : ''}>${s}</option>`).join('')}</select>`) : ''}`;
}

// Instalación ya retirada (solo el administrador la edita): también se corrigen los datos del retiro
function datosRetiro(f) {
  return `<div class="inst-retiro"><div class="inst-lab">Retiro</div><div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> Esta instalación ya se retiró: al guardar sigue retirada; solo se corrigen sus datos.</div>
    <div class="row">${campo('Retirada el', `<input id="inst-retiro-real" type="date" value="${texto(f.fechaRetiroReal)}" oninput="setField('fechaRetiroReal',this.value)">`)}${campo('Hora de retiro', `<input type="time" value="${texto(f.horaRetiro)}" oninput="setField('horaRetiro',this.value)">`)}</div>
    ${campo('Energía al retirar', opciones('energiaTipoRet', f.energiaTipoRet, [['ninguna', 'Sin lectura'], ['una', 'Una'], ['tres', 'P / R / V']]))}
    ${f.energiaTipoRet === 'una' ? pideNumero('energiaRetUna', 'Energía (kWh)') : f.energiaTipoRet === 'tres' ? `<div class="row">${pideNumero('energiaRetPunta', 'Punta')}${pideNumero('energiaRetResto', 'Resto')}${pideNumero('energiaRetValle', 'Valle')}</div>` : ''}
    ${campo('Observaciones del retiro', `<input value="${texto(f.descripcionFalla)}" oninput="setField('descripcionFalla',this.value)">`)}</div>`;
}

function paso3(f) {
  const t = f.energiaTipoInst;
  return `${f.areaInstalacion === 'Campos y Servicios' ? '' : `<div class="form-section">${campo('Lecturas de energía al instalar', opciones('energiaTipoInst', t, [['ninguna', 'Sin lectura'], ['una', 'Una'], ['tres', 'P / R / V']]))}
      ${t === 'una' ? pideNumero('energiaInstUna', 'Energía (kWh)') : t === 'tres' ? `<div class="row">${pideNumero('energiaInstPunta', 'Punta', 'kWh')}${pideNumero('energiaInstResto', 'Resto', 'kWh')}${pideNumero('energiaInstValle', 'Valle', 'kWh')}</div>` : ''}
      ${t === 'ninguna' ? '' : `${campo('X del medidor', `<input inputmode="decimal" placeholder="1" value="${texto(f.xMedidor)}" oninput="setField('xMedidor',this.value)">`)}<p class="inst-nota">En la planilla la energía va como ${t === 'tres' ? '(punta + resto + valle)' : 'la lectura'} × X.</p>`}</div>`}
    ${campo('Notas', `<textarea placeholder="Acceso al sitio, contacto, observaciones" oninput="setField('notas',this.value)">${texto(f.notas)}</textarea>`)}
    ${f.retirado ? datosRetiro(f) : ''}`;
}

function formulario() {
  const f = state.form; const p = state.formPaso || 1; const editar = !!state.editId;
  const guardar = `<button class="inst-prim" onclick="saveInstall()">${editar ? 'Guardar cambios' : 'Registrar instalación'}</button>`;
  const resumen = [f.serie && f.lugar ? `${f.serie} en ${f.lugar}` : f.serie || f.lugar, [f.caso, f.fechaRetiro ? `se retira el ${fmtDate(f.fechaRetiro)}` : ''].filter(Boolean).join(', ')];
  return `<div class="content inst-form"><h1>${editar ? 'Editar instalación' : 'Nueva instalación'}</h1>
    <div class="inst-prog">${PASOS.map((t, i) => `<button type="button" class="${i < p ? 'h' : ''}" ${p === i + 1 ? 'aria-current="step"' : ''} onclick="irPasoInst(${i + 1})" aria-label="Paso ${i + 1}: ${t}"><i></i></button>`).join('')}</div>
    <div class="inst-cols">${[paso1, paso2, paso3].map((fn, i) => `<section class="inst-paso ${p === i + 1 ? 'actual' : ''}"><h2>${PASOS[i]} <small>Paso ${i + 1} de 3</small></h2>${fn(f)}</section>`).join('')}</div>
    ${p === 3 && resumen[0] ? `<div class="inst-resumen"><b>${texto(resumen[0])}</b><small>${texto(resumen[1])}</small></div>` : ''}
    <div class="inst-pie">${p > 1 ? `<button class="inst-prim sec inst-nav" onclick="irPasoInst(${p - 1})">Atrás</button>` : ''}
      ${p < 3 ? `<button class="inst-prim inst-nav ${editar ? 'sec' : ''}" onclick="irPasoInst(${p + 1})">Seguir</button>` : ''}<span class="inst-guardar ${p === 3 || editar ? '' : 'solo-pc'}">${guardar}</span></div></div>`;
}
