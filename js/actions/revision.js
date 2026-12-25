// Envío de un equipo a revisión (en Plantel Central, la única sede; antes la Subestación Cucumacayán) (primer filtro
// cuando un equipo asignado falla). Genera el memo y deja la trazabilidad.
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { fmtDate, today } from '../utils.js';
import { render } from '../views/render.js';
import { generateMemoRevision } from '../pdf/memos.js';
import { agregarA } from '../domain/listas.js';
import { conTildes, fallosEquipos, resumenFallos } from '../domain/fallos-equipos.js';

export const SEDE_REVISION = 'Plantel Central';
const MOTIVO_DEFAULT = 'Revisión y diagnóstico del equipo por falla reportada';

// Sus fallos de los últimos 12 meses (la fila de Equipos → Fallos)
const fallosDe = eq => fallosEquipos({ equipos: [eq], registros: state.records, campanas: state.campanas || {}, hoy: today() }).filas[0];

// Propone "qué le pasó" y "cuándo" a partir de lo más reciente registrado: fallas marcadas al retirarlo de campo o al
// descargarlo, el TXT vacío o incompleto y la última nota de cambio de condición.
export function antecedentesRevision(eq) {
  const eventos = []; const de = r => (r.caso ? ' (caso ' + r.caso + (r.lugar ? ', ' + r.lugar : '') + ')' : '');
  state.records
    .filter(r => r.equipoId === eq.id && r.retirado && (r.fallas?.length || r.descripcionFalla))
    .forEach(r => eventos.push({
      fecha: r.fechaRetiroReal || r.fechaRetiro || '',
      texto: [(r.fallas || []).join(', '), r.descripcionFalla].filter(Boolean).join('. '),
      origen: 'Detectado al retirar de campo' + de(r),
    }));
  state.records.filter(r => r.equipoId === eq.id).forEach(r => (r.descargas || []).filter(d => d.medicionOk === false).forEach(d => eventos.push({
    fecha: d.fecha || '', texto: [conTildes((d.fallasMedicion || []).join(', ')) || 'Medición con fallo', d.descripcionFalla].filter(Boolean).join('. '), origen: 'Detectado al descargar la medición' + de(r),
  })));
  fallosDe(eq).detalle.filter(m => m.txt).forEach(m => eventos.push({ fecha: m.fecha, texto: conTildes(m.txt), origen: 'Análisis del TXT' + de(m) }));
  (eq.historialCondicion || [])
    .filter(h => h.nota && !String(h.nota).startsWith('Enviado a revisión'))
    .forEach(h => eventos.push({ fecha: h.fecha || '', texto: h.nota, origen: 'Cambio de condición' + (h.registradoPor ? ' · ' + h.registradoPor : '') }));
  return eventos.sort((a, b) => b.fecha.localeCompare(a.fecha));
}

export function openRevisionModal(id) {
  const eq = state.equipos.find(x => x.id === id);
  if (!eq) return;
  // Si ya falló varias veces, primero cuántas y de qué; después, lo último que se anotó
  const ultimo = antecedentesRevision(eq)[0]; const f = fallosDe(eq); const varias = f.malas > 1 ? resumenFallos(f, fmtDate) : '';
  state.revisionEqId = id;
  state.revisionFichaIdx = null;
  state.revisionForm = {
    motivo: MOTIVO_DEFAULT,
    descripcion: [varias, ultimo ? ultimo.texto + (ultimo.origen ? ' — ' + ultimo.origen + '.' : '') : ''].filter(Boolean).join('\n'),
    fechaIncidente: ultimo?.fecha || today(),
  };
  state.showRevisionModal = true;
  render();
}

// Abre el formulario con los datos de un envío ya registrado para corregirlos
export function editarRevision(eqId, fichaIdx) {
  const envio = state.equipos.find(x => x.id === eqId)?.historialMantenimiento?.[fichaIdx]?.envioRevision;
  if (!envio) return;
  state.revisionEqId = eqId;
  state.revisionFichaIdx = fichaIdx;
  state.revisionForm = { motivo: envio.motivo || '', descripcion: envio.descripcion || '', fechaIncidente: envio.fechaIncidente || '' };
  state.showRevisionModal = true;
  render();
}

