import { type AawaraDB, db, keep, type Paper, type TicketRow, type TicketStatus } from './db'
import { addFile } from './journal'
import type { LegOption, TripPack } from './types'

/** One ticket for one train on one leg, always under the same name, so two quick taps can never make two of them. */
export const ticketId = (legId: string, option: number) => `t-${legId}-${option}`
const RANK: TicketStatus[] = ['to-book', 'cancelled', 'not-needed', 'waitlisted', 'booked']

const sameNo = (a: string) => a.replace(/[\s-]/g, '').toUpperCase()
const isLive = (p: Pick<Paper, 'status'>) => p.status === 'booked' || p.status === 'waitlisted'
const paperOf = ({ pnr, status, date, note, costInr }: TicketRow): Paper => ({ pnr, status, date, note, costInr })
/** Each number once. The later word on it counts, and nothing that only the earlier one knew is lost. */
const each = (list: Paper[]): Paper[] => {
  const out = new Map<string, Paper>()
  for (const p of list) {
    const k = sameNo(p.pnr)
    const was = out.get(k)
    out.set(k, was ? { ...was, ...p, note: p.note || was.note, costInr: p.costInr ?? was.costInr } : p)
  }
  return [...out.values()]
}
/** The ticket he can board with on that day in front, the others behind it. */
export function forDay(t: TicketRow, date: string): TicketRow {
  if (!t.more?.length) return t
  const worth = (p: Paper) => (isLive(p) ? (p.date === date ? 10 : 5) + (p.status === 'booked' ? 1 : 0) : 0)
  const all = each([...t.more, paperOf(t)])
  const mine = sameNo(t.pnr)
  const best = all.reduce((a, b) => (worth(b) > worth(a) || (worth(b) === worth(a) && sameNo(b.pnr) === mine) ? b : a))
  return { ...t, ...best, more: all.filter((p) => p !== best) }
}
/** One more ticket for this ride. Only the same number, or one that had none yet, is the same ticket. */
export function addPaper(t: TicketRow, p: Paper, date: string): TicketRow {
  const empty = !t.pnr.trim() && !isLive(t)
  const same = !p.pnr.trim() || !t.pnr.trim() || sameNo(t.pnr) === sameNo(p.pnr)
  if (empty || (same && (!isLive(t) || t.date === p.date || sameNo(t.pnr) === sameNo(p.pnr))))
    return forDay({ ...t, ...p, pnr: p.pnr || t.pnr, note: p.note || t.note, costInr: p.costInr ?? t.costInr }, date)
  return forDay({ ...t, more: each([...(t.more ?? []), p]) }, date)
}
/** What two records know of other tickets, and the number of the one that steps back. */
const moreOf = (front: TicketRow, back: TicketRow) => {
  const own = sameNo(front.pnr)
  const two = back.pnr.trim() && own && sameNo(back.pnr) !== own
  const more = each([...(back.more ?? []), ...(two ? [paperOf(back)] : []), ...(front.more ?? [])]).filter((p) => sameNo(p.pnr) !== own)
  return more.length ? { more } : {}
}

/** Where he gets on, and when he is there: from the first ticket that knows it. */
const at = (a: TicketRow, b: TicketRow) => {
  const board = a.board || b.board
  const boardAt = a.boardAt || b.boardAt
  const arrives = a.arrives || b.arrives
  const way = a.way ?? b.way
  return { ...(board ? { board } : {}), ...(boardAt ? { boardAt } : {}), ...(arrives ? { arrives } : {}), ...(way ? { way } : {}) }
}
/**
 * The plan with the corner and the hour his ticket names. The list of the bus company says when it leaves its first stop,
 * and that may be another part of the town, an hour earlier or later.
 */
