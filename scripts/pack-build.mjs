// Joins the research blocks into one trip, checks it hard, seals it, and writes the public help text.
// node scripts/pack-build.mjs [--draft]   (--draft allows missing days, for looking at a half-researched trip)
import fs from 'node:fs'
import { createServer } from 'vite'

const draft = process.argv.includes('--draft')
const R = 'private/research'
const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null)
const errors = []
const notes = []
const bad = (m) => errors.push(m)

const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  logLevel: 'error',
  optimizeDeps: { noDiscovery: true },
})
const { BE_THERE, runsOn, fogHit, buildPlan, problemsIn, repairs, leaves, departure, arrival, legsOn, moments, landing, apart } =
  await vite.ssrLoadModule('/src/core/planner.ts')
const { STATES } = await vite.ssrLoadModule('/src/atlas/states.ts')
const { bookings } = await vite.ssrLoadModule('/src/core/bookings.ts')
const { istToMs, dowOf } = await vite.ssrLoadModule('/src/core/clock.ts')
const { checkPack, readPackFile } = await vite.ssrLoadModule('/src/core/pack.ts')
const C = await vite.ssrLoadModule('/src/core/crypto.ts')

const blocks = ['south', 'east', 'northeast', 'northwest'].map((n) => [n, read(`${R}/${n}.json`)])
for (const [n, b] of blocks) if (!b) draft ? notes.push(`${n} is missing`) : bad(`${n}.json is missing`)
const rules = read(`${R}/rules.json`)
const mine = read('private/plan/authored.json') ?? {}
if (!mine.verdict) draft ? notes.push('authored.json is missing') : bad('authored.json is missing')

let days = blocks.flatMap(([, b]) => b?.days ?? [])
let legs = blocks.flatMap(([, b]) => b?.legs ?? [])
const sources = [...blocks.flatMap(([, b]) => b?.sources ?? []), ...(rules?.sources ?? []), ...(mine.sources ?? [])]

// Joins and corrections decided after reading all blocks together.
for (const id of mine.dropLegs ?? []) legs = legs.filter((l) => l.id !== id)
for (const l of mine.legs ?? []) legs = [...legs.filter((x) => x.id !== l.id), l]
for (const d of mine.days ?? []) {
  const old = days.find((x) => x.day === d.day)
  days = [...days.filter((x) => x.day !== d.day), old ? { ...old, ...d } : d]
}
for (const d of mine.dayNotes ?? []) {
  const t = days.find((x) => x.day === d.day)
  if (!t) continue
  if (d.showDriver) t.showDriver = d.showDriver
  if (d.slack) t.slack = true
  if (d.risks) t.risks = [...d.risks, ...(t.risks ?? [])]
}
days.sort((a, b) => a.day - b.day)
legs.sort((a, b) => a.day - b.day || a.id.localeCompare(b.id))

// Words written for the researcher, not the traveller, are replaced everywhere.
const unused = new Set((mine.fixText ?? []).map(([a]) => a))
const words = (x) => {
  if (typeof x === 'string') {
    let s = x
    for (const [a, b] of mine.fixText ?? [])
      if (s.includes(a)) {
        s = s.replaceAll(a, b)
        unused.delete(a)
      }
    return s
  }
  if (Array.isArray(x)) return x.map(words)
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, words(v)])) : x
}
days = words(days)
legs = words(legs)
let cuts = words(mine.cuts ?? [])
if (rules) for (const k of ['advisories', 'calendar']) rules[k] = words(rules[k])

