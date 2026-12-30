// Turns the photo editors' picks into web files and the credits list.
//   node scripts/photos.mjs fetch                 brings the originals home, one at a time
//   node scripts/photos.mjs sheet out.jpg [A|B]   every pick on one contact sheet, to be looked at before anything is used
//   node scripts/photos.mjs build                 writes public/photos and src/data/photos/photos.json
// Picks: src/data/photos/raw-a.json and raw-b.json. Originals are kept in .cache/photos/full, outside git.
// src/data/photos/no.json lists the ids that were looked at and turned down, with the reason.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const DIR = 'src/data/photos'
const FULL = '.cache/photos/full'
const read = (f, d) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : d)
const no = read(`${DIR}/no.json`, {})
const [mode, out, half] = process.argv.slice(2)
const picks = ['a', 'b'].filter((h) => !half || h === half.toLowerCase()).flatMap((h) => read(`${DIR}/raw-${h}.json`, []))
fs.mkdirSync(FULL, { recursive: true })

// Free licences that allow resizing and cropping. Anything else stops the build.
const FREE = /^(cc0|public domain|pd|cc[- ]by(-sa)?[- ][1-4]\.\d|cc[- ]by(-sa)?\b)/i
/** Commons asks tools to take its ready-made 3840 px copies and leave the huge originals alone. */
function address(p) {
  const m = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(\w\/\w\w\/([^/?]+))/.exec(p.original)
  return m && p.width > 3840 ? `${m[1]}/thumb/${m[2]}/3840px-${m[3]}` : p.original
}
const sleep = (ms) => new Promise((s) => setTimeout(s, ms))
/** The name holds the address it came from. An id can be given to another picture; then the old file must not pass for the new one. */
const nameOf = (p) => `${p.id}-${createHash('sha1').update(p.original).digest('hex').slice(0, 8)}`
async function original(p) {
  const f = path.join(FULL, `${nameOf(p)}${path.extname(new URL(p.original).pathname).toLowerCase() || '.jpg'}`)
  if (fs.existsSync(f) && fs.statSync(f).size > 20_000) return f
  let said = ''
  for (let k = 0; k < 7; k++) {
    const r = await fetch(address(p), { headers: { 'user-agent': 'photo-credits-tool/1.0 (personal, non-commercial)' } }).catch((e) => e)
    if (r.ok && r.headers.get('content-type')?.startsWith('image/')) {
      fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()))
      await sleep(700)
      return f
    }
    said = r.status ?? r.message
    await sleep(Math.min(60_000, Math.max(2500 * 2 ** k, 1000 * (Number(r.headers?.get('retry-after')) || 0))))
  }
  throw new Error(`could not fetch ${p.id}: ${said}`)
}
/** Changing the sizes or the limits below makes every picture again; then give this another name. */
const RECIPE = 'two'
/** Leaves, crowds and plates of silkworms weigh three times as much as a sky, and hide a lower quality far better. */
async function light(src, file, side, limit, qualities) {
  let made
  for (const quality of qualities) {
    made = await src
      .clone()
      .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 5, smartSubsample: true })
      .toBuffer({ resolveWithObject: true })
    if (made.data.length <= limit) break
  }
  fs.writeFileSync(file, made.data)
  return made.info
}
const each = async (list, f, hands = 1) => {
  const line = [...list]
  await Promise.all(
    Array.from({ length: hands }, async () => {
      for (let x = line.shift(); x; x = line.shift()) await f(x)
    }),
  )
}

