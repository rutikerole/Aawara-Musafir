import Dexie, { type Table } from 'dexie'
import { BAG, bagName } from './bag'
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
/** One bought seat. A ride can have several: a waiting list he gave up, and the seat he got after it. */
export interface Paper {
  pnr: string
  status: TicketStatus
  date: string
  note: string
  costInr: number | null
}
export interface TicketRow {
  id: string
  legId: string | null
  title: string
  date: string
  status: TicketStatus
  pnr: string
  note: string
  /** Where he gets on, as his ticket says, and at what hour. A private bus stops at ten corners of one town. */
  board?: string
  boardAt?: string
  /** When it arrives, as his ticket says: "2027-01-09T22:00". */
  arrives?: string
  /** From where to where, on a ticket he kept although the plan had no such ride. */
  way?: { from: string; to: string; mode?: 'train' | 'bus' | 'flight' }
  costInr: number | null
  /** Which option of the leg was booked: 0 = first choice, 1.. = plan B. */
  option: number
  files: string[]
  /** Files he took off. They stay on the phone until he says to delete them for good. */
  gone?: string[]
  /** Other tickets for the same ride, with numbers of their own. Their pictures lie with this one. */
  more?: Paper[]
  updatedAt: number
}
export type BodyKind = 'water' | 'meal' | 'sleep' | 'energy' | 'ill'
export interface BodyRow {
  key?: number
  at: number
  kind: BodyKind
  value: number
  /** Written down in a rehearsal. It goes when the rehearsal ends. */
  play?: true
}
export interface MoneyRow {
  key?: number
  at: number
  amount: number
  tag: string
  note: string
  cash: boolean
  /** Written down in a rehearsal. It goes when the rehearsal ends. */
  play?: true
}
export interface PaperRow {
  id: string
  label: string
  number: string
  fileIds: string[]
  /** Another number for the same thing that came with a backup. Only he knows which one is right. `off`: he has sent it away. */
  was?: { number: string; at: number; off?: true }[]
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

/** The box of the journey this page was opened with. */
export const db = new AawaraDB(bagName(BAG))

/** The second place, or nothing where the browser forbids it. Everything that uses it has to live without it. */
export const second: Storage | null = (() => {
  try {
    return localStorage
  } catch {
    return null
  }
})()
// Asking for a forbidden place throws, anywhere, at any time. A box that forgets everything stands in for it, and promises nothing.
if (!second && typeof window !== 'undefined') {
  const box = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      get length() {
        return box.size
      },
      key: (i: number) => [...box.keys()][i] ?? null,
      getItem: (k: string) => box.get(k) ?? null,
      setItem: (k: string, v: string) => void box.set(k, String(v)),
      removeItem: (k: string) => void box.delete(k),
      clear: () => box.clear(),
    },
  })
}

export type Trouble = 'asleep' | 'nothing' | 'slow'
/** Why the app cannot read its own memory: another window holds an older version, this browser keeps nothing, or it takes long. */
export async function trouble(d: AawaraDB = db): Promise<Trouble> {
  if (waitsForWindow) return 'asleep'
  const open = d.open().then(
    () => 'slow' as const,
    () => 'nothing' as const,
  )
  return Promise.race([open, new Promise<Trouble>((r) => setTimeout(r, 1000, 'slow'))])
}
let waitsForWindow = false
db.on('blocked', () => {
  waitsForWindow = true
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('window-asleep'))
})
db.on('ready', () => {
  waitsForWindow = false
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('window-asleep'))
})
export const otherWindowAsleep = () => waitsForWindow

export async function kvGet<T>(k: string): Promise<T | undefined> {
  return (await db.kv.get(k))?.v as T | undefined
}
export async function kvSet(k: string, v: unknown) {
  await keep(() => db.kv.put({ k, v }))
}
/** An expense or a log he removed is remembered as removed, so an old backup cannot bring it back. */
export const rowSign = (r: object) => JSON.stringify({ ...r, key: 0 })
export function removeRow(table: 'body' | 'money', key: number, d: AawaraDB = db) {
  return keep(
    () =>
      d.transaction('rw', d.table(table), d.kv, async () => {
        const r = await d.table(table).get(key)
        if (!r) return
        await remember(d, [r])
        await d.table(table).delete(key)
      }),
    d,
  )
}
async function remember(d: AawaraDB, rows: object[]) {
  const old = ((await d.kv.get('thrown'))?.v as string[] | undefined) ?? []
  await d.kv.put({ k: 'thrown', v: [...old, ...rows.map(rowSign)].slice(-500) })
}
/** One night is one number. The new one replaces what he said before, in one step, so neither a kill nor a double tap leaves two. */
export function logSleep(hours: number, at: number, sameNight: (r: BodyRow) => boolean, d: AawaraDB = db, play = false) {
  return keep(
    () =>
      d.transaction('rw', d.body, d.kv, async () => {
        const old = (await d.body.where('kind').equals('sleep').toArray()).filter((r) => sameNight(r) && (!play || r.play))
        await remember(
          d,
          old.filter((r) => !r.play),
        )
        await d.body.bulkDelete(old.map((r) => r.key as number))
        await d.body.add({ at, kind: 'sleep', value: hours, ...(play ? { play } : {}) })
      }),
    d,
  )
}
/** Everything written down while he only pretended. A made-up expense would eat his real budget. */
export const endRehearsal = (d: AawaraDB = db) =>
  d.transaction('rw', d.body, d.money, d.checks, async () => {
    await d.body.filter((r) => Boolean(r.play)).delete()
    await d.money.filter((r) => Boolean(r.play)).delete()
    await d.checks.where('id').startsWith('play.').delete()
  })