for (const f of mine.addPlanB ?? []) legs.find((l) => l.id === f.leg).planB.push(f.option)
for (const f of mine.optionFixes ?? []) {
  const o = [legs.find((l) => l.id === f.leg)]
    .flatMap((l) => (l ? [l.primary, ...l.planB] : []))
    .find((x) => (f.number ? x.number === f.number : x.name === f.name))
  if (o) Object.assign(o, f.set)
  else bad(`fix for ${f.leg} ${f.name ?? f.number} matches nothing`)
}
for (const f of mine.legFixes ?? []) {
  const o = [legs.find((l) => l.id === f.leg)]
    .flatMap((l) => (l ? [l.primary, ...l.planB] : []))
    .find((x) => (f.number ? x.number === f.number : f.mode ? x.mode === f.mode : x.name === f.name))
  if (o) Object.assign(o, f.set)
  else bad(`second look at ${f.leg} ${f.name ?? f.number ?? f.mode} matches nothing`)
}
for (const [id, t] of Object.entries(mine.legBreaks ?? {})) legs.find((l) => l.id === id).ifItBreaks = t
// The last look before leaving. Each change names the leg, day or sentence it is for, and one that finds nothing stops the build.
const same = (o, k) => o.name === k || (o.number && o.number === k)
for (const f of mine.lateLegs ?? []) {
  const l = legs.find((x) => x.id === f.leg)
  const all = l && [l.primary, ...l.planB]
  const i = f.option === undefined ? 0 : (all?.findIndex((o) => same(o, f.option)) ?? -1)
  const o = all?.[i]
  if (!o) {
    bad(`late change to ${f.leg} ${f.option ?? ''} matches nothing`)
    continue
  }
  if (f.drop) all.splice(i, 1)
  if (f.first) all.unshift(...all.splice(i, 1))
  if (f.add) all.splice(f.at ?? all.length, 0, ...f.add)
  if (f.set) Object.assign(o, f.set)
  if (f.book) o.book = { ...o.book, ...f.book }
  if (f.fare) o.fare = { ...o.fare, ...f.fare }
  // What else leaves from the town of the change, if he misses the second train there.
  if (f.next) o.onward = { ...o.onward, next: f.next }
  if (f.cite) o.sourceIds = [...new Set([...(o.sourceIds ?? []), ...f.cite])]
  if (f.warn) o.warnings = [...f.warn, ...(o.warnings ?? [])]
  if (f.leave) Object.assign(l, f.leave)
  l.primary = all[0]
  l.planB = all.slice(1)
}
for (const f of mine.lateDays ?? []) {
  const d = days.find((x) => x.day === f.day)
  if (d && f.add) {
    d.timeline = [...d.timeline, f.add].sort((a, b) => a.at.localeCompare(b.at))
    continue
  }
  const x = f.at ? d?.timeline.find((t) => t.at === f.at && (!f.has || t.text.includes(f.has))) : d
  if (x) Object.assign(x, f.set)
  else bad(`late change to day ${f.day} ${f.at ?? ''} matches nothing`)
}
const lateLeft = new Set((mine.lateText ?? []).map(([a]) => a))
const lateWords = (x) => {
  if (typeof x === 'string') {
    let s = x
    for (const [a, b] of mine.lateText ?? [])
      if (s.includes(a)) {
        s = s.replaceAll(a, b)
        lateLeft.delete(a)
      }
    return s
  }
  if (Array.isArray(x)) return x.map(lateWords)
  return x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, lateWords(v)])) : x
}
days = lateWords(days)
legs = lateWords(legs)
cuts = lateWords(cuts)
if (rules) for (const k of ['permits', 'advisories']) rules[k] = lateWords(rules[k])
for (const k of ['problems', 'couldNotVerify']) if (mine[k]) mine[k] = lateWords(mine[k])
// Two clock times beat a number of minutes that somebody wrote down beside them.
const clock = (t) => +t.slice(0, 2) * 60 + +t.slice(3)
const long = (o) => (o.dep && o.arr && !o.onward ? clock(o.arr) - clock(o.dep) + 1440 * (o.arrDayOffset ?? 0) : null)
for (const l of legs) for (const o of [l.primary, ...l.planB]) o.durationMin = long(o) ?? o.durationMin
for (const d of days)
  for (const t of d.timeline) {
    const l = t.legId && legs.find((x) => x.id === t.legId)
    if (l && t.at === l.primary.dep) t.mins = long(l.primary) ?? t.mins
  }
for (const a of lateLeft) bad(`late sentence is nowhere: "${a.slice(0, 70)}"`)

// Every train against the railway's own page, read for its own date by scripts/trains.mjs. One wrong minute stops the build.
const ntes = fs.existsSync('private/plan/ntes.json') ? JSON.parse(fs.readFileSync('private/plan/ntes.json', 'utf8')) : {}
let trains = 0
let readOn = ''
for (const l of legs)
  for (const o of [l.primary, ...l.planB]) {
    if (o.mode !== 'train' || !o.number) continue
    const at = `${l.id} ${o.number}`
    const r = ntes[`${o.number} ${o.book?.originDate ?? l.date}`]
    if (!r) {
      notes.push(`${at}: no reading from NTES, run node scripts/trains.mjs`)
      continue
    }
    const first = Object.values(r.stops)[0]
    if (first?.[1] === 'SRC' && o.book) o.book.originTime = first[2]
    const [a, b] = [r.stops[o.from.code], r.stops[o.to.code]]
    if (a && a[2] !== o.dep) bad(`${at} leaves ${o.from.code} at ${o.dep}, the railway says ${a[2]}`)
    if (b && b[1] !== o.arr) bad(`${at} reaches ${o.to.code} at ${o.arr}, the railway says ${b[1]}`)
    if (a && b && b[0] - a[0] !== (o.arrDayOffset ?? 0)) bad(`${at} takes ${b[0] - a[0]} nights by the railway, not ${o.arrDayOffset ?? 0}`)
    if (!a || !b) notes.push(`${at}: ${a ? o.to.code : o.from.code} is not a stop on the railway's page`)
    if (a && b) {
      trains++
      readOn = r.readOn > readOn ? r.readOn : readOn
      o.sourceIds = [...new Set(['ntes', ...(o.sourceIds ?? [])])]
      o.confidence = 'verified'
    }
  }
