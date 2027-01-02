import type { Table } from 'dexie'
import { inBag } from './bag'
import { type AawaraDB, BadFile, db, dropBallast, type FileRow, type JournalRow, layBallast, NoRoom, newId, second } from './db'
import { leaveBoat } from './lifeboat'
import type { StateCode } from './types'

/**
 * Losing an entry is the worst bug this site can have, so every keystroke takes two roads:
 *  1. a synchronous copy in localStorage, before the event handler returns (survives a killed tab);
 *  2. IndexedDB, with strict durability, a moment later.
 * On opening, whichever is newer wins, and the text that lost is kept as a revision.
 * The first copy is never cleared. If a full phone throws the database away, the words are still there.
 */
const WAL = inBag('aawara.wal.')

export interface WalNote {
  id: string
  text: string
  title: string
  rev: number
  at: number
  day: number
  states: StateCode[]
  photos?: JournalRow['photos']
  voice?: JournalRow['voice']
  gone?: JournalRow['gone']
}
export type SaveState = 'saved' | 'saving' | 'only-in-memory' | 'words-only' | 'slow' | 'elsewhere'
export const noteOf = (e: JournalRow): WalNote => ({
  id: e.id,
  text: e.text,
  title: e.title,
  rev: e.rev,
  at: e.updatedAt,
  day: e.day,
  states: e.states,
  photos: e.photos,
  voice: e.voice,
  gone: e.gone,
})

export function writeWal(note: WalNote): boolean {
  if (!second) return false
  const s = second
  const put = () => s.setItem(WAL + note.id, JSON.stringify(note))
  try {
    put()
    return true
  } catch {
    try {
      leaveBoat()
      put()
      return true
    } catch {
      return false
    }
  }
}
export function readWal(id: string): WalNote | null {
  try {
    const raw = second?.getItem(WAL + id)
    if (!raw) return null
    const n = JSON.parse(raw) as WalNote
    return typeof n.text === 'string' && typeof n.rev === 'number' ? n : null
  } catch {
    return null
  }
}
export function pendingWalIds(): string[] {
  const s = second
  if (!s) return []
  return Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')
    .filter((k) => k.startsWith(WAL))
    .map((k) => k.slice(WAL.length))
}
export function blankEntry(id: string, day: number, states: StateCode[], at: number): JournalRow {
  return {
    id,
    day,
    states,
    text: '',
    title: '',
    mood: null,
    photos: [],
    voice: [],
    rev: 0,
    createdAt: at,
    updatedAt: at,
    publishedAt: null,
  }
}

export async function keepRevision(d: AawaraDB, e: { id: string; rev: number; text: string; title: string }, at: number, cut = true) {
  if (!e.text.trim() && !e.title.trim()) return
  const all = await d.journalRevs.where('entryId').equals(e.id).toArray()
  if (all.some((r) => r.text === e.text && r.title === e.title)) return
  await d.journalRevs.add({ entryId: e.id, rev: e.rev, at, text: e.text, title: e.title, cut })
  // Never more than 60 a page. The ones kept just in case go first, the ones that hold cut words last.
  const extra = all.length + 1 - 60
  if (extra > 0) {
    const old = [...all].sort((a, b) => Number(Boolean(a.cut)) - Number(Boolean(b.cut)) || (a.key ?? 0) - (b.key ?? 0))
    await d.journalRevs.bulkDelete(old.slice(0, extra).map((r) => r.key as number))
  }
}

/** How many letters of `a` are not in `b` any more, if one stretch of it was changed. */
export function lettersLost(a: string, b: string): number {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  let j = 0
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  return a.length - i - j
}

