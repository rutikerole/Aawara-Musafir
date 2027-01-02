import { describe, expect, it } from 'vitest'
import { goodFor } from '../../src/core/held'

describe('is this room good for that night?', () => {
  it.each([
    ['its own night', { date: '2027-02-03' }, '2027-02-03', true],
    ['the night after', { date: '2027-02-03' }, '2027-02-04', false],
    ['the night before', { date: '2027-02-03' }, '2027-02-02', false],
    ['they let him stay on', { date: '2027-02-03', until: '2027-02-04' }, '2027-02-04', true],
    ['one night too many', { date: '2027-02-03', until: '2027-02-04' }, '2027-02-05', false],
    ['an end before the beginning counts for nothing', { date: '2027-02-03', until: '2027-02-01' }, '2027-02-03', true],
  ] as const)('%s', (_, room, night, want) => expect(goodFor(room, night)).toBe(want))
  it('a room saved without a date is for the night the plan had then', () => {
    expect(goodFor({}, '2027-02-04', '2027-02-03')).toBe(false)
    expect(goodFor({}, '2027-02-03', '2027-02-03')).toBe(true)
  })
})
