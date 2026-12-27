// Service worker: la app abre completa sin señal o con señal muy débil.
// - Los archivos se guardan por juegos completos (index, css, js, íconos): nunca se mezclan los de dos versiones. La
//   versión es la fecha (o la huella) de index.html, que cambia con cada publicación.
// - Al abrir se pregunta si hay versión nueva. Si la hay se espera un momento a tenerla completa; si no alcanza, se abre
//   la guardada y la nueva termina de bajar por detrás (js/actions/version.js avisa y con "Actualizar" entra).
// - Si aún no hay nada guardado, o el servidor no dice la versión, todo va directo a internet como cualquier página.
// - Las librerías de versión fija (Firebase, Excel, mapas) y la letra se guardan aparte. Los datos no pasan por aquí.
const META = 'cpt-meta-v1'; const LIBRERIAS = 'cpt-librerias-v1'; const JUEGO = 'cpt-app-';
const ESPERA_AVISO = 2500; const ESPERA_NUEVA = 4000; const REPASO = 12 * 60000;
const BASE = new URL('./', self.location.href).href;
const EXTRAS = ['js/lib/lector-codigos.min.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'];
const esLibreria = u => /^(www\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)$/.test(u.hostname) && /[@/]\d+\.\d+\.\d+\//.test(u.pathname);
const esLetra = u => /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);

// ── Apuntes: { juego, version, t, repasado, clientes: { id: juego } } ──
let apuntes = null; // en memoria: se consultan por cada archivo
const leerMeta = async () => { if (!apuntes) { const r = await (await caches.open(META)).match(BASE + '_meta'); apuntes ??= r ? await r.json() : {}; } return apuntes; };
let turno = Promise.resolve();
const cambiarMeta = fn => { turno = turno.then(async () => { const m = await leerMeta(); fn(m); await (await caches.open(META)).put(BASE + '_meta', new Response(JSON.stringify(m))); return m; }); return turno; };

const conLimite = (p, ms) => Promise.race([p, new Promise((_, mal) => { setTimeout(() => mal(new Error('tarde')), ms); })]);
const versionDe = r => r.headers.get('last-modified') || r.headers.get('etag') || '';
const pedirIndex = () => fetch(BASE, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('index'); return r; });

