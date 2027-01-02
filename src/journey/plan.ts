import { STATES } from '../atlas/states'
import { addDays, daysBetween, prettyDate } from '../core/clock'
import type { By, JourneyDay, JourneyRow, JourneyStop } from '../core/shelf'
import type { StateCode } from '../core/types'
import { dishOf, hop, km, sightsNear, type Town, townOf, townsIn } from './atlas'
import type { Found } from './read'

export interface Stay {
  town: Town
  onlyState: boolean
  /** Days he gives it. 0: he sees it on the way, on the same day as the next one. */
  days: number
  read?: string
}
/** A stop on the shelf. A town in a union territory says so, because it counts as none of the 28 states. */
export type Stop = JourneyStop & { ut?: string }

type At = { lat: number; lng: number; code: StateCode; ut?: string }
/** How he travels: the way he likes best, and another one to single places. */
export interface Ways {
  by?: By | undefined
  rides?: Record<string, By> | undefined
  /** No flights. */
  ground?: boolean | undefined
  /** He comes home at the end, and that takes its days too. */
  back?: boolean | undefined
}
export const wayTo = (w: Ways | undefined, town: string): By | undefined => w?.rides?.[town] ?? w?.by
/** The same for one ride. Between two places in the hills goes no train, and a short way to a town without a station is a bus ride. */
export function rideOf(w: Ways | undefined, a: string, b: string): By | undefined {
  const by = wayTo(w, b)
  const [x, y] = [townOf(a), townOf(b)]
  if (w?.rides?.[b] || !x || !y || (x.stn && y.stn)) return by
  const far = km(x, y)
  return (by === 'train' && far < 90) || (!by && far < 200) ? 'bus' : by
}
/**
 * Whole days that go by on one ride. A night train costs no day: he sleeps on it. What is longer than a night takes the day after it too,
 * and a plan that hides that day is wrong from there on. At the wheel nobody drives longer than nine hours, and never at night.
 */
export function rideDays(a: At, b: At, by?: By): number {
  const h = hop(a, b, by)
  if (h.way === 'near') return 0
  if (h.way === 'sea') return 1
  const hours = (h.from + h.to) / 2
  if (by === 'car' || by === 'bike') return Math.min(6, Math.max(0, Math.ceil(hours / 9) - 1))
  // From one evening to the next morning.
  return hours <= 14 ? 0 : Math.min(3, Math.ceil((hours - 14) / 24))
}
export function roadDays(from: Town | null, towns: Town[], w?: Ways): number[] {
  return towns.map((t, i) => {
    const before = i ? towns[i - 1] : from
    return !before || before === t ? 0 : rideDays(before, t, wayTo(w, t.name))
  })
}
/** The days of the way home. */
export const homeDays = (from: Town | null, list: { town: Town }[], w?: Ways) => {
  const last = list.at(-1)?.town
  return w?.back && from && last && last !== from ? rideDays(last, from, wayTo(w, from.name)) : 0
}
const sumOf = (l: number[]) => l.reduce((a, b) => a + b, 0)
export const onRoad = (from: Town | null, list: { town: Town }[], w?: Ways) =>
  sumOf(
    roadDays(
      from,
      list.map((s) => s.town),
      w,
    ),
  ) + homeDays(from, list, w)

export const totalDays = (l: { days: number }[]) =>
  Math.max(l.length ? 1 : 0, l.reduce((a, s) => a + s.days, 0) + (l.length > 1 && l.at(-1)?.days === 0 ? 1 : 0))

