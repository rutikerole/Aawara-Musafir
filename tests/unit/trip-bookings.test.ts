import { describe, expect, it } from 'vitest'
import { addDays, istDate, istToMs } from '../../src/core/clock'
import { buildPlan, moments, nightAt, type PlanOp, setOption } from '../../src/core/planner'
import type { Leg, LegOption, StateCode, TripDay, TripPack } from '../../src/core/types'
import type { Change, Knot } from '../../src/journey/route'
import { chainOf, type TripNow, threadOfTrip } from '../../src/journey/trip'
import { knotsOf, previewTrip } from '../../src/journey/tripdesk'
import { fixture } from '../fixture'

/** A small trip with more than one night in some towns. Towns, trains and hours are all invented. */
const START = '2027-03-01'
interface Stop {
  name: string
  at: [number, number]
  state: StateCode
  nights: number
  /** The ride that leaves here. */
  dep?: string
  arr?: string
  over?: number
  also?: Partial<LegOption>[]
}
const ROAD: Stop[] = [
  { name: 'Alpur', at: [12.2, 74.9], state: 'KA', nights: 1, dep: '08:00', arr: '14:00' },
  { name: 'Belgaon', at: [11.6, 75.9], state: 'KL', nights: 1, dep: '10:00', arr: '15:00' },
  { name: 'Chandwadi', at: [11.3, 77.4], state: 'TN', nights: 2, dep: '09:00', arr: '18:00' },
  { name: 'Dhanpur', at: [17.9, 79.9], state: 'TG', nights: 1, dep: '07:00', arr: '13:00' },
  { name: 'Ektapur', at: [21.3, 82.7], state: 'CG', nights: 1, dep: '06:00', arr: '11:00' },
  { name: 'Fatehgaon', at: [24.3, 87.0], state: 'WB', nights: 2, dep: '09:30', arr: '16:00' },
  { name: 'Gopalganj', at: [26.9, 89.5], state: 'AS', nights: 1 },
]
const mins = (hm = '12:00') => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))
const length = (s: Stop) => (s.over ?? 0) * 1440 + mins(s.arr) - mins(s.dep)
function small(road = ROAD): TripPack {
  const base = fixture()
  const [d0, l0] = [base.days[0] as TripDay, base.legs[0] as Leg]
  const days: TripDay[] = []
  const legs: Leg[] = []
  const spot = (s: Stop) => ({ name: s.name, lat: s.at[0], lng: s.at[1] })
  road.forEach((s, i) => {
    for (let n = 0; n < s.nights; n++) {
      const day = days.length + 1
      const date = addDays(START, day - 1)
      const next = road[i + 1]
      const id = `${s.name[0]}1`
      // The ride stands on the page of the morning he leaves.
      const before = road[i - 1]
      const come = n === 0 && before ? `${before.name[0]}1` : undefined
      if (next && n === s.nights - 1) {
        const o = {
          ...l0.primary,
          from: spot(s),
          to: spot(next),
          dep: s.dep ?? null,
          arr: s.arr ?? null,
          arrDayOffset: s.over ?? 0,
          name: `Test Mail ${s.name[0]}`,
          durationMin: length(s),
        }
        legs.push({
          ...l0,
          id,
          day: day + 1,
          date: addDays(date, 1),
          from: s.name,
          to: next.name,
          states: [next.state],
          primary: o,
          planB: (s.also ?? []).map((x) => ({ ...o, number: null, mode: 'bus' as const, ...x })),
        })
      }
      const ride = come ? road[i - 1] : undefined
      days.push({
        ...d0,
        day,
        date,
        states: [s.state],
        title: s.name,
        base: s.name,
        slack: false,
        timeline: [
          ...(come
            ? [
                {
                  at: ride?.dep ?? '08:00',
                  kind: 'move' as const,
                  text: 'Take the train',
                  mins: ride ? length(ride) : 300,
                  legId: come,
                  confidence: 'single' as const,
                },
              ]
            : []),
          { at: '19:00', kind: 'see', text: `Walk through ${s.name}`, mins: 60, confidence: 'single' },
          { at: '22:30', kind: 'sleep', text: 'Sleep', mins: 420, confidence: 'single' },
        ],
        stay: { ...(d0.stay as NonNullable<TripDay['stay']>), area: `Station road, ${s.name}`, lat: s.at[0], lng: s.at[1] },
      })
    }
  })
  return { ...base, startDate: START, days, legs, cuts: [], todo: [], permits: [], without: [] } as TripPack
}

