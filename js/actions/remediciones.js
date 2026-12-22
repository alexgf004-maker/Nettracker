// Despacho de remediciones (Seguimiento FT) y registro de casos FT que no están en la app
import { areaVista } from '../views/trabajo.js';
import { db, ref, set } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { DIAS_RETIRO_RECLAMO, listaExpedientes } from '../domain/expedientes.js';
import { escriturasCasoExterno, filaRemedicion, multiplicadorPropuesto, puntoRemedicion, remedicionDeExpediente, remedicionesPorDespachar, retiroPropuesto, revisarCasoExterno, tipoCasoExterno } from '../domain/remediciones.js';
import { hoyLocal, normalizarCodigo } from '../domain/trabajo.js';
import { equipoDeBusqueda } from './expedientes.js';
import { validarFilaCarga } from './carga.js';
import { listaFTVista } from '../views/ft.js';
import { render } from '../views/render.js';

export const llaveRemedicion = x => `${x.clave}~${x.id}`;
// Las de los casos FT o, si se abrió desde un reclamo, solo la de ese reclamo
export const remedicionesVista = () => {
  const id = state.despachoRemediciones?.reclamo;
  if (id) return [remedicionDeExpediente(listaExpedientes({ [id]: state.reclamos?.[id] }, state.records, hoyLocal())[0])].filter(Boolean);
  return remedicionesPorDespachar(listaFTVista(hoyLocal()), state.records);
};
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });

// ── Despacho ──
export function abrirDespachoRemediciones() { state.despachoRemediciones = { sel: {} }; render(); }
// Desde un reclamo, DT o FT: la misma ventana con ese usuario ya elegido
export function despacharRemedicionReclamo(id) {
  state.despachoRemediciones = { sel: {}, reclamo: id };
  const r = remedicionesVista()[0]; if (!r) { state.despachoRemediciones = null; return showToast('Primero retira la medición anterior'); }
  marcarDespachoRemedicion(llaveRemedicion(r.x));
}
export function cerrarDespachoRemediciones() { state.despachoRemediciones = null; render(); }
export function marcarDespachoRemedicion(llave) {
  const d = state.despachoRemediciones; if (!d) return;
  if (d.sel[llave]) delete d.sel[llave];
  else {
    const r = remedicionesVista().find(y => llaveRemedicion(y.x) === llave);
    const k = r && !r.bt ? multiplicadorPropuesto(puntoRemedicion(r.x, state.reclamos)) : {};
    d.sel[llave] = { fecha: '', retiro: '', equipo: '', multiplicador: k.multiplicador ?? '', corrientes: k.corrientes ?? '' };
  }
  render();
}
export function setDespachoRemedicion(llave, campo, valor) {
  const s = state.despachoRemediciones?.sel[llave]; if (!s) return;
  if (campo === 'equipo') {
    const eq = equipoDeBusqueda(valor);
    s.equipo = eq ? eq.serie : String(valor || '').trim();
    if (valor && !eq) showToast(`No encontré el equipo ${valor}`);
  } else s[campo] = String(valor ?? '').trim();
  // Igual que la medición inicial: en los reclamos se propone el retiro al 8.º día (se puede cambiar)
  if (campo === 'fecha' && s.fecha && !s.retiro) {
    const r = remedicionesVista().find(y => llaveRemedicion(y.x) === llave);
    if (r) s.retiro = retiroPropuesto(r, s.fecha, DIAS_RETIRO_RECLAMO);
  }
  render();
}
export function enviarRemedicionesADespachos() {
  const d = state.despachoRemediciones; if (!d) return;
  const elegidas = remedicionesVista().filter(r => d.sel[llaveRemedicion(r.x)]);
  if (!elegidas.length) return showToast('Elige al menos una remedición');
  if (new Set(elegidas.map(r => r.x.area)).size > 1) return showToast('Despacha un área a la vez (MT o BT)');
  for (const r of elegidas) {
    const s = d.sel[llaveRemedicion(r.x)];
    if (!s.fecha || !s.retiro) return showToast(`Escribe cuándo se instala y se retira ${r.codigo}`);
    if (s.retiro < s.fecha) return showToast(`En ${r.codigo} el retiro es antes de la instalación`);
    if (!s.equipo) return showToast(`Falta el equipo de ${r.codigo}`);
  }
  const series = elegidas.map(r => d.sel[llaveRemedicion(r.x)].equipo);
  const repetido = series.find((s, i) => series.indexOf(s) !== i);
  if (repetido) return showToast(`El equipo ${repetido} está elegido dos veces`);
  state.cargaData = elegidas.map(r => validarFilaCarga(filaRemedicion(r, puntoRemedicion(r.x, state.reclamos), d.sel[llaveRemedicion(r.x)])));
  state.cargaAreaOrigen = elegidas[0].x.area;
  state.despachoRemediciones = null;
  state.cargaView = 'preview'; state.cargaSubView = 'subir';
  state.tab = 'carga'; state.ftEdit = null;
  render();
}

// ── Caso FT que no está en la app ──
const FORM_VACIO = { codigo: '', area: '', febNoPer: '', inicio: '', nombre: '', nc: '', direccion: '', ct: '', medidor: '', alimentador: '', urbanidad: '', tipoInstalacion: '', lat: '', lng: '' };
export function abrirCasoExterno() {
  const area = areaVista() || '';
  state.casoExterno = { ...FORM_VACIO, area };
  render();
}
export function cerrarCasoExterno() { state.casoExterno = null; render(); }
export function setCasoExterno(campo, valor) {
  const f = state.casoExterno; if (!f) return;
  f[campo] = campo === 'codigo' ? normalizarCodigo(valor) : String(valor ?? '').trim();
  render();
}
export async function guardarCasoExterno() {
  const f = state.casoExterno; if (!f) return;
  const error = revisarCasoExterno(f, { campanas: state.campanas || {}, reclamos: state.reclamos || {} });
  if (error) return showToast(error);
  const tipo = tipoCasoExterno(f.codigo);
  await Promise.all(Object.entries(escriturasCasoExterno(f, { campanas: state.campanas || {}, firma: firma() })).map(([ruta, v]) => set(ref(db, ruta), v)));
  state.casoExterno = null;
  showToast(`${f.codigo} registrado como caso FT${tipo === 'reclamo' ? ' (expediente de reclamo)' : ''}`);
  render();
}
