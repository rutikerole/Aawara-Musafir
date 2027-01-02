/**
 * Every journey he makes himself has a box of its own: tickets, money, lists and pages, all in one database.
 * Which box is open is decided once, by the address the page was opened with. To change the box the page is loaded anew,
 * so a word that is still being written down can never land in the box of another journey.
 */
export const bagOf = (path: string): string => path.match(/^\/(?:j|record)\/([\w-]{6,})(?:\/|$|\?|#)/)?.[1] ?? ''
export const BAG = typeof location === 'undefined' ? '' : bagOf(location.pathname)
/** The name of the database. The big trip keeps the one it always had. */
export const bagName = (bag: string) => (bag ? `aawara-own-${bag}` : 'aawara')
/** A key in the phone's small memory that belongs to one box only. */
export const inBag = (key: string) => (BAG ? `own.${BAG}.${key}` : key)

/** Pages that every journey has. The others belong to the phone, and look the same from everywhere. */
const TOOLS = new Set('tickets journal body money lists more keep change ask permits paper truth help rules'.split(' '))
/** Pages of the big trip, and what a journey of his own has in their place. */
const INSTEAD: Record<string, string> = { go: '', map: '/change', plan: '/change', fix: '/change' }
/** "/tickets" said inside a journey means the tickets of this journey. */
export const address = (to: string): string => {
  if (!BAG) return to
  // His papers belong to the phone. They only remember from which journey he came.
  if (to === '/papers') return `/papers?j=${BAG}`
  const day = to.match(/^\/plan\/(\d+)$/)?.[1]
  if (day) return `/j/${BAG}/change?day=${day}`
  const a = to.match(/^\/([a-z]+)(?=[/?#]|$)/)?.[1] ?? ''
  const other = INSTEAD[a]
  if (other !== undefined) return `/j/${BAG}${other}${to.match(/[?#].*$/)?.[0] ?? ''}`
  return TOOLS.has(a) ? `/j/${BAG}${to}` : to
}
/** The page inside the box: "/j/abc/tickets/x" is "/tickets/x". The first page of a journey keeps its own address. */
export const inside = (path: string): string => (BAG && path.startsWith(`/j/${BAG}/`) ? path.slice(BAG.length + 3) || `/j/${BAG}` : path)
