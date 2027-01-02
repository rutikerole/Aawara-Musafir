import { useMemo } from 'react'
import { STATES } from '../atlas/states'
import { packMark, type Step, setOps, useLive, useTrip } from '../companion/store'
import type { BookingView } from '../core/bookings'
import { carry, ontoRoad, type Saved } from '../core/carry'
import { addDays, dowOf, istDate, istTime, prettyDate } from '../core/clock'
import { db, Said, type TicketRow } from '../core/db'
import { readSaved, rehearse, savePack } from '../core/pack'
import {
  arrival,
  buildPlan,
  isBerth,
  leaves,
  type Moment,
  moments,
  optionOf,
  type Plan,
  type PlanOp,
  plainName,
  problemsIn,
  runsOn,
  setOption,
  settle,
  wrote,
} from '../core/planner'
import { backSay, backTo, begun } from '../core/steps'
import { mergeTickets } from '../core/tickets'
import type { Leg, LegOption, TripPack } from '../core/types'
import { km } from './atlas'
import type { Booked } from './change'
import type { Desk, Look } from './desk'
import { putDown } from './journeys'
import { forget, type PastRow, remember, small, takenBack, unpack, usePast } from './past'
import { type Change, compare, type Knot, pull, type Thread, toldOf } from './route'
import { type Chain, chainOf, type Sewn, sew, sleepsAt, stillGood, type TripNow, threadOfTrip } from './trip'

type Beds = Saved['beds']
/** The big trip in the history. */
export const TRIP = 'trip'
/** What lies in the history before a change: the trip file and all that hangs on its numbers. */
export interface Kept {
  pack: TripPack
  saved: Pick<Saved, 'ops' | 'opsPast' | 'checks' | 'beds'>
  /** The plan operations right after the change. What is not among them, he has added since. */
  after: PlanOp[]
  /** When the change was made. What he ticked before it is in `saved` already. */
  at: number
}

/** What he has booked, and between which places it ties the thread. A ticket for another day than the plan ties nothing. */
export function knotsOf(
  c: Chain,
  pack: TripPack,
  bookings: BookingView[],
  beds: ReadonlyMap<number, Beds[string] & { until?: string }>,
  /** Nights before this day are slept. */
  today = '',
): { knots: Knot[]; booked: Booked[] } {
  const knots: Knot[] = []
  const booked: Booked[] = []
  for (const b of bookings) {
    if ((b.status !== 'booked' && b.status !== 'waitlisted') || b.wrongDay) continue
    const i = c.ways.findIndex((w) => w.legs.some((x) => x.leg?.id === b.leg.id))
    const to = c.parts[i]
    if (!to || to.halt.when !== 'next') continue
    const from = c.parts[i - 1]
    const id = b.ticket?.id ?? b.leg.id
    const title = `${plainName(b.option)}, ${b.leg.from} to ${b.leg.to}`
    const wait = b.status === 'waitlisted' ? { wait: true } : {}
    booked.push({ id, title, from: b.leg.from, to: b.leg.to, date: b.date, ...wait })
    knots.push({
      id,
      say: title,
      from: from?.halt.key ?? '',
      to: to.halt.key,
      date: from?.halt.dep ?? c.start,
      on: b.date,
      ...(from ? { good: stillGood(c, from.halt.key, b.leg.id) } : {}),
    })
  }
  const nights: (Booked & { key: string })[] = []
  for (const [n, b] of [...beds].sort((x, y) => x[0] - y[0])) {
    const date = b.date ?? addDays(pack.startDate, n - 1)
    const h = sleepsAt(c, date)
    if (!h || h.home || h.when === 'past' || !b.name || date < today) continue
    // The page this room was booked for is out of the plan, and that night he is somewhere else. It is not a room in that town.
    const own = pack.days.find((d) => d.day === n)
    if (own?.stay?.lat != null && own.stay.lng != null && !isBerth(own) && km({ lat: own.stay.lat, lng: own.stay.lng }, h) > 60) continue
    const until = b.until && b.until > date ? b.until : date
    const last = nights.at(-1)
    if (last && last.key === h.key && last.title === b.name && last.until && addDays(last.until, 1) === date) last.until = until
    else nights.push({ id: `bed-${date}`, title: b.name, from: h.town, date, until, key: h.key })
  }
  for (const { key, ...b } of nights) {
    booked.push(b)
    knots.push({ id: b.id, say: b.title, from: key, date: b.date, ...(b.until ? { until: b.until } : {}) })
  }
  return { knots, booked }
}

