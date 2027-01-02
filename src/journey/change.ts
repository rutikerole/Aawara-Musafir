import { STATES } from '../atlas/states'
import { addDays, daysBetween, prettyDate } from '../core/clock'
import type { JourneyDay, JourneyRow, JourneyStop } from '../core/shelf'
import { PERMIT, sightsNear, townOf } from './atlas'
import { legsOf } from './plan'
import { atHome } from './rides'
import { type Change, compare, type Halt, type Knot, type Laid, type Moves, nightRide, pull, type Thread, toldOf } from './route'

/** A thing he has booked for a journey of his own, as far as the plan has to know it. */
export interface Booked {
  id: string
  title: string
  from: string
  to?: string
  date: string
  until?: string
  /** Only a place in the queue. It holds the day like a ticket, but nobody may call it one. */
  wait?: boolean
}
type Row = Pick<JourneyRow, 'from' | 'days' | 'by' | 'ground' | 'rides' | 'back' | 'end' | 'not' | 'out'>

/** What the hours of today say: the town he has come to, although the plan counts it from tomorrow, and the one he sits in the bus to. */
export interface Road {
  arrived?: string | undefined
  riding?: string | undefined
}
/** A journey as a thread. The key of a place is its number in the plan of this moment. */
export function threadOf(j: Row, today: string, booked: Booked[] = [], road: Road = {}): Thread {
  const legs = legsOf(j.days)
  /** He has not left yet. The ride out and the first day can still be changed. */
  const waits = atHome(j, today)
  const halts: Halt[] = legs.map((l, i) => {
    const on = j.days.slice(l.first, l.last + 1).filter((d) => d.stops.some((s) => s.on && s.town === l.stop.town && !s.home)).length
    const first = l.stop.home ? l.last : Math.min(l.first + on, l.last)
    const arr = j.days[first]?.date as string
    const dep = j.days[l.last]?.date as string
    const next = legs[i + 1]
    /** He sits on the way there already: that ride is no longer a plan. */
    const off = (j.days[l.first]?.date as string) <= today && first > l.first
    // Two places on one day: he is in the later one from that day on.
    const gone =
      dep < today || (dep === today && !next?.stop.home && (next?.first === l.last || Boolean(next && next.stop.town === road.arrived)))
    // The short way home is made in the evening of the last day. Until he is off he can still stay.
    const evening = l.stop.home && dep === today && i > 0 && l.first === legs[i - 1]?.last && road.riding !== l.stop.town
    const came = l.stop.town === road.arrived && !l.stop.home && i > 0 && j.days[legs[i - 1]?.last ?? 0]?.date === today
    return {
      key: `p${i}`,
      town: l.stop.town,
      code: l.stop.code,
      ...(l.stop.ut ? { ut: l.stop.ut } : {}),
      lat: l.stop.lat,
      lng: l.stop.lng,
      arr,
      dep,
      states: l.stop.ut || l.stop.home ? [] : [l.stop.code],
      when: waits ? 'next' : gone ? 'past' : evening ? 'next' : arr <= today || off || came ? 'here' : 'next',
      ...(l.stop.home ? { home: true as const } : {}),
      min: 0,
    }
  })
  const from = townOf(j.from)
  return {
    from: from ? { town: from.name, lat: from.lat, lng: from.lng, code: from.code, ...(from.ut ? { ut: from.ut } : {}) } : null,
    start: j.days[0]?.date ?? today,
    halts,
    knots: booked.flatMap((b) => knotOf(b, halts, from?.name ?? '', j.days[0]?.date ?? today)),
    by: j.by,
    ground: j.ground,
    rides: j.rides ?? {},
    today,
    gap: nightRide,
  }
}
const same = (a: string, b: string) => (townOf(a)?.name ?? a).toLowerCase() === (townOf(b)?.name ?? b).toLowerCase()
/** Where a ticket sits on the thread. One that fits nowhere, or that is for another day than the plan, holds nothing. It is only kept. */
function knotOf(b: Booked, halts: Halt[], home: string, start: string): Knot[] {
  if (b.to) {
    const to = b.to
    const first = halts[0]
    if (first?.when === 'next' && b.date === start && home && same(home, b.from) && same(first.town, to))
      return [{ id: b.id, say: b.title, from: '', to: first.key, date: b.date }]
    const all = halts.flatMap((h, i) => {
      const n = halts[i + 1]
      return n && n.when === 'next' && h.dep === b.date && same(h.town, b.from) && same(n.town, to) ? [{ h, n }] : []
    })
    const near = all[0]
    return near ? [{ id: b.id, say: b.title, from: near.h.key, to: near.n.key, date: b.date }] : []
  }
  const h = halts.find((x) => x.when !== 'past' && same(x.town, b.from) && b.date >= x.arr && b.date <= x.dep)
  // He sleeps there already: his nights are a matter of leaving, not of coming.
  return h && h.when === 'next' ? [{ id: b.id, say: b.title, from: h.key, date: b.date, ...(b.until ? { until: b.until } : {}) }] : []
}

