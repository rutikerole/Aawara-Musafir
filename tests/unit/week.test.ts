import { describe, expect, it } from 'vitest'
import { bookings } from '../../src/core/bookings'
import { addDays, istDate, istToMs } from '../../src/core/clock'
import { lossSay, thinIn } from '../../src/core/count'
import { dayAtLink, dayLink, dayNumber, faceOf, onDate, ridesOn, stillNews } from '../../src/core/days'
import type { TicketRow } from '../../src/core/db'
import { glance } from '../../src/core/glance'
import {
  buildPlan,
  choices,
  elsewhere,
  focusAt,
  moments,
  nightAt,
  notesOn,
  notThatDay,
  type PlanOp,
  plainName,
  problemsIn,
  repairs,
  settle,
  shortSay,
  sleepsIn,
  townAt,
} from '../../src/core/planner'
import { plainTitle, retell, retold, retoldStep, upToDate } from '../../src/core/redate'
import { NOBODY, unseen } from '../../src/core/rough'
import { dueList } from '../../src/core/todo'
import type { Cut, Leg, LegOption, Permit, StateCode, TimelineItem, TripDay, TripPack } from '../../src/core/types'
import { chainOf, threadOfTrip } from '../../src/journey/trip'
import { previewTrip } from '../../src/journey/tripdesk'
import { fixture, town } from '../fixture'

const STAMP = '2026-08-01T00:00:00.000Z'

/** A week in four invented towns. A tester lived such a week on the real trip, and every fault they found has its test here. */
const START = '2026-08-03' // a Monday
const on = (n: number) => addDays(START, n - 1)
const at = (n: number, h: string) => istToMs(on(n), h)
const way = (from: number, to: number, over: Partial<LegOption> = {}): LegOption => ({
  mode: 'train',
  name: `1000${from} Night Mail`,
  number: `1000${from}`,
  from: town(from),
  to: town(to),
  dep: '21:00',
  arr: '06:00',
  arrDayOffset: 1,
  runs: 'daily',
  durationMin: 540,
  book: { where: 'IRCTC', rule: 'tatkal-ac', originDate: null },
  confidence: 'single',
  sourceIds: ['t1'],
  ...over,
})
const leg = (day: number, primary: LegOption, planB: LegOption[] = []): Leg => ({
  id: `W${day}`,
  day,
  date: on(day),
  from: `Town ${day}`,
  to: `Town ${day + 1}`,
  states: [STATES[day - 1] as StateCode, STATES[day] as StateCode],
  primary,
  planB,
  ifItBreaks: '',
})
const STATES: StateCode[] = ['KL', 'PB', 'AS', 'GJ', 'KL']
const step = (day: number, hour: string, kind: TimelineItem['kind'], text: string, over: Partial<TimelineItem> = {}): TimelineItem => ({
  at: hour,
  kind,
  text,
  mins: 60,
  ...(kind === 'move' || kind === 'see' ? { place: text, lat: town(day).lat, lng: 78, state: STATES[day - 1] as StateCode } : {}),
  confidence: 'single',
  sourceIds: ['t1'],
  ...over,
})
const AIRPORT = { name: 'Town 3 airport', lat: town(3).lat + 0.2, lng: 78 }
function week(): TripPack {
  const page = (day: number, extra: TimelineItem[] = []): TripDay => ({
    day,
    date: on(day),
    states: [STATES[day - 1] as StateCode],
    title: `Town ${day}`,
    base: `Town ${day}`,
    covering: '',
    energyCost: 2,
    plannedSleepH: 7,
    planB: '',
    timeline: [
      step(day, '10:00', 'see', `Fort of ${day}`),
      step(day, '12:00', 'see', `Museum of ${day}`),
      ...extra,
      ...(day < 5 ? [step(day, '21:00', 'move', `Take the night mail from ${day}.`, { legId: `W${day}` })] : []),
    ],
    stay: null,
  })
  return {
    ...fixture(),
    startDate: START,
    researchedOn: '2026-07-30',
    days: [1, 2, 3, 4, 5].map((n) =>
      page(
        n,
        n === 2
          ? [step(2, '19:00', 'admin', 'Check 10003 for tomorrow on the enquiry page. Buy food.', { anywhere: true })]
          : n === 3
            ? [step(3, '19:30', 'rest', 'Rest near the station. Your night train leaves at 21:00.')]
            : [],
      ),
    ),
    legs: [
      leg(1, way(1, 2), [
        way(1, 2, {
          name: 'Slow day train',
          number: '20001',
          dep: '08:00',
          arr: '18:30',
          arrDayOffset: 0,
          depDayOffset: 1,
          durationMin: 630,
        }),
      ]),
      leg(2, way(2, 3)),
      leg(3, way(3, 4, { runs: 'Wed', seatsSeen: '12 berths free', howToCheck: 'Search it for 5 August.' }), [
        way(3, 4, {
          mode: 'flight',
          name: 'Blue Air, morning of 6 Aug',
          number: null,
          from: AIRPORT,
          dep: null,
          arr: null,
          arrDayOffset: 0,
          depDayOffset: 1,
          durationMin: null,
          howToCheck: 'Search the flight for 6 Aug on the airline site.',
        }),
        way(3, 4, { mode: 'bus', name: 'Night bus', number: null, howToCheck: 'Ask for the bus of 5 August.', dep: '23:30', arr: '07:00' }),
      ]),
      leg(4, way(4, 5)),
    ],
    cuts: [],
    permits: [],
    fog: [],
    calendar: [
      { date: on(3), what: 'Lantern Day (Wednesday): all is shut', effect: '', confidence: 'single', sourceIds: ['t1'], states: [] },
    ],
    todo: [],
  } as unknown as TripPack
}
const take = (legId: string, option: number, later = 0): PlanOp => ({ kind: 'option', id: `o-${legId}`, legId, option, later })
const open = (ops: PlanOp[], raw = week()) => {
  const pack = settle(raw, ops)
  const plan = buildPlan(pack, ops)
  return { pack, plan, line: moments(pack, plan) }
}
const dayOf = (line: ReturnType<typeof moments>, text: string) => {
  const m = line.find((x) => x.item.text.startsWith(text))
  return m && istDate(m.start)
}

