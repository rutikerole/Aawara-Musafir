import Dexie from 'dexie'
import { alone } from './alone'
import { BAG, bagName, inBag } from './bag'
import { type Carried, carry, type Saved } from './carry'
import { addDays, daysBetween } from './clock'
import { fromB64u, keyFromCode, randomBytes, seal, sha256, text, toB64u, unseal, utf8 } from './crypto'
import {
  AawaraDB,
  db,
  type FileRow,
  type JournalRow,
  type KV,
  keep,
  NoRoom,
  newId,
  notKept,
  type PaperRow,
  rowSign,
  second,
  type TicketRow,
} from './db'
import { blankEntry, type WalNote } from './journal'
import { checkPack, rehearse, savePack } from './pack'
import type { PlanOp } from './planner'
import { type JourneyDay, type JourneyRow, type JourneyStop, shelf } from './shelf'
import { mergeTickets, type TicketFor, ticketId } from './tickets'
import { STATE_CODES, type TripPack } from './types'

/**
 * Backup file: "AAWARA1\n" + 4-byte length + JSON manifest + the files one after another.
 * Every section carries a checksum, so a cut-off or damaged backup can still give back whatever is whole,
 * and nothing on the phone is touched until the file has been checked.
 *
 * Every backup holds the big trip and all journeys of his own, wherever it is made. The journeys stand in a field that the older
 * app does not know and passes over, so it can still bring the big trip back from a new file.
 */
const MAGIC = 'AAWARA1\n'
const TABLES = ['journal', 'journalRevs', 'tickets', 'body', 'money', 'papers', 'checks', 'kv'] as const
type TableName = (typeof TABLES)[number]
type Rows = Record<TableName, unknown[]>
/** Things that belong to one phone, or that must never sit in a file someone else might open. */
const SKIP_KV = new Set(['ballast', 'syncPhrase', 'syncSeen', 'syncAt', 'packBefore', 'packNews'])

interface Section {
  sha: string
  offset: number
  size: number
}
interface Part {
  tables: Record<TableName, Section>
  files: (Omit<FileRow, 'blob'> & Section)[]
  counts: { pages: number; files: number; tickets: number }
  /** Photos and voice notes left out of a small copy. */
  without?: number
}
interface Manifest extends Part {
  v: 1
  at: number
  locked: { salt: string } | null
  own?: OwnPart[]
}
/** A journey of his own: its plan from the shelf, and its box. One that was never opened has no box yet, and so no tables. */
interface OwnPart extends Omit<Part, 'tables'> {
  id: string
  /** The plan, twice. Without it nobody can find the tickets and pages that hang on it. */
  row: Section
  again: Section
  tables: Partial<Part['tables']>
}

export interface Packed {
  file: Blob
  /** Names of files this phone can no longer read. They are not in the backup, and he has to know. */
  lost: string[]
  /** What is missing besides files, in words: a box that does not open any more. */
  missing: string[]
}
/** The box of the big trip. On a page of a journey of his own another one is open, and the backup needs both. */
export const big = BAG ? new AawaraDB() : db
/** The box that is open belongs to the page and stays open. Any other is opened for one step and closed again. */
async function within<T>(bag: string, work: (d: AawaraDB) => Promise<T>): Promise<T> {
  if (bag === BAG) return work(db)
  const d = new AawaraDB(bagName(bag))
  try {
    return await work(d)
  } finally {
    d.close()
  }
}
/** To ask for a box by opening it would make one. */
const hasBox = (bag: string): Promise<boolean> => Promise.resolve(Dexie.exists(bagName(bag)))

export interface Inside {
  trip: boolean
  own: number
  pages: number
  files: number
  tickets: number
}
/** What a backup made now would hold. It is counted, not read. */
export async function holds(): Promise<Inside> {
  const sum: Inside = { trip: (await big.kv.where('k').equals('pack').count()) > 0, own: 0, pages: 0, files: 0, tickets: 0 }
  const add = async (d: AawaraDB) => {
    sum.pages += await d.journal.count()
    sum.files += await d.files.count()
    sum.tickets += await d.tickets.count()
  }
  await add(big)
  for (const id of await shelf.journeys.toCollection().primaryKeys()) {
    sum.own++
    if (await hasBox(id)) await within(id, add)
  }
  return sum
}

