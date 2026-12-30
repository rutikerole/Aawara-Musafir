import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { kmBetween } from '../../src/atlas/project'
import { sceneAt } from '../../src/companion/map/where'
import { bookings, chartBy } from '../../src/core/bookings'
import { addDays, istDate, istTime, istToMs, prettyDate } from '../../src/core/clock'
import type { TicketRow } from '../../src/core/db'
import {
  alarmFor,
  bothHeld,
  dueSay,
  getUp,
  glance,
  hurried,
  namesBoth,
  outOfReach,
  rideDues,
  roomBy,
  secondKey,
  secondTicket,
  stillOpen,
  unsaid,
} from '../../src/core/glance'
import { looseRooms, looseTickets } from '../../src/core/held'
import {
  apart,
  bedNow,
  beThereBy,
  buildPlan,
  byWhen,
  calledKey,
  choices,
  focusAt,
  inBy,
  isBerth,
  landing,
  lastBed,
  leaves,
  leavesFirst,
  legsInHand,
  type Moment,
  moments,
  nightAt,
  notesOn,
  offKey,
  type PlanOp,
  permitNow,
  problemsIn,
  repairs,
  reservedOnly,
  setCalled,
  setDelay,
  setOption,
  settle,
  sleepsIn,
  sooner,
  spare,
  stateAt,
  takeWay,
  waysOn,
  whereAt,
  wholeAgain,
} from '../../src/core/planner'
import { dueList, TRIED } from '../../src/core/todo'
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
      ops,
      line: l,
      now,
      done,
      focus: focusAt(l, now, done),
      night: nightAt(pack, plan, l, now, done),
      bookings: bookings(pack, plan, [], now),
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
          // First the ticket for the first train, then the one for the second. Sitting in the first, only the second is left.
          const before = row(ops, at)
          if (!before.book.small.includes('second ticket')) expect(before.ticket?.leg.id, `${m.leg!.id} ${o.name}`).toBe(m.leg!.id)
          if (ride.change.leaves > ride.start + 10 * MIN)
            expect(row(ops, ride.start + 5 * MIN).book.small, `${m.leg!.id} ${o.name}`).toContain('second ticket')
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

    it('a late first train does not move the second one: he catches it at its own hour, or he does not', () => {
      let kept = 0
      let lost = 0
      for (const m of rides)
        for (const [i, o] of [m.leg!.primary, ...m.leg!.planB].entries()) {
          if (!o.onward?.dep || !o.onward.arr || !o.arr) continue
          const took: PlanOp[] = i ? [{ kind: 'option', id: 'o', legId: m.leg!.id, option: i }] : []
          const before = moments(pack, buildPlan(pack, took)).find((x) => x.leg?.id === m.leg!.id)
          if (!before?.change?.leaves || before.cannot || before.change.gone) continue
          for (const mins of [60, 180, 360, 720]) {
            const ops: PlanOp[] = [...took, { kind: 'delay', id: 'd', legId: m.leg!.id, mins, from: 'way' }]
            const ride = moments(pack, buildPlan(pack, ops)).find((x) => x.leg?.id === m.leg!.id)
            if (!ride?.change?.leaves) continue
            const name = `${m.leg!.id} ${o.name} +${mins}`
            if (ride.change.gone) {
              lost++
              expect(ride.change.at, name).toBeGreaterThan(ride.change.leaves - 11 * MIN)
              // Much later he is still in that town, and nothing at the far end has begun.
              const now = ride.end + 5 * HOUR
              const plan = buildPlan(pack, ops)
              const l = moments(pack, plan, { now, done: none })
              expect(whereAt(l, now, none).spot?.name, name).toBe(ride.change.spot.name)
            } else {
              kept++
              expect(ride.end, name).toBe(before.end)
            }
          }
        }
      if (real) expect(Math.min(kept, lost)).toBeGreaterThan(3)
    })

    it('every way out it offers can be caught, and taking it changes something', () => {
      const bad: string[] = []
      for (const m of rides)
        for (const mins of [120, 240, 480]) {
          const ops = setDelay([], m.leg!.id, mins, 'way')
          const l = moments(pack, buildPlan(pack, ops))
          const stuck = l.find((x) => x.cannot && x.start < m.end + 48 * HOUR)
          if (!stuck?.cannot || !stuck.leg || stuck.cannot.why === 'unsure') continue
          const him = { at: stuck.cannot.at, aboard: stuck.cannot.option.number }
          for (const w of waysOn(pack, stuck.leg, stuck.date, stuck.cannot.arrives + 30 * MIN, undefined, him)) {
            const again = moments(pack, buildPlan(pack, takeWay(ops, stuck.leg.id, w))).find((x) => x.leg?.id === stuck.leg!.id)
            if (again?.cannot?.why === 'time') bad.push(`${m.leg!.id} +${mins}: ${w.o.name} at ${w.leaves && when(w.leaves)}`)
          }
        }
      expect(bad).toEqual([])
    })

    it('hours late, he does not check in and out at once, nor have breakfast in the afternoon', () => {
      const bad: string[] = []
      for (const m of rides)
        for (const mins of [240, 360, 720]) {
          const l = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, mins, 'way')))
          l.forEach((x, i) => {
            if (x.leg) return
            if (/\bbreakfast\b|\bsleep in\b/i.test(x.item.text) && x.item.at < '12:00' && istTime(x.start) >= '13:00')
              bad.push(`${m.leg!.id} +${mins}: ${x.item.text}`)
            if (!/^check in\b/i.test(x.item.text)) return
            const out = l.slice(i + 1).find((y) => y.leg || y.item.kind === 'sleep' || /\bcheck out\b/i.test(y.item.text))
            if (out && !out.leg && out.item.kind !== 'sleep' && out.start - x.start < 3 * HOUR)
              bad.push(`${m.leg!.id} +${mins}: in and out ${when(x.start)}`)
          })
        }
      expect(bad).toEqual([])
    })

    it('hour of leaving, hour of coming in, days between them and length agree on every ride', () => {
      const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
      const bad: string[] = []
      for (const leg of pack.legs)
        for (const o of [leg.primary, ...leg.planB]) {
          if (!o.dep || !o.arr || !o.durationMin || o.onward) continue
          const by = m(o.arr) - m(o.dep) + (o.arrDayOffset ?? 0) * 1440
          if (Math.abs(by - o.durationMin) > 20) bad.push(`${leg.id} ${o.name}: ${by} and ${o.durationMin} minutes`)
        }
      expect(bad).toEqual([])
    })

    it('a full train without a general coach is never the best way on while another one goes', () => {
      for (const m of rides) {
        const ways = choices(pack, [], m, m.start + 20 * MIN, { option: 0, later: 0 })
        const first = ways[0]
        if (first?.o.full && reservedOnly(first.o))
          expect(
            ways.every((w) => w.o.full && reservedOnly(w.o)),
            m.leg?.id,
          ).toBe(true)
      }
    })

    it('a train that is usually late: on board, the alarm is for the day on which it is not', () => {
      let seen = 0
      for (const m of rides)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN)) {
          if (w.paper === undefined || w.leaves === null || w.paper - w.leaves < 2 * HOUR) continue
          const l = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, w)))
          const r = l.find((x) => x.leg?.id === m.leg?.id)
          if (!r || r.cannot || r.end - r.paper! < HOUR) continue
          seen++
          const own = l.some((x) => x.item.kind === 'sleep' && x.start >= r.start && x.start < r.end && /alarm/i.test(x.item.text))
          if (own) continue
          const t = istToMs(istDate(r.paper!), alarmFor(l, r, r.end, r.start + MIN))
          expect(t > r.paper! ? t - 24 * HOUR : t, `${m.leg?.id} ${w.o.name}`).toBeLessThan(r.paper!)
        }
      if (real) expect(seen).toBeGreaterThan(2)
    })

    it('a ride in the same berth, taken a day later, is boarded like any other and needs a new ticket', () => {
      for (const m of rides.filter((x) => /^On your .* ticket/.test(x.option!.book.where))) {
        const ops: PlanOp[] = [{ kind: 'option', id: 'o', legId: m.leg!.id, option: 0, later: 1 }]
        const x = moments(pack, buildPlan(pack, ops)).find((y) => y.leg?.id === m.leg?.id)!
        expect(x.item.text).not.toMatch(/stay in your berth/i)
        expect(x.option!.book.where).not.toMatch(/^On your/)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN)) if (w.later) expect(w.o.book.where).not.toMatch(/^On your/)
      }
    })

    it('stranded until tomorrow, the bed is in the town of the next ride, not in one he did not reach', () => {
      const bad: string[] = []
      for (const m of rides)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN)) {
          if (w.leaves === null || istDate(w.leaves) === istDate(m.start) || w.o.mode === 'flight') continue
          const ops = takeWay([], m.leg!.id, w)
          const plan = buildPlan(pack, ops)
          const l = moments(pack, plan)
          const at = istToMs(istDate(w.leaves), '02:00')
          if (at < m.start || l.some((x) => x.leg && x.start < at && x.end > at)) continue
          const n = nightAt(pack, plan, l, at, none)
          if (n?.kind !== 'bed' || !n.day?.stay?.lat || !n.day.stay.lng) continue
          const { lat, lng } = w.o.from
          if (lat == null || lng == null) continue
          const km = kmBetween([n.day.stay.lng, n.day.stay.lat], [lng, lat])
          if (km > 15) bad.push(`${m.leg?.id} ${w.o.name}: ${n.day.stay.area}, ${Math.round(km)} km from ${w.o.from.name}`)
        }
      expect(bad).toEqual([])
    })

    it('a cab to the station and then a train: he is in the train, too, not at its end after an hour', () => {
      for (const m of rides)
        for (const [i, o] of m.leg!.planB.entries()) {
          if (o.dep || !o.onward?.dep || !o.onward.arr || o.mode === 'flight') continue
          for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN).filter((x) => x.option === i + 1)) {
            const l = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, w)))
            const r = l.find((x) => x.leg?.id === m.leg!.id)!
            if (r.guess || r.cannot) continue
            expect(istTime(r.end), `${m.leg!.id} ${o.name}`).toBe(o.onward.arr)
            expect(r.change?.leaves && istTime(r.change.leaves)).toBe(o.onward.dep)
          }
        }
    })

    it('when a way must be chosen first, nobody claims that every seat is booked', () => {
      for (const m of rides) {
        const l = moments(pack, buildPlan(pack, [{ kind: 'delay', id: 'd', legId: m.leg!.id, mins: 600, from: 'way' }]))
        const stuck = l.find((x) => x.cannot?.why === 'time')
        if (!stuck) continue
        const g = row([{ kind: 'delay', id: 'd', legId: m.leg!.id, mins: 600, from: 'way' }], stuck.start + 26 * HOUR)
        expect(g.book.small, m.leg!.id).not.toMatch(/every seat ahead is booked/i)
      }
    })

    it('missed again on the day after: "tomorrow" is one more day, not the same day as before', () => {
      for (const m of rides) {
        const w = waysOn(pack, m.leg!, m.date, m.start + 20 * MIN).find((x) => x.later === 1 && x.leaves !== null)
        if (!w) continue
        const once = takeWay([], m.leg!.id, w)
        const r = moments(pack, buildPlan(pack, once)).find((x) => x.leg?.id === m.leg!.id)
        if (!r || r.cannot) continue
        for (const w2 of waysOn(pack, r.leg!, r.date, r.start + 20 * MIN).filter((x) => x.leaves !== null)) {
          const r2 = moments(pack, buildPlan(pack, takeWay(once, m.leg!.id, w2))).find((x) => x.leg?.id === m.leg!.id)
          if (!r2) continue
          expect(r2.start, `${m.leg!.id} ${w.option} then ${w2.option}`).toBe(w2.leaves)
        }
      }
    })

    it.each([1, 2, 3])('the plan moved by %s days, then the next ride missed: the way he takes goes when it says', (lostDays) => {
      let seen = 0
      for (const m of rides) {
        const at = istToMs(m.date, '09:00')
        for (const r of repairs(pack, [], { lostDays, reason: 'ill', at }).slice(0, 2)) {
          const n = moments(pack, r.plan).find((x) => x.leg && x.start > at && !x.cannot && !x.guess)
          if (!n) continue
          for (const w of waysOn(pack, n.leg!, n.date, n.start + 20 * MIN).filter((x) => x.leaves !== null)) {
            const r2 = moments(pack, buildPlan(pack, takeWay(r.ops, n.leg!.id, w))).find((x) => x.leg?.id === n.leg!.id)
            if (!r2) continue
            seen++
            expect(r2.start, `${m.date} ${r.title}, ${n.leg!.id} way ${w.option}`).toBe(w.leaves)
          }
        }
      }
      if (real) expect(seen).toBeGreaterThan(20)
    })

    it('ill, and the answer is to drop a state: no sights on that day either', () => {
      let seen = 0
      for (const d of pack.days.slice(1)) {
        const at = istToMs(d.date, '06:30')
        for (const r of repairs(pack, [], { lostDays: 1, reason: 'ill', at }).filter((x) => x.cuts.length)) {
          seen++
          for (const m of moments(pack, r.plan))
            if (m.item.kind === 'see' && istDate(m.start) === d.date && m.start > at) expect(m.item.text, `${d.date} ${r.title}`).toBe('')
        }
      }
      expect(seen).toBeGreaterThan(0)
    })

    it('a flight without a known time stays in the list of what to buy until the evening', () => {
      for (const m of rides)
        for (const [i, o] of m.leg!.planB.entries()) {
          if (o.dep || o.mode !== 'flight' || o.book.rule === 'on-the-spot') continue
          const ops: PlanOp[] = [{ kind: 'option', id: 'o', legId: m.leg!.id, option: i + 1 }]
          const b = bookings(pack, buildPlan(pack, ops), [], istToMs(m.date, '13:00')).find((x) => x.leg.id === m.leg!.id)
          if (!b || b.date !== m.date) continue
          expect(b.urgency, `${m.leg!.id} ${o.name}`).not.toBe('missed')
          expect(b.departs).toBeGreaterThan(istToMs(m.date, '13:00'))
        }
    })

    it('a room booked for a night that moved or went is named, and is no bed for the new night', () => {
      const d = pack.days.find((x) => x.stay && !/berth/i.test(x.stay.area) && x.day > 3)!
      const beds = new Map([[d.day, { name: 'Hotel Test', phone: '' }]])
      const calm = buildPlan(pack, [])
      expect(looseRooms(pack, calm, beds, pack.startDate)).toEqual([])
      const plan = buildPlan(pack, [{ kind: 'lost', id: 'r', beforeDay: d.day, reason: 'rest' }])
      const [room] = looseRooms(pack, plan, beds, pack.startDate)
      expect(room?.was).toBe(d.date)
      expect(room?.now).toBe(plan.days.find((x) => x.type === 'trip' && x.src.day === d.day)?.date)
      const cut = pack.cuts.find((c) => c.removesDays.length)!
      const gone = new Map([[cut.removesDays[0]!, { name: 'Hotel Gone', phone: '' }]])
      const without = buildPlan(pack, [{ kind: 'cut', id: 'c', cutId: cut.id }])
      expect(looseRooms(pack, without, gone, pack.startDate)[0]?.now).toBeNull()
      // He rang them, and they moved it.
      expect(looseRooms(pack, plan, new Map([[d.day, { name: 'x', phone: '', date: room!.now! }]]), pack.startDate)).toEqual([])
    })

    it('a booked ticket for a ride that he cannot catch, or no longer takes, is named until it leaves', () => {
      let seen = 0
      for (const m of rides) {
        if (!m.option?.dep || !m.leg!.planB.length) continue
        const row = {
          id: `${m.leg!.id}.0`,
          legId: m.leg!.id,
          option: 0,
          title: 't',
          date: m.date,
          status: 'booked',
          pnr: '',
          note: '',
          files: [],
        } as unknown as TicketRow
        const at = m.start - 5 * HOUR
        const now = (ops: PlanOp[], t: number) => {
          const plan = buildPlan(pack, ops)
          const line = moments(pack, plan)
          return looseTickets(pack, bookings(pack, plan, [row], t), [row], line, t, new Set<string>())
        }
        expect(now([], at), m.leg!.id).toEqual([])
        const other = now([{ kind: 'option', id: 'o', legId: m.leg!.id, option: 1 }], at)
        if (leaves(m.leg!.primary, m.date) !== m.date) continue
        expect(other.length, m.leg!.id).toBe(1)
        expect(now([{ kind: 'option', id: 'o', legId: m.leg!.id, option: 1 }], m.start + HOUR)).toEqual([])
        seen++
      }
      expect(seen).toBeGreaterThan(1)
    })

    it('the words for two lost days name no weekday of the first plan', () => {
      for (const d of pack.days.slice(1, -2))
        for (const r of repairs(pack, [], { lostDays: 2, reason: 'ill', at: istToMs(d.date, '07:00') }))
          if (r.cuts.length > 1) expect(r.say).not.toMatch(/(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|as planned/)
    })

    it('a ride without a timetable, taken the evening before, goes at the hour of the ride it stands for', () => {
      let seen = 0
      const calm = moments(pack, buildPlan(pack, []))
      for (const m of rides)
        for (const w of choices(pack, [], calm.find((x) => x.leg?.id === m.leg!.id)!, m.start - 17 * HOUR)) {
          if (w.leaves !== null || w.about === undefined || istDate(m.start - 17 * HOUR) === istDate(m.start) || w.o.till) continue
          const plan = buildPlan(pack, takeWay([], m.leg!.id, w))
          const got = moments(pack, plan).find((x) => x.leg?.id === m.leg!.id)!
          expect(Math.abs(got.start - m.start), `${m.leg!.id} by ${w.o.mode}`).toBeLessThan(3.1 * HOUR)
          expect(got.start, m.leg!.id).toBe(w.about)
          seen++
        }
      if (real) expect(seen).toBeGreaterThan(0)
    })

    it('off a late flight he is not sent across a city in ninety minutes, and its check-in hour stays', () => {
      const pairs = rides.flatMap((m, i) => {
        const next = rides[i + 1]
        return m.option?.mode === 'flight' && next?.option?.mode === 'train' && apart(m.option.to, next.option.from)
          ? [[m, next] as const]
          : []
      })
      for (const [m, next] of pairs) {
        const mins = Math.floor((next.start - m.end) / 60_000 - 90)
        if (mins <= 0) continue
        const line = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, mins, 'start')))
        expect(line.find((x) => x.leg?.id === next.leg!.id)?.cannot, next.leg!.id).toBeDefined()
      }
      for (const m of rides.filter((x) => x.option?.mode === 'flight')) {
        const late = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, 180, 'start'))).find((x) => x.leg?.id === m.leg!.id)!
        expect(beThereBy(late)).toBe(beThereBy(m))
      }
    })

    it('a ticket for something that has left is not one to cancel for money', () => {
      const m = rides.find((x) => x.option?.dep && x.option.mode === 'flight') ?? rides[0]!
      const row = {
        id: 'x',
        legId: 'old',
        option: 0,
        title: 't',
        date: m.date,
        status: 'booked',
        pnr: '',
        note: '',
        files: [],
      } as unknown as TicketRow
      const says = (now: number) => problemsIn(pack, buildPlan(pack, []), [row], now).some((p) => /Cancel it for the refund/.test(p.text))
      expect(says(istToMs(m.date, '08:00'))).toBe(true)
      expect(says(istToMs(addDays(m.date, 1), '08:00'))).toBe(false)
    })

    it('hours late, nothing starts after the last hour at which the road can be begun', () => {
      for (const m of rides) {
        if (!m.leg!.latest) continue
        for (const mins of [240, 360, 480]) {
          const got = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, mins, 'start'))).find((x) => x.leg?.id === m.leg!.id)!
          if (got.start > istToMs(m.date, m.leg!.latest)) expect(got.cannot?.why, m.leg!.id).toBe('dark')
        }
      }
    })

    it('a day of rest or of fever has no packing, no way to the station and no key to hand in', () => {
      for (const d of pack.days.slice(1, -1))
        for (const reason of ['rest', 'ill'] as const)
          for (const r of repairs(pack, [], { lostDays: 1, reason, at: istToMs(d.date, '08:30') }).slice(0, 3)) {
            const day = moments(pack, r.plan).filter((m) => istDate(m.start) === d.date && m.start > istToMs(d.date, '08:30'))
            if (day.some((m) => m.leg)) continue
            for (const m of day) {
              expect(m.item.text, `${d.day} ${reason}`).not.toMatch(/\b(check out|hand in the key)\b/i)
              if (reason === 'ill') expect(m.item.kind, `${d.day} ${m.item.text}`).not.toBe('eat')
            }
          }
    })

    it.runIf(real)('the permit to write is for the day he really comes in, on every page', () => {
      const calm = buildPlan(pack, [])
      for (const p of pack.permits) if (p.needed) expect(permitNow(pack, calm, p).entry, p.name).toBe(p.entryOn)
      const at = istToMs(pack.legs.find((l) => l.id === 'L42')!.date, '09:00')
      const [first] = repairs(pack, [], { lostDays: 1, reason: 'ill', at })
      const ar = pack.permits.find((p) => p.state === 'AR')!
      const entry = permitNow(pack, first!.plan, ar).entry!
      expect(entry > ar.entryOn!).toBe(true)
      const due = dueList(pack, first!.plan, at, { checks: none, tickets: [], beds: new Set() }).find((d) =>
        /Arunachal permit/.test(d.title),
      )
      expect(due?.title).toContain(prettyDate(entry))
    })

    it.runIf(real)('the last night train to Gaya is gone: the flight and the train behind it come first, and keep the trip whole', () => {
      const m = rides.find((x) => x.leg!.id === 'L61')!
      const [first] = choices(pack, [], m, m.start + 5 * MIN, { option: 0, later: 0 })
      expect(first?.o.mode).toBe('flight')
      expect(first?.mend).toBeDefined()
    })

    it('before a day of rest nobody sets the alarm of the old morning', () => {
      let seen = 0
      for (const d of pack.days.slice(1)) {
        const s = pack.days[pack.days.indexOf(d) - 1]!.timeline.find((x) => x.kind === 'sleep' && !x.ride)
        if (!s || !/alarm at|alarm is at/i.test(s.text)) continue
        const plan = buildPlan(pack, [{ kind: 'lost', id: 'r', beforeDay: d.day, reason: 'rest' }])
        const l = moments(pack, plan)
        const night = l.find((x) => x.item.kind === 'sleep' && x.day.day === d.day - 1 && x.item.at === s.at)
        if (!night) continue
        seen++
        expect(night.item.text, `${d.day}`).not.toMatch(/alarm/i)
        expect(night.item.text.length).toBeGreaterThan(4)
      }
      if (real) expect(seen).toBeGreaterThan(3)
    })

    it('no sentence ends with "and"', () => {
      for (const m of rides)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN))
          for (const x of moments(pack, buildPlan(pack, takeWay([], m.leg!.id, w))))
            expect(x.item.text, `${m.leg?.id} ${w.o.name}`).not.toMatch(/\b(and|then|or)\.?$/i)
    })

    it('without a state, no word is left that was written for it', () => {
      for (const c of pack.cuts) {
        const ops: PlanOp[] = [{ kind: 'cut', id: 'c', cutId: c.id }]
        const now = settle(pack, ops)
        const text = new Set(moments(now, buildPlan(now, ops)).map((x) => x.item.text))
        for (const w of pack.without ?? []) {
          if (!c.losesStates.includes(w.state)) continue
          for (const x of w.items) {
            const old = pack.days.find((d) => d.day === x.day)?.timeline.find((t) => t.at === x.at)?.text
            expect(old, `${x.day} ${x.at}`).toBeTruthy()
            expect(text.has(old ?? ''), old).toBe(false)
          }
        }
      }
    })

    it('a flight taken a day later: the way to the airport comes along, and the alarm rings before it', () => {
      let seen = 0
      for (const m of rides.filter((x) => x.option?.mode === 'flight')) {
        const ops: PlanOp[] = [{ kind: 'option', id: 'o', legId: m.leg!.id, option: 0, later: 1 }]
        const l = moments(pack, buildPlan(pack, ops))
        const f = l.find((x) => x.leg?.id === m.leg?.id)
        const by = f && byWhen(l, f)
        if (!f || f.cannot || !by || Number(istTime(by).slice(0, 2)) > 11) continue
        const way = l.filter((x) => !x.leg && x.item.kind === 'move' && x.start > by - 5 * HOUR && x.start < by)
        if (!way.length) continue
        seen++
        const up = getUp(l, istToMs(istDate(by), '01:00'), none)
        expect(up, m.leg?.id).not.toBeNull()
        expect(up, m.leg?.id).toBeLessThanOrEqual(way[0]!.start)
      }
      if (real) expect(seen).toBeGreaterThan(0)
    })

    it('never says "book it now" for a ride that no way out reaches', () => {
      let seen = 0
      for (const m of rides) {
        const ops: PlanOp[] = [{ kind: 'delay', id: 'd', legId: m.leg!.id, mins: 240, from: 'way' }]
        const l = moments(pack, buildPlan(pack, ops))
        const stuck = l.find((x) => x.cannot && x.cannot.why === 'time')
        if (!stuck?.leg || !stuck.cannot) continue
        const now = Math.max(stuck.cannot.arrives, stuck.start) + HOUR
        const ticket = row(ops, now).ticket
        if (!ticket || ticket.leg.id === stuck.leg.id) continue
        const ways = waysOn(pack, stuck.leg, stuck.date, now, undefined, { at: stuck.cannot.at })
        if (!ways.length) continue
        seen++
        const ok = ways.some((w) => {
          const x = moments(pack, buildPlan(pack, takeWay(ops, stuck.leg!.id, w))).find((y) => y.leg?.id === ticket.leg.id)
          return x && (!x.cannot || x.cannot.why === 'unsure')
        })
        expect(ok, `${m.leg?.id} late, ${stuck.leg.id} gone, book ${ticket.leg.id}`).toBe(true)
      }
      if (real) expect(seen).toBeGreaterThan(2)
    })

    it('down in the evening, on in the morning from another station: he crosses the town before he sleeps', () => {
      for (const m of rides)
        for (const w of waysOn(pack, m.leg!, m.date, m.start + 20 * MIN)) {
          const l = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, w)))
          for (const x of l.filter((y) => y.key.endsWith('.to') && / Sleep there\.$/.test(y.item.text))) {
            const ride = l.find((y) => `${y.key}.to` === x.key)!
            expect(istDate(x.start) < istDate(ride.start), x.key).toBe(true)
            const up = getUp(l, istToMs(istDate(ride.start), '01:00'), none)
            if (up !== null) expect(up, x.key).toBeGreaterThan(x.end)
          }
        }
    })

    it('once the alarm on board has rung, he reads when the train comes in, not that he sleeps', () => {
      let seen = 0
      for (const x of line.filter((y) => y.item.kind === 'sleep' && /alarms? at \d\d:\d\d/i.test(y.item.text))) {
        const t = x.item.text.match(/alarms? at (\d\d:\d\d)/i)![1]!
        const ring = istToMs(istDate(x.start + 12 * HOUR), t)
        const ride = rides.find((r) => r.start <= x.start && inBy(r) > ring + 10 * MIN)
        if (!ride || ring < x.start) continue
        const now = ring + 5 * MIN
        const c = focusAt(line, now, none).current
        if (!c) continue
        seen++
        expect(c.item.kind === 'sleep' && !c.leg, x.item.text).toBe(false)
      }
      if (real) expect(seen).toBeGreaterThan(2)
    })

    it('on the plan as it is, the alarm rings before the first thing of the morning', () => {
      let seen = 0
      for (const d of buildPlan(pack, []).days) {
        const now = istToMs(d.date, '01:00')
        if (whereAt(line, now, none).riding || whereAt(line, now, none).start) continue
        const first = line.find((x) => x.start > istToMs(d.date, '03:00') && x.item.kind !== 'sleep')
        const up = getUp(line, now, none)
        if (up === null || !first || istDate(first.start) !== d.date) continue
        seen++
        expect(up, `${d.date}: ${first.item.text}`).toBeLessThanOrEqual(first.start)
      }
      if (real) expect(seen).toBeGreaterThan(8)
    })
  })
}

