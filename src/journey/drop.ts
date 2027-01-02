import Dexie from 'dexie'
import { useEffect, useState } from 'react'
import { alone, ifAlone } from '../core/alone'
import { bagName } from '../core/bag'
import { second, whyNot } from '../core/db'
import { type JourneyRow, shelf } from '../core/shelf'
import { toast } from '../ui/kit'
import { go } from '../ui/router'
import { putDown } from './journeys'
import { forget, type PastRow, past, remember, unpack, usePast } from './past'

/**
 * A journey that was deleted can be brought back for 30 days. Its plan waits in the history under this name, and its box with the
 * tickets, the money and the pages stays where it is. After that both go for good.
 */
const DROPPED = 'dropped'
export const DAYS = 30
/** Until this minute it can come back. */
export const keptTill = (at: number) => at + DAYS * 864e5
const isOver = (at: number, now: number) => now > keptTill(at)

export interface Dropped {
  /** Its number in the history. */
  id: number
  at: number
  row: JourneyRow
}

/** First the way back, then away with it. If there is no room for the first, nothing is deleted. Returns the number in the history. */
export const dropJourney = (j: JourneyRow): Promise<number> =>
  alone(async () => {
    const row = (await shelf.journeys.get(j.id)) ?? j
    const id = await putDown(() => remember(DROPPED, row.title, { row }))
    // If this fails, the history keeps its copy: a slow phone may still delete the plan a moment after it said no.
    await putDown(() => shelf.journeys.delete(j.id))
    return id
  })

/** Puts it back as it was. If a backup has brought it in already, the newer plan stays. Null when it is gone for good. */
export const bringBack = (id: number): Promise<JourneyRow | null> =>
  alone(async () => {
    const r = await past.rows.get(id)
    if (!r) return null
    const { row } = await unpack<{ row: JourneyRow }>(r)
    await putDown(() =>
      shelf.transaction('rw', shelf.journeys, async () => {
        const now = await shelf.journeys.get(row.id)
        if (!now || now.updatedAt < row.updatedAt) await shelf.journeys.put(row)
      }),
    )
    await forget(id)
    return row
  })

/** What can be brought back, the latest first. A journey that is on the shelf again is not among them, unless its plan there is older. */
export async function canComeBack(rows: PastRow[], all: JourneyRow[], now = Date.now()): Promise<Dropped[]> {
  const out: Dropped[] = []
  for (const r of [...rows].sort((a, b) => b.at - a.at)) {
    if (!r.id || isOver(r.at, now)) continue
    const row = await unpack<{ row: JourneyRow }>(r).then(
      (x) => x.row,
      () => null,
    )
    if (!row || out.some((d) => d.row.id === row.id)) continue
    const here = all.find((j) => j.id === row.id)
    if (!here || here.updatedAt < row.updatedAt) out.push({ id: r.id, at: r.at, row })
  }
  return out
}
export function useDropped(all: JourneyRow[] | undefined): Dropped[] {
  const rows = usePast(DROPPED)
  const [list, set] = useState<Dropped[]>([])
  useEffect(() => {
    // Before the shelf is open nobody knows what is back on it.
    if (!all) return
    let on = true
    canComeBack(rows, all).then((l) => on && set(l))
    return () => {
      on = false
    }
  }, [rows, all])
  return list
}

/**
 * What was deleted more than 30 days ago goes for good. Nobody is told: that was said when it was deleted. A box whose journey is on
 * the shelf is never touched, and one that cannot be read waits for the next time.
 */
export const tidy = (now = Date.now()): Promise<void> =>
  ifAlone(async () => {
    const all = await past.rows.where('journey').equals(DROPPED).toArray()
    const old = all.filter((r) => isOver(r.at, now))
    if (!old.length) return
    // Deleted once more since then, so its 30 days are not over. If one of these cannot be read, nobody knows whose box it needs.
    const young = all.filter((r) => !isOver(r.at, now))
    const waiting = new Set((await Promise.all(young.map((r) => unpack<{ row: JourneyRow }>(r)))).map((x) => x.row.id))
    for (const r of old)
      try {
        const { row } = await unpack<{ row: JourneyRow }>(r)
        // The box first. If the phone dies in between, the history still knows that there is something to do.
        if (!waiting.has(row.id) && !(await shelf.journeys.get(row.id))) await burn(row.id)
        if (r.id) await forget(r.id)
      } catch {
        /* the next time */
      }
  })
async function burn(id: string) {
  await Dexie.delete(bagName(id))
  const mine = `own.${id}.`
  const keys = Array.from({ length: second?.length ?? 0 }, (_, i) => second?.key(i) ?? '').filter((k) => k.startsWith(mine))
  for (const k of keys) second?.removeItem(k)
  // How its plan looked before each change.
  await past.rows.where('journey').equals(id).delete()
}

// ---------- the way back, over the page that is loaded anew ----------
const LATER = 'aw.dropped'
export function sayLater(id: number, title: string) {
  try {
    sessionStorage.setItem(LATER, JSON.stringify({ id, title }))
  } catch {
    /* then it is only in the list of what was deleted */
  }
}
/** Called once on every page that opens. It is said only once, wherever that is. */
export function offerBack() {
  let it: { id: number; title: string } | null = null
  try {
    it = JSON.parse(sessionStorage.getItem(LATER) ?? 'null')
    sessionStorage.removeItem(LATER)
  } catch {
    return
  }
  if (!it) return
  const { id, title } = it
  // The part of the page that shows it is not there yet.
  setTimeout(() => toast(`${title} is deleted.`, () => undo(id)), 0)
}
/** At work right now. A second tap on the same button is no second wish. */
const busy = new Set<number>()
/** `stay`: in the list, where the next one may be wanted too. Otherwise it opens the journey, as if nothing had happened. */
export async function undo(id: number, stay = false) {
  if (busy.has(id)) return
  busy.add(id)
  try {
    const row = await bringBack(id)
    if (!row) return toast('It is gone for good. An older backup may still have it.', undefined, true)
    if (stay) toast(`${row.title} is back.`)
    else go(`/j/${row.id}`)
  } catch (e) {
    toast(whyNot(e), undefined, true)
  } finally {
    busy.delete(id)
  }
}