// ---------- the second place, box by box ----------
/** The page that is open knows the keys of its own box only. */
const keysIn = (bag: string, key: string): [name: string, key: string][] => {
  const k = bag ? `own.${bag}.${key}` : key
  const all = Array.from({ length: second?.length ?? 0 }, (_, i) => second?.key(i) ?? '')
  return all.filter((x) => x.startsWith(k)).map((x) => [x.slice(k.length), x])
}
const readIn = (key: string): unknown => {
  try {
    return JSON.parse(second?.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
/** The page with its newest words. On a full phone, or after the app was killed, those are only in the second place. */
function newest(id: string, row: JournalRow | undefined, note: unknown): JournalRow | undefined {
  const w = note as WalNote | null
  if (typeof w?.text !== 'string' || typeof w.rev !== 'number' || w.rev <= (row?.rev ?? -1)) return row
  const { at, ...words } = w
  const base = row ?? blankEntry(id, w.day, w.states, at)
  return { ...base, ...words, photos: w.photos ?? base.photos, voice: w.voice ?? base.voice, updatedAt: at }
}
function pagesIn(bag: string, rows: JournalRow[]): JournalRow[] {
  const all = new Map(rows.map((r) => [r.id, r]))
  for (const [id, key] of keysIn(bag, 'aawara.wal.')) {
    const e = newest(id, all.get(id), readIn(key))
    if (e) all.set(id, e)
  }
  return [...all.values()]
}
/** Tickets and papers with what he typed and the full phone has not taken yet. */
function typedIn(bag: string, tickets: TicketRow[], papers: PaperRow[]) {
  const t = new Map(tickets.map((x) => [x.id, x]))
  const p = new Map(papers.map((x) => [x.label, x]))
  for (const [, key] of keysIn(bag, 'aawara.typed.')) {
    const w = readIn(key) as { kind: string; of: TicketFor; field: string; label: string; value: string; at: number } | null
    if (typeof w?.value !== 'string') continue
    if (w.kind === 'ticket' && w.of) {
      const id = ticketId(w.of.legId, w.of.option)
      const was = t.get(id) ?? { id, ...w.of, status: 'to-book' as const, pnr: '', note: '', costInr: null, files: [], updatedAt: 0 }
      t.set(id, { ...was, [w.field]: w.value, updatedAt: Math.max(w.at, was.updatedAt + 1) })
    } else if (w.kind === 'paper') {
      const was = p.get(w.label) ?? { id: newId(), label: w.label, number: '', fileIds: [], updatedAt: 0 }
      p.set(w.label, { ...was, number: w.value, updatedAt: Math.max(w.at, was.updatedAt + 1) })
    }
  }
  return { tickets: [...t.values()], papers: [...p.values()] }
}

/** One look at everything in a box, so a ticket saved in the middle is whole or not there. */
async function look(d: AawaraDB, bag: string): Promise<Rows> {
  const rows = (await d.transaction(
    'r',
    TABLES.map((t) => d.table(t)),
    async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await d.table(t).toArray()] as const))),
  )) as Rows
  rows.journal = pagesIn(bag, rows.journal as JournalRow[])
  Object.assign(rows, typedIn(bag, rows.tickets as TicketRow[], rows.papers as PaperRow[]))
  rows.kv = (rows.kv as KV[]).filter((r) => !SKIP_KV.has(r.k))
  // What he only wrote down in a rehearsal never happened.
  rows.checks = (rows.checks as { id: string }[]).filter((r) => !r.id.startsWith('play.'))
  for (const t of ['body', 'money'] as const) rows[t] = (rows[t] as { play?: true }[]).filter((r) => !r.play)
  return rows
}

export const makeBackup = async (code: string | null, d: AawaraDB = big): Promise<Blob> => (await packBackup(code, d)).file

