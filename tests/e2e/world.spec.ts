import { expect, test } from './kit'

test('the match lights by itself and he walks', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.words .own')).toBeVisible({ timeout: 12_000 })
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 8000 })
  const a = await page.evaluate(() => (window as never as { __world: { at: number } }).__world.at)
  await page.evaluate(() => window.scrollBy(0, innerHeight * 4))
  await page.waitForTimeout(1500)
  const b = await page.evaluate(() => (window as never as { __world: { at: number } }).__world.at)
  expect(b).toBeGreaterThan(a + 0.8)
  await expect(page.locator('.words .own')).toHaveText('ગુજરાત')
  await expect(page).toHaveURL(/\/walk\/gujarat/)
})

test('no sound exists until it is asked for', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as never as { AudioContext: typeof AudioContext; made: number }
    w.made = 0
    const Real = w.AudioContext
    w.AudioContext = class extends Real {
      constructor() {
        super()
        w.made++
      }
    }
  })
  await page.goto('/')
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await page.evaluate(() => window.scrollBy(0, 2000))
  expect(await page.evaluate(() => (window as never as { made: number }).made)).toBe(0)
  await page.getByRole('button', { name: 'Sound' }).click()
  expect(await page.evaluate(() => (window as never as { made: number }).made)).toBe(1)
  await expect(page.getByRole('button', { name: 'Sound on' })).toHaveAttribute('aria-pressed', 'true')
})

test('someone finds their state, goes there, and can send its label', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await expect(page.locator('.labels li')).toHaveCount(28)
  await page.locator('.labels button', { hasText: 'Punjab' }).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Send this label' }).click()])
  expect(dl.suggestedFilename()).toBe('aawara-punjab.jpg')
  await page.getByRole('button', { name: 'Walk there' }).click()
  await expect(page.locator('.words .own')).toHaveText('ਪੰਜਾਬ')
})

test('without 3D the walk is a stack of prints', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/walk/kerala')
  await expect(page.locator('.pr')).toHaveCount(28)
  await expect(page.locator('#kerala')).toBeInViewport()
})

test.describe('people who prefer stillness', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('get prints, never the moving world', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.pr')).toHaveCount(28)
    await expect(page.locator('.world-canvas')).toHaveCount(0)
  })
})
