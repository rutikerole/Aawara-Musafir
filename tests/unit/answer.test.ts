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
    ...(r.has ?? []).filter((x) => !low(words(a)).includes(low(x))).map((x) => `"${x}" is missing`),
    ...(r.not ?? []).filter((x) => low(words(a)).includes(low(x))).map((x) => `must not say "${x}"`),
    ...(r.act && !goals(a).includes(r.act) ? [`no button for ${r.act}`] : []),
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
const ASKS_BACK = /^I (?:am not sure what you mean|did not understand)/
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
        if (a.acts.length !== 3) bad.add(`${q}: ${a.acts.length} buttons`)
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
