import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DIST, PORT } from '../../playwright.config'
import { expect, ist, PACK, readyOffline, test } from './kit'

/** The site changes on the server while the app is open on the phone. */
test('a new version waits politely, then opens when he says so, and his words are still there', async ({ page }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aawara-update-'))
  fs.cpSync(DIST, dir, { recursive: true })
  const srv = spawn('node', ['scripts/serve.mjs', '--port', String(PORT + 3), '--dir', dir], { stdio: 'ignore' })
  const at = `http://localhost:${PORT + 3}`
  try {
    await expect
      .poll(
        () =>
          fetch(at).then(
            (r) => r.ok,
            () => false,
          ),
        { timeout: 8000 },
      )
      .toBe(true)
    await page.clock.setSystemTime(ist('2027-01-05T21:00'))
    await page.goto(`${at}/go`)
    await page.setInputFiles('input[type=file] >> nth=0', PACK)
    await expect(page.locator('.tabs')).toBeVisible()
    await readyOffline(page)
    const print = () => page.evaluate(async () => (await (await fetch('/prints/RJ-s.webp')).arrayBuffer()).byteLength)
    const size = (c: string) => fs.statSync(path.join(DIST, 'prints', `${c}-s.webp`)).size
    expect(size('RJ')).not.toBe(size('MZ'))
    expect(await print()).toBe(size('RJ'))
    // Rajasthan is drawn again: other bytes under the same name.
    fs.copyFileSync(path.join(dir, 'prints/MZ-s.webp'), path.join(dir, 'prints/RJ-s.webp'))
    const sw = path.join(dir, 'sw.js')
    fs.writeFileSync(
      sw,
      fs
        .readFileSync(sw, 'utf8')
        .replace(/const V = '[^']+'/, "const V = 'newer'")
        .replace(/("\/prints\/RJ-s\.webp",)"[^"]+"/, '$1"redrawn0"'),
    )
    await page.goto(`${at}/journal/2027-01-05`)
    await page.getByLabel('Your thoughts').fill('Written on the old version.')
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
    await page.waitForTimeout(600)
    // nothing moved under his hands
    await expect(page.getByLabel('Your thoughts')).toHaveValue('Written on the old version.')
    await page.locator('.tabs a[href="/more"]').click()
    const loaded = page.waitForEvent('load')
    await page.getByRole('button', { name: 'A newer version is ready' }).click()
    await loaded
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).join())).toContain('core-newer')
    expect(await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('core-')).length)).toBe(1)
    expect(await print()).toBe(size('MZ'))
    await page.goto(`${at}/journal/2027-01-05`)
    await expect(page.getByLabel('Your thoughts')).toHaveValue('Written on the old version.')
  } finally {
    srv.kill()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
