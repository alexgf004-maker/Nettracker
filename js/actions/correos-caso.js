// Correos de los pasos de un caso FT (domain/correos-caso.js): se arman con los datos del caso, se corrigen y se copian
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { correoDePaso, htmlCorreoPaso, textoCorreoPaso } from '../domain/correos-caso.js';
import { medicionesExpediente, todosFT } from '../domain/expedientes.js';
import { remedicionDeCampana, remedicionDeReclamo } from '../domain/memo-cierre.js';
import { hoyLocal } from '../domain/trabajo.js';
import { marcarHitoFT, marcarPasoFT } from './ft.js';
import { render } from '../views/render.js';

export function abrirCorreoPaso(clave, id, k) {
  const hoy = hoyLocal(); const x = todosFT(state.campanas, state.reclamos, state.records, hoy).find(y => y.clave === clave && y.id === id); if (!x) return;
  const reclamo = x.tipo === 'reclamo'; const c = reclamo ? state.reclamos?.[id] || {} : x.caso; const est = (reclamo ? c.estudio : x.ft?.estudio) || {}; const sol = x.ft?.solucion || {};
  const rem = reclamo ? remedicionDeReclamo(medicionesExpediente({ ...c, id }, state.records, hoy)) : remedicionDeCampana(x.ft?.remedicion);
  const correo = correoDePaso(k, { codigo: x.codigo, nombre: c.nombre, nc: c.nc, direccion: c.direccion || c.direccionEnte, medidor: c.medidor, ds: est.trafoVerificado || est.trafoCaso || c.corte || c.ct, alimentador: est.memo?.alimentador || c.alimentador,
    febNoPer: x.caso?.resultado?.febNoPer, inicio: x.inicio, limite: x.limite, hoy, memo: est.memo?.codigo || '', ri: sol.ri || '', hitos: sol.hitos || {}, remedicion: { codigo: x.remedicionInstalada?.codigo || rem?.codigo, febNoPer: rem?.febNoPer }, firma: state.sesionUsuario?.nombre || '' });
  if (correo) { state.correoPaso = { clave, id, k, codigo: x.codigo, ...correo }; render(); }
}
export function cerrarCorreoPaso() { state.correoPaso = null; render(); }
export function setCorreoPaso(campo, v) { if (state.correoPaso && ['asunto', 'texto'].includes(campo)) { state.correoPaso[campo] = v; render(); } }
// Ya enviado: queda marcado el paso con la fecha de hoy
export function marcarCorreoPaso() {
  const c = state.correoPaso; if (!c) return; state.correoPaso = null;
  if (c.k === 'resumen') marcarPasoFT(c.clave, c.id, c.k); else marcarHitoFT(c.clave, c.id, c.k);
  render();
}
export async function copiarCorreoPaso() {
  const c = state.correoPaso; if (!c) return; const texto = textoCorreoPaso(c);
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([htmlCorreoPaso(c)], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]); return showToast('Correo copiado: pégalo en Outlook'); }
  } catch { /* sin permiso para el formato: se intenta solo el texto */ }
  try { await navigator.clipboard.writeText(texto); showToast('Se copió el texto sin formato'); } catch { showToast('No se pudo copiar'); }
}
export async function copiarAsuntoPaso() { try { await navigator.clipboard.writeText(state.correoPaso.asunto); showToast('Asunto copiado'); } catch { showToast('No se pudo copiar: selecciónalo y cópialo a mano'); } }
export function abrirEnCorreoPaso() { const c = state.correoPaso; if (c) location.href = `mailto:?subject=${encodeURIComponent(c.asunto)}&body=${encodeURIComponent(textoCorreoPaso(c))}`; }
