import { describe, expect, it } from 'vitest'
import { hop, hopWords, isOwn, ownPlace, sightsNear, type Town, townOf } from '../../src/journey/atlas'
import { threadOf } from '../../src/journey/change'
import { packOf } from '../../src/journey/pack'
import { asCalendar, asText, goHome, rideOf, write } from '../../src/journey/plan'
import { readPlan } from '../../src/journey/read'
import { pull } from '../../src/journey/route'

const t = (n: string) => townOf(n) as Town
describe('where no train goes', () => {
  it('goes by bus from one place in the hills to the next, unless he says so for this one ride', () => {
    expect(rideOf({ by: 'train' }, 'Manali', 'Kasol')).toBe('bus')
    expect(rideOf({ by: 'train', rides: { Kasol: 'train' } }, 'Manali', 'Kasol')).toBe('train')
    expect(rideOf({ by: 'train' }, 'Mumbai', 'Manali')).toBe('train')
    expect(rideOf({}, 'Pune', 'Mahabaleshwar')).toBe('bus')
    expect(rideOf({}, 'Pune', 'Mumbai')).toBeUndefined()
    expect(rideOf({}, 'Mumbai', 'Manali')).toBeUndefined()
    expect(rideOf({ by: 'car' }, 'Pune', 'Mahabaleshwar')).toBe('car')
    expect(rideOf({ by: 'train' }, 'Pune', 'Mumbai')).toBe('train')
  })
  it('says where it knows no station', () => {
    expect(hopWords(hop(t('Mumbai'), t('Manali'), 'train'))).toContain('I know no station in Manali')
    expect(hopWords(hop(t('Mumbai'), t('Pune'), 'train'))).not.toContain('station')
  })
  it('does not fly him to a town where it knows no airport without a word', () => {
    expect(hopWords(hop(t('Pune'), t('Mahabaleshwar'), 'flight'))).toContain('I know no airport in Mahabaleshwar')
    expect(hopWords(hop(t('Pune'), t('Delhi'), 'flight'))).not.toContain('airport in')
  })
  it('speaks of no flight to somebody who does not fly', () => {
    expect(hopWords(hop(t('Mumbai'), t('Manali')))).toContain('flight')
    expect(hopWords(hop(t('Mumbai'), t('Manali')), true)).not.toContain('flight')
    expect(hopWords(hop(t('Mumbai'), t('Manali'), 'train'))).not.toContain('flight')
  })
  it('offers no flight as another way either', () => {
    const days = goHome(write([{ town: t('Manali'), days: 2, onlyState: false }], '2027-02-12', t('Mumbai')), t('Mumbai'))
    const row = { id: 'x', title: 'x', from: 'Mumbai', days, createdAt: 1, updatedAt: 1 }
    const ways = (j: Parameters<typeof packOf>[0]) => packOf(j).legs.flatMap((l) => [l.primary, ...l.planB].map((o) => o.mode))
    expect(ways(row)).toContain('flight')
    expect(ways({ ...row, ground: true })).not.toContain('flight')
  })
  it('sends nobody over a pass to see something', () => {
    for (const n of ['Manali', 'Kasol', 'Gangtok', 'Tawang'])
      for (const s of sightsNear(t(n), 9)) expect(s.km, `${n}: ${s.name}`).toBeLessThanOrEqual(60)
  })
})
describe('what he writes for a new journey', () => {
  const words =
    'mumbai se manali aur kasol jana h 6-7 din 12 feb ko nikalna wapas mumbai bajet 15000 flite nahi chahiye train ya bus chalegi'
  it('takes the days, the budget and the no to flights from one messy sentence', () =>
    expect(readPlan(words, '2027-02-10')).toMatchObject({
      days: 7,
      budget: 15000,
      ground: true,
      back: true,
      start: '2027-02-12',
      by: null,
    }))
  it.each(['Mumbai to Manali, 6 days, no flights', 'without flight, Mumbai to Manali'])('%s', (x) =>
    expect(readPlan(x, '2027-02-10').ground).toBe(true),
  )
  it('a flight he wants is no such no', () => expect(readPlan('Mumbai to Manali by flight, 6 days', '2027-02-10').ground).toBeUndefined())
})
describe('a place only he knows', () => {
  const s = ownPlace(' sethan ', 'Manali')
  it('carries its town in its name, and is found again by it', () => {
    expect(s).toBe('Sethan (near Manali)')
    expect(isOwn(s)).toBe(true)
    expect(townOf(s)).toMatchObject({ name: s, code: 'HP', stn: '' })
    expect(townOf(s)).toBe(townOf(s))
    expect(ownPlace('Hamta', s)).toBe('Hamta (near Manali)')
  })
  it('and nobody pretends to know the way there, or what there is to see', () => {
    expect(hopWords(hop(t('Manali'), t(s), 'bus'))).toContain('I do not know how far')
    expect(sightsNear(t(s))).toEqual([])
  })
  it.each(['Atlantis', 'X (near Atlantis)', 'Udaipur (Tripura)'])('%s is no such place', (n) =>
    expect(isOwn(n) && Boolean(townOf(n))).toBe(false),
  )
})

describe('the first day, then the last one', () => {
  const days = write(
    [
      { town: t('Mahabaleshwar'), days: 2, onlyState: false },
      { town: t('Kolhapur'), days: 2, onlyState: false },
    ],
    '2027-02-06',
    t('Pune'),
  )
  const thread = threadOf({ from: 'Pune', days }, '2027-02-01')
  const end = (l: Parameters<typeof pull>[1]) => pull(thread, l).halts.at(-1)?.dep
  it('one tap is one day, whatever was changed before', () => {
    expect(end([])).toBe('2027-02-09')
    expect(end([{ do: 'start', by: 1 }])).toBe('2027-02-10')
    expect(
      end([
        { do: 'start', by: 1 },
        { do: 'end', by: 1 },
      ]),
    ).toBe('2027-02-11')
    expect(
      end([
        { do: 'start', by: 1 },
        { do: 'end', by: -1 },
      ]),
    ).toBe('2027-02-09')
  })
})

describe('the plan he sends to somebody', () => {
  const days = write([{ town: t('Manali'), days: 2, onlyState: false }], '2027-02-12', t('Mumbai'))
  const j = { id: 'x', title: 'Hills', from: 'Mumbai', days }
  it('does not count the days on the road as days in the place', () => {
    const on = days.filter((d) => d.stops.some((s) => s.on)).length
    expect(on).toBeGreaterThan(0)
    expect(asText(j)).toContain('On the way to Manali')
    const there = days[on]?.date.replaceAll('-', '')
    const cal = asCalendar(j, new Date('2031-01-01T00:00:00Z')).split('BEGIN:VEVENT')
    expect(cal).toHaveLength(3)
    expect(cal[1]).toContain('DTSTART;VALUE=DATE:20270212')
    expect(cal[1]).toContain(`DTEND;VALUE=DATE:${there}`)
    expect(cal[2]).toContain(`DTSTART;VALUE=DATE:${there}`)
  })
})
