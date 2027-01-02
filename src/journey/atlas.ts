import { kmBetween } from '../atlas/project'
import { STATES } from '../atlas/states'
import type { By } from '../core/shelf'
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
/**
 * A village the map does not know carries the town it lies by in its own name: "Sethan (near Manali)". So it needs no list of its own,
 * and it comes back whole from a backup, a calendar or another phone. Where exactly it lies nobody says, and no page may pretend to know.
 */
const OWN = /^(.{2,40}?) \(near (.+)\)$/
export const ownPlace = (typed: string, near: string) => {
  const t = typed
    .replace(/[()|#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
  return `${t.charAt(0).toUpperCase()}${t.slice(1)} (near ${near.match(OWN)?.[2] ?? near})`
}
const owns = new Map<string, Town>()
export function townOf(name: string): Town | undefined {
  const known = byName.get(name) ?? owns.get(name)
  if (known) return known
  const by = byName.get(name.match(OWN)?.[2] ?? '')
  if (!by) return undefined
  // A little beside it, so that both can be touched on the map.
  const t: Town = { ...by, name, lat: by.lat + 0.07, lng: by.lng + 0.07, stn: '', alias: [] }
  owns.set(name, t)
  return t
}
export const isOwn = (name: string) => !byName.has(name) && OWN.test(name)
export type Sight = { name: string; town: string; why: string; km: number }
/** The territories, by the name they carry in `ut`. General knowledge, like the lists of the states. */
const UT_LORE: Record<string, [string, string, string][]> = {
  Delhi: [
    ['Red Fort', 'Delhi', 'Long red walls at the edge of the old city.'],
    ['Jama Masjid', 'Delhi', 'Wide steps, a great courtyard, and the lanes of old Delhi around it.'],
    ["Humayun's Tomb", 'Delhi', 'A garden tomb, older than the Taj Mahal.'],
    ['Qutub Minar', 'Delhi', 'A tower of red stone, more than 800 years old.'],
    ['Lodhi Garden', 'Delhi', 'Old tombs, lawns and people on their morning walk.'],
    ['India Gate', 'Delhi', 'Best after dark, when the families come.'],
  ],
  Chandigarh: [
    ['Rock Garden', 'Chandigarh', 'A whole people made of broken plates and bangles.'],
    ['Sukhna Lake', 'Chandigarh', 'A slow walk along the water, with the hills behind.'],
    ['Rose Garden', 'Chandigarh', 'Hundreds of kinds of roses in the middle of the city.'],
    ['Capitol Complex', 'Chandigarh', 'Le Corbusier in bare concrete. Ask at the tourist office for a tour.'],
  ],
  Puducherry: [
    ['Promenade Beach', 'Puducherry', 'No cars in the evening, only the sea and everybody walking.'],
    ['French Quarter', 'Puducherry', 'Yellow walls, bougainvillea and street names in French.'],
    ['Sri Aurobindo Ashram', 'Puducherry', 'A courtyard full of flowers, and nobody speaks.'],
    ['Basilica of the Sacred Heart', 'Puducherry', 'Red and white outside, coloured glass inside.'],
  ],
  'Jammu and Kashmir': [
    ['Dal Lake', 'Srinagar', 'Houseboats, and a shikara at first light.'],
    ['Shalimar Bagh', 'Srinagar', 'A Mughal garden that comes down to the lake in steps.'],
    ['Shankaracharya Temple', 'Srinagar', 'On its hill, with the whole valley below.'],
    ['Gulmarg Gondola', 'Gulmarg', 'A cable car up into the snow. Ask in the morning if it runs.'],
    ['Betaab Valley', 'Pahalgam', 'A green valley with a cold river, short of the big mountains.'],
    ['Raghunath Temple', 'Jammu', 'Gold inside, in the middle of the old town.'],
    ['Vaishno Devi', 'Katra', 'About 13 km on foot up to the cave. You need a registration first.'],
  ],
  Ladakh: [
    ['Leh Palace', 'Leh', 'Nine floors of mud and wood above the old town.'],
    ['Shanti Stupa', 'Leh', 'White, on a hill, for the last light. Climb slowly: the air is thin.'],
    ['Thiksey Monastery', 'Leh', 'A white hill of rooms in the valley of the Indus.'],
    ['Kargil War Memorial', 'Kargil', 'At Dras, on the road to Srinagar.'],
  ],
  'Andaman and Nicobar': [
    ['Cellular Jail', 'Port Blair', 'The prison of the freedom fighters. Stay for the evening show.'],
    ['Ross Island', 'Port Blair', 'Ruins under the roots of trees, a short boat ride away.'],
    ["Corbyn's Cove", 'Port Blair', 'The beach of the town, under palms.'],
    ['Radhanagar Beach', 'Port Blair', 'On Havelock Island, by ferry. Take a night there.'],
  ],
  'Daman and Diu': [
    ['Diu Fort', 'Diu', 'A Portuguese fort with the sea on three sides.'],
    ['Naida Caves', 'Diu', 'Light falls through holes in the rock.'],
    ["St Paul's Church", 'Diu', 'A white front, and carved dark wood inside.'],
    ['Moti Daman Fort', 'Daman', 'A small quiet town inside old walls.'],
    ['Devka Beach', 'Daman', 'Rocks, wind and an evening walk.'],
  ],
  Lakshadweep: [
    ['Kavaratti lagoon', 'Kavaratti', 'Water so clear that the boats seem to float in air.'],
    ['Ujra Mosque', 'Kavaratti', 'Old, small, with a carved wooden ceiling.'],
  ],
}
const LORE = sights as unknown as Record<StateCode, { gate: string; dish: [string, string]; sights: [string, string, string][] }>
/** The town a state is entered by when somebody names only the state. */
export const gateOf = (c: StateCode) => byName.get(LORE[c].gate) as Town
export const dishOf = (c: StateCode) => LORE[c].dish
export const CODES = Object.keys(STATES) as StateCode[]
export const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => kmBetween([a.lat, a.lng], [b.lat, b.lng])

/** What to see from this town, the nearest first. Further than two hours away it is a journey of its own, and is left out while there is enough here. */
export function sightsNear(t: { lat: number; lng: number; code: StateCode; ut?: string; name?: string }, want = 5): Sight[] {
  if (t.name && isOwn(t.name)) return []
  const all = (t.ut ? (UT_LORE[t.ut] ?? []) : LORE[t.code].sights)
    .map(([name, town, why]) => ({ name, town, why, km: Math.round(km(t, byName.get(town) as Town)) }))
    .sort((a, b) => a.km - b.km)
  const near = all.filter((s) => s.km <= 60)
  // What lies further away is another stop, not something to see from here.
  // In the mountains sixty kilometres on the map can be a whole day on the road, over a pass that may be closed.
  const far = HILLS.has(t.code) ? HIGH : FAR
  // Whoever names only a state starts at its gate, and is shown a little more of it.
  const few = (t as { name?: string }).name === gateOf(t.code).name ? 3 : 1
  return (near.length >= few || far === HIGH ? near : all.filter((s) => s.km <= far).slice(0, 3)).slice(0, want)
}
const FAR = 150
const HIGH = 60
/** Where people go after the gate, in the big states. The lists of sights are too short to tell. */
const THEN: Partial<Record<StateCode, string[]>> = {
  RJ: ['Udaipur', 'Jodhpur', 'Jaisalmer'],
  KL: ['Munnar', 'Alappuzha', 'Thiruvananthapuram'],
  HP: ['Manali', 'Dharamshala', 'Dalhousie'],
  UK: ['Rishikesh', 'Mussoorie', 'Nainital'],
  PB: ['Anandpur Sahib', 'Patiala'],
  UP: ['Agra', 'Lucknow', 'Prayagraj'],
  MP: ['Khajuraho', 'Ujjain', 'Gwalior'],
  GJ: ['Bhuj', 'Dwarka', 'Junagadh'],
  MH: ['Nashik', 'Mahabaleshwar', 'Kolhapur'],
  KA: ['Mysuru', 'Hampi', 'Gokarna'],
  TN: ['Madurai', 'Thanjavur', 'Rameswaram'],
  AP: ['Tirupati', 'Visakhapatnam'],
  TG: ['Warangal'],
  OD: ['Puri'],
  WB: ['Darjeeling'],
  AS: ['Kaziranga', 'Majuli'],
  ML: ['Cherrapunji', 'Dawki'],
  SK: ['Pelling', 'Lachung'],
  BR: ['Bodh Gaya', 'Rajgir'],
  CG: ['Jagdalpur'],
  AR: ['Ziro', 'Tawang'],
}
/** The towns of a state that are worth a night of their own, the richest first, none next to another. */
export function townsIn(c: StateCode, want: number): Town[] {
  const gate = gateOf(c)
  const out = [gate]
  const known = (THEN[c] ?? []).flatMap((n) => byName.get(n) ?? []).filter((t) => t.code === c && km(gate, t) > 30)
  out.push(...known.slice(0, Math.max(0, want - 1)))
  const rich = [...new Set(LORE[c].sights.map((s) => s[1]))]
    .map((n) => byName.get(n) as Town)
    .map((t) => ({ t, n: sightsNear(t, 9).filter((s) => s.km <= 60).length, far: km(gate, t) }))
    .sort((a, b) => b.n - a.n || a.far - b.far)
  for (const { t } of rich) if (out.length < want && out.every((o) => km(o, t) > 60)) out.push(t)
  return out
}
/** Parts of the country, as people say them. */
export const REGIONS: { name: string; look: StateCode; codes: StateCode[]; say: RegExp }[] = [
  {
    name: 'Northeast',
    look: 'ML',
    codes: ['AS', 'ML', 'TR', 'MZ', 'MN', 'NL', 'AR'],
    say: /\bnorth\s*-?\s*east|\bseven sisters\b|पूर्वोत्तर/i,
  },
  {
    name: 'The South',
    look: 'KL',
    codes: ['KA', 'KL', 'TN', 'AP', 'TG'],
    say: /\bsouth(?:ern)?\b|\bdakshin\b|दक्षिण/i,
  },
  {
    name: 'Himalaya',
    look: 'HP',
    codes: ['HP', 'UK', 'SK'],
    say: /\bhimalayas?\b|\bmountains?\b|\bpaha[dr]\w*\b|\bhills?\b|हिमालय|पहाड़/i,
  },
  { name: 'The West', look: 'RJ', codes: ['RJ', 'GJ', 'MH', 'GA'], say: /\bwest(?:ern)?\b|पश्चिम/i },
  { name: 'The East', look: 'OD', codes: ['WB', 'OD', 'JH', 'BR'], say: /\beast(?:ern)?\b/i },
  { name: 'The North', look: 'HP', codes: ['PB', 'HR', 'HP', 'UK', 'UP', 'RJ'], say: /\bnorth(?:ern)?\b|\buttar bharat\b/i },
  { name: 'The middle', look: 'MP', codes: ['MP', 'CG'], say: /\bcentral\b|\bmiddle\b/i },
]

/** States that ask visitors from the rest of India for an Inner Line Permit. */
export const PERMIT: Partial<Record<StateCode, string>> = {
  AR: 'https://eilp.arunachal.gov.in',
  NL: 'https://ilp.nagaland.gov.in',
  MZ: '',
  MN: '',
}
/** Towns people fly to, from general knowledge. It says nothing about a flight on a day, and a name that is missing is only one I do not know. */
const AIR = new Set(
  'Delhi|Mumbai|Pune|Bengaluru|Chennai|Kolkata|Hyderabad|Ahmedabad|Kochi|Thiruvananthapuram|Kozhikode|Kannur|Coimbatore|Madurai|Tiruchirappalli|Tirupati|Visakhapatnam|Vijayawada|Mangaluru|Hubballi|Belagavi|Mysuru|Panaji|Goa|Nagpur|Nashik|Chhatrapati Sambhajinagar|Kolhapur|Indore|Bhopal|Jabalpur|Gwalior|Khajuraho|Raipur|Jagdalpur|Bhubaneswar|Ranchi|Deoghar|Patna|Gaya|Bodh Gaya|Varanasi|Lucknow|Prayagraj|Ayodhya|Gorakhpur|Agra|Jaipur|Udaipur|Jodhpur|Jaisalmer|Bikaner|Amritsar|Chandigarh|Dehradun|Srinagar|Jammu|Leh|Dharamshala|Guwahati|Dibrugarh|Jorhat|Silchar|Shillong|Aizawl|Imphal|Dimapur|Agartala|Itanagar|Surat|Vadodara|Rajkot|Bhuj|Jamnagar|Port Blair|Puducherry'.split(
    '|',
  ),
)
const HILLS = new Set<StateCode>(['SK', 'AR', 'NL', 'MN', 'MZ', 'ML', 'HP', 'UK'])
export interface Hop {
  km: number
  /** Hours, a wide guess from the distance and nothing else. */
  from: number
  to: number
  /** Over the sea or too far for one day on rails. */
  way: 'near' | 'day' | 'night' | 'far' | 'sea'
  by?: By
  /** By train, and here I know of no station. */
  rail?: string[]
  /** By plane, and here I know of no airport. */
  air?: string[]
  /** One end is a place only he knows. */
  own?: true
}
type HopEnd = { lat: number; lng: number; code: StateCode; ut?: string; name?: string; town?: string }
/** How far, and roughly how long. This is a guess from the map. It knows no timetable, and every page that shows it says so. */
export function hop(a: HopEnd, b: HopEnd, by?: By): Hop {
  const ends = [a, b].map((x) => x.name ?? x.town ?? '').filter(Boolean)
  const rail = by === 'train' ? ends.filter((x) => townOf(x) && !townOf(x)?.stn).map((x) => x.replace(OWN, '$1')) : []
  const air = by === 'flight' ? ends.filter((x) => !AIR.has(x)).map((x) => x.replace(OWN, '$1')) : []
  const line = km(a, b)
  const real = Math.round((line * 1.25) / 5) * 5
  const sea = [a.ut, b.ut].some((u) => u === TERRITORIES.AN?.name || u === TERRITORIES.LD?.name)
  const hill = HILLS.has(a.code) || HILLS.has(b.code)
  // Roads in the hills are slow for the first and the last hundred kilometres. After that he is on a train like anybody else.
  const slow = hill ? Math.min(real, 160) : 0
  const road = slow / 28 + (real - slow) / (by === 'bike' ? 40 : 52)
  // In the air two hours, and before and after it the way to the airport, the queue and the bag.
  const flies = by === 'flight' && real > 350
  const h = flies ? 5 + real / 700 + (hill ? 2 : 0) : road
  const from = Math.max(real < 8 ? 0 : 1, Math.round(h * 0.8))
  const to = Math.max(1, Math.round(h * 1.3 + 0.4))
  return {
    km: real,
    from,
    to,
    way: sea && real > 5 ? 'sea' : real < 8 ? 'near' : flies ? 'day' : h > 20 ? 'far' : h > 8 ? 'night' : 'day',
    ...(by ? { by } : {}),
    ...(rail.length ? { rail } : {}),
    ...(air.length ? { air } : {}),
    ...(ends.some(isOwn) ? { own: true as const } : {}),
  }
}
/** He sits at the wheel himself: nobody drives through the night. */
const steers = (h: Hop) => h.by === 'car' || h.by === 'bike'
/** `ground`: he does not fly. */
export const hopWords = (h: Hop, ground = false) =>
  h.own && h.km < 60
    ? 'I do not know this place, so I do not know how far it is. Ask in the town before it.'
    : h.way === 'sea'
      ? 'By plane or ship. There is no road.'
      : h.way === 'near'
        ? 'You are nearly there.'
        : `Rough guess: ${h.from === h.to ? `about ${h.to}` : `${h.from} to ${h.to}`} ${h.to === 1 ? 'hour' : 'hours'}.${
            steers(h) && h.to > 9
              ? ' Too long for one day at the wheel. Sleep on the way.'
              : h.by === 'flight' && h.way === 'day' && h.km > 350
                ? ' Door to door, with the airport.'
                : h.way === 'night'
                  ? h.by === 'bus'
                    ? ' A night bus saves a bed.'
                    : ' A night train saves a bed.'
                  : h.way === 'far'
                    ? h.by === 'bus'
                      ? ' Very long for a bus. Look at the train first.'
                      : h.by || ground
                        ? ' More than one night on rails.'
                        : ' More than one night on rails, or a flight.'
                    : ''
          }${h.rail ? ` I know no station in ${h.rail.join(' and ')}. That part is by road.` : ''}${h.air ? ` I know no airport in ${h.air.join(' or ')}. Look for one near it, and plan the road from there.` : ''}`
