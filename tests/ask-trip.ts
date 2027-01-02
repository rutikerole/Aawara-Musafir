/** The invented trip that the tests of "Ask Musafir" are asked about. Nothing in it is from a real journey. */
import { readFileSync } from 'node:fs'
import type { AskTrip } from '../src/ask/answer'
import type { Answer } from '../src/ask/types'
import { readBody } from '../src/core/body'
import { bookings, phaseOf } from '../src/core/bookings'
import { addDays, istDate, istToMs, tripDay } from '../src/core/clock'
import type { MoneyRow, TicketRow } from '../src/core/db'
import { stillOpen } from '../src/core/glance'
import { buildPlan, dayAt, focusAt, moments, type PlanOp, settle } from '../src/core/planner'
import type { JourneyRow } from '../src/core/shelf'
import { boarding } from '../src/core/tickets'
import { STATE_CODES, type Streets, type TripPack } from '../src/core/types'
import HELP from '../src/data/help.json'
import { gateOf, type Town, townOf } from '../src/journey/atlas'
import { packOf } from '../src/journey/pack'
import { write } from '../src/journey/plan'
import { fixture } from './fixture'

const ORDER = [...STATE_CODES].sort()
/** Where day n ends: the best known town of each state, in alphabetical order of the states. Day 0 is home. */
const HOME = townOf('Nagpur') as Town
const towns = [HOME, ...ORDER.map((c) => gateOf(c)), HOME]
const spot = (t: Town) => ({ name: t.name, lat: t.lat, lng: t.lng })

