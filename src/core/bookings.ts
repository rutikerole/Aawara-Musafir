import { addDays, daysBetween, istToMs, prettyDate } from './clock'
import type { TicketRow, TicketStatus } from './db'
import { departure, leaves, legOf, legsOn, moments, optionOf, originOffset, type Plan, type PlanDay } from './planner'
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
  status: TicketStatus
  ticket?: TicketRow
  opens: number | null
  departs: number
  urgency: Urgency
  say: string
}

const DAY = 86_400_000
export function bookings(pack: TripPack, plan: Plan, tickets: TicketRow[], at: number): BookingView[] {
  const out: BookingView[] = []
  for (const d of plan.days as PlanDay[]) {
    if (d.type !== 'trip') continue
    for (const leg of legsOn(pack, d.src)) {
      const ticket = tickets.find((t) => t.legId === leg.id)
      const optionIndex = ticket && ticket.status !== 'to-book' ? ticket.option : (plan.options[leg.id] ?? 0)
      const option = optionIndex === 0 ? leg.primary : (leg.planB[optionIndex - 1] ?? optionOf(leg, plan))
      const sits = addDays(d.date, daysBetween(d.src.date, leg.date))
      const date = leaves(option, sits)
      const planned = leaves(option, leg.date)
      const departs = departure(option, sits) ?? istToMs(date, '09:00')
      const opens = opensAt(option, date, planned)
      const status = ticket?.status ?? 'to-book'
      let urgency: Urgency
      let say: string
      if (status === 'booked' || status === 'not-needed') [urgency, say] = ['done', status === 'booked' ? 'Booked' : 'No ticket needed']
      else if (departs < at) [urgency, say] = ['missed', 'This one has left']
      else if (status === 'waitlisted') [urgency, say] = ['now', 'Waitlisted. Line up plan B before the chart is made.']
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
      out.push({ leg, option, optionIndex, date, status, ticket, opens, departs, urgency, say })
    }
  }
  return out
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
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Aawara Traveller//EN', 'CALSCALE:GREGORIAN']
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
    if (m.start < at) continue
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
    }
  }
  lines.push('END:VCALENDAR')
  return `${lines.map(fold).join('\r\n')}\r\n`
}
