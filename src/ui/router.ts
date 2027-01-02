import { type MouseEvent, useEffect, useRef, useSyncExternalStore } from 'react'
import { address, BAG, bagOf } from '../core/bag'

const subs = new Set<() => void>()
const ping = () => {
  for (const f of subs) f()
}
/** What lies over the page now, the uppermost last. */
const over: { path: string; close: () => void }[] = []
/** Entries of closed sheets that still have to leave the history, and whether that is under way. */
let spent = 0
let leaving = false
/** The page below stays where it is when its sheet goes: the browser must not put it back to an older place. */
let scroll: ScrollRestoration = 'auto'

if (typeof window !== 'undefined') {
  // First of all listeners: Back on a phone closes what lies on top, and nothing below it moves.
  window.addEventListener(
    'popstate',
    (e) => {
      if (leaving) {
        leaving = false
        if (!over.length) history.scrollRestoration = scroll
        e.stopImmediatePropagation()
        return
      }
      const top = over.pop()
      if (!top) {
        // Left behind by a box he walked out of. Nothing is there to close, so one Back goes on to the page before it.
        if ((e.state as { over?: boolean } | null)?.over) {
          leaving = true
          queueMicrotask(() => history.back())
        }
        return
      }
      if (!over.length) history.scrollRestoration = scroll
      if (top.path === location.pathname) e.stopImmediatePropagation()
      top.close()
    },
    true,
  )
  window.addEventListener('popstate', ping)
}

/** For a sheet, a box, a picture: while it is open, the phone's Back button means close. */
export function useOver(close: () => void) {
  const now = useRef(close)
  now.current = close
  useEffect(() => {
    const me = { path: location.pathname, close: () => now.current() }
    if (!over.length && !leaving) scroll = history.scrollRestoration
    history.scrollRestoration = 'manual'
    history.pushState({ ...history.state, over: true }, '')
    over.push(me)
    return () => {
      const i = over.indexOf(me)
      if (i < 0) return
      over.splice(i, 1)
      // Several can close at once. Their entries leave together, unless a new page has taken their place already.
      if (!spent++)
        queueMicrotask(() => {
          if ((history.state as { over?: boolean } | null)?.over) {
            leaving = true
            history.go(-spent)
          }
          spent = 0
        })
    }
  }, [])
}

/** Puts a new address on the way back. What was opened over the page is not a place to come back to. */
export const step = (to: string, replace = false) => history[replace || over.length ? 'replaceState' : 'pushState']({ in: true }, '', to)

export function go(at: string, replace = false) {
  const to = address(at)
  // Another journey has another box. The page is loaded anew, so nothing of this one can end up in that one.
  if (bagOf(to) !== BAG && !to.startsWith('#')) {
    if (replace) location.replace(to)
    else location.assign(to)
    return
  }
  if (to === location.pathname + location.search + location.hash) return
  step(to, replace)
  ping()
  window.scrollTo(0, 0)
}
/** Back inside the app if there is somewhere to go back to, otherwise up. */
export function back(up: string) {
  if ((history.state as { in?: boolean } | null)?.in) history.back()
  else go(up, true)
}
export const usePath = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => location.pathname,
  )
export const link = (to: string) => ({
  href: address(to),
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    go(to)
  },
})
