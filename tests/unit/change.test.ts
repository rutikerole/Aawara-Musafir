import { describe, expect, it } from 'vitest'
import { addDays, daysBetween } from '../../src/core/clock'
import type { JourneyDay, JourneyRow } from '../../src/core/shelf'
import { TOWNS, type Town, townOf } from '../../src/journey/atlas'
import { type Booked, preview, threadOf } from '../../src/journey/change'
import { legsOf, type Stay, write } from '../../src/journey/plan'
import type { Change } from '../../src/journey/route'

const stay = (n: string, days: number): Stay => ({ town: townOf(n) as Town, onlyState: false, days })
const make = (list: [string, number][], start = '2027-02-03', o: Partial<JourneyRow> = {}): JourneyRow => ({
  id: 'x',
  title: 't',
  from: 'Pune',
  back: true,
  createdAt: 0,
  updatedAt: 0,
  ...o,
  days: write(
    list.map(([n, d]) => stay(n, d)),
    start,
    townOf('Pune') as Town,
    { back: true, ...o },
  ),
})
const south = () =>
  make([
    ['Panaji', 3],
    ['Hampi', 2],
    ['Mysuru', 2],
    ['Kochi', 3],
    ['Madurai', 1],
  ])
/** "Hampi 6-7" for every stay, in order. */
const read = (days: JourneyDay[]) =>
  legsOf(days).map((l) => {
    const d = (i: number) => Number(days[i]?.date.slice(8))
    return `${l.stop.home ? 'home ' : ''}${l.stop.town} ${d(l.first)}${l.last > l.first ? `-${d(l.last)}` : ''}`
  })
/** In Hampi, on its first day. */
const TODAY = '2027-02-06'
const run = (c: Change[], booked: Booked[] = [], released: string[] = [], j = south()) => preview(j, TODAY, c, booked, new Set(released))