if (trains)
  sources.push({
    id: 'ntes',
    title: 'Indian Railways, National Train Enquiry System: Train Schedule',
    url: 'https://enquiry.indianrail.gov.in/mntes/',
    checkedOn: readOn,
    official: true,
    says: `${trains} train entries of this plan. Every time in the plan is the one read there last. For most trains the page shows the very date, for a few only the standing timetable: Box, The truth names them.`,
  })
console.log(`${trains} trains agree with the railway's own page`)
for (const [id, t] of Object.entries(mine.latest ?? {})) legs.find((l) => l.id === id).latest = t
for (const [id, order] of Object.entries(mine.firstB ?? {})) {
  const l = legs.find((x) => x.id === id)
  const at = (o) => order.findIndex((k) => k === o.number || k === o.name) + 1 || 99
  l.planB.sort((a, b) => at(a) - at(b))
}
// Trains open for booking 60 days ahead, so every train here is already on sale.
// Every class he could book was waitlisted when I looked. RAC still lets him board, so it does not count as full.
for (const l of legs)
  for (const o of [l.primary, ...l.planB])
    if (/\bWL ?\d|waitlist/i.test(o.seatsSeen ?? '') && !/AVL [1-9]|\bfree\b|\bRAC\b|\bhad \d/i.test(o.seatsSeen)) o.full = true
for (const l of legs) for (const o of [l.primary, ...l.planB]) if (/^Not verified/.test(o.seatsSeen ?? '')) o.unsure = true
for (const l of legs) for (const o of [l.primary, ...l.planB]) if (o.mode === 'train' && /IRCTC/.test(o.book.where)) o.book.openNow = true
for (const p of rules?.permits ?? []) {
  const { fix = [], ...set } = mine.permits?.[p.state] ?? {}
  let s = JSON.stringify(p)
  for (const [a, b] of fix) {
    const [x, y] = [a, b].map((t) => JSON.stringify(t).slice(1, -1))
    if (s.includes(x)) s = s.replaceAll(x, y)
    else bad(`permit ${p.state}: "${a.slice(0, 50)}" is not in the text`)
  }
  Object.assign(p, JSON.parse(s), set)
  // The page numbers the steps itself.
  p.steps = p.steps?.map((t) => t.replace(/^\d+\.\s*/, ''))
}

// Which state a place is in, from the same shapes the map is drawn with.
const fine = '.cache/geo/placed.geojson'
const codeOf = new Map(Object.entries(STATES).map(([c, x]) => [x.name, c]))
const shapes = !fs.existsSync(fine)
  ? null
  : JSON.parse(fs.readFileSync(fine, 'utf8')).features.map((f) => ({
      code: codeOf.get(f.properties.ST_NM),
      polys: f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates,
    }))
if (!shapes) bad(`${fine} is missing: run node scripts/geo-build.mjs, or the app cannot tell which state a moment is in`)
const inRing = (r, x, y) => {
  let odd = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [[ax, ay], [bx, by]] = [r[i], r[j]]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
  }
  return odd
}
const stateOf = (lat, lng) =>
  shapes?.find((s) => s.polys.some((p) => inRing(p[0], lng, lat) && !p.slice(1).some((h) => inRing(h, lng, lat))))?.code
// "Give up Paonta" ends in another state than the leg it replaces.
for (const l of legs)
  for (const o of [l.primary, ...l.planB]) {
    const to = o.onward ? (o.onward.to ?? l.primary.to) : o.to
    const s = to?.lat != null ? stateOf(to.lat, to.lng) : undefined
    if (s && s !== l.states.at(-1)) o.ends = s
    // The state of the town where he changes, for the hours he spends there.
    const via = o.onward && o.to?.lat != null ? stateOf(o.to.lat, o.to.lng) : undefined
    if (via) o.via = via
  }
