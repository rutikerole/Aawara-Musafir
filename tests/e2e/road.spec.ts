import { createCipheriv, randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import type { Page } from '@playwright/test'
import { PORT } from '../../playwright.config'
import { fixture } from '../fixture'
import { airplane, expect, ist, open, PACK, readyOffline, test } from './kit'

const BASE = `http://localhost:${PORT}`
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

/** A phone with no room left: every write to the database is refused, the way a real full disk does it. */
const full = (page: Page) =>
  page.evaluate(() => {
    const no = () => {
      throw new DOMException('The disk is full', 'QuotaExceededError')
    }
    IDBObjectStore.prototype.put = no as never
    IDBObjectStore.prototype.add = no as never
  })
const photo = async (page: Page) =>
  page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 2600
    c.height = 1900
    const g = c.getContext('2d')
    for (let i = 0; g && i < 400; i++) {
      g.fillStyle = `hsl(${i * 7} 80% 50%)`
      g.fillRect((i * 97) % 2600, (i * 61) % 1900, 200, 150)
    }
    const b = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.95))
    return Array.from(new Uint8Array(await (b as Blob).arrayBuffer()))
  })

test('writing goes on when the phone is full, and it says so', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('Before it was full.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  const jpg = Buffer.from(await photo(page))
  await full(page)
  await page.getByLabel('Your thoughts').fill('Nothing left on this phone but these words.')
  await expect(page.locator('.save')).toContainText('The phone is full. Your words are safe')
  await page.locator('.tools input[type=file]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpg })
  await expect(page.locator('.toast')).toContainText('The phone is full. This photo was not kept.')
  await page.close({ runBeforeUnload: false })
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-05T21:05'))
  await p.goto('/journal/2027-01-05')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Nothing left on this phone but these words.')
})

test('a change of plan that a full phone refuses says so, and stays long enough to be read', async ({ page }) => {
  await open(page, '2027-01-01T14:10')
  await full(page)
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I missed it' }).click()
  await page.locator('dialog').getByRole('button', { name: 'Take this' }).first().click()
  const said = page.getByRole('alert').filter({ hasText: 'The phone is full. This was not kept.' })
  await expect(said).toBeVisible({ timeout: 10_000 })
  // Behind the message, and after it: the plan on the screen is the old one, and one line says why.
  const line = page.locator('.offline', { hasText: 'Your last change was not kept. The phone is full' })
  await expect(line).toBeVisible()
  await page.waitForTimeout(8000)
  await expect(said).toHaveAttribute('data-on', 'true')
  await expect(line).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
  await line.getByRole('button', { name: 'I have seen it' }).click()
  await expect(line).toHaveCount(0)
})

test('they cancelled the next ride: nobody is sent there, another way is offered, and it can be undone', async ({ page }) => {
  await open(page, '2027-01-01T10:00')
  const next = page.locator('.glance li').first()
  const before = await next.innerText()
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.locator('dialog').getByRole('button', { name: 'They cancelled it' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(next).toContainText('no way yet')
  await expect(page.getByRole('heading', { name: /is cancelled/ })).toBeVisible()
  await expect(page.locator('.stuck').getByRole('button', { name: 'Take this' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => next.innerText()).toBe(before)
  await expect(next).not.toContainText('no way yet')
})

test('a cancelled ticket: he is asked if the ride is off too, and the answer decides', async ({ page }) => {
  await open(page, '2027-01-01T10:00')
  await page.locator('.glance a[href^="/tickets/"]').first().click()
  await page.getByRole('button', { name: 'Cancelled', exact: true }).click()
  await page.goto('/go')
  const ask = page.getByText('or did you only give back the ticket?')
  await expect(ask).toBeVisible()
  await page.getByRole('button', { name: 'It goes. I only gave back my ticket' }).click()
  await expect(ask).toHaveCount(0)
  await expect(page.locator('.glance li').first()).not.toContainText('no way yet')
})

test('the phone throws the whole database away: plan, tickets and words come back', async ({ page, context }) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/journal/2027-01-02')
  await page.getByLabel('Your thoughts').fill('A man on the platform gave me half his orange.')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.waitForTimeout(700)
  await page.goto('/icon.svg')
  await page.evaluate(
    () =>
      new Promise((ok, no) => {
        const r = indexedDB.deleteDatabase('aawara')
        r.onsuccess = ok
        r.onerror = no
        r.onblocked = no
      }),
  )
  await page.close()
  const p = await context.newPage()
  await p.clock.setSystemTime(ist('2027-01-02T09:30'))
  await p.goto('/go')
  await expect(p.locator('.toast')).toContainText('Plan, tickets and words are back')
  await expect(p.locator('.tabs')).toBeVisible()
  await expect(p.locator('.strip').first()).toContainText('4512378906')
  await p.goto('/journal/2027-01-02')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('A man on the platform gave me half his orange.')
})

test('the database will not open at all: the plan and the help are still there', async ({ page, context }) => {
  await open(page, '2027-01-02T09:00')
  await page.waitForTimeout(600)
  await page.close()
  const p = await context.newPage()
  await p.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('broken', 'UnknownError')
    }
  })
  await p.clock.setSystemTime(ist('2027-01-02T09:30'))
  await p.goto('/go')
  await expect(p.locator('.tabs')).toBeVisible({ timeout: 9000 })
  await expect(p.locator('main')).toContainText('Town')
  await p.goto('/help')
  await expect(p.locator('main')).toContainText('112')
})

test('one page, two windows: one writes, the other waits, and no word is lost', async ({ page, context }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('From the first window.')
  const two = await context.newPage()
  await two.clock.setSystemTime(ist('2027-01-05T21:01'))
  await two.goto('/journal/2027-01-05')
  await expect(two.getByLabel('Your thoughts')).toHaveValue('From the first window.')
  await expect(page.locator('main')).toContainText('You are writing this page in another window')
  await two.getByLabel('Your thoughts').fill('From the first window. And from the second.')
  await page.getByRole('button', { name: 'Write here instead' }).click()
  await expect(page.getByLabel('Your thoughts')).toHaveValue('From the first window. And from the second.')
  await expect(two.locator('main')).toContainText('You are writing this page in another window')
})

test('photos still land on the page if he leaves while they load, and removing one can be undone', async ({ page }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal')
  await page.locator('a.main').click()
  await page.getByLabel('Your thoughts').fill('Three photos.')
  const jpg = Buffer.from(await photo(page))
  const files = ['a', 'b', 'c'].map((n) => ({ name: `${n}.jpg`, mimeType: 'image/jpeg', buffer: jpg }))
  await page.locator('.tools input[type=file]').setInputFiles(files)
  await page.locator('.tabs a[href="/go"]').click()
  await page.waitForTimeout(2500)
  await page.locator('.tabs a[href="/journal"]').click()
  await page.locator('a.main').click()
  await expect(page.locator('figure.mine img')).toHaveCount(3)
  await page.getByLabel('Your thoughts').fill('Three photos. Still three.')
  await page.locator('figure.mine').first().getByRole('button', { name: 'Remove' }).click()
  await expect(page.locator('.gone summary')).toContainText('Taken off this page: 1')
  await page.locator('.gone summary').click()
  await page.getByRole('button', { name: 'Put back' }).click()
  await expect(page.locator('main > figure.mine')).toHaveCount(3)
  await page.reload()
  await expect(page.locator('main figure img')).toHaveCount(3)
})

test('typing a PNR and tapping Booked at once keeps both, and every page shows the train he booked', async ({ page }) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').pressSequentially('4512378906')
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.getByLabel('Coach, seat, anything').pressSequentially('B4')
  await page.reload()
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('4512378906')
  await expect(page.getByLabel('Coach, seat, anything')).toHaveValue('B4')
  await expect(page.getByRole('button', { name: 'Booked', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // he ends up on the bus instead
  await page.getByRole('button', { name: 'I booked this' }).first().click()
  await expect(page.locator('main')).toContainText('You also hold a ticket for')
  await page.goto('/plan/3')
  await expect(page.locator('main')).toContainText('Night bus 3 to Town 4.')
  await page.goto('/go')
  await expect(page.locator('main')).toContainText('Night bus 3')
})

test('the train has left without him: it offers what still leaves, for that journey', async ({ page }) => {
  await open(page, '2027-01-02T14:20')
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I missed it' }).click()
  await expect(page.locator('dialog')).toContainText('Town 3 to Town 4')
  await expect(page.locator('dialog .option')).toHaveCount(2)
  await page.locator('dialog .option').first().getByRole('button', { name: 'Take this' }).click()
  await expect(page.locator('main')).toContainText('Night bus 3')
})

test('a ticket for the old day is not a ticket for the new one, and says so', async ({ page }) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/tickets/T4')
  const booked = page.getByRole('button', { name: 'Booked', exact: true })
  await booked.click()
  await expect(booked).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(300)
  await page.goto('/fix?why=rest')
  await page.getByRole('button', { name: 'Change the plan to this' }).first().click()
  await expect(page).toHaveURL(/\/plan/)
  await page.goto('/tickets/T4')
  await expect(page.locator('main')).toContainText('The ticket saved here is for Sun 3 Jan')
  await expect(booked).toHaveAttribute('aria-pressed', 'false')
  await booked.click()
  await expect(booked).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('main')).not.toContainText('The ticket saved here is for')
})

test('a waitlisted ticket: the question whether he was let on stays until he has answered it', async ({ page }) => {
  await open(page, '2027-01-02T14:20')
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I missed it' }).click()
  await page.locator('dialog .option').first().getByRole('button', { name: 'Take this' }).click()
  await expect(page.locator('body')).toContainText('Changed to Night bus 3')
  await page.goto('/tickets/T3')
  await page.getByRole('button', { name: 'Waitlisted', exact: true }).click()
  await page.waitForTimeout(300)
  // The bus leaves at 21:00. At 22:30 the plan of the day says "Sleep", and that is not an answer.
  for (const at of ['2027-01-02T21:10', '2027-01-02T23:00', '2027-01-03T03:00']) {
    await page.clock.setSystemTime(ist(at))
    await page.goto('/go')
    await expect(page.locator('h1')).toHaveText('Were you let on?')
  }
  await page.getByRole('button', { name: 'It says CNF or RAC' }).click()
  await expect(page.locator('h1')).not.toHaveText('Were you let on?')
})

test('the train is hours late: the next one is gone, and it says what to do', async ({ page }) => {
  await open(page, '2027-01-02T19:00')
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I am on it, and it is late' }).click()
  await page.getByRole('button', { name: '12 h' }).click()
  await expect(page.locator('main')).toContainText('12 h late')
  await page.goto('/plan')
  await expect(page.locator('main')).toContainText('The road')
})

test('a ticket stays in front until long after the train should have arrived', async ({ page }) => {
  await open(page, '2027-01-02T09:00')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.waitForTimeout(300)
  await page.clock.setSystemTime(ist('2027-01-02T21:30'))
  await page.goto('/tickets')
  await expect(page.locator('main')).toContainText('On this one now')
  await expect(page.locator('main')).toContainText('4512378906')
})

test('a screen that breaks still gives him 112 and a way back', async ({ page, quiet }) => {
  await open(page, '2027-01-02T09:00')
  await page.evaluate(
    () =>
      new Promise((ok) => {
        const r = indexedDB.open('aawara')
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite')
          const g = t.objectStore('kv').get('pack')
          g.onsuccess = () => {
            g.result.v.days[2].timeline = null
            t.objectStore('kv').put(g.result)
          }
          t.oncomplete = () => ok(r.result.close())
        }
      }),
  )
  await page.reload()
  await expect(page.locator('a[href="tel:112"]')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save a backup now' })).toBeVisible()
  // the only errors allowed here are the ones this test caused
  expect(quiet.length).toBeGreaterThan(0)
  expect(quiet.filter((e) => !/entries|Net|error boundary/i.test(e))).toEqual([])
  quiet.length = 0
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
  await p.goto(`${BASE}/go`)
  await p.setInputFiles('input[type=file] >> nth=1', path)
  await p
    .getByRole('button', { name: /bring|restore|put/i })
    .first()
    .click()
  await expect(p.locator('.tabs')).toBeVisible()
  await p.goto(`${BASE}/journal/2027-01-06`)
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
  await expect(page.locator('main')).toContainText('Where does your road go?')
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

test('a train that has not left cannot be ticked away, and a wrong Done comes back', async ({ page }) => {
  await open(page, '2027-01-02T08:50')
  const head = page.locator('main h1.huge')
  const before = await head.innerText()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(head).not.toHaveText(before)
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(head).toHaveText(before)
  // However often he taps, the 14:00 stays.
  for (let i = 0; i < 6; i++) {
    const done = page.getByRole('button', { name: 'Done', exact: true })
    if (!(await done.count())) break
    await done.click()
    await page.waitForTimeout(150)
  }
  await expect(page.locator('main')).toContainText('14:00')
  // Nothing is saved for it yet, so the button does not promise a ticket.
  await expect(page.getByRole('link', { name: 'Get the ticket' }).last()).toBeVisible()
})

test('a ticket file taken off by mistake comes back, now or later', async ({ page }) => {
  await open(page, '2027-01-02T08:50')
  await page.goto('/tickets/T3')
  await page.setInputFiles('main input[type=file] >> nth=0', {
    name: 'ticket.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 test'),
  })
  const file = page.locator('main').getByRole('link', { name: 'Open ticket.pdf' })
  await expect(file).toBeVisible()
  await page.getByRole('button', { name: 'Remove' }).click()
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(file).toBeVisible()
  await page.getByRole('button', { name: 'Remove' }).click()
  await expect(page.locator('.toast')).toContainText('Taken off this ticket')
  await page.reload()
  await page.getByText('Taken off: 1').click()
  await page.getByRole('button', { name: 'Put it back' }).click()
  await expect(page.getByRole('button', { name: 'Remove' })).toBeVisible()
})

test('a ticket for a day he dropped stays in Tickets until he has cancelled it', async ({ page }) => {
  await open(page, '2027-01-09T12:00')
  await page.goto('/tickets/T12')
  await page.getByRole('button', { name: 'Booked', exact: true }).click()
  await page.evaluate(
    () =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite')
          t.objectStore('kv').put({ k: 'ops', v: [{ kind: 'cut', id: 'x', cutId: 'c12' }] })
          t.oncomplete = () => ok()
          t.onerror = () => no(t.error)
        }
        r.onerror = () => no(r.error)
      }),
  )
  await page.goto('/tickets')
  await expect(page.locator('main')).toContainText('Not in your plan any more')
  await page.goto('/tickets/T12')
  await page.getByRole('button', { name: 'I cancelled it' }).click()
  await expect(page.locator('.toast')).toContainText('Marked as cancelled')
  await page.goto('/tickets')
  await expect(page.locator('main')).not.toContainText('Not in your plan any more')
})