if (mode === 'fetch') {
  const missed = []
  await each(picks, (p) => original(p).catch((e) => missed.push(e.message)))
  console.log(`${picks.length - missed.length} of ${picks.length} here`, missed.join('\n'))
} else if (mode === 'sheet') {
  const W = 300
  const cells = []
  await each(picks, async (p) => {
    const img = await sharp(await original(p), { limitInputPixels: false })
      .rotate()
      .resize(W, 225, { fit: 'contain', background: '#222' })
      .jpeg()
      .toBuffer()
    const t = `${p.id} · ${p.place}`.replace(/[<&]/g, ' ').slice(0, 48)
    cells.push({
      p,
      img,
      cap: Buffer.from(
        `<svg width="${W}" height="24"><rect width="100%" height="100%" fill="#111"/><text x="4" y="16" font-size="12" font-family="Helvetica" fill="${no[p.id] ? '#f66' : '#fff'}">${t}</text></svg>`,
      ),
    })
  })
  cells.sort((a, b) => picks.indexOf(a.p) - picks.indexOf(b.p))
  const n = 6
  await sharp({ create: { width: n * (W + 6), height: Math.ceil(cells.length / n) * 256, channels: 3, background: '#555' } })
    .composite(
      cells.flatMap((c, i) => [
        { input: c.img, left: (i % n) * (W + 6), top: Math.floor(i / n) * 256 },
        { input: c.cap, left: (i % n) * (W + 6), top: Math.floor(i / n) * 256 + 226 },
      ]),
    )
    .jpeg({ quality: 82 })
    .toFile(out)
  console.log(`${cells.length} picks on ${out}`)
} else if (mode === 'build') {
  fs.mkdirSync('public/photos', { recursive: true })
  const good = []
  // What each finished picture was made from, so an unchanged one is not made twice.
  const MADE = '.cache/photos/made.json'
  const made = read(MADE, {})
  await each(
    picks.filter((p) => !no[p.id]),
    async (p) => {
      if (!FREE.test(p.licence)) throw new Error(`${p.id}: licence "${p.licence}" is not on the list`)
      for (const k of ['author', 'page', 'place', 'alt']) if (!p[k]) throw new Error(`${p.id}: no ${k}`)
      const [l, s] = ['l', 's'].map((k) => `public/photos/${p.id}-${k}.webp`)
      const was = made[p.id]
      // "cut": left, top, width, height in the original, for a picture whose subject is small in too much sky
      const from = `${nameOf(p)} ${RECIPE}${p.cut ? ` ${p.cut}` : ''}`
      const same = was?.from === from && fs.existsSync(l) && fs.existsSync(s)
      const whole = same ? null : sharp(await original(p), { limitInputPixels: false }).rotate()
      const [left, top, width, height] = p.cut ?? []
      const src = p.cut ? whole?.extract({ left, top, width, height }) : whole
      const big = same ? was : await light(src, l, 2200, 600_000, [78, 68, 58, 50])
      if (!same) await light(src, s, 1100, 140_000, [70, 60, 50, 42])
      made[p.id] = { from, width: big.width, height: big.height }
      good.push({
        id: p.id,
        state: p.state,
        place: p.place,
        title: p.title,
        alt: p.alt,
        w: big.width,
        h: big.height,
        focal: p.focal,
        author: p.author,
        authorUrl: p.authorUrl,
        licence: p.licence,
        licenceUrl: p.licenceUrl,
        page: p.page,
        taken: p.taken,
      })
    },
    3,
  )
  fs.writeFileSync(MADE, JSON.stringify(made))
  good.sort((a, b) => picks.findIndex((p) => p.id === a.id) - picks.findIndex((p) => p.id === b.id))
  const keep = new Set(good.flatMap((g) => [`${g.id}-s.webp`, `${g.id}-l.webp`]))
  for (const f of fs.readdirSync('public/photos')) if (f.endsWith('.webp') && !keep.has(f)) fs.rmSync(`public/photos/${f}`)
  fs.writeFileSync(`${DIR}/photos.json`, `${JSON.stringify(good, null, 2)}\n`)
  const size = (s) =>
    (
      fs
        .readdirSync('public/photos')
        .filter((f) => f.endsWith(`-${s}.webp`))
        .reduce((n, f) => n + fs.statSync(`public/photos/${f}`).size, 0) / 1e6
    ).toFixed(1)
  const per = Object.groupBy(good, (g) => g.state)
  console.log(`${good.length} photos, ${Object.keys(per).length} states, small ${size('s')} MB, large ${size('l')} MB`)
} else console.log('fetch, sheet or build?')
