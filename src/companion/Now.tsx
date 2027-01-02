import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import type { OtherRooms } from '../core/backup'
import { chartBy } from '../core/bookings'
import { duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { dayLink } from '../core/days'
import { db, kvGet } from '../core/db'
import {
  alarmFor,
  BARE_SLEEP,
  dayWord,
  getUp,
  glance,
  hurried,
  needsRoom,
  RIDE,
  type Row,
  ringsAt,
  roomBy,
  roomKey,
  secondKey,
  secondTicket,
  unsaid,
} from '../core/glance'
import { goodFor, looseRooms, looseTickets } from '../core/held'
import { inr } from '../core/money'
import {
  apart,
  byWhen,
  caughtUp,
  choices,
  goalOf,
  inBy,
  isBerth,
  lastBed,
  leaves,
  legsInHand,
  lostTrack,
  type Moment,
  type Night,
  nearTown,
  nightAt,
  nightDate,
  notesOn,
  offKey,
  optionName,
  type PlanOp,
  plainName,
  secondPart,
  setCalled,
  setTimes,
  sooner,
  stateAt,
  throughTo,
  townAt,
  waysOn,
  whereAt,
} from '../core/planner'
import { saveTicket } from '../core/tickets'
import { placesOf } from '../core/towns'
import type { StateCode, Stay, TripDay } from '../core/types'
import { tally, useBook } from '../record/book'
import { ProofStrip } from '../record/ProofStrip'
import { FileCard } from '../ui/FileView'
import { Call, Sheet, Trust, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick, Walker } from '../ui/Walker'
import { Broke, GOOD, Second, Ways } from './Fix'
import { log } from './Self'
import { Sky } from './Sky'
import { saved, setBed, setOps, type Trip, tickAll, toggleCheck, undoOps, useChecks, useLive, useTrip } from './store'
import { TitleCard } from './TitleCard'
import { TodoBody, TodoList, Tried, tried, useDues, useFinish, When } from './Todo'
import './now.css'

/** On Android the maps app opens by itself, with whatever map is saved for no signal. */
export const mapsUrl = (lat: number, lng: number, q?: string) =>
  /Android/.test(navigator.userAgent)
    ? `geo:${lat},${lng}?q=${encodeURIComponent(q ?? `${lat},${lng}`)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q ?? `${lat},${lng}`)}`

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

/** Where he really sleeps: the plan only knows the area. Saved once, then the hotel is one tap away. */
export function MyBed({ day, night }: { day: number; night?: string | undefined }) {
  const { pack, beds, plan, today } = useTrip()
  const bed = beds.get(day)
  const loose = looseRooms(pack, plan, beds, today).find((r) => r.day === day)
  const date = plan.days.find((d) => d.type === 'trip' && d.src.day === day)?.date
  const [open, set] = useState(false)
  const others = useLive(() => kvGet<OtherRooms>('otherBeds'))
  // He stays on in the same town, and the room is only for the night before.
  const first = bed && (bed.date ?? date)
  const on = bed && night && first && night > first && !goodFor(bed, night, first) ? night : undefined
  if (!open)
    return (
      <>
        {bed && (
          <p>
            <b>{bed.name}</b>
            {loose && ` This room is booked for ${prettyDate(loose.was)}. Ring them.`}
          </p>
        )}
        {bed?.address && <p>{bed.address}</p>}
        {(bed?.ref || bed?.price) && (
          <p>{[bed.ref && `Booking number ${bed.ref}`, bed.price && inr(bed.price)].filter(Boolean).join(', ')}</p>
        )}
        {bed?.phone && <Call number={bed.phone}>Call the hotel</Call>}
        {bed?.file && <FileCard id={bed.file} />}
        {bed &&
          (others?.[first ?? ''] ?? others?.[`#${day}`])?.map((x) => (
            <div key={x.name} className="option">
              <p>
                Another hotel for this night came with a backup: <b>{x.name}</b>
                {x.ref && `, booking number ${x.ref}`}
              </p>
              {x.phone && <Call number={x.phone}>Call them</Call>}
            </div>
          ))}
        {bed && on && (
          <button
            type="button"
            className="btn wide"
            onClick={async () =>
              (await setBed(day, { ...bed, date: first as string, until: on })) &&
              toast(`Your room is for ${prettyDate(on)} too.`, () => setBed(day, bed))
            }
          >
            They give me {prettyDate(on)} too
          </button>
        )}
        <button type="button" className={bed ? 'quiet' : 'btn wide'} onClick={() => set(true)}>
          {bed ? 'Change' : 'Save my hotel'}
        </button>
      </>
    )
  return (
    <form
      className="bed-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const mine = { name: String(f.get('name')).trim(), phone: String(f.get('phone')).trim() }
        const ok = await setBed(
          day,
          mine.name || mine.phone
            ? {
                ...(bed?.name === mine.name ? bed : {}),
                name: mine.name || 'My hotel',
                phone: mine.phone,
                // The same hotel keeps its nights. Another one is for tonight.
                ...(bed?.name === mine.name ? (date && !bed.date ? { date } : {}) : date ? { date: night ?? date } : {}),
              }
            : null,
        )
        if (ok) set(false)
      }}
    >
      <input name="name" defaultValue={bed?.name} placeholder="Hotel name" aria-label="Hotel name" />
      <input name="phone" type="tel" defaultValue={bed?.phone} placeholder="Phone" aria-label="Hotel phone" />
      <button type="submit" className="btn main">
        Save
      </button>
    </form>
  )
}

export function StayCard({ stay, day, title, night }: { stay: Stay; day: TripDay; title: string; night?: string | undefined }) {
  const { pack, plan } = useTrip()
  const [show, set] = useState(false)
  // "Tonight's train leaves from here at 22:40" is not true for whoever flies instead.
  const other = pack.legs.some(
    (l) => Math.abs(l.day - day.day) <= 1 && ((plan.options[l.id] ?? 0) > 0 || (plan.later[l.id] ?? 0) > 0 || plan.delays[l.id]),
  )
  const why = other
    ? stay.why
        ?.split(/(?<=\.)\s+/)
        .filter((x) => !/\b\d\d:\d\d\b|\b(train|bus|flight)\b/i.test(x))
        .join(' ')
    : stay.why
  return (
    <section className="block" id="bed">
      <h3>{title}</h3>
      <p className="big">{stay.area}</p>
      {!/^(your )?berth/i.test(stay.area) && <MyBed day={day.day} night={night} />}
      {why && <p>{why}</p>}
      <p className="row wrap">
        {stay.priceInr && (
          <span className="chip">
            {stay.priceInr[0] === stay.priceInr[1]
              ? `About ${inr(stay.priceInr[0])}`
              : `${inr(stay.priceInr[0])}–${inr(stay.priceInr[1]).slice(1)}`}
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
      <b>
        {have
          ? b.ticket?.files.length && b.status === 'booked'
            ? 'Show my ticket'
            : b.say
          : b.urgency === 'missed'
            ? 'No ticket saved here'
            : b.say}
      </b>
      {have && (b.ticket?.pnr || b.ticket?.note) && <span>{[b.ticket.pnr, b.ticket.note].filter(Boolean).join(' · ')}</span>}
    </a>
  )
}

/** Where this journey ends for him, which is not always where the plan's own train goes. */
/** Nobody publishes this time. He looks it up once, and from then on the plan counts with it. */
/** The timetable is one thing, the last weeks are another. Once he has told me how late it is, that counts. */
const lately = (m: Moment) => {
  const o = m.option
  if (!o?.lately || m.delay) return ''
  // Taken instead of the planned one, it already counts with its usual delay.
  return istTime(m.end) === o.lately ? `, as late as it usually is. ${o.arr ?? ''} on paper.` : ` on paper. Lately about ${o.lately}.`
}

/** The second half of a way he took is a ticket of its own. Nothing in the list of bookings knows of it. */
function SecondTicket({ m }: { m: Moment }) {
  const t = useTrip()
  if (secondTicket([m], t.now, t.done)?.m !== m) return null
  return (
    <button
      type="button"
      className="btn wide"
      onClick={async () => (await tickAll([`do.${secondKey(m)}`])) && toast('Good. Both halves are yours.')}
    >
      I have the second ticket
    </button>
  )
}

function AskTime({ m, aboard }: { m: Moment; aboard?: boolean }) {
  const t = useTrip()
  const [odd, setOdd] = useState<{ dep: string; arr: string } | null>(null)
  if (!m.leg || !m.option) return null
  const o = m.option
  const leg = m.leg
  /** A flight in the plan's own country does not land before it leaves. Two fields filled in the wrong order do that. */
  const turned = (x: { dep: string; arr: string }) => o.mode === 'flight' && x.arr !== '' && x.arr < x.dep && x.dep < '21:00'
  const past = (dep: string) => istToMs(leaves(o, m.date), dep) < t.now - 10 * 60_000
  const keep = async (x: { dep: string; arr: string }) => {
    if (await setOps(setTimes(t.ops, t.plan, leg.id, x.dep, x.arr || undefined)))
      toast(past(x.dep) ? 'Saved. Have a safe ride.' : 'Saved. The rest of the plan counts with it now.')
  }
  return (
    <section className="block stuck" id="ride">
      <h2>{aboard ? 'On the way, or not left yet?' : 'When does it leave?'}</h2>
      <p className="big">{plainName(o)}</p>
      <p>
        I do not know the time of this {RIDE[o.mode]}
        {`, ${dayWord(istDate(m.start), t.today)}`}. Look it up, book it, then type in what the ticket says.
      </p>
      {o.howToCheck && <p>{o.howToCheck.replace(/\b(for|of) \d{1,2} (Dec|Jan)(uary)?\b/, `$1 ${prettyDate(leaves(o, m.date))}`)}</p>}
      <form
        className="bed-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const x = { dep: String(f.get('dep')), arr: String(f.get('arr') ?? '') }
          // An hour that has gone by: a slip of the thumb, or he sits in it. One tap may not decide that.
          if (turned(x) || past(x.dep)) return setOdd(x)
          setOdd(null)
          await keep(x)
        }}
      >
        <label>
          Leaves <input name="dep" type="time" required />
        </label>
        <label>
          Arrives <input name="arr" type="time" required />
        </label>
        <button type="submit" className="btn main">
          Save the times
        </button>
      </form>
      {odd && (
        <div className="option" role="alert">
          <b>
            {turned(odd) ? `Leaves ${odd.dep} and lands ${odd.arr}, the next day? Look again.` : `${odd.dep} has passed. Are you on it?`}
          </b>
          <button type="button" className="btn wide" onClick={() => keep(odd)}>
            {turned(odd) ? 'Yes, the next day' : 'Yes, I am on it'}
          </button>
          <button type="button" className="btn wide" onClick={() => setOdd(null)}>
            No, I type it again
          </button>
        </div>
      )}
      <button type="button" className="btn wide" onClick={() => toggleCheck(`do.${m.key}`, true)}>
        I am already in {goalOf(m)}
      </button>
      <TicketStrip legId={leg.id} />
      {o.book.url && (
        <a className="btn wide" href={o.book.url} target="_blank" rel="noreferrer">
          {o.book.where}
        </a>
      )}
      {notesOn(o, leg, m.date, undefined, t.now).map((w) => (
        <p key={w} className="warn">
          {w}
        </p>
      ))}
    </section>
  )
}

