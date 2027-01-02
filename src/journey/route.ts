import { STATES } from '../atlas/states'
import { addDays, daysBetween } from '../core/clock'
import type { By } from '../core/shelf'
import type { StateCode } from '../core/types'
import { hop, km, townOf } from './atlas'
import { rideDays } from './plan'

/**
 * A journey as a thread with beads: every bead is a place with the day he comes and the day he goes on.
 * What he has travelled is tied down, and so is every ticket he has booked. Everything else can be moved.
 * The engine knows nothing of screens and nothing of how a day looks. His own journeys and the big trip both use it.
 */
export interface Halt {
  /** Stays the same however often the thread is pulled. */
  key: string
  town: string
  code: StateCode
  ut?: string
  lat: number
  lng: number
  arr: string
  dep: string
  /** The states this place brings. More than one when he rides through others to get here. */
  states: StateCode[]
  when: 'past' | 'here' | 'next'
  home?: true
  /** The fewest nights this place can be cut down to. */
  min: number
  /** Later visits to the same town that are one stay with this one now. */
  also?: string[]
  /** When he gets there, in minutes of that day. Only where the rides have hours. */
  came?: number
}
/** A booked thing. A ride holds the day he leaves `from` for `to`, a bed holds the nights in `from`. */
export interface Knot {
  id: string
  say: string
  /** Key of a place. Empty: the ride from home to the first place. */
  from: string
  to?: string
  date: string
  /** Last night of a bed. */
  until?: string
  /** The date printed on it, when the first ride of that day has another one. */
  on?: string
  /** It is still good when he goes on to this place instead: the same train stops there. */
  good?: (next: Halt) => boolean
}
export type Change =
  | { do: 'stay'; by: number; place?: string; why?: 'ill' | 'rest' }
  | { do: 'days'; place: string; days: number }
  | { do: 'remove'; place: string }
  /** `on`: the day he wants to be there, said instead of a place beside it. */
  | { do: 'add'; place: string; days?: number; after?: string; before?: string; on?: string }
  | { do: 'swap'; place: string; with: string }
  | { do: 'move'; place: string; before?: string; after?: string; to?: 'end' | 'first' }
  | { do: 'trade'; a: string; b: string }
  | { do: 'leave'; when?: 'tomorrow' }
  /** The way to `place`. With `from`: only the ride that begins there, and without a place the one he leaves that town with. */
  | { do: 'ride'; by: By; place?: string; from?: string }
  | { do: 'end'; date?: string; by?: number }
  /** The last ride of all, the one home. With `from` he goes home from there, and what was to come after that town is left out. */
  | { do: 'homeward'; from?: string; by?: By }
  /** The journey ends in this town, and not where he set off. */
  | { do: 'home'; place: string }
  /** Everything that comes, by so many days: the first day while he is at home, later a longer or shorter stay where he is. */
  | { do: 'shift'; by: number }
  /** The first day. Only while he is still at home. */
  | { do: 'start'; date?: string; by?: number }
  | { do: 'undo' }
export interface Thread {
  /** Where he set off, if he said so. */
  from: At | null
  start: string
  halts: Halt[]
  knots: Knot[]
  by?: By | undefined
  /** He does not fly. */
  ground?: boolean | undefined
  rides: Record<string, By>
  today: string
  /** Days between leaving one place and standing in the next, for a ride nobody has planned yet. */
  gap: (a: At, b: At, by: By | undefined, leaving?: Halt) => number
  /**
   * A plan whose rides have hours answers this instead of `gap`. `kept`: it is the way he had planned. `wait`: nothing goes on the
   * day he wants to leave, or he comes too late for it, so he stays a day more and it is asked again.
   */
  ride?: (a: Halt, b: Halt, kept: boolean, by: By | undefined, leaving: boolean) => { gap: number; came: number; wait?: boolean }
  /** His own door, as a place. Only with `ride`. */
  door?: Halt
  /** `dep` is the day he really leaves. Without this it is his last day there, and he leaves that evening or the next morning. */
  exact?: true
  /** The way to a place belongs to that place and not to its name: he comes through the same town more than once. */
  perPlace?: true
  /** How he gets to each place as it is planned, in words, and by what. */
  says?: Record<string, { words: string; by: By }>
  /** The first day cannot be moved, and this is why. */
  fixed?: string
}
/** Under which name the way to a place is kept. */
export const wayKey = (t: Pick<Thread, 'perPlace'>, h: Pick<Halt, 'key' | 'town'>) => (t.perPlace ? h.key : h.town)
export interface At {
  lat: number
  lng: number
  town: string
  code: StateCode
  ut?: string
  home?: true
}
export interface Laid {
  halts: Halt[]
  rides: Record<string, By>
  /** Tickets this change cannot keep, and why. */
  broken: { knot: Knot; why: string }[]
  /** What was made shorter or longer so that the tickets stay, and for the sake of what. */
  gave: { town: string; by: number; why?: string }[]
  /** New places, and how many kilometres more they cost on the road. */
  detours: { town: string; after: string; km: number }[]
  /** Places that had to go so that the last day fits. */
  dropped: Halt[]
  /** He wants to be done sooner than any road allows: this is the soonest. */
  earliest?: string
  /** Why it cannot be done at all. Then nothing has changed. */
  cannot?: string
  /** What was done, for the history and the button. */
  say: string
}

