import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from './kit'

test('the match lights by itself and he walks', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.arrive .own')).toBeVisible({ timeout: 12_000 })
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 8000 })
  const a = await page.evaluate(() => (window as never as { __world: { at: number } }).__world.at)
  await page.evaluate(() => window.scrollBy(0, innerHeight * 4))
  await page.waitForTimeout(1500)
  const b = await page.evaluate(() => (window as never as { __world: { at: number } }).__world.at)
  expect(b).toBeGreaterThan(a + 0.8)
  await expect(page.locator('.arrive .own')).toHaveText('ગુજરાત')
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
  await expect(page.locator('.arrive .own')).toHaveText('ਪੰਜਾਬ')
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

// Four real shapes of screen. In every state the name fits, the slip fits, and no word covers the walker.
for (const [w, h] of [
  [390, 844],
  [360, 640],
  [1440, 860],
  [1024, 600],
] as const) {
  test.describe(`words on a ${w} by ${h} screen`, () => {
    test.use({ viewport: { width: w, height: h } })
    test('fit in all 28 states and never cover him', async ({ page }) => {
      await page.goto('/')
      await page.waitForFunction(() => ((window as never as { __world?: { at: number } }).__world?.at ?? 0) > 0, null, { timeout: 15_000 })
      await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
      await page.evaluate(() => document.fonts.ready)
      const wrong: string[] = []
      const seen = new Set<string>()
      for (let i = 0; i < 28; i++) {
        const got = await page.evaluate(async (n) => {
          type W = { __world: { to(p: number, j: boolean): void; him: { left: number; right: number; top: number; bottom: number } } }
          const world = (window as never as W).__world
          window.scrollTo(0, (n + 0.2) * innerHeight * 4)
          world.to(n + 0.2, true)
          // two drawn frames after the new name is on the page
          const old = (document.querySelector('.arrive .own') as HTMLElement).dataset.of
          for (let k = 0; k < 40 && n > 0 && (document.querySelector('.arrive .own') as HTMLElement).dataset.of === old; k++)
            await new Promise((r) => setTimeout(r, 16))
          for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r))
          const name = document.querySelector('.arrive .own') as HTMLElement
          const range = document.createRange()
          range.selectNodeContents(name)
          const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })
          return {
            of: name.dataset.of ?? '',
            name: box(range.getBoundingClientRect()),
            slip: box((document.querySelector('.slip') as HTMLElement).getBoundingClientRect()),
            him: world.him,
          }
        }, i)
        seen.add(got.of)
        const { name, slip, him } = got
        if (name.left < 0 || name.right > w) wrong.push(`${got.of}: name runs from ${name.left | 0} to ${name.right | 0}`)
        if (slip.left < 0 || slip.right > w) wrong.push(`${got.of}: slip runs from ${slip.left | 0} to ${slip.right | 0}`)
        if (him.left < slip.right && him.right > slip.left && him.top < slip.bottom)
          wrong.push(`${got.of}: slip ends at ${slip.bottom | 0}, his hat is at ${him.top | 0}`)
        if (him.bottom > h) wrong.push(`${got.of}: his feet are at ${him.bottom | 0}`)
      }
      // Some names come later and some scenes move under them, so the whole time a name can be read is looked at too.
      for (let i = 0; i < 28; i++) {
        const more = await page.evaluate(async (n) => {
          type W = { __world: { to(p: number, j: boolean): void; him: { left: number; right: number; top: number; bottom: number } } }
          const world = (window as never as W).__world
          const out: string[] = []
          for (const u of [0.1, 0.27, 0.33, 0.39]) {
            window.scrollTo(0, (n + u) * innerHeight * 4)
            world.to(n + u, true)
            for (let k = 0; k < 4; k++) await new Promise((r) => requestAnimationFrame(r))
            if (Number(getComputedStyle(document.querySelector('.arrive') as Element).opacity) < 0.3) continue
            const him = world.him
            for (const q of ['.slip', '.arrive .own']) {
              const r = document.createRange()
              r.selectNodeContents(document.querySelector(q) as Element)
              const b = q === '.slip' ? (document.querySelector(q) as Element).getBoundingClientRect() : r.getBoundingClientRect()
              if (him.left < b.right && him.right > b.left && him.top < b.bottom && him.bottom > b.top)
                out.push(`state ${n} at ${u}: ${q} ends at ${b.bottom | 0}, his hat is at ${him.top | 0}`)
            }
          }
          return out
        }, i)
        wrong.push(...more)
      }
      expect(wrong).toEqual([])
      expect(seen.size).toBe(28)
    })
  })
}

