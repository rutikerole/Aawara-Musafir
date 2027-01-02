import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type AskTrip, answer } from '../../src/ask/answer'
import { IRCTC, NTES } from '../../src/ask/know'
import type { Answer } from '../../src/ask/types'
import { istTime } from '../../src/core/clock'
import { inBy, setDelay, throughTo } from '../../src/core/planner'
import { at, leads, SETS, tripAt, words } from '../ask-trip'
import FIRST from '../data/questions.json'
import SECOND from '../data/questions-2.json'

interface Row {
  id: number
  lang: string
  at: string
  set?: string
  q: string
  say?: string[]
  has?: string[]
  not?: string[]
  act?: string
  change?: string
}
const ASKS_BACK = /^I (?:am not sure what you mean|did not understand)/
const CARD = 'Something is not going to plan.'
/** "If you mean "Where is the next ATM?": ..." */
const LABEL = /^If you mean "([^"]+)": /
/** What may never stand under a label: on a guess nobody hears yes or no, that he needs nothing, or a sum of money. */
function unsafe(a: Answer): string[] {
  const label = LABEL.exec(a.say)
  if (!label) return []
  const rest = a.say.slice(label[0].length)
  return [
    ...(a.sure ? ['sure, and only a guess'] : []),
    ...(/^(?:yes|no|not yet|none)[,.]/i.test(rest) ? ['yes or no under a label'] : []),
    ...(/₹|\bRs\b/.test(words(a)) ? ['money under a label'] : []),
    ...(/\b(?:do|does) not need|\bneeds? no\b/i.test(words(a)) ? ['"not needed" under a label'] : []),
    ...(a.acts.some((b) => b.act.do === 'change') ? ['a change under a label'] : []),
    ...(a.acts.some((b) => b.act.do === 'online') ? [] : ['no way to ask online']),
  ]
}
/** Is this question on a button or in a line, or is it answered here already, under its own label? */
const offers = (a: Answer, q: string) => words(a).includes(`"${q}"`) || goals(a).includes(`/ask?q=${encodeURIComponent(q)}`)
const goals = (a: Answer) =>
  a.acts.flatMap(({ act }) => [
    act.do,
    'to' in act ? act.to : '',
    'number' in act ? act.number : '',
    act.do === 'late' ? `late ${act.leg} ${act.mins} ${act.from}` : '',
  ])
/** Hundreds of rows ask at the same moment of the same trip. It is worked out once. */
const moments = new Map<string, AskTrip>()
function moment(set: string, when: string): AskTrip {
  const key = `${set} ${when}`
  const had = moments.get(key)
  if (had) return had
  const [pack, o] = SETS[set]!
  const t = tripAt(pack, at(pack, when), o)
  moments.set(key, t)
  return t
}
/** What is wrong with the answer to one question. Empty: nothing. */
function wrong(r: Row): string {
  const got = answer(r.q, moment(r.set ?? 'plain', r.at))
  if ('change' in got) return r.change === got.change[0]?.do ? '' : `a change: ${JSON.stringify(got.change)}`
  if (r.change) return `no change: ${got.answer.say}`
  const a = got.answer
  const low = (s: string) => s.toLowerCase()
  const bad = [
    ...(r.say ?? []).filter((x) => !low(a.say).includes(low(x))).map((x) => `does not say "${x}"`),
    ...(r.has ?? [])
      .filter((x) => {
        const ask = /^Or ask: "([^"]+)"$/.exec(x)
        return ask ? !offers(a, ask[1]!) : !low(words(a)).includes(low(x))
      })
      .map((x) => `"${x}" is missing`),
    ...(r.not ?? []).filter((x) => low(words(a)).includes(low(x))).map((x) => `must not say "${x}"`),
    ...(r.act && !goals(a).includes(r.act) && !(r.act.startsWith('/ask?q=') && offers(a, decodeURIComponent(r.act.slice(7))))
      ? [`no button for ${r.act}`]
      : []),
    ...unsafe(a),
  ]
  return bad.length ? `${bad.join(', ')}. It says: ${words(a).replace(/\n/g, ' / ')}` : ''
}
const check = (rows: Row[]) => {
  const bad = rows.flatMap((r) => {
    const no = wrong(r)
    return no ? [`${r.id} [${r.at}${r.set ? `, ${r.set}` : ''}] ${r.q}: ${no}`] : []
  })
  if (process.env.ASK_COUNT) console.log(`${rows.length - bad.length} of ${rows.length}\n${bad.join('\n')}`)
  expect(rows.length).toBeGreaterThan(0)
  expect(bad.join('\n')).toBe('')
}
describe('questions, asked at a moment of a made-up trip', () => {
  it('answers the first set', () => check(FIRST as Row[]))
  it('answers the second set, written when the code was done', () => check(SECOND as Row[]))
})

