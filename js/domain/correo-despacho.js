// Correo de evidencia de un despacho (pedido del equipo): qué equipo va a cada caso, en qué Fecha de la campaña
// (1.ª, 2.ª…), cuándo se instala y se retira, dónde (dirección), qué usuario y qué CT/DS. Los datos del caso salen de
// la campaña (por código); los del equipo y las fechas, de la instalación registrada al despachar. Funciones puras.
import { MESES, normalizarCodigo } from './trabajo.js';

const fmt = f => (f ? String(f).slice(0, 10).split('-').reverse().join('/') : '');
const ordinal = n => `${n}.ª Fecha`;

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

// despacho: { fecha, areaOrigen, total, realizadoPor }; instalaciones: las del despacho; equipos: para la viñeta
export function correoDespacho({ despacho = {}, instalaciones = [], campanas = {}, equipos = [] }) {
  const filas = instalaciones.map(r => {
    const hit = casoDeCodigo(campanas, r.caso); const caso = hit?.caso || {}; const g = hit?.g;
    const n = Number(caso.programa?.fecha) || null;
    const eq = equipos.find(e => e.id === r.equipoId) || equipos.find(e => e.serie === r.serie) || {};
    return {
      codigo: caso.codigo || r.caso || '', serie: r.serie || '', vineta: eq.vineta || '',
      nombre: caso.nombre || r.planilla?.nombre || '', nc: caso.nc || '', direccion: caso.direccion || caso.direccionEnte || r.lugar || '',
      ct: caso.ct || '', n, instalacion: r.fechaInstalacion || g?.fechas?.[n]?.instalacion || '', retiro: r.fechaRetiro || g?.fechas?.[n]?.retiro || '',
      campana: g ? `${MESES[g.mes - 1]} ${g.anio} (${g.area})` : '',
    };
  });
  // Agrupadas por Fecha de la campaña y por día de instalación
  const grupos = new Map();
  [...filas].sort((a, b) => (a.n ?? 99) - (b.n ?? 99) || a.instalacion.localeCompare(b.instalacion) || a.codigo.localeCompare(b.codigo)).forEach(f => {
    const k = `${f.n ?? ''}|${f.instalacion}|${f.retiro}`;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(f);
  });
  const campanasTxt = [...new Set(filas.map(f => f.campana).filter(Boolean))].join(', ');
  const fechasTxt = [...new Set(filas.map(f => f.n).filter(Boolean))].sort((x, y) => x - y).map(ordinal).join(' y ');
  const lineas = [
    'Buen día,', '',
    `Por este medio se deja constancia de los ${filas.length} analizadores de redes ECAMEC asignados a Campos y Servicios${campanasTxt ? ` para las mediciones de la campaña ${campanasTxt}` : ''}, con el caso, la fecha de instalación y el lugar de cada uno.`, '',
  ];
  let i = 0;
  for (const lista of grupos.values()) {
    const f0 = lista[0];
    lineas.push(`${f0.n ? ordinal(f0.n).toUpperCase() : 'FECHA'} · Instalación: ${fmt(f0.instalacion) || 'sin fecha'}${f0.retiro ? ` · Retiro: ${fmt(f0.retiro)}` : ''} · ${lista.length} ${lista.length === 1 ? 'equipo' : 'equipos'}`);
    lista.forEach(f => {
      i++;
      lineas.push(`${i}. ${f.codigo || 'Sin código'} · Equipo ${f.serie || '—'}${f.vineta ? ` (viñeta ${f.vineta})` : ''}`);
      lineas.push(`   Usuario: ${f.nombre || '—'}${f.nc ? ` (NC ${f.nc})` : ''}`);
      lineas.push(`   Dirección: ${f.direccion || '—'}`);
      lineas.push(`   CT/DS: ${f.ct || '—'}`);
    });
    lineas.push('');
  }
  lineas.push(`Área: ${despacho.areaOrigen || 'CPT'} → Campos y Servicios`);
  if (despacho.fecha) lineas.push(`Despacho registrado el ${fmt(despacho.fecha)}${despacho.realizadoPor ? ` por ${despacho.realizadoPor}` : ''}`);
  lineas.push('', 'Generado por CPT INNOVA');
  const instal = [...new Set(filas.map(f => f.instalacion).filter(Boolean))].sort().map(fmt);
  const asunto = `Asignación de ${filas.length} analizadores ECAMEC - ${despacho.areaOrigen || 'CPT'}${fechasTxt ? ` - ${fechasTxt}` : ''}${instal.length ? ` - instalación ${instal.join(', ')}` : ''}`;
  return { asunto, cuerpo: lineas.join('\n'), filas };
}
