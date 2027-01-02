import { STATES } from '../atlas/states'
import { addDays, istDate, istToMs } from './clock'
import type { Moment } from './planner'
import type { StateCode } from './types'

const HOUR = 3600_000
/** A state counts with four hours awake on its ground and one real place seen by daylight. The meal he sees to himself. */
export const ENOUGH = 4 * HOUR
/** What a state has of him: hours awake outside stations and vehicles, and places seen by daylight. */
export interface Stood {
  awake: number
  seen: number
  /** A ride into or out of it is not settled yet, so nobody can say how long he will be there. */
  open?: boolean
}
/** Nobody counts the night, whatever the plan does with it. */
const DAWN = '06:00'
const LATE = '22:30'
/** The sun is down by then everywhere on this road, and up by the first one. */
const LIGHT = ['06:00', '18:00'] as const
/** In town from here to here, he has the whole day. */
const FREE = ['09:00', '17:00'] as const

const wakingIn = (a: number, b: number) => {
  let sum = 0
  for (let t = istToMs(istDate(a)); t < b; t += 24 * HOUR) {
    const d = istDate(t)
    sum += Math.max(0, Math.min(b, istToMs(d, LATE)) - Math.max(a, istToMs(d, DAWN)))
  }
  return sum
}

/** Hours and sights of every state, from where the road really has him and not from the name of the page. */
export function stoodIn(line: Moment[], bed: readonly string[] = []): Map<StateCode, Stood> {
  const out = new Map<StateCode, Stood>()
  const of = (s: StateCode) => {
    const x = out.get(s) ?? { awake: 0, seen: 0 }
    out.set(s, x)
    return x
  }
  const all = [...line].sort((a, b) => a.n - b.n)
  const rides = all.filter((m) => m.leg)
  /** Older trip files name no state beside a step. Then the page says it: the one he is in, or the first one it names. */
  const state = (m: Moment, now?: StateCode) => m.item.state ?? (now && m.day.states.includes(now) ? now : m.day.states[0])
  let here: StateCode | undefined = all.map((m) => state(m)).find(Boolean)
  let from = all[0]?.start ?? 0
  let loose = false
  for (let k = 0; k <= rides.length; k++) {
    const next = rides[k]
    const last = rides[k - 1]
    const mine = all.filter(
      (m) => !m.leg && !m.item.anywhere && !m.item.ride && m.n > (last?.n ?? -1) && m.n < (next?.n ?? Number.POSITIVE_INFINITY),
    )
    // Two hours before a flight he stands in the airport, and that is no ground of any state.
    const end = next ? next.start - (next.option?.mode === 'flight' ? 2 * HOUR : 0) : Math.max(from, ...mine.map((m) => m.end))
    const open = loose || Boolean(next?.cannot)
    // One stay can cross a border: a temple over the river, a town beyond the hill.
    let t = from
    for (const m of [...mine].sort((a, b) => a.start - b.start)) {
      const own = state(m, here)
      if (own && own !== here) {
        if (here) of(here).awake += wakingIn(t, Math.max(t, m.start))
        t = Math.max(t, m.start)
        here = own
      }
      if (!here) continue
      if (open) of(here).open = true
      if (m.item.kind === 'see' && m.start >= istToMs(istDate(m.start), LIGHT[0]) && m.start < istToMs(istDate(m.start), LIGHT[1]))
        of(here).seen++
      if (m.item.kind === 'sleep') of(here).awake -= wakingIn(Math.max(t, m.start), Math.min(m.end, end))
    }
    if (here) {
      // A day with nothing on it, from morning to evening: whatever he looks at, he sees it by daylight. Ill in bed he does not.
      const stay = here
      for (let d = istDate(t); last && next && d <= istDate(end); d = addDays(d, 1))
        if (
          !bed.includes(d) &&
          t <= istToMs(d, FREE[0]) &&
          end >= istToMs(d, FREE[1]) &&
          !mine.some((m) => istDate(m.start) === d && m.item.kind === 'see')
        )
          of(stay).seen++
      of(here).awake += wakingIn(t, Math.max(t, end))
      if (open) of(here).open = true
    }
    if (!next?.leg) break
    here = next.option?.ends ?? next.leg.states.at(-1) ?? here
    from = next.end
    loose = Boolean(next.cannot)
  }
  return out
}

/** States the road still goes through, but without the hours or without the one place that makes them count. */
export function thinIn(line: Moment[], states: StateCode[], bed: readonly string[] = []): StateCode[] {
  const stood = stoodIn(line, bed)
  return states.filter((s) => {
    const x = stood.get(s)
    return x ? !x.open && (x.awake < ENOUGH || x.seen < 1) : false
  })
}
/** Why it does not count, in words for a list. */
export function thinSay(line: Moment[], s: StateCode, bed: readonly string[] = []): string {
  const x = stoodIn(line, bed).get(s)
  const hours = Math.floor(Math.max(0, x?.awake ?? 0) / HOUR)
  const few = (x?.awake ?? 0) < ENOUGH
  return `${STATES[s].name} will not count like this: ${[
    few ? (hours < 1 ? 'less than an hour awake there' : `only about ${hours} ${hours === 1 ? 'hour' : 'hours'} awake there`) : '',
    x?.seen ? '' : 'no place seen by daylight',
  ]
    .filter(Boolean)
    .join(', and ')}. It takes four hours and one place by daylight.`
}

/** What a change takes from him, in words. Empty when nothing is lost: only then may a screen say that the plan holds. */
export function lossSay(x: { short: StateCode[]; misses: string[] }): string {
  const names = x.short.map((s) => STATES[s].name)
  const list = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : (a[0] ?? ''))
  const some = x.misses.length > 3 ? [...x.misses.slice(0, 3), `${x.misses.length - 3} more`] : x.misses
  return [
    names.length ? `${list(names)} will not count then: too few waking hours there, or nothing seen by daylight.` : '',
    some.length ? `No time is left for: ${list(some)}.` : '',
  ]
    .filter(Boolean)
    .join(' ')
}
