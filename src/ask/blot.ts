import { spelled } from '../../api/_hide.js'
import type { Box, Line } from './types'

/**
 * Finds what nobody else may see on a picture: ticket numbers, Aadhaar, phones, cards, mail, names.
 * One box too many costs nothing. One too few can cost a lot, so every doubt ends in a box.
 */
/** `doubt`: a word that was only guessed, whatever it is. */
export type What = 'pnr' | 'aadhaar' | 'phone' | 'card' | 'mail' | 'upi' | 'name' | 'code' | 'doubt'
export interface Secret {
  box: { x: number; y: number; w: number; h: number }
  what: What
}
interface Span {
  from: number
  to: number
  what: What
  /** How many of the last letters may stay. Only a ticket number keeps any, so that one can tell which ticket it is. */
  keep?: number
}

/* ---------- letters a camera takes for digits ---------- */
const AS_DIGIT: Record<string, string> = { O: '0', o: '0', Q: '0', D: '0', I: '1', l: '1', '|': '1', '!': '1', i: '1', Z: '2', z: '2' }
Object.assign(AS_DIGIT, { S: '5', s: '5', G: '6', b: '6', B: '8', g: '9', q: '9' })
/** "98l2" is 9812, if at least half of it are real digits. Anything else is no number. */
export function digitsOf(s: string): { d: string; fixed: boolean } | null {
  let d = ''
  let real = 0
  for (const ch of s) {
    if (/\d/.test(ch)) {
      d += ch
      real++
    } else if (AS_DIGIT[ch]) d += AS_DIGIT[ch]
    else return null
  }
  return d && real * 2 >= d.length ? { d, fixed: real < d.length } : null
}
/** The digits of ten scripts become the ones we calculate with. */
export const latinDigits = (s: string) =>
  s.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯꯰-꯹᱐-᱙]/g, (c) => {
    const n = c.charCodeAt(0)
    return String(n >= 0xabf0 ? n - 0xabf0 : n >= 0x1c50 ? n - 0x1c50 : (n & 0x7f) - 0x66)
  })

/* ---------- the page as a person sees it ---------- */
export interface Word extends Box {
  /** Which line it came from, and where it stands in the text of that line. */
  line: number
  at: number
  /** A letter of it was put right, so nothing in it is certain. */
  fixed?: boolean
}
/** One line across the whole picture, however the reading programme cut it up. Three spaces stand where a column ends. */
export interface Row {
  s: string
  words: (Word & { from: number; to: number })[]
  cells: { from: number; to: number; x: number; x2: number }[]
  y: number
  h: number
}
export const GAP = '   '
/** The words of a line with their place in it. A line that came without words is one word. */
export function wordsIn(l: Line, line: number): { s: string; words: Word[] } {
  const from = l.words.filter((w) => w.text.trim())
  const list: Box[] = from.length ? from : l.text.trim() ? [{ text: l.text.trim(), ...l.box, sure: l.sure }] : []
  let s = ''
  const words = list.map((w) => {
    const text = w.text.trim()
    const at = s ? s.length + 1 : 0
    s = s ? `${s} ${text}` : text
    return { ...w, text, line, at }
  })
  return { s, words }
}
/**
 * A picture taken with the phone on its side. The words are read, but their boxes stand upright one under the other.
 * Here the page is turned, so that left is left. Only for thinking: the black bars go where the words really are.
 */
