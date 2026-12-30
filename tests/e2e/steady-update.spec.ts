import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { BrowserContext, Page } from '@playwright/test'
import { DIST } from '../../playwright.config'
import { test as base, expect, ist, PACK, readyOffline } from './kit'
import { onDisk } from './steady-kit'

/** The real site behind a line that can break in the middle of a file, and that remembers what was asked for. */
interface Site {
  at: string
  asked: string[]
  /** Addresses that break off half way. */
  cut: Set<string>
  /** Answers to one address wait here until they are let go. */
  hold: (path: string) => () => void
  /** The next version of the app: other name, and these files with other bytes. */
  publish: (name: string, changed?: string[]) => void
}
const test = base.extend<{ site: Site }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright wants the braces
  site: async ({}, use) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aawara-line-'))
    fs.cpSync(DIST, dir, { recursive: true })
    // Whatever port is free: a server that somebody left running must not answer in place of this one.
    const behind = await new Promise<number>((ok) => {
      const probe = http.createServer().listen(0, () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => ok(port))
      })
    })
    const srv = spawn('node', ['scripts/serve.mjs', '--port', String(behind), '--dir', dir], { stdio: 'ignore' })
    const asked: string[] = []
    const cut = new Set<string>()
    const held = new Map<string, Promise<void>>()
    const line = http.createServer(async (q, r) => {
      const p = (q.url ?? '/').split('?')[0] ?? '/'
      asked.push(p)
      await held.get(p)
      const up = http.request({ port: behind, path: q.url, method: q.method, headers: q.headers }, async (a) => {
        r.writeHead(a.statusCode ?? 500, a.headers)
        if (!cut.has(p)) return void a.pipe(r)
        const body = Buffer.concat(await a.toArray())
        r.write(body.subarray(0, body.length / 2), () => r.destroy())
      })
      up.on('error', () => r.destroy())
      q.pipe(up)
    })
    await new Promise<void>((ok) => line.listen(0, ok))
    const at = `http://localhost:${(line.address() as { port: number }).port}`
    await expect
      .poll(() =>
        fetch(at)
          .then((r) => r.ok)
          .catch(() => false),
      )
      .toBe(true)
    const first = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8')
    await use({
      at,
      asked,
      cut,
      hold: (p) => {
        let go = () => {}
        held.set(p, new Promise<void>((ok) => (go = ok)))
        return () => {
          held.delete(p)
          go()
        }
      },
      publish: (name, changed = []) => {
        let sw = first.replace(/const V = '[^']+'/, `const V = '${name}'`)
        for (const f of changed) {
          fs.appendFileSync(path.join(dir, f), ' ')
          sw = sw.replace(new RegExp(`("${f.replace(/[.]/g, '\\.')}",)"[^"]+"`), `$1"${name}"`)
        }
        fs.writeFileSync(path.join(dir, 'sw.js'), sw)
      },
    })
    line.closeAllConnections()
    line.close()
    srv.kill()
    fs.rmSync(dir, { recursive: true, force: true })
  },
})
async function start(page: Page, site: Site) {
  await page.clock.setSystemTime(ist('2027-01-05T21:00'))
  await page.goto(`${site.at}/go`)
  await page.setInputFiles('input[type=file] >> nth=0', PACK)
  await expect(page.locator('.tabs')).toBeVisible()
  await readyOffline(page)
}
const cores = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('core-')).sort())
/** Looks for a newer version, and says when that attempt is over: kept, or given up. */
const look = (page: Page) =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    await reg?.update().catch(() => {})
    const w = reg?.installing
    if (!w) return reg?.waiting ? 'installed' : 'nothing'
    return new Promise<string>((ok) => {
      w.addEventListener('statechange', () => ok(w.state))
    })
  })
const opensWithoutSignal = async (context: BrowserContext, page: Page, site: Site) => {
  await context.setOffline(true)
  await page.goto(`${site.at}/tickets`)
  await expect(page.locator('main')).toContainText('Tickets')
  await context.setOffline(false)
}

test('an update that breaks off half way: the old version goes on, and the next try fetches only what is missing', async ({
  page,
  context,
  site,
}) => {
  await start(page, site)
  const before = await cores(page)
  site.publish('second', ['/icon.svg', '/manifest.webmanifest'])
  site.cut.add('/icon.svg')
  site.asked.length = 0
  expect(await look(page)).toBe('redundant')
  // What did not change is not paid for a second time.
  expect(site.asked.filter((p) => p.startsWith('/assets/') || p.startsWith('/fonts/'))).toEqual([])
  site.asked.length = 0
  await opensWithoutSignal(context, page, site)
  expect((await cores(page)).filter((k) => k !== 'core-second')).toEqual(before)
  site.cut.clear()
  expect(await look(page)).toBe('installed')
  // The app tries again by itself when the signal is back, so it may have been asked for twice. Nothing else was.
  expect([...new Set(site.asked.filter((p) => p !== '/sw.js' && !p.startsWith('/api/')))]).toEqual(['/icon.svg'])
  await page.goto(`${site.at}/more`)
  const loaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'A newer version is ready' }).click()
  await loaded
  await expect.poll(() => cores(page)).toEqual(['core-second'])
  await opensWithoutSignal(context, page, site)
})