test('his words can be read even when the trip file is gone', async ({ page }) => {
  await open(page, '2027-01-02T20:00')
  await page.goto('/journal/2027-01-02')
  await page.locator('main textarea').first().fill('The tea seller knew my name.')
  await page.waitForTimeout(900)
  await page.evaluate(
    () =>
      new Promise<void>((ok) => {
        for (const k of Object.keys(localStorage)) localStorage.removeItem(k)
        const r = indexedDB.open('aawara')
        r.onsuccess = () => {
          const t = r.result.transaction('kv', 'readwrite')
          t.objectStore('kv').delete('pack')
          t.oncomplete = () => ok()
        }
      }),
  )
  await page.goto('/go')
  await page.getByText('Read your journal: 1 page').click()
  await expect(page.getByText('The tea seller knew my name.')).toBeVisible()
})

test('his hotel is saved for the night and stays after a restart', async ({ page }) => {
  await open(page, '2027-01-02T20:30')
  await page.getByRole('button', { name: 'Save my hotel' }).click()
  await page.getByLabel('Hotel name').fill('Hotel Sample')
  await page.getByLabel('Hotel phone').fill('00000 00000')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByLabel('Hotel name')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.glance li', { hasText: 'Sleep' })).toContainText('Hotel Sample')
  await expect(page.locator('section#bed')).toContainText('Hotel Sample')
  await expect(page.getByRole('link', { name: /Call the hotel/ })).toHaveAttribute('href', 'tel:0000000000')
  // The map calls it by its name too. Only the part of the town is known, so it never says that he stands in front of it.
  await page.goto('/map')
  await page.getByRole('button', { name: 'Today' }).click()
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect(page.locator('main')).toContainText('Hotel Sample')
  await expect(page.locator('main')).toContainText('Station road 3')
})

