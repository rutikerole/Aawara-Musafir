/**
 * Cuts a sentence into small pieces, the same way in training and on the phone. No imports here: scripts/train-guess.mjs reads this file too.
 * Hindi, Marathi and English letters end up in one alphabet, so that "कितने बजे" and "kitne baje" share what has been learnt.
 */
const SOUND: Record<string, string> = {
  अ: 'a',
  आ: 'a',
  इ: 'i',
  ई: 'i',
  उ: 'u',
  ऊ: 'u',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'e',
  ओ: 'o',
  औ: 'o',
  ऑ: 'o',
  ऍ: 'e',
  ॲ: 'e',
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'u',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'e',
  'ो': 'o',
  'ौ': 'o',
  'ॉ': 'o',
  'ॅ': 'e',
  'ं': 'n',
  'ँ': 'n',
  'ः': '',
  ऽ: '',
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'ch',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'f',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  ळ: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
}
const CONSONANT = /[क-ह]/
/** "बजे" to "baje". A consonant without a sign carries an "a", but not at the end of a word. */
function latin(w: string): string {
  let out = ''
  for (let i = 0; i < w.length; i++) {
    const c = w[i] as string
    out += SOUND[c] ?? (c === '्' ? '' : c)
    const n = w[i + 1]
    if (CONSONANT.test(c) && n !== undefined && (CONSONANT.test(n) || n === 'ं' || n === 'ँ')) out += 'a'
  }
  return out
}
/** Everybody spells Hindi in English letters his own way: "nahin", "nahi", "nahee". One spelling for all. */
const fold = (w: string) =>
  w
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/w/g, 'v')
    .replace(/ph/g, 'f')
    .replace(/z/g, 'j')
    .replace(/chh/g, 'ch')
    .replace(/ck|q/g, 'k')
    .replace(/(.)\1+/g, '$1')
    .replace(/(.[aeiou])n$/, '$1')
/** Only the consonants: "ticket", "tikt" and "tkt" are one. */
const bones = (w: string) => (w[0] ?? '') + w.slice(1).replace(/[aeiouyh]/g, '')

export const wordsIn = (q: string): string[] =>
  (
    q
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u093c\u200b-\u200d\ufeff]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/['’`]/g, '')
      .match(/[\p{L}\p{M}]+|\p{N}+|\?/gu) ?? []
  ).slice(0, 60)

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  return (h ^ (h >>> 13)) >>> 0
}
/** The pieces as hashed numbers with their weight. The same piece twice counts once. */
export function grams(q: string): Map<number, number> {
  const raw = wordsIn(q)
  const words = raw.map((w) => (/^\p{N}/u.test(w) ? '0'.repeat(Math.min(4, w.length)) : fold(latin(w))))
  const bone = words.map(bones)
  const out = new Map<number, number>()
  const put = (kind: string, all: string[], much: number) => {
    const set = new Set(all)
    const each = much / Math.sqrt(set.size || 1)
    for (const s of set) out.set(hash(kind + s), each)
  }
  const pairs = (l: string[]) => ['^', ...l].map((w, i) => `${w} ${l[i] ?? '$'}`)
  put('w', words, 1)
  put('p', pairs(words), 0.8)
  put('b', bone, 0.6)
  put('q', pairs(bone), 0.5)
  const chars: string[] = []
  for (const w of words) {
    const s = `<${w}>`
    for (let n = 2; n <= 5; n++) for (let i = 0; i + n <= s.length; i++) chars.push(s.slice(i, i + n))
  }
  put('c', chars, 1.2)
  return out
}

/** The packed weights, opened: for each known piece, which ids it speaks for and how strongly. */
export type Model = {
  bits: number
  heat: number
  bias: Float32Array
  keys: Uint32Array
  from: Uint32Array
  cls: Uint8Array
  val: Int8Array
  step: number
}
/** What scripts/train-guess.mjs writes. Four streams of bytes, one after the other, in base64url. */
export type Packed = { bits: number; heat: number; step: number; bias: number[]; rows: number; cells: number; text: string }

export function unpack(p: Packed): Model {
  const raw = atob(p.text.replace(/-/g, '+').replace(/_/g, '/'))
  const keys = new Uint32Array(p.rows)
  const from = new Uint32Array(p.rows + 1)
  const cls = new Uint8Array(p.cells)
  const val = new Int8Array(p.cells)
  let at = 0
  // The distance to the piece before; 255 means "255 and more to come".
  for (let i = 0, key = 0; i < p.rows; i++) {
    let b = raw.charCodeAt(at++)
    while (b === 255) {
      key += 255
      b = raw.charCodeAt(at++)
    }
    key += b
    keys[i] = key
  }
  for (let i = 0; i < p.rows; i++) from[i + 1] = (from[i] as number) + raw.charCodeAt(at++)
  for (let i = 0; i < p.cells; i++) cls[i] = raw.charCodeAt(at++)
  for (let i = 0; i < p.cells; i++) val[i] = raw.charCodeAt(at++) - 128
  return { bits: p.bits, heat: p.heat, bias: Float32Array.from(p.bias), keys, from, cls, val, step: p.step }
}

/** The bare score of each id, before it becomes a probability. */
export function scores(m: Model, q: string): Float32Array {
  const z = Float32Array.from(m.bias)
  const mask = 2 ** m.bits - 1
  for (const [h, x] of grams(q)) {
    const key = h & mask
    let lo = 0
    let hi = m.keys.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((m.keys[mid] as number) < key) lo = mid + 1
      else hi = mid
    }
    if (m.keys[lo] !== key) continue
    const end = m.from[lo + 1] as number
    for (let i = m.from[lo] as number; i < end; i++) {
      const c = m.cls[i] as number
      z[c] = (z[c] as number) + (m.val[i] as number) * m.step * x
    }
  }
  return z
}

export function chances(z: Float32Array, heat: number): number[] {
  const top = Math.max(...z)
  const e = Array.from(z, (x) => Math.exp((x - top) / heat))
  const sum = e.reduce((a, b) => a + b, 0)
  return e.map((x) => x / sum)
}
