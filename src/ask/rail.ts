import { addDays, daysBetween } from '../core/clock'
import { TOWNS } from '../journey/atlas'
import { steps } from '../journey/letters'
import { hits, isName, plain } from '../journey/names'
import { digitsOf, GAP, type Row, type Word } from './blot'
import type { Field, Picture } from './types'

/** Reads tickets: trains, buses, flights. A field that is not certain says so, and one that contradicts itself stays empty. */

/**
 * Codes that stand on tickets, with the names people use. Only those we are sure of: an unknown code stays as it is printed.
 * The towns of the atlas bring their own station codes, these are the other stations and the airports.
 */
const read = (s: string) =>
  new Map(
    s
      .split(';')
      .map((x) => x.trim().split(' '))
      .map(([k = '', ...n]) => [k, n.join(' ')] as const),
  )
export const STATIONS = read(
  'HWH Howrah;SDAH Sealdah;KOAA Kolkata;SHM Shalimar;SRC Santragachi;NDLS New Delhi;DLI Old Delhi;NZM Hazrat Nizamuddin;ANVT Anand Vihar Terminal;DEE Delhi Sarai Rohilla;DEC Delhi Cantt;CSMT Mumbai CSMT;DR Dadar;LTT Lokmanya Tilak Terminus;BDTS Bandra Terminus;MMCT Mumbai Central;BVI Borivali;KYN Kalyan;TNA Thane;PNVL Panvel;SBC KSR Bengaluru;YPR Yesvantpur;SMVB SMVT Bengaluru;BNC Bengaluru Cantt;MAS MGR Chennai Central;MS Chennai Egmore;TBM Tambaram;KCG Kacheguda;CHZ Charlapalli;KYQ Kamakhya;NBQ New Bongaigaon;NCB New Cooch Behar;NOQ New Alipurduar;RNY Rangiya;LMG Lumding;NTSK New Tinsukia;BPB Badarpur;PPTA Patliputra;DNR Danapur;RJPB Rajendra Nagar Terminal;DDU Pt Deen Dayal Upadhyaya;BSB Varanasi;BSBS Banaras;LKO Lucknow;LJN Lucknow Junction;CNB Kanpur Central;ALD Prayagraj;JHS Jhansi;AGC Agra Cantt;AF Agra Fort;RKMP Rani Kamlapati;ET Itarsi;HTE Hatia;KUR Khurda Road;PTKC Pathankot Cantt;ERS Ernakulam Junction;ERN Ernakulam Town;MAQ Mangaluru Central;THVM Thivim;KRMI Karmali;KUDL Kudal;SWV Sawantwadi Road;GTL Guntakal;RU Renigunta;GDR Gudur;KZJ Kazipet;BPQ Balharshah;AWB Aurangabad;CPSN Chhatrapati Sambhajinagar;MMR Manmad;BSL Bhusaval;AK Akola;MAO Madgaon;VGLJ Jhansi',
)
/** The same letters can be a station and an airport, so these count on flights only. */
export const AIRPORTS = read(
  'DEL Delhi;BOM Mumbai;BLR Bengaluru;MAA Chennai;CCU Kolkata;HYD Hyderabad;GAU Guwahati;IMF Imphal;IXA Agartala;IXB Bagdogra;DMU Dimapur;SHL Shillong;AJL Aizawl;DIB Dibrugarh;JRH Jorhat;IXS Silchar;HGI Itanagar;PNQ Pune;NAG Nagpur;GOI Goa Dabolim;GOX Goa Mopa;COK Kochi;TRV Thiruvananthapuram;CCJ Kozhikode;CNN Kannur;CJB Coimbatore;IXM Madurai;TRZ Tiruchirappalli;TIR Tirupati;VTZ Visakhapatnam;VGA Vijayawada;RJA Rajahmundry;BBI Bhubaneswar;IXR Ranchi;PAT Patna;GAY Gaya;VNS Varanasi;LKO Lucknow;AYJ Ayodhya;IXD Prayagraj;AGR Agra;GOP Gorakhpur;DED Dehradun;JLR Jabalpur;IDR Indore;BHO Bhopal;GWL Gwalior;HJR Khajuraho;AMD Ahmedabad;STV Surat;BHJ Bhuj;JAI Jaipur;UDR Udaipur;JDH Jodhpur;JSA Jaisalmer;BKB Bikaner;ATQ Amritsar;IXC Chandigarh;SXR Srinagar;IXJ Jammu;IXL Leh;KUU Kullu;SLV Shimla;DHM Dharamshala;RPR Raipur;JGB Jagdalpur;IXZ Port Blair;IXE Mangaluru;MYQ Mysuru;HBX Hubballi;IXG Belagavi;PYG Pakyong;BDQ Vadodara;RAJ Rajkot;IXU Aurangabad;NMI Navi Mumbai',
)
export const AIRLINES = read('6E IndiGo;AI Air India;IX Air India Express;QP Akasa Air;SG SpiceJet;9I Alliance Air;S5 Star Air;S9 FlyBig')
/** Buses of the states. Private ones are known by words like "Travels". */
const STATE_BUS =
  /\b(?:MSRTC|KSRTC|APSRTC|TGSRTC|TSRTC|TNSTC|SETC|GSRTC|RSRTC|UPSRTC|HRTC|PRTC|PEPSU|PUNBUS|OSRTC|ASTC|NBSTC|SBSTC|WBTC|KTCL|NWKRTC|KKRTC|BSRTC|JKRTC|(?:[A-Z][a-z]+ |[A-Z]{4,} ){1,3}(?:State (?:Road )?Transport(?: Corporation)?|STATE (?:ROAD )?TRANSPORT(?: CORPORATION)?|Road Transport Corporation|ROAD TRANSPORT CORPORATION))\b/

/* ---------- the page ---------- */
export interface Page {
  rows: Row[]
  /** All of it as one text, columns three spaces apart, rows on lines of their own. */
  all: string
  today: string
  /** The towns of the plan. They are known even if no atlas has them. */
  towns: string[]
  marks: Mark[][]
}
interface Mark {
  /** "Date of journey" asks for a day, "happy journey" does not. */
  dated: boolean
  role: Role
  from: number
  to: number
}
type Role = 'book' | 'skip' | 'start' | 'go' | 'in' | 'out' | 'board' | 'arr' | 'dep' | 'date' | 'odd'
// The order matters: "booking time" is no "time", and "check-in closes" is no "check-in".
const ROLES: [Role, string][] = [
  [
    'book',
    '(?:date|time) ?(?:of|&) ?(?:booking|issue|purchase)|book(?:ing|ed) ?(?:date|time|on|at)\\b(?: ?(?:&|and|/) ?(?:date|time)\\b)?|(?:issued?|print(?:ed)?|purchased?|transaction|txn|invoice|order|paid|payment|generated|bill|refund|cancel\\w*) ?(?:date|time|on|at|till|before|until|dt)\\b',
  ],
  [
    'skip',
    '\\bbirth|\\bdob\\b|valid\\w* ?(?:till|up ?to|from|until)?|expir\\w*|gates? ?clos\\w*|check ?-?in (?:clos\\w*|opens?|counter)|counters? ?clos\\w*|report(?:ing)?(?: ?(?:time|at|by|date))*|last updated|\\b(?:today|yesterday|delivered|received|sent)\\b|(?:free )?cancellations?\\b(?: ?(?:till|until|before|by))?|as on\\b|duration|(?:travel|journey|total|running|halt) time|chart\\w* (?:time|at|on)|web check ?-?in',
  ],
  ['start', '(?:train )?start(?:ing)? ?date'],
  ['in', 'check ?[-–]? ?in\\b(?: ?(?:date|time))*'],
  ['out', 'check ?[-–]? ?out\\b(?: ?(?:date|time))*'],
  [
    'go',
    '(?:date|day) ?of ?(?:journey|travel|boarding|departure)|(?:journey|travel|trip|departure|dep) ?(?:date|dt|day)\\b|\\bdoj\\b|\\bdt\\b|travell?ing on|\\bjourney\\b',
  ],
  [
    'board',
    'board(?:ing)?\\b ?(?:point|pt|place|station|stn|stop|from|at|location)?(?: ?(?:date|time|&|and|/))*|pick ?-?up ?(?:point|place|location)?(?: ?(?:date|time|&))*',
  ],
  [
    'arr',
    '(?:sch(?:eduled)?\\.? ?|expected ?)?(?:arrivals?|arrives?|arriving|arr\\b|reach\\w*|drop(?:ping)?\\b ?(?:point|at|off|location)?|landing|\\bsta\\b|\\beta\\b)(?: ?(?:date|time|&|and))*',
  ],
  [
    'dep',
    '(?:sch(?:eduled)?\\.? ?|expected ?)?(?:departures?|departs?|departing|dep\\b|\\bdp\\b|\\bstd\\b|\\betd\\b|leaves?\\b|leaving|(?:start(?:s|ing)?|service|bus|trip) ?time)(?: ?(?:date|time|&|and))*',
  ],
  ['date', '\\bdate\\b|\\btime\\b'],
]
const ROLE = new RegExp(ROLES.map(([, r]) => `(${r})`).join('|'), 'gi')
/** Words that are part of the form. A place or a name ends where one of them begins. */
export const LABELISH =
  /\b(?:to|from|via|on|at|by|date|time|boarding|boarding at|departure|arrival|dep|arr|dropping|reporting|train|class|quota|coach|seats?|berth|pnr|ticket|fare|total|amount|passengers?|name|age|gender|status|booking|booked|distance|km|flight|gate|terminal|zone|seq|phone|mobile|contact|address|landmark|platform|resv|reservation|journey|scheduled|no|number|adult|child|price|cls|frm|dt|doj|trn|type|operator|service|duration|hrs?|hours|mins?|check|nights?|guests?|rooms?|details|station|point|mail|express|exp|sf|superfast)\b/i

