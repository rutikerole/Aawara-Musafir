import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import { ringsAt } from '../../src/core/glance'
import {
  buildPlan,
  focusAt,
  inBy,
  type Moment,
  moments,
  offKey,
  repairs,
  setOption,
  throughTo,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** Four in the morning, half asleep: is the alarm still on the screen, and does the app believe what he says? */
const REAL = 'private/trip.json'
const packs: [string, TripPack][] = [['the made-up trip', fixture()]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
const HOUR = 3600_000
const MIN = 60_000
const none = new Set<string>()
const when = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`

for (const [name, pack] of packs) {
  const line = moments(pack, buildPlan(pack, []))
  describe(name, () => {
    it('on a night ride the alarm stays on the screen until it rings, and it rings before the stop', () => {
      const bad: string[] = []
      let seen = 0
      for (const m of line) {
        if (!m.leg || m.guess || m.cannot || m.change) continue
        const stop = throughTo(m).end
        const three = istToMs(istDate(stop), '03:00')
        if (m.start > three || stop < three + HOUR || stop > three + 6 * HOUR) continue
        for (let at = three; at < stop - 50 * MIN; at += 10 * MIN) {
          if (whereAt(line, at, none).riding !== m) continue
          const ring = ringsAt(line, at, none)
          seen++
          // No alarm any more is right only once it has rung.
          if (
            ring === null
              ? !line.some((x) => x.item.kind === 'sleep' && x.start < at && /alarm/i.test(x.item.text)) && at < stop - 55 * MIN
              : ring <= at || ring >= stop
          )
            bad.push(`${when(at)}: ${ring && when(ring)}`)
        }
      }
      expect(bad).toEqual([])
      if (name === 'the real trip') expect(seen).toBeGreaterThan(20)
    })

    it('after a missed ride the morning in an unplanned bed has its alarm, in time for the next one', () => {
      const bad: string[] = []
      let seen = 0
      for (const m of line.filter((x) => x.leg && !x.guess)) {
        const way = waysOn(pack, m.leg!, m.date, m.start + 10 * MIN)[0]
        if (!way) continue
        const now = moments(pack, buildPlan(pack, setOption([], m.leg!.id, way.option, way.later)))
        for (const ride of now) {
          if (!ride.leg || ride.guess || ride.cannot || ride.start < m.start || ride.start > m.start + 48 * HOUR) continue
          const hour = Number(istTime(ride.start).slice(0, 2))
          if (hour < 5 || hour > 7) continue
          const at = istToMs(istDate(ride.start), '03:10')
          const w = whereAt(now, at, none)
          if (w.riding || w.start || focusAt(now, at, none).stuck) continue
          seen++
          const ring = ringsAt(now, at, none)
          const up = now.some((x) => x.start >= at - 10 * MIN && x.start <= at && x.item.kind !== 'sleep')
          if (!up && (ring === null || ring <= at || ring >= ride.start))
            bad.push(`${when(at)} before ${when(ride.start)}: ${ring && when(ring)}`)
        }
      }
      expect(bad).toEqual([])
      if (name === 'the real trip') expect(seen).toBeGreaterThan(3)
    })

    it('a train that is usually late keeps him on board until it is usually in', () => {
      let seen = 0
      for (const leg of pack.legs)
        for (const [i, o] of [leg.primary, ...leg.planB].entries()) {
          if (!o.lately) continue
          const now = moments(pack, buildPlan(pack, setOption([], leg.id, i)))
          const m = now.find((x) => x.leg?.id === leg.id)
          if (!m || m.cannot || inBy(m) - m.end < 20 * MIN) continue
          seen++
          for (let at = m.end + MIN; at < inBy(m); at += 10 * MIN)
            expect(focusAt(now, at, none).current?.key, `${leg.id} ${o.name} ${when(at)}`).toBe(m.key)
        }
      if (name === 'the real trip') expect(seen).toBeGreaterThan(6)
    })

    it('"I have arrived" is believed: nothing tells him to get down there later', () => {
      const bad: string[] = []
      for (const m of line) {
        if (!m.leg || m.guess || m.cannot || m.on) continue
        const at = m.end - 40 * MIN
        if (at <= m.start) continue
        const f = focusAt(line, at, new Set([m.key, offKey(m)]))
        for (const x of [f.current, f.next] as (Moment | undefined)[]) {
          if (x === m) bad.push(`${when(at)} still on ${m.item.text}`)
          if (x && x === f.next && x.start < m.end + HOUR && /^(get (down|off)|arrive)\b/i.test(x.item.text))
            bad.push(`${when(at)} ${x.item.text}`)
        }
      }
      expect(bad).toEqual([])
    })

    it('nobody is sent to fetch a bag that was never left there', () => {
      const bad: string[] = []
      for (const m of line.filter((x) => x.leg && !x.guess))
        for (const mins of [180, 360, 480]) {
          const now = moments(pack, buildPlan(pack, [{ kind: 'delay', id: 'd', legId: m.leg!.id, mins, from: 'way' }]))
          for (const x of now) {
            if (!/\b(fetch|collect) (the|your) bag\b/i.test(x.item.text)) continue
            const mine = now.filter((y) => y.day === x.day && y.start <= x.start)
            if (
              x.day.timeline.some((y) => /\b(leave|put|drop) (the|your) bag\b/i.test(y.text)) &&
              !mine.some((y) => /\b(leave|put|drop) (the|your) bag\b/i.test(y.item.text))
            )
              bad.push(`${m.leg!.id} +${mins}: ${x.item.text}`)
          }
        }
      expect(bad).toEqual([])
    })

    it('ill before the day has begun: that day is the lost one', () => {
      const plan = buildPlan(pack, [])
      let seen = 0
      for (const d of plan.days.slice(1, -2)) {
        if (d.type !== 'trip') continue
        const at = istToMs(d.date, '04:00')
        if (whereAt(line, at).riding) continue
        if (line.some((m) => m.date === d.date && m.item.kind !== 'sleep' && m.start <= at)) continue
        if (!line.some((m) => m.leg && m.day === d.src && m.start > at)) continue
        // Dropping a state can give him the day in bed by itself. Every other way has to lose this very day.
        const first = repairs(pack, [], { lostDays: 1, reason: 'ill', at }).find((r) => r.ops.some((x) => x.kind === 'lost'))
        if (!first) continue
        seen++
        expect(first.plan.days.find((x) => x.date === d.date)?.type, d.date).toBe('free')
      }
      expect(seen).toBeGreaterThan(3)
    })
  })
}
