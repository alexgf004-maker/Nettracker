// Seguimiento FT: aviso a DELSUR, pasos de la solución, bitácora, compensación informada y remedición
import { db, get, ref, remove, set, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { flujoBT, hoyLocal, nombreCampana } from '../domain/trabajo.js';
import { fmtDate } from '../utils.js';
import { leerTension } from '../domain/reclamo.js';
import { completarHorasFT, comprimir, descomprimir } from './analisis-reclamo.js';
import { render } from '../views/render.js';
import { codigoDeArchivo } from '../domain/archivos-recibidos.js';
import { deOtroCaso, codigoQueSigue, codigoUltima, esRemedicionDe, ponerRemedicion, remedicionesCaso, sacarRemedicion } from '../domain/remediciones-caso.js';
import { eliminarConCopia } from './papelera.js';
import { aplicarCambio } from '../domain/cambio-local.js';
import { analizarRemedicion, DIAS_SOLUCION_FT, fechaDeInicioTXT, kmlFT, mesFT, puntosFT } from '../domain/ft.js';
import { listaFTVista, mesFTElegido } from '../views/ft.js';
import { aConstruccion, bitacoraControl } from '../domain/control.js';
import { todosFT } from '../domain/expedientes.js';
import { abrirEstudio } from './estudio.js';
import { abrirExpediente, setExpedienteVista } from './expedientes.js';
import { bajarTexto } from './resultados.js';
import { fotosGuardadasCaso, quitarFotosCaso } from './fotos-memo.js';
import { agregarA } from '../domain/listas.js';
import { abrirArreglo } from './historial-red.js';

// clave 'reclamo': el FT es de un expediente de reclamo (reclamos/{id}/ft)
const ruta = (clave, id) => (clave === 'reclamo' ? `reclamos/${id}/ft` : `campanas/${clave}/casos/${id}/ft`);
const ftActual = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id]?.ft : state.campanas?.[clave]?.casos?.[id]?.ft);
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });

