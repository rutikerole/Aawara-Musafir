import { useMemo, useState } from 'react'
import { istDate, istTime, prettyDate, rehearsalOffset } from '../core/clock'
import { dueSay, rideDues } from '../core/glance'
import { legOf } from '../core/planner'
import { saveTicket, ticketOf } from '../core/tickets'
import { type Due, type DuePart, dueList } from '../core/todo'
import { Check, toast } from '../ui/kit'
import { saved, tickAll, toggleCheck, useChecks, useTrip } from './store'

export function useDues(): Due[] {
  const { pack, ops, plan, now, tickets, beds, line, done, focus, bookings } = useTrip()
  const checks = useChecks()
  return useMemo(() => {
    const dues = dueList(pack, plan, now, { checks, tickets, beds: new Set(beds.keys()) })
    return rideDues({ pack, ops, line, now, done, focus, bookings, dues, checks })
  }, [pack, ops, plan, now, checks, tickets, beds, line, done, focus, bookings])
}

/** The hour it has to be done by, in words nobody has to work out. */
export function When({ d }: { d: Due }) {
  const { now } = useTrip()
  if (d.say) return <small className="due is-late">{d.say}</small>
  if (d.due === null) return null
  const hard = Boolean(d.mark) && !d.past
  return (
    <small className={d.fixed && d.late && !d.past ? 'due is-late' : hard && d.due - now < 6 * 3600_000 ? 'due is-near' : 'due'}>
      {dueSay(d, now)}
      {d.mark && !d.past && !(d.late && d.fixed) && ` ${d.mark[0]?.toUpperCase()}${d.mark.slice(1)}.`}
    </small>
  )
}

/** "Book …" ticked off as a whole: every ticket in it is booked, on the ticket page too. "Try Tatkal" is not: nobody knows yet if he got one. */
export function useFinish() {
  const { pack, tickets } = useTrip()
  return async (dues: Due[], say: string) => {
    const ids = dues.flatMap((d) => d.ticks)
    const mine = rehearsalOffset()
      ? []
      : dues
          .filter((d) => /^(book|safety net|buy|get a berth)/i.test(d.title))
          .flatMap((d) => d.parts)
          .flatMap((p) => {
            const leg = p.leg && !p.done ? legOf(pack, p.leg) : undefined
            // Waitlisted is what the ticket says, and a tick here does not make it a seat.
            if (!leg || !p.date || ticketOf(tickets, leg.id, p.option ?? 0)?.status === 'waitlisted') return []
            return [{ legId: leg.id, option: p.option ?? 0, title: `${leg.from} to ${leg.to}`, date: p.date }]
          })
    const mark = async (status: 'booked' | 'to-book') => {
      for (const of of mine)
        if (!(await saved(() => saveTicket(of, { status, ...(status === 'booked' ? { date: of.date } : {}) })))) return false
      return true
    }
    if (!(await mark('booked')) || !(await tickAll(ids))) return
    toast(say, async () => {
      if (await tickAll(ids, false)) await mark('to-book')
    })
  }
}

/** Each ticket ticks by itself, and lands on the ticket page as booked. */
function Part({ p }: { p: DuePart }) {
  const { pack } = useTrip()
  const set = async (on: boolean) => {
    const leg = p.leg ? legOf(pack, p.leg) : undefined
    if (leg && p.date)
      await saved(() =>
        saveTicket(
          { legId: leg.id, option: p.option ?? 0, title: `${leg.from} to ${leg.to}`, date: p.date ?? '' },
          { status: on ? 'booked' : 'to-book' },
        ),
      )
    else await toggleCheck(p.key, on)
  }
  return (
    <Check on={p.done} onChange={set}>
      <span className="part">
        <b>{p.text}</b>
        {p.date && <span>{prettyDate(p.date)}</span>}
      </span>
    </Check>
  )
}

