import { STATES } from '../atlas/states'
import { addDays, daysBetween, istDate, istToMs, prettyDate } from '../core/clock'
import type { TicketRow } from '../core/db'
import { DEEP, landsAt, NOBODY } from '../core/rough'
import type { By, JourneyRow, JourneyStop } from '../core/shelf'
import type { Leg, LegOption, Mode, Permit, Point, StateCode, TripDay, TripPack } from '../core/types'
import { hop, PERMIT, type Town, townOf } from './atlas'
import { hits } from './names'
import { legsOf, rideOf } from './plan'

/**
 * A journey he made himself, as a trip file, so that tickets, money, lists and the journal work on it like on the big trip.
 * It is made anew from the journey every time and never saved. It contains no time, no price and no train number,
 * because nobody has looked them up: every ride says so, and says where to look.
 */
const IRCTC = 'https://www.irctc.co.in/nget/train-search'
const MODE: Record<By, Mode> = { train: 'train', bus: 'bus', flight: 'flight', car: 'cab', bike: 'cab' }
const NAME: Record<By, string> = { train: 'Train', bus: 'Bus', flight: 'Flight', car: 'By car', bike: 'By motorbike' }
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
/** The ride has the same name as long as he goes from here to there, however often the days move. */
export const legId = (from: string, to: string) => `r_${slug(from)}_${slug(to)}`

type End = Pick<JourneyStop, 'town' | 'code' | 'lat' | 'lng'> & { ut?: string | undefined }
const point = (s: End): Point => ({ name: s.town, code: townOf(s.town)?.stn || null, lat: s.lat, lng: s.lng })

/** A ride nobody has looked up: no hour, no price, no number, and where to find them. */
export function rideOption(by: By, a: End, b: End, nights: number): LegOption {
  const h = hop(a, b, by)
  const mean = (h.from + h.to) / 2
  const [an, bn] = [townOf(a.town)?.stn, townOf(b.town)?.stn]
  const own = by === 'car' || by === 'bike'
  return {
    mode: MODE[by],
    name: NAME[by],
    number: null,
    from: point(a),
    to: point(b),
    dep: null,
    arr: null,
    arrDayOffset: nights,
    runs: null,
    durationMin: Math.round(mean * 60),
    km: h.km,
    fare: null,
    confidence: 'unverified',
    howToCheck:
      by === 'train'
        ? `Look for trains from ${an ? `${a.town} (${an})` : `the station near ${a.town}`} to ${bn ? `${b.town} (${bn})` : `the station near ${b.town}`} on the railway's own page.`
        : by === 'bus'
          ? 'Look on the page of the state buses, or ask at the stand the day before.'
          : by === 'flight'
            ? "Look on the airline's own page. Not every town here has an airport."
            : 'Look at the road on the map the evening before.',
    book:
      by === 'train'
        ? { where: 'IRCTC, or the station counter', url: IRCTC, rule: 'general', note: 'Seats go on sale 60 days before.' }
        : own
          ? { where: 'Your own way', url: null, rule: 'on-the-spot' }
          : { where: by === 'flight' ? "The airline's own page" : 'The state bus page, or the stand', url: null, rule: 'anytime' },
    warnings: [NOBODY],
  }
}
/** The same, for a journey of his own: only its days are known, and the hours are a guess. */
function onlyDays(o: LegOption, by: By, a: End, b: End, home: boolean, came = false): LegOption {
  const h = hop(a, b, by)
  return {
    ...o,
    rough: { hours: h.way === 'sea' ? [0, 0] : [h.from, h.to], ...(home ? { home: true } : {}), ...(came ? { came: true } : {}) },
  }
}
const WAYS: By[] = ['train', 'bus', 'flight']

/**
 * From where to where a ticket goes that he kept although the plan had no such ride. Older ones have it only in their name,
 * "SHT 12, Varanasi to Pune", and the hour in the note, both in the words this app wrote itself.
 */
export function looseWay(x: TicketRow): { from: string; to: string; mode?: By; dep?: string } | undefined {
  if (!x.legId?.startsWith('own-') || !x.date || x.status === 'cancelled' || x.status === 'not-needed') return undefined
  const m = x.title.match(/^(?:.*, )?(.+?) to (.+)$/)
  const way = x.way ?? (m ? { from: m[1] as string, to: m[2] as string } : undefined)
  const dep = x.boardAt || x.note.match(/^Leaves (\d\d:\d\d)\b/)?.[1]
  return way?.from && way.to ? { ...way, ...(dep ? { dep } : {}) } : undefined
}