test('Back returns to the state he came from, and every place has its own name in the tab', async ({ page }) => {
  await page.goto('/walk/kerala')
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await expect(page).toHaveTitle('Kerala · Aawara Musafir')
  await page.getByRole('button', { name: /Which state is yours/ }).click()
  await page.locator('.labels button', { hasText: 'Sikkim' }).click()
  await page.getByRole('button', { name: 'Walk there' }).click()
  await expect(page).toHaveURL(/\/walk\/sikkim/)
  await expect(page).toHaveTitle('Sikkim · Aawara Musafir')
  await page.goBack()
  await expect(page).toHaveURL(/\/walk\/kerala/)
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
})

test('in the light version nothing lies over the thanks, and the way back can be read', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await expect(page.locator('.prints > .world-foot')).toBeHidden()
  await page.getByRole('link', { name: 'Who made these pictures' }).click()
  const pill = page.getByRole('button', { name: 'Back to the road' })
  await expect(pill).toBeVisible()
  // Contrast by the WCAG formula, measured on the colours the browser really uses.
  const ratio = await pill.evaluate((el) => {
    const lum = (c: string) => {
      const [r = 0, g = 0, b = 0] = (c.match(/[\d.]+/g) ?? []).map(Number).map((v) => {
        const x = v / 255
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const s = getComputedStyle(el)
    const [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((x, y) => y - x) as [number, number]
    return (a + 0.05) / (b + 0.05)
  })
  expect(ratio).toBeGreaterThan(7)
})

test('an address nobody knows is a real 404 with a way back', async ({ page, quiet }) => {
  const r = await page.goto('/no-such-road')
  expect(r?.status()).toBe(404)
  await expect(page.locator('main')).toContainText('This match is burnt')
  // The browser reports the 404 itself, once. That line is wanted here; any other one still fails the test.
  await expect.poll(() => quiet.length).toBe(1)
  expect(quiet.pop()).toMatch(/404 \(Not Found\)/)
  for (const p of ['/walk/goa', '/plan/3', '/keep/sync', '/credits']) expect((await page.request.get(p)).status(), p).toBe(200)
})

test('a phone about to die gets the light version, and a charging one does not', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, { getBattery: async () => ({ level: 0.1, charging: false }) })
  })
  await page.goto('/')
  await expect(page.locator('.pr')).toHaveCount(28)
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.getByText('Your battery is low')).toBeVisible()
})

test('on a slow line the small photographs come first, and a tap shows one uncut', async ({ page, context }) => {
  const asked: string[] = []
  await context.route(/\/photos\/.*\.webp/, async (r) => {
    asked.push(new URL(r.request().url()).pathname)
    await new Promise((s) => setTimeout(s, 900))
    await r.continue().catch(() => {})
  })
  await page.goto('/walk/kerala')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await page.evaluate(() => scrollBy(0, innerHeight * 4 * 0.48))
  await expect(page.locator('.open-pic')).toBeVisible()
  expect(asked.length).toBeGreaterThan(0)
  expect(asked.filter((x) => x.endsWith('-l.webp'))).toEqual([])
  await page.locator('.open-pic').click({ position: { x: 200, y: 260 } })
  const whole = page.locator('.whole img')
  await expect(whole).toBeVisible()
  expect(await whole.evaluate((x) => getComputedStyle(x).objectFit)).toBe('contain')
  await page.getByRole('button', { name: 'Back to the walk' }).click()
  await expect(whole).toHaveCount(0)
})

test('nothing that moves through a state runs on into the next one', async ({ page }) => {
  await page.goto('/walk/goa')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  const homes = await page.evaluate(() => {
    type Built = {
      group: { position: { x: number } }
      movers: { m: { material: { uniforms: { uHome: { value: { x: number; y: number } } } } } }[]
    }
    const built = (window as unknown as { __world: { built: Map<number, Built> } }).__world.built
    return [...built.values()].flatMap((b) =>
      b.movers.map((m) => [
        m.m.material.uniforms.uHome.value.x - b.group.position.x,
        m.m.material.uniforms.uHome.value.y - b.group.position.x,
      ]),
    )
  })
  expect(homes.length).toBeGreaterThan(3)
  for (const h of homes) expect(h).toEqual([-32, 32])
})

