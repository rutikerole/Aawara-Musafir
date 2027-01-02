import { describe, expect, it } from 'vitest'
import { answer } from '../../src/ask/answer'
import { addDays, istDate, istToMs } from '../../src/core/clock'
import { buildPlan, moments, type PlanOp } from '../../src/core/planner'
import type { Leg, LegOption, StateCode, TimelineItem, TripDay, TripPack } from '../../src/core/types'
import { townOf } from '../../src/journey/atlas'
import { type Change, type Halt, pull, type Thread } from '../../src/journey/route'
import { talk } from '../../src/journey/talk'
import { chainOf, type TripNow, threadOfTrip } from '../../src/journey/trip'
import { knotsOf, moveSaved, previewTrip } from '../../src/journey/tripdesk'
import { opensOn } from '../../src/record/book'
import { ALL, at as askAt, RICH, tripAt, words } from '../ask-trip'
import { fixture } from '../fixture'

/** A small round trip. Towns, trains and hours are all invented. What is left out, moved or cut short must leave nothing talking behind it. */
const START = '2026-08-03' // a Monday
interface Stop {
  name: string
  at: [number, number]
  state: StateCode
  dep: string
  arr: string
  over?: number
  runs?: LegOption['runs']
  also?: Partial<LegOption>[]
  /** Steps of the day he comes, by the hour. */
  do?: [string, TimelineItem['kind'], string][]
}
const HOME: [number, number] = [15, 74]
const ROAD: Stop[] = [
  { name: 'Alpur', at: [15.5, 76], state: 'KA', dep: '08:00', arr: '13:00' },
  {
    name: 'Belwadi',
    at: [16.5, 78],
    state: 'TG',
    dep: '09:00',
    arr: '17:30',
    do: [
      ['17:35', 'move', 'Taxi to the old quarter'],
      ['19:00', 'eat', 'Dinner at the corner'],
    ],
  },
  { name: 'Chandwadi', at: [18, 80], state: 'AP', dep: '12:00', arr: '17:30', do: [['17:35', 'move', 'Taxi to the fort side']] },
  {
    name: 'Dhanpur',
    at: [20, 81],
    state: 'CG',
    // Every day but Friday. On that day only the slow one goes, and it is there five hours later.
    dep: '20:00',
    arr: '06:00',
    over: 1,
    runs: 'Mon,Tue,Wed,Thu,Sat,Sun',
    also: [{ number: '20009', name: 'Slow Mail', dep: '20:30', arr: '13:00', arrDayOffset: 1, runs: 'daily', durationMin: 990 }],
    do: [
      ['06:30', 'rest', 'Wash and leave the bag'],
      ['08:00', 'see', 'The hill fort'],
      ['15:00', 'see', 'The long lake'],
    ],
  },
  { name: 'Ektapur', at: [19.6, 77.9], state: 'MH', dep: '20:00', arr: '06:00', over: 1, do: [['10:00', 'see', 'The stone bridge']] },
]
const mins = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))
function round(road = ROAD): TripPack {
  const base = fixture()
  const [d0, l0] = [base.days[0] as TripDay, base.legs[0] as Leg]
  const all = [
    { name: 'Panaji', at: HOME, state: 'GA' as StateCode },
    ...road,
    { name: 'Panaji', at: HOME, state: 'GA' as StateCode, dep: '20:00', arr: '06:00', over: 1 } as Stop,
  ]
  const legs: Leg[] = []
  const pages = new Map<string, TripDay>()
  const page = (date: string, s: Pick<Stop, 'name' | 'at' | 'state'>) => {
    const had = pages.get(date)
    if (had) return had
    const day = pages.size + 1
    const d: TripDay = {
      ...d0,
      day,
      date,
      states: [s.state],
      title: s.name,
      base: s.name,
      slack: false,
      timeline: [],
      stay: { ...(d0.stay as NonNullable<TripDay['stay']>), area: `Station road, ${s.name}`, lat: s.at[0], lng: s.at[1] },
    }
    pages.set(date, d)
    return d
  }
  let leave = START
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1] as Stop, all[i] as Stop]
    const spot = (s: Stop) => ({ name: s.name, lat: s.at[0], lng: s.at[1] })
    const number = `1000${i}`
    const o: LegOption = {
      ...l0.primary,
      number,
      name: `Test Mail ${i}`,
      from: spot(a),
      to: spot(b),
      dep: b.dep,
      arr: b.arr,
      arrDayOffset: b.over ?? 0,
      durationMin: (b.over ?? 0) * 1440 + mins(b.arr) - mins(b.dep),
      runs: b.runs ?? 'daily',
    }
    const p = page(leave, a)
    legs.push({
      ...l0,
      id: `R${i}`,
      day: p.day,
      date: leave,
      from: a.name,
      to: b.name,
      states: [a.state, b.state],
      primary: o,
      planB: (b.also ?? []).map((x) => ({ ...o, ...x })),
    })
    p.timeline.push({
      at: '10:00',
      kind: 'admin',
      text: `Tatkal opens for 1000${i + 1}, the train of tomorrow.`,
      mins: 10,
      anywhere: true,
      confidence: 'single',
    } as TimelineItem)
    p.timeline.push({
      at: b.dep,
      kind: 'move',
      text: `Take ${number} to ${b.name}`,
      mins: o.durationMin ?? 60,
      legId: `R${i}`,
      state: a.state,
      confidence: 'single',
    } as TimelineItem)
    p.timeline.sort((x, y) => (x.at < y.at ? -1 : 1))
    const there = addDays(leave, b.over ?? 0)
    const q = page(there, b)
    if (!q.states.includes(b.state)) q.states.push(b.state)
    if (!b.over)
      Object.assign(q, { base: b.name, title: b.name, stay: { ...q.stay, area: `Station road, ${b.name}`, lat: b.at[0], lng: b.at[1] } })
    for (const [at, kind, text] of b.do ?? [])
      q.timeline.push({
        at,
        kind,
        text,
        mins: 60,
        place: text,
        lat: b.at[0],
        lng: b.at[1],
        state: b.state,
        confidence: 'single',
      } as TimelineItem)
    leave = b.over ? there : addDays(there, 1)
  }
  const days = [...pages.values()]
  return { ...base, startDate: START, days, legs, cuts: [], todo: [], permits: [], without: [] } as TripPack
}
const on = (n: number) => addDays(START, n - 1)
function desk(pack = round(), hour = '00:10', day = 1, beds: [number, string][] = []) {
  const now = istToMs(on(day), hour)
  const ops: PlanOp[] = []
  const plan = buildPlan(pack, ops)
  const t: TripNow = { pack, ops, plan, line: moments(pack, plan, { now, done: new Set() }), now, today: istDate(now), done: new Set() }
  const c = chainOf(t)
  const nights = new Map(beds.map(([n, name]) => [n, { name, phone: '1', date: on(n) }]))
  const { knots, booked } = knotsOf(c, pack, [], nights, t.today)
  const th = threadOfTrip(t, c, knots)
  const look = (changes: Change[]) =>
    previewTrip(t, c, th, changes, booked, new Set(booked.map((b) => b.id)), [], '2026-08-01T00:00:00.000Z')
  const after = (changes: Change[]) => {
    const l = look(changes)
    if (!l.sewn) throw new Error(l.laid.cannot)
    const plan2 = buildPlan(l.sewn.pack, l.sewn.ops)
    return { l, sewn: l.sewn, plan: plan2, line: moments(l.sewn.pack, plan2) }
  }
  return { t, c, th, booked, look, after }
}

