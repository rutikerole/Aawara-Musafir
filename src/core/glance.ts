import type { BookingView } from './bookings'
import { addDays, daysBetween, duration, istDate, istTime, istToMs, prettyDate } from './clock'
import { goodFor } from './held'
import { inr } from './money'
import {
  apart,
  bedNow,
  buildPlan,
  byWhen,
  type Focus,
  focusAt,
  landing,
  leaves,
  lostTrack,
  type Moment,
  moments,
  type Night,
  nightDate,
  offKey,
  type PlanOp,
  plainName,
  secondPart,
  sleepsIn,
  spare,
  takeWay,
  throughTo,
  type Way,
  waysOn,
  whereAt,
  wrote,
} from './planner'
import { unseen } from './rough'
import type { Due } from './todo'
import type { TripPack } from './types'

/** One of the three answers a tired man needs: what leaves next, where he sleeps, what to book. */
export interface Row {
  big: string
  small: string
  /** now: it cannot wait. ok: nothing to do. */
  tone: 'now' | 'ok' | 'plain'
  /** The bed he goes to at once, at the end of the night. */
  now?: boolean
}
export interface Glance {
  /** The hour to get up for a ride early in the morning, if no step of the plan names one. */
  wake: string
  ride: Row
  sleep: Row
  book: Row
  /** His own list: the most urgent thing on it that the line above does not say already. */
  todo?: Row
  /** The journey the first line speaks of. */
  leg?: Moment
  /** The booking the third line speaks of. */
  ticket?: BookingView
  /** The last journey has landed at home. */
  over: boolean
}
export const RIDE = {
  train: 'train',
  bus: 'bus',
  flight: 'flight',
  'shared-taxi': 'shared taxi',
  cab: 'cab',
  ferry: 'ferry',
  local: 'ride',
} as const

const MIN = 60_000
const HOUR = 3600_000
export const dayWord = (date: string, today: string) => {
  const n = daysBetween(today, date)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : prettyDate(date)
}
const cap = (s: string) => s[0]?.toUpperCase() + s.slice(1)

/** The hour it has to be done by, in words nobody has to work out. */
export function dueSay(d: Due, now: number): string {
  if (d.say) return d.say
  if (d.due === null) return 'No fixed hour.'
  const day = dayWord(istDate(d.due), istDate(now))
  if (d.past) return `Was for ${day}.`
  // Only an hour that somebody else set is a deadline. The others are the order I would do them in, and say so.
  if (!d.fixed) return d.late ? `Planned for ${day}.` : `${cap(day)}, about ${istTime(d.due)}.`
  const shuts = d.late && /^closes? (\d\d:\d\d)$/.exec(d.mark ?? '')
  if (shuts) return `Do it now, it closes at ${shuts[1]}.`
  if (d.late && /\bopens$/.test(d.mark ?? '')) return `Open since ${day === 'today' ? '' : `${day}, `}${istTime(d.due)}.`
  if (d.late) return `Late: was due ${day}, ${istTime(d.due)}.`
  return `${day === 'today' ? `Today by ${istTime(d.due)}, in ${duration(d.due - now)}` : `${cap(day)} by ${istTime(d.due)}`}.`
}

/** The seat that needs him first: a window that opens soon, or a journey that leaves soon without a ticket. */
export function nextToBook(
  bookings: BookingView[],
  at: number,
  gone: ReadonlySet<string> = new Set(),
): { b: BookingView; due: number } | undefined {
  return bookings
    .filter(
      (b) =>
        b.departs > at &&
        !gone.has(b.leg.id) &&
        (b.status === 'to-book' || b.status === 'waitlisted' || b.status === 'cancelled') &&
        b.option.book.rule !== 'on-the-spot',
    )
    .map((b) => {
      const last = b.departs - 2 * HOUR
      if (b.opens !== null && b.opens > at) return { b, due: Math.min(b.opens, last) }
      // The first half hour of a window is a race: nothing but a train about to leave comes before it.
      if (b.opens !== null && at - b.opens < HOUR / 2) return { b, due: Math.min(at, last) }
      // On sale already and leaving within a day or so: this comes next, unless another window opens this very half hour.
      return { b, due: b.departs - at < 30 * HOUR ? Math.min(at + HOUR / 2, last) : last }
    })
    .sort((a, b) => a.due - b.due || a.b.departs - b.b.departs)[0]
}

