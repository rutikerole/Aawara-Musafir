// node scripts/shot.mjs out.png "2027-01-02T13:10" /go /plan ... [--desk] [--pack file] [--full]
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const args = process.argv.slice(2)
const flag = (n) => {
  const i = args.indexOf(n)
  if (i < 0) return false
  args.splice(i, 1)
  return true
}
const val = (n, d) => {
  const i = args.indexOf(n)
  if (i < 0) return d
  const v = args[i + 1]
  args.splice(i, 2)
  return v
}
const desk = flag('--desk'),
  full = flag('--full'),
  pack = val('--pack', '.cache/test-trip.json'),
  port = val('--port', '4173'),
  wait = +val('--wait', 500),
  nopack = flag('--nopack')
const [out, when, ...paths] = args
let srv
try {
  await fetch(`http://localhost:${port}/`)
} catch {
  srv = spawn('npx', ['vite', 'preview', '--port', port, '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://localhost:${port}/`)
      break
    } catch {
      await new Promise((r) => setTimeout(r, 150))
    }
  }
}
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const size = desk ? { width: 1440, height: 860 } : { width: 390, height: 844 }
const ctx = await b.newContext({
  viewport: size,
  deviceScaleFactor: desk ? 1 : 2,
  hasTouch: !desk,
  isMobile: !desk,
  timezoneId: 'America/New_York',
  serviceWorkers: 'block',
})
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push(`pageerror ${e.message}`))
page.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
if (when !== 'now') await page.clock.install({ time: new Date(`${when}:00+05:30`) })
if (!nopack) {
  await page.goto(`http://localhost:${port}/go`)
  await page.setInputFiles('input[type=file] >> nth=0', pack)
  await page.waitForSelector('.tabs')
}
const shots = []
for (const p of paths) {
  await page.goto(`http://localhost:${port}${p}`)
  await page.waitForTimeout(wait)
  shots.push(await page.screenshot({ fullPage: full }))
}
await b.close()
srv?.kill()
const metas = await Promise.all(shots.map((s) => sharp(s).metadata()))
const H = Math.min(2400, Math.max(...metas.map((m) => m.height)))
let x = 0
const comps = []
for (const [i, s] of shots.entries()) {
  const h = Math.min(H, metas[i].height)
  comps.push({ input: await sharp(s).extract({ left: 0, top: 0, width: metas[i].width, height: h }).toBuffer(), left: x, top: 0 })
  x += metas[i].width + 24
}
await sharp({ create: { width: x - 24, height: H, channels: 3, background: '#888' } })
  .composite(comps)
  .png()
  .toBuffer()
  .then((b2) =>
    sharp(b2)
      .resize({ width: Math.min(x - 24, 2000) })
      .png()
      .toFile(out),
  )
console.log(out, errs.length ? `ERRORS:\n${[...new Set(errs)].join('\n')}` : 'no console errors')
