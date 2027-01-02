import type { BookingView } from '../core/bookings'
import { daysBetween, istDate, istTime, prettyDate } from '../core/clock'
import { daysSay, isOff, thereOn } from '../core/rough'
import type { By, JourneyDay, JourneyRow, JourneyStop } from '../core/shelf'
import { sightsNear, townOf } from './atlas'
import { type Leg, legsOf, rideOf } from './plan'

/**
 * What a day of his own journey is made of: the ride that leaves, the ride he sits in, the one that comes next. All of it is read from
 * the bookings, the same rows the ticket page shows, so the first page and the tickets cannot say two things.
 */
type J = Pick<JourneyRow, 'from' | 'days' | 'out'>

/** The first day, and he has not said that he has left: he is still at home. On a later day only if he said so. */
export function atHome(j: J, today: string): boolean {
  const start = j.days[0]?.date ?? ''
  const first = j.days[0]?.stops[0]
  if (!first || !j.from || !townOf(j.from) || townOf(j.from)?.name === first.town || today < start) return false
  if (j.out) return j.out === 'no'
  return today === start && !j.days.some((d) => d.stops.some((s) => s.see.some((x) => x.done)))
}
const WEEK = 7
/** He has said that he is home, or it is so long ago that nobody has to ask any more. */
export const isHome = (j: Pick<JourneyRow, 'home' | 'days'>, today: string) =>
  Boolean(j.home) || daysBetween(j.days.at(-1)?.date ?? today, today) > WEEK
export const isRunning = (j: Pick<JourneyRow, 'home' | 'days'>, today: string) =>
  !j.home && (j.days[0]?.date ?? '9') <= today && (j.days.at(-1)?.date ?? '') >= today
/** Other journeys that lie on the same days and are not over. Nobody can be on two. */
export const rivals = (j: JourneyRow, all: JourneyRow[], today: string) =>
  j.home
    ? []
    : all.filter((x) => {
        if (x.id === j.id || x.home) return false
        const [a, b] = [x.days[0]?.date ?? '', x.days.at(-1)?.date ?? '']
        return b >= today && a <= (j.days.at(-1)?.date ?? '') && b >= (j.days[0]?.date ?? '')
      })

/** The day he leaves. A ticket he holds beats the plan, as long as its day is not over. */
export const leavesOn = (b: BookingView, today: string) => (b.wrongDay && b.wrongDay >= today ? b.wrongDay : b.date)
export interface DayRides {
  /** They leave on this day. */
  today: BookingView[]
  /** He sits in it since an earlier day. */
  in?: BookingView
  /** The next one from where he is, on a later day. */
  next?: BookingView
}
export function ridesOn(j: J, list: BookingView[], at: number, today: string, inside?: BookingView): DayRides {
  const day = j.days[at]
  if (!day) return { today: [] }
  const here = day.stops.findLast((s) => !s.home) ?? day.stops.at(-1)
  const leaving = list.filter((b) => leavesOn(b, today) === day.date && (b !== inside || day.date === today))
  // What he sits in now beats the days of the plan. It can take longer than they say.
  const riding = inside
    ? leaving.includes(inside) && day.date === today
      ? undefined
      : inside
    : here?.on
      ? list.findLast((b) => b.leg.to === here.town && leavesOn(b, today) < day.date && thereOn(b) >= day.date)
      : undefined
  const next = list.find((b) => b.leg.from === here?.town && leavesOn(b, today) > day.date)
  return { today: leaving, ...(riding ? { in: riding } : {}), ...(next ? { next } : {}) }
}

/** The ride of today he is off again, or the one that was to bring him later. He is in the town it goes to. */
export const landedOn = (r: DayRides, now: number): BookingView | undefined =>
  [...(r.in ? [r.in] : []), ...r.today].findLast((b) => isOff(b, now))

const MODE: Partial<Record<string, By>> = { train: 'train', bus: 'bus', flight: 'flight' }
/** By what he goes, if he has said it or holds a ticket. Otherwise the plan only guesses, and says nothing. */
export function byOf(j: Pick<JourneyRow, 'by' | 'rides' | 'ground'>, b: BookingView): By | undefined {
  const held = /booked|waitlisted/.test(b.status) || b.wrongDay
  return (b.optionIndex || held ? MODE[b.option.mode] : undefined) ?? rideOf(j, b.leg.from, b.leg.to)
}
const WORD: Record<By, string> = { train: 'train', bus: 'bus', flight: 'flight', car: 'by car', bike: 'by motorbike' }
/** "train to Mumbai", "home to Mumbai", "on to Hampi" */
export const goesTo = (b: BookingView, by?: By) =>
  by ? `${WORD[by]} to ${b.leg.to}` : b.option.rough?.home ? `home to ${b.leg.to}` : `${b.leg.from} to ${b.leg.to}`

