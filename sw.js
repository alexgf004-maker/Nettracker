// Service worker: la app abre completa sin señal o con señal muy débil.
// - Los archivos se guardan por juegos completos (index, css, js, íconos): nunca se mezclan los de dos versiones. La
//   fecha de index.html solo dice si conviene revisar: cambia en cada publicación (y de un servidor a otro) aunque los archivos
//   sean los mismos. Hay versión nueva solo si el contenido de algún archivo cambió: se compara la huella de todos.
// - Al abrir sale de una vez la versión guardada, sin esperar a la red: se publica seguido y esperar la nueva (hasta 6.5 s)
//   retrasaba casi todas las entradas. Si hay una nueva, baja completa por detrás y se le avisa a la ventana
//   (js/actions/version.js: entra sola si todavía no se ha tocado nada; si no, sale "Actualizar").
// - Si aún no hay nada guardado, o el servidor no dice la versión, todo va directo a internet como cualquier página.
// - Las librerías de versión fija (Firebase, Excel, mapas) y la letra se guardan aparte. Los datos no pasan por aquí.
const META = 'cpt-meta-v1'; const LIBRERIAS = 'cpt-librerias-v1'; const JUEGO = 'cpt-app-';
const REPASO = 12 * 60000;
const BASE = new URL('./', self.location.href).href;
const EXTRAS = ['js/lib/lector-codigos.min.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'];
const esLibreria = u => /^(www\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)$/.test(u.hostname) && /[@/]\d+\.\d+\.\d+\//.test(u.pathname);
const esLetra = u => /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);

// ── Apuntes: { juego, version, t, repasado, clientes: { id: juego } } ──
let apuntes = null; // en memoria: se consultan por cada archivo
const leerMeta = async () => { if (!apuntes) { const r = await (await caches.open(META)).match(BASE + '_meta'); apuntes ??= r ? await r.json() : {}; } return apuntes; };
let turno = Promise.resolve();
const cambiarMeta = fn => { turno = turno.then(async () => { const m = await leerMeta(); fn(m); await (await caches.open(META)).put(BASE + '_meta', new Response(JSON.stringify(m))); return m; }); return turno; };

