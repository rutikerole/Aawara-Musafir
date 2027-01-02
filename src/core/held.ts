import type { BookingView } from './bookings'
import { istToMs } from './clock'
import type { TicketRow } from './db'
import { legOf, type Moment, offKey, optionName, type Plan, strays } from './planner'
import type { TripPack } from './types'

export interface Room {
  name: string
  phone: string
  /** The night it is booked for. Rooms saved before this was kept are for the date the plan had at first. */
  date?: string
  /** The last night of it, when they let him stay on. */
  until?: string
}
/** Good for this night. A room without a date is for the night the plan had it for. */
export const goodFor = (room: Pick<Room, 'date' | 'until'>, night: string, planned = night) => {
  const first = room.date ?? planned
  return night >= first && night <= (room.until && room.until > first ? room.until : first)
}
export interface LooseRoom {
  day: number
  room: Room
  /** The night he booked. */
  was: string
  /** The night he really comes, if he still does. */
  now: string | null
}
/** Rooms booked for a night that the plan has moved or dropped. A hotel does not know that. */
export function looseRooms(pack: TripPack, plan: Plan, beds: ReadonlyMap<number, Room>, today: string): LooseRoom[] {
  return [...beds].flatMap(([day, room]) => {
    const was = room.date ?? pack.days.find((d) => d.day === day)?.date
    const own = plan.days.find((d) => d.type === 'trip' && d.src.day === day)
    const now = own?.date ?? null
    return was && !(now && goodFor(room, now, was)) && was >= today ? [{ day, room, was, now }] : []
  })
}

export interface LooseTicket {
  row: TicketRow
  name: string
  at: number
  /** Nobody published its hour, so none may be shown. */
  timed: boolean
}
/**
 * A ticket that the plan itself told him to buy beside the first one: a safety net. It is not in vain before he sits in the first one, or
 * holds a sure seat in it. Telling him to give it back earlier takes the net away while he is still in the air.
 */
export const isSpare = (pack: TripPack, b: BookingView, option: number, line: Moment[], done: ReadonlySet<string>): boolean =>
  option > 0 &&
  option !== b.optionIndex &&
  b.ticket?.status !== 'booked' &&
  pack.todo.some((x) => !/^try\b/i.test(x.title) && x.parts?.some((p) => p.leg === b.leg.id && p.option === option)) &&
  !line.some((m) => m.leg?.id === b.leg.id && !m.cannot && (done.has(m.key) || done.has(offKey(m))))

/** Tickets he still holds for rides he will not be on, the next one first. Before it leaves there may be money back. */
export function looseTickets(
  pack: TripPack,
  bookings: BookingView[],
  tickets: TicketRow[],
  line: Moment[],
  now: number,
  done: ReadonlySet<string>,
): LooseTicket[] {
  const dead = new Set(line.flatMap((m) => (m.leg && m.cannot && !/unsure|lost/.test(m.cannot.why) && !done.has(m.key) ? [m.leg.id] : [])))
  const rows = [
    ...strays(tickets, new Set(bookings.map((b) => b.leg.id))),
    ...bookings.flatMap((b) => [
      ...b.others.filter((x) => !isSpare(pack, b, x.option, line, done)),
      ...(b.ticket && /booked|waitlisted/.test(b.ticket.status) && (b.wrongDay || dead.has(b.leg.id)) ? [b.ticket] : []),
    ]),
  ]
  return rows
    .flatMap((row) => {
      const leg = legOf(pack, row.legId)
      const o = leg && [leg.primary, ...leg.planB][row.option]
      // The date on a ticket is the day it leaves, so the option's own shift must not be counted twice.
      const at = o?.dep && row.date ? istToMs(row.date, o.dep) : row.date ? istToMs(row.date, '23:59') : 0
      return at > now ? [{ row, name: o ? `${optionName(o)}, ${leg?.from} to ${leg?.to}` : row.title, at, timed: Boolean(o?.dep) }] : []
    })
    .sort((a, b) => a.at - b.at)
}
