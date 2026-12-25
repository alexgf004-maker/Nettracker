// Logo de la app ("El ciclo del caso", elegido por el equipo): los seis pasos del caso (instalar, medir, analizar, memo,
// corregir y cerrar) forman la C y por la abertura sale la onda, que empieza alterada y termina dentro del límite.
// El dibujo completo lleva el ícono de cada paso; el chico (menos de 56 px) va sin íconos y con trazos más gruesos, y el
// mínimo (pestaña del navegador) solo con la C y la onda. Los archivos de icons/ salen de aquí: node tools/gen-app-icons.js
const NAVY = '#0f1f3d', NAVY2 = '#16294f', AZUL = '#60a5fa', BLANCO = '#fff';
const TONOS = ['#2c4a80', '#3b5b94', '#4a78c4', AZUL, '#b5d0fb', '#fbbf24'];
const TONOS_CHICO = ['#3d619f', '#466db1', '#5085d6', AZUL, '#b5d0fb', '#fbbf24']; // de lejos, los primeros se perdían contra el fondo
// Ícono de línea de cada paso (Lucide, licencia ISC), de la misma familia que los de la app
const PASOS = [
  '<path d="M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z"/>',
  '<path d="m12 14 4-4M3.34 19a10 10 0 1 1 17.32 0"/>',
  '<path d="M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3"/>',
  '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8"/>',
  '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"/>',
  '<path d="M20 6 9 17l-5-5"/>',
];
const n = x => +x.toFixed(1);
const punto = (r, grados) => { const t = grados * Math.PI / 180; return `${n(256 + r * Math.cos(t))} ${n(256 + r * Math.sin(t))}`; };

// Pedazo del anillo entre dos ángulos, con las esquinas redondas (q) y la misma separación (h) por dentro y por fuera
function tramo(r0, r1, a, b, h, q, color) {
  const R0 = r0 + q, R1 = r1 - q; const margen = r => Math.asin((q + h / 2) / r) * 180 / Math.PI; const m0 = margen(R0), m1 = margen(R1);
  return `<path d="M${punto(R1, a + m1)}A${R1} ${R1} 0 0 1 ${punto(R1, b - m1)}L${punto(R0, b - m0)}A${R0} ${R0} 0 0 0 ${punto(R0, a + m0)}Z" fill="${color}" stroke="${color}" stroke-width="${2 * q}"/>`;
}
// Onda por sus crestas y valles: la curva pasa horizontal por cada uno
const onda = P => `M${P[0].join(' ')}` + P.slice(1).map(([x, y], i) => { const [x0, y0] = P[i]; const d = (x - x0) * .46; return `C${n(x0 + (i && d))} ${y0} ${n(x - d)} ${y} ${x} ${y}`; }).join('');
const ONDA = [[150, 246], [172, 262], [196, 214], [222, 312], [250, 196], [278, 306], [308, 236], [340, 270], [372, 238], [406, 272], [440, 240], [474, 272], [508, 240], [542, 272], [576, 242]];

const ABERTURA = 44; // grados a cada lado de la salida de la onda
const PASO = (360 - 2 * ABERTURA) / 6;
const anillo = (tonos, radio, grueso, h, q) => tonos.map((c, i) => tramo(radio - grueso / 2, radio + grueso / 2, -ABERTURA - PASO * (i + 1), -ABERTURA - PASO * i, h, q, c)).join('');
const limites = (x, y1, y2, grueso, guion) => `<path d="M${x} ${y1}H602M${x} ${y2}H602" stroke="${AZUL}" stroke-width="${grueso}" stroke-dasharray="${guion}" stroke-linecap="butt"/>`;
const trazo = (P, grueso) => `<path d="${onda(P)}" stroke="${BLANCO}" stroke-width="${grueso}"/>`;
const fondo = `<circle cx="256" cy="256" r="236" fill="${NAVY2}"/>`;

const DIBUJOS = {
  completo: () => fondo + anillo(TONOS, 174, 88, 11, 13) + PASOS.map((d, i) => { const [x, y] = punto(174, -ABERTURA - PASO * (i + .5)).split(' '); return `<g transform="translate(${n(x - 27.6)} ${n(y - 27.6)}) scale(2.3)" stroke="${i < 3 ? BLANCO : NAVY}" stroke-width="2.4">${d}</g>`; }).join('') + limites(300, 204, 308, 7, '17 11') + trazo(ONDA, 20),
  chico: () => fondo + anillo(TONOS_CHICO, 178, 76, 16, 12) + limites(346, 194, 318, 11, '24 16') + trazo([[150, 248], [178, 268], [208, 200], [242, 318], [278, 188], [314, 306], [350, 232], [390, 276], [430, 236], [470, 276], [510, 236], [550, 276]], 28),
  minimo: () => anillo(TONOS_CHICO, 186, 92, 20, 10) + trazo([[162, 256], [206, 190], [262, 330], [318, 206], [374, 290], [430, 226], [486, 284], [542, 226]], 42),
};
// esquinas: radio del cuadro (0 = a sangre, para donde el sistema o la hoja de estilos hace el recorte); escala: dibujo más
// chico dentro del mismo cuadro (íconos que Android recorta en círculo)
export function logo(cual = 'completo', { esquinas = 0, escala = 1 } = {}) {
  const d = DIBUJOS[cual](); const m = n(256 * (1 - escala));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="512" height="512"${esquinas ? ` rx="${esquinas}"` : ''} fill="${NAVY}"/>${escala === 1 ? d : `<g transform="translate(${m} ${m}) scale(${escala})">${d}</g>`}</svg>`;
}
export const LOGO = logo('completo');
export const LOGO_CHICO = logo('chico');