/** Why, which tickets, and the page to do it on. */
export function TodoBody({ d, brief }: { d: Due; brief?: boolean }) {
  const { today, now } = useTrip()
  const clock = istTime(now)
  // On the first screen the button has to be in sight. Two sentences, and the rest on a tap.
  const cut = brief && d.why.length > 260 ? d.why.slice(0, 200).search(/[.!] (?=[A-Z][^.!]*$)/) : -1
  const first = cut > 0 ? d.why.slice(0, cut + 1) : d.why
  const more = cut > 0 ? d.why.slice(cut + 2) : ''
  const shut = d.url?.includes('irctc.co.in') && (clock >= '23:45' || clock < '00:20')
  return (
    <>
      {/* irctc.com/internet-ticketing.php, seen 30 December 2026 */}
      {shut && <p className="warn">IRCTC rests every night from 23:45 to 00:20. Do the next thing on the list first.</p>}
      {/* Half of it is behind him, so the advice about where to begin is too. The parts that are left speak for themselves. */}
      {!d.parts.some((p) => p.date && p.date < today) && (
        <>
          <p>{first}</p>
          {more && (
            <details className="more">
              <summary>{more.slice(0, more.lastIndexOf(' ', 38))} …</summary>
              <p>{more}</p>
            </details>
          )}
        </>
      )}
      {/* One thing with one part: the big button below says the same. */}
      {d.parts.length > (brief ? 1 : 0) && (
        <div className="parts">
          {d.parts.map((p) => (
            <Part key={p.key} p={p} />
          ))}
        </div>
      )}
      {d.url && (
        <a className="btn wide" href={d.url} target="_blank" rel="noreferrer">
          Open {new URL(d.url).hostname.replace(/^www\./, '')}
        </a>
      )}
    </>
  )
}

function Item({ d }: { d: Due }) {
  const finish = useFinish()
  const left = d.parts.filter((p) => !p.done).length
  return (
    <li>
      <button type="button" className="tickbox" aria-label={`Done: ${d.title}`} onClick={() => finish([d], 'Done. One less.')}>
        <span className="tick" aria-hidden="true" />
      </button>
      <details>
        <summary>
          <span>
            <b>{d.title}</b>
            <When d={d} />
            {d.parts.length > 1 && left < d.parts.length && (
              <small className="due">
                {left} of {d.parts.length} left
              </small>
            )}
          </span>
        </summary>
        <TodoBody d={d} />
      </details>
    </li>
  )
}

/** His own list, the most urgent first. It stays until he ticks it off. */
export function TodoList({ limit, skip }: { limit?: number; skip?: string }) {
  const { today } = useTrip()
  const dues = useDues()
  const finish = useFinish()
  const [all, setAll] = useState(false)
  const live = dues.filter((d) => !d.past && d.id !== skip)
  const past = dues.filter((d) => d.past)
  const late = live.filter((d) => d.due !== null && istDate(d.due) < today)
  const show = all || !limit ? live : live.slice(0, limit)
  return (
    <>
      {live.length === 0 && <p>All done. Nothing waits for you.</p>}
      {(all || !limit) && live.some((d) => d.fixed) && live.some((d) => !d.fixed) && (
        <p className="dim">"By" is a real deadline. "About" is the order I would do them in.</p>
      )}
      {(all || !limit) && late.length > 3 && (
        <button type="button" className="btn wide" onClick={() => finish(late, `${late.length} ticked off.`)}>
          I did all {late.length} from the days before
        </button>
      )}
      <ol className="tasks">
        {show.map((d) => (
          <Item key={d.id} d={d} />
        ))}
      </ol>
      {live.length > show.length && (
        <button type="button" className="btn wide" onClick={() => setAll(true)}>
          All {live.length} things to do
        </button>
      )}
      {(all || !limit) && past.length > 0 && (
        <details className="over">
          <summary>Too late now ({past.length})</summary>
          <ol className="tasks">
            {past.map((d) => (
              <Item key={d.id} d={d} />
            ))}
          </ol>
        </details>
      )}
    </>
  )
}
