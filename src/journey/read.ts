import { STATES } from '../atlas/states'
import { addDays, daysBetween, istDate, now } from '../core/clock'
import type { StateCode } from '../core/types'
import { CODES, gateOf, km, REGIONS, type Town, townsIn } from './atlas'
import { type Hit, hits, isName, NEVER, plain } from './names'
import { bestOrder } from './plan'
import { dayRoles, roles, SAME_DAY } from './roles'
import { type By, budgetIn, datesIn, noFlight, rideIn, ridesIn, soonIn, spansIn, THRIFT, tidy } from './when'

export { steps } from './letters'
export { suggest } from './names'
export { datesIn } from './when'

/**
 * Reads a plan the way a friend would: finds the towns and states in it, in their order, with the days and dates beside them.
 * It never adds a place that is not there. What it is not sure of it says.
 */
export interface Found {
  town: Town
  /** Only the state was named, so the town is our suggestion. */
  onlyState: boolean
  /** Days the plan gives this place, if it says so. */
  days?: number
  /** As it stood in the plan, when it was not spelt the way we know it. */
  read?: string
}
export interface Reading {
  from: Town | null
  stops: Found[]
  /** Days of the whole journey, if the plan says so. */
  days: number | null
  start: string | null
  notes: string[]
  /** The last day he has: back at home, or at the end of it. */
  end: string | null
  /** Places he does not want. */
  not: Avoid[]
  /** He comes back to where he set off. */
  back: boolean
  /** Rupees for all of it, if he says a number. */
  budget: number | null
  thrift: boolean
  by: By | null
  /** No flights. */
  ground?: boolean
  /** "Nainital or Mussoorie": he has not chosen yet. */
  either: Found[]
}
export interface Avoid {
  name: string
  code: StateCode
  /** Only one town of the state. Without it he wants nothing of the state. */
  town?: string
}
export const NOTHING: Reading = {
  from: null,
  stops: [],
  days: null,
  start: null,
  notes: [],
  end: null,
  not: [],
  back: false,
  budget: null,
  thrift: false,
  by: null,
  either: [],
}

const COUNT: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
/** "8 states", "south india", "all of the northeast": he says how much, and we say which. */
function wide(t: string, from: Town | null): { codes: StateCode[]; note?: string } | null {
  const said =
    t.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:\p{L}+\s+){0,2}?(?:states?|rajya)\b/iu) ??
    t.match(/(\d{1,2})\s*राज्य/)
  const n = said ? (COUNT[(said[1] as string).toLowerCase()] ?? Number(said[1])) : 0
  if (n >= 28 || /\b(all|every|each|twenty.?eight)\b[^.\n]{0,20}\bstates?\b/i.test(t) || /(सभी|सारे)\s*राज्य/.test(t)) return { codes: CODES }
  // A page about hills is no wish to see them all. A wish is short.
  const region =
    t.trim().split(/\s+/).length <= 14 &&
    /\b(?:india|bharat|states?|days?|din|trip|tour|visit|go|weeks?)\b|^\W*(?:\p{L}+\W+){0,1}\p{L}+\W*$/iu.test(t)
      ? REGIONS.find((r) => r.say.test(t))
      : undefined
  const all = region?.codes ?? CODES
  if (!n) return region ? { codes: all } : null
  if (n >= all.length) return { codes: all }
  const near = (at: Town, list: StateCode[]) => [...list].sort((a, b) => km(at, gateOf(a)) - km(at, gateOf(b))).slice(0, n)
  if (from) {
    // He is at home there already: that one is no journey.
    const rest = all.filter((c) => from.ut || c !== from.code)
    return {
      codes: near(from, rest.length >= n ? rest : all),
      note: `The ${n} states nearest to ${from.name}. Take out what you do not want.`,
    }
  }
  // Nobody said where he sets off: the few that lie closest together. The far corners ask for permits and slow roads.
  const easy = region ? all : all.filter((c) => !['AS', 'ML', 'TR', 'MZ', 'MN', 'NL', 'AR', 'SK'].includes(c))
  const tight = (easy.length >= n ? easy : all)
    .map((c) => near(gateOf(c), easy.length >= n ? easy : all))
    .map((codes) => {
      const way = bestOrder(
        null,
        codes.map((c) => ({ town: gateOf(c) })),
      )
      return { codes, long: way.reduce((a, s, i) => a + (i ? km((way[i - 1] as { town: Town }).town, s.town) : 0), 0) }
    })
    .sort((a, b) => a.long - b.long)[0]
  return tight ? { codes: tight.codes, note: `${n} states that lie close together. Say "from Pune", and I take the ones near you.` } : null
}

