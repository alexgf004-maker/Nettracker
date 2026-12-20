// Las gráficas del Excel del análisis, para meterlas en los Word como gráficas nativas (pedido del equipo: en los
// informes de MT pegaban las gráficas del Excel). Una sola definición para el Excel y el Word: mismos títulos, colores,
// límites, escala y etiquetas. En el Word cada gráfica lleva su libro de datos incrustado (se puede editar en Word) y
// una copia de los valores para dibujarse sin abrirlo.
import { rango, xmlGrafica } from './excel-graficas.js';

// Colores de fase de los informes CPT (los de las macros)
export const COLOR_FASE_XLS = { 1: 'FFC000', 2: '0070C0', 3: 'FF0000' };
export const COLOR_FASE_ARM = { 1: 'FFC000', 2: '0070C0', 3: 'C00000' };
export const AZUL_ARM = '003366'; // el de la hoja Graficos del Excel de armónicos

// "dd/mm/aaaa hh:mm:ss" → "d/m/aaaa hh:mm" (como la escribe la macro)
export function fechaMacro(f) {
  const [fecha, hora = ''] = String(f).split(' ');
  const [d, m, a] = fecha.split('/');
  return `${Number(d)}/${Number(m)}/${a} ${hora.slice(0, 5)}`;
}
const intervaloMin = t => (t.length > 1 && t[1] > t[0] ? t[1] - t[0] : 15);
export const saltoEtiquetas = t => Math.min(48, Math.max(1, Math.round(240 / intervaloMin(t)))); // etiqueta cada ~4 horas
// Escala del eje de tensión: la banda ±tolerancia con 3 % de margen, redondeada a un paso acorde al nivel
// (la macro redondeaba a centenas: en 120 V el eje quedaba de 100 a 200 y la curva se veía aplastada)
export function escalaTension(nominal, tol) {
  const paso = 10 ** Math.max(0, Math.floor(Math.log10(nominal)) - 2);
  return { min: Math.floor((nominal * (1 - tol) * 0.97) / paso) * paso, max: Math.ceil((nominal * (1 + tol) * 1.03) / paso) * paso };
}

// Gráfica de un perfil en el tiempo (las hojas de la macro de tensión). series: [{ nombre, v, color, eje, guion }];
// limites: [{ nombre, valor, color, guion }]. Devuelve la definición con los valores (sin referencias a hojas).
export function defPerfil({ fechas, t, series, limites = [], titulo, usuario = '', escalaY = null }) {
  const n = fechas.length;
  return {
    titulo: `${titulo}${usuario ? ' - ' + String(usuario).toUpperCase() : ''}`,
    categorias: fechas.map(fechaMacro),
    series: [
      ...series.map(s => ({ nombre: s.nombre, valores: s.v.map(v => (v === null || v === undefined ? null : v)), color: s.color, ancho: 1.5, eje: s.eje, guion: !!s.guion })),
      ...limites.map(l => ({ nombre: l.nombre, valores: Array(n).fill(Math.round(l.valor * 1000) / 1000), color: l.color, guion: l.guion !== false, ancho: 2 })),
    ],
    y: escalaY || undefined, saltoEtiquetas: saltoEtiquetas(t), rotarEtiquetas: true,
  };
}

// Espectro armónico (hoja Graficos): barras P95 por fase contra el límite SIGET de cada armónico
export function defEspectro(arm, tension = true) {
  const tipoTxt = ['', 'Monofásico (F1)', 'Bifásico (F1, F2)', 'Trifásico (F1, F2, F3)'][arm.nf] || '';
  const enA = !tension && arm.regimenCorriente === 'A';
  const titulo = tension ? 'Espectro Armonico de Voltaje - TDI Percentil 95 vs Limite Tabla 4'
    : enA ? 'Espectro Armonico de Corriente - Ii Percentil 95 (A) vs Limite Tabla 5 (P < 3.5 kW)' : 'Espectro Armonico de Corriente - DAII Percentil 95 vs Limite Tabla 5';
  const prefijo = tension ? 'P95 TDI' : enA ? 'P95 Ii' : 'P95 DAII';
  const campo = tension ? 'tdi' : enA ? 'daiiA' : 'daii';
  const lim = tension ? 'limTDI' : enA ? 'limIiA' : 'limDAII';
  const r3 = x => Math.round(x * 1000) / 1000;
  return {
    titulo: `${titulo} (${tipoTxt})`, colorTitulo: tension ? AZUL_ARM : '006100', tituloX: 'Armonico', tituloY: tension ? 'TDI P95 (%)' : enA ? 'Ii P95 (A)' : 'DAII P95 (%)',
    categorias: arm.espectro.map(e => `H${e.n}`),
    series: [...arm.fases.map(p => ({ nombre: `${prefijo} F${p}${tension ? ' (%)' : ''}`, valores: arm.espectro.map(e => r3(e[campo][p])), color: COLOR_FASE_ARM[p], tipo: 'barra' })),
      { nombre: 'Limite SIGET', valores: arm.espectro.map(e => r3(e[lim])), color: '404040', guion: true, ancho: 2.5 }],
  };
}

