import Dexie, { liveQuery, type Table } from 'dexie'
import { useEffect, useState } from 'react'
import { STATES } from '../atlas/states'
import { askToPersist, BadFile, isQuotaError, newId } from '../core/db'
import { type ProofRow, shelf } from '../core/shelf'
import type { StateCode } from '../core/types'

/**
 * What is learnt about a file after it is safe: where he stood, its small picture, its count. A film is never written a second
 * time only because the phone has found out where it is.
 */
export interface Fact {
  /** The id of the file, or "journey|MH" for the name of the place in that state. */
  id: string
  spot?: ProofRow['spot']
  sha?: string
  thumb?: Blob
  station?: string
  /** People who saw him there. Every record book asks for them. */
  witness?: Witness[]
  /** The date inside the file: when it was taken, if it came from the gallery. */
  made?: number
  from?: 'camera' | 'gallery'
}
export interface Witness {
  name: string
  phone: string
  /** What this person saw, in their own words. */
  line: string
}
class Facts extends Dexie {
  facts!: Table<Fact, string>
  constructor() {
    super('aawara-shelf-facts')
    this.version(1).stores({ facts: 'id' })
  }
}
export const facts = new Facts()
const learn = (id: string, f: Omit<Fact, 'id'>) =>
  facts.transaction('rw', facts.facts, async () => {
    await facts.facts.put({ ...(await facts.facts.get(id)), ...f, id })
  })

export type Proof = ProofRow & Pick<Fact, 'made' | 'from'>
export interface Book {
  rows: Proof[]
  /** What he calls the place, state by state. */
  places: Partial<Record<StateCode, string>>
  witness: Partial<Record<StateCode, Witness[]>>
}

/** Not one journey but all of them: his 28, whenever and however he came there. */
export const ANY = '*'

export const placeKey = (journey: string, code: StateCode) => `${journey}|${code}`
export const setPlace = (journey: string, code: StateCode, station: string) => learn(placeKey(journey, code), { station: station.trim() })

export const setWitness = (journey: string, code: StateCode, list: Witness[]) =>
  learn(placeKey(journey, code), { witness: list.filter((w) => w.name.trim() || w.phone.trim() || w.line.trim()) })

export async function readBook(journey: string): Promise<Book> {
  const [rows, all] = [
    journey === ANY ? await shelf.proof.toArray() : await shelf.proof.where('journey').equals(journey).toArray(),
    await facts.facts.toArray(),
  ]
  const by = new Map(all.map((f) => [f.id, f]))
  const places: Book['places'] = {}
  const witness: Book['witness'] = {}
  // In the library a name typed there comes last, so that it wins over the one from a journey.
  const named =
    journey === ANY ? all.filter((f) => f.id.includes('|')).sort((a, b) => Number(a.id[0] === ANY) - Number(b.id[0] === ANY)) : all
  for (const f of named) {
    if (journey !== ANY && !f.id.startsWith(`${journey}|`)) continue
    const c = f.id.slice(-2) as StateCode
    if (f.station) places[c] = f.station
    if (f.witness?.length) witness[c] = f.witness
  }
  return {
    rows: rows
      .map((r) => {
        const f = by.get(r.id)
        return {
          ...r,
          spot: f?.spot ?? r.spot,
          sha: f?.sha ?? r.sha,
          thumb: f?.thumb ?? r.thumb,
          station: places[r.code] ?? r.station,
          ...(f?.made ? { made: f.made } : {}),
          ...(f?.from ? { from: f.from } : {}),
        }
      })
      .sort((a, b) => a.at - b.at),
    places,
    witness,
  }
}
/** Undefined while the shelf is being opened, null when this browser keeps nothing. */
export function useBook(journey: string): Book | null | undefined {
  const [book, set] = useState<Book | null>()
  useEffect(() => {
    const s = liveQuery(() => readBook(journey)).subscribe({ next: set, error: () => set(null) })
    return () => s.unsubscribe()
  }, [journey])
  return book
}

export interface Tally {
  photo: Proof[]
  video: Proof[]
  /** 0 nothing, 1 one of the two, 2 photograph and reel. */
  has: 0 | 1 | 2
}
export function tally(rows: Proof[], codes: StateCode[]): { by: Map<StateCode, Tally>; full: number; half: number; bytes: number } {
  const by = new Map<StateCode, Tally>(codes.map((c) => [c, { photo: [], video: [], has: 0 }]))
  for (const r of rows) by.get(r.code)?.[r.kind].push(r)
  let full = 0
  let half = 0
  for (const t of by.values()) {
    t.has = ((t.photo.length ? 1 : 0) + (t.video.length ? 1 : 0)) as Tally['has']
    if (t.has === 2) full++
    else if (t.has) half++
  }
  return { by, full, half, bytes: rows.reduce((n, r) => n + r.size, 0) }
}
/** What the page shows first. The state under his feet is there too when the plan does not count it: a picture can only be taken now. */
export function opensOn(codes: StateCode[], here: StateCode | undefined, held: StateCode | null, open: StateCode | undefined) {
  const loose = here && !codes.includes(here) ? here : undefined
  const may = (c: StateCode | null | undefined) => Boolean(c && (codes.includes(c) || c === loose))
  return { loose, now: (may(held) ? held : here) || open }
}
/** States he has pictures of although his plan does not count them any more. What he has taken never goes out of sight. */
export const uncounted = (rows: { code: StateCode }[], codes: StateCode[]) =>
  [...new Set(rows.map((r) => r.code))].filter((c) => !codes.includes(c))