/** He goes at once, and not on the day that is written. */
const leavesNow = (changes: Change[]) => changes.some((x) => x.do === 'leave' && !x.when)
export interface TripLook {
  laid: Look['laid']
  moves: Look['moves']
  check: string[]
  told: string[]
  rides: string[]
  other?: Record<string, string>
  sewn?: Sewn
}
/** A change to the big trip, worked out to the last page. Nothing is written. */
export function previewTrip(
  t: TripNow,
  c: Chain,
  th: Thread,
  changes: Change[],
  booked: Booked[],
  released: ReadonlySet<string>,
  tickets: Saved['tickets'],
  stamp: string,
): TripLook {
  const one = lookOnce(t, c, th, changes, booked, released, tickets, stamp)
  if (!one.swap?.size) return one.look
  // Some rides give way to others that are there at another hour. The days after them are laid once more, from that hour.
  const then = { ...t, swap: one.swap }
  const two = lookOnce(then, c, threadOfTrip(then, c, th.knots), changes, booked, released, tickets, stamp).look
  // He asked for one day more, and another bus must not make two of it.
  const last = (x: TripLook) => x.laid.halts.at(-1)?.arr ?? ''
  return two.laid.cannot || last(two) > last(one.look) ? one.look : two
}
function lookOnce(
  t: TripNow,
  c: Chain,
  th: Thread,
  changes: Change[],
  booked: Booked[],
  released: ReadonlySet<string>,
  tickets: Saved['tickets'],
  stamp: string,
): { look: TripLook; swap?: Map<string, { option: number; date: string }> } {
  const laid = pull(th, changes, released)
  const moves = compare(th, laid)
  const no = (say: string) => ({ look: { laid: { ...laid, cannot: say }, moves, check: [], told: [], rides: [] } })
  if (laid.cannot) return { look: { laid, moves, check: [], told: [], rides: [] } }
  /** Trains found for another day, for the second look. */
  const swap = new Map<string, { option: number; date: string }>()
  const leaving = leavesNow(changes)
  if (leaving) {
    const i = laid.halts.findIndex((h) => h.when === 'here')
    const [here, next] = [laid.halts[i], laid.halts[i + 1]]
    const way = next && c.ways[c.parts.findIndex((p) => p.halt.key === next.key)]
    const first = way?.legs[0]
    const was = c.parts.find((p) => p.halt.key === here?.key)?.halt
    if (
      here &&
      was &&
      next &&
      first &&
      was.dep === here.dep &&
      istDate(first.at) > t.today &&
      laid.halts[i + 1]?.key === c.parts[i + 1]?.halt.key
    )
      return no(`You leave ${here.town} tomorrow already, and I know of nothing that goes sooner.`)
  }
  const why = changes.findLast((x) => x.do === 'stay' && x.why)
  let sewn: Sewn
  let plan: Plan
  let line: Moment[]
  const open = (pack: TripPack, ops: PlanOp[]) => {
    const p = buildPlan(pack, ops)
    return { p, l: moments(pack, p, { now: t.now, done: new Set<string>() }) }
  }
  const rides: string[] = []
  const other: Record<string, string> = {}
  try {
    sewn = sew(t, c, th, laid, { stamp, leaving, why: why?.do === 'stay' ? why.why : undefined })
    ;({ p: plan, l: line } = open(sewn.pack, sewn.ops))
    const held = new Set(
      tickets.filter((x) => (x.status === 'booked' || x.status === 'waitlisted') && !released.has(x.id)).map((x) => x.legId),
    )
    const stuck = (l: Moment[]) => l.filter((m) => m.cannot && m.cannot.why !== 'unsure').length
    const gives = (leg: Leg, old: LegOption, to: LegOption, date: string) => {
      const on = c.ways.findIndex((w) => w.legs.some((l) => l.leg?.id === leg.id))
      const key = c.parts[on]?.halt.key
      if (key) other[key] = `${plainName(to)}${to.dep ? `, ${to.dep}` : ''}`
      rides.push(
        `${prettyDate(date)}, ${leg.from} to ${leg.to}: ${plainName(to)}${to.dep ? `, ${to.dep}` : ''}. ${plainName(old)} does not go on ${DAYS[dowOf(date)] ?? 'that day'}.`,
      )
    }
    // Those of the first look are in the plan already.
    for (const [id, x] of t.swap ?? []) {
      const leg = sewn.pack.legs.find((l) => l.id === id)
      const to = leg && [leg.primary, ...leg.planB][x.option]
      if (leg && to && leg.date === x.date && plan.options[id] === x.option) gives(leg, optionOf(leg, t.plan), to, x.date)
    }
    // A ride that does not go on its new day gives way to one that does, if somebody has looked that up too.
    for (const x of problemsIn(sewn.pack, plan, [], t.now)) {
      if (!x.fix || x.fix.look || !x.legId || held.has(x.legId) || x.date < t.today) continue
      const leg = sewn.pack.legs.find((l) => l.id === x.legId)
      if (!leg?.was) continue
      const old = optionOf(leg, plan)
      const to = [leg.primary, ...leg.planB][x.fix.option]
      if (!to || to.full) continue
      const ops = setOption(sewn.ops, leg.id, x.fix.option)
      const then = open(sewn.pack, ops)
      if (stuck(then.l) > stuck(line)) continue
      sewn = { ...sewn, ops }
      plan = then.p
      line = then.l
      const [was, is] = [arrival(old, leg.date), arrival(to, leg.date)]
      // There a day later: then the days stay as they are, and he has less of the next one.
      if (was && is && was !== is && istDate(was) === istDate(is)) swap.set(leg.id, { option: x.fix.option, date: leg.date })
      gives(leg, old, to, x.date)
    }
    for (const x of sewn.later) {
      other[x.key] ??= `${x.now}${x.dep ? `, ${x.dep}` : ''}`
      rides.push(`${prettyDate(x.date)}, ${x.from} to ${x.to}: ${x.now}${x.dep ? `, ${x.dep}` : ''}. ${x.was} has left when you come.`)
    }
    rehearse(sewn.pack, { ops: sewn.ops, tickets: [] })
  } catch {
    return no('I cannot work this one out. Your plan stays as it is. Try it in smaller steps.')
  }
  // A state he only passes is lost like one he does not come to. It is the count of every other page.
  moves.lost = t.plan.states.filter((s) => !plan.states.includes(s))
  moves.gained = plan.states.filter((s) => !t.plan.states.includes(s))
  const before = new Set(problemsIn(t.pack, t.plan, [], t.now).map((x) => x.text))
  const fresh = problemsIn(sewn.pack, plan, [], t.now).filter((x) => x.date >= t.today && !before.has(x.text))
  const missed = (l: Moment[]) =>
    l.flatMap((m) => (m.cannot && m.leg && m.cannot.why !== 'unsure' && m.start >= t.now ? [`${m.leg.from} to ${m.leg.to}`] : []))
  const were = new Set(missed(t.line))
  const check: string[] = []
  for (const b of booked) if (released.has(b.id)) check.push(`Cancel ${b.title}, ${prettyDate(b.date)}. The app cannot do that for you.`)
  for (const x of fresh) if (!x.soft) check.push(`${prettyDate(x.date)}: ${x.text}`)
  for (const x of missed(line))
    if (!were.has(x) && !check.some((y) => y.includes(x)))
      check.push(`${x}: you get there too late for it as it stands. Look for a later one.`)
  for (const r of sewn.rides)
    check.push(
      r.known
        ? `${r.from} to ${r.to}, ${prettyDate(r.date)}: I looked this ride up for ${prettyDate(r.seen as string)}. Check it for the new day.`
        : `${r.from} to ${r.to}, ${prettyDate(r.date)}: nobody has looked up this ride. Find one before you count on it.`,
    )
  const gained = moves.gained.filter(
    (s) => sewn.pack.permits.some((p) => p.state === s && p.needed) && !check.some((x) => x.includes(STATES[s].name)),
  )
  for (const s of gained) check.push(`${STATES[s].name}: you need a permit before you go in.`)
  const loose = sewn.pack.legs.filter(
    (l) => l.was && l.date >= t.today && l.was !== l.date && runsOn(optionOf(l, plan).runs, l.date) === null && !l.cutId,
  )
  const open1 = loose.filter(
    (l) => plan.days.some((d) => d.type === 'trip' && d.src.timeline.some((x) => x.legId === l.id)) && wrote(l) !== l.date,
  )
  if (open1.length)
    check.push(
      `${open1.length === 1 ? `${open1[0]?.from} to ${open1[0]?.to}` : `${open1.length} rides`} on other dates: I do not know if ${open1.length === 1 ? 'it runs' : 'they run'} that day. ${open1.length === 1 ? 'Look it up.' : 'Look each one up before you buy.'}`,
    )
  // What costs a state is read first.
  check.unshift(...fresh.filter((x) => x.soft && / will not count /.test(x.text)).map((x) => x.text))
  for (const x of fresh) if (x.soft && !check.includes(x.text)) check.push(x.text)
  const look: TripLook = {
    laid,
    moves,
    check,
    rides,
    other,
    told: [
      ...(laid.earliest ? [`Sooner is not possible. The first day you can be done is ${prettyDate(laid.earliest)}.`] : []),
      ...laid.dropped.map((h) => `${h.town} had to go, so that the last day fits.`),
      ...toldOf(laid),
      ...(sewn.missed.length ? [`No time any more for ${sewn.missed.join(', ')}.`] : []),
    ],
    sewn,
  }
  return { look, ...(t.swap ? {} : { swap }) }
}
const DAYS: Record<string, string> = {
  Mon: 'Mondays',
  Tue: 'Tuesdays',
  Wed: 'Wednesdays',
  Thu: 'Thursdays',
  Fri: 'Fridays',
  Sat: 'Saturdays',
  Sun: 'Sundays',
}

