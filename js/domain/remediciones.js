// Despacho de remediciones de los casos FT (campañas y reclamos). Funciones puras.
// Confirmado por el equipo:
// - la remedición es solo en el punto del usuario (en BT no lleva equipo en el DS)
// - las fechas se ponen igual que en la medición inicial: en los reclamos se propone el retiro al 8.º día
// - hay casos FT que no están en la app (campañas pasadas, de antes de la app, o reclamos que no se crearon): se
//   registran como caso FT con su seguimiento ("caso externo")
import { calcularMultiplicador, redDeCaso } from './multiplicadores.js';
import { instalacionDeCaso } from './resultados.js';
import { MAX_MEDICIONES } from './expedientes.js';
import { ACCESORIOS_DEFECTO } from './fechas.js';
import { claveCampana, normalizarCodigo, periodoCampana, sumarDias } from './trabajo.js';

// Siguiente medición del mismo caso: CR1… → CR2…, RE1… → RE2…
export function siguienteMedicion(codigo) {
  const m = /^(CR|DA|DF|RE)(\d)(.+)$/.exec(normalizarCodigo(codigo));
  return m && Number(m[2]) < 9 ? `${m[1]}${Number(m[2]) + 1}${m[3]}` : '';
}

// Remediciones por despachar: casos FT abiertos sin remedición instalada. Si la remedición ya se retiró y el equipo
// marcó que no se normalizó, se propone la siguiente (CR3…). lista: de todosFT. Devuelve [{ x, codigo, bt }].
export function remedicionesPorDespachar(lista, registros) {
  return lista.filter(x => !x.cerrado).map(x => {
    let codigo = siguienteMedicion(x.codigo);
    while (codigo) {
      const inst = instalacionDeCaso({ codigo }, registros);
      if (!inst) break;
      if (!inst.retirado || x.ft?.remedicion?.normalizado !== false) return null;
      codigo = siguienteMedicion(codigo);
    }
    return codigo ? { x, codigo, bt: x.area === 'CPT BT' } : null;
  }).filter(Boolean);
}

// Remedición de un solo reclamo, despachada desde su pantalla (pedido del equipo: a veces sale DT pero por los mínimos se
// mandan a hacer trabajos y se vuelve a medir). Sirve para DT y FT; un DT no pasa a ser caso FT. e: de listaExpedientes.
// Misma forma que remedicionesPorDespachar, o null si la última medición no se ha retirado o ya van 6.
export function remedicionDeExpediente(e) {
  const u = e?.resumen?.mediciones.at(-1); if (!u || u.n >= MAX_MEDICIONES || !(u.inst?.retirado || u.externa)) return null;
  const feb = u.resultado?.tension?.febNoPer; const f = e.resumen.ft && !e.resumen.ft.cerrado ? e.resumen.ft : null;
  const x = { tipo: 'reclamo', clave: 'reclamo', id: e.id, area: e.area, codigo: u.codigo, limite: f?.limite || null, vencido: !!f?.vencido, ft: e.ft || {},
    caso: { nombre: e.nombre, resultado: { febNoPer: typeof feb === 'number' ? Math.round(feb * 10000) / 100 : '' } } };
  return { x, codigo: siguienteMedicion(u.codigo), bt: e.area === 'CPT BT' };
}

// Datos del punto del usuario para el despacho: del caso de campaña o del expediente del reclamo
export function puntoRemedicion(x, reclamos = {}) {
  const c = x.tipo === 'reclamo' ? (reclamos[x.id] || {}) : (x.caso || {});
  return {
    nombre: c.nombre || '', nc: c.nc || '', direccion: c.direccion || c.direccionEnte || '', ct: c.ct || c.corte || '',
    medidor: c.medidor || '', lat: c.lat ?? '', lng: c.lng ?? '', mult: c.mult || null, alimentador: c.alimentador || '',
  };
}

// Multiplicador y TI propuestos (MT): los del caso cuando tiene multiplicador; si no, vacíos para escribirlos
export function multiplicadorPropuesto(p) {
  if (!p.mult?.tensionTap || !p.mult?.tensionBT) return { multiplicador: '', corrientes: '', conexion: p.mult?.configuracion || '' };
  const k = calcularMultiplicador(p.mult, redDeCaso(p));
  return { multiplicador: k.ecamec ?? '', corrientes: k.ti ?? '', conexion: p.mult.configuracion || '' };
}

// Fila del despacho (mismo formato que una Fecha o un reclamo). s: { fecha, retiro, equipo, multiplicador, corrientes }
// con las fechas en ISO. Solo el usuario.
export function filaRemedicion(r, p, s) {
  const dmy = iso => (iso || '').split('-').reverse().join('/');
  const fila = {
    serie: s.equipo || '', caso: r.codigo, lugar: p.nombre, idUsuario: p.nc, direccion: p.direccion,
    fechaInst: dmy(s.fecha), fechaRetiro: dmy(s.retiro), lat: p.lat === '' ? '' : String(p.lat), lng: p.lng === '' ? '' : String(p.lng),
    accesorios: ACCESORIOS_DEFECTO, notas: '', medidor: '', multiplicador: '', corrientes: '', conexion: '',
  };
  if (r.bt) Object.assign(fila, { notas: p.ct, medidor: p.medidor, accesorios: '' });
  else Object.assign(fila, { multiplicador: String(s.multiplicador ?? ''), corrientes: String(s.corrientes ?? ''), conexion: multiplicadorPropuesto(p).conexion });
  return fila;
}