/** Gives every place its days. What the plan said stays; the rest is shared out, and with too few days the closest places share one. */
export function spread(found: Found[], total: number | null, road = 0): Stay[] {
  // What the road takes is gone before anything is shared out. But every journey keeps at least one day.
  const days = total === null ? null : Math.max(1, total - road)
  const out: Stay[] = found.map((f) => ({
    town: f.town,
    onlyState: f.onlyState,
    days: f.days ?? -1,
    ...(f.read ? { read: f.read } : {}),
  }))
  const free = out.filter((s) => s.days < 0)
  if (!free.length) return out
  const said = out.reduce((a, s) => a + Math.max(0, s.days), 0)
  if (days === null) {
    for (const s of free) s.days = out.length === 1 && s.onlyState ? 4 : out.length <= 6 ? 2 : 1
    return out
  }
  const rest = Math.max(0, days - said)
  const each = Math.floor(rest / free.length)
  let more = rest % free.length
  for (const s of free) s.days = Math.max(1, each)
  if (each >= 1) {
    // The spare days go where there is most to see.
    const rich = [...free].sort(
      (a, b) => sightsNear(b.town, 9).filter((x) => x.km <= 60).length - sightsNear(a.town, 9).filter((x) => x.km <= 60).length,
    )
    for (const s of rich) if (more-- > 0) s.days++
    return out
  }
  let over = free.length - rest
  while (over-- > 0) {
    let best = -1
    let near = Number.POSITIVE_INFINITY
    out.forEach((s, i) => {
      const next = out[i + 1]
      if (s.days !== 1 || !next || !free.includes(s)) return
      // Three towns on one day are worse than two and two.
      const d = km(s.town, next.town) + (out[i - 1]?.days === 0 ? 400 : 0) + (next.days === 0 ? 400 : 0)
      if (d < near) {
        near = d
        best = i
      }
    })
    if (best < 0) break
    ;(out[best] as Stay).days = 0
  }
  return out
}

/** A whole state in one town for five days is no journey. With three days or more it gets a second town, then a third. */
export function widen(list: Stay[], not: Set<string> = new Set()): Stay[] {
  return list.flatMap((s, i) => {
    if (!s.onlyState || s.town.ut || s.days < 3) return [s]
    const taken = new Set(list.filter((x) => x !== s).map((x) => x.town.name))
    const want = Math.min(4, Math.ceil(s.days / 2))
    const towns = townsIn(s.town.code, want + not.size)
      .filter((t) => !taken.has(t.name) && !not.has(t.name))
      .slice(0, want)
    if (towns.length < 2) return [s]
    const way = bestOrder(
      list[i - 1]?.town ?? null,
      towns.map((town) => ({ town })),
    )
    const each = Math.floor(s.days / way.length)
    const more = new Set(towns.slice(0, s.days % way.length))
    return way.map(({ town }) => ({ town, onlyState: false, days: each + (more.has(town) ? 1 : 0) }))
  })
}

/** The shortest way through all of them from where he sets off: always the nearest next, then every loop that can be pulled straight. */
export function bestOrder<T extends { town: Town }>(from: Town | null, list: T[]): T[] {
  if (list.length < 3) return [...list]
  const left = [...list]
  const out: T[] = []
  let at: Town = from ?? (left[0] as T).town
  while (left.length) {
    let k = 0
    left.forEach((s, i) => {
      if (km(at, s.town) < km(at, (left[k] as T).town)) k = i
    })
    const [s] = left.splice(k, 1)
    out.push(s as T)
    at = (s as T).town
  }
  const p = (i: number): Town | null => (i < 0 ? from : (out[i]?.town ?? null))
  const d = (a: Town | null, b: Town | null) => (a && b ? km(a, b) : 0)
  // Without a starting town the first one stays the first one.
  const first = from ? 0 : 1
  for (let round = 0, better = true; better && round < 60; round++) {
    better = false
    for (let i = first; i < out.length - 1; i++)
      for (let j = i + 1; j < out.length; j++) {
        if (d(p(i - 1), p(j)) + d(p(i), p(j + 1)) < d(p(i - 1), p(i)) + d(p(j), p(j + 1)) - 0.5) {
          out.splice(i, j - i + 1, ...out.slice(i, j + 1).reverse())
          better = true
        }
      }
  }
  return out
}
export const wayLength = (from: Town | null, list: { town: Town }[]) =>
  Math.round(
    [...(from ? [{ town: from }] : []), ...list].reduce((a, s, i, l) => (i ? a + hop((l[i - 1] as { town: Town }).town, s.town).km : 0), 0),
  )

