// Cuadro de avance de CPT DELSUR (reunión cada dos semanas): ellos mandan la lista de casos activos y el equipo llena
// el ESTADO y el "Avance al dd-mm" (las observaciones las ponen ellos después de la reunión). La app llena esas dos
// columnas con el Control de casos: el estado y el último avance de cada caso que conoce. Funciones puras.
// Se ubican las columnas por su encabezado (CÓDIGO SIGET-CGD, ESTADO, Avance al …); lo demás queda como vino.

const norm = c => String(c || '').replace(/\s+/g, ' ').trim().toUpperCase();

// Cómo escribe el cuadro cada estado del control
const ESTADO_CUADRO = { 'Aprobación de informe DELSUR': 'Aprobación de informe' };
export const estadoCuadro = e => ESTADO_CUADRO[e] || e || '';

// Columnas del cuadro según el encabezado (fila 0): { codigo, estado, avance } o null si no es el cuadro
export function columnasCuadro(encabezado) {
  const h = (encabezado || []).map(norm);
  const codigo = h.findIndex(x => x.startsWith('CÓDIGO SIGET') || x.startsWith('CODIGO SIGET'));
  const estado = h.findIndex(x => x === 'ESTADO');
  const avance = h.findIndex(x => x.startsWith('AVANCE AL'));
  return codigo >= 0 && estado >= 0 && avance >= 0 ? { codigo, estado, avance } : null;
}

// La hoja del cuadro más reciente: la de fecha más nueva en el nombre ("Resumen 08-12-2026") que tenga las columnas
export function hojaCuadro(libro) {
  const fecha = n => { const m = String(n).match(/(\d{1,2})-(\d{1,2})-(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  return libro.filter(h => columnasCuadro(h.filas[0])).sort((a, b) => fecha(b.nombre).localeCompare(fecha(a.nombre)))[0] || null;
}

// Llena el cuadro: filas (aoa) de la hoja; control: filas del Control de casos. Devuelve las filas llenas, cuántas se
// llenaron y los casos a revisar (del cuadro que la app no tiene y abiertos de la app que el cuadro no trae)
export function llenarCuadro(filas, control, hoy) {
  const col = columnasCuadro(filas[0]); if (!col) return null;
  const porCodigo = new Map();
  control.forEach(f => { porCodigo.set(norm(f.x.codigo), f); if (f.x.codigoCaso) porCodigo.set(norm(f.x.codigoCaso), f); });
  const out = filas.map(r => [...r]);
  const vistos = new Set(); const noEnApp = []; let llenas = 0;
  // Encabezado del avance con la fecha de hoy
  out[0][col.avance] = `Avance al ${hoy.slice(8, 10)}-${hoy.slice(5, 7)}-${hoy.slice(0, 4)}`;
  for (let i = 1; i < out.length; i++) {
    const cod = norm(out[i][col.codigo]); if (!cod) continue;
    const f = porCodigo.get(cod);
    if (!f) { noEnApp.push(out[i][col.codigo]); continue; }
    vistos.add(f);
    out[i][col.estado] = estadoCuadro(f.estado);
    if (f.ultimo) out[i][col.avance] = String(f.ultimo.texto).trim();
    llenas++;
  }
  const faltan = control.filter(f => !vistos.has(f) && !f.cerrado).map(f => f.x.codigoCaso || f.x.codigo);
  return { filas: out, llenas, noEnApp, faltan, col };
}
