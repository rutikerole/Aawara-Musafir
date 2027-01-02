import Dexie, { liveQuery, type Table } from 'dexie'
import { useEffect, useState } from 'react'
import { gunzip, gzip, text, utf8 } from '../core/crypto'

/**
 * How a plan looked before each change. A box of its own: the older app knows nothing of it and cannot trip over it,
 * and if the phone is so full that a copy finds no room, that is said before the plan is touched.
 */
export interface PastRow {
  id?: number
  /** 'trip', or the id of a journey of his own. */
  journey: string
  at: number
  /** What was changed, in his words or in mine. */
  say: string
  /** The plan before it, packed. */
  before: Uint8Array
  /** Taken back at this moment. */
  undone?: number
}
class Past extends Dexie {
  rows!: Table<PastRow, number>
  constructor() {
    super('aawara-past', { chromeTransactionDurability: 'strict' })
    this.version(1).stores({ rows: '++id, journey' })
  }
}
export const past = new Past()
const MOST = 60
/**
 * Small steps, another ride or a day of rest, have a name of their own in the box. They hold no copy of the trip file, only which one they
 * belong to, and an older app that looks for whole plans does not meet them.
 */
export const small = (journey: string) => `${journey}.small`

export async function remember(journey: string, say: string, before: unknown): Promise<number> {
  const id = await past.rows.add({ journey, at: Date.now(), say, before: await gzip(utf8(JSON.stringify(before))) })
  const all = await past.rows.where('journey').equals(journey).primaryKeys()
  if (all.length > MOST) await past.rows.bulkDelete(all.sort((a, b) => a - b).slice(0, all.length - MOST)).catch(() => {})
  return id
}
export const unpack = async <T>(r: PastRow): Promise<T> => JSON.parse(text(await gunzip(r.before as Uint8Array<ArrayBuffer>))) as T
export const forget = (id: number) => past.rows.delete(id).catch(() => {})
export const takenBack = (id: number) => past.rows.update(id, { undone: Date.now() }).catch(() => 0)

/** The latest first. Empty when there is nothing, or when it cannot be read: then only the undo is missing, never the plan. */
export function usePast(journey: string): PastRow[] {
  const [rows, set] = useState<PastRow[]>([])
  useEffect(() => {
    const s = liveQuery(() => past.rows.where('journey').anyOf(journey, small(journey)).reverse().sortBy('id')).subscribe({
      next: set,
      error: () => set([]),
    })
    return () => s.unsubscribe()
  }, [journey])
  return rows
}
