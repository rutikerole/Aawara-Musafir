import { STATES } from '../atlas/states'
import type { StateCode } from '../core/types'
import { CODES, gateOf, TOWNS, type Town } from './atlas'
import { steps } from './letters'
import { FROM_TAIL, fold, OWN_NAMES, stems } from './own'

/** Finds the names of towns and states in what somebody typed, said or photographed. What they mean there is decided elsewhere. */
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
export const NEVER = new Set(
  'mandir mandap manual morning monday market masala marble people person place places public pure purse pura puja kite kites leg legs late later lunch local lonely honey money many mount mountain sunday surface sure salt satin sale solar solid solo india indian indoor agree again angry army always almost along alone along aloe hassle hazard hotel hostel house beach bench bath batch path patio pattern button cotton panic picnic bundle bundles cost coast costa coat goat boat goal gold gods good goods got god garden garage gate gates train trains trail station stations start starts started state states summer simple simply small smile temple temples total totally tour tours tourist travel traveller visit visits waterfall water winter north south east west evening night nights kitchen rally valley village villages road roads river ratio ration radio rate rough route routes return returns retreat rest breakfast dinner drive driver flight flights forest fort forts canal chamber champion chance change channel chai china chilli chicken curry dance dates delight deluxe details detail distance durga during dargah guest guide guitar guru jungle junction january june july journey journal kingdom king kind kanha krishna lake lakes lanes ladder leave leaves library maharaja manage manager maths mangrove nature national nearby nearly nashta order organic palace palaces park parks peace pilgrim plan plans planning planet pushkarini quick quiet railway ram ramp royal safari sahib sari season second sector seven shri shiva silk sister sleep sleeper spice spices street sunrise sunset swim syrup tea ticket tickets tiger tigers total tower train tribal tropical valley vegetarian karna karne karte karta walk walks week weeks weekend wildlife world yoga ropeway rupees station urban utter winter'.split(
    ' ',
  ),
)

