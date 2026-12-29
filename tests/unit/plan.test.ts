import { describe, expect, it } from 'vitest'
import { bookings, calendarFile, opensAt } from '../../src/core/bookings'
import { addDays, daysBetween, dowOf, duration, istDate, istTime, istToMs, tripDay } from '../../src/core/clock'
import {
  arrival,
  beThereBy,
  buildPlan,
  dayAt,
  departure,
  focusAt,
  fogHit,
  legsOn,
  moments,
  type PlanOp,
  problemsIn,
  repairs,
  runsOn,
} from '../../src/core/planner'
import { STATE_CODES } from '../../src/core/types'
import { fixture } from '../fixture'

const pack = fixture()
const plan = buildPlan(pack, [])
const line = moments(pack, plan)

describe('clock', () => {
  it('knows the weekday the trip starts and ends', () => {
    expect(dowOf('2026-12-31')).toBe('Thu')
    expect(dowOf('2027-01-27')).toBe('Wed')
  })
  it('crosses every midnight of the trip on the right side, in IST', () => {
    for (let i = -2; i <= 31; i++) {
      const date = addDays('2026-12-31', i)
      const midnight = istToMs(date)
      expect(istDate(midnight)).toBe(date)
      expect(istTime(midnight)).toBe('00:00')
      expect(istDate(midnight - 1)).toBe(addDays(date, -1))
      expect(tripDay(midnight, '2026-12-31')).toBe(i + 1)
      expect(tripDay(midnight - 1, '2026-12-31')).toBe(i)
    }
  })
  it('writes durations people can read', () => {
    expect(duration(59 * 60_000)).toBe('59 min')
    expect(duration(150 * 60_000)).toBe('2 h 30 min')
    expect(duration(26 * 3600_000)).toBe('1 d 2 h')
  })
})

describe('what now', () => {
  it('always has something to say, every half hour from the day before to the end', () => {
    for (let t = istToMs('2026-12-30'); t < istToMs('2027-01-27', '22:00'); t += 30 * 60_000) {
      const f = focusAt(line, t, new Set())
      expect(f.current ?? f.next, istDate(t) + istTime(t)).toBeTruthy()
    }
  })
  it('knows a sleeper is still asleep after midnight', () => {
    const f = focusAt(line, istToMs('2027-01-02', '01:30'), new Set())
    expect(f.current?.item.kind).toBe('sleep')
    expect(f.current?.date).toBe('2027-01-01')
    expect(f.next?.item.text).toBe('Eat breakfast')
  })
  it('is quiet after the last day', () => {
    const f = focusAt(line, istToMs('2027-01-29', '09:00'), new Set())
    expect(f.current ?? f.next).toBeUndefined()
  })
  it('an unticked breakfast does not block the train', () => {
    expect(focusAt(line, istToMs('2027-01-01', '13:00'), new Set()).next?.leg?.id).toBe('T2')
  })
  it('sends him to the station early', () => {
    const m = line.find((x) => x.leg?.id === 'T1')
    expect(m && istTime(beThereBy(m) ?? 0)).toBe('13:20')
  })
})

describe('does it still run', () => {
  it('reads running days, and admits when it cannot', () => {
    expect(runsOn('daily', '2027-01-02')).toBe(true)
    expect(runsOn('Mon,Thu,Sat (from boarding station)', '2026-12-31')).toBe(true)
    expect(runsOn('Mon,Thu,Sat', '2027-01-01')).toBe(false)
    expect(runsOn('see notice', '2027-01-01')).toBeNull()
    expect(runsOn(null, '2027-01-01')).toBeNull()
  })
  it('counts fog cancellations from where the train starts', () => {
    const o = { ...pack.legs[4]!.primary, book: { where: '', rule: 'tatkal-ac' as const, originDate: '2027-01-03' } }
    // Boards Mon 4 Jan, but left its origin on Sunday: not cancelled. A day later it left on Monday: fine. Two later: Tuesday, cancelled.
    expect(fogHit(pack.fog, o, '2027-01-04', '2027-01-04')).toBeNull()
    expect(fogHit(pack.fog, o, '2027-01-06', '2027-01-04')).toMatch(/Tue 5 Jan/)
  })
})

