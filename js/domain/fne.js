// FNE, Formulario de Necesidades de Ejecución: el archivo que se comparte con DELSUR. Desde enero de 2027 los trabajos los
// ejecuta el área comercial de DELSUR y la ejecución se pide agregando el caso a ese archivo, ya no por correo a INNOVA
// Construcción (los que ya se habían pedido ahí siguen ahí). Un trabajo menor no lleva presupuesto: lleva una RI, que genera
// el equipo. Funciones puras. Se guarda en ft.solucion:
//   fne: { fecha, por }  el caso está en el FNE desde esa fecha      fneFila: { tipo, recurso, descripcion, ds }  lo que se corrigió
//   ri: el presupuesto (01-2026/900) o la RI (RI00090001)           alFNE: { fecha, por }  era de Construcción y hay que agregarlo
import { estadoControl, hechoAntes, pasaAlFNE, trabajoCaso } from './control.js';
import { diasEntre, sumarDias } from './trabajo.js';

export const COLUMNAS_FNE = ['ID PROPUESTA', 'ID PROYECTO', 'COD SIGET', 'TIPO DE TRABAJO', 'PRIORIDAD', 'ESTADO ATC', 'EMERGENCIA', 'JUSTIFICACIÓN URGENCIA', 'DÍAS TRANSCURRIDOS SIN SOLUCIÓN',
  'FECHA PENALIZACIÓN (82 DÍAS)', 'TRANSFORMADOR', 'PPTO/RI', 'MEMORANDO', 'DESCRIPCIÓN DE OBRA A EJECUTAR', 'DIRECCIÓN', 'FECHA LÍMITE APLICABLE', 'RECURSO A SOLICITAR', 'FECHA PROPUESTA DE EJECUCIÓN',
  'NÚMERO DE CUADRILLAS', 'PAREJAS DE LINIEROS', 'OBSERVACIONES DEL PROGRAMADOR', 'ID JORNADA INTERNO', 'LÍMITE MANIOBRA REGISTRADO', 'DÍAS RESTANTES (+) / VENCIDOS (-)'];
// Los que trae el archivo. Un trabajo menor que no es de TAP no tiene tipo conocido: se escribe
export const TIPOS_FNE = ['MAYOR', 'MENOR-TAP']; export const RECURSOS_FNE = ['CUADRILLAS', 'PAREJAS DE LINIEROS'];
const DIA_PENALIZA = 82; const DIAS_EJECUTAR = { menor: 15, mayor: 30 }; // desde que DELSUR aprueba el memo (menor) o el presupuesto (mayor)

