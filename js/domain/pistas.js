// Pistas para investigar a partir de un solo TXT (tensión y corriente de un punto). Funciones puras.
// No son un diagnóstico: cada pista dice qué patrón se ve en la medición, con su evidencia, y qué conviene revisar.
// Salen de los patrones de los memos CPT I del equipo:
//   - TAP: la tensión fuera de la banda en todas las horas y su variación cabe en la banda (se corrige moviéndola).
//   - Caída por carga: la tensión varía más que el ancho de la banda (ningún TAP la deja dentro).
//   - Neutro: las fases se mueven en espejo (una sube cuando la otra baja), como aguas abajo de un neutro dañado.
//   - Carga en una sola fase: casi toda la corriente por una fase.
//   - Horario laboral: las caídas de lunes a viernes en horas de trabajo y no el fin de semana.
//   - Flicker alto: cargas que fluctúan.
// Y avisos sobre la medición: corte de energía, fase sin tensión, canal de corriente que se queda en cero, medición
// corta o solo de fin de semana.
// Los umbrales son propuestos (no normativos) y se pueden ajustar con los casos reales.
import { minutosDeFecha } from './analisis.js';
import { correlacion } from './diagnostico.js';
import { percentil, UMBRAL_FT } from './reclamo.js';

export const UMBRALES_PISTAS = {
  invalido: 0.7,        // bajo el 70 % del nominal: sin tensión (como los registros inválidos)
  diasMinimos: 7,       // medición más corta: aviso
  corrienteCero: 0.1,   // A: por debajo, el canal de corriente está en cero
  canalPerdido: 0.1,    // fracción de la medición con la corriente en cero al final para avisar
  espejoR: -0.5,        // correlación entre las tensiones de dos fases: en espejo si es menor o igual
  espejoV: 2,           // V: variación mínima (desviación de la diferencia entre fases) para que el espejo cuente
  unaFase: 0.75,        // fracción de la corriente por una sola fase
  corrienteMinima: 1,   // A: corriente total promedio mínima para hablar de reparto entre fases
  laboral: 0.8,         // fracción de los registros fuera de lunes a viernes en horario de trabajo
  horaLaboral: [7, 18], // horario de trabajo (de 7:00 a 18:00)
  minFuera: 6,          // registros fuera mínimos para buscar el horario de las caídas
  pst: 1,               // Pst P95 (acuerdo 38-E-2015 anexo D)
  pstCorriente: 0.5,    // correlación del flicker con la variación de la corriente del punto
  arranque: 5,          // veces: corriente máxima de la fase contra su promedio (en una casa suele ser de 2 a 4)
  pico: 4,              // veces la mediana de la corriente promedio: el intervalo tiene un pico (arranque)
  coinciden: 0.5,       // fracción de las caídas (U mín bajo el límite) que coinciden con picos para decir que los causa
};

// Picos cortos de corriente (arranques de motor, bomba, compresor): la máxima de la fase muchas veces su promedio. Por
// fase: veces = máx de la columna Max / promedio; los intervalos con pico y cuántas caídas de la tensión mínima de esa
// fase (columna Min bajo el límite) caen en ellos. Pedido del equipo al ver un usuario con 37.9 A de máxima y 1.9 A de
// promedio. s: lectura (leerTension); null si ninguna fase pasa el umbral.
export function arranques(s, { fases, nominal = 120, tol = 0.07, umbrales = UMBRALES_PISTAS } = {}) {
  if (!s?.I) return null;
  const inf = nominal * (1 - tol); const inv = nominal * umbrales.invalido;
  const out = [];
  for (const p of (fases || Object.keys(s.I)).map(String)) {
    const x = s.I[p]; if (!x?.v?.length || !x.max?.length) continue;
    const v = x.v.filter(y => y !== null && y !== undefined);
    const prom = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    const mx = x.max.filter(y => y !== null && y !== undefined);
    const max = mx.length ? Math.max(...mx) : null;
    if (!(prom > 0) || max === null || max / prom < umbrales.arranque) continue;
    const base = Math.max(percentil(v, 0.5) || 0, 0.5);
    const picos = new Set(x.max.map((y, i) => (y !== null && y >= umbrales.pico * base ? i : -1)).filter(i => i >= 0));
    const Umin = s.U?.[p]?.min || [];
    const caidas = Umin.map((y, i) => (y !== null && y !== undefined && y >= inv && y < inf ? i : -1)).filter(i => i >= 0);
    const coinciden = caidas.filter(i => picos.has(i)).length;
    out.push({ fase: p, prom, max, veces: max / prom, picos: picos.size, n: x.max.length, caidas: caidas.length, coinciden, causa: caidas.length > 0 && coinciden / caidas.length >= umbrales.coinciden });
  }
  return out.length ? out.sort((a, b) => b.veces - a.veces) : null;
}

