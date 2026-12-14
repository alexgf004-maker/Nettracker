// Informe de reclamo en Word (js/domain/informe.js arma las secciones y js/docx.js escribe el archivo):
// - Borrador desde el análisis abierto (un punto).
// - Informe completo desde el expediente (pedido del equipo): todos los puntos medidos de la medición con su análisis
//   guardado (TXT y parámetros), la inspección y los datos del expediente.
import { borradorInforme } from '../domain/informe.js';
import { claveExpediente, medicionesExpediente } from '../domain/expedientes.js';
import { db, get, ref } from '../firebase.js';
import { descomprimir, paramsIniciales } from './analisis-reclamo.js';
import { hoyLocal } from '../domain/trabajo.js';
import { descargarDocx, generarDocx } from '../docx.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { calculoReclamo, periodoParcial } from '../views/analisis-reclamo.js';
import { defInforme, partesGraficaWord } from '../graficas-word.js';

// Pie de la gráfica: el texto del recuadro sin la referencia a la hoja del Excel
const pieGrafica = texto => String(texto || '').replace(/\s*\((Excel|hoja)[^)]*\)\s*$/i, '').trim();

// Las gráficas del Excel van puestas como gráficas de Word (pedido del equipo); sin datos queda el recuadro.
// datos: uno por punto ({ d, t, arm, primario, usuario }); cada gráfica dice de qué punto es (g.punto)
function ponerGraficas(bloques, datos) {
  let puestas = 0;
  bloques.forEach((b, i) => {
    if (b.t !== 'grafica' || !b.g) return;
    const def = defInforme(b.g, datos[b.g.punto ?? 0] || datos[0]); if (!def) return;
    bloques[i] = { t: 'grafico', ...partesGraficaWord(def), cm: 16.5, altoCm: 9.5, pie: pieGrafica(b.texto) }; puestas++;
  });
  return puestas;
}

export function exportarBorradorInforme() {
  const a = state.analisisReclamo; if (!a) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const inst = state.records.find(x => x.id === a.id) || {};
  const exp = state.reclamos?.[inst.reclamo?.id || claveExpediente(inst.caso)] || {};
  const c = calculoReclamo(a);
  if (!c.d && !c.arm?.n) return showToast('Sube al menos un TXT');
  const parcial = a.parcial ? periodoParcial(c) || {} : null;
  const bloques = borradorInforme({ exp, inst, params: a.params, d: c.d, t: c.t, arm: c.arm, hoy: hoyLocal(), parcial, primario: c.cuentaPrimario ? c.primario : null });
  const puestas = ponerGraficas(bloques, [{ d: c.d, t: c.t, arm: c.arm, primario: c.primario, usuario: a.params.usuario || exp.nombre || '' }]);
  descargarDocx(generarDocx(bloques), `${exp.codigo || inst.caso || 'Reclamo'}${inst.reclamo?.punto ? '_' + inst.reclamo.punto : ''}_${parcial ? 'Informe_preliminar' : 'Borrador_informe'}.docx`);
  showToast(`Borrador descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}: completa lo marcado en amarillo`);
}

// Informe completo desde el expediente: la medición más reciente con puntos analizados (o la n pedida). Cada punto se
// recalcula con su TXT y sus parámetros guardados, sin abrir los análisis.
export async function exportarInformeExpediente(id, n = null) {
  const exp0 = state.reclamos?.[id]; if (!exp0) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const exp = { ...exp0, id };
  const hoy = hoyLocal();
  const conAnalisis = inst => !!inst?.analisisReclamo?.archivos;
  const meds = medicionesExpediente(exp, state.records, hoy).filter(m => (n ? m.n === n : true) && [m.inst, ...m.puntos.map(x => x.inst)].some(conAnalisis));
  const m = meds[meds.length - 1];
  if (!m) return showToast('Todavía no hay mediciones analizadas en este reclamo: analiza y guarda al menos un punto');
  const lista = [
    ...(conAnalisis(m.inst) ? [{ inst: m.inst, nombre: m.inst.reclamo?.punto || exp.ct || m.codigo }] : []),
    ...m.puntos.filter(x => conAnalisis(x.inst)).map(x => ({ inst: x.inst, nombre: x.nombre })),
  ];
  showToast(`Armando el informe con ${lista.length} ${lista.length === 1 ? 'punto' : 'puntos'}…`);
  const puntos = [];
  for (const x of lista) {
    const g = x.inst.analisisReclamo;
    const a = { id: x.inst.id, params: { ...paramsIniciales(x.inst), ...(g.params || {}) }, tension: null, armonicos: null };
    try {
      const archivos = (await get(ref(db, 'archivosReclamo/' + x.inst.id))).val() || {};
      for (const tipo of ['tension', 'armonicos']) if (archivos[tipo]?.gz) a[tipo] = { nombre: archivos[tipo].nombre, texto: await descomprimir(archivos[tipo].gz) };
    } catch (err) { showToast(`No se pudieron leer los TXT de ${x.nombre}: ${err.message}`); }
    if (!a.tension && !a.armonicos) continue;
    const c = calculoReclamo(a);
    puntos.push({ inst: x.inst, nombre: x.nombre, params: a.params, d: c.d, t: c.t, arm: c.arm, primario: c.cuentaPrimario ? c.primario : null, calculo: c });
  }
  if (!puntos.length) return showToast('No se encontraron los TXT guardados de los puntos analizados');
  const bloques = borradorInforme({ exp, hoy, puntos });
  const varios = puntos.length > 1; const usuario = exp.nombre || '';
  const puestas = ponerGraficas(bloques, puntos.map(pt => ({ d: pt.d, t: pt.t, arm: pt.arm, primario: pt.calculo.primario, usuario: varios ? `${usuario} - ${pt.nombre}` : usuario })));
  descargarDocx(generarDocx(bloques), `${exp.codigo || m.codigo}_Informe_de_calidad.docx`);
  showToast(`Informe descargado: ${puntos.length} ${puntos.length === 1 ? 'punto' : 'puntos'}${puestas ? `, ${puestas} gráficas` : ''}. Completa lo marcado en amarillo`);
}