/** The states of India that this journey leaves out. */
export const missing = (codes: StateCode[]) => (Object.keys(STATES) as StateCode[]).filter((c) => !codes.includes(c))

export const mega = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`

export const kindOf = (f: { type: string; name: string }): ProofRow['kind'] | null =>
  /^video\//.test(f.type) || (!f.type && /\.(mp4|mov|webm|3gp|mkv|m4v)$/i.test(f.name))
    ? 'video'
    : /^image\//.test(f.type) || (!f.type && /\.(jpe?g|png|webp|heic|heif|avif)$/i.test(f.name))
      ? 'photo'
      : null

/** It is not on the shelf. He gets the file back, because the camera may have given it to nobody else. */
export class NotOnShelf extends Error {
  constructor(
    readonly file: File,
    full: boolean,
  ) {
    super(full ? 'The phone is full. This one is not on the shelf.' : 'The phone did not keep this one on the shelf.')
  }
}

const where = () =>
  new Promise<ProofRow['spot']>((ok) => {
    if (!navigator.geolocation) return ok(null)
    const late = setTimeout(ok, 9000, null)
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        clearTimeout(late)
        ok({ lat: +c.latitude.toFixed(6), lng: +c.longitude.toFixed(6), acc: Math.round(c.accuracy) })
      },
      () => {
        clearTimeout(late)
        ok(null)
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    )
  })

/** The file first, and nothing else before it. When this comes back, it is on the disk. The rest follows by itself. */
export async function putProof(p: {
  journey: string
  code: StateCode
  file: File
  town?: string
  from: 'camera' | 'gallery'
}): Promise<{ id: string; kind: ProofRow['kind']; rest: Promise<void> }> {
  const { file } = p
  const kind = kindOf(file)
  if (!kind) throw new BadFile(`"${file.name}" is no photo and no film.`)
  if (!file.size) throw new BadFile('The camera gave an empty file. Take it once more.')
  const at = Date.now()
  const type = file.type || (kind === 'photo' ? 'image/jpeg' : 'video/mp4')
  const id = newId()
  const row: ProofRow = {
    id,
    journey: p.journey,
    code: p.code,
    kind,
    at,
    spot: null,
    station: p.town ?? '',
    name: file.name,
    type,
    size: file.size,
    sha: '',
    blob: new Blob([file], { type }),
    thumb: null,
  }
  try {
    await shelf.proof.add(row)
  } catch (e) {
    throw new NotOnShelf(file, isQuotaError(e))
  }
  void askToPersist()
  return {
    id,
    kind,
    rest: finish(row, { from: p.from, ...(p.from === 'gallery' && file.lastModified ? { made: file.lastModified } : {}) }),
  }
}

async function finish(row: ProofRow, known: Partial<Fact>) {
  // Where he stands now says nothing about a picture from last week.
  const spot = known.from === 'camera' ? where() : null
  await learn(row.id, known).catch(() => {})
  const { thumbOf } = await import('./thumb')
  const thumb = await thumbOf(row.blob, row.kind)
  if (thumb) await learn(row.id, { thumb }).catch(() => {})
  const got = await spot
  if (got) await learn(row.id, { spot: got }).catch(() => {})
  const { shaOf } = await import('./sha')
  const sha = await shaOf(row.blob).catch(() => '')
  if (sha) await learn(row.id, { sha }).catch(() => {})
}
/** The app was closed right after a photograph. What was not finished then is finished now. */
export async function finishOld(journey: string) {
  const { rows } = await readBook(journey)
  for (const r of rows) {
    if (r.sha && r.thumb) continue
    const { thumbOf } = await import('./thumb')
    const { shaOf } = await import('./sha')
    const thumb = r.thumb ? null : await thumbOf(r.blob, r.kind)
    const sha = r.sha || (await shaOf(r.blob).catch(() => ''))
    await learn(r.id, { ...(thumb ? { thumb } : {}), ...(sha ? { sha } : {}) }).catch(() => {})
  }
}
export async function dropProof(id: string) {
  await shelf.proof.delete(id)
  await facts.facts.delete(id).catch(() => {})
}
