// Lógica de instalaciones: guardar, retiro, descarga, calendario
import { FALLAS_GRAVES, TECNICOS, isAdmin, sedeRetorno } from '../config.js';
import { devolucionAlRetirar } from '../domain/inventario.js';
import { DIAS_INFORME_REMEDICION, DIAS_INSPECCION_RECLAMO, normalizarCodigo, sumarDias, tipoDeTrabajo } from '../domain/trabajo.js';
import { claveExpediente, partesCodigoRE, remedicionSinInforme } from '../domain/expedientes.js';
import { db, installsRef, push, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { emptyForm, fmtDate, horaActual, today } from '../utils.js';
import { render } from '../views/render.js';
import { agregarA } from '../domain/listas.js';
import { fallosEquipos } from '../domain/fallos-equipos.js';
import { eliminarConCopia } from './papelera.js';

// ── GPS ──
export function getGPS() {
  if (!navigator.geolocation) return showToast('GPS no disponible');
  const btn = document.getElementById('gps-btn');
  if (btn) { btn.textContent = 'Obteniendo ubicación...'; btn.disabled = true; }
  navigator.geolocation.getCurrentPosition(pos => {
    state.form.lat = pos.coords.latitude.toFixed(6);
    state.form.lng = pos.coords.longitude.toFixed(6);
    if (!state.form.lugar) state.form.lugar = `${(+state.form.lat).toFixed(4)}, ${(+state.form.lng).toFixed(4)}`;
    render();
    showToast('Ubicación capturada');
  }, () => { showToast('No se pudo obtener ubicación GPS'); render(); }, { enableHighAccuracy: true, timeout: 12000 });
}

// ── SAVE DEPLOY ──
// Lo primero que falta en el formulario y en qué paso está (null = completo). hasta: solo se revisan esos pasos
export function faltaEnFormulario(f, hasta = 3) {
  // (al corregir una que se registró sin equipo del inventario, basta con su serie)
  if (!f.equipoId && !(state.editId && f.serie)) return { paso: 1, texto: 'Selecciona un equipo del inventario' };
  if (!f.caso.trim()) return { paso: 1, texto: 'Ingresa el código de caso / campaña' };
  if (hasta < 2) return null;
  if (!f.lugar.trim()) return { paso: 2, texto: 'Ingresa la ubicación del equipo' };
  if (!f.fechaRetiro) return { paso: 2, texto: 'Ingresa la fecha de retiro' };
  return null;
}

export function handleSave() {
  const falta = faltaEnFormulario(state.form);
  if (falta) { state.formPaso = falta.paso; if (state.view === 'form') render(); return showToast(falta.texto); }
  // Validación de duplicados
  if (!state.editId) {
    const activa = state.records.find(r => r.equipoId === state.form.equipoId && !r.retirado);
    if (activa) return showToast('Este equipo ya tiene instalación activa en #' + (activa.caso||'?'));
  }
  // #13 Duplicate series check (una instalación ya retirada que se corrige no choca con donde esté el equipo ahora)
  const eq = state.equipos.find(e => e.id === state.form.equipoId);
  if (eq && !state.form.retirado) {
    const yaActivo = state.records.find(r => r.serie === eq.serie && !r.retirado && r.id !== state.editId);
    if (yaActivo) return showToast('La serie ' + eq.serie + ' ya está instalada en caso #' + (yaActivo.caso||'?'));
  }
  // Otro analizador para un reclamo que ya tiene uno en campo con el mismo código: es otro punto de la medición
  if (!state.editId && !state.form.reclamo && partesCodigoRE(state.form.caso)) {
    const codigo = normalizarCodigo(state.form.caso);
    const enCampo = state.records.find(r => normalizarCodigo(r.caso) === codigo && !r.retirado && !r.reclamo?.punto);
    if (enCampo && confirm(`${codigo} ya tiene un analizador en campo (${enCampo.serie || 'sin serie'}, desde ${enCampo.fechaInstalacion || '—'}).\n\n¿Este es otro punto de medición del mismo reclamo (medidor, trafo, tablero…)?\n\nAceptar: se agrega como otro punto. Cancelar: se registra igual, sin ligarlo.`)) {
      const nombre = String(prompt('Nombre del punto (medidor, trafo, tablero principal…)', 'Medidor') || '').trim();
      if (!nombre) return showToast('Escribe el nombre del punto para agregarlo al reclamo');
      state.form.reclamo = { id: claveExpediente(codigo), n: partesCodigoRE(codigo).n, punto: nombre };
    }
  }
  const usuario = state.sesionUsuario?.nombre || 'Desconocido';
  const energiaInst = state.form.energiaTipoInst === 'una'
    ? { tipo: 'una', una: state.form.energiaInstUna }
    : state.form.energiaTipoInst === 'tres'
    ? { tipo: 'tres', punta: state.form.energiaInstPunta, resto: state.form.energiaInstResto, valle: state.form.energiaInstValle }
    : { tipo: 'ninguna' };
  // Sin planilla no se guardan sus datos; el origen (si el código está en la base) es solo para el formulario
  const { planillaOrigen, planillaCodigo, energiaTipoRet, energiaRetUna, energiaRetPunta, energiaRetResto, energiaRetValle, ...form } = state.form;
  const payload = { ...form, conPlanilla: !!form.conPlanilla, planilla: form.conPlanilla ? form.planilla || {} : null, energiaInstalacion: energiaInst, retirado: false, fechaRegistro: today(), creadoPor: usuario };
  // Instalación ya retirada que corrige el administrador: sigue retirada, con los datos del retiro corregidos
  if (state.editId && form.retirado) {
    if (!form.fechaRetiroReal) return showToast('Escribe la fecha en que se retiró');
    Object.assign(payload, { retirado: true, fechaRetiroReal: form.fechaRetiroReal, horaRetiro: form.horaRetiro || null, descripcionFalla: form.descripcionFalla || '',
      energiaRetiro: energiaTipoRet === 'una' ? { tipo: 'una', una: energiaRetUna } : energiaTipoRet === 'tres' ? { tipo: 'tres', punta: energiaRetPunta, resto: energiaRetResto, valle: energiaRetValle } : { tipo: 'ninguna' } });
  }
  if (state.editId) {
    const id = state.editId;
    state.editId = null; state.view = 'lista'; state.form = emptyForm();
    // Al editar se conservan quién la registró y cuándo
    const { fechaRegistro, creadoPor, ...cambios } = payload;
    Object.keys(cambios).forEach(k => { if (cambios[k] === undefined) delete cambios[k]; }); // Firebase no acepta undefined
    update(ref(db, `analizadores/${id}`), { ...cambios, editadoPor: usuario, fechaEdicion: today() }).then(() => showToast('Actualizado'));
  } else {
    const savedPayload = {...payload};
    state.view = 'lista'; state.form = emptyForm();
    // Registrada desde un expediente de reclamo: se vuelve al expediente
    if (state.volverA?.expedienteId) { Object.assign(state, state.volverA, { volverA: null, expedienteVista: 'recorrido' }); render(); }
    push(installsRef, savedPayload).then(newRef => {
      showToast('Instalación registrada');
      setTimeout(() => {
        if (confirm('¿Quieres agregar el recordatorio de retiro a Google Calendar?')) {
          addToGoogleCalendar(savedPayload);
        }
      }, 500);
    });
  }
}

// ── RETIRO ──
export function openRetiroModal(id) { state.retiroId = id; state.retiroForm = { sinProblema: null, fallas: [], descripcion: '', sede: sedeRetorno(state.records.find(x => x.id === id)), energiaTipo: 'ninguna', energiaUna: '', energiaPunta: '', energiaResto: '', energiaValle: '', descargaConfirmada: null, fechaRetiro: today(), horaRetiro: horaActual(), xMedidor: state.records.find(x => x.id === id)?.xMedidor || '' }; state.showRetiroModal = true; render(); }

export function closeRetiroModal() { state.showRetiroModal = false; state.retiroId = null; render(); }

export function toggleFalla(f) {
  state.retiroForm.sinProblema = false;
  const i = state.retiroForm.fallas.indexOf(f);
  if (i >= 0) state.retiroForm.fallas.splice(i, 1); else state.retiroForm.fallas.push(f);
  render();
}

// ¿Cómo regresó el equipo? true: sin problemas (borra las fallas marcadas); false: con falla
export function setRetiroEstado(bien) {
  state.retiroForm.sinProblema = bien;
  if (bien) state.retiroForm.fallas = [];
  render();
}

// Fecha en que se retiró: hoy, o la de antes si se registra después (de ella salen los plazos de inspección e informe)
export function faltaFechaRetiro(fecha, instaladas) {
  if (!fecha) return 'Escribe la fecha en que se retiró';
  if (fecha > today()) return 'La fecha de retiro no puede ser futura';
  const ini = instaladas.map(r => String(r?.fechaInstalacion || '').slice(0, 10)).sort().pop();
  return ini && ini <= today() && fecha < ini ? `La fecha de retiro es anterior a la instalación (${fmtDate(ini)})` : '';
}

export function handleRetiro() {
  const fecha = state.retiroForm.fechaRetiro; const mal = faltaFechaRetiro(fecha, [state.records.find(x => x.id === state.retiroId)]);
  if (state.retiroForm.sinProblema === null) return showToast('Indica cómo regresó el equipo');
  if (!state.retiroForm.sinProblema && !state.retiroForm.fallas.length) return showToast('Marca cuál fue la falla');
  if (state.retiroForm.descargaConfirmada === null) return showToast('Indica si ya descargaste la medición');
  if (mal) return showToast(mal);
  const energiaRet = state.retiroForm.energiaTipo === 'una'
    ? { tipo: 'una', una: state.retiroForm.energiaUna }
    : state.retiroForm.energiaTipo === 'tres'
    ? { tipo: 'tres', punta: state.retiroForm.energiaPunta, resto: state.retiroForm.energiaResto, valle: state.retiroForm.energiaValle }
    : { tipo: 'ninguna' };
  const payload = { retirado: true, fechaRetiroReal: fecha, sinProblema: state.retiroForm.sinProblema || false, fallas: state.retiroForm.fallas, descripcionFalla: state.retiroForm.descripcion, retiradoPor: state.sesionUsuario?.nombre || 'Desconocido', energiaRetiro: energiaRet, descargaConfirmada: state.retiroForm.descargaConfirmada === true, descargaPendiente: state.retiroForm.descargaConfirmada === false, horaRetiro: state.retiroForm.horaRetiro || null, ...(String(state.retiroForm.xMedidor || '').trim() ? { xMedidor: String(state.retiroForm.xMedidor).trim() } : {}) };
  const id = state.retiroId;
  const sedeRetiro = state.retiroForm.sede;
  const deployRec = state.records.find(x => x.id === id);
  state.showRetiroModal = false; state.retiroId = null; state.view = 'lista';
  update(ref(db, `analizadores/${id}`), payload).then(() => {
    if (deployRec && deployRec.equipoId) {
      const eq = state.equipos.find(x => x.id === deployRec.equipoId);
      const fallas = state.retiroForm.fallas;
      let nuevaCondicion = null;
      if (state.retiroForm.sinProblema) {
        nuevaCondicion = 'bueno';
      } else if (fallas.some(f => FALLAS_GRAVES.includes(f))) {
        nuevaCondicion = 'fuera';
      } else if (fallas.length > 0) {
        nuevaCondicion = 'detalles';
      }
      // Si estaba con Campos y Servicios, la devolución a su área se registra sola
      const eqUpdates = { sede: sedeRetiro, ...devolucionAlRetirar(eq, { caso: deployRec.caso, fecha, por: state.sesionUsuario?.nombre }) };
      if (nuevaCondicion && eq) {
        const condAnterior = eq.condicion || 'bueno';
        if (condAnterior !== nuevaCondicion) {
          const cambio = { fecha, condicionAnterior: condAnterior, condicionNueva: nuevaCondicion, nota: 'Actualizado automáticamente al retirar' + (state.retiroForm.descripcion ? ': ' + state.retiroForm.descripcion : '') };
          eqUpdates.condicion = nuevaCondicion;
          eqUpdates.historialCondicion = agregarA(eq.historialCondicion, cambio);
        }
      }
      update(ref(db, `equipos/${deployRec.equipoId}`), eqUpdates);
    }
    // Reclamos (FT o no): sigue la inspección (9 días); en una remedición, el informe (8 días; en un FT de BT no lleva)
    if (tipoDeTrabajo(deployRec?.caso) === 'reclamo' || deployRec?.reclamo?.id) {
      const n = Number(deployRec.reclamo?.n) || partesCodigoRE(deployRec.caso)?.n || 1; const rem = n > 1; const idRe = deployRec.reclamo?.id || claveExpediente(deployRec.caso); const exp = state.reclamos?.[idRe];
      if (exp && remedicionSinInforme({ id: idRe, ...exp }, n, state.records, fecha)) return showToast('Retirado. Sigue analizar la remedición');
      const dias = rem ? DIAS_INFORME_REMEDICION : DIAS_INSPECCION_RECLAMO;
      showToast(`Retirado. Empieza el conteo: ${dias} días para ${rem ? 'entregar el informe' : 'hacer la inspección'} (vence el ${sumarDias(fecha, dias).split('-').reverse().join('/')})`);
    } else showToast('Equipo marcado como retirado');
  });
}

// ── DESCARGA PARCIAL ──
// Quién la hizo: por defecto quien tiene la sesión (igual que en las descargas en bloque)
export function openDescargaModal(id) { const yo = state.sesionUsuario?.nombre; state.descargaId = id; state.descargaForm = { tecnico: TECNICOS.includes(yo) ? yo : '', notas: '', medicionOk: null, fallasMedicion: [], descripcionFalla: '' }; state.showDescargaModal = true; render(); }

export function closeDescargaModal() { state.showDescargaModal = false; state.descargaId = null; render(); }

// Al anotar un fallo se dice cuántos lleva ese equipo en 12 meses, para enviarlo a revisión si ya se repite
export function cuantosFallos(rec) {
  const eq = state.equipos.find(e => e.id === rec?.equipoId); if (!eq) return '';
  const f = fallosEquipos({ equipos: [eq], registros: state.records, campanas: state.campanas || {}, hoy: today() }).filas[0];
  const n = f.malas + (f.detalle.some(m => m.id === rec.id) ? 0 : 1);
  return n > 1 && f.grupo !== 'atendido' ? `. ${eq.serie} ya lleva ${n} en 12 meses` : '';
}

export function handleDescarga() {
  if (state.descargaForm.medicionOk === null) return showToast('Indica si la medición fue correcta');
  if (state.descargaForm.medicionOk === false && state.descargaForm.fallasMedicion.length === 0) return showToast('Selecciona al menos un tipo de fallo');
  if (!state.descargaForm.tecnico) return showToast('Elige quién hizo la descarga');
  const rec = state.records.find(x => x.id === state.descargaId);
  if (!rec) return;
  const nueva = {
    fecha: today(), tecnico: state.descargaForm.tecnico, notas: state.descargaForm.notas,
    registradoPor: state.sesionUsuario?.nombre || 'Desconocido',
    medicionOk: state.descargaForm.medicionOk,
    fallasMedicion: state.descargaForm.fallasMedicion,
    descripcionFalla: state.descargaForm.descripcionFalla
  };
  const descargas = agregarA(rec.descargas, nueva);
  const id = state.descargaId; const van = nueva.medicionOk ? '' : cuantosFallos(rec);
  state.showDescargaModal = false; state.descargaId = null;
  // Mark descargaPendiente as resolved
  update(ref(db, 'analizadores/' + id), { descargas, descargaPendiente: false }).then(() => {
    showToast(nueva.medicionOk ? 'Descarga registrada correctamente' : `Descarga registrada, fallo anotado${van}`);
  });
}

// ── DELETE DEPLOY ──
export function handleDelInstall(id) {
  if (!isAdmin()) return showToast('Solo el administrador puede eliminar registros');
  if (!confirm('¿Eliminar esta instalación?')) return;
  state.view = 'lista';
  const r = state.records.find(x => x.id === id) || {};
  return eliminarConCopia('Instalación', [r.caso, r.serie].filter(Boolean).join(', '), [`analizadores/${id}`]).then(() => showToast('Instalación eliminada'));
}

// ── GOOGLE CALENDAR ──
export function addToGoogleCalendar(r) {
  const title = encodeURIComponent(`Retiro analizador ${r.serie} - #${r.caso}`);
  const details = encodeURIComponent(`Equipo: ${r.serie}\nModelo: ${r.modelo||''}\nCaso: #${r.caso}\nLugar: ${r.lugar||''}\nCPT INNOVA`);
  const location = encodeURIComponent(r.lugar || '');
  // Format date as YYYYMMDD
  const date = r.fechaRetiro.replace(/-/g, '');
  // All day event
  const nextDay = (() => {
    const [y,m,d] = r.fechaRetiro.split('-').map(Number);
    const dt = new Date(y, m-1, d+1);
    return `${dt.getFullYear()}${String(dt.getMonth()+1).padStart(2,'0')}${String(dt.getDate()).padStart(2,'0')}`;
  })();
  const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${date}/${nextDay}&details=${details}&location=${location}`;
  window.open(url, '_blank');
}
