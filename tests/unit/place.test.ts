import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { istTime, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { readMoney } from '../../src/core/money'
import {
  apart,
  buildPlan,
  focusAt,
  landing,
  moments,
  type PlanOp,
  problemsIn,
  repairs,
  setDelay,
  setOption,
  waysOn,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture, town } from '../fixture'

const ticket = (legId: string, option = 0, date = '2027-01-04'): TicketRow => ({
  id: `t-${legId}-${option}`,
  legId,
  title: legId,
  date,
  status: 'booked',
  pnr: '1234567890',
  note: '',
  costInr: null,
  option,
  files: [],
  updatedAt: 1,
})
const change = (f: (p: TripPack) => void) => {
  const p = fixture()
  f(p)
  return p
}
const lineOf = (p: TripPack, ops: PlanOp[]) => moments(p, buildPlan(p, ops))
const leg = (p: TripPack, id: string) => p.legs.find((l) => l.id === id)!

describe('a way out that lands in another town', () => {
  const p = change((x) => {
    // The bus on day 3 goes to town 9 instead of town 4, and one bus on day 4 leaves from there.
    leg(x, 'T3').planB[0]!.to = town(9)
    leg(x, 'T4').planB.push({ ...leg(x, 'T4').planB[0]!, name: 'Bus from town 9', from: town(9) })
    x.days[3]!.timeline[1] = { ...x.days[3]!.timeline[1]!, ...town(4), at: '09:00' }
  })
  const line = lineOf(p, setOption([], 'T3', 1))
  it('drops the sights of the town he is not in', () => {
    expect(line.some((m) => m.day.day === 4 && m.item.text === 'Walk the old town')).toBe(false)
    expect(lineOf(p, []).some((m) => m.day.day === 4 && m.item.text === 'Walk the old town')).toBe(true)
  })
  it('says the next train leaves from another town, and offers only what leaves from where he is', () => {
    const m = line.find((x) => x.leg?.id === 'T4')!
    expect(m.cannot?.why).toBe('place')
    expect(m.cannot?.at.name).toBe('Town 9')
    const bad = problemsIn(p, buildPlan(p, setOption([], 'T3', 1))).find((x) => x.legId === 'T4' && x.ways)!
    expect(bad.text).toContain('another town')
    expect(new Set(bad.ways?.map((w) => w.o.name))).toEqual(new Set(['Bus from town 9']))
    expect(focusAt(line, istToMs('2027-01-03', '06:00'), new Set()).stuck?.leg?.id).toBe('T4')
  })
  it('does not offer that bus to someone who is where he should be', () => {
    expect(waysOn(p, leg(p, 'T4'), '2027-01-03', istToMs('2027-01-03', '15:00')).some((w) => w.o.name === 'Bus from town 9')).toBe(false)
  })
  it('a way that leads to a waiting train ends when that train can no longer be reached', () => {
    const p = fixture()
    const l = leg(p, 'T4')
    l.planB.push({
      ...structuredClone(l.primary),
      mode: 'cab',
      name: 'Cab to the junction',
      number: null,
      dep: null,
      arr: null,
      before: '12:00',
    })
    const has = (at: string) =>
      waysOn(p, l, '2027-01-03', istToMs('2027-01-03', at))
        .filter((w) => w.o.before)
        .map((w) => w.later)
    expect(has('11:00')).toEqual([0])
    expect(has('12:30')).toEqual([])
  })
})

describe('arriving late', () => {
  it('a permit check waits for him at the platform; a sight he slept through does not', () => {
    const p = change((x) => {
      x.days[3]!.timeline = [
        { at: '06:00', kind: 'admin', text: 'Show the permit', confidence: 'single', sourceIds: [], ...town(4) },
        { at: '06:30', kind: 'see', text: 'Sunrise', confidence: 'single', sourceIds: [], ...town(4) },
        { at: '07:00', kind: 'admin', text: 'Tatkal on the phone', confidence: 'single', sourceIds: [], ...town(4), anywhere: true },
        ...x.days[3]!.timeline.filter((t) => t.legId),
      ]
    })
    // T3's night bus should be there at 05:00 and comes at 09:00
    const line = lineOf(p, setDelay(setOption([], 'T3', 1), 'T3', 240, 'way')).filter((m) => m.day.day === 4)
    expect(line.map((m) => [istTime(m.start), m.item.text])).toEqual([
      ['07:00', 'Tatkal on the phone'],
      ['09:00', 'Show the permit'],
      ['14:00', 'Take the train'],
    ])
  })
  it('does not send him up a mountain road after the safe hour', () => {
    const p = change((x) => {
      const l = leg(x, 'T4')
      Object.assign(l.primary, { mode: 'shared-taxi', number: null, name: 'Shared jeep', dep: null, arr: null })
      l.latest = '12:30'
      l.planB = []
    })
    const late = (mins: number) => lineOf(p, setDelay(setOption([], 'T3', 1), 'T3', mins, 'way')).find((m) => m.leg?.id === 'T4')!
    expect(late(120).cannot).toBeUndefined()
    const m = late(600)
    expect(m.cannot?.why).toBe('dark')
    const ways = waysOn(p, leg(p, 'T4'), m.date, m.cannot!.arrives, undefined, { at: m.cannot!.at })
    expect(ways.map((w) => w.later)).toEqual([1])
  })
})

it('a berth is a rescue only while he is still in it', () => {
  const p = change((x) => {
    leg(x, 'T4').planB = [
      { ...leg(x, 'T4').primary, number: '90003', name: 'Stay in your berth', dep: '06:00', arr: '18:00', rescue: true },
    ]
  })
  const names = (aboard?: string) =>
    waysOn(p, leg(p, 'T4'), '2027-01-03', istToMs('2027-01-03', '14:20'), { option: 0, later: 0 }, { aboard })
      .filter((w) => !w.later)
      .map((w) => w.o.name)
  expect(names()).toEqual([])
  expect(names('90003')).toEqual(['Stay in your berth'])
})

describe('money that sits in tickets', () => {
  const p = fixture()
  it('a ticket for a dropped day is named, never hidden', () => {
    const [cut] = p.cuts
    const ops: PlanOp[] = [{ kind: 'cut', id: 'x', cutId: cut!.id }]
    const plan = buildPlan(p, ops)
    const t = ticket('T12', 0, p.legs.find((l) => l.id === 'T12')!.date)
    expect(bookings(p, plan, [t], 0).some((b) => b.leg.id === 'T12')).toBe(false)
    expect(problemsIn(p, plan, [t]).some((x) => x.text.includes('no longer need'))).toBe(true)
    const r = repairs(p, [], { lostDays: 1, reason: 'late', at: istToMs('2027-01-09', '12:00') }, [t]).find((x) => x.id === cut!.id)
    expect(r?.problems.some((x) => x.text.includes('no longer need'))).toBe(true)
  })
  it('the budget per day is never more than what is left', () => {
    const at = istToMs('2027-01-16', '12:00')
    const v = readMoney([{ at, amount: 120000, tag: 'Food', note: '', cash: true }] as never, 125000, 29, 17, at)
    expect(v.left).toBe(5000)
    expect(v.perDayLeft).toBe(Math.round(5000 / 12))
  })
})

const REAL = 'private/trip.json'
describe.skipIf(!existsSync(REAL))('every way out of the real trip', () => {
  const real = existsSync(REAL) ? (JSON.parse(readFileSync(REAL, 'utf8')) as TripPack) : fixture()
  const base = lineOf(real, [])
  it('an option called "next morning" or "night before" is filed on that day', () => {
    const wrong = real.legs.flatMap((l) =>
      l.planB
        .filter((o) => !o.onward)
        .filter((o) => {
          const off = o.depDayOffset ?? 0
          if (/(day|night) before/.test(o.name)) return off !== -1
          if (/next (morning|day)/.test(o.name)) return off < 1
          const d = o.name.match(/\b(\d{1,2}) Jan\b/)
          return d ? Number(d[1]) !== Number(l.date.slice(8)) + off : false
        })
        .map((o) => `${l.id} ${o.name} ${o.depDayOffset ?? 0} from ${l.date}`),
    )
    expect(wrong.join('\n')).toBe('')
  })
  it('nothing in the plan as written is in the wrong town', () => {
    expect(base.filter((m) => m.cannot)).toEqual([])
  })
  it('after any other choice, no step before the next journey is in a town he is not in', () => {
    const wrong: string[] = []
    const ends: string[] = []
    for (const m of base.filter((x) => x.leg))
      m.leg!.planB.forEach((o, i) => {
        const line = lineOf(real, setOption([], m.leg!.id, i + 1))
        const k = line.findIndex((x) => x.leg?.id === m.leg!.id)
        const here = landing(m.leg!, o)
        // From a journey that cannot be made the app stops and asks. What stands after it is not shown as true.
        const stop = Math.min(...line.filter((x) => x.cannot).map((x) => x.start))
        for (const x of line.slice(k + 1)) {
          if (x.leg) {
            if (x.cannot && !waysOn(real, x.leg, x.date, x.cannot.arrives + 1800_000, undefined, { at: x.cannot.at }).length)
              ends.push(`${m.leg!.id} by ${o.name}: nothing from ${here.name}`)
            break
          }
          if (x.start >= stop) break
          if (!x.item.anywhere && apart(here, x.item)) wrong.push(`${m.leg!.id} by ${o.name}: ${x.item.text}`)
        }
      })
    expect(wrong.join('\n')).toBe('')
    expect(ends.join('\n')).toBe('')
  })
})
