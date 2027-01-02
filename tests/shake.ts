import { expect, it } from 'vitest'
import { addDays, daysBetween, istDate, istToMs } from '../src/core/clock'
import { rehearse } from '../src/core/pack'
import { buildPlan, landing, type Moment, moments, type PlanOp } from '../src/core/planner'
import type { TripPack } from '../src/core/types'
import { km } from '../src/journey/atlas'
import { type Change, type Halt, type Knot, pull } from '../src/journey/route'
import { chainOf, type Sewn, sew, type TripNow, threadOfTrip } from '../src/journey/trip'

const STAMP = '2027-01-02T00:00:00.000Z'
const open = (pack: TripPack, now: number, ops: PlanOp[] = []): TripNow => {
  const plan = buildPlan(pack, ops)
  return { pack, ops, plan, line: moments(pack, plan, { now, done: new Set() }), now, today: istDate(now), done: new Set() }
}
const table = (t: TripNow) => {
  const c = chainOf(t)
  return { c, th: threadOfTrip(t, c) }
}
/** The same random numbers every time, so that a fault can be found again. */
const dice = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return seed / 0x7fffffff
}
const word = (m: Moment) => `${m.leg?.id ?? m.item.text}@${new Date(m.start).toISOString()}`

/** What must hold for every plan that comes out, whatever he did to it. */
function faults(t: TripNow, s: Sewn, laid: ReturnType<typeof pull>): string[] {
  const out: string[] = []
  const plan = buildPlan(s.pack, s.ops)
  const line = moments(s.pack, plan, { now: t.now, done: new Set() })
  try {
    rehearse(s.pack, { ops: s.ops, tickets: [] })
  } catch {
    out.push('does not open')
  }
  // Every day once, in order, with its own number.
  plan.days.forEach((d, i) => {
    if (d.date !== addDays(s.pack.startDate, i)) out.push(`day ${i} is ${d.date}`)
    if (d.type === 'trip' && d.src.day !== daysBetween(s.pack.startDate, d.date) + 1) out.push(`${d.date} has number ${d.src.day}`)
  })
  // What is behind him stays as it was.
  const [a, b] = [t.line, line].map((l) =>
    l.filter((m) => m.start <= t.now && m.item.kind !== 'sleep' && m.item.kind !== 'admin').map(word),
  )
  if (a?.join('|') !== b?.join('|'))
    out.push(`the past has changed: ${a?.find((x, i) => x !== b?.[i])} / ${b?.find((x, i) => x !== a?.[i])}`)
  const ids = s.pack.legs.map((l) => l.id)
  if (new Set(ids).size !== ids.length) out.push(`a ride twice: ${ids.filter((x, i) => ids.indexOf(x) !== i)}`)
  for (const d of s.pack.days)
    for (const x of d.timeline) {
      const l = x.legId ? s.pack.legs.find((y) => y.id === x.legId) : undefined
      if (x.legId && !l) out.push(`no ride ${x.legId}`)
      if (l && l.day !== d.day) out.push(`${l.id} says day ${l.day}, page ${d.day}`)
    }
  // The pages say what the map says.
  const rides = line.filter((m) => m.leg)
  for (const h of laid.halts) {
    if (h.when !== 'next') continue
    const on = rides.some((m) => istDate(m.end) === h.arr)
    if (!on) out.push(`nobody gets to ${h.town} on ${h.arr}`)
  }
  for (const m of rides) if (m.cannot?.why === 'place') out.push(`${m.leg?.from} to ${m.leg?.to}: he is somewhere else`)
  // Opened again after saving, the map shows what he has seen before saving.
  const again = table({ ...t, pack: s.pack, ops: s.ops, plan, line }).th.halts
  const read = (l: Halt[]) => l.filter((h) => h.when === 'next').map((h) => `${h.code} ${h.arr.slice(5)}-${h.dep.slice(5)}`)
  const [want, got] = [read(laid.halts), read(again)]
  if (want.join() !== got.join())
    out.push(`saved it says ${got.find((x, i) => x !== want[i])}, before it said ${want.find((x, i) => x !== got[i])}`)
  const end = plan.days.at(-1)?.date
  if (end !== laid.halts.at(-1)?.dep) out.push(`ends ${end}, the map says ${laid.halts.at(-1)?.dep}`)
  return out
}