/** What the sixth doubter found: ways he found himself, days put in after a night on the way, and ticks from before the plan moved. */
for (const [name, pack] of packs) {
  const real = name === 'the real trip'
  const rides = moments(pack, buildPlan(pack, [])).filter((m) => m.leg && !m.guess && !m.cannot)
  const went = (m: Moment, at: number): PlanOp => ({ kind: 'there', id: `there-${m.leg?.id}`, legId: m.leg?.id ?? '', at })
  const lineAt = (ops: PlanOp[], now: number) => moments(pack, buildPlan(pack, ops), { now, done: none })

  describe(`${name}: another way, lost days, old ticks`, () => {
    it('whoever got there another way is there, and no earlier ride is still to come', () => {
      let seen = 0
      for (const [i, m] of rides.entries()) {
        const next = rides[i + 1]
        const missed = m.start + 10 * MIN
        const way = waysOn(pack, m.leg!, m.date, missed, { option: 0, later: 0 }).at(-1)
        if (!way || !next) continue
        const ops = takeWay([], m.leg!.id, way)
        const at = Math.max(next.end, missed)
        const line = lineAt([...ops, went(next, at)], at)
        const { spot } = whereAt(line, at, none)
        expect(apart(spot, next.leg!.primary.to), `${m.leg!.id} then ${next.leg!.id}`).toBe(false)
        for (const x of line)
          if (x.leg && x.start > at) expect(x.n, `${next.leg!.id}: ${x.leg.id}`).toBeGreaterThan(line.find((y) => y.own)!.n)
        const plan = buildPlan(pack, [...ops, went(next, at)])
        const list = bookings(pack, plan, [], at).filter((b) => b.departs > at)
        expect(list.map((b) => b.leg.id)).not.toContain(m.leg!.id)
        expect(list.map((b) => b.leg.id)).not.toContain(next.leg!.id)
        seen++
      }
      expect(seen).toBeGreaterThan(real ? 15 : 3)
    })

    it('a day of rest after a night on the way does not wake him for an arrival he has had', () => {
      let seen = 0
      for (const m of rides) {
        if (istDate(m.end) === istDate(m.start)) continue
        const at = m.start + 50 * MIN
        const slide = repairs(pack, [], { lostDays: 1, reason: 'rest', at }).find((r) => r.id === 'slide')
        if (!slide) continue
        const line = lineAt(slide.ops, at)
        const own = line.find((x) => x.leg?.id === m.leg!.id)
        if (!own) continue
        for (const x of line)
          if (!x.leg && x.item.arrives === m.leg!.id) {
            expect(Math.abs(x.start - own.end), `${m.leg!.id}: ${when(x.start)} ${x.item.text}`).toBeLessThan(6 * HOUR)
            seen++
          }
      }
      if (real) expect(seen).toBeGreaterThan(4)
    })

    it('a ride that goes a day later does not take the last arrival with it', () => {
      for (const m of rides) {
        const way = waysOn(pack, m.leg!, m.date, m.start + 10 * MIN, { option: 0, later: 0 }).find((w) => w.later > 0)
        if (!way) continue
        const line = lineAt(takeWay([], m.leg!.id, way), m.start)
        for (const x of line) {
          const from = !x.leg && x.item.arrives && line.find((y) => y.leg?.id === x.item.arrives)
          if (from && from.n < x.n) expect(x.start - from.end, `${m.leg!.id}: ${x.item.text}`).toBeLessThan(6 * HOUR)
        }
      }
    })

    it('what he ticked as booked comes back when the plan moves, and goes when it moves back', () => {
      const at = istToMs(pack.startDate, '12:00')
      const have = { tickets: [], beds: new Set<number>() }
      const list = dueList(pack, buildPlan(pack, []), at, { ...have, checks: none })
      const x = list.find(
        (d) =>
          // A try is no booking, whatever came of it.
          !TRIED.test(d.title) &&
          d.parts.filter((p) => p.leg && p.date).length > 0 &&
          d.parts.every((p) => (p.date ?? '') > addDays(istDate(at), 1)),
      )
      if (!x) return expect(real).toBe(false)
      const checks = new Set(x.ticks)
      expect(dueList(pack, buildPlan(pack, []), at, { ...have, checks }).some((d) => d.id.startsWith(x.id))).toBe(false)
      const slide = repairs(pack, [], { lostDays: 1, reason: 'rest', at }).find((r) => r.id === 'slide')!
      const moved = dueList(pack, slide.plan, at, { ...have, checks }).find((d) => d.id === `${x.id}.moved`)
      const part = x.parts.find((p) => p.date)!
      // On the new day another train may have to go. Then the old ticket is one to give back.
      const same = (slide.plan.options[part.leg!] ?? 0) === (buildPlan(pack, []).options[part.leg!] ?? 0)
      expect(moved?.why).toContain(same ? `now ${prettyDate(addDays(part.date!, 1))}` : 'not needed now, so cancel it')
      // Settled for the new day too.
      const both = new Set([...checks, ...moved!.ticks])
      expect(dueList(pack, slide.plan, at, { ...have, checks: both }).some((d) => d.id === `${x.id}.moved`)).toBe(false)
    })
  })
}

