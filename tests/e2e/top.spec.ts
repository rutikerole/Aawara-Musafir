import type { Page } from '@playwright/test'
import { airplane, expect, open, readyOffline, test } from './kit'

/** What lies on top, small screens, and a line that is thin: the first touch is always answered. */
type World = { at: number; box: [number, number, number]; to: (n: number, jump?: boolean) => void; hangs: (n: number) => number[] }
const world = <T>(page: Page, f: (w: World) => T) => page.evaluate(`(${f.toString()})(window.__world)`) as Promise<T>
const started = async (page: Page) => {
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
}
/** To a point of a state's stretch, 0..1. */
/** Where photograph `k` of state `n` hangs on its road. */
const hang = (page: Page, n: number, k: number) =>
  page.evaluate(([a, b]) => (window as never as { __world: World }).__world.hangs(a as number)[b as number] as number, [n, k])
const stand = (page: Page, u: number) => page.evaluate((x) => scrollTo(0, (Math.floor(scrollY / innerHeight / 4) + x) * innerHeight * 4), u)

test('Back closes what lies on top, one thing at a time, and he stays where he was', async ({ page }) => {
  await page.goto('/go')
  await page.goto('/walk/kerala')
  await started(page)
  await stand(page, 0.2)
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.locator('.labels button', { hasText: 'Punjab' }).click()
  await expect(page.getByRole('button', { name: 'Walk there' })).toBeFocused()
  await page.goBack()
  await expect(page.locator('.labels li')).toHaveCount(28)
  await expect(page.locator('.labels [data-code="PB"]')).toBeFocused()
  await page.goBack()
  await expect(page.locator('.tray')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Which state is yours/ })).toBeFocused()
  await expect(page).toHaveURL(/\/walk\/kerala/)
  expect(await world(page, (w) => w.at % 1)).toBeCloseTo(0.2, 1)
  // Closed by its own button it leaves nothing behind: the next Back is the page before.
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.tray')).toHaveCount(0)
  // A picture seen whole closes the same way.
  await stand(page, await hang(page, 8, 0))
  await page.locator('.open-pic').click({ position: { x: 200, y: 260 } })
  await expect(page.locator('.whole')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.whole')).toHaveCount(0)
  await expect(page).toHaveURL(/\/walk\/kerala/)
  await page.goBack()
  await expect(page).toHaveURL(/\/go/)
})

test('a state picked from the box is one step on the way back, not three', async ({ page }) => {
  await page.goto('/walk/kerala')
  await started(page)
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.locator('.labels button', { hasText: 'Punjab' }).click()
  await page.getByRole('button', { name: 'Walk there' }).click()
  await expect(page.locator('.arrive .own')).toHaveText('ਪੰਜਾਬ')
  await expect(page).toHaveURL(/\/walk\/punjab/)
  await page.goBack()
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  await expect(page.locator('.tray')).toHaveCount(0)
})

test('after a state from the box, Back goes to where he was, and the next Back leaves, also while he walks by himself', async ({
  page,
}) => {
  await page.goto('/credits')
  await page.goto('/walk/kerala')
  await started(page)
  await page.getByRole('button', { name: 'Let him walk' }).click()
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.locator('.labels button', { hasText: 'Punjab' }).click()
  await page.getByRole('button', { name: 'Walk there' }).click()
  await expect(page.locator('.arrive .own')).toHaveText('ਪੰਜਾਬ')
  await page.getByRole('button', { name: 'Let him walk' }).click()
  await page.goBack()
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  await page.waitForTimeout(900)
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  await page.goBack()
  await expect(page).toHaveURL(/\/credits/)
})

test('the last page, all 28 prints as one country, is two taps away', async ({ page }) => {
  await page.goto('/')
  await started(page)
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.getByRole('button', { name: 'See how all 28 fit together' }).click()
  await expect(page.locator('.end-words')).toBeInViewport({ timeout: 8000 })
})

