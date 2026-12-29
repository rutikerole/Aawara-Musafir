import { type ComponentType, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import Companion from './companion/App'
import { startOffline } from './core/offline'
import { usePath } from './ui/router'
import './ui/base.css'

// The world is heavy and only for looking. The companion never waits for it.
const World = lazy(() => import('./world/World')) as ComponentType
const isWorld = (p: string) => p === '/' || p.startsWith('/walk') || p.startsWith('/credits')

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
