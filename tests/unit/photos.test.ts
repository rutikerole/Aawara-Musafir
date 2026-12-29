import { existsSync, readdirSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STATE_CODES } from '../../src/core/types'
import lead from '../../src/data/photos/lead.json'
import photos from '../../src/data/photos/photos.json'
import a from '../../src/data/photos/raw-a.json'
import b from '../../src/data/photos/raw-b.json'
import sides from '../../src/data/photos/sides.json'

describe('photographs', () => {
  it('every state has at least three', () => {
    for (const s of STATE_CODES) expect(photos.filter((p) => p.state === s).length, s).toBeGreaterThanOrEqual(3)
  })
  it('each one names its place, its maker, its page and a licence that allows cropping', () => {
    for (const p of photos) {
      expect(p.licence, p.id).toMatch(/^(CC0|Public domain|CC BY(-SA)? \d\.\d)$/)
      expect(p.page, p.id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/)
      for (const k of ['place', 'title', 'alt', 'author'] as const) expect(p[k]?.trim(), `${p.id} ${k}`).toBeTruthy()
      for (const f of p.focal) expect(f >= 0 && f <= 1, p.id).toBe(true)
    }
  })
  it('both sizes are there, the small one is light, and nothing is left over', () => {
    const want = photos.flatMap((p) => [`${p.id}-s.webp`, `${p.id}-l.webp`])
    for (const f of want) expect(existsSync(`public/photos/${f}`), f).toBe(true)
    for (const p of photos) expect(statSync(`public/photos/${p.id}-s.webp`).size, p.id).toBeLessThan(260_000)
    expect(readdirSync('public/photos').filter((f) => f.endsWith('.webp') && !want.includes(f))).toEqual([])
  })
  it('the list says what the picks say, so the next build changes no words by surprise', () => {
    const picks = [...a, ...b] as { id: string; title: string; place: string; alt: string; focal: number[]; page: string }[]
    for (const p of photos) {
      const from = picks.find((x) => x.id === p.id)
      for (const k of ['title', 'place', 'alt', 'focal', 'page'] as const) expect(p[k], `${p.id} ${k}`).toEqual(from?.[k])
    }
  })
  it('no picture and no caption comes twice, and every caption is short', () => {
    expect(new Set(photos.map((p) => p.page)).size).toBe(photos.length)
    expect(new Set(photos.map((p) => p.title)).size).toBe(photos.length)
    for (const p of photos) expect(p.title.length, p.title).toBeLessThanOrEqual(36)
  })
  it('he is told a side only for pictures that exist', () => {
    for (const [id, s] of Object.entries(sides)) {
      expect(
        photos.some((p) => p.id === id),
        id,
      ).toBe(true)
      expect(Math.abs(s), id).toBe(1)
    }
  })
})

it('two real photographs of every state stand in the walk', () => {
  for (const s of STATE_CODES) {
    const ids = (lead as Record<string, string[]>)[s] ?? []
    expect(ids.length, s).toBe(2)
    for (const id of ids) expect(photos.find((p) => p.id === id)?.state, id).toBe(s)
  }
})
