import { expect, it } from 'vitest'
import { bookings } from '../src/core/bookings'
import { addDays, istDate, istToMs } from '../src/core/clock'
import { AawaraDB, type TicketRow } from '../src/core/db'
import { glance } from '../src/core/glance'
import { readSaved, savePack } from '../src/core/pack'
import { buildPlan, focusAt, moments, nightAt, type PlanOp } from '../src/core/planner'
import { ticketId } from '../src/core/tickets'
import { dueList } from '../src/core/todo'
import type { TripPack } from '../src/core/types'
import type { Change } from '../src/journey/route'
import { chainOf, type TripNow, threadOfTrip } from '../src/journey/trip'
import { type Kept, knotsOf, moveSaved, previewTrip, tripBack, wentOn } from '../src/journey/tripdesk'

const ticket = (legId: string, date: string): TicketRow =>
  ({
    id: ticketId(legId, 0),
    legId,
    option: 0,
    title: legId,
    status: 'booked',
    pnr: `PNR${legId}`,
    note: 'mine',
    date,
    files: [],
    updatedAt: 1,
  }) as unknown as TicketRow

/** Save a change and take it back, on a phone that is in use: nothing he has may be lost on either way. */
export function keepAll(pack: TripPack, cases: [string, string, Change[], string[]?][]) {
  it.each(cases)('%s', { timeout: 30_000 }, async (_, when, changes, also = []) => {
    const now = istToMs(when.slice(0, 10), when.slice(11))
    const d = new AawaraDB(`keep-${Math.random()}`)
    await savePack(pack, d)
    const ops: PlanOp[] = []
    const plan = buildPlan(pack, ops)
    const line = moments(pack, plan)
    // Everything up to now is ticked, every third ride to come is booked, one room is booked.
    const ticks = line.filter((m) => m.start < now).flatMap((m) => [`do.${m.key}`, ...(m.leg ? [`do.${m.key}.off`] : [])])
    await d.checks.bulkPut([...ticks, 'todo.cash', 'sos.seen'].map((id) => ({ id, at: 1 })))
    const ahead = line.filter((m) => m.leg && m.start > now)
    const held = ahead
      .filter((m, i) => i % 3 === 1 || also.includes(m.leg?.id as string))
      .map((m) => ticket(m.leg?.id as string, istDate(m.start)))
    const used = line.filter((m) => m.leg && m.start <= now).map((m) => ticket(m.leg?.id as string, istDate(m.start)))
    await d.tickets.bulkPut([...used, ...held])
    const bed = pack.days.find(
      (x) => x.date > addDays(istDate(now), 3) && x.stay && !/berth/i.test(x.stay.area),
    ) as TripPack['days'][number]
    await d.kv.put({ k: 'beds', v: { [bed.day]: { name: 'Hotel Test', phone: '1' } } })
    const before = await readSaved(d)

    const t: TripNow = { pack, ops, plan, line, now, today: istDate(now), done: new Set(ticks.map((x) => x.slice(3))) }
    const c = chainOf(t)
    const { knots, booked } = knotsOf(
      c,
      pack,
      bookings(pack, plan, before.tickets, now),
      new Map([[bed.day, { name: 'Hotel Test', phone: '1' }]]),
    )
    expect(booked.some((b) => b.title === 'Hotel Test')).toBe(true)
    const th = threadOfTrip(t, c, knots)
    const all = new Set(booked.map((b) => b.id))
    const p = previewTrip(t, c, th, changes, booked, all, before.tickets, '2027-01-02T01:00:00.000Z')
    expect(p.laid.cannot).toBeUndefined()
    const s = p.sewn
    if (!s) throw new Error('nothing to save')
    // Whatever he lets go is named, with the word that only he can cancel it.
    for (const b of booked) expect(p.check.some((x) => x.includes(b.title) && x.startsWith('Cancel'))).toBe(true)
    await savePack(s.pack, d, (x, m) => moveSaved(x, m, pack, s), true)

    const after = await readSaved(d)
    const plan2 = buildPlan(s.pack, after.ops)
    const line2 = moments(s.pack, plan2)
    const say = (l: typeof line, key: string) => {
      const m = l.find((x) => x.key === key)
      return m && `${m.leg?.id ?? m.item.text} ${new Date(m.start).toISOString()}`
    }
    // What he is in the middle of may end early, if he says that he is ill.
    const past = line.filter((m) => m.end <= now || (m.leg && m.start < now))
    const done2 = new Set(after.checks.filter((x) => x.id.startsWith('do.')).map((x) => x.id.slice(3)))
    for (const m of past) {
      const to = s.keys.get(m.key)
      expect(to && done2.has(to), `${m.item.text} is ticked`).toBe(true)
      expect(say(line2, to as string)).toBe(say(line, m.key))
    }
    expect(after.checks.some((x) => x.id === 'todo.cash')).toBe(true)
    expect(after.tickets.map((x) => x.pnr).sort()).toEqual(before.tickets.map((x) => x.pnr).sort())
    // Every screen opens, at every hour that is still to come.
    for (let n = 0; n < 9; n++)
      for (const h of ['05:00', '12:00', '21:00']) {
        const at = istToMs(addDays(t.today, n), h)
        if (at < now) continue
        const l = moments(s.pack, plan2, { now: at, done: done2 })
        const f = focusAt(l, at, done2)
        const night = nightAt(s.pack, plan2, l, at)
        const b = bookings(s.pack, plan2, after.tickets, at)
        const dues = dueList(s.pack, plan2, at, { checks: done2, tickets: after.tickets, beds: new Set() })
        glance({ pack: s.pack, ops: after.ops, line: l, now: at, done: done2, focus: f, night, bookings: b, beds: new Map(), dues })
      }
    const sew2 = chainOf({ ...t, pack: s.pack, ops: after.ops, plan: plan2, line: line2 })
    expect(sew2.parts.length).toBe(p.laid.halts.length)

    // ---------- something new, and then back ----------
    await d.checks.put({ id: 'todo.new', at: 9 })
    await d.tickets.put({ ...ticket('x', t.today), id: 'bus-1', legId: undefined } as unknown as TicketRow)
    const kept: Kept = { pack, saved: before, after: s.ops, at: 5 }
    expect(wentOn({ pack, ops: [] }, { pack: s.pack, line: line2 }, now)).toBe(false)
    await tripBack(kept, s.pack, d)
    const again = await readSaved(d)
    expect((await d.kv.get('pack'))?.v).toEqual(pack)
    expect(again.ops).toEqual(before.ops)
    expect(again.beds).toEqual(before.beds)
    const want = new Set([...before.checks.map((x) => x.id), 'todo.new'])
    expect(again.checks.map((x) => x.id).filter((x) => !want.has(x))).toEqual([])
    expect([...want].filter((x) => !again.checks.some((y) => y.id === x))).toEqual([])
    expect(
      again.tickets
        .filter((x) => x.id !== 'bus-1')
        .map((x) => `${x.id} ${x.pnr} ${x.date}`)
        .sort(),
    ).toEqual(before.tickets.map((x) => `${x.id} ${x.pnr} ${x.date}`).sort())
    expect(again.tickets.some((x) => x.id === 'bus-1')).toBe(true)
    d.close()
  })
}
