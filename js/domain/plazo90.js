// El plazo de 90 días con la hora (regla del equipo): vence 90 días después de la medición inicial, a la misma hora, y lo que
// cuenta es cuándo se COLOCÓ la remedición. Puesta antes de esa hora entra a tiempo; después, el caso se penaliza aunque
// salga DT. Si sale FT, el plazo nunca se detuvo. Las horas salen del primer registro del TXT o, sin él, de la instalación;
// si falta una, el día 90 no se puede decidir y se avisa. Funciones puras (solo horaDe mira el reloj).
import { minutosDeFecha } from './analisis.js';
import { diasEntre, hoyLocal, sumarDias } from './trabajo.js';

const DIAS = 90;
const dos = n => String(n).padStart(2, '0');
const f10 = f => { const m = /^\d{4}-\d{2}-\d{2}/.exec(f || ''); return m ? m[0] : ''; };
const escrita = h => { const m = /^\s*(\d{1,2}):(\d{2})/.exec(h || ''); return m && Number(m[1]) < 24 ? `${dos(m[1])}:${m[2]}` : ''; };
const delTXT = t => { const m = minutosDeFecha(t); return m ? new Date(m * 60000).toISOString() : ''; };
// Hora de ahora si hoy es el día de hoy ('' si se mira otra fecha: un reporte de otro día)
export const horaDe = hoy => { const d = new Date(); return hoyLocal(d) === hoy ? `${dos(d.getHours())}:${dos(d.getMinutes())}` : ''; };

// Cuándo empezó una medición: { fecha, hora, anotada } (hora '' si no se sabe) o null. Manda el TXT (txt: su primer registro,
// 'dd/mm/aaaa hh:mm') sobre lo anotado en la instalación, que a veces lleva la hora en que se llenó. En la inicial la fecha es la
// que se reporta (fija) y del TXT sale solo la hora. anotada: lo de la instalación cuando no coincide con el TXT
export function momento(fecha, hora, txt, fija = false) {
  const t = delTXT(txt); const f = f10(fecha); const h = f ? escrita(hora) : ''; const dia = t.slice(0, 10); if (!t || (fija && f && dia !== f)) return f ? { fecha: f, hora: h, anotada: null } : null;
  return { fecha: dia, hora: t.slice(11, 16), anotada: f && (f !== dia || (h && h !== t.slice(11, 16))) ? { fecha: f, hora: h } : null };
}
export const momentoInst = i => (i ? momento(i.fechaInstalacion, i.horaInstalacion, i.analisisReclamo?.desde) : null);

// inicio y puesta: de momento(). resultado de la remedición: 'dentro' | 'fuera' | 'no' (no sirvió: hay que volver a medir) | ''
// (todavía no se sabe). cierre: fecha en que se cerró, si no se sabe cuándo se colocó. vista: entre qué hojas del MCI se colocó,
// { ya: la primera en que salía remidiendo, antes: la última en que todavía no }
// { limite, hora, puesta, dia, estado: 'aTiempo' | 'tarde' | 'sinHora' | 'sinFecha' | '', falta, detenido, vencido, penalizado }
export function plazo90({ inicio, puesta = null, resultado = '', cerrado = false, cierre = '', vista = null, hoy, ahora = horaDe(hoy) }) {
  if (!inicio) return { limite: null, hora: '', puesta, dia: null, estado: '', falta: '', detenido: false, vencido: false, penalizado: false };
  const limite = sumarDias(inicio.fecha, DIAS); const { hora } = inicio; let estado = ''; let falta = '';
  if (puesta) {
    if (puesta.fecha !== limite) estado = puesta.fecha < limite ? 'aTiempo' : 'tarde';
    else if (hora && puesta.hora) estado = puesta.hora <= hora ? 'aTiempo' : 'tarde';
    else { estado = 'sinHora'; falta = !hora && !puesta.hora ? 'ambas' : hora ? 'remedicion' : 'inicial'; }
  } else if (cerrado && f10(vista?.ya) && f10(vista.ya) < limite) estado = 'aTiempo';
  else if (cerrado && f10(cierre) > limite) estado = 'sinFecha';
  // Antes del día 90 y sin saber cómo salió, el caso se sigue contando: si sale mal hay que volver a medir en lo que queda
  const detenido = !cerrado && estado === 'aTiempo' && (resultado === 'dentro' || (resultado === '' && hoy >= limite));
  const paso = hoy > limite || (hoy === limite && !!hora && !!ahora && ahora > hora);
  return { limite, hora, puesta, dia: puesta ? diasEntre(inicio.fecha, puesta.fecha) : null, estado, falta, detenido, resultado, vista,
    vencido: !cerrado && !detenido && (paso || estado === 'tarde'), penalizado: estado === 'tarde' && (cerrado || resultado === 'dentro') };
}

