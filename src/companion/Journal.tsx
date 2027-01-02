import { useCallback, useEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import { BAG, inBag } from '../core/bag'
import { daysBetween, prettyDate } from '../core/clock'
import { db, type JournalRow, keep, layBallast, NoRoom, whyNot } from '../core/db'
import {
  addFile,
  holdPage,
  keepRevision,
  later,
  noteOf,
  oddFile,
  openEntry,
  revisions,
  type SaveState,
  saveEntry,
  writeWal,
} from '../core/journal'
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

/** Every day is a match: twenty-eight on the big trip. A written day is a burnt match in the colour of its state. */
function Tray({ written }: { written: Set<string> }) {
  const t = useTrip()
  const days = BAG ? t.plan.days : t.plan.days.slice(0, 28)
  const burnt = days.filter((d) => written.has(d.date)).length
  return (
    <section className="burnt-box" aria-label={`${burnt} of ${days.length} matches burnt`}>
      <p>
        <b>{burnt}</b> {burnt === 1 ? 'match' : 'matches'} burnt, {days.length - burnt} still whole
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

const NO_MIC: Record<string, string> = {
  NotFoundError: 'This phone has no microphone I can use.',
  NotReadableError: 'Another app is using the microphone. End the call or close it, then tap Speak again.',
  NoRoom: 'The phone is full, so nothing was recorded. Delete a video or two first.',
}
type WhatPage = { id: string; day: number; states: StateCode[] }
function Recorder({ page }: { page: WhatPage }) {
  const rec = useRef<{ r: MediaRecorder; at: number } | null>(null)
  const here = useRef(true)
  const [secs, setSecs] = useState<number | null>(null)
  useEffect(() => {
    if (secs === null) return
    const id = setInterval(() => rec.current && setSecs(Math.round((Date.now() - rec.current.at) / 1000)), 500)
    return () => clearInterval(id)
  }, [secs])
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
      if (rec.current?.r.state === 'recording') rec.current.r.stop()
    }
  }, [])
  if (typeof MediaRecorder === 'undefined') return null
  const start = async () => {
    try {
      if (!(await layBallast())) throw new NoRoom()
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const hush = () => {
        for (const tr of stream.getTracks()) tr.stop()
      }
      // He walked away while the phone was still asking. The microphone must not stay open behind his back.
      if (!here.current) return hush()
      const r = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 })
      const at = Date.now()
      const id = crypto.randomUUID()
      const parts: Blob[] = []
      let kept = 0
      let full = false
      // Written to disk every few seconds, so a call or a dead battery costs seconds, not the story.
      // One write at a time: a slow phone writes less often, but never falls behind.
      let writing: Promise<void> | null = null
      const write = async () => {
        while (kept < parts.length && !full) {
          const n = parts.length
          const blob = new Blob(parts, { type: r.mimeType })
          try {
            await db.files.put({ id, name: 'voice', type: r.mimeType, size: blob.size, addedAt: at, page: page.id, blob })
            if (!kept) land(page, id, 0)
            kept = n
          } catch {
            full = true
            toast(kept ? 'No room for more recording. What you said so far is kept.' : 'No room for a recording. Nothing was kept.')
            if (r.state === 'recording') r.stop()
          }
        }
        writing = null
      }
      const save = () => {
        writing ??= write()
        return writing
      }
      r.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
        save()
      }
      r.onstop = async () => {
        hush()
        const s = Math.max(1, Math.round((Date.now() - at) / 1000))
        rec.current = null
        setSecs(null)
        await save()
        if (kept) await land(page, id, s)
        else if (!full) toast('Nothing was recorded. Tap Speak and try again.')
      }
      r.start(4000)
      rec.current = { r, at }
      setSecs(0)
    } catch (e) {
      const why = e instanceof NoRoom ? 'NoRoom' : (e as Error).name
      toast(NO_MIC[why] ?? 'The microphone is not allowed. Tap the lock beside the address, then Permissions, and allow it.')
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
  slow: 'Your words are safe. The phone is slow right now, so wait with photos.',
  elsewhere: 'Saved. The other text is under Older versions.',
}

