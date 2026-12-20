// TradeLab service worker v1.0.1：程式檔快取優先，資料一律走網路
const CACHE = 'tradelab-1.0.1';
const FILES = ['./', 'index.html', 'style.css?v=1.0.1', 'engine.js?v=1.0.1', 'model.js?v=1.0.1', 'app.js?v=1.0.1', 'ref.json?v=1.0.1', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
