import { addDays, daysBetween } from '../core/clock'
import type { By } from '../core/shelf'
import { steps } from './letters'

/** Numbers and days, as people here say them: "do din", "पंधरा हजार", "kal se", "5 तारीख", "next friday". */

const NUM: [number, string][] = [
  [1, 'ek|eka|one|एक|एका'],
  [2, 'do|don|two|दो|दोन'],
  [3, 'teen|tin|three|तीन'],
  [4, 'char|chaar|four|चार'],
  [5, 'paanch|panch|pach|paach|five|पाँच|पांच|पाच'],
  [6, 'chhe|chhah|chah|che|saha|six|छह|छः|छे|सहा'],
  [7, 'saat|seven|सात'],
  [8, 'aath|ath|eight|आठ'],
  [9, 'nau|nine|नौ|नऊ'],
  [10, 'das|daha|ten|दस|दहा'],
  [11, 'gyarah|akra|eleven|ग्यारह|अकरा'],
  [12, 'barah|bara|twelve|बारह|बारा'],
  [13, 'terah|thirteen|तेरह|तेरा'],
  [14, 'chaudah|fourteen|चौदह|चौदा'],
  [15, 'pandrah|pandhra|fifteen|पंद्रह|पन्द्रह|पंधरा'],
  [20, 'bees|vees|twenty|बीस|वीस'],
  [25, 'pachees|pachis|twenty five|twenty-five|पच्चीस|पंचवीस'],
  [30, 'tees|thirty|तीस'],
  [40, 'chalis|chalees|forty|चालीस|चाळीस'],
  [50, 'pachas|fifty|पचास|पन्नास'],
  [1.5, 'dedh|deedh|did|डेढ़|डेढ़|दीड'],
  [2.5, 'dhai|adhai|adich|ढाई|अढ़ाई|अडीच'],
]
export const VALUE = new Map(NUM.flatMap(([n, w]) => w.split('|').map((x) => [x, n] as const)))
export const WORDS = [...VALUE.keys()].sort((a, b) => b.length - a.length).join('|')
const DAY = 'days?|dayz|dys|din|dino|dinon|dinn?|divas|diwas|दिनों|दिन|दिवसांचा|दिवसांची|दिवसांसाठी|दिवसात|दिवसांत|दिवस'
const NIGHT = 'nights?|raat|raatein|raate|ratri|रातें|रात|रात्री'
const WEEKS = 'weeks?|hafta|hafte|hafton|हफ्ता|हफ्ते|हफ़्ता|हफ़्ते|आठवडा|आठवडे|athavda|athavde'
const MONEY = 'hazaar|hazar|hajaar|hajar|hajarat|thousand|हजारात|हजारांत|हजार|हज़ार|lakh|lakhs|lac|लाख|sau|hundred|सौ|शे'
const PEOPLE = 'log|people|friends|persons|adults|jan|लोग|जण|dost'
const MONTHS: [string, string][] = [
  ['jan', 'जनवरी|जानेवारी'],
  ['feb', 'फरवरी|फ़रवरी|फेब्रुवारी'],
  ['mar', 'मार्च'],
  ['apr', 'अप्रैल|एप्रिल'],
  ['jun', 'जून'],
  ['jul', 'जुलाई|जुलै'],
  ['aug', 'अगस्त|ऑगस्ट'],
  ['sep', 'सितंबर|सितम्बर|सप्टेंबर'],
  ['oct', 'अक्टूबर|अक्तूबर|ऑक्टोबर'],
  ['nov', 'नवंबर|नवम्बर|नोव्हेंबर'],
  ['dec', 'दिसंबर|दिसम्बर|डिसेंबर'],
]
const L = '(?<![\\p{L}\\p{M}\\p{N}])'
const R = '(?![\\p{L}\\p{M}\\p{N}])'

/** The words that carry the sense. With one letter wrong they still do. */
const KEYS = 'flight train return january february september october november december budget tomorrow weekend without'.split(' ')
const OTHER = new Set('brain drain grain trail trains flights fright slight returns budgets weekends'.split(' '))
const typos = (t: string) =>
  t.replace(/\b[a-z]{5,9}\b/gi, (w) => {
    const low = w.toLowerCase()
    if (OTHER.has(low) || KEYS.includes(low)) return w
    return KEYS.find((k) => k[0] === low[0] && steps(low, k, 1) <= 1) ?? w
  })