// Para el Word: el XML de la gráfica (con la copia de los valores) y el libro de datos incrustado
export function partesGraficaWord(def) {
  const n = def.categorias.length; const H = 'Datos';
  const filas = [['Categoría', ...def.series.map(s => s.nombre)], ...def.categorias.map((c, i) => [c, ...def.series.map(s => s.valores[i] ?? null)])];
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(filas), H);
  const xlsx = new Uint8Array(XLSX.write(libro, { type: 'array', bookType: 'xlsx' }));
  const spec = {
    ...def, categorias: rango(H, 1, 2, n + 1), catCache: def.categorias, externo: true,
    series: def.series.map((s, k) => ({ ...s, valores: undefined, ref: rango(H, 2 + k, 2, n + 1), cache: s.valores })),
  };
  return { chart: xmlGrafica(spec), xlsx };
}

// Gráfica del borrador del informe de reclamo (bloque { t: 'grafica', g } de js/domain/informe.js), con los títulos,
// colores y límites de las hojas del Excel de tensión y de armónicos. null si no hay datos (queda el recuadro).
// datos: { d, t, arm, primario: { P }, usuario }
export function defInforme(g, { d = null, t = null, arm = null, primario = null, usuario = '' } = {}) {
  if (!g) return null;
  const fases = (t?.fases || arm?.fases || ['1', '2', '3']).map(String);
  const hay = arr => Array.isArray(arr) && arr.some(v => v !== null && v !== undefined && Number.isFinite(v));
  const pct = tol => Math.round(tol * 100);
  const lim = (nom, tol) => [{ nombre: `SOBRE+${pct(tol)}%`, valor: nom * (1 + tol), color: '404040' }, { nombre: `SUB-${pct(tol)}%`, valor: nom * (1 - tol), color: '404040' }];
  const perfil = (titulo, series, limites = [], escalaY = null) => (series.length && d ? defPerfil({ fechas: d.fechas, t: d.t, series, limites, titulo, usuario, escalaY }) : null);
  const tension = (k = 1, sufijo = '') => fases.filter(f => hay(d?.U?.[f]?.v)).map(f => ({ nombre: `U${f}${sufijo} [V]`, v: d.U[f].v.map(x => (x === null || x === undefined ? null : x * k)), color: COLOR_FASE_XLS[f] }));
  switch (g.tipo) {
    case 'tension': return g.nominal ? perfil('PERFIL DE TENSIÓN PROMEDIO', tension(), lim(g.nominal, g.tol), escalaTension(g.nominal, g.tol)) : null;
    case 'primario': {
      const U = primario?.P?.U; if (!U || !g.nominal) return null;
      const series = Object.keys(U).filter(x => hay(U[x]?.v)).map(x => ({ nombre: x === 'P' ? 'U primario [V]' : `U${x} primario [V]`, v: U[x].v, color: COLOR_FASE_XLS[x === 'P' ? '1' : x] }));
      return perfil('PERFIL DE TENSIÓN PROMEDIO EN EL PRIMARIO', series, lim(g.nominal, g.tol), escalaTension(g.nominal, g.tol));
    }
    case 'secundario': return g.factor && g.nominal ? perfil('PERFIL DE TENSIÓN PROMEDIO SECUNDARIO', tension(1 / g.factor, ' secundario'), lim(g.nominal, g.tol), escalaTension(g.nominal, g.tol)) : null;
    case 'equipo': return perfil(`PERFIL DE TENSIÓN VS RANGO DEL ${String(g.nombre || 'EQUIPO').toUpperCase()}`, tension(g.k || 1), [
      { nombre: `Máx. equipo (${g.vmax} V)`, valor: g.vmax, color: '404040' }, { nombre: `Mín. equipo (${g.vmin} V)`, valor: g.vmin, color: '404040' }]);
    case 'corriente': return perfil('PERFIL DE CORRIENTES PROMEDIO', fases.filter(f => hay(d?.I?.[f]?.v)).map(f => ({ nombre: `I${f} [A]`, v: d.I[f].v, color: COLOR_FASE_XLS[f] })));
    case 'pst': return perfil('PERFIL DE DISTORSIÓN POR EFECTO PARPADEO', fases.filter(f => hay(d?.PST?.[f])).map(f => ({ nombre: `PST${f} [p.u]`, v: d.PST[f], color: COLOR_FASE_XLS[f] })), [{ nombre: 'Límite PST = 1', valor: 1, color: 'C00000' }]);
    case 'cargabilidad': return t?.S && g.kva ? perfil('PERFIL DE CARGABILIDAD', [{ nombre: 'STOTAL [KVA]', v: t.S, color: '0070C0' }],
      [{ nombre: `Capacidad (${g.kva} KVA)`, valor: g.kva, color: 'FF0000', guion: false }, { nombre: `85% Capacidad (${Math.round(g.kva * 0.85 * 100) / 100} KVA)`, valor: g.kva * 0.85, color: 'FFC000' }]) : null;
    case 'arm_tension': case 'arm_corriente': return arm?.espectro?.length ? defEspectro(arm, g.tipo === 'arm_tension') : null;
    default: return null;
  }
}

