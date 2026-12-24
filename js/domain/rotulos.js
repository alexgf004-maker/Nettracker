// Acomodo de rótulos (el plano del memo y el lienzo de Dibujar): cada rótulo prueba lugares alrededor de su punto; se colocan todos y luego se reacomodan varias
// veces, cada uno sabiendo dónde quedaron los demás, hasta que ninguno tape a otro, a un símbolo ni a la red
export const choca = (a, b, m = 3) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
const encima = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + 3) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + 3);
// ¿El segmento toca el rectángulo? (recorte de Liang-Barsky); devuelve cuánto lo cruza, en px
export function cruza(r, [ax, ay], [bx, by], m = 3) {
  let t0 = 0; let t1 = 1; const dx = bx - ax; const dy = by - ay;
  for (const [p, q] of [[-dx, ax - (r.x - m)], [dx, r.x + r.w + m - ax], [-dy, ay - (r.y - m)], [dy, r.y + r.h + m - ay]]) { if (!p) { if (q < 0) return 0; } else { const t = q / p; if (p < 0) { if (t > t1) return 0; if (t > t0) t0 = t; } else { if (t < t0) return 0; if (t < t1) t1 = t; } } }
  return (t1 - t0) * Math.hypot(dx, dy);
}
const ANG = Array.from({ length: 24 }, (_, k) => (k * 15 * Math.PI) / 180); const LEJOS = [12, 20, 32, 48, 68, 92, 120, 155, 195];
// orilla del rectángulo más cercana al punto (hasta ahí llega la guía)
export const orilla = (r, [x, y]) => [Math.max(r.x, Math.min(x, r.x + r.w)), Math.max(r.y, Math.min(y, r.y + r.h))];
// items: { p, w, h, de, r?, inicio?, linea?, sep?, omitible? } (inicio: dónde está; se queda ahí si no estorba)
// fijos: { x, y, w, h, de? } (no se mueven); lineas: [[a, b]]; area: la hoja. Devuelve Map(item → { x, y, w, h, guia, c })
export function acomodar(items, fijos, lineas, area, vueltas = 5) {
  const cajas = new Map(); // item → rectángulo
  const costo = (r, it) => {
    let c = 0; if (r.x < area.x + 5 || r.y < area.y + 5 || r.x + r.w > area.x + area.w - 5 || r.y + r.h > area.y + area.h - 5) c += 9000;
    fijos.forEach(q => { if (q.de !== it.de && choca(r, q)) c += 700 + encima(r, q) * 3; else if (q.de === it.de && choca(r, q, 0)) c += 500; });
    cajas.forEach((q, o) => { if (o !== it && choca(r, q)) c += 700 + encima(r, q) * 3; });
    lineas.forEach(([a, b]) => { const z = cruza(r, a, b); if (z) c += 160 + z * 6; });
    if (r.guia) { const [a, b] = [it.p, orilla(r, it.p)]; cajas.forEach((q, o) => { if (o !== it && cruza(q, a, b, 0)) c += 260; }); fijos.forEach(q => { if (q.de !== it.de && cruza(q, a, b, 0)) c += 160; }); lineas.forEach(([m, n]) => { if (corta(a, b, m, n)) c += 26; }); }
    return c;
  };
  // Donde está, si no estorba; si quedó lejos de su punto, con una guía larga, vale más uno cercano
  const inicio = it => { const r = { ...it.inicio, w: it.w, h: it.h }; const lejos = it.linea ? 0 : Math.hypot(...orilla(r, it.p).map((v, i) => v - it.p[i])) - (it.r || 0); return { ...r, guia: lejos > 24, extra: lejos > 45 ? 75 : 0 }; };
  const lugares = it => (it.inicio ? [inicio(it), ...alrededor(it).map(r => ({ ...r, extra: r.extra + 30 }))] : alrededor(it));
  const alrededor = it => {
    if (it.linea) { const [[ax, ay], [bx, by]] = it.linea; const L = Math.hypot(bx - ax, by - ay) || 1; const nx = -(by - ay) / L; const ny = (bx - ax) / L; const o = Math.abs(nx) * it.w / 2 + Math.abs(ny) * it.h / 2 + (it.sep || 7); return [0.5, 0.4, 0.6, 0.3, 0.7].flatMap((f, i) => [1, -1].flatMap(s => [0, 7].map(e => { const cx = ax + (bx - ax) * f + nx * (o + e) * s; const cy = ay + (by - ay) * f + ny * (o + e) * s; return { x: cx - it.w / 2, y: cy - it.h / 2, w: it.w, h: it.h, extra: i * 6 + e }; }))); }
    return LEJOS.flatMap((dd, i) => ANG.map(a => { const ux = Math.cos(a); const uy = Math.sin(a); const q = Math.min(Math.abs(ux) > 1e-6 ? (it.w / 2) / Math.abs(ux) : 1e9, Math.abs(uy) > 1e-6 ? (it.h / 2) / Math.abs(uy) : 1e9); const cx = it.p[0] + ux * (dd + (it.r || 0) + q); const cy = it.p[1] + uy * (dd + (it.r || 0) + q); const arriba = Math.abs(((a * 180) / Math.PI) % 90) < 1 ? 0 : 5; return { x: cx - it.w / 2, y: cy - it.h / 2, w: it.w, h: it.h, guia: dd + (it.r || 0) > 24, extra: i * i * 5 + i * 12 + arriba }; }));
  };
  const poner = it => { let m = null; (it.opc ??= lugares(it)).forEach(r => { if (m && r.extra >= m.c) return; const c = r.extra + costo(r, it); if (!m || c < m.c) m = { ...r, c }; }); cajas.set(it, m); return m; };
  items.forEach(poner);
  for (let v = 0; v < vueltas; v++) { let cambio = false; items.forEach(it => { const a = cajas.get(it); cajas.delete(it); const b = poner(it); if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 0.5) cambio = true; }); if (!cambio) break; }
  // Lo que se puede omitir (los metros) y sigue estorbando, se omite; sus vecinos pueden aprovechar el lugar
  items.filter(it => it.omitible).sort((a, b) => cajas.get(b).c - cajas.get(a).c).forEach(it => { const r = cajas.get(it); cajas.delete(it); if (costo(r, it) < 150) cajas.set(it, r); });
  return cajas;
}
const corta = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
