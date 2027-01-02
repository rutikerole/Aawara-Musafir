import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setOps, undoOps } from '../../src/companion/store'
import { addDays, istToMs } from '../../src/core/clock'
import { db, kvGet, kvSet } from '../../src/core/db'
import { buildPlan, moments, type PlanOp, type Repair, repairs, settle } from '../../src/core/planner'
import { backSay, backTo, begun } from '../../src/core/steps'
import type { TripPack } from '../../src/core/types'
import { takeLast } from '../../src/journey/last'
import { type PastRow, past, remember, small } from '../../src/journey/past'
import { backOnTrip, type Kept } from '../../src/journey/tripdesk'
import { fixture } from '../fixture'

/** The made-up trip of the other tests. Its towns and trains do not exist. */
const raw = { ...fixture(), builtAt: 'first' } as TripPack
const [L1, L2, L3] = raw.legs.slice(3, 6).map((l) => l.id) as [string, string, string]
const ride = (legId: string, option: number, later = 0): PlanOp => ({ kind: 'option', id: `o-${legId}`, legId, option, later })
const delay = (mins: number, legId = L1): PlanOp => ({ kind: 'delay', id: `d-${legId}`, legId, mins, from: 'way' })
const ill: PlanOp = { kind: 'still', id: 's', at: istToMs(addDays(raw.startDate, 1), '12:00'), ill: true }
const ops = async () => (await kvGet<PlanOp[]>('ops')) ?? []
const rows = async () =>
  (await past.rows.orderBy('id').reverse().toArray()).filter((r) => r.journey === 'trip' || r.journey === small('trip'))
/** The morning before it all begins, unless a test says otherwise. */
const trip = async (now = istToMs(raw.startDate, '00:10')) => {
  const mine = await ops()
  const held = (await kvGet<TripPack>('pack')) as TripPack
  const pack = settle(held, mine)
  return { raw: held, pack, line: moments(pack, buildPlan(pack, mine)), now, beds: new Map(), ops: mine }
}
const back = async (pick: (r: PastRow) => boolean) => {
  const all = await rows()
  await backOnTrip(all.find(pick) as PastRow, all, await trip())
}
const undo = async (now?: number) => takeLast((await trip(now)) as unknown as Parameters<typeof takeLast>[0])

// The line at the foot of the screen that says what was done.
vi.stubGlobal('window', new EventTarget())
beforeEach(async () => {
  await Promise.all([db.kv.clear(), past.rows.clear()])
  await kvSet('pack', raw)
})

