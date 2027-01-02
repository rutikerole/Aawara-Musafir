import type { Change } from './route'

/** A change that was said elsewhere in the app and is to be looked at on the map. */
let waiting: Change[] = []
export const hand = (c: Change[]) => {
  waiting = c
}
export const take = () => {
  const c = waiting
  waiting = []
  return c
}
export const waits = () => waiting.length > 0
