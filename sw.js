/* Web TV v1.0.6 — 画面の部品だけを保存。テレビの映像は保存しない */
const CACHE = 'webtv-v1.0.6';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'vendor/hls.min.js', 'vendor/mux.min.js', 'single.js', 'data/single.json', 'data/countries.json', 'data/index.country.m3u', 'data/index.category.m3u',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('webtv-v') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 配信・局リストは素通し
  // まずネットから最新を取り、つながらない時だけ保存分を使う
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
});
