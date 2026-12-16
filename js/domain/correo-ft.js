// Correo "Reporte de caso Fuera de tolerancia DGEHM" de un caso FT (campaña o reclamo). Funciones puras.
// Formato tomado de un correo real del equipo: saludo, párrafo con el FebNoPer y la densidad de carga, tabla RESUMEN DE
// MEDICIÓN (como la del análisis de la macro), gráfica PERFIL DE TENSIÓN PROMEDIO, resumen de análisis y propuesta.
// Confirmado: uno por caso, los destinatarios los pone quien lo envía, el mismo para campañas y reclamos (MT y BT);
// el resumen de análisis lleva un borrador de la app que el equipo corrige; la propuesta la escribe el equipo (depende
// del caso). El alimentador siempre va (pedido del equipo).
import { minutosDeFecha } from './analisis.js';
import { MESES } from './trabajo.js';

export const ALIMENTADOR_FALTA = '(escribir el alimentador)';
export const PROPUESTA_FALTA = '(escribir la propuesta)';
const num = (v, dec = 2) => Number(v).toLocaleString('es-SV', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const pct = (v, dec = 2) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : `${num(v, dec)}%`);
const LETRA = { 1: 'A', 2: 'B', 3: 'C' };
const TIPO_POR_FASES = { 1: 'Monofásico', 2: 'Bifásico', 3: 'Trifásico' };
const lista = xs => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] || '');

// Urbanidad, red y densidad de carga: "Rural / MT (±7%)", "baja (rural 7%)"
function red(d) {
  const rural = /rural/i.test(d.urbanidad || '');
  const nivel = d.area === 'CPT BT' ? 'BT' : 'MT';
  const tol = d.tol ? num(d.tol * 100, 0) : '';
  return {
    red: `${d.urbanidad ? (rural ? 'Rural' : 'Urbano') : '—'} / ${nivel}${tol ? ` (±${tol}%)` : ''}`,
    densidad: d.urbanidad ? `${rural ? 'baja' : 'alta'} (${rural ? 'rural' : 'urbano'}${tol ? ` ${tol}%` : ''})` : '',
  };
}

// d: { tipo, codigo, area, anio, mes, hoy (ISO), nombre, alimentador, urbanidad, tipoInstalacion, nivel, tol,
//      febNoPer (%), resumen: { total, invalidos, validos, ft, febNoPer (%), estado }, fases: [{ p, ft, febNoPer (%) }],
//      analisis (borrador), firma }
export function correoAvisoFT(d) {
  const asunto = `Reporte de caso Fuera de tolerancia DGEHM ${d.codigo}`;
  const { red: textoRed, densidad } = red(d);
  const feb = d.febNoPer ?? d.resumen?.febNoPer;
  const al = d.alimentador ? ` del alimentador ${d.alimentador}` : '';
  const mes = d.mes && d.anio ? `${MESES[d.mes - 1].toLowerCase()} ${d.anio}` : '';
  const esteMes = mes && d.hoy && Number(d.hoy.slice(0, 4)) === d.anio && Number(d.hoy.slice(5, 7)) === d.mes;
  const cuando = !mes ? 'en la campaña de regulación de tensión'
    : esteMes ? `en este mes de ${mes} en la campaña de regulación de tensión` : `en la campaña de regulación de tensión de ${mes}`;
  const donde = d.tipo === 'reclamo' ? `la medición del reclamo ${d.codigo}${al}` : `${cuando} la medición ${d.codigo}${al}`;
  const intro = `Quiero reportarles que ${donde} se encuentra fuera de tolerancia con un FebNoPer ${pct(feb)}${densidad ? ` con una densidad de carga ${densidad}` : ''}.`;
  const r = d.resumen || {};
  const tabla = {
    general: [['Registros Totales', r.total ?? '—'], ['Registros Inválidos', r.invalidos ?? '—'], ['Registros Válidos', r.validos ?? '—'], ['Registros FT', r.ft ?? '—'], ['FebNoPer', pct(r.febNoPer ?? feb)], ['Estado', r.estado || 'FUERA DE TOLERANCIA']],
    fases: (d.fases || []).map(f => [`U${f.p}`, f.ft, pct(f.febNoPer)]),
    datos: [['Usuario', d.nombre || ''], ['Alimentador', d.alimentador || ALIMENTADOR_FALTA], ['Nivel de tensión (V)', d.nivel ?? '—'], ['Urbanidad / red', textoRed],
      ['Tipo de instalación', d.tipoInstalacion || TIPO_POR_FASES[d.fases?.length] || '—']],
  };
  return { asunto, saludo: 'Buenos días estimados.', intro, tabla, analisis: d.analisis || '', propuesta: '', firma: d.firma || '' };
}

