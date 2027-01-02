import { addDays, daysBetween, dowOf, istDate, istToMs } from './clock'
import { apart, BE_THERE, beThereBy, landing, legOf, type Moment, type Plan, type Spot } from './planner'
import type { TimelineItem, TripDay, TripPack } from './types'

const MIN = 60_000
const HOUR = 60 * MIN
/** Out of the train, the bag away, a wash. Then the first sight. */
const SETTLE = 30 * MIN

/** One stay: between the ride that brought him and the one that takes him on. */
interface Stay {
  from: number
  to: number
  spot: Spot
  /** The places of the two rides on the road. */
  a: number
  b: number
  /** The ride that should take him on does not go. */
  stuck: boolean
}
/** A step of a page with its place on the road, whether it is still in the line or fell out of it. */
interface Step {
  key: string
  i: number
  date: string
  day: TripDay
  item: TimelineItem
  m?: Moment
  /** Rides of the road before it. */
  rides: number
}

const ownKey = (pack: TripPack, d: TripDay, i: number) => `${d.day}${pack.days.includes(d) ? '' : 'c'}.${i}`
const shutOn = (item: TimelineItem, date: string) => Boolean(item.shut?.includes(dowOf(date)))
const wayThere = (x: TimelineItem) => x.kind === 'move' && !x.legId && !x.ride && !x.arrives && !BE_THERE.test(x.text)

/**
 * The sights of a town belong to the hours he is really there. When a ride moves, the page still has them on its old day: before he comes,
 * or after he has gone. They keep their hour of the day, because forts have opening hours, and go to another day of the same stay, if
 * one has room for them. What fits nowhere stays out. Changes the line he gives.
 */
export function refill(pack: TripPack, plan: Plan, out: Moment[]): void {
  const moved =
    pack.mine !== undefined ||
    plan.days.some((d) => d.type === 'free' || d.movedBy !== 0) ||
    [plan.options, plan.later, plan.delays, plan.there].some((x) => Object.keys(x).length > 0)
  if (!moved) return
  const rides = out.filter((m) => m.leg).sort((a, b) => a.n - b.n)
  const stays: Stay[] = rides.flatMap((a, k): Stay[] => {
    const b = rides[k + 1]
    if (!a.leg || !a.option || a.cannot || a.guess || !b || a.on === b) return []
    // He has no way on yet: until he finds one, this town has him, at least for the rest of the day.
    const to = b.cannot
      ? Math.max(b.start, istToMs(istDate(a.end), '21:00'))
      : b.guess
        ? b.start - 3 * HOUR
        : Math.min(b.start, beThereBy(b) ?? b.start)
    return to - a.end > HOUR
      ? [{ from: a.end, to, spot: a.own ? a.leg.primary.to : landing(a.leg, a.option), a: a.n, b: b.n, stuck: Boolean(b.cannot) }]
      : []
  })
  if (!stays.length) return
  const at = new Map(out.map((m) => [m.key, m]))
  const steps: Step[] = []
  let rode = 0
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const [i, item] of d.src.timeline.entries()) {
      const key = ownKey(pack, d.src, i)
      if (legOf(pack, item.legId)) {
        if (at.has(key)) rode++
        continue
      }
      steps.push({ key, i, date: d.date, day: d.src, item, m: at.get(key), rides: rode })
    }
  }
  const lying = new Set([
    ...plan.still.map(istDate),
    ...plan.days.flatMap((d) => (d.type === 'free' && d.reason === 'ill' ? [d.date] : [])),
  ])
  for (const s of stays) {
    const nth = rides.findIndex((m) => m.n === s.a) + 1
    const here = steps.filter((x) => x.rides === nth && !x.item.anywhere && !x.item.ride)
    // A meal without a place on the map is eaten wherever he is that day.
    const near = (x: TimelineItem) => (x.lat == null ? x.kind === 'eat' : !apart(s.spot, x))
    /**
     * Lost only because of the hour. What he slept through here is not made up for, but a day in bed in another town costs this one nothing.
     * And what is shut today may be open tomorrow.
     */
    const open = here.filter(
      (x) =>
        (x.m ? shutOn(x.item, x.m.date) : !(lying.has(x.date) && istDate(s.from) <= x.date)) &&
        /^(see|eat)$/.test(x.item.kind) &&
        near(x.item),
    )
    if (!open.some((x) => x.item.kind === 'see')) continue
    for (const day of new Set(open.map((x) => x.day))) {
      const page = here.filter((x) => x.day === day)
      const mine = open.filter((x) => x.day === day)
      const [first, last] = [mine[0]?.i ?? 0, mine.at(-1)?.i ?? 0]
      // The bus to the fort and the one back go with the fort.
      const shut = mine.every((x) => x.m)
      const all = page.filter((x) => mine.includes(x) || ((shut || !x.m) && wayThere(x.item) && x.i >= first - 1 && x.i <= last + 1))
      const base = page[0]?.date ?? ''
      const best = days(s)
        .filter((d) => !lying.has(d))
        .map((d) => ({ d, set: fitting(s, out, all, d) }))
        .map((x) => ({ ...x, sees: x.set.filter((y) => y.item.kind === 'see').length }))
        .filter((x) => x.sees > 0)
        .sort((a, b) => b.sees - a.sees || Math.abs(daysBetween(base, a.d)) - Math.abs(daysBetween(base, b.d)) || (a.d < b.d ? -1 : 1))[0]
      if (!best) continue
      for (const x of best.set) {
        const start = istToMs(best.d, x.item.at)
        const m: Moment = {
          key: x.key,
          n: s.a + (s.b - s.a) * (0.3 + (0.4 * (daysBetween(istDate(s.from), best.d) * 100 + x.i)) / 3000),
          start,
          end: start + (x.item.mins ?? 45) * MIN,
          date: best.d,
          day: x.day,
          item: x.item,
        }
        const old = out.findIndex((y) => y.key === x.key)
        if (old >= 0) out.splice(old, 1, m)
        else out.push(m)
      }
      // He cannot get on from here yet, so on that day he is not in the next town as well.
      if (s.stuck) {
        const night = istToMs(addDays(best.d, 1))
        for (let i = out.length - 1; i >= 0; i--) {
          const x = out[i] as Moment
          if (!x.leg && !x.item.anywhere && x.n > s.b && x.start < night) out.splice(i, 1)
        }
      }
    }
  }
}

const days = (s: Stay): string[] => {
  const out: string[] = []
  for (let d = istDate(s.from); d <= istDate(s.to); d = addDays(d, 1)) out.push(d)
  return out
}
/** What of a page can be done on that day: he is there, it is open, and nothing else stands at that hour. */
function fitting(s: Stay, line: Moment[], page: Step[], date: string): Step[] {
  const busy = line.filter(
    (m) =>
      !m.leg &&
      m.n > s.a &&
      m.n < s.b &&
      !m.item.anywhere &&
      !page.some((x) => x.key === m.key) &&
      /^(see|eat|move|admin)$/.test(m.item.kind),
  )
  const ok = page.filter((x) => {
    const start = istToMs(date, x.item.at)
    const end = start + (x.item.mins ?? 45) * MIN
    return (
      start >= s.from + SETTLE &&
      end <= s.to &&
      !shutOn(x.item, date) &&
      !busy.some((m) => m.start < end - 5 * MIN && m.end > start + 5 * MIN)
    )
  })
  // A bus to a fort that is shut, or a way back from nowhere.
  return ok.filter((x) => x.item.kind !== 'move' || ok.some((y) => y.item.kind === 'see' && y.i > x.i - 3 && y.i < x.i + 3))
}
