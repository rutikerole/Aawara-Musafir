import { useEffect, useMemo, useRef, useState } from 'react'
import { AskLine } from '../ask/AskLine'
import { STATES } from '../atlas/states'
import { MyBed } from '../companion/Now'
import { useTrip } from '../companion/store'
import { BAG } from '../core/bag'
import { addDays, daysBetween, prettyDate } from '../core/clock'
import { whyNot } from '../core/db'
import { inr } from '../core/money'
import { type By, type JourneyRow, shelf } from '../core/shelf'
import type { StateCode } from '../core/types'
import { Sheet, Top, toast } from '../ui/kit'
import { go } from '../ui/router'
import { hop, hopWords } from './atlas'
import { Board, type Moved } from './Board'
import { type Desk, type Look, useOwnDesk } from './desk'
import { take, waits } from './handoff'
import { putDown, useJourneys } from './journeys'
import { TownSheet } from './parts'
import type { PastRow } from './past'
import { rideOf } from './plan'
import { type Change, type Halt, type Knot, spanOf, type Thread, wayKey } from './route'
import { talk } from './talk'
import { useTripDesk } from './tripdesk'
import './journey.css'
import './change.css'

export default function ChangeView() {
  return BAG ? <Own /> : <TripTable />
}
function Own() {
  const all = useJourneys()
  const j = all?.find((x) => x.id === BAG)
  if (!j) return <main className="page" aria-busy="true" />
  return <OwnTable j={j} />
}
function TripTable() {
  const desk = useTripDesk()
  if (!desk.thread.halts.length) return <main className="page" aria-busy="true" />
  return <Table desk={desk} />
}
function OwnTable({ j }: { j: JourneyRow }) {
  const desk = useOwnDesk(j)
  return <Table desk={desk} />
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
/** "6 to 8 Feb", or "30 Jan to 2 Feb". */
export function spanSay(a: string, b: string): string {
  const [x, y] = [prettyDate(a).replace(/^\w+,? /, ''), prettyDate(b).replace(/^\w+,? /, '')]
  if (a === b) return prettyDate(a)
  const [, m1] = x.split(' ')
  const [d2, m2] = y.split(' ')
  return m1 === m2 ? `${x.split(' ')[0]} to ${d2} ${m2}` : `${x} to ${y}`
}
const BYS: [By, string][] = [
  ['train', 'Train'],
  ['bus', 'Bus'],
  ['flight', 'Flight'],
  ['car', 'Car'],
  ['bike', 'Motorbike'],
]
const WAY: Record<By, string> = { train: 'by train', bus: 'by bus', flight: 'by air', car: 'by car', bike: 'by motorbike' }

/** A day longer than before: where a day can be given back. The first place that has one to spare, and where it really helps. */
export function spare(look: Look, without: (h: Halt) => Look): Halt | undefined {
  if (daysBetween(look.moves.end.was, look.moves.end.now) <= 0) return undefined
  // Where he has just asked for more, he wants to stay.
  const longer = look.moves.places.filter((p) => p.now && (!p.was || daysBetween(...p.now) > daysBetween(...p.was)))
  const more = new Set([...look.laid.gave, ...longer].map((g) => g.town))
  return look.laid.halts
    .filter((h) => h.when === 'next' && !h.home && spanOf(h) > h.min && !more.has(h.town))
    .slice(0, 6)
    .find((h) => {
      const l = without(h)
      return !l.laid.cannot && l.moves.end.now < look.moves.end.now && l.laid.broken.length <= look.laid.broken.length
    })
}
/** All that a change does to the plan, as one word. Two that read the same are the same plan. */
const sign = (halts: Halt[], rides: Record<string, By>, look?: Look | null) =>
  JSON.stringify([
    halts.map((h) => [h.key, h.arr, h.dep]),
    Object.entries(rides).sort(),
    look?.laid.broken.map((b) => b.knot.id) ?? [],
    Object.entries(look?.other ?? {}).sort(),
  ])
/** The way he had planned to this place, in words, as long as it is still that way. */
function planned(t: Thread, all: Halt[], rides: Record<string, By>, h: Halt): string | undefined {
  const prev = all[all.indexOf(h) - 1]
  const i = t.halts.findIndex((x) => x.key === h.key)
  const was = t.halts[i - 1]?.key
  const k = wayKey(t, h)
  return i >= 0 && (prev?.also?.at(-1) ?? prev?.key) === was && rides[k] === t.rides[k] ? t.says?.[h.key]?.words : undefined
}
/** One hotel and its nights: what Today shows, on its days in the plan. */
interface Stays {
  /** The day of the trip its first night belongs to. */
  day: number
  name: string
  nights: string[]
}
/** A hotel that holds its nights in the big trip, in words. */
const bedSay = (k: Knot) => `${k.say}: ${spanSay(k.date, k.until ?? k.date)}`
/** What he has saved for the nights in this place. On the day he goes on he sleeps in the next one. */
function staysAt(
  h: Halt,
  all: Halt[],
  beds: ReadonlyMap<number, { name: string }>,
  start: string,
  sleeps: (day: number) => string | undefined,
): Stays[] {
  const out: Stays[] = []
  for (const [day, bed] of [...beds].sort((a, b) => a[0] - b[0])) {
    const date = addDays(start, day - 1)
    if (haltOn(all, date, sleeps(day))?.key !== h.key) continue
    const last = out.at(-1)
    if (last?.name === bed.name) last.nights.push(date)
    else out.push({ day, name: bed.name, nights: [date] })
  }
  return out
}
/** The place of a day. `sleep`: he rides on that day, and sleeps where he comes to. */
const haltOn = (all: Halt[], date: string, sleep?: string) =>
  (sleep && all.find((h) => h.town === sleep && !h.home && h.arr > date)) || all.findLast((h) => h.arr <= date && date <= h.dep)
const nightsSay = (s: Stays) => s.nights.map(prettyDate).join(', ')
/** He gets there in the small hours. Then the night before that day is slept here too, as the paper card says it. */
const late = (h: Halt) =>
  h.came !== undefined && h.came <= 180
    ? `You get there at ${String(Math.floor(h.came / 60)).padStart(2, '0')}:${String(h.came % 60).padStart(2, '0')}, in the night after ${prettyDate(addDays(h.arr, -1))}`
    : ''
/** So many places are on the screen at first. The rest comes with a tap. */
const FEW = 8

/** Two taps on the same plus are one change of two days. */
function join(list: Change[], c: Change): Change[] {
  const last = list.at(-1)
  if (last?.do === 'stay' && c.do === 'stay' && last.place === c.place && !last.why && !c.why) {
    const by = last.by + c.by
    return by ? [...list.slice(0, -1), { ...last, by }] : list.slice(0, -1)
  }
  if ((last?.do === 'end' || last?.do === 'start') && c.do === last.do && last.by && c.by) {
    const by = last.by + c.by
    return by ? [...list.slice(0, -1), { ...last, by }] : list.slice(0, -1)
  }
  return [...list, c]
}

const HALF = `aawara-half${BAG ? `-${BAG}` : ''}`
interface Half {
  /** The plan it was made for. For another one it is worth nothing. */
  mark: string
  draft: Change[]
  released: string[]
}
function readHalf(mark: string): Half | null {
  try {
    const h = JSON.parse(localStorage.getItem(HALF) ?? 'null') as Half | null
    return h && h.mark === mark && Array.isArray(h.draft) && h.draft.length ? h : null
  } catch {
    return null
  }
}
function keepHalf(h: Half | null) {
  try {
    if (h) localStorage.setItem(HALF, JSON.stringify(h))
    else localStorage.removeItem(HALF)
  } catch {
    // Without this memory it works as before: what is not saved is gone.
  }
}

export function Table({ desk }: { desk: Desk }) {
  const [tapped, tap] = useState<string | null>(null)
  const [adding, add] = useState<{ after?: string } | null>(null)
  const [swapping, swap] = useState<string | null>(null)
  /** He chooses another town for the end. */
  const [ending, setEnding] = useState(false)
  const [asking, ask] = useState(false)
  const [older, showOlder] = useState(false)
  const [whole, showWhole] = useState(false)
  const [busy, setBusy] = useState(false)
  const now = useRef(desk)
  now.current = desk
  const t = desk.thread
  // The plan under his hands has changed, for example in another window. What was half done then belongs to nothing.
  const mark = t.halts.map((h) => `${h.key}${h.town}${h.arr}${h.dep}`).join()
  const was = useRef(mark)
  // A change half done is still there when he comes back, after a call, a closed app or a wrong tap.
  // But what he asks for on another page begins anew: "one more day", tapped there twice, is still one day.
  const [half] = useState(() => (waits() ? null : readHalf(mark)))
  const [draft, setDraft] = useState<Change[]>(half?.draft ?? [])
  const [released, setReleased] = useState<ReadonlySet<string>>(new Set(half?.released))
  const [again, sayAgain] = useState(Boolean(half))
  useEffect(() => {
    keepHalf(draft.length ? { mark, draft, released: [...released] } : null)
    if (!draft.length) sayAgain(false)
  }, [draft, released, mark])
  useEffect(() => {
    if (was.current === mark) return
    was.current = mark
    setDraft([])
    setReleased(new Set())
    tap(null)
  }, [mark])

  const look = useMemo((): Look | null => (draft.length ? desk.look(draft, released) : null), [desk, draft, released])
  const halts = look && !look.laid.cannot ? look.laid.halts : t.halts
  const rides = look?.laid.rides ?? t.rides
  const tied = useMemo(() => {
    const out = new Set<string>()
    const broken = new Set(look?.laid.broken.map((b) => b.knot.id))
    for (const k of t.knots) if (k.to && !released.has(k.id) && !broken.has(k.id)) out.add(k.to)
    return out
  }, [t.knots, released, look])
  /** Hotels in this place. A room is no ticket, so the ride there is not called booked because of it. */
  const rooms = (h: Halt) => (BAG ? [] : t.knots.filter((k) => !k.to && !released.has(k.id) && [h.key, ...(h.also ?? [])].includes(k.from)))

  const queue = useMemo(() => {
    const wait = new Set(desk.booked.filter((b) => b.wait).map((b) => b.id))
    return new Set(t.knots.filter((k) => wait.has(k.id)).map((k) => k.to ?? k.from))
  }, [t.knots, desk.booked])

  /** Why nothing happened. It stays until he says something else, because a word that passes by is a word not read. */
  const [no, sayNo] = useState('')
  /** A new budget he has named. It is written down only with his tap. */
  const [sum, setSum] = useState(0)
  const apply = (c: Change | Change[]) => {
    const list = Array.isArray(c) ? c : [c]
    const next = list.reduce(join, draft)
    sayNo('')
    if (!next.length) return setDraft([])
    const l = desk.look(next, released)
    if (l.laid.cannot) return sayNo(l.laid.cannot)
    const still =
      !l.moves.places.length &&
      !l.moves.rides.length &&
      !l.laid.broken.length &&
      !l.told.length &&
      !l.rides?.length &&
      l.moves.end.was === l.moves.end.now &&
      JSON.stringify(l.laid.halts.map((h) => h.key)) === JSON.stringify(t.halts.map((h) => h.key))
    if (still && !draft.length && list[0]?.do === 'leave')
      return sayNo(
        'You leave today already, so nothing would change. For an earlier ride, tap "It broke" on the first page, then "The next one".',
      )
    const mine = sign(l.laid.halts, l.laid.rides, l)
    // Back at the plan he has: then there is nothing to save either.
    if (draft.length && mine === sign(t.halts, t.rides)) return setDraft([])
    if (mine === (look && !look.laid.cannot ? sign(look.laid.halts, look.laid.rides, look) : sign(t.halts, t.rides)))
      return sayNo(`${l.laid.say}: that changes nothing in your plan. ${l.told[0] ?? ''}`.trim())
    navigator.vibrate?.(9)
    setDraft(next)
  }
  // Said elsewhere, looked at here.
  const first = useRef(apply)
  useEffect(() => {
    const c = take()
    if (c.length) first.current(c)
  }, [])
  const { beds, pack } = useTrip()
  const sleeps = (day: number) => pack.days[day - 1]?.sleep
  const stays = (h: Halt) => (BAG ? staysAt(h, t.halts, beds, t.start, sleeps) : [])
  const sleepsOn = useRef(sleeps)
  sleepsOn.current = sleeps
  // "Open that day", said on another page: the place he is in on that day, and its bed.
  const [asked, setAsked] = useState(() => (BAG ? Number(new URLSearchParams(location.search).get('day')) : 0))
  useEffect(() => {
    const h = asked ? haltOn(now.current.thread.halts, addDays(now.current.thread.start, asked - 1), sleepsOn.current(asked)) : undefined
    if (h && !h.home) tap(h.key)
  }, [asked])

  const undo = async () => {
    const last = now.current.past.find((r) => !r.undone)
    if (!last) return toast('There is nothing to undo.')
    await put(last)
  }
  const put = async (r: PastRow) => {
    try {
      await now.current.back(r)
      toast('The plan is as it was.')
      showOlder(false)
    } catch (e) {
      toast(whyNot(e), undefined, true)
    }
  }
  const save = async () => {
    if (!look) return
    setBusy(true)
    try {
      const say = look.laid.say
      await look.save(say)
      ask(false)
      setDraft([])
      setReleased(new Set())
      toast(`Saved. ${say}.`, undo)
      window.scrollTo({ top: 0 })
    } catch (e) {
      toast(whyNot(e), undefined, true)
    }
    setBusy(false)
  }
  const said = (text: string) => {
    const free = halts.filter((h) => !h.home)
    const s = talk(text, {
      today: t.today,
      towns: free.map((h) => h.town),
      from: t.from?.town ?? '',
      here: (halts.find((h) => h.when === 'here') ?? halts.find((h) => h.when === 'next'))?.town ?? '',
    })
    if (s.change[0]?.do === 'undo') return draft.length ? setDraft(draft.slice(0, -1)) : void undo()
    if (s.change.length) return apply(s.change)
    if (s.ask?.kind === 'budget') {
      if (!BAG || !s.ask.amount) return go('/money')
      return setSum(s.ask.amount)
    }
    go(`/ask?q=${encodeURIComponent(text)}`)
  }
  const on: Moved = {
    onTap: (h) => tap(h.key),
    onSwap: (h, town) => apply({ do: 'swap', place: `#${h.key}`, with: town }),
    onTrade: (a, b) => apply({ do: 'trade', a: `#${a.key}`, b: `#${b.key}` }),
    onRemove: (h) => apply({ do: 'remove', place: `#${h.key}` }),
    onAdd: (town, after, before) =>
      apply({ do: 'add', place: town, ...(after && after.when !== 'past' ? { after: `#${after.key}` } : { before: `#${before.key}` }) }),
  }
  const past = halts.filter((h) => h.when === 'past')
  const open = halts.filter((h) => h.when !== 'past')
  const places = open.filter((h) => !h.home)
  const end = halts.at(-1)
  const atHome = halts.every((h) => h.when === 'next')
  const card = halts.find((h) => h.key === tapped)
  /** On a long road he looks at the next stretch first. */
  const near = open.length > 9 ? open.slice(0, 5).map((h) => h.key) : undefined
  const breaks = look?.laid.broken.length ?? 0
  const back = useMemo(
    () => (asking && look ? spare(look, (h) => desk.look([...draft, { do: 'stay', by: -1, place: `#${h.key}` }], released)) : undefined),
    [asking, look, desk, draft, released],
  )
  return (
    <main className="page change">
      <Top
        title="Change the plan"
        up="/go"
        right={
          desk.past.length > 0 && (
            <button type="button" className="quiet" onClick={() => showOlder(true)}>
              History
            </button>
          )
        }
      />
      <AskLine label="Say what changes" hint="I am ill, one more day here" onSay={said} />
      {sum > 0 && (
        <section className="block">
          <p className="lead">Your budget for this journey: {inr(sum)}?</p>
          <p className="row">
            <button
              type="button"
              className="btn main"
              onClick={async () => {
                const was = (await shelf.journeys.get(BAG))?.budget
                const put = (budget: number | undefined) => shelf.journeys.update(BAG, { budget, updatedAt: Date.now() })
                try {
                  await putDown(() => put(sum))
                  toast(`Your budget is ${inr(sum)} now.`, () => void put(was))
                  setSum(0)
                } catch (e) {
                  toast(whyNot(e))
                }
              }}
            >
              Yes, write it down
            </button>
            <button type="button" className="quiet" onClick={() => setSum(0)}>
              No
            </button>
          </p>
        </section>
      )}
      {no && (
        <p className="block warn c-why" role="status">
          {no}{' '}
          <button type="button" className="quiet" onClick={() => sayNo('')}>
            Close
          </button>
        </p>
      )}
      {again && (
        <p className="block" role="status">
          Your change from before is still here. Nothing of it is saved yet.{' '}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setDraft([])
              setReleased(new Set())
            }}
          >
            Throw it away
          </button>
        </p>
      )}
      <Board thread={t} halts={halts} tied={tied} only={near} on={on} />
      <p className="b-hint">Pull a match to another town, or the thread to a new one.</p>
      {atHome && (
        <Edge
          label={t.from ? `Set off from ${t.from.town}` : 'First day'}
          date={look ? startOf(draft, t.start) : t.start}
          was={t.start}
          onStep={(by) => apply({ do: 'start', by })}
        />
      )}
      {past.length > 0 && (
        <details className="c-past">
          <summary>
            Behind you: {past.length} {past.length === 1 ? 'place' : 'places'}
          </summary>
          <p>{past.map((h) => h.town).join(', ')}</p>
        </details>
      )}
      <Slips
        halts={whole ? places : places.slice(0, FEW)}
        thread={t}
        all={halts}
        rides={rides}
        other={look?.other}
        tied={tied}
        queue={queue}
        first={past.length}
        stays={(h) => [...stays(h).map((s) => `${s.name}: ${nightsSay(s)}`), ...rooms(h).map(bedSay)]}
        onTap={(h) => tap(h.key)}
        onStep={(h, by) => apply({ do: 'stay', by, place: `#${h.key}` })}
        onMove={(h, before) =>
          apply(before ? { do: 'move', place: `#${h.key}`, before: `#${before.key}` } : { do: 'move', place: `#${h.key}`, to: 'end' })
        }
      />
      {!whole && places.length > FEW && (
        <button type="button" className="btn wide c-all" onClick={() => showWhole(true)}>
          All {places.length} places
        </button>
      )}
      <button type="button" className="btn wide c-add" onClick={() => add({})}>
        Add a place
      </button>
      {end && (
        <Edge
          label={end.home ? `Home to ${end.town}` : 'Last day'}
          date={end.dep}
          was={t.halts.at(-1)?.dep ?? end.dep}
          onTap={BAG ? () => (end.home ? tap(end.key) : setEnding(true)) : undefined}
          onStep={(by) => apply({ do: 'end', by })}
        />
      )}
      {look && !look.laid.cannot && (
        <div className="thumb c-bar">
          <p role="status">
            <b>{look.laid.say}</b>
            {breaks > 0 && (
              <span className="c-red">
                {breaks} {breaks === 1 ? 'booking breaks' : 'bookings break'}
              </span>
            )}
            {look.moves.lost.length > 0 && <span className="c-red">You lose {look.moves.lost.map((c) => STATES[c].name).join(', ')}</span>}
          </p>
          <div className="row">
            <button type="button" className="btn" onClick={() => setDraft(draft.slice(0, -1))}>
              Take back
            </button>
            <button type="button" className="btn main" onClick={() => ask(true)}>
              Look and save
            </button>
          </div>
        </div>
      )}

      {card && (
        <Card
          h={card}
          list={open.filter((h) => !h.home)}
          prev={halts[halts.indexOf(card) - 1]}
          ride={rides[wayKey(t, card)] ?? t.says?.[card.key]?.by ?? t.by}
          tied={t.knots.filter((k) => k.to === card.key && !released.has(k.id)).map((k) => k.say)}
          rooms={rooms(card).map(bedSay)}
          stays={stays(card)}
          day={asked}
          onClose={() => {
            tap(null)
            setAsked(0)
          }}
          onChange={apply}
          onSwap={() => {
            tap(null)
            if (card.home) setEnding(true)
            else swap(card.key)
          }}
          onAdd={() => {
            tap(null)
            add({ after: card.key })
          }}
        />
      )}
      {adding && (
        <TownSheet
          title="A new place"
          skip={places.map((h) => h.town)}
          near={(halts.find((h) => h.key === adding.after) ?? places[0])?.town}
          label={adding.after ? `After ${halts.find((h) => h.key === adding.after)?.town}` : 'Town or state'}
          onClose={() => add(null)}
          onPick={(town) => {
            add(null)
            apply({ do: 'add', place: town.name, ...(adding.after ? { after: `#${adding.after}` } : {}) })
          }}
        />
      )}
      {ending && (
        <TownSheet
          title="Where does it end?"
          label="Town or state"
          near={places.at(-1)?.town}
          skip={end?.home ? [end.town] : []}
          onClose={() => setEnding(false)}
          onPick={(town) => {
            setEnding(false)
            apply({ do: 'home', place: town.name })
          }}
        />
      )}
      {swapping && (
        <TownSheet
          title={`Instead of ${halts.find((h) => h.key === swapping)?.town}`}
          label="Town or state"
          near={halts.find((h) => h.key === swapping)?.town}
          skip={places.map((h) => h.town)}
          onClose={() => swap(null)}
          onPick={(town) => {
            swap(null)
            apply({ do: 'swap', place: `#${swapping}`, with: town.name })
          }}
        />
      )}
      {asking && look && (
        <Before
          look={look}
          back={back}
          booked={desk.booked}
          released={released}
          busy={busy}
          onClose={() => ask(false)}
          onSave={save}
          onChange={apply}
          onRelease={(id, go1) =>
            setReleased((s) => {
              const n = new Set(s)
              if (go1) n.add(id)
              else n.delete(id)
              return n
            })
          }
        />
      )}
      {older && (
        <Sheet title="History" onClose={() => showOlder(false)}>
          <ul className="c-history">
            {desk.past.map((r) => (
              <li key={r.id} className={r.undone ? 'undone' : ''}>
                <span>
                  <b>{r.say}</b>
                  <small>
                    {new Date(r.at).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                    {r.undone ? ', taken back' : ''}
                  </small>
                </span>
                {!r.undone && (
                  <button type="button" className="btn" onClick={() => put(r)}>
                    Before this
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="dim">
            "Before this" brings back the whole plan as it was at that moment. Your tickets, money and pages stay with you.
          </p>
        </Sheet>
      )}
    </main>
  )
}
const startOf = (draft: Change[], start: string) =>
  draft.reduce(
    (d, c) =>
      c.do === 'start' || c.do === 'shift'
        ? (('date' in c ? c.date : undefined) ?? new Date(Date.parse(d) + (c.by ?? 0) * 864e5).toISOString().slice(0, 10))
        : d,
    start,
  )

/** The first and the last day: the two ends of the thread. */
function Edge({
  label,
  date,
  was,
  onTap,
  onStep,
}: {
  label: string
  date: string
  was: string
  onTap?: (() => void) | undefined
  onStep: (by: number) => void
}) {
  const words = (
    <>
      <b>{label}</b>
      <small>
        {prettyDate(date)}
        {was !== date && <s>{prettyDate(was)}</s>}
        {onTap && <u>Another end</u>}
      </small>
    </>
  )
  return (
    <div className="c-edge">
      {onTap ? (
        <button type="button" className="c-end-in" onClick={onTap}>
          {words}
        </button>
      ) : (
        <span>{words}</span>
      )}
      <Step label={label} say="" onStep={onStep} />
    </div>
  )
}
function Step({ label, say, least, onStep }: { label: string; say: string; least?: boolean; onStep: (by: number) => void }) {
  return (
    <span className={say ? 'c-step' : 'c-step bare'}>
      <button type="button" aria-label={`${label}: one day less`} disabled={Boolean(least)} onClick={() => onStep(-1)}>
        −
      </button>
      {say && <output>{say}</output>}
      <button type="button" aria-label={`${label}: one day more`} onClick={() => onStep(1)}>
        +
      </button>
    </span>
  )
}

/** The places as slips of paper. The number is the handle: pull it up or down and the place moves. */
function Slips({
  halts,
  thread,
  all,
  rides,
  other,
  tied,
  queue,
  first,
  stays,
  onTap,
  onStep,
  onMove,
}: {
  halts: Halt[]
  thread: Desk['thread']
  all: Halt[]
  rides: Record<string, By>
  other?: Record<string, string>
  tied: ReadonlySet<string>
  queue: ReadonlySet<string>
  first: number
  stays: (h: Halt) => string[]
  onTap: (h: Halt) => void
  onStep: (h: Halt, by: number) => void
  onMove: (h: Halt, before: Halt | null) => void
}) {
  const ul = useRef<HTMLOListElement>(null)
  const [drag, set] = useState<{ i: number; dy: number; to: number; tops: number[]; hs: number[]; y: number } | null>(null)
  const free = halts.findIndex((h) => h.when === 'next')
  const down = (e: React.PointerEvent, i: number) => {
    if (e.button > 0 || halts[i]?.when !== 'next' || halts.length - free < 2) return
    const li = [...(ul.current?.children ?? [])] as HTMLElement[]
    e.currentTarget.setPointerCapture(e.pointerId)
    navigator.vibrate?.(14)
    set({ i, dy: 0, to: i, tops: li.map((x) => x.offsetTop), hs: li.map((x) => x.offsetHeight), y: e.clientY + window.scrollY })
  }
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    // Near the edge of the screen the page goes along.
    if (e.clientY > innerHeight - 110) window.scrollBy(0, 9)
    else if (e.clientY < 90) window.scrollBy(0, -9)
    const dy = e.clientY + window.scrollY - drag.y
    const mid = (drag.tops[drag.i] ?? 0) + dy + (drag.hs[drag.i] ?? 0) / 2
    let to = drag.i
    drag.tops.forEach((top, k) => {
      const m = top + (drag.hs[k] ?? 0) / 2
      if (k > drag.i && mid > m) to = Math.max(to, k)
      if (k < drag.i && mid < m) to = Math.min(to, k)
    })
    to = Math.max(to, Math.max(free, 0))
    if (to !== drag.to) navigator.vibrate?.(6)
    set({ ...drag, dy, to })
  }
  const up = (e: React.PointerEvent) => {
    if (!drag) return
    const { i, to } = drag
    set(null)
    if (e.type === 'pointercancel' || to === i) return
    const rest = halts.filter((_, k) => k !== i)
    onMove(halts[i] as Halt, rest[to] ?? null)
  }
  const shift = (k: number) => {
    if (!drag) return undefined
    if (k === drag.i) return { transform: `translateY(${drag.dy}px) rotate(-1deg)`, zIndex: 3 }
    const h = (drag.hs[drag.i] ?? 0) + 7
    if (k > drag.i && k <= drag.to) return { transform: `translateY(${-h}px)` }
    if (k < drag.i && k >= drag.to) return { transform: `translateY(${h}px)` }
    return undefined
  }
  return (
    <ol className="c-slips" ref={ul} data-drag={Boolean(drag) || undefined}>
      {halts.map((h, i) => {
        const prev = all[all.indexOf(h) - 1]
        const from = prev ?? thread.from
        const old = thread.halts.find((x) => x.key === h.key)
        const moved = old && (old.arr !== h.arr || old.dep !== h.dep)
        const by = rides[wayKey(thread, h)] ?? thread.says?.[h.key]?.by ?? (from ? rideOf({ by: thread.by }, from.town, h.town) : thread.by)
        const way = from && from.town !== h.town ? hop(from, h, by) : null
        return (
          <li
            key={h.key}
            data-key={h.key}
            className={`${h.when}${drag?.i === i ? ' held' : ''}${old ? '' : ' new'}`}
            style={{ ['--hot' as string]: STATES[h.code].inks.hot, ['--deep' as string]: STATES[h.code].inks.deep, ...shift(i) }}
          >
            <span
              className="c-no"
              aria-hidden="true"
              onPointerDown={(e) => down(e, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
            >
              {first + i + 1}
              {h.when === 'next' && <i />}
            </span>
            <button type="button" className="c-in" onClick={() => onTap(h)}>
              <b>{h.town}</b>
              <small>
                {h.when === 'here' && h.arr <= thread.today ? 'You are here, until ' : ''}
                {h.when === 'here' && h.arr <= thread.today ? prettyDate(h.dep) : spanSay(h.arr, h.dep)}
                {moved && old && <s>{spanSay(old.arr, old.dep)}</s>}
              </small>
              {h.when === 'next' && way && (
                <small className="c-way">
                  {other?.[h.key] ??
                    planned(thread, all, rides, h) ??
                    (way.own && way.km < 60
                      ? `By road. ${hopWords(way)}`
                      : `${by ? WAY[by] : 'by train or bus'}, ${hopWords(way, thread.ground)}`)}
                </small>
              )}
              {tied.has(h.key) && (
                <em>{queue.has(h.key) ? 'Waiting list. It stays, but the seat is not sure' : 'Booked, stays as it is'}</em>
              )}
              {h.when === 'next' && late(h) && <small>{late(h)}</small>}
              {stays(h).map((s) => (
                <em key={s}>{s}</em>
              ))}
              {!old && <em className="fresh">New</em>}
            </button>
            <Step
              label={h.town}
              say={days(spanOf(h) + 1)}
              least={spanOf(h) < 1 || (h.when === 'here' && daysBetween(h.arr, thread.today) >= spanOf(h))}
              onStep={(b) => onStep(h, b)}
            />
          </li>
        )
      })}
    </ol>
  )
}

function Card({
  h,
  list,
  prev,
  ride,
  tied,
  rooms,
  stays,
  day,
  onClose,
  onChange,
  onSwap,
  onAdd,
}: {
  h: Halt
  list: Halt[]
  prev: Halt | undefined
  ride: By | undefined
  tied: string[]
  rooms: string[]
  stays: Stays[]
  /** The day he came here for. */
  day: number
  onClose: () => void
  onChange: (c: Change) => void
  onSwap: () => void
  onAdd: () => void
}) {
  const place = `#${h.key}`
  const beds = (
    <>
      {stays.map((s) => (
        <section key={s.day} className="block">
          <h3>You sleep here on {nightsSay(s)}</h3>
          <MyBed day={s.day} />
        </section>
      ))}
      {day > 0 && !h.home && !stays.some((s) => day >= s.day && day < s.day + s.nights.length) && (
        <section className="block">
          <h3>Your bed on day {day}</h3>
          <MyBed day={day} />
        </section>
      )}
    </>
  )
  const i = list.indexOf(h)
  const [before, after] = [list[i - 1], list[i + 1]]
  const act = (c: Change) => {
    onClose()
    onChange(c)
  }
  if (h.when === 'past')
    return (
      <Sheet title={h.town} onClose={onClose}>
        <p className="lead">You were here {spanSay(h.arr, h.dep)}. That stays as it was.</p>
        {beds}
      </Sheet>
    )
  return (
    <Sheet title={h.home ? `Home to ${h.town}` : h.town} onClose={onClose}>
      <p className="lead">
        {h.home ? prettyDate(h.dep) : `${spanSay(h.arr, h.dep)}, ${days(spanOf(h) + 1)}`}
        {h.ut ? `. ${h.ut}` : h.home ? '' : `. ${STATES[h.code].name}`}
      </p>
      {tied.map((s) => (
        <p key={s} className="c-tied">
          Booked: {s}
        </p>
      ))}
      {rooms.map((s) => (
        <p key={s} className="c-tied">
          Your hotel: {s}
        </p>
      ))}
      {beds}
      <div className="j-choices">
        {h.home ? (
          <>
            <button type="button" onClick={() => act({ do: 'end', by: 1 })}>
              <b>Home a day later</b>
            </button>
            <button type="button" onClick={() => act({ do: 'end', by: -1 })}>
              <b>Home a day sooner</b>
            </button>
            {BAG && h.when === 'next' && (
              <button type="button" onClick={onSwap}>
                <b>It ends in another town</b>
                <span>Not in {h.town}</span>
              </button>
            )}
          </>
        ) : (
          <button type="button" onClick={() => act({ do: 'stay', by: 1, place, ...(h.when === 'here' ? { why: 'rest' as const } : {}) })}>
            <b>One more day</b>
            <span>{h.when === 'here' ? 'To rest, or because it is good here' : 'What comes after moves by a day'}</span>
          </button>
        )}
        {h.when === 'here' && (
          <>
            <button type="button" onClick={() => act({ do: 'leave' })}>
              <b>I leave today</b>
              {after && <span>On to {after.town}</span>}
            </button>
            <button type="button" onClick={() => act({ do: 'leave', when: 'tomorrow' })}>
              <b>I leave tomorrow</b>
            </button>
          </>
        )}
        {h.when === 'next' && !h.home && (
          <>
            <button type="button" onClick={onSwap}>
              <b>Another town instead</b>
            </button>
            {before?.when === 'next' && (
              <button type="button" onClick={() => act({ do: 'move', place, before: `#${before.key}` })}>
                <b>Before {before.town}</b>
              </button>
            )}
            {after && (
              <button type="button" onClick={() => act({ do: 'move', place, after: `#${after.key}` })}>
                <b>After {after.town}</b>
              </button>
            )}
          </>
        )}
        {!h.home && (
          <button type="button" onClick={onAdd}>
            <b>A new place after it</b>
          </button>
        )}
      </div>
      {h.when === 'next' && (
        <>
          <h3>{prev ? `From ${prev.town} to here` : 'The way here'}</h3>
          <div className="c-bys">
            {BYS.map(([b, n]) => (
              <button type="button" key={b} aria-pressed={ride === b} onClick={() => act({ do: 'ride', by: b, place })}>
                {n}
              </button>
            ))}
          </div>
        </>
      )}
      {h.when === 'next' && !h.home && (
        <button type="button" className="btn wide alarm" onClick={() => act({ do: 'remove', place })}>
          Leave it out
        </button>
      )}
    </Sheet>
  )
}

/** Everything the change does, before it is done. */
export function Before({
  look,
  back,
  booked,
  released,
  busy,
  onClose,
  onSave,
  onChange,
  onRelease,
}: {
  look: Look
  /** Where a day can be won back. */
  back: Halt | undefined
  booked: Desk['booked']
  released: ReadonlySet<string>
  busy: boolean
  onClose: () => void
  onSave: () => void
  onChange: (c: Change) => void
  onRelease: (id: string, go: boolean) => void
}) {
  const { laid, moves, check, told, rides = [] } = look
  const [all, showAll] = useState(false)
  const places = moves.places.filter((p) => p.now)
  const shown = all ? places : places.slice(0, 5)
  const [more, showMore] = useState(false)
  const looks = more ? check : check.slice(0, 6)
  const later = daysBetween(moves.end.was, moves.end.now)
  const mine = booked.filter((b) => released.has(b.id))
  return (
    <Sheet title="Before you save" onClose={onClose}>
      <p className="lead">{laid.say}.</p>
      <States title="You lose" list={moves.lost} bad />
      {laid.broken.length > 0 && (
        <section className="c-break">
          <h3>{laid.broken.length === 1 ? 'This booking breaks' : 'These bookings break'}</h3>
          {laid.broken.map(({ knot, why }) => (
            <div key={knot.id}>
              <p>
                <b>{knot.say}</b>
                {prettyDate(knot.on ?? knot.date)}. {why}
              </p>
              <button type="button" className="btn" onClick={() => onRelease(knot.id, true)}>
                Let it go
              </button>
            </div>
          ))}
        </section>
      )}
      {mine.length > 0 && (
        <section>
          <h3>You let go</h3>
          {mine.map((b) => (
            <div key={b.id} className="c-let">
              <p>
                <b>{b.title}</b>, {prettyDate(b.date)}
              </p>
              <button type="button" className="quiet" onClick={() => onRelease(b.id, false)}>
                Hold it again
              </button>
            </div>
          ))}
        </section>
      )}
      <States title="You gain" list={moves.gained} />
      <section>
        <h3>What moves</h3>
        {places.length === 0 && <p>No date changes.</p>}
        <ul className="c-moves">
          {shown.map((p) => (
            <li key={`${p.town}${p.was?.[0]}`}>
              <b>{p.town}</b>
              <span>
                {p.was ? <s>{spanSay(...p.was)}</s> : 'New,'} {p.now && spanSay(...p.now)}
              </span>
            </li>
          ))}
        </ul>
        {places.length > shown.length && (
          <button type="button" className="quiet" onClick={() => showAll(true)}>
            {places.length - shown.length} more
          </button>
        )}
        <p className="c-end">
          Your last day: <b>{prettyDate(moves.end.now)}</b>
          {later ? `, ${days(Math.abs(later))} ${later > 0 ? 'later' : 'sooner'}` : ', as before'}
        </p>
        {back && (
          <button type="button" className="c-back" onClick={() => onChange({ do: 'stay', by: -1, place: `#${back.key}` })}>
            <b>Win a day back</b>
            <span>
              One day less in {back.town}.{' '}
              {later === 1 ? 'What comes after it stays on its old date.' : 'What comes after it is a day sooner.'}
            </span>
          </button>
        )}
        {told.map((x) => (
          <p key={x}>{x}</p>
        ))}
        {rides.length > 0 && (
          <details className="c-rides">
            <summary>
              {rides.length === 1 ? 'One other ride' : `${rides.length} other rides`}, because yours {rides.length === 1 ? 'does' : 'do'}{' '}
              not fit that day
            </summary>
            <ul className="c-check">
              {rides.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {check.length > 0 && (
        <section>
          <h3>Look at this again</h3>
          <ul className="c-check">
            {looks.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {check.length > looks.length && (
            <button type="button" className="quiet" onClick={() => showMore(true)}>
              {check.length - looks.length} more
            </button>
          )}
        </section>
      )}
      <div className="c-save">
        <button type="button" className="btn wide main tall" disabled={busy || laid.broken.length > 0} onClick={onSave}>
          {laid.broken.length ? 'First decide about the booking' : busy ? 'Saving' : 'Save the new plan'}
        </button>
        <button type="button" className="btn wide" onClick={onClose}>
          Not yet
        </button>
      </div>
    </Sheet>
  )
}
function States({ title, list, bad }: { title: string; list: StateCode[]; bad?: boolean }) {
  if (!list.length) return null
  return (
    <section className={bad ? 'c-states bad' : 'c-states'}>
      <h3>
        {title} {list.length === 1 ? 'a state' : `${list.length} states`}
      </h3>
      <p>
        {list.map((c) => (
          <span key={c} style={{ background: STATES[c].inks.land, color: STATES[c].inks.key }}>
            <i lang={STATES[c].lang}>{STATES[c].own}</i>
            {STATES[c].name}
          </span>
        ))}
      </p>
    </section>
  )
}
