import { type BookingView, bookings } from '../core/bookings'
import { duration, istDate, istTime, istToMs } from '../core/clock'
import { alarmFor, hurried, RIDE } from '../core/glance'
import { inr } from '../core/money'
import {
  buildPlan,
  byWhen,
  type Choice,
  choices,
  goalOf,
  inBy,
  landing,
  legsInHand,
  lostTrack,
  type Moment,
  moments,
  offKey,
  plainName,
  setDelay,
  throughTo,
  whereAt,
} from '../core/planner'
import { isOff, sitsIn } from '../core/rough'
import type { LegOption } from '../core/types'
import { km } from '../journey/atlas'
import { ARRIVED } from '../journey/talk'
import { type Idea, nameKey, type Place } from './hear'
import {
  type Ask,
  type Button,
  brief,
  call,
  cap,
  clock,
  IRCTC,
  NTES,
  namesOf,
  onDay,
  online,
  open,
  phone,
  reply,
  rules,
  ruleTrust,
  same,
  srcOn,
  stateName,
  townNear,
  trust,
  way,
  web,
} from './know'
import type { Answer } from './types'

const MIN = 60_000
const HOUR = 60 * MIN

// ---------- which ride he means ----------
export interface Ride {
  b: BookingView
  /** Its place in the plan hour by hour. A journey of his own has none. */
  m?: Moment
}
export const ridesOf = ({ t }: Ask): Ride[] =>
  t.bookings.filter((b) => !t.plan.covered.has(b.leg.id)).map((b) => ({ b, m: t.line.find((m) => m.leg?.id === b.leg.id) }))
/** The ride he sits in by the plan. If his ticket is only waitlisted, nobody knows if they let him on. */
export const aboard = ({ t, own }: Ask): Moment | undefined => (own ? undefined : whereAt(t.line, t.now, t.done).riding)
/** The same as a ride. On a journey of his own there is no plan hour by hour: there his ticket says it, or the guess from the map. */
export function seat(a: Ask, all = ridesOf(a)): Ride | undefined {
  const m = aboard(a)
  const b = a.own ? sitsIn(a.t.bookings, a.t.now) : undefined
  return all.find((r) => (m ? r.m === m : b && r.b === b))
}
/** When he is there, on a ride nobody has looked up. `say` is the hour, and `sure` only if it stands on his ticket. */
export function there(a: Ask, r: Ride): { say: string; line: string; at?: number } | undefined {
  const { lands, departs, timed, option, arrives } = r.b
  const hours = option.rough?.hours
  const { now } = a.t
  if (!hours) return undefined
  if (lands) {
    const say = `at about ${clock(lands, now)}`
    return { say, at: lands, line: `By your ticket you arrive ${say}.` }
  }
  if (!timed || !hours[1] || arrives <= now) return undefined
  const [x, y] = [departs + hours[0] * HOUR, departs + hours[1] * HOUR]
  const say = x > now ? `between ${clock(x, now)} and ${clock(y, now)}` : `before ${clock(y, now)}`
  return { say, line: `You arrive ${say}. That is a guess from the map.` }
}
/** Every question about the end of such a ride. Undefined: nothing at all is known of it. */
function endOf(a: Ask, r: Ride | undefined, first = ''): Answer | undefined {
  const t = r && there(a, r)
  if (!r || !t) return undefined
  const on = r === seat(a, [r])
  const left = t.at && t.at > a.t.now ? ` That is in ${duration(t.at - a.t.now)}.` : ''
  const say = `${cap(t.say)}, in ${goal(r)}.${on ? left : ''}`
  return reply(first || say, {
    more: [
      first && say,
      on ? `You are on the ${what(r.b.option)} from ${r.b.leg.from}.` : line(a, r),
      t.at
        ? 'This is by your ticket. Nobody here knows if it runs late.'
        : 'That is a guess from the map. When it arrives stands on the ticket.',
      on && ticketSay(r),
    ],
    from: phone(t.at ? 'your ticket' : 'the map'),
    acts: [ticketPage(r, held(r) ? 'Open the ticket' : 'Open its page'), ...live(r.b.option).slice(0, 2)],
    sure: Boolean(t.at),
  })
}
/** "I am in Ellora", "मी वेरूळमध्ये आहे", and nothing else in the sentence. */
const AM_IN =
  /^(?:now |ok |yes )?(?:i am|i'?m|we are|we'?re)(?: now| already| finally)? (?:in|at) |^(?:(?:main?|mai|hum|ham|mi|amhi|aamhi|मैं|मै|हम|मी|आम्ही) ).*(?:\b(?:me|mein|main|madhe|madhye) (?:hu|hun|hoon|hoo|hain?|aahe|ahe|aahot|ahot)|(?:में|मे|मध्ये|त) (?:अब |आता )?(?:हूँ|हूं|हु|हुं|हैं|है|आहे|आहोत))(?: (?:ab|abhi|now|अब|अभी|आता))?[.! ]*$/iu
const NOT_YET = /\b(?:not|nahi|nahin|yet|when|if|agar|jab)\b|नहीं|नाही|अगर|जब|\?/iu
const ONLY: Idea[] = ['arrive', 'past', 'me', 'home', 'here', 'now', 'train', 'bus', 'flight', 'there'] as Idea[]
/** He says that he is there. It counts with one tap. Nothing of it is asked on the big trip: that has its own button on its first page. */
export function amThere(a: Ask): Answer | undefined {
  const { h, t } = a
  if (!a.own || t.phase !== 'during' || h.words > 7 || NOT_YET.test(h.text) || a.date) return undefined
  const came = ARRIVED.test(h.text)
  const [p] = h.places
  if ((!came && !(p && AM_IN.test(h.text))) || h.places.length > 1 || [...h.ideas].some((i) => !ONLY.includes(i))) return undefined
  // "Ellora bus pahunch gayi": the bus is there, and not he.
  if (
    /\b(?:bus|train|flight|gaa?di)\b(?! (?:se|ne|by))|(?:बस|ट्रेन|गाड़ी|गाडी)(?! (?:से|ने))/iu.test(h.text) &&
    !/\bby (?:bus|train)\b/i.test(h.text)
  )
    return undefined
  const all = ridesOf(a).filter((r) => !r.b.wrongDay)
  const open1 = all.filter((r) => !isOff(r.b, t.now))
  const r = open1.find((x) => x.b.date <= t.today && (x.b.arrives > t.now || x.b.option.rough?.home))
  const home = h.ideas.has('home') && !p
  if (r?.b.option.rough?.home && (home || !p || goes(r, p)))
    return reply('Welcome home. Say it on the first page, and the journey is closed.', {
      acts: [open('Go to the first page', '/go')],
      from: phone('your journey'),
    })
  if (home) return undefined
  if (r && (!p || goes(r, p)))
    return reply(`Good. Then you are in ${r.b.leg.to} from now on.`, {
      more: [`One tap, and tonight, the bed and the sights are those of ${r.b.leg.to}.`],
      from: phone('your journey'),
      acts: [{ label: `I am in ${r.b.leg.to}`, act: { do: 'there', leg: r.b.leg.id, town: r.b.leg.to } }, ticketPage(r)],
    })
  const last = all.findLast((x) => isOff(x.b, t.now))
  const in1 = last?.b.leg.to ?? srcOn(t, t.today)?.base
  if (r || !in1) return undefined
  if (!p || same(p, { name: in1 }) || (last && goes(last, p)))
    return reply(`Yes, you are in ${in1}. The plan has you there, too.`, {
      from: phone('your journey'),
      acts: [open('See today', '/go'), open('Where do I sleep tonight?', `/ask?q=${encodeURIComponent('Where do I sleep tonight?')}`)],
    })
  // He is a day or more ahead of his plan.
  const next = open1.find((x) => x.b.date > t.today)
  if (next && goes(next, p))
    return reply(`By your plan you go to ${next.b.leg.to} ${onDay(next.b.date, t.today)}. Are you there already?`, {
      from: phone('your journey'),
      acts: [{ label: `Yes, I left ${in1} today`, act: { do: 'change', change: [{ do: 'leave' }] } }, open('See today', '/go')],
    })
  return undefined
}
const ahead = (a: Ask, r: Ride) =>
  r.m
    ? r.m.cannot
      ? r.m === a.t.focus.stuck
      : r.m.start > a.t.now && !a.t.done.has(r.m.key)
    : r.b.date >= a.t.today && (!timed(r) || r.b.departs > a.t.now)
/** The next one that is still to come, or the broken one that everything after it hangs on. */
export function nextRide(a: Ask): Ride | undefined {
  const all = ridesOf(a)
  const stuck = a.t.focus.stuck
  return all.find((r) => ahead(a, r) && (!stuck || !r.m || r.m.n <= stuck.n))
}
const modeOf = (a: Ask): RegExp | undefined =>
  a.h.ideas.has('flight') || a.h.ideas.has('airport')
    ? /flight/
    : a.h.ideas.has('bus')
      ? /bus/
      : a.h.ideas.has('train')
        ? /train/
        : undefined
/** The next one of the kind he names: "the flight" is the flight, also when a train goes first. */
export const ofMode = (a: Ask): Ride | undefined => {
  const mode = modeOf(a)
  return mode && ridesOf(a).find((r) => mode.test(r.b.option.mode) && r.b.date >= a.t.today && !(r.m && a.t.done.has(r.m.key)))
}
export const goal = (r: Ride) => (r.m ? goalOf(r.m) : landing(r.b.leg, r.b.option).name)
const goes = (r: Ride, p: Place) =>
  p.whole ? r.b.leg.states.includes(p.code as never) : same(p, landing(r.b.leg, r.b.option)) || same(p, { name: r.b.leg.to })
