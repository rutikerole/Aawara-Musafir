import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import {
  apart,
  BE_THERE,
  buildPlan,
  byWhen,
  caughtUp,
  focusAt,
  isOver,
  landing,
  lostTrack,
  type Moment,
  moments,
  nightAt,
  notesOn,
  type PlanOp,
  setOption,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** He breaks something and never settles it. Whatever hour he opens the app, it may only ever put him in one place. */
const REAL = 'private/trip.json'
const HOUR = 3600_000
const packs: [string, TripPack][] = [['the made-up trip', fixture()]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
const none = new Set<string>()
const when = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`
const inOrder = (l: Moment[]) => l.filter((m) => m.leg).sort((a, b) => a.n - b.n)

for (const [name, pack] of packs)
  describe(`one place at a time on ${name}`, () => {
    const base = moments(pack, buildPlan(pack, []))
    const legs = inOrder(base)
    /** Every journey missed, every way out taken, and nothing done after that. */
    const cases = legs.flatMap((m) => {
      const after = m.start + 10 * 60_000
      if (!m.leg) return []
      const id = m.leg.id
      return waysOn(pack, m.leg, m.date, after, { option: 0, later: 0 }).map((w) => ({
        say: `${id}, ${w.o.name}${w.later ? ` +${w.later}` : ''}`,
        id,
        after,
        ops: setOption([], id, w.option, w.later) as PlanOp[],
      }))
    })
    const walk = (
      see: (c: (typeof cases)[number], t: number, line: Moment[], plan: ReturnType<typeof buildPlan>) => string | undefined,
    ) => {
      const bad: string[] = []
      expect(cases.length).toBeGreaterThan(0)
      for (const c of cases) {
        const plan = buildPlan(pack, c.ops)
        const still = moments(pack, plan)
        const end = istToMs(plan.finish, '23:00') + 36 * HOUR
        // Close steps in the first two days, wide ones to the end of the trip.
        for (let t = c.after; t < end; t += t < c.after + 48 * HOUR ? 3 * HOUR : 19 * HOUR) {
          const line = still.some((m) => m.guess) ? moments(pack, plan, { now: t, done: none }) : still
          const x = see(c, t, line, plan)
          if (x) bad.push(`${c.say} @ ${when(t)}: ${x}`)
        }
      }
      expect([...new Set(bad)].slice(0, 40).join('\n')).toBe('')
    }

    it('a broken journey is never forgotten, and the bed is in the town it broke in', () =>
      walk((_c, t, line, plan) => {
        const f = focusAt(line, t, none)
        const broken = inOrder(line).find((m) => m.cannot)
        if (broken && f.stuck !== broken) return `${broken.leg?.id} is broken and nobody says so`
        if (!broken?.cannot || broken.cannot.why === 'lost' || t < broken.cannot.arrives) return
        const w = whereAt(line, t, none)
        const n = nightAt(pack, plan, line, t, none)
        if (w.riding) return `rides ${w.riding.leg?.id} although ${broken.leg?.id} is broken`
        if (n?.kind === 'bed' && w.spot && apart(n.spot, w.spot)) return `is in ${w.spot.name}, sleeps in ${n.spot.name}`
        if (n?.kind === 'ride') return `sleeps on ${n.m.leg?.id} although ${broken.leg?.id} is broken`
      }))
    it('nobody is home before the last journey is made', () =>
      walk((_c, t, line, plan) => {
        const last = inOrder(line).at(-1)
        const made = last && !last.cannot && !inOrder(line).some((m) => m.cannot) && t >= last.end
        const late = t > istToMs(plan.finish, '23:59') + 7 * 24 * HOUR
        if (isOver(plan, line, t, none) && !made && !late) return `the trip is called over, but ${last?.leg?.id} is not made`
        const n = nightAt(pack, plan, line, t, none)
        if (n?.kind === 'home' && !n.leaving && !made && !(last && !last.cannot && last.end < t + 30 * HOUR))
          return 'sleeps at home too early'
      }))
    it('before the first journey leaves he sleeps in his own bed', () => {
      const first = legs[0] as Moment
      const line = base
      expect(nightAt(pack, buildPlan(pack, []), line, istToMs(pack.startDate, '00:01'), none)).toMatchObject({
        kind: 'home',
        leaving: true,
      })
      for (const c of cases.filter((x) => x.id === first.leg?.id)) {
        const plan = buildPlan(pack, c.ops)
        const l = moments(pack, plan)
        const go = inOrder(l)[0] as Moment
        const n = nightAt(pack, plan, l, c.after, none)
        if (go.start > istToMs(istDate(c.after), '23:59') + 3 * HOUR) expect([c.say, n?.kind]).toEqual([c.say, 'home'])
      }
    })
    it('what he asks a day later leaves after he asks', () => {
      for (const m of legs)
        for (const late of [20, 44, 70]) {
          const at = m.start + late * HOUR
          for (const w of waysOn(pack, m.leg as never, m.date, at)) if (w.leaves !== null) expect(w.leaves).toBeGreaterThan(at - 1)
        }
      // A leg with a daily way out still has one two days later.
      expect(legs.filter((m) => m.leg && waysOn(pack, m.leg, m.date, m.start + 44 * HOUR).length > 0).length).toBeGreaterThan(
        legs.length / 3,
      )
    })
    it('"I am where the plan says" puts everything back in one place', () => {
      const bad: string[] = []
      for (const c of cases) {
        const plan = buildPlan(pack, c.ops)
        for (const t of [c.after + 60 * HOUR, c.after + 200 * HOUR]) {
          const line = moments(pack, plan, { now: t, done: none })
          if (!lostTrack(focusAt(line, t, none), t)) continue
          const done = new Set(caughtUp(line, t, none).map((m) => m.key))
          const again = moments(pack, plan, { now: t, done })
          const f = focusAt(again, t, done)
          if (f.stuck && f.stuck.start <= t) bad.push(`${c.say} @ ${when(t)}: still stuck at ${f.stuck.leg?.id}`)
          const w = whereAt(again, t, done)
          const plain = whereAt(base, t, none)
          if (w.spot && plain.spot && !f.stuck && apart(w.spot, plain.spot))
            bad.push(`${c.say} @ ${when(t)}: in ${w.spot.name}, the plan says ${plain.spot.name}`)
        }
      }
      expect(bad.join('\n')).toBe('')
    })
    it('the step "be there" and the card "be there by" say the same time', () => {
      const bad: string[] = []
      const see = (say: string, line: Moment[], only?: string) => {
        for (const m of line) {
          if (!m.leg || m.cannot || m.guess || (only && m.leg.id !== only)) continue
          const by = byWhen(line, m)
          const step = line.filter((x) => !x.leg && x.n < m.n && x.start > m.start - 150 * 60_000 && BE_THERE.test(x.item.text)).at(-1)
          if (by !== null && step && Math.abs(step.start - by) > 60_000)
            bad.push(`${say} ${m.leg.id}: step ${istTime(step.start)}, card ${istTime(by)}: ${step.item.text.slice(0, 40)}`)
        }
      }
      see('as planned', base)
      for (const c of cases) see(c.say, moments(pack, buildPlan(pack, c.ops)), c.id)
      expect([...new Set(bad)].join('\n')).toBe('')
    })
    it('a note with a date in it never passes for a note about another day', () => {
      for (const l of pack.legs)
        for (const o of [l.primary, ...l.planB]) {
          expect(notesOn(o, l, l.date)).toEqual(o.warnings ?? [])
          for (const n of notesOn(o, l, istDate(istToMs(l.date) + 48 * HOUR)))
            if (/\b\d{1,2} (Dec|Jan)\b/.test(n)) expect(n).toMatch(/^Written for /)
        }
    })
    it('every way out ends where the leg, or the leg it stands in for, should end', () => {
      for (const c of cases) {
        const m = moments(pack, buildPlan(pack, c.ops)).find((x) => x.leg?.id === c.id)
        if (m?.leg && m.option) expect(landing(m.leg, m.option).name).toBeTruthy()
      }
    })
  })
