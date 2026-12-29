import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import {
  buildPlan,
  focusAt,
  legsInHand,
  moments,
  optionOf,
  type PlanOp,
  problemsIn,
  repairs,
  setDelay,
  setOption,
  waysOn,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

const none = new Set<string>()
const pack = fixture()
const leg = (id: string) => pack.legs.find((l) => l.id === id)!
const lineOf = (ops: PlanOp[], p: TripPack = pack) => moments(p, buildPlan(p, ops))

describe('the train has just left without him', () => {
  // T3 leaves on Saturday 2 January at 14:00 and arrives at 20:00. It runs on Saturdays only.
  const at = istToMs('2027-01-02', '14:20')
  it('"it broke" is about the train he missed, not about tomorrow', () => {
    for (const t of ['14:02', '14:20', '15:00', '19:30']) {
      const h = legsInHand(lineOf([]), istToMs('2027-01-02', t), none)
      expect(h.gone?.leg?.id, t).toBe('T3')
      expect(h.next?.leg?.id, t).toBe('T4')
    }
    expect(legsInHand(lineOf([]), istToMs('2027-01-02', '13:30'), none).next?.leg?.id).toBe('T3')
  })
  it('only offers what still leaves, and never a train that does not run that day', () => {
    const w = waysOn(pack, leg('T3'), '2027-01-02', at, { option: 0, later: 0 })
    expect(w.map((x) => [x.o.name, x.later])).toEqual([
      ['Night bus 3', 0],
      ['Night bus 3', 1],
    ])
    expect(w.every((x) => x.leaves === null || x.leaves > at)).toBe(true)
  })
  it('taking the night bus replaces the evening he no longer has', () => {
    const line = lineOf(setOption([], 'T3', 1))
    const f = focusAt(line, istToMs('2027-01-02', '23:00'), none)
    expect(f.current?.item.text).toBe('Night bus 3 to Town 4.')
    expect(line.some((m) => m.day.day === 3 && m.item.kind === 'sleep')).toBe(false)
    expect(f.stuck).toBeUndefined()
  })
})

describe('the train is late', () => {
  it('a small delay moves the arrival and nothing else', () => {
    const m = lineOf(setDelay([], 'T3', 60, 'way')).find((x) => x.leg?.id === 'T3')!
    expect([istTime(m.start), istTime(m.end)]).toEqual(['14:00', '21:00'])
    const s = lineOf(setDelay([], 'T3', 60, 'start')).find((x) => x.leg?.id === 'T3')!
    expect([istTime(s.start), istTime(s.end)]).toEqual(['15:00', '21:00'])
  })
  it('a big delay breaks the next connection, says so, and shows what still goes', () => {
    const ops = setDelay([], 'T3', 19 * 60, 'way')
    const plan = buildPlan(pack, ops)
    const f = focusAt(moments(pack, plan), istToMs('2027-01-03', '10:00'), none)
    expect(f.stuck?.leg?.id).toBe('T4')
    expect(f.current?.leg?.id).toBe('T3')
    expect(f.next).toBeUndefined()
    const p = problemsIn(pack, plan).find((x) => x.legId === 'T4')!
    expect(p.text).toMatch(/reaches Town 4 at 15:00 on Sun 3 Jan.*leaves at 14:00.*cannot catch it/)
    expect(p.ways?.[0]?.o.name).toBe('Night bus 4')
    // taking the first way out mends it
    const mended = setOption(ops, 'T4', p.ways![0]!.option, p.ways![0]!.later)
    expect(focusAt(lineOf(mended), istToMs('2027-01-03', '16:00'), none).stuck).toBeUndefined()
  })
  it('he can say he got there another way, and the plan goes on', () => {
    const line = lineOf(setDelay([], 'T3', 19 * 60, 'way'))
    const key = line.find((m) => m.leg?.id === 'T4')!.key
    expect(focusAt(line, istToMs('2027-01-03', '15:30'), new Set([key])).stuck).toBeUndefined()
  })
})

describe('a day is lost because a train was missed', () => {
  const best = (missed: string, date: string, time: string) =>
    repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs(date, time), missed })
  it('the missed leg is still travelled, on the lost day, with something that runs', () => {
    for (const r of best('T3', '2027-01-02', '14:20')) {
      const m = moments(pack, r.plan).find((x) => x.leg?.id === 'T3')!
      expect(istDate(m.start), r.title).toBe('2027-01-03')
      expect(optionOf(m.leg!, r.plan).name, r.title).toBe('Night bus 3')
      expect(m.cannot, r.title).toBeUndefined()
      // and the next leg waits for it
      expect(moments(pack, r.plan).find((x) => x.day.day > 3 && x.leg)?.cannot, r.title).toBeUndefined()
    }
  })
  it('noticing after midnight changes nothing: the next day still moves', () => {
    const r = best('T4', '2027-01-04', '00:30')
    const slide = r.find((x) => x.id === 'slide')!
    const line = moments(pack, slide.plan)
    expect(istDate(line.find((x) => x.leg?.id === 'T4')!.start)).toBe('2027-01-04')
    expect(istDate(line.find((x) => x.leg?.id === 'T5')!.start)).toBe('2027-01-05')
  })
  it('falling ill in the evening, with nothing left to travel, moves no train', () => {
    const r = repairs(pack, [], { lostDays: 1, reason: 'ill', at: istToMs('2027-01-05', '21:00') })
    expect(r[0]!.ops.some((o) => o.kind === 'option')).toBe(false)
  })
})