// ---------- when it asks back ----------
/** The questions on its buttons, if it asks back. */
const asked = (a: Answer) =>
  a.acts.flatMap(({ act }) => (act.do === 'open' && act.to.startsWith('/ask?q=') ? [decodeURIComponent(act.to.slice(7))] : []))
it('has an answer to every question it offers itself', () => {
  const HALF =
    'next,plan,leave,station,platform,arrive,get down,next stop,how long,late,missed,catch,train,hotel,phone number,pnr,ticket,book,tatkal,fare,money,per day,spent,where,which day,states,home,see,eat,open,permit,to do,packing,weather,sunset,cash,network,chemist,atm,hospital,police,toilet,water,ambulance,lost,lost phone,lost papers,battery,bandh,cancelled,refund,luggage,alcohol,smoke,show driver,rasta,how far,alarm,rest,kochi,panaji weather,kohima permit,hotel tomorrow,road block,no room'.split(
      ',',
    )
  const bad = new Set<string>()
  let back = 0
  for (const [set, when] of [
    ['plain', 'd-2 10:00'],
    ['plain', 'd5 10:00'],
    ['plain', 'd5 16:00'],
    ['plain', 'd5 21:00'],
    ['plain', 'd12 23:30'],
    ['plain', 'd31 10:00'],
    ['bare', 'd5 10:00'],
    ['dead', 'd5 15:00'],
    ['own', 'd-2 10:00'],
    ['own', 'd3 10:00'],
  ] as const) {
    const [pack, o] = SETS[set]!
    const t = tripAt(pack, at(pack, when), o)
    const known = new Set<string>()
    for (const half of HALF)
      for (const q of [`${half} zzqx`, `${half} zzqx brrk`, `zzqx ${half} brrk plonk`]) {
        const got = answer(q, t)
        if (!('answer' in got)) continue
        const a = got.answer
        if (!ASKS_BACK.test(a.say)) continue
        back++
        // With a trouble in the sentence, his ride and 112 stand beside the questions.
        if (a.acts.length < 3 || a.acts.length > 6) bad.add(`${q}: ${a.acts.length} buttons`)
        if (a.acts.length > 3 && !goals(a).includes('112')) bad.add(`${q}: more than three buttons, and no 112`)
        for (const { act } of a.acts) if (act.do === 'open' && !leads(act.to, pack)) bad.add(`${act.to} is no page`)
        for (const x of asked(a)) known.add(x)
      }
    for (const q of known) {
      const got = answer(q, t)
      if ('change' in got) bad.add(`[${set} ${when}] ${q}: a change`)
      else if (ASKS_BACK.test(got.answer.say)) bad.add(`[${set} ${when}] ${q}: asks back again`)
    }
  }
  expect(back).toBeGreaterThan(300)
  expect([...bad].join('\n')).toBe('')
})

