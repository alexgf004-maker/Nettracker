// Práctica (pedido del encargado: primero aprender a calcular a mano y luego usar la app para agilizar): lecciones con
// ejercicios inventados que se revisan con las mismas funciones que usa la app. Cada ejercicio sale de un número (su
// código): con el mismo código, todos resuelven lo mismo y se puede practicar en grupo. Funciones puras.
import { DIAGNOSTICOS, NOMINAL_BT, PARAMETROS_ESTUDIO } from './estudio-bt.js';
import { DIAS_RETIRO_RECLAMO } from './expedientes.js';
import { DIAS_SOLUCION_FT } from './ft.js';
import { corrienteMaxTrafo, LIMITE_INVALIDO, resumenTension, TIPOS_RED, UMBRAL_FT } from './reclamo.js';
import { PLACAS_TAP, POSICIONES } from './tap.js';
import { DIAS_INFORME_RECLAMO, DIAS_INSPECCION_RECLAMO, sumarDias } from './trabajo.js';

// Números al azar que se repiten con la misma semilla
export function azar(semilla) {
  let a = (Number(semilla) || 1) >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { r, entero: (x, y) => x + Math.floor(r() * (y - x + 1)), decimal: (x, y, d = 1) => Number((x + r() * (y - x)).toFixed(d)), uno: l => l[Math.floor(r() * l.length)], revuelto: l => l.map(x => [r(), x]).sort((p, q) => p[0] - q[0]).map(x => x[1]) };
}
export const codigoNuevo = () => 1000 + Math.floor(Math.random() * 9000);

const n1 = (v, d = 1) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v, d = 2) => `${n1(v * 100, d)} %`;
const dma = f => f.split('-').reverse().join('/');
const DTFT = [['DT', 'Dentro de tolerancia (DT)'], ['FT', 'Fuera de tolerancia (FT)']];
const SINO = [['si', 'Sí'], ['no', 'No']];
const limites = (nominal, tol) => ({ sup: nominal * (1 + tol), inf: nominal * (1 - tol), inv: nominal * LIMITE_INVALIDO });
const tolTxt = tol => `${Math.round(tol * 100)} %`;
const UMB = `${Math.round(UMBRAL_FT * 100)} %`;

// Un registro de dos fases: estado 'd' dentro, 'f' fuera, 'i' inválido, con las mismas reglas de la app
export function estadoRegistro(u, nominal, tol) {
  const l = limites(nominal, tol);
  if (u.some(x => x < l.inv)) return 'i';
  return u.some(x => x > l.sup || x < l.inf) ? 'f' : 'd';
}
// Tabla corta de registros con los casos que suelen confundir: una sola fase fuera, casi en el límite, una fase caída
function tabla(z, n, tol, { fuera, malos }) {
  const l = limites(NOMINAL_BT, tol); const bien = () => z.decimal(l.inf + 1.5, l.sup - 2.5); const filas = [];
  for (let i = 0; i < fuera; i++) { const mal = z.r() < 0.72 ? z.decimal(l.inf - 6, l.inf - 0.2) : z.decimal(l.sup + 0.2, l.sup + 4); filas.push(z.r() < 0.6 ? z.revuelto([mal, bien()]) : mal < 120 ? [mal, z.decimal(l.inf - 5, l.inf - 0.3)] : [mal, bien()]); }
  for (let i = 0; i < malos; i++) filas.push(z.revuelto([z.r() < 0.5 ? 0 : z.decimal(20, l.inv - 1), bien()]));
  filas.push([Number((l.inf + 0.1).toFixed(1)), bien()]);
  while (filas.length < n) filas.push([bien(), bien()]);
  return z.revuelto(filas).map((u, i) => ({ n: i + 1, hora: `${String(Math.floor((i * 10 + 480) / 60)).padStart(2, '0')}:${String((i * 10) % 60).padStart(2, '0')}`, u }));
}
const contar = (filas, tol) => filas.reduce((o, f) => { o[estadoRegistro(f.u, NOMINAL_BT, tol)]++; return o; }, { d: 0, f: 0, i: 0 });

