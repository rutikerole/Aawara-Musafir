import { existsSync, readFileSync } from 'node:fs'
import { describe } from 'vitest'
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
describe.skipIf(!real)('saving a change to the real trip, and taking it back', () =>
  keepAll(
    real ?? fixture(),
    CASES.map(([a, b, c]) => [a, b, real ? c() : []]),
  ),
)
