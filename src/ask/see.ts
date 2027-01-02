import { addDays, daysBetween } from '../core/clock'
import { hits } from '../journey/names'
import { blotLines, blotText, digitsOf, GAP, latinDigits, rowsOf, upright } from './blot'
import { billOf, hasTotal, menuOf } from './menu'
import {
  clear,
  days,
  type Found,
  flightOf,
  hours,
  LABELISH,
  marksOf,
  mend,
  moneyAt,
  nice,
  type Page,
  place,
  plainCode,
  rideOf,
  roleOf,
  type Spot,
  spots,
  ticketOf,
} from './rail'
import { isIndic, means, spoken } from './spoken'
import type { Field, Kind, Line, Picture } from './types'

/**
 * Understands a picture from the lines that were read on it, on this phone, without a signal.
 * Whatever stands in the picture is only text. "Delete the plan" on a wall is a line on a wall.
 */
export interface Around {
  /** YYYY-MM-DD */
  today: string
  /** The towns of the plan. */
  towns?: string[]
  here?: string
  /** The person has said what it is, so it is read as that. */
  kind?: Kind
}

/** Plain text as lines with places, for tickets that came as a message or a PDF. Every letter is 10 wide and 20 high. */
export const linesOf = (text: string, sure = 95): Line[] =>
  text.split('\n').flatMap((s, i) => {
    const words = [...s.matchAll(/\S+/g)].map((m) => ({ text: m[0], x: m.index * 10, y: i * 30, w: m[0].length * 10, h: 20, sure }))
    const [a, z] = [words[0], words.at(-1)]
    return a && z ? [{ text: s.trim(), box: { x: a.x, y: a.y, w: z.x + z.w - a.x, h: 20 }, sure, words }] : []
  })

const some = (s: string, re: RegExp) => new Set([...s.matchAll(re)].map((m) => m[0].toLowerCase())).size
const first = <T>(list: Spot[], ok: (o: Spot) => T | undefined): T | undefined => {
  for (const o of list) {
    const v = ok(o)
    if (v !== undefined) return v
  }
}

/* ---------- what is it ---------- */
const LATE = /\b(?:late|delay(?:ed)?|behind schedule)\b|देरी|विलंब|उशिर/i
const GONE = /\bcancell?ed\b|रद्द|বাতিল/i
const SHUT = /\b(?:clos(?:ed|ure)|blocked|road ?block|diver(?:ted|sion)|shut)\b|(?:रास्ता|मार्ग|रस्ता|सड़क)\s?(?:\S+ )?बंद|রাস্তা বন্ধ/i
const STRIKE = /\b(?:strike|off the roads?|will not ply|agitation|protest|bandh|hartal|chakka ?jam|shutdown)\b|हड़ताल|हरताल|ধর্মঘট|হরতাল/i
const WEATHER =
  /\b(?:heavy (?:rain|snow)\w*|cyclone|landslides?|thunderstorm|(?:red|orange|yellow) alert|dense fog|flood\w*|avalanche|storm|imd)\b|भूस्खलन/i
