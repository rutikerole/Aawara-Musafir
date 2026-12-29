import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime } from '../../src/core/clock'
import {
  apart,
  buildPlan,
  landing,
  type Moment,
  moments,
  nightAt,
  type PlanOp,
  repairs,
  setDelay,
  setOption,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/**
 * Everything that can go wrong, at every journey, and after it every step and every night compared with where he really is.
 * On the real trip if it is here (it is private), and on the made-up one everywhere else.
 */
const REAL = 'private/trip.json'
const HOUR = 3600_000
const packs: [string, TripPack][] = [['the made-up trip', fixture()]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])

function faults(pack: TripPack, ops: PlanOp[], from: number): string[] {
  const plan = buildPlan(pack, ops)
  const line = moments(pack, plan)
  const stop = line.find((m) => m.cannot && m.start > from - 24 * HOUR)?.n ?? Number.POSITIVE_INFINITY
  const out: string[] = []
  const at = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`
  let was: Moment | undefined
  for (const m of line) {
    if (m.n >= stop) break
    if (m.leg && m.option && !m.cannot) {
      if (was?.leg && was.option && m.start >= from) {
        if (m.start < was.end) out.push(`${m.leg.id} leaves ${at(m.start)} before ${was.leg.id} is over`)
        // A train in the next town is only right if the page sends him there first, in time.
        const sent =
          m.option.reach &&
          line.some((x) => x.key === `${m.key}.to` && x.start >= was!.end && x.end < m.start && x.item.place === m.option?.from.name)
        if (!sent && apart(landing(was.leg, was.option), m.option.from))
          out.push(`${m.leg.id} leaves from ${m.option.from.name}, he is elsewhere`)
      }
      was = m
      continue
    }
    if (m.start < from || m.item.anywhere) continue
    // The way to that train is the one step that leads out of the town he is in.
    if (m.key.endsWith('.to') && line.some((x) => x.option?.reach && m.key === `${x.key}.to`)) continue
    const w = whereAt(line, m.start)
    if (w.riding && !m.item.ride && m.start > w.riding.start)
      out.push(`${at(m.start)} "${m.item.text.slice(0, 50)}" while on ${w.riding.leg?.id}`)
    if (!w.riding && m.item.ride) out.push(`${at(m.start)} "${m.item.text.slice(0, 50)}" but he is not on board`)
    const spot = m.item.lat != null ? m.item : m.item.town && { lat: m.item.town[0], lng: m.item.town[1] }
    if (w.spot && apart(w.spot, spot)) out.push(`${at(m.start)} "${m.item.text.slice(0, 50)}" but he is in ${w.spot.name}`)
  }
  for (let t = from; t < Math.min(from + 5 * 24 * HOUR, (line.at(-1)?.end ?? from) - 6 * HOUR); t += 6 * HOUR) {
    const n = nightAt(pack, plan, line, t)
    if (!n) out.push(`${at(t)} no answer for tonight`)
    else if (n.kind === 'bed' && n.day?.stay && apart(n.spot, n.day.stay))
      out.push(`${at(t)} bed in ${n.day.stay.area}, but he is in ${n.spot.name}`)
    else if (n.kind === 'bed' && t < stop) {
      const w = whereAt(line, t)
      const moves = line.some((m) => m.leg && !m.cannot && m.end > t && m.start < t + 21 * HOUR)
      if (w.spot && !moves && apart(w.spot, n.spot)) out.push(`${at(t)} bed near ${n.spot.name}, but he never leaves ${w.spot.name}`)
    }
  }
  return out
}

for (const [name, pack] of packs)
  describe(`whatever breaks on ${name}`, () => {
    const base = moments(pack, buildPlan(pack, []))
    const legs = base.filter((m) => m.leg)
    const run = (tries: (m: Moment) => [string, PlanOp[], number][]) => {
      const bad: string[] = []
      let n = 0
      for (const m of legs)
        for (const [what, ops, from] of tries(m)) {
          n++
          for (const f of faults(pack, ops, from)) bad.push(`${m.leg?.id} ${what}: ${f}`)
        }
      expect(n).toBeGreaterThan(0)
      expect([...new Set(bad)].join('\n')).toBe('')
    }
    it('as written, nothing is out of place', () => expect(faults(pack, [], base[0]?.start ?? 0).join('\n')).toBe(''))
    it('he misses it and takes any other way, and then the first way on from there', () =>
      run((m) => {
        const after = m.start + 10 * 60_000
        if (!m.leg) return []
        return waysOn(pack, m.leg, m.date, after, { option: 0, later: 0 }).flatMap((w): [string, PlanOp[], number][] => {
          const ops = setOption([], m.leg?.id ?? '', w.option, w.later)
          const then = moments(pack, buildPlan(pack, ops)).find((x) => x.cannot && x.start > after)
          const say = `missed, ${w.o.name}${w.later ? ' next day' : ''}`
          const one: [string, PlanOp[], number] = [say, ops, after]
          if (!then?.cannot || !then.leg) return [one]
          const next = waysOn(pack, then.leg, then.date, then.cannot.arrives + HOUR / 2, undefined, {
            at: then.cannot.at,
            aboard: then.cannot.option.number,
          })[0]
          return next ? [one, [`${say}, then ${next.o.name}`, setOption(ops, then.leg.id, next.option, next.later), after]] : [one]
        })
      }))
    it('it is late, by one hour to twelve', () =>
      run((m) =>
        [60, 180, 360, 720].flatMap((mins) =>
          (['start', 'way'] as const).map((from): [string, PlanOp[], number] => [
            `${mins} min late (${from})`,
            setDelay([], m.leg?.id ?? '', mins, from),
            m.start + 60_000,
          ]),
        ),
      ))
    it.each([1, 2])('he is ill, needs rest or loses %i day(s), before the journey or because of it', (lostDays) =>
      run((m) =>
        [
          { at: m.start - 90 * 60_000, missed: undefined },
          { at: m.start + 30 * 60_000, missed: m.leg?.id },
          { at: m.end + 2 * HOUR, missed: undefined },
        ].flatMap((q) =>
          repairs(pack, [], { lostDays, reason: 'ill', ...q })
            .slice(0, 5)
            .map((r): [string, PlanOp[], number] => [
              `${q.missed ? 'missed' : 'ill'} ${istDate(q.at).slice(5)} ${istTime(q.at)}, -${lostDays}, ${r.id}`,
              r.ops,
              q.at,
            ]),
        ),
      ),
    )
  })