/** `small`: every word, ticket and paper, but no photos and no voice. It goes through on a bad line. */
export async function packBackup(code: string | null, d: AawaraDB = big, small = false): Promise<Packed> {
  const salt = randomBytes(16)
  const key = code ? await keyFromCode(code, salt) : null
  const wrap = async (b: Uint8Array<ArrayBuffer>) => (key ? seal(key, b) : b)
  const parts: BlobPart[] = []
  let offset = 0
  const put = async (raw: Uint8Array<ArrayBuffer>): Promise<Section> => {
    const b = await wrap(raw)
    const s = { sha: await sha256(b), offset, size: b.byteLength }
    offset += b.byteLength
    // The browser moves a blob out of the memory of this page. One file at a time is all that is ever held here.
    parts.push(new Blob([b]))
    return s
  }
  const lost: string[] = []
  const missing: string[] = []
  const putWords = async (d: AawaraDB, bag: string) => {
    const rows = await look(d, bag)
    const tables = {} as Part['tables']
    for (const t of TABLES) tables[t] = await put(utf8(JSON.stringify(rows[t])))
    /** The files that prove something. A small copy has these and no others. */
    const papers = new Set([
      ...(rows.tickets as TicketRow[]).flatMap((t) => [...t.files, ...(t.gone ?? [])]),
      ...(rows.papers as PaperRow[]).flatMap((p) => p.fileIds),
      ...Object.values(((rows.kv as KV[]).find((r) => r.k === 'beds')?.v ?? {}) as Record<string, { file?: string }>).flatMap(
        (b) => b?.file ?? [],
      ),
    ])
    return { tables, papers, pages: rows.journal.length, tickets: rows.tickets.length }
  }
  const putFiles = async (d: AawaraDB, papers: ReadonlySet<string>): Promise<Pick<Part, 'files' | 'without'>> => {
    const files: Part['files'] = []
    let without = 0
    for (const id of (await d.files.toCollection().primaryKeys()) as string[]) {
      if (small && !papers.has(id)) {
        without++
        continue
      }
      let name = id
      try {
        const f = await d.files.get(id)
        if (!f) continue
        name = f.name || id
        const { blob, ...meta } = f
        files.push({ ...meta, ...(await put(new Uint8Array(await blob.arrayBuffer()))) })
      } catch {
        // One bad spot in the memory of the phone must not cost him all the rest.
        lost.push(name)
      }
    }
    return { files: key ? files.map((f) => ({ ...f, name: '' })) : files, ...(without ? { without } : {}) }
  }

  // The words of every journey come before the first photo, so a file that broke off on its way still has all of them.
  const trip = await putWords(d, '')
  const own: OwnPart[] = []
  const papers = new Map<string, ReadonlySet<string>>()
  const journeys = await shelf.journeys.toArray().catch((): JourneyRow[] => {
    missing.push('your own journeys')
    return []
  })
  for (const j of journeys) {
    const plan = utf8(JSON.stringify(j))
    const row = await put(plan)
    const box = await hasBox(j.id)
      .then((has) => (has ? within(j.id, (b) => putWords(b, j.id)) : null))
      .catch(() => {
        missing.push(`tickets, money and pages of ${j.title}`)
        return null
      })
    if (box) papers.set(j.id, box.papers)
    own.push({
      id: j.id,
      row,
      again: await put(plan),
      tables: box?.tables ?? {},
      files: [],
      counts: { pages: box?.pages ?? 0, files: 0, tickets: box?.tickets ?? 0 },
    })
  }
  const photos = await putFiles(d, trip.papers)
  for (const o of own) {
    const has = papers.get(o.id)
    if (!has) continue
    const f = await within(o.id, (b) => putFiles(b, has)).catch(() => {
      missing.push(`photos and files of ${journeys.find((j) => j.id === o.id)?.title}`)
      return { files: [] }
    })
    Object.assign(o, f)
    o.counts.files = o.files.length
  }
  const manifest: Manifest = {
    v: 1,
    at: Date.now(),
    locked: key ? { salt: toB64u(salt) } : null,
    tables: trip.tables,
    ...photos,
    counts: { pages: trip.pages, files: photos.files.length, tickets: trip.tickets },
    ...(own.length ? { own } : {}),
  }
  const m = utf8(JSON.stringify(manifest))
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, m.byteLength)
  return { file: new Blob([MAGIC, len, m, ...parts], { type: 'application/octet-stream' }), lost, missing }
}

export interface BackupCheck {
  ok: boolean
  locked: boolean
  madeAt: number
  counts: Manifest['counts']
  damaged: string[]
  fatal: string | null
  /** This many photos and voice notes were left out on purpose. */
  without?: number
  /** The plan of the big trip is in it. */
  trip?: boolean
  /** This many journeys of his own are in it. */
  own?: number
}
interface Box {
  rows: Partial<Rows>
  /** Read again, one at a time, when they are written. A trip full of photos never sits in memory whole. */
  files: { id: string; read: () => Promise<FileRow | null> }[]
}
export interface Opened extends Box {
  check: BackupCheck
  /** Something in the part of the big trip is damaged. */
  hurt?: boolean
  own?: OwnBox[]
}
interface OwnBox extends Box {
  id: string
  title: string
  /** Null when it is damaged. Then the plan on this phone is the one that counts. */
  plan: JourneyRow | null
}

const NAMES: Record<TableName, string> = {
  journal: 'journal',
  journalRevs: 'older versions of pages',
  tickets: 'tickets',
  body: 'body log',
  money: 'money',
  papers: 'papers',
  checks: 'checklists',
  kv: 'plan and settings',
}
const nothing = { pages: 0, files: 0, tickets: 0 }
const total = (all: Part['counts'][]): Part['counts'] => ({
  pages: all.reduce((n, c) => n + (c?.pages ?? 0), 0),
  files: all.reduce((n, c) => n + (c?.files ?? 0), 0),
  tickets: all.reduce((n, c) => n + (c?.tickets ?? 0), 0),
})
const dead = (fatal: string, locked = false): Opened => ({
  check: { ok: false, locked, madeAt: 0, counts: nothing, damaged: [], fatal },
  rows: {},
  files: [],
})

