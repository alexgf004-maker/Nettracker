// Previsto contra medido: al abrir el cierre de un estudio con su remedición se guarda el resultado (estudio/previsto) para
// el marcador de Control de casos; los casos de antes se comparan desde ahí, leyendo sus TXT
import { db, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { showToast } from '../ui.js';
import { tapEstudio } from '../domain/estudio-bt.js';
import { cambioComparado, otrosTrabajos, posicionTap, previstoContraMedido, previstoGuardado } from '../domain/previsto.js';
import { placaDe } from '../domain/tap.js';
import { render } from '../views/render.js';
import { datosEstudio, leerTXTPunto, leerTXTRemedicion, puntosEstudio, remedicionEstudio, rutaEstudio } from './estudio.js';

const casoDe = e => (e.tipo === 'reclamo' ? state.reclamos?.[e.id] : state.campanas?.[e.clave]?.casos?.[e.id]) || {};
export function previstoEstudio(e = state.estudio) {
  const est = datosEstudio(e); const puntos = puntosEstudio(est, e.lecturas).filter(p => p.analisis); const usuario = puntos.find(p => p.rol === 'usuario'); const rem = remedicionEstudio(e);
  if (!usuario || !rem?.analisis || rem.desdeDT) return null; // un reclamo DT con trabajos no se compara: ya estaba dentro
  return { hay: true, x: previstoContraMedido({ usuario, rem, est, rt: placaDe(est.tap, est.tap?.actual) ? tapEstudio(puntos, est.tap) : null }), otros: otrosTrabajos(est, casoDe(e).ft?.solucion?.arreglo) };
}
const igual = (a, b) => (!a && !b) || (!!a && !!b && Object.keys(a).every(k => a[k] === b[k]));
export function guardarPrevisto(e, x) {
  const nuevo = previstoGuardado(x); const clave = JSON.stringify(nuevo); if (e.previstoPuesto === clave || igual(nuevo, datosEstudio(e).previsto)) return;
  e.previstoPuesto = clave; return update(ref(db, rutaEstudio(e)), { previsto: nuevo });
}

// Todos los casos con estudio: los ya comparados y los que tienen con qué compararse
export function casosPrevisto(area = '') {
  const L = [];
  if (!area || area === 'CPT BT') {
    Object.entries(state.campanas || {}).forEach(([clave, g]) => { if (g?.area === 'CPT BT') Object.entries(g.casos || {}).forEach(([id, c]) => { if (c.ft?.estudio) L.push({ tipo: 'campana', clave, id, caso: c.codigo || c.codigoEnte || id, mes: `${g.anio}-${String(g.mes).padStart(2, '0')}`, c, est: c.ft.estudio }); }); });
    Object.entries(state.reclamos || {}).forEach(([id, c]) => { if (c?.area === 'CPT BT' && c.estudio) L.push({ tipo: 'reclamo', clave: 'reclamo', id, caso: c.codigo || id, mes: String(c.recibido || '').slice(0, 7), c, est: c.estudio }); });
  }
  const fila = x => ({ tipo: x.tipo, clave: x.clave, id: x.id, caso: x.caso, mes: x.mes, nombre: x.c.nombre || '', ds: x.est.trafoVerificado || x.est.trafoCaso || x.c.corte || x.c.ct || '', previsto: x.est.previsto || null, otros: otrosTrabajos(x.est, x.c.ft?.solucion?.arreglo) });
  const listo = x => {
    if (x.est.previsto || state.previstoSin?.has(`${x.clave}|${x.id}`) || !placaDe(x.est.tap, x.est.tap?.actual)) return false;
    if (posicionTap(x.est.cierre?.tapFinal) && !cambioComparado(x.est)) return false; // el TAP quedó donde estaba
    if (!Object.values(x.est.puntos || {}).some(p => p.rol === 'usuario' && (p.archivo || p.instId))) return false;
    const rem = remedicionEstudio(x); return !!rem && !rem.desdeDT && rem.febNoPer !== null;
  };
  return { hechos: L.filter(x => x.est.previsto).map(fila), listos: L.filter(listo) };
}
export async function compararPrevistos(area = '') {
  const { listos } = casosPrevisto(area); if (!listos.length || state.comparando) return;
  let n = 0; let bien = 0; state.previstoSin ??= new Set();
  for (const x of listos) {
    state.comparando = `${++n} de ${listos.length}`; render();
    const e = { tipo: x.tipo, clave: x.clave, id: x.id, codigo: x.caso, lecturas: {} };
    try {
      await Promise.all(Object.entries(x.est.puntos || {}).map(async ([pid, p]) => { const d = await leerTXTPunto(e, pid, p); if (d) e.lecturas[pid] = d; }));
      e.lecturaRem = await leerTXTRemedicion(e); const r = previstoEstudio(e);
      if (r?.x) { await guardarPrevisto(e, r.x); bien++; } else state.previstoSin.add(`${x.clave}|${x.id}`);
    } catch (err) { console.error(err); state.previstoSin.add(`${x.clave}|${x.id}`); }
  }
  state.comparando = ''; const mal = listos.length - bien;
  showToast(`${bien} ${bien === 1 ? 'caso comparado' : 'casos comparados'}${mal ? `. ${mal} sin comparar: falta un TXT o el TAP no cambió` : ''}`); render();
}
export function verMarcadorTap() { window.switchTab('control'); if (state.tab === 'control') window.setControlVista('tap'); }
export function abrirPrevisto(clave, id) { if (clave === 'reclamo') window.estudioReclamo(id, 'cierre'); else window.estudioCasoFT(clave, id, 'cierre'); }
