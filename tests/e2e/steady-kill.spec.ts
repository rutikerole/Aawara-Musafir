import fs from 'node:fs'
import type { BrowserContext, Page } from '@playwright/test'
import { chromium } from '@playwright/test'
import { airplane, expect, ist, open, readyOffline, test } from './kit'
import { BASE, expectSaid, onDisk } from './steady-kit'

/** The phone kills the tab: no goodbye, no chance to save. The next window opens the same address. */
async function kill(context: BrowserContext, page: Page, to: string, when = '2027-01-05T21:00') {
  await page.close({ runBeforeUnload: false })
  const p = await context.newPage()
  await p.clock.setSystemTime(ist(when))
  await p.goto(to)
  return p
}
/** A picture of a real size, drawn by the browser itself: noise, so that it does not shrink to nothing. */
const picture = (page: Page, w: number, h: number, type = 'image/jpeg') =>
  page.evaluate(
    async ([w, h, type]) => {
      const c = new OffscreenCanvas(w as number, h as number)
      const g = c.getContext('2d') as OffscreenCanvasRenderingContext2D
      const tile = new ImageData(256, 256)
      crypto.getRandomValues(new Uint8Array(tile.data.buffer, 0, 65536))
      crypto.getRandomValues(new Uint8Array(tile.data.buffer, 65536, 65536))
      crypto.getRandomValues(new Uint8Array(tile.data.buffer, 131072, 65536))
      crypto.getRandomValues(new Uint8Array(tile.data.buffer, 196608, 65536))
      for (let i = 3; i < tile.data.length; i += 4) tile.data[i] = 255
      for (let x = 0; x < c.width; x += 256) for (let y = 0; y < c.height; y += 256) g.putImageData(tile, x, y)
      const b = await c.convertToBlob({ type: type as string, quality: 1 })
      const s = await new Promise<string>((ok) => {
        const r = new FileReader()
        r.onload = () => ok(r.result as string)
        r.readAsDataURL(b)
      })
      return s.slice(s.indexOf(',') + 1)
    },
    [w, h, type] as const,
  )
type Row = { id: string; type: string; size: number; page?: string }
type Entry = { id: string; text: string; photos: { fileId: string }[]; voice: { fileId: string; seconds: number }[] }
const DAY = '/journal/2027-01-05'

