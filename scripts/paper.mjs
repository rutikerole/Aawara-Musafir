// Prints the paper card of the real trip to private/paper-card.pdf. For a dead phone, and for when the site is not online.
// node scripts/paper.mjs   (needs a build in dist/)
import { spawn } from 'node:child_process'
import { chromium } from '@playwright/test'

const port = '4181'
const srv = spawn('npx', ['vite', 'preview', '--port', port, '--strictPort'], { stdio: 'ignore' })
const url = `http://localhost:${port}`
for (let i = 0; i < 60; i++) {
  if (await fetch(url).catch(() => null)) break
  await new Promise((r) => setTimeout(r, 150))
}
const b = await chromium.launch()
try {
  const page = await b.newPage({ serviceWorkers: 'block' })
  await page.goto(`${url}/go`)
  await page.setInputFiles('input[type=file] >> nth=0', 'private/trip.json')
  await page.waitForSelector('.tabs')
  await page.goto(`${url}/paper`)
  await page.waitForSelector('.sheet-a4 tr')
  await page.evaluate(() => document.fonts.ready)
  await page.pdf({ path: 'private/paper-card.pdf', preferCSSPageSize: true, printBackground: true })
  console.log('private/paper-card.pdf')
} finally {
  await b.close()
  srv.kill()
}
