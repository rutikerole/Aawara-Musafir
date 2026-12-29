import { useCallback, useEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import { daysBetween, prettyDate } from '../core/clock'
import { db, isQuotaError, type JournalRow } from '../core/db'
import { addFile, openEntry, revisions, type SaveState, saveEntry, writeWal } from '../core/journal'
import { mayPublish, privacyWarnings } from '../core/publish'
import type { StateCode } from '../core/types'
import { FileImg, useFileUrl } from '../ui/FileView'
import { shrinkPhoto } from '../ui/image'
import { Sheet, Top, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { Matchstick, Walker } from '../ui/Walker'
import { useLive, useTrip } from './store'

/** One question a day, so the page is never blank. Chosen by date, so it stays the same all day. */
const ASKS = [
  'Who did you talk to today?',
  'What did it smell like?',
  'What did you eat, and who made it?',
  'What was the first thing you heard this morning?',
  'What scared you a little?',
  'What would you steal from this place?',
  'What did the light do at five o’clock?',
  'What did you get wrong?',
  'Which stranger will you remember?',
  'What did you carry today that you did not need?',
  'What did the window show you?',
  'What is the word you learnt?',
  'When did you laugh?',
  'What did silence sound like here?',
]

function Match({ done, now, hot }: { done: boolean; now: boolean; hot: string }) {
  return (
    <svg viewBox="0 0 24 92" aria-hidden="true">
      {done ? (
        <>
          <path d="M10.4 90V44h3.4v46z" fill="var(--wood)" />
          <path d="M10.4 46V22q-.4-9 5.6-12l1.8 3q-4 2.5-4 9v24z" fill="#17110f" stroke="var(--ash)" strokeWidth=".8" />
          <circle cx="12" cy="70" r="5.5" fill={hot} />
        </>
      ) : (
        <>
          <path d="M10.4 90V18h3.4v72z" fill="var(--wood)" />
          <ellipse cx="12.1" cy="16" rx="4.3" ry="6.2" fill="#f0432a" />
          {now && <path className="match-fire" d="M12 0c5 7 7 10 7 15a7 7 0 0 1-14 0c0-4 3-6 7-15z" fill="#ffb21a" />}
          {now && <path d="M12 8c2 3 3 5 3 7.5a3 3 0 0 1-6 0c0-2 1.5-4 3-7.5z" fill="#fff6df" />}
        </>
      )}
    </svg>
  )
}

/** Twenty-eight days, twenty-eight matches. A written day is a burnt match in the colour of its state. */
function Tray({ written }: { written: Set<string> }) {
  const t = useTrip()
  const days = t.plan.days.slice(0, 28)
  const burnt = days.filter((d) => written.has(d.date)).length
  return (
    <section className="burnt-box" aria-label={`${burnt} of 28 matches burnt`}>
      <p>
        <b>{burnt}</b> {burnt === 1 ? 'match' : 'matches'} burnt, {28 - burnt} still whole
      </p>
      <div className="burnt-box-in">
        {days.map((d, i) => {
          const done = written.has(d.date)
          const now = d.date === t.today
          const states = d.type === 'trip' ? d.src.states : []
          const say = `Day ${i + 1}, ${prettyDate(d.date)}${done ? ', written' : now ? ', today' : ''}`
          return d.date <= t.today ? (
            <a key={d.date} href={`/journal/${d.date}`} onClick={link(`/journal/${d.date}`).onClick} aria-label={say}>
              <Match done={done} now={now} hot={STATES[states.at(-1) ?? 'MH'].inks.hot} />
            </a>
          ) : (
            <span key={d.date} title={say}>
              <Match done={done} now={now} hot={STATES[states.at(-1) ?? 'MH'].inks.hot} />
            </span>
          )
        })}
      </div>
    </section>
  )
}

export function Journal() {
  const t = useTrip()
  const pages = useLive(() => db.journal.orderBy('id').toArray()) ?? []
  const written = pages.filter((p) => p.text.trim() || p.photos.length || p.voice.length || p.title.trim())
  const today = written.find((p) => p.id === t.today)
  return (
    <main className="page">
      <Top title="Journal" />
      {t.phase !== 'after' && (
        <a {...link(`/journal/${t.today}`)} className="btn wide main tall">
          {today ? 'Go on writing today' : 'Write today'}
        </a>
      )}
      <Tray written={new Set(written.map((p) => p.id))} />
      {written.length === 0 ? (
        <div className="empty">
          <p className="big">No page yet.</p>
          <p>One line is enough. {ASKS[0]}</p>
        </div>
      ) : (
        <ul className="pages">
          {[...written].reverse().map((p) => (
            <li key={p.id}>
              <a {...link(`/journal/${p.id}`)} style={ink(p.states)}>
                {p.photos[0] && <FileImg id={p.photos[0].fileId} alt="" />}
                <span className="page-no">{p.day > 0 ? p.day : '·'}</span>
                <b>{p.title || p.text.split('\n')[0]?.slice(0, 60) || 'A page without words'}</b>
                <small>
                  {prettyDate(p.id)}
                  {p.publishedAt ? ' · public' : ''}
                </small>
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

const ink = (states: StateCode[]) => {
  const i = STATES[states.at(-1) ?? 'MH'].inks
  return {
    ['--sky' as string]: i.sky,
    ['--hot' as string]: i.hot,
    ['--land' as string]: i.land,
    ['--deep' as string]: i.deep,
    ['--key' as string]: i.key,
  }
}

function Voice({ id, seconds, onRemove }: { id: string; seconds: number; onRemove?: () => void }) {
  const f = useFileUrl(id)
  return (
    <div className="voice">
      {f.url ? (
        // biome-ignore lint/a11y/useMediaCaption: his own voice note, he can write the words beside it
        <audio controls src={f.url} preload="metadata" />
      ) : (
        <span>{f.missing ? 'This recording is not on this phone.' : 'Opening'}</span>
      )}
      <small>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </small>
      {onRemove && (
        <button type="button" className="quiet" onClick={onRemove}>
          Remove
        </button>
      )}
    </div>
  )
}

function Recorder({ onSaved }: { onSaved: (fileId: string, seconds: number) => void }) {
  const rec = useRef<{ r: MediaRecorder; at: number } | null>(null)
  const [secs, setSecs] = useState<number | null>(null)
  useEffect(() => {
    if (secs === null) return
    const id = setInterval(() => rec.current && setSecs(Math.round((Date.now() - rec.current.at) / 1000)), 500)
    return () => clearInterval(id)
  }, [secs])
  useEffect(() => () => rec.current?.r.stop(), [])
  if (typeof MediaRecorder === 'undefined') return null
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 })
      const at = Date.now()
      const id = crypto.randomUUID()
      const parts: Blob[] = []
      // Written to disk every few seconds, so a call or a dead battery costs seconds, not the story.
      r.ondataavailable = async (e) => {
        if (!e.data.size) return
        parts.push(e.data)
        const blob = new Blob(parts, { type: r.mimeType })
        const first = parts.length === 1
        await db.files
          .put({ id, name: 'voice', type: r.mimeType, size: blob.size, addedAt: at, blob })
          .catch(() => toast('No room for more recording.'))
        if (first) onSaved(id, 0)
      }
      r.onstop = () => {
        for (const tr of stream.getTracks()) tr.stop()
        const s = Math.max(1, Math.round((Date.now() - at) / 1000))
        setTimeout(() => onSaved(id, s), 80)
        rec.current = null
        setSecs(null)
      }
      r.start(4000)
      rec.current = { r, at }
      setSecs(0)
    } catch {
      toast('The microphone is not allowed. Turn it on in the browser settings.')
    }
  }
  return secs === null ? (
    <button type="button" className="btn" onClick={start}>
      Speak
    </button>
  ) : (
    <button type="button" className="btn alarm" onClick={() => rec.current?.r.stop()}>
      Stop {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
    </button>
  )
}

const SAID: Record<SaveState, string> = {
  saved: 'Saved on this phone',
  saving: 'Saving',
  'words-only': 'The phone is full. Your words are safe, new photos are not.',
  'only-in-memory': 'NOT SAVED. The phone is full. Copy your words out now.',
}

export function Page({ date }: { date: string }) {
  const t = useTrip()
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date)
  const pd = t.plan.days.find((d) => d.date === date)
  const last = [...t.plan.days].reverse().find((d) => d.type === 'trip' && d.date <= date)
  const states = pd?.type === 'trip' ? pd.src.states : last?.type === 'trip' ? last.src.states.slice(-1) : []
  const [entry, setEntry] = useState<JournalRow | null>(null)
  const [save, setSave] = useState<SaveState>('saved')
  const [reading, setReading] = useState(false)
  const [old, setOld] = useState(false)
  const cur = useRef<JournalRow | null>(null)
  const timer = useRef(0)
  const area = useRef<HTMLTextAreaElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: a page is opened once per date
  useEffect(() => {
    if (!valid) return
    let on = true
    openEntry(date, daysBetween(t.pack.startDate, date) + 1, states, Date.now()).then(({ entry: e, rescued }) => {
      if (!on) return
      cur.current = e
      setEntry(e)
      if (rescued) toast('Brought back what you were writing.')
      if (e.text && date !== t.today) setReading(true)
    })
    return () => {
      on = false
    }
  }, [date])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const e = cur.current
    if (e) setSave(await saveEntry(e))
  }, [])

  const change = useCallback(
    (patch: Partial<JournalRow>, atOnce = false) => {
      const e = cur.current
      if (!e) return
      const next = { ...e, ...patch, rev: e.rev + 1, updatedAt: Date.now() }
      cur.current = next
      setEntry(next)
      const held = writeWal({
        id: next.id,
        text: next.text,
        title: next.title,
        rev: next.rev,
        at: next.updatedAt,
        day: next.day,
        states: next.states,
      })
      setSave((s) => (held ? (s === 'only-in-memory' ? 'saving' : s === 'words-only' ? s : 'saving') : s))
      clearTimeout(timer.current)
      if (atOnce) return flush()
      timer.current = window.setTimeout(flush, 350)
    },
    [flush],
  )

  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && flush()
    const guard = (e: BeforeUnloadEvent) => {
      if (save === 'only-in-memory') e.preventDefault()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', guard)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', guard)
      flush()
    }
  }, [flush, save])

  // biome-ignore lint/correctness/useExhaustiveDependencies: grow with the words
  useEffect(() => {
    const a = area.current
    if (!a) return
    a.style.height = 'auto'
    a.style.height = `${a.scrollHeight + 8}px`
  }, [entry?.text, reading])

  if (!valid)
    return (
      <main className="page">
        <Top title="No such page" up="/journal" />
        <p className="lead">Pages are named by their date.</p>
      </main>
    )
  if (!entry)
    return (
      <main className="page">
        <Matchstick left={1} label="Opening the page" />
      </main>
    )

  const addPhotos = async (files: File[]) => {
    const got: JournalRow['photos'] = []
    try {
      for (const f of files) got.push({ fileId: await addFile(await shrinkPhoto(f), 'photo.jpg'), caption: '' })
    } catch (e) {
      toast(isQuotaError(e) ? 'The phone is full. This photo was not kept. Your words are safe.' : 'That photo could not be read.')
    }
    if (got.length) change({ photos: [...(cur.current?.photos ?? []), ...got] }, true)
  }
  const pub = mayPublish(entry, t.plan, t.now)
  const ask = ASKS[Math.abs(daysBetween('2026-01-01', date)) % ASKS.length]

  if (reading)
    return (
      <main className="page story" style={ink(entry.states)}>
        <Top title={prettyDate(date)} up="/journal" />
        <Story entry={entry} />
        <div className="row">
          {date <= t.today && (
            <button type="button" className="btn" onClick={() => setReading(false)}>
              Change it
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (entry.publishedAt) return change({ publishedAt: null }, true)
              if (!pub.ok) return toast(pub.why)
              const w = privacyWarnings(`${entry.title} ${entry.text} ${entry.photos.map((p) => p.caption).join(' ')}`)
              if (w.length && !confirm(`This page may contain ${w.join(' and ')}. Let people read it anyway?`)) return
              change({ publishedAt: Date.now() }, true)
              toast('Marked for the public road.')
            }}
          >
            {entry.publishedAt ? 'Make it private again' : 'Let people read this'}
          </button>
        </div>
        {!pub.ok && !entry.publishedAt && <p className="dim">{pub.why}</p>}
      </main>
    )

  return (
    <main className="page write" style={ink(entry.states)}>
      <Top
        title={entry.day > 0 && entry.day <= t.pack.days.length ? `Day ${entry.day}` : prettyDate(date)}
        up="/journal"
        right={
          <button type="button" className="quiet" onClick={() => flush().then(() => setReading(true))}>
            See the page
          </button>
        }
      />
      <p className={`save sv-${save}`} role="status">
        {SAID[save]}
      </p>
      {save === 'only-in-memory' && (
        <button
          type="button"
          className="btn wide alarm"
          onClick={() =>
            navigator.clipboard.writeText(`${entry.title}\n\n${entry.text}`).then(() => toast('Copied. Paste it in a message to yourself.'))
          }
        >
          Copy my words
        </button>
      )}
      <input
        className="title"
        value={entry.title}
        placeholder="A name for today"
        aria-label="Title"
        onChange={(e) => change({ title: e.target.value })}
      />
      <textarea
        ref={area}
        className="words"
        value={entry.text}
        placeholder={ask}
        aria-label="Your thoughts"
        onChange={(e) => change({ text: e.target.value })}
      />
      {entry.photos.map((p, i) => (
        <figure key={p.fileId} className="mine">
          <FileImg id={p.fileId} alt={p.caption || 'Your photo'} />
          <input
            value={p.caption}
            placeholder="Say something about it"
            aria-label="Caption"
            onChange={(e) => change({ photos: entry.photos.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)) })}
          />
          <button type="button" className="quiet" onClick={() => change({ photos: entry.photos.filter((_, j) => j !== i) }, true)}>
            Remove
          </button>
        </figure>
      ))}
      {entry.voice.map((v) => (
        <Voice
          key={v.fileId}
          id={v.fileId}
          seconds={v.seconds}
          onRemove={() => change({ voice: entry.voice.filter((x) => x.fileId !== v.fileId) }, true)}
        />
      ))}
      <div className="row tools">
        <label className="btn">
          Photo
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              addPhotos([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
        <Recorder
          onSaved={(fileId, seconds) => {
            const v = cur.current?.voice ?? []
            change(
              {
                voice: v.some((x) => x.fileId === fileId)
                  ? v.map((x) => (x.fileId === fileId ? { ...x, seconds } : x))
                  : [...v, { fileId, seconds }],
              },
              true,
            )
          }}
        />
        <button type="button" className="btn" onClick={() => setOld(true)}>
          Older versions
        </button>
      </div>
      {old && <Versions id={entry.id} onClose={() => setOld(false)} onPick={(text, title) => change({ text, title }, true)} />}
    </main>
  )
}

