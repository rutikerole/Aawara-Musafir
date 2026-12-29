// Real streets for every place the trip can take him to, from OpenStreetMap, packed small: node scripts/streets.mjs
// Stays, stations, sights, meals and the ends of every backup. Places that lie close together become one town.
// Only coordinates of public areas are sent. One slow, polite request at a time; answers are kept in .cache/streets.
// `--dry` packs what is in the cache and asks nobody.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { packLine } from '../src/companion/map/code.ts'

const dry = process.argv.includes('--dry')
const trip = JSON.parse(fs.readFileSync('private/trip.json', 'utf8'))
fs.mkdirSync('.cache/streets', { recursive: true })
const HOSTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]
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
const km = (a, b) => Math.hypot((a[0] - b[0]) * 110.6, (a[1] - b[1]) * 111.3 * Math.cos((a[0] * Math.PI) / 180))

// ---------- the places ----------
/** How far around it every small street is drawn. He walks around his bed and his station, and only looks at a sight. */
const [HOME, BACKUP, SIGHT] = [1100, 900, 650]
const places = []
const add = (p, r) => {
  if (p?.lat == null || p.lng == null) return
  const at = [+p.lat.toFixed(4), +p.lng.toFixed(4)]
  const near = places.find((q) => km(q.at, at) < 0.35 && q.r >= r)
  if (!near) places.push({ at, r })
}
const days = [...trip.days, ...trip.cuts.flatMap((c) => c.swap ?? [])]
for (const d of days) add(d.stay, HOME)
const air = (p) => /airport/i.test(p?.name ?? '')
for (const l of trip.legs) for (const p of [l.primary.from, l.primary.to]) add(p, air(p) ? BACKUP : HOME)
for (const l of trip.legs) for (const o of l.planB) for (const p of [o.from, o.to, o.onward?.to]) add(p, BACKUP)
for (const d of days) for (const i of d.timeline) add(i, SIGHT)
// Joined when a tired person could still walk from one to the other.
const towns = []
for (const p of places) {
  const hit = towns.filter((t) => t.some((q) => km(p.at, q.at) < 3.2))
  for (const t of hit) towns.splice(towns.indexOf(t), 1)
  towns.push([...hit.flat(), p])
}

// ---------- asking ----------
const boxOf = (t, more) => {
  const la = t.map((p) => p.at[0])
  const lo = t.map((p) => p.at[1])
  const kx = 111.3 * Math.cos((la[0] * Math.PI) / 180)
  return [Math.min(...la) - more / 110.6, Math.min(...lo) - more / kx, Math.max(...la) + more / 110.6, Math.max(...lo) + more / kx]
}
const ask = (t) => {
  const all = `(${boxOf(t, 1.6)
    .map((x) => x.toFixed(4))
    .join(',')})`
  const each = (what, f) => t.map((p) => `${what}(around:${f(p.r)},${p.at});`).join('')
  return `[out:json][timeout:120];(${each(
    'way[highway~"^(tertiary|unclassified|residential|living_street|pedestrian|service|footway|path|steps|track)(_link)?$"]',
    (r) => r,
  )}way[highway~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"]${all};way[railway=rail][!service]${all};nwr[natural=water]${all};way[natural=coastline]${all};nwr[railway~"^(station|halt|subway_entrance)$"]${all};${each(
    'nwr[amenity~"^(hospital|pharmacy|atm|bank|police|bus_station|drinking_water|water_point|toilets)$"]',
    (r) => (r > SIGHT ? 2400 : 1000),
  )}${each('nwr[man_made~"^(water_tap|drinking_fountain)$"]', (r) => (r > SIGHT ? 1600 : 800))}${each(
    'nwr[amenity~"^(marketplace|place_of_worship|theatre|cinema|townhall|clock|college)$"][name]',
    (r) => r,
  )}${each('nwr[leisure~"^(park|stadium|garden)$"][name]', (r) => r + 300)}${each(
    'nwr[historic~"^(fort|monument|castle|palace|memorial|city_gate|building)$"][name]',
    (r) => r + 300,
  )}${each('nwr[tourism~"^(attraction|museum)$"][name]', (r) => r + 300)}${each('nwr[shop=mall][name]', (r) => r)});out geom qt;`
}
const rest = (s) => new Promise((r) => setTimeout(r, s * 1000))
const get = async (q, few = false) => {
  const f = `.cache/streets/t-${createHash('sha256').update(q).digest('hex').slice(0, 16)}.json`
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'))
  if (dry) return null
  for (let i = 0; i < 6; i++) {
    let why
    try {
      const r = await fetch(HOSTS[i % HOSTS.length], {
        method: 'POST',
        body: new URLSearchParams({ data: q }),
        headers: { 'user-agent': 'offline-map-builder/1.0', accept: '*/*' },
        signal: AbortSignal.timeout(130_000),
      })
      why = r.status
      if (r.ok) {
        const j = await r.json()
        // A server that ran out of time answers 200 with a remark and half the streets.
        if ((j.elements?.length || few) && !j.remark) {
          fs.writeFileSync(f, JSON.stringify(j))
          await rest(4)
          return j
        }
        why = j.remark ?? 'empty'
      }
    } catch (e) {
      why = e.name
    }
    console.log(`  try ${i + 1}: ${why}`)
    await rest(8 * (i + 1))
  }
  return null
}

