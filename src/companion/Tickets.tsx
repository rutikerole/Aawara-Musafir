import { Fragment, useEffect, useRef, useState } from 'react'
import { type BookingView, calendarFile } from '../core/bookings'
import { addDays, daysBetween, duration, istDate, istTime, now, prettyDate } from '../core/clock'
import { db, newId, type TicketRow, type TicketStatus, whyNot } from '../core/db'
import { dayWord, outOfReach, secondKey, secondTicket, unsaid } from '../core/glance'
import { oddFile } from '../core/journal'
import { inr } from '../core/money'
import {
  departure,
  hasLeft,
  leaves,
  legOf,
  notesOn,
  notThatDay,
  offKey,
  optionName,
  plainName,
  setCalled,
  setOption,
  strays,
  timeUnknown,
  whereAt,
  wrote,
} from '../core/planner'
import { daysLater, daysSay, goesToday } from '../core/rough'
import { addPaper, attachTicket, moveTicket, saveTicket, type TicketFor, ticketId } from '../core/tickets'
import { saveTyped, waiting } from '../core/typed'
import { FileCard } from '../ui/FileView'
import { shareOrSave, Top, toast, useTyped, Written } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { GOOD, siteOf, Ways } from './Fix'
import { OptionCard } from './PlanView'
import { setOps, tickAll, undoOps, useTrip } from './store'

export const ticketFor = (b: BookingView, option = b.optionIndex): TicketFor => ({
  legId: b.leg.id,
  option,
  title: `${b.leg.from} to ${b.leg.to}`,
  date: leaves([b.leg.primary, ...b.leg.planB][option] ?? b.option, b.sits),
})
/** The ride he still holds a seat on, when the one he uses now is cancelled. */
export const otherSeat = (b: BookingView, now: number): number | undefined =>
  b.others.find((o) => {
    const way = [b.leg.primary, ...b.leg.planB][o.option]
    return o.status === 'booked' && way && o.date === leaves(way, b.sits) && !hasLeft(o, way, now)
  })?.option
const AFTER = 12 * 3600_000
/** Late trains are normal, so for two hours after its time it still counts as the one he is on. */
const RIDING = 2 * 3600_000

/** `left`: he has said that he is there, or that he got there another way. */
const TODAY = 'Today'
const GROUPS: [string, (b: BookingView, now: number, left: boolean) => boolean][] = [
  [TODAY, (b, now) => goesToday(b, now)],
  ['On this one now', (b, now, left) => b.departs <= now && now < b.arrives + RIDING && !left],
  ['Book now', (b, now) => b.departs > now && b.urgency === 'now'],
  ['Book next', (b, now) => b.departs > now && b.urgency === 'soon'],
  ['Later', (b, now) => b.departs > now && b.urgency === 'later'],
  ['Buy there', (b, now) => b.departs > now && b.urgency === 'on-the-spot'],
  ['Have it', (b, now) => b.departs > now && b.urgency === 'done'],
  ['Just behind you', (b, now, left) => now >= b.arrives + RIDING || (left && b.departs <= now)],
]

/** The hour it really leaves: on paper, as he typed it in, or late as he told me. */
const hourOf = (b: BookingView) => {
  const { dep } = b.option
  if (!dep && !b.timed) return 'time ?'
  const real = istTime(b.departs)
  return dep && dep !== real ? `${real}, not ${dep}` : real
}
function Line({ b, now, wait, say }: { b: BookingView; now: number; wait?: boolean; say?: string }) {
  return (
    <li>
      <a {...link(`/tickets/${b.leg.id}`)}>
        <span className="t">
          <b>
            {b.leg.from} to {b.leg.to}
          </b>
          <span>{optionName(b.option)}</span>
          <span className={`say s-${b.urgency}`}>
            {say
              ? say
              : b.departs <= now && b.status !== 'booked'
                ? 'No ticket saved here'
                : wait && !/booked|waitlisted/.test(b.status)
                  ? 'Wait. First choose how you go on'
                  : b.say}
            {b.ticket?.pnr && b.status !== 'to-book' && `, ${b.ticket.pnr}`}
          </span>
        </span>
        <span className="d">
          {prettyDate(b.date)}
          <br />
          {hourOf(b)}
        </span>
      </a>
    </li>
  )
}

