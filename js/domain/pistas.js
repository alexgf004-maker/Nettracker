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
};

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