describe('round 12', () => {
  it('knows when the first chart is made', () => {
    // 05:01 to 14:00: by eight the evening before. Everything else: ten hours ahead.
    expect(when(chartBy(istToMs('2027-01-03', '10:35')))).toBe('01-02 20:00')
    expect(when(chartBy(istToMs('2027-01-03', '14:00')))).toBe('01-02 20:00')
    expect(when(chartBy(istToMs('2027-01-03', '14:01')))).toBe('01-03 04:01')
    expect(when(chartBy(istToMs('2027-01-03', '05:00')))).toBe('01-02 19:00')
  })

  it.each(packs)('nobody rides out to a place that is shut by then, only to ride back: %s', (_, pack) => {
    for (const m of moments(pack, buildPlan(pack, [])).filter((x) => x.leg && !x.guess)) {
      for (const way of waysOn(pack, m.leg!, m.date, m.start + 5 * MIN, { option: 0, later: 0 })) {
        const line = moments(pack, buildPlan(pack, takeWay([], m.leg!.id, way)))
        for (const x of line) {
          if (x.leg || x.item.kind !== 'move' || !/\bback\b/i.test(x.item.text)) continue
          const i = x.day.timeline.findIndex((t) => t.at === x.item.at && t.text === x.item.text)
          if (i < 0) continue
          const out = x.day.timeline.slice(0, i).findLastIndex((t) => t.kind === 'move')
          const between = x.day.timeline.slice(out + 1, i)
          if (x.day.timeline[out]?.legId || !between.some((t) => t.kind === 'see')) continue
          expect(
            between.some((t) => line.some((y) => y.day === x.day && y.item.at === t.at)),
            `${m.leg!.id} by ${way.o.name}: ${x.item.text}`,
          ).toBe(true)
        }
      }
    }
  })

  it.each(packs)('a plan that hangs on a full train says so: %s', (_, pack) => {
    for (const d of pack.days)
      for (const r of repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs(d.date, '06:30') }))
        for (const [i, day] of r.plan.days.entries())
          if (day.type === 'trip' && i >= 0)
            for (const t of day.src.timeline) {
              const leg = pack.legs.find((l) => l.id === t.legId)
              if (!leg || r.plan.covered.has(leg.id) || day.date < d.date) continue
              const o = [leg.primary, ...leg.planB][r.plan.options[leg.id] ?? 0]
              const own = (r.plan.options[leg.id] ?? 0) > 0 || !pack.days.some((x) => x.timeline.some((y) => y.legId === leg.id))
              if (o?.full && own)
                expect(
                  r.problems.some((p) => p.legId === leg.id),
                  `${d.day} ${r.title}: ${o.name}`,
                ).toBe(true)
            }
  })
})