/** The days of the new plan. What he has seen, ticked and written stays with its place. */
export function daysOf(j: Row, t: Thread, l: Laid): JourneyDay[] {
  const legs = legsOf(j.days)
  const old = new Map(t.halts.map((h, i) => [h.key, { h, leg: legs[i] as (typeof legs)[number] }]))
  /** What lies in a town he still comes to is seen there, and not from the town next to it. */
  const live = new Set(l.halts.filter((h) => h.when !== 'past' && !h.home).map((h) => h.town))
  const moved = new Map<string, string[]>()
  const away = (h: Halt, x: JourneyStop['see'][number]) => {
    const town = x.done ? undefined : sightsNear(h, 30).find((s) => s.name === x.name)?.town
    return town && town !== h.town && live.has(town) ? town : undefined
  }
  const given = new Set<string>()
  for (const h of l.halts)
    for (const x of old.has(h.key) ? stopsOf(j, old.get(h.key)?.leg).flatMap((s) => s.see) : []) {
      const town = away(h, x)
      if (town) moved.set(town, [...(moved.get(town) ?? []), x.name])
      // What stands anywhere in the plan already. A new day never offers the same sight twice.
      else given.add(x.name)
    }
  const days = new Map<string, JourneyStop[]>()
  const put = (date: string, s: JourneyStop) => days.set(date, [...(days.get(date) ?? []), s])
  l.halts.forEach((h, i) => {
    const o = old.get(h.key)
    const prev = l.halts[i - 1]
    const base = { town: h.town, code: h.code, lat: h.lat, lng: h.lng, note: '', ...(h.ut ? { ut: h.ut } : {}) }
    if (h.when === 'past' && o) {
      for (const d of j.days.slice(o.leg.first, o.leg.last + 1))
        for (const s of d.stops) if (s.town === h.town && Boolean(s.home) === Boolean(h.home)) put(d.date, s)
      return
    }
    const from = prev?.town ?? t.from?.town ?? ''
    // The days on the road before it: from the evening he leaves to the morning he is there.
    const first = prev ? addDays(prev.dep, 1) : addDays(h.arr, -wayIn(t, l))
    if (h.home) {
      const n = daysBetween(first, h.dep)
      if (n < 0) put(h.dep, { ...base, see: [], on: from, home: true })
      else for (let k = 0; k <= n; k++) put(addDays(first, k), { ...base, see: [], on: from, home: true })
      return
    }
    for (let d = first; d < h.arr; d = addDays(d, 1)) put(d, { ...base, see: [], on: from })
    const n = daysBetween(h.arr, h.dep) + 1
    const was = (o ? stopsOf(j, o.leg).filter((s) => !s.on) : []).map((s) =>
      s.see.some((x) => away(h, x)) ? { ...s, see: s.see.filter((x) => !away(h, x)) } : s,
    )
    const own = [...new Set(moved.get(h.town) ?? [])].filter((x) => !given.has(x))
    moved.delete(h.town)
    for (const x of own) given.add(x)
    if (was.length === n) {
      // Each of them goes to the emptiest day that is still to come.
      for (const name of own) {
        const k = was.map((_, k) => k).filter((k) => addDays(h.arr, k) >= t.today || k === n - 1)
        const to = k.reduce((a, b) => ((was[b]?.see.length ?? 0) < (was[a]?.see.length ?? 0) ? b : a))
        const s = was[to] as JourneyStop
        was[to] = { ...s, see: [...s.see, { name }] }
      }
      was.forEach((s, k) => {
        put(addDays(h.arr, k), s)
      })
      return
    }
    // More or fewer days than before. Days gone by stay as they were, the rest is dealt out again.
    const gone = h.when === 'here' ? was.filter((_, k) => addDays(h.arr, k) < t.today) : []
    const rest = was.slice(gone.length)
    const left = n - gone.length
    const ticked = rest.flatMap((s) => s.see.filter((x) => x.done))
    const open = [...own.map((name) => ({ name })), ...rest.flatMap((s) => s.see.filter((x) => !x.done))]
    const want = Math.max(3, Math.min(9, n * 4)) - gone.flatMap((s) => s.see).length - ticked.length
    for (const x of sightsNear(h, 15)) {
      if (open.length >= want) break
      if (given.has(x.name) || (x.town !== h.town && live.has(x.town))) continue
      given.add(x.name)
      open.push({ name: x.name })
    }
    const notes = rest.map((s) => s.note).filter(Boolean)
    gone.forEach((s, k) => {
      put(addDays(h.arr, k), s)
    })
    for (let k = 0; k < left; k++) {
      const part = open.slice(Math.round((k * open.length) / left), Math.round(((k + 1) * open.length) / left))
      put(addDays(h.arr, gone.length + k), { ...base, see: k === 0 ? [...ticked, ...part] : part, note: k === 0 ? notes.join('\n') : '' })
    }
  })
  const dates = [...days.keys()].sort()
  return dates.map((date) => ({ date, stops: days.get(date) as JourneyStop[] }))
}
/** Days on the road before the first place. */
function wayIn(t: Thread, l: Laid): number {
  const [a, b] = [t.halts[0], l.halts[0]]
  if (!a || !b) return 0
  if (a.key === b.key && l.rides[b.town] === t.rides[b.town]) return daysBetween(t.start, a.arr)
  return t.from && t.from.town !== b.town ? Math.max(0, t.gap(t.from, b, l.rides[b.town] ?? t.by) - 1) : 0
}
const stopsOf = (j: Row, l?: { stop: JourneyStop; first: number; last: number }): JourneyStop[] =>
  l
    ? j.days
        .slice(l.first, l.last + 1)
        .flatMap((d) => d.stops.filter((s) => s.town === l.stop.town && Boolean(s.home) === Boolean(l.stop.home)))
    : []

