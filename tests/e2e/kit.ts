import { type BrowserContext, test as base, expect, type Page } from '@playwright/test'
import { fixture } from '../fixture'

export { expect }
export const PACK = { name: 'trip.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture())) }
/** Any uncaught error or console error fails the test it happened in. */
export const test = base.extend<{ quiet: string[] }>({
  quiet: [
    async ({ context }, use) => {
      const errors: string[] = []
      const watch = (p: Page) => {
        p.on('pageerror', (e) => errors.push(`uncaught: ${e.message}`))
        p.on(
          'console',
          (m) =>
            m.type() === 'error' && errors.push(`console: ${m.text()} ${/^Failed to load/.test(m.text()) ? m.location().url : ''}`.trim()),
        )
      }
      context.on('page', watch)
      // Chromium itself writes an error for a request that is under way when the signal goes. The app asks for the clock once after
      // it has opened, so the signal goes when the page has come to rest. Any request after that still fails the test.
      const cut = context.setOffline.bind(context)
      context.setOffline = async (off) => {
        if (off) await Promise.all(context.pages().map((p) => p.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {})))
        await cut(off)
      }
      // The site is lighter on a dying battery. The tests must not depend on the one in this machine.
      await context.addInitScript(() => {
        Object.assign(navigator, { getBattery: async () => ({ level: 1, charging: true }) })
      })
      await use(errors)
      expect(errors).toEqual([])
    },
    { auto: true },
  ],
})
export const ist = (s: string) => new Date(`${s}:00+05:30`)
export async function open(page: Page, when: string, trip?: ReturnType<typeof fixture>) {
  await page.clock.setSystemTime(ist(when))
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', trip ? { ...PACK, buffer: Buffer.from(JSON.stringify(trip)) } : PACK)
  await expect(page.locator('.tabs')).toBeVisible()
}
/** Waits until the service worker holds the whole companion. */
export async function readyOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100))
    for (let i = 0; i < 100; i++) {
      const k = (await caches.keys()).find((x) => x.startsWith('core-'))
      if (k && (await (await caches.open(k)).keys()).length > 10) return
      await new Promise((r) => setTimeout(r, 100))
    }
    throw new Error('the companion never became available offline')
  })
}
export const airplane = (c: BrowserContext, on = true) => c.setOffline(on)
