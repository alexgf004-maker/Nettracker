// Borrador del informe de reclamo en Word: junta el expediente, la instalación y el análisis abierto
// (js/domain/informe.js arma las secciones y js/docx.js escribe el archivo).
import { borradorInforme } from '../domain/informe.js';
import { claveExpediente } from '../domain/expedientes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { descargarDocx, generarDocx } from '../docx.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { calculoReclamo, periodoParcial } from '../views/analisis-reclamo.js';
import { pieGrafica, svgGraficaInforme } from '../domain/graficas-informe.js';
import { svgAPng } from '../imagen-doc.js';

export async function exportarBorradorInforme() {
  const a = state.analisisReclamo; if (!a) return;
  if (typeof XLSX === 'undefined') return showToast('No se pudo cargar la librería para generar el archivo. Revisa la conexión.');
  const inst = state.records.find(x => x.id === a.id) || {};
  const exp = state.reclamos?.[inst.reclamo?.id || claveExpediente(inst.caso)] || {};
  const c = calculoReclamo(a);
  if (!c.d && !c.arm?.n) return showToast('Sube al menos un TXT');
  const parcial = a.parcial ? periodoParcial(c) || {} : null;
  const bloques = borradorInforme({ exp, inst, params: a.params, d: c.d, t: c.t, arm: c.arm, hoy: hoyLocal(), parcial, primario: c.cuentaPrimario ? c.primario : null });
  // Las gráficas van puestas (pedido del equipo); si alguna no se puede dibujar queda su recuadro para pegarla
  const datos = { d: c.d, t: c.t, arm: c.arm, primario: c.primario };
  let puestas = 0;
  for (let i = 0; i < bloques.length; i++) {
    const b = bloques[i]; if (b.t !== 'grafica' || !b.g) continue;
    const svg = svgGraficaInforme(b.g, datos); if (!svg) continue;
    try { const img = await svgAPng(svg); bloques[i] = { t: 'imagen', ...img, pie: pieGrafica(b.texto) }; puestas++; } catch { /* queda el recuadro */ }
  }
  descargarDocx(generarDocx(bloques), `${exp.codigo || inst.caso || 'Reclamo'}${inst.reclamo?.punto ? '_' + inst.reclamo.punto : ''}_${parcial ? 'Informe_preliminar' : 'Borrador_informe'}.docx`);
  showToast(`Borrador descargado${puestas ? ` con ${puestas} ${puestas === 1 ? 'gráfica' : 'gráficas'}` : ''}: completa lo marcado en amarillo`);
}
