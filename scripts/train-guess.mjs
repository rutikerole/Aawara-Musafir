/**
 * Teaches the small offline guesser of Ask Musafir. Reads tests/data/guess/*.json, writes src/ask/guess-weights.ts.
 *   node scripts/train-guess.mjs            train and write (same input, same output)
 *   node scripts/report-guess.mjs           measure it: each batch judged by a model that never saw it (some minutes)
 * Plain softmax regression on hashed pieces of words (src/ask/grams.ts). No dependency, no network.
 */
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { chances, grams, scores, unpack } from '../src/ask/grams.ts'

const DIR = new URL('../tests/data/guess/', import.meta.url)
const OUT = new URL('../src/ask/guess-weights.ts', import.meta.url)
const json = (url) => JSON.parse(fs.readFileSync(url, 'utf8'))
export const intents = json(new URL('intents.json', DIR))
export const ids = intents.map((x) => x.id)
const at = new Map(ids.map((id, i) => [id, i]))
/** Rows from other tests: always there to learn from, never used to judge. */
export const EXTRA = ['old', 'talk']
export const SET = { epochs: 8, tune: 3, lr: 0.5, l2: 2e-4, bits: 18, smooth: 0.05, seed: 7, cells: 270000, levels: 7, danger: 1, slips: 0 }

export function load() {
  const rows = []
  for (const f of fs.readdirSync(DIR).sort()) {
    if (f === 'intents.json' || !f.endsWith('.json')) continue
    for (const [id, langs] of Object.entries(json(new URL(f, DIR)).rows)) {
      if (!at.has(id)) throw new Error(`${f}: no intent "${id}"`)
      for (const [lang, all] of Object.entries(langs)) for (const q of all) rows.push({ q, id, lang, batch: f.slice(0, -5) })
    }
  }
  return rows
}

/** mulberry32: small, and the same numbers each time. */
function dice(seed) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Some sentences once more with a slip of the finger: a letter lost, doubled or swapped. */
function slips(rows, share) {
  const roll = dice(99)
  return rows
    .filter(() => roll() < share)
    .map((r) => {
      const s = [...r.q]
      for (let n = Math.ceil(s.length / 15); n > 0; n--) {
        const i = 1 + Math.floor(roll() * (s.length - 2))
        const how = roll()
        if (how < 0.5) s.splice(i, 1)
        else if (how < 0.7) s.splice(i, 0, s[i] ?? '')
        else [s[i], s[i - 1]] = [s[i - 1] ?? '', s[i] ?? '']
      }
      return { ...r, q: s.join('') }
    })
}

export function train(given, set = SET) {
  const rows = [...given, ...slips(given, set.slips)]
  const K = ids.length
  const mask = 2 ** set.bits - 1
  const seen = new Map()
  const cut = rows.map((r) => [...grams(r.q)].map(([h, x]) => [h & mask, x]))
  for (const g of cut) for (const [h] of g) seen.set(h, (seen.get(h) ?? 0) + 1)
  // A piece that came once teaches nothing about the next sentence.
  const keys = Uint32Array.from([...seen].filter(([, n]) => n > 1).map(([h]) => h)).sort()
  const row = new Map(Array.from(keys, (h, i) => [h, i]))
  const X = cut.map((g, i) => {
    const known = g.filter(([h]) => row.has(h))
    return {
      k: Uint32Array.from(known, ([h]) => row.get(h) * K),
      v: Float32Array.from(known, ([, x]) => x),
      y: at.get(rows[i].id),
      c: rows[i].id.startsWith('danger') ? set.danger : 1,
    }
  })
  const W = new Float32Array(keys.length * K)
  const G = new Float32Array(keys.length * K).fill(1e-3)
  const B = new Float32Array(K)
  const z = new Float32Array(K)
  const order = X.map((_, i) => i)
  const roll = dice(set.seed)
  const round = (step, keep) => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    for (const i of order) {
      const { k, v, y, c } = X[i]
      z.set(B)
      for (let f = 0; f < k.length; f++) for (let j = 0, a = k[f], x = v[f]; j < K; j++) z[j] += W[a + j] * x
      let top = Number.NEGATIVE_INFINITY
      for (let j = 0; j < K; j++) if (z[j] > top) top = z[j]
      let sum = 0
      for (let j = 0; j < K; j++) sum += z[j] = Math.exp(z[j] - top)
      for (let j = 0; j < K; j++) z[j] = (z[j] / sum - (j === y ? 1 - set.smooth : 0) - set.smooth / K) * c
      for (let f = 0; f < k.length; f++) {
        for (let j = 0, a = k[f], x = v[f]; j < K; j++, a++) {
          if (keep && !keep[a]) continue
          const g = z[j] * x + set.l2 * W[a]
          G[a] += g * g
          W[a] -= (step * g) / Math.sqrt(G[a])
        }
      }
      for (let j = 0; j < K; j++) B[j] -= 0.02 * step * z[j]
    }
  }
  for (let e = 0; e < set.epochs; e++) round(set.lr * (1 - e / set.epochs))
  // Most ids get the same small "no" from a piece. Adding one number to all ids changes nothing, so that "no" becomes 0.
  for (let r = 0; r < keys.length; r++) {
    const own = W.subarray(r * K, r * K + K)
    const mid = Float32Array.from(own).sort()[K >> 1]
    for (let j = 0; j < K; j++) own[j] -= mid
  }
  // Keep the strongest weights only (a piece that comes often counts for more), then let those settle.
  const size = new Float32Array(W.length)
  for (let r = 0; r < keys.length; r++) {
    const often = seen.get(keys[r]) ** (set.often ?? 0.5)
    for (let j = 0; j < K; j++) size[r * K + j] = Math.abs(W[r * K + j]) * often
  }
  const edge = size.length > set.cells ? Float32Array.from(size).sort()[size.length - set.cells] : 0
  const keep = Uint8Array.from(size, (x) => (x > edge ? 1 : 0))
  for (let i = 0; i < W.length; i++) if (!keep[i]) W[i] = 0
  for (let e = 0; e < set.tune; e++) round(set.lr * 0.3 * (1 - e / set.tune), keep)
  return pack(W, B, keys, K, set)
}

