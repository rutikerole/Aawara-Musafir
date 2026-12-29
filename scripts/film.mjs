// node scripts/film.mjs out.png [--desk] [--path /] : the first eight seconds and the first steps, as a strip of frames.
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const args = process.argv.slice(2)
const desk = args.includes('--desk')
const i = args.indexOf('--path')
const path = i < 0 ? '/' : args.splice(i, 2)[1]
const [out] = args.filter((a) => a !== '--desk')
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const vp = desk ? { width: 1280, height: 720 } : { width: 390, height: 844 }
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: !desk, isMobile: !desk, serviceWorkers: 'block' })
const page = await ctx.newPage()
const errs = new Set()
page.on('pageerror', (e) => errs.add(e.message))
page.on('console', (m) => m.type() === 'error' && errs.add(m.text()))
const shots = []
const t0 = Date.now()
const snap = async (tag) =>
  shots.push([`${tag} ${((Date.now() - t0) / 1000).toFixed(1)}s`, await page.screenshot({ type: 'jpeg', quality: 88 })])
await page.goto(`http://localhost:5199${path}`)
for (let k = 0; k < 7; k++) {
  await snap('t')
  await page.waitForTimeout(k < 5 ? 330 : 700)
}
await page.waitForTimeout(900)
await snap('open')
const H = vp.height
for (const u of [0.3, 0.44, 0.55, 0.62, 0.78, 0.98, 1.2]) {
  await page.evaluate((y) => window.scrollTo(0, y), u * 3.6 * H)
  await page.waitForTimeout(1000)
  await snap(`u${u}`)
}
await page.click('.matchbox')
await page.waitForTimeout(1200)
await snap('box')
await page.click('.labels button >> nth=9')
await page.waitForTimeout(500)
await snap('mine')
await b.close()
const w = desk ? 480 : 250
const h = Math.round((w * vp.height) / vp.width)
const cols = desk ? 4 : 8
await sharp({ create: { width: cols * (w + 6), height: Math.ceil(shots.length / cols) * (h + 6), channels: 3, background: '#666' } })
  .composite(
    await Promise.all(
      shots.map(async ([, s], k) => ({
        input: await sharp(s).resize(w, h).toBuffer(),
        left: (k % cols) * (w + 6),
        top: Math.floor(k / cols) * (h + 6),
      })),
    ),
  )
  .png()
  .toFile(out)
console.log(shots.map((s) => s[0]).join(' | '), errs.size ? `\nERRORS ${[...errs].join('\n')}` : '\nno errors')
