// The build puts what the app consists of before this: `VERSION`, and `FILES` with their paths.

// Other pages of the same site keep caches as well.
const PREFIX = 'spiral-crochet ';
const NAME = PREFIX + VERSION;

self.addEventListener('install', (event) => {
  const keep = async () => {
    const cache = await caches.open(NAME);
    await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
    await self.skipWaiting();
  };
  event.waitUntil(keep());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

/** Deletes other versions, unless one is on its way or a page is open that may yet load parts of one. */
async function tidy(opening) {
  const names = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== NAME);
  const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const { installing, waiting } = self.registration;
  if (installing || waiting || open.some(({ id }) => id !== opening)) return;
  await Promise.all(names.map((name) => caches.delete(name)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { scope } = self.registration;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  const [address] = request.url.split(/[?#]/);
  const isPage = address === scope || address === `${scope}index.html`;
  if (isPage) event.waitUntil(tidy(event.resultingClientId));
  const find = async () => {
    // The page decides on the version, and everything else is named by what it contains.
    const kept = isPage
      ? await caches.match('index.html', { cacheName: NAME })
      : await caches.match(request, { ignoreVary: true });
    return kept ?? fetch(request);
  };
  event.respondWith(find());
});