export function upright(lines: Line[]): Line[] {
  const long = lines.flatMap((l) => l.words).filter((w) => w.text.length > 3 && w.sure > 40)
  const tall = long.filter((w) => w.h > 1.3 * w.w).length
  let way = 0
  for (const l of lines) {
    const [a, z] = [l.words[0], l.words.at(-1)]
    if (a && z && a !== z) way += tall * 2 > long.length ? Math.sign(z.y - a.y) : Math.sign(z.x - a.x)
  }
  const side = long.length > 3 && tall > long.length * 0.6
  if (!way || (!side && way > 0)) return lines
  if (!side && -way < lines.length * 0.5) return lines
  const right = Math.max(...lines.map((l) => l.box.x + l.box.w))
  const low = Math.max(...lines.map((l) => l.box.y + l.box.h))
  const turn = <T extends { x: number; y: number; w: number; h: number }>(b: T): T => {
    if (!side) return { ...b, x: right - b.x - b.w, y: low - b.y - b.h }
    return { ...b, x: way > 0 ? b.y : low - b.y - b.h, y: way > 0 ? right - b.x - b.w : b.x, w: b.h, h: b.w }
  }
  return lines.map((l) => ({ ...l, box: turn(l.box), words: l.words.map(turn) }))
}
/** How much the page leans: how far a line falls on its way to the right. The phone is never held quite straight. */
export function lean(list: Word[][]): number {
  const all = list
    .flatMap((w) => {
      const [a, z] = [w[0] as Word, w.at(-1) as Word]
      const wide = z.x + z.w / 2 - a.x - a.w / 2
      return w.length > 2 && wide > 8 * a.h ? [{ k: (z.y + z.h / 2 - a.y - a.h / 2) / wide, wide }] : []
    })
    .sort((a, b) => a.k - b.k)
  let half = all.reduce((n, o) => n + o.wide, 0) / 2
  for (const o of all) {
    half -= o.wide
    if (half <= 0) return Math.abs(o.k) > 0.004 && Math.abs(o.k) < 0.35 ? o.k : 0
  }
  return 0
}
/** Columns come as blocks of their own. Here they are put side by side again, by their height on the picture. */
export function rowsOf(lines: Line[], fix: (w: Word) => Word = (w) => w): Row[] {
  const raw: { words: Word[]; y: number; h: number }[] = []
  const seen = lines.map((l, i) => wordsIn(l, i).words).filter((w) => w.length)
  const k = lean(seen)
  const list = k ? seen.map((l) => l.map((w) => ({ ...w, x: w.x + k * w.y, y: w.y - k * w.x }))) : seen
  const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] as number
  const flat = list
    .map((words) => ({ words, y: mid(words.map((w) => w.y + w.h / 2)), h: Math.max(1, mid(words.map((w) => w.h))) }))
    .sort((a, b) => a.y - b.y)
  for (const l of flat) {
    const home = raw.findLast(
      (r) =>
        Math.abs(r.y - l.y) < 0.55 * Math.min(r.h, l.h) &&
        // Two words in one place are two lines of a slanting page.
        !r.words.some((a) => l.words.some((b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 * Math.min(a.w, b.w))),
    )
    if (home) home.words.push(...l.words)
    else raw.push({ words: [...l.words], y: l.y, h: l.h })
  }
  return raw
    .sort((a, b) => a.y - b.y)
    .map(({ words, y, h }) => {
      words.sort((a, b) => a.x - b.x)
      const row: Row = { s: '', words: [], cells: [], y, h }
      let end = 0
      for (const w0 of words) {
        const w = fix(w0)
        // "RAJENDRA NAGAR T (RJPB)  VARANASI JN (BSB)": behind the code of a station a smaller gap is enough.
        const coded = /^\(?[A-Z]{2,5}\)$/.test(row.words.at(-1)?.text ?? '') && /^[A-Z]{3}/.test(w.text)
        const wide = !row.s || w.x - end > (coded ? 0.8 : 1.25) * h
        // "Ta" and "mil Nadu": the reading programme cut the page through a word.
        const before = row.words.at(-1)
        const torn = before && before.line !== w.line && w.x - end < 0.15 * h && /[a-z]$/i.test(before.text) && /^[a-z]/.test(w.text)
        if (row.s && !torn) row.s += wide ? GAP : ' '
        const from = row.s.length
        row.s += w.text
        row.words.push({ ...w, from, to: row.s.length })
        end = Math.max(end, w.x + w.w)
        const last = row.cells.at(-1)
        if (wide || !last) row.cells.push({ from, to: row.s.length, x: w.x, x2: w.x + w.w })
        else Object.assign(last, { to: row.s.length, x2: Math.max(last.x2, w.x + w.w) })
      }
      return row
    })
}

/* ---------- one line ---------- */
/** Dates, hours, prices and places on the map. They are long rows of digits too, and no secret. */
const OPEN =
  /\b\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}\b|\b\d{1,2}[ -]?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ ,.'’-]*(?:\d{2,4}\b)?|\b\d{1,2}\s?[:;]\s?\d\d(?::\d\d)?\b|(?:₹|\brs\.?|\binr)\s?\d[\d,]*(?:\.\d\d)?\b|\b\d[\d,]*(?:\.\d\d)?\s?\/-|\b\d{1,6}\.\d\d\b(?!\.\d)|\b\d{1,2}\.\d{4,}\b/gi
