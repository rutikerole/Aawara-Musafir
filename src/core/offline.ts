export interface OfflineState {
  /** The companion opens and works with no signal. */
  core: boolean
  /** Share of the world (scenes, photos) already on the phone, 0..1. */
  world: number
  supported: boolean
  /** A newer version is on the phone and waits to be let in. */
  fresh: boolean
}
let state: OfflineState = {
  core: false,
  world: 0,
  fresh: false,
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
}
const subs = new Set<() => void>()
export const offlineState = () => state
export function onOffline(f: () => void) {
  subs.add(f)
  return () => subs.delete(f)
}
const set = (p: Partial<OfflineState>) => {
  state = { ...state, ...p }
  for (const f of subs) f()
}

const tell = (msg: unknown) => navigator.serviceWorker.ready.then((r) => r.active?.postMessage(msg))
export async function startOffline() {
  if (!state.supported || !import.meta.env.PROD) return
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'offline') set({ core: e.data.core, world: e.data.world })
  })
  try {
    const reg = await navigator.serviceWorker.register('/sw.js')
    const look = () => set({ fresh: Boolean(reg.waiting && navigator.serviceWorker.controller) })
    look()
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', look))
    await tell({ type: 'status' })
  } catch (e) {
    console.warn('offline mode could not start', e)
  }
}
/** Lets the newer version in and opens it. */
export async function letNewIn() {
  const reg = await navigator.serviceWorker.getRegistration()
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  reg?.waiting?.postMessage({ type: 'use-new' })
}
/** Scenery is big, so it is only fetched ahead when asked, or on a connection that can bear it. */
export const packWorld = () => tell({ type: 'pack-world' })
