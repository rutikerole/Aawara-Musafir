import { useEffect, useRef } from 'react'
import { STATES } from '../atlas/states'
import { addDays, duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { kvGet } from '../core/db'
import {
  fogHit,
  isEarlier,
  leaves,
  legsOn,
  nightAt,
  notesOn,
  optionName,
  optionOf,
  problemsIn,
  setOption,
  sits,
  wrote,
} from '../core/planner'
import type { Advisory, Leg, LegOption, StateCode, TripDay } from '../core/types'
import { Top, Trust, toast, Written } from '../ui/kit'
import { link } from '../ui/router'
import { GOOD, Ways } from './Fix'
import { StayCard, Tonight } from './Now'
import { setOps, undoOps, useLive, useTrip } from './store'

export function PlanView() {
  const t = useTrip()
  const road = useRef<HTMLOListElement>(null)
  // On day 21 nobody wants to thumb past twenty rows. Back from a day, the page stays where it was.
  useEffect(() => {
    const here = road.current?.querySelector('li.here')
    if (here && window.scrollY < 10 && here.getBoundingClientRect().top > window.innerHeight * 0.6) here.scrollIntoView({ block: 'center' })
  }, [])
  /** The rides moved, and nothing he wanted to see there is left. */
  const empty = (src: TripDay) =>
    src.timeline.some((x) => x.kind === 'see') &&
    !t.line.some((m) => m.day === src && !m.leg && (m.item.kind === 'see' || m.item.kind === 'eat') && !m.item.anywhere)
  /** The first ride of a day that was moved: he rests on the day itself and travels on the one put in behind it. */
  const ridesOn = (date: string) => t.line.filter((m) => m.leg && !m.cannot && !m.on && istDate(m.start) === date)
  const rested = (i: number) => {
    const d = t.plan.days[i]
    if (d?.type !== 'trip' || t.plan.days[i + 1]?.type !== 'free' || !t.plan.still.some((at) => istDate(at) === d.date)) return false
    return !ridesOn(d.date).length && t.line.some((m) => m.leg && m.day === d.src && istDate(m.start) > d.date)
  }
  /** Small changes made since he moved the plan itself. Those before it lie in the history. */
  const steps = useLive(async () => ((await kvGet<unknown[]>('opsPast')) ?? []).length)
  const problems = problemsIn(t.pack, t.plan, t.tickets, t.now).filter((p) => p.date >= addDays(t.today, -2))
  return (
    <main className="page">
      <Top title="The road" />
      <a {...link('/change')} className="btn wide main">
        Change the plan
      </a>
      {t.pack.mine && <p className="dim">You changed this plan yourself. Every version before is under History.</p>}
      {t.ops.some((x) => x.kind !== 'still' || !t.pack.mine) && (
        <div className="block changed">
          <p>
            <b>You changed the plan.</b> {t.plan.states.length} states, ending {prettyDate(t.plan.finish)}.
            {t.plan.lost.length > 0 && ` Without ${t.plan.lost.map((s) => STATES[s].name).join(', ')}.`}
          </p>
          <div className="row">
            {(!t.pack.mine || steps) && (
              <button type="button" className="btn" onClick={() => undoOps().then((ok) => ok && toast('Last change undone'))}>
                Undo last
              </button>
            )}
            {!t.pack.mine && (
              <button type="button" className="btn" onClick={() => setOps([]).then((ok) => ok && toast('Back to the first plan'))}>
                First plan
              </button>
            )}
          </div>
        </div>
      )}
      {problems.length > 0 && (
        <section className="block stuck">
          <h2>{problems.length === 1 ? 'One thing to fix' : `${problems.length} things to fix`}</h2>
          {problems.map((p) => {
            const m = p.ways && t.line.find((x) => x.leg?.id === p.legId)
            return (
              <div key={p.text + p.date} className="mend">
                <p>
                  {p.text}
                  {p.fix && (p.fix.look ? ` ${p.fix.label}: look up if it goes, and when.` : ` ${p.fix.label} does.`)}
                </p>
                {p.fix && p.legId && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      setOps(setOption(t.ops, p.legId as string, p.fix?.option ?? 0, t.plan.later[p.legId as string] ?? 0)).then(
                        (ok) => ok && toast('Changed'),
                      )
                    }
                  >
                    Take {p.fix.label}
                  </button>
                )}
                {m?.cannot && (
                  <details>
                    <summary>What still goes</summary>
                    <Ways m={m} after={m.cannot.arrives + 30 * 60_000} />
                  </details>
                )}
                {!p.ways && !p.fix && p.legId && (
                  <a {...link(`/tickets/${p.legId}`)} className="btn">
                    Open the ticket
                  </a>
                )}
              </div>
            )
          })}
        </section>
      )}
      <ol className="road" ref={road}>
        {t.plan.days.map((d, i) => {
          const past = d.date < t.today
          const here = d.date === t.today
          return (
            <li
              key={d.date}
              className={`${past ? 'past' : ''} ${here ? 'here' : ''} ${d.type}`}
              style={d.type === 'trip' ? { ['--dot' as string]: STATES[d.src.states.at(-1) ?? 'MH'].inks.hot } : undefined}
            >
              {d.type === 'trip' ? (
                <a {...link(`/plan/${d.src.day}`)}>
                  <span className="n">{i + 1}</span>
                  <span className="t">
                    <b>{rested(i) ? 'Rest' : d.src.title}</b>
                    <span>{rested(i) ? 'You needed this' : d.src.states.map((s) => STATES[s].name).join(' → ')}</span>
                    {!past && t.ops.length > 0 && empty(d.src) && (
                      <span className="warn">Not as planned: no time is left for its places</span>
                    )}
                  </span>
                  <span className="d">
                    {prettyDate(d.date)}
                    {d.src.slack && <em>slack</em>}
                  </span>
                </a>
              ) : (
                <div>
                  <span className="n">{i + 1}</span>
                  <span className="t">
                    <b>
                      {ridesOn(d.date)
                        .map((m) => `${m.leg?.from} to ${m.leg?.to}, ${istTime(m.start)}`)
                        .join('. ') || (d.reason === 'late' ? 'A lost day' : 'Rest')}
                    </b>
                    <span>
                      {ridesOn(d.date).length
                        ? 'Moved to this day'
                        : d.reason === 'gap'
                          ? 'Freed by a state you skipped'
                          : d.reason === 'late'
                            ? 'Lost on the way'
                            : 'You needed this'}
                    </span>
                  </span>
                  <span className="d">{prettyDate(d.date)}</span>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <a {...link('/truth')} className="btn wide">
        What is honest about this plan
      </a>
      <a {...link('/paper')} className="btn wide">
        Print the paper card
      </a>
    </main>
  )
}

export function OptionCard({ o, leg, date, first }: { o: LegOption; leg: Leg; date: string; first?: boolean }) {
  const { pack, now } = useTrip()
  const goes = leaves(o, date)
  const fog = fogHit(pack.fog, o, goes, leaves(o, wrote(leg)))
  const early = o !== leg.primary && isEarlier(leg, o)
  return (
    <div className={first ? 'option first' : 'option'}>
      <b>{optionName(o)}</b>
      {early && <span className="early">Leaves before the first choice. Pick it in advance; it is no rescue.</span>}
      <span>
        {goes !== date && `${prettyDate(goes)}, `}
        {o.dep ?? 'time ?'} {o.from.name} → {o.arr ?? 'time ?'}
        {o.arrDayOffset ? ' next day' : ''} {o.to.name}
      </span>
      <span className="dim">
        {o.runs ? `Runs: ${o.runs}. ` : ''}
        {o.fare?.lowInr
          ? `₹${o.fare.lowInr}${o.fare.highInr && o.fare.highInr !== o.fare.lowInr ? `–${o.fare.highInr}` : ''}${o.fare.cls ? ` (${o.fare.cls})` : ''}. `
          : 'Fare not confirmed. '}
        {o.book.where}
      </span>
      {o.seatsSeen && <span className="dim">Seats: {o.seatsSeen}</span>}
      {fog && <span className="warn">{fog}</span>}
      {notesOn(o, leg, date, undefined, now).map((w) => (
        <span key={w} className={GOOD.test(w) ? 'best' : 'warn'}>
          {w}
        </span>
      ))}
      <Trust claim={o} sources={pack.sources} what={optionName(o)} />
    </div>
  )
}

function AdvisoryCard({ a }: { a: Advisory }) {
  const { pack } = useTrip()
  const name = STATES[a.state as StateCode]?.name
  return (
    <div className={`block advisory a-${a.level}`}>
      <b>{a.level === 'avoid' ? `${name}: think again` : name}</b>
      <p>{a.text}</p>
      {a.confidence && <Trust claim={{ ...a, confidence: a.confidence }} sources={pack.sources} what={`Advisory, ${a.asOf ?? ''}`} />}
    </div>
  )
}

export function DayView({ n }: { n: number }) {
  const t = useTrip()
  const pd = t.plan.days.find((d) => d.type === 'trip' && d.src.day === n)
  const day = pd?.type === 'trip' ? pd.src : t.pack.days.find((d) => d.day === n)
  if (!day)
    return (
      <main className="page">
        <Top title="No such day" up="/plan" />
        <p className="lead">The trip has {t.pack.days.length} days.</p>
        <a {...link('/go')} className="btn wide main">
          What is next?
        </a>
        <a {...link('/plan')} className="btn wide">
          All the days
        </a>
      </main>
    )
  const date = pd?.date ?? day.date
  const legs = legsOn(t.pack, day, t.plan)
  // Once the plan has changed, the bed is where the road really ends that evening.
  const night = pd && t.ops.length > 0 ? nightAt(t.pack, t.plan, t.line, istToMs(pd.date, '20:00'), t.done) : null
  // What this day really looks like now, after late trains and changed ones.
  const real = new Map(t.line.filter((m) => m.day.day === day.day).map((m) => [m.key, m]))
  // In the order he lives it now. What fell out stands at the end.
  const steps = day.timeline
    .map((x, i) => {
      const m = real.get(`${day.day}${t.pack.days.includes(day) ? '' : 'c'}.${i}`)
      return { x, i, m, off: Boolean(pd) && !m }
    })
    .sort((a, b) => Number(a.off) - Number(b.off) || (a.m && b.m ? a.m.start - b.m.start : 0) || a.i - b.i)
  // Only what touches the ground he crosses today. A festival in Kerala is no use to someone in Arunachal.
  const crossed = new Set<string>([...day.states, ...legs.flatMap((l) => l.states)])
  const notes = t.pack.calendar.filter((c) => c.date === date && (!c.states?.length || c.states.some((s) => crossed.has(s))))
  const adv = t.pack.advisories.filter((a) => a.level !== 'ok' && crossed.has(a.state))
  const careful = adv.filter((a) => a.level !== 'avoid')
  return (
    <main className="page">
      <Top title={day.title} up="/plan" />
      <p className="kicker">
        Day {n} · {prettyDate(date)}
        {!pd && ' · dropped from the plan'}
      </p>
      <p className="own-row">
        {day.states.map((s) => (
          <span key={s} lang={STATES[s].lang} style={{ background: STATES[s].inks.sky, color: STATES[s].inks.key }}>
            {STATES[s].own}
          </span>
        ))}
      </p>
      {adv
        .filter((a) => a.level === 'avoid')
        .map((a) => (
          <AdvisoryCard key={a.state + a.text} a={a} />
        ))}
      {careful.length + notes.length > 0 && (
        <details className="care">
          <summary>
            Take care today <b>{careful.length + notes.length}</b>
          </summary>
          {careful.map((a) => (
            <AdvisoryCard key={a.state + a.text} a={a} />
          ))}
          {notes.map((c) => (
            <p key={c.what} className="warn">
              {c.what}. {c.effect}
            </p>
          ))}
        </details>
      )}
      <ol className="line full">
        {steps.map(({ x, i, m, off }) => {
          const leg = legs.find((l) => l.id === x.legId)
          const past = (m ? m.end : istToMs(date, x.at) + (x.mins ?? 30) * 60_000) < t.now
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a day's timeline never reorders
            <li key={i} className={`k-${x.kind} ${past ? 'past' : ''} ${off ? 'off' : ''}`}>
              <time>{m ? istTime(m.start) : x.at}</time>
              <div>
                <span>{m?.item.text ?? x.text}</span>
                {off && <small>No time for this any more</small>}
                {m && istDate(m.start) !== date && <small>On {prettyDate(istDate(m.start))}</small>}
                {m?.cannot && <small className="warn">You cannot catch this one. Open Now to choose another.</small>}
                {x.place && <small>{x.place}</small>}
                {!x.choice && (x.confidence !== 'verified' || x.sourceIds?.length) ? (
                  <Trust claim={x} sources={t.pack.sources} what={x.text} />
                ) : null}
                {leg && (t.plan.delays[leg.id]?.mins ?? 0) > 0 && (
                  <p className="warn">
                    {duration((t.plan.delays[leg.id]?.mins ?? 0) * 60_000)} late, as you told me. Below are its hours on paper.
                  </p>
                )}
                {leg && <OptionCard o={optionOf(leg, t.plan)} leg={leg} date={pd?.type === 'trip' ? sits(t.plan, pd, leg) : date} first />}
              </div>
            </li>
          )
        })}
      </ol>
      {day.eat && day.eat.length > 0 && (
        <section className="block">
          <h3>Eat</h3>
          <ul className="eat">
            {day.eat.map((e) => (
              <li key={e.dish}>
                <b>{e.dish}</b>
                <span>{[e.where, e.note].filter(Boolean).join('. ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {night ? <Tonight night={night} page={day} title="Sleep" /> : day.stay && <StayCard stay={day.stay} day={day} title="Sleep" />}
      <section className="block planb">
        <h3>If the day breaks</h3>
        <Written text={day.planB} by={pd?.type === 'trip' ? pd.movedBy : 0} />
        <p>{day.planB}</p>
        {legs.map((l) => (
          <details key={l.id}>
            <summary>
              Other ways: {l.from} to {l.to}
            </summary>
            <Written text={l.ifItBreaks} by={pd?.type === 'trip' ? pd.movedBy : 0} />
            <p className="howto">{l.ifItBreaks}</p>
            {l.planB.map((o) => (
              <OptionCard key={optionName(o)} o={o} leg={l} date={date} />
            ))}
          </details>
        ))}
      </section>
      <section className="block">
        <h3>Good to know</h3>
        <dl className="facts">
          {day.weather?.text || day.weather?.minC != null ? (
            <>
              <dt>Weather</dt>
              <dd>
                {day.weather?.minC != null ? `${day.weather.minC}° to ${day.weather.maxC}°. ` : ''}
                {day.weather?.text}
              </dd>
            </>
          ) : null}
          {day.cash && (
            <>
              <dt>Cash</dt>
              <dd>{day.cash}</dd>
            </>
          )}
          {day.network && (
            <>
              <dt>Network</dt>
              <dd>{day.network}</dd>
            </>
          )}
          {/* It was written for the first choice. Another way comes in at another hour. */}
          {!legs.some((l) => t.plan.options[l.id]) && (
            <>
              <dt>Does it count?</dt>
              <dd>{day.covering}</dd>
            </>
          )}
          <dt>Effort</dt>
          <dd>
            {day.energyCost} of 5, with {day.plannedSleepH} h of sleep planned
          </dd>
        </dl>
        {day.risks && day.risks.length > 0 && (
          <ul className="risks">
            {day.risks.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
      </section>
      <nav className="row">
        {n > 1 && (
          <a {...link(`/plan/${n - 1}`)} className="btn">
            Day {n - 1}
          </a>
        )}
        {n < t.pack.days.length && (
          <a {...link(`/plan/${n + 1}`)} className="btn">
            Day {n + 1}
          </a>
        )}
      </nav>
    </main>
  )
}

export function Truth() {
  const { pack } = useTrip()
  return (
    <main className="page">
      <Top title="The truth" up="/plan" />
      <p className="big">{pack.verdict.headline}</p>
      {pack.verdict.body.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <section className="block">
        <h3>What all 28 would cost you</h3>
        <ul>
          {pack.verdict.full28.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
      <section className="block">
        <h3>What can go wrong</h3>
        <ul>
          {pack.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
      <section className="block">
        <h3>Not confirmed</h3>
        <ul>
          {pack.couldNotVerify.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </section>
      <p className="dim">
        Researched {pack.researchedOn}. {pack.sources.length} sources.
      </p>
    </main>
  )
}
