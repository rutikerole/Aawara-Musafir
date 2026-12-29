import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { type BackupCheck, backupName, makeBackup, openBackup, restore } from '../core/backup'
import { istToMs, now, rehearsalOffset, setRehearsal } from '../core/clock'
import { newRecoveryCode } from '../core/crypto'
import { askToPersist, db, kvGet, kvSet, notKept, storageRoom, whyNot } from '../core/db'
import { letNewIn, offlineState, onOffline, packWorld } from '../core/offline'
import { isOlder, packBack, readPackFile, savePack } from '../core/pack'
import { type Server, serverStatus } from '../core/sync'
import type { TripPack } from '../core/types'
import { Check, shareOrSave, Top, toast } from '../ui/kit'
import { go, link } from '../ui/router'
import { endPlay, useLive } from './store'

export const useOffline = () => useSyncExternalStore(onOffline, offlineState)

export function More() {
  const off = useOffline()
  const rows: [string, string, string][] = [
    ['/lists', 'Lists', 'Bag, permits, tonight, tomorrow'],
    ['/tickets', 'Tickets', 'What to book and when it opens'],
    ['/body', 'Body', 'Sleep, water, food, energy'],
    ['/money', 'Money', 'Spent against budget'],
    ['/papers', 'Papers', 'ID, people, bank'],
    ['/keep', 'Keep it safe', 'Backup, offline, rehearsal'],
    ['/paper', 'Paper card', 'For when the phone is dead'],
    ['/truth', 'The truth', 'What this plan cannot promise'],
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
            <a {...link(to)}>
              <b>{t}</b>
              <span>{s}</span>
            </a>
          </li>
        ))}
      </ul>
    </main>
  )
}

export function BackupIn({ children }: { children?: ReactNode }) {
  const [file, setFile] = useState<File | null>(null)
  const [check, setCheck] = useState<BackupCheck | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const look = async (f: File, c: string) => {
    setBusy(true)
    const o = await openBackup(f, c || null).catch(() => null)
    setCheck(
      o?.check ?? {
        ok: false,
        locked: false,
        madeAt: 0,
        counts: { pages: 0, files: 0, tickets: 0 },
        damaged: [],
        fatal: 'This file could not be read.',
      },
    )
    setBusy(false)
  }
  return (
    <>
      <label className="btn wide">
        {children ?? 'Bring a backup back'}
        <input
          type="file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setFile(f)
            setCode('')
            look(f, '')
          }}
        />
      </label>
      {busy && <p>Reading every page of it</p>}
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
              <p className="big">
                {check.counts.pages} journal pages, {check.counts.files} files, {check.counts.tickets} tickets
              </p>
              <p className="dim">Made {new Date(check.madeAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
              {check.damaged.length > 0 && (
                <p className="warn">Part of this backup is damaged: {check.damaged.join(', ')}. Everything else can come back.</p>
              )}
              <p>
                Nothing on this phone is deleted. If both have the same page, the newer words win and the others are kept as an older
                version.
              </p>
              <button
                type="button"
                className="btn wide main"
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const r = await restore(await openBackup(file, code || null))
                    toast(`Back: ${r.pages} pages, ${r.files} files.`)
                    setFile(null)
                  } catch (e) {
                    toast((e as Error).message || 'That did not work. Nothing was deleted.')
                  }
                  setBusy(false)
                }}
              >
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
  const code = useLive(() => kvGet<string>('recovery'))
  const lastBackup = useLive(() => kvGet<number>('backupAt'))
  const [busy, setBusy] = useState(false)
  const [room, setRoom] = useState<{ usedMB: number; freeMB: number } | null>(null)
  const [kept, setKept] = useState<boolean | null>(null)
  const [server, setServer] = useState<Server | null>(null)
  const [when, setWhen] = useState('2027-01-02T04:10')
  useEffect(() => {
    storageRoom().then(setRoom)
    askToPersist().then(setKept)
    serverStatus().then(setServer)
  }, [])
  return (
    <main className="page">
      <Top title="Keep it safe" up="/more" />
      <button
        type="button"
        className="btn wide main tall"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            const r = await shareOrSave(await makeBackup(code || null), backupName(now()), 'Aawara backup')
            if (r !== 'cancelled') {
              // The file is out. That the phone has no room to note the date does not change that.
              await kvSet('backupAt', Date.now()).catch(() => {})
              toast(r === 'shared' ? 'Sent. Now it lives in two places.' : 'Saved to Downloads. Now send it to someone, or to your Drive.')
            }
          } catch {
            toast('The backup could not be made. Free some space and try again.')
          }
          setBusy(false)
        }}
      >
        {busy ? 'Packing everything' : 'Back up everything'}
      </button>
      <p className="dim">
        {lastBackup ? `Last one ${new Date(lastBackup).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}. ` : 'Never backed up. '}
        Send it to your own Drive or to someone you trust.
      </p>
      <section className="block">
        <h3>Lock the backup</h3>
        {code ? (
          <>
            <p className="code">{code}</p>
            <p>Copy this onto paper. Without it a locked backup cannot be opened by anyone, you included.</p>
            <button type="button" className="quiet" onClick={() => db.kv.delete('recovery').catch((e) => toast(whyNot(e)))}>
              Stop locking
            </button>
          </>
        ) : (
          <>
            <p>A backup holds your tickets, papers and drafts. Lock it if you send it through anyone else.</p>
            <button type="button" className="btn wide" onClick={() => kvSet('recovery', newRecoveryCode()).catch((e) => toast(whyNot(e)))}>
              Make a recovery code
            </button>
          </>
        )}
      </section>
      <BackupIn />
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
                {room.usedMB} MB used, {room.freeMB > 1000 ? `${Math.round(room.freeMB / 1000)} GB` : `${room.freeMB} MB`} free
              </dd>
            </>
          )}
        </dl>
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
      <section className="block">
        <h3>Rehearse</h3>
        <p>
          Pretend it is another moment and see what the app would tell you. Ticks made here are thrown away. Tickets, pages and changes to
          the plan are real.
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
    </main>
  )
}

/** A damaged file says what is wrong with it. A full phone says that. */
export const packSay = (e: unknown) => (notKept(e) || !(e as Error)?.message ? whyNot(e) : (e as Error).message)
let asked: TripPack | null = null
const askers = new Set<() => void>()
const ask = (p: TripPack | null) => {
  asked = p
  for (const f of askers) f()
}
/** Every trip file comes in through here. An older one waits until he has said yes. */
export async function takeIn(p: TripPack, say: string) {
  if (await isOlder(p)) return ask(p)
  await savePack(p)
  go('/go', true)
  toast(say)
}
const made = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
export function OlderPlan() {
  const p = useSyncExternalStore(
    (f) => {
      askers.add(f)
      return () => askers.delete(f)
    },
    () => asked,
  )
  if (!p) return null
  return (
    <section className="block warn-block older-plan">
      <p>This plan was made {made(p.builtAt)}. It is older than the one on this phone.</p>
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
                toast('The older plan is in use now.')
              })
              .catch((e) => toast(packSay(e)))
          }
        >
          Use the older one
        </button>
      </div>
    </section>
  )
}
/** What of his did not fit the new plan. It stays until he has read it, so a killed tab cannot swallow it. */
export function PackNews() {
  const news = useLive(async () => (await kvGet<string[]>('packNews')) ?? [])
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

export function RehearsalBar() {
  if (!rehearsalOffset()) return null
  return (
    <button
      type="button"
      className="rehearsal"
      onClick={async () => {
        await endPlay().catch(() => {})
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

export const Consent = Check
