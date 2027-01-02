import { useMemo } from 'react'
import { useTrip } from '../companion/store'
import { addDays, daysBetween } from '../core/clock'
import { db, kvGet, kvSet } from '../core/db'
import { isOff, sitsIn } from '../core/rough'
import { type JourneyRow, shelf } from '../core/shelf'
import { backSay } from '../core/steps'
import { type Booked, preview, threadOf } from './change'
import { putDown } from './journeys'
import { forget, type PastRow, remember, takenBack, unpack, usePast } from './past'
import { titled } from './rides'
import type { Change, Laid, Moves, Thread } from './route'

/** The table on which a plan is moved about. The same for the big trip and for a journey of his own. */
export interface Desk {
  id: string
  title: string
  thread: Thread
  booked: Booked[]
  look: (c: Change[], released: ReadonlySet<string>) => Look
  /** The latest first. */
  past: PastRow[]
  /** Puts the plan back to how it was before this change. */
  back: (r: PastRow) => Promise<void>
}
/** A change worked out to the end. Nothing is written before `save`. */
export interface Look {
  laid: Laid
  moves: Moves
  check: string[]
  told: string[]
  /** Rides he would take instead of others, because those do not go on the new day. */
  rides?: string[]
  /** The same, for the line under each place: what he would go by now. */
  other?: Record<string, string>
  save: (say: string) => Promise<void>
}

/** What he sees and ticks belongs to him, whichever plan is on the table. */
export function withTicks(plan: JourneyRow['days'], now: JourneyRow['days']): JourneyRow['days'] {
  const done = new Set(now.flatMap((d) => d.stops.flatMap((s) => s.see.filter((x) => x.done).map((x) => `${s.town}|${x.name}`))))
  if (!done.size) return plan
  return plan.map((d) => ({
    ...d,
    stops: d.stops.map((s) => ({ ...s, see: s.see.map((x) => (x.done || !done.has(`${s.town}|${x.name}`) ? x : { ...x, done: true })) })),
  }))
}
type Bed = { name: string; phone: string; date?: string }
type Beds = Record<string, Bed>
/** Hotels hang on the number of the day. When the days move, the nights he booked stay on their date. */
export function bedsOn(beds: Beds, was: string, start: string, days: number): Beds {
  const out: Beds = {}
  for (const [n, b] of Object.entries(beds)) {
    const date = b.date ?? addDays(was, Number(n) - 1)
    const day = daysBetween(start, date) + 1
    if (day >= 1 && day <= days) out[day] = { ...b, date }
  }
  return out
}

export function useOwnDesk(j: JourneyRow): Desk {
  const t = useTrip()
  const past = usePast(j.id)
  const booked = useMemo((): Booked[] => {
    const rides = t.bookings
      .filter((b) => (b.status === 'booked' || b.status === 'waitlisted') && !b.wrongDay)
      .map((b) => ({
        id: b.ticket?.id ?? b.leg.id,
        title: `${b.option.name}, ${b.leg.from} to ${b.leg.to}`,
        from: b.leg.from,
        to: b.leg.to,
        date: b.leg.date,
        ...(b.status === 'waitlisted' ? { wait: true } : {}),
      }))
    const nights: Booked[] = []
    for (const [n, b] of [...t.beds].sort((x, y) => x[0] - y[0])) {
      const day = j.days[n - 1]
      const town = day?.stops.findLast((s) => !s.on && !s.home)?.town
      // A room in the town he only comes to that evening. His ticket holds that day.
      if (!day || !town || !b.name || t.pack.days[n - 1]?.sleep) continue
      const last = nights.at(-1)
      if (last && last.from === town && last.title === b.name && last.until && addDays(last.until, 1) === day.date) last.until = day.date
      else nights.push({ id: `bed-${day.date}`, title: b.name, from: town, date: day.date, until: day.date })
    }
    return [...rides, ...nights]
  }, [t.bookings, t.beds, j.days, t.pack.days])
  const arrived = t.bookings.findLast((b) => b.date === t.today && isOff(b, t.now))?.leg.to
  const riding = sitsIn(t.bookings, t.now)?.leg.to
  const road = useMemo(() => ({ arrived, riding }), [arrived, riding])
  const thread = useMemo(() => threadOf(j, t.today, booked, road), [j, t.today, booked, road])
  return {
    id: j.id,
    title: j.title,
    thread,
    booked,
    past,
    look: (changes, released) => {
      const p = preview(j, t.today, changes, booked, released, road)
      return {
        ...p,
        save: async (say) => {
          // First the way back, then the change. Without the first there is no second.
          const id = await putDown(() => remember(j.id, say, { row: j, beds: Object.fromEntries(t.beds) }))
          try {
            await putDown(() =>
              shelf.journeys.update(j.id, { ...p.row, title: titled(j.title, j.days, p.row.days), updatedAt: Date.now() }),
            )
          } catch (e) {
            await forget(id)
            throw e
          }
          await moveBeds(j.days[0]?.date as string, p.row.days)
          // The small steps before this one lie behind it. Undone now, they would take back something else.
          await kvSet('opsPast', [])
        },
      }
    },
    back: (r) => backOnOwn(r, past, j, t.beds),
  }
}
export async function backOnOwn(r: PastRow, past: PastRow[], j: JourneyRow, nights: ReadonlyMap<number, Bed>) {
  const was = await unpack<{ row: JourneyRow; beds: Beds }>(r)
  const now = (await shelf.journeys.get(j.id)) ?? j
  const id = r.id === past.find((x) => !x.undone)?.id ? 0 : await remember(j.id, backSay(r), { row: now, beds: Object.fromEntries(nights) })
  const row = {
    ...was.row,
    title: titled(now.title, now.days, was.row.days),
    updatedAt: Date.now(),
    days: withTicks(was.row.days, now.days),
    // Where he is says he himself, not an older plan.
    ...(now.home ? { home: now.home } : {}),
    ...(now.out ? { out: now.out } : {}),
  }
  try {
    await putDown(() => shelf.journeys.put(row))
  } catch (e) {
    if (id) await forget(id)
    throw e
  }
  // What he booked since then stays on the date it is for.
  await moveBeds(now.days[0]?.date as string, row.days, was.beds)
  if (!id && r.id) await takenBack(r.id)
}
async function moveBeds(was: string, days: JourneyRow['days'], older: Beds = {}) {
  const beds = { ...older, ...((await kvGet<Beds>('beds')) ?? {}) }
  const start = days[0]?.date as string
  if (!Object.keys(beds).length || (was === start && !Object.keys(older).length)) return
  await db.transaction('rw', db.kv, () => kvSet('beds', bedsOn(beds, was, start, days.length)))
}
