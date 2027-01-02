import { addDays, daysBetween, dowOf, istDate, istTime, istToMs, prettyDate } from './clock'
import { thinIn, thinSay } from './count'
import type { TicketRow } from './db'
import { datesIn, plainTitle, retold, retoldStep, upToDate } from './redate'
import { unseen } from './rough'
import { refill } from './stays'
import { ticketOf } from './tickets'
import type { Cut, FogCancellation, Leg, LegOption, Permit, StateCode, TimelineItem, TripDay, TripPack } from './types'

/** `second`: the train after the change is late, not the first one. */
export type Late = 'start' | 'way' | 'second'
export type PlanOp =
  /** A day went to waiting, sleeping or being ill. It sits before trip day `beforeDay`. */
  | { kind: 'lost'; id: string; beforeDay: number; reason: 'late' | 'rest' | 'ill' }
  /** A researched way to drop days and rejoin the route. */
  | { kind: 'cut'; id: string; cutId: string }
  /** A planned slack day is used up. */
  | { kind: 'swallow'; id: string; day: number }
  /** Travel this leg by plan B instead (0 = first choice again), or `later` days after it was planned. */
  | { kind: 'option'; id: string; legId: string; option: number; later?: number; dep?: string; arr?: string; on?: Second; loose?: boolean }
  /** It runs late. `from` says if it also left late, or only lost time on the way. */
  | { kind: 'delay'; id: string; legId: string; mins: number; from: Late }
  /** He is ill or worn out: from that moment on, this day has no sights any more. */
  | { kind: 'still'; id: string; at: number; ill?: boolean }
  /** He stands at the end of this leg, and came by a way I know nothing about. */
  | { kind: 'there'; id: string; legId: string; at: number }
  /** The railway, airline or bus company has cancelled this one, on that date of the leg. */
  | { kind: 'dead'; id: string; legId: string; option: number; date: string }

/** The second half of a journey with a change, as he takes it now. The days count from the one the first half leaves on. */
export interface Second {
  name: string
  from?: string
  dep: string
  depDay: number
  arr: string
  arrDay: number
}

export type PlanDay =
  | { type: 'trip'; date: string; src: TripDay; movedBy: number }
  | { type: 'free'; date: string; reason: 'late' | 'rest' | 'ill' | 'gap'; afterDay: number }

export interface Plan {
  days: PlanDay[]
  /** The states that count: four hours awake there, and one place seen by daylight. */
  states: StateCode[]
  /** The plan does not go there any more. */
  lost: StateCode[]
  /** The plan still goes there, but not long enough for it to count. */
  short: StateCode[]
  finish: string
  options: Record<string, number>
  /** Days a leg is travelled after its own day, because it was missed. */
  later: Record<string, number>
  delays: Record<string, { mins: number; from: Late }>
  /** Times he typed in from his own ticket, for journeys nobody publishes a time for. */
  times: Record<string, { dep: string; arr?: string; loose?: boolean }>
  /** The second train of a journey, where he took another one than planned. */
  seconds: Record<string, Second>
  /** Legs nobody has to travel any more, because another choice already goes there. */
  covered: ReadonlySet<string>
  /** Legs whose end he reached by a way of his own, and when he said so. */
  there: Readonly<Record<string, number>>
  /** Rides that were cancelled, as he told me. */
  called: ReadonlySet<string>
  /** Moments from which the rest of that day is for lying down. */
  still: number[]
  /** The days on which he said that he is ill. */
  ill: string[]
}

/** The day something was written for. Once he has moved it himself, that is another one than the day it stands on. */
export const wrote = (x: { date: string; was?: string }) => x.was ?? x.date
export const calledKey = (leg: string, option: number, date: string) => `${leg} ${option} ${date}`
/** Two cuts that rewrite or remove the same day cannot both be made. */
const touches = (c: Cut) => [...c.removesDays, ...(c.swap ?? []).map((d) => d.day)]
export const clash = (a: Cut, b: Cut) => touches(a).some((d) => touches(b).includes(d))
const chosenCuts = (pack: TripPack, ops: PlanOp[]) =>
  ops.flatMap((o) => (o.kind === 'cut' ? pack.cuts.filter((c) => c.id === o.cutId) : []))

/** Every state the plan sets foot in, also one where he is too short to count it. Permits and gates ask for this. */
export const entered = (plan: Plan): StateCode[] => [...plan.states, ...plan.short]

/** States that were thin in the plan as it was written. Nobody has lost anything there. */
const thinFirst = new WeakMap<TripPack, StateCode[]>()
/** Every day keeps its own date unless something before it ran over. Days freed by a cut become rest. */
export function buildPlan(pack: TripPack, ops: PlanOp[]): Plan {
  const plan = laidOut(pack, ops)
  // As it was written it was counted by hand. A trip he made himself has no hours and no sights to count with.
  if ((!ops.length && !pack.mine) || !pack.legs.length) return plan
  const through = plan.states
  let thin: StateCode[] | undefined
  // Counting needs every hour of the trip, and most questions are about one ride. So it is done when somebody asks.
  const short = () => {
    if (thin) return thin
    let first = pack.mine ? [] : thinFirst.get(pack)
    if (!first) {
      const own = laidOut(pack, [])
      first = thinIn(moments(pack, own), own.states, abed(own))
      thinFirst.set(pack, first)
    }
    const old = first
    thin = thinIn(moments(pack, plan), through, abed(plan)).filter((s) => !old.includes(s))
    return thin
  }
  return Object.defineProperties(plan, {
    short: { enumerable: true, get: short },
    states: { enumerable: true, get: () => through.filter((s) => !short().includes(s)) },
  })
}
/** The days he lies in bed. */
const abed = (plan: Plan): string[] => [...plan.ill, ...plan.days.flatMap((d) => (d.type === 'free' && d.reason === 'ill' ? [d.date] : []))]
/** Why a state of the plan does not count, where the count stands. Empty when all of them do. */
export function shortSay(plan: Plan, line: Moment[]): string {
  return plan.short
    .map((s) => {
      const into = line.find((m) => m.leg && m.option && !m.cannot && m.leg.states.at(-1) === s && m.leg.states[0] !== s)
      const out = line.find((m) => m.leg && m.option && !m.cannot && m.leg.states[0] === s && m.leg.states.at(-1) !== s)
      const other = (m?: Moment) => {
        const id = m?.leg?.id ?? ''
        return Boolean(m?.delay) || (plan.options[id] ?? 0) > 0 || (plan.later[id] ?? 0) > 0
      }
      // The ride he chose himself is what has changed the count.
      const by = [
        into?.option && other(into) ? `come in by ${plainName(into.option)}${into.delay ? ', late' : ''}` : '',
        out?.option && other(out) ? `leave by ${plainName(out.option)}` : '',
      ].filter(Boolean)
      return `${thinSay(line, s, abed(plan))}${by.length ? ` You ${by.join(' and ')}.` : ''}`
    })
    .join(' ')
}
/** The line of a plan, for whoever asks about the same plan again. */
const drawn = new WeakMap<Plan, { pack: TripPack; line: Moment[] }>()
function laidOut(pack: TripPack, ops: PlanOp[]): Plan {
  const gone = new Set<number>()
  const options: Record<string, number> = {}
  const later: Record<string, number> = {}
  const delays: Plan['delays'] = {}
  const times: Plan['times'] = {}
  const seconds: Plan['seconds'] = {}
  const cuts = chosenCuts(pack, ops)
  for (const c of cuts) for (const d of c.removesDays) gone.add(d)
  const swapped = new Map(cuts.flatMap((c) => (c.swap ?? []).map((d) => [d.day, d] as const)))
  for (const op of ops) {
    if (op.kind === 'swallow') gone.add(op.day)
    if (op.kind === 'option') {
      options[op.legId] = op.option
      later[op.legId] = op.later ?? 0
      if (op.dep) times[op.legId] = { dep: op.dep, arr: op.arr, ...(op.loose ? { loose: true } : {}) }
      else delete times[op.legId]
      if (op.on) seconds[op.legId] = op.on
      else delete seconds[op.legId]
      delete delays[op.legId]
    }
    if (op.kind === 'delay') {
      if (op.mins > 0) delays[op.legId] = { mins: op.mins, from: op.from }
      else delete delays[op.legId]
    }
  }
  const there: Record<string, number> = {}
  for (const op of ops) if (op.kind === 'there') there[op.legId] = op.at
  const covered = new Set(
    Object.entries(options).flatMap(([id, i]) => (i > 0 ? (pack.legs.find((l) => l.id === id)?.planB[i - 1]?.covers ?? []) : [])),
  )
  const days: PlanDay[] = []
  let next = pack.startDate
  let last = 0
  for (const own of [...pack.days].sort((a, b) => a.day - b.day)) {
    const src = swapped.get(own.day) ?? own
    for (const op of ops) {
      if (op.kind === 'lost' && op.beforeDay === src.day) {
        days.push({ type: 'free', date: next, reason: op.reason, afterDay: last })
        next = addDays(next, 1)
      }
    }
    if (gone.has(src.day)) continue
    while (daysBetween(next, src.date) > 0) {
      days.push({ type: 'free', date: next, reason: pack.free?.[next] ?? 'gap', afterDay: last })
      next = addDays(next, 1)
    }
    days.push({ type: 'trip', date: next, src, movedBy: daysBetween(wrote(src), next) })
    next = addDays(next, 1)
    last = src.day
  }
  const states = [...new Set(days.flatMap((d) => (d.type === 'trip' ? d.src.states : [])))]
  const all = new Set([...pack.days.flatMap((d) => d.states), ...(pack.gone ?? [])])
  // A cut can name a state that another day only brushes past; trust the cut. A train that rides past a state by night loses it too.
  const passed = Object.entries(options).flatMap(([id, i]) =>
    i > 0 ? (pack.legs.find((l) => l.id === id)?.planB[i - 1]?.loses ?? []) : [],
  )
  const named = new Set([...cuts.flatMap((c) => c.losesStates), ...passed])
  const kept = states.filter((s) => !named.has(s))
  const plan: Plan = {
    days,
    states: kept,
    lost: [...all].filter((s) => !kept.includes(s)),
    short: [],
    finish: days.at(-1)?.date ?? pack.startDate,
    options,
    later,
    delays,
    times,
    seconds,
    covered,
    there,
    called: new Set(ops.flatMap((o) => (o.kind === 'dead' ? [calledKey(o.legId, o.option, o.date)] : []))),
    still: ops.flatMap((o) => (o.kind === 'still' ? [o.at] : [])),
    ill: ops.flatMap((o) => (o.kind === 'still' && o.ill ? [istDate(o.at)] : [])),
  }
  // Past that town already: a ride towards it that would leave only later is not needed any more.
  const own = Object.entries(there)
  if (!own.length) return plan
  const road = days.flatMap((d) => (d.type === 'trip' ? legsOn(pack, d.src).map((leg) => ({ d, leg })) : []))
  for (const [id, at] of own) {
    const nth = road.findIndex((x) => x.leg.id === id)
    for (const { d, leg } of road.slice(0, Math.max(0, nth))) {
      const date = sits(plan, d, leg)
      if ((departure(optionOf(leg, plan), date) ?? istToMs(date, '23:59')) > at) covered.add(leg.id)
    }
    covered.add(id)
  }
  return plan
}

export const legOf = (pack: TripPack, id?: string | null): Leg | undefined => pack.legs.find((l) => l.id === id)
/** The legs travelled on a day: its own, unless a cut rewrote the day and named others. */
export const legsOn = (pack: TripPack, src: TripDay, plan?: Plan): Leg[] => {
  const used = new Set(src.timeline.flatMap((t) => t.legId ?? []))
  const rewritten = !pack.days.includes(src) && pack.cuts.some((c) => c.swap?.includes(src))
  return pack.legs.filter((l) => !plan?.covered.has(l.id) && (rewritten || l.cutId ? used.has(l.id) : l.day === src.day))
}
/** The date a leg is travelled on in this plan: its own, moved with its day, and later still if it was missed. */
export const sits = (plan: Plan, d: { date: string; src: TripDay }, leg: Leg): string =>
  addDays(d.date, daysBetween(d.src.date, leg.date) + (plan.later[leg.id] ?? 0))
/** The day an option really leaves, given the day this leg sits on. */
/** Trains without a single unreserved coach. Whoever has no berth stays on the platform. */
export const reservedOnly = (o: LegOption) => /rajdhani|vande bharat|shatabdi|tejas|duronto|humsafar|\bgarib rath/i.test(o.name)
export const leaves = (o: LegOption, date: string) => addDays(date, o.depDayOffset ?? 0)
export const departure = (o: LegOption, date: string): number | null => (o.dep ? istToMs(leaves(o, date), o.dep) : null)
export const arrival = (o: LegOption, date: string): number | null => {
  if (o.onward?.arr) return istToMs(addDays(leaves(o, date), o.onward.arrDayOffset ?? 0), o.onward.arr)
  return o.arr ? istToMs(addDays(leaves(o, date), o.arrDayOffset ?? 0), o.arr) : null
}

export interface Spot {
  name: string
  lat?: number | null
  lng?: number | null
}
/** Where he stands when this way of travelling is over. */
export const landing = (leg: Leg, o: LegOption): Spot => (o.onward ? (o.onward.to ?? leg.primary.to) : o.to)
export const goalOf = (m: Moment) => (m.leg && m.option ? landing(m.leg, m.option).name : (m.leg?.to ?? ''))
/** More than this is another town. Stations, stands and airports of one city lie closer. */
const FAR_KM = 40
/** Two places that cannot be the same town. If either is unknown, nobody can say so. */
export function apart(a: Partial<Spot> | undefined, b: { lat?: number | null; lng?: number | null } | undefined): boolean {
  return (kmTo(a, b) ?? 0) > FAR_KM
}
/** Planned as staying in a train he sits in already. A day later he boards it here, and that is another ticket. */
const onBoard = (o: LegOption) => /^On your .* ticket/i.test(o.book.where)
const boards = (o: LegOption, later: number): LegOption =>
  later > 0 && onBoard(o)
    ? {
        ...o,
        book: {
          ...o.book,
          where: 'Station counter, or IRCTC',
          rule: 'general',
          note: 'Buy a new ticket from here. The one you had was for the day before.',
        },
      }
    : o
export const optionOf = (leg: Leg, plan: Plan): LegOption => {
  const i = plan.options[leg.id] ?? 0
  const o = boards(i === 0 ? leg.primary : (leg.planB[i - 1] ?? leg.primary), plan.later[leg.id] ?? 0)
  const two = plan.seconds[leg.id]
  if (two && o.onward)
    return {
      ...o,
      onward: {
        ...o.onward,
        from: two.from,
        dep: two.dep,
        depDayOffset: two.depDay,
        arr: two.arr,
        arrDayOffset: two.arrDay,
        say: `${two.name} leaves at ${two.dep}${two.from ? ` from ${two.from}` : ''}. Buy a ticket for it.`,
      },
    }
  const mine = plan.times[leg.id]
  if (!mine) return o
  // A cab to the station, whenever he calls it: the train from there still has its own hours.
  if (mine.loose && o.onward?.dep) return { ...o, dep: mine.dep, arr: null }
  return {
    ...o,
    dep: mine.dep,
    arr: mine.arr ?? null,
    arrDayOffset: mine.arr && mine.arr < mine.dep ? 1 : 0,
    onward: o.onward && { to: o.onward.to },
  }
}
/** It has a timetable, and nobody could tell me what it says. A shared jeep that goes all day is something else. */
export const timeUnknown = (o: LegOption) => !o.dep && (o.mode === 'flight' || (o.arrDayOffset ?? 0) >= 1 || unseen(o))

const MIN = 60_000
const HOUR = 60 * MIN
/** Straight-line distance, or null if one of the two is not on the map. */
function kmTo(a: { lat?: number | null; lng?: number | null } | undefined, b: { lat?: number | null; lng?: number | null } | undefined) {
  if (a?.lat == null || a.lng == null || b?.lat == null || b.lng == null) return null
  const r = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 12_742 * Math.asin(Math.sqrt(h))
}
/** Time he needs between stepping out of one thing and sitting in the next: the road across town, and the airport's own two hours. */
function changeNeeds(here: Spot | undefined, o: LegOption, by?: LegOption): number {
  const km = kmTo(here, o.from) ?? 0
  const road = km > 3 ? ((km * 1.4) / 22) * HOUR : 0
  // Bags and check-in close an hour before. Whoever already stands in the airport needs a few minutes more than that.
  // Out of the aircraft, the bag, a taxi, and then the platform to find: an hour goes before and after the road.
  const out = by?.mode === 'flight' && o.mode !== 'flight' && km > 3 ? HOUR : 0
  return road + out + (o.mode === 'flight' ? (km > 3 ? 2 * HOUR : 70 * MIN) : MIN_CHANGE)
}

/** Minutes to spare between two rides, once the road across town and the way into the airport are paid for. */
export const spare = (a: Moment, b: Moment): number =>
  a.leg && a.option && b.option ? b.start - a.end - changeNeeds(landing(a.leg, a.option), b.option, a.option) : Number.POSITIVE_INFINITY

/** Trains and flights are known by their number. A bus code only matters on the booking page, so it goes last. */
export const optionName = (o: LegOption) =>
  !o.number ? o.name : o.mode === 'train' || o.mode === 'flight' ? `${o.number} ${o.name}` : `${o.name} (${o.number})`

/** "Next morning" is true in the written plan and wrong once the day has moved. A time stands beside it anyway. */
export const plainName = (o: LegOption) =>
  optionName(o)
    .replace(/, (the late-arrival switch|a day later|(next|late) \w+.*|(day|night) before|(morning of|on \w+day) .*)$/, '')
    .replace(/ \((if you came by|one train to) .*\)$/, '')
    // The date stands beside it, and that one moves with the plan.
    .replace(/,? on (Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d+ [A-Z][a-z]+(?=,|$)/, '')

export interface Moment {
  key: string
  /** Its place in the order of travel. The clock is no guide once a journey has moved to another day. */
  n: number
  start: number
  end: number
  date: string
  day: TripDay
  item: TimelineItem
  leg?: Leg
  option?: LegOption
  /** How late it is known to be, in minutes. */
  delay?: number
  /** When it comes in on paper, if `end` is the later hour of these weeks. On a good day it is in by then, so the alarm obeys this one. */
  paper?: number
  /** The same train goes on after this stop, and he with it: one ride, one night, one alarm. */
  on?: Moment
  /** Nobody publishes its time. `start` and `end` are only there to keep the order, and must never be shown. */
  guess?: boolean
  /** He came to its end by a way of his own. Only that he is there is known, and since when. */
  own?: boolean
  /** No timetable: the hour is when he can sit in it, as I guess. It is said as "about". */
  loose?: boolean
  /** He gets off here on the way and takes something else. `leaves` is null if that goes when it goes. */
  /** `gone`: the first one is so late that the second one does not wait for him. */
  change?: { at: number; leaves: number | null; spot: Spot; from?: string; say?: string; gone?: boolean; late?: number }
  /**
   * This one cannot be taken any more. time: he arrives too late. place: he is in another town.
   * dark: too late in the day for that road. dead: it does not run that day, and `say` tells why.
   * unsure: the journey before it has no known time, so nobody can say.
   * lost: its day went by, nobody knew its time, and he never said if he took it.
   */
  cannot?: {
    from: Leg
    option: LegOption
    arrives: number
    at: Spot
    why: 'time' | 'place' | 'dark' | 'dead' | 'unsure' | 'lost'
    say?: string
  }
}
/** Where a ride really ends, for somebody who stays in his berth past a stop. */
export const throughTo = (m: Moment): Moment => (m.on ? throughTo(m.on) : m)
/** He is on this train already: it is the same one he took before the stop. */
export const staysOn = (line: Moment[], m: Moment) => line.some((x) => x.on === m)
/** Less than this between arriving and leaving is a missed connection, whatever the clock says. */
const MIN_CHANGE = 10 * 60_000

/** The step that says when to stand on the platform. The ticket card says it too, so they must never differ. */
export const BE_THERE = /^(Be|Stand|Reach)\b.*\b(station|platform|coach|stand|check in|airport|Junction)\b/i

/** Why this way of travelling does not go on that day, or null. */
/** "It does not run on Thursdays", in words for whoever is about to buy it. Empty when it does, or when nobody knows. */
export const notThatDay = (o: LegOption, goes: string): string => {
  if (runsOn(o.runs, goes) !== false) return ''
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(goes, n)).filter((d) => runsOn(o.runs, d))
  const names = days.map(dowOf)
  const next = days[0] ? ` It goes on ${names.join(', ')}, next on ${prettyDate(days[0])}.` : ''
  return `${o.number ?? plainName(o)} does not run on ${dowOf(goes)}.${next}`
}
const deadOn = (pack: TripPack, leg: Leg, o: LegOption, date: string): string | null =>
  runsOn(o.runs, leaves(o, date)) === false
    ? `${o.number ?? o.name} does not run on ${dowOf(leaves(o, date))}.`
    : fogHit(pack.fog, o, leaves(o, date), leaves(o, wrote(leg)))

