// TradeLab service worker v1.9.11：程式檔「網路優先」（上線就拿最新版），離線才用快取；資料一律走網路
const CACHE = 'tradelab-1.9.11', KEEP = [CACHE, 'tradelab-data'];
const FILES = ['./', 'index.html', 'style.css', 'engine.js', 'dlab.js', 'analysis.js', 'loss.js', 'hist.js', 'kb.js', 'sig.js', 'zone.js', 'disc.js', 'model.js', 'stats.js', 'app.js', 'ref.json', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET' || u.pathname.endsWith('/tradelab-data.json')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