export function setControlFiltro(f) { state.controlVista = 'casos'; state.controlFiltro = f; state.controlBuscar = ''; state.controlGrupos = {}; render(); }
// "Mis pendientes": la etapa que se tocó ('todos': la lista completa por urgencia)
export function verEtapaControl(k) {
  state.controlEtapa = k; state.controlGrupos = {}; render();
  // En el celular los casos quedan debajo de los números: se baja hasta ellos
  if (!window.matchMedia?.('(min-width: 1024px)').matches) document.querySelector('.control .ctl-grupos')?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
export function verGrupoControl(k, abrir) { state.controlGrupos = { ...state.controlGrupos, [k]: abrir }; render(); }
export function setControlBuscar(v) { state.controlBuscar = v; render(); }
// En la compu: tocar el título de una columna ordena por ella los casos de cada grupo; otra vez, al revés
export function ordenarControlPor(col) { const o = state.controlOrden || { col: 'plazo', dir: 1 }; state.controlOrden = { col, dir: o.col === col ? -o.dir : 1 }; render(); }
// Al pasar de celular a compu (o al revés) cambian los reportes y el orden
window.matchMedia?.('(min-width: 1024px)').addEventListener?.('change', () => { if (state.tab === 'control' || state.ftEdit) render(); });
window.matchMedia?.('(min-width: 1380px)').addEventListener?.('change', () => { if (state.ftEdit) render(); });
// Pronóstico del día 90 de un caso, con las fechas para llegar
export function verPronostico(clave, id) { state.pronostico = { clave, id }; render(); }
export function cerrarPronostico() { state.pronostico = null; render(); }
export function abrirControlReclamo(id) { state.controlReclamo = id; state.ftNota = ''; render(); }
export function cerrarControlReclamo() { state.controlReclamo = null; render(); }
// Pantalla de un caso FT: reemplaza a la que la abrió (tab) y al volver queda donde estaba
let alturaAntes = 0;
export function abrirFT(clave, id) {
  if (!state.ftEdit) alturaAntes = window.scrollY;
  state.ftEdit = { clave, id, tab: state.tab, vista: 'traza', paso: null, solucion: false, registrar: false, fechas: {}, todas: false };
  state.ftNota = ''; state.remLectura = null; render(); window.scrollTo(0, 0);
  if (clave === 'reclamo') completarHorasFT(todosFT({}, { [id]: state.reclamos?.[id] }, state.records, hoyLocal()));
}
// Al entrar a Seguimiento FT o a Control de casos: las horas de los que se colocaron cerca del día 90, para saber si se penalizaron
export const horasDelDia90 = () => completarHorasFT(todosFT({}, state.reclamos, state.records, hoyLocal()).filter(x => x.plazo?.puesta && Math.abs(x.plazo.dia - DIAS_SOLUCION_FT) <= 1));
export function cerrarFT() { state.ftEdit = null; state.remLectura = null; render(); window.scrollTo(0, alturaAntes); }
const enCaso = cambios => { if (!state.ftEdit) return; Object.assign(state.ftEdit, cambios); render(); };
export const verCasoFT = vista => enCaso({ vista });
// La medición original que falta: en el celular está en Datos; en la compu, más abajo en la misma pantalla
export function irASubirMedicionFT() { verCasoFT('datos'); document.querySelector('.cft-medicion')?.scrollIntoView({ block: 'center' }); }
export const verPasoFT = k => enCaso({ paso: state.ftEdit?.paso === k ? null : k });
export const verBitacoraFT = () => enCaso({ todas: true });
export const abrirSinRegistrarFT = () => enCaso({ registrar: !state.ftEdit?.registrar });
// Editar la solución: en el celular está en Datos
export function editarSolucionFT(si) {
  enCaso({ solucion: !!si, vista: 'datos' });
  if (si) document.querySelector('.cft-solucion')?.scrollIntoView({ block: 'center' });
}
export const avisoFT = texto => showToast(texto);
// Fechas de los pasos que se hicieron y no se registraron: se guardan todas juntas
export function setFechaSinRegistrarFT(k, v) {
  if (v && v > hoyLocal()) { showToast('La fecha no puede ser después de hoy'); v = ''; }
  enCaso({ fechas: { ...state.ftEdit?.fechas, [k]: v || undefined } });
}
export function guardarSinRegistrarFT(clave, id) {
  const fechas = Object.entries(state.ftEdit?.fechas || {}).filter(([, f]) => f); if (!fechas.length) return;
  const por = state.sesionUsuario?.nombre || '';
  update(ref(db, `${ruta(clave, id)}/solucion/hitos`), Object.fromEntries(fechas.map(([k, fecha]) => [k, { fecha, por }]))).then(() => showToast(fechas.length === 1 ? 'Paso registrado' : `${fechas.length} pasos registrados`));
  enCaso({ fechas: {}, registrar: false });
}
// Estudio de varios puntos (solo BT); ir: 'memo' lo abre en el memo
export function estudioCasoFT(clave, id, ir = '') {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id); if (!x) return;
  const e = x.tipo === 'reclamo' ? state.reclamos?.[id] || {} : x.caso;
  return abrirEstudio(x.tipo === 'reclamo' ? 'reclamo' : 'campana', clave, id, { codigo: x.codigo, trafoCaso: e.ct || e.corte || '', ir });
}
export function expedienteCasoFT(id, vista) { window.switchTab('reclamos'); abrirExpediente(id); setExpedienteVista(vista); }
// Avance como sale en el cuadro de CPT DELSUR
export async function copiarAvanceFT(clave, id) {
  const x = todosFT(state.campanas, state.reclamos, state.records, hoyLocal()).find(y => y.clave === clave && y.id === id);
  const t = x && bitacoraControl(x)[0]?.texto; if (!t) return;
  try { await navigator.clipboard.writeText(t); showToast('Avance copiado'); } catch { showToast('No se pudo copiar'); }
}
// Número del memo en MT (en BT lo pone el estudio con su correlativo); es el "COD CPT" del MCI
export function setMemoFT(clave, id, valor) {
  update(ref(db, `${clave === 'reclamo' ? `reclamos/${id}` : ruta(clave, id)}/estudio/memo`), { codigo: String(valor || '').trim() || null });
}

