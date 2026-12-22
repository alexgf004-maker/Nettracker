// Historial de un equipo en una sola línea de tiempo (rediseño de la ficha): instalaciones, préstamos y devoluciones,
// cambios de condición y fichas de mantenimiento, del más reciente al más antiguo. Funciones puras.
// idx es la posición en la lista original del equipo: la usan los botones de memo, editar y eliminar.
const f10 = f => String(f || '').slice(0, 10);

export function eventosEquipo(eq, registros) {
  const ev = [];
  registros.filter(r => r.equipoId === eq.id).forEach(r => ev.push({ tipo: 'instalacion', fecha: f10(r.fechaInstalacion || r.fechaRegistro), dato: r }));
  (eq.movimientos || []).forEach((m, idx) => ev.push({ tipo: 'movimiento', fecha: f10(m.fecha), dato: m, idx }));
  (eq.historialCondicion || []).forEach((h, idx) => ev.push({ tipo: 'condicion', fecha: f10(h.fecha), dato: h, idx }));
  (eq.historialMantenimiento || []).forEach((m, idx) => ev.push({ tipo: 'mantenimiento', fecha: f10(m.fechaInicio || m.fecha), dato: m, idx }));
  // Con la misma fecha, lo registrado después va primero
  return ev.map((e, n) => ({ ...e, n })).sort((a, b) => b.fecha.localeCompare(a.fecha) || b.n - a.n).map(({ n, ...e }) => e);
}

// Pestañas del historial → tipos que muestran
export const FILTROS_HISTORIAL = {
  general: ['instalacion', 'movimiento', 'condicion', 'mantenimiento'],
  instalaciones: ['instalacion'], movimientos: ['movimiento'], mantenimiento: ['condicion', 'mantenimiento'],
};

// Fallas repetidas del equipo: cuántas veces salió cada una (físicas al retirar y de medición al descargar)
export function fallasEquipo(eq, registros) {
  const regs = registros.filter(r => r.equipoId === eq.id);
  const contar = lista => Object.entries(lista.reduce((c, f) => ({ ...c, [f]: (c[f] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
  const fisicas = regs.filter(r => r.retirado && r.fallas?.length);
  const medicion = regs.filter(r => (r.descargas || []).some(d => d.medicionOk === false));
  return {
    retiradas: regs.filter(r => r.retirado).length, nFisicas: fisicas.length, nMedicion: medicion.length,
    fisicas: contar(fisicas.flatMap(r => r.fallas)),
    medicion: contar(medicion.flatMap(r => r.descargas.filter(d => d.medicionOk === false).flatMap(d => d.fallasMedicion || []))),
  };
}
