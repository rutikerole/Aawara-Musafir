import { addDays, istDate, prettyDate } from './clock'
import type { LegOption } from './types'

/**
 * The rides of a journey he made himself. Nobody has looked them up, so only their days are known: the day he leaves, and the first
 * day he is there. Today, the tickets and the plan all take both from here.
 */
interface Going {
  option: LegOption
  date: string
  departs: number
  leg: { to: string }
}
export const thereOn = (b: Pick<Going, 'option' | 'date'>) => addDays(b.date, b.option.arrDayOffset ?? 0)

/** It leaves today and has not left yet, as far as anybody can know. Without an hour that is the whole day. */
export const goesToday = (b: Going, now: number) => Boolean(b.option.rough) && b.date === istDate(now) && b.departs > now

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
export function daysSay(b: Pick<Going, 'option' | 'date' | 'leg'>): string {
  const there = thereOn(b)
  const leave = `Leave ${prettyDate(b.date)}`
  if (there === b.date) return leave
  if (b.option.rough?.home) return `${leave}, home on ${prettyDate(there)}`
  return (b.option.rough?.hours[1] ?? 24) > 8
    ? `${leave}, arrive ${prettyDate(there)}`
    : `${leave}, first day in ${b.leg.to}: ${prettyDate(there)}`
}
