import { addDays, daysBetween, dowOf, istDate, istToMs, prettyDate } from './clock'
import type { TicketRow } from './db'
import type { Cut, FogCancellation, Leg, LegOption, StateCode, TimelineItem, TripDay, TripPack } from './types'

export type PlanOp =
  /** A day went to waiting, sleeping or being ill. It sits before trip day `beforeDay`. */
  | { kind: 'lost'; id: string; beforeDay: number; reason: 'late' | 'rest' | 'ill' }
  /** A researched way to drop days and rejoin the route. */
  | { kind: 'cut'; id: string; cutId: string }
  /** A planned slack day is used up. */
  | { kind: 'swallow'; id: string; day: number }
  /** Travel this leg by plan B instead (0 = first choice again). */
  | { kind: 'option'; id: string; legId: string; option: number }

export type PlanDay =
  | { type: 'trip'; date: string; src: TripDay; movedBy: number }
  | { type: 'free'; date: string; reason: 'late' | 'rest' | 'ill' | 'gap'; afterDay: number }

export interface Plan {
  days: PlanDay[]
  states: StateCode[]
  lost: StateCode[]
  finish: string
  options: Record<string, number>
}

/** Every day keeps its own date unless something before it ran over. Days freed by a cut become rest. */
export function buildPlan(pack: TripPack, ops: PlanOp[]): Plan {
  const gone = new Set<number>()
  const options: Record<string, number> = {}
  for (const op of ops) {
    if (op.kind === 'cut') for (const d of pack.cuts.find((c) => c.id === op.cutId)?.removesDays ?? []) gone.add(d)
    if (op.kind === 'swallow') gone.add(op.day)
    if (op.kind === 'option') options[op.legId] = op.option
  }
  const days: PlanDay[] = []
  let next = pack.startDate
  let last = 0
  for (const src of [...pack.days].sort((a, b) => a.day - b.day)) {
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
  const named = new Set(ops.flatMap((o) => (o.kind === 'cut' ? (pack.cuts.find((c) => c.id === o.cutId)?.losesStates ?? []) : [])))
  const kept = states.filter((s) => !named.has(s))
  return { days, states: kept, lost: [...all].filter((s) => !kept.includes(s)), finish: days.at(-1)?.date ?? pack.startDate, options }
}

export const legOf = (pack: TripPack, id?: string | null): Leg | undefined => pack.legs.find((l) => l.id === id)
export const optionOf = (leg: Leg, plan: Plan): LegOption => {
  const i = plan.options[leg.id] ?? 0
  return i === 0 ? leg.primary : (leg.planB[i - 1] ?? leg.primary)
}

export interface Moment {
  key: string
  start: number
  end: number
  date: string
  day: TripDay
  item: TimelineItem
  leg?: Leg
  option?: LegOption
}

/** The whole trip as one line of moments in absolute time, so a train at 01:30 is still last night's train. */
export function moments(pack: TripPack, plan: Plan): Moment[] {
  const out: Moment[] = []
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    d.src.timeline.forEach((item, i) => {
      const leg = legOf(pack, item.legId)
      const option = leg ? optionOf(leg, plan) : undefined
      const changed = leg ? (plan.options[leg.id] ?? 0) > 0 : false
      const start = istToMs(d.date, changed && option?.dep ? option.dep : item.at)
      const mins = changed || !item.mins ? (option?.durationMin ?? item.mins ?? 45) : item.mins
      out.push({ key: `${d.src.day}.${i}`, start, end: start + mins * 60_000, date: d.date, day: d.src, item, leg, option })
    })
  }
  return out.sort((a, b) => a.start - b.start)
}

export interface Focus {
  current?: Moment
  next?: Moment
  later: Moment[]
}
export function focusAt(list: Moment[], at: number, done: ReadonlySet<string>): Focus {
  const open = list.filter((m) => !done.has(m.key))
  // The latest thing that has started and is not over. An unticked step does not block the ones after it.
  const current = open.filter((m) => m.start <= at && m.end > at).at(-1)
  const ahead = open.filter((m) => m.start > at)
  return { current, next: ahead[0], later: ahead.slice(1, 5) }
}