/** The same words with every number as digits, weeks as days and months in one spelling. Places stay as they are. */
export function tidy(text: string): string {
  let t = typos(
    text.replace(/\b(?:baj[ae]?t|bajj?et|budjet|bugdet|budgt|budge)\b/gi, 'budget').replace(/\b(?:fl[iy]te?s?|flightt?)\b/gi, 'flight'),
  )
    .normalize('NFC')
    .replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)))
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
  for (const [m, w] of MONTHS) t = t.replace(new RegExp(`(\\d)?(\\s*)(${w})`, 'gu'), (_, d = '', s = '') => `${d}${d ? ' ' : s}${m} `)
  t = t.replace(new RegExp(`(\\d)\\s*(?:मई|मे)${R}`, 'gu'), '$1 may ')
  // "तीन ही दिन", "3 full days"
  t = t.replace(new RegExp(`${L}(${WORDS}|\\d{1,3})\\s+(?:ही|hi|full|poore|pure|पूरे|whole)\\s+(?=(?:${DAY})${R})`, 'giu'), '$1 ')
  t = t.replace(
    new RegExp(`${L}(${WORDS})(\\s+|-)(?=(?:${DAY}|${NIGHT}|${WEEKS}|${MONEY}|${PEOPLE})${R})`, 'giu'),
    (_, w: string, gap: string) => {
      return `${VALUE.get(w.toLowerCase()) ?? w}${gap}`
    },
  )
  t = t.replace(new RegExp(`${L}(\\d{1,2})[ -]*(?:${WEEKS})${R}`, 'giu'), (_, n: string) => `${Number(n) * 7} days`)
  // "Goa for one day and Hampi for two", "two days in Munnar, one in Thekkady", "3 days. Actually make it 4."
  const n = (w: string) => VALUE.get(w.toLowerCase()) ?? w
  if (/\d\s*(?:days?|din)\b/i.test(t)) {
    t = t.replace(new RegExp(`\\b(${WORDS}|\\d{1,2}) in (?=[A-Z])`, 'gu'), (_, w: string) => `${n(w)} days in `)
    t = t.replace(
      new RegExp(`\\b(make (?:it|that)|ab|now) (${WORDS}|\\d{1,2})(?=\\s*(?:[.,!;]|$|instead|please|kar))`, 'giu'),
      (_, a: string, w: string) => `${a} ${n(w)} days`,
    )
    t = t.replace(new RegExp(`\\bfor (${WORDS}|\\d{1,2})(?=\\s*(?:[,.;!]|$|and\\b|then\\b))`, 'giu'), (_, w: string) => `for ${n(w)} days`)
  }
  // "din wahi 3"
  t = t.replace(
    /\b(?:days|din)\s*(?:wahi|same|only|sirf|:|=)?\s*(\d{1,2})(?![\d/.-]|\s*(?:st|nd|rd|th|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|tarikh|tareekh|log|people|k\b|days?|din))/gi,
    '$1 days',
  )
  // "For a week". Not "1500 a week", and not "next week".
  return t.replace(/(?<!\d ?)\ba week\b/gi, '7 days')
}

const MONTH = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'
const MONTH_WORD =
  '(jan(?:[uvw][a-z]*)?|feb(?:r?u?[a-z]*)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?![a-z])'
