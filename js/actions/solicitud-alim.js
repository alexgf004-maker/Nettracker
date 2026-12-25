// Solicitud de un alimentador en Word, desde el Historial de la red (domain/solicitud-alim.js): la ventana para revisar el
// texto, la descarga y la constancia de que se pidió (notasRed), que sale como aviso en los casos nuevos del alimentador
import { generarDocxSolicitud } from '../docx-memo.js';
import { descargarDocx } from '../docx.js';
import { db, push, ref } from '../firebase.js';
import { historialRed } from '../domain/historial-red.js';
import { fechaMemo } from '../domain/memo-bt.js';
import { modeloSolicitud, solicitudAlimentador } from '../domain/solicitud-alim.js';
import { hoyLocal } from '../domain/trabajo.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { fmtDate } from '../utils.js';
import { render } from '../views/render.js';
import { areaVista } from '../views/trabajo.js';
import { configCartas } from './documentos.js';
import { casosRed } from './historial-red.js';
import { imagenDeConfig } from './informe.js';

// Quién la recibe y quién la revisa se repiten: quedan en este dispositivo para la siguiente
const CLAVE = 'cpt_solicitud_alim';
const guardado = () => { try { return JSON.parse(localStorage.getItem(CLAVE) || 'null') || {}; } catch (e) { return {}; } };
// El alimentador como se ve en la pantalla (con el área elegida arriba)
export const alimentadorRed = k => { const area = areaVista(); return historialRed(casosRed().filter(c => !area || c.area === area), state.notasRed).alims.find(a => a.k === k); };

export function abrirSolicitud(k) {
  const a = alimentadorRed(k); if (!a) return; const { de, asunto, texto, solicita } = solicitudAlimentador(a); const g = guardado();
  state.solicitudAlim = { k, para: g.para || '', de, numero: '', asunto, texto, solicita, conocidos: false, anotar: true, elaboro: state.sesionUsuario?.nombre || '', reviso: g.reviso || '', mas: false }; render();
}
export function cerrarSolicitud() { state.solicitudAlim = null; render(); }
export const setSolicitud = (campo, v) => { if (state.solicitudAlim) state.solicitudAlim[campo] = v; };
export async function descargarSolicitud() {
  const f = state.solicitudAlim; const a = f && alimentadorRed(f.k); if (!a) return;
  if (!String(f.texto).trim()) return showToast('Escribe el texto de la solicitud');
  const hoy = hoyLocal(); const m = modeloSolicitud(a, f, fechaMemo(hoy)); const logo = await imagenDeConfig(configCartas().logo).catch(() => null);
  descargarDocx(generarDocxSolicitud(m, { logo }), `SOLICITUD_${f.k}_${hoy}.docx`);
  try { localStorage.setItem(CLAVE, JSON.stringify({ para: m.para, reviso: m.firmas[1].nombre })); } catch (e) { /* sin almacenamiento: se escribe otra vez */ }
  // Bajarla otra vez el mismo día (para corregir algo) no la anota dos veces
  const nueva = f.anotar && !a.abiertas.some(n => n.solicitud === m.asunto && n.fecha === hoy);
  if (nueva) push(ref(db, `notasRed/${f.k}`), { texto: `Solicitado el ${fmtDate(hoy)}: ${m.asunto}${m.para ? `, a ${m.para}` : ''}${m.codigo ? ` (${m.codigo})` : ''}`, fecha: hoy, por: state.sesionUsuario?.nombre || '', solicitud: m.asunto });
  state.solicitudAlim = null; render(); showToast(`Solicitud descargada en Word${nueva ? `. Quedó anotada en el ${f.k}` : ''}`);
}