describe('a shorter plan', () => {
  it('names every state it costs, the ones he only passes too, and no other count says otherwise', () => {
    const d = desk()
    for (const by of [-1, -2, -3]) {
      const { l, plan } = d.after([{ do: 'end', by }])
      expect([...l.moves.lost].sort()).toEqual(d.t.plan.states.filter((s) => !plan.states.includes(s)).sort())
    }
    // One whose town stays on the road, with two hours there, is lost like one that is gone.
    const all = [-1, -2, -3].map((by) => d.after([{ do: 'end', by }]))
    expect(all.some(({ l, plan }) => plan.short.some((s) => l.moves.lost.includes(s)))).toBe(true)
  })
  it('has nothing to do in a town before he is there', () => {
    const d = desk()
    const changes: Change[][] = [
      ...[-1, -2, -3].map((by): Change[] => [{ do: 'end', by }]),
      ...ROAD.map((s): Change[] => [{ do: 'remove', place: s.name }]),
    ]
    for (const x of changes) {
      const { line } = d.after(x)
      for (const m of line) {
        const ride = line.filter((y) => y.leg && y.n < m.n).at(-1)
        if (ride && !m.leg && !m.item.anywhere)
          expect([JSON.stringify(x), m.item.text, m.start >= ride.end - 60_000]).toEqual([JSON.stringify(x), m.item.text, true])
      }
    }
  })
  it('a train that goes instead is there at its own hour, and the day is laid from that hour', () => {
    // One day more at the start, and the night train would leave on a Friday.
    const { l, line, plan } = desk().after([{ do: 'stay', by: 1, place: 'Alpur' }])
    const slow = line.find((m) => m.option?.number === '20009')
    expect(slow?.date && plan.options[slow.leg?.id ?? '']).toBe(1)
    expect(l.rides.join()).toMatch(/Slow Mail/)
    expect(l.laid.halts.find((h) => h.town === 'Dhanpur')?.came).toBe(13 * 60)
    expect(line.some((m) => m.item.text === 'The hill fort')).toBe(false)
    expect(line.some((m) => m.item.text === 'The long lake')).toBe(true)
    expect(l.told.join()).toContain('The hill fort')
  })
  it('one day more stays one day more, also when the ride that goes instead is there a day later', () => {
    const late = { number: '20010', name: 'Very Slow Mail', dep: '20:30', arr: '05:00', arrDayOffset: 2, runs: 'daily', durationMin: 1950 }
    const pack = round(ROAD.map((s) => (s.name === 'Dhanpur' ? { ...s, also: [late] } : s)))
    const d = desk(pack)
    const l = d.look([{ do: 'stay', by: 1, place: 'Alpur' }])
    expect(l.rides.join()).toContain('Very Slow Mail')
    expect(l.laid.halts.at(-1)?.arr).toBe(addDays(d.th.halts.at(-1)?.arr as string, 1))
  })
  /** Dhanpur for some hours only, and on to Ektapur on the same day. */
  const hurry = (dep: string, arr: string, steps: Stop['do']) =>
    round(ROAD.map((s) => (s.name === 'Dhanpur' ? { ...s, do: steps ?? [] } : s.name === 'Ektapur' ? { ...s, dep, arr, over: 0 } : s)))
  it('takes the photo of a state before the next ride, when that one ends on the same day', () => {
    const { line } = desk(hurry('15:00', '20:00', [['08:00', 'see', 'The hill fort']])).after([{ do: 'stay', by: 1, place: 'Alpur' }])
    const photo = line.find((m) => /^Take your Chhattisgarh photo/.test(m.item.text))
    const away = line.find((m) => m.leg?.from === 'Dhanpur')
    expect(photo?.date).toBe(away?.date)
    expect(photo && away && photo.start < away.start).toBe(true)
  })
  it('a ride nobody has looked up leaves after the hour he really steps out of a late train', () => {
    const near: Stop = {
      name: 'Fatehpur',
      at: [19.6, 80.3],
      state: 'TG',
      dep: '10:00',
      arr: '18:00',
      do: [['18:10', 'see', 'The old mill']],
    }
    const road = ROAD.map((s) => {
      if (s.name === 'Ektapur') return { ...s, dep: '12:00', arr: '16:00', over: 0 }
      const steps: Stop['do'] = [
        ['11:45', 'admin', 'Likely real arrival'],
        ['11:50', 'see', 'The clock tower'],
      ]
      return s.name === 'Dhanpur' ? { ...s, do: steps } : s
    })
    const pack = round([...road, near])
    const late = pack.days.flatMap((d) => d.timeline).find((x) => x.text === 'Likely real arrival') as TimelineItem
    Object.assign(late, { arrives: 'R4', mins: 10 })
    const { line } = desk(pack).after([{ do: 'remove', place: 'Ektapur' }])
    const out = line.find((m) => m.item.text === 'Likely real arrival')
    const away = line.find((m) => m.leg?.from === 'Dhanpur')
    expect(away?.guess).toBe(true)
    expect(out && away && (away.start - out.start) / 60_000).toBeGreaterThanOrEqual(30)
  })
  it('the state he sleeps in stands last on its page, so a photo gets the town of its own state', () => {
    const d = desk()
    for (const x of ROAD) {
      const { sewn } = d.after([{ do: 'remove', place: x.name }])
      for (const p of sewn.pack.days) {
        const s = ROAD.find((r) => r.name === p.base)
        if (s && p.states.includes(s.state)) expect([p.date, p.states.at(-1)]).toEqual([p.date, s.state])
      }
    }
  })
  it('asks for no Tatkal of a train he does not take any more', () => {
    const { sewn, line } = desk().after([{ do: 'remove', place: 'Dhanpur' }])
    const numbers = sewn.pack.legs.flatMap((x) => [x.primary, ...x.planB].map((o) => o.number))
    const chores = line.filter((m) => /Tatkal opens/.test(m.item.text)).map((m) => m.item.text.match(/\d{5}/)?.[0])
    expect(chores.length).toBeGreaterThan(0)
    for (const n of chores) expect(numbers).toContain(n)
  })
})

