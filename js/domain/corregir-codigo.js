// Corregir el código de un reclamo que se creó con uno equivocado. El código es también la clave del expediente
// (RE-{lo que sigue al número de medición}), así que cambiarlo es mudar todo lo que cuelga de él.
import { claveExpediente, codigoMedicion, partesCodigoRE } from './expedientes.js';
import { normalizarCodigo } from './trabajo.js';

const ARCHIVOS = ['archivosRemedicion', 'archivosEstudio', 'fotosEstudio']; // en {carpeta}/reclamo/{id}

// Cambia el código viejo por el nuevo donde aparezca, en textos y claves, sin tocar el número de medición (RE1, RE2…)
export function cambiadorDeCodigo(restoViejo, restoNuevo) {
  const re = new RegExp(`(?<![A-Za-z0-9])(RE\\d)${restoViejo}(?!\\d)`, 'gi');
  const texto = s => s.replace(re, (_, n) => n + restoNuevo);
  const todo = v => {
    if (typeof v === 'string') return texto(v); if (Array.isArray(v)) return v.map(todo);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [texto(k), todo(x)])) : v;
  };
  return todo;
}

// Las instalaciones del código equivocado: las ligadas al expediente se mudan siempre; las que solo tienen el mismo código
// se pueden dejar, porque ese código puede ser de otro reclamo
export function instalacionesDelCodigo(id, registros) {
  return (registros || []).filter(r => r.reclamo?.id === id || claveExpediente(r.caso) === id).map(r => ({ inst: r, ligada: r.reclamo?.id === id }));
}

// Lo que se ve antes de guardar. '' en error si se puede; soloNumero: es el mismo reclamo con otro número de medición
export function revisarCodigoNuevo(id, escrito, { reclamos, records, levantamientos, dibujos }) {
  const nuevo = normalizarCodigo(escrito); const e = reclamos?.[id]; const p = partesCodigoRE(nuevo);
  if (!nuevo) return { nuevo, error: '', vacio: true };
  if (!p) return { nuevo, error: 'El código va así: RE182026201' };
  if (nuevo === normalizarCodigo(e?.codigo)) return { nuevo, error: 'Es el mismo código que ya tiene' };
  const idNuevo = claveExpediente(nuevo); const soloNumero = idNuevo === id;
  if (!soloNumero && reclamos?.[idNuevo]) return { nuevo, idNuevo, error: `Ya hay un reclamo con ese código: ${[reclamos[idNuevo].codigo, reclamos[idNuevo].nombre].filter(Boolean).join(', ')}` };
  const cambiar = cambiadorDeCodigo(id.slice(3), p.resto); const con = m => Object.entries(m || {}).filter(([, x]) => [x?.referencia, x?.nombre].some(t => typeof t === 'string' && cambiar(t) !== t));
  return { nuevo, idNuevo, soloNumero, error: '', instalaciones: soloNumero ? [] : instalacionesDelCodigo(id, records), yaEstaban: soloNumero ? [] : instalacionesDelCodigo(idNuevo, records).map(x => x.inst),
    levantamientos: soloNumero ? [] : con(levantamientos), dibujos: soloNumero ? [] : con(dibujos) };
}

// Las rutas que cambian. e: el expediente recién leído; dejar: ids de instalaciones que se quedan con el código viejo;
// datosDibujos: { id: texto guardado }. Devuelve { copiar: [[de, a]], cambios: { ruta: valor } }
export function planCorregirCodigo(id, r, { e, dejar = {}, equipos, libro, datosDibujos = {}, firma, reclamos = {} }) {
  const viejo = normalizarCodigo(e.codigo);
  // Los que dicen ser el mismo caso que este
  const mismos = Object.fromEntries(Object.entries(reclamos).filter(([k, x]) => k !== id && x?.mismoCaso?.codigo && normalizarCodigo(x.mismoCaso.codigo) === viejo).map(([k]) => [`reclamos/${k}/mismoCaso/codigo`, r.nuevo]));
  if (r.soloNumero) return { copiar: [], cambios: { [`reclamos/${id}/codigo`]: r.nuevo, [`reclamos/${id}/codigosAntes/${viejo}`]: firma, ...mismos } };
  const { resto } = partesCodigoRE(r.nuevo); const cambiar = cambiadorDeCodigo(id.slice(3), resto);
  const cambios = { ...mismos, [`reclamos/${id}`]: null, [`reclamos/${r.idNuevo}`]: { ...cambiar({ ...e, codigosAntes: null }), codigo: r.nuevo, codigosAntes: { ...(e.codigosAntes || {}), [viejo]: firma } } };
  r.instalaciones.filter(x => x.ligada || !dejar[x.inst.id]).forEach(({ inst, ligada }) => {
    const p = partesCodigoRE(inst.caso);
    if (p && claveExpediente(inst.caso) === id) cambios[`analizadores/${inst.id}/caso`] = codigoMedicion(resto, p.n);
    if (ligada) cambios[`analizadores/${inst.id}/reclamo/id`] = r.idNuevo;
    // El préstamo del equipo dice de qué caso es: con eso se encuentra al deshacer un despacho
    (equipos || []).filter(q => q.id === inst.equipoId).forEach(q => Object.entries(q.movimientos || {}).forEach(([i, m]) => {
      if (typeof m?.nota === 'string' && cambiar(m.nota) !== m.nota) cambios[`equipos/${q.id}/movimientos/${i}/nota`] = cambiar(m.nota);
    }));
  });
  [['levantamientos', r.levantamientos], ['dibujos', r.dibujos]].forEach(([nodo, l]) => l.forEach(([k, x]) => ['referencia', 'nombre'].forEach(c => {
    if (typeof x[c] === 'string' && cambiar(x[c]) !== x[c]) cambios[`${nodo}/${k}/${c}`] = cambiar(x[c]);
  })));
  Object.entries(datosDibujos).forEach(([k, t]) => { if (typeof t === 'string' && cambiar(t) !== t) cambios[`dibujosDatos/${k}/datos`] = cambiar(t); });
  Object.entries(libro || {}).forEach(([anio, l]) => Object.entries(l || {}).forEach(([n, x]) => {
    const c = x?.casos?.[`reclamo~${id}`]; if (!c) return; const base = `config/memoBT/codigos/${anio}/${n}/casos`;
    cambios[`${base}/reclamo~${id}`] = null; cambios[`${base}/reclamo~${r.idNuevo}`] = cambiar(c);
  }));
  return { copiar: ARCHIVOS.map(a => [`${a}/reclamo/${id}`, `${a}/reclamo/${r.idNuevo}`]), cambios };
}
