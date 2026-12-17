/* Funcionamiento sin conexión: la app se guarda en el iPad y los datos se
   actualizan desde la red cuando hay internet (si no, se usa la última copia). */
const VERSION = 'ncp-v36';
const APP = [
  './', 'index.html', 'css/app.css', 'js/app.js', 'js/importador.js', 'js/exportar.js', 'js/asistente.js', 'js/revisor.js', 'js/poa.js', 'js/normas-nucleo.js', 'js/normas.js', 'vendor/anthropic-sdk.min.js',
  'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/jspdf.umd.min.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'data/fuentes.json', 'data/novedades.json', 'data/contraloria.json', 'data/meta.json', 'data/docs/nci.json', 'data/revision.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // la API de Claude va directo a la red
  if (url.pathname.startsWith('/_acceso')) return; // control de acceso: siempre a la red
  const esDato = url.pathname.includes('/data/');
  const esApp = /\.(html|css|js)$/.test(url.pathname) || url.pathname.endsWith('/');
  if (esDato || esApp) {
    // Red primero: siempre la versión más reciente si hay internet.
    e.respondWith(
      fetch(e.request, esApp ? { cache: 'no-cache' } : undefined).then(r => {
        // Sesión vencida: el portero redirige a la página de acceso (no se guarda en la copia).
        if (r.redirected) return Response.redirect(r.url, 302);
        if (r.ok) { const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); }
        return r;
      }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
  } else {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
  }
});