/** The table of contents of 28 full days is far smaller than this. A damaged length must not pull the whole file into memory. */
const MAX_HEAD = 32_000_000
export async function openBackup(file: Blob, code: string | null): Promise<Opened> {
  if (!file.size) return dead('This file is empty. The copy broke off on its way. Send it again, or try another one.')
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (head.length < 12 || text(head.slice(0, 8)) !== MAGIC) return dead('This file is not an Aawara backup.')
  const mLen = new DataView(head.buffer).getUint32(8)
  let m: Manifest
  try {
    if (mLen > MAX_HEAD) throw new Error('length')
    m = JSON.parse(await file.slice(12, 12 + mLen).text())
    if (typeof m.v === 'number' && m.v > 1)
      return dead('A newer version of this app made this backup. Go online once, let the newer version in, then try again.')
    if (m.v !== 1 || !m.tables || !Array.isArray(m.files)) throw new Error('shape')
  } catch {
    return dead('The start of this backup is damaged, so it cannot be read. Try an older backup.')
  }
  if (m.locked && !code)
    return {
      ...dead('This backup is locked. Type your recovery code.', true),
      check: {
        ok: false,
        locked: true,
        madeAt: m.at,
        counts: m.counts,
        damaged: [],
        fatal: 'This backup is locked. Type your recovery code.',
      },
    }
  const key = m.locked && code ? await keyFromCode(code, fromB64u(m.locked.salt)) : null
  const base = 12 + mLen
  let wrongKey = false
  const take = async (s: Section): Promise<Uint8Array<ArrayBuffer> | null> => {
    const b = new Uint8Array(
      await file
        .slice(base + s.offset, base + s.offset + s.size)
        .arrayBuffer()
        .catch(() => new ArrayBuffer(0)),
    )
    if (b.byteLength !== s.size || (await sha256(b)) !== s.sha) return null
    if (!key) return b
    try {
      return await unseal(key, b)
    } catch {
      wrongKey = true
      return null
    }
  }
  const damaged: string[] = []
  const readRows = async (tables: Partial<Part['tables']>, of: string): Promise<Partial<Rows>> => {
    const rows: Partial<Rows> = {}
    for (const t of TABLES) {
      const s = tables[t]
      // An older version did not have this table yet. That is no damage.
      if (!s) continue
      const b = await take(s)
      if (wrongKey) break
      try {
        if (!b) throw new Error('damaged')
        const r = JSON.parse(text(b))
        if (!Array.isArray(r)) throw new Error('shape')
        rows[t] = r
      } catch {
        damaged.push(NAMES[t] + of)
      }
    }
    return rows
  }
  const readFiles = async (all: Part['files'], of: string): Promise<Box['files']> => {
    const files: Box['files'] = []
    for (const f of all) {
      const read = async (): Promise<FileRow | null> => {
        const b = await take(f)
        return (
          b && {
            id: f.id,
            name: f.name,
            type: f.type,
            size: f.size,
            addedAt: f.addedAt,
            ...(f.page ? { page: f.page } : {}),
            blob: new Blob([b], { type: f.type }),
          }
        )
      }
      if (await read()) files.push({ id: f.id, read })
    }
    if (files.length < all.length) damaged.push(`${all.length - files.length} of ${all.length} photos and files${of}`)
    return files
  }
  const rows = await readRows(m.tables, '')
  if (wrongKey) return { ...dead('That code does not open this backup. Check for mixed-up letters.', true) }
  const files = await readFiles(m.files, '')
  const hurt = damaged.length > 0
  const parts = list(m.own) as OwnPart[]
  const own: OwnBox[] = []
  for (const p of parts) {
    const whole = p && typeof p === 'object' && /^[\w-]{6,}$/.test(p.id) && p.tables && Array.isArray(p.files)
    const readPlan = async (s: Section) => {
      const b = s && (await take(s))
      return b ? journeyIn(text(b), p.id) : null
    }
    const plan = whole ? ((await readPlan(p.row)) ?? (await readPlan(p.again))) : null
    const here = plan || !whole ? undefined : await shelf.journeys.get(p.id).catch(() => undefined)
    if (!whole || !(plan ?? here)) {
      damaged.push('one of your own journeys')
      continue
    }
    const title = (plan ?? here)?.title || 'one of your own journeys'
    if (!plan) damaged.push(`the plan of ${title}`)
    own.push({ id: p.id, title, plan, rows: await readRows(p.tables, ` of ${title}`), files: await readFiles(p.files, ` of ${title}`) })
  }
  const without = [m, ...parts].reduce((n, p) => n + (Number(p?.without) || 0), 0)
  return {
    check: {
      ok: damaged.length === 0,
      locked: Boolean(m.locked),
      madeAt: m.at,
      counts: total([m, ...parts].map((p) => p?.counts)),
      damaged,
      fatal: null,
      trip: list(rows.kv).some((r) => (r as KV | null)?.k === 'pack'),
      ...(without ? { without } : {}),
      ...(parts.length ? { own: parts.length } : {}),
    },
    rows,
    files,
    hurt,
    ...(own.length ? { own } : {}),
  }
}
/** A plan with a hole in it would break every page that shows it, and the list of all journeys with them. */
function journeyIn(json: string, id: string): JourneyRow | null {
  try {
    const j = JSON.parse(json) as JourneyRow
    const good = (s: JourneyStop) => typeof s.town === 'string' && STATE_CODES.includes(s.code)
    if (j.id !== id || !j.days.length || !j.days.every((d) => DATE.test(d.date) && d.stops.length > 0 && d.stops.every(good))) return null
    return {
      ...j,
      title: String(j.title ?? ''),
      from: String(j.from ?? ''),
      days: j.days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, see: list(s.see) as JourneyStop['see'] })) })),
      createdAt: Number(j.createdAt) || 0,
      updatedAt: Number(j.updatedAt) || 0,
    }
  } catch {
    return null
  }
}
const DATE = /^\d{4}-\d{2}-\d{2}$/

