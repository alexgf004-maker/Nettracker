// Dibujo de la entrada y del Inicio ("La línea", elegido por el equipo): de noche, una línea de distribución que se pierde en el horizonte, con sus
// tres fases, cortacircuito, transformador, luminaria y red de baja tensión. Es decorativo: no lleva datos.
// Se calcula una sola vez, en perspectiva real, sobre un cuadro de 1000 x 1000 con el primer poste en x = 0. La hoja de estilos
// lo escala al alto disponible y pone ese poste a la derecha; lo que sobra a los lados sigue dibujado (hasta -20000 a la izquierda, que en el Inicio va de lado a lado).
const ALTO_CAMARA = 1.7, FOCO = 1000, HORIZONTE = 830, LADO = 7.2; // metros, unidades del dibujo y metros de la cámara a la línea
const POSTES = [14.2, 30, 48, 68, 92, 122, 160, 210]; // distancia de cada poste a la cámara, en metros
const FASES = [-1.1, .35, 1.1], BAJA = [6.5, 6.85, 7.2]; // metros desde el eje del poste y altura de los hilos de baja tensión
const FUGA = -LADO * FOCO / POSTES[0];
const n1 = v => +v.toFixed(1);
// De noche: casi blanco cerca, azul apagado lejos (t de 0 a 1)
const tono = t => `rgb(${[[226, 58], [234, 80], [245, 118]].map(([a, b]) => Math.round(a + (b - a) * Math.max(0, t))).join()})`;
const punto = (x, y, z) => [n1(FUGA + x * FOCO / z), n1(HORIZONTE - (y - ALTO_CAMARA) * FOCO / z)];

// Hilo entre dos distancias, con su flecha (lo que cuelga a medio vano)
function hilo(x, y, z1, z2, flecha, grosor, t) {
  const p = Array.from({ length: 25 }, (_, i) => { const u = i / 24; return punto(x, y - flecha * 4 * u * (1 - u), z1 + (z2 - z1) * u).join(' '); });
  return `<path d="M${p.join('L')}" fill="none" stroke="${tono(t)}" stroke-width="${n1(grosor)}"/>`;
}

function poste(z, i) {
  const t = Math.min(.92, i * .17), c = tono(t), medio = tono(Math.min(.95, t + .17)), claro = tono(Math.min(.96, t + .42));
  const k = FOCO / z, [X, Y] = punto(LADO, 0, z); const x = a => n1(X + a * k), y = b => n1(Y - b * k);
  const raya = (a, b, a2, b2, g, color = c) => `<path d="M${x(a)} ${y(b)}L${x(a2)} ${y(b2)}" stroke="${color}" stroke-width="${n1(Math.max(.9, g * k))}"/>`;
  const caja = (a, b, ancho, alto, color = c, r = 0) => `<rect x="${x(a)}" y="${y(b + alto)}" width="${n1(ancho * k)}" height="${n1(alto * k)}" fill="${color}" rx="${n1(r * k)}"/>`;
  let s = `<path d="M${x(-.17)} ${y(0)}L${x(-.1)} ${y(10.6)}H${x(.1)}L${x(.17)} ${y(0)}z" fill="${c}"/><path d="M${x(.06)} ${y(0)}L${x(.035)} ${y(10.6)}H${x(.1)}L${x(.17)} ${y(0)}z" fill="${medio}"/>`;
  // Cruceta con sus tirantes y un aislador por fase
  s += caja(-1.3, 9.52, 2.6, .14) + caja(-1.3, 9.52, 2.6, .04, medio) + raya(-.75, 9.54, 0, 8.85, .05) + raya(.75, 9.54, 0, 8.85, .05);
  s += FASES.map(f => raya(f, 9.66, f, 9.8, .05) + caja(f - .1, 9.76, .2, .09, claro) + caja(f - .13, 9.84, .26, .05) + caja(f - .085, 9.88, .17, .1, claro) + caja(f - .11, 9.97, .22, .045) + caja(f - .05, 10, .1, .1, claro)).join('');
  // Bastidor de baja tensión
  s += caja(.12, 6.35, .08, 1, medio) + BAJA.map(b => caja(.16, b - .06, .15, .12, claro, .04)).join('');
  if (i < 3 || i % 2) { // cortacircuito, bajada y transformador con sus soportes, radiadores y salidas
    s += raya(-1.1, 9.5, -1.1, 9.16, .03) + caja(-1.17, 8.62, .12, .54, claro, .03) + raya(-1.17, 9.12, -1.32, 9.12, .05) + raya(-1.17, 8.68, -1.3, 8.68, .05) + raya(-1.33, 9.1, -1.29, 8.7, .045) + raya(-1.29, 8.68, -.62, 8.32, .03) + raya(-.62, 8.32, -.62, 8.05, .03);
    s += caja(-1.02, 6.62, .76, 1.12, c, .06) + caja(-1.02, 6.62, .2, 1.12, medio, .06) + caja(-1.06, 7.7, .84, .09, medio, .03) + caja(-1, 6.56, .72, .08, medio, .03) + [-.9, -.76, -.62, -.5].map(a => raya(a, 6.8, a, 7.5, .022, claro)).join('');
    s += caja(-.67, 7.78, .1, .28, claro, .03) + caja(-.7, 7.86, .16, .04) + caja(-.7, 7.96, .16, .04) + caja(-.26, 7.45, .16, .1) + caja(-.26, 6.8, .16, .1);
    s += `<path d="M${x(-.3)} ${y(7.25)}Q${x(-.02)} ${y(7.5)} ${x(.2)} ${y(7.2)}M${x(-.3)} ${y(7.05)}Q${x(-.05)} ${y(7)} ${x(.2)} ${y(6.85)}" stroke="${c}" stroke-width="${n1(Math.max(.8, .035 * k))}" fill="none"/>`;
  }
  // Luminaria, encendida
  return s + `<path d="M${x(-.05)} ${y(5.9)}Q${x(-.9)} ${y(6.25)} ${x(-1.7)} ${y(6.15)}" stroke="${c}" stroke-width="${n1(Math.max(.9, .06 * k))}" fill="none"/><path d="M${x(-1.62)} ${y(6.24)}h${n1(-.62 * k)}q${n1(-.1 * k)} ${n1(.2 * k)} ${n1(.1 * k)} ${n1(.2 * k)}h${n1(.46 * k)}z" fill="#fbbf24"/>`;
}