/** Rides ahead that he cannot be there for as things stand. No ticket for them, on any page, before he has chosen his way. */
export function outOfReach(t: {
  pack: TripPack
  ops?: PlanOp[]
  line: Moment[]
  now: number
  done: ReadonlySet<string>
  focus: Focus
}): Set<string> {
  const { line, now, done } = t
  const { stuck } = t.focus
  // Out of reach, or he sits in it already: neither is a seat to buy.
  const skip = new Set(line.flatMap((m) => (m.leg && Boolean(m.cannot) !== done.has(m.key) ? [m.leg.id] : [])))
  // He has no way to the next town yet. A seat from there that leaves before he can be there is not one to buy.
  if (stuck?.leg && stuck.cannot) {
    const from = Math.max(now, stuck.cannot.arrives)
    const there = waysOn(t.pack, stuck.leg, stuck.date, from, undefined, {
      at: stuck.cannot.at,
      aboard: stuck.cannot.option.number,
      called: t.ops && buildPlan(t.pack, t.ops).called,
    })
    if (t.ops && there.length) for (const id of beyond(t.pack, t.ops, stuck, there)) skip.add(id)
    // Nothing goes: two days is as far as I can look.
    let ready = Math.min(...there.map((w) => eta(w, from)), from + 48 * HOUR)
    // Then town by town: what he misses there he has to make up for before the next one counts.
    for (const m of line) {
      if (!m.leg || m.n <= stuck.n) continue
      if (m.start >= ready) ready = m.end
      else {
        skip.add(m.leg.id)
        ready = Math.min(...waysOn(t.pack, m.leg, m.date, ready).map((w) => eta(w, ready)), ready + 48 * HOUR)
      }
    }
  }
  return skip
}

/** When to wake up on board. If the plan's own step names an hour, that one: two alarm times for one night are worse than none. */
export function alarmFor(line: Moment[], m: Moment, stop: number, now = 0): string {
  const said =
    !m.delay && line.find((x) => !x.leg && x.item.kind === 'sleep' && x.start >= m.start && x.start < stop && /alarm/i.test(x.item.text))
  const hour = said && said.item.text.match(/alarms? (?:at|for) (\d\d:\d\d)/i)?.[1]
  // An hour after the train has arrived is an hour for another plan. It would carry him past his stop.
  if (said && hour) {
    const own = istToMs(istDate(said.start), hour)
    if ((own > said.start ? own : own + 24 * HOUR) < stop) return hour
  }
  // Usually late, on paper hours earlier, and the train goes on after his stop: the alarm is for the good day.
  const paper = m.paper !== undefined && stop === m.end && m.paper - 45 * 60_000 > Math.max(now, m.start) ? m.paper : stop
  return istTime(Math.floor((paper - 45 * 60_000) / 300_000) * 300_000)
}

export const BARE_SLEEP = /^Sleep\.?$/
/**
 * The hour to get up in a bed, for the night he is in or the next one. The headline, the line about the bed and the line for
 * whoever half wakes all ask here, so one night has one alarm. The plan's own hour goes first, unless a ride would be missed by it.
 */
export function getUp(line: Moment[], now: number, done: ReadonlySet<string>): number | null {
  const hour = Number(istTime(now).slice(0, 2))
  const three = istToMs(hour >= 3 && hour < 10 ? istDate(now) : addDays(nightDate(now), 1), '03:00')
  const { stuck } = focusAt(line, now, done)
  const real = line.filter((m) => !m.cannot && (!stuck || m.n < stuck.n))
  const words =
    real.filter((m) => !m.leg && m.item.kind === 'sleep' && m.start > three - 9 * HOUR && m.start < three + 4 * HOUR).at(-1)?.item.text ??
    ''
  const from = Math.max(now, three - 3 * HOUR)
  const ahead = real.filter((m) => m.start > from && !done.has(m.key) && m.item.kind !== 'sleep')
  const leg = ahead.find((m) => m.leg && !m.guess)
  // Be there, and before that the way there, and before that forty-five minutes to wash and pack.
  const there = leg && (byWhen(line, leg) ?? leg.start)
  // The way there counts only if it is made in the morning. Across the town the evening before is another matter.
  const way = leg && there && line.find((m) => m.key === `${leg.key}.to` && m.end > there - 3 * HOUR)
  const by = way ? way.start : there
  const hard = by ? by - 45 * MIN : Number.POSITIVE_INFINITY
  const own = words.match(/alarms? (?:at|for) (\d\d:\d\d)/i)?.[1]
  let up: number
  if (own) {
    const t = istToMs(istDate(three), own)
    const said = t > three + 12 * HOUR ? t - 24 * HOUR : t
    // It has rung. Whoever is still lying there knows.
    if (said <= now && said > three - 3 * HOUR && hard > now + 45 * MIN) return null
    up = said <= hard + 30 * MIN && said > now ? said : hard
  } else if (/\b(no|without an?) alarm\b/i.test(words)) up = hard < three + 5 * HOUR ? hard : Number.POSITIVE_INFINITY
  else {
    const first = ahead.find((m) => !m.leg && m.start > three)
    const call = ahead.find((m) => !m.leg && m.start < three + 7 * HOUR && /^(get|wake) up\b/i.test(m.item.text))
    up = call
      ? call.start <= hard + 30 * MIN
        ? call.start
        : hard
      : Math.min(first ? first.start - (first.item.kind === 'move' ? 45 * MIN : 0) : Number.POSITIVE_INFINITY, hard)
  }
  // Nobody sets an alarm for 04:24, and ten o'clock is not a night any more.
  if (!Number.isFinite(up) || up <= now || up > three + 7 * HOUR) return null
  const at = Math.floor(up / (5 * MIN)) * 5 * MIN
  return at > now ? at : null
}