const starts = (r: Ride, p: Place) =>
  p.whole
    ? townNear(r.b.option.from, 60)?.code === p.code
    : same(p, r.b.option.from) || (r.b.option.from.lat == null && same(p, { name: r.b.leg.from }))
/** "6E 2134" and "6e2134" are one flight, and "10001/10002" are two numbers of one train. */
const numbersOf = (o: LegOption) =>
  (o.number ?? '')
    .toLowerCase()
    .split('/')
    .map((x) => x.replace(/[^a-z0-9]/g, ''))
    .filter((x) => x.length > 2)
const tokens = (a: Ask) => {
  const w = a.h.text.match(/[a-z0-9]+/g) ?? []
  return new Set([...w, ...w.map((x, i) => x + (w[i + 1] ?? ''))])
}
/** The rides he names by their number. */
const numbered = (a: Ask) => {
  const said = tokens(a)
  return ridesOf(a).filter((r) => numbersOf(r.b.option).some((n) => said.has(n)))
}
/** A train number that stands on no ride of the plan. Five digits alone can be a sum, so something has to speak of a ride. */
const OF_RIDES = [
  'train',
  'ride',
  'cancelled',
  'late',
  'miss',
  'when',
  'tatkal',
  'platform',
  'pnr',
  'seat',
  'catch',
  'gone',
  'whereis',
  'where',
  'leave',
  'arrive',
  'which',
  'what',
]
const foreign = (a: Ask) =>
  numbered(a).length || (!OF_RIDES.some((i) => a.h.ideas.has(i)) && !/^\d{5}\W*$/.test(a.h.text))
    ? undefined
    : a.h.text.match(/(?<![\d₹.,])\d{5}(?![\d,])(?! ?(?:rs|rupe|rupa|inr|रु))/)?.[0]
/** A number he names makes the sentence one about a train or a flight. */
export const kindOf = (a: Ask): 'train' | 'flight' | 'bus' | undefined => {
  const [r] = numbered(a)
  if (!r) return foreign(a) ? 'train' : undefined
  const { mode } = r.b.option
  return mode === 'flight' || mode === 'bus' ? mode : 'train'
}
/**
 * The rides he can mean by the towns he names, the best guess first.
 * "From A" is the ride that starts there, and never the one that brings him to A. Then no other ride stands in for it.
 */
function byTown(a: Ask, all: Ride[]): Ride[][] {
  const { from, to } = a.h.ends
  if (from || to) return [all.filter((r) => (!from || starts(r, from)) && (!to || goes(r, to)))]
  return a.h.places.flatMap((p) => [all.filter((r) => goes(r, p)), p.whole ? [] : all.filter((r) => starts(r, p))])
}
/** "Train to Ranchi", and the plan has one: then he asks for it. */
export const planned = (a: Ask, mode: string, place: string) =>
  ridesOf(a).some(
    (r) =>
      r.b.option.mode === mode &&
      ahead(a, r) &&
      (nameKey(goal(r)) === nameKey(place) || a.h.places.some((p) => p.name === place && goes(r, p))),
  )
/** Does any ride of the plan start or end there? */
export const touches = (a: Ask, p: Place) => ridesOf(a).some((r) => goes(r, p) || starts(r, p))
/** Does a ride that is still to come go from this town to that one? */
export const startsIn = (a: Ask, to: Place, from: { name: string; lat?: number | null; lng?: number | null }) =>
  ridesOf(a).some((r) => ahead(a, r) && goes(r, to) && (same(from, r.b.option.from) || same(from, { name: r.b.leg.from })))
/** Has he said which ride? By its number, a town or a day. */
export const named = (a: Ask) => Boolean(a.h.places.length || a.date || numbered(a).length || foreign(a))
/** The ride a question is about: by its number, by its towns, by its day, by what it is, and else the one he sits in or the next one. */
export function rideFor(a: Ask, now: 'on board' | 'next' = 'next', any = false): Ride | undefined {
  const all = ridesOf(a)
  const mode = any ? undefined : modeOf(a)
  const on = seat(a, all)
  const best = (rs: Ride[]) => {
    const kind = mode ? rs.filter((r) => mode.test(r.b.option.mode)) : []
    const some = kind.length ? kind : rs
    return (now === 'on board' && on && some.includes(on) ? on : undefined) ?? some.find((r) => ahead(a, r)) ?? some.at(-1)
  }
  const thatDay = (rs: Ride[]) => (a.date ? rs.filter((r) => dayOf(r) === a.date) : rs)
  if (foreign(a)) return undefined
  const mine = numbered(a)
  if (mine.length) return best(thatDay(mine)) ?? best(mine)
  const groups = byTown(a, all)
  // Standing in a town, "the train of that town" is the one that still goes, and not the one that brought him.
  const still = (rs: Ride[]) => rs.filter((r) => r === on || ahead(a, r))
  // "The plane of Jaipur" is the one that starts there, if a train brings him to Jaipur.
  const kinds = mode ? groups.map((g) => g.filter((r) => mode.test(r.b.option.mode))).filter((g) => g.length) : []
  for (const pick of [...(a.date ? [thatDay] : []), still, (rs: Ride[]) => rs])
    for (const g of kinds.length ? kinds : groups) {
      const hit = best(pick(g))
      if (hit) return hit
    }
  if (a.h.places.length) return undefined
  if (a.date)
    return best(thatDay(all)) ?? all.find((r) => r.m && istDate(r.m.end) === a.date) ?? (a.own && a.date === a.t.today ? on : undefined)
  if (now === 'on board' && on) return on
  const next = nextRide(a)
  // "My night train" is the next one he sleeps in.
  const kind = mode ?? (a.h.ideas.has('ride') ? /./ : undefined)
  if (kind && a.h.ideas.has('night')) {
    const late = all.find((r) => ahead(a, r) && kind.test(r.b.option.mode) && r.m && timed(r) && istDate(r.m.start) < istDate(inBy(r.m)))
    if (late) return late
  }
  if (!mode || (next && mode.test(next.b.option.mode))) return next
  // Nobody has chosen how he goes on a journey of his own. Else "my flight" is a flight, and no train in its place.
  return all.find((r) => ahead(a, r) && mode.test(r.b.option.mode)) ?? (a.own ? next : undefined)
}
export const dayOf = (r: Ride) => (r.m ? istDate(r.m.start) : r.b.date)
/** Is its hour known: from a timetable, from him, or because one goes all day long? An hour that the plan only needs to go on is never said as if it were true. */
/** Of a ride that only his ticket knows the hour of, nobody can say when it is there. */
const halfKnown = (o: LegOption) => Boolean(o.onTicket && !o.arr)
const knows = (o: LegOption, typed: boolean) => Boolean((o.dep && !halfKnown(o)) || typed || o.till || /taxi|cab|auto/.test(o.mode))
export const timed = (r: Ride) => !r.m?.guess && knows(r.b.option, Boolean(r.b.timed))
/** The same for a moment of the plan. */
export const hourOf = ({ t }: Ask, m: Moment) => !m.guess && (!m.option || !m.leg || knows(m.option, Boolean(t.plan.times[m.leg.id]?.dep)))

/** The rides of a day that can be counted on: none that comes after a broken one. */
export const soundOn = (a: Ask, date: string) => ridesOf(a).filter((r) => dayOf(r) === date && !r.m?.cannot && !hangs(a, r))

// ---------- small pieces ----------
const what = (o: LegOption) => RIDE[o.mode]
const HALT = { bus: 'bus stand', train: 'railway station', flight: 'airport' }
/** The place he speaks of, in his own word. */
export const stand = (a: Ask): string =>
  /\bbus\b|\bst stand\b|बस/.test(a.h.text) ? HALT.bus : a.h.ideas.has('airport') || a.h.ideas.has('flight') ? HALT.flight : 'station'
/** A stop he typed himself is looked up by its name. The point of the plan is another corner, perhaps across the river. */
const standing = (r: Ride, o: LegOption): Button =>
  o.rough && !o.from.typed && /^(?:bus|train|flight)$/.test(o.mode)
    ? way({ name: `${HALT[o.mode as 'bus']} ${o.from.name}` }, `Show the way to the ${HALT[o.mode as 'bus']}`)
    : way(o.from.typed ? { name: `${o.from.name}, ${r.b.leg.from}` } : o.from, `Show the way to ${o.from.name}`)
const ticketPage = (r: Ride, label = 'Open the ticket') => open(label, `/tickets/${r.b.leg.id}`)
/** Where the railway itself tells him what no phone can know without a network. */
export const live = (o?: LegOption): Button[] =>
  !o || o.mode === 'train' ? [online, call('Call 139, press 2', '139'), web('Look on NTES', NTES)] : [online]
const held = (r: Ride) => /booked|waitlisted/.test(r.b.status)
export function ticketSay(r: Ride): string {
  const { b } = r
  if (b.status === 'booked') return b.ticket?.note ? `Your ticket is booked: ${b.ticket.note}.` : 'Your ticket is booked.'
  if (b.status === 'waitlisted') return 'Your ticket is waitlisted. Board only with CNF or RAC.'
  if (b.wrongDay) return `${brief(b.say)} That ticket is not good on this day.`
  return `${b.say.replace(/\.$/, '')}.`
}
/** Everything behind a broken ride hangs in the air until he has chosen how he goes on. */
const hangs = (a: Ask, r: Ride) => {
  const { stuck } = a.t.focus
  return stuck?.leg && r.m && r.m.n > stuck.n
    ? `This hangs on ${stuck.leg.from} to ${stuck.leg.to}, and that is still open. First choose how you go on there.`
    : undefined
}
const source = (a: Ask, r: Ride) =>
  // What stands on his own ticket needs nobody to confirm it.
  r.b.option.rough && held(r) && timed(r)
    ? { from: phone('your ticket'), sure: true, note: undefined }
    : trust(r.b.option, a.t.pack.sources, held(r) ? 'your plan and your ticket' : 'your plan')