test('ill for a day: tonight he sleeps where he already is', async ({ page }) => {
  await open(page, '2027-01-04T21:00')
  const bed = page.locator('main').getByText(/^Station road \d+$/)
  const mine = await bed.first().innerText()
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I am ill' }).click()
  await page.locator('.repair button.btn').first().click()
  await expect(page.locator('.toast')).toContainText('Plan changed')
  await page.clock.setSystemTime(new Date('2027-01-05T12:00:00+05:30'))
  await page.goto('/go')
  await expect(page.locator('main')).toContainText('Rest day')
  await expect(bed.first()).toHaveText(mine)
})

test('a waitlisted ticket says so on the first screen, even with the file attached', async ({ page }) => {
  await open(page, '2027-01-02T12:30')
  await page.goto('/tickets/T3')
  await page.getByRole('button', { name: 'Waitlisted', exact: true }).click()
  await page.setInputFiles('main input[type=file] >> nth=0', {
    name: 't.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 test'),
  })
  await expect(page.getByRole('link', { name: 'Open t.pdf' })).toBeVisible()
  await page.goto('/go')
  await expect(page.locator('.strip').first()).toContainText(/wait/i)
})

/** Miss the 14:00 of this day and take another way there. */
async function missed(page: Page, name: string) {
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I missed it' }).click()
  const more = page.getByRole('button', { name: /^\d+ more/ })
  if (await more.count()) await more.click()
  await page.locator('dialog .option', { hasText: name }).first().getByRole('button', { name: 'Take this' }).click()
  await expect(page.locator('.toast')).toContainText('Changed to')
}
const clockTo = async (page: Page, at: string) => {
  await page.clock.setSystemTime(new Date(`${at}:00+05:30`))
  await page.goto('/go')
}

