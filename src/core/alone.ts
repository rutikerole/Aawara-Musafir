import { TooSlow } from './db'

/**
 * Bringing a journey in and clearing an old one away never happen at the same moment, not even in two windows. Otherwise a box could
 * be deleted just after its journey came back, and the tickets in it would be gone.
 */
const NAME = 'aawara-boxes'
const locks = () => (typeof navigator === 'undefined' ? undefined : navigator.locks)

/** Waits for its turn. If that does not come in time, nothing was done, and it says so like any slow phone. */
export async function alone<T>(f: () => Promise<T>, patience = 5000): Promise<T> {
  const all = locks()
  if (!all) return f()
  const stop = new AbortController()
  const id = setTimeout(() => stop.abort(new TooSlow()), patience)
  let begun = false
  try {
    return await all.request(NAME, { signal: stop.signal }, () => {
      begun = true
      clearTimeout(id)
      return f()
    })
  } catch (e) {
    // A browser that gives no locks at all never clears anything away either, so there is nothing to wait for.
    if (begun || stop.signal.aborted) throw e
    return f()
  } finally {
    clearTimeout(id)
  }
}

/** For clearing away: only if nobody is at it, and never in a browser without locks. Keeping too much is the safe side. */
export async function ifAlone(f: () => Promise<void>): Promise<void> {
  await locks()?.request(NAME, { ifAvailable: true }, (free) => (free ? f() : undefined))
}