describe('the sights of a town belong to the hours he is really there', () => {
  it('moves them to the new day when the rides go a day later', () => {
    const { line, plan } = open([take('W1', 0, 1), take('W2', 0, 1)])
    expect(dayOf(line, 'Fort of 2')).toBe(on(3))
    expect(dayOf(line, 'Museum of 2')).toBe(on(3))
    expect(plan.short).not.toContain('PB')
  })
  it('leaves the plan as it was written alone', () => {
    const { line, plan } = open([])
    for (const n of [1, 2, 3, 4, 5]) expect(dayOf(line, `Fort of ${n}`)).toBe(on(n))
    expect(plan.short).toEqual([])
  })
  it('a day in bed in the town before costs the next town nothing', () => {
    const { line } = open([{ kind: 'still', id: 's', at: at(2, '05:00'), ill: true }, take('W1', 0, 1), take('W2', 0, 1)])
    expect(dayOf(line, 'Fort of 2')).toBe(on(3))
  })
  it('a closed day sends a sight to an open one of the same stay', () => {
    const raw = week()
    for (const x of raw.days[1]?.timeline ?? []) if (x.text.startsWith('Fort')) x.shut = ['Tue']
    const { line } = open([take('W2', 0, 1)], raw)
    expect(dayOf(line, 'Fort of 2')).toBe(on(3))
  })
  it('a state without its hours or its sight does not count, and is named before and after', () => {
    const { plan, pack } = open([take('W1', 1)])
    expect(plan.short).toEqual(['PB'])
    expect(plan.states).not.toContain('PB')
    expect(plan.lost).not.toContain('PB')
    expect(problemsIn(pack, plan).some((p) => p.text.startsWith('Punjab will not count'))).toBe(true)
    const raw = week()
    const first = moments(raw, buildPlan(raw, [])).find((m) => m.leg?.id === 'W1')
    if (!first) throw new Error('no ride')
    const late = choices(raw, [], first, first.start + 60_000, { option: 0, later: 0 }).find((c) => c.option === 1 && c.later === 0)
    expect(late?.short).toEqual(['PB'])
    expect(late?.misses).toEqual(['Fort of 2', 'Museum of 2'])
    expect(lossSay(late ?? { short: [], misses: [] })).toMatch(/^Punjab will not count then.*Fort of 2 and Museum of 2\.$/)
  })
  it('a repair never says that every state is kept when one is not', () => {
    const raw = fixture()
    const were = buildPlan(raw, []).states
    const slide = repairs(raw, [], { lostDays: 1, reason: 'ill', at: istToMs(addDays(raw.startDate, 1), '07:00') }).find(
      (x) => x.id === 'slide',
    )
    expect(slide?.loses.length).toBeGreaterThan(0)
    expect(slide?.loses).toEqual(were.filter((x) => !slide?.plan.states.includes(x)))
    expect(slide?.say).toMatch(/^Come home later\./)
  })
})

