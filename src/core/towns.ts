import type { StateCode, TripPack } from './types'

/** For every state of the trip the town where its station or bus stand is, and the first day there. Read from the trip on this phone. */
const seen = new WeakMap<TripPack, { towns: Partial<Record<StateCode, string>>; days: Partial<Record<StateCode, string>> }>()
export function placesOf(pack: TripPack) {
  const had = seen.get(pack)
  if (had) return had
  const towns: Partial<Record<StateCode, string>> = {}
  const days: Partial<Record<StateCode, string>> = {}
  for (const d of pack.days)
    for (const c of d.states) {
      days[c] ??= d.date
      // The town he sleeps in lies in the last state of the day. A state he only starts in has the town he leaves from.
      if (c === d.states.at(-1) && !/ to |train|bus|berth|express/i.test(d.base)) towns[c] ??= d.base
      else towns[c] ??= pack.legs.find((l) => l.day === d.day && l.states[0] === c && l.states.length > 1)?.from
    }
  const out = { towns, days }
  seen.set(pack, out)
  return out
}
