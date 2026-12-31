// Registered only on devices where offline use was turned on. Keeps the app's own files;
// data is kept by Firestore. The network is always tried first, so updates arrive at once.
const CACHE = 'mls-shell'

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.add('/')).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/__')) return
  // Every screen is the same page.
  const key = e.request.mode === 'navigate' ? '/' : e.request
  e.respondWith(
    fetch(e.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)))
        }
        return response
      })
      .catch(() => caches.match(key).then((hit) => hit ?? Response.error())),
  )
})