// ── Lecciones ── ejercicio(z) → { datos: [[nombre, valor]], filas?, pide: [{ k, label, unidad, tipo, ok, tol, opciones, pista }], pasos }
// tipo: 'num' (ok con su tolerancia), 'op' (una opción), 'fecha' o 'filas' (clasificar cada registro)
export const LECCIONES = [
  {
    k: 'limites', titulo: 'Límites de tolerancia', corto: 'Entre qué voltajes se cumple',
    explica: ['Todo parte del voltaje <b>nominal</b>: el que debería tener el usuario. En baja tensión, la app evalúa siempre con <b>120 V</b>.', 'La <b>tolerancia</b> depende de la red y de si es urbano o rural: en BT, 7 % urbano y 8 % rural; en MT, 6 % urbano y 7 % rural.', 'Límite de arriba = nominal × (1 + tolerancia). Límite de abajo = nominal × (1 − tolerancia).'],
    ejemplo: 'BT urbano: 120 × 1.07 = 128.4 V y 120 × 0.93 = 111.6 V.',
    ejercicio(z) {
      const [red, nominal] = z.uno([['urbano_bt', 120], ['rural_bt', 120], ['urbano_mt', 7620], ['rural_mt', 7620], ['urbano_mt', 13200], ['rural_mt', 13200]]);
      const { label, tol } = TIPOS_RED[red]; const l = limites(nominal, tol); const d = nominal > 1000 ? 1 : 0.06;
      return { datos: [['Red', label], ['Nominal', `${n1(nominal, 0)} V`]], pide: [{ k: 'sup', label: 'Límite de arriba', unidad: 'V', tipo: 'num', ok: l.sup, tol: d, pista: `Suma el ${tolTxt(tol)} al nominal: multiplica por ${(1 + tol).toFixed(2)}.` }, { k: 'inf', label: 'Límite de abajo', unidad: 'V', tipo: 'num', ok: l.inf, tol: d, pista: `Resta el ${tolTxt(tol)} al nominal: multiplica por ${(1 - tol).toFixed(2)}.` }],
        pasos: [`La tolerancia de ${label} es ${tolTxt(tol)}.`, `Arriba: ${n1(nominal, 0)} × ${(1 + tol).toFixed(2)} = ${n1(l.sup)} V.`, `Abajo: ${n1(nominal, 0)} × ${(1 - tol).toFixed(2)} = ${n1(l.inf)} V.`] };
    },
  },
  {
    k: 'registros', titulo: 'Leer los registros', corto: 'Cuál está dentro, fuera o no vale',
    explica: ['La medición es una lista de registros, uno cada 10 o 15 minutos, con el voltaje <b>promedio</b> de cada fase.', '<b>Fuera:</b> basta con que <b>una</b> fase pase del límite de arriba o baje del de abajo.', `<b>Inválido:</b> si una fase está bajo el ${LIMITE_INVALIDO * 100} % del nominal (84 V en BT), el registro no vale. Fue un corte o una fase caída, no un mal voltaje, y no se cuenta.`, 'El inválido se revisa primero: aunque la otra fase esté bien, ese registro sale de la cuenta.'],
    ejemplo: 'BT urbano, 118.2 V y 110.9 V: la segunda fase está bajo 111.6 V, el registro está fuera.',
    ejercicio(z) {
      const red = z.uno(['urbano_bt', 'rural_bt']); const { label, tol } = TIPOS_RED[red]; const l = limites(NOMINAL_BT, tol); const filas = tabla(z, 10, tol, { fuera: z.entero(2, 4), malos: z.entero(1, 2) });
      return { datos: [['Red', label], ['Nominal', '120 V']], filas, pide: [{ k: 'filas', tipo: 'filas', label: 'Clasifica cada registro', ok: filas.map(f => estadoRegistro(f.u, NOMINAL_BT, tol)), pista: `Los límites son ${n1(l.inf)} y ${n1(l.sup)} V, y bajo ${n1(l.inv, 0)} V el registro no vale.` }],
        pasos: [`Límites: ${n1(l.inf)} a ${n1(l.sup)} V. No vale bajo ${n1(l.inv, 0)} V.`, ...filas.filter(f => estadoRegistro(f.u, NOMINAL_BT, tol) !== 'd').map(f => `Registro ${f.n} (${f.u.map(x => n1(x)).join(' y ')} V): ${estadoRegistro(f.u, NOMINAL_BT, tol) === 'i' ? 'inválido' : 'fuera'}.`), 'Los demás están dentro.'] };
    },
  },
  {
    k: 'febnoper', titulo: 'El FebNoPer', corto: 'Qué parte del tiempo estuvo mal',
    explica: ['El FebNoPer es la parte de los registros válidos que quedó <b>fuera</b> de tolerancia.', 'Primero se quitan los inválidos: válidos = total − inválidos.', 'Después se cuentan los que están fuera.', '<b>FebNoPer = fuera ÷ válidos × 100</b>.', `Si pasa de <b>${UMB}</b>, el caso es FT. Con ${UMB} exacto todavía es DT.`],
    ejemplo: '20 registros, 1 inválido y 2 fuera: 2 ÷ 19 = 10.53 %, FT.',
    ejercicio(z) {
      const red = z.uno(['urbano_bt', 'rural_bt']); const { label, tol } = TIPOS_RED[red]; const l = limites(NOMINAL_BT, tol); const filas = tabla(z, 20, tol, { fuera: z.uno([0, 1, 1, 2, 3, 5]), malos: z.uno([0, 0, 1, 2]) });
      const c = contar(filas, tol); const v = filas.length - c.i; const feb = c.f / v;
      return { datos: [['Red', label], ['Nominal', '120 V'], ['Registros', filas.length]], filas, pide: [{ k: 'validos', label: 'Registros válidos', tipo: 'num', ok: v, tol: 0, pista: `Quita los que tienen una fase bajo ${n1(l.inv, 0)} V.` }, { k: 'fuera', label: 'Registros fuera', tipo: 'num', ok: c.f, tol: 0, pista: `Cuenta los que tienen alguna fase bajo ${n1(l.inf)} o sobre ${n1(l.sup)} V.` },
        { k: 'feb', label: 'FebNoPer', unidad: '%', tipo: 'num', ok: feb * 100, tol: 0.06, pista: 'Divide los de fuera entre los válidos (no entre el total) y multiplica por 100.' }, { k: 'dtft', label: 'Resultado', tipo: 'op', opciones: DTFT, ok: feb > UMBRAL_FT ? 'FT' : 'DT', pista: `FT solo si el FebNoPer pasa de ${UMB}.` }],
      pasos: [`Límites: ${n1(l.inf)} a ${n1(l.sup)} V. No vale bajo ${n1(l.inv, 0)} V.`, `Válidos: ${filas.length} − ${c.i} = ${v}.`, `Fuera: ${c.f}${c.f ? ` (${c.f === 1 ? 'registro' : 'registros'} ${filas.filter(f => estadoRegistro(f.u, NOMINAL_BT, tol) === 'f').map(f => f.n).join(', ')})` : ''}.`, `FebNoPer: ${c.f} ÷ ${v} = ${pct(feb)}.`, feb > UMBRAL_FT ? `Pasa de ${UMB}: FT.` : `No pasa de ${UMB}: DT.`] };
    },
  },
  {
    k: 'semana', titulo: 'Una semana completa', corto: 'Cuántos registros son y cuánto pesan',
    explica: ['Una medición dura unos 7 días. Un día tiene 1,440 minutos.', 'Registros esperados = días × 1,440 ÷ intervalo. Con 10 minutos son 144 por día; con 15, 96.', `Con eso se ve cuánto tiempo mal cabe en el ${UMB}: en una semana de registros cada 10 minutos, unos 50 registros, poco más de 8 horas.`],
    ejemplo: '7 días cada 15 minutos: 7 × 96 = 672 registros.',
    ejercicio(z) {
      const dias = z.entero(6, 9); const paso = z.uno([10, 15]); const total = (dias * 1440) / paso; const inv = z.uno([0, z.entero(2, 40)]); const v = total - inv; const f = Math.round(v * z.uno([z.decimal(0.001, 0.045, 4), z.decimal(0.052, 0.25, 4)])); const feb = f / v; const horas = (f * paso) / 60;
      return { datos: [['Días medidos', dias], ['Un registro cada', `${paso} min`], ['Inválidos', inv], ['Fuera de tolerancia', f]], pide: [{ k: 'total', label: 'Registros en total', tipo: 'num', ok: total, tol: 0, pista: `En un día hay 1,440 ÷ ${paso} registros.` }, { k: 'feb', label: 'FebNoPer', unidad: '%', tipo: 'num', ok: feb * 100, tol: 0.06, pista: 'Primero resta los inválidos al total.' }, { k: 'horas', label: 'Horas fuera de tolerancia', unidad: 'h', tipo: 'num', ok: horas, tol: 0.06, pista: `Cada registro son ${paso} minutos: multiplica y divide entre 60.` }, { k: 'dtft', label: 'Resultado', tipo: 'op', opciones: DTFT, ok: feb > UMBRAL_FT ? 'FT' : 'DT', pista: `FT solo si pasa de ${UMB}.` }],
        pasos: [`Por día: 1,440 ÷ ${paso} = ${1440 / paso}. En ${dias} días: ${n1(total, 0)}.`, `Válidos: ${n1(total, 0)} − ${inv} = ${n1(v, 0)}.`, `FebNoPer: ${f} ÷ ${n1(v, 0)} = ${pct(feb)}.`, `Horas fuera: ${f} × ${paso} ÷ 60 = ${n1(horas)} h.`, feb > UMBRAL_FT ? 'FT.' : 'DT.'] };
    },
  },
  {
    k: 'carga', titulo: 'Carga del transformador', corto: 'Si el transformador da abasto',
    explica: ['<b>Cargabilidad = demanda máxima ÷ capacidad × 100</b>. La capacidad son los kVA de la placa.', '<b>Corriente nominal</b> de un transformador monofásico = kVA × 1,000 ÷ voltaje entre líneas (240 V).', `Se recomienda repotenciar si la carga pasa del 100 %. El tamaño nuevo es el primero de la lista que deja la carga en ${PARAMETROS_ESTUDIO.objetivo * 100} % o menos: ${PARAMETROS_ESTUDIO.tamanos.join(', ')} kVA.`],
    ejemplo: '25 kVA con 28 kVA de demanda: 112 %. Con 37.5 kVA quedaría en 74.7 %.',
    ejercicio(z) {
      const kva = z.uno([15, 25, 37.5, 50, 75]); const dem = z.decimal(kva * 0.55, kva * 1.45, 1); const carga = dem / kva; const i = corrienteMaxTrafo(kva, 240, 2); const pasa = carga > 1; const nuevo = pasa ? PARAMETROS_ESTUDIO.tamanos.find(t => t > kva && dem / t <= PARAMETROS_ESTUDIO.objetivo) : null;
      return { datos: [['Placa', `${kva} kVA`], ['Voltaje entre líneas', '240 V'], ['Demanda máxima', `${n1(dem)} kVA`]], pide: [{ k: 'carga', label: 'Cargabilidad', unidad: '%', tipo: 'num', ok: carga * 100, tol: 0.6, pista: 'Demanda entre capacidad, por 100.' }, { k: 'i', label: 'Corriente nominal', unidad: 'A', tipo: 'num', ok: i, tol: 0.6, pista: 'kVA × 1,000 ÷ 240.' }, { k: 'nuevo', label: 'Tamaño que recomendarías', tipo: 'op', opciones: [['no', 'No hace falta'], ...PARAMETROS_ESTUDIO.tamanos.map(t => [String(t), `${t} kVA`])], ok: nuevo ? String(nuevo) : 'no', pista: 'Solo si pasa del 100 %. Prueba los tamaños de la lista hasta quedar en 80 % o menos.' }],
        pasos: [`Carga: ${n1(dem)} ÷ ${kva} = ${pct(carga, 1)}.`, `Corriente nominal: ${kva} × 1,000 ÷ 240 = ${n1(i)} A.`, pasa ? `Pasa del 100 %. Con ${nuevo} kVA queda en ${pct(dem / nuevo, 1)}.` : 'No pasa del 100 %: no hace falta cambiarlo.'] };
    },
  },
  {
    k: 'desbalance', titulo: 'Desbalance', corto: 'Una fase con más carga que la otra',
    explica: ['Si una fase lleva mucha más corriente que la otra, su voltaje cae más.', 'Desbalance = corriente de la fase más cargada − corriente de la menos cargada.', 'Para emparejarlas se traslada <b>la mitad</b> de esa diferencia.'],
    ejemplo: '110 A y 84 A: hay 26 A de diferencia, se trasladan 13 A.',
    ejercicio(z) {
      const a = z.entero(60, 180); const b = Math.max(15, a - z.entero(12, 70)); const alta = z.uno(['1', '2']); const baja = alta === '1' ? '2' : '1'; const I = { [alta]: a, [baja]: b };
      return { datos: [['Fase 1, máxima', `${I[1]} A`], ['Fase 2, máxima', `${I[2]} A`]], pide: [{ k: 'dif', label: 'Diferencia', unidad: 'A', tipo: 'num', ok: a - b, tol: 0.05, pista: 'Resta la menor de la mayor.' }, { k: 'mover', label: 'Corriente a trasladar', unidad: 'A', tipo: 'num', ok: (a - b) / 2, tol: 0.05, pista: 'La mitad: si mueves toda la diferencia, queda al revés.' }, { k: 'de', label: 'Se traslada', tipo: 'op', opciones: [['1', 'De la fase 1 a la 2'], ['2', 'De la fase 2 a la 1']], ok: alta, pista: 'Sale de la más cargada.' }],
        pasos: [`Diferencia: ${a} − ${b} = ${a - b} A.`, `A trasladar: ${a - b} ÷ 2 = ${n1((a - b) / 2)} A, de la fase ${alta} a la ${baja}.`, `Quedan las dos con ${n1((a + b) / 2)} A.`] };
    },
  },
  {
    k: 'tap', titulo: 'Cambio de TAP', corto: 'Subir o bajar el voltaje del transformador',
    explica: ['Cada posición del TAP tiene una <b>tensión de placa</b>. La posición 1 es la mayor, y la que da menos voltaje al usuario.', 'Voltaje nuevo = voltaje medido × placa actual ÷ placa nueva.', 'Subir de posición (de 3 a 4) sube el voltaje para <b>todos</b> los que alimenta el transformador: hay que revisar que nadie se pase del límite.'],
    ejemplo: 'De la 3 (7,620 V) a la 4 (7,430 V): sube 2.56 %. Con 110 V se llega a 112.8 V.',
    ejercicio(z) {
      const red = z.uno(['13.2kv', '23kv']); const placas = PLACAS_TAP[red].v; const de = z.entero(2, 4); const a = z.uno([1, 2, 3, 4, 5].filter(x => x !== de)); const f = placas[de - 1] / placas[a - 1]; const u = z.decimal(104, 132); const nueva = u * f; const l = limites(NOMINAL_BT, TIPOS_RED.urbano_bt.tol); const dentro = nueva >= l.inf && nueva <= l.sup;
      return { datos: [['Red', PLACAS_TAP[red].nombre], ...POSICIONES.map((p, i) => [`Placa ${p}`, `${n1(placas[i], 0)} V`]), ['Posición actual', de], ['Posición nueva', a], ['Voltaje medido', `${n1(u)} V, BT urbano`]], pide: [{ k: 'cambio', label: 'Cambio, con signo', unidad: '%', tipo: 'num', ok: (f - 1) * 100, tol: 0.06, pista: 'Placa actual ÷ placa nueva, menos 1, por 100. Si baja, es negativo.' }, { k: 'nueva', label: 'Voltaje nuevo', unidad: 'V', tipo: 'num', ok: nueva, tol: 0.15, pista: 'Multiplica el voltaje medido por placa actual ÷ placa nueva.' }, { k: 'dentro', label: '¿Queda dentro de tolerancia?', tipo: 'op', opciones: SINO, ok: dentro ? 'si' : 'no', pista: `Los límites son ${n1(l.inf)} y ${n1(l.sup)} V.` }],
        pasos: [`Factor: ${n1(placas[de - 1], 0)} ÷ ${n1(placas[a - 1], 0)} = ${f.toFixed(4)}.`, `Cambio: ${f > 1 ? '+' : '−'}${n1(Math.abs(f - 1) * 100, 2)} %.`, `Voltaje nuevo: ${n1(u)} × ${f.toFixed(4)} = ${n1(nueva)} V.`, `${dentro ? 'Queda' : 'No queda'} entre ${n1(l.inf)} y ${n1(l.sup)} V.`] };
    },
  },
  {
    k: 'problema', titulo: 'Dónde está el problema', corto: 'Comparar al usuario con el transformador',
    explica: ['Se mide al usuario y al transformador <b>al mismo tiempo</b> y se comparan.', 'El transformador está bien y el usuario mal: la caída está en la <b>red de baja</b> o en la carga del usuario.', 'El transformador alto y el usuario bajo: es la <b>distribución de la carga</b>. El TAP solo no lo resuelve, porque subirlo empeora al transformador.', 'El transformador mal: se empieza por el <b>TAP</b>.'],
    ejemplo: 'Transformador en 119 V (DT) y usuario en 109 V (FT): la caída está en el camino, en la red de baja.',
    ejercicio(z) {
      const caso = z.uno(['red_bt', 'distribucion', 'tap']); const t = { red_bt: z.decimal(115, 122), distribucion: z.decimal(129, 133), tap: z.decimal(104, 110) }[caso]; const u = { red_bt: z.decimal(104, 110.5), distribucion: z.decimal(103, 110), tap: t - z.decimal(0.5, 3) }[caso]; const feb = x => (x > 128.4 || x < 111.6 ? z.decimal(9, 60, 2) : z.decimal(0, 3.9, 2)); const fT = feb(t); const fU = feb(u);
      return { datos: [['Transformador, promedio', `${n1(t)} V`], ['Transformador, FebNoPer', `${n1(fT, 2)} %`], ['Usuario, promedio', `${n1(u)} V`], ['Usuario, FebNoPer', `${n1(fU, 2)} %`], ['Red', 'BT urbano']], pide: [{ k: 'caida', label: 'Caída entre los dos', unidad: 'V', tipo: 'num', ok: t - u, tol: 0.06, pista: 'Resta el voltaje del usuario al del transformador.' }, { k: 't', label: 'El transformador está', tipo: 'op', opciones: DTFT, ok: fT > 5 ? 'FT' : 'DT', pista: `Mira si su FebNoPer pasa de ${UMB}.` }, { k: 'donde', label: 'Dónde está el problema', tipo: 'op', opciones: [['red_bt', 'Red de baja o carga del usuario'], ['distribucion', 'Distribución de la carga'], ['tap', 'Transformador, se empieza por el TAP']], ok: caso, pista: 'Fíjate si el transformador está bien, alto o bajo.' }],
        pasos: [`Caída: ${n1(t)} − ${n1(u)} = ${n1(t - u)} V.`, `El transformador está ${fT > 5 ? 'FT' : 'DT'} y el usuario ${fU > 5 ? 'FT' : 'DT'}.`, DIAGNOSTICOS[caso]] };
    },
  },
  {
    k: 'plazos', titulo: 'Plazos de un reclamo', corto: 'Qué sigue y para cuándo',
    explica: [`El equipo se retira normalmente a los <b>${DIAS_RETIRO_RECLAMO} días</b> de instalado.`, `La <b>inspección</b> se hace a más tardar ${DIAS_INSPECCION_RECLAMO} días después del retiro, cuando ya se sabe si salió DT o FT.`, `El <b>informe</b> se entrega a más tardar ${DIAS_INFORME_RECLAMO} días después de la inspección: de la visita salen las fotos y las soluciones.`, `Si salió FT hay <b>${DIAS_SOLUCION_FT} días</b> desde la <b>instalación</b> para dejarlo resuelto.`],
    ejemplo: 'Retirado el 10/03: la inspección es a más tardar el 19/03. Si se hizo el 15/03, el informe vence el 25/03.',
    ejercicio(z) {
      const ini = `2026-${String(z.entero(1, 9)).padStart(2, '0')}-${String(z.entero(1, 28)).padStart(2, '0')}`; const ret = sumarDias(ini, DIAS_RETIRO_RECLAMO + z.entero(0, 3)); const insp = sumarDias(ret, z.entero(2, DIAS_INSPECCION_RECLAMO));
      const r = { insp: sumarDias(ret, DIAS_INSPECCION_RECLAMO), inf: sumarDias(insp, DIAS_INFORME_RECLAMO), ft: sumarDias(ini, DIAS_SOLUCION_FT) };
      return { datos: [['Instalado', dma(ini)], ['Retirado', dma(ret)], ['Inspección hecha', dma(insp)], ['Resultado', 'FT']], pide: [{ k: 'insp', label: 'La inspección vencía el', tipo: 'fecha', ok: r.insp, pista: `${DIAS_INSPECCION_RECLAMO} días después del retiro.` }, { k: 'inf', label: 'El informe vence el', tipo: 'fecha', ok: r.inf, pista: `${DIAS_INFORME_RECLAMO} días después de la inspección, no del retiro.` }, { k: 'ft', label: 'El caso FT vence el', tipo: 'fecha', ok: r.ft, pista: `${DIAS_SOLUCION_FT} días desde la instalación.` }],
        pasos: [`Inspección: ${dma(ret)} más ${DIAS_INSPECCION_RECLAMO} días = ${dma(r.insp)}.`, `Informe: ${dma(insp)} más ${DIAS_INFORME_RECLAMO} días = ${dma(r.inf)}.`, `Caso FT: ${dma(ini)} más ${DIAS_SOLUCION_FT} días = ${dma(r.ft)}.`] };
    },
  },
  {
    k: 'caso', titulo: 'Caso completo', corto: 'Una medición entera en Excel', necesarios: 1,
    explica: ['Es lo mismo que harías con un caso real: descarga la medición inventada, haz la cuenta en Excel y escribe tus resultados.', 'Sugerencia: una columna que diga si el registro vale, otra que diga si está fuera y al final <b>CONTAR.SI</b> en cada una.', 'La app revisa tus números con el mismo cálculo que usa en los casos de verdad.'],
    ejemplo: '',
    ejercicio(z) { const m = medicionInventada(z); const r = resumenTension(m.U, 2, NOMINAL_BT, m.tol); const l = limites(NOMINAL_BT, m.tol);
      const valido = i => m.U[1].v[i] >= l.inv && m.U[2].v[i] >= l.inv; const prom = p => { const v = m.U[p].v.filter((_, i) => valido(i)); return v.reduce((s, x) => s + x, 0) / v.length; };
      return { medicion: m, datos: [['Red', TIPOS_RED[m.red].label], ['Nominal', '120 V'], ['Instalación', 'Bifásica'], ['Registros', m.fechas.length]], pide: [{ k: 'inv', label: 'Registros inválidos', tipo: 'num', ok: r.invalidos, tol: 0, pista: `Alguna fase bajo ${n1(l.inv, 0)} V.` }, { k: 'fuera', label: 'Registros fuera', tipo: 'num', ok: r.ft, tol: 0, pista: `De los válidos, alguna fase bajo ${n1(l.inf)} o sobre ${n1(l.sup)} V.` }, { k: 'feb', label: 'FebNoPer', unidad: '%', tipo: 'num', ok: r.febNoPer * 100, tol: 0.06, pista: 'Fuera ÷ válidos × 100.' }, { k: 'prom', label: 'Voltaje promedio de la fase 1', unidad: 'V', tipo: 'num', ok: prom(1), tol: 0.15, pista: 'Promedia solo los registros válidos.' }, { k: 'dtft', label: 'Resultado', tipo: 'op', opciones: DTFT, ok: r.febNoPer > UMBRAL_FT ? 'FT' : 'DT', pista: `FT solo si pasa de ${UMB}.` }],
        pasos: [`Límites: ${n1(l.inf)} a ${n1(l.sup)} V. No vale bajo ${n1(l.inv, 0)} V.`, `Válidos: ${n1(r.total, 0)} − ${r.invalidos} = ${n1(r.validos, 0)}.`, `Fuera: ${r.ft}.`, `FebNoPer: ${r.ft} ÷ ${n1(r.validos, 0)} = ${pct(r.febNoPer)}.`, `Promedio de la fase 1: ${n1(prom(1))} V.`, r.febNoPer > UMBRAL_FT ? 'FT.' : 'DT.'] }; },
  },
];
export const NECESARIOS = 3; // ejercicios buenos seguidos para aprobar una lección
export const leccionDe = k => LECCIONES.find(l => l.k === k) || null;
export const necesariosDe = l => l.necesarios || NECESARIOS;
export const ejercicioDe = (k, codigo) => { const i = LECCIONES.findIndex(l => l.k === k); return i < 0 ? null : LECCIONES[i].ejercicio(azar(Number(codigo) * 131 + i * 7919)); };

