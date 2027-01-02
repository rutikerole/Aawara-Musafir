import { STATES } from '../atlas/states'
import { nearest, townAt } from '../companion/map/town'
import type { Trip } from '../companion/store'
import { addDays, istDate, istTime, istToMs, prettyDate, tripDay } from '../core/clock'
import { dayWord, type Glance, glance, rideDues } from '../core/glance'
import { type Moment, nightAt, type PlanDay, whereAt } from '../core/planner'
import { isOff } from '../core/rough'
import { dueList } from '../core/todo'
import type { Claim, EmergencyNumber, Rule, Source, StateCode, TripDay, TripPack, Trouble } from '../core/types'
import data from '../data/help.json'
import { km, TOWNS, type Town } from '../journey/atlas'
import { hits } from '../journey/names'
import { sunAt } from '../world/sun'
import { type Heard, type Names, nameKey, type Place } from './hear'
import type { Act, Answer, From } from './types'

/** What is known on this phone, and how sure it is. Nothing here reads a question, and nothing here makes anything up. */
export type AskTrip = Pick<
  Trip,
  | 'pack'
  | 'ops'
  | 'plan'
  | 'line'
  | 'now'
  | 'today'
  | 'dayNo'
  | 'day'
  | 'focus'
  | 'done'
  | 'tickets'
  | 'bookings'
  | 'body'
  | 'money'
  | 'beds'
  | 'phase'
>
/** One question, heard, and everything the answer may look at. */
export interface Ask {
  t: AskTrip
  h: Heard
  /** Where the phone is, if he allows it. */
  here?: { lat: number; lng: number }
  /** What he has ticked off in his lists. Without it, a thing he has done may still stand in the answer. */
  checks?: ReadonlySet<string>
  /** The papers that hold a number or a picture, by their label on the page of his papers. */
  papers?: ReadonlySet<string>
  /** What a second listener thinks he asks: topics of answer.ts, 2 for as sure as one clear word. */
  guesses?: readonly { id: string; n: number }[]
  /** A journey he made himself: nobody has looked up a train, an hour or a price. */
  own: boolean
  /** The day he asks about, if he named one. */
  date?: string
}

export const NTES = 'https://enquiry.indianrail.gov.in/mntes/'
export const IRCTC = 'https://www.irctc.co.in/'
const HELP = data as unknown as {
  troubles: Trouble[]
  emergency: EmergencyNumber[]
  railRules: Rule[]
  flightRules: Rule[]
  sources: Source[]
}
export const rules = [...HELP.railRules, ...HELP.flightRules]
export const troubleOf = (id: string) => HELP.troubles.find((t) => t.id === id) as Trouble
/** The numbers for a state, the local one first. Only what stands in the saved list. */
export const numbersFor = (code: StateCode | undefined, about: RegExp) =>
  HELP.emergency
    .filter((e) => e.number && (e.scope === 'national' || e.scope === code) && about.test(e.label))
    .sort((a, b) => Number(a.scope === 'national') - Number(b.scope === 'national'))
export const isSaved = (number: string) => HELP.emergency.some((e) => e.number === number)

// ---------- words ----------
/** "30 Dec" */
export const short = (date: string) => prettyDate(date).slice(4)
export const cap = (s: string) => (s[0] ?? '').toUpperCase() + s.slice(1)
/** "14:00 today", "06:10 tomorrow", "14:00 on Wed 6 Jan" */
export const clock = (ms: number, now: number) => `${istTime(ms)} ${onDay(istDate(ms), istDate(now))}`
export const onDay = (date: string, today: string) => {
  const w = dayWord(date, today)
  return /^[A-Z]/.test(w) ? `on ${w}` : w
}
/** As much of a long text as fits on a small screen, and never half a sentence. */
export function brief(text: string, room = 170): string {
  const all = text.trim().match(/[^.!?]+(?:[.!?]+(?=\s|$)|\.(?=\S)|$)/g) ?? [text]
  const whole: string[] = []
  // "5.30" and "a.m." are no ends of a sentence.
  for (const s of all) {
    const last = whole.at(-1)
    if (last !== undefined && !/[.!?]\s*$/.test(last)) whole[whole.length - 1] = last + s
    else whole.push(s)
  }
  let out = ''
  for (const s of whole) {
    if (out && out.length + s.length > room) break
    out += s
  }
  return out.trim()
}
export const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
export const stateName = (c: StateCode) => STATES[c].name
const calm = (s: string) =>
  s
    .replace(/\s*[—]\s*|\s+–\s+/g, ', ')
    .replace(/!+/g, '.')
    .replace(/\s+/g, ' ')
    .trim()

export type Button = { label: string; act: Act }
export const open = (label: string, to: string): Button => ({ label, act: { do: 'open', to } })
export const call = (label: string, number: string): Button => ({ label, act: { do: 'call', number } })
export const web = (label: string, url: string): Button => ({ label, act: { do: 'web', url } })
export const online: Button = { label: 'Look it up online', act: { do: 'online' } }
export const way = (p: { name: string; lat?: number | null; lng?: number | null }, label = 'Show the way'): Button => ({
  label,
  act: { do: 'way', ...(p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : {}), words: p.name },
})
export const phone = (what: string): From => ({ kind: 'phone', what })

