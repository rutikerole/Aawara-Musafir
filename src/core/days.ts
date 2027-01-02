import { istDate, istToMs } from './clock'
import type { Moment, Plan, PlanDay } from './planner'
import { dateOf } from './redate'
import type { StateCode, TripPack } from './types'

/**
 * One count of days for every screen: the first day of the plan is 1, and a day he put in counts like any other.
 * The number inside the trip file is only the name of a page. It does not move when a day is added.
 */
export const dayNumber = (plan: Plan, date: string): number => plan.days.findIndex((d) => d.date === date) + 1
/** The address of a day. Its date, because numbers change when a day is added and a saved link must not. */
export const dayLink = (date: string) => `/plan/${date.replaceAll('-', '')}`
/** What an address means: a date, a page of the trip file, or simply the tenth or eleventh day. */
export function dayAtLink(plan: Plan, n: number): PlanDay | undefined {
  const s = `${n}`
  if (s.length === 8) return plan.days.find((d) => d.date === `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`)
  return plan.days.find((d) => d.type === 'trip' && d.src.day === n) ?? plan.days[n - 1]
}

/** Everything that happens on one date, whatever page it was written on. */
export const onDate = (line: Moment[], date: string): Moment[] =>
  line
    .filter((m) => !m.on && (istDate(m.start) === date || (m.leg && !m.cannot && istDate(m.end) === date)))
    .sort((a, b) => a.start - b.start)

export interface Face {
  title: string
  say?: string
  states: StateCode[]
  /** Nothing of what the page was written for happens on this day any more. */
  other?: boolean
}
/** What a day is called on the road: by its page as long as that is what he lives that day, and by what really happens when it is not. */
export function faceOf(pack: TripPack, plan: Plan, line: Moment[], d: PlanDay): Face {
  if (
    d.type === 'trip' &&
    !d.movedBy &&
    !pack.mine &&
    !plan.days.some((x) => x.type === 'free') &&
    !Object.values(plan.later).some((n) => n > 0)
  )
    return { title: d.src.title, states: d.src.states }
  const here = onDate(line, d.date)
  const does = (m: Moment) => !m.leg && !m.item.anywhere && (m.item.kind === 'see' || m.item.kind === 'eat')
  if (d.type === 'trip') {
    const written = d.src.timeline.some((x) => x.kind === 'see')
    const rides = line.filter((m) => m.leg && m.day === d.src)
    const held = rides.some((m) => istDate(m.start) === d.date && !m.cannot)
    // He came in on time for this page, or a little late, and goes on from here today. It is his day, also when a sight has to go.
    const before = new Set(plan.days.flatMap((x) => (x.type === 'trip' && x.date < d.date ? [x.src] : [])))
    const into = line
      .filter((m) => m.leg && before.has(m.day))
      .sort((a, b) => a.n - b.n)
      .at(-1)
    const came = !into || (!into.cannot && istDate(into.end) <= d.date)
    if (came && (held || !rides.length)) return { title: d.src.title, states: d.src.states }
    if (!written ? held || !rides.length : line.some((m) => m.day === d.src && m.item.kind === 'see' && istDate(m.start) === d.date))
      return { title: d.src.title, states: d.src.states }
  }
  const rides = here.filter((m) => m.leg && !m.cannot && istDate(m.start) === d.date)
  const noon = istToMs(d.date, '12:00')
  const came = line
    .filter((m) => m.leg && !m.cannot && m.end <= Math.max(noon, here.find((m) => m.item.kind === 'see')?.start ?? 0))
    .sort((a, b) => a.n - b.n)
    .at(-1)
  const town = came?.leg?.to
  const acts = here.filter(does)
  const states = [
    ...new Set([...acts, ...rides].flatMap((m) => m.item.state ?? [])),
    ...(acts.length || rides.length ? [] : (came?.leg?.states.slice(-1) ?? [])),
  ]
  const moves = rides.map((m) => `${m.leg?.from} to ${m.leg?.to}`).join(', ')
  if (acts.some((m) => m.item.kind === 'see'))
    return { title: town ? `A day in ${town}` : 'A day in town', say: moves || undefined, states, other: true }
  if (rides.length) return { title: moves, say: 'Moved to this day', states, other: true }
  const why = d.type === 'free' ? d.reason : 'rest'
  const ill = plan.ill.includes(d.date) || why === 'ill'
  return {
    title: why === 'late' ? 'A lost day' : 'Rest',
    say:
      why === 'late'
        ? 'Lost on the way'
        : why === 'gap'
          ? 'Freed by a state you skipped'
          : ill
            ? 'To get well'
            : town
              ? `Nothing leaves today. You are in ${town}`
              : 'Nothing leaves today',
    states,
    other: true,
  }
}

const TWO = /\bis for (?:\w{3} )?(\d{1,2}) (\w{3})\..* on (?:\w{3} )?(\d{1,2}) (\w{3})(?: now)?\.?$/
/** News about a ticket is old once that day is over, and no news at all when both days are the same. */
export function stillNews(say: string, today: string): boolean {
  const m = say.match(TWO)
  if (!m) return true
  const [held, goes] = [dateOf(m[1] as string, m[2] as string, today), dateOf(m[3] as string, m[4] as string, today)]
  return held !== goes && held >= today
}

/** The rides that really leave on this day, whatever page they were written on. With a day of rest or a delay that is another page. */
export const ridesOn = (line: Moment[], date: string): Moment[] => line.filter((m) => m.leg && !m.own && istDate(m.start) === date)
