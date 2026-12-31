import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type BookingView, bookings } from '../../src/core/bookings'
import { listsFor } from '../../src/core/checklists'
import { addDays, istDate, istTime, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { dueSay, glance, nextToBook } from '../../src/core/glance'
import {
  buildPlan,
  focusAt,
  lostTrack,
  moments,
  nightAt,
  nightDate,
  type PlanOp,
  secondPart,
  setOption,
  waysOn,
} from '../../src/core/planner'
import { dueList, type Have } from '../../src/core/todo'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

const REAL = 'private/trip.json'
const HOUR = 3600_000
const made = fixture()
const have = (x: Partial<Have> = {}): Have => ({ checks: new Set(), tickets: [], beds: new Set(), ...x })

describe('what he must do himself', () => {
  const p: TripPack = {
    ...made,
    todo: [
      { id: 'undated', title: 'Pack', why: '' },
      { id: 'late', title: 'Book the first train', why: '', by: '2026-12-29T08:00', until: '2026-12-31T14:00' },
      { id: 'soon', title: 'Apply for the permit', why: '', by: '2026-12-30T18:00', mark: 'the office closes' },
      { id: 'far', title: 'Book a room', why: '', by: '2027-01-02T10:00' },
    ],
  }
  it('asks for no bed in a town he reaches by night bus in the morning', () => {
    const q = structuredClone(made)
    const day = q.days.find((d) => d.timeline.some((t) => t.legId) && d.stay && !/berth/i.test(d.stay.area))!
    const leg = q.legs.find((l) => l.id === day.timeline.filter((t) => t.legId).at(-1)?.legId)!
    leg.primary.arrDayOffset = 0
    leg.planB = [
      { ...leg.primary, number: null, mode: 'bus', name: 'Night bus', dep: '23:30', arr: '06:00', arrDayOffset: 1 },
      { ...leg.primary, number: null, mode: 'bus', name: 'Late bus', dep: '18:00', arr: '00:30', arrDayOffset: 1 },
    ]
    q.todo = [{ id: 'beds', title: 'Book a bed', why: '', parts: [{ day: day.day, text: 'the bed' }] }]
    const parts = (option: number) => {
      const ops: PlanOp[] = option ? setOption([], leg.id, option) : []
      return dueList(q, buildPlan(q, ops), istToMs(day.date, '08:00'), have()).flatMap((d) => d.parts.map((x) => x.text))
    }
    expect(parts(0)).toEqual(['the bed'])
    expect(parts(1)).toEqual([])
    // Half past midnight is no breakfast. That night still needs a bed.
    expect(parts(2)).toEqual(['the bed'])
  })
  const plan = buildPlan(p, [])
  const ids = (date: string, time: string, h = have()) => dueList(p, plan, istToMs(date, time), h).map((d) => d.id)

  it('puts what is late and still useful first, then by the hour, and what has no hour last', () =>
    expect(ids('2026-12-30', '09:00')).toEqual(['late', 'soon', 'far', 'undated']))
  it('what has been late for days never hides what is due in the next hour', () => {
    const q: TripPack = {
      ...made,
      todo: [
        { id: 'old', title: 'Book a far train', why: '', by: '2026-12-30T09:00', until: '2027-01-20T20:00' },
        { id: 'tonight', title: 'Buy the ticket for the early train', why: '', by: '2027-01-01T21:00', mark: 'before you sleep' },
      ],
    }
    const say = (date: string, time: string) => dueList(q, buildPlan(q, []), istToMs(date, time), have()).map((d) => d.id)
    expect(say('2027-01-01', '20:40')).toEqual(['tonight', 'old'])
    expect(say('2026-12-30', '20:40')).toEqual(['old', 'tonight'])
  })
  it('a morning of bookings keeps its order: a note is not a deadline, and ten minutes late is not late', () => {
    const q: TripPack = {
      ...made,
      todo: [
        { id: 'first', title: 'Book the first train', why: '', by: '2026-12-30T09:30', until: '2026-12-31T14:00', mark: 'seats are going' },
        { id: 'second', title: 'Book the night train', why: '', by: '2026-12-30T10:15' },
        { id: 'third', title: 'Book another', why: '', by: '2026-12-30T10:30', mark: '4 berths left' },
        { id: 'office', title: 'Apply', why: '', by: '2026-12-30T15:00', until: '2027-01-14T18:00', mark: 'the office closes' },
      ],
    }
    const list = (time: string) => dueList(q, buildPlan(q, []), istToMs('2026-12-30', time), have())
    const say = (time: string) => list(time).map((d) => d.id)
    expect(say('08:30')).toEqual(['first', 'second', 'third', 'office'])
    expect(say('10:20')).toEqual(['first', 'second', 'third', 'office'])
    expect(say('13:00')).toEqual(['first', 'second', 'third', 'office'])
    // The one hour that somebody else set does jump the queue.
    expect(say('14:20')).toEqual(['office', 'first', 'second', 'third'])
    const at = istToMs('2026-12-30', '08:30')
    expect(list('08:30').map((d) => dueSay(d, at))).toEqual([
      'Today, about 09:30.',
      'Today, about 10:15.',
      'Today, about 10:30.',
      'Today by 15:00, in 6 h 30 min.',
    ])
  })
  it('several things late at once stand by the hour they were meant for, however they were written down', () => {
    const q: TripPack = {
      ...made,
      todo: [
        { id: 'third', title: 'Book a bed', why: '', by: '2026-12-30T12:00', until: '2027-01-14T18:00' },
        { id: 'first', title: 'Book the train', why: '', by: '2026-12-30T10:00', until: '2027-01-14T18:00' },
        { id: 'second', title: 'Ring the office', why: '', by: '2026-12-30T11:00', until: '2027-01-14T18:00' },
      ],
    }
    const say = (time: string) => dueList(q, buildPlan(q, []), istToMs('2026-12-30', time), have()).map((d) => d.id)
    expect(say('09:00')).toEqual(['first', 'second', 'third'])
    expect(say('14:00')).toEqual(['first', 'second', 'third'])
  })
  it('stays until he ticks it, however late it is', () => {
    expect(ids('2027-01-20', '09:00')).toEqual(expect.arrayContaining(['soon', 'far', 'undated']))
    expect(ids('2027-01-20', '09:00', have({ checks: new Set(['todo.soon']) }))).not.toContain('soon')
  })
  it('says when it was due, and never hides that it is late', () => {
    const at = istToMs('2027-01-01', '09:00')
    const d = dueList(p, plan, at, have()).find((x) => x.id === 'soon')
    expect(d).toMatchObject({ late: true, past: false })
    expect(d && dueSay(d, at)).toMatch(/^Late: was due .*18:00\.$/)
  })
  it('calls an hour a deadline only when somebody else set it', () => {
    const at = istToMs('2026-12-30', '09:00')
    const say = Object.fromEntries(dueList(p, plan, at, have()).map((d) => [d.id, dueSay(d, at)]))
    expect(say.soon).toBe('Today by 18:00, in 9 h.')
    expect(say.far).toMatch(/, about 10:00\.$/)
    expect(say.undated).toBe('No fixed hour.')
  })
  it('what helps nobody any more is marked as past and goes to the end', () => {
    const l = dueList(p, plan, istToMs('2027-01-01', '09:00'), have())
    expect(l.at(-1)).toMatchObject({ id: 'late', past: true })
  })
  it('has no second copy among the packing lists', () =>
    expect(listsFor(p, plan, istToMs('2026-12-30', '12:00'), '2026-12-30').map((l) => l.id)).not.toContain('todo'))
})

describe('a to-do that hangs on a journey', () => {
  const leg = made.legs[1] as TripPack['legs'][number]
  const p: TripPack = {
    ...made,
    todo: [{ id: 'seat', title: 'Book it, {d2}', why: '', by: '2027-01-01T10:00', day: 2, parts: [{ text: 'x', leg: leg.id }] }],
  }
  const at = istToMs('2026-12-30', '09:00')
  it('ticks itself when the ticket is saved as booked, not when it is waitlisted', () => {
    const t = (status: string) => [{ key: 1, legId: leg.id, option: 0, status, files: [], updated: 0 } as unknown as TicketRow]
    const plan = buildPlan(p, [])
    expect(dueList(p, plan, at, have({ tickets: t('waitlisted') }))).toHaveLength(1)
    expect(dueList(p, plan, at, have({ tickets: t('booked') }))).toHaveLength(0)
  })
  it('moves its deadline and its date when the plan moves by a day', () => {
    const a = dueList(p, buildPlan(p, []), at, have())[0]
    const ops: PlanOp[] = [{ kind: 'lost', id: 'x', beforeDay: 2, reason: 'late' }]
    const moved = buildPlan(p, ops)
    const was = made.days.find((d) => d.day === 2)?.date as string
    const now = moved.days.flatMap((d) => (d.type === 'trip' && d.src.day === 2 ? [d.date] : []))[0]
    // Guards the test itself: if the plan did not move, the rest would prove nothing.
    expect(now).toBe(addDays(was, 1))
    const b = dueList(p, moved, at, have())[0]
    expect((b?.due ?? 0) - (a?.due ?? 0)).toBe(24 * HOUR)
    expect(b?.title).not.toBe(a?.title)
  })
})

const packs: [string, TripPack][] = [['the made-up trip', made]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
for (const [name, pack] of packs)
  describe(`the three answers on ${name}`, () => {
    const read = (ops: PlanOp[], t: number) => {
      const plan = buildPlan(pack, ops)
      const line = moments(pack, plan)
      const done = new Set<string>()
      const focus = focusAt(line, t, done)
      const night = nightAt(pack, plan, line, t, done)
      const dues = dueList(pack, plan, t, have())
      return {
        line,
        focus,
        night,
        dues,
        g: glance({ pack, line, now: t, done, focus, night, dues, bookings: bookings(pack, plan, [], t), beds: new Map() }),
      }
    }
    it('asks for nothing any more once the last journey has landed, and not a minute earlier', () => {
      const { line } = read([], istToMs(pack.startDate, '12:00'))
      const land = Math.max(...line.filter((m) => m.leg).map((m) => m.end))
      const [before, after] = [read([], land - 60_000).g, read([], land + 60_000).g]
      expect(before.over).toBe(false)
      expect(after.over).toBe(true)
      expect(after.todo).toBeUndefined()
      expect(after.ride.big).toBe('You are home')
      // Nothing of this before the trip, when he is at home too.
      expect(read([], istToMs(addDays(pack.startDate, -1), '12:00')).g.over).toBe(false)
    })
    const faults = (ops: PlanOp[], t: number) => {
      const { line, focus, night, dues, g } = read(ops, t)
      const bad: string[] = []
      const rows = [g.ride, g.sleep, g.book, ...(g.todo ? [g.todo] : [])]
      for (const r of rows) {
        if (!r.big.trim() || !r.small.trim()) bad.push('an empty answer')
        if (/undefined|null|NaN|Invalid/.test(r.big + r.small)) bad.push(`"${r.big} / ${r.small}"`)
      }
      if (g.leg && g.leg.start <= t) bad.push('the next ride has left')
      if (g.leg?.cannot) bad.push('the next ride cannot be caught')
      // Between two trains of one journey, the second train is the next ride: its hour, and the place it leaves from.
      const part = secondPart(line, t)
      if (part && (!focus.stuck || part.m.n < focus.stuck.n)) {
        if (part.m.option?.onward?.dep && !g.ride.big.includes(istTime(part.leaves))) bad.push('the second train has no time')
        if (!g.ride.small.includes(part.from)) bad.push('the second train has no place')
      } else if (g.leg && !g.leg.guess && !g.ride.big.includes(istTime(g.leg.start))) bad.push('the next ride has no time')
      // Nobody boards somewhere he is not: with a clash before it, that ride is not the answer.
      if (focus.stuck && g.leg && g.leg.n > focus.stuck.n) bad.push('a ride behind a clash')
      if (g.ticket && g.ticket.departs <= t) bad.push('books what has left')
      if (lostTrack(focus, t) && !/where you are/.test(g.sleep.small)) bad.push('guesses a bed while lost')
      if (night?.kind === 'ride' && !g.sleep.big.startsWith('On the ')) bad.push('a bed on a night train')
      if (nightDate(t) < pack.startDate && g.sleep.big !== 'Your own bed') bad.push('not at home before the trip')
      if ((dues.some((d) => !d.past) && !g.over) !== Boolean(g.todo)) bad.push('the to-do line and the list disagree')
      return bad.map((b) => `${istDate(t).slice(5)} ${istTime(t)} ${b}`)
    }
    // Every half hour of the whole trip, in four parts, so that a busy machine can finish each of them in time.
    const first = istToMs(addDays(pack.startDate, -2), '00:00')
    const steps = (istToMs(buildPlan(pack, []).finish, '23:30') - first) / (HOUR / 2) + 1
    it.each([0, 1, 2, 3])('are there and are true at every half hour, from two days before to the way home, part %i of 4', (part) => {
      const bad: string[] = []
      let n = 0
      for (let k = Math.floor((steps * part) / 4); k < Math.floor((steps * (part + 1)) / 4); k++, n++)
        bad.push(...faults([], first + (k * HOUR) / 2))
      expect(n).toBeGreaterThan(steps / 4 - 2)
      expect(bad).toEqual([])
    })
    it('stay true after any journey is missed and any way out is taken', () => {
      const bad: string[] = []
      let n = 0
      for (const m of moments(pack, buildPlan(pack, []))) {
        if (!m.leg) continue
        const after = m.start + 10 * 60_000
        for (const w of waysOn(pack, m.leg, m.date, after, { option: 0, later: 0 })) {
          n++
          const ops = setOption([], m.leg.id, w.option, w.later)
          for (const h of [0, 3, 8, 14, 24, 40]) for (const f of faults(ops, after + h * HOUR)) bad.push(`${m.leg.id} ${w.o.name}: ${f}`)
        }
      }
      expect(n).toBeGreaterThan(0)
      expect(bad.slice(0, 12)).toEqual([])
    })
  })

it('a seat for tomorrow that is on sale comes before a window that opens later, but not while that one is opening', () => {
  const at = istToMs('2027-01-04', '17:00')
  const H = 3600_000
  const seat = (id: string, departs: number, opens: number | null) =>
    ({ leg: { id }, option: { book: { rule: 'tatkal-ac' } }, status: 'to-book', departs, opens }) as unknown as BookingView
  const all = [seat('later', at + 37 * H, at + 17 * H), seat('tomorrow', at + 20.5 * H, at - 7 * H), seat('far', at + 90 * H, null)]
  const first = (now: number) => nextToBook(all, now)?.b.leg.id
  expect(first(at)).toBe('tomorrow')
  expect(first(at + 16.8 * H)).toBe('later')
  expect(first(at + 17.1 * H)).toBe('later')
  expect(first(at + 17.6 * H)).toBe('tomorrow')
  expect(first(at + 18.6 * H)).toBe('tomorrow')
})