export interface RestoreResult {
  pages: number
  files: number
  keptNewer: number
  /** Photos and files that found no room, or that could not be read again. Bringing the same backup back goes on from there. */
  left?: number
  /** The trip file in the backup does not open here. Everything of his own came in. */
  noPlan?: boolean
  tickets: number
  /** Things in the backup that he has taken away on this phone. They stay away. */
  away?: number
  /** Journeys of his own that were in the backup and are on this phone now. */
  own?: number
}
type Made = Record<string, unknown> & { id: string; updatedAt: number }
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
/** Rows a newer, an older or a half broken app may have written. One bad row must never keep the others out. */
const named = (x: unknown[] | undefined) =>
  list(x).flatMap((r) => (r && typeof r === 'object' && typeof (r as Made).id === 'string' && (r as Made).id ? [r as Made] : []))
const wholeRows = (rows: Partial<Rows>) => ({
  journal: named(rows.journal).map((e) => ({
    ...blankEntry(e.id, 0, [], 0),
    ...e,
    text: String(e.text ?? ''),
    title: String(e.title ?? ''),
    photos: list(e.photos),
    voice: list(e.voice),
    rev: Number(e.rev) || 0,
    updatedAt: Number(e.updatedAt) || 0,
  })) as JournalRow[],
  tickets: named(rows.tickets).map((t) => ({
    ...t,
    pnr: String(t.pnr ?? ''),
    note: String(t.note ?? ''),
    files: list(t.files),
    updatedAt: Number(t.updatedAt) || 0,
  })) as unknown as TicketRow[],
  papers: named(rows.papers).map((p) => ({
    ...p,
    label: String(p.label ?? ''),
    number: String(p.number ?? ''),
    fileIds: list(p.fileIds),
    updatedAt: Number(p.updatedAt) || 0,
  })) as unknown as PaperRow[],
  checks: named(rows.checks).map((c) => ({ id: c.id, at: Number(c.at) || 0 })),
  body: list(rows.body).filter((r) => r && typeof r === 'object') as { key?: number }[],
  money: list(rows.money).filter((r) => r && typeof r === 'object') as { key?: number }[],
  revs: list(rows.journalRevs).filter((r) => r && typeof (r as { entryId?: unknown }).entryId === 'string') as {
    entryId: string
    rev: number
    text: string
    at: number
    title: string
  }[],
  kv: list(rows.kv).filter((r) => r && typeof (r as KV).k === 'string') as KV[],
})
const bare = (s: string) => s.replace(/[\s-]/g, '').toUpperCase()
/** Two records of one paper: the later number in front, the other one kept beside it, and the pictures of both. */
export const mergePapers = (a: PaperRow, b: PaperRow): PaperRow => {
  const [late, early] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a]
  const number = late.number || early.number
  const was = new Map<string, NonNullable<PaperRow['was']>[number]>()
  for (const x of [{ number: early.number, at: early.updatedAt }, ...(early.was ?? []), ...(late.was ?? [])]) {
    const k = bare(x.number)
    // What he has sent away once stays away, on whichever side he said so.
    if (k && k !== bare(number)) was.set(k, was.get(k)?.off ? (was.get(k) as typeof x) : x)
  }
  const { was: _old, ...rest } = late
  return {
    ...rest,
    id: a.id,
    number,
    fileIds: [...new Set([...late.fileIds, ...early.fileIds])],
    ...(was.size ? { was: [...was.values()] } : {}),
  }
}
type Rooms = Record<string, { name: string; phone: string; date?: string; ref?: string } | undefined>
export type OtherRooms = Record<string, { name: string; phone: string; ref?: string }[]>
/** The hotel on this phone stays. Another one for the same night is written down beside it, by its date: he may have paid for it. */
export function otherRooms(mine: Rooms, theirs: Rooms, known: OtherRooms = {}): OtherRooms {
  const out: OtherRooms = { ...known }
  for (const [n, b] of Object.entries(mine)) {
    const o = theirs[n]
    if (!b || !o?.name || bare(o.name) === bare(b.name)) continue
    const night = b.date ?? o.date ?? `#${n}`
    const list = out[night] ?? []
    if (!list.some((x) => bare(x.name) === bare(o.name)))
      out[night] = [...list, { name: o.name, phone: o.phone ?? '', ...(o.ref ? { ref: o.ref } : {}) }]
  }
  return out
}

/**
 * Adds and updates, never deletes. First the words of the big trip and of every journey of his own, then the files of all of them:
 * words are small, and nothing he has weighs more. On a full phone everything that fits comes in, and the rest is named.
 */