const dm = f => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const minutos = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
export const lapso = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const conHora = (f, h) => `el ${dm(f)}${h ? ` a las ${h}` : ''}`;
// Lo que queda el último día: 'Vence hoy a las 12:00: quedan 2 h'
export function venceHoy(p, ahora) {
  if (!p.hora) return 'Vence hoy (sin la hora de la medición inicial)';
  return `Vence hoy a las ${p.hora}${ahora && ahora <= p.hora ? `: quedan ${lapso(minutos(p.hora) - minutos(ahora))}` : ''}`;
}

// Lo mismo en corto, para las listas ('' si no se penalizó)
export const sePenalizo = p => (p?.penalizado ? `Penalizado: remedición el día ${p.dia}${p.puesta.fecha === p.limite ? ', después de la hora' : ''}` : '');
// Aviso del caso: { nivel, texto } o null. x: caso de todosFT(). dolares: formato del dinero
export function avisoPlazo90(x, hoy, dolares) {
  const p = x.plazo; if (!p?.limite) return null; const { puesta } = p; const mismo = puesta?.fecha === p.limite;
  if (p.estado === 'tarde') {
    const tarde = mismo ? `${lapso(minutos(puesta.hora) - minutos(p.hora))} después de la hora` : `${cuantos(diasEntre(p.limite, puesta.fecha), 'día', 'días')} tarde`;
    const como = `la remedición se colocó ${conHora(puesta.fecha, puesta.hora)} (día ${p.dia}) y el plazo venció ${mismo ? `a las ${p.hora}` : conHora(p.limite, p.hora)}: ${tarde}`;
    // Si lo anotado diría otra cosa, se avisa de dónde sale
    const an = puesta.anotada; const otra = an && (an.fecha < p.limite || (an.fecha === p.limite && (!an.hora || !p.hora || an.hora <= p.hora))) ? ` Es la hora de su TXT; en la instalación se anotó ${conHora(an.fecha, an.hora)}.` : '';
    const diaria = Number(x.ft?.compensacionDiaria) || 0; const dinero = p.penalizado && diaria > 0 ? ` Compensación hasta ese día: ${dolares(diaria * p.dia)} (${p.dia} días a ${dolares(diaria)}).` : '';
    return { nivel: 'rojo', texto: `${p.penalizado ? `Se penalizó${p.resultado === 'dentro' ? ' aunque salió DT' : ''}` : 'Ya se penaliza'}: ${como}.${otra}${dinero}` };
  }
  if (p.estado === 'sinHora') {
    const falta = { ambas: 'la hora de las dos mediciones', inicial: 'la hora de la medición inicial', remedicion: 'la hora de la remedición' }[p.falta];
    return { nivel: 'amarillo', texto: `La remedición se colocó el ${dm(puesta.fecha)}, el mismo día en que vence el plazo. Falta ${falta} para saber si se penalizó: sube su TXT o anota la hora en la instalación.` };
  }
  if (p.estado === 'sinFecha') return { nivel: 'amarillo', texto: `Se cerró después del día ${DIAS} y no se sabe cuándo se colocó la remedición: puede haberse penalizado. Sube su TXT para saberlo.` };
  if (p.detenido) return { nivel: 'verde', texto: `La remedición se colocó a tiempo, ${conHora(puesta.fecha, puesta.hora)} (día ${p.dia}). ${p.resultado === 'dentro' ? 'Salió DT: no se penaliza' : 'Si sale DT, no se penaliza; si sale FT, el plazo sigue corriendo'}.` };
  return null;
}
