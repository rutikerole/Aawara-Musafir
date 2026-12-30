import { Component, type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { STATES } from '../atlas/states'
import { backupName, makeBackup } from '../core/backup'
import { duration, isNight, now, prettyDate, rehearsalOffset } from '../core/clock'
import {
  askToPersist,
  clockWentBack,
  endRehearsal,
  layBallast,
  noteClock,
  notKept,
  otherWindowAsleep,
  type Trouble,
  trouble,
  whyNot,
} from '../core/db'
import { allPages, copyPages, rescueAll } from '../core/journal'
import { fetchPack, packLink } from '../core/pack'
import { stateAt } from '../core/planner'
import { replayTyped } from '../core/typed'
import { FileImg } from '../ui/FileView'
import { shareOrSave, Toasts, toast, useTitle } from '../ui/kit'
import { link, usePath } from '../ui/router'
import { Label, Matchstick, Walker } from '../ui/Walker'
import { Fix } from './Fix'
import { Help, Papers, Permits, Rules, TroubleView } from './Help'
import { Journal, Page } from './Journal'
import { BackupIn, Install, Keep, More, OlderPlan, PackIn, PackNews, packSay, RehearsalBar, takeIn } from './Keep'
import { MapView } from './MapView'
import { Now } from './Now'
import { Paper } from './Paper'
import { DayView, PlanView, Truth } from './PlanView'
import { Body, Lists, Money, QuickLog } from './Self'
import { SyncView } from './Sync'
import { setRefused, TripContext, useOnline, useRefused, useTripValue } from './store'
import { Ticket, Tickets } from './Tickets'
import './companion.css'

/** Pages without a heading bar of their own. The others name themselves. */
const TITLES: Record<string, string> = { go: 'Now', map: 'Map' }

/** A scanned code brings a trip in, whether the phone is empty or already holds an older plan. */
function useScannedTrip() {
  const [state, set] = useState<'idle' | 'opening' | string>('idle')
  useEffect(() => {
    let waiting: ReturnType<typeof packLink> = null
    const open = () => {
      if (!waiting) return
      const l = waiting
      set('opening')
      fetchPack(l.id, l.key)
        .then((p) => takeIn(p, 'The trip is on this phone now. It works without signal.'))
        .then(() => {
          waiting = null
          set('idle')
        })
        .catch((e: Error) => {
          if (!(e instanceof TypeError)) waiting = null
          set(e instanceof TypeError ? 'No signal. This opens by itself when there is some.' : packSay(e))
        })
    }
    const look = () => {
      const l = packLink(location.hash)
      if (!l) return
      waiting = l
      // The key opens the whole plan. It leaves the address bar and the history before anything else happens.
      history.replaceState(history.state, '', location.pathname + location.search)
      open()
    }
    look()
    addEventListener('hashchange', look)
    addEventListener('online', open)
    return () => {
      removeEventListener('hashchange', look)
      removeEventListener('online', open)
    }
  }, [])
  return state
}

/** His own pages open without the trip file. They are his, whatever happened to the plan. */
function MyPages() {
  const [pages, set] = useState<Awaited<ReturnType<typeof allPages>>>()
  useEffect(() => {
    allPages().then(set)
  }, [])
  if (!pages?.length) return null
  return (
    <details className="block mine-pages">
      <summary>
        Read your journal: {pages.length} {pages.length === 1 ? 'page' : 'pages'}
      </summary>
      {pages.map((e) => (
        <article key={e.id} className="block">
          <p className="kicker">{prettyDate(e.id)}</p>
          {e.title && <h2>{e.title}</h2>}
          <p style={{ whiteSpace: 'pre-wrap' }}>{e.text}</p>
          {e.photos.map((p) => (
            <FileImg key={p.fileId} id={p.fileId} alt={p.caption || 'Your photo'} />
          ))}
          {e.voice.length > 0 && <p className="dim">{e.voice.length} voice notes. They play once your trip file is loaded.</p>}
        </article>
      ))}
    </details>
  )
}

function Welcome({ state }: { state: string }) {
  return (
    <main className="page welcome">
      <Label size={150} />
      {state === 'opening' ? (
        <>
          <h1>Opening the box</h1>
          <Matchstick left={1} label="Opening" />
        </>
      ) : (
        <>
          <h1>This box belongs to one traveller</h1>
          {state !== 'idle' && <p className="warn">{state}</p>}
          <p className="lead">
            It tells one person where to go next, where to sleep and what to book. No signal needed. Is it yours? Scan the code on your
            laptop, or load the trip file.
          </p>
          <MyPages />
          <PackIn label="Load my trip file" main />
          <BackupIn>Bring back a backup</BackupIn>
          <a {...link('/')} className="btn wide">
            I just want to walk along
          </a>
          <a {...link('/help')} className="quiet">
            Emergency numbers
          </a>
        </>
      )}
    </main>
  )
}

const NO_MEMORY: Record<Trouble, [string, string]> = {
  slow: [
    'The phone is slow to open its memory',
    'Nothing is deleted. Wait a moment, or open it again. If it stays like this, switch the phone off and on.',
  ],
  nothing: [
    'This browser keeps nothing',
    'It may be a private window, or it does not allow a site to save. Open this address in Chrome, in a normal window. What you saved there before is still there.',
  ],
  asleep: [
    'Another window of this app is open',
    'It still runs the older version and holds the memory. Close every other window of this app, then this one goes on by itself.',
  ],
}
/** Never an empty screen. After a few seconds without an answer he reads why, and gets the numbers and his own words. */
function NoMemory() {
  const [why, set] = useState<Trouble | null>(null)
  const asleep = useAsleep()
  useEffect(() => {
    const id = setTimeout(() => trouble().then(set), asleep ? 0 : 3500)
    return () => clearTimeout(id)
  }, [asleep])
  if (!why) return <main className="page" aria-busy="true" />
  const [title, say] = NO_MEMORY[why]
  return (
    <main className="page welcome">
      <Matchstick left={0} label="A burnt match" />
      <h1>{title}</h1>
      <p className="lead">{say}</p>
      <button type="button" className="btn wide main" onClick={() => location.reload()}>
        Open it again
      </button>
      <a {...link('/help')} className="btn wide alarm">
        Emergency numbers
      </a>
      <MyPages />
    </main>
  )
}
const useAsleep = () =>
  useSyncExternalStore((f) => {
    addEventListener('window-asleep', f)
    return () => removeEventListener('window-asleep', f)
  }, otherWindowAsleep)

const PAGES = new Set([
  '',
  'go',
  'map',
  'plan',
  'truth',
  'fix',
  'tickets',
  'journal',
  'body',
  'money',
  'lists',
  'permits',
  'more',
  'keep',
  'paper',
])
function NotFound({ mine }: { mine: boolean }) {
  return (
    <main className="page welcome">
      {/* He walks up to where the road is burnt off, looks, and turns around. */}
      <div className="burnt" role="img" aria-label="The road ends at a burnt match. He turns around.">
        <div className="burnt-him">
          <Walker walking size={96} />
        </div>
        <svg viewBox="0 0 90 150" width="90" height="150" aria-hidden="true">
          <path className="burnt-smoke" d="M46 52c-12-12 12-18 0-31s9-13 3-20" />
          <path className="burnt-wood" d="M38 149 41 104h8l-1 45z" />
          <path className="burnt-coal" d="M41 104c0-16-7-24-3-37 2-8 12-13 18-7 5 6-1 13-6 12 3 9 0 20-1 32z" />
          <circle className="burnt-ember" cx="50" cy="65" r="4.5" />
        </svg>
      </div>
      <h1>This match is burnt</h1>
      <p className="lead">There is no page here. An aawara would turn around and call it a detour.</p>
      <a {...link(mine ? '/go' : '/')} className="btn wide main">
        Back to the road
      </a>
    </main>
  )
}

const TABS: [string, string, string][] = [
  ['/go', 'Now', 'M12 3v18M5 10l7-7 7 7'],
  ['/map', 'Map', 'M4 19C8 9 14 21 20 5M4 19h.01M20 5h.01'],
  ['/plan', 'Road', 'M8 21 11 3M16 21 13 3M12 8v2M12 13v2M12 18v2'],
  ['/journal', 'Journal', 'M5 4h14v16H5zM9 9h6M9 13h6'],
  ['/more', 'Box', 'M3 8h18v11H3zM3 8l3-4h12l3 4M12 12v3'],
]

function Screen({ path }: { path: string }) {
  const [, a = '', b = ''] = path.split('/')
  switch (a) {
    case 'go':
      return <Now />
    case 'map':
      return <MapView />
    case 'plan':
      return b ? <DayView n={Number(b)} key={b} /> : <PlanView />
    case 'truth':
      return <Truth />
    case 'fix':
      return <Fix />
    case 'tickets':
      return b ? <Ticket legId={b} key={b} /> : <Tickets />
    case 'journal':
      return b ? <Page date={b} key={b} /> : <Journal />
    case 'body':
      return <Body />
    case 'money':
      return <Money />
    case 'lists':
      return <Lists />
    case 'permits':
      return <Permits />
    case 'more':
      return <More />
    case 'keep':
      return b === 'sync' ? <SyncView /> : <Keep />
    case 'paper':
      return <Paper />
    default:
      return <NotFound mine />
  }
}

/** If a screen breaks, he still gets the emergency number, his way back, and a way to carry everything out. */
export class Net extends Component<{ children: ReactNode; at: string }, { broke: boolean }> {
  override state = { broke: false }
  static getDerivedStateFromError = () => ({ broke: true })
  override componentDidUpdate(p: { at: string }) {
    if (p.at !== this.props.at && this.state.broke) this.setState({ broke: false })
  }
  override render() {
    if (!this.state.broke) return this.props.children
    return (
      <main className="page welcome">
        <Matchstick left={0} label="A burnt match" />
        <h1>This screen broke</h1>
        <p className="lead">Your pages, tickets and plan are still on this phone.</p>
        <a className="btn wide alarm" href="tel:112">
          Emergency: call 112
        </a>
        <button type="button" className="btn wide main" onClick={() => location.reload()}>
          Open it again
        </button>
        <a {...link('/go')} className="btn wide">
          Go to Now
        </a>
        <button
          type="button"
          className="btn wide"
          onClick={() =>
            makeBackup(null)
              .then((b) => shareOrSave(b, backupName(Date.now()), 'Aawara backup'))
              .catch(() => toast('The backup could not be made.'))
          }
        >
          Save a backup now
        </button>
      </main>
    )
  }
}

/** A phone whose clock is wrong would show the wrong day with full confidence. Checked whenever there is signal. */
function useWrongClock(online: boolean) {
  const [off, set] = useState(0)
  const [back, setBack] = useState(() => clockWentBack(Date.now()))
  const isRight = useCallback(() => {
    noteClock(Date.now(), true)
    setBack(0)
  }, [])
  useEffect(() => {
    const look = () => {
      const at = Date.now()
      setBack(clockWentBack(at))
      noteClock(at)
    }
    look()
    const id = setInterval(look, 60_000)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  useEffect(() => {
    if (!online || !navigator.onLine) return
    let on = true
    fetch('/api/status', { cache: 'no-store' })
      .then((r) => {
        const real = Date.parse(r.headers.get('date') ?? '')
        if (!on || !real) return
        set(Date.now() - real)
        if (Math.abs(Date.now() - real) < 10 * 60_000) isRight()
      })
      .catch(() => {})
    return () => {
      on = false
    }
  }, [online, isRight])
  return { wrong: Math.abs(off) > 10 * 60_000 ? off : 0, back, isRight }
}

/** The net goes round everything, even the part that reads the trip. */
export default function Companion() {
  const path = usePath()
  return (
    <Net at={path}>
      <Everything path={path} />
    </Net>
  )
}

/** The last net. If any tap anywhere fails to save and nobody noticed, he still reads that it was not kept. */
function useNoSilence() {
  useEffect(() => {
    const f = (e: PromiseRejectionEvent) => {
      if (!notKept(e.reason)) return
      e.preventDefault()
      toast(whyNot(e.reason))
    }
    // An open sheet covers everything else on the page, and with it the words that say "this was not kept".
    const lift = () => {
      const t = document.querySelector<HTMLElement>('.toast')
      if (!t?.showPopover) return
      t.popover = 'manual'
      Object.assign(t.style, { top: 'auto', right: 'auto', margin: 0, overflow: 'visible' })
      if (t.matches(':popover-open')) t.hidePopover()
      t.showPopover()
    }
    addEventListener('unhandledrejection', f)
    addEventListener('toast', lift)
    return () => {
      removeEventListener('unhandledrejection', f)
      removeEventListener('toast', lift)
    }
  }, [])
}

function Everything({ path }: { path: string }) {
  const trip = useTripValue(() =>
    toast('The phone had lost its memory. Plan, tickets and words are back. For photos, bring back a backup.'),
  )
  const online = useOnline()
  const [quick, setQuick] = useState(false)
  const scan = useScannedTrip()
  const { wrong, back, isRight } = useWrongClock(online)
  const asleep = useAsleep()
  useNoSilence()
  const at = trip?.now ?? now()
  const night = isNight(at)
  const a = path.split('/')[1] ?? ''

  useEffect(() => {
    askToPersist()
    replayTyped()
    // A rehearsal whose window was closed never got its end.
    if (!rehearsalOffset()) endRehearsal().catch(() => {})
    layBallast()
    rescueAll()
      .then((n) => n && toast(n === 1 ? 'Brought back a page you were writing.' : `Brought back ${n} pages you were writing.`))
      .then(() => copyPages())
      .catch(() => {})
  }, [])

  const day = trip?.day?.type === 'trip' ? trip.day.src : trip?.line.find((m) => m.start > at)?.day
  const here = (trip?.phase === 'during' && stateAt(trip.line, at, trip.done)) || day?.states[0]
  const inks = STATES[here ?? 'MH'].inks
  useEffect(() => {
    const r = document.documentElement
    r.dataset.light = night ? 'night' : 'day'
    for (const [k, v] of Object.entries(inks)) r.style.setProperty(`--${k}`, v)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#0b1026' : inks.sky)
  }, [night, inks])

  const tab = ([to, name, d]: (typeof TABS)[number]) => (
    <a key={to} {...link(to)} aria-current={`/${a}` === to ? 'page' : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" />
      </svg>
      {name}
    </a>
  )
  const unkept = useRefused()
  const open = a === 'help' || a === 'papers' || a === 'rules'
  useTitle(TITLES[a])
  return (
    <div className="app">
      <RehearsalBar />
      {trip && scan === 'opening' && <div className="offline">Opening the new plan.</div>}
      {trip && scan !== 'opening' && scan !== 'idle' && <div className="offline">{scan} Your old plan is still here.</div>}
      {!online && <div className="offline">No signal. Everything here still works.</div>}
      {trip && asleep && <div className="offline">{NO_MEMORY.asleep.join('. ')}</div>}
      {wrong !== 0 && (
        <div className="offline">
          This phone's clock is {duration(Math.abs(wrong))} {wrong > 0 ? 'fast' : 'slow'}. Every time shown here is wrong until you set it.
        </div>
      )}
      {!wrong && back > 0 && (
        <div className="offline">
          This phone's clock went back {duration(back)}. Compare it with a station clock. If it is wrong, every time shown here is wrong.{' '}
          <button type="button" className="quiet" onClick={isRight}>
            The clock is right
          </button>
        </div>
      )}
      {unkept && (
        <div className="offline">
          Your last change was not kept. {unkept}{' '}
          <button type="button" className="quiet" onClick={() => setRefused('')}>
            I have seen it
          </button>
        </div>
      )}
      <OlderPlan />
      {trip && (a === 'go' || a === 'tickets') && <PackNews />}
      <Net at={path}>
        {open ? (
          // Help never waits for anything.
          <TripContext.Provider value={trip ?? null}>
            {a === 'papers' ? (
              <Papers />
            ) : a === 'rules' ? (
              <Rules />
            ) : path.split('/')[2] ? (
              <TroubleView id={path.split('/')[2] ?? ''} />
            ) : (
              <Help code={here} />
            )}
          </TripContext.Provider>
        ) : trip === undefined ? (
          <NoMemory />
        ) : !PAGES.has(a) ? (
          <NotFound mine={Boolean(trip)} />
        ) : trip === null ? (
          <Welcome state={scan} />
        ) : (
          <TripContext.Provider value={trip}>
            {a === 'go' && <Install />}
            <Screen path={path} />
            {quick && <QuickLog onClose={() => setQuick(false)} />}
          </TripContext.Provider>
        )}
      </Net>
      {trip && (
        <nav className="tabs" aria-label="Main">
          {TABS.slice(0, 3).map(tab)}
          <button type="button" className="plus" onClick={() => setQuick(true)} aria-label="Log water, food, sleep, energy or money">
            +
          </button>
          {TABS.slice(3).map(tab)}
          <a {...link('/help')} className="sos" aria-current={a === 'help' ? 'page' : undefined}>
            <b aria-hidden="true">!</b>
            Help
          </a>
        </nav>
      )}
      <Toasts />
    </div>
  )
}
