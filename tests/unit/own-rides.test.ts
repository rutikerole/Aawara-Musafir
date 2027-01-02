import { describe, expect, it } from 'vitest'
import { answer } from '../../src/ask/answer'
import { homeward } from '../../src/ask/fit'
import type { Picture } from '../../src/ask/types'
import { address } from '../../src/core/bag'
import { addDays, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { dayOfArriving, landsAt, sitsIn } from '../../src/core/rough'
import type { JourneyRow } from '../../src/core/shelf'
import { mergeTickets } from '../../src/core/tickets'
import { type Town, townOf } from '../../src/journey/atlas'
import { looseWay, packOf } from '../../src/journey/pack'
import { dayIndex, write } from '../../src/journey/plan'
import { holdSay, ridesOn } from '../../src/journey/rides'
import { type Setting, tripAt } from '../ask-trip'

/** What a tester who is afraid of losing things saw on the longest rides: no ticket, when it was needed most. */
const make = (back: boolean, o: Partial<JourneyRow> = {}): JourneyRow => ({
  id: 'x',
  title: 'Jaipur',
  from: 'Kochi',
  by: 'bus',
  createdAt: 0,
  updatedAt: 0,
  ...(back ? { back: true } : {}),
  ...o,
  days: write([{ town: townOf('Jaipur') as Town, onlyState: false, days: 3 }], '2027-03-05', townOf('Kochi') as Town, {
    back,
    by: 'bus',
    ...o,
  }),
})
const row = (o: Partial<TicketRow>): TicketRow => ({
  id: 'own-1',
  legId: 'own-1',
  option: 0,
  title: '',
  date: '',
  status: 'booked',
  pnr: 'ZX440011',
  note: '',
  costInr: null,
  files: ['f'],
  updatedAt: 1,
  ...o,
})
const ms = (when: string) => istToMs(when.slice(0, 10), when.slice(11))
const trip = (j: JourneyRow, when: string, tickets: TicketRow[] = [], o: Setting = {}) =>
  tripAt(packOf(j, tickets), ms(when), { tickets, ...o })
const ask = (q: string, t: ReturnType<typeof trip>) => {
  const r = answer(q, t)
  if (!('answer' in r)) throw new Error('a change, and no answer')
  return [r.answer.say, ...(r.answer.more ?? [])].join('\n')
}
const today = (j: JourneyRow, when: string, t: ReturnType<typeof trip>) => {
  const date = when.slice(0, 10)
  return ridesOn(j, t.bookings, Math.min(dayIndex(j.days, date), j.days.length - 1), date, sitsIn(t.bookings, t.now))
}

describe('a ticket he kept although the plan had no such ride', () => {
  const j = make(false)
  const last = j.days.at(-1)?.date as string
  // The first one is how it was saved before, with everything only in the words.
  const old = row({ title: 'SHT 12, Jaipur to Kochi', date: last, note: 'Leaves 15:00. Seat 4' })
  const now = row({ title: 'Jaipur to Kochi', date: last, boardAt: '15:00', way: { from: 'Jaipur', to: 'Kochi', mode: 'bus' } })
  it.each([
    ['from before', old],
    ['saved now', now],
  ])('is a ride of its day, on Today and in Ask: %s', (_, x) => {
    const when = `${last}T14:00`
    const t = trip(j, when, [x])
    const r = today(j, when, t)
    expect(r.today.map((b) => b.leg.id)).toEqual(['own-1'])
    expect(holdSay(r.today[0] as never, t.now)).toBe('Booked, ZX440011, leaves at 15:00.')
    for (const q of ['which bus do I take today', 'when is my next ride', 'show my ticket', 'when does my bus leave']) {
      expect(ask(q, t), q).not.toMatch(/No ride|No more rides|stay where you are/)
      expect(ask(q, t), q).toMatch(/15:00|ZX440011/)
    }
  })
  it('is there although he does not know where it goes, or the plan is over', () => {
    const t = trip(j, `${last}T14:00`, [row({ title: 'A ticket', date: last })])
    expect(ask('which bus do I take today', t)).toMatch(/You hold a ticket for today[\s\S]*ZX440011/)
    const next = addDays(last, 1)
    const late = trip(j, `${next}T09:00`, [{ ...now, date: next }])
    expect(late.phase).toBe('during')
    expect(ask('which bus do I take today', late)).toContain('15:00')
  })
  it('does not stand there twice when the plan has the same ride, and not at all once it is cancelled', () => {
    const k = make(true)
    const home = packOf(k).legs.at(-1)
    const x = { ...now, date: home?.date as string }
    expect(packOf(k, [x]).legs.filter((l) => l.to === 'Kochi')).toHaveLength(1)
    expect(packOf(k, [x]).legs.at(-1)).toMatchObject({ id: 'own-1', primary: { rough: { home: true } } })
    expect(packOf(k, [{ ...x, status: 'cancelled' }]).legs.at(-1)?.id).toBe(home?.id)
    expect(packOf(k, [x, row({ id: 't', legId: home?.id as string })]).legs.filter((l) => l.to === 'Kochi')).toHaveLength(2)
  })
  it('is the way home, if it goes from the last town to where he set off', () => {
    const f = (value: string) => ({ value, sure: true })
    const k = (from: string, to: string) => ({ mode: 'bus', from: f(from), to: f(to), date: f(last) }) as NonNullable<Picture['ticket']>
    expect(homeward(packOf(j), k('Jaipur', 'Kochi'))).toBe(true)
    expect(homeward(packOf(j), k('Jaipur', 'Pune'))).toBe(false)
    expect(homeward(packOf(j), k('Pune', 'Kochi'))).toBe(false)
    expect(homeward(packOf(make(true)), k('Jaipur', 'Kochi'))).toBe(false)
  })
  it('names only what its words say', () => {
    expect(looseWay(row({ title: 'A ticket', date: last }))).toBeUndefined()
    expect(looseWay(row({ title: 'Jaipur to Kochi', date: last }))).toEqual({ from: 'Jaipur', to: 'Kochi' })
  })
})

describe('a ride that takes longer than a day', () => {
  const j = make(false, { out: 'left' })
  const out = packOf(j).legs[0]?.id as string
  const held = (o: Partial<TicketRow> = {}) =>
    row({ id: `t-${out}-0`, legId: out, date: '2027-03-05', boardAt: '16:00', arrives: '2027-03-07T22:00', ...o })
  it('has him on board until the hour on the ticket, with the ticket on top', () => {
    for (const when of ['2027-03-06T08:00', '2027-03-07T08:00', '2027-03-07T21:30']) {
      const t = trip(j, when, [held()])
      expect(today(j, when, t).in?.leg.id, when).toBe(out)
      for (const q of ['when do I arrive in Jaipur', 'when does my bus arrive', 'kab pahunchunga'])
        expect(ask(q, t), `${when} ${q}`).toMatch(/22:00[\s\S]*ticket/)
      expect(ask('show my ticket', t)).toContain('ZX440011')
      expect(ask('where am I', t)).toContain('On the way to Jaipur')
      expect(ask('which bus do I take today', t)).not.toMatch(/No ride|stay where you are/)
    }
    const there = '2027-03-07T22:30'
    expect(today(j, there, trip(j, there, [held()])).in).toBeUndefined()
  })
  it('before it leaves he is still at home, and "now" is no answer', () => {
    const t = trip(j, '2027-03-05T10:00', [held()])
    expect(ask('when do I arrive in Jaipur', t)).toMatch(/22:00/)
    for (const q of ['where am I', 'what is next', 'what is the plan for today']) expect(ask(q, t), q).toMatch(/[Ii]n Kochi/)
  })
  it('without that hour goes by the guess, and calls it one', () => {
    const t = trip(j, '2027-03-06T08:00', [held({ arrives: '' })])
    expect(sitsIn(t.bookings, t.now)?.leg.id).toBe(out)
    expect(ask('when do I arrive in Jaipur', t)).toMatch(/guess from the map/)
    expect(ask('when do I arrive in Jaipur', t)).not.toMatch(/^Now/)
  })
  it('is over when he has seen something there', () => {
    const days = structuredClone(j.days)
    const s = days.flatMap((d) => d.stops).find((x) => x.town === 'Jaipur' && x.see.length)
    if (s?.see[0]) s.see[0].done = true
    const t = trip({ ...j, days }, '2027-03-06T08:00', [held({ arrives: '' })])
    expect(sitsIn(t.bookings, t.now)).toBeUndefined()
  })
  it('keeps the arrival when two records of the ticket become one, and trusts none that cannot be', () => {
    const { arrives: _, ...bare } = held({ updatedAt: 9 })
    expect(mergeTickets(held(), bare as TicketRow).arrives).toBe('2027-03-07T22:00')
    const leaves = ms('2027-03-05T16:00')
    expect(landsAt('2027-03-05T10:00', leaves)).toBeUndefined()
    expect(landsAt('2027-03-25T10:00', leaves)).toBeUndefined()
    expect(landsAt('soon', leaves)).toBeUndefined()
  })
  it('takes the day of arriving only if one day fits', () => {
    expect(dayOfArriving('2027-03-05', '16:00', '22:00', [23, 38])).toBe('2027-03-06')
    expect(dayOfArriving('2027-03-05', '20:00', '06:00', [9, 14])).toBe('2027-03-06')
    expect(dayOfArriving('2027-03-05', '16:00', '22:00', [20, 60])).toBeUndefined()
  })
})

describe('the night bus home', () => {
  const j = make(true)
  const pack = packOf(j)
  const home = pack.legs.at(-1)
  const end = j.days.at(-1)?.date as string
  const night = addDays(end, 1)
  const x = row({
    id: `t-${home?.id}-0`,
    legId: home?.id as string,
    date: home?.date as string,
    boardAt: '20:00',
    arrives: `${night}T10:00`,
  })
  it('is not home before it is there, also after the last day of the plan', () => {
    const t = trip(j, `${night}T05:00`, [x])
    expect(t.phase).toBe('during')
    expect(ask('where am I, when do I arrive', t)).not.toMatch(/At home|trip is over/)
    expect(ask('where am I', t)).toMatch(/On the way to Kochi[\s\S]*10:00/)
    expect(ask('show my ticket', t)).toContain('ZX440011')
    expect(today(j, `${night}T05:00`, t).in?.leg.id).toBe(home?.id)
    expect(trip(j, `${night}T11:00`, [x]).phase).toBe('after')
  })
})

it('addresses of the big trip stay as they are', () => {
  for (const to of ['/papers', '/plan/3', '/tickets']) expect(address(to)).toBe(to)
})
