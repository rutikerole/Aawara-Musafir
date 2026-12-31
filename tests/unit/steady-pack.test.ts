import { beforeEach, describe, expect, it } from 'vitest'
import { carry, type Saved } from '../../src/core/carry'
import { AawaraDB, type TicketRow } from '../../src/core/db'
import { blankEntry } from '../../src/core/journal'
import { packBack, readPackFile, savePack } from '../../src/core/pack'
import { ticketId } from '../../src/core/tickets'
import type { Leg, TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

let n = 0
let d: AawaraDB
beforeEach(() => {
  localStorage.clear()
  d = new AawaraDB(`pack${n++}`)
})
const ticket = (legId: string, option: number, over: Partial<TicketRow> = {}): TicketRow => ({
  id: ticketId(legId, option),
  legId,
  option,
  title: (([l]) => `${l?.from} to ${l?.to}`)(fixture().legs.filter((l) => l.id === legId)),
  date: '2027-01-04',
  status: 'booked',
  pnr: `PNR-${legId}-${option}`,
  note: '',
  costInr: null,
  files: [`file-${legId}-${option}`],
  updatedAt: 5,
  ...over,
})
const none: Saved = { tickets: [], ops: [], opsPast: [], checks: [], beds: {} }

/** The same trip, written again: every journey has another number, the ways are in another order, a step came in on day 5. */
function renumbered(): TripPack {
  const p = fixture()
  p.builtAt = '2099-01-01T00:00:00Z'
  const id = (s: string) => `N${s.slice(1).padStart(2, '0')}`
  for (const l of p.legs) {
    l.id = id(l.id)
    const [bus, ...more] = l.planB
    if (l.day === 5 && bus) [l.primary, l.planB] = [bus, [l.primary, ...more]]
  }
  for (const x of p.days) for (const t of x.timeline) if (t.legId) t.legId = id(t.legId)
  p.days[4]!.timeline.unshift({ ...p.days[4]!.timeline[0]!, legId: undefined, text: 'A new first step.', at: '05:00' })
  return p
}

describe('a newer trip file in the middle of the trip', () => {
  const old = fixture()
  it('a ticket stays with its train, whatever number the journey has now', () => {
    const c = carry(old, renumbered(), { ...none, tickets: [ticket('T3', 0), ticket('T5', 0), ticket('T5', 1)] })
    const by = Object.fromEntries(c.tickets.map((t) => [t.pnr, [t.legId, t.option, t.id]]))
    expect(by).toEqual({
      'PNR-T3-0': ['N03', 0, 't-N03-0'],
      // The first choice and the bus changed places on that day.
      'PNR-T5-0': ['N05', 1, 't-N05-1'],
      'PNR-T5-1': ['N05', 0, 't-N05-0'],
    })
    expect(c.news).toEqual([])
  })
  it('the number of a journey now belongs to another one: the ticket does not go along with the number', () => {
    const p = fixture()
    const [a, b] = [p.legs[2]!, p.legs[3]!]
    ;[a.id, b.id] = [b.id, a.id]
    const [t] = carry(old, p, { ...none, tickets: [ticket('T3', 0)] }).tickets
    expect(p.legs.find((l) => l.id === t?.legId)?.from).toBe(old.legs[2]!.from)
  })
  it('a journey that is gone: the ticket is kept, named, and he is told', () => {
    const p = fixture()
    p.legs = p.legs.filter((l) => l.id !== 'T9')
    const c = carry(old, p, { ...none, tickets: [ticket('T9', 0), ticket('T9', 1, { status: 'to-book', pnr: '', files: [] })] })
    expect(c.tickets).toHaveLength(1)
    expect(c.tickets[0]).toMatchObject({ legId: 'old-T9', status: 'booked', pnr: 'PNR-T9-0', files: ['file-T9-0'] })
    expect(c.tickets[0]?.note).toContain('90009')
    expect(c.news.join()).toMatch(/90009.*not in the new plan/)
  })
  it('a ticket he had not bought yet comes home as not bought, however long its journey was gone', () => {
    const p = fixture()
    p.legs = p.legs.filter((l) => l.id !== 'T9')
    const t = ticket('T9', 0, { status: 'to-book', pnr: '', files: [], note: 'ask at the counter' })
    const away = carry(old, p, { ...none, tickets: [t] })
    // Nothing was paid, so there is nothing to cancel. The note is kept all the same.
    expect(away.tickets[0]?.status).toBe('to-book')
    expect(away.tickets[0]?.note).toContain('ask at the counter')
    expect(carry(p, old, { ...none, tickets: away.tickets }).tickets).toEqual([t])
  })
  it('a train that is no longer among the ways is not turned into the one that took its place', () => {
    const p = fixture()
    p.legs[4]!.primary = { ...p.legs[4]!.primary, number: '11111', name: 'Other Express' }
    const c = carry(old, p, { ...none, tickets: [ticket('T5', 0)] })
    expect(c.tickets[0]?.legId).toBe('old-T5')
  })
  it('a bus has no number: worded otherwise it is still the same bus, by operator and minute, and never another one', () => {
    const was = structuredClone(old)
    const now = structuredClone(old)
    const bus = (name: string, dep: string) => ({
      ...structuredClone((was.legs[0] as Leg).primary),
      mode: 'bus' as const,
      number: null,
      name,
      dep,
    })
    const [a, b] = [was.legs[0] as Leg, now.legs[0] as Leg]
    a.planB = [
      bus('Redline sleeper, tonight 23:30', '23:30'),
      bus('Blueline sleeper, tonight 23:30', '23:30'),
      bus('Greenline sleeper', '20:00'),
    ]
    b.planB = [b.primary, bus('Blueline AC sleeper', '23:30'), bus('Greenline AC sleeper', '21:00')]
    b.primary = bus('Redline AC sleeper', '23:30')
    const c = carry(was, now, {
      ...none,
      tickets: [1, 2, 3].map((n) => ticket(a.id, n)),
      ops: [{ kind: 'option', id: 'x', legId: a.id, option: 1 }],
    })
    expect(c.ops).toMatchObject([{ legId: b.id, option: 0 }])
    expect(c.tickets.map((t) => [t.legId, t.option])).toEqual([
      [b.id, 0],
      [b.id, 2],
      [`old-${a.id}`, 3],
    ])
  })
  it('a corrected departure time is still the same train', () => {
    const p = fixture()
    p.legs[4]!.primary = { ...p.legs[4]!.primary, dep: '14:05' }
    expect(carry(old, p, { ...none, tickets: [ticket('T5', 0)] }).tickets[0]).toMatchObject({ legId: 'T5', option: 0 })
  })
  it('ticks stay on their step, and a new step does not start out ticked', () => {
    const p = renumbered()
    const at = 7
    const checks = [
      { id: 'do.5.0', at },
      { id: 'do.4.1', at },
      { id: 'pack.water', at },
      { id: 'todo.x.T5.1', at },
      { id: 'todo.x.d5', at },
      { id: 'play.do.5.0', at },
    ]
    const ids = carry(old, p, { ...none, checks }).checks.map((c) => c.id)
    expect(ids).toEqual(['do.5.1', 'do.4.1', 'pack.water', 'todo.x.N05', 'todo.x.d5', 'play.do.5.1'])
    expect(p.days[4]!.timeline[1]!.text).toBe(old.days[4]!.timeline[0]!.text)
  })
  it('changes to the plan move along, and one that no longer fits is named', () => {
    const p = renumbered()
    p.cuts = []
    const c = carry(old, p, {
      ...none,
      ops: [
        { kind: 'option', id: 'a', legId: 'T5', option: 1 },
        { kind: 'delay', id: 'b', legId: 'T3', mins: 60, from: 'way' },
        { kind: 'cut', id: 'c', cutId: old.cuts[0]!.id },
      ],
    })
    expect(c.ops).toEqual([
      { kind: 'option', id: 'a', legId: 'N05', option: 0 },
      { kind: 'delay', id: 'b', legId: 'N03', mins: 60, from: 'way' },
    ])
    expect(c.news.join()).toMatch(/One change .* not fit/)
  })
  it('a hotel stays with its night, by date and town', () => {
    const p = fixture()
    for (const x of p.days) x.day += 1
    for (const l of p.legs) l.day += 1
    const c = carry(old, p, { ...none, beds: { 4: { name: 'Hotel Sample', phone: '1' } } })
    expect(c.beds).toEqual({ 5: { name: 'Hotel Sample', phone: '1' } })
    const q = fixture()
    q.days[3]!.base = 'Elsewhere'
    q.days[3]!.stay = { ...q.days[3]!.stay!, lat: 1, lng: 1 }
    const e = carry(old, q, { ...none, beds: { 4: { name: 'Hotel Sample', phone: '1' } } })
    expect(e.beds).toEqual({})
    expect(e.news.join()).toMatch(/Hotel Sample, 1 for/)
  })

  it('in the database: one step, pages keep their date, and there is a way back that brings everything back', async () => {
    await savePack(old, d)
    await d.tickets.bulkPut([ticket('T5', 0), ticket('T9', 0)])
    await d.kv.bulkPut([
      { k: 'ops', v: [{ kind: 'cut', id: 'c', cutId: old.cuts[0]!.id }] },
      { k: 'opsAt', v: 5 },
      { k: 'beds', v: { 4: { name: 'Hotel Sample', phone: '1' } } },
    ])
    await d.checks.put({ id: 'do.5.0', at: 1 })
    await d.journal.put({ ...blankEntry('2027-01-04', 5, ['PB'], 1), text: 'mine' })
    const before = [await d.tickets.toArray(), await d.checks.toArray(), (await d.kv.get('ops'))?.v]
    const p = renumbered()
    p.legs = p.legs.filter((l) => l.id !== 'N09')
    p.cuts = []
    expect((await savePack(p, d)).length).toBe(2)
    expect((await d.kv.get('packNews'))?.v).toHaveLength(2)
    expect((await d.tickets.toArray()).map((t) => t.legId).sort()).toEqual(['N05', 'old-T9'])
    expect((await d.journal.get('2027-01-04'))?.text).toBe('mine')
    await d.checks.put({ id: 'pack.water', at: 2 })
    expect(await packBack(d)).toBe(true)
    const [tickets, checks, ops] = [await d.tickets.toArray(), await d.checks.toArray(), (await d.kv.get('ops'))?.v]
    expect(tickets).toEqual(before[0])
    expect(checks.map((c) => c.id).sort()).toEqual(['do.5.0', 'pack.water'])
    expect(ops).toEqual(before[2])
    expect((await d.kv.get('pack'))?.v).toMatchObject({ builtAt: old.builtAt })
    expect(await d.kv.get('packNews')).toBeUndefined()
  })
  it('a plan that would break the screens is refused, and nothing has changed', async () => {
    await savePack(old, d)
    await d.tickets.put(ticket('T5', 0))
    const bad = renumbered()
    bad.days[9]!.timeline = [null as never]
    await expect(savePack(bad, d)).rejects.toThrow(/old plan is unchanged/)
    expect((await d.kv.get('pack'))?.v).toMatchObject({ builtAt: old.builtAt })
    expect((await d.tickets.toArray())[0]?.legId).toBe('T5')
  })
  it.each([
    ['cut in half', (t: string) => t.slice(0, t.length / 2)],
    ['a hole where a day should be', () => JSON.stringify({ ...fixture(), days: [null] })],
    ['a hole where a journey should be', () => JSON.stringify({ ...fixture(), legs: [null] })],
    ['empty', () => ''],
    ['a photo', () => '\u0089PNG'],
  ])('a trip file that is %s says so in plain words', async (_, bend) => {
    const e = await readPackFile(new Blob([bend(JSON.stringify(fixture()))])).catch((e) => e)
    expect(e.message).toMatch(/^This (trip file is damaged or cut off|is not a trip pack)/)
  })
  it('a trip that starts a day later: pages keep their date and get the right number', async () => {
    await savePack(old, d)
    await d.journal.put(blankEntry('2027-01-04', 5, ['PB'], 1))
    const p = renumbered()
    p.startDate = '2027-01-01'
    await savePack(p, d).catch(() => {})
    expect((await d.journal.get('2027-01-04'))?.day).toBe(4)
  })
})