const LANDED = {
  kind: 'rest',
  text: 'You are there. Leave the bag somewhere safe, wash, eat something warm.',
  choice: true,
  confidence: 'verified',
} as const

/** Another place in the same town, or the next town: too far to walk, near enough for a taxi or a bus. In whole kilometres, as the crow flies. */
function hop(a: Partial<Spot> | undefined, b: { lat?: number | null; lng?: number | null } | undefined): number | null {
  const km = kmTo(a, b)
  return km !== null && km > 2.5 && km < 120 ? Math.round(km) : null
}
const hopTime = (km: number) => (km < 25 ? (km / 15) * HOUR + 20 * MIN : (km / 20) * HOUR + 30 * MIN)
const going = (to: string, km: number, from: string) =>
  `Go to ${to}. It is about ${km} km from ${from}, in a straight line. ${km < 25 ? 'Take an auto or a cab.' : 'Ask for a bus, or take a cab. Start early.'}`

const LEAVES = /\s*Your (?:night )?(?:train|bus|flight|ride)\b([^.]*?) leaves at \d\d:\d\d(?: on [^.]*)?\./
/** The steps in the words of the day they stand on now, and of the rides he really takes. */
const COUNT = /\bfrom all (?:two|three|four|five) states\b/i
/** A feast is on its own day. The page has moved, and the crowd of that evening has not. */
function pastFeast(pack: TripPack, text: string, from: string, to: string): boolean {
  if (from === to) return false
  return (pack.calendar ?? []).some((c) => {
    const name = c.what.split(/[(:,]/)[0]?.trim() ?? ''
    return name.length > 3 && c.date !== to && Math.abs(daysBetween(c.date, from)) <= 1 && text.includes(name)
  })
}
function reword(pack: TripPack, plan: Plan, out: Moment[]): void {
  const rides = out.filter((m) => m.leg && m.option).sort((a, b) => a.n - b.n)
  const as = (m: Moment) =>
    m.leg && m.option === m.leg.primary && m.date === wrote(m.leg) && !m.delay && !m.cannot && !m.guess ? 'written' : ''
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i] as Moment
    if (m.leg || m.item.over) continue
    const from = m.item.said ?? wrote(m.day)
    if (m.item.kind === 'see' && pastFeast(pack, m.item.text, from, m.date)) {
      out.splice(i, 1)
      continue
    }
    let text = retoldStep(m.item.text, from, m.date)
    // Counted for the first plan. One of them is out now, or one of the flights.
    if (plan.lost.length) text = text.replace(COUNT, 'from the states ahead')
    if (/\bboth flights\b/i.test(text)) {
      const n = rides.filter((r) => r.n > m.n && !r.cannot && r.option?.mode === 'flight' && r.start - m.start < 48 * HOUR).length
      if (n === 1) text = text.replace(/\bboth flights\b/i, 'your flight')
      else if (!n) text = text.replace(/[^.?!]*\bboth flights\b[^.?!]*[.?!]?\s*/i, '')
    }
    // "Your night train leaves at 21:10", and it is a bus at 21:30.
    const next = text.includes('leaves at') && LEAVES.test(text) ? rides.find((r) => r.n > m.n) : undefined
    if (next && !as(next)) {
      const sure = !next.cannot && !next.guess && istDate(next.start) === istDate(m.start)
      const what =
        next.option?.mode === 'flight' ? 'flight' : next.option?.mode === 'train' ? 'train' : next.option?.mode === 'bus' ? 'bus' : 'ride'
      text = text.replace(LEAVES, sure ? ` Your ${what} leaves at ${istTime(next.start)}.` : '').trim()
    }
    // "Check 12345 for tomorrow", and it goes the day after, or he does not take it at all.
    const no = text.includes('for tomorrow') ? text.match(/\b\d{5}\b/)?.[0] : undefined
    if (no) {
      const r = rides.find((x) => x.option?.number === no)
      const mine = pack.mine || pack.legs.some((l) => [l.primary, ...l.planB].some((o) => o.number === no))
      const day = r && !r.cannot ? istDate(r.start) : ''
      if (day !== addDays(istDate(m.start), 1) && (r || mine)) {
        // Tatkal opens the day before, so on any other day there is nothing to try. Food for the train he still buys.
        if (/tatkal/i.test(text)) text = ''
        else if (day) text = text.replace(/\bfor tomorrow\b/i, `for ${prettyDate(day)}`)
        else text = text.replace(/[^.?!]*\bfor tomorrow\b[^.?!]*[.?!]\s*/i, '')
      }
    }
    if (!text.trim()) out.splice(i, 1)
    else if (text !== m.item.text) out[i] = { ...m, item: { ...m.item, text } }
  }
}

/** Nobody sleeps on in a train that is in. He gets down here now, and the sleep was written for somebody who stays on board. */
function sleepsUntil(out: Moment[]): void {
  const rides = out.filter((m) => m.leg && !m.cannot).sort((a, b) => b.n - a.n)
  for (const m of out) {
    if (m.item.kind !== 'sleep' || !m.item.ride) continue
    const r = rides.find((x) => x.n < m.n)
    if (r && !r.on && !r.change && !r.guess && r.end > m.start && m.end > r.end) m.end = r.end
  }
}
/** From this ride he goes straight to the airport: its flight leaves today, soon or at an hour nobody knows. */
const hurries = (m: Moment, fly: Moment) =>
  istDate(m.end) === istDate(fly.start) && (Boolean(fly.guess) || (beThereBy(fly) ?? fly.start) - m.end < 4 * HOUR)
/** What a page has for the morning in town, when a flight taken instead of the evening train leaves no time for it. */
function toAirport(plan: Plan, out: Moment[]): void {
  const rides = out.filter((m) => m.leg).sort((a, b) => a.n - b.n)
  rides.forEach((fly, k) => {
    const last = rides[k - 1]
    if (
      !last ||
      last.cannot ||
      fly.cannot ||
      fly.option?.mode !== 'flight' ||
      !(plan.options[fly.leg?.id ?? ''] ?? 0) ||
      !hurries(last, fly)
    )
      return
    const by = fly.guess ? 0 : (beThereBy(fly) ?? fly.start)
    for (let i = out.length - 1; i >= 0; i--) {
      const x = out[i] as Moment
      if (x.leg || x.item.anywhere || x.n < last.n || x.n > fly.n || x.item.lat == null) continue
      const km = hop(x.item, fly.option.from)
      if (km !== null && x.end + hopTime(km) > by) out.splice(i, 1)
    }
  })
}

/** Another way often starts or ends at another station. The ride there is a step of its own, or he sits at the wrong one and is told that he is free. */
function bridges(plan: Plan, out: Moment[]): Moment[] {
  const add: Moment[] = []
  const line = [...out].sort((a, b) => a.n - b.n)
  const other = (m: Moment) => (plan.options[m.leg?.id ?? ''] ?? 0) > 0
  /** Another day counts as well: the steps to the airport stayed behind on the old one. */
  const shifted = (m: Moment) => other(m) || (plan.later[m.leg?.id ?? ''] ?? 0) > 0
  const put = (m: Moment, side: 'to' | 'out', start: number, end: number, spot: Spot, text: string) =>
    add.push({
      key: `${m.key}.${side}`,
      n: m.n + (side === 'to' ? -0.5 : 0.5),
      start,
      end,
      date: istDate(start),
      day: m.day,
      item: {
        at: istTime(start),
        kind: 'move',
        text,
        place: spot.name,
        lat: spot.lat,
        lng: spot.lng,
        choice: true,
        confidence: 'verified',
      },
    })
  const bedOn = (night: string): Spot | undefined => {
    const d = plan.days.find((x) => x.type === 'trip' && x.date === night)
    const stay = d?.type === 'trip' && !isBerth(d.src) ? d.src.stay : undefined
    return stay?.lat != null ? { name: stay.area, lat: stay.lat, lng: stay.lng } : undefined
  }
  const slept0 = (by: number) => Number(istTime(by).slice(0, 2)) < 14
  /** The bed he would have in that town: from the page nearest in time that sleeps there. */
  const nearBed = (spot: Spot, night: string): Spot | undefined => {
    const beds = plan.days.flatMap((d) =>
      d.type === 'trip' && d.src.stay?.lat != null && !isBerth(d.src) && !apart(spot, d.src.stay)
        ? [{ name: d.src.stay.area, lat: d.src.stay.lat, lng: d.src.stay.lng, off: Math.abs(daysBetween(night, d.date)) }]
        : [],
    )
    return beds.sort((a, b) => a.off - b.off)[0]
  }
  for (const [i, m] of line.entries()) {
    const o = m.option
    const late = (m.delay ?? 0) >= 60
    if (!m.leg || !o || m.cannot || !(shifted(m) || late)) continue
    const last = line.slice(0, i).findLast((x) => x.leg && x.option)
    const came = last?.leg && last.option ? landing(last.leg, last.option) : undefined
    if (m.guess) {
      // Nobody knows its hour. He still has to go to the airport, and early: an hour I made up must not keep him in town.
      if (o.mode !== 'flight' || !shifted(m)) continue
      const day = istDate(m.start)
      const fresh = last && istDate(last.end) === day
      const from = fresh ? came : (nearBed(o.from, addDays(day, -1)) ?? came)
      const km = from && hop(from, o.from)
      if (!from || !km || apart(from, o.from)) continue
      const start = fresh && last ? last.end : Math.min(istToMs(day, '08:00'), m.start - 2 * HOUR)
      put(
        m,
        'to',
        start,
        Math.max(start + hopTime(km), m.start - HOUR),
        o.from,
        `${going(o.from.name, km, from.name)} I do not know when your flight leaves: look it up first.`,
      )
      continue
    }
    const by = beThereBy(m) ?? m.start
    // In the morning he comes from his bed. Later he stands where the journey he missed would have left.
    const next0 = (plan.later[m.leg.id] ?? 0) > 0 && last && istDate(last.end) < istDate(by)
    const slept =
      (Number(istTime(by).slice(0, 2)) < 12 && (!last || last.end < by - 8 * HOUR)) || (!next0 && last && istDate(last.end) < istDate(by))
        ? bedOn(addDays(istDate(by), -1))
        : // A day later and only in the evening: he starts from the bed he had, not from the place he missed it at.
          next0
          ? nearBed(m.leg.primary.from, addDays(istDate(by), -1))
          : undefined
    // It leaves before the first one would have, or that one was cancelled: he never went to its airport. He is where the page has him.
    const early =
      other(m) &&
      m.leg.primary.mode === 'flight' &&
      (m.start < (departure(m.leg.primary, m.date) ?? 0) || plan.called.has(calledKey(m.leg.id, 0, m.date)))
    const page = early
      ? line.slice(0, i).findLast((x) => !x.leg && x.n > (last?.n ?? -1) && x.item.lat != null && !x.item.anywhere && x.start < m.start)
      : undefined
    const seen =
      page && !apart(page.item, m.leg.primary.from) ? { name: page.item.place ?? '', lat: page.item.lat, lng: page.item.lng } : undefined
    const stood =
      slept && !apart(slept, m.leg.primary.from) ? slept : (seen ?? (came && last && other(last) && !next0 ? came : m.leg.primary.from))
    // From the same stand as always, the page already says when to leave for it.
    const same = !other(m) || (!(came && last && other(last)) && hop(m.leg.primary.from, o.from) === null)
    // The page has a step to this very station earlier today: he is there, or on his way.
    const own = !(plan.later[m.leg.id] ?? 0)
    const led = line.some(
      (x) =>
        !x.leg &&
        (x.item.kind === 'move' || (own && BE_THERE.test(x.item.text))) &&
        x.n > (last?.n ?? -1) &&
        x.start < m.start &&
        istDate(x.start) === istDate(by) &&
        (kmTo(x.item, o.from) ?? 9) < 3,
    )
    const km = same || o.mode === 'cab' ? null : hop(stood, o.from)
    if (km !== null && !apart(came, stood)) {
      // Down late in the evening, on early next morning from another station: he crosses the town now and sleeps there, not at dawn.
      const eve =
        o.mode !== 'flight' &&
        stood !== slept &&
        last &&
        istDate(last.end) < istDate(by) &&
        by - last.end > 6 * HOUR &&
        Number(istTime(by).slice(0, 2)) < 12
      // Not before he has missed the one that leaves from here.
      const start = eve
        ? Math.max(last.end, stood === m.leg.primary.from ? (departure(m.leg.primary, m.leg.date) ?? 0) : 0)
        : Math.min(by - 10 * MIN, Math.max(last?.end ?? 0, by - hopTime(km)))
      const name = o.mode === 'train' && !/station|junction|cantt|central/i.test(o.from.name) ? `${o.from.name} station` : o.from.name
      put(m, 'to', start, eve ? start + hopTime(km) : by, o.from, going(name, km, stood.name) + (eve ? ' Sleep there.' : ''))
    }
    // The other station is the one beside his bed.
    else if (!same && o.mode !== 'cab' && slept && stood === slept && !apart(came, stood)) {
      const name = o.mode === 'train' && !/station|junction|cantt|central/i.test(o.from.name) ? `${o.from.name} station` : o.from.name
      put(m, 'to', by - 20 * MIN, by, o.from, `Go to ${name}. It is close to your bed.`)
    }
    // Another day, the same airport: the page has no way there for this morning, so it starts at the bed.
    else if (o.mode !== 'cab' && shifted(m) && slept0(by) && !led) {
      const from = nearBed(o.from, addDays(istDate(by), -1))
      const far = from && hop(from, o.from)
      if (
        from &&
        far &&
        (!last || last.end < by - 5 * HOUR) &&
        !line.some((x) => !x.leg && x.item.kind === 'move' && x.start > by - 5 * HOUR && x.start < m.start)
      )
        put(m, 'to', by - hopTime(far), by, o.from, going(o.from.name, far, from.name))
    }
    // The other end: his bed if there is one tonight, or else the next thing on the page.
    const to = landing(m.leg, o)
    const night = nightDate(m.end)
    const rest = line.slice(i + 1)
    const x = rest.find((y) => y.leg || (y.item.lat != null && !y.item.anywhere && !y.item.ride && !/permit/i.test(y.item.text)))
    if (!x || x.cannot || (x.leg && other(x)) || (!x.leg && x.item.kind === 'move')) continue
    // The same train, only late: the page still knows the way, unless that step is gone. He needs his bed, not the sights.
    if (!shifted(m) && rest.some((y) => !y.leg && y.item.kind === 'move' && y.start < m.end + 3 * HOUR)) continue
    const ride = rest.find((y) => y.leg)
    // A flight leaves in a few hours. His way is to the airport, not to a room across the town.
    if (ride?.option?.mode === 'flight' && other(ride) && !ride.cannot && !x.leg && hurries(m, ride)) continue
    const bed = ride && nightDate(ride.start) === night ? undefined : (bedOn(night) ?? (shifted(m) ? nearBed(to, night) : undefined))
    const here = nightDate(x.start) === night
    const next: Spot | undefined = x.leg ? x.option?.from : { name: x.item.place ?? '', lat: x.item.lat, lng: x.item.lng }
    const goal = bed ?? (other(m) && here && next?.name ? next : undefined)
    const far = goal && hop(to, goal)
    // A bed in another town belongs to a plan that has changed.
    if (!goal || !far || (goal === bed && apart(to, bed))) continue
    // Off a night train: first the bag and a wash, then across the city.
    const wash = rest.find((y) => y.item.text === LANDED.text && y.start < m.end + 2 * HOUR)
    const start = wash ? wash.start + 30 * MIN : m.end
    const hour = Number(istTime(start).slice(0, 2))
    const call = goal === bed && (hour >= 22 || hour < 5) ? ' Call the hotel first: they can send someone.' : ''
    put(m, 'out', start, start + hopTime(far), goal, going(goal === bed ? `your bed: ${goal.name}` : goal.name, far, to.name) + call)
  }
  return add
}

/** He comes in at one in the morning. Then he sleeps, as long as the next ride allows, and the dawn walk and the early breakfast are gone. */
function tuck(plan: Plan, all: Moment[]): Moment[] {
  let line = [...all]
  for (const m of all) {
    if (!m.leg || !m.option || m.cannot || m.guess) continue
    if (!m.delay && !(plan.options[m.leg.id] ?? 0) && !(plan.later[m.leg.id] ?? 0)) continue
    const hour = Number(istTime(m.end).slice(0, 2))
    if (hour >= 7 && hour < 22) continue
    const next = line.filter((x) => x.leg && x.n > m.n).sort((a, b) => a.n - b.n)[0]
    // The plan has its own night here, or he sleeps in the next train.
    if (line.some((x) => !x.leg && x.item.kind === 'sleep' && x.start >= m.end - 30 * MIN && x.start < m.end + 3 * HOUR)) continue
    // First the question how he gets on. It may be answered tonight.
    if (next?.cannot) continue
    // Whoever took a night bus has slept in it.
    const dusk = istToMs(addDays(istDate(m.end), hour < 12 ? -1 : 0), '22:00')
    const meant = m.end - (m.delay ?? 0) * MIN
    if (m.end - Math.max(m.start, dusk) > 5 * HOUR && meant > dusk + 4 * HOUR) continue
    const by = next && !next.guess ? (beThereBy(next) ?? next.start) : Number.POSITIVE_INFINITY
    const go = line.find((x) => !x.leg && x.item.kind === 'move' && x.start > m.end + 2 * HOUR && x.start > by - 150 * MIN && x.start < by)
    const way = line.find((x) => x.key === `${m.key}.out`)
    const bed = Math.max(way?.end ?? 0, m.end + 45 * MIN)
    // Nobody sleeps past eleven because the plan says eight hours.
    const eleven = istToMs(addDays(istDate(bed), Number(istTime(bed).slice(0, 2)) >= 12 ? 1 : 0), '11:00')
    const up = Math.min(bed + 8 * HOUR, (go?.start ?? by) - 60 * MIN, eleven)
    if (up - bed < 2 * HOUR) continue
    const alarm = Math.floor(up / (5 * MIN)) * 5 * MIN
    line = line.filter(
      (x) => x.leg || x.n < m.n || x.start < bed || x.start >= alarm || x === way || x === go || /tatkal/i.test(x.item.text),
    )
    line.push({
      key: `${m.key}.sleep`,
      n: m.n + 0.7,
      start: bed,
      end: alarm,
      date: istDate(bed),
      day: m.day,
      item: {
        at: istTime(bed),
        kind: 'sleep',
        text: `Sleep. You came in late. Alarm at ${istTime(alarm)}.`,
        choice: true,
        confidence: 'verified',
      },
    })
  }
  return line
}

