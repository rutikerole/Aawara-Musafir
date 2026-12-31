import type { Page } from '@playwright/test'
import india from '../../src/data/india.json' with { type: 'json' }
import { town } from '../fixture'
import { streetsTrip } from '../map-kit'
import { expect, ist, open, test } from './kit'

/** The close map: what a tired person sees in the first seconds outside of a station, with one hand and no signal. */
const TRIP = { name: 'trip.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(streetsTrip())) }
async function street(page: Page, when: string) {
  await page.clock.setSystemTime(ist(when))
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', TRIP)
  await expect(page.locator('.tabs')).toBeVisible()
  await page.goto('/map')
  await expect(page.locator('.map-near')).toBeVisible()
  await expect(page.locator('.map canvas')).toHaveAttribute('data-k', /\d/)
  // It opens on the country and is on the streets a moment later. Only then is it there.
  await expect.poll(() => scale(page)).toBeGreaterThan(400)
}
/** The names of all things that stand on the map now. */
const things = (page: Page) => page.locator('.map canvas').getAttribute('data-things')
const scale = async (page: Page) => Number(await page.locator('.map canvas').getAttribute('data-k'))
const row = (page: Page, text: string) => page.locator('.map-near li', { hasText: text })

test('out of the station: here, the way to the bed on foot, the next train, and help', async ({ page, context }) => {
  await street(page, '2027-01-05T20:15')
  await context.setOffline(true)
  await expect(page.locator('.map-where')).toContainText('Town 7')
  await expect(page.locator('.map-where')).toContainText('You are here, by the plan')
  const first = page.locator('.map-near li').first()
  await expect(first).toContainText('Tonight')
  await expect(first).toContainText('Station road 6')
  await expect(first).toContainText(/\d+ min/)
  await expect(first).toContainText('Your way starts on the north side of the tracks')
  await expect(row(page, 'Wed 14:00 train to Town 8')).toContainText('Here')
  await expect(page.locator('.needs button')).toHaveText([/Pharmacy\d+ m/, /ATM\d+ m/, /Water\d+ m/, /Police\d+ m/, /Hospital\d+ m/])
  await expect.poll(() => things(page)).toMatch(/^you\|bed\|board Town 7/)
  await expect(page.locator('.map canvas')).toHaveAttribute('aria-label', /Tonight: Station road 6, \d+ minutes on foot, north/)
})

test('one tap shows the way to a chemist, the next tap another one, and Back brings the evening back', async ({ page }) => {
  await street(page, '2027-01-05T20:15')
  const chip = page.getByRole('button', { name: /Pharmacy/ })
  await chip.first().click()
  await expect(page.locator('.map-near li')).toHaveCount(1)
  await expect(page.locator('.map-near li')).toContainText('Corner Chemist')
  await expect.poll(() => things(page)).toContain('other')
  await page.locator('.needs button', { hasText: 'Pharmacy' }).click()
  await expect(page.locator('.map-near li')).toContainText('Another one')
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(row(page, 'Tonight')).toBeVisible()
  // A hospital for eyes is nearer, but it does not take a broken leg.
  await page.locator('.needs button', { hasText: 'Hospital' }).click()
  await expect(page.locator('.map-near li')).toContainText('Town Hospital')
})

test('the pictures of the states are fetched for whoever comes closer, never while flying past them', async ({ page }) => {
  const asked: string[] = []
  // The first screen has the print of today behind it. What counts here is what the map asks for.
  page.on('request', (r) => r.url().includes('/prints/') && page.url().endsWith('/map') && asked.push(r.url()))
  await street(page, '2027-01-05T20:15')
  await page.getByRole('button', { name: 'All India' }).click()
  await expect.poll(() => scale(page)).toBeLessThan(1)
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect.poll(() => scale(page)).toBeGreaterThan(400)
  expect(asked).toEqual([])
  await page.getByRole('button', { name: 'All India' }).click()
  await expect.poll(() => scale(page)).toBeLessThan(1)
  for (const k of [0.7, 1.4]) {
    await page.getByRole('button', { name: 'Closer' }).click()
    await expect.poll(() => scale(page)).toBeGreaterThan(k)
  }
  await expect.poll(() => asked.length).toBeGreaterThan(0)
})

test('from far away the map names where the next ride ends, and where the bed of tonight is', async ({ page }) => {
  const names = () =>
    page
      .locator('canvas')
      .first()
      .evaluate((c) => ((c as HTMLCanvasElement).dataset.names ?? '').split('|'))
  let looked = 0
  for (const [time, next] of [
    ['2027-01-05T10:00', 'Town 7'],
    ['2027-01-06T17:00', 'Town 8'],
    ['2027-01-12T10:00', 'Town 14'],
  ] as const) {
    if (looked++) {
      await page.clock.setSystemTime(ist(time))
      await page.goto('/map')
    } else await street(page, time)
    // On board the map opens on the whole country by itself.
    await expect(page.locator('main')).toContainText('All India')
    const country = page.getByRole('button', { name: 'All India' })
    if (await country.count()) await country.click()
    await expect.poll(() => scale(page)).toBeLessThan(1)
    await expect.poll(names, time).toContain(next)
    // A mark for several days never lies on the number of another one.
    await expect(page.locator('canvas').first(), time).toHaveAttribute('data-hidden', '')
  }
})

test('streets, day and country always land on something, also when the train is still rolling', async ({ page }) => {
  await street(page, '2027-01-05T20:15')
  const close = await scale(page)
  await page.getByRole('button', { name: 'Today' }).click()
  await expect(page.locator('.map-near')).toBeHidden()
  await expect.poll(() => scale(page)).toBeLessThan(close)
  await page.getByRole('button', { name: 'All India' }).click()
  await expect.poll(() => scale(page)).toBeLessThan(1)
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect.poll(() => scale(page)).toBeCloseTo(close, 0)
  await expect.poll(() => things(page)).toContain('bed')
  // On the way the map opens on the country, and the streets are those of the place where he steps out.
  await page.clock.setSystemTime(ist('2027-01-06T17:00'))
  await page.goto('/map')
  await expect(page.locator('.map-count')).toContainText('On the way to Town 8, 20:00')
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect(page.locator('.map-where')).toContainText('You get off here at 20:00')
  await expect.poll(() => things(page)).toMatch(/bed.*board Town 8/)
})

test('a day on the far map opens the streets of its evening, and Today comes back', async ({ page }) => {
  await street(page, '2027-01-05T20:15')
  await page.getByRole('button', { name: 'All India' }).click()
  await expect.poll(() => scale(page)).toBeLessThan(1)
  // It glides out. A tap aimed at a moving map lands on the next town.
  await expect
    .poll(async () => {
      const was = await scale(page)
      await page.waitForTimeout(150)
      return (await scale(page)) === was
    })
    .toBe(true)
  const box = await page.locator('.map canvas').boundingBox()
  if (!box) throw new Error('no map')
  // The same Mercator as src/atlas/project.ts, which needs a bundler for its map file.
  const { w, e, n } = india.box
  const up = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
  const x = ((town(21).lng - w) / (e - w)) * 1000
  const y = ((up(n) - up(town(21).lat)) * 180_000) / (e - w) / Math.PI
  const k = await scale(page)
  await page.mouse.click(box.x + box.width / 2 + (x - india.w / 2) * k, box.y + box.height / 2 + (y - india.h / 2) * k)
  const card = page.locator('.map-card')
  await expect(card).toContainText('Day 20')
  await card.getByRole('button', { name: 'Streets' }).click()
  await expect(page.locator('.map-where')).toContainText('Town 21')
  await expect(page.locator('.map-where')).toContainText('Day 20')
  await expect(row(page, 'Tonight')).toContainText('Station road 20')
  await page.getByRole('button', { name: 'Today' }).click()
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect(page.locator('.map-where')).toContainText('Town 7')
})

test('the phone knows better than the plan, and says how sure it is', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  const at = town(7)
  await context.setGeolocation({ latitude: at.lat + 0.003, longitude: at.lng + 0.003, accuracy: 40 })
  await street(page, '2027-01-05T20:15')
  const before = await row(page, 'Tonight').locator('.far').textContent()
  await page.getByRole('button', { name: 'Find me' }).click()
  await expect(page.locator('.map-where')).toContainText('Your phone says so, within 40 m')
  await expect.poll(() => row(page, 'Tonight').locator('.far').textContent()).not.toBe(before)
  await expect(page.getByRole('button', { name: 'Me', exact: true })).toBeVisible()
  // Far from the plan it says that too.
  await context.setGeolocation({ latitude: at.lat + 1.8, longitude: at.lng, accuracy: 900 })
  await expect(page.locator('.map-near')).toContainText('km from where the plan thinks')
  await expect(page.locator('.map-where')).toContainText('Only roughly: within 900 m')
  // No streets there: his button shows the land around him, not an empty page.
  await context.setGeolocation({ latitude: at.lat + 0.45, longitude: at.lng, accuracy: 40 })
  await expect(page.locator('.map-near')).toContainText('No streets are saved for this place')
  await page.getByRole('button', { name: 'Me', exact: true }).click()
  await expect.poll(() => scale(page)).toBeLessThan(20)
})

