// Funciona sin conexión: guarda la app en caché. Cambia VERSION al publicar cambios.
const VERSION = 'salidas-v1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'js/app.js', 'js/motor.js', 'js/parte.js',
  'js/vendor/jszip.min.js', 'js/vendor/pdf-lib.min.js', 'js/vendor/pdf.min.js', 'js/vendor/pdf.worker.min.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-512-maskable.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Red primero (para recibir actualizaciones) y caché si no hay cobertura.
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(ca => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
});
