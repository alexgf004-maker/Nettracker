// Seguimiento FT: aviso a DELSUR, ruta de solución, bitácora, compensación informada y remedición
import { db, get, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { flujoBT, hoyLocal } from '../domain/trabajo.js';
import { leerTension } from '../domain/reclamo.js';
import { comprimir, descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';
import { analizarRemedicion, fechaDeInicioTXT, kmlFT, mesFT, puntosFT } from '../domain/ft.js';
import { listaFTVista, mesFTElegido } from '../views/ft.js';
import { bajarTexto } from './resultados.js';
import { fotosGuardadasCaso, quitarFotosCaso } from './fotos-memo.js';

// clave 'reclamo': el FT es de un expediente de reclamo (reclamos/{id}/ft)
const ruta = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}/ft` : `campanas/${clave}/casos/${id}/ft`);
const ftActual = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id]?.ft : state.campanas?.[clave]?.casos?.[id]?.ft);
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });

export function setControlFiltro(f) { state.controlFiltro = f; state.controlBuscar = ''; render(); }
export function setControlBuscar(v) { state.controlBuscar = v; render(); }
// Tabla de la compu: tocar el título de una columna ordena por ella; otra vez, al revés
export function ordenarControlPor(col) { const o = state.controlOrden || { col: 'plazo', dir: 1 }; state.controlOrden = { col, dir: o.col === col ? -o.dir : 1 }; render(); }
// Al pasar de celular a compu (o al revés) cambia entre lista y tabla
window.matchMedia?.('(min-width: 1024px)').addEventListener?.('change', () => { if (state.tab === 'control') render(); });
export function abrirControlReclamo(id) { state.controlReclamo = id; state.ftNota = ''; render(); }
export function cerrarControlReclamo() { state.controlReclamo = null; render(); }
export function abrirFT(clave, id) { state.ftEdit = { clave, id }; state.ftNota = ''; state.remLectura = null; render(); }
export function cerrarFT() { state.ftEdit = null; state.remLectura = null; render(); }

export function marcarAvisoFT(clave, id) {
  set(ref(db, ruta(clave, id) + '/aviso'), firma()).then(() => showToast('Aviso a DELSUR registrado'));
}
export function quitarAvisoFT(clave, id) {
  if (!confirm('¿Quitar el registro del aviso?')) return;
  remove(ref(db, ruta(clave, id) + '/aviso'));
}
// Pasos que se marcan con fecha y quién: sistema, resumen (Resumen punto medido) y fotos (fotos de los trabajos en MEMOS)
export function marcarPasoFT(clave, id, paso) {
  const msg = { sistema: 'Caso subido al sistema', resumen: 'Resumen punto medido enviado', fotos: 'Fotos subidas a MEMOS' }[paso] || 'Paso registrado';
  set(ref(db, ruta(clave, id) + '/' + paso), firma()).then(() => showToast(msg));
}
export function quitarPasoFT(clave, id, paso) {
  if (!confirm('¿Quitar este paso como hecho?')) return;
  remove(ref(db, ruta(clave, id) + '/' + paso));
}
// Pasos de la solución (Control de casos): con fecha (hoy si no se elige otra) y quién; ejecConfirmada lleva la fecha
// programada de la ejecución
export function marcarHitoFT(clave, id, hito, fecha = null, extra = {}) {
  if (hito === 'ejecConfirmada' && !extra.programada) return showToast('Elige la fecha programada de la ejecución');
  set(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`), { ...firma(), ...(fecha ? { fecha } : {}), ...extra }).then(() => showToast('Paso registrado'));
}
export function fechaHitoFT(clave, id, hito, campo, valor) {
  if (!valor) return;
  update(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`), { [campo]: valor });
}
export function quitarHitoFT(clave, id, hito) {
  if (!confirm('¿Quitar este paso como hecho?')) return;
  remove(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`));
}
export function setSolucionFT(clave, id, campo, valor) {
  update(ref(db, `${ruta(clave, id)}/solucion`), { [campo]: String(valor ?? '').trim() || null });
}
export function setRutaFT(clave, id, valor) { update(ref(db, ruta(clave, id)), { ruta: valor || null }); }
export function setCompensacionFT(clave, id, valor) {
  const v = String(valor || '').trim().replace(',', '.');
  if (v && Number.isNaN(Number(v))) return showToast('La compensación debe ser un número');
  update(ref(db, ruta(clave, id)), { compensacionDiaria: v ? Number(v) : null });
}

