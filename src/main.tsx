import { Component, type ComponentType, lazy, type ReactNode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { STATES } from './atlas/states'
import { startOffline } from './core/offline'
import { usePath } from './ui/router'
import { canMove, chosenStill, flatPrint, heights } from './world/moves'
import './ui/base.css'

// Two halves that never wait for each other: the world is heavy and only for looking, the companion is for the road.
const World = lazy(() => import('./world/World')) as ComponentType
const companion = () => import('./companion/App')
const Companion = lazy(companion) as ComponentType
/** Opened on the road, the companion is fetched before anything is drawn: React would wait a third of a second to show it. */
let ready: ComponentType | undefined
const known = new Set(Object.values(STATES).map((s) => s.name.toLowerCase().replace(/[^a-z]+/g, '-')))
const isWorld = (p: string) => p === '/' || p === '/credits' || (p.startsWith('/walk') && known.has(p.split('/')[2] ?? ''))
const here = location.pathname
// The moving part sets off together with the words, not after them.
if (isWorld(here) && here !== '/credits' && !chosenStill() && canMove()) {
  import('./world/World3D').catch(() => {})
  heights(Object.values(STATES).find((s) => s.name.toLowerCase().replace(/[^a-z]+/g, '-') === here.split('/')[2])?.code ?? 'RJ').catch(
    () => {},
  )
}

/** A part that could not be fetched must still leave a way on. */
class Lost extends Component<{ children: ReactNode; world: boolean }, { lost: boolean }> {
  state = { lost: false }
  static getDerivedStateFromError() {
    return { lost: true }
  }
  componentDidCatch() {
    flatPrint.gone()
  }
  render() {
    if (!this.state.lost) return this.props.children
    const again = (
      <button type="button" className="btn wide" onClick={() => location.reload()}>
        Try again
      </button>
    )
    if (!this.props.world)
      return (
        <main className="page welcome">
          <h1>The box did not open</h1>
          <p className="lead">The line broke off. Nothing on this phone is lost. In danger dial 112, for trains 139.</p>
          {again}
        </main>
      )
    return (
      <main className="page welcome">
        <h1>The world is not on this phone</h1>
        <p className="lead">It needs signal once. Your plan, tickets and journal are here and work without it.</p>
        <a href="/go" className="btn wide main">
          Open the musafir's box
        </a>
        {again}
      </main>
    )
  }
}
/** The first paint goes when the companion stands. */
function Ready({ children }: { children: ReactNode }) {
  useEffect(() => flatPrint.gone(), [])
  return children
}

// The companion is copied to the phone at once. Someone who only looks at the world gets the pictures first.
let copied = false
const copy = () => {
  if (copied) return
  copied = true
  startOffline()
}
const thin = performance.now() > 2500
function Root() {
  const path = usePath()
  const world = isWorld(path)
  const Go = ready ?? Companion
  useEffect(() => {
    if (!world) return copy()
    const id = setTimeout(copy, thin ? 90_000 : 9000)
    return () => clearTimeout(id)
  }, [world])
  if (world)
    return (
      <Lost world key="world">
        <Suspense fallback={null}>
          <World />
        </Suspense>
      </Lost>
    )
  return (
    <Lost world={false} key="go">
      <Suspense fallback={null}>
        <Ready>
          <Go />
        </Ready>
      </Suspense>
    </Lost>
  )
}

const el = document.getElementById('root')
const start = () => el && createRoot(el).render(<Root />)
if (isWorld(here)) start()
else
  companion()
    .then((m) => {
      ready = m.default
    })
    .catch(() => {}) // Then the page tries once more itself, and says so if that fails too.
    .then(start)
