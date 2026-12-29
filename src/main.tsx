import { Component, type ComponentType, lazy, type ReactNode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { STATES } from './atlas/states'
import Companion from './companion/App'
import { startOffline } from './core/offline'
import { usePath } from './ui/router'
import './ui/base.css'

// The world is heavy and only for looking. The companion never waits for it.
const World = lazy(() => import('./world/World')) as ComponentType
const known = new Set(Object.values(STATES).map((s) => s.name.toLowerCase().replace(/[^a-z]+/g, '-')))
const isWorld = (p: string) => p === '/' || p === '/credits' || (p.startsWith('/walk') && known.has(p.split('/')[2] ?? ''))

/** The world is only on the phone if he packed it. Without it and without signal there must still be a way on. */
class NoWorld extends Component<{ children: ReactNode }, { lost: boolean }> {
  state = { lost: false }
  static getDerivedStateFromError() {
    return { lost: true }
  }
  render() {
    if (!this.state.lost) return this.props.children
    return (
      <main className="page welcome">
        <h1>The world is not on this phone</h1>
        <p className="lead">It needs signal once. Your plan, tickets and journal are here and work without it.</p>
        <a href="/go" className="btn wide main">
          Open the musafir's box
        </a>
        <button type="button" className="btn wide" onClick={() => location.reload()}>
          Try again
        </button>
      </main>
    )
  }
}

/** The unlit match from the first paint stays until the world is there: never an empty screen. */
const Boot = () => (
  <div id="boot" className="dark" role="status" aria-label="Opening">
    <svg viewBox="0 0 24 48" aria-hidden="true">
      <rect x="10.6" y="14" width="2.8" height="32" fill="#e8c48a" />
      <circle cx="12" cy="13" r="4" fill="#f0432a" />
    </svg>
  </div>
)

function Root() {
  const path = usePath()
  if (isWorld(path))
    return (
      <NoWorld>
        <Suspense fallback={<Boot />}>
          <World />
        </Suspense>
      </NoWorld>
    )
  return <Companion />
}

const el = document.getElementById('root')
if (el) createRoot(el).render(<Root />)
startOffline()