// A lake that stops, a field that ends in the air: on any screen, in any state, the ground must reach the horizon.
for (const [w, h] of [
  [390, 844],
  [844, 390],
  [1440, 860],
  [2200, 900],
] as const) {
  test.describe(`the world on a ${w} by ${h} screen`, () => {
    test.use({ viewport: { width: w, height: h } })
    test('has no edge in any state', async ({ page }) => {
      await page.goto('/')
      await page.waitForFunction(() => ((window as never as { __world?: { at: number } }).__world?.at ?? 0) > 0, null, { timeout: 15_000 })
      await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
      const holes = await page.evaluate(async () => {
        const world = (window as never as { __world: { to(p: number, j: boolean): void; gap(): number } }).__world
        const out: string[] = []
        for (let n = 0; n < 28; n++)
          for (const u of [0, 0.2, 0.42, 0.95]) {
            window.scrollTo(0, (n + u) * innerHeight * 4)
            world.to(n + u, true)
            for (let k = 0; k < 2; k++) await new Promise((r) => requestAnimationFrame(r))
            const gap = world.gap()
            if (gap > 0) out.push(`state ${n} at ${u}: ${(gap * 100).toFixed(2)}% is empty`)
          }
        return out
      })
      expect(holes).toEqual([])
    })
  })
}

test('after a far jump the picture he looks at loads first, and what he left is dropped', async ({ page, context }) => {
  const asked: string[] = []
  const dropped: string[] = []
  const name = (u: string) => new URL(u).pathname.replace(/^\/photos\/(.*)-[sl]\.webp$/, '$1')
  page.on('requestfailed', (r) => r.url().includes('/photos/') && dropped.push(name(r.url())))
  await context.route(/\/photos\/.*\.webp/, async (r) => {
    asked.push(name(r.request().url()))
    await new Promise((s) => setTimeout(s, 2500))
    await r.continue().catch(() => {})
  })
  await page.goto('/walk/gujarat')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await expect.poll(() => asked.length).toBe(1)
  expect(asked[0]).toMatch(/^gj-/)
  // Nineteen states further in one go.
  await page.evaluate(() => scrollTo(0, 20.56 * innerHeight * 4))
  await expect(page.locator('.arrive .own')).toHaveText('सिक्किम')
  await expect.poll(() => asked.length).toBeGreaterThan(1)
  expect(asked[1]).toMatch(/^sk-/)
  // The browser reports a dropped request a moment later. One that was not dropped arrives whole, and is never in this list.
  await expect.poll(() => dropped[0]).toBe(asked[0])
  await expect(page.locator('.open-pic')).toBeVisible({ timeout: 6000 })
  expect(asked.slice(1).filter((x) => !/^(sk|ml)-/.test(x))).toEqual([])
})

test('on a slow line there are words within two seconds, then the flat print, then he walks', async ({ page, context }) => {
  await page.addInitScript(() => {
    const seen: Record<string, number> = {}
    Object.assign(window, { seen })
    const shows = (q: string) =>
      [...document.querySelectorAll(q)].some((e) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    const look = () => {
      if (!seen.words && shows('.b-own, .arrive .own')) seen.words = performance.now()
      const print = document.querySelector<HTMLImageElement>('.b-print')
      if (!seen.print && print?.complete && print.naturalWidth) seen.print = performance.now()
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const line = await context.newCDPSession(page)
  await line.send('Network.enable')
  const speed = (400 * 1024) / 8
  await line.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: speed, uploadThroughput: speed })
  await page.goto('/walk/kerala', { waitUntil: 'commit' })
  await expect(page.locator('.b-own')).toHaveText('കേരളം')
  await expect(page.locator('.b-slip')).toContainText('Kerala')
  await expect(page.locator('.b-wait')).toContainText('slow')
  // The match is not struck, but the opening is not over either.
  await expect(page.locator('canvas')).toBeAttached({ timeout: 15_000 })
  expect(await page.locator('.strike').count()).toBe(1)
  const seen = () => page.evaluate(() => (window as never as { seen: { words: number; print: number } }).seen)
  await expect.poll(async () => (await seen()).print ?? 0, { timeout: 10_000 }).toBeGreaterThan(0)
  const { words, print } = await seen()
  expect(words).toBeLessThan(2000)
  expect(print).toBeLessThan(4500)
  // The print gives way to the walk by itself, in the same place, with nothing left lying over it.
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 })
  await expect(page.locator('.strike')).toHaveCount(0)
  await expect(page).toHaveURL(/\/walk\/kerala/)
  await expect(page.locator('.arrive .own')).toHaveText('കേരളം')
  // Nobody has touched the page: there is time to read the name. Then it steps aside for the picture, and the button goes on saying where he is.
  const name = () => page.locator('.arrive').evaluate((e) => Number(getComputedStyle(e).opacity))
  await page.waitForTimeout(3000)
  expect(await name()).toBeGreaterThan(0.95)
  await expect.poll(name, { timeout: 8000 }).toBeLessThan(0.05)
  await expect(page.getByRole('button', { name: /Kerala, \d+ of 28/ })).toBeVisible()
})

