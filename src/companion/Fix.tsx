import { useEffect, useMemo, useState } from 'react'
import { STATES } from '../atlas/states'
import { addDays, daysBetween, duration, istDate, istTime, istToMs, prettyDate } from '../core/clock'
import { lossSay } from '../core/count'
import { secondKey } from '../core/glance'
import {
  buildPlan,
  type Choice,
  choices,
  goalOf,
  inBy,
  landing,
  lastCall,
  leaves,
  leavesFirst,
  legsInHand,
  lossOf,
  type Moment,
  moments,
  notesOn,
  offKey,
  optionName,
  plainName,
  type Repair,
  repairs,
  reservedOnly,
  type Second as SecondLeg,
  secondWays,
  setCalled,
  setDelay,
  setSecond,
  sooner,
  spare,
  takeWay,
  throughTo,
  whereAt,
  wholeAgain,
  wrote,
} from '../core/planner'
import { ticketOf } from '../core/tickets'
import { takeLast, useLast } from '../journey/last'
import { Call, Sheet, Top, Trust, toast, Written } from '../ui/kit'
import { go, link } from '../ui/router'
import { setOps, tickAll, undoOps, useChecks, useTrip } from './store'

type Why = 'late' | 'rest' | 'ill'

/** A note that names another day than the one he would travel on. */
const OLD = /^Written for .+?, not for .+?: /
const forget = async (m: Moment, checks: ReadonlySet<string>) => {
  const said = [m.key, offKey(m), secondKey(m)].map((k) => `do.${k}`).filter((k) => checks.has(k))
  if (said.length) await tickAll(said, false)
}

/** News that is good must not look like an alarm. */
export const GOOD = /\bneed no bed\b/i
export const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, '')