/** What does not work about it, said plainly. The worst first. Empty when it can be done. */
export function honest(from: Town | null, list: Stay[], w?: Ways): string[] {
  const out: string[] = []
  if (!list.length) return out
  const days = totalDays(list) + onRoad(from, list, w)
  const chain = [...(from && from !== list[0]?.town ? [{ town: from, days: 0 }] : []), ...list]
  let hours = 0
  const wild: string[] = []
  chain.forEach((s, i) => {
    const b = chain[i + 1]
    if (!b) return
    const h = hop(s.town, b.town, wayTo(w, b.town.name))
    if (h.way !== 'sea') hours += (h.from + h.to) / 2
    if (s.days === 0 && i > 0 && (h.way === 'night' || h.way === 'far' || h.way === 'sea' || h.to > 6))
      wild.push(`${s.town.name} and ${b.town.name}`)
  })
  const states = new Set(list.filter((s) => !s.town.ut).map((s) => s.town.code)).size
  if (list.length > days * 3 || hours > days * 16)
    out.push(
      `This does not work. ${list.length} places in ${days} ${days === 1 ? 'day' : 'days'} means about ${Math.round(hours)} hours of travel alone. Take more days, or fewer places.`,
    )
  else if (hours > days * 7.5)
    out.push(
      `This is hard. About ${Math.round(hours / days)} hours of travel on every single day. You would see stations more than places. `,
    )
  if (wild.length)
    out.push(
      `${wild.slice(0, 2).join(', and ')} ${wild.length > 2 ? `and ${wild.length - 2} more pairs share a day` : 'share a day'}, but they are too far apart for that.`,
    )
  if (states >= 20 && days <= states)
    out.push(`${states} states in ${days} days leaves no day for being tired, ill or late. Trains are late in winter.`)
  return out
}

/** The fewest days in which it is a journey and no race, for the button beside the warning. */
export function enough(from: Town | null, list: Stay[], w?: Ways): number {
  const road = onRoad(from, list, w)
  for (let n = Math.max(list.length + road, 1); n < 180; n++) {
    const l = spread(
      list.map((s) => ({ town: s.town, onlyState: s.onlyState })),
      n,
      road,
    )
    if (!honest(from, l, w).length) return n
  }
  return 180
}

/** Writes the days. Every place gets as much to see as fits, and nothing twice. */
export function write(list: Stay[], start: string, from?: Town | null, w?: Ways): JourneyDay[] {
  const days: JourneyDay[] = []
  let date = start
  let open: JourneyDay | null = null
  const given = new Set<string>()
  /** What lies in a town of this plan is seen there, and not from the town next to it. */
  const towns = new Set(list.map((s) => s.town.name))
  // Without a word about where he sets off, no day is spent on the road.
  const road =
    from === undefined
      ? []
      : roadDays(
          from,
          list.map((s) => s.town),
          w,
        )
  list.forEach((s, i) => {
    const n = Math.max(s.days, 0)
    const before = i ? list[i - 1]?.town : from
    for (let k = 0; k < (road[i] ?? 0) && before; k++) {
      if (open) date = addDays(date, 1)
      open = null
      const { name: town, code, lat, lng, ut } = s.town
      const way: Stop = { town, code, lat, lng, see: [], note: '', on: before.name, ...(ut ? { ut } : {}) }
      days.push({ date, stops: [way] })
      date = addDays(date, 1)
    }
    const all = sightsNear(s.town, 30)
      .filter((x) => x.town === s.town.name || !towns.has(x.town))
      .slice(0, Math.max(3, Math.min(9, n * 4)))
      .filter((x) => !given.has(`${x.town}|${x.name}`))
    const shared = n === 0 || (n === 1 && list[i - 1]?.days === 0)
    const see = shared ? all.slice(0, 2) : all
    for (const x of see) given.add(`${x.town}|${x.name}`)
    const stop = (part: typeof see): Stop => ({
      town: s.town.name,
      code: s.town.code,
      lat: s.town.lat,
      lng: s.town.lng,
      see: part.map((x) => ({ name: x.name })),
      note: '',
      ...(s.town.ut ? { ut: s.town.ut } : {}),
    })
    if (n === 0) {
      if (!open) {
        open = { date, stops: [] }
        days.push(open)
      }
      open.stops.push(stop(see))
      return
    }
    for (let k = 0; k < n; k++) {
      const from = Math.round((k * see.length) / n)
      const part = see.slice(from, Math.round(((k + 1) * see.length) / n))
      if (k === 0 && open) open.stops.push(stop(part))
      else days.push({ date, stops: [stop(part)] })
      open = null
      date = addDays(date, 1)
    }
  })
  return from && w?.back ? goHome(days, from, w) : days
}
/** The way home behind the last day. A short one is made on the evening of that day, a long one takes days of its own. */
export function goHome(days: JourneyDay[], home: Town, w?: Ways): JourneyDay[] {
  const last = days.at(-1)
  const at = last?.stops.at(-1)
  if (!last || !at || at.home || at.town === home.name) return days
  const { name: town, code, lat, lng, ut } = home
  const stop: Stop = { town, code, lat, lng, see: [], note: '', on: at.town, home: true, ...(ut ? { ut } : {}) }
  const n = rideDays(at, home, wayTo(w, town))
  if (!n) return [...days.slice(0, -1), { ...last, stops: [...last.stops, stop] }]
  return [...days, ...Array.from({ length: n }, (_, k) => ({ date: addDays(last.date, k + 1), stops: [stop] }))]
}