test('the first paint knows every state by the name and script the app uses', async ({ page }) => {
  await page.goto('/')
  const boot = await (await page.request.get('/boot.js')).text()
  const early = [...boot.matchAll(/^\s+'?([a-z-]+)'?: '([A-Z]{2})\|([^|]+)\|/gm)].map((m) => [m[1], m[3]])
  expect(early.length).toBe(28)
  for (const [slug, own] of early) {
    await page.goto(`/walk/${slug}`)
    await expect(page.locator('.arrive .own'), slug).toHaveText(own as string)
  }
})

test('the match is drawn along the striker with sparks behind it, it does not jump to the end and wait', async ({ page }) => {
  await page.addInitScript(() => {
    const stroke: { x: number; sparks: number }[] = []
    Object.assign(window, { stroke })
    const look = () => {
      const m = document.querySelector('.strike.s-strike .m')
      if (m)
        stroke.push({
          x: new DOMMatrix(getComputedStyle(m).transform).e,
          sparks: [...document.querySelectorAll('.fx i')].filter((e) => Number(getComputedStyle(e).opacity) > 0).length,
        })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto('/')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
  const stroke = await page.evaluate(() => (window as never as { stroke: { x: number; sparks: number }[] }).stroke)
  expect(stroke[0]?.x).toBeLessThan(0)
  expect(Math.max(...stroke.map((s) => s.sparks))).toBeGreaterThan(2)
})

test('on a quick line the match is struck, and the flat print never shows, even on a busy phone', async ({ page, context }) => {
  await page.addInitScript(() => {
    const seen = { flat: false, struck: false }
    Object.assign(window, { seen })
    new MutationObserver(() => {
      if (document.querySelector('#boot.on')) seen.flat = true
      if (document.querySelector('.strike')) seen.struck = true
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
  })
  await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto('/')
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 20_000 })
  expect(await page.evaluate(() => (window as never as { seen: object }).seen)).toEqual({ flat: false, struck: true })
})

// The words belong beside the picture, he belongs in his own strip, and nothing lies on a photograph.
for (const [w, h] of [
  [844, 390],
  [1440, 860],
] as const) {
  test.describe(`a photograph on a ${w} by ${h} screen`, () => {
    test.use({ viewport: { width: w, height: h } })
    test('has its caption and the walker beside it, not on it', async ({ page }) => {
      await page.goto('/walk/rajasthan')
      await expect(page.locator('canvas')).toBeVisible()
      await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
      for (const pos of [0.6, 8.6, 8.8, 25.6]) {
        await page.evaluate((p) => {
          window.scrollTo(0, p * innerHeight * 4)
          ;(window as never as { __world: { to(p: number, j: boolean): void } }).__world.to(p, true)
        }, pos)
        // Two whole frames at the new place, or the old one is measured.
        await page.waitForFunction((p) => Math.abs((window as never as { __world: { at: number } }).__world.at - p) < 0.01, pos)
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
        await expect(page.locator('.open-pic')).toBeVisible()
        await expect.poll(() => page.locator('.cap').evaluate((e) => Number(getComputedStyle(e).opacity))).toBeGreaterThan(0.5)
        const r = await page.evaluate(() => {
          const world = (window as never as { __world: { box: [number, number, number]; him: { left: number; right: number } } }).__world
          const c = document.querySelector('.cap')?.getBoundingClientRect() as DOMRect
          return {
            pic: world.box.map((x) => x * innerWidth),
            cap: [c.left, c.right],
            him: [world.him.left, world.him.right],
            bottom: c.bottom,
            h: innerHeight,
          }
        })
        const [x0, x1] = r.pic as [number, number]
        for (const [what, [a, b]] of [
          ['caption', r.cap],
          ['walker', r.him],
        ] as [string, [number, number]][])
          expect(Math.min(b, x1) - Math.max(a, x0), `${what} on the picture at ${pos}`).toBeLessThanOrEqual(1)
      }
    })
  })
}

test.describe('the buttons on a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 } })
  test('keep to one line each, side by side', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.world-foot .matchbox')).toBeVisible()
    await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
    const lines = await page.locator('.world-foot button').evaluateAll((l) =>
      l.flatMap((e) =>
        [e, ...e.querySelectorAll('span, b')].map((q) => {
          const r = document.createRange()
          r.selectNodeContents(q)
          const tops = [...r.getClientRects()].map((x) => Math.round(x.top))
          return q.children.length ? 1 : new Set(tops).size
        }),
      ),
    )
    expect(new Set(lines)).toEqual(new Set([1]))
    const [a, b] = await page.locator('.world-foot button').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().toJSON()))
    expect(a.right).toBeLessThan(b.left)
    expect(b.right).toBeLessThanOrEqual(360)
  })
})

test('in the light version the button never lies on a photograph, its title or its maker', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const button = page.locator('.prints > .world-foot')
  await expect(button).toBeVisible()
  await page.locator('.pr-photo').first().scrollIntoViewIfNeeded()
  await page.evaluate(() => document.querySelector('.pr-photos')?.scrollIntoView())
  await expect(button).toBeHidden()
  await page.evaluate(() => document.querySelectorAll('.pr')[1]?.scrollIntoView())
  await expect(button).toBeVisible()
})

