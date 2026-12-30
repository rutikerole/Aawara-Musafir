import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { istDate, istTime, istToMs } from '../../src/core/clock'
import { getUp, glance, secondKey, secondTicket } from '../../src/core/glance'
import {
  buildPlan,
  byWhen,
  focusAt,
  inBy,
  legsInHand,
  type Moment,
  moments,
  nightAt,
  offKey,
  type PlanOp,
  repairs,
  setDelay,
  takeWay,
  waysOn,
  whereAt,
} from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import { fixture } from '../fixture'

/** What a doubter found by missing every ride, running late, falling ill, and doing two of these at once. */
const REAL = 'private/trip.json'
const packs: [string, TripPack][] = [['the made-up trip', fixture()]]
if (existsSync(REAL)) packs.push(['the real trip', JSON.parse(readFileSync(REAL, 'utf8')) as TripPack])
const HOUR = 3600_000
const MIN = 60_000
const none = new Set<string>()
const when = (n: number) => `${istDate(n).slice(5)} ${istTime(n)}`

for (const [name, pack] of packs) {
  const real = name === 'the real trip'
  const line = moments(pack, buildPlan(pack, []))
  const rides = line.filter((m) => m.leg && !m.guess && !m.cannot)
  const row = (ops: PlanOp[], now: number, done: ReadonlySet<string> = none) => {
    const plan = buildPlan(pack, ops)
    const l = moments(pack, plan)
    return glance({
      pack,
      line: l,
      now,
      done,
      focus: focusAt(l, now, done),
      night: nightAt(pack, plan, l, now, done),
      bookings: [],
      beds: new Map(),
      dues: [],
    })
  }

  describe(name, () => {
    it('"I am on it" does not end the ride: lateness still goes to the one he sits in', () => {
      for (const m of rides) {
        const at = m.start + 5 * MIN
        if (at >= m.end) continue
        expect(legsInHand(line, at, new Set([m.key])).gone?.key, m.leg?.id).toBe(m.key)
        // Once he has got off, it is over.
        expect(legsInHand(line, at, new Set([m.key, offKey(m)])).gone?.key, m.leg?.id).not.toBe(m.key)
      }
    })

    it('one night has one alarm, and it leaves time for the way to the next ride', () => {
      const bad: string[] = []
      let seen = 0
      const ops: PlanOp[][] = [[]]
      for (const m of rides) {
        const way = waysOn(pack, m.leg!, m.date, m.start + 10 * MIN)[0]
        if (way) ops.push(takeWay([], m.leg!.id, way))
      }
      for (const o of ops) {
        const l = moments(pack, buildPlan(pack, o))
        for (const m of l) {
          if (!m.leg || m.guess || m.cannot) continue
          const hour = Number(istTime(m.start).slice(0, 2))
          if (hour < 5 || hour > 9) continue
          const eve = istToMs(istDate(m.start), '00:00') - 2 * HOUR
          const small = eve + 4 * HOUR
          if (whereAt(l, eve, none).riding || whereAt(l, small, none).riding || focusAt(l, small, none).stuck) continue
          const a = getUp(l, eve, none)
          const b = getUp(l, small, none)
          if (a === null || b === null || a > m.start || b > m.start) continue
          seen++
          if (a !== b) bad.push(`${m.leg.id}: ${when(a)} in the evening, ${when(b)} at night`)
          const by = l.find((x) => x.key === `${m.key}.to`)?.start ?? byWhen(l, m) ?? m.start
          if (b > by - 10 * MIN) bad.push(`${m.leg.id}: rings ${when(b)}, has to go ${when(by)}`)
        }
      }
      expect(bad).toEqual([])
      if (real) expect(seen).toBeGreaterThan(20)
    })

    it('what goes every few minutes is offered again after he missed one, until the last', () => {
      let seen = 0
      for (const m of rides) {
        const o = m.leg!.primary
        if (!o.till) continue
        seen++
        const last = istToMs(m.date, o.till)
        const soon = m.start + 5 * MIN
        if (soon + 10 * MIN < last) {
          const again = waysOn(pack, m.leg!, m.date, soon, { option: 0, later: 0 }).find((w) => w.option === 0 && w.later === 0)
          expect(again?.about, m.leg!.id).toBeGreaterThan(soon)
        }
        const after = waysOn(pack, m.leg!, m.date, last + MIN).find((w) => w.option === 0 && w.later === 0)
        expect(after, `${m.leg!.id} after the last one`).toBeUndefined()
      }
      if (real) expect(seen).toBeGreaterThan(3)
    })

    it('a way without a timetable does not count as moving before he can sit in it', () => {
      for (const m of rides) {
        const now = m.start + 15 * MIN
        const way = waysOn(pack, m.leg!, m.date, now).find((w) => w.about !== undefined && w.later === 0)
        if (!way) continue
        const l = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, way)))
        const ride = l.find((x) => x.leg?.id === m.leg!.id)
        expect(ride?.start, `${m.leg!.id} ${way.o.name}`).toBeGreaterThanOrEqual(now)
      }
    })

    it('a day lost to illness has no sights after that moment', () => {
      for (const d of buildPlan(pack, []).days) {
        if (d.type !== 'trip') continue
        const at = istToMs(d.date, '08:00')
        for (const r of repairs(pack, [], { lostDays: 1, reason: 'rest', at })) {
          const l = moments(pack, buildPlan(pack, r.ops))
          const sights = l.filter((x) => !x.leg && x.item.kind === 'see' && x.start >= at && istDate(x.start) === d.date)
          if (r.ops.some((x) => x.kind === 'still'))
            expect(
              sights.map((x) => x.item.text),
              d.date,
            ).toEqual([])
        }
      }
    })

    it('the second ticket of a way he took is asked for, until he has it', () => {
      let seen = 0
      for (const m of rides)
        for (const [i, o] of m.leg!.planB.entries()) {
          if (!o.onward?.dep) continue
          const ops: PlanOp[] = [{ kind: 'option', id: 'o', legId: m.leg!.id, option: i + 1 }]
          const l = moments(pack, buildPlan(pack, ops))
          const ride = l.find((x) => x.leg?.id === m.leg!.id) as Moment
          if (!ride || ride.cannot || ride.guess || !ride.change?.leaves || ride.change.gone) continue
          const at = ride.start - HOUR
          if (secondTicket(l, at, none)?.m.key !== ride.key) continue
          seen++
          expect(row(ops, at).book.small, `${m.leg!.id} ${o.name}`).toContain('second ticket')
          expect(row(ops, at, new Set([secondKey(ride)])).book.small).not.toContain('second ticket')
        }
      if (real) expect(seen).toBeGreaterThan(3)
    })

    it('when a ride is late, no old arrival time of it is left on the page', () => {
      const bad: string[] = []
      for (const m of rides) {
        const l = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, 300, 'way')))
        const ride = l.find((x) => x.leg?.id === m.leg!.id)
        if (!ride) continue
        for (const x of l)
          if (
            !x.leg &&
            x.item.arrives === m.leg!.id &&
            x.start < ride.end + 6 * HOUR &&
            /\b(on paper|timetable says|likely real)\b/i.test(x.item.text)
          )
            bad.push(`${m.leg!.id}: ${x.item.text}`)
      }
      expect(bad).toEqual([])
    })

    it('a ride that is usually late has him on board until then, unless he says he is there', () => {
      let seen = 0
      for (const m of rides)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 10 * MIN)) {
          if (w.paper === undefined || w.o.onward) continue
          const l = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, w)))
          const ride = l.find((x) => x.leg?.id === m.leg!.id)
          if (!ride || ride.cannot) continue
          seen++
          const at = w.paper + 5 * MIN
          expect(inBy(ride), w.o.name).toBeGreaterThan(at)
          expect(whereAt(l, at, none).riding?.key, w.o.name).toBe(ride.key)
          expect(whereAt(l, at, new Set([offKey(ride)])).riding, w.o.name).toBeUndefined()
        }
      if (real) expect(seen).toBeGreaterThan(3)
    })
  })
}