describe('a change to a journey that has begun', () => {
  it('starts from a plan I know', () => {
    expect(read(south().days)).toEqual(['Panaji 3-5', 'Hampi 6-7', 'Mysuru 8-9', 'Kochi 10-12', 'Madurai 13', 'home Pune 14'])
    expect(threadOf(south(), TODAY).halts.map((h) => h.when)).toEqual(['past', 'here', 'next', 'next', 'next', 'next'])
  })
  it('ill: one more day here, and everything after it moves', () => {
    const p = run([{ do: 'stay', by: 1, why: 'ill' }])
    expect(read(p.row.days)).toEqual(['Panaji 3-5', 'Hampi 6-8', 'Mysuru 9-10', 'Kochi 11-13', 'Madurai 14', 'home Pune 15'])
    expect(p.laid.say).toBe('1 day more in Hampi')
    expect(p.moves.lost).toEqual([])
    expect(p.moves.end).toEqual({ was: '2027-02-14', now: '2027-02-15' })
  })
  it('a ticket holds: the longest stay before it gives the day', () => {
    const t = [{ id: 't', title: 'Train to Madurai', from: 'Kochi', to: 'Madurai', date: '2027-02-12' }]
    const p = run([{ do: 'stay', by: 1 }], t)
    expect(p.laid.broken).toEqual([])
    expect(read(p.row.days)).toEqual(['Panaji 3-5', 'Hampi 6-8', 'Mysuru 9-10', 'Kochi 11-12', 'Madurai 13', 'home Pune 14'])
    expect(p.told).toEqual(['Kochi has 1 day less, so that this booking stays good: Train to Madurai.'])
  })
  it('a ticket that cannot hold is named, and only he lets it go', () => {
    const t = [{ id: 't', title: 'Train to Mysuru', from: 'Hampi', to: 'Mysuru', date: '2027-02-07' }]
    const p = run([{ do: 'stay', by: 1 }], t)
    expect(p.laid.broken.map((b) => [b.knot.id, b.why])).toEqual([['t', 'You would still be in Hampi 1 day more.']])
    const q = run([{ do: 'stay', by: 1 }], t, ['t'])
    expect(q.laid.broken).toEqual([])
    expect(q.check[0]).toBe('Cancel Train to Mysuru, Sun 7 Feb. The app cannot do that for you.')
  })
  it('leaving a place out gives its days back, up to the next ticket', () => {
    expect(read(run([{ do: 'remove', place: 'Kochi' }]).row.days)).toEqual([
      'Panaji 3-5',
      'Hampi 6-7',
      'Mysuru 8-9',
      'Madurai 10',
      'home Pune 11',
    ])
    const home = [{ id: 'h', title: 'Flight home', from: 'Madurai', to: 'Pune', date: '2027-02-13' }]
    const p = run([{ do: 'remove', place: 'Kochi' }], home)
    expect(read(p.row.days)).toEqual(['Panaji 3-5', 'Hampi 6-7', 'Mysuru 8-9', 'Madurai 10-13', 'home Pune 14'])
    expect(p.moves.lost).toEqual(['KL'])
    expect(p.told).toEqual(['Madurai gets 3 days more, so that this booking stays good: Flight home.'])
    expect(p.check.some((c) => c.startsWith('Mysuru to Madurai'))).toBe(true)
  })
  it('a new place goes where the road is shortest, or where he says', () => {
    expect(read(run([{ do: 'add', place: 'Ooty', days: 2 }]).row.days)[3]).toBe('Ooty 10-11')
    expect(read(run([{ do: 'add', place: 'Munnar', after: 'Kochi' }]).row.days)[4]).toMatch(/^Munnar/)
    expect(run([{ do: 'add', place: 'Panaji', before: 'Hampi' }]).laid.cannot).toMatch(/behind you/)
    expect(run([{ do: 'add', place: 'Kochi' }]).laid.cannot).toBe('Kochi is in the plan already.')
    expect(run([{ do: 'add', place: 'Nowherepur' }]).laid.cannot).toMatch(/do not know/)
  })
  it('swap, move, trade, leave, ride', () => {
    expect(read(run([{ do: 'swap', place: 'Madurai', with: 'Rameswaram' }]).row.days)[4]).toMatch(/^Rameswaram/)
    expect(read(run([{ do: 'move', place: 'Kochi', before: 'Mysuru' }]).row.days).map((x) => x.split(' ')[0])).toEqual([
      'Panaji',
      'Hampi',
      'Kochi',
      'Mysuru',
      'Madurai',
      'home',
    ])
    expect(read(run([{ do: 'move', place: 'Mysuru', to: 'end' }]).row.days).at(-2)).toMatch(/^Mysuru/)
    expect(read(run([{ do: 'trade', a: 'Mysuru', b: 'Kochi' }]).row.days)[2]).toMatch(/^Kochi/)
    expect(read(run([{ do: 'leave', when: 'tomorrow' }]).row.days).slice(1, 3)).toEqual(['Hampi 6', 'Mysuru 7-8'])
    expect(read(run([{ do: 'leave' }]).row.days).slice(1, 3)).toEqual(['Hampi 6', 'Mysuru 7-8'])
    const fly = run([{ do: 'ride', by: 'flight', place: 'Kochi' }])
    expect(fly.row.rides).toEqual({ Kochi: 'flight' })
    expect(fly.moves.rides.map((r) => [r.from, r.to, r.by])).toEqual([['Mysuru', 'Kochi', 'flight']])
  })
  it('a new last day: longer goes to the shortest stay, shorter takes from the longest, then a place goes', () => {
    const two = run([{ do: 'end', by: -2 }])
    expect(read(two.row.days).at(-1)).toBe('home Pune 12')
    expect(two.moves.lost).toEqual([])
    const tight = run([{ do: 'end', date: '2027-02-09' }])
    expect(tight.moves.end.now <= '2027-02-09').toBe(true)
    expect(tight.laid.dropped.length).toBeGreaterThan(0)
    expect(read(run([{ do: 'end', by: 2 }]).row.days).at(-1)).toBe('home Pune 16')
    // "Take me home": everything goes, and he is told which day is the first possible one.
    const now = run([{ do: 'end', date: TODAY }])
    expect(read(now.row.days)).toEqual(['Panaji 3-5', 'Hampi 6', 'home Pune 6'])
    const booked = [{ id: 't', title: 'Train to Mysuru', from: 'Hampi', to: 'Mysuru', date: '2027-02-07' }]
    expect(run([{ do: 'end', date: TODAY }], booked).laid.broken.map((b) => b.knot.id)).toEqual(['t'])
  })
  it('what lies behind him never changes', () => {
    expect(run([{ do: 'remove', place: 'Panaji' }]).laid.cannot).toMatch(/You have been to Panaji/)
    expect(run([{ do: 'days', place: 'Panaji', days: 1 }]).laid.cannot).toMatch(/lies behind you/)
    expect(run([{ do: 'remove', place: 'Hampi' }]).laid.cannot).toMatch(/You are in Hampi now/)
  })
  it('ticks and notes stay with their place', () => {
    const j = south()
    const hampi = j.days[3]?.stops[0]
    if (hampi?.see[0]) hampi.see[0].done = true
    if (hampi) hampi.note = 'the boy with the boat'
    const kochi = j.days[7]?.stops[0]
    if (kochi) kochi.note = 'ask for Ammini'
    const p = run(
      [
        { do: 'stay', by: 2 },
        { do: 'stay', by: -1, place: 'Kochi' },
      ],
      [],
      [],
      j,
    )
    const all = p.row.days.flatMap((d) => d.stops)
    expect(all.filter((s) => s.town === 'Hampi').flatMap((s) => s.see.filter((x) => x.done)).length).toBe(1)
    expect(all.some((s) => s.town === 'Hampi' && s.note.includes('boat'))).toBe(true)
    expect(all.some((s) => s.town === 'Kochi' && s.note.includes('Ammini'))).toBe(true)
  })
})

