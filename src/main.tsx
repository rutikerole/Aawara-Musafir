import { type ComponentType, lazy, Suspense } from 'react'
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

function Root() {
  const path = usePath()
  if (isWorld(path))
    return (
      <Suspense fallback={<div className="dark" />}>
        <World />
      </Suspense>
    )
  return <Companion />
}

const el = document.getElementById('root')
if (el) createRoot(el).render(<Root />)
startOffline()
