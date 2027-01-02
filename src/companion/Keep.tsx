import { type ReactNode, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { openEyes, seesAlone } from '../ask/ready'
import {
  backupName,
  big,
  gotOf,
  holds,
  type Inside,
  type Opened,
  openBackup,
  packBackup,
  type RestoreResult,
  restore,
  wasHere,
} from '../core/backup'
import { BAG } from '../core/bag'
import { istDate, istToMs, now, rehearsalOffset, setRehearsal } from '../core/clock'
import { newRecoveryCode } from '../core/crypto'
import { stillNews } from '../core/days'
import { askToPersist, db, endRehearsal, keep, kvGet, notKept, storageRoom, whyNot } from '../core/db'
import { copyPages } from '../core/journal'
import { letNewIn, offlineState, onOffline, packWorld } from '../core/offline'
import { isOlder, packBack, readPackFile, savePack } from '../core/pack'
import { type Server, serverStatus } from '../core/sync'
import type { TripPack } from '../core/types'
import { offerBack } from '../journey/drop'
import type { ProofBox } from '../record/back'
import { burnLink } from '../ui/burn'
import { shareOrSave, Top, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { TripContext, useLive } from './store'

export const useOffline = () => useSyncExternalStore(onOffline, offlineState)

/** What lies in the box of a journey he made himself. */
const OWN_ROWS: [string, string, string][] = [
  ['/change', 'Change the plan', 'Days, places, rides, the last day'],
  ['/lists', 'Lists', 'Bag, permits, tonight, tomorrow'],
  ['/tickets', 'Tickets', 'Every ride, and what you booked'],
  ['/money', 'Money', 'Spent against budget'],
  ['/body', 'Body', 'Sleep, water, food, energy'],
  ['/papers', 'Papers', 'ID, people, bank'],
  ['/keep', 'Keep it safe', 'Backup and offline'],
  ['/paper', 'Paper card', 'For when the phone is dead'],
  ['/j', 'My journeys', 'All of them, also the deleted ones'],
  ['/new', 'Plan another journey', 'From words, a photo or a PDF'],
  ['/', 'The world', 'Walk through all 28'],
]
export function More() {
  const off = useOffline()
  const permits = useContext(TripContext)?.pack.permits.length
  const rows: [string, string, string][] = BAG
    ? OWN_ROWS.map((r) => (r[0] === '/lists' && !permits ? [r[0], r[1], 'Bag, tonight, tomorrow'] : r))
    : [
        ['/plan', 'The road', 'Every day, one after the other'],
        ['/change', 'Change the plan', 'Days, places, rides, the last day'],
        ['/lists', 'Lists', 'Bag, permits, tonight, tomorrow'],
        ['/tickets', 'Tickets', 'What to book and when it opens'],
        ['/body', 'Body', 'Sleep, water, food, energy'],
        ['/money', 'Money', 'Spent against budget'],
        ['/papers', 'Papers', 'ID, people, bank'],
        ['/keep', 'Keep it safe', 'Backup, offline, rehearsal'],
        ['/paper', 'Paper card', 'For when the phone is dead'],
        ['/truth', 'The truth', 'What this plan cannot promise'],
        ['/j', 'My journeys', 'The ones you made yourself, also the deleted ones'],
        ['/new', 'Plan another journey', 'From words, a photo or a PDF'],
        ['/', 'The world', 'Walk through all 28'],
      ]
  return (
    <main className="page">
      <Top title="The box" />
      {off.fresh && (
        <button type="button" className="btn wide main" onClick={letNewIn}>
          A newer version is ready. Open it
        </button>
      )}
      <ul className="more">
        {rows.map(([to, t, s]) => (
          <li key={to}>
            <a {...(to === '/' ? burnLink('/', () => import('../world/World')) : link(to))}>
              <b>{t}</b>
              <span>{s}</span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  )
}

/**
 * Set while a backup is coming in. If it is still there when the app opens, the phone was switched off in the middle.
 * A backup fills every box, so the mark is the same on every page.
 */
const HALF = 'aawara.restoring'
const half = (on: boolean) => {
  try {
    if (on) localStorage.setItem(HALF, '1')
    else localStorage.removeItem(HALF)
  } catch {
    /* only a reminder */
  }
}
const wasCut = () => {
  try {
    return localStorage.getItem(HALF) === '1'
  } catch {
    return false
  }
}
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
/** "Your trip, your 2 own journeys, 14 tickets and 3 journal pages" */
function inWords({ trip, own, tickets, pages, files }: Inside): string {
  const all = [
    trip && 'your trip',
    own && (own === 1 ? 'your own journey' : `your ${own} own journeys`),
    tickets && many(tickets, 'ticket'),
    pages && many(pages, 'journal page'),
    files && many(files, 'photo or file', 'photos and files'),
  ].filter((x) => typeof x === 'string')
  const last = all.pop()
  if (!last) return 'Nothing yet'
  const say = all.length ? `${all.join(', ')} and ${last}` : last
  return say[0]?.toUpperCase() + say.slice(1)
}

const BACKUP = 'aawara-backup-file'
/** `onBack`: something has come in. */
export function BackupIn({ children, onBack }: { children?: ReactNode; onBack?: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState('')
  const [cut, setCut] = useState(wasCut)
  const [left, setLeft] = useState('')
  const [proof, setProof] = useState<ProofBox | null>(null)
  const check = opened?.check
  const look = async (f: File, c: string) => {
    setBusy('Reading every page of it')
    setProof(null)
    setOpened(null)
    // The packed record is a ZIP. It comes back through the same door.
    if (
      (await f
        .slice(0, 2)
        .text()
        .catch(() => '')) === 'PK'
    ) {
      const { openProof } = await import('../record/back')
      const box = await openProof(f, BAG || 'trip').catch(() => null)
      if (box) {
        setProof(box)
        return setBusy('')
      }
    }
    setOpened(
      await openBackup(f, c || null).catch(() => ({
        check: {
          ok: false,
          locked: false,
          madeAt: 0,
          counts: { pages: 0, files: 0, tickets: 0 },
          damaged: [],
          fatal: 'This file could not be read.',
        },
        rows: {},
        files: [],
      })),
    )
    setBusy('')
  }
  const take = (f: File) => {
    setFile(f)
    setCode('')
    setLeft('')
    look(f, '')
  }
  const taker = useRef(take)
  taker.current = take
  useEffect(() => {
    const on = (e: Event) => taker.current((e as CustomEvent<File>).detail)
    window.addEventListener(BACKUP, on)
    return () => window.removeEventListener(BACKUP, on)
  }, [])
  const bring = async (o: Opened) => {
    setBusy('Bringing it back. Keep this open')
    half(true)
    /** What came in, and what of it did not. `out`: whole journeys that found no room. */
    const tell = async (r: RestoreResult, out = '') => {
      await copyPages().catch(() => {})
      onBack?.()
      toast(
        wasHere(r)
          ? 'Everything in this backup is already on this phone. Nothing was changed.'
          : r.pages || r.files || r.tickets || r.own || !r.noPlan
            ? `Back: ${many(r.pages, 'page')}, ${many(r.files, 'file')}. Tickets: ${r.tickets}.${r.own ? ` Own journeys: ${r.own}.` : ''}${r.noPlan ? ' Now load the trip file, and you will see them.' : ''}`
            : 'Nothing in this backup could be read any more. Try an older one.',
      )
      setLeft(
        [
          out,
          r.left &&
            `${many(r.left, 'photo or file', 'photos and files')} did not fit or could not be read.${out ? '' : ' Every page and ticket is back. Free some space, then bring the same backup back again: it goes on from there.'}`,
          (r.away ?? 0) > 0 && `${many(r.away ?? 0, 'line')} of money or body that you deleted on this phone stayed away.`,
          r.noPlan &&
            'The trip file inside this backup is damaged. Load the trip file by itself, with the button for it, or try an older backup.',
        ]
          .filter(Boolean)
          .join(' '),
      )
      if (!r.left && !out) setFile(null)
    }
    try {
      const r = await restore(o)
      half(false)
      setCut(false)
      await tell(r)
    } catch (e) {
      const r = gotOf(e)
      if (r) await tell(r, whyNot(e))
      else toast(notKept(e) ? whyNot(e) : 'That did not work. Nothing was deleted. Try again.')
    }
    setBusy('')
  }
  const bringRecord = async (b: ProofBox) => {
    setBusy('Counting every photo and reel. Keep this open')
    try {
      const { bringProof } = await import('../record/back')
      const r = await bringProof(b, (n, of) => setBusy(`${n + 1} of ${of}. Keep this open`))
      toast(
        r.came
          ? `Back in your record: ${r.came}.`
          : r.had && !r.bad && !r.left
            ? 'All of it is in your record already.'
            : 'Nothing came in.',
      )
      setLeft(
        [
          r.left && `${many(r.left, 'file')} found no room. Free some space, then bring the same file back again.`,
          r.bad &&
            `${many(r.bad, 'file')} did not match the seal in the log, so ${r.bad === 1 ? 'it was' : 'they were'} not brought in. ${r.bad === 1 ? 'It lies' : 'They lie'} in the file as before.`,
        ]
          .filter(Boolean)
          .join(' '),
      )
      setFile(null)
      setProof(null)
    } catch (e) {
      toast(notKept(e) ? whyNot(e) : 'That did not work. Nothing was deleted. Try again.')
    }
    setBusy('')
  }
  return (
    <>
      {cut && !file && (
        <p className="warn">
          The last time a backup came in, the app was closed in the middle. Nothing is broken. Bring the same file back again: it goes on
          from there.
        </p>
      )}
      <label className="btn wide">
        {children ?? 'Bring a backup back'}
        <input
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) take(f)
          }}
        />
      </label>
      {busy && <p>{busy}</p>}
      {left && <p className="warn">{left}</p>}
      {file && proof && (
        <div className="block">
          <p className="big">
            Your record: {many(proof.photos, 'photo')} and {many(proof.reels, 'reel')}
          </p>
          <p>Each comes back with its time, its place and its seal. Nothing on this phone is deleted.</p>
          <button
            type="button"
            className="btn wide main"
            disabled={Boolean(busy) || !proof.cards.length}
            onClick={() => bringRecord(proof)}
          >
            Bring it back
          </button>
        </div>
      )}
      {file && check && (
        <div className="block">
          {check.locked && (
            <form
              className="spend"
              onSubmit={(e) => {
                e.preventDefault()
                look(file, code)
              }}
            >
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Recovery code"
                aria-label="Recovery code"
                autoCapitalize="characters"
                autoComplete="off"
              />
              <button type="submit" className="btn main">
                Unlock
              </button>
            </form>
          )}
          {check.fatal ? (
            <p className="warn">{check.fatal}</p>
          ) : (
            <>
              <p className="big">{inWords({ trip: Boolean(check.trip), own: check.own ?? 0, ...check.counts })}</p>
              <p className="dim">Made {made(new Date(check.madeAt).toISOString())}</p>
              {check.without && (
                <p>This is a small copy. {many(check.without, 'photo or voice note', 'photos and voice notes')} are not in it.</p>
              )}
              {check.damaged.length > 0 && (
                <p className="warn">Part of this backup is damaged: {check.damaged.join(', ')}. Everything else can come back.</p>
              )}
              <p>
                Nothing on this phone is deleted. If both have the same page, the newer words win and the others are kept as an older
                version. If both have another number for the same paper, or another hotel for the same night, you will see both.
              </p>
              <button type="button" className="btn wide main" disabled={Boolean(busy)} onClick={() => opened && bring(opened)}>
                Bring it back
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}

export function Keep() {
  const off = useOffline()
  const [eyes, setEyes] = useState<boolean | null>(null)
  const [fetching, setFetching] = useState(false)
  useEffect(() => {
    seesAlone().then(setEyes)
  }, [])
  // The same file comes out wherever it is made, so there is one code and one date for it. They stand with the big trip.
  const code = useLive(async () => ((await big.kv.get('recovery')) ?? (await db.kv.get('recovery')))?.v as string | undefined)
  const lastBackup = useLive(async () => (await big.kv.get('backupAt'))?.v as number | undefined)
  const [inside, setInside] = useState<Inside | null>(null)
  const count = () => void holds().then(setInside, () => {})
  const [busy, setBusy] = useState(false)
  const [room, setRoom] = useState<Awaited<ReturnType<typeof storageRoom>>>(null)
  const [kept, setKept] = useState<boolean | null>(null)
  const [lost, setLost] = useState('')
  const [server, setServer] = useState<Server | null>(null)
  const [when, setWhen] = useState('2027-01-02T04:10')
  useEffect(() => {
    holds().then(setInside, () => {})
    storageRoom().then(setRoom)
    askToPersist().then(setKept)
    serverStatus().then(setServer)
  }, [])
  const out = async (small: boolean) => {
    setBusy(true)
    setLost('')
    try {
      const { file, lost, missing } = await packBackup(code || null, big, small)
      const r = await shareOrSave(file, backupName(now()).replace('.aawara', small ? '-small.aawara' : '.aawara'), 'Aawara backup')
      const gone = [
        lost.length &&
          `${many(lost.length, 'file')} on this phone can no longer be read and ${lost.length === 1 ? 'is' : 'are'} not in the backup: ${lost.slice(0, 5).join(', ')}.`,
        missing.length && `The phone could not read this, and it is not in the backup: ${missing.join(', ')}.`,
      ].filter(Boolean)
      if (gone.length) setLost(`${gone.join(' ')} Keep your older backups.`)
      if (r !== 'cancelled') {
        // The file is out. That the phone has no room to note the date does not change that.
        if (!small) await keep(() => big.kv.put({ k: 'backupAt', v: Date.now() }), big).catch(() => {})
        toast(r === 'shared' ? 'Sent. Now it lives in two places.' : 'Saved to Downloads. Now send it to someone, or to your Drive.')
      }
    } catch {
      toast('The backup could not be made. Free some space and try again.')
    }
    setBusy(false)
  }
  return (
    <main className="page">
      <Top title="Keep it safe" up="/more" />
      <button type="button" className="btn wide main tall" disabled={busy} onClick={() => out(false)}>
        {busy ? 'Packing everything' : 'Back up everything'}
      </button>
      {lost && <p className="warn">{lost}</p>}
      {inside && <p>{inWords(inside)}.</p>}
      <p className="dim">The photos and films of your record are not in it. Pack those on the record page.</p>
      <p className="dim">
        {lastBackup ? `Last one ${made(new Date(lastBackup).toISOString())}. ` : 'Never backed up. '}
        Send it to your own Drive or to someone you trust.
      </p>
      <button type="button" className="btn wide" disabled={busy} onClick={() => out(true)}>
        Small copy, without photos and voice
      </button>
      <p className="dim">Every word, ticket and paper. Small enough for a bad line, so send one every few days.</p>
      <section className="block">
        <h3>Lock the backup</h3>
        {code ? (
          <>
            <p className="code">{code}</p>
            <p>Copy this onto paper. Without it a locked backup cannot be opened by anyone, you included.</p>
            <button
              type="button"
              className="quiet"
              onClick={() => Promise.all([big, db].map((d) => d.kv.delete('recovery'))).catch((e) => toast(whyNot(e)))}
            >
              Stop locking
            </button>
          </>
        ) : (
          <>
            <p>A backup holds your tickets, papers and drafts. Lock it if you send it through anyone else.</p>
            <button
              type="button"
              className="btn wide"
              onClick={() => keep(() => big.kv.put({ k: 'recovery', v: newRecoveryCode() }), big).catch((e) => toast(whyNot(e)))}
            >
              Make a recovery code
            </button>
          </>
        )}
      </section>
      <BackupIn onBack={count} />
      <section className="block">
        <h3>Without signal</h3>
        <dl className="facts">
          <dt>Companion</dt>
          <dd>
            {!off.supported
              ? 'This browser cannot work offline. Use Chrome.'
              : off.core
                ? 'Ready. Try it in airplane mode now.'
                : 'Not ready yet. Stay online a moment.'}
          </dd>
          <dt>Photos</dt>
          <dd>
            {eyes === null
              ? 'Looking.'
              : eyes
                ? 'Tickets and signs are read without signal.'
                : 'The part that reads tickets and signs is not here yet. About 5 MB, once.'}
          </dd>
          <dt>World</dt>
          <dd>{off.world >= 1 ? 'All 28 states are on this phone.' : `${Math.round(off.world * 100)}% on this phone.`}</dd>
          <dt>Your data</dt>
          <dd>
            {kept
              ? 'The phone has promised not to clear it.'
              : 'The phone may clear it if space runs out. Install the app and back up often.'}
          </dd>
          {room && (
            <>
              <dt>Space</dt>
              <dd>
                {room.usedMB} MB used by this app.{' '}
                {room.freeMB === null
                  ? 'How much is left stands in the settings of the phone.'
                  : `${room.freeMB > 1000 ? `${Math.round(room.freeMB / 1000)} GB` : `${room.freeMB} MB`} free.`}
              </dd>
            </>
          )}
        </dl>
        {eyes === false && off.core && (
          <button
            type="button"
            className="btn wide"
            disabled={fetching}
            onClick={async () => {
              setFetching(true)
              await openEyes(new AbortController().signal, true)
              const there = await seesAlone()
              setEyes(there)
              setFetching(false)
              toast(there ? 'It reads pictures without signal now.' : 'It did not come through. Try again with a better signal.')
            }}
          >
            {fetching ? 'It is coming. Keep this open.' : 'Get it now'}
          </button>
        )}
        {off.world < 1 && off.core && (
          <button
            type="button"
            className="btn wide"
            onClick={() => packWorld().then(() => toast('Packing the world. Keep this open on Wi-Fi.'))}
          >
            Pack the whole world too
          </button>
        )}
      </section>
      <section className="block">
        <h3>Sync and publishing</h3>
        <p className="big">{server?.sync ? 'Sync is on' : 'Sync is off'}</p>
        <p>
          {server?.sync
            ? 'Your phone and laptop share one encrypted copy. The server cannot read it.'
            : 'Everything lives only on this phone. That is fine: back up instead.'}
        </p>
        <p className="big">{server?.publish ? 'Publishing is on' : 'Publishing is off'}</p>
        <p>
          {server?.publish
            ? 'Pages you mark go to the public road once you have left the state for a day.'
            : 'Pages you mark wait here. Nobody can see them yet.'}
        </p>
        <a {...link('/keep/sync')} className="btn wide">
          {server?.sync || server?.publish ? 'Sync now' : 'How to turn them on'}
        </a>
      </section>
      {!BAG && (
        <>
          <section className="block">
            <h3>Rehearse</h3>
            <p>
              Pretend it is another moment and see what the app would tell you. Ticks, water, sleep and money written down here are thrown
              away. Tickets, pages and changes to the plan are real.
            </p>
            <label className="field">
              Moment, in Indian time
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn wide"
              onClick={() => {
                const [d = '', h = ''] = when.split('T')
                if (!d) return
                setRehearsal(istToMs(d, h))
                go('/go')
                location.reload()
              }}
            >
              Go to that moment
            </button>
          </section>
          <section className="block">
            <h3>Trip pack</h3>
            <PackIn label="Load a newer plan" />
            <PackBack />
          </section>
        </>
      )}
    </main>
  )
}

/** A damaged file says what is wrong with it. A full phone says that. */
export const packSay = (e: unknown) => (notKept(e) || !(e as Error)?.message ? whyNot(e) : (e as Error).message)
/** `over`: he has changed the plan on this phone, and this file knows nothing of it. */
interface Waiting {
  pack: TripPack
  over: boolean
}
let asked: Waiting | null = null
const askers = new Set<() => void>()
const ask = (p: Waiting | null) => {
  asked = p
  for (const f of askers) f()
}
/** Every trip file comes in through here. An older one waits until he has said yes, and so does one that would undo what he changed himself. */
export async function takeIn(p: TripPack, say: string) {
  const mine = (await kvGet<TripPack>('pack'))?.mine !== undefined
  if (mine || (await isOlder(p))) return ask({ pack: p, over: mine })
  await savePack(p)
  go('/go', true)
  toast(say)
}
const made = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
export function OlderPlan() {
  const w = useSyncExternalStore(
    (f) => {
      askers.add(f)
      return () => askers.delete(f)
    },
    () => asked,
  )
  if (!w) return null
  const p = w.pack
  return (
    <section className="block warn-block older-plan">
      {w.over ? (
        <p>
          You have changed your plan on this phone. This one was made {made(p.builtAt)} and does not know that. If you take it, your own
          changes are gone from the plan. Tickets, pages, pictures and money stay. You can go back under Keep it safe.
        </p>
      ) : (
        <p>This plan was made {made(p.builtAt)}. It is older than the one on this phone.</p>
      )}
      <div className="row wrap">
        <button type="button" className="btn main" onClick={() => ask(null)}>
          Keep the one I have
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            savePack(p)
              .then(() => {
                ask(null)
                toast(w.over ? 'The new plan is in use now.' : 'The older plan is in use now.')
              })
              .catch((e) => toast(packSay(e)))
          }
        >
          {w.over ? 'Take the new one' : 'Use the older one'}
        </button>
      </div>
    </section>
  )
}
/** What of his did not fit the new plan. It stays until he has read it, so a killed tab cannot swallow it. */
export function PackNews() {
  const all = useLive(async () => (await kvGet<string[]>('packNews')) ?? [])
  const news = all?.filter((n) => stillNews(n, istDate(now())))
  if (!news?.length) return null
  return (
    <section className="block warn-block pack-news">
      <h3>The new plan is here. Look at this</h3>
      <ul>
        {news.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <button type="button" className="btn wide" onClick={() => db.kv.delete('packNews').catch((e) => toast(whyNot(e)))}>
        I have read it
      </button>
    </section>
  )
}
function PackBack() {
  const was = useLive(async () => (await kvGet<{ pack: TripPack }>('packBefore'))?.pack.builtAt ?? null)
  if (!was) return null
  return (
    <>
      <button
        type="button"
        className="btn wide"
        onClick={() =>
          packBack()
            .then(() => {
              go('/go')
              toast('Your old plan is back. Tickets and pages came along.')
            })
            .catch((e) => toast(packSay(e)))
        }
      >
        Back to the plan before this one
      </button>
      <p className="dim">Made {made(was)}. You can go forward again the same way.</p>
    </>
  )
}

export function PackIn({ label, main }: { label: string; main?: boolean }) {
  return (
    <label className={main ? 'btn wide main' : 'btn wide'}>
      {label}
      <input
        type="file"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          // He took the wrong one of two buttons. The file knows what it is, so the other one takes it.
          const first = await f
            .slice(0, 7)
            .text()
            .catch(() => '')
          if (first === 'AAWARA1' || first.startsWith('PK')) return window.dispatchEvent(new CustomEvent(BACKUP, { detail: f }))
          try {
            await takeIn(await readPackFile(f), 'The trip is on this phone.')
          } catch (err) {
            toast(packSay(err))
          }
        }}
      />
    </label>
  )
}

/** This bar is the one part that stands on every page, so the way back to a journey that was just deleted is offered from here. */
export function RehearsalBar() {
  useEffect(offerBack, [])
  if (!rehearsalOffset()) return null
  return (
    <button
      type="button"
      className="rehearsal"
      onClick={async () => {
        await endRehearsal().catch(() => {})
        setRehearsal(null)
        location.reload()
      }}
    >
      Rehearsal. Tap to come back to today.
    </button>
  )
}

export function Install() {
  const [ev, setEv] = useState<(Event & { prompt: () => Promise<void> }) | null>(null)
  const [hide, setHide] = useState(false)
  const installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches
  useEffect(() => {
    const f = (e: Event) => {
      e.preventDefault()
      setEv(e as never)
    }
    window.addEventListener('beforeinstallprompt', f)
    return () => window.removeEventListener('beforeinstallprompt', f)
  }, [])
  if (installed || hide || !ev) return null
  return (
    <div className="install">
      <span>Put this on your home screen, so it opens without signal.</span>
      <button type="button" className="btn main" onClick={() => ev.prompt().then(() => setHide(true))}>
        Install
      </button>
      <button type="button" className="quiet" onClick={() => setHide(true)}>
        Later
      </button>
    </div>
  )
}
