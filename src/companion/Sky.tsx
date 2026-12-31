import { type ReactNode, useLayoutEffect, useRef } from 'react'

/**
 * The upper half of a first screen: words on slips of paper, with the land showing around them.
 * The land behind it is exactly as high as this is, so he always walks right above the torn edge.
 */
export function Sky({ children }: { children: ReactNode }) {
  const at = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = at.current
    const root = document.documentElement
    if (!el) return
    const measure = () => {
      // Next, sleep and book always stand above the buttons. Everything that is left over is his land.
      const fold = el.parentElement?.querySelector('[data-fold]')
      const bar = document.querySelector('.thumb') ?? document.querySelector('.tabs')
      if (fold && bar && innerWidth < 900) {
        const need = fold.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom
        const under = bar.getBoundingClientRect().height + Number.parseFloat(getComputedStyle(bar).bottom || '0')
        const room = innerHeight - under - need - (el.getBoundingClientRect().top + scrollY) - 4
        el.style.minHeight = `${Math.max(0, Math.floor(Math.min(room, innerHeight * 0.6)))}px`
      } else el.style.minHeight = ''
      const low = el.getBoundingClientRect().bottom + scrollY
      root.style.setProperty('--land-high', `${Math.max(200, Math.ceil(low) + 1)}px`)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    // A line about the clock or the signal above it pushes it down without changing its size.
    ro.observe(document.body)
    addEventListener('resize', measure)
    return () => {
      removeEventListener('resize', measure)
      ro.disconnect()
      root.style.removeProperty('--land-high')
    }
  }, [])
  return (
    <div className="sky" ref={at}>
      {children}
    </div>
  )
}