test('without permission and without a fix the map stays, and says what to do', async ({ page }) => {
  await page.addInitScript(() => {
    const code = () => Number(sessionStorage.getItem('gps') ?? 1)
    navigator.geolocation.watchPosition = (_ok, no) => {
      setTimeout(() => no?.({ code: code(), message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 50)
      return 1
    }
  })
  await street(page, '2027-01-05T20:15')
  await page.getByRole('button', { name: 'Find me' }).click()
  await expect(page.locator('.map-note', { hasText: 'Location is off for this app' })).toBeVisible()
  await expect(row(page, 'Tonight')).toBeVisible()
  await page.evaluate(() => sessionStorage.setItem('gps', '3'))
  await page.getByRole('button', { name: 'Find me' }).click()
  await expect(page.locator('.map-note', { hasText: 'No position yet' })).toBeVisible()
  await expect(page.locator('.map-where')).toContainText('You are here, by the plan')
})

test('where no streets are saved it says so and shows the land, not an empty page', async ({ page }) => {
  await open(page, '2027-01-05T20:15')
  await page.goto('/map')
  await page.getByRole('button', { name: 'Today' }).click()
  await page.getByRole('button', { name: 'Streets' }).click()
  await expect(page.locator('.map-near')).toContainText('No streets are saved for this place')
  await expect(row(page, 'Tonight')).toContainText('ask the way')
  await expect.poll(() => scale(page)).toBeLessThan(20)
})

test('buttons, two taps and two fingers zoom', async ({ page }) => {
  await street(page, '2027-01-05T20:15')
  await expect.poll(() => things(page)).toContain('bed')
  const k = await scale(page)
  await page.getByRole('button', { name: 'Closer' }).click()
  await expect.poll(() => scale(page)).toBeGreaterThan(k * 1.7)
  await page.getByRole('button', { name: 'Further away' }).click()
  await expect.poll(() => scale(page)).toBeCloseTo(k, -1)
  await page.mouse.dblclick(200, 260)
  await expect.poll(() => scale(page)).toBeGreaterThan(k * 1.7)
  const now = await scale(page)
  await page.locator('.map canvas').evaluate((c) => {
    c.setPointerCapture = () => {}
    const f = (type: string, id: number, x: number) =>
      c.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: 250, bubbles: true, pointerType: 'touch' }))
    f('pointerdown', 1, 100)
    f('pointerdown', 2, 300)
    f('pointermove', 1, 150)
    f('pointermove', 2, 250)
    f('pointerup', 1, 150)
    f('pointerup', 2, 250)
  })
  await expect.poll(() => scale(page)).toBeLessThan(now * 0.6)
})

