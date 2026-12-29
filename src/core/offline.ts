export interface OfflineState {
  /** The companion opens and works with no signal. */
  core: boolean
  /** Share of the world (scenes, photos) already on the phone, 0..1. */
  world: number
  supported: boolean
}
let state: OfflineState = { core: false, world: 0, supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator }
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
    await navigator.serviceWorker.register('/sw.js')
    await tell({ type: 'status' })
  } catch (e) {
    console.warn('offline mode could not start', e)
  }
}
/** Scenery is big, so it is only fetched ahead when asked, or on a connection that can bear it. */
export const packWorld = () => tell({ type: 'pack-world' })
