import { addDays, daysBetween, dowOf, istDate, istTime, istToMs, prettyDate } from './clock'
import type { TicketRow } from './db'
import type { Cut, FogCancellation, Leg, LegOption, StateCode, TimelineItem, TripDay, TripPack } from './types'

export type PlanOp =
  /** A day went to waiting, sleeping or being ill. It sits before trip day `beforeDay`. */
  | { kind: 'lost'; id: string; beforeDay: number; reason: 'late' | 'rest' | 'ill' }
  /** A researched way to drop days and rejoin the route. */
  | { kind: 'cut'; id: string; cutId: string }
  /** A planned slack day is used up. */
  | { kind: 'swallow'; id: string; day: number }
  /** Travel this leg by plan B instead (0 = first choice again), or `later` days after it was planned. */
  | { kind: 'option'; id: string; legId: string; option: number; later?: number }
  /** It runs late. `from` says if it also left late, or only lost time on the way. */
  | { kind: 'delay'; id: string; legId: string; mins: number; from: 'start' | 'way' }

export type PlanDay =
  | { type: 'trip'; date: string; src: TripDay; movedBy: number }
  | { type: 'free'; date: string; reason: 'late' | 'rest' | 'ill' | 'gap'; afterDay: number }

export interface Plan {
  days: PlanDay[]
  states: StateCode[]
  lost: StateCode[]
  finish: string
  options: Record<string, number>
  /** Days a leg is travelled after its own day, because it was missed. */
  later: Record<string, number>
  delays: Record<string, { mins: number; from: 'start' | 'way' }>
  /** Legs nobody has to travel any more, because another choice already goes there. */
  covered: ReadonlySet<string>
}

/** Two cuts that rewrite or remove the same day cannot both be made. */
const touches = (c: Cut) => [...c.removesDays, ...(c.swap ?? []).map((d) => d.day)]
export const clash = (a: Cut, b: Cut) => touches(a).some((d) => touches(b).includes(d))
const chosenCuts = (pack: TripPack, ops: PlanOp[]) =>
  ops.flatMap((o) => (o.kind === 'cut' ? pack.cuts.filter((c) => c.id === o.cutId) : []))

/** Every day keeps its own date unless something before it ran over. Days freed by a cut become rest. */
export function buildPlan(pack: TripPack, ops: PlanOp[]): Plan {
  const gone = new Set<number>()
  const options: Record<string, number> = {}
  const later: Record<string, number> = {}
  const delays: Plan['delays'] = {}
  const cuts = chosenCuts(pack, ops)
  for (const c of cuts) for (const d of c.removesDays) gone.add(d)
  const swapped = new Map(cuts.flatMap((c) => (c.swap ?? []).map((d) => [d.day, d] as const)))
  for (const op of ops) {
    if (op.kind === 'swallow') gone.add(op.day)
    if (op.kind === 'option') {
      options[op.legId] = op.option
      later[op.legId] = op.later ?? 0
      delete delays[op.legId]
    }
    if (op.kind === 'delay') {
      if (op.mins > 0) delays[op.legId] = { mins: op.mins, from: op.from }
      else delete delays[op.legId]
    }
  }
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
      days.push({ type: 'free', date: next, reason: 'gap', afterDay: last })
      next = addDays(next, 1)
    }
    days.push({ type: 'trip', date: next, src, movedBy: daysBetween(src.date, next) })
    next = addDays(next, 1)
    last = src.day
  }
  const states = [...new Set(days.flatMap((d) => (d.type === 'trip' ? d.src.states : [])))]
  const all = new Set(pack.days.flatMap((d) => d.states))
  // A cut can name a state that another day only brushes past; trust the cut.
  const named = new Set(cuts.flatMap((c) => c.losesStates))
  const kept = states.filter((s) => !named.has(s))
  return {
    days,
    states: kept,
    lost: [...all].filter((s) => !kept.includes(s)),
    finish: days.at(-1)?.date ?? pack.startDate,
    options,
    later,
    delays,
    covered,
  }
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
export const leaves = (o: LegOption, date: string) => addDays(date, o.depDayOffset ?? 0)
export const departure = (o: LegOption, date: string): number | null => (o.dep ? istToMs(leaves(o, date), o.dep) : null)
export const arrival = (o: LegOption, date: string): number | null =>
  o.arr ? istToMs(addDays(leaves(o, date), o.arrDayOffset ?? 0), o.arr) : null