const f = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? '—' : Number(v).toFixed(d));
const pct = (v, d = 0) => `${f(v * 100, d)} %`;
const dos = n => String(n).padStart(2, '0');
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const enumerar = arr => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} y ${arr[arr.length - 1]}`);

// Momento de cada registro: { dia (0 domingo … 6 sábado), hora, texto 'dd/mm hh:mm' }
function momentos(s) {
  const base = minutosDeFecha(s.inicio);
  return s.t.map(t => {
    const d = new Date((base + (t ?? 0)) * 60000);
    return { dia: d.getUTCDay(), hora: d.getUTCHours(), texto: `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}` };
  });
}

// Tramos seguidos donde se cumple la condición: [{ desde, hasta }] (índices)
function tramos(n, cond) {
  const out = []; let ini = -1;
  for (let i = 0; i <= n; i++) {
    const si = i < n && cond(i);
    if (si && ini < 0) ini = i;
    if (!si && ini >= 0) { out.push({ desde: ini, hasta: i - 1 }); ini = -1; }
  }
  return out;
}
// Texto de unos tramos: los 3 más largos en orden de fecha y la duración total
const textoTramos = (lista, m, n, s) => {
  const paso = percentil(s.t.slice(1).map((t, i) => t - s.t[i]), 0.5) || 0;
  const dur = x => s.t[x.hasta] - s.t[x.desde] + paso;
  const top = [...lista].sort((a, b) => dur(b) - dur(a)).slice(0, 3).sort((a, b) => a.desde - b.desde);
  const t = top.map(x => (x.hasta === n - 1 && x.desde > 0 ? `desde el ${m[x.desde].texto} hasta el final de la medición` : `del ${m[x.desde].texto} al ${m[x.hasta].texto}`));
  const total = lista.reduce((a, x) => a + dur(x), 0);
  const horas = total >= 60 ? `${Math.floor(total / 60)} h${total % 60 ? ` ${Math.round(total % 60)} min` : ''}` : `${Math.round(total)} min`;
  return enumerar(t) + (lista.length > 3 ? ` (entre otros ${lista.length - 3} tramo${lista.length - 3 === 1 ? '' : 's'} más cortos)` : '') + `; en total ${horas}`;
};
const desviacion = arr => {
  const v = arr.filter(x => x !== null && x !== undefined); if (v.length < 3) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};
// Rango de horas donde se concentran unos registros: de la primera a la última hora con al menos el 5 % de ellos
function rangoHoras(horas) {
  const c = Array(24).fill(0); horas.forEach(h => c[h]++);
  const llenas = c.map((x, h) => (x >= horas.length * 0.05 ? h : null)).filter(h => h !== null);
  return llenas.length ? `${dos(llenas[0])}:00 a ${dos(llenas[llenas.length - 1] + 1)}:00` : '';
}

// s: { inicio, t, U: { p: { v } }, I: { p: { v, max } }, PST: { p: [] } } (leerTension o extraerSeries)
// opts: { fases (activas), nominal, tol, rol: 'usuario' | 'transformador' | 'muestra' }
export function pistasMedicion(s, { fases, nominal = 120, tol = 0.07, rol = 'usuario', umbrales = UMBRALES_PISTAS } = {}) {
  const avisos = []; const pistas = [];
  if (!s?.t?.length || !s.U) return { avisos, pistas };
  const u = umbrales;
  const n = s.t.length;
  const fs = (fases || Object.keys(s.U)).map(String).filter(p => s.U[p]?.v);
  if (!fs.length) return { avisos, pistas };
  const m = momentos(s);
  const inv = nominal * u.invalido; const sup = nominal * (1 + tol); const inf = nominal * (1 - tol);
  const U = p => s.U[p].v;
  const sinTension = (p, i) => U(p)[i] === null || U(p)[i] === undefined || U(p)[i] < inv;
  const valido = i => fs.every(p => !sinTension(p, i));

  // ── Avisos sobre la medición ──
  const cortes = tramos(n, i => fs.every(p => sinTension(p, i)));
  const sinT = cortes.reduce((x, c) => x + c.hasta - c.desde + 1, 0);
  if (cortes.length) {
    avisos.push({ clave: 'corte', titulo: 'Corte de energía durante la medición', texto: `Todas las fases sin tensión ${textoTramos(cortes, m, n, s)}.`, revisar: 'Esos registros quedan como inválidos. Confirmar si fue un corte de la red (alimentador) o del equipo antes de sacar conclusiones.' + (sinT / n >= 0.25 ? ` Quedó sin tensión el ${pct(sinT / n)} de la medición: un corte tan largo suele ser del equipo (desconectado o sin batería); considerar medir de nuevo.` : '') });
  }
  if (fs.length > 1) {
    fs.forEach(p => {
      const lista = tramos(n, i => sinTension(p, i) && fs.some(q => q !== p && !sinTension(q, i)));
      if (lista.reduce((a, x) => a + x.hasta - x.desde + 1, 0) >= 2) {
        avisos.push({ clave: `faseSinTension${p}`, titulo: `Fase ${p} sin tensión`, texto: `La fase ${p} quedó bajo el ${pct(u.invalido)} del nominal, con las otras fases con tensión, ${textoTramos(lista, m, n, s)}.`, revisar: 'Revisar el fusible o la conexión de esa fase, o la pinza de tensión del equipo.' });
      }
    });
  }
  Object.entries(s.I || {}).filter(([p]) => fs.includes(p)).forEach(([p, x]) => {
    const I = x.v || [];
    let ult = -1; I.forEach((v, i) => { if (v !== null && v > u.corrienteCero) ult = i; });
    if (ult < 0) return;
    const resto = []; for (let i = ult + 1; i < n; i++) if (!sinTension(p, i)) resto.push(i);
    const antes = percentil(I.slice(0, ult + 1).filter(v => v !== null), 0.5);
    if (resto.length >= Math.max(u.canalPerdido * n, 12) && antes > 0.5) {
      avisos.push({ clave: `canal${p}`, titulo: `Corriente de la fase ${p} en cero`, texto: `La corriente de la fase ${p} quedó en cero desde el ${m[ult + 1].texto} hasta el final, con tensión presente (antes tenía unos ${f(antes)} A).`, revisar: 'Puede ser la pinza de corriente del equipo (suelta o desconectada) o que se desconectó la carga de esa fase. La corriente y la demanda de esa fase solo valen hasta esa fecha.' });
    }
  });
  const paso = percentil(s.t.slice(1).map((x, i) => x - s.t[i]), 0.5) || 0;
  const dias = (s.t[n - 1] - s.t[0] + paso) / 1440; // con el último intervalo: 7 días de registros cuentan como 7
  const laborables = new Set(m.filter((x, i) => valido(i) && x.dia >= 1 && x.dia <= 5).map(x => x.dia));
  if (!laborables.size) {
    avisos.push({ clave: 'finDeSemana', titulo: 'Solo registró fin de semana', texto: `La medición no tiene registros válidos de lunes a viernes (${f(dias, 1)} días).`, revisar: 'No representa la demanda de los días laborales; considerar medir de nuevo antes de concluir sobre la carga.' });
  } else if (dias < u.diasMinimos) {
    avisos.push({ clave: 'corta', titulo: 'Medición corta', texto: `La medición dura ${f(dias, 1)} días (menos de ${u.diasMinimos}).`, revisar: 'Puede no recoger la semana completa de carga; tenerlo en cuenta al concluir.' });
  }

  // ── Pistas ──
  const validos = []; for (let i = 0; i < n; i++) if (valido(i)) validos.push(i);
  const fuera = validos.filter(i => fs.some(p => U(p)[i] < inf || U(p)[i] > sup));
  const esFT = validos.length > 0 && fuera.length / validos.length > UMBRAL_FT;

  // Fases en espejo (neutro)
  let espejo = null;
  for (let a = 0; a < fs.length; a++) {
    for (let b = a + 1; b < fs.length; b++) {
      const va = validos.map(i => U(fs[a])[i]); const vb = validos.map(i => U(fs[b])[i]);
      const r = correlacion(va, vb); const dv = desviacion(va.map((x, k) => x - vb[k]));
      if (r !== null && dv !== null && r <= u.espejoR && dv >= u.espejoV && (!espejo || r < espejo.r)) {
        const difs = va.map((x, k) => Math.abs(x - vb[k]));
        espejo = { a: fs[a], b: fs[b], r, max: Math.max(...difs) };
      }
    }
  }
  if (espejo) {
    pistas.push({ clave: 'neutro', titulo: 'Fases en espejo: posible pérdida de referencia del neutro', texto: `Cuando la fase ${espejo.a} sube, la ${espejo.b} baja (correlación ${f(espejo.r, 2)}); llegan a separarse ${f(espejo.max, 1)} V. En una red con el neutro sano las fases suben y bajan juntas con la carga.`, revisar: 'Revisar la continuidad y los empalmes del neutro entre la fuente y este punto. Medir un punto antes y otro después ayuda a ubicar el tramo dañado.' });
  }

  // TAP o caída por carga (solo con la medición fuera de tolerancia)
  if (esFT) {
    const alto = Math.max(...fs.map(p => percentil(validos.map(i => U(p)[i]), 0.95)));
    const bajo = Math.min(...fs.map(p => percentil(validos.map(i => U(p)[i]), 0.05)));
    const ancho = alto - bajo; const banda = sup - inf;
    const horasFuera = rangoHoras(fuera.map(i => m[i].hora));
    const cuando = horasFuera ? ` Los registros fuera se concentran de ${horasFuera}.` : '';
    if (ancho <= banda && alto > sup) {
      pistas.push({ clave: 'tapAlto', titulo: 'Sobretensión que se corrige moviendo la tensión (TAP)', texto: `La tensión está alta incluso con poca carga y su variación (${f(ancho)} V, del P5 al P95) cabe en la banda (${f(banda)} V). Bajarla al menos ${pct(1 - sup / alto, 1)} la dejaría dentro.${cuando}`, revisar: 'Validar la posición de TAP del transformador (y la tensión del primario) y simular el cambio en el estudio.' });
    } else if (ancho <= banda && bajo < inf) {
      pistas.push({ clave: 'tapBajo', titulo: 'Subtensión que se corrige moviendo la tensión (TAP)', texto: `La variación de la tensión (${f(ancho)} V, del P5 al P95) cabe en la banda (${f(banda)} V). Subirla al menos ${pct(inf / bajo - 1, 1)} la dejaría dentro.${cuando}`, revisar: 'Validar la posición de TAP del transformador y la tensión del primario, y simular el cambio en el estudio. Si el transformador está dentro de tolerancia, la caída está entre el transformador y este punto.' });
    } else if (ancho > banda && !espejo) {
      pistas.push({ clave: 'caidaCarga', titulo: 'Caída que depende de la carga: el TAP solo no la resuelve', texto: `La tensión varía ${f(ancho)} V entre las horas de menos y más carga (del P5 al P95), más que el ancho de la banda (${f(banda)} V): ningún cambio de TAP la deja dentro.${cuando}`, revisar: rol === 'transformador' ? 'Revisar la carga del transformador (cargabilidad y corriente contra la nominal) y la tensión del primario.' : 'Revisar la carga del transformador y la red BT hasta este punto: distancia, calibre y estado del conductor, empalmes y conexiones.' });
    }
  }

  // Carga en una sola fase
  const conI = Object.entries(s.I || {}).filter(([p, x]) => fs.includes(p) && x.v?.length);
  if (conI.length > 1) {
    const prom = conI.map(([p, x]) => { const v = x.v.filter(y => y !== null); return [p, v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0]; });
    const total = prom.reduce((a, [, v]) => a + v, 0);
    const [pMax, iMax] = prom.reduce((a, b) => (b[1] > a[1] ? b : a));
    if (total >= u.corrienteMinima && iMax / total >= u.unaFase) {
      const ftFase = fs.map(p => [p, fuera.filter(i => U(p)[i] < inf || U(p)[i] > sup).length]);
      const enEsa = esFT && ftFase.every(([p, c]) => p === pMax || c <= (ftFase.find(([q]) => q === pMax)?.[1] || 0));
      pistas.push(rol === 'usuario'
        ? { clave: 'unaFase', titulo: 'Carga del usuario casi toda en una fase', texto: `El ${pct(iMax / total)} de la corriente va por la fase ${pMax} (promedio ${f(iMax)} A de ${f(total)} A)${enEsa ? ', y la caída está en esa misma fase' : ''}.`, revisar: 'Desbalance en la red interna del usuario: recomendar el balanceo de sus cargas con personal acreditado por SIGET.' }
        : { clave: 'unaFase', titulo: 'Carga concentrada en una fase', texto: `La fase ${pMax} lleva el ${pct(iMax / total)} de la corriente (promedio ${f(iMax)} A de ${f(total)} A).`, revisar: 'Repartir las acometidas entre las fases para balancear la carga.' });
    }
  }

  // Picos cortos de corriente (arranques)
  const arr = arranques(s, { fases: fs, nominal, tol, umbrales: u });
  if (arr) {
    const x = arr[0];
    const coin = x.caidas ? ` De los ${x.caidas} intervalos con la tensión mínima de la fase ${x.fase} bajo el límite (${f(inf)} V), ${x.coinciden} coinciden con esos picos${x.causa ? ': las caídas van con los arranques' : ''}.` : '';
    pistas.push({ clave: 'arranques', titulo: rol === 'usuario' ? 'Picos cortos de corriente del usuario (arranques)' : 'Picos cortos de corriente (arranques)',
      texto: `La corriente máxima de la fase ${x.fase} (${f(x.max, 2)} A) es ${f(x.veces, 0)} veces su promedio (${f(x.prom, 2)} A); hay picos en el ${pct(x.picos / x.n)} de los intervalos.${arr.length > 1 ? ` También en la fase ${enumerar(arr.slice(1).map(y => `${y.fase} (${f(y.veces, 0)} veces)`))}.` : ''}${coin}`,
      revisar: rol === 'usuario' ? 'Carga que arranca con mucha corriente unos segundos (motor, bomba de agua, compresor, soldadora). Preguntar al usuario qué equipos tiene; si las caídas van con los picos, parte de la caída la causa su propia carga y conviene revisar su instalación interna.' : 'Buscar en la red cargas con arranques fuertes (bombeos, talleres, soldadoras).' });
  }

  // Caídas en horario laboral
  if (fuera.length >= u.minFuera) {
    const [h0, h1] = u.horaLaboral;
    const enTrabajo = i => m[i].dia >= 1 && m[i].dia <= 5 && m[i].hora >= h0 && m[i].hora < h1;
    const finDe = validos.filter(i => m[i].dia === 0 || m[i].dia === 6);
    const frac = fuera.filter(enTrabajo).length / fuera.length;
    if (finDe.length && frac >= u.laboral) {
      const diasFuera = [...new Set(fuera.filter(enTrabajo).map(i => m[i].dia))].sort().map(d => DIAS[d]);
      let corr = '';
      const I = conI.length ? conI : [];
      if (I.length) {
        const sumaI = i => I.reduce((a, [, x]) => a + (x.v[i] || 0), 0);
        const promDe = lista => (lista.length ? lista.reduce((a, i) => a + sumaI(i), 0) / lista.length : null);
        // En las horas de las caídas: entre semana y el fin de semana
        const horas = new Set(fuera.filter(enTrabajo).map(i => m[i].hora));
        const lab = promDe(validos.filter(i => enTrabajo(i) && horas.has(m[i].hora))); const fds = promDe(finDe.filter(i => horas.has(m[i].hora)));
        if (lab !== null && fds) corr = ` En esas horas la corriente promedio es ${f(lab)} A entre semana y ${f(fds)} A el fin de semana.`;
      }
      pistas.push({ clave: 'laboral', titulo: 'Caídas en horario laboral', texto: `El ${pct(frac)} de los registros fuera son de lunes a viernes de ${rangoHoras(fuera.filter(enTrabajo).map(i => m[i].hora))} (${enumerar(diasFuera)}); el fin de semana casi no hay.${corr}`, revisar: 'Patrón de carga comercial o de trabajo: buscar comercios, talleres o bombeos en la red del transformador; considerar seccionar o repartir esa carga.' });
    }
  }

  // Flicker
  const pst = Object.entries(s.PST || {}).filter(([p, v]) => fs.includes(p) && v?.some(x => x !== null && x !== undefined))
    .map(([p, v]) => [p, percentil(v.filter(x => x !== null && x !== undefined), 0.95), v]).filter(([, x]) => x > u.pst);
  if (pst.length) {
    const propio = pst.some(([p, , v]) => {
      const x = s.I?.[p]; if (!x?.max || !x.v) return false;
      const r = correlacion(v, x.max.map((y, i) => (y === null || x.v[i] === null ? null : y - x.v[i])));
      return r !== null && r >= u.pstCorriente;
    });
    pistas.push({ clave: 'flicker', titulo: 'Flicker alto', texto: `Pst P95 ${pst.map(([p, x]) => `fase ${p}: ${f(x, 2)}`).join(', ')} (límite ${u.pst}).${propio ? ' Coincide con las variaciones de la corriente de este punto.' : ''}`, revisar: propio ? 'La fuente probablemente es la carga de este punto: revisar soldadoras, motores con arranques frecuentes u hornos.' : 'Buscar cargas que fluctúan cerca del punto: soldadoras, motores con arranques frecuentes u hornos.' });
  }

  return { avisos, pistas };
}

// ── Pistas del estudio: comparan el transformador con los otros puntos ──
// Los registros se emparejan por fecha y hora (solo los que coinciden en los dos TXT). Las tensiones se comparan con el
// promedio de las fases activas de cada punto (así no importa cómo se nombró cada fase en el equipo).
export const UMBRALES_ESTUDIO = {
  minComunes: 96,         // registros simultáneos mínimos para comparar (un día de 15 minutos)
  caidaRed: 0.03,         // caída entre el transformador y el punto (fracción del nominal) en la hora de más carga
  sigueCarga: -0.6,       // correlación entre la tensión del trafo y su corriente: la caída nace en su carga
  noSigueCarga: -0.3,     // por encima, la tensión del trafo no se explica por su carga (viene del primario)
  cargaBaja: 0.5,         // cargabilidad bajo la que el trafo "tiene poca carga"
  ohmKm: 1.4,             // Ω/km aparentes por encima de un conductor #4 de aluminio en buen estado
  distancia: 250,         // m: usuario lejos de la fuente
};

const minutosDe = l => { const b = minutosDeFecha(l.inicio); return l.t.map(t => b + (t ?? 0)); };
const promFases = (l, fases, i) => {
  const v = fases.map(p => l.U[p]?.v[i]).filter(x => x !== null && x !== undefined);
  return v.length === fases.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
const corrienteProm = (l, fases, i) => {
  const v = fases.map(p => l.I?.[p]?.v[i]).filter(x => x !== null && x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
// Pendiente de la recta de mínimos cuadrados y = a + b x
function pendiente(xs, ys) {
  const n = xs.length; if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n; const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0; let sxx = 0; xs.forEach((x, i) => { sxy += (x - mx) * (ys[i] - my); sxx += (x - mx) ** 2; });
  return sxx > 0 ? sxy / sxx : null;
}
const numero = x => { const v = Number(String(x ?? '').replace(',', '.')); return x !== '' && x !== null && x !== undefined && Number.isFinite(v) ? v : null; };

// Emparejar el trafo con un punto: { comunes, du (V, trafo − punto), it (A, corriente promedio del trafo por fase) }
function emparejar(trafo, punto, nominal) {
  const lt = trafo.analisis.lectura; const lp = punto.analisis.lectura;
  const inv = nominal * UMBRALES_PISTAS.invalido;
  const idx = new Map(minutosDe(lp).map((m, i) => [m, i]));
  const du = []; const it = []; const ut = [];
  minutosDe(lt).forEach((m, i) => {
    const j = idx.get(m); if (j === undefined) return;
    const a = promFases(lt, trafo.analisis.fases, i); const b = promFases(lp, punto.analisis.fases, j);
    if (a === null || b === null || a < inv || b < inv) return;
    du.push(a - b); ut.push(a); it.push(corrienteProm(lt, trafo.analisis.fases, i));
  });
  return { comunes: du.length, du, it, ut };
}

// La hora de más carga del transformador (P90 de su corriente, la misma de la pista de la red BT): { v, i, in, iu, du } en
// medianas. v: tensión del trafo; i: su corriente por fase; in: la del neutro que suma en la fase del usuario; iu: la del usuario;
// du: caída medida. fase: la del usuario monofásico (si no, el promedio de las fases, donde el neutro se cancela)
export function horaDeMasCarga(trafo, punto, { nominal = 120, fase = null, minComunes = UMBRALES_ESTUDIO.minComunes } = {}) {
  const at = trafo.analisis; const lt = at.lectura; const ap = punto?.analisis; const lp = ap?.lectura; const inv = nominal * UMBRALES_PISTAS.invalido;
  const ut = i => (fase ? lt.U[fase]?.v[i] ?? null : promFases(lt, at.fases, i)); const it = i => (fase ? lt.I?.[fase]?.v[i] ?? null : corrienteProm(lt, at.fases, i));
  const otras = at.fases.filter(f => f !== fase); const filas = []; const idx = lp ? new Map(minutosDe(lp).map((m, i) => [m, i])) : new Map();
  minutosDe(lt).forEach((m, i) => {
    const v = ut(i); const a = it(i); if (v === null || v < inv || a === null) return;
    const j = idx.get(m); const vp = j === undefined ? null : promFases(lp, ap.fases, j); const ip = j === undefined ? null : corrienteProm(lp, ap.fases, j);
    const o = otras.map(f => lt.I?.[f]?.v[i]).filter(x => x !== null && x !== undefined);
    filas.push({ v, i: a, in: fase && o.length ? a - o.reduce((x, y) => x + y, 0) / o.length : 0, du: vp !== null && vp >= inv ? v - vp : null, iu: ip === null ? null : fase ? ip : (ip * ap.fases.length) / at.fases.length });
  });
  const juntas = filas.filter(x => x.du !== null); const usar = juntas.length >= minComunes ? juntas : filas.map(x => ({ ...x, du: null, iu: null })); if (!usar.length) return null;
  const corte = percentil(usar.map(x => x.i), 0.9); const alta = usar.filter(x => x.i >= corte);
  const med = k => { const v = alta.map(x => x[k]).filter(x => x !== null); return v.length ? percentil(v, 0.5) : null; };
  return { v: med('v'), i: med('i'), in: med('in'), iu: med('iu'), du: med('du') };
}

// puntos: los del estudio con su análisis ({ nombre, rol, distancia, analisis }). Devuelve { avisos, pistas }
export function pistasEstudio(puntos = [], { nominal = 120, umbrales = UMBRALES_ESTUDIO } = {}) {
  const u = umbrales;
  const avisos = []; const pistas = [];
  const conDatos = puntos.filter(p => p.analisis?.lectura);
  const trafo = conDatos.find(p => p.rol === 'transformador');
  if (!trafo) return { avisos, pistas };
  const a = trafo.analisis; const lt = a.lectura;
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  const nombre = p => p.nombre || ({ usuario: 'el usuario', transformador: 'el transformador', muestra: 'el punto de muestra' }[p.rol] || 'el punto');

  // El transformador: ¿su tensión sigue a su propia carga o viene así del primario?
  const valT = lt.t.map((_, i) => i).filter(i => (promFases(lt, a.fases, i) ?? 0) >= nominal * UMBRALES_PISTAS.invalido);
  const rT = correlacion(valT.map(i => promFases(lt, a.fases, i)), valT.map(i => corrienteProm(lt, a.fases, i)));
  const sobrecarga = (a.cargabilidad !== null && a.cargabilidad > 1) || a.fasesSobreNominal?.length;
  if (a.dtft === 'FT' && rT !== null) {
    if (rT <= u.sigueCarga && sobrecarga) {
      pistas.push({ clave: 'trafoSobrecarga', titulo: `La caída nace en ${nombre(trafo)} por sobrecarga`, texto: `Su tensión baja cuando sube su corriente (correlación ${f(rT, 2)}) y está sobrecargado (${a.cargabilidad !== null ? `cargabilidad ${pct(a.cargabilidad)}` : ''}${a.fasesSobreNominal?.length ? `${a.cargabilidad !== null ? ', ' : ''}fase ${a.fasesSobreNominal.join(', ')} sobre la corriente nominal` : ''}).`, revisar: 'Repotenciar o seccionar para repartir la carga (ver Carga del transformador). Un cambio de TAP solo no lo resuelve.' });
    } else if (rT > u.noSigueCarga && (a.cargabilidad === null || a.cargabilidad < u.cargaBaja)) {
      pistas.push({ clave: 'primario', titulo: `La tensión ya llega fuera a ${nombre(trafo)}`, texto: `Su tensión no sigue a su propia carga (correlación ${f(rT, 2)})${a.cargabilidad !== null ? ` y tiene poca carga (cargabilidad ${pct(a.cargabilidad)})` : ''}: la variación viene del primario.`, revisar: 'Validar la posición de TAP y la tensión del alimentador en MT (transferencias de carga, maniobras, regulación de la subestación).' });
    }
  }

  // Cada punto contra el transformador
  const distT = numero(trafo.distancia) || 0;
  const cmp = [];
  conDatos.filter(p => p !== trafo).forEach(p => {
    const e = emparejar(trafo, p, nominal);
    if (e.comunes < u.minComunes) {
      avisos.push({ clave: `sinComunes-${p.pid || p.nombre}`, titulo: `${cap(nombre(p))}: no coincide en el tiempo con ${nombre(trafo)}`, texto: `Solo ${e.comunes} registros a la misma fecha y hora en los dos TXT.`, revisar: 'Para comparar dónde nace la caída hacen falta mediciones simultáneas (al menos un día).' });
      return;
    }
    // Caída en la hora de más carga del trafo (P90 de su corriente) y en la de menos (P10)
    const conI = e.it.map((x, k) => [x, e.du[k]]).filter(([x]) => x !== null);
    const iAlta = percentil(conI.map(([x]) => x), 0.9); const iBaja = percentil(conI.map(([x]) => x), 0.1);
    const duAlta = percentil(conI.filter(([x]) => x >= iAlta).map(([, y]) => y), 0.5);
    const duBaja = percentil(conI.filter(([x]) => x <= iBaja).map(([, y]) => y), 0.5);
    const r = correlacion(conI.map(([x]) => x), conI.map(([, y]) => y));
    const R = pendiente(conI.map(([x]) => x), conI.map(([, y]) => y));
    const dist = numero(p.distancia); const tramo = dist !== null ? dist - distT : null;
    const pm = pistasMedicion(p.analisis.lectura, { fases: p.analisis.fases, nominal, tol: p.analisis.tol, rol: p.rol });
    cmp.push({ p, e, duAlta, duBaja, r, R, tramo, dist, neutro: pm.pistas.some(x => x.clave === 'neutro') });
  });

  cmp.forEach(({ p, duAlta, duBaja, r, R, tramo, dist }) => {
    if (duAlta === null) return;
    const fueraP = p.analisis.dtft === 'FT';
    if (fueraP && a.dtft !== 'FT' && duAlta >= nominal * u.caidaRed) {
      const ohm = R !== null && R > 0 && tramo > 0 ? R / (tramo / 1000) : null;
      const lejos = p.rol === 'usuario' && dist !== null && dist >= u.distancia;
      let texto = `${cap(nombre(trafo))} está dentro de tolerancia y ${nombre(p)} fuera. Entre los dos hay ${f(duAlta)} V de caída cuando ${nombre(trafo)} tiene más carga y ${f(duBaja)} V cuando tiene menos`;
      texto += r !== null ? ` (la caída sigue a la corriente del transformador: correlación ${f(r, 2)}).` : '.';
      if (R !== null && R > 0) texto += ` Resistencia aparente del tramo: ${f(R, 3)} Ω${ohm !== null ? ` en ${f(tramo, 0)} m (${f(ohm, 2)} Ω/km)` : ''}, calculada con toda la corriente del transformador (el tramo lleva menos, así que la real es mayor).`;
      if (lejos) texto += ` ${cap(nombre(p))} está a ${f(dist, 0)} m de la fuente.`;
      const revisar = ohm !== null && ohm > u.ohmKm
        ? `La resistencia aparente es mayor que la de un conductor #4 de aluminio en buen estado (unos ${u.ohmKm} Ω/km): revisar empalmes, conexiones flojas y conductor deteriorado o delgado en el tramo; recalibrar si hace falta.`
        : lejos ? 'La distancia pesa: evaluar seccionar la red o intercalar un transformador más cerca de la carga, o recalibrar el conductor.'
          : 'Revisar la red BT entre los dos puntos: calibre y estado del conductor, empalmes y conexiones; evaluar recalibrar o seccionar.';
      pistas.push({ clave: `caidaRed-${p.pid || p.nombre}`, titulo: `La caída está en la red BT entre ${nombre(trafo)} y ${nombre(p)}`, texto, revisar });
    } else if (fueraP && a.dtft === 'FT' && duAlta < nominal * u.caidaRed) {
      pistas.push({ clave: `mismaTension-${p.pid || p.nombre}`, titulo: `${cap(nombre(p))} recibe la tensión de ${nombre(trafo)}`, texto: `Entre los dos hay solo ${f(duAlta)} V de caída en la hora de más carga: ${nombre(p)} está fuera porque ${nombre(trafo)} ya lo está.`, revisar: 'Corregir en el transformador (TAP, carga o primario); la red BT hasta este punto no es el problema.' });
    }
  });

  // Neutro: con fases en espejo en unos puntos y no en otros, el daño estaría entre el último sano y el primero en espejo
  const orden = [{ p: trafo, dist: distT, neutro: pistasMedicion(lt, { fases: a.fases, nominal, tol: a.tol, rol: 'transformador' }).pistas.some(x => x.clave === 'neutro') }, ...cmp.filter(x => x.dist !== null)]
    .sort((x, y) => x.dist - y.dist);
  const primero = orden.findIndex(x => x.neutro);
  if (primero === 0) {
    pistas.push({ clave: 'neutroTrafo', titulo: `Fases en espejo desde ${nombre(trafo)}`, texto: `${cap(nombre(trafo))} ya tiene las fases en espejo.`, revisar: 'Revisar el neutro en el transformador: bajante, conexión del neutro y puesta a tierra.' });
  } else if (primero > 0) {
    const sano = orden[primero - 1]; const malo = orden[primero];
    pistas.push({ clave: 'neutroTramo', titulo: `Neutro: el daño estaría entre ${nombre(sano.p)} y ${nombre(malo.p)}`, texto: `${cap(nombre(sano.p))} (a ${f(sano.dist, 0)} m) tiene las fases parejas y ${nombre(malo.p)} (a ${f(malo.dist, 0)} m) en espejo.`, revisar: `Revisar la continuidad y los empalmes del neutro entre ${nombre(sano.p)} y ${nombre(malo.p)}.` });
  }
  return { avisos, pistas };
}
