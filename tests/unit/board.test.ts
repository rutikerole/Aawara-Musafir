import { describe, expect, it } from 'vitest'
import { calendarFile } from '../../src/core/bookings'
import { istTime, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { buildPlan, byWhen, moments, setOption } from '../../src/core/planner'
import { boarding, mergeTickets, ticketId } from '../../src/core/tickets'
import { fixture } from '../fixture'

/** The evening bus of the second leg: 21:00 to 05:00 the next morning. */
const pack = fixture()
const leg = pack.legs[1]!
const ops = setOption([], leg.id, 1)
const row = (p: Partial<TicketRow>): TicketRow => ({
  id: ticketId(leg.id, 1),
  legId: leg.id,
  option: 1,
  title: '',
  date: leg.date,
  status: 'booked',
  pnr: '',
  note: '',
  costInr: null,
  files: [],
  updatedAt: 1,
  ...p,
})
const ride = (rows: TicketRow[]) => {
  const p = boarding(pack, rows)
  const line = moments(p, buildPlan(p, ops))
  const m = line.find((x) => x.leg?.id === leg.id)!
  return { p, line, m }
}

describe('where and when he gets on, as his ticket says', () => {
  it('leaves the plan alone until he has typed something', () => {
    expect(boarding(pack, [])).toBe(pack)
    expect(boarding(pack, [row({})])).toBe(pack)
    expect(boarding(pack, [row({ board: 'Swing bridge', status: 'cancelled' })])).toBe(pack)
  })
  it('goes by his corner and his hour, and is there twenty minutes before', () => {
    const { m, line } = ride([row({ board: ' Swing bridge ', boardAt: '21:35' })])
    expect(m.option?.from.name).toBe('Swing bridge')
    expect(m.option?.from.typed).toBe(true)
    expect(istTime(m.start)).toBe('21:35')
    expect(istTime(m.end)).toBe('05:00')
    expect(m.end - m.start).toBe(istToMs('2027-01-02', '05:00') - istToMs('2027-01-01', '21:35'))
    expect(istTime(byWhen(line, m) ?? 0)).toBe('21:15')
  })
  it('a stop after midnight is the next day, and he still arrives the same morning', () => {
    const { m } = ride([row({ boardAt: '00:20' })])
    expect(m.start).toBe(istToMs('2027-01-02', '00:20'))
    expect(m.end).toBe(istToMs('2027-01-02', '05:00'))
  })
  it('an hour far away from the bus is a slip of the thumb, and only the corner counts', () => {
    const { m } = ride([row({ board: 'Swing bridge', boardAt: '09:35' })])
    expect(istTime(m.start)).toBe('21:00')
    expect(m.option?.from.name).toBe('Swing bridge')
  })
  it('takes the hour of a flight from his ticket, when nobody could tell me one', () => {
    const air = {
      ...pack,
      legs: pack.legs.map((l) =>
        l.id === leg.id
          ? { ...l, planB: l.planB.map((o, i) => (i ? o : { ...o, mode: 'flight' as const, dep: null, arr: null, arrDayOffset: 0 })) }
          : l,
      ),
    }
    const at = (rows: TicketRow[]) => {
      const p = boarding(air, rows)
      const line = moments(p, buildPlan(p, ops))
      return { line, m: line.find((x) => x.leg?.id === leg.id)! }
    }
    expect(at([row({})]).m.guess).toBe(true)
    const { line, m } = at([row({ boardAt: '14:10' })])
    expect(m.guess).toBeFalsy()
    expect(istTime(m.start)).toBe('14:10')
    // A counter closes an hour before. He has to be there two hours early.
    expect(istTime(byWhen(line, m) ?? 0)).toBe('12:10')
  })
  it('moves the day too, when it is the ride the plan was written with', () => {
    for (const l of pack.legs.filter((x) => x.primary.dep)) {
      const dep = l.primary.dep as string
      const [h = 0, m = 0] = dep.split(':').map(Number)
      const other = `${String((h + 1) % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`
      const mine = (boardAt: string) => {
        const p = boarding(pack, [row({ id: ticketId(l.id, 0), legId: l.id, option: 0, date: l.date, boardAt })])
        return moments(p, buildPlan(p, [])).find((x) => x.leg?.id === l.id)!
      }
      expect(istTime(mine(other).start)).toBe(other)
      expect(mine(dep).start).toBe(moments(pack, buildPlan(pack, [])).find((x) => x.leg?.id === l.id)!.start)
    }
  })
  it('never sends him to a flight or a train twenty minutes before', () => {
    for (const mode of ['flight', 'train'] as const) {
      const p = boarding(
        { ...pack, legs: pack.legs.map((l) => (l.id === leg.id ? { ...l, planB: l.planB.map((o) => ({ ...o, mode })) } : l)) },
        [row({ boardAt: '21:35' })],
      )
      const line = moments(p, buildPlan(p, ops))
      const m = line.find((x) => x.leg?.id === leg.id)!
      expect(m.start - (byWhen(line, m) ?? 0)).toBe((mode === 'flight' ? 120 : 40) * 60_000)
    }
  })
  it('touches no other ride and no other day', () => {
    const { p } = ride([row({ board: 'Swing bridge', boardAt: '21:35' })])
    expect(p.legs.filter((l) => l.id !== leg.id)).toEqual(pack.legs.filter((l) => l.id !== leg.id))
    expect(p.legs[1]?.primary).toEqual(leg.primary)
  })
  it('survives two phones', () => {
    const a = row({ board: 'Swing bridge', boardAt: '21:35', updatedAt: 5 })
    expect(mergeTickets(a, row({ pnr: 'X1', updatedAt: 9 }))).toMatchObject({ board: 'Swing bridge', boardAt: '21:35', pnr: 'X1' })
  })
})

describe('a night on board', () => {
  it('has an alarm in the calendar, because the app itself cannot ring', () => {
    const ics = calendarFile(pack, buildPlan(pack, ops), [], istToMs('2026-12-31'))
    const up = ics.split('BEGIN:VEVENT').find((e) => /Wake up/.test(e)) ?? ''
    // 04:15 in the morning here is 22:45 the evening before in London.
    expect(up).toContain('DTSTART:20270101T224500Z')
    expect(up).toMatch(/TRIGGER:-?PT0M/)
  })
  it('does not start the morning after with the errands of an evening that never was', () => {
    const p = fixture()
    const day = p.days.find((d) => d.timeline.some((t) => t.legId === leg.id))!
    const at = day.timeline.findIndex((t) => t.legId === leg.id)
    day.timeline.splice(at + 1, 0, {
      ...day.timeline[at]!,
      legId: undefined,
      at: '20:30',
      kind: 'admin',
      text: 'Check in, wash, charge everything. Buy water for tomorrow.',
    } as never)
    const said = moments(p, buildPlan(p, ops)).map((m) => m.item.text)
    expect(said.some((t) => /water for tomorrow/i.test(t))).toBe(false)
    // On the train of the first choice he comes in at 20:00, and there the evening is as it was.
    expect(moments(p, buildPlan(p, [])).some((m) => /water for tomorrow/i.test(m.item.text))).toBe(true)
  })
})