/** The invented trip of the fixture, with real towns, a way home, and everything a real trip file can carry. */
function rich(): TripPack {
  const p = fixture()
  const last = p.legs.at(-1)!
  const end = p.days.at(-1)!
  const date = addDays(end.date, 1)
  p.legs.push({ ...structuredClone(last), id: 'T29', day: 29, date })
  p.days.push({
    ...structuredClone(end),
    day: 29,
    date,
    title: 'Home',
    timeline: end.timeline.map((x) => ({ ...x, ...(x.legId ? { legId: 'T29' } : {}) })),
  })
  for (const l of p.legs) {
    const [a, b] = [towns[l.day - 1]!, towns[l.day]!]
    l.from = a.name
    l.to = b.name
    for (const o of [l.primary, ...l.planB]) {
      o.from = spot(a)
      if (o.onward?.to) o.onward.to = spot(b)
      else o.to = spot(b)
    }
  }
  const t29 = p.legs.at(-1)!
  t29.states = []
  t29.primary = { ...t29.primary, number: '90029', name: 'Test Express 29' }
  // One night on board: a train that leaves at nine and comes in before six.
  const night = p.legs.find((l) => l.id === 'T12')!
  Object.assign(night.primary, { dep: '21:00', arr: '05:30', arrDayOffset: 1, durationMin: 510 })
  // Two that nobody has looked up: a bus, and a flight whose hour stands only on the ticket.
  const open = { number: null, dep: null, arr: null, arrDayOffset: 0, durationMin: null, book: { rule: 'any', where: 'at the counter' } }
  Object.assign(p.legs.find((l) => l.id === 'T20')!.primary, { ...open, mode: 'bus', name: 'Hill bus' })
  Object.assign(p.legs.find((l) => l.id === 'T22')!.primary, { ...open, mode: 'flight', name: 'Test Air', number: 'XY 1234' })
  for (const d of p.days) {
    const to = towns[d.day]!
    d.base = to.name
    d.title = d.day === 29 ? 'The way home' : `On to ${to.name}`
    if (d.day === 29) Object.assign(d, { states: [], stay: null, showDriver: null })
    if (d.stay) Object.assign(d.stay, { lat: to.lat, lng: to.lng })
    d.weather = {
      minC: 10 + (d.day % 5),
      maxC: 24 + (d.day % 5),
      text: 'Fog in the morning, sun after that.',
      confidence: 'single',
      sourceIds: ['t1'],
    }
    d.cash = 'Take out cash at the station. The next ATM is far.'
    d.network = 'Jio and Airtel work in the town.'
    if (d.day % 2) d.eat = [{ dish: 'Lemon rice', where: 'Test Canteen', note: 'Opens at seven.', confidence: 'single', sourceIds: ['t1'] }]
    const see = d.timeline.find((x) => x.kind === 'see')!
    const from = towns[d.day - 1]!
    Object.assign(see, {
      text: 'Walk around the old fort',
      place: 'Old Fort',
      lat: from.lat,
      lng: from.lng,
      ...(d.day > 1 ? { state: ORDER[d.day - 2] } : {}),
      ...(d.day % 3 === 0 ? { shut: ['Fri'] } : {}),
    })
  }
  const d12 = p.days.find((d) => d.day === 12)!
  d12.timeline = d12.timeline.filter((x) => x.kind !== 'sleep').map((x) => (x.legId ? { ...x, at: '21:00', mins: 510 } : x))
  p.days.find((d) => d.day === 7)!.risks = ['No alcohol: the state is dry.']
  p.permits = [
    {
      state: 'NL',
      name: 'Inner Line Permit',
      needed: true,
      portal: 'https://ilp.nagaland.gov.in',
      feeInr: 50,
      documents: ['photo ID', 'one photo'],
      entryOn: p.days[17]!.date,
      coversDays: 5,
      ifRefusedOrLate: 'Go to the test office in the morning and ask for the permit at the counter.',
      confidence: 'single',
      sourceIds: ['t1'],
    },
    { state: 'SK', name: 'Entry', needed: false, validity: 'Only some border areas ask for one.', confidence: 'single', sourceIds: ['t1'] },
  ]
  const g = towns[5]!
  const streets: Streets = {
    at: [g.lat, g.lng],
    roads: [],
    water: [],
    pois: [
      ['p', 300, 0, 'Test Medical'],
      ['a', 0, 500, 'Test Bank ATM'],
      ['h', 900, 0, 'Test Hospital'],
      ['w', 100, 100, ''],
    ],
  }
  p.streets = { 5: streets }
  return p
}
const row = (n: number, option: number, o: Partial<TicketRow>): TicketRow => ({
  id: `t-T${n}-${option}`,
  legId: `T${n}`,
  title: `Test Express ${n}`,
  date: addDays('2026-12-31', n - 1),
  status: 'booked',
  pnr: '',
  note: '',
  costInr: null,
  option,
  files: [],
  updatedAt: 1,
  ...o,
})
const TICKETS = [
  row(5, 0, { pnr: '4440001115', note: 'S4 23' }),
  row(6, 0, { pnr: '4440001116', status: 'waitlisted', note: 'WL 12' }),
  row(7, 0, { pnr: '4440001117', date: '2027-01-04' }),
  row(9, 0, { status: 'cancelled', pnr: '4440001119' }),
  row(12, 0, { pnr: '4440001112', note: 'B2 41', costInr: 1480 }),
]
const paid = (day: number, time: string, amount: number, tag: string, note: string): MoneyRow => ({
  at: istToMs(addDays('2026-12-31', day - 1), time),
  amount,
  tag,
  note,
  cash: true,
})
const MONEY = [
  paid(1, '08:00', 250, 'Food', 'dinner'),
  paid(2, '12:00', 1200, 'Bed', 'room'),
  paid(4, '10:00', 340, 'Local', 'auto'),
  paid(5, '07:30', 90, 'Food', 'breakfast'),
  paid(5, '08:30', 40, 'Food', 'tea'),
]
const BEDS = new Map([
  [5, { name: 'Hotel Test', phone: '9000000001', date: '2027-01-04' }],
  [7, { name: 'Old Booking', phone: '', date: '2027-01-05' }],
])
/** The same bed with everything that stands on the paper of the hotel, and a flight ticket that knows its hour. */
const PAPERS = {
  tickets: [...TICKETS, row(22, 0, { title: 'Test Air', pnr: 'QW12ER', boardAt: '10:45' })],
  beds: new Map([[5, { ...BEDS.get(5)!, address: '7 Lake Street, Raipur', ref: 'HT-5521', price: 1900 }]]),
}