/**
 * The alarm that still has to ring for the sleep he is in now. From three in the morning the Sleep row speaks of the next
 * bed, and at that very hour he half wakes, looks at the phone and wants to know how long he may still lie there.
 */
export function ringsAt(line: Moment[], now: number, done: ReadonlySet<string>): number | null {
  const hour = Number(istTime(now).slice(0, 2))
  if (hour >= 10 && hour < 20) return null
  const three = istToMs(hour >= 3 && hour < 10 ? istDate(now) : addDays(nightDate(now), 1), '03:00')
  // He sleeps where he changes: the second train has its own alarm.
  const two = secondPart(line, now)
  if (two?.night && (hour < 10 || hour >= 20)) return two.wake > now && two.wake < three + 9 * HOUR ? two.wake : null
  const { riding } = whereAt(line, now, done)
  if (riding) {
    const last = throughTo(riding)
    const stop = riding.change && riding.change.at > now ? riding.change.at : last.end
    if (riding.guess || riding.start > three || stop < three) return null
    const at = istToMs(istDate(stop), alarmFor(line, riding, stop, now))
    const ring = at > stop ? at - 24 * HOUR : at
    return ring > now ? ring : null
  }
  // In a bed, before midnight, the Sleep row says it.
  if (hour >= 20 || hour < 3) return null
  // Something of this morning has begun or is ticked: he is up.
  if (line.some((m) => m.start >= three && m.item.kind !== 'sleep' && !m.cannot && (m.start <= now || done.has(m.key)))) return null
  return getUp(line, now, done)
}

/** "Before dark" is no help at half past eight in the evening. */
export const roomBy = (now: number) => (istTime(now) >= '18:00' || istTime(now) < '05:00' ? 'now' : 'before dark')
export const secondKey = (m: Moment) => `${m.key}.second`
/** "This train, and that one from there": one line of his list for two tickets. */
export const namesBoth = (text: string) => (text.match(/\b\d{5}\b/g) ?? []).length > 1
/** Such a line ticked off: he holds the second half too, and nobody may send him to buy it again. */
export const bothHeld = (pack: TripPack, line: Moment[], ticked: readonly string[]): string[] =>
  line.flatMap((m) => {
    const option = m.leg && m.option ? [m.leg.primary, ...m.leg.planB].indexOf(m.option) : -1
    if (option < 0 || !m.option?.onward?.dep) return []
    const held = pack.todo.some((x) =>
      x.parts?.some((p) => {
        if (p.leg !== m.leg?.id || (p.option ?? 0) !== option || !namesBoth(p.text)) return false
        const own = `todo.${x.id}.${p.leg}${option ? `.${option}` : ''}`
        return ticked.some((c) => c === `todo.${x.id}` || c === own || c.startsWith(`${own}@`))
      }),
    )
    return held ? [secondKey(m)] : []
  })
/** A journey taken instead of the planned one, with a change on the way: does he hold the ticket from there? */
export function secondTicket(line: Moment[], now: number, done: ReadonlySet<string>, before = Number.POSITIVE_INFINITY) {
  const m = line.find(
    (x) =>
      x.leg &&
      x.option !== x.leg.primary &&
      !x.cannot &&
      !x.guess &&
      x.n < before &&
      x.change?.leaves &&
      !x.change.gone &&
      x.option?.onward?.dep &&
      x.change.leaves > now &&
      x.start < now + 24 * HOUR,
  )
  if (!m?.leg || !m.option || !m.change?.leaves || done.has(secondKey(m))) return undefined
  return { m, leaves: m.change.leaves, from: m.change.from ?? m.change.spot.name, to: landing(m.leg, m.option).name }
}

