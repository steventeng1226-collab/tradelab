// TradeLab service worker v1.0.3：程式檔快取優先，資料一律走網路
const CACHE = 'tradelab-1.0.3';
const FILES = ['./', 'index.html', 'style.css?v=1.0.3', 'engine.js?v=1.0.3', 'model.js?v=1.0.3', 'stats.js?v=1.0.3', 'app.js?v=1.0.3', 'ref.json?v=1.0.3', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
