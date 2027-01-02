import { addDays, istDate, istTime, istToMs, prettyDate } from './clock'
import type { TicketRow, TicketStatus } from './db'
import {
  arrival,
  departure,
  goalOf,
  isOver,
  leaves,
  legOf,
  legsOn,
  type Moment,
  moments,
  notThatDay,
  originOffset,
  type Plan,
  type PlanDay,
  sits as sitsOn,
  wrote,
} from './planner'
import { landsAt, sitsIn, thereOn, unseen } from './rough'
import { forDay, ticketOf } from './tickets'
import type { Leg, LegOption, TripPack } from './types'

/**
 * Tatkal opens one day before the train leaves its ORIGIN, not the day before you board.
 * AC classes 10:00, other classes 11:00 IST.
 */
export function opensAt(o: LegOption, boardDate: string, legDate: string): number | null {
  if (o.book.rule !== 'tatkal-ac' && o.book.rule !== 'tatkal-sl') return null
  const origin = addDays(boardDate, -originOffset(o, legDate))
  return istToMs(addDays(origin, -1), o.book.rule === 'tatkal-ac' ? '10:00' : '11:00')
}

export type Urgency = 'now' | 'soon' | 'later' | 'done' | 'on-the-spot' | 'missed'
export interface BookingView {
  leg: Leg
  option: LegOption
  optionIndex: number
  date: string
  /** The date this leg is travelled on, before any "same train tomorrow" of a single option. */
  sits: string
  status: TicketStatus
  ticket?: TicketRow
  /** Tickets still held for other trains on this leg. They have to be cancelled, or they were the right ones all along. */
  others: TicketRow[]
  /** He has a ticket for this train, but for another day. It does not let him board. */
  wrongDay?: string
  /** He typed in the time himself. */
  timed?: boolean
  opens: number | null
  /** For a train: when its first chart is made, at the latest. */
  chart: number
  departs: number
  arrives: number
  /** The hour he arrives, on a ride of his own journey whose ticket says it. */
  lands?: number
  urgency: Urgency
  say: string
}

const DAY = 86_400_000
/**
 * When the first chart is made at the latest: by 20:00 the evening before for a train that leaves from 05:01 to 14:00, and ten
 * hours ahead for the others. After that there is no Tatkal and no waiting list, only what is left over, as "current booking".
 * Counted from where the train starts. One that set out the evening before has its chart long before he boards it.
 */