/** Words that stand in a plan and are no place. */
const TALK = new Set(
  'want visit trip tour journey travel going plan planning from start with without family friends friend wife husband solo alone only also some more many good best nice food eating shopping trekking trek trip days nights week weekend month year today tomorrow morning evening night next then after before between around about maybe please help make give show cover explore see seeing roam ghumna ghumne jana jaana chahta chahiye mujhe mera main hain karna karne lekar tak wala budget cheap rupees train trains flight flights bike car road bus hotel hostel stay rest return back home beach beaches temple temples mountain mountains hills fort forts lake lakes city cities town towns village place places state states whole complete india bharat like love would could should will need have this that these those where what when which start starting begin total overall including relax party photos reels record skip avoid except without back home return round under leaving leave reach starting wapas vapas parat ghar office exam exams finally over parents mummy papa mom kids bachche friends dosto dost doston yaar bhai suno batao banao dikhao plan please pls low high cheap sasta saste paise paisa hazaar hajar lakh rupaye pehle baad uske phir jaldi aaram sath saath aana jaane jaate jayenge jaunga jaungi nikalna nikalte nikalenge chalte chalenge chahiye pura poora sirf bahut thoda accha achha mast around maximum minimum first second third last kids couple honeymoon weekend temples mostly crowded solo ride scenic route quick relaxed student students adventure nature peace hiking photography waterfalls visit darshan khatam ghumao ghumne dekhna dekhne batana divas aamhi amhi mala jaycha jaychay jaychayy yaycha aahe ahet asel karun karke hokar sodun madhe karaycha phirayla phirta'.split(
    ' ',
  ),
)
/** Words of Hindi and Marathi that stand where a town could stand. */
const TALK_HI =
  /^(?:बस|ट्रेन|गाड़ी|गाडी|कार|बाइक|फ्लाइट|विमान|सुबह|सकाळी|दोपहर|दुपारी|शाम|संध्याकाळी|रात|रात्री|निकल\S*|शुरू|सुरू|जाना|जाऊ\S*|जाण\S*|जायच\S*|वापस|वापसी|परत|घर|घूम\S*|फिर|फिरा\S*|मुझे|मला|आम्ही|हम|चल\S*|लेकर|होकर|पहले|पहिले|बाद|नंतर|सिर्फ|फक्त|दिन|दिवस|कल|उद्या|आज|परसों|सीधे|सीधा|थेट|दूर|पास|जवळ|आगे|पुढे|कहीं|कुठे|दोस्त\S*|मित्र\S*|परिवार|कुटुंब|अकेल\S*|एकट\S*|समुद्र|मंदिर|मंदिरे|पहाड़|डोंगर|पहुंच\S*|पहुँच\S*|पोहोच\S*|छुट्टी|शादी|लग्न|रेल\S*|स्टेशन|स्टैंड|स्टँड|हवाई|टैक्सी|जीप|ऑटो|रिक्शा|अपन\S*|आपल\S*|हमार\S*|मेर\S*|माझ\S*|आमच\S*|उसके|त्यानंतर|इसके|किसी|कोई|कोणत\S*)$/u