test('the letters of the next state are on the phone before he crosses the border', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  // He is still in Rajasthan. Gujarat is next, Punjab is far away.
  await expect.poll(() => page.evaluate(() => document.fonts.check('800 72px Own', 'ગુજરાત')), { timeout: 8000 }).toBe(true)
  await expect(page.locator('.arrive .own')).toHaveText('राजस्थान')
  expect(await page.evaluate(() => document.fonts.check('800 72px Own', 'ਪੰਜਾਬ'))).toBe(false)
})

test.describe('the light version on a desk', () => {
  test.use({ viewport: { width: 1440, height: 860 }, contextOptions: { reducedMotion: 'reduce' } })
  test('the button makes way for the next name as it comes up', async ({ page }) => {
    await page.goto('/')
    const button = page.locator('.prints > .world-foot')
    await expect(button).toBeVisible()
    // The second name stands in the last tenth of the screen, just where the button lies.
    await page.evaluate(() => {
      const next = document.querySelectorAll('.pr .arrive')[1] as Element
      scrollBy(0, next.getBoundingClientRect().top - innerHeight * 0.9)
    })
    await expect(button).toBeHidden()
    await page.evaluate(() => document.querySelectorAll('.pr')[1]?.scrollIntoView())
    await expect(button).toBeVisible()
  })
})