describe('a place left out leaves nothing talking', () => {
  it('the taxi goes when he lands, and not at the hour of the old ride', () => {
    const pack = round()
    // Somebody has looked up the short way, for whoever leaves Belwadi out.
    const r = pack.legs[1] as Leg
    const [a, c] = [r.primary.from, (pack.legs[2] as Leg).primary.to]
    pack.legs.push({
      ...r,
      id: 'X1',
      cutId: 'bel',
      from: 'Alpur',
      to: 'Chandwadi',
      states: ['KA', 'AP'],
      primary: { ...r.primary, number: '30001', name: 'Short Mail', from: a, to: c, dep: '09:00', arr: '12:30', durationMin: 210 },
      planB: [],
    } as Leg)
    const { line } = desk(pack).after([{ do: 'remove', place: 'Belwadi' }])
    const ride = line.find((m) => m.option?.number === '30001')
    const taxi = line.find((m) => m.item.text === 'Taxi to the fort side')
    expect(taxi && ride && Math.round((taxi.start - ride.end) / 60_000)).toBeLessThanOrEqual(15)
  })
  it('a ticket of the old road does not go over to a shortcut he does not take', () => {
    const pack = round()
    const r = pack.legs[2] as Leg
    pack.legs.push({ ...structuredClone(r), id: 'X2', cutId: 'dhan', date: addDays(r.date, 1) } as Leg)
    const d = desk(pack)
    const { sewn } = d.after([{ do: 'remove', place: 'Belwadi' }])
    const ticket = {
      id: 't-R3-0',
      legId: 'R3',
      option: 0,
      title: 'Belwadi to Chandwadi',
      date: r.date,
      status: 'booked',
      pnr: '1',
      note: '',
      costInr: null,
      files: [],
      updatedAt: 1,
    } as const
    const mine = { tickets: [{ ...ticket, files: [] }], ops: [], opsPast: [], checks: [], beds: {} }
    const c = { ...mine, news: [] as string[] }
    moveSaved(c, mine, pack, sewn)
    expect(c.tickets.map((x) => x.legId)).toEqual(['old-R3'])
    expect(c.news.join()).toContain('is not in the new plan')
    expect(c.news.join()).not.toContain('makes this journey on')
  })
  it('a hotel of a page that is cut stands under no other town, and a night that is slept is not cancelled', () => {
    const pack = round()
    const page = pack.days.find((x) => x.base === 'Belwadi') as TripDay
    expect(desk(pack, '00:10', 1, [[page.day, 'Hotel Bel']]).booked.map((b) => b.from)).toEqual(['Belwadi'])
    const cut = { ...pack, cuts: [] }
    const d = desk(cut)
    const far = d.c.parts.map((p) => (p.halt.town === 'Belwadi' ? { ...p, halt: { ...p.halt, town: 'Other', lat: 25, lng: 88 } } : p))
    const beds = new Map([[page.day, { name: 'Hotel Bel', phone: '1', date: page.date }]])
    expect(knotsOf({ ...d.c, parts: far }, cut, [], beds, d.t.today).booked).toEqual([])
    // Days later he changes the plan again.
    const late = desk(pack, '18:30', 4)
    const { sewn } = late.after([{ do: 'end', by: -1 }])
    const mine = { tickets: [], ops: [], opsPast: [], checks: [], beds: { 2: { name: 'Hotel Alt', phone: '1', date: on(2) } } }
    const gone = { ...sewn, pack: { ...sewn.pack, days: sewn.pack.days.filter((x) => x.day !== 2) } }
    const c = { ...mine, news: [] as string[] }
    moveSaved(c, mine, pack, gone)
    expect(c.news).toEqual([])
    moveSaved(c, mine, pack, { ...gone, today: on(1) })
    expect(c.news.join()).toContain('Hotel Alt')
  })
})

