import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { listsFor } from '../../src/core/checklists'
import { istToMs } from '../../src/core/clock'
import { buildPlan, moments, stateAt } from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

const pack = fixture()
const plan = buildPlan(pack, [])

describe('a deadline inside the trip', () => {
  const p: TripPack = {
    ...pack,
    todo: [
      { id: 'early', title: 'Book the first train', why: '', on: '2026-12-29' },
      { id: 'mid', title: 'Apply for the permit', why: '', on: '2027-01-02' },
      { id: 'undated', title: 'Pack', why: '' },
    ],
  }
  const ids = (date: string, time = '09:00') => {
    const l = listsFor(p, plan, istToMs(date, time), date)
    return { first: l[0]?.id, title: l.find((x) => x.id === 'todo')?.title, items: l.find((x) => x.id === 'todo')?.items.map((i) => i.id) }
  }
  it('shows everything before he leaves', () => expect(ids('2026-12-30').items).toEqual(['todo.early', 'todo.mid', 'todo.undated']))
  it('waits quietly until its day', () => {
    expect(ids('2027-01-01')).toMatchObject({ title: 'Do on the way', items: ['todo.mid'] })
    expect(ids('2027-01-01').first).not.toBe('todo')
  })
  it('comes first on its day, and is gone the day after', () => {
    expect(ids('2027-01-02')).toEqual({ first: 'todo', title: 'Do today', items: ['todo.mid'] })
    expect(ids('2027-01-03').items).toBeUndefined()
  })
})

const REAL = 'private/trip.json'
describe.skipIf(!existsSync(REAL))('which state he is in, on the real trip', () => {
  const real = existsSync(REAL) ? (JSON.parse(readFileSync(REAL, 'utf8')) as TripPack) : pack
  const line = moments(real, buildPlan(real, []))
  it('breakfast belongs to the place he eats it in, not to where the night train goes', () => {
    for (const [d, t, s] of [
      ['2026-12-31', '10:00', 'ZZ'],
      ['2027-01-09', '09:30', 'ZZ'],
      ['2027-01-09', '22:00', 'ZZ'],
      ['2027-01-12', '08:30', 'ZZ'],
      ['2027-01-12', '18:00', 'ZZ'],
      ['2027-01-13', '09:00', 'AS'],
      ['2027-01-13', '14:00', 'ZZ'],
      ['2027-01-25', '14:00', 'ZZ'],
      ['2027-01-28', '19:00', 'ZZ'],
    ] as const)
      expect(stateAt(line, istToMs(d, t)), `${d} ${t}`).toBe(s)
  })
  it('is known at every hour, and every state he counts is one he really stands in', () => {
    const seen = new Set<string>()
    for (let at = istToMs(real.startDate, '09:00'); at < istToMs('2027-01-28', '20:00'); at += 1800_000) {
      const s = stateAt(line, at)
      expect(s, new Date(at).toISOString()).toBeTruthy()
      seen.add(s!)
    }
    expect(real.days.flatMap((d) => d.states).filter((s) => !seen.has(s))).toEqual([])
  })
})
