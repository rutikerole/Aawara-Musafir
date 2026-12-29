import { createCipheriv, randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { fixture } from '../fixture'
import { airplane, expect, ist, open, PACK, readyOffline, test } from './kit'

const ROUTES = [
  '/go',
  '/map',
  '/plan',
  '/plan/3',
  '/plan/28',
  '/truth',
  '/fix?why=late',
  '/tickets',
  '/tickets/T3',
  '/journal',
  '/body',
  '/money',
  '/lists',
  '/permits',
  '/more',
  '/keep',
  '/keep/sync',
  '/paper',
  '/help',
  '/help/missed-train',
  '/papers',
  '/rules',
]

test('after one visit, every page opens in airplane mode, even from a cold start', async ({ page, context }) => {
  await open(page, '2027-01-02T13:10')
  await readyOffline(page)
  await airplane(context)
  await page.close()
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-02T13:10'))
  for (const r of ROUTES) {
    await p.goto(r)
    await expect(p.locator('main')).toBeVisible()
    await expect(p.locator('main')).not.toContainText('This match is burnt')
    await expect.poll(async () => (await p.locator('main').innerText()).length, { message: r }).toBeGreaterThan(12)
  }
  // emergency numbers dial
  await p.goto('/help')
  await expect(p.locator('a[href="tel:112"]').first()).toBeVisible()
  await expect(p.locator('a[href="tel:139"]').first()).toBeVisible()
})

test('it can be installed', async ({ page, request }) => {
  await page.goto('/go')
  const m = await (await request.get('/manifest.webmanifest')).json()
  expect(m.start_url).toBe('/go')
  expect(m.display).toBe('standalone')
  for (const i of m.icons) expect((await request.get(i.src)).ok(), i.src).toBe(true)
  expect(m.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true)
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  await readyOffline(page)
})

test('a page written in airplane mode survives a killed tab', async ({ page, context }) => {
  await open(page, '2027-01-04T22:10')
  await readyOffline(page)
  await airplane(context)
  await page.goto('/journal/2027-01-04')
  const words = `The guard shared his tea. ${'It was raining on the tin roof. '.repeat(30)}End.`
  await page.getByLabel('Your thoughts').fill(words)
  // killed at once: no blur, no goodbye
  await page.close({ runBeforeUnload: false })
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-04T22:12'))
  await p.goto('/journal/2027-01-04')
  await expect(p.getByLabel('Your thoughts')).toHaveValue(words)
})

test('writing goes on when the phone is full', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  const cdp = await context.newCDPSession(page)
  const used = await page.evaluate(async () => (await navigator.storage.estimate()).usage ?? 0)
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: 'http://localhost:4173', quotaSize: used + 1000 })
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('Nothing left on this phone but these words.')
  await page.waitForTimeout(900)
  await page.close()
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-05T21:05'))
  await p.goto('/journal/2027-01-05')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Nothing left on this phone but these words.')
})

test('a written day burns its match, and only that one', async ({ page }) => {
  await open(page, '2027-01-14T21:00')
  await page.goto('/journal')
  await expect(page.locator('.burnt-box')).toContainText('0 matches burnt')
  await page.goto('/journal/2027-01-14')
  await page.getByLabel('Your thoughts').fill('The other half of the orange.')
  await page.waitForTimeout(700)
  await page.goto('/journal')
  await expect(page.locator('.burnt-box')).toContainText('1 match burnt')
  // a day that has not come yet cannot be opened, a missed one can still be written
  await expect(page.locator('.burnt-box-in > *')).toHaveCount(28)
  await expect(page.locator('.burnt-box-in > a')).toHaveCount(15)
})

test('a broken backup is refused and nothing on the phone changes', async ({ page }) => {
  await open(page, '2027-01-06T20:00')
  await page.goto('/journal/2027-01-06')
  await page.getByLabel('Your thoughts').fill('Before the bad backup.')
  await page.waitForTimeout(700)
  await page.goto('/keep')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()])
  const fs = await import('node:fs')
  const good = fs.readFileSync(await dl.path())
  const cut = good.subarray(0, Math.floor(good.length * 0.4))
  const input = page.locator('label', { hasText: 'Bring a backup back' }).locator('input')
  await input.setInputFiles({ name: 'broken.aawara', mimeType: 'application/octet-stream', buffer: cut })
  await expect(page.locator('main')).toContainText(/damaged|broken|not whole|incomplete|cut/i)
  await page.goto('/journal/2027-01-06')
  await expect(page.getByLabel('Your thoughts')).toHaveValue('Before the bad backup.')
})

