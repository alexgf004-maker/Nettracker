// Utilidades de interfaz: toast, badges, abrir documentos, tema y monitor de conexión
import { state } from './state.js';

export function showToast(msg, { error = false } = {}) {
  clearTimeout(state.toastTimer);
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.toggle('toast-error', error);
  t.style.display = 'block';
  state.toastTimer = setTimeout(() => { t.style.display = 'none'; }, error ? 9000 : 3500);
}

// Copia un texto (con formato si se le pasa el html, para pegarlo en Outlook o en Word) y avisa
export async function copiarTexto(texto, aviso = 'Copiado', html = '') {
  try {
    if (html && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([texto], { type: 'text/plain' }) })]); return showToast(aviso); }
  } catch { /* sin permiso para el formato: se intenta solo el texto */ }
  try { await navigator.clipboard.writeText(texto); showToast(aviso); } catch { showToast('No se pudo copiar: selecciónalo y cópialo a mano'); }
}

export function abrirMemo(html) {
  abrirDoc(html, 'documento.html');
}

// ── BADGE HELPERS ──
export function badgeSt(st) {
  if (st === 'ACTIVO') return '<span class="badge badge-green">Activo</span>';
  if (st === 'PROXIMO') return '<span class="badge badge-yellow">Retiro próximo</span>';
  if (st === 'VENCIDO') return '<span class="badge badge-red badge-vencido"><i class=ic-alerta></i> Vencido</span>';
  if (st === 'PROGRAMADO') return '<span class="badge" style="background:#f3f0ff;color:#7c3aed">Programado</span>';
  return '<span class="badge badge-gray">Retirado</span>';
}

export function accentColor(st) { return st === 'ACTIVO' ? 'var(--green)' : st === 'PROXIMO' ? 'var(--yellow)' : 'var(--gray)'; }

// ── DOC HELPERS ──
export function abrirDoc(html, filename) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, '_blank');
  setTimeout(() => {
    if (!win || win.closed) {
      const a = document.createElement('a');
      a.href = url; a.download = filename;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    }
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, 800);
}

export function descargarDoc(html, filename) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function initTheme() {
  try {
    const t = localStorage.getItem('cpt_theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', t);
  } catch(e) {}
}
