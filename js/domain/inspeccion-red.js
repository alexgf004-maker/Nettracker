// Inspección de la red BT en el levantamiento (pedido del equipo, maqueta aprobada): por vano el conductor visto en campo
// y su estado, por poste su estado y por transformador lo que se revisa en él. De ahí salen los hallazgos agrupados por
// tramo seguido para el memo y la propuesta. Funciones puras.
// Datos: vanos/{id}.calibre (calibre de las fases, el mismo de Dibujar) y vanos/{id}/insp = { disp, fasesMat, neutroCal,
// neutroMat, sistema, estado, marcas: { k: true } }; puntos/{id}/insp = { material, marcas } y puntos/{id}/inspTrafo =
// { tap, bajadasCal, bajadasMat, conectores, tierra, marcas }.
import { listaPuntos, listaVanos, metrosDeVano } from './levantamiento.js';
import { CALIBRES, textoAltura } from './red.js';

// Los mismos calibres de Dibujar (el de las fases es el mismo dato del vano) y el 3/0
export const CALIBRES_INSP = [...CALIBRES, '#3/0'];
export const MATERIALES_INSP = ['ALFP', 'ACSR', 'Copperweld', 'Cobre'];
// Confirmado: "entorchado" es cuando las fases van trenzadas
export const DISPOSICION = [['abierta', 'Abierta (separados)'], ['entorchado', 'Entorchado (trenzado)']];
export const ESTADO_VANO = [['bueno', 'Bueno'], ['leve', 'Leve deterioro'], ['alto', 'Alto deterioro']];
// nivel: 'mal' (problema) o 'reg' (atención, p. ej. poda)
export const MARCAS_VANO = [['desnudos', 'Tramos desnudos', 'mal'], ['empalmes', 'Empalmes', 'mal'], ['hilos', 'Hilos rotos', 'mal'], ['flecha', 'Flecha / baja altura', 'mal'], ['poda', 'Vegetación (poda)', 'reg']];
export const MATERIAL_POSTE = ['Concreto', 'Madera', 'Metálico'];
export const MARCAS_POSTE = [['bueno', 'Bueno', 'ok'], ['fisurado', 'Fisurado', 'mal'], ['inclinado', 'Inclinado', 'mal'], ['podrido', 'Corroído / podrido', 'mal'], ['golpeado', 'Golpeado', 'mal'],
  ['poda', 'Necesita poda', 'reg'], ['retenida', 'Retenida dañada', 'mal'], ['luminaria', 'Luminaria', 'info']];
export const TAP_INSP = ['1', '2', '3', '4', '5', 'tapon'];
export const textoTap = t => (t === 'tapon' ? 'Tapón (no visible)' : t ? `TAP ${t}` : '');
export const CONECTORES = [['bien', 'Bien'], ['flojos', 'Flojos'], ['sulfatados', 'Sulfatados'], ['recalentados', 'Recalentados']];
export const TIERRA = [['tiene', 'Tiene'], ['no', 'No tiene'], ['danada', 'Dañada']];
export const MARCAS_TRAFO = [['aceite', 'Fuga de aceite', 'mal'], ['pararrayos', 'Pararrayos dañado', 'mal'], ['cortacircuito', 'Cortacircuito dañado', 'mal'], ['bajadaForro', 'Bajada con forro dañado', 'mal']];