/** A database that is stuck neither works nor fails. After this long he gets the other copy instead of a blank screen. */
const PATIENCE = 3000
const DEAF = Symbol('no answer')
const soon = <T, F>(p: PromiseLike<T>, otherwise: F): Promise<T | F> => {
  let id: ReturnType<typeof setTimeout>
  return Promise.race([p, new Promise<F>((r) => (id = setTimeout(r, PATIENCE, otherwise)))]).finally(() => clearTimeout(id))
}
const fromWal = (e: JournalRow, w: WalNote): JournalRow => ({
  ...e,
  text: w.text,
  title: w.title,
  photos: w.photos ?? e.photos,
  voice: w.voice ?? e.voice,
  gone: w.gone ?? e.gone,
  rev: w.rev,
  updatedAt: w.at,
})

/** The page after a change. Its stamp never goes back, whatever the clock of the phone does, so the newest words stay the newest. */
export const later = (e: JournalRow, patch: Partial<JournalRow>, at = Date.now()): JournalRow => ({
  ...e,
  ...patch,
  rev: e.rev + 1,
  updatedAt: Math.max(at, e.updatedAt + 1),
})

/** Opens a page and folds in anything a killed tab left behind: words, and photos that were still being added. */
export async function openEntry(
  id: string,
  day: number,
  states: StateCode[],
  at: number,
  d = db,
): Promise<{ entry: JournalRow; rescued: boolean; state: SaveState }> {
  // If the database will not open, or does not answer, the page still does, from the other copy.
  const saved = await soon(
    d.journal.get(id).catch(() => undefined),
    DEAF,
  )
  const wal = readWal(id)
  if (saved === DEAF)
    return { entry: wal ? fromWal(blankEntry(id, day, states, at), wal) : blankEntry(id, day, states, at), rescued: false, state: 'slow' }
  let entry = saved ?? blankEntry(id, day, states, at)
  let rescued = false
  let state: SaveState = 'saved'
  if (wal && wal.rev > entry.rev) {
    const differs = wal.text !== entry.text || wal.title !== entry.title
    // On a full phone the older words cannot be put aside. The page has to open all the same, and they stay in the database.
    let aside = true
    if (differs && saved)
      aside = await keepRevision(d, saved, at).then(
        () => true,
        () => false,
      )
    entry = fromWal(entry, wal)
    state = aside ? await saveEntry(entry, d) : 'words-only'
    rescued = differs
  }
  const known = new Set([...entry.photos, ...entry.voice, ...(entry.gone ?? [])].map((f) => f.fileId))
  const strays = (
    await d.files
      .where('page')
      .equals(id)
      .toArray()
      .catch(() => [])
  ).filter((f) => !known.has(f.id))
  if (strays.length) {
    strays.sort((a, b) => a.addedAt - b.addedAt)
    entry = {
      ...entry,
      photos: [...entry.photos, ...strays.filter((f) => !f.type.startsWith('audio/')).map((f) => ({ fileId: f.id, caption: '' }))],
      voice: [...entry.voice, ...strays.filter((f) => f.type.startsWith('audio/')).map((f) => ({ fileId: f.id, seconds: 0 }))],
      rev: entry.rev + 1,
    }
    state = await saveEntry(entry, d)
  }
  return { entry, rescued, state }
}

/** Every page that only exists in the emergency copy gets a row, even if nobody opens that day again. */
export async function rescueAll(d = db): Promise<number> {
  let n = 0
  for (const id of pendingWalIds()) {
    const w = readWal(id)
    const have = w && (await d.journal.get(id).catch(() => undefined))
    if (w && (have?.rev ?? 0) < w.rev && (await openEntry(id, w.day, w.states, w.at, d)).rescued) n++
  }
  return n
}

