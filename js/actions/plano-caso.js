// El dibujo del caso para el memo (paso Memo del estudio): elegirlo entre los guardados de Dibujar, ir a dibujarlo y volver.
// Se guarda en estudio/dibujo = { id, nombre, plano, bdi } (plano y bdi: false si no van en el Word)
import { db, get, ref, update } from '../firebase.js';
import { state } from '../state.js';
import { prepararDibujo } from '../domain/plano-caso.js';
import { pngDeSvg } from '../svg-png.js';
import { render } from '../views/render.js';
import { cargarBorrador, cargarEnDibujo } from './dibujo.js';
import { datosEstudio, rutaEstudio } from './estudio.js';
import { esperarNodo } from '../data/sync.js';

async function leer(id, codigo) {
  await esperarNodo('dibujos');
  const nombre = state.dibujos?.[id]?.nombre || ''; if (!state.dibujos?.[id]) return { falta: true };
  try { const s = await get(ref(db, `dibujosDatos/${id}`)); return s.exists() ? prepararDibujo(s.val(), { codigo, nombre }) : { falta: true }; } catch { return { error: true, nombre }; }
}
const codigoDe = e => e.codigo || (e.tipo === 'reclamo' ? state.reclamos?.[e.id]?.codigo : state.campanas?.[e.clave]?.casos?.[e.id]?.codigo) || '';
// Lo leído para el estudio abierto; si todavía no, lo pide y la pantalla se vuelve a pintar al llegar
export function dibujoDelCaso(e = state.estudio) {
  const id = datosEstudio(e)?.dibujo?.id; if (!e || !id) return null;
  if (e.dibujo?.id === id) return e.dibujo.x;
  e.dibujo = { id, x: { cargando: true } };
  leer(id, codigoDe(e)).then(x => { if (e.dibujo?.id !== id) return; e.dibujo.x = x; if (state.estudio === e) render(); });
  return e.dibujo.x;
}
// Al descargar se lee otra vez: un compañero pudo cambiarlo. imagenPlano pone la hoja como imagen en su bloque
export async function dibujoAlDia(e = state.estudio) {
  const id = datosEstudio(e)?.dibujo?.id; if (!id) return null;
  const x = await leer(id, codigoDe(e)); e.dibujo = { id, x }; return x;
}
export async function imagenPlano(bloques) {
  const b = bloques.find(x => x.plano); if (!b) return;
  const blob = await pngDeSvg(b.svg, b.ancho, b.alto, { tipo: 'image/jpeg', calidad: 0.92 }); b.png = new Uint8Array(await blob.arrayBuffer()); b.ext = 'jpeg'; delete b.svg;
}

export function elegirDibujoCaso(id) {
  const e = state.estudio; if (!e) return;
  update(ref(db, rutaEstudio(e)), { dibujo: id ? { id, nombre: state.dibujos?.[id]?.nombre || '' } : null }); render();
}
export function setDibujoCaso(clave, valor) {
  const e = state.estudio; if (!e) return;
  update(ref(db, `${rutaEstudio(e)}/dibujo`), { [clave]: !!valor });
}
// Ir a Dibujar con el dibujo del caso, o con uno nuevo si todavía no hay. paraCaso: para volver al memo y enlazarlo al guardar
export async function dibujarCaso(id = '') {
  const e = state.estudio; if (!e) return;
  const c = e.tipo === 'reclamo' ? state.reclamos?.[e.id] : state.campanas?.[e.clave]?.casos?.[e.id];
  const paraCaso = { tipo: e.tipo, clave: e.clave, id: e.id, codigo: codigoDe(e), trafoCaso: e.trafoCaso || '', tab: e.tab, ruta: rutaEstudio(e) };
  const d = state.dibujo ??= cargarBorrador(); // lo que ya estaba abierto (o como borrador) sigue si es de este caso
  const abierto = id ? d.proyecto?.id === id : !d.proyecto && d.paraCaso?.ruta === paraCaso.ruta;
  if (!abierto) {
    if (id) { if (!(await window.abrirProyectoDib(id))) return; } else {
      if ((d.proyecto ? d.sinGuardar : d.elementos.length || d.fondo) && !confirm(`¿Empezar el plano de ${paraCaso.codigo || 'este caso'}? El dibujo que tienes abierto tiene cambios sin guardar y se reemplaza.`)) return;
      cargarEnDibujo({ lamina: { proyecto: paraCaso.codigo, subtitulo: String(c?.direccion || '').slice(0, 60) } });
    }
  }
  state.dibujo.paraCaso = paraCaso; window.switchTab('dibujar');
}
// De vuelta al memo: antes guarda lo pendiente (sin proyecto, pide el nombre y vuelve al guardarlo)
export async function volverAlMemo() {
  const d = state.dibujo; const c = d?.paraCaso; if (!c) return;
  if (d.elementos.length || d.fondo) {
    if (!d.proyecto) { state.dibVolver = true; return window.setVistaProyectosDib('guardar'); }
    if (d.sinGuardar) { await window.guardarProyectoDib(); if (d.sinGuardar) return; }
  }
  state.dibVolver = false; window.switchTab(c.tab); window.abrirEstudio(c.tipo, c.clave, c.id, { codigo: c.codigo, trafoCaso: c.trafoCaso, ir: 'memo' });
}
