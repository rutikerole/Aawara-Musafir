// node scripts/world-shot.mjs out.png [--desk] [--cols 7] RJ GJ@0.5 ...   A contact sheet of places, straight from the engine.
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
  return args.splice(i, 2)[1]
}
const desk = flag('--desk'),
  cols = +val('--cols', desk ? 3 : 7),
  port = val('--port', '5199'),
  w = +val('--w', desk ? 640 : 300)
const out = args.shift()
const ORDER = 'RJ GJ MP CG TG MH GA KA KL TN AP OD WB JH BR UP HR PB HP UK SK ML AS AR NL MN TR MZ'.split(' ')
const list = args.length ? args : ORDER
let srv
const up = async () => {
  try {
    return (await fetch(`http://localhost:${port}/`)).ok
  } catch {
    return false
  }
}
if (!(await up())) {
  srv = spawn('npx', ['vite', '--port', port, '--strictPort'], { stdio: 'ignore' })
  while (!(await up())) await new Promise((r) => setTimeout(r, 150))
}
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const page = await (
  await b.newContext({
    viewport: desk ? { width: 1280, height: 720 } : { width: 390, height: 780 },
    deviceScaleFactor: desk ? 1 : 1.5,
    serviceWorkers: 'block',
  })
).newPage()
const errs = new Set()
page.on('pageerror', (e) => errs.add(`pageerror ${e.message}`))
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errs.add(m.text().slice(0, 700)))
await page.goto(`http://localhost:${port}/?at=0.3&debug`)
await page.waitForFunction(() => window.__world, null, { timeout: 20000 }).catch(() => {})
await page.waitForTimeout(700)
const shots = []
for (const x of list) {
  const [c, u = '0.38'] = x.split('@')
  await page.evaluate(([p]) => window.__world?.to(p, true), [ORDER.indexOf(c) + +u])
  await page.waitForTimeout(420)
  shots.push(
    await sharp(await page.screenshot({ type: 'jpeg', quality: 90 }))
      .resize({ width: w })
      .toBuffer(),
  )
}
const stats = await page.evaluate(() => window.__world?.stats?.())
await b.close()
if (srv) srv.kill()
const h = (await sharp(shots[0]).metadata()).height
await sharp({ create: { width: cols * (w + 6), height: Math.ceil(shots.length / cols) * (h + 6), channels: 3, background: '#222' } })
  .composite(shots.map((s, i) => ({ input: s, left: (i % cols) * (w + 6), top: Math.floor(i / cols) * (h + 6) })))
  .png()
  .toFile(out)
console.log(out, JSON.stringify(stats ?? null), errs.size ? `\n${[...errs].join('\n')}` : 'clean')
