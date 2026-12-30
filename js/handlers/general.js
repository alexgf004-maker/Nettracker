// Handlers globales (onclick): navegación, búsqueda, tema, calendario, reportes, login
import { horasDelDia90 } from '../actions/ft.js';
import { cerrarExpediente } from '../actions/expedientes.js';
import { dejarAnalisis } from '../actions/analisis-reclamo.js';
import { abrirRespaldo, cerrarRespaldo, descargarRespaldo } from '../actions/respaldo.js';
import { pedirPin, abrirCuentasAutorizadas, autorizarCuenta, borrarPin, cerrarCuentasAutorizadas, cerrarSesion, copiarReglas, entrarComo, quitarAutorizacion, rechazarSolicitud, reintentarAutorizacion, teclaPin, toggleMenuPerfil, volverAPerfiles } from '../actions/auth.js';
import { verArea, desmarcarCampanaEntregada, desmarcarInformeEntregado, desmarcarRequerimientoEntregado, marcarCampanaEntregada, marcarInformeEntregado, marcarRequerimientoEntregado, setEntregaLimite } from '../actions/trabajo.js';
import { areaElegida, userArea, userInstTab } from '../config.js';
import { mantenimientoRef, seguimientoDesdeRef, set } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { emptyEF, emptyForm, eqSt } from '../utils.js';
import { cerrarFicha } from './ficha-lado.js';
import { render } from '../views/render.js';
import { falta } from '../data/sync.js';
import { darEstilo } from '../excel.js';
import { abrirRevisarMemo, cerrarRevisarMemo, copiarObservaciones, subirMemoRevisar } from '../actions/revisar-memo.js';
import { todosFT } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';

// ── GLOBAL HANDLERS ──
window.toggleDarkMode = () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  try { localStorage.setItem('cpt_theme', dark ? 'light' : 'dark'); } catch(e) {}
  render();
};

// urgente: las tarjetas de "Lo que urge" se abren de una en una
window.abrirGrupoInicio = (k, urgente) => {
  const antes = Object.entries(state.inicioAbierto || {}).filter(([x]) => !urgente || !/^(penal|riesgo|vencido|hoy)-/.test(x));
  state.inicioAbierto = { ...Object.fromEntries(antes), [k]: !state.inicioAbierto?.[k] }; render();
};
window.dashAction = el => { switchTab(el.dataset.action); };
window.toggleGlobalSearch = () => { state.showGlobalSearch = !state.showGlobalSearch; state.globalSearch = ''; render(); setTimeout(() => { const el = document.getElementById('gsearch'); if (el) el.focus(); }, 50); };

window.setGlobalSearch = v => {
  state.globalSearch = v;
  const el = document.getElementById('gsearch');
  const pos = el ? el.selectionStart : null;
  render();
  const nel = document.getElementById('gsearch');
  if (nel && pos !== null) { nel.focus(); nel.setSelectionRange(pos, pos); }
};

window.goToInstall = el => {
  const id = typeof el === 'string' ? el : el.dataset.id;
  // Desde Inicio o Trabajo, "volver" regresa a donde estaba
  state.volverA = state.tab !== 'instalaciones' ? { tab: state.tab, campanaClave: state.campanaClave, expedienteId: state.expedienteId } : null;
  state.showGlobalSearch = false; state.tab = 'instalaciones'; state.view = 'detalle'; state.editId = id;
  const r = state.records.find(x => x.id === id);
  if (r) state.instTab = (r.areaInstalacion||'CPT MT')==='CPT BT'?'cpt_bt':(r.areaInstalacion==='Campos y Servicios'?'campos':'cpt_mt');
  render();
};

// Desde el buscador: al reclamo, o al caso de su campaña (los FT, a su seguimiento)
window.irAReclamo = id => { switchTab('reclamos'); verArea(state.reclamos?.[id]?.area); window.abrirExpediente(id); };
window.irACaso = (clave, id) => {
  const g = state.campanas?.[clave]; const c = g?.casos?.[id]; if (!c) return;
  if (todosFT({ [clave]: g }, {}, state.records, hoyLocal()).some(x => x.id === id)) { switchTab('ft'); verArea(g.area); return window.abrirFT(clave, id); }
  switchTab('campanas'); verArea(g.area); window.abrirCampanaTrabajo(clave); window.abrirCaso(clave, id);
};

