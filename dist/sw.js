const cacheName = 'repclub-__VERSION__'
const files = __FILES__

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName)
      await cache.addAll(files.map((file) => new Request(file, { cache: 'reload' })))
    })()
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      for (const name of await caches.keys()) {
        if (name.startsWith('repclub-') && name !== cacheName) await caches.delete(name)
      }
    })()
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'apply') event.waitUntil(self.skipWaiting())
})

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (
    url.origin !== location.origin ||
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/')
  )
    return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!files.includes(path)) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(cacheName)
      const cached = await cache.match(path)
      if (cached) return cached
      const response = await fetch(event.request)
      if (response.ok) await cache.put(path, response.clone())
      return response
    })()
  )
})
