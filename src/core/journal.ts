import { type AawaraDB, db, dropBallast, isQuotaError, type JournalRow, newId } from './db'
import type { StateCode } from './types'

/**
 * Losing an entry is the worst bug this site can have, so every keystroke takes two roads:
 *  1. a synchronous copy in localStorage, before the event handler returns (survives a killed tab);
 *  2. IndexedDB, with strict durability, a moment later.
 * On opening, whichever is newer wins, and the text that lost is kept as a revision.
 */
const WAL = 'aawara.wal.'

export interface WalNote {
  id: string
  text: string
  title: string
  rev: number
  at: number
  day: number
  states: StateCode[]
}
export type SaveState = 'saved' | 'saving' | 'only-in-memory' | 'words-only'

const store = () => (typeof localStorage === 'undefined' ? null : localStorage)

export function writeWal(note: WalNote): boolean {
  try {
    store()?.setItem(WAL + note.id, JSON.stringify(note))
    return true
  } catch {
    return false
  }
}
export function readWal(id: string): WalNote | null {
  try {
    const raw = store()?.getItem(WAL + id)
    if (!raw) return null
    const n = JSON.parse(raw) as WalNote
    return typeof n.text === 'string' && typeof n.rev === 'number' ? n : null
  } catch {
    return null
  }
}
export function pendingWalIds(): string[] {
  const s = store()
  if (!s) return []
  return Array.from({ length: s.length }, (_, i) => s.key(i) ?? '')
    .filter((k) => k.startsWith(WAL))
    .map((k) => k.slice(WAL.length))
}
function clearWal(id: string, upToRev: number) {
  const n = readWal(id)
  if (n && n.rev <= upToRev) store()?.removeItem(WAL + id)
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

async function keepRevision(d: AawaraDB, e: { id: string; rev: number; text: string; title: string }, at: number) {
  if (!e.text.trim() && !e.title.trim()) return
  await d.journalRevs.add({ entryId: e.id, rev: e.rev, at, text: e.text, title: e.title })
  const keys = await d.journalRevs.where('entryId').equals(e.id).primaryKeys()
  if (keys.length > 60) await d.journalRevs.bulkDelete(keys.slice(0, keys.length - 60) as number[])
}

/** Opens a page and folds in anything a killed tab left behind. */
export async function openEntry(
  id: string,
  day: number,
  states: StateCode[],
  at: number,
  d = db,
): Promise<{ entry: JournalRow; rescued: boolean }> {
  const saved = await d.journal.get(id)
  const wal = readWal(id)
  let entry = saved ?? blankEntry(id, day, states, at)
  let rescued = false
  if (wal && wal.rev > entry.rev) {
    const differs = wal.text !== entry.text || wal.title !== entry.title
    if (differs && saved) await keepRevision(d, saved, at)
    entry = { ...entry, text: wal.text, title: wal.title, rev: wal.rev, updatedAt: wal.at }
    await saveEntry(entry, d)
    rescued = differs
  }
  return { entry, rescued }
}

/** Every page that only exists in the emergency copy gets a row, even if nobody opens that day again. */
export async function rescueAll(d = db): Promise<number> {
  let n = 0
  for (const id of pendingWalIds()) {
    const w = readWal(id)
    if (w && (await openEntry(id, w.day, w.states, w.at, d)).rescued) n++
  }
  return n
}

export async function saveEntry(e: JournalRow, d = db): Promise<SaveState> {
  const write = () =>
    d.transaction('rw', d.journal, d.journalRevs, async () => {
      const prev = await d.journal.get(e.id)
      if (prev && prev.rev > e.rev) {
        // Another tab wrote something newer. Keep both.
        await keepRevision(d, e, Date.now())
        return
      }
      // A big deletion is the moment people lose work by accident: keep what was there.
      if (prev && prev.text.length - e.text.length > 40) await keepRevision(d, prev, Date.now())
      else if (prev && e.rev - prev.rev >= 0 && e.rev % 40 === 0) await keepRevision(d, e, Date.now())
      await d.journal.put(e)
    })
  try {
    await write()
    clearWal(e.id, e.rev)
    return 'saved'
  } catch (err) {
    if (isQuotaError(err) && (await dropBallast().catch(() => false))) {
      try {
        await write()
        clearWal(e.id, e.rev)
        return 'words-only'
      } catch {
        /* fall through to the emergency copy */
      }
    }
    return readWal(e.id)?.rev === e.rev ? 'words-only' : 'only-in-memory'
  }
}

export async function addFile(blob: Blob, name: string, d = db): Promise<string> {
  const id = newId()
  await d.files.add({ id, name, type: blob.type || 'application/octet-stream', size: blob.size, addedAt: Date.now(), blob })
  return id
}

export const revisions = (id: string, d = db) => d.journalRevs.where('entryId').equals(id).reverse().sortBy('rev')