const by = (a: Ask, r: Ride) => (r.m ? byWhen(a.t.line, r.m) : null)
const beThere = (a: Ask, r: Ride) => {
  const t = by(a, r)
  return t === null
    ? undefined
    : t <= a.t.now
      ? `Be at ${r.b.option.from.name} now.`
      : `Be at ${r.b.option.from.name} by ${clock(t, a.t.now)}.`
}
const late = (m?: Moment) => (m?.delay ? `You told me that it is ${duration(m.delay * MIN)} late. That is counted in.` : undefined)

/** The hour that stands on his ticket, if the plan has none or quite another one. */
const onTicket = (r: Ride) => {
  const { ticket, wrongDay, option } = r.b
  const at = ticket && ticket.status !== 'cancelled' && !wrongDay && /^\d\d:\d\d$/.test(ticket.boardAt ?? '') ? ticket.boardAt : undefined
  return at && (at !== option.dep || halfKnown(option)) ? at : undefined
}
/** Nobody has looked this ride up. It says so, and shows where it can be written down. But what his ticket says counts. */
export function unknown(a: Ask, r: Ride, about: 'start' | 'end' | 'place' = 'start'): Answer {
  const { b } = r
  const o = b.option
  const day = cap(onDay(dayOf(r), a.t.today))
  const hour = onTicket(r)
  const gone = hour && istToMs(dayOf(r), hour) <= a.t.now
  const ride = `${plainName(o)} from ${o.from.name} to ${goal(r)}`
  const leaves = hour && `${gone ? 'By your ticket it left' : 'By your ticket it leaves'} at ${hour} ${onDay(dayOf(r), a.t.today)}.`
  const acts = [ticketPage(r, hour ? 'Open the ticket' : 'Open its page'), o.mode === 'train' && web('Look on IRCTC', IRCTC), online]
  if (hour && about === 'start')
    return reply(gone ? `${leaves} ${cap(ride)}.` : `At ${hour} ${onDay(dayOf(r), a.t.today)}, as your ticket says: ${ride}.`, {
      more: [
        b.ticket?.pnr && `PNR ${b.ticket.pnr}.`,
        !gone && o.mode === 'flight' && 'Be at the airport two hours before that.',
        'When it arrives is not on the phone.',
      ],
      from: phone('your ticket'),
      acts: [ticketPage(r), !gone && standing(r, o), online],
    })
  const title = b.ticket && held(r) ? b.ticket.title : ''
  return reply(
    about === 'place'
      ? `Get down at ${goal(r)}. At what hour, I do not know.`
      : about === 'end' && hour
        ? `When it arrives is not on the phone. ${leaves}`
        : a.own
          ? `I do not know which ${what(o)}. Nobody has looked it up. ${day} you go from ${b.leg.from} to ${goal(r)}.`
          : `I do not know its time. ${day} you take ${ride}.`,
    {
      more: [
        about === 'end' && hour ? `${cap(ride)}.` : title && `Your ticket: ${title}.`,
        about === 'place' && leaves,
        held(r) ? undefined : o.howToCheck,
        !hour && 'Write the time on its page, and from then on I count with it.',
      ],
      ...(hour ? { from: phone('your ticket') } : {}),
      acts,
      sure: false,
    },
  )
}
const nameOf = (p: Place) => (p.whole && p.code ? stateName(p.code) : p.name)
/** No such ride in the plan. Better said than answered with another one. */
export function noRide(a: Ask): Answer {
  const all = ridesOf(a)
  const next = nextRide(a)
  const one = (rs: Ride[]) => rs.find((r) => ahead(a, r)) ?? rs.at(-1)
  const number = foreign(a)
  if (number) {
    const other = all.find((r) => [r.b.leg.primary, ...r.b.leg.planB].some((o) => numbersOf(o).includes(number)))
    const has = other ?? (a.h.places.length ? one(byTown(a, all).flat()) : next)
    return reply(`${number} is not in your plan.`, {
      more: [has && `${other ? 'For that way the plan has' : a.h.places.length ? 'The plan has' : 'The next one is'}: ${line(a, has)}`],
      acts: [has && ticketPage(has), open('See my tickets', '/tickets'), online],
    })
  }
  const { from, to } = a.h.ends
  if (from) {
    const out = one(all.filter((r) => starts(r, from)))
    const into = to && one(all.filter((r) => goes(r, to)))
    const back = to && one(all.filter((r) => starts(r, to) && goes(r, from)))
    if (back)
      return reply(`Your plan goes the other way, from ${nameOf(to)} to ${nameOf(from)}.`, {
        more: [line(a, back)],
        from: source(a, back).from,
        acts: [ticketPage(back), open('Open the plan', '/plan'), online],
      })
    return reply(
      to ? `Your plan has no ride straight from ${nameOf(from)} to ${nameOf(to)}.` : `No ride in your plan starts in ${nameOf(from)}.`,
      {
        more: [
          out && `From ${nameOf(from)} it has: ${line(a, out)}`,
          into && into !== out && `To ${nameOf(to as Place)} it has: ${line(a, into)}`,
          !out && !into && next && `The next one: ${line(a, next)}`,
        ],
        acts: [out && ticketPage(out), into && ticketPage(into, 'Open the other one'), open('Open the plan', '/plan'), online],
      },
    )
  }
  const where = a.h.places[0] && nameOf(a.h.places[0])
  const kind = modeOf(a)?.source
  // A ticket in his hand weighs more than a plan that does not know it.
  const day = a.date ?? a.t.today
  const loose = where
    ? undefined
    : a.t.tickets
        .filter((x) => /booked|waitlisted/.test(x.status) && !all.some((r) => r.b.leg.id === x.legId))
        .filter((x) => (a.date ? x.date === day : x.date >= day))
        .sort((x, y) => (x.date < y.date ? -1 : 1))[0]
  if (loose)
    return reply(
      `You hold a ticket for ${onDay(loose.date, a.t.today).replace(/^on /, '')}: ${loose.title || 'its name is not written down'}.`,
      {
        more: [loose.note && `${loose.note}.`, loose.pnr && `PNR ${loose.pnr}.`, 'It is not in your plan.'],
        from: phone('your ticket'),
        acts: [open('See my tickets', '/tickets'), open('Open the plan', '/plan')],
      },
    )
  return reply(
    where
      ? `There is no ride to ${where} in your plan.`
      : a.date
        ? `No ride ${onDay(a.date, a.t.today)}. You stay where you are.`
        : a.t.phase === 'after'
          ? 'No more rides. The trip is over.'
          : kind && next
            ? `No ${kind} ahead in your plan.`
            : 'No more rides in your plan.',
    {
      more: [next && `The next one: ${line(a, next)}`],
      acts: [next && ticketPage(next, 'Open the next one'), open('Open the plan', '/plan'), where ? online : undefined],
    },
  )
}
/** One ride in one line, for lists. */
export const line = (a: Ask, r: Ride) =>
  timed(r)
    ? `${clock(r.m?.start ?? r.b.departs, a.t.now)}, ${what(r.b.option)} from ${r.b.option.from.name} to ${goal(r)}.`
    : onTicket(r)
      ? `${onTicket(r)} ${onDay(dayOf(r), a.t.today)}, ${what(r.b.option)} from ${r.b.option.from.name} to ${goal(r)}.`
      : `${cap(onDay(dayOf(r), a.t.today))}, ${r.b.leg.from} to ${goal(r)}. Its time is not known.`

// ---------- when the plan is broken ----------
/** He cannot go on as planned. That comes before every other answer about what follows. */
export function broken(a: Ask, m: Moment): Answer {
  const { t } = a
  const no = m.cannot
  const ride = `${m.leg?.from} to ${m.leg?.to}`
  const late = open('Move the plan by a day', `/fix?why=late&leg=${m.leg?.id}`)
  if (!no || !m.leg || !m.option)
    return reply('The plan is broken here. First choose how you go on.', { acts: [open('See what still goes', '/go')], sure: false })
  if (lostTrack(t.focus, t.now))
    return reply('I do not know where you are. First tell me that, then the plan goes on from there.', {
      more: [`${ride} was planned for ${clock(m.start, t.now)}, and you never told me how it went.`],
      acts: [open('Say where I am', '/go'), late],
      sure: false,
    })
  const why = {
    time: `You cannot catch the ${istTime(m.start)} to ${m.leg.to}. You get to ${no.at.name} at ${clock(no.arrives, t.now)}.`,
    place: `You cannot take ${ride} as planned. It leaves from ${m.option.from.name}, and you are in ${no.at.name}.`,
    dark: `Do not start for ${m.leg.to} now. That road gets dark before you arrive.`,
    dead: `${(no.say ?? `${plainName(m.option)} does not go`).replace(/\.$/, '')}. Take another way from ${m.leg.from} to ${m.leg.to}.`,
    unsure: `I cannot say yet if you catch ${plainName(m.option)}. First write down the time of the ride before it.`,
    lost: `I do not know how ${ride} went. First tell me where you are.`,
  }[no.why]
  const list = no.why === 'unsure' || no.why === 'lost' ? [] : waysFrom(a, m, Math.max(no.arrives + 30 * MIN, t.now))
  return reply(why, {
    more: list.slice(0, 3).map((w) => wayLine(w, t.now)),
    acts: [open('See what still goes', '/go'), late, online],
  })
}
const waysFrom = ({ t }: Ask, m: Moment, after: number, not?: { option: number; later: number }): Choice[] =>
  choices(t.pack, t.ops, m, after, not, { at: m.cannot?.at, aboard: m.cannot?.option.number ?? null })
