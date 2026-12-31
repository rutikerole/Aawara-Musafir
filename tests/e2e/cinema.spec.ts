import { expect, open, test } from './kit'

/** What is only beautiful must never stand in his way. */
const card = '.title-card'

test('the start button burns the picture away, and nothing of the fire is left', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Start my trip' }).click({ timeout: 40_000 })
  await expect(page.getByRole('heading', { name: 'Where does your road go?' })).toBeVisible()
  await expect(page).toHaveURL(/\/go$/)
  await expect(page.locator('.fire, .smoulder')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.dataset.burn)).toBeUndefined()
  // The next tap counts at once, and Back goes back to the walk.
  await page.getByRole('button', { name: /I have a trip already/ }).click()
  await expect(page.locator('.door-in')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
})

test('a browser that cannot burn pictures simply goes there', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'startViewTransition', { value: undefined })
  })
  await page.goto('/')
  await page.getByRole('link', { name: 'Start my trip' }).click({ timeout: 40_000 })
  await expect(page.getByRole('heading', { name: 'Where does your road go?' })).toBeVisible()
  await expect(page.locator('.fire, .smoulder')).toHaveCount(0)
})

test('a new day has its card once: what comes next stays readable, one touch takes it away', async ({ page }) => {
  await open(page, '2027-01-02T09:00')
  const first = page.locator('.say h1')
  await expect(page.locator(card)).toBeVisible()
  await expect(first).toBeVisible()
  // The headline is not under the card.
  const [a, b] = [await first.boundingBox(), await page.locator(card).boundingBox()]
  expect((a?.y ?? 0) + (a?.height ?? 0)).toBeLessThanOrEqual((b?.y ?? 0) + 1)
  await page.locator(card).click()
  await expect(page.locator(card)).toHaveCount(0, { timeout: 1500 })
  await expect(page.locator('.glance')).toBeVisible()
  // The same day has no second one, also after the phone has closed the page.
  await page.reload()
  await expect(page.locator('.glance')).toBeVisible()
  await expect(page.locator(card)).toHaveCount(0)
})

test('the card goes by itself, and never comes for somebody who prefers stillness', async ({ page, browser }) => {
  await open(page, '2027-01-02T09:00')
  await expect(page.locator(card)).toBeVisible()
  await expect(page.locator(card)).toHaveCount(0, { timeout: 5000 })
  const still = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } })
  const other = await still.newPage()
  await open(other, '2027-01-02T09:00')
  await expect(other.locator('.glance')).toBeVisible()
  await expect(other.locator(card)).toHaveCount(0)
  await still.close()
})
