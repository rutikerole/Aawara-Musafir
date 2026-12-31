import { memo, useEffect, useRef, useState } from 'react'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import type { Engine } from '../world/engine'
import { canMove, chosenStill } from '../world/moves'
import { PLACES } from '../world/places'
import { bestOf, photosAt } from '../world/shots'

/** `slim`: a list with a narrow strip above it. `none`: the page is a land of its own, and this one is not there at all. */
export type View = 'full' | 'strip' | 'slim' | 'plain' | 'none'
/** He looks at this screen for seconds, many times a day. After this long without a touch the picture holds still. */
const AWAKE = 22_000
/** The part of a place the app lives in: from his arrival to its best moment, never into the photographs. */
const spot = (c: StateCode, gone: number) => {
  const best = bestOf(c)
  const from = Math.max(0.13, best - 0.17)
  const to = Math.min(best + 0.05, photosAt(c)[0] - 0.02)
  return from + (to - from) * Math.min(1, Math.max(0, gone))
}
const LAST = 'aw.stage'
const last = (): StateCode | null => {
  try {
    const c = localStorage.getItem(LAST) as StateCode | null
    return c && STATES[c] ? c : null
  } catch {
    return null
  }
}
const wide = () => innerWidth >= 900

/**
 * The living print behind the app: the state he is in, drawn by the same hand as the website.
 * First the flat print, at once. Then, where the phone can, the same place in three dimensions, and he walks in it.
 */
export const Stage = memo(function Stage({
  code,
  gone,
  walking,
  night,
  sun,
  view,
}: {
  code: StateCode
  gone: number
  walking: boolean
  night: boolean
  /** How high the sun stands there at this minute, in degrees. */
  sun: number
  view: View
}) {
  const cv = useRef<HTMLCanvasElement>(null)
  const eng = useRef<Engine | null>(null)
  const [live, setLive] = useState(false)
  /** Where he should be on the road of this print, and the clock of his walk there. */
  const goal = useRef({ at: 0, slow: false })
  const nudge = useRef<() => void>(() => {})
  /** Where he was before: the land of his last visit, and after that the land before this one. */
  const was = useRef<ReturnType<typeof last>>(undefined)
  const shown = view !== 'plain' || wide()
  const seen = useRef(shown)
  seen.current = shown

  useEffect(() => {
    const came = was.current === undefined ? last() : was.current
    was.current = code
    try {
      localStorage.setItem(LAST, code)
    } catch {
      /* then he does not walk over the border next time */
    }
    const canvas = cv.current
    if (!canvas || chosenStill() || !canMove()) return
    let e: Engine | null = null
    let left = false
    let raf = 0
    let sleep = 0
    // A state he was not in yesterday is entered over its border.
    const over = came && came !== code
    const order = over ? [came, code] : [code]
    const base = order.length - 1
    let at = over ? 0.9 : spot(code, 0)
    /** Over the border in one long stride, and slower the nearer he comes. */
    let stride = over
    let before = 0
    const step = (t: number) => {
      raf = requestAnimationFrame(step)
      // A slow phone takes longer strides over the border, not more time.
      const dt = Math.min(stride ? 0.15 : 0.05, (t - before) / 1000)
      before = t
      const to = base + goal.current.at
      const far = to - at
      // His own pace: quick over a border, slow on a normal step, and on a train the land goes by all the time.
      stride = Math.abs(far) > 0.3 || (stride && Math.abs(far) > 0.01)
      const pace = stride ? Math.min(0.4, Math.max(at < base ? 0.11 : 0.03, Math.abs(far) * 0.7)) : 0.017
      if (Math.abs(far) > 0.0004) at += Math.sign(far) * Math.min(Math.abs(far), dt * pace)
      else if (goal.current.slow) goal.current.at = Math.min(goal.current.at + dt * 0.0022, photosAt(code)[0] - 0.02)
      e?.to(at)
    }
    const rest = () => {
      cancelAnimationFrame(raf)
      raf = 0
      e?.hold(true)
    }
    const wake = () => {
      clearTimeout(sleep)
      if (!e || !seen.current || document.visibilityState !== 'visible') return rest()
      sleep = window.setTimeout(rest, AWAKE)
      if (raf) return
      e.hold(false)
      before = performance.now()
      raf = requestAnimationFrame(step)
    }
    nudge.current = wake
    // The words and the buttons come first. The land follows when the phone has a moment.
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 200))
    const id = idle(
      () => {
        import('../world/World3D')
          .then(async ({ Engine }) => {
            if (left) return
            e = new Engine(canvas, { order, photos: {}, reduced: false, onFail: () => setLive(false) })
            eng.current = e
            e.words = { right: 0.9, bottom: wide() ? 0.42 : 0.4 }
            await e.start(at, false)
            if (left) return
            e.printAll()
            setLive(true)
            wake()
          })
          .catch(() => {})
      },
      { timeout: 1500 },
    )
    for (const k of ['pointerdown', 'scroll', 'keydown'] as const) addEventListener(k, wake, { passive: true })
    document.addEventListener('visibilitychange', wake)
    const ro = new ResizeObserver(() => e?.fit())
    ro.observe(canvas)
    return () => {
      left = true
      ro.disconnect()
      window.cancelIdleCallback?.(id as number)
      clearTimeout(sleep)
      cancelAnimationFrame(raf)
      for (const k of ['pointerdown', 'scroll', 'keydown'] as const) removeEventListener(k, wake)
      document.removeEventListener('visibilitychange', wake)
      e?.dispose()
      eng.current = null
      setLive(false)
    }
  }, [code])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a page that shows the land wakes it
  useEffect(() => {
    goal.current = { at: spot(code, gone), slow: walking }
    nudge.current()
  }, [code, gone, walking, shown])

  const s = STATES[code]
  return (
    <div className="stage" data-view={view} data-night={night || undefined} data-live={live || undefined} aria-hidden="true">
      <picture key={code}>
        <source media="(min-width: 900px)" srcSet={`/prints/${code}-w.webp`} />
        <img
          src={`/prints/${code}-s.webp`}
          alt=""
          onError={(x) => {
            // The wide one is not kept for the road. The small one is.
            const wideOne = x.currentTarget.parentElement?.querySelector('source')
            if (wideOne) wideOne.remove()
            else x.currentTarget.remove()
          }}
        />
      </picture>
      <canvas ref={cv} key={`c${code}`} />
      <i className="stage-light" data-light={night ? (sun > -7 ? 'blue' : 'night') : sun < 11 ? 'gold' : 'day'} />
      <div className="stage-words" key={`w${code}`}>
        <b lang={s.lang} className="own">
          {s.own}
        </b>
        <span>
          {s.own !== s.name && <em>{s.name}</em>}
          {PLACES[code].line}
          <small>{PLACES[code].spot}</small>
        </span>
      </div>
    </div>
  )
})