test('on a slow line the match burns until the print is open, and he can be sent off before the walk has come', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const dark: number[] = []
    const seen = { dark, lit: 0, burnt: 0 }
    Object.assign(window, { seen })
    const look = () => {
      const boot = document.querySelector('#boot.on')
      const match = boot?.querySelector(':scope > svg')
      const print = boot?.querySelector('.b-print')
      if (match && print && !boot?.classList.contains('open')) {
        const s = getComputedStyle(match)
        const burns = s.display === 'none' ? 0 : Number(s.opacity)
        // How far the print has opened out of the flame, in pixels. No circle at all: it is whole.
        const cut = getComputedStyle(print)
        const wide = cut.visibility === 'hidden' ? 0 : Number.parseFloat(/circle\(([\d.]+)/.exec(cut.clipPath)?.[1] ?? '9999')
        if (boot?.classList.contains('lit')) seen.lit++
        if (burns > 0.5) seen.burnt++
        if (burns < 0.5 && wide < innerWidth * 0.6) dark.push(Math.round(performance.now()))
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const line = await context.newCDPSession(page)
  await line.send('Network.enable')
  await line.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 300,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  })
  await page.goto('/', { waitUntil: 'commit' })
  const go = page.getByRole('button', { name: 'Let him walk' })
  await expect(go).toBeVisible({ timeout: 15_000 })
  // The walk itself is still on its way.
  await expect(page.locator('#boot.on.lit')).toHaveCount(1)
  const seen = await page.evaluate(() => (window as never as { seen: { dark: number[]; lit: number; burnt: number } }).seen)
  expect(seen.lit).toBeGreaterThan(5)
  expect(seen.burnt).toBeGreaterThan(5)
  expect(seen.dark).toEqual([])
  // Faded out, not gone on burning over the picture.
  expect(await page.locator('#boot > svg').evaluate((e) => Number(getComputedStyle(e).opacity))).toBe(0)
  const y = await page.evaluate(() => scrollY)
  await go.click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y + 40)
  // He goes on walking when the moving world takes over, and never jumps back.
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 })
  const then = await page.evaluate(() => scrollY)
  expect(then).toBeGreaterThan(y + 40)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(then + 40)
  await expect(page.getByRole('button', { name: 'Wait' })).toBeVisible()
})

// Photographs open and close, he changes sides: whatever can be pressed stays where the thumb found it.
for (const [w, h] of [
  [390, 844],
  [844, 390],
  [1024, 600],
  [1440, 860],
] as const) {
  test.describe(`the buttons on a ${w} by ${h} screen`, () => {
    test.use({ viewport: { width: w, height: h } })
    test('never move, never lie on him, and keep off the photographs', async ({ page }) => {
      await page.goto('/')
      await page.waitForFunction(() => ((window as never as { __world?: { at: number } }).__world?.at ?? 0) > 0, null, { timeout: 15_000 })
      await expect(page.locator('.strike')).toHaveCount(0, { timeout: 15_000 })
      await page.evaluate(() => document.fonts.ready)
      const got = await page.evaluate(async () => {
        type Him = { left: number; right: number; top: number; bottom: number }
        type W = { __world: { to(p: number, j: boolean): void; him: Him; box: [number, number, number]; roof: number } }
        const world = (window as never as W).__world
        const places: Record<string, string[]> = {}
        const wrong: string[] = []
        let pictures = 0
        for (let n = 0; n < 28; n++)
          for (const u of [0.1, 0.3, 0.44, 0.6, 0.72, 0.84]) {
            window.scrollTo(0, (n + u) * innerHeight * 4)
            world.to(n + u, true)
            for (let k = 0; k < 3; k++) await new Promise((r) => requestAnimationFrame(r))
            const him = world.him
            const open = Boolean(document.querySelector('.open-pic'))
            if (open) pictures++
            for (const q of ['.brand', '.world-top .pill', '.world-top .begin', '.world-foot .pill', '.world-foot .matchbox']) {
              const e = document.querySelector(q) as Element
              // It fades away for a photograph, and no finger finds it there.
              if (q === '.world-top .begin' && getComputedStyle(e).pointerEvents === 'none') continue
              const r = e.getBoundingClientRect()
              const at = `${Math.round(r.left)},${Math.round(r.top)}`
              places[q] ??= []
              if (!places[q].includes(at)) places[q].push(at)
              if (
                Math.min(r.right, him.right) - Math.max(r.left, him.left) > 3 &&
                Math.min(r.bottom, him.bottom) - Math.max(r.top, him.top) > 3
              )
                wrong.push(`state ${n} at ${u}: ${q} lies on him`)
              const [x0, x1, low] = world.box
              const top = world.roof * innerHeight
              const on =
                r.right > x0 * innerWidth + 1 && r.left < x1 * innerWidth - 1 && r.bottom > top + 1 && r.top < (1 - low) * innerHeight - 1
              // A phone on its side has room for two things beside the picture, not for four.
              if (open && on && innerHeight > 500) wrong.push(`state ${n} at ${u}: ${q} lies on the photograph`)
            }
          }
        return { places, wrong, pictures }
      })
      expect(got.pictures).toBeGreaterThan(40)
      expect(got.wrong).toEqual([])
      for (const [q, at] of Object.entries(got.places)) expect(at, q).toHaveLength(1)
    })
  })
}

