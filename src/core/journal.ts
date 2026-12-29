import { type AawaraDB, db, dropBallast, type JournalRow, layBallast, newId } from './db'
import { leaveBoat } from './lifeboat'
import type { StateCode } from './types'

/**
 * Losing an entry is the worst bug this site can have, so every keystroke takes two roads:
 *  1. a synchronous copy in localStorage, before the event handler returns (survives a killed tab);
 *  2. IndexedDB, with strict durability, a moment later.
 * On opening, whichever is newer wins, and the text that lost is kept as a revision.
 * The first copy is never cleared. If a full phone throws the database away, the words are still there.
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
  photos?: JournalRow['photos']
  voice?: JournalRow['voice']
  gone?: JournalRow['gone']
}
export type SaveState = 'saved' | 'saving' | 'only-in-memory' | 'words-only' | 'elsewhere'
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

const store = () => (typeof localStorage === 'undefined' ? null : localStorage)

export function writeWal(note: WalNote): boolean {
  const put = () => store()?.setItem(WAL + note.id, JSON.stringify(note))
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

/** Opens a page and folds in anything a killed tab left behind: words, and photos that were still being added. */
export async function openEntry(
  id: string,
  day: number,
  states: StateCode[],
  at: number,
  d = db,
): Promise<{ entry: JournalRow; rescued: boolean }> {
  // If the database will not open, the page still does, from the other copy.
  const saved = await d.journal.get(id).catch(() => undefined)
  const wal = readWal(id)
  let entry = saved ?? blankEntry(id, day, states, at)
  let rescued = false
  if (wal && wal.rev > entry.rev) {
    const differs = wal.text !== entry.text || wal.title !== entry.title
    if (differs && saved) await keepRevision(d, saved, at)
    entry = {
      ...entry,
      text: wal.text,
      title: wal.title,
      photos: wal.photos ?? entry.photos,
      voice: wal.voice ?? entry.voice,
      gone: wal.gone ?? entry.gone,
      rev: wal.rev,
      updatedAt: wal.at,
    }
    await saveEntry(entry, d)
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
    await saveEntry(entry, d)
  }
  return { entry, rescued }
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

/** The fullest text of each page since the last version was kept, so a slow deletion is noticed as well as a sudden one. */
const fullest = new WeakMap<AawaraDB, Map<string, JournalRow>>()

export async function saveEntry(e: JournalRow, d = db): Promise<SaveState> {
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

export class NoRoom extends Error {
  constructor() {
    super('The phone is full.')
  }
}
/** A photo or a ticket only comes in while there is still room to spare for words. */
export async function addFile(blob: Blob, name: string, d = db, page?: string): Promise<string> {
  const id = newId()
  if (!(await layBallast(d))) throw new NoRoom()
  try {
    await d.files.add({
      id,
      name,
      type: blob.type || 'application/octet-stream',
      size: blob.size,
      addedAt: Date.now(),
      ...(page ? { page } : {}),
      blob,
    })
  } catch {
    throw new NoRoom()
  }
  return id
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
