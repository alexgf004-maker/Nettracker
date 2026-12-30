// Penalizados (Control de casos): los casos FT que pasaron del día 90, con el motivo y la compensación. La diaria se debe por
// todos los días desde la medición inicial y deja de subir el día en que se colocó la remedición que salió DT (confirmado).
// Funciones puras.
import { compensa, DIAS_SOLUCION_FT } from './ft.js';
import { lapso, minutos } from './plazo90.js';
import { diasEntre } from './trabajo.js';

const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`;
function motivo(p, hoy) {
  if (p.estado === 'tarde') return `Remedición el día ${p.dia}${p.puesta.fecha === p.limite ? `, ${lapso(minutos(p.puesta.hora) - minutos(p.hora))} después` : ''}${p.penalizado ? '' : { fuera: ', salió FT', no: ', no sirvió' }[p.resultado] || ', falta saber si salió DT'}`;
  const tarde = diasEntre(p.limite, hoy); const cuanto = tarde ? `${dias(tarde)} tarde` : 'venció hoy';
  if (!p.puesta) return `Sin remedición, ${cuanto}`;
  return `${p.resultado === 'no' ? 'La remedición no sirvió' : 'La remedición salió FT'}, ${cuanto}`;
}

// Sin la fecha de la remedición: lo que dicen las hojas del MCI de cuándo se colocó
function cuando({ vista: v, limite }) {
  const dm = f => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;
  if (v?.antes && v.antes > limite) return `Remedición después del ${dm(v.antes)}, falta el día`;
  return v?.antes && v.ya ? `Remedición entre el ${dm(v.antes)} y el ${dm(v.ya)}, falta el día` : 'No se sabe cuándo se colocó la remedición';
}

// ft: casos de todosFT(). siguen: todavía suben cada día; fijos: ya no suben; dudas: puede que se hayan penalizado, pero falta
// la hora o la fecha de la remedición (no cuentan en los totales); sinPago: los reclamos, que pasaron del día 90 y no se compensan
export function penalizados(ft, hoy) {
  const siguen = []; const fijos = []; const dudas = []; const sinPago = [];
  ft.forEach(x => {
    const p = x.plazo; if (!p?.limite) return; const diaria = Number(x.ft?.compensacionDiaria) || 0;
    const fila = (texto, n) => ({ x, limite: p.limite, diaria, monto: n && diaria ? diaria * n : null, motivo: texto });
    if (p.penalizado) return void (compensa(x) ? fijos : sinPago).push(fila(motivo(p, hoy), p.dia));
    if (p.estado === 'sinHora' && !['fuera', 'no'].includes(p.resultado) && (x.cerrado || x.vencido)) return void dudas.push(fila(`Remedición el día ${DIAS_SOLUCION_FT}, falta la hora`));
    if (p.estado === 'sinFecha') return void dudas.push(fila(cuando(p)));
    if (x.vencido) (compensa(x) ? siguen : sinPago).push(fila(motivo(p, hoy), diasEntre(x.inicio, hoy)));
  });
  siguen.sort((a, b) => (b.monto || 0) - (a.monto || 0) || a.limite.localeCompare(b.limite)); [fijos, dudas, sinPago].forEach(l => l.sort((a, b) => b.limite.localeCompare(a.limite)));
  const suma = (l, k) => l.reduce((s, f) => s + (f[k] || 0), 0); const todos = [...siguen, ...fijos]; // los que llevan monto
  return { siguen, fijos, sinPago, dudas, n: todos.length + sinPago.length, total: suma(todos, 'monto'), porDia: suma(siguen, 'diaria'), sinDiaria: todos.filter(f => !f.diaria).length };
}