/** "Solapur to Tuljapur", "सोलापुर से तुलजापुर फिर": one end is a town, so the other one is a place as well. */
function beside(t: string, found: Hit[]): string[] {
  const out: string[] = []
  const LINK = '(?:\\s*(?:→|->|–|—)\\s*|\\s+(?:to|then|and|via|se|phir|fir|aur|ani|mag|से|फिर|और|मग|आणि|नंतर|तक)\\s+)'
  const NAME = "([\\p{L}][\\p{L}\\p{M}'’]{3,})"
  const right = new RegExp(`^(${LINK})${NAME}(?![\\p{L}\\p{M}])`, 'iu')
  const left = new RegExp(`(?:^|[\\s,:–—-])${NAME}(${LINK})$`, 'iu')
  const free = (from: number, to: number) => !found.some((h) => h.from < to && h.to > from)
  const ok = (w: string) =>
    !(isName(w) || TALK.has(w.toLowerCase()) || NEVER.has(w.toLowerCase()) || TALK_HI.test(w)) &&
    !(ridesIn(w).length || datesIn(w, '2026-01-01').length || soonIn(w, '2026-01-01').length) &&
    // In Latin letters a name begins with a big one.
    (/^\p{Lu}\p{Ll}/u.test(w) || /^\p{Script=Devanagari}/u.test(w))
  // After "then" and "and" anything can come. There the word has to stand alone: the row ends, or goes on with "then".
  const firm = (link = '') => !/फिर|और|मग|आणि|नंतर|phir|fir|aur|ani|mag|then|and/i.test(link)
  const ends = new RegExp(`^(?:\\s*(?:$|[,.;\\n])|${LINK}\\S)`, 'iu')
  for (const h of found) {
    const r = t.slice(h.to, h.to + 50).match(right)
    const from = h.to + (r?.[1]?.length ?? 0)
    if (r?.[2] && free(from, from + r[2].length) && ok(r[2]) && (firm(r[1]) || ends.test(t.slice(from + r[2].length)))) out.push(r[2])
    const l = t.slice(Math.max(0, h.from - 50), h.from).match(left)
    const to = h.from - (l?.[2]?.length ?? 0)
    if (l?.[1] && free(to - l[1].length, to) && ok(l[1]) && firm(l[2])) out.push(l[1])
  }
  return out
}
/** What stands between two commas like a place, and is none that we know. */
function strange(t: string, found: Hit[]): string[] {
  if (!found.length) return []
  // A page out of a camera is full of such words. There only the two ends of a ride are looked at.
  if (t.length > 400) return [...new Set(beside(t, found))]
  const out: string[] = []
  let at = 0
  const parts = t.split(/([,;\n/]|\b(?:and|then|to|aur|phir|fir|se|ani|from)\b)/i).map((part) => {
    const from = at
    at += part.length
    return { part, from, to: at, known: found.some((h) => h.from < at && h.to > from) }
  })
  for (const [i, { part, known }] of parts.entries()) {
    if (known || /["()\d]/.test(part)) continue
    // A name has a big letter, or it stands in a list between names.
    // It stands in a row, between commas, beside a place that is known. With a small letter it needs one on both sides.
    const row = (p?: { part: string }) => !p || /^(?:,|\n|and|aur|ani)$/i.test(p.part)
    if (!row(parts[i - 1]) || !row(parts[i + 1])) continue
    const beside = [parts[i - 2]?.known, parts[i + 2]?.known]
    const listed = parts.some((p, k) => p.known && Math.abs(k - i) <= 4)
    if (!(beside[0] && beside[1]) && !(/^\s*[A-Z]/.test(part) && listed)) continue
    if (ridesIn(part).length || datesIn(part, '2026-01-01').length || soonIn(part, '2026-01-01').length) continue
    const words = part.trim().split(/\s+/)
    if (
      words.length <= 2 &&
      !words.some(isName) &&
      words.every((w) => /^[\p{L}\p{M}'’-]{4,}$/u.test(w) && !TALK.has(w.toLowerCase()) && !NEVER.has(w.toLowerCase()))
    )
      out.push(words.join(' '))
  }
  return [...new Set([...out, ...beside(t, found)])]
}

const WHOLE = /\b(?:total|whole|overall|altogether|all in all|kul)\b|\b(?:trip|journey|tour)\b|कुल|एकूण/iu

/** The town where a state begins, but not one he does not want. */
export const gateBut = (c: StateCode, no: Set<string>): Town => townsIn(c, 6).find((t) => !no.has(t.name)) ?? gateOf(c)

/**
 * The rides of a dated list. The first one leaves his home, the last one may bring him back. A town that stands only in rides, next door
 * to a place he stays in, is its station and no stop. Null if the list is not of that kind.
 */
function ridden(t: string, found: Hit[], dates: { from: number }[]): { from: Town; stops: Hit[]; back: boolean } | null {
  if (dates.length < 2) return null
  const line = (at: number) => t.slice(t.lastIndexOf('\n', at - 1) + 1, (t.indexOf('\n', at) + 1 || t.length + 1) - 1)
  const rides = found.flatMap((a, i) => {
    const b = found[i + 1]
    return a.town && b?.town && /^\s*(?:to|-+|–|—|->|→|>|se)\s*$/i.test(t.slice(a.to, b.from)) && RIDES.test(line(a.from)) ? [{ a, b }] : []
  })
  const [first] = rides
  const last = rides.at(-1)
  if (!first || !last || first.a !== found[0]) return null
  const home = first.a.town as Town
  const back = last !== first && last.b.town === home && last.b === found.findLast((h) => h.town)
  const on = new Set(rides.flatMap((r) => [r.a, r.b]))
  const only = (h: Hit) =>
    on.has(h) || /\b(?:reach|arrive(?: at| in)?|get down at|station|stand)\s*$/i.test(t.slice(Math.max(0, h.from - 14), h.from))
  const stays = found.filter((h) => h.town && h.town !== home && !only(h)).map((h) => h.town as Town)
  const stops = found.filter((h) => {
    if (h.town === home) return !back && h !== first.a
    const { town } = h
    if (!town || stays.includes(town)) return true
    return !stays.some((s) => km(s, town) < 40)
  })
  return stops.length ? { from: home, stops, back } : null
}
const RIDES = /\b(?:bus|train|flight|fly|cab|taxi|jeep|ferry|overnight|express|sleeper|volvo|\d{5})\b|\d{1,2}[:.]\d\d/i

/** Reads a whole plan. `today` is only used for dates without a year. */
export function readPlan(text: string, today = istDate(now())): Reading {
  const notes: string[] = []
  const t = tidy(text)
  let found = hits(t)
  const named = [...found]
  const dates = datesIn(t, today)
  // What he typed or said himself is understood by its words. A printed page, a table or a list of days by its lines.
  const typed = t.length <= 600 && [...t.matchAll(/\bday\s*[-:]?\s*\d/gi)].length < 2 && t.split('\n').length <= 8
  const role = typed ? roles(t, found) : null

  // Where he sets off. "From Pune to Goa", "start: Pune", "Pune se".
  let from: Town | null = null
  if (role) {
    from = role.from ? (role.from.town ?? gateOf(role.from.state as StateCode)) : null
    found = role.stops
  }
  // A list with dates and rides in it: "21:00 bus Pune to Hospet" ... "20:00 bus Hospet to Pune".
  const way = role ? null : ridden(t, found, dates)
  if (way) {
    from = way.from
    found = way.stops
  }
  const startAt =
    role || way
      ? -1
      : found.findIndex(
          (h) =>
            /(?:\b(?:from|starting(?: (?:from|at|in))?|starts?(?: (?:from|at|in))?|departure|leaving|leave|(?:i|we)(?: am|'?m| are)?(?: now| currently)?(?: (?:live|stay|living|staying))? in|based in|home(?: is)?(?: in)?)\s*(?:point|city|town)?\s*[:\-–]?\s*|से शुरू\s*)$/i.test(
              t.slice(Math.max(0, h.from - 28), h.from),
            ) || /^ (?:se|से|पासून)(?![\p{L}\p{M}])/u.test(t.slice(h.to, h.to + 7)),
        )
  if (startAt >= 0) {
    const h = found[startAt] as Hit
    from = h.town ?? gateOf(h.state as StateCode)
    found.splice(startAt, 1)
  } else if (!role && !way && found.length === 2) {
    // "Pune to Goa": the first one is where he stands. With a number in between it is a stop like the others.
    const [a, b] = found as [Hit, Hit]
    if (a.town && /^\s*(?:to|se|->|→)\s*$/i.test(t.slice(a.to, b.from)) && !/\bday\s*[-:]?\s*\d/i.test(t)) {
      from = a.town
      found.splice(0, 1)
    }
  }
  const not: Avoid[] = [
    ...new Map(
      (role?.not ?? []).map((h) => {
        const code = (h.town?.code ?? h.state) as StateCode
        const name = h.town?.name ?? STATES[code].name
        return [name, { name, code, ...(h.town ? { town: name } : {}) }] as const
      }),
    ).values(),
  ]
  const noState = new Set(not.flatMap((a) => (a.town ? [] : [a.code])))
  const noTown = new Set(not.flatMap((a) => (a.town ? [a.town] : [])))
  if (!found.length && !role?.either.length) {
    const w = wide(t, from)
    if (w) {
      w.codes = w.codes.filter((c) => !noState.has(c))
      const way =
        w.codes.length === CODES.length && !from
          ? w.codes
          : bestOrder(
              from,
              w.codes.map((c) => ({ town: gateOf(c), c })),
            ).map((x) => x.c)
      found = way.map((state) => ({ state, from: 0, to: 0, off: 0, said: STATES[state].name }))
      if (w.note) notes.push(w.note)
    }
  }
  const unknown = strange(t, named)
  if (unknown.length) {
    const many = unknown.length > 1
    notes.push(
      `I do not know ${unknown.slice(0, 4).join(', ')}, so ${many ? 'they are' : 'it is'} not in the list. Put ${many ? 'them' : 'it'} in with "Add a place": under its own name, or the next bigger town.`,
    )
  }
  // Without this the hours of a list would be lost in silence.
  if (dates.length > 1 && [...t.matchAll(/(?<![\d:.])\d{1,2}[:.]\d\d(?![\d:.])/g)].length > 1)
    notes.push('The hours in your plan are not taken over. Write them on the tickets. Then the whole app goes by them.')

  // A list with numbers is read by its numbers, whatever order the lines came in.
  const num = found.map((h) => {
    const before = t.slice(Math.max(0, h.from - 8), h.from)
    const m = before.match(/(?:^|[^\d./-])(\d{1,2})\s*[.):\]–-]?\s*(?:[^\p{L}\d\s]\s*)?$/u)
    return m && !dates.some((d) => h.from - 8 < d.to && h.from >= d.to) ? Number(m[1]) : null
  })
  // A number the camera could not make out follows from its neighbours, above and below or in the same of two columns.
  const got = [...num]
  got.forEach((n, i) => {
    if (n !== null) return
    const [a2, a1, b1, b2, b3] = [got[i - 2], got[i - 1], got[i + 1], got[i + 2], got[i + 3]]
    if (a1 && b1 && b1 - a1 === 2) num[i] = a1 + 1
    else if (a2 && b2 && b2 - a2 === 2) num[i] = a2 + 1
    else if (b1 && b2 && b3 && b3 - b1 === 1 && b2 !== b1 + 1) num[i] = b2 - 1
  })
  const listed = num.filter((n) => n !== null) as number[]
  if (listed.length >= 4 && listed.length >= found.length * 0.6 && !/\bday\b/i.test(t)) {
    const twice = [...new Set(listed.filter((n, i) => listed.indexOf(n) !== i))]
    const order = found.map((h, i) => ({ h, n: num[i] ?? null, i }))
    // One without a number stays behind the one it stood behind.
    let last = 0
    const keyed = order.map((o) => {
      last = o.n ?? last
      return { ...o, k: last }
    })
    if (keyed.some((o, i) => i > 0 && o.k < (keyed[i - 1]?.k ?? 0))) {
      keyed.sort((a, b) => a.k - b.k || a.i - b.i)
      found = keyed.map((o) => o.h)
    }
    if (twice.length)
      notes.push(
        `The number ${twice.sort((a, b) => a - b).join(', ')} stands there more than once. I kept both places, in the order I read them.`,
      )
  }

  // A state beside its own towns is a heading, not one more stop.
  const towns = new Set(found.flatMap((h) => (h.town && !h.town.ut ? [h.town.code] : [])))
  let list = found.filter((h) => !(h.state && towns.has(h.state)))

  // Named again later: once is enough, unless he comes home to where he set off.
  const seen = new Set<string>()
  const again: string[] = []
  let home = false
  const nameOf = (h: Hit) => h.town?.name ?? STATES[h.state as StateCode].name
  list = list.filter((h, i) => {
    const k = nameOf(h)
    if (from && h.town === from && i === list.length - 1 && i > 0) {
      home = true
      return false
    }
    if (!seen.has(k)) return Boolean(seen.add(k))
    if (i > 1 && i === list.length - 1 && k === nameOf(list[0] as Hit)) {
      from ??= h.town ?? gateOf(h.state as StateCode)
      home = true
    }
    // "Kochi: walk through Fort Kochi" says it twice and means one stop.
    else if (k !== nameOf(list[i - 1] as Hit)) again.push(k)
    return false
  })
  if (again.length) notes.push(`Named twice, kept once: ${[...new Set(again)].slice(0, 4).join(', ')}.`)

  const stops: (Found & { h: Hit })[] = list.map((h) => ({
    h,
    town: h.town ?? gateBut(h.state as StateCode, noTown),
    onlyState: !h.town,
    // Another town's name for it: he is told what it was taken for.
    ...(h.off > 0 || (h.town && !plain(h.town.name).startsWith(plain(h.said).slice(0, 2))) ? { read: h.said.trim() } : {}),
  }))

  // How long. "Day 4:" and dates beside the places say it best, then "3 days in Goa".
  let days: number | null = null
  let start: string | null = null
  const marks = [...t.matchAll(/\bday\s*[-:]?\s*(\d{1,3})(?:\s*(?:-|–|to|&|and)\s*(?:day\s*)?(\d{1,3}))?/gi)].map((m) => ({
    n: Number(m[1]),
    last: Number(m[2] ?? m[1]),
    from: m.index,
    to: m.index + m[0].length,
  }))
  const under = (at: { from: number }[], h: Hit) => at.findLastIndex((m) => m.from < h.from)
  if (marks.length >= 2 && stops.length) {
    days = Math.max(...marks.map((m) => m.last))
    const at = stops.map((s) => marks[under(marks, s.h)])
    stops.forEach((s, i) => {
      const m = at[i]
      if (!m) return
      const next = at.slice(i + 1).find((x) => x && x.n > m.n)
      const alone = at[i + 1] !== m
      s.days = alone ? Math.max(1, (next?.n ?? (days as number) + 1) - m.n) : 0
    })
  } else if (
    new Set(stops.map((s) => under(dates, s.h)).filter((n) => n >= 0)).size >= 2 &&
    stops.filter((s) => under(dates, s.h) >= 0).length >= stops.length * 0.6
  ) {
    const first = dates.reduce((a, d) => (d.date < a ? d.date : a), dates[0]?.date as string)
    const end = dates.reduce((a, d) => (d.date > a ? d.date : a), first)
    if (daysBetween(first, end) <= 366) {
      start = first
      days = daysBetween(first, end) + 1
      const at = stops.map((s) => dates[under(dates, s.h)]?.date ?? first)
      stops.forEach((s, i) => {
        const next = at.slice(i + 1).find((x) => x > (at[i] as string))
        s.days = at[i + 1] === at[i] ? 0 : Math.max(1, daysBetween(at[i] as string, next ?? addDays(end, 1)))
      })
    }
  }
  // One place and a list of dates: the dates say how long all of it takes.
  if (way && days === null) {
    const all = dates.map((d) => d.date).sort()
    const n = daysBetween(all[0] as string, all.at(-1) as string) + 1
    if (n <= 366) [start, days] = [all[0] as string, n]
  }
  if (days === null) {
    // What stands in the box but is no stop takes no days: "Raipur se, char din" are the days of the journey.
    const of = (h: Hit) => stops.find((q) => q.town === h.town || (q.onlyState && q.town.code === h.state))
    const said = spansIn(t).filter((s) => !dates.some((d) => s.from < d.to && s.to > d.from))
    // "I thought 10 days, now only 6": the old number is gone.
    const old = (s: { from: number; to: number }) =>
      /(?:\bpehle\b|\bwas\b|\bearlier\b|\bthought\b|पहले)[^\d,.]{0,20}$/iu.test(t.slice(Math.max(0, s.from - 28), s.from)) ||
      /^\s*(?:tha|thi|था|थे|होते)(?![\p{L}\p{M}])/iu.test(t.slice(s.to, s.to + 8)) ||
      // "3 days. Actually make it 4 days"
      said.some(
        (x) => x.from > s.from && /\b(?:make (?:it|that)|actually|sorry)[^\d]{0,12}$/i.test(t.slice(Math.max(0, x.from - 24), x.from)),
      )
    const spans = said.some((s) => !old(s)) ? said.filter((s) => !old(s)) : said
    const sure = new Map<(typeof spans)[number], Found>()
    const maybe = new Map<(typeof spans)[number], Found>()
    const whole = spans.find((s) => {
      const left = Math.max(0, s.from - 22, ...named.filter((h) => h.to <= s.from).map((h) => h.to))
      const near = `${t.slice(left, s.from).split(/[.\n]/).at(-1)}|${t.slice(s.to, s.to + 22).split(/[.\n]/)[0]}`
      return WHOLE.test(near) || /\b(?:whole thing|in all|jisme|tyat)\b|त्यात|जिसमें/iu.test(near.split('|')[1] ?? '')
    })
    for (const s of spans) {
      if (s === whole) continue
      const before = named.findLast((h) => h.to <= s.from)
      const after = named.find((h) => h.from >= s.to)
      const a = before && of(before)
      const b = after && of(after)
      const gapA = before ? t.slice(before.to, s.from) : ''
      const gapB = after ? t.slice(s.to, after.from) : ''
      if (a && /^\s*(?:me|mein|main|mai|में|मध्ये|madhe|ला|la|ko|को|[-–:(]|for only|only|sirf)\s*(?:sirf|only|bas|फक्त)?\s*$/iu.test(gapA))
        sure.set(s, a)
      else if (b && /^\s*(?:in|at|around)\s*$/i.test(gapB)) sure.set(s, b)
      else if (a && /^\s*[,(:-]?\s*(?:for|ke liye|के लिए)?\s*$/iu.test(gapA)) {
        const goes = /^\W*(?:then|fir|phir|uske baad|after that|and then|और फिर|फिर|मग|नंतर)(?![\p{L}\p{M}])/iu.test(gapB)
        if (goes && /^\s*$/.test(gapA)) sure.set(s, a)
        else maybe.set(s, a)
      } else if (b && /^\s*$/.test(gapB)) maybe.set(s, b)
      else if (a && !/[\n;.]/.test(gapA) && gapA.length < 26 && spans.length > 1 && !typed) maybe.set(s, a)
    }
    let all = whole
    // One number for everything: "Goa and Hampi, 5 days". Several of them belong to one place each.
    const left = spans.filter((s) => s !== whole && !sure.has(s))
    if (left.length === 1 && !whole && (stops.length === 1 || !sure.size)) {
      all = left[0]
      maybe.clear()
    } else if (!whole) {
      const lone = left.filter((s) => !maybe.has(s)).sort((x, y) => y.n - x.n)[0]
      if (lone) all = lone
    }
    if (stops.length === 1 && !all && sure.size === 1) {
      all = [...sure.keys()][0]
      sure.clear()
    }
    for (const m of [sure, maybe]) for (const [s, f] of m) if (s !== all) f.days ??= s.n
    // "6-7 days": he has seven. What is left over he can take away with one tap.
    if (all && (all.low === undefined || all.n - all.low === 1)) days = all.n
    const sum = stops.reduce((a, s) => a + (s.days ?? 0), 0)
    if (days === null && stops.length && stops.every((s) => s.days)) days = sum
  }
  let end: string | null = null
  if (typed) {
    const d = dayRoles(t, today, role?.back)
    start ??= d.start
    end = d.end
    if (start && end && days === null) days = daysBetween(start, end) + 1
    if (days === null && role?.back && SAME_DAY.test(t)) days = 1
  } else if (!start && dates.length) start = dates.reduce((a, d) => (d.date < a ? d.date : a), dates[0]?.date as string)

  return {
    from,
    stops: stops.map(({ h: _, ...s }) => s),
    days,
    start,
    notes,
    end,
    not,
    back: role?.back ?? (way?.back || Boolean(from && again.length === 0 && home)),
    // On a printed page many numbers are prices. Only one that is called so is the budget.
    budget:
      typed || /\bbudget\b|बजट|बजेट/iu.test(t) ? budgetIn(typed ? t : (t.match(/[^\n]*(?:\bbudget\b|बजट|बजेट)[^\n]*/iu)?.[0] ?? '')) : null,
    thrift: typed && THRIFT.test(t),
    by: typed ? rideIn(t) : null,
    ...(typed && noFlight(t) ? { ground: true } : {}),
    either: (role?.either ?? []).map((h) => ({ town: h.town ?? gateBut(h.state as StateCode, noTown), onlyState: !h.town })),
  }
}

/**
 * Two tries at the same picture. The first one read it as a page, so it knows the order: it leads, unless it saw much less.
 * What only the other one saw is put at the end, and he is told.
 */
export function readTries(tries: string[], today?: string): Reading {
  const [a, b] = tries.map((t) => readPlan(t, today))
  if (!a) return NOTHING
  if (!b) return a
  const [best, other] = b.stops.length > a.stops.length * 1.6 ? [b, a] : [a, b]
  const have = new Set(best.stops.map((s) => s.town.name))
  const codes = new Set(best.stops.map((s) => s.town.code))
  const from = best.from ?? other.from
  const more = other.stops.filter((s) => s.town !== from && !have.has(s.town.name) && !(s.onlyState && codes.has(s.town.code)))
  return {
    ...best,
    from,
    stops: [...best.stops, ...more],
    days: best.days ?? other.days,
    start: best.start ?? other.start,
    notes: more.length
      ? [...best.notes, `I am not sure where these belong: ${more.map((s) => s.town.name).join(', ')}. They stand at the end.`]
      : best.notes,
  }
}
