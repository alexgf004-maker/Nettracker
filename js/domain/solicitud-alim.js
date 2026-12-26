// Solicitud de un alimentador en Word: cuando varios transformadores del mismo alimentador dan problemas, el arreglo ya no
// es de un solo caso. Con lo anotado en el Historial de la red arma el texto, la tabla de transformadores y lo que se pide;
// todo se revisa antes de bajarlo. Solo dice lo que está anotado: no afirma la causa ni si la tensión sale alta o baja. Los
// problemas conocidos son un dato interno y solo entran si se marca. Funciones puras.
import { PENDIENTE, TAP_VARIOS, tapMovido, textos } from './historial-red.js';
import { MESES } from './trabajo.js';

const HIZO = { tap: 'TAP regulado', fase: 'Cambio de fase', balance: 'Balanceo de cargas', conductor: 'Cambio de conductor', trafo: 'Cambio de transformador', seccionar: 'Seccionamiento de la red', otro: 'Otro trabajo' };
const FALTA = { ...PENDIENTE, primario: 'Revisar el primario', otro: 'Otro trabajo' };
const VARIOS = 6; // con más transformadores que estos ya no se nombra cada uno: se remite a la tabla
const n = (c, uno, varios) => `${c} ${c === 1 ? uno : varios}`;
const unir = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l.at(-1)}`);
const oracion = l => unir(l.map((x, i) => (i && !/^TAP/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x)));
const punto = t => (/[.!?]$/.test(t) ? t : `${t}.`);
const dia = f => String(f || '').slice(0, 10).split('-').reverse().join('/');
const mes = m => MESES[Number(m.slice(5, 7)) - 1].toLowerCase();

// "En septiembre de 2026", "Entre enero y octubre de 2026" o "Entre noviembre de 2025 y marzo de 2026"
export function periodoCasos(casos) {
  const l = casos.map(c => c.mes).filter(m => /^\d{4}-(0[1-9]|1[0-2])/.test(m)).sort(); if (!l.length) return '';
  const [a, b] = [l[0].slice(0, 7), l.at(-1).slice(0, 7)]; const [ya, yb] = [a.slice(0, 4), b.slice(0, 4)];
  return a === b ? `En ${mes(a)} de ${ya}` : ya === yb ? `Entre ${mes(a)} y ${mes(b)} de ${ya}` : `Entre ${mes(a)} de ${ya} y ${mes(b)} de ${yb}`;
}
// Después de regular el TAP (el mes en que se ejecutó o, si no se anotó, el del caso), ¿salió otro caso en el transformador?
const volvio = t => { const m = t.casos.filter(tapMovido).map(c => (c.ejecutado || c.mes).slice(0, 7)).filter(Boolean).sort()[0]; return !!m && t.casos.some(c => c.mes > m); };
// "2 FT, 1 reclamo FT"
function porTipo(casos) {
  const re = casos.filter(c => c.clave === 'reclamo'); const reFT = re.filter(c => c.ft).length; const ft = casos.filter(c => c.ft).length - reFT;
  return [ft ? `${ft} FT` : '', reFT ? n(reFT, 'reclamo FT', 'reclamos FT') : '', re.length - reFT ? n(re.length - reFT, 'reclamo', 'reclamos') : ''].filter(Boolean).join(', ');
}
function fila(nombre, casos, pendientes) {
  // El TAP con sus posiciones si se saben (las del estudio): "TAP de 3 a 4"
  const pos = casos.find(c => c.tap)?.tap; const hizo = [...new Set([...(casos.some(tapMovido) ? ['tap'] : []), ...casos.flatMap(c => c.arreglo?.hecho || [])])];
  const hecho = textos(hizo, { ...HIZO, tap: pos ? `TAP de ${pos.de} a ${pos.a}` : HIZO.tap });
  // "Otro" no dice nada: va lo que se escribió en la nota
  const falta = [...new Set(pendientes.flatMap(c => { const l = textos(c.arreglo.pendiente, FALTA); return l.length === 1 && l[0] === FALTA.otro && c.arreglo.nota ? [c.arreglo.nota.replace(/\.$/, '')] : l; }))];
  const abiertos = casos.some(c => c.ft && !c.arreglo && !c.listo);
  return [nombre, porTipo(casos), hecho.length ? oracion(hecho) : 'Sin anotar', falta.length ? oracion(falta) : abiertos ? 'En proceso' : casos.some(c => c.arreglo) ? 'Nada' : 'Sin anotar'];
}

// a: el alimentador de historialRed. Devuelve { de, asunto, texto, solicita, filas, conocidos }
export function solicitudAlimentador(a) {
  const T = a.trafos.filter(t => t.casos.length); const tap = T.filter(t => t.tap); const conTap = tap.filter(volvio); const total = a.casos.length; const camp = total - a.reclamos;
  const primario = T.filter(t => t.pendientes.some(c => c.arreglo.pendiente?.includes('primario'))); const otros = T.filter(t => t.pendientes.some(c => c.arreglo.pendiente?.some(p => p !== 'primario')));
  const varios = a.tapEn >= TAP_VARIOS; const revisar = primario.length > 0 || varios || !otros.length;
  const donde = [...new Set([...primario, ...(varios ? tap : [])].map(t => t.k))];
  const cuando = periodoCasos(a.casos); const se = total === 1 ? 'se atendió' : 'se atendieron';
  const cuantos = camp && a.reclamos ? `${n(total, 'caso', 'casos')} (${camp} de campaña y ${n(a.reclamos, 'reclamo', 'reclamos')})` : a.reclamos ? n(a.reclamos, 'reclamo', 'reclamos') : `${n(total, 'caso', 'casos')} de campaña`;
  const en = T.length === 1 ? ` en el transformador ${T[0].k}` : T.length ? ` en ${T.length} transformadores` : '';
  const fuera = !a.ft ? '' : a.ft === total ? (total === 1 ? '; resultó fuera de tolerancia' : '; todos resultaron fuera de tolerancia') : `; ${a.ft === 1 ? '1 resultó' : `${a.ft} resultaron`} fuera de tolerancia`;
  const previas = a.abiertas.filter(x => x.solicitud);
  const texto = [
    total ? `${cuando ? `${cuando} ${se}` : `S${se.slice(1)}`} ${cuantos}${en} del alimentador ${a.k}${fuera}.${T.length && a.sinDS.length ? ` De ${n(a.sinDS.length, 'caso', 'casos')} no se tiene anotado el transformador.` : ''}` : '',
    [tap.length ? `En ${n(tap.length, 'transformador', 'transformadores')} ya se reguló el TAP${conTap.length ? (tap.length === 1 ? ' y después volvió a salir otro caso' : ` y en ${conTap.length === tap.length ? 'todos' : conTap.length} volvió a salir otro caso después`) : ''}.` : '',
      primario.length ? `En ${n(primario.length, 'transformador', 'transformadores')} quedó pendiente revisar el primario.` : ''].filter(Boolean).join(' '),
    otros.length ? `Quedaron trabajos pendientes en ${n(otros.length, 'transformador', 'transformadores')}, que se detallan en la tabla.` : '',
    previas.length ? `Ya se había hecho una solicitud el ${dia(previas[0].fecha)} (${previas[0].solicitud}).` : '',
  ].filter(Boolean).join('\n');
  const tramo = !donde.length ? '' : donde.length === 1 ? ` en el tramo que alimenta al transformador ${donde[0]}` : donde.length > VARIOS ? ` en el tramo que alimenta a los transformadores de la tabla` : ` en el tramo que alimenta a los transformadores ${unir(donde)}`;
  const solicita = [
    revisar ? `Verificar el voltaje del primario del alimentador ${a.k}${tramo}.` : '',
    otros.length ? `Programar los trabajos pendientes ${otros.length === 1 ? `del transformador ${otros[0].k}` : 'de cada transformador'}, según la tabla.` : '',
    'Informar la fecha prevista, para programar la medición siguiente.',
  ].filter(Boolean);
  return {
    de: unir([...new Set(a.casos.map(c => c.area).filter(Boolean))].sort()), asunto: revisar ? `Revisión del primario del alimentador ${a.k}` : `Trabajos pendientes en el alimentador ${a.k}`, texto, solicita: solicita.join('\n'),
    filas: [...T.map(t => fila([t.k, t.kva ? `${t.kva} kVA` : ''].filter(Boolean).join(', '), t.casos, t.pendientes)), ...(a.sinDS.length ? [fila('Sin transformador anotado', a.sinDS, a.sinDS.filter(c => c.arreglo?.tipo === 'temporal' && !c.arreglo.resuelto))] : [])],
    conocidos: [...a.abiertas.filter(x => !x.solicitud).map(x => punto(x.texto)), ...T.flatMap(t => t.abiertas.map(x => `${t.k}: ${punto(x.texto)}`))],
  };
}

// Lo que va al Word, con lo que se corrigió en la ventana. fecha: ya escrita ("23 de septiembre del 2026")
export function modeloSolicitud(a, f, fecha) {
  const lineas = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean); const s = solicitudAlimentador(a); const o = (v, si = '') => String(v || '').trim() || si;
  return {
    codigo: o(f.numero), alimentador: a.k, de: o(f.de, s.de), para: o(f.para), fecha, asunto: o(f.asunto, s.asunto).replace(/\s+/g, ' '),
    parrafos: [...lineas(f.texto), ...(f.conocidos && s.conocidos.length ? [`De este alimentador ya se conoce lo siguiente: ${s.conocidos.join(' ')}`] : [])],
    tabla: s.filas, solicita: lineas(f.solicita).map(x => x.replace(/^(\d+[.)]|[-•])\s*/, '')), firmas: [{ nombre: o(f.elaboro), unidad: 'Elaboró' }, { nombre: o(f.reviso), unidad: 'Revisó' }],
  };
}