/** The whole trip as one line of moments in absolute time, so a train at 01:30 is still last night's train. */
const PAPER = /\s*[^.]*\b(on paper|timetable says|lately|expect about|likely real|be ready for)\b[^.]*\./gi
const LEAVE = /\b(leave|put|drop) (the|your) bag\b/i
const FETCH = /(^|\band |(?<=\. ))(fetch|collect) (the|your) bag( (from|at) [^.,]+)?( and |\. ?|$)/i
const say = (m: Moment, off: RegExp): Moment[] => {
  const text = m.item.text
    .replace(off, '')
    .trim()
    .replace(/[\s,]*\b(and|then)$/i, '.')
  return text ? [{ ...m, item: { ...m.item, text: text.charAt(0).toUpperCase() + text.slice(1) } }] : []
}
/** What a line about sleep says of the next morning. */
const EARLY = /\s*[^.]*(\balarms?\b|\btrain (is|leaves|goes)\b|\blong day\b)[^.]*\.?/gi
const STAYS = /\b(pack|check out|hand in the key|(collect|fetch) (the|your) bag|check in for)\b/i
const GET_OUT = /(^|(?<=\. ))(pack|check out|hand in the key)\b[^.]*\.?/gi
const OUT_OF = /,? and (pack|check out|hand in the key)\b[^.]*/gi
const ROOM_IN = /^check in\b[^.]*\.?/i
const ROOM_OUT = /\bcheck out\b[^.]*\.?/i
/** Hours late, he would check in and out in one minute, leave a bag and fetch it at once, and have breakfast in the afternoon. */
function brief(all: Moment[]): Moment[] {
  const line = [...all].sort((a, b) => a.start - b.start)
  const cut = new Map<string, RegExp>()
  line.forEach((m, i) => {
    if (m.leg) return
    const [open, close, most] = ROOM_IN.test(m.item.text)
      ? [ROOM_IN, ROOM_OUT, 3 * HOUR]
      : LEAVE.test(m.item.text)
        ? [LEAVE, FETCH, 45 * MIN]
        : []
    if (!open || !close || !most) return
    const end = line.slice(i + 1).find((x) => x.leg || x.item.kind === 'sleep' || close.test(x.item.text))
    if (!end || end.leg || end.item.kind === 'sleep' || end.start - m.start >= most) return
    cut.set(m.key, open === LEAVE ? /^.*$/s : ROOM_IN)
    cut.set(end.key, close)
  })
  return line.flatMap((m) => {
    if (!m.leg && /\b(sleep in|breakfast)\b/i.test(m.item.text) && m.item.at < '12:00' && Number(istTime(m.start).slice(0, 2)) >= 13)
      return []
    const off = cut.get(m.key)
    // Nobody checks in for three hours, and what the evening should have bought for tomorrow is no first step of a morning.
    return off ? say(m, off).filter((x) => !/\bfor tomorrow\b/i.test(x.item.text)) : [m]
  })
}
/** A bag that he never left there cannot be fetched there. */
function inHand(all: Moment[]): Moment[] {
  const line = brief(all)
  const left = new Set(line.flatMap((m) => (LEAVE.test(m.item.text) ? [m.key] : [])))
  return line.flatMap((m) => {
    if (m.leg || !FETCH.test(m.item.text)) return [m]
    const [own, step] = m.key.split('.')
    const at = m.day.timeline.findLastIndex((x, i) => i < Number(step) && LEAVE.test(x.text))
    if (at < 0 || left.has(`${own}.${at}`)) return [m]
    const text = m.item.text.replace(FETCH, '').trim()
    return text ? [{ ...m, item: { ...m.item, text: text.charAt(0).toUpperCase() + text.slice(1) } }] : []
  })
}
export function moments(pack: TripPack, plan: Plan, hold?: { now: number; done: ReadonlySet<string> }): Moment[] {
  if (hold) return draw(pack, plan, hold)
  const had = drawn.get(plan)
  const line = had?.pack === pack ? had.line : draw(pack, plan)
  if (line !== had?.line) drawn.set(plan, { pack, line })
  return [...line]
}
function draw(pack: TripPack, plan: Plan, hold?: { now: number; done: ReadonlySet<string> }): Moment[] {
  const out: Moment[] = []
  let n = 0
  /** The last leg travelled, and whether it still runs as written. */
  let last: Moment | undefined
  let moved = false
  /** Steps that begin when he lands. They belong to that journey, not to the next one. */
  const landed = new Set<string>()
  /** What he does first after a late arrival, and when it is done. */
  let busy: { after?: Moment; end: number } = { end: 0 }
  // "Check that train for tomorrow" is for whoever still takes it.
  const numbers = (l: Leg) => [l.primary, ...l.planB].flatMap((o) => o.number ?? [])
  const swapped = (l: Leg) => (plan.options[l.id] ?? 0) > 0 || plan.covered.has(l.id)
  const kept = new Set(pack.legs.flatMap((l) => (swapped(l) ? [] : [l.primary.number])))
  const dropped = new Set(pack.legs.flatMap((l) => (swapped(l) ? numbers(l) : [])).filter((x) => !kept.has(x)))
  for (const [nth, d] of plan.days.entries()) {
    if (d.type !== 'trip') continue
    // A day was put in after a night on the way. He still arrives on the morning after that night, not a day later.
    let gap = 0
    for (let x = plan.days[nth - 1]; x?.type === 'free' && x.reason !== 'gap'; x = plan.days[nth - 1 - gap]) gap++
    const eve = gap ? plan.days[nth - 1 - gap] : undefined
    let arriving =
      last !== undefined &&
      eve?.type === 'trip' &&
      eve.src.timeline.some((x) => x.legId && x.legId === last?.leg?.id) &&
      last.end < istToMs(d.date, '00:00') &&
      // Only a ride through the night brings him in on the morning of this page. In by the afternoon, he has slept there already.
      daysBetween(eve.date, istDate(last.end)) > (plan.later[last.leg?.id ?? ''] ?? 0)
    // A day rewritten by a cut has other steps, so a tick on the old third step must not tick the new one.
    const own = pack.days.includes(d.src) ? `${d.src.day}` : `${d.src.day}c`
    const idle = plan.days[plan.days.indexOf(d) + 1]?.type === 'free'
    for (const [i, written0] of d.src.timeline.entries()) {
      let item = written0
      const key = `${own}.${i}`
      const leg = legOf(pack, item.legId)
      const here = last?.leg && last.option && landing(last.leg, last.option)
      let today = d.date
      if (arriving && last) {
        const was = istToMs(addDays(d.date, -gap), item.at)
        const own = item.ride || item.arrives === last.leg?.id || was < last.end
        // Out of the train, the bag away and a wash. The first meal and the first sight are for the day that waits.
        arriving = !leg && (own || (/^(move|rest|admin)$/.test(item.kind) && was < last.end + 4 * HOUR))
        if (arriving) today = addDays(d.date, -gap)
      }
      // A chore after a journey that went a day later is for the day after that journey, not for the day he spends waiting.
      // Tomorrow is a day of rest now. The alarm of the old morning, and the train it was for, are over.
      if (idle && item.kind === 'sleep' && !item.ride) {
        const text = item.text.replace(EARLY, '').trim()
        if (text !== item.text) item = { ...item, text: text || 'Sleep.' }
      }
      const wait = moved && item.anywhere && !leg && last?.leg && istToMs(today, item.at) < last.start ? (plan.later[last.leg.id] ?? 0) : 0
      const written = istToMs(addDays(today, wait), item.at)
      // What comes after a ride that now goes on another day belongs to that day. It is not a thing of the day he rests.
      const behind = last?.leg && last.day === d.src && istDate(last.start) > istDate(written)
      // The step he stands in counts too: whoever says at ten past six that he stays does not hand in the key at six.
      const over = written + (item.mins ?? 30) * MIN
      // The ride of this page goes on another day now, and nothing else leaves today: breakfast, but no packing and no checking out.
      if (!leg && !behind && !item.ride && (OUT_OF.test(item.text) || GET_OUT.test(item.text))) {
        const rides = d.src.timeline.slice(i + 1).flatMap((x) => {
          const l = legOf(pack, x.legId)
          return l && !plan.covered.has(l.id) ? [l] : []
        })
        if (rides[0] && (plan.later[rides[0].id] ?? 0) > 0 && !rides.some((l) => sits(plan, d, l) === d.date && !(plan.later[l.id] ?? 0))) {
          const text = item.text.replace(OUT_OF, '').replace(GET_OUT, '').trim()
          if (!text) continue
          item = { ...item, text: /[.!?]$/.test(text) ? text : `${text}.` }
        }
      }
      if (!leg && !behind && plan.still.some((at) => over > at && istDate(at) === istDate(written))) {
        if (item.kind === 'see') continue
        // He stays, so nobody packs, hands in a key or leaves for the station. Unless a ride of today still goes.
        const goes = d.src.timeline.slice(i + 1).some((x) => {
          const l = legOf(pack, x.legId)
          return l && !plan.covered.has(l.id) && sits(plan, d, l) === d.date
        })
        if (!goes && !item.anywhere && (item.kind === 'move' || STAYS.test(item.text))) continue
        // Lunch in the old town, cash and snacks for the train: not what somebody with a fever wants to read.
        if (!goes && item.kind !== 'sleep' && plan.ill.includes(d.date)) continue
        // "Light, because of the bends" is for whoever drives down today.
        if (!goes && item.kind === 'eat' && item.text.includes(': ')) item = { ...item, text: `${item.text.split(': ')[0]}.` }
      }
      if (!leg) {
        // The first step out of the station: the taxi, the walk into town. Landing two hours later he still needs it, two hours later.
        // But nobody goes to look at a fort at ten in the evening.
        const hour = last ? Number(istTime(last.end).slice(0, 2)) : 12
        const after = d.src.timeline.slice(i + 1)
        const then = after.find((x) => !x.anywhere)?.kind
        const deep = hour >= 21 || hour < 5
        // With another ride tonight he has to go on, whatever the hour.
        const rides = after.some((x) => x.legId && !plan.covered.has(x.legId))
        const dark =
          (!rides && ((then === 'see' && (hour >= 19 || hour < 5)) || (deep && (then === 'eat' || then === 'rest')))) ||
          (deep && /\bwalk\b/i.test(item.text))
        // Only if no other ride lies between here and that bed.
        const stay = d.src.stay?.lat != null && !isBerth(d.src) && !apart(here, d.src.stay) && !rides ? d.src.stay : undefined
        const onward =
          item.kind === 'move' &&
          !item.ride &&
          // "Be back on the platform" is the end of a walk that never began.
          !BE_THERE.test(item.text) &&
          last !== undefined &&
          out.at(-1) === last &&
          (!dark || written >= last.end || stay !== undefined)
        // "Get down at Guwahati" is only true for whoever sits in that train.
        const came = item.arrives
        if (came && (last?.leg?.id !== came || (plan.options[came] ?? 0) > 0)) continue
        // The hours in it belong to the journey as it was written. What to do there is still true.
        if (came && (plan.later[came] || plan.delays[came])) {
          const text = item.text.replace(PAPER, '').trim()
          if (!text) continue
          item = { ...item, text }
        }
        if (item.text.match(/\b\d{5}\b/g)?.some((x) => dropped.has(x))) continue
        // "Wash clothes" and "ask the desk" can be written for anywhere, but nobody does them in a train that is late.
        const there = !item.anywhere || (last !== undefined && written < last.end && /\b(wash|desk)\b/i.test(item.text))
        // "Auto to the main station", and his bus has set him down in front of it. Only the rest of that line is still for him.
        if (moved && last && here && item.kind === 'move' && !item.ride && !item.arrives && !BE_THERE.test(item.text)) {
          const since = out.slice(out.lastIndexOf(last) + 1)
          // The place written beside a taxi can be where he gets in. If what comes next is across the town, he still needs it.
          const next = after.find((x) => x.lat != null || (x.legId && !plan.covered.has(x.legId)))
          const goal = next?.legId ? optionOf(legOf(pack, next.legId) as Leg, plan).from : next
          if ((kmTo(here, item) ?? 9) < 0.8 && !hop(here, goal) && since.every((x) => x.item.text === LANDED.text)) {
            const text = item.text.replace(/^[^.]*\.\s*/, '')
            if (!text) continue
            item = { ...item, text, kind: 'admin' }
          }
        }
        if (moved && last && there) {
          // He landed in another town. What was planned here cannot be done from there.
          const spot = item.lat != null ? item : item.town && { lat: item.town[0], lng: item.town[1] }
          if (apart(here, spot)) continue
          // Advice for the journey as it was: when to wake up, where to buy tea from the door.
          if (item.ride || (written >= last.end && /^on the (bus|train)/i.test(item.place ?? ''))) continue
          // Still to come, or on the way, when this was meant to happen. A permit or a check-in waits for him at the other end.
          // A sight or a meal is gone.
          if (written < last.end) {
            if (onward) landed.add(key)
            // A locker at a temple across the city is not something that waits for him at the station.
            if (
              onward ||
              item.anywhere ||
              // The bag is still on his back, and another ride waits tonight: first a locker.
              (rides && LEAVE.test(item.text)) ||
              (item.kind === 'admin' &&
                item.lat != null &&
                ((hop(here, item) === null && hour < 22 && hour >= 6) || /check in|permit/i.test(item.text))) ||
              // The room waits for him, however late it gets.
              (item.kind === 'rest' && ROOM_IN.test(item.text) && !rides)
            ) {
              // One after the other: the taxi, the key, and only then what is left to do tonight.
              const room = item.kind === 'rest' && ROOM_IN.test(item.text)
              const from = rides ? last.end : Math.max(last.end, busy.end > last.end && busy.after === last ? busy.end : 0)
              const until = from + (room ? Math.min(item.mins ?? 30, 30) : (item.mins ?? 20)) * MIN
              busy = { after: last, end: until }
              out.push({
                key,
                n: n++,
                start: from,
                end: until,
                date: istDate(last.end),
                day: d.src,
                item:
                  onward && dark && stay
                    ? {
                        ...item,
                        text: `Take an auto or a cab to your bed: ${stay.area}.`,
                        place: stay.area,
                        lat: stay.lat,
                        lng: stay.lng,
                        choice: true,
                      }
                    : item,
              })
            }
            continue
          }
        }
        // He has only just stepped out, by another way than written. "Sleep in, late breakfast" is for whoever slept here.
        const fresh =
          moved &&
          last &&
          !item.anywhere &&
          written >= last.end &&
          written < last.end + 3 * HOUR &&
          item.kind === 'rest' &&
          // Not on the platform, an hour before the next train.
          !d.src.timeline.some((x, j) => j > i && x.legId && !plan.covered.has(x.legId) && istToMs(d.date, x.at) - written < 3 * HOUR)
        if (fresh && out.at(-1)?.item.text === LANDED.text) continue
        // "At the hotel" is for whoever slept here. He came in this morning, and goes on tonight.
        if (moved && last && /\bat the hotel\b/i.test(item.text) && isBerth(d.src) && istDate(last.end) === istDate(written))
          item = { ...item, text: item.text.replace(/\bat the hotel\b/i, 'near the station. Many hotels give a room for a few hours') }
        // "Sunset is 18:14" is no news at 18:30.
        const dusk = item.text.match(/\bsunset is (?:at )?(\d\d:\d\d)/i)?.[1]
        const shut = item.shut?.includes(dowOf(addDays(today, wait)))
        // Nobody sleeps before he has the key, or eats at the station while he is in the taxi to it.
        const bed = (item.kind === 'sleep' || item.kind === 'eat') && busy.after === last && busy.end > written ? busy.end : written
        out.push({
          key,
          n: n++,
          start: bed,
          end: Math.min(written + (item.mins ?? 45) * MIN, dusk ? istToMs(istDate(written), dusk) + 10 * MIN : Number.POSITIVE_INFINITY),
          date: addDays(today, wait),
          day: d.src,
          item: fresh
            ? { ...LANDED, at: item.at }
            : shut
              ? { ...item, text: `Closed today, see it only from outside: ${item.text}` }
              : item,
        })
        continue
      }
      const came = plan.there[leg.id]
      if (came !== undefined) {
        // From here on he stands in that town, whatever the rides before it were meant to do.
        for (let k = out.length - 1; k >= 0; k--) {
          const x = out[k]
          if (!x || x.end <= came || (!x.leg && x.item.anywhere)) continue
          if (x.leg && x.start < came) x.end = came
          else if (x.leg || x.start >= came) out.splice(k, 1)
        }
        last = {
          key,
          n: n++,
          start: came - MIN,
          end: came,
          date: istDate(came),
          day: d.src,
          item: { ...item, text: `You got to ${leg.to} another way.`, choice: true },
          leg,
          option: leg.primary,
          own: true,
        }
        out.push(last)
        moved = true
        continue
      }
      if (plan.covered.has(leg.id)) continue
      const option = optionOf(leg, plan)
      const date = sits(plan, d, leg)
      const late = plan.delays[leg.id]
      const other =
        (plan.options[leg.id] ?? 0) > 0 || (plan.later[leg.id] ?? 0) > 0 || Boolean(plan.times[leg.id]) || Boolean(option.onTicket)
      let changed = other
      // Once he has taken a second train, the first one is behind him, whatever its hour was.
      const guess = (other || unseen(option)) && timeUnknown(option) && !plan.seconds[leg.id]
      // The night after it should have gone, waiting for its time makes no sense any more. Either he went, or he did not.
      const lost =
        guess &&
        hold &&
        !hold.done.has(key) &&
        hold.now > (option.mode === 'flight' ? istToMs(leaves(option, date), '22:30') : istToMs(addDays(leaves(option, date), 1), '03:00'))
      let start = written
      if (guess) {
        // The map laid this one between what comes before and after it. There it stays, and nobody is shown an hour.
        start = istToMs(leaves(option, date), unseen(option) ? item.at : option.mode === 'flight' ? '12:00' : '20:00')
        if (last) start = Math.max(start, last.end + (unseen(option) ? HOUR / 2 : 3 * HOUR))
        // The hour is made up, so it must never pass by itself. Until he types it in, it is still to come.
        if (hold && !lost && !hold.done.has(key))
          start = Math.max(
            start,
            option.mode === 'flight' ? Math.min(hold.now + HOUR, Math.max(start, istToMs(leaves(option, date), '23:45'))) : hold.now + HOUR,
          )
      } else if (other) start = departure(option, date) ?? istToMs(leaves(option, date), item.at)
      const arrives = other && !guess ? arrival(option, date) : null
      let end = guess
        ? start + (option.durationMin ?? (option.mode === 'flight' ? 240 : 720)) * MIN + (option.onward?.depDayOffset ?? 0) * 24 * HOUR
        : (arrives ??
          start +
            ((other ? (option.durationMin ?? (option.mode === 'flight' ? 150 : undefined)) : item.mins) ??
              option.durationMin ??
              item.mins ??
              45) *
              MIN)
      // The first train is late, and the second one is still there: it leaves and arrives at its own hours.
      const two = option.onward
      const held =
        late && late.from !== 'second' && two?.dep && two.arr && option.arr
          ? istToMs(addDays(leaves(option, date), option.arrDayOffset ?? 0), option.arr) + late.mins * MIN + MIN_CHANGE <=
            istToMs(addDays(leaves(option, date), two.depDayOffset ?? 0), two.dep)
          : false
      if (late && held) {
        if (late.from === 'start') start += late.mins * MIN
        changed = true
      } else if (late) {
        if (late.from === 'start') start += late.mins * MIN
        end += late.mins * MIN
        changed = true
      }
      // Taken instead of the planned one: what follows has to wait until it is really in.
      const paper = end
      if (other && !late && !guess && option.lately && !option.onward) end = usual(end, option.lately)
      const goal = landing(leg, option)
      const own2 = (plan.options[leg.id] ?? 0) > 0 || (onBoard(leg.primary) && (plan.later[leg.id] ?? 0) > 0)
      const m: Moment = {
        key,
        n: n++,
        start,
        end,
        date,
        day: d.src,
        item: own2
          ? {
              ...item,
              // What was checked about the first choice says nothing about this one.
              confidence: option.confidence,
              sourceIds: option.sourceIds,
              howToCheck: option.howToCheck,
              lat: option.from.lat,
              lng: option.from.lng,
              state: apart(leg.primary.from, option.from) ? undefined : item.state,
              text: `${plainName(option)}${option.name.includes(goal.name) || / to /.test(option.name) ? '' : ` to ${goal.name}`}.`,
              place: option.from.name,
            }
          : // The berth was for the day he missed.
            other && /\bYou have a berth\b/i.test(item.text)
            ? { ...item, text: item.text.replace(/\s*You have a berth[^.]*\./i, '').trim() }
            : item,
        leg,
        option,
        ...(late && !held ? { delay: late.mins } : {}),
        ...(end > paper ? { paper } : {}),
        ...(guess ? { guess } : {}),
        ...(plan.times[leg.id]?.loose ? { loose: true } : {}),
        ...(lost
          ? {
              cannot: {
                from: last?.leg ?? leg,
                option: last?.option ?? option,
                arrives: last?.end ?? start,
                // Asked where he is, he thinks of the town he should have left, not of the station he came in at two days ago.
                at: here && (kmTo(here, leg.primary.from) ?? 0) > 40 ? here : leg.primary.from,
                why: 'lost',
              },
            }
          : {}),
      }
      const via = option.onward
      if (via && option.to.name !== goal.name && (option.arr || via.dep || via.depDayOffset)) {
        const off = leaves(option, date)
        const leaves2 = via.dep
          ? istToMs(addDays(off, via.depDayOffset ?? 0), via.dep)
          : via.depDayOffset
            ? istToMs(addDays(off, via.depDayOffset), '07:00')
            : null
        const mins = late && late.from !== 'second' ? late.mins : 0
        const at = option.arr
          ? istToMs(addDays(off, option.arrDayOffset ?? 0), option.arr) + mins * MIN
          : Math.min(start + 3 * HOUR, (leaves2 ?? Number.POSITIVE_INFINITY) - 30 * MIN) + mins * MIN
        m.change = {
          at,
          leaves: leaves2,
          spot: option.to,
          from: via.from,
          say: via.say,
          ...(mins ? { late: mins } : {}),
          ...(leaves2 !== null && mins && at + MIN_CHANGE > leaves2 ? { gone: true } : {}),
        }
        // Until he has another second train he is still in that town, however late it gets.
        if (m.change.gone && hold && !hold.done.has(offKey(m)) && hold.now >= m.change.at) m.end = Math.max(m.end, hold.now + HOUR)
      }
      const no = (why: NonNullable<Moment['cannot']>['why'], say?: string) => {
        if (last?.leg && last.option && here) m.cannot = { from: last.leg, option: last.option, arrives: last.end, at: here, why, say }
        else if (why === 'dead') m.cannot = { from: leg, option, arrives: istToMs(date, '00:00'), at: option.from, why, say }
      }
      const dead = plan.called.has(calledKey(leg.id, plan.options[leg.id] ?? 0, date))
        ? `${option.number ?? option.name} is cancelled`
        : deadOn(pack, leg, option, date)
      const onTime = last ? last.end - (last.delay ?? 0) * MIN : 0
      if (
        last?.option?.number &&
        last.option.number === option.number &&
        !dead &&
        !apart(here, option.from) &&
        Math.abs(m.start - onTime) < HOUR
      ) {
        // An hour late before this stop is an hour late after it.
        const behind = last.delay && !late ? last.delay * MIN : 0
        if (behind) {
          m.start += behind
          m.end += behind
          m.delay = last.delay
          changed = true
        }
        last.on = m
      }
      if (lost) {
        // Nothing to add: first he has to say where he is.
      } else if (dead) no('dead', dead)
      else if (!option.reach && apart(here, option.from)) no('place')
      else if (
        last &&
        m.start - last.end < (moved || changed ? changeNeeds(here, option, last.option) : MIN_CHANGE) &&
        last.leg &&
        last.option
      ) {
        const last2 = option.till && istToMs(date, option.till)
        if (!option.dep || (last2 && !own2 && last.end + 30 * MIN < last2)) {
          // Something that goes all day simply goes later.
          const push = last.end + 30 * MIN - m.start
          if (push > 0) {
            m.start += push
            // With a second train on the way, that one's timetable says when he is there.
            if (!option.onward?.arr) m.end += push
            changed = true
          }
          if ((leg.latest && m.start > istToMs(date, leg.latest)) || (last2 && m.start > last2)) no('dark')
        } else if (last.guess) no('unsure')
        // The same train goes on: he stays in his seat.
        else if (option.number && option.number === last.option.number && (option.rescue || m.start >= last.end)) {
          if (!option.rescue)
            m.item = { ...m.item, text: `Stay on ${option.number}. It goes on to ${goal.name}. Show the ticket for this part.` }
        } else no('time')
      }
      // Two hours of waiting at the stand, and the road up is dark before he is there.
      if (!m.cannot && m.delay && leg.latest && !m.guess && m.start > istToMs(date, leg.latest)) no('dark')
      const shift = m.start - written
      const elsewhere = own2 && leg.primary.mode === 'flight' && hop(leg.primary.from, option.from) !== null
      for (let k = out.length - 1; k >= 0 && !out[k]?.leg; k--) {
        const x = out[k]
        if (!x) break
        // "Your train leaves at 22:40" is wrong once it is another one, or another day.
        const slow = late && late.from === 'start'
        const old = (other || slow) && leg.primary.dep && `leaves at ${leg.primary.dep}`
        if (old && x.item.text.includes(old) && istTime(m.start) !== leg.primary.dep) {
          const on = x.date === istDate(m.start) ? '' : ` on ${prettyDate(istDate(m.start))}`
          if (guess || (on && !slow)) out.splice(k, 1)
          else out[k] = { ...x, item: { ...x.item, text: x.item.text.replace(old, `leaves at ${istTime(m.start)}${on}`) } }
          continue
        }
        // Hours late, he may lie longer: the alarm of the old hour goes with it.
        if (slow && shift > 90 * MIN && x.item.kind === 'sleep' && !x.item.ride && x.start > m.start - 24 * HOUR) {
          const text = x.item.text.replace(EARLY, '').trim()
          out[k] = { ...x, item: { ...x.item, text: text || 'Sleep.' } }
          continue
        }
        // Breakfast before the train goes later with it, but not into the middle of the day.
        if (slow && !m.cannot && shift > 90 * MIN && x.item.kind === 'eat' && x.start > written - 150 * MIN && istTime(x.start) < '09:00') {
          const start = Math.max(x.start, Math.min(x.start + shift, istToMs(istDate(x.start), '09:00')))
          out[k] = { ...x, start, end: x.end + start - x.start }
          continue
        }
        // "Get up" was for the ride at that hour.
        if ((changed || m.cannot) && !landed.has(x.key) && /^(get|wake) up\b/i.test(x.item.text) && x.start > written - 150 * MIN) {
          if (m.cannot || m.guess || shift > 12 * HOUR) out.splice(k, 1)
          else out[k] = { ...x, start: x.start + shift, end: x.end + shift, date: istDate(x.start + shift) }
          continue
        }
        const was = other && leg.primary.dep && x.item.kind === 'sleep' && `train is at ${leg.primary.dep}`
        if (was && x.item.text.includes(was) && (m.guess || istTime(m.start) !== leg.primary.dep)) {
          const text = m.guess || istDate(m.start) !== istDate(x.end) ? x.item.text.replace(EARLY, '').trim() : ''
          out[k] = { ...x, item: { ...x.item, text: text || 'Sleep.' } }
          continue
        }
        // He goes by train instead of flying: nobody leaves for the airport.
        if (elsewhere && !landed.has(x.key)) {
          if (x.item.kind === 'move' && !x.item.arrives && (kmTo(x.item, leg.primary.from) ?? 99) < 2.5) {
            out.splice(k, 1)
            continue
          }
          const text = x.item.text.replace(/,? or go early to the airport/i, '')
          if (text !== x.item.text) out[k] = { ...x, item: { ...x.item, text } }
        }
        if (changed && x.start >= m.start) {
          // Leaving earlier than written: what was planned before it has no time any more.
          // A chore tied to that town left with the train. One on the phone still counts.
          if (!x.item.anywhere && (x.item.kind !== 'admin' || x.item.lat != null)) out.splice(k, 1)
        } else if (
          !landed.has(x.key) &&
          // "Get down at Guwahati" belongs to the ride he has had, not to the next one.
          !x.item.arrives &&
          (x.item.kind === 'move' ||
            BE_THERE.test(x.item.text) ||
            (m.cannot && /check in|platform|airport|station/i.test(x.item.text) && !x.item.anywhere)) &&
          x.start > written - 150 * MIN &&
          (m.cannot || (changed && (shift > 90 * MIN || BE_THERE.test(x.item.text))))
        ) {
          // "Go to the station" belongs to the train. It moves with it, or goes with it. And it names the same minute as the ticket card.
          const by = own2 || BE_THERE.test(x.item.text) ? beThereBy(m) : null
          // Never before he has arrived there.
          const start = Math.max(by ?? x.start + shift, m.cannot ? 0 : (last?.end ?? 0))
          // It says another place now, so it also lies there. "Take an auto back" lay at the temple, twelve kilometres off.
          const atGate = { place: option.from.name, lat: option.from.lat, lng: option.from.lng, town: undefined }
          if (m.cannot || option.mode !== leg.primary.mode || m.guess) out.splice(k, 1)
          else
            out[k] = {
              ...x,
              start,
              end: Math.min(m.start, start + (x.end - x.start)),
              date: istDate(start),
              // "Board the train early" must not send him to one that has gone.
              item: own2
                ? {
                    ...x.item,
                    text: `Be at ${option.from.name} for ${/train|flight/.test(option.mode) && option.number ? option.number : plainName(option)}.`,
                    ...atGate,
                  }
                : m.delay && by !== null && /\d\d:\d\d/.test(x.item.text)
                  ? // The hours in it were for the train on time.
                    { ...x.item, text: `Be at ${option.from.name} by ${istTime(by)}. ${plainName(option)} is late.`, ...atGate }
                  : x.item,
            }
        }
      }
      // Landed too late for it: "the train leaves at 23:40" would send him after one that has gone.
      if (m.cannot && option.dep)
        for (let k = out.length - 1; k >= 0 && !out[k]?.leg; k--) {
          const x = out[k]
          if (x && landed.has(x.key) && x.item.text.includes(option.dep)) out.splice(k, 1)
        }
      out.push(m)
      last = m
      moved = changed
    }
  }
  refill(pack, plan, out)
  sleepsUntil(out)
  toAirport(plan, out)
  reword(pack, plan, out)
  // Out to a fort that shuts before he gets there, and back again: the way there goes with what he wanted to see.
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    const items = d.src.timeline
    const at = (i: number) =>
      out.findIndex((m) => !m.leg && m.item.at === items[i]?.at && m.day === d.src && m.n >= 0 && m.key.endsWith(`.${i}`))
    for (const [j, back] of items.entries()) {
      if (back.kind !== 'move' || back.legId || !/\bback\b/i.test(back.text)) continue
      let i = j - 1
      while (i >= 0 && items[i]?.kind !== 'move') i--
      const between = items.slice(i + 1, j).map((_, k) => i + 1 + k)
      if (i < 0 || items[i]?.legId || !between.some((k) => items[k]?.kind === 'see') || between.some((k) => at(k) >= 0)) continue
      for (const k of [at(j), at(i)].sort((a, b) => b - a)) if (k >= 0) out.splice(k, 1)
    }
  }
  // "Do not get down at Guwahati" is for whoever goes on in the same train. If the plan now ends there, it would carry him past his bed.
  const rides = out.filter((m) => m.leg)
  const ends = (x: Moment) => {
    const ride = rides.findLast((m) => m.n < x.n)
    return !ride?.on && !rides.some((m) => m.on === ride)
  }
  const line = tuck(plan, [...out.filter((m) => m.leg || !/do not get down/i.test(m.item.text) || !ends(m)), ...bridges(plan, out)])
  return inHand(line).sort((a, b) => a.start - b.start)
}

