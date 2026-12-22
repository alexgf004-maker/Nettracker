// Despacho de remediciones (Seguimiento FT) y formulario de un caso FT que no está en la app
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg } from '../utils.js';
import { DIAS_RETIRO_RECLAMO } from '../domain/expedientes.js';
import { puntoRemedicion, tipoCasoExterno } from '../domain/remediciones.js';
import { nombreCampana, sumarDias } from '../domain/trabajo.js';
import { llaveRemedicion, remedicionesVista } from '../actions/remediciones.js';
import { equiposLibres } from './fechas.js';

const esc = s => escapeHtml(s ?? '');

export function renderDespachoRemediciones() {
  const d = state.despachoRemediciones;
  const lista = remedicionesVista();
  const libres = equiposLibres();
  const sugerencias = `<datalist id="rem-equipos">${libres.map(q => `<option value="${esc(q.serie)}">${esc([q.vineta, q.modelo].filter(Boolean).join(' · '))}</option>`).join('')}</datalist>`;
  const n = lista.filter(r => d.sel[llaveRemedicion(r.x)]).length;
  let html = '<div class="modal-overlay"><div class="modal hoja modal-ancha">';
  html += `<div class="modal-head"><div><div class="modal-titulo">${d.reclamo ? 'Despachar remedición' : 'Despacho de remediciones'}</div><div class="page-sub">${d.reclamo ? `Va solo en el usuario. El retiro se propone al ${DIAS_RETIRO_RECLAMO}.º día.` : `Casos FT abiertos sin remedición instalada. La remedición es solo en el punto del usuario. En los reclamos, al poner la instalación se propone el retiro al ${DIAS_RETIRO_RECLAMO}.º día.`}</div></div><button class="modal-cerrar" onclick="cerrarDespachoRemediciones()" title="Cerrar">✕</button></div>`;
  if (!lista.length) return html + '<div class="page-sub">No hay remediciones por despachar.</div></div></div>';
  html += lista.map(r => {
    const { x } = r; const k = llaveRemedicion(x); const s = d.sel[k];
    const p = puntoRemedicion(x, state.reclamos);
    const feb = x.caso?.resultado?.febNoPer;
    const origen = x.tipo === 'reclamo' ? 'Reclamo' : nombreCampana(x);
    let t = `<div class="desp-rec ${s ? 'sel' : ''}"><${d.reclamo ? 'div' : 'label'} class="desp-rec-head"><input type="checkbox" ${d.reclamo ? 'hidden' : ''} ${s ? 'checked' : ''} onchange="marcarDespachoRemedicion(${jsArg(k)})">
      <span><b class="mono">${esc(r.codigo)}</b> <span class="tg gris">${esc(x.area)}</span>${x.vencido ? ' <span class="tg rojo">Plazo vencido</span>' : x.limite ? ` <span class="tg ambar">Plazo ${fmtDate(x.limite)}</span>` : ''}
      <small>Remedición de ${esc(x.codigo)} · ${esc(origen)}${feb !== '' && feb != null ? ` · FebNoPer ${esc(feb)}%` : ''}</small>
      <small>${esc([p.nombre, p.direccion, p.ct].filter(Boolean).join(' · '))}</small></span></${d.reclamo ? 'div' : 'label'}>`;
    if (s) {
      const cambiaRetiro = `onchange="setDespachoRemedicion(${jsArg(k)}, 'retiro', this.value)"`;
      t += `<div class="form-analisis desp-rec-campos">
        <div class="field"><label>¿Cuándo se instala?</label><input type="date" value="${esc(s.fecha)}" onchange="setDespachoRemedicion(${jsArg(k)}, 'fecha', this.value)"></div>
        <div class="field"><label>¿Cuándo se retira?</label><input type="date" value="${esc(s.retiro)}" min="${esc(s.fecha)}" ${cambiaRetiro}>${x.tipo === 'reclamo' && s.fecha && s.retiro === sumarDias(s.fecha, DIAS_RETIRO_RECLAMO) ? `<small class="page-sub">${DIAS_RETIRO_RECLAMO}.º día</small>` : ''}</div>
        <div class="field"><label>Equipo</label><input type="search" list="rem-equipos" autocomplete="off" placeholder="Buscar serie o viñeta…" value="${esc(s.equipo)}" onchange="setDespachoRemedicion(${jsArg(k)}, 'equipo', this.value)"></div>`;
      if (!r.bt) {
        t += `<div class="field"><label>Multiplicador ECAMEC</label><input inputmode="decimal" value="${esc(s.multiplicador)}" onchange="setDespachoRemedicion(${jsArg(k)}, 'multiplicador', this.value)"></div>
        <div class="field"><label>TI</label><input value="${esc(s.corrientes)}" onchange="setDespachoRemedicion(${jsArg(k)}, 'corrientes', this.value)"></div>`;
      }
      t += '</div>';
      if (!r.bt && !s.multiplicador) t += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El caso no tiene multiplicador guardado: escríbelo para el despacho.</div>';
      if (p.lat === '' || p.lat == null) t += '<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> El punto no tiene coordenadas.</div>';
    }
    return t + '</div>';
  }).join('');
  html += sugerencias + `<button class="btn btn-primary" onclick="enviarRemedicionesADespachos()" ${n ? '' : 'disabled'}>Revisar despacho${n ? ` (${n} ${n === 1 ? 'remedición' : 'remediciones'})` : ''}</button>
    <button class="btn btn-secondary" onclick="cerrarDespachoRemediciones()">Cancelar</button>`;
  return html + '</div></div>';
}

