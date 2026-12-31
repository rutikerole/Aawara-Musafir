import { STATES } from '../atlas/states'
import { addDays, daysBetween, istDate, now } from '../core/clock'
import type { StateCode } from '../core/types'
import { CODES, gateOf, km, REGIONS, TOWNS, type Town } from './atlas'
import { bestOrder } from './plan'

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
}

const STATE_WORDS: Record<StateCode, string[]> = {
  MH: [],
  GA: ['गोवा'],
  KA: ['कर्नाटक', 'Karnatka', 'Karnatak'],
  KL: ['केरल', 'केरला', 'Kerela', 'Keralam'],
  TN: ['तमिलनाडु', 'तमिळनाडू', 'Tamilnadu'],
  AP: ['आंध्र प्रदेश', 'आंध्र', 'Andhra'],
  TG: ['तेलंगाना', 'तेलंगणा', 'Telengana'],
  CG: ['छत्तीसगढ़', 'छत्तीसगड', 'Chattisgarh', 'Chhatisgarh'],
  OD: ['ओडिशा', 'उड़ीसा', 'Orissa'],
  JH: ['झारखंड', 'झारखण्ड', 'Jharkand'],
  WB: ['पश्चिम बंगाल', 'बंगाल', 'Bengal', 'W Bengal'],
  SK: ['सिक्किम'],
  AS: ['असम', 'आसाम', 'Asom', 'Asam', 'Aasam'],
  ML: ['मेघालय'],
  AR: ['अरुणाचल प्रदेश', 'अरुणाचल', 'Arunachal'],
  NL: ['नागालैंड', 'नागालँड'],
  MN: ['मणिपुर'],
  MZ: ['मिजोरम', 'मिझोरम'],
  TR: ['त्रिपुरा'],
  BR: ['बिहार'],
  UP: ['उत्तर प्रदेश'],
  UK: ['उत्तराखंड', 'उत्तराखण्ड', 'Uttaranchal'],
  HP: ['हिमाचल प्रदेश', 'हिमाचल', 'Himachal'],
  PB: ['पंजाब', 'Panjab'],
  HR: ['हरियाणा'],
  RJ: ['राजस्थान'],
  GJ: ['गुजरात'],
  MP: ['मध्य प्रदेश'],
}
/** Everyday words that look like a town with one letter wrong, or are one by accident. They count only when a plan spells them exactly, or never. */
const NEVER = new Set(
  'mandir mandap manual morning monday market masala marble people person place places public pure purse pura puja kite kites leg legs late later lunch local lonely honey money many mount mountain sunday surface sure salt satin sale solar solid solo india indian indoor agree again angry army always almost along alone along aloe hassle hazard hotel hostel house beach bench bath batch path patio pattern button cotton panic picnic bundle bundles cost coast costa coat goat boat goal gold gods good goods got god garden garage gate gates train trains trail station stations start starts started state states summer simple simply small smile temple temples total totally tour tours tourist travel traveller visit visits waterfall water winter north south east west evening night nights kitchen rally valley village villages road roads river ratio ration radio rate rough route routes return returns retreat rest breakfast dinner drive driver flight flights forest fort forts canal chamber champion chance change channel chai china chilli chicken curry dance dates delight deluxe details detail distance durga during dargah guest guide guitar guru jungle junction january june july journey journal kingdom king kind kanha krishna lake lakes lanes ladder leave leaves library maharaja manage manager maths mangrove nature national nearby nearly nashta order organic palace palaces park parks peace pilgrim plan plans planning planet pushkarini quick quiet railway ram ramp royal safari sahib sari season second sector seven shri shiva silk sister sleep sleeper spice spices street sunrise sunset swim syrup tea ticket tickets tiger tigers total tower train tribal tropical valley vegetarian walk walks week weeks weekend wildlife world yoga ropeway rupees station urban utter winter'.split(
    ' ',
  ),
)

