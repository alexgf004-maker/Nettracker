// Arrastrar y soltar (o pegar con Ctrl+V) archivos en cualquier pantalla (pedido del equipo).
// Donde la app pide un archivo no cambia nada: busca los <input type="file"> que se ven y les pone los archivos, como si
// se hubieran elegido con el botón (con una ventana abierta, solo los de esa ventana). Lo demás va a la lista que
// reconoce qué es cada uno (actions/archivos-recibidos.js).
// En el input: data-recibe="tipo" (con data-clave o data-caso si es de una campaña o un caso): lo que se suelta lejos de él
// se reconoce primero y solo se le entrega si es suyo. data-encima: solo recibe lo que se le suelta encima.
import { showToast } from './ui.js';

const zonaDe = input => input.closest('label') || input.parentElement;
const seVe = el => !!el && el.getClientRects().length > 0;
export const inputsVisibles = (raiz = document) => [...raiz.querySelectorAll('input[type="file"]')].filter(i => !i.disabled && seVe(zonaDe(i)));

// ¿El input acepta este archivo? (por extensión o tipo, según su accept)
export function acepta(accept, archivo) {
  const lista = String(accept || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!lista.length) return true;
  const nombre = String(archivo.name || '').toLowerCase(); const tipo = String(archivo.type || '').toLowerCase();
  return lista.some(a => (a.startsWith('.') ? nombre.endsWith(a) : a.endsWith('/*') ? tipo.startsWith(a.slice(0, -1)) : tipo === a));
}
// Mientras se arrastra el navegador solo dice el tipo, no el nombre
const EXTENSION = { 'text/plain': '.txt', 'application/pdf': '.pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx' };
const porTipo = dt => [...(dt.items || [])].filter(i => i.kind === 'file').map(i => ({ name: `x${EXTENSION[i.type] || ''}`, type: i.type }));

function cercano(lista, x, y) {
  const dist = i => { const r = zonaDe(i).getBoundingClientRect(); return Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom)); };
  return [...lista].sort((a, b) => dist(a) - dist(b))[0] || null;
}
// A dónde va lo que se suelta en ese punto: { input }, { nada } (hay una ventana y no lo recibe) o {} (se reconoce)
function destinoDe(archivos, x, y, debajo, arrastrando = false) {
  const ventana = [...document.querySelectorAll('.modal-overlay')].filter(seVe).at(-1); const lista = inputsVisibles(ventana || document);
  const sirve = i => arrastrando || archivos.some(f => acepta(i.accept, f));
  const encima = debajo instanceof Node ? lista.find(i => zonaDe(i).contains(debajo)) : null;
  if (encima && sirve(encima)) return { input: encima };
  if (ventana) { const input = cercano(lista.filter(sirve), x, y); return input ? { input } : { nada: true }; }
  const input = cercano(lista.filter(i => !i.dataset.recibe && !('encima' in i.dataset) && archivos.length && archivos.every(f => acepta(i.accept, f))), x, y);
  return input ? { input } : {};
}

// Pone los archivos en el input y avisa a la pantalla como si se hubieran elegido con el botón
export function entregarArchivos(input, archivos) {
  const validos = archivos.filter(f => acepta(input.accept, f));
  if (!validos.length) return showToast('Ese tipo de archivo no va aquí');
  const dt = new DataTransfer();
  (input.multiple ? validos : validos.slice(0, 1)).forEach(f => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  if (validos.length < archivos.length) showToast(`Se tomaron ${dt.files.length} de ${archivos.length} archivos (los demás no son del tipo que se pide aquí)`);
}

// Los archivos soltados, con lo que traen las carpetas (el navegador solo da las carpetas mientras dura el evento)
const MAXIMO = 1000;
function soltados(dt) {
  const entradas = [...(dt.items || [])].map(i => (i.kind === 'file' ? i.webkitGetAsEntry?.() : null)).filter(Boolean);
  if (!entradas.some(e => e.isDirectory)) return [...dt.files];
  const salida = []; const archivo = e => new Promise((ok, mal) => e.file(ok, mal)); const leer = l => new Promise((ok, mal) => l.readEntries(ok, mal));
  const recorrer = async e => {
    if (salida.length >= MAXIMO) return;
    if (e.isFile) { salida.push(await archivo(e)); return; }
    const l = e.createReader(); for (let lote = await leer(l); lote.length; lote = await leer(l)) for (const x of lote) await recorrer(x); // vienen de cien en cien
  };
  return (async () => { for (const e of entradas) await recorrer(e); return salida; })();
}

const conArchivos = e => [...(e.dataTransfer?.types || [])].includes('Files');
let marcada = null;
function marcar(zona, todo = false) {
  if (marcada !== zona) { marcada?.classList.remove('soltar-zona'); zona?.classList.add('soltar-zona'); marcada = zona; }
  document.body.classList.toggle('soltar-aqui', todo);
}
const enCampo = el => !!el && (el.isContentEditable || /^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(button|checkbox|file|radio|range|submit)$/.test(el.type)));

let puntero = { x: 0, y: 0 };
// recibir(archivos): los que van a la lista (archivos o una promesa con ellos, si vienen en carpetas)
export function instalarArrastrar(recibir) {
  const entregar = (input, archivos, todos = () => archivos) => ('todo' in input.dataset ? recibir(todos()) : entregarArchivos(input, archivos));
  window.addEventListener('pointermove', e => { puntero = { x: e.clientX, y: e.clientY }; }, { passive: true });
  window.addEventListener('dragover', e => {
    if (!conArchivos(e)) return;
    e.preventDefault(); // sin esto el navegador abre el archivo en lugar de soltarlo en la app
    const d = destinoDe(porTipo(e.dataTransfer), e.clientX, e.clientY, e.target, true);
    e.dataTransfer.dropEffect = d.nada ? 'none' : 'copy';
    marcar(d.input ? zonaDe(d.input) : null, !d.input && !d.nada);
  });
  window.addEventListener('dragleave', e => { if (!e.relatedTarget) marcar(null); });
  window.addEventListener('drop', e => {
    if (!conArchivos(e)) return;
    e.preventDefault(); marcar(null);
    const archivos = [...e.dataTransfer.files]; if (!archivos.length) return;
    const d = destinoDe(archivos, e.clientX, e.clientY, e.target);
    if (d.nada) return showToast('Esta ventana no recibe ese archivo: ciérrala y suéltalo otra vez');
    if (d.input) return entregar(d.input, archivos, () => soltados(e.dataTransfer));
    recibir(soltados(e.dataTransfer));
  });
  // Pegar archivos (p. ej. una captura de pantalla o un archivo copiado): va al lugar donde está el cursor
  window.addEventListener('paste', e => {
    const archivos = [...(e.clipboardData?.files || [])]; if (!archivos.length) return;
    const d = destinoDe(archivos, puntero.x, puntero.y, document.elementFromPoint(puntero.x, puntero.y));
    // Sin un lugar que lo pida se reconoce, menos al escribir o si también viene texto: ahí el pegado sigue normal
    if (!d.input && (d.nada || enCampo(document.activeElement) || e.clipboardData.types.includes('text/plain'))) return;
    e.preventDefault();
    if (d.input) entregar(d.input, archivos); else recibir(archivos);
  });
}