const RULE =
  /\b(?:not allowed|prohibited|strictly|no (?:entry|smoking|photography|parking|swimming|plastic|drone)|do not|don'?t|must|fine of|compulsory|mandatory|permit|forbidden|restricted)\b|निषेध|मना है|वर्जित/i
const MOVED =
  /\b(?:platform|pf)\b[\s\S]{0,40}\b(?:instead|changed?)\b|\bwill (?:now )?(?:arrive|depart|leave|come)\b[\s\S]{0,30}\b(?:platform|pf)\b/i
const FORMAL =
  /\b(?:notice|attention|kindly|inconvenience|regret\w*|hereby|public|passengers are|due to|informed|until further|order|requested|w\.?e\.?f)\b|सूचना|ध्यान दें|विज्ञप्ति|বিজ্ঞপ্তি/gi
function kindOf(p: Page): { kind: Kind; sure: number } {
  const s = p.all
  const letters = s.replace(/[^\p{L}]/gu, '').length
  const dates = p.rows.flatMap((r) => days(r.s, p.today)).length
  const clocks = p.rows.map((r) => hours(r.s, true).length)
  const words = s.split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length
  const timed = p.rows.filter((r, i) => clocks[i] && /\p{L}{3}/u.test(r.s)).length
  const list = letters > 5 ? menuOf(p) : []
  const ride = rideOf(s)
  const own = some(
    s,
    /\bpnr\b|\bdoj\b|\breservation slip\b|\be-?ticket\b|\bboarding pass\b|\bseats?\b|\bberth\b|\bpassengers?\b|\bjourney\b|\bCNF\b|\b[A-Z]{2}WL\b|\bchart\b|\bboarding point\b|\bticket\b|\bunreserved\b|\bdropping\b/gi,
  )
  const bill = some(
    s,
    /\b(?:bill|invoice|receipt|cash memo|gstin|gst|cgst|sgst|sub ?-?total|grand total|qty|round ?off|net (?:amount|payable|total)|kot|cashier|thank you|visit again|amount|advance|balance)\b/gi,
  )
  const stay = some(
    s,
    /\b(?:hotels?|hostel|lodge|rooms?|nights?|guests?|property|homestay|resort|oyo|booking\.com|agoda|hostelworld|goibibo|makemytrip|airbnb|zostel|dorm|breakfast|stay|voucher|booking (?:id|confirmed|reference)|confirmation number|pay at)\b/gi,
  )
  const inOut = (/check ?[-–]? ?in\b/i.test(s) && /check ?[-–]? ?out\b/i.test(s)) || (stay > 2 && /\barriv/i.test(s) && /\bdepart/i.test(s))
  // "The train is late" in a chat is talk. With a number or an official word it is news.
  // "Aizawl to Silchar" on one line.
  const way = p.rows.some((r) => /\bto\b|→/i.test(r.s) && hits(r.s).filter((h) => h.town).length === 2)
  const fly = ride.mode === 'flight' && Boolean(flightOf(p))
  const trains = p.rows.filter((r, i) => clocks[i] && /(?<!\d)\d{5}(?!\d)/.test(r.s)).length
  const formal = some(s, FORMAL)
  const news = [LATE, GONE, SHUT, STRIKE, WEATHER, RULE, MOVED].filter((re) => re.test(s) && (re !== LATE || formal || /\d/.test(s))).length
  const paid = hasTotal(p)
  const low = s.replace(/[^a-z]/g, '').length
  // What a sign looks like: another script, a word we know, a town, or capitals. Small letters in a row are only somebody's text.
  const plate =
    isIndic(s) ||
    p.rows.some((r) => means(r.s) || hits(r.s).some((h) => h.off === 0)) ||
    (low < letters * 0.3 && s.replace(/\D/g, '').length * 2 < letters)
  const shut = /\bclosed (?:on|every|all)\b[^\n]{0,20}\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b/i.test(s)
  const openTo = /\d ?(?:[ap]\.?m\.?)? ?(?:to|till|[-–]) ?\d/i.test(s) && /\b(?:open|timings?|hours|darshan)\b/i.test(s)
  const board = some(
    s,
    /\b(?:time ?table|timings?|departures?|arrivals?|destination|bus (?:stand|station|stop)|opening hours?|open|closed|darshan|aarti|visiting hours|platform|pf|morning|evening|trains? at|hours)\b|समय सारणी|वेळापत्रक/gi,
  )
  const score: Record<Kind, number> = {
    ticket:
      (ride.n || own > 2) && (own || fly)
        ? ride.n * 1.1 +
          own * 1.4 +
          (way ? 1.5 : 0) +
          (fly ? 3 : 0) +
          (/\bpnr\b|boarding pass|reservation slip|e-?ticket|unreserved|\buts\b|journey ticket/i.test(s) ? 2.5 : 0)
        : 0,
    hotel: stay > 1 || inOut ? stay * 1.3 + (inOut ? 4 : 0) + Math.min(2, dates) * 0.5 - (bill > 2 && !inOut ? 2 : 0) : 0,
    bill: paid && !/\bpnr\b|boarding pass/i.test(s) ? bill * 1.5 + 2.5 + Math.min(3, list.length) : bill > 2 ? bill : 0,
    menu:
      list.length > 1
        ? Math.min(8, list.length * 1.3) +
          some(s, /\b(?:menu|starters?|beverages?|main course|snacks|thali|half|full|veg|non-? ?veg|breakfast|combo)\b/gi) * 1.2 +
          Math.min(3, list.filter((i) => i.means).length) -
          (paid ? 5 : 0)
        : 0,
    timetable:
      tableOf(p).rows.length && (timed > 1 || (timed && board > 1))
        ? Math.min(6, timed * 1.3) +
          board * 1.3 +
          (openTo && !shut ? 2.5 : 0) -
          (shut ? 4 : 0) +
          (trains > 1 ? 5 : 0) -
          (own > 2 ? own * 1.2 : 0)
        : 0,
    notice: news
      ? 2.2 +
        news * 1.3 +
        Math.min(4, formal) * 1.1 +
        (words > 7 ? 1 : 0) +
        (shut ? 3 : 0) +
        (/\btrain\b.*\d{5}|\d{5}.*\b(?:exp|mail)/i.test(s) && (LATE.test(s) || GONE.test(s)) ? 3 : 0)
      : formal > 1
        ? formal * 1.5
        : 0,
    sign:
      words && words < 20 && plate && !paid && list.length < 2 && !clocks.some(Boolean)
        ? 2.6 +
          (isIndic(s) ? 1.5 : 0) -
          (news && words > 4 ? 2.5 : 0) +
          (p.rows.some((r) => means(r.s)) ? 1.5 : 0) +
          (words < 6 && p.rows.some((r) => hits(r.s).some((h) => h.off === 0)) ? 1 : 0)
        : 0,
    other: 1.5,
  }
  // A bill for a room is a bill. The booking of a room has dates and no "bill".
  if (paid && /\b(?:bill|invoice|receipt|cash memo)\b/i.test(s) && !/booking (?:id|confirmed)|confirmation number|\bpnr\b/i.test(s)) {
    score.bill += 5
    score.hotel *= 0.5
  }
  const order = (Object.entries(score) as [Kind, number][]).sort((a, b) => b[1] - a[1])
  const [[kind, top], [, second]] = order as [[Kind, number], [Kind, number]]
  if (letters < 4 || top < 2.5) return { kind: 'other', sure: 0.2 }
  return { kind, sure: Math.round(Math.min(0.97, (top / (top + second * 0.7)) * Math.min(1, 0.45 + top / 9)) * 100) / 100 }
}

/* ---------- hotel ---------- */
const INN =
  /\b(?:hotels?|hostels?|lodge|inn|guest ?house|home ?stay|resort|residency|palace|oyo|zostel|villa|cottages?|dormitory|bhavan|bhawan|niwas|nivas|dharamshala|retreat|suites?|stays?)\b/i
const NO_INN =
  /\b(?:your|booking|confirm\w*|policy|voucher|pay|contact|details|name|address|rules?|call|check|free|cancel\w*|refund|nights?|guests?|rooms?|total|price|prepaid|local|valid|directions?|thank|at hotel|the hotel|please|by|rates?|bill|receipt|hotels\.com|about|phone|reception|property)\b/i
function hotelOf(p: Page): NonNullable<Picture['hotel']> {
  const out: NonNullable<Picture['hotel']> = {}
  const field = (o: Spot, v: string) => ({ value: v, sure: clear(p.rows[o.row], o.from, o.from + v.length) })
  const title = (o: Spot) => {
    const v = (o.s.split(GAP)[0] as string).split(/\s[|•]\s|\s{2,}/)[0]?.trim() ?? ''
    return v.replace(/[^\p{L}]/gu, '').length > 2 &&
      v.length < 60 &&
      !/\bcancell?\w*|\brefund|^(?:free|check|total|price|nights?|guests?|name|address|phone|details|booking|confirm\w*|voucher|id|policy|no|ref\w*)\b/i.test(
        v,
      ) &&
      !days(v, p.today).length
      ? { ...field(o, v), value: nice(v) }
      : undefined
  }
  const said = first(
    spots(p, /\b(?:(?:hotel|property|hostel|accommodation) ?name|hotel ?(?=:)|property ?(?=:)|accommodation ?(?=:))/),
    title,
  )
  const line = p.rows
    .flatMap((r, row) => r.cells.map((c) => ({ row, from: c.from, s: r.s.slice(c.from, c.to) })))
    .find(
      (o) =>
        INN.test(o.s) &&
        !NO_INN.test(o.s.replace(INN, '')) &&
        o.s.split(' ').length < 9 &&
        o.s.replace(/[^\p{L}]/gu, '').length > 6 &&
        !/[.!?]$/.test(o.s),
    )
  const inside = p.rows
    .map((r, row) => ({
      row,
      m: r.s.match(/\b(?:booking|stay|reservation) (?:at|with) (.{4,50}?)(?= (?:is|has|was|on|from|for)\b|[,.!]|$)/i),
    }))
    .find((x) => x.m)
  const mail =
    inside?.m &&
    title({
      s: inside.m[1] as string,
      row: inside.row,
      from: (inside.m.index as number) + inside.m[0].length - (inside.m[1] as string).length,
    })
  const name = said ?? mail ?? (line && title({ ...line, s: line.s.replace(/,.*$/, '') }))
  if (name) out.name = name

  const all = p.rows.flatMap((r, row) =>
    days(r.s, p.today).map((d) => ({ ...d, row, role: roleOf(p, row, d.from, d.to), sure: d.sure && clear(r, d.from, d.to) })),
  )
  // A big "31" with "December" below it: the column is read as one line, until another thing begins.
  const column = (re: RegExp): { value: string; sure: boolean } | 'bad' | undefined => {
    for (const [i, r] of p.rows.entries()) {
      const m = r.s.match(new RegExp(re.source, 'i'))
      const at = m && r.words.find((w) => w.to > (m.index as number))
      if (!m || !at) continue
      let s = ''
      let sure = clear(r, at.from, at.to)
      for (const q of p.rows.slice(i + 1, i + 4)) {
        const c = q.cells
          .filter((c) => c.x < at.x + 6 * r.h && c.x2 > at.x - 2 * r.h)
          .sort((a, b) => Math.abs(a.x - at.x) - Math.abs(b.x - at.x))[0]
        const t = c ? q.s.slice(c.from, c.to) : ''
        if (
          !c ||
          /[a-z]{4}/i.test(
            t.replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|sun|mon|tue|wed|thu|fri|sat|from|until|noon)[a-z]*/gi, ''),
          )
        )
          break
        s += ` ${t}`
        sure &&= clear(q, c.from, c.to)
        const d = days(s, p.today)[0]
        if (d && /\d/.test(s.slice(0, d.to)) && (d.v || /\d{4}/.test(s))) return d.v ? { value: d.v, sure: d.sure && sure } : 'bad'
      }
      return
    }
  }
  const pick = (roles: string[], re: RegExp) => {
    const l = all.filter((d) => roles.includes(d.role))
    if (l.some((d) => !d.v)) return 'bad' as const
    return l[0] ? { value: l[0].v, sure: l[0].sure && l.every((d) => d.v === l[0]?.v) } : column(re)
  }
  let from = pick(['in', 'arr'], /\b(?:check ?[-–]? ?in|arriv(?:al|ing))\b(?: ?date)?/)
  let to = pick(['out', 'dep'], /\b(?:check ?[-–]? ?out|depart(?:ure|ing))\b(?: ?date)?/)
  // "31 Dec - 2 Jan": two neighbours without a label.
  const bare = all.filter((d) => d.role === '' || d.role === 'date')
  if (!from && !to && bare.length === 2 && bare[0]?.v && bare[1]?.v && bare[0].row === bare[1].row && bare[0].v < bare[1].v) {
    from = { value: bare[0].v, sure: bare[0].sure }
    to = { value: bare[1].v, sure: bare[1].sure }
  }
  if (from !== 'bad' && to !== 'bad' && from && to) {
    const n = daysBetween(from.value, to.value)
    const nights = Number(p.all.match(/\b(\d{1,2}) ?(?:x ?)?nights?\b/i)?.[1] ?? p.all.match(/\bnights? ?[:-]? ?(\d{1,2})\b/i)?.[1] ?? 0)
    if (n <= 0) {
      // One of the two was misread. The one that was read clearly may stay.
      const [a, b] = [from.sure && !to.sure, to.sure && !from.sure]
      if (!a) from = undefined
      if (!b) to = undefined
    } else if (n > 30 || (nights && nights !== n)) {
      from = { ...from, sure: false }
      to = { ...to, sure: false }
    }
  }
  // One day without the other: perhaps it is the day of the label that could not be read.
  const both = from && to && from !== 'bad' && to !== 'bad'
  if (from && from !== 'bad') out.in = { ...from, sure: from.sure && Boolean(both) }
  if (to && to !== 'bad') out.out = { ...to, sure: to.sure && Boolean(both) }

  const ref = first(
    spots(
      p,
      // "Your booking is confirmed" is no label. What stands below it is another number.
      /\b(?:booking|confirmation|reservation|reference|voucher)\b ?(?:id|no|number|code|ref(?:erence)?)\b(?: ?(?:no|number|id|code))?|\b(?:booking|confirmation|reservation|reference)\b(?= ?[:#])|\bref(?:erence)?\b|\bcrn\b/,
    ),
    (o) => {
      const v = o.s.match(/^[A-Z0-9][A-Z0-9.-]{4,24}(?![\w/])/)?.[0].replace(/[.-]+$/, '')
      if (!v || !/\d{2}/.test(v) || days(v, p.today).length) return
      // "NH720441 8836252", "OY02298K|? 41": the number goes on behind a gap. Then only the person can say what it is.
      const more = o.s.slice(v.length).match(/^(?: ?[|?]+)* (\d{2,})(?![\d:/.-])/)
      if (more) return { value: v + more[1], sure: false }
      // "48I2337905": one letter among nothing but digits is a misread digit.
      const d = v.replace(/\D/g, '').length > v.length * 0.8 && /[A-Z]/.test(v.slice(1)) && /\d/.test(v[0] as string) ? digitsOf(v) : null
      return { value: d?.d ?? v, sure: !d && clear(p.rows[o.row], o.from, o.from + v.length) && plainCode(v) }
    },
  )
  if (ref) out.ref = ref
  const phone = first(
    spots(
      p,
      /(?<!\b(?:guest|customer|your|passenger|care|support)(?:'?s)? )\b(?:phone|ph|tel|telephone|mob|mobile|contact|reception|call)\b(?: ?(?:no|number|us))?/,
    ),
    (o) => {
      if (/customer|support|care|helpline|toll|guest (?:mobile|phone)|booked by/i.test(p.rows[o.row]?.s ?? '')) return
      const v = o.s.match(/^\+?[\d][\d\s()-]{8,16}\d/)?.[0].trim()
      const n = v?.replace(/\D/g, '').replace(/^(?:91(?=\d{10})|0)/, '') ?? ''
      // Ten digits without the 91 in front. One more or less, and somebody else picks up.
      return v && n.length === 10 && !/^1800/.test(n) && !/^(?:\+?91 ?)\d{5} ?\d{1,4}$/.test(v) ? field(o, v) : undefined
    },
  )
  // A number alone on its line is probably that of the house, but nobody says so.
  const alone = phone ? [] : p.rows.filter((r) => /^(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}$/.test(r.s))
  if (phone) out.phone = phone
  else if (alone.length === 1 && alone[0]) out.phone = { value: alone[0].s, sure: false }
  const address =
    first(spots(p, /\b(?:hotel |property )?(?:address|location)\b/), (o) => {
      const v = (o.s.split(GAP)[0] as string).trim()
      const low = p.rows[o.row + 1]
      const more = /,$/.test(v) && low && !LABELISH.test(low.s.slice(0, 12)) ? ` ${low.s.split(GAP)[0]}` : ''
      return v.replace(/[^\p{L}]/gu, '').length > 4 ? { ...field(o, v), value: v + more } : undefined
    }) ??
    first(
      p.rows.slice(0, 12).map((r, row) => ({ s: r.s, row, from: 0 })),
      (o) =>
        /\b(?:road|rd|street|near|opp|opposite|lane|nagar|bazaa?r|market|colony|ward|p\.?o\.?)\b/i.test(o.s) &&
        !/[:₹]|\btotal\b/i.test(o.s) &&
        o.s !== line?.s
          ? field(o, o.s.split(GAP)[0] as string)
          : undefined,
    )
  if (address) out.address = address
  const where = first(spots(p, /\b(?:city|town|destination)\b/), (o) => {
    const v = place(o.s, p)
    return v?.known ? { value: v.v, sure: !v.fixed } : undefined
  })
  // "Lachung Road, Gangtok" is in Gangtok.
  const street = /^['\s]*(?:road|rd|highway|marg|street|st|gate|bazaa?r|bypass|line)\b/i
  const spot = [address?.value, name?.value, ...p.rows.slice(0, 12).map((r) => r.s)].flatMap((s) =>
    s
      ? hits(s)
          .filter((h) => h.town && !street.test(s.slice(h.to)))
          // "Lachung Rad, Gangtok": a word behind the town that nobody knows could be a road.
          .map((h) => ({ ...h, whole: !/^['’s]*\s+\p{L}/u.test(s.slice(h.to)) }))
      : [],
  )
  // A town that is written exactly beats one that only looks like it: Gandhipuram is no Kanchipuram.
  const near = [...spot].sort((a, b) => Number(a.off > 0) - Number(b.off > 0))
  const town =
    where ??
    (near[0]?.town && {
      value: p.towns.find((t) => hits(t)[0]?.town === near[0]?.town) ?? near[0].town.name,
      sure: near[0].off === 0 && near[0].whole,
    })
  if (town) out.town = town
  const price =
    moneyAt(
      p,
      /\b(?:total (?:price|amount|cost|payable|paid|charges?|to be paid)(?: paid| payable)?|grand total|amount (?:payable|paid|to be paid|to pay)(?: at (?:the )?(?:hotel|property))?|total|balance due|to be paid|pay at (?:hotel|property)|payable at (?:hotel|property))\b(?: ?\([^)]*\))?/,
      1,
    ) ?? moneyAt(p, /\b(?:price|rent|tariff|amount)\b(?: ?\([^)]*\))?/, 1)
  const paid = price ?? moneyAt(p, /\byou(?:'ve)? paid\b/, 0)
  // No room costs less than this. Then a digit was lost, or it is a number of rooms.
  if (paid && paid.value >= 50) out.price = paid
  return out
}

/* ---------- timetable ---------- */
const PLACE =
  /\b(?:bus (?:stand|station|stop|terminus|depot)|isbt|railway station|junction|jn|station|temple|mandir|museum|fort|church|mosque|gurdwara|gurudwara|monastery|post office|office|park|zoo|palace|ferry|ghat|library|clinic|hospital)\b/i
function tableOf(p: Page): NonNullable<Picture['timetable']> {
  const rows: NonNullable<Picture['timetable']>['rows'] = []
  let head: { role: string; x: number; x2: number }[] = []
  const numbered = p.rows.filter((r) => /(?<!\d)\d{5}(?!\d)/.test(r.s) && hours(r.s, true).length).length
  p.rows.forEach((r) => {
    const marks = [
      ...r.s.matchAll(
        /\b(?:(arr\w*)|(dep\w*|time|sch\w*|std)|(to|destination|going to|route|place)|(exp|expected|etd|actual)|(train name|name|type|service|bus)|(from|origin|via|days?|pf|platform|no|train no|s\.?no|fare|remarks?|status))\b/gi,
      ),
    ]
    if (marks.length > 1 && !hours(r.s, true).length) {
      head = marks.map((m) => {
        const w = r.words.filter((x) => x.from < m.index + m[0].length && x.to > m.index)
        return {
          role: ['arr', 'dep', 'to', 'exp', 'name', 'no'][m.slice(1).findIndex(Boolean)] as string,
          x: w[0]?.x ?? 0,
          x2: (w.at(-1)?.x ?? 0) + (w.at(-1)?.w ?? 0),
        }
      })
      return
    }
    // "Late 01:20" is how late it is, and no hour of the clock.
    const late = r.s.match(/\b(?:late|delay(?:ed)?)\b(?: by)?\W*(\d{1,2}:\d\d)?/i)
    const clock = hours(r.s, true).filter(
      (h) => !late?.[1] || h.from < (late.index as number) || h.from >= (late.index as number) + late[0].length,
    )
    if (!clock.length) return
    // Among numbered trains a line without a number is the clock of the board itself.
    if (numbered > 1 && !/(?<!\d)\d{5}(?!\d)/.test(r.s)) return
    const col = (f: { from: number; to: number }) => {
      const w = r.words.filter((x) => x.from < f.to && x.to > f.from)
      const [x, x2] = [w[0]?.x ?? 0, (w.at(-1)?.x ?? 0) + (w.at(-1)?.w ?? 0)]
      return [...head].sort((a, b) => Math.abs(a.x + a.x2 - x - x2) - Math.abs(b.x + b.x2 - x - x2))[0]?.role
    }
    let text = r.s
    for (const h of clock) text = text.slice(0, h.from) + '\u0001'.repeat(h.to - h.from) + text.slice(h.to)
    const number = text.match(/(?<!\d)\d{5}(?!\d)/)?.[0]
    const parts = [...text.matchAll(/[\p{L}][\p{L}\p{M}\p{N} .&'()/-]*/gu)]
      .flatMap((m) =>
        m[0].split(GAP).map((s) => ({
          s: s
            .replace(/\s*\b(?:at|from|dep|arr|hrs?|am|pm|daily|pf|to)\b\.?\s*$/i, '')
            .replace(/[\s.:(/-]+$/, '')
            .trim(),
          from: m.index + m[0].indexOf(s),
          to: m.index + m[0].indexOf(s) + s.length,
        })),
      )
      .filter(
        (x) =>
          /\p{L}{2}/u.test(x.s) &&
          !/^(?:to|and|daily|pf|platform|hrs|till|noon|dep|arr|on time|expected|late|delayed|cancel\w*|diverted|rescheduled)$/i.test(x.s) &&
          r.words.some((w) => w.from < x.to && w.to > x.from && w.sure >= 50) &&
          (/\p{L}{3}/u.test(x.s) || !number),
      )
    const range =
      clock.length === 2 &&
      /^\W*(?:to|till|[-–—]+|से|ते)?\W*$/i.test(r.s.slice(clock[0]?.to, clock[1]?.from)) &&
      /to|till|[-–—]|से|ते/i.test(r.s.slice(clock[0]?.to, clock[1]?.from))
    const dep = clock.filter((h) => col(h) === 'dep')
    const due = clock.find((h) => col(h) === 'exp')
    const gone = /\bcancel/i.test(r.s)
    const other = r.s.match(/\b(?:on time|diverted|rescheduled|not running|departed|boarding)\b/i)?.[0].toLowerCase()
    const first = dep[0] ?? clock[0]
    const note = gone
      ? 'cancelled'
      : late
        ? `late${late[1] ? ` ${late[1]}` : ''}`
        : due && first && due !== first && due.v !== first.v
          ? `expected ${due.v}`
          : other
    const shown = due && dep.length ? dep : range ? clock : dep.length && clock.some((h) => col(h) === 'arr') ? dep : clock
    const arrow = parts
      .map((x) => x.s.match(/^(.+?)\s*(?:-|–|→|>|\bto\b)\s*(.+)$/i))
      .find((m) => m && place(m[1] as string, p)?.known && place(m[2] as string, p)?.known)
    const goal =
      parts.find((x) => col(x) === 'to') ??
      (number ? parts.find((x) => !/exp|mail|rajdhani|shatabdi|passenger|sf\b/i.test(x.s) && place(x.s, p)?.known) : parts[0])
    const to = arrow?.[2] ?? goal?.s
    const named =
      parts.find((x) => x !== goal && !arrow && (number || col(x) === 'name'))?.s ??
      (number && arrow ? parts.find((x) => !x.s.includes(arrow[0] as string))?.s : undefined)
    const name = [number, named].filter(Boolean).join(' ')
    if (!to && !name) return
    rows.push({
      to: nice(to ?? named ?? name),
      ...(name && name !== to ? { name: nice(name) } : {}),
      time: shown.map((h) => h.v).join(range ? ' to ' : ', '),
      ...(note ? { note } : {}),
      sure:
        clear(r, 0, r.s.length) &&
        shown.every((h: Found) => h.sure || (h.v >= '07:00' && clock.length > 1)) &&
        !(shown.length === 2 && !range && number && !head.length),
    })
  })
  const top = p.rows
    .slice(0, 5)
    .find((r) => (PLACE.test(r.s) || (/\btime ?table\b/i.test(r.s) && hits(r.s).some((h) => h.town))) && !hours(r.s, true).length)
  const title = top?.s
    .replaceAll(GAP, ' ')
    .replace(
      /\b(?:welcome to|time ?table|timings?(?: of)?|departures?|arrivals?|bus timings?|opening hours?|visiting hours?)\b|[:–-]+\s*$/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
  return { ...(top && title ? { place: { value: nice(title), sure: clear(top, 0, top.s.length) } } : {}), rows }
}

/* ---------- notice ---------- */
/** "3 hours", "2 hrs 30 min", "03:20 hrs", "180 minutes", "ढाई" is not read. */
function lateBy(s: string, at0 = true, alone = false): { v: number; at: number; to: number } | undefined {
  // What the notice says itself counts before anything that stands near: "will leave at 00:40 hrs (late by 3 hrs 30 mins)".
  const by = s.match(
    /\b(?:late|delayed|behind schedule|delay)\b[^\d]{0,12}\b(?:by|of)\b[^\d]{0,14}(?=\d)|(?<=\bby )(?=\d[^.]{0,24}\blate\b)/i,
  )
  if (by?.index !== undefined && at0) {
    const k = by.index + by[0].length
    const v = lateBy(s.slice(k, k + 30), false, true)
    if (v && v.at < 3) return { v: v.v, at: v.at + k, to: v.to + k }
  }
  const m = s.match(
    /(?<![\d:.])(\d{1,2})(?:\.(\d))? ?(?:hours?|hrs?|h|घंटे|घंटा|तास)[ ,&and]*(?:(\d{1,2}) ?(?:minutes?|mins?|m|मिनट|मिनिटे))?/i,
  )
  // 00:35 beside the word "late" is an hour of the timetable, unless it says "late by 00:35".
  const c = s.match(
    /(?<=(?:\bby|late|delay(?:ed)?|about)[\s:-]*)(\d{1,2}):(\d\d) ?(?:hrs?|hours)?|(?<![\d:])(\d{1,2}):(\d\d) ?(?:hrs?|hours)? ?(?=late|delay|behind)/i,
  )
  const n = s.match(/(\d{1,3}) ?(?:minutes?|mins?|मिनट|मिनिटे)/i)
  const bare = alone ? s.match(/^(\d{1,2}):(\d\d)/) : null
  if (bare) return { v: Number(bare[1]) * 60 + Number(bare[2]), at: 0, to: bare[0].length }
  if (c?.index !== undefined && (!m || c.index <= (m.index as number)))
    return { v: Number(c[1] ?? c[3]) * 60 + Number(c[2] ?? c[4]), at: c.index, to: c.index + c[0].length }
  if (m?.index !== undefined)
    return { v: Number(m[1]) * 60 + Number(m[2] ?? 0) * 6 + Number(m[3] ?? 0), at: m.index, to: m.index + m[0].length }
  if (n?.index !== undefined) return { v: Number(n[1]), at: n.index, to: n.index + n[0].length }
}
/** The rows that say it: from the end of the sentence before, or the heading, to the next full stop. Who signed it is left out. */
function sentence(p: Page, key: RegExp): string {
  const rows = p.rows.map((r) => r.s.replace(/\s+/g, ' ').trim())
  const heads = (s: string) =>
    /^\W*(?:(?:public|important|traffic|general|urgent|travellers?) )?(?:notice|attention|alert|सूचना)\W*$/i.test(s) ||
    (!/[a-z]{3}/.test(s) &&
      /\b(?:railways?|association|corporation|department|dept|office|government|police|municipal\w*|notice)\b/i.test(s))
  const signed = (s: string) => /^\W*(?:sd\/?|by order|station (?:manager|superintendent|master)|deputy|secretary)\b/i.test(s)
  const open = /(?<!\b(?:no|dt|st|rs|mr|sr))[.!?।:]\W*$/i
  const k = Math.max(
    0,
    rows.findIndex((s, i) => key.test(s) && !heads(s) && !signed(s) && p.rows[i]),
  )
  // A row in capitals among others is a sentence of its own: "CLOSED ON MONDAYS".
  let [a, z] = [k, k]
  const loud = (s: string) => !/[a-z]{3}/.test(s)
  while (
    a > 0 &&
    k - a < 5 &&
    !open.test(rows[a - 1] as string) &&
    !heads(rows[a - 1] as string) &&
    loud(rows[a - 1] as string) === loud(rows[k] as string)
  )
    a--
  while (
    z < rows.length - 1 &&
    z - k < 4 &&
    !open.test(rows[z] as string) &&
    !/\b(?:entry|fees?|tickets?|rs)\b.*\d/i.test(rows[z + 1] as string) &&
    !signed(rows[z + 1] as string) &&
    !heads(rows[z + 1] as string)
  )
    z++
  const s = rows
    .slice(a, z + 1)
    .join(' ')
    .replace(/^\W*(?:(?:public|important|traffic|general|urgent) )?(?:notice|attention|alert|सूचना)\b[\s:!-]*(?=\S)/i, '')
  const at = s.search(key)
  const begin = Math.max(
    0,
    ...[...s.slice(0, Math.max(0, at)).matchAll(/(?<!\b(?:no|dt|st|rs|mr|sr))[.!?।] (?=\S)/gi)].map((m) => m.index + 2),
  )
  const stop = at < 0 ? -1 : s.slice(at).search(/(?<!\b(?:no|dt|st|rs|mr|sr))[.!?।](?= |$)/i)
  return s.slice(begin, stop < 0 ? undefined : at + stop + 1)
}
function noticeOf(p: Page): NonNullable<Picture['notice']> {
  // A sentence runs over several rows, so it is read as one text that still knows its rows.
  const s = p.all.replace(/\s+/g, ' ')
  const rowAt = (i: number) => {
    let n = 0
    for (const r of p.rows) {
      n += r.s.replace(/\s+/g, ' ').length + 1
      if (i < n) return r
    }
  }
  const sure = (from: number, to: number) => clear(rowAt(from), 0, 999) && clear(rowAt(to - 1), 0, 999)
  const late = s.match(
    new RegExp(`(?:.{0,60})(?:${/\b(?:late|delayed) by\b/i.test(s) ? '\\b(?:late|delayed) by\\b' : LATE.source}).{0,60}`, 'i'),
  )
  // "3O MIN" are thirty minutes, and not a word to jump over.
  const told = late?.[0].replace(/(?<![A-Za-z])[\dOoIlSB]{1,3}(?= ?(?:h|m)[a-z]*\b)/gi, (n) => (/\d/.test(n) ? (digitsOf(n)?.d ?? n) : n))
  const by = told && lateBy(told)
  // On a board with many trains the number in the same row counts.
  const own = p.rows.find((r) => LATE.test(r.s) && /\d{5}/.test(r.s))?.s.replace(/\s+/g, ' ')
  const number = (
    own
      ? s
          .slice(0, s.indexOf(own) + own.length)
          .slice(s.indexOf(own))
          .padStart(s.indexOf(own) + own.length)
      : s
  ).match(/(?<![\w₹•.,-])(?=(?:[A-Z]?\d){3}|\d[A-Z]\d)([\dOQIlSBZ]{5})(?!\w)/)
  const no = number && digitsOf(number[1] as string)
  const train = no?.d.length === 5 ? number : null
  const pf = [...s.matchAll(/\b(?:platform|pf)\b\.? ?(?:no|number)?[ .:#-]*(\d{1,2}[A-Z]?)\b|प्लेटफ[ॉा]र्म (?:नंबर |क्रमांक |सं\. ?)?(\d{1,2})/gi)]
  const what =
    late && (by || train)
      ? 'late'
      : GONE.test(s) && !/no cancell/i.test(s)
        ? 'cancelled'
        : STRIKE.test(s)
          ? 'strike'
          : SHUT.test(s)
            ? 'closed'
            : pf.length && /arriv|depart|leave|change|instead|will|आएगी|जाएगी/i.test(s)
              ? 'platform'
              : WEATHER.test(s)
                ? 'weather'
                : RULE.test(s)
                  ? 'rule'
                  : 'other'
  const key = {
    late: LATE,
    cancelled: GONE,
    strike: STRIKE,
    closed: SHUT,
    platform: /\bplatform|\bpf\b|प्लेटफ/i,
    weather: WEATHER,
    rule: RULE,
    other: /./,
  }[what]
  const line = blotText(sentence(p, key)).trim().slice(0, 260)
  const out: NonNullable<Picture['notice']> = { what, line }
  if (train && (what === 'late' || what === 'cancelled' || what === 'platform'))
    out.train = {
      value: no?.d as string,
      sure: !no?.fixed && sure(train.index as number, (train.index as number) + 5) && (s.match(/(?<![\d₹•])\d{5}(?!\d)/g)?.length ?? 0) < 2,
    }
  if (what === 'late' && by && late)
    out.mins = {
      value: by.v,
      sure: by.v <= 1440 && by.v > 0 && told === late[0] && sure((late.index as number) + by.at, (late.index as number) + by.to),
    }
  if (pf.length && (what === 'platform' || what === 'late')) {
    // "On platform 4 instead of platform 2": the new one counts.
    const now = pf.find((m) => !/(?:instead of|not|from|earlier|changed from)\s*$/i.test(s.slice(0, m.index))) ?? pf[0]
    if (now) out.platform = { value: (now[1] ?? now[2]) as string, sure: pf.length === 1 && sure(now.index, now.index + now[0].length) }
  }
  const dates = days(s, p.today)
  const end = dates
    .filter(
      (d) =>
        /(?:\b(?:till|until|up ?to|to|upto|and|through)|[-–]|से|तक)\s*(?:the )?(?:\w{3,9}day,? ?)?$/i.test(s.slice(0, d.from)) ||
        /^\s*(?:तक|पर्यंत)/.test(s.slice(d.to)),
    )
    .at(-1)
  const only =
    dates.length === 1 && !/\b(?:dated?|dt|from|since|issued)\b\W*$/i.test(s.slice(0, dates[0]?.from)) && what === 'strike'
      ? dates[0]
      : undefined
  const till = end ?? only
  if (till?.v) out.until = { value: till.v, sure: till.sure && sure(till.from, till.to) }
  else if (!dates.length && what !== 'late') {
    const h = (/visiting|opening|\bopen\b|\bhours\b/i.test(s) ? [] : hours(s))
      .filter((x) => /\b(?:till|until|up ?to|to|upto)\s*$|[-–]\s*$/i.test(s.slice(0, x.from)))
      .at(-1)
    if (h) out.until = { value: h.v, sure: h.sure && sure(h.from, h.to) }
    else if (/\b(?:till|until|up ?to) tomorrow\b/i.test(s)) out.until = { value: addDays(p.today, 1), sure: false }
  }
  const towns = hits(s).filter((h) => h.town)
  // "TIRUPAT]" is written with its own name, and marked.
  const called = (h: (typeof towns)[number], t: string) => {
    const own = t.slice(h.from, h.to)
    // "JODH PUR" is one word that the blur has cut.
    return h.off || own.split(' ').length > (h.town?.name ?? own).split(' ').length ? (h.town?.name ?? own) : own
  }
  const [a, b] = towns
  const road = a && b && b.from - a.to < 9 && /^\s*(?:-|–|to|and|&|→)\s*$/i.test(s.slice(a.to, b.from))
  if (a)
    out.place = {
      value: nice(road && b ? `${called(a, s)} - ${called(b, s)}` : called(a, s)),
      sure: a.off === 0 && (!road || b?.off === 0) && sure(a.from, a.to),
    }
  return out
}

/* ---------- signs ---------- */
const signOf = (text: string[]): NonNullable<Picture['sign']> => ({
  lines: text.slice(0, 30).map((t) => {
    const m = means(t)
    return { text: t, ...(isIndic(t) ? { spoken: spoken(t) } : {}), ...(m ? { means: m } : {}) }
  }),
})

/** "Bo0ing" and "8ackpackers": a digit inside a word was a letter. Nobody is asked to trust such a name. */
const doubt = <T extends object>(o: T): T => {
  for (const [k, f] of Object.entries(o) as [string, Field | undefined][])
    if (
      /^(?:name|from|to|board|address|town)$/.test(k) &&
      f &&
      typeof f.value === 'string' &&
      /:|\p{Ll}\d\p{L}|\p{L}{3}\d\p{L}|(?<![\p{L}\d])\d(?!(?:st|nd|rd|th)\b)\p{L}{3}|\p{Ll}{3}\d(?!\w)/u.test(f.value)
    )
      f.sure = false
  return o
}
/** On a blurred picture a 6 becomes an 8 and nobody notices, so there no number is certain. */
const blurred = (lines: Line[]) => {
  const all = lines.flatMap((l) => l.words).filter((w) => /[\p{L}\p{N}]{2}/u.test(w.text))
  return all.length > 5 && all.filter((w) => w.sure < 70).length > all.length * 0.15
}
const unsure = <T extends object>(o: T): T => {
  for (const f of Object.values(o) as (Field<string | number> | undefined)[])
    if (f && typeof f === 'object' && 'sure' in f && /\d/.test(String(f.value))) f.sure = false
  return o
}
export function see(lines: Line[], c: Around): Picture {
  const clean = upright(lines).map((l) => ({
    ...l,
    text: latinDigits(l.text),
    words: l.words.map((w) => ({ ...w, text: latinDigits(w.text) })),
  }))
  const rows = rowsOf(clean, mend).map((r) => ({ ...r, s: r.s.replace(/\bP N R\b/g, '  PNR') }))
  const towns = [...new Set([...(c.here ? [c.here] : []), ...(c.towns ?? [])])]
  const p: Page = { rows, all: rows.map((r) => r.s).join('\n'), today: c.today, towns, marks: marksOf(rows) }
  const text = blotLines([...upright(lines)].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x))
  const guess = c.kind ? { kind: c.kind, sure: 1 } : kindOf(p)
  const out: Picture = { kind: guess.kind, kindSure: guess.sure, text }
  if (guess.kind === 'ticket') out.ticket = doubt(ticketOf(p))
  else if (guess.kind === 'hotel') out.hotel = doubt(hotelOf(p))
  else if (guess.kind === 'timetable') out.timetable = tableOf(p)
  else if (guess.kind === 'menu') out.menu = { items: menuOf(p) }
  else if (guess.kind === 'bill') {
    out.bill = billOf(p)
    if (out.bill.tag === 'Bed') out.hotel = doubt(hotelOf(p))
  } else {
    if (guess.kind === 'notice') out.notice = noticeOf(p)
    if (guess.kind !== 'notice' || isIndic(p.all)) out.sign = signOf(text)
  }
  if (blurred(lines)) for (const o of [out.ticket, out.hotel, out.bill]) if (o) unsure(o)
  return out
}
