import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { DIST, PORT } from '../../playwright.config'
import { expect, ist, PACK, readyOffline, test } from './kit'

/**
 * His phone holds the only copy of his pictures, tickets and words. So the version that is live today is opened with a full trip,
 * the new one takes its place, and every single record is compared. Then the old one comes back, as it would on a bad day.
 * AW_OLD names the build that is live: `node scripts/old-build.mjs` makes it from the tag of the last good release.
 */
const OLD = process.env.AW_OLD ?? '.cache/live-base'
const REAL = 'private/trip.json'
const trip = fs.existsSync(REAL) ? { ...PACK, buffer: fs.readFileSync(REAL) } : PACK
const PICTURE = fs.readFileSync('public/icon-512.png')
/** A second long, one colour. Enough for the shelf to keep it as a film. */
const CLIP = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(40_000, 7)])

/** Puts a build where the server looks, the way a release does. The number of the version is new each time. */
function release(dist: string, dir: string, name: string) {
  // Whole first, then in its place. A host never serves half a release either.
  const next = `${dir}-next`
  fs.rmSync(next, { recursive: true, force: true })
  fs.cpSync(dist, next, { recursive: true })
  const sw = path.join(next, 'sw.js')
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const V = '[^']+'/, `const V = '${name}'`))
  fs.rmSync(`${dir}-was`, { recursive: true, force: true })
  fs.renameSync(dir, `${dir}-was`)
  fs.renameSync(next, dir)
  fs.rmSync(`${dir}-was`, { recursive: true, force: true })
}

/** Every record of every box on this phone, files as fingerprints. */
const everything = (page: Page) =>
  page.evaluate(async () => {
    const mark = async (x: unknown): Promise<unknown> => {
      if (x instanceof Blob) {
        const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await x.arrayBuffer()))
        return `blob ${x.size} ${[...h.slice(0, 12)].map((b) => b.toString(16)).join('')}`
      }
      if (Array.isArray(x)) return Promise.all(x.map(mark))
      if (x && typeof x === 'object')
        return Object.fromEntries(
          await Promise.all(
            Object.entries(x)
              .sort(([a], [b]) => (a < b ? -1 : 1))
              .map(async ([k, v]) => [k, await mark(v)]),
          ),
        )
      return x
    }
    const all: Record<string, string> = {}
    for (const { name } of await indexedDB.databases()) {
      const d = await new Promise<IDBDatabase>((ok, no) => {
        const r = indexedDB.open(name as string)
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      })
      for (const s of [...d.objectStoreNames]) {
        const store = d.transaction(s).objectStore(s)
        const [keys, rows] = await Promise.all(
          [store.getAllKeys(), store.getAll()].map(
            (r) => new Promise<unknown[]>((ok) => ((r as IDBRequest).onsuccess = () => ok((r as IDBRequest).result))),
          ),
        )
        for (const [i, k] of (keys as unknown[]).entries()) all[`${name}/${s}/${k}`] = JSON.stringify(await mark(rows?.[i]))
      }
      d.close()
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) as string
      all[`local/${k}`] = localStorage.getItem(k) as string
    }
    return all
  })
/** What may change by itself: the clock marks, the second copy, and which day's card he has seen. */
const LIVELY = /^local\/(aawara\.clock|aawara\.boat\.|aw\.)|\/kv\/(ballast|opsAt)$/
function same(before: Record<string, string>, after: Record<string, string>, when: string) {
  const lost = Object.keys(before).filter((k) => !LIVELY.test(k) && after[k] !== before[k])
  expect(lost, `records lost or changed ${when}`).toEqual([])
}

/** The page he wrote on the first day. On a later day it opens to be read. */
async function words(page: Page) {
  const [write, read] = [page.getByLabel('Your thoughts'), page.getByText('बस आली.')]
  await expect(write.or(read).first()).toBeVisible()
  if (await write.count()) await expect(write).toHaveValue(/बस आली/)
  else await expect(read.first()).toBeVisible()
}

