import { kmBetween } from '../../atlas/project'
import { addDays, dowOf, istDate, istTime, istToMs } from '../../core/clock'
import { roomBy, unsaid } from '../../core/glance'
import {
  bedNow,
  byWhen,
  departure,
  inBy,
  isBerth,
  landing,
  type Moment,
  nightAt,
  nightDate,
  optionOf,
  plainName,
  type Spot,
  secondPart,
  sleepsIn,
  throughTo,
  whereAt,
} from '../../core/planner'
import type { Mode } from '../../core/types'
import type { Trip } from '../store'

type At = [number, number]
export type Told = Pick<Trip, 'pack' | 'plan' | 'line' | 'now' | 'today' | 'done' | 'focus' | 'phase'> & Partial<Pick<Trip, 'bookings'>>

/** Something on the map he may want to walk to. */
export interface Goal {
  id: 'bed' | 'ride' | 'place' | 'other'
  at: At
  /** Small line above. */
  head: string
  name: string
  /** One more thing worth knowing, under the name. */
  say?: string
  /** What the plan says about the way there. Worth more than a line on a map when it is far. */
  tip?: string
  /** Only the area is known, never the house: metres around the point. */
  soft?: number
  glyph: string
  /** The plan does not know the exact place, so the map must not pretend to. */
  vague?: boolean
  /** The kind of help he asked for, a letter of SIGN. */
  need?: string
  /** Walking minutes from the plan, for an area that the plan only knows as "near the station". */
  walk?: number | null
}
/** "Be there by" already stands beside it. */
const roadOnly = (s: string) =>
  s
    .split(/(?<=\.) /)
    .filter((x) => !/^Be /.test(x))
    .join(' ')

/** A station, stand or airport that this part of the trip uses. */
export interface Board {
  at: At
  name: string
  mode: Mode
}
export interface Scene {
  /** Where he stands. On the way it is the place where he will step out. */
  start?: { at: At; name: string; how: 'plan' | 'ahead' | 'last' }
  /** On the way: between these two, that far along. */
  riding?: { from: At; to: At; part: number; m: Moment; till: string }
  goals: Goal[]
  /** The one that comes first. */
  aim?: Goal['id']
  boards: Board[]
  /** Tonight in words, when it is not in this town. */
  night?: string
  /** Standing still: the town, and what leaves next, wherever that is. */
  town?: string
  next?: string
  /** The next journey is out of reach. Nothing after it is true. */
  stuck?: Moment
  /** It left with him or without him, and he has not said which. */
  asked?: Moment
}

/** In one town: close enough that one map can hold both. */
const TOWN_KM = 36
const at = (p?: Partial<Spot> | null): At | undefined => (p?.lat != null && p.lng != null ? [p.lat, p.lng] : undefined)
const far = (a: At, b: At) => kmBetween(a, b)
/** Without the town he is in, and without what a tired eye does not need. "On your ticket" stays. */
export const shortName = (s: string) =>
  s
    .replace(/, [^,]*on your ticket$/i, '')
    .replace(/, [A-Z][\w.]*( [A-Z][\w.]*)?$/, '')
    .replace(/ (Junction|Jn)$/, '')
/** The bus stops where the ticket says, and only the ticket knows. */
const onTicket = (s: string) => /on your ticket/i.test(s)
/** The town a journey goes to, not the counter it ends at. */
export const townName = (s: string) => {
  const [first = s, ...more] = s
    .replace(/ \(.*?\)/g, '')
    .replace(/, [^,]*on your ticket$/, '')
    .split(', ')
  const last = more.at(-1)
  const town = last && !/stand|stop|side|station|terminus/i.test(last) ? last : first
  return town.replace(/( Kadamba| KSRTC)?( bus stand| ISBT| airport| station| terminal| Central| Junction| Cantt).*$/i, '') || s
}
/** A second night that only points back to the first says nothing in a dark street. The page of that day knows where the room is. */
const areaOf = (pack: Told['pack'], area: string) => {
  const day = /^same room as day (\d+)/i.exec(area)?.[1]
  const first = day && pack.days.find((d) => d.day === Number(day))?.stay?.area
  return (first || area).replace(/ (Junction|Jn)$/, ' station')
}
const GLYPH: Record<Mode, string> = {
  train: 'train',
  bus: 'bus',
  flight: 'plane',
  'shared-taxi': 'car',
  cab: 'car',
  ferry: 'boat',
  local: 'bus',
}
export const glyphOf = (m: Mode) => GLYPH[m]
export const WORD: Record<Mode, string> = {
  train: 'train',
  bus: 'bus',
  flight: 'flight',
  'shared-taxi': 'shared taxi',
  cab: 'cab',
  ferry: 'ferry',
  local: 'ride',
}