export function chartBy(departs: number): number {
  const h = istTime(departs)
  return h > '05:00' && h <= '14:00' ? istToMs(addDays(istDate(departs), -1), '20:00') : departs - 10 * 3600_000
}
/** The same for a ride he boards on that day, wherever it comes from. */
export function chartFor(option: LegOption, boards: string, planned: string, departs: number): number {
  const { originTime } = option.book
  return chartBy(originTime ? Math.min(departs, istToMs(addDays(boards, -originOffset(option, planned)), originTime)) : departs)
}
export function bookings(pack: TripPack, plan: Plan, tickets: TicketRow[], at: number): BookingView[] {
  const out: BookingView[] = []
  for (const d of plan.days as PlanDay[]) {
    if (d.type !== 'trip') continue
    for (const leg of legsOn(pack, d.src, plan)) {
      // The plan alone says which train it is. A ticket for another one is shown as exactly that.
      const optionIndex = leg.planB[(plan.options[leg.id] ?? 0) - 1] ? (plan.options[leg.id] ?? 0) : 0
      const option = leg.planB[optionIndex - 1] ?? leg.primary
      const others = [...new Set(tickets.filter((t) => t.legId === leg.id && t.option !== optionIndex).map((t) => t.option))]
        .flatMap((i) => {
          const o = ticketOf(tickets, leg.id, i)
          const by = leg.planB[i - 1] ?? leg.primary
          return o ? [forDay(o, leaves(by, sitsOn(plan, d, leg)))] : []
        })
        .filter((t) => t.status === 'booked' || t.status === 'waitlisted')
      const sits = sitsOn(plan, d, leg)
      const date = leaves(option, sits)
      const held1 = ticketOf(tickets, leg.id, optionIndex)
      const ticket = held1 && forDay(held1, date)
      const planned = leaves(option, wrote(leg))
      const late = plan.delays[leg.id]
      const { rough } = option
      // Nobody has looked up a ride of his own journey. The hour that stands on his ticket is the only one there is.
      const good = rough && ticket && ticket.status !== 'cancelled' && (!ticket.date || ticket.date === date) ? ticket : undefined
      const onTicket = good?.boardAt || (option.onTicket && good ? option.dep : '')
      const typed = plan.times[leg.id]?.dep ?? (/^\d\d:\d\d$/.test(onTicket ?? '') ? (onTicket as string) : undefined)
      /** Only the day is known. It is still to come until that day is over. */
      const dayOnly = Boolean(rough) && !typed && !option.dep
      // A flight nobody gave me a time for may go until late. Until then it is still one to buy.
      const own = typed
        ? istToMs(date, typed)
        : (departure(option, sits) ?? istToMs(date, rough ? '23:59' : option.mode === 'flight' ? '21:00' : '09:00'))
      const planned1 = own + (late?.from === 'start' ? late.mins * 60_000 : 0)
      // What he says himself beats the clock: he can sit in an earlier one, and be there before the guess.
      const gone = rough?.there ?? (typed ? undefined : rough?.left)
      const departs = gone ? Math.min(planned1, gone) : planned1
      const there = thereOn({ option, date })
      const way = (late?.from === 'start' ? 0 : (late?.mins ?? 0)) * 60_000
      const ridden = departs + (rough?.hours[1] ?? 0) * 3600_000 + way
      const onPaper = good && landsAt(good.arrives, own)
      const lands = onPaper && onPaper + (late?.mins ?? 0) * 60_000
      // With an hour he sits in it as long as the guess from the map goes. Without one only the days of the plan are left.
      const guess = rough?.home
        ? Math.max(istToMs(there, '23:59'), ridden)
        : there > date && !typed && !rough?.left
          ? istToMs(there)
          : ridden
      const arrives = rough
        ? rough.there
          ? Math.min(lands ?? guess, rough.there)
          : rough.came && departs <= at
            ? Math.min(lands ?? guess, at)
            : (lands ?? guess)
        : (arrival(option, sits) ?? own + (option.durationMin ?? 360) * 60_000) + (late?.mins ?? 0) * 60_000
      const opens = opensAt(option, date, planned)
      const chart = option.mode === 'train' && !dayOnly ? chartFor(option, date, planned, departs) : Number.POSITIVE_INFINITY
      const left = departs - at
      const held = ticket?.status === 'booked' || ticket?.status === 'waitlisted'
      const wrongDay = ticket && held && ticket.date && ticket.date !== date ? ticket.date : undefined
      let status: TicketRow['status'] = ticket && ticket.status !== 'cancelled' && !wrongDay ? ticket.status : 'to-book'
      let urgency: Urgency
      let say: string
      if (option.paid && !ticket) [status, urgency, say] = ['not-needed', 'done', 'Part of the ticket for the ride before']
      else if (status === 'booked' || status === 'not-needed')
        [urgency, say] = ['done', status === 'booked' ? 'Booked' : 'No ticket needed']
      else if (departs < at) [urgency, say] = ['missed', 'This one has left']
      else if (status === 'waitlisted') [urgency, say] = ['now', 'Waitlisted. Line up plan B before the chart is made.']
      else if (dayOnly && date === istDate(at) && option.book.rule !== 'on-the-spot')
        [urgency, say] = ['now', 'It goes today. No ticket is saved here']
      else if (option.mode === 'train' && at >= chart && option.book.rule !== 'on-the-spot')
        [urgency, say] = ['now', 'The first chart is made. What is left is "current booking" in IRCTC, or ask at the counter']
      else if (left < (option.mode === 'flight' ? 3 : 2) * 3600_000 && option.book.rule !== 'on-the-spot')
        [urgency, say] = [
          'now',
          option.mode === 'flight'
            ? 'No ticket saved. Ask at the airline desk now.'
            : option.mode === 'bus'
              ? `No ticket saved. Buy it now: ${option.book.where}.`
              : 'No ticket saved. Ask at the counter now.',
        ]
      else if (option.book.rule === 'on-the-spot') [urgency, say] = ['on-the-spot', 'Buy it there']
      else if (opens !== null && opens > at && option.book.openNow)
        [urgency, say] = [
          departs - at < 4 * DAY ? 'now' : 'soon',
          `Try for a normal seat now. If none is left, Tatkal opens ${prettyDate(addDays(date, -originOffset(option, planned) - 1))}, ${option.book.rule === 'tatkal-ac' ? '10:00' : '11:00'}`,
        ]
      else if (opens !== null && opens > at)
        [urgency, say] = [
          opens - at < DAY ? 'soon' : 'later',
          `Tatkal opens ${prettyDate(addDays(date, -originOffset(option, planned) - 1))}, ${option.book.rule === 'tatkal-ac' ? '10:00' : '11:00'}`,
        ]
      else
        [urgency, say] = [
          departs - at < 4 * DAY || opens !== null ? 'now' : 'soon',
          opens !== null ? 'Tatkal is open now' : 'You can book this now',
        ]
      if (status === 'to-book' && departs > at && unseen(option))
        [urgency, say] = ['now', 'No ride known yet. Look up what goes, and when.']
      // "You can book this now", for a train that does not run that day, is the worst advice of all.
      const not = status === 'to-book' && departs > at ? notThatDay(option, date) : ''
      if (not) [urgency, say] = ['now', not]
      if (ticket?.status === 'cancelled' && departs > at) say = `This ticket is cancelled. Other ways are on its page. ${say}`
      // He kept it although he did not know if the seat is sure.
      if (good && leg.id.startsWith('own-') && status === 'to-book')
        [urgency, say] = ['now', 'Your ticket is saved. Is the seat sure? Say it on its page']
      if (wrongDay && departs > at) say = `Your ticket is for ${prettyDate(wrongDay)}. ${say}`
      out.push({
        wrongDay,
        // Gone before the hour of his ticket: then that hour is not the one he left at.
        timed: Boolean(typed) && departs === planned1,
        leg,
        option,
        optionIndex,
        date,
        sits,
        status,
        ticket,
        others,
        opens,
        chart,
        departs,
        arrives,
        ...(lands ? { lands } : {}),
        urgency,
        say,
      })
    }
  }
  return out
}

