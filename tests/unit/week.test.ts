import { describe, expect, it } from 'vitest'
import { addDays, istDate, istToMs } from '../../src/core/clock'
import { lossSay } from '../../src/core/count'
import { dayAtLink, dayLink, dayNumber, faceOf, onDate, stillNews } from '../../src/core/days'
import { buildPlan, choices, moments, notThatDay, type PlanOp, plainName, problemsIn, repairs, settle } from '../../src/core/planner'
import { plainTitle, retell, retold, retoldStep } from '../../src/core/redate'
import { dueList } from '../../src/core/todo'
import type { Leg, LegOption, StateCode, TimelineItem, TripDay, TripPack } from '../../src/core/types'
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
