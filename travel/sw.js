const cacheName = 'sara-travel-shell-v3';
const scope = self.registration.scope;
const optionsUrl = new URL('firebase-options.js', scope).href;
const shell = [
  'index.html',
  'travel.css',
  'travel.js',
  'schedule.js',
  'sample.js',
  'intent.js',
  'firebase-app.js',
  'firebase-ai.js',
  'firebase-options.js',
  'manifest.webmanifest',
].map((path) => new URL(path, scope).href);
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(shell))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
// Public Firebase options can change after the reader was first saved.
async function currentOptions(request) {
  const cache = await caches.open(cacheName);
  let response;
  try {
    response = await fetch(request, { cache: 'no-cache' });
  } catch (error) {
    const saved = await cache.match(optionsUrl);
    if (saved) return saved;
    throw error;
  }
  if (response.ok) {
    await cache.put(optionsUrl, response.clone());
    return response;
  }
  return (await cache.match(optionsUrl)) ?? response;
}
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (url.href === optionsUrl) {
    event.respondWith(currentOptions(event.request));
    return;
  }
  if (!shell.includes(url.href)) return;
  event.respondWith(
    caches
      .open(cacheName)
      .then(async (cache) => (await cache.match(url.href)) ?? fetch(event.request)),
  );
});
