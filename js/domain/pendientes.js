// Pendientes del Inicio: se calculan a partir de los datos, no se anotan a mano.
// Función pura: recibe los datos y la fecha de hoy y devuelve la lista ordenada.
import {
  agruparCampanas, areaDeInstalacion, flujoBT, nombreCampana, tipoDeRegistro, urgencia,
} from './trabajo.js';
import { listaExpedientes, todosFT } from './expedientes.js';
import { casosDeFecha, fechasDe } from './fechas.js';
import { faltaCierre } from './control.js';
import { faltaSistema } from './control.js';
import { faltaAviso, faltaResumen } from './ft.js';
import { instalacionDeCaso, margenCR, obligatoriosDe, resultadoCaso, situacionCaso } from './resultados.js';

// Orden de las urgencias en pantalla
export const GRUPOS = [
  ['vencido', 'Vencido'],
  ['hoy', 'Hoy'],
  ['proximo', 'Próximos días'],
  ['sin_fecha', 'Por hacer'],
];

// registros: instalaciones (analizadores); campanasGuardadas: { [clave|area]: { entrega } }
// reclamos: expedientes de reclamo (reclamos/{id}); solo ellos generan pendientes de reclamo
// area: 'CPT MT' | 'CPT BT' | null (todas)
// desde: 'AAAA-MM-DD' o null. Lo que venció o se retiró antes de esa fecha no se cuenta
// (sirve para no arrastrar mediciones viejas registradas antes de usar el seguimiento).
export function calcularPendientes({ registros, campanasGuardadas = {}, reclamos = {}, hoy, area = null, desde = null }) {
  const lista = [];
  const delArea = r => !area || areaDeInstalacion(r) === area;
  const cuenta = fecha => !desde || (fecha && fecha >= desde);

  for (const r of registros) {
    if (!delArea(r)) continue;
    const tipo = tipoDeRegistro(r);
    const ref = { id: r.id, caso: r.caso, serie: r.serie, lugar: r.lugar, tipo };

    // Retiro programado
    if (!r.retirado && r.fechaRetiro && cuenta(r.fechaRetiro)) {
      const u = urgencia(r.fechaRetiro, hoy);
      if (u !== 'ok') lista.push({ ...ref, clase: 'retiro', urgencia: u, fecha: r.fechaRetiro, titulo: `Retirar ${r.serie || 'equipo'}`, detalle: detalleCaso(r) });
    }
    // Descarga pendiente después del retiro
    if (r.retirado && r.descargaPendiente && cuenta(r.fechaRetiroReal)) {
      lista.push({ ...ref, clase: 'descarga', urgencia: 'sin_fecha', fecha: r.fechaRetiroReal || null, titulo: `Descargar medición de ${r.serie || 'equipo'}`, detalle: detalleCaso(r) });
    }
    // Requerimiento con fecha de entrega
    if (tipo === 'requerimiento' && r.entregaLimite && !r.entregaRealizada && cuenta(r.entregaLimite)) {
      const u = urgencia(r.entregaLimite, hoy);
      if (u !== 'ok') lista.push({ ...ref, clase: 'requerimiento', urgencia: u, fecha: r.entregaLimite, titulo: `Entregar requerimiento ${r.caso || ''}`.trim(), detalle: r.lugar || '' });
    }
  }

  // Campañas sin entregar: las Fechas que están por instalarse, las CR que ya no alcanzan y la entrega (día 10 del mes siguiente)
  for (const c of agruparCampanas(registros, hoy, campanasGuardadas)) {
    if (area && c.area !== area) continue;
    const g = campanasGuardadas[c.clave] || {};
    if (g.entrega || !cuenta(c.fechaEntrega)) continue;
    lista.push(...fechasSinPreparar(c, g, registros, hoy), ...crSinAlcanzar(c, g, registros, hoy));
    const u = urgencia(c.fechaEntrega, hoy);
    if (u !== 'ok') lista.push({ clase: 'campana', clave: c.clave, tipo: 'campana', urgencia: u, fecha: c.fechaEntrega, titulo: `Cargar la campaña ${nombreCampana(c)} en el sistema CPT DELSUR`, detalle: `${c.area} · ${c.casos.length || c.resumen.total} ${(c.casos.length || c.resumen.total) === 1 ? 'caso' : 'casos'}` });
  }

  // Expedientes de reclamo: instalar la medición, hacer la inspección y entregar el informe
  for (const e of listaExpedientes(reclamos, registros, hoy)) {
    if (area && e.area !== area) continue;
    const ref = { clase: 'reclamo', tipo: 'reclamo', id: e.id, caso: e.codigo };
    const actual = e.resumen.actual;
    if (actual?.etapa === 'sin_instalar' && e.resumen.estado !== 'cerrado') {
      lista.push({ ...ref, urgencia: 'sin_fecha', fecha: e.recibido || null, titulo: `Ubicar e instalar el reclamo ${actual.codigo}`, detalle: e.nombre || '' });
    }
    for (const m of e.resumen.informePendiente) {
      if (!m.plazo || !cuenta(m.inst.fechaRetiroReal)) continue;
      const { k, fecha } = m.plazo; const u = urgencia(fecha, hoy);
      lista.push({ ...ref, clase: 'informe', urgencia: u === 'ok' ? 'sin_fecha' : u, fecha, titulo: `${k === 'inspeccion' ? 'Hacer la inspección' : 'Entregar informe'} del reclamo ${m.codigo}`, detalle: e.nombre || '' });
    }
  }

  // Casos fuera de tolerancia (campañas y reclamos): avisar a DELSUR de inmediato (solo MT) y no pasar los 90 días
  for (const x of todosFT(campanasGuardadas, reclamos, registros, hoy)) {
    if (area && x.area !== area) continue;
    const ref = { clase: 'ft', tipo: x.tipo, clave: x.clave, id: x.id, caso: x.codigo }; const cierre = x.cerrado && x.ft.antes ? faltaCierre(x, hoy) : '';
    if (cierre) lista.push({ ...ref, urgencia: 'sin_fecha', fecha: null, titulo: cierre === 'correoDT' ? `Mandar el correo de cierre de ${x.codigo}` : `Cargar al sistema la remedición de ${x.codigo}`, detalle: x.caso.nombre || '' });
    if (x.cerrado) continue;
    if (faltaAviso(x)) lista.push({ ...ref, urgencia: 'hoy', fecha: hoy, titulo: `Avisar a DELSUR del caso FT ${x.codigo}`, detalle: x.caso.nombre || '' });
    if (faltaSistema(x)) lista.push({ ...ref, urgencia: 'hoy', fecha: hoy, titulo: `Subir al sistema el caso FT ${x.codigo}`, detalle: x.caso.nombre || '' });
    if (faltaResumen(x)) lista.push({ ...ref, urgencia: 'hoy', fecha: hoy, titulo: `Enviar por correo el Resumen punto medido de ${x.codigo}`, detalle: x.caso.nombre || '' });
    if (x.limite && !x.plazo?.detenido && cuenta(x.limite)) {
      const u = urgencia(x.limite, hoy);
      if (u !== 'ok') lista.push({ ...ref, urgencia: u, fecha: x.limite, titulo: `Plazo de 90 días del caso FT ${x.codigo}`, detalle: x.caso.nombre || '' });
    }
  }

  const orden = Object.fromEntries(GRUPOS.map(([k], i) => [k, i]));
  return lista.sort((a, b) => orden[a.urgencia] - orden[b.urgencia] || (a.fecha || '9').localeCompare(b.fecha || '9'));
}

