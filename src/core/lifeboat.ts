import { inBag } from './bag'
import { fromB64u, gunzip, gzip, text, toB64u, utf8 } from './crypto'
import { type AawaraDB, db, second } from './db'
import type { TripPack } from './types'

/**
 * The database is one file on the phone, and a phone with no room left can throw it away whole.
 * So everything small enough is also kept in a second, separate place: the plan, the ticket numbers, the paper numbers,
 * the money, the body log and the ticks. The words of the journal have their own copy (see journal.ts).
 * Photos and files are too big for this. Only a backup holds those twice.
 */
const PLAN = inBag('aawara.boat.plan')
const REST = inBag('aawara.boat.rest')
const TABLES = ['tickets', 'papers', 'money', 'body', 'checks'] as const
const KV = ['ops', 'opsPast', 'opsAt', 'thrown', 'unticked', 'recovery', 'backupAt', 'syncPhrase', 'beds']

type Rows = Partial<Record<(typeof TABLES)[number] | 'kv', unknown[]>>
export interface Boat {
  pack: TripPack
  rows: Rows
}

export async function keepPlan(p: TripPack) {
  try {
    second?.setItem(PLAN, toB64u(await gzip(utf8(JSON.stringify(p)))))
  } catch {
    /* no room for a second copy: the first one stands */
  }
}
export async function readRest(d: AawaraDB = db): Promise<Rows> {
  const rows: Rows = {}
  for (const t of TABLES) rows[t] = await d.table(t).toArray()
  rows.kv = (await d.kv.bulkGet(KV)).filter(Boolean)
  return rows
}
export function keepRest(rows: Rows) {
  try {
    second?.setItem(REST, JSON.stringify(rows))
  } catch {
    /* as above */
  }
}
/** Words come first. If the second place is full too, the copy of the plan makes room for them. */
export function leaveBoat() {
  second?.removeItem(PLAN)
  second?.removeItem(REST)
}
export async function readBoat(): Promise<Boat | null> {
  const p = second?.getItem(PLAN)
  if (!p) return null
  try {
    const pack = JSON.parse(text(await gunzip(fromB64u(p)))) as TripPack
    let rows: Rows = {}
    try {
      rows = JSON.parse(second?.getItem(REST) ?? '{}') as Rows
    } catch {
      /* the plan alone is still worth having */
    }
    return { pack, rows }
  } catch {
    return null
  }
}
/** Puts everything back into an empty database. Whatever is already there is newer, and stays. */
export async function climbBack(b: Boat, d: AawaraDB = db): Promise<boolean> {
  // A database that is stuck must not keep him from seeing the copy.
  return Promise.race([climb(b, d), new Promise<false>((r) => setTimeout(r, 1000, false))])
}
async function climb(b: Boat, d: AawaraDB): Promise<boolean> {
  try {
    await d.transaction('rw', [d.kv, ...TABLES.map((t) => d.table(t))], async () => {
      for (const t of TABLES) {
        const have = new Set(await d.table(t).toCollection().primaryKeys())
        const key = t === 'body' || t === 'money' ? 'key' : 'id'
        for (const r of (b.rows[t] ?? []) as Record<string, string>[]) if (!have.has(r[key] as string)) await d.table(t).put(r)
      }
      for (const r of (b.rows.kv ?? []) as { k: string; v: unknown }[]) if (!(await d.kv.get(r.k))) await d.kv.put(r)
      if (!(await d.kv.get('pack'))) await d.kv.put({ k: 'pack', v: b.pack })
    })
    return true
  } catch {
    return false
  }
}