describe('a ride he cannot reach is no way on', () => {
  it('asked a day ahead, it offers nothing that leaves before he is there', () => {
    const ops = [take('W1', 0, 1), take('W2', 0, 1)]
    const { pack, plan, line } = open(ops)
    const m = line.find((x) => x.leg?.id === 'W3')
    const before = line.find((x) => x.leg?.id === 'W2')
    if (!m || !before) throw new Error('no ride')
    expect(before.end).toBe(at(4, '06:00'))
    const list = choices(pack, ops, m, at(3, '17:00'), { option: plan.options.W3 ?? 0, later: 0 }, { at: m.cannot?.at })
    expect(list.length).toBeGreaterThan(0)
    for (const c of list) if (c.leaves !== null) expect(c.leaves, plainName(c.o)).toBeGreaterThan(before.end)
  })
})

describe('a flight', () => {
  it('sends him to the airport, and says that nobody knows its hour', () => {
    const { line } = open([take('W3', 1)])
    const fly = line.find((m) => m.leg?.id === 'W3')
    expect(fly?.guess).toBe(true)
    const to = line.find((m) => m.key === `${fly?.key}.to`)
    expect(to?.item.text).toMatch(/^Go to Town 3 airport\..*I do not know when your flight leaves/)
    expect(to?.end).toBeLessThan(fly?.start ?? 0)
    const later = line.filter((m) => !m.leg && m.n > (to?.n ?? 0) && m.n < (fly?.n ?? 0))
    expect(later.filter((m) => /station/i.test(m.item.text))).toEqual([])
  })
  it('an hour he knows wins over the guess', () => {
    const { line } = open([{ ...take('W3', 1), dep: '13:45', arr: '15:00' } as PlanOp])
    const fly = line.find((m) => m.leg?.id === 'W3')
    expect(fly?.guess).toBeUndefined()
    expect(fly?.start).toBe(at(4, '13:45'))
  })
  it('straight off a night ride he goes to the airport, not to the station across the town', () => {
    const raw = week()
    const { line } = open([take('W2', 0, 1), take('W3', 1, 0)], raw)
    expect(line.find((m) => m.key.endsWith('.to') && m.item.text.startsWith('Go to Town 3 airport'))?.start).toBe(at(4, '06:00'))
  })
})

describe('one date, the day he really travels', () => {
  const ops = [take('W2', 0, 1), take('W3', 1, 1)]
  it('stands in the name, in what to search for and on the button', () => {
    const { pack } = open(ops)
    const o = pack.legs.find((l) => l.id === 'W3')?.planB[0]
    expect(o?.name).toBe('Blue Air, morning of 7 Aug')
    expect(o?.howToCheck).toBe('Search the flight for 7 Aug on the airline site.')
  })
  it('each way out speaks of its own day', () => {
    const raw = week()
    const m = moments(raw, buildPlan(raw, [])).find((x) => x.leg?.id === 'W3')
    if (!m) throw new Error('no ride')
    // The night bus has gone as well: the next one leaves a day after the words were written.
    const list = choices(raw, [], m, at(3, '23:45'), { option: 0, later: 0 })
    const bus = list.find((c) => c.option === 2 && c.later === 1)
    expect(bus?.o.howToCheck).toBe('Ask for the bus of 6 August.')
  })
  it('gives the same pack back when nothing has moved, and never moves a word twice', () => {
    const raw = week()
    expect(settle(raw, [])).toBe(raw)
    const once = settle(raw, ops)
    expect(settle(once, ops)).toBe(once)
  })
  it('a closed fact keeps its date, a seat count goes, and a year stays a year', () => {
    const say = (s: string) => retell(s, '2026-08-05', '2026-08-07')
    expect(say('Tatkal opens Tue 4 Aug, 10:00, while you are on the night train. Book now.')).toBe(
      'Tatkal opens Thu 6 Aug, 10:00. Book now.',
    )
    expect(say('No confirmed berth is left. Look on 31 August.')).toBe('Look on 2 September.')
    expect(say('Lowest price shown for 5 Aug.')).toBe('Lowest price shown for 5 Aug.')
    expect(say('A new timetable starts 1 Aug 2026.')).toBe('A new timetable starts 1 Aug 2026.')
    expect(say('Ask on Tuesday evening, and again by the 5th.')).toBe('Ask on Thursday evening, and again by the 7th.')
    expect(say('It runs on Tuesday only.')).toBe('It runs on Tuesday only.')
  })
})