function Versions({ id, onClose, onPick }: { id: string; onClose: () => void; onPick: (text: string, title: string) => void }) {
  const list = useLive(() => revisions(id), [id]) ?? []
  return (
    <Sheet title="Older versions" onClose={onClose}>
      {!list.length && <p>Nothing older yet. When you delete a lot at once, what was there is kept here.</p>}
      {list.map((r) => (
        <div key={r.key} className="option">
          <span className="dim">{new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
          <p>{r.text.slice(0, 220)}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onPick(r.text, r.title)
              onClose()
              toast('Brought back. The other text is kept too.')
            }}
          >
            Bring this back
          </button>
        </div>
      ))}
    </Sheet>
  )
}

/** The finished page: printed like the label of the place, his line running under the words. */
export function Story({ entry }: { entry: JournalRow }) {
  const s = STATES[entry.states.at(-1) ?? 'MH']
  const paras = entry.text.split(/\n{2,}/).filter((p) => p.trim())
  const [first, ...rest] = entry.photos
  return (
    <article className="story-in">
      <header>
        <span className="own" lang={s.lang}>
          {s.own}
        </span>
        <h1>{entry.title || (entry.day > 0 ? `Day ${entry.day}` : prettyDate(entry.id))}</h1>
        <div className="story-sun" />
        <Walker size={92} />
      </header>
      {first && (
        <figure>
          <FileImg id={first.fileId} alt={first.caption || 'Photo from this day'} />
          {first.caption && <figcaption>{first.caption}</figcaption>}
        </figure>
      )}
      {paras.map((p, i) => {
        const ph = rest[i]
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of a finished page
          <div key={i}>
            <p className={i === 0 ? 'first' : ''}>{p}</p>
            {ph && (
              <figure>
                <FileImg id={ph.fileId} alt={ph.caption || 'Photo from this day'} />
                {ph.caption && <figcaption>{ph.caption}</figcaption>}
              </figure>
            )}
          </div>
        )
      })}
      {rest.slice(paras.length).map((p) => (
        <figure key={p.fileId}>
          <FileImg id={p.fileId} alt={p.caption || 'Photo from this day'} />
          {p.caption && <figcaption>{p.caption}</figcaption>}
        </figure>
      ))}
      {entry.voice.map((v) => (
        <Voice key={v.fileId} id={v.fileId} seconds={v.seconds} />
      ))}
      {!entry.text && !entry.photos.length && (
        <p>
          <button type="button" className="quiet" onClick={() => go('/journal')}>
            This page has no words yet.
          </button>
        </p>
      )}
    </article>
  )
}