async function fill(page: Page, at: string) {
  await page.goto(`${at}/go`)
  await page.setInputFiles('input[type=file] >> nth=0', trip)
  await expect(page.locator('.tabs')).toBeVisible()
  // The first ride: a number, a stop, an hour, a file.
  await page.goto(`${at}/tickets`)
  await page.locator('a[href^="/tickets/"]').first().click()
  const ticket = new URL(page.url()).pathname
  await page.getByLabel(/PNR/).first().fill('UPG4567890')
  await page.setInputFiles('input[type=file] >> nth=0', { name: 'ticket.png', mimeType: 'image/png', buffer: PICTURE })
  await expect(page.locator('.file, .files img, .files a').first()).toBeVisible()
  // Words of today, and a picture on the page.
  await page.goto(`${at}/journal/2026-12-31`)
  await page.getByLabel('Your thoughts').fill('The bus is late and I do not mind. बस आली.')
  await page.setInputFiles('input[type=file] >> nth=0', { name: 'me.png', mimeType: 'image/png', buffer: PICTURE })
  await page.waitForTimeout(900)
  // The rest straight into the box, as three weeks on the road would leave it.
  await page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('aawara')
      r.onsuccess = () => ok(r.result)
    })
    const t = d.transaction(['money', 'body', 'checks', 'papers', 'files', 'journal', 'journalRevs', 'kv'], 'readwrite')
    const now = Date.now()
    for (let i = 0; i < 60; i++)
      t.objectStore('money').put({ at: now - i * 7e6, amount: 40 + i, tag: 'Food', note: `tea ${i}`, cash: true })
    for (let i = 0; i < 60; i++) t.objectStore('body').put({ at: now - i * 6e6, kind: 'water', value: 1 })
    for (let i = 0; i < 40; i++) t.objectStore('checks').put({ id: `pack.upgrade${i}`, at: now })
    t.objectStore('papers').put({ id: 'p1', label: 'Aadhaar', number: 'TEST 0000', fileIds: ['f1'], updatedAt: now })
    for (let i = 0; i < 12; i++) {
      const blob = new Blob([new Uint8Array(300_000).fill(i)], { type: 'image/jpeg' })
      t.objectStore('files').put({ id: `f${i}`, name: `p${i}.jpg`, type: 'image/jpeg', size: blob.size, addedAt: now, blob })
    }
    for (let i = 1; i < 12; i++) {
      const id = `2026-12-${String(i + 10)}`
      const photos = [{ fileId: `f${i}`, caption: `picture ${i}` }]
      t.objectStore('journal').put({
        id,
        day: -20 + i,
        states: ['MH'],
        text: `Page ${i}. `.repeat(200),
        title: `Day ${i}`,
        mood: 3,
        photos,
        voice: [],
        rev: 2,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      })
      t.objectStore('journalRevs').put({ entryId: id, rev: 1, at: now, text: 'before', title: '' })
    }
    t.objectStore('kv').put({ k: 'beds', v: { 2: { name: 'Hotel Sample', phone: '0800', date: '2027-01-01' } } })
    await new Promise((ok) => (t.oncomplete = ok))
    d.close()
  })
  // A journey of his own, with something seen, and his record.
  await page.goto(`${at}/new`)
  await page.locator('textarea').fill('Goa 3 days then Hampi 2 days')
  await page.getByRole('button', { name: 'Make my journey' }).click()
  await page.getByRole('button', { name: 'Yes, plan it' }).click()
  await page.getByRole('button', { name: 'Start this journey' }).click()
  await expect(page).toHaveURL(/\/j\//)
  await page.locator('.j-sight').first().click()
  await expect(page.locator('.j-sight.done')).toHaveCount(1)
  const j = new URL(page.url()).pathname
  await page.evaluate(
    async ({ clip, id }) => {
      const d = await new Promise<IDBDatabase>((ok) => {
        const r = indexedDB.open('aawara-shelf')
        r.onsuccess = () => ok(r.result)
      })
      const t = d.transaction('proof', 'readwrite')
      for (const [kind, type] of [
        ['photo', 'image/jpeg'],
        ['video', 'video/webm'],
      ]) {
        const blob = new Blob([new Uint8Array(clip)], { type })
        t.objectStore('proof').put({
          id: `${kind}-1`,
          journey: id,
          code: 'GA',
          kind,
          at: Date.now(),
          spot: null,
          station: 'Madgaon',
          name: `${kind}`,
          type,
          size: blob.size,
          sha: 'x',
          blob,
          thumb: null,
        })
      }
      await new Promise((ok) => (t.oncomplete = ok))
      d.close()
    },
    { clip: [...CLIP.subarray(0, 4000)], id: j.split('/')[2] },
  )
  return { j, ticket }
}
async function update(page: Page, at: string, name: string) {
  // On a busy machine the first look can find the server still putting its files down. The phone looks again too.
  const t0 = Date.now()
  await expect
    .poll(
      async () => {
        const r = await page
          .evaluate(async () => {
            const g = await navigator.serviceWorker.getRegistration()
            if (!g) return 'no registration'
            const st = `${g.installing?.state}/${g.waiting?.state}/${g.active?.state}`
            return g.update().then(
              () => 'yes',
              (e) => `${e} [${st}]`,
            )
          })
          .catch((e) => `page: ${String(e).slice(0, 200)}`)
        if (r !== 'yes') console.log(name, Date.now() - t0, r)
        return r
      },
      { timeout: 20_000 },
    )
    .toBe('yes')
  await page.goto(`${at}/more`)
  const ready = page.getByRole('button', { name: 'A newer version is ready' })
  await ready.waitFor()
  // From here on only the app itself loads the page again.
  const loaded = page.waitForEvent('load')
  await ready.click()
  await loaded
  await page.waitForLoadState('load')
  await expect
    .poll(() => page.evaluate(async () => (await caches.keys()).join()).catch(() => ''), { timeout: 20_000 })
    .toContain(`core-${name}`)
}