export const optionOf = (leg: Leg, plan: Plan): LegOption => {
  const i = plan.options[leg.id] ?? 0
  return i === 0 ? leg.primary : (leg.planB[i - 1] ?? leg.primary)
}

/** Trains and flights are known by their number. A bus code only matters on the booking page, so it goes last. */
export const optionName = (o: LegOption) =>
  !o.number ? o.name : o.mode === 'train' || o.mode === 'flight' ? `${o.number} ${o.name}` : `${o.name} (${o.number})`

export interface Moment {
  key: string
  start: number
  end: number
  date: string
  day: TripDay
  item: TimelineItem
  leg?: Leg
  option?: LegOption
  /** How late it is known to be, in minutes. */
  delay?: number
  /** This one cannot be caught any more: the leg before it arrives too late. */
  cannot?: { from: Leg; option: LegOption; arrives: number }
}
/** Less than this between arriving and leaving is a missed connection, whatever the clock says. */
const MIN_CHANGE = 10 * 60_000

/** The whole trip as one line of moments in absolute time, so a train at 01:30 is still last night's train. */
export function moments(pack: TripPack, plan: Plan): Moment[] {
  const out: Moment[] = []
  /** The last leg travelled, and whether it still runs as written. */
  let last: Moment | undefined
  let moved = false
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const [i, item] of d.src.timeline.entries()) {
      const key = `${d.src.day}.${i}`
      const leg = legOf(pack, item.legId)
      if (!leg) {
        const start = istToMs(d.date, item.at)
        // Still on the way when this was meant to happen: it is not going to.
        // A thing to do on the phone can be done from a train; a sight, a meal or a bed cannot.
        if (moved && last && start < last.end && item.kind !== 'admin') continue
        out.push({ key, start, end: start + (item.mins ?? 45) * 60_000, date: d.date, day: d.src, item })
        continue
      }
      if (plan.covered.has(leg.id)) continue
      const option = optionOf(leg, plan)
      const date = sits(plan, d, leg)
      const late = plan.delays[leg.id]
      let changed = (plan.options[leg.id] ?? 0) > 0 || (plan.later[leg.id] ?? 0) > 0
      let start = (changed && departure(option, date)) || istToMs(changed ? date : d.date, item.at)
      const arrives = changed ? arrival(option, date) : null
      let end = arrives ?? start + ((changed ? option.durationMin : item.mins) ?? option.durationMin ?? item.mins ?? 45) * 60_000
      if (late) {
        if (late.from === 'start') start += late.mins * 60_000
        end += late.mins * 60_000
        changed = true
      }
      const m: Moment = {
        key,
        start,
        end,
        date,
        day: d.src,
        item: (plan.options[leg.id] ?? 0) > 0 ? { ...item, text: `${optionName(option)} to ${leg.to}.`, place: option.from.name } : item,
        leg,
        option,
        ...(late ? { delay: late.mins } : {}),
      }
      if (last && m.start - last.end < MIN_CHANGE && last.leg && last.option) {
        if (!option.dep) {
          // Something that goes all day simply goes later.
          const push = last.end + 30 * 60_000 - m.start
          m.start += push
          m.end += push
          changed = true
        } else if (!(option.rescue && last.leg)) m.cannot = { from: last.leg, option: last.option, arrives: last.end }
      }
      // Leaving earlier than written: what was planned before it has no time any more.
      if (changed)
        for (let k = out.length - 1; k >= 0 && !out[k]?.leg && (out[k]?.start ?? 0) >= m.start; k--)
          if (out[k]?.item.kind !== 'admin') out.splice(k, 1)
      out.push(m)
      last = m
      moved = changed
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

export interface Focus {
  current?: Moment
  next?: Moment
  later: Moment[]
  /** The next leg that cannot be caught. Nothing after it is true until that is settled. */
  stuck?: Moment
}
export function focusAt(list: Moment[], at: number, done: ReadonlySet<string>): Focus {
  const stuck = list.find((m) => m.cannot && !done.has(m.key) && at < m.start + 36 * 3600_000)
  const open = list.filter((m) => !done.has(m.key) && !m.cannot && (!stuck || m.start < stuck.start))
  // The latest thing that has started and is not over. An unticked step does not block the ones after it.
  const current = open.filter((m) => m.start <= at && m.end > at).at(-1)
  const ahead = open.filter((m) => m.start > at)
  return { current, next: ahead[0], later: ahead.slice(1, 5), ...(stuck ? { stuck } : {}) }
}

/**
 * The state he is in at this moment, not the one the day ends in: breakfast in Gangtok is Sikkim even if the night train is not.
 * On the way, the second half of a journey belongs to where it goes.
 */
export function stateAt(list: Moment[], at: number): StateCode | undefined {
  let s: StateCode | undefined
  for (const m of list) {
    if (m.start > at) break
    if (m.cannot) continue
    if (m.item.state) s = m.item.state
    if (m.leg && at >= (m.start + m.end) / 2) s = m.leg.states.at(-1) ?? s
  }
  return s ?? list.find((m) => m.item.state)?.item.state
}

/** The leg he means when he says "it broke": the one he is on or has just missed, and the one after it. */
export function legsInHand(list: Moment[], at: number, done: ReadonlySet<string>): { gone?: Moment; next?: Moment } {
  const legs = list.filter((m) => m.leg && !m.cannot && !done.has(m.key))
  return {
    gone: legs.filter((m) => m.start <= at && at < m.end + 3 * 3600_000).at(-1),
    next: legs.find((m) => m.start > at),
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
}
/** Every known way to travel a leg that leaves after `after`: today first, then what goes all day, then tomorrow. */
export function waysOn(pack: TripPack, leg: Leg, date: string, after: number, not?: { option: number; later: number }): Way[] {
  const out: Way[] = []
  for (const later of [0, 1])
    for (const [option, o] of [leg.primary, ...leg.planB].entries()) {
      if (not && not.option === option && not.later === later) continue
      const day = addDays(date, later)
      const goes = departure(o, day)
      if (goes === null ? later > 0 : goes <= after && !(o.rescue && (arrival(o, day) ?? 0) > after)) continue
      // "The same train tomorrow" is already in the list as its own option.
      if (out.some((w) => goes !== null && w.leaves === goes && w.o.number === o.number)) continue
      if (goes !== null && (runsOn(o.runs, leaves(o, day)) === false || fogHit(pack.fog, o, leaves(o, day), leaves(o, leg.date)))) continue
      out.push({
        option,
        later,
        o,
        leaves: goes,
        arrives: arrival(o, day) ?? (goes && o.durationMin ? goes + o.durationMin * 60_000 : null),
      })
    }
  const rank = (w: Way) => (w.leaves === null ? after + 5 * 3600_000 : w.leaves)
  return out.sort((a, b) => rank(a) - rank(b))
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
export const setDelay = (ops: PlanOp[], legId: string, mins: number, from: 'start' | 'way'): PlanOp[] => [
  ...ops.filter((x) => !(x.kind === 'delay' && x.legId === legId)),
  ...(mins > 0 ? [{ kind: 'delay', id: `late-${legId}`, legId, mins, from } as const] : []),
]

/** How early to be standing there. Generous on purpose: fog, crowds and wrong platforms are normal. */
export function beThereBy(m: Moment): number | null {
  const mode = m.option?.mode
  const own = m.option && departure(m.option, m.date)
  if (!mode || !own) return null
  // A late train is late at the platform too, but only if it left its first station late.
  const go = m.delay && m.start > own ? m.start : own
  const lead = { train: 40, bus: 30, flight: 120, 'shared-taxi': 30, cab: 5, ferry: 25, local: 10 }[mode]
  return go - lead * 60_000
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

export interface PlanProblem {
  day: number
  date: string
  legId?: string
  text: string
  fix?: { option: number; label: string; later?: number }
  /** Worth knowing, nothing to mend. */
  soft?: boolean
  /** A connection that no longer holds, with what still goes. */
  ways?: Way[]
}
/** Machine check of every leg that moved: running day, fog list, permits that must be re-dated, tickets already bought. */
export function problemsIn(pack: TripPack, plan: Plan, tickets: TicketRow[] = []): PlanProblem[] {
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
        runsOn(o.runs, leaves(o, date)) !== false && !fogHit(pack.fog, o, leaves(o, date), leaves(o, leg.date))
      const o = optionOf(leg, plan)
      const all = [leg.primary, ...leg.planB]
      for (const ticket of tickets.filter((t) => t.legId === leg.id && (t.status === 'booked' || t.status === 'waitlisted'))) {
        const bought = all[ticket.option]
        if (bought && bought !== o)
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
      const reason =
        runsOn(o.runs, leaves(o, date)) === false
          ? `${o.number ?? o.name} does not run on ${dowOf(leaves(o, date))}.`
          : fogHit(pack.fog, o, leaves(o, date), leaves(o, leg.date))
      if (!reason) continue
      // The best stand-in runs that day and can be reached. One that only runs is the second-best answer.
      const reach = (x: LegOption) => (departure(x, date) ?? Number.POSITIVE_INFINITY) - thereBy(leg.id) >= MIN_CHANGE
      const good = all.findIndex((x) => x !== o && works(x) && reach(x))
      const alt = good >= 0 ? good : all.findIndex((x) => x !== o && works(x))
      out.push({
        day: d.src.day,
        date,
        legId: leg.id,
        text: `${leg.from} to ${leg.to}: ${reason}`,
        fix: alt >= 0 ? { option: alt, label: all[alt]?.name ?? 'plan B' } : undefined,
      })
    }
    if (d.movedBy)
      for (const p of pack.permits)
        if (
          p.needed &&
          d.src.states.includes(p.state) &&
          !(p.entryOn && p.coversDays && d.date >= p.entryOn && d.date < addDays(p.entryOn, p.coversDays)) &&
          !out.some((x) => x.text.startsWith(p.name))
        )
          out.push({
            day: d.src.day,
            date: d.date,
            text: `${p.name}: you now enter on ${prettyDate(d.date)}. Check the dates printed on the permit.`,
          })
  }
  for (const [i, m] of travelled.entries()) {
    const gap = m.start - (travelled[i - 1]?.end ?? 0)
    const touched = (id?: string) => Boolean(id && ((plan.options[id] ?? 0) > 0 || (plan.later[id] ?? 0) > 0 || plan.delays[id]))
    if (!m.cannot && m.leg && m.option?.dep && gap < 25 * 60_000 && (touched(m.leg.id) || touched(travelled[i - 1]?.leg?.id)))
      out.push({
        day: m.day.day,
        date: m.date,
        legId: m.leg.id,
        soft: true,
        text: `Only ${Math.round(gap / 60_000)} minutes to change in ${m.leg.from}. Go earlier if you can.`,
      })
    if (!m.cannot || !m.leg || !m.option) continue
    const { from, option, arrives } = m.cannot
    out.push({
      day: m.day.day,
      date: m.date,
      legId: m.leg.id,
      text: `${optionName(option)} reaches ${from.to} at ${istTime(arrives)} on ${prettyDate(istDate(arrives))}. ${optionName(m.option)} leaves at ${istTime(m.start)}. You cannot catch it.`,
      ways: waysOn(pack, m.leg, m.date, arrives + 30 * 60_000, { option: plan.options[m.leg.id] ?? 0, later: 0 }),
    })
  }
  return out
}

// ---------- when a day is lost ----------

export interface Repair {
  id: string
  title: string
  say: string
  ops: PlanOp[]
  plan: Plan
  daysLate: number
  loses: StateCode[]
  problems: PlanProblem[]
  cuts: Cut[]
  score: number
}
export interface RepairAsk {
  /** Whole days lost. 0 means "still on time, but I need to slow down". */
  lostDays: number
  reason: 'late' | 'rest' | 'ill'
  at: number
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

export function repairs(pack: TripPack, ops: PlanOp[], ask: RepairAsk, tickets: TicketRow[] = []): Repair[] {
  const base = buildPlan(pack, ops)
  const trips = base.days.filter((d): d is Extract<PlanDay, { type: 'trip' }> => d.type === 'trip')
  // After midnight the day of the missed train is already yesterday, so count from the train, not from the calendar.
  const own = ask.missed ? trips.findIndex((d) => legsOn(pack, d.src, base).some((l) => l.id === ask.missed)) : -1
  const upcoming = own >= 0 ? trips[own + 1] : nextTripDay(base, ask.at)
  if (!upcoming) return []
  const from = upcoming.src.day
  const lostOps: PlanOp[] = Array.from({ length: ask.lostDays }, (_, i) => ({
    kind: 'lost',
    id: `lost-${from}-${ask.at}-${i}`,
    beforeDay: from,
    reason: ask.reason,
  }))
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
      const ok = (o?: LegOption) =>
        o && !o.depDayOffset && runsOn(o.runs, date) !== false && !fogHit(pack.fog, o, date, leaves(o, leg.date))
      const reach = (o?: LegOption) => ok(o) && o && (departure(o, date) ?? Number.POSITIVE_INFINITY) - there >= MIN_CHANGE
      const found = [now, all.findIndex(reach), all.findIndex(ok)].find((x, j) => (j === 0 ? reach(all[x]) : x >= 0)) ?? -1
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
  const inPlan = new Set(base.days.flatMap((d) => (d.type === 'trip' ? [d.src.day] : [])))
  const made = chosenCuts(pack, ops)
  const cuts = pack.cuts.filter(
    (c) => c.decideByDay >= from - 1 && touches(c).every((d) => d >= from && inPlan.has(d)) && !made.some((m) => clash(m, c)),
  )
  // Slack is only slack if giving it up costs no state.
  const elsewhere = (day: number, s: StateCode) => base.days.some((d) => d.type === 'trip' && d.src.day !== day && d.src.states.includes(s))
  const slack = base.days.flatMap((d) =>
    d.type === 'trip' && d.src.slack && d.src.day >= from && d.src.states.every((s) => elsewhere(d.src.day, s)) ? [d.src.day] : [],
  )

  const make = (id: string, title: string, say: string, extra: PlanOp[], used: Cut[]): Repair => {
    const all = [...ops, ...lostOps, ...extra]
    const plan = buildPlan(pack, all)
    const daysLate = Math.max(0, daysBetween(base.finish, plan.finish))
    const loses = base.states.filter((s) => !plan.states.includes(s))
    const problems = problemsIn(pack, plan, tickets).filter(
      (p) => p.day >= from || lostOps.some((o) => o.kind === 'option' && o.legId === p.legId),
    )
    const risk = used.reduce((n, c) => n + c.risk, 0)
    // A lost state hurts, coming home late hurts more, and a tired traveller should not be sent the hard way.
    const score =
      loses.length * 10 +
      daysLate * 14 +
      risk * (ask.reason === 'late' ? 2 : 4) +
      problems.filter((p) => !p.fix && !p.soft && !p.ways?.length).length * 5 +
      problems.length
    return { id, title, say, ops: all, plan, daysLate, loses, problems, cuts: used, score }
  }

  const out: Repair[] = []
  if (ask.lostDays > 0) {
    out.push(
      make(
        'slide',
        `Move everything by ${ask.lostDays} ${ask.lostDays === 1 ? 'day' : 'days'}`,
        'Keep every state and come home later.',
        [],
        [],
      ),
    )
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
  for (const set of combos(cuts)) {
    const gain = set.reduce((n, c) => n + c.removesDays.length, 0)
    if (gain < need || (set.length > 1 && set.some((c) => gain - c.removesDays.length >= need))) continue
    out.push(
      make(
        set.map((c) => c.id).join('+'),
        set.map((c) => c.label).join(' + '),
        set.map((c) => c.reconnect).join(' '),
        set.map((c) => ({ kind: 'cut', id: `cut-${c.id}-${ask.at}`, cutId: c.id })),
        set,
      ),
    )
  }
  return out.sort((a, b) => a.score - b.score)
}
