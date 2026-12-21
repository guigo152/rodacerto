// Service worker: o app abre na hora com os arquivos já salvos no aparelho e, ao mesmo
// tempo, confere no servidor se há versão nova. Se houver, ela é baixada em segundo plano
// e o app mostra "Nova versão do app — Atualizar" (ou ela já entra na próxima abertura).
const CACHE = 'controle-gastos-v17';
const SHELL = [
  './', './index.html', './styles.css', './config.js', './manifest.webmanifest',
  './vendor/supabase.js', './js/app.js', './js/calc.js', './js/parser.js', './js/store.js',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' ignora o cache do navegador, para não guardar arquivos antigos
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const version = (res) => res && (res.headers.get('etag') || res.headers.get('last-modified'));

// Ao achar versão nova, baixa o app inteiro de uma vez (evita misturar arquivos antigos e novos).
let updating = null;
function updateAll() {
  updating = updating || caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
    .then(notifyUpdate)
    .catch(() => {})
    .finally(() => { updating = null; });
  return updating;
}

async function notifyUpdate() {
  const clients = await self.clients.matchAll({ type: 'window' });
  clients.forEach((c) => c.postMessage({ type: 'app-updated' }));
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate';
  // A página guarda-se como './' (o retorno do login do Google traz ?code=... ou #...)
  const key = isPage ? new Request(new URL('./', self.registration.scope).href) : new Request(url.origin + url.pathname);

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(key);
    const fresh = fetch(key.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async (res) => {
      if (res.ok) {
        const changed = hit && version(hit) && version(res) && version(hit) !== version(res);
        await cache.put(key, res.clone());
        if (changed) await updateAll();
      }
      return res;
    });
    if (hit) {
      e.waitUntil(fresh.catch(() => {}));
      return hit;
    }
    return fresh.catch(async () => (await cache.match(new URL('./', self.registration.scope).href)) || Response.error());
  })());
});