// ---------- where he is ----------

/** The legs that are still true: everything up to the first one that cannot be caught. */
const sound = (line: Moment[], done?: ReadonlySet<string>) => {
  const stop = brokenAt(line, (m) => !done?.has(m.key))?.n ?? Number.POSITIVE_INFINITY
  return line.filter((m) => m.leg && (!m.cannot || done?.has(m.key)) && m.n < stop)
}
/** The first journey, in the order he travels, that cannot be caught. What comes before it still holds, even if it leaves later. */
function brokenAt(line: Moment[], open: (m: Moment) => boolean): Moment | undefined {
  let first: Moment | undefined
  for (const m of line) if (m.cannot && open(m) && (!first || m.n < first.n)) first = m
  return first
}
/** Where a journey leaves him. "I got there another way" means the town the plan wanted. */
const reached = (m: Moment) => (m.leg && m.option ? landing(m.leg, m.cannot ? m.leg.primary : m.option) : undefined)
export interface Where {
  /** The town he stands in. Undefined while he rides. */
  spot?: Spot
  riding?: Moment
  /** He has not left yet: this is the town the whole trip starts from. */
  start?: boolean
}
/** Not the day's page, but the last thing he got out of: that is where he is. */
export function whereAt(line: Moment[], at: number, done?: ReadonlySet<string>): Where {
  const legs = sound(line, done)
  // The furthest one along the road, not the last by the clock: a missed train taken a day later leaves after ones he has settled.
  let m: Moment | undefined
  for (const x of legs) if (x.start <= at && (!m || x.n > m.n)) m = x
  // Nothing travelled yet: he stands where the first journey starts, even if that journey is in trouble or leaves a day later.
  if (!m?.leg || !m.option) {
    let first: Moment | undefined
    for (const x of line) if (x.leg && (!first || x.n < first.n)) first = x
    return { spot: first?.leg?.primary.from, start: true }
  }
  // He says that he is there, or has ticked something at the other end.
  const off = done && (done.has(offKey(m)) || line.some((x) => x.n > (m as Moment).n && x.start >= (m as Moment).end && done.has(x.key)))
  // The second train left without him, and he has no other one yet: he is where he changes, for as long as that takes.
  if (!off && !m.cannot && m.change?.gone && at >= m.change.at) return { spot: m.change.spot }
  if (off || at >= m.end || m.cannot) return { spot: reached(m) }
  if (m.change && at >= m.change.at && at < (m.change.leaves ?? m.change.at)) return { spot: m.change.spot }
  return { riding: m }
}
export type Night =
  /** He sleeps in something that moves. */
  | { kind: 'ride'; m: Moment }
  /** A room. `day` is the page that knows this town, if there is one. */
  | { kind: 'bed'; spot: Spot; day?: TripDay; unsure?: Moment; early?: Moment }
  /** `leaving`: the last night before the trip, not the first one after it. */
  | { kind: 'home'; leaving?: boolean }
export const isBerth = (d?: TripDay) => Boolean(d?.stay && /^(your )?berth/i.test(d.stay.area))

/** The date a night belongs to. At one in the morning "tonight" is still yesterday's. */
export const nightDate = (at: number) => (Number(istTime(at).slice(0, 2)) < 3 ? addDays(istDate(at), -1) : istDate(at))
/** Where he sleeps next: where he will be at three in the morning. A plan that changed cannot send him to a bed in another town. */
export function nightAt(
  pack: TripPack,
  plan: Plan,
  line: Moment[],
  at: number,
  done?: ReadonlySet<string>,
  /** The moment he asks, if `at` is an evening still to come. */
  now = at,
): Night | null {
  // One ride on the way is still open. He will find another one, so the nights after it stay in the towns of the plan.
  // Only the night that ride itself would take, and tonight, belong to the town he is stuck in.
  if (nightDate(at) > nightDate(now)) {
    const night = istToMs(addDays(nightDate(at), 1), '03:00')
    const open = line.filter((m) => m.cannot && m.leg && !done?.has(m.key) && m.end <= night)
    if (open.length)
      return nightAt(
        pack,
        plan,
        line.map(({ cannot, ...m }) => (cannot && !open.some((x) => x.key === m.key) ? { ...m, cannot } : m)),
        at,
        done,
      )
  }
  const three = istToMs(addDays(nightDate(at), 1), '03:00')
  // A flight without a known time, still not taken today: until the evening he means to sleep at the other end. After that, here.
  const hope = sound(line, done).find((m) => m.start > at && m.guess && m.option?.mode === 'flight' && !done?.has(m.key))
  if (hope?.leg && hope.option && leaves(hope.option, hope.date) === nightDate(at)) {
    const { change, leg, option } = hope
    const there = change?.leaves && change.leaves > three ? change.spot : landing(leg, option)
    return { kind: 'bed', spot: at < three - 9 * HOUR ? there : option.from, unsure: hope }
  }
  const w = whereAt(line, three, done)
  if (w.riding) return { kind: 'ride', m: w.riding }
  if (!w.spot) return null
  if (w.start) return { kind: 'home', leaving: true }
  const legs = sound(line, done)
  const end = legs.at(-1)
  if (
    end?.leg &&
    end.option &&
    three >= end.end &&
    !line.some((m) => m.leg && m.n > end.n) &&
    end.leg.day >= (pack.days.at(-1)?.day ?? 0) - 1
  )
    return { kind: 'home' }
  // He missed one tonight: he stands at the station it left from, not where he last got out.
  const missed = legs.find((m) => m.start > three)
  const stood =
    missed?.leg &&
    ((plan.options[missed.leg.id] ?? 0) > 0 || (plan.later[missed.leg.id] ?? 0) > 0) &&
    !apart(w.spot, missed.leg.primary.from) &&
    (departure(missed.leg.primary, missed.leg.date) ?? three) < three
      ? missed.option && missed.option.mode !== 'flight' && !apart(missed.option.from, missed.leg.primary.from)
        ? missed.option.from
        : missed.leg.primary.from
      : undefined
  const spot = stood ?? w.spot
  // Between two flights the bed belongs beside the airport.
  const changing = legs.some((m) => m.change && m.change.spot === w.spot)
  // A flight at seven in the morning, taken instead of another one: the bed belongs beside the airport, not across the city.
  const dawn = legs.find((m) => m.start > three)
  const changed = (m: Moment) => (plan.options[m.leg?.id ?? ''] ?? 0) > 0 || (plan.later[m.leg?.id ?? ''] ?? 0) > 0
  if (dawn?.option?.mode === 'flight' && !dawn.guess && changed(dawn) && dawn.start < three + 5.5 * HOUR && !apart(spot, dawn.option.from))
    return { kind: 'bed', spot: dawn.option.from, early: dawn }
  const tonight = addDays(istDate(three), -1)
  const pages = plan.days.flatMap((d) => (d.type === 'trip' ? [d] : []))
  const rest = pack.days.filter((d) => !pages.some((x) => x.src === d)).map((src) => ({ src, date: src.date }))
  const near = [...pages, ...rest]
    .filter((d) => d.src.stay?.lat != null && !isBerth(d.src) && !apart(spot, d.src.stay))
    // Stranded at a stand, he sleeps beside it, not in the bed of the next town that he did not reach.
    .filter(
      (d) =>
        (!stood && !changing) || (stood && missed?.option?.mode === 'flight') || (d.src.stay ? (kmTo(spot, d.src.stay) ?? 0) : 99) <= 10,
    )
    .sort((a, b) => Math.abs(daysBetween(tonight, a.date)) - Math.abs(daysBetween(tonight, b.date)))
  const unsure = legs.find((m) => m.guess && m.start > at && m.start < three + 24 * HOUR)
  return { kind: 'bed', spot, day: near[0]?.src, ...(unsure ? { unsure } : {}) }
}

