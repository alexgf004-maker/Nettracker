// Agenda de retiros (pantalla Instalaciones, pedido del equipo): las instalaciones por cuándo hay que ir a retirarlas.
// Funciones puras: reciben los registros y la fecha de hoy.
import { USUARIOS } from '../config.js';
import { calcSt } from '../utils.js';
import { areaDeInstalacion, diasEntre, sumarDias } from './trabajo.js';

const f10 = f => String(f || '').slice(0, 10);
export const areaDe = r => r.areaInstalacion || 'CPT MT';
// De Campos y Servicios: para qué área instaló (si no quedó anotada, el área de quien la registró)
export const beneficiariaDe = r => r.areaBeneficiaria || USUARIOS.find(u => u.nombre === r.creadoPor)?.area || '';

// Situación de una instalación: programada → campo → descargar (retirada sin descargar) → terminada
export function situacion(r) {
  if (r.retirado) return r.descargaPendiente ? 'descargar' : 'terminada';
  return calcSt(r) === 'PROGRAMADO' ? 'programada' : 'campo';
}

// tab: 'cpt_mt' | 'cpt_bt' (las del área, también las que le instaló Campos y Servicios: las mismas que cuenta Inicio) |
// 'campos' (las que instaló Campos y Servicios) | 'todas'; beneficiaria: solo en campos, 'TODOS' | 'CPT MT' | 'CPT BT'
export function delArea(registros, tab, beneficiaria = 'TODOS') {
  const area = { cpt_mt: 'CPT MT', cpt_bt: 'CPT BT' }[tab];
  if (area) return registros.filter(r => areaDeInstalacion(r) === area);
  return registros.filter(r => tab !== 'campos' || (areaDe(r) === 'Campos y Servicios' && (beneficiaria === 'TODOS' || beneficiariaDe(r) === beneficiaria)));
}

// Domingo de la semana de una fecha (la semana va de lunes a domingo)
const domingo = f => { const d = new Date(`${f}T12:00:00`).getDay(); return sumarDias(f, d === 0 ? 0 : 7 - d); };

// Grupos de la agenda, en orden. dia: '' (todo), 'tarde', una fecha o 'luego' (después de los días de la tira)
export const DIAS_TIRA = 5; // hoy y los cuatro siguientes
export function agendaRetiros(registros, hoy, { dia = '', busqueda = '' } = {}) {
  const q = busqueda.trim().toLowerCase();
  const lista = registros.filter(r => !q || [r.serie, r.caso, r.lugar].some(x => String(x || '').toLowerCase().includes(q)));
  const de = s => lista.filter(r => situacion(r) === s);
  const ret = r => f10(r.fechaRetiro);
  const porFecha = campo => (a, b) => (f10(a[campo]) || '9').localeCompare(f10(b[campo]) || '9') || String(a.lugar || '').localeCompare(String(b.lugar || ''));
  const campo = de('campo').sort(porFecha('fechaRetiro'));
  const finTira = sumarDias(hoy, DIAS_TIRA - 1); const finSemana = domingo(hoy); const finProxima = sumarDias(finSemana, 7);
  const tira = [{ k: 'tarde', n: campo.filter(r => ret(r) && ret(r) < hoy).length },
    ...Array.from({ length: DIAS_TIRA }, (_, i) => { const f = sumarDias(hoy, i); return { k: f, n: campo.filter(r => ret(r) === f).length }; }),
    { k: 'luego', n: campo.filter(r => ret(r) > finTira).length }];
  const entra = r => !dia || (dia === 'tarde' ? ret(r) && ret(r) < hoy : dia === 'luego' ? ret(r) > finTira : ret(r) === dia);
  const c = campo.filter(entra);
  const grupos = [
    { k: 'tarde', items: c.filter(r => ret(r) && ret(r) < hoy) }, { k: 'hoy', items: c.filter(r => ret(r) === hoy) },
    { k: 'semana', hasta: finSemana, items: c.filter(r => ret(r) > hoy && ret(r) <= finSemana) },
    { k: 'proxima', items: c.filter(r => ret(r) > finSemana && ret(r) <= finProxima) }, { k: 'despues', items: c.filter(r => ret(r) > finProxima) },
    { k: 'sinFecha', items: c.filter(r => !ret(r)) },
    ...(dia ? [] : [{ k: 'descargar', items: de('descargar').sort(porFecha('fechaRetiroReal')) }, { k: 'programada', items: de('programada').sort(porFecha('fechaInstalacion')) }]),
  ].filter(g => g.items.length);
  const terminadas = dia ? [] : de('terminada').sort((a, b) => f10(b.fechaRetiroReal || b.fechaRetiro).localeCompare(f10(a.fechaRetiroReal || a.fechaRetiro)));
  return { tira, grupos, terminadas, enCampo: campo.length };
}

// Línea de pasos de una instalación: Instalado, Midiendo, Retiro y Descarga (lo hecho, el actual y su fecha)
export function pasosInstalacion(r, hoy) {
  const s = situacion(r); const ini = f10(r.fechaInstalacion); const fin = f10(r.fechaRetiro);
  const total = ini && fin ? Math.max(1, diasEntre(ini, fin)) : null; const van = ini ? Math.max(0, diasEntre(ini, hoy)) : null;
  const toca = s === 'campo' && fin && fin <= hoy; // ya hay que retirarla
  const hechos = { programada: 0, campo: toca ? 2 : 1, descargar: 3, terminada: 4 }[s];
  return [
    { k: 'instalado', fecha: ini }, { k: 'midiendo', dia: s === 'campo' && !toca && total !== null ? [van, total] : null },
    { k: 'retiro', fecha: r.retirado ? f10(r.fechaRetiroReal) || fin : fin }, { k: 'descarga', fecha: s === 'terminada' ? f10(r.descargas?.at(-1)?.fecha) : '' },
  ].map((p, i) => ({ ...p, estado: i < hechos ? 'ok' : i === hechos ? 'act' : '' }));
}
