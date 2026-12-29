import Dexie, { type Table } from 'dexie'
import type { StateCode, TripPack } from './types'

export interface FileRow {
  id: string
  name: string
  type: string
  size: number
  addedAt: number
  /** The journal page it was added to, so it can find its way back if the app is closed at the wrong moment. */
  page?: string
  blob: Blob
}
export interface JournalRow {
  /** One page per trip date: "2027-01-04". */
  id: string
  day: number
  states: StateCode[]
  text: string
  title: string
  mood: number | null
  photos: { fileId: string; caption: string }[]
  voice: { fileId: string; seconds: number }[]
  /** Taken off the page, but not thrown away until he says so. */
  gone?: { fileId: string; caption: string; seconds?: number }[]
  rev: number
  createdAt: number
  updatedAt: number
  /** null = private draft. Set only by an explicit publish. */
  publishedAt: number | null
}
export interface JournalRev {
  key?: number
  entryId: string
  rev: number
  at: number
  text: string
  title: string
  /** Kept because words were cut. These outlive the ones kept just in case. */
  cut?: boolean
}
export type TicketStatus = 'to-book' | 'waitlisted' | 'booked' | 'not-needed' | 'cancelled'
export interface TicketRow {
  id: string
  legId: string | null
  title: string
  date: string
  status: TicketStatus
  pnr: string
  note: string
  costInr: number | null
  /** Which option of the leg was booked: 0 = first choice, 1.. = plan B. */
  option: number
  files: string[]
  /** Files he took off. They stay on the phone until he says to delete them for good. */
  gone?: string[]
  updatedAt: number
}
export type BodyKind = 'water' | 'meal' | 'sleep' | 'energy' | 'ill'
export interface BodyRow {
  key?: number
  at: number
  kind: BodyKind
  value: number
}
export interface MoneyRow {
  key?: number
  at: number
  amount: number
  tag: string
  note: string
  cash: boolean
}
export interface PaperRow {
  id: string
  label: string
  number: string
  fileIds: string[]
  updatedAt: number
}
export interface KV {
  k: string
  v: unknown
}

export class AawaraDB extends Dexie {
  files!: Table<FileRow, string>
  journal!: Table<JournalRow, string>
  journalRevs!: Table<JournalRev, number>
  tickets!: Table<TicketRow, string>
  body!: Table<BodyRow, number>
  money!: Table<MoneyRow, number>
  papers!: Table<PaperRow, string>
  checks!: Table<{ id: string; at: number }, string>
  kv!: Table<KV, string>

  constructor(name = 'aawara') {
    // Strict durability: a write is only reported as saved once it has been flushed to disk.
    super(name, { chromeTransactionDurability: 'strict' })
    this.version(1).stores({
      files: 'id, addedAt',
      journal: 'id, day, updatedAt',
      journalRevs: '++key, entryId, [entryId+rev]',
      tickets: 'id, legId, date, updatedAt',
      body: '++key, at, kind',
      money: '++key, at, tag',
      papers: 'id',
      checks: 'id',
      kv: 'k',
    })
    this.version(2).stores({ files: 'id, addedAt, page' })
  }
}

export const db = new AawaraDB()

export async function kvGet<T>(k: string): Promise<T | undefined> {
  return (await db.kv.get(k))?.v as T | undefined
}
export async function kvSet(k: string, v: unknown) {
  await db.kv.put({ k, v })
}
/** An expense or a log he removed is remembered as removed, so an old backup cannot bring it back. */
export const rowSign = (r: object) => JSON.stringify({ ...r, key: 0 })
export function removeRow(table: 'body' | 'money', key: number, d: AawaraDB = db) {
  return d.transaction('rw', d.table(table), d.kv, async () => {
    const r = await d.table(table).get(key)
    if (!r) return
    const old = ((await d.kv.get('thrown'))?.v as string[] | undefined) ?? []
    await d.kv.put({ k: 'thrown', v: [...old, rowSign(r)].slice(-500) })
    await d.table(table).delete(key)
  })
}
export const loadPack = () => kvGet<TripPack>('pack')
export const newId = () => crypto.randomUUID()

export function isQuotaError(e: unknown): boolean {
  let x = e as { name?: string; inner?: unknown; message?: string } | undefined
  for (let i = 0; x && i < 4; i++) {
    if (x.name === 'QuotaExceededError' || /quota/i.test(x.message ?? '')) return true
    x = x.inner as typeof x
  }
  return false
}

/**
 * A few megabytes set aside on day one. When the phone runs out of room, this is given back
 * so that words can still be saved after photos no longer fit.
 */
const BALLAST_BYTES = 4 * 1024 * 1024
export async function layBallast(d: AawaraDB = db): Promise<boolean> {
  try {
    if (await d.kv.where('k').equals('ballast').count()) return true
    await d.kv.put({ k: 'ballast', v: new Blob([new Uint8Array(BALLAST_BYTES)]) })
    return true
  } catch {
    return false
  }
}
export async function dropBallast(d: AawaraDB = db): Promise<boolean> {
  return (await d.kv.where('k').equals('ballast').delete()) > 0
}

export async function askToPersist(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
export async function storageRoom(): Promise<{ usedMB: number; freeMB: number } | null> {
  try {
    const e = await navigator.storage.estimate()
    if (!e.quota) return null
    return { usedMB: Math.round((e.usage ?? 0) / 1e6), freeMB: Math.round((e.quota - (e.usage ?? 0)) / 1e6) }
  } catch {
    return null
  }
}
