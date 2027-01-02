import { useEffect, useMemo, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import { useScene } from '../companion/stage'
import { addDays, daysBetween, dowOf, istDate, now, prettyDate } from '../core/clock'
import { newId, whyNot } from '../core/db'
import { type By, shelf } from '../core/shelf'
import type { StateCode } from '../core/types'
import { burn } from '../ui/burn'
import { Sheet, Top, toast } from '../ui/kit'
import { link, step } from '../ui/router'
import { Matchstick, Walker } from '../ui/Walker'
import { CODES, dishOf, gateOf, hop, km, REGIONS, sightsNear, TOWNS, type Town, townOf } from './atlas'
import { useDropped } from './drop'
import { putDown, useJourneys } from './journeys'
import { Before, BY, Real, RouteMap, TownSheet, Trains, Way } from './parts'
import {
  bestOrder,
  enough,
  honest,
  legsOf,
  onRoad,
  rideOf,
  type Stay,
  type Stop,
  spread,
  statesOf,
  totalDays,
  type Ways,
  wayLength,
  widen,
  write,
} from './plan'
import { type Found, NOTHING, type Reading, readPlan, readTries } from './read'
import './journey.css'

/** Everything he has said so far. It stays on the phone, so that a call in the middle of it costs him nothing. */
interface Draft {
  text: string
  from: string
  start: string
  list: { town: string; only: boolean; days: number; read?: string }[]
  notes: string[]
  by: By | ''
  ground?: boolean
  /** Rupees for all of it. 0: he has not said. */
  budget: number
  thrift: boolean
  back: boolean
  not: string[]
  end: string
}
const KEY = 'aw.new'
const EMPTY: Draft = { text: '', from: '', start: '', list: [], notes: [], by: '', budget: 0, thrift: false, back: false, not: [], end: '' }
const waysOf = (d: Pick<Draft, 'by' | 'back' | 'ground'>): Ways => ({ by: d.by || undefined, back: d.back, ground: d.ground })
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`
/** Which one it is, when he said "Nainital or Mussoorie". */
type Choice = { r: Reading; list: Found[] }
const load = (): Draft => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Draft | null
    return d && Array.isArray(d.list) ? { ...EMPTY, ...d, list: d.list.filter((s) => townOf(s.town)) } : EMPTY
  } catch {
    return EMPTY
  }
}
const today = () => istDate(now())
const place = () => {
  const n = Number(new URLSearchParams(location.search).get('s') ?? 1)
  return n === 3 || n === 4 ? n : 1
}

export default function NewJourney() {
  const [d, setD] = useState(load)
  const [at, setAt] = useState(place)
  const [busy, setBusy] = useState<{ done: number; say: string; seen: string[]; file: string } | null>(null)
  const [said, setSaid] = useState('')
  const [choice, setChoice] = useState<Choice | null>(null)
  const stopIt = useRef<AbortController | null>(null)
  const change = (p: Partial<Draft>) => setD((o) => ({ ...o, ...p }))
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(d))
    } catch {
      /* then he starts again from the first question */
    }
  }, [d])
  useEffect(() => {
    const f = () => setAt(place())
    addEventListener('popstate', f)
    return () => {
      removeEventListener('popstate', f)
      stopIt.current?.abort()
    }
  }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, for the page he came in by
  useEffect(() => {
    // Opened in the middle, for example after the phone had closed the page: the steps before it get their places on the way back.
    if (at === 1 || (history.state as { in?: boolean } | null)?.in) return
    step('/new', true)
    for (let n = 3; n <= at; n++) step(`/new?s=${n}`)
  }, [])
  const to = (n: number) => {
    step(`/new?s=${n}`)
    setAt(n)
    window.scrollTo(0, 0)
  }

  const list: Stay[] = useMemo(
    () =>
      d.list.flatMap((s) => {
        const town = townOf(s.town)
        return town ? [{ town, onlyState: s.only, days: s.days, ...(s.read ? { read: s.read } : {}) }] : []
      }),
    [d.list],
  )
  const setList = (l: Stay[]) =>
    change({ list: l.map((s) => ({ town: s.town.name, only: s.onlyState, days: s.days, ...(s.read ? { read: s.read } : {}) })) })
  const from = townOf(d.from) ?? null
  const start = d.start || today()
  const here = at === 1 && !busy ? undefined : list[0]?.town.code
  useScene(here || busy ? { ...(here ? { code: here } : {}), gone: busy ? busy.done : 0.5, walking: Boolean(busy) } : null)

  /** What was read becomes the list he looks over. */
  const take = (r: Reading & { tap?: boolean }, note?: string) => {
    setChoice(null)
    if (!r.stops.length && r.either.length) {
      setSaid('')
      setChoice({ r, list: r.either })
      return
    }
    if (!r.stops.length) {
      setSaid(
        r.from
          ? `I found only the start: ${r.from.name}. Where do you want to go from there?`
          : 'I found no town or state of India in it. Write the names, for example "Jaipur, Udaipur, Goa".',
      )
      return
    }
    setSaid('')
    // What he says now counts. A start from an older list is only kept when it was a tap on a picture.
    const off = r.from ?? (d.list.length && !r.tap ? null : from)
    const wish = r.tap
      ? { by: d.by, ground: Boolean(d.ground), budget: d.budget, thrift: d.thrift, back: d.back, not: d.not, end: d.end }
      : wishOf(r)
    const w = waysOf(wish)
    const first = r.start && r.start >= today() ? r.start : r.tap && d.start >= today() ? d.start : ''
    const no = new Set(wish.not)
    const road = onRoad(off, r.stops, w)
    let l = widen(spread(r.stops, r.days, road), no)
    // "Back by the 15th": it may be shorter than that, never longer.
    const room = wish.end ? daysBetween(first || today(), wish.end) + 1 : 0
    if (room > 0 && r.days === null && totalDays(l) + road > room) l = widen(spread(r.stops, room, road), no)
    change({
      ...wish,
      from: off?.name ?? '',
      start: first,
      notes: [
        ...(note ? [note] : []),
        ...r.notes,
        ...(r.start && r.start < today() ? [`The plan starts on ${prettyDate(r.start)}. That day is over, so I put today.`] : []),
      ],
      list: l.map((s) => ({ town: s.town.name, only: s.onlyState, days: s.days, ...(s.read ? { read: s.read } : {}) })),
    })
    to(3)
  }
  const pick = (codes: StateCode[], days?: number) => {
    const home = from ?? null
    const l = bestOrder(
      home,
      codes.map((c) => ({ town: gateOf(c), onlyState: true })),
    )
    // As many days as it needs to be a journey and no race. He can make it shorter.
    const need = enough(
      home,
      l.map((s) => ({ ...s, days: 1 })),
    )
    take({
      ...NOTHING,
      from: home,
      stops: l,
      days: days ?? Math.max(need, codes.length * 2 > 14 ? need : codes.length * 2),
      tap: true,
    })
  }
  const surprise = () => {
    // A town with much to see, and what lies around it: a journey he can really make in a week.
    const rich = TOWNS.filter((t) => !t.ut && sightsNear(t, 9).filter((s) => s.km <= 60).length >= 3)
    const first = rich[Math.floor(Math.random() * rich.length)] as Town
    const near = rich.filter((t) => t !== first && km(t, first) > 70).sort((a, b) => km(a, first) - km(b, first))
    const l = bestOrder(
      null,
      [first, ...near.slice(0, 3)].map((town) => ({ town, onlyState: false })),
    )
    take({
      ...NOTHING,
      from: from ?? null,
      stops: l,
      days: 7,
      tap: true,
      notes: ['Four places close together, one week. Take it, or ask again.'],
    })
  }
  const add = async (file: File | undefined) => {
    if (!file) return
    setSaid('')
    const c = new AbortController()
    stopIt.current = c
    setBusy({ done: 0.01, say: 'Opening it', seen: [], file: file.name })
    try {
      const { wordsOf } = await import('./files')
      const w = await wordsOf(
        file,
        (t) => {
          const seen = readPlan(t).stops.map((s) => (s.onlyState ? STATES[s.town.code].name : s.town.name))
          setBusy((b) => b && { ...b, seen: seen.length > b.seen.length ? seen : b.seen })
          return seen.length
        },
        (done, say) => setBusy((b) => b && { ...b, done: Math.max(b.done, done), say }),
        c.signal,
      )
      if (c.signal.aborted) return
      const r = readTries(w.tries)
      if (w.tries[0] && !w.picture && !d.text) change({ text: w.tries[0].slice(0, 6000) })
      if (!r.stops.length)
        setSaid(
          w.picture
            ? 'I could not read a place in this picture. Maps and small letters are hard for me. Write the places here instead, that takes a minute.'
            : 'I found no town or state of India in this file. Write the places here instead.',
        )
      else take(r, w.note ?? (w.picture ? 'I read this from a picture. Look at every line, and add what I missed.' : undefined))
    } catch (e) {
      if (c.signal.aborted) return
      const { CannotRead } = await import('./files')
      setSaid(e instanceof CannotRead ? e.message : 'This file could not be read. Write the places here instead.')
    } finally {
      if (stopIt.current === c) {
        stopIt.current = null
        setBusy(null)
      }
    }
  }
  const cancel = () => {
    stopIt.current?.abort()
    stopIt.current = null
    setBusy(null)
  }

  if (busy) return <Reads busy={busy} onStop={cancel} />
  if (at === 3 && list.length)
    return <Right list={list} setList={setList} from={from} start={start} d={d} change={change} onNext={() => to(4)} />
  if (at === 4 && list.length)
    return (
      <Plan
        list={list}
        from={from}
        start={start}
        d={d}
        onMade={() => {
          // Before the page goes: the next journey begins with an empty box.
          setD(EMPTY)
          try {
            localStorage.removeItem(KEY)
          } catch {
            /* nothing was kept then */
          }
        }}
      />
    )
  return (
    <Ask
      text={d.text}
      said={said}
      choice={choice}
      onChoose={(f) => choice && take({ ...choice.r, stops: f, either: [] })}
      again={list.length}
      onText={(text) => change({ text })}
      onRead={() => take(readPlan(d.text))}
      onFile={add}
      onPick={pick}
      onSurprise={surprise}
      onAgain={() => to(3)}
    />
  )
}

const wishOf = (r: Reading) => ({
  by: r.by ?? ('' as const),
  ground: Boolean(r.ground),
  budget: r.budget ?? 0,
  thrift: r.thrift,
  back: r.back,
  not: r.not.map((x) => x.name),
  end: r.end && r.end >= today() ? r.end : '',
})

/* ---------- 1. where ---------- */
function Ask(p: {
  text: string
  said: string
  choice: Choice | null
  onChoose: (f: Found[]) => void
  again: number
  onText: (t: string) => void
  onRead: () => void
  onFile: (f: File | undefined) => void
  onPick: (c: StateCode[], days?: number) => void
  onSurprise: () => void
  onAgain: () => void
}) {
  const box = useRef<HTMLInputElement>(null)
  const say = useRef<HTMLParagraphElement>(null)
  const gone = useDropped(useJourneys()).length
  useEffect(() => {
    if (p.said) say.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [p.said])
  return (
    <main
      className="page journey-new"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        p.onFile(e.dataTransfer.files[0])
      }}
    >
      <Top title="Where do you want to go?" up="/go" />
      <label className="j-ask">
        <span className="sr">Your journey in your own words</span>
        <textarea
          rows={3}
          value={p.text}
          placeholder="Pune to Goa by bus, then Hampi, 6 days, skip Bangalore"
          onChange={(e) => p.onText(e.target.value)}
          onPaste={(e) => {
            const f = e.clipboardData.files[0]
            if (!f) return
            e.preventDefault()
            p.onFile(f)
          }}
        />
      </label>
      {p.said && (
        <p className="warn" role="status" ref={say}>
          {p.said}
        </p>
      )}
      {p.choice && (
        <section className="j-which" aria-label="Which one?">
          <h2>Which one?</h2>
          {p.choice.list.map((f) => (
            <button
              type="button"
              key={f.town.name}
              onClick={() => p.onChoose([f])}
              style={{ '--p': `url(/prints/${f.town.code}-s.webp)` } as React.CSSProperties}
            >
              <b>{f.onlyState ? STATES[f.town.code].name : f.town.name}</b>
            </button>
          ))}
          <button type="button" className="btn wide" onClick={() => p.onChoose(p.choice?.list ?? [])}>
            Both
          </button>
        </section>
      )}
      <button type="button" className="j-add" onClick={() => box.current?.click()}>
        <svg viewBox="0 0 48 56" aria-hidden="true">
          <path className="a" d="M4 3h27l13 13v37H4z" />
          <path className="b" d="M31 3v13h13" />
          <path className="b" d="m10 44 9-13 7 9 5-6 8 10z" />
          <circle className="c" cx="17" cy="21" r="5" />
        </svg>
        <span>
          <b>Add my plan</b>
          Photo, PDF, Word or text. It stays on this phone.
        </span>
      </button>
      <input
        ref={box}
        type="file"
        hidden
        data-plan=""
        accept="image/*,application/pdf,.pdf,.txt,.csv,.md,.ics,.docx,text/plain,text/calendar"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          p.onFile(f)
        }}
      />
      {p.again > 0 && (
        <button type="button" className="btn wide" onClick={p.onAgain}>
          Go on with my last list: {p.again} {p.again === 1 ? 'place' : 'places'}
        </button>
      )}
      <h2 className="j-or">Or just pick one</h2>
      <ul className="j-regions">
        <li className="wide">
          <button type="button" onClick={() => p.onPick(CODES)} style={{ '--p': `url(/prints/RJ-s.webp)` } as React.CSSProperties}>
            <b>All 28 states</b>
          </button>
        </li>
        {REGIONS.map((r) => (
          <li key={r.name}>
            <button
              type="button"
              onClick={() => p.onPick(r.codes)}
              style={{ '--p': `url(/prints/${r.look}-s.webp)` } as React.CSSProperties}
            >
              <b>{r.name}</b>
            </button>
          </li>
        ))}
        <li>
          <button type="button" className="j-luck" onClick={p.onSurprise}>
            <b>Surprise me</b>
          </button>
        </li>
      </ul>
      {/* After the last journey was deleted he lands here, and nothing else on this page leads back to it. */}
      {gone > 0 && (
        <p className="row wrap foot">
          <a {...link('/j')} className="quiet">
            Deleted journeys: {gone}
          </a>
        </p>
      )}
      {p.text.trim().length > 1 && (
        <div className="thumb j-thumb">
          <button type="button" className="btn main" onClick={p.onRead}>
            Make my journey
          </button>
        </div>
      )}
    </main>
  )
}

/* ---------- 2. reading ---------- */
function Reads({ busy, onStop }: { busy: { done: number; say: string; seen: string[]; file: string }; onStop: () => void }) {
  return (
    <main className="page journey-new j-reads" aria-busy="true">
      <Top title="Reading your plan" />
      <div className="j-lamp">
        <Walker size={104} walking />
        <div>
          <Matchstick left={1 - busy.done} label={`${Math.round(busy.done * 100)} percent read`} />
          <p className="j-say" role="status">
            {busy.say}
          </p>
        </div>
      </div>
      <ul className="j-seen" aria-label="Found so far">
        {busy.seen.map((s, i) => (
          <li key={s} style={{ animationDelay: `${Math.min(i, 27) * 0.07}s` }}>
            {s}
          </li>
        ))}
      </ul>
      <p className="howto">
        <b>Your plan does not leave this phone.</b> It is read right here. The first time, the part that reads is fetched, about 5 MB. A
        photo takes up to half a minute.
      </p>
      <button type="button" className="btn wide" onClick={onStop}>
        Stop, I will write it
      </button>
    </main>
  )
}

/* ---------- 3. is this right ---------- */
const daysWord = (n: number) => (n === 0 ? 'same day' : n === 1 ? '1 day' : `${n} days`)
function Right({
  list,
  setList,
  from,
  start,
  d,
  change,
  onNext,
}: {
  list: Stay[]
  setList: (l: Stay[]) => void
  from: Town | null
  start: string
  d: Draft
  change: (p: Partial<Draft>) => void
  onNext: () => void
}) {
  const [open, setOpen] = useState<number | 'add' | 'from' | 'start' | 'days' | 'by' | 'money' | null>(null)
  const w = waysOf(d)
  const notes = d.notes
  const road = onRoad(from, list, w)
  const days = totalDays(list) + road
  const { by, back } = d
  const said = useMemo(() => honest(from, list, waysOf({ by, back })), [from, list, by, back])
  const need = useMemo(() => (said.length ? enough(from, list, waysOf({ by, back })) : 0), [said, from, list, by, back])
  const room = d.end ? daysBetween(start, d.end) + 1 : 0
  /** Shares the days out again over every place, after what the road takes. */
  const share = (n: number) =>
    setList(
      spread(
        list.map((s) => ({ town: s.town, onlyState: s.onlyState, ...(s.read ? { read: s.read } : {}) })),
        n,
        road,
      ),
    )
  const better = useMemo(() => {
    const l = bestOrder(from, list)
    const less = wayLength(from, list) - wayLength(from, l)
    return less > 80 ? { l, less: Math.round(less / 10) * 10 } : null
  }, [from, list])
  const states = new Set(list.filter((s) => !s.town.ut).map((s) => s.town.code)).size
  const sel = typeof open === 'number' ? list[open] : undefined
  const put = (i: number, s: Partial<Stay>) => setList(list.map((x, k) => (k === i ? { ...x, ...s } : x)))
  const move = (i: number, by: number) => {
    const l = [...list]
    const [x] = l.splice(i, 1)
    l.splice(i + by, 0, x as Stay)
    setList(l)
    setOpen(i + by)
  }
  const drop = (i: number) => {
    const old = list
    setOpen(null)
    if (list.length === 1) return toast('One place has to stay. Add another one first.')
    // He said how long he is away. A place less is no reason to come home sooner.
    const rest = list.filter((_, k) => k !== i).map((s) => ({ ...s }))
    let spare = old[i]?.days ?? 0
    for (let k = 0; spare > 0; k = (k + 1) % rest.length, spare--) (rest[k] as Stay).days++
    setList(rest)
    toast(`${old[i]?.town.name} is out. Its days go to the others.`, () => setList(old))
  }
  return (
    <main className="page journey-new">
      <Top title="Is this right?" up="/new" />
      <div className="j-ticket">
        <RouteMap from={from} stops={list.map((s) => s.town)} />
        <div className="j-cells">
          <button type="button" onClick={() => setOpen('from')}>
            <span>From</span>
            <b>{from?.name ?? 'Say where'}</b>
          </button>
          <button type="button" onClick={() => setOpen('start')}>
            <span>First day</span>
            <b>{start === today() ? 'Today' : prettyDate(start)}</b>
          </button>
          <button type="button" onClick={() => setOpen('days')}>
            <span>How long</span>
            <b>{days === 1 ? '1 day' : `${days} days`}</b>
          </button>
          <p>
            {list.length} {list.length === 1 ? 'place' : 'places'}, {states} {states === 1 ? 'state' : 'states'}
            {road > 0 && `, ${road === 1 ? '1 day' : `${road} days`} on the way`}
          </p>
        </div>
      </div>
      {said.map((s) => (
        <p className="warn" key={s}>
          {s}
        </p>
      ))}
      {need > days && need < 180 && (
        <button
          type="button"
          className="j-best"
          onClick={() => {
            const old = list
            share(need)
            toast(`${need} days now.`, () => setList(old))
          }}
        >
          <b>Make it {need} days</b>
          <span>then there is time to look</span>
        </button>
      )}
      {room > 0 && days > room && (
        <button
          type="button"
          className="j-best"
          onClick={() => {
            const old = list
            share(room)
            toast(`Over by ${prettyDate(d.end)}.`, () => setList(old))
          }}
        >
          <b>
            Make it {room} {room === 1 ? 'day' : 'days'}
          </b>
          <span>
            you said {prettyDate(d.end)}, this ends {prettyDate(addDays(start, days - 1))}
          </span>
        </button>
      )}
      <div className="j-wish">
        <button type="button" className="chip" onClick={() => setOpen('by')}>
          {d.by ? BY[d.by] : d.ground ? 'No flights' : 'Any way there'}
        </button>
        <button type="button" className="chip" onClick={() => setOpen('money')}>
          {d.budget ? `Budget ${rupees(d.budget)}` : d.thrift ? 'As cheap as it goes' : 'Budget?'}
        </button>
        {from && list.at(-1)?.town !== from && (
          <button type="button" className="chip" aria-pressed={d.back} onClick={() => change({ back: !d.back })}>
            {d.back ? `Back to ${from.name}` : 'Way home not planned'}
          </button>
        )}
        {d.not.map((n) => (
          <button
            type="button"
            key={n}
            className="chip no"
            aria-label={`Not ${n}. Tap to allow it again`}
            onClick={() => {
              const old = d.not
              change({ not: old.filter((x) => x !== n) })
              toast(`${n} may come in again.`, () => change({ not: old }))
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {notes.length > 0 && (
        <div className="howto j-notes">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      {better && (
        <button
          type="button"
          className="j-best"
          onClick={() => {
            const old = list
            setList(better.l)
            toast(`${better.less.toLocaleString('en-IN')} km shorter.`, () => setList(old))
          }}
        >
          <b>Best order</b>
          <span>saves about {better.less.toLocaleString('en-IN')} km</span>
        </button>
      )}
      <ol className="j-slips">
        {list.map((s, i) => (
          <li
            key={s.town.name}
            style={{ '--land': STATES[s.town.code].inks.land, '--deep': STATES[s.town.code].inks.deep } as React.CSSProperties}
          >
            <button type="button" onClick={() => setOpen(i)} aria-label={`${s.town.name}, ${daysWord(s.days)}. Change it`}>
              <i>{i + 1}</i>
              <span>
                <b>{s.onlyState ? STATES[s.town.code].name : s.town.name}</b>
                <small>
                  {s.onlyState ? `starting in ${s.town.name}` : (s.town.ut ?? STATES[s.town.code].name)}
                  {s.read && s.read.toLowerCase() !== s.town.name.toLowerCase() ? `. I read “${s.read}”` : ''}
                </small>
              </span>
              <em>{daysWord(s.days)}</em>
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="btn wide j-more" onClick={() => setOpen('add')}>
        Add a place
      </button>
      <div className="thumb j-thumb">
        <button type="button" className="btn main" onClick={onNext}>
          Yes, plan it
        </button>
      </div>

      {sel && typeof open === 'number' && (
        <Sheet title={sel.town.name} onClose={() => setOpen(null)}>
          <Days n={sel.days} min={open === list.length - 1 ? 1 : 0} onChange={(n) => put(open, { days: n })} />
          <div className="row">
            <button type="button" className="btn" disabled={open === 0} onClick={() => move(open, -1)}>
              Earlier
            </button>
            <button type="button" className="btn" disabled={open === list.length - 1} onClick={() => move(open, 1)}>
              Later
            </button>
          </div>
          <p className="dim j-mid">
            Stop {open + 1} of {list.length}
          </p>
          <button type="button" className="btn wide alarm" onClick={() => drop(open)}>
            Take it out
          </button>
          <button type="button" className="btn wide main" onClick={() => setOpen(null)}>
            Good
          </button>
        </Sheet>
      )}
      {open === 'add' && (
        <TownSheet
          title="Add a place"
          near={list.at(-1)?.town.name}
          skip={list.map((s) => s.town.name)}
          label="Town or state"
          onClose={() => setOpen(null)}
          onPick={(town, onlyState) => {
            if (list.some((s) => s.town === town)) return toast(`${town.name} is in it already.`)
            setList([...list.map((s, i) => (i === list.length - 1 && s.days === 0 ? { ...s, days: 1 } : s)), { town, onlyState, days: 1 }])
            setOpen(null)
            toast(`${onlyState ? STATES[town.code].name : town.name} stands at the end.`)
          }}
        />
      )}
      {open === 'from' && (
        <TownSheet
          title="Where do you set off?"
          label="Your town"
          onClose={() => setOpen(null)}
          onPick={(t) => {
            change({ from: t.name })
            setOpen(null)
          }}
        />
      )}
      {open === 'start' && (
        <Sheet title="Which day do you start?" onClose={() => setOpen(null)}>
          <div className="j-when">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => {
              const day = addDays(today(), n)
              return (
                <button
                  type="button"
                  key={n}
                  className="chip"
                  aria-pressed={day === start}
                  onClick={() => {
                    change({ start: day })
                    setOpen(null)
                  }}
                >
                  {n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : dowOf(day)}
                </button>
              )
            })}
          </div>
          <label className="j-find">
            <span>Another day</span>
            <input type="date" value={start} min={today()} onChange={(e) => e.target.value && change({ start: e.target.value })} />
          </label>
          <button type="button" className="btn wide main" onClick={() => setOpen(null)}>
            Good
          </button>
        </Sheet>
      )}
      {open === 'by' && (
        <Sheet title="How do you want to travel?" onClose={() => setOpen(null)}>
          <div className="j-choices">
            {(['', 'train', 'bus', 'car', 'bike', 'flight'] as const).map((x) => (
              <button
                type="button"
                key={x}
                aria-pressed={d.by === x && !(x === '' && d.ground)}
                onClick={() => {
                  change({ by: x, ground: false })
                  setOpen(null)
                }}
              >
                <b>{x ? BY[x] : 'Whatever fits'}</b>
              </button>
            ))}
            <button
              type="button"
              aria-pressed={!d.by && Boolean(d.ground)}
              onClick={() => {
                change({ by: '', ground: true })
                setOpen(null)
              }}
            >
              <b>Anything but a plane</b>
            </button>
          </div>
          <p className="dim">You can take another way to every single place later.</p>
        </Sheet>
      )}
      {open === 'money' && (
        <Sheet title="What may it cost?" onClose={() => setOpen(null)}>
          <label className="j-find">
            <span>All of it, in rupees</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={500}
              defaultValue={d.budget || ''}
              onChange={(e) => change({ budget: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
            />
          </label>
          {d.budget > 0 && (
            <p role="status">
              That is {rupees(Math.floor(d.budget / days))} a day, rides and beds included.
              {d.budget / days < 700 ? ' That is very little. Night trains, dorm beds and thalis, and no taxi.' : ''}
            </p>
          )}
          <button type="button" className="btn wide main" onClick={() => setOpen(null)}>
            Good
          </button>
        </Sheet>
      )}
      {open === 'days' && (
        <Sheet title="How many days have you got?" onClose={() => setOpen(null)}>
          <Days n={days} min={1} max={180} onChange={share} />
          <p className="dim">They are shared out again over all places. You can change every place by itself after that.</p>
          <button type="button" className="btn wide main" onClick={() => setOpen(null)}>
            Good
          </button>
        </Sheet>
      )}
    </main>
  )
}
function Days({ n, min, max = 60, onChange }: { n: number; min: number; max?: number; onChange: (n: number) => void }) {
  return (
    <div className="j-days">
      <button type="button" aria-label="One day less" disabled={n <= min} onClick={() => onChange(n - 1)}>
        −
      </button>
      <p role="status">
        <b>{n}</b>
        {n === 0 ? 'on the way, same day as the next' : n === 1 ? 'day' : 'days'}
      </p>
      <button type="button" aria-label="One day more" disabled={n >= max} onClick={() => onChange(n + 1)}>
        +
      </button>
    </div>
  )
}

/* ---------- 4. the plan ---------- */
const nameIt = (list: Stay[]) => {
  const n = list.map((s) => (s.onlyState ? STATES[s.town.code].name : s.town.name))
  if (new Set(list.map((s) => s.town.code)).size === 28) return 'All 28 states'
  return n.length <= 3 ? n.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${n[0]} to ${n.at(-1)}`
}
function Plan({ list, from, start, d, onMade }: { list: Stay[]; from: Town | null; start: string; d: Draft; onMade: () => void }) {
  const [title, setTitle] = useState(() => nameIt(list))
  const [open, setOpen] = useState(0)
  const [busy, setBusy] = useState(false)
  const { by, back, ground } = d
  const w = useMemo(() => waysOf({ by, back, ground }), [by, back, ground])
  const days = useMemo(() => write(list, start, from, w), [list, start, from, w])
  const last = list.at(-1)?.town
  const legs = useMemo(() => legsOf(days), [days])
  const make = async () => {
    setBusy(true)
    const id = newId()
    const at = Date.now()
    try {
      await putDown(() =>
        shelf.journeys.add({
          id,
          title: title.trim() || nameIt(list),
          from: from?.name ?? '',
          days,
          createdAt: at,
          updatedAt: at,
          ...(d.by ? { by: d.by } : {}),
          ...(d.ground ? { ground: true } : {}),
          ...(d.budget ? { budget: d.budget } : {}),
          ...(d.thrift ? { thrift: true } : {}),
          ...(d.back ? { back: true } : {}),
          ...(d.not.length ? { not: d.not } : {}),
          ...(d.end ? { end: d.end } : {}),
        }),
      )
      onMade()
      await burn(`/j/${id}`, { x: innerWidth / 2, y: innerHeight - 60 }, undefined, true)
    } catch (e) {
      setBusy(false)
      toast(whyNot(e), undefined, true)
    }
  }
  return (
    <main className="page journey-new j-plan">
      <Top title="Your plan" up="/new?s=3" />
      <label className="j-find j-name">
        <span>Give it a name</span>
        <input type="text" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <Before codes={statesOf(days)} />
      <ol className="j-legs">
        {legs.map((l, i) => {
          const s = l.stop
          const town = townOf(s.town)
          const before = i ? legs[i - 1]?.stop : from
          const on = open === i
          if (s.home)
            return (
              <li key="home" className="j-home-way">
                <h2 className="j-or">
                  {l.first === legs[i - 1]?.last ? 'That evening' : dates(days[l.first]?.date as string, days[l.last]?.date as string)}:
                  home to {s.town}
                </h2>
                {before && <Way h={hop(before, s, rideOf(w, 'town' in before ? before.town : before.name, s.town))} ground={ground} />}
              </li>
            )
          return (
            <li key={`${s.town}|${l.first}`}>
              {before && <Way h={hop(before, s, rideOf(w, 'town' in before ? before.town : before.name, s.town))} ground={ground} />}
              <article className={on ? 'j-leg on' : 'j-leg'} style={{ '--land': STATES[s.code].inks.land } as React.CSSProperties}>
                <button type="button" className="j-head" aria-expanded={on} onClick={() => setOpen(on ? -1 : i)}>
                  <img src={`/prints/${s.code}-s.webp`} alt="" loading={i > 2 ? 'lazy' : 'eager'} />
                  <span className="j-date">
                    {dates(days[l.first]?.date as string, days[l.last]?.date as string)}
                    {days[l.first]?.stops.some((x) => x.on && x.town === s.town) && ', the first on the way'}
                  </span>
                  <span className="j-town">
                    <b>{s.town}</b>
                    <span className="own" lang={STATES[s.code].lang}>
                      {s.ut ?? STATES[s.code].own}
                    </span>
                  </span>
                </button>
                {on && (
                  <LegBody
                    stop={s}
                    legDays={days.slice(l.first, l.last + 1).map((d) => d.stops.find((x) => x.town === s.town) ?? s)}
                    stn={town?.stn}
                    by={before ? rideOf(w, 'town' in before ? before.town : before.name, s.town) : undefined}
                    n={i}
                  />
                )}
              </article>
            </li>
          )
        })}
      </ol>
      {from && last && last !== from && !d.back && (
        <div className="j-home-way">
          <h2 className="j-or">Then home to {from.name}</h2>
          <Way h={hop(last, from, rideOf(w, last.name, from.name))} ground={ground} />
        </div>
      )}
      <p className="howto">
        <b>Hours are guesses from the map.</b> Trains, times and prices are only on the railway's own pages. Look up every train before you
        promise anybody anything. The places to see and the permits are general knowledge: ask if they are open.
      </p>
      <div className="thumb j-thumb">
        <button type="button" className={busy ? 'btn main busy' : 'btn main'} disabled={busy} onClick={make}>
          Start this journey
        </button>
      </div>
    </main>
  )
}
const dates = (a: string, b: string) => (a === b ? prettyDate(a) : `${prettyDate(a)} to ${prettyDate(b)}`)
function LegBody({ stop, legDays, stn, n, by }: { stop: Stop; legDays: Stop[]; stn?: string | undefined; n: number; by?: By | undefined }) {
  const lore = sightsNear(stop, 15)
  const see = legDays.flatMap((d) => d.see.map((x) => x.name))
  return (
    <div className="j-body">
      {stop.ut && <p>{stop.ut} is a union territory, none of the 28 states.</p>}
      {(see.length > 0 || !stop.ut) && (
        <ul className="j-sights">
          {see.map((name) => {
            const x = lore.find((q) => q.name === name)
            return (
              <li key={name}>
                <b>{name}</b>
                <span>
                  {x?.why}
                  {x && x.town !== stop.town && x.km > 5 ? ` In ${x.town}, about ${x.km} km away.` : ''}
                </span>
              </li>
            )
          })}
          {!see.length && <li>You have seen the best of it on the days before. A day for sitting still.</li>}
        </ul>
      )}
      {!stop.ut && (
        <p className="j-eat">
          <b>Eat: {dishOf(stop.code)[0]}.</b> {dishOf(stop.code)[1]}.
        </p>
      )}
      {!stop.ut && <Real code={stop.code} at={stop} n={n} />}
      <p className="dim">{stn ? `Station: ${stop.town} (${stn})` : `For the station near ${stop.town}, look on the railway's page.`}</p>
      <Trains {...(stn ? { stn } : {})} {...(by ? { by } : {})} {...(stop.ut ? {} : { codes: [stop.code] })} />
    </div>
  )
}
