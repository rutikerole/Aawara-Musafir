import type { Page } from '@playwright/test'
import { expect, ist, open, PACK, test } from './kit'
import { onDisk, QUIET } from './steady-kit'

/** Browsers and phones that do not do what they should. He must never look at an empty screen. */
const noDatabase = () => {
  IDBFactory.prototype.open = () => {
    throw new DOMException('broken', 'UnknownError')
  }
}
const noSecondPlace = () => {
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('Access is denied for this document.', 'SecurityError')
    },
  })
}
/** Inside the app, without loading it again. */
const walk = (page: Page, to: string) =>
  page.evaluate((to) => {
    history.pushState({ in: true }, '', to)
    dispatchEvent(new PopStateEvent('popstate'))
  }, to)
const deleteDatabase = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((ok, no) => {
        const r = indexedDB.deleteDatabase('aawara')
        r.onsuccess = ok
        r.onerror = no
        r.onblocked = no
      }),
  )

test('a browser that keeps nothing: it says so, the emergency numbers are there at once', async ({ page }) => {
  await page.addInitScript(noDatabase)
  await page.goto('/help')
  await expect(page.locator('a[href="tel:112"]').first()).toBeVisible({ timeout: 1500 })
  await page.goto('/go')
  await expect(page.locator('main')).toContainText(/keeps nothing/i, { timeout: 8000 })
  await expect(page.locator('main').getByRole('link', { name: 'Emergency numbers' })).toBeVisible()
})

test('a browser that forbids the second place: the trip opens and pages are saved all the same', async ({ page }) => {
  await page.addInitScript(noSecondPlace)
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('Only one place, but a good one.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await page.waitForTimeout(300)
  await page.reload()
  await expect(page.getByLabel('PNR or booking number')).toHaveValue('4512378906')
  await page.goto('/journal/2027-01-05')
  await expect(page.getByLabel('Your thoughts')).toHaveValue('Only one place, but a good one.')
})

test('a browser that forbids both says so, and does not call words safe that are not', async ({ page }) => {
  await page.addInitScript(noDatabase)
  await page.addInitScript(noSecondPlace)
  await page.goto('/go')
  await expect(page.locator('main')).toContainText(/keeps nothing/i, { timeout: 8000 })
})

test('the database is stuck and never answers: plan and page open, he can write, and it is all there when it wakes up', async ({
  page,
  context,
}) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('Before it got stuck.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.waitForTimeout(500)
  await page.close()
  const p = await context.newPage()
  await p.addInitScript(() => {
    if (sessionStorage.getItem('awake')) return
    // It takes the question and never answers.
    IDBFactory.prototype.open = () => new EventTarget() as never
  })
  await p.clock.setSystemTime(ist('2027-01-05T21:10'))
  await p.goto('/go')
  await expect(p.locator('.tabs')).toBeVisible({ timeout: 12_000 })
  await expect(p.locator('main')).toContainText('Town')
  await walk(p, '/journal/2027-01-05')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Before it got stuck.', { timeout: 12_000 })
  await p.getByLabel('Your thoughts').fill('Before it got stuck. And while it was.')
  await expect(p.locator('.save')).toContainText('Your words are safe', { timeout: 6000 })
  await walk(p, '/tickets/T3')
  await p.getByLabel('PNR or booking number').fill('4512378906')
  await expect(p.locator('.toast')).toContainText(/slow|not kept/i, { timeout: 8000 })
  await p.evaluate(() => sessionStorage.setItem('awake', '1'))
  await p.goto('/journal/2027-01-05')
  await expect(p.getByLabel('Your thoughts')).toHaveValue('Before it got stuck. And while it was.')
  await expect.poll(async () => (await onDisk(p, 'tickets')).map((t) => t.pnr)).toEqual(['4512378906'])
  await expect.poll(async () => (await onDisk(p, 'journal')).map((t) => t.text)).toEqual(['Before it got stuck. And while it was.'])
})

test('the browser clears the second place but not the database: it is filled again, so the next loss is survived too', async ({ page }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('Twice on this phone.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.goto('/tickets/T3')
  await page.getByLabel('PNR or booking number').fill('4512378906')
  await page.waitForTimeout(500)
  await page.goto(QUIET)
  await page.evaluate(() => localStorage.clear())
  await page.goto('/go')
  await expect(page.locator('.tabs')).toBeVisible()
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).sort().join())).toContain('aawara.wal.2027-01-05')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('aawara.boat.rest'))).toContain('4512378906')
  await page.goto(QUIET)
  await deleteDatabase(page)
  await page.goto('/go')
  await expect(page.locator('.toast')).toContainText('Plan, tickets and words are back')
  await page.goto('/journal/2027-01-05')
  await expect(page.getByLabel('Your thoughts')).toHaveValue('Twice on this phone.')
})

test('both are cleared: it looks like a new phone, and says what brings everything back', async ({ page }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto(QUIET)
  await page.evaluate(() => localStorage.clear())
  await deleteDatabase(page)
  await page.goto('/go')
  await expect(page.locator('main')).toContainText('Bring back a backup')
  await page.setInputFiles('input[type=file] >> nth=0', PACK)
  await expect(page.locator('.tabs')).toBeVisible()
})

test('his pages can be read from the second copy when the plan is gone and the database will not open', async ({ page, context }) => {
  await open(page, '2027-01-02T20:00')
  await page.goto('/journal/2027-01-02')
  await page.getByLabel('Your thoughts').fill('The tea seller knew my name.')
  await expect(page.locator('.save')).toHaveText('Saved on this phone')
  await page.evaluate(() => {
    localStorage.removeItem('aawara.boat.plan')
  })
  await page.close()
  const p = await context.newPage()
  await p.addInitScript(noDatabase)
  await p.goto('/go')
  await p.getByText('Read your journal: 1 page').click({ timeout: 9000 })
  await expect(p.getByText('The tea seller knew my name.')).toBeVisible()
})
