import { expect, open, PACK, test } from './kit'
import { onDisk } from './steady-kit'

test('a photo this browser cannot draw is kept, says so, and can be saved as a file', async ({ page }) => {
  await open(page, '2027-01-05T21:00')
  await page.goto('/journal/2027-01-05')
  await page.getByLabel('Your thoughts').fill('One strange picture.')
  await page.locator('input[type=file][accept="image/*"]').setInputFiles({
    name: 'odd.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('not a picture this browser knows'),
  })
  await expect(page.getByText('This browser cannot show the photo. It is kept.')).toBeVisible()
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Save the file' }).click()])
  expect(file.suggestedFilename()).toBeTruthy()
  expect((await onDisk<{ size: number }>(page, 'files')).length).toBe(1)
})

test('a tick he takes back is remembered, so an old backup cannot bring it back', async ({ page }) => {
  await open(page, '2027-01-03T09:00')
  await page.goto('/lists')
  const box = page.getByRole('checkbox').first()
  await box.click()
  await expect.poll(async () => (await onDisk<{ id: string }>(page, 'checks')).length).toBe(1)
  const [tick] = await onDisk<{ id: string }>(page, 'checks')
  await box.click()
  await expect.poll(async () => (await onDisk(page, 'checks')).length).toBe(0)
  const kept = (await onDisk<{ k: string; v: Record<string, number> }>(page, 'kv')).find((r) => r.k === 'unticked')
  expect(Object.keys(kept?.v ?? {})).toContain(tick?.id)
})

test('the first screen stands as soon as its code is there, without a third of a second of waiting', async ({ page }) => {
  // The real clock: the one the other tests set also hides what the browser has measured.
  await page.goto('/go')
  await page.setInputFiles('input[type=file] >> nth=0', PACK)
  await expect(page.locator('.tabs')).toBeVisible()
  await page.addInitScript(() => {
    new MutationObserver((_, me) => {
      if (!document.querySelector('.tabs')) return
      me.disconnect()
      performance.mark('stands')
    }).observe(document, { childList: true, subtree: true })
  })
  const waits: number[] = []
  for (let i = 0; i < 6; i++) {
    await page.goto('/go')
    await expect(page.locator('.tabs')).toBeVisible()
    waits.push(
      await page.evaluate(() => {
        const code = performance.getEntriesByType('resource').filter((r) => /\/App-[^/]+\.js$/.test(r.name)) as PerformanceResourceTiming[]
        return (performance.getEntriesByName('stands')[0]?.startTime ?? 1e9) - Math.max(...code.map((r) => r.responseEnd))
      }),
    )
  }
  // The best of six: a busy machine can only make it slower.
  expect(Math.min(...waits), waits.map(Math.round).join(' ')).toBeLessThan(200)
})