test('a flight nobody has a time for: it asks, never invents, and then counts with the answer', async ({ page }) => {
  await open(page, '2027-01-07T14:10')
  await missed(page, 'Morning flight')
  const main = page.locator('main')
  await expect(main).toContainText('When does it leave?')
  await expect(main).not.toContainText('On the way')
  await expect(main).toContainText('Station road 7')
  await page.getByLabel('Leaves').fill('10:15')
  await page.getByLabel('Arrives').fill('12:05')
  await page.getByRole('button', { name: 'Save the times' }).click()
  await expect(main).toContainText('08:15')
  await expect(main).not.toContainText('When does it leave?')
  await clockTo(page, '2027-01-08T11:00')
  await expect(page.locator('h1')).toContainText('On the way to Town 9')
})

test('he said he was on it, and then it left without him: the new one is still ahead', async ({ page }) => {
  await open(page, '2027-01-13T14:10')
  const on = page.getByRole('button', { name: /^I am on it/ })
  if (await on.count()) await on.click()
  await missed(page, 'Slow train by Halfway')
  await clockTo(page, '2027-01-13T17:00')
  await expect(page.locator('h1')).toContainText('On the way to Halfway')
  await expect(page.locator('main')).not.toContainText('That was the last thing today')
})

test('ill on board: it says where to get down, not to keep a room', async ({ page }) => {
  await open(page, '2027-01-13T14:10')
  await missed(page, 'Slow train by Halfway')
  await clockTo(page, '2027-01-13T17:00')
  await page.getByRole('button', { name: 'It broke' }).click()
  await page
    .getByRole('button', { name: /I am ill/ })
    .or(page.getByRole('link', { name: /I am ill/ }))
    .click()
  await expect(page.locator('main')).toContainText('You get down at Halfway')
  await expect(page.locator('main')).not.toContainText('Keep this room')
})