// Fechas que se instalan hoy o en los próximos días y no están listas: casos sin equipo, sin enviar a Despachos o (en BT)
// sin cartas. Lo que ya está instalado o no se mide no cuenta, y al pasar el día deja de salir
function fechasSinPreparar(c, g, registros, hoy) {
  const bt = flujoBT(c.area); const usaCartas = bt && Object.values(g.fechas || {}).some(f => f?.cartas);
  return fechasDe(g).flatMap(n => {
    const f = g.fechas?.[n] || {}; const u = urgencia(f.instalacion, hoy); if (u !== 'hoy' && u !== 'proximo') return [];
    const casos = casosDeFecha(c.casos, n); const l = casos.filter(x => { const inst = instalacionDeCaso(x, registros); return !inst && situacionCaso(x, inst, hoy).clave !== 'sin_medir' && resultadoCaso(x, inst).medicion !== 'no_medida'; });
    const sinEquipo = l.filter(x => !x.programa?.equipo).length;
    const falta = [sinEquipo ? `${sinEquipo} sin equipo` : '', l.length ? `${l.length} sin enviar a Despachos` : '', bt && !f.cartas && casos.length && (l.length || usaCartas) ? 'sin cartas' : ''].filter(Boolean);
    return falta.length ? [{ clase: 'fecha', clave: c.clave, n, tipo: 'campana', urgencia: u, fecha: f.instalacion, titulo: `Preparar la Fecha ${n} de ${nombreCampana(c)}`, detalle: `${c.area} · ${falta.join(', ')}` }] : [];
  });
}
// El listado traía CR suficientes, pero con las fallidas y las que no se midieron ya no alcanzan para las obligatorias
function crSinAlcanzar(c, g, registros, hoy) {
  const obligatorios = obligatoriosDe(g, c.area); const cr = c.casos.filter(x => x.tipo === 'CR'); if (!obligatorios || cr.length < obligatorios) return [];
  const m = margenCR(cr.map(caso => { const inst = instalacionDeCaso(caso, registros); return { caso, situacion: situacionCaso(caso, inst, hoy), resultado: resultadoCaso(caso, inst) }; }), obligatorios);
  return m.margen < 0 ? [{ clase: 'margen', clave: c.clave, tipo: 'campana', urgencia: 'sin_fecha', fecha: c.fechaEntrega, titulo: `Ya no alcanzan las CR de ${nombreCampana(c)}`,
    detalle: `${c.area} · ${m.faltan === 1 ? 'falta 1 válida' : `faltan ${m.faltan} válidas`} y ${m.quedan ? `${m.quedan === 1 ? 'queda 1' : `quedan ${m.quedan}`} por medir o analizar` : 'ya no quedan por medir'}` }] : [];
}

function detalleCaso(r) {
  return [r.caso ? 'Caso ' + r.caso : '', r.lugar].filter(Boolean).join(' · ');
}
