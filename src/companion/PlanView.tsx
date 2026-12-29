import { STATES } from '../atlas/states'
import { istToMs, prettyDate } from '../core/clock'
import { fogHit, leaves, legsOn, optionOf, problemsIn } from '../core/planner'
import type { Advisory, Leg, LegOption, StateCode } from '../core/types'
import { Top, Trust, toast } from '../ui/kit'
import { link } from '../ui/router'
import { optionName, StayCard } from './Now'
import { setOps, undoOps, useTrip } from './store'

export function PlanView() {
  const t = useTrip()
  const problems = problemsIn(t.pack, t.plan, t.tickets)
  return (
    <main className="page">
      <Top title="The road" />
      {t.ops.length > 0 && (
        <div className="block changed">
          <p>
            <b>You changed the plan.</b> {t.plan.states.length} states, ending {prettyDate(t.plan.finish)}.
            {t.plan.lost.length > 0 && ` Without ${t.plan.lost.map((s) => STATES[s].name).join(', ')}.`}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => undoOps().then(() => toast('Last change undone'))}>
              Undo last
            </button>
            <button type="button" className="btn" onClick={() => setOps([]).then(() => toast('Back to the first plan'))}>
              First plan
            </button>
          </div>
          {problems.length > 0 && (
            <details>
              <summary>{problems.length} things to fix</summary>
              <ul>
                {problems.map((p) => (
                  <li key={p.text + p.date}>{p.text}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      <ol className="road">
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
                    <b>{d.src.title}</b>
                    <span>{d.src.states.map((s) => STATES[s].name).join(' → ')}</span>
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
                    <b>{d.reason === 'late' ? 'A lost day' : 'Rest'}</b>
                    <span>{d.reason === 'gap' ? 'Freed by a state you skipped' : 'You needed this'}</span>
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
  const { pack } = useTrip()
  const goes = leaves(o, date)
  const fog = fogHit(pack.fog, o, goes, leaves(o, leg.date))
  return (
    <div className={first ? 'option first' : 'option'}>
      <b>{optionName(o)}</b>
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
      {o.warnings?.map((w) => (
        <span key={w} className="warn">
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
  const legs = legsOn(t.pack, day)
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
        {day.timeline.map((x, i) => {
          const leg = legs.find((l) => l.id === x.legId)
          const past = istToMs(date, x.at) + (x.mins ?? 30) * 60_000 < t.now
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: a day's timeline never reorders
            <li key={i} className={`k-${x.kind} ${past ? 'past' : ''}`}>
              <time>{x.at}</time>
              <div>
                <span>{x.text}</span>
                {x.place && <small>{x.place}</small>}
                {!x.choice && (x.confidence !== 'verified' || x.sourceIds?.length) ? (
                  <Trust claim={x} sources={t.pack.sources} what={x.text} />
                ) : null}
                {leg && <OptionCard o={optionOf(leg, t.plan)} leg={leg} date={date} first />}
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
      {day.stay && <StayCard stay={day.stay} day={day} title="Sleep" />}
      <section className="block planb">
        <h3>If the day breaks</h3>
        <p>{day.planB}</p>
        {legs.map((l) => (
          <details key={l.id}>
            <summary>
              Other ways: {l.from} to {l.to}
            </summary>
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
          <dt>Does it count?</dt>
          <dd>{day.covering}</dd>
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