function wayLine(w: Choice, now: number): string {
  const name = plainName(w.o)
  const goes =
    w.leaves !== null
      ? `${clock(w.leaves, now)}: ${name}`
      : w.about
        ? `From about ${clock(w.about, now)}: ${name}`
        : `${name}: I do not know its time`
  const there = w.arrives !== null && w.leaves !== null ? `, there at ${clock(w.arrives, now)}` : ''
  return `${cap(goes)}${there}.${w.o.full ? ' It was full when I looked.' : w.breaks?.leg ? ` Then ${w.breaks.leg.from} to ${w.breaks.leg.to} is gone.` : ''}`
}

/**
 * Where he can really choose another way. For the ride he sits in, or the one that is gone, that is the sheet on the first screen.
 * For a later one it is the page of that ride.
 */
export const choose = (a: Ask, r: Ride): Button =>
  open('Choose how I go on', r.m && r.m.start <= a.t.now ? '/go?broke=missed' : `/tickets/${r.b.leg.id}`)
/** From when on he can take another ride there: when he has come in from the one before. */
const freeAt = ({ t }: Ask, r: Ride) => {
  const before = r.m && t.line.filter((m) => m.leg && !m.cannot && m.n < (r.m as Moment).n).at(-1)
  return Math.max(t.now, before ? inBy(before) + 30 * MIN : 0)
}

// ---------- the answers ----------
const besides = (a: Ask, r: Ride): string | undefined => {
  const mine = namesOf(a.t.pack)
  const p = a.h.places.find(
    (x) => !x.whole && x.lat != null && x.lng != null && !mine.some((m) => m.place.name === x.name || m.key === nameKey(x.name)),
  )
  const { from } = r.b.option
  const end = landing(r.b.leg, r.b.option)
  const spot = p && [end, from].find((s) => same(p, s))
  if (!p || !spot || spot.lat == null || spot.lng == null || nameKey(spot.name).includes(nameKey(p.name))) return undefined
  const far = km({ lat: p.lat as number, lng: p.lng as number }, { lat: spot.lat, lng: spot.lng })
  return far > 12
    ? `${p.name} is not in your plan. ${spot === end ? goal(r) : r.b.leg.from} is near it, about ${Math.round(far)} km.`
    : undefined
}
/** Every answer about one ride begins with the same three questions: is there one, is it broken, is its hour known. */
function about(a: Ask, r: Ride | undefined, say: (r: Ride, m: Moment) => Answer, asks: 'start' | 'end' | 'place' = 'start'): Answer {
  if (!r) return noRide(a)
  if (r.m?.cannot && !a.t.done.has(r.m.key)) return broken(a, r.m)
  if (!timed(r)) return unknown(a, r, asks)
  const m = r.m ?? ({ start: r.b.departs, end: r.b.arrives, leg: r.b.leg, option: r.b.option } as Moment)
  const out = say(r, m)
  const loose = hangs(a, r)
  const { note, sure } = source(a, r)
  // He names a town that is not in the plan, and the plan has one beside it. He has to know that it is another one.
  const other = besides(a, r)
  const more = [loose, other && out.say, ...(out.more ?? []), note].filter((x): x is string => Boolean(x)).slice(0, 4)
  return { ...out, ...(other ? { say: other } : {}), ...(more.length ? { more } : {}), sure: out.sure && sure && !loose }
}
export const leave = (a: Ask, r = rideFor(a)): Answer =>
  about(a, r, (r, m) => {
    const o = r.b.option
    const gone = m.start <= a.t.now
    return reply(
      `${gone ? 'It left at' : m.loose ? 'About' : 'At'} ${clock(m.start, a.t.now)}: ${plainName(o)} from ${o.from.name} to ${goal(r)}.`,
      {
        more: [
          !gone && beThere(a, r),
          !gone && ticketSay(r),
          o.rough ? there(a, r)?.line : `You arrive at ${clock(inBy(m), a.t.now)}.`,
          late(m),
        ],
        from: source(a, r).from,
        acts: [ticketPage(r), !gone && standing(r, o), ...(o.mode === 'train' ? [web('Look on NTES', NTES)] : [])],
      },
    )
  })
/** "When do I have to be at the station" is another hour than that of the train, and the one he must not get wrong. */
export const beAt = (a: Ask): Answer =>
  about(a, rideFor(a), (r, m) => {
    const o = r.b.option
    const t = by(a, r)
    return reply(
      t === null
        ? `Be there by ${clock(m.start - (o.mode === 'flight' ? 120 : 30) * MIN, a.t.now)}. By your ticket it leaves at ${clock(m.start, a.t.now)}.`
        : `${beThere(a, r)} It leaves at ${clock(m.start, a.t.now)}.`,
      {
        more: [
          `${plainName(o)} to ${goal(r)}.`,
          t === null && `${o.mode === 'flight' ? 'The two hours are' : 'The half hour is'} my own margin. The ticket may say more.`,
          r.b.leg.firstMile && brief(r.b.leg.firstMile),
        ],
        from: source(a, r).from,
        acts: [standing(r, o), ticketPage(r)],
      },
    )
  })
export const from = (a: Ask): Answer =>
  about(a, rideFor(a), (r, m) => {
    const o = r.b.option
    const asked = a.h.ideas.has('platform')
    return reply(
      o.mode === 'train' && asked
        ? `The platform is not on the phone. Your train leaves from ${o.from.name} at ${clock(m.start, a.t.now)}.`
        : `From ${o.from.name}, at ${clock(m.start, a.t.now)}: ${plainName(o)} to ${goal(r)}.`,
      {
        more: [
          beThere(a, r),
          asked && o.mode === 'train' && 'The board at the station shows the platform. The railway enquiry has it too.',
          r.b.leg.firstMile && brief(r.b.leg.firstMile),
        ],
        from: source(a, r).from,
        acts: asked ? [standing(r, o), ...live(o).slice(0, 2)] : [standing(r, o), ticketPage(r)],
        sure: !asked || o.mode !== 'train',
      },
    )
  })
export const which = (a: Ask): Answer =>
  about(a, rideFor(a), (r, m) =>
    reply(
      `${plainName(r.b.option)}, from ${r.b.option.from.name} to ${goal(r)}. It ${m.start > a.t.now ? 'leaves' : 'left'} at ${clock(m.start, a.t.now)}.`,
      {
        more: m.start > a.t.now ? [beThere(a, r), ticketSay(r)] : [r.m === aboard(a) ? ticketSay(r) : undefined],
        from: source(a, r).from,
        acts: [ticketPage(r), standing(r, r.b.option)],
      },
    ),
  )
/** He gets down where the last part of the same train ends, or first where he changes. */
const ends = (a: Ask, m: Moment) => {
  const last = throughTo(m)
  const change = m.change && m.change.at > a.t.now ? m.change : undefined
  return { at: change ? change.at : inBy(last), name: change ? change.spot.name : goalOf(last), change, last }
}
const ofOwn = (a: Ask, first?: (r: Ride) => string): Answer | undefined => {
  const r = a.own ? rideFor(a, 'on board') : undefined
  return endOf(a, r, r && first?.(r))
}
export const arrive = (a: Ask): Answer =>
  ofOwn(a) ??
  about(
    a,
    rideFor(a, 'on board'),
    (r, m) => {
      const on = m.start <= a.t.now && m.end > a.t.now
      const e = ends(a, m)
      const at = inBy(e.last)
      return reply(`At ${clock(at, a.t.now)}, in ${goalOf(e.last)}.${on ? ` That is in ${duration(at - a.t.now)}.` : ''}`, {
        more: [
          e.change && `First you change at ${e.name}, at ${clock(e.at, a.t.now)}.`,
          late(m),
          r.b.option.mode === 'train' && 'This is by the plan. If the train runs late today, only the railway knows.',
        ],
        from: source(a, r).from,
        acts: [ticketPage(r), ...(r.b.option.mode === 'train' ? live(r.b.option).slice(1) : [])],
      })
    },
    'end',
  )
export const off = (a: Ask): Answer =>
  ofOwn(a, (r) => `Get down at ${goal(r)}.`) ??
  about(
    a,
    rideFor(a, 'on board'),
    (r, m) => {
      const e = ends(a, m)
      const hour = istTime(e.at)
      return reply(`Get down at ${e.name}, at about ${clock(e.at, a.t.now)}.`, {
        more: [
          e.change &&
            (e.change.leaves ? `There you change. The next one leaves at ${clock(e.change.leaves, a.t.now)}.` : 'There you change.'),
          (hour < '08:00' || hour > '22:30') &&
            m.start < a.t.now + 24 * HOUR &&
            `Set the alarm for ${alarmFor(a.t.line, m, e.at, a.t.now)}.`,
          'Trains can be late. Ask the people beside you before you step out.',
          r.b.leg.lastMile && brief(r.b.leg.lastMile),
        ],
        from: source(a, r).from,
        acts: [ticketPage(r), ...(r.b.option.mode === 'train' ? live(r.b.option).slice(1) : [online])],
      })
    },
    'place',
  )
export const stops = (a: Ask): Answer =>
  ofOwn(a, (r) => `The stops on the way are not on the phone. You get down at ${goal(r)}.`) ??
  about(
    a,
    rideFor(a, 'on board'),
    (r, m) => {
      const e = ends(a, m)
      return reply(`The stops on the way are not on the phone. You get down at ${e.name}, at about ${clock(e.at, a.t.now)}.`, {
        more: [late(m)],
        from: source(a, r).from,
        acts: r.b.option.mode === 'train' ? [web('See the stops on NTES', NTES), ...live().slice(0, 2)] : [online, ticketPage(r)],
        sure: false,
      })
    },
    'place',
  )
/** "How long until", "kitna time bacha hai": the time from now, and not how long the ride takes. */
const UNTIL =
  /\b(?:until|till|til|left|remaining|more|bacha|bache|bachi|baki|baaki|urla|urle|urli|rahila|rahile|away)\b|बचा|बचे|बाकी|उरल|राहिल|बाक़ी/