const nombreDe = (lista, k) => (lista.find(x => x[0] === k) || [])[1] || '';
const enumerar = arr => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} y ${arr[arr.length - 1]}`);
const minus = s => s.charAt(0).toLowerCase() + s.slice(1);
const marcasDe = (m, lista, nivel) => lista.filter(([k, , n]) => m?.[k] && (!nivel || n === nivel)).map(([k]) => k);
const conductor = (cal, mat) => [mat, cal].filter(Boolean).join(' ');

// Texto del conductor de un vano: "ALFP #4 y neutro Copperweld #6"
export function textoConductorVano(v) {
  const i = v.insp || {};
  const fases = conductor(v.calibre, i.fasesMat); const neutro = conductor(i.neutroCal, i.neutroMat);
  return [fases, neutro ? `neutro ${neutro}` : ''].filter(Boolean).join(' y ');
}
// Resumen corto de la inspección de un vano (para el encabezado plegable)
export function resumenInspVano(v) {
  const i = v.insp || {};
  return [nombreDe(ESTADO_VANO, i.estado), textoConductorVano(v), marcasDe(i.marcas, MARCAS_VANO).map(k => nombreDe(MARCAS_VANO, k)).join(', ')].filter(Boolean).join(' · ');
}

// Problemas del vano (sin la poda, que va aparte): estado con deterioro o alguna marca de problema
const conProblema = v => ['leve', 'alto'].includes(v.insp?.estado) || marcasDe(v.insp?.marcas, MARCAS_VANO, 'mal').length > 0;
const firmaVano = v => { const i = v.insp || {}; return [i.estado || '', textoConductorVano(v), marcasDe(i.marcas, MARCAS_VANO, 'mal').join(','), i.sistema || ''].join('|'); };

// Tramos seguidos: vanos consecutivos (comparten un poste) con la misma firma. [{ vanos, desde, hasta, metros }]
function tramosSeguidos(l, vanos, firma) {
  const grupos = [];
  for (const v of vanos) {
    const g = grupos.find(x => x.firma === firma(v) && (x.fin === v.a || x.fin === v.b || x.ini === v.a || x.ini === v.b));
    if (g) {
      if (g.fin === v.a) g.fin = v.b; else if (g.fin === v.b) g.fin = v.a; else if (g.ini === v.b) g.ini = v.a; else g.ini = v.b;
      g.vanos.push(v);
    } else grupos.push({ firma: firma(v), ini: v.a, fin: v.b, vanos: [v] });
  }
  const nombre = id => l.puntos?.[id]?.nombre || '?';
  return grupos.map(g => ({ vanos: g.vanos, desde: nombre(g.ini), hasta: nombre(g.fin), metros: g.vanos.reduce((s, v) => s + (metrosDeVano(l, v).metros || 0), 0) }));
}
const m1 = x => `${(Math.round(x * 10) / 10).toFixed(1)} m`;

// Hallazgos del levantamiento: { red: [], postes: [], trafos: [], acometidas } con { nivel: 'mal' | 'reg', titulo, detalle }
export function hallazgosLevantamiento(l) {
  const vanos = listaVanos(l); const puntos = listaPuntos(l);
  const red = [];
  tramosSeguidos(l, vanos.filter(conProblema), firmaVano).forEach(t => {
    const v = t.vanos[0]; const i = v.insp || {};
    const estado = nombreDe(ESTADO_VANO, i.estado);
    const marcas = marcasDe(i.marcas, MARCAS_VANO, 'mal').map(k => minus(nombreDe(MARCAS_VANO, k)));
    const cond = textoConductorVano(v);
    const disp = { abierta: 'red abierta', entorchado: 'entorchado' }[i.disp] || '';
    const detalle = [[cond, disp].filter(Boolean).join(', '), enumerar(marcas)].filter(Boolean).join('; ');
    const sistema = i.sistema && i.sistema.trim().toUpperCase() !== conductor(v.calibre, i.fasesMat).toUpperCase() ? ` El sistema dice ${i.sistema.trim()}.` : '';
    red.push({ nivel: i.estado === 'leve' && !marcas.length ? 'reg' : 'mal', titulo: `${t.desde} – ${t.hasta}: ${estado ? minus(estado) : enumerar(marcas)} (${m1(t.metros)})`, detalle: (detalle ? `${detalle[0].toUpperCase()}${detalle.slice(1)}.` : '') + sistema, metros: t.metros, desde: t.desde, hasta: t.hasta });
  });
  tramosSeguidos(l, vanos.filter(v => v.insp?.marcas?.poda), () => 'poda').forEach(t => {
    red.push({ nivel: 'reg', titulo: `${t.desde} – ${t.hasta}: vegetación`, detalle: `Poda en ${m1(t.metros)}`, metros: t.metros, desde: t.desde, hasta: t.hasta, poda: true });
  });
  const postes = []; const trafos = [];
  puntos.forEach(p => {
    const i = p.insp || {};
    const malas = marcasDe(i.marcas, MARCAS_POSTE, 'mal').map(k => minus(nombreDe(MARCAS_POSTE, k)));
    if (malas.length) postes.push({ nivel: 'mal', titulo: `${p.nombre || 'Poste'}: poste${p.altura ? ` ${textoAltura(p.altura)}` : ''} ${enumerar(malas)}`, detalle: [i.material, p.nota].filter(Boolean).join(', ') });
    if (i.marcas?.poda) postes.push({ nivel: 'reg', titulo: `${p.nombre || 'Poste'}: necesita poda`, detalle: p.nota || '' });
    const t = p.inspTrafo; if (!p.trafos?.length || !t) return;
    const nombre = p.referencia || p.nombre || 'Transformador';
    const prob = [];
    if (t.tierra === 'no') prob.push('sin puesta a tierra'); else if (t.tierra === 'danada') prob.push('puesta a tierra dañada');
    if (t.conectores && t.conectores !== 'bien') prob.push(`conectores ${nombreDe(CONECTORES, t.conectores).toLowerCase()}`);
    marcasDe(t.marcas, MARCAS_TRAFO).forEach(k => prob.push(minus(nombreDe(MARCAS_TRAFO, k))));
    if (prob.length) trafos.push({ nivel: 'mal', titulo: `${nombre}: ${prob[0]}`, detalle: prob.slice(1).map((x, k) => (k ? x : x[0].toUpperCase() + x.slice(1))).join('; ') });
    if (t.tap === 'tapon') trafos.push({ nivel: 'reg', titulo: `${nombre}: TAP con tapón`, detalle: 'Validar la posición en el estudio' });
  });
  const ac = vanos.reduce((s, v) => ({ a: s.a + (Number(v.acom?.a) || 0), b: s.b + (Number(v.acom?.b) || 0), d: s.d + (Number(v.acom?.d) || 0) }), { a: 0, b: 0, d: 0 });
  return { red, postes, trafos, acometidas: { v120: ac.a + ac.b, v240: ac.d }, total: red.length + postes.length + trafos.length };
}

// Texto para pegar en el memo (sección de inspección)
export function textoHallazgos(h) {
  const linea = x => `- ${x.titulo}${x.detalle ? `. ${x.detalle.replace(/\.$/, '')}` : ''}.`;
  const partes = [];
  if (h.red.length) partes.push('Red BT:', ...h.red.map(linea));
  if (h.postes.length) partes.push('Postes:', ...h.postes.map(linea));
  if (h.trafos.length) partes.push('Transformador:', ...h.trafos.map(linea));
  if (h.acometidas.v120 || h.acometidas.v240) partes.push(`Acometidas: ${h.acometidas.v120} de 120 V y ${h.acometidas.v240} de 240 V.`);
  return partes.join('\n');
}

// Lo que en campo se marcó mal o para atender en un vano, un poste o su transformador (llega a Dibujar para que ninguno se
// quede sin su trabajo en la propuesta)
export function vistoEnCampo(x) {
  const de = (i, lista) => lista.filter(([k, , n]) => i?.marcas?.[k] && ['mal', 'reg'].includes(n)).map(([, t]) => minus(t)); const t = x.trafos?.length ? x.inspTrafo : null;
  return [...(x.a && x.b ? [...(x.insp?.estado === 'alto' ? ['alto deterioro'] : []), ...de(x.insp, MARCAS_VANO)] : de(x.insp, MARCAS_POSTE)), ...de(t, MARCAS_TRAFO), ...(t?.tierra === 'no' ? ['sin puesta a tierra'] : t?.tierra === 'danada' ? ['puesta a tierra dañada'] : []), ...(t?.conectores && t.conectores !== 'bien' ? [`conectores ${minus(nombreDe(CONECTORES, t.conectores))}`] : [])];
}