/** A waitlisted ticket is not a ticket. Nothing here may sound like an order to board. */
function Waitlisted({ m }: { m: Moment }) {
  const t = useTrip()
  if (!m.leg || !m.option) return null
  const { leg, option } = m
  const off = t.bookings.find((b) => b.leg.id === leg.id)?.ticket?.status === 'cancelled'
  return (
    <>
      <p className="when">
        {m.start > t.now ? `Leaves in ${duration(m.start - t.now)}, at ${istTime(m.start)}` : `Left at ${istTime(m.start)}`}
      </p>
      <h1 className="huge">{m.start > t.now ? 'Do not board yet' : 'Were you let on?'}</h1>
      <section className="block stuck">
        <h2>
          Your ticket for {plainName(option)} is {off ? 'cancelled' : 'waitlisted'}
        </h2>
        <p>
          {off
            ? 'You may not board with it. Did you get another ticket, or did you go by something else? Say it here, or take another way below.'
            : 'Look at it now in IRCTC or RailOne. Only CNF or RAC lets you board. If it still says WL after the chart is made, you get your money back and need another way.'}
        </p>
        <button
          type="button"
          className="btn main wide"
          onClick={async () => {
            const row = t.bookings.find((b) => b.leg.id === leg.id)?.ticket
            if (row && (await saved(() => saveTicket({ ...row, legId: leg.id }, { status: 'booked' })))) toast('Good. Now it counts.')
          }}
        >
          {off ? 'I have a good ticket for it' : 'It says CNF or RAC'}
        </button>
        <h3>{m.start > t.now ? 'What still goes' : 'No, it left without me. What still goes'}</h3>
        <Ways m={m} after={t.now + (m.start > t.now ? 30 : 5) * 60_000} not={{ option: t.plan.options[leg.id] ?? 0, later: 0 }} />
      </section>
    </>
  )
}

/** His ticket is cancelled. By him, or by them? Only he knows, and it decides if he goes to the station. */
function Called({ m, below }: { m: Moment; below?: boolean }) {
  const t = useTrip()
  if (!m.leg || !m.option) return null
  const { leg, option } = m
  const gone = m.start <= t.now
  const row = t.bookings.find((b) => b.leg.id === leg.id)?.ticket
  return (
    <>
      {!below && (
        <p className="when">
          Planned for {dayWord(istDate(m.start), t.today)}, {istTime(m.start)}
        </p>
      )}
      {!below && <h1 className="huge">{gone ? 'Did you get on?' : `Is the ${istTime(m.start)} cancelled?`}</h1>}
      <section className="block stuck">
        <h2>Your ticket for {plainName(option)} is cancelled</h2>
        <p>Did they cancel the {RIDE[option.mode]}, or did you only give back the ticket?</p>
        <button
          type="button"
          className="btn main wide"
          onClick={async () => {
            if (await setOps(setCalled(t.ops, t.plan, m))) toast('Do not go there for it. Choose another way.', () => undoOps())
          }}
        >
          {gone ? 'No. It did not go, or not with me' : 'They cancelled it. It does not go'}
        </button>
        <button
          type="button"
          className="btn wide"
          onClick={async () => {
            if (!row || !(await saved(() => saveTicket({ ...row, legId: leg.id }, { status: 'to-book' })))) return
            if (gone) await toggleCheck(`do.${m.key}`, true)
            toast(gone ? 'Good. Have a safe ride.' : 'Good. It stays in the plan, and you need a new ticket.')
          }}
        >
          {gone ? 'Yes, I am on it' : 'It goes. I only gave back my ticket'}
        </button>
      </section>
    </>
  )
}

function Departure({ m }: { m: Moment }) {
  const { now, pack, line, today, ops } = useTrip()
  const minute = Math.floor(now / 300_000)
  // biome-ignore lint/correctness/useExhaustiveDependencies: every five minutes is often enough
  const quick = useMemo(() => sooner(pack, ops, m, now), [pack, ops, m.key, m.delay, m.start, minute])
  const o = m.option
  const by = byWhen(line, m)
  if (m.guess) return <AskTime m={m} />
  if (!o || by === null) return null
  const left = by - now
  const late = m.delay ? `${duration(m.delay * 60_000)} late` : null
  return (
    <section className="block dep" id="ride" data-hurry={left < 45 * 60_000}>
      <h3>
        Next {RIDE[o.mode]}, {dayWord(istDate(m.start), today)}
      </h3>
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
          <small>{m.change && m.change.at > now ? `In ${goalOf(throughTo(m))}` : 'Arrives'}</small>
          <b>
            {o.arr || m.delay || (o.dep && o.durationMin) ? istTime(throughTo(m).end) : '?'}
            {istDate(throughTo(m).end) !== istDate(m.start) ? <sup>+1</sup> : null}
          </b>
          {lately(throughTo(m)) && <small>Lately {throughTo(m).option?.lately}</small>}
        </div>
      </div>
      <p className="big">{optionName(o)}</p>
      {late && <p className="warn">{late}, as you told me. Check again before you leave.</p>}
      {quick && (
        <p className="option">
          <span className="best">Something else is there sooner</span>
          <b>{plainName(quick.o)}</b>
          <span>
            {quick.leaves
              ? `Leaves ${istTime(quick.leaves)}${istDate(quick.leaves) === today ? '' : ` on ${prettyDate(istDate(quick.leaves))}`}. `
              : ''}
            There about {istTime(quick.arrives ?? 0)}
            {istDate(quick.arrives ?? 0) === today ? '' : ` on ${prettyDate(istDate(quick.arrives ?? 0))}`}, this one at {istTime(m.end)}
            {istDate(m.end) === today ? '' : ` on ${prettyDate(istDate(m.end))}`}. Tap "It broke" to take it.
          </span>
        </p>
      )}
      <p>
        {o.from.name}
        {o.from.code ? ` (${o.from.code})` : ''} to {o.to.name}
        {o.to.code ? ` (${o.to.code})` : ''}
        {o.to.name !== goalOf(m) && `, then on to ${goalOf(m)}`}
      </p>
      <TicketStrip legId={m.leg?.id} />
      {m.leg?.firstMile && o === m.leg.primary && <p>{m.leg.firstMile}</p>}
      <p className="row wrap">
        <Trust claim={o} sources={pack.sources} what={optionName(o)} />
      </p>
      {m.leg &&
        notesOn(o, m.leg, m.date, undefined, now).map((w) => (
          <p key={w} className={GOOD.test(w) ? 'good' : 'warn'}>
            {w}
          </p>
        ))}
    </section>
  )
}