/** Ticks, tickets and hotels on the new pages. `carry` finds the rest; what was sewn knows its place to the line. */
export function moveSaved(c: Saved & { news: string[] }, mine: Saved, old: TripPack, s: Sewn) {
  const has = new Set(s.pack.legs.map((l) => l.id))
  const kept = mine.tickets.filter((t) => t.legId && has.has(t.legId))
  // The rides of a shortcut he does not take are in the file, and no road of his. A ticket for the same way belongs to none of them.
  const road = { ...s.pack, legs: s.pack.legs.filter((l) => !l.cutId) }
  const other = carry(old, road, { ...mine, ops: [], opsPast: [], checks: [], tickets: mine.tickets.filter((t) => !kept.includes(t)) })
  const date = new Map(s.pack.legs.map((l) => [l.id, l.date]))
  const was = new Map(old.legs.map((l) => [l.id, l.date]))
  // A ride after midnight leaves on the day after its page.
  const goes = (t: TicketRow, page: string) => {
    const l = s.pack.legs.find((x) => x.id === t.legId)
    const way = l && [l.primary, ...l.planB][t.option]
    return way ? leaves(way, page) : page
  }
  const news = kept.flatMap((t) => {
    const [a, b] = [was.get(t.legId as string), date.get(t.legId as string)]
    // Only news if the ticket itself is for another day than the one he travels on now.
    if (!a || !b || a === b || t.date === goes(t, b) || (t.status !== 'booked' && t.status !== 'waitlisted')) return []
    return [`Your ticket ${t.title} is for ${prettyDate(t.date)}. The plan makes this journey on ${prettyDate(goes(t, b))} now.`]
  })
  c.tickets = [...kept, ...other.tickets.filter((t) => !kept.some((k) => k.id === t.id))]
  c.beds = other.beds
  const over = Object.entries(mine.beds).filter(([n, b]) => (b.date ?? old.days.find((d) => d.day === Number(n))?.date ?? '') < s.today)
  const slept = (x: string) => x.startsWith('Your hotel ') && over.some(([, b]) => b.name && x.includes(b.name))
  c.news = [...news, ...other.news.filter((x) => !slept(x))]
  c.ops = s.ops
  c.opsPast = []
  c.checks = mine.checks.flatMap((x) => {
    const step = x.id.match(/^((?:play\.)?do\.)(\d+c?\.\d+)(\..+)?$/)
    if (step) {
      const to = s.keys.get(step[2] as string)
      return to ? [{ ...x, id: `${step[1]}${to}${step[3] ?? ''}` }] : []
    }
    const leave = x.id.match(/^((?:play\.)?leave\.)(\d+)\.(\d+)$/)
    if (leave) {
      const day = s.days.get(Number(leave[2]))
      const say = old.days.find((d) => d.day === Number(leave[2]))?.beforeLeaving?.[Number(leave[3])]
      const i = say ? (s.pack.days.find((d) => d.day === day)?.beforeLeaving?.indexOf(say) ?? -1) : -1
      return i < 0 ? [] : [{ ...x, id: `${leave[1]}${day}.${i}` }]
    }
    const night = x.id.match(/^((?:play\.)?todo\..+\.d)(\d+)$/)
    if (night) {
      const bed = old.days.find((d) => d.day === Number(night[2]))?.stay
      const day = bed && s.pack.days.find((d) => d.stay === bed)?.day
      return day ? [{ ...x, id: `${night[1]}${day}` }] : []
    }
    return [x]
  })
}