export function packOf(j: JourneyRow, tickets: TicketRow[] = []): TripPack {
  const stays = legsOf(j.days)
  const from = townOf(j.from)
  const start = j.days[0]?.date as string
  const legs: Leg[] = []
  const used = new Map<string, number>()
  const ride = (a: End, b: End, date: string, nights: number, home: boolean, came = false) => {
    if (a.town === b.town) return
    const id = legId(a.town, b.town)
    const n = used.get(id) ?? 0
    used.set(id, n + 1)
    const by = rideOf(j, a.town, b.town) ?? (townOf(a.town)?.stn && townOf(b.town)?.stn ? 'train' : 'bus')
    const says = (o: LegOption) => saidOf(j, n ? `${id}_${n + 1}` : id, date, o)
    legs.push({
      id: n ? `${id}_${n + 1}` : id,
      day: Math.min(Math.max(daysBetween(start, date) + 1, 1), j.days.length),
      date,
      from: a.town,
      to: b.town,
      states: b.ut || home ? [] : [b.code],
      primary: says(onlyDays(rideOption(by, a, b, nights), by, a, b, home, came)),
      planB: WAYS.filter((w) => w !== by && !(j.ground && w === 'flight')).map((w) =>
        says(onlyDays(rideOption(w, a, b, nights), w, a, b, home, came)),
      ),
      ifItBreaks: 'Take the next one, or stay a night. Then change the plan: the rest moves with it.',
    })
  }
  /** He has seen something there, or said so: then he is there, whatever the guess from the map says. */
  const came = (l: (typeof stays)[number], first: boolean) =>
    (first && j.out === 'there') ||
    j.days.slice(l.first, l.last + 1).some((d) => d.stops.some((s) => s.town === l.stop.town && !s.home && s.see.some((x) => x.done)))
  stays.forEach((l, i) => {
    const before = i ? stays[i - 1] : null
    const date = j.days[l.first]?.date as string
    if (!before) {
      if (from && from.name !== l.stop.town)
        ride(endOf(from), l.stop, date, Math.max(0, roadOf(j, l.first, l.stop.town)), false, came(l, true))
      return
    }
    const left = j.days[before.last]?.date as string
    // He leaves on the evening of the last day there, or on that day when both are in it.
    const arrives = addDays(date, l.stop.home ? daysBetween(date, j.days[l.last]?.date as string) : roadOf(j, l.first, l.stop.town))
    ride(before.stop, l.stop, left, Math.max(0, daysBetween(left, arrives)), Boolean(l.stop.home), came(l, false))
  })
  for (const x of tickets) {
    const way = looseWay(x)
    if (!way) continue
    const n = daysBetween(start, x.date)
    const here = (j.days[Math.min(Math.max(n, 0), j.days.length - 1)]?.stops.at(-1) ?? stays[0]?.stop) as JourneyStop
    const [a, b] = [way.from, way.to].map((name) => hits(name)[0]?.town)
    // A town the map does not know still has a name.
    const end = (t: Town | null | undefined, name: string): End =>
      t ? endOf(t) : { town: name, code: here.code, lat: here.lat, lng: here.lng, ut: here.ut }
    const [from1, to1] = [end(a, way.from), end(b, way.to)]
    // The plan has this very ride, and no ticket for it. It is this one.
    const same = legs.findIndex(
      (l) =>
        l.from === from1.town &&
        l.to === to1.town &&
        l.date === x.date &&
        !tickets.some((y) => y.legId === l.id && y.status !== 'cancelled'),
    )
    const old = same < 0 ? undefined : legs.splice(same, 1)[0]
    const door = stays.findLast((l) => l.stop.home)?.stop.town ?? from?.name
    const home = Boolean(door && to1.town === door && from1.town !== door)
    const by = way.mode ?? rideOf(j, from1.town, to1.town) ?? 'bus'
    const known = Boolean(a && b)
    const o = saidOf(
      j,
      x.legId as string,
      x.date,
      onlyDays(rideOption(by, from1, to1, 0), by, from1, to1, home, Boolean(old?.primary.rough?.came)),
    )
    const hours: [number, number] = known ? (o.rough?.hours ?? [0, 0]) : [1, 24]
    const sets = way.dep ? Number(way.dep.slice(0, 2)) : 20
    const nights = x.arrives ? daysBetween(x.date, x.arrives.slice(0, 10)) : Math.floor((sets + (hours[0] + hours[1]) / 2) / 24)
    const nowhere = (p: Point, t: unknown): Point => (t ? p : { ...p, lat: null, lng: null })
    legs.push({
      id: x.legId as string,
      day: Math.min(Math.max(n + 1, 1), j.days.length),
      date: x.date,
      from: from1.town,
      to: to1.town,
      states: b && !b.ut && !home ? [b.code] : [],
      primary: {
        ...o,
        from: nowhere(o.from, a),
        to: nowhere(o.to, b),
        ...(known ? {} : { km: null, durationMin: null }),
        arrDayOffset: Math.max(0, nights),
        ...(way.dep ? { dep: way.dep, onTicket: true as const } : {}),
        rough: { ...o.rough, hours },
      },
      planB: [],
      ifItBreaks: 'Take the next one, or stay a night. Then change the plan: the rest moves with it.',
    })
  }
  const nights = sleeps(legs, tickets)
  const days: TripDay[] = j.days.map((d, i) => {
    const real = d.stops.filter((s) => !s.home && !s.on)
    const last = d.stops.at(-1) as JourneyStop
    const base = (real.at(-1) ?? last).town
    return {
      day: i + 1,
      date: d.date,
      states: [...new Set(real.filter((s) => !s.ut).map((s) => s.code))],
      title: real.length ? real.map((s) => s.town).join(', ') : `On the way to ${last.town}`,
      base,
      ...((nights.get(d.date) ?? base) !== base ? { sleep: nights.get(d.date) as string } : {}),
      covering: '',
      energyCost: 1,
      plannedSleepH: 8,
      timeline: real.flatMap((s) =>
        s.see.map((x) => ({
          at: '',
          kind: 'see' as const,
          text: x.name,
          place: s.town,
          lat: s.lat,
          lng: s.lng,
          ...(s.ut ? {} : { state: s.code }),
          confidence: 'unverified' as const,
          choice: true,
        })),
      ),
      stay: null,
      planB: '',
    }
  })
  const codes = [...new Set(days.flatMap((d) => d.states))]
  const n = days.length
  const total = j.budget ?? 0
  return {
    format: 'aawara-pack',
    own: true,
    ...(from ? { from: from.name } : {}),
    ...(j.home ? { home: j.home } : {}),
    version: 1,
    builtAt: new Date(j.updatedAt || 0).toISOString(),
    researchedOn: start,
    startDate: start,
    days,
    legs,
    cuts: [],
    permits: codes.filter((c) => PERMIT[c] !== undefined).map((c) => permitFor(c, days)),
    fog: [],
    advisories: [],
    calendar: [],
    sources: [],
    verdict: { headline: j.title, body: [`${n} ${n === 1 ? 'day' : 'days'}, made on this phone.`], full28: [] },
    problems: [],
    couldNotVerify: legs.map((l) => `${l.from} to ${l.to}: which one goes, when, and what it costs.`),
    budget: {
      totalInr: total,
      perDayInr: total ? Math.round(total / n) : 0,
      note: total ? 'The budget is your own number. You can change it on this page.' : '',
    },
    todo: [],
  }
}
/** What he has said of this ride. When the plan has moved it since then, it no longer counts. */
function saidOf(j: JourneyRow, id: string, date: string, o: LegOption): LegOption {
  const { left, there } = j.told?.[id] ?? {}
  const good = (ms?: number) => Boolean(ms && istDate(ms) >= date && daysBetween(date, istDate(ms)) < 7)
  if (!o.rough || (!good(left) && !good(there))) return o
  return {
    ...o,
    rough: { ...o.rough, ...(good(left) ? { left: left as number } : {}), ...(good(there) ? { there: there as number } : {}) },
  }
}
/** Where he sleeps on a day on which he rides, when it is the town he comes to: by the hour on his ticket, or because he is there. */
function sleeps(legs: Leg[], tickets: TicketRow[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const l of legs) {
    const held = tickets.find(
      (x) => x.legId === l.id && (x.status === 'booked' || x.status === 'waitlisted') && (!x.date || x.date === l.date),
    )
    const o = (held?.option && l.planB[held.option - 1]) || l.primary
    const { rough } = o
    if (!rough) continue
    const dep = held?.boardAt || (held && o.dep)
    const departs = dep && /^\d\d:\d\d$/.test(dep) ? istToMs(l.date, dep) : rough.left
    const end =
      rough.there ?? (departs && (landsAt(held?.arrives, departs) ?? (rough.hours[1] ? departs + rough.hours[1] * 3600_000 : undefined)))
    // A short way home without an hour is made on that evening. That is how the plan counts it, too.
    if (end ? end <= istToMs(addDays(l.date, 1)) + DEEP : rough.home && !o.arrDayOffset) out.set(l.date, l.to)
  }
  return out
}
const endOf = (t: Town): End => ({ town: t.name, code: t.code, lat: t.lat, lng: t.lng, ...(t.ut ? { ut: t.ut } : {}) })
/** Days that go by on the road before he stands in this town. */
function roadOf(j: JourneyRow, first: number, town: string): number {
  let n = 0
  while (j.days[first + n]?.stops.some((s) => s.town === town && s.on)) n++
  return n
}
export function permitFor(c: StateCode, days: TripDay[]): Permit {
  const on = days.find((d) => d.states.includes(c))?.date ?? null
  const url = PERMIT[c]
  return {
    state: c,
    name: `Inner Line Permit for ${STATES[c].name}`,
    needed: true,
    portal: url || null,
    entryOn: on,
    processing: 'Apply some days before. Ask the office how long it takes now.',
    ifRefusedOrLate: on ? `Without it you cannot go in on ${prettyDate(on)}.` : '',
    confidence: 'unverified',
    howToCheck: url ? 'Read the rules on the official page.' : 'Ask the state house of this state, or its page.',
  }
}
