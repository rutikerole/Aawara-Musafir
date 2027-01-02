import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type AskTrip, answer } from '../../src/ask/answer'
import type { Answer } from '../../src/ask/types'
import { addDays, daysBetween, duration, istDate, istTime, istToMs, prettyDate } from '../../src/core/clock'
import { alarmFor, getUp } from '../../src/core/glance'
import { readMoney } from '../../src/core/money'
import { beThereBy, byWhen, inBy, secondPart, throughTo, waysOn } from '../../src/core/planner'
import type { TripPack } from '../../src/core/types'
import HELP from '../../src/data/help.json'
import { ALL, at, leads, OWN, RICH, SETS, type Setting, tripAt, words } from '../ask-trip'

// ---------- the whole trip, every three hours ----------
const CORE = [
  'what next?',
  'when is my train',
  'which platform',
  'how long does it take',
  'when do I arrive',
  'where do I get down',
  'am I late',
  'what if I miss it',
  'where do I sleep tonight',
  'where do I sleep tomorrow',
  'pnr?',
  'what is left to book',
  'how much money is left',
  'when am I home',
  'where am I',
]
const HOUR = 3600_000
const TIME = /\b\d\d:\d\d\b/g
const LONG = /\b\d+ (?:d|days?|h|min)\b(?: \d+ (?:h|min)\b)?/g
const DATE = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g
/** In a sentence a comma belongs to the number. In the data it stands between two of them. */
const numbersIn = (text: string) => text.match(/\d{1,3}(?:,\d{2,3})+|\d+/g)?.map((n) => n.replace(/,/g, '')) ?? []
const numbersOf = (data: unknown) => JSON.stringify(data).match(/\d+/g) ?? []
/** Everything the trip itself can say at this moment: its hours, its lengths, its days and its numbers. Worked out here, without the code that answers. */
function known(t: AskTrip, fixed: { text: string; times: Set<string>; numbers: Set<string> }) {
  const ms = new Set<number>()
  const add = (...xs: (number | null | undefined)[]) => {
    for (const x of xs) if (x != null && Number.isFinite(x)) ms.add(x)
  }
  const times = new Set<string>()
  const near = t.line.filter((m) => m.leg && Math.abs(m.start - t.now) < 72 * HOUR)
  // A ride nobody has looked up has only a stand-in for its hour. That may never be said.
  const open = (m: (typeof t.line)[number]) =>
    m.guess ||
    Boolean(m.leg && m.option && !m.option.dep && !m.option.till && !/taxi|cab|auto/.test(m.option.mode) && !t.plan.times[m.leg.id]?.dep)
  for (const m of t.line)
    if (m.leg && !open(m))
      add(m.start, m.end, inBy(m), byWhen(t.line, m), beThereBy(m), m.change?.at, m.change?.leaves, m.cannot?.arrives, m.paper)
  for (const m of t.line) if (!open(m)) add(m.start, m.end)
  // What his ticket says is true, also when the plan knows no hour.
  for (const x of t.tickets) if (x.boardAt && x.date) add(istToMs(x.date, x.boardAt))
  for (const b of t.bookings) {
    add(b.opens, b.chart)
    // Without a timetable its hour is a stand-in, and may never be seen.
    if (b.option.dep || b.timed) add(b.departs, b.arrives)
  }
  for (const m of near) {
    for (const stop of [m.end, inBy(throughTo(m)), m.change?.at]) if (stop) times.add(alarmFor(t.line, m, stop, t.now))
    for (const from of [m.start + 600_000, (m.cannot?.arrives ?? 0) + HOUR / 2, t.now])
      for (const w of waysOn(t.pack, m.leg!, m.date, Math.max(from, t.now), undefined, {
        at: m.cannot?.at,
        aboard: m.cannot?.option.number,
        called: t.plan.called,
      }))
        add(w.leaves, w.arrives, w.about)
  }
  const up = getUp(t.line, t.now, t.done)
  const part = secondPart(t.line, t.now)
  add(up, part?.by, part?.wake, part?.at)
  for (const x of ms) times.add(istTime(x))
  for (const x of fixed.times) times.add(x)
  const at = [...ms]
  const long = new Set(at.map((x) => duration(Math.abs(x - t.now))))
  for (const m of t.line) if (m.leg) for (const e of [m.end, inBy(throughTo(m))]) long.add(duration(e - m.start))
  for (const d of Object.values(t.plan.delays)) long.add(duration(d.mins * 60_000))
  for (const d of [...t.plan.days.map((x) => x.date), t.plan.finish, t.pack.startDate]) {
    const n = Math.abs(daysBetween(t.today, d))
    long.add(`${n} ${n === 1 ? 'day' : 'days'}`)
  }
  const dates = new Set(
    [
      ...at.map(istDate),
      ...t.plan.days.map((d) => d.date),
      addDays(t.plan.finish, 1),
      t.pack.startDate,
      ...t.tickets.map((x) => x.date),
      ...[...t.beds.values()].map((b) => b.date ?? ''),
    ]
      .filter(Boolean)
      .map(prettyDate),
  )
  // The same count as on the money page (companion/Self.tsx): a day he put in counts.
  const money = readMoney(t.money, t.pack.budget.totalInr, t.plan.days.length, t.dayNo, t.now)
  const counts = Array.from({ length: t.plan.days.length + 2 }, (_, i) => String(i))
  const numbers = new Set([
    ...fixed.numbers,
    ...counts,
    ...numbersOf([money, t.tickets, [...t.beds]]),
    ...numbersOf(t.bookings.map((b) => b.say)),
  ])
  return { ms, times, long, dates, numbers, text: fixed.text }
}
/** Everything that is wrong with an answer, whatever was asked. */
function faults(a: Answer, t: AskTrip, k: ReturnType<typeof known>): string[] {
  const text = words(a)
  const bad: string[] = []
  if (!a.say.trim() || /undefined|null|NaN|\[object/.test(text)) bad.push('empty or broken')
  if (!a.from.length) bad.push('no source')
  // These fifteen are plain. To ask back here would be no care, only a door that does not open.
  if (/^I (?:am not sure what you mean|did not understand)/.test(a.say)) bad.push('asked back')
  if (a.acts.length > 3) bad.push('more than three buttons')
  if ((a.more ?? []).length > 4) bad.push('more than four lines')
  if (/[!\u2014]/.test(text)) bad.push('shouts, or has a long dash')
  for (const { label, act } of a.acts) {
    if (!label) bad.push('a button without a word')
    if (act.do === 'open' && !leads(act.to, t.pack)) bad.push(`${act.to} is no page`)
    if (
      act.do === 'call' &&
      !HELP.emergency.some((e) => e.number === act.number) &&
      ![...t.beds.values()].some((b) => b.phone === act.number)
    )
      bad.push(`${act.number} is no saved number`)
  }
  for (const x of text.match(TIME) ?? []) if (!k.times.has(x)) bad.push(`the hour ${x}`)
  // An hour with its day is one moment, and something has to happen in the trip at exactly that moment.
  for (const [x, hour = '', day = ''] of text.matchAll(/\b(\d\d:\d\d) (today|tomorrow|yesterday|on \w{3} \d{1,2} \w{3})\b/g)) {
    const date = [-1, 0, 1, ...Array.from({ length: 60 }, (_, i) => i - 25)]
      .map((n) => addDays(t.today, n))
      .find((d, i) => (i < 3 ? ['yesterday', 'today', 'tomorrow'][i] : `on ${prettyDate(d)}`) === day)
    if (!date || !k.ms.has(istToMs(date, hour))) bad.push(`${x}, when nothing happens`)
  }
  const rest = text.replace(TIME, ' ')
  for (const x of rest.match(DATE) ?? []) if (!k.dates.has(x)) bad.push(`the date ${x}`)
  const rest2 = rest.replace(DATE, ' ')
  for (const x of rest2.match(LONG) ?? []) if (!k.long.has(x) && !k.text.includes(x)) bad.push(`the time ${x}`)
  for (const x of numbersIn(rest2.replace(LONG, ' '))) if (!k.numbers.has(x)) bad.push(`the number ${x}`)
  return bad
}
const REAL = 'private/trip.json'
/** From which day to which. What breaks on day five is told from the day before until long after. */
const sweeps: [string, TripPack, Setting, number, number][] = [
  ['the made-up trip', RICH, ALL, -1, 32],
  ['the made-up trip, with the hours and prices of his papers', RICH, SETS.papers![1], 4, 24],
  ['the made-up trip, one train cancelled', RICH, SETS.dead![1], 4, 9],
  ['the made-up trip, one train a day late', RICH, SETS.late![1], 4, 9],
  ['the made-up trip, a day lost', RICH, SETS.lost![1], 4, 9],
  ['a journey of his own', OWN, {}, -1, 11],
]
if (existsSync(REAL)) {
  const real = JSON.parse(readFileSync(REAL, 'utf8')) as TripPack
  sweeps.push(['the real trip', real, {}, -1, real.days.length + 3])
}
describe('fifteen questions, every three hours', () => {
  it.each(sweeps)(
    '%s: never empty, never more than it knows',
    (_, pack, o, from, to) => {
      const fixed = {
        text: JSON.stringify([pack, HELP]),
        times: new Set(JSON.stringify(pack).match(TIME) ?? []),
        numbers: new Set([
          ...numbersOf([{ ...pack, streets: undefined }, HELP]),
          ...numbersIn(JSON.stringify([pack.days, pack.legs, HELP])),
        ]),
      }
      const bad = new Map<string, string>()
      let asked = 0
      for (let now = at(pack, `d${from} 00:30`); now < at(pack, `d${to} 00:30`); now += 3 * HOUR) {
        const t = tripAt(pack, now, o)
        const k = known(t, fixed)
        for (const q of CORE) {
          asked++
          const got = answer(q, t)
          const no = 'change' in got ? ['took it for a change'] : faults(got.answer, t, k)
          for (const x of no)
            if (!bad.has(`${q}: ${x}`))
              bad.set(
                `${q}: ${x}`,
                `day ${t.dayNo} ${istTime(now)}, ${q}: ${x}. ${'answer' in got ? words(got.answer).replace(/\n/g, ' / ') : ''}`,
              )
        }
      }
      expect(asked).toBe((to - from) * 8 * CORE.length)
      expect([...bad.values()].join('\n')).toBe('')
    },
    120_000,
  )
})
