import {
  Component,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { eyesInTime } from '../ask/ready'
import { STATES } from '../atlas/states'
import { backupName, makeBackup } from '../core/backup'
import { BAG, inside } from '../core/bag'
import { duration, isNight, istDate, now, prettyDate, rehearsalOffset } from '../core/clock'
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
import { shortSay, stateAt, townAt } from '../core/planner'
import { type JourneyRow, shelf } from '../core/shelf'
import { placesOf } from '../core/towns'
import { replayTyped } from '../core/typed'
import type { StateCode } from '../core/types'
import { codesOf, useJourneys } from '../journey/journeys'
import { ANY } from '../record/book'
import { FileImg } from '../ui/FileView'
import { shareOrSave, Toasts, toast, useTitle } from '../ui/kit'
import { link, usePath } from '../ui/router'
import { Matchstick, Walker } from '../ui/Walker'
import { PLACES } from '../world/places'
import { sunAt } from '../world/sun'
import { Doors } from './Doors'
import { Fix } from './Fix'
import { Help, Papers, Permits, Rules, TroubleView } from './Help'
import { Journal, Page } from './Journal'
import { Install, Keep, More, OlderPlan, PackNews, packSay, RehearsalBar, takeIn } from './Keep'
import { Stage, type View } from './LiveStage'
import { MapView } from './MapView'
import { Now } from './Now'
import { Paper } from './Paper'
import { DayView, PlanView, Truth } from './PlanView'
import { Body, Lists, Money, QuickLog } from './Self'
import { SyncView } from './Sync'
import { askedScene, onStage } from './stage'
import { setRefused, type Trip, TripContext, useOnline, useRefused, useTripValue } from './store'
import { Ticket, Tickets } from './Tickets'
import './companion.css'
import './alive.css'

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
    // A trip file belongs into the box of the big trip, and only there.
    if (BAG) return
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
export function MyPages() {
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
  'change',
  'ask',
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
  ['/record', 'Record', 'M3 6h18v12H3zM8 6v12M12 9.5v5M15 9.5v5M18 9.5v5'],
  ['/ask', 'Ask', 'M4 4h16v12h-9l-5 4.5V16H4zM8 8.5h8M8 12h5'],
  ['/journal', 'Journal', 'M5 4h14v16H5zM9 9h6M9 13h6'],
  ['/more', 'Box', 'M3 8h18v11H3zM3 8l3-4h12l3 4M12 12v3'],
]
/** A journey of his own has the same tools. Its record hangs under its own name. */
const ownTabs = (id: string): typeof TABS =>
  TABS.map(([to, name, d]) =>
    to === '/go'
      ? [`/j/${id}`, 'Today', d]
      : to === '/map'
        ? [`/j/${id}/change`, 'Plan', d]
        : to === '/record'
          ? [`/record/${id}`, name, d]
          : [`/j/${id}${to}`, name, d],
  )
/** His papers are the same from everywhere. Opened from a journey of his own, the bar below stays the one of that journey. */
const cameFrom = (a: string) =>
  BAG || (a === 'papers' ? (new URLSearchParams(location.search).get('j')?.match(/^[\w-]{6,}$/)?.[0] ?? '') : '')
/** The shelf of pictures and the journeys he makes himself. Fetched when they are wanted, kept for the road like everything else. */
const Record = lazy(() => import('../record/Record'))
const NewJourney = lazy(() => import('../journey/NewJourney'))
const JourneyHome = lazy(() => import('../journey/JourneyHome'))
const ChangeView = lazy(() => import('../journey/ChangeView'))
const AskView = lazy(() => import('../ask/AskView'))
/** These belong to whoever holds the phone, with or without a trip file. */
const OWN = new Set(['new', 'j', 'record'])
function Own({ path, trip }: { path: string; trip: Trip | null }) {
  const [, a = '', b = '', c = ''] = path.split('/')
  const journeys = useJourneys()
  if (a === 'new') return <NewJourney />
  if (a === 'j') return b ? <JourneyHome id={b} trip={trip} /> : <JourneyHome />
  if (trip && !BAG && (!b || b === 'trip')) return <TripRecord trip={trip} />
  if (!journeys) return <main className="page" aria-busy="true" />
  const mine = journeys.find((j) => j.id === b)
  // A journey that was deleted leaves its pictures behind. They are in the library, like all others.
  if (!mine) return <Record key="all" journey={ANY} codes={ALL} />
  const codes = codesOf(mine)
  const { towns, days, today } = whereIn(mine)
  const here = codes.find((x) => x === c) ?? today
  return <Record key={mine.id} journey={mine.id} codes={codes} towns={towns} days={days} whose={mine.title} {...(here ? { here } : {})} />
}
/** The journey he is on, else the next one, else the last one he touched. */
const roadOf = (all?: JourneyRow[]) => {
  const today = istDate(now())
  const runs = (j: JourneyRow) => !j.home && (j.days[0]?.date ?? '9') <= today && (j.days.at(-1)?.date ?? '') >= today
  const next = all
    ?.filter((j) => (j.days[0]?.date ?? '') > today)
    .sort((x, y) => ((x.days[0]?.date ?? '') < (y.days[0]?.date ?? '') ? -1 : 1))
  return (all?.find(runs) ?? next?.[0] ?? all?.[0])?.id
}
/** Towns and first days of a journey he made himself, and the state he should be in today. */
function whereIn(j: JourneyRow) {
  const towns: Partial<Record<StateCode, string>> = {}
  const days: Partial<Record<StateCode, string>> = {}
  let today: StateCode | undefined
  for (const d of j.days)
    for (const s of d.stops) {
      if (s.ut || s.on) continue
      towns[s.code] ??= s.town
      days[s.code] ??= d.date
      if (d.date === istDate(now())) today = s.code
    }
  return { towns, days, today }
}
const ALL = Object.keys(STATES) as StateCode[]
function TripRecord({ trip }: { trip: Trip }) {
  const { towns, days } = placesOf(trip.pack)
  // The same count as on every other page. A photo of a state that does not count stays, below the others.
  const codes = (Object.keys(days) as StateCode[]).filter((s) => trip.plan.states.includes(s))
  const here = trip.phase === 'during' ? stateAt(trip.line, trip.now, trip.done) : undefined
  const town = here && townAt(trip.line, trip.now, here)
  const named = here && town ? { ...towns, [here]: town } : towns
  return (
    <Record
      journey="trip"
      whose="the big trip"
      codes={codes}
      towns={named}
      less={shortSay(trip.plan, trip.line)}
      days={days}
      {...(here ? { here } : {})}
    />
  )
}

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
    case 'change':
      return (
        <Suspense fallback={<main className="page" aria-busy="true" />}>
          <ChangeView />
        </Suspense>
      )
    case 'ask':
      return (
        <Suspense fallback={<main className="page" aria-busy="true" />}>
          <AskView />
        </Suspense>
      )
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

/** How much of the living print a page shows: all of it above the first screen, a strip above a list, nothing behind the map. */
const VIEW: Record<string, View> = {
  go: 'full',
  '': 'full',
  // The map is a land of its own.
  map: 'none',
  record: 'strip',
  journal: 'strip',
  more: 'strip',
  plan: 'strip',
  tickets: 'slim',
  lists: 'slim',
  money: 'slim',
  body: 'slim',
  permits: 'slim',
  truth: 'slim',
  keep: 'slim',
  new: 'strip',
  ask: 'slim',
  j: 'full',
}
const mark = (mine: boolean) => {
  try {
    if (mine) localStorage.setItem('aw.mine', '1')
    else localStorage.removeItem('aw.mine')
  } catch {
    /* then the button says something more general */
  }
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
  /** Everything came back. The smaller news about one page must not cover that. */
  const all = useRef(false)
  const trip = useTripValue(() => {
    all.current = true
    toast('The phone had lost its memory. Plan, tickets and words are back. For photos, bring back a backup.')
  })
  const online = useOnline()
  const [quick, setQuick] = useState(false)
  const scan = useScannedTrip()
  const { wrong, back, isRight } = useWrongClock(online)
  const asleep = useAsleep()
  useNoSilence()
  const at = trip?.now ?? now()
  const night = isNight(at)
  /** The page inside the box of this journey. */
  const at1 = inside(path)
  const a = at1.split('/')[1] ?? ''

  useEffect(() => {
    askToPersist()
    replayTyped()
    // A rehearsal whose window was closed never got its end.
    if (!rehearsalOffset()) endRehearsal().catch(() => {})
    layBallast()
    rescueAll()
      .then(
        (n) => n && !all.current && toast(n === 1 ? 'Brought back a page you were writing.' : `Brought back ${n} pages you were writing.`),
      )
      .then(() => copyPages())
      .catch(() => {})
  }, [])

  const day = trip?.day?.type === 'trip' ? trip.day.src : trip?.line.find((m) => m.start > at)?.day
  const here = (trip?.phase === 'during' && stateAt(trip.line, at, trip.done)) || day?.states[0]
  const asked = useSyncExternalStore(onStage, askedScene)
  const scene = asked?.code ?? here ?? 'MH'
  const inks = STATES[scene].inks
  /** How much of today lies behind him. Every tap on Done lets him walk on. */
  const gone = useMemo(() => {
    const list = trip?.phase === 'during' ? trip.line.filter((m) => m.day.day === (trip.day?.type === 'trip' ? trip.day.src.day : -1)) : []
    return list.length ? list.filter((m) => trip?.done.has(m.key) || m.end < at).length / list.length : 0.4
  }, [trip, at])
  useEffect(() => {
    const r = document.documentElement
    r.dataset.light = night ? 'night' : 'day'
    r.dataset.paper = ''
    for (const [k, v] of Object.entries(inks)) r.style.setProperty(`--${k}`, v)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#0b1026' : inks.sky)
    return () => void delete r.dataset.paper
  }, [night, inks])
  useEffect(() => {
    // The website asks this when it names its button.
    if (trip !== undefined && !BAG) mark(Boolean(trip))
  }, [trip])
  useEffect(() => {
    // The photos of his own journeys are fetched while there is signal, also after an update that shows others.
    if (!online) return
    const id = setTimeout(async () => {
      const rows = await shelf.journeys.toArray().catch(() => [])
      if (rows.length) (await import('../journey/seen')).keepPhotos(rows)
    }, 400)
    return () => clearTimeout(id)
  }, [online])
  useEffect(() => {
    // A small knock under the thumb, so that he knows it was taken without looking twice.
    const f = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('.btn.main, .tabs a, .door')) navigator.vibrate?.(9)
    }
    addEventListener('click', f)
    return () => removeEventListener('click', f)
  }, [])
  useEffect(() => {
    const f = () => setQuick(true)
    addEventListener('quick-log', f)
    return () => removeEventListener('quick-log', f)
  }, [])

  const tab = ([to, name, d]: (typeof TABS)[number]) => (
    <a key={to} {...link(to)} aria-current={`/${a}` === to || to === path || (to === '/go' && a === 'j') ? 'page' : undefined}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2.6" />
      </svg>
      {name}
    </a>
  )
  const unkept = useRefused()
  const whose = cameFrom(a)
  const open = a === 'help' || a === 'papers' || a === 'rules'
  // Without a trip these addresses show the first screen, and that one has the whole land.
  const doors = trip === null && !BAG && !open && !OWN.has(a) && PAGES.has(a)
  // No big trip, but a journey of his own that runs or comes next: its journal, its money and its plan are what he means.
  const mine = useJourneys()
  const to = doors && a && a !== 'go' ? roadOf(mine) : undefined
  useEffect(() => {
    if (to) location.replace(`/j/${to}${at1}${location.search}`)
  }, [to, at1])
  const view = doors ? 'full' : (VIEW[a] ?? 'plain')
  useTitle(TITLES[a])
  // The reader of pictures is useless if it is missing in front of a board without signal.
  useEffect(() => (online ? eyesInTime() : undefined), [online])
  const app = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = app.current
    if (!el) return
    const fit = () => {
      const last = [...el.children].findLast((x) => x.matches('.offline, .rehearsal')) as HTMLElement | undefined
      el.style.setProperty('--note', `${Math.min(last ? last.offsetTop + last.offsetHeight : 0, innerHeight * 0.25)}px`)
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  })
  return (
    <div ref={app} className={`app on-${view}`}>
      {/* On the map the land would only cost memory. */}
      {view !== 'none' && (
        <Stage
          code={scene}
          gone={asked?.gone ?? gone}
          walking={asked?.walking ?? Boolean(trip?.focus.current?.leg)}
          night={night}
          sun={sunAt(Math.floor(at / 300_000) * 300_000, PLACES[scene].lat, PLACES[scene].lng).alt}
          view={view}
        />
      )}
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
      {!BAG && <OlderPlan />}
      {trip && !BAG && (a === 'go' || a === 'tickets') && <PackNews />}
      <Net at={path}>
        {open ? (
          // Help never waits for anything.
          <TripContext.Provider value={trip ?? null}>
            {a === 'papers' ? (
              <Papers {...(whose ? { up: `/j/${whose}/more` } : {})} />
            ) : a === 'rules' ? (
              <Rules />
            ) : at1.split('/')[2] ? (
              <TroubleView id={at1.split('/')[2] ?? ''} />
            ) : (
              <Help code={here} />
            )}
          </TripContext.Provider>
        ) : trip === undefined && !OWN.has(a) ? (
          <NoMemory />
        ) : OWN.has(a) ? (
          <Suspense fallback={<main className="page" aria-busy="true" />}>
            <Own path={at1} trip={trip || null} />
          </Suspense>
        ) : !PAGES.has(a) ? (
          <NotFound mine={Boolean(trip)} />
        ) : BAG && !trip ? (
          <Suspense fallback={<main className="page" aria-busy="true" />}>
            <JourneyHome id={BAG} />
          </Suspense>
        ) : to || (doors && a && a !== 'go' && !mine) ? (
          <main className="page" aria-busy="true" />
        ) : doors ? (
          <Doors state={scan} />
        ) : (
          <TripContext.Provider value={trip ?? null}>
            {a === 'go' && <Install />}
            <Screen path={at1} />
            {quick && <QuickLog onClose={() => setQuick(false)} />}
          </TripContext.Provider>
        )}
      </Net>
      {(trip || whose) && (
        <nav className="tabs" aria-label="Main">
          {(whose ? ownTabs(whose) : TABS).map(tab)}
          <a {...link(whose ? `/j/${whose}/help` : '/help')} className="sos" aria-current={a === 'help' ? 'page' : undefined}>
            <b aria-hidden="true">!</b>
            Help
          </a>
        </nav>
      )}
      <Toasts />
    </div>
  )
}
