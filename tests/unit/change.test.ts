import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import { alarmFor, glance } from '../../src/core/glance'
import {
  apart,
  buildPlan,
  focusAt,
  moments,
  nightAt,
  type PlanOp,
  repairs,
  secondWays,
  setDelay,
  setOption,
  setSecond,
  stateAt,
  throughTo,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

const HOUR = 3600_000
const REAL = 'private/trip.json'
const trips: [string, TripPack][] = [['made-up', fixture()]]
if (existsSync(REAL)) trips.push(['real', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])

describe.each(trips)('a journey with a second train, on the %s trip', (_, pack) => {
  const all = pack.legs.flatMap((leg) => leg.planB.flatMap((o, i) => (o.onward?.dep && !leg.cutId ? [{ leg, o, option: i + 1 }] : [])))
  it('has some to look at', () => expect(all.length).toBeGreaterThan(0))
  it.each(all.map((x) => [`${x.leg.id} ${x.o.name}`, x] as const))(
    '%s: until it leaves, the second one is what comes next',
    (_, { leg, option }) => {
      const plan = buildPlan(pack, setOption([], leg.id, option))
      const line = moments(pack, plan)
      const m = line.find((x) => x.leg?.id === leg.id)
      if (!m?.change?.leaves || m.cannot) return
      const { at, leaves } = m.change
      const see = (now: number) => {
        const focus = focusAt(line, now, new Set())
        const night = nightAt(pack, plan, line, now)
        return glance({
          pack,
          line,
          now,
          done: new Set(),
          focus,
          night,
          bookings: bookings(pack, plan, [], now),
          beds: new Map(),
          dues: [],
        })
      }
      // On the first train, on the platform, in the night, and ten minutes before it goes.
      for (const now of [m.start + 5 * 60_000, at + 5 * 60_000, (at + leaves) / 2, leaves - 10 * 60_000]) {
        const g = see(now)
        expect(g.ride.big, new Date(now).toISOString()).toContain(istTime(leaves))
        expect(g.ride.small, 'the building it leaves from').toContain(m.change.from ?? m.change.spot.name)
        // On the first train it is still the old state, in the town of the change that town's own, never yet the next one.
        expect(stateAt(line, now), 'he has not reached the next state yet').toBe((now >= at && m.option?.via) || stateAt(line, m.start - 1))
      }
      expect(see(leaves - 10 * 60_000).ride.tone).toBe('now')
      expect(see(leaves + HOUR / 2).ride.big).not.toContain(istTime(leaves))
      // A night in the middle: a bed there, and an hour to get up.
      if (leaves - at > 8 * HOUR) {
        const night = nightAt(pack, plan, line, at + HOUR)
        expect(night?.kind).toBe('bed')
        expect(apart(night?.kind === 'bed' ? night.spot : undefined, m.change.spot), 'the bed is in the town of the change').toBe(false)
        if (Number(istTime(leaves).slice(0, 2)) < 10) expect(see(at + HOUR).sleep.small).toContain(istTime(leaves - HOUR))
      }
    },
  )
})

describe.each(trips)('the second train is missed, on the %s trip', (_, pack) => {
  const all = pack.legs.flatMap((leg) => leg.planB.flatMap((o, i) => (o.onward?.dep && !leg.cutId ? [{ leg, o, option: i + 1 }] : [])))
  it.each(all.map((x) => [`${x.leg.id} ${x.o.name}`, x] as const))(
    '%s: only what leaves from there, and the plan counts with it',
    (_, { leg, option }) => {
      const ops = setOption([], leg.id, option)
      const plan = buildPlan(pack, ops)
      const m = moments(pack, plan).find((x) => x.leg?.id === leg.id)
      if (!m?.change?.leaves || m.cannot) return
      const late = m.change.leaves + 10 * 60_000
      const list = secondWays(pack, m, late)
      expect(list.length, 'at least the same one a day later').toBeGreaterThan(0)
      for (const w of list) {
        expect(w.leaves).toBeGreaterThan(late)
        expect(w.arrives).toBeGreaterThan(w.leaves)
        const { leaves: _l, arrives: _a, note: _n, ...on } = w
        const next = setSecond(ops, plan, leg.id, on)
        const line = moments(pack, buildPlan(pack, next))
        const again = line.find((x) => x.leg?.id === leg.id)
        // Where nobody publishes the hour of the first one there is no start to compare.
        if (!m.guess) expect(again?.start, 'the first train stays as it was').toBe(m.start)
        expect(again?.change?.leaves).toBe(w.leaves)
        expect(again?.end).toBe(w.arrives)
        const now = whereAt(line, late)
        expect(now.spot?.name, 'he is still in the town of the change').toBe(m.change.spot.name)
        // Whatever cannot be caught after it is said, never hidden.
        const after = line.find((x) => x.leg && x.n > (again?.n ?? 0))
        if (after && after.start < w.arrives && after.option?.dep) expect(after.cannot).toBeTruthy()
        expect(buildPlan(pack, setOption(next, leg.id, 0)).seconds[leg.id], 'gone with the way it belonged to').toBeUndefined()
      }
    },
  )
  it('a first train that is very late says that the second one is gone', () => {
    for (const { leg, option } of all) {
      const ops = setOption([], leg.id, option)
      const m = moments(pack, buildPlan(pack, ops)).find((x) => x.leg?.id === leg.id)
      if (!m?.change?.leaves || m.cannot) continue
      const mins = Math.ceil((m.change.leaves - m.change.at) / 60_000)
      const seen = (n: number) =>
        moments(pack, buildPlan(pack, setDelay(ops, leg.id, n, 'way'))).find((x) => x.leg?.id === leg.id)?.change?.gone ?? false
      expect(seen(mins + 5), leg.id).toBe(true)
      if (mins > 60) expect(seen(mins - 30), leg.id).toBe(false)
    }
  })
})

describe.each(trips)('no page sends him past his stop, on the %s trip', (_, pack) => {
  it('"do not get down" is only said to whoever goes on in the same train', () => {
    const plans: PlanOp[][] = [[], ...pack.cuts.map((c) => [{ kind: 'cut', id: c.id, cutId: c.id } as PlanOp])]
    // Ill at four in the morning of any day, and every plan he can choose then.
    for (const d of pack.days)
      for (const r of repairs(pack, [], { lostDays: 1, reason: 'ill', at: istToMs(d.date, '04:30') })) plans.push(r.ops)
    for (const ops of plans) {
      const line = moments(pack, buildPlan(pack, ops))
      for (const m of line) {
        if (m.leg || !/do not get down/i.test(m.item.text)) continue
        const ride = line.filter((x) => x.leg && x.n < m.n).at(-1)
        expect(Boolean(ride?.on) || line.some((x) => x.on === ride), `${JSON.stringify(ops)} ${m.item.text}`).toBe(true)
      }
      // The alarm on board rings before the train is there, whatever a page once said.
      for (const m of line) {
        if (!m.leg || m.cannot || m.guess || m.change) continue
        const stop = throughTo(m).end
        if (stop - m.start < 5 * HOUR) continue
        const rings = istToMs(istDate(stop), alarmFor(line, m, stop))
        expect((rings > stop ? rings - 24 * HOUR : rings) - m.start, `${m.leg.id} ${JSON.stringify(ops)}`).toBeGreaterThan(0)
        expect(stop - (rings > stop ? rings - 24 * HOUR : rings), `${m.leg.id}: rings too early ${JSON.stringify(ops)}`).toBeLessThan(
          4 * HOUR,
        )
      }
    }
  })
})
