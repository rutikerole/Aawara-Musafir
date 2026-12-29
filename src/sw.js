/* The offline half. Core (everything needed on the road) is cached whole or not at all. The world follows when there is room. */
const V = '__VERSION__'
const CORE = __CORE__
const WORLD = __WORLD__
const C = `core-${V}`
const W = 'world'
// Each world file is kept under its path and a mark made from its content, so a redrawn picture replaces the old one.
const keyOf = new Map(WORLD.map(([u, mark]) => [u, `${u}?v=${mark}`]))
const keys = new Set(keyOf.values())

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(C).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== C && k !== W) await caches.delete(k)
      const w = await caches.open(W)
      for (const r of await w.keys()) {
        const u = new URL(r.url)
        if (!keys.has(u.pathname + u.search)) await w.delete(r)
      }
      await self.clients.claim()
      await report()
    })(),
  )
})
async function report() {
  const core = await caches.open(C).then((c) => c.keys())
  const world = await caches.open(W).then((c) => c.keys())
  const msg = { type: 'offline', core: core.length >= CORE.length, world: WORLD.length ? Math.min(1, world.length / WORLD.length) : 1 }
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg)
}
let packing = false
async function packWorld() {
  if (packing) return
  packing = true
  try {
    const w = await caches.open(W)
    const have = new Set(
      (await w.keys()).map((r) => {
        const u = new URL(r.url)
        return u.pathname + u.search
      }),
    )
    const todo = [...keys].filter((u) => !have.has(u))
    let n = 0
    const lane = async () => {
      for (let u = todo.shift(); u; u = todo.shift()) {
        try {
          const r = await fetch(u)
          if (r.ok) await w.put(u, r)
        } catch {}
        if (++n % 4 === 0) await report()
      }
    }
    await Promise.all([lane(), lane(), lane()])
  } finally {
    packing = false
    await report()
  }
}
self.addEventListener('message', (e) => {
  if (e.data?.type === 'status') e.waitUntil(report())
  // Only when he asks for it, never in the middle of something.
  if (e.data?.type === 'use-new') self.skipWaiting()
  if (e.data?.type === 'pack-world') e.waitUntil(packWorld())
})
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/pack/'))
    return
  // Any page of the app is the same document, already on the phone. It never waits for the network.
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('/', { cacheName: C }).then((r) => r ?? fetch(e.request)))
    return
  }
  e.respondWith(
    (async () => {
      const key = keyOf.get(u.pathname)
      const hit = (await caches.match(u.pathname, { cacheName: C })) ?? (key && (await caches.match(key, { cacheName: W })))
      if (hit) return hit
      // Asked for by its marked name, so the browser's own week-old copy cannot answer.
      const r = await fetch(key ?? e.request)
      if (r.status === 200 && key) {
        const copy = r.clone()
        e.waitUntil(
          caches
            .open(W)
            .then((c) => c.put(key, copy))
            .catch(() => {}),
        )
      }
      return r
    })(),
  )
})