// ── Bajar un juego completo siguiendo lo que cada archivo pide ──
const DIRECCION = /["'](https:\/\/(?:www\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)\/[^"'\s]+@?\d+\.\d+\.\d+\/[^"'\s]+\.(?:js|css))["']/g;
function piden(url, texto) {
  const l = []; const mas = (re, base = url) => { for (const m of texto.matchAll(re)) l.push(new URL(m[1], base).href); };
  if (url === BASE) { mas(/(?:src|href)="([^"]+)"/g); }
  else if (/\.css$/.test(new URL(url).pathname)) mas(/url\(\s*['"]?((?!data:)[^'")]+)/g);
  else if (/\.js$/.test(new URL(url).pathname)) { mas(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g); mas(DIRECCION); }
  else if (/\.webmanifest$/.test(new URL(url).pathname)) mas(/"src"\s*:\s*"([^"]+)"/g);
  return l;
}
async function bajarLibreria(href) {
  const c = await caches.open(LIBRERIAS); if (await c.match(href)) return;
  const r = await fetch(href, { mode: 'cors', credentials: 'omit' }); if (!r.ok) throw new Error(href); await c.put(href, r.clone());
  if (new URL(href).hostname === 'fonts.googleapis.com') await Promise.all([...(await r.text()).matchAll(/url\((https:[^)]+)\)/g)].map(m => bajarLibreria(m[1]).catch(() => {})));
}
// Sin esto el navegador reusa por su cuenta el archivo de la versión anterior al recargar, sin preguntar aquí
function sinReuso(r) { const h = new Headers(r.headers); h.set('cache-control', 'no-cache'); ['content-encoding', 'content-length'].forEach(k => h.delete(k)); return new Response(r.body, { status: 200, headers: h }); }
let bajando = null; // una descarga a la vez
const bajar = () => { bajando ??= bajarJuego().finally(() => { bajando = null; }); return bajando; };
async function bajarJuego() {
  const index = await pedirIndex(); const version = versionDe(index); if (!version) return null;
  const nombre = JUEGO + Date.now(); const c = await caches.open(nombre); const huellas = {};
  try {
    const vistos = new Set([BASE]); const cola = []; const pedir = href => { const u = href.split('#')[0]; if (!vistos.has(u)) { vistos.add(u); cola.push(u); } };
    await c.put(BASE, sinReuso(index.clone())); piden(BASE, await index.text()).forEach(pedir); EXTRAS.forEach(x => pedir(new URL(x, BASE).href));
    const uno = async href => {
      const u = new URL(href);
      if (u.origin !== self.location.origin) {
        if (!esLibreria(u) && !esLetra(u)) return;
        // Sin Firebase la app no abre: el juego no sirve. Lo demás (Excel, mapas, letra) se vuelve a intentar la otra vez
        return bajarLibreria(href).catch(e => { if (u.hostname === 'www.gstatic.com') throw e; });
      }
      if (!href.startsWith(BASE)) return;
      const r = await fetch(href, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status} ${href}`);
      huellas[href.slice(BASE.length)] = r.headers.get('etag') || r.headers.get('last-modified') || ''; await c.put(href, sinReuso(r.clone()));
      if (/\.(js|css|webmanifest)$/.test(u.pathname) && !u.pathname.includes('/lib/')) piden(href, await r.text()).forEach(pedir);
    };
    const mano = async activo => { while (cola.length || activo.n) { const x = cola.shift(); if (!x) { await new Promise(ok => { setTimeout(ok, 5); }); continue; } activo.n++; try { await uno(x); } finally { activo.n--; } } };
    const activo = { n: 0 }; await Promise.all(Array.from({ length: 8 }, () => mano(activo)));
    // Si publicaron a media descarga, pueden venir archivos de las dos versiones: no sirve
    if (versionDe(await pedirIndex()) !== version) throw new Error('cambió la versión');
  } catch (e) { await caches.delete(nombre); throw e; }
  const huella = JSON.stringify(Object.entries(huellas).sort()); const antes = await leerMeta();
  if (antes.version === version && antes.huella === huella && antes.juego) { await caches.delete(nombre); await cambiarMeta(m => { m.repasado = true; }); return antes.juego; }
  await cambiarMeta(m => { Object.assign(m, { juego: nombre, version, huella, t: Date.now(), repasado: false }); }); await limpiar(); return nombre;
}
// Se quitan los juegos que ya nadie usa: ni es el de ahora ni lo tiene una ventana abierta
async function limpiar() {
  const vivas = new Set((await self.clients.matchAll({ includeUncontrolled: true })).map(c => c.id));
  const m = await cambiarMeta(x => { x.clientes = Object.fromEntries(Object.entries(x.clientes || {}).filter(([id, y]) => vivas.has(id) || id === 'sin-id' || Date.now() - (y.t || 0) < 60000)); });
  const usan = new Set([m.juego, ...Object.values(m.clientes).map(x => x.juego)]);
  await Promise.all((await caches.keys()).filter(k => k.startsWith(JUEGO) && !usan.has(k) && Date.now() - Number(k.slice(JUEGO.length)) > 60000).map(k => caches.delete(k)));
}

// ── Abrir la app ──
async function abrirApp(e) {
  const m = await leerMeta(); const juego = m.juego && await caches.has(m.juego) ? m.juego : null;
  const detras = p => e.waitUntil(p.catch(() => {}));
  if (!juego) { detras(bajar()); return fetch(e.request); }
  let usar = juego;
  try {
    if (navigator.onLine === false) throw new Error('sin señal');
    const v = versionDe(await conLimite(pedirIndex(), ESPERA_AVISO));
    if (v && v !== m.version) { const p = bajar(); detras(p); usar = await conLimite(p, ESPERA_NUEVA) || juego; }
    // El servidor puede tardar unos minutos en repartir una publicación: se repasa una vez que todo sea de la misma
    else if (v && !m.repasado && Date.now() - m.t > REPASO) detras(bajar());
  } catch (x) { /* sin señal, muy débil o la nueva aún no termina: la guardada */ }
  const r = await (await caches.open(usar)).match(BASE); if (!r) return fetch(e.request);
  await cambiarMeta(x => { (x.clientes ??= {})[e.resultingClientId || 'sin-id'] = { juego: usar, t: Date.now() }; }); // hay navegadores que no dicen la ventana
  detras(limpiar());
  return r;
}
async function archivo(e) {
  const m = await leerMeta(); const juego = (m.clientes?.[e.clientId] || m.clientes?.['sin-id'])?.juego; const req = e.request;
  if (!juego) { // la página se abrió directo de internet
    try { return await fetch(req); } catch (x) { return (m.juego && await (await caches.open(m.juego)).match(req, { ignoreSearch: true })) || Response.error(); }
  }
  if (!await caches.has(juego)) return fetch(req);
  const c = await caches.open(juego); const g = await c.match(req, { ignoreSearch: true }); if (g) return g;
  const r = await fetch(req); if (r.ok) c.put(req, r.clone()).catch(() => {}); return r;
}
async function deOtroSitio(e) {
  const c = await caches.open(LIBRERIAS); const g = await c.match(e.request.url); if (g) return g;
  if (e.request.mode === 'no-cors') return fetch(e.request); // sin permiso para leerla no se sabe si llegó bien: no se guarda
  const r = await fetch(e.request); if (r.ok) c.put(e.request.url, r.clone()).catch(() => {}); return r;
}

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(bajar().catch(() => {})); });
self.addEventListener('activate', e => { e.waitUntil(caches.delete('cpt-innova-v1').then(() => self.clients.claim())); });
self.addEventListener('message', e => {
  if (e.data?.tipo === 'actualizar') e.waitUntil(bajar().then(() => true, () => false).then(ok => e.ports[0]?.postMessage({ ok })));
});
self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url); if (req.method !== 'GET') return;
  if (esLibreria(url) || esLetra(url)) return e.respondWith(deOtroSitio(e));
  if (!url.href.startsWith(BASE) || req.cache === 'no-store' || req.cache === 'reload') return;
  if (req.mode !== 'navigate') return e.respondWith(archivo(e));
  if (url.pathname === new URL(BASE).pathname || url.pathname === new URL('index.html', BASE).pathname) e.respondWith(abrirApp(e));
});
