import { liveQuery } from 'dexie'
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BAG, inBag } from '../core/bag'
import { type BodyReading, readBody } from '../core/body'
import { type BookingView, bookings } from '../core/bookings'
import { istDate, now, rehearsalOffset, tripDay } from '../core/clock'
import { type BodyRow, db, keep, kvGet, kvSet, type MoneyRow, NoRoom, type TicketRow, tick, whyNot } from '../core/db'
import { bothHeld, stillOpen } from '../core/glance'
import { addFile } from '../core/journal'
import { type Boat, climbBack, keepPlan, keepRest, readBoat, readRest } from '../core/lifeboat'
import {
  buildPlan,
  dayAt,
  type Focus,
  focusAt,
  isOver,
  type Moment,
  moments,
  type Plan,
  type PlanDay,
  type PlanOp,
  settle,
} from '../core/planner'
import { type JourneyRow, shelf } from '../core/shelf'
import { boarding } from '../core/tickets'
import type { TripPack } from '../core/types'
import { toast } from '../ui/kit'

export function useLive<T>(q: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [v, set] = useState<T>()
  const run = useRef(q)
  run.current = q
  // The caller names what the query depends on; a change in any of them starts it again.
  const key = JSON.stringify(deps)
  useEffect(() => {
    void key
    const s = liveQuery(() => run.current()).subscribe({
      next: set,
      error: (e) => console.warn('This phone could not read its own memory.', e?.name),
    })
    return () => s.unsubscribe()
  }, [key])
  return v
}

/** Ticks on the minute, and at once when the phone wakes up. */
export function useNow(): number {
  const [t, set] = useState(now)
  useEffect(() => {
    let id = 0
    const tick = () => {
      set(now())
      clearTimeout(id)
      id = window.setTimeout(tick, 60_000 - (now() % 60_000) + 50)
    }
    const wake = () => document.visibilityState === 'visible' && tick()
    tick()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('focus', tick)
    return () => {
      clearTimeout(id)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('focus', tick)
    }
  }, [])
  return t
}

const spareOps = (b?: Boat) => b && ((((b.rows.kv ?? []) as { k: string; v: unknown }[]).find((r) => r.k === 'ops')?.v as PlanOp[]) ?? [])

export interface Trip {
  pack: TripPack
  ops: PlanOp[]
  plan: Plan
  line: Moment[]
  now: number
  today: string
  dayNo: number
  day: PlanDay | undefined
  focus: Focus
  done: ReadonlySet<string>
  tickets: TicketRow[]
  bookings: BookingView[]
  body: BodyReading
  bodyRows: BodyRow[]
  money: MoneyRow[]
  /** The hotels he saved, by trip day. */
  beds: ReadonlyMap<number, Bed>
  phase: 'before' | 'during' | 'after'
}
export interface Bed {
  name: string
  phone: string
  /** The night it is booked for. */
  date?: string
  /** The last night, when he stays on in the same room. */
  until?: string
  /** What he needs at the desk: where it is, the number of the booking, what is to be paid, and the paper itself. */
  address?: string
  ref?: string
  price?: number
  file?: string
}
export const TripContext = createContext<Trip | null>(null)
export function useTrip(): Trip {
  const t = useContext(TripContext)
  if (!t) throw new Error('No trip open')
  return t
}

/**
 * The second copy, if the first one is gone or will not open. A phone that has lost its memory must never look like a new phone.
 * undefined: not needed so far. null: there is no second copy, so this really is a new phone.
 */
function useBoat(lost: boolean, onBack: () => void): Boat | null | undefined {
  const [boat, set] = useState<Boat | null>()
  const back = useRef(onBack)
  back.current = onBack
  useEffect(() => {
    if (!lost) return
    let on = true
    readBoat().then(async (b) => {
      // He sees his trip from the second copy at once. Writing it back can take its time.
      if (on) set(b)
      if (b && (await climbBack(b))) back.current()
    })
    return () => {
      on = false
    }
  }, [lost])
  return boat
}
/** Whatever changes, the second copy follows a moment later. */
function useSecondCopy(pack: TripPack | null | undefined) {
  const rows = useLive(readRest)
  useEffect(() => {
    if (!rows || !pack) return
    const id = setTimeout(() => keepRest(rows), 250)
    return () => clearTimeout(id)
  }, [rows, pack])
  useEffect(() => {
    if (pack && !localStorage.getItem(inBag('aawara.boat.plan'))) keepPlan(pack)
  }, [pack])
}

