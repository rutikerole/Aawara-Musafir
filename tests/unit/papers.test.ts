import { describe, expect, it } from 'vitest'
import { AawaraDB, type Paper, type TicketRow } from '../../src/core/db'
import { addPaper, forDay, mergeTickets, moveTicket, saveTicket } from '../../src/core/tickets'

/** One ride, several tickets. A confirmed seat is the last thing that may get lost. */
const DAY = '2027-01-06'
const row = (x: Partial<TicketRow> = {}): TicketRow => ({
  id: 't-L1-0',
  legId: 'L1',
  title: 'A to B',
  date: DAY,
  status: 'to-book',
  pnr: '',
  note: '',
  costInr: null,
  option: 0,
  files: [],
  updatedAt: 1,
  ...x,
})
const paper = (pnr: string, status: Paper['status'], date = DAY, note = ''): Paper => ({ pnr, status, date, note, costInr: null })
const all = (t: TicketRow) => [t, ...(t.more ?? [])].map((p) => `${p.pnr} ${p.status} ${p.date} ${p.note}`.trim()).sort()

describe('several tickets for one ride', () => {
  it('a cancelled one never takes the good one along', () => {
    let t = addPaper(row(), paper('1111111111', 'booked', DAY, 'RAC 6'), DAY)
    t = addPaper(t, paper('2222222222', 'booked', DAY, 'B2 27'), DAY)
    t = addPaper(t, paper('111 111 1111', 'cancelled'), DAY)
    expect([t.pnr, t.status, t.note]).toEqual(['2222222222', 'booked', 'B2 27'])
    expect(t.more).toHaveLength(1)
    expect(t.more?.[0]).toMatchObject({ status: 'cancelled', note: 'RAC 6' })
  })
  it('the slip comes after the confirmed ticket, or before it', () => {
    const good = paper('2222222222', 'booked', DAY, 'B2 27')
    const dead = paper('1111111111', 'cancelled')
    for (const list of [
      [good, dead],
      [dead, good],
    ])
      expect(list.reduce<TicketRow>((t, p) => addPaper(t, p, DAY), row())).toMatchObject({
        pnr: '2222222222',
        status: 'booked',
        note: 'B2 27',
      })
  })
  it('one for another day stands behind, until the plan is on that day', () => {
    const held = row({ pnr: '3333333333', status: 'waitlisted', note: 'WL 4' })
    const t = addPaper(held, paper('4444444444', 'booked', '2027-01-08', 'S4 23'), DAY)
    expect(t).toMatchObject({ pnr: '3333333333', status: 'waitlisted', date: DAY, note: 'WL 4' })
    expect(forDay(t, '2027-01-08')).toMatchObject({ pnr: '4444444444', status: 'booked' })
    expect(all(forDay(forDay(t, '2027-01-08'), DAY))).toEqual(all(t))
  })
  it('the same number is the same ticket: a waiting list that has cleared', () => {
    const t = addPaper(row({ pnr: '3333333333', status: 'waitlisted', note: 'WL 4' }), paper('3333333333', 'booked', DAY, 'S4 23'), DAY)
    expect(t).toMatchObject({ status: 'booked', note: 'S4 23' })
    expect(t.more ?? []).toEqual([])
  })
  it('a number that was typed before stays when the picture shows none', () => {
    const t = addPaper(row({ pnr: '3333333333', status: 'booked', note: 'mine' }), paper('', 'booked'), DAY)
    expect(t).toMatchObject({ pnr: '3333333333', note: 'mine', status: 'booked' })
  })
  it('he empties the page: what is cancelled does not come back to the front', () => {
    const t = forDay(row({ more: [paper('1111111111', 'cancelled')] }), DAY)
    expect(t).toMatchObject({ pnr: '', status: 'to-book' })
  })
  it('two phones with two numbers: both come home', () => {
    const a = row({ pnr: '1111111111', status: 'booked', updatedAt: 5 })
    const b = row({ pnr: '2222222222', status: 'booked', updatedAt: 9 })
    for (const m of [mergeTickets(a, b), mergeTickets(b, a)]) {
      expect(m.pnr).toBe('2222222222')
      expect(all(m)).toHaveLength(2)
    }
    const once = mergeTickets(a, b)
    expect(all(mergeTickets(once, b))).toEqual(all(once))
  })
  it('"it is really for this one" moves a ticket, and the one that was there stays', async () => {
    const d = new AawaraDB(`papers-${Math.random()}`)
    const at = (option: number) => ({ legId: 'L1', option, title: 'A to B', date: DAY })
    await saveTicket(at(0), { pnr: '1111111111', status: 'booked', note: 'S4 23' }, d)
    await saveTicket(at(1), { pnr: '2222222222', status: 'booked', note: 'seat 7' }, d)
    await moveTicket(at(0), at(1), d)
    const rows = await d.tickets.toArray()
    expect(rows).toHaveLength(1)
    expect(all(rows[0] as TicketRow)).toEqual([`1111111111 booked ${DAY} S4 23`, `2222222222 booked ${DAY} seat 7`])
    d.close()
  })
})
