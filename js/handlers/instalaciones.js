// Handlers (onclick) de instalaciones, retiro y descarga
import { addToGoogleCalendar, closeDescargaModal, closeRetiroModal, getGPS, handleDelInstall, handleDescarga, handleRetiro, faltaEnFormulario, handleSave, openDescargaModal, openRetiroModal, toggleFalla, setRetiroEstado } from '../actions/instalaciones.js';
import { abrirPlanilla, autocompletarPlanilla, setPlanillaCampo } from '../actions/planilla.js';
import { abrirDescargaFecha, abrirDescargaInstalaciones, cerrarDescargaBloque, datoDescargaBloque, falloDescargaBloque, guardarDescargaBloque, todosDescargaBloque, toggleDescargaBloque } from '../actions/descargas.js';
import { isAdmin, userArea } from '../config.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { emptyForm, eqSt } from '../utils.js';
import { render } from '../views/render.js';
import { abrirFicha } from './ficha-lado.js';
import { avisoClaseAHTML } from '../views/clase-a.js';
import { avisoRemedicionHTML } from '../views/ft.js';
import { closeDanioModal, confirmDanio, editarDanio, openDanioModal, reimprimirMemoDanio } from '../actions/danio.js';

window.setInstTab = t => { state.instTab = t; state.instDia = ''; state.instTerminadas = 0; state.camposFiltro = 'TODOS'; render(); };
// Día de la agenda (tocar el mismo otra vez vuelve a toda la agenda)
window.setInstDia = d => { state.instDia = state.instDia === d ? '' : d; render(); };
window.verTerminadas = () => { state.instTerminadas += 20; render(); };
// Pasos del formulario: para seguir se revisa lo que falta en los anteriores
window.irPasoInst = n => { const falta = n > (state.formPaso || 1) ? faltaEnFormulario(state.form, n - 1) : null; if (falta) { state.formPaso = falta.paso; render(); return showToast(falta.texto); } state.formPaso = n; render(); window.scrollTo(0, 0); };
window.setCamposFiltro = f => { state.camposFiltro = f; render(); };

window.setSearch = v => {
  state.search = v;
  const inp = document.querySelector('.search-input[oninput*="setSearch"]');
  const pos = inp ? inp.selectionStart : null;
  render();
  if (pos !== null) {
    const newInp = document.querySelector('.search-input[oninput*="setSearch"]');
    if (newInp) { newInp.focus(); newInp.setSelectionRange(pos, pos); }
  }
};

window.setField = (k, v) => {
  state.form[k] = v;
  if (k === 'energiaTipoInst' || k === 'energiaTipoRet' || k === 'areaInstalacion' || k === 'locMode' || k === 'conPlanilla') render();
  // Remedición de un caso FT: el recordatorio de las fotos aparece mientras se escribe el código (sin redibujar el formulario)
  if (k === 'caso') { const el = document.getElementById('aviso-remedicion'); if (el) el.innerHTML = avisoRemedicionHTML(v) + avisoClaseAHTML(v, state.form.equipoId); }
};
window.setLocMode = m => { state.locMode = m; render(); };
window.triggerGPS = getGPS;
window.setRetiroDesc = v => { state.retiroForm.descripcion = v; };
window.setRetiroDescarga = v => { state.retiroForm.descargaConfirmada = v; render(); };
window.toggleFalla = toggleFalla;
window.setRetiroEstado = setRetiroEstado;
window.doRetiro = handleRetiro;
window.closeRetiroModal = closeRetiroModal;
window.openRetiroModal = openRetiroModal;

window.newInstall = () => {
  if (state.equipos.filter(e => (eqSt(e) === 'disponible' || eqSt(e) === 'prestado') && (e.condicion||'bueno') !== 'fuera' && (e.condicion||'bueno') !== 'mantenimiento').length === 0) return showToast('No hay equipos disponibles en inventario');
  state.form = emptyForm();
  state.form.areaInstalacion = { cpt_mt: 'CPT MT', cpt_bt: 'CPT BT', campos: 'Campos y Servicios' }[state.instTab] || userArea();
  state.editId = null; state.formPaso = 1; state.view = 'form'; render();
};

window.saveInstall = handleSave;
window.openDetail = id => { abrirFicha(() => { state.editId = id; state.view = 'detalle'; }); };