/** He is at the other end, and how he came is his own affair. A change like any other, so it can be taken back like any other. */
async function cameHere(t: Trip, m: Moment) {
  if (!m.leg) return
  const op: PlanOp = { kind: 'there', id: `there-${m.leg.id}`, legId: m.leg.id, at: t.now }
  if (await setOps([...t.ops, op])) toast(`Good. You are in ${m.leg.to}. The way goes on from there.`, () => undoOps())
}

/** The next train is out of reach. Until he settles that, the app must not pretend the rest of the day is true. */
function Stuck({ m }: { m: Moment }) {
  const t = useTrip()
  const { now } = t
  if (!m.cannot || !m.leg || !m.option) return null
  const { arrives, from, at, why, say, option } = m.cannot
  const gone = m.start < now
  // He is there at a good hour, only on another day: the dark is not what stops him.
  const passed = istDate(arrives) > m.date && istTime(arrives) < (m.leg.latest ?? m.option.till ?? '00:00')
  // The day itself is lost: moving the whole plan is the first answer, not the last.
  const dayLate = istDate(arrives) > istDate(m.start) || arrives - m.start > 6 * 3600_000
  const late = (
    <a {...link(`/fix?why=late&leg=${m.leg.id}`)} className={dayLate ? 'btn wide main' : 'btn wide'}>
      {dayLate ? 'Move the plan by a day' : 'I will be a day late'}
    </a>
  )
  if (why === 'unsure')
    return (
      <section className="block stuck" id="ride">
        <h2>
          {m.leg.from} to {m.leg.to}: I cannot say yet
        </h2>
        <p>
          {optionName(m.option)} leaves at <b>{istTime(m.start)}</b>, {dayWord(istDate(m.start), istDate(now))}. First type in the times of{' '}
          {plainName(option)}. Then I can tell you if you still catch it.
        </p>
      </section>
    )
  return (
    <section className="block stuck" id="ride">
      <h2>
        {gone && why !== 'dark' && why !== 'dead'
          ? `${m.leg.from} to ${m.leg.to}: choose again`
          : why === 'dark'
            ? passed
              ? `Too late for ${m.leg.to} on the planned day`
              : `Do not start for ${m.leg.to} today`
            : why === 'dead'
              ? say
              : why === 'place'
                ? `You will be in ${at.name}, not ${m.leg.from}`
                : `You cannot catch the ${istTime(m.start)}, ${dayWord(istDate(m.start), istDate(now))}`}
      </h2>
      <p>
        {why === 'dead' ? (
          `It was planned for ${dayWord(m.date, istDate(now))}, ${m.leg.from} to ${m.leg.to}. Take another one, or lose a day.`
        ) : (
          <>
            {arrives > now ? 'You reach' : 'You reached'} {why === 'place' || from.primary !== option ? at.name : from.to} at{' '}
            <b>{istTime(arrives)}</b>
            {istDate(arrives) !== istDate(now) && `, ${dayWord(istDate(arrives), istDate(now))}`}.{' '}
          </>
        )}
        {why === 'dead'
          ? ''
          : why === 'dark'
            ? passed
              ? `The plan had it on ${prettyDate(m.date)}. Choose what goes now.`
              : m.leg.latest
                ? `After ${m.leg.latest} that road gets dark before you arrive. Sleep in ${m.leg.from} and go in the morning.`
                : `The last one leaves at ${m.option.till}. Sleep in ${m.leg.from} and go in the morning.`
            : why === 'place'
              ? `${optionName(m.option)} leaves from ${m.option.from.name}. Choose one that leaves from where you are.`
              : `${optionName(m.option)} to ${m.leg.to} ${gone ? 'left' : 'leaves'} at ${istTime(m.start)}${istDate(arrives) !== istDate(m.start) ? ` on ${prettyDate(istDate(m.start))}` : ''}.${m.option.mode === 'flight' ? ' You must be at the airport two hours before, and the road there takes time.' : ''}`}
      </p>
      {dayLate && late}
      <h3>What still goes</h3>
      <Ways m={m} after={Math.max(arrives + 30 * 60_000, now)} />
      {!dayLate && late}
      <button type="button" className="btn wide" onClick={() => cameHere(t, m)}>
        I got to {m.leg.to} another way
      </button>
    </section>
  )
}

/** Only a backup holds the photos twice. Once in the evening, when he sits still, and only if the last one is old. */
function BackupNudge() {
  const t = useTrip()
  const row = useLive(async () => (await db.kv.get('backupAt')) ?? null)
  const at = Number(row?.v ?? 0)
  // A ticket that exists once is the one thing he cannot replace at a counter.
  const alone = t.tickets.filter((x) => x.files.length > 0 && x.updatedAt > at).length
  if (row !== undefined && alone > 0 && !(t.focus.current?.leg && t.phase === 'during'))
    return (
      <a {...link('/keep')} className="nudge">
        <b>{alone === 1 ? 'One ticket is only on this phone' : `${alone} tickets are only on this phone`}</b>{' '}
        <span>One tap puts everything in a file you can send to yourself.</span>
      </a>
    )
  if (row === undefined || t.phase !== 'during' || t.dayNo < 2) return null
  const days = Math.floor((t.now - at) / 86_400_000)
  const hour = Number(istTime(t.now).slice(0, 2))
  if (hour < 19 || days < 2) return null
  return (
    <a {...link('/keep')} className="nudge">
      <b>{at ? `Last backup: ${days} days ago` : 'No backup yet'}</b>{' '}
      <span>One tap puts pages, photos and tickets in a file you can send to yourself.</span>
    </a>
  )
}

/** The days before: his list is the screen, and the first thing on it is the headline. */
function Before() {
  const t = useTrip()
  const first = t.line[0]
  const ride = t.line.find((m) => m.leg)
  const [d] = useDues().filter((x) => !x.past)
  const finish = useFinish()
  return (
    <main className="page now">
      <Sky>
        <p className="kicker">
          <span>{prettyDate(t.today)}</span>
          {ride && <span>First ride in {duration(ride.start - t.now)}</span>}
        </p>
        <div className="say">
          {d ? (
            <>
              <p className="when">Do this first</p>
              <h1 className="huge">{d.title}</h1>
              <p className="lead">
                <When d={d} />
              </p>
            </>
          ) : (
            <h1 className="huge">You are ready. Sleep now.</h1>
          )}
        </div>
      </Sky>
      {d && (
        <section className="paper">
          <TodoBody d={d} brief />
          {tried(d) ? (
            <Tried d={d} big />
          ) : (
            <button type="button" data-fold className="btn main wide tall" onClick={() => finish([d], 'Done. Here is the next one.')}>
              Done, next one
            </button>
          )}
        </section>
      )}
      <section className="block" id="todo">
        <h3>Then these, the most urgent first</h3>
        <TodoList skip={d?.id} />
      </section>
      {first && (
        <section className="block">
          <h3>It starts with this</h3>
          <p className="big">{first.item.text}</p>
          <p>
            {prettyDate(first.date)}, {istTime(first.start)}
          </p>
        </section>
      )}
      <section className="block">
        <h3>The truth about this trip</h3>
        <p className="big">{t.pack.verdict.headline}</p>
        <a {...link('/truth')} className="btn wide">
          Read it before you go
        </a>
      </section>
      <a {...link('/lists')} className="btn wide">
        The bag, the permits, all lists
      </a>
    </main>
  )
}

function After() {
  const t = useTrip()
  const [still, setStill] = useState(false)
  const last = t.line.filter((m) => m.leg).at(-1)
  // A cancelled flight looks the same from here as a good one. Only he knows.
  if (last?.leg && !t.done.has(last.key) && t.now < last.end + 36 * 3600_000)
    return (
      <main className="page now">
        <Sky>
          <p className="kicker">
            <span>
              {last.option?.from.name ?? last.leg.from} to {goalOf(last)}, {istTime(last.start)}
            </span>
          </p>
          <div className="say">
            <h1 className="huge">Are you home?</h1>
          </div>
        </Sky>
        <section className="paper">
          <button type="button" className="btn wide main tall" onClick={() => toggleCheck(`do.${last.key}`, true)}>
            Yes, I am home
          </button>
          <button type="button" className="btn wide tall" aria-expanded={still} onClick={() => setStill(!still)}>
            No, I missed it or it did not go
          </button>
          {still && (
            <>
              <h2>What still goes</h2>
              <Ways m={last} after={t.now} not={{ option: t.plan.options[last.leg.id] ?? 0, later: 0 }} />
              <p className="howto">
                <b>What I noted before you left:</b> {last.leg.ifItBreaks}
              </p>
            </>
          )}
        </section>
      </main>
    )
  return (
    <main className="page now">
      <Sky>
        <p className="kicker">
          <span>The box is empty</span>
        </p>
        <div className="say">
          <h1 className="huge">{t.plan.states.length} states</h1>
          <p className="lead">You are home, or close to it. The road is in the journal now.</p>
          {t.plan.short.length > 0 && (
            <p className="dim">
              You also set foot in {t.plan.short.map((c) => STATES[c].name).join(', ')}. The time there was too short to count.
            </p>
          )}
        </div>
      </Sky>
      <section className="paper">
        <a {...link('/journal')} className="btn wide main">
          Read it from day one
        </a>
        <a {...link('/keep')} className="btn wide">
          Save a backup today
        </a>
      </section>
    </main>
  )
}