export interface Focus {
  current?: Moment
  next?: Moment
  later: Moment[]
  /** The next leg that cannot be caught. Nothing after it is true until that is settled. */
  stuck?: Moment
}
/** The tick for "I have arrived". The one for "I am on it" is the key itself. */
export const offKey = (m: Moment) => `${m.key}.off`
/** When it is likely to come in: on paper, or as late as it has been these weeks. What he says himself counts more. */
export function inBy(m: Moment): number {
  const late = m.option?.lately
  return !late || m.delay || m.guess || m.own ? m.end : usual(m.end, late)
}
/** An hour of the clock near the written end, never before it. */
function usual(end: number, late: string): number {
  const t = istToMs(istDate(end), late)
  return Math.max(end, t < end - 12 * HOUR ? t + 24 * HOUR : t > end + 12 * HOUR ? end : t)
}
const ARRIVE = /^(get (down|off)|arrive|likely real arrival)\b/i
/** Only where to get down, and by when: after that nothing is left to do in it. */
const NOTHING_MORE = /^(get (down|off)|arrive|likely real arrival)\b[^.]*\.?( (the timetable|on paper|the stop)\b.*)?$/i
export function focusAt(list: Moment[], at: number, done: ReadonlySet<string>): Focus {
  // It stays until he settles it. Forgetting it after a day would put him in two towns at once.
  const stuck = brokenAt(list, (m) => !done.has(m.key))
  const real = list.filter((m) => !m.cannot && (!stuck || m.n < stuck.n))
  const open = real.filter((m) => !done.has(m.key))
  // "I am on it" does not end a journey, it begins one. It lasts until the train is really in, or until he says that he got off.
  const aboard = (m: Moment) =>
    Boolean(m.leg) &&
    !done.has(offKey(m)) &&
    m.start <= at &&
    inBy(m) > at &&
    // Whoever has ticked something at the other end has arrived.
    !real.some((x) => x.n > m.n && x.start >= m.end && done.has(x.key))
  // Past its hour on paper, but these weeks it comes in later: what was planned for the other end has not begun yet.
  const behind = real.findLast((m) => m.option?.lately !== undefined && m.end <= at && inBy(m) > at && aboard(m))
  // The latest thing that has started and is not over. An unticked step does not block the ones after it.
  let current = behind ?? real.filter((m) => aboard(m) || (!done.has(m.key) && !done.has(offKey(m)) && m.start <= at && m.end > at)).at(-1)
  // "Sleep. Alarm at 04:45" is over once it has rung. Then he is a man in a train who wants to know when it comes in.
  const rang = current && !current.leg && current.item.kind === 'sleep' && current.item.text.match(/alarms?\b[^.]*?(\d\d:\d\d)/i)?.[1]
  const awake = rang ? real.filter(aboard).at(-1) : undefined
  if (current && rang && awake) {
    const t = istToMs(istDate(at), rang)
    if (t <= at && at < t + 8 * HOUR && current.start < t) current = awake
  }
  // He has said that he got off. "Get down there in 40 minutes" would not believe him, and what to do on the platform is for now.
  const off = real.filter((m) => m.leg && done.has(offKey(m))).at(-1)
  const then = off && real.find((m) => m.leg && m.n > off.n)
  const step = off && real.find((m) => m.n > off.n && !m.leg && !m.item.anywhere && ARRIVE.test(m.item.text) && !(then && m.n > then.n))
  const here = step && step.start > at && step.start < off.end + 3 * HOUR && !done.has(step.key)
  const idle = here && NOTHING_MORE.test(step.item.text)
  // What was meant for the hours on board is over too.
  const ahead = open.filter((m) => m.start > at && !(here && m.n > off.n && m.n <= step.n && !m.item.anywhere))
  if (here && !idle && !current?.leg) return { current: step, next: ahead[0], later: ahead.slice(1, 5), ...(stuck ? { stuck } : {}) }
  return { current, next: ahead[0], later: ahead.slice(1, 5), ...(stuck ? { stuck } : {}) }
}

/** A broken journey whose hour is long gone. The ways out are old news: the question is where he is now. */
export const lostTrack = (f: Focus, at: number): boolean =>
  Boolean(f.stuck && (f.stuck.cannot?.why === 'lost' || at > Math.max(f.stuck.start, f.stuck.cannot?.arrives ?? 0) + 18 * HOUR))
/** Every journey that should be behind him by now, if the written plan is true after all. Ticking them all puts him back on it. */
export const caughtUp = (line: Moment[], at: number, done: ReadonlySet<string>): Moment[] =>
  line.filter((m) => m.leg && !done.has(m.key) && (m.cannot || m.guess) && m.start <= at)

/** The road is behind him: past the last day, and the last journey made. One that broke keeps the trip open, for a week at most. */
export function isOver(plan: Plan, line: Moment[], at: number, done: ReadonlySet<string>): boolean {
  const legs = line.filter((m) => m.leg).sort((a, b) => a.n - b.n)
  const last = legs.at(-1)
  // Home a day early, or an hour after landing: nothing is left to do, whatever the last page says.
  const first = legs[0]?.leg?.primary.from
  const home = last?.leg && last.option && !last.guess && !last.cannot && first && !apart(landing(last.leg, last.option), first)
  if (istDate(at) <= plan.finish && !(home && at >= last.end + HOUR && !brokenAt(line, (m) => !done.has(m.key)))) return false
  if (!last || done.has(last.key)) return true
  if (brokenAt(line, (m) => !done.has(m.key))) return daysBetween(plan.finish, istDate(at)) > 7
  return at >= last.end
}

/**
 * The state he is in at this moment, not the one the day ends in: breakfast in Gangtok is Sikkim even if the night train is not.
 * On the way, the second half of a journey belongs to where it goes.
 */
export function stateAt(list: Moment[], at: number, done?: ReadonlySet<string>): StateCode | undefined {
  let s: StateCode | undefined
  const stop = brokenAt(list, (m) => !done?.has(m.key))?.n ?? Number.POSITIVE_INFINITY
  // Nobody knows its hour, and he has not said that he is on it: he is still where it leaves from, whatever the page has for the evening there.
  const waits = list.find(
    (m) => m.guess && m.leg && m.option?.mode === 'flight' && !done?.has(m.key) && !list.some((x) => x.n > m.n && done?.has(x.key)),
  )
  for (const m of list) {
    if (m.start > at) break
    if (waits && m.n >= waits.n) continue
    if (m.n >= stop || (m.cannot && !done?.has(m.key))) continue
    if (m.item.state && !m.cannot) s = m.item.state
    // Half-way there he is in the next state. With a change on the way, the first half begins where the second train does.
    const off = m.change ? (m.change.leaves ?? m.change.at) : m.start
    if (m.change && m.option?.via && !m.cannot && at >= m.change.at) s = m.option.via
    // Through the night a train is in the first state for most of the way.
    if (m.leg && at >= off + (m.end - off) * (m.end - off > 10 * HOUR ? 0.8 : 0.5))
      s = (m.cannot ? undefined : m.option?.ends) ?? m.leg.states.at(-1) ?? s
  }
  return s ?? list.find((m) => m.item.state)?.item.state
}

/** The town he stands in, for the name under a photo. A state can have two of them on one journey. */
export function townAt(list: Moment[], at: number, state: StateCode): string | undefined {
  const m = list.filter((x) => x.leg && x.option && !x.cannot && x.end <= at).at(-1)
  if (!m?.leg || m.leg.states.at(-1) !== state) return undefined
  return (m.option === m.leg.primary ? m.leg.to : goalOf(m)).split(' (')[0]
}

/** He is on a journey of two parts, and the second one still has to leave: from there, at that hour. It is what comes next for him. */
export function secondPart(
  list: Moment[],
  at: number,
): { m: Moment; spot: Spot; from: string; at: number; leaves: number; by: number; wake: number; night: boolean; to: string } | undefined {
  for (const m of list) {
    const c = m.change
    if (!c?.leaves || m.cannot || !m.leg || !m.option || m.start > at || at >= (c.gone ? m.end : c.leaves)) continue
    // A second flight shuts its counter long before it leaves. The alarm counts from there, not from the departure.
    const fly = m.option.mode === 'flight' && /airport/i.test(c.spot.name)
    const by = c.leaves - (fly ? 2 * HOUR : HOUR / 2)
    return {
      m,
      spot: c.spot,
      from: c.from ?? c.spot.name,
      at: c.at,
      leaves: c.leaves,
      by,
      wake: by - (fly ? HOUR : HOUR / 2),
      night: istDate(c.leaves) !== istDate(c.at),
      to: landing(m.leg, m.option).name,
    }
  }
}
/** He said that it is cancelled. The ticket and the plan keep it, but nobody is sent to the station for it. */
export const setCalled = (ops: PlanOp[], plan: Plan, m: Moment): PlanOp[] =>
  m.leg
    ? [
        ...ops.filter((x) => !(x.kind === 'delay' && x.legId === m.leg?.id)),
        { kind: 'dead', id: `dead-${m.leg.id}-${m.date}`, legId: m.leg.id, option: plan.options[m.leg.id] ?? 0, date: m.date },
      ]
    : ops
/** The leg he means when he says "it broke": the one he is on or has just missed, and the one after it. */
export function legsInHand(list: Moment[], at: number, done: ReadonlySet<string>): { gone?: Moment; next?: Moment } {
  // "I am on it" begins a journey. It can still be late, until he says that he got off.
  const settled = (m: Moment) => done.has(offKey(m)) || list.some((x) => x.n > m.n && done.has(x.key))
  const legs = list.filter((m) => m.leg && !m.cannot && !m.own && !settled(m))
  return {
    // These weeks a train comes in hours after its time on paper. As long as he has not said that he is there, he may still sit in it.
    gone: legs.filter((m) => m.start <= at && at < Math.max(inBy(m), m.end) + (m.option?.mode === 'train' ? 6 : 3) * HOUR).at(-1),
    next: legs.find((m) => m.start > at && !done.has(m.key)),
  }
}

export interface Way {
  option: number
  /** 0 on its own day, 1 the day after. */
  later: number
  o: LegOption
  /** null: it goes when it is full, or nobody publishes a time. */
  leaves: number | null
  arrives: number | null
  /** No timetable, but he can sit in it about then: the next one of many, or a cab after the call. */
  about?: number
  /** When it comes in on paper, if it is usually later than that. */
  paper?: number
}
/** Every known way to travel a leg that leaves after `after`: today first, then what goes all day, then tomorrow. */
export function waysOn(
  pack: TripPack,
  leg: Leg,
  date: string,
  after: number,
  not?: { option: number; later: number },
  /** Where he is, if not at the usual place, and the train he is sitting in. */
  him: { at?: Spot; aboard?: string | null; moved?: number; planned?: number; called?: ReadonlySet<string>; coming?: boolean } = {},
): Way[] {
  const out: Way[] = []
  const at = him.at ?? leg.primary.from
  // Asked a day or two after it was planned, "today" and "tomorrow" are other days.
  const gone = Math.max(0, daysBetween(date, istDate(after)))
  const today = addDays(date, gone)
  const dark = Boolean(leg.latest && after > istToMs(today, leg.latest))
  // Changed the evening before, or in the night: it goes at the hour of the ride it stands for, not twenty minutes after this tap.
  const ahead = him.coming || istDate(after) < today || Number(istTime(after).slice(0, 2)) < 5
  const usualHour = him.planned !== undefined && him.planned > after ? istTime(him.planned) : (leg.primary.dep ?? '07:30')
  for (const later of gone ? [gone - 1, gone, gone + 1] : [0, 1])
    for (const [option, o0] of [leg.primary, ...leg.planB].entries()) {
      const day = addDays(date, later)
      // What was cancelled is no way out, however often he asks.
      if (him.called?.has(calledKey(leg.id, option, day))) continue
      const b = boards(o0, later + (him.moved ?? 0))
      // The hour is from his own ticket, and that is for one day. Nobody knows when it flies on another.
      const o = b.onTicket && b.mode === 'flight' && later > 0 ? { ...b, dep: null, arr: null } : b
      // The one he missed goes again in a few minutes, until the last one of the day.
      const again = Boolean(o.till && later === gone && after + 10 * MIN < istToMs(day, o.till) && !(leg.latest && dark))
      if (not && not.option === option && not.later === later && !again) continue
      const own = departure(o, day)
      // On another day it begins in the morning, not at the hour I had chosen for the first one.
      const dawn = o.till && o.since && later > 0 ? istToMs(day, o.since) : null
      const goes = (again && own !== null && own <= after) || dawn !== null ? null : own
      if (!o.reach && apart(at, o.from)) continue
      // Staying in his berth is only a way out while he is still in it.
      // A flight he cannot reach two hours before it leaves is no way out.
      // Nor is a train at the other end of the city.
      const far = (kmTo(at, o.from) ?? 0) > 3
      const need = o.mode === 'flight' || far ? changeNeeds(at, o) - (far ? 30 * MIN : 0) : 0
      const inside = o.rescue && him.aboard && him.aboard === o.number && (arrival(o, day) ?? 0) > after
      // After the last bus of the evening, "goes all day" means tomorrow. A cab can be called at any hour.
      // Written for the morning after: asked days later, the one of this morning sits on the day before.
      const lag = gone > 0 && own === null ? Math.min(gone, o.depDayOffset ?? 0) : 0
      const night =
        after >
        istToMs(
          leaves(o, addDays(today, -lag)),
          o.mode === 'flight' ? '16:00' : o.mode === 'cab' ? '23:59' : timeUnknown(o) ? '22:00' : '21:00',
        )
      if (
        goes === null
          ? later !== gone - lag + Number(!again && (dark || night || Boolean(o.till && after + 10 * MIN >= istToMs(today, o.till))))
          : goes <= after + need && !inside
      )
        continue
      if (goes !== null && leg.latest && goes > istToMs(day, leg.latest)) continue
      // It leads to a train that will not wait. Too late for it is too late for this.
      if (o.before && after > istToMs(day, o.before)) continue
      // "The same train tomorrow" is already in the list as its own option.
      if (out.some((w) => goes !== null && w.leaves === goes && w.o.number === o.number)) continue
      if (goes !== null && (runsOn(o.runs, leaves(o, day)) === false || fogHit(pack.fog, o, leaves(o, day), leaves(o, wrote(leg)))))
        continue
      // A cab is there half an hour after the call, the next of many a little sooner. That is as good as a timetable.
      const wait = again || o.mode === 'shared-taxi' ? 20 : 30
      const round = (t: number) => Math.ceil(t / (5 * MIN)) * 5 * MIN
      const about =
        goes !== null || timeUnknown(o) || o.mode === 'train'
          ? undefined
          : later === gone
            ? ahead
              ? Math.max(istToMs(day, usualHour > '05:00' ? usualHour : '07:30'), after + wait * MIN)
              : Math.max(dawn ?? 0, round(after + wait * MIN))
            : (dawn ?? istToMs(day, '07:30'))
      const paper = goes === null ? null : arrival(o, day)
      const arrives =
        paper !== null
          ? o.lately && !o.onward
            ? usual(paper, o.lately)
            : paper
          : goes === null && o.onward?.dep && o.onward.arr && !timeUnknown(o)
            ? arrival(o, day)
            : o.durationMin && !(o.onward && goes === null)
              ? (goes ?? about ?? Number.NaN) + o.durationMin * MIN || null
              : null
      out.push({
        option,
        later,
        o,
        leaves: goes,
        arrives,
        ...(about === undefined ? {} : { about }),
        ...(paper !== null && arrives !== null && arrives > paper ? { paper } : {}),
      })
    }
  const rank = (w: Way) => w.leaves ?? w.about ?? (w.later > gone ? istToMs(addDays(today, 1), '08:00') : after + 5 * 3600_000)
  return out.sort((a, b) => rank(a) - rank(b))
}
/** Flights that still leave today, but his bag would come too late for them. Only the airline's desk can say yes. */
export function lastCall(
  pack: TripPack,
  leg: Leg,
  date: string,
  after: number,
  called?: ReadonlySet<string>,
  at: Spot = leg.primary.from,
): Way[] {
  return [leg.primary, ...leg.planB].flatMap((o, option): Way[] => {
    const goes = departure(o, date)
    if (o.mode !== 'flight' || goes === null || goes <= after + 25 * MIN || goes > after + changeNeeds(at, o)) return []
    if ((kmTo(at, o.from) ?? 99) > 3 || called?.has(calledKey(leg.id, option, date)) || deadOn(pack, leg, o, date)) return []
    return [{ option, later: 0, o, leaves: goes, arrives: arrival(o, date) }]
  })
}
/** The name of a sight out of the words of its step. */
const sightSay = (text: string) =>
  text
    // A full stop or a colon ends it, but not the one inside "17:00".
    .replace(/[.:](?!\d).*$/s, '')
    .replace(/^if you [^,]*,\s*/i, '')
    .replace(/^see (the )?/i, '')
    .replace(/\s+(before|until|by|at|from) \d{1,2}[:.]\d\d.*$/i, '')
/** The sights still ahead, by the step of the page they stand on. */
export function sightsOf(line: Moment[], from: number): Map<string, string> {
  const towns = line.flatMap((m) => (m.leg ? [m.leg.from, m.leg.to] : []))
  return new Map(
    line.flatMap((m) => {
      if (m.leg || m.item.kind !== 'see' || m.start < from) return []
      const { place, text } = m.item
      // The name of the town itself is no sight. Then the words of the step say it.
      return [[m.key, place && !towns.some((t) => t.includes(place)) ? place : sightSay(text)] as const]
    }),
  )
}
/** Which of them are not in the other plan any more. */
export const gapsIn = (were: Map<string, string>, line: Moment[]): string[] => {
  const has = new Set(line.map((m) => m.key))
  return [...new Set([...were].flatMap(([k, name]) => (has.has(k) ? [] : [name])))]
}

/** What he loses between two plans: states that stop counting, and sights he still had before him. */
export function lossOf(pack: TripPack, was: PlanOp[], now: PlanOp[], at: number): { short: StateCode[]; misses: string[] } {
  const [a, b] = [buildPlan(pack, was), buildPlan(pack, now)]
  return { short: b.short.filter((s) => !a.short.includes(s)), misses: gapsIn(sightsOf(moments(pack, a), at), moments(pack, b)) }
}

