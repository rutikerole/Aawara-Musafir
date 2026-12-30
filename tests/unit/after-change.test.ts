import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istTime } from '../../src/core/clock'
import { glance, needsRoom, roomKey } from '../../src/core/glance'
import { buildPlan, choices, focusAt, isOver, landing, moments, nightAt, type PlanOp, setDelay, setOption } from '../../src/core/planner'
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

  it('a way that starts or ends at another station brings its own step to get there', () => {
    const km = (a: { lat?: number | null; lng?: number | null }, b: { lat?: number | null; lng?: number | null }) =>
      a.lat == null || b.lat == null
        ? 0
        : Math.hypot((a.lat - b.lat) * 110.6, ((a.lng ?? 0) - (b.lng ?? 0)) * 111.3 * Math.cos((a.lat * Math.PI) / 180))
    let to = 0
    let out = 0
    for (const m of legs)
      m.leg?.planB.forEach((o, i) => {
        const after = line(setOption([], m.leg?.id ?? '', i + 1))
        const ride = after.find((x) => x.leg?.id === m.leg?.id)
        if (!m.leg || !ride || ride.cannot || ride.guess || o.mode === 'cab') return
        const name = `${m.leg.id}, ${o.name}`
        const go = after.find((x) => x.key === `${ride.key}.to`)
        const d = km(m.leg.primary.from, o.from)
        // He never went to the airport of a flight he does not take. Already beside the other station, he needs no way there.
        const page = after.findLast((x) => !x.leg && x.n < ride.n && x.start < ride.start && x.item.lat != null && !x.item.anywhere)
        const beside = d > 3 && m.leg.primary.mode === 'flight' && !go && page && km(page.item, o.from) < 2.5
        if (beside) expect(/airport/i.test(page.item.place ?? ''), name).toBe(false)
        else if (d > 3 && d < 110) {
          to++
          expect(go?.item.text, name).toContain(o.from.name)
          expect(go?.end ?? 0, `${name}: there in time`).toBeLessThanOrEqual(ride.start)
        }
        const on = after.find((x) => x.key === `${ride.key}.out`)
        if (on) {
          out++
          expect(on.start, name).toBeGreaterThanOrEqual(ride.end)
          // Never towards a place he only sees after another ride.
          const next = after.find((x) => x.leg && x.n > ride.n)
          if (next) expect(on.start, name).toBeLessThan(next.start)
        }
      })
    if (pack.legs.length > 40) expect(Math.min(to, out)).toBeGreaterThan(5)
  })

  it('no step speaks of a train he no longer takes', () => {
    for (const m of legs)
      m.leg?.planB.forEach((_, i) => {
        const id = m.leg?.id ?? ''
        const plan = buildPlan(pack, setOption([], id, i + 1))
        const kept = new Set(
          pack.legs.flatMap((l) => ((plan.options[l.id] ?? 0) > 0 || plan.covered.has(l.id) ? [] : [l.primary.number])),
        ).add(m.leg?.planB[i]?.number)
        for (const x of moments(pack, plan))
          if (!x.leg && m.leg?.primary.number && !kept.has(m.leg.primary.number))
            expect(x.item.text, `${id} ${i + 1}`).not.toContain(m.leg.primary.number)
      })
  })

  it('every place in every way out has a point on the map', () => {
    for (const l of pack.legs)
      for (const o of [l.primary, ...l.planB])
        for (const p of [o.from, o.to]) if (pack.legs.length > 40) expect(p.lat, `${l.id}: ${p.name}`).not.toBeNull()
  })

  it('the alarm rings before the first step of the morning, and a room comes before "free"', () => {
    let rang = 0
    let rooms = 0
    for (const m of legs)
      m.leg?.planB.forEach((_, i) => {
        for (const later of [0, 1]) {
          const plan = buildPlan(pack, setOption([], m.leg?.id ?? '', i + 1, later))
          const after = moments(pack, plan)
          const at = m.start + 15 * 60_000
          const focus = focusAt(after, at, none)
          const night = nightAt(pack, plan, after, at, none)
          const g = glance({ pack, line: after, now: at, done: none, focus, night, bookings: [], beds: new Map(), dues: [] })
          const wake = g.sleep.small.match(/Alarm at (\d\d:\d\d)/)?.[1]
          if (night?.kind === 'bed' && wake) {
            rang++
            const first = after.find(
              (x) => (x.leg || x.item.kind === 'move') && x.start > at + 3 * HOUR && istTime(x.start) < '12:00' && x.start < at + 20 * HOUR,
            )
            if (first)
              expect(wake <= istTime(first.start), `${m.leg?.id} ${i + 1}: alarm ${wake}, ${istTime(first.start)} ${first.item.text}`).toBe(
                true,
              )
          }
          const room = needsRoom(night, at, none)
          if (room) {
            rooms++
            expect(needsRoom(night, at, new Set([roomKey(at)])), 'ticked').toBe('')
          }
        }
      })
    if (pack.legs.length > 40) expect(Math.min(rang, rooms)).toBeGreaterThan(3)
  })

  it('nobody is sent to look at a fort in the middle of the night', () => {
    for (const m of legs)
      for (const mins of [180, 360, 600]) {
        const after = line(setDelay([], m.leg?.id ?? '', mins, 'way'))
        for (const [i, x] of after.entries()) {
          const next = after[i + 1]
          const hour = Number(istTime(x.start).slice(0, 2))
          if (x.leg || x.item.kind !== 'move' || (hour < 19 && hour >= 5) || base.some((b) => b.key === x.key && b.start === x.start))
            continue
          // To his bed is always right.
          if (/to your bed/.test(x.item.text)) continue
          expect(next?.item.kind === 'see' && next.day === x.day && !next.leg, `${m.leg?.id} ${mins} late: ${x.item.text}`).toBe(false)
        }
      }
  })

  it('whoever comes in at night sleeps first, and still catches the next ride', () => {
    let slept = 0
    for (const m of legs)
      for (const mins of [180, 300, 480]) {
        const plan = buildPlan(pack, setDelay([], m.leg?.id ?? '', mins, 'way'))
        const after = moments(pack, plan)
        const ride = after.find((x) => x.leg?.id === m.leg?.id)
        const bed = after.find((x) => x.key === `${ride?.key}.sleep`)
        if (!ride || !bed) continue
        slept++
        const name = `${m.leg?.id}, ${mins} minutes late`
        expect(bed.end - bed.start, name).toBeGreaterThanOrEqual(110 * 60_000)
        const next = after.find((x) => x.leg && x.n > ride.n)
        if (next && !next.guess) expect(bed.end, name).toBeLessThan(next.start)
        // Nobody wakes him for a sight.
        const loud = after.filter(
          (x) => !x.leg && x !== bed && x.start > bed.start + 30 * 60_000 && x.start < bed.end && !/tatkal/i.test(x.item.text),
        )
        expect(
          loud.map((x) => x.item.text),
          name,
        ).toEqual([])
        // One night, one alarm.
        const at = bed.start + HOUR
        const g = glance({
          pack,
          line: after,
          now: at,
          done: none,
          focus: focusAt(after, at, none),
          night: nightAt(pack, plan, after, at, none),
          bookings: [],
          beds: new Map(),
          dues: [],
        })
        if (g.sleep.small.includes('Alarm')) expect(nightAt(pack, plan, after, at, none)?.kind, name).toBe('ride')
      }
    if (pack.legs.length > 40) expect(slept).toBeGreaterThan(10)
  })
})
