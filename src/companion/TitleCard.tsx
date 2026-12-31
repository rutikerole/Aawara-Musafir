import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { chosenStill } from '../world/moves'

const LAST = 'aw.title'
const LONG = 2800
const all = () => (localStorage.getItem(LAST) ?? '').split(' ')
/** Each card comes once, also when he takes a step back and goes on again. */
const seen = (key: string) => {
  try {
    return all().includes(key)
  } catch {
    return true
  }
}
const calm = () => chosenStill() || matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Once for each new day and each new state: its name, large, in its own letters, like the front of a matchbox.
 * What comes next stays readable above it. A touch takes it away, and it never comes when something is near.
 */
export function TitleCard({ code, day, of, state, hurry }: { code: StateCode; day: number; of: number; state: string; hurry: boolean }) {
  const key = `${day}.${code}`
  const [on, set] = useState<'' | 'on' | 'off'>('')
  const name = useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new day or a new state opens it
  useLayoutEffect(() => {
    if (seen(key) || document.visibilityState !== 'visible') return
    try {
      localStorage.setItem(LAST, [...all(), key].slice(-90).join(' ').trim())
    } catch {
      return
    }
    if (hurry || calm()) return
    set('on')
    const id = setTimeout(() => set('off'), LONG)
    return () => clearTimeout(id)
  }, [key])
  useEffect(() => {
    if (!on) return
    const away = () => set('off')
    addEventListener('keydown', away)
    const id = on === 'off' ? setTimeout(() => set(''), 520) : 0
    return () => {
      removeEventListener('keydown', away)
      clearTimeout(id)
    }
  }, [on])
  // Every script is as large as it can be on this screen, also when its letters come a moment later.
  useLayoutEffect(() => {
    const el = name.current
    if (!on || !el) return
    const fit = () => {
      el.style.fontSize = ''
      const k = (el.parentElement?.clientWidth ?? 0) / el.scrollWidth
      if (k > 0 && k < 1) el.style.fontSize = `${Math.floor(Number.parseFloat(getComputedStyle(el).fontSize) * k)}px`
    }
    fit()
    document.fonts?.ready.then(fit)
  }, [on])
  if (!on) return null
  const s = STATES[code]
  // It lies over the page and is no part of it.
  return createPortal(
    <button type="button" className={`title-card ${on}`} onClick={() => set('off')} aria-label={`Day ${day}, ${s.name}. Go on`}>
      <span className="t-in">
        <span className="t-day">
          Day {day} <i>of {of}</i>
        </span>
        <b lang={s.lang} className="own" ref={name}>
          {s.own}
        </b>
        <span className="t-name">
          {s.own !== s.name && <em>{s.name}</em>}
          {state}
        </span>
        <i className="t-stick" />
      </span>
    </button>,
    document.body,
  )
}
