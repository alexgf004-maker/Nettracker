// Gráficas del borrador del informe de reclamo (MT) para el Word: cada bloque { t: 'grafica', g } de
// js/domain/informe.js se dibuja con los datos del análisis abierto. Funciones puras; devuelven el SVG o null si no hay
// datos para esa gráfica (entonces el Word deja el recuadro para pegarla).
import { COLOR_FASE_DOC, svgBarras, svgLineas } from './graficas-doc.js';

const pctTxt = x => `${(x * 100).toFixed(2)}`;
const fmt = (x, dec = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : x.toFixed(dec));
const conDatos = arr => Array.isArray(arr) && arr.some(v => v !== null && v !== undefined && Number.isFinite(v));
const tolPct = tol => `${Math.round(tol * 100)} %`;

// Pie de la gráfica: el texto del recuadro sin la referencia a la hoja del Excel
export const pieGrafica = texto => String(texto || '').replace(/\s*\((Excel|hoja)[^)]*\)\s*$/i, '').trim();

// datos: { d (lectura del TXT de tensión), t (analizarTension), arm (analizarArmonicos), primario ({ P }) }
export function svgGraficaInforme(g, { d = null, t = null, arm = null, primario = null } = {}) {
  if (!g) return null;
  const fases = (t?.fases || arm?.fases || ['1', '2', '3']).map(String);
  const serieU = (U, k = 1, claves = fases) => claves.filter(f => conDatos(U?.[f]?.v)).map(f => ({ nombre: f === 'P' ? 'Primario' : `U${f}`, color: COLOR_FASE_DOC[f] || '#334155', v: U[f].v.map(x => (x === null || x === undefined ? null : x * k)) }));
  const bandaLim = (nom, tol) => ({ banda: { inf: nom * (1 - tol), sup: nom * (1 + tol) }, limites: [
    { valor: nom * (1 + tol), nombre: `Límites ±${tolPct(tol)}`, etiqueta: `+${tolPct(tol)} (${fmt(nom * (1 + tol))} V)` },
    { valor: nom * (1 - tol), nombre: `Límites ±${tolPct(tol)}`, etiqueta: `−${tolPct(tol)} (${fmt(nom * (1 - tol))} V)` }] });
  switch (g.tipo) {
    case 'tension': {
      if (!d || !g.nominal) return null;
      const series = serieU(d.U); if (!series.length) return null;
      const r = t?.resumen;
      const tabla = r?.porFase ? { encabezado: ['PARÁMETRO', ...series.map(s => s.nombre)], filas: [['FEBNOPER [%]', ...fases.filter(f => conDatos(d.U[f]?.v)).map(f => pctTxt(r.porFase[f]?.febNoPer ?? 0))]] } : null;
      return svgLineas({ titulo: 'Perfil de tensión promedio', subtitulo: `Tensión nominal ${fmt(g.nominal, 0)} V · banda de regulación de ±${tolPct(g.tol)}`, unidad: 'V', t: d.t, fechas: d.fechas, series, ...bandaLim(g.nominal, g.tol), tabla, piso: g.nominal * 0.5 });
    }
    case 'primario': {
      const U = primario?.P?.U; if (!d || !U || !g.nominal) return null;
      const series = serieU(U, 1, Object.keys(U)); if (!series.length) return null;
      return svgLineas({ titulo: 'Perfil de tensión promedio en el primario', subtitulo: `Tensión nominal ${fmt(g.nominal, 0)} V · banda de ±${tolPct(g.tol)}`, unidad: 'V', t: d.t, fechas: d.fechas, series, ...bandaLim(g.nominal, g.tol), piso: g.nominal * 0.5 });
    }
    case 'secundario': {
      if (!d || !g.factor || !g.nominal) return null;
      const series = serieU(d.U, 1 / g.factor); if (!series.length) return null;
      return svgLineas({ titulo: 'Perfil de tensión secundario equivalente', subtitulo: `Medición sin la relación del TP · ${fmt(g.nominal, 0)} V ±${tolPct(g.tol)}`, unidad: 'V', t: d.t, fechas: d.fechas, series, ...bandaLim(g.nominal, g.tol), piso: g.nominal * 0.5 });
    }
    case 'equipo': {
      if (!d) return null;
      const series = serieU(d.U, g.k || 1); if (!series.length) return null;
      return svgLineas({ titulo: `Tensión frente al rango del ${String(g.nombre || 'equipo').toLowerCase()}`, subtitulo: `Rango de placa ${g.vmin} – ${g.vmax} V`, unidad: 'V', t: d.t, fechas: d.fechas, series,
        banda: { inf: g.vmin, sup: g.vmax }, limites: [{ valor: g.vmax, nombre: 'Rango del equipo', etiqueta: `${g.vmax} V` }, { valor: g.vmin, nombre: 'Rango del equipo', etiqueta: `${g.vmin} V` }], piso: g.vmin * 0.3 });
    }
    case 'corriente': {
      if (!d?.I) return null;
      const series = fases.filter(f => conDatos(d.I[f]?.v)).map(f => ({ nombre: `I${f}`, color: COLOR_FASE_DOC[f], v: d.I[f].v }));
      if (!series.length) return null;
      return svgLineas({ titulo: 'Perfil de corriente promedio', unidad: 'A', t: d.t, fechas: d.fechas, series, desdeCero: true });
    }
    case 'pst': {
      if (!d?.PST) return null;
      const series = fases.filter(f => conDatos(d.PST[f])).map(f => ({ nombre: `Pst ${f}`, color: COLOR_FASE_DOC[f], v: d.PST[f] }));
      if (!series.length) return null;
      const p95 = t?.pstP95 || {};
      const tabla = { encabezado: ['PARÁMETRO', ...series.map(s => s.nombre.replace('Pst ', 'Fase '))], filas: [['Pst P95', ...fases.filter(f => conDatos(d.PST[f])).map(f => fmt(p95[f], 3))]] };
      return svgLineas({ titulo: 'Perfil de distorsión por efecto parpadeo (flicker)', subtitulo: 'Índice de severidad de corto plazo · límite Pst = 1 (Art. 41)', unidad: 'Pst', t: d.t, fechas: d.fechas, series, limites: [{ valor: 1, nombre: 'Límite Pst = 1', etiqueta: 'Pst = 1' }], tabla, desdeCero: true });
    }
    case 'arm_tension': case 'arm_corriente': {
      if (!arm?.espectro?.length) return null;
      const af = arm.fases.map(String); const enA = g.tipo === 'arm_corriente' && arm.regimenCorriente === 'A';
      const campo = g.tipo === 'arm_tension' ? 'tdi' : enA ? 'daiiA' : 'daii';
      const lim = g.tipo === 'arm_tension' ? 'limTDI' : enA ? 'limIiA' : 'limDAII';
      return svgBarras({
        titulo: g.tipo === 'arm_tension' ? 'Espectro armónico de voltaje (TDI percentil 95)' : `Espectro armónico de corriente (${enA ? 'en amperios' : 'DAII'} percentil 95)`,
        subtitulo: 'Comparado con el límite SIGET de cada armónico', unidad: enA ? 'A' : '%',
        categorias: arm.espectro.map(e => `H${e.n}`), series: af.map(f => ({ nombre: `Fase ${f}`, color: COLOR_FASE_DOC[f], v: arm.espectro.map(e => e[campo]?.[f] ?? null) })),
        limite: arm.espectro.map(e => e[lim]),
      });
    }
    default: return null;
  }
}