/** "20:15", or "Fri 09:31" when that is not today. */
export const clock = (ms: number, now: number) => `${istDate(ms) === istDate(now) ? '' : `${dowOf(istDate(ms))} `}${istTime(ms)}`

/**
 * The close map in facts: where he is, where he sleeps, what leaves next. Everything comes from the planner,
 * so after a missed train the map cannot show a bed in a town he does not reach.
 */
export function sceneAt(t: Told): Scene {
  const { line, now, done, pack, plan } = t
  const stuck = t.focus.stuck
  const open = (m: Moment) => !m.cannot && !done.has(m.key) && (!stuck || m.n < stuck.n)
  const w = whereAt(line, now, done)
  const out: Scene = { goals: [], boards: [], ...(stuck ? { stuck } : {}) }

  const asked = t.bookings && unsaid(line, t.bookings, now, done)
  if (asked?.option && now >= asked.end) {
    // Two towns, and the map does not choose one for him. It shows the last place that is sure.
    const p = at(asked.option.from)
    if (p) out.start = { at: p, name: asked.option.from.name, how: 'last' }
    out.asked = asked
    return out
  }

  // ---------- where he is ----------
  let since = -1
  let here: At | undefined
  // While the train stands at a big station and then goes on, he is still in his seat.
  const halt = w.riding ? undefined : line.find((m) => m.on && !m.cannot && !m.on.cannot && m.end <= now && now < m.on.start)
  const aboard = w.riding ?? halt?.on
  if (aboard?.leg && aboard.option) {
    const m = aboard
    // The same train may go on past a big station. He gets down where the ride ends, not at the stop in between.
    const last = throughTo(m)
    const goal = landing((last.leg ?? m.leg) as never, (last.option ?? m.option) as never)
    const [a, b] = [at(m.option?.from), at(landing(m.leg as never, m.option as never))]
    const change = [m, last].map((x) => x.change).find((c) => c && c.at > now)
    since = last.n
    if (a && b)
      out.riding = {
        from: a,
        to: b,
        part: Math.max(0, Math.min(1, (now - m.start) / (m.end - m.start || 1))),
        m,
        // The same two hours as on the first screen: on paper, and as late as it has been these weeks.
        till: `${clock(change ? change.at : last.end, now)}${!change && inBy(last) > last.end ? `, lately about ${clock(inBy(last), now)}` : ''}`,
      }
    const stop = change ? change.spot : goal
    const p = at(stop)
    if (p) {
      here = p
      out.start = { at: p, name: stop.name, how: 'ahead' }
    }
  } else if (w.spot) {
    const p = at(w.spot)
    since = line.filter((m) => m.leg && (done.has(m.key) || m.start <= now) && !m.cannot).at(-1)?.n ?? -1
    // The last step of the plan that has begun in this town is where he stands now.
    // The taxi to a ride that now goes on another day: he turned back, and that day it is called again.
    const again = (m: Moment) => {
      const next = m.item.kind === 'move' ? line.find((x) => x.leg && x.n > m.n) : undefined
      const [to, gate] = [at(m.item), at(next?.leg?.primary.from)]
      return Boolean(next && next.start > now && next.start - m.start > 12 * 3_600_000 && to && gate && far(to, gate) < 3)
    }
    // Ill since that step: two hours later he lies in his bed, not at the sight he had begun with.
    const sick = plan.still.filter((s) => s + 2 * 3_600_000 < now).at(-1) ?? 0
    const last = line
      .filter(
        (m) =>
          !again(m) &&
          m.n > since &&
          !m.leg &&
          !m.item.anywhere &&
          (m.start <= now || done.has(m.key)) &&
          !m.cannot &&
          (!stuck || m.n < stuck.n),
      )
      .map((m) => ({ m, p: at(m.item) }))
      .filter((x) => x.p && (!p || far(p, x.p) < TOWN_KM))
      .at(-1)
    const step = last && last.m.start <= sick ? undefined : last
    // Time to be on the platform: that is where he is, not at the last temple.
    const soon = line.find((m) => m.leg && m.option && m.n > since && open(m) && !m.guess && m.start > now)
    const by = soon && byWhen(line, soon)
    // The first one left from here without him, and he takes the next: he is still standing there.
    const left =
      soon?.leg && soon.option !== soon.leg.primary && !(plan.later[soon.leg.id] ?? 0) ? departure(soon.leg.primary, soon.date) : null
    const stood = left !== null && left <= now && soon?.leg && at(soon.leg.primary.from)
    const same = stood && soon && at(soon.option?.from) && far(stood, at(soon.option?.from) as At) < 1
    const gate = soon && by && (now >= by || same) && (!stuck || soon.n < stuck.n) ? at(soon.option?.from) : undefined
    // Landed long ago, and nothing of the page has begun here: he is in his bed.
    const off = line.filter((m) => m.leg && !m.cannot && m.n === since).at(-1)
    const bed = !step && off && now > off.end + 90 * 60_000 ? nightAt(pack, plan, line, now, done) : undefined
    const mine = bed?.kind === 'bed' && bed.day?.stay && !isBerth(bed.day) ? bed.day.stay : undefined
    const home = at(mine)
    const own = gate && p && far(p, gate) < TOWN_KM ? gate : home && p && far(p, home) < TOWN_KM ? home : undefined
    here = own ?? step?.p ?? p
    if (here)
      out.start = {
        at: here,
        name:
          own === gate && gate
            ? (soon?.option?.from.name ?? w.spot.name)
            : own && mine
              ? areaOf(pack, mine.area)
              : step?.m.item.place || w.spot.name,
        how: 'plan',
      }
  }
  if (!here) return out
  const near = (p?: At) => p !== undefined && far(here as At, p) < TOWN_KM

  // ---------- what leaves next ----------
  const ride = line.find((m) => m.leg && m.option && m.n > since && open(m) && m.start > now)
  /** With a night between its two halves, the first one ends where he sleeps. The first screen says the same. */
  const over = ride?.change?.leaves && istDate(ride.change.leaves) !== istDate(ride.change.at) ? ride.change.spot.name : undefined
  const part = secondPart(line, now)
  if (!out.riding) {
    // The town by the name the plan gives it. The station can lie in another one.
    const came = line.filter((m) => m.leg && !m.cannot && m.n <= since).at(-1)
    const own = came?.leg && came.option === came.leg.primary && w.spot?.name === landing(came.leg, came.option).name
    out.town = w.spot && townName(own && came?.leg ? came.leg.to.replace(/ \(.*?\)/g, '') : w.spot.name)
    // For the map of the whole day: one line that says what comes, even if it leaves from another town.
    if (part) out.next = `${clock(part.leaves, now)} on to ${townName(part.to)}`
    else if (ride?.option && !ride.guess) {
      const end = throughTo(ride)
      const goal =
        over ??
        (end.leg && end.option === end.leg.primary ? end.leg.to : landing((end.leg ?? ride.leg) as never, end.option ?? ride.option).name)
      out.next = `${ride.option.dep ? '' : 'About '}${clock(ride.start, now)} ${WORD[ride.option.mode]} to ${townName(goal)}`
    }
  }
  if (ride?.option && near(at(ride.option.from))) {
    const by = byWhen(line, ride)
    const fixed = !ride.guess && ride.option.dep
    const end = throughTo(ride)
    // The plan calls the town by its name. Another way of going may end somewhere else.
    const town =
      over ??
      (end.leg && end.option === end.leg.primary ? end.leg.to : landing((end.leg ?? ride.leg) as never, end.option ?? ride.option).name)
    const to = `${WORD[ride.option.mode]} to ${townName(town)}`
    out.goals.push({
      id: 'ride',
      at: at(ride.option.from) as At,
      head: ride.guess ? `Next ${to}` : `${fixed ? '' : 'About '}${clock(ride.start, now)} ${to}`,
      name: onTicket(ride.option.from.name) ? 'The stop on your ticket' : ride.option.from.name,
      ...(onTicket(ride.option.from.name) ? { vague: true } : {}),
      say: ride.guess
        ? 'Its time is not known yet. Look it up.'
        : fixed && by !== null
          ? `Be there by ${clock(by, now)}.`
          : 'It leaves when it is full. Go early.',
      ...(ride.leg?.firstMile && ride.option === ride.leg.primary ? { tip: roadOnly(ride.leg.firstMile) } : {}),
      glyph: GLYPH[ride.option.mode],
    })
  }

  // Between two trains the second one is what leaves next, though it is half of a ride that has begun.
  const at2 = !out.riding && part && (!stuck || part.m.n < stuck.n) && at(part.spot)
  if (part && at2 && near(at2) && !out.goals.some((g) => g.id === 'ride'))
    out.goals.push({
      id: 'ride',
      at: at2,
      head: `${clock(part.leaves, now)} on to ${townName(part.to)}`,
      name: part.from,
      say: `Be there by ${clock(part.by, now)}. It is a second ticket.`,
      glyph: GLYPH[part.m.option?.mode ?? 'train'],
    })

  // ---------- the bed he lies in now ----------
  // At four in the morning "tonight" is the next bed. Whoever stepped out for tea looks for this one.
  const hour = Number(istTime(now).slice(0, 2))
  const early = out.riding ? undefined : bedNow(line, now)
  const cot = at(early?.stay)
  const again = early && nightAt(pack, plan, line, now, done)
  if (early?.stay && near(cot) && !(again?.kind === 'bed' && again.day?.stay?.area === early.stay.area))
    out.goals.push({ id: 'other', at: cot as At, head: 'Your bed now', name: areaOf(pack, early.stay.area), soft: 220, glyph: 'bed' })
  else if (hour >= 3 && hour < 10 && !out.riding) {
    const last = nightAt(pack, plan, line, istToMs(addDays(istDate(now), -1), '22:00'), done)
    const mine = last?.kind === 'bed' && last.day?.stay && !isBerth(last.day) ? last.day.stay : undefined
    // A night the plan never meant: the room is one he found himself, near where he got out.
    const own = last?.kind === 'bed' && !last.day && !last.unsure
    const p = own ? at(last.spot) : at(mine)
    const next = nightAt(pack, plan, line, now, done)
    if (own && p && near(p))
      out.goals.push({ id: 'other', at: p, head: 'Your bed now', name: `Near ${last.spot.name}`, soft: 380, glyph: 'bed' })
    if (mine && p && near(p) && !(next?.kind === 'bed' && next.day?.stay?.area === mine.area))
      out.goals.push({ id: 'other', at: p, head: 'Your bed now', name: areaOf(pack, mine.area), soft: 220, glyph: 'bed' })
  }

  // ---------- tonight ----------
  const night = nightAt(pack, plan, line, now, done)
  if (night?.kind === 'ride' && night.m.option) {
    const o = night.m.option
    const p = at(o.from)
    if (ride && throughTo(night.m) === throughTo(ride) && out.goals[0]) out.goals[0].say = `${out.goals[0].say} You sleep on board.`
    else if (aboard && throughTo(night.m) === throughTo(aboard)) out.night = 'You sleep on board tonight.'
    else if (p && near(p))
      out.goals.push({
        id: 'bed',
        at: p,
        head: 'Tonight',
        name: `On board, from ${shortName(o.from.name)}`,
        say: `${plainName(o)}, ${clock(night.m.start, now)}.`,
        glyph: 'bed',
      })
    else out.night = `You sleep on board tonight: ${plainName(o)}.`
  } else if (night?.kind === 'home') {
    if (!night.leaving) out.night = 'Tonight you sleep at home.'
  } else if (night?.kind === 'bed') {
    const stay = night.day?.stay && !isBerth(night.day) ? night.day.stay : undefined
    const p = at(stay) ?? at(night.spot)
    // How to get there from the train he has just left, or is still in.
    const came = (aboard && throughTo(aboard)) ?? line.filter((m) => m.leg && !m.cannot && (done.has(m.key) || m.start <= now)).at(-1)
    const tip = came?.leg?.lastMile && came.option === came.leg.primary && now - came.end < 3 * 36e5 ? came.leg.lastMile : undefined
    if (p && near(p))
      out.goals.push({
        id: 'bed',
        ...(tip ? { tip } : {}),
        at: p,
        head: 'Tonight',
        name: areaOf(pack, sleepsIn(night)),
        soft: stay ? 220 : 380,
        // Those minutes are written for somebody who stands where the train came in.
        ...(stay && came?.option && !(far(here, p) < 0.3) && !(far(here, at(landing(came.leg as never, came.option)) ?? here) > 0.4)
          ? { walk: stay.walkMinFromArrival }
          : {}),
        glyph: 'bed',
        ...(stay ? {} : { say: `No bed was planned here. Take a room ${roomBy(now)}.` }),
      })
    else if (p) out.night = `Tonight: ${areaOf(pack, sleepsIn(night))}.`
  }

  // ---------- the next place of the day ----------
  const bed = out.goals.find((g) => g.id === 'bed')
  const dep = out.goals.find((g) => g.id === 'ride')
  // "Near the station" has the station's own point. Until he sleeps he still has to find a room there.
  const ends = line.flatMap((m) => (m.leg && m.option ? [at(m.option.from), at(landing(m.leg, m.option))] : []))
  const loose = bed && ends.some((p) => p && far(p, bed.at) < 0.06)
  const todo = line.filter((m) => m.n > since && open(m) && m.end > now && (!ride || m.n <= ride.n))
  for (const m of todo) {
    const p = m.leg ? at(m.option?.from) : at(m.item)
    if (m === ride) {
      out.aim ??= 'ride'
      break
    }
    if (m.item.kind === 'sleep') {
      if (bed && (far(here, bed.at) > 0.1 || (loose && m.start > now))) out.aim ??= 'bed'
      continue
    }
    if (!p || m.item.anywhere || !near(p)) continue
    // The jeep takes him past it. Nobody needs an auto to a border post on his own road.
    if (out.riding && m.start < out.riding.m.end) continue
    if (far(here, p) < 0.12) continue
    // Tomorrow's sights can wait until he has slept.
    const tomorrow = m.start > istToMs(addDays(nightDate(now), 1), '03:00')
    if (bed && far(bed.at, p) < 0.25) out.aim ??= 'bed'
    else if (dep && !dep.vague && far(dep.at, p) < 0.25) out.aim ??= 'ride'
    else if (!tomorrow && !out.goals.some((g) => g.id === 'place')) {
      out.goals.push({
        id: 'place',
        at: p,
        head: `${clock(m.start, now)}`,
        name: m.item.place || m.item.text,
        glyph: m.item.kind === 'eat' ? 'eat' : m.item.kind === 'see' ? 'see' : 'step',
      })
      out.aim ??= 'place'
    }
  }
  if (!out.aim) out.aim = out.goals[0]?.id
  // What comes first stands first.
  const order = { other: 0, place: 1, bed: 2, ride: 3 }
  out.goals.sort((a, b) => Number(b.id === out.aim) - Number(a.id === out.aim) || order[a.id] - order[b.id])

  // ---------- stations and stands he uses around now ----------
  const days = [addDays(t.today, -1), t.today, addDays(t.today, 1), addDays(t.today, 2)]
  const goesOn = new Set(line.flatMap((m) => (m.on ? [m.on] : [])))
  for (const m of line) {
    if (!m.leg || m.cannot || !days.includes(istDate(m.start))) continue
    const o = optionOf(m.leg, plan)
    // A stop he sleeps through is no stop of his.
    for (const s of [...(goesOn.has(m) ? [] : [o.from]), ...(m.on ? [] : [landing(m.leg, o)])]) {
      const p = at(s)
      if (!p || !near(p) || onTicket(s.name) || out.boards.some((b) => far(b.at, p) < 0.2)) continue
      // The bus and the train may both stop in one town, a mile apart.
      const twin = out.boards.some((b) => shortName(b.name) === shortName(s.name))
      out.boards.push({ at: p, name: twin ? `${shortName(s.name)} ${o.mode === 'train' ? 'station' : 'bus stop'}` : s.name, mode: o.mode })
    }
  }
  return out
}
