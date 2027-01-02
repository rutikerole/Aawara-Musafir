import { useEffect, useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import { MyBed } from '../companion/Now'
import { Sky } from '../companion/Sky'
import { useScene } from '../companion/stage'
import { type Trip, TripContext } from '../companion/store'
import { type BookingView, bookings } from '../core/bookings'
import { daysBetween, istDate, istTime, now, prettyDate } from '../core/clock'
import { whyNot } from '../core/db'
import { goodFor } from '../core/held'
import { buildPlan } from '../core/planner'
import { isOff, sitsIn } from '../core/rough'
import { type By, type JourneyDay, type JourneyRow, shelf } from '../core/shelf'
import { ANY, tally, useBook } from '../record/book'
import { burnLink } from '../ui/burn'
import { Sheet, shareOrSave, toast, useTitle } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { dishOf, hop, sightsNear, townOf } from './atlas'
import { DAYS, dropJourney, keptTill, sayLater, tidy, undo, useDropped } from './drop'
import { hand } from './handoff'
import { codesOf, putDown, tellRide, useJourneys } from './journeys'
import { packOf } from './pack'
import { Before, BY, Real, RouteMap, Trains, Way } from './parts'
import { asCalendar, asText, dayIndex, legsOf, nextStay, rideOf, type Stop } from './plan'
import { Ended, Ride } from './Ride'
import { atHome, daysDone, isHome, isRunning, landedOn, leavesOn, leftOver, ridesOn, rivals, seeNow, staySay } from './rides'
import type { Change } from './route'
import './journey.css'
import './change.css'

const today = () => istDate(now())
/** The date turns over at midnight, also while the page is open. */
function useToday() {
  const [d, set] = useState(today)
  useEffect(() => {
    const f = () => set(today())
    const id = setInterval(f, 30_000)
    document.addEventListener('visibilitychange', f)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', f)
    }
  }, [])
  return d
}

const onRoadNow = (road: string) => {
  try {
    if (road) localStorage.setItem('aw.road', road)
    else localStorage.removeItem('aw.road')
  } catch {
    /* then the button opens the front door */
  }
}

export default function JourneyHome({ id, trip = null }: { id?: string; trip?: Trip | null }) {
  const all = useJourneys()
  const date = useToday()
  const [leaving, setLeaving] = useState(false)
  const live = (all ?? []).filter((j) => isRunning(j, date))
  const now1 = live[0]
  // Two on the same days: then the button leads to the list, and he says which one it is.
  const from = live.map((j) => j.days[0]?.date as string).sort()
  const to = live.map((j) => j.days.at(-1)?.date as string).sort()
  const road = now1 ? `${live.length > 1 ? '*' : now1.id}|${from.at(-1)}|${to[0]}` : ''
  useEffect(() => {
    // The button of the website leads straight back into it.
    if (all) onRoadNow(road)
  }, [all, road])
  if (!all || leaving) return <main className="page" aria-busy="true" />
  // A journey is only shown under its own address, because the address says whose tickets and pages are open.
  const j = all.find((x) => x.id === id)
  const drop = async (j: JourneyRow) => {
    // The page waits empty. Otherwise it would say for a moment that this journey is not on the phone.
    setLeaving(true)
    try {
      await sheetGone()
      sayLater(await dropJourney(j), j.title)
      if (now1?.id === j.id) onRoadNow('')
      go(all.length > 1 ? '/j' : '/new', true)
    } catch (e) {
      setLeaving(false)
      toast(whyNot(e), undefined, true)
    }
  }
  if (j)
    return (
      <One
        key={j.id}
        j={j}
        trip={trip?.pack.own ? trip : null}
        also={rivals(j, all, date)}
        date={date}
        others={all.length - 1}
        onDrop={() => drop(j)}
      />
    )
  return <Many all={all} lost={Boolean(id)} date={date} />
}
/** A closed sheet takes its place out of the history a moment later. Leaving before that would leave this page behind on the way back. */
async function sheetGone() {
  for (let i = 0; i < 25 && (history.state as { over?: boolean } | null)?.over; i++) await new Promise((r) => setTimeout(r, 20))
}