/** It left with him or without him, and no ticket says which: waitlisted, or cancelled. Until he has said it, no page may put him on board. */
export function unsaid(line: Moment[], bookings: BookingView[], now: number, done: ReadonlySet<string>): Moment | undefined {
  const open = (m: Moment) => /waitlisted|cancelled/.test(bookings.find((b) => b.leg.id === m.leg?.id)?.ticket?.status ?? '')
  const left = line.filter((m) => m.leg && !m.cannot && m.start <= now && now < m.end + 30 * HOUR).findLast(open)
  return left && !done.has(left.key) && !done.has(offKey(left)) && !line.some((m) => m.n > left.n && done.has(m.key)) ? left : undefined
}
/** What he came with was late and left him less than fifty minutes for the change. Returns that late ride. */
export function hurried(line: Moment[], m: Moment): Moment | undefined {
  const before = line.findLast((x) => x.leg && !x.cannot && x.n < m.n)
  return before?.delay && !m.loose && !m.guess && spare(before, m) < 50 * MIN ? before : undefined
}
/** The hour of a ride without a timetable is made up. As long as he has not typed it in, it is still one to book, not one he sits in. */
export const stillOpen = (list: BookingView[], line: Moment[], now: number, done: ReadonlySet<string>): BookingView[] =>
  list.map((b) => {
    const m = line.find((x) => x.leg?.id === b.leg.id)
    return m?.guess && !m.cannot && !done.has(m.key) && b.departs <= now && !/booked|waitlisted|not-needed/.test(b.status)
      ? { ...b, departs: m.start, arrives: m.end, urgency: 'now' as const, say: 'I do not know its time. Look it up and book it' }
      : b
  })
/** Rides of the plan as it is now that nothing in his written list speaks of: another way taken, or its second half. */
export function rideDues(t: {
  pack: TripPack
  ops?: PlanOp[]
  line: Moment[]
  now: number
  done: ReadonlySet<string>
  focus: Focus
  bookings: BookingView[]
  dues: Due[]
  checks: ReadonlySet<string>
}): Due[] {
  if (t.pack.home) return []
  const skip = outOfReach(t)
  const blank = { fixed: false, late: false, past: false }
  const listed = (b: BookingView) =>
    t.dues.some((d) => !d.past && d.parts.some((p) => p.leg === b.leg.id && (p.option ?? 0) === b.optionIndex)) ||
    // Ticked off: he has said that he holds it.
    t.pack.todo.some((x) =>
      x.parts?.some(
        (p) =>
          p.leg === b.leg.id &&
          (p.option ?? 0) === b.optionIndex &&
          [...t.checks].some((c) => c === `todo.${x.id}` || c.startsWith(`todo.${x.id}.${b.leg.id}`)),
      ),
    )
  // The plan as it was written has its own list. Only what came into it later has nobody who speaks of it.
  const written = new Set(t.pack.days.flatMap((d) => d.timeline.flatMap((x) => x.legId ?? [])))
  const changed = (b: BookingView) => b.optionIndex > 0 || b.sits !== wrote(b.leg) || !written.has(b.leg.id)
  const rides = t.bookings
    .filter(
      (b) =>
        b.status === 'to-book' &&
        b.departs > t.now &&
        b.option.book.rule !== 'on-the-spot' &&
        changed(b) &&
        !skip.has(b.leg.id) &&
        !listed(b),
    )
    .map((b): Due => {
      const key = `todo.ride.${b.leg.id}.${b.optionIndex}@${b.date}`
      const last = b.departs - 2 * HOUR
      return {
        ...blank,
        id: `ride.${b.leg.id}`,
        key,
        // Three lines that only say "Train" are no list.
        title: `Book${b.option.number ? '' : ':'} ${plainName(b.option)}${b.option.rough ? `, ${b.leg.from} to ${b.leg.to}` : ''}`,
        why: `${b.leg.from} to ${b.leg.to}, ${prettyDate(b.date)}. ${b.say}.`,
        url: b.option.book.url,
        parts: [{ text: plainName(b.option), leg: b.leg.id, option: b.optionIndex, key, date: b.date, done: false }],
        // A free seat today may be gone tomorrow.
        due: b.opens !== null && b.opens > t.now ? b.opens : Math.max(t.now, Math.min(last, b.departs - 48 * HOUR)),
        ...(b.option.rough && !b.timed
          ? { say: `It leaves ${dayWord(b.date, istDate(t.now))}.` }
          : last < t.now
            ? { say: `Now. It leaves at ${istTime(b.departs)}.` }
            : {}),
        ticks: [key],
      }
    })
  const half = secondTicket(t.line, t.now, t.done, t.focus.stuck?.n)
  const second: Due[] = half
    ? [
        {
          ...blank,
          id: `second.${half.m.key}`,
          key: `do.${secondKey(half.m)}`,
          title: `Book the second ticket: ${half.from} to ${half.to}`,
          why: `It leaves ${dayWord(istDate(half.leaves), istDate(t.now))} at ${istTime(half.leaves)}. It is a ticket of its own.`,
          parts: [],
          due: Math.min(half.leaves - 2 * HOUR, t.now + HOUR),
          ticks: [`do.${secondKey(half.m)}`],
        },
      ]
    : []
  const own = [...second, ...rides].filter((d) => !t.checks.has(d.key))
  // Tickets for rides that hang on a choice he has not made yet step back behind everything he can do now.
  const hangs = (d: Due) => {
    const open = d.parts.filter((p) => !p.done)
    return !d.past && open.length > 0 && open.every((p) => p.leg !== undefined && skip.has(p.leg))
  }
  if (t.dues.some(hangs)) {
    const wait = t.dues.filter(hangs).map((d): Due => ({ ...d, late: false, say: 'Wait with this one. First choose how you go on.' }))
    const rest = t.dues.filter((d) => !hangs(d))
    t = { ...t, dues: [...rest.filter((d) => !d.past), ...wait, ...rest.filter((d) => d.past)] }
  }
  if (!own.length) return t.dues
  // Where its hour puts it. The written list keeps its own order.
  const out = [...t.dues]
  for (const d of own) {
    const i = out.findIndex((x) => x.past || x.due === null || (!x.late && x.due > (d.due ?? 0)))
    out.splice(i < 0 ? out.length : i, 0, d)
  }
  return out
}