export function boarding(pack: TripPack, tickets: TicketRow[]): TripPack {
  const mine = tickets.filter((t) => t.legId && (t.board?.trim() || /^\d\d:\d\d$/.test(t.boardAt ?? '')) && t.status !== 'cancelled')
  if (!mine.length) return pack
  const to = (legId: string, o: LegOption, i: number): LegOption => {
    const t = ticketOf(mine, legId, i)
    if (!t) return o
    const from = t.board?.trim() ? { ...o.from, name: t.board.trim(), code: null, typed: true } : o.from
    // Nobody could tell me its hour, and his ticket can. What came after it was planned without that hour.
    if (!o.dep && /^\d\d:\d\d$/.test(t.boardAt ?? ''))
      return { ...o, from, dep: t.boardAt as string, onTicket: true, ...(o.onward ? { onward: { to: o.onward.to } } : {}) }
    const [h = 0, m = 0] = (t.boardAt ?? '').split(':').map(Number)
    const [dh = 0, dm = 0] = (o.dep ?? '').split(':').map(Number)
    let off = h * 60 + m - (dh * 60 + dm)
    if (off < -720) off += 1440
    if (off > 720) off -= 1440
    // Hours away from the bus he chose is a slip of the thumb, not a boarding time.
    if (!t.boardAt || !o.dep || Math.abs(off) > 240) return { ...o, from }
    const early = (h * 60 + m - 20 + 1440) % 1440
    const day = Math.floor((dh * 60 + dm + off) / 1440)
    return {
      ...o,
      from,
      dep: t.boardAt,
      ...(off ? { onTicket: true as const } : {}),
      depDayOffset: (o.depDayOffset ?? 0) + day,
      ...(o.arrDayOffset || day ? { arrDayOffset: (o.arrDayOffset ?? 0) - day } : {}),
      // Twenty minutes are enough at a bus stop. A train or a flight keeps its own margin.
      ...(o.mode === 'bus'
        ? { there: `${String(Math.floor(early / 60)).padStart(2, '0')}:${String(early % 60).padStart(2, '0')}` }
        : { there: undefined }),
    }
  }
  const legs = new Set(mine.map((t) => t.legId))
  return {
    ...pack,
    legs: pack.legs.map((l) =>
      legs.has(l.id) ? { ...l, primary: to(l.id, l.primary, 0), planB: l.planB.map((o, i) => to(l.id, o, i + 1)) } : l,
    ),
  }
}

/** The ticket for this train. Should there ever be several records of it, nothing in any of them is dropped. */
export function ticketOf(tickets: TicketRow[], legId: string, option: number): TicketRow | undefined {
  const [first, ...rest] = tickets.filter((t) => t.legId === legId && t.option === option).sort((a, b) => b.updatedAt - a.updatedAt)
  if (!first || !rest.length) return first
  return rest.reduce(
    (a, b) => ({
      ...a,
      pnr: a.pnr || b.pnr,
      note: a.note || b.note,
      ...at(a, b),
      files: [...new Set([...a.files, ...b.files])],
      gone: [...new Set([...(a.gone ?? []), ...(b.gone ?? [])])],
      status: RANK.indexOf(b.status) > RANK.indexOf(a.status) ? b.status : a.status,
      ...moreOf(a, b),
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
    ...at(late, early),
    files,
    ...(gone.length ? { gone } : {}),
    ...moreOf(late, early),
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
    const found = ticketOf(rows, of.legId, of.option)
    const old: TicketRow = (found && forDay(found, of.date)) ?? {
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
        ...at(x, t),
        files: [...new Set([...x.files, ...t.files])],
        gone: [...new Set([...(x.gone ?? []), ...(t.gone ?? [])])],
        status: 'booked',
        date: to.date,
        // Two numbers are two tickets. The one that was here already stays what it was.
        ...(x.pnr && t.pnr && sameNo(x.pnr) !== sameNo(t.pnr)
          ? { ...paperOf(x), ...moreOf(x, t) }
          : moreOf({ ...x, pnr: x.pnr || t.pnr }, t)),
      }),
      d,
    )
    await d.tickets.bulkDelete(rows.filter((r) => r.option === from.option).map((r) => r.id))
  })
}
