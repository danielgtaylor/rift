// Cache the complete instrument and its icons, never recordings or other web requests.
const prefix = 'rift-' + self.registration.scope + '-'
const version = prefix + 'BUILD_HASH'
const files = ['index.html', 'icon.png', 'manifest.webmanifest']
self.addEventListener('install', (event) => {
  // Revalidate each asset when the build changes, even on hosts with long-lived HTTP caches.
  const requests = files.map((file) => new Request(file, { cache: 'reload' }))
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(requests)))
})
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
  const url = new URL(event.request.url)
  url.search = ''
  const path =
    url.href === self.registration.scope
      ? 'index.html'
      : files.find((file) => url.href === self.registration.scope + file)
  if (event.request.method === 'GET' && path) {
    event.respondWith(
      caches.open(version).then(async (cache) => (await cache.match(path)) || fetch(event.request)),
    )
  }
})
