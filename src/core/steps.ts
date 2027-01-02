import { istDate, istTime, prettyDate } from './clock'
import { type Moment, type PlanOp, plainName } from './planner'
import type { TripPack } from './types'

/**
 * Two kinds of things lie in the same list. What he chose belongs to a plan and goes back with it. What he told of the road,
 * a late train, a cancelled one, "I am there already", is true whatever plan he follows. No way back may change it.
 */
const told = (o: PlanOp) => o.kind === 'delay' || o.kind === 'there' || o.kind === 'dead'
const isFact = told
const chosen = (ops: PlanOp[]) => JSON.stringify(ops.filter((o) => !isFact(o)))
/** The same choices, whatever he has told of the road since. */
export const samePlan = (a: PlanOp[], b: PlanOp[]) => chosen(a) === chosen(b)

/** Rides he has begun. How he travelled them is no longer a choice. */
export const begun = (line: Moment[], now: number): ReadonlySet<string> =>
  new Set(line.flatMap((m) => (m.leg && !m.cannot && !m.guess && m.start <= now ? [m.leg.id] : [])))

/** All of an older plan, its rides and its days of illness, with what is true of today. `legs`: the rides that plan knows. */
export function backTo(
  was: PlanOp[],
  now: PlanOp[],
  done: ReadonlySet<string> = new Set(),
  legs?: ReadonlySet<string>,
  isFact: (o: PlanOp) => boolean = told,
): PlanOp[] {
  const mine = (o: PlanOp) => o.kind === 'option' && done.has(o.legId)
  const keep = now.filter((o) => (isFact(o) || mine(o)) && (!legs || !('legId' in o) || legs.has(o.legId)))
  const base = was.filter((o) => !isFact(o) && !mine(o))
  // The delay of one train says nothing about the other one he takes by the older plan.
  const way = (ops: PlanOp[], id: string) => {
    const o = ops.findLast((x) => x.kind === 'option' && x.legId === id)
    return o?.kind === 'option' ? `${o.option} ${o.later ?? 0}` : '0 0'
  }
  const next = [...base, ...keep]
  return next.filter((o) => o.kind !== 'delay' || way(next, o.legId) === way(now, o.legId))
}

/**
 * One step back. "I got there another way" and "it is cancelled" were taps too, and a wrong tap must be taken back, also an hour later.
 * Only a delay is passed over: the train is as late as it is.
 */
export const oneBack = (was: PlanOp[], now: PlanOp[], done: ReadonlySet<string>) =>
  backTo(was, now, done, undefined, (o) => o.kind === 'delay')
export const sameButDelay = (a: PlanOp[], b: PlanOp[]) => {
  const rest = (ops: PlanOp[]) =>
    ops
      .filter((o) => o.kind !== 'delay')
      .map((o) => JSON.stringify(o))
      .sort()
      .join()
  return rest(a) === rest(b)
}

/** What a step changed, in a few words for the history. */
export function stepSay(pack: TripPack | undefined, before: PlanOp[], after: PlanOp[]): string {
  const had = new Set(before.map((o) => JSON.stringify(o)))
  const fresh = after.filter((o) => !isFact(o) && !had.has(JSON.stringify(o)))
  const legs = (id: string) => pack?.legs.find((l) => l.id === id)
  const say = fresh.flatMap((o): string[] => {
    if (o.kind === 'cut') return [pack?.cuts.find((c) => c.id === o.cutId)?.label ?? 'A part left out']
    if (o.kind === 'swallow') return ['The spare day used']
    if (o.kind === 'lost') return [o.reason === 'ill' ? 'A day to get well' : o.reason === 'rest' ? 'A day of rest' : 'A day later']
    if (o.kind === 'still') return [o.ill ? 'Ill, no sights that day' : 'No more sights that day']
    if (o.kind !== 'option') return []
    const l = legs(o.legId)
    const way = l && [l.primary, ...l.planB][o.option]
    if (!l || !way) return ['Another ride']
    const old = before.findLast((x) => x.kind === 'option' && x.legId === o.legId)
    const same = old?.kind === 'option' ? old.option === o.option && (old.later ?? 0) === (o.later ?? 0) : !o.option && !o.later
    if (same) return [o.dep ? `Your hour for ${l.from} to ${l.to}: ${o.dep}` : `The hours of ${l.from} to ${l.to}`]
    return [`${l.from} to ${l.to}: ${plainName(way)}${o.later ? (o.later === 1 ? ', a day later' : `, ${o.later} days later`) : ''}`]
  })
  const all = [...new Set(say)]
  if (!all.length) return after.some((o) => !isFact(o)) ? 'A change taken out' : 'Back to the first plan'
  return all.length > 2 ? `${all.slice(0, 2).join('. ')}, and ${all.length - 2} more` : all.join('. ')
}

const BACK = /^Back to (how it was before|the plan of) /
/** A way back is called by what it undid. Back from a way back it is called by its moment, or the names would sit inside each other. */
export const backSay = (r: { say: string; at: number }) =>
  BACK.test(r.say) ? `Back to the plan of ${prettyDate(istDate(r.at))}, ${istTime(r.at)}` : `Back to how it was before "${r.say}"`
