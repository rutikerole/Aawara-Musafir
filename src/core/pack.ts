import { fromB64u, gunzip, text, unseal } from './crypto'
import { kvSet } from './db'
import { keepPlan } from './lifeboat'
import { STATE_CODES, type TripPack } from './types'

/** Refuses a pack that is damaged or from something else, instead of showing a half-empty plan. */
export function checkPack(x: unknown): TripPack {
  const p = x as TripPack
  if (p?.format !== 'aawara-pack' || !Array.isArray(p.days) || !p.days.length || !Array.isArray(p.legs))
    throw new Error('This is not a trip pack.')
  const lists = ['cuts', 'permits', 'fog', 'advisories', 'calendar', 'sources', 'problems', 'couldNotVerify', 'todo'] as const
  if (lists.some((k) => !Array.isArray(p[k])) || !p.verdict?.body || !p.budget || !/^\d{4}-\d{2}-\d{2}$/.test(p.startDate))
    throw new Error('Parts of this trip pack are missing. Your old plan is unchanged.')
  for (const l of p.legs)
    if (!l.id || !l.primary?.from || !l.primary.to || !l.primary.book || !Array.isArray(l.planB) || !Array.isArray(l.states))
      throw new Error(`The journey ${l.from ?? '?'} to ${l.to ?? '?'} in this pack is damaged.`)
  for (const d of p.days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !Array.isArray(d.timeline)) throw new Error(`Day ${d.day} in this pack is damaged.`)
    if (d.states.some((s) => !STATE_CODES.includes(s))) throw new Error(`Day ${d.day} names a state that does not exist.`)
  }
  return p
}
export async function openPack(bytes: Uint8Array<ArrayBuffer>, key: string): Promise<TripPack> {
  let plain: Uint8Array<ArrayBuffer>
  try {
    plain = await unseal(fromB64u(key), bytes)
  } catch {
    throw new Error('The key does not fit this pack. Scan the code again.')
  }
  return checkPack(JSON.parse(text(await gunzip(plain))))
}
/** The link is https://site/#pack=<id>.<key>. The part after # is never sent to any server. */
export function packLink(hash: string): { id: string; key: string } | null {
  const m = hash.match(/pack=([A-Za-z0-9_-]{8,})\.([A-Za-z0-9_-]{43})/)
  return m?.[1] && m[2] ? { id: m[1], key: m[2] } : null
}
export async function fetchPack(id: string, key: string): Promise<TripPack> {
  const r = await fetch(`/pack/${id}.bin`)
  if (!r.ok || r.headers.get('content-type')?.includes('text/html'))
    throw new Error('The trip pack is not on this site. Use the pack file instead.')
  return openPack(new Uint8Array(await r.arrayBuffer()), key)
}
/** A pack file is one line "key\n" followed by the sealed bytes, or plain JSON. */
export async function readPackFile(file: Blob): Promise<TripPack> {
  const b = new Uint8Array(await file.arrayBuffer())
  if (b[0] === 0x7b) return checkPack(JSON.parse(text(b)))
  const nl = b.indexOf(10)
  if (nl !== 43) throw new Error('This is not a trip pack.')
  return openPack(b.slice(nl + 1), text(b.slice(0, nl)))
}
export async function savePack(p: TripPack) {
  await kvSet('pack', p)
  await keepPlan(p)
}
