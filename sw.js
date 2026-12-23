/* Web TV v1.0.30 — 画面の部品だけを保存。テレビの映像は保存しない */
const CACHE = 'webtv-v1.0.30';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'vendor/hls.js', 'vendor/mux.js', 'single.js', 'data/single.json', 'data/countries.json', 'data/parts.json', 'data/country1.m3u', 'data/country2.m3u', 'data/country3.m3u', 'data/country4.m3u', 'data/category1.m3u', 'data/category2.m3u', 'data/category3.m3u', 'data/category4.m3u', 'data/freetv1.m3u', 'data/langs.json', 'data/extra1.m3u', 'data/morenexonic1.m3u', 'data/morenexonic2.m3u', 'data/morefreecast1.m3u',
  'manifest.webmanifest', 'icons/icon192.png', 'icons/icon512.png', 'icons/appleicon.png'];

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
  if (/\/vendor\/ort\/wasm\d+\.bin$/.test(url.pathname)) return; // 音声認識の部品はアプリ側でつないで保存するので二重に保存しない
  // まずネットから最新を取り、つながらない時だけ保存分を使う
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
});
