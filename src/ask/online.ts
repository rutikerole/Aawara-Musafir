import { BAG, bagName } from '../core/bag'
import { istDate, istTime, now, prettyDate } from '../core/clock'
import { AawaraDB, db } from '../core/db'
import { tripMark } from '../core/pack'
import { optionName } from '../core/planner'
import { talk } from '../journey/talk'
import { blotText } from './blot'
import { type AskTrip, pageOn, townsOf } from './know'
import type { Answer, OnlineAnswer, OnlineNo, OnlineQuestion, Picture } from './types'

/**
 * The part that leaves the phone. It asks only after he has said yes, sends only what he was shown, and takes back words, never orders.
 */
const OK = 'aw.ask.net'
export const mayAsk = () => {
  try {
    return localStorage.getItem(OK) === '1'
  } catch {
    return false
  }
}
export const allow = (on: boolean) => {
  try {
    if (on) localStorage.setItem(OK, '1')
    else localStorage.removeItem(OK)
  } catch {
    /* then he is asked again */
  }
}
/** The mark of the big trip, also when he asks from inside a journey of his own. */
async function token(): Promise<string | null> {
  if (!BAG) return tripMark(db)
  const d = new AawaraDB(bagName(''))
  try {
    return await tripMark(d)
  } finally {
    d.close()
  }
}
let known: { at: number; on: boolean } | undefined
/** Is somebody there who could look it up? Without signal, without a key on the server or without the trip: no. */
export async function isOn(): Promise<boolean> {
  if (!navigator.onLine) return false
  if (known && Date.now() - known.at < 300_000) return known.on
  const on = await fetch('/api/ask', { signal: AbortSignal.timeout(6000) })
    .then((r) => (r.headers.get('content-type')?.includes('json') ? r.json() : { on: false }))
    .then(
      (x: { on?: boolean }) => x.on === true,
      () => undefined,
    )
  if (on === undefined) return false
  known = { at: Date.now(), on: on && Boolean(await token()) }
  return known.on
}

const nice = (date: string) => prettyDate(date).replace(',', '')
/** What a stranger would need to answer, and no more: towns, trains and days. No name, no number of a ticket, no hotel, no phone. */
export function factsOf(t: AskTrip): string[] {
  const out: string[] = []
  const page = pageOn(t, t.today)
  const { towns } = townsOf(t.pack)
  if (page?.type === 'trip') out.push(`Today, ${nice(t.today)}, they are in or near ${page.src.title}.`)
  const rides = t.bookings.filter((b) => b.arrives > t.now).slice(0, 4)
  for (const b of rides)
    out.push(
      `${optionName(b.option)}, ${b.leg.from} to ${b.leg.to}, ${nice(b.date)}${b.option.dep ? `, leaves ${b.option.dep}` : ''}${
        b.option.arr ? `, arrives ${b.option.arr}${b.option.arrDayOffset ? ' the next day' : ''}` : ''
      }.`,
    )
  for (const d of t.plan.days) if (d.type === 'trip' && d.date > t.today && out.length < 9) out.push(`${nice(d.date)}: ${d.src.title}.`)
  if (!out.length && towns.length) out.push(`The plan goes to ${towns.slice(0, 8).join(', ')}.`)
  return out.map((s) => blotText(s).slice(0, 300))
}
export const questionOf = (q: string, t: AskTrip, more: Partial<OnlineQuestion> = {}): OnlineQuestion => ({
  v: 1,
  want: 'answer',
  q: blotText(q).slice(0, 600),
  now: `${istDate(t.now)}T${istTime(t.now)}`,
  facts: factsOf(t),
  ...more,
})

export type Back = OnlineAnswer | OnlineNo | { error: 'line' }
export async function send(x: OnlineQuestion, signal?: AbortSignal): Promise<Back> {
  const key = await token()
  if (!key) return { error: 'not yours' }
  const limit = AbortSignal.timeout(82_000)
  try {
    const r = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(x),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    })
    const b = (await r.json()) as Back
    if (r.ok ? typeof (b as OnlineAnswer).say !== 'string' : typeof (b as OnlineNo).error !== 'string') return { error: 'busy' }
    if ('error' in b && b.error === 'off') known = { at: Date.now(), on: false }
    return b
  } catch (e) {
    if (signal?.aborted) throw e
    return { error: navigator.onLine ? 'busy' : 'line' }
  }
}

const NO: Record<Exclude<OnlineNo['error'], 'slow down' | 'spent'> | 'line', string> = {
  off: 'Looking things up online is not switched on yet. Everything saved on this phone still answers.',
  'not yours': 'The server does not know this phone. Scan the code of your trip once more, then it will.',
  'too big': 'That was too much at once. Ask it in fewer words, or show me a smaller part.',
  busy: 'It did not answer this time. Try again in a minute.',
  'bad question': 'I could not send that. Ask it in other words.',
  line: 'The signal went away before the answer came. Try again when it is back.',
}
export const isNo = (b: Back): b is OnlineNo | { error: 'line' } => 'error' in b
export function noSay(b: OnlineNo | { error: 'line' }): string {
  if (b.error === 'slow down') return `Too many questions at once. Try again in ${b.wait > 50 ? 'a minute' : `${b.wait} seconds`}.`
  if (b.error === 'spent')
    return 'The money for online questions is used up for today. It starts again at midnight. What is saved here still answers.'
  return NO[b.error]
}

/** An answer from outside, in the same shape as one from the phone. What it wants to change is read here again, by our own rules. */
export function answerOf(b: OnlineAnswer, t: AskTrip): Answer {
  const acts: Answer['acts'] = []
  const a = b.act
  if (a?.do === 'change') {
    const { towns, from } = townsOf(t.pack)
    const { change } = talk(a.say, { today: t.today, towns, from })
    if (change.length) acts.push({ label: 'Look at it on the map', act: { do: 'change', change } })
  } else if (a?.do === 'open') acts.push({ label: 'Open it', act: { do: 'open', to: `/${a.page}` } })
  else if (a?.do === 'money' && a.amount > 0)
    acts.push({ label: 'Write it down', act: { do: 'money', amount: a.amount, tag: a.tag, note: a.note } })
  const from: Answer['from'] = b.sources
    .filter((s) => /^https:\/\//.test(s.url))
    .slice(0, 4)
    .map((s) => ({ kind: 'web', what: s.title, url: s.url, at: b.at }))
  return {
    say: b.say,
    ...(b.more?.length ? { more: b.more.slice(0, 4) } : {}),
    from: from.length ? from : b.known ? [{ kind: 'phone', what: 'your plan' }] : [{ kind: 'none' }],
    acts,
    sure: b.known,
  }
}
/** A picture read by the server, with the lines this phone has read itself. */
export const pictureOf = (b: OnlineAnswer, text: string[]): Picture | null => (b.picture ? { ...b.picture, text } : null)
export const clockOf = (at: number) => `${istTime(at)}${istDate(at) === istDate(now()) ? '' : `, ${prettyDate(istDate(at))}`}`