// fecha: la elegida al tocar el paso; si no, hoy
export function marcarAvisoFT(clave, id, fecha = null) {
  set(ref(db, ruta(clave, id) + '/aviso'), { ...firma(), ...(fecha ? { fecha } : {}) }).then(() => showToast('Aviso a DELSUR registrado'));
}
export function quitarAvisoFT(clave, id) {
  if (!confirm('¿Quitar el registro del aviso?')) return;
  remove(ref(db, ruta(clave, id) + '/aviso'));
}
// Pasos que se marcan con fecha y quién: sistema, resumen (Resumen punto medido) y fotos (fotos de los trabajos en MEMOS)
export function marcarPasoFT(clave, id, paso, fecha = null) {
  const msg = { sistema: 'Caso subido al sistema', resumen: 'Resumen punto medido enviado', fotos: 'Fotos subidas a MEMOS' }[paso] || 'Paso registrado';
  set(ref(db, ruta(clave, id) + '/' + paso), { ...firma(), ...(fecha ? { fecha } : {}) }).then(() => showToast(msg));
}
export function fechaPasoFT(clave, id, paso, fecha) {
  if (fecha) update(ref(db, ruta(clave, id) + '/' + paso), { fecha });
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
  // Con el trabajo hecho se pregunta si resolvió el problema o quedó algo pendiente en la red
  if (hito === 'ejecutado' && !ftActual(clave, id)?.solucion?.arreglo) abrirArreglo(clave, id);
}
export function fechaHitoFT(clave, id, hito, campo, valor) {
  if (!valor) return; const s = ftActual(clave, id)?.solucion; const enFNE = hito === 'ejecSolicitada' && s?.fne && !aConstruccion(s);
  update(ref(db, `${ruta(clave, id)}/solucion`), { [`hitos/${hito}/${campo}`]: valor, ...(enFNE ? { 'fne/fecha': valor } : {}) });
}
export function quitarHitoFT(clave, id, hito) {
  if (!confirm('¿Quitar este paso como hecho?')) return;
  const s = ftActual(clave, id)?.solucion; if (hito === 'ejecSolicitada' && s?.fne) return update(ref(db, `${ruta(clave, id)}/solucion`), { 'hitos/ejecSolicitada': null, fne: null });
  remove(ref(db, `${ruta(clave, id)}/solucion/hitos/${hito}`));
}
export function setSolucionFT(clave, id, campo, valor) {
  update(ref(db, `${ruta(clave, id)}/solucion`), { [campo]: String(valor ?? '').trim() || null });
}
export function setCompensacionFT(clave, id, valor) {
  const v = String(valor || '').trim().replace(',', '.');
  if (v && Number.isNaN(Number(v))) return showToast('La compensación debe ser un número');
  update(ref(db, ruta(clave, id)), { compensacionDiaria: v ? Number(v) : null });
}

// Desde cuándo corren los 90 días de un caso traído (medido antes de la app): su fecha solo está en el caso
export function setInicioFT(clave, id, valor) {
  const r = clave === 'reclamo'; const c = r ? state.reclamos?.[id]?.ftExterno : state.campanas?.[clave]?.casos?.[id]?.externo; const f = String(valor || '').slice(0, 10); if (!c || f === c.inicio) return;
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(f) || f > hoyLocal()) { render(); return showToast('Escribe una fecha que ya haya pasado', { error: true }); }
  if (c.inicio && !confirm(`¿Cambiar el inicio de los 90 días del ${fmtDate(c.inicio)} al ${fmtDate(f)}? Cambian el plazo y la compensación.`)) return render();
  update(ref(db, `${ruta(clave, id).replace(/\/ft$/, '')}/${r ? 'ftExterno' : 'externo'}`), { inicio: f }).then(() => showToast('Fecha de inicio cambiada'));
}
// Desde Cuadre se abre el caso FT; si lo que falla es la fecha, con el dato listo para corregir
export function abrirFTDeCuadre(clave, id, fecha) {
  abrirFT(clave, id); if (!fecha || !state.ftEdit) return; Object.assign(state.ftEdit, { vista: 'datos', solucion: true }); render(); document.getElementById('cft-inicio')?.scrollIntoView({ block: 'center' });
}
// Un caso traído que está repetido, o uno que quedó a medias (Control de casos, Cuadre). Queda copia en Eliminados
export function quitarDeCuadre(clave, id) {
  const r = clave === 'reclamo'; const c = r ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id]; if (!c) return; const g = state.campanas?.[clave];
  const cual = `${c.codigo || c.codigoEnte || id}${r || !g?.mes ? '' : ` de la campaña de ${nombreCampana(g)}`}`;
  if (!confirm(`¿Quitar ${cual}? Se va con sus pasos y sus notas. Queda una copia en Eliminados.`)) return;
  eliminarConCopia(r ? 'Reclamo' : 'Caso', [c.codigo || c.codigoEnte || id, c.nombre].filter(Boolean).join(', '), [r ? `reclamos/${id}` : `campanas/${clave}/casos/${id}`]).then(() => showToast('Quitado. Hay copia en Eliminados'));
}

export function agregarNotaFT(clave, id) {
  const texto = String(state.ftNota || '').trim();
  if (!texto) return;
  const notas = agregarA(ftActual(clave, id)?.notas, { ...firma(), texto });
  update(ref(db, ruta(clave, id)), { notas }).then(() => showToast('Nota agregada'));
  state.ftNota = '';
  render();
}