/** Inside a journey of his own, the trip file is made from that journey, anew whenever it changes. */
function useOwnPack(): { v: TripPack } | null | undefined {
  const j = useLive<JourneyRow | null>(async () => (BAG && (await shelf.journeys.get(BAG))) || null)
  const [make, set] = useState<((j: JourneyRow) => TripPack) | null>(null)
  useEffect(() => {
    if (BAG) import('../journey/pack').then((m) => set(() => m.packOf)).catch(() => {})
  }, [])
  return useMemo(() => (j && make ? { v: make(j) } : j === null ? null : undefined), [j, make])
}

export function useTripValue(onBack: () => void): Trip | null | undefined {
  const at = useNow()
  const saved = useLive(async () => (await db.kv.get('pack')) ?? null)
  const own = useOwnPack()
  const row = BAG ? own : saved
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (row !== undefined) return setSlow(false)
    const id = setTimeout(() => setSlow(true), 3000)
    return () => clearTimeout(id)
  }, [row])
  const boat = useBoat(!BAG && (row === null || slow), onBack)
  const spare = (row === null || slow) && boat ? boat : undefined
  const ops = useLive(async () => ((await db.kv.get('ops'))?.v as PlanOp[]) ?? []) ?? spareOps(spare)
  const checks = useLive(async () => (await db.checks.toArray()).map((c) => c.id)) ?? (spare ? [] : undefined)
  const tickets = useLive(() => db.tickets.toArray()) ?? (spare?.rows.tickets as TicketRow[] | undefined)
  const bodyRows = useLive(() => db.body.toArray()) ?? (spare?.rows.body as BodyRow[] | undefined)
  const money = useLive(() => db.money.toArray()) ?? (spare?.rows.money as MoneyRow[] | undefined)
  const bedRow = useLive(async () => ((await db.kv.get('beds'))?.v as Record<string, Bed>) ?? {})
  const beds = useMemo(() => new Map(Object.entries(bedRow ?? {}).map(([d, b]) => [Number(d), b])), [bedRow])
  const held = (row?.v as TripPack | undefined) ?? spare?.pack
  const whole = held ?? (row === null && (BAG || boat === null) ? null : undefined)
  useSecondCopy(row && !BAG ? whole : undefined)
  const pack = useMemo(() => (whole && ops ? boarding(settle(whole, ops), tickets ?? []) : whole), [whole, ops, tickets])
  const plan = useMemo(() => (pack && ops ? buildPlan(pack, ops) : null), [pack, ops])
  const said = useMemo(() => {
    const mark = `${ticks()}do.`
    return new Set((checks ?? []).filter((c) => c.startsWith(mark)).map((c) => c.slice(mark.length)))
  }, [checks])
  const line = useMemo(() => (pack && plan ? moments(pack, plan, { now: at, done: said }) : []), [pack, plan, at, said])
  const done = useMemo(() => {
    const mark = ticks()
    const both = pack
      ? bothHeld(pack, line, checks?.flatMap((c) => (c.startsWith(`${mark}todo.`) ? [c.slice(mark.length)] : [])) ?? [])
      : []
    return both.length ? new Set([...said, ...both]) : said
  }, [pack, line, checks, said])
  return useMemo(() => {
    if (pack === undefined || !ops || !tickets || !bodyRows || !money || !checks) return undefined
    if (!pack || !plan) return null
    const today = istDate(at)
    // The clock on the screen moves in steps. What he tapped a second ago is not in the future.
    const seen = Math.max(at, ...bodyRows.map((r) => r.at).filter((x) => x < at + 120_000))
    return {
      pack,
      ops,
      plan,
      line,
      now: at,
      today,
      dayNo: tripDay(at, pack.startDate),
      day: dayAt(plan, at),
      focus: focusAt(line, at, done),
      done,
      tickets,
      // He is home: a ride he never booked is no longer one to book.
      bookings: stillOpen(bookings(pack, plan, tickets, at), line, at, done).filter(
        (b) => !pack.home || b.departs <= at || b.status !== 'to-book' || Boolean(b.wrongDay),
      ),
      body: readBody(bodyRows, seen),
      bodyRows,
      money,
      beds,
      phase: pack.home ? 'after' : today < pack.startDate ? 'before' : isOver(plan, line, at, done) ? 'after' : 'during',
    } satisfies Trip
  }, [pack, plan, ops, line, at, done, tickets, bodyRows, money, checks, beds])
}

/** What the phone refused to keep. It stays on the screen until something is kept again: a message that goes away looks like all is well. */
let refused = ''
export const setRefused = (say: string) => {
  if (say === refused) return
  refused = say
  dispatchEvent(new Event('refused'))
}
export const useRefused = () =>
  useSyncExternalStore(
    (f) => {
      addEventListener('refused', f)
      return () => removeEventListener('refused', f)
    },
    () => refused,
  )

