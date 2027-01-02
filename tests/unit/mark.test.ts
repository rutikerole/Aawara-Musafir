import { describe, expect, it } from 'vitest'
import { AawaraDB } from '../../src/core/db'
import { markOf } from '../../src/core/mark'
import { savePack, tripMark } from '../../src/core/pack'
import { fixture } from '../fixture'

describe('the mark of a trip, which the server takes as a key', () => {
  it('is the same for the same plan in another order, and another one for another plan', async () => {
    const p = fixture()
    const turned = Object.fromEntries(Object.entries(p).reverse())
    expect(await markOf(p)).toMatch(/^[0-9a-f]{64}$/)
    expect(await markOf(turned)).toBe(await markOf(p))
    expect(await markOf(JSON.parse(JSON.stringify(p)))).toBe(await markOf(p))
    expect(await markOf({ ...p, builtAt: 'later', ask: await markOf(p) } as typeof p)).toBe(await markOf(p))
    expect(await markOf({ ...p, ask: 'damaged' })).not.toBe('damaged')
    expect(await markOf({ ...p, route: 'elsewhere' } as typeof p)).not.toBe(await markOf(p))
  })
  it('stays when he changes the plan, also on a phone that had the trip before marks existed', async () => {
    const d = new AawaraDB('aawara-mark')
    const p = fixture()
    await d.kv.put({ k: 'pack', v: p })
    const mark = await markOf(p)
    expect(await tripMark(d)).toBe(mark)
    await savePack({ ...p, builtAt: '2027-01-02T10:00', mine: '2027-01-02T10:00' } as typeof p, d, undefined, true)
    expect(await tripMark(d)).toBe(mark)
    await savePack({ ...p, builtAt: '2027-01-02T11:00', mine: '2027-01-02T11:00' } as typeof p, d, undefined, true)
    expect(await tripMark(d)).toBe(mark)
    const next = { ...p, builtAt: '2027-01-03T10:00' }
    await savePack(next, d)
    expect(await tripMark(d)).toBe(await markOf(next))
  })
  it('is nothing without a trip', async () => {
    expect(await tripMark(new AawaraDB('aawara-none'))).toBeNull()
  })
})
