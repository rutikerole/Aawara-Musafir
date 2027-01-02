/**
 * The backup of the app as it was on 31 December 2026 (tag good-2026-12-31-1700, src/core/backup.ts), word for word. Only the paths
 * of the imports differ. It stands here so that a test can open a new file with the old app. Never change it to make a test pass.
 */
import { type Carried, carry, type Saved } from '../src/core/carry'
import { fromB64u, keyFromCode, randomBytes, seal, sha256, text, toB64u, unseal, utf8 } from '../src/core/crypto'
import {
  type AawaraDB,
  db,
  type FileRow,
  type JournalRow,
  type KV,
  keep,
  notKept,
  type PaperRow,
  rowSign,
  type TicketRow,
} from '../src/core/db'
import { blankEntry, withCopies } from '../src/core/journal'
import { checkPack, rehearse, savePack } from '../src/core/pack'
import type { PlanOp } from '../src/core/planner'
import { mergeTickets } from '../src/core/tickets'
import { withTyped } from '../src/core/typed'
import type { TripPack } from '../src/core/types'

/**
 * Backup file: "AAWARA1\n" + 4-byte length + JSON manifest + the files one after another.
 * Every section carries a checksum, so a cut-off or damaged backup can still give back whatever is whole,
 * and nothing on the phone is touched until the file has been checked.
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
interface Manifest {
  v: 1
  at: number
  locked: { salt: string } | null
  tables: Record<TableName, Section>
  files: (Omit<FileRow, 'blob'> & Section)[]
  counts: { pages: number; files: number; tickets: number }
  /** Photos and voice notes left out of a small copy. */
  without?: number
}

export interface Packed {
  file: Blob
  /** Names of files this phone can no longer read. They are not in the backup, and he has to know. */
  lost: string[]
}
export const makeBackup = async (code: string | null, d: AawaraDB = db): Promise<Blob> => (await packBackup(code, d)).file

/** `small`: every word, ticket and paper, but no photos and no voice. It goes through on a bad line. */
export async function packBackup(code: string | null, d: AawaraDB = db, small = false): Promise<Packed> {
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
  // One look at everything, so a ticket saved in the middle is whole or not there.
  const rows = (await d.transaction(
    'r',
    TABLES.map((t) => d.table(t)),
    async () => Object.fromEntries(await Promise.all(TABLES.map(async (t) => [t, await d.table(t).toArray()] as const))),
  )) as Rows
  rows.journal = withCopies(rows.journal as JournalRow[])
  Object.assign(rows, withTyped(rows.tickets as TicketRow[], rows.papers as PaperRow[]))
  rows.kv = (rows.kv as KV[]).filter((r) => !SKIP_KV.has(r.k))
  // What he only wrote down in a rehearsal never happened.
  rows.checks = (rows.checks as { id: string }[]).filter((r) => !r.id.startsWith('play.'))
  for (const t of ['body', 'money'] as const) rows[t] = (rows[t] as { play?: true }[]).filter((r) => !r.play)
  const tables = {} as Manifest['tables']
  for (const t of TABLES) tables[t] = await put(utf8(JSON.stringify(rows[t])))

  const papers = new Set([
    ...(rows.tickets as TicketRow[]).flatMap((t) => [...t.files, ...(t.gone ?? [])]),
    ...(rows.papers as PaperRow[]).flatMap((p) => p.fileIds),
  ])
  const files: Manifest['files'] = []
  const lost: string[] = []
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
  const manifest: Manifest = {
    v: 1,
    at: Date.now(),
    locked: key ? { salt: toB64u(salt) } : null,
    tables,
    files: key ? files.map((f) => ({ ...f, name: '' })) : files,
    counts: { pages: rows.journal.length, files: files.length, tickets: rows.tickets.length },
    ...(without ? { without } : {}),
  }
  const m = utf8(JSON.stringify(manifest))
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, m.byteLength)
  return { file: new Blob([MAGIC, len, m, ...parts], { type: 'application/octet-stream' }), lost }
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
}
export interface Opened {
  check: BackupCheck
  rows: Partial<Rows>
  /** Read again, one at a time, when they are written. A trip full of photos never sits in memory whole. */
  files: { id: string; read: () => Promise<FileRow | null> }[]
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
  const rows: Opened['rows'] = {}
  for (const t of TABLES) {
    const s = m.tables[t]
    // An older version did not have this table yet. That is no damage.
    if (!s) continue
    const b = await take(s)
    if (wrongKey) return { ...dead('That code does not open this backup. Check for mixed-up letters.', true) }
    try {
      if (!b) throw new Error('damaged')
      const r = JSON.parse(text(b))
      if (!Array.isArray(r)) throw new Error('shape')
      rows[t] = r
    } catch {
      damaged.push(NAMES[t])
    }
  }
  const files: Opened['files'] = []
  let lostFiles = 0
  for (const f of m.files) {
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
    else lostFiles++
  }
  if (lostFiles) damaged.push(`${lostFiles} of ${m.files.length} photos and files`)
  return {
    check: {
      ok: damaged.length === 0,
      locked: Boolean(m.locked),
      madeAt: m.at,
      counts: m.counts,
      damaged,
      fatal: null,
      ...(m.without ? { without: m.without } : {}),
    },
    rows,
    files,
  }
}