test('a rescue with a change: it says where to get off, and finds a bed there and not at the end', async ({ page }) => {
  await open(page, '2027-01-13T14:10')
  await missed(page, 'Slow train by Halfway')
  await clockTo(page, '2027-01-13T17:00')
  const main = page.locator('main')
  await expect(page.locator('h1')).toContainText('On the way to Halfway')
  await expect(main).toContainText('Get off in Halfway, 19:00')
  await expect(main).toContainText('Buy a second ticket here.')
  await clockTo(page, '2027-01-13T20:00')
  await expect(page.locator('h1')).toContainText('Take a room in Halfway')
  await expect(page.locator('#ride, .glance').first()).toContainText('Tomorrow, 07:00, on to')
  await expect(main).toContainText('Alarm at 06:00')
  // He missed that one too: only what leaves from there, and what he types in counts.
  await clockTo(page, '2027-01-14T07:10')
  await page.getByRole('button', { name: 'It broke' }).click()
  await expect(page.locator('dialog, .sheet').last()).toContainText('Halfway to')
  await page.getByRole('button', { name: 'I missed it' }).click()
  await page.getByLabel('Leaves').fill('11:20')
  await page.getByLabel('Arrives').fill('13:05')
  await page.getByRole('button', { name: 'Save the times' }).click()
  await expect(page.locator('.glance')).toContainText('11:20, on to')
  await clockTo(page, '2027-01-14T12:00')
  await expect(main).toContainText('13:05')
  await clockTo(page, '2027-01-13T20:00')
  await expect(main).toContainText('Find a room near Halfway')
  // The planned room is named once, to say that he will not get there.
  await expect(main).toContainText('You do not reach Station road 14 tonight')
  await expect(page.locator('.big', { hasText: 'Station road 14' })).toHaveCount(0)
})