// Resultado de la remedición: solo "normalizado" cierra el caso
export function setRemedicionFT(clave, id, campo, valor) {
  if (campo === 'codigo' && valor) { const c = casoDe(clave, id); const otro = deOtroCaso(valor, c?.codigo, c?.codigoEnte); if (otro) { render(); return showToast(`${otro}, no es de este caso`, { error: true }); } }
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
// Se guardan todas (domain/remediciones-caso.js): el resultado en ft/remedicion (la última) o ft/remediciones/{codigo}, y el
// TXT comprimido en archivosRemedicion/{clave}/{id}, con los de las anteriores en otras/{codigo}. Si la fecha está vacía se
// llena con el inicio del TXT. Solo se SUGIERE la respuesta de "¿Se normalizó?" (confirmado).
const casoDe = (clave, id) => (clave === 'reclamo' ? state.reclamos?.[id] : state.campanas?.[clave]?.casos?.[id]);
const rutaTXT = (clave, id) => `archivosRemedicion/${clave}/${id}`;
const firmado = a => ({ ...a, por: state.sesionUsuario?.nombre || '', fecha: hoyLocal() });
// para: código que se espera (al cambiar el TXT de una); si el nombre del archivo dice otro del mismo caso, manda el nombre
export async function subirTXTRemedicionFT(clave, id, files, para = '') {
  const lista = [...(files || [])]; if (!lista.length || !state.campanas?.[clave]?.casos?.[id]) return;
  const dice = []; let ultimo = null; let { ft } = state.campanas[clave].casos[id]; // lo que se va guardando: con varios archivos no se espera a que vuelva de la base
  for (const f of lista.sort((a, b) => a.name.localeCompare(b.name))) {
    const caso = state.campanas?.[clave]?.casos?.[id]; if (!caso) return;
    const codigo = caso.codigo || caso.codigoEnte; const suyo = codigoDeArchivo(f.name); const deEste = esRemedicionDe(suyo, codigo);
    const otro = deEste ? '' : deOtroCaso(suyo, codigo, caso.codigoEnte); if (otro) { showToast(`${otro}, no es de este caso (${codigo}). Si el nombre está mal, corrígeselo al archivo`, { error: true }); continue; }
    const escrito = ft?.remedicion?.codigo; const cual = deEste ? suyo : (!para && !codigoUltima(codigo, ft) && !deOtroCaso(escrito, codigo, caso.codigoEnte) && codigoDeArchivo(escrito)) || (para && !deOtroCaso(para, codigo, caso.codigoEnte) && para) || codigoQueSigue(codigo, ft);
    if (!cual) { showToast('Ya no caben más remediciones en este caso'); continue; }
    if (!deEste && !confirm(`El archivo se llama ${f.name} y el caso es ${codigo}. ¿Guardarlo como su remedición ${cual}?`)) continue;
    const texto = await f.text(); const a = analizarRemedicion(`${cual}.TXT`, texto, caso, flujoBT(state.campanas[clave].area));
    const { ultima, pasa, cambios } = ponerRemedicion(codigo, ft, { codigo: cual, fecha: fechaDeInicioTXT(a.inicio) || '', analisis: firmado(a) });
    const nuevo = { nombre: f.name, gz: await comprimir(texto) };
    // La que pasa a las anteriores se lleva su TXT: se lee antes de escribir encima
    let antes = null; if (pasa) try { antes = (await get(ref(db, rutaTXT(clave, id)))).val(); } catch { showToast(`Sin señal no se puede guardar la ${cual}: falta leer el TXT de la ${pasa}`); break; }
    await update(ref(db, rutaTXT(clave, id)), ultima ? { ...nuevo, ...(antes?.gz ? { [`otras/${pasa}`]: { nombre: antes.nombre || pasa, gz: antes.gz } } : {}), ...(cambios[`remediciones/${cual}`] === null ? { [`otras/${cual}`]: null } : {}) } : { [`otras/${cual}`]: nuevo });
    await update(ref(db, ruta(clave, id)), cambios); ft = aplicarCambio(ft || {}, { op: 'update', valor: cambios });
    ultimo = { clave, id, codigo: cual, d: leerTension(texto) };
    dice.push(`${cual}: ${a.medicion === 'valida' ? `FebNoPer ${a.febNoPer ?? '—'} %` : a.estado.toLowerCase()}`);
  }
  if (!ultimo) return;
  state.remLectura = ultimo;
  if (state.ftEdit?.clave === clave && state.ftEdit.id === id) Object.assign(state.ftEdit, { paso: 'remedicion', vista: 'traza' }); // que se vea lo que dio
  showToast(dice.join(' · '));
  render();
}
// La instalación o la urbanidad que el Excel no trae: queda en el caso y se vuelven a calcular sus remediciones (y la inicial, si está)
export async function datoRemedicionFT(clave, id, campo, valor) {
  if (!valor) return; await (campo === 'urbanidad' ? window.corregirDatoMedicion(clave, id, 'urbanidad', valor) : window.corregirInstalacionBT(clave, id, valor));
  const caso = state.campanas?.[clave]?.casos?.[id]; const todas = caso ? remedicionesCaso(caso.codigo || caso.codigoEnte, caso.ft) : []; if (!todas.length) return;
  const txt = (await get(ref(db, rutaTXT(clave, id)))).val() || {}; const cambios = {};
  for (const r of todas) {
    const gz = r.ultima ? txt.gz : txt.otras?.[r.codigo]?.gz; if (!gz) continue;
    cambios[r.ultima ? 'remedicion/analisis' : `remediciones/${r.codigo}/analisis`] = firmado(analizarRemedicion(`${r.codigo}.TXT`, await descomprimir(gz), caso, flujoBT(state.campanas[clave].area)));
  }
  if (Object.keys(cambios).length) await update(ref(db, ruta(clave, id)), cambios);
  render();
}
// Gráfica de una remedición: se lee el TXT guardado al pedirla
export async function verGraficaRemedicionFT(clave, id, codigo) {
  const caso = state.campanas?.[clave]?.casos?.[id]; const r = remedicionesCaso(caso?.codigo || caso?.codigoEnte, caso?.ft).find(x => x.codigo === codigo);
  const txt = (await get(ref(db, rutaTXT(clave, id)))).val(); const gz = r && !r.ultima ? txt?.otras?.[codigo]?.gz : txt?.gz;
  if (!gz) return showToast('No está guardado el TXT de la remedición: súbelo de nuevo');
  state.remLectura = { clave, id, codigo, d: leerTension(await descomprimir(gz)) };
  render();
}
// Quitar una que se subió por error (queda en Eliminados y cambios). Si era la última, la anterior vuelve a ser la que decide
export async function quitarRemedicionFT(clave, id, codigo) {
  const caso = casoDe(clave, id); const de = caso?.codigo || caso?.codigoEnte; const p = caso && sacarRemedicion(de, caso.ft, codigo); if (!p) return;
  const abre = p.sola && caso.ft.remedicion.normalizado === true ? ' El caso vuelve a quedar abierto.' : '';
  if (!confirm(`¿Quitar la remedición${codigo ? ` ${codigo}` : ''} de este caso?${p.sola ? ` Se van su fecha, su TXT y lo que se respondió, con copia en Eliminados.${abre}` : ''}${p.vuelve ? ` La ${p.vuelve} vuelve a ser la que decide.` : ''}`)) return;
  const base = rutaTXT(clave, id);
  if (p.sola) {
    await eliminarConCopia('Remedición', [codigo, caso.nombre].filter(Boolean).join(', '), [`${ruta(clave, id)}/remedicion`, ...(clave === 'reclamo' ? [] : [base])]);
    state.remLectura = null; showToast('Remedición quitada. Hay copia en Eliminados'); return render();
  }
  const txt = (await get(ref(db, base))).val() || {};
  if (p.vuelve) { // primero pasa a las anteriores, y de ahí se borra con su copia
    const { codigo: _, ...r } = remedicionesCaso(de, caso.ft).find(x => x.codigo === codigo); delete r.ultima; const v = txt.otras?.[p.vuelve];
    await update(ref(db, base), { nombre: v?.nombre || null, gz: v?.gz || null, [`otras/${p.vuelve}`]: null, ...(txt.gz ? { [`otras/${codigo}`]: { nombre: txt.nombre || codigo, gz: txt.gz } } : {}) });
    await update(ref(db, ruta(clave, id)), { ...p.cambios, [`remediciones/${codigo}`]: r });
  }
  await eliminarConCopia('Remedición', `${codigo}, ${caso.nombre || ''}`, [`${ruta(clave, id)}/remediciones/${codigo}`, `${base}/otras/${codigo}`]);
  state.remLectura = null; showToast(`Remedición ${codigo} quitada`); render();
}
