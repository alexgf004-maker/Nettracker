// Correo de evidencia de un despacho (pedido del equipo): qué equipo va a cada caso, en qué Fecha de la campaña
// (1.ª, 2.ª…), cuándo se instala y se retira, dónde (dirección), qué usuario y qué CT/DS, en una tabla para pegar. Los datos del caso salen de
// la campaña (por código) o del expediente del reclamo; los del equipo y las fechas, de la instalación registrada al despachar. Funciones puras.
import { MESES, normalizarCodigo } from './trabajo.js';
import { claveExpediente, PUNTO_DS } from './expedientes.js';

const fmt = f => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');

// Caso de campaña con ese código (el de la app o el del ente): { caso, g } o null
function casoDeCodigo(campanas, codigo) {
  const c = normalizarCodigo(codigo);
  for (const g of Object.values(campanas || {})) {
    for (const caso of Object.values(g?.casos || {})) {
      if ([caso.codigo, caso.codigoEnte].some(x => x && normalizarCodigo(x) === c)) return { caso, g };
    }
  }
  return null;
}

// instalaciones: las del despacho. Devuelve { asunto, intro, html (tabla con formato), texto (la misma tabla en texto), filas }
export function correoDespacho({ instalaciones = [], campanas = {}, reclamos = {} }) {
  const filas = instalaciones.map(r => {
    // Reclamo (usuario o DS): los datos del usuario salen del expediente; en el DS, su código en CT/DS
    const id = r.reclamo?.id || claveExpediente(r.caso); const e = reclamos[id];
    if (e) {
      const ds = r.reclamo?.punto === PUNTO_DS;
      return {
        orden: `${id}|${r.reclamo?.n || ''}|${ds ? 1 : 0}`, // cada reclamo junto: el usuario y debajo su DS
        codigo: r.caso || '', serie: r.serie || '', nombre: r.lugar || e.nombre || '', nc: e.nc || '', direccion: e.direccion || '',
        ct: ds ? e.corte || '' : e.ct || e.corte || '', n: null, instalacion: r.fechaInstalacion || '', retiro: r.fechaRetiro || '', mes: '',
      };
    }
    const hit = casoDeCodigo(campanas, r.caso); const caso = hit?.caso || {}; const g = hit?.g;
    const n = Number(caso.programa?.fecha) || null;
    return {
      codigo: caso.codigo || r.caso || '', serie: r.serie || '',
      nombre: caso.nombre || r.planilla?.nombre || '', nc: caso.nc || '', direccion: caso.direccion || caso.direccionEnte || r.lugar || '',
      ct: caso.ct || '', n, instalacion: r.fechaInstalacion || g?.fechas?.[n]?.instalacion || '', retiro: r.fechaRetiro || g?.fechas?.[n]?.retiro || '',
      mes: g ? `${MESES[g.mes - 1]} ${g.anio}` : '',
    };
  });
  // Ordenadas por Fecha de la campaña, día de instalación y código (en los reclamos, el usuario y luego su DS)
  filas.sort((a, b) => (a.n ?? 99) - (b.n ?? 99) || a.instalacion.localeCompare(b.instalacion) || (a.orden || a.codigo).localeCompare(b.orden || b.codigo));
  // Solo para dejar declarado qué equipo va a cada caso (confirmado: sin "área → Campos y Servicios" ni pie de la app)
  const meses = [...new Set(filas.map(f => f.mes).filter(Boolean))];
  const fechasN = [...new Set(filas.map(f => f.n).filter(Boolean))].sort((x, y) => x - y);
  const fechasTxt = fechasN.length ? `${fechasN.map(n => `${n}.ª`).join(fechasN.length === 2 ? ' y ' : ', ')} Fecha` : '';
  const asunto = ['Equipos asignados', meses.join(', '), fechasTxt].filter(Boolean).join(' · ');
  const intro = `Buen día,\nSe detallan los equipos asignados${meses.length ? ` para las mediciones de ${meses.join(', ').toLowerCase()}` : ''}:`;
  const COLUMNAS = ['Fecha', 'Instalación', 'Retiro', 'Caso', 'Equipo', 'Usuario', 'NC', 'Dirección', 'CT/DS'];
  const tabla = filas.map(f => [f.n ? `${f.n}.ª` : '', fmt(f.instalacion), fmt(f.retiro), f.codigo, f.serie, f.nombre, f.nc, f.direccion, f.ct]);
  const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const celda = (t, th) => `<${th ? 'th' : 'td'} style="border:1px solid #999;padding:4px 8px;text-align:left;${th ? 'background:#e8eef5;' : ''}font-family:Arial,sans-serif;font-size:13px">${esc(t)}</${th ? 'th' : 'td'}>`;
  const html = `<table style="border-collapse:collapse"><tr>${COLUMNAS.map(c => celda(c, true)).join('')}</tr>${tabla.map(r => `<tr>${r.map(x => celda(x)).join('')}</tr>`).join('')}</table>`;
  // Texto para pegar donde no se acepta formato (separado por tabuladores: en Excel queda en columnas)
  const texto = [COLUMNAS, ...tabla].map(r => r.join('\t')).join('\n');
  return { asunto, intro, html, texto, filas };
}