/** Before, during or after the trip. On the night bus home it is not over, whatever the last day of the plan was. */
export function phaseOf(
  pack: TripPack,
  plan: Plan,
  line: Moment[],
  list: BookingView[],
  at: number,
  done: ReadonlySet<string>,
): 'before' | 'during' | 'after' {
  if (pack.home) return 'after'
  if (istDate(at) < pack.startDate) return 'before'
  if (!isOver(plan, line, at, done)) return 'during'
  const out = sitsIn(list, at) || list.some((b) => b.option.rough && b.departs > at && /booked|waitlisted/.test(b.status))
  return out ? 'during' : 'after'
}

// ---------- calendar file: real alarms, even with no signal ----------

const icsTime = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/([,;])/g, '\\$1')
function fold(line: string): string {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  let size = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur)
      cur = ''
      size = 0
    }
    cur += ch
    size += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

export function calendarFile(pack: TripPack, plan: Plan, tickets: TicketRow[], at: number): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aawara Musafir//EN', 'CALSCALE:GREGORIAN']
  const add = (uid: string, start: number, mins: number, title: string, body: string, alarms: number[]) => {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}@aawara`,
      `DTSTAMP:${icsTime(at)}`,
      `DTSTART:${icsTime(start)}`,
      `DTEND:${icsTime(start + mins * 60_000)}`,
    )
    lines.push(`SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(body)}`)
    for (const a of alarms) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${a}M`, 'END:VALARM')
    lines.push('END:VEVENT')
  }
  for (const b of bookings(pack, plan, tickets, at)) {
    const name = [b.option.number, b.option.name].filter(Boolean).join(' ')
    if (b.opens && b.opens > at && b.status === 'to-book')
      add(
        `open-${b.leg.id}`,
        b.opens,
        20,
        `Tatkal opens: ${b.leg.from} to ${b.leg.to}`,
        `${name}. Log in 10 minutes early, passenger list ready.`,
        [30, 10],
      )
  }
  for (const m of moments(pack, plan)) {
    if (m.start < at || m.cannot) continue
    const leg = legOf(pack, m.item.legId)
    if (leg && m.option?.dep) {
      const lead = m.option.mode === 'flight' ? 180 : 90
      add(
        `go-${leg.id}-${m.key}`,
        m.start,
        30,
        `${leg.from} to ${leg.to}`,
        `${[m.option.number, m.option.name].filter(Boolean).join(' ')}. ${leg.ifItBreaks}`,
        [lead, 45],
      )
      // Asleep on board, and nobody calls out the town.
      const up = Number(istTime(m.end).slice(0, 2))
      if (m.option.mode !== 'flight' && m.end - m.start > 3 * 3600_000 && (up < 10 || up >= 22))
        add(
          `up-${leg.id}-${m.key}`,
          m.end - 45 * 60_000,
          30,
          `Wake up: ${goalOf(m)} at ${istTime(m.end)}`,
          'Pack, shoes on, phone and bag in hand. Look at the map: are you there yet?',
          [0],
        )
    }
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