export async function restore(o: Opened, d: AawaraDB = big): Promise<RestoreResult> {
  if (o.check.fatal) throw new Error(o.check.fatal)
  const rows = wholeRows(o.rows)
  const noPlan = !(await samePlan(rows, d)) || (Boolean(o.hurt) && !rows.kv.some((r) => r.k === 'pack') && !(await d.kv.get('pack')))
  homeCopy()
  const sum = await mergeWords(rows, d, '')
  const here: OwnBox[] = []
  const out: string[] = []
  let room = true
  for (const b of o.own ?? [])
    try {
      // Its box must not be cleared away while it is being filled.
      const s = await alone(() => bringJourney(b), 30_000)
      sum.pages += s.pages
      sum.tickets += s.tickets
      sum.keptNewer += s.keptNewer
      sum.fresh += s.fresh
      sum.away += s.away
      here.push(b)
    } catch (e) {
      // The next one may still fit.
      out.push(b.title)
      room &&= e instanceof NoRoom
    }

  // Files after that, one by one. Every one that lands is safe, and a second try goes on where this one stopped.
  let files = 0
  let left = 0
  let full = false
  const bringFiles = async (all: Box['files'], d: AawaraDB) => {
    for (const f of all) {
      if (await d.files.get(f.id)) continue
      const row = full ? null : await f.read()
      if (!row) {
        left++
        continue
      }
      try {
        await keep(() => d.files.put(row), d, 30_000)
        files++
      } catch (e) {
        if (!notKept(e)) throw e
        full = true
        left++
      }
    }
  }
  await bringFiles(o.files, d)
  for (const b of here) if (b.files.length) await within(b.id, (x) => bringFiles(b.files, x))
  const { fresh, away, ...in1 } = sum
  const done: RestoreResult = {
    ...in1,
    files,
    ...(away ? { away } : {}),
    ...(left ? { left } : {}),
    ...(noPlan ? { noPlan } : {}),
    ...(here.length ? { own: here.length } : {}),
  }
  if (!fresh && !files && !left && !noPlan && !out.length) still.add(done)
  // Whoever called must not take this for the whole backup: the sync would put a poorer copy in place of the one on the server.
  if (out.length)
    throw Object.assign(new NoRoom(), {
      got: done,
      message: `${room ? 'There was no room for' : 'The phone did not take'} ${out.join(', ')}. Every other page and ticket is back. Free some space, then bring the same backup back again: it goes on from there.`,
    })
  return done
}
const still = new WeakSet<RestoreResult>()
/** All of it was on this phone already. Nothing was changed. */
export const wasHere = (r: RestoreResult) => still.has(r)
/** What came in all the same, when a journey found no room. */
export const gotOf = (e: unknown) => (e as { got?: RestoreResult } | null)?.got

/** From a page of another journey the second copy of the big plan lands under the name of that journey. It is put where it belongs. */
function homeCopy() {
  const plan = 'aawara.boat.plan'
  if (!BAG) return
  try {
    const copy = second?.getItem(inBag(plan))
    if (!copy) return
    second?.removeItem(inBag(plan))
    second?.setItem(plan, copy)
  } catch {
    /* no room for a second copy: the first one stands */
  }
}

/** The newer plan stays. What lies in the box is mixed like the things of the big trip. */
async function bringJourney(b: OwnBox) {
  const mine = await shelf.journeys.get(b.id)
  const newer = b.plan && (!mine || b.plan.updatedAt > mine.updatedAt) ? b.plan : null
  const plan = newer ?? mine
  // Deleted here since the file was opened, and its plan in the file is damaged.
  if (!plan) throw new Error('no plan')
  const start = startOf(plan)
  const write = () =>
    shelf.transaction('rw', shelf.journeys, async () => {
      const now = await shelf.journeys.get(b.id)
      if (newer && (!now || newer.updatedAt > now.updatedAt))
        await shelf.journeys.put(now ? { ...newer, days: withSeen(newer.days, now.days) } : newer)
    })
  // On a full phone it may take the room set aside in its own box, never that of the big trip.
  const putPlan = () => within(b.id, (d) => keep(write, d, 30_000))
  const rows = wholeRows(b.rows)
  // Hotels hang on the number of the day, so the nights of both sides are counted from the plan that stays.
  rows.kv = rows.kv.flatMap((r) =>
    r.k !== 'beds' ? [r] : b.plan ? [{ k: r.k, v: nightsFrom(r.v as Saved['beds'], startOf(b.plan), start) }] : [],
  )
  const moved = mine && startOf(mine) !== start
  const myNights = async (d: AawaraDB) => {
    const beds = (await d.kv.get('beds'))?.v as Saved['beds'] | undefined
    if (beds && mine) await d.kv.put({ k: 'beds', v: nightsFrom(beds, startOf(mine), start) })
  }
  const box = Object.keys(b.rows).length > 0 || (moved && (await hasBox(b.id)))
  // A new journey is seen before its tickets come in. One that is here already changes its plan last: if the phone dies in between,
  // the second try still knows from which day the nights were counted.
  if (!mine) await putPlan()
  const sum: Omit<RestoreResult, 'files'> & { fresh: number; away: number } = box
    ? await within(b.id, (d) => mergeWords(rows, d, b.id, moved ? () => myNights(d) : undefined))
    : { ...nothing, keptNewer: 0, fresh: 0, away: 0 }
  if (mine) await putPlan()
  if (newer) sum.fresh++
  return sum
}
const startOf = (j: JourneyRow) => j.days[0]?.date as string
/** A night that lies outside the new plan keeps its date and its number. The hotel knows nothing of our plans. */
const nightsFrom = (beds: Saved['beds'], was: string, start: string): Saved['beds'] =>
  was === start
    ? beds
    : Object.fromEntries(
        Object.entries(beds).flatMap(([n, b]) => {
          if (!b || !Number.isInteger(Number(n))) return []
          const date = b.date ?? addDays(was, Number(n) - 1)
          return [[daysBetween(start, date) + 1, { ...b, date }]]
        }),
      )