/** The same line in another version of the plan: by the ride, or by its words and the day it was written for. */
export function linesIn(from: TripPack, to: TripPack): Map<string, string> {
  const all = to.days.flatMap((d) => d.timeline.map((x, i) => ({ d, x, key: `${d.day}.${i}` })))
  const used = new Set<string>()
  const out = new Map<string, string>()
  const far = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b))
  for (const d of from.days)
    d.timeline.forEach((x, i) => {
      const hit = all
        .filter((y) => !used.has(y.key) && (x.legId ? y.x.legId === x.legId : !y.x.legId && y.x.text === x.text))
        .sort((a, b) => far(wrote(a.d), wrote(d)) - far(wrote(b.d), wrote(d)))[0]
      if (!hit) return
      used.add(hit.key)
      out.set(`${d.day}.${i}`, hit.key)
    })
  return out
}
/** The rides he has begun since then, if they are others than the old plan had. Then there is no way back to it. */
export function wentOn(was: { pack: TripPack; ops: PlanOp[] }, now: { pack: TripPack; line: Moment[] }, at: number): boolean {
  const plan = buildPlan(was.pack, was.ops)
  const begun = (l: Moment[]) =>
    l
      .filter((m) => m.leg && m.start <= at && !m.cannot)
      .map((m) => `${m.leg?.id}@${m.date}`)
      .sort()
      .join()
  return begun(moments(was.pack, plan, { now: at, done: new Set() })) !== begun(now.line)
}

