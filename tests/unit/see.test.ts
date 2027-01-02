import { describe, expect, it } from 'vitest'
import { linesOf, see } from '../../src/ask/see'
import type { Line, Picture } from '../../src/ask/types'
import ROWS from '../data/pictures.json'
import READ from '../data/pictures-read.json'
import { type Read, unpack } from '../data/read'

interface Case {
  id: string
  tag?: string
  today?: string
  /** Words the reading programme was not sure of. */
  low?: string[]
  text: string[]
  want: Record<string, unknown>
}
const TODAY = '2027-02-06'
const lines = (c: Case): Line[] =>
  linesOf(c.text.join('\n')).map((l) => ({
    ...l,
    words: l.words.map((w) => ({ ...w, sure: c.low?.some((x) => w.text.includes(x)) ? 40 : w.sure })),
  }))
/** A field that is not certain gets a ~ in front, so that one look shows both. */
const flat = (o: object | undefined) =>
  o &&
  Object.fromEntries(
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => [k, v && typeof v === 'object' && 'sure' in v ? (v.sure ? v.value : `~${v.value}`) : v]),
  )
const short = (p: Picture): Record<string, unknown> => {
  const { line: _, ...notice } = (flat(p.notice) ?? {}) as Record<string, unknown>
  return {
    kind: p.kind,
    ...(p.ticket ? { ticket: flat(p.ticket) } : {}),
    ...(p.hotel ? { hotel: flat(p.hotel) } : {}),
    ...(p.bill ? { bill: flat(p.bill) } : {}),
    ...(p.notice ? { notice } : {}),
    ...(p.timetable
      ? {
          timetable: {
            ...(p.timetable.place ? { place: p.timetable.place.value } : {}),
            rows: p.timetable.rows.map((r) =>
              [r.to, r.time, ...(r.name ? [r.name] : [])].map((x, i) => (i === 1 && !r.sure ? `~${x}` : x)),
            ),
          },
        }
      : {}),
    ...(p.menu ? { menu: p.menu.items.map((i) => [i.name, i.sure ? i.price : `~${i.price}`]) } : {}),
    ...(p.sign && p.kind === 'sign' ? { sign: p.sign.lines.map((l) => [l.text, l.spoken ?? null, l.means ?? null]) } : {}),
  }
}
for (const [name, rows] of Object.entries(ROWS as Record<string, Case[]>))
  describe(`pictures: ${name}`, () => {
    it.each(rows.map((r) => [r.id, r] as const))('%s', (_, r) => {
      expect(short(see(lines(r), { today: r.today ?? TODAY }))).toEqual(r.want)
    })
  })

/** What the reading programme really gave for 19 papers and for 40 drawn pictures, each word with its place and sureness. */
const seen = (p: Picture): Record<string, unknown> => ({
  kind: p.kind,
  ...(p.ticket ? { ticket: flat(p.ticket) } : {}),
  ...(p.hotel ? { hotel: flat(p.hotel) } : {}),
  ...(p.bill ? { bill: flat(p.bill) } : {}),
  ...(p.notice ? { notice: flat(p.notice) } : {}),
  ...(p.timetable ? { rows: p.timetable.rows.map((r) => [r.name ?? r.to, `${r.sure ? '' : '~'}${r.time}`, r.note ?? '']) } : {}),
  ...(p.menu ? { menu: p.menu.items.map((i) => [i.name, i.sure ? i.price : `~${i.price}`]) } : {}),
  ...(p.kind === 'sign' ? { means: p.sign?.lines.flatMap((l) => (l.means ? [[l.text, l.means]] : [])) } : {}),
})
for (const [name, rows] of Object.entries(READ as Record<string, Read[]>))
  describe(`really read: ${name}`, () => {
    it.each(rows.map((r) => [r.id, r] as const))('%s', (_, r) => {
      expect(seen(see(r.lines.map(unpack), { today: r.today }))).toEqual(r.want)
    })
  })
const say = (s: string) => see(linesOf(s), { today: '2027-01-04' })
describe('what must never happen', () => {
  it('a delay that is told wins over the hours beside it', () => {
    const s = 'Train No. 20549 is RESCHEDULED and will leave at 00:40 hrs on 06.01.2027 (late by 3 hrs 30 mins) due to late running.'
    expect(say(s).notice?.mins).toEqual({ value: 210, sure: true })
  })
  it('a delay of more than a day is never certain', () => {
    expect(say('Train No. 20549 is running late by 40 hours.').notice?.mins?.sure).not.toBe(true)
  })
  it('a cancellation paper never says booked, and the refund is no price', () => {
    const t = say(
      'e-Ticket Cancellation Details\nPNR No. 2630917745\nTrain No. / Name 12462 / DEMO EXP\n1. KABIR DEMO CNF/B2/33 CANMOD\nRefund Amount Rs. 725.00',
    ).ticket
    expect(t?.status?.value).toBe('cancelled')
    expect([t?.price, t?.seat]).toEqual([undefined, undefined])
  })
})

describe('a ticket that is hard to read', () => {
  const ticket = (t: string) => see(linesOf(t, 80), { today: '2031-01-08', kind: 'ticket' }).ticket
  it.each(['Coach\nD4\nSeat\n45', 'Coach D4 | Seat 45', 'Seat 45 Coach D4', 'Coach D4   Seat No 45'])('finds the seat in "%s"', (s) => {
    expect(ticket(`Train 90005\nDate 09/01/2031 Dep 14:15\n${s}`)?.seat?.value).toBe('D4 45')
  })
  it('gives no seat to somebody on the waiting list, whatever else stands there', () => {
    expect(ticket('Train 90005\nCoach D4 Seat 45 Status: WL 12')?.seat).toBeUndefined()
  })
  it('shows the only day and hour when the words around them are in other letters, and never as certain', () => {
    const t = ticket('IR er gag Ticket\nq: REE deb: gol\nara fafer: 13/01/2031 5: 14:00\nie dar: 21 fam: 515 30')
    expect(t?.date).toEqual({ value: '2031-01-13', sure: false })
    expect(t?.dep).toEqual({ value: '14:00', sure: false })
  })
  it('does not choose between two days it cannot name', () => {
    expect(ticket('Ticket\nara fafer: 13/01/2031\nqeb gol: 11/01/2031')?.date).toBeUndefined()
  })
  it('names the other flight of one booking, and the days on the paper', () => {
    const t = see(linesOf('IndiGo Itinerary PNR: ABC2DE\n6E 9001 IXA to CCU 19/01/2031 12:05\n6E 9002 CCU to GAU 20/01/2031 16:35'), {
      today: '2031-01-08',
      kind: 'ticket',
    }).ticket
    expect(t?.number?.sure).toBe(false)
    expect([t?.number?.value, ...(t?.also?.numbers ?? [])].map((x) => x?.replace(/\W/g, '')).sort()).toEqual(['6E9001', '6E9002'])
    expect(t?.also?.days).toEqual(['2031-01-19', '2031-01-20'])
  })
})
