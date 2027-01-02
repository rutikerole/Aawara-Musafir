import type { BookingView } from '../core/bookings'
import { daysBetween } from '../core/clock'
import type { Leg, TripDay, TripPack } from '../core/types'
import type { Change } from '../journey/route'
import type { Picture } from './types'

/** Which ride of the plan a ticket is for, and what has to move if it is for another day. Pure, so it can be tried out without a phone. */
type Ticket = NonNullable<Picture['ticket']>
export interface Fit {
  b: BookingView
  /** 0 is the first choice of the plan, 1 and more its other rides. */
  option: number
  /** The day on the ticket, or the day of the plan if the ticket names none. */
  date: string
  /** Days between the plan and the ticket. 0: they agree. */
  off: number
}
const NOISE =
  /\b(?:junction|jn|jct|road|rd|city|central|cantt?|cantonment|terminus|term|airport|intl|international|bus ?stand|isbt|stn|station|town)\b/g
const plain = (s = '') =>
  s
    .toLowerCase()
    .replace(/\(.*?\)| - .*$/g, ' ')
    .replace(NOISE, ' ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
/** "Hubballi Jn" and "Hubballi", "Panaji" and "Panaji Kadamba bus stand". A shared beginning of four letters is not enough: Kolhapur, Kolkata. */
export const alike = (a?: string, b?: string) => {
  const [x, y] = [plain(a), plain(b)]
  if (!x || !y) return false
  const [p, q] = [x.split(' '), y.split(' ')]
  return x === y || p[0] === q[0] || (Math.min(x.length, y.length) > 3 && (p.includes(y) || q.includes(x)))
}
const digits = (s?: string | null) => (s ?? '').replace(/^0+|\D/g, '')
const all = (l: Leg) => [l.primary, ...l.planB]

export function fits(list: BookingView[], k: Ticket, now: number): Fit[] {
  const number = digits(k.number?.value)
  return list
    .flatMap((b) =>
      all(b.leg).map((o, option) => {
        const same = number.length > 2 && digits(o.number) === number
        const from = [o.from.name, o.from.code, b.leg.from].some((n) => alike(n ?? '', k.from?.value))
        const to = [o.to.name, o.to.code, b.leg.to].some((n) => alike(n ?? '', k.to?.value))
        const off = k.date ? daysBetween(b.date, k.date.value) : 0
        const near = Math.abs(off)
        // The number alone is not enough on a train that runs the same way twice in one plan. The nearest day decides then.
        const sure = same || (from && to) || (to && near === 0 && Boolean(k.date))
        const other = k.mode && o.mode !== k.mode
        const score = sure && !other ? (same ? 8 : 0) + (from ? 2 : 0) + (to ? 3 : 0) + (k.date ? 4 - Math.min(4, near) : 0) : 0
        return { b, option, date: k.date?.value ?? b.date, off, score: score && option === b.optionIndex ? score + 1 : score }
      }),
    )
    .filter((f) => f.score > 0 && Math.abs(f.off) < 15 && f.b.departs + Math.max(0, f.off) * 86_400_000 > now - 86_400_000)
    .sort((a, b) => b.score - a.score || Math.abs(a.off) - Math.abs(b.off))
    .map(({ score: _, ...f }) => f)
}
/** From the last town of a journey of his own to where he set off: his way home, also when he planned none. */
export function homeward(pack: TripPack, k: Ticket): boolean {
  const last = pack.days.at(-1)?.base
  return Boolean(
    pack.own &&
      pack.from &&
      last &&
      !pack.legs.some((l) => l.primary.rough?.home) &&
      alike(last, k.from?.value) &&
      alike(pack.from, k.to?.value) &&
      (!k.date || k.date.value >= pack.startDate),
  )
}
/** What has to happen with the plan so that he can use this ticket. */
export function moveFor(f: Fit): Change[] {
  return f.off ? [{ do: 'stay', place: f.b.leg.from, by: f.off }] : []
}
/** The nights a room is booked for, as days of the plan. */
export function nightsOf(
  h: NonNullable<Picture['hotel']>,
  days: { date: string; type: string; src?: TripDay }[],
): { day: number; date: string }[] {
  const from = h.in?.value
  const to = h.out?.value
  return days.flatMap((d) =>
    d.type === 'trip' && d.src && from && (d.date === from || (to && d.date > from && d.date < to))
      ? [{ day: d.src.day, date: d.date }]
      : [],
  )
}