export const spanOf = (h: Pick<Halt, 'arr' | 'dep'>) => daysBetween(h.arr, h.dep)
const dayWord = (n: number) => `${n} ${Math.abs(n) === 1 ? 'day' : 'days'}`
const WAY: Record<By, string> = { bus: 'by bus', train: 'by train', flight: 'by air', car: 'by car', bike: 'by motorbike' }

/** A place by its key or by its name. The one that comes next wins over the one he has seen. */
export function find(halts: Halt[], place: string): Halt | undefined {
  if (place.startsWith('#')) return halts.find((h) => h.key === place.slice(1))
  const t = townOf(place)?.name ?? place
  const all = halts.filter((h) => !h.home && (h.town === t || h.town.toLowerCase() === place.toLowerCase()))
  return all.find((h) => h.when === 'next') ?? all.find((h) => h.when === 'here') ?? all[0]
}
/** Hours on the road, the middle of the guess. */
const hours = (a: At, b: At, by?: By) => {
  const h = hop(a, b, by)
  return (h.from + h.to) / 2
}
/** A night on the train between two days, and whole days on top when it is far. The way home begins on the last evening. */
export const nightRide = (a: At, b: At, by?: By) => (b.home ? 0 : 1) + rideDays(a, b, by)

interface Bead {
  halt: Halt
  span: number
  /** He said it himself just now, so nothing may be taken from it. */
  said?: boolean
  fresh?: boolean
  /** He wants to be gone sooner, so no day comes back to it behind his back. */
  less?: boolean
  /** A place more, and not one for another. */
  added?: boolean
}

/** A new bead. Its key comes from its place in the list of changes, so it is the same whenever the same changes are laid out again. */
const fresh = (town: string, days: number, n: number): Bead | null => {
  const t = townOf(town)
  if (!t) return null
  return {
    halt: {
      key: `n${n}_${t.name.replace(/\W+/g, '')}`,
      town: t.name,
      code: t.code,
      ...(t.ut ? { ut: t.ut } : {}),
      lat: t.lat,
      lng: t.lng,
      arr: '',
      dep: '',
      states: t.ut ? [] : [t.code],
      when: 'next',
      min: 0,
    },
    span: Math.max(0, days - 1),
    said: true,
    fresh: true,
  }
}

/** Where a new place costs the least road. A ride with a ticket is not torn apart while there is another gap. */
function bestGap(list: Bead[], t: At, first: number, from: Thread['from'], tied: (a: Bead, b: Bead) => boolean): number {
  let best = list.length
  let least = Number.POSITIVE_INFINITY
  for (let i = first; i <= list.length; i++) {
    const a = i ? list[i - 1]?.halt : from
    const b = list[i]?.halt
    if (list[i - 1]?.halt.home) break
    const more = (a ? km(a, t) : 0) + (b ? km(t, b) : 0) - (a && b ? km(a, b) : 0)
    const cost = more + (i && b && tied(list[i - 1] as Bead, list[i] as Bead) ? 1e5 : 0)
    if (cost < least - 1) {
      least = cost
      best = i
    }
  }
  return best
}

/** What a new place costs on the road between two others. */
const around = (a: At | null | undefined, x: At, b: At | undefined) =>
  (a ? hop(a, x).km : 0) + (b ? hop(x, b).km : 0) - (a && b ? hop(a, b).km : 0)
/** A day more on the whole trip weighs like this many kilometres, and so does a booking that breaks. */
const A_DAY = 300
const A_BOOKING = 600
/** So many gaps are tried to the end. All others are further off the road. */
const TRIES = 6

