import type { ReactNode } from 'react'
import { useLive } from '../companion/store'
import type { BookingView } from '../core/bookings'
import { istDate, prettyDate } from '../core/clock'
import { allPages } from '../core/journal'
import { inr } from '../core/money'
import { isOff } from '../core/rough'
import type { JourneyRow } from '../core/shelf'
import { link } from '../ui/router'
import { hop, townOf } from './atlas'
import { Trains, Way } from './parts'
import { byOf, goesTo, holdSay, leavesOn, spanSay } from './rides'

/** One ride on the first page: where, when, what he holds for it, and only without a ticket where to get one. */
export function Ride({ j, b, day, now, children }: { j: JourneyRow; b: BookingView; day: string; now: number; children?: ReactNode }) {
  const today = istDate(now)
  const by = byOf(j, b)
  const leaves = leavesOn(b, today)
  const held = holdSay(b, now)
  const [a, z] = [townOf(b.leg.from), townOf(b.leg.to)]
  const head = isOff(b, now)
    ? `Behind you: ${goesTo(b, by)}`
    : b.option.rough?.left && b.departs <= now && now < b.arrives
      ? `On the way: ${goesTo(b, by)}`
      : leaves < day || (b.departs <= now && now < b.arrives && b.timed && !b.wrongDay)
        ? `On the way: ${goesTo(b, by)}`
        : leaves > day
          ? `Next: ${goesTo(b, by)}`
          : `${day === today ? 'Today' : prettyDate(day)}: ${goesTo(b, by)}`
  return (
    <section className="j-next j-ride">
      <h2>
        {head}
        <small>{spanSay(b, today)}</small>
      </h2>
      {held && <p className={b.status === 'booked' ? 'j-held' : 'j-held warn'}>{held}</p>}
      {held && b.ticket?.note && <p className="j-note">{b.ticket.note}</p>}
      {held && (
        <a {...link(`/tickets/${b.leg.id}`)} className="btn wide">
          Open the ticket
        </a>
      )}
      {a && z && <Way h={hop(a, z, by)} ground={j.ground} />}
      {!held && leaves >= today && leaves >= day && (
        <Trains
          by={by}
          codes={[a?.code ?? z?.code ?? 'MH', z?.code ?? 'MH']}
          {...(a?.stn && z?.stn ? { stn: `${a.stn} to ${z.stn}` } : {})}
        />
      )}
      {children}
    </section>
  )
}

/** The end. Nothing is to do any more, and everything he kept is one tap away. */
export function Ended({ spent, photos, onBack }: { spent: number; photos: number; onBack?: (() => void) | undefined }) {
  const pages = useLive(async () => (await allPages()).length) ?? 0
  const rows = (
    [
      ['/journal', pages && `${pages} ${pages === 1 ? 'page' : 'pages'}`, 'in your journal'],
      ['/money', spent && inr(spent), 'spent in all'],
      ['/record', photos && `${photos} ${photos === 1 ? 'photo or film' : 'photos and films'}`, 'in your record'],
    ] as const
  ).filter(([, n]) => n)
  return (
    <section className="j-next j-ended">
      <h2>Rest now. All you kept is here.</h2>
      {rows.map(([to, n, what]) =>
        to === '/record' ? (
          <p key={to}>
            <b>{n}</b> {what}
          </p>
        ) : (
          <a key={to} {...link(to)} className="btn wide">
            {n} {what}
          </a>
        ),
      )}
      {onBack && (
        <button type="button" className="quiet" onClick={onBack}>
          I am not home yet
        </button>
      )}
    </section>
  )
}