// Texto plano del correo (para "Abrir en mi correo"): la tabla en líneas
export function textoCorreoFT(c) {
  const l = [c.saludo, '', c.intro, '', 'RESUMEN DE MEDICIÓN'];
  c.tabla.general.forEach(([k, v]) => l.push(`${k}: ${v}`));
  if (c.tabla.fases.length) { l.push('', 'FebNoPer por fase (Registros FT · FebNoPer)'); c.tabla.fases.forEach(([f, ft, p]) => l.push(`${f}: ${ft} · ${p}`)); }
  l.push(''); c.tabla.datos.forEach(([k, v]) => l.push(`${k}: ${v}`));
  l.push('', '(Gráfica: Perfil de tensión promedio)', '', `Resumen de análisis: ${c.analisis}`, '', 'Propuesta.', c.propuesta || PROPUESTA_FALTA, '', 'Saludos.');
  if (c.firma) l.push('Att:', c.firma);
  return l.join('\n');
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const parrafos = s => esc(s).split(/\n+/).map(x => `<p style="margin:0 0 8px">${x}</p>`).join('');
// HTML del correo para pegarlo en Outlook con la tabla y la gráfica (png: data URL o null)
export function htmlCorreoFT(c, png) {
  const td = 'border:1px solid #8eaadb;padding:4px 10px;font:13px Calibri,Arial,sans-serif;text-align:center';
  const th = `${td};background:#1f3864;color:#fff;font-weight:bold`;
  const fila = (celdas, estilo = td) => `<tr>${celdas.map(x => `<td style="${estilo}">${esc(x)}</td>`).join('')}</tr>`;
  const t = c.tabla;
  let h = `<div style="font:14px Calibri,Arial,sans-serif;color:#1f2937">${parrafos(c.saludo)}${parrafos(c.intro)}`;
  h += `<p style="margin:12px 0 6px;font-weight:bold">RESUMEN DE MEDICIÓN</p><table style="border-collapse:collapse;margin-bottom:10px">${fila(t.general.map(x => x[0]), th)}${fila(t.general.map(x => x[1]))}</table>`;
  if (t.fases.length) h += `<table style="border-collapse:collapse;margin-bottom:10px">${fila(['FebNoPer por fase', 'Registros FT', 'FebNoPer'], th)}${t.fases.map(f => fila(f)).join('')}</table>`;
  h += `<table style="border-collapse:collapse;margin-bottom:12px">${t.datos.map(([k, v]) => `<tr><td style="${th};text-align:left">${esc(k)}</td><td style="${td};text-align:left">${esc(v)}</td></tr>`).join('')}</table>`;
  if (png) h += `<p><img src="${png}" alt="Perfil de tensión promedio" width="720" style="width:720px;max-width:100%"></p>`;
  h += `<p style="margin:12px 0 8px"><b>Resumen de análisis:</b> ${esc(c.analisis)}</p><p style="margin:12px 0 4px"><b>Propuesta.</b></p>${parrafos(c.propuesta || PROPUESTA_FALTA)}`;
  h += `<p style="margin:12px 0 0">Saludos.</p>${c.firma ? `<p style="margin:4px 0 0">Att:<br>${esc(c.firma)}</p>` : ''}</div>`;
  return h;
}

// ── Borrador del resumen de análisis ── a partir de los registros (t en minutos desde el inicio) y la banda
// s: { inicio, t, U: { '1': { v } … } }; banda: { nominal, tol }; fases: las activas ('1', '2', '3')
const HORA_PICO = [17, 22]; // horas de mayor demanda (de 17:00 a 22:00)
export function borradorAnalisis(s, banda, fases, { alimentador } = {}) {
  if (!s?.t?.length || !banda?.nominal || !fases?.length) return '';
  const sup = banda.nominal * (1 + banda.tol); const inf = banda.nominal * (1 - banda.tol); const invalido = banda.nominal * 0.7;
  const base = minutosDeFecha(s.inicio);
  const fecha = m => { const x = new Date((base + m) * 60000); return { dia: `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`, hora: x.getUTCHours() }; };
  const dias = new Map(); const arriba = new Set(); const abajo = new Set(); let bajos = 0; let bajosPico = 0; let ultimoFT = -1;
  const todosLosDias = new Set();
  s.t.forEach((m, i) => {
    if (m === null || m === undefined) return;
    const vs = fases.map(p => s.U[p]?.v?.[i] ?? null);
    const { dia, hora } = fecha(m); todosLosDias.add(dia);
    if (vs.some(v => v === null || v < invalido)) return;
    let ft = false;
    vs.forEach((v, k) => {
      if (v > sup) { arriba.add(fases[k]); ft = true; }
      if (v < inf) { abajo.add(fases[k]); ft = true; bajos++; if (hora >= HORA_PICO[0] && hora < HORA_PICO[1]) bajosPico++; }
    });
    if (ft) { dias.set(dia, (dias.get(dia) || 0) + 1); ultimoFT = i; }
  });
  if (!dias.size) return 'Durante el período de medición el perfil de tensión se mantuvo dentro de la banda de tolerancia.';
  const listaDias = [...dias.keys()];
  const total = todosLosDias.size;
  const puntual = listaDias.length <= Math.max(2, Math.round(total * 0.3));
  const fasesTxt = set => [...set].sort().map(p => LETRA[p] || p);
  const out = [];
  out.push(puntual
    ? `Se identifican variaciones puntuales durante ${listaDias.length === 1 ? 'el día' : 'los días'} ${lista(listaDias)}, las cuales no se presentan de manera constante.`
    : `Se identifican registros fuera de la banda de tolerancia de manera recurrente durante el período de medición (${listaDias.length} de ${total} días).`);
  const a = fasesTxt(arriba); const b = fasesTxt(abajo);
  const sobre = a.length ? `${a.length === 1 ? 'la fase' : 'las fases'} ${lista(a)} ${a.length === 1 ? 'supera' : 'superan'} el límite superior de tolerancia` : '';
  const bajo = b.length ? `${b.length === 1 ? 'la fase' : 'las fases'} ${lista(b)} ${b.length === 1 ? 'presenta' : 'presentan'} niveles por debajo del límite inferior` : '';
  out.push(`Durante estos eventos ${[sobre, bajo].filter(Boolean).join(', mientras que ')}.`);
  if (bajos >= 4 && bajosPico / bajos >= 0.6) out.push(`Las caídas de tensión se concentran en horas de mayor demanda (de ${HORA_PICO[0]}:00 a ${HORA_PICO[1]}:00).`);
  if (puntual && ultimoFT < s.t.length * 0.8) out.push(`${alimentador ? `Conviene revisar si en esos días hubo maniobras o transferencias de carga en el alimentador ${alimentador}. ` : ''}Durante los días posteriores y hasta la finalización del período de medición, el perfil de tensión se mantuvo mayoritariamente dentro de la banda de tolerancia permitida, evidenciando que las desviaciones identificadas fueron de carácter puntual y no permanente.`);
  return out.join(' ');
}

// Fecha 'dd/mm/aaaa' de un inicio o fin del TXT ("dd/mm/aaaa hh:mm:ss", a veces entre comillas)
export const fechaDelTXT = s => (String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/) || []).slice(1).map((x, i) => (i < 2 ? x.padStart(2, '0') : x)).join('/');
