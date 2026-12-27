// Logo de la app ("La onda sobre amarillo", elegido por el equipo): la tensión entra alterada por la izquierda y sale pareja
// por la derecha. Una sola línea azul marino sobre un cuadro amarillo entero, sin letras: el nombre va siempre al lado.
// Solo cambia el grosor de la línea. completo: desde 56 px. chico: encabezado y hoja de vida. minimo: pestaña del navegador.
// Los archivos de icons/ salen de aquí: node tools/gen-app-icons.js
const NAVY = '#0f1f3d', AMARILLO = '#fbbf24';
const GROSOR = { completo: 46, chico: 50, minimo: 60 };
// Seno amortiguado de dos ciclos, centrado en el cuadro de 512
const ONDA = 'M72 290.2C79.7 234 87.3 186 95 156.9 102.7 127.8 110.3 117.6 118 124.9 125.7 132.1 133.3 156.4 141 187.7 148.7 219 156.3 256.9 164 290.2 171.7 323.5 179.3 351.9 187 369.1 194.7 386.3 202.3 392.3 210 388.1 217.7 383.8 225.3 369.4 233 350.9 240.7 332.4 248.3 309.9 256 290.2 263.7 270.5 271.3 253.8 279 243.6 286.7 233.4 294.3 229.8 302 232.4 309.7 234.9 317.3 243.4 325 254.4 332.7 265.3 340.3 278.6 348 290.2 355.7 301.9 363.3 311.8 371 317.8 378.7 323.9 386.3 326 394 324.5 401.7 323 409.3 318 417 311.5 424.7 305 432.3 297.1 440 290.2';
// esquinas: radio del cuadro (0 = a sangre, para donde el sistema o la hoja de estilos hace el recorte); escala: la onda más
// chica dentro del mismo cuadro (íconos que Android recorta en círculo; el amarillo sigue hasta la orilla)
export function logo(cual = 'completo', { esquinas: r = 0, escala = 1 } = {}) {
  const m = +(256 * (1 - escala)).toFixed(1);
  const onda = `<path d="${ONDA}" fill="none" stroke="${NAVY}" stroke-width="${GROSOR[cual]}" stroke-linecap="round" stroke-linejoin="round"${escala === 1 ? '' : ` transform="translate(${m} ${m}) scale(${escala})"`}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512"${r ? ` rx="${r}"` : ''} fill="${AMARILLO}"/>${onda}</svg>`;
}
export const LOGO = logo('completo');
export const LOGO_CHICO = logo('chico');
