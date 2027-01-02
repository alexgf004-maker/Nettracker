// Traer los casos del equipo desde el MCI y el Control general (pantalla views/traer-casos.js, reglas domain/traer-casos.js).
// state.traer = { mci, control: { nombre, … } lo leído, casos, elegido: { código: { k: valor } }, abierto: { grupo: true },
//   todas: ver todo lo que hay por decidir, leyendo, guardando, listo: { n }, ultimo: lo que se trajo antes (para deshacerlo) }
import { db, get, push, ref, transformar, update } from '../firebase.js';
import { aplicarCambio } from '../domain/cambio-local.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { DIAS_SOLUCION_FT } from '../domain/ft.js';
import { instalacionDeCaso } from '../domain/resultados.js';
import { hoyLocal } from '../domain/trabajo.js';
import { esControlGeneral, esMCI, leerControlGeneral, leerMCI, planDeshacer, planTraerCasos, registroDe, unirCasos } from '../domain/traer-casos.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { cuantos } from '../utils.js';
import { render } from '../views/render.js';
import { leerArchivo } from './campanas.js';
import { SIN_SENAL } from './codigos-cpt.js';
import { sinConexion } from './conexion.js';

const FILAS = 3000; // el control tiene hojas con cientos de miles de filas vacías
const firma = () => ({ fecha: hoyLocal(), por: state.sesionUsuario?.nombre || '' });
export const interfazTraer = () => (state.traer ??= { elegido: {}, abierto: {} });
const poner = v => { Object.assign(interfazTraer(), v); render(); };

export async function abrirTraerCasos() {
  state.traer = null; window.switchTab('traer'); if (state.tab !== 'traer') return;
  const u = interfazTraer(); window.scrollTo(0, 0);
  try { const s = await get(ref(db, 'config/traerCasos')); const l = Object.entries(s.val() || {}).map(([id, x]) => ({ id, ...x })).filter(x => !x.deshecho).sort((a, b) => a.t - b.t); if (state.traer === u && l.length) poner({ ultimo: l.at(-1) }); } catch (e) { console.warn(e); }
}

// Se pueden elegir los dos juntos o uno primero y el otro después
export async function leerTraer(archivos) {
  const l = [...(archivos || [])]; const u = interfazTraer(); if (!l.length || u.leyendo) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería de Excel. Revisa la conexión.');
  poner({ leyendo: true, listo: null }); await new Promise(ok => setTimeout(ok, 30)); // que se alcance a ver que está leyendo
  const no = [];
  for (const f of l) {
    try {
      const libro = await leerArchivo(f, FILAS);
      if (esMCI(libro)) u.mci = { archivo: f.name, ...leerMCI(libro) }; else if (esControlGeneral(libro)) u.control = { archivo: f.name, ...leerControlGeneral(libro) }; else no.push(f.name);
    } catch (e) { console.warn(e); no.push(f.name); }
  }
  u.leyendo = false; if (u.mci && u.control) Object.assign(u, { casos: unirCasos(u.mci, u.control), elegido: {}, abierto: {}, todas: false });
  if (state.traer === u) render(); if (no.length) showToast(`${no.join(', ')}: no es el MCI ni el Control general`, { error: true });
}
export const otrosArchivosTraer = () => poner({ mci: null, control: null, casos: null, elegido: {}, abierto: {} });
export function elegirTraer(codigo, k, valor) { const e = interfazTraer().elegido; e[codigo] = { ...e[codigo], [k]: valor }; render(); }
export function verGrupoTraer(k) { const a = interfazTraer().abierto; a[k] = !a[k]; render(); }
export const verTodasTraer = () => poner({ todas: !interfazTraer().todas });