/** One line for every stay, in order: two days in one town are one stay. */
export interface Leg {
  stop: Stop
  /** Index of its first and last day. */
  first: number
  last: number
}
export function legsOf(days: JourneyDay[]): Leg[] {
  const out: Leg[] = []
  days.forEach((d, i) => {
    for (const s of d.stops) {
      const l = out.at(-1)
      if (l && l.stop.town === s.town && l.last === i - 1 && Boolean(l.stop.home) === Boolean(s.home)) {
        l.last = i
        if (l.stop.on) l.stop = s
      } else out.push({ stop: s, first: i, last: i })
    }
  })
  return out
}
export const statesOf = (days: JourneyDay[]): StateCode[] => [
  ...new Set(days.flatMap((d) => d.stops.filter((s) => !(s as Stop).ut && !s.home).map((s) => s.code))),
]

const redate = (days: JourneyDay[], start: string) => days.map((d, i) => ({ ...d, date: addDays(start, i) }))
/** He stays one day longer where he is. Everything after moves by a day, and what he has not seen yet moves with him. */
export function stayOn(days: JourneyDay[], i: number): JourneyDay[] {
  const d = days[i]
  const here = d?.stops.at(-1)
  if (!d || !here) return days
  const rest = here.see.filter((x) => !x.done)
  const stays: JourneyDay = { ...d, stops: [...d.stops.slice(0, -1), { ...here, see: here.see.filter((x) => x.done) }] }
  const more: JourneyDay = { date: d.date, stops: [{ ...here, see: rest }] }
  return redate([...days.slice(0, i), stays, more, ...days.slice(i + 1)], days[0]?.date as string)
}
/** Leaves out the stay after this day, with all its days. What comes later comes sooner. */
export function skipNext(days: JourneyDay[], i: number): JourneyDay[] {
  const next = nextStay(days, i)
  if (!next) return days
  const out = days
    .map((d, n) => (n < next.first || n > next.last ? d : { ...d, stops: d.stops.filter((s) => s.town !== next.stop.town) }))
    .filter((d, n) => n <= i || d.stops.length)
  return redate(out, days[0]?.date as string)
}
export const nextStay = (days: JourneyDay[], i: number): Leg | undefined => legsOf(days).find((l) => l.first > i)
/** He goes on today already: what was left of the days here is dropped, and the next place starts now. */
export function goOn(days: JourneyDay[], i: number): JourneyDay[] {
  const next = nextStay(days, i)
  const d = days[i]
  const then = days[next?.first ?? -1]
  if (!next || !d || !then) return days
  return redate([...days.slice(0, i), { ...d, stops: [...d.stops, ...then.stops] }, ...days.slice(next.first + 1)], days[0]?.date as string)
}