export interface Choice extends Way {
  /** States that no longer count if he takes this one, and the sights there is no time for any more. */
  short: StateCode[]
  misses: string[]
  /** A ride further on that was out of reach before this question, and still is. */
  still?: Moment
  /** The next journey that is gone if he takes this one. */
  breaks?: Moment
  /** The next journey is gone, but this one catches the trip up again, and everything after it stands. */
  mend?: Way
  /** So late that he only gets there to turn round: hours left, where the plan had a night. */
  turn?: number
  /** Nobody knows if it goes, or when. */
  weak: boolean
  /** He has the ticket already. */
  held?: boolean
}
/**
 * The same ways, best first. A ticket he already holds beats everything. After that, best is what keeps the rest of the trip whole, then what loses no state, then what surely goes,
 * and only then what leaves first. Tired and in a hurry he takes the top one, so the top one has to be right.
 */
export function choices(
  pack: TripPack,
  ops: PlanOp[],
  m: Moment,
  after: number,
  not?: { option: number; later: number },
  him: { at?: Spot; aboard?: string | null; holds?: ReadonlySet<number>; done?: ReadonlySet<string> } = {},
): Choice[] {
  const leg = m.leg
  if (!leg) return []
  // Each change is worked out once, however many questions are asked about it.
  const seen = new Map<PlanOp[], { plan: Plan; line: Moment[] }>()
  const open = (o: PlanOp[]) => {
    const had = seen.get(o)
    if (had) return had
    const plan = buildPlan(pack, o)
    const now = { plan, line: moments(pack, plan) }
    seen.set(o, now)
    return now
  }
  const lineOf = (o: PlanOp[]) => open(o).line
  // He asks today about a ride from a town he reaches only tomorrow. What leaves there before he comes is no way on.
  const before = lineOf(ops)
    .filter((x) => x.leg && x.option && !x.cannot && x.n < m.n)
    .sort((a, b) => a.n - b.n)
    .at(-1)
  const spot = before?.leg && before.option && !before.own ? landing(before.leg, before.option) : undefined
  const waits =
    before &&
    spot &&
    before.end > after &&
    (!him.at || !apart(him.at, spot)) &&
    !him.done?.has(offKey(before)) &&
    !apart(spot, leg.primary.from)
  const from = waits ? before.end : after
  const gone = (o: PlanOp[]) => lineOf(o).filter((x) => x.cannot && x.leg && x.leg.id !== leg.id && x.start > after - 12 * HOUR)
  const had = new Set(gone(ops).map((x) => x.leg?.id))
  const stay = (o: PlanOp[]) => {
    const l = lineOf(o)
    const me = l.find((x) => x.leg?.id === leg.id)
    const next = me && l.find((x) => x.leg && x.n > me.n)
    return me && next && !next.cannot && !next.guess ? next.start - me.end : null
  }
  const meant = stay(ops.filter((x) => !((x.kind === 'option' || x.kind === 'delay') && x.legId === leg.id)))
  const { called } = buildPlan(pack, ops)
  const were = sightsOf(lineOf(ops), from)
  // Every way in the words of the day it goes: "search for the 3rd" beside a flight on the 4th would send him to the wrong page.
  const home = open(ops).plan.days.find((d) => d.type === 'trip' && legsOn(pack, d.src).includes(leg))
  const base = home?.type === 'trip' ? addDays(home.date, daysBetween(home.src.date, leg.date)) : m.date
  const speak = (w: Way): LegOption => retold(w.o, leg.said ?? wrote(leg), addDays(base, w.later))
  const list = waysOn(pack, leg, m.date, from, not, {
    ...him,
    // He is not there yet, so nobody calls a cab for him now: it goes at the hour that was meant.
    ...(waits ? { at: spot, coming: true } : {}),
    called,
    moved: movedOf(ops, leg.id),
    ...(m.cannot ? {} : { planned: m.start }),
  }).map((w): Choice => {
    const own = takeWay(ops, leg.id, w)
    const left = meant !== null && meant > 12 * HOUR ? stay(own) : null
    const turn = left !== null && left < 4 * HOUR ? left : undefined
    const fresh = (o: PlanOp[]) => gone(o).find((x) => !had.has(x.leg?.id) && x.start < after + 96 * HOUR)
    const breaks = fresh(own)
    const still = gone(own).find((x) => had.has(x.leg?.id) && x.n > m.n && x.start < after + 96 * HOUR)
    const mend =
      breaks?.leg && w.arrives !== null
        ? waysOn(pack, breaks.leg, breaks.date, w.arrives + HOUR, undefined, { at: landing(leg, w.o), called }).find((x) => {
            const on = breaks.leg && takeWay(own, breaks.leg.id, x)
            return on && x.leaves !== null && !x.o.full && (!x.o.unsure || breaks.leg?.primary.unsure) && !x.o.loses?.length && !fresh(on)
          })
        : undefined
    const held = w.later === 0 && him.holds?.has(w.option)
    const then = open(mend && breaks?.leg ? takeWay(own, breaks.leg.id, mend) : own)
    return {
      ...w,
      o: speak(w),
      short: then.plan.short.filter((s) => !open(ops).plan.short.includes(s)),
      misses: gapsIn(were, then.line),
      breaks,
      ...(still ? { still } : {}),
      ...(mend ? { mend } : {}),
      ...(turn === undefined ? {} : { turn }),
      ...(held ? { held } : {}),
      weak: w.leaves === null && (w.o.confidence === 'unverified' || timeUnknown(w.o) || w.arrives === null),
    }
  })
  const worth = (c: Choice) =>
    (c.breaks ? (c.mend ? 40 : 100) : c.turn !== undefined ? 60 : 0) +
    10 * (c.o.loses?.length ?? 0) +
    // A state he only drives through now is a loss too, but a ride that surely goes stands before one that may not.
    1.5 * c.short.length +
    // Every berth was taken. That is a hope, not a way on: it stands behind whatever has a seat for him.
    (c.held ? 0 : c.o.full ? (reservedOnly(c.o) ? 400 : 95) : c.o.unsure ? 1 : 0) +
    (c.weak ? 2 : 0) +
    // A bus in half an hour, from a stop that stands only on a ticket he does not have: the one after it is the surer one.
    (!c.held && c.o.mode === 'bus' && c.o.book.rule !== 'on-the-spot' && c.leaves !== null && c.leaves < after + 40 * MIN ? 0.5 : 0) +
    // It starts in another town. First whatever can fetch him where he stands.
    (c.o.reach && apart(him.at ?? leg.primary.from, c.o.from) ? 3 : 0) -
    (c.held && !c.o.loses?.length ? 200 : 0)
  // Missed: what arrives first stands first. Still ahead: there is time, so the order I wrote down before the trip counts.
  // Hours late, the one written first is not the point any more: he wants to get there.
  const early = m.start > after && !m.cannot && (m.delay ?? 0) < 120
  // Equally good, the one that is there first is the better one, even if another leaves earlier.
  const there = (c: Choice) => c.arrives ?? (c.leaves ?? c.about ?? after + 5 * HOUR) + 12 * HOUR
  return list.sort((a, b) => worth(a) - worth(b) || (early ? a.later - b.later || a.option - b.option : there(a) - there(b)))
}
/**
 * Nobody knows when the first way in the list goes, and a full train that takes people without a berth leaves within the hour and a half.
 * It stays behind in the list, but he has to hear of it now: the other one can still be looked up when it has left.
 */
export function leavesFirst(list: Choice[], now: number): Choice | undefined {
  if (!list[0] || list[0].held || list[0].leaves !== null) return undefined
  return list.find(
    (c) =>
      c.leaves !== null && c.leaves > now && c.leaves - now < 90 * MIN && c.o.full && !c.breaks && !c.o.loses?.length && !reservedOnly(c.o),
  )
}
/** His ride is hours late and has not left yet. Something else that surely goes and is there clearly sooner, if there is one. */
export function sooner(pack: TripPack, ops: PlanOp[], m: Moment, now: number): Choice | undefined {
  if (!m.leg || (m.delay ?? 0) < 120 || m.start <= now || m.cannot) return undefined
  const { options } = buildPlan(pack, ops)
  return choices(pack, ops, m, now + 30 * MIN, { option: options[m.leg.id] ?? 0, later: 0 }).find(
    (w) => !w.breaks && !w.weak && !w.o.full && !w.o.loses?.length && w.arrives !== null && w.arrives < m.end - 45 * MIN,
  )
}
/** In at four in the morning: the bed of the night before is the one he goes to now. "Tonight" is another one already. */
export function bedNow(line: Moment[], at: number): TripDay | undefined {
  const hour = Number(istTime(at).slice(0, 2))
  if (hour < 3 || hour >= 11) return undefined
  const came = line.filter((m) => m.leg && !m.cannot && m.end <= at + 30 * MIN).at(-1)
  if (!came || came.end < istToMs(istDate(at), '00:00')) return undefined
  const step = line.find(
    (m) => !m.leg && m.n > came.n && m.start <= at + 45 * MIN && m.end > at && (m.item.kind === 'sleep' || ROOM_IN.test(m.item.text)),
  )
  // The page he set out from has a bed too, and that one is hundreds of kilometres behind him.
  const there = came.leg && came.option ? landing(came.leg, came.option) : undefined
  if (step?.day.stay && !isBerth(step.day) && !(there && apart(there, step.day.stay))) return step.day
  // In the middle of the night after a late train: the bed of the town he came to, not the one of tomorrow.
  const asleep = there && line.some((m) => m.key.endsWith('.sleep') && m.n > came.n && m.start <= at && m.end > at)
  return asleep ? line.find((m) => m.day.stay?.lat != null && !isBerth(m.day) && !apart(there, m.day.stay))?.day : undefined
}
/** He got up in the dark for a train that left without him. The room he slept in is still his until the morning. */
export function lastBed(plan: Plan, line: Moment[], at: number): TripDay | undefined {
  if (Number(istTime(at).slice(0, 2)) >= 8) return undefined
  const day = plan.days.find((d) => d.type === 'trip' && d.date === addDays(istDate(at), -1))
  const next = line.find((m) => m.leg && m.option && !m.cannot && m.start > at)
  if (day?.type !== 'trip' || day.src.stay?.lat == null || isBerth(day.src) || !next?.option) return undefined
  return apart(day.src.stay, next.option.from) ? undefined : day.src
}
/** Leaves before the first choice does: a different plan for the day, not a rescue. */
export function isEarlier(leg: Leg, o: LegOption): boolean {
  const first = departure(leg.primary, leg.date)
  const own = departure(o, leg.date)
  return !o.rescue && first !== null && own !== null && own < first
}
export const setOption = (ops: PlanOp[], legId: string, option: number, later = 0): PlanOp[] => [
  ...ops.filter((x) => !((x.kind === 'option' || x.kind === 'delay') && x.legId === legId)),
  { kind: 'option', id: `opt-${legId}`, legId, option, later },
]
const movedOf = (ops: PlanOp[], legId: string) => ops.reduce((n, x) => (x.kind === 'option' && x.legId === legId ? (x.later ?? 0) : n), 0)
/** What he takes now. One without a timetable gets the hour at which he can sit in it, so that it does not count as gone or as moving before that. */
export const takeWay = (ops: PlanOp[], legId: string, w: Pick<Way, 'option' | 'later' | 'about' | 'arrives'>): PlanOp[] =>
  // The ways count from the day it sits on now. Missed a second time, that day has moved already.
  setOption(ops, legId, w.option, w.later + movedOf(ops, legId)).map((x) =>
    x.kind === 'option' && x.legId === legId && w.about !== undefined
      ? {
          ...x,
          loose: true,
          dep: istTime(w.about),
          ...(w.arrives !== null && istDate(w.arrives) === istDate(w.about) ? { arr: istTime(w.arrives) } : {}),
        }
      : x,
  )
/** The second train of this journey is another one now. The first one stays as it was. */
export const setSecond = (ops: PlanOp[], plan: Plan, legId: string, on: Second): PlanOp[] => [
  ...ops.filter((x) => !(x.kind === 'option' && x.legId === legId)),
  { kind: 'option', id: `opt-${legId}`, legId, option: plan.options[legId] ?? 0, later: plan.later[legId] ?? 0, on },
]
export interface SecondWay extends Second {
  leaves: number
  arrives: number
  note?: string
}
/** What still leaves from the town where he changes. Never anything from the town he started in. */
export function secondWays(pack: TripPack, m: Moment, after: number): SecondWay[] {
  const leg = legOf(pack, m.leg?.id)
  const all = leg && [leg.primary, ...leg.planB]
  const own = all?.find((o) => o.onward && o.name === m.option?.name && o.number === m.option?.number)
  const via = own?.onward
  if (!leg || !own || !via) return []
  const off = leaves(own, m.date)
  const other = off !== leaves(own, wrote(leg)) ? `Seen for ${prettyDate(leaves(own, wrote(leg)))}. Check on NTES if it runs today.` : ''
  const known = [
    ...(via.dep && via.arr
      ? [{ name: 'The one in the plan', from: via.from, dep: via.dep, arr: via.arr, note: '', ...via, next: undefined, to: undefined }]
      : []),
    ...(via.next ?? []),
  ]
  const out = known.map((x) => ({
    name: x.name,
    from: x.from,
    dep: x.dep as string,
    depDay: x.depDayOffset ?? 0,
    arr: x.arr as string,
    arrDay: x.arrDayOffset ?? 0,
    note: [x.note, other].filter(Boolean).join(' ') || undefined,
  }))
  const first = via.dep && via.arr ? out[0] : undefined
  if (first)
    out.push({
      ...first,
      name: 'The same one, a day later',
      depDay: first.depDay + 1,
      arrDay: first.arrDay + 1,
      note: 'Check first if it runs that day.',
    })
  return out
    .map((x) => ({ ...x, leaves: istToMs(addDays(off, x.depDay), x.dep), arrives: istToMs(addDays(off, x.arrDay), x.arr) }))
    .filter((x) => x.leaves > after + MIN_CHANGE)
    .sort((a, b) => a.leaves - b.leaves)
}
/** He looked the time up. From now on the plan counts with it. */
export const setTimes = (ops: PlanOp[], plan: Plan, legId: string, dep: string, arr?: string): PlanOp[] => [
  ...ops.filter((x) => !(x.kind === 'option' && x.legId === legId)),
  {
    kind: 'option',
    id: `opt-${legId}`,
    legId,
    option: plan.options[legId] ?? 0,
    later: plan.later[legId] ?? 0,
    dep,
    ...(arr ? { arr } : {}),
  },
]
export const setDelay = (ops: PlanOp[], legId: string, mins: number, from: Late): PlanOp[] => [
  ...ops.filter((x) => !(x.kind === 'delay' && x.legId === legId)),
  ...(mins > 0 ? [{ kind: 'delay', id: `late-${legId}`, legId, mins, from } as const] : []),
]

/** How early to be standing there. Generous on purpose: fog, crowds and wrong platforms are normal. */
export function beThereBy(m: Moment): number | null {
  const mode = m.option?.mode
  const own = m.option && departure(m.option, m.date)
  if (!mode || !own) return null
  // A late train is late at the platform too, but only if it left its first station late.
  // An airline keeps its counter hours, and a late flight can become less late.
  const go = m.delay && m.start > own && mode !== 'flight' ? m.start : own
  if (m.option?.there && (!m.delay || mode === 'flight')) {
    const t = istToMs(istDate(own), m.option.there)
    return t > own ? t - 24 * HOUR : t
  }
  const lead = { train: 40, bus: 30, flight: 120, 'shared-taxi': 30, cab: 5, ferry: 25, local: 10 }[mode]
  return go - lead * 60_000
}

/** The same, but never before the journey that brings him there has arrived. */
export function byWhen(line: Moment[], m: Moment): number | null {
  const early = beThereBy(m)
  if (early === null) return null
  const before = line.filter((x) => x.leg && !x.cannot && x.n < m.n).at(-1)
  return before && before.end > early && before.end < m.start ? before.end : early
}

// ---------- does it still run? ----------

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const DAY_RE = 'mon|tue|wed|thu|fri|sat|sun'
/** Reads "daily", "Mon,Thu", "Mon-Sat", "not Tue", "daily except Tue". Anything it is not sure of is null, never a guess. */
export function runsOn(runs: string | null | undefined, date: string): boolean | null {
  const s = (runs ?? '').trim().toLowerCase()
  if (!s) return null
  // "seen 15,16,17 Jan" or "listed for 3 Jan" says what someone saw, not when it runs.
  if (/\b(seen|listed|not confirmed|unknown)\b/.test(s)) return null
  const today = dowOf(date).toLowerCase()
  const no = s.match(new RegExp(`\\b(?:not|except|excluding|no)\\b(?: on)?\\s+((?:(?:${DAY_RE})[a-z]*[\\s,&]*(?:and\\s+)?)+)`))
  if (no?.[1]) return !(no[1].match(new RegExp(DAY_RE, 'g')) ?? ([] as string[])).includes(today)
  if (/^(daily|every day)\b/.test(s)) return /\b(not|except|only)\b/.test(s) ? null : true
  const week: string[] = WEEK
  const on = new Set<string>()
  const rest = s.replace(new RegExp(`\\b(${DAY_RE})[a-z]*\\s*(?:-|–|to)\\s*(${DAY_RE})[a-z]*`, 'g'), (_, a: string, b: string) => {
    for (let i = week.indexOf(a), n = 0; n < 7; i = (i + 1) % 7, n++) {
      on.add(week[i] ?? '')
      if (week[i] === b) break
    }
    return ' '
  })
  for (const d of rest.match(new RegExp(`\\b(${DAY_RE})`, 'g')) ?? []) on.add(d)
  return on.size ? on.has(today) : null
}
export function originOffset(o: LegOption, legDate: string): number {
  return o.book.originDate ? daysBetween(o.book.originDate, legDate) : 0
}
export function fogHit(fog: FogCancellation[], o: LegOption, boardDate: string, legDate: string): string | null {
  if (o.mode !== 'train' || !o.number) return null
  const origin = addDays(boardDate, -originOffset(o, legDate))
  for (const f of fog) {
    if (f.train !== o.number) continue
    const [a, b] = f.dateRange ?? []
    if ((a && origin < a) || (b && origin > b)) continue
    const on = (f.cancelledOn ?? '').toLowerCase()
    const listsDates = /\d{4}-\d{2}-\d{2}/.test(on)
    if (listsDates ? on.includes(origin) : /all|daily|every|full/.test(on) || on.includes(dowOf(origin).toLowerCase()))
      return `${o.number} is on the fog cancellation list for ${prettyDate(origin)} (counted from where it starts).`
  }
  return null
}