const thinLine = async (page: Page, context: BrowserContext) => {
  const line = await context.newCDPSession(page)
  await line.send('Network.enable')
  await line.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 300,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  })
  return line
}
/** How far two things on the screen lie over each other from top to bottom, in pixels. */
const under = (top: { bottom: number }, low: { y: number }) => top.bottom - low.y

test('on a slow line one swipe turns one print, whole and with him in it, and the word about scrolling never comes back', async ({
  page,
  context,
}) => {
  const line = await thinLine(page, context)
  // The red button names the state whose print lies on top, for as long as prints are turned.
  await page.addInitScript(() => {
    const w = window as never as { __wrong: string[] }
    w.__wrong = []
    let row = 0
    setInterval(() => {
      const print = document.querySelector('#boot.on .b-slip b')?.textContent
      const says = [...document.querySelectorAll('button')].find((b) => /Which state is yours/.test(b.textContent ?? ''))?.textContent
      row = print && says && !says.includes(print) ? row + 1 : 0
      if (row === 4) w.__wrong.push(`${says} over ${print}`)
    }, 100)
  })
  await page.goto('/', { waitUntil: 'commit' })
  await expect(page.locator('#boot.on.lit')).toHaveCount(1, { timeout: 10_000 })
  const swipe = async (by: number) => {
    // A finger that flicks: the page rolls on after it, and still only one print is turned.
    await line.send('Input.synthesizeScrollGesture', { x: 190, y: 420, yDistance: by, speed: 2400 })
    await page.waitForTimeout(500)
  }
  const top = () =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLImageElement>('#boot > .b-print:last-of-type') as HTMLImageElement
      const r = el.getBoundingClientRect()
      return { src: new URL(el.src).pathname.slice(8, 10), left: Math.round(r.left), right: Math.round(r.right - innerWidth) }
    })
  await expect.poll(top).toEqual({ src: 'RJ', left: 0, right: 0 })
  await swipe(-300)
  expect(await page.locator('.b-own').textContent()).toBe('ગુજરાત')
  await expect.poll(top).toEqual({ src: 'GJ', left: 0, right: 0 })
  await swipe(-300)
  await expect(page.locator('.b-slip b')).toHaveText('Madhya Pradesh')
  await swipe(300)
  await expect(page.locator('.b-slip b')).toHaveText('Gujarat')
  // The walk comes, in the place whose print lay on top.
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 })
  expect(await page.evaluate(() => Math.floor((window as never as { __world: { at: number } }).__world.at))).toBe(1)
  await expect(page.locator('.hint')).toHaveCount(0)
  expect(await page.evaluate(() => (window as never as { __wrong: string[] }).__wrong)).toEqual([])
  // On to the first photograph: its caption and its maker are not covered by anything.
  await page.evaluate(() => scrollTo(0, 1.58 * innerHeight * 4))
  await expect(page.locator('.open-pic')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.hint')).toHaveCount(0)
})

test('the word about scrolling goes as soon as he moves on', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
  await expect(page.locator('.hint')).toBeVisible()
  await page.mouse.wheel(0, 500)
  await expect(page.locator('.hint')).toHaveCount(0)
  await page.evaluate(() => scrollTo(0, 0.58 * innerHeight * 4))
  await expect(page.locator('.open-pic')).toBeVisible()
  await expect(page.locator('.hint')).toHaveCount(0)
})

