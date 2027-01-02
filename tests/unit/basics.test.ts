import { describe, expect, it } from 'vitest'
import { BASICS, basicsOf } from '../../src/ask/basics'
import { isSaved } from '../../src/ask/know'

const all = (b: (typeof BASICS)[number]) => [b.say, ...(b.more ?? [])]

describe('the everyday knowledge', () => {
  it('has about seventy questions, each with its own name and its own words', () => {
    expect(BASICS.length).toBeGreaterThanOrEqual(65)
    expect(new Set(BASICS.map((b) => b.id)).size).toBe(BASICS.length)
    expect(new Set(BASICS.map((b) => b.ask)).size).toBe(BASICS.length)
    for (const b of BASICS) {
      expect(b.id, b.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(b.ask, b.id).toMatch(/^[A-Z].*\?$/)
      expect(basicsOf(b.id)).toBe(b)
    }
    expect(basicsOf('no-such-thing')).toBeUndefined()
  })

  it('names a page and a day, or says what is not certain', () => {
    for (const b of BASICS) {
      if (b.source) {
        expect(b.source.name.length, b.id).toBeGreaterThan(3)
        expect(new URL(b.source.url).protocol, b.id).toBe('https:')
        expect(b.source.checked, b.id).toBe('2027-01-02')
      } else expect(b.unsure, b.id).toBeTruthy()
    }
  })

  it('never says a number without a source', () => {
    for (const b of BASICS) if (/\d/.test(b.say)) expect(b.source, `${b.id}: ${b.say}`).not.toBeNull()
  })

  it('lets only saved phone numbers stand in the small lines of an answer without a source', () => {
    for (const b of BASICS.filter((x) => !x.source))
      for (const line of all(b)) for (const n of line.match(/\d+/g) ?? []) expect(isSaved(n), `${b.id}: ${line}`).toBe(true)
  })

  it('fits on a phone', () => {
    for (const b of BASICS) {
      expect(b.say.length, b.id).toBeLessThanOrEqual(170)
      expect(b.more?.length ?? 0, b.id).toBeLessThanOrEqual(3)
      for (const line of b.more ?? []) expect(line.length, `${b.id}: ${line}`).toBeLessThanOrEqual(110)
      expect(b.unsure?.length ?? 0, b.id).toBeLessThanOrEqual(150)
      // Whole sentences, and none of the signs the app does not use.
      for (const line of [...all(b), ...(b.unsure ? [b.unsure] : [])]) {
        expect(line, b.id).toMatch(/[.?]$/)
        expect(line, b.id).not.toMatch(/[—–!]/)
      }
    }
  })

  it('sends him to a doctor or a hospital where it can be serious, and names no dose', () => {
    for (const id of ['loose-motion', 'fever', 'dog-monkey-bite', 'snake-bite', 'leech', 'altitude'])
      expect(all(basicsOf(id)!).join(' '), id).toMatch(/doctor today|hospital|108/)
    for (const b of BASICS) expect(all(b).join(' '), b.id).not.toMatch(/\d+ ?(mg|ml|tablets?)\b/i)
    expect(basicsOf('dog-monkey-bite')!.say).toMatch(/soap.*15 minutes.*today/)
  })
})