const plain = (s: string) =>
  s
    .normalize('NFD')
    // The marks over Latin letters go. The vowel signs of Indian scripts are letters and stay; only the dot below may be missing.
    .replace(/[\u0300-\u036f\u093c]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}]/gu, '')

type Entry = { key: string; town?: Town; state?: StateCode; rank: number }
const BOOK = new Map<string, Entry>()
const add = (word: string, e: Omit<Entry, 'key'>) => {
  const key = plain(word)
  if (!BOOK.has(key)) BOOK.set(key, { key, ...e })
}
for (const c of CODES) for (const w of [STATES[c].name, STATES[c].own, ...STATE_WORDS[c]]) add(w, { state: c, rank: 0 })
TOWNS.forEach((t, i) => {
  for (const w of [t.name, ...t.alias]) add(w, { town: t, rank: i + 1 })
})
const LONGEST = 24
/** By first letter and length, so that a page of text does not compare every word with every town. */
const shelf = new Map<number, Entry[]>()
for (const e of BOOK.values()) {
  const l = shelf.get(e.key.length) ?? []
  l.push(e)
  shelf.set(e.key.length, l)
}

/** Steps from one word to the other: a letter more, less, other, or two that changed places. Stops counting above `max`. */
export function steps(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let two: number[] = []
  let one = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    let low = i
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1]
      let v = Math.min((one[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (one[j - 1] ?? 0) + (same ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, (two[j - 2] ?? 0) + 1)
      row.push(v)
      if (v < low) low = v
    }
    if (low > max) return max + 1
    two = one
    one = row
  }
  return one[b.length] ?? max + 1
}
/** Letters a camera mixes up are the same letter here: "Tamii" is "Tamil", "8ihar" is not even a word. */
const blur = (s: string) =>
  s
    .replace(/[il1|]/g, 'i')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
    .replace(/0/g, 'o')
const allowed = (n: number) => (n < 5 ? 0 : n < 8 ? 1 : n < 14 ? 2 : 3)

function look(key: string, words: number): { e: Entry; off: number } | null {
  const hit = BOOK.get(key)
  if (hit) return { e: hit, off: 0 }
  if (NEVER.has(key) || key.length < 5) return null
  const max = allowed(key.length)
  const mine = blur(key)
  let best: { e: Entry; off: number } | null = null
  let tie = false
  for (let n = key.length - max; n <= key.length + max; n++)
    for (const e of shelf.get(n) ?? []) {
      // A short name leaves no room for guessing.
      const room = Math.min(max, allowed(e.key.length))
      const theirs = blur(e.key)
      // The first letter is what an eye sees best. Two words together must not be bent into one name either.
      if (theirs[0] !== mine[0] && room < 2) continue
      if (words > 1 && !e.town?.name.includes(' ') && !(e.state && STATES[e.state].name.includes(' ')) && room < 3) continue
      const off = steps(mine, theirs, room)
      if (off > room) continue
      if (!best || off < best.off || (off === best.off && e.state && !best.e.state)) {
        best = { e, off }
        tie = false
      } else if (off === best.off && !best.e.state && (e.town ?? e.state) !== (best.e.town ?? best.e.state)) tie = true
    }
  // Two towns are equally near: then it is neither.
  return tie ? null : best
}

