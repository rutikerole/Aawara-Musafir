import { addDays } from '../src/core/clock.ts'
import { type Leg, type LegOption, STATE_CODES, type TripDay, type TripPack } from '../src/core/types.ts'

/** An invented trip in alphabetical order. It has nothing to do with the real route. */
const START = '2026-12-31'
const ORDER = [...STATE_CODES].sort()

/** Every town has its own place on the map, about 100 km from the last one. */
export const town = (n: number) => ({ name: `Town ${n}`, lat: 8 + n * 0.9, lng: 78 })
const opt = (n: number, date: string, over: Partial<LegOption> = {}): LegOption => ({
  mode: 'train',
  name: `Test Express ${n}`,
  number: String(90000 + n),
  from: town(n % 100),
  to: town((n % 100) + 1),
  dep: '14:00',
  arr: '20:00',
  arrDayOffset: 0,
  runs: 'daily',
  durationMin: 360,
  km: 300,
  fare: { lowInr: 300, highInr: 900, cls: '3A' },
  book: { where: 'IRCTC', rule: 'tatkal-ac', originDate: date },
  fog: { status: 'not-listed' },
  confidence: 'single',
  sourceIds: ['t1'],
  ...over,
})

export function fixture(): TripPack {
  const days: TripDay[] = []
  const legs: Leg[] = []
  ORDER.forEach((s, i) => {
    const day = i + 1
    const date = addDays(START, i)
    const id = `T${day}`
    legs.push({
      id,
      day,
      date,
      from: `Town ${day}`,
      to: `Town ${day + 1}`,
      states: [s],
      ifItBreaks: 'Go to the enquiry counter.',
      primary: opt(
        day,
        date,
        day === 3
          ? { runs: 'Sat', book: { where: 'IRCTC', rule: 'tatkal-sl', originDate: addDays(date, -1) } }
          : day === 6
            ? { runs: 'Mon,Tue' }
            : {},
      ),
      planB: [
        opt(day + 100, date, {
          mode: 'bus',
          number: null,
          name: `Night bus ${day}`,
          dep: '21:00',
          arr: '05:00',
          arrDayOffset: 1,
          durationMin: 480,
          book: { where: 'Counter', rule: 'anytime' },
        }),
        // The two kinds of rescue that once lied: a flight nobody has a time for, and a train with a night and a change in the middle.
        ...(day === 8
          ? [
              opt(200 + day, date, {
                mode: 'flight',
                number: null,
                name: 'Morning flight',
                dep: null,
                arr: null,
                depDayOffset: 1,
                durationMin: null,
              }),
            ]
          : []),
        ...(day === 14
          ? [
              opt(200 + day, date, {
                name: 'Slow train by Halfway',
                number: '95014',
                dep: '16:00',
                arr: '19:00',
                to: { name: 'Halfway', lat: town(day).lat + 0.45, lng: 78 },
                onward: {
                  to: town(day + 1),
                  dep: '07:00',
                  depDayOffset: 1,
                  arr: '09:00',
                  arrDayOffset: 1,
                  say: 'Buy a second ticket here.',
                },
              }),
            ]
          : []),
      ],
    })
    days.push({
      day,
      date,
      states: day === 9 || day === 19 ? [s, ORDER[i + 1] as never] : [s],
      title: `Day of ${s}`,
      base: `Town ${day + 1}`,
      covering: 'Six hours on foot.',
      energyCost: 3,
      plannedSleepH: 7,
      planB: 'Stay put.',
      slack: day === 10 || day === 20,
      timeline: [
        { at: '07:00', kind: 'eat', text: 'Eat breakfast', mins: 40, confidence: 'single', sourceIds: ['t1'] },
        { at: '09:00', kind: 'see', text: 'Walk the old town', mins: 180, confidence: 'single', sourceIds: ['t1'] },
        { at: '14:00', kind: 'move', text: 'Take the train', mins: 360, legId: id, confidence: 'single', sourceIds: ['t1'] },
        { at: '22:30', kind: 'sleep', text: 'Sleep', mins: 450, confidence: 'single', sourceIds: ['t1'] },
      ],
      stay: {
        area: `Station road ${day}`,
        lat: town(day + 1).lat,
        lng: 78,
        priceInr: [500, 900],
        ifNoRoom: 'Waiting room.',
        confidence: 'unverified',
        howToCheck: 'Call.',
      },
      beforeLeaving: ['Draw cash'],
      showDriver: { local: 'स्टेशन रोड', roman: 'Station Road', lang: 'hi' },
    })
  })
  return {
    format: 'aawara-pack',
    version: 1,
    builtAt: '2026-12-29',
    researchedOn: '2026-12-29',
    startDate: START,
    days,
    legs,
    cuts: [
      {
        id: 'c12',
        label: 'Skip day 12',
        removesDays: [12],
        losesStates: [ORDER[11] as never],
        decideByDay: 11,
        reconnect: 'Direct train.',
        risk: 1,
        confidence: 'single',
        sourceIds: ['t1'],
      },
      {
        id: 'c18',
        label: 'Skip days 18 and 19',
        removesDays: [18, 19],
        losesStates: [ORDER[17] as never, ORDER[18] as never],
        decideByDay: 17,
        reconnect: 'Fly over.',
        risk: 2,
        confidence: 'single',
        sourceIds: ['t1'],
      },
    ],
    permits: [{ state: ORDER[14] as never, name: 'Test permit', needed: true, confidence: 'single', sourceIds: ['t1'] }],
    fog: [{ train: '90005', cancelledOn: 'Tue,Wed', dateRange: ['2026-12-01', '2027-02-28'], confidence: 'single', sourceIds: ['t1'] }],
    advisories: [],
    calendar: [{ date: '2027-01-26', what: 'Republic Day' }],
    sources: [{ id: 't1', title: 'Test', url: 'https://example.org', checkedOn: '2026-12-29' }],
    verdict: { headline: 'Test', body: [], full28: [] },
    problems: [],
    couldNotVerify: [],
    budget: { totalInr: 56000, perDayInr: 2000, note: '' },
    todo: [{ id: 'a', title: 'First thing', why: 'Because' }],
  }
}
