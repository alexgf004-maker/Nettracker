// Equipos que más fallan (propuesta "la lista"): de las mediciones que hizo cada equipo en los últimos 12
// meses, cuántas tuvieron un fallo. Una medición es una instalación ya retirada o descargada. Es fallo lo que se anotó al
// retirar (falla física) o al descargar (medición con fallo) y el TXT de la campaña que llegó vacío o con menos registros
// de los que se piden aunque el equipo estuvo los días completos. Las fallidas por fases, por el tipo de instalación o
// por la tensión no se cuentan: eso no es del equipo. Funciones puras.
import { REGLAS } from './analisis.js';
import { instalacionDeCaso } from './resultados.js';
import { diasEntre } from './trabajo.js';

// Las fallas de medición se guardan sin tildes (así están en los registros de siempre); en pantalla van con tildes
export const conTildes = x => x.replace('midio', 'midió').replace('vacio', 'vacío');
export const VACIO = 'No midio (archivo vacio)';
export const POCAS = 'Pocas mediciones (incompleta)';
const SIN_DETALLE = 'Medición con fallo';
const DANADO = 'Equipo dañado en campo';
// Cómo se dice cada fallo dentro de una frase
const CORTO = {
  [VACIO]: 'no midió', [POCAS]: 'pocas mediciones', 'Valores repetidos / pegados': 'valores pegados', 'Archivo demasiado pesado': 'archivo demasiado pesado',
  'Archivo demasiado liviano': 'archivo demasiado liviano', 'Conector con falso': 'conector con falso', 'Falla batería (solo enciende energizado)': 'falla de batería',
  'No agarra WiFi': 'no agarra WiFi', 'Tapadera no cierra': 'tapadera no cierra', 'No enciende / Sin señales de vida': 'no enciende', 'Equipo calcinado / Explosión': 'equipo calcinado',
  [SIN_DETALLE]: 'medición con fallo', [DANADO]: 'equipo dañado en campo',
};
const f10 = f => String(f || '').slice(0, 10);
const mayor = (...l) => l.filter(Boolean).sort().pop() || '';
const unAnioAntes = hoy => `${Number(hoy.slice(0, 4)) - 1}${hoy.slice(4)}`;

// Lo que dice el TXT de un caso ya analizado sobre el equipo: '' si midió bien o si la falla no es suya
export function falloTXT(caso, inst) {
  const a = caso.resultado?.origen === 'txt' ? caso.resultado.analisis : null;
  if (!a || a.estado !== 'FALLIDA' || !inst) return '';
  if (!(Number(a.registros) > 0)) return VACIO;
  const regla = REGLAS[caso.tipo] || REGLAS.CR; const dias = diasEntre(f10(inst.fechaInstalacion), f10(inst.fechaRetiroReal || inst.fechaRetiro));
  return Number(a.registros) < regla.minimo && dias > (regla.minimo * regla.intervalo) / 1440 ? POCAS : '';
}
function fallosTXT(campanas, registros) {
  const por = new Map();
  for (const g of Object.values(campanas || {})) {
    for (const c of Object.values(g?.casos || {})) {
      if (c.resultado?.analisis?.estado !== 'FALLIDA') continue;
      const inst = instalacionDeCaso(c, registros); const fallo = falloTXT(c, inst);
      if (fallo) por.set(inst.id, fallo);
    }
  }
  return por;
}

// Una instalación como medición del equipo: { fecha, caso, lugar, fallos, txt } o null si todavía no termina ni se descarga.
// txt: el fallo que solo se vio en el TXT (al descargar no se anotó)
function medicion(r, txt) {
  const descargas = r.descargas || []; if (!r.retirado && !descargas.length) return null;
  const malas = descargas.filter(d => d.medicionOk === false); const fisicas = (r.retirado && r.fallas) || [];
  const fallos = [...new Set([...fisicas, ...malas.flatMap(d => (d.fallasMedicion?.length ? d.fallasMedicion : [SIN_DETALLE])), ...(txt ? [txt] : []), ...(r.memoDanio && !fisicas.length ? [DANADO] : [])])];
  const fin = f10(r.retirado ? r.fechaRetiroReal || r.fechaRetiro || r.fechaInstalacion : descargas[descargas.length - 1].fecha);
  return { id: r.id, fecha: fallos.length ? mayor(fin, ...malas.map(d => f10(d.fecha))) : fin, caso: r.caso || '', lugar: r.lugar || '', fallos, txt: txt && !malas.length ? txt : '' };
}
// La última vez que se arregló: una ficha de mantenimiento resuelta o cuando alguien lo puso otra vez en buen estado (no
// cuenta el cambio que hace sola la app al retirarlo sin problemas: eso es una medición buena, no un arreglo)
const arreglado = eq => mayor(...(eq.historialMantenimiento || []).filter(m => m.resultado === 'resuelto').map(m => f10(m.fechaResolucion || m.fecha)),
  ...(eq.historialCondicion || []).filter(h => h.condicionNueva === 'bueno' && h.condicionAnterior && h.condicionAnterior !== 'bueno' && !String(h.nota || '').startsWith('Actualizado automáticamente')).map(h => f10(h.fecha)));

