import { bookings } from './bookings'
import { type Carried, carry, type Saved } from './carry'
import { daysBetween, istToMs } from './clock'
import { fromB64u, gunzip, text, unseal } from './crypto'
import { type AawaraDB, db, keep, Said } from './db'
import { keepPlan } from './lifeboat'
import { markOf } from './mark'
import { buildPlan, moments, nightAt, type PlanOp } from './planner'
import { STATE_CODES, type TripPack } from './types'

/** Refuses a pack that is damaged or from something else, instead of showing a half-empty plan. */
export function checkPack(x: unknown): TripPack {
  try {
    return look(x as TripPack)
  } catch (e) {
    // A hole where a day or a journey should be is said in words, not as a line of code.
    throw (e as Error).constructor === Error ? e : new Error(DAMAGED)
  }
}
const DAMAGED = 'This trip file is damaged or cut off. Your old plan is unchanged.'
const parse = (s: string): unknown => {
  try {
    return JSON.parse(s)
  } catch {
    throw new Error(DAMAGED)
  }
}
function look(p: TripPack): TripPack {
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
  const words = await gunzip(plain).catch(() => {
    throw new Error(DAMAGED)
  })
  return checkPack(parse(text(words)))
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
  if (b[0] === 0x7b) return checkPack(parse(text(b)))
  const nl = b.indexOf(10)
  if (nl !== 43) throw new Error('This is not a trip pack.')
  return openPack(b.slice(nl + 1), text(b.slice(0, nl)))
}
/** Reads everything that hangs on the numbers of a trip file. Call it inside a step that covers these tables. */
export async function readSaved(d: AawaraDB): Promise<Saved> {
  const kv = async (k: string) => (await d.kv.get(k))?.v
  return {
    tickets: await d.tickets.toArray(),
    ops: ((await kv('ops')) as PlanOp[]) ?? [],
    opsPast: ((await kv('opsPast')) as PlanOp[][]) ?? [],
    checks: await d.checks.toArray(),
    beds: ((await kv('beds')) as Saved['beds']) ?? {},
  }
}
/** Walks through the whole trip once, so a plan that would break a screen is found out here and not on a platform. */
export function rehearse(p: TripPack, s: Pick<Saved, 'ops' | 'tickets'>) {
  try {
    const plan = buildPlan(p, s.ops)
    const line = moments(p, plan)
    for (const d of plan.days) {
      const at = istToMs(d.date, '12:00')
      nightAt(p, plan, line, at)
      bookings(p, plan, s.tickets, at)
    }
  } catch {
    throw new Said('This plan does not open on this phone. Your old plan is unchanged.')
  }
}
/**
 * Puts a trip file in place of the one before. Tickets, changes, ticks and hotels move with it, all in one step.
 * The plan before stays on the phone, so there is a way back. Returns what he should know.
 */
/** `own`: he changed the plan himself. Then the way back is in his history, and the trip file before this one is left as it is. */
export async function savePack(p: TripPack, d: AawaraDB = db, fix?: (c: Carried, mine: Saved) => void, own = false): Promise<string[]> {
  // A plan he has changed has another mark. So the mark of the trip file is kept from before the first change.
  const mark = p.mine ? await tripMark(d) : await markOf(p)
  const news = await keep(
    () =>
      d.transaction('rw', d.kv, d.tickets, d.checks, d.journal, async () => {
        const old = (await d.kv.get('pack'))?.v as TripPack | undefined
        const mine = await readSaved(d)
        const c: Carried = old ? carry(old, p, mine) : { ...mine, news: [] }
        fix?.(c, mine)
        rehearse(p, c)
        if (old) await writeSaved(d, c)
        if (old && !own && old.builtAt !== p.builtAt) {
          const opsAt = (await d.kv.get('opsAt'))?.v
          await d.kv.put({ k: 'packBefore', v: { pack: old, saved: mine, opsAt } satisfies Before })
        }
        // Pages hang on their date. Only the number of the day can change.
        if (old && old.startDate !== p.startDate)
          await d.journal.toCollection().modify((e) => {
            e.day = daysBetween(p.startDate, e.id) + 1
          })
        await d.kv.put({ k: 'pack', v: p })
        if (mark) await d.kv.put({ k: 'tripMark', v: mark })
        if (c.news.length) await d.kv.put({ k: 'packNews', v: c.news })
        else await d.kv.delete('packNews')
        return c.news
      }),
    d,
    30_000,
  )
  await keepPlan(p)
  return news
}
/** The mark of the trip file this phone was given, also after he has changed the plan. null: no trip, or nobody knows any more. */
export async function tripMark(d: AawaraDB = db): Promise<string | null> {
  const kept = (await d.kv.get('tripMark'))?.v
  if (typeof kept === 'string') return kept
  const p = (await d.kv.get('pack'))?.v as TripPack | undefined
  return p && !p.mine ? markOf(p) : null
}
interface Before {
  pack: TripPack
  saved: Saved
  opsAt: unknown
}
export async function writeSaved(d: AawaraDB, s: Saved) {
  await d.tickets.clear()
  await d.tickets.bulkPut(s.tickets)
  await d.checks.clear()
  await d.checks.bulkPut(s.checks)
  await d.kv.bulkPut([
    { k: 'ops', v: s.ops },
    { k: 'opsPast', v: s.opsPast },
    { k: 'beds', v: s.beds },
  ])
}
/** True if this trip file was made before the one on the phone. */
export async function isOlder(p: TripPack, d: AawaraDB = db): Promise<boolean> {
  const old = (await d.kv.get('pack'))?.v as TripPack | undefined
  return Boolean(old && old.builtAt > p.builtAt)
}
/** Back to the trip file before this one. Whatever he saved since then comes along. */
export async function packBack(d: AawaraDB = db): Promise<boolean> {
  const was = (await d.kv.get('packBefore'))?.v as Before | undefined
  if (!was) return false
  const same = (await d.kv.get('opsAt'))?.v === was.opsAt
  await savePack(was.pack, d, (c) => {
    // What the newer plan had no place for has its place again.
    if (same) Object.assign(c, { ops: was.saved.ops, opsPast: was.saved.opsPast })
    c.beds = { ...was.saved.beds, ...c.beds }
    const have = new Set(c.checks.map((x) => x.id))
    c.checks.push(...was.saved.checks.filter((x) => !have.has(x.id)))
    if (same) c.news = []
  })
  return true
}