const on = (n: number) => addDays(START, n)
/** At noon of the first day, with these hotels and tickets. */
function desk(o: { pack?: TripPack; beds?: [number, string][]; tickets?: string[]; ops?: PlanOp[]; at?: string } = {}) {
  const pack = o.pack ?? small()
  const now = istToMs(START, o.at ?? '12:00')
  const ops = o.ops ?? []
  const plan = buildPlan(pack, ops)
  const line = moments(pack, plan, { now, done: new Set() })
  const t: TripNow = { pack, ops, plan, line, now, today: istDate(now), done: new Set() }
  const c = chainOf(t)
  const beds = new Map((o.beds ?? []).map(([n, name]) => [n, { name, phone: '1', date: on(n - 1) }]))
  const { knots, booked } = knotsOf(c, pack, [], beds, t.today)
  for (const id of o.tickets ?? []) {
    const i = c.ways.findIndex((w) => w.legs.some((x) => x.leg?.id === id))
    const [a, b] = [c.parts[i - 1]?.halt, c.parts[i]?.halt]
    const k: Knot = { id, say: `Ticket ${id}`, from: a?.key ?? '', to: b?.key as string, date: a?.dep ?? c.start }
    knots.push(k)
  }
  const th = threadOfTrip(t, c, knots)
  const look = (changes: Change[], released: string[] = []) =>
    previewTrip(t, c, th, changes, booked, new Set(released), [], '2027-03-01T00:00:00.000Z')
  return { t, c, th, knots, look, read: (l = th.halts) => l.map((h) => `${h.town} ${Number(h.arr.slice(8))}-${Number(h.dep.slice(8))}`) }
}

describe('the small trip', () => {
  it('reads as it was written', () => {
    expect(desk().read()).toEqual(['Belgaon 2-3', 'Chandwadi 3-5', 'Dhanpur 5-6', 'Ektapur 6-7', 'Fatehgaon 7-9', 'Gopalganj 9-9'])
  })
})

const end = (l: ReturnType<ReturnType<typeof desk>['look']>) => l.laid.halts.at(-1)?.dep

describe('a ride with both of its ends', () => {
  const by = (from: string | undefined, place: string | undefined, tickets: string[] = []) => {
    const d = desk({ tickets })
    return { d, l: d.look([{ do: 'ride', by: 'bus', ...(from ? { from } : {}), ...(place ? { place } : {}) }]) }
  }
  it('changes the one between the two, and breaks no ticket to the first of them', () => {
    const { l } = by('Chandwadi', 'Dhanpur', ['B1'])
    expect(l.laid.say).toBe('To Dhanpur by bus')
    expect(l.laid.broken).toEqual([])
  })
  it('with the first end only, it is the one that leaves there', () =>
    expect(by('Chandwadi', undefined).l.laid.say).toBe('To Dhanpur by bus'))
  it('says so when no ride goes between the two, and changes nothing', () =>
    expect(by('Belgaon', 'Dhanpur').l.laid.cannot).toBe(
      'You do not go from Belgaon to Dhanpur in this plan. You come there from Chandwadi.',
    ))
})

