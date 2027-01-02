import type { Page } from '@playwright/test'
import { expect, open, test } from './kit'
import { expectSaid, onDisk, smallPhone } from './steady-kit'

/** Pages, photos and a ticket, written straight into the database: only the way out and back is tested here. */
const fill = (page: Page, photos: number, size: number) =>
  page.evaluate(
    async ([photos = 0, size = 0]) => {
      const db = await new Promise<IDBDatabase>((ok) => {
        const r = indexedDB.open('aawara')
        r.onsuccess = () => ok(r.result)
      })
      const t = db.transaction(['files', 'journal'], 'readwrite')
      const list = []
      for (let i = 0; i < photos; i++) {
        const bytes = new Uint8Array(size)
        for (let at = 0; at < size; at += 65536) crypto.getRandomValues(bytes.subarray(at, Math.min(size, at + 65536)))
        t.objectStore('files').put({
          id: `p${i}`,
          name: `${i}.jpg`,
          type: 'image/jpeg',
          size,
          addedAt: 1,
          page: '2027-01-02',
          blob: new Blob([bytes], { type: 'image/jpeg' }),
        })
        list.push({ fileId: `p${i}`, caption: '' })
      }
      t.objectStore('journal').put({
        id: '2027-01-02',
        day: 3,
        states: ['PB'],
        title: '',
        text: 'The words of the second day.',
        mood: null,
        photos: list,
        voice: [],
        rev: 1,
        createdAt: 1,
        updatedAt: 1,
        publishedAt: null,
      })
      await new Promise((ok, no) => {
        t.oncomplete = ok
        t.onabort = () => no(t.error)
      })
      db.close()
    },
    [photos, size],
  )
async function backup(page: Page, button = 'Back up everything') {
  await page.goto('/keep')
  const out = page.waitForEvent('download')
  await page.getByRole('button', { name: button }).click()
  return (await out).path()
}
const pages = async (page: Page) => (await onDisk<{ id: string; text: string }>(page, 'journal')).map((e) => e.text)
const files = async (page: Page) => (await onDisk(page, 'files')).length

test('a new phone with too little room: the words come back, he reads how many photos did not, and the next try goes on', async ({
  page,
  browser,
}) => {
  await open(page, '2027-01-05T21:00')
  await fill(page, 12, 3_000_000)
  const file = await backup(page)

  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await other.newPage()
  const phone = await smallPhone(other, p)
  await open(p, '2027-01-05T21:00')
  await phone.fill({ room: 12_000_000 })
  await p.goto('/keep')
  await p.getByLabel('Bring a backup back').setInputFiles(file)
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expect(p.locator('main')).toContainText(/\d+ photos and files did not fit or could not be read\. Every page and ticket is back\./)
  expect(await pages(p)).toEqual(['The words of the second day.'])
  const first = await files(p)
  expect(first).toBeLessThan(12)
  await phone.free()
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expectSaid(p, /Back: 0 pages, \d+ files?\./)
  await expect.poll(() => files(p)).toBe(12)
  await other.close()
})

test('the tab dies while a backup is coming in: the words are there, he is told, and the same file finishes it', async ({
  page,
  browser,
}) => {
  await open(page, '2027-01-05T21:00')
  await fill(page, 40, 1_500_000)
  const file = await backup(page)
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await other.newPage()
  await open(p, '2027-01-05T21:00')
  await p.goto('/keep')
  await p.getByLabel('Bring a backup back').setInputFiles(file)
  // As slow as a cheap phone, or this machine is done with all forty before anybody can close the tab.
  await (await other.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 12 })
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expect.poll(() => files(p), { intervals: [10] }).toBeGreaterThan(0)
  await p.close()
  const q = await other.newPage()
  await q.goto('/keep')
  const had = await files(q)
  expect(had).toBeLessThan(40)
  expect(await pages(q)).toEqual(['The words of the second day.'])
  await expect(q.locator('main')).toContainText('the app was closed in the middle')
  await q.getByLabel('Bring a backup back').setInputFiles(file)
  await q.getByRole('button', { name: 'Bring it back' }).click()
  await expectSaid(q, /Back: 0 pages, \d+ files?\./)
  expect(await files(q)).toBe(40)
  await expect(q.locator('main')).not.toContainText('closed in the middle')
  await other.close()
})

test('the small copy goes out without photos and says so when it comes back', async ({ page, browser }) => {
  await open(page, '2027-01-05T21:00')
  await fill(page, 6, 500_000)
  const file = await backup(page, 'Small copy, without photos and voice')
  expect((await import('node:fs')).statSync(file).size).toBeLessThan(1_500_000)
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await other.newPage()
  await p.goto('/go')
  await p.getByLabel('Bring back a backup').setInputFiles(file)
  await expect(p.locator('main')).toContainText('6 photos and voice notes are not in it')
  await p.getByRole('button', { name: 'Bring it back' }).click()
  // The plan was in it, so the empty phone opens the trip.
  await expect(p.locator('.tabs')).toBeVisible()
  expect(await pages(p)).toEqual(['The words of the second day.'])
  await other.close()
})

for (const [what, body, says] of [
  ['a zero-byte file', Buffer.alloc(0), /This file is empty/],
  ['a photo', Buffer.from('\u00ff\u00d8\u00ff\u00e0 not a backup at all'), /not an Aawara backup/],
  ['a file whose start is damaged', Buffer.concat([Buffer.from('AAWARA1\n'), Buffer.alloc(400, 255)]), /damaged/],
] as const)
  test(`${what} is refused in plain words`, async ({ page }) => {
    await open(page, '2027-01-05T21:00')
    await page.goto('/keep')
    await page.getByLabel('Bring a backup back').setInputFiles({ name: 'x.aawara', mimeType: 'application/octet-stream', buffer: body })
    await expect(page.locator('main .warn')).toContainText(says)
    await expect(page.getByRole('button', { name: 'Bring it back' })).toHaveCount(0)
  })

test('two numbers for one person: both stay, he picks, and the wrong button opens the backup all the same', async ({ page, browser }) => {
  await open(page, '2027-01-05T21:00')
  const box = (p: Page) => p.getByLabel('Person at home, number or note')
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await other.newPage()
  await open(p, '2027-01-05T21:00')
  await p.goto('/papers')
  await box(p).fill('000111')
  await p.waitForTimeout(700)
  await page.goto('/papers')
  await box(page).fill('000222')
  await page.waitForTimeout(700)
  const file = await backup(page)
  await p.goto('/keep')
  await p.getByLabel('Load a newer plan').setInputFiles(file)
  await p.getByRole('button', { name: 'Bring it back' }).click()
  await expectSaid(p, /Back:/)
  await p.goto('/papers')
  await expect(box(p)).toHaveValue('000222')
  await expect(p.getByText('Another number came with a backup: 000111')).toBeVisible()
  await p.getByRole('button', { name: 'Use this one' }).click()
  await expect(box(p)).toHaveValue('000111')
  await expect(p.getByText('Another number came with a backup: 000222')).toBeVisible()
  await p.getByRole('button', { name: 'It is wrong, hide it' }).click()
  await expect(p.getByText('Another number came with a backup')).toHaveCount(0)
  await p.reload()
  await expect(box(p)).toHaveValue('000111')
  await other.close()
})