/** Where he sleeps next, worked out from where he will be. Never from the page of a day that has moved on without him. */
export function Tonight({ night, page, title = 'Tonight' }: { night: Night; page?: TripDay; title?: string }) {
  const t = useTrip()
  if (night.kind === 'home')
    return (
      <section className="block" id="bed">
        <h3>{title}</h3>
        <p className="big">Your own bed</p>
        <p>{night.leaving ? 'Sleep long. The next beds are harder.' : 'The bag can wait.'}</p>
      </section>
    )
  if (night.kind === 'ride') {
    const { m } = night
    const off = m.change && m.change.at > t.now ? m.change : null
    const last = throughTo(m)
    const until = off ? off.at : last.end
    const place = off ? off.spot.name : goalOf(last)
    return (
      <section className="block" id="bed">
        <h3>{title}</h3>
        <p className="big">
          {m.start <= t.now ? 'You sleep on the way' : `You sleep on board: ${m.option ? plainName(m.option) : m.leg?.to}`}
        </p>
        <p>
          {m.start > t.now && !m.guess && `It leaves at ${istTime(m.start)}. `}
          {m.guess
            ? 'I do not know its times yet. Look them up before dark.'
            : `${place} at about ${istTime(until)}. Set an alarm for ${alarmFor(t.line, m, until, t.now)}.`}
        </p>
      </section>
    )
  }
  // A room he may have booked in the town the plan meant for tonight.
  const booked = page?.stay && !isBerth(page) && apart(night.spot, page.stay) ? page.stay : null
  return (
    <>
      {booked && (
        <p className="warn block">
          {t.focus.stuck && istDate(t.focus.stuck.start) <= nightDate(t.now)
            ? `You may not reach ${booked.area} tonight. Choose your way first. If it gets too late, ring your room there.`
            : `You do not reach ${booked.area} tonight. If you have a room there, ring them now: many move it to another night if you call.`}
        </p>
      )}
      {night.day?.stay ? (
        <StayCard stay={night.day.stay} day={night.day} title={title} night={page ? undefined : nightDate(t.now)} />
      ) : (
        <section className="block" id="bed">
          <h3>{title}</h3>
          <p className="big">Find a room near {night.spot.name}</p>
          <p>
            {night.early
              ? `Your flight leaves at ${istTime(night.early.start)}. Be there two hours before, so do not sleep across the city.`
              : `No bed was planned here. Look close to the station first, and take a room ${roomBy(t.now)}.`}
          </p>
          <a {...link('/help/no-room-midnight')} className="btn wide">
            How to find a room
          </a>
        </section>
      )}
    </>
  )
}

const jump = (id: string) => () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
function Line({ word, when, row, to, id, fold }: { word: string; when?: string; row: Row; to: string; id?: string; fold?: boolean }) {
  return (
    <li className={`g-${row.tone}`} data-fold={fold || undefined}>
      <a {...(id ? { href: `#${id}`, onClick: jump(id) } : link(to))}>
        <span className="g-word">
          {word}
          {when && <small>{when}</small>}
        </span>
        <span className="g-say">
          <b>{row.big}</b>
          <span>{row.small}</span>
        </span>
      </a>
    </li>
  )
}

/** Rooms and tickets for a plan that is no longer his. Said here, because tomorrow there is less money back. */
function InVain() {
  const t = useTrip()
  const rooms = looseRooms(t.pack, t.plan, t.beds, t.today)
  const tickets = looseTickets(t.pack, t.bookings, t.tickets, t.line, t.now, t.done).filter((x) => x.at - t.now < 4 * 86_400_000)
  if (!rooms.length && !tickets.length) return null
  return (
    <section className="block stuck">
      <h2>Not for you any more</h2>
      {tickets.slice(0, 3).map((x) => (
        <p key={x.row.id}>
          You still hold {x.name}, {prettyDate(istDate(x.at))}
          {x.timed && `, ${istTime(x.at)}`}. Cancel it for the refund.{' '}
          <a {...link(x.row.legId && t.bookings.some((b) => b.leg.id === x.row.legId) ? `/tickets/${x.row.legId}` : '/tickets')}>Open it</a>
        </p>
      ))}
      {rooms.map((r) => (
        <div key={r.day}>
          <p>
            <b>{r.room.name}</b> is booked for {prettyDate(r.was)}.{' '}
            {r.now ? `You come on ${prettyDate(r.now)}.` : 'You do not come there any more.'} Ring them today.
          </p>
          {r.room.phone && <Call number={r.room.phone}>Call the hotel</Call>}
          <p className="row wrap">
            {r.now && (
              <button type="button" className="btn" onClick={() => setBed(r.day, { ...r.room, date: r.now ?? undefined })}>
                They moved it
              </button>
            )}
            <button type="button" className="btn" onClick={() => setBed(r.day, null)}>
              I cancelled it
            </button>
          </p>
        </div>
      ))}
    </section>
  )
}

/** Three days late, or a flight he never spoke of again. Before anything else is true, he has to say where he is. */
function WhereAreYou({ m }: { m: Moment }) {
  const t = useTrip()
  const checks = useChecks()
  const mark = `here.${m.key}.${t.today}`
  const here = checks.has(mark)
  const setHere = (on: boolean) => toggleCheck(mark, on)
  if (!m.leg || !m.cannot) return null
  const keys = caughtUp(t.line, t.now, t.done).map((x) => x.key)
  const then = whereAt(t.line, t.now, new Set([...t.done, ...keys]))
  const town = then.riding ? `on the way to ${goalOf(then.riding)}` : `in ${then.spot?.name}`
  // There and back again by now, or still on this side: the same town, and two different answers.
  const round = !then.riding && !apart(then.spot, m.cannot.at)
  // Every town on the way that he may have reached and not left again.
  const towns = t.line
    .filter((x) => x.leg && !x.own && x.n >= m.n && x.start <= t.now && !x.on)
    .filter((x) => then.riding || apart(then.spot, x.leg?.primary.to))
    .filter((x, i, all) => all.findIndex((y) => y.leg?.to === x.leg?.to) === i)
    .slice(0, 3)
  return (
    <section className="block stuck" id="ride">
      <h2>Where are you now?</h2>
      <p>
        {m.leg.from} to {m.leg.to} was planned for {prettyDate(m.date)}, and you never told me how it went. Everything after it waits for
        your answer.
      </p>
      <button
        type="button"
        className="btn main wide tall"
        onClick={async () => {
          // He is there: also out of it. Else the next screen has him on the way to the town he has just named.
          const out = keys.filter((k) => k !== then.riding?.key).map((k) => `do.${k}.off`)
          if (await tickAll([...keys.map((k) => `do.${k}`), ...out])) toast('Good. The plan goes on from here.')
        }}
      >
        {round ? `I was in ${m.leg.to}, and now I am ${town}` : `I am ${town}, as planned`}
      </button>
      {towns.map((x) => (
        <button
          key={x.key}
          type="button"
          className="btn wide tall"
          onClick={async () => {
            await cameHere(t, x)
          }}
        >
          I got to {x.leg?.to}, not further
        </button>
      ))}
      <button type="button" className="btn wide tall" aria-expanded={here} onClick={() => setHere(!here)}>
        I am still near {m.cannot.at.name}
      </button>
      {m.cannot.why === 'lost' && <AskTime m={m} aboard />}
      {here && (
        <>
          <h3>What goes from here</h3>
          <Ways m={m} after={t.now + 30 * 60_000} />
          <a {...link(`/fix?why=late&leg=${m.leg.id}`)} className="btn wide">
            Make a new plan from today
          </a>
        </>
      )}
    </section>
  )
}

/** One word is no help at four in the morning. "Sleep" says until when. */
const headline = (m: Moment | undefined, up: number | null, wake: string) =>
  !m
    ? ''
    : BARE_SLEEP.test(m.item.text) && up !== null
      ? `Sleep. Alarm for ${istTime(up)}`
      : m.item.kind === 'sleep' && wake && !/alarm/i.test(m.item.text)
        ? `${m.item.text.replace(/([^.])$/, '$1.')} Alarm at ${wake}.`
        : m.item.text
/** A long sentence is a headline and what stands under it. */
function split(text: string): [string, string] {
  if (text.length < 52) return [text, '']
  // "Sleep." alone says too little: the alarm goes with it.
  const one = text.search(/[.:] /)
  const two = one > 0 && one < 12 ? text.indexOf('. ', one + 2) : -1
  const i = two > 0 && two < 52 ? two : one
  return i > 0 && i < 70 ? [text.slice(0, i + 1).replace(/:$/, ''), text.slice(i + 2)] : [text, '']
}

