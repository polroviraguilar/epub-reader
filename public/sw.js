// Build injects an immutable list of all static resources, including split chunks.
const VERSION = /*BUILD_VERSION*/ "dev";
const FILES = /*BUILD_FILES*/ [];
const SCOPE = self.registration.scope;
const PREVIEW = new URL(SCOPE).origin === 'http://127.0.0.1:4174';
const PREFIX = `lector-epub-v3:${SCOPE}:`;
const CACHE = PREFIX + VERSION;
const INDEX = new URL('index.html', SCOPE).href;
const URLS = new Set(FILES.map(path => new URL(path,SCOPE).href));
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...URLS])).then(()=>PREVIEW?self.skipWaiting():undefined));
  // Production waits for old tabs; local test candidate promotes once precache succeeds.
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(SCOPE)) return;
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async cache => {
      if(PREVIEW){try{const fresh=await fetch(request,{cache:'no-store'});if(fresh.ok)return fresh;}catch{/* offline fallback */}}
      return (await cache.match(INDEX)) || fetch(request);
    }));
  } else if (URLS.has(request.url)) {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
