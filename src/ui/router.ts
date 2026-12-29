import { type MouseEvent, useSyncExternalStore } from 'react'

const subs = new Set<() => void>()
const ping = () => {
  for (const f of subs) f()
}
if (typeof window !== 'undefined') window.addEventListener('popstate', ping)

export function go(to: string, replace = false) {
  if (to === location.pathname + location.search + location.hash) return
  history[replace ? 'replaceState' : 'pushState']({ in: true }, '', to)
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
  href: to,
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return
    e.preventDefault()
    go(to)
  },
})