describe('any change at all, thousands of times', () => {
  // The same numbers every time, so a failure can be found again.
  const dice = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
  const land = TOWNS.filter((t) => !t.ut)
  it('keeps the calendar whole, the past untouched, the ticks and the tickets', () => {
    let done = 0
    for (let seed = 1; seed <= 2500; seed++) {
      const r = dice(seed)
      const pick = <T>(l: T[]) => l[Math.floor(r() * l.length)] as T
      const n = 2 + Math.floor(r() * 6)
      const names = [...new Set(Array.from({ length: n }, () => pick(land).name))].filter((x) => x !== 'Pune')
      const j = make(
        names.map((x) => [x, 1 + Math.floor(r() * 4)]),
        '2027-02-03',
        { back: r() < 0.6 },
      )
      for (const d of j.days) for (const s of d.stops) for (const x of s.see) if (r() < 0.3) x.done = true
      const today = addDays('2027-02-03', Math.floor(r() * (j.days.length + 2)) - 1)
      const t0 = threadOf(j, today)
      const booked: Booked[] = []
      t0.halts.forEach((h, i) => {
        const next = t0.halts[i + 1]
        if (next?.when === 'next' && r() < 0.35)
          booked.push({ id: `k${i}`, title: `${h.town} to ${next.town}`, from: h.town, to: next.town, date: h.dep })
      })
      const town = () => pick(names)
      const c = pick<Change>([
        { do: 'stay', by: pick([1, 2, 3, -1]) },
        { do: 'stay', by: pick([1, 2, -1, -2]), place: town() },
        { do: 'days', place: town(), days: 1 + Math.floor(r() * 5) },
        { do: 'remove', place: town() },
        { do: 'add', place: pick(land).name, days: 1 + Math.floor(r() * 3) },
        { do: 'add', place: pick(land).name, after: town() },
        { do: 'swap', place: town(), with: pick(land).name },
        { do: 'move', place: town(), before: town() },
        { do: 'move', place: town(), to: pick(['end', 'first'] as const) },
        { do: 'trade', a: town(), b: town() },
        { do: 'leave' },
        { do: 'leave', when: 'tomorrow' },
        { do: 'ride', by: pick(['bus', 'train', 'flight', 'car', 'bike'] as const), place: town() },
        { do: 'end', by: pick([-3, -2, -1, 1, 2]) },
      ])
      const before = JSON.stringify(j)
      let p = preview(j, today, [c], booked)
      const say = `seed ${seed}: ${JSON.stringify(c)} on ${today}, ${read(j.days).join(', ')}`
      expect(JSON.stringify(j), say).toBe(before)
      if (p.laid.cannot) continue
      if (p.laid.broken.length) {
        // Letting them go always ends it.
        const go = new Set(p.laid.broken.map((b) => b.knot.id))
        for (let k = 0; k < 9 && p.laid.broken.length; k++) {
          p = preview(j, today, [c], booked, go)
          for (const b of p.laid.broken) go.add(b.knot.id)
        }
        expect(p.laid.broken, say).toEqual([])
        for (const b of booked) if (go.has(b.id)) b.date = ''
      }
      done++
      const days = p.row.days
      // One day after the other, none missing and none twice.
      days.forEach((d, i) => {
        expect(d.date, `${say} → ${read(days).join(', ')}`).toBe(addDays(days[0]?.date as string, i))
        expect(d.stops.length, say).toBeGreaterThan(0)
      })
      // What lies behind him is the same, letter by letter.
      const past = (l: JourneyDay[]) => l.filter((d) => d.date < today)
      expect(past(days), say).toEqual(past(j.days))
      // The plan that is written down is the plan that was shown.
      expect(
        threadOf(p.row, today).halts.map((h) => [h.town, h.arr, h.dep]),
        say,
      ).toEqual(p.laid.halts.map((h) => [h.town, h.arr, h.dep]))
      // A ticket he kept still fits.
      for (const b of booked)
        if (b.date) {
          const i = p.laid.halts.findIndex((h, n) => h.town === b.from && p.laid.halts[n + 1]?.town === b.to && h.dep === b.date)
          expect(i, `${say} loses ${b.title}`).toBeGreaterThanOrEqual(0)
        }
      // No tick is lost while its place is in the plan.
      const ticks = (l: JourneyDay[]) =>
        l.flatMap((d) => d.stops.flatMap((s) => s.see.filter((x) => x.done).map((x) => `${s.town}:${x.name}`)))
      const left = new Set(p.laid.halts.map((h) => h.town))
      for (const x of ticks(j.days))
        if (left.has(x.split(':')[0] as string) && c.do !== 'swap') expect(ticks(days), `${say} loses ${x}`).toContain(x)
      expect(daysBetween(p.moves.end.now, days.at(-1)?.date as string)).toBe(0)
    }
    expect(done).toBeGreaterThan(1200)
  })
})
