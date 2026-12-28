// "Por firmar" (lista con botones) y "Revisar un memo" (por gravedad), como los eligió el equipo
import { cuentaFirmas } from '../actions/firmas-memo.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { porFirmar } from '../domain/equipo-trabajo.js';
import { sueltosPorFirmar } from '../domain/codigos-cpt.js';
import { cuando } from '../domain/recorrido.js';
import { hoyLocal, sumarDias } from '../domain/trabajo.js';
import { state } from '../state.js';
import { escapeHtml, jsArg } from '../utils.js';
import { areaHero, heroSeccion } from './componentes.js';
import { areaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;
export const DIAS_FIRMAS_EQUIPOS = 30; // los memos de equipos de antes se firmaban a mano: no se arrastran

export function listaPorFirmar(area = areaVista(), hoy = hoyLocal()) {
  const ft = todosFT(state.campanas, state.reclamos, state.records, hoy); const expedientes = listaExpedientes(state.reclamos, state.records, hoy);
  return porFirmar({ ft, expedientes, memosEquipos: state.memosEquipos, despachos: state.historialCargas, records: state.records, sueltos: sueltosPorFirmar(state.configMemoBT?.codigos) }, cuentaFirmas, { desde: sumarDias(hoy, -DIAS_FIRMAS_EQUIPOS) }).filter(x => !area || !x.area || x.area === area);
}

export function renderPorFirmar() {
  if (state.revMemo) return renderRevisar();
  const hoy = hoyLocal(); const l = listaPorFirmar(); const memos = l.filter(x => x.clase === 'memo'); const eq = l.filter(x => x.clase !== 'memo');
  const plazo = x => (x.limite ? `<span class="${x.limite < hoy ? 'exped-urge' : ''}">${x.limite < hoy ? 'venció' : 'vence'} ${cuando(x.limite, hoy)}</span>` : 'sin plazo');
  const grupo = (t, n, cuerpo, pie = '') => `<section class="eqf-caja firm-caja"><div class="eqf-t"><span>${t}<small>${n}</small></span></div>${cuerpo}${pie}</section>`;
  const memo = x => { const a = `${jsArg(x.clave)}, ${jsArg(x.id)}`; const suelto = x.clave === 'libro'; return `<div class="firm-fila"><button type="button" class="firm-tx" onclick="${suelto ? `switchTab('codigos'); abrirCodigo(${x.anio}, ${x.n})` : `irAMemo(${a})`}"><b>${esc(x.titulo)}</b><small>${esc([x.nombre, x.caso].filter(Boolean).join(', '))}, ${plazo(x)}</small></button>
      <div class="firm-bot"><button type="button" class="b b-g" onclick="abrirRevisarMemo({ clave: ${jsArg(suelto ? '' : x.clave)}, id: ${jsArg(x.id)}, titulo: ${jsArg(x.titulo)}, caso: ${jsArg(suelto ? '' : x.caso)} })">Revisar</button><button type="button" class="b b-p" aria-label="Marcar firmado ${esc(x.titulo)}" onclick="${suelto ? `firmarMemoSuelto(${x.anio}, ${x.n})` : `marcarMemoFirmado(${a}, ${jsArg(x.titulo)})`}">Firmado</button></div></div>`; };
  const equipo = x => `<div class="firm-fila"><div class="firm-tx"><b>${esc(x.titulo)}</b><small>${esc(x.nombre)}, ${x.total - x.hechas === 1 ? 'falta 1 firma' : `faltan ${x.total - x.hechas} firmas`}</small></div><div class="firm-bot"><button type="button" class="b b-p" onclick="abrirFirmasMemo(${jsArg(x.clase)}, ${jsArg(x.id)})">Firmar</button></div></div>`;
  return `<div class="content firmar">${heroSeccion({ titulo: 'Por firmar', sub: `${memos.length} ${memos.length === 1 ? 'memo' : 'memos'} y ${eq.length} de equipos`, derecha: areaHero() })}
    <button type="button" class="b b-g firm-suelto" onclick="abrirRevisarMemo()">${ic('subir')} Revisar un memo en Word o PDF</button>
    <div class="firm-cols">${grupo('Memos CPT I', memos.length, memos.map(memo).join('') || '<p class="cft-nota">Ningún memo espera firma. Aquí salen los que ya tienen código y no se han marcado como firmados.</p>')}
    ${grupo('Equipos', eq.length, eq.map(equipo).join('') || '<p class="cft-nota">Ningún préstamo, despacho o equipo dañado tiene firmas pendientes.</p>', `<p class="cft-nota">De los últimos ${DIAS_FIRMAS_EQUIPOS} días.</p>`)}</div></div>`;
}

const GRAVEDAD = [['rojo', 'No cuadra'], ['amarillo', 'Confírmalo'], ['texto', 'Redacción']];
function renderRevisar() {
  const { de, r, cargando, error, archivo } = state.revMemo; const subir = (t, clase) => `<label class="${clase}">${ic('subir')} ${t}<input type="file" id="memo-archivo" accept=".docx,.pdf" hidden onchange="subirMemoRevisar(this.files); this.value=''"></label>`;
  if (!r) {
    return `<div class="content firmar rev">${heroSeccion({ titulo: de ? `Revisar ${de.titulo}` : 'Revisar un memo', sub: de ? esc(de.caso) : 'Antes de firmarlo' })}
      <section class="eqf-caja rev-subir">${cargando ? `<div class="spinner"></div><p>Leyendo ${esc(archivo)}…</p>` : `${error ? `<div class="cft-av rojo">${ic('alerta')}<span>No se pudo leer ${esc(archivo)}: ${esc(error)}.</span></div>` : ''}
        <b>Sube el Word o el PDF</b><p>Compara los datos con el caso, rehace las cuentas y marca la redacción. El archivo se lee aquí mismo: no se guarda ni se envía.</p>${subir('Elegir el archivo', 'b b-p')}`}</section>
      ${de && de.clave ? `<button type="button" class="b b-g" onclick="irAMemo(${jsArg(de.clave)}, ${jsArg(de.id)})">Abrir el caso en la app</button>` : ''}</div>`;
  }
  const n = k => r.hallazgos.filter(h => h.nivel === k).length; const rojos = n('rojo'); const am = n('amarillo'); const tx = n('texto');
  const titulo = r.vacio ? 'No se pudo revisar' : rojos ? 'No lo firmes todavía' : am ? `Confirma ${am === 1 ? 'una cosa' : `${am} cosas`} antes de firmar` : tx ? 'Solo falta la redacción' : 'No encontré nada fuera de lugar';
  const marcar = h => (h.cita ? `<div class="rev-cita">${esc(h.cita)}</div>` : '');
  const grupo = ([k, t]) => { const l = r.hallazgos.filter(h => h.nivel === k); return l.length ? `<section class="eqf-caja rev-g ${k}"><div class="eqf-t"><span>${t}<small>${l.length}</small></span></div>${l.map(h => `<div class="rev-h"><b>${esc(h.titulo)}</b>${h.detalle ? `<p>${esc(h.detalle)}</p>` : ''}${marcar(h)}</div>`).join('')}</section>` : ''; };
  const otro = de && r.m.caso && de.caso && r.m.caso !== String(de.caso).toUpperCase() ? `<div class="cft-av rojo">${ic('alerta')}<span>Elegiste ${esc(de.titulo)} (${esc(de.caso)}) y este archivo es del caso ${esc(r.m.caso)}.</span></div>` : '';
  return `<div class="content firmar rev"><div class="hero banda rev-hero ${rojos ? 'ro' : am || tx ? 'am' : 've'}"><h1 class="hero-titulo">${ic(rojos || am || tx ? 'alerta' : 'check')} ${titulo}</h1><div class="hero-sub">${esc([r.m.codigo, r.m.caso, r.m.nombre].filter(Boolean).join(', ') || archivo)}</div></div>${otro}
    <div class="rev-cols"><div>${GRAVEDAD.map(grupo).join('')}</div><div>
      ${r.bien.length ? `<section class="eqf-caja rev-g bien"><div class="eqf-t"><span>Sí cuadra<small>${r.bien.length}</small></span></div>${r.bien.map(t => `<div class="rev-ok">${ic('check')}<span>${esc(t)}</span></div>`).join('')}</section>` : ''}
      <p class="cft-nota rev-nota">${r.caso ? `Comparado con ${esc(r.caso.codigo)} en la app.` : r.m.caso ? `El caso ${esc(r.m.caso)} no está en la app: solo se revisó el memo.` : ''} Las fotos, las gráficas y las tablas pegadas como imagen hay que verlas a mano.</p>
      <div class="rev-bot">${r.hallazgos.length ? `<button type="button" class="b b-p" onclick="copiarObservaciones()">Copiar las observaciones</button>` : ''}${subir('Revisar otro', 'b b-g')}${r.caso ? `<button type="button" class="b b-g" onclick="irAMemo(${jsArg(r.caso.clave)}, ${jsArg(r.caso.id)})">Abrir el caso</button>` : ''}</div></div></div></div>`;
}