/** What was ticked on this phone stays ticked, also in a newer plan from another one. */
function withSeen(days: JourneyDay[], mine: JourneyDay[]): JourneyDay[] {
  const seen = new Set(mine.flatMap((d) => d.stops.flatMap((s) => s.see.filter((x) => x.done).map((x) => `${s.town}|${x.name}`))))
  return days.map((d) => ({
    ...d,
    stops: d.stops.map((s) => ({ ...s, see: s.see.map((x) => (seen.has(`${s.town}|${x.name}`) ? { ...x, done: true } : x)) })),
  }))
}

/** Words, tickets and plan of one box, in one step. If a page exists in both places the newer text wins and the other becomes a revision. */
async function mergeWords(rows: ReturnType<typeof wholeRows>, d: AawaraDB, bag: string, first?: () => Promise<void>) {
  let pages = 0
  let keptNewer = 0
  let fresh = 0
  let away = 0
  /** Counts it if it is not what stood there before. */
  const put = async <T>(t: { put: (x: T) => PromiseLike<unknown> }, was: T | undefined, is: T) => {
    if (was !== undefined && JSON.stringify(was) === JSON.stringify(is)) return
    fresh++
    await t.put(is)
  }
  const words = async () => {
    // The step can be tried a second time on a full phone, so it counts from the start.
    pages = 0
    keptNewer = 0
    fresh = 0
    away = 0
    await first?.()
    for (const e of rows.journal) {
      const row = await d.journal.get(e.id)
      // A box that is not open may have words in the second place that nobody has written into it yet.
      const mine = newest(e.id, row, readIn(`${bag ? `own.${bag}.` : ''}aawara.wal.${e.id}`))
      const same = mine && e.updatedAt === mine.updatedAt && e.text === mine.text && e.photos.length === mine.photos.length
      if (!mine || (same && !row)) {
        await d.journal.put(e)
        pages++
        fresh++
        continue
      }
      if (same) continue
      const newer = e.updatedAt > mine.updatedAt ? e : mine
      const older = newer === e ? mine : e
      const aside = async (x: JournalRow) => {
        // The same backup can come back three times. Its words are kept once.
        const kept = await d.journalRevs.where('entryId').equals(e.id).toArray()
        if (kept.some((r) => r.text === x.text)) return
        fresh++
        await d.journalRevs.add({ entryId: e.id, rev: x.rev, at: x.updatedAt, text: x.text, title: x.title })
      }
      if (older.text !== newer.text && older.text.trim()) await aside(older)
      if (row && row !== mine && row.text.trim() && row.text !== newer.text && row.text !== older.text) await aside(row)
      // A photo he took off the page stays off, and stays findable.
      const off = new Set((newer.gone ?? []).map((g) => g.fileId))
      const add = <T extends { fileId: string }>(a: T[], b: T[]) => [
        ...a,
        ...b.filter((p) => !off.has(p.fileId) && !a.some((q) => q.fileId === p.fileId)),
      ]
      const photos = add(newer.photos, older.photos)
      const voice = add(newer.voice, older.voice)
      const shown = new Set([...photos, ...voice].map((p) => p.fileId))
      const gone = [...(newer.gone ?? []), ...(older.gone ?? []).filter((g) => !off.has(g.fileId) && !shown.has(g.fileId))]
      await d.journal.put({ ...newer, photos, voice, ...(gone.length ? { gone } : {}), rev: Math.max(e.rev, mine.rev) + 1 })
      if (newer === e) fresh++
      if (newer === e) pages++
      else keptNewer++
    }
    for (const r of rows.tickets) {
      const mine = await d.tickets.get(r.id)
      await put(d.tickets, mine, mine ? mergeTickets(mine, r) : r)
    }
    const papers = new Map((await d.papers.toArray()).map((p) => [p.label, p]))
    for (const r of rows.papers) {
      const mine = papers.get(r.label)
      const p = mine ? mergePapers(mine, r) : r
      papers.set(r.label, p)
      await put(d.papers, mine, p)
    }
    for (const t of ['body', 'money'] as const) {
      const thrown = new Set(((await d.kv.get('thrown'))?.v as string[]) ?? [])
      const have = new Set((await d.table(t).toArray()).map(rowSign))
      for (const r of rows[t]) {
        if (have.has(rowSign(r))) continue
        if (thrown.has(rowSign(r))) {
          away++
          continue
        }
        fresh++
        const { key: _drop, ...rest } = r
        await d.table(t).add(rest)
      }
    }
    // A tick he took back later than it was made stays taken back, on whichever side that happened.
    const off = ((await d.kv.get('unticked'))?.v ?? {}) as Record<string, number>
    const theirOff = (rows.kv.find((r) => r.k === 'unticked')?.v ?? {}) as Record<string, number>
    for (const c of rows.checks) {
      if ((off[c.id] ?? -1) >= c.at) continue
      await put(d.checks, await d.checks.get(c.id), c)
    }
    for (const [id, at] of Object.entries(theirOff)) if (((await d.checks.get(id))?.at ?? at) < at) await d.checks.delete(id)
    for (const r of rows.revs) {
      const dupe = await d.journalRevs.where('[entryId+rev]').equals([r.entryId, r.rev]).toArray()
      if (!dupe.some((x) => x.text === r.text))
        await d.journalRevs.add({ entryId: r.entryId, rev: r.rev, at: r.at, text: r.text, title: r.title })
    }
    // Changes to the plan travel together with the moment they were made; the later ones win.
    const theirs = Number(rows.kv.find((r) => r.k === 'opsAt')?.v ?? 0)
    const ours = Number((await d.kv.get('opsAt'))?.v ?? 0)
    for (const r of rows.kv) {
      const mine = await d.kv.get(r.k)
      if (!mine || (theirs > ours && (r.k === 'ops' || r.k === 'opsAt' || r.k === 'opsPast'))) await put(d.kv, mine, r)
      // Hotels night by night, and everything either side has thrown away.
      else if (r.k === 'beds') {
        const old = (await d.kv.get('otherBeds'))?.v as OtherRooms | undefined
        const other = otherRooms(mine.v as Rooms, r.v as Rooms, old)
        if (Object.keys(other).length) await put(d.kv, old && { k: 'otherBeds', v: old }, { k: 'otherBeds', v: other })
        await put(d.kv, mine, { k: r.k, v: { ...(r.v as object), ...(mine.v as object) } })
      } else if (r.k === 'otherBeds') await put(d.kv, mine, { k: r.k, v: { ...(r.v as object), ...(mine.v as object) } })
      else if (r.k === 'thrown') await d.kv.put({ k: r.k, v: [...new Set([...list(mine.v), ...list(r.v)])] })
      else if (r.k === 'unticked') await d.kv.put({ k: r.k, v: { ...(r.v as object), ...(mine.v as object) } })
    }
  }
  await keep(
    () =>
      d.transaction(
        'rw',
        TABLES.map((t) => d.table(t)),
        words,
      ),
    d,
    30_000,
  )
  return { pages, keptNewer, tickets: rows.tickets.length, fresh, away }
}

