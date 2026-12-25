// Escanear la viñeta (elegido por el equipo: escanear y decidir): de qué equipo es el código y qué toca hacer con él.
// Funciones puras.
import { situacion } from './agenda.js';
import { estadoEquipo } from './inventario.js';
import { diasEntre } from './trabajo.js';

// Igual aunque lleve guiones, espacios o ceros a la izquierda ("0900-451" y "900451" son la misma viñeta)
const limpio = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+(?=.)/, '');
const codigosDe = e => [e.vineta, e.serie].map(limpio).filter(Boolean);

// iguales: su viñeta o su serie es la leída. parecidos: el código trae algo más (un prefijo) o se escribió solo una parte;
// esos no se dan por buenos, se pregunta cuál es
export function equiposDelCodigo(equipos, codigo) {
  const c = limpio(codigo); if (!c) return { iguales: [], parecidos: [] };
  const iguales = equipos.filter(e => codigosDe(e).includes(c));
  return { iguales, parecidos: iguales.length || c.length < 3 ? [] : equipos.filter(e => codigosDe(e).some(v => v.includes(c) || (v.length >= 5 && c.includes(v)))).slice(0, 8) };
}

const dias = n => `${n} ${n === 1 ? 'día' : 'días'}`; const dmy = f => f.split('-').reverse().join('/');
const ultimaCondicion = eq => [...(eq.historialCondicion || [])].reverse().find(h => h.condicionNueva === eq.condicion);

// Qué toca con el equipo: { est, texto, accion: 'retirar' | 'descargar' | 'instalar' | 'ver' | null, id (de la instalación) }.
// nombreDe(código) = usuario del caso, si está en la app
export function queToca(eq, registros, hoy, nombreDe = () => '') {
  const est = estadoEquipo(eq, registros); const r = est.inst;
  const donde = x => [x.caso || 'un caso sin código', nombreDe(x.caso) || x.lugar].filter(Boolean).join(', ');
  if (r) {
    if (situacion(r) === 'programada') return { est, id: r.id, accion: 'ver', texto: `Se instala el ${dmy(r.fechaInstalacion)} en ${donde(r)}.` };
    const d = r.fechaRetiro ? diasEntre(hoy, r.fechaRetiro) : null;
    const cuando = d === null ? 'No tiene fecha de retiro.' : d === 0 ? 'Toca retirarlo hoy.' : d < 0 ? `Tocaba retirarlo el ${dmy(r.fechaRetiro)}, hace ${dias(-d)}.` : `Se retira el ${dmy(r.fechaRetiro)}, en ${dias(d)}.`;
    return { est, id: r.id, accion: 'retirar', toca: d !== null && d <= 0, texto: `Instalado en ${donde(r)}. ${cuando}` };
  }
  const suyas = registros.filter(x => x.equipoId === eq.id && x.retirado).sort((a, b) => String(b.fechaRetiroReal || '').localeCompare(String(a.fechaRetiroReal || '')));
  const falta = suyas.find(x => x.descargaPendiente);
  if (falta) return { est, id: falta.id, accion: 'descargar', toca: true, texto: `Falta descargar la medición de ${donde(falta)}${falta.fechaRetiroReal ? `, retirado el ${dmy(falta.fechaRetiroReal)}` : ''}.` };
  if (est.clave === 'fuera' || est.clave === 'mantenimiento') { const u = ultimaCondicion(eq); return { est, id: suyas[0]?.id || null, accion: null, texto: [`${est.label}${u?.fecha ? ` desde el ${dmy(u.fecha.slice(0, 10))}` : ''}.`, u?.nota].filter(Boolean).join(' ') }; }
  const u = suyas[0];
  return { est, id: u?.id || null, accion: 'instalar', texto: [u ? `Lo último que midió fue ${donde(u)}${u.fechaRetiroReal ? `, retirado el ${dmy(u.fechaRetiroReal)}` : ''}.` : 'No tiene instalaciones registradas.', est.conDetalles ? 'Está con detalles.' : ''].filter(Boolean).join(' ') };
}