it('a choice that already goes to the next town cancels the leg after it', () => {
  const p = fixture()
  p.legs[2]!.planB[0]!.covers = ['T4']
  const plan = buildPlan(p, setOption([], 'T3', 1))
  expect(moments(p, plan).some((m) => m.leg?.id === 'T4')).toBe(false)
  expect(moments(p, plan).some((m) => m.leg?.id === 'T5')).toBe(true)
})

// The real plan never enters the repository, so this runs only on the laptop that holds it.
const REAL = 'private/trip.json'
describe.skipIf(!existsSync(REAL))('the real trip, broken on purpose', () => {
  const real = existsSync(REAL) ? (JSON.parse(readFileSync(REAL, 'utf8')) as TripPack) : pack
  const main = moments(real, buildPlan(real, [])).filter((m) => m.leg)
  it('has no broken connection as written', () => {
    expect(main.filter((m) => m.cannot).map((m) => m.leg?.id)).toEqual([])
  })
  it('every missed leg is recognised two minutes and an hour later', () => {
    const line = moments(real, buildPlan(real, []))
    const wrong = main.flatMap((m, i) =>
      [2, 60].flatMap((min) => {
        const at = m.start + min * 60_000
        const next = main[i + 1]
        if (next && next.start <= at) return []
        const got = legsInHand(line, at, none).gone?.leg?.id
        return got === m.leg?.id ? [] : [`${m.leg?.id} +${min}: ${got}`]
      }),
    )
    expect(wrong).toEqual([])
  })
  it('missing any leg and losing a day never leaves the next train uncatchable without a way out', () => {
    const bad: string[] = []
    for (const m of main) {
      const rs = repairs(real, [], { lostDays: 1, reason: 'late', at: m.start + 20 * 60_000, missed: m.leg!.id })
      const top = rs[0]
      if (!top) continue
      for (const x of problemsIn(real, top.plan)) if (x.ways && !x.ways.length) bad.push(`${m.leg!.id}: ${x.text}`)
      const again = moments(real, top.plan).find((x) => x.leg?.id === m.leg!.id)
      if (again && again.start <= m.start) bad.push(`${m.leg!.id}: still on its old day`)
    }
    expect(bad).toEqual([])
  })
})