export interface Setting {
  ops?: PlanOp[]
  done?: string[]
  tickets?: TicketRow[]
  beds?: AskTrip['beds']
  money?: MoneyRow[]
}
export function tripAt(whole: TripPack, now: number, o: Setting = {}): AskTrip {
  const ops = o.ops ?? []
  const tickets = o.tickets ?? []
  const done = new Set(o.done ?? [])
  const pack = boarding(settle(whole, ops), tickets)
  const plan = buildPlan(pack, ops)
  const line = moments(pack, plan, { now, done })
  const today = istDate(now)
  const rides = stillOpen(bookings(pack, plan, tickets, now), line, now, done)
  return {
    pack,
    ops,
    plan,
    line,
    now,
    today,
    done,
    tickets,
    dayNo: tripDay(now, pack.startDate),
    day: dayAt(plan, now),
    focus: focusAt(line, now, done),
    bookings: rides,
    body: readBody([], now),
    money: (o.money ?? []).filter((m) => m.at <= now),
    beds: o.beds ?? new Map(),
    phase: phaseOf(pack, plan, line, rides, now, done),
  }
}
/** "d5 10:00" is ten in the morning of the fifth day. */
export const at = (pack: TripPack, s: string) => {
  const [, d, time] = s.match(/^d(-?\d+) (\d\d:\d\d)$/)!
  return istToMs(addDays(pack.startDate, Number(d) - 1), time)
}

/** A journey he made himself: three towns, and not one train, hour or price. */
const ownPack = () => {
  const stops: [string, number][] = [
    ['Panaji', 2],
    ['Hampi', 2],
    ['Kochi', 3],
  ]
  const days = write(
    stops.map(([n, days]) => ({ town: townOf(n) as Town, onlyState: false, days })),
    '2027-02-03',
    townOf('Pune') as Town,
    { back: true },
  )
  return packOf({ id: 'x', title: 'South', from: 'Pune', back: true, createdAt: 0, updatedAt: 0, days } as JourneyRow)
}
export const RICH = rich()
export const OWN = ownPack()
/** The same journey with a bus ticket for every ride, each with its hour. Nobody has looked up what else goes. */
const BUSES: TicketRow[] = OWN.legs.map((l, i) => ({
  ...row(1, 0, { id: `b-${i}`, legId: l.id, title: 'Test Bus', date: l.date, boardAt: i === OWN.legs.length - 1 ? '14:00' : '19:30' }),
  way: { from: l.from, to: l.to, mode: 'bus' },
}))
export const ALL = { tickets: TICKETS, money: MONEY, beds: BEDS }
export const SETS: Record<string, [TripPack, Setting]> = {
  plain: [RICH, ALL],
  bare: [RICH, {}],
  dead: [RICH, { ...ALL, ops: [{ kind: 'dead', id: 'x', legId: 'T5', option: 0, date: '2027-01-04' }] }],
  late: [RICH, { ...ALL, ops: [{ kind: 'delay', id: 'x', legId: 'T5', mins: 1200, from: 'start' }] }],
  lost: [RICH, { ...ALL, ops: [{ kind: 'lost', id: 'x', beforeDay: 5, reason: 'rest' }] }],
  papers: [RICH, { ...ALL, ...PAPERS }],
  // He typed another stop on the ticket of the bus than the plan has.
  typed: [RICH, { ...ALL, tickets: [...TICKETS, row(20, 0, { title: 'Hill bus', board: 'Test Square', boardAt: '15:00' })] }],
  // One state is gone, because he left it out.
  short: [RICH, { ...ALL, ops: [{ kind: 'cut', id: 'x', cutId: 'c12' }] }],
  own: [OWN, {}],
  buses: [OWN, { tickets: BUSES }],
}
export const words = (a: Answer) => [a.say, ...(a.more ?? [])].join('\n')
const APP = readFileSync('src/companion/App.tsx', 'utf8')
const PAGES = new Set([...APP.matchAll(/case '([a-z]+)'|'\/([a-z]+)'|=== '([a-z]+)'/g)].map((m) => m[1] ?? m[2] ?? m[3]))
/** Does this address lead somewhere, and not to an empty page? */
export function leads(to: string, pack: TripPack): boolean {
  const [path = '', query = ''] = to.split('?')
  const [, page = '', id] = path.split('/')
  const leg = new URLSearchParams(query).get('leg')
  if (!PAGES.has(page) || (leg && !pack.legs.some((l) => l.id === leg))) return false
  if (id === undefined) return true
  if (page === 'tickets') return pack.legs.some((l) => l.id === id)
  if (page === 'plan') return pack.days.some((d) => String(d.day) === id)
  return page === 'help' && HELP.troubles.some((x) => x.id === id)
}