for (const [say, hour, off] of [
  ['before he leaves, in the afternoon', '2026-12-31T16:30', 5],
  ['in the middle of the night, on the bus', '2026-12-31T23:10', 7],
  ['on the road, in the middle of a day', '2027-01-03T12:40', 9],
] as const)
  test(`from the live version to this one, and back: ${say}`, async ({ page }) => {
    test.setTimeout(150_000)
    expect(fs.existsSync(path.join(OLD, 'index.html')), `the live build has to lie in ${OLD}: node scripts/old-build.mjs`).toBe(true)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aawara-upgrade-'))
    release(OLD, dir, 'old')
    const port = PORT + off
    const srv = spawn('node', ['scripts/serve.mjs', '--port', String(port), '--dir', dir], { stdio: 'ignore' })
    const at = `http://localhost:${port}`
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
      await page.clock.setSystemTime(ist(hour))
      const { j, ticket } = await fill(page, at)
      await page.goto(`${at}/go`)
      await readyOffline(page)
      await page.waitForTimeout(700)
      const before = await everything(page)
      expect(Object.keys(before).length).toBeGreaterThan(200)
      const headline = await page.locator('h1').first().innerText()

      release(DIST, dir, 'new')
      await update(page, at, 'new')
      await page.goto(`${at}/go`)
      await expect(page.locator('h1').first()).toHaveText(headline)
      await page.waitForTimeout(900)
      same(before, await everything(page), 'by the update')

      // The new version fetches the photographs of his journeys by itself while there is signal.
      // One comes after the other, so a slow machine can have a pause in it: three looks with nothing new.
      let had = -1
      let calm = 0
      await expect
        .poll(
          async () => {
            const n = await page.evaluate(async () => (await (await caches.open('world')).keys()).length)
            calm = n > 0 && n === had ? calm + 1 : 0
            had = n
            return calm >= 2
          },
          { timeout: 30_000, intervals: [1500] },
        )
        .toBe(true)
      // Everything is there to look at, too, and without a signal.
      await page.context().setOffline(true)
      await page.goto(`${at}${ticket}`)
      await expect(page.getByLabel(/PNR/).first()).toHaveValue('UPG4567890')
      await page.goto(`${at}/journal/2026-12-31`)
      await words(page)
      await expect(page.locator('main img[src^="blob:"]').first()).toBeVisible()
      await page.goto(`${at}${j}`)
      await expect(page.locator('.j-sight.done')).toHaveCount(1)
      await page.goto(`${at}/money`)
      await expect(page.locator('main')).toContainText('₹99')
      await page.context().setOffline(false)

      // A bad day: the old version is put back. It opens, and nothing has gone.
      release(OLD, dir, 'back')
      await update(page, at, 'back')
      await page.goto(`${at}/go`)
      await expect(page.locator('h1').first()).toHaveText(headline)
      await page.waitForTimeout(700)
      same(before, await everything(page), 'by going back')
      await page.goto(`${at}/journal/2026-12-31`)
      await words(page)

      if (off !== 9) return
      // On the new version again he moves the plan, and then the bad day comes. The old version has to open what the new one wrote.
      release(DIST, dir, 'again')
      await update(page, at, 'again')
      await page.goto(`${at}/change`)
      await page.locator('.ask-line input[type=text]').fill('I am ill, one more day here')
      await page.keyboard.press('Enter')
      await page.getByRole('button', { name: 'Look and save' }).click()
      await page.getByRole('button', { name: 'Save the new plan' }).click()
      await expect(page.locator('.toast')).toContainText('Saved')
      await page.waitForTimeout(700)
      const moved = await everything(page)
      release(OLD, dir, 'back2')
      await update(page, at, 'back2')
      for (const p of ['/go', '/plan', '/tickets', '/map', '/lists', '/money', '/paper']) {
        await page.goto(`${at}${p}`)
        await expect(page.locator('main')).toBeVisible()
        await expect(page.locator('main')).not.toContainText('This screen broke')
      }
      await page.goto(`${at}${ticket}`)
      await expect(page.getByLabel(/PNR/).first()).toHaveValue('UPG4567890')
      await page.waitForTimeout(700)
      same(moved, await everything(page), 'by going back with a changed plan')
    } finally {
      srv.kill()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