export function pull(t: Thread, changes: Change[], released: ReadonlySet<string> = new Set()): Laid {
  const old = t.halts
  let list: Bead[] = old.map((halt) => ({ halt, span: spanOf(halt) }))
  const rides = { ...t.rides }
  const says: string[] = []
  let knots = t.knots.filter((k) => !released.has(k.id))
  const no = (cannot: string): Laid => ({ halts: old, rides: t.rides, broken: [], gave: [], detours: [], dropped: [], cannot, say: '' })
  /** The first bead that can still be moved around. Where he is stays where it is. */
  const firstFree = () => list.findIndex((b) => b.halt.when === 'next')
  const here = () => list.find((b) => b.halt.when === 'here')
  const bead = (place: string) => {
    const h = find(
      list.map((b) => b.halt),
      place,
    )
    return h && list.find((b) => b.halt.key === h.key)
  }
  const tiedIn = (a: Bead, b: Bead) => knots.some((k) => k.to && k.from === a.halt.key && k.to === b.halt.key)
  let finish: { date: string } | null = null
  let now = false

  if (changes[0]?.do !== 'undo') {
    if (old.some((h) => h.home && h.when !== 'next')) return no('You are on the way home. What comes now is a new journey.')
    if (!old.some((h) => h.when !== 'past')) return no('This journey is over. What comes now is a new one.')
  }
  let start = t.start
  /** The same changes, each new place with the spot that was found for it. */
  const fixed: Change[] = []
  for (const [n, one] of changes.entries()) {
    let c = one
    const off = old.some((h) => h.when !== 'next')
    if (c.do === 'shift') c = off ? { do: 'stay', by: c.by } : { do: 'start', by: c.by }
    // "I leave tomorrow", said at home on the first day.
    else if (c.do === 'leave' && c.when === 'tomorrow' && !off && start <= t.today) c = { do: 'start', date: addDays(t.today, 1) }
    // The big trip ends with the rides it has. There the town is one more stop, as the last one.
    if (c.do === 'home' && (t.ride || t.exact)) {
      const last = list.findLast((b) => !b.halt.home)
      c = { do: 'add', place: c.place, ...(last ? { after: `#${last.halt.key}` } : {}) }
    }
    if (c.do === 'add' && c.on && !c.after && !c.before) {
      // "Tomorrow I want to go to Hampi": it comes after the place he is in until then, and he leaves that one for it.
      const { on } = c
      const at = list.findLast((b) => b.halt.when !== 'past' && !b.halt.home && (b.halt.when === 'here' || (b.halt.arr && b.halt.arr < on)))
      const last = at && addDays(on, t.exact ? 0 : -1)
      if (at && last && last >= at.halt.arr && last >= t.today && !list.some((b) => b.fresh)) {
        const span = daysBetween(at.halt.arr, last)
        if (span < at.span) {
          at.less = true
          at.span = span
          at.halt = { ...at.halt, min: Math.min(at.halt.min, span) }
        }
        at.said = true
        c = { ...c, after: `#${at.halt.key}` }
      }
    }
    if (c.do === 'add' && !c.after && !c.before && (t.ride || knots.length)) c = spotFor(t, fixed, c, list, released)
    fixed.push(c)
    if (c.do === 'undo') return no('undo')
    if (c.do === 'stay' || c.do === 'days') {
      const b = c.place ? bead(c.place) : (here() ?? list.find((x) => x.halt.when === 'next'))
      if (!b) return no(c.place ? `${c.place.replace(/^#/, '')} is not in this plan.` : 'This journey is over.')
      if (b.halt.when === 'past') return no(`${b.halt.town} lies behind you. That part stays as it was.`)
      if (b.halt.home) return no(`${b.halt.town} is home. To be there later, give another place one more day.`)
      const least = b.halt.when === 'here' ? Math.max(0, daysBetween(b.halt.arr, t.today)) : 0
      const want = c.do === 'stay' ? b.span + c.by : c.days - 1
      if (want < 0 && c.do === 'stay' && b.halt.when === 'next') {
        list = list.filter((x) => x !== b)
        says.push(`Leave out ${b.halt.town}`)
        continue
      }
      const next = Math.max(least, Math.min(want, 60))
      if (next === b.span) return no(`${b.halt.town} has ${dayWord(b.span + 1)} already.`)
      const by = next - b.span
      b.span = next
      b.halt = { ...b.halt, min: Math.min(b.halt.min, next) }
      b.said = true
      b.less = by < 0
      says.push(by > 0 ? `${dayWord(by)} more in ${b.halt.town}` : `${dayWord(-by)} less in ${b.halt.town}`)
    } else if (c.do === 'remove') {
      const { place } = c
      const b = bead(place)
      // A whole state: every place he has there goes.
      const all = b ? [] : list.filter((x) => x.halt.when === 'next' && !x.halt.home && !x.halt.ut && STATES[x.halt.code].name === place)
      if (all.length) {
        list = list.filter((x) => !all.includes(x))
        for (const x of all) says.push(`${OUT}${x.halt.town}`)
        continue
      }
      if (!b) return no(`${c.place.replace(/^#/, '')} is not in this plan.`)
      if (b.halt.when === 'past') return no(`You have been to ${b.halt.town}. That part stays as it was.`)
      if (b.halt.when === 'here')
        return no(
          b.halt.arr > t.today
            ? `You are on the way to ${b.halt.town}. Shorten it, or change what comes after.`
            : `You are in ${b.halt.town} now. Say "leave today" to go on.`,
        )
      list = list.filter((x) => x !== b)
      says.push(`Leave out ${b.halt.town}`)
    } else if (c.do === 'add') {
      const name = townOf(c.place)?.name ?? c.place
      const there = list.find((x) => x.halt.town === name && x.halt.when !== 'past' && !x.halt.home)
      if (there && one.do === 'add' && !one.after && !one.before) return no(`${name} is in the plan already.`)
      const b = fresh(c.place, c.days ?? 1, n)
      if (!b) return no(`I do not know a town called ${c.place}.`)
      const free = firstFree() < 0 ? list.length : firstFree()
      const by = c.after ?? c.before
      let i: number
      if (by) {
        const n = bead(by)
        if (!n) return no(`${by.replace(/^#/, '')} is not in this plan.`)
        i = list.indexOf(n) + (c.after ? 1 : 0)
        if (i < free) return no(`${n.halt.town} lies behind you. ${name} has to come later.`)
      } else i = bestGap(list, b.halt, free, t.from, tiedIn)
      if (list[i - 1]?.halt.home) i--
      b.added = true
      list.splice(i, 0, b)
      says.push(`Add ${name}${(c.days ?? 1) > 1 ? ` for ${dayWord(c.days as number)}` : ''}`)
    } else if (c.do === 'swap') {
      const b = bead(c.place)
      if (!b) return no(`${c.place.replace(/^#/, '')} is not in this plan.`)
      if (b.halt.when !== 'next') return no(`${b.halt.town} cannot be changed any more.`)
      const x = fresh(c.with, b.span + 1, n)
      if (!x) return no(`I do not know a town called ${c.with}.`)
      if (x.halt.town === b.halt.town) return no(`That is ${b.halt.town} already.`)
      list[list.indexOf(b)] = x
      says.push(`${x.halt.town} instead of ${b.halt.town}`)
    } else if (c.do === 'move') {
      const b = bead(c.place)
      if (!b) return no(`${c.place.replace(/^#/, '')} is not in this plan.`)
      if (b.halt.when !== 'next' || b.halt.home) return no(`${b.halt.town} cannot be moved any more.`)
      const was = list.indexOf(b)
      list = list.filter((x) => x !== b)
      const free = firstFree() < 0 ? list.length : firstFree()
      const home = list.findIndex((x) => x.halt.home)
      const end = home < 0 ? list.length : home
      const n = c.before ? bead(c.before) : c.after ? bead(c.after) : undefined
      if ((c.before ?? c.after) && !n) return no(`${(c.before ?? c.after)?.replace(/^#/, '')} is not in this plan.`)
      const to = n ? list.indexOf(n) + (c.after ? 1 : 0) : c.to === 'first' ? free : end
      list.splice(Math.min(Math.max(to, free), end), 0, b)
      if (list.indexOf(b) === was) return no(`${b.halt.town} is there already.`)
      says.push(c.to === 'first' ? `${b.halt.town} first` : c.to === 'end' ? `${b.halt.town} last` : `Move ${b.halt.town}`)
    } else if (c.do === 'trade') {
      const [a, b] = [bead(c.a), bead(c.b)]
      if (!a || !b || a === b) return no('Name two places of this plan.')
      if (a.halt.when !== 'next' || b.halt.when !== 'next')
        return no(`${(a.halt.when !== 'next' ? a : b).halt.town} cannot be moved any more.`)
      const [i, k] = [list.indexOf(a), list.indexOf(b)]
      list[i] = b
      list[k] = a
      says.push(`${b.halt.town} and ${a.halt.town} change places`)
    } else if (c.do === 'home') {
      const b = fresh(c.place, 1, n)
      if (!b) return no(`I do not know a town called ${c.place}.`)
      const { town } = b.halt
      const last = list.at(-1)
      if (last?.halt.home && last.halt.town === town) return no(`The journey ends in ${town} already.`)
      const rest = list.filter((x) => !x.halt.home)
      if (rest.at(-1)?.halt.town === town) {
        if (rest.length === list.length) return no(`The journey ends in ${town} already.`)
        list = rest
        says.push(`End in ${town}`)
      } else {
        list = [...rest, { halt: { ...b.halt, states: [], home: true }, span: 0 }]
        says.push(`Home to ${town}${last?.halt.home ? `, not ${last.halt.town}` : ''}`)
      }
    } else if (c.do === 'homeward') {
      const home = list.find((x) => x.halt.home)
      const from = c.from ? bead(c.from) : undefined
      if (c.from && !from) return no(`${c.from.replace(/^#/, '')} is not in this plan.`)
      if (from?.halt.when === 'past') return no(`${from.halt.town} lies behind you. Say from where you want to go home.`)
      if (!home) return no('This journey has no way home in it. Say in which town it ends.')
      const way = list.slice(from ? list.indexOf(from) + 1 : list.length).filter((x) => x !== home)
      const key = wayKey(t, home.halt)
      if (!way.length && (!c.by || (rides[key] ?? t.says?.[home.halt.key]?.by ?? t.by) === c.by))
        return no(`You go home ${from && !c.by ? `from ${from.halt.town}` : c.by ? WAY[c.by] : ''} already.`)
      list = list.filter((x) => !way.includes(x))
      if (c.by) rides[key] = c.by
      says.push(
        `Home ${[from ? `from ${from.halt.town}` : '', c.by ? WAY[c.by] : ''].filter(Boolean).join(' ')}${way.length ? `, without ${way.map((x) => x.halt.town).join(' and ')}` : ''}`,
      )
    } else if (c.do === 'leave') {
      const b = here()
      if (!b) return no('You are not on the way yet. Move the first day instead.')
      if (!list.some((x) => x.halt.when === 'next')) return no(`${b.halt.town} is the last place.`)
      let span = Math.max(0, daysBetween(b.halt.arr, t.today)) + (t.exact && c.when === 'tomorrow' ? 1 : 0)
      // The ride is planned for today. Tomorrow is then a day more, and not the plan he has.
      if (c.when === 'tomorrow' && !t.exact && b.halt.dep === t.today && span === b.span) span++
      if (c.when !== 'tomorrow') now = true
      else if (span === b.span) return no('That is the plan already.')
      b.less = span < b.span
      b.span = span
      b.halt = { ...b.halt, min: 0 }
      b.said = true
      says.push(c.when === 'tomorrow' ? `Leave ${b.halt.town} tomorrow` : `Leave ${b.halt.town} today`)
    } else if (c.do === 'ride') {
      const is = (h: Pick<Halt, 'town'> | null | undefined, place: string) =>
        h?.town.toLowerCase() === (townOf(place)?.name ?? place).toLowerCase()
      // The way home is a ride like any other.
      const to = c.place
      const goal = to ? (bead(to) ?? list.find((x) => x.halt.home && is(x.halt, to))) : undefined
      if (to && !goal) return no(`${to.replace(/^#/, '')} is not in this plan.`)
      const from = c.from
      const b = from
        ? list.find((x, i) => x.halt.when === 'next' && (!to || is(x.halt, to)) && is(i ? list[i - 1]?.halt : t.from, from))
        : (goal ?? list.find((x) => x.halt.when === 'next'))
      if (goal && goal.halt.when !== 'next') return no(`You are in ${goal.halt.town} already.`)
      if (!b && goal) {
        const before = list[list.indexOf(goal) - 1]?.halt ?? t.from
        return no(`You do not go from ${from} to ${goal.halt.town} in this plan.${before ? ` You come there from ${before.town}.` : ''}`)
      }
      if (!b) return no(from ? `No ride leaves from ${from} any more.` : 'There is no ride left.')
      if ((rides[wayKey(t, b.halt)] ?? t.says?.[b.halt.key]?.by ?? t.by) === c.by)
        return no(`You go to ${b.halt.town} ${WAY[c.by]} already.`)
      rides[wayKey(t, b.halt)] = c.by
      says.push(`To ${b.halt.town} ${WAY[c.by]}`)
    } else if (c.do === 'start') {
      if (old.some((h) => h.when !== 'next')) return no('You are on the way already. The first day is over.')
      if (t.fixed) return no(t.fixed)
      const to = c.date ?? addDays(start, c.by ?? 0)
      if (to < t.today) return no('That day is over.')
      if (to === start) return no('It starts on that day already.')
      says.push(`Start ${dayWord(Math.abs(daysBetween(start, to)))} ${to > start ? 'later' : 'sooner'}`)
      start = to
    } else {
      // One day longer than what he sees now: what he changed before counts too.
      const now = n && c.by ? pull(t, changes.slice(0, n), released) : null
      const last = (now && !now.cannot ? now.halts : old).at(-1)
      const date = c.date ?? (last ? addDays(last.dep, c.by ?? 0) : t.today)
      if (date < t.today) return no('That day is over.')
      finish = { date }
      says.push(c.by ? `${dayWord(Math.abs(c.by))} ${c.by > 0 ? 'longer' : 'shorter'}` : 'A new last day')
    }
  }

  // The same town twice in a row is one stay.
  for (let i = 0; i + 1 < list.length; i++) {
    const [a, b] = [list[i] as Bead, list[i + 1] as Bead]
    if (a.halt.town !== b.halt.town || a.halt.home || b.halt.home || a.halt.when === 'past') continue
    a.span += b.span + 1
    a.halt = { ...a.halt, also: [...(a.halt.also ?? []), b.halt.key, ...(b.halt.also ?? [])] }
    a.said ||= Boolean(b.said)
    list.splice(i + 1, 1)
    knots = knots.map((k) => ({
      ...k,
      from: k.from === b.halt.key ? a.halt.key : k.from,
      ...(k.to === b.halt.key ? { to: a.halt.key } : {}),
    }))
    i--
  }
  // ---------- the days ----------
  const wasNext = new Map(old.map((h, i) => [h.key, { next: old[i + 1], dep: h.dep }]))
  /** The ride as it was planned keeps its days. A new one is guessed. */
  const gap = (a: Halt | null, b: Halt, leaving: boolean): number => {
    const k = wayKey(t, b)
    const by = rides[k] ?? t.by
    const same = rides[k] === t.rides[k]
    if (!a) {
      const first = old[0]
      if (first?.key === b.key && same) return daysBetween(t.start, first.arr)
      return t.from && t.from.town !== b.town ? Math.max(0, t.gap(t.from, b, by) - 1) : 0
    }
    const was = wasNext.get(a.also?.at(-1) ?? a.key)
    const kept = was?.next?.key === b.key && same
    if (leaving) return hours(a, b, by) <= 8 ? 0 : t.gap(a, b, by, a)
    if (kept && was?.next) return daysBetween(was.dep, was.next.arr)
    return t.gap(a, b, by, a)
  }
  const broken: Laid['broken'] = []
  const gave = new Map<string, { by: number; why?: string }>()
  /** Who has to stay a day more because nothing goes on after he comes, and where to. */
  const waits = new Map<string, { to: string; came: number | undefined }>()
  /** How many nights are missing at the end, for the room to be used to its last night. */
  const nightsLeft = (k: Knot, h: Halt) => {
    const last = k.until ?? k.date
    const was = old.find((x) => x.key === k.from)
    return daysBetween(h.dep, last) + (t.exact && was && was.dep > last ? 1 : 0)
  }
  const lay = (beads: Bead[], keep: Knot[]) => {
    broken.length = 0
    gave.clear()
    const spans = new Map(beads.map((b) => [b.halt.key, b.span]))
    /** The fewest nights a place needs for the room he has booked there. */
    const floors = new Map<string, number>()
    const give = (b: Bead, by: number, why: string) => {
      spans.set(b.halt.key, (spans.get(b.halt.key) ?? 0) + by)
      gave.set(b.halt.town, { by: (gave.get(b.halt.town)?.by ?? 0) + by, why })
    }
    const dates = () => {
      const out: Halt[] = []
      waits.clear()
      for (const b of beads) {
        const prev = out.at(-1) ?? null
        const h = b.halt
        if (h.when !== 'next') {
          out.push(h.when === 'here' ? { ...h, dep: addDays(h.arr, spans.get(h.key) ?? 0) } : { ...h })
          continue
        }
        if (t.ride && !prev && old[0]?.key !== h.key && t.door) {
          const r = t.ride(t.door, h, false, rides[wayKey(t, h)], false)
          const arr = addDays(start, r.gap)
          out.push({ ...h, arr, dep: addDays(arr, spans.get(h.key) ?? 0), came: r.came })
          continue
        }
        if (t.ride && prev) {
          const k = wayKey(t, h)
          const kept = wasNext.get(prev.also?.at(-1) ?? prev.key)?.next?.key === h.key && rides[k] === t.rides[k]
          const ask = () =>
            (t.ride as NonNullable<Thread['ride']>)(prev, h, kept, rides[k], now && prev.when === 'here' && prev.dep === t.today)
          let r = ask()
          if (r.wait) {
            waits.set(prev.key, { to: h.town, came: prev.came })
            prev.dep = addDays(prev.dep, 1)
            r = ask()
          }
          const arr = addDays(prev.dep, r.gap)
          out.push({ ...h, arr, dep: addDays(arr, spans.get(h.key) ?? 0), came: r.came })
          continue
        }
        const base = prev ? prev.dep : start
        const arr = addDays(base, gap(prev, h, now && prev?.when === 'here'))
        out.push({ ...h, arr, dep: addDays(arr, spans.get(h.key) ?? 0) })
      }
      return out
    }
    let out = dates()
    let since = beads.findIndex((b) => b.halt.when !== 'past')
    // One knot after the other, as they come on the road.
    for (const k of keep.filter((x) => !x.from)) {
      const to = old.find((h) => h.key === k.to)
      if (beads[0]?.halt.key !== k.to) broken.push({ knot: k, why: `You would not go to ${to?.town ?? 'that place'} first any more.` })
      else if (k.date !== start) broken.push({ knot: k, why: 'You would set off on another day.' })
    }
    const order = keep
      .filter((k) => k.from)
      .map((k) => ({ k, i: beads.findIndex((b) => b.halt.key === k.from) }))
      .sort(
        (a, b) => a.i - b.i || (a.k.date === b.k.date ? Number(Boolean(a.k.to)) - Number(Boolean(b.k.to)) : a.k.date < b.k.date ? -1 : 1),
      )
    for (const { k, i } of order) {
      const a = beads[i]
      if (!a) {
        const gone = old.find((h) => h.key === k.from)
        broken.push({ knot: k, why: `${gone?.town ?? 'That place'} is no longer in the plan.` })
        continue
      }
      const then = beads[i + 1]?.halt
      const goes = then && rides[wayKey(t, then)]
      if (k.to && then?.key === k.to && goes && goes !== t.rides[wayKey(t, then)]) {
        broken.push({ knot: k, why: `You would go to ${then.town} ${WAY[goes]}, and not with this ticket.` })
        continue
      }
      if (k.to && then?.key !== k.to && !(then && k.good?.(then))) {
        const to = old.find((h) => h.key === k.to)
        broken.push({ knot: k, why: `After ${a.halt.town} you would not go to ${to?.town ?? 'that place'} any more.` })
        continue
      }
      /** How many days later than the ticket he would leave. For a bed: later than the first night. */
      const late = () => (k.to ? daysBetween(k.date, (out[i] as Halt).dep) : daysBetween(k.date, (out[i] as Halt).arr))
      const reach = k.to ? i : i - 1
      let n = late()
      while (n > 0) {
        // The longest stay before the ticket gives a day.
        const from = beads
          .slice(Math.max(since, 0), reach + 1)
          .filter((b) => !b.said && b.halt.when !== 'past')
          .filter(
            (b) =>
              (spans.get(b.halt.key) ?? 0) >
              Math.max(b.halt.min, floors.get(b.halt.key) ?? 0, b.halt.when === 'here' ? daysBetween(b.halt.arr, t.today) : 0),
          )
          .sort((x, y) => (spans.get(y.halt.key) ?? 0) - (spans.get(x.halt.key) ?? 0))[0]
        if (!from) break
        give(from, -1, k.say)
        out = dates()
        n = late()
      }
      if (n > 0) {
        broken.push({
          knot: k,
          why: `You would ${k.to ? `still be in ${a.halt.town}` : `come to ${a.halt.town}`} ${dayWord(n)} ${k.to ? 'more' : 'later'}.`,
        })
        continue
      }
      /** The place before can wait for it, unless its own day to go on is settled. */
      const before = i > 0 && i - 1 >= since && beads[i - 1]?.halt.when !== 'past' && !beads[i - 1]?.less ? beads[i - 1] : undefined
      const own = a.halt.when !== 'past' && !a.less ? a : undefined
      if (k.to && n < 0) {
        const to = own ?? before
        if (!to) {
          broken.push({
            knot: k,
            why: a.less ? `You would leave ${a.halt.town} ${dayWord(-n)} before it goes.` : `You would be there ${dayWord(-n)} too early.`,
          })
          continue
        }
        give(to, -n, k.say)
        out = dates()
      }
      if (!k.to) {
        const need = nightsLeft(k, out[i] as Halt)
        if (need > 0) {
          const to = need <= -n ? (before ?? own) : undefined
          if (!to) {
            broken.push({ knot: k, why: `You would leave ${a.halt.town} before the last night you booked.` })
            continue
          }
          give(to, need, k.say)
          out = dates()
        }
        floors.set(a.halt.key, Math.max(floors.get(a.halt.key) ?? 0, spanOf(out[i] as Halt) + nightsLeft(k, out[i] as Halt)))
      }
      // What lies before the ticket is settled now.
      since = Math.max(since, k.to ? i + 1 : i)
    }
    // No booking gives way in silence: what was settled first is looked at once more at the end.
    for (const { k, i } of order) {
      const h = out[i]
      if (!h || broken.some((b) => b.knot === k)) continue
      if (k.to ? h.dep !== k.date : h.arr > k.date || nightsLeft(k, h) > 0)
        broken.push({
          knot: k,
          why: k.to ? `You would leave ${h.town} on another day.` : `You would not be in ${h.town} on all of these nights.`,
        })
    }
    return { out, since: Math.max(since, 0), spans }
  }

  let { out, since } = lay(list, knots)
  const dropped: Halt[] = []
  /** The last day he can have, when the one he wants is too early. */
  let earliest = ''
  if (finish) {
    const want = finish.date
    const over = () => daysBetween(want, (out.at(-1) as Halt).dep)
    let turns = 200
    while (over() < 0 && turns-- > 0) {
      // More time: the shortest stay that is still to come gets the next day.
      const b = list
        .slice(since)
        .filter((x) => x.halt.when !== 'past' && !x.halt.home)
        .sort((x, y) => x.span - y.span)[0]
      if (!b) return no('There is no place left that could get another day.')
      b.span++
      gave.clear()
      ;({ out, since } = lay(list, knots))
    }
    while (over() > 0 && turns-- > 0) {
      const b = list
        .slice(since)
        .filter((x) => x.halt.when !== 'past' && !x.halt.home && !x.said)
        .filter((x) => x.span > Math.max(x.halt.min, x.halt.when === 'here' ? daysBetween(x.halt.arr, t.today) : 0))
        .sort((x, y) => y.span - x.span)[0]
      if (b) b.span--
      else {
        // Nothing to shorten any more. The place that brings him closest goes, and a state that is only there once goes last.
        const can = list.slice(since).filter((x) => x.halt.when === 'next' && !x.halt.home && !x.said)
        const attempt = (away: Bead[]) => {
          const rest = list.filter((y) => !away.includes(y))
          const end = lay(rest, knots).out.at(-1)?.dep ?? ''
          const lost = away.flatMap((x) => x.halt.states).filter((s) => !rest.some((y) => y.halt.states.includes(s))).length
          return { away, end, lost, hurts: broken.length }
        }
        const was = (out.at(-1) as Halt).dep
        // A place with a ticket goes only when nothing else helps. The ticket is then named, and he decides.
        const best = (l: Bead[][]) =>
          l
            .map(attempt)
            .filter((y) => y.end < was)
            .sort(
              (p, q) =>
                Math.sign(p.hurts) - Math.sign(q.hurts) ||
                (p.end <= want ? 0 : 1) - (q.end <= want ? 0 : 1) ||
                p.lost - q.lost ||
                (p.end < q.end ? -1 : 1),
            )[0]
        // One place alone can lie on the way anyway. Then two have to go, or all that is left.
        const pick =
          best(can.map((x) => [x])) ?? best(can.flatMap((x, i) => can.slice(i + 1).map((y) => [x, y]))) ?? best(can.length > 2 ? [can] : [])
        if (!pick) {
          ;({ out, since } = lay(list, knots))
          break
        }
        list = list.filter((y) => !pick.away.includes(y))
        dropped.push(...pick.away.map((x) => x.halt))
      }
      ;({ out, since } = lay(list, knots))
    }
    if (over() > 0) {
      earliest = (out.at(-1) as Halt).dep
      if (!dropped.length && earliest === (old.at(-1) as Halt).dep) return no('It cannot end any earlier than it does now.')
    }
  }
  const spanWas = new Map(old.map((h) => [h.key, spanOf(h)]))
  if (finish)
    for (const h of out) {
      const by = spanOf(h) - (spanWas.get(h.key) ?? spanOf(h))
      if (by && !h.home) gave.set(h.town, { ...gave.get(h.town), by })
    }
  for (const h of out) {
    const w = waits.get(h.key)
    const b = w && list.find((x) => x.halt.key === h.key)
    if (!w || !b) continue
    const why = `${w.came === undefined ? '' : `You get to ${h.town} at ${hour(w.came)}, and `}I know of nothing that goes on to ${w.to} later that day.`
    const say = `${why[0]?.toUpperCase()}${why.slice(1)}`
    if (b.less && !finish && !now && spanOf(h) >= (spanWas.get(h.key) ?? 0)) return no(`A day less in ${h.town} does not work. ${say}`)
    if (spanOf(h) > (spanWas.get(h.key) ?? b.span)) gave.set(h.town, { by: spanOf(h) - (spanWas.get(h.key) ?? b.span), why: say })
  }
  if (!out.some((h) => !h.home)) return no('Then nothing would be left of this journey. Delete it instead.')
  return {
    halts: out,
    rides,
    broken: [...broken],
    gave: [...gave].filter(([, g]) => g.by).map(([town, g]) => ({ town, ...g })),
    detours: out.flatMap((h, i) => {
      if (!list.some((b) => b.fresh && b.added && b.halt.key === h.key)) return []
      const before = i ? out[i - 1] : t.from
      return before ? [{ town: h.town, after: before.town, km: Math.max(0, Math.round(around(before, h, out[i + 1]) / 10) * 10) }] : []
    }),
    dropped,
    ...(earliest ? { earliest } : {}),
    say: sayAll(says),
  }
}
/** Two places left out are one thing he said, and not two. */
const OUT = 'Leave out '
function sayAll(says: string[]): string {
  const out = says.flatMap((s) => (s.startsWith(OUT) ? [s.slice(OUT.length)] : []))
  if (out.length < 2) return says.join(', ')
  const one = `${OUT}${out.slice(0, -1).join(', ')} and ${out.at(-1)}`
  return [one, ...says.filter((s) => !s.startsWith(OUT))].join(', ')
}