test('a train that does not run on its new day is stopped before he walks to the station', async ({ page }) => {
  // Day 6 goes on Mondays and Tuesdays only. One day lost makes it a Wednesday. The other one was sold out when I looked, so that one is his to decide.
  const p = fixture()
  for (const l of p.legs) if (l.primary.runs) for (const o of l.planB) o.full = true
  await open(page, '2027-01-04T08:00', p)
  await page.goto('/fix?why=rest')
  await page.locator('.repair', { hasText: 'Move everything by 1 day' }).getByRole('button', { name: 'Change the plan to this' }).click()
  await expect(page.locator('.toast')).toContainText('Plan changed')
  await clockTo(page, '2027-01-05T19:00')
  await expect(page.locator('.stuck')).toContainText('does not run on Wed')
  await expect(page.locator('.stuck').getByRole('button', { name: 'Take this' }).first()).toBeVisible()
})

test('if another train does run on the new day, the plan has it in already, and says so', async ({ page }) => {
  await open(page, '2027-01-04T08:00')
  await page.goto('/fix?why=rest')
  const slide = page.locator('.repair', { hasText: 'Move everything by 1 day' })
  await expect(slide).toContainText('because the first choice does not run that day')
  await slide.getByRole('button', { name: 'Change the plan to this' }).click()
  await expect(page.locator('.toast')).toContainText('Plan changed')
  await clockTo(page, '2027-01-05T19:00')
  await expect(page.locator('main')).not.toContainText('does not run on Wed')
  await expect(page.locator('.stuck')).toHaveCount(0)
})

