import { describe, expect, it } from 'vitest'
import { answer } from '../../src/ask/answer'
import { addDays, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { sitsIn } from '../../src/core/rough'
import type { JourneyRow } from '../../src/core/shelf'
import { ticketId } from '../../src/core/tickets'
import { hop, hopWords, type Town, townOf } from '../../src/journey/atlas'
import { preview, threadOf } from '../../src/journey/change'
import { packOf } from '../../src/journey/pack'
import { dayIndex, legsOf, write } from '../../src/journey/plan'
import { landedOn, leftOver, ridesOn } from '../../src/journey/rides'
import type { Change } from '../../src/journey/route'
import { tripAt } from '../ask-trip'

/** What a tester saw who rode by bus and spoke Hindi, Marathi and Hinglish: where he is after a ride, and where it all ends. */
const make = (list: [string, number][], o: Partial<JourneyRow> = {}): JourneyRow => ({
  id: 'x',
  title: '',
  from: 'Pune',
  by: 'bus',
  back: true,
  createdAt: 0,
  updatedAt: 0,
  ...o,
  days: write(
    list.map(([n, days]) => ({ town: townOf(n) as Town, onlyState: false, days })),
    '2027-03-05',
    townOf('Pune') as Town,
    { back: true, by: 'bus', ...o },
  ),
})
const caves = (o: Partial<JourneyRow> = {}) =>
  make(
    [
      ['Nashik', 2],
      ['Ellora', 2],
      ['Chhatrapati Sambhajinagar', 1],
    ],
    o,
  )
const leg = (j: JourneyRow, to: string) => packOf(j).legs.find((l) => l.to === to) as ReturnType<typeof packOf>['legs'][number]
const ticket = (j: JourneyRow, to: string, boardAt: string): TicketRow => {
  const l = leg(j, to)
  return {
    id: ticketId(l.id, 0),
    legId: l.id,
    option: 0,
    title: '',
    date: l.date,
    status: 'booked',
    pnr: '',
    note: '',
    costInr: null,
    files: [],
    updatedAt: 1,
    boardAt,
  }
}
const on = (j: JourneyRow, when: string, tickets: TicketRow[] = []) =>
  tripAt(packOf(j, tickets), istToMs(when.slice(0, 10), when.slice(11)), { tickets })
const ask = (q: string, t: ReturnType<typeof on>) => {
  const r = answer(q, t)
  if (!('answer' in r)) throw new Error(`a change, and no answer: ${JSON.stringify(r)}`)
  return r.answer
}
const SLEEP = ['आज रात कहां सोना है', 'aaj raat kahan sona hai', 'where do I sleep tonight', 'आज रात्री कुठे झोपायचं']
const THERE = [
  'एलोरा पहुंच गया',
  'पहुँच गई',
  'मैं एलोरा में हूँ',
  'ellora pahunch gaya',
  'pahunch gaye',
  'main ellora me hu',
  'वेरूळला पोहोचलो',
  'मी वेरूळमध्ये आहे',
  'ellora la pohochlo',
  'I am in Ellora',
  'reached Ellora',
  'we have arrived in Ellora',
]

describe('after the ride', () => {
  const j = caves()
  const day = leg(j, 'Ellora').date
  const t = ticket(j, 'Ellora', '14:15')
  const at = (h: string, row = j) => on(row, `${day}T${h}`, [t])
  it.each(SLEEP)('he sleeps where the bus brings him: %s', (q) => {
    for (const h of ['10:00', '16:00', '19:30', '23:00']) {
      const a = ask(q, at(h))
      expect(a.say, h).toBe('In Ellora, tonight. No hotel is saved yet.')
      expect(a.acts.map((x) => x.label)).toContain('Write down my hotel')
    }
  })
  it('a bus that rides through the night is his bed', () => {
    const late = on(j, `${day}T20:00`, [ticket(j, 'Ellora', '23:30')])
    expect(ask(SLEEP[0] as string, late).say).toMatch(/^On the way to Ellora/)
  })
  it('he is there once the latest guess is over, and not before', () => {
    const land = (h: string, row = j) => {
      const now = at(h, row)
      return landedOn(ridesOn(row, now.bookings, dayIndex(row.days, day), day, sitsIn(now.bookings, now.now)), now.now)?.leg.to
    }
    expect(['10:00', '16:00', '19:00'].map((h) => land(h))).toEqual([undefined, undefined, undefined])
    expect(land('19:30')).toBe('Ellora')
    expect(ask('where am I', at('10:00')).say).toContain('In Nashik')
    expect(ask('where am I', at('16:00')).say).toContain('On the way to Ellora')
    expect(ask('where am I', at('19:30')).say).toContain('In Ellora')
    // He says so himself, before the guess.
    const told = caves({ told: { [t.legId as string]: { there: istToMs(day, '16:30') } } })
    expect(land('16:40', told)).toBe('Ellora')
    expect(ask('where am I', at('16:40', told)).say).toContain('In Ellora')
  })
  it.each(THERE)('"%s" is understood, and counts with one tap', (q) => {
    for (const h of ['12:00', '16:00']) {
      const a = ask(q, at(h))
      expect(a.say).toBe('Good. Then you are in Ellora from now on.')
      expect(a.acts[0]).toEqual({ label: 'I am in Ellora', act: { do: 'there', leg: t.legId, town: 'Ellora' } })
    }
    expect(ask(q, at('19:30')).say).toBe('Yes, you are in Ellora. The plan has you there, too.')
  })
  it.each([
    'ellora bus reached?',
    'when do I reach Ellora',
    'अभी एलोरा नहीं पहुंचा',
    'Ellora ki bus pahunch gayi kya',
    'I reached Ellora but I have fever',
  ])('"%s" is something else', (q) => expect(ask(q, at('16:00')).acts.some((x) => x.act.do === 'there')).toBe(false))
  it('without an hour he is on the way from the moment he says so, and there when he says so', () => {
    const id = leg(j, 'Ellora').id
    const said = (x: { left?: number; there?: number }) => on(caves({ told: { [id]: x } }), `${day}T15:00`)
    const left = said({ left: istToMs(day, '13:00') })
    expect(sitsIn(left.bookings, left.now)?.leg.to).toBe('Ellora')
    const there = said({ there: istToMs(day, '14:50') })
    expect(sitsIn(there.bookings, there.now)).toBeUndefined()
    expect(ask(SLEEP[2] as string, there).say).toContain('In Ellora')
  })
  it('what he said of a ride is forgotten when the plan moves that ride to a later day', () => {
    const o = caves({ told: { [leg(j, 'Ellora').id]: { there: istToMs(addDays(day, -2), '14:50') } } })
    expect(leg(o, 'Ellora').primary.rough?.there).toBeUndefined()
  })
  it('a change then begins in the town he is in', () => {
    const th = threadOf(j, day, [], { arrived: 'Ellora' })
    expect(th.halts.map((h) => h.when)).toEqual(['past', 'here', 'next', 'next'])
    expect(preview(j, day, [{ do: 'stay', by: 1 }], [], new Set(), { arrived: 'Ellora' }).laid.say).toBe('1 day more in Ellora')
  })
  it('on the way home his bed is at home', () => {
    const h = leg(j, 'Pune')
    const a = ask(SLEEP[0] as string, on(j, `${h.date}T19:00`, [ticket(j, 'Pune', '12:00')]))
    expect(a.say).toBe('At home in Pune, by your plan.')
  })
})

describe('everything later, and tomorrow', () => {
  const j = caves()
  const day = leg(j, 'Ellora').date
  const starts = (c: Change[], today = day) => legsOf(preview(j, today, c).row.days).map((l) => l.stop.town)
  const ends = (c: Change[], today = day) => preview(j, today, c).moves.end
  it('two days later is two days later', () => {
    const was = j.days.at(-1)?.date as string
    expect(ends([{ do: 'shift', by: 2 }])).toEqual({ was, now: addDays(was, 2) })
    expect(starts([{ do: 'shift', by: 2 }])).toEqual(legsOf(j.days).map((l) => l.stop.town))
    // Before he has left, the first day moves.
    const first = preview(j, '2027-03-01', [{ do: 'shift', by: 2 }])
    expect(first.row.days[0]?.date).toBe('2027-03-07')
  })
  it('"I leave tomorrow" is a day more when the ride is for today', () => {
    const p = preview(j, day, [{ do: 'leave', when: 'tomorrow' }])
    expect(p.laid.cannot).toBeUndefined()
    expect(daysIn(p.row, 'Ellora')[0]).toBe(addDays(daysIn(j, 'Ellora')[0] as string, 1))
    // On the day before, it is the plan he has.
    expect(preview(j, addDays(day, -1), [{ do: 'leave', when: 'tomorrow' }]).row.days.length).toBeLessThanOrEqual(j.days.length)
  })
  it('and on the day of the way home, as long as he has not left', () => {
    const last = leg(j, 'Pune').date
    const p = preview(j, last, [{ do: 'leave', when: 'tomorrow' }])
    expect(p.laid.cannot).toBeUndefined()
    expect(p.moves.end.now).toBe(addDays(last, 1))
    expect(preview(j, last, [{ do: 'leave', when: 'tomorrow' }], [], new Set(), { riding: 'Pune' }).laid.cannot).toContain(
      'on the way home',
    )
  })
  it('at home on the first day it moves the first day', () => {
    expect(preview(j, '2027-03-05', [{ do: 'leave', when: 'tomorrow' }]).row.days[0]?.date).toBe('2027-03-06')
  })
})
const daysIn = (j: Pick<JourneyRow, 'days'>, town: string) =>
  j.days.flatMap((d) => (d.stops.some((s) => s.town === town && !s.on && !s.home) ? [d.date] : []))

describe('another end', () => {
  const j = caves()
  const day = leg(j, 'Ellora').date
  it('is the way home to another town, and no stop more', () => {
    const p = preview(j, day, [{ do: 'home', place: 'Mumbai' }])
    expect(p.laid.say).toBe('Home to Mumbai, not Pune')
    const legs = legsOf(p.row.days)
    expect(legs.map((l) => [l.stop.town, Boolean(l.stop.home)])).toEqual([
      ['Nashik', false],
      ['Ellora', false],
      ['Chhatrapati Sambhajinagar', false],
      ['Mumbai', true],
    ])
    const way = packOf(p.row as JourneyRow).legs.at(-1)
    expect([way?.to, way?.primary.rough?.home]).toEqual(['Mumbai', true])
  })
  it('a ticket to the old end is named before anything is saved', () => {
    const l = leg(j, 'Pune')
    const p = preview(
      j,
      day,
      [{ do: 'home', place: 'Mumbai' }],
      [{ id: 't', title: 'Bus to Pune', from: l.from, to: 'Pune', date: l.date }],
    )
    expect(p.laid.broken.map((b) => b.knot.id)).toEqual(['t'])
  })
  it('can be the last place, and says so when it is the end already', () => {
    const p = preview(j, day, [{ do: 'home', place: 'Chhatrapati Sambhajinagar' }])
    expect(legsOf(p.row.days).at(-1)?.stop).toMatchObject({ town: 'Chhatrapati Sambhajinagar' })
    expect(p.row.days.some((d) => d.stops.some((s) => s.home))).toBe(false)
    expect(preview(j, day, [{ do: 'home', place: 'Pune' }]).laid.cannot).toBe('The journey ends in Pune already.')
  })
})

describe('what there is to see stands in its own town', () => {
  const TEMPLE = 'Kailasa Temple, Ellora'
  const where = (j: Pick<JourneyRow, 'days'>) =>
    j.days.flatMap((d) => d.stops.flatMap((s) => (s.see.some((x) => x.name === TEMPLE) ? [s.town] : [])))
  it('in a new plan, also when the town next to it comes first', () => {
    const j = make([
      ['Chhatrapati Sambhajinagar', 2],
      ['Ellora', 1],
    ])
    expect(where(j)).toEqual(['Ellora'])
    expect(j.days.flatMap((d) => d.stops.flatMap((s) => (s.see.length ? [s.town] : [])))).toContain('Chhatrapati Sambhajinagar')
  })
  it('in a town he adds later', () => {
    const j = make([
      ['Nashik', 2],
      ['Chhatrapati Sambhajinagar', 2],
    ])
    expect(where(j)).toEqual(['Chhatrapati Sambhajinagar'])
    const p = preview(j, '2027-03-05', [{ do: 'add', place: 'Ellora', before: 'Chhatrapati Sambhajinagar' }])
    expect(where(p.row)).toEqual(['Ellora'])
    // What he has seen stays where he saw it.
    for (const d of j.days) for (const s of d.stops) for (const x of s.see) if (x.name === TEMPLE) x.done = true
    expect(where(preview(j, '2027-03-05', [{ do: 'add', place: 'Ellora', before: 'Chhatrapati Sambhajinagar' }]).row)).toEqual([
      'Chhatrapati Sambhajinagar',
    ])
  })
  it('a plan from before still offers it on the day he is there', () => {
    const j = make([
      ['Ellora', 1],
      ['Chhatrapati Sambhajinagar', 1],
    ])
    const old = j.days.map((d) => ({
      ...d,
      stops: d.stops.map((s) => ({ ...s, see: s.town === 'Ellora' ? [] : s.home ? s.see : [{ name: TEMPLE }] })),
    }))
    const i = old.findIndex((d) => d.stops.some((s) => s.town === 'Ellora'))
    expect(leftOver(old, i, 'Ellora', i).map((x) => x.name)).toEqual([TEMPLE])
  })
})

describe('stations', () => {
  it('knows the one of Chhatrapati Sambhajinagar', () => {
    const [a, b] = [townOf('Nashik') as Town, townOf('Chhatrapati Sambhajinagar') as Town]
    expect(hopWords(hop(a, b, 'train'))).not.toContain('I know no station')
  })
  it('a day names what stands on it, and not its town twice', () => {
    const j = make([['Chhatrapati Sambhajinagar', 1]])
    const day = j.days[0] as JourneyRow['days'][number]
    expect(day.stops[0]?.see.length).toBeGreaterThan(1)
    const a = ask('is the museum open today', on(j, `${day.date}T10:00`))
    const said = [a.say, ...(a.more ?? [])].join(' ').match(/In your plan that day: (.*)\./)?.[1] ?? ''
    expect(said).not.toMatch(/(Chhatrapati Sambhajinagar)(, | and )\1/)
    expect(said).toContain(day.stops[0]?.see[0]?.name)
  })
})
