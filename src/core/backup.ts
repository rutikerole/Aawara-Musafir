import { fromB64u, keyFromCode, randomBytes, seal, sha256, text, toB64u, unseal, utf8 } from './crypto'
import { type AawaraDB, db, type FileRow, type JournalRow, rowSign } from './db'

/**
 * Backup file: "AAWARA1\n" + 4-byte length + JSON manifest + the files one after another.
 * Every section carries a checksum, so a cut-off or damaged backup can still give back whatever is whole,
 * and nothing on the phone is touched until the file has been checked.
 */
const MAGIC = 'AAWARA1\n'
const TABLES = ['journal', 'journalRevs', 'tickets', 'body', 'money', 'papers', 'checks', 'kv'] as const
type TableName = (typeof TABLES)[number]
/** Things that belong to one phone, or that must never sit in a file someone else might open. */
const SKIP_KV = new Set(['ballast', 'syncPhrase', 'syncSeen', 'syncAt'])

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
}

export async function makeBackup(code: string | null, d: AawaraDB = db): Promise<Blob> {
  const salt = randomBytes(16)
  const key = code ? await keyFromCode(code, salt) : null
  const wrap = async (b: Uint8Array<ArrayBuffer>) => (key ? seal(key, b) : b)
  const parts: BlobPart[] = []
  let offset = 0
  const put = async (raw: Uint8Array<ArrayBuffer>): Promise<Section> => {
    const b = await wrap(raw)
    const s = { sha: await sha256(b), offset, size: b.byteLength }
    offset += b.byteLength
    parts.push(new Blob([b]))
    return s
  }
  const tables = {} as Manifest['tables']
  for (const t of TABLES) {
    let rows: unknown[] = await d.table(t).toArray()
    if (t === 'kv') rows = (rows as { k: string }[]).filter((r) => !SKIP_KV.has(r.k))
    tables[t] = await put(utf8(JSON.stringify(rows)))
  }
  const files: Manifest['files'] = []
  for (const id of (await d.files.toCollection().primaryKeys()) as string[]) {
    const f = await d.files.get(id)
    if (!f) continue
    const { blob, ...meta } = f
    files.push({ ...meta, ...(await put(new Uint8Array(await blob.arrayBuffer()))) })
  }
  const manifest: Manifest = {
    v: 1,
    at: Date.now(),
    locked: key ? { salt: toB64u(salt) } : null,
    tables,
    files: key ? files.map((f) => ({ ...f, name: '' })) : files,
    counts: { pages: await d.journal.count(), files: files.length, tickets: await d.tickets.count() },
  }
  const m = utf8(JSON.stringify(manifest))
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, m.byteLength)
  return new Blob([MAGIC, len, m, ...parts], { type: 'application/octet-stream' })
}

export interface BackupCheck {
  ok: boolean
  locked: boolean
  madeAt: number
  counts: Manifest['counts']
  damaged: string[]
  fatal: string | null
}
interface Opened {
  check: BackupCheck
  rows: Partial<Record<TableName, unknown[]>>
  files: FileRow[]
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

export async function openBackup(file: Blob, code: string | null): Promise<Opened> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (head.length < 12 || text(head.slice(0, 8)) !== MAGIC) return dead('This file is not an Aawara backup.')
  const mLen = new DataView(head.buffer).getUint32(8)
  let m: Manifest
  try {
    m = JSON.parse(await file.slice(12, 12 + mLen).text())
    if (m.v !== 1 || !m.tables) throw new Error('shape')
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
    const b = new Uint8Array(await file.slice(base + s.offset, base + s.offset + s.size).arrayBuffer())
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
    const b = s ? await take(s) : null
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
  const files: FileRow[] = []
  let lostFiles = 0
  for (const f of m.files) {
    const b = await take(f)
    if (!b) lostFiles++
    else
      files.push({
        id: f.id,
        name: f.name,
        type: f.type,
        size: f.size,
        addedAt: f.addedAt,
        ...(f.page ? { page: f.page } : {}),
        blob: new Blob([b], { type: f.type }),
      })
  }
  if (lostFiles) damaged.push(`${lostFiles} of ${m.files.length} photos and files`)
  return {
    check: { ok: damaged.length === 0, locked: Boolean(m.locked), madeAt: m.at, counts: m.counts, damaged, fatal: null },
    rows,
    files,
  }
}

export interface RestoreResult {
  pages: number
  files: number
  keptNewer: number
}
/** Adds and updates, never deletes. If a page exists in both places the newer text wins and the other becomes a revision. */
export async function restore(o: Opened, d: AawaraDB = db): Promise<RestoreResult> {
  if (o.check.fatal) throw new Error(o.check.fatal)
  let pages = 0
  let keptNewer = 0
  // Files go in one by one, first: if room runs out here, no page points at something missing that we could have saved.
  let files = 0
  for (const f of o.files) {
    if (await d.files.get(f.id)) continue
    await d.files.put(f)
    files++
  }
  await d.transaction(
    'rw',
    TABLES.map((t) => d.table(t)),
    async () => {
      for (const e of (o.rows.journal ?? []) as JournalRow[]) {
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
      for (const t of ['tickets', 'papers'] as const)
        for (const r of (o.rows[t] ?? []) as { id: string; updatedAt: number }[]) {
          const mine = await d.table(t).get(r.id)
          if (!mine || r.updatedAt > mine.updatedAt) await d.table(t).put(r)
        }
      for (const t of ['body', 'money'] as const) {
        const have = new Set([...(await d.table(t).toArray()).map(rowSign), ...(((await d.kv.get('thrown'))?.v as string[]) ?? [])])
        for (const r of (o.rows[t] ?? []) as { key?: number }[]) {
          if (have.has(rowSign(r))) continue
          const { key: _drop, ...rest } = r
          await d.table(t).add(rest)
        }
      }
      for (const r of (o.rows.checks ?? []) as { id: string }[]) await d.checks.put(r as { id: string; at: number })
      for (const r of (o.rows.journalRevs ?? []) as { entryId: string; rev: number; text: string; at: number; title: string }[]) {
        const dupe = await d.journalRevs.where('[entryId+rev]').equals([r.entryId, r.rev]).toArray()
        if (!dupe.some((x) => x.text === r.text))
          await d.journalRevs.add({ entryId: r.entryId, rev: r.rev, at: r.at, text: r.text, title: r.title })
      }
      const kv = (o.rows.kv ?? []) as { k: string; v: unknown }[]
      // Changes to the plan travel together with the moment they were made; the later ones win.
      const theirs = Number(kv.find((r) => r.k === 'opsAt')?.v ?? 0)
      const ours = Number((await d.kv.get('opsAt'))?.v ?? 0)
      for (const r of kv)
        if (!(await d.kv.get(r.k)) || (theirs > ours && (r.k === 'ops' || r.k === 'opsAt' || r.k === 'opsPast'))) await d.kv.put(r)
    },
  )
  return { pages, files, keptNewer }
}

export const backupName = (at: number) =>
  `aawara-backup-${new Date(at + 5.5 * 3600_000).toISOString().slice(0, 16).replace(/[T:]/g, '-')}.aawara`