const stateWord = (n: number) => (n === 1 ? '1 state' : `${n} states`)
const dayWord = (n: number) => (n === 1 ? '1 day' : `${n} days`)
function whenWords(j: JourneyRow, date: string) {
  if (isHome(j, date)) return 'done'
  const n = dayIndex(j.days, date)
  if (n < 0) return `starts ${prettyDate(j.days[0]?.date as string)}`
  return n >= j.days.length ? 'done' : `day ${n + 1} of ${j.days.length}`
}
function Many({ all, lost, date }: { all: JourneyRow[]; lost: boolean; date: string }) {
  const gone = useDropped(all)
  useEffect(() => {
    // Not from the address of a single journey: its box is open then, even if the journey is gone.
    if (!lost) tidy().catch(() => {})
  }, [lost])
  return (
    <main className="page journey">
      <Sky>
        <div className="say">
          <h1 className="huge">{all.length ? 'Your journeys' : 'No journey yet'}</h1>
          {lost && <p className="lead">This one is not on this phone.</p>}
          {!all.length && !lost && <p className="lead">Say where, and it is planned in a minute.</p>}
        </div>
      </Sky>
      <div className="ground">
        {all.map((j) => (
          <a key={j.id} {...link(`/j/${j.id}`)} className="door go-on">
            <b>{j.title}</b>
            <span>
              {dayWord(j.days.length)}, {stateWord(codesOf(j).length)}, {whenWords(j, date)}
            </span>
          </a>
        ))}
        <a {...link('/new')} className="door new">
          <b>Start a new journey</b>
          <span>Say where, or add your plan as a photo or PDF</span>
        </a>
        {gone.length > 0 && (
          <section className="j-next">
            <h2>Deleted in the last {DAYS} days</h2>
            <ul className="c-history">
              {gone.map((d) => (
                <li key={d.id}>
                  <span>
                    <b>{d.row.title}</b>
                    <small>
                      Deleted {prettyDate(istDate(d.at))}, kept until {prettyDate(istDate(keptTill(d.at)))}, {istTime(keptTill(d.at))}
                    </small>
                  </span>
                  <button type="button" className="btn" aria-label={`Bring it back: ${d.row.title}`} onClick={() => undo(d.id, true)}>
                    Bring it back
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  )
}

function One({
  j,
  trip,
  also,
  date,
  others,
  onDrop,
}: {
  j: JourneyRow
  trip: Trip | null
  also: JourneyRow[]
  date: string
  others: number
  onDrop: () => void
}) {
  const closed = isHome(j, date)
  const n = closed ? j.days.length : dayIndex(j.days, date)
  const over = n >= j.days.length
  const [look, setLook] = useState<number | null>(null)
  const [open, setOpen] = useState<'late' | 'drop' | 'way' | null>(null)
  const legs = useMemo(() => legsOf(j.days), [j.days])
  const at = Math.min(look ?? Math.max(0, n), j.days.length - 1)
  const at1 = trip?.now ?? now()
  // Until his tickets are read the plan alone speaks, in the same words.
  const list = useMemo(() => {
    if (trip) return trip.bookings
    const pack = packOf(j)
    return bookings(pack, buildPlan(pack, []), [], now())
  }, [trip, j])
  /** He sits in it now. The plan can be over by then, and he is not home yet. */
  const inside = closed || atHome(j, date) ? undefined : sitsIn(list, at1)
  const rides = ridesOn(j, list, at, date, at === n || (over && look === null) ? inside : undefined)
  const landed = at === n && !over && !closed && !atHome(j, date) ? landedOn(rides, at1) : undefined
  /** He is in the next town already, and the plan counts it only from tomorrow. What there is to see stands on that day. */
  const ahead = landed ? j.days.findIndex((d, k) => k >= at && d.stops.some((s) => s.town === landed.leg.to && !s.on && !s.home)) : -1
  const seeAt = ahead > at ? ahead : at
  const day = j.days[seeAt] as JourneyDay
  const here = ((ahead > at && day.stops.find((s) => s.town === landed?.leg.to)) ||
    (day.stops.findLast((s) => !s.home) ?? day.stops.at(-1))) as Stop
  /** The way home begins on the evening of this day. */
  const homeward = !here.home && day.stops.some((s) => s.home)
  const riding = at === n ? (inside ?? (rides.in && !isOff(rides.in, at1) ? rides.in : undefined)) : rides.in
  /** All day on the way there: nothing to see, and no photo of a state he is not in yet. */
  const road = here.on
  const book = useBook(ANY)
  const kept =
    book && !here.ut
      ? (tally(
          book.rows.filter((r) => r.journey === j.id),
          [here.code],
        ).by.get(here.code)?.has ?? 0)
      : 0
  const next = homeward ? undefined : nextStay(j.days, seeAt)
  const codes = codesOf(j)
  /** Nothing of the plan is left, but a ticket can still be for today. */
  const end1 = over && !closed && look === null
  const leaving = end1 ? list.filter((b) => b !== inside && leavesOn(b, date) === date) : rides.today
  const st = STATES[here.code]
  const all = j.days.flatMap((d) => d.stops.flatMap((s) => s.see))
  const seen = all.filter((x) => x.done).length
  const legAt = legs.findLastIndex((l) => l.first <= seeAt && !(homeward && l.stop.home))
  useTitle(j.title)
  useScene({
    code: here.code,
    gone:
      day.stops.reduce((a, s) => a + s.see.filter((x) => x.done).length, 0) /
      Math.max(
        1,
        day.stops.reduce((a, s) => a + s.see.length, 0),
      ),
    walking: false,
  })

  const isToday = at === n
  /** The first day, and he has not said that he has left. */
  const waits = isToday && !over && atHome(j, date)
  const write = (to: Partial<JourneyRow>) => putDown(() => shelf.journeys.update(j.id, { ...to, updatedAt: Date.now() }))
  const say = (to: Partial<JourneyRow>, words?: string, back?: Partial<JourneyRow>) =>
    write(to).then(
      () => words && toast(words, back && (() => say(back))),
      (e) => toast(whyNot(e), undefined, true),
    )
  /** Home is home when he says so, and he can take it back. */
  const end = (home: boolean) => {
    const last = j.days.at(-1)?.date as string
    setLook(null)
    window.scrollTo(0, 0)
    return home
      ? say({ home: date < last ? date : last }, 'Welcome home. Nothing more to do here.', { home: undefined })
      : say({ home: undefined }, 'Good. The journey goes on.')
  }
  const canEnd = (isToday ? !closed : end1) && (Boolean(here.home) || at === j.days.length - 1 || over) && !waits
  const seeOpen = (stop: number, town: string, k: number) => {
    const o = leftOver(j.days, seeAt, town, n)[k]
    if (o) say({ days: seeNow(j.days, seeAt, stop, o), ...(waits ? { out: 'there' as const } : {}) })
  }
  const tick = (stop: number, k: number) => {
    const days = j.days.map((d, i) =>
      i !== seeAt
        ? d
        : {
            ...d,
            stops: d.stops.map((s, q) => (q !== stop ? s : { ...s, see: s.see.map((x, m) => (m === k ? { ...x, done: !x.done } : x)) })),
          },
    )
    // Whoever has seen something there has arrived.
    say({ days, ...(waits ? { out: 'there' as const } : {}) })
  }
  /** What he says of a ride: he has left, or he is there. One tap takes it back. */
  const tell = (leg: string, what: 'left' | 'there', words: string, more?: Partial<JourneyRow>) =>
    tellRide(j.id, leg, what, more).then(
      (back) => {
        window.scrollTo(0, 0)
        toast(words, back)
      },
      (e) => toast(whyNot(e), undefined, true),
    )
  const amIn = (b: BookingView, words = `I am in ${b.leg.to}`) => (
    <button type="button" onClick={() => tell(b.leg.id, 'there', 'Good. Now look around.', waits ? { out: 'there' } : {})}>
      <b>{words}</b>
    </button>
  )
  /** While he rides, and on the day of a ride that has no hour: what only he can know. */
  const where = (b: BookingView) =>
    !isToday || b.option.rough?.home || b.wrongDay || isOff(b, at1) ? null : b.departs <= at1 ? (
      <div className="j-choices">{amIn(b)}</div>
    ) : !b.timed && b.date === date ? (
      <div className="j-choices">
        <button type="button" onClick={() => tell(b.leg.id, 'left', 'Have a good road.')}>
          <b>I have left</b>
        </button>
        {amIn(b, `I am in ${b.leg.to} already`)}
      </div>
    ) : null
  /** Nothing is changed here. The page for changes knows the tickets, and shows what moves before anything is saved. */
  const change = (...c: Change[]) => {
    hand(c)
    go('/change')
  }
  const share = async () => {
    const text = asText(j)
    try {
      if (navigator.share) return await navigator.share({ title: j.title, text })
      await navigator.clipboard.writeText(text)
      toast('Copied. Paste it wherever you like.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('It could not be shared. Try the calendar file.')
    }
  }
  const calendar = () =>
    shareOrSave(
      new Blob([asCalendar(j)], { type: 'text/calendar' }),
      `${j.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'journey'}.ics`,
      j.title,
    )
  /** Held for today, and the plan knows nothing of it any more. */
  const stray =
    (isToday || end1) && trip && !closed
      ? trip.tickets.filter(
          (x) =>
            x.date === date && (x.status === 'booked' || x.status === 'waitlisted') && !trip.bookings.some((b) => b.leg.id === x.legId),
        )
      : []
  /** The hotel he has saved for the night of this day. */
  const slot = over && look === null ? undefined : trip?.beds.get(at + 1)
  const bed = slot && goodFor(slot, j.days[at]?.date as string) ? slot : undefined
  /** On the day of a ride the bed is where he comes to. */
  const sleep = trip?.pack.days[at]?.sleep
  const bedIn = sleep && sleep !== here.town ? `You sleep in ${sleep}` : 'You sleep here'
  const wait = daysBetween(date, j.days[0]?.date as string)
  /** Today, in a state whose photo or reel is still missing: that is what this day is for. */
  const shoot = isToday && !over && !waits && !riding && !here.ut && !road && kept < 2
  const late = (
    <button type="button" className="btn wide" onClick={() => setOpen('late')}>
      I am late, or want to skip
    </button>
  )
  return (
    <main className="page journey">
      <Sky>
        <p className="kicker">
          <span>{isToday || end1 ? 'Today' : prettyDate(day.date)}</span>
          <span className="own" lang={st.lang}>
            {here.ut ?? st.own}
          </span>
        </p>
        <div className="say">
          {end1 && inside ? (
            <>
              <h1 className="huge">On the way to {inside.leg.to}</h1>
              <p className="lead">{inside.option.rough?.home ? 'Say it when you are home.' : 'The last day of your plan is over.'}</p>
            </>
          ) : end1 ? (
            <>
              <h1 className="huge">Are you home?</h1>
              <p className="lead">Your plan ended {prettyDate(j.days.at(-1)?.date as string)}. Still on the way? Your tickets stay here.</p>
            </>
          ) : over && look === null ? (
            <>
              <h1 className="huge">You did it</h1>
              <p className="lead">
                {j.title}: {dayWord(daysDone(j))}, {stateWord(codes.length)}
                {seen ? `, ${seen} ${seen === 1 ? 'place' : 'places'} seen` : ''}.
              </p>
            </>
          ) : (
            <>
              <h1 className="huge">
                {riding && !here.home
                  ? `On the way to ${riding.leg.to}`
                  : here.home
                    ? `Home to ${here.town}`
                    : road
                      ? `On the way to ${here.town}`
                      : here.town}
              </h1>
              <p className="when">
                {n < 0 && look === null
                  ? wait === 1
                    ? 'You start tomorrow'
                    : `You start in ${wait} days`
                  : `Day ${at + 1} of ${j.days.length}${road ? `, from ${road}` : ''}${
                      day.stops.length > 1 && !road
                        ? `, by way of ${day.stops
                            .slice(0, -1)
                            .map((s) => s.town)
                            .join(', ')}`
                        : ''
                    }`}
              </p>
              <Matchstick left={1 - (at + (isToday ? 0.5 : 0)) / j.days.length} label={`${j.days.length - at} days left`} />
            </>
          )}
        </div>
      </Sky>

      <div className="ground j-ground">
        {closed && look === null && (
          <Ended
            spent={trip?.money.reduce((a, m) => a + m.amount, 0) ?? 0}
            photos={book?.rows.filter((r) => r.journey === j.id).length ?? 0}
            onBack={j.home ? () => end(false) : undefined}
          />
        )}
        {n < 0 && look === null && <Before codes={codes} />}
        {!over && here.home && at === j.days.length - 1 && <p className="lead">You should be home today. Say it when you are.</p>}
        {(!over || inside) && riding && riding === rides.in && (
          <Ride j={j} b={riding} day={over ? date : day.date} now={at1}>
            {where(riding)}
          </Ride>
        )}
        {end1 && !inside && (
          <a {...link('/tickets')} className="btn wide">
            Open the tickets
          </a>
        )}
        {(!over || end1) &&
          leaving.map((b, i) => (
            <Ride key={b.leg.id} j={j} b={b} day={end1 ? date : (j.days[at]?.date as string)} now={at1}>
              {!waits && where(b)}
              {waits && i === 0 && (
                <div className="j-choices">
                  <button type="button" onClick={() => tell(b.leg.id, 'left', 'Have a good road.', { out: 'left' })}>
                    <b>I have left</b>
                  </button>
                  {amIn(b, `I am in ${b.leg.to} already`)}
                  <button
                    type="button"
                    onClick={() => change({ do: 'start', by: Math.max(1, daysBetween(j.days[0]?.date as string, date) + 1) })}
                  >
                    <b>I start tomorrow</b>
                    <span>Every day moves with it</span>
                  </button>
                  <button type="button" onClick={() => setOpen('way')}>
                    <b>Go another way</b>
                    <span>Train, bus or something else</span>
                  </button>
                </div>
              )}
            </Ride>
          ))}
        {bed && trip && (
          <section className="j-next" id="bed">
            <h2>{isToday ? `${bedIn} tonight` : bedIn}</h2>
            <TripContext.Provider value={trip}>
              <MyBed day={at + 1} />
            </TripContext.Provider>
          </section>
        )}
        {/* The ride of today stands before everything. */}
        {also.map((x) => (
          <a key={x.id} {...link(`/j/${x.id}`)} className="door go-on">
            <b>You have another journey on these days</b>
            <span>Open {x.title}</span>
          </a>
        ))}
        {stray.map((x) => (
          <section key={x.id} className="j-next">
            <h2>You hold a ticket for today</h2>
            <p>
              {x.title}
              {x.pnr && `, ${x.pnr}`}. It is not in your plan{x.legId?.startsWith('own-') ? '' : ' any more'}.
            </p>
            <a {...link('/tickets')} className="btn wide">
              Open the tickets
            </a>
          </section>
        ))}
        {!(over && look === null) &&
          day.stops.map(
            (s, q) =>
              !(s as Stop).on && (
                <Sights
                  key={s.town}
                  stop={s}
                  head={day.stops.length > 1}
                  open={over ? [] : leftOver(j.days, seeAt, s.town, n).map((o) => o.name)}
                  onTick={(k) => tick(q, k)}
                  onOpen={(k) => seeOpen(q, s.town, k)}
                />
              ),
          )}
        {road && !over && (
          <p className="j-eat">
            <b>In the bag:</b> water, something to eat, a charged phone, a warm layer for the night.
          </p>
        )}
        {!here.ut && !road && !(over && look === null) && (
          <a {...link(`/record/${j.id}/${here.code}`)} className="j-proof">
            <span className="own" lang={st.lang}>
              {st.own}
            </span>
            <span>
              <b>My record of {st.name}</b>
              {kept === 2
                ? 'Photo and reel, both kept'
                : kept
                  ? 'One more: photo and reel make it whole'
                  : 'One photo and one short film at the station'}
            </span>
          </a>
        )}
        {!here.ut && !(over && look === null) && <Real code={here.code} at={here} n={at} />}

        {/* What leaves on this day stands on top. Here is only what comes later. */}
        {!over && rides.next && <Ride j={j} b={rides.next} day={day.date} now={at1} />}
        {!over && !next && !here.home && !rides.next && !rides.today.some((b) => b.leg.from === here.town) && (
          <section className="j-next">
            <h2>{j.from ? `Then home to ${j.from}` : 'This is the last place'}</h2>
            {j.from && townOf(j.from) && <Way h={hop(here, townOf(j.from) as never, rideOf(j, here.town, j.from))} ground={j.ground} />}
            <Trains by={rideOf(j, here.town, j.from)} codes={[here.code]} />
          </section>
        )}
        {shoot && late}
        {canEnd && !here.home && !over && (
          <button type="button" className="btn wide" onClick={() => end(true)}>
            I am home
          </button>
        )}

        <h2 className="j-or">The whole way</h2>
        <RouteMap from={townOf(j.from) ?? null} stops={legs.map((l) => l.stop as Stop)} done={legAt} />
        <ol className="j-slips j-way-list">
          {legs.map((l, i) => {
            const s = l.stop as Stop
            const on = i === legAt
            const past = l.last < n
            return (
              <li
                key={`${s.town}|${l.first}`}
                className={past ? 'past' : on ? 'on' : ''}
                style={{ '--land': STATES[s.code].inks.land, '--deep': STATES[s.code].inks.deep } as React.CSSProperties}
              >
                <button
                  type="button"
                  aria-current={on ? 'step' : undefined}
                  onClick={() => {
                    setLook(l.first === n ? null : l.first)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                >
                  <i>{i + 1}</i>
                  <span>
                    <b className={s.town.length > 11 ? 'long' : undefined}>{s.home ? `Home to ${s.town}` : s.town}</b>
                    <small>{s.ut ?? STATES[s.code].name}</small>
                  </span>
                  <em>{staySay(l, j.days)}</em>
                </button>
              </li>
            )
          })}
        </ol>
        <div className="row j-tools">
          <button type="button" className="btn" onClick={share}>
            Send the plan
          </button>
          <button type="button" className="btn" onClick={calendar}>
            To my calendar
          </button>
        </div>
        <p className="row wrap foot">
          <a {...link(others ? '/j' : '/new')} className="quiet">
            {others ? 'My other journeys' : 'Plan another one'}
          </a>
          <a {...link('/help')} className="quiet">
            Emergency numbers
          </a>
          <a {...burnLink('/', () => import('../world/World'))} className="quiet">
            The world
          </a>
          <button type="button" className="quiet" onClick={() => setOpen('drop')}>
            Delete this one
          </button>
        </p>
      </div>
      <div className="thumb j-thumb">
        {look !== null && look !== n && (n >= 0 || over) ? (
          <button
            type="button"
            className="btn main"
            onClick={() => {
              setLook(null)
              window.scrollTo(0, 0)
            }}
          >
            {over ? 'Back' : 'Back to today'}
          </button>
        ) : canEnd && (over || here.home) ? (
          <button type="button" className="btn main" onClick={() => end(true)}>
            I am home
          </button>
        ) : over ? (
          <a {...link(`/record/${j.id}`)} className="btn main">
            Open my record
          </a>
        ) : shoot ? (
          <a {...link(`/record/${j.id}/${here.code}`)} className="btn main">
            {kept ? 'Finish' : 'Photo and reel of'} {st.name}
          </a>
        ) : (
          <button type="button" className="btn main" onClick={() => setOpen('late')}>
            {n < 0 ? 'Change the first day' : 'I am late, or want to skip'}
          </button>
        )}
      </div>

      {open === 'late' && (
        <Sheet title={n < 0 ? 'When do you start?' : 'What happened?'} onClose={() => setOpen(null)}>
          <div className="j-choices">
            {n < 0 ? (
              <>
                <button type="button" onClick={() => change({ do: 'start', by: -wait })}>
                  <b>I start today</b>
                  <span>Every day moves with it</span>
                </button>
                {wait > 1 && (
                  <button type="button" onClick={() => change({ do: 'start', by: -1 })}>
                    <b>One day sooner</b>
                  </button>
                )}
                <button type="button" onClick={() => change({ do: 'start', by: 1 })}>
                  <b>One day later</b>
                </button>
                <button type="button" onClick={() => change({ do: 'start', by: 7 })}>
                  <b>One week later</b>
                </button>
              </>
            ) : (
              <>
                {!waits && j.from && at <= (legs[0]?.last ?? 0) && townOf(j.from)?.name !== legs[0]?.stop.town && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(null)
                      say({ out: 'no', told: undefined })
                    }}
                  >
                    <b>I have not left home yet</b>
                    <span>Then the first day can still move</span>
                  </button>
                )}
                {/* On the road this is not offered: a change can only give the day to the town he is going to, and that would be wrong. */}
                {!road && (
                  <button type="button" onClick={() => change({ do: 'stay', by: 1 })}>
                    <b>I stay one more day</b>
                    <span>{next ? `${next.stop.town} and all after it come a day later` : 'The journey gets a day longer'}</span>
                  </button>
                )}
                {next && !road && (
                  <button type="button" onClick={() => change({ do: 'leave' })}>
                    <b>I go on to {next.stop.town} today</b>
                    <span>What was left here is dropped</span>
                  </button>
                )}
                {next && !next.stop.home && (
                  <button type="button" onClick={() => change({ do: 'remove', place: next.stop.town })}>
                    <b>I skip {next.stop.town}</b>
                    <span>Everything after it comes sooner</span>
                  </button>
                )}
              </>
            )}
            <button type="button" onClick={() => change()}>
              <b>Something else</b>
              <span>Other places, other days, another way there</span>
            </button>
          </div>
          <p className="dim">You see what moves before anything is saved.</p>
        </Sheet>
      )}
      {open === 'way' && rides.today[0] && (
        <Sheet title={`To ${rides.today[0].leg.to}`} onClose={() => setOpen(null)}>
          <div className="j-choices">
            {(Object.keys(BY) as By[])
              .filter((by) => !(by === 'flight' && j.ground))
              .map((by) => (
                <button key={by} type="button" onClick={() => change({ do: 'ride', by, place: rides.today[0]?.leg.to as string })}>
                  <b>{BY[by]}</b>
                </button>
              ))}
          </div>
          <p className="dim">You see what moves before anything is saved.</p>
        </Sheet>
      )}
      {open === 'drop' && (
        <Sheet title={`Delete ${j.title}?`} onClose={() => setOpen(null)}>
          <p>The plan goes, and with it the tickets, the money and the pages of this journey.</p>
          <p>Your photos and films in the record stay. For {DAYS} days you can bring all of it back, under My journeys.</p>
          <button type="button" className="btn wide alarm" onClick={onDrop}>
            Delete it
          </button>
          <button type="button" className="btn wide" onClick={() => setOpen(null)}>
            Keep it
          </button>
        </Sheet>
      )}
    </main>
  )
}

function Sights({
  stop,
  head,
  open,
  onTick,
  onOpen,
}: {
  stop: Stop
  head: boolean
  /** From the days before, not seen yet. */
  open: string[]
  onTick: (k: number) => void
  onOpen: (k: number) => void
}) {
  const lore = useMemo(() => sightsNear(stop, 15), [stop])
  return (
    <section className="j-see">
      <h2>{head ? stop.town : 'To see'}</h2>
      <ul>
        {stop.see.map((x, k) => {
          const l = lore.find((q) => q.name === x.name)
          return (
            <li key={x.name}>
              <button
                type="button"
                className={x.done ? 'j-sight done' : 'j-sight'}
                aria-pressed={Boolean(x.done)}
                onClick={() => onTick(k)}
              >
                <b>{x.name}</b>
                <span>
                  {l?.why}
                  {l && l.town !== stop.town && l.km > 5 ? ` In ${l.town}, about ${l.km} km.` : ''}
                </span>
                <i aria-hidden="true">Seen</i>
              </button>
            </li>
          )
        })}
      </ul>
      {open.length > 0 && (
        <>
          <h3>Still open here</h3>
          <ul>
            {open.map((name, k) => (
              <li key={name}>
                <button type="button" className="j-sight" aria-pressed="false" onClick={() => onOpen(k)}>
                  <b>{name}</b>
                  <span>{lore.find((q) => q.name === name)?.why}</span>
                  <i aria-hidden="true">Seen</i>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!stop.see.length && !open.length && (
        <p>
          {stop.ut
            ? 'Nothing on my list near here. Ask somebody at the station: that is the better guide anyway.'
            : 'Nothing on the list today. Sit still, wash a shirt, drink tea.'}
        </p>
      )}
      {!stop.ut && (
        <p className="j-eat">
          <b>Eat: {dishOf(stop.code)[0]}.</b> {dishOf(stop.code)[1]}.
        </p>
      )}
    </section>
  )
}