for (const [w, h] of [
  [360, 640],
  [390, 844],
  [844, 390],
  [1440, 860],
] as const)
  for (const text of [100, 200])
    test(`at ${w}x${h} with letters at ${text} %, everything is on the screen and big enough for a thumb`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h })
      if (text > 100)
        await page.addInitScript((t) => {
          addEventListener('DOMContentLoaded', () => {
            const s = document.createElement('style')
            s.textContent = `html{font-size:${t}%!important}`
            document.head.append(s)
          })
        }, text)
      await street(page, '2027-01-05T20:15')
      await expect.poll(() => things(page)).toMatch(/you\|bed/)
      const bad = await page.evaluate(() => {
        const out: string[] = []
        const tabs = document.querySelector('.tabs')?.getBoundingClientRect()
        for (const e of document.querySelectorAll('.map button, .map-near a')) {
          const r = e.getBoundingClientRect()
          const name = e.textContent?.slice(0, 20)
          if (r.width < 44 || r.height < 43.5) out.push(`${name} is ${Math.round(r.width)}x${Math.round(r.height)}`)
          if (r.left < -0.5 || r.right > innerWidth + 0.5) out.push(`${name} leaves the screen`)
        }
        const tools = document.querySelector('.map-tools')?.getBoundingClientRect()
        const card = document.querySelector('.map-near')?.getBoundingClientRect()
        const map = document.querySelector('.map')?.getBoundingClientRect()
        if (!tools || !card || !map || !tabs) return ['something is missing']
        if (tools.bottom > tabs.top || tools.top < 0) out.push('the buttons are hidden')
        if (card.bottom > tabs.top + 0.5) out.push('the card lies under the bar')
        if ((document.querySelector('.map-near')?.scrollWidth ?? 0) > card.width) out.push('the card is wider than the screen')
        if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen')
        // The map itself keeps enough room to be a map.
        const room = card.width > innerWidth * 0.75 ? tools.top : map.height
        if (room < 200) out.push(`only ${Math.round(room)} px are left for the map`)
        return out
      })
      expect(bad).toEqual([])
    })

