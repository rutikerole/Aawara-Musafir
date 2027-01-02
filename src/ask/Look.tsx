import { useEffect, useMemo, useRef, useState } from 'react'
import { saved, setBed, setBeds, setOps, type Trip } from '../companion/store'
import { otherSeat, ticketFor } from '../companion/Tickets'
import { duration, istToMs, now, prettyDate, rehearsalOffset } from '../core/clock'
import { db, keep, newId, whyNot } from '../core/db'
import { addFile } from '../core/journal'
import { inr } from '../core/money'
import { optionName, setCalled, setOption, setTimes } from '../core/planner'
import { dayOfArriving } from '../core/rough'
import { addPaper, attachTicket, saveTicket, ticketOf } from '../core/tickets'
import { hop } from '../journey/atlas'
import { CannotRead } from '../journey/files'
import { hand } from '../journey/handoff'
import { hits } from '../journey/names'
import { Sheet, toast } from '../ui/kit'
import { go } from '../ui/router'
import { Matchstick } from '../ui/Walker'
import { doer, late, Said, stamp } from './AskView'
import { answer } from './answer'
import { foreign, type Secret } from './blot'
import { type Fit, fits, homeward, moveFor, nightsOf } from './fit'
import { type Care, careOf } from './guard'
import { join, type Loose } from './join'
import { townsOf } from './know'
import { clockOf, isNo, noSay, pictureOf, questionOf, send } from './online'
import { cover, jpeg, read, type Shot } from './read'
import { see } from './see'
import type { Act, Answer, Field, Kind, OnlineQuestion, Picture } from './types'

/** A picture he shows: it is read on this phone, he sees what was understood, puts it right, and decides what happens with it. */
const KINDS: [Kind, string, string][] = [
  ['ticket', 'A ticket', 'ticket'],
  ['hotel', 'A hotel booking', 'hotel booking'],
  ['timetable', 'A timetable', 'timetable'],
  ['notice', 'A notice', 'notice'],
  ['menu', 'A menu', 'menu'],
  ['bill', 'A bill', 'bill'],
  ['sign', 'A sign', 'sign'],
  ['other', 'Something else', 'picture'],
]
const nameOf = (k: Kind) => KINDS.find(([x]) => x === k)?.[1] ?? 'A picture'