const hour = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`

/** The gap in which a new place costs the least: kilometres, days, and bookings that break. Every gap near the road is tried to the end. */
function spotFor(
  t: Thread,
  before: Change[],
  c: Extract<Change, { do: 'add' }>,
  list: Bead[],
  released: ReadonlySet<string>,
): Extract<Change, { do: 'add' }> {
  const x = townOf(c.place)
  const first = list.findIndex((b) => b.halt.when === 'next')
  if (!x || first < 0 || list.some((b) => b.halt.town === x.name && b.halt.when !== 'past' && !b.halt.home)) return c
  const at: At = { ...x, town: x.name }
  /** `n`: the place in the list it would get. */
  const gaps: { n: number; to: { before?: string; after?: string }; km: number }[] = list.slice(first).map((b, k) => ({
    n: first + k,
    to: { before: `#${b.halt.key}` },
    km: around(first + k ? list[first + k - 1]?.halt : t.from, at, b.halt),
  }))
  const end = list.at(-1)?.halt
  if (end && !end.home) gaps.push({ n: list.length, to: { after: `#${end.key}` }, km: around(end, at, undefined) })
  // It goes beside the town it is nearest to, of those still ahead and the one he is in. Elsewhere it only saves a booking, and costs a day back.
  const first1 = Math.max(0, first - 1)
  const open = list.map((b, i) => ({ b, i })).filter(({ b, i }) => i >= first1 && b.halt.when !== 'past' && !b.halt.home)
  const by = open.sort((a, b) => km(a.b.halt, at) - km(b.b.halt, at))[0]
  const beside = by ? gaps.filter((g) => g.n === by.i || g.n === by.i + 1) : []
  const near = (beside.length ? beside : gaps).sort((a, b) => a.km - b.km).slice(0, TRIES)
  const tried = near.flatMap((g) => {
    const l = pull(t, [...before, { ...c, ...g.to }], released)
    const end = l.halts.at(-1)?.dep
    return l.cannot || !end ? [] : [{ g, cost: g.km + A_DAY * daysBetween(t.today, end) + A_BOOKING * l.broken.length }]
  })
  const best = tried.sort((a, b) => a.cost - b.cost)[0]
  return best ? { ...c, ...best.g.to } : c
}

