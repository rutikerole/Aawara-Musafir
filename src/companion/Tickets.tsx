import { useState } from 'react'
import { type BookingView, calendarFile } from '../core/bookings'
import { duration, prettyDate } from '../core/clock'
import { db, newId, type TicketRow, type TicketStatus } from '../core/db'
import { addFile } from '../core/journal'
import { FileCard } from '../ui/FileView'
import { shareOrSave, Top, toast } from '../ui/kit'
import { link } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { optionName } from './Now'
import { OptionCard } from './PlanView'
import { useTrip } from './store'

export async function saveTicket(b: BookingView, patch: Partial<TicketRow>) {
  const base: TicketRow = b.ticket ?? {
    id: newId(),
    legId: b.leg.id,
    title: `${b.leg.from} to ${b.leg.to}`,
    date: b.date,
    status: 'to-book',
    pnr: '',
    note: '',
    costInr: null,
    option: b.optionIndex,
    files: [],
    updatedAt: 0,
  }
  await db.tickets.put({ ...base, ...patch, updatedAt: Date.now() })
}

const GROUPS: [string, (b: BookingView) => boolean][] = [
  ['Book now', (b) => b.urgency === 'now'],
  ['Opens within a day', (b) => b.urgency === 'soon'],
  ['Later', (b) => b.urgency === 'later'],
  ['Buy there', (b) => b.urgency === 'on-the-spot'],
  ['Have it', (b) => b.urgency === 'done'],
]

export function Tickets() {
  const t = useTrip()
  const live = t.bookings.filter((b) => b.departs > t.now - 6 * 3600_000)
  const count = (s: TicketStatus) => t.bookings.filter((b) => b.status === s).length
  const missing = live.filter((b) => b.status === 'to-book' && b.urgency !== 'on-the-spot').length
  return (
    <main className="page">
      <Top title="Tickets" />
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
      {GROUPS.map(([name, test]) => {
        const list = live.filter(test)
        return list.length ? (
          <section key={name} className="block">
            <h3>{name}</h3>
            <ul className="tickets">
              {list.map((b) => (
                <li key={b.leg.id}>
                  <a {...link(`/tickets/${b.leg.id}`)}>
                    <span className="t">
                      <b>
                        {b.leg.from} to {b.leg.to}
                      </b>
                      <span>{optionName(b.option)}</span>
                      <span className={`say s-${b.urgency}`}>{b.say}</span>
                    </span>
                    <span className="d">
                      {prettyDate(b.date)}
                      <br />
                      {b.option.dep}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null
      })}
      {!live.length && <p className="lead">No more tickets to think about. That is a good feeling.</p>}
    </main>
  )
}

const STATUS: [TicketStatus, string][] = [
  ['to-book', 'Not yet'],
  ['booked', 'Booked'],
  ['waitlisted', 'Waitlisted'],
  ['not-needed', 'Not needed'],
]

export function Ticket({ legId }: { legId: string }) {
  const t = useTrip()
  const b = t.bookings.find((x) => x.leg.id === legId)
  const [busy, setBusy] = useState(false)
  if (!b)
    return (
      <main className="page">
        <Top title="No such ticket" up="/tickets" />
        <p className="lead">This leg is not in your plan any more.</p>
      </main>
    )
  const all = [b.leg.primary, ...b.leg.planB]
  return (
    <main className="page">
      <Top title={`${b.leg.from} to ${b.leg.to}`} up="/tickets" />
      <p className="kicker">
        {prettyDate(b.date)}
        {b.option.dep && ` · ${b.option.dep}`}
      </p>
      {b.opens && b.opens > t.now && b.status === 'to-book' && (
        <section className="block">
          <Matchstick left={(b.opens - t.now) / 86_400_000} />
          <p className="big">Opens in {duration(b.opens - t.now)}</p>
          <p>{b.say}. Counted from the day the train leaves its first station.</p>
        </section>
      )}
      {b.ticket?.files.map((id) => (
        <FileCard key={id} id={id} onRemove={() => saveTicket(b, { files: b.ticket?.files.filter((f) => f !== id) ?? [] })} />
      ))}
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
            try {
              const ids: string[] = []
              for (const f of files) ids.push(await addFile(f, f.name))
              await saveTicket(b, { files: [...(b.ticket?.files ?? []), ...ids], status: b.status === 'to-book' ? 'booked' : b.status })
              toast('Saved on this phone. It opens without signal.')
            } catch {
              toast('No room left on the phone. Free some space and try again.')
            }
            setBusy(false)
          }}
        />
      </label>
      <fieldset className="seg" aria-label="Status">
        {STATUS.map(([s, name]) => (
          <button key={s} type="button" aria-pressed={b.status === s} onClick={() => saveTicket(b, { status: s, date: b.date })}>
            {name}
          </button>
        ))}
      </fieldset>
      <label className="field">
        PNR or booking number
        <input
          key={b.ticket?.id ?? 'new'}
          defaultValue={b.ticket?.pnr}
          inputMode="text"
          autoCapitalize="characters"
          autoComplete="off"
          onBlur={(e) => e.target.value !== (b.ticket?.pnr ?? '') && saveTicket(b, { pnr: e.target.value.trim() })}
        />
      </label>
      <label className="field">
        Coach, seat, anything
        <input
          key={`n${b.ticket?.id ?? 'new'}`}
          defaultValue={b.ticket?.note}
          autoComplete="off"
          onBlur={(e) => e.target.value !== (b.ticket?.note ?? '') && saveTicket(b, { note: e.target.value })}
        />
      </label>
      {b.status === 'waitlisted' && (
        <p className="block warn">
          A waitlisted online ticket that does not clear is cancelled by itself and the money comes back. You may not board with it. Book
          plan B now, not at the station.
        </p>
      )}
      <section className="block">
        <h3>Which one did you take?</h3>
        {all.map((o, i) => (
          <div key={optionName(o)} className={i === b.optionIndex ? 'pick on' : 'pick'}>
            <OptionCard o={o} leg={b.leg} date={b.date} first={i === b.optionIndex} />
            <div className="row">
              {i !== b.optionIndex && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => saveTicket(b, { option: i, status: b.status === 'to-book' ? 'booked' : b.status })}
                >
                  I booked this
                </button>
              )}
              {o.book.url && (
                <a className="btn" href={o.book.url} target="_blank" rel="noreferrer">
                  Book on {o.book.where.split(/[ ,/(]/)[0]}
                </a>
              )}
            </div>
          </div>
        ))}
      </section>
      <section className="block">
        <h3>If you miss it</h3>
        <p>{b.leg.ifItBreaks}</p>
      </section>
    </main>
  )
}
