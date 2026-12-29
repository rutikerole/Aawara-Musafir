import { liveQuery } from 'dexie'
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { type BodyReading, readBody } from '../core/body'
import { type BookingView, bookings } from '../core/bookings'
import { istDate, now, tripDay } from '../core/clock'
import { type BodyRow, db, kvGet, kvSet, type MoneyRow, type TicketRow } from '../core/db'
import { buildPlan, dayAt, type Focus, focusAt, type Moment, moments, type Plan, type PlanDay, type PlanOp } from '../core/planner'
import type { TripPack } from '../core/types'

export function useLive<T>(q: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [v, set] = useState<T>()
  const run = useRef(q)
  run.current = q
  // The caller names what the query depends on; a change in any of them starts it again.
  const key = JSON.stringify(deps)
  useEffect(() => {
    void key
    const s = liveQuery(() => run.current()).subscribe({ next: set, error: (e) => console.warn('query', e) })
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
  phase: 'before' | 'during' | 'after'
}
export const TripContext = createContext<Trip | null>(null)
export function useTrip(): Trip {
  const t = useContext(TripContext)
  if (!t) throw new Error('No trip open')
  return t
}

export function useTripValue(): Trip | null | undefined {
  const at = useNow()
  const packRow = useLive(async () => (await db.kv.get('pack')) ?? null)
  const ops = useLive(async () => ((await db.kv.get('ops'))?.v as PlanOp[]) ?? [])
  const checks = useLive(async () => (await db.checks.toArray()).map((c) => c.id))
  const tickets = useLive(() => db.tickets.toArray())
  const bodyRows = useLive(() => db.body.toArray())
  const money = useLive(() => db.money.toArray())
  const pack = packRow === undefined ? undefined : ((packRow?.v as TripPack | undefined) ?? null)
  const plan = useMemo(() => (pack && ops ? buildPlan(pack, ops) : null), [pack, ops])
  const line = useMemo(() => (pack && plan ? moments(pack, plan) : []), [pack, plan])
  const done = useMemo(() => new Set((checks ?? []).filter((c) => c.startsWith('do.')).map((c) => c.slice(3))), [checks])
  return useMemo(() => {
    if (pack === undefined || !ops || !tickets || !bodyRows || !money || !checks) return undefined
    if (!pack || !plan) return null
    const today = istDate(at)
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
      bookings: bookings(pack, plan, tickets, at),
      body: readBody(bodyRows, at),
      bodyRows,
      money,
      phase: today < pack.startDate ? 'before' : today > plan.finish ? 'after' : 'during',
    } satisfies Trip
  }, [pack, plan, ops, line, at, done, tickets, bodyRows, money, checks])
}

/** One decision can be several changes (a lost day and a dropped state), so each decision is remembered whole. */
export async function setOps(ops: PlanOp[]) {
  const before = (await kvGet<PlanOp[]>('ops')) ?? []
  const past = (await kvGet<PlanOp[][]>('opsPast')) ?? []
  await kvSet('opsPast', [...past, before].slice(-20))
  await kvSet('ops', ops)
  await kvSet('opsAt', Date.now())
}
export async function undoOps() {
  const past = (await kvGet<PlanOp[][]>('opsPast')) ?? []
  await kvSet('ops', past.at(-1) ?? [])
  await kvSet('opsPast', past.slice(0, -1))
  await kvSet('opsAt', Date.now())
}
export async function toggleCheck(id: string, on: boolean) {
  if (on) await db.checks.put({ id, at: now() })
  else await db.checks.delete(id)
}
export function useChecks(): ReadonlySet<string> {
  const rows = useLive(async () => (await db.checks.toArray()).map((c) => c.id))
  return useMemo(() => new Set(rows ?? []), [rows])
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