// ---------- photos on their way in ----------
// Shrinking takes seconds on a phone. If he leaves the page meanwhile, the photos still have to land on it.
const coming = new Map<string, number>()
// The number is also kept outside this tab: if the phone closes the app halfway, he is told which page to look at.
const openPages = new Map<string, (fileId: string, seconds?: number) => void>()
const COMING = inBag('aawara.coming.')
const tellComing = () => window.dispatchEvent(new Event('photos-coming'))
const note = (id: string, n: number) => {
  try {
    if (n > 0) localStorage.setItem(COMING + id, String(n))
    else localStorage.removeItem(COMING + id)
  } catch {
    /* then he is not told, but nothing else depends on it */
  }
}
/** A photo or a recording finds its page, whether the page is on the screen or not. */
async function land(p: WhatPage, fileId: string, seconds?: number) {
  const open = openPages.get(p.id)
  if (open) return open(fileId, seconds)
  const { entry } = await openEntry(p.id, p.day, p.states, Date.now())
  if (!seconds || !entry.voice.some((v) => v.fileId === fileId && v.seconds !== seconds)) return
  await saveEntry({ ...entry, voice: entry.voice.map((v) => (v.fileId === fileId ? { ...v, seconds } : v)), rev: entry.rev + 1 })
}
async function bringPhotos(p: WhatPage, files: File[]) {
  const count = (n: number) => {
    const left = Math.max(0, (coming.get(p.id) ?? 0) + n)
    coming.set(p.id, left)
    note(p.id, left)
    tellComing()
  }
  count(files.length)
  for (const [i, f] of files.entries()) {
    const which = files.length > 1 ? `Photo ${i + 1} of ${files.length}` : 'This photo'
    try {
      const small = await shrinkPhoto(f)
      const id = await addFile(small, small === f ? f.name : 'photo.jpg', db, p.id)
      await land(p, id)
      const odd = small === f ? await oddFile(f, f.name) : null
      if (odd) toast(odd)
    } catch (e) {
      toast(e instanceof NoRoom ? `The phone is full. ${which} was not kept. Your words are safe.` : `${which}: ${whyNot(e)}`)
    }
    count(-1)
  }
}
/** Photos that were on their way when the phone closed the app. Nobody is carrying them any more. */
function useLostPhotos(id: string): [number, () => void] {
  const [n, set] = useState(0)
  useEffect(() => {
    try {
      if (!coming.get(id)) set(Number(localStorage.getItem(COMING + id) ?? 0))
    } catch {
      /* no second place on this phone */
    }
  }, [id])
  const seen = () => {
    if (!coming.get(id)) note(id, 0)
    set(0)
  }
  return [n, seen]
}
function useComing(id: string) {
  const [n, set] = useState(coming.get(id) ?? 0)
  useEffect(() => {
    const f = () => set(coming.get(id) ?? 0)
    window.addEventListener('photos-coming', f)
    return () => window.removeEventListener('photos-coming', f)
  }, [id])
  return n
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
  // The page is being written in another window. This one only shows it until he says otherwise.
  const [away, setAway] = useState(false)
  const [turn, setTurn] = useState(0)
  const loading = useComing(date)
  const [lost, seenLost] = useLostPhotos(date)
  const mine = useRef(false)
  const cur = useRef<JournalRow | null>(null)
  const timer = useRef(0)
  const area = useRef<HTMLTextAreaElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: a page is opened once per date
  useEffect(() => {
    if (!valid) return
    let on = true
    mine.current = true
    const letGo = holdPage(date, () => {
      clearTimeout(timer.current)
      mine.current = false
      openPages.delete(date)
      setAway(true)
    })
    openEntry(date, daysBetween(t.pack.startDate, date) + 1, states, Date.now()).then(({ entry: e, rescued, state }) => {
      if (!on) return
      cur.current = e
      setEntry(e)
      setSave(state)
      setAway(false)
      if (mine.current)
        openPages.set(date, (fileId, seconds) => {
          const { photos = [], voice = [] } = cur.current ?? {}
          if (seconds === undefined) return change({ photos: [...photos, { fileId, caption: '' }] }, true)
          const there = voice.some((x) => x.fileId === fileId)
          change({ voice: there ? voice.map((x) => (x.fileId === fileId ? { ...x, seconds } : x)) : [...voice, { fileId, seconds }] }, true)
        })
      if (rescued) toast('Brought back what you were writing.')
      if (e.text && date !== t.today) setReading(true)
    })
    return () => {
      on = false
      openPages.delete(date)
      flush().finally(letGo)
    }
  }, [date, turn])

  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const e = cur.current
    if (!e || !mine.current) return
    const s = await saveEntry(e)
    setSave(s)
    if (s === 'slow') timer.current = window.setTimeout(flush, 3000)
    // Something newer was already there: show that, and keep writing on top of it.
    if (s === 'elsewhere') {
      const { entry: now } = await openEntry(e.id, e.day, e.states, Date.now())
      cur.current = now
      setEntry(now)
    }
  }, [])

  const change = useCallback(
    (patch: Partial<JournalRow>, atOnce = false) => {
      const e = cur.current
      if (!e || !mine.current) return
      const next = later(e, patch)
      cur.current = next
      setEntry(next)
      const held = writeWal(noteOf(next))
      // Until the disk has answered, only the second copy may say that something is safe.
      setSave((s) => (s === (held ? 'words-only' : 'only-in-memory') ? s : 'saving'))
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

  if (away)
    return (
      <main className="page story" style={ink(entry.states)}>
        <Top title={prettyDate(date)} up="/journal" />
        <section className="block">
          <p className="big">You are writing this page in another window.</p>
          <button type="button" className="btn wide main" onClick={() => setTurn((n) => n + 1)}>
            Write here instead
          </button>
        </section>
      </main>
    )
  const page = { id: date, day: entry.day, states: entry.states }
  const takeOff = (fileId: string) => {
    const p = entry.photos.find((x) => x.fileId === fileId)
    const v = entry.voice.find((x) => x.fileId === fileId)
    change(
      {
        photos: entry.photos.filter((x) => x.fileId !== fileId),
        voice: entry.voice.filter((x) => x.fileId !== fileId),
        gone: [...(entry.gone ?? []), { fileId, caption: p?.caption ?? '', ...(v ? { seconds: v.seconds } : {}) }],
      },
      true,
    )
  }
  const putBack = (g: NonNullable<JournalRow['gone']>[number]) =>
    change(
      {
        gone: (entry.gone ?? []).filter((x) => x.fileId !== g.fileId),
        ...(g.seconds === undefined
          ? { photos: [...entry.photos, { fileId: g.fileId, caption: g.caption }] }
          : { voice: [...entry.voice, { fileId: g.fileId, seconds: g.seconds }] }),
      },
      true,
    )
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
        title={entry.day > 0 && entry.day <= t.plan.days.length ? `Day ${entry.day}` : prettyDate(date)}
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
          <button type="button" className="quiet" onClick={() => takeOff(p.fileId)}>
            Remove
          </button>
        </figure>
      ))}
      {entry.voice.map((v) => (
        <Voice key={v.fileId} id={v.fileId} seconds={v.seconds} onRemove={() => takeOff(v.fileId)} />
      ))}
      {lost > 0 && !loading && (
        <section className="block">
          <p>
            <b>{lost === 1 ? 'One photo' : `${lost} photos`} did not arrive.</b> The app was closed while{' '}
            {lost === 1 ? 'it was' : 'they were'} coming in. Look which ones are missing above and add them again. They are still in your
            gallery.
          </p>
          <button type="button" className="btn" onClick={seenLost}>
            I have looked
          </button>
        </section>
      )}
      {loading > 0 && (
        <p className="save sv-saving" role="status">
          {loading === 1 ? 'One photo is coming in' : `${loading} photos are coming in`}. You can go on writing, or leave.
        </p>
      )}
      <div className="row tools">
        <label className="btn">
          Photo
          <input
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              bringPhotos(page, [...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        </label>
        <Recorder page={page} />
        <button type="button" className="btn" onClick={() => setOld(true)}>
          Older versions
        </button>
      </div>
      {Boolean(entry.gone?.length) && (
        <details className="gone">
          <summary>Taken off this page: {entry.gone?.length}</summary>
          {entry.gone?.map((g) => (
            <figure key={g.fileId} className="mine">
              {g.seconds === undefined ? (
                <FileImg id={g.fileId} alt={g.caption || 'Removed photo'} />
              ) : (
                <Voice id={g.fileId} seconds={g.seconds} />
              )}
              <div className="row">
                <button type="button" className="btn" onClick={() => putBack(g)}>
                  Put back
                </button>
                <button
                  type="button"
                  className="quiet"
                  onClick={async () => {
                    if (!confirm('Delete this for good? It cannot come back.')) return
                    try {
                      await db.files.delete(g.fileId)
                    } catch (e) {
                      return toast(whyNot(e))
                    }
                    change({ gone: (entry.gone ?? []).filter((x) => x.fileId !== g.fileId) }, true)
                  }}
                >
                  Delete for good
                </button>
              </div>
            </figure>
          ))}
        </details>
      )}
      {old && (
        <Versions
          id={entry.id}
          onClose={() => setOld(false)}
          onPick={async (text, title) => {
            try {
              await keep(() => keepRevision(db, entry, Date.now()))
            } catch {
              return toast('The phone is full, so nothing was changed. What is on the page now would have been lost.')
            }
            change({ text, title }, true)
            toast('Brought back. The other text is kept too.')
          }}
        />
      )}
    </main>
  )
}

function Versions({ id, onClose, onPick }: { id: string; onClose: () => void; onPick: (text: string, title: string) => void }) {
  const list = useLive(() => revisions(id), [id]) ?? []
  return (
    <Sheet title="Older versions" onClose={onClose}>
      {!list.length && <p>Nothing older yet. When you delete or paste over something, what was there is kept here.</p>}
      {list.map((r) => (
        <div key={r.key} className="option">
          <span className="dim">
            {new Date(r.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
          </span>
          <p>{r.text.slice(0, 220)}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              onPick(r.text, r.title)
              onClose()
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