test('the map goes from the country to the day to the street, and back', async ({ page }) => {
  await open(page, '2027-01-05T10:00')
  await page.goto('/map')
  const tools = page.locator('.map-tools button')
  await expect(tools).toHaveText(['Today', 'Find me'])
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(tools).toHaveText(['All India', 'Streets', 'Find me'])
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect(tools).toHaveText(['All India', 'Today', 'Find me'])
  await page.getByRole('button', { name: 'All India' }).click()
  await expect(tools).toHaveText(['Today', 'Find me'])
})

test('a ticket that exists only on this phone asks for a copy, until there is one', async ({ page }) => {
  await open(page, '2027-01-02T10:00')
  await page.goto('/tickets/T3')
  await page.setInputFiles('main input[type=file]', {
    name: 'ticket.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 test'),
  })
  await expect(page.locator('main')).toContainText('ticket.pdf')
  await page.goto('/go')
  await expect(page.locator('.nudge')).toContainText('One ticket is only on this phone')
})

test('a waitlisted ticket never sounds like an order to board', async ({ page }) => {
  await open(page, '2027-01-02T10:00')
  await page.goto('/tickets/T3')
  await page.getByRole('button', { name: 'Waitlisted' }).click()
  await expect(page.getByRole('button', { name: 'Waitlisted' })).toHaveAttribute('aria-pressed', 'true')
  await page.clock.setSystemTime(ist('2027-01-02T12:40'))
  await page.goto('/go')
  await expect(page.locator('h1')).toHaveText('Do not board yet')
  await page.getByRole('button', { name: 'It says CNF or RAC' }).click()
  await expect(page.locator('h1')).not.toHaveText('Do not board yet')
  // The tall red sheet is not tilted: its foot would make the page wider than the phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('"I am ill" answers at once, even between two ticks of the clock on the screen', async ({ page }) => {
  await open(page, '2027-01-05T10:00')
  await page.goto('/body')
  await expect(page.getByRole('button', { name: 'I am ill' })).toBeVisible()
  // The screen still counts from 10:00:00. The tap is stamped 25 seconds later.
  await page.clock.setSystemTime(new Date(ist('2027-01-05T10:00').getTime() + 25_000))
  await page.getByRole('button', { name: 'I am ill' }).click()
  await expect(page.getByRole('button', { name: 'I am well again' })).toBeVisible()
  await expect(page.locator('main')).toContainText('Stop here today')
  await page.goto('/go')
  await expect(page.locator('.nudge').first()).toContainText('You are ill')
})

test('without the world on the phone and without signal there is still a way on', async ({ page, context, quiet }) => {
  await open(page, '2027-01-02T13:10')
  await readyOffline(page)
  await page.evaluate(() => caches.delete('world'))
  await airplane(context)
  await page.goto('/')
  await expect(page.locator('main')).toContainText('The world is not on this phone')
  await expect(page.getByRole('link', { name: "Open the musafir's box" })).toBeVisible()
  // The browser complains about the files it could not get. Only about those.
  for (const e of quiet.splice(0)) expect(e).toMatch(/Failed to (load|fetch)|World|dynamically imported|NetworkError|ERR_INTERNET/)
})

test('the road opens at today, and a day looked at does not lose the place', async ({ page }) => {
  await open(page, '2027-01-20T09:00')
  await page.goto('/plan')
  await expect(page.locator('.road li.here')).toBeInViewport()
  await page.clock.setSystemTime(ist('2026-12-31T09:00'))
  await page.goto('/plan')
  expect(await page.evaluate(() => scrollY)).toBe(0)
})