// One step per leg carries the leg: the moment it leaves. "Get down at Gaya" must not say "be there by".
const legById = new Map(legs.map((l) => [l.id, l]))
const mark = (d) => {
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3)
  const line = d.timeline.map((t) => {
    const c = { ...t }
    if (c.kind === 'admin' && /\b(Tatkal|IRCTC|NTES|RailOne|Check in for both flights)\b/.test(c.text)) c.anywhere = true
    if (/^(A plan choice|Your own timing)/.test(c.howToCheck ?? '')) {
      c.choice = true
      delete c.howToCheck
    }
    return c
  })
  const own = days.includes(d) ? legs.filter((l) => l.day === d.day && !l.cutId).map((l) => l.id) : []
  for (const id of new Set([...line.flatMap((t) => t.legId ?? []), ...own])) {
    const l = legById.get(id)
    const with_ = line.filter((t) => t.legId === id)
    for (const t of with_) t.legId = null
    if (!l || l.day !== d.day) continue
    const dep = l.primary.dep
    // The day was written with last month's minute. The ticket page wins.
    const near = dep && with_.find((t) => t.kind === 'move' && Math.abs(mins(t.at) - mins(dep)) <= 20)
    if (near) near.at = dep
    const exact = dep ? with_.find((t) => t.at === dep) : (with_.find((t) => t.kind === 'move') ?? with_[0])
    if (exact) {
      Object.assign(exact, { legId: id, kind: 'move' })
      continue
    }
    {
      const o = l.primary
      for (const t of line) if (mins(t.at) < mins(dep) && mins(t.at) + (t.mins ?? 0) > mins(dep)) t.mins = mins(dep) - mins(t.at)
      line.push({
        at: dep,
        kind: 'move',
        text: o.number && /train|flight/.test(o.mode) ? `Board ${o.number} to ${l.to}.` : `Take the ${o.name} to ${l.to}.`,
        place: o.from.name,
        lat: o.from.lat,
        lng: o.from.lng,
        mins: o.durationMin ?? 60,
        legId: id,
        confidence: o.confidence,
        sourceIds: o.sourceIds,
        howToCheck: o.howToCheck,
      })
    }
  }
  for (const t of line) if (t.lat && t.lng) t.state = stateOf(t.lat, t.lng)
  // "Be on the platform" was written by someone who knew the station. The ticket card takes its time from there.
  for (const t of line) {
    const l = own.includes(t.legId) && legById.get(t.legId)
    const step = l && line.findLast((x) => BE_THERE.test(x.text) && mins(x.at) < mins(t.at) && mins(x.at) > mins(t.at) - 150)
    if (step) l.primary.there ??= step.at
  }
  return {
    ...d,
    timeline: line
      .map((t, i) => [t, i])
      .sort((a, b) => mins(a[0].at) - mins(b[0].at) || a[1] - b[1])
      .map((x) => x[0]),
  }
}
days = days.map(mark)
cuts = cuts.map((c) => ({ ...c, swap: c.swap?.map(mark) }))
{
  // What the planner must know about each step once the plan has moved: is it on board, in which town, does it speak of getting out?
  const ride = (d, t) => {
    const l = legById.get(t.legId)
    const go = departure(l.primary, l.date) ?? istToMs(d.date, t.at)
    return { id: l.id, go, end: arrival(l.primary, l.date) ?? go + (l.primary.durationMin ?? t.mins ?? 60) * 6e4 }
  }
  const main = days.flatMap((d) => d.timeline.flatMap((t) => (t.legId ? [ride(d, t)] : [])))
  const WEEK = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }
  const says = new Map(sources.map((s) => [s.id, s.says ?? '']))
  const learn = (d, own) => {
    const rides = own ? main : d.timeline.flatMap((t) => (t.legId ? [ride(d, t)] : []))
    // Asleep he is in his bed, not at the station the town is named after.
    const bed = d.stay?.lat != null && !/^berth/i.test(d.stay.area) ? d.stay : null
    for (const t of d.timeline)
      if (
        bed &&
        t.lat != null &&
        (t.kind === 'sleep' || /\bbed\b|^check in\b/i.test(t.text)) &&
        Math.hypot(t.lat - bed.lat, t.lng - bed.lng) < 0.25
      )
        Object.assign(t, { lat: bed.lat, lng: bed.lng })
    const located = d.timeline.map((t) => (t.lat != null ? [t.lat, t.lng] : null))
    d.timeline.forEach((t, i) => {
      if (t.legId) return
      const at = istToMs(d.date, t.at)
      const on = rides.find((r) => at > r.go && at < r.end)
      if (on && !t.anywhere) t.ride = true
      else if (t.lat == null) {
        const from = d.timeline.findLastIndex((x, j) => j < i && x.legId)
        const town = located.findLast((x, j) => x && j < i && j > from) ?? located.find((x, j) => x && j > i)
        if (town) t.town = town
      }
      if (own && /^(Reach|Arrive|Get down)\b/.test(t.text)) {
        const by = main
          .filter((r) => r.go < at)
          .sort((a, b) => a.go - b.go)
          .at(-1)
        if (by && at > by.end - 36e5 && at < by.end + 2 * 36e5) t.arrives = by.id
      }
      if (t.kind === 'see' && !/from outside/.test(t.text)) {
        const m = (t.sourceIds ?? []).map((id) => says.get(id).match(/closed (?:on )?(mon|tue|wed|thu|fri|sat|sun)/i)).find(Boolean)
        if (m && !/\bPark and\b/.test(t.text)) t.shut = [WEEK[m[1].toLowerCase()]]
        if (t.shut?.includes(dowOf(d.date))) notes.push(`day ${d.day} ${t.at}: closed that day? ${t.text}`)
      }
    })
  }
  for (const d of days) learn(d, true)
  for (const c of cuts) for (const d of c.swap ?? []) learn(d, false)
}

