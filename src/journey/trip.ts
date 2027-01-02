import { STATES } from '../atlas/states'
import { addDays, daysBetween, istDate, istTime, istToMs } from '../core/clock'
import {
  arrival,
  BE_THERE,
  entered,
  isBerth,
  landing,
  leaves,
  legOf,
  type Moment,
  optionOf,
  type Plan,
  type PlanOp,
  plainName,
  runsOn,
  wrote,
} from '../core/planner'
import { namesDay } from '../core/redate'
import { ANYHOW } from '../core/rough'
import type { By } from '../core/shelf'
import type { Cut, Leg, LegOption, Mode, StateCode, Stay, TimelineItem, Todo, TripDay, TripPack } from '../core/types'
import { dishOf, hop, km, PERMIT, sightsNear, TOWNS, townOf } from './atlas'
import { permitFor, rideOption } from './pack'
import { rideDays } from './plan'
import type { At, Halt, Knot, Laid, Thread } from './route'

/**
 * The big trip on the same table as his own journeys. Its pages were written by hand for one order of places, so they are taken
 * apart into what happens in each town and what happens on the way, laid out anew, and sewn together again.
 * What he keeps, he keeps word for word. What is new says that nobody has checked it.
 */
export interface TripNow {
  pack: TripPack
  ops: PlanOp[]
  plan: Plan
  line: Moment[]
  now: number
  today: string
  done: ReadonlySet<string>
  /** Rides that do not go on their new day, and the one of the same way that does: the day it is for, and when it is there. */
  swap?: ReadonlyMap<string, { option: number; date: string }>
}
/** One line of a page, with the day it stands on in the plan as it is now. */
interface Tok {
  src: TripDay
  i: number
  key: string
  date: string
  at: number
  end: number
  item: TimelineItem
  leg?: Leg
  option?: LegOption
}
interface Part {
  halt: Halt
  toks: Tok[]
  /** Which state each page counts because of this place. */
  brings: Map<TripDay, StateCode[]>
}
/** Everything between two places: the rides, the changes, the sleep in the berth. */
interface Way {
  legs: Tok[]
  toks: Tok[]
}
export interface Chain {
  home: Tok[]
  parts: Part[]
  /** `ways[i]` leads to `parts[i]`. */
  ways: Way[]
  free: Map<string, 'rest' | 'ill' | 'gap' | 'late'>
  from: At
  start: string
}
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * 60
/** Further apart than this is another town. */
const NEAR = 40
const BYS: Record<Mode, By> = {
  train: 'train',
  bus: 'bus',
  flight: 'flight',
  'shared-taxi': 'car',
  cab: 'car',
  ferry: 'bus',
  local: 'bus',
}
const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
const clock = (m: number) => {
  const x = ((Math.round(m / 5) * 5) % DAY) + (m < 0 ? DAY : 0)
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
}
/** Minutes since midnight. */
const minuteOf = (ms: number) => mins(istTime(ms))
/** The later one of two dates. */
const later = (a: string, b: string) => [a, b].sort()[1] as string
const near = (a?: { lat?: number | null; lng?: number | null } | null, b?: { lat?: number | null; lng?: number | null } | null) =>
  a?.lat != null && a.lng != null && b?.lat != null && b.lng != null && km(a as At, b as At) <= NEAR

