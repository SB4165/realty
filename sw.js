/* 앱 셸 캐시: 같은 출처 파일은 네트워크 우선, 실패 시 캐시 (API 요청은 건드리지 않음) */
const CACHE = 'realty-v2';
const SHELL = ['./', 'index.html', 'css/app.css?v=1', 'css/extra.css?v=2', 'js/config.js?v=1', 'js/grid.js?v=2', 'js/extra.js?v=2', 'js/app.js?v=2', 'js/calc.js?v=2',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then(r => r || caches.match('./')))
  );
});
