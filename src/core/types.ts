export const STATE_CODES = [
  'MH',
  'GA',
  'KA',
  'KL',
  'TN',
  'AP',
  'TG',
  'CG',
  'OD',
  'JH',
  'WB',
  'SK',
  'AS',
  'ML',
  'AR',
  'NL',
  'MN',
  'MZ',
  'TR',
  'BR',
  'UP',
  'UK',
  'HP',
  'PB',
  'HR',
  'RJ',
  'GJ',
  'MP',
] as const
export type StateCode = (typeof STATE_CODES)[number]

export type Confidence = 'verified' | 'single' | 'unverified'

export interface Source {
  id: string
  title: string
  url: string
  checkedOn: string
  official?: boolean
  says?: string
}

export interface Claim {
  confidence: Confidence
  sourceIds?: string[]
  howToCheck?: string
}

export type Mode = 'train' | 'bus' | 'flight' | 'shared-taxi' | 'cab' | 'ferry' | 'local'
export type BookRule = 'tatkal-ac' | 'tatkal-sl' | 'general' | 'anytime' | 'on-the-spot'

export interface Point {
  name: string
  /** As he typed it from his ticket. A map has to look for the name: the place on record is only somewhere in that town. */
  typed?: boolean
  code?: string | null
  lat?: number | null
  lng?: number | null
}

export interface LegOption extends Claim {
  mode: Mode
  name: string
  number?: string | null
  from: Point
  to: Point
  dep?: string | null
  arr?: string | null
  /** Days after the departure date. */
  arrDayOffset?: number
  /** Days between the leg's own date and the departure: 1 for "the same train tomorrow", -1 for "the night before". */
  depDayOffset?: number
  /** Running days at the boarding station: "daily" or "Mon,Thu,Sat". Anything else is treated as unknown. */
  runs?: string | null
  /** A ride nobody has looked up: only its days are known. `hours` is the guess from the map, [0, 0] when there is none. `came`: he is there already. `left` and `there`: the moment he said so himself. */
  rough?: { hours: [number, number]; home?: true; came?: true; left?: number; there?: number }
  /** It goes again and again until this hour. Missing one means waiting for the next, not for another way. */
  till?: string
  /** And it begins at this hour in the morning. */
  since?: string
  durationMin?: number | null
  km?: number | null
  fare?: { lowInr?: number | null; highInr?: number | null; cls?: string | null; note?: string | null; seenOn?: string | null } | null
  /** openNow: normal seats are already on sale, so Tatkal is only the backup. */
  book: {
    where: string
    url?: string | null
    rule: BookRule
    originDate?: string | null /** When it leaves its first station. The chart is made for that hour. */
    originTime?: string
    note?: string | null
    openNow?: boolean
  }
  fog?: { status: 'not-listed' | 'cancelled' | 'partly-cancelled' | 'unknown' | 'n/a'; note?: string | null } | null
  seatsSeen?: string | null
  /** Every class I saw on that day was waitlisted. */
  full?: boolean
  /** Nobody could tell whether a seat is left. */
  unsure?: boolean
  /**
   * `to` is only where he changes. This is where and about when the whole journey ends.
   * `dep` is when the second part leaves (a night in between means a bed there), `say` is what to do on the platform.
   */
  onward?: {
    to?: { name: string; lat: number; lng: number }
    /** Where the second one leaves, when that is another building than where he gets off. */
    from?: string
    arr?: string
    arrDayOffset?: number
    dep?: string
    depDayOffset?: number
    say?: string
    /** What else goes from there, if he misses that one too. Days count like the ones above. */
    next?: { name: string; from?: string; dep: string; arr: string; depDayOffset?: number; arrDayOffset?: number; note?: string }[]
  }
  /** Be there by this time, when the usual margin is not enough. */
  there?: string
  /** Its hour stands on his ticket and is another one than in the plan. The ticket is right. */
  onTicket?: true
  /** Not after this time of day: what it leads to would be missed. */
  before?: string
  /** This one still saves the day after the first choice is lost, even if the clock says it leaves earlier. */
  rescue?: boolean
  /** It leaves from another town, and he gets there by himself first. Without this, another town means it is not his train. */
  reach?: boolean
  /** When it has really been coming in lately, 'HH:MM', if that is not what the timetable says. */
  lately?: string
  /** The leg whose ticket already pays for this part. Nothing to buy. */
  paid?: string
  /** The state it ends in, when that is not where the leg goes. Worked out when the pack is made. */
  ends?: StateCode
  /** The state of the town where he changes. */
  via?: StateCode
  /** Legs that need no travelling once this option is taken, because it already goes there. */
  covers?: string[]
  /** States it rides past without a real stop. They do not count any more. */
  loses?: StateCode[]
  warnings?: string[]
}

