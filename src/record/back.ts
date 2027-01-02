import { isQuotaError } from '../core/db'
import { type ProofRow, shelf } from '../core/shelf'
import type { StateCode } from '../core/types'
import { type Fact, facts, type Proof } from './book'
import { shaOf } from './sha'

/**
 * The way back for the record: a box packed with "Pack my proof" is put on the shelf of another phone. Every file is counted again.
 * One that does not have the number the log gives it was changed or is damaged, and it does not come in under the old seal.
 */
export const CARD = 'record.json'
/** What the shelf knows of one file, without the file. */
export type Card = Omit<Proof, 'blob' | 'thumb'> & { file: string }
export interface Cards {
  format: 'aawara-proof'
  rows: Card[]
  /** Names of places and witnesses, state by state, under the key they have on the shelf. */
  words: Pick<Fact, 'id' | 'station' | 'witness'>[]
}
export const cardsOf = (lines: { file: string; row: Proof }[], words: Cards['words']): Cards => ({
  format: 'aawara-proof',
  rows: lines.map(({ file, row: { blob: _b, thumb: _t, ...r } }) => ({ ...r, file })),
  words,
})
/** The names and witnesses of one journey, or of all. */
export const wordsOf = async (journey: string): Promise<Cards['words']> =>
  (await facts.facts.toArray())
    .filter((f) => f.id.includes('|') && (journey === '*' || f.id.startsWith(`${journey}|`)) && (f.station || f.witness?.length))
    .map(({ id, station, witness }) => ({ id, ...(station ? { station } : {}), ...(witness ? { witness } : {}) }))

/** What lies in the box, by name. It only points at the files, so a box of gigabytes is no weight. */
async function listOf(box: Blob): Promise<Map<string, Blob> | null> {
  const view = async (a: number, b: number) => new DataView(await box.slice(a, b).arrayBuffer())
  if (box.size < 22) return null
  // A cloud may have added a few words at the end.
  const from = Math.max(0, box.size - 1024)
  const tail = await view(from, box.size)
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) return null
  const [n, size, at] = [tail.getUint16(end + 10, true), tail.getUint32(end + 12, true), tail.getUint32(end + 16, true)]
  if (at + size > box.size) return null
  const v = await view(at, at + size)
  const out = new Map<string, Blob>()
  for (let i = 0, o = 0; i < n; i++) {
    if (o + 46 > v.byteLength || v.getUint32(o, true) !== 0x02014b50) return null
    const [how, len, name, extra, note, start] = [
      v.getUint16(o + 10, true),
      v.getUint32(o + 20, true),
      v.getUint16(o + 28, true),
      v.getUint16(o + 30, true),
      v.getUint16(o + 32, true),
      v.getUint32(o + 42, true),
    ]
    const label = new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + o + 46, name))
    o += 46 + name + extra + note
    // Somebody has packed it anew with another program. We only read our own.
    if (how !== 0) return null
    const h = await view(start, start + 30)
    if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) continue
    const body = start + 30 + h.getUint16(26, true) + h.getUint16(28, true)
    if (body + len <= box.size) out.set(label.split('/').at(-1) as string, box.slice(body, body + len))
  }
  return out
}
/** One line of our own log.csv, for boxes packed before there was a card in them. */
const cells = (line: string) =>
  [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) =>
    (m[1] ?? '')
      .replace(/^"([\s\S]*)"$/, '$1')
      .replace(/""/g, '"')
      .replace(/^'(?=[=+\-@\t])/, ''),
  )