describe('the seventh doubter', () => {
  const rides = (pack: TripPack) => moments(pack, buildPlan(pack, [])).filter((m) => m.leg && !m.guess && !m.cannot)
  const known = (m: Moment) => Boolean(m.option?.dep)

  it.each(packs)('a cancelled ride is never offered, never waited for, and undone without a trace: %s', (_, pack) => {
    for (const m of rides(pack).filter(known)) {
      const plan = buildPlan(pack, [])
      const ops = setCalled([], plan, m)
      const line = moments(pack, buildPlan(pack, ops))
      const me = line.find((x) => x.leg?.id === m.leg!.id)!
      expect(me.cannot?.why, m.leg!.id).toBe('dead')
      expect(me.cannot?.say).toMatch(/is cancelled/)
      const at = m.start - 3 * HOUR
      expect(focusAt(line, at, none).stuck?.leg?.id).toBe(m.leg!.id)
      // Hours after it should have left, nobody is on it.
      expect(whereAt(line, m.start + HOUR).riding?.leg?.id).not.toBe(m.leg!.id)
      const ways = choices(pack, ops, me, at)
      expect(ways.some((w) => w.option === 0 && w.later === 0)).toBe(false)
      // Another way settles it.
      const way = ways.find((w) => w.leaves !== null)
      if (way) {
        const next = moments(pack, buildPlan(pack, takeWay(ops, m.leg!.id, way))).find((x) => x.leg?.id === m.leg!.id)
        expect(next?.cannot?.say ?? '').not.toMatch(/is cancelled/)
      }
    }
  })

  it.each(packs)('ill on a day without a ride: stay in bed, and lose nothing: %s', (_, pack) => {
    const line = moments(pack, buildPlan(pack, []))
    let seen = 0
    for (const d of pack.days.slice(1)) {
      const at = istToMs(d.date, '10:00')
      const next = line.find((m) => m.leg && m.start > at)
      if (!next || whereAt(line, at).riding || istDate(beThereBy(next) ?? next.start) === d.date) continue
      if ((beThereBy(next) ?? next.start) < istToMs(addDays(d.date, 1), '05:00')) continue
      for (const reason of ['ill', 'rest'] as const) {
        const [first] = repairs(pack, [], { lostDays: 1, reason, at })
        expect(first?.id, `${d.day} ${reason}`).toBe('stay')
        expect(first?.loses).toEqual([])
        expect(first?.daysLate).toBe(0)
        // Every ride stands where it stood.
        const after = moments(pack, first!.plan).filter((m) => m.leg)
        expect(after.map((m) => `${m.leg!.id} ${m.start}`)).toEqual(line.filter((m) => m.leg).map((m) => `${m.leg!.id} ${m.start}`))
        // Two days, and one of them is today: only one is lost.
        const two = repairs(pack, [], { lostDays: 2, reason, at }).find((r) => r.id === 'slide')
        expect(two?.daysLate).toBe(1)
        seen++
      }
      // In the evening the day that counts is tomorrow.
      expect(repairs(pack, [], { lostDays: 1, reason: 'ill', at: istToMs(d.date, '20:00') })[0]?.id).not.toBe('stay')
    }
    if (pack !== packs[0]?.[1]) expect(seen).toBeGreaterThan(0)
  })

  it.each(packs)('eight hours late, and something else is there sooner: he is told: %s', (_, pack) => {
    for (const m of rides(pack).filter(known)) {
      const ops = setDelay([], m.leg!.id, 480, 'start')
      const me = moments(pack, buildPlan(pack, ops)).find((x) => x.leg?.id === m.leg!.id)!
      if (me.cannot) continue
      const now = m.start - 2 * HOUR
      const w = sooner(pack, ops, me, now)
      const all = choices(pack, ops, me, now + 30 * MIN, { option: 0, later: 0 })
      const good = all.filter(
        (x) => !x.breaks && !x.weak && !x.o.full && !x.o.loses?.length && x.arrives !== null && x.arrives < me.end - HOUR,
      )
      if (good.length) expect(w, m.leg!.id).toBeTruthy()
      if (w) expect(w.arrives!).toBeLessThan(me.end)
      // No hour of the train on time stands beside the new ones.
      for (const x of moments(pack, buildPlan(pack, ops)).filter((x) => !x.leg && x.n < me.n && x.start > m.start && x.start <= me.start))
        if (/^(be|stand|reach)\b/i.test(x.item.text))
          for (const h of x.item.text.match(/\d\d:\d\d/g) ?? []) expect(h).toBe(istTime(beThereBy(me)!))
    }
  })

  it.each(packs)('every ride he has to buy is on the to-do list, also after he goes another way: %s', (_, pack) => {
    const list = (ops: PlanOp[], now: number) => {
      const plan = buildPlan(pack, ops)
      const line = moments(pack, plan, { now, done: none })
      const books = stillOpen(bookings(pack, plan, [], now), line, now, none)
      const focus = focusAt(line, now, none)
      const checks = none
      const dues = dueList(pack, plan, now, { checks, tickets: [], beds: new Set() })
      return { line, books, dues, all: rideDues({ pack, ops, line, now, done: none, focus, bookings: books, dues, checks }) }
    }
    for (const m of rides(pack)) {
      const now = m.start + 5 * MIN
      const me = moments(pack, buildPlan(pack, [])).find((x) => x.leg?.id === m.leg!.id)!
      for (const w of choices(pack, [], me, now, { option: 0, later: 0 }).slice(0, 3)) {
        const { all, books, line } = list(takeWay([], m.leg!.id, w), now)
        const b = books.find((x) => x.leg.id === m.leg!.id)
        if (!b || b.status !== 'to-book' || b.option.book.rule === 'on-the-spot' || b.departs <= now) continue
        if (line.find((x) => x.leg?.id === b.leg.id)?.cannot) continue
        expect(
          all.some((d) => !d.past && d.parts.some((p) => p.leg === b.leg.id && (p.option ?? 0) === b.optionIndex)),
          `${m.leg!.id} by ${w.o.name}`,
        ).toBe(true)
      }
    }
  })

  it('a bed for the end of the night is not the bed of the next evening', () => {
    const pack = packs[0]![1]
    for (const m of rides(pack).filter((x) => known(x) && Number(istTime(x.end).slice(0, 2)) >= 18)) {
      const ops = setDelay([], m.leg!.id, 480, 'way')
      const line = moments(pack, buildPlan(pack, ops))
      const me = line.find((x) => x.leg?.id === m.leg!.id)!
      if (istTime(me.end) < '03:00' || istTime(me.end) > '09:00') continue
      const own = bedNow(line, me.end + 5 * MIN)
      if (own) expect(apart(me.option!.to, own.stay ?? undefined)).toBe(false)
    }
  })

  it('nobody is on board of a waitlisted or cancelled ride before he says so', () => {
    const pack = packs[0]![1]
    const plan = buildPlan(pack, [])
    const line = moments(pack, plan)
    const m = rides(pack).find((x) => known(x) && x.option?.mode === 'train')!
    const row = (status: TicketRow['status']) =>
      [{ id: 'x', legId: m.leg!.id, option: 0, title: '', date: istDate(m.start), status, files: [], at: 0 }] as unknown as TicketRow[]
    const at = m.start + 20 * MIN
    for (const status of ['waitlisted', 'cancelled'] as const) {
      expect(unsaid(line, bookings(pack, plan, row(status), at), at, none)?.key).toBe(m.key)
      expect(unsaid(line, bookings(pack, plan, row(status), at), at, new Set([m.key]))).toBeUndefined()
    }
    expect(unsaid(line, bookings(pack, plan, row('booked'), at), at, none)).toBeUndefined()
  })
})