export const roomKey = (now: number) => `room.${nightDate(now)}`
/** A town the plan never meant to sleep in, and the day is nearly over: the name of the place to look for a room. */
export const needsRoom = (night: Night | null, now: number, done: ReadonlySet<string>): string => {
  const hour = Number(istTime(now).slice(0, 2))
  return night?.kind === 'bed' && !night.day && !night.unsure && (hour >= 15 || hour < 3) && !done.has(roomKey(now)) ? night.spot.name : ''
}

const eta = (w: Way, else_: number) => w.arrives ?? (w.leaves ?? w.about ?? else_) + 3 * HOUR
/** Rides of the next days that no way out of this trouble reaches any more. Worked out once for each question. */
let asked: { ops: PlanOp[]; key: string; out: string[] } | undefined
function beyond(pack: TripPack, ops: PlanOp[], stuck: Moment, ways: Way[]): string[] {
  const key = `${stuck.key} ${stuck.start} ${ways.map((w) => `${w.option}.${w.later}.${w.about ?? ''}`).join()}`
  if (asked?.ops === ops && asked.key === key) return asked.out
  const id = stuck.leg?.id ?? ''
  const lines = ways.map((w) => moments(pack, buildPlan(pack, takeWay(ops, id, w))))
  /** Gone for good, or behind another journey that is gone and that no way makes good in time. */
  const missed = (l: Moment[], m: Moment): boolean => {
    const x = l.find((y) => y.leg?.id === m.leg?.id)
    // Not in the line any more: that way goes past it, and nobody needs its ticket.
    if (!x || (x.cannot && x.cannot.why !== 'unsure')) return true
    const b = l.find((y) => y.leg && y.n < x.n && y.n > stuck.n && y.cannot && y.cannot.why !== 'unsure')
    if (!b?.leg || !b.cannot) return false
    const from = Math.max(b.cannot.arrives, stuck.cannot?.arrives ?? 0)
    return !waysOn(pack, b.leg, b.date, from, undefined, { at: b.cannot.at }).some(
      (w) => w.leaves && eta(w, from) <= (byWhen(l, x) ?? x.start),
    )
  }
  const near = lines
    .flatMap((l) => l.filter((m) => m.leg && m.n > stuck.n && m.start < stuck.start + 72 * HOUR))
    .filter((m, i, all) => all.findIndex((x) => x.leg?.id === m.leg?.id) === i)
  const out = near.flatMap((m) => (lines.every((l) => missed(l, m)) ? [m.leg?.id ?? ''] : []))
  asked = { ops, key, out }
  return out
}