// Medición inventada de 7 días cada 10 minutos en dos fases: sube y baja con la hora, con un corte algunas veces
function medicionInventada(z) {
  const red = z.uno(['urbano_bt', 'rural_bt']); const tol = TIPOS_RED[red].tol; const base = z.decimal(114, 122); const caida = z.decimal(2, 9); const pico = z.entero(17, 20); const dif = z.decimal(-1.5, 1.5); const corte = z.r() < 0.6 ? z.entero(100, 900) : -1; const largo = z.entero(2, 9);
  const fechas = []; const U = { 1: { v: [] }, 2: { v: [] } }; const dos = n => String(n).padStart(2, '0'); const t0 = Date.UTC(2026, 2, z.entero(2, 20));
  for (let i = 0; i < 1008; i++) {
    const d = new Date(t0 + i * 600000); const h = d.getUTCHours() + d.getUTCMinutes() / 60; const c = Math.max(0, 1 - Math.abs(h - pico) / 4);
    fechas.push(`${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:00`);
    const u = base - caida * c + (z.r() - 0.5) * 2.4; const cae = i >= corte && i < corte + largo && corte >= 0;
    U[1].v.push(cae ? 0 : Number(u.toFixed(1))); U[2].v.push(cae && largo % 2 ? 0 : Number((u + dif + (z.r() - 0.5)).toFixed(1)));
  }
  return { red, tol, fechas, U };
}

