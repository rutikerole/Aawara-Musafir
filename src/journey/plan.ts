import { STATES } from '../atlas/states'
import { addDays, daysBetween, prettyDate } from '../core/clock'
import type { JourneyDay, JourneyRow, JourneyStop } from '../core/shelf'
import type { StateCode } from '../core/types'
import { dishOf, hop, km, sightsNear, type Town } from './atlas'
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

export const totalDays = (l: { days: number }[]) =>
  Math.max(l.length ? 1 : 0, l.reduce((a, s) => a + s.days, 0) + (l.length > 1 && l.at(-1)?.days === 0 ? 1 : 0))

/** Gives every place its days. What the plan said stays; the rest is shared out, and with too few days the closest places share one. */
export function spread(found: Found[], days: number | null): Stay[] {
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
    for (const s of free) s.days = out.length <= 6 ? 2 : 1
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
export function honest(from: Town | null, list: Stay[]): string[] {
  const out: string[] = []
  if (!list.length) return out
  const days = totalDays(list)
  const chain = [...(from && from !== list[0]?.town ? [{ town: from, days: 0 }] : []), ...list]
  let hours = 0
  const wild: string[] = []
  chain.forEach((s, i) => {
    const b = chain[i + 1]
    if (!b) return
    const h = hop(s.town, b.town)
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
      `This is hard. About ${Math.round(hours / days)} hours of travel on every single day. You would see stations more than places. Two rest days would help.`,
    )
  if (wild.length)
    out.push(
      `${wild.slice(0, 2).join(', and ')} ${wild.length > 2 ? `and ${wild.length - 2} more pairs share a day` : 'share a day'}, but they are too far apart for that.`,
    )
  if (states >= 20 && days <= states)
    out.push(`${states} states in ${days} days leaves no day for being tired, ill or late. Trains are late in winter.`)
  return out
}

/** Writes the days. Every place gets as much to see as fits, and nothing twice. */
export function write(list: Stay[], start: string): JourneyDay[] {
  const days: JourneyDay[] = []
  let date = start
  let open: JourneyDay | null = null
  const given = new Set<string>()
  list.forEach((s, i) => {
    const n = Math.max(s.days, 0)
    const all = sightsNear(s.town, Math.max(3, Math.min(9, n * 4))).filter((x) => !given.has(`${x.town}|${x.name}`))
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
  return days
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
      if (l && l.stop.town === s.town && l.last === i - 1) l.last = i
      else out.push({ stop: s, first: i, last: i })
    }
  })
  return out
}
export const statesOf = (days: JourneyDay[]): StateCode[] => [
  ...new Set(days.flatMap((d) => d.stops.filter((s) => !(s as Stop).ut).map((s) => s.code))),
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
export function asText(j: Pick<JourneyRow, 'title' | 'from' | 'days'>): string {
  const lines = legsOf(j.days).map((l) => {
    const see = j.days
      .slice(l.first, l.last + 1)
      .flatMap((d) => d.stops.filter((s) => s.town === l.stop.town).flatMap((s) => s.see.map((x) => x.name)))
    const at = l.stop.ut ?? STATES[l.stop.code].name
    return `${spanWords(l, j.days)}: ${l.stop.town}${at === l.stop.town ? '' : `, ${at}`}${see.length ? `\n  See: ${see.join(', ')}` : ''}${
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
    const a = j.days[l.first]?.date as string
    const b = j.days[l.last]?.date as string
    const see = l.stop.see.map((x) => x.name).join(', ')
    return [
      'BEGIN:VEVENT',
      `UID:${j.id}-${i}@aawara`,
      `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;VALUE=DATE:${day(a)}`,
      `DTEND;VALUE=DATE:${day(addDays(b, 1))}`,
      fold(`SUMMARY:${safe(`${l.stop.town}, ${l.stop.ut ?? STATES[l.stop.code].name}`)}`),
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
