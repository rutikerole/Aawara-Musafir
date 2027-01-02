import { useEffect, useRef } from 'react'
import { STATES } from '../atlas/states'
import { addDays, duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { dayAtLink, dayLink, dayNumber, faceOf } from '../core/days'
import {
  fogHit,
  isEarlier,
  leaves,
  legsOn,
  type Moment,
  nightAt,
  notesOn,
  notThatDay,
  optionName,
  optionOf,
  problemsIn,
  setOption,
  shortSay,
  sits,
  wrote,
} from '../core/planner'
import { daysLater } from '../core/rough'
import { backTo, begun, samePlan } from '../core/steps'
import type { Advisory, Leg, LegOption, StateCode, TripDay } from '../core/types'
import { takeLast, useLast } from '../journey/last'
import { Top, Trust, toast, Written } from '../ui/kit'
import { link } from '../ui/router'
import { GOOD, Ways } from './Fix'
import { StayCard, Tonight } from './Now'
import { setOps, useTrip } from './store'

export function PlanView() {
  const t = useTrip()
  const road = useRef<HTMLOListElement>(null)
  // On day 21 nobody wants to thumb past twenty rows. Back from a day, the page stays where it was.
  useEffect(() => {
    const here = road.current?.querySelector('li.here')
    if (here && window.scrollY < 10 && here.getBoundingClientRect().top > window.innerHeight * 0.6) here.scrollIntoView({ block: 'center' })
  }, [])
  /** Its places are not lost, they have only gone to another day with him. */
  const movedOn = (src: TripDay) => t.line.some((m) => m.day === src && !m.leg && m.item.kind === 'see')
  const last = useLast()
  // A delay he told and the ride he sits in stay true in the first plan, too.
  const first = backTo([], t.ops, begun(t.line, t.now))
  const problems = problemsIn(t.pack, t.plan, t.tickets, t.now).filter(
    // Why a state does not count stands under the count already.
    (p) => p.date >= addDays(t.today, -2) && !t.plan.short.some((s) => p.text.startsWith(`${STATES[s].name} will not count`)),
  )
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
            {last !== null && (
              <button type="button" className="btn" onClick={() => takeLast(t)}>
                Undo last
              </button>
            )}
            {!t.pack.mine && !samePlan(first, t.ops) && (
              <button
                type="button"
                className="btn"
                onClick={() => setOps(first, 'Back to the first plan').then((ok) => ok && toast('Back to the first plan'))}
              >
                First plan
              </button>
            )}
          </div>
        </div>
      )}
      {t.plan.short.length > 0 && <p className="dim">{shortSay(t.plan, t.line)}</p>}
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
          const face = faceOf(t.pack, t.plan, t.line, d)
          const gone = d.type === 'trip' && !past && face.other && d.src.timeline.some((x) => x.kind === 'see') && !movedOn(d.src)
          return (
            <li
              key={d.date}
              className={`${past ? 'past' : ''} ${here ? 'here' : ''} ${d.type}`}
              style={face.states.length ? { ['--dot' as string]: STATES[face.states.at(-1) ?? 'MH'].inks.hot } : undefined}
            >
              <a {...link(dayLink(d.date))}>
                <span className="n">{i + 1}</span>
                <span className="t">
                  <b>{face.title}</b>
                  <span>{face.say ?? face.states.map((s) => STATES[s].name).join(' → ')}</span>
                  {gone && <span className="warn">Not as planned: no time is left for its places</span>}
                </span>
                <span className="d">
                  {prettyDate(d.date)}
                  {d.type === 'trip' && d.src.slack && !face.other && <em>slack</em>}
                </span>
              </a>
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
  const { pack, now, bookings } = useTrip()
  const mine = o.rough && bookings.find((b) => b.leg.id === leg.id && b.option === o && b.timed)
  const goes = leaves(o, date)
  const fog = fogHit(pack.fog, o, goes, leaves(o, wrote(leg)))
  const not = notThatDay(o, goes)
  const early = o !== leg.primary && isEarlier(leg, o)
  return (
    <div className={first ? 'option first' : 'option'}>
      <b>{optionName(o)}</b>
      {early && <span className="early">Leaves before the first choice. Pick it in advance; it is no rescue.</span>}
      <span>
        {goes !== date && `${prettyDate(goes)}, `}
        {o.dep ?? (mine ? istTime(mine.departs) : 'time ?')} {o.from.name} → {o.arr ?? 'time ?'}
        {daysLater(o)} {o.to.name}
      </span>
      <span className="dim">
        {o.runs ? `Runs: ${o.runs}. ` : ''}
        {o.fare?.lowInr
          ? `₹${o.fare.lowInr}${o.fare.highInr && o.fare.highInr !== o.fare.lowInr ? `–${o.fare.highInr}` : ''}${o.fare.cls ? ` (${o.fare.cls})` : ''}. `
          : 'Fare not confirmed. '}
        {o.book.where}
      </span>
      {o.seatsSeen && <span className="dim">Seats: {o.seatsSeen}</span>}
      {not && <span className="warn">{not}</span>}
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
  const pd = dayAtLink(t.plan, n)
  const day = pd ? (pd.type === 'trip' ? pd.src : undefined) : t.pack.days.find((d) => d.day === n)
  const date = pd?.date ?? day?.date
  if (!date)
    return (
      <main className="page">
        <Top title="No such day" up="/plan" />
        <p className="lead">The trip has {t.plan.days.length} days.</p>
        <a {...link('/go')} className="btn wide main">
          What is next?
        </a>
        <a {...link('/plan')} className="btn wide">
          All the days
        </a>
      </main>
    )
  const face = pd ? faceOf(t.pack, t.plan, t.line, pd) : { title: day?.title ?? '', states: day?.states ?? [] }
  const no = dayNumber(t.plan, date)
  /** What was noted for the day of this page is of no use when he lives another one. */
  const own = day && !('other' in face && face.other) ? day : undefined
  const legs = day ? legsOn(t.pack, day, t.plan) : []
  // Once the plan has changed, the bed is where the road really ends that evening.
  const night = pd && t.ops.length > 0 ? nightAt(t.pack, t.plan, t.line, istToMs(pd.date, '20:00'), t.done, t.now) : null
  // What this day really looks like now, after late trains and changed ones.
  const real = new Map(t.line.filter((m) => day && m.day.day === day.day).map((m) => [m.key, m]))
  const mark = day && !t.pack.days.includes(day) ? 'c' : ''
  const written = (day?.timeline ?? []).map((x, i) => {
    const key = `${day?.day}${mark}.${i}`
    const m = real.get(key)
    return { x, key, m, off: Boolean(pd) && !m }
  })
  // What came here from another page, and the ways in between, belong to this day as much as what was written on it.
  const extra = pd
    ? t.line
        .filter((m) => istDate(m.start) === date && !m.on && !written.some((w) => w.key === m.key))
        .map((m) => ({ x: m.item, key: m.key, m, off: false }))
    : []
  // In the order he lives it now. Then what has gone to another day, and at the end what fell out.
  const rank = (s: { m?: Moment; off: boolean }) => (s.off ? 2 : s.m && istDate(s.m.start) !== date ? 1 : 0)
  // A sight he loses is worth knowing. The alarm for a train he does not take is not.
  const told = written.filter((w) => !w.off || /^(see|eat)$/.test(w.x.kind))
  const steps = [...told, ...extra].sort((a, b) => rank(a) - rank(b) || (a.m && b.m ? a.m.start - b.m.start : 0))
  const by = pd?.type === 'trip' ? pd.movedBy : 0
  // Only what touches the ground he crosses today. A festival in Kerala is no use to someone in Arunachal.
  const crossed = new Set<string>([...face.states, ...legs.flatMap((l) => l.states)])
  const notes = t.pack.calendar.filter((c) => c.date === date && (!c.states?.length || c.states.some((s) => crossed.has(s))))
  const adv = t.pack.advisories.filter((a) => a.level !== 'ok' && crossed.has(a.state))
  const careful = adv.filter((a) => a.level !== 'avoid')
  return (
    <main className="page">
      <Top title={face.title} up="/plan" />
      <p className="kicker">
        {no > 0 && `Day ${no} of ${t.plan.days.length} · `}
        {prettyDate(date)}
        {!pd && ' · dropped from the plan'}
      </p>
      <p className="own-row">
        {face.states.map((s) => (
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
        {steps.map(({ x, key, m, off }) => {
          const leg = m?.leg ?? legs.find((l) => l.id === x.legId)
          const past = (m ? m.end : istToMs(date, x.at) + (x.mins ?? 30) * 60_000) < t.now
          return (
            <li key={key} className={`k-${x.kind} ${past ? 'past' : ''} ${off ? 'off' : ''}`}>
              <time>{m?.guess ? 'time ?' : m ? istTime(m.start) : x.at}</time>
              <div>
                <span>{m?.item.text ?? x.text}</span>
                {m?.guess && <small className="warn">Nobody has told me its hour. Look it up before you plan the day around it.</small>}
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
                {leg && (
                  <OptionCard
                    o={optionOf(leg, t.plan)}
                    leg={leg}
                    date={m?.date ?? (pd?.type === 'trip' ? sits(t.plan, pd, leg) : date)}
                    first
                  />
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {own?.eat && own.eat.length > 0 && (
        <section className="block">
          <h3>Eat</h3>
          <ul className="eat">
            {own.eat.map((e) => (
              <li key={e.dish}>
                <b>{e.dish}</b>
                <span>{[e.where, e.note].filter(Boolean).join('. ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {night ? <Tonight night={night} page={day} title="Sleep" /> : day?.stay && <StayCard stay={day.stay} day={day} title="Sleep" />}
      {(own || legs.length > 0) && (
        <section className="block planb">
          <h3>If the day breaks</h3>
          {own && <Written text={own.planB} by={by} />}
          {own && <p>{own.planB}</p>}
          {legs.map((l) => (
            <details key={l.id}>
              <summary>
                Other ways: {l.from} to {l.to}
              </summary>
              <Written text={l.ifItBreaks} by={by} />
              <p className="howto">{l.ifItBreaks}</p>
              {l.planB.map((o) => (
                <OptionCard key={optionName(o)} o={o} leg={l} date={pd?.type === 'trip' ? sits(t.plan, pd, l) : date} />
              ))}
            </details>
          ))}
        </section>
      )}
      {own && (
        <section className="block">
          <h3>Good to know</h3>
          <Written text={[own.cash, own.covering, ...(own.risks ?? [])].join(' ')} by={by} />
          <dl className="facts">
            {own.weather?.text || own.weather?.minC != null ? (
              <>
                <dt>Weather</dt>
                <dd>
                  {own.weather?.minC != null ? `${own.weather.minC}° to ${own.weather.maxC}°. ` : ''}
                  {own.weather?.text}
                </dd>
              </>
            ) : null}
            {own.cash && (
              <>
                <dt>Cash</dt>
                <dd>{own.cash}</dd>
              </>
            )}
            {own.network && (
              <>
                <dt>Network</dt>
                <dd>{own.network}</dd>
              </>
            )}
            {/* It was written for the first choice. Another way comes in at another hour. */}
            {!legs.some((l) => t.plan.options[l.id]) && (
              <>
                <dt>Does it count?</dt>
                <dd>{own.covering}</dd>
              </>
            )}
            <dt>Effort</dt>
            <dd>
              {own.energyCost} of 5, with {own.plannedSleepH} h of sleep planned
            </dd>
          </dl>
          {own.risks && own.risks.length > 0 && (
            <ul className="risks">
              {own.risks.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          )}
        </section>
      )}
      <nav className="row">
        {no > 1 && (
          <a {...link(dayLink(addDays(date, -1)))} className="btn">
            Day {no - 1}
          </a>
        )}
        {no > 0 && no < t.plan.days.length && (
          <a {...link(dayLink(addDays(date, 1)))} className="btn">
            Day {no + 1}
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