export const spanWords = (l: Leg, days: JourneyDay[]) => {
  const a = days[l.first]?.date as string
  const b = days[l.last]?.date as string
  return a === b ? prettyDate(a) : `${prettyDate(a)} to ${prettyDate(b)}`
}
/** The plan as words, to send to somebody. */
/** The first day he is really there. The days before it in this leg go by on the road. */
const arrivesAt = (l: Leg, days: JourneyDay[]) => {
  for (let i = l.first; i <= l.last; i++) if (days[i]?.stops.some((s) => s.town === l.stop.town && !s.on)) return i
  return l.first
}
export function asText(j: Pick<JourneyRow, 'title' | 'from' | 'days'>): string {
  const lines = legsOf(j.days).map((l) => {
    if (l.stop.home) return `${spanWords(l, j.days)}: Home to ${l.stop.town}`
    const see = j.days
      .slice(l.first, l.last + 1)
      .flatMap((d) => d.stops.filter((s) => s.town === l.stop.town).flatMap((s) => s.see.map((x) => x.name)))
    const at = l.stop.ut ?? STATES[l.stop.code].name
    const there = arrivesAt(l, j.days)
    const road = there > l.first ? `${spanWords({ ...l, last: there - 1 }, j.days)}: On the way to ${l.stop.town}\n` : ''
    return `${road}${spanWords({ ...l, first: there }, j.days)}: ${l.stop.town}${at === l.stop.town ? '' : `, ${at}`}${see.length ? `\n  See: ${see.join(', ')}` : ''}${
      l.stop.ut ? '' : `\n  Eat: ${dishOf(l.stop.code)[0]}`
    }`
  })
  return `${j.title}\n${j.from ? `From ${j.from}\n` : ''}\n${lines.join('\n')}\n\nMade with Aawara Musafir. Look up every train yourself.`
}
/** The plan as a calendar file. Whole days only, because nobody has promised an hour. */
export function asCalendar(j: Pick<JourneyRow, 'id' | 'title' | 'days'>, stamp = new Date()): string {
  const day = (d: string) => d.replace(/-/g, '')
  const safe = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n')
  // Lines of a calendar file are at most 75 bytes long. Longer ones go on behind a space.
  const fold = (s: string) => {
    const out: string[] = []
    let line = ''
    let n = 0
    for (const c of s) {
      const b = new TextEncoder().encode(c).length
      if (n + b > 73) {
        out.push(line)
        line = ' '
        n = 1
      }
      line += c
      n += b
    }
    return [...out, line].join('\r\n')
  }
  const events = legsOf(j.days).flatMap((l, i) => {
    const there = l.stop.home ? l.first : arrivesAt(l, j.days)
    const a = j.days[there]?.date as string
    const b = j.days[l.last]?.date as string
    const road = there > l.first ? (j.days[l.first]?.date as string) : ''
    const see = l.stop.see.map((x) => x.name).join(', ')
    const made = `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d+/g, '')}`
    return [
      ...(road
        ? [
            'BEGIN:VEVENT',
            `UID:${j.id}-${i}-way@aawara`,
            made,
            `DTSTART;VALUE=DATE:${day(road)}`,
            `DTEND;VALUE=DATE:${day(a)}`,
            fold(`SUMMARY:${safe(`On the way to ${l.stop.town}`)}`),
            'TRANSP:TRANSPARENT',
            'END:VEVENT',
          ]
        : []),
      'BEGIN:VEVENT',
      `UID:${j.id}-${i}@aawara`,
      made,
      `DTSTART;VALUE=DATE:${day(a)}`,
      `DTEND;VALUE=DATE:${day(addDays(b, 1))}`,
      fold(`SUMMARY:${safe(l.stop.home ? `Home to ${l.stop.town}` : `${l.stop.town}, ${l.stop.ut ?? STATES[l.stop.code].name}`)}`),
      ...(see ? [fold(`DESCRIPTION:${safe(see)}`)] : []),
      `GEO:${l.stop.lat};${l.stop.lng}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]
  })
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aawara Musafir//EN',
    fold(`X-WR-CALNAME:${safe(j.title)}`),
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
/** Which day of the journey it is: -1 before, the number of days after the end. */
export const dayIndex = (days: JourneyDay[], today: string) => {
  const n = daysBetween(days[0]?.date ?? today, today)
  return n < 0 ? -1 : Math.min(n, days.length)
}