export const long = (a: Ask): Answer =>
  ofOwn(a) ??
  about(
    a,
    rideFor(a, 'on board'),
    (r, m) => {
      const last = throughTo(m)
      const end = inBy(last)
      const on = m.start <= a.t.now && end > a.t.now
      const wait = !on && end > a.t.now && UNTIL.test(a.h.text) && a.h.places.length > 0
      return reply(
        on
          ? `Still ${duration(end - a.t.now)}. You are in ${goalOf(last)} at ${clock(end, a.t.now)}.`
          : wait
            ? `In ${duration(end - a.t.now)}. You are in ${goalOf(last)} at ${clock(end, a.t.now)}.`
            : `${duration(end - m.start)}, from ${istTime(m.start)} to ${istTime(end)}: ${plainName(r.b.option)} to ${goalOf(last)}, ${onDay(istDate(m.start), a.t.today)}.`,
        {
          more: [
            !on && m.start > a.t.now && `It leaves in ${duration(m.start - a.t.now)}.`,
            late(m),
            r.b.option.km ? `${r.b.option.km} km.` : undefined,
          ],
          from: source(a, r).from,
          acts: [ticketPage(r)],
        },
      )
    },
    'end',
  )
/** "Where is my train": the one he sits in or waits for. Hours after its time he can still sit in it, as long as he has not said that he is there. */
function hisRide(a: Ask): Ride | undefined {
  if (named(a) || a.own) return rideFor(a, 'on board')
  const { gone } = legsInHand(a.t.line, a.t.now, a.t.done)
  const on = ridesOf(a).find((r) => gone && r.m === gone)
  const mode = modeOf(a)
  const fits = on && (!mode || mode.test(on.b.option.mode))
  return (fits && a.t.done.has((gone as Moment).key) ? on : undefined) ?? atHand(a) ?? rideFor(a, 'on board')
}
/** Is it late now? That is never on the phone. What the plan says is, and so is the number that knows. */
export const isLate = (a: Ask): Answer =>
  (seat(a) && ofOwn(a, () => 'I cannot see that here.')) ||
  about(a, hisRide(a), (r, m) => {
    const o = r.b.option
    const on = m.start <= a.t.now
    const due = on && !m.delay && inBy(m) <= a.t.now
    return reply(
      m.delay
        ? `You told me that it is ${duration(m.delay * MIN)} late. So it ${on ? `gets to ${goal(r)}` : 'leaves'} at about ${clock(on ? inBy(m) : m.start, a.t.now)}.`
        : due
          ? `I cannot see that here. By the plan it was due in ${goal(r)} at ${clock(inBy(m), a.t.now)}.`
          : `I cannot see that here. By the plan it ${on ? `gets to ${goal(r)}` : `leaves ${o.from.name}`} at ${clock(on ? inBy(m) : m.start, a.t.now)}.`,
      {
        more: [
          plainName(o),
          o.lately && `Lately it came in at about ${o.lately}.`,
          !m.delay && 'If you know how late it is, tell me here, for example "2 hours late". Then the plan counts with it.',
        ],
        from: source(a, r).from,
        acts: live(o),
        sure: false,
      },
    )
  })
const startOf = (r: Ride) => r.m?.start ?? r.b.departs
/**
 * The ride that has just left, or is about to: "I missed my bus", "it is late", "it has not come" speak of this one, and never of
 * tomorrow's. On a journey of his own nobody has checked what goes there, so there "bus" and "train" are the same ride.
 */