/** He would rather sleep on the way. The rides of this evening that keep the next days whole, one tap from the first screen. */
/** Before he leaves a state for good: is its photo taken, and its reel? Afterwards it is too late. */
function Keepsake({ code, m }: { code: StateCode; m: Moment }) {
  const t = useTrip()
  const book = useBook('trip')
  // Back within days, and there is time for it then. Back at the very end is too late to count on.
  const away =
    m.leg?.states.at(-1) !== code &&
    !t.line.some((x) => x.start > m.end && x.start < m.end + 3 * 86_400_000 && x.leg?.states.at(-1) === code)
  if (!book || !away || m.start - t.now > 14 * 3600_000) return null
  const mine = tally(book.rows, [code]).by.get(code)
  if ((mine?.has ?? 0) === 2) return null
  const what = mine?.photo.length ? 'a reel' : mine?.video.length ? 'a photo' : 'a photo and a reel'
  return (
    <Line
      word="Record"
      row={{
        big: `${STATES[code].name}: ${what}`,
        small: m.guess ? 'Before you leave it.' : `Before you leave it at ${istTime(m.start)}.`,
        tone: 'plain',
      }}
      to="/record"
    />
  )
}
/** "The boarding point on your ticket" is no place on a map. */
const VAGUE = /boarding point/i

function LeaveTonight({ m }: { m: Moment }) {
  const t = useTrip()
  const [open, set] = useState(false)
  /** The ride in the plan leaves tonight anyway. Then the question is only which one. */
  const evening = istTime(m.start) >= '19:00'
  const from = Math.max(t.now + 45 * 60_000, istToMs(t.today, '18:00'))
  const minute = Math.floor(from / 600_000)
  // biome-ignore lint/correctness/useExhaustiveDependencies: every ten minutes is often enough
  const n = useMemo(
    () =>
      choices(t.pack, t.ops, m, from, { option: t.plan.options[m.leg?.id ?? ''] ?? 0, later: 0 }).filter(
        (w) =>
          w.leaves !== null &&
          w.arrives !== null &&
          !w.breaks &&
          // Three hours are a breakfast and a fort. Less is only a change of bus.
          (w.turn ?? 99 * 3600_000) >= 3 * 3600_000 &&
          !w.o.full &&
          istDate(w.leaves) === t.today &&
          istDate(w.arrives) > t.today &&
          (evening ? w.leaves !== m.start : w.leaves > m.start + 2 * 3600_000),
      ).length,
    [t.pack, t.ops, m.key, m.start, minute],
  )
  if (!n || (evening && m.option?.mode !== 'bus')) return null
  return (
    <li className="g-moon">
      <button type="button" className="tonight" onClick={() => set(true)}>
        <span className="g-word">Or</span>
        <span className="g-say">
          <b>{evening ? 'Take another bus tonight' : 'Leave tonight instead'}</b>
          <span>
            {n} {evening ? 'more ' : ''}night {n === 1 ? 'ride' : 'rides'}, with a bed
          </span>
        </span>
      </button>
      {open && (
        <Sheet title={evening ? 'Tonight' : 'Leave tonight'} onClose={() => set(false)}>
          <p>Book the seat first, then tap it here. The rest of the plan moves with it.</p>
          <Ways
            m={m}
            after={from}
            only={(w) => w.leaves !== null && istDate(w.leaves) === t.today}
            not={{ option: t.plan.options[m.leg?.id ?? ''] ?? 0, later: 0 }}
            onTaken={() => {
              set(false)
              scrollTo(0, 0)
            }}
          />
        </Sheet>
      )}
    </li>
  )
}