// ---------- drawing ----------
/** Douglas-Peucker in metres. Corners where streets meet always stay, or nobody could find a way through the town. */
const thin = (p, tol, fixed) => {
  if (p.length < 3) return p
  const keep = p.map((q, i) => i === 0 || i === p.length - 1 || fixed.has(`${q}`))
  const st = []
  let was = 0
  for (let i = 1; i < p.length; i++)
    if (keep[i]) {
      st.push([was, i])
      was = i
    }
  while (st.length) {
    const [a, b] = st.pop()
    let m = 0
    let at = -1
    const [ax, ay] = p[a]
    const dx = p[b][0] - ax
    const dy = p[b][1] - ay
    const L = Math.hypot(dx, dy)
    for (let i = a + 1; i < b; i++) {
      const d = L ? Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / L : Math.hypot(p[i][0] - ax, p[i][1] - ay)
      if (d > m) [m, at] = [d, i]
    }
    if (m > tol) {
      keep[at] = true
      st.push([a, at], [at, b])
    }
  }
  return p.filter((_, i) => keep[i])
}
/** Ways end to end with the same name and class are one street, so its name has room. */
const join = (ways) => {
  const open = ways.map((w) => ({ ...w }))
  for (let again = true; again; ) {
    again = false
    const ends = new Map()
    for (const w of open) {
      if (w.gone) continue
      for (const e of [w.p[0], w.p.at(-1)]) {
        const k = `${w.cls}|${w.name}|${e}`
        ends.set(k, [...(ends.get(k) ?? []), w])
      }
    }
    for (const [k, two] of ends) {
      const [a, b] = two
      if (two.length !== 2 || a === b || a.gone || b.gone) continue
      const at = k.split('|').at(-1)
      const left = `${a.p.at(-1)}` === at ? a.p : [...a.p].reverse()
      const right = `${b.p[0]}` === at ? b.p : [...b.p].reverse()
      if (`${left.at(-1)}` !== at || `${right[0]}` !== at) continue
      a.p = [...left, ...right.slice(1)]
      b.gone = true
      again = true
    }
  }
  return open.filter((w) => !w.gone)
}
/** The pieces of a line that lie inside. */
const inside = (p, ok) => {
  const out = []
  let run = []
  p.forEach((q, i) => {
    if (ok(q)) {
      if (!run.length && i) run.push(p[i - 1])
      run.push(q)
    } else if (run.length) {
      out.push([...run, q])
      run = []
    }
  })
  if (run.length > 1) out.push(run)
  return out
}
/** Cuts a closed shape to the sheet, one side after the other. */
const crop = (p, [x0, y0, x1, y1]) => {
  const sides = [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ]
  let s = p
  for (const [k, lim, dir] of sides) {
    const next = []
    for (let i = 0; i < s.length; i++) {
      const a = s[(i + s.length - 1) % s.length]
      const b = s[i]
      const [ia, ib] = [(a[k] - lim) * dir >= 0, (b[k] - lim) * dir >= 0]
      if (ia !== ib) {
        const t = (lim - a[k]) / (b[k] - a[k])
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
      if (ib) next.push(b)
    }
    s = next
    if (!s.length) return s
  }
  return s
}
const area = (p) => Math.abs(p.reduce((n, [x, y], i) => n + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2
/** The edge of a lake or river comes in pieces. */
const rings = (parts) => {
  const left = parts.map((p) => [...p])
  const out = []
  while (left.length) {
    let r = left.pop()
    for (let go = true; go && `${r[0]}` !== `${r.at(-1)}`; ) {
      go = false
      for (const [i, p] of left.entries()) {
        const e = `${r.at(-1)}`
        if (`${p[0]}` === e) r = [...r, ...p.slice(1)]
        else if (`${p.at(-1)}` === e) r = [...r, ...[...p].reverse().slice(1)]
        else continue
        left.splice(i, 1)
        go = true
        break
      }
    }
    if (`${r[0]}` === `${r.at(-1)}`) out.push(r)
  }
  return out
}
/** Land is left of a coastline and water right of it, so the sea goes clockwise around the sheet from its end to its start. */
const sea = (lines, box) => {
  const [x0, y0, x1, y1] = box
  const w = x1 - x0
  const h = y1 - y0
  const round = ([x, y]) => {
    const d = [x - x0, y1 - y, x1 - x, y - y0]
    const side = d.indexOf(Math.min(...d))
    return side === 0 ? y - y0 : side === 1 ? h + x - x0 : side === 2 ? h + w + y1 - y : 2 * h + w + x1 - x
  }
  const corners = [
    [0, [x0, y0]],
    [h, [x0, y1]],
    [h + w, [x1, y1]],
    [2 * h + w, [x1, y0]],
  ]
  const all = 2 * (w + h)
  const out = []
  for (const l of lines) {
    if (`${l[0]}` === `${l.at(-1)}`) continue
    const [from, to] = [round(l.at(-1)), round(l[0])]
    const span = (to - from + all) % all
    const via = corners
      .map(([d, p]) => [(d - from + all) % all, p])
      .filter(([d]) => d < span)
      .sort((a, b) => a[0] - b[0])
    out.push([...l, ...via.map(([, p]) => p)])
  }
  return out
}
const LATIN = /^[\p{Script=Latin}\d\s\p{P}\p{S}]+$/u
const nameOf = (t) => {
  const n = t['name:en'] ?? (LATIN.test(t.name ?? '') ? t.name : (t.int_name ?? t['name:latin'] ?? t.name)) ?? ''
  return n
    .replace(/\s+/g, ' ')
    .replace(/[\s.,;-]+$/, '')
    .trim()
}
const cut = (n, max) => (n.length > max ? `${n.slice(0, max - 1).trim()}…` : n)

const draw = (t, j) => {
  const la = t.map((p) => p.at[0])
  const lo = t.map((p) => p.at[1])
  const at = [+((Math.min(...la) + Math.max(...la)) / 2).toFixed(5), +((Math.min(...lo) + Math.max(...lo)) / 2).toFixed(5)]
  const kx = 111320 * Math.cos((at[0] * Math.PI) / 180)
  const m = (g) => [Math.round((g.lon - at[1]) * kx), Math.round((g.lat - at[0]) * 110574)]
  const spots = t.map((p) => [...m({ lat: p.at[0], lon: p.at[1] }), p.r])
  const wide = 1600
  const xs = spots.map((s) => s[0])
  const ys = spots.map((s) => s[1])
  const box = [Math.min(...xs) - wide, Math.min(...ys) - wide, Math.max(...xs) + wide, Math.max(...ys) + wide]
  const within = (more) => (q) => spots.some(([x, y, r]) => Math.hypot(q[0] - x, q[1] - y) < r + more)
  const boxed = (q) => q[0] > box[0] && q[0] < box[2] && q[1] > box[1] && q[1] < box[3]

  let ways = []
  const lakes = []
  const shore = []
  for (const e of j.elements) {
    const g = e.tags ?? {}
    if (e.type === 'way' && e.geometry) {
      const p = e.geometry.filter(Boolean).map(m)
      if (g.highway) {
        const cls = CLS[g.highway.replace('_link', '')]
        if (!cls || /^(private|no)$/.test(g.access ?? '') || /^(driveway|parking_aisle|drive-through)$/.test(g.service ?? '')) continue
        if (g.area === 'yes' || g.footway === 'sidewalk' || g.footway === 'crossing') continue
        const name = cls < 5 || g.highway === 'steps' ? nameOf(g) : ''
        for (const q of inside(p, cls > 2 ? within(cls === 3 ? 700 : 120) : boxed)) ways.push({ cls, name, p: q })
      } else if (g.railway === 'rail') for (const q of inside(p, boxed)) ways.push({ cls: 0, name: '', p: q })
      else if (g.natural === 'coastline') shore.push(p)
      else if (g.natural === 'water') lakes.push(p)
    } else if (g.natural === 'water' && e.members)
      lakes.push(...rings(e.members.filter((x) => x.role !== 'inner' && x.geometry).map((x) => x.geometry.filter(Boolean).map(m))))
  }
  // Neighbours within a few metres are the same corner once everything is in whole metres.
  ways = ways.map((w) => ({ ...w, p: w.p.filter((q, i) => !i || `${q}` !== `${w.p[i - 1]}`) })).filter((w) => w.p.length > 1)
  ways = join(ways)
  const used = new Map()
  for (const w of ways) for (const k of new Set(w.p.map(String))) used.set(k, (used.get(k) ?? 0) + 1)
  const fixed = new Set([...used].filter(([, n]) => n > 1).map(([k]) => k))
  const names = [...new Set(ways.map((w) => w.name).filter(Boolean))].map((n) => cut(n, 38))
  const index = new Map([...new Set(ways.map((w) => w.name).filter(Boolean))].map((n, i) => [n, i]))
  const text = [0, 1, 2, 3, 4, 5].map((c) =>
    ways
      .filter((w) => w.cls === c)
      .map((w) => `${w.name ? `${index.get(w.name)}:` : ''}${packLine(thin(w.p, c < 3 ? 4 : 5, fixed).flat())}`)
      .join(' '),
  )

  const edge = inside.length && shore.length ? shore : []
  const chains = []
  for (const c of edge) {
    const hit = chains.find((x) => `${x.at(-1)}` === `${c[0]}` || `${c.at(-1)}` === `${x[0]}`)
    if (!hit) chains.push([...c])
    else if (`${hit.at(-1)}` === `${c[0]}`) hit.push(...c.slice(1))
    else hit.unshift(...c.slice(0, -1))
  }
  const near = (p) => crop(p, box)
  const blue = [
    ...sea(
      chains.flatMap((c) => inside(c, boxed)),
      box,
    ),
    ...lakes,
  ]
  const water = blue
    .map((p) => thin(near(p), 7, new Set()))
    .filter((p) => p.length > 2 && area(p) > 900)
    .map((p) => packLine(p.flat()))
    .join(' ')

  // ---------- marks ----------
  const mid = (e) =>
    e.lat != null
      ? m({ lat: e.lat, lon: e.lon })
      : e.bounds
        ? m({ lat: (e.bounds.minlat + e.bounds.maxlat) / 2, lon: (e.bounds.minlon + e.bounds.maxlon) / 2 })
        : null
  const big = (e) => (e.bounds ? (e.bounds.maxlat - e.bounds.minlat) * 110574 * ((e.bounds.maxlon - e.bounds.minlon) * kx) : 0)
  const pois = []
  const marks = []
  const parks = []
  const LOOSE = /\b(eye|dental|teeth|homeo\w*|ayur\w*|maternity|veterinary|animal|skin|physio\w*|ivf|fertility|kidney|cancer|mental)\b/i
  for (const e of j.elements) {
    const g = e.tags ?? {}
    const c = mid(e)
    if (!c || !boxed(c)) continue
    const name = nameOf(g)
    const kind = /^(station|halt)$/.test(g.railway ?? '')
      ? 's'
      : g.railway === 'subway_entrance'
        ? 'u'
        : ({
            hospital: 'h',
            pharmacy: 'p',
            atm: 'a',
            bank: g.atm === 'yes' ? 'a' : 'k',
            police: 'c',
            bus_station: 'b',
            drinking_water: 'w',
            water_point: 'w',
            toilets: 't',
          }[g.amenity] ?? (/^(water_tap|drinking_fountain)$/.test(g.man_made ?? '') && g.drinking_water !== 'no' ? 'w' : null))
    const far = Math.min(...spots.map(([x, y]) => Math.hypot(c[0] - x, c[1] - y)))
    if (kind) {
      // A hospital that only looks after eyes or teeth is no help in the night.
      const rank =
        kind === 'h'
          ? LOOSE.test(name)
            ? 4000
            : g.emergency === 'yes' || /\b(civil|district|govt|government|general|medical college|sadar)\b/i.test(name)
              ? -1500
              : name
                ? 0
                : 1500
          : 0
      pois.push({ kind, c, name: cut(kind === 'h' && LOOSE.test(name) ? name : name, 34), far, rank })
      continue
    }
    if (!name || name.length > 60) continue
    const what =
      g.amenity === 'marketplace' || g.shop === 'mall'
        ? 'm'
        : g.amenity === 'place_of_worship'
          ? ({ hindu: 't', jain: 't', sikh: 't', buddhist: 't', muslim: 'q', christian: 'x' }[g.religion] ?? null)
          : g.leisure
            ? 'g'
            : g.historic || g.tourism
              ? 'f'
              : g.natural === 'water'
                ? 'v'
                : g.amenity
                  ? 'o'
                  : null
    if (what === 'g' && e.geometry && big(e) > 2500) parks.push(thin(near(e.geometry.filter(Boolean).map(m)), 6, new Set()))
    if (what && within(400)(c))
      marks.push({
        kind: what,
        c,
        name: cut(name, 30),
        score: (g.wikidata || g.wikipedia ? 3e4 : 0) + Math.min(4e4, big(e)) + (what === 'm' ? 1.5e4 : 0),
      })
  }
  // The nearest of each kind to every place where he may stand, and not two of one kind side by side.
  const kept = []
  const each = { h: 7, p: 7, a: 7, k: 3, c: 4, w: 5, t: 3, b: 4, s: 9, u: 9 }
  for (const [x, y, r] of spots)
    for (const [k, max] of Object.entries(each)) {
      let n = 0
      for (const p of pois
        .filter((p) => p.kind === k)
        .map((p) => ({ p, d: Math.hypot(p.c[0] - x, p.c[1] - y) }))
        .sort((a, b) => a.d + a.p.rank - b.d - b.p.rank)) {
        if (n >= (r > SIGHT ? max : Math.ceil(max / 2))) break
        if (p.d > (r > SIGHT ? 2600 : 1100)) continue
        if (!kept.includes(p.p) && kept.some((q) => q.kind === k && Math.hypot(q.c[0] - p.p.c[0], q.c[1] - p.p.c[1]) < 45)) continue
        n++
        if (!kept.includes(p.p)) kept.push(p.p)
      }
    }
  const seen = []
  for (const a of marks.sort((a, b) => b.score - a.score))
    if (!seen.some((b) => b.name === a.name || Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) < 110)) seen.push(a)
  const sheet = {
    at,
    spots,
    names,
    ways: text,
    water,
    park: parks
      .filter((p) => p.length > 2)
      .map((p) => packLine(p.flat()))
      .join(' '),
    pois: kept.map((p) => [p.kind, ...p.c, p.name]),
    marks: seen.slice(0, 14 + 8 * spots.length).map((p) => [p.kind, ...p.c, p.name]),
  }
  return sheet
}

const out = {}
const fail = []
console.log(`${places.length} places in ${towns.length} towns`)
// Many chemists in India are mapped as a shop and not as a pharmacy. A few big questions instead of one for each town.
const shops = []
for (let i = 0; i < places.length; i += 26) {
  const some = places.slice(i, i + 26)
  const j = await get(
    `[out:json][timeout:120];(${some
      .map((p) => {
        const a = `(around:${p.r > SIGHT ? 2400 : 1000},${p.at})`
        return `nwr[shop~"^(chemist|medical_supply)$"]${a};nwr[healthcare=pharmacy][amenity!=pharmacy]${a};`
      })
      .join('')});out center qt;`,
    true,
  )
  if (j) shops.push(...j.elements.map((e) => ({ ...e, ...(e.center ?? {}), tags: { ...e.tags, amenity: 'pharmacy' } })))
  else fail.push(`chemists ${i}`)
}
for (const [i, t] of towns.entries()) {
  const j = await get(ask(t))
  if (!j) {
    fail.push(t.map((p) => p.at.join(',')).join(' '))
    continue
  }
  const s = draw(t, { elements: [...j.elements, ...shops] })
  out[i + 1] = s
  const size = (x) => `${(JSON.stringify(x).length / 1024).toFixed(0)}`
  console.log(
    `${i + 1}. ${t.length} places, ${size(s)} KB (ways ${s.ways.map(size).join('/')}, water ${size(s.water)}, names ${s.names.length}, pois ${s.pois.length}, marks ${s.marks.length})`,
  )
}
fs.mkdirSync('private/plan', { recursive: true })
if (!dry) {
  // Written in one go: someone may be building the trip file at this moment.
  fs.writeFileSync('private/plan/streets.new.json', JSON.stringify(out))
  if (!fail.length) fs.renameSync('private/plan/streets.new.json', 'private/plan/streets.json')
}
console.log(`${Object.keys(out).length} towns, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`)
if (fail.length) {
  console.log(`NOT WRITTEN, no answer for:\n${fail.join('\n')}`)
  process.exit(1)
}
