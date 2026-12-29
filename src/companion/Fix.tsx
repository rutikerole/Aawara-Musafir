import { useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import { duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import {
  buildPlan,
  choices,
  legsInHand,
  type Moment,
  moments,
  notesOn,
  optionName,
  plainName,
  repairs,
  setDelay,
  setOption,
  type Way,
} from '../core/planner'
import { Call, Sheet, Top, Trust, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { setOps, useTrip } from './store'

type Why = 'late' | 'rest' | 'ill'

/** Other ways to travel a leg, only those that still leave. Taking one changes the whole plan. */
export function Ways({
  m,
  after,
  not,
  onTaken,
}: {
  m: Moment
  after: number
  not?: { option: number; later: number }
  onTaken?: () => void
}) {
  const t = useTrip()
  const [more, setMore] = useState(false)
  const minute = Math.floor(after / 60_000)
  const skip = not && `${not.option}.${not.later}`
  // biome-ignore lint/correctness/useExhaustiveDependencies: `skip` and `minute` say all that `not` and `after` can change
  const list = useMemo(
    () => choices(t.pack, t.ops, m, after, not, { at: m.cannot?.at, aboard: m.cannot?.option.number }),
    [t.pack, t.ops, m, minute, skip],
  )
  const leg = m.leg
  if (!leg) return null
  const day = istDate(t.now)
  const take = async (w: Way) => {
    if (!(await setOps(setOption(t.ops, leg.id, w.option, w.later)))) return
    const line = moments(t.pack, buildPlan(t.pack, setOption(t.ops, leg.id, w.option, w.later)))
    const stuck = line.find((x) => x.cannot && x.start > t.now && x.start < t.now + 3 * 86_400_000)
    toast(
      stuck?.leg
        ? `Changed to ${plainName(w.o)}. Now ${stuck.leg.from} to ${stuck.leg.to} needs a new way too.`
        : `Changed to ${plainName(w.o)}. The rest of the plan moved with it.`,
    )
    onTaken?.()
  }
  if (!list.length)
    return <p className="warn">Nothing I know of still leaves today or tomorrow. Ask at the counter, or lose a day below.</p>
  return (
    <>
      {list.slice(0, more ? 20 : 3).map((w, i) => {
        const on = w.leaves === null ? day : istDate(w.leaves)
        // Marked as the best only if it is: the trip goes on whole, and it surely goes.
        const best = i === 0 && !w.breaks && !w.weak && !w.o.loses?.length
        return (
          <div key={`${w.option}.${w.later}`} className="option">
            {best && <span className="best">Best way on. The rest of the plan holds.</span>}
            <b>{plainName(w.o)}</b>
            <span>
              {w.leaves === null
                ? w.later
                  ? 'Tomorrow, after sunrise'
                  : 'Goes when it is full, or no time is published'
                : `Leaves ${istTime(w.leaves)}`}
              {on !== day && <b> on {prettyDate(on)}</b>}
              {w.leaves !== null && on === day && w.leaves > t.now && `, in ${duration(w.leaves - t.now)}`}
              {w.arrives !== null && `. ${w.o.onward ? 'There about' : 'There at'} ${istTime(w.arrives)}`}
              {w.arrives !== null && istDate(w.arrives) !== on && ` on ${prettyDate(istDate(w.arrives))}`}
              {w.o.fare?.lowInr
                ? `. About ₹${w.o.fare.lowInr}${w.o.fare.highInr && w.o.fare.highInr !== w.o.fare.lowInr ? `–${w.o.fare.highInr}` : ''}`
                : ''}
            </span>
            <span className="dim">{w.o.book.where}</span>
            {w.breaks?.leg && (
              <span className="warn">
                Then the {istTime(w.breaks.start)} to {w.breaks.leg.to} is gone too.
              </span>
            )}
            {notesOn(w.o, leg, istDate(istToMs(m.date) + w.later * 86_400_000)).map((x) => (
              <span key={x} className="warn">
                {x}
              </span>
            ))}
            <span className="row wrap">
              <Trust claim={w.o} sources={t.pack.sources} what={optionName(w.o)} />
              <button type="button" className={best ? 'btn main' : 'btn'} onClick={() => take(w)}>
                Take this
              </button>
            </span>
          </div>
        )
      })}
      {list.length > 3 && !more && (
        <button type="button" className="btn wide" onClick={() => setMore(true)}>
          {list.length - 3} more
        </button>
      )}
    </>
  )
}

const HOW_LATE: [number, string][] = [
  [0, 'On time'],
  [30, '30 min'],
  [60, '1 h'],
  [120, '2 h'],
  [180, '3 h'],
  [240, '4 h'],
  [360, '6 h'],
  [480, '8 h'],
  [720, '12 h'],
]
/** He types in what the board or the guard says, and the app works out what it does to the next train. */
function Late({ m, from, onClose }: { m: Moment; from: 'start' | 'way'; onClose: () => void }) {
  const t = useTrip()
  const set = async (mins: number) => {
    if (!m.leg) return
    const ops = setDelay(t.ops, m.leg.id, mins, from)
    if (!(await setOps(ops))) return
    const line = moments(t.pack, buildPlan(t.pack, ops))
    const me = line.find((x) => x.leg?.id === m.leg?.id)
    const next = me && line.find((x) => x.leg && x.start > m.start && x.leg.id !== m.leg?.id)
    if (next?.cannot?.why === 'dark') toast(`Too late in the day to start for ${next.leg?.to}. Here is what to do.`)
    else if (next?.cannot) toast('Then the next one is gone. Here is what still goes.')
    else if (next && me) toast(`Still fine. You have ${duration(next.start - me.end)} before the next one leaves.`)
    else toast('Changed.')
    onClose()
  }
  return (
    <fieldset className="late" aria-label="How late is it?">
      {HOW_LATE.map(([mins, say]) => (
        <button key={mins} type="button" aria-pressed={(m.delay ?? 0) === mins} onClick={() => set(mins)}>
          {say}
        </button>
      ))}
    </fieldset>
  )
}

/** Something went wrong. First: which train, and what happened to it. Then only what is still possible. */
export function Broke({ onClose, onDay }: { onClose: () => void; onDay: (why: Why, missed?: string) => void }) {
  const t = useTrip()
  const { gone, next } = legsInHand(t.line, t.now, t.done)
  const ahead = t.focus.stuck ?? next
  const [which, setWhich] = useState<'gone' | 'ahead'>(gone && (t.now < gone.end || !ahead) ? 'gone' : 'ahead')
  const [what, setWhat] = useState<'missed' | 'late' | null>(null)
  const m = which === 'gone' ? gone : ahead
  const name = (x: Moment) => (x.option?.number ? x.option.number : (x.option?.name ?? 'it'))
  const here = m && { option: t.plan.options[m.leg?.id ?? ''] ?? 0, later: 0 }
  const lost = which === 'gone' && what !== 'missed' ? undefined : m?.leg?.id
  return (
    <Sheet title="It broke. That is fine." onClose={onClose}>
      {gone && ahead && gone !== ahead && (
        <fieldset className="seg" aria-label="Which one?">
          <button type="button" aria-pressed={which === 'gone'} onClick={() => setWhich('gone')}>
            The {istTime(gone.start)} to {gone.leg?.to}
          </button>
          <button type="button" aria-pressed={which === 'ahead'} onClick={() => setWhich('ahead')}>
            The next one
          </button>
        </fieldset>
      )}
      {m?.leg && (
        <p className="lead">
          {m.leg.from} to {m.leg.to}, {name(m)}, {which === 'gone' ? 'left' : 'leaves'} {istTime(m.start)}
        </p>
      )}
      {which === 'gone' && m && what === null && (
        <>
          <button type="button" className="btn wide main tall" onClick={() => setWhat('missed')}>
            I missed it
          </button>
          <button type="button" className="btn wide tall" onClick={() => setWhat('late')}>
            I am on it, and it is late
          </button>
        </>
      )}
      {m && what === 'late' && which === 'gone' && (
        <>
          <h3>How late is it now?</h3>
          <Late m={m} from="way" onClose={onClose} />
        </>
      )}
      {m?.leg && (which === 'ahead' || what === 'missed') && (
        <>
          <h3>{which === 'gone' ? 'What still goes' : 'Other ways there'}</h3>
          <Ways m={m} after={Math.max(t.now, m.cannot ? m.cannot.arrives + 30 * 60_000 : 0)} not={here} onTaken={onClose} />
          <p className="howto">
            <b>What I noted before you left:</b> {m.leg.ifItBreaks}
          </p>
          {which === 'ahead' && !m.cannot && (
            <>
              <h3>It is only late</h3>
              <Late m={m} from="start" onClose={onClose} />
            </>
          )}
        </>
      )}
      <h3>If today is gone</h3>
      <button type="button" className="btn wide" onClick={() => onDay('late', lost)}>
        I will reach a day late
      </button>
      <button type="button" className="btn wide" onClick={() => onDay('rest', what === 'missed' ? lost : undefined)}>
        I need a day of rest
      </button>
      <button type="button" className="btn wide" onClick={() => onDay('ill', what === 'missed' ? lost : undefined)}>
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
  const missed = t.pack.legs.find((l) => l.id === q.get('leg'))
  const [days, setDays] = useState(1)
  const [more, setMore] = useState(false)
  // Worked out once per question, so the list does not reshuffle while he reads it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the minute tick must not reorder the choices
  const list = useMemo(
    () =>
      repairs(t.pack, t.ops, { lostDays: days, reason: why, at: t.now, missed: missed?.id }, t.tickets)
        .map((r) => {
          const ride = moments(t.pack, r.plan).find((m) => m.leg && !m.cannot && m.start > t.now)
          // Someone who is ill must not be told to stay put and to catch a train at noon.
          return { ...r, soon: why !== 'late' && ride && ride.start - t.now < 18 * 3600_000 ? ride : undefined }
        })
        .sort((a, b) => Number(Boolean(a.soon)) - Number(Boolean(b.soon))),
    [t.pack, t.ops, days, why, t.today, missed],
  )
  return (
    <main className="page">
      <Top title={LINE[why]} up="/go" />
      {why === 'ill' && (
        <section className="block">
          <h3>First you, then the plan</h3>
          <ol className="steps">
            <li>Sit or lie down. Keep this room or take one now: you do not travel today.</li>
            <li>Drink a little every few minutes. Water with ORS, if you have it.</li>
            <li>Send one message to your person at home.</li>
          </ol>
          <div className="row wrap">
            {[
              ['bad-stomach', 'Bad stomach'],
              ['fever', 'Fever'],
              ['altitude', 'Sick from the height'],
              ['exhausted', 'Worn out'],
            ].map(([id, say]) => (
              <a key={id} {...link(`/help/${id}`)} className="btn">
                {say}
              </a>
            ))}
          </div>
          <p>Worse than that, or it does not get better? Call. They come to you.</p>
          <Call number="108">Ambulance. If it does not connect, 112</Call>
        </section>
      )}
      {why === 'ill' && <h2>When you can think again: how many days?</h2>}
      <fieldset className="seg" aria-label="Days lost">
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)}>
            {n} {n === 1 ? 'day' : 'days'}
          </button>
        ))}
      </fieldset>
      {list.length === 0 && <p className="lead">There is nothing left to move. You are at the end of the road.</p>}
      {list.slice(0, more ? list.length : 3).map((r, i) => (
        <article key={r.id} className={i === 0 ? 'block repair best' : 'block repair'}>
          {i === 0 && !r.soon && <p className="kicker">What I would do</p>}
          <h2>{r.title}</h2>
          <p>{r.say}</p>
          {r.soon?.option && (
            <p className="warn">
              This still means travelling soon: {plainName(r.soon.option)}, {istTime(r.soon.start)}. Only if you can stand and drink.
            </p>
          )}
          <div className="trade">
            <div>
              <b>{r.plan.states.length}</b>
              <small>{r.plan.states.length === 1 ? 'state' : 'states'}</small>
            </div>
            <div>
              <b>{r.daysLate ? `+${r.daysLate}` : 'On time'}</b>
              <small>{r.daysLate ? `home after ${prettyDate(r.plan.finish)}` : 'home as planned'}</small>
            </div>
            <div>
              <b>{r.problems.length}</b>
              <small>{r.problems.length === 1 ? 'thing to fix' : 'things to fix'}</small>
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
                    {p.ways?.[0] && ` ${optionName(p.ways[0].o)} still goes.`}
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
              if (!(await setOps(r.ops))) return
              toast('Plan changed. You can undo it on the plan page.')
              // He may have walked on while it was written. Then he stays where he is.
              if (location.pathname === '/fix') go('/plan', true)
            }}
          >
            Change the plan to this
          </button>
        </article>
      ))}
      {list.length > 3 && !more && (
        <button type="button" className="btn wide" onClick={() => setMore(true)}>
          {list.length - 3} more ways to do it
        </button>
      )}
      <p className="dim">
        {missed && `You still have to travel ${missed.from} to ${missed.to}. Every choice above includes that. `}
        Nothing is booked or cancelled for you.
      </p>
    </main>
  )
}
