import { describe, expect, it } from 'vitest'
import { fits, moveFor, nightsOf } from '../../src/ask/fit'
import { join } from '../../src/ask/join'
import { answerOf, factsOf, questionOf } from '../../src/ask/online'
import type { Field, OnlineAnswer, Picture } from '../../src/ask/types'
import { bookings } from '../../src/core/bookings'
import { istToMs } from '../../src/core/clock'
import { buildPlan, moments } from '../../src/core/planner'
import { at, OWN, RICH, tripAt } from '../ask-trip'
import { fixture } from '../fixture'

const pack = fixture()
const plan = buildPlan(pack, [])
const now = istToMs('2027-01-04', '11:20')
const list = bookings(pack, plan, [], now)
const t = {
  pack,
  plan,
  line: moments(pack, plan, { now, done: new Set() }),
  done: new Set(),
  ops: [],
  now,
  today: '2027-01-04',
  bookings: list,
} as never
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

describe('where he is, said to a stranger', () => {
  const facts = (pack: typeof RICH, when: string) => factsOf(tripAt(pack, at(pack, when)))
  it('names the town, and never the title of a day', () => {
    for (const pack of [RICH, OWN])
      for (const d of [2, 3, 5]) {
        const all = facts(pack, `d${d} 10:00`).join('\n')
        // In a journey of his own the title of a day is its town.
        if (pack === RICH) for (const x of pack.days) expect(all).not.toContain(x.title)
      }
    const town = RICH.legs.find((l) => l.day === 4)?.to as string
    // In the morning of the fifth day he is where the ride of the fourth has brought him.
    expect(facts(RICH, 'd5 08:00')[0]).toMatch(new RegExp(`^Today, .*in or near ${town}\\.$`))
    expect(facts(OWN, 'd2 10:00')[0]).toMatch(/in or near (?:Panaji|Pune)\.$/)
  })
  it('does not put him where he sleeps tonight while he still waits for the train', () => {
    expect(facts(RICH, 'd5 11:00')[0]).toContain(`in or near ${RICH.legs.find((l) => l.day === 5)?.from}.`)
  })
  it('says where he is going while he rides', () => {
    expect(facts(RICH, 'd5 16:00')[0]).toMatch(new RegExp(`on the way to ${RICH.legs.find((l) => l.day === 5)?.to}`))
  })
})

describe('two readings of one ticket', () => {
  const phone: Picture = {
    kind: 'ticket',
    kindSure: 0.9,
    text: ['a line'],
    ticket: { mode: 'train', number: f('90007'), pnr: f('8524163970'), seat: f('S4 23'), dep: f('14:00'), from: f('Twn 7', false) },
  }
  const net: Picture = {
    kind: 'ticket',
    kindSure: 0.95,
    text: [],
    ticket: { mode: 'train', number: f('90007'), seat: f('S4 23'), dep: f('14:10'), from: f('Town 7'), arr: f('20:00') },
  }
  it('keeps what the phone read for certain and what he typed, fills gaps, and says where they differ', () => {
    const { pic, differ } = join(phone, net, { seat: f('S4 24') })
    expect(pic.ticket).toMatchObject({
      pnr: { value: '8524163970', sure: true },
      seat: { value: 'S4 24' },
      dep: { value: '14:00' },
      arr: { value: '20:00' },
      from: { value: 'Town 7', sure: false },
    })
    expect(differ.join('\n')).toMatch(/S4 23[\s\S]*14:10|14:10[\s\S]*S4 23/)
    expect(pic.text).toEqual(['a line'])
  })
  it('does not bring back what he has emptied', () => {
    expect(join(phone, null, { pnr: undefined }).pic.ticket?.pnr).toBeUndefined()
  })
  it('keeps the kind he named, and the kind the phone was sure of', () => {
    const bill: Picture = { kind: 'bill', kindSure: 0.9, text: [], bill: { tag: 'Food', total: f(90) } }
    expect(join(phone, bill).pic).toMatchObject({ kind: 'ticket', ticket: { pnr: { value: '8524163970' } } })
    expect(join({ kind: 'other', kindSure: 0.2, text: ['x'] }, net).pic).toMatchObject({
      kind: 'ticket',
      ticket: { arr: { value: '20:00' } },
    })
  })
  it('keeps a dish it was sure of and adds the ones it missed', () => {
    const menu = (...items: { name: string; price: number; sure: boolean }[]): Picture => ({
      kind: 'menu',
      kindSure: 0.9,
      text: [],
      menu: { items },
    })
    const { pic, differ } = join(
      menu({ name: 'Idli', price: 30, sure: true }, { name: 'D0sa', price: 6, sure: false }),
      menu({ name: 'Idli', price: 80, sure: true }, { name: 'Dosa', price: 60, sure: true }),
    )
    expect(pic.menu?.items.map((i) => [i.name, i.price])).toEqual([
      ['Idli', 30],
      ['Dosa', 60],
    ])
    expect(differ.join()).toContain('80')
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
  it('shows a page without https as a source too, with its time', () => {
    const a = answerOf(back({ sources: [{ title: 'Fort', url: 'http://example.org/fort' }] }), t)
    expect(a.from).toEqual([{ kind: 'web', what: 'Fort', url: 'http://example.org/fort', at: now }])
  })
  it('never calls anything from outside "your plan"', () => {
    for (const known of [true, false])
      for (const sources of [[], [{ title: 'x', url: 'ftp://example.org' }]])
        expect(answerOf(back({ known, sources }), t).from.some((x) => x.kind === 'phone')).toBe(false)
  })
})
