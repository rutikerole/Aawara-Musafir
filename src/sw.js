/* The offline half. Core (everything needed on the road) is used whole or not at all. The world follows when there is room. */
const V = '__VERSION__'
// Every file with a mark made from its content.
const CORE = new Map(__CORE__)
const WORLD = __WORLD__
const C = `core-${V}`
const W = 'world'
// What reads his pictures: big, the same for every version of the app, and only on the phone once he has used Ask. src/ask/ready.ts fetches it early.
const O = 'ocr-7.0.0'
// Each world file is kept under its path and a mark made from its content, so a redrawn picture replaces the old one.
const keyOf = new Map(WORLD.map(([u, mark]) => [u, `${u}?v=${mark}`]))
const keys = new Set(keyOf.values())

/** Written into each core cache, so the next version knows which files are still the same. */
const MARKS = '/.marks'
const pathOf = (r) => new URL(r.url).pathname
const coreHas = async (c) => new Set((await c.keys()).map(pathOf).filter((p) => p !== MARKS))
const isWhole = async (name) => {
  if (!(await caches.has(name))) return false
  const have = await coreHas(await caches.open(name))
  return [...CORE.keys()].every((u) => have.has(u))
}

async function fetchCore(c, u) {
  const r = await fetch(new Request(u, { cache: 'reload' }))
  const page = (r.headers.get('content-type') ?? '').includes('text/html')
  if (r.status !== 200 || r.redirected || page !== (u === '/')) throw new Error(`not the app: ${u}`)
  if (u === '/') {
    // A sign-in page of some Wi-Fi, or the page of another version, would leave him with an empty screen without signal.
    const parts = (await r.clone().text()).match(/\/assets\/[\w.-]+/g) ?? []
    if (!parts.length || parts.some((p) => !CORE.has(p) && !keyOf.has(p))) throw new Error('not the app: /')
  }
  await c.put(u, r)
}
/** Goes on where the last try broke off, and takes from the version before whatever has not changed. On a thin line every file counts. */
async function fillCore() {
  const c = await caches.open(C)
  const have = await coreHas(c)
  const old = []
  for (const k of await caches.keys()) {
    if (k === C || !k.startsWith('core-')) continue
    const from = await caches.open(k)
    const marks = await from.match(MARKS).then(
      (r) => r?.json() ?? {},
      () => ({}),
    )
    old.push([from, marks])
  }
  const same = async (u) => {
    for (const [from, marks] of old) {
      const hit = marks[u] === CORE.get(u) && (await from.match(u))
      if (hit) return hit
    }
  }
  const todo = [...CORE.keys()].filter((u) => !have.has(u))
  let bad
  const lane = async () => {
    for (let u = todo.shift(); u; u = todo.shift()) {
      try {
        const hit = await same(u)
        if (hit) await c.put(u, hit)
        else await fetchCore(c, u)
      } catch (e) {
        bad = e
      }
    }
  }
  await Promise.all([lane(), lane(), lane(), lane()])
  if (bad) throw bad
  await c.put(MARKS, new Response(JSON.stringify(Object.fromEntries(CORE))))
}
let filling
/** One at a time. Asked for again and again it costs nothing when everything is there. */
const refill = () => (filling ??= fillCore().finally(() => (filling = undefined)))
/** Old copies go only when this one is whole, and never while a newer one is still being filled. Without `all`, half ones stay: they are the next version, waiting for signal. */
async function sweep(all) {
  if (self.registration.installing || self.registration.waiting || !(await isWhole(C))) return
  for (const k of await caches.keys()) {
    if (k === C || k === W || k === O) continue
    if (all || (await caches.match(MARKS, { cacheName: k }))) await caches.delete(k)
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    refill().catch(async (err) => {
      // No room for two versions. The half one goes, his own things need the space.
      if (err?.name === 'QuotaExceededError') await caches.delete(C)
      throw err
    }),
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      await sweep(true)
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
  const core = await isWhole(C)
  const world = await caches.open(W).then((c) => c.keys())
  const msg = { type: 'offline', core, world: WORLD.length ? Math.min(1, world.length / WORLD.length) : 1 }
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
  if (e.data?.type === 'status')
    e.waitUntil(
      (async () => {
        await report()
        // The browser may have thrown the copy away since. Without this he would find out in a place with no signal.
        if (await isWhole(C)) await sweep()
        else
          await refill()
            .then(report)
            .catch(() => {})
      })(),
    )
  // Only when he asks for it, never in the middle of something.
  if (e.data?.type === 'use-new') self.skipWaiting()
  if (e.data?.type === 'pack-world') e.waitUntil(packWorld())
})
/** The app itself is gone from the phone and there is no signal. The browser's own error page would look as if everything were lost. */
const nothing = () =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Aawara Musafir</title>
<body style="margin:0;padding:32px 24px;background:#0b1026;color:#fff6df;font:18px/1.5 system-ui,sans-serif">
<h1 style="font-size:28px;line-height:1.2">The phone has cleared this app to make room</h1>
<p>Your pages and tickets are still on this phone. Go online once, and everything opens again.</p>
<p><a href="tel:112" style="color:#ffb556;font-weight:700">Emergency: call 112</a><br><a href="tel:139" style="color:#ffb556">Trains: call 139</a></p>
<p><a href="" style="color:#ffb556">Try again</a></p>`,
    { headers: { 'content-type': 'text/html; charset=utf-8' } },
  )
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/pack/'))
    return
  // Any page of the app is the same document, already on the phone. It never waits for the network.
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('/', { cacheName: C }).then((r) => r ?? fetch(e.request).catch(() => nothing())))
    return
  }
  if (u.pathname.startsWith('/ocr/')) {
    e.respondWith(
      (async () => {
        const hit = await caches.match(u.pathname, { cacheName: O })
        if (hit) return hit
        const r = await fetch(e.request)
        if (r.status === 200 && !(r.headers.get('content-type') ?? '').includes('text/html')) {
          const copy = r.clone()
          e.waitUntil(
            caches
              .open(O)
              .then((c) => c.put(u.pathname, copy))
              .catch(() => {}),
          )
        }
        return r
      })(),
    )
    return
  }
  e.respondWith(
    (async () => {
      const key = keyOf.get(u.pathname)
      const hit = (await caches.match(u.pathname, { cacheName: C })) ?? (key && (await caches.match(key, { cacheName: W })))
      if (hit) return hit
      // Asked for by its marked name, so the browser's own week-old copy cannot answer.
      // If the page no longer wants it, the download stops too: on a slow line every byte belongs to what he looks at now.
      const r = await fetch(key ?? e.request, { signal: e.request.signal })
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