/** A sentence that names a day or a date was true for the day it was written for. */
const DATED = /\b\d{1,2}(?:st|nd|rd|th)?(?:(?:,| and| to|-) ?\d{1,2})* (?:Dec|Jan)|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/
const TATKAL_ON = /\s*[^.]*\bTatkal on (?:[A-Z][a-z]{2} )?(\d{1,2}) (Dec|Jan)\b[^.]*\./g
/** What was noted about a journey. Once it has moved to another day, a note with a date in it says which day it was written for. */
export function notesOn(o: LegOption, leg: Leg, date: string, list: string[] = o.warnings ?? [], at?: number): string[] {
  const [own, now] = [leaves(o, wrote(leg)), leaves(o, date)]
  // "Your chance is Tatkal on Saturday" is no advice on Sunday.
  // "Only if you give up the day there": that day is behind him when it leaves a day later.
  const still = now > own ? list.filter((w) => !/^only if you give up the day\b/i.test(w)) : list
  const notes =
    at === undefined
      ? still
      : still.map((w) =>
          w.replace(TATKAL_ON, (all, d: string, mon: string) => {
            const year = Number(wrote(leg).slice(0, 4)) - Number(mon === 'Dec' && wrote(leg).slice(5, 7) === '01')
            const day = `${year}-${mon === 'Dec' ? '12' : '01'}-${d.padStart(2, '0')}`
            return istToMs(day, '12:00') < at ? ' Its Tatkal is over.' : all
          }),
        )
  return own === now
    ? notes
    : notes.map((w) =>
        DATED.test(w) || /\b(in time for|catch) the \d\d:\d\d/.test(w)
          ? `Written for ${prettyDate(own)}, not for ${prettyDate(now)}: ${w}`
          : w,
      )
}

/** Tickets he still holds for journeys that are not in the plan any more. They are money, so they are never hidden. */
export const strays = (tickets: TicketRow[], inPlan: ReadonlySet<string>): TicketRow[] =>
  // One he added himself was never in the plan, so nothing took it out.
  tickets.filter(
    (t) => t.legId && !t.legId.startsWith('own-') && !inPlan.has(t.legId) && (t.status === 'booked' || t.status === 'waitlisted'),
  )

/** Nothing comes back for a seat that has flown. The date on a ticket is the day it leaves. */
export const hasLeft = (t: TicketRow, o: LegOption | undefined, now: number) => Boolean(t.date) && istToMs(t.date, o?.dep ?? '23:59') <= now

export interface PermitNow {
  /** The date to write in the form today, or null if the plan no longer goes there. */
  entry: string | null
  /** The day he is out of that state again. */
  leave: string | null
  moved: boolean
  /** A permit that was made out for the first plan still covers the new days. */
  stillGood: boolean
}
/** Permits carry a date. When the plan moves, the date in the form moves with it. */
export function permitNow(pack: TripPack, plan: Plan, p: Permit): PermitNow {
  const trips = plan.days.flatMap((d) => (d.type === 'trip' ? [d] : []))
  const inside = trips.filter((d) => d.src.states.includes(p.state)).map((d) => d.date)
  if (!inside.length || !entered(plan).includes(p.state)) return { entry: null, leave: null, moved: true, stillGood: false }
  // The border can come the evening before the day that carries the state's name.
  const written = trips.find((d) => pack.days.find((x) => wrote(x) === p.entryOn)?.day === d.src.day)?.date
  const page = [...inside, ...(written ? [written] : [])].sort()[0] as string
  // The ride that brings him in can leave a day later than its page.
  const rides = trips.flatMap((d) =>
    legsOn(pack, d.src, plan).flatMap((l) =>
      l.states.includes(p.state) && !plan.covered.has(l.id)
        ? [addDays(leaves(optionOf(l, plan), sits(plan, d, l)), optionOf(l, plan).arrDayOffset ?? 0)]
        : [],
    ),
  )
  const came = rides.sort()[0]
  const entry = came && came > page ? came : page
  // He leaves on the morning after the last day that carries the state's name.
  const leave = addDays(inside.sort().at(-1) as string, 1)
  const until = p.entryOn && p.coversDays ? addDays(p.entryOn, p.coversDays - 1) : null
  return {
    entry,
    leave,
    moved: Boolean(p.entryOn) && entry !== p.entryOn,
    stillGood: Boolean(p.entryOn && until && entry >= p.entryOn && leave <= until),
  }
}

/** "Ask there on 5 August": on that day he is somewhere else now, or a ride on the way has slipped. */
export function elsewhere(pack: TripPack, plan: Plan, p: Permit, text: string): boolean {
  const named = datesIn(text, p.entryOn ?? pack.startDate)
  if (!named.length) return false
  if (pack.mine || Object.values(plan.later).some((n) => n > 0)) return true
  return named.some((date) => {
    const was = pack.days.find((d) => wrote(d) === date)
    const is = plan.days.find((d) => d.date === date)
    return Boolean(was) && (is?.type !== 'trip' || is.src !== was)
  })
}

export interface PlanProblem {
  day: number
  date: string
  legId?: string
  text: string
  fix?: { option: number; label: string; later?: number; look?: boolean }
  /** Worth knowing, nothing to mend. */
  soft?: boolean
  /** A connection that no longer holds, with what still goes. */
  ways?: Way[]
}
/** Machine check of every leg that moved: running day, fog list, permits that must be re-dated, tickets already bought. */
export function problemsIn(pack: TripPack, plan: Plan, tickets: TicketRow[] = [], now = 0): PlanProblem[] {
  const out: PlanProblem[] = []
  const line = moments(pack, plan)
  const travelled = line.filter((m) => m.leg)
  /** When he is really on the platform for this leg: the end of the one before it. */
  const thereBy = (id: string) => travelled[travelled.findIndex((m) => m.leg?.id === id) - 1]?.end ?? 0
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const leg of legsOn(pack, d.src, plan)) {
      const date = sits(plan, d, leg)
      const works = (o: LegOption) =>
        runsOn(o.runs, leaves(o, date)) !== false && !fogHit(pack.fog, o, leaves(o, date), leaves(o, wrote(leg)))
      const o = optionOf(leg, plan)
      const all = [leg.primary, ...leg.planB]
      for (const ticket of tickets.filter((t) => t.legId === leg.id && (t.status === 'booked' || t.status === 'waitlisted'))) {
        const bought = all[ticket.option]
        if (bought && ticket.option !== (plan.options[leg.id] ?? 0))
          out.push({
            day: d.src.day,
            date,
            legId: leg.id,
            text: `You still hold a ticket for ${optionName(bought)}, ${prettyDate(ticket.date)}. Cancel it if you do not use it.`,
          })
        else if (ticket.date !== leaves(o, date))
          out.push({
            day: d.src.day,
            date,
            legId: leg.id,
            text: `Your ${leg.from} to ${leg.to} ticket is for ${prettyDate(ticket.date)}. Cancel or change it.`,
          })
      }
      const now = plan.options[leg.id] ?? 0
      if (plan.times[leg.id] === undefined && now > 0 && timeUnknown(o))
        out.push({
          day: d.src.day,
          date,
          legId: leg.id,
          text: `${plainName(o)}: I do not know its time. Look it up, book it, and type the time in.`,
        })
      // A new plan that hangs on a train without a free berth is not a plan with nothing to fix.
      const fresh = now > 0 || !pack.days.some((x) => x.timeline.some((i) => i.legId === leg.id))
      if (o.full && fresh && !tickets.some((x) => x.legId === leg.id && x.option === now && x.status === 'booked'))
        out.push({
          day: d.src.day,
          date,
          legId: leg.id,
          soft: true,
          text: `${plainName(o)} was waitlisted in every class when I looked. Hold a confirmed ticket before you change anything.`,
        })
      const reason = deadOn(pack, leg, o, date)
      if (!reason) continue
      // The best stand-in runs that day and can be reached. One that only runs is the second-best answer.
      const reach = (x: LegOption) => (departure(x, date) ?? Number.POSITIVE_INFINITY) - thereBy(leg.id) >= MIN_CHANGE
      // And one that was sold out comes after one with a seat.
      const free = all.findIndex((x, i) => i !== now && works(x) && reach(x) && !x.full && !timeUnknown(x))
      // The same order as on the first screen: a flight whose hour he has to look up stands before a train that was full.
      const open = free >= 0 ? free : all.findIndex((x, i) => i !== now && works(x) && reach(x) && !x.full)
      const good = open >= 0 ? open : all.findIndex((x, i) => i !== now && works(x) && reach(x))
      const alt = good >= 0 ? good : all.findIndex((x, i) => i !== now && works(x))
      out.push({
        day: d.src.day,
        date,
        legId: leg.id,
        text: `${leg.from} to ${leg.to}: ${reason}`,
        fix:
          alt >= 0
            ? {
                option: alt,
                label: all[alt] ? plainName(all[alt]) : 'plan B',
                ...(all[alt] && timeUnknown(all[alt]) ? { look: true } : {}),
              }
            : undefined,
      })
    }
    for (const p of pack.permits) {
      if (!p.needed || !d.src.states.includes(p.state) || out.some((x) => x.text.startsWith(p.name))) continue
      const n = permitNow(pack, plan, p)
      if (!n.entry || !(p.entryOn ? n.moved : d.movedBy)) continue
      out.push({
        day: d.src.day,
        date: d.date,
        text: `${p.name}: you now enter on ${prettyDate(n.entry)}. ${
          n.stillGood
            ? 'One made out for the first date still covers you. If you have not applied yet, write the new date.'
            : 'Check the dates printed on the permit.'
        }`,
        ...(n.stillGood ? { soft: true } : {}),
      })
    }
  }
  for (const s of plan.short) {
    const d = plan.days.findLast((x) => x.type === 'trip' && x.src.states.includes(s))
    if (d?.type === 'trip') out.unshift({ day: d.src.day, date: d.date, soft: true, text: thinSay(line, s, abed(plan)) })
  }
  const inPlan = new Set(plan.days.flatMap((d) => (d.type === 'trip' ? legsOn(pack, d.src, plan).map((l) => l.id) : [])))
  for (const t of strays(tickets, inPlan)) {
    const leg = legOf(pack, t.legId)
    const o = leg && [leg.primary, ...leg.planB][t.option]
    if (hasLeft(t, o, now)) continue
    out.push({
      day: Number.POSITIVE_INFINITY,
      date: t.date,
      text: `You hold a ticket you no longer need: ${o ? optionName(o) : t.title}, ${prettyDate(t.date)}. Cancel it for the refund.`,
    })
  }
  for (const [i, m] of travelled.entries()) {
    const gap = m.start - (travelled[i - 1]?.end ?? 0)
    const touched = (id?: string) => Boolean(id && ((plan.options[id] ?? 0) > 0 || (plan.later[id] ?? 0) > 0 || plan.delays[id]))
    // The same berth goes on: there is nothing to change.
    const sits = travelled[i - 1]?.on === m
    if (
      !sits &&
      !m.cannot &&
      m.leg &&
      m.option?.dep &&
      gap > 0 &&
      gap < 25 * 60_000 &&
      (touched(m.leg.id) || touched(travelled[i - 1]?.leg?.id))
    )
      out.push({
        day: m.day.day,
        date: m.date,
        legId: m.leg.id,
        soft: true,
        text: `Only ${Math.round(gap / 60_000)} minutes to change in ${m.leg.from}. Go earlier if you can.`,
      })
    if (!m.cannot || /dead|unsure|lost/.test(m.cannot.why) || !m.leg || !m.option) continue
    const { from, option, arrives, at, why } = m.cannot
    out.push({
      day: m.day.day,
      date: m.date,
      legId: m.leg.id,
      text: `${optionName(option)} reaches ${why === 'place' || from.primary !== option ? at.name : from.to} at ${istTime(arrives)} on ${prettyDate(istDate(arrives))}. ${
        why === 'place'
          ? `${optionName(m.option)} leaves from ${m.option.from.name}, another town.`
          : why === 'dark'
            ? `That is too late in the day to start for ${m.leg.to}. Sleep there first.`
            : `${optionName(m.option)} leaves at ${istTime(m.start)}. You cannot catch it.`
      }`,
      ways: waysOn(
        pack,
        m.leg,
        m.date,
        arrives + 30 * 60_000,
        why === 'time' ? { option: plan.options[m.leg.id] ?? 0, later: 0 } : undefined,
        {
          at,
          aboard: option.number,
        },
      ),
    })
  }
  return out
}

/** The same answer in a few words, for a list. */
/** "Kolkata, boarding point on your ticket" is where a bus stops. Nobody can look for a room there. */
export const nearTown = (name: string): string => {
  const town = name.replace(/, (?:boarding|drop) point on your ticket$/i, '')
  return town === name ? `near ${name}` : `in ${town}`
}
export const sleepsIn = (n: Night | null): string =>
  !n
    ? ''
    : n.kind === 'home'
      ? n.leaving
        ? 'Your own bed'
        : 'Home'
      : n.kind === 'ride'
        ? `On board: ${n.m.option ? plainName(n.m.option) : n.m.leg?.to}`
        : (n.day?.stay?.area ?? `A room ${nearTown(n.spot.name)}`)

// ---------- when a day is lost ----------

export interface Repair {
  id: string
  title: string
  say: string
  ops: PlanOp[]
  plan: Plan
  daysLate: number
  loses: StateCode[]
  /** Sights there is no time for any more, in the states he keeps. */
  misses?: string[]
  /** Why this one cannot be begun any more. */
  late?: string
  problems: PlanProblem[]
  cuts: Cut[]
  score: number
}
export interface RepairAsk {
  /** Whole days lost. 0 means "still on time, but I need to slow down". */
  lostDays: number
  reason: 'late' | 'rest' | 'ill'
  at: number
  /** The rest of today is counted already: nothing leaves today. */
  rested?: boolean
  /** The leg he did not get onto. It still has to be travelled, on the day that was lost. */
  missed?: string
}

export function dayAt(plan: Plan, at: number): PlanDay | undefined {
  const today = istDate(at)
  return plan.days.find((d) => d.date === today)
}
/** First trip day that has not begun yet, looking from tomorrow. */
export function nextTripDay(plan: Plan, at: number): Extract<PlanDay, { type: 'trip' }> | undefined {
  const today = istDate(at)
  return plan.days.find((d): d is Extract<PlanDay, { type: 'trip' }> => d.type === 'trip' && d.date > today)
}

const combos = (cuts: Cut[]): Cut[][] => {
  const out: Cut[][] = cuts.map((c) => [c])
  cuts.forEach((a, i) => {
    for (const b of cuts.slice(i + 1)) if (!clash(a, b)) out.push([a, b])
  })
  return out
}

/** The date of the night he spends in this ride, if he does. */
const onWheels = (m: Moment) => {
  const three = istToMs(istDate(m.end), '03:00')
  return m.start <= three - 2 * HOUR && m.end >= three + HOUR ? addDays(istDate(m.end), -1) : undefined
}

