// Borrador del informe de reclamo en Word: junta el expediente, la instalación y el análisis abierto
// (js/domain/informe.js arma las secciones y js/docx.js escribe el archivo).
import { borradorInforme } from '../domain/informe.js';
import { claveExpediente } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { descargarDocx, generarDocx } from '../docx.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { calculoReclamo, periodoParcial } from '../views/analisis-reclamo.js';
import { defInforme, partesGraficaWord } from '../graficas-word.js';

// Pie de la gráfica: el texto del recuadro sin la referencia a la hoja del Excel
const pieGrafica = texto => String(texto || '').replace(/\s*\((Excel|hoja)[^)]*\)\s*$/i, '').trim();

export function exportarBorradorInforme() {
  const a = state.analisisReclamo; if (!a) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const inst = state.records.find(x => x.id === a.id) || {};
  const exp = state.reclamos?.[inst.reclamo?.id || claveExpediente(inst.caso)] || {};
  const c = calculoReclamo(a);
  if (!c.d && !c.arm?.n) return showToast('Sube al menos un TXT');
  const parcial = a.parcial ? periodoParcial(c) || {} : null;
  const bloques = borradorInforme({ exp, inst, params: a.params, d: c.d, t: c.t, arm: c.arm, hoy: hoyLocal(), parcial, primario: c.cuentaPrimario ? c.primario : null });
  // Las gráficas del Excel van puestas como gráficas de Word (pedido del equipo); sin datos queda el recuadro
  const datos = { d: c.d, t: c.t, arm: c.arm, primario: c.primario, usuario: a.params.usuario || exp.nombre || '' };
  let puestas = 0;
  bloques.forEach((b, i) => {
    if (b.t !== 'grafica' || !b.g) return;
    const def = defInforme(b.g, datos); if (!def) return;
    bloques[i] = { t: 'grafico', ...partesGraficaWord(def), cm: 16.5, altoCm: 9.5, pie: pieGrafica(b.texto) }; puestas++;
  });
  descargarDocx(generarDocx(bloques), `${exp.codigo || inst.caso || 'Reclamo'}${inst.reclamo?.punto ? '_' + inst.reclamo.punto : ''}_${parcial ? 'Informe_preliminar' : 'Borrador_informe'}.docx`);
  showToast(`Borrador descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}: completa lo marcado en amarillo`);
}
