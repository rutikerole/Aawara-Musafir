import type { BrowserContext, Page } from '@playwright/test'
import { PORT } from '../../playwright.config'
import { expect } from './kit'

export const BASE = `http://localhost:${PORT}`
/** A page of this site that is not the app. Every other address is answered with the app by its offline worker. */
export const QUIET = '/api/status'

/**
 * A phone that can be made really full: the browser itself refuses, with its own error, at the end of the write.
 * Call it before the app opens. The browser remembers how much room it saw last, and only looks again when a write is larger
 * than that. So the phone starts small, and one write that is too big makes it look.
 */
export async function smallPhone(context: BrowserContext, page: Page) {
  const SMALL = 60_000_000
  await page.goto(QUIET)
  const cdp = await context.newCDPSession(page)
  const limit = (n: number) => cdp.send('Storage.overrideQuotaForOrigin', { origin: BASE, quotaSize: n })
  const used = async () => (await cdp.send('Storage.getUsageAndQuota', { origin: BASE })).usage
  await limit(SMALL)
  const probe = (n: number) =>
    page.evaluate(
      (n) =>
        new Promise((ok) => {
          const r = indexedDB.open('aawara')
          r.onsuccess = () => {
            const t = r.result.transaction('kv', 'readwrite')
            t.objectStore('kv').put({ k: 'probe', v: new Blob([new Uint8Array(n)]) })
            const end = (say?: string) => {
              r.result.close()
              ok(say)
            }
            t.oncomplete = () => end('kept')
            t.onabort = () => end(t.error?.name)
          }
        }),
      n,
    )
  return {
    used,
    limit,
    /** `spare`: the room set aside on day one is still there. `room`: bytes that still fit. */
    async fill({ spare = false, room = 0 } = {}) {
      if (!spare) await dropRow(page, 'kv', 'ballast')
      await limit((await used()) + room)
      expect(await probe(SMALL)).toBe('QuotaExceededError')
    },
    /** He deleted some videos. */
    async free() {
      await limit(500_000_000)
    },
  }
}
const dropRow = (page: Page, table: string, key: string) =>
  page.evaluate(
    ([table = '', key = '']) =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onsuccess = () => {
          const t = r.result.transaction(table, 'readwrite')
          t.objectStore(table).delete(key)
          t.oncomplete = () => ok(r.result.close())
          t.onabort = () => no(t.error)
        }
      }),
    [table, key],
  )

/** He has to be able to see it: on the screen, and with nothing in front of it. */
export async function expectSaid(page: Page, words: RegExp) {
  const t = page.locator('.toast')
  await expect(t).toContainText(words)
  await expect
    .poll(() =>
      t.evaluate((e) => {
        const r = e.getBoundingClientRect()
        const top = document.elementsFromPoint(r.x + r.width / 2, r.y + 6)[0]
        // An open sheet makes everything behind it untouchable, so the browser names the sheet even when the words lie on top of it.
        return e.contains(top ?? null) || e.matches(':popover-open')
      }),
    )
    .toBe(true)
}

/** Reads one table as it is on the disk, past everything the app holds in memory. */
export const onDisk = <T = Record<string, unknown>>(page: Page, table: string): Promise<T[]> =>
  page.evaluate(
    (table) =>
      new Promise((ok, no) => {
        const r = indexedDB.open('aawara')
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const g = r.result.transaction(table).objectStore(table).getAll()
          g.onsuccess = () => {
            r.result.close()
            ok(g.result as never)
          }
        }
      }),
    table,
  )
