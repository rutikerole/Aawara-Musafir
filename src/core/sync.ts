import { makeBackup, openBackup, restore } from './backup'
import { now } from './clock'
import { cleanCode, utf8 } from './crypto'
import { db, kvGet, kvSet } from './db'
import { copyPages } from './journal'
import type { Plan } from './planner'
import { makeTrail } from './publish'

/**
 * One phrase does two jobs. A hash of it, sent as a token, says "this is me". The phrase itself locks the data on the phone
 * and never leaves it. The server stores a hash of the token, so even a stolen server opens nothing.
 */
const hex = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(s))), (b) => b.toString(16).padStart(2, '0')).join('')
export const tokenOf = (phrase: string) => hex(`aawara-token:${cleanCode(phrase)}`)
export interface Server {
  sync: boolean
  publish: boolean
}
export async function serverStatus(): Promise<Server | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null
  try {
    const r = await fetch('/api/status')
    return r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Server) : null
  } catch {
    return null
  }
}
const PART = 3_500_000
const call = async (url: string, phrase: string, init: RequestInit = {}) => {
  const r = await fetch(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${await tokenOf(phrase)}` } })
  if (r.status === 401) throw new Error('That phrase does not open this box.')
  if (r.status === 503) throw new Error('Sync is switched off on the server.')
  return r
}
interface Manifest {
  id: string | null
  of: number
  at: number
}
/** Brings in whatever the other device wrote (nothing is ever overwritten or lost), then leaves one fresh sealed copy. */
export async function syncNow(phrase: string, again = true): Promise<{ pages: number; at: number }> {
  const m = (await (await call('/api/sync', phrase)).json()) as Manifest
  const seen = (await kvGet<string>('syncSeen')) ?? ''
  let pages = 0
  if (m.id && m.id !== seen) {
    const parts: Blob[] = []
    for (let i = 0; i < m.of; i++) {
      const r = await call(`/api/sync?id=${m.id}&part=${i}`, phrase)
      if (!r.ok) throw new Error('The copy on the server is incomplete. Nothing was changed.')
      parts.push(await r.blob())
    }
    const box = await openBackup(new Blob(parts), phrase)
    const res = await restore(box)
    await copyPages().catch(() => {})
    pages = res.pages
    // What did not come in here would be missing from the next copy too, and the next copy takes the place of this one.
    if (res.left)
      throw new Error(
        `Every page and ticket came over, but ${res.left} photos or files found no room here. The copy on the server stays as it is. Free some space, then sync again.`,
      )
    if (box.check.damaged.length)
      throw new Error(
        'Part of the copy on the server is damaged. What could be read is here. Sync once on the other device, then here again.',
      )
  }
  const box = await makeBackup(phrase)
  const id = `${Date.now().toString(36)}${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`
  const of = Math.ceil(box.size / PART)
  for (let i = 0; i < of; i++) {
    const r = await call(`/api/sync?id=${id}&part=${i}&of=${of}`, phrase, { method: 'PUT', body: box.slice(i * PART, (i + 1) * PART) })
    if (!r.ok) throw new Error('The signal broke. Nothing was lost; try again later.')
  }
  const end = await call(`/api/sync?id=${id}&part=${of}&of=${of}&seen=${m.id ?? ''}`, phrase, { method: 'PUT' })
  if (end.status === 409 && again) return syncNow(phrase, false)
  if (!end.ok) throw new Error('The server did not keep the copy. Try again.')
  await kvSet('syncSeen', id)
  await kvSet('syncAt', now())
  return { pages, at: now() }
}

/** Puts marked pages on the public road. The 24-hour rule is applied here, and again by the server. */
export async function publishNow(phrase: string, plan: Plan): Promise<{ pages: number; waiting: number }> {
  const all = await db.journal.toArray()
  const marked = all.filter((e) => e.publishedAt)
  const url = new Map<string, string>()
  const draft = makeTrail(marked, plan, now(), (id) => id)
  const need = new Set(draft.pages.flatMap((p) => p.photos.map((f) => f.src)))
  for (const fid of need) {
    const f = await db.files.get(fid)
    if (!f) continue
    // A name that says nothing about the file it came from.
    const id = (await hex(`photo:${fid}:${cleanCode(phrase)}`)).slice(0, 32)
    const r = await call(`/api/photo?id=${id}`, phrase, { method: 'PUT', body: f.blob })
    if (!r.ok) throw new Error('A photograph did not go through. Try again.')
    url.set(fid, `/api/photo?id=${id}`)
  }
  const trail = makeTrail(marked, plan, now(), (id) => url.get(id))
  const r = await call('/api/trail', phrase, { method: 'PUT', body: JSON.stringify(trail) })
  if (!r.ok) throw new Error('The pages did not go through. Try again.')
  await kvSet('publishedOn', now())
  return { pages: trail.pages.length, waiting: marked.length - trail.pages.length }
}
