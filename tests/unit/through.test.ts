import { expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { istTime, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { glance } from '../../src/core/glance'
import { buildPlan, focusAt, moments, nightAt, type PlanOp, staysOn, throughTo } from '../../src/core/planner'
import type { Leg, TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** One night train over two journeys: he stays in his berth past the big station. */
function through(): TripPack {
  const p = fixture()
  const [a, b] = [p.legs[4], p.legs[5]] as [Leg, Leg]
  Object.assign(a.primary, { number: '95555', dep: '21:00', arr: '05:50', arrDayOffset: 1, runs: 'daily' })
  Object.assign(b.primary, { number: '95555', dep: '06:00', arr: '11:55', runs: 'daily', paid: a.id })
  const step = { mins: 60, confidence: 'single' as const, sourceIds: ['t1'] }
  const [d, e] = [p.days[4], p.days[5]] as [TripPack['days'][number], TripPack['days'][number]]
  d.timeline = [
    { at: '09:00', kind: 'see', text: 'Walk the old town', ...step },
    { at: '21:00', kind: 'move', text: 'Take the train', legId: a.id, ...step, mins: 530 },
    { at: '21:30', kind: 'sleep', text: 'Sleep', ride: true, ...step },
  ]
  e.timeline = [
    { at: '06:00', kind: 'move', text: 'Stay in your berth', legId: b.id, ...step, mins: 355 },
    { at: '14:00', kind: 'see', text: 'Walk the old town', ...step },
    { at: '22:30', kind: 'sleep', text: 'Sleep', ...step },
  ]
  return p
}
const p = through()
const [A, B] = [p.legs[4], p.legs[5]] as [Leg, Leg]
const at = (now: number, ops: PlanOp[] = [], tickets: TicketRow[] = []) => {
  const plan = buildPlan(p, ops)
  const line = moments(p, plan)
  const books = bookings(p, plan, tickets, now)
  const focus = focusAt(line, now, new Set())
  const night = nightAt(p, plan, line, now)
  return {
    plan,
    line,
    books,
    view: glance({ pack: p, line, now, done: new Set(), focus, night, bookings: books, beds: new Map(), dues: [] }),
  }
}
const one = (line: ReturnType<typeof moments>, id: string) => {
  const m = line.find((x) => x.leg?.id === id)
  if (!m) throw new Error(`no ${id}`)
  return m
}

it('a train that goes on after a stop is one ride, and the change of ten minutes is no change', () => {
  const { line } = at(istToMs(A.date, '18:00'))
  expect(one(line, A.id).on).toBe(one(line, B.id))
  expect(istTime(throughTo(one(line, A.id)).end)).toBe('11:55')
  expect(line.some((m) => m.cannot)).toBe(false)
  // The paper card asks this, so that it does not send him to a platform he is passing in his berth.
  expect([A.id, B.id].map((id) => staysOn(line, one(line, id)))).toEqual([false, true])
})

it('late before the stop is late after it, and never a missed train', () => {
  const { line } = at(istToMs(A.date, '18:00'), [{ kind: 'delay', id: 'd', legId: A.id, mins: 120, from: 'way' }])
  const delays = [one(line, A.id).delay, one(line, B.id).delay]
  expect(delays).toEqual([120, 120])
  expect(istTime(one(line, B.id).end)).toBe('13:55')
  expect(line.some((m) => m.cannot)).toBe(false)
})

it('the first screen wakes him for the last stop, not for the one in between', () => {
  const { sleep, ride } = at(istToMs(A.date, '20:00')).view
  expect(sleep.big).toContain('Town 7')
  expect(sleep.small).toContain('Alarm at 11:10.')
  expect(`${ride.big} ${ride.small}`).toContain('Town 7')
  // Once aboard, the next ride is a new train, not the one he lies in.
  const aboard = at(istToMs(A.date, '23:00')).view.ride
  expect(`${aboard.big} ${aboard.small}`).not.toContain('95555')
})

it('nothing is left to buy for the second half', () => {
  const b = at(istToMs(A.date, '08:00')).books.find((x) => x.leg.id === B.id)
  expect(b).toMatchObject({ status: 'not-needed', urgency: 'done' })
})

it('the hour the plan wrote for waking up is the hour the first screen says', () => {
  const step = p.days[4]?.timeline[2]
  if (!step) throw new Error('no step')
  step.text = 'Sleep. Set an alarm for 08:30.'
  expect(at(istToMs(A.date, '20:00')).view.sleep.small).toContain('Alarm at 08:30.')
  step.text = 'Sleep'
})