/** Puts the trip back to how it was before a change. What he saved since then comes along. */
export async function tripBack(k: Kept, now: TripPack, d = db, done: ReadonlySet<string> = new Set()) {
  const lines = linesIn(now, k.pack)
  await savePack(
    { ...k.pack },
    d,
    (c, mine) => {
      const legs = new Set(k.pack.legs.map((l) => l.id))
      c.ops = backTo(k.saved.ops, mine.ops, done, legs)
      c.opsPast = k.saved.opsPast
      const kept = mine.tickets.filter((t) => t.legId && legs.has(t.legId))
      const other = carry(now, k.pack, {
        ...mine,
        ops: [],
        opsPast: [],
        checks: [],
        tickets: mine.tickets.filter((t) => !kept.includes(t)),
      })
      // A ride of a shortcut is in every trip file, also when the shortcut is taken back. The ticket goes back to the ride on the road.
      const back = new Map<string, TicketRow>()
      for (const t of [...kept, ...other.tickets.filter((t) => !kept.some((x) => x.id === t.id))].map((t) => ontoRoad(k.pack, c.ops, t))) {
        const there = back.get(t.id)
        back.set(t.id, there ? mergeTickets(there, t) : t)
      }
      c.tickets = [...back.values()]
      c.beds = { ...k.saved.beds, ...other.beds }
      c.news = other.news.filter((x) => !Object.values(c.beds).some((b) => b.name && x.includes(b.name)))
      const checks = new Map(k.saved.checks.map((x) => [x.id, x]))
      for (const x of mine.checks) {
        const step = x.id.match(/^((?:play\.)?do\.)(\d+c?\.\d+)(\..+)?$/)
        if (x.at <= k.at) continue
        if (!step) {
          if (!/^(play\.)?(leave\.|todo\..+\.d)\d+/.test(x.id)) checks.set(x.id, x)
          continue
        }
        const to = lines.get(step[2] as string)
        if (to) checks.set(`${step[1]}${to}${step[3] ?? ''}`, { ...x, id: `${step[1]}${to}${step[3] ?? ''}` })
      }
      c.checks = [...checks.values()]
    },
    true,
  )
}