// Desde Cuadre: los resultados de esa campaña
window.verSinResultado = clave => { switchTab('campanas'); verArea(state.campanas?.[clave]?.area); window.abrirCampanaTrabajo(clave); state.resultadosFiltro = 'todos'; window.setCampanaVista('resultados'); };

// Por firmar, agenda del día, equipo y avisos
Object.assign(window, { subirMemoRevisar, abrirRevisarMemo, cerrarRevisarMemo, copiarObservaciones });
// Al caso de un memo: en BT, a su memo en el estudio; en MT, al caso
window.irAMemo = (clave, id) => {
  if (clave === 'reclamo') { const bt = state.reclamos?.[id]?.area === 'CPT BT'; irAReclamo(id); if (bt) window.estudioReclamo(id, 'memo'); return; }
  const g = state.campanas?.[clave]; irACaso(clave, id); if (g?.area === 'CPT BT' && state.ftEdit) window.estudioCasoFT(clave, id, 'memo');
};
window.marcarMemoFirmado = (clave, id, codigo) => { if (confirm(`¿Marcar ${codigo} como firmado por la revisión? Queda con la fecha de hoy.`)) window.marcarHitoFT(clave, id, 'memoFirmado'); };
window.irAInspeccion = id => { irAReclamo(id); window.setExpedienteVista('inspeccion'); };
window.setAgendaDia = d => { state.agendaDia = d; render(); };
window.setControlVista = v => { state.controlVista = v; state.avisosTodos = false; state.faltan = null; render(); };
window.verCasosDe = n => window.setControlFiltro(n ? (n === state.sesionUsuario?.nombre ? 'mios' : 'p:' + n) : 'sinAsignar');
window.verTodosAvisos = () => { state.avisosTodos = true; render(); };

window.goToEquipo = el => {
  const id = typeof el === 'string' ? el : el.dataset.id;
  state.showGlobalSearch = false; state.tab = 'inventario'; state.view = 'equipo_detalle'; state.editEqId = id; state.eqDetalleTab = 'general'; render();
};

window.newInstallFromDash = () => {
  state.tab = 'instalaciones'; state.instTab = userInstTab();
  if (state.equipos.filter(e => (eqSt(e)==='disponible'||eqSt(e)==='prestado') && (e.condicion||'bueno')!=='fuera' && (e.condicion||'bueno')!=='mantenimiento').length===0) return showToast('No hay equipos disponibles');
  state.form = emptyForm(); state.form.areaInstalacion = userArea(); state.editId = null; state.formPaso = 1; state.view = 'form'; render();
};

window.toggleMantenimiento = () => {
  const nuevo = !state.modoMantenimiento;
  set(mantenimientoRef, nuevo).then(() => {
    showToast(nuevo ? 'Modo mantenimiento activado' : 'Mantenimiento desactivado');
  });
};

// ── CALENDAR HANDLERS ──
window.toggleCal = () => { state.calView = !state.calView; state.calDiaSeleccionado = null; render(); };

window.calNav = dir => {
  state.calMonth += dir;
  if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
  if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
  state.calDiaSeleccionado = null;
  render();
};

window.selCal = ds => {
  state.calDiaSeleccionado = state.calDiaSeleccionado === ds ? null : ds;
  render();
};

window.abrirReporteModal = () => { state.showReporteModal = true; render(); };
window.cerrarReporteModal = () => { state.showReporteModal = false; render(); };
window.setReporteMes = m => { state.reporteMes = m; render(); };
window.setReporteAnio = a => { state.reporteAnio = a; render(); };
window.setReporteArea = el => { state.reporteArea = typeof el === 'string' ? el : el.dataset.a; render(); };