const cerro = (alto, color, fase, amplitud) => `<path d="M-20000 ${HORIZONTE + 2}V${HORIZONTE - alto}L${Array.from({ length: 121 }, (_, i) => { const px = -3000 + i * 50, u = px / 1000; return `${px} ${n1(HORIZONTE - alto - amplitud * (Math.sin(u * 4.3 + fase) * .5 + Math.sin(u * 9.6 + fase * 2) * .22 + Math.sin(u * 19 + fase) * .06))}`; }).join('L')}L3000 ${HORIZONTE + 2}z" fill="${color}"/>`;

let dibujo = '';
export function lineaDistribucion() {
  if (dibujo) return dibujo;
  // Volcán al fondo, cerros, suelo y camino hacia el punto de fuga
  let s = `<path d="M-130 ${HORIZONTE}Q90 780 175 655L200 636Q221 643 243 634L270 655Q360 780 620 805V${HORIZONTE + 2}H-130z" fill="#182c52"/>${cerro(45, '#1b3159', .4, 30)}${cerro(18, '#21396a', 2.6, 16)}`;
  s += `<rect x="-20000" y="${HORIZONTE}" width="24000" height="${1000 - HORIZONTE}" fill="#1a2f57"/><path d="M${n1(FUGA)} ${HORIZONTE}L30 1000H-1300z" fill="#243d6d"/>`;
  for (let i = POSTES.length - 1; i >= 0; i--) { // de atrás hacia adelante
    const z = POSTES[i], sig = POSTES[i + 1] || z * 1.4, t = Math.min(.92, i * .17), g = Math.max(.8, 2.7 - i * .4);
    s += FASES.map(f => hilo(LADO + f, 10.08, z, sig, .95, g, t + .05)).join('') + BAJA.map(b => hilo(LADO + .24, b, z, sig, .75, g * .85, t + .1)).join('') + poste(z, i);
  }
  // Los hilos que pasan sobre quien mira
  s += FASES.map(f => hilo(LADO + f, 10.08, POSTES[0], 3.1, .6, 2.7, 0)).join('') + BAJA.map(b => hilo(LADO + .24, b, POSTES[0], 3.1, .5, 2.4, .05)).join('');
  return (dibujo = `<svg class="entrada-linea" viewBox="0 0 1000 1000" aria-hidden="true" focusable="false">${s}</svg>`);
}