test('"Today" always has him in the picture, on every day of the trip', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page, '2027-01-01T10:00')
  await page.goto('/map')
  const out: string[] = []
  for (let i = 0; i < 28; i++) {
    const at = new Date(ist('2026-12-31T10:00').getTime() + i * 86_400_000)
    await page.clock.setSystemTime(at)
    await page.reload()
    await page.getByRole('button', { name: 'Today', exact: true }).click()
    const map = page.locator('.map canvas')
    // The flight over the map takes a moment. Then the scale stands still.
    let old = ''
    await expect
      .poll(
        async () => {
          const now = `${await map.getAttribute('data-k')} ${await map.getAttribute('data-you')}`
          const same = now === old
          old = now
          return same
        },
        { intervals: [200] },
      )
      .toBe(true)
    const box = await map.boundingBox()
    const [x = -1, y = -1] = ((await map.getAttribute('data-you')) ?? '').split(',').map(Number)
    if (!box || x < 8 || y < 40 || x > box.width - 8 || y > box.height) out.push(`${at.toISOString()}: ${x},${y}`)
  }
  expect(out).toEqual([])
})

test('+ on the whole country goes to him, not to the middle of India', async ({ page }) => {
  await open(page, '2027-01-01T10:00')
  await page.goto('/map')
  const map = page.locator('.map canvas')
  for (const d of ['2027-01-04', '2027-01-15', '2027-01-24']) {
    await page.clock.setSystemTime(ist(`${d}T04:00`))
    await page.reload()
    // A town without a street map opens with the whole country already.
    const all = page.getByRole('button', { name: 'All India' })
    if (await all.count()) await all.click()
    await expect.poll(() => scale(page)).toBeLessThan(1)
    for (let i = 0; i < 2; i++) {
      await page.getByRole('button', { name: 'Closer' }).click()
      await page.waitForTimeout(900)
    }
    const box = await map.boundingBox()
    const [x = -1, y = -1] = ((await map.getAttribute('data-you')) ?? '').split(',').map(Number)
    expect(x, d).toBeGreaterThan(8)
    expect(y, d).toBeGreaterThan(40)
    expect(x, d).toBeLessThan((box?.width ?? 0) - 8)
    expect(y, d).toBeLessThan(box?.height ?? 0)
  }
})
