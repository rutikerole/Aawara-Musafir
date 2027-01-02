import { describe, expect, it } from 'vitest'
import { bagName, bagOf } from '../../src/core/bag'
import { bookings, calendarFile } from '../../src/core/bookings'
import { listsFor } from '../../src/core/checklists'
import { addDays, istToMs, tripDay } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { readMoney } from '../../src/core/money'
import { buildPlan, dayAt, focusAt, isOver, moments, settle } from '../../src/core/planner'
import type { JourneyRow } from '../../src/core/shelf'
import { boarding, ticketId } from '../../src/core/tickets'
import { type Town, townOf } from '../../src/journey/atlas'
import { packOf } from '../../src/journey/pack'
import { type Stay, spread, write } from '../../src/journey/plan'
import { readPlan } from '../../src/journey/read'
import WISHES from '../data/requests.json'

const stay = (n: string, days: number): Stay => ({ town: townOf(n) as Town, onlyState: false, days })
const make = (list: [string, number][], o: Partial<JourneyRow> = {}): JourneyRow => ({
  id: 'x',
  title: 'South',
  from: 'Pune',
  back: true,
  createdAt: 0,
  updatedAt: 0,
  ...o,
  days: write(
    list.map(([n, d]) => stay(n, d)),
    '2027-02-03',
    townOf('Pune') as Town,
    { back: true, ...o },
  ),
})
const j = make([
  ['Panaji', 2],
  ['Hampi', 2],
  ['Kochi', 3],
])

describe('a journey he made himself, as a trip file', () => {
  const p = packOf(j)
  it('has a ride between all places, there and back, each with a name of its own', () => {
    expect(p.legs.map((l) => l.id)).toEqual(['r_pune_panaji', 'r_panaji_hampi', 'r_hampi_kochi', 'r_kochi_pune'])
    expect(p.days.map((d) => d.day)).toEqual(p.days.map((_, i) => i + 1))
    expect(p.legs.every((l) => l.date >= p.startDate && l.day >= 1 && l.day <= p.days.length)).toBe(true)
  })
  it('makes up no train, no hour and no price', () => {
    for (const l of p.legs)
      for (const o of [l.primary, ...l.planB]) {
        expect([o.number, o.dep, o.arr, o.fare, o.confidence]).toEqual([null, null, null, null, 'unverified'])
        expect(o.howToCheck).toBeTruthy()
      }
  })
  it('keeps the names of the rides when days move', () => {
    const later = { ...j, days: j.days.map((d) => ({ ...d, date: addDays(d.date, 3) })) }
    expect(packOf(later).legs.map((l) => l.id)).toEqual(p.legs.map((l) => l.id))
  })
  it('a ticket of it is found again, and says when it is for another day', () => {
    const leg = p.legs[1] as (typeof p.legs)[number]
    const t = {
      id: ticketId(leg.id, 0),
      legId: leg.id,
      title: '',
      date: leg.date,
      status: 'booked',
      pnr: '1',
      note: '',
      costInr: null,
      option: 0,
      files: [],
      updatedAt: 1,
    } as TicketRow
    const at = istToMs(p.startDate, '08:00')
    const of = (x: TicketRow) => bookings(p, buildPlan(p, []), [x], at).find((b) => b.leg.id === leg.id)
    expect(of(t)?.status).toBe('booked')
    expect(of({ ...t, date: addDays(leg.date, 1) })?.wrongDay).toBe(addDays(leg.date, 1))
  })
})

describe('every wish of the hundred, as a journey with all tools', () => {
  for (const w of WISHES as { id: string; text: string }[]) {
    const r = readPlan(w.text, '2026-12-31')
    if (!r.stops.length) continue
    it(w.id, () => {
      const from = r.from ?? null
      const row: JourneyRow = {
        id: w.id,
        title: w.id,
        from: from?.name ?? '',
        days: write(spread(r.stops, r.days ?? null), '2027-02-03', from, { ...(r.by ? { by: r.by } : {}), back: Boolean(r.back) }),
        createdAt: 0,
        updatedAt: 0,
        ...(r.by ? { by: r.by } : {}),
        ...(r.back ? { back: true } : {}),
      }
      const p = boarding(settle(packOf(row), []), [])
      expect(new Set(p.legs.map((l) => l.id)).size).toBe(p.legs.length)
      const plan = buildPlan(p, [])
      expect(plan.days.map((d) => d.date)).toEqual(row.days.map((d) => d.date))
      // Before it, on its first morning, in the middle, in the last night, and after.
      for (const at of [
        istToMs('2027-01-20', '10:00'),
        ...[0, Math.floor(row.days.length / 2), row.days.length - 1].map((i) => istToMs(row.days[i]?.date as string, '07:30')),
        istToMs(addDays(row.days.at(-1)?.date as string, 3), '12:00'),
      ]) {
        const line = moments(p, plan, { now: at, done: new Set() })
        expect(line.every((m) => Number.isFinite(m.start) && Number.isFinite(m.end))).toBe(true)
        focusAt(line, at, new Set())
        dayAt(plan, at)
        isOver(plan, line, at, new Set())
        const b = bookings(p, plan, [], at)
        expect(b.map((x) => x.leg.id)).toEqual(p.legs.map((l) => l.id))
        expect(listsFor(p, plan, at, row.days[0]?.date as string).length).toBeGreaterThan(0)
        const m = readMoney([], p.budget.totalInr, p.days.length, tripDay(at, p.startDate), at)
        expect(Number.isFinite(m.perDayLeft)).toBe(true)
        expect(calendarFile(p, plan, [], at)).toContain('END:VCALENDAR')
      }
    })
  }
})

describe('the box of a journey', () => {
  it('is known by the address, and the big trip has none', () => {
    expect(bagOf('/j/abc-12345')).toBe('abc-12345')
    expect(bagOf('/j/abc-12345/tickets/r_a_b')).toBe('abc-12345')
    expect(bagOf('/record/abc-12345/GA')).toBe('abc-12345')
    for (const p of ['/', '/go', '/j', '/tickets', '/record/trip', '/record/all', '/record/trip/GA', '/journal/2027-01-01'])
      expect(bagOf(p)).toBe('')
    expect(bagName('')).toBe('aawara')
    expect(bagName('abc-12345')).toBe('aawara-own-abc-12345')
  })
})