describe('a hotel belongs to its night and its town', () => {
  it('on the day he arrives it is the one of the evening, not of the town he left that morning', () => {
    const d = desk({ beds: [[5, 'Lodge Test']] })
    expect(d.knots.map((k) => [k.say, d.th.halts.find((h) => h.key === k.from)?.town, k.date])).toEqual([['Lodge Test', 'Dhanpur', on(4)]])
  })
  it('breaks by name when he comes later, and can be let go', () => {
    const d = desk({ beds: [[5, 'Lodge Test']] })
    const l = d.look([{ do: 'stay', by: 3, place: 'Chandwadi' }])
    expect(l.laid.broken.map((b) => b.knot.say)).toEqual(['Lodge Test'])
    expect(l.laid.broken[0]?.why).toMatch(/come to Dhanpur \d days? later/)
    expect(d.look([{ do: 'stay', by: 3, place: 'Chandwadi' }], ['bed-2027-03-05']).laid.broken).toEqual([])
  })
  it('breaks when the town goes, and when he leaves before its last night', () => {
    const d = desk({
      beds: [
        [7, 'Lodge Test'],
        [8, 'Lodge Test'],
      ],
    })
    expect(d.knots).toMatchObject([{ date: on(6), until: on(7) }])
    expect(d.look([{ do: 'remove', place: 'Fatehgaon' }]).laid.broken.map((b) => b.knot.say)).toEqual(['Lodge Test'])
    expect(d.look([{ do: 'stay', by: -1, place: 'Fatehgaon' }]).laid.broken.map((b) => b.why)).toEqual([
      'You would leave Fatehgaon before the last night you booked.',
    ])
  })
  it('takes no day from a town further on, and adds none before it', () => {
    const d = desk({ beds: [[5, 'Lodge Test']], tickets: ['D1'] })
    const l = d.look([{ do: 'stay', by: 1, place: 'Fatehgaon' }])
    expect(l.laid.broken).toEqual([])
    expect(l.laid.gave).toEqual([])
    expect(d.read(l.laid.halts)).toEqual([
      'Belgaon 2-3',
      'Chandwadi 3-5',
      'Dhanpur 5-6',
      'Ektapur 6-7',
      'Fatehgaon 7-10',
      'Gopalganj 10-10',
    ])
  })
})

describe('a day less', () => {
  const less = (place: string): Change[] => [{ do: 'stay', by: -1, place }]
  it('that does not work says why, and is no change', () => {
    const l = desk().look(less('Ektapur'))
    expect(l.laid.cannot).toBe(
      'A day less in Ektapur does not work. You get to Ektapur at 13:00, and I know of nothing that goes on to Fatehgaon later that day.',
    )
  })
  it('takes a later ride of that day, if there is one, and says so', () => {
    const late = { name: 'Evening coach', dep: '17:00', arr: '23:00' }
    const pack = small(ROAD.map((s) => (s.name === 'Ektapur' ? { ...s, also: [late] } : s)))
    const d = desk({ pack })
    const l = d.look(less('Ektapur'))
    expect(l.laid.cannot).toBeUndefined()
    expect(end(l)).toBe(on(7))
    expect(l.sewn?.ops).toContainEqual(expect.objectContaining({ kind: 'option', legId: 'E1', option: 1 }))
    expect(l.rides[0]).toMatch(/Ektapur to Fatehgaon: Evening coach, 17:00\. .+ has left when you come\./)
    // With a ticket for the morning ride nobody puts him on another one.
    const held = desk({ pack, tickets: ['E1'] }).look(less('Ektapur'))
    expect(held.laid.cannot ?? held.laid.broken[0]?.knot.id).toBeTruthy()
    expect(held.rides).toEqual([])
  })
  it('never makes the trip longer, whatever he has booked', () => {
    for (let n = 1; n <= 8; n++)
      for (const tickets of [[], ['B1'], ['D1'], ['F1'], ['C1', 'E1']])
        for (const place of ['Belgaon', 'Chandwadi', 'Dhanpur', 'Ektapur', 'Fatehgaon']) {
          const d = desk({ beds: [[n, 'Lodge Test']], tickets })
          const l = d.look(less(place))
          const say = `${place}, hotel on ${n}, tickets ${tickets.join()}`
          if (l.laid.cannot) continue
          expect((end(l) as string) <= (d.th.halts.at(-1)?.dep as string), say).toBe(true)
          const same = JSON.stringify(d.read(l.laid.halts)) === JSON.stringify(d.read())
          expect(same && !l.laid.broken.length && !l.rides.length, `${say}: nothing changes, and nobody says so`).toBe(false)
        }
  })
  it('before a ticket: the town before gets the day, or the ticket is named', () => {
    const one = desk({ tickets: ['F1'] }).look(less('Fatehgaon'))
    expect(one.laid.broken).toEqual([])
    expect(one.told).toContain('Ektapur gets 1 day more, so that this booking stays good: Ticket F1.')
    const two = desk({ tickets: ['E1', 'F1'] }).look(less('Fatehgaon'))
    expect(two.laid.broken.map((b) => [b.knot.id, b.why])).toEqual([['F1', 'You would leave Fatehgaon 1 day before it goes.']])
  })
})

