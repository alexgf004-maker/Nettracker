// Resumen del mes para jefatura (elegido por el equipo: la app redacta el texto y se corrige antes de copiarlo). Todo queda
// a la fecha de corte: el último día del mes o, si todavía no termina, hoy. Así el de agosto dice lo mismo aunque se saque
// el 2 o el 9 de septiembre. Sale de lo que ya se registra. Funciones puras.
import { hitosAplican, PLAZOS_CONTROL } from './control.js';
import { compensa, dolares, esPerturbacion, mesFT } from './ft.js';
import { faltaDe, historialRed } from './historial-red.js';
import { grupoDeEstado } from './multiplicadores.js';
import { obligatoriosDe } from './resultados.js';
import { diasEntre, MESES } from './trabajo.js';

const f10 = f => String(f || '').slice(0, 10);
export const mesMas = (m, n) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const finDeMes = m => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
const nombreMes = m => MESES[Number(m.slice(5, 7)) - 1].toLowerCase();
const diaMes = f => `${Number(f.slice(8, 10))} de ${nombreMes(f)}`;
const cuantos = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`; const pct = v => String(Math.round(v * 10) / 10);
const promedio = l => Math.round(l.reduce((s, v) => s + v, 0) / l.length);

// En qué está esperando un caso FT abierto y desde hace cuántos días, según los pasos con fecha hasta el corte. null si
// todavía se mide, ya se está remidiendo o la fecha programada de la ejecución no ha llegado
export const ESPERA = { inspeccion: 'la inspección', memoFirmado: 'la elaboración y firma del memo', memoEnviado: 'el envío del memo a CPT DELSUR', memoAprobado: 'la aprobación del memo en CPT DELSUR', pttoSolicitado: 'la solicitud del presupuesto',
  pttoRecibido: 'el presupuesto de INNOVA', pttoAprobado: 'la aprobación del presupuesto en DELSUR', ejecSolicitada: 'la solicitud de la ejecución', ejecConfirmada: 'la fecha de INNOVA Construcción', ejecutado: 'la ejecución del trabajo', remedicion: 'la remedición' };
export function esperaDe(x, corte) {
  const rem = f10(x.remedicionInstalada?.fecha) || f10(x.ft?.remedicion?.fecha); if (rem && rem <= corte) return null;
  const h = x.ft?.solucion?.hitos || {}; const pasos = hitosAplican(x.ft?.solucion?.trabajo).map(p => p.k); const ultimo = pasos.filter(k => h[k]?.fecha && f10(h[k].fecha) <= corte).at(-1);
  const k = ultimo ? pasos[pasos.indexOf(ultimo) + 1] || 'remedicion' : 'inspeccion';
  const desde = !ultimo ? f10(x.retiro) : f10((ultimo === 'ejecConfirmada' && h[ultimo].programada) || h[ultimo].fecha);
  return desde && desde <= corte ? { k, dias: diasEntre(desde, corte) } : null;
}

// mes: 'aaaa-mm'. ft: todosFT(); expedientes: listaExpedientes(); casos: casosConocidos(); notas: notasRed. area: '' = todas
export function resumenMes({ campanas = {}, expedientes = [], ft = [], casos = [], notas = {} }, { mes, hoy, area = '' }) {
  const fin = finDeMes(mes); const corte = fin < hoy ? fin : hoy; const enCurso = fin >= hoy; const de = a => !area || a === area; const n = {};

  // Campañas del mes. Lo que falta solo cuenta mientras no se completan los CR obligatorios: después ya no hay que medir más
  const grupos0 = Object.values(campanas || {}).filter(c => c && `${c.anio}-${String(c.mes).padStart(2, '0')}` === mes && de(c.area)).map(c => ({ c, casos: Object.values(c.casos || {}) })); const todos = grupos0.flatMap(g => g.casos);
  const medicion = c => c.resultado?.medicion || ''; const validas = l => l.filter(c => medicion(c) === 'valida'); const cr = l => validas(l).filter(c => !esPerturbacion(c)); const de2 = t => validas(todos).filter(c => String(c.codigo || c.codigoEnte || c.tipo).toUpperCase().startsWith(t)).length;
  const porMedir = c => ['', 'revisar'].includes(medicion(c)) && c.mult?.estado !== 'Acceso denegado' && grupoDeEstado(c.mult?.estado) !== 'no_se_miden';
  Object.assign(n, { casos: todos.length, medidos: cr(todos).length, ft: cr(todos).filter(c => c.resultado.tolerancia === 'fuera').length, armonicos: de2('DA'), flicker: de2('DF'), fallidas: todos.filter(c => medicion(c) === 'fallida').length,
    faltan: grupos0.filter(g => !obligatoriosDe(g.c) || cr(g.casos).length < obligatoriosDe(g.c)).reduce((k, g) => k + g.casos.filter(porMedir).length, 0) });

  // Reclamos recibidos en el mes: con atraso si el informe se entregó después de su fecha o si ya se pasó sin entregarlo
  const re = expedientes.filter(e => f10(e.recibido).slice(0, 7) === mes && de(e.area));
  const tarde = e => { const m = e.resumen.mediciones[0]; return m?.informe ? !m.informe.externo && !!m.informeLimite && f10(m.informe.fecha) > m.informeLimite : !!m?.plazo && m.plazo.fecha < corte; };
  Object.assign(n, { reclamos: re.length, tarde: re.filter(tarde).length, reclamosFT: re.filter(e => e.resumen.ft).length });

  // Casos FT cerrados en el mes y los que quedaban abiertos al corte
  const cierre = x => f10(x.ft?.remedicion?.fecha) || f10(x.ft?.solucion?.hitos?.correoDT?.fecha); const suyos = ft.filter(x => de(x.area));
  const cerrados = suyos.filter(x => x.cerrado && cierre(x).slice(0, 7) === mes && cierre(x) <= corte);
  const abiertos = suyos.filter(x => !(x.cerrado && (!cierre(x) || cierre(x) <= corte)) && (x.inicio ? x.inicio <= corte : mesFT(x) <= mes)); const dias = x => diasEntre(x.inicio, corte);
  const aTiempo = x => !!x.plazo?.detenido && x.plazo.puesta.fecha <= corte; const vencidos = abiertos.filter(x => x.limite && x.limite < corte && !aTiempo(x)); const fija = x => !!x.plazo?.penalizado && x.plazo.puesta.fecha <= corte; const conPago = vencidos.filter(x => Number(x.ft?.compensacionDiaria) > 0);
  Object.assign(n, { cerrados: cerrados.length, diasCierre: cerrados.some(x => x.inicio) ? promedio(cerrados.filter(x => x.inicio).map(x => diasEntre(x.inicio, cierre(x)))) : null, abiertos: abiertos.length, vencidos: vencidos.length,
    porVencer: abiertos.filter(x => x.limite && !aTiempo(x) && x.limite >= corte && dias(x) >= PLAZOS_CONTROL.avisoDia).length, compensacion: conPago.reduce((s, x) => s + Number(x.ft.compensacionDiaria) * (fija(x) ? x.plazo.dia : dias(x)), 0), porDia: conPago.filter(x => !fija(x)).reduce((s, x) => s + Number(x.ft.compensacionDiaria), 0), conCompensacion: conPago.length, sinCompensacion: vencidos.filter(x => !conPago.includes(x) && compensa(x)).length });

  // Lo que más está esperando: el paso que junta más días entre todos los casos (de una semana en adelante)
  const grupos = new Map(); abiertos.forEach(x => { const e = esperaDe(x, corte); if (e) grupos.set(e.k, [...(grupos.get(e.k) || []), e.dias]); });
  n.atraso = [...grupos].map(([k, l]) => ({ k, n: l.length, dias: promedio(l), total: l.reduce((s, v) => s + v, 0) })).filter(e => e.dias >= PLAZOS_CONTROL.sinAvanceDias).sort((a, b) => b.total - a.total || b.dias - a.dias)[0] || null;

  // Transformadores con varios casos y algo pendiente; primero los que tuvieron otro caso en el mes
  const hasta = Object.fromEntries(Object.entries(notas || {}).map(([k, v]) => [k, Object.fromEntries(Object.entries(v || {}).filter(([, x]) => f10(x.fecha) <= corte))]));
  n.red = historialRed(casos.filter(c => c.mes && c.mes <= mes && de(c.area)), hasta).trafos.filter(t => t.debe && t.casos.length > 1).sort((a, b) => (b.ultimo === mes) - (a.ultimo === mes)).slice(0, 2).map(t => ({ ds: t.k, casos: t.casos.length, desde: t.casos.at(-1).mes, falta: faltaDe(t) }));

  return { titulo: `Resumen de ${nombreMes(mes)} de ${mes.slice(0, 4)}${area ? `, ${area}` : ''}`, parrafos: redactar(n, { mes, corte, enCurso }), n };
}

// Los párrafos, con lo que haya: lo que está en cero y no dice nada se calla
function redactar(n, { mes, corte, enCurso }) {
  const M = nombreMes(mes); const P = []; const parrafo = (...f) => { const t = f.filter(Boolean).join(' '); if (t) P.push(t); };
  const v = (hoy, antes) => (enCurso ? hoy : antes); const s = (k, uno, varios) => (k === 1 ? uno : varios);

  const otras = [[n.armonicos, 'armónicos'], [n.flicker, 'flicker']].filter(([k]) => k).map(([k, t], i) => `${k}${i ? '' : s(k, ' medición', ' mediciones')} de ${t}`).join(' y ');
  parrafo(!n.casos ? `En ${M} no hubo campaña.` : !n.medidos ? `La campaña de ${M} tiene ${cuantos(n.casos, 'caso', 'casos')} y todavía no hay resultados.`
    : `En ${M} se ${s(n.medidos, 'midió 1 usuario', `midieron ${n.medidos} usuarios`)} de campaña y ${n.ft ? `${cuantos(n.ft, 'salió', 'salieron')} fuera de tolerancia (${pct((n.ft * 100) / n.medidos)} %)` : 'ninguno salió fuera de tolerancia'}.`,
  otras && `Además, ${otras}.`, n.fallidas && s(n.fallidas, 'Falló 1 medición.', `Fallaron ${n.fallidas} mediciones.`), n.medidos && n.faltan && `${s(n.faltan, 'Falta 1 caso', `Faltan ${n.faltan} casos`)} por medir o analizar.`);

  const bien = n.reclamos - n.tarde; const plazo = !n.tarde ? s(n.reclamos, 'dentro del plazo', 'todos dentro del plazo') : !bien ? s(n.reclamos, 'con atraso', 'todos con atraso') : `${bien} dentro del plazo y ${n.tarde} con atraso`;
  parrafo(n.reclamos ? `Se ${s(n.reclamos, 'recibió 1 reclamo', `recibieron ${n.reclamos} reclamos`)}, ${plazo}.` : 'No entraron reclamos.', n.reclamosFT && (n.reclamos === 1 ? 'Salió fuera de tolerancia.' : `De ellos, ${cuantos(n.reclamosFT, 'salió', 'salieron')} fuera de tolerancia.`));

  const cuales = [n.porVencer && `${n.porVencer} por vencer`, n.vencidos && cuantos(n.vencidos, 'vencido', 'vencidos')].filter(Boolean).join(' y ');
  if (n.cerrados || n.abiertos) parrafo(n.cerrados ? `Se ${s(n.cerrados, 'cerró 1 caso', `cerraron ${n.cerrados} casos`)} fuera de tolerancia${n.diasCierre === null ? '' : `, en ${n.diasCierre} días${s(n.cerrados, '', ' en promedio')}`}.` : 'No se cerró ningún caso fuera de tolerancia.',
    n.abiertos ? `Al ${diaMes(corte)} ${s(n.abiertos, v('queda', 'quedaba'), v('quedan', 'quedaban'))} ${cuantos(n.abiertos, 'abierto', 'abiertos')}${cuales ? `: ${cuales}` : s(n.abiertos, ', en plazo', ', todos en plazo')}.` : `Al ${diaMes(corte)} no ${v('queda', 'quedaba')} ninguno abierto.`,
    n.compensacion && `La compensación ${s(n.conCompensacion, n.vencidos > 1 ? 'de 1 vencido' : 'del vencido', 'de los vencidos')} ${v('va', 'iba')} en ${dolares(n.compensacion)}${n.porDia ? ` y ${v('sube', 'subía')} ${dolares(n.porDia)} cada día` : ''}${n.sinCompensacion ? `, sin contar ${s(n.sinCompensacion, '1 caso que no la tiene anotada', `${n.sinCompensacion} casos que no la tienen anotada`)}` : ''}.`);

  if (n.atraso) parrafo(`El mayor atraso ${v('está', 'estaba')} en ${ESPERA[n.atraso.k]}: ${s(n.atraso.n, `1 caso ${v('espera', 'esperaba')} desde hace ${n.atraso.dias} días`, `${n.atraso.n} casos ${v('esperan', 'esperaban')}, ${n.atraso.dias} días en promedio`)}.`);
  parrafo(...n.red.map(t => `El ${t.ds} suma ${t.casos} casos desde ${nombreMes(t.desde)}${t.desde.slice(0, 4) === mes.slice(0, 4) ? '' : ` de ${t.desde.slice(0, 4)}`} y tiene pendiente ${t.falta.charAt(0).toLowerCase()}${t.falta.slice(1).replace(/\.$/, '')}.`));
  return P;
}
export const textoResumen = r => [r.titulo, ...r.parrafos].join('\n\n');