test('in the companion a sheet closes with Back and the page below has not moved', async ({ page }) => {
  await open(page, '2027-01-05T12:00')
  await page.getByRole('button', { name: /Log water/ }).click()
  await expect(page.locator('dialog.sheet')).toBeVisible()
  await page.goBack()
  await expect(page.locator('dialog.sheet')).toHaveCount(0)
  await expect(page).toHaveURL(/\/go/)
  await expect(page.getByRole('button', { name: /Log water/ })).toBeFocused()
})

test('the arrow keys go from state to state, both ways', async ({ page }) => {
  await page.goto('/walk/kerala')
  await started(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.arrive .own')).toHaveText('தமிழ்நாடு')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('.arrive .own')).toHaveText('ಕರ್ನಾಟಕ')
})

test('a photograph never stays half open when the hand rests', async ({ page }) => {
  await page.goto('/walk/kerala')
  await started(page)
  const on = () =>
    page.evaluate(() => {
      const p = (window as never as { __world: { photo: { visible: boolean; material: { uniforms: { uShow: { value: number } } } } } })
        .__world.photo
      return p.visible ? p.material.uniforms.uShow.value : 0
    })
  for (const u of [0.33, 0.35, 0.37, 0.39, 0.41, 0.52, 0.54]) {
    await stand(page, u)
    await expect
      .poll(
        async () => {
          const a = await on()
          return a < 0.02 || a > 0.98
        },
        { message: `at ${u}`, timeout: 6000 },
      )
      .toBe(true)
  }
})

test.describe('the smallest phone', () => {
  test.use({ viewport: { width: 360, height: 640 } })
  test('no caption lies over its photograph, whatever its length', async ({ page }) => {
    test.setTimeout(120_000)
    await page.goto('/')
    await started(page)
    const seen: string[] = []
    // The longest captions of the walk are among these.
    for (const n of [3, 4, 5, 7, 8, 9, 11, 24, 25]) {
      for (const k of [0, 1, 2]) {
        const u = await hang(page, n, k)
        await page.evaluate((x) => scrollTo(0, x * innerHeight * 4), n + u)
        // He has arrived, and is not only running past another picture.
        await expect
          .poll(() => page.evaluate((x) => Math.abs((window as never as { __world: World }).__world.at - x), n + u))
          .toBeLessThan(0.004)
        const title = () =>
          page.evaluate(() => (document.querySelector('.open-pic') && document.querySelector('.cap b')?.textContent) || '')
        await expect.poll(async () => Boolean(await title()) && !seen.includes(await title()), { timeout: 8000 }).toBe(true)
        await expect
          .poll(
            () =>
              page.evaluate(() => {
                const c = document.querySelector('.cap')?.getBoundingClientRect()
                const w = (window as never as { __world: World & { box: number[] } }).__world
                return c ? Math.round(innerHeight * (1 - (w.box[2] ?? 0)) - c.top) : 999
              }),
            { message: `state ${n} at ${u}` },
          )
          .toBeLessThanOrEqual(1)
        seen.push(await title())
      }
    }
    expect(new Set(seen).size).toBe(27)
  })
})

test('on a slow line the print turns under the thumb and the box opens before the walk is here', async ({ page, context }) => {
  test.setTimeout(90_000)
  // The heavy part does not come until it is let through.
  let free = () => {}
  const held = new Promise<void>((ok) => {
    free = ok
  })
  await context.route(/three-.*\.js/, async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await page.goto('/')
  await expect(page.locator('#boot.on.lit')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.b-own')).toHaveText('राजस्थान')
  const x = () => page.evaluate(() => document.getElementById('boot')?.style.getPropertyValue('--x'))
  const before = await x()
  await page.mouse.wheel(0, 500)
  await expect.poll(x).not.toBe(before)
  // One swipe, one print. It lies on top, and the one under it is taken away.
  await expect(page.locator('.b-own')).toHaveText('ગુજરાત')
  await expect(page.locator('.b-print')).toHaveCount(1)
  await expect(page.locator('.b-print')).toHaveAttribute('src', /GJ/)
  await expect(page.locator('#boot')).toHaveClass(/lit/)
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.locator('.labels button', { hasText: 'Kerala' }).click()
  await page.getByRole('button', { name: 'Walk there' }).click()
  await expect(page.locator('.b-own')).toHaveText('കേരളം')
  // He comes in the place that was chosen, not at the start.
  free()
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.locator('.strike')).toHaveCount(0)
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  expect(await world(page, (w) => Math.floor(w.at))).toBe(8)
})

test.describe('the light version', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('says at once what this is', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('28 states. One real person walking.')).toBeInViewport()
  })
})

