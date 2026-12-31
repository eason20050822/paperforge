// The build prepends the revision and the integrity of each static asset.
/* global release */
const prefix = 'paperforge-' + self.registration.scope + '-'
const version = prefix + release.revision
const urls = new Map(
  Object.entries(release.files).map(([path, integrity]) => [
    new URL(path, self.registration.scope).href,
    integrity,
  ]),
)

async function install() {
  const existed = await caches.has(version)
  const cache = await caches.open(version)
  try {
    // A still-fresh HTTP response for ./ can reference files from the last
    // deployment. Re-fetch the shell and commit it only if every byte matches.
    await cache.addAll(
      Array.from(urls, ([url, integrity]) => new Request(url, { cache: 'reload', integrity })),
    )
  } catch (error) {
    if (!existed) await caches.delete(version)
    throw error
  }
  await self.skipWaiting()
}

self.addEventListener('install', (event) => event.waitUntil(install()))
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.search = ''
  url.hash = ''
  if (!urls.has(url.href)) return
  event.respondWith(
    caches
      .open(version)
      .then(
        async (cache) =>
          (await cache.match(request, { ignoreSearch: true, ignoreVary: true })) || fetch(request),
      ),
  )
})