function atHand(a: Ask): Ride | undefined {
  const { t } = a
  const mode = modeOf(a)
  const all = ridesOf(a).filter((r) => !mode || a.own || mode.test(r.b.option.mode))
  const { gone } = a.own ? { gone: undefined } : legsInHand(t.line, t.now, t.done)
  const left = a.own
    ? // One he has said he is off is over. Without an hour only its day is known, and that day ends at midnight.
      all.findLast((r) => !r.b.option.rough?.came && startOf(r) <= t.now && t.now - startOf(r) < (timed(r) ? 12 : 4) * HOUR)
    : all.find((r) => gone && r.m === gone && t.now - gone.start < 12 * HOUR)
  const next = all.find((r) => ahead(a, r) && (r.b.date === t.today || startOf(r) - t.now < 6 * HOUR))
  // He has come in with the one of this morning, and now stands at the next.
  return left && (!next || t.now - startOf(left) < 3 * HOUR || startOf(next) - t.now > 3 * HOUR) ? left : next
}
/** What he calls it, if nobody has checked what goes there. */
const called = (a: Ask, r: Ride) => (a.own && r.b.option.rough ? modeOf(a)?.source : undefined) ?? what(r.b.option)
/** After dark the next one is often tomorrow's, and then a bed comes before a ride. */
const dark = (now: number) => istTime(now) >= '20:30' || istTime(now) < '05:00'
/** The ride that is late: the one he names, else the one he sits in, else one that should have come in by now, else the next one. */
function lateRide(a: Ask, mins: number): Ride | undefined {
  const { t, h } = a
  const all = ridesOf(a)
  const on = aboard(a)
  const close = atHand(a)
  const best = (rs: Ride[]) => rs.find((r) => on && r.m === on) ?? rs.find((r) => r === close) ?? rs.find((r) => ahead(a, r))
  const mineToo = numbered(a)
  if (mineToo.length) return best(mineToo)
  const day = a.date && a.date !== t.today ? a.date : undefined
  const near = byTown(a, all).flat()
  if (near.length) return best(near.filter((r) => dayOf(r) === day)) ?? best(near)
  // "The one of the 20th is running late": his day, and not the train he sits in.
  if (day) return best(all.filter((r) => dayOf(r) === day))
  const mode = modeOf(a)
  const mine = (r: Ride | undefined) => (r && (!mode || mode.test(r.b.option.mode)) ? r : undefined)
  const now = mine(all.find((r) => on && r.m === on))
  if (now || h.places.length) return now
  if (a.own) return close ?? (mode ? all.find((r) => ahead(a, r) && mine(r)) : undefined) ?? nextRide(a)
  const next = mode ? all.find((r) => ahead(a, r) && mine(r)) : nextRide(a)
  // By the plan he is out of it. If it is that late, he still sits in it.
  const due = all.findLast(
    (r) =>
      mine(r) && r.m && !r.m.cannot && !t.done.has(offKey(r.m)) && inBy(r.m) <= t.now && r.m.end + (mins - (r.m.delay ?? 0)) * MIN > t.now,
  )
  return due && (!next?.m || next.m.start - t.now > 6 * HOUR) ? due : (next ?? close)
}
const inWords = (mins: number) => {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return [h && `${h} ${h === 1 ? 'hour' : 'hours'}`, m && `${m} min`].filter(Boolean).join(' ')
}
/** It stands and waits, and he with it. */
const WAITS =
  /\b(?:not (?:yet )?(?:come|arrived|left|here)|hasn'?t (?:come|arrived|left)|has not|still waiting|waiting for|nahi (?:aayi|aai|ayi|aaya|nikli|chali)|(?:aali|ali|aala|sutli) nahi)\b|नहीं आई|नहीं चली|आली नाही|सुटली नाही/
/**
 * He has told how late it is. The plan is counted once more with that, the same way as after his tap,
 * so what stands here is what he sees then.
 */
export function toldLate(a: Ask, mins: number): Answer {
  const { t } = a
  if (foreign(a)) return noRide(a)
  const r = lateRide(a, mins)
  // "Bus delayed by 40 min", and the next bus of the plan goes in two weeks: he means another one.
  if (r && !named(a) && (r.m?.start ?? r.b.departs) - t.now > 36 * HOUR)
    return reply(`Which one is late? Your plan has no ${what(r.b.option)} today or tomorrow.`, {
      more: [`The next one: ${line(a, r)}`],
      acts: [open('See my tickets', '/tickets'), ...live(r.b.option).slice(1)],
      sure: false,
    })
  if (r && !r.m && !r.b.wrongDay) return lateOwn(a, r, mins)
  return about(a, r, (r, m) => {
    const o = r.b.option
    const on = m === aboard(a) || m.start <= t.now
    const name = o.mode === 'train' && o.number ? `the ${o.number}` : `your ${what(o)}`
    if (on && m.change?.leaves && !m.change.gone && t.now >= m.change.leaves)
      return reply('By the plan you are on the second one now. Tell me how late it is on its card on the first screen.', {
        acts: [open('Open the first screen', '/go'), ...live(o).slice(1)],
        sure: false,
      })
    // It cannot have lost two hours ten minutes after its time. So it has not come yet, if he has not said that he sits in it.
    const early = on && !t.done.has(m.key) && t.now < m.start + Math.min(HOUR, mins * MIN)
    const from = !on || early || (WAITS.test(a.h.text) && m.start + mins * MIN > t.now) ? 'start' : 'way'
    const act = (from: 'start' | 'way') => ({ do: 'late', leg: r.b.leg.id, mins, from }) as const
    const line2 = moments(t.pack, buildPlan(t.pack, setDelay(t.ops, r.b.leg.id, mins, from)), { now: t.now, done: t.done })
    const m2 = line2.find((x) => x.leg?.id === r.b.leg.id)
    if (!m2) return unknown(a, r)
    const e = ends(a, m2)
    const there = `${e.change ? `at ${e.name}, where you change,` : 'there'} at about ${hour(e.at, t.now)}`
    const was = new Set(t.line.filter((x) => x.cannot).map((x) => x.key))
    const gone = line2.find((x) => x.leg && x.n > m2.n && x.cannot && !was.has(x.key))
    return reply(
      from === 'start'
        ? `Then ${name} leaves at about ${hour(m2.start, t.now)} and you are ${there}.`
        : `Then you are ${there.replace(/^there/, `in ${e.name}`)}.`,
      {
        more: [
          e.change &&
            (e.change.gone
              ? `The second one from ${e.name} does not wait for you then.`
              : e.change.leaves !== null && `From there you still get the second one, at ${clock(e.change.leaves, t.now)}.`),
          gone?.cannot?.why === 'time' &&
            `Then you cannot catch the ${istTime(gone.start)} to ${gone.leg?.to} ${onDay(istDate(gone.start), t.today)}. After your tap the first screen shows what still goes.`,
          gone?.cannot?.why === 'dark' &&
            `Then the road to ${gone.leg?.to} gets dark before you are there. After your tap the first screen shows what still goes.`,
          `${plainName(o)}, to ${goalOf(throughTo(m2))}.`,
          a.h.ideas.has('sleep') && 'Ring your hotel, and say at what time you come.',
        ],
        from: [phone('what you have just told me'), source(a, r).from],
        acts: [
          { label: `Count with ${inWords(mins)}`, act: act(from) },
          early && { label: 'I am on it already', act: act('way') },
          ...live(o).slice(1),
        ],
      },
    )
  })
}
/** The same on a journey of his own. Only his ticket knows an hour there, and the plan counts from that. */
function lateOwn(a: Ask, r: Ride, mins: number): Answer {
  const { t } = a
  const name = `your ${called(a, r)}`
  const { leg } = r.b
  if (!timed(r))
    return reply(`I do not know when ${name} to ${goal(r)} leaves, so I cannot count with ${inWords(mins)} more.`, {
      more: ['Write the hour of your ticket on its page. Then tell me again how late it is.'],
      from: phone('your plan'),
      acts: [ticketPage(r, 'Write the hour down'), ...live(r.b.option).slice(0, 2)],
      sure: false,
    })
  const early = r.b.departs <= t.now && t.now < r.b.departs + Math.min(HOUR, mins * MIN)
  const from = r.b.departs > t.now || early || (WAITS.test(a.h.text) && r.b.departs + mins * MIN > t.now) ? 'start' : 'way'
  const act = (from: 'start' | 'way') => ({ do: 'late', leg: leg.id, mins, from }) as const
  const plan = buildPlan(t.pack, setDelay(t.ops, leg.id, mins, from))
  const b = bookings(t.pack, plan, t.tickets, t.now).find((x) => x.leg.id === leg.id) ?? r.b
  const lands = b.lands && `in ${goal(r)} at about ${hour(b.lands, t.now)}`
  return reply(
    from === 'start'
      ? `Then ${name} to ${goal(r)} leaves at about ${hour(b.departs, t.now)}${lands ? `, and you are ${lands}` : ''}.`
      : lands
        ? `Then you are ${lands}.`
        : `Then you are in ${goal(r)} about ${inWords(mins)} later. The hour itself is not on your ticket here.`,
    {
      more: [
        `By your ticket it ${r.b.departs > t.now ? 'leaves' : 'left'} at ${hour(r.b.departs, t.now)}.`,
        from === 'start' && 'Stay where it stops. It can make up time and come sooner.',
        a.h.ideas.has('sleep') && 'Ring your hotel, and say at what time you come.',
      ],
      from: [phone('what you have just told me'), phone('your ticket')],
      acts: [
        { label: `Count with ${inWords(mins)}`, act: act(from) },
        early && { label: 'I am on it already', act: act('way') },
        ...(called(a, r) === 'train' ? live(r.b.option).slice(1) : [ticketPage(r)]),
      ],
    },
  )
}
const hour = (ms: number, now: number) => (istDate(ms) === istDate(now) ? istTime(ms) : clock(ms, now))
/** Can he still catch it: what he sees on the clock, counted for him. */
export const catchIt = (a: Ask): Answer => {
  const { t } = a
  const on = aboard(a)
  // It left a short while ago, and nobody has said if he is on it.
  const fresh = on && !t.done.has(on.key) && t.now - on.start < HOUR && !a.h.places.length && !a.date
  const r = fresh ? ridesOf(a).find((x) => x.m === on) : rideFor(a)
  return about(a, r, (r, m) => {
    const o = r.b.option
    if (m.start <= t.now)
      return reply(
        `By the plan it left at ${clock(m.start, t.now)}, ${duration(t.now - m.start)} ago. It may be late, so ask at once, or call 139.`,
        {
          more: [plainName(o), 'If it is gone, tap "It broke" on the first screen. There is another way.'],
          from: source(a, r).from,
          acts: [...live(o).slice(1, 2), open('See what still goes', '/go?broke=missed'), ...live(o).slice(2)],
          sure: false,
        },
      )
    const there = by(a, r)
    const late = r.m && hurried(t.line, r.m)
    return reply(
      there !== null && there <= t.now
        ? `Only if you go now. It leaves at ${clock(m.start, t.now)}, in ${duration(m.start - t.now)}.`
        : `Yes, there is time. It leaves at ${clock(m.start, t.now)}, in ${duration(m.start - t.now)}.`,
      {
        more: [
          beThere(a, r),
          late && `It is tight: you come in at about ${clock(late.end, t.now)}.`,
          plainName(o),
          'If the train itself is late, only the railway knows.',
        ],
        from: source(a, r).from,
        acts: [standing(r, o), ticketPage(r), ...live(o).slice(1, 2)],
      },
    )
  })
}
const STAND = 'At the bus stand, ask at the enquiry counter which bus goes next.'
/** Nothing of the plan goes now. So it was another one, and he is the one who knows which. */
function whichMissed(a: Ask): Answer {
  const kind = modeOf(a)?.source
  const next = nextRide(a)
  const last = ridesOf(a).findLast((r) => startOf(r) <= a.t.now)
  return reply(`Which one did you miss? Your plan has no ${kind ?? 'ride'} that leaves about now.`, {
    more: [
      kind === 'train' || kind === 'flight' ? 'Ask at the counter there what goes next.' : STAND,
      last && `The last one in your plan: ${line(a, last)}`,
      next && `The next one: ${line(a, next)}`,
    ],
    acts: [
      open('See my tickets', '/tickets'),
      ...live(kind === 'train' ? undefined : (next ?? last)?.b.option).slice(0, 1),
      open('Open the plan', '/plan'),
    ],
    sure: false,
  })
}
/** Nobody has looked up what else goes there. Then the ticket says what has left, and the people at the counter know the rest. */
function missedOwn(a: Ask, r: Ride, help: Button | undefined): Answer {
  const { now } = a.t
  const name = called(a, r)
  const to = goal(r)
  const at = startOf(r)
  const bus = name === 'bus'
  const night = dark(now)
  const ask = bus
    ? `Ask at the enquiry counter of the bus stand which bus goes next to ${to}.`
    : `Ask at the counter what goes next to ${to}.`
  const acts = [
    ...(help ? [help, ...live(r.b.option).slice(1, 2)] : []),
    !help && held(r) && ticketPage(r),
    night
      ? open('If I need a room', '/help/no-room-midnight')
      : bus && way({ name: `bus stand ${r.b.leg.from}` }, 'Show the way to the bus stand'),
    online,
  ]
  const on = held(r) ? 'your ticket' : 'your plan'
  const more = [
    bus && held(r) && 'Ring the number on the ticket: it may be late itself, or stop once more in town.',
    held(r) &&
      (help
        ? 'Do not board another train on the old ticket. It is not valid there.'
        : 'Ask the company if the ticket still counts on its next one.'),
    bus && 'No bus any more? Ask for a train or a shared cab.',
    night && 'Wait where there are people and light.',
  ]
  if (!timed(r))
    return reply(`I do not know what else goes to ${to}. ${ask}`, {
      more: [
        `In your plan: ${line(a, r)}`,
        r.b.date === a.t.today && !a.h.ideas.has('if') && 'At what hour yours leaves, I do not know. It may still come.',
        ...more,
      ],
      acts,
      sure: false,
    })
  if (at > now && !a.h.ideas.has('if'))
    return reply(`By ${on} the ${name} to ${to} leaves only at ${clock(at, now)}. Look again before you give up.`, {
      more: [`If it is gone: ${ask.replace(/^A/, 'a')}`, ...more],
      from: phone(on),
      acts,
      sure: source(a, r).sure,
    })
  return reply(
    a.h.ideas.has('if') && at > now ? ask : `Your ${name} to ${to} left at ${clock(at, now)}, ${duration(now - at)} ago. ${ask}`,
    {
      more: [...more, 'What else goes there is not on the phone. Nobody has looked it up.'],
      from: phone(on),
      acts,
      sure: false,
    },
  )
}
/** It is gone, or it may be. First what else goes, then the one thing not to do. */
export const missed = (a: Ask): Answer => {
  const { t } = a
  const sure = named(a) || a.h.ideas.has('if')
  const r = sure ? rideFor(a) : (atHand(a) ?? (t.focus.stuck ? nextRide(a) : undefined))
  const rule = rules.find((x) => x.id === 'missed-boarding')
  const help = open('What to do now', '/help/missed-train')
  if (!r) return sure ? noRide(a) : whichMissed(a)
  if (r.m?.cannot && !t.done.has(r.m.key)) return broken(a, r.m)
  const train = called(a, r) === 'train'
  if (!r.m?.leg || !timed(r)) return missedOwn(a, r, train ? help : undefined)
  const at = { option: t.plan.options[r.m.leg.id] ?? 0, later: t.plan.later[r.m.leg.id] ?? 0 }
  const ways = waysFrom(a, r.m, Math.max(r.m.start + 10 * MIN, t.now), at)
  const [first, ...rest] = ways
  // He says it is gone, and by the plan it has not left yet. A wrong clock or a wrong train costs less than the ride.
  if (r.m.start > t.now && !a.h.ideas.has('if'))
    return reply(`By the plan it leaves only at ${clock(r.m.start, t.now)}. Look again before you give up.`, {
      more: [
        line(a, r),
        first && `If it is gone: ${wayLine(first, t.now).replace(/^From/, 'from')}`,
        train && 'Do not board another train on the old ticket.',
      ],
      from: source(a, r).from,
      acts: [choose(a, r), train && help, ...live(r.b.option).slice(1, 2)],
      sure: source(a, r).sure,
    })
  return reply(
    first
      ? `There is another way: ${wayLine(first, t.now).replace(/^From/, 'from')}`
      : `I have no other ride to ${goal(r)} saved. Ask at the counter for the next one.`,
    {
      more: [
        ...rest.slice(0, 2).map((w) => wayLine(w, t.now)),
        train && 'Do not board another train on the old ticket. It is not valid there.',
        r.b.option.mode === 'bus' && STAND,
      ],
      from: rule && train ? [source(a, r).from, ruleTrust(rule).from] : source(a, r).from,
      acts: [choose(a, r), train && help, ...live(r.b.option).slice(1, 2)],
      sure: Boolean(first && !first.weak),
    },
  )
}
/** The night belongs to the evening before: what goes at one still goes "tonight". */
const tonight = (at: number, now: number) => at < istToMs(istDate(now - 4 * HOUR)) + 29 * HOUR
/** What he waits for: the one he names, the one that should have gone, or the one that goes soon. */
function due(a: Ask): Ride | undefined {
  const { t } = a
  if (named(a)) return rideFor(a)
  if (a.own) return atHand(a)
  const { gone } = legsInHand(t.line, t.now, t.done)
  const late = gone && !t.done.has(gone.key) && t.now - gone.start < 12 * HOUR ? gone : undefined
  const mode = modeOf(a)
  const next = nextRide(a)
  // What goes tomorrow cannot be the one he waits for.
  const soon = next && (next.m?.cannot || next.b.date === t.today || startOf(next) - t.now < 12 * HOUR) ? next : undefined
  const all = [late && ridesOf(a).find((r) => r.m === late), soon].filter((r): r is Ride => Boolean(r))
  if (!mode) return all[0]
  // One without an hour is passed over by the clock. It may still be the one he stands there for.
  return (
    all.find((r) => mode.test(r.b.option.mode)) ??
    ridesOf(a).find((r) => r.b.date === t.today && mode.test(r.b.option.mode) && !(r.m && t.done.has(r.m.key)))
  )
}
/** A cab has no hour of its own, and yet he can sit in it soon. */
const goesAt = (w: Choice) => w.leaves ?? w.about
/** The ways of the repair sheet that he can still take, what goes first in front. What was full, or nobody has checked, comes last. */
const soonest = (all: Choice[], now: number) => {
  const late = (w: Choice) => Number(Boolean(w.o.full)) + Number(w.weak)
  return all.filter((w) => (goesAt(w) ?? 0) >= now).sort((x, y) => late(x) - late(y) || (goesAt(x) as number) - (goesAt(y) as number))
}
/** The next ride of the plan, and what else goes there today: for a road that is closed, a strike, a bus that does not come. */
export function wayOut(a: Ask): { more: (string | undefined)[]; act: Button | undefined } {
  const r = due(a)
  if (!r?.m?.leg || a.own || r.m.start - a.t.now > 24 * HOUR) return { more: [], act: undefined }
  const at = { option: a.t.plan.options[r.m.leg.id] ?? 0, later: a.t.plan.later[r.m.leg.id] ?? 0 }
  const other = soonest(waysFrom(a, r.m, a.t.now, at), a.t.now).find((w) => tonight(goesAt(w) as number, a.t.now))
  return { more: [other ? `Else there is, ${wayLine(other, a.t.now).replace(/^From/, 'from')}` : undefined], act: choose(a, r) }
}
/** He stands there, and it does not come. Nobody on this phone knows if it still does, so: whom to ring, and what else goes. */
export function noShow(a: Ask): Answer {
  const { t } = a
  const r = due(a)
  const room = open('If I need a room', '/help/no-room-midnight')
  const mode = modeOf(a)
  if (!r)
    return reply(`Which one do you wait for? Your plan has no ${mode?.source ?? 'ride'} now.`, {
      more: [nextRide(a) && `The next one: ${line(a, nextRide(a) as Ride)}`],
      acts: [open('See my tickets', '/tickets'), room],
      sure: false,
    })
  if (r.m?.cannot && !t.done.has(r.m.key)) return broken(a, r.m)
  const train = called(a, r) === 'train'
  const ring = train
    ? 'Ring 139 or look at the board: it may only be late.'
    : r.b.option.mode === 'flight'
      ? 'Ask at the desk of the airline.'
      : 'Ring the number on your ticket, or ask at the stand: it may only be late.'
  if (!r.m?.leg || !timed(r) || a.own)
    return reply(ring, {
      more: [
        `In your plan: ${line(a, r)}`,
        called(a, r) === 'bus' && 'Ask at the next shop if the bus really stops here. Often it is across the road.',
        'I do not know what else goes there. Nobody has looked it up.',
      ],
      from: source(a, r).from,
      acts: [train && call('Call 139', '139'), ticketPage(r), room],
      sure: false,
    })
  const at = { option: t.plan.options[r.m.leg.id] ?? 0, later: t.plan.later[r.m.leg.id] ?? 0 }
  const ways = soonest(waysFrom(a, r.m, t.now, at), t.now)
  const today = ways.filter((w) => tonight(goesAt(w) as number, t.now))
  const first = today[0] ?? ways[0]
  const gone = r.m.start <= t.now
  return reply(
    `${gone ? 'It was due' : 'By the plan it leaves only'} at ${clock(r.m.start, t.now)}. ${
      first && today.length
        ? `If it does not come: ${wayLine(first, t.now).replace(/^From/, 'from')}`
        : `I know of nothing else that goes there ${istTime(t.now) >= '17:00' ? 'tonight' : 'today'}.`
    }`,
    {
      more: [
        ring,
        today[1] && wayLine(today[1], t.now),
        !today.length && first && `The next after that: ${wayLine(first, t.now)}`,
        train && 'The old ticket is not valid on another train.',
      ],
      from: source(a, r).from,
      acts: [choose(a, r), train ? call('Call 139', '139') : ticketPage(r), room],
      sure: false,
    },
  )
}
/** The other rides on the same way that he can still reach. */
export const waysFor = (a: Ask, r: Ride): string[] =>
  r.m?.leg && timed(r) && !a.own
    ? waysFrom(a, r.m, freeAt(a, r))
        .filter((w) => w.o !== r.b.option)
        .map((w) => wayLine(w, a.t.now))
    : []
/** Other rides than the planned one: only those somebody has looked up. "Earlier" is earlier than his, and "later" is later. */
export const others = (a: Ask): Answer => {
  // "Is there a later bus", and the plan has a train: it is that train he wants to leave aside.
  const r = rideFor(a, 'next', true)
  if (!r?.m?.leg || !timed(r)) return r ? unknown(a, r) : noRide(a)
  if (r.m.cannot) return broken(a, r.m)
  const { start } = r.m
  const mode = modeOf(a)
  const any = waysFrom(a, r.m, freeAt(a, r)).filter((w) => w.o !== r.b.option)
  const sort = mode ? any.filter((w) => mode.test(w.o.mode)) : []
  const all = sort.length ? sort : any
  const at = (w: Choice) => w.leaves ?? w.about ?? Number.NaN
  const [early, late] = [all.filter((w) => at(w) < start), all.filter((w) => at(w) >= start)]
  // "Another bus tonight": one that goes tomorrow is no yes.
  if (a.date === a.t.today && a.h.dated && !a.h.ideas.has('earlier') && !a.h.ideas.has('after2')) {
    const now = all.filter((w) => at(w) > a.t.now && tonight(at(w), a.t.now))
    const later = all.find((w) => !tonight(at(w), a.t.now))
    return reply(
      now.length ? `Yes, ${wayLine(now[0] as Choice, a.t.now).replace(/^From/, 'from')}` : 'No, I know of none that still goes today.',
      {
        more: [
          ...now.slice(1, 3).map((w) => wayLine(w, a.t.now)),
          later && `After that: ${wayLine(later, a.t.now)}`,
          'There may be one that nobody has looked up.',
        ],
        from: source(a, r).from,
        acts: [choose(a, r), ticketPage(r, 'See the other ways'), ...live(r.b.option).slice(0, 1)],
        sure: now.length > 0 && !now[0]?.weak,
      },
    )
  }
  const asked = a.h.ideas.has('earlier') ? 'earlier' : a.h.ideas.has('after2') ? 'later' : undefined
  const ways = asked === 'earlier' ? early : asked === 'later' ? late : all
  const rest = asked === 'earlier' ? late : early
  const mine = `Your plan has the ${istTime(start)}${istDate(start) === a.t.today ? '' : ` ${onDay(istDate(start), a.t.today)}`}.`
  return reply(
    ways.length
      ? `Yes, I know ${ways.length === 1 ? `one${asked ? '' : ' more'}` : ways.length}${asked ? ` that ${ways.length === 1 ? 'leaves' : 'leave'} ${asked}` : ways.length === 1 ? '' : ' more'}. ${mine}`
      : asked
        ? `No, I know none that leaves ${asked}. ${mine}`
        : 'I know no other one. There may be more that nobody has looked up.',
    {
      more: ways.length
        ? ways.slice(0, 3).map((w) => wayLine(w, a.t.now))
        : asked
          ? [
              rest[0] && `${asked === 'earlier' ? 'Later' : 'Earlier'} there is: ${wayLine(rest[0], a.t.now).replace(/^From/, 'from')}`,
              'There may be one that nobody has looked up.',
            ]
          : [],
      from: source(a, r).from,
      acts: [ticketPage(r, 'See the other ways'), ...live(r.b.option).slice(0, 2)],
      sure: ways.length > 0,
    },
  )
}
export const fare = (a: Ask): Answer => {
  const r = rideFor(a)
  if (!r) return noRide(a)
  const f = r.b.option.fare
  const paid = r.b.ticket?.costInr
  const [lo, hi] = [f?.lowInr, f?.highInr]
  const acts = [ticketPage(r, 'Open its page'), online]
  if (paid) return reply(`You paid ${inr(paid)} for it, ${r.b.leg.from} to ${goal(r)}.`, { from: phone('your ticket'), acts })
  if (!lo && !hi) return reply('I do not know the price. Nobody has looked it up.', { more: [line(a, r)], acts, sure: false })
  return reply(
    `${lo && hi && lo !== hi ? `${inr(lo)} to ${inr(hi)}` : `About ${inr((lo ?? hi) as number)}`}, ${plainName(r.b.option)} to ${goal(r)}.`,
    {
      more: [f?.cls ? `Class: ${f.cls}.` : undefined, f?.note, 'Prices change. Look again before you pay.'],
      from: source(a, r).from,
      acts,
      sure: source(a, r).sure,
    },
  )
}

// ---------- tickets ----------
/** Not asked for one by name: the ticket he needs next. */
const ticketFor = (a: Ask): Ride | undefined => {
  if (named(a) || modeOf(a)) return rideFor(a, 'on board')
  return seat(a) ?? ridesOf(a).find((r) => ahead(a, r) && r.b.option.book.rule !== 'on-the-spot') ?? nextRide(a)
}
const ofRide = (a: Ask, r: Ride) =>
  timed(r)
    ? `${plainName(r.b.option)}, ${clock(r.m?.start ?? r.b.departs, a.t.now)}, ${r.b.leg.from} to ${goal(r)}`
    : `${r.b.leg.from} to ${goal(r)}, ${onDay(dayOf(r), a.t.today)}`
const otherDay = (r: Ride) =>
  r.b.wrongDay
    ? `Careful: it is for ${onDay(r.b.wrongDay, '').replace(/^on /, '')}, and the plan has another day now. It is not good then.`
    : undefined
export function pnr(a: Ask): Answer {
  const r = ticketFor(a)
  if (!r) return noTicket(a)
  const { ticket } = r.b
  const seat = a.h.ideas.has('seat') && !a.h.ideas.has('pnr')
  const from = phone('your ticket')
  if (!ticket || (!ticket.pnr && !ticket.note))
    return reply(
      ticket?.files.length
        ? `The ${seat ? 'seat' : 'PNR'} is not written down, but the ticket itself is saved here.`
        : `No ${seat ? 'seat' : 'PNR'} is saved for ${ofRide(a, r)}.`,
      {
        more: [ticketSay(r)],
        from,
        acts: [ticketPage(r, ticket?.files.length ? 'Show the ticket' : 'Write it down')],
        sure: Boolean(ticket?.files.length),
      },
    )
  const copy: Button | false = ticket.pnr ? { label: 'Copy the PNR', act: { do: 'copy', text: ticket.pnr } } : false
  const first = seat
    ? ticket.note
      ? `Your ticket says ${ticket.note}.`
      : 'No seat is written down.'
    : ticket.pnr
      ? `Your PNR is ${ticket.pnr}.`
      : `No PNR is written down. Your note says ${ticket.note}.`
  return reply(`${first} It is for ${ofRide(a, r)}.`, {
    more: [
      otherDay(r),
      seat ? (ticket.pnr ? `PNR ${ticket.pnr}.` : undefined) : ticket.note ? `Your note: ${ticket.note}.` : undefined,
      ticket.status === 'waitlisted' && 'It is waitlisted. Board only with CNF or RAC.',
      ticket.status === 'cancelled' && 'This ticket is cancelled.',
    ],
    from,
    acts: [ticketPage(r), copy, ticket.status === 'waitlisted' && web('Look on IRCTC', IRCTC)],
  })
}
const noTicket = (a: Ask) => {
  if (!named(a)) return reply('No ride ahead needs a ticket.', { acts: [open('See all tickets', '/tickets')] })
  const no = noRide(a)
  return { ...no, say: no.say.replace(/\.$/, ', so there is no ticket either.') }
}
/** "What about the waiting list": the one that waits, and not the next one that is booked already. */
const waiting = (a: Ask) =>
  a.h.ideas.has('waitlist') && !a.h.places.length && !a.date
    ? ridesOf(a).find((r) => ahead(a, r) && r.b.status === 'waitlisted')
    : undefined
/** Booked, waitlisted or not at all. If a waiting list has moved, only the railway knows. */
export function isBooked(a: Ask): Answer {
  const r = waiting(a) ?? ticketFor(a)
  if (!r) return noTicket(a)
  const { b } = r
  const ride = ofRide(a, r)
  const other = ridesOf(a).find((x) => x !== r && ahead(a, x) && x.b.status === 'waitlisted')
  const from = phone(b.ticket ? 'your ticket' : 'your plan')
  const see = ticketPage(r)
  if (b.wrongDay)
    return reply(`Your ticket is for ${onDay(b.wrongDay, '').replace(/^on /, '')}, not for this day. The plan has ${ride}.`, {
      more: [b.say],
      from,
      acts: [see, web('Open IRCTC', IRCTC)],
    })
  if (b.status === 'booked')
    return reply(`Yes, it is booked. ${cap(ride)}.`, {
      more: [
        b.ticket?.note && `Your note: ${b.ticket.note}.`,
        b.ticket?.pnr && `PNR ${b.ticket.pnr}.`,
        other && `Still waitlisted: ${ofRide(a, other)}.`,
      ],
      from,
      acts: [see],
    })
  if (b.status === 'not-needed') return reply(`No ticket is needed for ${ride}.`, { more: [b.say], from, acts: [see] })
  if (b.status === 'waitlisted')
    return reply(`Not yet. It was waitlisted when you saved it: ${ride}.`, {
      more: [
        'If it has moved since, only the railway knows. Look on IRCTC, or call 139.',
        a.t.now < b.chart && `The chart is made by ${clock(b.chart, a.t.now)}.`,
        'Fully waitlisted means you may not board. RAC lets you board.',
      ],
      from: [from, ...rules.filter((x) => x.id === 'waitlist-board').map((x) => ruleTrust(x).from)],
      acts: [see, web('Look on IRCTC', IRCTC), call('Call 139', '139')],
      sure: false,
    })
  return reply(
    b.option.book.rule === 'on-the-spot' ? `No, and it need not be. You buy it there: ${ride}.` : `No, no ticket is saved for ${ride}.`,
    {
      more: [
        b.option.book.rule === 'on-the-spot' ? undefined : `${b.say.replace(/\.$/, '')}.`,
        b.option.book.where && `Where: ${b.option.book.where}.`,
      ],
      from,
      acts: [see, b.option.mode === 'train' && web('Open IRCTC', IRCTC)],
    },
  )
}
export const openSeats = (a: Ask) =>
  ridesOf(a).filter((r) => ahead(a, r) && r.b.status === 'to-book' && r.b.option.book.rule !== 'on-the-spot')
/** When the last-day tickets go on sale: for the ride he names, else for the next one that has such tickets at all. Never does it open with another train. */
export function tatkal(a: Ask): Answer {
  const rule = rules.find((r) => r.id === 'tatkal-open')
  const has = ridesOf(a).filter((r) => ahead(a, r) && r.b.opens !== null)
  const open2 = has.filter((r) => r.b.status === 'to-book' && a.t.now < r.b.chart)
  const one = named(a) && !(a.date && !a.h.places.length && !numbered(a).length && !foreign(a))
  // "At what hour does Tatkal open tomorrow" speaks of the day it opens. "For the train of tomorrow" speaks of the ride.
  const opensOn =
    a.date && !one && !['train', 'ride', 'bus', 'ticket'].some((x) => a.h.ideas.has(x as Idea))
      ? has.find((r) => r.b.opens !== null && istDate(r.b.opens) === a.date)
      : undefined
  if (one && !rideFor(a)) return noRide(a)
  // "Does Tatkal open tomorrow": the one that opens then, or the ride of that day.
  const onDate = a.date && !one ? has.find((r) => dayOf(r) === a.date || (r.b.opens !== null && istDate(r.b.opens) === a.date)) : undefined
  const r = one ? rideFor(a) : (opensOn ?? onDate ?? open2[0] ?? has.find((x) => a.t.now < x.b.chart) ?? has[0])
  const general = rule && { from: ruleTrust(rule).from, line: `${rule.rule} ${brief(rule.value ?? '')}` }
  if (!r || r.b.opens === null)
    return reply(r ? `There is no Tatkal for ${ofRide(a, r)}.` : a.own && general ? general.line : 'No ride ahead has Tatkal.', {
      more: [a.own && !r ? undefined : general?.line],
      from: general?.from,
      acts: [open('See all tickets', '/tickets'), web('Open IRCTC', IRCTC)],
    })
  const { opens } = r.b
  const said =
    a.t.now >= r.b.chart
      ? 'Tatkal is over for'
      : opens > a.t.now
        ? `Tatkal opens at ${clock(opens, a.t.now)}, in ${duration(opens - a.t.now)}, for`
        : `Tatkal has been open since ${clock(opens, a.t.now)} for`
  return reply(`${said} ${ofRide(a, r)}.`, {
    more: [
      a.t.now >= r.b.chart && 'The chart is made. What is left is current booking on IRCTC, or the counter.',
      held(r) && ticketSay(r),
      'Online it needs an IRCTC account checked with Aadhaar.',
    ],
    from: [phone('your plan'), ...(general ? [general.from] : [])],
    acts: [ticketPage(r, 'Open its page'), web('Open IRCTC', IRCTC)],
  })
}
