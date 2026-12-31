import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { isQuotaError, NoRoom, TooSlow } from '../core/db'
import { type JourneyRow, shelf } from '../core/shelf'
import type { StateCode } from '../core/types'

/** The journeys he made himself, the newest first. Undefined while the shelf is being opened, empty when there is none or it cannot be opened. */
export function useJourneys(): JourneyRow[] | undefined {
  const [rows, set] = useState<JourneyRow[]>()
  useEffect(() => {
    const s = liveQuery(() => shelf.journeys.orderBy('updatedAt').reverse().toArray()).subscribe({
      next: set,
      error: () => set([]),
    })
    return () => s.unsubscribe()
  }, [])
  return rows
}
/** The states of a journey, in their order. A town in a union territory lies in none of the 28. */
export const codesOf = (j: JourneyRow): StateCode[] => [
  ...new Set(j.days.flatMap((d) => d.stops.filter((s) => !(s as { ut?: string }).ut && !s.home).map((s) => s.code))),
]

/**
 * Writes on the shelf, or says why not. On a full phone it does not take the room that was set aside for the trip:
 * that belongs to his tickets and his journal.
 */
export async function putDown<T>(write: () => PromiseLike<T>): Promise<T> {
  let id: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => {
    id = setTimeout(() => no(new TooSlow()), 5000)
  })
  try {
    return await Promise.race([write(), late])
  } catch (e) {
    throw isQuotaError(e) ? new NoRoom() : e
  } finally {
    clearTimeout(id)
  }
}