export function closeRevisionModal() {
  state.showRevisionModal = false; state.revisionEqId = null; state.revisionFichaIdx = null;
  render();
}

// Guarda la corrección de un envío: solo cambia los datos del memo y de su ficha
function guardarEdicionRevision(eq, idx) {
  const f = state.revisionForm;
  const fichas = [...(eq.historialMantenimiento || [])];
  const ficha = fichas[idx];
  if (!ficha?.envioRevision) return;
  const envio = {
    ...ficha.envioRevision,
    motivo: f.motivo.trim() || MOTIVO_DEFAULT,
    descripcion: f.descripcion.trim(),
    fechaIncidente: f.fechaIncidente,
    // Firma "Entrega" quien genera esta versión del memo
    creadoPor: ficha.envioRevision.creadoPor || ficha.envioRevision.entregadoPor,
    entregadoPor: state.sesionUsuario?.nombre || 'Desconocido',
    editadoPor: state.sesionUsuario?.nombre || 'Desconocido',
    fechaEdicion: today(),
  };
  fichas[idx] = { ...ficha, descripcion: envio.descripcion, observaciones: envio.motivo, envioRevision: envio };
  state.showRevisionModal = false; state.revisionEqId = null; state.revisionFichaIdx = null;
  render();
  generateMemoRevision(eq, envio);
  update(ref(db, 'equipos/' + eq.id), { historialMantenimiento: fichas }).then(() => showToast('Memo de envío actualizado'));
}

export function confirmRevision() {
  const eq = state.equipos.find(x => x.id === state.revisionEqId);
  if (!eq) return;
  const f = state.revisionForm;
  if (!f.descripcion.trim()) return showToast('Describe qué le pasó al equipo');
  if (!f.fechaIncidente) return showToast('Indica la fecha del incidente');
  if (state.revisionFichaIdx !== null) return guardarEdicionRevision(eq, state.revisionFichaIdx);

  const usuario = state.sesionUsuario?.nombre || 'Desconocido';
  const envio = {
    fecha: today(),
    hora: new Date().toTimeString().slice(0, 5),
    fechaIncidente: f.fechaIncidente,
    motivo: f.motivo.trim() || MOTIVO_DEFAULT,
    descripcion: f.descripcion.trim(),
    sedeOrigen: eq.sede || 'Plantel Central',
    condicionAnterior: eq.condicion || 'bueno',
    entregadoPor: usuario,
    antecedentes: antecedentesRevision(eq).slice(0, 5), // queda fijo en el memo aunque cambie el historial
  };
  const updates = {
    sede: SEDE_REVISION,
    condicion: 'mantenimiento',
    historialMantenimiento: agregarA(eq.historialMantenimiento, {
      descripcion: envio.descripcion,
      accion: 'Enviado a revisión a ' + SEDE_REVISION,
      resultado: 'pendiente',
      fechaInicio: envio.fecha,
      fechaResolucion: '',
      observaciones: envio.motivo,
      registradoPor: usuario,
      fecha: envio.fecha,
      envioRevision: envio,
    }),
  };
  if (envio.condicionAnterior !== 'mantenimiento') {
    updates.historialCondicion = agregarA(eq.historialCondicion, {
      fecha: envio.fecha, condicionAnterior: envio.condicionAnterior, condicionNueva: 'mantenimiento',
      nota: 'Enviado a revisión a ' + SEDE_REVISION + ': ' + envio.descripcion, registradoPor: usuario,
    });
  }

  state.showRevisionModal = false; state.revisionEqId = null;
  render();
  generateMemoRevision(eq, envio);
  update(ref(db, 'equipos/' + eq.id), updates).then(() => showToast('Enviado a revisión · Memo generado'));
}

// Vuelve a generar el memo de un envío ya registrado (desde su ficha de mantenimiento)
export function reimprimirMemoRevision(eqId, fichaIdx) {
  const eq = state.equipos.find(x => x.id === eqId);
  const envio = eq?.historialMantenimiento?.[fichaIdx]?.envioRevision;
  if (envio) generateMemoRevision(eq, envio);
}
