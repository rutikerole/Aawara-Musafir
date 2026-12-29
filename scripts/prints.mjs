// Prints the 28 labels from the engine itself: node scripts/prints.mjs   (dev server on 5199)
import fs from 'node:fs'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const ORDER = 'RJ GJ MP CG TG MH GA KA KL TN AP OD WB JH BR UP HR PB HP UK SK ML AS AR NL MN TR MZ'.split(' ')
// The moment that says most about each place. Most are best just before the photograph opens.
const WHEN = {
  RJ: 0.27,
  GJ: 0.36,
  BR: 0.36,
  NL: 0.38,
  AP: 0.4,
  SK: 0.42,
  UK: 0.43,
  AR: 0.42,
  ML: 0.36,
  PB: 0.3,
  HR: 0.42,
  JH: 0.4,
  AS: 0.29,
  KA: 0.33,
  GA: 0.24,
}
const only = process.argv.slice(2)
fs.mkdirSync('public/prints', { recursive: true })
const work = async (list) => {
  const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
  const page = await (
    await b.newContext({ viewport: { width: 600, height: 800 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' })
  ).newPage()
  // Never the light version, whatever this machine's battery says.
  await page.addInitScript(() => Object.assign(navigator, { getBattery: async () => ({ level: 1, charging: true }) }))
  await page.goto('http://localhost:5199/')
  await page.waitForFunction(() => window.__world?.at > 0, null, { timeout: 20000 })
  await page.addStyleTag({ content: '.world-ui,.strike{display:none!important}' })
  await page.waitForTimeout(4500)
  for (const c of list) {
    await page.evaluate(
      (p) => {
        window.scrollTo(0, p * innerHeight * 4)
        window.__world.to(p, true)
      },
      ORDER.indexOf(c) + (WHEN[c] ?? 0.445),
    )
    await page.waitForTimeout(1500)
    const raw = await page.screenshot({ type: 'png' })
    await sharp(raw).resize(900, 1200).webp({ quality: 72, effort: 6, smartSubsample: true }).toFile(`public/prints/${c}.webp`)
    await sharp(raw).resize(240, 320).webp({ quality: 74, effort: 6 }).toFile(`public/prints/${c}-s.webp`)
  }
  await b.close()
}
const list = only.length ? only : ORDER
await Promise.all([work(list.filter((_, i) => i % 2 === 0)), work(list.filter((_, i) => i % 2 === 1))])
const kb = (re) =>
  (
    fs
      .readdirSync('public/prints')
      .filter((f) => re.test(f))
      .reduce((n, f) => n + fs.statSync(`public/prints/${f}`).size, 0) / 1024
  ).toFixed(0)
console.log(`${list.length} prints. large ${kb(/^..\.webp/)} KB, small ${kb(/-s/)} KB in all`)