test('the tab dies while photos are coming in: each one is on the page, or he reads how many are missing', async ({
  page,
  context,
}, info) => {
  await open(page, '2027-01-05T21:00')
  const big = [1, 2, 3, 4, 5].map((i) => info.outputPath(`${i}.jpg`))
  const bytes = Buffer.from(await picture(page, 4000, 3000), 'base64')
  for (const f of big) fs.writeFileSync(f, bytes)
  await page.goto(DAY)
  await page.getByLabel('Your thoughts').fill('Five pictures of the ferry.')
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(big)
  await expect.poll(async () => (await onDisk<Row>(page, 'files')).length).toBeGreaterThan(0)
  const p = await kill(context, page, DAY)
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Five pictures of the ferry.')
  const shown = await p.locator('figure.mine').count()
  expect(shown).toBe((await onDisk<Row>(p, 'files')).length)
  expect(shown).toBeLessThan(5)
  await expect(p.locator('main')).toContainText(/did not arrive/)
  // Every picture on the page can really be looked at.
  for (const i of Array.from({ length: shown }, (_, i) => i))
    await expect
      .poll(() =>
        p
          .locator('figure.mine img')
          .nth(i)
          .evaluate((e) => (e as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0)
})

test('a photo of 20 MB becomes small, a broken one and one the phone cannot show are kept and named', async ({ page }, info) => {
  await open(page, '2027-01-05T21:00')
  const huge = Buffer.from(await picture(page, 5600, 4200), 'base64')
  expect(huge.length).toBeGreaterThan(20_000_000)
  await page.goto(DAY)
  const add = page.locator('input[type=file][accept="image/*"]')
  const file = info.outputPath('huge.jpg')
  fs.writeFileSync(file, huge)
  await add.setInputFiles(file)
  await expect.poll(async () => (await onDisk<Row>(page, 'files')).length, { timeout: 20_000 }).toBe(1)
  expect((await onDisk<Row>(page, 'files'))[0]?.size).toBeLessThan(5_000_000)
  await add.setInputFiles({
    name: 'IMG_1.heic',
    mimeType: 'image/heic',
    buffer: Buffer.concat([Buffer.from('\0\0\0\x18ftypheic'), Buffer.alloc(3000, 7)]),
  })
  await expectSaid(page, /cannot show/i)
  await add.setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: huge.subarray(0, 200) })
  await expect.poll(async () => (await onDisk<Row>(page, 'files')).length).toBe(3)
  await expectSaid(page, /cannot show/i)
  await add.setInputFiles({ name: 'empty.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) })
  await expectSaid(page, /empty/i)
  expect(await onDisk<Row>(page, 'files')).toHaveLength(3)
  await expect.poll(async () => (await onDisk<Entry>(page, 'journal'))[0]?.photos.length).toBe(3)
})

test('the tab dies in the moment he changes the plan: it is changed whole, or not at all', async ({ page, context }) => {
  await open(page, '2027-01-03T14:00')
  for (const wait of [0, 5, 20]) {
    await page.goto('/fix?why=late')
    const use = page.getByRole('button', { name: 'Change the plan to this' }).first()
    await expect(use).toBeVisible()
    const before = await onDisk<{ k: string; v: unknown }>(page, 'kv')
    const count = (rows: { k: string; v: unknown }[], k: string) => ((rows.find((r) => r.k === k)?.v as unknown[]) ?? []).length
    await use.evaluate((b, wait) => {
      ;(b as HTMLButtonElement).click()
      const end = performance.now() + wait
      while (performance.now() < end);
    }, wait)
    page = await kill(context, page, '/go', '2027-01-03T14:00')
    await expect(page.locator('.tabs')).toBeVisible()
    const after = await onDisk<{ k: string; v: unknown }>(page, 'kv')
    const [ops, past] = [count(after, 'ops') !== count(before, 'ops'), count(after, 'opsPast') !== count(before, 'opsPast')]
    expect(ops).toBe(past)
    if (ops) await page.goto('/plan')
  }
})

test('typing in airplane mode and killed at once, ten times: not one letter is lost', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  await readyOffline(page)
  await airplane(context)
  let words = ''
  await page.goto(DAY)
  for (let i = 0; i < 10; i++) {
    words += `${i} more words. `
    await page.getByLabel('Your thoughts').fill(words)
    page = await kill(context, page, DAY)
    await expect(page.getByLabel('Your thoughts')).toHaveValue(words)
  }
})

test('the microphone is refused: he reads how to allow it, and can go on writing', async ({ page }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto(DAY)
  await page.getByRole('button', { name: 'Speak' }).click()
  await expectSaid(page, /microphone/i)
  await expect(page.getByRole('button', { name: 'Speak' })).toBeVisible()
  await page.getByLabel('Your thoughts').fill('Then I write it.')
  await expect.poll(async () => (await onDisk<Entry>(page, 'journal'))[0]?.text).toBe('Then I write it.')
})

test('he goes to another site and back: the page the browser had put aside still saves what he types', async () => {
  // The small test browser does not have this memory. The whole one has, and so has a phone.
  const browser = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] })
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  await open(page, '2027-01-05T21:00')
  await page.goto(DAY)
  // Whether the page is put aside or starts anew is the browser's choice each time. His words must be there both ways,
  // and what he types next must be kept both ways. The test goes on until it has seen the page that was put aside.
  let cameBack = false
  for (let i = 1; i <= 12 && !cameBack; i++) {
    const words = `Before detour ${i}.`
    await page.getByLabel('Your thoughts').fill(words)
    await page.evaluate(() => {
      addEventListener('pageshow', (e) => Object.assign(window, { cameBack: e.persisted }))
    })
    await page.goto('/api/status')
    await page.goBack({ waitUntil: 'commit' })
    await expect(page.getByLabel('Your thoughts')).toHaveValue(words)
    cameBack = await page.evaluate(() => (window as { cameBack?: boolean }).cameBack === true)
    const after = `After detour ${i}.`
    await page.getByLabel('Your thoughts').fill(after)
    await expect.poll(async () => (await onDisk<Entry>(page, 'journal'))[0]?.text).toBe(after)
  }
  expect(cameBack).toBe(true)
  await browser.close()
})

test('water and money from a rehearsal are gone when it ends', async ({ page }) => {
  await open(page, '2026-12-30T10:00')
  await page.goto('/keep')
  await page.getByRole('button', { name: 'Go to that moment' }).click()
  await expect(page.locator('.rehearsal')).toBeVisible()
  await page.locator('.tabs .plus').click()
  await page.getByRole('button', { name: /^Water/ }).click()
  await page.getByLabel('Amount in rupees').fill('900')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await onDisk(page, 'money')).length).toBe(1)
  await page.keyboard.press('Escape')
  await page.locator('.rehearsal').click()
  await expect(page.locator('.rehearsal')).toHaveCount(0)
  await expect.poll(async () => [(await onDisk(page, 'money')).length, (await onDisk(page, 'body')).length]).toEqual([0, 0])
})

test('without signal, a clock that went back is noticed, and he can say that it is right', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  await readyOffline(page)
  await airplane(context)
  await page.goto('/go')
  await expect(page.locator('.app')).not.toContainText('clock went back')
  await page.clock.setSystemTime(ist('2027-01-04T09:00'))
  await page.goto('/go')
  await expect(page.locator('.app')).toContainText('clock went back 1 d 12 h')
  await page.getByRole('button', { name: 'The clock is right' }).click()
  await page.goto('/go')
  await expect(page.locator('.tabs')).toBeVisible()
  await expect(page.locator('.app')).not.toContainText('clock went back')
})
