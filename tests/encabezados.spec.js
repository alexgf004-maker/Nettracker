// Encabezado común (propuesta C): el azul de arriba baja hasta el título, los números van montados encima y nada se encima ni se sale
const { test, expect } = require('@playwright/test'); const { abrirApp, cerrarAlerta } = require('./helpers');
const PANTALLAS = ['campanas', 'reclamos', 'requerimientos', 'ft', 'control', 'red', 'firmar', 'codigos', 'agenda', 'visitas', 'instalaciones', 'inventario', 'validaciones', 'mapa', 'practica', 'carga', 'levantamiento', 'graficar', 'telefono'];
const CON_NUMEROS = ['reclamos', 'requerimientos', 'ft', 'red', 'codigos', 'instalaciones', 'inventario', 'validaciones', 'mapa', 'carga'];

for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1366, 768]]) test(`encabezado de cada sección a ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await abrirApp(page, { usuario: 'David García' }); await cerrarAlerta(page); await page.addStyleTag({ content: '.content{animation:none!important}' });
  for (const t of PANTALLAS) {
    const r = await page.evaluate(t => {
      switchTab(t); scrollTo(0, 0); const b = document.querySelector('.banda'); if (!b) return { sin: true }; const R = e => e.getBoundingClientRect(); const B = R(b); const n = b.querySelector('.cab-n'); const toca = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
      const sig = b.nextElementSibling; const fuera = [...b.querySelectorAll('h1, .hero-sub, .segmento, summary, .cab-n, .cab-n *')].filter(e => e.getClientRects().length && (R(e).left < 0 || R(e).right > document.documentElement.clientWidth + 1)).map(e => e.className || e.tagName);
      return { ancho: document.documentElement.scrollWidth - document.documentElement.clientWidth, hueco: Math.round(B.top - parseFloat(getComputedStyle(b, '::before').top) * -1 - R(document.querySelector('header')).bottom), numeros: !!n, monta: n ? R(n).top < B.bottom && R(n).bottom > B.bottom + 20 : null,
        encima: [b.querySelector('.segmento'), b.querySelector('summary')].some(e => e && toca(R(b.querySelector('h1')), R(e))), sigue: sig && sig.getClientRects().length ? toca(R(n || b), R(sig)) : false, fuera, cortados: [...b.querySelectorAll('.cab-n span, .cab-n b, h1')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.textContent) };
    }, t);
    expect(r, `${t} a ${width}`).toEqual({ ancho: 0, hueco: 0, numeros: CON_NUMEROS.includes(t), monta: CON_NUMEROS.includes(t) ? true : null, encima: false, sigue: false, fuera: [], cortados: [] });
  }
  // El menú ⋯ se abre por encima de los números y de lo que sigue
  for (const t of ['ft', 'control']) { await page.evaluate(k => switchTab(k), t); await page.locator('.banda .ctl-reportes summary').click(); expect(await page.evaluate(() => [...document.querySelectorAll('.banda .ctl-reportes-menu .hero-btn')].filter(e => { const r = e.getBoundingClientRect(); return r.bottom < innerHeight && !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).length), t).toBe(0); }
});
