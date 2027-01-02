// Recorrido de un expediente de reclamo (diseño elegido por el equipo): los pasos de cada medición con su fecha, lo que
// sigue ahora y el plazo que manda. MT: recibido → ubicado → instalado → retirado → analizado → informe. BT agrega el
// despacho (usuario + DS), el estudio y el memo CPT I (se emite aunque salga DT). La inspección va después del análisis y
// antes del informe, salga DT o FT: de la visita salen las fotos y las soluciones. Si es FT: aviso (solo MT), solución,
// remedición, si se normalizó y el correo de cierre con el Resumen punto medido (MT y BT). Funciones puras.
import { remedicionDeReclamo } from './cierre-caso.js';
import { ftReclamos, inspeccionReclamo, instaladaPorContratista, lineaPlazosExpediente, nombreMedicion, plazoPendiente, PUNTO_DS, remidiendo, subidaReclamo, subidaSupuesta, yaEnInforme } from './expedientes.js';
import { memoHecho, PLAZOS_CONTROL } from './control.js';
import { DIAS_SOLUCION_FT, llevaAviso } from './ft.js';
import { lineaCaso } from './linea-caso.js';
import { mandarTrabajos, minimosMedicion, muchosMinimos, voltios } from './trabajos-dt.js';
import { diasEntre, sumarDias, urgencia } from './trabajo.js';

