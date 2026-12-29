// Correos de los pasos de un caso FT y el de cierre de un reclamo DT con trabajos (domain/correos-caso.js): se arman con los
// datos del caso, se corrigen y se copian
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { remedicionDeCampana, remedicionDeReclamo } from '../domain/cierre-caso.js';
import { correoDePaso, htmlCorreoPaso, textoCorreoPaso } from '../domain/correos-caso.js';
import { listaExpedientes, medicionesExpediente, todosFT } from '../domain/expedientes.js';
import { trabajosExpediente } from '../domain/trabajos-dt.js';
import { hoyLocal } from '../domain/trabajo.js';
import { marcarHitoFT, marcarPasoFT } from './ft.js';
import { marcarCorreoCierre } from './trabajos-dt.js';
import { render } from '../views/render.js';

// Un reclamo DT con trabajos no es caso FT, pero su correo lleva los mismos datos: { codigo (la medición que los motivó), … }
function comoCaso(mediciones, t) {
  const m = t && mediciones.find(x => x.n === t.desde); const feb = m?.resultado?.tension?.febNoPer;
  return m ? { tipo: 'reclamo', codigo: m.codigo, caso: { resultado: { febNoPer: typeof feb === 'number' ? Math.round(feb * 10000) / 100 : null } }, trabajos: { motivo: t.motivo || '', fechas: t.lista.map(y => y.fecha) } } : null;
}
export function abrirCorreoPaso(clave, id, k) {
  const hoy = hoyLocal(); const reclamo = clave === 'reclamo'; const exp = reclamo ? { ...state.reclamos?.[id], id } : null; const mediciones = exp ? medicionesExpediente(exp, state.records, hoy) : [];
  const x = todosFT(state.campanas, state.reclamos, state.records, hoy).find(y => y.clave === clave && y.id === id) || (k === 'correoDT' && exp ? comoCaso(mediciones, trabajosExpediente(exp, mediciones)) : null); if (!x) return;
  const c = exp || x.caso; const est = (reclamo ? c.estudio : x.ft?.estudio) || {}; const sol = x.ft?.solucion || {};
  const rem = reclamo ? remedicionDeReclamo(mediciones, exp) : remedicionDeCampana(x.ft?.remedicion); const codigoRem = (reclamo && rem?.codigo) || x.remedicionInstalada?.codigo || rem?.codigo;
  const correo = correoDePaso(k, { codigo: x.codigo, nombre: c.nombre, nc: c.nc, direccion: c.direccion || c.direccionEnte, medidor: c.medidor, ds: est.trafoVerificado || est.trafoCaso || c.corte || c.ct, alimentador: est.memo?.alimentador || c.alimentador,
    febNoPer: x.caso?.resultado?.febNoPer, inicio: x.inicio, limite: x.limite, aTiempo: !!x.plazo?.detenido, hoy, memo: est.memo?.codigo || '', ri: sol.ri || '', hitos: sol.hitos || {}, trabajos: x.trabajos, remedicion: { codigo: codigoRem, febNoPer: rem?.febNoPer }, firma: state.sesionUsuario?.nombre || '' });
  // El correo de cierre dice que la remedición salió dentro: si no es así, se avisa
  const mal = k !== 'correoDT' || !rem ? '' : rem.dt === false ? 'salió fuera de tolerancia' : !rem.valida && rem.febNoPer !== null ? 'no es una medición válida' : '';
  if (correo) { state.correoPaso = { clave, id, k, codigo: x.codigo, dt: !!x.trabajos, revisar: mal && `La remedición ${codigoRem} ${mal}`, ...correo }; render(); }
}
export function cerrarCorreoPaso() { state.correoPaso = null; render(); }
export function setCorreoPaso(campo, v) { if (state.correoPaso && ['asunto', 'texto'].includes(campo)) { state.correoPaso[campo] = v; render(); } }
// Ya enviado: queda marcado el paso con la fecha de hoy
export function marcarCorreoPaso() {
  const c = state.correoPaso; if (!c) return; state.correoPaso = null;
  if (c.dt) marcarCorreoCierre(c.id); else if (c.k === 'resumen') marcarPasoFT(c.clave, c.id, c.k); else marcarHitoFT(c.clave, c.id, c.k);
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

// El correo de cierre de un caso: { enviado: { fecha, por } o null, listo: ya se puede mandar }, o null si no se cierra con
// correo (un reclamo DT al que no se le mandaron trabajos)
export function correoDeCierre(clave, id) {
  if (clave !== 'reclamo') return { enviado: state.campanas?.[clave]?.casos?.[id]?.ft?.solucion?.hitos?.correoDT || null, listo: true };
  const e = state.reclamos?.[id] && listaExpedientes({ [id]: state.reclamos[id] }, state.records, hoyLocal())[0]; const t = e?.resumen.trabajos;
  if (e?.resumen.ft) return { enviado: e.ft?.solucion?.hitos?.correoDT || null, listo: true };
  return t ? { enviado: t.correo, listo: !t.pendientes.length && !!t.rem?.resultado } : null;
}