window.generarReporteMensual = () => {
  if (falta('historialCargas') || falta('validaciones')) return showToast('Los despachos y validaciones todavía están llegando. Prueba en unos segundos.');
  const mes=state.reporteMes,anio=state.reporteAnio,area=state.reporteArea;
  const MN=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  const pfx=anio+'-'+String(mes).padStart(2,'0');
  const enM=f=>f&&f.toString().startsWith(pfx);
  const enA=r=>area==='TODOS'||(r.areaInstalacion||'CPT MT')===area||(r.areaBeneficiaria||'')===area;
  const AR=area==='TODOS'?['CPT MT','CPT BT','Campos y Servicios']:[area];
  const RES=[['Reporte '+MN[mes-1]+' '+anio+(area!=='TODOS'?' ('+area+')':'')],[],['Área','Instalaciones','Retiros','Desc.OK','Desc.Fallo','Despachos','Validaciones']];
  AR.forEach(a=>{const i2=state.records.filter(r=>enM(r.fechaInstalacion)&&(r.areaInstalacion===a||r.areaBeneficiaria===a)).length;const rt=state.records.filter(r=>r.retirado&&enM(r.fechaRetiroReal)&&(r.areaInstalacion===a||r.areaBeneficiaria===a)).length;const ds=state.records.filter(r=>r.areaInstalacion===a||r.areaBeneficiaria===a).flatMap(r2=>(r2.descargas||[]).filter(d=>enM(d.fecha)));const dp=state.historialCargas.filter(h=>enM(h.fecha)&&(area==='TODOS'||h.areaOrigen===a)).length;const vl=state.validaciones.flatMap(v=>(v.usuarios||[]).filter(u=>u.estado==='validado'&&enM(u.fechaValidacion))).length;RES.push([a,i2,rt,ds.filter(d=>d.medicionOk===true).length,ds.filter(d=>d.medicionOk===false).length,dp,vl]);});
  RES.push([]);const aD=state.records.filter(r=>area==='TODOS'||enA(r)).flatMap(r=>(r.descargas||[]).filter(d=>enM(d.fecha)));
  RES.push(['TOTAL',state.records.filter(r=>enM(r.fechaInstalacion)&&(area==='TODOS'||enA(r))).length,state.records.filter(r=>r.retirado&&enM(r.fechaRetiroReal)&&(area==='TODOS'||enA(r))).length,aD.filter(d=>d.medicionOk===true).length,aD.filter(d=>d.medicionOk===false).length,state.historialCargas.filter(h=>enM(h.fecha)).length,state.validaciones.flatMap(v=>(v.usuarios||[]).filter(u=>u.estado==='validado'&&enM(u.fechaValidacion))).length]);
  const iR=[['SIGET','Serie','Lugar','Área','F.Inst','F.Ret']];state.records.filter(r=>enM(r.fechaInstalacion)&&(area==='TODOS'||enA(r))).forEach(r=>iR.push([r.caso||'',r.serie||'',r.lugar||'',r.areaInstalacion||'',r.fechaInstalacion||'',r.fechaRetiro||'']));
  const rtR=[['SIGET','Serie','Lugar','Área','F.Retiro','Por','Fallas']];state.records.filter(r=>r.retirado&&enM(r.fechaRetiroReal)&&(area==='TODOS'||enA(r))).forEach(r=>rtR.push([r.caso||'',r.serie||'',r.lugar||'',r.areaInstalacion||'',r.fechaRetiroReal||'',r.retiradoPor||'',(r.fallas||[]).join(', ')||'Sin fallas']));
  const dR=[['SIGET','Serie','Fecha','Técnico','OK','Fallos']];state.records.filter(r=>area==='TODOS'||enA(r)).forEach(r=>{(r.descargas||[]).filter(d=>enM(d.fecha)).forEach(d=>dR.push([r.caso||'',r.serie||'',d.fecha||'',d.tecnico||'',d.medicionOk===true?'Sí':d.medicionOk===false?'No':'—',(d.fallasMedicion||[]).join(', ')||'']));});
  const dpR=[['Fecha','Área','Total','Por']];state.historialCargas.filter(h=>enM(h.fecha)&&(area==='TODOS'||h.areaOrigen===area)).forEach(h=>dpR.push([h.fecha||'',h.areaOrigen||'',h.total||'',h.realizadoPor||'']));
  const vR=[['Campaña','SIGET','Nombre','Fecha','TAP','Mult']];state.validaciones.forEach(v=>{(v.usuarios||[]).filter(u=>u.estado==='validado'&&enM(u.fechaValidacion)).forEach(u=>vR.push([v.nombre||'',u.siget||'',u.nombre||'',u.fechaValidacion||'',u.resultado?'TAP '+u.resultado.tap:'',u.resultado?u.resultado.multiplicador:'']));});
  const wb=XLSX.utils.book_new();const aS=(n,d)=>{const ws=XLSX.utils.aoa_to_sheet(d);ws['!cols']=Array(10).fill({wch:20});darEstilo(ws,{encabezado:d===RES?2:0});XLSX.utils.book_append_sheet(wb,ws,n);};
  aS('Resumen',RES);aS('Instalaciones',iR);aS('Retiros',rtR);aS('Descargas',dR);aS('Despachos',dpR);aS('Validaciones',vR);
  XLSX.writeFile(wb,'Reporte_'+MN[mes-1]+'_'+anio+(area!=='TODOS'?'_'+area.replace(/ /g,'_'):'')+'.xlsx');
  state.showReporteModal=false;showToast('Reporte generado');render();
};

