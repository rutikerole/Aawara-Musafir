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

describe('longer in a town that is further on', () => {
  it.each([
    ['one more day in kochi', 1],
    ['stay in kochi one day longer', 1],
    ['i want to stay a day longer in kochi', 1],
    ['2 din aur kochi me', 2],
    ['kochi me ek din aur', 1],
    ['kochi madhe ajun ek divas', 1],
    ['kochi 2 days longer please', 2],
  ])('%s', (text, by) => expect(talk(text, c).change).toEqual([{ do: 'stay', by, place: 'Kochi' }]))
  it('"and" between days and a new town stays an "and"', () =>
    expect(talk('hampi 2 din aur goa 3 din', c).change).not.toEqual([expect.objectContaining({ do: 'stay', by: 2, place: 'Panaji' })]))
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

describe('not leaving, and starting on another day', () => {
  it.each([
    ['I cannot leave today', { do: 'stay', by: 1 }],
    ["I can't leave today, still sick", { do: 'stay', by: 1 }],
    ["don't leave tomorrow", { do: 'stay', by: 1 }],
    ['kal mat niklo', { do: 'stay', by: 1 }],
    ['aaj nahi nikal sakta', { do: 'stay', by: 1 }],
    ['आज नहीं निकल सकता', { do: 'stay', by: 1 }],
    ['aaj nighu nako', { do: 'stay', by: 1 }],
    ['not today, leave tomorrow', { do: 'leave', when: 'tomorrow' }],
    ['ab theek hu, kal nikal sakta hu', { do: 'leave', when: 'tomorrow' }],
    ['start later', { do: 'start', by: 1 }],
    ['start 2 days later', { do: 'start', by: 2 }],
    ['start one day later', { do: 'start', by: 1 }],
    ['start the trip 3 days earlier', { do: 'start', by: -3 }],
    ['2 din baad shuru karna hai', { do: 'start', by: 2 }],
    ['दो दिन बाद शुरू करना है', { do: 'start', by: 2 }],
    ['postpone the trip by 4 days', { do: 'start', by: 4 }],
  ])('%s', (text, want) => expect(talk(text, c).change).toEqual([want]))
  it.each(['why can I not leave today?', 'when does it start', 'do not go by bus'])('%s is no such wish', (text) => {
    expect(talk(text, c).change.some((x) => x.do === 'stay' || x.do === 'start')).toBe(false)
  })
})

describe('a journey in the hills, in Hinglish', () => {
  const h = { today: '2027-02-14', towns: ['Manali', 'Kasol'], from: 'Mumbai', here: 'Manali' }
  const own = 'Sethan (near Manali)'
  it.each([
    ['manali ke baad sethan gaon bhi jana h ek din', { do: 'add', place: own, days: 1, after: 'Manali' }],
    ['add Sethan after Manali for one day', { do: 'add', place: own, days: 1, after: 'Manali' }],
    ['sethan bhi jodo', { do: 'add', place: own, after: 'Manali' }],
    ['a night in the village of Malana before Kasol', { do: 'add', place: 'Malana (near Kasol)', days: 1, before: 'Kasol' }],
    ['add Kheer Ganga after Kasol', { do: 'add', place: 'Kheer Ganga (near Kasol)', after: 'Kasol' }],
    ['ek din pehle ghar jana hai', { do: 'end', by: -1 }],
    ['ghar ek din jaldi jana hai', { do: 'end', by: -1 }],
    ['home one day earlier', { do: 'end', by: -1 }],
    ['घर दो दिन बाद जाना है', { do: 'end', by: 2 }],
  ])('%s', (text, want) => expect(talk(text, h).change).toEqual([want]))
  it.each(['bajet ab 18000 kar do', 'budget 18000 kar do', 'make the budget 18k', 'बजट 18000 करो'])('%s', (text) =>
    expect(talk(text, h)).toEqual({ change: [], ask: { kind: 'budget', amount: 18000 } }),
  )
  it.each([
    'add a rest day',
    'museum bhi add karo',
    'kal market jana hai',
    'ghar jana hai',
    'add my ticket',
    'hotel bhi jodo',
    'add Kasol',
    'mummy ko bhi add karo',
  ])('%s puts no made-up place into the plan', (text) => expect(JSON.stringify(talk(text, h).change)).not.toContain('(near'))
})

describe('a ride is named by both of its ends', () => {
  const ride = (text: string) => talk(text, c).change
  it.each([
    ['take a flight from Mysuru to Kochi', 'flight'],
    ['from Mysuru to Kochi by bus', 'bus'],
    ['take a train to Kochi from Mysuru', 'train'],
    ['Mysuru to Kochi by train please', 'train'],
    ['Mysuru Kochi flight le lo', 'flight'],
    ['Mysuru se Kochi flight se jana hai', 'flight'],
    ['Mysuru se Kochi tak bus lo', 'bus'],
    ['Kochi jana hai Mysuru se train se', 'train'],
    ['मैसूर से कोच्चि बस से जाना है', 'bus'],
    ['मैसूर से कोच्चि तक ट्रेन लो', 'train'],
    ['मैसूर से कोच्चि बस लो', 'bus'],
    ['म्हैसूरहून कोचीला विमानाने जायचं', 'flight'],
  ])('%s', (text, by) => expect(ride(text)).toEqual([{ do: 'ride', by, from: 'Mysuru', place: 'Kochi' }]))
  it('with one end only, it is the ride that leaves there or comes there', () => {
    expect(ride('take a bus from Mysuru')).toEqual([{ do: 'ride', by: 'bus', from: 'Mysuru' }])
    expect(ride('take a bus to Mysuru')).toEqual([{ do: 'ride', by: 'bus', place: 'Mysuru' }])
  })
  it('the way home, and a town the plan does not have', () => {
    expect(ride('take a flight from Madurai to Pune')).toEqual([{ do: 'ride', by: 'flight', from: 'Madurai', place: 'Pune' }])
    expect(ride('take a bus from Nashik to Kochi')).toEqual([{ do: 'ride', by: 'bus', from: 'Nashik', place: 'Kochi' }])
    expect(ride('Mysuru se Ooty bus se jana hai')).toEqual([
      { do: 'add', place: 'Ooty', after: 'Mysuru' },
      { do: 'ride', by: 'bus', place: 'Ooty' },
    ])
  })
})

describe('a state is as good as its town', () => {
  it.each([
    ['leave out Goa', [{ do: 'remove', place: 'Panaji' }]],
    ['leave out Tamil Nadu', [{ do: 'remove', place: 'Madurai' }]],
    ["I don't want to go to Tamil Nadu", [{ do: 'remove', place: 'Madurai' }]],
    ['Tamil Nadu nahi jana', [{ do: 'remove', place: 'Madurai' }]],
    ['केरल छोड़ दो', [{ do: 'remove', place: 'Kochi' }]],
    ['one more day in Kerala', [{ do: 'stay', by: 1, place: 'Kochi' }]],
    ['take a bus from Kerala to Tamil Nadu', [{ do: 'ride', by: 'bus', from: 'Kochi', place: 'Madurai' }]],
  ])('%s', (text, want) => expect(talk(text, c).change).toEqual(want))
  it('"applied 9 days ago for Kerala" speaks of a paper, and not of nine days there', () =>
    expect(talk('applied 9 days ago for Kerala', c).change).toEqual([]))
  it.each(['leave out Karnataka', 'leave out Sikkim'])('%s: two towns there, or none. Nothing is guessed', (text) =>
    expect(talk(text, c).change).toEqual([]),
  )
})

/** Said by a tester on the road, in four languages. */
describe('everything later, tomorrow, and another end', () => {
  it.each([
    ['सब कुछ दो दिन आगे बढ़ा दो', 2],
    ['sab kuch 2 din aage badha do', 2],
    ['2 din aage badha do', 2],
    ['सगळं दोन दिवस पुढे ढकला', 2],
    ['sagla 2 divas pudhe dhakla', 2],
    ['move everything two days later', 2],
    ['push the whole trip back two days', 2],
    ['postpone everything by 2 days', 2],
    ['bring everything one day earlier', -1],
    ['sab kuch ek din pehle kar do', -1],
    ['सगळं एक दिवस आधी करा', -1],
  ])('%s', (text, by) => expect(talk(text, c).change).toEqual([{ do: 'shift', by }]))
  it.each(['aage chalo', 'आगे चलो', 'पुढे चला'])('%s still goes on', (text) => expect(talk(text, c).change).toEqual([{ do: 'leave' }]))
  it.each(['मैं कल निकलूंगा', 'main kal niklunga', 'मी उद्या निघणार', 'I leave tomorrow'])('%s', (text) =>
    expect(talk(text, c).change).toEqual([{ do: 'leave', when: 'tomorrow' }]),
  )
  it.each([
    'घर पुणे नहीं, मुंबई जाना है',
    'ghar Pune nahi, Mumbai jana hai',
    'शेवटी पुण्याला नाही, मुंबईला जायचंय',
    'ghari Punyala nahi, Mumbai la jaychay',
    'end in Mumbai, not Pune',
    'finish in Mumbai instead of Pune',
    'आखिर में पुणे की जगह मुंबई',
    'go home to Mumbai',
    'घर मुंबई जाना है',
  ])('%s', (text) => expect(talk(text, c).change).toEqual([{ do: 'home', place: 'Mumbai' }]))
  it.each(['Mumbai bhi jana hai', 'start from Mumbai not Pune', 'Mumbai last'])('%s is no other end', (text) =>
    expect(talk(text, c).change.some((x) => x.do === 'home')).toBe(false),
  )
  it.each(['एलोरा पहुंच गया', 'pahunch gaya', 'पोहोचलो', 'I am in Kochi', 'reached Mysuru'])('%s changes no day', (text) =>
    expect(talk(text, c).change).toEqual([]),
  )
})
