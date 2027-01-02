/** How good the guesser of train-guess.mjs is on sentences it never saw. Prints; give a path as argument to keep the single guesses. */
import fs from 'node:fs'
import { chances } from '../src/ask/grams.ts'
import { WEIGHTS } from '../src/ask/guess-weights.ts'
import { EXTRA, findHeat, foldsOf, heldBack, ids, judge, load, train } from './train-guess.mjs'

const pc = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : 'none')
const isDanger = (id) => id.startsWith('danger')
const fits = (r, id) => r.id === id || (r.ok?.includes(id) ?? false)

/** From bare scores to a sorted list, as guess() gives it. */
const ranked = (list, heat) =>
  list.map(({ r, z }) => ({
    r,
    g: chances(z, heat)
      .map((p, i) => ({ id: ids[i], p }))
      .sort((a, b) => b.p - a.p),
  }))

function line(name, list) {
  const n = list.length
  const first = list.filter((x) => fits(x.r, x.g[0].id)).length
  const strict = list.filter((x) => x.r.id === x.g[0].id).length
  const three = list.filter((x) => x.g.slice(0, 3).some((g) => fits(x.r, g.id))).length
  console.log(
    `${name.padEnd(12)} n ${n}  top-1 ${pc(first, n)}${strict === first ? '' : ` (strict ${pc(strict, n)})`}  top-3 ${pc(three, n)}`,
  )
}
function trust(list) {
  for (const [lo, hi] of [
    [0.8, 1.01],
    [0.6, 0.8],
    [0.4, 0.6],
    [0, 0.4],
  ]) {
    const x = list.filter(({ g }) => g[0].p >= lo && g[0].p < hi)
    const mean = x.reduce((s, { g }) => s + g[0].p, 0) / (x.length || 1)
    console.log(
      `  p ${lo} to ${Math.min(1, hi)}: ${pc(x.length, list.length)} of all, says ${pc(mean, 1)}, right ${pc(x.filter((y) => fits(y.r, y.g[0].id)).length, x.length)}`,
    )
  }
  for (const t of [0.8, 0.6, 0.4]) {
    const x = list.filter(({ g }) => g[0].p > t)
    console.log(`  p over ${t}: ${pc(x.length, list.length)} of all, right ${pc(x.filter((y) => fits(y.r, y.g[0].id)).length, x.length)}`)
  }
}
function risk(list) {
  const sum = (g) => g.reduce((s, x) => (isDanger(x.id) ? s + x.p : s), 0)
  const yes = list.filter((x) => isDanger(x.r.id))
  const no = list.filter((x) => !isDanger(x.r.id))
  const first = (x) => isDanger(x.g[0].id)
  console.log(
    `  danger on top: found ${pc(yes.filter(first).length, yes.length)} of ${yes.length}, false alarms ${no.filter(first).length} of ${no.length}`,
  )
  for (const t of [0.15, 0.25, 0.35, 0.5]) {
    console.log(
      `  danger sum over ${t}: found ${pc(yes.filter((x) => sum(x.g) > t).length, yes.length)}, false alarms ${no.filter((x) => sum(x.g) > t).length}`,
    )
  }
}

function report(rows, packed) {
  const bare = heldBack(rows, foldsOf(rows))
  const cv = ranked(bare, packed.heat)
  console.log(`\nEach batch judged by a model that never saw it (best heat here ${findHeat(bare)})`)
  line('all', cv)
  for (const b of new Set(cv.map((x) => x.r.batch)))
    line(
      b,
      cv.filter((x) => x.r.batch === b),
    )
  for (const l of ['en', 'hi-en', 'hi', 'mr'])
    line(
      l,
      cv.filter((x) => x.r.lang === l),
    )
  trust(cv)
  risk(cv)
  const mixed = new Map()
  for (const { r, g } of cv) if (r.id !== g[0].id) mixed.set(`${r.id} > ${g[0].id}`, (mixed.get(`${r.id} > ${g[0].id}`) ?? 0) + 1)
  console.log(
    '  worst mix-ups:',
    [...mixed]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([k, n]) => `${k} ${n}`)
      .join(', '),
  )
  const own = ids.map((id) => {
    const all = cv.filter((x) => x.r.id === id)
    return [id, Math.round((100 * all.filter((x) => x.g[0].id === id).length) / all.length)]
  })
  console.log(
    '  weakest ids:',
    own
      .sort((a, b) => a[1] - b[1])
      .slice(0, 20)
      .map((x) => x.join(' '))
      .join(', '),
  )

  console.log('\nRows of the older tests, judged by a model without them')
  for (const b of EXTRA)
    line(
      b,
      ranked(
        judge(
          train(rows.filter((r) => !EXTRA.includes(r.batch))),
          rows.filter((r) => r.batch === b),
        ),
        packed.heat,
      ),
    )

  console.log('\nThe 150 of round 9 (second label counts too), judged by the model that ships')
  const dev = JSON.parse(fs.readFileSync(new URL('../tests/data/guess-dev.json', import.meta.url), 'utf8'))
  const seen = ranked(judge(packed, dev), packed.heat)
  line('round 9', seen)
  trust(seen)
  risk(seen)
  return { cv, seen }
}

const done = report(load(), WEIGHTS)
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(done))