export interface RestoreResult {
  pages: number
  files: number
  keptNewer: number
  /** Photos and files that found no room, or that could not be read again. Bringing the same backup back goes on from there. */
  left?: number
  /** The trip file in the backup does not open here. Everything of his own came in. */
  noPlan?: boolean
  tickets: number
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
/** Two records of one paper: the later number, and the pictures of both. */
const mergePapers = (a: PaperRow, b: PaperRow): PaperRow => {
  const [late, early] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a]
  return { ...late, id: a.id, number: late.number || early.number, fileIds: [...new Set([...late.fileIds, ...early.fileIds])] }
}

/** Adds and updates, never deletes. If a page exists in both places the newer text wins and the other becomes a revision. */
export async function restore(o: Opened, d: AawaraDB = db): Promise<RestoreResult> {
  if (o.check.fatal) throw new Error(o.check.fatal)
  let pages = 0
  let keptNewer = 0
  let tickets = 0
  const rows = wholeRows(o.rows)
  const noPlan =
    !(await samePlan(rows, d)) || (o.check.damaged.length > 0 && !rows.kv.some((r) => r.k === 'pack') && !(await d.kv.get('pack')))
  // Words, tickets and plan first and in one step. They are small, and nothing he has weighs more.
  const words = async () => {
    // The step can be tried a second time on a full phone, so it counts from the start.
    pages = 0
    keptNewer = 0
    tickets = rows.tickets.length
    for (const e of rows.journal) {
      const mine = await d.journal.get(e.id)
      if (!mine) {
        await d.journal.put(e)
        pages++
        continue
      }
      if (e.updatedAt === mine.updatedAt && e.text === mine.text && e.photos.length === mine.photos.length) continue
      const newer = e.updatedAt > mine.updatedAt ? e : mine
      const older = newer === e ? mine : e
      if (older.text !== newer.text && older.text.trim())
        await d.journalRevs.add({ entryId: e.id, rev: older.rev, at: older.updatedAt, text: older.text, title: older.title })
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
      if (newer === e) pages++
      else keptNewer++
    }
    for (const r of rows.tickets) {
      const mine = await d.tickets.get(r.id)
      await d.tickets.put(mine ? mergeTickets(mine, r) : r)
    }
    const papers = new Map((await d.papers.toArray()).map((p) => [p.label, p]))
    for (const r of rows.papers) {
      const mine = papers.get(r.label)
      const p = mine ? mergePapers(mine, r) : r
      papers.set(r.label, p)
      await d.papers.put(p)
    }
    for (const t of ['body', 'money'] as const) {
      const have = new Set([...(await d.table(t).toArray()).map(rowSign), ...(((await d.kv.get('thrown'))?.v as string[]) ?? [])])
      for (const r of rows[t]) {
        if (have.has(rowSign(r))) continue
        const { key: _drop, ...rest } = r
        await d.table(t).add(rest)
      }
    }
    // A tick he took back later than it was made stays taken back, on whichever side that happened.
    const off = ((await d.kv.get('unticked'))?.v ?? {}) as Record<string, number>
    const theirOff = (rows.kv.find((r) => r.k === 'unticked')?.v ?? {}) as Record<string, number>
    for (const c of rows.checks) if (!((off[c.id] ?? -1) >= c.at)) await d.checks.put(c)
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
      if (!mine || (theirs > ours && (r.k === 'ops' || r.k === 'opsAt' || r.k === 'opsPast'))) await d.kv.put(r)
      // Hotels night by night, and everything either side has thrown away.
      else if (r.k === 'beds') await d.kv.put({ k: r.k, v: { ...(r.v as object), ...(mine.v as object) } })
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
  // Files after that, one by one. Every one that lands is safe, and a second try goes on where this one stopped.
  let files = 0
  let left = 0
  let full = false
  for (const f of o.files) {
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
  return { pages, files, tickets, keptNewer, ...(left ? { left } : {}), ...(noPlan ? { noPlan } : {}) }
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
