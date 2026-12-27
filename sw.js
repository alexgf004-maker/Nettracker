// Service worker de la app instalable. Siempre busca primero la versión nueva en internet (así no se queda pegada una
// versión vieja después de cada cambio) y solo usa lo guardado si no hay señal. Firebase, las fuentes y las librerías
// de otros sitios van directo a la red.
const CACHE = 'cpt-innova-v1';
// Librerías de versión fija (Firebase, Excel, mapas): no cambian nunca con la misma dirección, así que se usan las
// guardadas; con eso la app abre aunque no haya señal
const LIBRERIAS = 'cpt-librerias-v1';
const esLibreria = u => /^(www\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com)$/.test(u.hostname) && /[@/]\d+\.\d+\.\d+\//.test(u.pathname);

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'manifest.webmanifest', 'icons/senal-192.png', 'js/lib/lector-codigos.min.js'])).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(claves => Promise.all(claves.filter(k => ![CACHE, LIBRERIAS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (esLibreria(url)) {
    if (req.mode === 'no-cors') return; // sin permiso para leerla no se sabe si llegó bien
    e.respondWith(caches.open(LIBRERIAS).then(c => c.match(req.url).then(g => g || fetch(req).then(res => { if (res.ok) c.put(req.url, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(req, copia)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