/** The other way round: every page whose second copy is missing or older gets one. The browser may have cleared it, or a backup came in. */
export async function copyPages(d = db) {
  for (const e of await d.journal.toArray()) {
    if ((readWal(e.id)?.rev ?? -1) >= e.rev) continue
    try {
      second?.setItem(WAL + e.id, JSON.stringify(noteOf(e)))
    } catch {
      return
    }
  }
}
/** The pages as they really are: on a full phone the newest words are only in the second copy, and a backup must have them. */
export function withCopies(rows: JournalRow[]): JournalRow[] {
  const all = new Map(rows.map((r) => [r.id, r]))
  for (const id of pendingWalIds()) {
    const w = readWal(id)
    const row = all.get(id)
    if (!w || w.rev <= (row?.rev ?? -1)) continue
    const { at, ...words } = w
    const base = row ?? blankEntry(id, w.day, w.states, at)
    all.set(id, { ...base, ...words, photos: w.photos ?? base.photos, voice: w.voice ?? base.voice, updatedAt: at })
  }
  return [...all.values()]
}
/** All his pages, from wherever they can still be read. */
export async function allPages(d = db): Promise<Pick<JournalRow, 'id' | 'title' | 'text' | 'photos' | 'voice'>[]> {
  const rows = await soon(
    d.journal.toArray().catch(() => []),
    [],
  )
  const all = new Map(rows.map((r) => [r.id, r as WalNote | JournalRow]))
  for (const id of pendingWalIds()) {
    const w = readWal(id)
    if (w && w.rev > (all.get(id)?.rev ?? -1)) all.set(id, w)
  }
  return [...all.values()]
    .map((e) => ({ id: e.id, title: e.title, text: e.text, photos: e.photos ?? [], voice: e.voice ?? [] }))
    .filter((e) => e.text || e.title || e.photos.length || e.voice.length)
    .sort((a, b) => (a.id < b.id ? -1 : 1))
}

/** The fullest text of each page since the last version was kept, so a slow deletion is noticed as well as a sudden one. */
const fullest = new WeakMap<AawaraDB, Map<string, JournalRow>>()

/** Says where the words are now. If the disk is stuck, the write goes on behind this and lands when it can. */
export async function saveEntry(e: JournalRow, d = db): Promise<SaveState> {
  const s = await soon(toDisk(e, d), DEAF)
  return s !== DEAF ? s : readWal(e.id)?.rev === e.rev ? 'slow' : 'only-in-memory'
}
async function toDisk(e: JournalRow, d: AawaraDB): Promise<SaveState> {
  const peaks = fullest.get(d) ?? new Map<string, JournalRow>()
  fullest.set(d, peaks)
  const write = () =>
    d.transaction('rw', d.journal, d.journalRevs, async (): Promise<SaveState> => {
      const prev = await d.journal.get(e.id)
      if (prev && (prev.rev > e.rev || (prev.rev === e.rev && prev.updatedAt > e.updatedAt && prev.text !== e.text))) {
        // Another window wrote something newer. Its text stays, this one is kept beside it, and every photo of both.
        await keepRevision(d, e, Date.now())
        const has = new Set([...prev.photos, ...prev.voice, ...(prev.gone ?? [])].map((f) => f.fileId))
        const photos = e.photos.filter((p) => !has.has(p.fileId))
        const voice = e.voice.filter((p) => !has.has(p.fileId))
        if (photos.length || voice.length)
          await d.journal.put({ ...prev, photos: [...prev.photos, ...photos], voice: [...prev.voice, ...voice], rev: prev.rev + 1 })
        return prev.text === e.text && prev.title === e.title ? 'saved' : 'elsewhere'
      }
      const peak = peaks.get(e.id) ?? prev
      // Losing words by accident happens in a moment: one paste, one long press. Keep what was there.
      if (peak && (lettersLost(peak.text, e.text) >= 12 || lettersLost(peak.title, e.title) >= 12)) {
        await keepRevision(d, peak, Date.now())
        peaks.set(e.id, e)
      } else {
        if (e.rev % 40 === 0) await keepRevision(d, e, Date.now(), false)
        if (!peak || e.text.length >= peak.text.length) peaks.set(e.id, e)
      }
      await d.journal.put(e)
      return 'saved'
    })
  try {
    return await write()
  } catch {
    if (await dropBallast(d).catch(() => false)) {
      try {
        const s = await write()
        return s === 'saved' ? 'words-only' : s
      } catch {
        /* fall through to the emergency copy */
      }
    }
    return readWal(e.id)?.rev === e.rev ? 'words-only' : 'only-in-memory'
  }
}

