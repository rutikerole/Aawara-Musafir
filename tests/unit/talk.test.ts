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
const heard = (s: Said) =>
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

describe('words that only look like a wish', () => {
  const wish = (text: string) => talk(text, c).change
  it.each([
    'kal ka plan',
    'kal ka plan kya hai',
    'aaj ka kya scene hai',
    'phone kho gaya mera',
    'mera phone gaya',
    'wallet chori ho gaya',
    'battery khatam ho gaya',
    'guys on a bike are chasing me',
    'an auto is following me',
    'bus wale ne mera peecha kiya',
  ])('%s', (text) => expect(wish(text)).toEqual([]))
  it.each(['can i catch the train to panaji', 'can i still reach kochi by bus tonight'])('%s is a question', (text) => {
    expect(wish(text)).toEqual([])
    expect(talk(text, c).ask).toBeDefined()
  })
  it.each([
    ['add Gaya after Hampi', { do: 'add', place: 'Gaya', after: 'Hampi' }],
    ['gaya jana hai 2 din', { do: 'add', place: 'Gaya', days: 2 }],
    ['add Kalka', { do: 'add', place: 'Kalka' }],
    ['go to Kochi by bike', { do: 'ride', by: 'bike', place: 'Kochi' }],
  ])('%s stays a wish', (text, want) => expect(wish(text)).toContainEqual(want))
})
