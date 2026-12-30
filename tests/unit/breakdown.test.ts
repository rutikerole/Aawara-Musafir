import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { istDate, istTime, istToMs, prettyDate } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { glance } from '../../src/core/glance'
import {
  arrival,
  buildPlan,
  choices,
  departure,
  focusAt,
  leaves,
  moments,
  nightAt,
  type PlanOp,
  secondPart,
  setOption,
} from '../../src/core/planner'
import { ticketId } from '../../src/core/tickets'
import { dueList } from '../../src/core/todo'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** What a tired critic found by missing trains: each of these could have cost a train, a flight or a day. */
const HOUR = 3600_000
const REAL = 'private/trip.json'
const trips: [string, TripPack][] = [['made-up', fixture()]]
if (existsSync(REAL)) trips.push(['real', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])

describe.each(trips)('after a breakdown, on the %s trip', (_, pack) => {
  const see = (ops: PlanOp[], now: number, tickets: TicketRow[] = []) => {
    const plan = buildPlan(pack, ops)
    const line = moments(pack, plan, { now, done: new Set() })
    const list = bookings(pack, plan, tickets, now)
    const focus = focusAt(line, now, new Set())
    const g = glance({
      pack,
      line,
      now,
      done: new Set(),
      focus,
      night: nightAt(pack, plan, line, now),
      bookings: list,
      beds: new Map(),
      dues: dueList(pack, plan, now, { checks: new Set(), tickets, beds: new Set() }),
    })
    return { plan, line, list, focus, g }
  }
  const base = moments(pack, buildPlan(pack, [])).filter((m) => m.leg)

  it('a ticket for the old day never counts for the new one', () => {
    let seen = 0
    for (const m of base) {
      const { leg } = m
      if (!leg || leg.primary.book.rule === 'on-the-spot' || leg.primary.paid || departure(leg.primary, m.date) === null) continue
      const day = leaves(leg.primary, m.date)
      const ticket: TicketRow = {
        id: ticketId(leg.id, 0),
        legId: leg.id,
        title: '',
        date: day,
        status: 'booked',
        pnr: '',
        note: '',
        costInr: null,
        option: 0,
        files: [],
        updatedAt: 1,
      }
      const of = (ops: PlanOp[]) => see(ops, m.start - 3 * HOUR, [ticket]).list.find((b) => b.leg.id === leg.id)
      expect(of([])?.status, leg.id).toBe('booked')
      const moved = of(setOption([], leg.id, 0, 1))
      expect(moved?.status, leg.id).toBe('to-book')
      expect(moved?.wrongDay, leg.id).toBe(day)
      seen++
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('the alarm for a second ride goes before the hour he has to be there', () => {
    for (const leg of pack.legs)
      leg.planB.forEach((o, i) => {
        if (!o.onward?.dep || leg.cutId) return
        const m = moments(pack, buildPlan(pack, setOption([], leg.id, i + 1))).find((x) => x.leg?.id === leg.id)
        if (!m?.change?.leaves || m.cannot) return
        const part = secondPart([m], m.change.at)
        if (!part) return
        expect(part.wake, `${leg.id} ${o.name}`).toBeLessThan(part.by)
        const fly = o.mode === 'flight' && /airport/i.test(part.spot.name)
        expect(part.leaves - part.by, `${leg.id} ${o.name}`).toBe(fly ? 2 * HOUR : HOUR / 2)
      })
  })

  it.each([0, 1, 2])('never asks him to book a seat from a town he cannot reach in time, part %i', (part) => {
    const bad: string[] = []
    for (const [i, m] of base.filter((x) => x.leg).entries()) {
      if (!m.leg || i % 3 !== part) continue
      const at = m.start + 12 * 60_000
      for (const c of choices(pack, [], m, at, { option: 0, later: 0 }).slice(0, 3))
        for (let t = at; t < at + 48 * HOUR; t += 2 * HOUR) {
          const { focus, g, line } = see(setOption([], m.leg.id, c.option, c.later), t)
          const stuck = focus.stuck
          const b = g.ticket
          if (!stuck?.leg || !stuck.cannot || !b) continue
          const mine = line.find((x) => x.leg?.id === b.leg.id)
          const all = [stuck.leg.primary, ...stuck.leg.planB]
          // The soonest anything at all could bring him to the next town.
          const soonest = Math.min(
            ...all.flatMap((o) =>
              [0, 1, 2].flatMap((n) => {
                const day = istDate(istToMs(stuck.date) + (n * 24 + 1) * HOUR)
                const go = departure(o, day)
                return go === null ? [t] : go > t ? [arrival(o, day) ?? go] : []
              }),
            ),
          )
          if (mine && mine.n > stuck.n && mine.start < soonest) bad.push(`${m.leg.id} ${c.o.name} ${istDate(t)} ${istTime(t)}: ${b.leg.id}`)
        }
    }
    expect(bad).toEqual([])
  })

  it('if every way breaks the next journey, the one that arrives first stands first', () => {
    for (const m of base) {
      const list = choices(pack, [], m, m.start + 12 * 60_000, { option: 0, later: 0 })
      const like = list.filter(
        (c) => c.breaks && !c.held && !c.weak && !c.o.full && !c.o.unsure && !c.o.loses?.length && c.arrives !== null,
      )
      for (let i = 1; i < like.length; i++) expect(like[i - 1]?.arrives, m.leg?.id).toBeLessThanOrEqual(like[i]?.arrives ?? 0)
    }
  })

  it('a to-do names the day of the plan as it is now, also in its link', () => {
    const day = base.find((m) => m.leg && m.day.day >= 4)
    if (!day) throw new Error('no journey')
    const now = day.start - 30 * HOUR
    const lost: PlanOp[] = [{ kind: 'lost', id: 'l', beforeDay: day.day.day, reason: 'rest' }]
    const plan = buildPlan(pack, lost)
    const old = dueList(pack, buildPlan(pack, []), now, { checks: new Set(), tickets: [], beds: new Set() })
    for (const d of dueList(pack, plan, now, { checks: new Set(), tickets: [], beds: new Set() })) {
      const was = old.find((x) => x.id === d.id)
      d.parts.forEach((p) => {
        const before = was?.parts.find((x) => x.key === p.key)?.date
        if (!before || !p.date || before === p.date || d.parts.length !== 1) return
        const [, dd, mon] = prettyDate(before).split(' ')
        const said = new RegExp(`\\b${dd} ${mon}\\b`)
        if (said.test(was?.title ?? '')) expect(d.title, d.id).not.toMatch(said)
        expect(d.url ?? '', d.id).not.toContain(`${before.slice(8)}-${mon}-`)
      })
    }
  })

  it('a time he typed in is the time the booking speaks of', () => {
    const m = base.find((x) => x.leg && x.option?.dep && x.option.book.rule !== 'on-the-spot')
    if (!m?.leg) throw new Error('no journey')
    const ops: PlanOp[] = [{ kind: 'option', id: `opt-${m.leg.id}`, legId: m.leg.id, option: 0, dep: '19:47', arr: '23:10' }]
    const b = see(ops, m.start - 48 * HOUR).list.find((x) => x.leg.id === m.leg?.id)
    expect(b && istTime(b.departs)).toBe('19:47')
    expect(b?.timed).toBe(true)
  })
})
