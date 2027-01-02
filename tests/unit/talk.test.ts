import { describe, expect, it } from 'vitest'
import { type Said, talk } from '../../src/journey/talk'
import SAID from '../data/talk.json'
import UNSEEN from '../data/talk-2.json'
import THIRD from '../data/talk-3.json'

interface Row {
  id: string
  text: string
  want: { change?: Record<string, unknown>[]; ask?: string; place?: string; amount?: number; tag?: string }
}
const HERE = 'Hampi'
const c = { today: '2027-02-06', towns: ['Panaji', 'Hampi', 'Mysuru', 'Kochi', 'Madurai'], from: 'Pune', here: HERE }
/** "One more day in Hampi", said in Hampi, is the same as "one more day here". */
const same = (x: Record<string, unknown>) => {
  const y = { ...x }
  if (y.do === 'stay' && y.place === HERE) delete y.place
  if (y.do === 'leave' && !y.when) delete y.when
  return y
}
export const heard = (s: Said) =>
  s.ask
    ? {
        ask: s.ask.kind,
        ...(s.ask.place ? { place: s.ask.place } : {}),
        ...(s.ask.amount ? { amount: s.ask.amount } : {}),
        ...(s.ask.tag ? { tag: s.ask.tag } : {}),
      }
    : { change: s.change.map((x) => same(x as unknown as Record<string, unknown>)) }

for (const [name, rows] of [
  ['120 sentences', SAID],
  ['110 more, unseen while it was written', UNSEEN],
  ['80 more, unseen after that', THIRD],
] as [string, Row[]][])
  describe(`what he says on the way: ${name}`, () => {
    it.each(rows.map((r) => [r.id, r.text, r.want] as const))('%s %s', (_, text, want) => {
      expect(heard(talk(text, c))).toEqual('change' in want && want.change ? { change: want.change.map(same) } : want)
    })
  })