export function glance(t: {
  pack: TripPack
  /** What he has changed so far. With it, the line about booking knows which rides are still within reach. */
  ops?: PlanOp[]
  line: Moment[]
  now: number
  done: ReadonlySet<string>
  focus: Focus
  night: Night | null
  bookings: BookingView[]
  beds: ReadonlyMap<number, { name: string; date?: string }>
  dues: Due[]
}): Glance {
  const { line, now, done, night } = t
  const { stuck } = t.focus
  const today = istDate(now)
  const lost = lostTrack(t.focus, now)
  const goesOn = new Set(line.flatMap((m) => (m.on ? [m.on] : [])))
  const leg = line.find((m) => m.leg && !goesOn.has(m) && !m.cannot && m.start > now && !done.has(m.key) && (!stuck || m.n < stuck.n))
  const ticket = leg && t.bookings.find((b) => b.leg.id === leg.leg?.id)

  /** The last journey has landed at home. What was not done by now was not needed. */
  const over = !stuck && night?.kind === 'home' && !night.leaving && !line.some((m) => m.leg && !m.cannot && m.end > now)

  // In the middle of a journey of two parts, the second part is what he must not miss.
  const part = secondPart(line, now)
  let ride: Row
  if (part?.m.change?.gone && (!stuck || part.m.n < stuck.n))
    ride = {
      big: `The ${istTime(part.leaves)} from ${part.spot.name} is gone`,
      small: `You get there at about ${istTime(part.at)}. Choose the next one below.`,
      tone: 'now',
    }
  else if (part && (!stuck || part.m.n < stuck.n)) {
    const on = istDate(part.leaves)
    const day = on === today ? '' : `${cap(dayWord(on, today))}, `
    const known = part.m.option?.onward?.dep
    const { by } = part
    ride = {
      big: cap(`${day}${known ? `${istTime(part.leaves)}, ` : ''}on to ${part.to}`),
      small: `${known ? (by <= now ? `Be at ${part.from} now.` : `From ${part.from}. Be there by ${istTime(by)}.`) : `From ${part.from}. Ask there when it leaves.`} It is a second ticket.`,
      tone: by - now < HOUR ? 'now' : 'plain',
    }
  } else if (leg?.leg && leg.option) {
    const o = leg.option
    const on = istDate(leg.start)
    const day = on === today ? '' : `${cap(dayWord(on, today))}, `
    const last = throughTo(leg)
    const over = leg.change?.leaves && istDate(leg.change.leaves) !== istDate(leg.change.at)
    // Without a time for the first half, nobody can say when the second one is. The seat to look for is the one to the change.
    const goal =
      over || (leg.guess && leg.change)
        ? leg.change?.spot.name
        : last.leg && last.option && last.option !== last.leg.primary
          ? landing(last.leg, last.option).name
          : last.leg?.to
    const by = byWhen(line, leg)
    const have =
      ticket?.status === 'booked' || ticket?.status === 'not-needed'
        ? ticket.ticket?.files.length
          ? ' Ticket saved.'
          : ''
        : ticket?.status === 'waitlisted'
          ? ' Waitlisted.'
          : o.book.rule === 'on-the-spot'
            ? o.mode === 'cab'
              ? ' You pay the driver.'
              : ' Buy the ticket there.'
            : ticket?.wrongDay
              ? ` Your ticket is for ${prettyDate(ticket.wrongDay)}.`
              : ' No ticket yet.'
    ride = leg.guess
      ? {
          big: `${day}${RIDE[o.mode]} to ${goal}`,
          small: unseen(o) ? 'No ride known yet. Look up what goes, and when.' : 'I do not know its time. Look it up and type it in.',
          tone: 'now',
        }
      : {
          big: `${day}${leg.loose ? 'about ' : ''}${istTime(leg.start)} ${RIDE[o.mode]} to ${goal}`,
          small: `${leg.loose && o.mode !== 'cab' ? 'No timetable: ask when it goes. ' : ''}${by === null ? `From ${o.from.name}.` : by <= now ? `Be at ${o.from.name} now.` : `Be at ${o.from.name} by ${istTime(by)}.`}${have}`,
          tone: by !== null && by - now < HOUR ? 'now' : 'plain',
        }
    // What he came with is late, and it eats the time to change. He has to know that hours before, not on the platform.
    const before = hurried(line, leg)
    if (before && before.end > now - HOUR && by !== null) {
      const after = waysOn(t.pack, leg.leg, leg.date, leg.start + 10 * MIN)
        .filter((w) => w.o !== leg.option && w.leaves && w.leaves < leg.start + 6 * HOUR && !w.o.full && w.o.mode !== 'cab')
        .sort((a, b) => (a.leaves ?? 0) - (b.leaves ?? 0))[0]
      ride.small = `Tight: you come in at about ${istTime(before.end)}. ${ride.small}${after?.leaves ? ` Too late for it? The ${after.o.number ?? RIDE[after.o.mode]} at ${istTime(after.leaves)}: tap It broke.` : ' Look at the other ways: tap It broke.'}`
      ride.tone = 'now'
    }
    ride.big = cap(ride.big)
  } else if (stuck?.leg)
    ride = {
      // After a missed change he stands in another town than the one this journey was to begin in.
      big: `${stuck.cannot && apart(stuck.cannot.at, stuck.leg.primary.from) ? stuck.cannot.at.name : stuck.leg.from} to ${stuck.leg.to}: no way yet`,
      small: lost ? 'First say where you are.' : 'Choose one of the ways below.',
      tone: 'now',
    }
  else
    ride = over
      ? { big: 'You are home', small: 'The road is done.', tone: 'ok' }
      : { big: 'No more journeys', small: 'After this one the road is done.', tone: 'ok' }

  // The hour to get up belongs beside the bed. For the second half of a journey it is counted from there.
  const up = part?.night ? part.wake : getUp(line, now, done)
  const wake = up !== null && up > now && (part?.night || up - now < 14 * HOUR) ? istTime(up) : ''
  let sleep: Row
  if (lost) sleep = { big: 'I do not know', small: 'First say where you are.', tone: 'now' }
  else if (!night) sleep = { big: 'I do not know', small: `Look for a room near the station ${roomBy(now)}.`, tone: 'now' }
  else if (night.kind === 'home')
    sleep = {
      big: 'Your own bed',
      small: night.leaving ? 'The trip starts from here.' : over ? 'The road is done.' : 'After the last ride.',
      tone: 'ok',
    }
  else if (night.kind === 'ride') {
    const { m } = night
    const last = throughTo(m)
    const stop = m.change && m.change.at > now ? m.change.at : last.end
    const unsure = t.bookings.find((b) => b.leg.id === m.leg?.id)?.status === 'waitlisted'
    sleep = {
      big: `On the ${m.option ? RIDE[m.option.mode] : 'way'} to ${m.change && m.change.at > now ? m.change.spot.name : last.option === last.leg?.primary ? last.leg?.to : last.leg && last.option ? landing(last.leg, last.option).name : ''}`,
      small: m.guess
        ? 'Its times are not known yet.'
        : `${unsure ? 'Only with CNF or RAC. ' : ''}${istTime(m.change?.leaves && m.change.at <= now ? m.change.leaves : m.start)} to ${istTime(stop)}. Alarm at ${alarmFor(line, m, stop, now)}${m.paper !== undefined && stop === m.end && now < m.paper - 45 * MIN ? `, because on paper it is in at ${istTime(m.paper)}` : ''}.`,
      tone: 'plain',
    }
  } else {
    const stay = night.day?.stay
    const saved = night.day && t.beds.get(night.day.day)
    // A room for another night is no room for this one.
    const booked = saved && (saved.date ?? t.pack.days.find((d) => d.day === night.day?.day)?.date)
    const mine = saved && booked && goodFor(saved, nightDate(now), booked) ? saved : undefined
    // A flight of tomorrow says nothing about tonight.
    const open = night.unsure?.option && leaves(night.unsure.option, night.unsure.date) === nightDate(now) ? night.unsure : undefined
    const flies = open?.option?.mode === 'flight' ? open : undefined
    const rolls = flies ? undefined : open
    sleep = {
      big: mine?.name || saved?.name || sleepsIn(night),
      small: flies
        ? flies.option && night.spot === flies.option.from
          ? 'It does not look like that flight goes today.'
          : 'Only if that flight goes today.'
        : rolls?.option
          ? `Only if that ${RIDE[rolls.option.mode]} does not go tonight.`
          : night.early
            ? `Your flight leaves at ${istTime(night.early.start)}. Stay close to the airport.`
            : mine
              ? stay?.area
                ? `${stay.area}.`
                : ''
              : saved && booked
                ? `Your room is for ${prettyDate(booked)}, not for tonight. Ask them for tonight too.`
                : stay
                  ? `No hotel saved yet.${stay.priceInr ? ` ${inr(stay.priceInr[0])}\u2060–\u2060${inr(stay.priceInr[1]).slice(1)}.` : ''}`
                  : done.has(roomKey(now))
                    ? 'You have a room.'
                    : `No bed was planned here. Take one ${roomBy(now)}.`,
      tone: mine ? 'ok' : 'plain',
    }
    // From three in the morning this line speaks of the next bed. That alarm is not for it.
    const hour = Number(istTime(now).slice(0, 2))
    // And if the headline says "Sleep. Alarm at 04:45", once is enough.
    const { current } = t.focus
    const told = current?.item.kind === 'sleep' && /alarm/i.test(current.item.text)
    if (wake && !told && (hour < 3 || hour >= 10)) sleep.small += ` Alarm at ${wake}.`
  }

  const own = lost ? undefined : bedNow(line, now)
  if (own?.stay && !(night?.kind === 'bed' && night.day?.stay?.area === own.stay.area))
    sleep = {
      big: own.stay.area,
      small: `Tonight: ${sleep.big}. ${sleep.small}`,
      tone: sleep.tone,
      now: true,
    }

  const skip = outOfReach(t)
  const next = nextToBook(t.bookings, now, skip)
  // The second half of a journey he took instead of the planned one: a ticket of its own, and nothing in the list knows of it.
  const half = secondTicket(line, now, done, stuck?.n)
  let book: Row
  // First things first: without the first ticket the second one is worth nothing.
  const whole = half && half.m.start > now && next?.b.leg.id === half.m.leg?.id && next?.b.status !== 'waitlisted'
  const waits = !next && t.bookings.some((b) => skip.has(b.leg.id) && b.departs > now && b.status === 'to-book')
  // No way to the next town yet, and the seat would be for a ride after that one. Only a window that opens now is worth a word before he has chosen.
  const race = next?.b.opens != null && next.b.opens - now < 14 * HOUR && now - next.b.opens < HOUR
  // By its place on the road, not by the clock: what he took instead may well leave after the ride it has made him miss.
  const place = (b: BookingView) => line.find((m) => m.leg?.id === b.leg.id)?.n ?? Number.POSITIVE_INFINITY
  const idle = Boolean(stuck?.leg && (lost || stuck.cannot) && next && place(next.b) > stuck.n && !race)
  if (half && !whole)
    book = {
      big: `${dayWord(istDate(half.leaves), today) === 'today' ? '' : `${cap(dayWord(istDate(half.leaves), today))}, `}${istTime(half.leaves)} from ${half.from} to ${half.to}`,
      small: 'The second ticket of this journey. Book it now.',
      tone: 'now',
    }
  else if ((!next && waits) || idle)
    book = {
      big: 'Wait with booking',
      small: lost ? 'First say where you are.' : 'First choose how you go on. What comes after hangs on it.',
      tone: 'plain',
    }
  else if (!next)
    book = {
      big: 'Nothing to book',
      small: t.bookings.some((b) => b.departs > now && b.status === 'booked')
        ? 'Every seat ahead is booked, or bought on the spot.'
        : 'No ride ahead needs a ticket before you are there.',
      tone: 'ok',
    }
  else {
    const { b, due } = next
    // The same train goes on, and he stays in it: one name for the ride, on every page.
    const m = line.find((x) => x.leg?.id === b.leg.id)
    const on = m?.on && throughTo(m).leg?.to
    const opens = b.opens !== null && b.opens > now ? b.opens : null
    const charted = b.option.mode === 'train' && b.option.book.rule !== 'on-the-spot' && !b.wrongDay && now >= b.chart
    const goes = `Leaves ${dayWord(istDate(b.departs), today)}, ${b.option.dep || b.timed ? istTime(b.departs) : 'time not known'}.`
    const tatkal = opens && `Tatkal opens ${istDate(opens) === today ? '' : `${dayWord(istDate(opens), today)}, `}${istTime(opens)}`
    // The station the ticket is for, unless the town he goes to has said it already.
    const tail = b.leg.to.match(/ \((?:ticket to )?(.*)\)$/)
    book = {
      big: `${/train|flight/.test(b.option.mode) && b.option.number ? b.option.number : `${cap(RIDE[b.option.mode])}, ${b.leg.from}`} to ${b.option === b.leg.primary ? (on ? `${on}${tail && !on.includes(tail[1] ?? '') ? tail[0] : ''}` : b.leg.to) : b.option.onward?.depDayOffset ? b.option.to.name : landing(b.leg, b.option).name}`,
      small:
        b.status === 'waitlisted'
          ? charted
            ? `Waitlisted. The chart is made: look for CNF or RAC now. ${goes}`
            : b.departs - now < 36 * HOUR
              ? `Waitlisted. Look again at ${istTime(b.chart)}${istDate(b.chart) === today ? '' : ` ${dayWord(istDate(b.chart), today)}`}, when the chart is made. Have a second way ready.`
              : `Waitlisted. ${goes}`
          : b.ticket?.status === 'cancelled'
            ? `Your ticket is cancelled. Choose another way first. ${goes}`
            : charted
              ? `Chart made. Try "current booking" in IRCTC, or the counter. ${goes}`
              : b.departs - now < (b.option.mode === 'train' ? 4 : 3) * HOUR
                ? b.say
                : tatkal && (!b.option.book.openNow || opens - now < 14 * HOUR)
                  ? `${tatkal}, in ${duration(opens - now)}. ${opens - now < 14 * HOUR ? '' : goes}`.trim()
                  : `${b.wrongDay ? `Your ticket is for ${prettyDate(b.wrongDay)}. Book again.` : 'Book it now.'} ${goes}`,
      tone: due - now < 14 * HOUR ? 'now' : 'plain',
    }
  }
  // Nobody prints their tickets after the last landing.
  const live = over ? [] : t.dues.filter((d) => !d.past)
  const top =
    live.find((d) => !(half && d.id === `second.${half.m.key}`) && (!next || !d.parts.some((p) => !p.done && p.leg === next.b.leg.id))) ??
    live[0]
  const todo: Row | undefined = top && {
    big: top.title,
    small: `${dueSay(top, now)}${live.length > 1 ? ` ${live.length - 1} more below.` : ''}`,
    tone: top.mark && ((top.fixed && top.late) || (top.due !== null && top.due - now < 6 * HOUR)) ? 'now' : 'plain',
  }
  return { ride, sleep, book, todo, leg, ticket: next?.b, wake, over }
}