// Los menús que se abren (⋯, mes) se cierran al tocar afuera, al elegir algo o con Esc
const MENUS = 'details.ctl-reportes[open], details.menu-sale[open]';
document.addEventListener('click', e => {
  if (!e.isTrusted && e.target.closest('a[download]')) return; // lo hace la app cuando un archivo está listo para bajar: nadie tocó fuera
  document.querySelectorAll(MENUS).forEach(d => { if (!d.contains(e.target) || (e.target.closest('button') && !e.target.closest('summary'))) d.open = false; });
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll(MENUS).forEach(d => { d.open = false; }); });

window.goBack = () => {
  if (state.tab === 'visitas' && state.visita && !state.estudio && !state.analisisReclamo) return window.cerrarVisita();
  if (state.tab === 'telefono') return window.switchTab('dashboard');
  if (state.tab === 'traer') return window.switchTab('control');
  if (state.volverVisita && state.tab === 'reclamos' && state.expedienteId === state.volverVisita.id && !state.estudio && !state.analisisReclamo) { const v = state.volverVisita; window.switchTab('visitas'); return window.abrirVisita(v.clave, v.id); }
  if (state.tab === 'firmar' && state.revMemo && !state.ftEdit && !state.estudio) return cerrarRevisarMemo();
  if (state.estudio) return window.cerrarEstudio();
  if (state.tab === 'practica' && state.practica?.leccion) return window.cerrarLeccion();
  if (state.analisisReclamo) return dejarAnalisis() ? window.cerrarAnalisisReclamo() : undefined;
  if (state.ftEdit) return window.cerrarFT();
  if (state.tab === 'red' && state.hred?.pila.length) return window.volverRed();
  if (state.tab === 'carga' && state.cargaSubView !== 'historial') return window.volverDespachos();
  if (state.view === 'lista' && state.campanaClave) { state.campanaClave = null; render(); return; }
  if (state.view === 'lista' && state.tab === 'reclamos' && state.expedienteId) return cerrarExpediente();
  if ((state.view === 'detalle' || state.view === 'form') && state.volverA) { Object.assign(state, state.volverA, { view: 'lista', editId: null, volverA: null }); render(); return; }
  if (state.view === 'equipo_detalle') return window.volverEquipos();
  if (state.view === 'detalle') return cerrarFicha(() => { state.view = 'lista'; state.editId = null; });
  // Al salir de editar una instalación se vuelve a su detalle
  if (state.view === 'form' && state.editId) { state.view = 'detalle'; state.form = emptyForm(); render(); return; }
  state.view = 'lista'; state.editId = null; state.editEqId = null; state.form = emptyForm(); state.equipoForm = emptyEF(); state.showSelector = false; render(); };