interface Rest {
  more?: (string | false | undefined | null)[]
  from?: From | From[]
  acts?: (Button | false | undefined | null)[]
  sure?: boolean
}
/** Every answer goes through here: at most four lines, at most three buttons, no button twice. */
export function reply(say: string, { more = [], from = phone('your plan'), acts = [], sure = true }: Rest = {}): Answer {
  const lines = more.filter((x): x is string => Boolean(x)).map(calm)
  const seen = new Set<string>()
  const buttons = acts
    .filter((x): x is Button => Boolean(x))
    .filter((x) => {
      const k = JSON.stringify(x.act)
      return !seen.has(k) && Boolean(seen.add(k))
    })
  return {
    say: calm(say),
    ...(lines.length ? { more: [...new Set(lines)].slice(0, 4) } : {}),
    from: [from].flat(),
    acts: buttons.slice(0, 3),
    sure,
  }
}

/** How sure a saved fact is: when it was checked, by how many, and what to do if nobody has. */
export function trust(c: Partial<Claim>, sources: Source[], what: string): { from: From; sure: boolean; note?: string } {
  const on = c.sourceIds?.flatMap((id) => sources.find((s) => s.id === id)?.checkedOn ?? [])[0]
  const loose = c.confidence === 'unverified'
  return {
    from: phone(
      `${what}${on ? `, checked on ${short(on)}` : ''}${c.confidence === 'single' ? ', only one source' : loose ? ', not confirmed' : ''}`,
    ),
    sure: !loose,
    ...(loose ? { note: `Nobody has confirmed this. ${c.howToCheck ?? 'Ask there before you count on it.'}` } : {}),
  }
}
export const ruleTrust = (r: Rule, pack?: TripPack) => trust(r, [...HELP.sources, ...(pack?.sources ?? [])], 'the rules')

