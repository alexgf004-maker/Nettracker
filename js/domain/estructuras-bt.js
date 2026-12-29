// Ficha de cada estructura del secundario (línea abierta): cómo se reconoce en el poste, cuándo va y con cuál se confunde.
// Sale de las láminas de estructuras y de los memos del equipo. `cuando` solo donde las láminas o los memos lo dicen (no se
// completa de memoria). A qué pasa al seccionar sale de alCortar (domain/seccionar.js).
import { ESTRUCTURAS } from './red.js';
import { AL_CORTAR } from './seccionar.js';

export const FICHAS_BT = {
  TS: { nombre: 'Tangente', reconoce: 'El cable pasa entero y un aislador por cable lo sostiene. No se corta ni lleva puente.', confunde: [['CE', 'está rematada a los dos lados y lleva puente'], ['TD', 'además sale un ramal']] },
  TD: { nombre: 'Tangente con derivación', reconoce: 'El cable pasa entero y de ahí sale un ramal unido con conectores.', confunde: [['CD', 'la línea está cortada'], ['DS', 'las dos líneas se unen en esquina']] },
  CS: { nombre: 'Corte', reconoce: 'Dos aisladores por cable, uno a cada lado del poste, y sin puente: la corriente no pasa. El neutro pasa de largo.', cuando: 'Donde se secciona la red.', confunde: [['CE', 'lleva puente: la corriente pasa'], ['CD', 'además sale un ramal']] },
  CD: { nombre: 'Corte con derivación', reconoce: 'Rematada a los dos lados y sin puente entre ellos. Sale un ramal unido a uno de los lados.', cuando: 'Donde se secciona la red y sale un ramal.', confunde: [['CS', 'no sale ningún ramal'], ['TD', 'el cable pasa entero']] },
  CE: { nombre: 'Corte empuentado', reconoce: 'Dos aisladores por cable, uno a cada lado del poste, y un puente que los une: la corriente pasa.', cuando: 'En pendientes y en vanos de más de 60 m, donde el amarre no evita que el cable se corra.', confunde: [['TS', 'el cable pasa entero'], ['PS', 'el puente lleva conector']] },
  RS: { nombre: 'Remate', reconoce: 'La línea llega por un solo lado y termina en este poste.', confunde: [['PS', 'se le unió otro tramo y sigue'], ['CS', 'llega línea por los dos lados']] },
  PS: { nombre: 'Prolongación', reconoce: 'Rematada a los dos lados, con un puente que lleva conector: ahí se unió un tramo a otro.', cuando: 'Donde la línea terminaba y se le agrega otro tramo.', confunde: [['CE', 'el puente no lleva conector'], ['RS', 'la línea termina y no sigue']] },
  CV: { nombre: 'Cruce vertical', reconoce: 'La línea dobla sin cortarse, con un solo aislador por cable.', cuando: 'En ángulos de hasta 60°.', confunde: [['CR', 'se remata a los dos lados y lleva puente'], ['TS', 'la línea sigue derecho']] },
  CR: { nombre: 'Cruce doble remate', reconoce: 'La línea dobla: cada lado termina en su aislador y un puente los une.', confunde: [['CV', 'dobla sin cortarse'], ['DS', 'el puente lleva conector']] },
  DS: { nombre: 'Derivación', reconoce: 'Dos líneas se encuentran en esquina, rematadas, y el puente que las une lleva conector.', cuando: 'En ángulos mayores de 60° y hasta 90°.', confunde: [['CR', 'el puente no lleva conector'], ['TD', 'la línea sigue derecho y sale un ramal']] },
};
// Códigos de una familia en la lista: TD → TD1, TD2
export const codigosBT = k => ESTRUCTURAS.find(g => g.k === 'sec').items.map(i => i.codigo).filter(c => c.replace(/\d+$/, '') === k);
export const alSeccionar = k => (AL_CORTAR[k] ? { k: AL_CORTAR[k], nombre: FICHAS_BT[AL_CORTAR[k]].nombre } : null);
