// L'app si apre anche senza connessione. File del sito: prima la rete (chiedendo sempre se sono cambiati), poi la copia.
// Firebase da gstatic ha la versione nell'indirizzo: basta la copia.
const C = 'dovesta-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('dovesta-') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const tieni = async (req, res) => { if (res.ok) (await caches.open(C)).put(req, res.clone()); return res; };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(x => tieni(e.request, x))));
  else if (u.origin === location.origin) e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(x => tieni(e.request, x)).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
// Precarico: cosi' basta aprirla una volta
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['./', 'style.css', 'manifest.webmanifest', 'font/familjen.woff2', 'font/figtree.woff2', ...['app', 'archivio', 'mappa', 'modello', 'interno', 'pianta', 'tipi', 'geom', 'esempio', 'firebase-config'].map(f => `js/${f}.js`), ...['app', 'auth', 'database'].map(f => `https://www.gstatic.com/firebasejs/10.12.2/firebase-${f}.js`)]))));