// ---------- checks
const known = new Set(sources.map((s) => s.id))
if (known.size !== sources.length) bad(`${sources.length - known.size} source ids are used twice`)
const have = days.map((d) => d.day)
for (let n = 1; n <= 29; n++) {
  const c = have.filter((x) => x === n).length
  if (c > 1) bad(`day ${n} appears ${c} times`)
  if (!c) draft ? notes.push(`day ${n} is missing`) : bad(`day ${n} is missing`)
}
const legIds = new Set()
for (const l of legs) {
  if (legIds.has(l.id)) bad(`leg ${l.id} appears twice`)
  legIds.add(l.id)
}
const refs = (o, at) => {
  for (const i of o?.sourceIds ?? []) if (!known.has(i)) bad(`${at}: source ${i} does not exist`)
  if (o?.confidence === 'unverified' && !o.howToCheck && !o.choice) bad(`${at}: unverified without a way to check`)
}
for (const d of days) {
  for (const t of d.timeline) {
    refs(t, `day ${d.day} ${t.at}`)
    if (t.legId && !legIds.has(t.legId)) bad(`day ${d.day} ${t.at}: leg ${t.legId} is missing`)
  }
  refs(d.stay, `day ${d.day} stay`)
}
const fog = (rules?.fogCancellations ?? []).map((f) => ({ ...f, dateRange: f.dateRange ?? null }))
for (const l of legs)
  for (const [i, o] of [l.primary, ...(l.planB ?? [])].entries()) {
    const at = `${l.id} ${i ? `plan B${i}` : 'primary'} ${o.name ?? ''} ${o.number ?? ''}`.trim()
    refs(o, at)
    const r = runsOn(o.runs, leaves(o, l.date))
    if (r === false && i) {
      notes.push(`dropped ${at}: does not run on ${leaves(o, l.date)} (${o.runs})`)
      o.drop = true
      continue
    }
    if (r === false) bad(`${at}: does not run on ${l.date} (${o.runs})`)
    const f = fogHit(fog, o, leaves(o, l.date), leaves(o, l.date))
    if (f) (i ? notes : errors).push(`${at}: ${f}`)
    if (o.mode === 'train' && o.number && r === null) notes.push(`${at}: running days not understood (${o.runs})`)
  }
for (const l of legs) l.planB = l.planB.filter((o) => !o.drop)
// A line of the day about a ride says the same as the ride, so it rests on the same official pages.
for (const d of days)
  for (const t of d.timeline) {
    const own = legs.find((l) => l.id === (t.legId ?? t.arrives))?.primary.sourceIds ?? []
    const official = own.filter((id) => sources.some((x) => x.id === id && x.official))
    if (t.confidence === 'verified' && official.length) t.sourceIds = [...new Set([...official, ...(t.sourceIds ?? [])])]
  }
// A traveller must be where the next day starts.
const main = legs
  .filter((l) => !l.cutId)
  .sort((a, b) => (departure(a.primary, a.date) ?? istToMs(a.date, '12:00')) - (departure(b.primary, b.date) ?? istToMs(b.date, '12:00')))
