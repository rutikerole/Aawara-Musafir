import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { apart, buildPlan, type Choice, choices, type Moment, moments, setOption, waysOn } from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

const HOUR = 3600_000
const REAL = 'private/trip.json'
const trips: [string, TripPack][] = [['made-up', fixture()]]
if (existsSync(REAL)) trips.push(['real', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])

describe.each(trips)('the ways out after a missed journey, on the %s trip', (_, pack) => {
  const legs = moments(pack, buildPlan(pack, [])).filter((m): m is Moment & { leg: NonNullable<Moment['leg']> } => Boolean(m.leg))
  const breaksNext = (m: Moment, option: number, later: number) => {
    const line = moments(pack, buildPlan(pack, setOption([], m.leg?.id ?? '', option, later)))
    return line.some((x) => x.cannot && x.leg?.id !== m.leg?.id && x.start > m.start - 12 * HOUR && x.start < m.start + 96 * HOUR)
  }
  const all: [Moment, Choice[]][] = legs.map((m) => [m, choices(pack, [], m, m.start + 12 * 60_000, { option: 0, later: 0 })])

  it('the first one keeps the trip whole whenever any of them does', () => {
    const bad = all
      .filter(([, list]) => list.length > 1)
      .filter(([m, list]) => {
        const first = list[0] as Choice
        // A train without one free berth is a hope and does not count. A way that names the ride that catches up does.
        return breaksNext(m, first.option, first.later) && !first.mend && list.some((w) => !w.o.full && !breaksNext(m, w.option, w.later))
      })
    expect(bad.map(([m, l]) => `${m.leg?.id}: ${l[0]?.o.name}`)).toEqual([])
  })
  it('a train without a free berth never stands before a way that has one and keeps the trip whole', () => {
    for (const [m, list] of all) {
      const full = list.findIndex((w) => w.o.full)
      const whole = list.findIndex((w) => !w.o.full && (!w.breaks || w.mend) && !w.o.loses?.length)
      if (full >= 0 && whole >= 0) expect(whole, m.leg?.id).toBeLessThan(full)
    }
  })
  it('the ride that catches up really does: with both changes nothing else is lost', () => {
    let seen = 0
    for (const [m, list] of all)
      for (const w of list) {
        if (!w.mend || !w.breaks?.leg) continue
        seen++
        const ops = setOption(setOption([], m.leg?.id ?? '', w.option, w.later), w.breaks.leg.id, w.mend.option, w.mend.later)
        const lost = moments(pack, buildPlan(pack, ops)).filter((x) => x.cannot && x.leg?.id !== m.leg?.id && x.start < m.start + 96 * HOUR)
        expect(
          lost.map((x) => x.leg?.id),
          `${m.leg?.id} ${w.o.name}`,
        ).toEqual([])
        expect(w.mend.leaves ?? 0).toBeGreaterThan(w.arrives ?? 0)
      }
    if (pack !== trips[0]?.[1]) expect(seen).toBeGreaterThan(0)
  })
  it('something nobody has confirmed never stands before a sure way that is as good', () => {
    const bad: string[] = []
    for (const [m, list] of all)
      list.forEach((w, i) => {
        if (!(w.leaves === null && w.o.confidence === 'unverified')) return
        // A train from a station in another town is not as good: the cab to get there is no surer than this one.
        const far = (x: (typeof list)[number]) => Boolean(x.o.reach) && apart(m.leg?.primary.from, x.o.from)
        const sure = list.slice(i + 1).find((x) => x.leaves !== null && !x.breaks && !x.o.full && !x.o.loses?.length && !far(x))
        if (sure) bad.push(`${m.leg?.id}: ${w.o.name} before ${sure.o.name}`)
      })
    expect(bad).toEqual([])
  })
  it('no way is lost, and each one says which journey it costs', () => {
    for (const [m, list] of all) {
      expect(list.length).toBe(waysOn(pack, m.leg as never, m.date, m.start + 12 * 60_000, { option: 0, later: 0 }).length)
      for (const w of list) expect(Boolean(w.breaks), `${m.leg?.id} ${w.o.name}`).toBe(breaksNext(m, w.option, w.later))
    }
  })
})