const versionDe = r => r.headers.get('last-modified') || r.headers.get('etag') || '';
// El servidor reparte copias: una más vieja que la de aquí no es noticia, y dos copias de la misma publicación traen fechas
// con segundos de diferencia
const fecha = v => Date.parse(v); const MISMA = 60000;
const esVieja = (v, m) => fecha(v) < fecha(m.version); const otra = (a, b) => (fecha(a) && fecha(b) ? Math.abs(fecha(a) - fecha(b)) > MISMA : a !== b);
const huellaDe = async datos => [...new Uint8Array(await crypto.subtle.digest('SHA-256', datos))].map(b => b.toString(16).padStart(2, '0')).join('');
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
  const previa = await leerMeta(); if (previa.juego && esVieja(version, previa)) return previa.juego;
  const nombre = JUEGO + Date.now(); const c = await caches.open(nombre); const huellas = {};
  try {
    const vistos = new Set([BASE]); const cola = []; const pedir = href => { const u = href.split('#')[0]; if (!vistos.has(u)) { vistos.add(u); cola.push(u); } };
    await c.put(BASE, sinReuso(index.clone())); const portada = await index.text(); huellas[''] = await huellaDe(new TextEncoder().encode(portada)); piden(BASE, portada).forEach(pedir); EXTRAS.forEach(x => pedir(new URL(x, BASE).href));
    const uno = async href => {
      const u = new URL(href);
      if (u.origin !== self.location.origin) {
        if (!esLibreria(u) && !esLetra(u)) return;
        // Sin Firebase la app no abre: el juego no sirve. Lo demás (Excel, mapas, letra) se vuelve a intentar la otra vez
        return bajarLibreria(href).catch(e => { if (u.hostname === 'www.gstatic.com') throw e; });
      }
      if (!href.startsWith(BASE)) return;
      const r = await fetch(href, { cache: 'no-cache' }); if (!r.ok) throw new Error(`${r.status} ${href}`);
      const datos = await r.clone().arrayBuffer(); huellas[href.slice(BASE.length)] = await huellaDe(datos); await c.put(href, sinReuso(r));
      if (/\.(js|css|webmanifest)$/.test(u.pathname) && !u.pathname.includes('/lib/')) piden(href, new TextDecoder().decode(datos)).forEach(pedir);
    };
    const mano = async activo => { while (cola.length || activo.n) { const x = cola.shift(); if (!x) { await new Promise(ok => { setTimeout(ok, 5); }); continue; } activo.n++; try { await uno(x); } finally { activo.n--; } } };
    const activo = { n: 0 }; await Promise.all(Array.from({ length: 8 }, () => mano(activo)));
    // Si publicaron a media descarga, pueden venir archivos de las dos versiones: no sirve
    if (otra(versionDe(await pedirIndex()), version)) throw new Error('cambió la versión');
  } catch (e) { await caches.delete(nombre); throw e; }
  const huella = JSON.stringify(Object.entries(huellas).sort()); const antes = await leerMeta();
  // Los mismos archivos con otra fecha: sigue el juego de antes y no se avisa nada
  if (antes.huella === huella && antes.juego && await caches.has(antes.juego)) {
    await caches.delete(nombre); await cambiarMeta(m => { if (m.version === version) m.repasado = true; else Object.assign(m, { version, t: Date.now(), repasado: false }); }); return antes.juego;
  }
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
// El juego que toca: el de aquí, o el nuevo ya completo si algo cambió
async function revisar() {
  const v = versionDe(await pedirIndex()); const m = await leerMeta(); if (!v) return m.juego;
  // El servidor puede tardar unos minutos en repartir una publicación: se repasa una vez que todo sea de la misma
  if (m.juego && (esVieja(v, m) || v === m.version && (m.repasado || Date.now() - m.t <= REPASO))) return m.juego;
  return bajar();
}
async function buscarNueva(juego, id) {
  const nuevo = await revisar(); if (!nuevo || nuevo === juego) return;
  (id ? [await self.clients.get(id)] : await self.clients.matchAll()).forEach(c => c?.postMessage({ tipo: 'version-nueva', juego: nuevo }));
}
async function abrirApp(e) {
  const m = await leerMeta(); const juego = m.juego && await caches.has(m.juego) ? m.juego : null;
  const detras = p => e.waitUntil(p.catch(() => {}));
  if (!juego) { detras(bajar()); return fetch(e.request); }
  const r = await (await caches.open(juego)).match(BASE); if (!r) return fetch(e.request);
  await cambiarMeta(x => { (x.clientes ??= {})[e.resultingClientId || 'sin-id'] = { juego, t: Date.now() }; }); // hay navegadores que no dicen la ventana
  detras(limpiar().catch(() => {}).then(() => (navigator.onLine === false ? null : buscarNueva(juego, e.resultingClientId))));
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
  // 'actualizar': el botón, baja sin preguntar. 'revisar': solo si parece haber algo. nueva: la ventana que pregunta tiene otro juego
  const pedido = { actualizar: bajar, revisar }[e.data?.tipo]; if (!pedido) return;
  e.waitUntil((async () => {
    const m = await leerMeta(); const tiene = (m.clientes?.[e.source?.id] || m.clientes?.['sin-id'])?.juego || m.juego;
    const r = await pedido().then(j => ({ ok: true, nueva: !!j && !!tiene && j !== tiene }), () => ({ ok: false, nueva: false })); e.ports[0]?.postMessage(r);
  })());
});
self.addEventListener('fetch', e => {
  const req = e.request; const url = new URL(req.url); if (req.method !== 'GET') return;
  if (esLibreria(url) || esLetra(url)) return e.respondWith(deOtroSitio(e));
  if (!url.href.startsWith(BASE) || req.cache === 'no-store' || req.cache === 'reload') return;
  if (req.mode !== 'navigate') return e.respondWith(archivo(e));
  if (url.pathname === new URL(BASE).pathname || url.pathname === new URL('index.html', BASE).pathname) e.respondWith(abrirApp(e));
});
