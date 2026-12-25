// Resumen del mes para jefatura (domain/resumen-mes.js): la app lo redacta, se corrige si hace falta y se copia
import { state } from '../state.js';
import { copiarTexto } from '../ui.js';
import { escapeHtml } from '../utils.js';
import { listaExpedientes, todosFT } from '../domain/expedientes.js';
import { mesMas, resumenMes, textoResumen } from '../domain/resumen-mes.js';
import { hoyLocal } from '../domain/trabajo.js';
import { areaVista } from '../views/trabajo.js';
import { render } from '../views/render.js';
import { casosRed } from './historial-red.js';

// Se abre en el último mes terminado, que es el que se informa; con la flecha se pasa al que está en curso
export function abrirResumenMes() { state.resumenMes = { mes: mesMas(hoyLocal().slice(0, 7), -1), texto: null }; render(); }
export function cerrarResumenMes() { state.resumenMes = null; render(); }
export function resumenDelMes(mes = state.resumenMes.mes) {
  const hoy = hoyLocal();
  return resumenMes({ campanas: state.campanas, expedientes: listaExpedientes(state.reclamos, state.records, hoy), ft: todosFT(state.campanas, state.reclamos, state.records, hoy), casos: casosRed(), notas: state.notasRed || {} }, { mes, hoy, area: areaVista() || '' });
}
const corregido = u => u.texto !== null && u.texto !== textoResumen(resumenDelMes(u.mes));
export function moverResumenMes(n) {
  const u = state.resumenMes; if (corregido(u) && !confirm('Se pierde lo que corregiste. ¿Cambiar de mes?')) return;
  state.resumenMes = { mes: mesMas(u.mes, n), texto: null }; render();
}
export function corregirResumenMes(si) {
  const u = state.resumenMes; if (!si && corregido(u) && !confirm('Se pierde lo que corregiste. ¿Volver al texto de la app?')) return;
  u.texto = si ? textoResumen(resumenDelMes(u.mes)) : null; render(); if (si) document.getElementById('resumen-texto')?.focus();
}
export function setResumenMes(v) { state.resumenMes.texto = v; }
export function copiarResumenMes() {
  const u = state.resumenMes; const texto = u.texto ?? textoResumen(resumenDelMes(u.mes)); const [titulo, ...resto] = texto.trim().split(/\n\s*\n/);
  return copiarTexto(texto.trim(), 'Resumen copiado: pégalo en el correo', `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${[`<b>${escapeHtml(titulo)}</b>`, ...resto.map(p => escapeHtml(p).replace(/\n/g, '<br>'))].map(p => `<p style="margin:0 0 10pt">${p}</p>`).join('')}</div>`);
}
