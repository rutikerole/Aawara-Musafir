import { addDays, DOW, daysBetween, dowOf, istDate, prettyDate } from './clock'
import type { LegOption, TripDay } from './types'

/**
 * The trip file was written for one date each. When a ride or a page moves, its words must speak of the new day.
 * What somebody has SEEN for the old day stays true only for the old day. It keeps its date, or it goes.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MON = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)([a-z]*)'
const DAY = '(Mon|Tue|Wed|Thu|Fri|Sat|Sun)((?:s|nes|rs|ur)?day)?'
const LONG = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' } as const
// With the year beside it, it is a day of the world ("a new timetable starts 1 Jan 2027"), not a day of his trip.
const DATE = new RegExp(`(?:\\b${DAY} )?\\b(?:(\\d{1,2})( and |, | or |–|-))?(\\d{1,2}) ${MON}\\b(?! \\d{4})`, 'g')
const WEEKDAY = new RegExp(`\\b${DAY}\\b`, 'g')

/** Something somebody saw on a day, or that happens on that day and no other: a strike, a closed line. */
const SEEN =
  /\b(strike|protest|cancelled on|called to|diverted|until \d|full on|would have|it reached|last year|seen|saw|shown|showed|showing|shows|list|lists|listed|listing|answered|prices?|noted|free on|hit by|buses on|was|were|is shut|page for|reports?|closures?|put off)\b/i
