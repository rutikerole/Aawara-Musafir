// Fetches real streets around each night's stay from OpenStreetMap and packs them small.
// Only coordinates of public areas are sent. One polite request at a time; answers are kept in .cache/streets.
import fs from 'node:fs'

const trip = JSON.parse(fs.readFileSync('private/trip.json', 'utf8'))
fs.mkdirSync('.cache/streets', { recursive: true })
const HOSTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
const R = 1100
const CLS = {
  motorway: 1,
  trunk: 1,
  primary: 2,
  secondary: 2,
  tertiary: 3,
  unclassified: 4,
  residential: 4,
  living_street: 4,
  pedestrian: 4,
  service: 5,
  footway: 5,
  path: 5,
  steps: 5,
  track: 5,
}
const out = {}
const fail = []
const todo = trip.days.filter((d) => d.stay?.lat != null)
// He also stands lost in front of stations where he never sleeps. They get keys from 101 on.
const km = (a, b) => Math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 104)
const have = todo.map((d) => [d.stay.lat, d.stay.lng])
for (const l of trip.legs.filter((x) => !x.cutId))
  for (const p of [l.primary.from, l.primary.to]) {
    if (p.lat == null || /airport/i.test(p.name) || have.some((h) => km(h, [p.lat, p.lng]) < 0.6)) continue
    have.push([p.lat, p.lng])
    todo.push({ day: 100 + have.length, stay: { lat: p.lat, lng: p.lng } })
  }
const get = async (at) => {
  const f = `.cache/streets/${at[0].toFixed(4)}_${at[1].toFixed(4)}.json`
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'))
  const a = `(around:${R},${at[0]},${at[1]})`
  const q = `[out:json][timeout:40];(way[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|footway|path|steps|track)(_link)?$"]${a};way[railway=rail]${a};way[natural=water]${a};relation[natural=water]${a};nwr[amenity~"^(hospital|pharmacy|atm|bank|police|bus_station|drinking_water)$"]${a};nwr[railway=station]${a};);out geom qt;`
  for (let i = 0; i < 6; i++) {
    try {
      const r = await fetch(HOSTS[i % HOSTS.length], {
        method: 'POST',
        body: new URLSearchParams({ data: q }),
        headers: { 'user-agent': 'offline-map-builder/1.0' },
        signal: AbortSignal.timeout(45_000),
      })
      if (r.ok) {
        const j = await r.json()
        if (j.elements?.length) {
          fs.writeFileSync(f, JSON.stringify(j))
          await new Promise((s) => setTimeout(s, 1200))
          return j
        }
      }
    } catch {}
    await new Promise((s) => setTimeout(s, 2500 * (i + 1)))
  }
  return null
}
// Douglas-Peucker in metres
const thin = (p, tol) => {
  if (p.length < 3) return p
  const keep = new Uint8Array(p.length)
  keep[0] = keep[p.length - 1] = 1
  const st = [[0, p.length - 1]]
  while (st.length) {
    const [a, b] = st.pop()
    let m = 0
    let at = -1
    const [ax, ay] = p[a]
    const dx = p[b][0] - ax
    const dy = p[b][1] - ay
    const L = Math.hypot(dx, dy) || 1
    for (let i = a + 1; i < b; i++) {
      const d = L === 1 && !dx && !dy ? Math.hypot(p[i][0] - ax, p[i][1] - ay) : Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / L
      if (d > m) [m, at] = [d, i]
    }
    if (m > tol) {
      keep[at] = 1
      st.push([a, at], [at, b])
    }
  }
  return p.filter((_, i) => keep[i])
}
for (const d of todo) {
  const at = [d.stay.lat, d.stay.lng]
  const j = await get(at)
  if (!j) {
    fail.push(d.day)
    continue
  }
  const kx = 111320 * Math.cos((at[0] * Math.PI) / 180)
  const m = (g) => [(g.lon - at[1]) * kx, (g.lat - at[0]) * 110574]
  const flat = (g, tol) => thin(g.filter(Boolean).map(m), tol).flatMap(([x, y]) => [Math.round(x), Math.round(y)])
  const inside = (p) => {
    for (let i = 0; i < p.length; i += 2) if (Math.hypot(p[i], p[i + 1]) < R * 1.5) return true
    return false
  }
  const s = { at, roads: [], water: [], pois: [] }
  const seen = new Set()
  for (const e of j.elements) {
    const t = e.tags ?? {}
    if (e.type === 'way' && t.highway && e.geometry) {
      const c = CLS[t.highway.replace('_link', '')]
      const p = flat(e.geometry, c > 3 ? 5 : 3)
      if (c && p.length > 3 && inside(p)) s.roads.push([c, p])
    } else if (e.type === 'way' && t.railway === 'rail' && e.geometry && !t.service) s.roads.push([0, flat(e.geometry, 4)])
    else if (t.natural === 'water')
      for (const g of e.geometry
        ? [e.geometry]
        : (e.members ?? []).filter((x) => x.role === 'outer' && x.geometry).map((x) => x.geometry)) {
        const p = flat(g, 8)
        if (p.length > 7 && p.length < 900) s.water.push(p)
      }
    const kind =
      t.railway === 'station'
        ? 's'
        : { hospital: 'h', pharmacy: 'p', atm: 'a', bank: 'a', police: 'c', bus_station: 'b', drinking_water: 'w' }[t.amenity]
    if (kind) {
      const c =
        e.lat != null
          ? { lat: e.lat, lon: e.lon }
          : e.bounds
            ? { lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 }
            : null
      if (!c) continue
      const [x, y] = m(c).map(Math.round)
      const id = `${kind}${Math.round(x / 25)}_${Math.round(y / 25)}`
      if (seen.has(id)) continue
      seen.add(id)
      s.pois.push([kind, x, y, (t['name:en'] ?? t.name ?? '').slice(0, 34)])
    }
  }
  s.roads.sort((a, b) => b[0] - a[0])
  out[d.day] = s
}
fs.mkdirSync('private/plan', { recursive: true })
fs.writeFileSync('private/plan/streets.json', JSON.stringify(out))
console.log(
  `streets for ${Object.keys(out).length} of ${todo.length} places, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB${fail.length ? `, FAILED days ${fail.join(' ')}` : ''}`,
)