/** What he holds for it, in one line. Empty when there is nothing. */
export function holdSay(b: BookingView, now: number): string {
  const no = b.ticket?.pnr ? `, ${b.ticket.pnr}` : ''
  if (b.wrongDay) return `Your ticket${no} is for ${prettyDate(b.wrongDay)}. The plan says ${prettyDate(b.date)}.`
  if (b.status !== 'booked' && b.status !== 'waitlisted') return ''
  const end = b.lands
    ? `. ${b.lands <= now ? 'It was to arrive' : 'It arrives'} at ${istTime(b.lands)}, ${prettyDate(istDate(b.lands))}`
    : ''
  const hour = `${b.timed ? `, ${b.departs <= now ? 'left at' : 'leaves at'} ${istTime(b.departs)}` : ''}${end}`
  return b.status === 'booked' ? `Booked${no}${hour}.` : `Waiting list${no}${hour}. The seat is not sure.`
}
export const spanSay = (b: BookingView, today: string) => daysSay({ ...b, date: leavesOn(b, today) })

/** The days he is in a place, without the days on the way there. For home it is the day he arrives. */
export function stayOf(l: Leg, days: JourneyDay[]): [string, string] {
  const last = days[l.last]?.date as string
  if (l.stop.home) return [last, last]
  const d = days.slice(l.first, l.last + 1).find((x) => x.stops.some((s) => s.town === l.stop.town && !s.on))
  return [d?.date ?? last, last]
}
/** "14 to 15 Feb", as the plan says it. */
export function staySay(l: Leg, days: JourneyDay[]): string {
  const [x, y] = stayOf(l, days).map((d) => prettyDate(d).replace(/^\w+ /, '')) as [string, string]
  if (x === y) return x
  return x.split(' ')[1] === y.split(' ')[1] ? `${x.split(' ')[0]} to ${y}` : `${x} to ${y}`
}

/** What he did not tick on the days before, while he is still in the same town, and what lies here but stands on the day of another town. */
export interface Open {
  day: number
  stop: number
  k: number
  name: string
}
export function leftOver(days: JourneyDay[], at: number, town: string, today: number): Open[] {
  if (at < today) return []
  const out: Open[] = []
  const here = new Set(days[at]?.stops.filter((s) => s.town === town).flatMap((s) => s.see.map((x) => x.name)))
  const stays = (i: number) => days[i]?.stops.some((s) => s.town === town && !s.on && !s.home)
  const t = townOf(town)
  const own = new Set(t ? sightsNear(t, 30).flatMap((x) => (x.town === town ? [x.name] : [])) : [])
  days.forEach((d, i) => {
    d.stops.forEach((s, stop) => {
      if (s.town === town || i === at) return
      s.see.forEach((x, k) => {
        if (!x.done && own.has(x.name) && !here.has(x.name)) out.push({ day: i, stop, k, name: x.name })
      })
    })
  })
  for (let i = at - 1; i >= 0 && stays(i); i--) {
    if (i >= today) continue
    days[i]?.stops.forEach((s, stop) => {
      if (s.town !== town) return
      s.see.forEach((x, k) => {
        if (!x.done && !here.has(x.name)) out.push({ day: i, stop, k, name: x.name })
      })
    })
  }
  return out.sort((a, b) => a.day - b.day || a.k - b.k)
}
/** It is seen on the day he sees it, so it moves there. */
export function seeNow(days: JourneyDay[], at: number, stop: number, o: Open): JourneyDay[] {
  const put = (s: JourneyStop, see: JourneyStop['see']) => ({ ...s, see })
  return days.map((d, i) => ({
    ...d,
    stops: d.stops.map((s, q) =>
      i === o.day && q === o.stop
        ? put(
            s,
            s.see.filter((_, k) => k !== o.k),
          )
        : i === at && q === stop
          ? put(s, [...s.see, { name: o.name, done: true }])
          : s,
    ),
  }))
}

/** The name the app gives a journey: its places. The same words as on the page where it is made. */
export function titleOf(days: JourneyDay[]): string {
  const stops = legsOf(days)
    .map((l) => l.stop)
    .filter((s) => !s.home)
  const n = stops.map((s) => s.town)
  if (new Set(stops.map((s) => s.code)).size === 28) return 'All 28 states'
  return n.length <= 3 ? n.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${n[0]} to ${n.at(-1)}`
}
/** A name he wrote himself stays. One that only lists the places follows them. */
export const titled = (title: string, was: JourneyDay[], now: JourneyDay[]) => (title === titleOf(was) ? titleOf(now) : title)
/** How many days it was, when he is home sooner than planned. */
export const daysDone = (j: Pick<JourneyRow, 'home' | 'days'>) => {
  const start = j.days[0]?.date as string
  const end = j.home && j.home >= start ? j.home : (j.days.at(-1)?.date ?? start)
  return daysBetween(start, end) + 1
}
