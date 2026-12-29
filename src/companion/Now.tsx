import { useState } from 'react'
import { STATES } from '../atlas/states'
import { duration, istDate, istTime, prettyDate } from '../core/clock'
import { db } from '../core/db'
import { beThereBy, type Moment, optionName, stateAt } from '../core/planner'
import type { Stay, TripDay } from '../core/types'
import { Check, Sheet, Trust, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick, Walker } from '../ui/Walker'
import { Broke, Ways } from './Fix'
import { toggleCheck, useChecks, useLive, useTrip } from './store'

export const mapsUrl = (lat: number, lng: number, q?: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q ?? `${lat},${lng}`)}`

/** Hold this up to a driver. Big, bright, in the local script. */
export function ShowDriver({ day, onClose }: { day: TripDay; onClose: () => void }) {
  const s = day.showDriver
  if (!s) return null
  return (
    <Sheet title="Show the driver" onClose={onClose}>
      <div className="driver">
        <p lang={s.lang}>{s.local}</p>
        <span>{s.roman}</span>
      </div>
      <p className="dim">Agree the fare before you get in, or use the meter.</p>
    </Sheet>
  )
}

export function StayCard({ stay, day, title }: { stay: Stay; day: TripDay; title: string }) {
  const { pack } = useTrip()
  const [show, set] = useState(false)
  return (
    <section className="block">
      <h3>{title}</h3>
      <p className="big">{stay.area}</p>
      {stay.why && <p>{stay.why}</p>}
      <p className="row wrap">
        {stay.priceInr && (
          <span className="chip">
            ₹{stay.priceInr[0]}–{stay.priceInr[1]}
          </span>
        )}
        {stay.walkMinFromArrival != null && <span className="chip">{stay.walkMinFromArrival} min walk</span>}
        <Trust claim={stay} sources={pack.sources} what={stay.area} />
      </p>
      <div className="row">
        {stay.lat != null && stay.lng != null && (
          <a className="btn" href={mapsUrl(stay.lat, stay.lng)} target="_blank" rel="noreferrer">
            Open in Maps
          </a>
        )}
        {day.showDriver && (
          <button type="button" className="btn" onClick={() => set(true)}>
            Show the driver
          </button>
        )}
      </div>
      {stay.ifNoRoom && (
        <details>
          <summary>No room at midnight?</summary>
          <p>{stay.ifNoRoom}</p>
        </details>
      )}
      {show && <ShowDriver day={day} onClose={() => set(false)} />}
    </section>
  )
}

/** The ticket for a train, from the day before until long after it should have arrived. */
function TicketStrip({ legId }: { legId?: string }) {
  const b = useTrip().bookings.find((x) => x.leg.id === legId)
  if (!b) return null
  const have = b.status === 'booked' || b.status === 'waitlisted'
  return (
    <a {...link(`/tickets/${b.leg.id}`)} className={`strip s-${b.urgency}`}>
      <b>{have ? (b.ticket?.files.length ? 'Show my ticket' : b.say) : b.urgency === 'missed' ? 'No ticket saved here' : b.say}</b>
      {have && (b.ticket?.pnr || b.ticket?.note) && <span>{[b.ticket.pnr, b.ticket.note].filter(Boolean).join(' · ')}</span>}
    </a>
  )
}

function Departure({ m }: { m: Moment }) {
  const { now, pack } = useTrip()
  const o = m.option
  const by = beThereBy(m)
  if (!o || by === null) return null
  const left = by - now
  const late = m.delay ? `${duration(m.delay * 60_000)} late` : null
  return (
    <section className="block dep" data-hurry={left < 45 * 60_000}>
      <Matchstick left={left / (6 * 3600_000)} label={left > 0 ? `${duration(left)} until you must be there` : 'Be on the platform now'} />
      <div className="dep-times">
        <div>
          <small>Be there by</small>
          <b>{istTime(by)}</b>
        </div>
        <div>
          <small>Leaves</small>
          <b>{istTime(m.start)}</b>
        </div>
        <div>
          <small>Arrives</small>
          <b>
            {o.arr || m.delay ? istTime(m.end) : '?'}
            {istDate(m.end) !== istDate(m.start) ? <sup>+1</sup> : null}
          </b>
        </div>
      </div>
      <p className="big">
        {optionName(o)}
        {istDate(m.start) !== istDate(now) && `, ${prettyDate(istDate(m.start))}`}
      </p>
      {late && <p className="warn">{late}, as you told me. Check again before you leave.</p>}
      <p>
        {o.from.name}
        {o.from.code ? ` (${o.from.code})` : ''} to {o.to.name}
        {o.to.code ? ` (${o.to.code})` : ''}
      </p>
      <TicketStrip legId={m.leg?.id} />
      <p className="row wrap">
        <Trust claim={o} sources={pack.sources} what={optionName(o)} />
      </p>
      {o.warnings?.map((w) => (
        <p key={w} className="warn">
          {w}
        </p>
      ))}
    </section>
  )
}

/** The next train is out of reach. Until he settles that, the app must not pretend the rest of the day is true. */
function Stuck({ m }: { m: Moment }) {
  if (!m.cannot || !m.leg || !m.option) return null
  const { arrives, from } = m.cannot
  return (
    <section className="block stuck">
      <h2>You cannot catch the {istTime(m.start)}</h2>
      <p>
        You reach {from.to} at <b>{istTime(arrives)}</b>. {optionName(m.option)} to {m.leg.to} leaves at {istTime(m.start)}
        {istDate(arrives) !== istDate(m.start) && ` on ${prettyDate(istDate(m.start))}`}.
      </p>
      <h3>What still goes</h3>
      <Ways m={m} after={arrives + 30 * 60_000} />
      <a {...link(`/fix?why=late&leg=${m.leg.id}`)} className="btn wide">
        I will be a day late
      </a>
      <button type="button" className="btn wide" onClick={() => toggleCheck(`do.${m.key}`, true)}>
        I got to {m.leg.to} another way
      </button>
    </section>
  )
}

/** Only a backup holds the photos twice. Once in the evening, when he sits still, and only if the last one is old. */
function BackupNudge() {
  const t = useTrip()
  const row = useLive(async () => (await db.kv.get('backupAt')) ?? null)
  if (row === undefined || t.phase !== 'during' || t.dayNo < 2) return null
  const at = Number(row?.v ?? 0)
  const days = Math.floor((t.now - at) / 86_400_000)
  const hour = Number(istTime(t.now).slice(0, 2))
  if (hour < 19 || days < 2) return null
  return (
    <a {...link('/keep')} className="nudge">
      <b>{at ? `Last backup: ${days} days ago` : 'No backup yet'}</b>
      <span>One tap puts pages, photos and tickets in a file you can send to yourself.</span>
    </a>
  )
}

function Before() {
  const t = useTrip()
  const first = t.line[0]
  const next = t.bookings.find((b) => b.opens && b.opens > t.now && b.status === 'to-book')
  return (
    <main className="page now">
      <p className="kicker">Before the first match</p>
      <h1 className="huge">{first ? duration(first.start - t.now) : ''}</h1>
      <p className="lead">
        {first && `until ${prettyDate(first.date)}, ${istTime(first.start)}. It starts with this:`}
        {first && <b className="first">{first.item.text}</b>}
      </p>
      <section className="block">
        <h3>Do today, in this order</h3>
        <TodoList limit={4} />
        <a {...link('/lists')} className="btn wide">
          All lists
        </a>
      </section>
      {next?.opens && (
        <section className="block">
          <h3>Next booking window</h3>
          <Matchstick left={(next.opens - t.now) / 86_400_000} />
          <p className="big">
            {next.leg.from} to {next.leg.to}
          </p>
          <p>
            {next.say}. That is in {duration(next.opens - t.now)}.
          </p>
          <a {...link(`/tickets/${next.leg.id}`)} className="btn wide">
            Get ready for it
          </a>
        </section>
      )}
      <section className="block">
        <h3>The truth about this trip</h3>
        <p className="big">{t.pack.verdict.headline}</p>
        <a {...link('/truth')} className="btn wide">
          Read it before you go
        </a>
      </section>
    </main>
  )
}

export function TodoList({ limit }: { limit?: number }) {
  const { pack } = useTrip()
  const checks = useChecks()
  const items = pack.todo.filter((x) => !checks.has(`todo.${x.id}`)).slice(0, limit)
  if (!items.length) return <p>All done. Sleep now.</p>
  return (
    <ol className="todo">
      {items.map((x) => (
        <li key={x.id}>
          <div>
            <b>{x.title}</b>
            <span>{x.why}</span>
            {x.deadline && <small>By {x.deadline}</small>}
            {x.url && (
              <a href={x.url} target="_blank" rel="noreferrer">
                Open the official page
              </a>
            )}
          </div>
          <button type="button" className="quiet" onClick={() => toggleCheck(`todo.${x.id}`, true)}>
            Done
          </button>
        </li>
      ))}
    </ol>
  )
}

/** Things with a deadline that falls inside the trip, on the day they are due. */
function DueToday() {
  const t = useTrip()
  const checks = useChecks()
  const due = t.pack.todo.filter((x) => x.on === t.today && !checks.has(`todo.${x.id}`))
  if (!due.length) return null
  return (
    <section className="block due">
      <h3>Do today</h3>
      {due.map((x) => (
        <Check key={x.id} on={false} onChange={() => toggleCheck(`todo.${x.id}`, true)}>
          <b>{x.title}</b>
          <span>{x.why}</span>
          {x.deadline && <small>By {x.deadline}</small>}
        </Check>
      ))}
    </section>
  )
}

function After() {
  const t = useTrip()
  return (
    <main className="page now">
      <p className="kicker">The box is empty</p>
      <h1 className="huge">{t.plan.states.length} states</h1>
      <p className="lead">You are home, or close to it. The road is in the journal now.</p>
      <a {...link('/journal')} className="btn wide main">
        Read it from day one
      </a>
      <a {...link('/keep')} className="btn wide">
        Save a backup today
      </a>
    </main>
  )
}

export function Now() {
  const t = useTrip()
  const [broke, setBroke] = useState(false)
  if (t.phase === 'before') return <Before />
  if (t.phase === 'after') return <After />
  const { current, next, later, stuck } = t.focus
  const main = current ?? next
  const nextLeg = t.line.find((m) => m.leg && !m.cannot && m.start > t.now && !t.done.has(m.key) && (!stuck || m.start < stuck.start))
  const day = t.day?.type === 'trip' ? t.day.src : main?.day
  const moving = Boolean(current?.leg)
  const code = stateAt(t.line, t.now) ?? day?.states[0]
  return (
    <main className="page now">
      <p className="kicker">
        Day {t.dayNo} · {prettyDate(t.today)}
        {code && (
          <span lang={STATES[code].lang} className="own">
            {STATES[code].own}
          </span>
        )}
      </p>
      {!main && stuck ? (
        <h1 className="huge">Stop here for a moment</h1>
      ) : t.day?.type === 'free' && !current && !(next?.leg && istDate(next.start) === t.today) ? (
        <>
          <h1 className="huge">Rest day</h1>
          <p className="lead">Nothing to catch today. Sleep, wash your clothes, call home.</p>
        </>
      ) : main ? (
        <>
          <p className="when">{current ? 'Now' : `In ${duration(main.start - t.now)}, at ${istTime(main.start)}`}</p>
          <h1 className="huge">{main.item.text}</h1>
          {main.item.place && <p className="lead">{main.item.place}</p>}
          {moving && current && (
            <div className="riding">
              <Walker walking size={54} />
              <p>
                There in <b>{duration(current.end - t.now)}</b>, around {istTime(current.end)}
                {current.delay ? `, ${duration(current.delay * 60_000)} late` : ''}
              </p>
            </div>
          )}
          {moving && <TicketStrip legId={current?.leg?.id} />}
          <p className="row wrap">
            {!main.item.choice && <Trust claim={main.item} sources={t.pack.sources} what={main.item.text} />}
            {main.item.lat != null && main.item.lng != null && (
              <a className="chip" href={mapsUrl(main.item.lat, main.item.lng)} target="_blank" rel="noreferrer">
                Open in Maps
              </a>
            )}
          </p>
        </>
      ) : (
        <h1 className="huge">That was the last thing today</h1>
      )}

      {stuck && <Stuck m={stuck} />}
      <DueToday />
      {nextLeg && <Departure m={nextLeg} />}

      {(t.body.pace === 'stop' || t.body.pace === 'easy') && (
        <a {...link('/body')} className={`block nudge p-${t.body.pace}`}>
          <b>{t.body.say}</b>
          <span>{t.body.why[0]}</span>
        </a>
      )}

      {day?.stay && stuck && stuck.day.day <= day.day ? (
        <section className="block">
          <h3>Tonight</h3>
          <p className="big">You may not reach {day.stay.area}</p>
          <p>If you have a room there, ring them now: many keep it if you call. Then look for a bed near {stuck.leg?.from}.</p>
        </section>
      ) : (
        day?.stay && <StayCard stay={day.stay} day={day} title="Tonight" />
      )}

      {later.length > 0 && (
        <section className="block">
          <h3>After that</h3>
          <ol className="line">
            {(current && next ? [next, ...later] : later).map((m) => (
              <li key={m.key}>
                <time>{istTime(m.start)}</time>
                <span>{m.item.text}</span>
              </li>
            ))}
          </ol>
          <a {...link(`/plan/${day?.day ?? 1}`)} className="btn wide">
            See the whole day
          </a>
        </section>
      )}

      <div className="thumb">
        {main && (
          <button
            type="button"
            className="btn main"
            onClick={async () => {
              await toggleCheck(`do.${main.key}`, true)
              navigator.vibrate?.(20)
              toast('Done. Here is the next thing.')
            }}
          >
            Done
          </button>
        )}
        <button type="button" className="btn alarm" onClick={() => setBroke(true)}>
          It broke
        </button>
      </div>
      <BackupNudge />
      {broke && <Broke onClose={() => setBroke(false)} onDay={(r, leg) => go(`/fix?why=${r}${leg ? `&leg=${leg}` : ''}`)} />}
    </main>
  )
}