describe('the eighth doubter', () => {
  const rides = (pack: TripPack) => moments(pack, buildPlan(pack, [])).filter((m) => m.leg && !m.guess && !m.cannot)

  it.each(packs)('a flight is cancelled and he goes by land: nothing sends him to the airport any more: %s', (_, pack) => {
    for (const m of rides(pack).filter((x) => x.option?.mode === 'flight')) {
      const ops = setCalled([], buildPlan(pack, []), m)
      const me = moments(pack, buildPlan(pack, ops)).find((x) => x.leg?.id === m.leg!.id)!
      const before = moments(pack, buildPlan(pack, [])).findLast((x) => x.leg && x.n < m.n)
      for (const w of choices(pack, ops, me, m.start - 4 * HOUR).filter((x) => /train|bus|cab/.test(x.o.mode))) {
        if (!apart(m.option!.from, w.o.from) && kmBetween([m.option!.from.lat!, m.option!.from.lng!], [w.o.from.lat!, w.o.from.lng!]) < 2.5)
          continue
        const line = moments(pack, buildPlan(pack, takeWay(ops, m.leg!.id, w)))
        const ride = line.find((x) => x.leg?.id === m.leg!.id)!
        for (const x of line.filter(
          (y) => !y.leg && y.n < ride.n && y.n > (before?.n ?? -1) && !y.item.arrives && y.start > m.start - 4 * HOUR,
        ))
          expect(x.item.text, `${m.leg!.id} by ${w.o.name}`).not.toMatch(/(leave for|taxi to|go early to) the airport/i)
      }
    }
  })

  it.each(packs)('a day of rest: every ride of that day still has its way there and its way on: %s', (_, pack) => {
    const plain = moments(pack, buildPlan(pack, []))
    for (const d of pack.days.slice(1, -1)) {
      const at = istToMs(d.date, '08:30')
      const slide = repairs(pack, [], { lostDays: 1, reason: 'rest', at }).find((r) => r.id === 'slide')
      if (!slide) continue
      const line = moments(pack, slide.plan)
      for (const m of plain.filter((x) => x.leg && x.day === d && x.start > at && x.item.kind === 'move')) {
        const now = line.find((x) => x.leg?.id === m.leg!.id)
        if (!now || now.cannot || now.option !== m.option || istDate(now.start) === istDate(m.start)) continue
        // The first step out of it, if it leads to another ride of that day.
        const next = plain.find((x) => x.n > m.n)
        const then = plain.find((x) => x.leg && x.n > m.n)
        if (!next || next.leg || next.item.kind !== 'move' || then?.day !== d) continue
        expect(
          line.some((x) => x.key === next.key && x.start >= now.end),
          `${d.day}: ${next.item.text}`,
        ).toBe(true)
      }
    }
  })

  it.each(packs)('late before it leaves: no line says the old hour, and no alarm rings for it: %s', (_, pack) => {
    for (const m of rides(pack).filter((x) => x.option?.dep))
      for (const mins of [240, 480]) {
        const line = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, mins, 'start')))
        const me = line.find((x) => x.leg?.id === m.leg!.id)!
        const last = line.findLast((x) => x.leg && x.n < me.n)
        for (const x of line.filter((y) => !y.leg && y.n < me.n && y.n > (last?.n ?? -1)))
          expect(x.item.text, `${m.leg!.id} ${mins}`).not.toMatch(new RegExp(`(train is at|leaves at) ${m.option!.dep}`))
      }
  })

  it.each(packs)('what they cancelled is neither a way out nor something to buy: %s', (_, pack) => {
    for (const m of rides(pack).filter((x) => x.option?.dep)) {
      const plan = buildPlan(pack, setCalled([], buildPlan(pack, []), m))
      expect(plan.called.has(calledKey(m.leg!.id, 0, m.date))).toBe(true)
      const ways = waysOn(pack, m.leg!, m.date, m.start - HOUR, undefined, { called: plan.called })
      expect(ways.some((w) => w.option === 0 && w.later === 0)).toBe(false)
      const dues = dueList(pack, plan, m.start - 24 * HOUR, { checks: none, tickets: [], beds: new Set() })
      expect(dues.some((d) => d.parts.some((p) => p.leg === m.leg!.id && !p.option && !p.done))).toBe(false)
      // Nor does he get up for it.
      const line = moments(pack, plan)
      expect(line.some((x) => !x.leg && /^get up\b/i.test(x.item.text) && x.start > m.start - 2 * HOUR && x.start < m.start)).toBe(false)
    }
  })

  it('hours after its time he can still say that he sits in it', () => {
    const pack = packs[0]![1]
    const line = moments(pack, buildPlan(pack, []))
    for (const m of rides(pack).filter((x) => x.option?.mode === 'train')) {
      const { gone } = legsInHand(line, inBy(m) + 2 * HOUR, new Set([m.key]))
      if (!line.some((x) => x.leg && x.n > m.n && x.start <= inBy(m) + 2 * HOUR)) expect(gone?.key).toBe(m.key)
    }
  })

  it('waitlisted and not answered: the map does not choose a town for him', () => {
    const pack = packs[0]![1]
    const plan = buildPlan(pack, [])
    const line = moments(pack, plan)
    const m = rides(pack).find((x) => x.option?.mode === 'train')!
    const now = m.end + HOUR / 2
    const tickets = [
      { id: 'x', legId: m.leg!.id, option: 0, title: '', date: istDate(m.start), status: 'waitlisted', files: [], at: 0 },
    ] as unknown as TicketRow[]
    const scene = sceneAt({
      pack,
      plan,
      line,
      now,
      today: istDate(now),
      done: none,
      focus: focusAt(line, now, none),
      phase: 'during',
      bookings: bookings(pack, plan, tickets, now),
    })
    expect(scene.asked?.key).toBe(m.key)
    expect(scene.start?.how).toBe('last')
    expect(scene.goals).toEqual([])
  })
})

describe('the ninth reader, tired', () => {
  const MOVE = ['see', 'eat', 'move']

  it.each(packs)('a day lost and he slept there: the next morning keeps its own steps: %s', (_, pack) => {
    const plain = moments(pack, buildPlan(pack, []))
    let seen = 0
    for (const d of pack.days.slice(1, -1)) {
      const at = istToMs(d.date, '08:30')
      const slide = repairs(pack, [], { lostDays: 1, reason: 'rest', at }).find((r) => r.id === 'slide')
      if (!slide) continue
      const line = moments(pack, slide.plan)
      const next = pack.days[pack.days.indexOf(d) + 1]
      const on = slide.plan.days.find((x) => x.type === 'trip' && x.src === next)?.date
      const first = plain.find((m) => m.day === next && m.leg)
      const came = line.findLast((m) => m.leg && m.day === d)
      // Only where the ride of the lost day came in on the evening before, and he had a bed.
      if (!next || !on || !came || came.cannot || isBerth(d) || !((slide.plan.later[came.leg!.id] ?? 0) > 0)) continue
      // A train that does not run on the new day has no way to its station either.
      const goes = first && line.find((x) => x.leg?.id === first.leg!.id)
      if (goes && (goes.cannot || goes.option !== first.option)) continue
      // In another train the towns pass at other hours.
      if (came.option !== plain.find((x) => x.leg?.id === came.leg!.id)?.option) continue
      for (const m of plain.filter((x) => x.day === next && !x.leg && MOVE.includes(x.item.kind) && (!first || x.n < first.n))) {
        seen++
        const now = line.find((x) => x.key === m.key)
        expect(now, `${d.day}: ${m.item.text}`).toBeDefined()
        expect(istDate(now!.start), `${d.day}: ${m.item.text}`).toBe(on)
      }
    }
    if (pack.days.length > 20) expect(seen).toBeGreaterThan(5)
  })

  it.each(packs)('no Tatkal is offered once the chart is made: %s', (_, pack) => {
    for (let t = istToMs(pack.days[0]!.date, '04:00'); t < istToMs(pack.days.at(-1)!.date, '23:00'); t += 6 * HOUR)
      for (const d of dueList(pack, buildPlan(pack, []), t, { checks: none, tickets: [], beds: new Set() })) {
        if (d.past || !/^try tatkal/i.test(d.title)) continue
        const goes = d.parts.flatMap((p) => {
          const m = moments(pack, buildPlan(pack, [])).find((x) => x.leg?.id === p.leg)
          return m ? [m.start] : []
        })
        if (goes.length) expect(chartBy(Math.max(...goes)) + 24 * HOUR, `${when(t)} ${d.title}`).toBeGreaterThan(t)
      }
  })
})