export interface Leg {
  id: string
  /** Only travelled when this cut was chosen. */
  cutId?: string
  day: number
  /** For a road with no timetable: after this time of day he must not set out any more. */
  latest?: string
  date: string
  /** The day it was written for, when he has moved it himself. What was noted about it speaks of that day. */
  was?: string
  /** The day its words speak of now, once they have been moved along with it. */
  said?: string
  /** In a plan he has changed: this ride ends in a place he wants to be in (true), or where he only changes (false). */
  stop?: boolean
  from: string
  to: string
  states: StateCode[]
  primary: LegOption
  planB: LegOption[]
  ifItBreaks: string
  firstMile?: string
  lastMile?: string
}

export type ItemKind = 'move' | 'see' | 'eat' | 'rest' | 'admin' | 'sleep'

export interface TimelineItem extends Claim {
  at: string
  kind: ItemKind
  text: string
  place?: string
  lat?: number | null
  lng?: number | null
  mins?: number | null
  legId?: string | null
  /** The state this place lies in, worked out from its coordinates when the pack is made. */
  state?: StateCode
  /** Done on the phone, so it does not matter where he is. */
  anywhere?: boolean
  /** Has no address of its own, but it is in this town. */
  town?: [number, number]
  /** Happens on board of the journey as it was planned. */
  ride?: boolean
  /** Speaks of stepping out of this leg. Without that journey it is not true. */
  arrives?: string
  /** Closed on these days of the week. */
  shut?: string[]
  /** A suggestion of ours (sleep, eat, wash), not a fact about the world. It carries no trust mark. */
  choice?: boolean
  /** The day its words were written for, when that is not the day of the page it stands on. */
  said?: string
  /** It was behind him when he changed the plan. It stays as he read it then. */
  over?: boolean
}

export interface Stay extends Claim {
  area: string
  why?: string
  lat?: number | null
  lng?: number | null
  priceInr?: [number, number] | null
  walkMinFromArrival?: number | null
  ifNoRoom?: string
}

export interface TripDay {
  day: number
  date: string
  /** The day this page was written for, when he has moved it himself. */
  was?: string
  states: StateCode[]
  title: string
  base: string
  /** Only on a journey of his own: the town he comes to on this day, late enough to sleep there. Without it he sleeps in `base`. */
  sleep?: string
  covering: string
  weather?: ({ minC?: number | null; maxC?: number | null; text?: string } & Partial<Claim>) | null
  energyCost: number
  plannedSleepH: number
  timeline: TimelineItem[]
  stay?: Stay | null
  eat?: ({ dish: string; where?: string; note?: string } & Claim)[]
  cash?: string
  network?: string
  risks?: string[]
  beforeLeaving?: string[]
  planB: string
  /** The address of tonight's area in the local script, to show a driver. */
  showDriver?: { local: string; roman: string; lang: string } | null
  slack?: boolean
}

/** A place where the chain of days can be cut and joined again if a state has to go. */
export interface Cut extends Claim {
  id: string
  label: string
  removesDays: number[]
  losesStates: StateCode[]
  /** Last trip day on which this cut can still be chosen. */
  decideByDay: number
  /** It can still be chosen on this day until this hour, as long as nothing it rewrites has been travelled. */
  until?: { day: number; at: string }
  /** After that hour there is a later train for the same cut: this way of travelling this leg, until then. */
  then?: { until: { day: number; at: string }; leg: string; option: number }
  reconnect: string
  /** The neighbouring days as they look once this cut is made, so the plan never shows a place you no longer reach. */
  swap?: TripDay[]
  costNote?: string
  risk: 1 | 2 | 3
}

export interface Permit extends Claim {
  state: StateCode
  name: string
  needed: boolean
  portal?: string | null
  feeInr?: number | string | null
  processing?: string
  validity?: string
  documents?: string[]
  photoSpec?: string
  steps?: string[]
  applyBy?: string | null
  /** The entry date to write in the form. Never later than the first arrival. */
  entryOn?: string | null
  /** How many days the permit is good for, counted from entryOn. */
  coversDays?: number | null
  entryPointsOnArrival?: string
  gotchas?: string[]
  ifRefusedOrLate?: string
}

export interface FogCancellation {
  train: string
  name?: string
  cancelledOn?: string
  dateRange?: [string, string] | null
  zone?: string
  confidence: Confidence
  sourceIds?: string[]
}

