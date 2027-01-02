import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type AskTrip, answer, moneyKept } from '../../src/ask/answer'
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
  // In parts, all of them together every row.
  const PARTS = 6
  it.each(Array.from({ length: PARTS }, (_, k) => k))('answers the first set, part %i', (k) =>
    check((FIRST as Row[]).filter((_, i) => i % PARTS === k)),
  )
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

it('names food in the town he asks for, or the one he rides to, and not in the one behind him', () => {
  const [pack, o] = SETS.plain!
  const dish = (name: string, where: string) => ({ dish: name, where, confidence: 'single' as const, sourceIds: ['t1'] })
  const eat = [dish('Litti', 'Old Canteen, Patna'), dish('Tea', 'Any stall'), dish('Chila', 'New Canteen, Raipur')]
  const two = { ...pack, days: pack.days.map((d) => (d.day === 5 ? { ...d, eat } : d)) }
  const said = (q: string, when: string) => {
    const got = answer(q, tripAt(two, at(two, when), o))
    return 'answer' in got ? words(got.answer) : ''
  }
  for (const q of ['what can i eat in raipur', 'खाना कहाँ मिलेगा', 'khane me kya hai']) {
    const s = said(q, 'd5 16:00')
    expect(s, q).toMatch(/^Chila, at New Canteen, Raipur/)
    expect(s, q).not.toContain('Patna')
  }
  expect(said('what can i eat here', 'd5 10:00')).toMatch(/^Litti/)
})

/** What is answered, at a moment of one of the trips. */
const ask = (set: string, when: string, q: string, o = {}): Answer => {
  const [pack, x] = SETS[set]!
  const got = answer(q, tripAt(pack, at(pack, when), { ...x, ...o }))
  return 'answer' in got ? got.answer : { say: 'a change', from: [], acts: [], sure: false }
}
/** All that is wrong, in one list: one failing sentence must not hide the next. */
const amiss = (qs: string[], of: (q: string) => Answer, want: RegExp, never?: RegExp) =>
  qs.flatMap((q) => {
    const a = of(q)
    const all = `${words(a)}\n${a.acts.map((b) => b.label).join('\n')}`
    return want.test(all) && !never?.test(all) ? [] : [`${q} => ${all.slice(0, 200)}`]
  })

