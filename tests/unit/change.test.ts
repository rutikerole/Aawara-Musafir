import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { istTime } from '../../src/core/clock'
import { glance } from '../../src/core/glance'
import { apart, buildPlan, focusAt, moments, nightAt, setOption, stateAt } from '../../src/core/planner'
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
        expect(stateAt(line, now), 'he has not reached the next state yet').toBe(stateAt(line, m.start - 1))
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
