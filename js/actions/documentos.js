// Precampaña: generar cartas y hojas de inspección, datos de las cartas y pasos de seguimiento
import { configCartasRef, db, ref, remove, set } from '../firebase.js';
import { state } from '../state.js';
import { abrirDoc, showToast } from '../ui.js';
import { casosDocumento, CONFIG_CARTAS_VACIA, fechaEnLetras, htmlCartas, htmlHojasInspeccion, periodoInstalacion } from '../domain/documentos.js';
import { ordenarCasos } from '../domain/listados.js';
import { hoyLocal, nombreCampana } from '../domain/trabajo.js';
import { render } from '../views/render.js';

const firma = extra => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '', ...extra });
export const configCartas = () => ({ ...CONFIG_CARTAS_VACIA, ...(state.configCartas || {}) });

// ── GENERAR ──

// `fecha`: en BT las cartas se entregan al instalar y se generan por Fecha (solo sus casos, con su día de instalación)
export function abrirDocumentos(clave, tipo, fecha = null) {
  const g = state.campanas?.[clave];
  if (!g?.casos) return;
  if (tipo === 'cartas' && !configCartas().firmante) {
    showToast('Primero completa los datos de las cartas');
    return abrirConfigCartas();
  }
  state.docsModal = { clave, tipo, fecha };
  const instalacion = fecha && g.fechas?.[fecha]?.instalacion;
  state.docsForm = { fecha: hoyLocal(), periodo: fecha ? (instalacion ? `el ${fechaEnLetras(instalacion)}` : '') : periodoInstalacion(g.anio, g.mes), excluidos: {} };
  render();
}
export function cerrarDocumentos() { state.docsModal = null; render(); }

export function toggleExcluirCaso(id) {
  const ex = state.docsForm.excluidos;
  if (ex[id]) delete ex[id]; else ex[id] = true;
  render();
}
export function excluirTodos(todos) {
  const g = state.campanas?.[state.docsModal?.clave];
  state.docsForm.excluidos = todos ? Object.fromEntries(casosDocumento(g, state.docsModal?.fecha).map(c => [c.id, true])) : {};
  render();
}

export function generarDocumentos() {
  const { clave, tipo, fecha } = state.docsModal || {};
  const g = state.campanas?.[clave];
  if (!g) return;
  const casos = ordenarCasos(casosDocumento(g, fecha).filter(c => !state.docsForm.excluidos[c.id]).map(c => ({ ...c, codigo: c.codigo || c.codigoEnte })));
  if (!casos.length) return showToast('No hay casos seleccionados');
  const titulo = `${nombreCampana(g)} · ${g.area}${fecha ? ` · Fecha ${fecha}` : ''}`;
  const cfg = configCartas();
  const html = tipo === 'cartas'
    ? htmlCartas(casos, { ...cfg, fecha: state.docsForm.fecha, periodo: state.docsForm.periodo, titulo })
    : htmlHojasInspeccion(casos, { logo: cfg.logo, distribuidora: cfg.distribuidora, titulo });
  abrirDoc(html, `${tipo === 'cartas' ? 'Cartas' : 'Hojas_inspeccion'}_${titulo.replace(/[^\wÁÉÍÓÚáéíóúñÑ]+/g, '_')}.html`);
  set(ref(db, fecha ? `campanas/${clave}/fechas/${fecha}/cartas` : `campanas/${clave}/precampana/${tipo}`), firma({ total: casos.length }));
  state.docsModal = null;
  render();
}

// ── PASOS DE LA PRECAMPAÑA ──

export function marcarPaso(clave, paso) {
  set(ref(db, `campanas/${clave}/precampana/${paso}`), firma()).then(() => showToast('Paso marcado'));
}
export function desmarcarPaso(clave, paso) {
  if (!confirm('¿Quitar la marca de este paso?')) return;
  remove(ref(db, `campanas/${clave}/precampana/${paso}`));
}

// ── DATOS DE LAS CARTAS ──

export function abrirConfigCartas() {
  state.docsModal = null;
  state.configCartasForm = configCartas();
  state.showConfigCartas = true;
  render();
}
export function cerrarConfigCartas() { state.showConfigCartas = false; render(); }

// El logo se guarda como imagen dentro de la configuración (se reduce para que no pese)
export function cargarLogo(files) {
  const file = files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 600 / img.width, 240 / img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala); canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      state.configCartasForm.logo = canvas.toDataURL('image/png');
      render();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// Foto de la portada de los informes de MT (JPEG reducido a 1600 px de ancho para que no pese)
export function cargarPortada(files) {
  const file = files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 1600 / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala); canvas.height = Math.round(img.height * escala);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      state.configCartasForm.portada = canvas.toDataURL('image/jpeg', 0.82);
      render();
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

export function guardarConfigCartas() {
  const datos = Object.fromEntries(Object.keys(CONFIG_CARTAS_VACIA).map(k => [k, String(state.configCartasForm[k] ?? '').trim()]));
  if (!datos.firmante) return showToast('Falta el nombre de quien firma');
  set(configCartasRef, { ...datos, editadoPor: state.sesionUsuario?.nombre || '', fechaEdicion: hoyLocal() }).then(() => showToast('Datos de las cartas guardados'));
  state.showConfigCartas = false;
  render();
}
