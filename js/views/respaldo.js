// Ventana del respaldo de datos (administrador): tamaño de cada parte de la base y descarga en un archivo
import { state } from '../state.js';
import { escapeHtml } from '../utils.js';
import { NODOS_RESPALDO } from '../actions/respaldo.js';
import { hoyLocal } from '../domain/trabajo.js';

const NOMBRES = {
  analizadores: 'Instalaciones de equipos', equipos: 'Inventario de equipos', campanas: 'Campañas (casos y FT)', reclamos: 'Expedientes de reclamo',
  archivosReclamo: 'Archivos de los reclamos', archivosRemedicion: 'Archivos de remedición', series: 'Series de medición', validaciones: 'Validaciones',
  historialCargas: 'Cargas al sistema', historialAccesorios: 'Historial de accesorios', coordenadas: 'Coordenadas', levantamientos: 'Levantamientos',
  dibujos: 'Dibujos', dibujosDatos: 'Datos de los dibujos', memosEquipos: 'Memos de equipos', config: 'Configuración', cuentas: 'Cuentas con PIN',
  autorizados: 'Cuentas autorizadas', solicitudes: 'Solicitudes de cuentas', papelera: 'Eliminados',
};
const peso = b => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B');
const diasDesde = f => Math.round((new Date(hoyLocal()) - new Date(f)) / 86400000);

export function renderRespaldo() {
  const r = state.respaldo;
  let html = '<div class="modal-overlay"><div class="modal hoja respaldo">';
  html += '<div class="modal-head"><div><div class="modal-titulo">Respaldo de datos</div><div class="page-sub">Una copia de toda la base en un archivo. Conviene bajarla una vez al mes y guardarla fuera del teléfono.</div></div><button class="modal-cerrar" onclick="cerrarRespaldo()" title="Cerrar">✕</button></div>';
  if (r.cargando) return html + `<div class="page-sub">Leyendo los datos… (${r.avance + 1} de ${NODOS_RESPALDO.length})</div></div></div>`;
  const total = Object.values(r.tamanos).reduce((a, b) => a + b, 0);
  const d = r.ultimo?.fecha ? diasDesde(r.ultimo.fecha) : null;
  html += d === null ? '<div class="aviso aviso-azul">Todavía no se ha bajado ningún respaldo desde la app.</div>'
    : `<div class="aviso ${d > 31 ? 'aviso-rojo' : 'aviso-verde'}">Último respaldo: ${escapeHtml(r.ultimo.fecha)}${r.ultimo.por ? ` por ${escapeHtml(r.ultimo.por)}` : ''} (${d === 0 ? 'hoy' : `hace ${d} día${d === 1 ? '' : 's'}`}).</div>`;
  if (r.errores.length) html += `<div class="aviso aviso-rojo">No se pudo leer: ${escapeHtml(r.errores.join('; '))}. El respaldo saldría incompleto.</div>`;
  const filas = NODOS_RESPALDO.filter(n => r.tamanos[n] > 0).sort((a, b) => r.tamanos[b] - r.tamanos[a]);
  html += `<div class="section-title">Uso de la base: ${peso(total)} de 1 GB (plan gratis)</div><div class="filas">` + filas.map(n => `<div class="fila"><div class="fila-main"><div class="fila-titulo">${escapeHtml(NOMBRES[n] || n)}</div><div class="fila-sub">${escapeHtml(n)}</div></div><div style="font-weight:700;white-space:nowrap">${peso(r.tamanos[n])}</div></div>`).join('') + '</div>';
  html += `<div class="bloque"><button class="btn btn-primary" onclick="descargarRespaldo()">Descargar respaldo (${peso(total)})</button>
    <div class="page-sub" style="margin-top:6px">El archivo trae los datos de los clientes: no lo compartas ni lo subas a lugares públicos. Para restaurarlo: consola de Firebase → Realtime Database → ⋮ → Importar JSON.</div></div>`;
  return html + '</div></div>';
}
