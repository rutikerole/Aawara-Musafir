import { useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import { istToMs, prettyDate } from '../core/clock'
import { leaves, type Moment, optionOf, type PlanOp, repairs, runsOn } from '../core/planner'
import type { LegOption } from '../core/types'
import { Sheet, Top, Trust, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { optionName } from './Now'
import { setOps, useTrip } from './store'

type Why = 'late' | 'rest' | 'ill'

/** Something went wrong with the leg in front of him. First: what to do standing here. Then: other ways there. */
export function Broke({ moment, onClose, onDay }: { moment?: Moment; onClose: () => void; onDay: (why: Why) => void }) {
  const t = useTrip()
  const leg = moment?.leg
  const current = leg ? optionOf(leg, t.plan) : undefined
  const others = leg ? [leg.primary, ...leg.planB].map((o, i) => ({ o, i })).filter((x) => x.o !== current) : []
  const pick = async (i: number, o: LegOption) => {
    if (!leg) return
    const ops: PlanOp[] = [
      ...t.ops.filter((x) => !(x.kind === 'option' && x.legId === leg.id)),
      { kind: 'option', id: `opt-${leg.id}`, legId: leg.id, option: i },
    ]
    await setOps(ops)
    toast(`Changed to ${o.name}`)
    onClose()
  }
  return (
    <Sheet title="It broke. That is fine." onClose={onClose}>
      {leg && (
        <>
          <p className="lead">
            {leg.from} to {leg.to}
          </p>
          <p className="howto">
            <b>Right now:</b> {leg.ifItBreaks}
          </p>
          <h3>Other ways there</h3>
          {others.map(({ o, i }) => (
            <div key={optionName(o) + i} className="option">
              <b>{optionName(o)}</b>
              <span>
                {o.dep ? `Leaves ${o.dep}${moment && o.depDayOffset ? ` on ${prettyDate(leaves(o, moment.date))}` : ''}` : 'Time not known'}
                {o.arr ? `, arrives ${o.arr}${o.arrDayOffset ? ' next day' : ''}` : ''}
                {o.fare?.lowInr ? `, about ₹${o.fare.lowInr}${o.fare.highInr ? `–${o.fare.highInr}` : ''}` : ''}
              </span>
              <span className="dim">{o.book.where}</span>
              {moment && runsOn(o.runs, leaves(o, moment.date)) === false && (
                <span className="warn">Does not run on {prettyDate(leaves(o, moment.date))}.</span>
              )}
              <span className="row wrap">
                <Trust claim={o} sources={t.pack.sources} what={optionName(o)} />
                <button type="button" className="btn" onClick={() => pick(i, o)}>
                  Take this
                </button>
              </span>
            </div>
          ))}
        </>
      )}
      <h3>If today is gone</h3>
      <button type="button" className="btn wide" onClick={() => onDay('late')}>
        I will reach a day late
      </button>
      <button type="button" className="btn wide" onClick={() => onDay('rest')}>
        I need a day of rest
      </button>
      <button type="button" className="btn wide" onClick={() => onDay('ill')}>
        I am ill
      </button>
      <a {...link('/help')} className="btn wide alarm">
        Something worse
      </a>
    </Sheet>
  )
}

const LINE: Record<Why, string> = {
  late: 'You lost a day. Here is how the rest still works.',
  rest: 'Take the day. Here is how the rest still works.',
  ill: 'Stay where you are until you are well. The road will hold.',
}

export function Fix() {
  const t = useTrip()
  const q = new URLSearchParams(location.search)
  const why = (['late', 'rest', 'ill'].includes(q.get('why') ?? '') ? q.get('why') : 'late') as Why
  const [days, setDays] = useState(1)
  // Worked out once per question, so the list does not reshuffle while he reads it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the minute tick must not reorder the choices
  const list = useMemo(
    () => repairs(t.pack, t.ops, { lostDays: days, reason: why, at: t.now }, t.tickets),
    [t.pack, t.ops, days, why, t.today],
  )
  return (
    <main className="page">
      <Top title={LINE[why]} up="/go" />
      <fieldset className="seg" aria-label="Days lost">
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>
            {n} {n === 1 ? 'day' : 'days'}
          </button>
        ))}
      </fieldset>
      {list.length === 0 && <p className="lead">There is nothing left to move. You are at the end of the road.</p>}
      {list.map((r, i) => (
        <article key={r.id} className={i === 0 ? 'block repair best' : 'block repair'}>
          {i === 0 && <p className="kicker">What I would do</p>}
          <h2>{r.title}</h2>
          <p>{r.say}</p>
          <div className="trade">
            <div>
              <b>{r.plan.states.length}</b>
              <small>states</small>
            </div>
            <div>
              <b>{r.daysLate ? `+${r.daysLate}` : 'On time'}</b>
              <small>{r.daysLate ? `home after ${prettyDate(r.plan.finish)}` : 'home as planned'}</small>
            </div>
            <div>
              <b>{r.problems.length}</b>
              <small>things to fix</small>
            </div>
          </div>
          {r.loses.length > 0 && <p className="warn">You would miss {r.loses.map((s) => STATES[s].name).join(', ')}.</p>}
          {r.problems.length > 0 && (
            <details>
              <summary>What needs fixing</summary>
              <ul>
                {r.problems.map((p) => (
                  <li key={p.text + p.date}>
                    {p.text}
                    {p.fix && ` ${p.fix.label} does.`}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {r.cuts.map((c) => (
            <Trust key={c.id} claim={c} sources={t.pack.sources} what={c.label} />
          ))}
          <button
            type="button"
            className={i === 0 ? 'btn wide main' : 'btn wide'}
            onClick={async () => {
              await setOps(r.ops)
              toast('Plan changed. You can undo it on the plan page.')
              go('/plan', true)
            }}
          >
            Change the plan to this
          </button>
        </article>
      ))}
      <p className="dim">
        Counted from tomorrow, {prettyDate(new Date(istToMs(t.today, '12:00') + 86_400_000 + 19_800_000).toISOString().slice(0, 10))}.
        Nothing is booked or cancelled for you.
      </p>
    </main>
  )
}
