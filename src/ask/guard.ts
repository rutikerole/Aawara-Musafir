import { hits, isName } from '../journey/names'
import {
  blind,
  foreign,
  isForm,
  latinDigits,
  lean,
  type Row,
  readable,
  rowsOf,
  type Secret,
  secrets,
  share,
  upright,
  wordsIn,
} from './blot'
import type { Kind, Line } from './types'

/**
 * What may leave the phone of a picture. Finding something private is no proof that it was all. So a ticket is only called clear
 * when it was read well and the PNR, a name and a phone number were all found. Else only the words stay open that can harm nobody.
 */
type Place = Secret['box']
export type Care =
  /** An identity card. It is never offered. */
  | { how: 'never' }
  /** Read well. The bars cover what was found. */
  | { how: 'clear'; bars: Secret[] }
  /** A ticket or a hotel paper that was not read for certain: everything is black but `open`. */
  | { how: 'rest'; bars: Secret[]; open: Place[] }
  /** Nobody can tell what is on it. All of it is black until he says that he covers it himself. */
  | { how: 'self'; bars: Secret[] }

const PAPER =
  /\bpnr|passen|\bticket|\btrain\b|\bcoach|\bberth|\bquota|\bfare\b|booking|journey|\bexpress\b|\bmobile|\bhotel|\bguest|check ?-?(?:in|out)\b|reserv|sleeper|transac|depart|arriv/gi
const some = (s: string, re: RegExp) => new Set([...s.matchAll(re)].map((m) => m[0].toLowerCase())).size

/* ---------- an identity card ---------- */
const CARD =
  /a{1,2}dh?a{1,2}r|uidai|unique ident|income ?tax|permanent acc|election comm|elector|driving ?lic|licen[cs]e to drive|passport|identity ?card|आधार|पैन|निर्वाचन|मतदाता|पासपोर्ट|अनुज्ञप्ति|पहचान/i
const STATE = /g[o0]v(?:ern\w*|t\.?) of ind|republic of ind|union of ind|भारत सरकार|भारत गणराज्य|भारतीय/i
const BORN = /\bd\.?[o0]\.?b\b|date of birth|year of birth|\by[o0]b\b|जन्म/i
const SEX = /\b(?:male|female)\b|पुरुष|महिला|स्त्री/i
const KIN = /\bfather|\bhusband|\b[sdwc]\/[o0]\b|पिता|पति/i
/** Four, four and four digits. An Aadhaar number never begins with 0 or 1. */
const AADHAAR = /(?<![\d+] ?)[2-9]\d{3}[ -]\d{4}[ -]\d{4}(?! ?\d)/
const ZONE = /[A-Z0-9<]{2,}<<+[A-Z0-9<]{3,}|\bP<[A-Z]{3}/
const NUMBER = /\b[A-Z]{5}\d{4}[A-Z]\b|\b[A-Z]{3}\d{7}\b|\b[A-Z]{2}[ -]?\d{2}[ -]?\d{11}\b|\b[A-PR-WY]\d{7}\b/
export function isCard(lines: Line[]): boolean {
  const s = latinDigits(
    rowsOf(upright(lines))
      .map((r) => r.s)
      .join('\n'),
  )
  if (ZONE.test(s)) return true
  // A ticket tells him to carry his Aadhaar, and a bill has the PAN of the shop.
  if (some(s, PAPER) + some(s, /invoice|gstin|total/gi) > 1) return false
  if (AADHAAR.test(s)) return true
  const [card, state, born, sex, kin, number] = [CARD, STATE, BORN, SEX, KIN, NUMBER].map((re) => re.test(s))
  const few = s.split(/\s+/).length < 40
  return Boolean(
    (card && (born || sex || kin || number || (state && few))) ||
      (number && (state || born || sex || kin || foreign(lines))) ||
      (state && (born || sex)) ||
      (born && sex),
  )
}