const LABEL =
  /\b(?:(pnr)(?:\s*(?:no|number|status))?|(?:booking|reservation|confirmation|reference|voucher|itinerary|order|e-?ticket|ticket|tkt|transaction|txn|trans|uts|invoice|bill|customer|member|receipt|passport|licen[cs]e|voter|pan|aadhaa?r|identity|id(?:\s*(?:card|proof))?)\s*(?:id|ref(?:erence)?|no|number|code|card|#)\.?(?:\s*(?:no|number|id))?|booking(?=\s*[:#])|ref|otp|pin(?:\s*code)?|cvv|password|passcode|crn|tin|rrn|utr)\b[\s.:#)=-]*/gi
/** Words of the form itself. They are never a name and never a number. */
export const FORM = new Set(
  'name names age sex gender male female seat berth coach class quota date day time from to train bus flight number no pnr ticket status passenger passengers details booking booked current booked boarding dropping point departure arrival general sleeper express mail super superfast superfast fare total amount mobile phone email contact address station hotel room rooms guest guests adult adults child children confirmed waitlisted cancelled electronic reservation slip normal user journey distance transaction payment id type code service operator travels tours house lower upper middle side window gate terminal zone group sequence nights night check in out the and of for at on is are your you we sir madam all customer list proof card information info count mode primary lead sr adhaar aadhaar start end chart prepared not issue place pay paid price cost via train coach yes ok welcome thank thanks there team user valid only'.split(
    ' ',
  ),
)
const NAME = "(?:[A-Z][A-Za-z.']*)(?: (?:[A-Z][A-Za-z.']*)){0,3}"
const SEX = '(?:male|female|transgender|m|f|t)'
export const isForm = (w: string) => FORM.has(w.toLowerCase().replace(/[^a-z]/g, ''))
/** The part of a row of words that can be a name: it ends where a word of the form begins. */
const nameIn = (s: string) => {
  const out: string[] = []
  for (const w of s.split(' ')) {
    if (isForm(w)) break
    out.push(w)
  }
  const n = out.join(' ')
  return n.replace(/[^A-Za-z]/g, '').length > 1 ? n : ''
}

function find(s: string, sms = /\bpnr\b/i.test(s) && /\b(?:trn|doj|train)\b/i.test(s)): Span[] {
  const out: Span[] = []
  const put = (from: number, to: number, what: What, keep = 0) => {
    if (to > from && !out.some((o) => from < o.to && to > o.from)) out.push({ from, to, what, ...(keep ? { keep } : {}) })
  }
  for (const m of s.matchAll(/[\w.+-]{2,} ?[@©] ?[\w-]{2,}(?: ?[.,] ?(?:com|in|co|org|net|gov|edu|live|me|io)\b|\.[\w-]+)*/gi))
    put(m.index, m.index + m[0].length, /[.,] ?\w+$/.test(m[0]) ? 'mail' : 'upi')

  const open = [...s.matchAll(OPEN)].map((m) => ({ from: m.index, to: m.index + m[0].length }))
  const free = (from: number, to: number) => !open.some((o) => from < o.to && to > o.from)
  const pnrAt = [...s.matchAll(LABEL)].map((m) => ({ pnr: Boolean(m[1]), ref: m[0], from: m.index, to: m.index + m[0].length }))

  // Rows of digits, also when they stand in several words.
  let run: { from: number; to: number; n: number; parts: number[] }[] = []
  const close = () => {
    const first = run[0]
    const last = run.at(-1)
    const n = run.reduce((a, b) => a + b.n, 0)
    const sizes = run.map((r) => r.n)
    // "120 180 240 300" is a list of prices.
    const prices = run.length > 2 && run.every((r) => r.n < 4 && /[05]$/.test(s.slice(r.from, r.to)))
    if (first && last && !prices && (sizes.some((x) => x >= 9) || (n >= 10 && n <= 19))) {
      const before = pnrAt.filter((l) => l.to <= first.from && first.from - l.to < 12).at(-1)
      const ten = n === 10 && before?.pnr
      put(
        first.from,
        last.to,
        ten || (before && !/aadhaa?r|phone/i.test(before.ref))
          ? 'pnr'
          : n === 12 && !/^(?:\+|91)/.test(s.slice(first.from))
            ? 'aadhaar'
            : n < 13
              ? 'phone'
              : 'card',
        ten ? 4 : 0,
      )
    }
    run = []
  }
  for (const m of s.matchAll(/[^\s,:;=/]+/g)) {
    const from = m.index
    const to = from + m[0].length
    const bare = m[0].replace(/[-.()+#*_'"[\]{}]/g, '')
    const d = digitsOf(bare)
    const ok = d && free(from, to) && (bare.length > 1 || /\d/.test(bare))
    const prev = run.at(-1)
    if (!ok || (prev && !/^[ -]{1,2}$/.test(s.slice(prev.to, from)))) close()
    if (!ok) continue
    const one = { from, to, n: d.d.length, parts: [] }
    // A number that is long enough alone is not glued to its neighbours: the train number beside the PNR stays.
    if (one.n >= 9) {
      close()
      run = [one]
      close()
    } else run.push(one)
  }
  close()

  // What stands behind "Booking ID", "Ticket No", "OTP".
  for (const l of pnrAt) {
    const v = s.slice(l.to).match(/^[A-Z0-9][A-Z0-9/@-]{2,}(?![a-z])/i)?.[0]
    if (!v || !free(l.to, l.to + v.length) || isForm(v)) continue
    const big = v === v.toUpperCase()
    if ((/\d/.test(v) && v.length > 3) || (big && l.pnr && v.length > 4 && v.length < 9) || (big && v.length === 6))
      put(
        l.to,
        // "NH720441 8836252": a gap in the middle of one number.
        l.to + v.length + (s.slice(l.to + v.length).match(/^ \d{4,}(?![\d:/.-])/)?.[0].length ?? 0),
        l.pnr ? 'pnr' : /booking|reserv|confirm|ticket/i.test(l.ref) ? 'pnr' : 'code',
        l.pnr ? (v.length > 8 ? 4 : 2) : 0,
      )
  }
  // Codes that are secret whatever stands before them: PAN, passport, booking numbers made of letters and digits, the text of a bar code.
  for (const m of s.matchAll(/(?<![\w•])(?=[A-Z0-9]*[A-Z])(?=(?:[A-Z]*\d){4})[A-Z0-9]{8,}(?!\w)/g))
    if (free(m.index, m.index + m[0].length)) put(m.index, m.index + m[0].length, 'code')
  for (const m of s.matchAll(/\bM\d[A-Z]{2,}\/[A-Z ]{2,}.*$/g)) put(m.index, s.length, 'code')

  // Written out in words, or in a way no form prints it. The server looks with the same eyes.
  for (const p of spelled(s)) {
    const over = out.filter((o) => p.from < o.to && p.to > o.from)
    if (over.some((o) => o.from <= p.from && o.to >= p.to)) continue
    for (const o of over) out.splice(out.indexOf(o), 1)
    out.push({ ...p, from: Math.min(p.from, ...over.map((o) => o.from)), to: Math.max(p.to, ...over.map((o) => o.to)) })
  }

  // Names.
  const name = (at: number, text: string) => {
    const n = nameIn(text)
    if (n) put(at, at + n.length, 'name')
  }
  for (const m of s.matchAll(new RegExp(`\\b(?:mr|mrs|ms|miss|mstr|smt)\\b\\.? *(?=[A-Z])(${NAME})`, 'gi')))
    if (/^[A-Z]/.test(m[1] as string)) name(m.index + m[0].length - (m[1] as string).length, m[1] as string)
  for (const m of s.matchAll(/\b([A-Z]{2,}\s?\/\s?[A-Z]+(?: [A-Z]+)?) ?(?:MR|MRS|MS|MSTR|MISS)\b/g))
    put(m.index, m.index + (m[1] as string).length, 'name')
  for (const m of s.matchAll(
    /(?<!\b(?:hotel|train|station|bus|property|operator|travels?|company|stop|place|shop|bank|branch|service|flight|lodge)\s*)(?<!&\s*|\/\s*)\b(?:(?:passenger|guest|traveller|traveler|customer|lead|primary|contact|full)?\s*(?:name|person)(?: of (?:the )?(?:passenger|guest|traveller))?|passengers?(?:\s*\d{1,2})?|guests?|travell?er|booked by|in favou?r of|dear|hi|hello|s\/o|d\/o|w\/o|c\/o)\b(?: *[:.)*-]+ *| +)/gi,
  )) {
    const at = m.index + m[0].length
    const v = s.slice(at).match(new RegExp(`^${NAME}`))?.[0]
    if (v) name(at, v)
  }
  // A row of the passenger table: number, name, age, sex, in either order.
  for (const re of [
    `^(?:\\W*[PS]?\\d{1,2}[.):\\]]* *)?(${NAME})[ ,|(/-]+(\\d{1,2})(?: ?(?:yrs?|years?|y))?[ ,|)/-]+${SEX}\\b`,
    `^(?:\\W*[PS]?\\d{1,2}[.):\\]]* *)?(${NAME})[ ,|(/-]+${SEX}[ ,|)/-]+(\\d{1,2})\\b`,
  ]) {
    // The sex is looked for in any case, the name only with a capital letter.
    const m = s.match(new RegExp(re.replaceAll(SEX, '(?:[Mm]ale|[Ff]emale|MALE|FEMALE|[Tt]ransgender|[MFT])'), 'd'))
    const [n, a] = [m?.indices?.[1], m?.indices?.[2]]
    if (!m || !n || !a || !nameIn(m[1] as string)) continue
    put(n[0], n[1], 'name')
    put(a[0], a[1], 'name')
  }
  // "1. MEERA DEMO   CNF/S5/41": a passenger without age or sex.
  // "Sender: Meera Demo"
  for (const m of s.matchAll(
    new RegExp(
      `\\b(?:sender|receiver|consign(?:ee|or|er)|nominee|father|mother|husband|emergency contact|booked by|issued to|paid by)(?:'s)?(?: name)?\\s*[:.-]+\\s*(${NAME})`,
      'gi',
    ),
  ))
    if (!isForm((m[1] as string).split(' ')[0] as string))
      put(m.index + m[0].length - (m[1] as string).length, m.index + m[0].length, 'name')
  const row = s.match(new RegExp(`^\\W*[PS]?\\d{1,2}[.):\\]]* *(${NAME})(?=\\s+(?:CNF|RAC|WL|[A-Z]{2}WL|CAN)\\b)`))
  if (row?.[1]) put(row[0].length - row[1].length, row[0].length, 'name')
  for (const m of s.matchAll(/\b(?:age|aged)\b[\s:.-]*(\d{1,2})\b(?![:.]\d)/gi))
    put(m.index + m[0].length - (m[1] as string).length, m.index + m[0].length, 'name')
  // The message of the railway: "PNR:..,TRN:..,DP:20:20,Ravi Kumar+1,S4 25".
  if (sms)
    for (const m of s.matchAll(/(?<=,|^)\s*([A-Z][A-Za-z.]+(?: [A-Z][A-Za-z.]*){0,3})(?=\s*(?:\+\d\s*)?(?:,|$))/g)) {
      const v = m[1] as string
      if (v.length > 2 && / |[a-z]/.test(v)) name(m.index + m[0].length - v.length, v)
    }
  // The age beside a name or a sex: "31 M", "(Male, 31)".
  if (out.some((o) => o.what === 'name'))
    for (const m of s.matchAll(
      /(?<![\w/:.-])(\d{1,3})(?: ?(?:yrs?|years?))?[ ,|/()-]+(?:[MF]|male|female)(?!\w)|(?<!\w)(?:[MF]|male|female)[ ,|/()-]+(\d{1,3})(?![\w:/.])/gi,
    )) {
      const n = (m[1] ?? m[2]) as string
      const at = m.index + m[0].indexOf(n)
      put(at, at + n.length, 'name')
    }
  return out.sort((a, b) => a.from - b.from)
}

const cover = (s: string, spans: Span[]) => {
  let out = ''
  let at = 0
  for (const p of spans) {
    const inside = s.slice(p.from, p.to)
    const bare = inside.replace(/[^\p{L}\p{N}]/gu, '')
    const keep = Math.min(p.keep ?? 0, Math.max(0, bare.length - 4))
    out += s.slice(at, p.from) + (keep ? '•'.repeat(bare.length - keep) + bare.slice(-keep) : '••••••')
    at = p.to
  }
  return out + s.slice(at)
}
/** One text without its secrets: "PNR ••••••4321". */
export const blotText = (s: string): string =>
  s
    .split('\n')
    .map((l) => cover(l, find(latinDigits(l))))
    .join('\n')

/* ---------- the whole picture ---------- */
/** The secrets of every line. Some are known only from their neighbours: the number under "Booking ID", the name in the column "Name". */
function inLines(given: Line[]): Span[][] {
  const lines = upright(given)
  const text = lines.map((l, i) => wordsIn(l, i))
  const whole = text.map((t) => t.s).join(' ')
  const sms = /\bpnr\b/i.test(whole) && /\b(?:trn|doj)\b/i.test(whole)
  const spans = text.map((t) => find(latinDigits(t.s), sms || undefined))
  const add = (w: Word, what: What, keep = 0) => {
    const l = spans[w.line] as Span[]
    const [from, to] = [w.at, w.at + w.text.length]
    const was = l.find((o) => from < o.to && to > o.from)
    if (!was) l.push({ from, to, what, ...(keep ? { keep } : {}) })
    // Ten digits alone look like a phone. Under the label "PNR" they are the PNR.
    else if (what === 'pnr' && was.what === 'phone') Object.assign(was, { what, keep })
  }
  const rows = rowsOf(lines)
  rows.forEach((r, i) => {
    // The whole row at once, for a name and its age that came in two blocks.
    for (const p of find(latinDigits(r.s))) for (const w of r.words) if (w.from < p.to && w.to > p.from) add(w, p.what, p.keep)
    const labels = [
      ...[...r.s.matchAll(LABEL)].map((m) => ({ m, what: (m[1] ? 'pnr' : 'code') as What })),
      ...[
        ...r.s.matchAll(
          /(?<!\b(?:hotel|train|station|bus|property|operator|travels?|\/|&)\s*)\b(?:passenger |guest |travell?er |customer )?(?:name|passengers?|guest|sender|receiver|consign[eo][er]|nominee|father|mother|husband|emergency contact|booked by)\b/gi,
        ),
      ].map((m) => ({ m, what: 'name' as What })),
    ]
    for (const m of r.s.matchAll(/\bage\b/gi)) labels.push({ m, what: 'name' })
    for (const { m, what } of labels) {
      const end = m.index + m[0].trimEnd().length
      // Something else stands behind the label in its own column: then the value is there and was seen already.
      const rest =
        r.s
          .slice(end)
          .split(GAP)[0]
          ?.replace(/[\s.:#*-]/g, '') ?? ''
      if (rest && !isForm(rest) && !/^(?:no|number|train|name|date)/i.test(rest)) continue
      const own = r.words.filter((w) => w.from < end && w.to > m.index)
      const x = Math.min(...own.map((w) => w.x)) - r.h
      const x2 = Math.max(...own.map((w) => w.x + w.w)) + r.h
      const right = r.words.filter((w) => w.from >= end && r.s.slice(end, w.from).replace(/[\s:.#-]/g, '') === '').slice(0, 1)
      for (const w of right)
        if (what !== 'name' && /\d/.test(w.text) && w.text.length > 3 && !w.text.match(OPEN)) add(w, what, what === 'pnr' ? 2 : 0)
      for (const below of rows.slice(i + 1, what === 'name' ? i + 8 : i + 3)) {
        if (below.y - r.y > (what === 'name' ? 14 : 5) * r.h) break
        const under = below.words.filter((w) => w.x < x2 && w.x + w.w > x)
        if (what === 'name') {
          const cell = below.cells.find((c) => under[0] && c.from <= under[0].from && c.to >= under[0].to)
          const all = below.words.filter((w) => cell && w.from >= cell.from && w.to <= cell.to)
          const age = /^age/i.test(m[0])
          if (!age && (all.length > 5 || all.some((w) => isForm(w.text) || w.text.includes(':')))) break
          for (const w of age ? under : all) if ((age ? /^\d{1,3}$/ : /^[A-Z][A-Za-z.']+$/).test(w.text)) add(w, 'name')
          continue
        }
        for (const w of under)
          if (
            !isForm(w.text) &&
            !w.text.match(OPEN) &&
            !/^\d{5}(?:\/|$)/.test(w.text) &&
            !/^(?:CNF|RAC|[A-Z]{0,2}WL)\b/.test(w.text) &&
            (/\d.*\d/.test(w.text)
              ? w.text.length > 4
              : what === 'pnr' &&
                /^(?:[A-Z0-9]{6}|(?=.*\d)[A-Za-z0-9]{5,7})$/.test(w.text) &&
                below.cells.some((c) => c.from === w.from && c.to === w.to))
          )
            add(w, what, what === 'pnr' ? (w.text.length > 8 ? 4 : 2) : 0)
      }
    }
  })
  const travel = /\bpnr\b|\bpassenger|\bpassanger|booking status|reservation slip/i.test(whole)
  const stay = /\bhotel|\bhostel|\blodge|\bresort|\bhome ?stay|guest ?house|check ?-?in|\boyo\b|\bproperty\b/i.test(whole)
  // On the paper of a hotel a long number with letters is the booking, even if its label could not be read.
  if (stay) for (const t of text) for (const w of t.words) if (/^[A-Z]{1,4}\d{3,}[A-Z\d]*\W*$/.test(w.text)) add(w, 'code')
  text.forEach((t, i) => {
    // "1. MEERA DEMO" alone in its column.
    const lone = !travel ? null : t.s.match(new RegExp(`^\\W*\\d{1,2} ?[.)\\]:]+ *(${NAME})\\W*$`))
    if (lone?.[1]) for (const w of t.words) if (/[A-Za-z]{2}/.test(w.text) && !isForm(w.text)) add(w, 'name')
    // Where somebody lives: everything behind "Address", and the lines below it until the next label. The address of a hotel is no secret.
    const at = t.s.match(/\b(?:(?:home|permanent|present|residential|postal|contact|billing) )?addres?s\b[\s:.-]*|\b[swdc]\/o\b[\s:.-]*/i)
    if (!at || (stay && !/home|permanent|resident|postal|billing|\/o/i.test(at[0]))) return
    const end = (at.index as number) + at[0].length
    for (const w of t.words) if (w.at >= end) add(w, 'name')
    const a = lines[i] as Line
    let last = a.box
    for (const [j, l] of lines.entries()) {
      const near =
        l.box.y > last.y && l.box.y - last.y < 2.4 * Math.max(last.h, l.box.h) && l.box.x < a.box.x + a.box.w && l.box.x + l.box.w > a.box.x
      if (j === i || !near || l.box.y - a.box.y > 7 * a.box.h) continue
      if (/^[A-Za-z ./]{2,24}:|\b(?:total|fare|pnr|train|mobile|phone|e-?mail|dob|date)\b/i.test(l.text)) break
      for (const w of text[j]?.words ?? []) add(w, 'name')
      last = l.box
    }
  })
  // On a paper with somebody's own number, a line with a pin code is where they live.
  if (/aadhaa?r|\bdob\b|date of birth|voter|driving licen|father/i.test(whole) && !stay)
    for (const t of text)
      if (/(?<!\d)[1-9]\d{2} ?\d{3}(?!\d)/.test(t.s) && /[A-Za-z]{4}.*,|,.*[A-Za-z]{4}/.test(t.s)) for (const w of t.words) add(w, 'name')
  // A boarding pass has no label for the name: "SAMPLE/ANIL", or two words in capitals on a line of their own.
  if (/\bboarding pass\b/i.test(whole))
    for (const r of rows)
      for (const c of r.cells) {
        const w = r.words.filter((x) => x.from >= c.from && x.to <= c.to)
        const line =
          w.length > 1 &&
          w.length < 4 &&
          w.every(
            (x) => /^[A-Z]{2,}$/.test(x.text) && !isForm(x.text) && !/^(?:AIR|INDIA|INDIGO|AKASA|EXPRESS|SPICEJET|STAR)$/.test(x.text),
          )
        for (const x of w) if (line || /^[A-Z]{2,}\/[A-Z]{2,}$/.test(x.text)) add(x, 'name')
      }
  // A name that is known from one place is covered everywhere.
  const names = new Set(
    spans.flatMap((l, i) =>
      l
        .filter((p) => p.what === 'name')
        .flatMap((p) =>
          (text[i]?.s ?? '')
            .slice(p.from, p.to)
            .toLowerCase()
            .split(/[^a-z]+/),
        )
        .filter((w) => w.length > 2 && !FORM.has(w)),
    ),
  )
  if (names.size)
    for (const t of text)
      for (const w of t.words)
        if (
          w.text
            .toLowerCase()
            .split(/[^a-z]+/)
            .some((x) => names.has(x))
        )
          add(w, 'name')
  for (const l of spans) l.sort((a, b) => a.from - b.from)
  return spans
}
/** Every line that was read, without its secrets. */
export const blotLines = (lines: Line[]): string[] =>
  inLines(lines)
    .map((spans, i) => blotText(cover(wordsIn(lines[i] as Line, i).s, spans)))
    .filter((s) => s.trim())

/** A word that was really read: letters that make a word, or a plain number, and the reading programme believed it. */
export const readable = (w: Box) => {
  const t = w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  if (w.sure < 65 || t.length < 2) return false
  return /^(?:\d[\d:.,/-]*|[A-Z0-9/.():,&'+-]{2,}|\p{Lu}?[\p{Ll}\p{M}'.-]+|[^A-Za-z]+|\p{Lu}?\p{Ll}+[/(:-].*)$/u.test(t)
}
export const share = (lines: Line[]) => {
  const words = lines.flatMap((l, i) => wordsIn(l, i).words)
  const size = (l: Box[]) => l.reduce((n, w) => n + w.text.replace(/\s/g, '').length, 0)
  const good = words.filter(readable)
  return { words: words.length, good: good.length, letters: size(good), part: size(good) / Math.max(1, size(words)) }
}
/** Too little was read to know what is on the picture. Then `secrets` finding nothing means nothing. */
export const blind = (lines: Line[]): boolean => {
  const s = share(lines)
  return s.letters < 12 || s.good < 3 || s.part < 0.6
}
/** There is something written, but not in letters this phone can read, or it is only noise. */
export const foreign = (lines: Line[]): boolean => {
  const s = share(lines)
  return s.words > 1 && s.part < 0.5
}

/** Where the black bars go, in pixels of the picture, each a little larger than its words. */
export function secrets(lines: Line[]): Secret[] {
  const out: Secret[] = []
  const box = (x: number, y: number, x2: number, y2: number, m: number) => {
    const [l, t] = [Math.max(0, Math.round(x - m)), Math.max(0, Math.round(y - m))]
    return { x: l, y: t, w: Math.round(x2 + m) - l, h: Math.round(y2 + m) - t }
  }
  inLines(lines).forEach((spans, i) => {
    const { words } = wordsIn(lines[i] as Line, i)
    for (const p of spans) {
      const w = words.filter((x) => x.at < p.to && x.at + x.text.length > p.from)
      if (!w.length) continue
      const h = Math.max(...w.map((x) => x.h))
      out.push({
        box: box(
          Math.min(...w.map((x) => x.x)),
          Math.min(...w.map((x) => x.y)),
          Math.max(...w.map((x) => x.x + x.w)),
          Math.max(...w.map((x) => x.y + x.h)),
          Math.max(3, h * 0.25),
        ),
        what: p.what,
      })
    }
  })
  return [...out, ...codes(lines, box)]
}
/** A square code is no text. It shows as a heap of nonsense, or as an empty place beside the words "Scan this code". */
function codes(lines: Line[], box: (x: number, y: number, x2: number, y2: number, m: number) => Secret['box']): Secret[] {
  const all = lines.filter((l) => l.text.trim())
  const out: Secret[] = []
  const noise = all.filter((l) => l.sure < 45 && l.text.replace(/[\s\p{L}\p{N}]/gu, '').length * 2.5 > l.text.replace(/\s/g, '').length)
  for (const l of noise) {
    const near = noise.filter(
      (n) =>
        Math.abs(n.box.y - l.box.y) < 6 * l.box.h && n.box.x < l.box.x + l.box.w + l.box.h * 4 && n.box.x + n.box.w > l.box.x - l.box.h * 4,
    )
    if (near.length > 1) out.push({ box: box(l.box.x, l.box.y, l.box.x + l.box.w, l.box.y + l.box.h, l.box.h), what: 'code' })
  }
  const right = Math.max(...all.map((l) => l.box.x + l.box.w), 0)
  for (const l of all) {
    if (!/\bq\.?r\b|\bscan\b|\bbar ?code/i.test(l.text)) continue
    const { x, y, w, h } = l.box
    const beside = all.filter((o) => o !== l && o.box.x < x + w && o.box.x + o.box.w > x)
    const up = Math.max(0, ...beside.filter((o) => o.box.y + o.box.h <= y + h / 2).map((o) => o.box.y + o.box.h))
    const down = Math.min(y + h + Math.max(w, 12 * h), ...beside.filter((o) => o.box.y >= y + h / 2).map((o) => o.box.y))
    for (const [a, b] of [
      [Math.max(up, y - Math.max(w, 14 * h)), y],
      [y + h, down],
    ] as const) {
      if (b - a < 3 * h) continue
      const side = Math.max(w, b - a)
      const mid = x + w / 2
      out.push({ box: box(Math.max(0, mid - side / 2), a, Math.min(Math.max(right, mid + side / 2), mid + side / 2), b, 0), what: 'code' })
    }
  }
  return out
}