export { NoRoom } from './db'

/** What has to be written together with a file, so that the file can be found again: the ticket or the paper it belongs to. */
export interface Along {
  in: Table[]
  do: (id: string) => Promise<unknown>
}
const nap = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** The scenery of the world can be fetched again any day. A ticket cannot. */
const giveUpWorld = async () => {
  try {
    if (typeof caches === 'undefined' || !(await caches.has('world'))) return false
    const w = await caches.open('world')
    const all = await w.keys()
    // One by one: a cache thrown away whole keeps its room for as long as anyone still holds it.
    for (const r of all) await w.delete(r)
    return all.length > 0
  } catch {
    return false
  }
}
/** A photo or a ticket only comes in while there is still room to spare for words. */
export async function addFile(file: Blob, name: string, d = db, page?: string, along?: Along): Promise<string> {
  // A file from Drive or a cloud gallery is only a promise until its bytes are here.
  const bytes = await file.arrayBuffer().catch(() => null)
  if (!bytes) throw new BadFile('This file could not be read. If it lives in Drive, download it first, then add it.')
  if (!bytes.byteLength) throw new BadFile('This file is empty. Nothing was added.')
  const type = file.type || 'application/octet-stream'
  const row: FileRow = {
    id: newId(),
    name,
    type,
    size: bytes.byteLength,
    addedAt: Date.now(),
    ...(page ? { page } : {}),
    blob: new Blob([bytes], { type }),
  }
  const put = async () => {
    if (!(await layBallast(d))) return false
    try {
      await d.transaction('rw', [d.files, ...(along?.in ?? [])], async () => {
        await d.files.add(row)
        await along?.do(row.id)
      })
      return true
    } catch {
      return false
    }
  }
  if (await put()) return row.id
  // The browser takes about ten seconds to notice the room it just got back.
  if (await giveUpWorld())
    for (let i = 0; i < 8; i++) {
      await nap(1500)
      if (await put()) return row.id
    }
  throw new NoRoom()
}
/**
 * What is odd about a file he wants to depend on. A booking site that has logged him out sends its login page under the name
 * ticket.pdf, and some phones keep photos in a format the browser cannot show.
 */
export async function oddFile(f: Blob, name = ''): Promise<string | null> {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(name)) {
    const head = await f
      .slice(0, 1024)
      .text()
      .catch(() => '')
    return head.includes('%PDF') ? null : 'Kept, but this is not a real PDF. Open it here, and download the ticket again if it is wrong.'
  }
  if (!f.type.startsWith('image/') || typeof createImageBitmap === 'undefined') return null
  try {
    ;(await createImageBitmap(f, { resizeWidth: 32 })).close()
    return null
  } catch {
    return 'Kept, but this phone cannot show this picture. Take a screenshot of it and add that too.'
  }
}

export const revisions = (id: string, d = db) => d.journalRevs.where('entryId').equals(id).reverse().sortBy('rev')

/**
 * One window writes a page at a time, and the last one opened wins. Every letter is in the shared copy before the next is typed,
 * so the page can change hands without asking the other window, which may be asleep.
 */
export function holdPage(id: string, onLost: () => void): () => void {
  if (typeof navigator === 'undefined' || !navigator.locks) return () => {}
  let letGo = () => {}
  let closed = false
  navigator.locks
    .request(`page-${id}`, { steal: true }, () => (closed ? undefined : new Promise<void>((r) => (letGo = r))))
    .catch(() => {
      if (!closed) onLost()
    })
  return () => {
    closed = true
    letGo()
  }
}