describe('no words for another day', () => {
  it('a train that does not run that day says so', () => {
    const o = week().legs[2]?.primary as LegOption
    expect(notThatDay(o, on(3))).toBe('')
    expect(notThatDay(o, on(4))).toBe('10003 does not run on Thu. It goes on Wed, next on Wed 12 Aug.')
  })
  it('a seat count keeps the day it was seen for', () => {
    const o = way(3, 4, { seatsSeen: '12 berths free', depDayOffset: 1 })
    expect(retold(o, on(3), on(5)).seatsSeen).toBe('For Thu 6 Aug: 12 berths free')
  })
  it('"your night train" is the bus he takes now', () => {
    const { line } = open([take('W3', 2)])
    expect(line.find((m) => m.item.text.startsWith('Rest near'))?.item.text).toBe('Rest near the station. Your bus leaves at 23:30.')
    expect(open([]).line.find((m) => m.item.text.startsWith('Rest near'))?.item.text).toContain('Your night train leaves at 21:00.')
  })
  it('nobody checks a train for tomorrow that goes later or not at all', () => {
    const say = (ops: PlanOp[]) => open(ops).line.find((m) => /Buy food/.test(m.item.text))?.item.text
    expect(say([])).toMatch(/^Check 10003 for tomorrow/)
    expect(say([take('W3', 0, 7)])).toMatch(/^Check 10003 for Wed 12 Aug/)
  })
  it('a holiday and a weekday leave the title with their day', () => {
    const d = week().days[2] as TripDay
    expect(plainTitle({ ...d, title: 'Lantern Day in Town 3' }, ['Lantern Day'])).toBe('Town 3')
    expect(plainTitle({ ...d, title: 'Slow Wednesday by the lake' }, [])).toBe('Slow day by the lake')
    expect(retoldStep('Buy water. The market is shut on Wednesday.', on(3), on(4))).toBe('Buy water.')
  })
  it('"4 berths left" goes from the list when the ride has moved', () => {
    const raw = week()
    raw.todo = [
      {
        id: 'b',
        title: 'Book 10004',
        why: 'Only four berths left. Take the lower one.',
        mark: '4 berths left',
        by: `${on(1)}T10:00`,
        parts: [{ leg: 'W4' }],
      },
    ] as unknown as TripPack['todo']
    const list = (ops: PlanOp[]) =>
      dueList(raw, buildPlan(raw, ops), at(1, '09:00'), { checks: new Set(), tickets: [], beds: new Set() })[0]
    expect(list([])?.mark).toBe('4 berths left')
    expect(list([take('W4', 0, 1)])?.mark).toBeUndefined()
    expect(list([take('W4', 0, 1)])?.why).toBe('Take the lower one.')
  })
})

describe('one count of days', () => {
  const ops: PlanOp[] = [{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }]
  it('every day, also an added one, has its number, its address and its page', () => {
    const { pack, plan, line } = open(ops)
    expect(plan.days.length).toBe(6)
    plan.days.forEach((d, i) => {
      expect(dayNumber(plan, d.date)).toBe(i + 1)
      const n = Number(dayLink(d.date).slice('/plan/'.length))
      expect(dayAtLink(plan, n)).toBe(d)
      expect(faceOf(pack, plan, line, d).title.length).toBeGreaterThan(2)
    })
    expect(dayAtLink(plan, 6)).toBe(plan.days[5])
    expect(dayAtLink(plan, 60)).toBeUndefined()
  })
  it('an old link still opens the page it was made for', () => {
    const { plan } = open(ops)
    const d = dayAtLink(plan, 3)
    expect(d?.type === 'trip' && d.src.day).toBe(3)
  })
  it('a day is called by what he does on it', () => {
    const { pack, plan, line } = open([take('W1', 0, 1), take('W2', 0, 1)])
    const face = (n: number) => faceOf(pack, plan, line, plan.days[n - 1] as never)
    expect(face(3).title).toBe('A day in Town 2')
    expect(face(3).states).toEqual(['PB'])
    expect(onDate(line, on(3)).some((m) => m.item.text === 'Fort of 2')).toBe(true)
  })
})

describe('news after a change', () => {
  const say = (a: string, b: string) => `Your ticket Town 1 to Town 2 is for ${a}. The plan makes this journey on ${b} now.`
  it('is no news when both days are the same, or when the ride is over', () => {
    expect(stillNews(say('Wed 5 Aug', 'Wed 5 Aug'), on(1))).toBe(false)
    expect(stillNews(say('Mon 3 Aug', 'Wed 5 Aug'), on(2))).toBe(false)
    expect(stillNews(say('Wed 5 Aug', 'Thu 6 Aug'), on(2))).toBe(true)
    expect(stillNews('Your hotel does not fit the new plan.', on(2))).toBe(true)
  })
})

describe('one more day in this town, on the map of the trip', () => {
  const longer = (hour: string, why?: 'ill') => {
    const raw = week()
    const now = at(2, hour)
    const plan = buildPlan(raw, [])
    const t = { pack: raw, ops: [], plan, line: moments(raw, plan), now, today: on(2), done: new Set<string>() }
    const c = chainOf(t)
    const p = previewTrip(t, c, threadOfTrip(t, c), [{ do: 'stay', by: 1, ...(why ? { why } : {}) }], [], new Set(), [], STAMP)
    if (!p.sewn) throw new Error('nothing to save')
    return moments(p.sewn.pack, buildPlan(p.sewn.pack, p.sewn.ops))
  }
  it('what stands there today stays today, and only the ride waits', () => {
    const line = longer('11:30')
    expect(dayOf(line, 'Museum of 2')).toBe(on(2))
    expect(istDate(line.find((m) => m.leg?.to === 'Town 3')?.start ?? 0)).toBe(on(3))
  })
  it('if they are ill, what is still open waits for the new last day', () => {
    expect(dayOf(longer('11:30', 'ill'), 'Museum of 2')).toBe(on(3))
  })
})