/** How early to be standing there. Generous on purpose: fog, crowds and wrong platforms are normal. */
export function beThereBy(m: Moment): number | null {
  const mode = m.option?.mode
  if (!mode || !m.option?.dep) return null
  const lead = { train: 40, bus: 30, flight: 120, 'shared-taxi': 30, cab: 5, ferry: 25, local: 10 }[mode]
  return m.start - lead * 60_000
}

// ---------- does it still run? ----------

export function runsOn(runs: string | null | undefined, date: string): boolean | null {
  const s = (runs ?? '').trim().toLowerCase()
  if (!s) return null
  if (/^(daily|every day)\b/.test(s)) return true
  const listed = s.match(/\b(mon|tue|wed|thu|fri|sat|sun)/g)
  return listed ? listed.includes(dowOf(date).toLowerCase()) : null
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
  fix?: { option: number; label: string }
}
/** Machine check of every leg that moved: running day, fog list, permits that must be re-dated, tickets already bought. */
export function problemsIn(pack: TripPack, plan: Plan, tickets: TicketRow[] = []): PlanProblem[] {
  const out: PlanProblem[] = []
  for (const d of plan.days) {
    if (d.type !== 'trip') continue
    for (const leg of pack.legs.filter((l) => l.day === d.src.day)) {
      const date = addDays(d.date, daysBetween(d.src.date, leg.date))
      const works = (o: LegOption) => runsOn(o.runs, date) !== false && !fogHit(pack.fog, o, date, leg.date)
      const o = optionOf(leg, plan)
      const ticket = tickets.find((t) => t.legId === leg.id && (t.status === 'booked' || t.status === 'waitlisted'))
      if (ticket && ticket.date !== date)
        out.push({
          day: d.src.day,
          date,
          legId: leg.id,
          text: `Your ${leg.from} to ${leg.to} ticket is for ${prettyDate(ticket.date)}. Cancel or change it.`,
        })
      const reason =
        runsOn(o.runs, date) === false ? `${o.number ?? o.name} does not run on ${dowOf(date)}.` : fogHit(pack.fog, o, date, leg.date)
      if (!reason) continue
      const all = [leg.primary, ...leg.planB]
      const alt = all.findIndex((x) => x !== o && works(x))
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
        if (p.needed && d.src.states.includes(p.state) && !out.some((x) => x.text.startsWith(p.name)))
          out.push({
            day: d.src.day,
            date: d.date,
            text: `${p.name}: you now enter on ${prettyDate(d.date)}. Check the dates printed on the permit.`,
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
    for (const b of cuts.slice(i + 1)) if (!a.removesDays.some((d) => b.removesDays.includes(d))) out.push([a, b])
  })
  return out
}

export function repairs(pack: TripPack, ops: PlanOp[], ask: RepairAsk, tickets: TicketRow[] = []): Repair[] {
  const base = buildPlan(pack, ops)
  const upcoming = nextTripDay(base, ask.at)
  if (!upcoming) return []
  const from = upcoming.src.day
  const lostOps: PlanOp[] = Array.from({ length: ask.lostDays }, (_, i) => ({
    kind: 'lost',
    id: `lost-${from}-${ask.at}-${i}`,
    beforeDay: from,
    reason: ask.reason,
  }))
  const inPlan = new Set(base.days.flatMap((d) => (d.type === 'trip' ? [d.src.day] : [])))
  const cuts = pack.cuts.filter((c) => c.decideByDay >= from - 1 && c.removesDays.every((d) => d >= from && inPlan.has(d)))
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
    const problems = problemsIn(pack, plan, tickets).filter((p) => p.day >= from)
    const risk = used.reduce((n, c) => n + c.risk, 0)
    // A lost state hurts, coming home late hurts more, and a tired traveller should not be sent the hard way.
    const score =
      loses.length * 10 +
      daysLate * 14 +
      risk * (ask.reason === 'late' ? 2 : 4) +
      problems.filter((p) => !p.fix).length * 5 +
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