// Retiro propuesto al poner la instalación: en los reclamos, al 8.º día (como la medición inicial); en las campañas
// no hay regla fija (lo pone el equipo)
export const retiroPropuesto = (r, fecha, dias) => (r.x.tipo === 'reclamo' && fecha ? sumarDias(fecha, dias) : '');

// ── Casos FT que no están en la app ──
// Formulario: { codigo, area, febNoPer (%), inicio (ISO, instalación de la medición inicial), nombre, nc, direccion,
// ct, medidor, alimentador, urbanidad, tipoInstalacion, lat, lng }. El código dice si es de campaña (CR) o de reclamo (RE).
export function tipoCasoExterno(codigo) {
  const c = normalizarCodigo(codigo);
  if (/^RE\d[1-9OND]20\d{2}\d+$/.test(c)) return 'reclamo';
  if (/^CR\d/.test(c) && periodoCampana(c)) return 'campana';
  return null;
}

export function revisarCasoExterno(f, { campanas = {}, reclamos = {} } = {}) {
  const codigo = normalizarCodigo(f.codigo);
  const tipo = tipoCasoExterno(codigo);
  if (!tipo) return 'El código debe ser de un CR de campaña (CR1…) o de un reclamo (RE1…)';
  if (!f.area) return 'Elige el área';
  const feb = Number(String(f.febNoPer ?? '').replace(',', '.'));
  if (String(f.febNoPer ?? '').trim() === '' || Number.isNaN(feb)) return 'Escribe el FebNoPer de la medición inicial';
  if (!f.inicio) return 'Escribe la fecha de instalación de la medición inicial (desde ahí corren los 90 días)';
  if (!String(f.nombre || '').trim()) return 'Escribe el nombre del usuario';
  if ((f.lat !== '' && f.lat != null && Number.isNaN(Number(f.lat))) || (f.lng !== '' && f.lng != null && Number.isNaN(Number(f.lng)))) return 'Las coordenadas deben ser números';
  if (tipo === 'campana') {
    const clave = claveCasoExterno(codigo, f.area);
    if (campanas[clave]?.casos?.[codigo]) return `El caso ${codigo} ya está en la campaña`;
  } else if (reclamos['RE-' + codigo.slice(3)]) return `Ya existe el expediente de ${codigo}`;
  return '';
}

export const claveCasoExterno = (codigo, area) => `${claveCampana(periodoCampana(codigo))}_${area.replace(/\s+/g, '-')}`;

const num = v => (v === '' || v == null ? null : Number(String(v).replace(',', '.')));
const limpio = f => Object.fromEntries(['nombre', 'nc', 'direccion', 'ct', 'medidor', 'alimentador', 'urbanidad', 'tipoInstalacion']
  .map(k => [k, String(f[k] || '').trim()]).filter(([, v]) => v));

// Escrituras en Firebase (rutas → valores) para registrar el caso externo. campanas: las guardadas (si la campaña
// del caso no existe se crea marcada como externa: no aparece en Campañas). firma: { fecha, por }.
export function escriturasCasoExterno(f, { campanas = {}, firma = {} } = {}) {
  const codigo = normalizarCodigo(f.codigo);
  const feb = num(f.febNoPer);
  const coords = { lat: num(f.lat), lng: num(f.lng) };
  if (tipoCasoExterno(codigo) === 'reclamo') {
    const id = 'RE-' + codigo.slice(3);
    const { ct, ...d } = limpio(f);
    return {
      [`reclamos/${id}`]: {
        ...d, codigo, area: f.area, ...(ct ? { corte: ct } : {}), ...coords, recibido: f.inicio, creado: firma,
        ftExterno: { inicio: f.inicio, febNoPer: feb },
      },
    };
  }
  const periodo = periodoCampana(codigo);
  const clave = claveCasoExterno(codigo, f.area);
  const out = {};
  if (!campanas[clave]) Object.assign(out, { [`campanas/${clave}/anio`]: periodo.anio, [`campanas/${clave}/mes`]: periodo.mes, [`campanas/${clave}/area`]: f.area, [`campanas/${clave}/externa`]: true });
  out[`campanas/${clave}/casos/${codigo}`] = {
    ...limpio(f), codigo, codigoEnte: codigo, tipo: 'CR', area: f.area, ...coords,
    externo: { inicio: f.inicio, ...firma },
    resultado: { medicion: 'valida', tolerancia: 'fuera', febNoPer: feb, origen: 'externo', ...firma },
  };
  return out;
}
