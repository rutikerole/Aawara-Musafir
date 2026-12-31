import { useEffect, useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import { Sky } from '../companion/Sky'
import { useScene } from '../companion/stage'
import { addDays, daysBetween, istDate, now, prettyDate } from '../core/clock'
import { whyNot } from '../core/db'
import { type JourneyDay, type JourneyRow, shelf } from '../core/shelf'
import { ANY, tally, useBook } from '../record/book'
import { burnLink } from '../ui/burn'
import { Sheet, shareOrSave, toast, useTitle } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { dishOf, hop, sightsNear, townOf } from './atlas'
import { codesOf, putDown, useJourneys } from './journeys'
import { Before, Real, RouteMap, Trains, Way } from './parts'
import { asCalendar, asText, dayIndex, goOn, legsOf, nextStay, type Stop, skipNext, stayOn, wayTo } from './plan'
import './journey.css'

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

export default function JourneyHome({ id }: { id?: string }) {
  const all = useJourneys()
  const date = useToday()
  const running = (all ?? []).filter((j) => {
    const n = dayIndex(j.days, date)
    return n >= 0 && n < j.days.length
  })
  const now1 = running[0]
  const road = now1 ? `${now1.id}|${now1.days[0]?.date}|${now1.days.at(-1)?.date}` : ''
  useEffect(() => {
    // The button of the website leads straight back into it.
    if (all) onRoadNow(road)
  }, [all, road])
  if (!all) return <main className="page" aria-busy="true" />
  const j = id ? all.find((x) => x.id === id) : all.length === 1 ? all[0] : running.length === 1 ? running[0] : undefined
  if (j) return <One key={j.id} j={j} date={date} others={all.length - 1} />
  return <Many all={all} lost={Boolean(id)} date={date} />
}

const stateWord = (n: number) => (n === 1 ? '1 state' : `${n} states`)
const dayWord = (n: number) => (n === 1 ? '1 day' : `${n} days`)
function whenWords(j: JourneyRow, date: string) {
  const n = dayIndex(j.days, date)
  if (n < 0) return `starts ${prettyDate(j.days[0]?.date as string)}`
  return n >= j.days.length ? 'done' : `day ${n + 1} of ${j.days.length}`
}
function Many({ all, lost, date }: { all: JourneyRow[]; lost: boolean; date: string }) {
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
      </div>
    </main>
  )
}