describe('the tenth reader, and the tenth check of the facts', () => {
  const plan0 = (pack: TripPack) => buildPlan(pack, [])

  it('the chart belongs to the hour the train leaves its first station, not to the hour he boards it', () => {
    const pack = fixture()
    const leg = pack.legs.find((l) => l.date === '2027-01-05')!
    leg.primary.dep = '11:10'
    leg.primary.book = { ...leg.primary.book, rule: 'general', originDate: '2027-01-04', originTime: '20:25' }
    const at = (t: string) => bookings(pack, plan0(pack), [], istToMs('2027-01-04', t)).find((b) => b.leg.id === leg.id)!
    expect(when(at('09:00').chart)).toBe('01-04 10:25')
    expect(at('10:20').say).toBe('You can book this now')
    expect(at('10:30').say).toContain('The first chart is made')
    // A train that starts where he boards it keeps its own hour.
    leg.primary.book.originDate = '2027-01-05'
    leg.primary.book.originTime = '11:10'
    expect(when(at('09:00').chart)).toBe('01-04 20:00')
  })

  it.each(packs)('no chart later than the one at the first station, and none after the train: %s', (_, pack) => {
    for (const b of bookings(pack, plan0(pack), [], istToMs(pack.startDate, '00:10')))
      if (b.option.mode === 'train') {
        expect(b.chart, b.option.number ?? '').toBeLessThanOrEqual(chartBy(b.departs))
        expect(b.chart, b.option.number ?? '').toBeLessThan(b.departs - 9 * HOUR)
      }
  })

  it('a train that was full and leaves within the hour gets a line above the ways, and the ways keep their order', () => {
    const now = istToMs('2027-01-05', '22:50')
    const way = (name: string, leaves: number | null, full: boolean, held = false) =>
      ({ o: { name, full, mode: 'train' }, leaves, held }) as unknown as Parameters<typeof leavesFirst>[0][number]
    const plane = way('a flight', null, false)
    expect(leavesFirst([plane, way('soon', now + 35 * MIN, true)], now)?.o.name).toBe('soon')
    expect(leavesFirst([plane, way('later', now + 5 * HOUR, true)], now)).toBeUndefined()
  })

  it.each(packs)('something late for more than a week does not stand on top any more: %s', (_, pack) => {
    for (const d of pack.days.slice(12)) {
      const at = istToMs(d.date, '12:00')
      const list = dueList(pack, plan0(pack), at, { checks: none, tickets: [], beds: new Set() }).filter((x) => !x.past)
      const top = list[0]
      const other = list.find((x) => x.due !== null && x.due > at && x.due - at < 2 * HOUR)
      if (top?.due && other) expect(at - top.due, `${d.day} ${top.title}`).toBeLessThan(7 * 24 * HOUR)
    }
  })

  it('what shuts today comes before what is only late', () => {
    const pack = fixture()
    const day = pack.days[4]!.date
    pack.todo = [
      { id: 'beds', title: 'Book two beds', why: '', by: `${addDays(day, -1)}T18:00` },
      { id: 'move', title: 'Move your boarding', why: '', by: `${day}T10:30`, mark: 'closes 19:55', until: `${day}T20:00` },
    ] as TripPack['todo']
    const first = (t: string) => dueList(pack, plan0(pack), istToMs(day, t), { checks: none, tickets: [], beds: new Set() })[0]?.id
    expect(first('10:40')).toBe('move')
    expect(first('19:30')).toBe('move')
    expect(first('20:30')).toBe('beds')
    const due = dueList(pack, plan0(pack), istToMs(day, '10:40'), { checks: none, tickets: [], beds: new Set() })[0]!
    expect(dueSay(due, istToMs(day, '10:40'))).toBe('Do it now, it closes at 19:55.')
    expect(dueSay({ ...due, mark: 'Tatkal opens' }, istToMs(day, '10:40'))).toBe('Open since 10:30.')
  })

  it.each(packs)('a plan that hangs on a full train is not the first advice while another costs as much: %s', (_, pack) => {
    for (const d of pack.days.slice(2, -3)) {
      const list = repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs(d.date, '09:00') })
      const hangs = (r: (typeof list)[number]) =>
        r.cuts.some((c) =>
          c.swap?.some((x) =>
            x.timeline.some((i) => {
              const l = pack.legs.find((y) => y.id === i.legId)
              return l && [l.primary, ...l.planB][r.plan.options[l.id] ?? 0]?.full
            }),
          ),
        )
      const [a] = list
      if (!a || !hangs(a)) continue
      const same = list.find(
        (r) => !hangs(r) && r.loses.length <= a.loses.length && r.daysLate <= a.daysLate && r.problems.length <= a.problems.length,
      )
      expect(same?.title, `${d.day}: ${a.title}`).toBeUndefined()
    }
  })

  it.each(packs)('the way he has just taken is a seat to book, also when it makes him miss the ride after it: %s', (name, pack) => {
    let seen = 0
    for (const m of moments(pack, plan0(pack)).filter((x) => x.leg && !x.cannot && !x.on)) {
      const now = m.start + 10 * MIN
      const way = choices(pack, [], m, now)[0]
      if (!way?.breaks || way.mend || way.leaves === null || way.o.book.rule === 'on-the-spot') continue
      const ops = takeWay([], m.leg!.id, way)
      const plan = buildPlan(pack, ops)
      const line = moments(pack, plan)
      const list = stillOpen(bookings(pack, plan, [], now), line, now, none)
      const g = glance({
        pack,
        ops,
        line,
        now,
        done: none,
        focus: focusAt(line, now, none),
        night: nightAt(pack, plan, line, now, none),
        bookings: list,
        beds: new Map(),
        dues: [],
      })
      seen++
      expect(g.book.big, `${m.leg!.id} ${way.o.name}`).not.toBe('Wait with booking')
    }
    // The made-up trip has no ride of this kind.
    if (name === 'the real trip') expect(seen).toBeGreaterThan(0)
  })

  it('a to-do that belongs to one way of travelling goes when he travels another way', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    pack.todo = [
      { id: 'car', title: 'Ask for a car', why: '', by: `${leg.date}T18:00`, way: { leg: leg.id, option: 0 } },
    ] as TripPack['todo']
    const list = (ops: PlanOp[]) =>
      dueList(pack, buildPlan(pack, ops), istToMs(leg.date, '08:00'), { checks: none, tickets: [], beds: new Set() })
    expect(list([]).map((d) => d.id)).toEqual(['car'])
    expect(list([{ kind: 'option', id: `opt-${leg.id}`, legId: leg.id, option: 1, later: 0 }])).toEqual([])
  })

  it('set down in front of the station, he is not sent to it by taxi: the rest of that line stays', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    const day = pack.days.find((d) => d.date === leg.date)!
    const i = day.timeline.findIndex((x) => x.legId === leg.id)
    const other = { ...leg.primary, name: 'Another bus', number: undefined, to: { name: 'Main station', lat: 15.5, lng: 74.5 } }
    leg.planB = [other as (typeof leg.planB)[number]]
    leg.primary.to = { name: 'Small station', lat: 15.55, lng: 74.5 }
    day.timeline = [
      ...day.timeline.slice(0, i + 1),
      {
        ...day.timeline[i]!,
        at: leg.primary.arr ?? '20:00',
        legId: undefined,
        kind: 'move',
        text: 'Auto to the main station. Leave the bag there.',
        place: 'Main station',
        lat: 15.5,
        lng: 74.5,
        mins: 30,
      },
    ] as typeof day.timeline
    const texts = (ops: PlanOp[]) =>
      moments(pack, buildPlan(pack, ops))
        .filter((m) => m.day === day || m.day.day === day.day)
        .map((m) => m.item.text)
    expect(texts([])).toContain('Auto to the main station. Leave the bag there.')
    const by = texts([{ kind: 'option', id: `opt-${leg.id}`, legId: leg.id, option: 1, later: 0 }])
    expect(by.join('|')).not.toContain('Auto to the main station')
    expect(by).toContain('Leave the bag there.')
  })

  it('a ride that comes in late and eats the time to change is said on the first screen, hours before', () => {
    let seen = 0
    for (const [name, pack] of packs) {
      const line0 = moments(pack, buildPlan(pack, []))
      for (const m of line0) {
        const next = line0.find((x) => x.leg && x.n > m.n)
        if (!m.leg || m.guess || m.cannot || !next?.leg || next.guess || next.loose || next.cannot) continue
        // As late as it can be while the next one still counts as caught.
        for (const mins of [60, 120, 180, 240, 360, 480]) {
          const ops = setDelay([], m.leg.id, mins, 'way')
          const plan = buildPlan(pack, ops)
          const line = moments(pack, plan)
          const me = line.find((x) => x.key === m.key)!
          const then = line.find((x) => x.leg && x.n > me.n)!
          if (then.cannot || then.loose || then.start !== next.start || spare(me, then) >= 50 * MIN) continue
          const now = m.start + 10 * MIN
          const g = glance({
            pack,
            ops,
            line,
            now,
            done: new Set([m.key]),
            focus: focusAt(line, now, new Set([m.key])),
            night: nightAt(pack, plan, line, now, new Set([m.key])),
            bookings: bookings(pack, plan, [], now),
            beds: new Map(),
            dues: [],
          })
          if (!g.ride.small.startsWith('Be at') && !g.ride.small.startsWith('Tight')) continue
          expect(g.ride.small, `${name} ${m.leg.id} ${mins} min late`).toContain('Tight: you come in at about')
          expect(g.ride.small).toContain('It broke')
          seen++
        }
      }
    }
    if (existsSync(REAL)) expect(seen).toBeGreaterThan(0)
  })

  it('a train that is in on paper can still be said to be late, for hours; off it, no more', () => {
    for (const [name, pack] of packs)
      for (const m of moments(pack, buildPlan(pack, []))) {
        if (m.option?.mode !== 'train' || m.guess || m.cannot || m.own) continue
        const line = moments(pack, buildPlan(pack, []))
        const now = inBy(m) + 2 * HOUR
        // Another ride has left since: then that one is the one he means.
        if (line.some((x) => x.leg && x.n > m.n && x.start <= now)) continue
        expect(legsInHand(line, now, none).gone?.key, `${name} ${m.leg?.id}`).toBe(m.key)
        expect(legsInHand(line, now, new Set([offKey(m)])).gone?.key).not.toBe(m.key)
      }
  })

  it('a plan for lost days brings the train that does run, and nobody ill has to tap for it', () => {
    let seen = 0
    for (const [name, pack] of packs)
      for (const d of pack.days.slice(3, 24))
        for (const lostDays of [1, 2])
          for (const r of repairs(pack, [], { lostDays, reason: 'ill', at: istToMs(d.date, '08:00') }).slice(0, 2)) {
            // What is left to tap brings a trouble of its own: that one is his to decide.
            for (const p of r.problems.filter((x) => x.fix)) {
              const ops = setOption(r.ops, p.legId!, p.fix!.option, r.plan.later[p.legId!] ?? 0)
              const then = problemsIn(pack, buildPlan(pack, ops), [], istToMs(d.date, '08:00')).filter((x) => x.legId === p.legId)
              expect(then.length, `${name} ${d.date} ${lostDays} ${r.title}: ${p.text}`).toBeGreaterThan(0)
            }
            if (/because the first choice does not run that day/.test(r.say)) seen++
          }
    if (existsSync(REAL)) expect(seen).toBeGreaterThan(0)
  })

  it('no room is looked for near "boarding point on your ticket"', () => {
    const spot = { name: 'Big Town, boarding point on your ticket', lat: 1, lng: 1 }
    expect(sleepsIn({ kind: 'bed', spot } as Parameters<typeof sleepsIn>[0])).toBe('A room in Big Town')
    expect(sleepsIn({ kind: 'bed', spot: { ...spot, name: 'Small Junction' } } as Parameters<typeof sleepsIn>[0])).toBe(
      'A room near Small Junction',
    )
  })

  it('every ride that still goes breaks the next one: then there is a plan that holds, and it is the least loss', () => {
    let seen = 0
    for (const [name, pack] of packs)
      for (const m of moments(pack, buildPlan(pack, []))) {
        if (!m.leg || m.guess || m.cannot || !m.option?.dep) continue
        for (const h of [4, 8]) {
          const ops = setDelay([], m.leg.id, h * 60, 'way')
          const line = moments(pack, buildPlan(pack, ops))
          const me = line.find((x) => x.key === m.key)!
          const next = line.find((x) => x.leg && x.n > me.n)
          if (!next?.cannot || !next.leg) continue
          const list = choices(pack, ops, next, me.end + 30 * MIN, undefined, { at: next.cannot.at })
          if (list.some((w) => (!w.breaks || w.mend) && w.turn === undefined)) continue
          const at = m.start + HOUR
          const r = wholeAgain(pack, ops, at, next.leg.id)
          expect(r, `${name}: ${m.leg.id} ${h} h late`).toBeDefined()
          const after = moments(pack, r!.plan).filter((x) => x.leg && x.start > at && x.start < at + 96 * HOUR)
          expect(
            after.filter((x) => x.cannot).map((x) => x.leg!.id),
            `${name}: ${m.leg.id} ${h} h late, ${r!.title}`,
          ).toEqual([])
          expect(r!.loses.length + r!.daysLate, r!.title).toBeLessThanOrEqual(1)
          seen++
        }
      }
    if (existsSync(REAL)) expect(seen).toBeGreaterThan(2)
  })

  it('a safety net is not called useless before he sits in the first train, or holds a sure seat in it', () => {
    let seen = 0
    for (const [name, pack] of packs)
      for (const x of pack.todo) {
        if (/^try\b/i.test(x.title)) continue
        for (const p of x.parts ?? []) {
          const leg = pack.legs.find((l) => l.id === p.leg)
          const o = leg && p.option ? leg.planB[p.option - 1] : undefined
          if (!leg || !o || !p.option) continue
          const plan = buildPlan(pack, [])
          const line = moments(pack, plan)
          const ride = line.find((m) => m.leg?.id === leg.id)
          if (!ride || ride.cannot) continue
          const spare = {
            id: `t-${leg.id}-${p.option}`,
            legId: leg.id,
            option: p.option,
            title: '',
            date: leaves(o, leg.date),
            status: 'booked',
            files: [],
            updatedAt: 1,
          } as unknown as TicketRow
          const first = { ...spare, id: `t-${leg.id}-0`, option: 0, date: leaves(leg.primary, leg.date) } as TicketRow
          const loose = (rows: TicketRow[], now: number, done: ReadonlySet<string> = none) =>
            looseTickets(pack, bookings(pack, plan, rows, now), rows, line, now, done).map((l) => l.row.id)
          const before = Math.min(ride.start, istToMs(spare.date, o.dep ?? '12:00')) - 20 * HOUR
          expect(loose([spare], before), `${name} ${x.id} ${leg.id}`).toEqual([])
          expect(loose([spare, { ...first, status: 'waitlisted' } as TicketRow], before)).toEqual([])
          // A sure seat in the first one: now the net costs money for nothing.
          expect(loose([spare, first], before)).toEqual([spare.id])
          expect(loose([spare], before, new Set([ride.key]))).toEqual([spare.id])
          seen++
        }
      }
    if (existsSync(REAL)) expect(seen).toBeGreaterThan(1)
  })

  it('a try that is ticked off never becomes a booking to change', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    const part = { leg: leg.id, text: 'the one train', option: 0 }
    const list = (title: string) => {
      pack.todo = [{ id: 'x', title, why: '', by: `${pack.startDate}T10:00`, parts: [part] }] as TripPack['todo']
      const at = istToMs(pack.startDate, '12:00')
      const plan = buildPlan(pack, [])
      const have = { tickets: [], beds: new Set<number>() }
      const [d] = dueList(pack, plan, at, { ...have, checks: none })
      const slide = repairs(pack, [], { lostDays: 1, reason: 'rest', at }).find((r) => r.id === 'slide')!
      return dueList(pack, slide.plan, at, { ...have, checks: new Set(d!.ticks) }).map((y) => y.id)
    }
    expect(list('Book the one train')).toEqual(['x.moved'])
    expect(list('Try Tatkal for the one train')).toEqual([])
  })

  it('after a late train the bed for this hour is in the town he came to, never in one he has left', () => {
    let named = 0
    for (const [name, pack] of packs)
      for (const m of moments(pack, buildPlan(pack, []))) {
        if (!m.leg || !m.option || m.guess || m.cannot) continue
        for (const h of [0, 3, 6, 9, 12]) {
          const plan = buildPlan(pack, h ? setDelay([], m.leg.id, h * 60, 'way') : [])
          const line = moments(pack, plan)
          const came = line.find((x) => x.key === m.key)
          if (!came || came.cannot) continue
          for (const at of [came.end + HOUR, came.end + 3 * HOUR]) {
            const last = line.filter((x) => x.leg && !x.cannot && x.end <= at + 0.5 * HOUR).at(-1)
            const bed = bedNow(line, at)
            if (last?.key !== m.key || !bed?.stay) continue
            expect(apart(landing(m.leg, m.option), bed.stay), `${name} ${m.leg.id} +${h}h ${istTime(at)}`).toBe(false)
            named++
          }
        }
      }
    if (existsSync(REAL)) expect(named).toBeGreaterThan(3)
  })

  it('before a flight without a known hour he is still in the state it leaves from, until he says he is on it', () => {
    if (!existsSync(REAL)) return
    const pack = JSON.parse(readFileSync(REAL, 'utf8')) as TripPack
    let seen = 0
    for (const leg of pack.legs)
      leg.planB.forEach((o, i) => {
        if (o.mode !== 'flight' || o.dep || (o.ends ?? leg.states.at(-1)) === leg.states[0]) return
        const line = moments(pack, buildPlan(pack, setOption([], leg.id, i + 1)))
        const m = line.find((x) => x.leg?.id === leg.id)
        if (!m?.guess || m.cannot) return
        const late = m.end - 1
        const before = stateAt(line, m.start - 1)
        expect(stateAt(line, late), leg.id).toBe(before)
        seen++
      })
    expect(seen).toBeGreaterThan(0)
  })

  it('one tick for two tickets: he is not sent to buy the second half again', () => {
    if (!existsSync(REAL)) return
    const pack = JSON.parse(readFileSync(REAL, 'utf8')) as TripPack
    let seen = 0
    for (const x of pack.todo)
      for (const p of x.parts ?? []) {
        const leg = pack.legs.find((l) => l.id === p.leg)
        const o = leg && p.option ? leg.planB[p.option - 1] : undefined
        if (!leg || !p.option || !o?.onward?.dep || !namesBoth(p.text)) continue
        const line = moments(pack, buildPlan(pack, setOption([], leg.id, p.option)))
        const m = line.find((y) => y.leg?.id === leg.id)!
        const at = m.start + 2 * HOUR
        expect(secondTicket(line, at, none)?.m.key).toBe(m.key)
        for (const c of [`todo.${x.id}`, `todo.${x.id}.${leg.id}.${p.option}@${m.date}`]) {
          const held = bothHeld(pack, line, [c])
          expect(held, c).toEqual([secondKey(m)])
          expect(secondTicket(line, at, new Set(held))).toBeUndefined()
        }
        expect(bothHeld(pack, line, ['todo.something', `todo.${x.id}.${leg.id}`])).toEqual([])
        seen++
      }
    expect(seen).toBeGreaterThan(0)
  })

  it('nobody is told to ring an office that is shut: it goes back in line until the next working morning', () => {
    const pack = fixture()
    // A Friday, whatever the year of the made-up trip.
    let day = pack.startDate
    while (!prettyDate(day).startsWith('Fri')) day = addDays(day, 1)
    pack.todo = [
      {
        id: 'ring',
        title: 'Ring the office',
        why: '',
        by: `${day}T09:30`,
        mark: 'the office opens',
        until: `${addDays(day, 9)}T16:00`,
        hours: ['09:30', '16:00'],
      },
      { id: 'bed', title: 'Find a bed', why: '', by: `${addDays(day, 1)}T10:00` },
    ] as TripPack['todo']
    const list = (d: string, t: string) =>
      dueList(pack, buildPlan(pack, []), istToMs(d, t), { tickets: [], beds: new Set<number>(), checks: none })
    expect(list(day, '09:20')[0]?.id).toBe('ring')
    expect(list(day, '12:00')[0]).toMatchObject({ id: 'ring', late: true })
    expect(list(day, '12:00')[0]?.say).toBeUndefined()
    const night = list(day, '23:30')
    expect(night[0]?.id).toBe('bed')
    expect(night[1]?.say).toBe(`The office opens on ${prettyDate(addDays(day, 3))} at 09:30.`)
    expect(list(addDays(day, 2), '20:00').find((d) => d.id === 'ring')?.say).toBe('The office opens tomorrow at 09:30.')
    expect(list(addDays(day, 3), '05:00').find((d) => d.id === 'ring')?.say).toBe('The office opens at 09:30.')
  })

  it('the plan that holds after a missed ride never puts him on that ride', () => {
    let offered = 0
    for (const [name, pack] of packs)
      for (const m of moments(pack, buildPlan(pack, []))) {
        if (!m.leg || !m.option || m.guess || m.cannot) continue
        for (const late of [0.2, 3]) {
          const at = m.start + late * HOUR
          const r = wholeAgain(pack, [], at, m.leg.id)
          if (!r) continue
          const line = moments(pack, r.plan)
          const again = line.find((x) => x.leg?.id === m.leg?.id)
          const say = `${name} ${m.leg.id} +${late}h: ${r.title}`
          if (again) expect(again.start, say).toBeGreaterThan(at)
          // An hour later he is still where that ride left from, and the next one starts there.
          const now = whereAt(line, at + HOUR)
          expect(now.riding, say).toBeUndefined()
          if (now.spot) expect(apart(now.spot, m.option.from), say).toBe(false)
          offered++
        }
      }
    if (existsSync(REAL)) expect(offered).toBeGreaterThan(10)
  })

  it('a waitlisted ticket is not to be bought again: the line says look, and steps back', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    pack.todo = [
      {
        id: 'train',
        title: 'Book the one train',
        why: '',
        by: `${pack.startDate}T10:00`,
        mark: 'seats are going',
        parts: [{ leg: leg.id, text: 'the one train', option: 0 }],
      },
      { id: 'bed', title: 'Find a bed', why: '', by: `${pack.startDate}T14:00` },
    ] as TripPack['todo']
    const at = istToMs(pack.startDate, '12:00')
    const list = (status?: string) =>
      dueList(pack, buildPlan(pack, []), at, {
        tickets: (status
          ? [{ id: 't', legId: leg.id, option: 0, title: '', date: leaves(leg.primary, leg.date), status, files: [], updatedAt: 1 }]
          : []) as unknown as TicketRow[],
        beds: new Set<number>(),
        checks: none,
      })
    expect(list()[0]).toMatchObject({ id: 'train', mark: 'seats are going' })
    const [first, second] = list('waitlisted')
    expect(first?.id).toBe('bed')
    expect(second).toMatchObject({ id: 'train', say: 'Waitlisted. Look now and then if it is confirmed.', mark: undefined })
    expect(list('booked').map((d) => d.id)).toEqual(['bed'])
  })

  it('a way that starts in another town stands behind one that fetches him where he is', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    const far = { name: 'Far Junction', lat: (leg.primary.from.lat ?? 0) + 0.5, lng: leg.primary.from.lng }
    const { onward: _, ...plain } = leg.planB[0] ?? leg.primary
    const train = {
      ...plain,
      mode: 'train',
      name: 'Far Express',
      number: '99991',
      from: far,
      reach: true,
      dep: '23:00',
      arr: '23:50',
      durationMin: 50,
      arrDayOffset: 0,
      confidence: 'verified',
    }
    const cab = {
      ...plain,
      mode: 'cab',
      name: 'Cab all the way',
      number: undefined,
      from: leg.primary.from,
      dep: undefined,
      arr: undefined,
      durationMin: 200,
      confidence: 'single',
    }
    leg.planB = [train, cab] as unknown as typeof leg.planB
    const m = moments(pack, buildPlan(pack, [])).find((x) => x.leg?.id === leg.id)!
    const list = choices(pack, [], m, Math.min(m.start + HOUR, istToMs(m.date, '20:00')), { option: 0, later: 0 })
    const names = list.map((c) => c.o.name)
    expect(names).toContain('Far Express')
    expect(names.indexOf('Cab all the way')).toBeLessThan(names.indexOf('Far Express'))
  })
  it('the train was hours late and left him no time to change: the app says so instead of trusting that he made it', () => {
    const pack = fixture()
    const line0 = moments(pack, buildPlan(pack, []))
    const rides = line0.filter((x) => x.leg)
    let seen = 0
    for (const [i, m] of rides.entries()) {
      const next = rides[i + 1]
      if (!next || next.guess || next.loose) continue
      const room = Math.round((next.start - m.end) / 60_000) - 40
      if (room < 30 || room > 1200) continue
      const line = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, room, 'start')))
      const then = line.find((x) => x.leg?.id === next.leg!.id)
      if (!then || then.cannot) continue
      expect(hurried(line, then)?.leg?.id).toBe(m.leg!.id)
      expect(hurried(line0, next)).toBeUndefined()
      seen++
    }
    expect(seen).toBeGreaterThan(0)
  })

  it("up before dawn, and the train left without him: last night's room is still his, but only if the next one leaves from that town", () => {
    const pack = fixture()
    for (const d of pack.days) {
      const on = pack.legs.find((l) => l.date > d.date)?.primary.from
      if (d.stay && !isBerth(d) && on) d.stay = { ...d.stay, lat: on.lat as number, lng: on.lng as number }
    }
    const plan = buildPlan(pack, [])
    const line = moments(pack, plan)
    let near = 0
    for (const d of pack.days) {
      const at = istToMs(addDays(d.date, 1), '04:15')
      const bed = lastBed(plan, line, at)
      if (!bed) continue
      near++
      expect(bed.date).toBe(d.date)
      expect(isBerth(bed)).toBe(false)
      const next = line.find((m) => m.leg && !m.cannot && m.start > at)!
      expect(apart(bed.stay!, next.option!.from)).toBe(false)
      expect(lastBed(plan, line, istToMs(addDays(d.date, 1), '09:00'))).toBeUndefined()
    }
    expect(near).toBeGreaterThan(0)
  })

  it('a note about a Tatkal day that is over does not send him there', () => {
    const pack = fixture()
    const leg = { ...pack.legs[0]!, date: '2027-01-10' }
    const said = 'Full on 29 Dec. Your chance is Tatkal on Sat 9 Jan: 10:00 for AC, 11:00 for sleeper. If a berth confirms, cancel the bus.'
    const at = (d: string, t: string) => notesOn(leg.primary, leg, '2027-01-10', [said], istToMs(d, t))[0]
    expect(at('2027-01-08', '09:00')).toBe(said)
    expect(at('2027-01-09', '11:30')).toBe(said)
    expect(at('2027-01-10', '08:00')).toBe('Full on 29 Dec. Its Tatkal is over. If a berth confirms, cancel the bus.')
  })
  it('the hour of his flight is not known: the evening planned at the other end does not move him there', () => {
    const pack = fixture()
    const all = moments(pack, buildPlan(pack, []))
    const fly = all.filter((m) => m.leg)[2]!
    const before = stateAt(all, fly.start - 1)
    const other = pack.days.flatMap((d) => d.states).find((x) => x !== before)
    const guess = {
      ...fly,
      guess: true,
      start: fly.start + 10 * HOUR,
      end: fly.end + 10 * HOUR,
      option: { ...fly.option!, mode: 'flight' },
    } as Moment
    // Sorted by the clock, a line for "anywhere" of the evening at the other end stands before the flight itself.
    const eve = {
      ...fly,
      leg: undefined,
      option: undefined,
      n: fly.n + 0.5,
      start: fly.start + 2 * HOUR,
      end: fly.start + 3 * HOUR,
      key: 'x.eve',
      item: { ...fly.item, state: other, anywhere: true },
    } as Moment
    const line = [...all.filter((m) => m.n < fly.n), eve, guess]
    expect(stateAt(line, fly.start + 4 * HOUR)).toBe(before)
  })

  it('before dark, or now: the hour decides', () => {
    expect(roomBy(istToMs('2027-01-10', '14:00'))).toBe('before dark')
    expect(roomBy(istToMs('2027-01-10', '20:30'))).toBe('now')
    expect(roomBy(istToMs('2027-01-10', '02:00'))).toBe('now')
  })
  it('a bus in half an hour, without a ticket, stands behind the same kind of bus an hour later', () => {
    const pack = fixture()
    const leg = pack.legs[4]!
    const { onward: _, ...plain } = leg.primary
    const bus = (name: string, dep: string, arr: string) => ({
      ...plain,
      mode: 'bus',
      name,
      number: undefined,
      dep,
      arr,
      arrDayOffset: 0,
      durationMin: 120,
      runs: undefined,
      book: { ...plain.book, rule: 'anytime' },
    })
    leg.planB = [bus('In a hurry', '18:30', '20:30'), bus('In good time', '19:30', '21:30')] as unknown as typeof leg.planB
    const m = moments(pack, buildPlan(pack, [])).find((x) => x.leg?.id === leg.id)!
    const names = (at: string, holds?: Set<number>) =>
      choices(pack, [], m, istToMs(m.date, at), { option: 0, later: 0 }, holds ? { holds } : {}).map((c) => c.o.name)
    const now = names('18:05')
    expect(now.indexOf('In good time')).toBeLessThan(now.indexOf('In a hurry'))
    const early = names('16:00')
    expect(early.indexOf('In a hurry')).toBeLessThan(early.indexOf('In good time'))
    expect(names('18:05', new Set([1]))[0]).toBe('In a hurry')
  })
  it('a stop on his own road is no way to go for the map', () => {
    const pack = fixture()
    const line = moments(pack, buildPlan(pack, []))
    const ride = line.find((m) => m.leg && m.end - m.start > 3 * HOUR)!
    const mid = {
      ...ride,
      leg: undefined,
      option: undefined,
      n: ride.n + 0.5,
      key: 'x.mid',
      start: ride.start + HOUR,
      end: ride.start + 1.5 * HOUR,
      item: {
        at: '00:00',
        kind: 'admin',
        text: 'Show your papers',
        place: 'Border post',
        lat: ride.option!.to.lat,
        lng: ride.option!.to.lng,
      },
    } as unknown as Moment
    const at = ride.start + HOUR / 2
    const seen = sceneAt({
      pack,
      plan: buildPlan(pack, []),
      line: [...line, mid].sort((a, b) => a.start - b.start),
      now: at,
      today: istDate(at),
      done: none,
      focus: focusAt(line, at, none),
      phase: 'during',
      bookings: [],
    } as never)
    expect(seen.goals.map((g) => g.name)).not.toContain('Border post')
  })
})