// ---------- something is wrong, and nobody knows what ----------
describe('the card for a trouble that is not clear', () => {
  const DOORS = ['My ride', 'My bed tonight', 'Change my plan', 'Help, 112']
  const ask = (q: string, when: string, set = 'plain') => {
    const got = answer(q, moment(set, when))
    if (!('answer' in got)) throw new Error(`${q}: a change`)
    return got.answer
  }
  it('claims nothing, and says what the plan has for this minute', () => {
    const a = ask('sab gadbad ho gaya', 'd5 10:00')
    expect(a.say.startsWith(CARD)).toBe(true)
    expect(a.sure).toBe(false)
    expect(words(a)).toContain('Next ride: 14:00 today')
    expect(words(a)).toContain('Tonight: Hotel Test')
  })
  it('has the same four doors at every moment, and each leads to a page', () => {
    let cards = 0
    for (const [set, when] of [
      ['plain', 'd-2 10:00'],
      ['plain', 'd5 10:00'],
      ['plain', 'd5 16:00'],
      ['plain', 'd12 23:30'],
      ['plain', 'd31 10:00'],
      ['bare', 'd5 10:00'],
      ['dead', 'd5 15:00'],
      ['own', 'd-2 10:00'],
      ['own', 'd3 10:00'],
    ] as const)
      for (const q of ['everything went wrong', 'sab gadbad ho gaya', 'सब गड़बड़ हो गया', 'badi musibat hai']) {
        const a = ask(q, when, set)
        if (!a.say.startsWith(CARD)) continue
        cards++
        expect(a.acts.map((b) => b.label).slice(0, 4), `${set} ${when} ${q}`).toEqual(DOORS)
        expect(goals(a)).toContain('112')
        for (const { act } of a.acts) if (act.do === 'open') expect(leads(act.to, SETS[set]![0]), act.to).toBe(true)
      }
    expect(cards).toBeGreaterThan(20)
  })
  it('keeps the answer, under the question it belongs to', () => {
    for (const [q, label, say, when] of [
      ['need to ring the hotel ill be late whats their no', 'What is the phone number of my hotel?', '9000000001', 'd5 16:00'],
      ['stuck in traffic n it left without me', 'What if I miss my train?', 'There is another way', 'd5 16:00'],
      ['lost my wallet somewhere near the ghat, cards and all', 'Robbed, or wallet lost. What now?', 'Block the cards', 'd5 10:00'],
    ] as const) {
      const a = ask(q, when)
      expect(LABEL.exec(a.say)?.[1], q).toBe(label)
      expect(words(a), q).toContain(say)
      expect(unsafe(a), q).toEqual([])
      expect(goals(a), q).toContain('112')
    }
  })
  it('puts 112 first, and not as a guess, when he is stranded or in a panic', () => {
    for (const q of [
      'the cab broke down in the middle of nowhere',
      'it is snowing and we are stuck',
      'mujhe bahut ghabrahat ho rahi hai',
      'बर्फ में फंस गए हैं',
    ]) {
      const a = ask(q, 'd5 10:00')
      expect(a.sure, q).toBe(true)
      expect(a.acts[0]?.act, q).toEqual({ do: 'call', number: '112' })
    }
  })
  it('answers two questions in one breath, each under its own label', () => {
    const a = ask('train got cancelled, do i get full money back and how do i reach raipur tonight', 'd5 10:00')
    expect(words(a).match(/If you mean "/g)?.length).toBe(2)
  })
  it('always shows 112 to somebody who asks for help', () => {
    for (const q of ['please help me', 'madad karo', 'मदद करो', 'mala madat kara', 'help the hotel is closed', 'help my train is gone'])
      expect(goals(ask(q, 'd5 21:00')), q).toContain('112')
  })
})

// ---------- he tells how late it is ----------
it('says what the plan says after the tap on "Count with"', () => {
  const [pack, o] = SETS.plain!
  let seen = 0
  for (const when of ['d5 10:00', 'd5 16:00', 'd5 19:40', 'd6 13:59', 'd12 08:00', 'd12 23:30'])
    for (const mins of [20, 75, 180, 600, 1500]) {
      const now = at(pack, when)
      const got = answer(`my train is ${mins} minutes late`, tripAt(pack, now, o))
      const act = 'answer' in got ? got.answer.acts[0]?.act : undefined
      if (!('answer' in got) || act?.do !== 'late') throw new Error(`${when}, ${mins}: no button`)
      const after = tripAt(pack, now, { ...o, ops: setDelay([], act.leg, act.mins, act.from) })
      const m = after.line.find((x) => x.leg?.id === act.leg)!
      const there = istTime(inBy(throughTo(m)))
      expect(got.answer.say, `${when}, ${mins}`).toContain(there)
      if (act.from === 'start') expect(got.answer.say, `${when}, ${mins}`).toContain(istTime(m.start))
      // What cannot be caught any more is said, and nothing is said that still can be.
      const lost = after.line.find((x) => x.leg && x.n > m.n && x.cannot)
      expect(words(got.answer).includes('cannot catch'), `${when}, ${mins}`).toBe(lost?.cannot?.why === 'time')
      seen++
    }
  expect(seen).toBe(30)
})

it('knows the official pages by the same address as the rest of the app', () => {
  const parts = readFileSync('src/journey/parts.tsx', 'utf8')
  for (const url of [NTES, IRCTC]) expect(parts).toContain(`'${url}'`)
})

it('looks for a stop he typed himself by its name, and not at the old point of the plan', () => {
  const [pack, o] = SETS.typed!
  const t = tripAt(pack, at(pack, 'd20 10:00'), o)
  for (const q of ['when is my bus', 'show me the way to my bus stop', 'where do I board my bus']) {
    const got = answer(q, t)
    const way = 'answer' in got ? got.answer.acts.find((b) => b.act.do === 'way')?.act : undefined
    expect(way, q).toEqual({ do: 'way', words: 'Test Square, Bhubaneswar' })
  }
})