/** Seats, and things that were only true while he was somewhere else. On another day nobody knows them. */
const STALE =
  /\b(no confirmed berth|number this low|(?:berths?|seats?) left|(?:berths|seats) (?:were|are|was)|every class|nearly gone|your exact date|that date|(?:does not|doesn't) run on|slip a day|a day later|nights on wheels)\b|^waitlisted\b|^you are still\b/i
/** A rule for a day of the week, not a day of his trip. */
const RULE = /\b(runs?|no train|only|closed|shut|closes|every|queue|busy)\b/i

const two = (n: number) => `${n}`.padStart(2, '0')
const weekday = (date: string, long: boolean) => {
  const w = dowOf(date) as (typeof DOW)[number]
  return long ? LONG[w] : w
}
/** "5 Aug" in a text written about a day near this one. */
export function dateOf(d: string, mon: string, near: string): string {
  const m = MONTHS.findIndex((x) => x.startsWith(mon)) + 1
  const y = Number(near.slice(0, 4))
  return [y - 1, y, y + 1]
    .map((x) => `${x}-${two(m)}-${two(Number(d))}`)
    .reduce((a, b) => (Math.abs(daysBetween(near, b)) < Math.abs(daysBetween(near, a)) ? b : a))
}
const sentences = (s: string) => s.split(/(?<=[.?!])\s+(?=['"A-Z0-9])/)

/** Every date a text names, for a text written about a day near this one. */
export const datesIn = (text: string, near: string): string[] =>
  [...text.matchAll(DATE)].flatMap((m) => [...(m[3] ? [m[3]] : []), m[5] as string].map((d) => dateOf(d, m[6] as string, near)))

/** Every day a sentence names, later by as many days as the ride is. */
function later(s: string, from: string, by: number): string {
  const rule = RULE.test(s)
  const kept: string[] = []
  // A date that has moved is put aside, so that its weekday does not move a second time.
  const hold = (x: string) => `{#${kept.push(x) - 1}#}`
  return s
    .replace(DATE, (_, dow?: string, long?: string, first?: string, join?: string, d?: string, mon?: string, rest?: string) => {
      const on = addDays(dateOf(d as string, mon as string, from), by)
      const month = MONTHS[Number(on.slice(5, 7)) - 1] as string
      const one = first ? addDays(dateOf(first, mon as string, from), by) : ''
      const head = one
        ? `${Number(one.slice(8))}${one.slice(5, 7) === on.slice(5, 7) ? '' : ` ${prettyDate(one).split(' ')[2]}`}${join}`
        : ''
      return hold(`${dow ? `${weekday(on, Boolean(long))} ` : ''}${head}${Number(on.slice(8))} ${rest ? month : month.slice(0, 3)}`)
    })
    .replace(/\bthe (\d{1,2})(st|nd|rd|th)\b/g, (_, d: string) => {
      const on = Number(addDays(`${from.slice(0, 8)}${two(Number(d))}`, by).slice(8))
      const end = on % 10 === 1 && on !== 11 ? 'st' : on % 10 === 2 && on !== 12 ? 'nd' : on % 10 === 3 && on !== 13 ? 'rd' : 'th'
      return hold(`the ${on}${end}`)
    })
    .replace(WEEKDAY, (x, dow: (typeof DOW)[number], long?: string) => {
      if (rule) return x
      const i = (((DOW.indexOf(dow) + by) % 7) + 7) % 7
      return long ? LONG[DOW[i] as (typeof DOW)[number]] : (DOW[i] as string)
    })
    .replace(/\{#(\d+)#\}/g, (_, i: string) => kept[Number(i)] ?? '')
}

/** Without the seats somebody saw for the old day. */
export const unseen = (text: string) =>
  sentences(text)
    .filter((s) => !STALE.test(s))
    .join(' ')

/** Without the sentences about a window that has shut: "its Tatkal opens on Saturday" is no help on Sunday. */
export const upToDate = (text: string, at: number): string => {
  const today = istDate(at)
  return sentences(text)
    .filter((s) => {
      if (!/\b(opens?|book|apply)\b/i.test(s)) return true
      const days = datesIn(s, today)
      return !days.length || days.some((d) => d >= today)
    })
    .join(' ')
}

/** What to do, for the day he really travels. Nothing that was seen for the old day is passed on as if it were seen for this one. */
export function retell(text: string, from: string, to: string): string {
  const by = daysBetween(from, to)
  if (!by || !text) return text
  return sentences(text)
    .flatMap((s) => {
      if (STALE.test(s) || /^(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day:/.test(s)) return []
      if (SEEN.test(s)) return [s]
      // "…, while you are on the night train": that one goes another evening too, or not at all.
      return [later(s.replace(/,? (?:while|when) you (?:are|arrive)\b[^.?!:]*/i, ''), from, by)]
    })
    .join(' ')
}
const told = <T extends string | null | undefined>(s: T, from: string, to: string): T => (s ? (retell(s, from, to) as T) : s)

/**
 * One way of travelling, as it reads for another day.
 * Its warnings stay as they are: they tell of strikes and closed roads on real dates, and `notesOn` says which day they were written for.
 */
export function retold(o: LegOption, from: string, to: string): LegOption {
  const by = daysBetween(from, to)
  if (!by) return o
  const seen = o.seatsSeen
  return {
    ...o,
    name: later(o.name, from, by),
    howToCheck: told(o.howToCheck, from, to),
    book: { ...o.book, note: told(o.book.note, from, to) },
    ...(seen
      ? {
          seatsSeen: /^(?:For|Not verified|On sale|Seen only)\b|\bfor \d/.test(seen)
            ? seen
            : `For ${prettyDate(addDays(from, o.depDayOffset ?? 0))}: ${seen}`,
        }
      : {}),
    ...(o.onward
      ? {
          onward: {
            ...o.onward,
            ...(o.onward.say ? { say: retell(o.onward.say, from, to) } : {}),
            ...(o.onward.next ? { next: o.onward.next.map((n) => ({ ...n, note: n.note && retell(n.note, from, to) })) } : {}),
          },
        }
      : {}),
  }
}

/** "Lantern Day in Utopia" is "Utopia" on any other day, and a slow weekday is only a slow day. */
export function plainTitle(d: TripDay, holidays: string[]): string {
  const feast = holidays.find((h) => d.title.startsWith(h))
  const t = (feast ? d.title.slice(feast.length).replace(/^\s*(?:in|at|on|:|,)?\s*/i, '') : d.title).replace(
    /\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/g,
    'day',
  )
  return t ? t[0]?.toUpperCase() + t.slice(1) : d.title
}

/** A step or a title that names a day at all. Most do not, and need no second look. */
const named = new Map<string, boolean>()
export const namesDay = (text: string) => {
  const had = named.get(text)
  if (had !== undefined) return had
  const is = text.search(DATE) >= 0 || text.search(WEEKDAY) >= 0
  if (named.size > 5000) named.clear()
  named.set(text, is)
  return is
}

/** A step of a page that now stands on another day. "The library is shut on Sunday" is no news on a Tuesday. */
export function retoldStep(text: string, from: string, to: string): string {
  if (from === to || !namesDay(text)) return text
  const by = daysBetween(from, to)
  const out = sentences(text).flatMap((s) => (RULE.test(s) && s.search(WEEKDAY) >= 0 && !/\d/.test(s) ? [] : [later(s, from, by)]))
  return out.join(' ') || text
}
