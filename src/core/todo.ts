import { chartFor } from './bookings'
import { addDays, daysBetween, istDate, istTime, istToMs, prettyDate } from './clock'
import type { TicketRow } from './db'
import {
  apart,
  calledKey,
  departure,
  entered,
  isBerth,
  landing,
  leaves,
  legOf,
  legsOn,
  optionOf,
  type Plan,
  permitNow,
  sits,
  wrote,
} from './planner'
import { unseen } from './redate'
import { ticketOf } from './tickets'
import type { TodoPart, TripPack } from './types'

export interface DuePart extends TodoPart {
  /** Where its tick is kept. */
  key: string
  /** The date it is for in the plan as it is now. */
  date?: string
  done: boolean
  /** He holds it, and it is waitlisted. */
  waits?: boolean
}
export interface Due {
  id: string
  key: string
  title: string
  why: string
  /** What that hour is: "Tatkal opens". */
  mark?: string
  /** Somebody else set that hour: a window opens, an office closes. Every other hour is only the order to do things in. */
  fixed: boolean
  url?: string | null
  minutes?: number
  parts: DuePart[]
  due: number | null
  /** Its hour has passed and it is still worth doing. */
  late: boolean
  /** Its hour has passed and it helps nobody any more. */
  past: boolean
  /** What is written down when he ticks it: that it is done, and for which date each part of it was. */
  ticks: string[]
  /** In place of its hour. */
  say?: string
}
export interface Have {
  checks: ReadonlySet<string>
  tickets: TicketRow[]
  /** Trip days with a hotel saved. */
  beds: ReadonlySet<number>
}

const HOUR = 3600_000
/** Something that may not work out. Done with it is not the same as having got it. */
export const TRIED = /^(try|no berth)\b/i
/** In place of a date: that part is not in the plan any more. */
const NOT_NEEDED = '-'
const WINDOW = /\b(opens|closes?|leave now|before you sleep|before the train)\b/i
/** The next moment somebody picks up there: now, or the next working morning. */
export function deskOpens(at: number, [from, to]: [string, string]): number {
  for (let i = 0; i < 8; i++) {
    const day = addDays(istDate(at), i)
    if (/^(Sat|Sun)/.test(prettyDate(day)) || at >= istToMs(day, to)) continue
    return Math.max(at, istToMs(day, from))
  }
  return at
}
const ms = (s: string) => istToMs(s.slice(0, 10), s.slice(11, 16) || '20:00')