async function told(write: () => Promise<unknown>): Promise<boolean> {
  try {
    await write()
    setRefused('')
    return true
  } catch (e) {
    console.warn('This phone refused to save.', (e as Error)?.name)
    toast(whyNot(e), undefined, true)
    setRefused(e instanceof NoRoom ? 'The phone is full: delete a video or two, then do it again.' : 'Do it again.')
    return false
  }
}
/** Every tap that writes goes through here. If the phone refuses, he is told why, and the caller knows. */
export const saved = (write: () => Promise<unknown>) => {
  // On a full phone it is tried again for up to two seconds. A tap that seems to do nothing gets tapped again.
  const id = setTimeout(() => toast('One moment, the phone is making room.'), 500)
  return told(() => keep(write).finally(() => clearTimeout(id)))
}
/** One decision can be several changes (a lost day and a dropped state), so each decision is remembered whole, or not at all. */
export const setOps = (ops: PlanOp[]) =>
  saved(() =>
    db.transaction('rw', db.kv, async () => {
      const before = (await kvGet<PlanOp[]>('ops')) ?? []
      const past = (await kvGet<PlanOp[][]>('opsPast')) ?? []
      await kvSet('opsPast', [...past, before].slice(-20))
      await kvSet('ops', ops)
      await kvSet('opsAt', Date.now())
    }),
  )
/** One small step back. With no step on record nothing is touched: an empty list would throw away every ride he has chosen. */
export const undoOps = async () => {
  let did = false
  const kept = await saved(() =>
    db.transaction('rw', db.kv, async () => {
      const past = (await kvGet<PlanOp[][]>('opsPast')) ?? []
      did = past.length > 0
      if (!did) return
      await kvSet('ops', past.at(-1))
      await kvSet('opsPast', past.slice(0, -1))
      await kvSet('opsAt', Date.now())
    }),
  )
  return kept && did
}
/** Ticks made while rehearsing are play. They live under another name and go when the rehearsal ends. */
const ticks = () => (rehearsalOffset() ? 'play.' : '')
export const toggleCheck = (id: string, on: boolean) =>
  rehearsalOffset()
    ? saved(() => (on ? db.checks.put({ id: ticks() + id, at: now() }) : db.checks.delete(ticks() + id)))
    : told(() => tick(id, on, now()))
/** Several ticks that only make sense together. */
export const tickAll = (ids: string[], on = true) =>
  saved(() =>
    db.transaction('rw', db.checks, db.kv, async () => {
      if (on) await db.checks.bulkPut(ids.map((id) => ({ id: ticks() + id, at: now() })))
      else if (rehearsalOffset()) await db.checks.bulkDelete(ids.map((id) => ticks() + id))
      else for (const id of ids) await tick(id, false, now())
    }),
  )
export const endPlay = () => db.checks.where('id').startsWith('play.').delete()
export function useChecks(): ReadonlySet<string> {
  const rows = useLive(async () => (await db.checks.toArray()).map((c) => c.id))
  return useMemo(() => {
    const p = ticks()
    return new Set((rows ?? []).filter((r) => r.startsWith(p)).map((r) => r.slice(p.length)))
  }, [rows])
}

export function useOnline(): boolean {
  const [on, set] = useState(() => navigator.onLine)
  useEffect(() => {
    const f = () => set(navigator.onLine)
    window.addEventListener('online', f)
    window.addEventListener('offline', f)
    return () => {
      window.removeEventListener('online', f)
      window.removeEventListener('offline', f)
    }
  }, [])
  return on
}
/** One booking for one or more nights, with its picture. All of it is kept, or nothing. */
export const setBeds = (nights: { day: number; date: string }[], bed: Bed, paper?: File) => {
  const put = (file?: string) =>
    db.transaction('rw', db.kv, async () => {
      const all = { ...((await db.kv.get('beds'))?.v as Record<string, Bed> | undefined) }
      for (const n of nights) all[n.day] = { ...bed, date: n.date, ...(file ? { file } : {}) }
      await db.kv.put({ k: 'beds', v: all })
    })
  return saved(() => (paper ? addFile(paper, paper.name, db, undefined, { in: [db.kv], do: put }) : put()))
}
/** The hotel of one trip day. null takes it away. */
export const setBed = (day: number, bed: Bed | null) =>
  saved(() =>
    db.transaction('rw', db.kv, async () => {
      const all = { ...((await db.kv.get('beds'))?.v as Record<string, Bed> | undefined) }
      if (bed) all[day] = bed
      else delete all[day]
      await db.kv.put({ k: 'beds', v: all })
    }),
  )
