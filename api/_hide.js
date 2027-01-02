/**
 * Private things that are written out in words, or in a way no machine would print them. The phone and the server both look with this,
 * so that what he is shown before it leaves and what is sent can never differ. Gives back the places to cover, sorted, none over another.
 */
const B = '(?<![\\p{L}\\p{M}\\p{N}_])'
const E = '(?![\\p{L}\\p{M}\\p{N}_])'
const DIGIT =
  'zero|oh|one|two|three|four|five|six|seven|eight|nine|shunya|shoonya|ek|do|don|teen|tin|char|chaar|paanch|panch|pach|chhah|chhe|chah|che|saha|saat|sat|aath|ath|nau|शून्य|एक|दो|दोन|तीन|चार|पांच|पाँच|पाच|छह|छः|छे|सहा|सात|आठ|नौ|नऊ'
const TWO = `(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[ -](?:one|two|three|four|five|six|seven|eight|nine)${E})?|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen`
const TOKEN = `(?:(?:double|triple|डबल|ट्रिपल) )?(?:${TWO}|${DIGIT}|\\d+)`
const SPOKEN = new RegExp(`${B}${TOKEN}${E}(?:[ ,.-]{1,2}${TOKEN}${E})+`, 'giu')
const ONE = new RegExp(`${B}(?:(double|triple|डबल|ट्रिपल) )?(?:(${TWO})|(${DIGIT})|(\\d+))${E}`, 'giu')
/** What stands before a number that is secret even if it is short. */
const LABEL =
  /(?:pnr|otp|pin|cvv|password|passcode|phone|mobile|whatsapp|number|a{1,2}dh?a{1,2}r|account|card|पीएनआर|ओटीपी|आधार|फोन|मोबाइल|नंबर)(?: (?:no\.?|number|code|is|hai|है|आहे|नंबर))*[ :=-]*$/iu
const AT = '(?: ?[([]? ?(?:at|@|एट|ऐट) ?[)\\]]? ?)'
const DOT = '(?: ?[([]? ?(?:dot|\\.|डॉट) ?[)\\]]? ?)'
const MAIL = new RegExp(
  `${B}[\\p{L}\\p{N}._+-]+(?: (?:dot|underscore|dash|डॉट) [\\p{L}\\p{N}._+-]+)*(?:${AT}[\\p{L}\\p{N}-]+(?:${DOT}[\\p{L}\\p{N}-]+)*?${DOT}(?:com|in|org|net|edu|gov|me|io|live|कॉम)|${AT}(?:gmail|yahoo|hotmail|outlook|rediff(?:mail)?|icloud|proton(?:mail)?|paytm|ybl|ibl|axl|apl|upi|ok(?:axis|sbi|icici|hdfcbank)))${E}`,
  'giu',
)
/** "booking ABC123", "pnr no. ab12cd": letters and digits together. Or six big letters, as the airlines have them. */
const CODE = new RegExp(
  `${B}(?:booking|pnr|reservation|confirmation|reference|voucher|e-?ticket|ticket|बुकिंग|टिकट|पीएनआर)(?: ?(?:id|no\\.?|number|code|ref(?:erence)?|is|hai|है|नंबर))*[ :#=.-]{1,3}`,
  'giu',
)
const DATE = /\d{4}[-./ ]\d{1,2}[-./ ]\d{1,2}|(?<!\d)\d{1,2}[-./ ]\d{1,2}[-./ ]\d{4}(?!\d)/
/** @param {string} s */
export function spelled(s) {
  /** @type {{ from: number, to: number, what: 'phone' | 'mail' | 'pnr' | 'code' }[]} */
  const out = []
  const put = (from, to, what) => {
    if (to > from && !out.some((o) => from < o.to && to > o.from)) out.push({ from, to, what })
  }
  for (const m of s.matchAll(MAIL)) put(m.index, m.index + m[0].length, 'mail')
  for (const m of s.matchAll(CODE)) {
    const at = m.index + m[0].length
    const v = s.slice(at).match(/^(?:(?=[A-Za-z]*\d)(?=\d*[A-Za-z])[A-Za-z0-9]{5,16}|[A-Z]{6})(?![\p{L}\p{N}])/u)?.[0]
    // "12jan" and "ticket 450rs" are no codes.
    // BOOKING STATUS in big letters is the form itself.
    if (v && /^[A-Z]{6}$/.test(v) && (!/[a-z]/.test(m[0]) || /^(?:STATUS|OFFICE|NUMBER|CLOSED|AGENCY|DETAIL)$/.test(v))) continue
    if (v && !/^\d+(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec|rs|inr|km|hrs?|mins?|am|pm|st|nd|rd|th)[a-z]*$/i.test(v))
      put(at, at + v.length, 'pnr')
  }
  // PAN, voter card and passport, also in small letters.
  for (const m of s.matchAll(/(?<![A-Za-z0-9])(?:[A-Za-z]{5}\d{4}[A-Za-z]|[A-Za-z]{3}\d{7})(?![A-Za-z0-9])/g))
    put(m.index, m.index + m[0].length, 'code')
  for (const m of s.matchAll(/(passport(?: ?(?:no\.?|number|is))*[ :#-]*)([a-z]\d{7})(?!\d)/gi))
    put(m.index + m[1].length, m.index + m[0].length, 'code')
  // Five places behind the point are one metre: that is where he stands. Four can be a temple on a map.
  for (const m of s.matchAll(
    /(?<![\d.])-?\d{1,3}\.\d{5,}(?:\s*°)?(?:\s*[NSEW]\b)?(?:\s*[,; ]\s*-?\d{1,3}\.\d{3,}(?:\s*°)?(?:\s*[NSEW]\b)?)?/g,
  ))
    put(m.index, m.index + m[0].length, 'code')
  for (const m of s.matchAll(/\d{1,3}\s*°\s*\d{1,2}\s*['′’]\s*\d{1,2}(?:\.\d+)?\s*(?:"|″|”|'')\s*[NSEW]?/g))
    put(m.index, m.index + m[0].length, 'code')
  // "45123 45678", "4512 367890": one number in two pieces. Two dates or a date and an hour are not.
  for (const m of s.matchAll(/(?<![\p{L}\p{N}:/.,-])\d{2,}(?:[ -]\d{2,}){1,5}(?![\p{L}\p{N}]|[:/.,]\d)/gu)) {
    const n = m[0].replace(/\D/g, '').length
    // A piece of nine digits is a number of its own, and the train beside it stays.
    if (n >= 10 && n <= 19 && /\d{5}/.test(m[0]) && !/\d{9}/.test(m[0]) && !DATE.test(m[0])) put(m.index, m.index + m[0].length, 'phone')
  }
  for (const m of s.matchAll(SPOKEN)) {
    let words = 0
    let digits = 0
    for (const [, more, two, one, plain] of m[0].matchAll(ONE)) {
      const by = more ? (/^(?:d|ड)/i.test(more) ? 2 : 3) : 1
      if (two || one) words++
      digits += by * (two ? 2 : one ? 1 : plain.length)
    }
    const named = LABEL.test(s.slice(Math.max(0, m.index - 30), m.index))
    if (words && (named ? digits >= 3 && words > 1 : digits >= 7 && words > 2)) put(m.index, m.index + m[0].length, 'phone')
  }
  return out.sort((a, b) => a.from - b.from)
}
