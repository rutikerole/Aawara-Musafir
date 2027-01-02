import { inBag } from './bag'
import { type AawaraDB, db, keep, newId, type PaperRow, second, type TicketRow, type TicketStatus } from './db'
import { addFile } from './journal'
import { saveTicket, type TicketFor, ticketId } from './tickets'

/**
 * A PNR typed in the second before the phone dies must not be lost. Each key goes to a synchronous copy first,
 * then to the database. Whatever is still in the copy when the app opens never got there, so it is written then.
 */
const T = inBag('aawara.typed.')
type Typed = { at: number; value: string } & (
  | { kind: 'ticket'; of: TicketFor; field: 'pnr' | 'note' | 'status' | 'board' | 'boardAt' }
  | { kind: 'paper'; label: string }
)
type Where = { kind: 'ticket'; of: Pick<TicketFor, 'legId' | 'option'>; field: string } | { kind: 'paper'; label: string }
const keyOf = (t: Where) => T + (t.kind === 'ticket' ? `t.${t.of.legId}.${t.of.option}.${t.field}` : `p.${t.label}`)

/** `still`: asked inside the step itself. If another window has typed on since, this older text stays out. */
const write = (t: Typed, d: AawaraDB, still = () => true) =>
  t.kind === 'ticket'
    ? saveTicket(
        t.of,
        () => (!still() ? {} : t.field === 'status' ? { status: t.value as TicketStatus, date: t.of.date } : { [t.field]: t.value }),
        d,
      )
    : savePaper(t.label, (p) => (still() ? { number: t.value } : { number: p.number }), d)
/** What he typed and the database would not take. It is shown as typed, and written as soon as there is room. */
export function waiting(t: Where): string | undefined {
  try {
    return (JSON.parse(second?.getItem(keyOf(t)) ?? 'null') as Typed | null)?.value
  } catch {
    return undefined
  }
}

const waitingKeys = () => Array.from({ length: second?.length ?? 0 }, (_, i) => second?.key(i) ?? '').filter((x) => x.startsWith(T))
export async function saveTyped(t: Typed, d: AawaraDB = db) {
  const k = keyOf(t)
  const s = JSON.stringify(t)
  try {
    second?.setItem(k, s)
  } catch {
    /* the database is the first home anyway */
  }
  await write(t, d)
  if (second?.getItem(k) === s) second.removeItem(k)
}
export async function replayTyped(d: AawaraDB = db) {
  const s = second
  if (!s) return
  for (const k of waitingKeys()) {
    try {
      const raw = s.getItem(k) as string
      await write(JSON.parse(raw) as Typed, d, () => s.getItem(k) === raw)
      if (s.getItem(k) === raw) s.removeItem(k)
    } catch {
      /* stays there for the next time */
    }
  }
}

/** Tickets and papers with everything he typed, also what the full phone has not taken yet. For the backup. */
export function withTyped(tickets: TicketRow[], papers: PaperRow[]): { tickets: TicketRow[]; papers: PaperRow[] } {
  const t = new Map(tickets.map((x) => [x.id, x]))
  const p = new Map(papers.map((x) => [x.label, x]))
  for (const k of waitingKeys()) {
    let w: Typed
    try {
      w = JSON.parse(second?.getItem(k) ?? '') as Typed
      if (typeof w.value !== 'string') continue
    } catch {
      continue
    }
    if (w.kind === 'ticket') {
      const id = ticketId(w.of.legId, w.of.option)
      const was = t.get(id) ?? { id, ...w.of, status: 'to-book' as const, pnr: '', note: '', costInr: null, files: [], updatedAt: 0 }
      t.set(id, { ...was, [w.field]: w.value, updatedAt: Math.max(w.at, was.updatedAt + 1) } as TicketRow)
    } else if (w.kind === 'paper') {
      const was = p.get(w.label) ?? { id: newId(), label: w.label, number: '', fileIds: [], updatedAt: 0 }
      p.set(w.label, { ...was, number: w.value, updatedAt: Math.max(w.at, was.updatedAt + 1) })
    }
  }
  return { tickets: [...t.values()], papers: [...p.values()] }
}

type Paper = Pick<PaperRow, 'number' | 'fileIds' | 'was'>
/** Reads what is there at that moment, so two quick changes can never undo each other. */
export const savePaper = (label: string, patch: (p: Paper) => Partial<Paper>, d: AawaraDB = db) => keep(() => putPaper(label, patch, d), d)
const putPaper = (label: string, patch: (p: Paper) => Partial<Paper>, d: AawaraDB) =>
  d.transaction('rw', d.papers, async () => {
    const old = (await d.papers.toArray()).find((r) => r.label === label)
    const was = { ...old, number: old?.number ?? '', fileIds: old?.fileIds ?? [] }
    await d.papers.put({ ...was, id: old?.id ?? newId(), label, ...patch(was), updatedAt: Math.max(Date.now(), (old?.updatedAt ?? 0) + 1) })
  })
/** The picture and the paper that points to it are one step. */
export const attachPaper = (label: string, f: Blob, name: string, d: AawaraDB = db) =>
  addFile(f, name, d, undefined, { in: [d.papers], do: (id) => putPaper(label, (p) => ({ fileIds: [...p.fileIds, id] }), d) })