/** The town behind a name like "New Town / Old Town" or "Town (Station)". */
function placeOf(label: string, spot: { name?: string; lat?: number | null; lng?: number | null }, code?: StateCode): At {
  const words = [
    label.match(/\bnear ([A-Z][\w' ]+)$/)?.[1],
    label.replace(/\(.*?\)/g, '').trim(),
    ...label.split(/[()/,]/).map((x) => x.trim()),
    spot.name,
  ]
  for (const w of words) {
    const t = w ? townOf(w) : undefined
    if (t && (spot.lat == null || km(t, spot as At) < 60)) return { ...t, town: t.name, code: code ?? t.code }
  }
  if (spot.lat != null && spot.lng != null) {
    const at = { lat: spot.lat, lng: spot.lng }
    const best = TOWNS.map((t) => ({ t, d: km(t, at) })).sort((a, b) => a.d - b.d)[0]
    if (best && best.d < 25) return { ...best.t, town: best.t.name, code: code ?? best.t.code }
    return { town: words[1] || label, ...at, code: code ?? best?.t.code ?? 'MH' }
  }
  return { town: words[1] || label, lat: 22, lng: 79, code: code ?? 'MP' }
}
/** "Be at the station", "Walk to the stand": steps that belong to the ride after them. */
const toRide = (x: TimelineItem) => !x.legId && x.kind !== 'see' && x.kind !== 'eat' && (x.kind === 'move' || BE_THERE.test(x.text))

/** A step can end up on a page with others. Its words still speak of the day they were written for, and what is over stays as he read it. */
function kept(x: TimelineItem, src: TripDay, m: Moment | undefined, now: number): TimelineItem {
  if (x.legId || !(namesDay(x.text) || /\b\d{5}\b|leaves at/.test(x.text))) return x
  if (m && m.start < now) return { ...x, text: m.item.text, over: true }
  return x.said ? x : { ...x, said: wrote(src) }
}
export function chainOf(t: TripNow): Chain {
  const { pack, plan } = t
  const at = new Map(t.line.map((m) => [m.key, m]))
  const all: Tok[] = []
  const free: Chain['free'] = new Map()
  for (const d of plan.days) {
    if (d.type === 'free') {
      free.set(d.date, d.reason)
      continue
    }
    const own = pack.days.includes(d.src) ? `${d.src.day}` : `${d.src.day}c`
    let off = 0
    const page: Tok[] = []
    for (const [i, item] of d.src.timeline.entries()) {
      const leg = item.legId ? legOf(pack, item.legId) : undefined
      if (item.legId && (!leg || plan.covered.has(leg.id))) continue
      const late = leg ? (plan.later[leg.id] ?? 0) : 0
      if (late > off) {
        // The ride goes some days later, and with it everything that only leads to it.
        for (let k = page.length - 1; k >= 0 && toRide((page[k] as Tok).item); k--) {
          const x = page[k] as Tok
          page[k] = { ...x, date: addDays(x.date, late - off), at: x.at + (late - off) * 24 * HOUR }
        }
        off = late
      }
      const key = `${own}.${i}`
      const m = at.get(key)
      const sure = m && !m.guess ? m : undefined
      // A sight that has moved to another day of its stay stands there, and not on the day of its page.
      const date = sure && !leg && !item.anywhere && m?.item.kind !== 'sleep' ? sure.date : addDays(d.date, off)
      const option = leg && optionOf(leg, plan)
      // Another ride than the page was written for, and nobody knows its hour: then the guess of the other pages counts, not the hour of the page.
      const told = sure ?? (option && !option.dep && option !== leg?.primary ? m : undefined)
      const start = told?.start ?? istToMs(option ? leaves(option, date) : date, option?.dep ?? item.at)
      const end = told?.end ?? start + (option ? (option.durationMin ?? 360) : (item.mins ?? 30)) * MIN
      page.push({ src: d.src, i, key, date, at: start, end, item: kept(item, d.src, m, t.now), ...(leg && option ? { leg, option } : {}) })
    }
    all.push(...page)
  }
  const first = all.findIndex((x) => x.leg)
  const home = first < 0 ? all : all.slice(0, first)
  const segs: { leg: Tok; way: Tok[]; own: Tok[]; place: At }[] = []
  for (const x of first < 0 ? [] : all.slice(first)) {
    const s = segs.at(-1)
    if (x.leg && x.option) {
      const spot = landing(x.leg, x.option)
      const other = x.option !== x.leg.primary && !near(spot, landing(x.leg, x.leg.primary))
      segs.push({ leg: x, way: [], own: [], place: placeOf(other ? spot.name : x.leg.to, spot, x.option.ends ?? x.leg.states.at(-1)) })
    } else if (s) (s.own.length || !(x.item.ride || x.item.arrives === s.leg.leg?.id || x.at < s.leg.end - MIN) ? s.own : s.way).push(x)
  }
  const one = (first < 0 ? undefined : all[first]?.leg)?.primary.from
  const from = placeOf(all[first]?.leg?.from ?? pack.days[0]?.base ?? 'Pune', one ?? {}, pack.days[0]?.states[0])
  /** How far he is: the last ride he has begun. */
  let begun = -1
  segs.forEach((s, k) => {
    const m = at.get(s.leg.key)
    if ((s.leg.at <= t.now && !m?.cannot) || t.done.has(s.leg.key) || plan.there[s.leg.leg?.id ?? ''] !== undefined) begun = k
  })
  const parts: Part[] = []
  const ways: Way[] = []
  /** For every stretch, the place it was counted to. */
  const partOf: number[] = []
  let way: Way = { legs: [], toks: [] }
  let here = -1
  segs.forEach((s, k) => {
    const next = segs[k + 1]
    way.legs.push(s.leg)
    way.toks.push(s.leg, ...s.way)
    partOf.push(parts.length)
    if (k === begun) here = parts.length
    const three = istToMs(addDays(istDate(s.leg.end - 3 * HOUR), 1), '03:00')
    const sleeps = next ? s.leg.end < three && next.leg.at > three : true
    // He stands here now and has not gone on yet. However short the stop was meant to be: when he says "here", he means this town.
    const stands = k === begun && t.now >= s.leg.end
    if (next && !stands && !(s.leg.leg?.stop ?? (sleeps || s.own.some((x) => x.item.kind === 'see')))) {
      way.toks.push(...s.own)
      return
    }
    const arr = istDate(s.leg.end)
    const last = s.own.at(-1)?.date ?? arr
    const dep = next ? istDate(next.leg.at) : later(last, arr)
    const back = !next && km(s.place, from) < NEAR
    parts.push({
      halt: {
        key: `h${s.leg.leg?.id}`,
        town: s.place.town,
        code: s.place.code,
        ...(s.place.ut ? { ut: s.place.ut } : {}),
        lat: s.place.lat,
        lng: s.place.lng,
        arr,
        dep: later(dep, arr),
        states: [],
        when: 'next',
        ...(back ? { home: true as const } : {}),
        min: 0,
        came: minuteOf(s.leg.end),
      },
      toks: s.own,
      brings: new Map(),
    })
    ways.push(way)
    way = { legs: [], toks: [] }
  })
  parts.forEach((p, i) => {
    p.halt.when = i < here ? 'past' : i === here ? 'here' : 'next'
  })
  // ---------- which place counts which state ----------
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const code of d.src.states) {
      if (!entered(plan).includes(code)) continue
      const on = segs.flatMap((s, k) =>
        s.place.code === code && (s.own.some((x) => x.src === d.src) || (istDate(s.leg.end) === d.date && s.leg.end > 0)) ? [k] : [],
      )
      const stops = new Set(parts.map((p) => p.halt.key))
      const k = on.find((x) => stops.has(`h${segs[x]?.leg.leg?.id}`)) ?? on[0]
      // A page can name the state its night train goes to. That one counts with the place where he gets out.
      const p =
        k === undefined
          ? (parts.find((x) => x.halt.code === code && x.halt.arr >= d.date) ?? parts.find((x) => x.toks.some((y) => y.src === d.src)))
          : parts[partOf[k] as number]
      if (!p || (k === undefined && code === from.code)) continue
      p.brings.set(d.src, [...(p.brings.get(d.src) ?? []), code])
      if (!p.halt.states.includes(code) && !p.halt.home) p.halt.states.push(code)
    }
  }
  parts.forEach((p) => {
    if (!p.halt.home) p.halt.min = Math.max(0, daysBetween(p.halt.arr, p.halt.dep) - spareDays(p, free, t.today).length)
  })
  return { home, parts, ways, free, from, start: plan.days[0]?.date ?? pack.startDate }
}
/** Days in this place that can go without tearing a page apart: free ones first, then whole days with no ride on them. */
function spareDays(p: Part, free: Chain['free'], today: string): string[] {
  const { arr, dep, when } = p.halt
  if (when === 'past') return []
  const open = (d: string) => d > arr && d < dep && (when === 'next' || d > today)
  const pages = new Map<string, TripDay>()
  for (const x of p.toks) if (open(x.date)) pages.set(x.date, x.src)
  const full = [...pages].filter(([, s]) => s.timeline.length === p.toks.filter((x) => x.src === s).length)
  return [
    ...[...free.keys()].filter(open).sort().reverse(),
    ...full.sort((a, b) => Number(Boolean(b[1].slack)) - Number(Boolean(a[1].slack)) || (a[0] < b[0] ? 1 : -1)).map(([d]) => d),
  ]
}

/** The town he sleeps in after this day: where he is at three in the morning, as on every other page. On a night in a train, the one he leaves that evening. */
export function sleepsAt(c: Chain, date: string): Halt | undefined {
  const three = istToMs(addDays(date, 1), '03:00')
  const i = c.parts.findLastIndex((p) => istToMs(p.halt.arr, '00:00') + (p.halt.came ?? 0) * MIN <= three)
  const p = c.parts[i]
  // A hotel for a night in which he has gone on already belongs to the evening before he goes.
  return p && p.halt.dep >= date ? p.halt : undefined
}

/* ---------- a way nobody has planned yet ---------- */
interface Ride {
  /** Rides that are in the trip file already, with everything between them. `side` says by which end they hang. */
  old?: { toks: Tok[]; side: 'dep' | 'arr' }
  /** The same ride in another way of travelling. */
  option?: number
  leg?: Leg
  at: string
  /** From the day he leaves to the day he is there. */
  gap: number
  /** When he is there, in minutes of that day. */
  came: number
  /** Nothing goes on the day he wants to leave. */
  wait?: boolean
  /** Another train than planned brings him there, because that one does not go on this day. */
  swap?: { legId: string; option: number }
  /** The ride he had planned has left by then. This is a later one of the same day. */
  later?: boolean
}
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const modeBy = (o: LegOption) => BYS[o.mode]
const WAIT: Ride = { at: '00:00', gap: 1, came: 12 * 60, wait: true }

/**
 * How he gets from one place to the next. One answer for the map and for the pages, so that the two never differ.
 * `a` stands on its new days already. `kept`: it is the way that was planned.
 */
export function rideTo(
  t: TripNow,
  c: Chain,
  a: Halt,
  b: At & Partial<Halt>,
  kept: boolean,
  by: By | undefined,
  leaving: boolean,
  held?: ReadonlySet<string>,
): Ride {
  const i = c.parts.findIndex((p) => p.halt.key === (a.also?.at(-1) ?? a.key))
  const k = b.key ? c.parts.findIndex((p) => p.halt.key === b.key) : -1
  const [pa, pb] = [c.parts[i], c.parts[k]]
  const out = c.ways[i + 1]
  /** Before this minute of his last day there he cannot be on his way. */
  const soon = Math.max(a.dep === t.today ? minuteOf(t.now) + 30 : 0, a.arr === a.dep ? (a.came ?? 12 * 60) + 30 : 0)
  const whole = (toks: Tok[], legs: Tok[], side: 'dep' | 'arr', from: string, last: Tok): Ride => {
    const one = legs[0] as Tok
    if (minuteOf(one.at) < soon && istDate(one.at) === from) return WAIT
    // Another train on that day is there at another hour, and all that follows is laid from that hour.
    const sw = last.leg && t.swap?.get(last.leg.id)
    const day = addDays(last.date, daysBetween(istDate(one.at), a.dep))
    const other = sw && sw.date === day && last.leg ? [last.leg.primary, ...last.leg.planB][sw.option] : undefined
    const end = other && arrival(other, day)
    if (sw && end && last.leg)
      return {
        old: { toks, side },
        swap: { legId: last.leg.id, option: sw.option },
        at: istTime(one.at),
        gap: daysBetween(a.dep, istDate(end)),
        came: minuteOf(end),
      }
    return { old: { toks, side }, at: istTime(one.at), gap: daysBetween(from, istDate(last.end)), came: minuteOf(last.end) }
  }
  if (kept && !by && pa && pb && out) {
    const same = whole(out.toks, out.legs, 'dep', pa.halt.dep, out.legs.at(-1) as Tok)
    // He came a few minutes later than the plan likes, as it was written. That is for him and the other pages to judge.
    if (!same.wait) return same
    if (a.arr !== pa.halt.arr || a.dep !== pa.halt.dep || a.came !== pa.halt.came)
      return (held?.has(pb.halt.key) ? undefined : laterOn(t, out, a, b, soon)) ?? same
    return {
      ...same,
      wait: false,
      old: { toks: out.toks, side: 'dep' },
      at: istTime(out.legs[0]?.at ?? 0),
      gap: daysBetween(pa.halt.dep, pb.halt.arr),
      came: pb.halt.came ?? 720,
    }
  }
  // ---------- the same ride, by other means ----------
  if (by && pb && out && k === i + 1) {
    const x = out.legs.length === 1 ? out.legs[0] : undefined
    const all = x?.leg ? [x.leg.primary, ...x.leg.planB] : []
    const now = t.plan.options[x?.leg?.id ?? ''] ?? 0
    const n = all.findIndex(
      (o, q) => q !== now && modeBy(o) === by && !o.onward && !(o.depDayOffset ?? 0) && near(landing(x?.leg as Leg, o), b),
    )
    const o = all[n]
    if (o && x) {
      const at = mins(o.dep ?? x.item.at)
      const length = o.durationMin ?? 360
      if (at < soon) return WAIT
      const end = o.dep && o.arr ? (o.arrDayOffset ?? 0) * DAY + mins(o.arr) : at + length
      return { old: { toks: out.toks, side: 'dep' }, option: n, at: clock(at), gap: Math.floor(end / DAY), came: end % DAY }
    }
  }
  if (!by) {
    // ---------- the first part of the way he had planned ends there ----------
    if (pa && out && out !== c.ways[k]) {
      const n = out.legs.findIndex((x) => x.leg && x.option && near(landing(x.leg, x.option), b))
      const last = out.legs[n]
      if (last) {
        const upto = out.toks.indexOf(out.legs[n + 1] as Tok)
        const toks = (upto < 0 ? out.toks : out.toks.slice(0, upto)).filter(
          (x, q) => q <= out.toks.indexOf(last) || x.item.ride || x.at < last.end - MIN,
        )
        return whole(toks, out.legs, 'dep', pa.halt.dep, last)
      }
    }
    // ---------- or its last part begins here ----------
    const w = pb && c.ways[k]
    if (w && w !== out) {
      const n = w.legs.findIndex((x, q) => q > 0 && near(x.option?.from, a))
      const one = w.legs[n]
      if (one) return whole(w.toks.slice(w.toks.indexOf(one)), w.legs.slice(n), 'arr', istDate(one.at), w.legs.at(-1) as Tok)
    }
  }
  // ---------- somebody has looked up this very ride ----------
  const known = t.pack.legs
    .filter((l) => near(l.primary.from, a) && near(landing(l, l.primary), b))
    .flatMap((l) => [l.primary, ...l.planB].map((o, n) => ({ l, o, n })))
    .filter(
      ({ l, o }) => o.dep && !o.onward && !(o.depDayOffset ?? 0) && near(o.from, a) && near(landing(l, o), b) && (!by || modeBy(o) === by),
    )
    .sort(
      (x, y) =>
        Number(runsOn(x.o.runs, a.dep) === false) - Number(runsOn(y.o.runs, a.dep) === false) ||
        x.n - y.n ||
        Number(Boolean(y.l.cutId)) - Number(Boolean(x.l.cutId)) ||
        (x.l.id < y.l.id ? -1 : 1),
    )
  const go = known.find(({ o }) => mins(o.dep as string) >= soon && runsOn(o.runs, a.dep) !== false)
  if (!go && known.length && soon) return WAIT
  const { l, o, n } = go ?? known[0] ?? {}
  if (l && o) {
    const rest = [l.primary, ...l.planB].filter((_, q) => q !== n && !(l.planB[q - 1]?.depDayOffset ?? 0))
    const at = mins(o.dep as string)
    const end = o.arr ? (o.arrDayOffset ?? 0) * DAY + mins(o.arr) : at + (o.durationMin ?? 360)
    return { leg: { ...l, primary: o, planB: rest }, at: o.dep as string, gap: Math.floor(end / DAY), came: end % DAY }
  }
  // ---------- nobody knows: the map gives the length, and he has to look it up ----------
  const way: By = by ?? guessBy(a, b)
  const h = hop(a, b, way)
  // The longer the ride, the closer to the slow end of the guess.
  const length = Math.max(20, Math.round((h.from + (h.to - h.from) * (h.to > 14 ? 0.8 : 0.5)) * 12) * 5)
  const five = (m: number) => Math.round(m / 5) * 5
  // A train that is late every day: the page says when he really steps out, and nothing leaves before that.
  const last = a.arr === a.dep ? c.ways[i]?.legs.at(-1) : undefined
  const steps = [...(c.ways[i]?.toks ?? []), ...(pa?.toks ?? [])].findLast(
    (x) => !x.leg && x.item.arrives && x.item.arrives === last?.leg?.id,
  )
  const out1 = last && steps && steps.at > last.end && istDate(steps.at) === istDate(last.end) ? minuteOf(steps.at) + 30 : 0
  const ready = five(Math.max(soon, out1, 6 * 60) + 2)
  const planned = pa && out?.legs[0] ? minuteOf(out.legs[0].at) : 19 * 60
  const leave = five(Math.max(leaving ? ready : planned, ready))
  const need = pb ? (pb.halt.came ?? 13 * 60) : 13 * 60
  /** With a night there he may come late. In a place for a few hours he may not. */
  const until = !pb || pb.halt.dep > pb.halt.arr || leaving ? 21.5 * 60 : Math.min(21.5 * 60, need + 90)
  const make = (at: number, end = at + length): Ride => ({
    leg: blank(t.pack, a, b, way, Math.floor(end / DAY), end - at, Boolean(by)),
    at: clock(at),
    gap: Math.floor(end / DAY),
    came: end % DAY,
  })
  if (leave + length <= until) return make(leave)
  const early = five(Math.min(leave, until - length))
  if (early >= ready) return make(early)
  const steers = way === 'car' || way === 'bike'
  const road = rideDays(a, b, way)
  if (steers || way === 'flight' || length < 5 * 60) {
    // Nobody drives through the night. Each day on the road ends before dark.
    if (ready > 9 * 60) return WAIT
    return steers && road ? make(ready, road * DAY + 18 * 60) : make(ready)
  }
  const nights = [0, 1, 2, 3, 4, 5].map((x) => Math.max(18 * 60, leave) + x * 60).filter((x) => x <= 23 * 60 + 30)
  if (!nights.length) return WAIT
  const day = (x: number) => (x + length) % DAY
  const want = pb && pb.halt.dep === pb.halt.arr ? need + 90 : 20 * 60
  return make(
    nights.find((x) => day(x) >= 6 * 60 && day(x) <= want) ??
      nights.find((x) => day(x) >= 5 * 60 && day(x) <= 22 * 60) ??
      (nights[0] as number),
  )
}
/** He comes too late for the ride he had planned. Is there another one that day, looked up already? Better than a day of waiting. */
function laterOn(t: TripNow, w: Way, a: Halt, b: At, soon: number): Ride | undefined {
  const x = w.legs.length === 1 ? w.legs[0] : undefined
  const leg = x?.leg
  if (!leg || !x.option) return undefined
  const now = t.plan.options[leg.id] ?? 0
  return [leg.primary, ...leg.planB]
    .flatMap((o, n): Ride[] => {
      if (n === now || o.full || o.onward || o.depDayOffset || !o.dep || !o.arr || o.loses?.length) return []
      // From another station he needs the time to get across the town.
      const cross = km({ ...a, ...o.from } as At, { ...a, ...x.option?.from } as At) > 3 ? 120 : 0
      if (mins(o.dep) < soon + cross || runsOn(o.runs, a.dep) === false || !near(landing(leg, o), b) || !near(o.from, x.option?.from))
        return []
      const end = (o.arrDayOffset ?? 0) * DAY + mins(o.arr)
      return [{ old: { toks: w.toks, side: 'dep' }, option: n, at: o.dep, gap: Math.floor(end / DAY), came: end % DAY, later: true }]
    })
    .sort((p, q) => p.gap * DAY + p.came - (q.gap * DAY + q.came))[0]
}
/** His own door, as the place before the first one. */
export const doorOf = (c: Chain): Halt => ({
  ...c.from,
  key: 'home',
  arr: c.start,
  dep: c.start,
  states: [],
  when: 'past',
  min: 0,
  came: 0,
})
const guessBy = (a: At, b: At): By => (townOf(a.town)?.stn && townOf(b.town)?.stn ? 'train' : 'bus')
/** A ride nobody has looked at: it has a name and a length from the map, and no hour. */
function blank(pack: TripPack, a: At, b: At, by: By, nights: number, length: number, his: boolean): Leg {
  const id = `x_${slug(a.town)}_${slug(b.town)}`
  let n = 1
  while (pack.legs.some((l) => l.id === (n > 1 ? `${id}_${n}` : id))) n++
  const one = (w: By): LegOption => ({
    ...rideOption(w, a, b, nights),
    ...(w === by ? { durationMin: length } : {}),
    // I took the means of travel from the map. Called a train, he would look for its platform.
    ...(w === by && !his
      ? {
          name: ANYHOW,
          mode: 'local' as const,
          book: { where: 'Look up first what goes there', url: null, rule: 'anytime' as const },
        }
      : {}),
  })
  return {
    id: n > 1 ? `${id}_${n}` : id,
    day: 0,
    date: '',
    from: a.town,
    to: b.town,
    states: b.ut ? [] : [b.code],
    primary: one(by),
    planB: (['train', 'bus', 'flight'] as By[]).filter((w) => w !== by || !his).map((w) => rideOption(w, a, b, nights)),
    ifItBreaks: 'Take the next one, or stay a night. Then change the plan: the rest moves with it.',
  }
}

/* ---------- the thread ---------- */
const FIXED = 'The first day of this trip stays. Change what comes after it.'
export function threadOfTrip(t: TripNow, c: Chain, knots: Knot[] = []): Thread {
  const says: NonNullable<Thread['says']> = {}
  c.parts.forEach((p, i) => {
    const legs = c.ways[i]?.legs ?? []
    const main = [...legs].sort((a, b) => b.end - b.at - (a.end - a.at))[0]
    if (!main?.option) return
    const word = (x: Tok) => `${plainName(x.option as LegOption)}${x.option?.dep ? `, ${istTime(x.at)}` : ''}`
    says[p.halt.key] = {
      words: legs.length > 2 ? `${word(legs[0] as Tok)}, then ${legs.length - 1} more rides` : legs.map(word).join(', then '),
      by: modeBy(main.option),
    }
  })
  const me: Thread = {
    from: c.from,
    start: c.start,
    halts: c.parts.map((p) => p.halt),
    knots,
    rides: {},
    today: t.today,
    gap: () => 1,
    ride: (a, b, kept, by, leaving) => rideTo(t, c, a, b, kept, by, leaving, heldIn(me)),
    door: doorOf(c),
    exact: true,
    perPlace: true,
    says,
    fixed: FIXED,
  }
  return me
}
/** The places he has a ticket to. That ride is never changed for him. */
const heldIn = (t: Thread) => new Set(t.knots.flatMap((k) => k.to ?? []))
/** Is this ticket still good when he goes on to another place than planned? Only if that place lies on the same rides. */
export const stillGood = (c: Chain, key: string, legId: string) => (next: Halt) => {
  const i = c.parts.findIndex((p) => p.halt.key === key)
  const w = c.ways[i + 1]
  if (!w || i < 0) return false
  const upto = w.legs.findIndex((x) => x.leg && x.option && near(landing(x.leg, x.option), next))
  return upto >= 0 && w.legs.findIndex((x) => x.leg?.id === legId) <= upto
}

/* ---------- the pages, sewn together again ---------- */
interface Out {
  date: string
  at: number
  item: TimelineItem
  src?: TripDay
  key?: string
  leg?: Leg
  /** When he is there, for a ride. */
  end?: number
  halt?: Halt
}
export interface Sewn {
  pack: TripPack
  ops: PlanOp[]
  /** Where each line of the old pages stands now, for the ticks. */
  keys: Map<string, string>
  /** Old number of a page to its new one. */
  days: Map<number, number>
  /** New rides, and if somebody has ever looked them up. */
  rides: { from: string; to: string; date: string; known: boolean; seen?: string }[]
  /** Rides of his plan that have left when he comes, and the later one he takes now. */
  later: { key: string; from: string; to: string; date: string; was: string; now: string; dep: string }[]
  /** Sights of a kept place for which there is no time any more. */
  missed: string[]
  /** The day it was made on. Nobody has to cancel a night that is slept. */
  today: string
}
const room = (h: At): Stay => ({
  area: `Near the station or the bus stand, ${h.town}`,
  why: 'You come and go without a taxi.',
  lat: h.lat,
  lng: h.lng,
  ifNoRoom: 'Ask at the station for a retiring room, or sit in the waiting room until the morning.',
  confidence: 'unverified',
  howToCheck: 'Nobody has looked for a room here. Call one before you arrive.',
})
const line = (at: string, kind: TimelineItem['kind'], text: string, h: At, more: Partial<TimelineItem> = {}): TimelineItem => ({
  at,
  kind,
  text,
  place: h.town,
  lat: h.lat,
  lng: h.lng,
  ...(h.ut ? {} : { state: h.code }),
  confidence: 'unverified',
  choice: true,
  ...more,
})

export function sew(
  t: TripNow,
  c: Chain,
  th: Thread,
  laid: Laid,
  o: { why?: 'ill' | 'rest' | undefined; leaving?: boolean; stamp: string },
): Sewn {
  const out: Out[] = c.home.map((x) => ({ date: x.date, at: x.at, item: x.item, src: x.src, key: x.key }))
  const byKey = new Map(c.parts.map((p, i) => [p.halt.key, i]))
  const options: { legId: string; option: number }[] = []
  const rides: Sewn['rides'] = []
  const missed: string[] = []
  const later: Sewn['later'] = []
  const reasons = new Map<string, 'rest' | 'ill' | 'gap' | 'late'>()
  const moved = (x: Tok, by: number, halt?: Halt): Out => ({
    date: addDays(x.date, by),
    at: x.at + by * 24 * HOUR,
    end: x.end + by * 24 * HOUR,
    item: x.item,
    src: x.src,
    key: x.key,
    ...(x.leg ? { leg: x.leg } : {}),
    ...(halt ? { halt } : {}),
  })
  const used = new Set<string>()
  /** The ride with which he comes to each place. */
  const ends: string[] = []
  const came = new Map<string, { ride: Out; end: number }>()
  /** A step that only leads to the next ride. */
  const leads = (x?: Out) => Boolean(x?.src && !x.leg && !x.item.ride && toRide(x.item))
  laid.halts.forEach((h, n) => {
    const prev = laid.halts[n - 1]
    const k = byKey.get(h.key)
    const i = prev ? byKey.get(prev.also?.at(-1) ?? prev.key) : -1
    const part = k === undefined ? undefined : c.parts[k]
    const way = k === undefined ? undefined : c.ways[k]
    const kept = Boolean(part && i !== undefined && k === i + 1 && laid.rides[h.key] === th.rides[h.key])
    /** The moment he is there, when the way is new. */
    let there = 0
    const keptLegs = new Set<string>()
    if (!prev && kept && way) {
      for (const x of way.toks) out.push(moved(x, 0))
      for (const x of way.legs) keptLegs.add(x.leg?.id ?? '')
    } else {
      const a = prev ?? doorOf(c)
      const r = rideTo(t, c, a, h, kept, laid.rides[h.key], Boolean(o.leaving && prev?.when === 'here'), heldIn(th))
      const date = a.dep
      const leave = istToMs(date, r.at)
      const same = kept && Boolean(r.old) && r.option === undefined
      // The walk to a station from which he does not leave, and what he would only see after he has gone.
      if (!same) {
        while ((!r.old || r.old.side === 'arr') && out.length && leads(out.at(-1)) && (out.at(-1)?.at ?? 0) > t.now) out.pop()
        for (let q = out.length - 1; q >= 0; q--) {
          const x = out[q] as Out
          if (x.leg || x.at <= t.now || x.halt?.key !== prev?.key) break
          // Half an hour of a sight is better than none, if the ride leaves time for it.
          if (x.at + Math.min(45, x.item.mins ?? 30) * MIN <= leave || (r.old && leads(x) && x.at <= leave)) continue
          if (x.item.kind === 'see') missed.push(x.item.place ?? x.item.text)
          out.splice(q, 1)
        }
      }
      if (r.old) {
        const by = daysBetween(istDate(r.old.toks.find((x) => x.leg)?.at ?? 0), date)
        for (const x of r.old.toks) {
          out.push(moved(x, by))
          if (x.leg) keptLegs.add(x.leg.id)
        }
        const x = r.option === undefined ? undefined : r.old.toks.find((q) => q.leg)
        if (r.option !== undefined) options.push({ legId: x?.leg?.id ?? '', option: r.option })
        if (r.swap) options.push(r.swap)
        const other = r.later && x?.leg && [x.leg.primary, ...x.leg.planB][r.option ?? 0]
        if (other && x?.option)
          later.push({ key: h.key, from: a.town, to: h.town, date, was: plainName(x.option), now: plainName(other), dep: other.dep ?? '' })
        if (!same || r.swap) there = istToMs(addDays(date, r.gap), clock(r.came))
      } else if (r.leg) {
        let id = r.leg.cutId || r.leg.id.startsWith('x_') ? r.leg.id : `x_${slug(r.leg.from)}_${slug(r.leg.to)}`
        while (used.has(id) || (!r.leg.cutId && t.pack.legs.some((l) => l.id === id)))
          id = `${id.replace(/_\d+$/, '')}_${(Number(id.match(/_(\d+)$/)?.[1]) || 1) + 1}`
        used.add(id)
        const { cutId: _, was: __, ...plain } = r.leg
        const seen = r.leg.date ? wrote(r.leg) : undefined
        const leg: Leg = { ...plain, id, date, ...(seen && seen !== date ? { was: seen } : {}) }
        const o1 = leg.primary
        there = istToMs(addDays(date, r.gap), clock(r.came))
        out.push({
          date,
          at: leave,
          end: there,
          leg,
          item: {
            at: r.at,
            kind: 'move',
            text: seen
              ? `Go on to ${h.town}: ${plainName(o1)}.`
              : `Go on to ${h.town}. Look up what goes, and when. Nobody has done that yet.`,
            mins: Math.round((there - leave) / MIN),
            place: a.town,
            lat: a.lat,
            lng: a.lng,
            legId: id,
            ...(a.ut ? {} : { state: a.code }),
            confidence: o1.confidence,
            ...(o1.sourceIds ? { sourceIds: o1.sourceIds } : {}),
            ...(o1.howToCheck ? { howToCheck: o1.howToCheck } : {}),
          },
        })
        rides.push({ from: a.town, to: h.town, date, known: Boolean(seen), ...(seen ? { seen } : {}) })
      }
      // Whole days on the road have a page of their own, so that no day is missing.
      for (let d = addDays(date, 1); d < h.arr; d = addDays(d, 1))
        if (!out.some((x) => x.date === d))
          out.push({
            date: d,
            at: istToMs(d, '09:00'),
            item: line('09:00', 'rest', `On the way to ${h.town}. Drink, sleep, look out of the window.`, h, {
              ride: true,
              lat: null,
              lng: null,
              anywhere: true,
            }),
          })
    }
    const into = out.findLast((x) => x.leg)
    ends[n] = into?.leg?.id ?? ''
    if (into) came.set(h.key, { ride: into, end: there || into.end || 0 })
    // ---------- what happens there ----------
    const put = (list: Out[]) => {
      let free = there + 15 * MIN
      // He comes sooner than it was written: the taxi into town does not wait for the hour of the old flight. Lunch and the sights keep theirs.
      const was = part && there ? istToMs(istDate(there), clock(part.halt.came ?? 0)) : 0
      let soon = was - there > 30 * MIN
      for (const x of list) {
        if (
          soon &&
          !x.leg &&
          x.item.kind !== 'eat' &&
          x.item.kind !== 'see' &&
          x.item.kind !== 'sleep' &&
          x.at >= was &&
          x.at <= was + HOUR
        ) {
          const at = x.at - (was - there)
          out.push({ ...x, at, date: istDate(at), item: { ...x.item, at: istTime(at) } })
          continue
        }
        soon = false
        if (there && !x.leg && x.at < there) {
          // He comes later than it was written. The room waits for him, the fort does not.
          if (x.item.kind !== 'rest' && x.item.kind !== 'sleep') {
            if (x.item.kind === 'see') missed.push(x.item.place ?? x.item.text)
            continue
          }
          const at = free
          free += (x.item.mins ?? 30) * MIN
          out.push({ ...x, at, date: istDate(at) === x.date ? x.date : istDate(at), item: { ...x.item, at: istTime(at) } })
          continue
        }
        out.push(x)
      }
    }
    if (part) {
      const mine = (p: Part, arr: string, dep: string, last: boolean) => {
        const list = p.toks.filter((x) => !x.item.arrives || keptLegs.has(x.item.arrives) || (p !== part && p.toks[0] !== x))
        const q = byKey.get(p.halt.key) as number
        put(stayIn(t, c, p, list, q, arr, dep, reasons, o.why, last).map((x) => moved(x.tok, x.by, h)))
      }
      if (h.also?.length) {
        // The same town twice in a row is one stay now: first the days of the first visit, then those of the second.
        const all = [part, ...h.also.flatMap((x) => c.parts[byKey.get(x) ?? -1] ?? [])]
        let at = h.arr
        all.forEach((p, q) => {
          const span = daysBetween(p.halt.arr, p.halt.dep)
          const dep = q === all.length - 1 ? h.dep : addDays(at, span)
          const arr = q === all.length - 1 ? ([addDays(h.dep, -span), at].sort()[1] as string) : at
          const list = out.length
          mine(p, arr, dep, q === all.length - 1)
          if (q < all.length - 1) while (out.length > list && toRide(out.at(-1)?.item as TimelineItem)) out.pop()
          at = addDays(dep, 1)
        })
      } else mine(part, h.arr, h.dep, true)
    } else put(freshDays(t, h, there || istToMs(h.arr, '09:00'), out))
  })
  const stops = new Set<string>()
  for (const id of ends) if (id) stops.add(id)
  const end = laid.halts.at(-1)
  for (let d = out.at(-1)?.date ?? c.start; end && !end.home && d < end.dep; ) {
    d = addDays(d, 1)
    out.push({ date: d, at: istToMs(d, '09:00'), halt: end, item: line('09:00', 'rest', `A free day in ${end.town}.`, end, { mins: 60 }) })
  }
  // Every place he goes to keeps one thing to do there, however late he comes.
  for (const h of laid.halts) {
    if (h.when !== 'next' || h.home || !h.states.length || out.some((x) => x.halt?.key === h.key && x.item.kind === 'see')) continue
    const old = c.parts[byKey.get(h.key) ?? -1]
    if (old && !old.toks.some((x) => x.item.kind === 'see')) continue
    // Right after the ride that brings him there, and not after the next one that ends on the same day.
    const on = came.get(h.key)
    const q = on ? out.indexOf(on.ride) : -1
    if (!on?.end || q < 0) continue
    const at = on.end + 10 * MIN
    out.splice(q + 1, 0, {
      date: istDate(at),
      at,
      halt: h,
      item: line(istTime(at), 'see', `Take your ${STATES[h.code].name} photo and a short reel.`, h, { mins: 20 }),
    })
  }
  // "Tatkal opens for 12345" is a chore for nothing when he has given up that ride. What he has done, or what is behind him, stays as it was.
  const numbers = new Set(out.flatMap((x) => (x.leg ? [x.leg.primary, ...x.leg.planB].flatMap((o) => o.number ?? []) : [])))
  const idle = (x: Out) => {
    const named = !x.leg && /\bTatkal\b/.test(x.item.text) ? x.item.text.match(/\b\d{5}\b/g) : null
    return Boolean(named && x.at > t.now && !t.done.has(x.key ?? '') && !named.some((n) => numbers.has(n)))
  }
  return bind(
    t,
    c,
    laid,
    out.filter((x) => !idle(x)),
    { stops, options, rides, later, missed, reasons, why: o.why, stamp: o.stamp },
  )
}

/** The lines of one place on their new days. More days become free ones, fewer days take out whole pages. */
function stayIn(
  t: TripNow,
  c: Chain,
  p: Part,
  list: Tok[],
  k: number,
  arr: string,
  dep: string,
  reasons: Map<string, 'rest' | 'ill' | 'gap' | 'late'>,
  why: 'ill' | 'rest' | undefined,
  last: boolean,
): { tok: Tok; by: number }[] {
  const a = daysBetween(p.halt.arr, arr)
  const d = daysBetween(p.halt.dep, dep)
  const next = last ? c.ways[k + 1]?.legs[0] : undefined
  const oldFree = [...c.free.keys()].filter((f) => f >= p.halt.arr && f <= p.halt.dep)
  const keep = (f: string, by: number) => reasons.set(addDays(f, by), c.free.get(f) ?? 'rest')
  if (a === d) {
    for (const f of oldFree) keep(f, a)
    return list.map((tok) => ({ tok, by: a }))
  }
  if (d > a) {
    const page = next?.date ?? addDays(p.halt.dep, 1)
    let cut = list.findIndex((x) => x.date >= page)
    if (cut < 0) cut = list.length
    if (next && p.halt.when === 'here' && page <= t.today && why !== 'ill') {
      // The last day here has begun already, and it stays as it is. Only what leads to the ride goes with the ride.
      // And not if that, too, has begun: what is behind him stays where it was.
      cut = list.length
      while (cut > 0 && toRide((list[cut - 1] as Tok).item) && (list[cut - 1] as Tok).at > t.now) cut--
    } else if (next && p.halt.when === 'here' && page <= t.today) {
      // He is ill. What he has done stays today, what is still open waits for the new last day.
      const open = list.findIndex((x, q) => q >= cut && x.at > t.now && !t.done.has(x.key))
      cut = open < 0 ? list.length : open
    } else if (next && !list.some((x) => x.date < page) && p.halt.arr >= page) {
      cut = list.length
      while (cut > 0 && toRide((list[cut - 1] as Tok).item)) cut--
    }
    const split = list[cut]?.date ?? page
    for (const f of oldFree) keep(f, f < split ? a : d)
    for (let x = addDays(split, a); x < addDays(split, d); x = addDays(x, 1)) if (!reasons.has(x)) reasons.set(x, why ?? 'rest')
    return list.map((tok, q) => ({ tok, by: q < cut ? a : d }))
  }
  const spare = spareDays(p, c.free, t.today)
  const away = new Set(spare.slice(0, a - d))
  const short = a - d > spare.length
  for (const f of oldFree) if (!away.has(f)) keep(f, a - [...away].filter((x) => x < f).length)
  return list.flatMap((tok) => {
    if (away.has(tok.date)) return []
    // He leaves before the day is over.
    if (short && (tok.date > dep || tok.at > t.now)) return []
    return [{ tok, by: a - [...away].filter((x) => x < tok.date).length }]
  })
}

/** Days in a place nobody has written about: a room, what there is to see, one thing to eat. */
function freshDays(t: TripNow, h: Halt, there: number, before: Out[]): Out[] {
  const out: Out[] = []
  const days = daysBetween(h.arr, h.dep) + 1
  const given = new Set(before.map((x) => x.item.text))
  const all = sightsNear(h, Math.min(9, 2 + days * 3)).filter((s) => !given.has(`See ${s.name}.`))
  const push = (at: number, x: Omit<TimelineItem, 'at' | 'confidence'>) =>
    out.push({ date: istDate(at), at, halt: h, item: { ...line(istTime(at), x.kind, x.text, h), ...x, at: istTime(at) } as TimelineItem })
  const [dish, what] = dishOf(h.code)
  for (let n = 0; n < days; n++) {
    const date = addDays(h.arr, n)
    const begin = n ? istToMs(date, '09:30') : Math.max(there + 20 * MIN, istToMs(date, '07:00'))
    if (!n)
      push(there + 10 * MIN, {
        kind: 'rest',
        text: days > 1 || there > istToMs(date, '12:00') ? 'Find a room and put the bag down.' : 'Put the bag in the cloak room, and wash.',
        mins: 40,
      })
    const part = all.slice(Math.round((n * all.length) / days), Math.round(((n + 1) * all.length) / days))
    let at = begin + (n ? 0 : 60 * MIN)
    for (const s of part.slice(0, 3)) {
      if (at > istToMs(date, '18:00')) break
      push(at, {
        kind: 'see',
        text: `See ${s.name}.`,
        place: s.town,
        lat: townOf(s.town)?.lat ?? h.lat,
        lng: townOf(s.town)?.lng ?? h.lng,
        mins: 90,
      })
      at += 2.5 * HOUR
    }
    if (!n && !h.ut && at < istToMs(date, '21:00'))
      push(Math.max(at, istToMs(date, '13:00')), { kind: 'eat', text: `Try ${dish}. ${what}`, mins: 45 })
    if (n < days - 1) push(istToMs(date, '22:15'), { kind: 'sleep', text: 'Sleep.', mins: 480 })
  }
  return out.filter((x) => x.at >= t.now - HOUR)
}

/** Old and new lines become pages again, with their numbers, nights, rides, to-dos and ways out. */
function bind(
  t: TripNow,
  c: Chain,
  laid: Laid,
  out: Out[],
  o: Pick<Sewn, 'rides' | 'later' | 'missed'> & {
    stops: ReadonlySet<string>
    options: { legId: string; option: number }[]
    reasons: Map<string, 'rest' | 'ill' | 'gap' | 'late'>
    why: 'ill' | 'rest' | undefined
    stamp: string
  },
): Sewn {
  const { pack } = t
  const start = pack.startDate
  const no = (date: string) => daysBetween(start, date) + 1
  const pages = new Map<string, Out[]>()
  for (const x of out) pages.set(x.date, [...(pages.get(x.date) ?? []), x])
  const dates = [...pages.keys()].sort()
  const left = new Map<TripDay, number>()
  for (const x of [...c.home, ...c.parts.flatMap((p) => p.toks), ...c.ways.flatMap((w) => w.toks)])
    left.set(x.src, (left.get(x.src) ?? 0) + 1)
  const rideList = out.filter((x) => x.leg)
  /** Where he is at three in the morning after this day. */
  const night = (date: string): { ride: Out } | { halt: Halt } | null => {
    const three = istToMs(addDays(date, 1), '03:00')
    const n = rideList.findLastIndex((x) => x.at < three)
    const r = rideList[n]
    if (!r) return null
    if ((r.end ?? 0) > three + 30 * MIN) return { ride: r }
    const at = laid.halts.findLast((h) => h.arr <= date)
    const then = out.slice(out.indexOf(r) + 1).find((x) => x.halt)?.halt
    return at ? { halt: at } : then ? { halt: then } : null
  }
  const keys = new Map<string, string>()
  const numbers = new Map<number, number>()
  const whole = new Map<TripDay, { date: string; page: TripDay }>()
  const legs = new Map<string, Leg>()
  const shifted = (l: Leg, by: number, day: number): Leg => {
    const date = addDays(l.date, by)
    const { was: _, ...rest } = l
    return { ...rest, day, date, ...(wrote(l) !== date ? { was: wrote(l) } : {}) }
  }
  /** Pages taken over as they are. Their words only need a date of their own once some ride has moved. */
  const said: (() => void)[] = []
  const days = dates.map((date): TripDay => {
    const list = pages.get(date) as Out[]
    const srcs = [...new Set(list.flatMap((x) => x.src ?? []))]
    const src = srcs.length === 1 && list.every((x) => x.src) ? srcs[0] : undefined
    const day = no(date)
    if (src && left.get(src) === list.length) {
      // Nothing on this page has changed but its date. It is taken over as it is.
      const by = daysBetween(src.date, date)
      for (const x of list) keys.set(x.key as string, `${day}.${Number((x.key as string).split('.')[1])}`)
      for (const x of src.timeline) {
        const l = x.legId ? legOf(pack, x.legId) : undefined
        if (l) legs.set(l.id, { ...shifted(l, by, day), ...(l.cutId ? { cutId: undefined } : {}) } as Leg)
      }
      const { was: _, ...rest } = src
      const page: TripDay = { ...rest, day, date, ...(wrote(src) !== date ? { was: wrote(src) } : {}) }
      whole.set(src, { date, page })
      said.push(() => {
        page.timeline = src.timeline.map((x, i) => list.find((y) => Number(y.key?.split('.')[1]) === i)?.item ?? x)
      })
      numbers.set(src.day, day)
      return page
    }
    list.forEach((x, i) => {
      if (x.key) keys.set(x.key, `${day}.${i}`)
      if (!x.leg) return
      if (!x.src) {
        legs.set(x.leg.id, { ...x.leg, day, date })
        return
      }
      const l = shifted(x.leg, daysBetween(x.leg.date, addDays(date, daysBetween(x.src.date, x.leg.date))), day)
      legs.set(l.id, { ...l, ...(l.cutId ? { cutId: undefined } : {}) } as Leg)
    })
    const last = list.findLast((x) => x.src)
    const s = last?.src
    const n = night(date)
    const end = !dates.some((d) => d > date)
    const inTown = n && 'halt' in n ? n.halt : undefined
    const aboard = n && 'ride' in n ? n.ride : undefined
    const own = (x?: TripDay) => (x?.stay && inTown && !isBerth(x) && near(x.stay, inTown) ? x : undefined)
    const bed = inTown && !inTown.home ? (own(s) ?? [...left.keys()].map(own).find(Boolean)) : undefined
    const berth = aboard?.src && isBerth(aboard.src) ? aboard.src : undefined
    const stay: Stay | null =
      end && (!inTown || inTown.home)
        ? null
        : (bed?.stay ??
          berth?.stay ??
          (aboard
            ? {
                area:
                  aboard.src && aboard.leg
                    ? `Berth on ${plainName(optionOf(aboard.leg, t.plan))}`
                    : `Berth on the way to ${aboard.leg?.to}`,
                lat: aboard.item.lat ?? null,
                lng: aboard.item.lng ?? null,
                confidence: 'unverified',
                howToCheck: aboard.src
                  ? 'Your ticket names the coach and the berth.'
                  : 'Nobody has looked up this ride. Without a berth, take a room and go in the morning.',
              }
            : inTown && !inTown.home
              ? room(inTown)
              : null))
    const halts = [...new Set(list.flatMap((x) => x.halt ?? []))]
    const found = [
      ...new Set([
        ...halts.flatMap((h) => {
          const p = c.parts.find((x) => x.halt.key === h.key)
          return p ? list.flatMap((x) => (x.halt === h && x.src ? (p.brings.get(x.src) ?? []) : [])) : h.ut ? [] : [h.code]
        }),
        // A state he only changes trains in counts with the page of that change.
        ...list.flatMap((x) =>
          x.leg && x.src ? x.src.states.filter((q) => x.leg?.states.includes(q) && laid.halts.some((h) => h.states.includes(q))) : [],
        ),
        ...(date === start ? (pack.days[0]?.states ?? []).filter((q) => q === c.from.code) : []),
      ]),
    ]
    // The state he sleeps in stands last. The other pages read the town of each state from that order.
    const bedIn = inTown && !inTown.home && !inTown.ut ? inTown.code : undefined
    const states = bedIn && found.includes(bedIn) ? [...found.filter((q) => q !== bedIn), bedIn] : found
    const names = [...new Set(halts.filter((h) => !h.home).map((h) => h.town))]
    const going = list.findLast((x) => x.leg)?.leg
    // A page that stands on its own day and has only lost some lines keeps its name.
    const same = s && srcs.length === 1 && list.every((x) => x.src) && (bed === s || s.date === date)
    const title = same ? s.title : names.length ? names.join(', ') : going ? `On the way to ${going.to}` : (s?.title ?? 'On the way')
    for (const x of srcs) if (!numbers.has(x.day) || x === s) numbers.set(x.day, day)
    return {
      day,
      date,
      ...(s && wrote(s) !== date ? { was: wrote(s) } : {}),
      states,
      title,
      base: bed?.base ?? inTown?.town ?? (berth?.base || `On the way to ${aboard?.leg?.to ?? going?.to ?? ''}`.trim()),
      covering: '',
      energyCost: s?.energyCost ?? 2,
      plannedSleepH: s?.plannedSleepH ?? 7,
      timeline: list.map((x) => x.item),
      stay,
      ...(bed?.showDriver ? { showDriver: bed.showDriver } : {}),
      ...(s?.weather && bed === s ? { weather: s.weather } : {}),
      ...(same && s.eat ? { eat: s.eat } : {}),
      planB: 'Stay where you are, or take the next ride. Then change the plan: the rest moves with it.',
    }
  })
  const rode = new Set([...c.parts.flatMap((p) => p.toks), ...c.ways.flatMap((w) => w.toks), ...c.home].flatMap((x) => x.leg ?? []))
  if (legs.size !== rode.size || [...rode].some((l) => legs.get(l.id)?.date !== l.date)) for (const put of said) put()
  // ---------- ways out that somebody has checked, as long as no page of theirs was torn ----------
  const cuts = pack.cuts.flatMap((cut): Cut[] => {
    const touched = [...cut.removesDays, ...(cut.swap ?? []).map((d) => d.day)].sort((a, b) => a - b)
    const edge = touched[0] as number
    const all = touched.map((n) => pack.days.find((d) => d.day === n)).map((d) => d && whole.get(d))
    const near1 = pack.days.find((d) => d.day === edge - 1)
    const one = all[0]
    const first = pack.days.find((d) => d.day === edge)
    if (!one || !first || all.some((x) => !x)) return []
    const by = daysBetween(first.date, one.date)
    if (
      touched.some(
        (n) =>
          daysBetween(
            pack.days.find((d) => d.day === n)?.date as string,
            whole.get(pack.days.find((d) => d.day === n) as TripDay)?.date as string,
          ) !== by,
      )
    )
      return []
    // The evening before must still end where it did.
    const eve = near1 && days.find((d) => d.date === addDays(one.date, -1))
    if (near1 && !(eve && whole.get(near1)?.date === eve.date)) return []
    const to = (n: number) => n + (one.page.day - edge)
    for (const d of cut.swap ?? [])
      for (const x of d.timeline) {
        const l = x.legId ? legOf(pack, x.legId) : undefined
        if (l?.cutId) legs.set(l.id, shifted(l, by, to(l.day)))
      }
    return [
      {
        ...cut,
        removesDays: cut.removesDays.map(to),
        decideByDay: to(cut.decideByDay),
        ...(cut.until ? { until: { ...cut.until, day: to(cut.until.day) } } : {}),
        // biome-ignore lint/suspicious/noThenProperty: a field of the trip file, never awaited
        ...(cut.then ? { then: { ...cut.then, until: { ...cut.then.until, day: to(cut.then.until.day) } } } : {}),
        ...(cut.swap
          ? { swap: cut.swap.map((d) => ({ ...d, day: to(d.day), date: addDays(d.date, by), ...(by || d.was ? { was: wrote(d) } : {}) })) }
          : {}),
      },
    ]
  })
  // A ride somebody has looked up for a way out is still known, also when that way out is none any more.
  for (const l of pack.legs) if (l.cutId && !legs.has(l.id)) legs.set(l.id, l)
  const legDay = (id?: string) => (id ? legs.get(id)?.day : undefined)
  const todo = pack.todo.flatMap((x): Todo[] => {
    const parts = x.parts?.flatMap((p) => {
      if (p.leg) return legs.has(p.leg) ? [p] : []
      if (p.day === undefined) return [p]
      const d = pack.days.find((q) => q.day === p.day)
      const bed = d && days.find((q) => q.stay && q.stay === d.stay)
      return bed ? [{ ...p, day: bed.day }] : []
    })
    if (x.parts?.length && !parts?.length) return []
    if (x.way && !legs.has(x.way.leg)) return []
    const day = x.day === undefined ? undefined : (legDay(parts?.find((p) => p.leg)?.leg) ?? numbers.get(x.day))
    if (x.day !== undefined && day === undefined) return []
    const say = (s: string) => s.replace(/\{d(\d+)\}/g, (all, n) => (numbers.has(Number(n)) ? `{d${numbers.get(Number(n))}}` : all))
    return [{ ...x, title: say(x.title), why: say(x.why), ...(parts ? { parts } : {}), ...(day === undefined ? {} : { day }) }]
  })
  const states = new Set(days.flatMap((d) => d.states))
  const known = new Set(pack.permits.map((p) => p.state))
  const free: NonNullable<TripPack['free']> = {}
  for (let d = start; d <= (dates.at(-1) ?? start); d = addDays(d, 1)) if (!pages.has(d)) free[d] = o.reasons.get(d) ?? 'rest'
  const gone = [...new Set([...(pack.gone ?? []), ...pack.days.flatMap((d) => d.states), ...entered(t.plan)])].filter((s) => !states.has(s))
  const { free: _f, gone: _g, ...rest } = pack
  const next: TripPack = {
    ...rest,
    builtAt: o.stamp,
    mine: o.stamp,
    days,
    legs: [...legs.values()].map((l) => {
      const { cutId, ...x } = l
      return cutId ? l : { ...x, stop: o.stops.has(l.id) }
    }),
    cuts,
    ...(pack.without
      ? {
          without: pack.without.map((w) => ({
            ...w,
            items: w.items.flatMap((x) => (numbers.has(x.day) ? [{ ...x, day: numbers.get(x.day) as number }] : [])),
            legs: w.legs.filter((x) => legs.has(x.leg)),
          })),
        }
      : {}),
    permits: [...pack.permits, ...[...states].filter((s) => PERMIT[s] !== undefined && !known.has(s)).map((s) => permitFor(s, days))],
    todo,
    ...(Object.keys(free).length ? { free } : {}),
    ...(gone.length ? { gone } : {}),
  }
  const ops = t.ops.flatMap((x): PlanOp[] => {
    if (x.kind === 'lost' || x.kind === 'cut' || x.kind === 'swallow') return []
    if (x.kind === 'still') return [x]
    if (!legs.has(x.legId)) return []
    if (x.kind !== 'option') return [x]
    const { later: _, ...y } = x
    return o.options.some((z) => z.legId === x.legId) ? [] : [y]
  })
  for (const z of o.options) ops.push({ kind: 'option', id: `opt-${z.legId}`, legId: z.legId, option: z.option })
  if (o.why) ops.push({ kind: 'still', id: `still-${t.now}`, at: t.now, ...(o.why === 'ill' ? { ill: true } : {}) })
  return { pack: next, ops, keys, days: numbers, rides: o.rides, later: o.later, missed: [...new Set(o.missed)], today: t.today }
}