describe('Tatkal', () => {
  it('opens the day before the ORIGIN date, not the boarding date', () => {
    const leg = pack.legs[2]!
    const t = opensAt(leg.primary, leg.date, leg.date)!
    expect([leg.date, istDate(t), istTime(t)]).toEqual(['2027-01-02', '2026-12-31', '11:00'])
    const ac = opensAt(pack.legs[0]!.primary, '2026-12-31', '2026-12-31')!
    expect([istDate(ac), istTime(ac)]).toEqual(['2026-12-30', '10:00'])
  })
  it('moves when the plan moves', () => {
    const leg = pack.legs[2]!
    expect(istDate(opensAt(leg.primary, '2027-01-04', leg.date)!)).toBe('2027-01-02')
  })
  it('says what is urgent', () => {
    const b = bookings(pack, plan, [], istToMs('2026-12-30', '10:05'))
    expect(b[0]).toMatchObject({ urgency: 'now', say: 'Tatkal is open now' })
    expect(b[1]!.urgency).toBe('soon')
    expect(b[9]!.urgency).toBe('later')
  })
  it('says to try a normal seat first when seats are already on sale', () => {
    const p = fixture()
    p.legs[9]!.primary.book.openNow = true
    const b = bookings(p, buildPlan(p, []), [], istToMs('2026-12-30', '10:05'))
    expect(b[9]!.urgency).toBe('soon')
    expect(b[9]!.say).toBe('Try for a normal seat now. If none is left, Tatkal opens Fri 8 Jan, 10:00')
  })
  it('writes a calendar file phones accept', () => {
    const ics = calendarFile(pack, plan, [], istToMs('2026-12-29'))
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(ics.match(/END:VEVENT/g)?.length)
    expect(ics).toContain('DTSTART:20261230T043000Z')
    for (const l of ics.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
  })
})

describe('when it goes wrong', () => {
  const at = istToMs('2027-01-02', '14:20')
  it('starts whole: 28 states, on time', () => {
    expect(plan.states.length).toBe(28)
    expect(plan.finish).toBe('2027-01-27')
    expect(new Set(plan.days.map((d) => d.date)).size).toBe(28)
  })
  it('misses the train on day 3 and still gets home on time', () => {
    const r = repairs(pack, [], { lostDays: 1, reason: 'late', at })
    expect(r.length).toBeGreaterThanOrEqual(3)
    const best = r[0]!
    expect(best.id).toBe('slack')
    expect(best.plan.finish).toBe('2027-01-27')
    expect(best.loses).toEqual([])
    expect(dayAt(best.plan, istToMs('2027-01-03', '12:00'))).toMatchObject({ type: 'free', reason: 'late' })
    const cut = r.find((x) => x.id === 'c12')!
    expect(cut.loses).toHaveLength(1)
    expect(cut.plan.finish).toBe('2027-01-27')
    expect(r.find((x) => x.id === 'slide')!.daysLate).toBe(1)
  })
  it('never offers a cut whose moment has passed', () => {
    const late = repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs('2027-01-13', '10:00') })
    expect(late.some((x) => x.id.includes('c12'))).toBe(false)
    expect(late.some((x) => x.id.includes('c18'))).toBe(true)
  })
  it('spots a train that does not run on its new day and offers one that does', () => {
    const slid = buildPlan(pack, [{ kind: 'lost', id: 'x', beforeDay: 4, reason: 'late' }])
    const p = problemsIn(pack, slid)
    const six = p.find((x) => x.legId === 'T6')!
    expect(six.text).toMatch(/does not run on Wed/)
    expect(six.fix).toEqual({ option: 1, label: 'Night bus 6' })
    expect(p.some((x) => x.text.startsWith('Test permit'))).toBe(true)
  })
  it('warns about a ticket bought for the old date', () => {
    const slid = buildPlan(pack, [{ kind: 'lost', id: 'x', beforeDay: 4, reason: 'late' }])
    const t = {
      id: '1',
      legId: 'T8',
      title: '',
      date: '2027-01-07',
      status: 'booked',
      pnr: '',
      note: '',
      costInr: 1,
      option: 0,
      files: [],
      updatedAt: 0,
    } as const
    expect(problemsIn(pack, slid, [{ ...t, files: [] }]).some((x) => /ticket is for Thu 7 Jan/.test(x.text))).toBe(true)
  })
  it('every date appears once and in order after any pile of repairs', () => {
    let ops: PlanOp[] = []
    for (const [date, lost] of [
      ['2027-01-02', 1],
      ['2027-01-06', 2],
      ['2027-01-10', 1],
      ['2027-01-20', 1],
    ] as const) {
      const r = repairs(pack, ops, { lostDays: lost, reason: 'ill', at: istToMs(date, '20:00') })
      ops = r[0]!.ops
      const p = buildPlan(pack, ops)
      p.days.forEach((d, i) => {
        if (i) expect(daysBetween(p.days[i - 1]!.date, d.date)).toBe(1)
      })
      expect(p.states.length + p.lost.length).toBe(STATE_CODES.length)
    }
  })
  it('a freed day becomes rest, not a rush', () => {
    const p = buildPlan(pack, [{ kind: 'cut', id: 'x', cutId: 'c12' }])
    expect(p.days.find((d) => d.date === '2027-01-11')).toMatchObject({ type: 'free', reason: 'gap' })
    expect(p.finish).toBe('2027-01-27')
  })
  it('has nothing to repair after the last day', () => {
    expect(repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs('2027-01-28') })).toEqual([])
  })
})