const contar = lista => [...lista.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

// { mediciones, conFallo, equipos, filas }: cada fila es un equipo con n (mediciones), malas, pct, causas [[fallo, veces]],
// ultimo (la última con fallo), arreglo (fecha, si hubo) y grupo: 'seguido' (más de un fallo), 'uno', 'atendido' (en
// mantenimiento, fuera de servicio o arreglado después de su último fallo), 'bien' o 'sin' (no midió en esos meses).
// Primero los que fallan seguido, por la parte de sus mediciones que falló: uno solo puede ser casualidad.
export function fallosEquipos({ equipos, registros, campanas, hoy, area = '' }) {
  const desde = unAnioAntes(hoy); const txt = fallosTXT(campanas, registros); const de = new Map();
  for (const r of registros) {
    const m = r.equipoId && medicion(r, txt.get(r.id)); if (!m || m.fecha < desde || m.fecha > hoy) continue;
    if (de.has(r.equipoId)) de.get(r.equipoId).push(m); else de.set(r.equipoId, [m]);
  }
  const ORDEN = ['seguido', 'uno', 'atendido', 'bien', 'sin'];
  const filas = equipos.filter(eq => !area || eq.area === area).map(eq => {
    const todas = de.get(eq.id) || []; const malas = todas.filter(m => m.fallos.length).sort((a, b) => b.fecha.localeCompare(a.fecha));
    const arreglo = arreglado(eq); const ultimo = malas[0] || null;
    const grupo = !todas.length ? 'sin' : !malas.length ? 'bien' : ['mantenimiento', 'fuera'].includes(eq.condicion) || arreglo >= ultimo.fecha ? 'atendido' : malas.length > 1 ? 'seguido' : 'uno';
    return { eq, n: todas.length, malas: malas.length, pct: todas.length ? Math.round((malas.length / todas.length) * 100) : 0, causas: contar(malas.flatMap(m => m.fallos)), ultimo, detalle: malas, arreglo: arreglo >= desde ? arreglo : '', grupo };
  }).sort((a, b) => ORDEN.indexOf(a.grupo) - ORDEN.indexOf(b.grupo) || b.malas / (b.n || 1) - a.malas / (a.n || 1) || b.malas - a.malas || b.n - a.n || String(a.eq.serie).localeCompare(String(b.eq.serie)));
  const suma = k => filas.reduce((t, f) => t + f[k], 0);
  return { mediciones: suma('n'), conFallo: suma('malas'), equipos: filas.length, filas };
}

// Los que fallan seguido, por id: { malas, n } (para no proponerlos primero y avisar al asignarlos)
export const fallanSeguido = datos => new Map(fallosEquipos(datos).filas.filter(f => f.grupo === 'seguido').map(f => [f.eq.id, f]));
export const notaFalla = f => (f ? `Falló en ${f.malas} de sus ${f.n} mediciones` : '');

// "No midió (3) y valores pegados (2)": los que más se repiten; con más de tres, "y 2 fallos más"
export function textoCausas(causas) {
  const l = causas.slice(0, causas.length > 3 ? 2 : 3).map(([c, n]) => `${CORTO[c] || c}${n > 1 ? ` (${n})` : ''}`);
  if (causas.length > 3) l.push(`${causas.length - 2} fallos más`);
  const t = l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Para el memo de envío a revisión
export function resumenFallos(f, fmt) {
  if (!f?.malas) return '';
  const cual = f.ultimo.caso ? ` (${f.ultimo.caso})` : '';
  const causas = textoCausas(f.causas); const bajo = CORTO[f.causas[0][0]] ? causas.charAt(0).toLowerCase() + causas.slice(1) : causas;
  return f.malas === 1 ? `Falló en 1 de sus ${f.n === 1 ? '1 medición' : `${f.n} mediciones`} de los últimos 12 meses: ${bajo}, el ${fmt(f.ultimo.fecha)}${cual}.`
    : `Falló en ${f.malas} de sus ${f.n} mediciones de los últimos 12 meses: ${bajo}. El último, el ${fmt(f.ultimo.fecha)}${cual}.`;
}