describe('the history of the plan', () => {
  it('has every choice, in words, and no delay', async () => {
    await setOps([ride(L1, 1)])
    await setOps([ride(L1, 1), delay(30)])
    await setOps([ride(L1, 1), delay(30), { kind: 'lost', id: 'l', beforeDay: 6, reason: 'late' }])
    const say = (await rows()).map((r) => r.say)
    expect(say).toHaveLength(2)
    expect(say[0]).toBe('A day later')
    expect(say[1]).toMatch(/ to .*: ./)
  })
  it('"Before this" brings back all of that moment: the rides, the days and the illness', async () => {
    await setOps([ride(L1, 1)])
    await setOps([ride(L1, 1), ill])
    await setOps([ride(L1, 1), ill, ride(L2, 1)])
    await back((r) => /^Ill/.test(r.say))
    expect(await ops()).toEqual([ride(L1, 1)])
    // And that step back is a change like any other.
    expect((await rows())[0]?.say).toBe('Back to how it was before "Ill, no sights that day"')
    expect(await undo()).toBe(true)
    expect(await ops()).toEqual([ride(L1, 1), ill, ride(L2, 1)])
  })
  it('the same across a change on the map, which holds another trip file', async () => {
    await setOps([ride(L1, 1)])
    await setOps([ride(L1, 1), ill])
    const kept: Kept = { pack: raw, saved: { ops: await ops(), opsPast: [], checks: [], beds: {} }, after: [ill], at: 1 }
    await remember('trip', 'One day more', kept)
    await kvSet('pack', { ...raw, builtAt: 'second', mine: 'second' })
    await kvSet('opsPast', [])
    await kvSet('ops', [ill])
    await setOps([ill, ride(L2, 1), delay(20, L3)])
    await back((r) => r.say === 'One day more')
    expect(await ops()).toEqual([ride(L1, 1), ill, delay(20, L3)])
    // A small step from before that change finds its trip file with the big one.
    await kvSet('pack', { ...raw, builtAt: 'second', mine: 'second' })
    await back((r) => /^Ill/.test(r.say))
    expect((await kvGet<TripPack>('pack'))?.builtAt).toBe('first')
    expect(await ops()).toEqual([ride(L1, 1), delay(20, L3)])
  })
  it('no way back changes a delay he told', async () => {
    await setOps([delay(30)])
    await setOps([delay(60)])
    await setOps([delay(60), ride(L2, 1)])
    expect(await undo()).toBe(true)
    expect(await ops()).toEqual([delay(60)])
    // Nothing else was chosen, so there is nothing more to take back.
    expect(await undo()).toBe(false)
    expect(await ops()).toEqual([delay(60)])
  })
  it('a wrong "I got there another way" is taken back an hour later too, and the delay and the older choice stay', async () => {
    const there: PlanOp = { kind: 'there', id: 't', legId: L1, at: istToMs(raw.startDate, '09:00') }
    await setOps([ride(L2, 1)])
    await setOps([ride(L2, 1), there])
    await setOps([ride(L2, 1), there, delay(60, L3)])
    expect(await undo()).toBe(true)
    expect(await ops()).toEqual([ride(L2, 1), delay(60, L3)])
    // It was no change of the plan, so no line of the history is marked.
    expect((await rows()).filter((r) => r.undone)).toEqual([])
    expect(await undo()).toBe(true)
    expect(await ops()).toEqual([delay(60, L3)])
  })
  it('the button right under a delay does take that delay back', async () => {
    await setOps([delay(30)])
    await undoOps()
    expect(await ops()).toEqual([])
  })
  it('an undone step is marked, and choosing the old ride again is an undo', async () => {
    await setOps([ride(L1, 1)])
    await setOps([])
    expect((await rows()).map((r) => Boolean(r.undone))).toEqual([true])
    await setOps([ride(L1, 1)])
    await undo()
    expect((await rows()).map((r) => Boolean(r.undone))).toEqual([true, true])
    expect(await ops()).toEqual([])
  })
  it('an older app finds nothing new: the same names in the store, whole plans only under "trip"', async () => {
    await setOps([ride(L1, 1), ill])
    expect((await db.kv.toArray()).map((r) => r.k).sort()).toEqual(['ops', 'opsAt', 'opsPast', 'pack'])
    expect(await past.rows.where('journey').equals('trip').count()).toBe(0)
  })
})

describe('what stays true in every plan', () => {
  it('the ride he sits in, and not the delay of a train he no longer takes', () => {
    const line = moments(raw, buildPlan(raw, [ride(L1, 1)]))
    const m = line.find((x) => x.leg?.id === L1)
    if (!m) throw new Error('no ride')
    const now = [ride(L1, 1), delay(30)]
    expect(backTo([], now, begun(line, m.start + 60_000))).toEqual(now)
    expect(backTo([], now, begun(line, m.start - 60_000))).toEqual([])
  })
  it('names do not sit inside each other', () => {
    const at = istToMs('2026-08-03', '14:20')
    const one = backSay({ say: 'One day more', at })
    expect(one).toBe('Back to how it was before "One day more"')
    const two = backSay({ say: one, at })
    expect(two).toBe('Back to the plan of Mon 3 Aug, 14:20')
    expect(backSay({ say: two, at })).toBe(two)
  })
})

describe('words of a lost day', () => {
  it('never says both "later" and "as planned", and names a sight by its name', () => {
    const pack = structuredClone(raw)
    for (const d of pack.days)
      for (const x of d.timeline)
        if (x.kind === 'see') Object.assign(x, { place: '', text: 'If you feel fresh, see the Glass Museum before 17:00.' })
    const all: Repair[] = [1, 2, 3, 4].flatMap((n) =>
      repairs(pack, [], { lostDays: 1, reason: 'late', at: istToMs(addDays(pack.startDate, n), '09:00') }),
    )
    const names = new Set(all.flatMap((r) => r.misses ?? []))
    expect([...names]).toEqual(['Glass Museum'])
  })
  it('a day that an empty one takes up does not bring him home later', () => {
    const pack = structuredClone(raw)
    // Day 9 is free, so a day lost on day 3 ends there.
    pack.days = pack.days.filter((d) => d.day !== 9)
    const r = repairs(pack, [], { lostDays: 1, reason: 'rest', at: istToMs(addDays(pack.startDate, 2), '07:00') }).find(
      (x) => x.id === 'slide',
    )
    expect(r?.daysLate).toBe(0)
    expect(r?.say).not.toMatch(/home later/i)
    expect(r?.say).toContain('You still come home as planned.')
  })
})