export function planVista() {
  const u = interfazTraer(); if (!u.casos) return null; const hoy = hoyLocal();
  const expedientes = new Map(listaExpedientes(state.reclamos, state.records, hoy).map(e => [e.id, e])); const ft = new Map(todosFT(state.campanas, state.reclamos, state.records, hoy).map(x => [`${x.clave}|${x.id}`, x])); const de = ya => ft.get(`${ya.clave}|${ya.id}`);
  return planTraerCasos(u.casos, { campanas: state.campanas || {}, reclamos: state.reclamos || {}, elegido: u.elegido, archivo: u.control.archivo, firma: firma(), hoy,
    medidoAqui: ya => (ya.clave === 'reclamo' ? !!expedientes.get(ya.id)?.resumen.mediciones.some(m => m.inst) : !!instalacionDeCaso(ya.c, state.records)), esFT: ya => !!de(ya), sinAnalizar: ya => { const m = expedientes.get(ya.id)?.resumen.mediciones[0]; return !!m && !m.resultado?.tension && (!m.inst || !!m.inst.retirado); }, casoFT: ya => de(ya) || null, abierto: ya => !!de(ya) && !de(ya).cerrado });
}

// Una sola escritura por campaña y otra para los reclamos
export function escribir(rutas) {
  const m = new Map();
  Object.entries(rutas).forEach(([ruta, v]) => { const p = ruta.split('/'); const n = p[0] === 'reclamos' ? 1 : 2; const raiz = p.slice(0, n).join('/'); m.set(raiz, { ...(m.get(raiz) || {}), [p.slice(n).join('/')]: v }); });
  return Promise.all([...m].map(([raiz, v]) => update(ref(db, raiz), v)));
}
export async function guardarTraer() {
  const u = interfazTraer(); const p = planVista(); if (!p?.total || u.guardando) return;
  if (sinConexion()) return showToast(SIN_SENAL, { error: true });
  poner({ guardando: true });
  try {
    // Primero cómo deshacerlo: si se corta a la mitad, se puede quitar lo que alcanzó a entrar
    const r = { ...firma(), t: Date.now(), n: p.total, archivos: [u.mci.archivo, u.control.archivo], rutas: registroDe(p.escribir) };
    const { key } = await push(ref(db, 'config/traerCasos'), r); await escribir(p.escribir);
    for (const [anio, n] of Object.entries(p.ultimos)) await transformar(ref(db, `config/memoBT/ultimos/${anio}`), x => Math.max(Number(x) || 0, n));
    state.traer = { elegido: {}, abierto: {}, ultimo: { id: key, ...r }, listo: { activos: p.activos.length, cerrados: p.cerrados.length, completan: p.completan.length } }; render(); window.scrollTo(0, 0);
  } catch (e) { console.error(e); u.guardando = false; render(); showToast('No se pudo guardar: ' + e.message, { error: true }); }
}

const leerDe = ruta => { const [a, ...p] = ruta.split('/'); return p.reduce((v, k) => v?.[k], state[a]); };
export async function deshacerTraer() {
  const u = interfazTraer(); const x = u.ultimo; if (!x || u.guardando) return;
  const conMedicion = new Set(listaExpedientes(state.reclamos, state.records, hoyLocal()).filter(e => e.resumen.mediciones.some(m => m.inst || m.puntos.length)).map(e => e.id)); const medido = id => conMedicion.has(id); if (sinConexion()) return showToast(SIN_SENAL, { error: true });
  const { quitar, quedan } = planDeshacer(Object.values(x.rutas || {}), leerDe, medido); const n = Object.keys(quitar).length;
  if (!confirm(`¿Quitar los ${x.n} casos que se trajeron?${quedan.length ? ` ${cuantos(quedan.length, 'caso ya se trabajó', 'casos ya se trabajaron')} en la app y se queda${quedan.length === 1 ? '' : 'n'}: ${quedan.slice(0, 6).join(', ')}${quedan.length > 6 ? '…' : ''}.` : ''}`)) return;
  poner({ guardando: true });
  try { if (n) await escribir(quitar); await update(ref(db, `config/traerCasos/${x.id}`), { deshecho: firma(), rutas: null }); state.traer = null; render(); showToast(quedan.length ? `Se quitaron, menos ${cuantos(quedan.length, 'caso', 'casos')} que ya se ${quedan.length === 1 ? 'trabajó' : 'trabajaron'}` : 'Se quitaron los casos traídos'); } catch (e) { console.error(e); u.guardando = false; render(); showToast('No se pudo deshacer: ' + e.message, { error: true }); }
}

