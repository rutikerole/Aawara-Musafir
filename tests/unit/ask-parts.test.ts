import { describe, expect, it } from 'vitest'
import { fits, moveFor, nightsOf } from '../../src/ask/fit'
import { answerOf, factsOf, questionOf } from '../../src/ask/online'
import type { Field, OnlineAnswer, Picture } from '../../src/ask/types'
import { bookings } from '../../src/core/bookings'
import { istToMs } from '../../src/core/clock'
import { buildPlan } from '../../src/core/planner'
import { fixture } from '../fixture'

const pack = fixture()
const plan = buildPlan(pack, [])
const now = istToMs('2027-01-04', '11:20')
const list = bookings(pack, plan, [], now)
const t = { pack, plan, ops: [], now, today: '2027-01-04', bookings: list } as never
const f = <T>(value: T, sure = true): Field<T> => ({ value, sure })
const of = (n: number) => list.find((b) => b.leg.id === `T${n}`) as (typeof list)[number]
type Ticket = NonNullable<Picture['ticket']>

describe('which ride a ticket is for', () => {
  it('finds it by its number and its day, and nothing has to move', () => {
    const [a] = fits(list, { mode: 'train', number: f('90007'), date: f(of(7).date) } as Ticket, now)
    expect([a?.b.leg.id, a?.option, a?.off]).toEqual(['T7', 0, 0])
    expect(moveFor(a as never)).toEqual([])
  })
  it('knows the other rides of the plan too', () => {
    const [a] = fits(list, { mode: 'bus', from: f('Town 7'), to: f('Town 8'), date: f(of(7).date) } as Ticket, now)
    expect([a?.b.leg.id, a?.b.leg.planB[(a?.option ?? 0) - 1]?.mode]).toEqual(['T7', 'bus'])
  })
  it('asks for a longer stay when the ticket is for a later day', () => {
    const [a] = fits(list, { mode: 'train', number: f('90007'), date: f('2027-01-08') } as Ticket, now)
    expect(a?.off).toBe(2)
    expect(moveFor(a as never)).toEqual([{ do: 'stay', place: 'Town 7', by: 2 }])
  })
  it('does not guess: another train between other towns is not in the plan', () => {
    expect(fits(list, { mode: 'train', number: f('12345'), from: f('Nagpur'), to: f('Bhopal') } as Ticket, now)).toEqual([])
    expect(fits(list, { mode: 'train', from: f('Town 7') } as Ticket, now)).toEqual([])
    expect(fits(list, { mode: 'flight', from: f('Town 7'), to: f('Town 8'), date: f(of(7).date) } as Ticket, now)).toEqual([])
  })
  it('does not put a ticket on a ride that is long over', () => {
    expect(fits(list, { mode: 'train', number: f('90002'), date: f(of(2).date) } as Ticket, now)).toEqual([])
  })
  it('gives a room to every night it is booked for, and to no other', () => {
    const nights = nightsOf({ in: f('2027-01-06'), out: f('2027-01-08') } as never, plan.days as never)
    expect(nights.map((n) => n.date)).toEqual(['2027-01-06', '2027-01-07'])
    expect(nightsOf({ in: f('2027-03-06'), out: f('2027-03-08') } as never, plan.days as never)).toEqual([])
  })
})

describe('what leaves the phone', () => {
  it('names towns, trains and days, and nothing that belongs to a person', () => {
    const facts = factsOf(t).join('\n')
    expect(facts).toContain('90005')
    expect(facts.length).toBeLessThan(2500)
    expect(facts).not.toMatch(/pnr|hotel|@|\b\d{10}\b/i)
  })
  it('blacks out what he types by mistake', () => {
    const q = questionOf('is PNR 8524163970 confirmed, my number is 9812345670 and aadhaar 2345 6789 0124', t)
    expect(q.q).not.toMatch(/8524163970|9812345670|6789/)
  })
})

describe('what comes back', () => {
  const back = (over: Partial<OnlineAnswer>): OnlineAnswer =>
    ({ say: 'Yes.', known: true, sources: [], at: now, act: null, ...over }) as OnlineAnswer
  it('can only suggest a change, which our own rules read', () => {
    const a = answerOf(back({ act: { do: 'change', say: 'stay one more day' } as never }), t)
    expect(a.acts[0]?.act).toMatchObject({ do: 'change', change: [{ do: 'stay', by: 1 }] })
    expect(answerOf(back({ act: { do: 'change', say: 'hello there' } as never }), t).acts).toEqual([])
  })
  it('says so when it does not know, and shows no address that is not safe', () => {
    const a = answerOf(back({ known: false, sources: [{ title: 'x', url: 'javascript:alert(1)' }] as never }), t)
    expect(a.sure).toBe(false)
    expect(a.from).toEqual([{ kind: 'none' }])
  })
})
