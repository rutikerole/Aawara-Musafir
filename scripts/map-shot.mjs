// node scripts/map-shot.mjs out.png "2027-01-16T13:00" [--desk] : the map far, near and at street level, on the draft trip.
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const args = process.argv.slice(2)
const desk = args.includes('--desk')
const [out, when, pack = 'private/trip.json'] = args.filter((a) => a !== '--desk')
const b = await chromium.launch()
const ctx = await b.newContext({
  viewport: desk ? { width: 1280, height: 760 } : { width: 390, height: 844 },
  deviceScaleFactor: desk ? 1 : 2,
  hasTouch: !desk,
  isMobile: !desk,
  serviceWorkers: 'block',
})
const page = await ctx.newPage()
const errs = new Set()
page.on('pageerror', (e) => errs.add(e.message))
page.on('console', (m) => m.type() === 'error' && errs.add(m.text()))
await page.clock.install({ time: new Date(`${when}:00+05:30`) })
await page.goto('http://localhost:5199/go')
await page.setInputFiles('input[type=file] >> nth=0', pack)
await page.waitForSelector('.tabs')
await page.goto('http://localhost:5199/map')
await page.clock.runFor(1500)
const shots = [await page.screenshot()]
await page.click('.map-tools button >> nth=0')
await page.clock.runFor(1500)
shots.push(await page.screenshot())
const c = await page.locator('.map canvas').boundingBox()
await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2)
await page.clock.runFor(300)
const more = page.locator('.map-card .row button')
if (await more.count()) {
  await more.first().click()
  await page.clock.runFor(1500)
  shots.push(await page.screenshot())
  await page.mouse.click(c.x + 30, c.y + 130)
  await page.clock.runFor(300)
}
await b.close()
const w = desk ? 1280 : 780
const h = desk ? 760 : 1688
await sharp({ create: { width: shots.length * (w + 16), height: h, channels: 3, background: '#777' } })
  .composite(shots.map((s, i) => ({ input: s, left: i * (w + 16), top: 0 })))
  .png()
  .toBuffer()
  .then((x) => sharp(x).resize({ width: 1800 }).toFile(out))
console.log(out, shots.length, errs.size ? [...errs].join('\n') : 'clean')
