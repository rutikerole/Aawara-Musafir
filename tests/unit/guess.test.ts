import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { danger, guess, topicsOf } from '../../src/ask/guess'
import { IDS } from '../../src/ask/guess-weights'

type Row = { q: string; id: string; ok?: string[] }
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const intents: { id: string }[] = JSON.parse(read('../data/guess/intents.json'))
// Round 9 was seen while the examples were written: this guards against getting worse, it is no exam.
const rows: Row[] = JSON.parse(read('../data/guess-dev.json'))
const fits = (r: Row, id?: string) => r.id === id || (r.ok?.includes(id ?? '') ?? false)

describe('guess', () => {
  it('knows the same ids as the list', () => {
    expect(IDS).toEqual(intents.map((x) => x.id))
  })
  it('gives every id once, best first, and the chances add up to 1', () => {
    const all = guess('kal kitne baje nikalna hai')
    expect(new Set(all.map((g) => g.id)).size).toBe(IDS.length)
    expect(all.every((g, i) => i === 0 || g.p <= (all[i - 1]?.p ?? 1))).toBe(true)
    expect(all.reduce((s, g) => s + g.p, 0)).toBeCloseTo(1, 5)
  })
  it('bears empty, odd and very long text', () => {
    expect(guess('')[0]).toEqual({ id: 'other', p: 1 })
    expect(guess('?!')[0]?.id).toBe('other')
    expect(guess('bus '.repeat(5000))).toHaveLength(IDS.length)
  })
  it('names the topics of answer.ts', () => {
    expect(topicsOf('leave')).toContain('leave')
    expect(topicsOf('wantAdd')).toEqual([])
  })
  it('stays under 400 KB gzipped', () => {
    expect(gzipSync(read('../../src/ask/guess-weights.ts')).length).toBeLessThan(400 * 1024)
  })
  it('takes a few milliseconds', () => {
    guess('warm up')
    const t = performance.now()
    for (const r of rows) guess(r.q)
    expect((performance.now() - t) / rows.length).toBeLessThan(5)
  })
  it('does not get worse on round 9', () => {
    const all = rows.map((r) => ({ r, g: guess(r.q) }))
    const share = (n: number) => n / all.length
    expect(share(all.filter(({ r, g }) => fits(r, g[0]?.id)).length)).toBeGreaterThan(0.88)
    expect(share(all.filter(({ r, g }) => g.slice(0, 3).some((x) => fits(r, x.id))).length)).toBeGreaterThan(0.93)
  })
  it('tells danger from big words', () => {
    for (const q of ['a man is following me', 'driver nashe me hai', 'मेरा दोस्त साँस नहीं ले रहा'])
      expect(danger(guess(q))).toBeGreaterThan(0.5)
    for (const q of ['this thali is killing me', 'when does my bus leave', 'kal ka plan kya hai'])
      expect(danger(guess(q))).toBeLessThan(0.3)
  })
})
