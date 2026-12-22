// Liberación de equipos (pedido del equipo): cuándo quedan libres los equipos instalados, según la fecha de retiro
// programada de cada instalación, para planificar las instalaciones. Funciones puras.
import { estadoEquipo } from './inventario.js';
import { diasEntre, sumarDias } from './trabajo.js';

export const DIAS_PRONTO = 2; // naranja: se retira en 2 días o menos
const fecha10 = f => String(f || '').slice(0, 10);

// Un equipo en campo: su instalación, quién lo tiene, desde cuándo y cuándo se retira
export function equipoEnCampo(eq, est, hoy) {
  const inst = est.inst;
  const ini = fecha10(inst.fechaInstalacion) || null;
  const ret = fecha10(inst.fechaRetiro) || null;
  const faltan = ret ? diasEntre(hoy, ret) : null;
  const estado = ret === null ? 'sinFecha' : faltan < 0 ? 'atrasado' : faltan <= DIAS_PRONTO ? 'pronto' : 'midiendo';
  return { eq, inst, tenedor: est.tenedor || 'Sin área', ini, ret, faltan, estado };
}

// area: '' (todas) o 'CPT MT' / 'CPT BT' (área dueña del equipo); dias: cuántos días hacia adelante
export function liberacionEquipos(equipos, registros, hoy, { area = '', dias = 14 } = {}) {
  const lista = equipos.filter(eq => !area || eq.area === area).map(eq => ({ eq, est: estadoEquipo(eq, registros) }));
  const disponibles = lista.filter(x => x.est.clave === 'disponible').length;
  const campo = lista.filter(x => x.est.clave === 'campo').map(x => equipoEnCampo(x.eq, x.est, hoy))
    .sort((a, b) => (a.ret || '9').localeCompare(b.ret || '9') || String(a.eq.serie).localeCompare(String(b.eq.serie)));
  // Disponibles cada día: los de hoy más los que se retiran hasta ese día (los atrasados no se cuentan: no se sabe cuándo)
  let acum = disponibles;
  const porDia = Array.from({ length: dias }, (_, i) => {
    const f = sumarDias(hoy, i);
    const liberan = campo.filter(c => c.ret === f).length;
    acum += liberan;
    return { fecha: f, liberan, disponibles: acum };
  });
  const semana = campo.filter(c => c.faltan !== null && c.faltan >= 0 && c.faltan <= 6).length;
  const atrasados = campo.filter(c => c.estado === 'atrasado').length;
  // Grupos por quién lo tiene (área o Campos y Servicios)
  const grupos = [];
  campo.forEach(c => { let g = grupos.find(x => x.tenedor === c.tenedor); if (!g) grupos.push(g = { tenedor: c.tenedor, equipos: [] }); g.equipos.push(c); });
  const ORDEN = ['CPT BT', 'CPT MT', 'Campos y Servicios'];
  grupos.sort((a, b) => (ORDEN.indexOf(a.tenedor) + 1 || 9) - (ORDEN.indexOf(b.tenedor) + 1 || 9));
  return { disponibles, enCampo: campo.length, semana, atrasados, porDia, grupos };
}