// ---------- a clock that went back ----------
const SEEN = 'aawara.clock'
const JUMP = 10 * 60_000
/** How far the clock stands behind a moment this phone has already seen. Without signal this is the only way to know. */
export function clockWentBack(at: number): number {
  try {
    const back = Number(second?.getItem(SEEN) ?? 0) - at
    return back > JUMP ? back : 0
  } catch {
    return 0
  }
}
/** `sure`: the time was checked, or he says it is right. Otherwise the mark only moves forward. */
export function noteClock(at: number, sure = false) {
  try {
    if (sure || at > Number(second?.getItem(SEEN) ?? 0)) second?.setItem(SEEN, String(at))
  } catch {
    /* then a wrong clock is only noticed with signal */
  }
}
/** What he took back is remembered too, so an old backup cannot tick it again. */
export function tick(id: string, on: boolean, at = Date.now(), d: AawaraDB = db) {
  return keep(
    () =>
      d.transaction('rw', d.checks, d.kv, async () => {
        if (on) return void (await d.checks.put({ id, at }))
        await d.checks.delete(id)
        const off = ((await d.kv.get('unticked'))?.v as Record<string, number> | undefined) ?? {}
        await d.kv.put({ k: 'unticked', v: { ...off, [id]: at } })
      }),
    d,
  )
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

/** Nothing fits any more, not even after giving up all that can be given up. */
export class NoRoom extends Error {
  constructor() {
    super('The phone is full. This was not kept. Delete a video or two, then tap again.')
  }
}
/** The disk neither writes nor refuses. What he tapped may still land, but nobody can promise it. */
export class TooSlow extends Error {
  constructor() {
    super('The phone is very slow right now. Look again in a minute if this was kept.')
  }
}
/** The file itself is no good. Its message is written for him. */
export class BadFile extends Error {}

/**
 * Every small thing he saves goes through here: a tick, a change of plan, a ticket number, a glass of water.
 * If the phone refuses, the room set aside on day one is given back and it is written once more.
 * So it is kept, or this throws, and then `whyNot` has the words for him.
 */
export async function keep<T>(write: () => PromiseLike<T>, d: AawaraDB = db, patience = 5000): Promise<T> {
  // Inside a larger step that step decides: half of it must never be written a second time.
  if (Dexie.currentTransaction) return write()
  let id: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, no) => {
    id = setTimeout(() => no(new TooSlow()), patience)
  })
  return Promise.race([insist(write, d), late]).finally(() => clearTimeout(id))
}
async function insist<T>(write: () => PromiseLike<T>, d: AawaraDB): Promise<T> {
  try {
    return await write()
  } catch (first) {
    const full = isQuotaError(first)
    const more = await dropBallast(d).catch(() => false)
    // Room that has just been given back is not seen at once: right after a large write was refused, a tiny one is refused too.
    for (const ms of full ? [0, 400, 1200] : more ? [0] : []) {
      if (ms) await new Promise((r) => setTimeout(r, ms))
      try {
        return await write()
      } catch {
        /* still no room */
      }
    }
    throw full ? new NoRoom() : first
  }
}
/** True for everything that means: the phone did not write this down. */
export const notKept = (e: unknown): boolean =>
  e instanceof NoRoom || e instanceof TooSlow || e instanceof Dexie.DexieError || isQuotaError(e)
/** An answer in words he can use. It is shown as it stands. */
export class Said extends Error {}
export const whyNot = (e: unknown): string =>
  e instanceof Said || e instanceof NoRoom || e instanceof TooSlow || e instanceof BadFile
    ? e.message
    : isQuotaError(e)
      ? new NoRoom().message
      : 'This was not kept. Tap again. If it goes on, close the app and open it.'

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
/** Chrome answers "ten gigabytes more than you use", whatever the phone really has. That is no measurement, so it is not passed on. */
const MADE_UP = 10 * 2 ** 30
export async function storageRoom(): Promise<{ usedMB: number; freeMB: number | null } | null> {
  try {
    const e = await navigator.storage.estimate()
    if (!e.quota) return null
    const free = e.quota - (e.usage ?? 0)
    return { usedMB: Math.round((e.usage ?? 0) / 1e6), freeMB: Math.abs(free - MADE_UP) < 1e8 ? null : Math.round(free / 1e6) }
  } catch {
    return null
  }
}
