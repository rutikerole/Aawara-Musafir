import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildPlan, type Choice, choices, type Moment, moments, setOption, waysOn } from '../../src/core/planner'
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
        return breaksNext(m, first.option, first.later) && list.some((w) => !breaksNext(m, w.option, w.later))
      })
    expect(bad.map(([m, l]) => `${m.leg?.id}: ${l[0]?.o.name}`)).toEqual([])
  })
  it('something nobody has confirmed never stands before a sure way that is as good', () => {
    const bad: string[] = []
    for (const [m, list] of all)
      list.forEach((w, i) => {
        if (!(w.leaves === null && w.o.confidence === 'unverified')) return
        const sure = list.slice(i + 1).find((x) => x.leaves !== null && !x.breaks && !x.o.loses?.length)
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
