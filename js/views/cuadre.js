// Control de casos, "Cuadre" (propuesta B): la cuenta de los FT de cada mes contra los que salen en el control y, abajo, lo
// guardado que no cuadra. Reglas en domain/cuadre.js
import { cuentaMeses, revisarDatos } from '../domain/cuadre.js';
import { listaExpedientes } from '../domain/expedientes.js';
import { hoyLocal, MESES } from '../domain/trabajo.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';
import { areaVista, enAreaVista } from './trabajo.js';

const esc = s => escapeHtml(s ?? ''); const ic = i => `<i class="ic ic-${i}"></i>`;

// La revisión recorre todos los casos: solo se repite cuando cambian los datos, el día o el área
let clave = []; let hecho = null;
// filas: las de Control de casos (con el área elegida). { meses, grupos, n }: n es cuántos casos hay por revisar
export function cuadreVista(filas) {
  const hoy = hoyLocal(); const area = areaVista() || ''; const k = [state.campanas, state.reclamos, state.records, hoy, area];
  if (hecho && k.every((v, i) => v === clave[i])) return hecho;
  const enControl = new Set(filas.map(f => `${f.x.clave}|${f.x.id}`));
  const meses = cuentaMeses({ campanas: state.campanas, expedientes: listaExpedientes(state.reclamos, state.records, hoy), hoy }, enControl, area);
  const faltan = meses.flatMap(m => m.faltan.map(c => ({ ...c, texto: 'Es FT y no está en el control' })));
  const grupos = [...(faltan.length ? [{ k: 'faltan', titulo: 'Faltan en el control', nota: 'Salieron FT y no se les está dando seguimiento', casos: faltan }] : []),
    ...revisarDatos({ campanas: state.campanas, reclamos: state.reclamos, records: state.records, hoy }).map(g => ({ ...g, casos: g.casos.filter(enAreaVista) })).filter(g => g.casos.length)];
  clave = k; hecho = { meses, grupos, n: new Set(grupos.flatMap(g => g.casos.map(c => `${c.clave}|${c.id}`))).size };
  return hecho;
}

const nombreMes = (m, anio) => (m.k === 'reclamos' ? 'Reclamos' : `${MESES[m.mes - 1]}${m.anio === anio ? '' : ` ${m.anio}`}`);
export function renderCuadre({ meses, grupos }) {
  if (!meses.length && !grupos.length) return '<div class="empty"><i class="empty-icon ic ic-check"></i><div class="empty-text">Todavía no hay casos medidos para cuadrar.</div></div>';
  const anio = Number(hoyLocal().slice(0, 4)); const suma = k => meses.reduce((s, m) => s + m[k], 0); const ft = suma('ft'); const no = suma('noSube'); const faltan = ft - no - suma('control');
  const fila = m => { const mal = m.faltan.length; const nota = [mal ? cuantos(mal, 'falta en el control', 'faltan en el control') : '', m.noSube ? `${m.noSube} no se ${m.noSube === 1 ? 'sube' : 'suben'} al sistema` : '', m.sin && !m.clave ? `${m.sin} sin resultado` : ''].filter(Boolean).join(', ');
    const sin = m.sin && m.clave ? `<button type="button" class="eqf-link" onclick="verSinResultado(${jsArg(m.clave)})">${m.sin} sin resultado</button>` : '';
    return `<tr data-mes="${m.k}" class="${mal ? 'mal' : ''}"><th scope="row">${nombreMes(m, anio)}${nota ? `<small>${nota}</small>` : ''}${sin}</th><td>${m.medidos ?? '<span aria-label="Sin listado">–</span>'}</td><td>${m.ft}</td><td>${m.control}</td><td class="cua-ok">${ic(mal ? 'alerta' : 'check')}<span class="sr">${mal ? 'No cuadra' : 'Cuadra'}</span></td></tr>`; };
  const abrir = (c, g) => (g.k === 'remedicion' ? `abrirFT(${jsArg(c.clave)}, ${jsArg(c.id)}); verPasoFT('remedicion')` : ['fecha', 'cierre', 'seguia'].includes(g.k) ? `abrirFTDeCuadre(${jsArg(c.clave)}, ${jsArg(c.id)}, ${g.k === 'fecha'})` : c.clave === 'instalacion' ? `goToInstall(${jsArg(c.id)})` : c.clave === 'reclamo' ? `irAReclamo(${jsArg(c.id)})` : `irACaso(${jsArg(c.clave)}, ${jsArg(c.id)})`);
  const caso = (c, g) => { const texto = `<span><b>${esc(c.codigo)}</b><small>${esc([c.nombre, c.texto].filter(Boolean).join('. '))}</small></span>`;
    return `<div class="cua-c" data-codigo="${esc(c.codigo)}">${c.sinAbrir ? `<div class="avs-c">${texto}</div>` : `<button type="button" class="avs-c" onclick="${abrir(c, g)}">${texto}${ic('chevron-right')}</button>`}${c.quitable && ['repetido', 'oculto'].includes(g.k) ? `<button type="button" class="eqf-link" onclick="quitarDeCuadre(${jsArg(c.clave)}, ${jsArg(c.id)})" aria-label="Quitar ${esc(c.codigo)}">Quitar</button>` : ''}</div>`; };
  const cuenta = meses.length ? `<section class="eqf-caja"><div class="eqf-t"><span>${faltan ? `${cuantos(faltan, 'caso FT no está', 'casos FT no están')} en el control` : (ft - no === 1 ? 'El caso FT está en el control' : `Los ${ft - no} casos FT están en el control`)}</span></div>
    <table class="cua-t"><thead><tr><th></th><th scope="col">Medidos</th><th scope="col">FT</th><th scope="col">En control</th><th></th></tr></thead><tbody>${meses.map(fila).join('')}</tbody></table>
    <p class="cft-nota">Cuenta abiertos y cerrados. Los FT de cada mes tienen que ser los mismos que hay en el control.${meses.some(m => m.medidos === null) ? ' El guion es un mes sin su listado: no se sabe cuántos se midieron.' : ''}${suma('sin') ? ' Entre los que siguen sin resultado puede haber un FT: súbeles su TXT o marca que no se midieron.' : ''}</p></section>` : '';
  const secciones = grupos.map(g => `<section class="eqf-caja" data-grupo="${g.k}"><div class="eqf-t"><span>${g.titulo}<small>${g.casos.length}</small></span></div><p class="cft-nota">${g.nota}</p>${g.casos.map(c => caso(c, g)).join('')}</section>`).join('')
    || `<section class="eqf-caja"><div class="cua-bien">${ic('check')}<span>No hay nada por corregir: ni casos repetidos, ni fechas imposibles, ni cierres que no coincidan.</span></div></section>`;
  return `<div class="avs-cols cua"><div>${cuenta}</div><div>${secciones}</div></div>`;
}