// ---------- a second week, lived by another tester ----------
const first = (raw: TripPack, ops: PlanOp[], now: number, tickets: TicketRow[] = []) => {
  const { pack, plan, line } = open(ops, raw)
  const list = bookings(pack, plan, tickets, now)
  const done = new Set<string>()
  const focus = focusAt(line, now, done)
  const night = nightAt(pack, plan, line, now)
  return glance({ pack, ops, line, now, done, focus, night, bookings: list, beds: new Map(), dues: [] })
}
const change = (raw: TripPack, now: number, pick: (town: string) => boolean, ops: PlanOp[] = []) => {
  const { pack, plan, line } = open(ops, raw)
  const t = { pack, ops, plan, line, now, today: istDate(now), done: new Set<string>() }
  const c = chainOf(t)
  const key = c.parts.find((p) => pick(p.halt.town))?.halt.key
  const p = previewTrip(t, c, threadOfTrip(t, c), [{ do: 'remove', place: `#${key}` }], [], new Set(), [], STAMP)
  if (!p.sewn) throw new Error('nothing to save')
  return p.sewn
}

describe('a ride ends where he gets down', () => {
  /** One train through Town 3 to Town 4, written for somebody who stays in his berth. */
  const through = () => {
    const raw = week()
    const [, a, b] = raw.legs as [Leg, Leg, Leg, Leg]
    Object.assign(a, { to: 'Town 3 (ticket to Town 4)', lastMile: 'Do not get down at Town 3. Stay in the same berth.' })
    a.primary.warnings = ['Your ticket goes through to Town 4. Keep your bag locked.']
    Object.assign(b.primary, { number: a.primary.number, dep: '06:10', arr: '11:00', arrDayOffset: 0, runs: 'daily' })
    for (const x of raw.days[2]?.timeline ?? []) if (x.legId) x.at = '06:10'
    raw.without = [
      {
        state: 'AS',
        items: [],
        legs: [{ leg: 'W2', to: 'Town 3', warnings: ['Without Assam you get down at Town 3.'], note: 'A ticket to Town 3 is enough.' }],
      },
    ]
    return raw
  }
  const two = (pack: TripPack) => pack.legs.find((l) => l.id === 'W2') as Leg
  it('the plan as written keeps its words', () => {
    const raw = through()
    expect(settle(raw, [])).toBe(raw)
  })
  it('a state left out changes name, warning, note and last mile', () => {
    const raw = through()
    raw.cuts = [
      { id: 'as', label: 'Drop Assam', removesDays: [3], losesStates: ['AS'], decideByDay: 2, reconnect: '', risk: 1 } as unknown as Cut,
    ]
    const l = two(settle(raw, [{ kind: 'cut', id: 'c', cutId: 'as' }]))
    expect(l.to).toBe('Town 3')
    expect(l.lastMile).toBeUndefined()
    expect(l.primary.warnings).toEqual(['Without Assam you get down at Town 3.'])
    expect(l.primary.book.note).toBe('A ticket to Town 3 is enough.')
  })
  it('a night in the town where he was to stay on board changes them too, and the state is not called lost', () => {
    const ops: PlanOp[] = [{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }]
    const pack = settle(through(), ops)
    expect(two(pack).to).toBe('Town 3')
    expect(JSON.stringify(two(pack))).not.toMatch(/same berth|ticket goes through|Without Assam/)
    expect(settle(pack, ops)).toBe(pack)
  })
})