for (let i = 1; i < main.length; i++) {
  const [a, b] = [main[i - 1], main[i]]
  if (a.primary.arr && b.primary.dep) {
    const end = istToMs(a.date, a.primary.arr) + (a.primary.arrDayOffset ?? 0) * 864e5
    const go = istToMs(b.date, b.primary.dep)
    if (go < end) bad(`${b.id} leaves before ${a.id} arrives`)
    else if (go - end < 40 * 6e4 && a.primary.number !== b.primary.number)
      notes.push(`${a.id} to ${b.id}: only ${Math.round((go - end) / 6e4)} minutes to change`)
  }
}

const pack = {
  format: 'aawara-pack',
  version: mine.version ?? 1,
  builtAt: new Date().toISOString(),
  // The phone stays known to "Ask Musafir" when the trip gets a new version.
  ...(fs.existsSync('private/ask-mark.txt') ? { ask: fs.readFileSync('private/ask-mark.txt', 'utf8').trim() } : {}),
  researchedOn: '2026-12-29',
  startDate: '2026-12-31',
  days,
  legs,
  cuts,
  without: mine.without ?? [],
  permits: rules?.permits ?? [],
  fog,
  advisories: rules?.advisories ?? [],
  calendar: rules?.calendar ?? [],
  sources,
  verdict: mine.verdict ?? { headline: 'Draft', body: [], full28: [] },
  problems: mine.problems ?? blocks.flatMap(([, b]) => b?.problems ?? []),
  couldNotVerify: mine.couldNotVerify ?? [...blocks.flatMap(([, b]) => b?.couldNotVerify ?? []), ...(rules?.couldNotVerify ?? [])],
  budget: mine.budget ?? { totalInr: 0, perDayInr: 0, note: '' },
  todo: (mine.todo ?? []).map((t) => ({
    ...t,
    ...(t.parts && {
      parts: t.parts.map(({ number, ...p }) => {
        if (!p.leg) return days.some((d) => d.day === p.day && d.stay) ? p : bad(`to-do ${t.id}: day ${p.day} has no bed`) || p
        const l = legs.find((x) => x.id === p.leg)
        const option = l ? [l.primary, ...l.planB].findIndex((o) => o.number === number || o.name === number) : -1
        if (option < 0) bad(`to-do ${t.id}: ${p.leg} has no ${number}`)
        return { ...p, option }
      }),
    }),
  })),
}
const streets = read('private/plan/streets.json')
if (streets) pack.streets = streets
{
  const line = moments(pack, buildPlan(pack, []))
  for (const m of line) if (m.cannot) bad(`${m.leg.id} cannot be caught after ${m.cannot.from.id}`)
  for (const l of legs.filter((x) => !x.cutId)) if (!line.some((m) => m.leg?.id === l.id)) bad(`leg ${l.id} is not on any day`)
}
const table = []
const detail = []
if (days.length) {
  checkPack(pack)
  for (const a of unused) bad(`text to fix was not found: "${a.slice(0, 60)}"`)
  // Permits: the date in the form must not be later than the first arrival.
  for (const p of pack.permits.filter((x) => x.needed)) {
    const first = legs
      .filter((l) => !l.cutId && l.states.at(-1) === p.state)
      .map((l) => new Date((arrival(l.primary, l.date) ?? istToMs(l.date, '12:00')) + 198e5).toISOString().slice(0, 10))
      .sort()[0]
    if (!first) notes.push(`permit ${p.state}: no leg arrives there`)
    else if (!p.entryOn) bad(`permit ${p.state}: no entry date given`)
    else if (p.entryOn > first) bad(`permit ${p.state}: entry ${p.entryOn}, but you arrive ${first}`)
    if (p.applyBy && first && p.applyBy >= first) bad(`permit ${p.state}: apply by ${p.applyBy} is too late for ${first}`)
  }
  // Every cut, made alone, must give a plan whose steps, legs and sources all exist.
  for (const c of cuts) {
    refs(c, `cut ${c.id}`)
    const p = buildPlan(pack, [{ kind: 'cut', id: 'x', cutId: c.id }])
    if (c.losesStates.some((s) => p.states.includes(s))) bad(`cut ${c.id} says it loses a state that is still there`)
    for (const d of c.swap ?? []) {
      for (const t of d.timeline) {
        refs(t, `cut ${c.id} day ${d.day} ${t.at}`)
        if (t.legId && !legById.has(t.legId)) bad(`cut ${c.id} day ${d.day}: leg ${t.legId} is missing`)
      }
    }
    // Every journey of the shortened plan starts in the town where the one before it ended, and nobody "arrives" long after arriving.
    const line = moments(pack, p)
    let was
    for (const m of line) {
      if (m.cannot) bad(`cut ${c.id}: ${m.leg.id} cannot be made (${m.cannot.why})`)
      if (m.leg) {
        if (was && apart(landing(was.leg, was.option), m.option.from))
          bad(`cut ${c.id}: ${m.leg.id} starts far from where ${was.leg.id} ended`)
        was = m
      } else if (
        was &&
        /^(Reach|Arrive|Get down)\b/.test(m.item.text) &&
        !/check in/i.test(m.item.text) &&
        Math.abs(m.start - was.end) > 4 * 36e5
      )
        bad(`cut ${c.id}: "${m.item.text.slice(0, 40)}" on ${m.date}, but ${was.leg.id} arrived long before`)
      else if (was && !m.item.anywhere && m.item.lat != null && m.start > was.end && apart(landing(was.leg, was.option), m.item))
        bad(`cut ${c.id}: "${m.item.text.slice(0, 40)}" is not where ${was.leg.id} ended`)
    }
    const used = p.days
      .flatMap((d) => (d.type === 'trip' ? legsOn(pack, d.src) : []))
      .sort(
        (a, b) => (departure(a.primary, a.date) ?? istToMs(a.date, '12:00')) - (departure(b.primary, b.date) ?? istToMs(b.date, '12:00')),
      )
    for (const l of legs.filter((x) => x.cutId === c.id)) if (!used.includes(l)) bad(`cut ${c.id}: its leg ${l.id} is never travelled`)
    for (let i = 1; i < used.length; i++) {
      const [end, go] = [arrival(used[i - 1].primary, used[i - 1].date), departure(used[i].primary, used[i].date)]
      if (end && go && go < end) bad(`cut ${c.id}: ${used[i].id} leaves before ${used[i - 1].id} arrives`)
    }
  }
  // Each leg shows up once, at the minute it leaves.
  const seen = new Map()
  for (const m of moments(pack, buildPlan(pack, []))) if (m.leg) seen.set(m.leg.id, (seen.get(m.leg.id) ?? 0) + 1)
  for (const l of legs.filter((x) => !x.cutId))
    if (seen.get(l.id) !== 1) bad(`${l.id} is shown ${seen.get(l.id) ?? 0} times in the timeline`)
  const shop = /\bL\d\d\b|\b(this|next|the) block\b|skeleton|hand-over|north-east file|\bplan B\d/i
  const look = (x, at) => {
    if (typeof x === 'string') shop.test(x) && bad(`${at} talks shop: "${x.match(shop)[0]}" in "${x.slice(0, 80)}"`)
    else if (x && typeof x === 'object')
      for (const [k, v] of Object.entries(x)) if (!/^(id|leg|legId|paid|sourceIds|url|cutId|covers|arrives)$/.test(k)) look(v, `${at}.${k}`)
  }
  for (const k of ['days', 'legs', 'cuts', 'permits', 'advisories', 'calendar', 'problems', 'couldNotVerify', 'todo', 'verdict'])
    look(pack[k], k)
  // A source is a page he can open himself, never the inner data service of a site.
  for (const s of pack.sources)
    if (/\/\/[^/]*(cttrainsapi|securedapi)|getTrains\.aspx|getAvailability/i.test(s.url))
      bad(`${s.id} is not a public page: ${s.url.slice(0, 60)}`)
  const plan = buildPlan(pack, [])
  for (const p of problemsIn(pack, plan)) notes.push(`planner: day ${p.day}: ${p.text ?? p.what ?? JSON.stringify(p)}`)
  for (const c of pack.cuts) for (const n of c.removesDays) if (!have.includes(n)) bad(`cut ${c.id} removes day ${n}, which is not there`)
  if (!draft)
    for (let n = 1; n <= 27; n++) {
      const at = istToMs(days.find((d) => d.day === n).date, '12:00')
      const all = repairs(pack, [], { at, lostDays: 1, reason: 'late' })
      const best = all[0]
      const keeps = all.find((r) => !r.daysLate)
      if (!keeps) bad(`losing day ${n} leaves no way to be home on time`)
      for (const r of all.filter((r) => !r.daysLate).slice(0, 1))
        for (const p of r.problems)
          detail.push(`  day ${n} lost, ${r.id}: ${p.text}${p.fix ? ` -> ${p.fix.label}` : p.soft ? '' : ' -> NO ANSWER'}`)
      table.push(
        `  day ${String(n).padStart(2)}: ${best?.title}. Loses ${best?.loses.join(' ') || 'nothing'}, ${best?.daysLate} days late, ${best?.problems.length} to fix (${best?.problems.filter((p) => !p.fix && !p.soft).length} without an answer). On time: ${keeps?.title ?? 'none'}`,
      )
    }
  const at = Date.now()
  const b = bookings(pack, plan, [], at)
  console.log(
    `states ${plan.states.length}: ${plan.states.join(' ')}\nbookings ${b.length}: ${b.filter((x) => x.urgency === 'now').length} to do now`,
  )
}

