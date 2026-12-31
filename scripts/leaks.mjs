// Proves that nothing private reached a public place. Looks for every train, title, sentence, stay and key of the real trip
// in the finished build, in the files git tracks (or is about to), and in the whole git history. node scripts/leaks.mjs
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const git = (...a) => execFileSync('git', a, { maxBuffer: 1 << 29 }).toString()
const trip = JSON.parse(fs.readFileSync('private/trip.json', 'utf8'))
const key = JSON.parse(fs.readFileSync('private/pack-key.json', 'utf8'))
const needles = new Map([
  [key.key, 'the key'],
  [key.id, 'the pack id'],
])
const add = (s, what) => typeof s === 'string' && s.trim().length > 3 && needles.set(s.trim(), what)
for (const l of trip.legs)
  for (const o of [l.primary, ...l.planB]) if (/^(\d{5}|[A-Z0-9]{2}\d{3,4})$/.test(o.number ?? '')) add(o.number, `the number of ${l.id}`)
const long = (x, what) => {
  if (typeof x === 'string') x.length > 24 && !/^https?:\S+$/.test(x) && add(x, what)
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!/^(url|sourceIds|id)$/.test(k)) long(v, what)
}
for (const d of [...trip.days, ...trip.cuts.flatMap((c) => c.swap ?? [])]) {
  add(d.title, `the title of day ${d.day}`)
  add(d.stay?.area, `the stay of day ${d.day}`)
  long({ t: d.timeline.map((t) => t.text), c: d.covering, p: d.planB }, `day ${d.day}`)
}
for (const k of ['todo', 'verdict', 'problems', 'couldNotVerify', 'cuts', 'advisories', 'calendar', 'permits', 'rules']) long(trip[k], k)

// Whole numbers only: five digits inside a coordinate or a hash are not a train.
const isNum = (s) => /^(\d{5}|[A-Z0-9]{2}\d{3,4})$/.test(s)
const numbers = [...needles.keys()].filter(isNum)
const phrases = [...needles.keys()].filter((s) => !isNum(s))
const numRe = new RegExp(`(?<![\\w.#-])(${numbers.join('|')})(?![\\w.-])`, 'g')
// A date and a state in quotes on one line, as a test would write it, and both true.
const stays = new Map(trip.days.map((d) => [d.date, d.states]))
const when = /(20\d\d-\d\d-\d\d)[^\n]{0,40}?['"]([A-Z]{2})['"]/g
const hits = []
const scan = (text, where, data = false) => {
  for (const m of text.matchAll(when))
    if (stays.get(m[1])?.includes(m[2])) hits.push(`${where}: a day of the trip beside its state: ${m[1]} ${m[2]}`)
  for (const p of phrases) if (text.includes(p)) hits.push(`${where}: ${needles.get(p)}: "${p.slice(0, 50)}"`)
  if (!data)
    for (const m of text.matchAll(numRe))
      hits.push(`${where}: ${needles.get(m[1])}: ${text.slice(Math.max(0, m.index - 30), m.index + 25).replace(/\s+/g, ' ')}`)
}
const TEXT = /\.(m?js|ts|tsx|css|html|json|svg|webmanifest|md|txt|example|map)$/
const walk = (d) =>
  fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]))
let n = 0
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const published = new Set(
  ['tesseract.js/dist', 'tesseract.js-core', '@tesseract.js-data/eng/4.0.0_best_int', 'pdfjs-dist/legacy/build', 'pdfjs-dist/wasm']
    .map((d) => `node_modules/${d}`)
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isFile() ? [sha(`${d}/${x.name}`)] : []))),
)
for (const f of fs.existsSync('dist') ? walk('dist') : []) {
  if (f.endsWith('.bin')) {
    if (fs.readFileSync(f).subarray(0, 400).toString('latin1').includes('aawara')) hits.push(`${f} is not sealed`)
    continue
  }
  n++
  // The reader of PDFs has tables of letters by number. Only a file that is, byte for byte, the one from its package is let through.
  if (f.startsWith('dist/ocr/') && published.has(sha(f))) continue
  scan(fs.readFileSync(f).toString(TEXT.test(f) ? 'utf8' : 'latin1'), f, !TEXT.test(f) || /geo|relief|india|assets\/three-/.test(f))
}
const tracked = git('ls-files', '-co', '--exclude-standard').split('\n').filter(Boolean)
for (const f of tracked) {
  if (/^private\/|START-HERE|\.musafir$|^\.env($|\.(?!example))/.test(f)) hits.push(`git would take ${f}`)
  n++
  if (fs.existsSync(f)) scan(fs.readFileSync(f).toString(TEXT.test(f) ? 'utf8' : 'latin1'), f, !TEXT.test(f) || /package-lock|geo/.test(f))
}
for (const f of git('log', '--all', '--pretty=format:', '--name-only').split('\n'))
  if (/^private\/|START-HERE|\.musafir$/.test(f)) hits.push(`history holds ${f}`)
const past = git('log', '--all', '-p', '--no-color', '--', '.', ':(exclude)package-lock.json', ':(exclude)*geo*')
scan(past, 'git history')
const uniq = [...new Set(hits)]
console.log(`${needles.size} private strings, ${n} files and ${(past.length / 1e6).toFixed(1)} MB of history searched`)
console.log(uniq.length ? `LEAKS ${uniq.length}\n  ${uniq.slice(0, 40).join('\n  ')}` : 'NO LEAKS')
process.exit(uniq.length ? 1 : 0)
