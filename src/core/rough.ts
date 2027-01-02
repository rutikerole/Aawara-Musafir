import { addDays, istDate, istToMs, prettyDate } from './clock'
import type { LegOption } from './types'

/**
 * The rides of a journey he made himself. Nobody has looked them up, so only their days are known: the day he leaves, and the first
 * day he is there. Today, the tickets and the plan all take both from here.
 */
interface Going {
  option: LegOption
  date: string
  departs: number
  /** The hour he arrives, if his ticket says it. */
  lands?: number
  leg: { to: string }
}
export const thereOn = (b: Pick<Going, 'option' | 'date' | 'lands'>) =>
  b.lands ? istDate(b.lands) : addDays(b.date, b.option.arrDayOffset ?? 0)

const DAY = 86_400_000
/** What a ticket says of its end. It counts only if it lies behind the start, and not a week behind it. */
export function landsAt(arrives: string | undefined, departs: number): number | undefined {
  const [date = '', hour = ''] = (arrives ?? '').split('T')
  const at = /^\d{4}-\d\d-\d\d$/.test(date) && /^\d\d:\d\d$/.test(hour) ? istToMs(date, hour) : 0
  return at > departs && at < departs + 6 * DAY ? at : undefined
}
/** The ride he sits in now, as far as anybody can know: it has left, and it is not there yet. */
export const sitsIn = <B extends Going & { arrives: number; timed?: boolean; wrongDay?: string }>(list: B[], now: number): B | undefined =>
  list.findLast(
    (b) =>
      b.option.rough &&
      !b.wrongDay &&
      b.departs <= now &&
      now < b.arrives &&
      (b.timed || b.option.rough.home || b.option.rough.left || thereOn(b) > b.date),
  )
/** He is off it and in the next town: he has said so, or the latest hour of the guess is over. Home is home only when he says it. */
export const isOff = (b: Going & { arrives: number; wrongDay?: string }, now: number): boolean =>
  Boolean(b.option.rough && !b.option.rough.home && !b.wrongDay && b.departs <= now && b.arrives <= now)
/** So late in the night he still looks for a bed. Whoever is on the road for longer sleeps in the bus. */
export const DEEP = 3 * 3600_000
/** The day of arriving on a ticket that names only the hour: the one day that fits the guess from the map. Two that fit are none. */
export function dayOfArriving(date: string, dep: string, arr: string, hours?: [number, number]): string | undefined {
  const start = istToMs(date, dep)
  const fit = [0, 1, 2, 3].filter((n) => {
    const h = (istToMs(addDays(date, n), arr) - start) / 3600_000
    return h > 0 && (hours?.[1] ? h >= hours[0] * 0.6 && h <= hours[1] * 1.4 : h < 24)
  })
  return fit.length === 1 ? addDays(date, fit[0] as number) : undefined
}

/** It leaves today and has not left yet, as far as anybody can know. Without an hour that is the whole day. */
export const goesToday = (b: Going, now: number) => Boolean(b.option.rough) && b.date === istDate(now) && b.departs > now

/** What stands on a ride that only the map has made up. The same words in every version, so an older saved plan is known by them, too. */
export const NOBODY = 'Nobody has checked this ride. The hours are a guess from the map.'
/** Nobody has looked it up: no hour, no chart, no stop where it waits. Not even what goes there is known, unless he has chosen it himself. */
export const unseen = (o?: LegOption): boolean => Boolean(o && !o.dep && !o.rough && o.warnings?.includes(NOBODY))
/** The name of a ride when even what goes there is only a guess. */
export const ANYHOW = 'No ride known yet'

/** " next day", " 2 days later", or nothing when the guess from the map and the plan do not say the same. */
export function daysLater(o: LegOption): string {
  const n = o.arrDayOffset ?? 0
  if (o.rough) {
    const [from, to] = o.rough.hours
    // He sits at the wheel himself and sleeps on the way, or it is over before the night.
    if (o.mode === 'cab' || to <= 8) return ''
    // He leaves in the evening. That is how the plan counts, too.
    if (Math.floor((20 + (from + to) / 2) / 24) !== n) return ''
  }
  return n === 1 ? ' next day' : n > 1 ? ` ${n} days later` : ''
}

/** "Leave Wed 17 Feb, home on Fri 19 Feb" */
export function daysSay(b: Pick<Going, 'option' | 'date' | 'leg' | 'lands'>): string {
  const there = thereOn(b)
  const leave = `Leave ${prettyDate(b.date)}`
  if (there === b.date) return leave
  if (b.option.rough?.home) return `${leave}, home on ${prettyDate(there)}`
  return (b.option.rough?.hours[1] ?? 24) > 8
    ? `${leave}, arrive ${prettyDate(there)}`
    : `${leave}, first day in ${b.leg.to}: ${prettyDate(there)}`
}
