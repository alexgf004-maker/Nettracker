// Clase A de los equipos: la ventana para marcarlos por modelo (actions/clase-a.js), el Sí o No del formulario y el aviso
// cuando a una DA o DF le toca un equipo que no lo es
import { isAdmin } from '../config.js';
import { esPerturbacion } from '../domain/ft.js';
import { esClaseA, modeloEsClaseA, modelosInventario, planClaseA } from '../domain/inventario.js';
import { state } from '../state.js';
import { cuantos, escapeHtml, jsArg } from '../utils.js';

const esc = s => escapeHtml(s ?? '');
export const hayClaseA = () => state.equipos.some(esClaseA);
// ¿Este equipo no sirve para este caso? Sin ninguno marcado en el inventario no se sabe
export const noMidePerturbacion = (eq, codigo) => !!eq && !esClaseA(eq) && esPerturbacion({ codigo }) && hayClaseA();

export function renderClaseA() {
  const { marcas } = state.claseA; const n = planClaseA(state.equipos, marcas).length;
  const fila = m => {
    const tocado = m.clave in marcas; const si = tocado ? marcas[m.clave] : m.conA === m.n; const algunos = !tocado && m.conA > 0 && m.conA < m.n;
    return `<button type="button" class="memo-eq ${si ? 'sel' : ''}" role="checkbox" aria-checked="${algunos ? 'mixed' : si}" onclick="marcarClaseA(${jsArg(m.clave)}, ${!si})"><span class="memo-check">${si ? '<i class="ic ic-check"></i>' : ''}</span><span class="memo-eq-main"><b>${esc(m.nombre)}</b><small>${cuantos(m.n, 'equipo', 'equipos')}${algunos ? `, ${cuantos(m.conA, 'es clase A', 'son clase A')}` : ''}</small></span></button>`;
  };
  return `<div class="modal-overlay"><div class="modal hoja cft" role="dialog" aria-label="Equipos clase A"><div class="modal-head"><div><div class="modal-titulo">Equipos clase A</div><div class="page-sub">Solo ellos miden perturbaciones (DA y DF). Marca los modelos que lo son.</div></div><button class="modal-cerrar" onclick="cerrarClaseA()" title="Cerrar">✕</button></div>
    <div class="cft-form"><div class="ca-modelos">${modelosInventario(state.equipos).map(fila).join('') || '<p class="cft-nota">Todavía no hay equipos en el inventario.</p>'}</div>
      <button class="inst-prim" ${n ? '' : 'disabled'} onclick="guardarClaseA()">${n ? `Guardar en ${cuantos(n, 'equipo', 'equipos')}` : 'Guardar'}</button><button class="inst-prim sec" onclick="cerrarClaseA()">Cancelar</button></div></div></div>`;
}

// Formulario del equipo: sigue a los demás de su modelo mientras no se elija otra cosa
export const claseDelFormulario = f => f.claseA ?? modeloEsClaseA(f.modelo, state.equipos);
export const segmentoClaseA = f => [[true, 'Sí'], [false, 'No']].map(([v, l]) => { const on = claseDelFormulario(f) === v; return `<button type="button" class="${on ? 'active' : ''}" aria-pressed="${on}" onclick="setEF('claseA', ${v})">${l}</button>`; }).join('');

// Nueva instalación: aviso si el equipo elegido no mide el caso escrito
export function avisoClaseAHTML(codigo, equipoId) {
  const eq = state.equipos.find(e => e.id === equipoId);
  return noMidePerturbacion(eq, codigo) ? `<div class="aviso aviso-amarillo"><i class="ic ic-alerta"></i> ${esc(eq.serie)} no es clase A: no mide perturbaciones (DA y DF).</div>` : '';
}
// Mientras no haya ninguno marcado, donde hacen falta se pide marcarlos
export const pedirClaseA = () => `<div class="aviso aviso-amarillo ca-pedir"><i class="ic ic-alerta"></i><span>Las DA y DF solo se miden con equipos clase A y en el inventario no hay ninguno marcado.${isAdmin() ? '' : ' Pídele al administrador que los marque.'}</span>${isAdmin() ? '<button type="button" class="b b-g" onclick="abrirClaseA()">Marcarlos</button>' : ''}</div>`;