export function Look({
  file,
  t,
  net,
  checks,
  onPay,
  onClose,
}: {
  file: File
  t: Trip
  net: boolean
  checks: ReadonlySet<string>
  onPay: (a: Extract<Act, { do: 'money' }>) => void
  onClose: () => void
}) {
  const [shot, setShot] = useState<Shot | null>(null)
  const [at, setAt] = useState<[number, string]>([0, 'Looking at it'])
  const [why, setWhy] = useState('')
  /** What this phone read, and what was read online. They are kept apart and put together below. */
  const [mine, setMine] = useState<Picture | null>(null)
  const [theirs, setTheirs] = useState<Picture | null>(null)
  /** What he put right, for each kind. It counts more than both. */
  const typed = useRef<Partial<Record<Kind, Loose>>>({})
  const [kind, setKind] = useState<Kind | null>(null)
  const [from, setFrom] = useState<{ say: string; at: number } | null>(null)
  const [sending, setSending] = useState(false)
  const [busy, setBusy] = useState(false)
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  const flight = useRef<AbortController | null>(null)
  const around = useMemo(() => ({ today: t.today, towns: townsOf(t.pack).towns }), [t.today, t.pack])
  const ctx = useRef(around)
  ctx.current = around
  useEffect(() => {
    const stop = new AbortController()
    read(file, (k, say) => setAt([k, say]), stop.signal)
      .then((s) => {
        setShot(s)
        if (s.lines.length) setMine(see(s.lines, ctx.current))
        else setWhy('I could not find a word on it. Go closer, hold still, and let light fall on it.')
      })
      .catch((e) => {
        if (stop.signal.aborted) return
        setWhy(e instanceof CannotRead ? e.message : 'I could not read this picture. Try another one.')
      })
    return () => {
      stop.abort()
      flight.current?.abort()
    }
  }, [file])

  const as = (k: Kind) => {
    setKind(k)
    if (shot?.lines.length) setMine(see(shot.lines, { ...around, kind: k }))
  }
  const care = useMemo(
    (): Care | null => (shot ? careOf(shot.lines, shot.lines.length ? see(shot.lines, ctx.current) : null, kind) : null),
    [shot, kind],
  )
  // What the first look alone could tell. His tap says what it is, and makes no letter clearer.
  const puzzled = useMemo(() => Boolean(shot?.lines.length && see(shot.lines, ctx.current).kindSure < 0.5), [shot])
  const joined = useMemo(() => {
    const first = mine ?? (theirs && { ...theirs, text: [] })
    if (!first) return null
    const as = kind ?? first.kind
    return join(first, theirs, typed.current[as], { said: kind, loud: Boolean(shot && foreign(shot.lines)) })
  }, [mine, theirs, kind, shot])
  const pic = joined?.pic ?? null
  const ask = async (x: OnlineQuestion) => {
    setSending(false)
    setBusy(true)
    const stop = new AbortController()
    flight.current = stop
    try {
      const b = await send(x, stop.signal)
      if (isNo(b)) return toast(noSay(b))
      const p = pictureOf(b, pic?.text ?? [])
      if (p) {
        setTheirs(p)
        setWhy('')
      }
      setFrom({ say: b.say, at: b.at })
    } catch {
      if (!stop.signal.aborted) toast(noSay({ error: 'busy' }))
    } finally {
      setBusy(false)
    }
  }
  const shown = kind ?? pic?.kind ?? 'other'
  // Strange letters read as English ones make nonsense. Without one word I know, that is no sign, only noise.
  const noise = Boolean(!from && shot && foreign(shot.lines) && pic?.kind === 'sign' && !pic.sign?.lines.some((l) => l.means))
  const unsure = pic && !kind && (pic.kindSure < 0.5 || noise)
  return (
    <section className="a-look" aria-live="polite">
      <div className="a-photo" data-busy={(!pic && !why) || busy || undefined}>
        {file.type === 'application/pdf' && !shot ? <div className="a-blank" /> : <Photo shot={shot} url={url} />}
        {((!pic && !why) || busy) && <i className="a-scan" aria-hidden="true" />}
      </div>
      {!pic && !why && (
        <div className="a-reading" role="status">
          <Matchstick left={1 - at[0]} />
          <span>{at[1]}. It stays on this phone.</span>
        </div>
      )}
      {busy && (
        <p className="a-reading" role="status">
          <span>Looking at it online. This can take a minute.</span>
          <button type="button" className="quiet" onClick={() => flight.current?.abort()}>
            Stop
          </button>
        </p>
      )}
      {why && <p className="lead">{why}</p>}
      {pic && (
        <>
          {!from && shot && (foreign(shot.lines) || puzzled) && (
            <p className="warn">
              {foreign(shot.lines)
                ? 'Most of this is in letters I cannot read on this phone. I know only English ones here. What you see below can be wrong.'
                : 'I cannot make out what this is. On this phone I read only English letters. Compare every line below with the picture.'}
            </p>
          )}
          <p className="kicker">{unsure ? 'What is this?' : kind ? 'You say this is' : 'I think this is'}</p>
          {unsure ? null : <h2 className="a-kind">{nameOf(shown)}</h2>}
          {from && (
            <p className="a-from">
              {from.say} Read online at {clockOf(from.at)}. What this phone read for certain and what you typed stays. Compare it with the
              picture.
            </p>
          )}
          {joined && joined.differ.length > 0 && (
            <ul className="a-more a-differ">
              {joined.differ.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          {unsure ? (
            <Kinds now={shown} onPick={as} />
          ) : (
            <Understood
              key={shown}
              kind={shown}
              pic={pic}
              t={t}
              file={file}
              checks={checks}
              onPay={onPay}
              onClose={onClose}
              onType={(k, v) => {
                typed.current[shown] = { ...typed.current[shown], [k]: v }
              }}
            />
          )}
          {!unsure && (
            <details>
              <summary>It is something else</summary>
              <Kinds now={shown} onPick={as} />
            </details>
          )}
          {pic.text.length > 0 && (
            <details>
              <summary>Every line I read</summary>
              <pre className="a-lines">{pic.text.join('\n')}</pre>
            </details>
          )}
        </>
      )}
      {care?.how === 'never' && (
        <p className="warn">
          An identity card never leaves this phone, because its number, name and face are all that somebody needs to pretend to be you.
        </p>
      )}
      {net && !busy && shot && care && care.how !== 'never' && (
        <button type="button" className="btn wide" onClick={() => setSending(true)}>
          Look closer online
        </button>
      )}
      <button type="button" className="btn wide" onClick={onClose}>
        Put the picture away
      </button>
      {sending && shot && care && care.how !== 'never' && (
        <Blot
          shot={shot}
          care={care}
          question={(photo) => questionOf('', t, { want: 'picture', facts: [], ...(photo ? { photo } : {}) })}
          onSend={ask}
          onClose={() => setSending(false)}
        />
      )}
    </section>
  )
}
function Photo({ shot, url }: { shot: Shot | null; url: string }) {
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const d = el.current
    if (!d || !shot) return
    shot.canvas.setAttribute('role', 'img')
    shot.canvas.setAttribute('aria-label', 'Your picture')
    d.replaceChildren(shot.canvas)
  }, [shot])
  // Until it is read, the browser shows the file as it is.
  return shot ? <div ref={el} /> : <img src={url} alt="Yours" />
}
function Kinds({ now, onPick }: { now: Kind; onPick: (k: Kind) => void }) {
  return (
    <div className="seg wrap a-kinds">
      {KINDS.map(([k, n]) => (
        <button type="button" key={k} aria-pressed={now === k} onClick={() => onPick(k)}>
          {n}
        </button>
      ))}
    </div>
  )
}

/* ---------- what was understood ---------- */
type Rows = [key: string, label: string, type?: string][]
/** Every field can be put right. What is not sure is marked, so that his eye goes there first. */
function Fields({
  rows,
  of,
  onChange,
}: {
  rows: Rows
  of: Record<string, Field<string | number> | undefined>
  onChange: (k: string, v: string) => void
}) {
  return (
    <div className="a-fields">
      {rows.map(([k, label, type]) => {
        const f = of[k]
        return (
          <label key={k} data-check={f && !f.sure ? '' : undefined}>
            <span>
              {label}
              {f && !f.sure && <b> Look at this</b>}
            </span>
            <input
              type={type ?? 'text'}
              inputMode={k === 'price' || k === 'total' ? 'decimal' : undefined}
              value={f?.value ?? ''}
              placeholder="Not found"
              onChange={(e) => onChange(k, e.target.value)}
            />
          </label>
        )
      })}
    </div>
  )
}
/** Keeps what he typed beside what was read. What he typed is sure. When the other reading comes, `first` already holds what he typed. */
function useFields(first: object | undefined, onType: Inner['onType']): [Loose, (k: string, v: string) => void] {
  const [f, set] = useState<Loose>(() => ({ ...(first as Loose) }))
  const [seen, setSeen] = useState(first)
  if (seen !== first) {
    setSeen(first)
    set({ ...(first as Loose) })
  }
  return [
    f,
    (k, v) => {
      const x = v.trim() ? { value: v, sure: true } : undefined
      onType(k, x)
      set((o) => ({ ...o, [k]: x }))
    },
  ]
}
const text = (f?: Field<string | number>) => (f ? String(f.value).trim() : '')
const num = (f?: Field<string | number>) => {
  const n = Number(text(f).replace(/[^\d.]/g, ''))
  return n > 0 ? n : 0
}

interface Inner {
  pic: Picture
  t: Trip
  file: File
  onClose: () => void
  onPay: (a: Extract<Act, { do: 'money' }>) => void
  onType: (k: string, v: Loose[string]) => void
}
function Understood({ kind, checks, ...p }: Inner & { kind: Kind; checks: ReadonlySet<string> }) {
  if (kind === 'ticket') return <TicketSeen {...p} />
  if (kind === 'hotel') return <HotelSeen {...p} />
  if (kind === 'bill') return <BillSeen {...p} />
  if (kind === 'menu') return <MenuSeen {...p} />
  if (kind === 'notice') return <NoticeSeen {...p} checks={checks} />
  if (kind === 'timetable') return <TableSeen {...p} />
  return <SignSeen {...p} />
}

const plain = (s: string) => s.replace(/[\s-]/g, '').toUpperCase()
function TicketSeen({ pic, t, file, onClose, onType }: Inner) {
  const [f, put] = useFields(pic.ticket, onType)
  const [pick, setPick] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(true)
  const [ownTime, setOwnTime] = useState(false)
  const [both, setBoth] = useState(true)
  const k = { ...(pic.ticket ?? { mode: '' as const }), ...(f as object) } as NonNullable<Picture['ticket']>
  // A ride of this morning can still get its ticket. It is his proof for the refund.
  const coming = t.bookings.filter((b) => b.departs > t.now - 12 * 3600_000)
  const found = fits(t.bookings, k, t.now)
  const mine: Fit | undefined =
    pick === null
      ? found[0]
      : coming[pick] && { b: coming[pick], option: coming[pick].optionIndex, date: text(f.date) || coming[pick].date, off: 0 }
  const state = text(f.status) as '' | 'booked' | 'waitlisted' | 'cancelled'
  const gone = state === 'cancelled'
  const way = mine && ([mine.b.leg.primary, ...mine.b.leg.planB][mine.option] ?? mine.b.option)
  const dep = /^\d\d:\d\d$/.test(text(f.dep)) ? text(f.dep) : ''
  const typed = mine && mine.option === mine.b.optionIndex ? t.plan.times[mine.b.leg.id]?.dep : undefined
  const planned = typed ?? way?.dep ?? ''
  // One wrong digit in an hour costs him the ride. Where paper and timetable differ, he says which is right.
  const differ = Boolean(!gone && dep && planned && dep !== planned)
  const held = mine && ticketOf(t.tickets, mine.b.leg.id, mine.option)
  const rival = held && held.status !== 'cancelled' && held.pnr && text(f.pnr) && plain(held.pnr) !== plain(text(f.pnr)) ? held : undefined
  /** He picked the ride himself, and the paper says something else. */
  const clash =
    pick !== null &&
    mine &&
    way &&
    [
      text(f.number) && way.number && text(f.number).replace(/\D/g, '') !== way.number.replace(/\D/g, '') && `number ${text(f.number)}`,
      text(f.date) && text(f.date) !== mine.b.date && prettyDate(text(f.date)),
    ].filter(Boolean)
  const price = num(f.price)
  const { own } = t.pack
  /** One booking, two flights. The other one is in the plan as well, on a day that stands on the paper. */
  const flown = pic.ticket?.also
  const bare = (s?: string | null) => (s ?? '').replace(/\W/g, '').toUpperCase()
  const others = (flown?.numbers ?? []).flatMap((n) => {
    const b = coming.find((x) => x !== mine?.b && x.option.mode === 'flight' && bare(x.option.number) === n && flown?.days.includes(x.date))
    return b ? [b] : []
  })
  const loose = (flown?.numbers ?? []).filter((n) => n !== bare(way?.number) && !others.some((b) => bare(b.option.number) === n))
  const back = pick === null && !mine && homeward(t.pack, k)
  /** When he is there. The day stands on the ticket, or only one day fits. Otherwise nothing is kept of it. */
  const arrives = (date: string, hours?: [number, number]) => {
    const arr = text(f.arr)
    if (!own || gone || !dep || !date || !/^\d\d:\d\d$/.test(arr)) return ''
    const day = text(f.arrDate) || dayOfArriving(date, dep, arr, hours)
    return day ? `${day}T${arr}` : ''
  }
  const paid = async (title: string) => {
    if (!price || !count || gone) return
    await keep(() =>
      db.money.add({
        at: now(),
        amount: price,
        tag: 'Travel',
        note: title,
        cash: false,
        ...(rehearsalOffset() ? { play: true as const } : {}),
      }),
    )
  }
  const save = async () => {
    if (!mine || !state || !way) return
    setBusy(true)
    const of = { ...ticketFor(mine.b, mine.option), date: mine.date }
    const day = mine.off ? mine.b.date : mine.date
    const seat = text(f.seat)
    try {
      await attachTicket({ ...of, date: day }, file, file.name)
      await saveTicket({ ...of, date: day }, (x) => {
        // The file alone has just said "booked". What stood there before counts, or a dead slip would bring a ticket to life.
        const was = held ? { ...x, status: held.status, date: held.date } : { ...x, status: 'to-book' as const }
        return {
          ...addPaper(
            was,
            { pnr: text(f.pnr), status: state, date: mine.date, note: seat ? `Seat ${seat}` : '', costInr: price || null },
            day,
          ),
          ...(text(f.board) && !gone ? { board: text(f.board) } : {}),
          ...(ownTime && dep && way.dep && !gone ? { boardAt: dep } : {}),
          ...(own && !gone ? { arrives: arrives(mine.date, way.rough?.hours) } : {}),
        }
      })
      // The price stands for both, so it is written only once.
      for (const b of both ? others : []) {
        const at = { ...ticketFor(b, b.optionIndex), date: b.date }
        const had = b.ticket
        await attachTicket(at, file, file.name)
        await saveTicket(at, (x) =>
          addPaper(
            had ? { ...x, status: had.status, date: had.date } : { ...x, status: 'to-book' as const },
            { pnr: text(f.pnr), status: state, date: b.date, note: '', costInr: null },
            b.date,
          ),
        )
      }
      await paid(`${mine.b.leg.from} to ${mine.b.leg.to}`)
      const leg = mine.b.leg.id
      const later = t.plan.later[leg] ?? 0
      const left = way.dep && istToMs(mine.date, dep || way.dep) < t.now
      let say = 'Kept with this ride. It opens without signal.'
      if (gone) {
        const back = mine.option === mine.b.optionIndex && !rival ? otherSeat(mine.b, t.now) : undefined
        if (back !== undefined) await setOps(setOption(t.ops, leg, back, later))
        say = rival ? `Kept as cancelled. Your other ticket, ${rival.pnr}, stays as it is.` : 'Kept as cancelled.'
      } else if (left && mine.option !== mine.b.optionIndex) say = `Kept. But it left at ${dep || way.dep}, so the plan stays as it is.`
      else {
        let ops = mine.option === mine.b.optionIndex ? t.ops : setOption(t.ops, leg, mine.option, later)
        // Nobody had published its hour. The ticket has it.
        if (dep && !way.dep) ops = setTimes(ops, { ...t.plan, options: { ...t.plan.options, [leg]: mine.option } }, leg, dep)
        if (ops !== t.ops) await setOps(ops)
      }
      const moves = gone ? [] : moveFor(mine)
      onClose()
      if (moves.length) {
        hand(moves)
        go('/change')
        return toast('The ticket is kept. Now look at what it moves.')
      }
      toast(say)
      go(`/tickets/${leg}`)
    } catch (e) {
      toast(whyNot(e), undefined, true)
    } finally {
      setBusy(false)
    }
  }
  /** Bought for something the plan does not know. It is his all the same. */
  const keepLoose = async () => {
    setBusy(true)
    try {
      const date = text(f.date) || t.today
      const title = [text(f.number), [text(f.from), text(f.to)].filter(Boolean).join(' to ')].filter(Boolean).join(', ') || 'A ticket'
      const id = `own-${newId()}`
      const [a, b] = [f.from, f.to].map((x) => hits(text(x))[0]?.town)
      const h = a && b ? hop(a, b, k.mode || undefined) : undefined
      const lands = arrives(date, h && [h.from, h.to])
      await addFile(file, file.name, db, undefined, {
        in: [db.tickets],
        do: (paper) =>
          db.tickets.put({
            id,
            legId: id,
            option: 0,
            title,
            date,
            status: state || 'to-book',
            pnr: text(f.pnr),
            note: [dep && `Leaves ${dep}`, text(f.seat) && `Seat ${text(f.seat)}`].filter(Boolean).join('. '),
            costInr: price || null,
            files: [paper],
            ...(dep ? { boardAt: dep } : {}),
            ...(text(f.board) ? { board: text(f.board) } : {}),
            ...(lands ? { arrives: lands } : {}),
            ...(text(f.from) && text(f.to) ? { way: { from: text(f.from), to: text(f.to), ...(k.mode ? { mode: k.mode } : {}) } } : {}),
            updatedAt: Date.now(),
          }),
      })
      await paid(title)
      onClose()
      // On a journey of his own it is a ride of its day from now on.
      const ride = own && !gone && text(f.from) && text(f.to)
      toast(
        back
          ? 'Kept as your way home. It opens without signal.'
          : ride
            ? 'Kept. You see it on its day.'
            : 'Kept. It is under Tickets, not in your plan.',
      )
      go(ride ? `/tickets/${id}` : '/tickets')
    } catch (e) {
      toast(whyNot(e), undefined, true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className="a-from">Hold it beside the paper: date, hour and PNR. I can misread a figure.</p>
      <Fields
        of={f}
        onChange={put}
        rows={[
          ['number', 'Number'],
          ['from', 'From'],
          ['to', 'To'],
          ['date', 'Date', 'date'],
          ['dep', 'Leaves', 'time'],
          ...(own ? ([['arr', 'Arrives', 'time'], ...(text(f.arr) ? [['arrDate', 'Arrives on', 'date']] : [])] as Rows) : []),
          ['pnr', 'PNR or booking number'],
          ['seat', 'Coach and seat'],
          ['price', gone ? 'Paid' : 'Price'],
        ]}
      />
      {!state && <p className="warn">Is the seat sure? I saw no word for it. Tap what the ticket says.</p>}
      <fieldset className="seg" aria-label="Is the seat sure?">
        {(
          [
            ['booked', 'Booked'],
            ['waitlisted', 'Waiting list'],
            ['cancelled', 'Cancelled'],
          ] as const
        ).map(([v, n]) => (
          <button type="button" key={v} aria-pressed={state === v} onClick={() => put('status', v)}>
            {n}
          </button>
        ))}
      </fieldset>
      {price > 0 && !gone && (
        <label className="a-count">
          <input type="checkbox" checked={count} onChange={(e) => setCount(e.target.checked)} />
          Write {inr(price)} into my money
        </label>
      )}
      {mine && way ? (
        <div className="a-fit">
          <p>
            For{' '}
            <b>
              {mine.b.leg.from} to {mine.b.leg.to}
            </b>
            , {optionName(way)}, {prettyDate(mine.date)}.
          </p>
          {clash && clash.length > 0 && <p className="warn">The ticket says {clash.join(', ')}. This ride is another one. Look again.</p>}
          {rival && (
            <p className="dim">
              You hold another ticket for this ride, {rival.pnr}. It stays. {gone ? 'Only this one is cancelled.' : 'Both are kept.'}
            </p>
          )}
          {differ && (
            <>
              <p className="warn">
                The ticket says {dep}, {typed ? 'you typed' : 'the timetable says'} {planned}. Look at the paper. Which one is right?
              </p>
              <fieldset className="seg" aria-label="When does it leave?">
                <button type="button" aria-pressed={!ownTime} onClick={() => setOwnTime(false)}>
                  {planned}
                </button>
                <button type="button" aria-pressed={ownTime} onClick={() => setOwnTime(true)}>
                  {dep}
                </button>
              </fieldset>
            </>
          )}
          {mine.off !== 0 && !gone && (
            <p className="warn">
              The plan has this ride on {prettyDate(mine.b.date)}. I show you next what it moves. Nothing changes before you save it there.
            </p>
          )}
          {others.length > 0 && (
            <label className="a-count">
              <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} />
              {others.map((b) => `${b.option.number}, ${b.leg.from} to ${b.leg.to}, ${prettyDate(b.date)}`).join('; ')}{' '}
              {others.length > 1 ? 'are' : 'is'} on it too. Keep it for both.
            </label>
          )}
          {loose.length > 0 && (
            <p className="warn">
              {loose.join(', ')} {loose.length > 1 ? 'are' : 'is'} on this paper too, and not kept with this ride. Show me the picture again
              for it.
            </p>
          )}
          <button type="button" className={busy ? 'btn wide main busy' : 'btn wide main'} disabled={busy || !state} onClick={save}>
            {mine.off && !gone ? 'Keep the ticket, move the plan' : 'Keep this ticket'}
          </button>
        </div>
      ) : back ? (
        <div className="a-fit">
          <p>
            For{' '}
            <b>
              {t.pack.days.at(-1)?.base} to {t.pack.from}
            </b>
            , your way home, {prettyDate(text(f.date) || t.today)}.
          </p>
          <button type="button" className={busy ? 'btn wide main busy' : 'btn wide main'} disabled={busy || !state} onClick={keepLoose}>
            Keep this ticket
          </button>
        </div>
      ) : (
        <p className="lead">This ride is not in your plan. For which one is it?</p>
      )}
      {(!mine || found.length !== 1) && coming.length > 0 && (
        <details open={(!mine && !back) || undefined}>
          <summary>{mine || back ? 'It is for another ride' : 'Your next rides'}</summary>
          <div className="a-rides">
            {coming.slice(0, 8).map((b, i) => (
              <button type="button" key={b.leg.id} aria-pressed={mine?.b.leg.id === b.leg.id} onClick={() => setPick(i)}>
                <b>
                  {b.leg.from} to {b.leg.to}
                </b>
                <span>
                  {prettyDate(b.date)}, {optionName(b.option)}
                </span>
              </button>
            ))}
          </div>
        </details>
      )}
      {!found.length && !back && (
        <button type="button" className={busy ? 'btn wide busy' : 'btn wide'} disabled={busy} onClick={keepLoose}>
          None of these. Just keep it
        </button>
      )}
    </>
  )
}

function HotelSeen({ pic, t, file, onClose, onType }: Inner) {
  const [f, put] = useFields(pic.hotel, onType)
  const [count, setCount] = useState(false)
  const first = nightsOf({ ...(f as NonNullable<Picture['hotel']>) }, t.plan.days as never)
  const tonight = t.plan.days.find((d) => d.date === t.today && d.type === 'trip')
  // Only a paper without a date can be for tonight. One that names another day is for that day.
  const nights = first.length || text(f.in) ? first : tonight?.type === 'trip' ? [{ day: tonight.src.day, date: t.today }] : []
  const price = num(f.price)
  return (
    <>
      <Fields
        of={f}
        onChange={put}
        rows={[
          ['name', 'Hotel'],
          ['phone', 'Phone', 'tel'],
          ['in', 'From', 'date'],
          ['out', 'Until', 'date'],
          ['address', 'Address'],
          ['ref', 'Booking number'],
          ['price', 'Price'],
        ]}
      />
      {text(f.in) && !first.length && (
        <p className="warn">{prettyDate(text(f.in))} is not a day of your plan. Look at the date. If it is right, change the plan first.</p>
      )}
      {price > 0 && nights.length > 0 && (
        <label className="a-count">
          <input type="checkbox" checked={count} onChange={(e) => setCount(e.target.checked)} />I have paid it. Write {inr(price)} into my
          money
        </label>
      )}
      {nights.length > 0 && (
        <button
          type="button"
          className="btn wide main"
          onClick={async () => {
            const bed = {
              name: text(f.name) || 'My hotel',
              phone: text(f.phone),
              ...(text(f.address) ? { address: text(f.address) } : {}),
              ...(text(f.ref) ? { ref: text(f.ref) } : {}),
              ...(price ? { price } : {}),
            }
            if (!(await setBeds(nights, bed, file))) return
            if (price && count)
              await saved(() =>
                db.money.add({
                  at: now(),
                  amount: price,
                  tag: 'Bed',
                  note: bed.name,
                  cash: false,
                  ...(rehearsalOffset() ? { play: true as const } : {}),
                }),
              )
            onClose()
            toast(`Kept for ${nights.map((n) => prettyDate(n.date)).join(' and ')}.`, () => {
              for (const n of nights) setBed(n.day, t.beds.get(n.day) ?? null)
            })
          }}
        >
          Sleep here on {nights.map((n) => prettyDate(n.date)).join(', ')}
        </button>
      )}
    </>
  )
}

function BillSeen({ pic, onPay, onType }: Inner) {
  const [f, put] = useFields(pic.bill, onType)
  return (
    <>
      <Fields
        of={f}
        onChange={put}
        rows={[
          ['total', 'Rupees'],
          ['where', 'Where'],
        ]}
      />
      <button
        type="button"
        className="btn wide main"
        onClick={() => onPay({ do: 'money', amount: num(f.total), tag: pic.bill?.tag ?? 'Other', note: text(f.where) })}
      >
        Write it down
      </button>
    </>
  )
}

function MenuSeen({ pic, onPay }: Inner) {
  const items = pic.menu?.items ?? []
  const [on, set] = useState<ReadonlySet<number>>(new Set())
  const sum = [...on].reduce((n, i) => n + (items[i]?.price ?? 0), 0)
  if (!items.length) return <p className="lead">I found no dishes on it. Every line I read is below.</p>
  return (
    <>
      <p className="dim">Tap what you eat.</p>
      <div className="a-menu">
        {items.map((x, i) => (
          <button
            type="button"
            // biome-ignore lint/suspicious/noArrayIndexKey: one menu can name a dish twice, and the list never changes
            key={i}
            aria-pressed={on.has(i)}
            onClick={() => set((o) => new Set(o.has(i) ? [...o].filter((y) => y !== i) : [...o, i]))}
          >
            <b>{x.name}</b>
            {x.price !== undefined && <i>{inr(x.price)}</i>}
            <span>
              {x.means}
              {!x.sure && ' Look at this line.'}
            </span>
          </button>
        ))}
      </div>
      {on.size > 0 && (
        <button
          type="button"
          className="btn wide main"
          onClick={() => onPay({ do: 'money', amount: sum, tag: 'Food', note: [...on].map((i) => items[i]?.name).join(', ') })}
        >
          {sum ? `Write down ${inr(sum)}` : 'Write it down'}
        </button>
      )}
    </>
  )
}

/** A notice is turned into the question he would ask, and the phone answers it from the plan. */
function asking(n: NonNullable<Picture['notice']>): string | null {
  const train = n.train ? `train ${n.train.value}` : 'my train'
  const mins = n.mins?.value ?? 0
  if (n.what === 'late')
    return mins ? `${train} is ${mins >= 90 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`} late` : `${train} is late`
  if (n.what === 'cancelled') return `${train} is cancelled, what now?`
  if (n.what === 'platform') return 'When do I have to leave?'
  return null
}
function NoticeSeen({ pic, t, checks, onPay, onClose }: Inner & { checks: ReadonlySet<string> }) {
  const n = pic.notice
  const q = n && asking(n)
  // The board names a train. If it is one of mine, the plan can count with what the board says. If not, it is not about me.
  const no = n?.train ? String(n.train.value).replace(/\D/g, '') : ''
  const mine = no ? t.bookings.find((b) => b.option.number === no && b.arrives > t.now - 12 * 3600_000) : undefined
  const mins = n?.what === 'late' ? (n.mins?.value ?? 0) : 0
  const other = Boolean(no) && !mine
  const off = mine && n?.what === 'cancelled' ? t.line.find((m) => m.leg?.id === mine.leg.id && !m.cannot) : undefined
  const a = useMemo((): Answer | null => {
    if (!q || other || (mine && (mins || n?.what === 'cancelled'))) return null
    const r = answer(q, t, { checks })
    return 'answer' in r ? r.answer : null
  }, [q, t, checks, other, mine, mins, n?.what])
  const shut = n && (n.what === 'closed' || n.what === 'strike' || n.what === 'weather')
  return (
    <>
      <p className="a-say">{n?.line ?? pic.text[0] ?? 'I found no clear sentence on it.'}</p>
      {n?.until && <p className="lead">Until {/^\d{4}-/.test(n.until.value) ? prettyDate(n.until.value) : n.until.value}.</p>}
      {n?.platform && <p className="lead">Platform {n.platform.value}. Listen for a change until the train stands there.</p>}
      {other && <p className="lead">Train {no} is not in your plan. Nothing changes for you.</p>}
      {mine && mins > 0 && (
        <>
          <p className="lead">
            That is your train, {mine.leg.from} to {mine.leg.to}. Stay near the platform: a late train can make up time.
          </p>
          <button
            type="button"
            className="btn wide main"
            onClick={async () => {
              await late(t, mine.leg.id, mins, mine.departs <= t.now ? 'way' : 'start')
              onClose()
            }}
          >
            My train is {mins >= 60 ? duration(mins * 60_000) : `${mins} minutes`} late
          </button>
        </>
      )}
      {mine && n?.what === 'cancelled' && (
        <>
          <p className="lead">
            That is your ride from {mine.leg.from} to {mine.leg.to}, {prettyDate(mine.date)}.
            {mine.departs > t.now &&
              t.bookings.some((b) => b.departs > t.now && b.departs < mine.departs) &&
              ' The rides before it are not touched.'}
          </p>
          <p className="dim">
            If the railway cancels a train, the full fare comes back. Look at the PNR before you do anything with the ticket.
          </p>
          {off && (
            <button
              type="button"
              className="btn wide main"
              onClick={async () => {
                const before = t.ops
                if (!(await setOps(setCalled(t.ops, t.plan, off)))) return
                onClose()
                go(`/tickets/${mine.leg.id}`)
                toast('The plan knows it now. Here is what else goes.', () => setOps(before))
              }}
            >
              It does not go. Show me other ways
            </button>
          )}
        </>
      )}
      {a && <Said a={a} small onAct={doer(t, onPay, () => {})} />}
      {shut && (
        <button type="button" className="btn wide main" onClick={() => go('/change')}>
          Change the plan
        </button>
      )}
    </>
  )
}

function TableSeen({ pic, t }: Inner) {
  const rows = pic.timetable?.rows ?? []
  const clock = new Date(t.now + 19_800_000).toISOString().slice(11, 16)
  if (!rows.length) return <p className="lead">I found no rows with a time. Every line I read is below.</p>
  const next = rows.find((r) => r.time >= clock && !/cancel/i.test(r.note ?? ''))
  return (
    <>
      {pic.timetable?.place && <p className="lead">From {pic.timetable.place.value}</p>}
      <ol className="a-table">
        {rows.map((r) => (
          <li key={`${r.time}${r.to}${r.name ?? ''}`} data-next={r === next || undefined} data-check={r.sure ? undefined : ''}>
            <time>{r.time}</time>
            <b>{r.to}</b>
            <span>
              {r.name}
              {r.note && ` ${r.note}.`}
              {r === next && ' Next one from now, if it runs today.'}
              {!r.sure && ' Look at this line.'}
            </span>
          </li>
        ))}
      </ol>
      <p className="dim">A board does not say whether it runs today. Ask at the counter before you wait.</p>
      <button type="button" className="btn wide" onClick={() => go('/change')}>
        Change how you go on
      </button>
    </>
  )
}

function SignSeen({ pic }: Inner) {
  const lines = pic.sign?.lines.length
    ? pic.sign.lines
    : pic.text.map((x) => ({ text: x }) as { text: string; spoken?: string; means?: string })
  const known = lines.filter((l) => l.means)
  return (
    <>
      <ul className="a-sign">
        {lines.slice(0, 14).map((l) => (
          <li key={l.text}>
            <b>{l.text}</b>
            {l.spoken && l.spoken !== l.text && <span>Say: {l.spoken}</span>}
            {l.means && <em>{l.means}</em>}
          </li>
        ))}
      </ul>
      {!known.length && <p className="dim">I know only the words that stand on signs most often. None of these is one of them.</p>}
    </>
  )
}

/* ---------- before it leaves ---------- */
/** He sees the picture exactly as it would be sent, and can rub out more with his finger. */
function Blot({
  shot,
  care,
  question,
  onSend,
  onClose,
}: {
  shot: Shot
  care: Exclude<Care, { how: 'never' }>
  question: (photo?: { type: 'image/jpeg'; data: string }) => OnlineQuestion
  onSend: (x: OnlineQuestion) => void
  onClose: () => void
}) {
  /** He would rather cover it himself than send a picture that is nearly black. */
  const [alone, setAlone] = useState(false)
  const how = alone ? 'self' : care.how === 'self' ? 'shut' : care.how
  const open = useMemo(() => (alone || care.how === 'clear' ? undefined : care.how === 'rest' ? care.open : []), [alone, care])
  const [looked, setLooked] = useState(false)
  const [rubs, setRubs] = useState<number[][]>([])
  const el = useRef<HTMLCanvasElement>(null)
  const down = useRef(false)
  useEffect(() => {
    const c = el.current
    if (!c) return
    const made = cover(
      shot.canvas,
      care.bars.map((s) => s.box),
      rubs,
      open,
    )
    c.width = made.width
    c.height = made.height
    c.getContext('2d')?.drawImage(made, 0, 0)
  }, [shot, care, rubs, open])
  const at = (e: React.PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect()
    return [((e.clientX - r.left) * shot.canvas.width) / r.width, ((e.clientY - r.top) * shot.canvas.height) / r.height]
  }
  const words = [...new Set(care.bars.map((s) => SECRET[s.what]))]
  const few = open && open.length < 4
  const now = question().now
  return (
    <Sheet title="Send this picture?" onClose={onClose}>
      <p className="lead">
        {how === 'self'
          ? 'I could not read all of it. Cover names and numbers with your finger first. A square code can hold your name too.'
          : how === 'shut'
            ? 'I could not read this one, so all of it is covered. If it is a sign or a menu, show it. Cover names and numbers with your finger first.'
            : how === 'rest'
              ? `I could not read all of it for certain. So I covered everything but the words that can harm nobody.${few ? ' That leaves too little to send. Take the picture again from closer, or cover it yourself.' : ''}`
              : `${words.length ? `I have blacked out ${words.join(', ')}.` : 'I found nothing private on it.'} I can miss something, and a square code can hold your name too. Rub with your finger over whatever else nobody should see.`}
      </p>
      <canvas
        ref={el}
        className="a-blot"
        aria-label="The picture as it would be sent"
        onPointerDown={(e) => {
          down.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          const p = at(e)
          setRubs((r) => [...r, p])
        }}
        onPointerMove={(e) => {
          if (!down.current) return
          const p = at(e)
          setRubs((r) => [...r.slice(0, -1), [...(r.at(-1) ?? []), ...p]])
        }}
        onPointerUp={() => {
          down.current = false
        }}
        onPointerCancel={() => {
          down.current = false
        }}
      />
      {rubs.length > 0 && (
        <button type="button" className="quiet" onClick={() => setRubs((r) => r.slice(0, -1))}>
          Take back the last stroke
        </button>
      )}
      {(how === 'rest' || how === 'shut') && (
        <button type="button" className="quiet" onClick={() => setAlone(true)}>
          Show it all, I cover it with my finger
        </button>
      )}
      {how === 'self' && (
        <label className="a-count">
          <input type="checkbox" checked={looked} onChange={(e) => setLooked(e.target.checked)} />I have looked: no name and no number of
          mine is open, and it is no identity card
        </label>
      )}
      <p className="dim">
        This picture goes, with the date and time on this phone, {stamp(now)}, and a mark of your trip, so that the server knows you may
        ask. Nothing of what I read goes. It goes to the server of this app and from there to Anthropic, who can keep it for 30 days. The
        place and the time in the file stay here.
      </p>
      <button
        type="button"
        className="btn wide main"
        disabled={few || (how === 'self' && !looked)}
        onClick={async () => {
          const c = el.current
          if (c) onSend(question({ type: 'image/jpeg', data: await jpeg(c) }))
        }}
      >
        Send it like this
      </button>
      <button type="button" className="btn wide" onClick={onClose}>
        No, keep it here
      </button>
    </Sheet>
  )
}
const SECRET: Record<Secret['what'], string> = {
  pnr: 'the PNR',
  aadhaar: 'the Aadhaar number',
  phone: 'phone numbers',
  card: 'the card number',
  mail: 'the mail address',
  upi: 'the UPI name',
  name: 'names',
  code: 'booking numbers and codes',
  doubt: 'words I was not sure of',
}