function One({ j, date, others }: { j: JourneyRow; date: string; others: number }) {
  const n = dayIndex(j.days, date)
  const over = n >= j.days.length
  const [look, setLook] = useState<number | null>(null)
  const [open, setOpen] = useState<'late' | 'drop' | null>(null)
  const legs = useMemo(() => legsOf(j.days), [j.days])
  const at = Math.min(look ?? Math.max(0, n), j.days.length - 1)
  const day = j.days[at] as JourneyDay
  const here = (day.stops.findLast((s) => !s.home) ?? day.stops.at(-1)) as Stop
  /** The way home begins on the evening of this day. */
  const homeward = !here.home && day.stops.some((s) => s.home)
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
  const next = homeward ? undefined : nextStay(j.days, at)
  const codes = codesOf(j)
  const st = STATES[here.code]
  const all = j.days.flatMap((d) => d.stops.flatMap((s) => s.see))
  const seen = all.filter((x) => x.done).length
  const legAt = legs.findLastIndex((l) => l.first <= at && !(homeward && l.stop.home))
  const town = townOf(here.town)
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

  const save = (days: JourneyDay[], msg?: string) => {
    const old = j.days
    putDown(() => shelf.journeys.update(j.id, { days, updatedAt: Date.now() }))
      .then(() => {
        if (!msg) return
        toast(msg, () => {
          putDown(() => shelf.journeys.update(j.id, { days: old, updatedAt: Date.now() })).catch((e) => toast(whyNot(e), undefined, true))
        })
      })
      .catch((e) => toast(whyNot(e), undefined, true))
  }
  const tick = (stop: number, k: number) =>
    save(
      j.days.map((d, i) =>
        i !== at
          ? d
          : {
              ...d,
              stops: d.stops.map((s, q) => (q !== stop ? s : { ...s, see: s.see.map((x, m) => (m === k ? { ...x, done: !x.done } : x)) })),
            },
      ),
    )
  const change = (days: JourneyDay[], msg: string) => {
    setOpen(null)
    setLook(null)
    save(days, msg)
  }
  const shift = (by: number) =>
    change(
      j.days.map((d) => ({ ...d, date: addDays(d.date, by) })),
      `It starts ${prettyDate(addDays(j.days[0]?.date as string, by))} now.`,
    )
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
  const drop = () => {
    // First out of the page, then away with it. The other way round this page would vanish under its own open sheet.
    go(others ? '/j' : '/new', true)
    onRoadNow('')
    putDown(() => shelf.journeys.delete(j.id))
      .then(() => {
        toast(`${j.title} is gone.`, () => {
          putDown(() => shelf.journeys.put(j)).catch((e) => toast(whyNot(e), undefined, true))
        })
      })
      .catch((e) => toast(whyNot(e), undefined, true))
  }
  const wait = daysBetween(date, j.days[0]?.date as string)
  const isToday = at === n
  /** Today, in a state whose photo or reel is still missing: that is what this day is for. */
  const shoot = isToday && !over && !here.ut && !road && kept < 2
  const late = (
    <button type="button" className="btn wide" onClick={() => setOpen('late')}>
      I am late, or want to skip
    </button>
  )
  return (
    <main className="page journey">
      <Sky>
        <p className="kicker">
          <span>{isToday ? 'Today' : prettyDate(day.date)}</span>
          <span className="own" lang={st.lang}>
            {here.ut ?? st.own}
          </span>
        </p>
        <div className="say">
          {over && look === null ? (
            <>
              <h1 className="huge">You did it</h1>
              <p className="lead">
                {j.title}: {dayWord(j.days.length)}, {stateWord(codes.length)}
                {seen ? `, ${seen} ${seen === 1 ? 'place' : 'places'} seen` : ''}.
              </p>
            </>
          ) : (
            <>
              <h1 className="huge">{here.home ? `Home to ${here.town}` : road ? `On the way to ${here.town}` : here.town}</h1>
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
        {n < 0 && look === null && <Before codes={codes} />}
        {day.stops
          .filter((s) => !(s as Stop).on)
          .map((s, q) => (
            <Sights key={s.town} stop={s} head={day.stops.length > 1} onTick={(k) => tick(q, k)} />
          ))}
        {road && (
          <section className="j-next">
            <h2>
              {road} to {here.town}
            </h2>
            {townOf(road) && <Way h={hop(townOf(road) as never, here, wayTo(j, here.town))} />}
            <Trains
              by={wayTo(j, here.town)}
              codes={[townOf(road)?.code ?? here.code, here.code]}
              {...(townOf(road)?.stn && town?.stn ? { stn: `${townOf(road)?.stn} to ${town.stn}` } : {})}
            />
            <p className="j-eat">
              <b>In the bag:</b> water, something to eat, a charged phone, a warm layer for the night.
            </p>
          </section>
        )}
        {!here.ut && !road && (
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
        {!here.ut && <Real code={here.code} at={here} n={at} />}

        {next ? (
          <section className="j-next">
            <h2>
              Next: {next.stop.home ? `home to ${next.stop.town}` : next.stop.town}
              <small>
                {next.first === at + 1 ? (isToday ? 'tomorrow' : 'the day after') : prettyDate(j.days[next.first]?.date as string)}
              </small>
            </h2>
            <Way h={hop(here, next.stop, wayTo(j, next.stop.town))} />
            <Trains
              by={wayTo(j, next.stop.town)}
              codes={[here.code, next.stop.code]}
              {...(town?.stn && townOf(next.stop.town)?.stn ? { stn: `${town.stn} to ${townOf(next.stop.town)?.stn}` } : {})}
            />
            {shoot && late}
          </section>
        ) : (
          !over && (
            <section className="j-next">
              <h2>{j.from ? `Then home to ${j.from}` : 'This is the last place'}</h2>
              {j.from && townOf(j.from) && <Way h={hop(here, townOf(j.from) as never, wayTo(j, j.from))} />}
              <Trains by={wayTo(j, j.from)} codes={[here.code]} />
              {shoot && late}
            </section>
          )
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
                    <b>{s.home ? `Home to ${s.town}` : s.town}</b>
                    <small>{s.ut ?? STATES[s.code].name}</small>
                  </span>
                  <em>{prettyDate(j.days[l.first]?.date as string).replace(/^\w+ /, '')}</em>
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
        {look !== null && look !== n && n >= 0 && !over ? (
          <button
            type="button"
            className="btn main"
            onClick={() => {
              setLook(null)
              window.scrollTo(0, 0)
            }}
          >
            Back to today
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
          {n < 0 ? (
            <div className="j-choices">
              <button type="button" onClick={() => shift(-wait)}>
                <b>I start today</b>
                <span>Every day moves with it</span>
              </button>
              {wait > 1 && (
                <button type="button" onClick={() => shift(-1)}>
                  <b>One day sooner</b>
                </button>
              )}
              <button type="button" onClick={() => shift(1)}>
                <b>One day later</b>
              </button>
              <button type="button" onClick={() => shift(7)}>
                <b>One week later</b>
              </button>
            </div>
          ) : (
            <div className="j-choices">
              <button
                type="button"
                onClick={() => change(stayOn(j.days, at), `One more day in ${here.town}. Everything after it moved by a day.`)}
              >
                <b>{road ? 'I am still on the way, one more day' : 'I stay one more day'}</b>
                <span>{next ? `${next.stop.town} and all after it come a day later` : 'The journey gets a day longer'}</span>
              </button>
              {next && !road && (
                <button type="button" onClick={() => change(goOn(j.days, at), `On to ${next.stop.town}, today.`)}>
                  <b>I go on to {next.stop.town} today</b>
                  <span>What was left here is dropped</span>
                </button>
              )}
              {next && (
                <button type="button" onClick={() => change(skipNext(j.days, at), `${next.stop.town} is out.`)}>
                  <b>I skip {next.stop.town}</b>
                  <span>Everything after it comes sooner</span>
                </button>
              )}
            </div>
          )}
          <p className="dim">A train you have booked does not move by itself. Change or cancel it on IRCTC.</p>
        </Sheet>
      )}
      {open === 'drop' && (
        <Sheet title={`Delete ${j.title}?`} onClose={() => setOpen(null)}>
          <p>The plan and its ticks go. Your photos and films in the record stay.</p>
          <button type="button" className="btn wide alarm" onClick={drop}>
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

function Sights({ stop, head, onTick }: { stop: Stop; head: boolean; onTick: (k: number) => void }) {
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
      {!stop.see.length && (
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