/** Everything still to do, the most urgent first. What the plan no longer needs is gone, what moved with it has its new date. */
export function dueList(pack: TripPack, plan: Plan, at: number, have: Have): Due[] {
  const dates = new Map(plan.days.flatMap((d) => (d.type === 'trip' ? [[d.src.day, d] as const] : [])))
  const legs = new Map(
    plan.days.flatMap((d) => (d.type === 'trip' ? legsOn(pack, d.src, plan).map((l) => [l.id, sits(plan, d, l)] as const) : [])),
  )
  /** "{d17}" in a text is the date of trip day 17 in the plan as it is now. */
  const say = (s: string) =>
    s.replace(/\{d(\d+)\}/g, (_, n) =>
      prettyDate(dates.get(Number(n))?.date ?? pack.days.find((d) => d.day === Number(n))?.date ?? pack.startDate),
    )
  const marks = new Map<string, string[]>()
  for (const c of have.checks) {
    const i = c.indexOf('@')
    if (i > 0 && c.startsWith('todo.')) marks.set(c.slice(0, i), [...(marks.get(c.slice(0, i)) ?? []), c.slice(i + 1)])
  }
  const partKey = (key: string, p: TodoPart) => `${key}.${p.leg ?? `d${p.day}`}${p.option ? `.${p.option}` : ''}`
  /** Ticked off, and then the plan moved: what he booked is for the old day. Nobody else tells him. */
  const movedSince = (x: TripPack['todo'][number], key: string): (Due & { rank: number }) | undefined => {
    // "Try Tatkal" ticked off says that he tried, not that he holds anything.
    if (TRIED.test(x.title)) return
    const old = (x.parts ?? []).flatMap((p) => {
      const k = partKey(key, p)
      const said = marks.get(k)
      const was = said
        ?.filter((d) => d !== NOT_NEEDED)
        .sort()
        .at(-1)
      if (!said || !was || was < istDate(at)) return []
      const leg = p.leg ? legOf(pack, p.leg) : undefined
      const o = leg && [leg.primary, ...leg.planB][p.option ?? 0]
      const day = p.leg ? legs.get(p.leg) : undefined
      const now = p.leg
        ? day && o && ((plan.options[p.leg] ?? 0) === 0 || (plan.options[p.leg] ?? 0) === (p.option ?? 0))
          ? leaves(o, day)
          : NOT_NEEDED
        : ((p.day === undefined ? undefined : dates.get(p.day)?.date) ?? NOT_NEEDED)
      if (said.includes(now)) return []
      // With a ticket saved the ticket page says it, and says it better.
      const t = p.leg ? ticketOf(have.tickets, p.leg, p.option ?? 0) : undefined
      if (t && (t.status === 'booked' || t.status === 'waitlisted')) return []
      return [{ text: p.text, was, now, tick: `${k}@${now}` }]
    })
    if (!old.length) return
    return {
      id: `${x.id}.moved`,
      key: `${key}.moved`,
      title: old.length === 1 ? `Change what you booked: ${old[0]?.text}` : `Change ${old.length} things you booked for the old days`,
      why: `You ticked this off before the plan moved. ${old
        .map(
          (p) =>
            `${p.text}: was ${prettyDate(p.was)}, ${p.now === NOT_NEEDED ? 'not needed now, so cancel it' : `now ${prettyDate(p.now)}`}.`,
        )
        .join(' ')} Look at what comes back before you cancel.`,
      mark: undefined,
      fixed: false,
      parts: [],
      due: null,
      late: false,
      past: false,
      ticks: old.map((p) => p.tick),
      say: 'The plan has moved. Do this today.',
      rank: at - 1,
    }
  }
  const out: (Due & { rank: number })[] = []
  for (const x of pack.todo) {
    const key = `todo.${x.id}`
    if (have.checks.has(key)) {
      const again = movedSince(x, key)
      if (again) out.push(again)
      continue
    }
    const home = x.day === undefined ? undefined : dates.get(x.day)
    if (x.day !== undefined && !home) continue
    if (x.state && !entered(plan).includes(x.state)) continue
    if (x.way && (plan.options[x.way.leg] ?? 0) !== x.way.option) continue
    const moved = home ? daysBetween(wrote(home.src), home.date) : 0
    let last = 0
    let charts = 0
    /** The words name the day he travels. When the plan moves, that day moves in them too, and in the link to the seats. */
    const moves: [string, string][] = (x.parts ?? []).flatMap((p) => {
      const leg = p.leg ? legOf(pack, p.leg) : undefined
      const day = p.leg && legs.get(p.leg)
      const o = leg && [leg.primary, ...leg.planB][p.option ?? 0]
      const was = leg && o && leaves(o, wrote(leg))
      return was && day && leaves(o, day) !== was ? [[was, leaves(o, day)] as [string, string]] : []
    })
    // A permit is made out for the day he really comes in.
    const permit = /permit/i.test(x.title) ? pack.permits.find((p) => p.needed && x.title.includes(p.name.split(' ')[0] ?? '-')) : undefined
    const entry = permit?.entryOn ? permitNow(pack, plan, permit).entry : null
    if (permit?.entryOn && entry && entry !== permit.entryOn) {
      const was = home ? addDays(permit.entryOn, moved) : permit.entryOn
      if (was !== entry) moves.push([was, entry])
      if (was !== permit.entryOn) moves.push([permit.entryOn, entry])
    }
    const told = (s: string) => {
      let out = say(moves.length ? unseen(s) || s : s)
      // Each date once, and by way of a mark, so that a day that has moved is not moved again.
      moves.forEach(([was], i) => {
        const [, d, mon] = prettyDate(was).split(' ')
        out = out
          .replace(new RegExp(`(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]* )?\\b${d} ${mon}(?:uary|ember)?\\b`, 'g'), `{=${i}}`)
          .replaceAll(`${was.slice(8)}-${mon}-${was.slice(0, 4)}`, `{-${i}}`)
      })
      return out
        .replace(/\{=(\d+)\}/g, (_, i) => prettyDate(moves[i]?.[1] ?? ''))
        .replace(/\{-(\d+)\}/g, (_, i) => {
          const to = moves[i]?.[1] ?? ''
          return `${to.slice(8)}-${prettyDate(to).split(' ')[2]}-${to.slice(0, 4)}`
        })
    }
    const parts = (x.parts ?? []).flatMap((p): DuePart[] => {
      const k = partKey(key, p)
      const said = have.checks.has(k)
      if (p.leg) {
        const leg = legOf(pack, p.leg)
        const day = legs.get(p.leg)
        const o = leg && [leg.primary, ...leg.planB][p.option ?? 0]
        if (!leg || !day || !o) return []
        // He travels it another way now, so this seat is not needed. A spare ticket is only wanted beside the first choice.
        const now = plan.options[p.leg] ?? 0
        if (now !== 0 && now !== (p.option ?? 0)) return []
        // Cancelled by them: nobody buys it any more.
        if (plan.called.has(calledKey(p.leg, p.option ?? 0, day))) return []
        // A spare ticket for the train after this one. Ten minutes after this one has left the page takes him to be on it, and the spare is not needed.
        const chosen = [leg.primary, ...leg.planB][now]
        const off = chosen && now !== (p.option ?? 0) ? departure(chosen, day) : null
        const gone = off !== null && off + (plan.delays[p.leg]?.mins ?? 0) * 60_000 + 10 * 60_000 < at
        const go = departure(o, day) ?? istToMs(leaves(o, day), '20:00')
        last = Math.max(last, go)
        charts = Math.max(charts, chartFor(o, leaves(o, day), leaves(o, wrote(leg)), go))
        const t = ticketOf(have.tickets, p.leg, p.option ?? 0)
        const held = t?.status === 'booked' || t?.status === 'waitlisted'
        // The plan has moved, and what he bought is for the old day.
        const dead = held && Boolean(t?.date) && t?.date !== leaves(o, day)
        return [
          {
            ...p,
            key: k,
            date: leaves(o, day),
            ...(held && !dead && t?.status === 'waitlisted' ? { waits: true } : {}),
            done: (!dead && (said || t?.status === 'booked')) || t?.status === 'not-needed' || go < at || gone,
          },
        ]
      }
      const d = p.day === undefined ? undefined : dates.get(p.day)
      if (!d || p.day === undefined) return []
      last = Math.max(last, istToMs(d.date, '23:00'))
      // He ends that day in another town now, by another way. Nobody needs a bed where he does not come.
      const way =
        d.type === 'trip'
          ? d.src.timeline.flatMap((t) => (t.legId && plan.options[t.legId] ? [legOf(pack, t.legId)] : [])).at(-1)
          : undefined
      const to = way && landing(way, optionOf(way, plan))
      if (d.type === 'trip' && to && d.src.stay && !isBerth(d.src) && apart(to, d.src.stay) && !apart(way?.primary.to, d.src.stay))
        return []
      // Or he sits in a night bus instead, and is there for breakfast.
      const ride = way && optionOf(way, plan)
      if (ride && (ride.arrDayOffset ?? 0) > (way.primary.arrDayOffset ?? 0) && (ride.arr ?? '') >= '04:00') return []
      return [{ ...p, key: k, date: d.date, done: said || have.beds.has(p.day) || istDate(at) > d.date }]
    })
    if (x.parts?.length && parts.every((p) => p.done)) continue
    const by = x.by ?? (x.on ? `${x.on}T20:00` : undefined)
    const due = by ? ms(by) + moved * 24 * HOUR : null
    // After the chart nobody sells Tatkal any more.
    const chart = /\btatkal\b/i.test(x.title) && x.parts?.some((p) => p.leg) && last ? charts : Number.POSITIVE_INFINITY
    const until0 = x.until ? ms(x.until) + moved * 24 * HOUR : last || null
    const until = until0 === null ? null : Math.min(until0, chart)
    /** The print shop is shut, and he can do nothing about it before it opens. */
    const hour = Number(istTime(at).slice(0, 2))
    const shops = /shops shut/i.test(x.mark ?? '') && (hour >= 19 || hour < 8)
    const desk = x.hours && due !== null && due < at ? deskOpens(at, x.hours) : at
    const shut = shops || desk > at
    const opens = shops ? istToMs(addDays(istDate(at), hour >= 19 ? 1 : 0), '08:30') : desk
    // The ride of today without a ticket stands before everything, also before a window that opens for another day.
    const today = !/\btatkal\b/i.test(x.title) && last > at && last - at < 12 * HOUR
    const late = due !== null && due < at
    const past = until !== null && until < at
    const fixed = WINDOW.test(x.mark ?? '')
    // Late and still useful comes first. Late for days already, it must not hide what he has to do within the next hours.
    // Late with no end ("print your papers") waits longer still, but not on the day it was meant for: ten minutes late is not late.
    // A window that opens within the hour, or shuts today, does not wait for anything.
    /** Everything that is left is waitlisted: bought, and nobody can buy it again. All he can do is look. */
    const waits = !past && parts.some((p) => !p.done) && parts.every((p) => p.done || p.waits)
    /** Without it he is not let in, and somebody has to read it first. Within four days of the border nothing on paper comes before it. */
    const gate = Boolean(permit?.needed && entry) && late && istToMs(entry as string) - at < 4 * 24 * HOUR
    const rank = past
      ? Number.MAX_SAFE_INTEGER
      : gate && !shut
        ? at - 1
        : waits && !(last > at && last - at < 12 * HOUR)
          ? at + 12 * HOUR
          : today
            ? at - 3
            : shut
              ? opens
              : due !== null && fixed && (late ? until !== null && until - at < 12 * HOUR : due - at < HOUR)
                ? at - 2
                : due === null
                  ? Number.MAX_SAFE_INTEGER - 1
                  : !late
                    ? due
                    : until === null && at - due > 14 * HOUR
                      ? at + 12 * HOUR
                      : until === null || at - due < 24 * HOUR || (until - at < 36 * HOUR && at - due < 7 * 24 * HOUR)
                        ? at - 1
                        : at + 3 * HOUR
    out.push({
      id: x.id,
      key,
      title: told(x.title),
      why: told(x.why),
      // "4 berths left" was seen for the old day. For the new one nobody has looked.
      mark: waits || (moves.length && /\b(left|free|seats?|berths?)\b/i.test(x.mark ?? '')) ? undefined : x.mark,
      fixed: fixed && !waits,
      url: x.url && told(x.url),
      minutes: x.minutes,
      parts,
      due,
      late,
      past,
      ...(shut && !past
        ? {
            say: shops
              ? 'The shops open again in the morning.'
              : `The office opens ${istDate(desk) === istDate(at) ? '' : istDate(desk) === addDays(istDate(at), 1) ? 'tomorrow ' : `on ${prettyDate(istDate(desk))} `}at ${istTime(desk)}.`,
          }
        : {}),
      ...(waits ? { say: 'Waitlisted. Look now and then if it is confirmed.' } : {}),
      ticks: [key, ...parts.flatMap((p) => (p.date ? [`${p.key}@${p.date}`] : []))],
      rank,
    })
  }
  // Several late at once: by the hour they were meant for. Same hour: in the order they were written.
  return out
    .map((d, i) => [d, i] as const)
    .sort(([a, i], [b, j]) => a.rank - b.rank || (a.due ?? 0) - (b.due ?? 0) || i - j)
    .map(([{ rank: _, ...d }]) => d)
}