export function renderCasoExterno() {
  const f = state.casoExterno;
  const tipo = tipoCasoExterno(f.codigo);
  const campo = (k, label, extra = '') => `<div class="field"><label>${label}</label><input id="ext-${k}" value="${esc(f[k])}" ${extra} onchange="setCasoExterno(${jsArg(k)}, this.value)"></div>`;
  const bt = f.area === 'CPT BT';
  let html = '<div class="modal-overlay"><div class="modal hoja">';
  html += `<div class="modal-head"><div><div class="modal-titulo">Caso FT que no está en la app</div><div class="page-sub">Para los CR de campañas pasadas (de antes de la app) o los reclamos que no se crearon. Queda como caso FT con su seguimiento y su remedición se despacha como las demás.</div></div><button class="modal-cerrar" onclick="cerrarCasoExterno()" title="Cerrar">✕</button></div>`;
  html += `<div class="form-analisis">
    ${campo('codigo', 'Código de la medición inicial', 'placeholder="CR1D2025201 o RE182026201" class="mono"')}
    <div class="field"><label>Área</label><select id="ext-area" onchange="setCasoExterno('area', this.value)"><option value="">Elegir…</option>${['CPT MT', 'CPT BT'].map(a => `<option ${f.area === a ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
    ${campo('febNoPer', 'FebNoPer (%)', 'inputmode="decimal"')}
    <div class="field"><label>Instalación de la medición inicial</label><input type="date" id="ext-inicio" value="${esc(f.inicio)}" onchange="setCasoExterno('inicio', this.value)"></div></div>`;
  if (f.codigo) html += `<div class="page-sub" style="margin:4px 0 10px">${tipo === 'reclamo' ? 'Reclamo: se crea su expediente con la medición inicial ya hecha.' : tipo === 'campana' ? 'Caso de campaña: se guarda en su campaña con el resultado fuera de tolerancia.' : 'El código debe ser de un CR (CR1…) o de un reclamo (RE1…).'} Los 90 días corren desde la instalación de la medición inicial.</div>`;
  html += `<div class="section-title" style="margin-top:6px">Datos del usuario</div><div class="form-analisis">
    ${campo('nombre', 'Nombre')}${campo('nc', 'NC')}${campo('direccion', 'Dirección')}
    ${campo('ct', bt ? 'Transformador (CT/DS)' : 'CT/DS')}${campo('medidor', 'Medidor')}
    ${campo('alimentador', 'Alimentador')}${bt ? campo('tipoInstalacion', 'Tipo de instalación') : ''}${campo('urbanidad', 'Urbanidad')}
    ${campo('lat', 'Latitud', 'inputmode="decimal"')}${campo('lng', 'Longitud', 'inputmode="decimal"')}</div>`;
  html += '<button class="btn btn-primary" onclick="guardarCasoExterno()">Registrar caso FT</button><button class="btn btn-secondary" onclick="cerrarCasoExterno()">Cancelar</button>';
  return html + '</div></div>';
}