describe('a cut rewrites the days beside it', () => {
  const p = fixture()
  const own = p.days.find((d) => d.day === 13)!
  const leg = { ...p.legs.find((l) => l.day === 13)!, id: 'C1', cutId: 'c12' }
  p.legs.push(leg)
  const c = p.cuts.find((x) => x.id === 'c12')!
  c.swap = [{ ...own, title: 'Rewritten', timeline: [{ at: '12:40', kind: 'move', text: 'New train', legId: 'C1', confidence: 'single' }] }]

  it('shows the new day and its new leg, and never the old ones', () => {
    const plan = buildPlan(p, [{ kind: 'cut', id: 'x', cutId: 'c12' }])
    const d = plan.days.find((x) => x.type === 'trip' && x.src.day === 13)!
    expect(d.type === 'trip' && d.src.title).toBe('Rewritten')
    expect(d.type === 'trip' && legsOn(p, d.src).map((l) => l.id)).toEqual(['C1'])
    const ids = moments(p, plan).flatMap((m) => m.leg?.id ?? [])
    expect(ids).toContain('C1')
    expect(ids).not.toContain('T13')
    expect(ids).not.toContain('T12')
  })
  it('without the cut, the extra leg is nowhere', () => {
    const plan = buildPlan(p, [])
    expect(moments(p, plan).some((m) => m.leg?.id === 'C1')).toBe(false)
    for (const d of plan.days) if (d.type === 'trip') expect(legsOn(p, d.src).some((l) => l.cutId)).toBe(false)
  })
})

describe('an option that leaves on another day', () => {
  const o = { ...pack.legs[0]!.primary, dep: '00:05', arr: '09:15', depDayOffset: 1, arrDayOffset: 0 }
  it('leaves tonight after midnight, not last night', () => {
    expect(departure(o, '2027-01-14')).toBe(istToMs('2027-01-15', '00:05'))
    expect(arrival(o, '2027-01-14')).toBe(istToMs('2027-01-15', '09:15'))
  })
  it('is what the plan and the "be there by" clock use once it is chosen', () => {
    const p = fixture()
    p.legs[4]!.planB = [o]
    const plan = buildPlan(p, [{ kind: 'option', id: 'o', legId: 'T5', option: 1 }])
    const m = moments(p, plan).find((x) => x.leg?.id === 'T5')!
    expect(m.start).toBe(istToMs('2027-01-05', '00:05'))
    expect(beThereBy(m)).toBe(istToMs('2027-01-04', '23:25'))
  })
})

describe('running days are read exactly', () => {
  const [mon, tue, wed, thu, sat, sun] = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-09', '2027-01-10']
  it.each([
    ['daily', tue, true],
    ['not Tue', tue, false],
    ['not Tue', thu, true],
    ['daily except Tue', tue, false],
    ['daily except Tue', wed, true],
    ['daily except Tue and Thu', thu, false],
    ['daily except Tue, Thu', sat, true],
    ['Mon-Sat', tue, true],
    ['Mon-Sat', sun, false],
    ['Sat-Mon', sun, true],
    ['Sat-Mon', wed, false],
    ['Mon,Thu,Sun', thu, true],
    ['Mon,Thu,Sun', wed, false],
    ['Tuesday', tue, true],
    ['Mon-Wed, Sat', sat, true],
    ['seen on 15,16,17 Jan', tue, null],
    ['listed for 3 Jan', mon, null],
    ['not confirmed', mon, null],
    ['nightly', mon, null],
    ['', mon, null],
  ])('%s on %s', (runs, date, want) => expect(runsOn(runs, date)).toBe(want))
})
