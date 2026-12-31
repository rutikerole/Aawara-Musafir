import { kmBetween } from '../atlas/project'
import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import sights from '../data/sights.json'
import towns from '../data/towns.json'

/** The union territories. They are not among the 28 states, so they never count as one. */
export const TERRITORIES: Record<string, { name: string; look: StateCode }> = {
  DL: { name: 'Delhi', look: 'HR' },
  CH: { name: 'Chandigarh', look: 'PB' },
  PY: { name: 'Puducherry', look: 'TN' },
  JK: { name: 'Jammu and Kashmir', look: 'HP' },
  LA: { name: 'Ladakh', look: 'HP' },
  AN: { name: 'Andaman and Nicobar', look: 'KL' },
  DD: { name: 'Daman and Diu', look: 'GJ' },
  LD: { name: 'Lakshadweep', look: 'KL' },
}
export interface Town {
  name: string
  /** The state whose print it is shown with. For a territory that is its neighbour. */
  code: StateCode
  /** Set when the town lies in a union territory: then it is no state of the 28. */
  ut?: string
  lat: number
  lng: number
  /** Station code. Empty where there is no station, or where we are not sure of the code. */
  stn: string
  alias: string[]
}
export const TOWNS: Town[] = (towns as unknown as [string, string, number, number, string, string[]][]).map(
  ([name, c, lat, lng, stn, alias]) => {
    const t = TERRITORIES[c]
    return { name, code: t ? t.look : (c as StateCode), ...(t ? { ut: t.name } : {}), lat, lng, stn, alias }
  },
)
const byName = new Map(TOWNS.map((t) => [t.name, t]))
export const townOf = (name: string) => byName.get(name)
export type Sight = { name: string; town: string; why: string; km: number }
const LORE = sights as unknown as Record<StateCode, { gate: string; dish: [string, string]; sights: [string, string, string][] }>
/** The town a state is entered by when somebody names only the state. */
export const gateOf = (c: StateCode) => byName.get(LORE[c].gate) as Town
export const dishOf = (c: StateCode) => LORE[c].dish
export const CODES = Object.keys(STATES) as StateCode[]
export const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => kmBetween([a.lat, a.lng], [b.lat, b.lng])

/** What to see from this town, the nearest first. Further than two hours away it is a journey of its own, and is left out while there is enough here. */
export function sightsNear(t: { lat: number; lng: number; code: StateCode; ut?: string }, want = 5): Sight[] {
  if (t.ut) return []
  const all = LORE[t.code].sights
    .map(([name, town, why]) => ({ name, town, why, km: Math.round(km(t, byName.get(town) as Town)) }))
    .sort((a, b) => a.km - b.km)
  const near = all.filter((s) => s.km <= 60)
  return (near.length >= 3 ? near : all.slice(0, 3)).slice(0, want)
}

/** States that ask visitors from the rest of India for an Inner Line Permit. */
export const PERMIT: Partial<Record<StateCode, string>> = {
  AR: 'https://eilp.arunachal.gov.in',
  NL: 'https://ilp.nagaland.gov.in',
  MZ: '',
  MN: '',
}
const HILLS = new Set<StateCode>(['SK', 'AR', 'NL', 'MN', 'MZ', 'ML', 'HP', 'UK'])
export interface Hop {
  km: number
  /** Hours, a wide guess from the distance and nothing else. */
  from: number
  to: number
  /** Over the sea or too far for one day on rails. */
  way: 'near' | 'day' | 'night' | 'far' | 'sea'
}
/** How far, and roughly how long. This is a guess from the map. It knows no timetable, and every page that shows it says so. */
export function hop(
  a: { lat: number; lng: number; code: StateCode; ut?: string },
  b: { lat: number; lng: number; code: StateCode; ut?: string },
): Hop {
  const line = km(a, b)
  const real = Math.round((line * 1.25) / 5) * 5
  const sea = [a.ut, b.ut].some((u) => u === TERRITORIES.AN?.name || u === TERRITORIES.LD?.name)
  const hill = HILLS.has(a.code) || HILLS.has(b.code)
  // Roads in the hills are slow for the first and the last hundred kilometres. After that he is on a train like anybody else.
  const slow = hill ? Math.min(real, 160) : 0
  const h = slow / 28 + (real - slow) / 52
  const from = Math.max(real < 8 ? 0 : 1, Math.round(h * 0.8))
  const to = Math.max(1, Math.round(h * 1.3 + 0.4))
  return { km: real, from, to, way: sea && real > 5 ? 'sea' : real < 8 ? 'near' : h > 20 ? 'far' : h > 8 ? 'night' : 'day' }
}
export const hopWords = (h: Hop) =>
  h.way === 'sea'
    ? 'By plane or ship. There is no road.'
    : h.way === 'near'
      ? 'You are nearly there.'
      : `Rough guess: ${h.from === h.to ? `about ${h.to}` : `${h.from} to ${h.to}`} ${h.to === 1 ? 'hour' : 'hours'}.${
          h.way === 'night' ? ' A night train saves a bed.' : h.way === 'far' ? ' More than one night on rails, or a flight.' : ''
        }`