test('he opens the second version while the third is still on its way: both can be opened without signal', async ({
  page,
  context,
  site,
}) => {
  await start(page, site)
  site.publish('second', ['/icon.svg'])
  expect(await look(page)).toBe('installed')
  site.publish('third', ['/icon.svg'])
  const go = site.hold('/icon.svg')
  site.asked.length = 0
  const third = look(page)
  await expect.poll(() => site.asked).toContain('/icon.svg')
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.postMessage({ type: 'use-new' }))
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated' &&
          !(await navigator.serviceWorker.getRegistration())?.waiting,
      ),
    )
    .toBe(true)
  go()
  expect(await third).toBe('installed')
  await page.goto(`${site.at}/more`)
  const loaded = page.waitForEvent('load')
  await page.getByRole('button', { name: 'A newer version is ready' }).click()
  await loaded
  await opensWithoutSignal(context, page, site)
  await expect.poll(() => cores(page)).toEqual(['core-third'])
})

test('the browser threw the copy of the app away: it is filled again as soon as there is signal, and until then he reads why', async ({
  page,
  context,
  site,
  quiet,
}) => {
  await start(page, site)
  const drop = () => page.evaluate(async () => Promise.all((await caches.keys()).map((k) => caches.delete(k))))
  await drop()
  await context.setOffline(true)
  await page.goto(`${site.at}/go`).catch(() => {})
  await expect(page.locator('body')).toContainText('Your pages and tickets are still on this phone')
  await expect(page.locator('a[href="tel:112"]')).toBeVisible()
  await context.setOffline(false)
  await page.goto(`${site.at}/go`)
  await expect(page.locator('.tabs')).toBeVisible()
  await readyOffline(page)
  await opensWithoutSignal(context, page, site)
  // The line that says the network is gone comes from the browser itself.
  quiet.splice(0, quiet.length, ...quiet.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)))
})

test('the first copy breaks off: it goes on by itself when the signal is back, without opening the app again', async ({
  page,
  context,
  site,
}) => {
  site.cut.add('/icon.svg')
  await page.clock.setSystemTime(ist('2027-01-05T21:00'))
  await page.goto(`${site.at}/go`)
  await page.setInputFiles('input[type=file] >> nth=0', PACK)
  await expect.poll(() => site.asked).toContain('/icon.svg')
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.installing ?? null)).toBeNull()
  site.cut.clear()
  await context.setOffline(true)
  await context.setOffline(false)
  await readyOffline(page)
  await opensWithoutSignal(context, page, site)
})

test('a page of the hotel Wi-Fi instead of the app is never kept as the app', async ({ page, site }) => {
  await start(page, site)
  const before = await cores(page)
  site.publish('second')
  // The server now answers with a document that belongs to another version.
  await page.context().route(`${site.at}/`, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Room number?</h1>' }))
  const state = await look(page)
  const kept = await page.evaluate(async () => (await (await caches.match('/', { cacheName: 'core-second' }))?.text()) ?? '')
  if (state !== 'installed') expect(await cores(page)).toEqual(expect.arrayContaining(before))
  expect(kept).not.toContain('Room number')
})

test('a version with a newer database while the old window is open and he is writing: nothing he types is lost', async ({
  page,
  context,
  site,
}) => {
  await start(page, site)
  await page.goto(`${site.at}/journal/2027-01-05`)
  await page.getByLabel('Your thoughts').fill('Before the newer window.')
  await expect.poll(async () => JSON.stringify(await onDisk(page, 'journal'))).toContain('Before the newer window.')
  const other = await context.newPage()
  await other.goto(`${site.at}/api/status`)
  const upgraded = await other.evaluate(
    () =>
      new Promise((ok) => {
        const r = indexedDB.open('aawara', 990)
        r.onupgradeneeded = () => r.result.createObjectStore('fromTheFuture')
        r.onsuccess = () => {
          r.result.close()
          ok('upgraded')
        }
        r.onblocked = () => setTimeout(() => ok('blocked'), 3000)
      }),
  )
  expect(upgraded).toBe('upgraded')
  await page.getByLabel('Your thoughts').fill('After the newer window.')
  await expect.poll(async () => JSON.stringify(await onDisk(page, 'journal'))).toContain('After the newer window.')
  await page.reload()
  await expect(page.getByLabel('Your thoughts')).toHaveValue('After the newer window.')
})