export const plain = (s: string) =>
  fold(s.normalize('NFC'))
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
for (const [name, words] of OWN_NAMES) {
  const i = TOWNS.findIndex((t) => t.name === name)
  if (i >= 0) for (const w of words) add(w, { town: TOWNS[i] as Town, rank: i + 1 })
}
/** One letter away from words of every day: "chala", "jaana", "akela", "later". They are only meant when they are spelt as they are. */
const EXACT = new Set(
  'Chail,Jalna,Akola,Sangla,Sangli,Chandrapur,Latur,Beed,Tosh,Rewa,Mirik,Kolar,Binsar,Lonar,Murud,Malvan,Amboli,Kufri,Dhule,Wardha,Gondia,Chopta,Tehri,Nubra,Agumbe,Dapoli,Kadapa,Ambaji,Panhala,Salasar'.split(
    ',',
  ),
)
const LONGEST = 24
/** By first letter and length, so that a page of text does not compare every word with every town. */
const shelf = new Map<number, Entry[]>()
for (const e of BOOK.values()) {
  const l = shelf.get(e.key.length) ?? []
  l.push(e)
  shelf.set(e.key.length, l)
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
  // One sign more or less makes another word in Devanagari, and most short ones exist.
  if (/[\u0900-\u097f]/.test(key) && key.length < 7) return null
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
      if (e.town && EXACT.has(e.town.name)) continue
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

export interface Hit {
  town?: Town
  state?: StateCode
  from: number
  to: number
  off: number
  said: string
  /** The word itself says "from there": पुण्याहून, Punyahun. */
  leaves?: boolean
  /** "After that place": जोधपूरनंतर. */
  later?: boolean
}
/** Endings that Marathi hangs on a name in Latin letters: Punyahun, Goyala, Nashikla. */
const LATIN = /^(.{3,}?)(yahun|yahoon|yala|yat|hun|hoon|varun|pasun|pasoon|la)$/
function ending(key: string): { e: Entry; leaves: boolean; later?: boolean } | null {
  for (const { stem, tail } of stems(key)) {
    const e = BOOK.get(plain(stem))
    if (e) return { e, leaves: FROM_TAIL.has(tail), later: tail === fold('नंतर') }
  }
  const m = key.match(LATIN)
  if (!m) return null
  const [, stem = '', tail = ''] = m
  for (const s of tail.startsWith('ya') ? [`${stem}e`, `${stem}a`, stem] : [stem]) {
    const e = BOOK.get(s)
    if (e) return { e, leaves: /hun|hoon|varun|pasun|pasoon/.test(tail) }
  }
  return null
}
/** Words that are a town only by accident, seen by the words beside them. */
function accident(said: string, before: string, after: string): boolean {
  // "Kal ka plan" is tomorrow's plan, not Kalka.
  if (/^(?:kal|aaj|parso)\s+(?:ka|ki|ke|ko)$/i.test(said)) return true
  if (
    /^gaya$/.test(said) &&
    (/\b(ho|mil|kho|gum|chori|nikal|toot|phas|ruk|phone|mobile|bag|wallet|purse|paisa|train|bus|ticket|battery|charger|sim|card|chala|ban|aa|kar|thak|bhool|le|de|gir|reh|so|khatam|chal|bhar|lag)\s*$/i.test(
      before,
    ) ||
      /^\s*(hai|hu|hoon|hun|tha|to|yaar|mera|meri|mere|kya|abhi|bhai)\b/i.test(after))
  )
    return true
  if (
    /^puri$/i.test(said) &&
    /^\s*(family|trip|team|gang|duniya|tarah|journey|raat|jindagi|zindagi|life|plan|class|company)\b/i.test(after)
  )
    return true
  if (said === 'पूरी') return true
  if (/^(गिर|gir)$/i.test(said) && /^\s*(गया|गई|गए|ga+y?[aei]|jaa?|raha|pad)/i.test(after)) return true
  // Dishes, schools, trains and shops carry the names of towns.
  if (
    /^\s*(public school|school|university|college|hospital|express|mail\b|rajdhani|shatabdi|darbar|biryani|petha|chappal|sari\b|saree|silk|paan\b|pan\b|chai\b)/i.test(
      after,
    )
  )
    return true
  if (/^surat$/i.test(said) && /\b(teri|meri|uski|apni|unki|iski)\s*$/i.test(before)) return true
  if (/^ignore$|\b(ignore|forget)\b[^,.!?\n]{0,40}$/i.test(before)) return true
  // Some people are called like towns.
  if (
    /^(hassan|salem|vaishali|manas|kanha|kumta|tura)$/i.test(said) &&
    (/^\s*(bhai|didi|ji|uncle|aunty|sir|madam|bhaiya)\b/i.test(after) ||
      /^(\s*(and|aur|&|,)\s*\w+)?\s*(from my|are joining|is joining|joins|are coming|is coming|and i\b|and me\b|aur main|aur mai\b|ke saath|sobat)/i.test(
        after,
      ))
  )
    return true
  // "My friend Hassan" is no town.
  return /^(hassan|salem|vaishali|manas|kanha|tura)$/i.test(said)
    ? /\b(friend|cousin|brother|sister|uncle|aunt|aunty|wife|husband|son|daughter|dost|bhai|mitra|named|name is|naam)\s*$/i.test(before)
    : /\b(named|name is|naam)\s*$/i.test(before)
}
const LITTLE =
  /^(?:and|or|to|from|in|at|the|of|via|then|aur|ya|se|ko|ka|ki|ke|me|mein|ani|te|la|mala|tula|mujhe|bara|bare|maza|majha|mera|meri|और|या|से|में|को|आणि|ते|मला|मुझे)$/iu
/** Is it a name we know, whatever it means here? */
export const isName = (w: string) => BOOK.has(plain(w))
export function hits(text: string): Hit[] {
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
      // "and Manas" is not the Andamans.
      if (n > 1 && !BOOK.has(key) && (LITTLE.test(first.s) || LITTLE.test(last.s))) continue
      let r = look(key, n)
      let leaves = false
      let later = false
      if (r?.off !== 0 && (n === 1 || (n === 2 && /[\u0900-\u097f]/.test(key)))) {
        const e = ending(key)
        if (e) {
          r = { e: e.e, off: 0 }
          leaves = e.leaves
          later = Boolean(e.later)
        }
      }
      if (!r) continue
      if (accident(said, text.slice(Math.max(0, first.at - 48), first.at), text.slice(last.to, last.to + 60))) continue
      // "of", "mon": a very short name must be written like a name.
      if (key.length <= 3 && /^[a-z]/.test(said)) {
        if (!/^(goa|leh|una|diu|gir)$/.test(said)) continue
      }
      if (!got || r.off < got.off)
        got = {
          ...(r.e.town ? { town: r.e.town } : { state: r.e.state as StateCode }),
          from: first.at,
          to: last.to,
          off: r.off,
          said,
          ...(leaves ? { leaves } : {}),
          ...(later ? { later } : {}),
          n,
        }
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