describe.each(packs)('a day of rest, said in the middle of a step: %s', (name, pack) => {
  it('nobody is told to pack, to hand in the key or to go to a sight that has just begun', () => {
    const plan = buildPlan(pack, [])
    for (const d of plan.days) {
      if (d.type !== 'trip') continue
      for (const x of d.src.timeline) {
        if (x.legId || !(x.kind === 'see' || x.kind === 'move' || /\b(pack|hand in the key)\b/i.test(x.text)) || x.anywhere) continue
        const at = istToMs(d.date, x.at) + 5 * 60_000
        const now = buildPlan(pack, [
          { kind: 'lost', id: 'l', beforeDay: d.src.day, reason: 'rest' },
          { kind: 'still', id: 's', at },
        ])
        const left = moments(pack, now).filter((m) => !m.leg && m.date === d.date && m.start <= at && m.end > at)
        expect(
          left
            .filter((m) => m.item.kind === 'see' || /\b(pack|hand in the key)\b/i.test(m.item.text))
            .map((m) => `${d.date} ${m.item.text}`),
        ).toEqual([])
      }
    }
  })
  it('the day itself has begun: its first step is gone as well', () => {
    let seen = 0
    for (const d of buildPlan(pack, []).days) {
      if (d.type !== 'trip') continue
      const x = d.src.timeline[0]
      if (!x || x.legId || x.anywhere || !(x.kind === 'see' || /\b(pack|hand in the key)\b/i.test(x.text))) continue
      const at = istToMs(d.date, x.at) + 60_000
      const r = repairs(pack, [], { lostDays: 1, reason: 'rest', at })[0]
      if (!r) continue
      seen++
      expect(
        moments(pack, r.plan)
          .filter((m) => m.date === d.date && m.item.text === x.text && m.start <= at)
          .map((m) => m.item.text),
      ).toEqual([])
    }
    if (name === 'the real trip') expect(seen).toBeGreaterThan(0)
  })
})

