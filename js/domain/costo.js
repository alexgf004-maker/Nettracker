// Costo de esperar (elegido por el equipo: todos los casos por dinero): lo que ya se acumuló en cada caso vencido y lo que
// costaría cada uno de los demás si llega al día 90. La compensación es diaria, se debe desde que se vence el plazo y sigue
// subiendo hasta que se solventa (confirmado). Funciones puras.
import { compensa, compensacionFT, DIAS_SOLUCION_FT } from './ft.js';
import { diasEntre } from './trabajo.js';

// ft: casos de todosFT(). filas: vencidos primero y, dentro de cada grupo, el que más cuesta arriba. sinDato: abiertos sin la
// compensación diaria anotada, el que vence antes primero. sinPago: reclamos abiertos, que hoy no se compensan
export function costoDeEsperar(ft, hoy) {
  // Con la remedición puesta a tiempo no se debe
  const abiertos = ft.filter(x => !x.cerrado && !x.plazo?.detenido); const diaria = x => Number(x.ft?.compensacionDiaria) || 0;
  const filas = abiertos.filter(x => diaria(x) > 0 && x.limite).map(x => {
    const c = compensacionFT(x);
    return { x, diaria: diaria(x), vencido: !!c, fija: !!c?.fija, dias: c ? diasEntre(x.limite, hoy) : diasEntre(hoy, x.limite), monto: c ? c.total : diaria(x) * DIAS_SOLUCION_FT };
  }).sort((a, b) => b.vencido - a.vencido || b.monto - a.monto || a.dias - b.dias);
  const vencidos = filas.filter(f => f.vencido); const suma = (l, k) => l.reduce((s, f) => s + f[k], 0);
  const sinDato = abiertos.filter(x => !diaria(x) && compensa(x)).sort((a, b) => (a.limite || '9').localeCompare(b.limite || '9'));
  return { filas, sinDato, sinPago: abiertos.filter(x => !compensa(x)).length, vencidos: vencidos.length, total: suma(vencidos, 'monto'), porDia: suma(vencidos.filter(f => !f.fija), 'diaria'), vencidosSinDato: sinDato.filter(x => x.vencido).length };
}