/** The same count as on the road. A state he only hurries through is none of them, and that is said. */
function stateNo(t: Trip, code: StateCode): string {
  const list = Object.keys(placesOf(t.pack).days).filter((s) => t.plan.states.includes(s as StateCode))
  const n = list.indexOf(code) + 1
  return n ? `State ${n} of ${list.length}` : 'On the way through'
}
export function Now() {
  const t = useTrip()
  const [broke, setBroke] = useState<boolean | 'still' | 'missed' | 'late'>(false)
  // An answer that says "choose how you go on" opens the choice itself. The address is used once, or the sheet would come back.
  useEffect(() => {
    const said = new URLSearchParams(location.search).get('broke')
    if (said !== 'missed' && said !== 'late') return
    setBroke(said)
    history.replaceState(history.state, '', location.pathname)
  }, [])
  const dues = useDues()
  const slow = t.line.find((m) => m.leg && !m.cannot && m.start > t.now && (m.delay ?? 0) >= 120)
  const minute = Math.floor(t.now / 300_000)
  // biome-ignore lint/correctness/useExhaustiveDependencies: every five minutes is often enough
  const better = useMemo(() => slow && sooner(t.pack, t.ops, slow, t.now), [t.pack, t.ops, slow?.key, slow?.start, minute])
  if (t.phase === 'before') return <Before />
  if (t.phase === 'after') return <After />
  const { next, later, stuck } = t.focus
  // The night is over when the first step of the morning is near, whatever the line about sleep still says.
  const dawn = Number(istTime(t.now).slice(0, 2))
  const up = t.focus.current?.item.kind === 'sleep' && dawn >= 3 && dawn < 10 && next && !next.leg && next.start - t.now <= 30 * 60_000
  const current = up ? undefined : t.focus.current
  const lost = lostTrack(t.focus, t.now)
  // A train is not "nothing until 06:10": he has to stand there before.
  const until = next ? (byWhen(t.line, next) ?? next.start) : 0
  /** A ride within the next hours, also one just after midnight: then this is no day of rest any more. */
  const rides = t.line.find((m) => m.leg && !m.cannot && m.start > t.now && !t.done.has(m.key) && (!stuck || m.n < stuck.n))
  const tonight0 = Boolean(rides && (byWhen(t.line, rides) ?? rides.start) - t.now < 8 * 3600_000)
  // What comes tomorrow is not something to do now.
  const rest = !current && next && !next.guess && istDate(until - 4 * 3600_000) !== t.today && until - t.now > 8 * 3600_000
  // Nothing for hours: he is free, and that is the news. What comes then stands below it.
  const free = !current && !rest && next && !next.guess && next.start - t.now > 2.5 * 3600_000
  const main = current ?? (rest || free ? undefined : next)
  const day = t.day?.type === 'trip' ? t.day.src : (current ?? next)?.day
  const night = nightAt(t.pack, t.plan, t.line, t.now, t.done)
  const g = glance({ ...t, night, dues })
  const nextLeg = g.leg
  const ready = (id: string) => ['booked', 'waitlisted'].includes(t.bookings.find((b) => b.leg.id === id)?.status ?? '')
  /** A shared jeep has no ticket to get. */
  const ticketWord = (m: Moment, none = 'Get the ticket') =>
    m.leg && ready(m.leg.id) ? 'Show my ticket' : m.option?.book.rule === 'on-the-spot' ? 'About this ride' : none
  const soon = nextLeg && nextLeg.start - t.now < 6 * 3600_000
  const moving = Boolean(current?.leg)
  const ends = current && throughTo(current)
  /** He has said that he sits in it. Near the end the button asks if he is there. */
  const aboard = Boolean(current?.leg && t.done.has(current.key))
  /** A jeep has no timetable and is often there early. */
  const onRoad = current?.option && !/^(train|flight)$/.test(current.option.mode)
  const nearly = Boolean(
    current?.leg &&
      ends &&
      !current.guess &&
      t.now > ends.end - (onRoad ? Math.max(20 * 60_000, (ends.end - current.start) * 0.35) : 20 * 60_000),
  )
  /** The days he took to get well are behind him, and the plan goes on today. */
  const rested = t.day?.type === 'trip' && t.plan.days.some((d) => d.type === 'free' && d.reason === 'ill' && d.date < t.today)
  const code = stateAt(t.line, t.now, t.done) ?? day?.states[0]
  const riding = whereAt(t.line, t.now, t.done).riding
  // After midnight, tonight is still last night's page.
  const tonight = t.plan.days.find((d) => d.date === nightDate(t.now))
  // The chart is made hours before the train goes. That is when he has to look, not half an hour before it.
  const charted = main?.leg ? main : moving ? undefined : t.line.find((m) => m.leg && m.start > t.now)
  const charts = (m: Moment) => t.bookings.find((b) => b.leg.id === m.leg?.id)?.chart ?? chartBy(m.start)
  const wait =
    charted?.leg &&
    !charted.cannot &&
    // At night he may sleep on: eight hours before is early enough to be woken by it.
    t.now >=
      (main === charted || (istTime(t.now) >= '07:00' && istTime(t.now) < '22:00')
        ? charts(charted)
        : Math.max(charts(charted), charted.start - 8 * 3600_000)) &&
    t.bookings.find((b) => b.leg.id === charted.leg?.id)?.status === 'waitlisted'
  // It left with him or without him. Until he has said which, no berth is his and no town at the other end either.
  const asked = unsaid(t.line, t.bookings, t.now, t.done)
  const off = (m?: Moment) => t.bookings.find((b) => b.leg.id === m?.leg?.id)?.ticket?.status === 'cancelled'
  /** His ticket for the next ride is cancelled, and nobody has said yet if the ride is, too. */
  const called = asked && off(asked) ? asked : nextLeg && off(nextLeg) && nextLeg.start - t.now < 24 * 3600_000 ? nextLeg : undefined
  // The first screen must not send him to a train that may not go, nor hide that something else is there sooner.
  const quick = slow && slow.key === nextLeg?.key ? better : undefined
  if (called && called === nextLeg)
    g.ride = {
      ...g.ride,
      small: `Your ticket is cancelled. Is the ${RIDE[called.option?.mode ?? 'train']}, too? Answer ${moving ? 'below' : 'above'}.`,
      tone: 'now',
    }
  else if (quick?.leaves)
    g.ride = {
      ...g.ride,
      small: `${duration((nextLeg?.delay ?? 0) * 60_000)} late. ${quick.o.number ?? plainName(quick.o)} at ${istTime(quick.leaves)} is there sooner: tap It broke.`,
      tone: 'now',
    }
  // Not answered, and it should be in by now: he is in one of two towns, and the rows must not choose one for him.
  if (asked?.leg && t.now >= asked.end) {
    const either = { big: `${asked.leg.from} or ${asked.leg.to}?`, small: 'First say above if you were let on.', tone: 'now' as const }
    g.ride = either
    g.sleep = either
  }
  // A trouble days ahead is worth a line, not the whole screen.
  const near = stuck && stuck.start - t.now < 48 * 3600_000
  const change = moving && current?.change ? current.change : null
  const before = change && t.now < change.at
  const onto = secondPart(t.line, t.now)
  const between = change && !before && (change.gone || t.now < (change.leaves ?? change.at + 3 * 3600_000))
  // No room was planned for this town. Late in the day that is the one thing left to do.
  const room = needsRoom(night, t.now, t.done)
  const slot = night?.kind === 'bed' && night.day ? t.beds.get(night.day.day) : undefined
  const roomSaved = Boolean(slot && (!slot.date || slot.date === nightDate(t.now)))
  const quiet = !t.line.some((m) => m.leg && m.start < t.now && istDate(m.end) === t.today)
  const hour = Number(istTime(t.now).slice(0, 2))
  const late = hour >= 22 || hour < 5
  // Hours after he lay down, "Sleep early" is no advice any more.
  const lying =
    main?.item.kind === 'sleep' &&
    !main.item.ride &&
    !riding &&
    t.now - main.start > 2 * 3600_000 &&
    !/\b(no|without an?) alarm\b/i.test(main.item.text)
  // He said that he is ill: no temple on a hill is worth it.
  const sick = t.body.ill && main?.item.kind === 'see'
  const words = lying ? 'Sleep.' : sick ? `Lie down. This can wait: ${main?.item.text}` : ''
  const [title, more] = split(
    headline(words && main ? { ...main, item: { ...main.item, text: words } } : main, getUp(t.line, t.now, t.done), g.wake),
  )
  // In the evening the Sleep row says it, but not when he sleeps on board: then the ride before that sleep needs its own alarm.
  const nap = !current && night?.kind === 'ride' && night.m.start > t.now && (hour >= 20 || hour < 3) ? (byWhen(t.line, night.m) ?? 0) : 0
  /** Off the night bus: he is awake, and an alarm for the first tea makes no sense. */
  const upAlready = t.line.some((m) => m.leg && !m.cannot && m.end <= t.now && t.now - m.end < 4 * 3600_000 && istDate(m.start) !== t.today)
  const ring = upAlready ? null : (ringsAt(t.line, t.now, t.done) ?? (nap - t.now > 1.5 * 3600_000 ? nap - 45 * 60_000 : null))
  const alarm =
    ring !== null && !lost && !asked && !`${title} ${more} ${hour >= 3 && hour < 12 ? '' : g.sleep.small}`.includes(istTime(ring))
      ? istTime(ring)
      : ''
  // He is there, the next ride is gone, and another one leaves soon. Then the bag can wait.
  const left0 = stuck?.leg && stuck.cannot && stuck.cannot.arrives <= t.now && !moving ? stuck : undefined
  const soonest = left0?.leg
    ? Math.min(
        ...waysOn(t.pack, left0.leg, left0.date, t.now + 10 * 60_000, undefined, { at: left0.cannot?.at, called: t.plan.called }).flatMap(
          (w) => w.leaves ?? [],
        ),
      )
    : Number.POSITIVE_INFINITY
  const hurry = soonest - t.now < 3 * 3600_000 ? soonest - t.now : undefined
  // The chart of the next train is made before his alarm rings, and he has no ticket for it. Then "Sleep" is the wrong word.
  const ticketed = rides && t.bookings.find((b) => b.leg.id === rides.leg?.id)
  const seat = free || rest ? ticketed : undefined
  /** A bus or a flight within a day, not bought yet: he is not free, he has one thing to do. */
  const buy =
    ticketed?.status === 'to-book' &&
    ticketed.ticket?.status !== 'cancelled' &&
    /^(bus|flight)$/.test(ticketed.option.mode) &&
    ticketed.option.book.rule !== 'on-the-spot' &&
    ticketed.departs - t.now < 20 * 3600_000 &&
    hour >= 6
      ? ticketed
      : undefined
  /** The seat comes before the sight, the meal and the bag. Only a ride, a way to it and sleep come before the seat. */
  const buyNow = Boolean(
    buy && (!main || (istDate(buy.departs) === t.today && !main.leg && !/^(move|sleep)$/.test(main.item.kind) && !lost && !asked)),
  )
  const first =
    seat?.status === 'to-book' &&
    seat.option.mode === 'train' &&
    seat.option.book.rule !== 'on-the-spot' &&
    (seat.opens === null || seat.opens <= t.now) &&
    seat.chart > t.now &&
    seat.chart < until
      ? seat
      : undefined
  // On paper it is in, and he has not said that he is there. These weeks that often means that he still sits in it.
  const rolling = !moving && !asked && !lost ? legsInHand(t.line, t.now, t.done).gone : undefined
  const maybeOn =
    /^(train|bus)$/.test(rolling?.option?.mode ?? '') &&
    rolling &&
    t.now >= rolling.end &&
    t.now < inBy(rolling) + 3 * 3600_000 &&
    !rolling.on
      ? rolling
      : undefined
  /** The alarm rang, the train had left. Where does he lie down again? */
  const back = free || (rest && late) ? lastBed(t.plan, t.line, t.now) : undefined
  let head: ReactNode
  if (called && !moving) head = <Called m={called} />
  else if (asked) head = <Waitlisted m={asked} />
  else if (wait && charted) head = <Waitlisted m={charted} />
  else if (lost)
    head = (
      <>
        <p className="when">I lost track of you</p>
        <h1 className="huge">Tell me where you are</h1>
      </>
    )
  else if (room && !main && !(stuck && stuck.start - t.now < 6 * 3600_000))
    head = (
      <>
        <p className="when">Nothing more today</p>
        <h1 className="huge">Take a room {nearTown(room)}</h1>
        <p className="lead">None was planned here. Ask to see it first, then eat, wash and charge everything.</p>
      </>
    )
  else if (stuck?.leg && ((!main && !rest && !free) || hurry))
    head = (
      <>
        <p className="when">Stop here for a moment</p>
        <h1 className="huge">How do you get to {stuck.leg.to}?</h1>
        {hurry !== undefined && <p className="lead">One of the ways below leaves in {duration(hurry)}.</p>}
      </>
    )
  else if (t.plan.ill.includes(t.today) && !main && !tonight0 && !(next && istDate(next.start) === t.today))
    head = (
      <>
        <h1 className="huge">Lie down. Get well first.</h1>
        <p className="lead">Small sips every few minutes, water with ORS. Nothing to catch today.</p>
        <a {...link('/help')} className="btn wide">
          It gets worse
        </a>
      </>
    )
  else if (buyNow && buy)
    head = (
      <>
        <p className="when">
          Leaves {istDate(buy.departs) === t.today ? 'today' : prettyDate(istDate(buy.departs))}, {istTime(buy.departs)}
        </p>
        <h1 className="huge">Book your {RIDE[buy.option.mode]} now</h1>
        <p className="lead">
          {plainName(buy.option)} to {buy.leg.to}
          {buy.option.fare?.lowInr ? `, about ₹${buy.option.fare.lowInr}` : ''}.
          {buy.option.seatsSeen && buy.option.seatsSeen.length < 40 ? ` Seats: ${buy.option.seatsSeen}.` : ''}{' '}
          {main ? `Then: ${title}` : `After that you are free until ${istTime(until)}.`}
        </p>
        {/counter|stand|operator/i.test(buy.option.book.where) && (
          <button
            type="button"
            className="quiet still"
            onClick={async () => {
              const of = { legId: buy.leg.id, option: buy.optionIndex, title: `${buy.leg.from} to ${buy.leg.to}`, date: buy.sits }
              const was = buy.ticket?.status ?? 'to-book'
              if (await saved(() => saveTicket(of, { status: 'not-needed', date: buy.sits })))
                toast('Good. Be there early.', () => saveTicket(of, { status: was }))
            }}
          >
            I buy it there
          </button>
        )}
      </>
    )
  else if (first)
    head = (
      <>
        <p className="when">
          Its chart is made at {istTime(first.chart)}, in {duration(first.chart - t.now)}
        </p>
        <h1 className="huge">
          Book {first.option.number ?? plainName(first.option)} first.{late ? ' Then sleep.' : ''}
        </h1>
        <p className="lead">
          After that only what is left over is sold.
          {/* irctc.com/internet-ticketing.php, seen 30 December 2026 */}
          {istTime(t.now) >= '23:45' || istTime(t.now) < '00:20' ? ' IRCTC rests from 23:45 to 00:20. Try again after that.' : ''}
        </p>
      </>
    )
  else if (next && (free || (rest && late)))
    head = (
      <>
        <p className="when">Nothing for {duration(until - t.now)}</p>
        <h1 className="huge">
          {ring !== null || (until - t.now > 3 * 3600_000 && (late || (hour >= 20 && until - t.now < 9 * 3600_000)))
            ? 'Sleep.'
            : 'You are free.'}{' '}
          Nothing until {until - t.now > 20 * 3600_000 ? `${dayWord(istDate(until), t.today)}, ` : ''}
          {istTime(until)}
        </h1>
        {back?.stay && <p className="lead">Go back to last night's room, {back.stay.area}. Or ask for the waiting room at the station.</p>}
        <p className="lead">Then: {next.item.text.replace(/\b(3A|2A|AC) now\b/, `$1 at ${next.item.at}`)}</p>
      </>
    )
  else if (!current && (t.day?.type === 'free' || rest) && !tonight0 && !(next && istDate(next.start) === t.today)) {
    // Whoever sat in a train today had no day of rest, whatever the calendar calls it.
    const off = quiet
    // A free day is the day to buy the seat for tomorrow. Before the washing.
    const seat = t.bookings.find(
      (b) =>
        b.status === 'to-book' &&
        b.departs > t.now &&
        b.departs - t.now < 36 * 3600_000 &&
        b.option.book.rule !== 'on-the-spot' &&
        (b.opens === null || b.opens <= t.now || b.option.book.openNow),
    )
    const say = seat && `First book ${seat.option.number ?? plainName(seat.option)} for ${dayWord(istDate(seat.departs), t.today)}. `
    head = (
      <>
        <h1 className="huge">{off ? 'Rest day' : 'That was the last thing today'}</h1>
        <p className="lead">
          {!off
            ? `${say ?? ''}Eat, wash, charge everything.`
            : roomSaved
              ? `Nothing to catch today. ${say ?? ''}Sleep, wash your clothes, call home.`
              : `Nothing to catch today. ${say ?? ''}${say ? 'Then' : 'First'} be sure of a room for tonight. Then sleep, wash your clothes, call home.`}
        </p>
      </>
    )
  } else if (main)
    head = (
      <>
        <p className="when">
          {onto && !change?.gone && t.now >= onto.by - 45 * 60_000
            ? `In ${duration(onto.leaves - t.now)}`
            : current
              ? 'Now'
              : main.guess
                ? 'Time not known yet'
                : `In ${duration(main.start - t.now)}, ${main.loose ? 'about' : 'at'} ${istTime(main.start)}`}
        </p>
        <h1 className="huge">
          {between
            ? change.gone
              ? `Stay in ${change.spot.name} and choose the next one`
              : onto && t.now >= onto.by - 45 * 60_000
                ? `On to ${onto.to} at ${istTime(onto.leaves)}`
                : onto && late && onto.leaves - t.now > 2 * 3600_000
                  ? `Sleep. Alarm at ${istTime(onto.wake)}.`
                  : onto && istDate(onto.leaves) !== t.today
                    ? `Take a room ${/airport|station|junction|stand/i.test(change.spot.name) ? 'near' : 'in'} ${change.spot.name}`
                    : onto && onto.leaves - t.now > 3 * 3600_000
                      ? `In ${change.spot.name} until ${istTime(onto.leaves)}`
                      : `Change in ${change.spot.name}`
            : moving && current && (aboard || t.now > current.start + 10 * 60_000)
              ? `On the way to ${before ? change.spot.name : goalOf(ends ?? current)}`
              : title}
        </h1>
        {moving && current && !current.guess && !between ? (
          <div className="riding">
            <Walker walking size={54} />
            <p>
              {t.now >= (ends ?? current).end ? (
                <>
                  On paper it came in at {istTime((ends ?? current).end)}. Lately it was about <b>{(ends ?? current).option?.lately}</b>.
                </>
              ) : (
                <>
                  There in <b>{duration((before ? change.at : (ends ?? current).end) - t.now)}</b>, around{' '}
                  {istTime(before ? change.at : (ends ?? current).end)}
                  {(before ? change.late : current.delay)
                    ? `, ${duration(((before ? change.late : current.delay) ?? 0) * 60_000)} late`
                    : ''}
                  {!before && lately(ends ?? current)}
                </>
              )}
              {!t.done.has(current.key) && t.now < current.start + 3 * 3600_000 && hurried(t.line, current) && (
                <>
                  <br />
                  You had little time to change. Not on it? Tap "It broke".
                </>
              )}
            </p>
          </div>
        ) : (
          !between && (
            <>
              {(more || (main.item.place && !riding)) && <p className="lead">{more || main.item.place}</p>}
              {riding && !riding.guess && main.item.kind === 'sleep' && (
                <p className="lead">
                  {riding.change && t.now < riding.change.at
                    ? `You get down in ${riding.change.spot.name} at about `
                    : `You get down in ${goalOf(throughTo(riding))} at about `}
                  <b>{istTime(riding.change && t.now < riding.change.at ? riding.change.at : inBy(throughTo(riding)))}</b>.
                </p>
              )}
            </>
          )
        )}
      </>
    )
  else if (g.over)
    head = (
      <>
        <h1 className="huge">Nearly home</h1>
        <p className="lead">The last journey is behind you. If it did not go, tap "It broke".</p>
      </>
    )
  else head = <h1 className="huge">That was the last thing today</h1>

  return (
    <main className="page now">
      <div className="first">
        <Sky>
          <p className="kicker">
            <span>
              Day {t.dayNo} · {prettyDate(t.today)}
            </span>
            {code && (
              <span lang={STATES[code].lang} className="own">
                {STATES[code].own}
              </span>
            )}
          </p>
          <div className="say">
            {head}
            {alarm && (
              <p className="lead ring">
                {hour < 6 && !first && !/^You are there/.test(title) && 'Sleep on. '}Alarm at <b>{alarm}</b>. Set it in your phone's clock:
                this app cannot ring.
              </p>
            )}
            {maybeOn && (
              <button type="button" className="quiet still" onClick={() => setBroke('still')}>
                Still on the {maybeOn.option?.number ?? RIDE[maybeOn.option?.mode ?? 'train']}? Say how late it is.
              </button>
            )}
          </div>
        </Sky>
        {code && day && t.day?.type === 'trip' && (
          <TitleCard
            code={code}
            day={t.dayNo}
            of={t.plan.days.length}
            state={stateNo(t, code)}
            hurry={Boolean(lost || asked || called || (stuck && near) || moving || (next && until - t.now < 40 * 60_000))}
          />
        )}
        <ul className="glance" aria-label="In short">
          <Line word="Next" row={g.ride} to="/plan" id="ride" />
          {/* The seat is his: then the photo is the one thing left to do in this state. */}
          {code && nextLeg?.leg && !moving && ready(nextLeg.leg.id) && <Keepsake code={code} m={nextLeg} />}
          {nextLeg?.leg && !moving && !stuck && istDate(nextLeg.start) === t.today && !ready(nextLeg.leg.id) && (
            <LeaveTonight m={nextLeg} />
          )}
          <Line
            word="Sleep"
            when={
              g.sleep.now
                ? 'now'
                : hour >= 3 && hour < 12 && (night?.kind === 'bed' || (night?.kind === 'ride' && night.m.start > t.now))
                  ? 'tonight'
                  : ''
            }
            row={g.sleep}
            to="/plan"
            id="bed"
          />
          <Line fold word="Book" row={g.book} to={g.ticket ? `/tickets/${g.ticket.leg.id}` : '/tickets'} />
          {code && nextLeg?.leg && !moving && !ready(nextLeg.leg.id) && <Keepsake code={code} m={nextLeg} />}
          {g.todo && <Line word="To do" row={g.todo} to="/lists" id="todo" />}
        </ul>
      </div>
      {code && (
        <div>
          <ProofStrip journey="trip" code={code} town={townAt(t.line, t.now, code) ?? placesOf(t.pack).towns[code]} />
        </div>
      )}
      <p className="row handy">
        <a {...link(day ? dayLink(t.today) : '/plan')} className="chip">
          The whole day
        </a>
        <a {...link('/tickets')} className="chip">
          Tickets
        </a>
        <button
          type="button"
          className="chip plus"
          aria-label="Log water, food, sleep, energy or money"
          onClick={() => dispatchEvent(new Event('quick-log'))}
        >
          + Log
        </button>
      </p>
      {t.body.ill && (
        <section className="nudge p-stop">
          <b>{rested ? 'You have rested. Still ill? Then the next train can wait.' : 'You are ill. The next train can wait.'}</b>
          <span className="row wrap">
            <a {...link('/fix?why=ill')} className="btn">
              What to do now
            </a>
            <button type="button" className="btn" onClick={() => log('ill', 0)}>
              I am well again
            </button>
          </span>
        </section>
      )}
      {called && moving && <Called m={called} below />}
      {stuck && lost && <WhereAreYou m={stuck} />}
      {stuck && near && !lost && <Stuck m={stuck} />}
      {change?.gone && current && (
        <section className="block stuck">
          <h2>
            The {istTime(change.leaves ?? 0)} from {change.spot.name} will not wait
          </h2>
          <p>You get there at about {istTime(change.at)}. Choose what comes after it.</p>
          <Second m={current} />
        </section>
      )}
      {!between && change && before && current && (
        <section className="block stuck">
          <h2>
            Get off in {change.spot.name}, {istTime(change.at)}
          </h2>
          {change.say && !change.gone && <p>{change.say}</p>}
          {!change.gone && <SecondTicket m={current} />}
        </section>
      )}
      {between && !change.gone && current && (
        <section className="block stuck">
          <h2>On to {goalOf(current)}</h2>
          {change.say && <p>{change.say}</p>}
          <SecondTicket m={current} />
          <p>
            {goalOf(current)} at about {istTime(current.end)}
            {istDate(current.end) !== t.today && `, ${dayWord(istDate(current.end), t.today)}`}.
          </p>
        </section>
      )}
      <InVain />
      {moving && <TicketStrip legId={current?.leg?.id} />}
      {main && !wait && !asked && !called && (
        <p className="row wrap proof">
          {!main.item.choice && !main.guess && <Trust claim={main.item} sources={t.pack.sources} what={main.item.text} />}
          {main.item.lat != null &&
            main.item.lng != null &&
            !riding &&
            !VAGUE.test(main.item.text) &&
            !VAGUE.test(main.option?.from.name ?? '') && (
              <a
                className="chip"
                href={mapsUrl(
                  main.item.lat,
                  main.item.lng,
                  main.leg && main.option?.from.typed ? `${main.option.from.name}, ${main.leg.from}` : undefined,
                )}
                target="_blank"
                rel="noreferrer"
              >
                Open in Maps
              </a>
            )}
        </p>
      )}
      {soon && nextLeg !== current && <Departure m={nextLeg} />}
      {!g.over && (
        <section className="block" id="todo">
          <h3>To do, the most urgent first</h3>
          <TodoList limit={3} />
        </section>
      )}
      {nextLeg && !soon && <Departure m={nextLeg} />}
      {stuck && !near && !lost && (
        <a {...link(`/tickets/${stuck.leg?.id}`)} className="nudge">
          <b>
            {stuck.leg?.from} to {stuck.leg?.to}, {prettyDate(stuck.date)}, does not work any more
          </b>{' '}
          <span>Tap to choose another way while there are still seats.</span>
        </a>
      )}

      {(t.body.pace === 'stop' || t.body.pace === 'easy') && (
        <a {...link('/body')} className={`block nudge p-${t.body.pace}`}>
          <b>{t.body.say}</b>
          <span>{t.body.why[0]}</span>
        </a>
      )}

      {night && !lost && <Tonight night={night} page={tonight?.type === 'trip' ? tonight.src : undefined} />}

      {later.length > 0 && (
        <section className="block">
          <h3>After that</h3>
          <ol className="line">
            {(next && next !== main ? [next, ...later] : later).map((m) => (
              <li key={m.key}>
                <time>{m.guess ? 'time ?' : istTime(m.start)}</time>
                <span>
                  {istDate(m.start) !== t.today && <b>{prettyDate(istDate(m.start))}: </b>}
                  {m.item.text}
                </span>
              </li>
            ))}
          </ol>
          <a {...link(dayLink(t.today))} className="btn wide">
            See the whole day
          </a>
        </section>
      )}

      <div className="thumb">
        {asked && asked !== main && t.now >= asked.start ? (
          // "Done" for a later step would answer the question without him.
          <button type="button" className="btn main" onClick={() => window.scrollTo({ top: 0 })}>
            Were you let on?
          </button>
        ) : hurry !== undefined && !lost ? (
          <button type="button" className="btn main" onClick={() => document.getElementById('ride')?.scrollIntoView({ block: 'start' })}>
            Choose a way
          </button>
        ) : between && change.gone ? (
          <button type="button" className="btn main" onClick={() => document.querySelector('.stuck')?.scrollIntoView({ block: 'start' })}>
            Choose a way
          </button>
        ) : buyNow && buy && !wait ? (
          <a {...link(`/tickets/${buy.leg.id}`)} className="btn main">
            Get the ticket
          </a>
        ) : wait && charted?.leg ? (
          // The question on the screen is his ticket. "Done" would tick off something else.
          <a {...link(`/tickets/${charted.leg.id}`)} className="btn main">
            Show my ticket
          </a>
        ) : main?.leg && main.start - t.now > 15 * 60_000 ? (
          // A train that has not left yet cannot be done. One tired tap must never hide it.
          <a {...link(`/tickets/${main.leg.id}`)} className="btn main">
            {ticketWord(main)}
          </a>
        ) : current?.leg && nearly ? (
          <button
            type="button"
            className="btn main"
            onClick={async () => {
              if (!(await toggleCheck(`do.${offKey(current)}`, true))) return
              navigator.vibrate?.(20)
              toast('Good. Here is the next thing.', () => toggleCheck(`do.${offKey(current)}`, false))
            }}
          >
            I have arrived
          </button>
        ) : current?.leg && aboard ? (
          <a {...link(`/tickets/${current.leg.id}`)} className="btn main">
            {ticketWord(current, 'Add my ticket')}
          </a>
        ) : main && ring && !main.leg && (main.start > t.now || (hour >= 3 && hour < 10)) ? (
          // The alarm has not rung yet. Three sleepy taps on "Done" must not carry him past it.
          <a {...link(nextLeg?.leg ? `/tickets/${nextLeg.leg.id}` : dayLink(t.today))} className="btn main">
            {nextLeg?.leg ? ticketWord(nextLeg) : 'See the whole day'}
          </a>
        ) : main ? (
          <button
            type="button"
            className="btn main"
            onClick={async () => {
              if (!(await toggleCheck(`do.${main.key}`, true))) return
              navigator.vibrate?.(20)
              toast(main.leg ? 'Good. Have a safe ride.' : 'Done. Here is the next thing.', () => toggleCheck(`do.${main.key}`, false))
            }}
          >
            {main.leg ? 'I am on it' : 'Done'}
          </button>
        ) : room && !lost && !(stuck && stuck.start - t.now < 6 * 3600_000) ? (
          <button
            type="button"
            className="btn main"
            onClick={async () => {
              if (await toggleCheck(`do.${roomKey(t.now)}`, true))
                toast('Good. Sleep well.', () => toggleCheck(`do.${roomKey(t.now)}`, false))
            }}
          >
            I have a room
          </button>
        ) : nextLeg && !lost && istDate(nextLeg.start) === t.today ? (
          <a {...link(`/tickets/${nextLeg.leg?.id}`)} className="btn main">
            {ticketWord(nextLeg)}
          </a>
        ) : near && !lost ? (
          <button type="button" className="btn main" onClick={() => document.getElementById('ride')?.scrollIntoView({ block: 'start' })}>
            Choose a way
          </button>
        ) : day && !lost ? (
          <a {...link(dayLink(t.today))} className="btn main">
            See the whole day
          </a>
        ) : null}
        <button type="button" className="btn alarm" onClick={() => setBroke(true)}>
          It broke
        </button>
      </div>
      <BackupNudge />
      {broke && (
        <Broke
          still={broke === 'still'}
          said={broke === 'missed' || broke === 'late' ? broke : undefined}
          onClose={() => setBroke(false)}
          onDay={async (r, leg) => {
            // Said once is said. Whoever is ill and puts the phone away must not be sent up to a temple at noon.
            if (r === 'ill' && !t.body.ill) await log('ill', 1)
            go(`/fix?why=${r}${leg ? `&leg=${leg}` : ''}`)
          }}
        />
      )}
    </main>
  )
}
