import { type AawaraDB, db, type TicketRow, type TicketStatus } from './db'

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

export interface TicketFor {
  legId: string
  option: number
  title: string
  date: string
}
/** Reads the ticket as it is on the phone right now, changes only what was asked, and writes it back, as one step. */
export function saveTicket(of: TicketFor, patch: Partial<TicketRow> | ((t: TicketRow) => Partial<TicketRow>), d: AawaraDB = db) {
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
    await d.tickets.put({ ...old, ...(typeof patch === 'function' ? patch(old) : patch), id, updatedAt: Date.now() })
    await d.tickets.bulkDelete(rows.filter((r) => r.option === of.option && r.id !== id).map((r) => r.id))
  })
}
/** What was saved under one train turns out to belong to another. */
export function moveTicket(from: TicketFor, to: TicketFor, d: AawaraDB = db) {
  return d.transaction('rw', d.tickets, async () => {
    const rows = await d.tickets.where('legId').equals(from.legId).toArray()
    const t = ticketOf(rows, from.legId, from.option)
    if (!t) return
    await saveTicket(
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