interface Hit {
  town?: Town
  state?: StateCode
  from: number
  to: number
  off: number
  said: string
}
function hits(text: string): Hit[] {
  const words = [...text.matchAll(/[\p{L}\p{M}][\p{L}\p{M}'’|]*/gu)].map((m) => ({ s: m[0], at: m.index, to: m.index + m[0].length }))
  const out: Hit[] = []
  for (let i = 0; i < words.length; i++) {
    let got: (Hit & { n: number }) | null = null
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const last = words[i + n - 1] as (typeof words)[number]
      const first = words[i] as (typeof words)[number]
      const said = text.slice(first.at, last.to)
      // A name does not run over the end of a line, a comma or a number.
      if (n > 1 && /[\n,;:>→/•|0-9]|\s[-–—]\s/.test(said)) continue
      const key = plain(said)
      if (!key || key.length > LONGEST) continue
      const r = look(key, n)
      if (!r) continue
      // "of", "mon": a very short name must be written like a name.
      if (key.length <= 3 && /^[a-z]/.test(said)) {
        if (!/^(goa|leh|una|diu|gir)$/.test(said)) continue
      }
      if (!got || r.off < got.off)
        got = { ...(r.e.town ? { town: r.e.town } : { state: r.e.state as StateCode }), from: first.at, to: last.to, off: r.off, said, n }
      if (r.off === 0) break
    }
    if (got) {
      const { n, ...h } = got
      out.push(h)
      i += n - 1
    }
  }
  // Two big letters are a state only in a list of such letters: "UP" alone is a direction, "MP, UP, RJ, GJ" is a plan.
  const short = [...text.matchAll(/(?<![\p{L}.&])([A-Z]{2})(?![\p{L}&])/gu)].filter((m) => CODES.includes(m[1] as StateCode))
  if (new Set(short.map((m) => m[1])).size >= 3)
    for (const m of short)
      if (!out.some((h) => m.index < h.to && m.index + 2 > h.from))
        out.push({ state: m[1] as StateCode, from: m.index, to: m.index + 2, off: 0, said: m[1] as string })
  // "up and mp": small letters count only two together, or alone when they can mean nothing else.
  if (!out.length) {
    const two = '(?:up|mp|hp|ap|uk|wb|tn)'
    const said = text.match(new RegExp(`\\b${two}(?:\\s*(?:,|&|\\+|and|aur)\\s*${two})+\\b`, 'i')) ?? text.match(/\b(?:mp|hp|wb|tn)\b/i)
    if (said)
      for (const m of said[0].matchAll(new RegExp(`\\b${two}\\b`, 'gi'))) {
        const from = (said.index ?? 0) + m.index
        out.push({ state: m[0].toUpperCase() as StateCode, from, to: from + 2, off: 0, said: m[0] })
      }
  }
  return out.sort((a, b) => a.from - b.from)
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

const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** "Tomorrow", "next friday", "kal se". Null when he said nothing like it. */
function soon(t: string, today: string): string | null {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay()
  if (/\b(day after tomorrow|parso|parson)\b|परसों/i.test(t)) return addDays(today, 2)
  if (/\b(tomorrow|kal|udya)\b|(?<!\p{L})(कल|उद्या)(?![\p{L}\p{M}])/iu.test(t)) return addDays(today, 1)
  const monday = addDays(today, (8 - dow) % 7 || 7)
  const day = t.match(/\b(next|this|coming)?\s*(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)\b/i)
  if (day) {
    const w = WEEK.indexOf((day[2] as string).toLowerCase())
    // "Next Friday" is the one of next week.
    if (/next/i.test(day[1] ?? '')) return addDays(monday, (w + 6) % 7)
    return addDays(today, (w - dow + 7) % 7 || 7)
  }
  if (/\bnext weekend\b/i.test(t)) return addDays(monday, 5)
  if (/\bweekend\b/i.test(t)) return addDays(today, (6 - dow + 7) % 7)
  if (/\b(next week|agle hafte|agle hafta)\b/i.test(t)) return monday
  if (/\b(next month|agle mahine)\b/i.test(t)) {
    const [y = 0, m = 0] = today.split('-').map(Number)
    return m === 12 ? `${y + 1}-01-01` : `${y}-${two(m + 1)}-01`
  }
  return null
}

/** Words that stand in a plan and are no place. */
const TALK = new Set(
  'want visit trip tour journey travel going plan planning from start with without family friends friend wife husband solo alone only also some more many good best nice food eating shopping trekking trek trip days nights week weekend month year today tomorrow morning evening night next then after before between around about maybe please help make give show cover explore see seeing roam ghumna ghumne jana jaana chahta chahiye mujhe mera main hain karna karne lekar tak wala budget cheap rupees train trains flight flights bike car road bus hotel hostel stay rest return back home beach beaches temple temples mountain mountains hills fort forts lake lakes city cities town towns village place places state states whole complete india bharat like love would could should will need have this that these those where what when which start starting begin total overall including relax party photos reels record'.split(
    ' ',
  ),
)
/** What stands between two commas like a place, and is none that we know. */
function strange(t: string, found: Hit[]): string[] {
  // A page out of a camera is full of such words. Only what he typed himself is looked at.
  if (t.length > 400 || !found.length) return []
  const out: string[] = []
  let at = 0
  for (const part of t.split(/([,;\n/]|\b(?:and|then|to|aur|phir|fir|se)\b)/i)) {
    const from = at
    at += part.length
    if (found.some((h) => h.from < at && h.to > from) || /["()]/.test(part)) continue
    const words = part
      .trim()
      .split(/\s+/)
      .filter((w) => /^[\p{L}\p{M}'’-]{4,}$/u.test(w) && !TALK.has(w.toLowerCase()) && !NEVER.has(w.toLowerCase()))
    if (words.length && words.length <= 2 && part.trim().split(/\s+/).length <= 3) out.push(words.join(' '))
  }
  return [...new Set(out)]
}

const MONTH = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'
const two = (n: number) => String(n).padStart(2, '0')
/** Every date in the text, as days. A date without a year is the next one to come. */
export function datesIn(text: string, today: string): { date: string; from: number; to: number }[] {
  const out: { date: string; from: number; to: number }[] = []
  const put = (y: string | undefined, m: number, d: number, at: number, len: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return
    let year = y ? Number(y) : Number(today.slice(0, 4))
    if (year < 100) year += 2000
    let date = `${year}-${two(m)}-${two(d)}`
    if (new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) return
    if (!y && daysBetween(today, date) < -60) date = `${year + 1}${date.slice(4)}`
    if (!out.some((o) => at < o.to && at + len > o.from)) out.push({ date, from: at, to: at + len })
  }
  const mon = (s: string) => MONTH.split('|').indexOf(s.slice(0, 3).toLowerCase()) + 1
  for (const m of text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) put(m[1], Number(m[2]), Number(m[3]), m.index, m[0].length)
  for (const m of text.matchAll(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[ .-]*(?:of )?(${MONTH})[a-z]*\\.?(?:[ ,.-]*(20\\d\\d)(?!-\\d))?`, 'gi'),
  ))
    put(m[3], mon(m[2] as string), Number(m[1]), m.index, m[0].length)
  for (const m of text.matchAll(new RegExp(`\\b(${MONTH})[a-z]*\\.? +(\\d{1,2})(?:st|nd|rd|th)?\\b(?:[ ,]*(20\\d\\d)(?!-\\d))?`, 'gi')))
    put(m[3], mon(m[1] as string), Number(m[2]), m.index, m[0].length)
  // Day first, as everybody writes it here.
  for (const m of text.matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?![\d/])/g))
    if (/\//.test(m[0]) || m[3]) put(m[3], Number(m[2]), Number(m[1]), m.index, m[0].length)
  return out.sort((a, b) => a.from - b.from)
}

const DAYS = /(\d{1,3})\s*(?:-\s*)?(?:days?|din|dino|दिन|दिवस|D\b)/giu
const NIGHTS = /(\d{1,3})\s*(?:-\s*)?(?:nights?|raat|रात|N\b)/giu

/** Reads a whole plan. `today` is only used for dates without a year. */
export function readPlan(text: string, today = istDate(now())): Reading {
  const notes: string[] = []
  const t = text.replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ')
  let found = hits(t)
  const dates = datesIn(t, today)

  // Where he sets off. "From Pune to Goa", "start: Pune", "Pune se".
  let from: Town | null = null
  const startAt = found.findIndex(
    (h) =>
      /(?:\b(?:from|starting(?: (?:from|at|in))?|starts?(?: (?:from|at|in))?|departure|leaving|leave|(?:i|we)(?: am|'?m| are)?(?: now| currently)?(?: (?:live|stay|living|staying))? in|based in|home(?: is)?(?: in)?)\s*(?:point|city|town)?\s*[:\-–]?\s*|से शुरू\s*)$/i.test(
        t.slice(Math.max(0, h.from - 28), h.from),
      ) || /^ (?:se|से|पासून)(?![\p{L}\p{M}])/u.test(t.slice(h.to, h.to + 7)),
  )
  if (startAt >= 0) {
    const h = found[startAt] as Hit
    from = h.town ?? gateOf(h.state as StateCode)
    found.splice(startAt, 1)
  } else if (found.length === 2) {
    // "Pune to Goa": the first one is where he stands. With a number in between it is a stop like the others.
    const [a, b] = found as [Hit, Hit]
    if (a.town && /^\s*(?:to|se|->|→)\s*$/i.test(t.slice(a.to, b.from)) && !/\bday\s*[-:]?\s*\d/i.test(t)) {
      from = a.town
      found.splice(0, 1)
    }
  }
  if (!found.length) {
    const w = wide(t, from)
    if (w) {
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
  const unknown = strange(
    t,
    found.filter((h) => h.to),
  )
  if (unknown.length) notes.push(`I do not know ${unknown.slice(0, 4).join(', ')}. Add the next bigger town instead.`)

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
  const nameOf = (h: Hit) => h.town?.name ?? STATES[h.state as StateCode].name
  list = list.filter((h, i) => {
    const k = nameOf(h)
    if (from && h.town === from && i === list.length - 1 && i > 0) return false
    if (!seen.has(k)) return Boolean(seen.add(k))
    if (i === list.length - 1 && k === nameOf(list[0] as Hit)) from ??= h.town ?? gateOf(h.state as StateCode)
    // "Kochi: walk through Fort Kochi" says it twice and means one stop.
    else if (k !== nameOf(list[i - 1] as Hit)) again.push(k)
    return false
  })
  if (again.length) notes.push(`Named twice, kept once: ${[...new Set(again)].slice(0, 4).join(', ')}.`)

  const stops: (Found & { h: Hit })[] = list.map((h) => ({
    h,
    town: h.town ?? gateOf(h.state as StateCode),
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
  } else if (dates.length >= 2 && stops.length >= 2 && stops.filter((s) => under(dates, s.h) >= 0).length >= stops.length * 0.6) {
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
  if (days === null) {
    const spans = [...t.matchAll(DAYS)].map((m) => ({ n: Number(m[1]), from: m.index, to: m.index + m[0].length }))
    // "2 nights": he wakes up there twice. The nights of "3 days 2 nights" are the same stay said again.
    for (const m of t.matchAll(NIGHTS))
      if (!spans.some((s) => Math.abs(s.from - (m.index + m[0].length)) < 6 || Math.abs(m.index - s.to) < 6))
        spans.push({ n: Number(m[1]), from: m.index, to: m.index + m[0].length })
    const fits = spans.filter((s) => s.n >= 1 && s.n <= 366)
    const whole = fits.find((s) => {
      const near = `${t.slice(Math.max(0, s.from - 22), s.from)}|${t.slice(s.to, s.to + 22)}`
      if (/\b(total|whole|overall|altogether|all)\b|\btrip\b|\bjourney\b|\btour\b|कुल/i.test(near)) return true
      if (stops.length < 2 || fits.length !== 1) return stops.length === 1 && fits.length === 1
      // "Goa 3 days, then Hampi": it stands right behind one place, and another one follows.
      const just = stops.find((q) => q.h.to <= s.from && /^[\s,:(-]*(?:for|ke liye|mein|me)?\s*$/i.test(t.slice(q.h.to, s.from)))
      if (
        just &&
        stops.some((q) => q.h.from >= s.to && /^\W*(?:then|fir|phir|uske baad|after that|और फिर|फिर)\b/iu.test(t.slice(s.to, q.h.from)))
      )
        return false
      // One number for many places belongs to all of them, unless it stands right at one: "3 days in Goa, then Mumbai".
      return !/^\s*(?:in|at|for|around)\s*$/i.test(t.slice(s.to, stops.find((q) => q.h.from >= s.to)?.h.from ?? s.to))
    })
    if (whole) days = whole.n
    for (const s of fits) {
      if (s === whole) continue
      // The place just before it, or the one just after "days in".
      const after = stops.find((q) => q.h.from >= s.to && /^\s*(?:in|at|around)\s*$/i.test(t.slice(s.to, q.h.from)))
      const before = stops.findLast((q) => q.h.to <= s.from && !/[\n;]/.test(t.slice(q.h.to, s.from)) && s.from - q.h.to < 26)
      const next = stops.find((q) => q.h.from >= s.to && q.h.from - s.to < 14 && !/[\n,;]/.test(t.slice(s.to, q.h.from)))
      const it = after ?? before ?? next
      if (it && it.days === undefined) it.days = s.n
    }
    const sum = stops.reduce((a, s) => a + (s.days ?? 0), 0)
    if (days === null && stops.length && stops.every((s) => s.days)) days = sum
  }
  if (!start && dates.length) start = dates.reduce((a, d) => (d.date < a ? d.date : a), dates[0]?.date as string)
  // On a printed page "closed on Friday" is no first day.
  if (t.length <= 400) start ??= soon(t, today)

  return { from, stops: stops.map(({ h: _, ...s }) => s), days, start, notes }
}

/** For the box where he types a town: the best few, states first when he types a state. */
export function suggest(typed: string, limit = 6): { town: Town; onlyState: boolean; label: string }[] {
  const key = plain(typed)
  if (!key) return []
  const out: { town: Town; onlyState: boolean; label: string; at: number }[] = []
  const put = (e: Entry, at: number) => {
    const town = e.town ?? gateOf(e.state as StateCode)
    const onlyState = !e.town
    const label = onlyState ? STATES[e.state as StateCode].name : town.name
    if (!out.some((o) => o.label === label && o.onlyState === onlyState)) out.push({ town, onlyState, label, at })
  }
  for (const e of BOOK.values()) if (e.key.startsWith(key)) put(e, (e.key === key ? 0 : 10) + (e.state ? 0 : 1) + e.rank / 1000)
  if (out.length < limit && key.length > 2) for (const e of BOOK.values()) if (e.key.includes(key)) put(e, 30 + e.rank / 1000)
  if (!out.length) {
    const r = look(key, 1)
    if (r) put(r.e, 50)
  }
  return out.sort((a, b) => a.at - b.at).slice(0, limit)
}

/**
 * Two tries at the same picture. The first one read it as a page, so it knows the order: it leads, unless it saw much less.
 * What only the other one saw is put at the end, and he is told.
 */
export function readTries(tries: string[], today?: string): Reading {
  const [a, b] = tries.map((t) => readPlan(t, today))
  if (!a) return { from: null, stops: [], days: null, start: null, notes: [] }
  if (!b) return a
  const [best, other] = b.stops.length > a.stops.length * 1.6 ? [b, a] : [a, b]
  const have = new Set(best.stops.map((s) => s.town.name))
  const codes = new Set(best.stops.map((s) => s.town.code))
  const from = best.from ?? other.from
  const more = other.stops.filter((s) => s.town !== from && !have.has(s.town.name) && !(s.onlyState && codes.has(s.town.code)))
  return {
    from,
    stops: [...best.stops, ...more],
    days: best.days ?? other.days,
    start: best.start ?? other.start,
    notes: more.length
      ? [...best.notes, `I am not sure where these belong: ${more.map((s) => s.town.name).join(', ')}. They stand at the end.`]
      : best.notes,
  }
}
