import { useEffect, useMemo, useRef, useState } from 'react'
import { saved, setOps, type Trip, useChecks, useLive, useOnline, useTrip } from '../companion/store'
import { big } from '../core/backup'
import { BAG } from '../core/bag'
import { duration, now, prettyDate, rehearsalOffset } from '../core/clock'
import { db, whyNot } from '../core/db'
import { inr, TAGS } from '../core/money'
import { setDelay } from '../core/planner'
import { hand } from '../journey/handoff'
import { tellRide } from '../journey/journeys'
import { Call, Sheet, Top, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { Walker } from '../ui/Walker'
import { AskLine } from './AskLine'
import { answer, moneyKept } from './answer'
import { Look } from './Look'
import { allow, answerOf, clockOf, isNo, isOn, LEFT, mayAsk, noSay, questionOf, send } from './online'
import { openEyes } from './ready'
import type { Act, Answer, OnlineQuestion } from './types'

/** One question and what became of it. The last ones stay until the app is closed. */
interface Turn {
  id: number
  q: string
  a: Answer
  /** What came from outside. It stands under `a` and never in its place. */
  on?: Answer
  /** Why nothing came. */
  no?: string
  /** It was looked up online, or could not be. */
  net?: 'busy' | 'done'
}
const KEEP = 'aw.asked'
const read = (): Turn[] => {
  try {
    return (JSON.parse(sessionStorage.getItem(KEEP) ?? '[]') as Turn[]).map((t) =>
      t.net === 'busy' ? { ...t, net: undefined, no: LEFT } : t,
    )
  } catch {
    return []
  }
}
const write = (t: Turn[]) => {
  try {
    sessionStorage.setItem(KEEP, JSON.stringify(t.slice(0, 12)))
  } catch {
    /* then they are gone with the page */
  }
}

/** The plan counts with a late ride. The same as on its card on the first screen. */
export async function late(t: Trip, leg: string, mins: number, from: 'start' | 'way') {
  const before = t.ops
  if (!(await setOps(setDelay(t.ops, leg, mins, from)))) return
  go('/go')
  toast(`The plan counts with ${duration(mins * 60_000)} now.`, () => setOps(before))
}
/** He is off the bus. Today shows the town he is in now. */
async function amThere(leg: string, town: string) {
  try {
    const back = await tellRide(BAG, leg, 'there')
    go('/go')
    toast(`Good. You are in ${town} now.`, back)
  } catch (e) {
    toast(whyNot(e), undefined, true)
  }
}
/** Opens the place where he says yes. Nothing is changed, paid or sent by an answer itself. */
export function doer(t: Trip, pay: (a: Extract<Act, { do: 'money' }>) => void, online: () => void) {
  return (a: Act) => {
    if (a.do === 'change') {
      hand(a.change)
      go('/change')
    } else if (a.do === 'open') go(a.to)
    else if (a.do === 'money') pay(a)
    else if (a.do === 'online') online()
    else if (a.do === 'late') late(t, a.leg, a.mins, a.from)
    else if (a.do === 'there') amThere(a.leg, a.town)
    else if (a.do === 'copy')
      navigator.clipboard?.writeText(a.text).then(
        () => toast('Copied.'),
        () => toast(a.text),
      )
  }
}
const wayTo = (a: Extract<Act, { do: 'way' }>) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.lat != null && a.lng != null ? `${a.lat},${a.lng}` : a.words)}`

/** "If you mean …:" stands small above, so that a guess is seen as one. Of a long answer only the first step is large. */
function Told({ text, head }: { text: string; head?: boolean }) {
  const [, label = '', said = text] = text.match(/^(If you mean ".+?":) ([\s\S]+)$/) ?? []
  const [, first = said, rest = ''] = (head && said.length > 90 && said.match(/^(.{12,}?[.?!]) ([\s\S]+)$/)) || []
  return (
    <>
      {label && <span className="a-if">{label} </span>}
      {first}
      {rest && <span className="a-rest"> {rest}</span>}
    </>
  )
}
export function Said({ a, onAct, small, canAsk }: { a: Answer; onAct: (a: Act) => void; small?: boolean; canAsk?: boolean }) {
  const nobody = a.from.some((f) => f.kind === 'none')
  const acts = a.acts.filter((x) => x.act.do !== 'online' || canAsk)
  return (
    <>
      <p className={small ? 'a-say small' : 'a-say'}>
        <Told text={a.say} head />
      </p>
      {a.more && (
        <ul className="a-more">
          {a.more.map((m) => (
            <li key={m}>
              <Told text={m} />
            </li>
          ))}
        </ul>
      )}
      {acts.length > 0 && (
        <div className="a-acts">
          {acts.map(({ label, act }, i) => {
            const cls = `btn${i ? '' : ' main'}`
            if (act.do === 'call')
              return (
                <Call key={label} number={act.number}>
                  {label}
                </Call>
              )
            if (act.do === 'web' || act.do === 'way')
              return (
                <a key={label} className={cls} href={act.do === 'web' ? act.url : wayTo(act)} target="_blank" rel="noreferrer">
                  {label}
                </a>
              )
            return (
              <button key={label} type="button" className={cls} onClick={() => onAct(act)}>
                {label}
              </button>
            )
          })}
        </div>
      )}
      <p className="a-from" data-sure={a.sure && !nobody}>
        {!a.sure && !nobody && a.from.length > 0 && <b>Not sure. Check it. </b>}
        {a.from.map((f, i) => (
          <span key={f.kind === 'web' ? f.url : f.kind === 'phone' ? f.what : f.kind}>
            {i > 0 && ', '}
            {f.kind === 'phone' ? (
              `${i ? '' : 'From '}${f.what}`
            ) : f.kind === 'web' ? (
              <a href={f.url} target="_blank" rel="noreferrer">
                {f.what}, looked up at {clockOf(f.at)}
              </a>
            ) : f.kind === 'net' ? (
              `Made online at ${clockOf(f.at)} from the lines you sent. No page says it.`
            ) : (
              'Nobody has checked this, so I do not guess.'
            )}
          </span>
        ))}
      </p>
    </>
  )
}

/** What came from outside, under the answer of the phone. */
function Outside({ a, no, onAct, small }: { a?: Answer; no?: string; onAct: (a: Act) => void; small?: boolean }) {
  if (!a) return no ? <p className="a-no">{no}</p> : null
  const nobody = a.from.some((f) => f.kind === 'none')
  return (
    <div className="a-online">
      <p className="kicker">Looked up online</p>
      <Said a={nobody ? { ...a, from: [] } : a} onAct={onAct} small={small} />
    </div>
  )
}

/** What he paid, filled in from his words or from a bill. It is written down when he says so. */
export function Pay({
  it,
  onClose,
  onKept,
  onUndo,
}: {
  it: Extract<Act, { do: 'money' }>
  onClose: () => void
  onKept?: (sum: { amount: number; tag: string; note: string }) => void
  onUndo?: () => void
}) {
  const [amount, setAmount] = useState(it.amount ? String(it.amount) : '')
  const [tag, setTag] = useState<string>(it.tag)
  const [note, setNote] = useState(it.note)
  return (
    <Sheet title="Write it down" onClose={onClose}>
      <form
        className="a-pay"
        onSubmit={async (e) => {
          e.preventDefault()
          const n = Number(amount)
          if (!(n > 0)) return toast('Write what you spent.')
          const play = rehearsalOffset() ? { play: true as const } : {}
          let key: number | undefined
          const ok = await saved(async () => {
            key = (await db.money.add({ at: now(), amount: n, tag, note: note.trim(), cash: it.cash ?? true, ...play })) as number
          })
          if (!ok) return
          onClose()
          onKept?.({ amount: n, tag, note: note.trim() })
          toast(`${inr(n)} on ${tag.toLowerCase()}`, () => {
            if (key !== undefined) saved(() => db.money.delete(key as number)).then((gone) => gone && onUndo?.())
          })
        }}
      >
        <label>
          <span>Rupees</span>
          <input
            className="a-sum"
            inputMode="decimal"
            value={amount}
            placeholder="₹"
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </label>
        <div className="seg wrap">
          {TAGS.map((x) => (
            <button type="button" key={x} aria-pressed={tag === x} onClick={() => setTag(x)}>
              {x}
            </button>
          ))}
        </div>
        <label>
          <span>What for</span>
          <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="submit" className="btn wide main">
          Save
        </button>
      </form>
    </Sheet>
  )
}

/** "Mon 4 Jan, 11:20" */
export const stamp = (now: string) => `${prettyDate(now.slice(0, 10))}, ${now.slice(11, 16)}`
/** He reads what would leave the phone before it leaves. */
function MaySend({ x, onYes, onClose }: { x: OnlineQuestion; onYes: () => void; onClose: () => void }) {
  return (
    <Sheet title="Look it up online?" onClose={onClose}>
      <p className="lead">This leaves your phone, and nothing else:</p>
      <ul className="a-leaves">
        <li>
          <b>{x.q}</b>
        </li>
        {x.facts.map((f) => (
          <li key={f}>{f}</li>
        ))}
        <li>The date and time on this phone: {stamp(x.now)}</li>
        <li>A mark of your trip, so that the server knows you may ask</li>
      </ul>
      <p className="dim">
        What you type goes as it is, also a name or a hotel. I cover only numbers, codes and mail addresses that I recognise. From your plan
        I add no name, ticket number, hotel or phone number, and no photo. It goes to the server of this app and from there to Anthropic,
        who makes the answer and can keep the question for 30 days.
      </p>
      <button
        type="button"
        className="btn wide main"
        onClick={() => {
          allow(true)
          onYes()
        }}
      >
        Yes, and do not ask me again for questions
      </button>
      <p className="dim">Then you do not see this page any more before a question goes. You can take that back on the Ask page.</p>
      <button type="button" className="btn wide" onClick={onYes}>
        Only this once
      </button>
    </Sheet>
  )
}

/** Things worth asking right now. They change with the day, so the page is never a blank box. */
function ideas(t: Trip): string[] {
  const ride = t.bookings.find((b) => b.departs > t.now)
  const soon = ride && ride.departs - t.now < 20 * 3600_000
  if (t.phase === 'before')
    return ['When do I have to leave?', 'What do I still have to do?', 'What is the first day like?', 'Which tickets are missing?']
  return [
    soon ? 'When do I have to leave?' : 'When is my next ride?',
    'Where do I sleep tonight?',
    'What can I see here?',
    soon ? 'I missed my train' : 'I am ill, one more day here',
    'How much did I spend?',
    'Is my next ticket booked?',
  ]
}

export default function AskView() {
  const t = useTrip()
  const checks = useChecks()
  // His papers belong to him, so there is one store for all journeys.
  const held = useLive(() => big.papers.toArray())
  const papers = useMemo(() => new Set(held?.flatMap((p) => (p.number.trim() || p.fileIds.length ? p.label : []))), [held])
  const online = useOnline()
  const [turns, set] = useState<Turn[]>(read)
  const [shot, show] = useState<File | null>(null)
  const [pay, setPay] = useState<{ it: Extract<Act, { do: 'money' }>; turn?: Turn } | null>(null)
  const [asking, setAsking] = useState<Turn | null>(null)
  const [net, setNet] = useState(false)
  /** He has said: do not ask me again. */
  const [free, setFree] = useState(mayAsk)
  const here = useRef<{ lat: number; lng: number } | undefined>(undefined)
  const id = useRef(Math.max(0, ...turns.map((x) => x.id)))
  const flight = useRef<AbortController | null>(null)
  useEffect(() => write(turns), [turns])
  useEffect(() => {
    if (online) isOn().then(setNet)
    else setNet(false)
    const stop = new AbortController()
    const id = setTimeout(() => openEyes(stop.signal), 2500)
    // Only if he has allowed it before. A question is no moment to be asked for more.
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state !== 'granted') return
        navigator.geolocation.getCurrentPosition(
          (g) => {
            here.current = { lat: g.coords.latitude, lng: g.coords.longitude }
          },
          () => {},
          { maximumAge: 300_000, timeout: 8000 },
        )
      })
      .catch(() => {})
    return () => {
      clearTimeout(id)
      stop.abort()
    }
  }, [online])
  // Only when he leaves. A signal that goes is told by `send`.
  useEffect(() => () => flight.current?.abort(), [])

  const put = (x: Turn) => set((l) => [x, ...l.filter((y) => y.id !== x.id)].sort((a, b) => b.id - a.id))
  const ask = (q: string) => {
    const r = answer(q, t, { here: here.current, checks, papers })
    if ('change' in r) {
      hand(r.change)
      return go('/change')
    }
    show(null)
    put({ id: ++id.current, q, a: r.answer })
    scrollTo({ top: 0, behavior: 'smooth' })
  }
  const look = async (turn: Turn) => {
    setAsking(null)
    flight.current?.abort()
    const stop = new AbortController()
    flight.current = stop
    const still = { ...turn, no: undefined, net: undefined }
    put({ ...still, net: 'busy' })
    const not = (no: string) => {
      put({ ...still, no })
      toast(no)
    }
    try {
      const b = await send(questionOf(turn.q, t), stop.signal)
      if (isNo(b)) return not(noSay(b))
      put({ ...still, on: answerOf(b, t), net: 'done' })
    } catch {
      // He stopped it himself, or something is broken. Only the second needs a word.
      if (stop.signal.aborted) put(still)
      else not(noSay({ error: 'busy' }))
    }
  }
  const acts = (turn: Turn) => (a: Act) => {
    // "Did you mean this?" is asked right here.
    const again = a.do === 'open' ? a.to.match(/^\/ask\?q=(.+)$/)?.[1] : undefined
    if (again) return ask(decodeURIComponent(again))
    doer(
      t,
      (it) => setPay({ it, turn }),
      () => {
        if (mayAsk()) look(turn)
        else setAsking(turn)
      },
    )(a)
  }

  // Said elsewhere, answered here. The address forgets it, or Back would ask again.
  const first = useRef(ask)
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('q')?.trim()
    if (!q) return
    history.replaceState(history.state, '', location.pathname)
    first.current(q)
  }, [])

  const [now1, ...before] = turns
  return (
    <main className="page ask-page">
      <Top title="Ask Musafir" up="/go" />
      <AskLine label="Ask anything, or say what has changed" hint="Ask me anything" big onSay={ask} onPhoto={show} />
      {shot ? (
        <Look
          key={`${shot.name}${shot.lastModified}${shot.size}`}
          file={shot}
          t={t}
          net={net}
          checks={checks}
          onPay={(it) => setPay({ it })}
          onClose={() => show(null)}
        />
      ) : now1 ? (
        <section className="a-card" key={now1.id} aria-live="polite" data-net={now1.net}>
          <p className="a-q">{now1.q}</p>
          <Said a={now1.a} onAct={acts(now1)} canAsk={net && !now1.net} />
          <Outside a={now1.on} no={now1.no} onAct={acts(now1)} />
          {now1.net === 'busy' && (
            <p className="a-busy" role="status">
              <Walker walking size={54} />
              <span>Looking it up. This can take a minute.</span>
              <button type="button" className="quiet" onClick={() => flight.current?.abort()}>
                Stop
              </button>
            </p>
          )}
        </section>
      ) : (
        <section className="a-first">
          <p className="lead">Ask in your own words: English, हिन्दी, मराठी. Or show me a ticket, a menu or a sign.</p>
        </section>
      )}
      {!shot && free && (
        <div className="a-free">
          <p>Online questions go out without asking you first, just as you type them.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              allow(false)
              setFree(false)
              toast('From now on you see every question before it goes.')
            }}
          >
            Ask me first again
          </button>
        </div>
      )}
      {!shot && (
        <div className="a-ideas">
          {ideas(t)
            .filter((q) => q !== now1?.q)
            .slice(0, now1 ? 3 : 6)
            .map((q) => (
              <button type="button" key={q} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
        </div>
      )}
      {!shot && before.length > 0 && (
        <details className="a-before">
          <summary>You asked before: {before.length}</summary>
          {before.map((x) => (
            <article key={x.id}>
              <p className="a-q">{x.q}</p>
              <Said a={x.a} onAct={acts(x)} small />
              <Outside a={x.on} no={x.no} onAct={acts(x)} small />
            </article>
          ))}
          <button type="button" className="quiet" onClick={() => set([])}>
            Forget them
          </button>
        </details>
      )}
      {!shot && (
        <p className="dim a-note">
          {!online
            ? 'No signal. I answer from what is saved on this phone.'
            : net
              ? `I answer from what is saved on this phone. ${free ? 'Only if you tap "Look it up online", a question goes out.' : 'Only if you say so, I look something up online.'}`
              : 'I answer from what is saved on this phone. Looking things up online is not switched on.'}{' '}
          <a {...link('/help')}>In danger? Help is here.</a>
        </p>
      )}
      {/* A bill that is written down goes away. Lying there with its button, it would be written down twice. */}
      {pay && (
        <Pay
          it={pay.it}
          onClose={() => setPay(null)}
          onKept={(sum) => {
            // The question "Shall I write it down?" is answered. Standing there, it would be written down twice.
            if (pay.turn) put({ ...pay.turn, a: moneyKept(sum) })
            else if (shot) show(null)
          }}
          onUndo={() => pay.turn && put(pay.turn)}
        />
      )}
      {asking && (
        <MaySend
          x={questionOf(asking.q, t)}
          onYes={() => {
            setFree(mayAsk())
            look(asking)
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </main>
  )
}
