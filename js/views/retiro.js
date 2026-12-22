// Ventanas "Registrar retiro" y "Registrar descarga" (rediseño elegido por el equipo, "dos preguntas"). Retiro: cómo
// regresó el equipo y si ya se descargó la medición. Descarga: si la medición fue correcta y quién la descargó. Las
// fallas solo salen si las hubo. En la compu, dos columnas
import { FALLAS_MEDICION } from '../actions/descargas.js';
import { FALLAS_GRAVES, FALLAS_RETIRO, SEDES, TECNICOS } from '../config.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';

const opcion = (on, tono, icono, texto, accion) => `<button type="button" class="ret-op ${on ? tono : ''}" aria-pressed="${on}" onclick="${accion}"><i class="ic ic-${icono}"></i>${texto}</button>`;
const entrada = (l, attrs) => `<label class="ret-campo"><span>${l}</span><input ${attrs}></label>`;
const segmento = (valor, ops, accion) => `<div class="segmento segmento-ancho">${ops.map(([k, l]) => `<button type="button" class="${valor === k ? 'active' : ''}" aria-pressed="${valor === k}" onclick="${accion}(${jsArg(k)})">${l}</button>`).join('')}</div>`;
const pastilla = (on, texto, accion, grave) => `<button type="button" class="ret-falla ${grave ? 'grave' : ''} ${on ? 'on' : ''}" aria-pressed="${on}" onclick="${accion}">${texto}</button>`;
const area = (id, ph, valor, accion) => `<textarea id="${id}" rows="1" placeholder="${ph}" aria-label="${ph}" oninput="${accion}(this.value)">${escapeHtml(valor)}</textarea>`;
// Hoja con el equipo arriba, las dos columnas y el botón (siempre a la vista en el celular)
const ventana = (titulo, id, cerrar, izq, der, boton) => {
  const r = state.records.find(x => x.id === id) || {};
  const sub = [r.lugar, r.caso, r.serie ? `equipo ${r.serie}` : ''].filter(Boolean).join(', ');
  return `<div class="modal-overlay"><div class="ret" role="dialog" aria-modal="true" aria-labelledby="ret-titulo">
    <div class="ret-cab"><div><h2 id="ret-titulo">${titulo}</h2><p>${escapeHtml(sub)}</p></div><button type="button" aria-label="Cerrar" onclick="${cerrar}()"><i class="ic ic-x"></i></button></div>
    <div class="ret-cols"><div class="ret-col">${izq}</div><div class="ret-col">${der}<div class="ret-pie">${boton}</div></div></div>
  </div></div>`;
};

function equipo(f) {
  const falla = (x, grave) => pastilla(f.fallas.includes(x), x, `toggleFalla(${jsArg(x)})`, grave);
  const nota = ph => area('ret-nota', ph, f.descripcion, 'setRetiroDesc');
  return `<div><h3>¿Cómo regresó el equipo?</h3><div class="ret-ops">${opcion(f.sinProblema === true, 'bien', 'check', 'Sin problemas', 'setRetiroEstado(true)')}${opcion(f.sinProblema === false, 'ojo', 'alerta', 'Con falla', 'setRetiroEstado(false)')}</div></div>
    ${f.sinProblema === false ? `<div class="ret-fallas"><div>${FALLAS_RETIRO.map(x => falla(x)).join('')}</div><p>Graves: el equipo queda fuera de servicio</p><div>${FALLAS_GRAVES.map(x => falla(x, true)).join('')}</div>${nota('Describe el problema (opcional)')}</div>` : ''}
    ${f.sinProblema === true ? nota('Observación (opcional)') : ''}`;
}

function lecturas(f) {
  const num = (l, k, v) => entrada(l, `id="ret-${k}" type="number" inputmode="decimal" placeholder="kWh" value="${escapeHtml(v)}" oninput="setRetiroEnergiaVal('${k}',this.value)"`);
  const x = entrada('X del medidor', `id="ret-x" inputmode="decimal" placeholder="1" value="${escapeHtml(f.xMedidor)}" oninput="setRetiroCampo('xMedidor',this.value)"`);
  return `<div class="ret-hora">${entrada('Hora de retiro', `id="ret-hora" type="time" value="${escapeHtml(f.horaRetiro)}" oninput="setRetiroCampo('horaRetiro',this.value)"`)}
      <div class="ret-campo"><span>Lectura de energía</span>${segmento(f.energiaTipo, [['ninguna', 'No'], ['una', 'Una'], ['tres', 'P / R / V']], 'setRetiroEnergia')}</div></div>
    ${f.energiaTipo === 'una' ? `<div class="ret-dos">${num('Energía (kWh)', 'una', f.energiaUna)}${x}</div>` : ''}
    ${f.energiaTipo === 'tres' ? `<div class="ret-tres">${num('Punta', 'punta', f.energiaPunta)}${num('Resto', 'resto', f.energiaResto)}${num('Valle', 'valle', f.energiaValle)}</div>${x}` : ''}`;
}

export function renderRetiroModal() {
  const f = state.retiroForm; const r = state.records.find(x => x.id === state.retiroId) || {};
  const der = `<div><h3>¿Ya descargaste la medición?</h3><div class="ret-ops">${opcion(f.descargaConfirmada === true, 'bien', 'check', 'Sí', 'setRetiroDescarga(true)')}${opcion(f.descargaConfirmada === false, 'ojo', 'descargar', 'Todavía no', 'setRetiroDescarga(false)')}</div>
      ${f.descargaConfirmada === false ? '<p class="ret-aviso">Queda en la agenda, en Falta descargar.</p>' : ''}</div>
    ${(r.areaInstalacion || 'CPT MT') === 'Campos y Servicios' ? '' : lecturas(f)}
    ${SEDES.length > 1 ? `<div class="ret-campo"><span>Sede a la que regresa</span>${segmento(f.sede, SEDES.map(x => [x, x]), 'setRetiroSede')}</div>` : ''}`;
  return ventana('Registrar retiro', state.retiroId, 'closeRetiroModal', equipo(f), der, '<button type="button" class="inst-prim" onclick="doRetiro()">Confirmar retiro</button>');
}

// Las fallas se guardan sin tildes (así están en los registros de siempre); en pantalla van con tildes
const conTildes = x => x.replace('midio', 'midió').replace('vacio', 'vacío');
export function renderDescargaModal() {
  const f = state.descargaForm;
  const izq = `<div><h3>¿La medición fue correcta?</h3><div class="ret-ops">${opcion(f.medicionOk === true, 'bien', 'check', 'Sí, correcta', 'setDescargaMedicion(true)')}${opcion(f.medicionOk === false, 'ojo', 'alerta', 'Tuvo fallos', 'setDescargaMedicion(false)')}</div></div>
    ${f.medicionOk === false ? `<div class="ret-fallas"><div>${FALLAS_MEDICION.map(x => pastilla(f.fallasMedicion.includes(x), conTildes(x), `toggleFallaMedicion(${jsArg(x)})`)).join('')}</div>${area('ret-falla-desc', 'Describe el fallo (opcional)', f.descripcionFalla, 'setDescargaFallaDesc')}</div>` : ''}`;
  const der = `<div><h3>¿Quién hizo la descarga?</h3>${segmento(f.tecnico, TECNICOS.map(t => [t, t.split(' ')[0]]), 'setDescargaTecnico')}</div>
    ${area('ret-notas', 'Notas (opcional)', f.notas, 'setDescargaNotas')}`;
  return ventana('Registrar descarga', state.descargaId, 'closeDescargaModal', izq, der, '<button type="button" class="inst-prim" onclick="doDescarga()">Confirmar descarga</button>');
}