// Reclamo medido antes de la app (medidoAntes) y todavía abierto: salió FT, o ya se entregó su informe
export function salioFTAntes(id) {
  const m = state.reclamos?.[id]?.medidoAntes; if (!m || !confirm('¿Salió fuera de tolerancia? Empieza a llevar su seguimiento FT de 90 días.')) return;
  const cambio = { ftExterno: { inicio: m.inicio || null, por: firma().por }, medidoAntes: null };
  update(ref(db, `reclamos/${id}`), cambio).then(() => { if (!m.inicio) { state.reclamos = aplicarCambio(state.reclamos, { op: 'update', ruta: id, valor: cambio }); window.abrirFTDeCuadre('reclamo', id, true); } showToast(m.inicio ? 'Pasó a Seguimiento FT' : 'Pasó a Seguimiento FT. Falta su fecha: sin ella no se cuentan los 90 días'); });
}
// Reclamo medido en la app que no le salió FT por voltaje y el equipo lleva como FT: con los 90 días desde que se instaló
export function llevarComoFT(id) {
  const e = listaExpedientes(state.reclamos, state.records, hoyLocal()).find(x => x.id === id); const i = e?.resumen.mediciones[0]?.inst; if (!i || e.ftExterno) return;
  const inicio = String(i.fechaInstalacion || '').slice(0, 10); if (!confirm(`¿Llevar ${e.codigo} como FT? Pasa a Seguimiento FT${inicio ? ` y los ${DIAS_SOLUCION_FT} días cuentan desde que se instaló, el ${inicio.split('-').reverse().join('/')}` : ''}.`)) return;
  update(ref(db, `reclamos/${id}`), { ftExterno: { inicio: inicio || null, por: firma().por, aMano: true } }).then(() => showToast('Pasó a Seguimiento FT'));
}
export function yaNoEsFT(id) {
  const e = state.reclamos?.[id]; if (!e?.ftExterno?.aMano || !confirm(`¿${e.codigo} no es FT? Sale de Seguimiento FT y queda con lo que diga su análisis. Lo que se marcó en el caso no se borra.`)) return;
  update(ref(db, `reclamos/${id}`), { ftExterno: null }).then(() => showToast('Ya no se lleva como FT'));
}
// Lo mismo al traer los Excel: entra con el memo, el presupuesto y los pasos que dicen los archivos
export function traerComoFT(codigo) {
  const f = planVista()?.filas.find(x => x.codigo === codigo); if (!f?.comoFT) return; if (sinConexion()) return showToast(SIN_SENAL, { error: true });
  if (!confirm(`¿Llevar ${codigo} como FT, como dicen los archivos? Pasa a Seguimiento FT con su memo y los pasos que ya tenía.`)) return;
  return escribir(f.comoFT).then(() => showToast(`${codigo} pasó a Seguimiento FT`));
}
export function informeAntes(id) { update(ref(db, `reclamos/${id}/medidoAntes`), { informe: firma() }).then(() => showToast('Informe marcado como entregado')); }
// El FebNoPer de una medición de antes de la app, cuando se consiga
export function setFebAntes(clave, id, valor) {
  const v = String(valor || '').trim().replace(',', '.'); if (v && !(Number(v) >= 0)) return showToast('El FebNoPer debe ser un número');
  update(ref(db, clave === 'reclamo' ? `reclamos/${id}/ftExterno` : `campanas/${clave}/casos/${id}/resultado`), { febNoPer: v ? Number(v) : null });
}