export function agregarNotaFT(clave, id) {
  const texto = String(state.ftNota || '').trim();
  if (!texto) return;
  const notas = [...(ftActual(clave, id)?.notas || []), { ...firma(), texto }];
  update(ref(db, ruta(clave, id)), { notas }).then(() => showToast('Nota agregada'));
  state.ftNota = '';
  render();
}

// Resultado de la remedición: solo "normalizado" cierra el caso
export function setRemedicionFT(clave, id, campo, valor) {
  update(ref(db, ruta(clave, id) + '/remedicion'), { [campo]: valor === '' ? null : valor, ...(campo === 'normalizado' ? { registradoPor: state.sesionUsuario?.nombre || '' } : {}) });
  // Al cerrar el caso se ofrece quitar las fotos del memo (pedido del equipo); si no, queda el botón en Cerrados
  if (campo === 'normalizado' && valor === true && fotosGuardadasCaso(clave, id)) setTimeout(() => quitarFotosCaso(clave, id, { alCerrar: true }), 300);
}
export function quitarFotosCerrado(clave, id) { quitarFotosCaso(clave, id); }

// Lista o mapa en Seguimiento FT
export function setFTMes(k) { state.ftMes = k || ''; render(); }
export function setFTVista(v) { state.ftVista = v === 'mapa' ? 'mapa' : 'lista'; render(); }
// KML de los FT abiertos (los que se ven, según el área) para importarlo en Google My Maps
export function bajarKMLFT() {
  const lista = listaFTVista(); const mes = mesFTElegido(lista);
  const { puntos, sinGPS } = puntosFT(lista.filter(x => !mes || mesFT(x) === mes), state.records);
  if (!puntos.length) return showToast('No hay casos FT abiertos con GPS');
  const f = hoyLocal().split('-').reverse().join('-');
  bajarTexto(`FT abiertos ${f}.kml`, kmlFT(puntos, `FT abiertos al ${f.replace(/-/g, '/')}`));
  showToast(`KML con ${puntos.length} ${puntos.length === 1 ? 'caso' : 'casos'}${sinGPS.length ? ` · ${sinGPS.length} sin GPS no van: ${sinGPS.join(', ')}` : ''}`);
}

// ── REMEDICIÓN: análisis del TXT (casos de campaña, MT y BT) ──
// El resultado va en ft/remedicion/analisis y el TXT comprimido en archivosRemedicion/{clave}/{id}. Si el código o la
// fecha de la remedición están vacíos, se llenan con el nombre del archivo y el inicio del TXT. Solo se SUGIERE la
// respuesta de "¿Se normalizó?" (confirmado).
export async function subirTXTRemedicionFT(clave, id, files) {
  const f = files?.[0]; const caso = state.campanas?.[clave]?.casos?.[id];
  if (!f || !caso) return;
  const texto = await f.text();
  const a = analizarRemedicion(f.name, texto, caso, flujoBT(state.campanas[clave].area));
  const rem = caso.ft?.remedicion || {};
  await set(ref(db, `archivosRemedicion/${clave}/${id}`), { nombre: f.name, gz: await comprimir(texto) });
  await update(ref(db, ruta(clave, id) + '/remedicion'), {
    analisis: { ...a, por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() },
    ...(rem.codigo ? {} : { codigo: a.archivo.toUpperCase() }), ...(rem.fecha || !fechaDeInicioTXT(a.inicio) ? {} : { fecha: fechaDeInicioTXT(a.inicio) }),
  });
  state.remLectura = { clave, id, d: leerTension(texto) };
  showToast(`${f.name}: ${a.medicion === 'valida' ? `FebNoPer ${a.febNoPer ?? '—'} %` : a.estado.toLowerCase()}`);
  render();
}
// Gráfica de la remedición: se lee el TXT guardado al pedirla
export async function verGraficaRemedicionFT(clave, id) {
  const gz = (await get(ref(db, `archivosRemedicion/${clave}/${id}`))).val()?.gz;
  if (!gz) return showToast('No está guardado el TXT de la remedición: súbelo de nuevo');
  state.remLectura = { clave, id, d: leerTension(await descomprimir(gz)) };
  render();
}