describe.each(packs)('a ride he sits in already: %s', (_name, pack) => {
  it('is no seat to buy any more', () => {
    const line = moments(pack, buildPlan(pack, []))
    for (const m of line) {
      if (!m.leg || m.cannot) continue
      const now = m.start - 5 * 60_000
      const at = (done: Set<string>) => outOfReach({ pack, line, now, done, focus: focusAt(line, now, done) })
      expect(at(new Set()).has(m.leg.id)).toBe(false)
      expect(at(new Set([m.key])).has(m.leg.id)).toBe(true)
    }
  })
})

describe.each(packs)('hours late, one thing after the other: %s', (name, pack) => {
  const legs = moments(pack, buildPlan(pack, [])).filter((m) => m.leg)
  it('nobody goes to sleep before he has the key', () => {
    let seen = 0
    for (const m of legs)
      for (const h of [2, 4, 6, 8]) {
        const line = moments(pack, buildPlan(pack, setDelay([], m.leg!.id, h * 60, 'way')))
        const end = line.find((x) => x.key === m.key)?.end ?? 0
        const key = line.find(
          (x) => !x.leg && x.item.kind === 'rest' && /^check in/i.test(x.item.text) && x.start >= end && x.start < end + 2 * 3_600_000,
        )
        const bed = key && line.find((x) => !x.leg && x.item.kind === 'sleep' && x.n > key.n)
        if (!key || !bed || bed.start - end > 10 * 3_600_000) continue
        seen++
        expect(bed.start, `${m.key} +${h}`).toBeGreaterThanOrEqual(key.end)
      }
    if (name === 'the real trip') expect(seen).toBeGreaterThan(0)
  })
  it('a ride that goes a day later leaves the breakfast, but nobody checks out', () => {
    for (const m of legs) {
      const own = m.day.day
      const plan = buildPlan(pack, [{ kind: 'lost', id: 'l', beforeDay: own + 1, reason: 'late' }, ...setOption([], m.leg!.id, 0, 1)])
      const line = moments(pack, plan)
      if (line.some((x) => x.leg && istDate(x.start) === m.date)) continue
      expect(
        line
          .filter(
            (x) =>
              !x.leg &&
              x.day.day === own &&
              x.start < m.start &&
              istDate(x.start) === m.date &&
              /\b(check out|hand in the key)\b/i.test(x.item.text),
          )
          .map((x) => x.item.text),
      ).toEqual([])
    }
  })
})

describe.skipIf(!existsSync(REAL))('a taxi whose place is where he gets in', () => {
  it('is still there when he lands by another flight', () => {
    const pack = JSON.parse(readFileSync(REAL, 'utf8')) as TripPack
    let seen = 0
    for (const d of pack.days)
      d.timeline.forEach((x, i) => {
        const before = d.timeline[i - 1]
        if (!before?.legId || !/^Take a (prepaid )?taxi/.test(x.text)) return
        const leg = pack.legs.find((l) => l.id === before.legId)
        leg?.planB.forEach((o, k) => {
          if (o.mode !== 'flight' || !o.dep || (o.arrDayOffset ?? 0) || apart(o.to, leg.primary.to)) return
          const line = moments(pack, buildPlan(pack, setOption([], leg.id, k + 1)))
          const me = line.find((m) => m.leg?.id === leg.id)
          if (!me || me.end <= istToMs(d.date, x.at)) return
          seen++
          expect(
            line.some((m) => !m.leg && m.n > me.n && m.item.kind === 'move' && m.item.text === x.text),
            o.name,
          ).toBe(true)
        })
      })
    expect(seen).toBeGreaterThan(0)
  })
})
