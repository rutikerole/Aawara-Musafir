import { type ReactNode, useEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import { useScene } from '../companion/stage'
import { istDate, istTime, prettyDate } from '../core/clock'
import { notKept, storageRoom, whyNot } from '../core/db'
import type { StateCode } from '../core/types'
import { Sheet, shareOrSave, Top, toast } from '../ui/kit'
import { link } from '../ui/router'
import {
  ANY,
  type Book,
  dropProof,
  finishOld,
  mega,
  missing,
  opensOn,
  type Proof,
  setPlace,
  setWitness,
  type Tally,
  tally,
  uncounted,
  useBook,
  type Witness,
} from './book'
import { Print } from './Print'
import { Eye, inksOf, Match, NotKept, Own, Shoot, Stamp, useKeeping, usePicture } from './parts'
import { FILMING, RULES, type Rule } from './rules'

type Towns = Partial<Record<StateCode, string>>
interface Made {
  title: string
  say?: string
  files: { name: string; blob: Blob }[]
  look?: 'image' | 'video'
}
const Rules = ({ list }: { list: Rule[] }) => (
  <ul>
    {list.map((r) => (
      <li key={r.text}>
        {r.text}{' '}
        {r.url && (
          <a href={r.url} target="_blank" rel="noreferrer">
            Source
          </a>
        )}
      </li>
    ))}
  </ul>
)
const shortDay = (ms: number) => prettyDate(istDate(ms)).slice(4)

/** One frame in the big picture: empty and waiting, or with what he took. */
function Frame({ of, film, no }: { of: Proof | undefined; film?: boolean; no: number }) {
  const url = usePicture(of?.thumb)
  return (
    <span className={`r-frame ${of ? 'full' : ''}`}>
      {of && url ? <img src={url} alt={film ? 'Your reel' : 'Your photo'} /> : <Eye film={film} />}
      <b>{of ? istTime(of.at) : `${no} ${film ? 'Reel' : 'Photo'}`}</b>
    </span>
  )
}

/** Where he is now: one picture, one button. */
function Here({
  code,
  t,
  journey,
  town,
  place,
  count,
  next,
  onNext,
  onOpen,
}: {
  code: StateCode
  t: Tally
  journey: string
  town?: string
  place: string
  count: string
  /** The state that waits for him after this one. */
  next?: StateCode | undefined
  onNext: () => void
  onOpen: () => void
}) {
  const s = STATES[code]
  const keeping = useKeeping()
  const before = useRef(t.has)
  const [struck, setStruck] = useState(false)
  useEffect(() => {
    if (before.current < 2 && t.has === 2) {
      setStruck(true)
      navigator.vibrate?.([18, 700, 45])
    }
    before.current = t.has
  }, [t.has])
  const want = t.photo.length ? 'video' : 'photo'
  return (
    <section className={`r-here has${t.has} ${struck ? 'struck' : ''}`} style={inksOf(code)}>
      <div className="r-scene">
        <Print code={code} />
        <div className="r-title">
          <h2>
            <Own code={code} />
          </h2>
          <p className="r-slip">
            {s.own !== s.name && <b>{s.name}</b>}
            <span>{place || 'A railway station or the town board'}</span>
          </p>
        </div>
        <button type="button" className="r-frames" onClick={onOpen} aria-label={`Open the box of ${s.name}`}>
          <Frame of={t.photo.at(-1)} no={1} />
          <Frame of={t.video.at(-1)} film no={2} />
        </button>
        {t.has === 2 && <Stamp code={code} small={shortDay(Math.max(...[...t.photo, ...t.video].map((r) => r.at)))} />}
        {struck && (
          <span className="r-strike" aria-hidden="true">
            <Match has={1} />
          </span>
        )}
      </div>
      <span className="r-rough" aria-hidden="true" />
      {keeping ? (
        <p className="r-go busy" role="status">
          <Match has={1} />
          Keeping it. Leave this open.
        </p>
      ) : t.has === 2 ? (
        <button type="button" className="r-go done" onClick={onOpen}>
          <span>
            {s.name} is struck
            <small>{count}. Open the box, make a card</small>
          </span>
        </button>
      ) : (
        <Shoot journey={journey} code={code} town={place || town} kind={want} className="r-go">
          <Eye film={want === 'video'} />
          <span>
            {want === 'photo' ? 'Take the photo' : 'Now a reel'}
            <small>{want === 'photo' ? 'You and the name board' : 'Ten seconds are enough'}</small>
          </span>
        </Shoot>
      )}
      <div className="r-also">
        <Shoot journey={journey} code={code} town={place || town} kind="any" gallery className="r-quiet">
          <span>From the gallery</span>
        </Shoot>
        {t.has === 2 && next ? (
          <button type="button" className="r-quiet" onClick={onNext}>
            <span>Next: {STATES[next].name}</span>
          </button>
        ) : (
          t.has === 2 && (
            <Shoot journey={journey} code={code} town={place || town} kind="photo" className="r-quiet">
              <span>One more photo</span>
            </Shoot>
          )
        )}
      </div>
    </section>
  )
}

/** One of the matchboxes on the wall. */
function Box({
  code,
  t,
  no,
  here,
  day,
  onOpen,
}: {
  code: StateCode
  t: Tally
  /** Its number in the count. Empty for one that is not in it. */
  no: number | ''
  here: boolean
  day?: string
  onOpen: () => void
}) {
  const s = STATES[code]
  const mine = t.photo.at(-1) ?? t.video.at(-1)
  const url = usePicture(mine?.thumb)
  const say =
    t.has === 2
      ? 'photo and reel kept'
      : t.photo.length
        ? 'photo kept, no reel yet'
        : t.video.length
          ? 'reel kept, no photo yet'
          : 'nothing yet'
  return (
    <li>
      <button
        type="button"
        className={`r-box has${t.has} ${here ? 'here' : ''}`}
        style={inksOf(code)}
        onClick={onOpen}
        aria-label={`${s.name}: ${say}`}
      >
        <span className="r-drawer">
          <Match has={t.has} />
        </span>
        <span className="r-sleeve">
          {url ? <img src={url} alt="" /> : <img src={`/prints/${code}-s.webp`} alt="" loading="lazy" decoding="async" className="print" />}
          <i>{no}</i>
          {t.has < 2 && <Own code={code} />}
          {t.has === 1 && <em>{t.photo.length ? 'Reel?' : 'Photo?'}</em>}
          {t.has === 0 && day && <em className="day">{prettyDate(day).slice(4)}</em>}
        </span>
        {t.has === 2 && <Stamp code={code} />}
        <span className="r-rough" />
      </button>
    </li>
  )
}

function Item({ r, name, onCard, onShare }: { r: Proof; name: string; onCard?: () => void; onShare: () => void }) {
  const url = usePicture(r.blob)
  const thumb = usePicture(r.thumb)
  const [bad, setBad] = useState(false)
  const [sure, setSure] = useState(false)
  return (
    <li className="r-item">
      {bad ? (
        <div className="img-gone">
          This browser cannot show it. It is kept.{' '}
          <a href={url} download={r.name}>
            Save the file
          </a>
        </div>
      ) : r.kind === 'photo' ? (
        <img src={url} alt={`${name}, ${istTime(r.at)}`} onError={() => url && setBad(true)} />
      ) : (
        // biome-ignore lint/a11y/useMediaCaption: his own film, there are no words to it
        <video src={url} poster={thumb} controls playsInline preload="metadata" onError={() => url && setBad(true)} />
      )}
      <p>
        <b>
          {prettyDate(istDate(r.at))}, {istTime(r.at)}
        </b>
        {r.from === 'gallery' && ' from the gallery'}
        <br />
        <small>
          {r.spot
            ? `${r.spot.lat.toFixed(4)}, ${r.spot.lng.toFixed(4)}, give or take ${r.spot.acc} m`
            : r.from === 'gallery'
              ? 'No position: it came from the gallery'
              : r.sha
                ? 'The phone gave no position'
                : 'Looking for the position'}
          . {mega(r.size)}. {r.sha ? `Sealed ${r.sha.slice(0, 8)}` : 'Not sealed yet'}
        </small>
      </p>
      <div className="row wrap">
        {onCard && (
          <button type="button" className="btn main" onClick={onCard}>
            Make a card
          </button>
        )}
        <button type="button" className="btn" onClick={onShare}>
          Share
        </button>
        {sure ? (
          <>
            <button type="button" className="btn alarm" onClick={() => dropProof(r.id).then(() => toast('Deleted.'))}>
              Delete for good
            </button>
            <button type="button" className="quiet" onClick={() => setSure(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button type="button" className="quiet" onClick={() => setSure(true)}>
            Delete
          </button>
        )}
      </div>
    </li>
  )
}

const EMPTY: Witness = { name: '', phone: '', line: '' }
/** A stranger who was there too. The words stay on this phone and go only into the packed proof. */
function Witnesses({ list, onKeep }: { list: Witness[]; onKeep: (l: Witness[]) => Promise<unknown> }) {
  const [all, set] = useState<Witness[]>(list.length ? list : [EMPTY])
  const save = () => {
    if (JSON.stringify(all.filter((w) => w.name || w.phone || w.line)) !== JSON.stringify(list))
      onKeep(all).catch((e) => toast(whyNot(e), undefined, true))
  }
  const field = (n: number, k: keyof Witness, label: string, tel = false) => (
    <label className="r-place">
      <span>{label}</span>
      <input
        value={all[n]?.[k] ?? ''}
        type={tel ? 'tel' : 'text'}
        maxLength={k === 'line' ? 200 : 60}
        autoComplete="off"
        onChange={(e) => set(all.map((w, i) => (i === n ? { ...w, [k]: e.target.value } : w)))}
        onBlur={save}
      />
    </label>
  )
  return (
    <details className="r-witness">
      <summary>{list.length ? `Witness: ${list.map((w) => w.name || 'no name').join(', ')}` : 'Did someone see you here?'}</summary>
      <p className="dim">
        Record books ask for two people who are not family. Ask first if you may write down their number. It stays on this phone and goes
        only into your packed proof.
      </p>
      {all.map((_, n) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the list only grows at its end
        <div key={n} className="r-who">
          {field(n, 'name', `Name of witness ${n + 1}`)}
          {field(n, 'phone', 'Phone', true)}
          {field(n, 'line', 'What they saw, in one line')}
        </div>
      ))}
      {all.length < 2 && (
        <button type="button" className="btn wide" onClick={() => set([...all, EMPTY])}>
          One more witness
        </button>
      )}
    </details>
  )
}

function StateSheet({
  code,
  t,
  book,
  journey,
  town,
  count,
  onClose,
  onMade,
}: {
  code: StateCode
  t: Tally
  book: Book
  journey: string
  town?: string
  count: string
  onClose: () => void
  onMade: (m: Made) => void
}) {
  const s = STATES[code]
  const place = book.places[code] ?? town ?? ''
  const [typed, setTyped] = useState(place)
  const all = [...t.photo, ...t.video].sort((a, b) => b.at - a.at)
  const file = (r: Proof) =>
    `aawara-${s.name.toLowerCase().replace(/\s+/g, '-')}.${r.name.split('.').pop() || (r.kind === 'photo' ? 'jpg' : 'mp4')}`
  const card = async (r: Proof) => {
    try {
      const { makeCard } = await import('./card')
      onMade({ title: `${s.name}, your card`, look: 'image', files: [await makeCard(r, place, count)] })
    } catch {
      toast('The card could not be made from this picture.')
    }
  }
  return (
    <Sheet title={s.name} onClose={onClose}>
      <div className="r-sheet" style={inksOf(code)}>
        <label className="r-place">
          <span>Place, as you want it in the log</span>
          <input
            value={typed}
            placeholder="A railway station or the town board"
            maxLength={60}
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => typed.trim() !== place && setPlace(journey, code, typed).catch((e) => toast(whyNot(e), undefined, true))}
          />
        </label>
        <div className="r-two">
          <Shoot journey={journey} code={code} town={place} kind="photo" className="btn main">
            <Eye />
            <span>Photo</span>
          </Shoot>
          <Shoot journey={journey} code={code} town={place} kind="video" className="btn main">
            <Eye film />
            <span>Reel</span>
          </Shoot>
          <Shoot journey={journey} code={code} town={place} kind="any" gallery className="btn">
            <span>Gallery</span>
          </Shoot>
        </div>
        <NotKept />
        {all.length ? (
          <ul className="r-items">
            {all.map((r) => (
              <Item
                key={r.id}
                r={r}
                name={s.name}
                {...(r.kind === 'photo' ? { onCard: () => void card(r) } : {})}
                onShare={() => void shareOrSave(r.blob, file(r), `${s.name}${place ? `, ${place}` : ''}`)}
              />
            ))}
          </ul>
        ) : (
          <p className="dim">The box is closed. One photo opens it, a reel strikes the match.</p>
        )}
        <Witnesses list={book.witness[code] ?? []} onKeep={(l) => setWitness(journey, code, l)} />
        {all.length > 0 && (
          <p className="dim">Share hands the file to WhatsApp, Instagram or YouTube. This app uploads nothing by itself.</p>
        )}
      </div>
    </Sheet>
  )
}

/** What was made is shown first. The tap on Share comes after, because a phone opens its share window only for a fresh tap. */
function MadeSheet({ m, onClose }: { m: Made; onClose: () => void }) {
  const url = usePicture(m.look ? m.files[0]?.blob : null)
  return (
    <Sheet title={m.title} onClose={onClose}>
      {m.look === 'image' && url && <img className="r-made" src={url} alt="The card" />}
      {/* biome-ignore lint/a11y/useMediaCaption: his own film without words */}
      {m.look === 'video' && url && <video className="r-made" src={url} controls playsInline />}
      {m.say && <p>{m.say}</p>}
      {m.files.map((f) => (
        <button key={f.name} type="button" className="btn wide main" onClick={() => void shareOrSave(f.blob, f.name, m.title)}>
          Share or save{m.look ? '' : ` ${f.name}`} · {mega(f.blob.size)}
        </button>
      ))}
    </Sheet>
  )
}

/** Something that takes a while and can be stopped. */
interface Work {
  title: string
  say: string
  left: number
  stop: () => void
  canvas?: HTMLCanvasElement
}
function WorkSheet({ w }: { w: Work }) {
  const spot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (w.canvas && spot.current && !spot.current.contains(w.canvas)) spot.current.replaceChildren(w.canvas)
  }, [w.canvas])
  return (
    <Sheet title={w.title} onClose={w.stop}>
      <div ref={spot} className="r-live" hidden={!w.canvas} />
      <div
        className="r-burn"
        role="progressbar"
        aria-valuenow={Math.round((1 - w.left) * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={w.title}
      >
        <span style={{ width: `${(1 - w.left) * 100}%` }} />
      </div>
      <p>{w.say}</p>
      <button type="button" className="btn wide" onClick={w.stop}>
        Stop
      </button>
    </Sheet>
  )
}

export default function Record({
  journey,
  codes,
  here,
  towns = {},
  days = {},
  home,
  whose = '',
  less,
}: {
  journey: string
  /** The name of the journey. */
  whose?: string
  /** Why the count is smaller than the road is long. */
  less?: string
  codes: StateCode[]
  here?: StateCode
  towns?: Towns
  days?: Partial<Record<StateCode, string>>
  home?: boolean
}): ReactNode {
  const book = useBook(journey)
  const [open, setOpen] = useState<StateCode | null>(null)
  const [made, setMade] = useState<Made | null>(null)
  const [work, setWork] = useState<Work | null>(null)
  const [room, setRoom] = useState<number | null>(null)
  const [films, setFilms] = useState(false)
  useEffect(() => {
    finishOld(journey).catch(() => {})
    storageRoom().then((r) => setRoom(r?.freeMB ?? null))
    setFilms(typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype)
  }, [journey])
  /** The state in the big picture. It stays when its match is struck: that moment is his, and only a tap goes on. */
  const [held, hold] = useState<StateCode | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new day, a new state
  useEffect(() => hold(here ?? null), [here])
  const every = useBook(ANY)
  const first = book ? (codes.find((c) => (tally(book.rows, codes).by.get(c)?.has ?? 0) < 2) ?? codes[0]) : undefined
  const { now, loose } = opensOn(codes, here, held, first)
  useEffect(() => {
    if (!held && now) hold(now)
  }, [held, now])
  useScene(now ? { code: now, walking: false } : null)
  const top = <Top title={`My ${codes.length}`} {...(home ? {} : { up: '/go' })} />
  if (book === undefined) return <main className="page record">{top}</main>
  if (book === null)
    return (
      <main className="page record">
        {top}
        <p className="warn">This browser keeps nothing. Open this page in Chrome, in a normal window.</p>
      </main>
    )
  const t = tally(book.rows, codes)
  /** Left out of the plan later. The picture is still his. */
  const all = uncounted(book.rows, codes)
  const rest = all.filter((c) => c !== loose)
  const off = tally(book.rows, loose ? [...rest, loose] : rest)
  const at = (c: StateCode) => (t.by.get(c) ?? off.by.get(c)) as Tally
  const next = here ? undefined : codes.find((c) => c !== now && at(c).has < 2)
  const whole = every ? tally(every.rows, Object.keys(STATES) as StateCode[]) : null
  const out = missing(codes)
  const count = `${t.full} of ${codes.length}`
  const placeOf = (c: StateCode) => book.places[c] ?? towns[c] ?? ''
  const rows = book.rows.map((r) => ({ ...r, station: placeOf(r.code) || r.station }))
  const photos = rows.filter((r) => r.kind === 'photo' && codes.includes(r.code)).length
  /** Pictures of other journeys, which are not in this box. */
  const others = (every?.rows.length ?? rows.length) - rows.length

  const pack = async () => {
    let stop = false
    const w = (n: number, of: number): Work => ({
      title: 'Packing your proof',
      say: `${Math.min(n + 1, of)} of ${of}. Every file is counted, so that nobody can say it was changed.`,
      left: 1 - n / Math.max(1, of),
      stop: () => {
        stop = true
        setWork(null)
      },
    })
    setWork(w(0, rows.length))
    try {
      const [{ packProof }, { wordsOf }] = await Promise.all([import('./log'), import('./back')])
      const files = await packProof(
        rows,
        codes,
        (n, of) => !stop && setWork(w(n, of)),
        () => stop,
        book.witness,
        undefined,
        await wordsOf(journey).catch(() => []),
        whose,
      )
      setMade({
        title: 'Your proof is packed',
        say: `${files.length > 1 ? `It is too much for one box, so there are ${files.length}. ` : ''}${journey === ANY ? 'Every photo and reel on this phone' : `Every photo and reel of ${whose || 'this journey'}`}, and a log with time, place and seal. Keep it in two places: your cloud, and someone at home.${others ? ` ${others} more ${others === 1 ? 'belongs' : 'belong'} to other journeys and ${others === 1 ? 'is' : 'are'} not in it. Pack those in their own record.` : ''} "Bring a backup back" under Keep it safe puts it on another phone.`,
        files,
      })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast(notKept(e) ? whyNot(e) : 'The box could not be packed. Free some space and try again.')
    } finally {
      setWork(null)
    }
  }
  const film = async () => {
    let stopped = false
    try {
      const { makeFilm } = await import('./film')
      const job = makeFilm(rows, codes, placeOf, count, (left, say) => {
        if (!stopped)
          setWork({
            title: 'Your film',
            say,
            left,
            canvas: job.canvas,
            stop: () => {
              stopped = true
              setWork(null)
              job.stop()
            },
          })
      })
      const f = await job.done
      if (f) setMade({ title: 'Your film', look: 'video', files: [f] })
    } catch {
      toast('This phone could not make the film. Your photos are safe.')
    } finally {
      setWork(null)
    }
  }

  return (
    <main className="page record">
      {top}
      <p className="r-count" data-testid="count">
        <b>{t.full}</b>
        <span>
          of {codes.length} struck
          <small>
            {t.half
              ? `${t.half} more ${t.half === 1 ? 'needs' : 'need'} the other half`
              : t.full
                ? 'Photo and reel, both kept'
                : 'One photo and one reel each'}
          </small>
        </span>
      </p>
      {less && <p className="dim">{less}</p>}
      <NotKept />
      {now && (
        <Here
          key={`here-${now}`}
          code={now}
          t={at(now)}
          journey={journey}
          town={towns[now]}
          place={placeOf(now)}
          count={count}
          next={next}
          onNext={() => next && hold(next)}
          onOpen={() => setOpen(now)}
        />
      )}
      {loose && now === loose && (
        <p className="warn" role="note">
          You are in {STATES[loose].name} now. By your plan it may not count: it takes four hours awake there and one place by daylight.
          Take the photo and the reel all the same, they stay yours.
        </p>
      )}
      <ol className="r-wall" aria-label="All states">
        {loose && <Box key={loose} code={loose} t={at(loose)} no="" here onOpen={() => setOpen(loose)} />}
        {codes.map((c, n) => (
          <Box key={c} code={c} t={at(c)} no={n + 1} here={c === here} day={days[c]} onOpen={() => setOpen(c)} />
        ))}
      </ol>
      {rest.length > 0 && (
        <section className="r-rest">
          <h2>Kept, but not counted</h2>
          <p className="dim">Your plan does not count {rest.length > 1 ? 'these states' : 'this state'} now. The pictures stay yours.</p>
          <ol className="r-wall" aria-label="Not counted">
            {rest.map((c, n) => (
              <Box key={c} code={c} t={at(c)} no={codes.length + n + 1} here={false} onOpen={() => setOpen(c)} />
            ))}
          </ol>
        </section>
      )}
      {journey !== ANY && whole && every && every.rows.length > book.rows.length && (
        <a {...link('/record/all')} className="btn wide tall">
          All my journeys together: {whole.full} of 28
        </a>
      )}
      {rows.length > 0 && (
        <section className="r-make">
          {films && photos > 1 && (
            <button type="button" className="btn wide tall main" onClick={film}>
              Make my film
            </button>
          )}
          <button type="button" className="btn wide tall" onClick={pack}>
            Pack my proof
          </button>
          <p className="dim">
            {mega(t.bytes)} on this phone{room !== null ? `, room for about ${mega(room * 1e6)} more` : ''}. Photos and reels are{' '}
            <b>not in the normal backup</b>: they are too big. "Pack my proof" is their backup, and "Bring a backup back" opens it again. Do
            it whenever there is good Wi-Fi.
          </p>
        </section>
      )}
      <details className="block r-about">
        <summary>About the record</summary>
        <Rules list={RULES} />
        {out.length > 0 && (
          <p>
            This journey has {codes.length} states, not all 28: {out.map((c) => STATES[c].name).join(' and ')}{' '}
            {out.length > 1 ? 'are' : 'is'} missing. Any claim has to say {codes.length}.
          </p>
        )}
        <h3>Filming at a station</h3>
        <Rules list={FILMING} />
        <p className="dim">Looked up on 31 December 2026.</p>
      </details>
      {open && (
        <StateSheet
          key={`box-${open}`}
          code={open}
          t={at(open)}
          book={book}
          journey={journey}
          town={towns[open]}
          count={count}
          onClose={() => setOpen(null)}
          onMade={setMade}
        />
      )}
      {work && <WorkSheet w={work} />}
      {made && <MadeSheet m={made} onClose={() => setMade(null)} />}
    </main>
  )
}
