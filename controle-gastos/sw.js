// Service worker: abre o app mesmo sem internet (os dados vêm do Supabase quando houver rede).
// Rede primeiro para os arquivos do app, para que atualizações apareçam logo.
const CACHE = 'controle-gastos-v5';
const SHELL = [
  './', './index.html', './styles.css', './config.js', './manifest.webmanifest',
  './vendor/supabase.js', './js/app.js', './js/calc.js', './js/parser.js', './js/store.js',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // cache: 'no-cache' faz o iPhone conferir sempre a versão nova no servidor
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});