describe('a new place', () => {
  it('goes where it costs the least from here, also between two rides with tickets, and the way is told', () => {
    for (const tickets of [[], ['A1', 'B1', 'C1']]) {
      const l = desk({ tickets }).look([{ do: 'add', place: 'Ooty' }])
      expect(l.laid.halts.map((h) => h.town).slice(0, 3), tickets.join()).toEqual(['Belgaon', 'Ooty', 'Chandwadi'])
      expect(l.told[0]).toMatch(/^Ooty comes after Belgaon\. (?:It lies on your way|That is about \d+ km more on the road)\.$/)
    }
  })
  it('far off the road, the kilometres stand there before he saves', () => {
    const l = desk().look([{ do: 'add', place: 'Ooty', after: 'Ektapur' }])
    expect(Number(l.told[0]?.match(/about (\d+) km more/)?.[1])).toBeGreaterThan(1500)
  })
  it('a day that has to be waited is told with its reason', () => {
    const l = desk().look([
      { do: 'days', place: 'Belgaon', days: 3 },
      { do: 'add', place: 'Ooty', after: 'Ektapur' },
    ])
    for (const g of l.laid.gave.filter((x) => x.by > 0)) expect(g.why).toBeTruthy()
  })
})

describe('the change page and the paper card name the same night', () => {
  const check = (pack: TripPack, legId: string, option: number) => {
    const ops = setOption([], legId, option)
    const now = istToMs(pack.startDate, '06:00')
    const plan = buildPlan(pack, ops)
    const line = moments(pack, plan, { now, done: new Set() })
    if (line.some((m) => m.cannot)) return 0
    const c = chainOf({ pack, ops, plan, line, now, today: istDate(now), done: new Set() })
    let seen = 0
    for (const d of plan.days) {
      const night = nightAt(pack, plan, line, istToMs(d.date, '20:00'), new Set(), now)
      if (night?.kind !== 'bed') continue
      const lat = night.spot.lat as number
      // The last place he has come to by then, small hours included.
      const at = c.parts.findLast((p) => p.halt.arr <= d.date || (p.halt.arr === addDays(d.date, 1) && (p.halt.came ?? 999) <= 180))?.halt
      if (!at) continue
      expect(Math.abs(at.lat - lat), `${legId} ${option}, ${d.date}: ${night.spot.name} and ${at.town}`).toBeLessThan(0.5)
      seen++
    }
    return seen
  }
  it('with a flight the next morning that nobody knows the hour of', () => {
    const fly = { name: 'Morning flight', mode: 'flight' as const, dep: null, arr: null, depDayOffset: 1, durationMin: null }
    const pack = small(
      ROAD.map((s) =>
        s.name === 'Dhanpur' ? { ...s, dep: '22:40', arr: '13:20', over: 1, also: [fly] } : s.name === 'Ektapur' ? { ...s, nights: 2 } : s,
      ),
    )
    expect(check(pack, 'D1', 1)).toBeGreaterThan(4)
  })
  it('with any other ride of the sample trip', () => {
    const pack = fixture()
    let seen = 0
    for (const l of pack.legs)
      l.planB.forEach((_, n) => {
        seen += check(pack, l.id, n + 1)
      })
    expect(seen).toBeGreaterThan(100)
  })
})