// MAQUETA (temporal): formas de las etiquetas de fecha y hora del eje
function etiquetasMemo(d) {
  const op = globalThis.__ETIQ_MEMO__ || 'B';
  const cada = h => Math.max(1, Math.round((h * 60) / (intervaloMin(d.t) || 15)));
  const dm = x => String(x || '').slice(0, 5); const hm = x => String(x || '').slice(11, 16);
  const solo = (k, f) => d.fechas.map((x, i) => (i % k === 0 ? f(x) : ''));
  if (op === 'A') { const k = cada(4); return { categorias: solo(k, x => `${dm(x)} ${hm(x)}`), saltoEtiquetas: k, rotarEtiquetas: true }; }
  if (op === 'B') { const k = cada(6); return { categorias: solo(k, x => `${dm(x)} ${hm(x)}`), saltoEtiquetas: k, rotacion: -45 }; }
  if (op === 'C') { const k = cada(24); return { categorias: solo(k, x => `${dm(x)} ${hm(x)}`), saltoEtiquetas: k, rotarEtiquetas: false }; }
  const k = cada(24); return { categorias: solo(k, dm), saltoEtiquetas: k, rotarEtiquetas: false };
}

// Gráficas de los anexos del memo CPT I (bloque { t: 'grafica', g: { tipo, etiqueta } } de js/domain/memo-bt.js), como en
// los memos del equipo: "PERFIL DE TENSIÓN PROMEDIO - NC102609701", "PERFIL DE CORRIENTES PROMEDIO - DS111530 (50 KVA)"…
// a: análisis del punto (analizarPunto de js/domain/estudio-bt.js, con su lectura). null si no hay datos (queda el recuadro).
export function defMemo(g, a, nominal = 120) {
  const d = a?.lectura; if (!g || !d?.fechas?.length) return null;
  const fases = (a.fases || ['1', '2', '3']).map(String);
  const hay = arr => Array.isArray(arr) && arr.some(v => v !== null && v !== undefined && Number.isFinite(v));
  // Fechas cortas (dd/mm), una por día y horizontales: las completas y paradas ocupaban más de la mitad del alto y
  // dejaban la curva aplastada (pedido del equipo)
  const perfil = (titulo, series, limites = [], escalaY = null) => (series.length
    ? { ...defPerfil({ fechas: d.fechas, t: d.t, series, limites, titulo, usuario: g.etiqueta || '', escalaY }), ...etiquetasMemo(d) }
    : null);
  const pct = Math.round((a.tol || 0.07) * 100);
  const negro = '000000';
  switch (g.tipo) {
    case 'tension': case 'tensionMax': case 'tensionMin': {
      // Promedio, máximas o mínimas (columnas U1Max / U1Min del TXT); pedido del equipo: elegir cuáles van al memo
      const k = { tension: 'v', tensionMax: 'max', tensionMin: 'min' }[g.tipo]; const suf = { v: '', max: 'Max', min: 'Min' }[k];
      const series = fases.filter(f => hay(d.U?.[f]?.[k])).map(f => ({ nombre: `U${f}${suf} [V]`, v: d.U[f][k], color: COLOR_FASE_XLS[f] }));
      // El eje toma la banda y, si lo medido se sale, se abre para que se vea completo (sin los registros inválidos, < 70 %)
      const vals = series.flatMap(s => s.v).filter(v => v !== null && v !== undefined && v >= nominal * 0.7);
      const esc = escalaTension(nominal, a.tol);
      const y = vals.length ? { min: Math.min(esc.min, Math.floor(Math.min(...vals) / 5) * 5 - 5), max: Math.max(esc.max, Math.ceil(Math.max(...vals) / 5) * 5 + 5) } : esc;
      return perfil({ v: 'PERFIL DE TENSIÓN PROMEDIO', max: 'PERFIL DE TENSIONES MÁXIMAS', min: 'PERFIL DE TENSIONES MÍNIMAS' }[k], series, [{ nombre: `SOBRE+${pct}%`, valor: nominal * (1 + a.tol), color: negro }, { nombre: `SUB-${pct}%`, valor: nominal * (1 - a.tol), color: negro }], y);
    }
    case 'corriente': return perfil('PERFIL DE CORRIENTES PROMEDIO', fases.filter(f => hay(d.I?.[f]?.v)).map(f => ({ nombre: `I${f} [A]`, v: d.I[f].v, color: COLOR_FASE_XLS[f] })),
      a.iNominal ? [{ nombre: `I Max Trafo (${Math.round(a.iNominal * 100) / 100} A)`, valor: a.iNominal, color: negro }] : []);
    case 'corrienteMax': return perfil('PERFIL DE CORRIENTES MÁXIMAS', fases.filter(f => hay(d.I?.[f]?.max)).map(f => ({ nombre: `I${f}Max [A]`, v: d.I[f].max, color: COLOR_FASE_XLS[f] })),
      a.iNominal ? [{ nombre: `I Max Trafo (${Math.round(a.iNominal * 100) / 100} A)`, valor: a.iNominal, color: negro }] : []);
    case 'pst': return perfil('PERFIL DE DISTORSIÓN POR EFECTO PARPADEO', fases.filter(f => hay(d.PST?.[f])).map(f => ({ nombre: `PST${f} [p.u]`, v: d.PST[f], color: COLOR_FASE_XLS[f] })),
      [{ nombre: 'Límite PST = 1', valor: 1, color: negro }]);
    // Simulación del cambio de TAP: la tensión medida en gris y la simulada con el TAP propuesto en los colores de fase (sin
    // punteadas, elegido por el equipo), con la banda
    case 'simulacion': {
      if (!g.factor) return null;
      const medidas = fases.filter(f => hay(d.U?.[f]?.v));
      const series = [
        ...medidas.map(f => ({ nombre: `U${f} [V]`, v: d.U[f].v, color: { 1: 'A6A6A6', 2: 'C9C9C9', 3: 'DDDDDD' }[f] || 'A6A6A6' })),
        ...medidas.map(f => ({ nombre: `U${f} TAP ${g.pos} [V]`, v: d.U[f].v.map(x => (x === null || x === undefined ? null : Math.round(x * g.factor * 100) / 100)), color: COLOR_FASE_XLS[f] })),
      ];
      const vals = series.flatMap(s => s.v).filter(v => v !== null && v !== undefined && v >= nominal * 0.7);
      const esc = escalaTension(nominal, a.tol);
      const y = vals.length ? { min: Math.min(esc.min, Math.floor(Math.min(...vals) / 5) * 5 - 5), max: Math.max(esc.max, Math.ceil(Math.max(...vals) / 5) * 5 + 5) } : esc;
      return perfil(`SIMULACIÓN PERFIL DE TENSIÓN PROMEDIO TAP ${g.pos}`, series, [{ nombre: `SOBRE+${pct}%`, valor: nominal * (1 + a.tol), color: negro }, { nombre: `SUB-${pct}%`, valor: nominal * (1 - a.tol), color: negro }], y);
    }
    case 'cargabilidad': case 'demanda': {
      if (!hay(a.S)) return null;
      const k = Number(a.kva) || null;
      const lim = g.tipo === 'cargabilidad' && k ? [{ nombre: `Capacidad (${k} KVA)`, valor: k, color: negro }, { nombre: `85% Capacidad (${Math.round(k * 0.85 * 100) / 100} KVA)`, valor: k * 0.85, color: 'FFC000' }] : [];
      return perfil(g.tipo === 'cargabilidad' ? 'PERFIL DE CARGABILIDAD' : 'PERFIL DE DEMANDA', [{ nombre: 'STOTAL [KVA]', v: a.S, color: '0070C0' }], lim);
    }
    default: return null;
  }
}