/**
 * A backup can come from before or after a newer trip file. Tickets, ticks and hotels hang on the numbers of their own file, so
 * both sides are brought to the newer one before anything is mixed. Returns false if the trip file in the backup is unusable.
 */
async function samePlan(rows: ReturnType<typeof wholeRows>, d: AawaraDB): Promise<boolean> {
  const kv = <T>(k: string) => rows.kv.find((r) => r.k === k)?.v as T | undefined
  const drop = (...ks: string[]) => {
    rows.kv = rows.kv.filter((r) => !ks.includes(r.k))
  }
  const theirs = kv<TripPack>('pack')
  if (!theirs) return true
  const mine = (await d.kv.get('pack'))?.v as TripPack | undefined
  const saved: Saved = {
    tickets: rows.tickets,
    ops: kv<PlanOp[]>('ops') ?? [],
    opsPast: kv<PlanOp[][]>('opsPast') ?? [],
    checks: rows.checks,
    beds: kv<Saved['beds']>('beds') ?? {},
  }
  try {
    checkPack(theirs)
    rehearse(theirs, saved)
  } catch {
    // The changes belong to that file. Without it they would change another plan.
    drop('pack', 'ops', 'opsPast', 'opsAt')
    return false
  }
  if (!mine || mine.builtAt === theirs.builtAt) return true
  // If the newer file finds no room, his things are fitted to the plan that is here. A plan never keeps words out.
  const took =
    theirs.builtAt > mine.builtAt &&
    (await savePack(theirs, d).then(
      () => true,
      () => false,
    ))
  if (took) return true
  const c: Carried = carry(theirs, mine, saved)
  rows.tickets = c.tickets
  rows.checks = c.checks
  rows.kv = rows.kv.flatMap((r) => {
    if (r.k === 'pack') return []
    return r.k === 'ops' || r.k === 'opsPast' || r.k === 'beds' ? [{ k: r.k, v: c[r.k] }] : [r]
  })
  if (c.news.length) rows.kv.push({ k: 'packNews', v: c.news })
  return true
}

export const backupName = (at: number) =>
  `aawara-backup-${new Date(at + 5.5 * 3600_000).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.aawara`
