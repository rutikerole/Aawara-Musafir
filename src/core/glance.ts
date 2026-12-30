import type { BookingView } from './bookings'
import { addDays, daysBetween, duration, istDate, istTime, istToMs, prettyDate } from './clock'
import { inr } from './money'
import {
  apart,
  byWhen,
  type Focus,
  landing,
  lostTrack,
  type Moment,
  type Night,
  nightDate,
  secondPart,
  sleepsIn,
  throughTo,
  waysOn,
  whereAt,
} from './planner'
import type { Due } from './todo'
import type { TripPack } from './types'

/** One of the three answers a tired man needs: what leaves next, where he sleeps, what to book. */
export interface Row {
  big: string
  small: string
  /** now: it cannot wait. ok: nothing to do. */
  tone: 'now' | 'ok' | 'plain'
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

const HOUR = 3600_000
export const dayWord = (date: string, today: string) => {
  const n = daysBetween(today, date)
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : prettyDate(date)
}
const cap = (s: string) => s[0]?.toUpperCase() + s.slice(1)

/** The hour it has to be done by, in words nobody has to work out. */
export function dueSay(d: Due, now: number): string {
  if (d.due === null) return 'No fixed hour.'
  const day = dayWord(istDate(d.due), istDate(now))
  if (d.past) return `Was for ${day}.`
  // Only an hour that somebody else set is a deadline. The others are the order I would do them in, and say so.
  if (!d.fixed) return d.late ? `Planned for ${day}.` : `${cap(day)}, about ${istTime(d.due)}.`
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

/** When to wake up on board. If the plan's own step names an hour, that one: two alarm times for one night are worse than none. */
export function alarmFor(line: Moment[], m: Moment, stop: number): string {
  const said =
    !m.delay && line.find((x) => !x.leg && x.item.kind === 'sleep' && x.start >= m.start && x.start < stop && /alarm/i.test(x.item.text))
  const hour = said && said.item.text.match(/alarms? (?:at|for) (\d\d:\d\d)/i)?.[1]
  // An hour after the train has arrived is an hour for another plan. It would carry him past his stop.
  if (said && hour) {
    const own = istToMs(istDate(said.start), hour)
    if ((own > said.start ? own : own + 24 * HOUR) < stop) return hour
  }
  return istTime(Math.floor((stop - 45 * 60_000) / 300_000) * 300_000)
}

export const BARE_SLEEP = /^Sleep\.?$/
/** The hour to get up in a bed. The headline and the line about the bed both ask here, so one night has one alarm. */
export function getUp(line: Moment[], now: number, done: ReadonlySet<string>): number | null {
  const hour = Number(istTime(now).slice(0, 2))
  const from = hour >= 3 && hour < 10 ? now : istToMs(addDays(nightDate(now), 1), '03:00')
  const ahead = line.filter((x) => x.start >= from && !x.cannot && !done.has(x.key) && x.item.kind !== 'sleep')
  const first = ahead.find((x) => !x.leg)
  const leg = ahead.find((x) => x.leg && !x.guess)
  const by = leg && (line.find((x) => x.key === `${leg.key}.to`)?.start ?? byWhen(line, leg) ?? leg.start)
  const up = Math.min(first ? first.start - (first.item.kind === 'move' ? 45 * 60_000 : 0) : Infinity, by ? by - 45 * 60_000 : Infinity)
  // Nobody sets an alarm for 04:24.
  const whole = Math.floor(up / 300_000) * 300_000
  return Number.isFinite(up) && up > now ? Math.max(whole, now + 60_000) : null
}

/**
 * The alarm that still has to ring for the sleep he is in now. From three in the morning the Sleep row speaks of the next
 * bed, and at that very hour he half wakes, looks at the phone and wants to know how long he may still lie there.
 */
export function ringsAt(line: Moment[], now: number, done: ReadonlySet<string>): number | null {
  const hour = Number(istTime(now).slice(0, 2))
  if (hour >= 10 && hour < 20) return null
  const three = istToMs(hour >= 3 && hour < 10 ? istDate(now) : addDays(nightDate(now), 1), '03:00')
  const { riding } = whereAt(line, now, done)
  if (riding) {
    const last = throughTo(riding)
    const stop = riding.change && riding.change.at > now ? riding.change.at : last.end
    if (riding.guess || riding.start > three || stop < three) return null
    const at = istToMs(istDate(stop), alarmFor(line, riding, stop))
    const ring = at > stop ? at - 24 * HOUR : at
    return ring > now ? ring : null
  }
  // In a bed, before midnight, the Sleep row says it.
  if (hour >= 20 || hour < 3) return null
  // Something of this morning has begun or is ticked: he is up.
  if (line.some((m) => m.start >= three && m.item.kind !== 'sleep' && !m.cannot && (m.start <= now || done.has(m.key)))) return null
  const said = line
    .filter((m) => m.item.kind === 'sleep' && m.start <= now && m.start > now - 14 * HOUR)
    .at(-1)
    ?.item.text.match(/alarms? (?:at|for) (\d\d:\d\d)/i)?.[1]
  const own = said ? istToMs(istDate(now), said) : null
  if (own !== null && own <= now) return null
  const up = getUp(line, now, done)
  // Up at noon is not a night any more.
  if (own === null && (up === null || Number(istTime(up).slice(0, 2)) >= 10)) return null
  return own !== null && up !== null ? Math.min(own, up) : (own ?? up)
}

export const roomKey = (now: number) => `room.${nightDate(now)}`
/** A town the plan never meant to sleep in, and the day is nearly over: the name of the place to look for a room. */
export const needsRoom = (night: Night | null, now: number, done: ReadonlySet<string>): string => {
  const hour = Number(istTime(now).slice(0, 2))
  return night?.kind === 'bed' && !night.day && !night.unsure && (hour >= 15 || hour < 3) && !done.has(roomKey(now)) ? night.spot.name : ''
}

export function glance(t: {
  pack: TripPack
  line: Moment[]
  now: number
  done: ReadonlySet<string>
  focus: Focus
  night: Night | null
  bookings: BookingView[]
  beds: ReadonlyMap<number, { name: string }>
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
    const goal = over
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
            ? ' Buy the ticket there.'
            : ticket?.wrongDay
              ? ` Your ticket is for ${prettyDate(ticket.wrongDay)}.`
              : ' No ticket yet.'
    ride = leg.guess
      ? { big: `${day}${RIDE[o.mode]} to ${goal}`, small: 'I do not know its time. Look it up and type it in.', tone: 'now' }
      : {
          big: `${day}${istTime(leg.start)} ${RIDE[o.mode]} to ${goal}`,
          small: `${by === null ? `From ${o.from.name}.` : by <= now ? `Be at ${o.from.name} now.` : `Be at ${o.from.name} by ${istTime(by)}.`}${have}`,
          tone: by !== null && by - now < HOUR ? 'now' : 'plain',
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

  // A second train early in the morning: the hour to get up belongs beside the bed.
  // So does one that the plan never knew about, after a missed night train. The plan's own hour goes first.
  const said = line.some(
    (x) =>
      !x.leg &&
      leg &&
      x.end > now &&
      x.start < leg.start &&
      /\balarm\b|\b(get|wake) up\b|wake-up/i.test(x.item.text) &&
      !BARE_SLEEP.test(x.item.text),
  )
  const early = leg && !leg.guess && Number(istTime((byWhen(line, leg) ?? leg.start) - 45 * 60_000).slice(0, 2)) < 9
  const up = part?.night ? part.wake : early && !said ? getUp(line, now, done) : null
  const wake = up !== null && up > now && (part?.night || up - now < 14 * HOUR) ? istTime(up) : ''
  let sleep: Row
  if (lost) sleep = { big: 'I do not know', small: 'First say where you are.', tone: 'now' }
  else if (!night) sleep = { big: 'I do not know', small: 'Look for a room near the station before dark.', tone: 'now' }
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
        : `${unsure ? 'Only with CNF or RAC. ' : ''}${istTime(m.change?.leaves && m.change.at <= now ? m.change.leaves : m.start)} to ${istTime(stop)}. Alarm at ${alarmFor(line, m, stop)}.`,
      tone: 'plain',
    }
  } else {
    const stay = night.day?.stay
    const mine = night.day && t.beds.get(night.day.day)
    sleep = {
      big: mine?.name || sleepsIn(night),
      small: night.unsure
        ? night.unsure.option && night.spot === night.unsure.option.from
          ? 'It does not look like that flight goes today.'
          : 'Only if that flight goes today.'
        : night.early
          ? `Your flight leaves at ${istTime(night.early.start)}. Stay close to the airport.`
          : mine
            ? (stay?.area ?? '')
            : stay
              ? `No hotel saved yet.${stay.priceInr ? ` ${inr(stay.priceInr[0])}\u2060–\u2060${inr(stay.priceInr[1]).slice(1)}.` : ''}`
              : done.has(roomKey(now))
                ? 'You have a room.'
                : `No bed was planned here. ${Number(istTime(now).slice(0, 2)) >= 18 || Number(istTime(now).slice(0, 2)) < 5 ? 'Take one now.' : 'Take one before dark.'}`,
      tone: mine ? 'ok' : 'plain',
    }
    // From three in the morning this line speaks of the next bed. That alarm is not for it.
    const hour = Number(istTime(now).slice(0, 2))
    if (wake && (hour < 3 || hour >= 10)) sleep.small += ` Alarm at ${wake}.`
  }

  const skip = new Set(line.flatMap((m) => (m.cannot && m.leg && !done.has(m.key) ? [m.leg.id] : [])))
  // He has no way to the next town yet. A seat from there that leaves before he can be there is not one to buy.
  if (stuck?.leg && stuck.cannot) {
    const from = Math.max(now, stuck.cannot.arrives)
    const there = waysOn(t.pack, stuck.leg, stuck.date, from, undefined, { at: stuck.cannot.at, aboard: stuck.cannot.option.number })
    // Nothing goes: two days is as far as I can look.
    let ready = Math.min(...there.map((w) => w.arrives ?? w.leaves ?? from), from + 48 * HOUR)
    // Then town by town: what he misses there he has to make up for before the next one counts.
    for (const m of line) {
      if (!m.leg || m.n <= stuck.n) continue
      if (m.start >= ready) ready = m.end
      else {
        skip.add(m.leg.id)
        ready = Math.min(...waysOn(t.pack, m.leg, m.date, ready).map((w) => w.arrives ?? w.leaves ?? ready), ready + 48 * HOUR)
      }
    }
  }
  const next = nextToBook(t.bookings, now, skip)
  let book: Row
  if (!next) book = { big: 'Nothing to book', small: 'Every seat ahead is booked, or bought on the spot.', tone: 'ok' }
  else {
    const { b, due } = next
    const opens = b.opens !== null && b.opens > now ? b.opens : null
    const goes = `Leaves ${dayWord(istDate(b.departs), today)}, ${b.option.dep || b.timed ? istTime(b.departs) : 'time not known'}.`
    const tatkal = opens && `Tatkal opens ${istDate(opens) === today ? '' : `${dayWord(istDate(opens), today)}, `}${istTime(opens)}`
    book = {
      big: `${/train|flight/.test(b.option.mode) && b.option.number ? b.option.number : `${cap(RIDE[b.option.mode])}, ${b.leg.from}`} to ${b.option === b.leg.primary ? b.leg.to : b.option.onward?.depDayOffset ? b.option.to.name : landing(b.leg, b.option).name}`,
      small:
        b.status === 'waitlisted'
          ? `Waitlisted. ${goes}`
          : b.departs - now < 3 * HOUR
            ? b.say
            : tatkal && (!b.option.book.openNow || opens - now < 14 * HOUR)
              ? `${tatkal}, in ${duration(opens - now)}. ${opens - now < 14 * HOUR ? '' : goes}`.trim()
              : `${b.wrongDay ? `Your ticket is for ${prettyDate(b.wrongDay)}. Book again.` : 'Book it now.'} ${goes}`,
      tone: due - now < 14 * HOUR ? 'now' : 'plain',
    }
  }
  // Nobody prints their tickets after the last landing.
  const live = over ? [] : t.dues.filter((d) => !d.past)
  const top = live.find((d) => !next || !d.parts.some((p) => !p.done && p.leg === next.b.leg.id)) ?? live[0]
  const todo: Row | undefined = top && {
    big: top.title,
    small: `${dueSay(top, now)}${live.length > 1 ? ` ${live.length - 1} more below.` : ''}`,
    tone: top.mark && ((top.fixed && top.late) || (top.due !== null && top.due - now < 6 * HOUR)) ? 'now' : 'plain',
  }
  return { ride, sleep, book, todo, leg, ticket: next?.b, wake, over }
}