test('a whole backup brings everything back on an empty phone', async ({ page, browser }) => {
  await open(page, '2027-01-06T20:00')
  await page.goto('/journal/2027-01-06')
  await page.getByLabel('Your thoughts').fill('Carry me over.')
  await page.waitForTimeout(700)
  await page.goto('/keep')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Back up everything' }).click()])
  const path = await dl.path()
  const other = await browser.newContext()
  const p = await other.newPage()
  await p.clock.setSystemTime(ist('2027-01-06T20:30'))
  await p.goto('http://localhost:4173/go')
  await p.setInputFiles('input[type=file] >> nth=1', path)
  await p
    .getByRole('button', { name: /bring|restore|put/i })
    .first()
    .click()
  await expect(p.locator('.tabs')).toBeVisible()
  await p.goto('http://localhost:4173/journal/2027-01-06')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Carry me over.')
  await other.close()
})

test('missing the train on day 3 leads to a plan that works, and can be undone', async ({ page }) => {
  await open(page, '2027-01-02T14:20')
  await page.goto('/fix?why=late')
  const choice = page.getByRole('button', { name: 'Change the plan to this' }).first()
  await expect(choice).toBeVisible()
  await choice.click()
  await expect(page).toHaveURL(/\/plan$/)
  await expect(page.locator('.changed')).toContainText('27 Jan')
  await expect(page.locator('.road')).toContainText('A lost day')
  // it holds after the app is closed and opened again
  await page.reload()
  await expect(page.locator('.changed')).toBeVisible()
  // one press takes the whole decision back, not half of it
  await page.getByRole('button', { name: 'Undo last' }).click()
  await expect(page.locator('.changed')).toHaveCount(0)
  await expect(page.locator('.road > li')).toHaveCount(28)
})

test('all 28 days, the days around them, and midnight: there is always a next thing', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page, '2026-12-28T12:00')
  const at = [...Array(33)].flatMap((_, i) => {
    const d = new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10)
    return ['00:00', '04:05', '13:59', '23:59'].map((h) => `${d}T${h}`)
  })
  const seen = new Set<string>()
  for (const t of at) {
    await page.clock.setSystemTime(ist(t))
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    const day = Math.round((ist(`${t.slice(0, 10)}T00:00`).getTime() - ist('2026-12-31T00:00').getTime()) / 864e5) + 1
    // the screen must really have moved to this moment before it is judged
    if (day >= 1 && day <= 28) await expect(page.locator('.kicker').first(), t).toContainText(`Day ${day} `)
    await expect(page.locator('main h1, main h2').first()).toBeVisible()
    const text = await page.locator('main').innerText()
    expect(text, t).not.toMatch(/undefined|NaN|Invalid|null/)
    expect(text.length, t).toBeGreaterThan(30)
    seen.add(text)
  }
  // midnight and 4 am share a bed, so at least three different screens for each of the 28 days
  expect(seen.size).toBeGreaterThanOrEqual(84)
})

test('stranger opens the companion: no plan, no names, but help works', async ({ page }) => {
  await page.goto('/go')
  await expect(page.locator('main')).toContainText('belongs to one traveller')
  await page.goto('/help')
  await expect(page.locator('a[href="tel:112"]').first()).toBeVisible()
})

test('scanning the code opens the trip, hides the key, and a newer code replaces an older plan', async ({ page }) => {
  const make = async (title: string) => {
    const p = fixture()
    p.days[0]!.title = title
    const k = randomBytes(32)
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', k, iv)
    const box = Buffer.concat([iv, c.update(gzipSync(JSON.stringify(p))), c.final(), c.getAuthTag()])
    return { key: k.toString('base64url'), box }
  }
  const [one, two] = [await make('First plan'), await make('Second plan')]
  await page.route('**/pack/firstpack1.bin', (r) => r.fulfill({ body: one.box, contentType: 'application/octet-stream' }))
  await page.route('**/pack/secondpack.bin', (r) => r.fulfill({ body: two.box, contentType: 'application/octet-stream' }))
  await page.clock.setSystemTime(ist('2026-12-29T19:00'))
  await page.goto(`/go#pack=firstpack1.${one.key}`)
  await expect(page.locator('.tabs')).toBeVisible()
  expect(page.url()).not.toContain('pack')
  await page.goto('/plan')
  await expect(page.locator('main')).toContainText('First plan')
  await page.goto('/journal/2026-12-29')
  await page.getByLabel('Your thoughts').fill('Written under the first plan.')
  await page.waitForTimeout(700)
  await page.goto(`/go#pack=secondpack.${two.key}`)
  await expect(page.locator('body')).toContainText('The trip is on this phone now')
  expect(page.url()).not.toContain('pack')
  await page.goto('/plan')
  await expect(page.locator('main')).toContainText('Second plan')
  await page.goto('/journal/2026-12-29')
  await expect(page.locator('main')).toContainText('Written under the first plan.')
  // a wrong key opens nothing and breaks nothing
  await page.goto(`/go#pack=firstpack1.${two.key}`)
  await expect(page.locator('body')).toContainText('Your old plan is still here.')
  expect(page.url()).not.toContain('pack')
})

test('a trip file from something else is refused kindly', async ({ page }) => {
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', { ...PACK, buffer: Buffer.from('{"hello":1}') })
  await expect(page.locator('body')).toContainText('This is not a trip pack.')
})
