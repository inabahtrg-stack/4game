// Keeps the page itself on the phone, so that a referee can open it again without internet.
const CACHE = '4game-v2';
const findFiles = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[0]);

// The first visit is already over when this starts, so it fetches the page and its files itself.
async function savePage() {
  const cache = await caches.open(CACHE);
  await cache.add('/');
  const html = await (await cache.match('/')).text();
  const files = findFiles(html, /\/static\/[\w./-]+/g);
  await cache.addAll(files);
  for (const file of files.filter((f) => f.endsWith('.css'))) {
    const css = await (await cache.match(file)).text();
    await cache.addAll([...new Set(findFiles(css, /\/static\/media\/[\w./-]+(?:latin-\d[\w./-]+woff2|\.svg)/g))]);
  }
}
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(savePage()); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isFile = url.pathname.startsWith('/static/');
  if (!isFile && e.request.mode !== 'navigate') return;
  const key = isFile ? e.request : '/';
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (isFile && saved) return saved; // these names change with every version
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(key, res.clone());
      return res;
    } catch (err) {
      if (saved) return saved;
      throw err;
    }
  })());
});
