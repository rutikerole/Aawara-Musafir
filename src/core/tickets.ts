import { type AawaraDB, db, keep, type TicketRow, type TicketStatus } from './db'
import { addFile } from './journal'

/** One ticket for one train on one leg, always under the same name, so two quick taps can never make two of them. */
export const ticketId = (legId: string, option: number) => `t-${legId}-${option}`
const RANK: TicketStatus[] = ['to-book', 'cancelled', 'not-needed', 'waitlisted', 'booked']

/** The ticket for this train. Should there ever be several records of it, nothing in any of them is dropped. */
export function ticketOf(tickets: TicketRow[], legId: string, option: number): TicketRow | undefined {
  const [first, ...rest] = tickets.filter((t) => t.legId === legId && t.option === option).sort((a, b) => b.updatedAt - a.updatedAt)
  if (!first || !rest.length) return first
  return rest.reduce(
    (a, b) => ({
      ...a,
      pnr: a.pnr || b.pnr,
      note: a.note || b.note,
      files: [...new Set([...a.files, ...b.files])],
      gone: [...new Set([...(a.gone ?? []), ...(b.gone ?? [])])],
      status: RANK.indexOf(b.status) > RANK.indexOf(a.status) ? b.status : a.status,
    }),
    first,
  )
}

/** Two records of one ticket, from two phones or from before and after. The later one is right, but nothing that only the other has is lost. */
export function mergeTickets(a: TicketRow, b: TicketRow): TicketRow {
  const [late, early] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a]
  const known = new Set([...late.files, ...(late.gone ?? [])])
  const extra = early.files.filter((f) => !known.has(f))
  const files = [...late.files, ...extra]
  const gone = [...new Set([...(late.gone ?? []), ...(early.gone ?? [])])].filter((f) => !files.includes(f))
  // The later record never knew this file or number, so it was begun afresh somewhere else. Its "not yet" is no answer.
  const afresh = extra.length > 0 || (!late.pnr && Boolean(early.pnr))
  return {
    ...late,
    pnr: late.pnr || early.pnr,
    note: late.note || early.note,
    files,
    ...(gone.length ? { gone } : {}),
    status: afresh && late.status === 'to-book' ? early.status : late.status,
  }
}

export interface TicketFor {
  legId: string
  option: number
  title: string
  date: string
}
type Patch = Partial<TicketRow> | ((t: TicketRow) => Partial<TicketRow>)
/** Reads the ticket as it is on the phone right now, changes only what was asked, and writes it back, as one step. */
export const saveTicket = (of: TicketFor, patch: Patch, d: AawaraDB = db) => keep(() => putTicket(of, patch, d), d)
function putTicket(of: TicketFor, patch: Patch, d: AawaraDB) {
  return d.transaction('rw', d.tickets, async () => {
    const id = ticketId(of.legId, of.option)
    const rows = await d.tickets.where('legId').equals(of.legId).toArray()
    const old: TicketRow = ticketOf(rows, of.legId, of.option) ?? {
      id,
      legId: of.legId,
      title: of.title,
      date: of.date,
      status: 'to-book',
      pnr: '',
      note: '',
      costInr: null,
      option: of.option,
      files: [],
      updatedAt: 0,
    }
    await d.tickets.put({
      ...old,
      ...(typeof patch === 'function' ? patch(old) : patch),
      id,
      // A phone whose clock was set back must not make today's change look older than yesterday's.
      updatedAt: Math.max(Date.now(), old.updatedAt + 1),
    })
    await d.tickets.bulkDelete(rows.filter((r) => r.option === of.option && r.id !== id).map((r) => r.id))
  })
}
/** The file and the ticket that points to it are one step. A file no ticket points to is a lost ticket. */
export const attachTicket = (of: TicketFor, f: Blob, name: string, d: AawaraDB = db) =>
  addFile(f, name, d, undefined, {
    in: [d.tickets],
    do: (id) =>
      putTicket(
        of,
        (x) => ({
          files: [...x.files, id],
          ...(x.status === 'to-book' || x.status === 'cancelled' ? { status: 'booked', date: of.date } : {}),
        }),
        d,
      ),
  })
/** What was saved under one train turns out to belong to another. */
export const moveTicket = (from: TicketFor, to: TicketFor, d: AawaraDB = db) => keep(() => move(from, to, d), d)
function move(from: TicketFor, to: TicketFor, d: AawaraDB) {
  return d.transaction('rw', d.tickets, async () => {
    const rows = await d.tickets.where('legId').equals(from.legId).toArray()
    const t = ticketOf(rows, from.legId, from.option)
    if (!t) return
    await putTicket(
      to,
      (x) => ({
        pnr: x.pnr || t.pnr,
        note: x.note || t.note,
        files: [...new Set([...x.files, ...t.files])],
        gone: [...new Set([...(x.gone ?? []), ...(t.gone ?? [])])],
        status: 'booked',
        date: to.date,
      }),
      d,
    )
    await d.tickets.bulkDelete(rows.filter((r) => r.option === from.option).map((r) => r.id))
  })
}