export function repairs(pack: TripPack, ops: PlanOp[], ask: RepairAsk, tickets: TicketRow[] = []): Repair[] {
  const base = buildPlan(pack, ops)
  const trips = base.days.filter((d): d is Extract<PlanDay, { type: 'trip' }> => d.type === 'trip')
  // After midnight the day of the missed train is already yesterday, so count from the train, not from the calendar.
  const own = ask.missed ? trips.findIndex((d) => legsOn(pack, d.src, base).some((l) => l.id === ask.missed)) : -1
  // Ill at four in the morning, before anything of today has begun: this is the day that is lost, not tomorrow.
  const dawn = trips.find((d) => d.date === istDate(ask.at))
  const written = dawn && moments(pack, base)
  const fresh =
    dawn &&
    written &&
    dawn !== trips[0] &&
    !whereAt(written, ask.at).riding &&
    !written.some((m) => m.date === dawn.date && m.item.kind !== 'sleep' && m.start <= ask.at) &&
    written.some((m) => m.leg && m.day === dawn.src && m.start > ask.at)
  const upcoming = own >= 0 ? trips[own + 1] : fresh ? dawn : nextTripDay(base, ask.at)
  // Nothing leaves today, and it is not evening yet: he can lie down until tomorrow, and no day is lost by it.
  const ahead = ask.reason !== 'late' && !ask.missed && ask.lostDays > 0 && !ask.rested ? moments(pack, base) : []
  const ride = ahead.find((m) => m.leg && m.start > ask.at)
  const where = whereAt(ahead, ask.at)
  const calm =
    ride &&
    !where.riding &&
    !where.start &&
    !ahead.some((m) => m.cannot && m.n < ride.n + 1) &&
    !secondPart(ahead, ask.at) &&
    Number(istTime(ask.at).slice(0, 2)) < 18 &&
    (beThereBy(ride) ?? ride.start) >= istToMs(addDays(istDate(ask.at), 1), '05:00')
  if (calm) {
    const still: PlanOp = { kind: 'still', id: `still-${ask.at}`, at: ask.at, ...(ask.reason === 'ill' ? { ill: true } : {}) }
    // Today is one of the days he asks for, and it is free already.
    if (ask.lostDays > 1) return repairs(pack, ops, { ...ask, lostDays: ask.lostDays - 1, rested: true }, tickets)
    const all = [...ops, still]
    const stay: Repair = {
      id: 'stay',
      title: 'Stay in bed today. Nothing else changes',
      say: `Nothing leaves today. The next one is ${plainName(ride.option ?? (ride.leg as Leg).primary)}, ${prettyDate(istDate(ride.start))}, ${istTime(ride.start)}. Look again tonight if you can take it.`,
      ops: all,
      plan: buildPlan(pack, all),
      daysLate: 0,
      loses: [],
      problems: [],
      cuts: [],
      score: -1,
    }
    return [stay, ...repairs(pack, ops, { ...ask, rested: true }, tickets)]
  }
  if (!upcoming) return []
  const from = upcoming.src.day
  const lostOps: PlanOp[] = Array.from({ length: ask.lostDays }, (_, i) => ({
    kind: 'lost',
    id: `lost-${from}-${ask.at}-${i}`,
    beforeDay: from,
    reason: ask.reason,
  }))
  if (ask.lostDays > 0 && ask.reason !== 'late')
    lostOps.push({ kind: 'still', id: `still-${ask.at}`, at: ask.at, ...(ask.reason === 'ill' ? { ill: true } : {}) })
  // Half-way, before the second train: that one waits as many days as he does.
  const half = ask.lostDays > 0 && !ask.missed ? secondPart(moments(pack, base), ask.at) : undefined
  if (half?.m.leg) {
    const second = secondWays(pack, half.m, ask.at)[0]
    const { leg } = half.m
    if (second)
      lostOps.push(
        ...setSecond([], base, leg.id, {
          name: second.name,
          from: second.from,
          dep: second.dep,
          arr: second.arr,
          depDay: second.depDay + ask.lostDays,
          arrDay: second.arrDay + ask.lostDays,
        }),
      )
  }
  // Whatever was not travelled yet on the days before that still has to be, with a train that runs on its new day.
  if (ask.lostDays > 0) {
    const line = moments(pack, base).filter((m) => m.leg && m.day.day < from)
    const missed = line.findIndex((m) => m.leg?.id === ask.missed)
    let there = 0
    line.forEach((m, i) => {
      if (!m.leg || !(m.start > ask.at || (missed >= 0 && i >= missed))) return
      const leg = m.leg
      const date = addDays(m.date, ask.lostDays)
      const now = base.options[leg.id] ?? 0
      const all = [leg.primary, ...leg.planB]
      const ok = (o?: LegOption) => o && (o.depDayOffset ?? 0) >= 0 && !deadOn(pack, leg, o, date)
      const reach = (o?: LegOption) => ok(o) && o && (departure(o, date) ?? Number.POSITIVE_INFINITY) - there >= MIN_CHANGE
      // One with a known time today, then one with a known time after midnight, and only then a last resort nobody has a time for.
      const sure = (o?: LegOption) => reach(o) && o && !timeUnknown(o)
      const found =
        [now, all.findIndex((o) => sure(o) && !o.depDayOffset), all.findIndex(sure), all.findIndex(reach), all.findIndex(ok)].find(
          (x, j) => (j === 0 ? sure(all[x]) : x >= 0),
        ) ?? -1
      const option = found
      lostOps.push({
        kind: 'option',
        id: `opt-${leg.id}`,
        legId: leg.id,
        option: option < 0 ? now : option,
        later: (base.later[leg.id] ?? 0) + ask.lostDays,
      })
      const taken = all[option < 0 ? now : option]
      there = (taken && arrival(taken, date)) ?? m.end + ask.lostDays * 86_400_000
    })
  }
  // He still gets a ride, and it only comes in too late for the next one. Then he takes it and sleeps where it ends: the lost day lies
  // there. Moved with the rest, it would cost him this day and come in too late again.
  const road = ask.lostDays > 0 && ask.reason === 'late' && !half ? moments(pack, base).filter((m) => m.leg && m.end > ask.at) : []
  const stop = road.findIndex((m) => m.cannot || m.guess || m.day.day >= from)
  const until = stop > 0 && /^(time|dark)$/.test(road[stop]?.cannot?.why ?? '') ? road[stop - 1] : undefined
  const keeps = new Set(until ? road.slice(0, stop).map((m) => m.leg?.id) : [])
  const rest = until && lostOps.filter((o) => !(o.kind === 'option' && keeps.has(o.legId)))
  const inPlan = new Set(base.days.flatMap((d) => (d.type === 'trip' ? [d.src.day] : [])))
  const made = chosenCuts(pack, ops)
  const free = pack.cuts.filter((c) => touches(c).every((d) => inPlan.has(d)) && !made.some((m) => clash(m, c)))
  const cuts = free.filter((c) => c.decideByDay >= from - 1 && touches(c).every((d) => d >= from))
  // On the very morning: the road is shut, the flight is cancelled, and nothing the cut rewrites has been travelled yet.
  // The cut itself gives the day back, so no other day has to be lost for it.
  const gone = moments(pack, base).filter((m) => m.leg && !m.cannot && m.start <= ask.at && m.leg.id !== ask.missed)
  const later = (c: Cut) => {
    const day = c.then && trips.find((d) => d.src.day === c.then?.until.day)
    return Boolean(day && c.then && c.until && ask.at <= istToMs(day.date, c.then.until.at))
  }
  /** Too late for the first train of that cut: then the one after it. */
  const cutOps = (c: Cut, second = false): PlanOp[] => {
    const until = c.until && trips.find((d) => d.src.day === c.until?.day)
    const past = second || (until && c.until && ask.at > istToMs(until.date, c.until.at) && later(c))
    return [
      { kind: 'cut', id: `cut-${c.id}-${ask.at}`, cutId: c.id },
      ...(past && c.then ? [{ kind: 'option', id: `opt-${c.then.leg}`, legId: c.then.leg, option: c.then.option, later: 0 } as const] : []),
    ]
  }
  const today = free.filter((c) => {
    const until = c.until && trips.find((d) => d.src.day === c.until?.day)
    return (
      !cuts.includes(c) &&
      ask.lostDays <= 1 &&
      until &&
      c.until &&
      (ask.at <= istToMs(until.date, c.until.at) || later(c)) &&
      !gone.some((m) => touches(c).includes(m.day.day))
    )
  })
  // Slack is only slack if giving it up costs no state.
  const elsewhere = (day: number, s: StateCode) => base.days.some((d) => d.type === 'trip' && d.src.day !== day && d.src.states.includes(s))
  const slack = base.days.flatMap((d) =>
    d.type === 'trip' && d.src.slack && d.src.day >= from && d.src.states.every((s) => elsewhere(d.src.day, s)) ? [d.src.day] : [],
  )

  const make = (id: string, title: string, say0: string, extra: PlanOp[], used: Cut[], lost = rest ?? lostOps): Repair => {
    let all = [...ops, ...lost, ...extra]
    let plan = buildPlan(pack, all)
    let say = say0
    // Another train does run on the new day, and the app knows which. Somebody with a fever need not tap for it.
    const his = new Set<string>()
    let found = problemsIn(pack, plan, tickets, ask.at)
    for (let i = 0; i < 6; i++) {
      const p = found.find((x) => x.fix && x.legId && !his.has(x.legId) && x.day >= from)
      const leg = p?.legId ? legOf(pack, p.legId) : undefined
      if (!p?.fix || !leg) break
      const with_ = setOption(all, leg.id, p.fix.option, plan.later[leg.id] ?? 0)
      const next = buildPlan(pack, with_)
      const left = problemsIn(pack, next, tickets, ask.at)
      his.add(leg.id)
      // A stand-in with a trouble of its own is for him to decide.
      if (left.some((x) => x.legId === leg.id)) continue
      all = with_
      plan = next
      found = left
      say += ` ${leg.from} to ${leg.to}: with ${p.fix.label}, because the first choice does not run that day.`
    }
    const daysLate = Math.max(0, daysBetween(base.finish, plan.finish))
    const loses = base.states.filter((s) => !plan.states.includes(s))
    const problems = found.filter(
      (p) =>
        p.day >= from ||
        lostOps.some((o) => o.kind === 'option' && o.legId === p.legId) ||
        // What the cut itself puts into today counts, too.
        used.some((c) => p.legId && c.swap?.some((x) => x.timeline.some((i) => i.legId === p.legId))),
    )
    const risk = used.reduce((n, c) => n + c.risk, 0)
    // A lost state hurts, coming home late hurts more, and a tired traveller should not be sent the hard way.
    // Ill or worn out, two nights in a row on wheels are no way to get well.
    const nights =
      ask.reason === 'late'
        ? []
        : moments(pack, plan).flatMap((m) =>
            m.leg && !m.cannot && m.end > ask.at && istDate(m.start) <= addDays(istDate(ask.at), 4) && onWheels(m)
              ? [onWheels(m) as string]
              : [],
          )
    const rough = nights.filter((d) => nights.includes(addDays(d, 1))).length
    const score =
      loses.length * 10 +
      rough * 6 +
      daysLate * 14 +
      risk * (ask.reason === 'late' ? 2 : 4) +
      // A way that hangs on a full train is no way yet.
      used
        .flatMap((c) => c.swap?.flatMap((x) => x.timeline.flatMap((i) => legOf(pack, i.legId ?? '') ?? [])) ?? [])
        .filter((l) => optionOf(l, plan)?.full && ticketOf(tickets, l.id, plan.options[l.id] ?? 0)?.status !== 'booked').length *
        8 +
      problems.filter((p) => !p.fix && !p.soft && !p.ways?.length).length * 5 +
      problems.length
    if (loses.length || !daysLate)
      say = say.replace(
        'Keep every state and come home later.',
        `${loses.length ? '' : 'Keep every state. '}${daysLate ? 'Come home later.' : 'You still come home as planned.'}`,
      )
    const seen = gapsIn(
      sightsOf(
        moments(pack, base).filter((m) => !m.item.state || !loses.includes(m.item.state)),
        ask.at,
      ),
      moments(pack, plan),
    )
    return { id, title, say, ops: all, plan, daysLate, loses, misses: seen, problems, cuts: used, score }
  }

  const out: Repair[] = []
  if (rest && until?.leg && until.option) {
    const sleep = make(
      'sleep',
      `Sleep in ${landing(until.leg, until.option).name}, go on a day later`,
      `Take ${plainName(until.option)} as it is, and a room where you get down. What comes after it moves by ${ask.lostDays === 1 ? 'one day' : `${ask.lostDays} days`}.`,
      [],
      [],
    )
    // It loses no state and asks nothing hard of him tonight. That is worth a day.
    out.push({ ...sleep, score: sleep.score - 6 })
  }
  if (ask.lostDays > 0) {
    const slide = make(
      'slide',
      `Move everything by ${ask.lostDays} ${ask.lostDays === 1 ? 'day' : 'days'}`,
      'Keep every state and come home later.',
      [],
      [],
      lostOps,
    )
    // Moved with the rest, the same ride comes in too late for the same next one again. Then sleeping on the way is the answer.
    const again =
      rest && moments(pack, slide.plan).some((m) => m.leg?.id === road[stop]?.leg?.id && /^(time|dark)$/.test(m.cannot?.why ?? ''))
    if (!again) out.push(slide)
    if (slack.length >= ask.lostDays) {
      const use = slack.slice(0, ask.lostDays)
      out.push(
        make(
          'slack',
          'Use the spare day',
          'The plan has slack for exactly this.',
          use.map((day) => ({ kind: 'swallow', id: `sw-${day}-${ask.at}`, day })),
          [],
        ),
      )
    }
  }
  const need = Math.max(1, ask.lostDays)
  // The words of a cut were written for one lost day in the first plan. After two, or two cuts, its weekdays are wrong.
  const moved = base.days.some((d) => d.type === 'trip' && d.movedBy !== 0 && d.src.day >= from)
  /** Days between here and that cut go a day later now, and its words name their old dates. */
  const between = (c?: Cut) =>
    Boolean(
      c &&
        ask.lostDays > 0 &&
        /\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b|\d (Dec|Jan)/.test(c.reconnect) &&
        Math.min(...touches(c)) > from,
    )
  const words = (set: Cut[], gain: number) =>
    set.length === 1 && gain === need && need === 1 && !rest && !moved && !made.length && !between(set[0])
      ? (set[0]?.reconnect ?? '')
      : `${set.map((c) => c.label).join(', ')}, and go on from there. The days and trains below are the new ones.`
  const spare = ask.lostDays > 1 ? slack[0] : undefined
  if (spare)
    for (const c of cuts)
      if (c.removesDays.length >= need - 1 && c.removesDays.length < need && !touches(c).includes(spare))
        out.push(
          make(
            `slack+${c.id}`,
            `Use the spare day + ${c.label}`,
            c.reconnect,
            [
              { kind: 'swallow', id: `sw-${spare}-${ask.at}`, day: spare },
              { kind: 'cut', id: `cut-${c.id}-${ask.at}`, cutId: c.id },
            ],
            [c],
          ),
        )
  // No day is lost with these, and still he is ill today.
  const ill = lostOps.filter((o) => o.kind === 'still')
  /** Its first ride leaves before he is there. Then the one after it, if somebody has looked one up. */
  const orSecond = (c: Cut, one: Repair, two: () => Repair) => {
    if (!c.then || !blocked(pack, one, base, ask.at)) return one
    const other = two()
    return blocked(pack, other, base, ask.at) ? one : other
  }
  /** Its words tell of the first ride. He takes another one now. */
  const again = (c: Cut) => {
    const l = legOf(pack, c.then?.leg)
    const o = l && [l.primary, ...l.planB][c.then?.option ?? 0]
    return o && l
      ? `Go on from ${l.from} with ${plainName(o)}${o.dep ? ` at ${o.dep}` : ''} instead. The days below are the new ones.`
      : c.reconnect
  }
  for (const c of today)
    out.push(
      orSecond(c, make(c.id, c.label, c.reconnect, cutOps(c), [c], ill), () => make(c.id, c.label, again(c), cutOps(c, true), [c], ill)),
    )
  for (const set of combos(cuts)) {
    const gain = set.reduce((n, c) => n + c.removesDays.length, 0)
    if (gain < need || (set.length > 1 && set.some((c) => gain - c.removesDays.length >= need))) continue
    const id = set.map((c) => c.id).join('+')
    const title = set.map((c) => c.label).join(' + ')
    const ops1 = set.map((c): PlanOp => ({ kind: 'cut', id: `cut-${c.id}-${ask.at}`, cutId: c.id }))
    const one = make(id, title, words(set, gain), ops1, set)
    const [c] = set
    out.push(set.length === 1 && c ? orSecond(c, one, () => make(id, title, again(c), cutOps(c, true), set)) : one)
  }
  // A way out that begins with a ride he cannot catch any more is none. It stands last, and says so before anything else.
  for (const r of out) {
    const no = blocked(pack, r, base, ask.at)
    if (no) Object.assign(r, { late: no, score: r.score + 1000 })
    r.say = upToDate(r.say, ask.at)
  }
  return out.sort((a, b) => a.score - b.score)
}
/** The first ride of this way out that he cannot catch, in words. Only the ones the change itself brings, or moves. */
function blocked(pack: TripPack, r: Repair, base: Plan, at: number): string {
  const own = new Set(r.cuts.flatMap((c) => c.swap?.flatMap((d) => d.timeline.flatMap((i) => i.legId ?? [])) ?? []))
  // Most ways out bring no ride of their own. Then there is nothing to count.
  if (!own.size) return ''
  const m = moments(pack, r.plan).find(
    (x) => x.leg && x.option && x.end > at - 12 * HOUR && own.has(x.leg.id) && (x.start <= at || (x.cannot && x.cannot.why !== 'unsure')),
  )
  if (!m?.leg || !m.option) return ''
  const id = m.leg.id
  if (m.start <= at && moments(pack, base).some((x) => x.leg?.id === id && x.cannot)) return ''
  const late = m.cannot && m.cannot.arrives > m.start
  return `You cannot catch its first ride: ${plainName(m.option)} leaves ${m.leg.from} at ${istTime(m.start)} on ${prettyDate(istDate(m.start))}${late && m.cannot ? `, and you are there at ${istTime(m.cannot.arrives)}${istDate(m.cannot.arrives) === istDate(m.start) ? '' : ` on ${prettyDate(istDate(m.cannot.arrives))}`}` : ''}.`
}

/**
 * Every ride that still goes makes him miss the next one. Then the best answer is not a ride at all but another plan: leave one thing out,
 * and the rest holds. The first one that leaves no ride out of reach in the days ahead, without losing a day if that can be.
 */
export function wholeAgain(pack: TripPack, ops: PlanOp[], at: number, missed: string, tickets: TicketRow[] = []): Repair | undefined {
  const holds = (r: Repair) => {
    const line = moments(pack, r.plan)
    // The ride he missed goes later now, or not at all. Left where it was, the plan would think that he sat in it.
    const mine = line.find((x) => x.leg?.id === missed)
    return (
      !(mine && mine.start <= at) &&
      !line.some((x) => x.leg && x.cannot && x.start > at - 12 * HOUR && x.start < at + 96 * HOUR) &&
      !r.problems.some((p) => !p.soft && !p.fix && p.legId)
    )
  }
  return (
    repairs(pack, ops, { lostDays: 0, reason: 'late', at }, tickets).find(holds) ??
    repairs(pack, ops, { lostDays: 1, reason: 'late', at, missed }, tickets).find(holds)
  )
}

/** The pack as this plan reads it: without the words for a dropped state, and with every ride speaking of the day it really goes. */
export const settle = (pack: TripPack, ops: PlanOp[]): TripPack => onItsDay(without(pack, ops), ops)

/** Names, notes and "look for it on" of every ride, for the day he travels now. Nothing has moved: the same pack comes back. */
function onItsDay(pack: TripPack, ops: PlanOp[]): TripPack {
  // Nobody has changed anything: every ride goes on the day it was written for.
  if (!ops.length && ![...pack.days, ...pack.legs].some((x) => x.was) && !pack.legs.some((l) => l.said)) return pack
  const plan = buildPlan(pack, ops)
  const now = new Map<string, string>()
  const names = new Map<TripDay, string>()
  const feasts = pack.calendar?.flatMap((c) => c.what.split(/[(:,]/)[0]?.trim() || []) ?? []
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const l of legsOn(pack, d.src, plan)) {
      const on = sits(plan, d, l)
      if (on !== (l.said ?? wrote(l))) now.set(l.id, on)
    }
    const title = d.date === wrote(d.src) ? d.src.title : plainTitle(d.src, feasts)
    if (title !== d.src.title) names.set(d.src, title)
  }
  if (!now.size && !names.size) return pack
  const page = (d: TripDay): TripDay => (names.has(d) ? { ...d, title: names.get(d) as string } : d)
  return {
    ...pack,
    days: pack.days.map(page),
    cuts: pack.cuts.map((c) => (c.swap?.some((d) => names.has(d)) ? { ...c, swap: c.swap.map(page) } : c)),
    legs: pack.legs.map((l) => {
      const to = now.get(l.id)
      const from = l.said ?? wrote(l)
      return to
        ? {
            ...l,
            said: to,
            primary: retold(l.primary, from, to),
            planB: l.planB.map((o) => retold(o, from, to)),
          }
        : l
    }),
  }
}

/** "Stay in your berth past this town": only true while the same train is really his next ride. */
const STAY_ON =
  /\b(same berth|ticket (?:goes )?(?:through|all the way)|one ticket all|(?:do|need) not (?:get|change) (?:down|off|out)|stay (?:in|on))\b/i
const notOn = (s: string) =>
  s
    .split(/(?<=[.?!])\s+/)
    .filter((x) => !STAY_ON.test(x))
    .join(' ')
/** He gets down where this ride ends, whatever was written about going on in it. */
function getsDown(l: Leg, x: { to?: string; warnings?: string[]; note?: string }, gone: boolean): Leg {
  const o = l.primary
  // The price in the file is for the long ticket. The same train to this town stands further down in the list.
  const short = l.planB.find((y) => y.number && y.number === o.number && y.to.name === o.to.name && !y.onward)
  const { lastMile, ...rest } = l
  const last = notOn(lastMile ?? '')
  return {
    ...rest,
    ...(last ? { lastMile: last } : {}),
    to: x.to ?? l.to,
    primary: {
      ...o,
      warnings: gone && x.warnings ? x.warnings : (o.warnings ?? []).map(notOn).filter(Boolean),
      book: { ...o.book, note: x.note ?? notOn(o.book.note ?? '') },
      ...(short?.fare ? { fare: short.fare } : {}),
    },
  }
}
/** Is the next ride the same train, going on a few minutes later? */
type OnRoad = { d: Extract<PlanDay, { type: 'trip' }>; l: Leg }
function goesOn(all: OnRoad[], plan: Plan, id: string): boolean {
  const i = all.findIndex((x) => x.l.id === id)
  const [a, b] = [all[i], all[i + 1]]
  if (!a) return true
  if (!b) return false
  const [o, next] = [optionOf(a.l, plan), optionOf(b.l, plan)]
  const [end, go] = [arrival(o, sits(plan, a.d, a.l)), departure(next, sits(plan, b.d, b.l))]
  return Boolean(o.number) && o.number === next.number && (end === null || go === null || Math.abs(go - end) < 3 * HOUR)
}
function without(pack: TripPack, ops: PlanOp[]): TripPack {
  if (!pack.without?.length || (!ops.length && !pack.mine)) return pack
  const plan = buildPlan(pack, ops)
  const road = entered(plan)
  const all = plan.days.flatMap((d) => (d.type === 'trip' ? legsOn(pack, d.src, plan).map((l) => ({ d, l })) : []))
  // The state is out, or he makes a stop before it: either way he gets down here.
  const off = pack.without.filter((w) => !road.includes(w.state) || w.legs.some((x) => !goesOn(all, plan, x.leg)))
  if (!off.length) return pack
  const items = off.flatMap((w) => w.items)
  const legs = off.flatMap((w) => w.legs.map((x) => ({ ...x, gone: !road.includes(w.state) })))
  const rest = pack.without.filter((w) => !off.includes(w))
  return {
    ...pack,
    without: rest,
    days: pack.days.map((d) =>
      items.some((x) => x.day === d.day)
        ? {
            ...d,
            timeline: d.timeline.map((t) => {
              const now = t.over ? undefined : items.find((x) => x.day === d.day && x.at === t.at)?.text
              return now ? { ...t, text: now } : t
            }),
          }
        : d,
    ),
    legs: pack.legs.map((l) => {
      const x = legs.find((y) => y.leg === l.id)
      return x ? getsDown(l, x, x.gone) : l
    }),
  }
}