it('speaks of the ride that has just left when he has missed it, and never of the next day', () => {
  const qs = [
    'bus nikal gayi meri',
    'the bus left without me',
    'मेरी बस निकल गई',
    'माझी बस गेली, मी राहिलो',
    'bus miss ho gayi yaar',
    'बस चुकली माझी',
  ]
  expect(amiss(qs, (q) => ask('buses', 'd1 19:50', q), /bus to Panaji left at 19:30 today/, /tomorrow|Hampi|train"|No more rides/)).toEqual(
    [],
  )
  expect(amiss(qs, (q) => ask('buses', 'd8 14:25', q), /to Pune left at 14:00 today/, /No more rides/)).toEqual([])
  // It has not left yet by the ticket.
  expect(ask('buses', 'd1 19:10', 'i missed my bus').say).toMatch(/leaves only at 19:30 today/)
  // Nothing of the plan goes about now.
  expect(ask('plain', 'd5 10:00', 'i missed my bus').say).toMatch(/^Which one did you miss/)
})

it('takes down a delay he tells, also on a journey of his own', () => {
  const qs = [
    'bus 1 ghanta late chal rahi hai',
    'my bus is running an hour late',
    'बस एक घंटे देरी से है',
    'बसला एक तास उशीर आहे',
    'bus la ek taas ushir ahe',
  ]
  for (const [when, leaves] of [
    ['d1 18:30', '20:30'],
    ['d1 19:40', '20:30'],
    ['d8 13:20', '15:00'],
    ['d8 14:10', '15:00'],
  ] as const)
    expect(
      qs.filter((q) => {
        const a = ask('buses', when, q)
        const act = a.acts[0]?.act
        return !(a.say.includes(leaves) && act?.do === 'late' && act.mins === 60 && act.from === 'start')
      }),
      when,
    ).toEqual([])
})

it('helps at night without a bed in every wording, and never asks where he sleeps yesterday', () => {
  const qs = [
    'rat ke 2 baj gaye kahi room nahi mila',
    'couldnt get a room anywhere its 1 am',
    'सब होटल फुल हैं अब क्या करूं',
    'कुठेच हॉटेल मिळालं नाही',
    'koi lodge khali nahi hai',
    'all the hotels are booked out',
    'sone ki jagah nahi mil rahi',
  ]
  for (const set of ['buses', 'plain'])
    expect(amiss(qs, (q) => ask(set, 'd3 01:40', q), /Stay inside the station/, /yesterday/)).toEqual([])
  const others = ['hotel me garam pani nahi mil raha', 'hotel ka address nahi mil raha', 'hotel booking nahi mil rahi']
  expect(amiss(others, (q) => ask('plain', 'd3 01:40', q), /./, /Stay inside the station|sleep yesterday/)).toEqual([])
})

it('gives the first step that fits the bite, and the twisted foot', () => {
  const snake = ['saanp ne kaata', 'got bitten by a snake in the field', 'सांप ने पैर में काट लिया', 'मला साप चावला']
  expect(
    amiss(snake, (q) => ask('plain', 'd5 10:00', q), /^Call 112 now\. Keep still[\s\S]*Do not tie it, cut it, suck it or wash it/, /soap/),
  ).toEqual([])
  const dog = ['ek kutte ne mujhe kaata', 'a monkey has bitten me', 'माकडाने चावा घेतला', 'कुत्ते ने काटा है']
  expect(
    amiss(dog, (q) => ask('plain', 'd5 10:00', q), /^Wash the wound now with soap and running water for 15 minutes[\s\S]*Call 112/),
  ).toEqual([])
  const foot = ['mera pair mud gaya hai', 'i have sprained my foot', 'पाय मुरगळला', 'टखने में मोच है']
  expect(amiss(foot, (q) => ask('plain', 'd5 10:00', q), /take the weight off it[\s\S]*Call 112/)).toEqual([])
})

it('keeps a ticket told in words together, and not only its price', () => {
  const qs = [
    'meri bus raat 9:15 baje Panaji se Hampi, seat 22, Testline Travels, 900 rupaye',
    'bus from Panaji to Hampi at 9:15 pm seat 22 with Testline Travels, rs 900',
    'पणजी से हंपी बस रात 9:15 बजे, सीट 22, ₹900',
    'पणजी ते हंपी बस रात्री 9:15 वाजता, सीट 22, 900 रुपये',
  ]
  expect(
    qs.filter((q) => {
      const a = ask('buses', 'd2 10:00', q)
      const to = a.acts[0]?.act.do === 'open' ? new URLSearchParams(a.acts[0].act.to.split('?')[1]) : undefined
      return !(
        /21:15/.test(a.say) &&
        /[Ss]eat 22/.test(a.say) &&
        /₹900/.test(a.say) &&
        to?.get('at') === '21:15' &&
        to.get('seat') === 'Seat 22' &&
        to.get('paid') === '900'
      )
    }),
  ).toEqual([])
  // Half past six can be both. Then it asks, and hands no hour on.
  const half = ask('buses', 'd2 10:00', 'bus from Panaji to Hampi at 6:30, seat 22')
  expect(words(half)).toContain('in the morning or in the evening')
  expect(JSON.stringify(half.acts)).not.toMatch(/[?&]at=/)
})

it('offers a sum once, and says when it is kept', () => {
  expect(ask('own', 'd2 10:00', 'chai nashte pe sava sau kharch hua').say).toMatch(/^₹125 for/)
  const now = at(SETS.own![0], 'd2 10:00')
  const money = [{ at: now - 60_000, amount: 150, tag: 'Food', note: 'khane', cash: true }]
  const again = ask('own', 'd2 10:00', 'khane pe dedh sau kharch kiya', { money })
  expect(again.say).toMatch(/is kept, at 09:59/)
  expect([...again.acts, ...moneyKept({ amount: 150, tag: 'Food' }).acts].some((b) => b.act.do === 'money')).toBe(false)
})

it('says what it can of a town, a stand, a room and the water', () => {
  const own = (q: string) => ask('buses', 'd2 10:00', q)
  expect(
    amiss(
      ['bus stand yahan se kitna door hai', 'बस स्टैंड कितना दूर है', 'बस स्टँड इथून किती दूर आहे'],
      own,
      /Be there by 19:00 today/,
      /I do not know when/,
    ),
  ).toEqual([])
  expect(amiss(['agle din ka plan', 'अगले दिन क्या है', 'पुढच्या दिवशी काय आहे'], own, /^Tomorrow/)).toEqual([])
  expect(
    amiss(['yahan se Pune ki train hai', 'any train from here to Kochi', 'इथून कोचीला ट्रेन आहे का'], own, /^Which trains go from Panaji/),
  ).toEqual([])
  expect(amiss(['kya yahan ka pani pi sakte hai', 'is tap water safe', 'इथलं पाणी पिऊ शकतो का'], own, /^Not from the tap/)).toEqual([])
  expect(
    amiss(
      ['hotel wale extra paise maang rahe hai', 'हॉटेलवाले जास्त पैसे मागत आहेत', 'hotel is asking for more money'],
      own,
      /price on your booking/,
      /112/,
    ),
  ).toEqual([])
  expect(amiss(['Hampi mein sasta hotel', 'हंपी में सस्ता कमरा', 'cheap lodge in Hampi'], own, /^I know no room prices in Hampi/)).toEqual([])
})

it('helps before a locked hotel, and tells it from somebody at his door', () => {
  const out = ['hotel gate closed nobody answering', 'lodge ka darwaza band hai koi khol nahi raha', 'हॉटेल बंद आहे, दरवाजा कोणी उघडत नाही']
  expect(amiss(out, (q) => ask('plain', 'd5 23:30', q), /^Ring Hotel Test[\s\S]*bell[\s\S]*waiting room[\s\S]*112/)).toEqual([])
  const in1 = ['somebody is knocking at my hotel room door', 'koi hotel ke kamre ka darwaza peet raha hai']
  expect(amiss(in1, (q) => ask('plain', 'd5 23:30', q), /112/, /^Ring/)).toEqual([])
})

it('answers two questions in one breath, also when neither is clear beside the other', () => {
  const qs = [
    'train kitne baje pahunchegi and where do i sleep',
    'when do we reach and where is my hotel',
    'gaadi kab pahunchegi aur kahan rukna hai',
  ]
  expect(amiss(qs, (q) => ask('plain', 'd5 16:00', q), /If you mean "When do I arrive\?"[\s\S]*If you mean "Where do I sleep/)).toEqual([])
})

it('lets a second listener weigh in where it asks back, and nowhere else', () => {
  const [pack, o] = SETS.plain!
  const t = tripAt(pack, at(pack, 'd5 10:00'), o)
  const say = (q: string) => answer(q, t, { guesses: [{ id: 'toilet', n: 4 }] })
  expect(JSON.stringify(say('blorf quint zzz'))).toContain('Where is the next toilet?')
  expect(say('when does my train leave')).toEqual(answer('when does my train leave', t))
})

it('sends him to another room by day, and to the waiting room only at night', () => {
  const qs = ['hotel full bol rahe hai', 'the hotel has no room left', 'होटल में कमरा नहीं मिला', 'हॉटेलमध्ये खोली मिळत नाही']
  expect(
    amiss(qs, (q) => ask('plain', 'd5 14:30', q), /Take another room near here/, /Stay inside the station|Show them that first/),
  ).toEqual([])
  expect(amiss(qs, (q) => ask('plain', 'd5 22:30', q), /Stay inside the station/, /Show them that first/)).toEqual([])
})

it('never answers the kilos of the railway for a flight', () => {
  const qs = [
    'flight me kitna saman le ja sakte hai',
    'how many kg on indigo bag',
    'विमानात किती किलो सामान चालतं',
    'baggage limit on my flight',
  ]
  expect(amiss(qs, (q) => ask('plain', 'd5 10:00', q), /Your airline sets that limit/, /40 kg/)).toEqual([])
  expect(words(ask('plain', 'd5 10:00', 'how much luggage on the train'))).toContain('40 kg')
})

it('means the train that is late, and not the next one', () => {
  const qs = ['where is my train now', 'meri train kaha hai', 'kitna late hai', 'माझी ट्रेन कुठे आहे']
  expect(amiss(qs, (q) => ask('plain', 'd5 22:00', q), /due in Raipur at 20:00 today/, /tomorrow|without a network/)).toEqual([])
})

it('names the cab when the bus does not come, and what goes first stands first', () => {
  const [pack, o] = SETS.plain!
  const two = structuredClone(pack)
  const leg = two.legs.find((l) => l.id === 'T5')!
  leg.primary.mode = 'bus'
  leg.planB.push({
    ...structuredClone(leg.planB[0]!),
    mode: 'cab',
    name: 'Cab',
    number: null,
    dep: null,
    arr: null,
    arrDayOffset: 0,
    durationMin: 180,
  })
  const t = tripAt(two, at(two, 'd5 14:25'), o)
  for (const q of ['the bus never came, what now', 'bus nahi aayi', 'बस नहीं आई', 'बस आलीच नाही']) {
    const got = answer(q, t)
    const say = 'answer' in got ? got.answer.say : ''
    expect(say, q).toMatch(/If it does not come: .*[Cc]ab/)
    expect(say, q).not.toContain('nothing else')
  }
})

it('lets the second listener help where the rules do not know, and nowhere else', () => {
  const t = moment('papers', 'd5 16:00')
  const both = (q: string) => {
    const got = answer(q, t)
    if (!('answer' in got)) throw new Error(`a change: ${q}`)
    return got.answer
  }
  // Danger, a change and a sum to note stay as the rules say them.
  expect(goals(both('help he is following me'))).toContain('112')
  expect('change' in answer('skip ranchi', t)).toBe(true)
  // Where the rules are lost and it sounds like danger, the help is the first thing said.
  for (const q of ['chest feels tight and i am sweating', 'driver is drunk']) {
    expect(both(q).say, q).toContain('call 112 now')
    expect(both(q).acts[0]?.act, q).toMatchObject({ do: 'call', number: '112' })
  }
  // Nonsense is no question, however sure anybody is.
  expect(both('zzqx brrk plonk').sure).toBe(false)
  // Whatever it adds stands under a label, is never sure, and never names a sum.
  for (const r of [...(FIRST as Row[]), ...(SECOND as Row[])].slice(0, 400)) {
    const got = answer(r.q, t)
    if ('change' in got || !got.answer.say.startsWith('If you mean "')) continue
    expect(got.answer.sure, r.q).toBe(false)
    expect(got.answer.say, r.q).not.toMatch(/₹|\bRs\b/)
    expect(got.answer.acts.length, r.q).toBeLessThanOrEqual(6)
  }
})
