import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { listsFor } from '../../src/core/checklists'
import { addDays, istToMs } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import { rideDues } from '../../src/core/glance'
import { buildPlan, focusAt } from '../../src/core/planner'
import { daysLater, daysSay, goesToday } from '../../src/core/rough'
import type { JourneyRow } from '../../src/core/shelf'
import { ticketId } from '../../src/core/tickets'
import { type Town, townOf } from '../../src/journey/atlas'
import { preview, threadOf } from '../../src/journey/change'
import { packOf } from '../../src/journey/pack'
import { dayIndex, legsOf, write } from '../../src/journey/plan'
import { atHome, daysDone, holdSay, isHome, leftOver, ridesOn, rivals, seeNow, stayOf, titled, titleOf } from '../../src/journey/rides'

/** What two testers saw on a journey of their own: one day, one ride, one truth. */
const make = (from: string, list: [string, number][], start: string, o: Partial<JourneyRow> = {}): JourneyRow => {
  const days = write(
    list.map(([n, days]) => ({ town: townOf(n) as Town, onlyState: false, days })),
    start,
    townOf(from) as Town,
    { back: true, ...o },
  )
  return { id: 'x', title: titleOf(days), from, back: true, createdAt: 0, updatedAt: 0, ...o, days }
}
const hills = make(
  'Mumbai',
  [
    ['Manali', 2],
    ['Kullu', 2],
  ],
  '2027-03-05',
  { by: 'bus' },
)
const ticket = (legId: string, date: string, o: Partial<TicketRow> = {}): TicketRow => ({
  id: ticketId(legId, 0),
  legId,
  title: '',
  date,
  status: 'booked',
  pnr: 'AB1234',
  note: '',
  costInr: null,
  option: 0,
  files: [],
  updatedAt: 1,
  ...o,
})
const at = (j: JourneyRow, when: string, tickets: TicketRow[] = []) => {
  const pack = packOf(j)
  const [d = '', h = ''] = when.split('T')
  return bookings(pack, buildPlan(pack, []), tickets, istToMs(d, h))
}
const legs = packOf(hills).legs
const home = legs.at(-1) as (typeof legs)[number]
const hop = legs[1] as (typeof legs)[number]
const on = (j: JourneyRow, when: string, tickets: TicketRow[] = []) => {
  const date = when.slice(0, 10)
  return ridesOn(j, at(j, when, tickets), dayIndex(j.days, date), date)
}

describe('the day a ride leaves', () => {
  it('says today, with the number and the hour of the ticket', () => {
    const t = ticket(home.id, home.date, { boardAt: '18:00', note: 'seat 4' })
    for (const h of ['08:30', '16:00']) {
      const r = on(hills, `${home.date}T${h}`, [t])
      expect(r.today.map((b) => b.leg.id)).toEqual([home.id])
      expect(holdSay(r.today[0] as never, istToMs(home.date, h))).toBe('Booked, AB1234, leaves at 18:00.')
      expect(goesToday(r.today[0] as never, istToMs(home.date, h))).toBe(true)
    }
    expect(holdSay(on(hills, `${home.date}T20:00`, [t]).today[0] as never, istToMs(home.date, '20:00'))).toContain('left at 18:00')
  })
  it('without an hour it is today until the day is over, and never behind him', () => {
    for (const h of ['00:30', '13:00', '23:30']) {
      const b = at(hills, `${hop.date}T${h}`).find((x) => x.leg.id === hop.id) as ReturnType<typeof at>[number]
      expect(goesToday(b, istToMs(hop.date, h))).toBe(true)
      expect(b.say).not.toMatch(/has left|\d\d:\d\d/)
    }
  })
  it('a ticket for another day than the plan stands on its own day', () => {
    const early = hills.days[dayIndex(hills.days, home.date) - 1]?.date as string
    const r = on(hills, `${early}T09:00`, [ticket(home.id, early)])
    const b = r.today.find((x) => x.leg.id === home.id)
    expect(b && holdSay(b, istToMs(early, '09:00'))).toContain('The plan says')
  })
})

describe('leaving and arriving', () => {
  it('are the same in the plan, in the list of today and on the ticket', () => {
    const t = threadOf(hills, '2027-02-01')
    const all = legsOf(hills.days)
    expect(all.map((l) => stayOf(l, hills.days))).toEqual(t.halts.map((h) => [h.arr, h.dep]))
    at(hills, '2027-02-01T09:00').forEach((b, i) => {
      expect(b.date).toBe(i ? t.halts[i - 1]?.dep : hills.days[0]?.date)
    })
    expect(daysSay(at(hills, '2027-02-01T09:00').at(-1) as never)).toMatch(/^Leave .* Mar, home on .* Mar$/)
  })
  it('a ride of more than a day is never "next day", and a short flight has no day', () => {
    for (const o of [home.primary, ...home.planB]) {
      const [a, b] = (o.rough ?? { hours: [0, 0] }).hours
      if (a >= 29) expect(daysLater(o)).not.toBe(' next day')
      if (b <= 8) expect(daysLater(o)).toBe('')
    }
    expect(daysLater(home.primary)).toBe(' 2 days later')
  })
})

