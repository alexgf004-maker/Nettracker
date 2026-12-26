// Logo de la app ("La onda", elegido por el equipo): la tensión entra alterada por la izquierda y sale corregida por la
// derecha; donde la onda cruza CPT cambia el color: blanco sobre azul marino arriba, azul marino sobre amarillo abajo.
// Son dos piezas sin recortes ni máscaras: lo blanco (las letras arriba de la onda) y lo amarillo (lo de abajo, con las
// letras en hueco), así no quedan orillas claras y sale igual en pantalla, impreso y en la pestaña.
// completo: desde 56 px. chico: letras más gruesas y juntas (encabezado, hoja de vida). minimo: onda plana, letras más
// separadas y en píxeles enteros (pestaña). Los archivos de icons/ salen de aquí: node tools/gen-app-icons.js
const NAVY = '#0f1f3d', AMARILLO = '#fbbf24', BLANCO = '#fff';
const DIBUJOS = {
  completo: {
    blanco: 'M93.9 221.9A41 45 0 0 1 149.6 224.2L195.3 207.5A89 89 0 0 0 124 167.1A89 89 0 0 0 49.8 202.1C57.2 202.4 64.5 204.5 71.9 208C79.2 211.4 86.5 216.3 93.9 221.9ZM215.3 281.3V167H277.6A58.7 58.7 0 0 1 322.8 188.3A58.7 58.7 0 0 1 335.3 236.7C325.3 237.5 315.3 239.5 305.3 242.7C295.3 245.9 285.3 250.3 275.3 255.2C265.3 260.1 255.3 265.5 245.3 270.2C235.3 275 225.3 279 215.3 281.3ZM388.7 242.3V211H345.1V167H480.4V211H436.7V252.5C428.7 251.2 420.7 249.5 412.7 247.8C404.7 246 396.7 244 388.7 242.3ZM263.3 211V240.5H277.6A14.7 14.7 0 0 0 292.3 225.7A14.7 14.7 0 0 0 277.6 211H263.3Z',
    amarillo: 'M-90 380V320C-80.7 316.5 -71.4 309.3 -62 299.8C-52.7 290.4 -43.4 278.8 -34.1 267C-24.8 255.3 -15.4 243.4 -6.1 233.4C3.2 223.3 12.5 215 21.9 209.6C31.2 204.2 40.5 201.7 49.8 202.1A89 89 0 0 0 69.4 328.8A89 89 0 0 0 195.3 304.5L149.6 287.8A41 45 0 0 1 90.6 286.6A41 45 0 0 1 93.9 221.9C104 229.6 114.1 238.7 124.2 247.2C134.3 255.8 144.5 263.9 154.6 270.1C164.7 276.2 174.8 280.4 184.9 282.3C195 284.2 205.1 283.7 215.3 281.3V345H263.3V284.5H277.6A58.7 58.7 0 0 0 335.3 236.7C344.2 236.1 353.1 236.5 362 237.5C370.9 238.6 379.8 240.3 388.7 242.3V345H436.7V252.5C447.8 254.3 458.8 255.4 469.8 255.8C480.8 256.3 491.8 256.1 502.8 255.7C513.9 255.3 524.9 254.9 535.9 254.9C546.9 254.9 557.9 254.9 568.9 254.9C580 254.9 591 254.9 602 254.9V380Z',
  },
  chico: {
    blanco: 'M95.9 223.4A40 45 0 0 1 151.7 224.2L201.5 205.3A93 93 0 0 0 125.5 163A93 93 0 0 0 47.7 202C55.7 202 63.8 204.1 71.8 207.9C79.8 211.7 87.9 217.2 95.9 223.4ZM217.7 280.7V163H279.1A61.4 61.4 0 0 1 326.6 185.5A61.4 61.4 0 0 1 339.3 236.5C329.1 236.9 319 238.6 308.9 241.6C298.7 244.5 288.6 248.8 278.5 253.6C268.4 258.5 258.2 263.9 248.1 268.9C238 273.8 227.8 278.1 217.7 280.7ZM388.1 242.1V211H347.6V163H481.5V211H441.1V253.1C432.2 251.8 423.4 250.1 414.6 248.2C405.7 246.2 396.9 244.1 388.1 242.1ZM270.7 211V237.8H279.1A13.4 13.4 0 0 0 292.5 224.4A13.4 13.4 0 0 0 279.1 211H270.7Z',
    amarillo: 'M-90 380V320C-80.8 316.6 -71.6 309.5 -62.5 300.3C-53.3 291 -44.1 279.6 -34.9 268.1C-25.7 256.5 -16.6 244.8 -7.4 234.7C1.8 224.7 11 216.3 20.2 210.6C29.4 205 38.5 202.1 47.7 202A93 93 0 0 0 71.1 332.9A93 93 0 0 0 201.5 306.7L151.7 287.8A40 45 0 0 1 94.8 287.4A40 45 0 0 1 95.9 223.4C106 231.3 116.2 240.5 126.3 249C136.5 257.6 146.6 265.5 156.8 271.4C166.9 277.3 177.1 281.2 187.3 282.7C197.4 284.2 207.6 283.3 217.7 280.7V349H270.7V285.8H279.1A61.4 61.4 0 0 0 339.3 236.5C347.4 236.2 355.5 236.7 363.7 237.7C371.8 238.8 379.9 240.4 388.1 242.1V349H441.1V253.1C451.8 254.7 462.5 255.6 473.3 256C484 256.3 494.7 256 505.4 255.6C516.2 255.2 526.9 254.9 537.6 254.9C548.4 254.9 559.1 254.9 569.8 254.9C580.5 254.9 591.3 254.9 602 254.9V380Z',
  },
  minimo: {
    blanco: 'M86.5 256A36 50 0 0 1 107.3 210.7A36 50 0 0 1 145.7 217.7L200.2 199.6A96 96 0 0 0 92.9 164.7A96 96 0 0 0 26.5 256H86.5ZM222.7 256V160H283.5A64 64 0 0 1 338.9 192A64 64 0 0 1 338.9 256H222.7ZM391.4 256V206H357.4V160H485.5V206H451.4V256H391.4ZM282.7 206V242.1H283.5A18 18 0 0 0 301.5 224A18 18 0 0 0 283.5 206H282.7Z',
    amarillo: 'M-90 380V256H26.5A96 96 0 0 0 92.9 347.3A96 96 0 0 0 200.2 312.4L145.7 294.3A36 50 0 0 1 107.3 301.3A36 50 0 0 1 86.5 256H222.7V352H282.7V288.1H283.5A64 64 0 0 0 338.9 256H391.4V352H451.4V256H602V380Z',
  },
};
// esquinas: radio del cuadro (0 = a sangre, para donde el sistema o la hoja de estilos hace el recorte); escala: letras más
// chicas dentro del mismo cuadro (íconos que Android recorta en círculo; el azul y el amarillo siguen hasta la orilla)
export function logo(cual = 'completo', { esquinas: r = 0, escala = 1 } = {}) {
  const { blanco, amarillo } = DIBUJOS[cual]; const alto = y => +(256 + (y - 256) * escala).toFixed(1); const m = alto(0), arco = `A${r} ${r} 0 0 1`;
  // Cada esquina toca un solo color: el amarillo empieza debajo del azul y el azul termina debajo del amarillo
  const abajo = `<path d="M0 ${alto(200)}H512V${512 - r}${arco} ${512 - r} 512H${r}${arco} 0 ${512 - r}Z" fill="${AMARILLO}"/>`;
  const arriba = `<path d="M0 ${alto(356)}V${r}${arco} ${r} 0H${512 - r}${arco} 512 ${r}V${alto(356)}Z" fill="${cual === 'minimo' ? NAVY : `url(#logo-${cual})`}"/>`;
  const degradado = cual === 'minimo' ? '' : `<linearGradient id="logo-${cual}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="512" y2="512"><stop offset="0" stop-color="#172e5c"/><stop offset=".57" stop-color="${NAVY}"/><stop offset="1" stop-color="#0c1934"/></linearGradient>`;
  const letras = `<path d="${amarillo}" fill="${AMARILLO}"/><path d="${blanco}" fill="${BLANCO}" fill-rule="evenodd"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true">${degradado}${abajo}${arriba}${escala === 1 ? letras : `<g transform="translate(${m} ${m}) scale(${escala})">${letras}</g>`}</svg>`;
}
export const LOGO = logo('completo');
export const LOGO_CHICO = logo('chico');