window.switchTab = t => {
  if (!dejarAnalisis()) return;
  state.tab = t; state.view = 'lista'; state.editId = null; state.editEqId = null; state.ftEdit = null; state.analisisReclamo = null; state.estudio = null;
  state.showMas = false; state.showCrear = false; state.invRegistrar = false; state.campanaClave = null; state.expedienteId = null; state.volverA = null; state.casosFiltro = 'todos'; state.casosTipo = 'todos'; state.casosBusqueda = ''; state.campArchivos = '';
  if (t === 'firmar') state.revMemo = null;
  state.visita = null; state.volverVisita = null;
  if (t === 'red') state.hred = null;
  if (t === 'agenda') state.agendaDia = '';
  if (t === 'instalaciones') { state.instDia = ''; state.instTerminadas = 0; }
  if (t === 'carga') { state.cargaSubView = state.cargaView === 'preview' ? 'subir' : 'historial'; state.despachoDetalle = null; state.cargaBusqueda = ''; state.cargaMas = {}; }
  if (t === 'validaciones') { state.valView = 'lista'; state.valCampanaId = null; state.valUsuarioIdx = null; }
  state.showGlobalSearch = false; state.globalSearch = '';
  render(); if (t === 'ft' || t === 'control') horasDelDia90();
};

// Desde los números de Inicio: las mismas que se contaron ahí (el área elegida)
window.verInstalacionesInicio = () => {
  state.instTab = { 'CPT MT': 'cpt_mt', 'CPT BT': 'cpt_bt' }[areaElegida()] || 'todas'; state.camposFiltro = 'TODOS'; state.search = '';
  window.switchTab('instalaciones');
};

window.cerrarAlerta = () => { state.showAlertaRetiros = false; render(); };
window.setMapaFiltro = f => { state.mapaFiltro = f; render(); };
window.verRetiros = () => { state.showAlertaRetiros = false; state.tab = 'instalaciones'; state.view = 'lista'; state.instDia = ''; render(); };
window.entrarComo = entrarComo;

// ── MENÚ Y TRABAJO ──
window.toggleMas = () => { state.showMas = !state.showMas; state.showCrear = false; render(); };
window.toggleCrear = () => { state.showCrear = !state.showCrear; state.showMas = false; render(); };
window.toggleEditarDesde = () => { state.editandoDesde = !state.editandoDesde; render(); };
window.guardarSeguimientoDesde = fecha => {
  state.editandoDesde = false;
  set(seguimientoDesdeRef, fecha || null).then(() => showToast(fecha ? 'Los pendientes se cuentan desde el ' + fecha.split('-').reverse().join('/') : 'Se cuentan todos los pendientes'));
  render();
};
window.setAreaFiltro = f => { state.areaFiltro = f; render(); };
// Reclamos: filtro de arriba (conteos y chips) y buscador
// Los conteos de arriba y una búsqueda nueva son de todos los meses: quitan el mes elegido para no esconder nada
window.setRecFiltro = (f, todos) => { state.recFiltro = f; state.recBuscar = ''; if (todos) state.recMes = ''; render(); };
window.setRecBuscar = v => { if (v && !state.recBuscar) state.recMes = ''; state.recBuscar = v; render(); };
window.setRecMes = k => { state.recMes = k; render(); };
window.abrirCampanaTrabajo = clave => { state.campanaVista = 'precampana'; state.multFiltro = 'todos'; state.resultadosFiltro = 'todos'; state.resultadosTipo = 'CR'; state.casosFiltro = 'todos'; state.casosTipo = 'todos'; state.medFiltro = 'todos'; state.casosBusqueda = ''; state.campArchivos = ''; state.fechaCampos = ''; state.fechaAvisos = ''; state.tab = 'campanas'; state.view = 'lista'; state.campanaClave = clave; state.showMas = false; render(); };
Object.assign(window, { marcarCampanaEntregada, desmarcarCampanaEntregada, marcarInformeEntregado, desmarcarInformeEntregado, setEntregaLimite, marcarRequerimientoEntregado, desmarcarRequerimientoEntregado });
window.cerrarSesion = cerrarSesion;
Object.assign(window, { abrirRespaldo, cerrarRespaldo, descargarRespaldo, teclaPin, volverAPerfiles, pedirPin, toggleMenuPerfil, borrarPin, abrirCuentasAutorizadas, cerrarCuentasAutorizadas, autorizarCuenta, rechazarSolicitud, quitarAutorizacion, copiarReglas, reintentarAutorizacion });