export interface Preview {
  laid: Laid
  moves: Moves
  row: Row
  /** What he has to look at again, in plain words, the most urgent first. */
  check: string[]
  /** What the plan did by itself, so that nothing happens behind his back. */
  told: string[]
}
/** A change, worked out but not yet done. `released` are the tickets he lets go. */
export function preview(
  j: Row,
  today: string,
  changes: Change[],
  booked: Booked[] = [],
  released: ReadonlySet<string> = new Set(),
  road: Road = {},
): Preview {
  const t = threadOf(j, today, booked, road)
  const laid = pull(t, changes, released)
  const moves = compare(t, laid)
  if (laid.cannot) return { laid, moves, row: j, check: [], told: [] }
  const days = daysOf(j, t, laid)
  const towns = new Set(laid.halts.map((h) => h.town))
  const rides = Object.fromEntries(Object.entries(laid.rides).filter(([k]) => towns.has(k)))
  const { rides: _, end, ...rest } = j
  const last = days.at(-1)?.date ?? ''
  const ended = changes.some((c) => c.do === 'end')
  const row: Row = {
    ...rest,
    days,
    ...(Object.keys(rides).length ? { rides } : {}),
    // Another first day: then the question whether he has left begins anew.
    ...(changes.some((c) => c.do === 'start') ? { out: undefined } : {}),
    ...(ended ? { end: last } : end ? { end } : {}),
  }
  return { laid, moves, row, check: checks(moves, booked, released, row), told: told(laid) }
}
function told(l: Laid): string[] {
  return [
    ...(l.earliest ? [`Sooner is not possible. The first day you can be done is ${prettyDate(l.earliest)}.`] : []),
    ...l.dropped.map((h) => `${h.town} had to go, so that the last day fits.`),
    ...toldOf(l),
  ]
}
function checks(m: Moves, booked: Booked[], released: ReadonlySet<string>, j: Row): string[] {
  const out: string[] = []
  for (const b of booked) if (released.has(b.id)) out.push(`Cancel ${b.title}, ${prettyDate(b.date)}. The app cannot do that for you.`)
  for (const r of m.rides) out.push(`${r.from} to ${r.to}, ${prettyDate(r.date)}: look up the ride. It is not checked.`)
  const moved = m.places.filter((p) => p.was && p.now && p.was[0] !== p.now[0])
  const same = moved.filter((p) => !m.rides.some((r) => r.to === p.town))
  if (same.length) out.push(`${same.map((p) => p.town).join(', ')}: other dates now. Look again if the train or bus runs that day.`)
  for (const s of m.gained) if (PERMIT[s] !== undefined) out.push(`${STATES[s].name}: you need a permit before you go in.`)
  if (j.end && m.end.now > j.end) out.push(`You wanted to be done by ${prettyDate(j.end)}. This ends ${prettyDate(m.end.now)}.`)
  return out
}