/** Held for a journey the plan dropped. Money sits in it, so it stays on top until he says it is cancelled. */
function useStrays() {
  const t = useTrip()
  const inPlan = new Set(t.bookings.map((b) => b.leg.id))
  return strays(t.tickets, inPlan).filter((x) => {
    const leg = legOf(t.pack, x.legId)
    return x.date >= t.today && !hasLeft(x, leg && [leg.primary, ...leg.planB][x.option], t.now)
  })
}
/** What he wrote or added for a journey that an older plan had. Not bought, so nothing to cancel, but it is his. */
const keptFromOld = (all: TicketRow[], shown: TicketRow[]) => all.filter((x) => x.legId?.startsWith('old-') && !shown.includes(x))
const sayWhy = (e: unknown) => {
  toast(whyNot(e))
  return false
}
const strayFor = (x: TicketRow): TicketFor => ({ legId: x.legId ?? '', option: x.option, title: x.title, date: x.date })
function Stray({ x }: { x: TicketRow }) {
  const { pack } = useTrip()
  const leg = legOf(pack, x.legId)
  const o = leg && [leg.primary, ...leg.planB][x.option]
  const cancelled = () =>
    saveTicket(strayFor(x), { status: 'cancelled' })
      .then(() => toast('Marked as cancelled.', () => saveTicket(strayFor(x), { status: x.status }).catch(sayWhy)))
      .catch(sayWhy)
  return (
    <section className="block warn-block">
      <p>
        <b>{x.title || (leg && `${leg.from} to ${leg.to}`)}</b>
        <br />
        {o && `${optionName(o)}, `}
        {prettyDate(x.date)}
        {x.pnr && `, ${x.pnr}`}
      </p>
      {x.note && <p>{x.note}</p>}
      {x.files.map((id) => (
        <FileCard key={id} id={id} />
      ))}
      <div className="row wrap">
        {(x.status === 'booked' || x.status === 'waitlisted') && (
          <button type="button" className="btn" onClick={cancelled}>
            I cancelled it
          </button>
        )}
        {o?.book.url && (
          <a className="btn" href={o.book.url} target="_blank" rel="noreferrer">
            Cancel on {o.book.where.split(/[ ,/(]/)[0]}
          </a>
        )}
      </div>
    </section>
  )
}

export function Tickets() {
  const t = useTrip()
  const extra = useStrays()
  const kept = keptFromOld(t.tickets, extra)
  const added = t.tickets.filter(
    (x) => x.legId?.startsWith('own-') && x.date >= addDays(t.today, -1) && !t.bookings.some((b) => b.leg.id === x.legId),
  )
  // A late train is still his train, so a ticket stays in front for half a day after it should have arrived.
  const live = t.bookings.filter((b) => !t.pack.home && b.arrives + AFTER > t.now)
  const old = t.bookings.filter((b) => t.pack.home || b.arrives + AFTER <= t.now)
  const far = outOfReach(t)
  const { riding } = whereAt(t.line, t.now, t.done)
  const over = (b: BookingView) =>
    riding?.leg?.id !== b.leg.id &&
    t.line.some(
      (m) =>
        m.leg?.id === b.leg.id &&
        // He told me how late it is, so its hour is the real one. The first page has him in the town by now.
        (t.done.has(m.key) || t.done.has(offKey(m)) || (Boolean(m.delay) && m.end <= t.now)),
    )
  const asked = unsaid(t.line, t.bookings, t.now, t.done)
  /** What only the timeline knows of a ride he is in the middle of. */
  const sayOf = (b: BookingView) => {
    if (asked?.leg?.id === b.leg.id) return 'Were you let on? Say it on the first page'
    const c = t.line.find((m) => m.leg?.id === b.leg.id)?.change
    return b.departs <= t.now && c?.leaves && !c.gone && t.now >= c.at && t.now < c.leaves
      ? `First part done. Next: ${dayWord(istDate(c.leaves), t.today)}, ${istTime(c.leaves)} from ${c.from ?? c.spot.name}`
      : undefined
  }
  const half = secondTicket(t.line, t.now, t.done)
  const count = (s: TicketStatus) => t.bookings.filter((b) => b.status === s).length
  const missing = live.filter((b) => b.departs > t.now && b.status === 'to-book' && b.urgency !== 'on-the-spot').length
  return (
    <main className="page">
      <Top title="Tickets" />
      <Told />
      <div className="trade">
        <div>
          <b>{count('booked')}</b>
          <small>booked</small>
        </div>
        <div>
          <b>{count('waitlisted')}</b>
          <small>waitlisted</small>
        </div>
        <div>
          <b>{missing}</b>
          <small>still missing</small>
        </div>
      </div>
      {!t.pack.home && (
        <button
          type="button"
          className="btn wide main"
          onClick={async () => {
            const r = await shareOrSave(
              new Blob([calendarFile(t.pack, t.plan, t.tickets, t.now)], { type: 'text/calendar' }),
              'aawara-alarms.ics',
              'Trip alarms',
            )
            if (r !== 'cancelled') toast('Open the file and add all events. They ring without signal.')
          }}
        >
          Put every alarm in my calendar
        </button>
      )}
      {extra.length > 0 && (
        <section className="block">
          <h3>Not in your plan any more. Cancel for the refund</h3>
          {extra.map((x) => (
            <Stray key={x.id} x={x} />
          ))}
        </section>
      )}
      {added.length > 0 && (
        <section className="block">
          <h3>You added these yourself</h3>
          {added.map((x) => (
            <Stray key={x.id} x={x} />
          ))}
        </section>
      )}
      {kept.length > 0 && (
        <details>
          <summary>From your old plan: {kept.length}</summary>
          {kept.map((x) => (
            <Stray key={x.id} x={x} />
          ))}
        </details>
      )}
      {half && (
        <section className="block stuck">
          <h3>The second ticket of a journey</h3>
          <p>
            <b>
              {half.from} to {half.to}
            </b>
            <br />
            {dayWord(istDate(half.leaves), t.today)}, {istTime(half.leaves)}. It is a ticket of its own. Book it now.
          </p>
          <button
            type="button"
            className="btn wide"
            onClick={async () => (await tickAll([`do.${secondKey(half.m)}`])) && toast('Good. Both halves are yours.')}
          >
            I have it
          </button>
        </section>
      )}
      {GROUPS.map(([name, test]) => {
        const list = live.filter((b) => (name === TODAY || !goesToday(b, t.now)) && test(b, t.now, over(b)))
        return list.length ? (
          <section key={name} className="block">
            <h3>{name}</h3>
            <ul className="tickets">
              {list.map((b) => (
                <Line key={b.leg.id} b={b} now={t.now} wait={far.has(b.leg.id)} say={sayOf(b)} />
              ))}
            </ul>
          </section>
        ) : null
      })}
      {!live.length && <p className="lead">No more tickets to think about. That is a good feeling.</p>}
      {old.length > 0 && (
        <details>
          <summary>Behind you: {old.length}</summary>
          <ul className="tickets">
            {[...old].reverse().map((b) => (
              <Line key={b.leg.id} b={b} now={t.now} wait={far.has(b.leg.id)} />
            ))}
          </ul>
        </details>
      )}
    </main>
  )
}

const STATUS: [TicketStatus, string][] = [
  ['to-book', 'Not yet'],
  ['booked', 'Booked'],
  ['waitlisted', 'Waitlisted'],
  ['not-needed', 'Not needed'],
  ['cancelled', 'Cancelled'],
]

/** Saves every key as it is typed. Nothing waits for him to leave the box. */
function Typed({
  label,
  value,
  onSave,
  caps,
  time,
  calm,
}: {
  label: string
  value: string
  onSave: (v: string) => void
  caps?: boolean
  time?: boolean
  /** The whole plan is worked out again after it, so it waits for the end of a word. */
  calm?: boolean
}) {
  const [v, set] = useTyped(value)
  const later = useRef<{ id: number; v: string } | null>(null)
  const save = useRef(onSave)
  save.current = onSave
  const flush = () => {
    if (!later.current) return
    clearTimeout(later.current.id)
    save.current(later.current.v)
    later.current = null
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is still waiting is written when he leaves the page
  useEffect(() => {
    if (!calm) return
    addEventListener('pagehide', flush)
    return () => {
      removeEventListener('pagehide', flush)
      flush()
    }
  }, [])
  return (
    <label className="field">
      {label}
      <input
        value={v}
        autoComplete="off"
        autoCapitalize={caps ? 'characters' : undefined}
        type={time ? 'time' : undefined}
        onBlur={flush}
        onChange={(e) => {
          const to = e.target.value
          set(to)
          if (!calm) return onSave(to)
          if (later.current) clearTimeout(later.current.id)
          later.current = { v: to, id: window.setTimeout(flush, 500) }
        }}
      />
    </label>
  )
}

/** What he told Ask about a ticket stands in the address. Here he sees it once more, and only his tap writes it down. */
function Told({ b }: { b?: BookingView }) {
  const [said, setSaid] = useState(() => new URLSearchParams(location.search))
  const get = (k: string) => (said.get(k) ?? '').trim().slice(0, 80)
  const at = /^\d\d:\d\d$/.test(get('at')) ? get('at') : ''
  const paid = Number(get('paid')) || 0
  const [seat, by, pnr, from, to] = ['seat', 'by', 'pnr', 'from', 'to'].map(get) as [string, string, string, string, string]
  const rows = [
    from && to && ['Way', `${from} to ${to}`],
    at && ['Leaves', at],
    seat && ['Seat', seat.replace(/^Seat /, '')],
    by && ['With', by],
    pnr && ['PNR', pnr],
    paid && ['Paid', inr(paid)],
  ].filter((x): x is [string, string] => Boolean(x))
  if (!rows.length || (!b && !(from && to))) return null
  const gone = () => {
    history.replaceState(history.state, '', location.pathname)
    setSaid(new URLSearchParams())
  }
  // A train goes by its timetable. Only where nobody publishes an hour, or a bus stops at his corner, the hour of the ticket counts.
  const counts = b && (b.option.mode === 'bus' || b.option.rough || timeUnknown(b.option))
  const other = Boolean(at && b?.option.dep && !counts && b.option.dep !== at)
  const note = [by, seat, other && `You said it leaves at ${at}`].filter(Boolean).join(', ')
  const keepIt = async () => {
    try {
      if (!b) {
        const id = `own-${newId()}`
        await db.tickets.put({
          id,
          legId: id,
          option: 0,
          title: `${from} to ${to}`,
          date: istDate(now()),
          status: seat || pnr ? 'booked' : 'to-book',
          pnr,
          note: [at && `Leaves ${at}`, by, seat].filter(Boolean).join('. '),
          costInr: paid || null,
          files: [],
          ...(at ? { boardAt: at } : {}),
          way: { from, to },
          updatedAt: Date.now(),
        })
        gone()
        return toast('Kept. Look at the day: I took today.', () => db.tickets.delete(id))
      }
      const me = ticketFor(b)
      const was = b.ticket
      await saveTicket(me, (x) => ({
        ...addPaper(
          x,
          {
            pnr: pnr || (isLive(x) ? x.pnr : ''),
            status: isLive(x) ? x.status : 'booked',
            date: b.date,
            note: [...new Set([x.note, note])].filter(Boolean).join('. '),
            costInr: paid || null,
          },
          b.date,
        ),
        ...(at && counts ? { boardAt: at } : {}),
      }))
      gone()
      toast('It stands on this ticket now.', () => (was ? db.tickets.put(was) : db.tickets.delete(ticketId(me.legId, me.option))))
    } catch (e) {
      sayWhy(e)
    }
  }
  return (
    <section className="block">
      <h3>You told me</h3>
      <dl className="facts">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {other && (
        <p className="warn">
          The timetable says {b?.option.dep}. Look at the ticket. I keep your hour as a note, and the plan stays with the timetable.
        </p>
      )}
      <div className="row wrap">
        <button type="button" className="btn main" onClick={keepIt}>
          Keep it on {b ? 'this ticket' : 'a ticket of its own'}
        </button>
        <button type="button" className="btn" onClick={gone}>
          No
        </button>
      </div>
    </section>
  )
}

const isLive = (x: TicketRow) => x.status === 'booked' || x.status === 'waitlisted'

export function Ticket({ legId }: { legId: string }) {
  const t = useTrip()
  const b = t.bookings.find((x) => x.leg.id === legId)
  const [busy, setBusy] = useState(false)
  const held = t.tickets.filter((x) => x.legId === legId)
  if (!b && held.length)
    return (
      <main className="page">
        <Top title={legId.startsWith('own-') ? 'Your ticket' : 'Not in your plan any more'} up="/tickets" />
        {held.map((x) => (
          <Stray key={x.id} x={x} />
        ))}
      </main>
    )
  if (!b)
    return (
      <main className="page">
        <Top title="No such ticket" up="/tickets" />
        <p className="lead">This leg is not in your plan any more.</p>
      </main>
    )
  const all = [b.leg.primary, ...b.leg.planB]
  const me = ticketFor(b)
  const ride = b.departs > t.now ? t.line.find((m) => m.leg?.id === legId) : undefined
  const save = (patch: Parameters<typeof saveTicket>[1]) => saveTicket(me, patch).then(() => true, sayWhy)
  const putBack = (id: string) => save((x) => ({ files: [...new Set([...x.files, id])], gone: (x.gone ?? []).filter((f) => f !== id) }))
  const type = (field: 'pnr' | 'note' | 'status' | 'board' | 'boardAt', value: string) =>
    saveTyped({ kind: 'ticket', of: me, field, value, at: Date.now() }).catch(sayWhy)
  /** A booking number of a bus or a flight is a bought seat. On a train it can still be a waiting list, so there he says it himself. */
  const pnr = async (v: string) => {
    await type('pnr', v)
    if (b.option.mode === 'train' || v.trim().length < 5 || (b.ticket?.status ?? 'to-book') !== 'to-book') return
    await type('status', 'booked')
    toast('Marked as booked.', () => type('status', 'to-book'))
  }
  /** One ride is off. If he holds a seat on another one for the same way, that is the one he goes by again. */
  const status = async (s: TicketStatus) => {
    await type('status', s)
    const back = s === 'cancelled' ? otherSeat(b, t.now) : undefined
    if (back === undefined) return
    const before = t.ops
    if (await setOps(setOption(t.ops, b.leg.id, back, t.plan.later[b.leg.id] ?? 0)))
      toast(`Then you go by ${plainName(all[back] as typeof b.option)}, which you hold.`, () => setOps(before))
  }
  /** It does not run on the day he would travel now. Nobody may be sent to buy it. */
  const not = b.departs > t.now ? notThatDay(b.option, b.date) : ''
  const open = b.status === 'to-book' && !b.ticket?.files.length && b.departs > t.now
  /** Typed, but the phone had no room for it yet. He sees what he typed, not what the database still says. */
  const shown = (field: 'pnr' | 'note' | 'board' | 'boardAt') => waiting({ kind: 'ticket', of: me, field }) ?? b.ticket?.[field] ?? ''
  /** The hour as it stands in its box right now. It may not be saved yet. */
  const leftAt = (e: { currentTarget: HTMLElement }) =>
    `${b.date}T${e.currentTarget.closest('.board')?.querySelector<HTMLInputElement>('input[type=time]')?.value || '00:00'}`
  /** One truth: the train he booked is the train the whole plan uses, and the paper goes with it. */
  const booked = async (i: number) => {
    const typedHere =
      b.ticket && b.ticket.status !== 'booked' && b.ticket.status !== 'waitlisted' && (b.ticket.pnr || b.ticket.files.length)
    try {
      if (typedHere) await moveTicket(me, ticketFor(b, i))
      else await saveTicket(ticketFor(b, i), { status: 'booked', date: ticketFor(b, i).date })
      if (!(await setOps(setOption(t.ops, b.leg.id, i, t.plan.later[b.leg.id] ?? 0)))) return
      toast('The whole plan now uses this one.')
      scrollTo({ top: 0 })
    } catch (e) {
      sayWhy(e)
    }
  }
  return (
    <main className="page">
      <Top title={`${b.leg.from} to ${b.leg.to}`} up="/tickets" />
      <Told b={b} />
      <p className="kicker">
        {prettyDate(b.date)}
        {(b.option.dep || b.timed) && ` · ${hourOf(b)}`} · {plainName(b.option)}
      </p>
      {b.option.rough && (
        <p>
          {daysSay(b)}.{b.lands && ` By your ticket you arrive at ${istTime(b.lands)}.`}
        </p>
      )}
      {(t.plan.delays[legId]?.mins ?? 0) > 0 && b.arrives > t.now && (
        <p className="warn">
          {duration((t.plan.delays[legId]?.mins ?? 0) * 60_000)} late, as you told me. {b.departs > t.now ? 'It leaves' : 'You are there'}{' '}
          at about {istTime(b.departs > t.now ? b.departs : b.arrives)} on {prettyDate(istDate(b.departs > t.now ? b.departs : b.arrives))}.
        </p>
      )}
      {b.opens && b.opens > t.now && b.status === 'to-book' && (
        <section className="block">
          <Matchstick left={(b.opens - t.now) / 86_400_000} />
          <p className="big">Opens in {duration(b.opens - t.now)}</p>
          <p>{b.say}. Counted from the day the train leaves its first station.</p>
        </section>
      )}
      {b.others.map((o) => (
        <section key={o.id} className="block warn-block">
          <p>
            <b>You also hold a ticket for {all[o.option] ? optionName(all[o.option] as typeof b.option) : 'another train'}</b>,{' '}
            {prettyDate(o.date)}
            {o.pnr && `, ${o.pnr}`}.
          </p>
          {o.files.map((id) => (
            <FileCard key={id} id={id} />
          ))}
          <div className="row wrap">
            <button type="button" className="btn" onClick={() => saveTicket(ticketFor(b, o.option), { status: 'cancelled' }).catch(sayWhy)}>
              I cancelled it
            </button>
            <button type="button" className="btn" onClick={() => moveTicket(ticketFor(b, o.option), me).catch(sayWhy)}>
              It is really for {b.option.number ?? 'this one'}
            </button>
          </div>
        </section>
      ))}
      {b.ticket?.files.map((id) => (
        <FileCard
          key={id}
          id={id}
          onRemove={async () => {
            if (await save((x) => ({ files: x.files.filter((f) => f !== id), gone: [...new Set([...(x.gone ?? []), id])] })))
              toast('Taken off this ticket.', () => putBack(id))
          }}
        />
      ))}
      {(b.ticket?.gone?.length ?? 0) > 0 && (
        <details>
          <summary>Taken off: {b.ticket?.gone?.length}</summary>
          {b.ticket?.gone?.map((id) => (
            <div key={id}>
              <FileCard id={id} />
              <button type="button" className="btn" onClick={() => putBack(id)}>
                Put it back
              </button>
            </div>
          ))}
        </details>
      )}
      {not && (
        <section className="block warn-block">
          <p>
            {not} Do not buy it for {prettyDate(b.date)}.
          </p>
          <a {...link('/go')} className="btn wide">
            Choose another way
          </a>
        </section>
      )}
      {open && !not && b.option.book.url && b.option.book.rule !== 'on-the-spot' && (
        <section className="buy">
          <p className="big">
            <b>{plainName(b.option)}</b>
            {[
              b.option.dep
                ? `Leaves ${b.option.dep}${b.option.arr ? `, there ${b.option.arr}${daysLater(b.option)}` : ''}`
                : 'I do not know its time. Look it up',
              b.option.fare?.lowInr ? `About ₹${b.option.fare.lowInr}` : '',
            ]
              .filter(Boolean)
              .join('. ')}
          </p>
          {notesOn(b.option, b.leg, b.sits, undefined, t.now)
            .slice(0, 3)
            .map((w) => (
              <p key={w} className={GOOD.test(w) ? 'good' : 'warn'}>
                {w}
              </p>
            ))}
          <a className="btn wide tall seller" href={b.option.book.url} target="_blank" rel="noreferrer">
            1. Book it on {siteOf(b.option.book.url)}
          </a>
          {b.option.book.note && <p className="dim">{b.option.book.note}</p>}
          <h3>2. Bought it? Keep it here</h3>
        </section>
      )}
      <label className={busy ? 'btn wide main busy' : 'btn wide main'}>
        {busy ? 'Keeping it safe' : b.ticket?.files.length ? 'Add another file' : 'Attach the ticket'}
        <input
          type="file"
          accept="image/*,application/pdf"
          multiple
          hidden
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            if (!files.length) return
            setBusy(true)
            let say = 'Saved on this phone. It opens without signal.'
            for (const f of files)
              try {
                await attachTicket(me, f, f.name)
                say = (await oddFile(f, f.name)) ?? say
              } catch (x) {
                say = `${f.name}: ${whyNot(x)}`
              }
            toast(say)
            setBusy(false)
          }}
        />
      </label>
      <fieldset className="seg" aria-label="Status">
        {STATUS.map(([s, name]) => (
          <button
            key={s}
            type="button"
            aria-pressed={(b.wrongDay ? 'to-book' : (b.ticket?.status ?? 'to-book')) === s}
            onClick={() => status(s)}
          >
            {name}
          </button>
        ))}
      </fieldset>
      <Typed key={`p${me.option}`} label="PNR or booking number" caps value={shown('pnr')} onSave={pnr} />
      <Typed key={`n${me.option}`} label="Coach, seat, anything" value={shown('note')} onSave={(v) => type('note', v)} />
      {b.option.mode === 'flight' && !b.option.rough && (timeUnknown(b.option) || b.ticket?.boardAt) && (
        <div className="board">
          <Typed key={`h${me.option}`} label="When does it leave?" time calm value={shown('boardAt')} onSave={(v) => type('boardAt', v)} />
          <p className="dim">I do not know its hour. It stands on your ticket, and then the whole app goes by it.</p>
        </div>
      )}
      {(b.option.mode === 'bus' || b.option.rough) && (
        <div className="board">
          <Typed key={`b${me.option}`} label="Where do you get on?" calm value={shown('board')} onSave={(v) => type('board', v)} />
          <Typed key={`h${me.option}`} label="At what time?" time calm value={shown('boardAt')} onSave={(v) => type('boardAt', v)} />
          {b.option.rough && (
            <label className="field whole">
              When is it there?
              <input
                key={`a${me.option}`}
                type="datetime-local"
                defaultValue={b.ticket?.arrives ?? ''}
                min={`${b.date}T00:00`}
                // Kept at once. He may put the phone away with the field still open.
                onChange={(e) => {
                  const v = e.target.value.slice(0, 16)
                  if (!v || v >= leftAt(e)) saveTicket(me, (r) => ({ ...r, arrives: v })).catch(sayWhy)
                }}
                onBlur={(e) => e.target.value && e.target.value < leftAt(e) && toast('That is before it leaves. Look at the ticket again.')}
              />
            </label>
          )}
          <p className="dim">
            {b.option.rough ? 'They stand on the ticket.' : 'Both stand on the ticket.'} The whole app then goes by them.
          </p>
        </div>
      )}
      {b.ticket?.more?.map((x) => (
        <section key={x.pnr} className={x.status === 'cancelled' ? 'block' : 'block warn-block'}>
          <p>
            <b>{x.status === 'cancelled' ? 'Cancelled' : 'You also hold another ticket for this ride'}</b>: {x.pnr || 'no number'},{' '}
            {prettyDate(x.date)}
            {x.note && `. ${x.note}`}
            {x.costInr ? `. ${inr(x.costInr)}` : ''}
          </p>
          {(x.status === 'booked' || x.status === 'waitlisted') && (
            <button
              type="button"
              className="btn"
              onClick={() => saveTicket(me, (r) => addPaper(r, { ...x, status: 'cancelled' }, me.date)).catch(sayWhy)}
            >
              I cancelled this one
            </button>
          )}
        </section>
      ))}
      {b.wrongDay && (
        <p className="block warn">
          The ticket saved here is for {prettyDate(b.wrongDay)}. You now travel on {prettyDate(b.date)}, and it is not good for that day.
          Cancel it, buy a new one, then tap Booked.
        </p>
      )}
      {b.status === 'waitlisted' && (
        <p className="block warn">
          A waitlisted online ticket that does not clear is cancelled by itself and the money comes back. You may not board with it. Book
          plan B now, not at the station.
        </p>
      )}
      {b.ticket?.status === 'cancelled' && ride && (
        <section className="block stuck">
          <h2>What still goes</h2>
          <p>If they cancelled it, do not go there for it. Take one of these, and the plan moves with it.</p>
          {!ride.cannot && !ride.guess && (
            <button
              type="button"
              className="btn wide main"
              onClick={async () => {
                if (!(await setOps(setCalled(t.ops, t.plan, ride)))) return
                toast('The plan knows it now. Choose another way.', () => undoOps())
                go('/go')
              }}
            >
              They cancelled it. It does not go
            </button>
          )}
          <Ways m={ride} after={t.now + 30 * 60_000} not={{ option: b.optionIndex, later: 0 }} />
        </section>
      )}
      {/* A ticket he kept himself is the ride. There is no other one to choose. */}
      {!legId.startsWith('own-') && (
        <section className="block">
          <h3>Which one did you take?</h3>
          {all.map((o, i) => {
            // What has left can only be told about by somebody who holds a ticket for it.
            const off = departure(o, b.date)
            if (i !== b.optionIndex && off !== null && off < t.now - 6 * 3600_000 && b.departs > t.now) return null
            return (
              <div key={optionName(o) + (o.dep ?? '')} className={i === b.optionIndex ? 'pick on' : 'pick'}>
                <OptionCard o={o} leg={b.leg} date={b.sits} first={i === b.optionIndex} />
                <div className="row">
                  {i !== b.optionIndex && (
                    <button type="button" className="btn" onClick={() => booked(i)}>
                      I booked this
                    </button>
                  )}
                  {o.book.url && !notThatDay(o, leaves(o, b.sits)) && (
                    <a className="btn" href={o.book.url} target="_blank" rel="noreferrer">
                      {/^[A-Z]\S*[A-Z.]\S*|^(ixigo|redBus|goindigo)/.test(o.book.where)
                        ? `Book on ${o.book.where.split(/[ ,/(]/)[0]}`
                        : 'Open the booking site'}
                    </a>
                  )}
                </div>
              </div>
            )
          })}
        </section>
      )}
      {b.optionIndex === 0 && (b.leg.firstMile || b.leg.lastMile) && (
        <section className="block">
          <h3>Getting to it, and away from it</h3>
          {b.leg.firstMile && <p>{b.leg.firstMile}</p>}
          {b.leg.lastMile && <p>{b.leg.lastMile}</p>}
        </section>
      )}
      <section className="block">
        <h3>If you miss it</h3>
        {b.optionIndex === 0 ? (
          <>
            <Written
              text={b.leg.ifItBreaks}
              by={daysBetween(b.leg.primary.depDayOffset ? addDays(wrote(b.leg), b.leg.primary.depDayOffset) : wrote(b.leg), b.date)}
            />
            <p>{b.leg.ifItBreaks}</p>
          </>
        ) : (
          <p>Tap "It broke" on the first screen. It shows what still goes from where you stand.</p>
        )}
      </section>
    </main>
  )
}