test('the companion on a slow line shows the two numbers that cannot wait', async ({ page, context }) => {
  let free = () => {}
  const held = new Promise<void>((ok) => {
    free = ok
  })
  await context.route(/App-.*\.js/, async (r) => {
    await held
    await r.continue().catch(() => {})
  })
  await page.goto('/go', { waitUntil: 'commit' })
  await expect(page.getByRole('link', { name: 'Danger 112' })).toHaveAttribute('href', 'tel:112')
  await expect(page.getByRole('link', { name: 'Trains 139' })).toBeVisible()
  // And what this is, for a stranger as much as for him.
  await expect(page.getByText('Where does your road go?').first()).toBeVisible()
  await expect(page.locator('.b-go').getByRole('link', { name: 'walk along' })).toHaveAttribute('href', '/')
  await expect.poll(() => page.locator('.b-call').evaluate((e) => getComputedStyle(e).opacity)).toBe('1')
  free()
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
})

test.describe('on a laptop', () => {
  test.use({ viewport: { width: 1440, height: 860 } })
  test('no button lies over a photograph, and none ever moves', async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/')
    await started(page)
    const places = new Set<string>()
    for (const n of [0, 1, 5, 11, 16, 18, 22, 23, 25, 27]) {
      const u = await hang(page, n, 0)
      await page.evaluate((x) => scrollTo(0, x * innerHeight * 4), n + u)
      const over = () =>
        page.evaluate(() => {
          const w = (window as never as { __world: World }).__world
          // The camera glides. Until it is at this stop, the page still shows the last one.
          if (!document.querySelector('.open-pic') || Math.abs(w.at - scrollY / innerHeight / 4) > 0.01) return 999
          const [x0, x1] = w.box
          const l = [...document.querySelectorAll('.world-foot button')].map((b) => b.getBoundingClientRect())
          return Math.round(Math.max(...l.map((r) => Math.min(r.right, x1 * innerWidth) - Math.max(r.left, x0 * innerWidth))))
        })
      // The picture runs out in dots at its edge: a few pixels of that are his.
      await expect.poll(over, { message: `state ${n}`, timeout: 8000 }).toBeLessThanOrEqual(0)
      places.add(
        await page.evaluate(() =>
          [...document.querySelectorAll('.world-foot button')].map((b) => Math.round(b.getBoundingClientRect().left)).join(' '),
        ),
      )
    }
    expect([...places]).toHaveLength(1)
  })
})

test('a note above the page never lies under the title', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await open(page, '2027-01-02T09:00')
  await readyOffline(page)
  await airplane(context)
  for (const path of ['/tickets', '/ask', '/journal']) {
    await page.goto(path)
    const note = page.locator('.offline').last()
    await expect(note).toBeVisible()
    // As high as a phone with two notes at once.
    await note.evaluate((el) => {
      el.append(' More words, so that it needs three lines on a narrow phone, as it does when the clock is wrong as well.')
      dispatchEvent(new Event('resize'))
    })
    const low = await note.evaluate((el) => el.getBoundingClientRect().bottom)
    await expect.poll(() => page.locator('.top h1').evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(low - 4)
  }
})
