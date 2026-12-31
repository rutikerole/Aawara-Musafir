import { describe, expect, it } from 'vitest'
import { STATES } from '../../src/atlas/states'
import { readPlan } from '../../src/journey/read'
import REQUESTS from '../data/requests.json'
import MORE from '../data/requests-2.json'
import THIRD from '../data/requests-3.json'

/**
 * A hundred requests, written by somebody who did not know how the reader works, with what a careful person would understand.
 * What the text does not say must stay open: nothing may be made up.
 */
interface Want {
  from?: string
  stops?: string[]
  not?: string[]
  back?: boolean
  days?: number
  each?: Record<string, number>
  start?: string
  end?: string
  budget?: number
  thrift?: boolean
  by?: string
}
const TODAY = '2026-12-31'
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1

export function understood(text: string) {
  const r = readPlan(text, TODAY)
  const name = (s: (typeof r.stops)[number]) => (s.onlyState ? STATES[s.town.code].name : s.town.name)
  const each = Object.fromEntries(r.stops.flatMap((s) => (s.days === undefined ? [] : [[name(s), s.days]])))
  return { r, stops: r.stops.map(name), each }
}

for (const [name, list] of [
  ['a hundred requests', REQUESTS],
  ['eighty more, unseen while the reader was written', MORE],
  ['sixty more, unseen after that', THIRD],
] as const)
  describe(name, () => {
    for (const q of list as { id: string; text: string; want: Want }[])
      it(`${q.id} ${q.text.slice(0, 70)}`, () => {
        const { r, stops, each } = understood(q.text)
        const w = q.want
        const days = w.days ?? (w.start && w.end ? gap(w.start, w.end) : undefined)
        const sum = w.each && w.stops?.every((s) => w.each?.[s]) ? Object.values(w.each).reduce((a, b) => a + b, 0) : undefined
        expect({
          from: r.from?.name ?? null,
          stops,
          not: r.not.map((x) => x.name).sort(),
          back: r.back,
          days: r.days,
          each,
          start: r.start,
          end: r.end,
          budget: r.budget,
          thrift: r.thrift,
          by: r.by,
          unknown: r.notes.filter((n) => /do not know/.test(n)),
        }).toEqual({
          from: w.from ?? null,
          stops: w.stops ?? [],
          not: [...(w.not ?? [])].sort(),
          back: w.back ?? false,
          days: days ?? sum ?? null,
          each: w.each ?? {},
          start: w.start ?? null,
          end: w.end ?? null,
          budget: w.budget ?? null,
          thrift: w.thrift ?? false,
          by: w.by ?? null,
          unknown: [],
        })
        // A place he does not want is never the town we suggest for its state.
        for (const n of r.not) if (n.town) expect(r.stops.map((s) => s.town.name)).not.toContain(n.town)
      })
  })