// ---------- public help: general truths only. Anything that hints at where or when goes nowhere near it.
if (rules) {
  const fix = (s) =>
    s.replace(
      'Drop one stop from the plan. A state seen from a station still counts.',
      'Drop one stop from the plan. The road will still be there.',
    )
  const deep = (x) =>
    typeof x === 'string'
      ? fix(x)
      : Array.isArray(x)
        ? x.map(deep)
        : x && typeof x === 'object'
          ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deep(v)]))
          : x
  const ok = new Set(['railRules', 'flightRules', 'emergency', 'troubles'])
  const tells = [
    /\bJan(uary)?\b/i,
    /2027/,
    /\bday \d+\b/i,
    /\byour (route|plan|visit|trip|train)\b/i,
    /\b31 Dec/i,
    // Every way of a journey, not only the first: the first can change on the day itself.
    ...legs.flatMap((l) =>
      [l.primary, ...l.planB].flatMap((o) => (/^\d{5}$/.test(o.number ?? '') ? [new RegExp(`\\b${o.number}\\b`)] : [])),
    ),
  ]
  const help = {}
  const dropped = []
  pack.rules = []
  for (const k of ok)
    help[k] = deep(rules[k]).filter((x) => {
      const s = JSON.stringify({ ...x, sourceIds: undefined })
      const hit = tells.find((t) => t.test(s))
      if (hit && k !== 'troubles') {
        dropped.push(`${k}: ${x.id ?? x.label} (${s.match(hit)[0]})`)
        if (k !== 'emergency') pack.rules.push(x)
        return false
      }
      if (hit) bad(`help text gives the trip away: ${x.id}: ${s.match(hit)[0]}`)
      return true
    })
  const used = new Set([...ok].flatMap((k) => help[k].flatMap((x) => x.sourceIds ?? [])))
  help.sources = rules.sources
    .filter((s) => used.has(s.id))
    .map(({ id, title, url, checkedOn, official }) => ({ id, title, url, checkedOn, official }))
  fs.writeFileSync('src/data/help.json', `${JSON.stringify(help)}\n`)
  if (dropped.length) notes.push(`kept out of the public help text: ${dropped.join('; ')}`)
}