const f10 = f => (f ? String(f).slice(0, 10) : null);
const f8 = f => (f ? f.split('-').reverse().join('/') : '');
const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`;
// Un plazo interno atrasado va en ámbar y nunca dice "vencido": el rojo es solo del día 90, que es lo que penaliza
const TONO = { vencido: 'am', hoy: 'am', proximo: 'am', ok: '' };
export const pct = v => (typeof v === 'number' ? `${(v * 100).toFixed(2)} %` : 'sin dato');
export const cumple = v => v === 'CUMPLE';

// "en 3 días", "mañana", "hoy", "hace 2 días"
export const cuando = (fecha, hoy) => { const n = diasEntre(hoy, fecha); return n > 1 ? `en ${dias(n)}` : n === 1 ? 'mañana' : n === 0 ? 'hoy' : n === -1 ? 'ayer' : `hace ${dias(-n)}`; };
// Nadie lo marcó, pero el caso ya va más adelante: se hizo
const YA = 'Ya se hizo, sin fecha registrada';
const toca = (fecha, hoy) => `${fecha < hoy ? 'Tocaba' : 'Toca'} ${cuando(fecha, hoy)}`;

// Resultado de la tensión en una línea
export function textoTension(t, ft) {
  if (!t) return '';
  if (/^ERROR/.test(t.estado || '')) return 'Error de nivel de tensión';
  if (typeof t.febNoPer !== 'number') return ft ? 'Fuera de tolerancia, sin su FebNoPer' : 'Dentro de tolerancia'; // medido antes de la app
  return `FebNoPer ${pct(t.febNoPer)}, ${ft ? 'fuera de tolerancia' : 'dentro de tolerancia'}`;
}

// Lo que falta hacer primero, en orden por mediciones. Devuelve { k, m, titulo, detalle, urge, tambien } o null si no falta
// nada. Con la remedición puesta manda lo que vence antes: retirarla o el informe (o la inspección) de la medición inicial; el
// que no va primero queda en tambien, para que no se olvide
function loQueSigue(e, linea, hoy, leidos) {
  const debe = informeQueEspera(e.resumen, hoy); const s = primero(e, linea, hoy, leidos, debe);
  return s && debe && s.m !== debe ? { ...s, tambien: { m: debe, k: debe.plazo.k, fecha: debe.plazo.fecha, urge: debe.plazo.fecha < hoy, texto: `Falta ${debe.plazo.k === 'inspeccion' ? 'la inspección' : 'el informe'} de la ${nombreMedicion(debe).toLowerCase()}: ${toca(debe.plazo.fecha, hoy).toLowerCase()}, el ${f8(debe.plazo.fecha)}` } } : s;
}
// Medición anterior con su informe pendiente que puede esperar a la remedición ya puesta, o null
function informeQueEspera(r, hoy) {
  const m = r.actual; const debe = remidiendo(r) ? r.informePendiente.find(x => x !== m && x.resultado && x.plazo) : null;
  return debe && debe.plazo.fecha > (m.inst.retirado ? hoy : m.retiroSugerido || hoy) ? debe : null;
}
function primero(e, linea, hoy, leidos, debe) {
  const r = e.resumen; const bt = e.area === 'CPT BT'; const ubicado = r.pasos.find(p => p.k === 'ubicado')?.ok;
  for (const m of r.mediciones) {
    if (m.externa) { if (m.ft || m.informe) continue; return { k: 'informe', antes: true, m, titulo: 'Entregar el informe', detalle: m.resultado?.tension && !m.difiere ? `Se midió antes de la app. ${textoTension(m.resultado.tension, false)}` : 'Se midió antes de que el reclamo estuviera en la app. Si salió FT, márcalo para que lleve su seguimiento' }; }
    if (m.previa || m === debe) continue;
    const i = m.inst; const rem = m !== r.mediciones[0]; const deRem = rem ? ' de la remedición' : '';
    if (!i) return bt ? { k: 'despachado', m, titulo: 'Despachar los equipos', detalle: 'Usuario y DS, los instala Campos y Servicios' }
      : { k: ubicado ? 'instalado' : 'ubicado', m, titulo: ubicado ? 'Instalar el equipo' : 'Ubicar al usuario e instalar', detalle: `Con el código ${m.codigo} se liga solo a este reclamo` };
    if (instaladaPorContratista(i)) return { k: 'analizado', m, titulo: `Analizar el TXT${deRem}`, detalle: `${m.etapa === 'programada' ? `Campos y Servicios la instala el ${f8(i.fechaInstalacion)}` : 'La instaló Campos y Servicios'}: el TXT pone las fechas reales y la deja retirada` };
    if (m.etapa === 'programada') return { k: 'instalado', m, titulo: rem ? 'Instalar la remedición' : 'Instalar el equipo', detalle: `${rem ? `${m.codigo}, programada` : 'Programado'} para el ${f8(i.fechaInstalacion)}` };
    if (!i.retirado) {
      const f = m.retiroSugerido;
      return { k: 'retirado', m, titulo: rem ? 'Retirar la remedición' : 'Retirar el equipo', detalle: [rem ? `${m.codigo} está en campo desde el ${f8(f10(i.fechaInstalacion))}` : '', f ? `${f < hoy ? 'El 8.º día fue' : 'El 8.º día es'} el ${f8(f)}, ${cuando(f, hoy)}` : ''].filter(Boolean).join('. '), urge: !!f && f < hoy };
    }
    if (!m.resultado) return { k: 'analizado', m, titulo: rem ? 'Analizar la remedición' : 'Analizar la medición', detalle: i.descargaPendiente ? 'Falta la descarga del equipo' : m.plazo ? `${m.plazo.k === 'inspeccion' ? 'Inspección' : 'Informe'} para el ${f8(m.plazo.fecha)}, ${cuando(m.plazo.fecha, hoy)}` : '' };
    const faltan = m.puntos.filter(p => !p.resultado).map(p => p.nombre);
    const lim = m.plazo?.fecha || m.informeLimite; const nota = [lim ? `${toca(lim, hoy)}, el ${f8(lim)}` : '', faltan.length ? `Falta analizar: ${faltan.join(', ')}` : ''].filter(Boolean).join('. ');
    const urge = !!lim && lim < hoy;
    if (!m.informe && !m.sinInforme) {
      if (m.inspeccionLimite) return { k: 'inspeccion', m, titulo: 'Hacer la inspección', detalle: `${nota}. De la visita salen las fotos y las soluciones del informe`, urge };
      if (bt && r.mediciones.length === 1 && !e.estudio?.diagnostico && !memoHecho(e.estudio?.memo, e.ft)) return { k: 'estudio', m, titulo: 'Hacer el estudio', detalle: `Informe: ${nota.charAt(0).toLowerCase()}${nota.slice(1)}`, urge };
      if (bt && r.mediciones.length === 1 && !memoHecho(e.estudio?.memo, e.ft)) return { k: 'memo', m, titulo: 'Hacer el memo CPT I', detalle: `${e.estudio?.memo?.codigo ? `Es el ${e.estudio.memo.codigo}. ` : ''}Informe: ${nota.charAt(0).toLowerCase()}${nota.slice(1)}`, urge };
      return { k: 'informe', m, titulo: m.n === 1 ? 'Entregar el informe' : `Entregar el informe de la remedición ${m.n - 1}`, detalle: nota, urge };
    }
  }
  if (r.ft && !r.ft.cerrado) {
    const p = linea?.sigue; const ri = r.ft.remedicionInstalada;
    return { k: ['aviso', 'remedicion'].includes(p?.k) ? p.k : ri ? 'normalizado' : 'solucion', ft: true, m: r.ft.medicion, titulo: p?.falta || 'Seguir el caso FT', detalle: p?.ayuda || '' };
  }
  // DT con trabajos: primero hacerlos, luego remedir, decidir si con eso basta y, en BT, el correo de cierre
  const t = r.ft ? null : r.trabajos; const pend = t?.pendientes[0];
  if (pend) {
    const urge = !!pend.para && pend.para < hoy;
    return { k: 'trabajo', trabajo: pend, titulo: pend.texto, detalle: [pend.wo, pend.para ? `${urge ? 'era para el' : 'para el'} ${f8(pend.para)}, ${cuando(pend.para, hoy)}` : '', pend.quien ? `lo hace ${pend.quien}` : ''].filter(Boolean).join(', '), urge };
  }
  if (t && !t.rem) return { k: 'remedir', titulo: 'Remedir', detalle: 'Los trabajos ya están hechos' };
  const d = mandarTrabajos(e, leidos);
  if (d) return { k: 'decidir', decidir: true, n: d.m.n, titulo: d.m.n === 1 ? 'Salió DT, pero con muchos mínimos bajos' : 'Los mínimos siguen bajos',
    detalle: `La mínima llegó a ${voltios(d.x.min)} y el límite es ${voltios(d.x.limite)}. Bajó del límite en ${d.x.bajos.toLocaleString('en-US')} de ${d.x.validos.toLocaleString('en-US')} registros (${Math.round((d.x.bajos * 100) / d.x.validos)} %). ¿Se mandan a hacer trabajos?` };
  // Un FT se cierra, en MT y en BT (confirmado), con un correo que lleva el Resumen punto medido de la remedición; ese sale
  // al cargarla al sistema, que es un paso aparte (hito: 'remCargada' o 'correoDT', los del caso)
  if (t ? bt && !t.terminado : linea?.sigue) {
    const hito = t ? 'correoDT' : linea.sigue.k; const rem = remedicionDeReclamo(r.mediciones, e)?.codigo || 'la remedición';
    return { k: 'cierre', hito, m: t ? t.rem : r.ft.medicion, titulo: t ? 'Enviar el correo de cierre (DT)' : linea.sigue.falta,
      detalle: hito === 'correoDT' ? `Lleva el Resumen punto medido de ${rem}` : `De ahí sale el Resumen punto medido de ${rem}, para el correo de cierre` };
  }
  if (!ubicado && r.estado !== 'cerrado') return { k: 'ubicado', m: r.mediciones[0], titulo: 'Ubicar al usuario', detalle: 'Es lo único que falta para cerrar el reclamo' };
  return null;
}

function pasosMedicion(e, m, sigue, hoy, leidos) {
  const r = e.resumen; const bt = e.area === 'CPT BT'; const i = m.inst; const primera = m === r.mediciones[0];
  const pasos = []; const poner = (k, titulo, hecho, fecha, detalle, mas = {}) => pasos.push({ k, titulo, hecho: !!hecho, fecha: f10(fecha), detalle: detalle || '', ...mas });
  if (primera) {
    const ubicado = r.pasos.find(p => p.k === 'ubicado')?.ok;
    poner('recibido', 'Recibido', true, e.recibido, [e.recibido ? '' : 'Sin fecha', e.wo].filter(Boolean).join(', '));
    poner('ubicado', 'Ubicado', ubicado, null, ubicado ? 'Con coordenadas' : 'Sin coordenadas');
  }
  if (m.externa) {
    poner('instalado', 'Instalado', true, m.externa.inicio, i && !i.fueraDeApp ? `Equipo ${i.serie || 'sin serie'}` : 'Se midió antes de que el reclamo estuviera en la app');
    if (i?.retirado && !i.fueraDeApp) poner('retirado', 'Retirado', true, i.fechaRetiroReal || i.fechaRetiro, '');
    const dice = { dentro: m.externa.aMano ? 'El voltaje da dentro de tolerancia; el equipo lo lleva como FT' : 'El TXT da dentro de tolerancia y el caso se lleva como FT: revisa que sea su medición', fuera: 'El TXT da fuera de tolerancia y el reclamo no se lleva como FT', error: 'El TXT da error de nivel de tensión: revisa sus datos' }[m.difiere];
    const t = m.resultado?.tension; const feb = t && !/^ERROR/.test(t.estado) ? `FebNoPer ${pct(t.febNoPer)}. ` : '';
    poner('analizado', 'Analizado', true, m.sinAnalizar ? null : i?.analisisReclamo?.fecha, dice ? `${feb}${dice}` : m.ft || (t && !m.sinAnalizar) ? textoTension(t, m.ft) : m.externa.noProcede ? 'Dentro de tolerancia, no procedente' : '', { mal: m.ft || !!dice });
    if (!m.ft) poner('informe', m.informe ? 'Informe entregado' : 'Informe', m.informe, m.informe?.fecha, '');
  } else {
    const ds = m.puntos.find(p => p.inst.reclamo?.punto === PUNTO_DS)?.inst; const cs = i?.areaInstalacion === 'Campos y Servicios';
    // En BT el despacho cuenta como hecho al existir la instalación del usuario y la del DS, aunque sean a mano (confirmado)
    // La remedición va solo en el usuario, sin equipo en el DS (confirmado)
    const solo = m.n > 1; const desp = i && (solo || ds);
    if (bt && !m.previa) poner('despachado', 'Despachado', desp, desp ? i.fechaRegistro : null, desp ? `${solo ? 'Usuario' : 'Usuario y DS'}${cs ? ', a Campos y Servicios' : ''}` : i ? 'Falta el equipo del DS' : solo ? 'Usuario' : 'Usuario y DS');
    const programada = m.etapa === 'programada';
    poner('instalado', 'Instalado', i && !programada, i?.fechaInstalacion, !i ? '' : `${programada ? 'Programado, equipo' : 'Equipo'} ${i.serie || 'sin serie'}${ds?.serie ? ` y DS ${ds.serie}` : ''}`);
    const real = i?.retirado ? f10(i.fechaRetiroReal || i.fechaRetiro) : null; const prog = f10(i?.fechaRetiro || m.retiroSugerido);
    poner('retirado', 'Retirado', i?.retirado, real || prog, !i ? '' : i.retirado ? [i.fechaInstalacion && real ? `A los ${dias(diasEntre(i.fechaInstalacion, real))}` : '', i.descargaPendiente ? 'falta la descarga' : ''].filter(Boolean).join(', ')
      : instaladaPorContratista(i) ? 'La fecha real sale del TXT' : `Programado${m.retiroSugerido && prog !== m.retiroSugerido ? `, el 8.º día es el ${f8(m.retiroSugerido)}` : ', 8.º día'}`);
    const res = m.resultado; const an = i?.analisisReclamo;
    poner('analizado', 'Analizado', res, res ? an?.fecha : null, res ? textoTension(res.tension, m.ft) : '', { mal: !!res && m.ft, minimos: m.ft ? null : minimosMedicion(m, leidos) });
  }
  // Subir la medición al sistema va en paralelo a lo demás: no detiene "Sigue ahora"
  if (primera && !m.externa) {
    const v = subidaReclamo(e); const lim = v || !i?.retirado || !i.fechaRetiroReal ? null : sumarDias(f10(i.fechaRetiroReal), PLAZOS_CONTROL.subidaReclamo);
    if (subidaSupuesta(e)) poner('subida', 'Subida al sistema', true, null, YA, { supuesto: true });
    else poner('subida', 'Subida al sistema', v, v?.fecha || lim, v ? v.por || '' : lim && r.estado !== 'cerrado' ? toca(lim, hoy) : i?.retirado ? '' : '5 días después del retiro', { vencido: !!lim && r.estado !== 'cerrado' && lim < hoy });
  }
  if (primera && !m.externa) {
    const v = inspeccionReclamo(e); const lim = m.inspeccionLimite;
    if (!v && i?.retirado && yaEnInforme(e)) poner('inspeccion', 'Inspección', true, null, YA, { supuesto: true });
    else poner('inspeccion', 'Inspección', v, v?.fecha || lim, v ? v.por || '' : lim ? toca(lim, hoy) : m.informe || i?.retirado ? '' : '9 días después del retiro', { vencido: !!lim && lim < hoy });
  }
  if (bt && primera) {
    const est = e.estudio || {}; const n = Object.keys(est.puntos || {}).length;
    poner('estudio', 'Estudio', est.diagnostico || memoHecho(est.memo, e.ft), null, est.diagnostico ? `${n} ${n === 1 ? 'punto' : 'puntos'}` : n ? `Falta el diagnóstico, ${n} ${n === 1 ? 'punto' : 'puntos'}` : '');
    poner('memo', 'Memo CPT I', memoHecho(est.memo, e.ft), null, est.memo?.codigo ? `${est.memo.codigo}${memoHecho(est.memo, e.ft) ? '' : ', falta hacerlo'}` : 'Después del estudio');
  }
  if (!m.externa && !m.previa && !m.sinInforme) {
    const lim = m.inspeccionLimite ? null : m.informeLimite;
    poner('informe', m.informe ? 'Informe entregado' : 'Informe', m.informe, m.informe?.fecha || lim, m.informe ? (m.informe.supuesto ? YA : m.informe.por ? `Lo marcó ${m.informe.por}` : '') : lim ? toca(lim, hoy) : primera ? '10 días después de la inspección' : '8 días después del retiro', { vencido: !m.informe && !!lim && lim < hoy, supuesto: !!m.informe?.supuesto });
  }
  if (r.ft?.medicion === m) {
    const { ft, remedicionInstalada: ri, limite, cerrado } = r.ft; const rem = ft.remedicion || {};
    if (llevaAviso(e)) poner('aviso', 'Aviso a DELSUR', ft.aviso, ft.aviso?.fecha, ft.aviso ? ft.aviso.por : 'Falta avisar a DELSUR');
    poner('solucion', 'Solución', ri || rem.fecha || cerrado, null, sigue?.k === 'solucion' ? sigue.titulo : '');
    poner('remedicion', 'Remedición', ri || rem.fecha, ri?.fecha || rem.fecha, ri ? `${ri.codigo} ${ri.retirado ? 'retirada' : 'en campo'}` : rem.fecha ? rem.codigo : limite ? `Antes del ${f8(limite)}, día ${DIAS_SOLUCION_FT}` : '');
    poner('normalizado', cerrado ? 'Se normalizó' : rem.normalizado === false ? 'No se normalizó' : '¿Se normalizó?', cerrado, null, cerrado ? 'Con la remedición' : '', { mal: rem.normalizado === false });
    const h = ft.solucion?.hitos || {};
    poner('cierre', 'Correo de cierre', h.correoDT, h.correoDT?.fecha, h.correoDT ? h.correoDT.por : h.remCargada ? `Remedición cargada al sistema el ${f8(f10(h.remCargada.fecha))}` : '');
  }
  // DT con trabajos: el correo va con la remedición (antes se cerraba con un código, que se sigue viendo)
  const t = r.ft ? null : r.trabajos; const antes = e.estudio?.cierre?.codigo;
  if (bt && t?.rem === m) poner('cierre', 'Correo de cierre', t.correo || antes, t.correo?.fecha, t.correo ? t.correo.por : antes || '');
  // ok: hecho; act: lo que sigue; sin: se saltó (hay algo hecho más adelante); fal: todavía no toca
  const ultimo = pasos.reduce((u, p, n) => (p.hecho ? n : u), -1);
  pasos.forEach((p, n) => { p.estado = sigue && sigue.m === m && sigue.k === p.k ? 'act' : p.mal ? 'mal' : p.hecho ? 'ok' : n < ultimo ? 'sin' : 'fal'; });
  return pasos;
}

// Tarjeta del plazo: { chip, chipTono, titulo, detalle, pct, tono, desde, hasta } (pct null: sin barra)
function plazoExpediente(e, hoy, leidos, sigue) {
  const r = e.resumen; const a = r.actual; const rec = f10(e.recibido);
  const barra = (de, a2, van = hoy) => (de && a2 ? Math.min(100, Math.max(0, Math.round((diasEntre(de, van) * 100) / Math.max(1, diasEntre(de, a2))))) : null);
  const dia = rec ? `Día ${Math.max(0, diasEntre(rec, hoy))}` : '';
  if (r.ft && !r.ft.cerrado) {
    const f = r.ft; const n = f.dias;
    return { chip: 'FT', chipTono: 'ro', titulo: `${typeof f.medicion.resultado?.tension?.febNoPer === 'number' ? pct(f.medicion.resultado.tension.febNoPer) : 'Fuera de tolerancia'}${remidiendo(r) ? ', remidiendo' : ''}`, detalle: n === null ? 'Sin fecha de instalación' : f.plazo.detenido ? `Remedición puesta a tiempo, el día ${f.plazo.dia}` : f.vencido ? `El plazo de ${DIAS_SOLUCION_FT} días venció el ${f8(f.limite)}` : `Día ${n} de ${DIAS_SOLUCION_FT} para solucionarlo`,
      pct: n === null ? null : barra(f.inicio, f.limite, f.plazo.detenido ? f.plazo.puesta.fecha : hoy), tono: f.vencido ? 'ro' : 'am', desde: ['Instalado', f.inicio], hasta: ['Límite', f.limite] };
  }
  if (r.estado === 'cerrado') {
    if (sigue?.k === 'cierre') return { icono: 'check', chipTono: 've', titulo: 'Normalizado', detalle: `Falta el correo de cierre${r.ft?.plazo.penalizado ? '. Se penalizó: la remedición se colocó tarde' : ''}`, pct: null };
    if (r.trabajos && !r.ft) {
      const a1 = minimosMedicion(r.mediciones.find(x => x.n === r.trabajos.n), leidos); const b1 = minimosMedicion(r.trabajos.rem, leidos);
      return { icono: 'check', chipTono: 've', titulo: 'Cerrado', detalle: a1 && b1 && !muchosMinimos(b1) && b1.min > a1.min ? `Los mínimos mejoraron, de ${voltios(a1.min)} a ${voltios(b1.min)}` : 'Trabajos hechos y remedidos', pct: null };
    }
    const m = [...r.mediciones].reverse().find(x => x.informe && !x.externa && !x.previa); const lim = m?.informeTentativo ? null : m?.informeLimite; const ent = f10(m?.informe?.fecha);
    const dif = lim && ent ? diasEntre(ent, lim) : null;
    return { icono: 'check', chipTono: 've', titulo: 'Cerrado', detalle: r.ft ? `El voltaje se normalizó con la remedición${r.ft.plazo.penalizado ? `. Se penalizó: se colocó el día ${r.ft.plazo.dia}${r.ft.plazo.puesta.fecha === r.ft.limite ? ', después de la hora' : ''}` : ''}` : !ent ? '' : `Informe entregado el ${f8(ent)}${dif === null ? '' : dif > 0 ? `, ${dias(dif)} antes` : dif === 0 ? ', el último día' : `, ${dias(-dif)} después`}`,
      pct: !r.ft && ent ? barra(rec, lim, ent) : null, tono: 've', desde: ['Recibido', rec], hasta: ['Límite', lim] };
  }
  const inf = plazoPendiente(e);
  if (inf) {
    const lim = inf.fecha; const n = diasEntre(hoy, lim); const ins = inf.k === 'inspeccion'; const que = ins ? 'Inspección' : 'Informe';
    return { chip: dia, titulo: n < 0 ? `${que} ${ins ? 'atrasada' : 'atrasado'} ${dias(-n)}` : n <= 1 ? `${ins ? 'La inspección' : 'El informe'} toca ${cuando(lim, hoy)}` : `${que} ${cuando(lim, hoy)}`, detalle: `${n < 0 ? 'Tocaba' : 'Toca'} el ${f8(lim)}`,
      pct: n < 0 ? null : barra(rec, lim), // atrasado va sin barra: llena parece que el caso ya llegó a su límite
      tono: TONO[urgencia(lim, hoy)], desde: ['Recibido', rec], hasta: ['Límite', lim] };
  }
  if (a?.etapa === 'en_campo' && a.retiroSugerido) {
    const f = a.retiroSugerido; const n = diasEntre(hoy, f); const lim = lineaPlazosExpediente(e, hoy).hitos.find(h => h.k === 'lim')?.fecha;
    return { chip: dia, titulo: n < 0 ? `Retiro atrasado ${dias(-n)}` : `Retiro ${cuando(f, hoy)}`, detalle: `El 8.º día ${n < 0 ? 'fue' : 'es'} el ${f8(f)}`, pct: barra(rec, lim), tono: n < 0 ? 'am' : '', desde: ['Recibido', rec], hasta: ['Informe', lim] };
  }
  if (r.trabajos && a?.inst?.retirado && a.resultado) {
    const t = r.trabajos; return { chip: `${t.hechos}/${t.lista.length}`, titulo: t.pendientes.length ? 'Trabajos en proceso' : 'Trabajos hechos', detalle: `Reclamo DT${t.motivo ? `, ${t.motivo.charAt(0).toLowerCase()}${t.motivo.slice(1)}` : ''}`, pct: null };
  }
  const titulo = a?.etapa === 'programada' ? `Se instala ${cuando(a.inst.fechaInstalacion, hoy)}` : a && !a.inst && !a.externa ? 'Sin instalar' : a?.externa && e.medidoAntes && !e.medidoAntes.informe ? 'Falta: informe' : r.siguiente ? `Falta: ${r.siguiente.label.toLowerCase()}` : e.ft?.solucion?.estado || 'Falta: revisar';
  return { chip: dia, titulo, detalle: rec ? `Recibido el ${f8(rec)}` : 'Sin fecha de recibido', pct: null };
}

// e: expediente de listaExpedientes (con su resumen); leidos: mínimos que no están guardados en el análisis
export function recorridoExpediente(e, registros, hoy, leidos = {}) {
  const r = e.resumen; let linea = null;
  if (r.ft) { const x = ftReclamos({ [e.id]: e }, registros, hoy)[0]; linea = x ? lineaCaso(x, hoy, { inst: r.ft.medicion.inst, memo: x.memo }) : null; }
  const sigue = loQueSigue(e, linea, hoy, leidos);
  return { sigue, plazo: plazoExpediente(e, hoy, leidos, sigue), mediciones: r.mediciones.map(m => ({ m, titulo: nombreMedicion(m), pasos: pasosMedicion(e, m, sigue, hoy, leidos) })) };
}