/** Why there is no way back to an old plan, or nothing if there is one. */
export function noWayBack(was: { pack: TripPack; ops: PlanOp[] }, now: { pack: TripPack; line: Moment[] }, at: number): string {
  if (!wentOn(was, now, at)) return ''
  const mine = new Set(now.line.filter((m) => m.leg && m.start <= at && !m.cannot).map((m) => `${m.leg?.id}@${m.date}`))
  const old = moments(was.pack, buildPlan(was.pack, was.ops), { now: at, done: new Set() }).filter(
    (m) => m.leg && m.start <= at && !m.cannot,
  )
  const gone = old.find((m) => !mine.has(`${m.leg?.id}@${m.date}`))
  const same = new Set(old.map((m) => `${m.leg?.id}@${m.date}`))
  // Only the clock is in the way, not the road: then he wants to know which ride he would have to be on.
  if (gone?.leg && [...mine].every((x) => same.has(x)))
    return `By that plan you left for ${gone.leg.to} at ${istTime(gone.start)} on ${prettyDate(istDate(gone.start))}. It is too late for that one. Change the plan from here instead.`
  return 'You have travelled on since then. That plan no longer fits the road behind you.'
}

/** A small step names its trip file instead of holding it: the one of today, or the one the next big change put away. */
async function keptOf(r: PastRow, past: PastRow[], raw: TripPack): Promise<Kept> {
  if (r.journey !== small(TRIP)) return unpack<Kept>(r)
  const { trip, ...k } = await unpack<Step>(r)
  if (trip === packMark(raw)) return { ...k, pack: raw }
  for (const x of past.filter((y) => y.journey === TRIP && (y.id ?? 0) > (r.id ?? 0)).sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    const { pack } = await unpack<Kept>(x)
    if (packMark(pack) === trip) return { ...k, pack }
  }
  throw new Said('The trip file this step belongs to is not on this phone any more. Choose a later one.')
}