const f10 = f => String(f || '').slice(0, 10); const dma = f => f10(f).split('-').reverse().join('/');
const limpio = t => String(t ?? '').replace(/\s+/g, ' ').trim(); const norm = t => limpio(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// '90001' o 'ri 90001' → 'RI00090001'; '' si no es una RI (8 números)
export function leerRI(t) { const m = /^(?:RI)?(\d{4,8})$/.exec(norm(t).replace(/[\s.-]/g, '')); return m ? `RI${m[1].padStart(8, '0')}` : ''; }
// '01-2026/900 RI00090001' → ['01-2026/900', 'RI00090001']
const numeros = t => [...norm(t).matchAll(/(\d{2})-(\d{4})[/-](\d+)|RI\s?(\d+)/g)].map(m => (m[4] ? `RI${m[4]}` : `${m[1]}-${m[2]}/${m[3]}`));

// Cuándo hay que tenerlo ejecutado: 15 o 30 días desde la aprobación, sin pasar del día 82 (confirmado por el equipo)
export function limiteFNE(x) {
  const sol = { ...x.ft?.solucion, trabajo: trabajoCaso(x) }; const h = sol.hitos || {}; const penal = x.inicio ? sumarDias(f10(x.inicio), DIA_PENALIZA) : '';
  const aprobado = f10((sol.trabajo === 'mayor' ? h.pttoAprobado : h.memoAprobado)?.fecha); const plazo = aprobado && sol.trabajo ? sumarDias(aprobado, DIAS_EJECUTAR[sol.trabajo]) : '';
  return { penal, limite: [penal, plazo].filter(Boolean).sort()[0] || '' };
}

// Una poda con balanceo lleva presupuesto (regla del equipo): si se marcó que no, se avisa en vez de pedirle la RI
export function faltaPresupuesto(x) { const sol = x.ft?.solucion || {}; const t = norm(sol.fneFila?.descripcion || x.ft?.antes?.trabajo); return sol.trabajo === 'menor' && /\bPODA/.test(t) && /BALANCE/.test(t); }
// En qué va cada caso FT con el FNE: 'ri' (falta generarla), 'dato' (falta otro dato), 'agregar', 'espera' (ya está, sin fecha),
// 'fecha' (DELSUR ya puso fecha), 'construccion' (se había pedido a INNOVA Construcción) o null (todavía no le toca o ya pasó).
// c: { nombre, direccion, ds, memo } del caso
export function filaFNE(x, c = {}) {
  const sol = { ...x.ft?.solucion, trabajo: trabajoCaso(x) }; const h = sol.hitos || {}; const rem = x.ft?.remedicion || {}; const f = sol.fneFila || {}; const hecho = k => !!h[k] || hechoAntes(x, k);
  if (x.cerrado || x.remedicionInstalada || rem.fecha || typeof rem.normalizado === 'boolean' || hecho('ejecutado')) return null;
  const descripcion = f.descripcion || (/\bTAP\b/.test(norm(x.ft?.antes?.trabajo)) && sol.trabajo === 'menor' ? 'Cambio de TAP' : limpio(x.ft?.antes?.trabajo));
  const tap = sol.trabajo === 'menor' && /\bTAP\b/.test(norm(descripcion));
  const r = { x, codigo: x.codigoCaso || x.codigo, nombre: c.nombre || '', direccion: limpio(c.direccion), memo: limpio(c.memo), ds: f.ds || limpio(c.ds).toUpperCase(), ppto: numeros(sol.ri).join('; ') || limpio(sol.ri), descripcion,
    tipo: f.tipo || (sol.trabajo === 'mayor' ? 'MAYOR' : tap ? 'MENOR-TAP' : ''), recurso: f.recurso || (sol.trabajo === 'mayor' ? 'CUADRILLAS' : tap ? 'PAREJAS DE LINIEROS' : ''),
    ...limiteFNE(x), desde: f10(sol.fne?.fecha || h.ejecSolicitada?.fecha), programada: f10(h.ejecConfirmada?.programada), faltan: [] };
  if (sol.fne) return { ...r, k: r.programada ? 'fecha' : 'espera' };
  const pasa = pasaAlFNE(x); if (pasa) r.deConstruccion = f10(h.ejecSolicitada?.fecha) || true;
  if (hecho('ejecSolicitada') && !pasa) return { ...r, k: 'construccion' };
  if (!pasa && ['Elaboración de PTTO', 'Aprobación de presupuesto'].includes(estadoControl(x))) return null; // todavía se espera el presupuesto, aunque el control diga trabajo menor
  if (!pasa && (!hecho('memoAprobado') || (sol.trabajo === 'mayor' && !hecho('pttoAprobado')))) return null;
  if (!sol.trabajo) return { ...r, k: 'dato', faltan: ['trabajo'] };
  if (faltaPresupuesto(x)) return { ...r, k: 'dato', faltan: ['presupuesto'] };
  if (!r.ppto && sol.trabajo === 'menor') return { ...r, k: 'ri', faltan: ['ri'] };
  r.faltan = [!r.ppto && 'ppto', !r.descripcion && 'descripcion', !r.tipo && 'tipo', !r.recurso && 'recurso', !r.ds && 'ds'].filter(Boolean);
  return { ...r, k: r.faltan.length ? 'dato' : 'agregar' };
}
export const FALTA_FNE = { presupuesto: 'el presupuesto: una poda con balanceo sí lleva', trabajo: 'decir si necesita presupuesto', ri: 'la RI', ppto: 'el número del presupuesto', descripcion: 'la descripción de la obra', tipo: 'el tipo de trabajo', recurso: 'el recurso', ds: 'el transformador' };

// Para la lista de Control: quién ejecuta el trabajo y desde cuándo. f: de filaFNE. → { quien, texto }
export function quienEjecuta(f, hoy) {
  const dm = x => `${Number(x.slice(8, 10))}/${Number(x.slice(5, 7))}`; const desde = f.desde ? ` desde el ${dm(f.desde)}` : '';
  const fecha = f.programada ? (f.programada < hoy ? `la ejecución era el ${dm(f.programada)}` : `se ejecuta el ${dm(f.programada)}`) : '';
  if (f.k === 'espera' || f.k === 'fecha') return { quien: 'fne', texto: `En el FNE${desde}, ${fecha || 'DELSUR no ha puesto fecha'}` };
  if (f.k === 'construccion') return { quien: 'construccion', texto: `Con INNOVA Construcción${desde}, ${fecha || 'sin fecha de ejecución'}` };
  return { quien: 'agregar', texto: `Por agregar al FNE${f.faltan.length ? `, falta ${f.faltan.map(k => FALTA_FNE[k]).join(', ')}` : ''}` };
}

// Todos por grupo, lo que vence primero arriba. datosDe(x) → { nombre, direccion, ds, memo }
export function gruposFNE(lista, datosDe) {
  const g = { ri: [], dato: [], agregar: [], espera: [], fecha: [], construccion: [] };
  lista.forEach(x => { const f = filaFNE(x, datosDe(x)); if (f) g[f.k].push(f); });
  Object.entries(g).forEach(([k, l]) => l.sort((a, b) => (k === 'fecha' ? a.programada.localeCompare(b.programada) : 0) || (a.limite || '9').localeCompare(b.limite || '9') || a.codigo.localeCompare(b.codigo)));
  return { ...g, pendientes: g.ri.length + g.dato.length + g.agregar.length };
}

// La fila como va en el archivo (24 columnas). Quedan vacías las de DELSUR (fechas, cuadrillas, observaciones) y sus números
// internos. Los días son los del caso en la app
export function celdasFNE(f, hoy) {
  const { x } = f; const v = { 0: f.codigo, 2: f.codigo, 3: f.tipo, 4: x.inicio ? 'Crítica' : 'Por validar', 6: 'No', 8: x.inicio ? diasEntre(f10(x.inicio), hoy) : 'Por validar', 9: dma(f.penal), 10: f.ds, 11: f.ppto, 12: f.memo, 13: f.descripcion, 14: f.direccion,
    15: dma(f.limite), 16: f.recurso, 23: f.limite ? diasEntre(hoy, f.limite) : '' };
  return COLUMNAS_FNE.map((_, i) => limpio(v[i]));
}
export const textoFNE = (filas, hoy) => filas.map(f => celdasFNE(f, hoy).join('\t')).join('\r\n');

// ── Leer el archivo compartido ── libro: { orden, hojas: { nombre: filas } }
export function hojaFNE(libro) {
  for (const n of libro.orden || Object.keys(libro.hojas)) {
    const filas = libro.hojas[n] || []; const i = filas.slice(0, 10).findIndex(f => { const l = f.map(norm); return l.includes('ID PROPUESTA') && l.includes('PPTO/RI'); });
    if (i >= 0) return { nombre: n, i, filas };
  }
  return null;
}
const fechaCelda = v => { if (typeof v === 'number' && v > 40000 && v < 70000) return new Date(Math.round((Math.floor(v) - 25569) * 86400000)).toISOString().slice(0, 10); const m = /^(\d{1,2})\/(\d{1,2})\/(20\d{2})/.exec(limpio(v)); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
export function leerFNE(libro) {
  const h = hojaFNE(libro); if (!h) return null; const cab = h.filas[h.i].map(norm); const col = t => cab.findIndex(c => c.startsWith(norm(t)));
  const c = { codigo: col('COD SIGET'), id: col('ID PROPUESTA'), penal: col('FECHA PENALIZACION'), ppto: col('PPTO/RI'), memo: col('MEMORANDO'), programada: col('FECHA PROPUESTA') };
  return h.filas.slice(h.i + 1).map((f, i) => ({ fila: h.i + 2 + i, codigo: norm(f[c.codigo] || f[c.id]).replace(/\s/g, ''), penal: fechaCelda(f[c.penal]), ppto: limpio(f[c.ppto]), memo: limpio(f[c.memo]), programada: fechaCelda(f[c.programada]) })).filter(f => f.codigo);
}

// El archivo contra la app. lista: los casos FT. { marcar: ya están en el archivo y la app no lo sabía; fechas: DELSUR puso o
// cambió la fecha; difieren: [{ x, codigo, textos }]; otros: cuántas filas no son casos FT de la app }
export function compararFNE(filas, lista, datosDe) {
  const por = new Map(lista.map(x => [norm(x.codigoCaso || x.codigo).replace(/\s/g, ''), x])); const marcar = []; const fechas = []; const difieren = []; let otros = 0; const vistos = new Set();
  filas.forEach(f => {
    const x = por.get(f.codigo); if (!x) { otros++; return; } if (vistos.has(x)) { difieren.push({ x, codigo: f.codigo, textos: [`Está repetido en el archivo (fila ${f.fila})`] }); return; } vistos.add(x);
    const sol = x.ft?.solucion || {}; const r = filaFNE(x, datosDe(x)); const c = datosDe(x); const t = [];
    if (!r && (x.cerrado || x.remedicionInstalada || sol.hitos?.ejecutado || x.ft?.remedicion || hechoAntes(x, 'ejecutado'))) { difieren.push({ x, codigo: f.codigo, textos: ['En la app el trabajo ya está ejecutado'] }); return; }
    if (!sol.fne) marcar.push({ x, codigo: f.codigo });
    if (f.programada && f.programada !== f10(sol.hitos?.ejecConfirmada?.programada)) fechas.push({ x, codigo: f.codigo, programada: f.programada, antes: f10(sol.hitos?.ejecConfirmada?.programada) });
    const a = numeros(f.ppto).join('; '); const b = numeros(sol.ri).join('; '); if (b && a !== b) t.push(`PPTO/RI: en el archivo ${f.ppto || 'no está'}, en la app ${b}`); else if (a && !b) t.push(`PPTO/RI: en la app falta, en el archivo es ${a}`);
    if (limpio(c.memo) && norm(f.memo).replace(/\s/g, '') !== norm(c.memo).replace(/\s/g, '')) t.push(`Memo: en el archivo ${f.memo || 'no está'}, en la app ${limpio(c.memo)}`);
    const { penal } = limiteFNE(x); if (penal && f.penal !== penal) t.push(`Penalización: en el archivo ${dma(f.penal) || 'no está'}, en la app ${dma(penal)}`);
    if (t.length) difieren.push({ x, codigo: f.codigo, textos: t });
  });
  lista.forEach(x => { if (!vistos.has(x) && ['espera', 'fecha'].includes(filaFNE(x)?.k)) difieren.push({ x, codigo: x.codigoCaso || x.codigo, textos: ['En la app dice que está en el FNE y en el archivo no aparece'], quitar: true }); });
  return { marcar, fechas, difieren, otros, total: filas.length };
}
