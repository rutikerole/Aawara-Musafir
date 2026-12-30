// Prints the 28 labels from the engine itself: node scripts/prints.mjs [XX YY ...]   (dev server on 5199)
// Four of each: upright and wide, and a small one of both that comes first on a slow line.
import fs from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'
import { bestOf } from '../src/world/shots.ts'

const ORDER = 'RJ GJ MP CG TG MH GA KA KL TN AP OD WB JH BR UP HR PB HP UK SK ML AS AR NL MN TR MZ'.split(' ')
const only = process.argv.slice(2)
fs.mkdirSync('public/prints', { recursive: true })
/** Where he stands across the picture, in hundredths. The first paint lays the flat print so that he does not move. */
const stands = {}
const work = async (list, wide) => {
  const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
  const viewport = wide ? { width: 1408, height: 640 } : { width: 600, height: 800 }
  const page = await (await b.newContext({ viewport, deviceScaleFactor: wide ? 1 : 1.5, serviceWorkers: 'block' })).newPage()
  // Never the light version, whatever this machine's battery says.
  await page.addInitScript(() => Object.assign(navigator, { getBattery: async () => ({ level: 1, charging: true }) }))
  await page.goto(`${process.env.AW_DEV ?? 'http://localhost:5199'}/`)
  await page.waitForFunction(() => window.__world?.at > 0 && !document.querySelector('.strike'), null, { timeout: 20000 })
  await page.addStyleTag({ content: '.world-ui{display:none!important}' })
  for (const c of list) {
    const x = await page.evaluate(async (p) => {
      const w = window.__world
      window.scrollTo(0, p * innerHeight * 4)
      w.to(p, true)
      w.printAll()
      await new Promise((r) => setTimeout(r, 1100))
      return ((w.him.left + w.him.right) / 2 / innerWidth) * 100
    }, ORDER.indexOf(c) + bestOf(c))
    const raw = await page.screenshot({ type: 'png' })
    if (wide) {
      await sharp(raw).webp({ quality: 64, effort: 6, smartSubsample: true }).toFile(`public/prints/${c}-w.webp`)
      await sharp(raw).resize(800, 364).webp({ quality: 46, effort: 6, smartSubsample: true }).toFile(`public/prints/${c}-ws.webp`)
      continue
    }
    stands[c] = Math.round(x)
    await sharp(raw).resize(900, 1200).webp({ quality: 72, effort: 6, smartSubsample: true }).toFile(`public/prints/${c}.webp`)
    await sharp(raw).resize(480, 640).webp({ quality: 46, effort: 6, smartSubsample: true }).toFile(`public/prints/${c}-s.webp`)
  }
  await b.close()
}
const list = only.length ? only : ORDER
await Promise.all([work(list, false), work(list, true)])
const boot = fs.readFileSync('public/boot.js', 'utf8')
fs.writeFileSync(
  'public/boot.js',
  boot.replace(/'([A-Z]{2})\|([^|]+)\|\d+\|/g, (all, c, own) => (c in stands ? `'${c}|${own}|${stands[c]}|` : all)),
)
const kb = (re) =>
  (
    fs
      .readdirSync('public/prints')
      .filter((f) => re.test(f))
      .reduce((n, f) => n + fs.statSync(`public/prints/${f}`).size, 0) / 1024
  ).toFixed(0)
console.log(
  `${list.length} prints. large ${kb(/^..\.webp/)} KB, small ${kb(/-s/)} KB, wide ${kb(/-w\./)} KB, wide and small ${kb(/-ws/)} KB in all`,
)
