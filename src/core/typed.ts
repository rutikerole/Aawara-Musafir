import { type AawaraDB, db, newId, type TicketStatus } from './db'
import { saveTicket, type TicketFor } from './tickets'

/**
 * A PNR typed in the second before the phone dies must not be lost. Each key goes to a synchronous copy first,
 * then to the database. Whatever is still in the copy when the app opens never got there, so it is written then.
 */
const T = 'aawara.typed.'
type Typed = { at: number; value: string } & (
  | { kind: 'ticket'; of: TicketFor; field: 'pnr' | 'note' | 'status' }
  | { kind: 'paper'; label: string }
)
const keyOf = (t: Typed) => T + (t.kind === 'ticket' ? `t.${t.of.legId}.${t.of.option}.${t.field}` : `p.${t.label}`)
const store = () => (typeof localStorage === 'undefined' ? null : localStorage)

const write = (t: Typed, d: AawaraDB) =>
  t.kind === 'ticket'
    ? saveTicket(t.of, t.field === 'status' ? { status: t.value as TicketStatus, date: t.of.date } : { [t.field]: t.value }, d)
    : savePaper(t.label, { number: t.value }, d)

export async function saveTyped(t: Typed, d: AawaraDB = db) {
  const k = keyOf(t)
  const s = JSON.stringify(t)
  try {
    store()?.setItem(k, s)
  } catch {
    /* the database is the first home anyway */
  }
  await write(t, d)
  if (store()?.getItem(k) === s) store()?.removeItem(k)
}
export async function replayTyped(d: AawaraDB = db) {
  const s = store()
  if (!s) return
  for (const k of Array.from({ length: s.length }, (_, i) => s.key(i) ?? '').filter((x) => x.startsWith(T))) {
    try {
      const raw = s.getItem(k) as string
      await write(JSON.parse(raw) as Typed, d)
      if (s.getItem(k) === raw) s.removeItem(k)
    } catch {
      /* stays there for the next time */
    }
  }
}

/** Reads what is there at that moment, so two quick changes can never undo each other. */
export const savePaper = (label: string, patch: { number: string } | ((fileIds: string[]) => string[]), d: AawaraDB = db) =>
  d.transaction('rw', d.papers, async () => {
    const old = (await d.papers.toArray()).find((r) => r.label === label)
    await d.papers.put({
      id: old?.id ?? newId(),
      label,
      number: typeof patch === 'function' ? (old?.number ?? '') : patch.number,
      fileIds: typeof patch === 'function' ? patch(old?.fileIds ?? []) : (old?.fileIds ?? []),
      updatedAt: Date.now(),
    })
  })