function pack(W, B, keys, K, set) {
  const sizes = Float32Array.from(
    W.filter((x) => x !== 0),
    Math.abs,
  ).sort()
  // The few very strong ones are cut off at the top; finer steps for all others.
  const step = sizes[Math.floor(sizes.length * 0.999)] / set.levels
  const gaps = []
  const counts = []
  const cls = []
  const val = []
  let last = 0
  for (let r = 0; r < keys.length; r++) {
    let n = 0
    for (let j = 0; j < K; j++) {
      const v = Math.max(-set.levels, Math.min(set.levels, Math.round(W[r * K + j] / step)))
      if (!v) continue
      cls.push(j)
      val.push(v + 128)
      n++
    }
    if (!n) continue
    let gap = keys[r] - last
    for (; gap >= 255; gap -= 255) gaps.push(255)
    gaps.push(gap)
    counts.push(n)
    last = keys[r]
  }
  return {
    bits: set.bits,
    heat: 1,
    step: Number(step.toPrecision(5)),
    bias: Array.from(B, (x) => Number(x.toFixed(2))),
    rows: counts.length,
    cells: cls.length,
    text: Buffer.concat([gaps, counts, cls, val].map((x) => Buffer.from(x))).toString('base64url'),
  }
}

/** Judges rows with a model: the scores stay bare, so that the heat can be found later. */
export function judge(packed, rows) {
  const m = unpack(packed)
  return rows.map((r) => ({ r, z: scores(m, r.q) }))
}

/** One number for all: how far the scores must be stretched so that "0.8" is right eight times in ten. */
export function findHeat(list) {
  let best = [Number.POSITIVE_INFINITY, 1]
  for (let heat = 0.2; heat < 2; heat += 0.02) {
    const loss = list.reduce((s, { r, z }) => s - Math.log(Math.max(1e-9, chances(z, heat)[at.get(r.id)])), 0) / list.length
    if (loss < best[0]) best = [loss, heat]
  }
  return Number(best[1].toFixed(2))
}

/** Each fold: some whole batches are held back. */
export function foldsOf(rows, n = Number.POSITIVE_INFINITY) {
  const names = [...new Set(rows.map((r) => r.batch))].filter((b) => !EXTRA.includes(b))
  const out = Array.from({ length: Math.min(n, names.length) }, () => [])
  for (const [i, b] of names.entries()) out[i % out.length].push(b)
  return out
}
export const heldBack = (rows, folds, set = SET) =>
  folds.flatMap((f) =>
    judge(
      train(
        rows.filter((r) => !f.includes(r.batch)),
        set,
      ),
      rows.filter((r) => f.includes(r.batch)),
    ),
  )

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const t = Date.now()
  const rows = load()
  const heat = findHeat(heldBack(rows, foldsOf(rows, 2)))
  const packed = { ...train(rows), heat }
  const { text, ...head } = packed
  const file = `// Written by scripts/train-guess.mjs. Do not edit by hand.
import type { Packed } from './grams'

// biome-ignore format: one long line, as written
export const IDS = '${ids.join(' ')}'.split(' ')
// biome-ignore format: one long line, as written
export const TO: Record<string, string[]> = { ${intents
    .filter((x) => x.to)
    .map((x) => `${x.id}: [${[x.to, ...(x.also ?? [])].map((t) => `'${t}'`).join(', ')}]`)
    .join(', ')} }
// biome-ignore format: one long line, as written
export const WEIGHTS: Packed = { ${Object.entries(head)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`)
    .join(', ')}, text: '${text}' }
`
  fs.writeFileSync(OUT, file)
  console.log(`${rows.length} sentences, ${ids.length} ids, heat ${heat}, ${packed.rows} pieces, ${packed.cells} weights`)
  console.log(`${Math.round(gzipSync(file).length / 1024)} KB gzipped, ${Math.round((Date.now() - t) / 1000)} s`)
}