describe('a ride nobody has looked up', () => {
  it('has no hour, no chart and no name of a train', () => {
    const s = change(week(), at(1, '12:00'), (x) => x === 'Town 3')
    const { plan, line, pack } = open(s.ops, s.pack)
    const m = line.find((x) => unseen(x.option))
    if (!m?.leg) throw new Error('no such ride')
    expect(m.guess).toBe(true)
    expect(m.option?.mode).toBe('local')
    expect(plainName(m.option as LegOption)).toBe('No ride known yet')
    expect(m.option?.warnings).toContain(NOBODY)
    const b = bookings(pack, plan, [], at(1, '12:00')).find((x) => x.leg.id === m.leg?.id)
    expect(b?.chart).toBe(Number.POSITIVE_INFINITY)
    expect(b?.say).toContain('No ride known yet')
    const g = first(s.pack, s.ops, m.start - 3600_000)
    expect(g.ride.big).not.toMatch(/\d\d:\d\d|train|bus|flight/i)
    expect(g.ride.small).toBe('No ride known yet. Look up what goes, and when.')
  })
  it('a way the plan knows is offered, also after another change', () => {
    const raw = week()
    const known = { ...leg(2, way(2, 4, { name: 'Green Mail', number: '30001' })), id: 'K', to: 'Town 4', cutId: 'x' } as Leg
    raw.legs.push(known)
    const one = change(raw, at(1, '12:00'), (x) => x === 'Town 5')
    expect(one.pack.legs.some((l) => l.id === 'K')).toBe(true)
    const two = change(one.pack, at(1, '12:00'), (x) => x === 'Town 3', one.ops)
    const { line } = open(two.ops, two.pack)
    expect(line.some((m) => m.option?.number === '30001')).toBe(true)
    expect(line.some((m) => unseen(m.option))).toBe(false)
  })
})

describe('a way out he can still take', () => {
  /** The night mail is missed, and the slow train of the next day comes in too late for a day ride from Town 2. */
  const raw = () => {
    const p = week()
    const b = p.legs[1] as Leg
    Object.assign(b.primary, { dep: '17:00', arr: '22:00', arrDayOffset: 0 })
    for (const x of p.days[1]?.timeline ?? []) if (x.legId) x.at = '17:00'
    return p
  }
  const late = (p: TripPack) => repairs(p, [take('W1', 1)], { lostDays: 1, reason: 'late', at: at(1, '22:30') })
  it('he takes the ride he can get, sleeps where it ends and goes on a day later', () => {
    const list = late(raw())
    const r = list.find((x) => x.id === 'sleep')
    if (!r) throw new Error('not offered')
    expect(r.title).toBe('Sleep in Town 2, go on a day later')
    const line = moments(raw(), r.plan)
    expect(istDate(line.find((m) => m.leg?.id === 'W1')?.start ?? 0)).toBe(on(2))
    expect(istDate(line.find((m) => m.leg?.id === 'W2')?.start ?? 0)).toBe(on(3))
    expect(line.find((m) => m.leg?.id === 'W2')?.cannot).toBeUndefined()
    // Everything a day later would bring him in too late once more.
    expect(list.some((x) => x.id === 'slide')).toBe(false)
  })
  it('one whose first ride has left stands last, and says why first', () => {
    const p = raw()
    const gone = {
      ...leg(2, way(2, 4, { name: 'Noon Mail', number: '30002', dep: '12:00', arr: '20:00', arrDayOffset: 0 })),
      id: 'K',
      to: 'Town 4',
      cutId: 'as',
    }
    p.legs.push(gone as Leg)
    const page = p.days[1] as TripDay
    const swap = { ...page, timeline: [step(2, '12:00', 'move', 'Take the noon mail.', { legId: 'K' })] }
    p.cuts = [
      {
        id: 'as',
        label: 'Drop Assam',
        removesDays: [3],
        losesStates: ['AS'],
        decideByDay: 2,
        reconnect: 'Take the noon mail.',
        swap: [swap],
        risk: 1,
      } as unknown as Cut,
    ]
    // No day is lost: the slow train comes in at half past six, and the noon mail of that day has left.
    const list = repairs(p, [take('W1', 1)], { lostDays: 0, reason: 'late', at: at(1, '22:30') })
    expect(list.at(-1)?.id).toBe('as')
    expect(list.at(-1)?.late).toMatch(/^You cannot catch its first ride: .*Noon Mail leaves Town 2 at 12:00/)
    for (const x of list.slice(0, -1)) expect(x.late).toBeUndefined()
  })
  it('a booking day that is over is no advice', () => {
    const say = 'Take the noon mail. Its Tatkal opens on Sunday 2 August, before you know. Town 4 stays as planned.'
    expect(upToDate(say, at(1, '09:00'))).toBe('Take the noon mail. Town 4 stays as planned.')
    expect(upToDate(say, at(1, '09:00') - 86_400_000)).toBe(say)
  })
})