// ── Revisar ── lo escrito: coma o punto decimal, con o sin separador de miles
export function numeroEscrito(t) {
  let s = String(t ?? '').trim().replace(/[%\sVAh]/gi, '').replace('−', '-'); if (!s) return null;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ''); else s = s.replace(',', '.');
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
// { bien, campos: { k: true | false | null (vacío) }, filas: [true|false|null] }
export function revisar(ej, resp = {}) {
  const campos = {}; let filas = null;
  ej.pide.forEach(p => {
    const v = resp[p.k];
    if (p.tipo === 'filas') { filas = p.ok.map((e, i) => (v?.[i] ? v[i] === e : null)); campos[p.k] = filas.some(x => x === null) ? null : filas.every(Boolean); return; }
    if (p.tipo === 'num') { const n = numeroEscrito(v); campos[p.k] = n === null ? null : Math.abs(n - p.ok) <= p.tol + 1e-9; return; }
    campos[p.k] = v ? v === p.ok : null;
  });
  return { bien: Object.values(campos).every(x => x === true), completo: Object.values(campos).every(x => x !== null), campos, filas };
}
// Cómo queda el avance de una lección al terminar un ejercicio. bien: sin ver la solución y en dos intentos o menos
export function avanzar(l, previo = {}, bien, fecha) {
  const seguidos = bien ? (previo.seguidos || 0) + 1 : 0;
  return { hechos: (previo.hechos || 0) + 1, buenos: (previo.buenos || 0) + (bien ? 1 : 0), seguidos, ultimo: fecha, ...(previo.aprobada || seguidos >= necesariosDe(l) ? { aprobada: previo.aprobada || fecha } : {}) };
}
export function resumenPractica(avance = {}) {
  const aprobadas = LECCIONES.filter(l => avance?.[l.k]?.aprobada).length; const hechos = LECCIONES.reduce((s, l) => s + (avance?.[l.k]?.hechos || 0), 0); const buenos = LECCIONES.reduce((s, l) => s + (avance?.[l.k]?.buenos || 0), 0);
  return { aprobadas, total: LECCIONES.length, hechos, buenos, ultimo: LECCIONES.map(l => avance?.[l.k]?.ultimo).filter(Boolean).sort().pop() || null, sigue: LECCIONES.find(l => !avance?.[l.k]?.aprobada) || null };
}
