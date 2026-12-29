import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildPlan, choices, isOver, landing, moments, type PlanOp, setDelay, setOption } from '../../src/core/planner'
import { dueList } from '../../src/core/todo'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** What a tired traveller found on the pages that come after a change. */
const HOUR = 3600_000
const REAL = 'private/trip.json'
const trips: [string, TripPack][] = [['made-up', fixture()]]
if (existsSync(REAL)) trips.push(['real', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
const none: ReadonlySet<string> = new Set()

describe.each(trips)('after a change, on the %s trip', (_, pack) => {
  const line = (ops: PlanOp[]) => moments(pack, buildPlan(pack, ops))
  const base = line([])
  const legs = base.filter((m) => m.leg)

  it('the first step out of the station waits for a train that is two hours late', () => {
    let seen = 0
    for (const m of legs) {
      const step = base[base.indexOf(m) + 1]
      if (!m.leg || !step || step.leg || step.item.ride || step.item.kind !== 'move' || step.start > m.end + 2 * HOUR) continue
      const after = line(setDelay([], m.leg.id, 120, 'way'))
      const ride = after.find((x) => x.leg?.id === m.leg?.id)
      const again = after.find((x) => x.key === step.key)
      const next = after.find((x) => x.leg && x.n > (ride?.n ?? 0))
      // The next journey may leave before he could take that step. Then it is gone, and that is right.
      if (!again) {
        expect(next && next.start <= (ride?.end ?? 0) + HOUR, `${m.leg.id}: "${step.item.text}" is lost`).toBeTruthy()
        continue
      }
      seen++
      expect(again.start, `${m.leg.id}: "${step.item.text}"`).toBeGreaterThanOrEqual(ride?.end ?? 0)
    }
    if (pack.legs.length > 40) expect(seen).toBeGreaterThan(0)
  })

  it('nobody is told to lie down and wash when the next train leaves within the hour', () => {
    for (const m of legs)
      m.leg?.planB.forEach((_, i) => {
        const after = line(setOption([], m.leg?.id ?? '', i + 1))
        for (const x of after) {
          if (!x.item.text.startsWith('You are there.')) continue
          const next = after.find((y) => y.leg && y.start >= x.start)
          if (next && next.date === x.date) expect(next.start - x.start, `${m.leg?.id} ${i + 1}`).toBeGreaterThan(HOUR)
        }
      })
  })

  it('a spare ticket is not on the list any more once he sits in the first train', () => {
    const spares = pack.todo.flatMap((x) =>
      (x.parts ?? []).flatMap((p) => (p.leg && p.option && x.parts?.length === 1 ? [{ id: x.id, leg: p.leg }] : [])),
    )
    const plan = buildPlan(pack, [])
    const have = { checks: none, tickets: [], beds: new Set<number>() }
    for (const s of spares) {
      const m = legs.find((x) => x.leg?.id === s.leg)
      if (!m) continue
      expect(dueList(pack, plan, m.start - 2 * HOUR, have).some((d) => d.id === s.id)).toBe(true)
      expect(dueList(pack, plan, m.start + 20 * 60_000, have).some((d) => d.id === s.id)).toBe(false)
    }
  })

  it('a ticket he holds comes first, unless it costs a state', () => {
    let seen = 0
    for (const m of legs) {
      if (!m.leg) continue
      const at = m.start + 12 * 60_000
      const plain = choices(pack, [], m, at, { option: 0, later: 0 })
      for (const w of plain.filter((x) => x.later === 0 && !x.o.loses?.length)) {
        const [first] = choices(pack, [], m, at, { option: 0, later: 0 }, { holds: new Set([w.option]) })
        expect(first?.option, `${m.leg.id} ${w.o.name}`).toBe(w.option)
        expect(first?.held).toBe(true)
        seen++
      }
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('a train that was full never stands before one with seats that is as good', () => {
    for (const m of legs) {
      if (!m.leg) continue
      const list = choices(pack, [], m, m.start + 12 * 60_000, { option: 0, later: 0 })
      list.forEach((w, i) => {
        if (!w.o.full) return
        const better = list.slice(i + 1).find((x) => !x.o.full && !x.weak && !x.breaks && !x.o.loses?.length)
        expect(better?.o.name, `${m.leg?.id}: ${w.o.name}`).toBeUndefined()
      })
    }
  })

  it('home is home: an hour after the last landing the road is over, a day early or not', () => {
    const last = legs.reduce((a, b) => (b.n > a.n ? b : a))
    if (!last.leg || !last.option) return
    expect(landing(last.leg, last.option)).toBeTruthy()
    const plan = buildPlan(pack, [])
    expect(isOver(plan, base, last.end - HOUR, none)).toBe(false)
    expect(isOver(plan, base, last.end + 25 * HOUR, none)).toBe(true)
  })
})