describe('the card on paper', () => {
  it('has each ride under the day it leaves, and nothing twice', () => {
    const { line, plan } = open([take('W1', 0, 1), take('W2', 0, 1)])
    expect(ridesOn(line, on(1))).toEqual([])
    expect(ridesOn(line, on(2)).map((m) => m.leg?.id)).toEqual(['W1'])
    expect(ridesOn(line, on(3)).map((m) => m.leg?.id)).toContain('W2')
    const all = plan.days.flatMap((d) => ridesOn(line, d.date).map((m) => m.leg?.id))
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('a whole free day in a state', () => {
  /** He comes in on the evening of day 2 and leaves on the evening of day 3. No sight is written for the hours between. */
  const line = () => {
    const all = open([take('W1', 1), take('W2', 0, 1)]).line
    return all.filter((m) => m.item.kind !== 'see' || m.item.state !== 'PB')
  }
  it('counts, although no sight is written for it', () => {
    expect(thinIn(line(), ['PB'])).toEqual([])
  })
  it('a day in bed does not', () => {
    expect(thinIn(line(), ['PB'], [on(3)])).toEqual(['PB'])
  })
})

describe('old words on new days', () => {
  it('a feast that is over is no sight, and a count speaks of what is left', () => {
    const raw = week()
    raw.days[2]?.timeline.splice(1, 0, step(3, '11:00', 'see', 'See the Lantern Day crowd at the market'))
    raw.days[1]?.timeline.push(
      step(2, '18:00', 'admin', 'Check in for both flights. Read the news from all three states', { anywhere: true }),
    )
    raw.cuts = [{ id: 'pb', label: 'x', removesDays: [4], losesStates: ['GJ'], decideByDay: 2, reconnect: '', risk: 1 } as unknown as Cut]
    const has = (ops: PlanOp[], s: string) => open(ops, raw).line.some((m) => m.item.text.includes(s))
    expect(has([], 'Lantern Day crowd')).toBe(true)
    expect(has([{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }], 'Lantern Day crowd')).toBe(false)
    const cut: PlanOp[] = [{ kind: 'cut', id: 'c', cutId: 'pb' }]
    expect(has(cut, 'all three states')).toBe(false)
    expect(has(cut, 'both flights')).toBe(false)
    expect(has(cut, 'Read the news from the states ahead')).toBe(true)
  })
  it('"only if you give up the day" goes once that day is behind him', () => {
    const l = week().legs[0] as Leg
    const w = ['Only if you give up the day in Town 1. Then Kerala does not count.', 'Bring water.']
    expect(notesOn(l.primary, l, on(1), w)).toEqual(w)
    expect(notesOn(l.primary, l, on(2), w)).toEqual(['Bring water.'])
  })
  it('a photo carries the town he is in, also when the state has two', () => {
    const { line } = open([])
    expect(townAt(line, at(2, '12:00'), 'PB')).toBe('Town 2')
    expect(townAt(line, at(2, '12:00'), 'AS')).toBeUndefined()
  })
  it('a way out for a late permit says when its days are not his any more', () => {
    const raw = week()
    const p = { state: 'GJ', name: 'Gate pass', needed: true, entryOn: on(4) } as Permit
    const text = 'Ask at the office in Town 3 on 5 Aug.'
    const say = (ops: PlanOp[], s = text) => elsewhere(raw, buildPlan(raw, ops), p, s)
    expect(say([])).toBe(false)
    expect(say([{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }])).toBe(true)
    expect(say([take('W2', 0, 1)])).toBe(true)
    expect(say([take('W2', 0, 1)], 'Ring the office.')).toBe(false)
  })
  it('a permit for the day after tomorrow comes before copies of a card', () => {
    const raw = week()
    raw.permits = [{ state: 'GJ', name: 'Gate pass', needed: true, entryOn: on(4) } as Permit]
    const by = { by: `${addDays(START, -2)}T10:00`, until: `${on(4)}T12:00`, why: '' }
    raw.todo = [
      { id: 'copy', title: 'Print two copies', ...by, by: `${addDays(START, -3)}T10:00` },
      { id: 'gate', title: 'Apply for the Gate permit', ...by },
    ] as unknown as TripPack['todo']
    const list = dueList(raw, buildPlan(raw, []), at(1, '09:00'), { checks: new Set(), tickets: [], beds: new Set() })
    expect(list[0]?.id).toBe('gate')
  })
})

describe('a flight that was cancelled', () => {
  const ticket = { legId: 'W3', option: 1, status: 'cancelled', title: '', date: on(4) } as unknown as TicketRow
  it('nobody tells him to book the same one again', () => {
    const ops = [take('W3', 1)]
    const raw = week()
    for (const l of raw.legs) if (l.id !== 'W3') l.primary.book.rule = 'on-the-spot'
    const g = first(raw, ops, at(3, '08:00'), [ticket])
    expect(g.book.small).toMatch(/ticket is cancelled/)
    expect(g.book.small).not.toContain('Book it now')
  })
  it('the hour of his own ticket is not the hour of the next day', () => {
    const raw = week()
    const l = raw.legs[2] as Leg
    Object.assign(l.planB[0] as LegOption, { dep: '14:05', arr: '13:30', depDayOffset: 0, onTicket: true })
    const m = moments(raw, buildPlan(raw, [])).find((x) => x.leg?.id === 'W3')
    if (!m) throw new Error('no ride')
    const fly = choices(raw, [], m, at(3, '21:30'), { option: 0, later: 0 }).filter((c) => c.option === 1 && c.later > 0)
    expect(fly.length).toBeGreaterThan(0)
    for (const c of fly) expect([c.leaves, c.arrives, c.o.dep]).toEqual([null, null, null])
  })
})

// ---------- an update under the hands of somebody on a train ----------
describe('a delay he tells', () => {
  /** He comes in a quarter to ten, goes on a quarter past eleven, and the only sight of the page lies in between. */
  const raw = () => {
    const p = week()
    Object.assign((p.legs[0] as Leg).primary, { arr: '09:45' })
    Object.assign((p.legs[1] as Leg).primary, { dep: '11:15', arr: '20:00', arrDayOffset: 0, durationMin: 525 })
    const d = p.days[1] as TripDay
    for (const x of d.timeline) if (x.legId) Object.assign(x, { at: '11:15', mins: 525 })
    for (const x of p.days[0]?.timeline ?? []) if (x.legId) x.mins = 765
    d.timeline = d.timeline.filter((x) => !x.text.startsWith('Museum'))
    return p
  }
  const page = (ops: PlanOp[]) => {
    const { pack, plan, line } = open(ops, raw())
    const d = plan.days.find((x) => x.date === on(2))
    if (d?.type !== 'trip') throw new Error('no page')
    return { face: faceOf(pack, plan, line, d), own: d.src, on: onDate(line, on(2)).map((m) => m.item.text) }
  }
  const late = (mins: number): PlanOp => ({ kind: 'delay', id: 'd', legId: 'W1', mins, from: 'way' })
  // He had chosen a way for another day long before, or a later day for it. Neither is today.
  for (const ops of [[], [take('W4', 0)], [take('W4', 0, 1)]])
    it(`leaves the page of the day alone, after ${JSON.stringify(ops)}`, () => {
      const before = page(ops)
      expect(before.face).toEqual({ title: 'Town 2', states: ['PB'] })
      for (const mins of [30, 60]) {
        const after = page([...ops, late(mins)])
        expect(after.face).toEqual(before.face)
        expect(after.own).toEqual(before.own)
        // Only what there is no time for has gone.
        expect(before.on.filter((x) => !after.on.includes(x))).toEqual(['Fort of 2'])
      }
    })
})

describe('one open ride', () => {
  /** The train from Town 3 goes on Wednesdays only, and the plan is a day later now. */
  const beds = () => {
    const p = week()
    for (const d of p.days) {
      const s = town(d.day)
      // The rides go by day here, so that every night has its bed.
      for (const x of d.timeline) if (x.legId) x.at = '18:00'
      d.stay = { area: `Bed of ${d.day}`, lat: s.lat, lng: 78 } as unknown as TripDay['stay']
    }
    for (const l of p.legs) Object.assign(l.primary, { dep: '18:00', arr: '21:00', arrDayOffset: 0, durationMin: 180 })
    return p
  }
  const nights = (ops: PlanOp[], now: number) => {
    const { pack, plan, line } = open(ops, beds())
    return { plan, line, in: (n: number) => nightAt(pack, plan, line, at(n, '20:00'), new Set(), now) }
  }
  it('leaves the nights after it in the towns of the plan, and only that ride is marked', () => {
    const x = nights([{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }], at(1, '09:00'))
    expect(x.line.filter((m) => m.cannot).map((m) => m.leg?.id)).toEqual(['W3'])
    const area = (n: number) => sleepsIn(x.in(n))
    // Day 3 is the day of rest. The open ride brings him in on the evening of day 4.
    expect([1, 2, 3, 4, 5].map(area)).toEqual(['Bed of 2', 'Bed of 3', 'Bed of 3', 'Bed of 4', 'Home'])
  })
  it('tonight he is where he stands, as long as he has no other ride', () => {
    const x = nights([{ kind: 'lost', id: 'l', beforeDay: 3, reason: 'rest' }], at(4, '20:00'))
    expect(sleepsIn(x.in(4))).toBe('Bed of 3')
    expect(sleepsIn(x.in(5))).toBe('Home')
  })
})

describe('a count that has changed', () => {
  it('says why, and by which ride', () => {
    const { plan, line } = open([take('W1', 1)])
    expect(plan.short).toEqual(['PB'])
    expect(shortSay(plan, line)).toMatch(/^Punjab will not count like this: .*You come in by 20001 Slow day train\.$/)
    // The state he leaves by that ride names it, too.
    const from = line.find((m) => m.leg?.id === 'W1')?.leg?.states[0]
    expect(from).not.toBe('PB')
    expect(shortSay({ ...plan, short: from ? [from] : [] }, line)).toMatch(/ You leave by 20001 Slow day train\.$/)
    const was = open([])
    expect(shortSay(was.plan, was.line)).toBe('')
  })
})