window.editInstall = id => {
  if (!isAdmin()) return showToast('Solo el administrador puede editar instalaciones');
  const r = state.records.find(x => x.id === id); if (!r) return;
  // Se cargan también el área, la sede, la energía de instalación, la hora, la X y la tensión (antes se perdían al guardar)
  const e = r.energiaInstalacion || {};
  state.form = { equipoId: r.equipoId, serie: r.serie, modelo: r.modelo||'', caso: r.caso, lugar: r.lugar||'', lat: r.lat||null, lng: r.lng||null, fechaInstalacion: r.fechaInstalacion, fechaRetiro: r.fechaRetiro, notas: r.notas||'',
    areaInstalacion: r.areaInstalacion || 'CPT MT', sede: r.sede || 'Plantel Central', energiaTipoInst: e.tipo || 'ninguna', energiaInstUna: e.una || '', energiaInstPunta: e.punta || '', energiaInstResto: e.resto || '', energiaInstValle: e.valle || '',
    horaInstalacion: r.horaInstalacion || '', xMedidor: r.xMedidor || '', tensionServicio: r.tensionServicio || '',
    conPlanilla: !!r.conPlanilla, planilla: { ...(r.planilla || {}) }, planillaOrigen: null };
  // Ya retirada (solo el administrador): también los datos del retiro, para corregirlos
  if (r.retirado) {
    const er = r.energiaRetiro || {};
    Object.assign(state.form, { retirado: true, fechaRetiroReal: r.fechaRetiroReal || '', horaRetiro: r.horaRetiro || '', descripcionFalla: r.descripcionFalla || '',
      energiaTipoRet: er.tipo || 'ninguna', energiaRetUna: er.una || '', energiaRetPunta: er.punta || '', energiaRetResto: er.resto || '', energiaRetValle: er.valle || '' });
  }
  state.editId = id; state.formPaso = 1; state.view = 'form'; render();
};

window.delInstall = handleDelInstall;
window.addToCalendar = id => { const r = state.records.find(x => x.id === id); if (r) addToGoogleCalendar(r); };
window.openSelector = () => { state.showSelector = true; state.selectorSearch = ''; render(); };
window.closeSelector = () => { state.showSelector = false; state.selectorSearch = ''; render(); };

window.setSelectorSearch = v => {
  const inp = document.getElementById('sel-search');
  const pos = inp ? inp.selectionStart : null;
  state.selectorSearch = v; render();
  const ni = document.getElementById('sel-search');
  if (ni && pos !== null) { ni.focus(); ni.setSelectionRange(pos, pos); }
};

window.pickEquipo = id => {
  const eq = state.equipos.find(x => x.id === id); if (!eq) return;
  // Check active install (duplicate)
  const activa = state.records.find(r => r.equipoId === id && !r.retirado);
  if (activa) {
    if (!confirm('Este equipo ya tiene una instalación activa en caso #' + (activa.caso||'?') + '. ¿Deseas registrar otra de todas formas?')) return;
  }
  // Check pending download
  const pendiente = state.records.find(r => r.equipoId === id && r.retirado && r.descargaPendiente);
  if (pendiente) {
    if (!confirm('Este equipo tiene una descarga pendiente del caso #' + (pendiente.caso||'') + '. ¿Deseas instalarlo de todas formas?')) return;
  }
  state.form.equipoId = id; state.form.serie = eq.serie; state.form.modelo = eq.modelo || '';
  state.showSelector = false; render();
};

window.setRetiroSede = s => { state.retiroForm.sede = s; render(); };
window.setRetiroEnergia = t => { state.retiroForm.energiaTipo = t; render(); };
window.setRetiroCampo = (k, v) => { state.retiroForm[k] = v; };
window.setRetiroEnergiaVal = (k, v) => { if(k==='una') state.retiroForm.energiaUna=v; else if(k==='punta') state.retiroForm.energiaPunta=v; else if(k==='resto') state.retiroForm.energiaResto=v; else if(k==='valle') state.retiroForm.energiaValle=v; };
window.openDescargaModal = openDescargaModal;
window.closeDescargaModal = closeDescargaModal;
window.doDescarga = handleDescarga;
Object.assign(window, { abrirPlanilla, autocompletarPlanilla, setPlanillaCampo, abrirDescargaFecha, abrirDescargaInstalaciones, cerrarDescargaBloque, toggleDescargaBloque, todosDescargaBloque, falloDescargaBloque, guardarDescargaBloque });
window.setDescargaBloqueTecnico = t => datoDescargaBloque('tecnico', t);
window.setDescargaBloqueNotas = v => datoDescargaBloque('notas', v);
window.setDescargaTecnico = t => { state.descargaForm.tecnico = t; render(); };
window.setDescargaNotas = v => { state.descargaForm.notas = v; };
window.setDescargaMedicion = v => { state.descargaForm.medicionOk = v; if (!v) {} else { state.descargaForm.fallasMedicion = []; state.descargaForm.descripcionFalla = ''; } render(); };
window.toggleFallaMedicion = f => { const i = state.descargaForm.fallasMedicion.indexOf(f); if (i>=0) state.descargaForm.fallasMedicion.splice(i,1); else state.descargaForm.fallasMedicion.push(f); render(); };
window.setDescargaFallaDesc = v => { state.descargaForm.descripcionFalla = v; };

// Memo de equipo dañado en campo (Campos y Servicios)
window.openDanioModal = openDanioModal;
window.closeDanioModal = closeDanioModal;
window.setDanioField = (k, v) => { state.danioForm[k] = v; if (k === 'condicion') render(); };
window.doMemoDanio = confirmDanio;
window.memoDanio = reimprimirMemoDanio;
window.editarDanio = editarDanio;