/* ---------- putting letters right ---------- */
const KNOWN =
  'departure arrival boarding reporting dropping passenger journey booking reservation electronic ticket train number class quota general sleeper coach berth fare total amount confirmed waitlist waitlisted cancelled chart prepared status scheduled distance hotel check rooms nights guest address phone mobile platform running hours minutes closed until notice strike express superfast subtotal grand invoice receipt table january february march april august september october november december monday tuesday wednesday thursday friday saturday sunday breakfast property travels transport corporation destination airport station central junction'.split(
    ' ',
  )
const WORDS = new Set(KNOWN)
const flat = (s: string) =>
  s
    .toLowerCase()
    .replace(/[il1|!]/g, 'i')
    .replace(/0/g, 'o')
    .replace(/5/g, 's')
    .replace(/8/g, 'b')
    .replace(/rn/g, 'm')
    .replace(/vv/g, 'w')
const FLAT = new Map(KNOWN.map((w) => [flat(w), w]))
const like = (w: string, as: string) =>
  as === as.toUpperCase() || /^[^a-z]+$/.test(as) ? w.toUpperCase() : /^[A-Z0-9]/.test(as) ? (w[0] as string).toUpperCase() + w.slice(1) : w
/** "T1CKET" is "TICKET", "K0HIMA" is "KOHIMA". Codes and numbers are left alone. */
export function mend(w0: Word): Word {
  // "DateofJourney" and "PNRNo" have lost their spaces. Putting them back changes no letter.
  const w = {
    ...w0,
    text: w0.text
      .replace(
        /(pnr|train|trn|ticket|seat|booking|coach|bus|boarding|departure|arrival|journey|scheduled|total|date|hotel)(?=(?:no|number|name|time|date|point|of|at|id|fare|amount|departure|arrival|journey|booking)\b)/gi,
        '$1 ',
      )
      .replace(/\b(sub|grand|net|bill|room)(?=(?:total|no|amount|date|payable|rent)\b)/gi, '$1 ')
      .replace(/(\bof|date of)(?=(?:journey|booking|birth|boarding|issue)\b)/gi, '$1 ')
      .replace(/([A-Z]{3,})(?=EXPRESS\b)/g, '$1 '),
  }
  const text = w.text.replace(/[A-Za-z0-9|!]{4,}/g, (t) => {
    const low = t.toLowerCase()
    if (WORDS.has(low) || (t.match(/[A-Za-z]/g)?.length ?? 0) < t.length * 0.6) return t
    const same = FLAT.get(flat(t))
    if (same) return like(same, t)
    if (/[01358|!]/.test(t)) {
      const letters = t.replace(/0/g, 'O').replace(/[1|!]/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B').replace(/3/g, 'E')
      return isName(letters) ? like(letters.toLowerCase(), t) : t
    }
    // "Departuro" has one letter wrong. "Bookings" has not.
    if (t.length < 7 || /(?:s|ed|ing)$/.test(low) || isName(t)) return t
    const near = KNOWN.filter((k) => k.length > 6 && steps(low, k, 1) === 1)
    return near.length === 1 && !low.startsWith(near[0] as string) ? like(near[0] as string, t) : t
  })
  return text === w.text ? w : { ...w, text, fixed: true }
}
export function marksOf(rows: Row[]): Mark[][] {
  return rows.map((r) =>
    [...r.s.matchAll(ROLE)].map((m) => ({
      // "Boking time" has a word before it that nobody knows. Then it is not simply "time".
      dated: /date|doj|\bdt\b/i.test(m[0]),
      role: ((role) =>
        role === 'date' &&
        /[A-Za-z]{3,} ?(?:(?:date|time) ?(?:&|and|\/) ?)?$/i.test(r.s.slice(0, m.index).replace(/^(?:date|time)(?= ?[&/])/i, ''))
          ? 'odd'
          : role)((ROLES[m.slice(1).findIndex((x) => x !== undefined)] as [Role, string])[0]),
      from: m.index,
      to: m.index + m[0].trimEnd().length,
    })),
  )
}
const spanX = (r: Row, from: number, to: number) => {
  const w = r.words.filter((x) => x.from < to && x.to > from)
  return [Math.min(...w.map((x) => x.x)), Math.max(...w.map((x) => x.x + x.w))] as const
}
/** Read clearly, and nothing in it was put right. */
export const clear = (r: Row | undefined, from: number, to: number) =>
  Boolean(r) && (r as Row).words.every((w) => w.to <= from || w.from >= to || (w.sure >= 70 && !w.fixed))
const cellOf = (r: Row, at: number) => r.cells.findIndex((c) => c.from <= at && at < c.to)

/* ---------- days and hours ---------- */
export interface Found {
  /** How the hour was written: with am or pm, and with one digit or two. */
  half?: boolean
  one?: boolean
  v: string
  sure: boolean
  from: number
  to: number
}
const D = '[0-9OoQIl|SsBZz]'
const MONTHS = 'january february march april may june july august september october november december'.split(' ')
/** The beginnings are enough, Hindi and Marathi share them. */
const HINDI_AT = ['जन', 'फ', 'मार', 'अप्', 'मई', 'जून', 'जुल', 'अग', 'सि', 'अक', 'नव', 'दि']
const HINDI = /जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर/g
const TWINS = ['odq0', 'ilj1|t', 'ec', 'nhm', 'pb', 'gq9', 'fe', 'uv']
/** The number of a month, also with a letter that only looks alike: "0ec", "Jah". */
function monthOf(w: string): { m: number; fixed: boolean } | null {
  const low = w.toLowerCase()
  const at = MONTHS.findIndex((m) => low.length > 2 && (m.startsWith(low) || (m === 'september' && low === 'sept')))
  if (at >= 0) return { m: at + 1, fixed: false }
  const near = MONTHS.filter((m) =>
    low.length === 3
      ? [...low].every((c, i) => c === m[i] || TWINS.some((t) => t.includes(c) && t.includes(m[i] as string)))
      : low.length > 4 && steps(low, m, 2) <= (m.length > 6 ? 2 : 1),
  )
  return near.length === 1 ? { m: MONTHS.indexOf(near[0] as string) + 1, fixed: true } : null
}
const two = (n: number) => String(n).padStart(2, '0')
const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
// The day needs a real digit: else the S of "Saturday, 13 March" is taken for a 5 and eats the 13.
const DATES = [
  new RegExp(
    `(?<![\\w/-])(?=\\S?\\d)(${D}{1,2})(?:st|nd|rd|th)?[ ./,'’-]{0,3}(0ec|[A-Za-z][A-Za-z01|]{2,8})(?:[ ./,'’-]{0,3}(${D}{4}|${D}{2})(?![\\w:]))?(?![A-Za-z])`,
    'g',
  ),
  new RegExp(`(?<![\\w/-])()([A-Za-z]{3,9})\\.? ?(\\d{1,2})(?:st|nd|rd|th)?(?![\\w:/])(?:,? ?(${D}{4})(?![\\w:]))?`, 'g'),
  new RegExp(`(?<![\\w/.-])(${D}{1,2})([-/.])(${D}{1,2})\\2(${D}{4}|${D}{2})(?![\\w/])`, 'g'),
  /(?<![\w/-])(20\d\d)-(\d\d)-(\d\d)(?!\d)/g,
]
/** Every date in a line. One that cannot be (32 Dec), or whose weekday says otherwise, has no value: then a digit was misread. */
export function days(raw: string, today: string): Found[] {
  const s = raw.replace(HINDI, (m) => (MONTHS[HINDI_AT.findIndex((x) => m.startsWith(x))] ?? m).slice(0, 3).padEnd(m.length))
  const out: Found[] = []
  const year = Number(today.slice(0, 4))
  const put = (d: string, m: number, y: string | undefined, from: number, to: number, fixed: boolean) => {
    if (out.some((o) => from < o.to && to > o.from)) return
    const [dd, yy] = [digitsOf(d), y ? digitsOf(y) : null]
    let sure = !fixed && !dd?.fixed && !yy?.fixed
    const full = yy ? Number(yy.d) + (yy.d.length === 2 ? 2000 : 0) : 0
    // "31 Dec 12 PM": twelve is no year.
    const has = full >= year - 9 && full <= year + 2
    if (yy && !has && yy.d.length === 2) to -= y?.length ?? 0
    const real = (n: number) => {
      const v = `${n}-${two(m)}-${two(Number(dd?.d))}`
      return m > 0 && m < 13 && new Date(`${v}T12:00:00Z`).toJSON()?.slice(0, 10) === v ? v : ''
    }
    const far = (v: string) => Math.abs(daysBetween(today, v))
    // "14-Feb-20" is the beginning of 2027, cut off at the edge. It is not the year 2020.
    let v =
      y === '20'
        ? ''
        : has
          ? real(full)
          : yy && yy.d.length === 4
            ? ''
            : ([year - 1, year, year + 1]
                .map(real)
                .filter(Boolean)
                .sort((a, b) => far(a) - far(b))[0] ?? '')
    const day =
      s.slice(Math.max(0, from - 14), from).match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*[ .,()|-]*$/i)?.[1] ??
      s.slice(to, to + 14).match(/^[ .,()|-]*(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b(?!\W*\d)/i)?.[1]
    if (v && day && new Date(`${v}T12:00:00Z`).getUTCDay() !== WEEK.indexOf(day.toLowerCase())) v = ''
    if (v && far(v) > 400) sure = false
    out.push({ v, sure, from, to })
  }
  for (const m of s.matchAll(DATES[3] as RegExp)) put(m[3] as string, Number(m[2]), m[1], m.index, m.index + m[0].length, false)
  for (const m of s.matchAll(DATES[2] as RegExp)) {
    const [d, mm] = [digitsOf(m[1] as string), digitsOf(m[3] as string)]
    if (!d || !mm) continue
    // Day first, as everybody writes it here. Only when that cannot be, the month came first.
    const turned = Number(mm.d) > 12 && Number(d.d) < 13
    put(
      turned ? mm.d : (m[1] as string),
      Number(turned ? d.d : mm.d),
      m[4],
      m.index,
      m.index + m[0].length,
      turned || mm.fixed || (m[1]?.length === 1 && m[3]?.length === 2),
    )
  }
  for (const [i, first] of [DATES[0], DATES[1]].entries())
    for (const m of s.matchAll(first as RegExp)) {
      const [d, w, y] = i ? [m[3], m[2], m[4]] : [m[1], m[2], m[3]]
      const mon = monthOf(w as string)
      // "2 jam" is no January. A month that had to be guessed needs a year beside it.
      if (!mon || !/\d/.test(d as string) || (mon.fixed && !y)) continue
      // "4Feb27" and "1-Feb-2027" are written with two digits. One of them is missing.
      put(
        d as string,
        mon.m,
        y,
        m.index,
        m.index + m[0].length,
        mon.fixed || (!i && d?.length === 1 && /^\d(?:-|(?!st|nd|rd|th)[A-Za-z])/.test(m[0])),
      )
    }
  return out.sort((a, b) => a.from - b.from)
}
const HOURS = [
  // "5: 14:00": the first number belongs to a label nobody could read. The hour is the one behind it.
  new RegExp(
    `(?<![\\w./-]|\\d:|₹ ?|\\brs\\.? ?|(?<!\\d)[01] (?=\\d[:;.]))(${D}{1,2})(?! ?[:;] +\\d\\d?[:.]\\d\\d) ?([:;.]) ?(${D}{2})(?::\\d\\d)?(?: ?([ap])\\.? ?[mn]\\b\\.?| ?(hrs?|hours|h)\\b)?(?![\\w:/]|\\.\\d|-\\d\\d-)`,
    'gi',
  ),
  /(?<![\w:./-])()()([01]\d[0-5]\d|2[0-3][0-5]\d) ?(?:hrs?|hours|h)\b()/gi,
  /(?<![\w:./-])(\d{1,2})()() ?([ap])\.? ?m\b/gi,
]
/** Every hour of the clock in a line, as 21:45. `dots`: here 9.45 is an hour and no price. */
export function hours(s: string, dots = false): Found[] {
  const out: Found[] = []
  for (const re of HOURS)
    for (const m of s.matchAll(re)) {
      const pair = m[3]?.length === 4 ? [m[3].slice(0, 2), m[3].slice(2)] : [m[1], m[3] || '00']
      const [h, min] = pair.map((x) => digitsOf(x as string))
      const half = m[4]?.toLowerCase()
      if (!h || !min || (m[2] === '.' && !half && !m[5] && !dots) || Number(h.d) > 23 || Number(min.d) > 59) continue
      let n = Number(h.d)
      if (half === 'p' && n < 12) n += 12
      if (half === 'a' && n === 12) n = 0
      const [from, to] = [m.index, m.index + m[0].length]
      if (out.some((o) => from < o.to && to > o.from)) continue
      // "10:20 M": half of AM or PM.
      const torn = !half && !m[5] && /^ ?[AaPpMmN]{1,2}\b/.test(s.slice(to))
      // "9:45" alone can be morning or evening. "09:45" is how the railway writes the morning.
      out.push({
        v: `${two(n)}:${min.d}`,
        sure: !torn && !h.fixed && !min.fixed && (half ? Number(h.d) > 0 : n > 12 || h.d.length > 1),
        from,
        to,
        half: Boolean(half),
        one: h.d.length === 1,
      })
    }
  return out.sort((a, b) => a.from - b.from)
}

/** One form writes all its hours alike. "09:45" among hours with PM has lost its PM, and "1:15" among "07:30" has lost a digit. */
export const alike = (list: Found[]): ((h: Found) => boolean) => {
  const half = list.some((h) => h.half)
  const long = list.some((h) => h.half && !h.one && Number(h.v.slice(0, 2)) % 12 < 10)
  return (h) => (!half || Boolean(h.half) || h.v >= '13:00') && !(long && h.one)
}

/* ---------- what stands beside a label ---------- */
export interface Spot {
  /** Cut out of a longer piece without a clear edge. */
  vague?: boolean
  /** Right behind its label. */
  beside?: boolean
  s: string
  row: number
  from: number
}
/** Every place where the value of a label can stand: behind it, in the next column, below it, at the start of the next line. */
export function spots(p: Page, label: RegExp, deep = 2): Spot[] {
  const out: Spot[] = []
  const cut = (row: number, from: number, to: number, vague = false, beside = false) => {
    const s = (p.rows[row] as Row).s.slice(from, to)
    const skip = s.match(/^[\s:.#*=)–-]*/)?.[0].length ?? 0
    if (s.slice(skip).trim()) out.push({ s: s.slice(skip), row, from: from + skip, vague, beside })
  }
  p.rows.forEach((r, i) => {
    for (const m of r.s.matchAll(new RegExp(label.source, 'gi'))) {
      const end = m.index + m[0].trimEnd().length
      // The gap before a label is not part of it.
      const start = m.index + (m[0].match(/^[\s:,;)\d]*/)?.[0].length ?? 0)
      const at = cellOf(r, start)
      const cell = r.cells[at]
      if (!cell) continue
      cut(i, end, cell.to, false, true)
      const next = r.cells[at + 1]
      const alone = !r.s.slice(end, cell.to).replace(/[\s:.#*-]/g, '')
      if (alone && next) cut(i, next.from, next.to)
      const [x, x2] = spanX(r, start, end)
      // The column reaches to where the next label begins.
      const right = Math.min(...r.words.filter((w) => w.from >= end && w.x >= x2).map((w) => w.x), Infinity)
      const left = Math.max(...r.words.filter((w) => w.to <= start).map((w) => w.x + w.w), -Infinity)
      for (let j = i + 1; j < p.rows.length && j <= i + deep; j++) {
        const b = p.rows[j] as Row
        if (b.y - r.y > (2.6 + deep) * Math.max(r.h, b.h)) break
        // Of all columns below, the one that stands under the label most exactly.
        const far = (o: readonly [number, number]) =>
          Math.max(o[0] - x2, x - o[1], 0) * 10 + Math.max(0, x - o[0]) + Math.max(0, o[1] - x2) + Math.abs(o[0] - x) / 10
        const w = b.cells
          .map((c) =>
            b.words.filter(
              (o) =>
                o.from >= c.from &&
                o.to <= c.to &&
                o.x + o.w / 2 < right &&
                o.x + o.w / 2 > left &&
                o.x < x2 + 6 * r.h &&
                o.x + o.w > x - 6 * r.h,
            ),
          )
          .filter((l) => l.length)
          .sort((l, m2) => far(spanX(b, l[0]?.from ?? 0, l.at(-1)?.to ?? 0)) - far(spanX(b, m2[0]?.from ?? 0, m2.at(-1)?.to ?? 0)))[0]
        // Two columns that nearly touch: the word that begins exactly under the label begins the value.
        const edge = w?.find((o) => Math.abs(o.x - x) < r.h / 2)
        const [a, z] = [edge ?? w?.[0], w?.at(-1)]
        if (a && z) cut(j, a.from, z.to, !edge && (a.x < x - 2 * r.h || !b.cells.some((c) => c.from === a.from)))
      }
      const low = p.rows[i + 1]
      if (alone && !next && low) cut(i + 1, 0, low.cells[0]?.to ?? 0)
    }
  })
  return out
}
const first = <T>(list: Spot[], ok: (o: Spot) => T | undefined): T | undefined => {
  for (const o of list) {
    const v = ok(o)
    if (v !== undefined) return v
  }
}
/** Which label a date or an hour belongs to: before it in its column, in the column before, above it, or right below it. */
export function roleOf(p: Page, row: number, from: number, to: number): Role | '' {
  const r = p.rows[row] as Row
  const marks = p.marks[row] ?? []
  const at = cellOf(r, from)
  const cell = r.cells[at] as Row['cells'][number]
  const mine = marks.filter((m) => m.from >= cell.from && m.to <= from).at(-1)
  if (mine) return mine.role
  // "Chck-out: 17 Feb": a label that cannot be read. What it says is not known, and the line above does not know it either.
  if (/[A-Za-z]{2,}[^A-Za-z\d]*[:*]\s*[^:*]{0,24}$/.test(r.s.slice(cell.from, from))) return 'odd'
  const before = r.cells[at - 1]
  const beside = before && marks.filter((m) => m.from >= before.from && m.to <= before.to).at(-1)
  if (before && beside && !r.s.slice(beside.to, before.to).replace(/[\s:.#*-]/g, '')) return beside.role
  const [x, x2] = spanX(r, from, to)
  const talk = (s: string) =>
    s.replace(/\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*|\b(?:from|until|till|on|at|hrs?)\b/gi, '').replace(/[^A-Za-z]/g, '').length > 3
  // Words before it in its own piece that say nothing we know: then no line above may speak for it.
  if (talk(r.s.slice(cell.from, from))) return ''
  const near = (k: number): Role | '' => {
    const a = p.rows[k]
    if (!a) return ''
    const list = (p.marks[k] ?? [])
      .filter((m) => {
        const c = a.cells[cellOf(a, m.from)]
        // "Booking Date: 11 Jan" has its day already. What stands below belongs to something else.
        const own = /^(?:book|skip)$/.test(m.role) && /\d/.test(a.s.slice(m.to, c?.to))
        return c && c.to - c.from < 46 && !own
      })
      .map((m) => ({ role: m.role, x: spanX(a, m.from, m.to) }))
      .filter((m) => m.x[0] < x2 + r.h && m.x[1] > x - r.h)
      .sort((m, n) => Math.abs(m.x[0] + m.x[1] - x - x2) - Math.abs(n.x[0] + n.x[1] - x - x2))
    return list[0]?.role ?? ''
  }
  for (let k = row - 1; k >= 0 && k >= row - 4 && r.y - (p.rows[k] as Row).y < 9 * r.h; k--) {
    const got = near(k)
    if (got) return got
    // Between a label and its value stand only days and hours. Other words are a label nobody could read.
    const q = p.rows[k] as Row
    if (q.cells.some((c) => c.x < x2 && c.x2 > x && !/\d/.test(q.s.slice(c.from, c.to)) && talk(q.s.slice(c.from, c.to)))) break
  }
  // Some apps write the label below. It counts only when nothing else stands in that column.
  const low = p.rows[row + 1]
  return low && low.y - r.y < 2.5 * r.h && !/\d/.test(low.s) ? near(row + 1) : ''
}

/* ---------- places ---------- */
export const nice = (s: string) =>
  /[a-z]/.test(s)
    ? s
    : s.replace(/[A-Z][A-Z']*/g, (w) =>
        w === 'JN'
          ? 'Jn'
          : STATIONS.has(w) || /(?:RTC|STC|ISBT)$/.test(w) || (w.length < 5 && !/[AEIOUY]/.test(w))
            ? w
            : w[0] + w.slice(1).toLowerCase(),
      )
const codes = new Map(TOWNS.filter((t) => t.stn).map((t) => [t.stn, t.name]))
const byCode = (c: string, air: boolean) => (air ? AIRPORTS.get(c) : (STATIONS.get(c) ?? codes.get(c)))
const ALL = [...STATIONS.values(), ...AIRPORTS.values(), ...TOWNS.flatMap((t) => [t.name, ...(t.alias ?? [])])].map((x) => x.toLowerCase())
interface Place {
  v: string
  known: boolean
  fixed: boolean
}
/** A station or a town at the start of a text, with its name as it is printed. */
export function place(raw: string, p: Page, air = false): Place | undefined {
  let t = (raw.split(GAP)[0] as string).replace(/^[^\p{L}(]+/u, '')
  const stop = t.slice(1).search(new RegExp(`\\d{2,}|[;|→»>]|,|\\s[-–]\\s|${LABELISH.source}`, 'iu'))
  if (stop >= 0) t = t.slice(0, stop + 1)
  const inside = t.match(/[([{]\s*([A-Z]{1,5})\b/)?.[1]
  const name = t
    .replace(/[([{].*$/, '')
    .replace(/[^\p{L}\p{M}.']+$/u, '')
    .trim()
  // The next label of the form is no place: FROM, TO, DATE side by side.
  if (
    /^(?:to|from|boarding|station|date|time|gate|seat|class|flight|departure|arrival|terminal)$/i.test(name) ||
    name.split(' ').length > 5
  )
    return
  const code = byCode(inside ?? (/^[A-Z]{2,5}$/.test(name) ? name : ''), air)
  if (code && (!name || !inside)) return { v: code, known: true, fixed: false }
  if (name.replace(/[^\p{L}]/gu, '').length < 3) return
  if (p.towns.some((x) => plain(x) === plain(name)) || ALL.includes(name.toLowerCase())) return { v: nice(name), known: true, fixed: false }
  const h = hits(name)[0]
  // "Pune J", "Imphal IMF", "Fom Guwahati": something is left over that is no part of the name.
  const jn = name.match(/^(.{3,}) [jy][nm]$/i)
  if (jn && !/ jn$/i.test(name)) {
    const v = place(`${jn[1]} JN`, p, air)
    return v && { ...v, fixed: true }
  }
  const scrap = / (?!(?:JN|RD|CT|T|TML)\b)[A-Z]{1,3}$|^(?:f?r?o?m|t[o0]?) /i.test(name)
  if (h?.off === 0)
    return { v: nice(name), known: true, fixed: scrap || Boolean(code && hits(code)[0]?.town && h.town && hits(code)[0]?.town !== h.town) }
  // "RAJENDRA NAGAR T" is the printed, shortened name of the station with this code.
  const tight = (x: string) => plain(x).replace(/ /g, '')
  if (code && tight(code) === tight(name)) return { v: code, known: true, fixed: false }
  if (code && name.length > 5 && plain(code).startsWith(plain(name))) return { v: nice(name), known: true, fixed: false }
  // A letter is wrong: the code beside it, or the nearest town, says which place it is.
  if (code && (plain(code).includes(plain(name)) || steps(plain(code), plain(name), 3) <= 3))
    return { v: code, known: true, fixed: plain(code) !== plain(name) }
  if (h?.town) return { v: nice(name.slice(0, h.from) + h.town.name + name.slice(h.to)), known: true, fixed: true }
  // "MADG" is a name cut off at the edge of the picture. Half a name is no place to go to.
  if (!code && ALL.some((x) => x.length > name.length && x.startsWith(name.toLowerCase()))) return
  return { v: nice(name), known: Boolean(code), fixed: false }
}
const ARROW = /\s*(?:→|➔|»|[-=—–~]+>|>|—|–|-|\bto\b)\s*/i
const RIDE = /\b(?:express|exp|mail|rajdhani|shatabdi|duronto|superfast|sf|passenger|special|spl|intercity|jan shatabdi|vande)\b/i
type Ends = { from?: Field; to?: Field }
/** From where to where. First what the form says, then an arrow between two towns we know, then two towns side by side. */
export function ends(p: Page, air: boolean): Ends {
  const ok = (o: Spot) => {
    // A date below the label is no town.
    const v = /^\W*\d/.test(o.s) ? undefined : place(o.s, p, air)
    return (
      v && {
        value: v.v,
        sure:
          v.known && !v.fixed && !o.vague && clear(p.rows[o.row], o.from, o.from + 3) && clear(p.rows[o.row], o.from, o.from + v.v.length),
      }
    )
  }
  const from = first(
    spots(
      p,
      /(?:^|\s{3}|[:,;] ?|\d )(?:booked ?from|from(?: ?(?:station|stop|city|stn|place))?|frm|source(?: station)?|origin|leaving from|departure (?:station|city|airport))(?![\w-])/,
    ),
    ok,
  )
  const to = first(
    spots(
      p,
      /(?:^|\s{3}|[:,;)] ?|(?<=from\b.{3,40}) )(?:to(?: ?(?:station|stop|city|stn|place))?|destination(?: station)?|going to|resv?n?\.? ?up ?to|arrival (?:station|city|airport))(?![\w-])/,
    ),
    ok,
  )
  if (from && to && plain(from.value) !== plain(to.value)) return { from, to }
  const pairs: Ends[] = []
  p.rows.forEach((r, i) => {
    for (const c of r.cells) {
      const s = r.s
        .slice(c.from, c.to)
        .replace(/^(?:bus |train |flight )?from /i, '')
        // "Kolkata 11:25 hrs - Bagdogra 12:40 hrs"
        .replace(/ \(?\d{1,2}[:.]\d\d(?: ?(?:hrs?|[ap]\.?m\.?))?\)?(?=\s|$)/gi, '')
      // "DOJ 18-03-27 NJP-GHY", as the railway writes it in a message.
      const sms = s.match(/(?<![\w-])([A-Z]{2,5})-([A-Z]{2,5})(?![\w-])/)
      const [u, w] = [byCode(sms?.[1] ?? '', air), byCode(sms?.[2] ?? '', air)]
      if (sms && u && w && u !== w) {
        const sure = clear(r, c.from, c.to)
        pairs.push({ from: { value: u, sure }, to: { value: w, sure } })
        continue
      }
      if (RIDE.test(s) && !/:/.test(s)) continue
      for (const part of s.split(/[,;]| (?=Frm|From)/)) {
        const [a, b, more] = part.replace(/^ ?(?:frm|from) /i, '').split(ARROW)
        if (!a || !b || (more && place(more, p, air)?.known)) continue
        const [x, y] = [place(a.split(/\d{3,}|:/).at(-1) as string, p, air), place(b, p, air)]
        const sms = /^[A-Z]{2,5}$/.test(a) && /^[A-Z]{2,5}\b/.test(b) && Boolean(x?.known || y?.known)
        if (x && y && x.v !== y.v && ((x.known && y.known) || sms)) {
          const sure = clear(r, c.from, c.to)
          pairs.push({ from: { value: x.v, sure: sure && !x.fixed && x.known }, to: { value: y.v, sure: sure && !y.fixed && y.known } })
        }
      }
    }
    const two = r.cells
      .map((c) => ({
        c,
        v:
          RIDE.test(r.s.slice(c.from, c.to)) || /^[A-Za-z .&/]+:\s/.test(r.s.slice(c.from, c.to))
            ? undefined
            : place(r.s.slice(c.from, c.to), p, air),
      }))
      .filter((x) => x.v?.known)
    const [a, b] = two
    if (two.length === 2 && a?.v && b?.v && a.v.v !== b.v.v)
      pairs.push({
        from: { value: a.v.v, sure: !a.v.fixed && clear(r, a.c.from, a.c.to) },
        to: { value: b.v.v, sure: !b.v.fixed && clear(r, b.c.from, b.c.to) },
      })
    // An app on a narrow screen writes them one below the other.
    if (two.length === 1 && a?.v && i) {
      const up = p.rows
        .slice(Math.max(0, i - 4), i)
        .flatMap((q) => q.cells.map((c) => (RIDE.test(q.s.slice(c.from, c.to)) ? undefined : place(q.s.slice(c.from, c.to), p, air))))
      const o = up.find((v) => v?.known && v.v !== a.v?.v)
      if (o) pairs.push({ from: { value: o.v, sure: false }, to: { value: a.v.v, sure: false } })
    }
  })
  const best = pairs.find((x) => x.from?.sure && x.to?.sure) ?? pairs[0]
  if (!best) return { ...(from ? { from } : {}), ...(to ? { to } : {}) }
  return {
    from: from && plain(from.value) !== plain(best.to?.value ?? '') ? from : best.from,
    to: to && plain(to.value) !== plain(best.from?.value ?? '') ? to : best.to,
  }
}

/* ---------- money ---------- */
/** The price at the start of a text. Cameras read ₹ as 2, %, ? or Z: a lone sign before the number is taken for it, and marked. */
export function money(s: string): { v: number; to: number; fixed: boolean } | undefined {
  const m = s.match(
    /^(?:(₹|rs\.?|inr)|([^\w\s]|[2?%zZ<&FX](?= )))?[ .:]*([\dOlISBZ][\dOlISBZ,]*)(\.[\dO]{1,2})?(?![%:]|[-/]\d|\.?\w|,\w{3}(?!\w)| ?(?:rooms?|nights?|guests?|adults?|persons?|child|beds?)\b)/i,
  )
  const d = m && digitsOf((m[3] as string).replace(/,/g, ''))
  if (!m || !d || d.d.length > 6) return
  return { v: Number(d.d + (m[4] ?? '').replace(/O/gi, '0')), to: m[0].length, fixed: d.fixed || Boolean(m[2]) || /O/i.test(m[4] ?? '') }
}
export function moneyAt(p: Page, label: RegExp, deep = 1): Field<number> | undefined {
  for (const o of spots(p, label, deep)) {
    const m = money(o.s)
    if (m && m.v > 0) return { value: m.v, sure: !m.fixed && clear(p.rows[o.row], o.from, o.from + m.to) }
    // The price stands there and could not be read. Then the number below it is another one.
    if (o.beside && /^(?:₹|rs\b|inr\b)/i.test(o.s)) return
  }
}

/* ---------- tickets ---------- */
type Ticket = NonNullable<Picture['ticket']>
const count = (s: string, re: RegExp) => new Set([...s.matchAll(re)].map((m) => m[0].toLowerCase())).size
const AIR =
  /\bboarding pass\b|\bflight\b|\bindigo\b|\bair india\b|\bakasa\b|\bspicejet\b|\bairlines?\b|\bairport\b|\bgate\b|\b(?:6E|QP|AI|IX|SG) ?-?\d{3,4}\b|\bweb check/gi
const TRAIN =
  /\btrain\b|\btrn\b|\bcls\b|\bfrm\b|\bP\d ?-|\bjourney cum\b|\birctc\b|\brailways?\b|\bcoach\b|\bberth\b|\bchart\b|\bquota\b|\b(?:GN|RL|PQ|RS|TQ)WL\b|\bCNF\b|\bRAC\b|\buts\b|\bunreserved\b|\belectronic reservation\b|\bresv\b|\bexpress\b|\bsleeper class\b|\b[1-3]A\b/gi
const BUS =
  /\bbus\b|\bredbus\b|\babhibus\b|\btravels\b|\bboarding point\b|\bdropping\b|\bvolvo\b|\broadways\b|\bseater\b|\b2 ?\+ ?[12]\b|\bsemi ?sleeper\b|\bstate (?:road )?transport\b|\bboarding stop\b|\bstand\b|\bsumo\b|\bshared? (?:taxi|jeep)\b|\b[A-Z]{1,3}STC\b|\bshiv(?:shahi|neri)\b|\bservice type\b|\b[A-Z]{2,5}RTC\b|\bpick ?up\b/gi
/** What kind of ride, and how much speaks for it. */
export function rideOf(all: string): { mode: Ticket['mode']; n: number } {
  const list = (
    [
      ['flight', AIR],
      ['train', TRAIN],
      ['bus', BUS],
    ] as const
  ).map(([mode, re]) => ({ mode, n: count(all, re) }))
  const best = list.sort((a, b) => b.n - a.n)[0]
  return best?.n ? best : { mode: '', n: 0 }
}
/** The first number of exactly ten digits. Nine or eleven are a misread number, and that is none. */
function ten(s: string): { v: string; to: number; fixed: boolean } | undefined {
  const parts = [...(s.split(GAP)[0] as string).matchAll(/[^\s,:;/]+/g)].slice(0, 5)
  for (let i = 0; i < Math.min(2, parts.length); i++) {
    let d = ''
    let fixed = false
    for (const [j, w] of parts.slice(i).entries()) {
      const x = digitsOf(w[0].replace(/[-.()#*]/g, ''))
      if (!x) break
      d += x.d
      fixed ||= x.fixed || j > 0
      if (d.length === 10 && d[0] !== '0') return { v: d, to: w.index + w[0].length, fixed }
    }
  }
}
const BERTHS: Record<string, string> = { lower: 'LB', middle: 'MB', upper: 'UB', 'side lower': 'SL', 'side upper': 'SU', window: 'WS' }
const BY_EIGHT = ['SU', 'LB', 'MB', 'UB', 'LB', 'MB', 'UB', 'SL']
const BERTH = '(?:[\\s/,-]{1,3}(side lower|side upper|lower|middle|upper|window|lb|mb|ub|sl|su|ws)\\b)?'
const COACH = '(?:HA|CC|SE|BE|[SBAHMCDEGL])\\d{1,2}'
/** The name of a train out of what stands beside its number. */
const called = (s: string) => {
  const n = (
    s.split(
      new RegExp(`${GAP}|[(\\d,;:]|(?:^| )(?:class|cls|quota|sl|[123]a|from|frm|to|dt|doj|dep|date|train|name|number)\\b`, 'i'),
    )[0] as string
  ).replace(/^[^A-Za-z]+|[^A-Za-z.]+$/g, '')
  return n.length > 3 ? n : ''
}
type Seen = { s: 'booked' | 'waitlisted' | 'cancelled'; seat?: string; sure: boolean; row: number; old?: boolean }
/** What the rows of the passengers say. The last word of a row is the newest: "WL/12   CNF/S4/25". */
function places(p: Page): Seen[] {
  const out: Seen[] = []
  p.rows.forEach((r, row) => {
    // The small print explains the short words. It says nothing about this booking.
    if (/remote|pooled|road ?-?side|acronym|general wait|will be|if |\bcan be\b|refund/i.test(r.s)) return
    let last: Seen | undefined
    for (const m of r.s.matchAll(
      /\b(?:(CNF|confirmed|confirm)|(RAC)|((?:GN|RL|PQ|RS|RQ|TQ|CK|RE)?W\/?L|waitlist(?:ed)?)|(CAN(?:.?MOD)?|cancelled))\b/gi,
    )) {
      const after = r.s.slice(m.index + m[0].length)
      const seat = after.match(new RegExp(`^[\\s/:,-]*(${COACH}|[58]\\d{1,2}(?=/))[\\s/:,-]+(\\d{1,3})${BERTH}`, 'i'))
      const sure = clear(r, m.index, m.index + m[0].length + (seat?.[0].length ?? 2))
      if (m[3] && !/^[\s/#:,-]*\d/.test(after) && !/status/i.test(r.s) && !/\bstatus\b/i.test(p.rows[row - 1]?.s ?? '')) continue
      if (m[4] && !/status|pnr|^\W*\d\W/i.test(r.s) && m[0] !== m[0].toUpperCase()) continue
      last = { s: m[4] ? 'cancelled' : m[3] ? 'waitlisted' : 'booked', sure, row }
      const rac = m[2] && !seat ? after.match(/^[\s/:,-]*(\d{1,3})\b/)?.[1] : ''
      if (rac) last.seat = `RAC ${rac}`
      if (seat && !m[3] && !m[4]) Object.assign(last, seatIn(seat, sure))
    }
    if (!last || (last.s === 'booked' && !last.seat)) {
      const m = r.s.match(
        new RegExp(
          `(?:\\bcoach ?(?:no)?[ .:-]*)?(?<![A-Z\\d])(${COACH})[ ,/-]{1,3}(?:(?:seat|berth)(?:/berth)? ?(?:no)?[ .:-]*)?(\\d{1,3})(?![\\d:/.])${BERTH}`,
          'i',
        ),
      )
      if (m && !/(?<!\bP\d{1,2})[₹:]\s*$/.test(r.s.slice(0, m.index)) && Number(m[2]) > 0 && Number(m[2]) < 100)
        last = { s: 'booked', row, ...seatIn(m, clear(r, m.index as number, (m.index as number) + m[0].length)) }
    }
    // "Booking status" is how it was on the day of booking. "Current status" is how it is.
    const head = `${p.rows[row - 1]?.s ?? ''} ${r.s}`
    if (last) out.push({ ...last, old: /booking status/i.test(head) && !/current/i.test(head) })
  })
  return out.some((x) => !x.old) ? out.filter((x) => !x.old) : out
}
function seatIn(m: RegExpMatchArray, clean: boolean): { seat: string; sure: boolean } {
  const raw = (m[1] as string).toUpperCase()
  const coach = raw.replace(/^5/, 'S').replace(/^8/, 'B')
  const b = m[3]?.toLowerCase()
  const berth = b ? (BERTHS[b] ?? b.toUpperCase()) : ''
  const n = Number(m[2])
  // In coaches S and B every eighth berth is alike, so a misread number gives itself away.
  const fits = !berth || !/^[SB]\d/.test(coach) || BY_EIGHT[n % 8] === berth
  return { seat: `${coach} ${n}${berth ? ` ${berth}` : ''}`, sure: clean && fits && coach === raw }
}
const CANCELLED =
  /\b(?:ticket|booking|status|pnr|reservation)\b(?:[ .:#-]*(?:status|no|number|id|is|has been|was|stands|\d{6,}|[•\d]+))*[ :.-]*\bcancell?ed\b|^\W*(?:e-?)?(?:ticket )?cancell?ed(?: ticket)?\W*$/i
/** O and 0, I and 1 cannot be told apart in a mixed code. "NH7204" is letters first and digits after, so there it is clear. */
export const plainCode = (v: string) => !/[A-Z]/.test(v) || !/[O0I1]/.test(v) || /^[A-HJ-NP-Z]+[2-9]\d*$/.test(v)
const SELLER = /redbus|abhibus|paytm|makemytrip|goibibo|confirmtkt|ixigo|easemytrip|customer|thank|wish|helpline|terms|policy/i

/** "DEL 06:20 - PNQ 08:30": two airports on one line, and the hour beside each. Only if the whole page speaks of one flight. */
export function flightOf(p: Page): { from: string; to: string; dep?: string; arr?: string; sure: boolean } | undefined {
  if (!/(?<!\w)(?:6E|AI|IX|QP|SG|9I|S5|S9) ?-? ?\d{3,4}(?![\w:])/.test(p.all)) return
  const T = '(?:,? ?\\(?(\\d\\d:\\d\\d)(?: ?hrs?)?\\)?)?'
  const re = new RegExp(`(?<!\\w)([A-Z]{3})${T} ?(?:-|–|—|→|>|to) ?([A-Z]{3})(?!\\w)${T}`, 'g')
  const all = p.rows.flatMap((r) =>
    [...r.s.matchAll(re)].flatMap((m) => {
      const [from, to] = [AIRPORTS.get(m[1] as string), AIRPORTS.get(m[3] as string)]
      if (!from || !to || from === to) return []
      const both = m[2] && m[4] ? { dep: m[2], arr: m[4] } : {}
      return [{ from, to, ...both, sure: clear(r, m.index, m.index + m[0].length) }]
    }),
  )
  const [one] = all
  return one && all.every((x) => x.from === one.from && x.to === one.to) ? one : undefined
}
export function ticketOf(p: Page): Ticket {
  const { mode } = rideOf(p.all)
  const t: Ticket = { mode }
  const at = (o: Spot, len: number) => clear(p.rows[o.row], o.from, o.from + len)
  const air = mode === 'flight'

  /* The number of the ticket. */
  const pnr = spots(p, /\bpnr\b(?: ?(?:no|number|status))?(?: ?[/&] ?(?:booking|ticket|reference)[ a-z]*)?/)
  if (mode === 'train') {
    const all = pnr.flatMap((o) => {
      const v = ten(o.s)
      return v ? [{ value: v.v, sure: !v.fixed && at(o, v.to) }] : []
    })
    const lone = [...p.all.matchAll(/(?<![\d•+-])[1-5]\d{9}(?!\d)/g)].map((m) => ({ value: m[0], sure: false }))
    const one = all.find((x) => x.sure) ?? all[0] ?? (pnr.length || lone.length !== 1 ? undefined : lone[0])
    if (one) t.pnr = { value: one.value, sure: one.sure && all.every((x) => x.value === one.value) }
  } else {
    const code = (o: Spot) => {
      const v = o.s.match(air ? /^[A-Z0-9]{6}(?![\w-])/ : /^[A-Z0-9][A-Z0-9/-]{4,23}(?!\w)/)?.[0].replace(/\/.*$/, '')
      if (!v || (air ? !/[A-Z]/.test(v) || LABELISH.test(v) || WORDS.has(v.toLowerCase()) : !/\d{3}/.test(v)) || days(v, p.today).length)
        return
      // Nine to eleven digits can be the PNR of a train with one lost. Then it is certain only if nothing here looks like a train.
      const d = v.replace(/-/g, '')
      const rail = !air && /^\d{9,11}$/.test(d) && (mode !== 'bus' || count(p.all, TRAIN) > 0)
      if (rail && d.length !== 10) return
      return { value: rail ? d : v, sure: !rail && mode !== '' && at(o, v.length) && plainCode(v) }
    }
    const one =
      first(pnr, code) ??
      first(
        spots(p, /\b(?:booking (?:ref(?:erence)?|id|no|code)|ticket (?:no|number|id)|reservation (?:code|no)|tin)\b(?: ?(?:no|number))?/),
        code,
      )
    if (one) t.pnr = one
  }

  /* The ride itself. */
  if (mode === 'train') {
    const list = p.rows.flatMap((r, row) => {
      const got: { no: string; name: string; rank: number; from: number; to: number; row: number; fixed: boolean }[] = []
      const put = (no: string, name: string, rank: number, from: number, len: number) => {
        const d = digitsOf(no)
        if (d?.d.length === 5) got.push({ no: d.d, name: called(name), rank, from, to: from + len, row, fixed: d.fixed })
      }
      for (const m of r.s.matchAll(
        new RegExp(
          `\\b(?:train|trn)\\b[ .]*(?:no|number|#)?[ .]*(?:(?:[&/] ?)?name)?[\\s:.#-]*(${D}{5})(?!\\w)[ /|-]*([A-Za-z][^\\n]*)?`,
          'gi',
        ),
      ))
        put(m[1] as string, m[2] ?? '', 3, m.index, m[0].length - (m[2]?.length ?? 0))
      for (const m of r.s.matchAll(/(?<![\w.•-])(\d{5})(?![\w.])[ /|–-]*([A-Za-z][A-Za-z .&-]{3,})/g))
        if (RIDE.test(m[2] as string)) put(m[1] as string, m[2] as string, 2, m.index, 5)
      for (const m of r.s.matchAll(/([A-Za-z][A-Za-z .&-]{3,}?) ?[([-] ?(\d{5}) ?[)\]]?(?!\d)/g))
        put(m[2] as string, m[1] as string, RIDE.test(m[1] as string) ? 2 : 1, m.index, m[0].length)
      return got
    })
    for (const o of spots(p, /\b(?:train|trn)\b ?(?:no|number|#)?\.?(?: ?[&/]? ?(?:train )?name)?/)) {
      const m = o.s.match(new RegExp(`^(${D}{5})(?!\\w)[ /|–-]*([A-Za-z][A-Za-z .&-]*)?`))
      const d = m && digitsOf(m[1] as string)
      if (m && d?.d.length === 5)
        list.push({ no: d.d, name: called(m[2] ?? ''), rank: 3, from: o.from, to: o.from + 5, row: o.row, fixed: d.fixed })
    }
    const best = list.sort((a, b) => b.rank - a.rank || Number(a.fixed) - Number(b.fixed))[0]
    if (best) {
      t.number = {
        value: best.no,
        sure: !best.fixed && clear(p.rows[best.row], best.from, best.to) && list.every((x) => x.no === best.no || x.rank < best.rank),
      }
      const name = best.name || list.find((x) => x.no === best.no && x.name)?.name
      // A counter ticket prints the name in another corner.
      const alone = name
        ? undefined
        : p.rows
            .flatMap((r) => r.cells.map((c) => r.s.slice(c.from, c.to)))
            .find((x) => /^[A-Za-z .-]{4,24} (?:exp(?:ress)?|mail|sf)\.?$/i.test(x))
      if (alone) t.name = { value: nice(alone), sure: false }
      if (name) t.name = { value: nice(name), sure: clear(p.rows[best.row], best.from, best.to + name.length) }
    }
  } else if (air) {
    p.rows.forEach((r) => {
      const m = r.s.match(/(?<![\w])(6E|AI|IX|QP|SG|9I|S5|S9|GE|6F|bE|A1|Al|0P|OP) ?-? ?(\d{3,4})(?![\w:])/)
      if (!m || t.number) return
      const fixed = { GE: '6E', '6F': '6E', bE: '6E', A1: 'AI', Al: 'AI', '0P': 'QP', OP: 'QP' }[m[1] as string]
      const line = AIRLINES.get(fixed ?? (m[1] as string))
      // "GE 2134" is a flight of IndiGo only if IndiGo stands on the page.
      if (fixed && !new RegExp(line?.split(' ')[0] ?? '-', 'i').test(p.all)) return
      const sure = !fixed && clear(r, m.index as number, (m.index as number) + m[0].length)
      t.number = { value: `${fixed ?? m[1]}${m[2]}`, sure }
      if (line && new RegExp(line.replace(' ', ' ?'), 'i').test(p.all)) t.name = { value: line, sure }
    })
  } else if (mode === 'bus') {
    const who = (s: string) =>
      (s.split(GAP)[0] as string)
        .split(/ [-|,(] ?|[,(|:]/)[0]
        ?.replace(/^.*\b(?:from|by|with) /i, '')
        .trim() ?? ''
    const said = first(
      spots(
        p,
        /\b(?:(?:bus )?operator(?: name)?(?! ?(?:pnr|contact|phone|no|ref|id)\b)|travels name|service provider|operated by|bus partner|travels ?(?=:))/,
      ),
      (o) => {
        const v = who(o.s)
        return v.replace(/[^A-Za-z]/g, '').length > 2 &&
          !SELLER.test(v) &&
          !/^(?:pnr|amount|amout|boarding|seat|service|date|contact)\b/i.test(v) &&
          !/:/.test(o.s.slice(0, v.length + 2))
          ? { value: nice(v), sure: at(o, v.length) }
          : undefined
      },
    )
    if (said) t.number = said
    else
      for (const r of p.rows) {
        for (const c of r.cells) {
          const s = r.s.slice(c.from, c.to)
          const m =
            s.match(STATE_BUS)?.[0] ??
            (/\b(?:travels|tours|transports?|roadways|bus service|lines)\b/i.test(s) && !SELLER.test(s) && s.split(' ').length < 7
              ? who(s)
              : '')
          if (m && !t.number) t.number = { value: nice(m), sure: clear(r, c.from, c.to) }
        }
      }
  }

  /* From where, to where, and where to get on. */
  Object.assign(t, ends(p, air))
  if (!air) {
    const on = first(
      spots(
        p,
        /\b(?:board(?:ing)?\b ?(?:point|pt|place|station|stn|stop|at|from|location)?(?: ?(?:details|address|name))?|pick ?-?up\b ?(?:point|place|location|stop)?(?: ?(?:details|address))?)(?! ?(?:time|date|pass))/,
      ),
      (o) => {
        if (mode === 'train') {
          const v = place(o.s, p)
          return v?.known ? { value: v.v, sure: !v.fixed && at(o, v.v.length) } : undefined
        }
        const v = (
          (o.s.split(GAP)[0] as string).split(
            /(?<!\d)\d{1,2}[:.]\d\d|\b(?:time|date|dropping|drop|seat|contact|ph|phone|mob|mobile)\b|\+?\d{9,}|[;|]/i,
          )[0] as string
        )
          .replace(/[\s,:(@–-]+$/, '')
          .replace(/^[\s:.@-]+/, '')
        return v.replace(/[^\p{L}]/gu, '').length > 2 &&
          v.length < 90 &&
          !/^(?:time|date|point|details|address|landmark|name|location|and|&|pass)\b/i.test(v) &&
          !(v.length < 9 && ['details', 'point', 'address'].some((w) => steps(v.toLowerCase(), w, 2) <= 2))
          ? { value: nice(v), sure: at(o, v.length) }
          : undefined
      },
    )
    if (on && (mode === 'bus' || plain(on.value) !== plain(t.from?.value ?? ''))) t.board = on
  }

  if (mode === 'train' && !t.from && t.board) {
    t.from = t.board
    delete t.board
  }

  /* When. */
  when(p, t)

  /* The seat, and if there is one. */
  const list = mode === 'train' ? places(p) : []
  const seats = [...new Set(list.flatMap((x) => (x.seat ? [x.seat] : [])))]
  // Two people and only one seat: one of the rows could not be read.
  const people = p.rows.filter((r) => /(?<![\d:/])\d{1,3} +(?:M|F|male|female)\b/i.test(r.s)).length
  if (!seats.length && people < 2 && mode === 'train' && !list.some((x) => x.s !== 'booked')) {
    // In columns, with a bar between them, or the seat first: each one under its own label.
    const coach = first(spots(p, /\bcoach\b(?: ?(?:no|number))?/), (o) =>
      o.s.match(new RegExp(`^${COACH}(?![\\w/])`, 'i'))?.[0].toUpperCase(),
    )
    const n = first(
      spots(p, /(?<!\bof )\b(?:seat|berth)\b(?: ?\/ ?berth)?(?: ?(?:no|number))?/),
      (o) => o.s.match(/^[1-9]\d?(?![\d:/.])(?! ?(?:km|rs|hrs?|min)\b)/i)?.[0],
    )
    if (coach && n) t.seat = { value: `${coach} ${n}`, sure: false }
  }
  if (seats.length) t.seat = { value: seats.join(', '), sure: list.every((x) => x.sure) && people <= seats.length }
  else if (mode !== 'train') {
    const seat = first(spots(p, /(?<!\bof )\bseats?\b(?: ?(?:nos?|numbers?))?(?:\(s\))?/), (o) => {
      const v = o.s.match(
        air
          ? /^([\dIlO]{1,2}) ?([A-K])\b(?! ?\d)/
          : /^[A-Z]{0,2} ?\d{1,2} ?[A-Z]{0,2}(?: ?[,&] ?[A-Z]{0,2}\d{1,2}[A-Z]{0,2})*(?![\w:+/]|\.\d| ?(?:seat|[+]))/,
      )?.[0]
      const n = v && air ? digitsOf(v.slice(0, -1).trim()) : null
      if (!v || (air && !n) || days(o.s.slice(0, 14), p.today)[0]?.from === 0) return
      return { value: n ? `${Number(n.d)}${v.slice(-1)}` : v.replace(/ /g, '').replace(/,/g, ', '), sure: !n?.fixed && at(o, v.length) }
    })
    if (seat) t.seat = seat
  }
  const gone = p.rows.findIndex(
    (r) =>
      r.cells.some((c) => CANCELLED.test(r.s.slice(c.from, c.to))) &&
      !/\b(?:if|in case|can|cannot|could|not|may|when|after|before|unless|once|until|must|partially)\b/i.test(r.s),
  )
  const wait = list.find((x) => x.s === 'waitlisted')
  // A waiting list that was not reached is dead: the ticket is gone, and the money comes back.
  const all = p.all.replace(/\s+/g, ' ')
  const dropped =
    /\b(?:has|have|is|was|been|stands?) (?:been )?(?:automatically )?dropped\b|\bnot (?:permitted|allowed) to board\b|\bdropped (?:from|due)/i.test(
      all,
    ) && !/\b(?:if|in case|will be) [^.]{0,60}\bdropped\b/i.test(all)
  const dead = p.rows.findIndex((r) => /\bdropped\b|\bto board\b|\bpermitted\b/i.test(r.s))
  // The paper that says what came back. Whatever its table seems to say, nobody gets on a train with it.
  const over = p.rows.findIndex(
    (r) =>
      /\bcancell?ation (?:details|slip|id|confirm\w*|success\w*|receipt)\b|\brefund amount\b|\bcash deducted\b/i.test(r.s) &&
      !/\bif\b|policy|terms/i.test(r.s),
  )
  if (dropped) t.status = { value: 'cancelled', sure: clear(p.rows[dead], 0, 999) }
  else if (gone >= 0) t.status = { value: 'cancelled', sure: clear(p.rows[gone], 0, 999) }
  // Of several people perhaps only one cancelled.
  else if (over >= 0) t.status = { value: 'cancelled', sure: clear(p.rows[over], 0, 999) && people < 2 }
  else if (list.length) {
    // Two passengers, two answers: the worse one counts, and it is marked as not certain.
    const s = wait ?? (list[0] as Seen)
    t.status = { value: s.s, sure: s.sure && list.every((x) => x.s === s.s) }
  } else if (t.seat || /\b(?:booking|ticket|reservation|status)\b[^.\n]{0,24}\bconfirmed\b|^\W*confirmed\W*$/im.test(p.all))
    t.status = { value: 'booked', sure: t.seat?.sure ?? true }

  if (t.status?.value === 'cancelled') delete t.seat

  const price = moneyAt(
    p,
    /\b(?:(?:grand |net )?total (?:fare|amount|price|paid|cost)|total|net (?:amount|fare)|amount paid|paid amount)\b(?: ?\([^)]*\))?(?: ?(?:paid|payable))?/,
  )
  // What comes back, and what was kept, is not what the ride costs.
  const part = price
    ? undefined
    : moneyAt(
        p,
        /(?<!\b(?:refund|refunded|deducted|deduction|cancellation|collected) ?)\b(?:ticket |base )?(?:fare|price|amount)\b(?! ?(?:refund\w*|deducted|collected))(?: ?\([^)]*\))?/,
      )
  const marked = [...p.all.replace(/.*refund.*/gi, '').matchAll(/(?:₹|\brs\.?) ?\d[\d,]*(?:\.\d\d)?(?!\d)/gi)]
  const fly = air ? flightOf(p) : undefined
  if (fly) {
    const { sure } = fly
    if (!t.from?.sure) t.from = { value: fly.from, sure }
    if (!t.to?.sure) t.to = { value: fly.to, sure }
    if (fly.dep && !t.dep?.sure) t.dep = { value: fly.dep, sure }
    if (fly.arr && !t.arr?.sure) t.arr = { value: fly.arr, sure }
  }
  // Two flights on one paper: I read the first, and he has to say which one it is.
  const flights = air ? [...p.all.matchAll(/(?<!\w)(6E|AI|IX|QP|SG|9I|S5|S9) ?-? ?(\d{3,4})(?![\w:])/g)].map((m) => `${m[1]}${m[2]}`) : []
  if (new Set(flights).size > 1) {
    for (const f of [t.number, t.from, t.to, t.date, t.dep, t.arr]) if (f) f.sure = false
    const mine = t.number?.value.replace(/\W/g, '')
    t.also = {
      numbers: [...new Set(flights)].filter((n) => n !== mine),
      days: [...new Set(p.rows.flatMap((r) => days(r.s, p.today).flatMap((d) => d.v || [])))],
    }
  }
  if (t.status?.value === 'cancelled') return t
  if (price) t.price = price
  // Only a part of it, if a total stands there and could not be read.
  else if (part) t.price = { ...part, sure: part.sure && !/\btotal\b/i.test(p.all) }
  else if (marked.length === 1 && marked[0]) t.price = { value: money(marked[0][0])?.v ?? 0, sure: false }
  return t
}

/** The day and the hours. Nothing here may be wrong: what contradicts itself is left out. */
function when(p: Page, t: Ticket) {
  const all = p.rows.flatMap((r, row) =>
    days(r.s, p.today).map((d) => ({ ...d, row, role: roleOf(p, row, d.from, d.to), sure: d.sure && clear(r, d.from, d.to) })),
  )
  const rank = (r: string) => (/^(?:dep|go|board)$/.test(r) ? 3 : r === 'date' ? 2 : r === '' ? 1 : r === 'start' ? 0.5 : 0)
  const good = all.filter((d) => d.v && rank(d.role))
  const top = Math.max(0, ...good.map((d) => rank(d.role)))
  const worst = Math.max(0, ...all.filter((d) => !d.v).map((d) => rank(d.role)))
  const best = good.filter((d) => rank(d.role) === top)
  const values = [...new Set(best.map((d) => d.v))]
  let end = all.find((d) => d.v && d.role === 'arr')?.v
  let day = best[0]
  if (values.length > 1) {
    const [a = '', b = ''] = values
    const gap = daysBetween(a, b)
    if (top === 1) {
      // Two bare dates are the day of leaving and the day of arriving, if they are neighbours.
      if (values.length === 2 && gap > 0 && gap < 4 && best.length === 2) end ??= b
      else day = undefined
    } else {
      // After midnight the train has an older date at its first station. The day of boarding is the one that counts.
      const dep = best.filter((d) => d.role !== 'go')
      const one = dep[0] && dep.every((d) => d.v === dep[0]?.v) && Math.abs(gap) < 3 ? dep[0] : undefined
      day = one ?? (best[0] && { ...best[0], sure: false })
    }
  }
  if (day && worst > top) day = undefined
  // The words around it are in letters nobody here can read, and it is the only day on the page. He sees it with "Look at this".
  const only = all.length === 1 && all[0]?.role === 'odd' && all[0].v && all[0].v >= p.today ? all[0] : undefined
  if (!day && only) day = { ...only, sure: false }
  const booked = all.filter((d) => d.v && d.role === 'book').map((d) => d.v)
  if (day && booked.some((b) => b > (day?.v ?? ''))) day = undefined
  // A day without a clear label counts only if no other day is on the page, not even one that could not be read.
  const rest = p.rows
    .map((r) =>
      days(r.s, p.today).reduceRight(
        (s, d) => `${s.slice(0, d.from).replace(/(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*[ .,()|-]*$/i, '')}¤${s.slice(d.to)}`,
        r.s,
      ),
    )
    .join('\n')
  const torn =
    /\b(?:sun|mon|tue|wed|thu|fri|sat)(?:[a-z]*day)?\b|\b20\d\d\b|\d[ -]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|[-/]\w{1,3}[-/]\d\d|\b\d{1,2} (?!hrs?|km|[ap]m|min|st|nd|rd|th|ac|[lmu]b|s[lu]|pax|seat)[a-z]{2,3}\b|\bdate\b(?! ?of birth).{0,3}[:*](?!\s*¤)/i.test(
      rest,
    )
  const lonely =
    top > 2 || (!torn && !p.marks.flat().some((m) => m.role === 'go' && m.dated && !best.some((d) => p.marks[d.row]?.includes(m))))
  if (day)
    t.date = { value: day.v, sure: day.sure && lonely && top > 0.5 && worst < top && !(end && (end < day.v || end > addDays(day.v, 4))) }

  const clock = p.rows.flatMap((r, row) =>
    hours(r.s, /\btime\b|\bdep|\barr/i.test(r.s) && !/₹|\brs\b|fare/i.test(r.s)).map((h) => ({
      ...h,
      row,
      role: roleOf(p, row, h.from, h.to),
      sure: h.sure && clear(r, h.from, h.to),
    })),
  )
  const same = alike(clock.filter((h) => h.role !== 'book' && h.role !== 'skip'))
  for (const h of clock) h.sure &&= same(h)
  const pick = (...roles: string[]) => {
    for (const role of roles) {
      const l = clock.filter((h) => h.role === role)
      if (l[0]) return { value: l[0].v, sure: l[0].sure && l.every((h) => h.v === l[0]?.v) }
    }
  }
  let dep = pick('dep', 'go', 'start')
  let arr = pick('arr')
  const board = pick('board')
  // A bus stops at ten corners. The hour at the boarding point of this ticket counts, not the hour at the first stop.
  if (t.mode === 'bus' && board) dep = { value: board.value, sure: board.sure && (!dep || dep.value === board.value) }
  if (t.mode === 'train') dep ??= board
  const free = clock.filter((h) => h.role === '' || h.role === 'date')
  if (!dep && free.length) {
    const pair = free.length === 2 && !arr ? free : p.rows.map((_, i) => free.filter((h) => h.row === i)).find((l) => l.length === 2)
    const [a, b] = pair ?? []
    if (a && b && a.v !== b.v && !arr) {
      dep = { value: a.v, sure: a.sure && a.row === b.row }
      arr = { value: b.v, sure: b.sure && a.row === b.row }
    } else if (free.length === 1 && free[0]) dep = { value: free[0].v, sure: free[0].sure && free[0].role === 'date' }
  }
  if (!dep && !arr && clock.length === 1 && clock[0]?.role === 'odd') dep = { value: clock[0].v, sure: false }
  const mins = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3))
  if (dep && arr) {
    // The form often says how long it takes. If that does not fit, one of the hours was misread.
    const long = p.all.match(/(?<![\d:])(\d{1,2}) ?h(?:rs?|ours?)?\b[ ,.]*(?:(\d{1,2}) ?m)/i)
    if (long && (mins(dep.value) + Number(long[1]) * 60 + Number(long[2]) - mins(arr.value)) % 1440) {
      dep = { ...dep, sure: false }
      arr = { ...arr, sure: false }
    }
    if (arr.value === dep.value || (end && end === day?.v && mins(arr.value) < mins(dep.value))) arr = undefined
  }
  if (dep) t.dep = dep
  if (arr) t.arr = arr
  if (arr && day && end && end >= day.v && end <= addDays(day.v, 4)) t.arrDate = { value: end, sure: arr.sure && Boolean(t.date?.sure) }
  // A ticket without a seat is good for any train of the next hours. The hour on it is when it was bought.
  if (/\buts\b|\bunreserved\b|journey ticket/i.test(p.all) || (t.mode === 'train' && !t.pnr && !t.number))
    for (const f of [t.date, t.dep]) if (f) f.sure = false
  if (/\buts\b|\bunreserved\b|journey ticket/i.test(p.all) && !clock.some((h) => h.role === 'dep')) {
    delete t.dep
    delete t.arr
    delete t.arrDate
  }
}