const two = (n: number) => String(n).padStart(2, '0')
export interface Dated {
  date: string
  from: number
  to: number
}
/** Every date in the text, as days. A date without a year is the next one to come. */
export function datesIn(text: string, today: string): Dated[] {
  const out: Dated[] = []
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
  // "3rd to 9th january": both in the same month.
  for (const m of text.matchAll(
    new RegExp(
      `(?<![\\d/.-])(\\d{1,2})(?:st|nd|rd|th)?(?=\\s*(?:to|-|–|se|ते|से|and|till)\\s*\\d{1,2}(?:st|nd|rd|th)?\\s*(?:of )?${MONTH_WORD})`,
      'giu',
    ),
  ))
    put(undefined, mon(m[2] as string), Number(m[1]), m.index, m[0].length)
  for (const m of text.matchAll(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[ .-]*(?:of )?${MONTH_WORD}\\.?(?:[ ,.-]*(20\\d\\d)(?!-\\d))?`, 'gi'),
  )) {
    // "Aamhi 6 jan aahot": six people, no date.
    const people = /^\s*(aahot|ahot|aaho|hain|hai hum|log)\b/i.test(text.slice(m.index + m[0].length)) && /^jan$/i.test(m[2] as string)
    if (people || /\b(amhi|aamhi|hum|ham)\s*$/i.test(text.slice(Math.max(0, m.index - 7), m.index))) continue
    put(m[3], mon(m[2] as string), Number(m[1]), m.index, m[0].length)
  }
  for (const m of text.matchAll(
    new RegExp(
      `\\b${MONTH_WORD}\\.? +(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?:days?|din|log|people|दिन|दिवस))(?:[ ,]*(20\\d\\d)(?!-\\d))?`,
      'gi',
    ),
  ))
    put(m[3], mon(m[1] as string), Number(m[2]), m.index, m[0].length)
  // Day first, as everybody writes it here.
  for (const m of text.matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?![\d/])/g))
    if (/\//.test(m[0]) || m[3]) put(m[3], Number(m[2]), Number(m[1]), m.index, m[0].length)
  // "Republic Day" has its date in every year.
  for (const [re, mo, d] of HOLIDAYS) for (const m of text.matchAll(re)) put(undefined, mo, d, m.index, m[0].length)
  // "5 तारीख", "12 tarikh", "on the 18th": the next day of that number.
  for (const m of [
    ...text.matchAll(/(?<![\d/.-])(\d{1,2})(?:st|nd|rd|th)?\s*(?:tarikh|tareekh|tarik|taarikh|tarkhela|tarkhe|तारीख|तारखे|तारिख)/giu),
    ...text.matchAll(
      /(?<=\b(?:the|on|by|till|until|return|back|sun\w*|mon\w*|tue\w*|wed\w*|thu\w*|fri\w*|sat\w*)\s+)(\d{1,2})(?:st|nd|rd|th)\b(?!\s*(?:birthday|floor|class|time|anniversary|standard|night|day|to\b|-|of\b))/gi,
    ),
  ]) {
    const d = Number(m[1])
    // "On 5th February, return on the 9th": counted from the day before it in the text.
    const base = out.filter((o) => o.to <= m.index).sort((p, q) => q.to - p.to)[0]?.date ?? today
    const [y = 0, mo = 0] = base.split('-').map(Number)
    const same = `${base.slice(0, 8)}${two(d)}`
    const back = /\b(?:return|back|till|until|to)\s+$/i.test(text.slice(Math.max(0, m.index - 10), m.index))
    const ahead = same < today || (back && same < base) ? 1 : 0
    const month = mo + ahead > 12 ? 1 : mo + ahead
    put(String(mo + ahead > 12 ? y + 1 : y), month, d, m.index, m[0].length)
  }
  // "5 tareekh ko nikalna hai aur 9 tak wapas": the second one is a day of the same month.
  const first = out[0]
  if (first)
    for (const m of text.matchAll(/(?<![\d/.,:-])(\d{1,2})(?:st|nd|rd|th)?\s*(?=(?:tak|ko|la|ला|को|तक|पर्यंत)(?![\p{L}\p{M}]))/giu)) {
      const d = Number(m[1])
      const [y = 0, mo = 0, from = 0] = first.date.split('-').map(Number)
      if (m.index < first.to || d === from) continue
      const over = d < from ? 1 : 0
      put(String(mo + over > 12 ? y + 1 : y), mo + over > 12 ? 1 : mo + over, d, m.index, m[0].length)
    }
  return out.sort((a, b) => a.from - b.from)
}

const HOLIDAYS: [RegExp, number, number][] = [
  [/\brepublic day\b|गणतंत्र दिवस|प्रजासत्ताक दिन/giu, 1, 26],
  [/\bindependence day\b|स्वतंत्रता दिवस|स्वातंत्र्य दिन/giu, 8, 15],
  [/\b(?:christmas|x-?mas)\b/gi, 12, 25],
  [/\bnew year'?s? eve\b/gi, 12, 31],
  [/\bnew year'?s?(?: day)?\b(?! eve)/gi, 1, 1],
  [/\bgandhi jayanti\b/gi, 10, 2],
]
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const WEEK_OWN = [
  'ravivar|raviwar|itvar|itwar|रविवारी|रविवार|इतवार',
  'somvar|somwar|सोमवारी|सोमवार',
  'mangalvar|mangalwar|मंगलवार|मंगळवारी|मंगळवार',
  'budhvar|budhwar|बुधवारी|बुधवार',
  'guruvar|guruwar|gurwar|गुरुवारी|गुरूवारी|गुरुवार|गुरूवार|बृहस्पतिवार',
  'shukravar|shukrawar|shukrvar|शुक्रवारी|शुक्रवार',
  'shanivar|shaniwar|शनिवारी|शनिवार',
]
/** "Tomorrow", "next friday", "kal se", "अगले सोमवार", each with the place where it stands in the text. */
export function soonIn(t: string, today: string): Dated[] {
  const out: Dated[] = []
  const put = (m: RegExpMatchArray, date: string) => {
    const from = m.index as number
    const to = from + m[0].length
    if (!out.some((o) => from < o.to && to > o.from)) out.push({ date, from, to })
  }
  const all = (re: string, date: string) => {
    for (const m of t.matchAll(new RegExp(`${L}(?:${re})${R}`, 'giu'))) put(m, date)
  }
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay()
  const monday = addDays(today, (8 - dow) % 7 || 7)
  all('day after tomorrow|parso|parson|parva|परसों|परवा', addDays(today, 2))
  all('tomorrow|tommorow|tomorow|tommorrow|tmrw|kal|udya|udyaa|कल|उद्या', addDays(today, 1))
  all('tonight|aaj raat|aaj ratri|today itself|leav\\w+ today|start\\w* today|aaj hi|aaj nikal\\w*|आज रात|आज रात्री|आज ही|आजच', today)
  for (const m of t.matchAll(
    new RegExp(
      `${L}(?:(next|this|coming|agle|agla|is|अगले|पुढच्या|इस|येत्या)\\s+)?(?:(sun|mon|tue|wed|thu|thur|fri|sat)(?:day|sday|nesday|rsday|urday)|(${WEEK_OWN.join('|')}))(?:ला)?${R}`,
      'giu',
    ),
  )) {
    const w = m[2]
      ? WEEK.indexOf(m[2].slice(0, 3).toLowerCase())
      : WEEK_OWN.findIndex((x) => x.split('|').includes((m[3] as string).toLowerCase()))
    // "Next Friday" is the one of next week.
    if (/next|agl|अगले|पुढच्या/i.test(m[1] ?? '')) put(m, addDays(monday, (w + 6) % 7))
    else put(m, addDays(today, (w - dow + 7) % 7 || 7))
  }
  all('next weekend|agle weekend', addDays(monday, 5))
  all('(?:on|this|coming|over) (?:the |this )?weekend', addDays(today, (6 - dow + 7) % 7))
  all('next week|agle hafte|agle hafta|अगले हफ्ते|पुढच्या आठवड्यात', monday)
  const [y = 0, m = 0] = today.split('-').map(Number)
  all('next month|agle mahine|अगले महीने|पुढच्या महिन्यात', m === 12 ? `${y + 1}-01-01` : `${y}-${two(m + 1)}-01`)
  return out.sort((a, b) => a.from - b.from)
}

export interface Span {
  n: number
  from: number
  to: number
  /** "10 to 12 days": the smaller one. */
  low?: number
}
/** Every "3 days" and "2 nights". The nights of "3 days 2 nights" are the same stay said again. */
export function spansIn(t: string): Span[] {
  const unit = (u: string, short: string) =>
    new RegExp(
      `(?<![\\d.,])(?:(\\d{1,3})\\s*(?:to|-|–|se|ya|or)\\s*)?(\\d{1,3})\\s*(?:-\\s*)?(?:(?:${u})(?![\\p{L}\\p{M}])|${short}(?![\\p{L}]))`,
      'giu',
    )
  const read = (re: RegExp) =>
    [...t.matchAll(re)].map((m) => ({
      n: Number(m[2]),
      from: m.index,
      to: m.index + m[0].length,
      ...(m[1] && Number(m[1]) < Number(m[2]) ? { low: Number(m[1]) } : {}),
    }))
  const days: Span[] = read(unit(DAY, 'D'))
  for (const n of read(unit(NIGHT, 'N'))) {
    const same = days.find((s) => Math.abs(s.from - n.to) < 6 || Math.abs(n.from - s.to) < 6)
    if (!same) days.push(n)
    else {
      same.from = Math.min(same.from, n.from)
      same.to = Math.max(same.to, n.to)
    }
  }
  return days.filter((s) => s.n >= 1 && s.n <= 366).sort((a, b) => a.from - b.from)
}

/** What he wants to spend on all of it. A price for one night, one day or one head is not that. */
export function budgetIn(t: string): number | null {
  const NUMBER = '(\\d{1,3}(?:,\\d{2,3})+|\\d+(?:\\.\\d+)?)'
  const re = new RegExp(`(₹|(?<![\\p{L}])(?:rs|inr|rupees?|रु)\\.?\\s*)?${NUMBER}\\s*(k(?![\\p{L}])|(?:${MONEY})${R})?`, 'giu')
  let best: { n: number; sure: number } | null = null
  let was: number | null = null
  for (const m of t.matchAll(re)) {
    const before = t.slice(Math.max(0, m.index - 24), m.index)
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 22)
    if (/[\d/.-]$/.test(before)) continue
    const unit = (m[3] ?? '').toLowerCase()
    const times = !unit ? 1 : unit === 'k' || /^h|thou|ह/.test(unit) ? 1000 : /^l|लाख/.test(unit) ? 100_000 : 100
    const n = Math.round(Number((m[2] as string).replace(/,/g, '')) * times)
    if (n < 100 || n > 1e8) continue
    if (
      /^\s*(?:rupees|rs|रुपये|रुपए|का|ka|ki)?\s*(?:\/|per\b|each\b|a (?:day|night|person|head)\b|ek (?:din|raat)|roz|daily|every (?:day|night)|प्रति|रोज|हर दिन|pp\b|per head)/iu.test(
        after,
      )
    )
      continue
    if (/(?:roz|daily|per day|per night|हर दिन|रोज|दररोज|har din)\s*(?:ka|ki|के|का|चे|चा)?\s*$/iu.test(before)) continue
    const money = Boolean(m[1]) || /^\s*(?:rs|rupees?|rupay|₹|रुपये|रुपए|रु|inr)(?![\p{L}])/iu.test(after)
    const said =
      /(?:budget|बजट|बजेट|under|within|max(?:imum)?|upto|up to|less than|below|kharch\w*|खर्च|zyada se zyada|jyada se jyada|spend(?:ing)?|make it|total|mila ?ke|milakar|milke|sab mila|मिलाकर|मिळून|ज़्यादा से ज़्यादा|ज्यादा से ज्यादा)[^\d]{0,14}$/iu.test(
        before,
      ) ||
      /^\s*(?:rs|rupees?|rupay|रुपये|रुपए|रु)?\s*(?:ka |का |चा |चं )?(?:budget|max|बजट|बजेट|tak|तक|se kam|से कम|के अंदर|ke andar|ke under|पर्यंत|च्या आत|me |में |total|in total|lagne|lagenge|altogether|in all|all in|kharch)/iu.test(
        after,
      )
    if (!money && !unit && !said) continue
    // A year or the number of a house is no money.
    if (!money && !unit && n < 500) continue
    // "It was 20k, make it 35k": the old number is gone.
    if (
      /(?:\bwas\b|\bwere\b|\bpehle\b|\bearlier\b|पहले|आधी)[^\d]{0,16}$/iu.test(before) ||
      /^\s*(?:tha|thi|था|थी|होतं|होता|होते)(?![\p{L}\p{M}])/iu.test(after)
    ) {
      was = n
      continue
    }
    const now = /(?:make it|\bnow\b|\bab\b|अब|आता|\baata\b)[^\d]{0,12}$/iu.test(before)
    const sure = (said ? 2 : 0) + (money || unit ? 1 : 0) + (now ? 3 : 0)
    if (!best || sure > best.sure) best = { n, sure }
  }
  return best?.n ?? was
}
export const THRIFT =
  /\b(low|tight|small|less|kam|limited) (?:ka )?(?:budget|money|kharch\w*)\b|\bbudget (?:is )?(?:low|tight|kam|trip|friendly)\b|\bon a budget\b|\bcheap(?:est|ly)?\b|\baffordable\b|\bshoestring\b|\bsast[aeiy]\w*\b|\bkam (?:paise|paiso|paison|paisa|kharch\w*)\b|\bpais[ae] (?:bahut |thode |bohot )?kam\b|\bswast\w*\b|\bbroke\b|\blow.cost\b|\bkharch\w* (?:bahut |bohot )?kam\b|\bkam se kam (?:kharch\w*|paise)\b|\bnot much money\b|\bno money\b|जपून खर्च|(?:फार|जास्त) पैसे नाही|(?:ज़्यादा|ज्यादा) पैसे नहीं|कम (?:पैसे|पैसों|बजट|खर्च)|कमी (?:खर्च|पैसे|पैशा|बजेट)|सस्त|स्वस्त/iu

export type { By }

const MODES: [By, string][] = [
  ['bus', '\\b(?:bus|buses|buss|volvo)\\b|बस(?=\\s*(?:से|ने|नी|का|की|में|पकड़|लो(?![\\p{L}\\p{M}])))|बसने|बसनं|एसटी'],
  ['train', '\\b(?:trains?|trian|tren|rail|railway)\\b|ट्रेन|रेलगाड़ी|रेलवे|रेल्वे|रेल(?![\\p{L}\\p{M}])'],
  ['flight', '\\b(?:flights?|fly|flying|plane|aeroplane|hawai jahaz|viman\\w*|by air)\\b|हवाई जहाज|हवाई जहाज़|फ्लाइट|विमान'],
  ['car', '\\b(?:car|cab|taxi|drive|driving|self.drive|gaadi|gadi)\\b|(?<![\\p{L}\\p{M}])कार(?=$|[\\s,.।]|ने)|गाड़ी|गाडी|टैक्सी|टॅक्सी'],
  ['bike', '\\b(?:bike|bikes|motorcycle|motorbike|bullet|scooty|scooter|royal enfield)\\b|बाइक|बाईक|मोटरसाइकिल|दुचाकी'],
]
export interface Ride {
  by: By
  from: number
  to: number
  no: boolean
}
/** Every way of travelling that is named, and whether he wants it or not. */
export function ridesIn(t: string): Ride[] {
  const out: Ride[] = []
  for (const [by, re] of MODES)
    for (const m of t.matchAll(new RegExp(re, 'giu'))) {
      const from = m.index
      const to = from + m[0].length
      const before = t.slice(Math.max(0, from - 26), from)
      const after = t.slice(to, to + 26)
      if (
        /^\s*(?:stations?|stand|stop|depot|park|museum|ticket|lands?|arrives?|reaches|comes in)\b/i.test(after) ||
        /\btoy\s*$/i.test(before)
      )
        continue
      const no =
        /(?:\b(?:no|not|without|avoid|skip|never|bina|instead of|don'?t (?:want|like|take)(?: to)?|(?:anything|any way|everything) but|except)|बिना)\s*(?:by|any|more|the|to|a|take|taking|go by)?\s*(?:more\s*)?$/iu.test(
          before,
        ) ||
        /^(?:ने|नी)?\s*(?:se|by|ne|me|mein|से|ने|में|ka|की|ki|का)?\s*(?:nahi|nahin|nai|nako|mat|bahut mehengi|mehengi|mehenga|mahangi|mahanga|nahiye|नहीं|नको|मत|महंगी|महंगा|महाग|is (?:too |very )?(?:expensive|costly)|(?:too |very )?(?:expensive|costly)|ke bina|के बिना|chhod|ki jagah|की जगह)/iu.test(
          after,
        ) ||
        // "ट्रेन का टाइम ठीक नहीं", "bus mein neend nahi aati"
        /^\s*(?:का|की|के|में|ka|ki|ke|me|mein)\s+(?:[^\s,.;।]+\s+){1,2}(?:nahi+n?|nai|नहीं|नाही)(?![\p{L}\p{M}])/iu.test(after)
      out.push({ by, from, to, no })
    }
  return out.sort((a, b) => a.from - b.from)
}
/** The one way he wants to travel. Two of them, and he has not chosen. */
/** He names a plane only to say no to it. */
export const noFlight = (t: string) => {
  const f = ridesIn(t).filter((r) => r.by === 'flight')
  return f.length > 0 && f.every((r) => r.no)
}
export function rideIn(t: string): By | null {
  const all = ridesIn(t)
  const no = new Set(all.filter((r) => r.no).map((r) => r.by))
  const yes = [...new Set(all.filter((r) => !r.no && !no.has(r.by)).map((r) => r.by))]
  return yes.length === 1 ? (yes[0] as By) : null
}