// ---------- names and places ----------
const bare = (s: string) => s.replace(/\s*\([^)]*\)/g, '').trim()
/** A town as the app knows it, near this point. */
export function townNear(p: { lat?: number | null; lng?: number | null }, room = 40): Town | undefined {
  const { lat, lng } = p
  if (lat == null || lng == null) return undefined
  let best: { t: Town; d: number } | undefined
  for (const t of TOWNS) {
    if (Math.abs(t.lat - lat) > 1) continue
    const d = km(t, { lat, lng })
    if (d <= room && (!best || d < best.d)) best = { t, d }
  }
  return best?.t
}
const named = new WeakMap<TripPack, Names>()
/** What this plan calls its towns. A name with two halves, "Old town / New town", can be asked for by either. */
export function namesOf(pack: TripPack): Names {
  const had = named.get(pack)
  if (had) return had
  const out: Names = []
  const put = (name: string, p: { lat?: number | null; lng?: number | null }, code?: StateCode) => {
    for (const part of [name, bare(name), ...bare(name).split(/\s*\/\s*/)]) {
      const key = nameKey(part)
      if (key.length > 2 && !/ to |^on the |^night |train|\bbus\b/.test(` ${key} `.trimEnd()) && !out.some((x) => x.key === key))
        out.push({ key, place: { name: bare(part), lat: p.lat, lng: p.lng, ...(code ? { code } : {}) } })
    }
  }
  for (const d of pack.days) {
    const t = hits(d.base)[0]?.town
    put(d.base, d.stay ?? t ?? {}, d.states.at(-1))
  }
  for (const l of pack.legs) {
    put(l.to, l.primary.onward?.to ?? l.primary.to, l.states.at(-1))
    put(l.from, l.primary.from)
  }
  named.set(pack, out)
  return out
}
/** The same place: by its point if both have one, else by its name. */
export const same = (
  a: Partial<Place> & { name?: string },
  b: { name?: string; lat?: number | null; lng?: number | null } | null | undefined,
) =>
  a.lat != null && a.lng != null && b?.lat != null && b.lng != null
    ? km({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) <= 40
    : Boolean(a.name && b?.name && nameKey(bare(b.name)).includes(nameKey(a.name)))
const mapped = new WeakMap<TripPack, { towns: string[]; from: string }>()
/** The towns of this plan as the map knows them, and the one he set off from. Worked out once: it looks at every town of India for every day. */
export function townsOf(pack: TripPack): { towns: string[]; from: string } {
  const had = mapped.get(pack)
  if (had) return had
  const at = (name: string, p?: { lat?: number | null; lng?: number | null } | null) =>
    hits(name).find((h) => h.town)?.town ?? (p ? townNear(p, 25) : undefined)
  const first = pack.legs[0]
  const from = first ? (at(first.from, first.primary.from)?.name ?? '') : ''
  // A town he only changes in, or sees between two nights on the road, is a town of the plan too: he can want to stay there.
  const towns = pack.days.flatMap((d) => [
    ...pack.legs.filter((l) => l.day === d.day).flatMap((l) => at(l.to, l.primary.to)?.name ?? []),
    ...(at(d.base, d.stay)?.name ? [at(d.base, d.stay)?.name as string] : []),
  ])
  const out = { towns: [...new Set(towns)].filter((n) => n !== from), from }
  mapped.set(pack, out)
  return out
}

type Page = Extract<PlanDay, { type: 'trip' }>
export const pages = (t: AskTrip): Page[] => t.plan.days.flatMap((d) => (d.type === 'trip' ? [d] : []))
export const pageOn = (t: AskTrip, date: string): PlanDay | undefined => t.plan.days.find((d) => d.date === date)
export const srcOn = (t: AskTrip, date: string): TripDay | undefined => {
  const d = pageOn(t, date)
  return d?.type === 'trip' ? d.src : undefined
}
/** The days that belong to a place or a state: where he sleeps there, comes through it, or sees something in it. */
export function daysIn(t: AskTrip, p: Place): Page[] {
  return pages(t).filter((d) =>
    p.whole
      ? d.src.states.includes(p.code as StateCode)
      : same(p, { name: d.src.base, lat: d.src.stay?.lat, lng: d.src.stay?.lng }) ||
        nameKey(bare(d.src.base)).includes(nameKey(p.name)) ||
        d.src.timeline.some((x) => x.kind !== 'move' && !x.anywhere && !x.ride && (x.lat != null ? same(p, x) && p.lat != null : false)),
  )
}
interface Spot {
  name: string
  lat?: number | null
  lng?: number | null
  riding?: Moment
  start?: boolean
}
/** Where he is, or will be, at an hour. In a journey of his own only the town of the day is known. */
export function spotAt(a: Pick<Ask, 't' | 'own'>, at: number): Spot | undefined {
  const { t } = a
  if (a.own) {
    const src = srcOn(t, istDate(at))
    if (!src) return undefined
    // On a day with a ride he is where it starts until it is over, and from then on where it goes.
    const rides = t.bookings.filter((b) => b.date === src.date && !b.wrongDay)
    const off = rides.findLast((b) => isOff(b, at))
    const still = rides.find((b) => !isOff(b, at))
    const name = off?.leg.to ?? (still && !same({ name: src.base }, { name: still.leg.to }) ? still.leg.from : src.base)
    const town = hits(name)[0]?.town ?? undefined
    return { name, lat: town?.lat, lng: town?.lng }
  }
  const w = whereAt(t.line, at, t.done)
  if (w.riding) {
    const o = w.riding.option
    return { name: w.riding.leg?.to ?? '', lat: o?.to.lat, lng: o?.to.lng, riding: w.riding }
  }
  return w.spot && { ...w.spot, name: w.spot.name, ...(w.start ? { start: true } : {}) }
}
export const dayNo = (t: AskTrip, date: string) => tripDay(istToMs(date, '12:00'), t.pack.startDate)

// ---------- the three lines of the first screen ----------
/** What the first screen says now. The answer and the screen must never differ, so both ask the same function. */
export function screen(a: Ask): Glance {
  const { t } = a
  const checks = a.checks ?? new Set<string>()
  const dues = rideDues({
    ...t,
    dues: dueList(t.pack, t.plan, t.now, { checks, tickets: t.tickets, beds: new Set(t.beds.keys()) }),
    checks,
  })
  return glance({ ...t, night: nightAt(t.pack, t.plan, t.line, t.now, t.done), dues })
}

// ---------- sun and streets ----------
/** The first and the last minute of the day at a place. Hills and houses hide the sun for longer, and nobody here knows them. */
export function sunTimes(date: string, lat: number, lng: number): { rise: number; set: number } {
  const noon = istToMs(date, '12:00')
  const up = (ms: number) => sunAt(ms, lat, lng).alt > -0.833
  const edge = (dark: number, light: number) => {
    let [lo, hi] = [dark, light]
    while (hi - lo > 30_000 || lo - hi > 30_000) {
      const mid = (lo + hi) / 2
      if (up(mid)) hi = mid
      else lo = mid
    }
    return Math.round(hi / 60_000) * 60_000
  }
  return { rise: edge(noon - 11 * 3600_000, noon), set: edge(noon + 11 * 3600_000, noon) }
}
/** The nearest one on the saved street map: how far as the crow flies, and what it is called. */
export function nearby(pack: TripPack, from: { lat: number; lng: number }, kind: string) {
  const town = townAt(pack.streets, [from.lat, from.lng])
  const hit = town && nearest(town, kind, [from.lat, from.lng])
  return { town: Boolean(town), hit: hit && hit.metres < 20_000 ? hit : undefined }
}
export const farSay = (metres: number) =>
  metres < 950 ? `${Math.max(50, Math.round(metres / 50) * 50)} m` : `${(metres / 1000).toFixed(1)} km`
/** The night that belongs to a date begins on that evening. */
export const nightOf = (date: string) => istToMs(date, '20:00')
export const isPast = (date: string, today: string) => date < today
export const after = (date: string, n = 1) => addDays(date, n)
