// Lista con ficha (Equipos e Instalaciones): en la compu van lado a lado; en el celular la ficha reemplaza a la lista,
// se abre desde arriba y al volver la lista queda donde estaba
import { state } from '../state.js';
import { render } from '../views/render.js';

export const ladoALado = () => matchMedia('(min-width: 1024px)').matches;
let alturaLista = 0;
export function abrirFicha(cambiar) {
  if (state.view === 'lista') alturaLista = window.scrollY;
  cambiar(); render();
  if (!ladoALado()) window.scrollTo(0, 0);
}
export function cerrarFicha(cambiar) {
  cambiar(); render();
  if (!ladoALado()) window.scrollTo(0, alturaLista);
}