describe('a permit', () => {
  const ask = (pack: TripPack, q: string) => {
    const a = answer(q, tripAt(pack, askAt(pack, 'd5 10:00'), ALL))
    if (!('answer' in a)) throw new Error('a change')
    return a.answer
  }
  it('that is refused: he can leave the state out from there', () => {
    const acts = ask(RICH, 'nagaland permit refused').acts ?? []
    expect(JSON.stringify(acts)).toContain('"do":"remove","place":"Nagaland"')
  })
  it('of a state he has left out is needed no more', () => {
    const no = <T extends { states: StateCode[] }>(x: T): T => ({ ...x, states: x.states.filter((s) => s !== 'NL') })
    const pack = { ...RICH, days: RICH.days.map(no), legs: RICH.legs.map(no) }
    expect(words(ask(pack, 'do I still need the nagaland permit'))).toMatch(/^No\. Nagaland is not in your plan now/)
    // A ride through it is enough to need one.
    const through = { ...pack, legs: pack.legs.map((l, i) => (i ? l : { ...l, states: [...l.states, 'NL' as const] })) }
    expect(words(ask(through, 'do I still need the nagaland permit'))).not.toMatch(/^No\./)
  })
})

describe('two wishes, the way home, and a place he heard of', () => {
  const c = { today: '2027-02-06', towns: ['Panaji', 'Hampi', 'Mysuru', 'Kochi', 'Madurai'], from: 'Pune', here: 'Hampi' }
  const out = (...l: string[]) => l.map((place) => ({ do: 'remove', place }))
  it.each([
    ['leave out Kerala and Tamil Nadu', out('Kochi', 'Madurai')],
    ['Kerala aur Tamil Nadu chhod do', out('Kochi', 'Madurai')],
    ['skip Mysuru, Kochi and Madurai', out('Mysuru', 'Kochi', 'Madurai')],
    ['केरल और तमिलनाडु छोड़ दो', out('Kochi', 'Madurai')],
    // Two towns in that state: both go. None: it is said by its name, and the plan answers that it is not there.
    ['leave out Karnataka and Kerala', out('Hampi', 'Mysuru', 'Kochi')],
    ['leave out Kochi and Sikkim', out('Kochi', 'Sikkim')],
  ])('%s', (text, want) => expect(talk(text, c).change).toEqual(want))
  it.each(['skip Kochi, keep Madurai', "don't skip Kochi and Madurai", 'skip Kochi and go to Madurai'])(
    '%s does not take both out',
    (text) => expect(talk(text, c).change.filter((x) => x.do === 'remove').length).toBeLessThan(2),
  )
  it.each([
    ['home by flight from Kochi', { from: 'Kochi', by: 'flight' }],
    ['home by train from Kochi instead', { from: 'Kochi', by: 'train' }],
    ['ghar train se jaunga flight nahi', { by: 'train' }],
    ['go home directly from Kochi', { from: 'Kochi' }],
    ['Kochi se seedha ghar', { from: 'Kochi' }],
    ['कोच्चि से सीधा घर', { from: 'Kochi' }],
  ])('%s is the last ride', (text, want) => expect(talk(text, c).change).toEqual([{ do: 'homeward', ...want }]))
  it('the last ride changes, and what came after that town is left out by name', () => {
    const d = desk()
    const one = d.look([{ do: 'homeward', by: 'bus' }])
    expect(one.laid.halts.map((h) => h.town)).toEqual(d.th.halts.map((h) => h.town))
    expect(Object.keys(one.laid.rides)).toEqual([d.th.halts.at(-1)?.key])
    const two = d.look([{ do: 'homeward', from: 'Chandwadi', by: 'bus' }])
    expect(two.laid.halts.map((h) => h.town)).toEqual(['Alpur', 'Belwadi', 'Chandwadi', 'Panaji'])
    expect(two.laid.say).toBe('Home from Chandwadi by bus, without Dhanpur and Ektapur')
    expect(d.look([{ do: 'homeward', from: 'Ektapur' }]).laid.cannot).toMatch(/already/)
  })

  const halt = (town: string, arr: string, dep: string, when: Halt['when']): Halt => {
    const t = townOf(town)
    if (!t) throw new Error(town)
    return { key: town, town, code: t.code, lat: t.lat, lng: t.lng, arr, dep, states: [t.code], when, min: 0 }
  }
  const halts = [
    halt('Mysuru', '2027-02-05', '2027-02-08', 'here'),
    halt('Jodhpur', '2027-02-10', '2027-02-11', 'next'),
    halt('Madurai', '2027-02-13', '2027-02-14', 'next'),
  ]
  const thread: Thread = {
    from: null,
    start: '2027-02-05',
    halts,
    knots: [{ id: 'k', say: 'A flight', from: 'Mysuru', to: 'Jodhpur', date: '2027-02-08' }],
    rides: {},
    today: '2027-02-06',
    gap: () => 2,
  }
  it('a new place comes beside the nearest town, also when a ticket is in the way, and he reads which one breaks', () => {
    const l = pull(thread, [{ do: 'add', place: 'Ooty' }])
    expect(l.halts.map((h) => h.town)).toEqual(['Mysuru', 'Ooty', 'Jodhpur', 'Madurai'])
    expect(l.broken.map((b) => b.knot.id)).toEqual(['k'])
  })
  it('"tomorrow" is tomorrow', () => {
    const said = talk('kal Ooty jana hai', { ...c, towns: halts.map((h) => h.town), here: 'Mysuru' }).change
    expect(said).toEqual([{ do: 'add', place: 'Ooty', on: '2027-02-07' }])
    const l = pull({ ...thread, gap: () => 1, knots: [] }, said)
    expect(l.halts.slice(0, 2).map((h) => [h.town, h.arr, h.dep])).toEqual([
      ['Mysuru', '2027-02-05', '2027-02-06'],
      ['Ooty', '2027-02-07', '2027-02-07'],
    ])
  })
  it('a whole state goes by its name', () => {
    expect(
      desk()
        .look([{ do: 'remove', place: 'Chhattisgarh' }])
        .laid.halts.some((h) => h.town === 'Dhanpur'),
    ).toBe(false)
    expect(desk().look([{ do: 'remove', place: 'Sikkim' }]).laid.cannot).toBe('Sikkim is not in this plan.')
  })
})

describe('the record opens on the state he stands in', () => {
  const codes: StateCode[] = ['KA', 'KL', 'TN']
  it('also when the plan does not count it', () => {
    expect(opensOn(codes, 'GA', null, 'KL')).toEqual({ loose: 'GA', now: 'GA' })
    expect(opensOn(codes, 'GA', 'GA', 'KL').now).toBe('GA')
    expect(opensOn(codes, 'GA', 'TN', 'KL').now).toBe('TN')
    expect(opensOn(codes, 'KA', null, 'KL')).toEqual({ loose: undefined, now: 'KA' })
    expect(opensOn(codes, undefined, null, 'KL')).toEqual({ loose: undefined, now: 'KL' })
  })
})