/* ---------- what can harm nobody ---------- */
const GOOD: RegExp[] = [
  /(?<![\d/.-])(?:0?[1-9]|[12]\d|3[01])[-/. ](?:0?[1-9]|1[0-2]|[A-Za-z]{3,9})[-/., ]{1,2}20\d\d(?![\d/.-])/g,
  /(?<![\d/.-])20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\d/.-])/g,
  /(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?![\d:])/g,
  /(?:₹|\bRs\.?|\bINR)\s?\d{1,3}(?:,?\d{3})?(?:\.\d\d)?(?![\d,.]*\d)/gi,
  /\b(?:CNF|RAC|[A-Z]{0,4}WL)(?:\/[A-Z0-9]{1,6}){0,4}(?![\w/])/g,
  /\((?:SL|[123]A|CC|2S|3E|EC|GN|TQ|ERS)\)/g,
  /(?<=\bclass\b.{0,12})\b(?:SL|[123]A|CC|2S|3E|EC)\b/gi,
  // "90417 / TUNGA EXPRESS"
  /(?<![\d ]\d?\d?\d ?)\b\d{5}\s*[/-]?\s*(?:[A-Z]{2,}\s+){0,3}(?:EXPRESS|EXP|MAIL|SPECIAL|SPL|SF|SUPERFAST|PASSENGER)\b(?: \d)?/gi,
  /(?<=\btrain(?: ?(?:no|number))?\b[^\d\n]{0,12})\d{5}(?![ -]?\d)/gi,
]
/** Words of the form. The short ones only if no name can be misread as one: "Anil" in a blur becomes "all" or "and". */
const label = (w: string) => {
  const s = w.toLowerCase().replace(/[^a-z]/g, '')
  return !/\d/.test(w) && isForm(w) && (s.length > 3 || /^(?:pnr|age|sex|bus|to|no|id)$/.test(s))
}
const PERSON = /^(?:MRS?|MS|MSTR|ADT|ADL|CHD|INF|SRC|GEN|MALE|FEM)$/
/** The places in a line that say when, which train and how much. Everything else may be somebody. */
function harmless(r: Row): [number, number][] {
  const s = latinDigits(r.s)
  const born = /\bd\.?o\.?b\b|birth|\bborn\b/i.test(s)
  const out: [number, number][] = born
    ? []
    : GOOD.flatMap((re) => [...s.matchAll(re)].map((m): [number, number] => [m.index, m.index + m[0].length]))
  for (const m of s.matchAll(/([A-Z][A-Za-z]{2,}(?: [A-Z][A-Za-z.]+){0,2}) ?\(([A-Z]{2,5})\)/g)) {
    const words = (m[1] as string).split(' ')
    if (!PERSON.test(m[2] as string) && (isName(words[0] as string) || words.slice(1).some((w) => /^(?:JN|ROAD|CANTT)\.?$/i.test(w))))
      out.push([m.index, m.index + m[0].length])
  }
  const towns = hits(s).filter((h) => h.town && h.off === 0)
  for (const [i, a] of towns.entries()) {
    const b = towns[i + 1]
    if (b && /^ (?:to|-|→) $/i.test(s.slice(a.to, b.from))) out.push([a.from, b.to])
  }
  return out
}
function openIn(lines: Line[], bars: Secret[]): Place[] {
  const all = lines.flatMap((l, i) => wordsIn(l, i).words)
  const high = all.map((w) => Math.min(w.h, w.w)).sort((a, b) => a - b)[all.length >> 1] ?? 0
  const turned = upright(lines)
  const out: Place[] = []
  for (const r of rowsOf(turned)) {
    const good = harmless(r)
    for (const w of r.words) {
      // A date or a seat has a strict shape of its own. A word must have been read well.
      if (w.sure < 70 || !((label(w.text) && readable(w)) || good.some(([a, b]) => a <= w.from && b >= w.to))) continue
      // Its place on the picture, not on the page that was turned for thinking.
      const box = wordsIn(lines[w.line] as Line, w.line).words.find((x) => x.at === w.at)
      if (!box || Math.min(box.w, box.h) > 2.4 * high) continue
      const b = { x: box.x - 2, y: box.y - 2, w: box.w + 4, h: box.h + 4 }
      if (!bars.some(({ box: o }) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y)) out.push(b)
    }
  }
  return out
}

/* ---------- the decision ---------- */
/** Reading below this share of certain letters misses whole lines. Measured on tickets held askew and blurred. */
const WELL = 0.85
export function careOf(lines: Line[], seen: { kind: Kind; kindSure: number } | null, said?: Kind | null): Care {
  if (isCard(lines)) return { how: 'never' }
  const bars = secrets(lines)
  const s = lines.map((l) => l.text).join('\n')
  // A word under a bar may be misread: it is covered. What counts is how well the rest was read.
  const under = (w: Place) => bars.some(({ box: o }) => w.x < o.x + o.w && w.x + w.w > o.x && w.y < o.y + o.h && w.y + w.h > o.y)
  const { part } = share(lines.map((l) => ({ ...l, text: '', words: l.words.filter((w) => !under(w)) })))
  const poor = blind(lines) || foreign(lines) || part < 0.7
  const has = (...w: Secret['what'][]) => bars.some((b) => w.includes(b.what))
  const travels = (k?: Kind | null) => k === 'ticket' || k === 'hotel'
  const paper = travels(said) || travels(seen?.kind) || (has('pnr') && seen?.kind !== 'bill') || (poor && some(s, PAPER) > 1)
  if (paper) {
    const askew = Math.abs(lean(lines.map((l, i) => wordsIn(l, i).words))) > 0.03
    const whole = has('pnr', 'code') && has('name') && has('phone')
    if (!whole || askew || part < WELL) return { how: 'rest', bars, open: openIn(lines, bars) }
    // Even here a word that was only guessed is covered.
    const doubt = lines
      .flatMap((l, i) => wordsIn(l, i).words)
      .filter((w) => w.sure < 60 && w.text.replace(/[^\p{L}\p{N}]/gu, '').length > 2)
    return {
      how: 'clear',
      bars: [...bars, ...doubt.map((w): Secret => ({ what: 'doubt', box: { x: w.x - 3, y: w.y - 3, w: w.w + 6, h: w.h + 6 } }))],
    }
  }
  return poor || !seen || seen.kind === 'other' ? { how: 'self', bars } : { how: 'clear', bars }
}