const NEW = ['Madurai', 'Puri', 'Udaipur', 'Hampi', 'Amritsar', 'Nashik', 'Bhopal', 'Leh', 'Port Blair', 'Darjeeling']
const BYS = ['train', 'bus', 'flight', 'car'] as const
function someChange(r: () => number, keys: string[]): Change {
  const pick = <T>(l: readonly T[]) => l[Math.floor(r() * l.length)] as T
  const place = `#${pick(keys)}`
  switch (Math.floor(r() * 12)) {
    case 0:
    case 1:
      return { do: 'stay', by: pick([1, 1, 2, -1]), ...(r() < 0.5 ? { place } : r() < 0.5 ? { why: 'ill' as const } : {}) }
    case 2:
      return { do: 'days', place, days: pick([1, 2, 3]) }
    case 3:
    case 4:
      return { do: 'remove', place }
    case 5:
      return { do: 'add', place: pick(NEW), days: pick([1, 2]), ...(r() < 0.6 ? { after: place } : {}) }
    case 6:
      return { do: 'swap', place, with: pick(NEW) }
    case 7:
      return { do: 'move', place, [pick(['before', 'after'] as const)]: `#${pick(keys)}` }
    case 8:
      return { do: 'trade', a: place, b: `#${pick(keys)}` }
    case 9:
      return r() < 0.5 ? { do: 'leave' } : { do: 'leave', when: 'tomorrow' }
    case 10:
      return { do: 'ride', by: pick(BYS), place }
    default:
      return { do: 'end', by: pick([1, 2, -1, -2, -4]) }
  }
}

/** Every kind of change, at every hour, on this trip. */
export function shake(pack: TripPack, times: number) {
  const first = pack.days[0]?.date as string
  const length = pack.days.length

  it('comes back as it was when nothing is changed', () => {
    for (let n = 0; n < length; n += 2)
      for (const hm of ['02:00', '09:00', '14:30', '21:40']) {
        const t = open(pack, istToMs(addDays(first, n), hm))
        const { c, th } = table(t)
        const s = sew(t, c, th, pull(th, []), { stamp: STAMP })
        const plan = buildPlan(s.pack, s.ops)
        expect(moments(s.pack, plan, { now: t.now, done: new Set() }).map(word)).toEqual(t.line.map(word))
        expect(s.pack.days).toEqual(pack.days)
        expect([...plan.states].sort()).toEqual([...t.plan.states].sort())
        expect(s.pack.cuts.length).toBe(pack.cuts.length)
      }
  })

  it('calls the town "here" where he stands, also on a short stop between two rides', () => {
    const wrong: string[] = []
    for (let now = istToMs(addDays(first, 1), '00:30'); now < istToMs(addDays(first, length - 1), '00:00'); now += 47 * 60_000) {
      const t = open(pack, now)
      const rides = t.line.filter((m) => m.leg && m.option && !m.guess)
      const last = rides.filter((m) => m.start <= now).at(-1)
      if (!last?.leg || !last.option || last.end > now) continue
      const stands = landing(last.leg, last.option)
      const here = table(t).th.halts.find((h) => h.when === 'here')
      if (stands.lat == null || stands.lng == null || !here) continue
      const off = km({ lat: stands.lat, lng: stands.lng }, here)
      if (off > 60) wrong.push(`${new Date(now).toISOString()}: he is in ${stands.name}, the map says ${here.town}`)
    }
    expect(wrong).toEqual([])
  })

  it('holds after any changes at any hour', { timeout: 60_000 }, () => {
    const r = dice(7)
    const bad: string[] = []
    let went = 0
    for (let k = 0; k < times; k++) {
      const now = istToMs(first, '00:30') + Math.floor(r() * (length - 1) * 24 * 60) * 60_000
      const t = open(pack, now)
      const { c, th } = table(t)
      // A third of the rides to come are booked.
      const tie = r() < 0.5
      const knots: Knot[] = tie
        ? c.ways.flatMap((w, i) => {
            const [a, b, x] = [c.parts[i - 1], c.parts[i], w.legs[0]]
            return a && b?.halt.when === 'next' && x?.leg && r() < 0.33
              ? [{ id: x.leg.id, say: x.leg.id, from: a.halt.key, to: b.halt.key, date: a.halt.dep }]
              : []
          })
        : []
      th.knots = knots
      const keys = th.halts.map((h) => h.key)
      const changes: Change[] = []
      for (let q = 1 + Math.floor(r() * 3); q > 0; q--) {
        const next = [...changes, someChange(r, keys)]
        if (!pull(th, next).cannot) changes.push(next.at(-1) as Change)
      }
      if (!changes.length) continue
      went++
      const laid = pull(th, changes)
      const say = `${k} ${new Date(now + 19_800_000).toISOString().slice(5, 16)} ${JSON.stringify(changes)}`
      try {
        const s = sew(t, c, th, laid, { stamp: STAMP, leaving: changes.some((x) => x.do === 'leave' && !x.when) })
        const f = faults(t, s, laid)
        const off = new Set(laid.broken.map((b) => b.knot.id))
        for (const k of knots) {
          const [was, is] = [pack, s.pack].map((p) => p.legs.find((l) => l.id === k.id)?.date)
          if (!off.has(k.id) && was !== is) f.push(`the ticket ${k.id} moved from ${was} to ${is}`)
        }
        if (f.length) bad.push(`${say}\n   ${[...new Set(f)].slice(0, 4).join('\n   ')}`)
      } catch (e) {
        bad.push(`${say}\n   throws ${(e as Error).stack?.split('\n').slice(0, 3).join(' ')}`)
      }
    }
    expect(went).toBeGreaterThan(times / 2)
    expect(bad.length, `${bad.length} of ${went}\n${bad.slice(0, 14).join('\n')}`).toBe(0)
  })
}
