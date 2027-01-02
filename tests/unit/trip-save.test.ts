import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ontoRoad } from '../../src/core/carry'
import { addDays } from '../../src/core/clock'
import type { TripPack } from '../../src/core/types'
import type { Change } from '../../src/journey/route'
import { fixture } from '../fixture'
import { keepAll } from '../keep'

describe('saving a change to the sample trip, and taking it back', () =>
  keepAll(fixture(), [
    ['ill for a day', '2027-01-02T11:20', [{ do: 'stay', by: 1, why: 'ill' }]],
    ['two days of rest in the evening', '2027-01-05T21:30', [{ do: 'stay', by: 2, why: 'rest' }]],
    ['a town left out', '2027-01-02T11:20', [{ do: 'remove', place: '#hT8' }]],
    ['a new town', '2027-01-04T09:00', [{ do: 'add', place: 'Madurai', days: 2, after: '#hT6' }]],
    ['two towns change places', '2027-01-04T09:00', [{ do: 'trade', a: '#hT8', b: '#hT11' }]],
    ['home sooner', '2027-01-04T09:00', [{ do: 'end', by: -2 }]],
    ['off at once', '2027-01-04T07:10', [{ do: 'leave' }]],
  ]))

/** On the real trip the places are picked by their number, so that none is named here. */
const FILE = 'private/trip.json'
const real = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, 'utf8')) as TripPack) : null
const nth = (n: number) =>
  `#h${real?.legs.filter((l) => !l.cutId && real.days.some((d) => d.timeline.some((x) => x.legId === l.id)))[n]?.id}`
const CASES: [string, string, () => Change[]][] = [
  ['ill for a day', '2027-01-02T21:20', () => [{ do: 'stay', by: 1, why: 'ill' }]],
  ['rest on a day with a night train', '2027-01-06T12:00', () => [{ do: 'stay', by: 1, why: 'rest' }]],
  ['a new town', '2027-01-02T21:20', () => [{ do: 'add', place: 'Madurai', days: 2 }]],
  ['home sooner', '2027-01-08T20:00', () => [{ do: 'end', by: -3 }]],
  ['a place left out', '2027-01-02T21:20', () => [{ do: 'remove', place: nth(8) }]],
]
/** A ride of a shortcut that is the same train or flight as one on the road, and the town that the shortcut leaves out. */
const twins = (real?.legs ?? []).flatMap((x) => {
  if (!x.cutId || !x.primary.number) return []
  const i = (real?.legs ?? []).findIndex((l) => !l.cutId && l.primary.number === x.primary.number && l.from === x.from)
  const [before, twin] = [real?.legs[i - 1], real?.legs[i]]
  return before && twin ? [{ before, twin }] : []
})
const AROUND: [string, string, Change[], string[]][] = twins.map(({ before, twin }, i) => [
  `a shortcut that keeps the same ride, ${i + 1}`,
  `${addDays(before.date, -1)}T18:20`,
  [{ do: 'remove', place: `#h${before.id}` }],
  [before.id, twin.id],
])
describe.skipIf(!AROUND.length)('a ticket finds its ride again when a shortcut is taken back', () => keepAll(real ?? fixture(), AROUND))

it('a ticket on a shortcut nobody took belongs to the same ride on the road', () => {
  const pack = fixture()
  const road = pack.legs.find((l) => l.primary.number) as TripPack['legs'][number]
  pack.legs.push({ ...road, id: 'X', cutId: 'c12', date: addDays(road.date, 1) })
  const t = { id: 'X', legId: 'X', option: 0, date: road.date, pnr: '1' } as never
  expect(ontoRoad(pack, [], t)).toMatchObject({ legId: road.id, pnr: '1', date: road.date })
  expect(ontoRoad(pack, [{ kind: 'cut', id: 'a', cutId: 'c12' }], t)).toBe(t)
})

describe.skipIf(!real)('saving a change to the real trip, and taking it back', () =>
  keepAll(
    real ?? fixture(),
    CASES.map(([a, b, c]) => [a, b, real ? c() : []]),
  ),
)