it('what was not ticked stays while he is in that town, and is seen on the day he sees it', () => {
  const j = make(
    'Mumbai',
    [
      ['Jaipur', 3],
      ['Udaipur', 1],
    ],
    '2027-03-05',
  )
  const first = j.days.findIndex((d) => d.stops.some((s) => s.town === 'Jaipur' && !s.on))
  const names = j.days[first]?.stops[0]?.see.map((x) => x.name) ?? []
  expect(names.length).toBeGreaterThan(0)
  expect(leftOver(j.days, first + 1, 'Jaipur', first + 1).map((x) => x.name)).toEqual(names)
  // Looking ahead, what is planned for today is not late yet.
  expect(leftOver(j.days, first + 1, 'Jaipur', first)).toEqual([])
  const days = seeNow(j.days, first + 1, 0, leftOver(j.days, first + 1, 'Jaipur', first + 1)[0] as never)
  expect(days[first + 1]?.stops[0]?.see.at(-1)).toEqual({ name: names[0], done: true })
  expect(leftOver(days, first + 1, 'Jaipur', first + 1).map((x) => x.name)).toEqual(names.slice(1))
  const next = j.days.findIndex((d) => d.stops.some((s) => s.town === 'Udaipur' && !s.on))
  expect(leftOver(j.days, next, 'Udaipur', next)).toEqual([])
})

describe('home', () => {
  const end = hills.days.at(-1)?.date as string
  it('is reached when he says so, and then nothing is left to do', () => {
    expect(isHome(hills, end)).toBe(false)
    const done = { ...hills, home: end }
    expect(isHome(done, end)).toBe(true)
    expect(daysDone(done)).toBe(hills.days.length)
    const p = packOf(done)
    const now = istToMs(end, '21:00')
    expect(listsFor(p, buildPlan(p, []), now, end)).toEqual([])
    expect(packOf({ ...done, home: undefined }).home).toBeUndefined()
  })
})

describe('lists', () => {
  const list = (j: JourneyRow) => {
    const p = packOf(j)
    return JSON.stringify(listsFor(p, buildPlan(p, []), istToMs('2027-02-01', '09:00'), '2027-02-01'))
  }
  it('have a bag for where he goes', () => {
    expect(list(hills)).toContain('Himachal Pradesh')
    expect(list(hills)).not.toMatch(/Sikkim|[Pp]ermit|passport photos/)
    expect(list(make('Pune', [['Panaji', 2]], '2027-05-05'))).not.toMatch(/Down jacket|Sikkim/)
    expect(list(make('Kolkata', [['Kohima', 2]], '2027-05-05'))).toMatch(/Permit counters/)
  })
  it('name each ride from and to, and never an hour nobody gave', () => {
    const p = packOf(hills)
    const now = istToMs(hills.days[0]?.date as string, '22:30')
    const plan = buildPlan(p, [])
    const dues = rideDues({
      pack: p,
      line: [],
      now,
      done: new Set(),
      focus: focusAt([], now, new Set()),
      bookings: bookings(p, plan, [], now),
      dues: [],
      checks: new Set(),
    })
    expect(dues.map((d) => d.title)).toEqual(legs.map((l) => `Book: Bus, ${l.from} to ${l.to}`))
    expect(JSON.stringify(dues.map((d) => [d.say, d.why]))).not.toMatch(/\d\d:\d\d/)
    expect(dues[0]?.say).toBe('It leaves today.')
  })
})

describe('the first day', () => {
  const start = hills.days[0]?.date as string
  it('is still at home until he says that he has left', () => {
    const j = make(
      'Delhi',
      [
        ['Jaipur', 2],
        ['Udaipur', 2],
      ],
      '2027-03-05',
    )
    expect(atHome(j, '2027-03-05')).toBe(true)
    expect(threadOf(j, '2027-03-05').halts.every((h) => h.when === 'next')).toBe(true)
    expect(threadOf({ ...j, out: 'left' }, '2027-03-05').halts[0]?.when).toBe('here')
    expect(atHome(j, '2027-03-06')).toBe(false)
    expect(atHome({ ...j, out: 'no' }, '2027-03-06')).toBe(true)
  })
  it('can move to tomorrow, and the way out can be another one', () => {
    const p = preview(hills, start, [{ do: 'start', by: 1 }])
    expect(p.laid.cannot).toBeUndefined()
    expect(p.row.days[0]?.date).toBe(addDays(start, 1))
    expect(preview(hills, start, [{ do: 'ride', by: 'train', place: 'Manali' }]).laid.cannot).toBeUndefined()
    expect(preview({ ...hills, out: 'left' }, start, [{ do: 'start', by: 1 }]).laid.cannot).toBeTruthy()
  })
})

it('two journeys on the same days know of each other, until one is over', () => {
  const a = { ...hills, id: 'a' }
  const b = { ...make('Pune', [['Panaji', 3]], '2027-03-06'), id: 'b' }
  expect(rivals(a, [a, b], '2027-03-06').map((x) => x.id)).toEqual(['b'])
  expect(rivals(a, [a, { ...b, home: '2027-03-07' }], '2027-03-07')).toEqual([])
  expect(rivals(a, [a, { ...make('Pune', [['Panaji', 3]], '2027-06-06'), id: 'b' }], '2027-03-06')).toEqual([])
})
it('the name follows the places, unless he wrote it himself', () => {
  const now = preview(hills, '2027-02-01', [{ do: 'remove', place: 'Kullu' }]).row.days
  expect(titled(hills.title, hills.days, now)).toBe('Manali')
  expect(titled('Snow with Asha', hills.days, now)).toBe('Snow with Asha')
})