/** What the plan did by itself, and why. He reads it before he saves. */
export function toldOf(l: Laid): string[] {
  return [
    ...l.detours.map((d) =>
      d.km < 30
        ? `${d.town} comes after ${d.after}. It lies on your way.`
        : `${d.town} comes after ${d.after}. That is about ${d.km} km more on the road.`,
    ),
    ...l.gave.map((g) => {
      const say = g.by > 0 ? `${g.town} gets ${dayWord(g.by)} more` : `${g.town} has ${dayWord(-g.by)} less`
      return g.why?.endsWith('.') ? `${say}. ${g.why}` : g.why ? `${say}, so that this booking stays good: ${g.why}.` : `${say}.`
    }),
  ]
}

/** What he should see before he says yes. */
export interface Moves {
  /** Every place whose days change, or that comes or goes. */
  places: { town: string; was: [string, string] | null; now: [string, string] | null }[]
  lost: StateCode[]
  gained: StateCode[]
  end: { was: string; now: string }
  /** Rides that did not exist before: from, to. */
  rides: { from: string; to: string; date: string; by?: By | undefined }[]
}
export function compare(t: Thread, l: Laid): Moves {
  const old = new Map(t.halts.map((h) => [h.key, h]))
  const now = new Map(l.halts.map((h) => [h.key, h]))
  const places: Moves['places'] = []
  for (const h of l.halts) {
    const o = old.get(h.key)
    if (o && o.arr === h.arr && o.dep === h.dep) continue
    places.push({ town: h.town, was: o ? [o.arr, o.dep] : null, now: [h.arr, h.dep] })
  }
  for (const h of t.halts) if (!now.has(h.key)) places.push({ town: h.town, was: [h.arr, h.dep], now: null })
  const states = (l: Halt[]) => new Set(l.filter((h) => !h.home).flatMap((h) => h.states))
  const [a, b] = [states(t.halts), states(l.halts)]
  const pairs = new Set(t.halts.map((h, i) => `${i ? t.halts[i - 1]?.key : ''}>${h.key}`))
  const rides = l.halts.flatMap((h, i) => {
    if (h.when !== 'next') return []
    const p = l.halts[i - 1]
    const k = wayKey(t, h)
    const by = l.rides[k] ?? t.by
    if (pairs.has(`${p?.key ?? ''}>${h.key}`) && l.rides[k] === t.rides[k]) return []
    const from = p?.town ?? t.from?.town
    return from ? [{ from, to: h.town, date: p?.dep ?? t.start, by }] : []
  })
  return {
    places,
    lost: [...a].filter((s) => !b.has(s)),
    gained: [...b].filter((s) => !a.has(s)),
    end: { was: t.halts.at(-1)?.dep ?? '', now: l.halts.at(-1)?.dep ?? '' },
    rides,
  }
}
