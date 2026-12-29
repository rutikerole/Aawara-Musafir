import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeBackup, openBackup, restore } from '../../src/core/backup'
import { addDays, daysBetween, istDate, istToMs, tripDay } from '../../src/core/clock'
import { AawaraDB, clockWentBack, endRehearsal, logSleep, noteClock } from '../../src/core/db'
import { blankEntry, later, saveEntry } from '../../src/core/journal'

let n = 0
let d: AawaraDB
beforeEach(() => {
  localStorage.clear()
  d = new AawaraDB(`clock${n++}`)
})
const MIN = 60_000

describe('a clock that is wrong', () => {
  it('set back a day: what he writes afterwards is still the newer text when an older backup comes back', async () => {
    const e = { ...blankEntry('2027-01-04', 5, ['PB'], 5000), text: 'first', rev: 1, updatedAt: 5000 }
    await saveEntry(e, d)
    const old = await openBackup(await makeBackup(null, d), null)
    const next = later(e, { text: 'written after the clock went back' }, 1000)
    expect(next.updatedAt).toBeGreaterThan(5000)
    await saveEntry(next, d)
    await restore(old, d)
    expect((await d.journal.get('2027-01-04'))?.text).toBe('written after the clock went back')
  })
  it('notices without signal that the time has gone backwards, and forgets it once the time is known to be right', () => {
    const at = istToMs('2027-01-05', '21:00')
    expect(clockWentBack(at)).toBe(0)
    noteClock(at)
    expect(clockWentBack(at - 2 * MIN)).toBe(0)
    expect(clockWentBack(at - 3 * 60 * MIN)).toBe(3 * 60 * MIN)
    // A wrong time must not become the mark for the right one.
    noteClock(at - 3 * 60 * MIN)
    expect(clockWentBack(at - 3 * 60 * MIN)).toBe(3 * 60 * MIN)
    noteClock(at - 3 * 60 * MIN, true)
    expect(clockWentBack(at - 3 * 60 * MIN)).toBe(0)
  })
  it('a full or forbidden second place does not break the first screen', () => {
    const get = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('forbidden')
    })
    expect(clockWentBack(1)).toBe(0)
    expect(() => noteClock(1)).not.toThrow()
    get.mockRestore()
  })
})

describe('dates', () => {
  it('the trip day changes at midnight in India, on every zone the phone can stand in', () => {
    const was = process.env.TZ
    for (const zone of ['Asia/Kolkata', 'America/New_York', 'Pacific/Kiritimati', 'UTC', 'Asia/Dhaka']) {
      process.env.TZ = zone
      expect(istDate(istToMs('2027-01-05', '23:59'))).toBe('2027-01-05')
      expect(istDate(istToMs('2027-01-05', '23:59') + MIN)).toBe('2027-01-06')
      expect(tripDay(istToMs('2027-01-06', '00:00'), '2027-01-01')).toBe(6)
      expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
      expect(daysBetween('2026-12-31', '2027-01-27')).toBe(27)
    }
    process.env.TZ = was
  })
})

describe('a rehearsal', () => {
  it('water, sleep and money written down while playing go when it ends, and never enter a backup. The real ones stay', async () => {
    await d.body.bulkAdd([
      { at: 1, kind: 'water', value: 1 },
      { at: 2, kind: 'water', value: 1, play: true },
    ])
    await d.money.bulkAdd([
      { at: 1, amount: 40, tag: 'Food', note: '', cash: true },
      { at: 2, amount: 900, tag: 'Food', note: '', cash: true, play: true },
    ])
    await d.checks.bulkPut([
      { id: 'do.1.0', at: 1 },
      { id: 'play.do.1.1', at: 1 },
    ])
    const to = new AawaraDB(`clock${n++}`)
    await restore(await openBackup(await makeBackup(null, d), null), to)
    expect([await to.body.count(), await to.money.count(), await to.checks.count()]).toEqual([1, 1, 1])
    await endRehearsal(d)
    expect([await d.body.count(), await d.money.count(), await d.checks.count()]).toEqual([1, 1, 1])
    expect((await d.money.toArray())[0]?.amount).toBe(40)
  })
  it('a made-up night does not replace the real one', async () => {
    const same = () => true
    await logSleep(7, 1, same, d)
    await logSleep(3, 2, same, d, true)
    await endRehearsal(d)
    expect((await d.body.toArray()).map((r) => r.value)).toEqual([7])
  })
})