fs.writeFileSync('private/trip.json', JSON.stringify(pack))
let sealed = null
if (!errors.length || draft) {
  const kf = 'private/pack-key.json'
  const k = read(kf) ?? { id: C.toB64u(C.randomBytes(9)), key: C.toB64u(C.randomBytes(32)) }
  fs.writeFileSync(kf, JSON.stringify(k))
  const box = await C.seal(C.fromB64u(k.key), await C.gzip(C.utf8(JSON.stringify(pack))))
  fs.mkdirSync('public/pack', { recursive: true })
  for (const f of fs.readdirSync('public/pack')) if (f.endsWith('.bin')) fs.unlinkSync(`public/pack/${f}`)
  fs.writeFileSync(`public/pack/${k.id}.bin`, box)
  const file = Buffer.concat([Buffer.from(`${k.key}\n`), Buffer.from(box)])
  fs.writeFileSync('private/aawara.musafir', file)
  const back = await readPackFile(new Blob([file]))
  if (JSON.stringify(back) !== JSON.stringify(pack)) bad('the sealed pack does not open to the same plan')
  sealed = `${(box.length / 1024).toFixed(0)} KB sealed`
}
console.log(`days ${days.length}, legs ${legs.length}, sources ${sources.length}${sealed ? `, ${sealed}` : ''}`)
if (table.length) console.log(`\nIF A DAY IS LOST\n${table.join('\n')}\n${detail.join('\n')}`)
console.log(`\nNOTES ${notes.length}\n${notes.map((n) => `  ${n}`).join('\n')}`)
console.log(`\nERRORS ${errors.length}\n${errors.map((n) => `  ${n}`).join('\n')}`)
await vite.close()
process.exit(errors.length && !draft ? 1 : 0)