export interface EmergencyNumber extends Claim {
  scope: string
  label: string
  /** null when no number could be confirmed: then only `worksFor` and `howToCheck` are shown. */
  number: string | null
  worksFor?: string
}

export interface Trouble {
  id: string
  title: string
  when?: string
  steps: string[]
  dont?: string[]
  numbers?: string[]
  confidence?: Confidence
  sourceIds?: string[]
}

export interface Rule extends Claim {
  id: string
  rule: string
  value?: string
  appliesTo?: string
}

export interface CalendarNote extends Partial<Claim> {
  date: string
  what: string
  effect?: string
  states?: string[]
}

export interface Advisory extends Partial<Claim> {
  state: string
  level: 'ok' | 'careful' | 'avoid'
  text: string
  asOf?: string
}

/** Streets around one night's stay. Points are metres east and north of `at`. */
export interface Streets {
  at: [number, number]
  /** 0 rail, 1 trunk .. 5 path */
  roads: [number, number[]][]
  water: number[][]
  /** kind: h hospital, p pharmacy, a ATM, s station, b bus, w water, c police */
  pois: [string, number, number, string][]
}

export interface TripPack {
  /** Words that were written for a state he then dropped, and what is true without it. */
  without?: {
    state: StateCode
    items: { day: number; at: string; text: string }[]
    legs: { leg: string; to?: string; warnings?: string[]; note?: string }[]
  }[]
  format: 'aawara-pack'
  version: number
  builtAt: string
  /** The mark of the first version of this trip, see core/mark.ts. */
  ask?: string
  /** Made on this phone from a journey of his own. */
  own?: true
  /** The town he set off from, and comes home to, also when no way home is planned. */
  from?: string
  /** He has said that he is home, on this day. Nothing of this journey is still to do. */
  home?: string
  /** When he changed the plan himself, on this phone. A newer trip file knows nothing of that. */
  mine?: string
  /** Days he put in himself, with nothing on them: the date, and why. */
  free?: Record<string, 'rest' | 'ill' | 'gap' | 'late'>
  /** States that were in the plan and that he has given up. */
  gone?: StateCode[]
  researchedOn: string
  startDate: string
  days: TripDay[]
  legs: Leg[]
  cuts: Cut[]
  permits: Permit[]
  fog: FogCancellation[]
  advisories: Advisory[]
  calendar: CalendarNote[]
  sources: Source[]
  verdict: { headline: string; body: string[]; full28: string[] }
  problems: string[]
  couldNotVerify: string[]
  /** General rules that would give the dates away if they sat in the public help text. */
  rules?: Rule[]
  streets?: Record<string, Sheet | Streets>
  budget: { totalInr: number; perDayInr: number; note: string }
  todo: Todo[]
}

/** One ticket or one bed inside a to-do. It ticks itself off when the ticket is saved, or the hotel. */
export interface TodoPart {
  text: string
  /** The journey it is for, and which way of travelling it (0 = first choice). */
  leg?: string
  option?: number
  /** The trip day whose night it is for. */
  day?: number
}
export interface Todo {
  id: string
  title: string
  why: string
  /** When it has to be done, in Indian time: "2026-12-30T10:00". This sorts the list. */
  by?: string
  /** What that hour is, in a few words: "Tatkal opens". */
  mark?: string
  /** After this it makes no sense any more. */
  until?: string
  /** An office that picks up only then, Monday to Friday: ["09:30", "16:00"]. */
  hours?: [string, string]
  /** Only of use if the plan still goes there. */
  state?: StateCode
  /** Only of use while he travels this journey in this way. */
  way?: { leg: string; option: number }
  /** It belongs to this trip day, and moves with it. */
  day?: number
  parts?: TodoPart[]
  /** Words from older trip files. */
  deadline?: string | null
  on?: string
  url?: string | null
  minutes?: number
}

/** One town as it lies in the trip file. Metres east and north of `at`. */
export interface Sheet {
  at: [number, number]
  /** Where every small street is drawn: x, y, radius. Outside of these only the main roads are. */
  spots: [number, number, number][]
  names: string[]
  /** One text for each class, 0 rail, 1 trunk .. 5 path. "12:AbC" carries names[12]. */
  ways: string[]
  water: string
  park: string
  /** h hospital, p pharmacy, a ATM, k bank, s station, b bus, w water, c police, t toilet */
  pois: [string, number, number, string][]
  /** Things he can see from the street. m market, t temple, q mosque, x church, f fort or monument, g park, v water, o other */
  marks: [string, number, number, string][]
}
