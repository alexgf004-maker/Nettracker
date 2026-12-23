// Ventanas "Registrar retiro" y "Registrar descarga" (rediseño elegido por el equipo, "dos preguntas"). Retiro: cómo
// regresó el equipo y si ya se descargó la medición. Descarga: si la medición fue correcta y quién la descargó. Las
// fallas solo salen si las hubo. En la compu, dos columnas
import { FALLAS_MEDICION } from '../actions/descargas.js';
import { FALLAS_GRAVES, FALLAS_RETIRO, SEDES, TECNICOS } from '../config.js';
import { state } from '../state.js';
import { escapeHtml, fmtDate, jsArg, today } from '../utils.js';
import { area, conTildes, datosEquipo, entrada, opcion, pastilla, segmento, ventana } from './ventana.js';

function equipo(f) {
  const falla = (x, grave) => pastilla(f.fallas.includes(x), x, `toggleFalla(${jsArg(x)})`, grave);
  const nota = ph => area('ret-nota', ph, f.descripcion, 'setRetiroDesc');
  return `<div><h3>¿Cómo regresó el equipo?</h3><div class="ret-ops">${opcion(f.sinProblema === true, 'bien', 'check', 'Sin problemas', 'setRetiroEstado(true)')}${opcion(f.sinProblema === false, 'ojo', 'alerta', 'Con falla', 'setRetiroEstado(false)')}</div></div>
    ${f.sinProblema === false ? `<div class="ret-fallas"><div>${FALLAS_RETIRO.map(x => falla(x)).join('')}</div><p>Graves: el equipo queda fuera de servicio</p><div>${FALLAS_GRAVES.map(x => falla(x, true)).join('')}</div>${nota('Describe el problema (opcional)')}</div>` : ''}
    ${f.sinProblema === true ? nota('Observación (opcional)') : ''}`;
}

const fechaRetiro = f => entrada('Fecha de retiro', `id="ret-fecha" type="date" max="${today()}" value="${escapeHtml(f.fechaRetiro)}" oninput="setRetiroCampo('fechaRetiro',this.value)"`);

function lecturas(f) {
  const num = (l, k, v) => entrada(l, `id="ret-${k}" type="number" inputmode="decimal" placeholder="kWh" value="${escapeHtml(v)}" oninput="setRetiroEnergiaVal('${k}',this.value)"`);
  const x = entrada('X del medidor', `id="ret-x" inputmode="decimal" placeholder="1" value="${escapeHtml(f.xMedidor)}" oninput="setRetiroCampo('xMedidor',this.value)"`);
  return `<div class="ret-dos">${fechaRetiro(f)}${entrada('Hora de retiro', `id="ret-hora" type="time" value="${escapeHtml(f.horaRetiro)}" oninput="setRetiroCampo('horaRetiro',this.value)"`)}</div>
    <div class="ret-campo"><span>Lectura de energía</span>${segmento(f.energiaTipo, [['ninguna', 'No'], ['una', 'Una'], ['tres', 'P / R / V']], 'setRetiroEnergia')}</div>
    ${f.energiaTipo === 'una' ? `<div class="ret-dos">${num('Energía (kWh)', 'una', f.energiaUna)}${x}</div>` : ''}
    ${f.energiaTipo === 'tres' ? `<div class="ret-tres">${num('Punta', 'punta', f.energiaPunta)}${num('Resto', 'resto', f.energiaResto)}${num('Valle', 'valle', f.energiaValle)}</div>${x}` : ''}`;
}

export function renderRetiroModal() {
  const f = state.retiroForm; const r = state.records.find(x => x.id === state.retiroId) || {};
  const der = `<div><h3>¿Ya descargaste la medición?</h3><div class="ret-ops">${opcion(f.descargaConfirmada === true, 'bien', 'check', 'Sí', 'setRetiroDescarga(true)')}${opcion(f.descargaConfirmada === false, 'ojo', 'descargar', 'Todavía no', 'setRetiroDescarga(false)')}</div>
      ${f.descargaConfirmada === false ? '<p class="ret-aviso">Queda en la agenda, en Falta descargar.</p>' : ''}</div>
    ${(r.areaInstalacion || 'CPT MT') === 'Campos y Servicios' ? fechaRetiro(f) : lecturas(f)}
    ${SEDES.length > 1 ? `<div class="ret-campo"><span>Sede a la que regresa</span>${segmento(f.sede, SEDES.map(x => [x, x]), 'setRetiroSede')}</div>` : ''}`;
  return ventana({ titulo: 'Registrar retiro', sub: datosEquipo(r), cerrar: 'closeRetiroModal', izq: equipo(f), der, boton: '<button type="button" class="inst-prim" onclick="doRetiro()">Confirmar retiro</button>' });
}

// Retirar de una vez los equipos que faltan de un despacho: solo la fecha en que se retiraron
export function renderRetiroBloque() {
  const b = state.retiroBloque; const c = state.historialCargas.find(x => x.id === b.id); const n = b.ids.length;
  const izq = `<p class="ret-nota">${n === 1 ? 'Queda retirado sin fallas y con la descarga pendiente. Si regresó con falla, regístralo con su botón Retirar.' : `Los ${n} equipos quedan retirados sin fallas y con la descarga pendiente. Si alguno regresó con falla, regístralo antes con su botón Retirar.`}</p>`;
  const der = entrada('Fecha de retiro', `id="retb-fecha" type="date" max="${today()}" value="${escapeHtml(b.fecha)}" oninput="setRetiroBloque(this.value)"`);
  return ventana({ titulo: n === 1 ? 'Retirar el equipo que falta' : `Retirar ${n} equipos`, sub: c ? `Despacho del ${fmtDate(c.fecha)}` : '', cerrar: 'cerrarRetiroBloque', izq, der, boton: '<button type="button" class="inst-prim" onclick="guardarRetiroBloque()">Confirmar retiro</button>' });
}

export function renderDescargaModal() {
  const f = state.descargaForm;
  const izq = `<div><h3>¿La medición fue correcta?</h3><div class="ret-ops">${opcion(f.medicionOk === true, 'bien', 'check', 'Sí, correcta', 'setDescargaMedicion(true)')}${opcion(f.medicionOk === false, 'ojo', 'alerta', 'Tuvo fallos', 'setDescargaMedicion(false)')}</div></div>
    ${f.medicionOk === false ? `<div class="ret-fallas"><div>${FALLAS_MEDICION.map(x => pastilla(f.fallasMedicion.includes(x), conTildes(x), `toggleFallaMedicion(${jsArg(x)})`)).join('')}</div>${area('ret-falla-desc', 'Describe el fallo (opcional)', f.descripcionFalla, 'setDescargaFallaDesc')}</div>` : ''}`;
  const der = `<div><h3>¿Quién hizo la descarga?</h3>${segmento(f.tecnico, TECNICOS.map(t => [t, t.split(' ')[0]]), 'setDescargaTecnico')}</div>
    ${area('ret-notas', 'Notas (opcional)', f.notas, 'setDescargaNotas')}`;
  return ventana({ titulo: 'Registrar descarga', sub: datosEquipo(state.records.find(x => x.id === state.descargaId)), cerrar: 'closeDescargaModal', izq, der, boton: '<button type="button" class="inst-prim" onclick="doDescarga()">Confirmar descarga</button>' });
}