test('no ride that still goes saves the day: the plan that does is one tap, on the first screen, and can be taken back', async ({
  page,
}) => {
  // One train a day and nothing else, and what comes after it cannot wait.
  const p = fixture()
  for (const l of p.legs) l.planB = []
  await open(page, '2027-01-08T14:30', p)
  const before = await page.locator('.glance').innerText()
  await page.getByRole('button', { name: 'It broke' }).click()
  await page.getByRole('button', { name: 'I missed it' }).click()
  const card = page.getByRole('dialog').locator('.option.whole')
  await expect(card).toContainText('What I would do')
  await card.getByRole('button', { name: 'Change the plan to this' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.stuck')).toHaveCount(0)
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  // Written before he turns the page: the first screen says again what it said before.
  await expect.poll(() => page.locator('.glance').innerText()).toBe(before)
  await page.goto('/plan')
  await expect(page.locator('main')).not.toContainText('You changed the plan')
})

test('tonight by bus instead: book first, then the stop on the ticket counts on every page', async ({ page }) => {
  const trip = fixture()
  const leg = trip.legs[0]
  const bus = leg?.planB[0]
  if (!leg || !bus) throw new Error('no bus')
  bus.book = { where: 'Test Buses', url: 'https://buses.example.com/tonight', rule: 'anytime', originDate: null }
  bus.warnings = ['You sleep on the way and need no bed tonight.']
  await open(page, '2026-12-31T12:00', trip)
  await page.getByRole('button', { name: /Leave tonight instead/ }).click()
  await page.getByRole('button', { name: 'Take this' }).first().click()
  await expect(page.locator('h1')).toHaveText('Book your bus now')
  await page.getByRole('link', { name: 'Get the ticket' }).click()
  // The seller of the ride he took is the first thing on the page, and nobody sends him to the old train.
  const buy = page.getByRole('link', { name: '1. Book it on buses.example.com' })
  await expect(buy).toBeInViewport()
  await expect(page.locator('.buy .good')).toContainText('need no bed')
  await expect(page.getByText('Go to the enquiry counter.')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)

  await page.getByLabel(/PNR/).first().fill('TB123456')
  await expect(page.getByRole('button', { name: 'Booked', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(buy).toHaveCount(0)
  await page.getByLabel('Where do you get on?').fill('Swing bridge')
  await page.getByLabel('At what time?').fill('21:40')
  await page.getByLabel('At what time?').blur()
  await page.goto('/go')
  await expect(page.locator('.glance')).toContainText('Be at Swing bridge by 21:20')
  await expect(page.locator('.glance')).toContainText('21:40 bus')
  await expect(
    page
      .getByRole('link', { name: /Show my ticket/ })
      .or(page.getByRole('button', { name: /Show my ticket/ }))
      .first(),
  ).toBeVisible()
})

test('the ride of tonight is not booked: the seat stands before the sight, until he has it or buys it there', async ({ page }) => {
  const trip = fixture()
  const leg = trip.legs[0]
  const day = trip.days[0]
  const bus = leg?.planB[0]
  if (!leg || !day || !bus) throw new Error('no bus')
  const train = leg.primary
  leg.primary = {
    ...bus,
    number: null,
    book: { where: 'Test Buses or the counter', url: 'https://buses.example.com/tonight', rule: 'anytime', originDate: null },
  }
  leg.planB = [train]
  const sight = {
    ...structuredClone(day.timeline[0] as (typeof day.timeline)[number]),
    at: '15:00',
    kind: 'see' as const,
    text: 'See the old gate.',
    mins: 60,
    legId: null,
  }
  const ride = { ...structuredClone(sight), at: leg.primary.dep as string, kind: 'move' as const, text: 'Ride the bus.', legId: leg.id }
  day.timeline = [sight, ride]
  await open(page, '2026-12-31T15:10', trip)
  await expect(page.locator('h1')).toHaveText('Book your bus now')
  await expect(page.locator('.say')).toContainText('Then: See the old gate.')
  await expect(page.locator('.thumb').getByRole('link', { name: 'Get the ticket' })).toBeVisible()
  await page.getByRole('button', { name: 'I buy it there' }).click()
  await expect(page.locator('h1')).toHaveText('See the old gate.')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('h1')).toHaveText('Book your bus now')
})