/** Back to the plan before a change. A step back from the latest one is an undo; from an older one it is a change like any other. */
export async function backOnTrip(r: PastRow, past: PastRow[], t: { raw: TripPack; pack: TripPack; line: Moment[]; now: number }) {
  const k = await keptOf(r, past, t.raw)
  const mine = await readSaved(db)
  const done = begun(t.line, t.now)
  const ops = backTo(k.saved.ops, mine.ops, done, new Set(k.pack.legs.map((l) => l.id)))
  const no = noWayBack({ pack: k.pack, ops }, { pack: t.pack, line: t.line }, t.now)
  if (no) throw new Said(no)
  // The same trip file: only his choices go back. Tickets, ticks and rooms are not touched at all.
  if (r.journey === small(TRIP) && packMark(k.pack) === packMark(t.raw)) {
    if (!(await setOps(ops, backSay(r)))) throw new Said('This phone could not save it. The plan is as it was.')
    return
  }
  const last = r.id === past.find((x) => !x.undone)?.id
  const id = last
    ? 0
    : await remember(TRIP, backSay(r), {
        pack: t.raw,
        saved: { ops: mine.ops, opsPast: mine.opsPast, checks: mine.checks, beds: mine.beds },
        after: k.saved.ops,
        at: Date.now(),
      } satisfies Kept)
  try {
    // The small steps of an old plan belong to it only if he really undoes his way there.
    await tripBack(last ? k : { ...k, saved: { ...k.saved, opsPast: [] } }, t.raw, db, done)
  } catch (e) {
    if (id) await forget(id)
    throw e
  }
  if (last && r.id) await takenBack(r.id)
}

export function useTripDesk(): Desk {
  const t = useTrip()
  const past = usePast(TRIP)
  const saved = useLive(async () => ((await db.kv.get('pack'))?.v as TripPack | undefined) ?? null)
  const raw = saved ?? t.pack
  return useMemo((): Desk => {
    const pack = settle(raw, t.ops)
    const now: TripNow = { pack, ops: t.ops, plan: buildPlan(pack, t.ops), line: t.line, now: t.now, today: t.today, done: t.done }
    const c = chainOf(now)
    const { knots, booked } = knotsOf(c, pack, t.bookings, t.beds, t.today)
    const thread = threadOfTrip(now, c, knots)
    return {
      id: TRIP,
      title: 'Your trip',
      thread,
      booked,
      past,
      look: (changes, released) => {
        const { sewn, ...p } = previewTrip(now, c, thread, changes, booked, released, t.tickets, new Date().toISOString())
        return {
          ...p,
          save: async (say) => {
            if (!sewn) return
            const mine = await readSaved(db)
            if (JSON.stringify(mine.ops) !== JSON.stringify(t.ops))
              throw new Said('The plan has changed in the meantime. Look at it again.')
            const gone = new Set([...released].filter((x) => x.startsWith('bed-')).map((x) => x.slice(4)))
            const kept: Kept = {
              pack: raw,
              saved: { ops: mine.ops, opsPast: mine.opsPast, checks: mine.checks, beds: mine.beds },
              after: sewn.ops,
              at: Date.now(),
            }
            // First the way back, then the change. Without the first there is no second.
            const id = await putDown(() => remember(TRIP, say, kept))
            try {
              await savePack(
                sewn.pack,
                db,
                (s, m) => {
                  moveSaved(s, m, pack, sewn)
                  // What he let go he has been told to cancel. He need not read it twice.
                  if (gone.size) s.news = s.news.filter((x) => !booked.some((b) => released.has(b.id) && x.includes(b.title)))
                },
                true,
              )
            } catch (e) {
              await forget(id)
              throw e
            }
          },
        }
      },
      back: (r: PastRow) => backOnTrip(r, past, { raw, pack, line: t.line, now: t.now }),
    }
  }, [raw, t.ops, t.line, t.now, t.today, t.done, t.bookings, t.beds, t.tickets, past])
}
