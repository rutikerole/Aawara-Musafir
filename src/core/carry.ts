import { daysBetween, prettyDate } from './clock'
import type { TicketRow } from './db'
import type { PlanOp } from './planner'
import { mergeTickets, ticketId } from './tickets'
import type { Leg, LegOption, Point, TripDay, TripPack } from './types'

/**
 * A newer trip file can number its journeys, steps and nights anew. Everything he saved hangs on those numbers, so it is moved
 * to where the same thing stands now: by the two towns, the train and the date, never by the number alone.
 * What has no place in the new plan is kept and named. Nothing is quietly dropped, and nothing quietly points to another train.
 */
export interface Saved {
  tickets: TicketRow[]
  ops: PlanOp[]
  opsPast: PlanOp[][]
  checks: { id: string; at: number }[]
  beds: Record<string, { name: string; phone: string; date?: string }>
}
export interface Carried extends Saved {
  /** What he has to know, in words for him. */
  news: string[]
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
/** Stations of one city lie closer than this. */
const NEAR = 0.35
const sameTown = (a: Point, b: Point) =>
  a.lat != null && a.lng != null && b.lat != null && b.lng != null
    ? Math.hypot(a.lat - b.lat, a.lng - b.lng) < NEAR
    : plain(a.name) === plain(b.name)
const sameWay = (a: Leg, b: Leg) => sameTown(a.primary.from, b.primary.from) && sameTown(a.primary.to, b.primary.to)
const optionsOf = (l: Leg) => [l.primary, ...l.planB]
const nameOf = (o: LegOption) => [o.number, o.name].filter(Boolean).join(' ')

/** The same journey in the other plan: same two towns, nearest date. */
function legIn(to: TripPack, l: Leg): Leg | undefined {
  const all = to.legs.filter((x) => sameWay(l, x))
  const far = (x: Leg) => Math.abs(daysBetween(l.date, x.date)) + (x.id === l.id ? 0 : 0.5)
  return all.sort((a, b) => far(a) - far(b))[0]
}
/** The same train, bus or flight among the ways of that journey, or -1. A time that was only corrected is still the same train. */
function optionIn(to: Leg, o: LegOption, i: number): number {
  const all = optionsOf(to)
  const who = (x: LegOption) => `${x.mode}|${x.number || plain(x.name)}|${x.depDayOffset ?? 0}`
  const named = all.flatMap((x, n) => (who(x) === who(o) ? [n] : []))
  // A bus has no number, only a name that somebody wrote, and the next plan can word it otherwise. The same operator at the same minute is the same bus.
  const firm = (x: LegOption) => `${x.mode}|${plain(x.name).split(' ')[0]}|${x.dep}|${x.depDayOffset ?? 0}`
  const same = named.length || o.number || !o.dep ? named : all.flatMap((x, n) => (!x.number && firm(x) === firm(o) ? [n] : []))
  const exact = same.filter((n) => all[n]?.dep === o.dep)
  const pick = exact.length ? exact : same
  return pick.includes(i) ? i : (pick[0] ?? -1)
}

/**
 * The trip file keeps the rides of every shortcut, also of those he did not take. A ticket that hangs on such a ride, while the same train
 * or flight is on his road, belongs to the one on the road.
 */
export function ontoRoad(pack: TripPack, ops: PlanOp[], t: TicketRow): TicketRow {
  const taken = new Set(ops.flatMap((o) => (o.kind === 'cut' ? [o.cutId] : [])))
  const off = (l: Leg) => Boolean(l.cutId && !taken.has(l.cutId))
  const at = pack.legs.find((l) => l.id === t.legId)
  const o = at && optionsOf(at)[t.option]
  if (!at || !o || !off(at)) return t
  const to = pack.legs
    .filter((l) => !off(l) && sameWay(at, l) && optionIn(l, o, t.option) >= 0)
    .sort((a, b) => Math.abs(daysBetween(t.date, a.date)) - Math.abs(daysBetween(t.date, b.date)))[0]
  if (!to) return t
  const option = optionIn(to, o, t.option)
  return { ...t, id: ticketId(to.id, option), legId: to.id, option }
}

/** A ticket that had no journey in the last plan, and has one again in this one. */
function comeHome(to: TripPack, t: TicketRow): TicketRow {
  if (!t.legId?.startsWith('old-')) return t
  for (const l of to.legs) {
    if (`${l.from} to ${l.to}` !== t.title) continue
    const i = optionsOf(l).findIndex((o) => nameOf(o) && t.note.startsWith(nameOf(o)))
    if (i < 0) continue
    const note = t.note.slice(nameOf(optionsOf(l)[i] as LegOption).length).replace(/^\. /, '')
    return { ...t, id: ticketId(l.id, i), legId: l.id, option: i, note }
  }
  return t
}

export function carry(from: TripPack, to: TripPack, s: Saved): Carried {
  const news: string[] = []
  const legs = new Map(from.legs.map((l) => [l.id, legIn(to, l)]))
  const dayIn = (n: number): TripDay | undefined => {
    const date = from.days.find((d) => d.day === n)?.date
    return to.days.find((d) => d.date === date)
  }

  // ---------- tickets ----------
  const tickets = new Map<string, TicketRow>()
  const put = (t: TicketRow) => {
    const there = tickets.get(t.id)
    tickets.set(t.id, there ? mergeTickets(there, t) : t)
  }
  for (const t of s.tickets) {
    const old = from.legs.find((l) => l.id === t.legId)
    if (!t.legId || !old) {
      put(comeHome(to, t))
      continue
    }
    const o = optionsOf(old)[t.option] ?? old.primary
    const leg = legs.get(old.id)
    const option = leg ? optionIn(leg, o, t.option) : -1
    if (leg && option >= 0) {
      put({ ...t, id: ticketId(leg.id, option), legId: leg.id, option })
      const own = optionsOf(leg)[option] as LegOption
      const moved = daysBetween(old.date, leg.date) + (own.depDayOffset ?? 0) - (o.depDayOffset ?? 0)
      if (moved && (t.status === 'booked' || t.status === 'waitlisted'))
        news.push(
          `Your ticket ${old.from} to ${old.to} is for ${prettyDate(t.date)}. The new plan makes this journey on ${prettyDate(leg.date)}.`,
        )
      continue
    }
    if (!t.pnr && !t.note && !t.files.length && t.status !== 'booked' && t.status !== 'waitlisted') continue
    const id = `old-${t.legId}`
    put({
      ...t,
      id: ticketId(id, t.option),
      legId: id,
      title: `${old.from} to ${old.to}`,
      note: [nameOf(o), t.note].filter(Boolean).join('. '),
    })
    // The status stays as he left it. A ticket he never bought must not come home as bought.
    const what = t.status === 'booked' || t.status === 'waitlisted' || t.pnr || t.files.length ? 'ticket' : 'note'
    if (t.status !== 'cancelled')
      news.push(
        `${nameOf(o)}, ${old.from} to ${old.to}, ${prettyDate(t.date)}, is not in the new plan. Your ${what} is still under Tickets.`,
      )
  }

  // ---------- changes to the plan ----------
  let dropped = 0
  const op = (x: PlanOp): PlanOp[] => {
    const lose = () => {
      dropped++
      return []
    }
    if (x.kind === 'option' || x.kind === 'delay' || x.kind === 'there' || x.kind === 'dead') {
      const old = from.legs.find((l) => l.id === x.legId)
      const leg = legs.get(x.legId)
      if (!old || !leg) return lose()
      if (x.kind !== 'option' && x.kind !== 'dead') return [{ ...x, legId: leg.id }]
      const o = optionsOf(old)[x.option]
      const option = o ? optionIn(leg, o, x.option) : -1
      return option < 0 ? lose() : [{ ...x, legId: leg.id, option }]
    }
    if (x.kind === 'cut') return to.cuts.some((c) => c.id === x.cutId) ? [x] : lose()
    if (x.kind === 'swallow') {
      const d = dayIn(x.day)
      return d ? [{ ...x, day: d.day }] : lose()
    }
    if (x.kind === 'still') return [x]
    const d = dayIn(x.beforeDay)
    return d ? [{ ...x, beforeDay: d.day }] : lose()
  }
  const ops = s.ops.flatMap(op)
  if (dropped)
    news.push(
      `${dropped === 1 ? 'One change' : `${dropped} changes`} you made to the old plan ${dropped === 1 ? 'does' : 'do'} not fit the new one. Look at the next days before you trust them.`,
    )
  const opsPast = s.opsPast.map((past) => past.flatMap(op))

  // ---------- ticks ----------
  const cutDays = (p: TripPack, n: number) =>
    p.cuts.filter((c) => s.ops.some((x) => x.kind === 'cut' && x.cutId === c.id)).flatMap((c) => (c.swap ?? []).filter((d) => d.day === n))
  const checks = s.checks.flatMap((c) => {
    const step = c.id.match(/^(play\.)?do\.(\d+)(c?)\.(\d+)(\.[a-z]+)?$/)
    if (step) {
      const [, play = '', n, cut, i, half = ''] = step
      const day = cut ? cutDays(from, Number(n))[0] : from.days.find((d) => d.day === Number(n))
      const item = day?.timeline[Number(i)]
      const now = cut ? cutDays(to, Number(n))[0] : dayIn(Number(n))
      if (!item || !now) return []
      const leg = item.legId && legs.get(item.legId)?.id
      // The same words, or the same journey. A step that only stands in the same place is another step.
      const at = now.timeline.findIndex((x) => (item.legId ? x.legId === leg : !x.legId && x.text === item.text))
      const again = at < 0 && !item.legId ? now.timeline.findIndex((x) => !x.legId && x.at === item.at && x.kind === item.kind) : at
      return again < 0 ? [] : [{ ...c, id: `${play}do.${now.day}${cut}.${again}${half}` }]
    }
    const leave = c.id.match(/^(play\.)?leave\.(\d+)\.(\d+)$/)
    if (leave) {
      const say = from.days.find((d) => d.day === Number(leave[2]))?.beforeLeaving?.[Number(leave[3])]
      const now = dayIn(Number(leave[2]))
      const at = say ? (now?.beforeLeaving?.indexOf(say) ?? -1) : -1
      return at < 0 ? [] : [{ ...c, id: `${leave[1] ?? ''}leave.${now?.day}.${at}` }]
    }
    const part = c.id.match(/^((?:play\.)?todo\..+?)\.([^.@]+)(?:\.(\d+))?(@.+)?$/)
    const old = part && from.legs.find((l) => l.id === part[2])
    if (part && old) {
      const leg = legs.get(old.id)
      const i = Number(part[3] ?? 0)
      const o = optionsOf(old)[i]
      const option = leg && o ? optionIn(leg, o, i) : -1
      return option < 0 ? [] : [{ ...c, id: `${part[1]}.${leg?.id}${option ? `.${option}` : ''}${part[4] ?? ''}` }]
    }
    const night = part?.[2]?.match(/^d(\d+)$/)
    if (part && night) {
      const now = dayIn(Number(night[1]))
      return now ? [{ ...c, id: `${part[1]}.d${now.day}` }] : []
    }
    return [c]
  })

  // ---------- hotels ----------
  const beds: Saved['beds'] = {}
  for (const [n, bed] of Object.entries(s.beds)) {
    const was = from.days.find((d) => d.day === Number(n))
    const now = dayIn(Number(n))
    const a = was?.stay
    const b = now?.stay
    const there = a && b && sameTown({ name: was.base, lat: a.lat, lng: a.lng }, { name: now.base, lat: b.lat, lng: b.lng })
    if (now && there) beds[now.day] = bed.date || was?.date === now.date ? bed : { ...bed, date: was?.date }
    else {
      news.push(
        `Your hotel ${[bed.name, bed.phone].filter(Boolean).join(', ')}${was ? ` for ${prettyDate(was.date)}` : ''} does not fit the new plan. Cancel it, or call them.`,
      )
    }
  }
  return { tickets: [...tickets.values()], ops, opsPast, checks, beds, news }
}