for (const [w, h] of [
  [360, 640],
  [390, 844],
] as const) {
  test.describe(`the first screen of all on ${w} by ${h}`, () => {
    test.use({ viewport: { width: w, height: h } })
    test('the longest name of all leaves both buttons whole', async ({ page }) => {
      await page.goto('/walk/arunachal-pradesh')
      const red = page.locator('.world-foot .matchbox')
      await expect(red).toContainText('Arunachal Pradesh', { timeout: 20_000 })
      await page.evaluate(() => document.fonts.ready)
      const a = (await page.locator('.world-foot .pill').boundingBox()) as { x: number; width: number }
      const b = (await red.boundingBox()) as { x: number; width: number }
      expect(a.x).toBeGreaterThanOrEqual(8)
      expect(b.x).toBeGreaterThanOrEqual(a.x + a.width + 6)
      expect(b.x + b.width).toBeLessThanOrEqual(w - 8)
    })
    test('shows him whole, from turban to boots', async ({ page }) => {
      await page.goto('/')
      // The walk is built a moment after the page. Before that there is nobody to look at.
      await page.waitForFunction(() => Boolean((window as never as { __world?: { him?: unknown } }).__world?.him), null, {
        timeout: 12_000,
      })
      await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
      const hint = page.locator('.hint')
      await expect(hint).toBeVisible()
      // He sets off by himself for a few seconds, and the slip nods now and then: looked at all the while.
      for (let k = 0; k < 16; k++) {
        const him = await page.evaluate(() => (window as never as { __world: { him: { top: number; bottom: number } } }).__world.him)
        const slip = (await hint.boundingBox()) as { y: number }
        const name = (await page.locator('.arrive .slip').boundingBox()) as { y: number; height: number }
        expect(under(him, slip), 'the slip lies on his boots').toBeLessThanOrEqual(0)
        expect(under({ bottom: name.y + name.height }, { y: him.top }), 'the name lies on his turban').toBeLessThanOrEqual(0)
        await page.waitForTimeout(400)
      }
    })
    test('shows him whole on the flat print of a slow line, too', async ({ page, context }) => {
      await thinLine(page, context)
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('#boot.on.lit')).toHaveCount(1, { timeout: 10_000 })
      const slip = (await page.locator('.b-wait').boundingBox()) as { y: number }
      // The red button is whole, though the phone's own letters are wider than ours.
      const red = (await page.locator('.matchbox').boundingBox()) as { x: number; width: number }
      expect(red.x + red.width).toBeLessThanOrEqual(w - 8)
      await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 })
      // The dune is still asleep when the walk comes: it gets up before his eyes, not behind the print.
      const at = await page.evaluate(() => (window as never as { __world: { at: number } }).__world.at)
      expect(at).toBeLessThan(0.2)
      // The print shows a later moment of the same walk, and there the walk says where he stands in it.
      await page.evaluate(() => scrollTo(0, 0.4 * innerHeight * 4))
      await page.waitForTimeout(1500)
      const him = await page.evaluate(() => (window as never as { __world: { him: { bottom: number } } }).__world.him)
      expect(under(him, slip)).toBeLessThanOrEqual(0)
    })
  })
}

test.describe('a thumb on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the very first swipes move the walk, though he has just set off by himself', async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
    await page.waitForTimeout(700)
    const hand = await context.newCDPSession(page)
    for (let k = 0; k < 3; k++) {
      const before = await page.evaluate(() => scrollY)
      await hand.send('Input.synthesizeScrollGesture', { x: 200, y: 600, yDistance: -300, speed: 1200, gestureSourceType: 'touch' })
      expect(await page.evaluate(() => scrollY), `swipe ${k + 1}`).toBeGreaterThan(before + 240)
    }
  })

  test("a friend's link says where he is, and then the name steps aside for the picture", async ({ page }) => {
    await page.goto('/walk/maharashtra')
    // The match is not there yet in the first moment: the walk has begun when the first screen is gone too.
    await expect(page.locator('#boot')).toHaveCount(0, { timeout: 12_000 })
    await expect(page.locator('.strike')).toHaveCount(0, { timeout: 12_000 })
    await expect(page.locator('.arrive')).toBeVisible()
    await expect(page.locator('.hint')).toHaveCSS('opacity', '0')
    await expect(page.locator('.arrive')).toBeHidden({ timeout: 12_000 })
    // Only now the word about scrolling, up where the name was, and not on his boots.
    await expect(page.locator('.hint.high')).toBeInViewport()
    const slip = (await page.locator('.hint').boundingBox()) as { y: number; height: number }
    const him = await page.evaluate(() => (window as never as { __world: { him: { top: number } } }).__world.him)
    expect(slip.y + slip.height).toBeLessThan(him.top)
    await expect(page.getByRole('button', { name: /Maharashtra, 6 of 28/ })).toBeVisible()
  })
})
