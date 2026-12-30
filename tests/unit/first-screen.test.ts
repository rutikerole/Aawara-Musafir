import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import {
  apart,
  buildPlan,
  byWhen,
  focusAt,
  inBy,
  isBerth,
  type Moment,
  moments,
  nightAt,
  nightDate,
  offKey,
  type PlanOp,
  setOption,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/**
 * What the first screen says, half hour by half hour, after each journey is missed and each way out is taken.
 * The other simulator asks if the plan is right. This one asks if he would be told.
 */
const REAL = 'private/trip.json'
const HALF = 1800_000
const HOUR = 2 * HALF
const packs: [string, TripPack][] = [['the made-up trip', fixture()]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
const when = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`

function told(pack: TripPack, ops: PlanOp[], from: number, hours: number, ticks = false): string[] {
  const plan = buildPlan(pack, ops)
  const out: string[] = []
  const still = moments(pack, plan)
  const done = new Set<string>()
  for (let t = from; t < from + hours * HOUR; t += HALF) {
    const line = still.some((m) => m.guess) ? moments(pack, plan, { now: t, done }) : still
    // One kind of traveller never ticks anything. The other taps the big button at every step.
    if (ticks) for (const m of line) if (m.start <= t && m.start >= from && !m.cannot && !focusAt(line, t, done).stuck) done.add(m.key)
    const f = focusAt(line, t, done)
    const on = line.find(
      (m) => m.leg && !m.cannot && !m.guess && m.start >= from && m.start <= t && m.end > t && (!f.stuck || m.n < f.stuck.n),
    )
    if (on && !(f.current && f.current.n >= on.n)) out.push(`${when(t)} on board ${on.option?.name}, and the screen does not know it`)
    if (f.current?.guess) out.push(`${when(t)} on the way with ${f.current.option?.name}, whose time nobody knows`)
    // Every journey that still holds is announced before it leaves.
    const due = line.filter((m) => m.leg && !m.cannot && m.start > t && m.start < t + 3 * HOUR && (!f.stuck || m.n < f.stuck.n))
    const seen = [f.current, f.next, ...f.later]
    for (const m of due) if (!seen.includes(m)) out.push(`${when(t)} nothing about ${m.option?.name} at ${istTime(m.start)}`)
    // A chosen journey is never behind the broken one it caused.
    const chosen = line.find(
      (m) => m.leg && m.start > t && m.start < t + 3 * HOUR && !m.cannot && ops.some((o) => 'legId' in o && o.legId === m.leg?.id),
    )
    if (chosen && !seen.includes(chosen)) out.push(`${when(t)} nothing about ${chosen.option?.name}, which he chose`)
    // The headline names no train but the one he takes.
    for (const m of [f.current, f.next]) {
      if (!m || m.item.kind !== 'move') continue
      const ride: Moment | undefined = m.leg ? m : line.find((x) => x.leg && !x.cannot && x.start >= m.start)
      const named = m.item.text.match(/^\D*\b(\d{5})\b/)?.[1]
      if (named && ride?.option?.number && ride.option.number !== named && ride.start - m.start < 3 * HOUR)
        out.push(`${when(t)} "${m.item.text.slice(0, 40)}", but he takes ${ride.option.number}`)
    }
    // A change of train is announced.
    const w = whereAt(line, t, done)
    const via = w.riding?.option?.onward
    if (w.riding && via?.dep && w.riding.option?.to.name !== via.to?.name && !w.riding.change)
      out.push(`${when(t)} a hidden change on ${w.riding.option?.name}`)
  }
  return out
}

for (const [name, pack] of packs)
  describe(`the first screen on ${name}`, () => {
    const base = moments(pack, buildPlan(pack, []))
    // In four parts: all of it in one takes too long on a busy machine.
    it.each([0, 1, 2, 3])('tells him of every journey, whichever way out he takes, part %i', (part) => {
      const bad: string[] = []
      for (const [i, m] of base.filter((x) => x.leg).entries()) {
        if (!m.leg || i % 4 !== part) continue
        const after = m.start + 10 * 60_000
        for (const w of waysOn(pack, m.leg, m.date, after, { option: 0, later: 0 }))
          for (const ticks of [false, true])
            for (const x of told(pack, setOption([], m.leg.id, w.option, w.later), after, 48, ticks))
              bad.push(`${m.leg.id}, ${w.o.name}${w.later ? ' next day' : ''}${ticks ? ', ticking' : ''}: ${x}`)
      }
      expect([...new Set(bad)].join('\n')).toBe('')
    })
    it.each([false, true])('tells him of every journey on the plan as it is, ticking every step: %s', (ticks) => {
      const first = istToMs(pack.startDate, '06:00')
      const hours = ((base.at(-1)?.end ?? first) - first) / HOUR
      expect(hours).toBeGreaterThan(24)
      expect(told(pack, [], first, hours, ticks).join('\n')).toBe('')
    })
    it('keeps him on board after "I am on it", until the train is really in or he says that he has arrived', () => {
      const bad: string[] = []
      let n = 0
      for (const m of base) {
        if (!m.leg || m.cannot) continue
        const tapped = new Set([m.key])
        for (let t = m.start + 60_000; t < inBy(m); t += HALF) {
          n++
          const now = focusAt(base, t, tapped).current
          // His own steps on board, or one planned for after the paper arrival, may speak instead. Silence may not.
          if (now !== m && !(now && now.n > m.n)) bad.push(`${m.leg.id} ${when(t)}: ${now ? now.item.text : 'nothing'}`)
          if (focusAt(base, t, new Set([m.key, offKey(m)])).current === m)
            bad.push(`${m.leg.id} ${when(t)}: still on board after he got off`)
        }
        if (focusAt(base, inBy(m) + 60_000, tapped).current === m) bad.push(`${m.leg.id}: on board for ever`)
      }
      expect(n).toBeGreaterThan(10)
      expect(bad.join('\n')).toBe('')
    })
    it('never tells him to be somewhere before the journey that brings him there', () => {
      const legs = base.filter((m) => m.leg)
      const bad = legs.flatMap((m, i) => {
        const by = byWhen(base, m)
        const was = legs[i - 1]
        return by !== null && was && by < was.end ? [`${m.option?.name}: be there ${when(by)}, but he arrives ${when(was.end)}`] : []
      })
      expect(bad.join('\n')).toBe('')
    })
    it('never says a hotel is out of reach while nothing has gone wrong', () => {
      const plan = buildPlan(pack, [])
      const bad: string[] = []
      const first = istToMs(pack.startDate, '06:00')
      for (let t = first; t < (base.at(-1)?.end ?? first); t += HALF) {
        const page = plan.days.find((d) => d.date === nightDate(t))
        const n = nightAt(pack, plan, base, t)
        if (n?.kind === 'bed' && page?.type === 'trip' && page.src.stay && !isBerth(page.src) && apart(n.spot, page.src.stay))
          bad.push(`${when(t)} ${page.src.stay.area}`)
      }
      expect(bad.join('\n')).toBe('')
    })
  })