/** Other ways to travel a leg, only those that still leave. Taking one changes the whole plan. */
export function Ways({
  m,
  after,
  not,
  only,
  onTaken,
}: {
  m: Moment
  after: number
  not?: { option: number; later: number }
  /** Which of them belong in this list. */
  only?: (w: Choice) => boolean
  onTaken?: () => void
}) {
  const t = useTrip()
  const checks = useChecks()
  const [more, setMore] = useState(false)
  const minute = Math.floor(after / 60_000)
  const skip = not && `${not.option}.${not.later}`
  // Bought and saved here, or ticked off in the to-do list.
  const holds = (m.leg?.planB ?? []).flatMap((_, i) => {
    const mark = `.${m.leg?.id}.${i + 1}`
    const ticked = [...checks].some((c) => c.startsWith('todo.') && c.endsWith(mark))
    const whole = t.pack.todo.some(
      (x) => /^Book/.test(x.title) && checks.has(`todo.${x.id}`) && x.parts?.some((p) => p.leg === m.leg?.id && p.option === i + 1),
    )
    return ticked || whole || (m.leg && ticketOf(t.tickets, m.leg.id, i + 1)?.status === 'booked') ? [i + 1] : []
  })
  const mine = holds.join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `skip`, `mine` and `minute` say all that `not` and `after` can change
  const list = useMemo(
    () =>
      choices(t.pack, t.ops, m, after, not, {
        at: m.cannot?.at,
        aboard: m.cannot?.option.number,
        holds: new Set(holds),
        done: t.done,
      }).filter(only ?? (() => true)),
    [t.pack, t.ops, m, minute, skip, mine],
  )
  const leg = m.leg
  // "Last resort", and nobody knows if it goes: that does not hold a plan together.
  const straw = (w: Choice) =>
    w.leaves === null && w.o.confidence === 'unverified' && Boolean(w.o.warnings?.some((x) => /^last resort/i.test(x)))
  const hard = Boolean(
    leg && (m.cannot || m.start <= t.now) && !list.some((w) => !straw(w) && (!w.breaks || w.mend) && w.turn === undefined),
  )
  const [whole, setWhole] = useState<Repair>()
  // Worked out after the list is on the screen: on a small phone it takes a moment. Once, so that nothing moves while he reads.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the minute tick must not change the answer under his thumb
  useEffect(() => {
    if (!hard || !leg) return setWhole(undefined)
    const id = setTimeout(() => setWhole(wholeAgain(t.pack, t.ops, t.now, leg.id, t.tickets)), 30)
    return () => clearTimeout(id)
  }, [t.pack, t.ops, m.key, hard])
  if (!leg) return null
  const day = istDate(t.now)
  const then = whole && moments(t.pack, whole.plan).find((x) => x.leg && !x.cannot && x.start > t.now && x.n >= m.n)
  const missed = whole ? lossSay({ short: [], misses: whole.misses ?? [] }) : ''
  const answer = whole && (
    <div className="option whole">
      <span className="best">What I would do</span>
      <b>{whole.title}</b>
      <span>
        {list[0] && list[0].turn !== undefined && !list[0].breaks
          ? `You would get to ${leg.to} only to turn round.`
          : `No ride that still goes gets you to ${leg.to} and to the next one in time.`}{' '}
        {whole.loses.length > 0 || missed
          ? [
              whole.loses.length ? `${whole.loses.map((c) => STATES[c].name).join(' and ')} will not count then.` : '',
              missed,
              whole.daysLate ? 'The rest goes on a day later.' : 'The rest stays.',
            ]
              .filter(Boolean)
              .join(' ')
          : whole.daysLate
            ? 'A day later everything fits again.'
            : 'The spare day makes up for it, and the rest of the plan holds.'}
      </span>
      {then?.leg && then.option && (
        <span>
          Then: {plainName(then.option)} to {goalOf(then)}, {istTime(then.start)} on {prettyDate(istDate(then.start))}.
        </span>
      )}
      <button
        type="button"
        className="btn main"
        onClick={async () => {
          if (!(await setOps(whole.ops))) return
          await forget(m, checks)
          toast('Plan changed.', () => undoOps())
          onTaken?.()
        }}
      >
        Change the plan to this
      </button>
      <a {...link(`/fix?why=late&leg=${leg.id}`)} className="btn" onClickCapture={onTaken}>
        Show me other plans
      </a>
    </div>
  )
  const take = async (w: Pick<Choice, 'option' | 'later' | 'about' | 'arrives' | 'o' | 'mend' | 'breaks'>) => {
    const own = takeWay(t.ops, leg.id, w)
    const ops = w.mend && w.breaks?.leg ? takeWay(own, w.breaks.leg.id, w.mend) : own
    if (!(await setOps(ops))) return
    // "I am on it" was said of the one that is gone. The new one has not been boarded yet, and needs its own second ticket.
    await forget(m, checks)
    const line = moments(t.pack, buildPlan(t.pack, ops))
    const stuck = line.find((x) => x.cannot && x.start > t.now && x.start < t.now + 3 * 86_400_000)
    toast(
      stuck?.leg
        ? `Changed to ${plainName(w.o)}. Now ${stuck.leg.from} to ${stuck.leg.to} needs a new way too.`
        : `Changed to ${plainName(w.o)}. ${lossSay(lossOf(t.pack, t.ops, ops, t.now)) || 'The rest of the plan moved with it.'}`,
    )
    onTaken?.()
  }
  // The one that still goes tonight and saves the rest must not hide behind three that go tomorrow, even if it was full.
  const first3 = list.slice(0, 3)
  const tonight = list
    .slice(3)
    .find(
      (w) =>
        w.leaves !== null &&
        !w.breaks &&
        w.leaves - after < 8 * 3600_000 &&
        first3.every((x) => x.leaves === null || x.breaks || x.leaves < after + 30 * 60_000 || (w.leaves as number) < x.leaves - 3600_000),
    )
  const rows = tonight ? [...list.slice(0, 2), tonight, ...list.slice(2).filter((w) => w !== tonight)] : list
  const called = lastCall(t.pack, leg, m.date, t.now, t.plan.called, m.cannot?.at).filter(
    (w) => !(not && w.option === not.option) && !list.some((x) => x.option === w.option && x.later === 0),
  )
  const first = leavesFirst(list, t.now)
  if (!list.length && !called.length)
    return (
      <>
        {answer}
        <p className="warn">Nothing I know of still leaves today or tomorrow. Ask at the counter, or lose a day below.</p>
      </>
    )
  return (
    <>
      {answer}
      {!whole && m.start <= t.now && list[0] && (list[0].breaks ? !list[0].mend : list[0].turn !== undefined) && !list[0].held && (
        <div className="option">
          <span className="best">Best way on</span>
          <b>Change the plan by a day</b>
          <span>
            {list[0].breaks
              ? `${list.some((w) => !w.breaks) ? 'Every ride with a free seat' : 'Every ride below'} ${list[0].breaks.cannot?.why === 'dark' ? `gets you there too late to start for ${list[0].breaks.leg?.to} that day` : `makes you miss the ${istTime(list[0].breaks.start)} too`}. I can move the plan so that it fits again.`
              : `You would get to ${leg.to} only to turn round. I can show you what the plan looks like without it.`}
          </span>
          <a {...link(`/fix?why=late&leg=${leg.id}`)} className="btn main" onClickCapture={onTaken}>
            Show me how
          </a>
        </div>
      )}
      {first?.leaves && (
        <p className="warn">
          {plainName(first.o)} leaves in {duration(first.leaves - t.now)}, at {istTime(first.leaves)}. It was full. Ask the counter for a
          berth first, and look up the other way after that.
        </p>
      )}
      {called.map((w) => (
        <div key={`late.${w.option}`} className="option">
          <b>{plainName(w.o)}</b>
          <span>
            Leaves {istTime(w.leaves ?? 0)}, in {duration((w.leaves ?? 0) - t.now)}
          </span>
          <span className="warn">
            Bags are shut about an hour before. Only if you stand in the airport: run to the airline desk and ask.
          </span>
          <button type="button" className="btn" onClick={() => take(w)}>
            They take me
          </button>
        </div>
      ))}
      {rows.slice(0, more ? 20 : 3).map((w, i) => {
        const on = istDate(w.leaves ?? w.about ?? istToMs(leaves(w.o, istDate(istToMs(m.date) + w.later * 86_400_000)), '12:00'))
        const notes = notesOn(w.o, leg, istDate(istToMs(m.date) + w.later * 86_400_000), undefined, t.now)
        // A bus, train or flight without a known hour. It may be the only way, but nobody can say that the plan holds.
        const blind = w.leaves === null && /^(bus|train|flight)$/.test(w.o.mode)
        // Marked as the best only if it is: the trip goes on whole, and it surely goes.
        const best =
          i === 0 &&
          !w.short.length &&
          (!w.breaks || w.mend) &&
          w.turn === undefined &&
          !w.weak &&
          !w.o.full &&
          !w.o.unsure &&
          !w.o.loses?.length &&
          !blind
        const loss = lossSay(w)
        return (
          <div key={`${w.option}.${w.later}`} className="option">
            {w.held ? (
              <span className="best">You hold a ticket for this one.</span>
            ) : (
              best && (
                <span className="best">
                  {w.still?.leg
                    ? `Best way on. ${w.still.leg.from} to ${w.still.leg.to} comes after it and needs a new way, whichever you take.`
                    : loss
                      ? 'Best way on, and it still costs you something.'
                      : 'Best way on. The rest of the plan holds.'}
                </span>
              )
            )}
            <b>{plainName(w.o)}</b>
            <span>
              {w.leaves === null
                ? w.later > Math.max(0, daysBetween(m.date, istDate(after)))
                  ? addDays(m.date, w.later) === addDays(t.today, 1)
                    ? 'Tomorrow, after sunrise'
                    : 'After sunrise'
                  : w.o.till
                    ? `The next one of many, the last at ${w.o.till}`
                    : blind
                      ? 'I found no time for it. Ask or look it up first'
                      : w.o.mode === 'cab'
                        ? 'Whenever you call one'
                        : 'Goes when it is full'
                : `Leaves ${istTime(w.leaves)}`}
              {on !== day && <b> on {prettyDate(on)}</b>}
              {w.leaves !== null && on === day && w.leaves > t.now && `, in ${duration(w.leaves - t.now)}`}
              {w.arrives !== null && `. ${w.o.onward || w.leaves === null || !w.o.arr ? 'There about' : 'There at'} ${istTime(w.arrives)}`}
              {w.paper !== undefined && ` as late as it usually is, ${istTime(w.paper)} on paper`}
              {w.arrives !== null && istDate(w.arrives) !== on && ` on ${prettyDate(istDate(w.arrives))}`}
              {w.o.fare?.lowInr
                ? `. About ₹${w.o.fare.lowInr}${w.o.fare.highInr && w.o.fare.highInr !== w.o.fare.lowInr ? `–${w.o.fare.highInr}` : ''}`
                : ''}
            </span>
            <span className="dim">
              {w.o.book.where}
              {w.o.seatsSeen && w.o.seatsSeen.length < 40 && `. Seats: ${w.o.seatsSeen}`}
            </span>
            {w.turn !== undefined && !w.breaks && w.turn >= 3 * 3600_000 && (
              <span className="best">You have {duration(w.turn)} there before you go on.</span>
            )}
            {notes
              .filter((x) => GOOD.test(x) && !OLD.test(x))
              .map((x) => (
                <span key={x} className="best">
                  {x}
                </span>
              ))}
            {w.o.unsure && !w.held && (
              <span className="warn">
                I could not check its seats. Look on {w.o.mode === 'train' ? 'IRCTC' : 'the airline or bus site'} first.
              </span>
            )}
            {w.o.full && !w.held && (
              <span className="warn">
                Every class was waitlisted when I looked.{' '}
                {w.o.mode !== 'train'
                  ? 'Ask before you count on it.'
                  : reservedOnly(w.o)
                    ? 'It has no general coach: without a confirmed ticket you cannot board.'
                    : 'Without a berth it means the general coach.'}
              </span>
            )}
            {w.breaks?.leg && (
              <span className="warn">
                {w.breaks.cannot?.why === 'dark'
                  ? `Then it is too late to start for ${w.breaks.leg.to} on the planned day.`
                  : `Then the ${istTime(w.breaks.start)} to ${w.breaks.leg.to} is gone too.`}
                {w.mend &&
                  ` Go on with ${plainName(w.mend.o)}, ${istTime(w.mend.leaves ?? 0)} on ${prettyDate(istDate(w.mend.leaves ?? 0))}. I change both${loss ? '' : ', and the rest of the plan holds'}.${w.mend.o.unsure ? ' I could not check its seats: look on IRCTC before you pay for the first one.' : ''}`}
              </span>
            )}
            {loss && <span className="warn">{loss}</span>}
            {w.turn !== undefined && !w.breaks && w.turn < 3 * 3600_000 && (
              <span className="warn">That leaves you {duration(w.turn)} there before you have to go on.</span>
            )}
            {notes
              .filter((x) => !OLD.test(x) && !GOOD.test(x))
              .map((x) => (
                <span key={x} className="warn">
                  {x}
                </span>
              ))}
            {notes.some((x) => OLD.test(x)) && (
              // Half of it may not be true on this day. Worth knowing, not worth reading first at four in the morning.
              <details className="more">
                <summary>What I noted for {prettyDate(leaves(w.o, wrote(leg)))}</summary>
                {notes
                  .filter((x) => OLD.test(x))
                  .map((x) => (
                    <p key={x}>{x.replace(OLD, '')}</p>
                  ))}
              </details>
            )}
            {w.o.book.url && !w.held && w.o.book.rule !== 'on-the-spot' && w.leaves !== null && (
              <a className="btn seller" href={w.o.book.url} target="_blank" rel="noreferrer">
                Book it: {siteOf(w.o.book.url)}
              </a>
            )}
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

/** He is in the town where he changes, and the second train is gone. Only what leaves from there, or what he types in. */
export function Second({ m, onTaken }: { m: Moment; onTaken?: () => void }) {
  const t = useTrip()
  const checks = useChecks()
  const c = m.change
  if (!m.leg || !m.option || !c) return null
  const leg = m.leg
  const goal = landing(leg, m.option).name
  const off = leaves(m.option, m.date)
  const take = async (on: SecondLeg) => {
    const ops = setSecond(t.ops, t.plan, leg.id, on)
    if (!(await setOps(ops))) return
    // The ticket he had was for the one that is gone.
    if (checks.has(`do.${secondKey(m)}`)) await tickAll([`do.${secondKey(m)}`], false)
    const stuck = moments(t.pack, buildPlan(t.pack, ops)).find((x) => x.cannot && x.start > t.now && x.start < t.now + 3 * 86_400_000)
    toast(
      stuck?.leg
        ? `Changed. ${goal} at ${on.arr}. Now ${stuck.leg.from} to ${stuck.leg.to} needs a new way too.`
        : `Changed. ${goal} at ${on.arr}. ${lossSay(lossOf(t.pack, t.ops, ops, t.now)) || 'The rest of the plan holds.'}`,
    )
    onTaken?.()
  }
  const list = secondWays(t.pack, m, Math.max(t.now, c.at))
  return (
    <>
      <h3>What still goes from {c.spot.name}</h3>
      {list.map((w) => (
        <div key={`${w.depDay}.${w.dep}`} className="option">
          <b>{w.name}</b>
          <span>
            Leaves {istTime(w.leaves)}
            {istDate(w.leaves) !== t.today && <b> on {prettyDate(istDate(w.leaves))}</b>}
            {w.from && ` from ${w.from}`}. There at {istTime(w.arrives)}
            {istDate(w.arrives) !== istDate(w.leaves) && ` on ${prettyDate(istDate(w.arrives))}`}
          </span>
          {w.note && <span className="warn">{w.note}</span>}
          <button
            type="button"
            className="btn"
            onClick={() => take({ name: w.name, from: w.from, dep: w.dep, depDay: w.depDay, arr: w.arr, arrDay: w.arrDay })}
          >
            Take this
          </button>
        </div>
      ))}
      <p>
        {list.length ? 'Or ask' : 'Ask'} at the counter for the next one to {goal}, then type it in here. The plan counts with it.
      </p>
      <form
        className="bed-form"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const [dep, arr] = [String(f.get('dep')), String(f.get('arr'))]
          // An hour that has passed today means tomorrow.
          const from = Math.max(t.now, c.at)
          const day = istToMs(istDate(from), dep) < from ? addDays(istDate(from), 1) : istDate(from)
          const depDay = daysBetween(off, day)
          take({ name: 'What you typed in', dep, depDay, arr, arrDay: depDay + (arr < dep ? 1 : 0) })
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
    // After the change it is the second train that is late.
    const second = m.change?.leaves && !m.change.gone && t.now >= m.change.leaves
    const ops = setDelay(t.ops, m.leg.id, mins, second ? 'second' : from)
    if (!(await setOps(ops))) return
    const line = moments(t.pack, buildPlan(t.pack, ops))
    const me = line.find((x) => x.leg?.id === m.leg?.id)
    const next = me && line.find((x) => x.leg && x.start > m.start && x.leg.id !== m.leg?.id)
    const quick = me && from === 'start' && sooner(t.pack, ops, me, t.now)
    if (quick)
      toast(
        `${plainName(quick.o)}${quick.leaves ? ` leaves at ${istTime(quick.leaves)} and` : ''} is there sooner. Look at it on the first page.`,
      )
    else if (next?.cannot?.why === 'dark') toast(`Too late in the day to start for ${next.leg?.to}. Here is what to do.`)
    else if (next?.cannot) toast('Then the next one is gone. Here is what still goes.')
    else if (next && me)
      toast(
        spare(me, next) < 50 * 60_000
          ? `Tight. Only ${duration(next.start - me.end)} before the next one leaves. Look at the other ways too.`
          : `Still fine. You have ${duration(next.start - me.end)} before the next one leaves.`,
      )
    else toast('Changed.')
    onClose()
  }
  return (
    <fieldset className="late" aria-label="How late is it?">
      {HOW_LATE.map(([mins, say]) => (
        <button key={mins} type="button" aria-pressed={(m.delay ?? m.change?.late ?? 0) === mins} onClick={() => set(mins)}>
          {say}
        </button>
      ))}
    </fieldset>
  )
}

/** Something went wrong. First: which train, and what happened to it. Then only what is still possible. */
export function Broke({
  onClose,
  onDay,
  still,
  said,
}: {
  onClose: () => void
  onDay: (why: Why, missed?: string) => void
  /** He has just said that he still sits in it. */
  still?: boolean
  /** What he has said elsewhere, so he need not say it again. */
  said?: 'missed' | 'late' | undefined
}) {
  const t = useTrip()
  const last = useLast()
  const { gone, next } = legsInHand(t.line, t.now, t.done)
  // What leaves first comes first. A ride that broke further on has its own place on the first page.
  const { stuck } = t.focus
  const ahead = stuck && next && next.n < stuck.n ? next : (stuck ?? next)
  const [which, setWhich] = useState<'gone' | 'ahead'>(
    // On paper it is in. As long as he has not said so, he may still sit in it.
    gone &&
      (still || (said && t.now < gone.end + 3 * 3_600_000) || t.now < Math.max(gone.end, inBy(gone)) || !ahead || t.done.has(gone.key))
      ? 'gone'
      : 'ahead',
  )
  const [what, setWhat] = useState<'missed' | 'late' | null>(still ? 'late' : (said ?? null))
  const m = which === 'gone' ? gone : ahead
  const name = (x: Moment) => (x.option?.number ? x.option.number : (x.option?.name ?? 'it'))
  const here = m && { option: t.plan.options[m.leg?.id ?? ''] ?? 0, later: 0 }
  // Past the place where he changes, "it" is the second train. He may still say that he never got on the first.
  const [never, setNever] = useState(false)
  const change = which === 'gone' && !never && m?.change && t.now >= m.change.at ? m.change : null
  // A flight does not come a day late. Whoever says so after it has left was not on it.
  const flown = m?.option?.mode === 'flight' && !(m && t.done.has(m.key))
  const lost = change || (which === 'gone' && what !== 'missed' && !flown) ? undefined : m?.leg?.id
  // The same words mean two things while a train is under way: he sits in it, or it left without him. The plan needs to know which.
  const unclear = which === 'gone' && what === null && !flown && !change && Boolean(m && t.now < m.end && !t.done.has(m.key))
  const [ask, setAsk] = useState(false)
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
          {change
            ? `${change.spot.name} to ${m.option ? landing(m.leg, m.option).name : m.leg.to}${change.leaves ? `, the ${istTime(change.leaves)}` : ''}`
            : `${m.leg.from} to ${m.leg.to}, ${name(m)}, ${m.guess ? 'its time is not known yet' : `${which === 'gone' ? 'left' : 'leaves'} ${istTime(m.start)}`}`}
        </p>
      )}
      {which === 'gone' && m && what === null && (
        <>
          <button type="button" className="btn wide main tall" onClick={() => setWhat('missed')}>
            I missed it, or it did not go
          </button>
          <button type="button" className="btn wide tall" onClick={() => setWhat('late')}>
            I am on it, and it is late
          </button>
          {change && (
            <button type="button" className="btn wide" onClick={() => setNever(true)}>
              I never got on the {istTime(m.start)} from {m.option?.from.name}
            </button>
          )}
        </>
      )}
      {m && what === 'late' && which === 'gone' && (
        <>
          <h3>How late is it now?</h3>
          <Late m={m} from="way" onClose={onClose} />
        </>
      )}
      {m && change && what === 'missed' && <Second m={m} onTaken={onClose} />}
      {m?.leg && !change && (which === 'ahead' || what === 'missed') && (
        <>
          {which === 'ahead' && !m.cannot && !m.guess && m.option?.dep && (
            <button
              type="button"
              className="btn wide tall"
              onClick={async () => {
                if (!(await setOps(setCalled(t.ops, t.plan, m)))) return
                toast('The plan knows it now. Choose another way.', () => undoOps())
                onClose()
              }}
            >
              They cancelled it
            </button>
          )}
          <h3>{which === 'gone' ? 'What still goes' : 'Other ways there'}</h3>
          <Ways m={m} after={Math.max(t.now, m.cannot ? m.cannot.arrives + 30 * 60_000 : 0)} not={here} onTaken={onClose} />
          {/* It was written for the first choice. Whoever goes another way must not be sent back to that train. */}
          {m.option === m.leg.primary && (
            <>
              <Written text={m.leg.ifItBreaks} by={daysBetween(wrote(m.leg), m.date)} />
              <p className="howto">
                <b>What I noted before you left:</b> {m.leg.ifItBreaks}
              </p>
            </>
          )}
          {which === 'ahead' && !m.cannot && (
            <>
              <h3>It is only late</h3>
              <Late m={m} from="start" onClose={onClose} />
            </>
          )}
        </>
      )}
      <h3>If today is gone</h3>
      {ask && unclear && m ? (
        <>
          <p className="lead">Are you on the {istTime(m.start)}?</p>
          <button type="button" className="btn wide" onClick={() => onDay('late', m.leg?.id)}>
            No, it left without me
          </button>
          <button type="button" className="btn wide" onClick={() => onDay('late')}>
            Yes, I sit in it
          </button>
        </>
      ) : (
        <button type="button" className="btn wide" onClick={() => (unclear ? setAsk(true) : onDay('late', lost))}>
          I will reach a day late
        </button>
      )}
      <button type="button" className="btn wide" onClick={() => onDay('rest', what === 'missed' ? lost : undefined)}>
        I need a day of rest
      </button>
      <button type="button" className="btn wide" onClick={() => onDay('ill', what === 'missed' ? lost : undefined)}>
        I am ill
      </button>
      {last !== null && (
        <button
          type="button"
          className="btn wide"
          onClick={async () => {
            await takeLast(t)
            onClose()
          }}
        >
          Take back my last change
          {last && <small>{last}</small>}
        </button>
      )}
      <a {...link('/change')} className="btn wide">
        Change the whole plan
      </a>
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
  const checks = useChecks()
  const { riding } = whereAt(t.line, t.now, t.done)
  const last = riding && throughTo(riding)
  const off = riding?.change && riding.change.at > t.now ? riding.change : null
  const home = t.line.find((m) => m.leg && m.start > t.now && !t.done.has(m.key))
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
        // Staying in bed today comes first, also if a train goes tomorrow.
        .sort((a, b) => Number(Boolean(a.soon) && a.id !== 'stay') - Number(Boolean(b.soon) && b.id !== 'stay')),
    [t.pack, t.ops, days, why, t.today, missed],
  )
  return (
    <main className="page">
      <Top title={LINE[why]} up="/go" />
      {why === 'ill' && (
        <section className="block">
          <h3>First you, then the plan</h3>
          <ol className="steps">
            {riding && last ? (
              <>
                <li>
                  Stay where you are and lie down. You get down at {off ? off.spot.name : goalOf(last)}, about{' '}
                  {istTime(off ? off.at : inBy(last))}. Take a room near it, and no other ride today.
                </li>
                {riding.option?.mode === 'train' && (
                  <li>
                    Tell the ticket examiner. For a doctor on the train call <a href="tel:139">139</a> and press 1.
                  </li>
                )}
              </>
            ) : (
              <li>Sit or lie down. Keep this room or take one now: you do not travel today.</li>
            )}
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
      {list.length === 0 && !home && <p className="lead">There is nothing left to move. You are at the end of the road.</p>}
      {list.length === 0 && home?.leg && (
        <section className="block">
          <h2>Only the way home is left. It can wait.</h2>
          <p>
            Keep your room, or take one near here. If you hold a ticket for {plainName(home.option ?? home.leg.primary)}, change or cancel
            it before it leaves.
          </p>
          <Ways
            key={days}
            m={home}
            after={istToMs(addDays(t.today, days), '06:00')}
            onTaken={async () => {
              // Ill or tired, he stays in bed. The sights of today are off.
              if (why !== 'late')
                await tickAll(
                  t.line.flatMap((m) =>
                    !m.leg && m.item.kind !== 'sleep' && m.start > t.now - 3 * 3600_000 && istDate(m.start) === t.today
                      ? [`do.${m.key}`]
                      : [],
                  ),
                )
              go('/go', true)
            }}
          />
        </section>
      )}
      {list.slice(0, more ? list.length : 3).map((r, i) => (
        <article key={r.id} className={i === 0 ? 'block repair best' : 'block repair'}>
          {i === 0 && !r.soon && !r.late && <p className="kicker">What I would do</p>}
          <h2>{r.title}</h2>
          {r.late && <p className="warn">{r.late}</p>}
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
          {r.loses.length > 0 && <p className="warn">{r.loses.map((s) => STATES[s].name).join(', ')} would not count any more.</p>}
          {Boolean(r.misses?.length) && <p className="warn">{lossSay({ short: [], misses: r.misses ?? [] })}</p>}
          {r.problems.length > 0 && (
            <details>
              <summary>What needs fixing</summary>
              <ul>
                {r.problems.map((p) => (
                  <li key={p.text + p.date}>
                    {p.text}
                    {p.fix && (p.fix.look ? ` ${p.fix.label}: look up if it goes, and when.` : ` ${p.fix.label} does.`)}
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
              const gone = missed && t.line.find((m) => m.leg?.id === missed.id)
              if (gone) await forget(gone, checks)
              // Ill, he stays in bed. The sights and the packed lunch of today are off.
              const rides = moments(t.pack, r.plan)
              if (why === 'ill' && !rides.some((m) => m.leg && !m.cannot && m.end > t.now && istDate(m.start) === t.today))
                await tickAll(
                  rides.flatMap((m) =>
                    !m.leg && m.item.kind !== 'sleep' && m.start > t.now - 3 * 3600_000 && istDate(m.start) === t.today
                      ? [`do.${m.key}`]
                      : [],
                  ),
                )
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
        {missed && `You have not travelled ${missed.from} to ${missed.to} yet. Each choice above has counted that in. `}
        Nothing is booked or cancelled for you.
      </p>
    </main>
  )
}