function fromLog(csv: string, journey: string): Card[] {
  const [head, ...lines] = csv
    .replace(/^\ufeff/, '')
    .split('\r\n')
    .filter(Boolean)
  const names = cells(head ?? '')
  return lines.flatMap((l) => {
    const c = cells(l)
    const get = (k: string) => c[names.indexOf(k)] ?? ''
    const file = get('file')
    const code = file.match(/^\d+-([A-Z]{2})-/)?.[1] as StateCode | undefined
    const at = Date.parse(get('kept_utc'))
    if (!code || !at) return []
    const kind = get('kind') === 'photo' ? ('photo' as const) : ('video' as const)
    const ext = file.split('.').at(-1)?.toLowerCase() ?? ''
    const sha = /^[0-9a-f]{64}$/.test(get('sha256')) ? get('sha256') : ''
    const type = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      heic: 'image/heic',
      heif: 'image/heif',
      avif: 'image/avif',
      mp4: 'video/mp4',
      mov: 'video/quicktime',
      webm: 'video/webm',
      '3gp': 'video/3gpp',
      mkv: 'video/x-matroska',
    }[ext]
    const spot = get('latitude')
      ? { lat: Number(get('latitude')), lng: Number(get('longitude')), acc: Number(get('accuracy_m')) || 0 }
      : null
    const from = get('came_from')
    const made = Date.parse(get('file_dated_utc'))
    return [
      {
        // The same file brought back twice has the same name on the shelf.
        id: `back-${sha ? `${code}-${kind}-${sha}` : `${at}-${file}`}`,
        journey,
        code,
        kind,
        at,
        spot,
        station: get('place'),
        name: file,
        type: type ?? (kind === 'photo' ? 'image/jpeg' : 'video/mp4'),
        size: Number(get('bytes')) || 0,
        sha,
        file,
        ...(from === 'camera' || from === 'gallery' ? { from } : {}),
        ...(made ? { made } : {}),
      },
    ]
  })
}
export interface ProofBox {
  cards: Card[]
  words: Cards['words']
  files: Map<string, Blob>
  photos: number
  reels: number
}
/** Null if this is no box of ours. `journey`: where the pictures of an old box belong, which does not say it itself. */
export async function openProof(box: Blob, journey: string): Promise<ProofBox | null> {
  const files = await listOf(box).catch(() => null)
  const card = files?.get(CARD)
  const log = files?.get('log.csv')
  if (!files || (!card && !log)) return null
  let cards: Card[] = []
  let words: Cards['words'] = []
  try {
    if (card) {
      const c = JSON.parse(await card.text()) as Cards
      if (c.format !== 'aawara-proof' || !Array.isArray(c.rows)) return null
      cards = c.rows.filter(
        (r) => r && typeof r.id === 'string' && typeof r.file === 'string' && typeof r.code === 'string' && Number(r.at) > 0,
      )
      words = Array.isArray(c.words) ? c.words.filter((w) => typeof w?.id === 'string' && w.id.includes('|')) : []
    } else if (log) cards = fromLog(await log.text(), journey)
  } catch {
    return null
  }
  // A big record is dealt into several boxes, and each has the whole log. Only what lies in this one counts.
  cards = cards.filter((c) => files.has(c.file))
  return {
    cards,
    words,
    files,
    photos: cards.filter((c) => c.kind === 'photo').length,
    reels: cards.filter((c) => c.kind === 'video').length,
  }
}
export interface ProofBack {
  came: number
  had: number
  /** Changed or damaged: the count is another one than in the log. */
  bad: number
  /** No room. */
  left: number
}
export async function bringProof(b: ProofBox, say: (n: number, of: number) => void = () => {}): Promise<ProofBack> {
  const r: ProofBack = { came: 0, had: 0, bad: 0, left: 0 }
  // The same film may stand for two states. It is there already only if it is there for this state.
  const mark = (x: { journey: string; code: string; kind: string }, sha: string) => `${x.journey}|${x.code}|${x.kind}|${sha}`
  const sealed = new Map((await facts.facts.toArray()).flatMap((f) => (f.sha ? [[f.id, f.sha] as const] : [])))
  const seals = new Set<string>()
  await shelf.proof.each((x) => {
    const sha = x.sha || sealed.get(x.id)
    if (sha) seals.add(mark(x, sha))
  })
  for (const [i, c] of b.cards.entries()) {
    say(i, b.cards.length)
    if ((await shelf.proof.get(c.id)) || (c.sha && seals.has(mark(c, c.sha)))) {
      r.had++
      continue
    }
    const { file, made, from, ...rest } = c
    const body = b.files.get(file) as Blob
    const sha = await shaOf(body).catch(() => '')
    if (!sha || (c.sha && sha !== c.sha) || !body.size) {
      r.bad++
      continue
    }
    const row: ProofRow = { ...rest, size: body.size, sha, blob: new Blob([body], { type: c.type }), thumb: null }
    try {
      await shelf.proof.add(row)
    } catch (e) {
      if (!isQuotaError(e)) throw e
      r.left++
      continue
    }
    seals.add(mark(c, sha))
    r.came++
    await facts.facts
      .put({
        ...(await facts.facts.get(c.id)),
        id: c.id,
        sha,
        ...(c.spot ? { spot: c.spot } : {}),
        ...(made ? { made } : {}),
        ...(from ? { from } : {}),
      })
      .catch(() => {})
  }
  // What he has written on this phone stays. Only an empty line is filled.
  for (const w of b.words) {
    const mine = await facts.facts.get(w.id)
    await facts.facts.put({ ...w, ...mine, id: w.id, ...(mine?.station ? {} : w.station ? { station: w.station } : {}) }).catch(() => {})
  }
  return r
}
