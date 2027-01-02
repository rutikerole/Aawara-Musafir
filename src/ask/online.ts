import { BAG, bagName } from '../core/bag'
import { istDate, istTime, now, prettyDate } from '../core/clock'
import { AawaraDB, db } from '../core/db'
import { tripMark } from '../core/pack'
import { optionName } from '../core/planner'
import { hits } from '../journey/names'
import { talk } from '../journey/talk'
import { blotText } from './blot'
import { type AskTrip, pageOn, pages, spotAt, townNear, townsOf } from './know'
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
/** The town on the map. The title of a day is a line of his diary, and nobody can look up "Late train, good supper". */
const townAt = (p: { name?: string; lat?: number | null; lng?: number | null }) =>
  hits(p.name ?? '').find((h) => h.town && h.off === 0)?.town?.name ?? townNear(p)?.name ?? ''
/** The town of a day: as the map knows it, or as the plan writes it. */
function townOf(t: AskTrip, date: string): string {
  const d = pageOn(t, date)
  if (d?.type !== 'trip') return ''
  const { base, stay } = d.src
  const known = townAt({ name: base })
  if (known) return known
  // "On the night train" is no town. Then the bed says where it is.
  if (/train|\bbus\b|flight|road|night|ferry|\bto\b/i.test(base)) return stay ? townAt(stay) : ''
  return base.replace(/\s*\([^)]*\)/g, '').trim()
}
function whereNow(t: AskTrip): string {
  const s = spotAt({ t, own: Boolean(t.pack.own) }, t.now)
  const ride = s?.riding
  if (ride) {
    const to = townAt(s) || ride.leg?.to
    return to ? `on the way to ${to}` : ''
  }
  // The town of the day is where he sleeps. Before the ride he is not there yet.
  const here = s ? townAt(s) || s.name : townOf(t, t.today)
  return here ? `in or near ${here}` : ''
}
/** What a stranger would need to answer, and no more: towns, trains and days. No name, no number of a ticket, no hotel, no phone. */
export function factsOf(t: AskTrip): string[] {
  const out: string[] = []
  const here = t.phase === 'before' ? '' : whereNow(t)
  const { towns } = townsOf(t.pack)
  if (here) out.push(`Today, ${nice(t.today)}, they are ${here}.`)
  const rides = t.bookings.filter((b) => b.arrives > t.now).slice(0, 4)
  for (const b of rides)
    out.push(
      `${optionName(b.option)}, ${b.leg.from} to ${b.leg.to}, ${nice(b.date)}${b.option.dep ? `, leaves ${b.option.dep}` : ''}${
        b.option.arr ? `, arrives ${b.option.arr}${b.option.arrDayOffset ? ' the next day' : ''}` : ''
      }.`,
    )
  for (const d of pages(t)) {
    const town = d.date > t.today && out.length < 9 && townOf(t, d.date)
    if (town) out.push(`${nice(d.date)}: ${town}.`)
  }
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
  // When the signal goes, the phone can go on waiting for a minute. He is told at once.
  const line = new AbortController()
  const lost = () => line.abort()
  addEventListener('offline', lost)
  const limit = AbortSignal.any([AbortSignal.timeout(82_000), line.signal, ...(signal ? [signal] : [])])
  try {
    const r = await fetch('/api/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(x),
      signal: limit,
    })
    const b = (await r.json()) as Back
    // Without its list of pages an answer is broken: nobody could say where it comes from.
    if (
      r.ok
        ? typeof (b as OnlineAnswer).say !== 'string' || !Array.isArray((b as OnlineAnswer).sources)
        : typeof (b as OnlineNo).error !== 'string'
    )
      return { error: 'busy' }
    if ('error' in b && b.error === 'off') known = { at: Date.now(), on: false }
    return b
  } catch (e) {
    if (signal?.aborted) throw e
    return { error: navigator.onLine && !line.signal.aborted ? 'busy' : 'line' }
  } finally {
    removeEventListener('offline', lost)
  }
}

/** He left the page while it was looking. */
export const LEFT = 'You left this page before the answer came, so I stopped looking. Ask it again if you still want to know.'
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

/** An answer from outside, in the same shape as one from the phone. It never calls itself "your plan", and it stands under the phone's own. What it wants to change is read here again, by our own rules. */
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
    .filter((s) => /^https?:\/\//i.test(s.url))
    .slice(0, 4)
    .map((s) => ({ kind: 'web', what: s.title, url: s.url, at: b.at }))
  return {
    say: b.say,
    ...(b.more?.length ? { more: b.more.slice(0, 4) } : {}),
    from: from.length ? from : b.known ? [{ kind: 'net', at: b.at }] : [{ kind: 'none' }],
    acts,
    sure: b.known,
  }
}
/** A picture read by the server, with the lines this phone has read itself. */
export const pictureOf = (b: OnlineAnswer, text: string[]): Picture | null => (b.picture ? { ...b.picture, text } : null)
export const clockOf = (at: number) => `${istTime(at)}${istDate(at) === istDate(now()) ? '' : `, ${prettyDate(istDate(at))}`}`
